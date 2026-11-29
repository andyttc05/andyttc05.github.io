# rain.meow

时雨时猫的个人网站，包含项目、动态、照片与个人介绍。[访问网站](https://andyttc05.github.io/)

## 本地开发

```sh
npm ci
npm run serve
```

打开 http://127.0.0.1:8788 。编辑 `index.html`、`pages/` 下的手写页面，以及 `assets/css/` 和 `assets/js/` 下未压缩的源文件。

## 构建与检查

```sh
npm run build
npm run check
node tools/geo-model.mjs --check
npm run audit:geo
```

构建会生成压缩文件与内容哈希。将源文件、压缩产物及更新后的 HTML 一起提交到 `main`，由 GitHub Pages 发布。几何图版的渲染检查需要 Playwright 和 Chromium。

## 相簿

照片托管在 R2。修改 `assets/photos/manifest.json`、相簿模板 `pages/album.html` 或首屏脚本 `plate.js`、`album-strip.js` 后运行以下命令。生成器会更新照片墙、相簿索引及 `pages/albums/` 下的静态页面。

```sh
python3 tools/photos-data.py
npm run build
npm run check
```
