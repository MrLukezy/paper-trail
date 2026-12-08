// 自动试玩 + 截图：node tools/play.mjs [--q high|low] [--w 1280] [--h 720] [--god] [--idle] [--shots 1]
// 用无头 Chrome 打开 dist/index.html，手动步进逻辑，机器人打怪，验证流程并截图。
import { launch, fileUrl, sleep } from './browser.mjs';
import path from 'node:path';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? def : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true;
};
const W = +arg('w', 1280), H = +arg('h', 720), q = arg('q', 'high'), god = !!arg('god', false), idle = !!arg('idle', false), shots = arg('shots', '1') !== '0';
const out = arg('out', 'shots');
const url = fileUrl('dist/index.html') + `?q=${q}&manual=1`;

const { browser, page, logs } = await launch({ width: W, height: H, dpr: 1 });
await page.goto(url);
await page.waitForFunction(() => window.__pt && window.__pt.game, null, { timeout: 120000 });
console.log('gpu:', await page.evaluate(() => window.__pt.gpu), '| quality:', await page.evaluate(() => window.__pt.quality.name));

const shot = async (name, wait = 350) => {
  if (!shots) return;
  await page.evaluate(() => window.__pt.render());
  await sleep(wait);
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log('  shot', name);
};
const step = (n, dt = 1 / 60) => page.evaluate(([n, dt]) => window.__pt.step(n, dt), [n, dt]);
const state = () =>
  page.evaluate(() => {
    const g = window.__pt.game, p = g.player;
    return {
      state: g.state, wave: g.waveIdx + 1, waveState: g.waveState, hp: p.hp, stars: g.stars, kills: g.kills,
      enemies: g.enemies.map((e) => e.type + ':' + e.state + ':' + e.hp), queue: g.queue.length, t: +g.playTime.toFixed(1),
      pos: [+p.x.toFixed(1), +p.z.toFixed(1)], lanterns: g.lanterns.length, shots: g.shots.length, pickups: g.pickups.length, night: +g.night.toFixed(2),
    };
  });

// 机器人：靠近最近的怪并挥灯
const bot = (n) =>
  page.evaluate((n) => {
    const pt = window.__pt, g = pt.game, p = g.player, keys = g.input.keys;
    for (let i = 0; i < n; i++) {
      keys.clear();
      let best = null, bd = 1e9;
      for (const e of g.enemies) {
        if (!e.alive || e.state === 'spawn') continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best && g.state === 'playing') {
        const dx = best.x - p.x, dz = best.z - p.z;
        const reach = 2.3 + best.r;
        if (bd > reach) {
          if (dx > 0.3) keys.add('KeyD');
          if (dx < -0.3) keys.add('KeyA');
          if (dz > 0.3) keys.add('KeyS');
          if (dz < -0.3) keys.add('KeyW');
        } else keys.add('Space');
        if (g.enemies.length >= 5 && g.lanterns.length === 0 && p.lanternCd <= 0 && bd < 4) g.input.pressed.add('KeyE');
      } else if (g.state === 'playing' && p.x > 1) keys.add('KeyA');
      else if (g.state === 'playing' && p.x < -1) keys.add('KeyD');
      pt.step(1, 1 / 60);
    }
    keys.clear();
  }, n);

await step(20);
await shot('01-title', 700);

// 开始
await page.keyboard.press('Enter');
await step(40);
await shot('02-folding');
await step(50);
await shot('03-rising');
await page.evaluate((god) => {
  window.__pt.game.god = god;
}, god);
await step(60 * 3);
console.log('after intro', JSON.stringify(await state()));
await shot('04-wave1-banner', 700);

let lastWave = 0, tookFox = false, tookMoth = false, tookNight = false, tookBoss = false, tookLantern = false, frames = 0;
const maxFrames = 60 * 240;
while (frames < maxFrames) {
  if (idle) await step(120);
  else await bot(120);
  frames += 120;
  const s = await state();
  if (s.wave !== lastWave) {
    lastWave = s.wave;
    console.log(`[wave ${s.wave}] t=${s.t}s hp=${s.hp} stars=${s.stars} kills=${s.kills}`);
  }
  if (!tookFox && s.enemies.some((e) => e.startsWith('fox:windup'))) {
    tookFox = true;
    await shot('05-fox-windup');
  }
  if (!tookMoth && s.enemies.some((e) => e.startsWith('moth')) && s.shots > 0) {
    tookMoth = true;
    await shot('06-moth-shots');
  }
  if (!tookNight && s.wave === 2 && s.enemies.length >= 2) {
    tookNight = true;
    await page.keyboard.press('KeyN');
    await step(120);
    await shot('07-night');
    await page.keyboard.press('KeyN');
  }
  if (!tookLantern && s.lanterns > 0 && s.enemies.length >= 2) {
    tookLantern = true;
    await shot('08-lantern');
  }
  if (!tookBoss && s.enemies.some((e) => e.startsWith('boss'))) {
    tookBoss = true;
    await step(60);
    await shot('09-boss');
  }
  if (s.state === 'dead' || s.state === 'won') {
    console.log(`[${s.state}] t=${s.t}s stars=${s.stars} kills=${s.kills} frames=${frames}`);
    await step(60 * 4);
    await shot('10-' + s.state, 800);
    // 再来一次：按 Enter 应该重新折纸、弹起、回到第 1 波
    await page.keyboard.press('Enter');
    await step(60 * 5);
    const r = await state();
    console.log('after restart', JSON.stringify(r));
    if (r.state !== 'playing' || r.wave !== 1 || r.hp !== 6 || r.enemies.length === 0) console.log('RESTART CHECK FAILED');
    break;
  }
  if (frames % 1200 === 0) console.log('  ...', JSON.stringify(s));
}
const fin = await state();
console.log('final', JSON.stringify(fin));
const errs = logs.filter((l) => /error|pageerror|warn/i.test(l));
console.log(errs.length ? 'CONSOLE ISSUES:\n' + errs.join('\n') : 'console clean');
await browser.close();
