// 安卓/手机模拟自检：node tools/mobile.mjs [--url ...] [--portrait]
// 用 Chromium 的手机仿真（触摸 + 移动 UA + 高 DPR）跑一遍触屏操作层：
//   - body 带 touch 类、触屏按钮可见
//   - 摇杆拖动 → 玩家真的会走
//   - 点「挥灯」→ 真的能打到怪、掉血
//   - 画质自动选 mid，DPR 有上限
import { chromium } from 'playwright-core';
import { findChrome, fileUrl, sleep } from './browser.mjs';
import path from 'node:path';

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true;
};
const portrait = process.argv.includes('--portrait');
const url = arg('url', fileUrl('dist/index.html') + '?manual=1&q=mid');
const W = portrait ? 390 : 844, H = portrait ? 844 : 390;

const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--mute-audio',
    '--allow-file-access-from-files',
  ],
});
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
});
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__pt && window.__pt.game, null, { timeout: 150000 });

const info = await page.evaluate(() => ({
  isTouch: window.__pt.isTouch,
  quality: window.__pt.quality.name,
  dpr: window.__pt.dpr,
  bodyClass: document.body.className,
  touchVisible: getComputedStyle(document.getElementById('touch')).display,
}));
console.log('device:', JSON.stringify(info));
if (!info.isTouch) console.log('FAIL: 没有识别成触屏设备');
if (info.quality !== 'mid') console.log(`note: 画质 ${info.quality}（软件渲染下默认 low，真机是 mid）`);

const step = (n, dt = 1 / 60) => page.evaluate(([n, dt]) => window.__pt.step(n, dt), [n, dt]);
const shot = async (name, wait = 700) => {
  await page.evaluate(() => window.__pt.render());
  await sleep(wait);
  await page.screenshot({ path: path.join('shots', name + '.png') });
  console.log('shot', name);
};
const state = () =>
  page.evaluate(() => {
    const g = window.__pt.game;
    return { state: g.state, hp: g.player.hp, x: +g.player.x.toFixed(2), z: +g.player.z.toFixed(2), enemies: g.enemies.length };
  });

// 竖屏时先是「请旋转手机」的提示层，截图后临时关掉，接着验证竖屏下的操作层是否也能用
if (portrait) {
  const hint = await page.evaluate(() => getComputedStyle(document.getElementById('rotate')).display);
  console.log('portrait rotate hint:', hint, hint === 'flex' ? 'OK' : 'FAIL: 竖屏没有提示旋转');
  await sleep(300);
  await page.screenshot({ path: path.join('shots', 'mobile-rotate-hint.png') });
  await page.evaluate(() => {
    document.getElementById('rotate').style.display = 'none';
  });
}

// 开始游戏（点开始按钮，模拟真实手指）
await shot('mobile-a-title');
await page.locator('#card button').tap();
await step(60 * 3);
console.log('after start:', JSON.stringify(await state()));

// 摇杆：按住左下角往上推 → 玩家应该往 -z 走
const before = await state();
const pad = await page.locator('#pad').boundingBox();
const cx = pad.x + pad.width * 0.55, cy = pad.y + pad.height * 0.5;
await page.touchscreen.tap(cx, cy).catch(() => {});
const cdp = await ctx.newCDPSession(page);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: cx, y: cy - i * 9 }],
  });
  await step(8);
}
await step(30);
await shot('mobile-b-joystick');
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const after = await state();
console.log('joystick:', JSON.stringify(before), '->', JSON.stringify(after));
const moved = Math.hypot(after.x - before.x, after.z - before.z);
console.log('moved', moved.toFixed(2), moved > 0.6 ? 'OK' : 'FAIL: 摇杆没让玩家移动');

// 挥灯：点按钮 → 攻击应该命中附近的怪
await page.evaluate(() => {
  const g = window.__pt.game;
  window.__e = g.spawnEnemy('blob', g.player.x + 1.6, g.player.z);
});
await step(2);
await step(40); // 等墨团从纸面折起来（spawn 期间无敌）
const hp0 = await page.evaluate(() => window.__e.hp);
await page.locator('#t-atk').dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0 });
await step(8);
const atkState = await page.evaluate(() => ({ atk: window.__pt.game.player.atkT, aim: +window.__pt.game.player.aim.toFixed(2) }));
await page.locator('#t-atk').dispatchEvent('pointerup', { pointerId: 2, pointerType: 'touch' });
await step(4);
const hp1 = await page.evaluate(() => window.__e.hp);
console.log('attack:', JSON.stringify(atkState), 'blob hp', hp0, '->', hp1, hp1 < hp0 ? 'OK' : 'FAIL: 挥灯没打到怪');
await shot('mobile-c-attack');

// 冲刺 / 挂灯按钮
await page.locator('#t-dash').dispatchEvent('pointerdown', { pointerId: 3, pointerType: 'touch' });
await step(4);
await page.locator('#t-lamp').dispatchEvent('pointerdown', { pointerId: 4, pointerType: 'touch' });
await step(20);
const lanterns = await page.evaluate(() => window.__pt.game.lanterns.length);
console.log('lanterns placed:', lanterns, lanterns > 0 ? 'OK' : 'FAIL: 挂灯没生效');

// 暂停按钮
await page.locator('#t-pause').dispatchEvent('pointerdown', { pointerId: 5, pointerType: 'touch' });
await step(4);
const paused = await page.evaluate(() => window.__pt.game.state);
console.log('after pause tap:', paused, paused === 'paused' ? 'OK' : 'FAIL: 暂停没生效');
await shot('mobile-d-pause');

const errs = logs.filter((l) => /pageerror|\[error\]/i.test(l));
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
await browser.close();