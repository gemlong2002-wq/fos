/* ============================================================
   build.js — 預先編譯 JSX（2026-12-22）
   目的：原本改版後第一次開頁，手機要先下載 Babel（約 3MB）再把整段 JSX 現場編譯，會卡好幾秒。
   這支把 index.html 裡 <script type="text/babel"> 的原始碼，用與網頁完全相同的 Babel 版本（7.23.6）
   與設定編譯成 repo 根目錄的 app.compiled.js，第一行標記原始碼雜湊。
   網頁頁尾的載入器：Cache Storage 沒命中時先抓 app.compiled.js，雜湊相符就直接執行；
   不相符（有人改了 index.html 卻沒重新編譯）才退回原本的「載 Babel 現場編譯」，所以畫面永遠正確。

   用法（在 tests/ 下）：
     npm run build          重新產生 ../app.compiled.js（改完 index.html、commit 前跑）
     node build.js --check  只檢查 app.compiled.js 是否與 index.html 一致（npm test 會跑，不一致就失敗）
   ============================================================ */
const fs = require('fs');
const path = require('path');
const Babel = require('babel-standalone-pinned');   // = @babel/standalone@7.23.6，與 index.html 載入的 CDN 版本相同

const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'index.html');
const OUT_PATH = path.join(ROOT, 'app.compiled.js');
const OPEN_TAG = '<script type="text/babel" data-presets="react">';

function extractSource(html) {
  html = html.replace(/\r\n?/g, '\n');                       // 瀏覽器解析 HTML 時會把換行統一成 \n
  const a = html.indexOf(OPEN_TAG);
  if (a < 0) throw new Error('index.html 找不到 ' + OPEN_TAG);
  const start = a + OPEN_TAG.length;
  const end = html.indexOf('</script>', start);
  if (end < 0) throw new Error('index.html 的 text/babel 區塊沒有結尾 </script>');
  return html.slice(start, end);
}

// 與頁尾載入器完全相同的 FNV-1a 雜湊（以 UTF-16 code unit 計）
function sourceKey(src) {
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + '-' + src.length;
}

function build() {
  const src = extractSource(fs.readFileSync(HTML_PATH, 'utf8'));
  const code = Babel.transform(src, {
    filename: 'Inline Babel script',
    presets: ['react'],
    plugins: ['transform-class-properties', 'transform-object-rest-spread', 'transform-flow-strip-types'],
    targets: { browsers: undefined }
  }).code;
  return '/*fos-jsx:' + sourceKey(src) + '*/\n' + code;
}

if (require.main === module) {
  const out = build();
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
    if (cur !== out) {
      console.log('✗ app.compiled.js 與 index.html 不一致：改了 index.html 之後請在 tests/ 執行 npm run build 再 commit');
      process.exit(1);
    }
    console.log('✓ app.compiled.js 與 index.html 一致（' + out.slice(0, out.indexOf('*/') + 2) + '）');
  } else {
    fs.writeFileSync(OUT_PATH, out);
    console.log('已產生 app.compiled.js（' + Math.round(out.length / 1024) + ' KB，' + out.slice(0, out.indexOf('*/') + 2) + '）');
  }
}

module.exports = { build, extractSource, sourceKey };
