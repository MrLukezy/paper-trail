// 打包：把 src/ 下的全部代码（含 three）压成单个 dist/index.html，双击即可运行
//   node build.mjs            正式构建
//   node build.mjs --dev      不压缩
//   node build.mjs --placeholder  用占位贴图（美术没就绪时调试引擎）
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const dev = process.argv.includes('--dev');
const placeholder = process.argv.includes('--placeholder');
const artPlugin = {
  name: 'art-source',
  setup(b) {
    b.onResolve({ filter: /\/art\.js$/ }, () => ({ path: path.resolve(placeholder ? 'tools/art-placeholder.js' : 'src/art.js') }));
  },
};
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  minify: !dev,
  write: false,
  target: 'es2020',
  legalComments: 'none',
  plugins: [artPlugin],
  logLevel: 'warning',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync('src/index.html', 'utf8').replace('<!--__SCRIPT__-->', () => `<script>\n${js}\n</script>`);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
console.log(`dist/index.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB${placeholder ? '  (placeholder art)' : ''}`);
