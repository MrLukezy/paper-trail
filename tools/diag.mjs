// 诊断：加载页面，打印控制台输出与启动状态
import { launch, fileUrl, sleep } from './browser.mjs';

const url = fileUrl('dist/index.html') + '?q=' + (process.argv[2] || 'low') + '&manual=1';
const { browser, page, logs } = await launch({ width: 1280, height: 720, dpr: 1 });
await page.goto(url);
for (let i = 0; i < 12; i++) {
  await sleep(2500);
  const ok = await page.evaluate(() => !!(window.__pt && window.__pt.game));
  if (ok) break;
}
console.log('booted:', await page.evaluate(() => !!(window.__pt && window.__pt.game)));
console.log(logs.filter((l) => !/ReadPixels/.test(l)).join('\n') || 'console clean');
await browser.close();
