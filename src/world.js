// 场景搭建：地面、小屋、小桥、树木花草、灯柱、小动物；立体书式弹起/折叠
import * as THREE from 'three';
import { makeCard, paperMaterial, spriteTexture, fxMaterial } from './paper.js';
import { mulberry32, pick, rand, TAU } from './util.js';
import { PAGE, BOUNDS, RIVER_HALF, riverZ, BRIDGE, distToTrail, HOUSE, OPEN_ZONES, PLAYER_START } from './layout.js';
import { paintGround } from './ground.js';

const TREES = [
  { front: 'tree_round_a_front', back: 'tree_round_a_back', r: 0.5, sp: 2.2, sway: 0.016 },
  { front: 'tree_round_b_front', back: 'tree_round_b_back', r: 0.5, sp: 2.2, sway: 0.016 },
  { front: 'tree_round_c_front', back: 'tree_round_c_back', r: 0.5, sp: 2.2, sway: 0.016 },
  { front: 'tree_tall_a_front', back: 'tree_tall_a_back', r: 0.42, sp: 1.7, sway: 0.011 },
  { front: 'tree_tall_b_front', back: 'tree_tall_b_back', r: 0.42, sp: 1.7, sway: 0.011 },
  { front: 'pine_a', back: null, r: 0.5, sp: 2.1, sway: 0.008 },
  { front: 'pine_b', back: null, r: 0.5, sp: 2.1, sway: 0.008 },
];

export function buildWorld(scene, ART, { groundSize = 4096, maxAniso = 8 } = {}) {
  const rng = mulberry32(90210);
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);
  const colliders = [];
  const folds = [];
  const sways = [];
  const lamps = [];
  const occupied = [];
  const occluders = []; // 会挡住玩家的立牌：玩家走到它后面时变淡
  const glowTex = spriteTexture(ART.glow.canvas);

  // ---------- 地面 ----------
  const gtex = spriteTexture(paintGround(groundSize));
  gtex.anisotropy = maxAniso;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(PAGE, PAGE).rotateX(-Math.PI / 2),
    paperMaterial({ map: gtex, mode: 'world', scale: 0.11, amt: 1, side: THREE.FrontSide })
  );
  ground.receiveShadow = true;
  ground.name = 'ground';
  root.add(ground);

  // ---------- 摆放工具 ----------
  const hit = (x, z, r, open = false) => {
    if (distToTrail(x, z) < r + 1.9) return true;
    if (Math.abs(z - riverZ(x)) < RIVER_HALF + r + 0.7) return true;
    for (const o of occupied) if (Math.hypot(x - o.x, z - o.z) < r + o.r) return true;
    if (open) for (const zn of OPEN_ZONES) if (Math.hypot(x - zn.x, z - zn.z) < zn.r + r * 0.5) return true;
    return false;
  };
  const addFold = (obj, x, z, kind = 'tilt') => {
    const f = { obj, kind, t: 1, v: 0, delay: 0, target: 1, d: Math.hypot(x - PLAYER_START.x, z - (PLAYER_START.z - 6)) };
    folds.push(f);
    return f;
  };
  /** 放一张纸片。返回 group（可再挂子层） */
  function place(name, x, z, o = {}) {
    const s = ART[name];
    if (!s) return null;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = o.yaw ?? (rng() - 0.5) * (o.yawJit ?? 0.5);
    const card = makeCard(s, { lean: o.lean ?? 0.08, scale: o.scale ?? 1 });
    card.userData.name = name;
    g.add(card);
    root.add(g);
    const occ = { x, z, w: s.w * (o.scale ?? 1), h: s.h * (o.scale ?? 1), mats: [card.material], cur: 1, last: 1, low: 0.5 };
    // 只有场内和南侧的立牌才可能挡住视线；矮小的花草只对玩家让路
    occ.rel = Math.abs(x) < BOUNDS.maxX + 4 && z > BOUNDS.minZ - 3 && z < BOUNDS.maxZ + 14;
    occluders.push(occ);
    addFold(g, x, z);
    if (o.sway) sways.push({ obj: g, amp: o.sway, ph: rng() * TAU, sp: 0.8 + rng() * 0.7 });
    if (o.collide) colliders.push({ type: 'circle', x, z, r: o.collide });
    if (o.occ !== 0) occupied.push({ x, z, r: o.occ ?? 1 });
    return g;
  }
  function placeTree(kind, x, z, scale, layered = true) {
    const g = place(kind.front, x, z, { scale, lean: 0.1, sway: kind.sway, collide: kind.r, yawJit: 0.45 });
    if (kind.back && layered) {
      const b = makeCard(ART[kind.back], { lean: 0.1, scale: scale * 1.1 });
      b.position.set(0, 0, -0.42);
      g.add(b);
      const occ = occluders[occluders.length - 1];
      occ.mats.push(b.material);
      occ.low = 0.3; // 两层叠着，单层再淡一点
    }
    return g;
  }
  const inside = () => [rand(rng, BOUNDS.minX + 1, BOUNDS.maxX - 1), rand(rng, BOUNDS.minZ + 1, BOUNDS.maxZ - 1)];
  const sampleRing = (a, b) => {
    for (let k = 0; k < 80; k++) {
      const x = rand(rng, -PAGE / 2 + 3, PAGE / 2 - 3), z = rand(rng, -PAGE / 2 + 3, PAGE / 2 - 3);
      const ox = Math.max(BOUNDS.minX - x, 0, x - BOUNDS.maxX), oz = Math.max(BOUNDS.minZ - z, 0, z - BOUNDS.maxZ);
      const out = Math.hypot(ox, oz);
      if (out >= a && out <= b) return [x, z];
    }
    return null;
  };
  function scatter(count, sampler, r, fn, open = false) {
    let placed = 0;
    for (let tries = 0; tries < count * 60 && placed < count; tries++) {
      const p = sampler();
      if (!p || hit(p[0], p[1], r, open)) continue;
      fn(p[0], p[1]);
      placed++;
    }
    return placed;
  }

  // ---------- 小屋 ----------
  {
    const { x, z, yaw, w: W, d: D, wallH: H, roofH: RH } = HOUSE;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    const mk = (name, extra = {}) => paperMaterial({ map: spriteTexture(ART[name].canvas), mode: 'local', side: THREE.DoubleSide, ...extra });
    const wallF = mk('house_wall_front');
    const wallS = mk('house_wall_side');
    const warm = new THREE.Color(0xffc56a);
    if (ART.house_wall_front_glow) {
      wallF.emissiveMap = spriteTexture(ART.house_wall_front_glow.canvas);
      wallF.emissive = warm;
    }
    if (ART.house_wall_side_glow) {
      wallS.emissiveMap = spriteTexture(ART.house_wall_side_glow.canvas);
      wallS.emissive = warm;
    }
    const plain = paperMaterial({ color: 0xe9dcc0, mode: 'local' });
    const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [wallS, wallS, plain, plain, wallF, wallS]);
    box.position.y = H / 2;
    box.castShadow = true;
    g.add(box);
    // 山墙三角
    const gs = ART.house_gable;
    const gableMat = paperMaterial({ map: spriteTexture(gs.canvas), mode: 'local', side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const geo = new THREE.BufferGeometry();
      const px = (sx * W) / 2;
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([px, H, (D / 2) * sx, px, H, (-D / 2) * sx, px, H + RH, 0]), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([sx, 0, 0, sx, 0, 0, sx, 0, 0]), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.5, 1]), 2));
      const m = new THREE.Mesh(geo, gableMat);
      m.castShadow = true;
      g.add(m);
    }
    // 屋顶两片
    const rs = ART.house_roof;
    const roofTex = spriteTexture(rs.canvas);
    roofTex.wrapS = THREE.RepeatWrapping;
    const roofMat = paperMaterial({ map: roofTex, mode: 'local', side: THREE.DoubleSide });
    const x0 = -W / 2 - 0.35, x1 = W / 2 + 0.35, ey = H - 0.14, ez = D / 2 + 0.42, ry = H + RH;
    for (const sz of [-1, 1]) {
      const geo = new THREE.BufferGeometry();
      const P = [x0, ey, ez * sz, x1, ey, ez * sz, x1, ry, 0, x0, ry, 0];
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
      // 斜面法线：与坡面方向 (0, ry-ey, -sz*ez) 垂直
      const nn = new THREE.Vector3(0, ez, sz * (ry - ey)).normalize();
      const N = [0, nn.y, nn.z, 0, nn.y, nn.z, 0, nn.y, nn.z, 0, nn.y, nn.z];
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1.06, 0, 1.06, 1, 0, 1]), 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new THREE.Mesh(geo, roofMat);
      m.castShadow = true;
      g.add(m);
    }
    // 烟囱
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.3, 0.62), paperMaterial({ color: 0xb4623a, mode: 'local' }));
    chim.position.set(1.25, H + RH - 0.25, -0.85);
    chim.castShadow = true;
    g.add(chim);
    root.add(g);
    addFold(g, x, z, 'scale');
    colliders.push({ type: 'box', x, z, hw: W / 2 + 0.3, hd: D / 2 + 0.3, yaw });
    occupied.push({ x, z, r: 4.3 });
    // 门口的灯光
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fxMaterial(glowTex, { additive: true, color: 0xffb45e, opacity: 0 }));
    pool.position.set(x + Math.sin(yaw) * (D / 2 + 1.8), 0.06, z + Math.cos(yaw) * (D / 2 + 1.8));
    pool.scale.setScalar(9);
    pool.renderOrder = 2;
    root.add(pool);
    root.userData.house = { wallF, wallS, pool };
  }

  // ---------- 小桥 ----------
  {
    const g = new THREE.Group();
    g.position.set(BRIDGE.x, 0, BRIDGE.z);
    const woodA = paperMaterial({ color: 0xb07444, mode: 'local' });
    const woodB = paperMaterial({ color: 0x9a5f36, mode: 'local' });
    const woodD = paperMaterial({ color: 0x74401f, mode: 'local' });
    const N = 12, L = BRIDGE.halfLen;
    const yAt = (u) => BRIDGE.arch * Math.cos((u * Math.PI) / 2);
    const slopeAt = (u) => (-(BRIDGE.arch * Math.PI) / (2 * L)) * Math.sin((u * Math.PI) / 2);
    for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N) * 2 - 1;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE.halfW * 2, 0.13, ((L * 2) / N) * 0.93), i % 2 ? woodA : woodB);
      plank.position.set(0, yAt(u) + 0.03, u * L);
      plank.rotation.x = -Math.atan(slopeAt(u));
      plank.castShadow = true;
      g.add(plank);
    }
    const posts = [-0.96, -0.34, 0.34, 0.96];
    for (const sx of [-1, 1]) {
      const px = sx * (BRIDGE.halfW - 0.1);
      for (let i = 0; i < posts.length; i++) {
        const u = posts[i];
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.05, 0.17), woodD);
        post.position.set(px, yAt(u) + 0.5, u * L);
        post.castShadow = true;
        g.add(post);
        if (i < posts.length - 1) {
          const u2 = posts[i + 1];
          const dz = (u2 - u) * L, dy = yAt(u2) - yAt(u);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, Math.hypot(dz, dy) + 0.1), woodB);
          rail.position.set(px, (yAt(u) + yAt(u2)) / 2 + 0.92, (u + u2) * 0.5 * L);
          rail.rotation.x = -Math.atan2(dy, dz);
          rail.castShadow = true;
          g.add(rail);
        }
      }
    }
    root.add(g);
    addFold(g, BRIDGE.x, BRIDGE.z, 'scale');
  }

  // ---------- 固定道具 ----------
  const LAMPS = [[-3.6, 13.4], [4.7, 2.4], [5.4, -12.0], [-8.3, -12.7], [1.0, -17.2]];
  for (const [x, z] of LAMPS) {
    const g = place('lamp_post', x, z, { yawJit: 0.25, lean: 0.05, collide: 0.3, occ: 1.0, sway: 0.006 });
    const s = ART.lamp_post;
    if (g && s.glow) {
      const lx = (s.glow.x / s.canvas.width - 0.5) * s.w, ly = (1 - s.glow.y / s.canvas.height) * s.h;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMaterial(glowTex, { additive: true, color: 0xffc070, opacity: 0 }));
      halo.position.set(lx, ly, 0.12);
      halo.rotation.x = -0.65;
      halo.scale.setScalar(2.6);
      halo.renderOrder = 6;
      g.add(halo);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fxMaterial(glowTex, { additive: true, color: 0xffa850, opacity: 0 }));
      pool.position.set(x + lx, 0.06, z + 0.8);
      pool.scale.setScalar(11);
      pool.renderOrder = 2;
      root.add(pool);
      lamps.push({ x: x + lx, y: ly, z, pool, halo });
    }
  }
  place('signpost', -2.3, 2.8, { collide: 0.28, occ: 1.2, lean: 0.05 });
  place('well', -12.5, 3.6, { collide: 1.3, occ: 2.2, lean: 0.05, yawJit: 0.3 });
  place('bench', 7.6, 9.8, { collide: 1.15, occ: 2.0, lean: 0.05, yawJit: 0.2 });
  place('hive', 11.6, -14.3, { collide: 1.0, occ: 2.0, lean: 0.05 });
  place('hive', 14.6, -13.1, { collide: 1.0, occ: 2.0, lean: 0.05, scale: 0.92 });
  place('cart', -16.4, 12.6, { collide: 1.35, occ: 2.3, lean: 0.05, yawJit: 0.3 });
  for (const [x, z] of [[-18.0, -10.6], [-8.9, -17.3], [9.4, -16.8], [-17.6, 2.2]]) {
    place('fence', x, z, { lean: 0.05, occ: 2.0, yawJit: 0.2 });
    colliders.push({ type: 'circle', x: x - 1.0, z, r: 0.75 }, { type: 'circle', x: x + 1.0, z, r: 0.75 });
  }

  // ---------- 场内：树、石、灌木（都算障碍） ----------
  const treeKind = (z) => (z < -9 && rng() < 0.55 ? pick(rng, [TREES[5], TREES[6]]) : pick(rng, TREES.slice(0, 5)));
  scatter(13, inside, 2.1, (x, z) => placeTree(treeKind(z), x, z, rand(rng, 0.86, 1.12)), true);
  scatter(6, inside, 1.7, (x, z) => place(pick(rng, ['rock_a', 'rock_b', 'rock_c']), x, z, { collide: 0.95, scale: rand(rng, 0.7, 1.0), lean: 0.04 }), true);
  scatter(6, inside, 1.9, (x, z) => place(pick(rng, ['bush_a', 'bush_b', 'bush_c']), x, z, { collide: 1.25, scale: rand(rng, 0.75, 0.95), lean: 0.06, sway: 0.008 }), true);
  // 场内：花草蘑菇（不挡路）。数量克制一些，免得打怪时满眼都是遮挡
  const small = (names, r, sway, lean) => (x, z) => place(pick(rng, names), x, z, { scale: rand(rng, 0.65, 0.95), sway, lean, occ: 0.6, yawJit: 0.4 });
  scatter(16, inside, 1.1, small(['flowers_a', 'flowers_b'], 0.5, 0.03, 0.05));
  scatter(18, inside, 0.9, small(['grass_a', 'grass_b'], 0.4, 0.035, 0.05));
  scatter(7, inside, 1.0, small(['mushrooms_a', 'mushrooms_b'], 0.6, 0, 0.04));

  // ---------- 场外：森林围墙 ----------
  // 镜头在南边俯视：南侧只留低矮的花草，否则近处的树会把场内挡住
  const meadow = (p) => !p || (p[1] > BOUNDS.maxZ + 0.2 && p[1] < BOUNDS.maxZ + 16 && Math.abs(p[0]) < BOUNDS.maxX + 12);
  const ringTrees = (a, b) => () => {
    const p = sampleRing(a, b);
    return meadow(p) ? null : p;
  };
  scatter(96, ringTrees(0.8, 6.5), 1.9, (x, z) => placeTree(treeKind(z), x, z, rand(rng, 0.9, 1.25)));
  scatter(120, ringTrees(6.5, 16), 2.6, (x, z) => placeTree(treeKind(z), x, z, rand(rng, 0.95, 1.35), false));
  scatter(70, () => sampleRing(16, 32), 3.8, (x, z) => placeTree(treeKind(z), x, z, rand(rng, 1.0, 1.5), false));
  scatter(44, ringTrees(0.5, 12), 1.9, small(['bush_a', 'bush_b', 'bush_c'], 1.6, 0.008, 0.06));
  scatter(26, ringTrees(0.5, 14), 1.7, small(['rock_a', 'rock_b', 'rock_c'], 1.5, 0, 0.04));
  scatter(60, ringTrees(0.3, 12), 0.9, small(['flowers_a', 'flowers_b', 'grass_a', 'grass_b'], 0.6, 0.03, 0.05));
  scatter(22, ringTrees(0.3, 10), 0.8, small(['mushrooms_a', 'mushrooms_b'], 0.6, 0, 0.04));
  // 南侧草甸
  const meadowSampler = () => {
    for (let k = 0; k < 40; k++) {
      const p = [rand(rng, BOUNDS.minX - 12, BOUNDS.maxX + 12), rand(rng, BOUNDS.maxZ + 0.8, BOUNDS.maxZ + 15)];
      if (!hit(p[0], p[1], 0.8)) return p;
    }
    return null;
  };
  scatter(64, meadowSampler, 1.0, small(['flowers_a', 'flowers_b', 'grass_a', 'grass_b'], 0.6, 0.03, 0.05));
  scatter(14, meadowSampler, 1.5, small(['mushrooms_a', 'mushrooms_b'], 0.6, 0, 0.04));
  scatter(9, meadowSampler, 2.4, small(['bush_a', 'bush_b', 'bush_c'], 1.8, 0.008, 0.06));
  scatter(8, meadowSampler, 2.2, small(['rock_a', 'rock_b', 'rock_c'], 1.8, 0, 0.04));

  // ---------- 河岸芦苇 ----------
  for (let i = 0; i < 22; i++) {
    const x = rand(rng, -34, 34);
    if (Math.abs(x - BRIDGE.x) < 2.8) continue;
    const side = rng() < 0.5 ? -1 : 1;
    const z = riverZ(x) + side * (RIVER_HALF + 0.5 + rng() * 0.5);
    if (distToTrail(x, z) < 2.2) continue;
    place('reeds', x, z, { scale: rand(rng, 0.7, 1.05), sway: 0.03, lean: 0.05, occ: 0.5 });
  }

  // ---------- 小动物：鸭子、蝴蝶 ----------
  const critters = [];
  for (let i = 0; i < 3; i++) {
    const card = makeCard(ART.duck, { dynamic: true, lean: 0 });
    const g = new THREE.Group();
    g.add(card);
    root.add(g);
    critters.push({ kind: 'duck', g, card, x0: [-13, 9, 15][i], off: [-0.6, 0.7, -0.2][i], ph: rng() * TAU, sp: 0.16 + rng() * 0.1 });
  }
  for (let i = 0; i < 8; i++) {
    const a = makeCard(ART.butterfly_1, { dynamic: true });
    const b = makeCard(ART.butterfly_2, { dynamic: true });
    const g = new THREE.Group();
    g.add(a, b);
    b.visible = false;
    root.add(g);
    const hx = rand(rng, BOUNDS.minX + 3, BOUNDS.maxX - 3), hz = rand(rng, BOUNDS.minZ + 3, BOUNDS.maxZ - 3);
    critters.push({ kind: 'bfly', g, a, b, hx, hz, ph: rng() * TAU, r: 1.2 + rng() * 1.8, sp: 0.5 + rng() * 0.5 });
  }

  // ---------- 每帧更新 ----------
  const world = {
    root,
    colliders,
    lamps,
    ground,
    night: 0,
    /** target: 1=立起 0=折平；stagger: 按距离延迟的秒数系数 */
    fold(target, stagger = 0.03) {
      for (const f of folds) {
        f.target = target;
        f.delay = target > 0.5 ? f.d * stagger : f.d * stagger * 0.35;
      }
    },
    snapFold(t) {
      for (const f of folds) {
        f.t = f.target = t;
        f.v = 0;
        f.delay = 0;
      }
    },
    get foldSettled() {
      for (const f of folds) if (Math.abs(f.t - f.target) > 0.02) return false;
      return true;
    },
    update(dt, t, night, pts = []) {
      this.night = night;
      // 遮挡淡出：有人走到立牌背后（立牌在其与镜头之间）时，立牌按覆盖率变成半透明网点
      for (const o of occluders) {
        if (!o.rel) continue;
        let target = 1;
        for (let i = 0; i < pts.length; i++) {
          const q = pts[i];
          // 玩家个子高，站得远一点也会被挡；怪物只有紧贴立牌背后才算
          const reach = i === 0 ? o.h * 1.2 + 0.9 : o.h * 1.15 + 0.2;
          const half = i === 0 ? o.w * 0.5 + 0.7 : o.w * 0.5 + 0.3;
          const dz = o.z - q.z;
          if (dz > 0.3 && dz < reach && Math.abs(o.x - q.x) < half) {
            target = o.low;
            break;
          }
        }
        if (o.cur === target) continue;
        o.cur = target > o.cur ? Math.min(target, o.cur + dt * 3.5) : Math.max(target, o.cur - dt * 7);
        const v = Math.round(o.cur * 8) / 8;
        if (v !== o.last) {
          o.last = v;
          for (const m of o.mats) m.userData.paper.uFade.value = v;
        }
      }
      // 弹起弹簧
      for (const f of folds) {
        if (f.delay > 0) {
          f.delay -= dt;
          continue;
        }
        f.v += (f.target - f.t) * 150 * dt;
        f.v *= Math.exp(-11.5 * dt);
        f.t = Math.min(1.25, Math.max(0, f.t + f.v * dt));
        if (f.kind === 'tilt') f.obj.rotation.x = -(1 - f.t) * 1.45;
        else f.obj.scale.y = Math.max(0.001, f.t);
      }
      for (const s of sways) s.obj.rotation.z = Math.sin(t * s.sp + s.ph) * s.amp;
      // 灯光
      for (const l of lamps) {
        l.halo.material.uniforms.uOpacity.value = 0.03 + 0.5 * night;
        l.pool.material.uniforms.uOpacity.value = 0.06 + 0.5 * night;
      }
      const h = root.userData.house;
      h.wallF.emissiveIntensity = h.wallS.emissiveIntensity = night * 2.4;
      h.pool.material.uniforms.uOpacity.value = night * 0.6;
      // 小动物
      for (const c of critters) {
        if (c.kind === 'duck') {
          const x = c.x0 + Math.sin(t * c.sp + c.ph) * 3.2;
          const dx = Math.cos(t * c.sp + c.ph) * c.sp * 3.2;
          c.g.position.set(x, 0.02 + Math.sin(t * 2.1 + c.ph) * 0.03, riverZ(x) + c.off);
          c.card.scale.x = Math.sign(dx || 1) * Math.abs(c.card.scale.x);
          c.g.rotation.z = Math.sin(t * 1.7 + c.ph) * 0.07;
        } else {
          const x = c.hx + Math.sin(t * c.sp + c.ph) * c.r, z = c.hz + Math.cos(t * c.sp * 0.8 + c.ph * 1.7) * c.r;
          c.g.position.set(x, 1.3 + Math.sin(t * 2.3 + c.ph) * 0.45, z);
          c.g.rotation.z = Math.sin(t * 3 + c.ph) * 0.3;
          const open = Math.floor(t * 9 + c.ph) % 2 === 0;
          c.a.visible = open;
          c.b.visible = !open;
        }
      }
    },
  };
  return world;
}

/** 把圆形/盒形障碍推出：返回是否发生了碰撞，并把法线写入 out.nx/nz */
export function resolveColliders(p, r, colliders, out) {
  let hitAny = false;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.type === 'circle') {
      let dx = p.x - c.x, dz = p.z - c.z;
      const min = c.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-4) {
        dx = 1;
        dz = 0;
        d = 1;
      }
      const k = (min - d) / d;
      p.x += dx * k;
      p.z += dz * k;
      if (out) {
        out.nx = dx / d;
        out.nz = dz / d;
      }
      hitAny = true;
    } else {
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
      const dx = p.x - c.x, dz = p.z - c.z;
      let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const qx = Math.min(c.hw, Math.max(-c.hw, lx)), qz = Math.min(c.hd, Math.max(-c.hd, lz));
      const ex = lx - qx, ez = lz - qz;
      const d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      let nx, nz;
      if (d2 < 1e-8) {
        // 圆心在盒内：沿穿透最浅的轴推出
        const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz);
        if (px < pz) {
          nx = Math.sign(lx) || 1;
          nz = 0;
          lx = nx * (c.hw + r);
        } else {
          nx = 0;
          nz = Math.sign(lz) || 1;
          lz = nz * (c.hd + r);
        }
      } else {
        const d = Math.sqrt(d2);
        nx = ex / d;
        nz = ez / d;
        lx = qx + nx * r;
        lz = qz + nz * r;
      }
      p.x = c.x + lx * cs + lz * sn;
      p.z = c.z - lx * sn + lz * cs;
      if (out) {
        out.nx = nx * cs + nz * sn;
        out.nz = -nx * sn + nz * cs;
      }
      hitAny = true;
    }
  }
  return hitAny;
}
