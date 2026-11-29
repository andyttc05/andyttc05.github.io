#!/usr/bin/env node
/**
 * 几何图版的**单一事实来源**：20 格瓦片表 → 12 条 path。
 *
 * 2026-10-18 第二十五轮（主人「仔细看看图片里的线条是怎么缝合的，用数学和编程方式
 * 计算出缝合方法」）：把手工写的 1587 字 path 数据，换成一张 20 行的瓦片表。
 *
 * ---------------------------------------------------------------------------
 * 一、为什么「缝合」要写成恒等
 * ---------------------------------------------------------------------------
 * 这套图严格落在一张 4 列 × 5 行、格距 207 的半格格点图上：
 *
 *   I1  所有坐标 = 103.5 的整数倍
 *   I2  每条弧的两个端点都是格点
 *   I3  半径只有 207 和 103.5 两个值，圆心落在格点上
 *   I4  场层 20 个 207×207 矩形精确划分画布（Σ面积 = 828×1035 = 856,980）
 *   I5  同一层内两两不交
 *   I6  每条弧在端点处的半径向量轴平行 —— 等价于「弧与格线正交」
 *
 * T1（无缝）：I1–I4 ⇒ 整图是一个**平面划分**。相邻两区域的边界是同一条几何轨迹，
 *    不是两条贴在一起的边。所以「缝合」不是拼接，是恒等 —— 没有两条线可以错开。
 * T2（光滑）：I6 ⇒ 弧在端点处与格线正交 ⇒ 跨格点相接的两条弧切线相同 ⇒ G1 连续。
 *    这就是 Truchet / Smith 瓦片系统的核心定理（Smith 1987：弧垂直交于边，
 *    因此任意边缘相接的瓦片必然顺滑接上 —— 顺滑是瓦片设计的几何保证，不是凑出来的）。
 * T3（抗锯齿）：见 style.css 的 .hero-geo svg path，接缝像素
 *    C = α_B·B + α_A²·A + α_A·α_B·K，误差 α_A·α_B·(K−A) ≤ 0.25(K−A)。
 *    只有「同色描边」能把这个误差压到 0，而描边的代价是边界外移 w/2 ——
 *    所以 w 必须与缩放解耦（vector-effect: non-scaling-stroke）。
 *
 * ---------------------------------------------------------------------------
 * 二、瓦片表怎么读
 * ---------------------------------------------------------------------------
 * 20 格，行优先。每格三段，用 | 分隔：
 *
 *     底色 | 大弧@角位 | 小弧@边或角
 *
 *   底色         ultra / mist / ice（这一格的「场」，画在最底下）
 *   大弧@角位     Q，半径 207，圆心在该格的 TL / TR / BL / BR 角
 *   小弧@边       H，半径 103.5，圆心在 T / B / L / R 边中点（半圆）
 *   小弧@角       q，半径 103.5，圆心在角上（90° 小弧，全图只有 1 个：R3C1）
 *   null         这一格没有小弧（全图 5 格：R0C3 · R1C0 · R2C2 · R4C1 · R4C3）
 *
 * ⚠️ 改这张表就是改图。改完必须 `node tools/geo-model.mjs --check`，
 *    它是逐字节比对，任何一位不同都会报错并指出位置。
 *
 * CLI：
 *   node tools/geo-model.mjs           生成并打印 12 条 path
 *   node tools/geo-model.mjs --check   与 index.html 逐字节比对（不一致则 exit 1）
 *   node tools/geo-model.mjs --write   回写 index.html
 *   node tools/geo-model.mjs --stats   I1–I6 体检
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const HTML = path.join(ROOT, 'index.html');

export const P = 207; // 格距
export const HALF = P / 2; // 103.5 = 半格
export const COLS = 4;
export const ROWS = 5;
export const VB = { w: COLS * P, h: ROWS * P }; // 828 × 1035

/* ---------------------------------------------------------------- 瓦片表 */

const TILE = [
  // row 0
  ['ultra', 'mist@BL', 'azure@L'],
  ['ice', 'ultra@TL', 'ink@T'],
  ['ice', 'mist@TL', 'azure@L'],
  ['ice', 'ultra@TR', null],
  // row 1
  ['ice', 'ink@TL', null],
  ['ice', 'mist@BR', 'ink@B'],
  ['mist', 'ink@TR', 'ice@R'],
  ['mist', 'ink@TL', 'azure@T'],
  // row 2
  ['ice', 'mist@BL', 'ink@B'],
  ['ice', 'mist@TL', 'ultra@L'],
  ['ice', 'ultra@TR', null],
  ['ice', 'mist@TR', 'ink@R'],
  // row 3
  ['mist', 'ultra@BL', 'azure@T'],
  ['ice', 'mist@TL', 'ink@TR'], // ← 全图唯一那条 90° 小弧
  ['mist', 'azure@BL', 'ice@L'],
  ['ultra', 'mist@TL', 'ink@T'],
  // row 4
  ['ice', 'mist@BL', 'ink@L'],
  ['ice', 'ultra@BR', null],
  ['mist', 'ice@BL', 'azure@L'],
  ['mist', 'ink@BR', null],
];

/** 12 个槽位 = 12 条 path。**顺序即绘制顺序**，层间顺序承重：
 *  场层（铺满）→ 大圆 → 小圆。按颜色跨层合并会让 mist 反压掉圆盘。 */
export const SLOTS = [
  ['field', 'ice'],
  ['field', 'mist'],
  ['field', 'ultra'],
  ['big', 'ice'],
  ['big', 'azure'],
  ['big', 'mist'],
  ['big', 'ultra'],
  ['big', 'ink'],
  ['small', 'ice'],
  ['small', 'azure'],
  ['small', 'ultra'],
  ['small', 'ink'],
];

/* ------------------------------------------------------------ 小工具 */

const cells = () => {
  const out = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x0 = c * P;
      const y0 = r * P;
      out.push({
        r, c, x0, y0, x1: x0 + P, y1: y0 + P,
        base: TILE[r * COLS + c][0],
        big: parseSpec(TILE[r * COLS + c][1]),
        small: parseSpec(TILE[r * COLS + c][2]),
      });
    }
  }
  return out;
};

function parseSpec(s) {
  if (!s) return null;
  const [cls, at] = s.split('@');
  return { cls, at };
}

const fmt = (v) => {
  const n = Math.round(v * 10) / 10;
  return String(Object.is(n, -0) ? 0 : n);
};

/** 圆的扫掠方向：取 |Δ| ≤ 180° 的那个；正好 180° 时由探针点决定朝哪边鼓。
 *  探针 = 形内部的一个参考点（形锚点朝格心挪 0.3 格）。 */
function arcParams(cx, cy, r, ax, ay, bx, by, px, py) {
  const thA = Math.atan2(ay - cy, ax - cx);
  const thB = Math.atan2(by - cy, bx - cx);
  let d = thB - thA;
  while (d <= 0) d += 2 * Math.PI;
  while (d > 2 * Math.PI) d -= 2 * Math.PI;

  let sweep;
  if (Math.abs(d - Math.PI) < 1e-9) {
    // 正好半圈：两个方向都合法，看哪个的弧中点离探针更近
    const mid = (dd) => [cx + r * Math.cos(thA + dd / 2), cy + r * Math.sin(thA + dd / 2)];
    const s1 = mid(d);
    const s0 = mid(d - 2 * Math.PI);
    const d1 = Math.hypot(s1[0] - px, s1[1] - py);
    const d0 = Math.hypot(s0[0] - px, s0[1] - py);
    sweep = d1 < d0 ? 1 : 0;
  } else {
    sweep = d < Math.PI ? 1 : 0;
  }
  // large-arc 要按**实际走过**的那段算：sweep=0 时走的是 2π−d
  const travelled = sweep === 1 ? d : 2 * Math.PI - d;
  const largeArc = travelled > Math.PI + 1e-9 ? 1 : 0; // 本图永远是 0（只有 90° 和 180°）
  return { sweep, largeArc };
}

const ARC = (r, sweep, largeArc, x, y) =>
  `A${fmt(r)} ${fmt(r)} 0 ${largeArc} ${sweep} ${fmt(x)} ${fmt(y)}`;

/* ------------------------------------------------------------ 四种形状 */

/** 场：整格矩形 */
function rectD(c) {
  return `M${fmt(c.x0)} ${fmt(c.y0)}H${fmt(c.x1)}V${fmt(c.y1)}H${fmt(c.x0)}Z`;
}

/** 大弧：半径 = 格距，圆心在格的某个角上。
 *  路径 = 从圆心角 K 沿格边走到相邻角 A1 → 四分之一圆弧到另一相邻角 A2 → 直线收口回 K。
 *  A1 恒为「水平方向那一个」，所以第一段总是 H。 */
function bigD(c, at) {
  const K = {
    TL: [c.x0, c.y0, c.x1, c.y0, c.x0, c.y1],
    TR: [c.x1, c.y0, c.x0, c.y0, c.x1, c.y1],
    BL: [c.x0, c.y1, c.x1, c.y1, c.x0, c.y0],
    BR: [c.x1, c.y1, c.x0, c.y1, c.x1, c.y0],
  }[at];
  const [kx, ky, a1x, a1y, a2x, a2y] = K;
  const cxm = (c.x0 + c.x1) / 2;
  const cym = (c.y0 + c.y1) / 2;
  const ux = cxm - kx, uy = cym - ky;
  const un = Math.hypot(ux, uy);
  const px = kx + (0.3 * P * ux) / un;
  const py = ky + (0.3 * P * uy) / un;
  const { sweep, largeArc } = arcParams(kx, ky, P, a1x, a1y, a2x, a2y, px, py);
  return `M${fmt(kx)} ${fmt(ky)}H${fmt(a1x)}${ARC(P, sweep, largeArc, a2x, a2y)}Z`;
}

/** 小半圆：半径 = 半格，圆心在格边的中点，向格内鼓。
 *  路径 = 从这条边的一个角，半圆到另一个角。 */
function halfD(c, at) {
  const E = {
    T: [c.x0, c.y0, c.x1, c.y0, c.x0 + HALF, c.y0],
    B: [c.x0, c.y1, c.x1, c.y1, c.x0 + HALF, c.y1],
    L: [c.x0, c.y0, c.x0, c.y1, c.x0, c.y0 + HALF],
    R: [c.x1, c.y0, c.x1, c.y1, c.x1, c.y0 + HALF],
  }[at];
  const [ax, ay, bx, by, mx, my] = E;
  const cxm = (c.x0 + c.x1) / 2;
  const cym = (c.y0 + c.y1) / 2;
  const ux = cxm - mx, uy = cym - my;
  const un = Math.hypot(ux, uy);
  const px = mx + (0.3 * P * ux) / un;
  const py = my + (0.3 * P * uy) / un;
  const { sweep, largeArc } = arcParams(mx, my, HALF, ax, ay, bx, by, px, py);
  return `M${fmt(ax)} ${fmt(ay)}${ARC(HALF, sweep, largeArc, bx, by)}Z`;
}

/** 小四分之一圆：半径 = 半格，圆心在格角上。
 *  路径 = 从该角沿格边走到边中点 → 90° 弧到另一条边的中点 → 收口回角。 */
function smallQuarterD(c, at) {
  const K = {
    TL: [c.x0, c.y0, c.x0 + HALF, c.y0, c.x0, c.y0 + HALF],
    TR: [c.x1, c.y0, c.x0 + HALF, c.y0, c.x1, c.y0 + HALF],
    BL: [c.x0, c.y1, c.x0 + HALF, c.y1, c.x0, c.y1 - HALF],
    BR: [c.x1, c.y1, c.x0 + HALF, c.y1, c.x1, c.y1 - HALF],
  }[at];
  const [kx, ky, a1x, a1y, a2x, a2y] = K;
  const cxm = (c.x0 + c.x1) / 2;
  const cym = (c.y0 + c.y1) / 2;
  const ux = cxm - kx, uy = cym - ky;
  const un = Math.hypot(ux, uy);
  const px = kx + (0.25 * P * ux) / un;
  const py = ky + (0.25 * P * uy) / un;
  const { sweep, largeArc } = arcParams(kx, ky, HALF, a1x, a1y, a2x, a2y, px, py);
  return `M${fmt(kx)} ${fmt(ky)}H${fmt(a1x)}${ARC(HALF, sweep, largeArc, a2x, a2y)}Z`;
}

/* -------------------------------------------------------------- 生成 */

export function generate() {
  const cs = cells();
  return SLOTS.map(([layer, cls]) => {
    const d = cs
      .filter((c) => {
        if (layer === 'field') return c.base === cls;
        if (layer === 'big') return c.big && c.big.cls === cls;
        return c.small && c.small.cls === cls;
      })
      .map((c) => {
        if (layer === 'field') return rectD(c);
        if (layer === 'big') return bigD(c, c.big.at);
        const at = c.small.at;
        return at.length === 2 ? smallQuarterD(c, at) : halfD(c, at);
      })
      .join('');
    return { layer, cls, d };
  });
}

/** 从 index.html 取出 12 条 path（顺序即文档顺序） */
export function readExisting() {
  const html = fs.readFileSync(HTML, 'utf8');
  const a = html.indexOf('<div class="hero-geo"');
  const b = html.indexOf('</svg>', a);
  const seg = html.slice(a, b);
  return [...seg.matchAll(/<path class="([^"]+)" d="([^"]+)"\s*\/>/g)].map((m) => ({
    cls: m[1].replace(/^c-/, ''),
    d: m[2],
  }));
}

/* -------------------------------------------------------------- 体检 */

function parseD(d) {
  const subs = [];
  let cur = null, x = 0, y = 0;
  const t = d.match(/[MHVAZ]|-?\d*\.?\d+/g) || [];
  for (let i = 0; i < t.length; ) {
    const k = t[i];
    if (k === 'M') {
      x = +t[i + 1]; y = +t[i + 2]; i += 3;
      cur = { start: [x, y], segs: [] };
      subs.push(cur);
    } else if (k === 'H') {
      x = +t[i + 1]; cur.segs.push(['H', x]); i += 2;
    } else if (k === 'V') {
      y = +t[i + 1]; cur.segs.push(['V', y]); i += 2;
    } else if (k === 'A') {
      const rx = +t[i + 1], ry = +t[i + 2], rot = +t[i + 3];
      const la = +t[i + 4], sw = +t[i + 5], ex = +t[i + 6], ey = +t[i + 7];
      cur.segs.push(['A', rx, ry, rot, la, sw, ex, ey]);
      x = ex; y = ey; i += 8;
    } else i++;
  }
  return subs;
}

/** 圆弧 → 折线（只用于 bbox 与面积，160 段足够） */
function arcPoints(x1, y1, rx, ry, la, sw, x2, y2, n = 160) {
  let RX = rx, RY = ry;
  const x1p = (x1 - x2) / 2, y1p = (y1 - y2) / 2;
  const dd = (x1p * x1p) / (RX * RX) + (y1p * y1p) / (RY * RY);
  if (dd > 1) { RX *= Math.sqrt(dd); RY *= Math.sqrt(dd); }
  const num = RX * RX * RY * RY - RX * RX * y1p * y1p - RY * RY * x1p * x1p;
  const den = RX * RX * y1p * y1p + RY * RY * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den));
  // SVG 规范：fA ≠ fS 取 +，fA = fS 取 −（取反会让圆心跑到对角那个同样合法的角上）
  if (la === sw) co = -co;
  const cxp = (co * RX * y1p) / RY, cyp = (-co * RY * x1p) / RX;
  const cx = cxp + (x1 + x2) / 2, cy = cyp + (y1 + y2) / 2;
  const t1 = Math.atan2((y1p - cyp) / RY, (x1p - cxp) / RX);
  const t2 = Math.atan2((-y1p - cyp) / RY, (-x1p - cxp) / RX);
  let dt = t2 - t1;
  if (sw && dt < 0) dt += 2 * Math.PI;
  if (!sw && dt > 0) dt -= 2 * Math.PI;
  const out = [];
  for (let k = 1; k <= n; k++) {
    const th = t1 + (dt * k) / n;
    out.push([cx + RX * Math.cos(th), cy + RY * Math.sin(th)]);
  }
  return { pts: out, cx, cy, r: RX, dt };
}

function arcCentre(x1, y1, rx, ry, la, sw, x2, y2) {
  return arcPoints(x1, y1, rx, ry, la, sw, x2, y2, 4);
}

export function inspect(paths) {
  const rep = { coords: 0, offGrid: [], radii: new Map(), arcs: 0, badCentre: [], badTangent: [], cells: [], subpaths: 0 };

  for (const p of paths) {
    for (const sub of parseD(p.d)) {
      rep.subpaths++;
      const pts = [[...sub.start]];
      let x = sub.start[0], y = sub.start[1];
      let allStraight = true;
      for (const s of sub.segs) {
        if (s[0] === 'H') { x = s[1]; pts.push([x, y]); }
        else if (s[0] === 'V') { y = s[1]; pts.push([x, y]); }
        else {
          allStraight = false;
          rep.arcs++;
          const [, rx, ry, rot, la, sw, ex, ey] = s;
          const key = `${rx}/${ry}`;
          rep.radii.set(key, (rep.radii.get(key) || 0) + 1);
          const a = arcCentre(x, y, rx, ry, la, sw, ex, ey);
          if (![P, HALF].includes(rx) || !onGrid(a.cx) || !onGrid(a.cy)) {
            rep.badCentre.push(`${p.cls} r=${rx} c=(${a.cx.toFixed(2)},${a.cy.toFixed(2)})`);
          }
          // I6：半径向量在两端都轴平行 ⇔ 弧与格线正交 ⇔ 跨格点 G1 连续
          if (!(Math.abs(ex - a.cx) < 1e-6 || Math.abs(ey - a.cy) < 1e-6)) {
            rep.badTangent.push(`${p.cls} end (${ex},${ey}) c=(${a.cx},${a.cy})`);
          }
          if (!(Math.abs(x - a.cx) < 1e-6 || Math.abs(y - a.cy) < 1e-6)) {
            rep.badTangent.push(`${p.cls} start (${x},${y}) c=(${a.cx},${a.cy})`);
          }
          for (const q of a.pts) pts.push(q);
          x = ex; y = ey;
        }
        if (!onGrid(x) || !onGrid(y)) rep.offGrid.push(`${p.cls}: ${x},${y}`);
      }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [px, py] of pts) {
        x0 = Math.min(x0, px); x1 = Math.max(x1, px);
        y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      rep.cells.push({ layer: p.layer, cls: p.cls, allStraight, bb: [x0, y0, x1, y1], pts });
    }
  }
  rep.coords = rep.offGrid.length ? null : 'all';
  return rep;
}

const onGrid = (v) => Math.abs(v / HALF - Math.round(v / HALF)) < 1e-6;

function shoelace(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

/* -------------------------------------------------------------- CLI */

const arg = process.argv[2] || '';
const paths = generate();

if (arg === '--write') {
  const html = fs.readFileSync(HTML, 'utf8');
  const a = html.indexOf('<div class="hero-geo"');
  const b = html.indexOf('</svg>', a);
  let seg = html.slice(a, b);
  let i = 0;
  seg = seg.replace(/<path class="([^"]+)" d="([^"]+)"\s*\/>/g, () => {
    const p = paths[i++];
    return `<path class="c-${p.cls}" d="${p.d}"/>`;
  });
  if (i !== paths.length) throw new Error(`槽位数不符：文件 ${i}，模型 ${paths.length}`);
  fs.writeFileSync(HTML, html.slice(0, a) + seg + html.slice(b));
  console.log(`已回写 ${paths.length} 条 path 到 index.html`);
} else if (arg === '--check') {
  const old = readExisting();
  if (old.length !== paths.length) {
    console.error(`✗ 条数不符：index.html ${old.length}，模型 ${paths.length}`);
    process.exit(1);
  }
  let bad = 0;
  for (let i = 0; i < paths.length; i++) {
    if (old[i].cls !== paths[i].cls) {
      console.error(`✗ [${i}] class 不符：${old[i].cls} vs c-${paths[i].cls}`);
      bad++;
      continue;
    }
    if (old[i].d !== paths[i].d) {
      bad++;
      let k = 0;
      while (k < old[i].d.length && old[i].d[k] === paths[i].d[k]) k++;
      console.error(`✗ [${i}] c-${paths[i].cls} 首个差异在第 ${k} 位`);
      console.error(`   文件：…${old[i].d.slice(Math.max(0, k - 26), k + 26)}…`);
      console.error(`   模型：…${paths[i].d.slice(Math.max(0, k - 26), k + 26)}…`);
    }
  }
  const bytes = paths.reduce((s, p) => s + p.d.length, 0);
  if (bad) {
    console.error(`\n✗ ${bad}/${paths.length} 条不一致（模型共 ${bytes} 字节）`);
    process.exit(1);
  }
  console.log(`✅ 12 条 path 逐字节相等（${bytes} 字节，${paths.reduce((s, p) => s + (p.d.match(/M/g) || []).length, 0)} 个子路径）`);
} else if (arg === '--stats') {
  const rep = inspect(paths);
  const n = (a) => a.length;
  const field = rep.cells.filter((c) => c.layer === 'field');
  const area = field.reduce((s, c) => s + shoelace(c.pts), 0);
  console.log('① 格点（I1/I2）');
  console.log(`   坐标不在 103.5 整数倍上的：${n(rep.offGrid)}`);
  rep.offGrid.slice(0, 6).forEach((s) => console.log(`     · ${s}`));
  console.log('\n② 半径（I3）');
  console.log(`   弧 ${rep.arcs} 条，半径集合 ${[...rep.radii.entries()].map(([k, v]) => `${k}×${v}`).join('、')}`);
  console.log(`   圆心不在格点 / 半径非法的：${n(rep.badCentre)}`);
  rep.badCentre.slice(0, 6).forEach((s) => console.log(`     · ${s}`));
  console.log('\n③ 场层划分（I4）');
  console.log(`   矩形 ${field.length} 个，Σ面积 ${area.toFixed(0)}，画布 ${VB.w * VB.h} → ${area === VB.w * VB.h ? '✅ 精确铺满' : '✗ 不等'}`);
  console.log('\n④ 层内不交（I5）');
  for (const layer of ['field', 'big', 'small']) {
    const g = rep.cells.filter((c) => c.layer === layer);
    const keys = new Set();
    let dup = 0;
    let outside = 0;
    for (const s of g) {
      // bbox 的角落会因浮点落在格线左侧 1e-12，先吸到最近的半格再取格号
      const c0 = Math.floor(Math.round(s.bb[0] / HALF) / 2);
      const r0 = Math.floor(Math.round(s.bb[1] / HALF) / 2);
      const k = `${c0},${r0}`;
      if (keys.has(k)) dup++;
      keys.add(k);
      // 形必须完全落在自己那格里（⇒ 每格最多一个 ⇒ 两两不交）
      const inCell =
        s.bb[0] >= c0 * P - 1e-6 && s.bb[1] >= r0 * P - 1e-6 &&
        s.bb[2] <= c0 * P + P + 1e-6 && s.bb[3] <= r0 * P + P + 1e-6;
      if (!inCell) outside++;
    }
    console.log(
      `   ${layer.padEnd(6)} ${String(g.length).padStart(2)} 个，跨格重复 ${dup}，越出本格 ${outside} → ${
        dup === 0 && outside === 0 ? '✅ 每格最多一个且不出格' : '✗'
      }`
    );
  }
  console.log('\n⑤ 弧与格线正交（I6）');
  console.log(`   端点上半径向量不轴平行的：${n(rep.badTangent)}`);
  rep.badTangent.slice(0, 6).forEach((s) => console.log(`     · ${s}`));
  const ok = !rep.offGrid.length && !rep.badCentre.length && !rep.badTangent.length && area === VB.w * VB.h;
  console.log(`\n${ok ? '✅ I1–I6 全过' : '✗ 有违规'}`);
  process.exit(ok ? 0 : 1);
} else {
  paths.forEach((p, i) => console.log(`[${i}] c-${p.cls} (${p.layer}) ${p.d.length}B\n${p.d}\n`));
}
