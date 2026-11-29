#!/usr/bin/env node
/* 资源压缩（2026-10-17 性能轮）
 * ---------------------------------------------------------------------------
 * 这个站一直坚持「纯静态、零构建」，但 style.css 里 75% 的字节是设计注释：
 *   源文件 428 KB，gzip 后还有 160 KB —— 移动端 4G 上光这一份 CSS 就是 ~1.1s，
 *   而它挡在首屏前面（render-blocking）。把注释与空白压掉之后：
 *   17 KB gzip，同等网络下少 0.9s 左右。
 * 所以加这一步**只做压缩**的构建，页面本身仍然是手写 HTML，不引入打包器、不改结构。
 *
 * 用法：
 *   node tools/minify.mjs            # 生成 *.min.css / *.min.js + minifest
 *   node tools/minify.mjs --check    # 只校验：产物是否与源文件同步（CI / stamp 用）
 *
 * 规则：
 *   · 源文件**才是真相**。改样式/脚本改 .css/.js，然后跑 `npm run build`
 *     （= minify + stamp --write，一条命令把产物和 ?v= 都更新掉）。
 *   · 产物与源文件同目录同名 + `.min`，**目录深度不变** ⇒ fonts.css 里那 16 条
 *     url('../fonts/…') 不用改写，相对路径仍然成立。
 *   · 页面上引用的是产物；`tools/stamp.mjs` 的 MIN 检查会拿 minifest 对源文件哈希，
 *     改了源忘了重新构建 ⇒ stamp 直接报红，不会静默发旧样式。
 *   · CSS 用 lightningcss（Rust，能正确处理 calc()/color-mix()/@supports/自定义属性），
 *     JS 用 terser。两者都只改写字节，不改语义。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'lightningcss';
import { minify as minifyJs } from 'terser';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = 'assets/minifest.json';

/* 要压缩的资源。刻意是**白名单**，不是 glob：
   · assets/data/posts.js、assets/js/photos-data.js 是数据（stamp 还要解析），压了没意义还添风险
   · canvas-nest.js / canvas-ribbons.js 已全站退役，别再压它们（压了也没人引） */
const TARGETS = [
  { src: 'assets/css/style.css', out: 'assets/css/style.min.css' },
  { src: 'assets/css/fonts.css', out: 'assets/css/fonts.min.css' },
  { src: 'assets/css/loader.css', out: 'assets/css/loader.min.css' },
  { src: 'assets/css/lightbox.css', out: 'assets/css/lightbox.min.css' },
  { src: 'assets/css/home-fluid.css', out: 'assets/css/home-fluid.min.css' },
  { src: 'assets/js/script.js', out: 'assets/js/script.min.js' },
  { src: 'assets/js/loader.js', out: 'assets/js/loader.min.js' },
  { src: 'assets/js/home-fluid.js', out: 'assets/js/home-fluid.min.js' },
  { src: 'assets/js/lightbox.js', out: 'assets/js/lightbox.min.js' },
  { src: 'assets/js/photos.js', out: 'assets/js/photos.min.js' },
  { src: 'assets/js/projects-carousel.js', out: 'assets/js/projects-carousel.min.js' },
  { src: 'assets/js/about-loop.js', out: 'assets/js/about-loop.min.js' },
  { src: 'assets/js/i18n.js', out: 'assets/js/i18n.min.js' },
];

const BANNER_CSS = (n) => `/*! ${n} 的压缩产物 —— 改源文件后跑 npm run build，别改这里 */\n`;
const BANNER_JS = (n) => `/*! ${n} 的压缩产物 —— 改源文件后跑 npm run build，别改这里 */\n`;

const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);
const kb = (n) => `${(n / 1024).toFixed(1)}K`;

function buildCss(rel, code) {
  const result = transform({
    filename: rel,
    /* lightningcss 要二进制：传字符串会抛 "Get TypedArray info failed" */
    code: Buffer.isBuffer(code) ? code : Buffer.from(code, 'utf8'),
    minify: true,
    /* 不降级语法：站点本来就是现代浏览器（color-mix / oklch / @view-transition 都在用），
       让 lightningcss 只做压缩，别替我们加前缀或改写写法。 */
    targets: { chrome: 111 << 16, safari: 16 << 16, firefox: 113 << 16 },
  });
  const text = result.code.toString('utf8');

  /* 卫生检查：不锁"花括号个数"（lightningcss 会合并选择器 / 去掉空规则，
     那个数字本来就不该相等），只锁**语义骨架**：
       · 每个 @keyframes 名字还在（动画被吃掉是最隐蔽的一类损坏）
       · 每个自定义属性名还在（token 被吃掉 = 全站配色/尺寸一起塌）
       · 大的 at-rule 类型还在
     对不上宁可让构建失败 —— 比"样式悄悄少了一条"便宜得多。 */
  /* ⚠️ 源文件里那些「已删除」的墓碑注释也会写出 @keyframes 名字（例如 pj-swing），
     所以比对前必须先剥注释，否则永远在报假红。 */
  const srcCode = code.replace(/\/\*[\s\S]*?\*\//g, '');
  const names = (re) => new Set((srcCode.match(re) || []).map((x) => x.trim()));
  const outNames = (re) => new Set((text.match(re) || []).map((x) => x.trim()));
  for (const [label, re] of [
    ['@keyframes', /@keyframes\s+[\w-]+/g],
    ['自定义属性', /--[\w-]+\s*:/g],
    ['@view-transition', /@view-transition/g],
    ['@supports', /@supports/g],
  ]) {
    const missing = [...names(re)].filter((n) => !outNames(re).has(n));
    if (missing.length) {
      throw new Error(`${rel}: 压缩后丢了 ${label} —— ${missing.slice(0, 5).join(' / ')}`);
    }
  }

  /* 前缀属性守卫（2026-10-18）。
     坑：源文件里把无前缀那条写在 -webkit- **前面**（`backdrop-filter: v; -webkit-backdrop-filter: v`），
     lightningcss 会把两条合并成一条「带前缀的」—— 产物只剩 `-webkit-backdrop-filter`。
     Chrome 不认这个前缀（只有 Safari 认）⇒ 模糊整条失效，导航条掉成一层半透明白底，
     主人报的「导航栏怎么变得那么透明」就是这个。
     为什么查**源文件**而不是产物：产物里别处还有同名的合法声明（.hero-glass 等），
     "产物里有没有这个属性"这种存在性检查永远为真，抓不到"某一条被吞"。这里直接按
     「一个声明块内，无前缀在前 + -webkit- 在后」这条书写模式拦，命中即构建失败。
     ⚠️ 加新属性到这张表时写「属性名」，别带前缀。 */
  for (const prop of ['backdrop-filter']) {
    const bareFirst = new RegExp(
      `(?:^|[;{\\s])${prop}\\s*:[^;}]*;\\s*-webkit-${prop}\\s*:`,
      'm'
    );
    if (bareFirst.test(srcCode)) {
      throw new Error(
        `${rel}: ${prop} 的无前缀声明写在了 -webkit- 前面 —— 压缩后会被吞掉，Chrome 上等于没写。` +
          `把 -webkit-${prop} 挪到前面（中间那条注释里写了原因）`
      );
    }
  }
  return BANNER_CSS(rel.split('/').pop()) + text;
}

async function buildJs(rel, code) {
  const result = await minifyJs(code, {
    compress: { passes: 2 },
    mangle: true,
    format: { comments: /^!/ },
    /* 这些文件都是普通脚本（IIFE），没有 ESM 语法 */
    module: false,
  });
  if (!result.code) throw new Error(`${rel}: terser 没有输出`);
  const text = BANNER_JS(rel.split('/').pop()) + result.code;
  /* 语法自检：能 new Function 就说明没被压坏（不执行，只解析） */
  try {
    new Function(text);
  } catch (e) {
    throw new Error(`${rel}: 压缩产物语法不合法（${e.message}）`);
  }
  return text;
}

const check = process.argv.includes('--check');

if (check) {
  if (!existsSync(join(ROOT, MANIFEST))) {
    console.error(`MIN  ✗ 缺少 ${MANIFEST} —— 先跑 npm run build`);
    process.exit(1);
  }
  const man = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8'));
  const bad = [];
  for (const t of TARGETS) {
    const entry = man.entries[t.src];
    const outPath = join(ROOT, t.out);
    if (!entry) { bad.push(`${t.src}: minifest 里没有这条 —— 重新构建`); continue; }
    if (!existsSync(outPath)) { bad.push(`${t.out}: 产物不存在 —— 重新构建`); continue; }
    const srcNow = sha(readFileSync(join(ROOT, t.src)));
    if (srcNow !== entry.srcHash) {
      bad.push(`${t.src}: 源文件在构建之后改过（哈希 ${srcNow} ≠ ${entry.srcHash}）—— 跑 npm run build`);
      continue;
    }
    const outNow = sha(readFileSync(outPath));
    if (outNow !== entry.outHash) bad.push(`${t.out}: 产物被手改过（哈希 ${outNow} ≠ ${entry.outHash}）—— 跑 npm run build`);
  }
  if (bad.length) {
    console.error('MIN  ✗ 压缩产物与源文件不同步：');
    for (const b of bad) console.error('       - ' + b);
    process.exit(1);
  }
  console.log(`MIN  ✓ ${TARGETS.length} 份产物与源文件同步`);
  process.exit(0);
}

mkdirSync(join(ROOT, 'assets'), { recursive: true });
const entries = {};
const rows = [];

for (const t of TARGETS) {
  const srcPath = join(ROOT, t.src);
  if (!existsSync(srcPath)) throw new Error(`源文件不存在: ${t.src}`);
  const code = readFileSync(srcPath, 'utf8');
  const out = t.src.endsWith('.css') ? buildCss(t.src, code) : await buildJs(t.src, code);
  const outBuf = Buffer.from(out, 'utf8');
  writeFileSync(join(ROOT, t.out), outBuf);
  entries[t.src] = {
    out: t.out,
    srcHash: sha(code),
    outHash: sha(outBuf),
  };
  const rawBytes = Buffer.byteLength(code);
  rows.push([t.src, rawBytes, outBuf.length]);
}

writeFileSync(
  join(ROOT, MANIFEST),
  JSON.stringify({ note: '由 tools/minify.mjs 生成；别手改。', entries }, null, 2) + '\n'
);

let rawAll = 0, minAll = 0;
for (const [name, raw, min] of rows) {
  rawAll += raw; minAll += min;
  console.log(`  ${name.padEnd(36)} ${kb(raw).padStart(9)} → ${kb(min).padStart(9)}  ${(((1 - min / raw) * 100) | 0)}%`);
}
console.log(`  ${'合计'.padEnd(34)} ${kb(rawAll).padStart(9)} → ${kb(minAll).padStart(9)}  ${(((1 - minAll / rawAll) * 100) | 0)}%`);
console.log(`MIN  ✓ ${TARGETS.length} 份产物已写入 + ${MANIFEST}`);
console.log('     下一步：node tools/stamp.mjs --write（npm run build 已含）把页面上的 ?v= 重新盖章');
