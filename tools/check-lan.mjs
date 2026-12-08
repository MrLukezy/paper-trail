// 内网链接自检：用真实 http 地址打开游戏，确认能启动、能开打、能截图
//   node tools/check-lan.mjs http://10.1.21.247:8123/
import { launch, sleep } from './browser.mjs';

const url = process.argv[2];
if (!url) {
  console.error('usage: node tools/check-lan.mjs <url>');
  process.exit(2);
}
const { browser, page, logs } = await launch({ width: 1280, height: 720, dpr: 1 });
const t0 = Date.now();
const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
console.log('HTTP', res.status(), '|', url, '| load', Date.now() - t0, 'ms');
await page.waitForFunction(() => window.__pt && window.__pt.game, null, { timeout: 120000 });
console.log('booted, gpu:', await page.evaluate(() => window.__pt.gpu));
console.log('quality (auto):', await page.evaluate(() => window.__pt.quality.name));
await page.evaluate(() => window.__pt.manual(true));
await page.keyboard.press('Enter');
await page.evaluate(() => window.__pt.step(60 * 6));
const s = await page.evaluate(() => {
  const g = window.__pt.game, p = g.player;
  return { state: g.state, wave: g.waveIdx + 1, hp: p.hp, enemies: g.enemies.length, playTime: +g.playTime.toFixed(1) };
});
console.log('after 6s:', JSON.stringify(s));
await page.evaluate(() => window.__pt.render());
await sleep(400);
await page.screenshot({ path: 'shots/lan-check.png' });
const errs = logs.filter((l) => /pageerror|\[error\]/i.test(l));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
await browser.close();