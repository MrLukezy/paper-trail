// 特效：纸屑/墨点粒子、落叶、刀光、预警圈、墨渍、涟漪、伤害数字、震屏
import * as THREE from 'three';
import { paperMaterial, spriteTexture, fxMaterial } from './paper.js';
import { paintBlot } from './ground.js';
import { mulberry32, TAU, pick, makeCanvas } from './util.js';

const MAXP = 520;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export const INK_COLORS = ['#2a2340', '#3a3158', '#4b3f6b'];
export const PAPER_COLORS = ['#fbf1d8', '#f0cf6a', '#e8862e', '#cf3f2b', '#8a9440', '#63b3a6'];

// 预警贴图：白色，引擎染成红色。要够粗才看得清
function paintTelegraphRing() {
  const S = 256, c = makeCanvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,0.17)';
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.455, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = S * 0.05;
  ctx.setLineDash([S * 0.1, S * 0.055]);
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.455, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = S * 0.012;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S * 0.405, 0, TAU);
  ctx.stroke();
  return c;
}
function paintTelegraphStrip() {
  const W = 256, H = 64, c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, H * 0.16, W, H * 0.68);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = H * 0.14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    const x = W * 0.08 + i * W * 0.15;
    ctx.beginPath();
    ctx.moveTo(x, H * 0.2);
    ctx.lineTo(x + H * 0.32, H * 0.5);
    ctx.lineTo(x, H * 0.8);
    ctx.stroke();
  }
  return c;
}

export class FX {
  constructor(scene, ART) {
    this.scene = scene;
    this.rng = mulberry32(555);
    this.project = null; // (x,y,z) => {x,y,visible}，由 Game 注入
    const geo = new THREE.PlaneGeometry(1, 1);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.flat = flat;

    // ---- 纸屑 / 墨点 ----
    this.pmat = paperMaterial({ map: spriteTexture(ART.scrap.canvas), mode: 'local', alphaTest: 0.5, alphaToCoverage: true, amt: 0.6 });
    this.pmesh = new THREE.InstancedMesh(geo, this.pmat, MAXP);
    this.pmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pmesh.setColorAt(0, _c.set(0xffffff));
    this.pmesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.pmesh.count = 0;
    this.pmesh.frustumCulled = false;
    this.pmesh.castShadow = true;
    scene.add(this.pmesh);
    this.parts = [];

    // ---- 落叶 ----
    this.leaves = [];
    for (let k = 1; k <= 3; k++) {
      const name = 'leaf_' + k;
      if (!ART[name]) continue;
      const mat = paperMaterial({ map: spriteTexture(ART[name].canvas), mode: 'local', alphaTest: 0.5, alphaToCoverage: true });
      const mesh = new THREE.InstancedMesh(geo, mat, 26);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 26;
      scene.add(mesh);
      const set = [];
      for (let i = 0; i < 26; i++)
        set.push({ x: 0, y: -1, z: 0, vy: 0.6 + this.rng() * 0.6, ph: this.rng() * TAU, rx: this.rng() * TAU, ry: this.rng() * TAU, rz: this.rng() * TAU, wx: (this.rng() - 0.5) * 5, wz: (this.rng() - 0.5) * 5, size: 0.3 + this.rng() * 0.22, fresh: true });
      this.leaves.push({ mesh, set });
    }

    // ---- 刀光 ----
    this.slashes = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(geo, fxMaterial(spriteTexture(ART.slash.canvas), { opacity: 0 }));
      m.rotation.order = 'YXZ';
      m.visible = false;
      m.renderOrder = 8;
      scene.add(m);
      this.slashes.push({ m, on: false, t: 0, dur: 0.2, a: 0, range: 3, dir: 1 });
    }

    // ---- 预警圈 / 预警条 ----
    const ringTex = spriteTexture(paintTelegraphRing()), stripTex = spriteTexture(paintTelegraphStrip());
    const glowTex = spriteTexture(ART.glow.canvas);
    this.rings = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(flat, fxMaterial(ringTex, { color: 0xc8281a, opacity: 0 }));
      const fill = new THREE.Mesh(flat, fxMaterial(glowTex, { color: 0xd83a1e, opacity: 0 }));
      ring.visible = fill.visible = false;
      ring.renderOrder = fill.renderOrder = 3;
      scene.add(ring, fill);
      this.rings.push({ ring, fill, on: false, t: 0, dur: 1, r: 4 });
    }
    this.strips = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(flat, fxMaterial(stripTex, { color: 0xc8281a, opacity: 0 }));
      m.visible = false;
      m.renderOrder = 3;
      scene.add(m);
      this.strips.push({ m, on: false, t: 0, dur: 1 });
    }

    // ---- 墨渍 / 涟漪 ----
    const blotTex = spriteTexture(paintBlot(3));
    this.stains = [];
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(flat, fxMaterial(blotTex, { opacity: 0 }));
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      this.stains.push({ m, on: false, t: 0, dur: 10 });
    }
    this.stainIdx = 0;
    const rippleTex = spriteTexture(ART.ripple.canvas);
    this.ripples = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(flat, fxMaterial(rippleTex, { color: 0xffffff, opacity: 0 }));
      m.visible = false;
      m.renderOrder = 2;
      scene.add(m);
      this.ripples.push({ m, on: false, t: 0, dur: 1, size: 1 });
    }
    this.rippleIdx = 0;

    this.shakeAmt = 0;
    this.shakeX = 0;
    this.shakeY = 0;

    // ---- 萤火虫（只在夜里亮） ----
    this.flyMat = fxMaterial(glowTex, { additive: true, color: 0xffe08a, opacity: 0 });
    this.flies = new THREE.InstancedMesh(geo, this.flyMat, 36);
    this.flies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flies.frustumCulled = false;
    this.flies.visible = false;
    scene.add(this.flies);
    this.camQuat = new THREE.Quaternion();
    this.flyData = Array.from({ length: 36 }, () => ({ x: (this.rng() - 0.5) * 46, z: (this.rng() - 0.5) * 40 - 3, y: 0.5 + this.rng() * 2.4, ph: this.rng() * TAU, sp: 0.25 + this.rng() * 0.5, r: 1 + this.rng() * 2.5 }));
  }

  // ---------- 粒子 ----------
  burst(x, y, z, { count = 10, colors = PAPER_COLORS, speed = 6, up = 5, size = 0.22, life = 0.9, grav = 17, spread = 0.3, dirX = 0, dirZ = 0 } = {}) {
    const rng = this.rng;
    for (let i = 0; i < count; i++) {
      if (this.parts.length >= MAXP) this.parts.shift();
      const a = rng() * TAU, sp = speed * (0.3 + rng() * 0.8);
      _c.set(pick(rng, colors));
      this.parts.push({
        x: x + (rng() - 0.5) * spread, y: y + rng() * spread, z: z + (rng() - 0.5) * spread,
        vx: Math.cos(a) * sp + dirX * speed, vy: up * (0.45 + rng() * 0.85), vz: Math.sin(a) * sp + dirZ * speed,
        rx: rng() * TAU, ry: rng() * TAU, rz: rng() * TAU, wx: (rng() - 0.5) * 16, wy: (rng() - 0.5) * 16, wz: (rng() - 0.5) * 16,
        life: 0, max: life * (0.65 + rng() * 0.7), size: size * (0.55 + rng() * 0.9), r: _c.r, g: _c.g, b: _c.b, grav,
      });
    }
  }

  _updateParticles(dt) {
    const arr = this.pmesh.instanceMatrix.array, col = this.pmesh.instanceColor.array;
    let n = 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      p.life += dt;
      if (p.life >= p.max) continue;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = p.vy < -1.5 ? p.vy * -0.3 : 0;
        p.vx *= 0.5;
        p.vz *= 0.5;
        p.wx *= 0.35;
        p.wy *= 0.35;
        p.wz *= 0.35;
      }
      p.rx += p.wx * dt;
      p.ry += p.wy * dt;
      p.rz += p.wz * dt;
      const k = p.life / p.max;
      const s = p.size * (k > 0.72 ? (1 - k) / 0.28 : 1);
      _e.set(p.rx, p.ry, p.rz);
      _q.setFromEuler(_e);
      _p.set(p.x, p.y, p.z);
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      _m.toArray(arr, n * 16);
      col[n * 3] = p.r;
      col[n * 3 + 1] = p.g;
      col[n * 3 + 2] = p.b;
      this.parts[n++] = p;
    }
    this.parts.length = n;
    this.pmesh.count = n;
    this.pmesh.instanceMatrix.needsUpdate = true;
    this.pmesh.instanceColor.needsUpdate = true;
  }

  _updateLeaves(dt, t, fx, fz) {
    const rng = this.rng;
    for (const L of this.leaves) {
      const arr = L.mesh.instanceMatrix.array;
      for (let i = 0; i < L.set.length; i++) {
        const l = L.set[i];
        if (l.y < 0.06 || l.fresh) {
          l.fresh = false;
          l.x = fx + (rng() - 0.5) * 48;
          l.z = fz - 5 + (rng() - 0.5) * 42;
          l.y = l.y < 0.06 ? 8 + rng() * 5 : 0.5 + rng() * 12;
        }
        l.y -= l.vy * dt;
        l.x += (Math.sin(t * 0.9 + l.ph) * 0.9 + 0.35) * dt;
        l.z += Math.cos(t * 0.7 + l.ph * 1.3) * 0.5 * dt;
        l.rx += l.wx * dt;
        l.rz += l.wz * dt;
        _e.set(l.rx, l.ry, l.rz);
        _q.setFromEuler(_e);
        _p.set(l.x, l.y, l.z);
        _s.set(l.size, l.size, l.size);
        _m.compose(_p, _q, _s);
        _m.toArray(arr, i * 16);
      }
      L.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------- 刀光 ----------
  slash(x, y, z, angle, range, dir = 1, dur = 0.2) {
    const s = this.slashes.find((q) => !q.on) || this.slashes[0];
    s.on = true;
    s.t = 0;
    s.dur = dur;
    s.a = angle;
    s.range = range;
    s.dir = dir;
    s.m.visible = true;
    s.m.position.set(x, y, z);
  }

  // ---------- 预警 ----------
  ring(x, z, r, dur) {
    const q = this.rings.find((k) => !k.on) || this.rings[0];
    q.on = true;
    q.t = 0;
    q.dur = dur;
    q.r = r;
    q.ring.position.set(x, 0.07, z);
    q.fill.position.set(x, 0.065, z);
    q.ring.scale.setScalar(r * 2);
    q.ring.visible = q.fill.visible = true;
    return q;
  }
  strip(x, z, angle, length, width, dur) {
    const q = this.strips.find((k) => !k.on) || this.strips[0];
    q.on = true;
    q.t = 0;
    q.dur = dur;
    q.m.position.set(x + Math.cos(angle) * length * 0.5, 0.06, z + Math.sin(angle) * length * 0.5);
    q.m.rotation.y = -angle;
    q.m.scale.set(length, 1, width);
    q.m.visible = true;
    return q;
  }
  cancel(q) {
    if (!q) return;
    q.on = false;
    if (q.ring) q.ring.visible = q.fill.visible = false;
    if (q.m) q.m.visible = false;
  }

  // ---------- 墨渍 / 涟漪 ----------
  stain(x, z, size = 2.2) {
    const q = this.stains[this.stainIdx++ % this.stains.length];
    q.on = true;
    q.t = 0;
    q.dur = 9 + this.rng() * 4;
    q.m.position.set(x, 0.035, z);
    q.m.rotation.y = this.rng() * TAU;
    q.m.scale.setScalar(size * (0.8 + this.rng() * 0.5));
    q.m.visible = true;
  }
  ripple(x, z, size = 1) {
    const q = this.ripples[this.rippleIdx++ % this.ripples.length];
    q.on = true;
    q.t = 0;
    q.dur = 0.9;
    q.size = size;
    q.m.position.set(x, 0.045, z);
    q.m.visible = true;
  }

  shake(a) {
    this.shakeAmt = Math.min(1.6, Math.max(this.shakeAmt, a));
  }

  number(x, y, z, text, cls = '') {
    if (!this.project) return;
    const s = this.project(x, y, z);
    if (!s.visible) return;
    const el = document.createElement('span');
    el.className = 'dmg ' + cls;
    el.textContent = text;
    el.style.left = s.x + 'px';
    el.style.top = s.y + 'px';
    this.layer.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
    if (this.layer.childElementCount > 40) this.layer.firstElementChild.remove();
  }

  clear() {
    this.parts.length = 0;
    this.pmesh.count = 0;
    for (const s of this.slashes) {
      s.on = false;
      s.m.visible = false;
    }
    for (const q of [...this.rings, ...this.strips, ...this.stains, ...this.ripples]) this.cancel(q);
    this.shakeAmt = 0;
  }

  update(dt, t, fx, fz, night = 0) {
    this._updateParticles(dt);
    this._updateLeaves(dt, t, fx, fz);
    // 萤火虫
    this.flies.visible = night > 0.03;
    if (this.flies.visible) {
      this.flyMat.uniforms.uOpacity.value = night * 0.95;
      const arr = this.flies.instanceMatrix.array;
      for (let i = 0; i < this.flyData.length; i++) {
        const f = this.flyData[i];
        _p.set(fx + f.x + Math.sin(t * f.sp + f.ph) * f.r, f.y + Math.sin(t * 1.3 + f.ph * 2) * 0.4, fz + f.z + Math.cos(t * f.sp * 0.8 + f.ph) * f.r);
        const s = 0.26 * (0.55 + 0.45 * Math.sin(t * 2.1 + f.ph * 3));
        _s.set(s, s, s);
        _m.compose(_p, this.camQuat, _s);
        _m.toArray(arr, i * 16);
      }
      this.flies.instanceMatrix.needsUpdate = true;
    }
    for (const s of this.slashes) {
      if (!s.on) continue;
      s.t += dt;
      const p = s.t / s.dur;
      if (p >= 1) {
        s.on = false;
        s.m.visible = false;
        continue;
      }
      const a = s.a + s.dir * (0.7 - 1.4 * p);
      s.m.rotation.set(-Math.PI / 2 + 0.2, -a, 0);
      // 贴图里月牙的外半径约占画布宽的 0.48，按攻击范围放大到对应半径
      s.m.scale.setScalar((s.range / 0.48) * (0.86 + 0.26 * p));
      s.m.material.uniforms.uOpacity.value = Math.pow(1 - p, 0.7);
    }
    for (const q of this.rings) {
      if (!q.on) continue;
      q.t += dt;
      const p = Math.min(1, q.t / q.dur);
      q.ring.material.uniforms.uOpacity.value = 0.7 + 0.3 * Math.sin(q.t * 22);
      q.fill.scale.setScalar(q.r * 2 * (0.1 + 0.9 * p));
      q.fill.material.uniforms.uOpacity.value = 0.85 * p;
    }
    for (const q of this.strips) {
      if (!q.on) continue;
      q.t += dt;
      q.m.material.uniforms.uOpacity.value = 0.65 + 0.35 * Math.sin(q.t * 26);
    }
    for (const q of this.stains) {
      if (!q.on) continue;
      q.t += dt;
      const p = q.t / q.dur;
      if (p >= 1) {
        q.on = false;
        q.m.visible = false;
        continue;
      }
      q.m.material.uniforms.uOpacity.value = p < 0.06 ? p / 0.06 : Math.pow(1 - (p - 0.06) / 0.94, 1.4);
    }
    for (const q of this.ripples) {
      if (!q.on) continue;
      q.t += dt;
      const p = q.t / q.dur;
      if (p >= 1) {
        q.on = false;
        q.m.visible = false;
        continue;
      }
      q.m.scale.setScalar(q.size * (0.35 + 1.5 * p));
      q.m.material.uniforms.uOpacity.value = 0.75 * (1 - p);
    }
    // 震屏
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3.2);
    const k = this.shakeAmt * this.shakeAmt;
    this.shakeX = (Math.sin(t * 91.7) + Math.sin(t * 57.3 + 1.3)) * 0.5 * k;
    this.shakeY = (Math.sin(t * 83.1 + 2.1) + Math.sin(t * 49.9)) * 0.5 * k;
  }
}
