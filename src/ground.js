// 地面纸页绘制：底色斑驳、小径、河流、印花小图案；以及墨渍贴图
import { mulberry32, makeCanvas, TAU, pick } from './util.js';
import { PAGE, riverZ, RIVER_HALF, TRAIL, distToTrail, inRiver, BRIDGE } from './layout.js';

export function paintGround(size = 4096) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const S = size / PAGE;
  const X = (x) => (x + PAGE / 2) * S;
  const Z = (z) => (z + PAGE / 2) * S;
  const rng = mulberry32(4711);

  // 1. 底色 + 大块斑驳
  ctx.fillStyle = '#dbc9a0';
  ctx.fillRect(0, 0, size, size);
  const tones = ['128,112,62', '255,246,218', '120,132,72', '198,150,84', '150,96,60'];
  for (let i = 0; i < 560; i++) {
    const x = rng() * size, y = rng() * size, r = (1.5 + rng() * rng() * 9) * S;
    const tone = pick(rng, tones);
    const a = 0.045 + rng() * 0.075;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${tone},${a})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const stroke = (pts, w, col) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * S;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  };

  // 2. 小径：毛边圆点 + 平滑的芯
  ctx.fillStyle = '#ede2c4';
  for (const [x, z] of TRAIL) {
    for (let k = 0; k < 2; k++) {
      const r = 1.42 + rng() * 0.34;
      ctx.beginPath();
      ctx.arc(X(x + (rng() - 0.5) * 0.34), Z(z + (rng() - 0.5) * 0.34), r * S, 0, TAU);
      ctx.fill();
    }
  }
  const tp = TRAIL.map(([x, z]) => [X(x), Z(z)]);
  stroke(tp, 2.5, '#f0e7cd');
  stroke(tp, 1.25, '#f6efdc');
  // 小径上的碎石点
  for (let i = 0; i < 420; i++) {
    const [x, z] = TRAIL[Math.floor(rng() * TRAIL.length)];
    const px = X(x + (rng() - 0.5) * 2.4), pz = Z(z + (rng() - 0.5) * 2.4);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(176,150,104,0.55)' : 'rgba(255,250,236,0.7)';
    ctx.beginPath();
    ctx.arc(px, pz, (0.03 + rng() * 0.06) * S, 0, TAU);
    ctx.fill();
  }

  // 3. 河流：像另一张纸盖在上面（奶油纸边 + 由浅到深的三层水色）
  const river = [];
  for (let x = -PAGE / 2 - 3; x <= PAGE / 2 + 3; x += 0.5) river.push([X(x), Z(riverZ(x))]);
  stroke(river, RIVER_HALF * 2 + 0.85, '#fbf2da');
  stroke(river, RIVER_HALF * 2 + 0.16, '#3f8f86');
  stroke(river, RIVER_HALF * 2, '#84c8b8');
  stroke(river, RIVER_HALF * 2 * 0.74, '#63b3a6');
  stroke(river, RIVER_HALF * 2 * 0.44, '#4c9f94');
  // 水波短线
  ctx.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const x = (rng() - 0.5) * PAGE, off = (rng() - 0.5) * 2 * (RIVER_HALF - 0.35);
    const z = riverZ(x) + off, len = 0.5 + rng() * 1.1;
    ctx.strokeStyle = rng() < 0.7 ? 'rgba(206,240,228,0.55)' : 'rgba(52,128,120,0.45)';
    ctx.lineWidth = (0.05 + rng() * 0.05) * S;
    ctx.beginPath();
    ctx.moveTo(X(x), Z(z));
    ctx.quadraticCurveTo(X(x + len * 0.5), Z(z - 0.12 + rng() * 0.24), X(x + len), Z(z));
    ctx.stroke();
  }

  // 4. 印花小图案：小花、草叶、十字针脚
  const petal = ['#fff6dc', '#f6d77a', '#f0a04a', '#e86a4a'];
  for (let i = 0; i < 2600; i++) {
    const x = (rng() - 0.5) * PAGE, z = (rng() - 0.5) * PAGE;
    if (inRiver(x, z, 0.7) || distToTrail(x, z) < 1.75) continue;
    const near = distToTrail(x, z) < 5 || rng() < 0.45; // 小径两侧更密
    if (!near) continue;
    const px = X(x), pz = Z(z), k = rng();
    if (k < 0.42) {
      // 五瓣小花
      const r = (0.07 + rng() * 0.07) * S, col = pick(rng, petal);
      ctx.fillStyle = col;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU + rng() * 0.3;
        ctx.beginPath();
        ctx.arc(px + Math.cos(a) * r, pz + Math.sin(a) * r * 0.8, r * 0.72, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#d9601f';
      ctx.beginPath();
      ctx.arc(px, pz, r * 0.55, 0, TAU);
      ctx.fill();
    } else if (k < 0.8) {
      // 草叶
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(111,132,64,0.85)' : 'rgba(63,107,74,0.8)';
      ctx.lineWidth = 0.05 * S;
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(px + b * 0.09 * S, pz);
        ctx.lineTo(px + b * 0.2 * S, pz - (0.2 + rng() * 0.16) * S);
        ctx.stroke();
      }
    } else {
      // 十字针脚
      const r = 0.11 * S;
      ctx.strokeStyle = 'rgba(255,250,236,0.85)';
      ctx.lineWidth = 0.04 * S;
      ctx.beginPath();
      ctx.moveTo(px - r, pz - r * 0.7);
      ctx.lineTo(px + r, pz + r * 0.7);
      ctx.moveTo(px + r, pz - r * 0.7);
      ctx.lineTo(px - r, pz + r * 0.7);
      ctx.stroke();
    }
  }

  // 5. 桥头两端的踏脚石
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = BRIDGE.x + (rng() - 0.5) * 3.4, z = BRIDGE.z + s * (BRIDGE.halfLen + 0.2 + rng() * 0.9);
      ctx.fillStyle = rng() < 0.5 ? 'rgba(185,155,108,0.9)' : 'rgba(214,191,144,0.9)';
      ctx.beginPath();
      ctx.ellipse(X(x), Z(z), (0.28 + rng() * 0.2) * S, (0.2 + rng() * 0.12) * S, rng() * 3, 0, TAU);
      ctx.fill();
    }
  }

  // 6. 纸页四周压暗
  const vg = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.72);
  vg.addColorStop(0, 'rgba(70,44,20,0)');
  vg.addColorStop(1, 'rgba(70,44,20,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/** 墨渍贴图：墨怪被打散后留在纸上的痕迹 */
export function paintBlot(seed = 1) {
  const S = 256, c = makeCanvas(S, S), ctx = c.getContext('2d');
  const rng = mulberry32(seed * 977 + 13);
  ctx.fillStyle = 'rgba(42,35,64,0.62)';
  for (let i = 0; i < 9; i++) {
    const a = rng() * TAU, d = rng() * 34, r = 30 + rng() * 44;
    ctx.beginPath();
    ctx.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU, d = 60 + rng() * 60, r = 2 + rng() * 7;
    ctx.beginPath();
    ctx.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r, 0, TAU);
    ctx.fill();
  }
  return c;
}
