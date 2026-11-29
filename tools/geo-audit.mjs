#!/usr/bin/env node
/**
 * geo-audit.mjs —— 主页几何图版（.hero-geo）的接缝审计器
 *
 * 它只回答七个问题，全部是数字，不带观感：
 *
 *   ① 格点：每个坐标是不是都落在 103.5 的半格格点上？
 *      （半格 = 1035 / 5 / 2；这套图必须是严格的 4 列 × 5 行 + 半格细分）
 *   ② 压边条：有没有「宽或高 ≤ 3 的轴对齐矩形」子路径？
 *      （那是第二十四轮删掉的 56 条手工压边；它复活就意味 3.0 vs 1.5 的台阶回来了）
 *   ③ 覆盖：每 3 单位采样，有没有没被任何形盖住的点？
 *      （⚠️ 只在「场层」上有意义：20 个矩形本身就铺满了画布，所以它验的是场层不是圆盘）
 *   ④ 漏底：同一张图画在两个不同底色上，差分非零的像素有多少？
 *      （非零 = 交界真的透出了背景，而不是抗锯齿混色）
 *   ⑤ 偏移：所有格线上的颜色跳变，离格线有多远？
 *      （同色描边 ⇒ 每个跳变都该离格线 stroke-width / 2；出现两簇就是错位。
 *        第二十五轮起按**设备像素**报，因为 vector-effect 让描边不再随渲染尺寸缩放）
 *   ⑥ 节点共点：≥3 色汇聚的格点上，绕节点一圈的颜色段数随半径变不变？
 *      （三条缝真交于一点 ⇒ 段数恒定；有「补丁」⇒ 小半径落在补丁内、大半径才散开，段数会跳。
 *        这是第二十五轮新增的主指标，直接对应主人说的「放大后缝合处有瑕疵」）
 *   ⑦ 缩放不变：同一份图在 1× / 2× / 4× / 8× 下，同一批缝的偏移（设备像素）会不会跟着变大？
 *      （描边用用户单位 ⇒ 线性放大，8× 时是 1× 的 8 倍；用 non-scaling-stroke ⇒ 恒定）
 *
 * 用法：node tools/geo-audit.mjs [--json]
 * 退出码：0 全过；1 有任一项不达标。
 *
 * 依赖：③ 以外全要 playwright（优先本仓 node_modules，其次
 *       ~/.workbuddy/binaries/node/workspace/node_modules）。缺了就跳过 ④–⑦ 并明确提示，
 *       ①② 与 ③（纯几何）仍会跑。
 *
 * ⚠️ 刻意**不接进 npm run build / check**：它要拉无头浏览器，比压缩慢两个数量级，
 *    是「改完图案后手动跑一次」的工具，不是每次构建的门。
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// GEO_ROOT 可以指向另一份站点副本（改前/改后对比审计用）；默认就是本仓
const ROOT = process.env.GEO_ROOT
  ? path.resolve(process.env.GEO_ROOT)
  : path.resolve(import.meta.dirname, '..');
const HALF = 103.5;          // 半格
const CELL = 207;            // 格
const VB = { w: 828, h: 1035 };
const TOL = 0.01;
const JSON_OUT = process.argv.includes('--json');

const log = (...a) => { if (!JSON_OUT) console.log(...a); };
const fail = [];
const result = { lattice: null, strips: null, coverage: null, leak: null, offset: null, junction: null, zoom: null };

/* ---------- 读取 ---------- */

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'assets/css/style.css'), 'utf8');

const geoStart = html.indexOf('<div class="hero-geo"');
const geoEnd = html.indexOf('</svg>', geoStart);
if (geoStart < 0 || geoEnd < 0) {
  console.error('✗ 找不到 .hero-geo 的 SVG');
  process.exit(1);
}
const seg = html.slice(geoStart, geoEnd);

const paths = [...seg.matchAll(/<path class="([^"]+)" d="([^"]+)"\s*\/>/g)]
  .map((m) => ({ cls: m[1], d: m[2] }));

// 描边宽度（唯一膨胀源）
const swMatch = /\.hero-geo svg path\s*\{[^}]*stroke-width:\s*([\d.]+)/.exec(css);
const strokeWidth = swMatch ? parseFloat(swMatch[1]) : 0;
const R = strokeWidth / 2;

// 调色板（亮色档；四④只用来判断「颜色变了」，暗色档同理）
const palBlock = css.slice(css.indexOf('.hero-geo {'), css.indexOf('.hero-geo svg'));
const palette = {};
for (const k of ['ink', 'mist', 'ultra', 'ice', 'azure']) {
  const m = new RegExp(`--art-${k}:\\s*(#[0-9A-Fa-f]{6})`).exec(palBlock);
  palette['c-' + k] = m ? m[1] : null;
}

/* ---------- 解析 ---------- */

function parsePath(d) {
  const t = d.match(/[MHVAZ]|-?\d*\.?\d+/g) || [];
  const subs = [];
  let i = 0, cur = null, cx = 0, cy = 0;
  while (i < t.length) {
    const c = t[i];
    if (c === 'M') {
      cx = +t[i + 1]; cy = +t[i + 2]; i += 3;
      cur = { start: [cx, cy], segs: [] };
      subs.push(cur);
    } else if (c === 'H') {
      cx = +t[i + 1]; cur.segs.push(['H', cx]); i += 2;
    } else if (c === 'V') {
      cy = +t[i + 1]; cur.segs.push(['V', cy]); i += 2;
    } else if (c === 'A') {
      cur.segs.push(['A', +t[i + 1], +t[i + 2], +t[i + 3], +t[i + 4], +t[i + 5], +t[i + 6], +t[i + 7]]);
      cx = +t[i + 6]; cy = +t[i + 7]; i += 8;
    } else i++;
  }
  return subs;
}

function bboxOf(sub) {
  let x0 = sub.start[0], y0 = sub.start[1], x1 = x0, y1 = y0, cx = x0, cy = y0;
  for (const g of sub.segs) {
    if (g[0] === 'H') cx = g[1];
    else if (g[0] === 'V') cy = g[1];
    else { cx = g[6]; cy = g[7]; }
    x0 = Math.min(x0, cx); x1 = Math.max(x1, cx);
    y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
  }
  return [x0, y0, x1, y1];
}

const shapes = [];   // { cls, pi, pts, arcs, bb }
const subCount = { total: 0, strips: 0 };

paths.forEach((p, pi) => {
  for (const sub of parsePath(p.d)) {
    subCount.total++;
    const bb = bboxOf(sub);
    const w = bb[2] - bb[0], h = bb[3] - bb[1];
    const allStraight = sub.segs.every((g) => g[0] !== 'A');
    if (allStraight && Math.min(w, h) <= 3 + TOL && Math.max(w, h) > 1.6) {
      subCount.strips++;
      log(`  · 压边条：${p.cls} [${bb.join(', ')}] ${w}×${h}`);
      continue;
    }
    shapes.push({ cls: p.cls, pi, pts: polygonize(sub), arcs: arcPolylines(sub), bb: realBBox(sub) });
  }
});

// 只取弧段的折线：⑤ 要用它判断「探针是不是贴着弧」，贴着的样本一律不采信
function arcPolylines(sub) {
  const out = [];
  let cx = sub.start[0], cy = sub.start[1];
  for (const g of sub.segs) {
    if (g[0] === 'H') cx = g[1];
    else if (g[0] === 'V') cy = g[1];
    else {
      out.push([[cx, cy], ...arcPoints(cx, cy, g[1], g[2], g[4], g[5], g[6], g[7], 48)]);
      cx = g[6]; cy = g[7];
    }
  }
  return out;
}

function realBBox(sub) {
  const pts = polygonize(sub);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

// 所有弧段的边，扁平化成一堆线段（⑤ 的排除用）
const arcSegs = [];
for (const sh of shapes) {
  for (const line of sh.arcs) {
    for (let i = 0; i + 1 < line.length; i++) arcSegs.push([line[i], line[i + 1]]);
  }
}
function minArcDist(x, y) {
  let m = Infinity;
  for (const [[ax, ay], [bx, by]] of arcSegs) {
    if (x < Math.min(ax, bx) - 8 || x > Math.max(ax, bx) + 8 ||
        y < Math.min(ay, by) - 8 || y > Math.max(ay, by) + 8) continue;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((x - ax) * dx + (y - ay) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return m;
}


// 弧按 3° 折线化（审计够用）
function polygonize(sub) {
  const pts = [[...sub.start]];
  let cx = sub.start[0], cy = sub.start[1];
  for (const g of sub.segs) {
    if (g[0] === 'H') { cx = g[1]; pts.push([cx, cy]); }
    else if (g[0] === 'V') { cy = g[1]; pts.push([cx, cy]); }
    else {
      for (const q of arcPoints(cx, cy, g[1], g[2], g[4], g[5], g[6], g[7], 120)) pts.push(q);
      cx = g[6]; cy = g[7];
    }
  }
  return pts;
}

// SVG 端点 → 圆心弧（本图 rot 恒为 0、rx === ry，直接按标准公式反解）
function arcPoints(x1, y1, rx, ry, la, sf, x2, y2, n) {
  const x1p = (x1 - x2) / 2, y1p = (y1 - y2) / 2;
  const d = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (d > 1) { rx *= Math.sqrt(d); ry *= Math.sqrt(d); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den));
  if (la === sf) co = -co;
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cxp + (x1 + x2) / 2, cy = cyp + (y1 + y2) / 2;
  const t1 = Math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx);
  const t2 = Math.atan2((-y1p - cyp) / ry, (-x1p - cxp) / rx);
  let dt = t2 - t1;
  if (sf && dt < 0) dt += 2 * Math.PI;
  if (!sf && dt > 0) dt -= 2 * Math.PI;
  const out = [];
  for (let k = 1; k <= n; k++) {
    const th = t1 + (dt * k) / n;
    out.push([cx + rx * Math.cos(th), cy + ry * Math.sin(th)]);
  }
  return out;
}

/* ---------- ① 格点 ---------- */

{
  const off = [];
  const check = (v, where) => {
    const k = Math.round(v / HALF) * HALF;
    if (Math.abs(v - k) > TOL) off.push(`${where} = ${v}`);
  };
  let coordCount = 0;
  paths.forEach((p, pi) => {
    for (const sub of parsePath(p.d)) {
      coordCount += 2; check(sub.start[0], `[${pi}] M.x`); check(sub.start[1], `[${pi}] M.y`);
      for (const g of sub.segs) {
        if (g[0] === 'H') { coordCount++; check(g[1], `[${pi}] H`); }
        else if (g[0] === 'V') { coordCount++; check(g[1], `[${pi}] V`); }
        else {
          coordCount += 4;
          check(g[1], `[${pi}] A.rx`); check(g[2], `[${pi}] A.ry`);
          check(g[6], `[${pi}] A.x`); check(g[7], `[${pi}] A.y`);
        }
      }
    }
  });
  result.lattice = { coords: coordCount, offLattice: off.length, sample: off.slice(0, 8) };
  log(`\n① 格点：${coordCount} 个坐标，偏离半格格点 ${off.length} 个`);
  off.slice(0, 8).forEach((s) => log(`   ✗ ${s}`));
  if (off.length) fail.push('格点');
  else log(`   ✅ 全部落在 ${HALF} 的整数倍上`);
}

/* ---------- ② 压边条 ---------- */

result.strips = { subpaths: subCount.total, strips: subCount.strips, shapes: shapes.length };
log(`\n② 压边条：子路径 ${subCount.total} 条（形 ${shapes.length} 个 + 压边条 ${subCount.strips} 条）`);
if (subCount.strips) fail.push('压边条');
else log('   ✅ 没有手工压边条（膨胀只由 stroke-width 提供）');

/* ---------- ③ 覆盖（纯几何，不渲染） ---------- */

function inside(pts, x, y) {
  let w = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n];
    if (ay <= y) { if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) w++; }
    else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) w--;
  }
  return w !== 0;
}
function distToEdge(pts, x, y) {
  let m = Infinity;
  for (let i = 0, n = pts.length; i < n; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % n];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((x - ax) * dx + (y - ay) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return m;
}
function colorAt(x, y) {
  let c = null;
  for (const sh of shapes) {
    const [x0, y0, x1, y1] = sh.bb;
    if (x < x0 - R - 1 || x > x1 + R + 1 || y < y0 - R - 1 || y > y1 + R + 1) continue;
    if (inside(sh.pts, x, y) || (R > 0 && distToEdge(sh.pts, x, y) <= R)) c = sh.cls;
  }
  return c;
}

{
  let holes = 0, holesAt = [];
  for (let y = 1; y < VB.h; y += 3) {
    for (let x = 1; x < VB.w; x += 3) {
      let hit = false;
      for (const sh of shapes) {
        const [x0, y0, x1, y1] = sh.bb;
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        if (inside(sh.pts, x, y)) { hit = true; break; }
      }
      if (!hit) { holes++; if (holesAt.length < 8) holesAt.push(`${x},${y}`); }
    }
  }
  result.coverage = { holes, sample: holesAt };
  log(`\n③ 覆盖：每 3 单位采样，未被任何形覆盖的点 ${holes} 个`);
  if (holes) { fail.push('覆盖'); holesAt.forEach((s) => log(`   ✗ ${s}`)); }
  else log('   ✅ 填色本身铺满（缝隙只可能来自抗锯齿，不可能来自空洞）');
}

/* ---------- ④⑤ 渲染：漏底 + 偏移 ---------- */

function loadPlaywright() {
  try { return require('playwright'); } catch { return null; }
}

const pw = loadPlaywright();

if (!pw) {
  log('\n④–⑦ 跳过：找不到 playwright（漏底 / 偏移 / 节点 / 缩放都需要真实渲染）');
} else {
  // 描边是否与缩放解耦（第二十五轮）。这决定 ⑤⑦ 的**理想值**：
  //   non-scaling ⇒ 描边恒为 strokeWidth 个设备像素
  //   否则       ⇒ 描边是 strokeWidth 个用户单位，随渲染尺寸线性放大
  const ruleBlock = css.slice(css.indexOf('.hero-geo svg path {'));
  const nonScaling = /vector-effect:\s*non-scaling-stroke/.test(ruleBlock);
  const strokeAttr =
    `stroke-width="${strokeWidth}" ` +
    `vector-effect="${nonScaling ? 'non-scaling-stroke' : 'none'}" ` +
    `stroke-linejoin="round" stroke-linecap="butt"`;
  /** 偏移的理想值（设备像素） */
  const expectOffset = (S) => (nonScaling ? strokeWidth / 2 : (strokeWidth / 2) * S);

  const browser = await pw.chromium.launch();
  const page = await browser.newPage();

  /** 渲染一个视窗（用户单位 vb = [x,y,w,h]）到 scale 倍，返回 base64 PNG */
  const render = async (S, vb, bg) => {
    const [vx, vy, vw, vh] = vb;
    const W = Math.round(vw * S);
    const H = Math.round(vh * S);
    await page.setViewportSize({ width: W, height: H });
    await page.setContent(
      `<html><body style="margin:0;background:${bg}">` +
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${W}" height="${H}" shape-rendering="geometricPrecision">` +
        paths.map((p) => `<path fill="${palette[p.cls]}" stroke="${palette[p.cls]}" ${strokeAttr} d="${p.d}"/>`).join('') +
        `</svg></body></html>`
    );
    await page.waitForTimeout(150);
    return (await page.screenshot()).toString('base64');
  };

  /** 在浏览器里解码 PNG 并测量：
   *   offsets —— 每个线探针沿法向的颜色跳变位置（相对理想格线，设备像素，带符号）
   *   nodes   —— 每个 ≥3 色格点，绕不同半径一圈的「颜色段数」 */
  const measure = (png, S, vb, probes, nodes, radii) =>
    page.evaluate(async ({ png, S, vb, probes, nodes, radii, pal }) => {
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = 'data:image/png;base64,' + png;
      });
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const W = c.width, H = c.height;
      const d = g.getImageData(0, 0, W, H).data;

      const PL = Object.entries(pal).map(([k, v]) => {
        const n = v.replace('#', '');
        return [k, parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
      });
      const cls = (x, y) => {
        const ix = Math.round(x), iy = Math.round(y);
        if (ix < 0 || iy < 0 || ix >= W || iy >= H) return null;
        const i = (iy * W + ix) * 4;
        let best = null, bd = 1e9;
        for (const [k, r, gg, b] of PL) {
          const dd = Math.abs(r - d[i]) + Math.abs(gg - d[i + 1]) + Math.abs(b - d[i + 2]);
          if (dd < bd) { bd = dd; best = k; }
        }
        return bd <= 80 ? best : null;      // 过渡带里离谁都远 → 不认，交给两端去夹
      };
      const dev = (ux, uy) => [(ux - vb[0]) * S, (uy - vb[1]) * S];

      // ⑤/⑦ 线探针：把窗口内扫到的颜色压成「段」，**必须正好两段**才采信
      // （三段 = 窗口里还有第二条边界，那个中点跟膨胀量无关，采了就是长尾）。
      // 缝的位置取「最后一段 A」与「第一段 B」的中点 —— 即 50% 等值线，
      // 这样过渡带被认成第三个颜色也不会把结果带偏。
      const offsets = [];
      let skipped = 0;
      for (let pi = 0; pi < probes.length; pi++) {
        const pr = probes[pi];
        const runs = [];
        const step = 0.08 / S;
        for (let t = -6; t <= 6.0001; t += step) {
          const [dx, dy] = dev(pr.x + pr.nx * t, pr.y + pr.ny * t);
          const k = cls(dx, dy);
          if (!k) continue;                       // 过渡带不认
          if (runs.length && runs[runs.length - 1].c === k) runs[runs.length - 1].t1 = t;
          else runs.push({ c: k, t0: t, t1: t });
        }
        if (runs.length !== 2) { skipped++; continue; }
        const mid = ((runs[0].t1 + runs[1].t0) / 2) * S;
        offsets.push({ o: +mid.toFixed(2), at: pr.at, i: pi });
      }

      // ⑥ 节点：绕一圈数「颜色段」。段长按**弧长**过滤 —— 抗锯齿过渡带在半径大时
      // 会占满好几个采样点，用「采样点数」过滤挡不住它，用弧长才挡得住。
      const N = 720;
      const ringRuns = (cx, cy, r) => {
        const arcPx = (2 * Math.PI * r) / N;
        // 段的下限：至少 8°（16 个采样点），且弧长至少 1.2 设备像素。
        // 抗锯齿过渡带永远是「约 1 像素宽」，在半径大时只占几度、在半径小时占几度+，
        // 两条一起卡才能把它挡在外面。
        const minSamples = Math.max(16, Math.ceil(1.2 / arcPx));
        const rr = [];
        for (let i = 0; i < N; i++) {
          const th = (i / N) * 2 * Math.PI;
          const c = cls(cx + r * Math.cos(th), cy + r * Math.sin(th));
          if (!c) continue;
          if (rr.length && rr[rr.length - 1].c === c) rr[rr.length - 1].n++;
          else rr.push({ c, n: 1 });
        }
        if (rr.length > 1 && rr[0].c === rr[rr.length - 1].c) rr[0].n += rr.pop().n;
        return rr.filter((x) => x.n >= minSamples);
      };
      const nodesOut = [];
      for (const nd of nodes) {
        const [cx, cy] = dev(nd.x, nd.y);
        // 探测圈半径 5：比最坏的「补丁」（3 单位描边 ⇒ 4.5 设备像素）大一点，
        // 否则补丁会把整圈吞成一种颜色，节点根本不会被选中 —— 那是假通过。
        const near = [];
        for (let i = 0; i < 16; i++) {
          const th = (i / 16) * 2 * Math.PI;
          near.push(cls(cx + 5 * Math.cos(th), cy + 5 * Math.sin(th)));
        }
        const distinct = new Set(near.filter(Boolean)).size;
        if (distinct < 3) continue;
        const per = radii.map((r) => {
          const rr = ringRuns(cx, cy, r);
          return { r, runs: rr.length, classes: new Set(rr.map((x) => x.c)).size };
        });
        nodesOut.push({ x: nd.x, y: nd.y, distinct, per });
      }
      return { offsets, skipped, nodes: nodesOut, size: [W, H] };
    }, { png, S, vb, probes, nodes, radii, pal: palette });

  // ④ 漏底：两个底色分别渲染，差分非零 = 背景真的透出来
  const FULL = [0, 0, VB.w, VB.h];
  const A = await render(2, FULL, palette['c-ice']);
  const B = await render(2, FULL, '#FF00FF');
  const leak = await page.evaluate(async ([u1, u2]) => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [i1, i2] = await Promise.all([load(u1), load(u2)]);
    const c = document.createElement('canvas');
    c.width = i1.width; c.height = i1.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(i1, 0, 0); const d1 = g.getImageData(0, 0, c.width, c.height).data;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(i2, 0, 0); const d2 = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0, max = 0, pts = [];
    for (let i = 0; i < d1.length; i += 4) {
      const dd = Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]);
      if (dd > 10) {
        n++; if (dd > max) max = dd;
        if (pts.length < 6) pts.push([(i / 4) % c.width, Math.floor((i / 4) / c.width)]);
      }
    }
    return { n, max, pts, total: c.width * c.height };
  }, ['data:image/png;base64,' + A, 'data:image/png;base64,' + B]);

  result.leak = { pixels: leak.n, total: leak.total, maxDelta: leak.max, sample: leak.pts };
  log(`\n④ 漏底：背景透出像素 ${leak.n} / ${leak.total}`);
  if (leak.n) { fail.push('漏底'); log(`   ✗ 最大差 ${leak.max}，样例 ${leak.sample.map((p) => p.join(',')).join(' | ')}`); }
  else log('   ✅ 0 像素：交界上没有背景透出');

  // ⑤ 偏移：只在「理想边界就是这条格线」的地方量跳变离格线多远。
  //    必须先确认理想场（只算 fill、不算描边）在格线两侧各自恒定且不同 ——
  //    否则扫到的是「弧斜着穿过格线」，那个距离跟膨胀量无关，会把直方图污染成一条长尾。
  const idealAt = (x, y) => {
    let c = null;
    for (const sh of shapes) {
      const [x0, y0, x1, y1] = sh.bb;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      if (inside(sh.pts, x, y)) c = sh.cls;
    }
    return c;
  };

  const probeSpecs = [];
  let skipped = 0;

  const probe = (px, py, nx, ny, at) => {
    // 贴着弧的探针不采信：弧以很浅的角度穿过格线时，法向膨胀在横切方向上
    // 会被放大 1/sin(θ) 倍，量出来的「偏移」跟错位毫无关系，只会污染统计。
    if (minArcDist(px, py) < 4) { skipped++; return; }
    const a1 = idealAt(px - nx * 4.0, py - ny * 4.0);
    const a2 = idealAt(px - nx * 2.5, py - ny * 2.5);
    const b1 = idealAt(px + nx * 2.5, py + ny * 2.5);
    const b2 = idealAt(px + nx * 4.0, py + ny * 4.0);
    if (!a1 || !b2 || a1 !== a2 || b1 !== b2 || a1 === b1) { skipped++; return; }
    probeSpecs.push({ x: px, y: py, nx, ny, at });
  };

  for (let k = 1; k < 8; k++) {                        // x = 103.5 … 724.5
    for (let y = 4; y < VB.h; y += 6) probe(k * HALF, y, 1, 0, `x${k * HALF},y${y}`);
  }
  for (let k = 1; k < 10; k++) {                       // y = 103.5 … 931.5
    for (let x = 4; x < VB.w; x += 6) probe(x, k * HALF, 0, 1, `y${k * HALF},x${x}`);
  }

  // 判据：缝离格线的距离不能超过 2.0 设备像素。这个数不是拍的，是三段加起来：
  //   0.5  半个描边（同色描边必然把边界推开 w/2）
  //  +1.0  像素栅格量化（一条缝落在两个像素之间时，50% 等值线只能取到像素中心）
  //  +0.5  采样步长（0.08 用户单位 × S）
  // 超过它，说明位移已经不是「半个描边」而是「另一个膨胀量」——
  // 3 用户单位描边在 S=2 时是 3.0 设备像素，会直接越线。
  const MAX_SHIFT_PX = 2.0;

  const stat = (arr) => {
    if (!arr.length) return { n: 0, mean: null, max: null, min: null };
    const abs = arr.map(Math.abs);
    const s = abs.reduce((a, b) => a + b, 0);
    return {
      n: arr.length,
      mean: +(s / arr.length).toFixed(2),
      max: +Math.max(...abs).toFixed(2),
      min: +Math.min(...abs).toFixed(2),
    };
  };

  // ⑤ 偏移（S = 2，全图）
  const S2 = 2;
  const m5 = await measure(await render(S2, FULL, palette['c-ice']), S2, FULL, probeSpecs, [], []);
  const vals5 = m5.offsets.map((x) => x.o);
  const st5 = stat(vals5);
  const hist = {};
  for (const o of vals5) {
    const b = Math.abs(o).toFixed(1);
    hist[b] = (hist[b] || 0) + 1;
  }
  const worst5 = [...m5.offsets].sort((a, b) => Math.abs(b.o) - Math.abs(a.o)).slice(0, 6);
  const ideal5 = expectOffset(S2);
  result.offset = {
    scale: S2, ideal: +ideal5.toFixed(2), nonScaling, ...st5,
    probes: probeSpecs.length, skipped: skipped + m5.skipped, histogram: hist,
  };
  log(`\n⑤ 偏移（${S2}× 渲染）：${st5.n} 个「格线即边界」的采样点（另 ${result.offset.skipped} 处是弧斜穿格线，不采信）`);
  log(`   理想值 = stroke/2 = ${ideal5.toFixed(2)} 设备像素${nonScaling ? '（与缩放无关）' : '（用户单位，会随缩放放大）'}`);
  log(`   实测：均值 ${st5.mean}，区间 ${st5.min} ~ ${st5.max} 设备像素`);
  log(`   直方图：${Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}:${v}`).join('  ')}`);
  if (st5.n === 0) { fail.push('偏移'); log('   ✗ 没有采到有效采样点'); }
  else if (st5.max > MAX_SHIFT_PX) {
    fail.push('偏移');
    log(`   ✗ 有缝被推开了 ${st5.max} 设备像素（上限 ${MAX_SHIFT_PX}）→ 边界位移过大，格点上会出现补丁；最差的几处：`);
    worst5.forEach((w) => log(`     · ${w.at} → ${w.o}`));
  } else log(`   ✅ 全部 ≤ ${MAX_SHIFT_PX} 设备像素 → 缝就落在格线上`);

  // ⑥ 节点共点（S = 3，格 = 621 设备像素）
  const S3 = 3;
  const nodeList = [];
  for (let k = 1; k < 8; k++) {
    for (let m = 1; m < 10; m++) nodeList.push({ x: k * HALF, y: m * HALF });
  }
  // r = 3 起点：再小一圈，1px 描边自身就占满了整圈，数出来的段数没有意义。
  // 上限 7：再大就跨出「格点局部」，会数到与节点无关的第三条边界。
  const rings = [3, 4, 5, 7];                  // 设备像素（S=3 时 = 1 / 1.33 / 1.67 / 2.33 用户单位）
  const m6 = await measure(await render(S3, FULL, palette['c-ice']), S3, FULL, [], nodeList, rings);
  const badNodes = [];
  for (const nd of m6.nodes) {
    const counts = nd.per.map((p) => p.runs);
    const stable = new Set(counts).size === 1;
    if (!stable) badNodes.push({ ...nd, counts });
  }
  result.junction = {
    scale: S3, radii: rings, tested: m6.nodes.length, unstable: badNodes.length,
    sample: badNodes.slice(0, 6).map((n) => ({ at: [n.x, n.y], runs: n.counts })),
    distribution: m6.nodes.reduce((a, n) => {
      const k = n.per.map((p) => p.runs).join('/');
      a[k] = (a[k] || 0) + 1;
      return a;
    }, {}),
  };
  log(`\n⑥ 节点共点（${S3}× 渲染）：${m6.nodes.length} 个 ≥3 色汇聚的格点，绕 r = ${rings.join('/')} 设备像素各数一圈颜色段`);
  log(`   四种半径下段数变化的（= 格点上有补丁）：${badNodes.length}`);
  log(`   段数分布：${Object.entries(result.junction.distribution).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} → ${v} 个`).join('  ')}`);
  if (m6.nodes.length === 0) {
    fail.push('节点共点');
    log('   ✗ 一个 ≥3 色格点都没测到 —— 检测器本身失效了，不能算通过');
  } else if (badNodes.length) {
    fail.push('节点共点');
    log('   ✗ 前几个位置（段数随半径变化 = 三条缝没交于一点）：');
    badNodes.slice(0, 6).forEach((n) => log(`     · (${n.x}, ${n.y}) ${n.counts.join(' → ')}`));
  } else log('   ✅ 每个节点的段数在四个半径下都相同 → 三条缝交于一点');

  // ⑦ 缩放不变：先用 1× 全图跑一遍，只留下「真能分出两段」的探针，
  //    再从中挑一块最密的 120×120 窗口 —— 否则会挑到三条边界的地方，全被跳过。
  const m7 = await measure(await render(1, FULL, palette['c-ice']), 1, FULL, probeSpecs, [], []);
  const validIdx = new Set(m7.offsets.map((o) => o.i));
  const validProbes = probeSpecs.filter((_, i) => validIdx.has(i));
  let bestWin = null;
  for (const p of validProbes) {
    const n = validProbes.filter((q) => Math.abs(q.x - p.x) <= 60 && Math.abs(q.y - p.y) <= 60).length;
    if (!bestWin || n > bestWin.n) bestWin = { n, x: p.x, y: p.y };
  }
  const wx = Math.min(Math.max(bestWin.x - 60, 0), VB.w - 120);
  const wy = Math.min(Math.max(bestWin.y - 60, 0), VB.h - 120);
  const WIN = [wx, wy, 120, 120];
  const winProbes = validProbes.filter((q) => q.x > wx + 1 && q.x < wx + 119 && q.y > wy + 1 && q.y < wy + 119);

  const zoom = [];
  for (const S of [1, 2, 4, 8]) {
    const m = await measure(await render(S, WIN, palette['c-ice']), S, WIN, winProbes, [], []);
    const s = stat(m.offsets.map((x) => x.o));
    zoom.push({ scale: S, ideal: +expectOffset(S).toFixed(2), ...s });
  }
  result.zoom = { window: WIN.map((v) => +v.toFixed(1)), probes: winProbes.length, perScale: zoom };
  log(`\n⑦ 缩放不变：窗口 [${WIN.map((v) => +v.toFixed(1)).join(', ')}] × 120 单位，${winProbes.length} 个探针`);
  zoom.forEach((z) => log(`   ${z.scale}×  理想 ${z.ideal}  实测 均值 ${z.mean} / 最大 ${z.max} 设备像素`));
  const worst = Math.max(...zoom.map((z) => z.max || 0));
  const grew = zoom[zoom.length - 1].max > (zoom[0].max || 0) * 1.8;
  if (worst > MAX_SHIFT_PX || grew) {
    fail.push('缩放不变');
    log(`   ✗ 最差 ${worst} 设备像素${grew ? '，且随放大增长（描边用用户单位）' : ''} → 放大后缝会变粗`);
  } else log(`   ✅ 四档都 ≤ ${MAX_SHIFT_PX} 设备像素且不随放大增长 → 放大后缝不会变粗`);

  await browser.close();
}

/* ---------- 汇总 ---------- */

if (JSON_OUT) {
  console.log(JSON.stringify({ ...result, ok: fail.length === 0, failed: fail }, null, 2));
} else {
  log(fail.length ? `\n✗ 不达标：${fail.join(' / ')}` : '\n✅ 全过：格点 / 压边条 / 覆盖 / 漏底 / 偏移 / 节点共点 / 缩放不变');
}
process.exit(fail.length ? 1 : 0);
