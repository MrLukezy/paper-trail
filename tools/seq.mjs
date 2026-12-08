// 定点截图：node tools/seq.mjs <scenario> [--q high] [--prefix name]
// 用来肉眼检查某个瞬间（弹起过程、挥灯、昼夜、拉远等）
import { launch, fileUrl, sleep } from './browser.mjs';
import path from 'node:path';

const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? def : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true;
};
const scenario = process.argv[2] || 'rise';
const q = arg('q', 'high'), prefix = arg('prefix', scenario), W = +arg('w', 1280), H = +arg('h', 720);
const { browser, page, logs } = await launch({ width: W, height: H, dpr: 1 });
await page.goto(fileUrl('dist/index.html') + `?q=${q}&manual=1`);
await page.waitForFunction(() => window.__pt && window.__pt.game, null, { timeout: 120000 });
const step = (n, dt = 1 / 60) => page.evaluate(([n, dt]) => window.__pt.step(n, dt), [n, dt]);
const shot = async (name, wait = 300) => {
  await page.evaluate(() => window.__pt.render());
  await sleep(wait);
  await page.screenshot({ path: path.join('shots', `${prefix}-${name}.png`) });
  console.log('shot', `${prefix}-${name}`);
};
const begin = async () => {
  await step(10);
  await page.keyboard.press('Enter');
  await step(2);
  await page.evaluate(() => {
    window.__pt.game.god = true;
  });
};

if (scenario === 'rise') {
  await begin();
  for (const [f, name] of [[38, 'a-flat'], [10, 'b-rising1'], [8, 'c-rising2'], [10, 'd-rising3'], [20, 'e-up'], [60, 'f-settled']]) {
    await step(f);
    await shot(name);
  }
} else if (scenario === 'attack') {
  await begin();
  await step(60 * 4);
  await page.evaluate(() => {
    const g = window.__pt.game;
    window.__e = g.spawnEnemy('blob', g.player.x + 2.4, g.player.z);
    window.__e2 = g.spawnEnemy('fox', g.player.x - 2.6, g.player.z + 1.2);
    g.spawnEnemy('moth', g.player.x + 1, g.player.z - 5);
    g.spawnEnemy('boss', g.player.x - 6, g.player.z - 5);
  });
  await step(60);
  await shot('a-idle');
  await page.keyboard.down('Space');
  await step(5);
  await shot('b-swing1');
  await step(9);
  await shot('c-swing2');
  await step(12);
  await shot('d-spin');
  await page.keyboard.up('Space');
  await step(30);
  await shot('e-after');
} else if (scenario === 'rig') {
  // 骨架自检：把朝向/挥灯进度钉死，逐帧看清手臂与灯杖的姿势（配合 --w 2560 --h 1440 放大看）
  await begin();
  await step(60 * 4);
  const pose = async (name, facing, atk, combo, dir) => {
    await page.evaluate(([facing, atk, combo, dir]) => {
      const g = window.__pt.game, p = g.player;
      p.facing = facing; p.atkT = atk; p.combo = combo; p.swingDir = dir;
      p.vx = p.vz = 0; p.kx = p.kz = 0;
    }, [facing, atk, combo, dir]);
    await step(1);
    await shot(name);
  };
  await pose('idle-right', 1, -1, 0, 1);
  await pose('idle-left', -1, -1, 0, 1);
  for (const [i, seg] of [[0, 0.12], [1, 0.4], [2, 0.66], [3, 0.95]]) {
    await pose(`swing1-right-${i}`, 1, seg * 0.2, 0, 1);
  }
  for (const [i, seg] of [[0, 0.12], [1, 0.4], [2, 0.66], [3, 0.95]]) {
    await pose(`swing1-left-${i}`, -1, seg * 0.2, 0, 1);
  }
  await pose('spin-right', 1, 0.12, 2, 1);
  await pose('spin-left', -1, 0.12, 2, 1);
} else if (scenario === 'mouse') {
  await begin();
  await step(60 * 4);
  await page.mouse.move(W * 0.8, H * 0.55);
  await step(2);
  await page.mouse.down();
  await step(5);
  await shot('a-click-right');
  await page.mouse.up();
  await page.mouse.move(W * 0.2, H * 0.45);
  await step(2);
  await page.mouse.down();
  await step(5);
  await shot('b-click-left');
  await page.mouse.up();
  console.log('aim/facing', await page.evaluate(() => [window.__pt.game.player.aim.toFixed(2), window.__pt.game.player.facing]));
} else if (scenario === 'night') {
  await begin();
  await step(60 * 4);
  await page.keyboard.press('KeyN');
  await step(60 * 3);
  await shot('a-night');
  await page.evaluate(() => {
    const g = window.__pt.game;
    g.plantLantern(g.player.x + 3, g.player.z - 1);
    g.spawnEnemy('blob', g.player.x + 4, g.player.z - 2);
    g.spawnEnemy('fox', g.player.x - 4, g.player.z);
  });
  await step(90);
  await shot('b-night-lantern');
  await page.keyboard.press('KeyV');
  await step(120);
  await shot('c-zoomout');
} else if (scenario === 'telegraph') {
  await begin();
  await step(60 * 4);
  // 折狐预警
  await page.evaluate(() => {
    const g = window.__pt.game, p = g.player;
    window.__f = g.spawnEnemy('fox', p.x + 7, p.z - 1);
  });
  await step(50);
  await page.evaluate(() => {
    const f = window.__f;
    f.setState('strafe');
    f.strafeDur = 0;
  });
  await step(22);
  await shot('a-fox-windup');
  await step(20);
  await shot('b-fox-lunge');
  await step(60);
  // 墨蛾吐墨
  await page.evaluate(() => {
    const g = window.__pt.game, p = g.player;
    window.__m = g.spawnEnemy('moth', p.x - 8, p.z - 3);
    window.__m.cd = 0.1;
  });
  await step(75);
  await shot('c-moth-shot');
  // Boss 跳砸预警
  await page.evaluate(() => {
    const g = window.__pt.game, p = g.player;
    for (const e of g.enemies) e.alive = false;
    g.enemies.forEach((e) => e.dispose());
    g.enemies = [];
    window.__b = g.spawnEnemy('boss', p.x + 6, p.z - 4);
  });
  await step(60);
  await page.evaluate(() => {
    window.__b.slamCd = 0;
  });
  await step(34);
  await shot('d-boss-slam-windup');
  await step(30);
  await shot('e-boss-slam');
  await step(40);
  await shot('f-boss-rest');
} else if (scenario === 'south') {
  await begin();
  await step(60 * 4);
  await page.evaluate(() => {
    const p = window.__pt.game.player;
    p.x = -3;
    p.z = 17.6;
  });
  await step(90);
  await shot('a-south-edge');
  await page.evaluate(() => {
    const g = window.__pt.game, p = g.player;
    // 找一棵场内的树，瞬移到它正北 2.6 单位处
    const tree = g.world.root.children.find((c) => c.isGroup && c.children[0] && /^tree_round/.test(c.children[0].userData.name || '') && Math.abs(c.position.x) < 20 && Math.abs(c.position.z) < 17);
    p.x = tree.position.x + 0.3;
    p.z = tree.position.z - 2.6;
    window.__tree = [tree.position.x, tree.position.z];
  });
  await step(60);
  console.log('tree at', await page.evaluate(() => window.__tree));
  await shot('b-behind-tree');
} else if (scenario === 'slash') {
  await begin();
  await step(60 * 4);
  await page.evaluate(() => {
    const g = window.__pt.game, p = g.player;
    g.fx.slash(p.x, 1.05, p.z, 0, 3.2, 1, 30);
    g.fx.slash(p.x, 1.05, p.z + 0.01, Math.PI / 2, 3.2, 1, 30);
    g.fx.slash(p.x, 1.05, p.z + 0.02, Math.PI, 3.2, 1, 30);
  });
  await step(1);
  await shot('a-static');
} else if (scenario === 'pause') {
  await begin();
  await step(60 * 3);
  await page.keyboard.press('Escape');
  await step(5);
  await shot('a-pause', 600);
  await page.keyboard.press('Escape');
  await step(5);
  console.log('state', await page.evaluate(() => window.__pt.game.state));
}
console.log(logs.filter((l) => !/ReadPixels/.test(l)).join('\n') || 'console clean');
await browser.close();
