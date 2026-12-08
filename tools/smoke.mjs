// WebGL2 capability smoke test in headless Chrome.
import { launch, fileUrl, sleep } from './browser.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const html = `<!doctype html><canvas id=c width=64 height=64></canvas><script>
const gl = document.getElementById('c').getContext('webgl2');
const out = { webgl2: !!gl };
if (gl) {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  out.renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  out.cbf = !!gl.getExtension('EXT_color_buffer_float');
  out.cbhf = !!gl.getExtension('EXT_color_buffer_half_float');
  out.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
  out.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  out.aniso = !!gl.getExtension('EXT_texture_filter_anisotropic');
}
window.__out = out;
</script>`;
const tmp = path.join(os.tmpdir(), 'pt-smoke.html');
fs.writeFileSync(tmp, html);
const { browser, page, logs } = await launch();
await page.goto(fileUrl(tmp));
await sleep(300);
console.log(JSON.stringify(await page.evaluate(() => window.__out), null, 2));
if (logs.length) console.log(logs.join('\n'));
await browser.close();
