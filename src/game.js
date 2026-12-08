// 游戏主体：状态机、波次、战斗结算、镜头与灯光
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { FX, INK_COLORS, PAPER_COLORS } from './fx.js';
import { Player, Enemy, Shot, Pickup, Lantern, ENEMY_TYPES } from './entities.js';
import { BOUNDS, PLAYER_START } from './layout.js';
import { clamp, damp, lerp, angDiff, mulberry32 } from './util.js';

export const WAVES = [
  { title: '第一波 · 墨团', sub: '墨渍从纸缝里渗了出来', spawn: [['blob', 5]], cap: 4, gap: 1.1 },
  { title: '第二波 · 折狐', sub: '折纸的狐狸学会了扑咬', spawn: [['blob', 6], ['fox', 2]], cap: 6, gap: 0.95 },
  { title: '第三波 · 墨蛾', sub: '小心它们吐出的墨点', spawn: [['blob', 5], ['fox', 2], ['moth', 3]], cap: 7, gap: 0.85 },
  { title: '第四波 · 群墨', sub: '整张纸都在发潮', spawn: [['blob', 9], ['fox', 3], ['moth', 4]], cap: 9, gap: 0.7 },
  { title: '终章 · 墨纸之王', sub: '把灯举高', boss: true, spawn: [['boss', 1]], cap: 6, gap: 1.2 },
];
const HINT = 'WASD 移动 · 空格 / 左键 挥灯 · Shift 冲刺 · E 挂灯笼 · N 昼夜 · V 视角 · M 音乐 · Esc 暂停';
const HINT_TOUCH = '左下摇杆移动 · 右下挥灯攻击 · 冲刺闪避 · 挂灯灼烧';
const ZOOMS = [33, 50];
const DIR = new THREE.Vector3(0, Math.sin(0.707), Math.cos(0.707)); // 镜头俯角约 40°

const C = (h) => new THREE.Color(h);
const DAY = { hemiSky: C(0xfff1d8), hemiGround: C(0xb3905e), hemiI: 1.05, sun: C(0xfff0d4), sunI: 2.5, fog: C(0x2a1c12), bg: C(0x1c130d), exposure: 1.0, tint: [1.03, 1.0, 0.93] };
const NIGHT = { hemiSky: C(0x5a6ea8), hemiGround: C(0x2a2438), hemiI: 0.62, sun: C(0x9db4e8), sunI: 0.85, fog: C(0x0e0f1c), bg: C(0x0b0c16), exposure: 1.08, tint: [0.95, 0.98, 1.07] };

export class Game {
  constructor({ renderer, scene, camera, ART, ui, audio, input, post, quality }) {
    Object.assign(this, { renderer, scene, camera, ART, ui, audio, input, post });
    this.rng = mulberry32(2025);
    this.startPos = PLAYER_START;
    this.time = 0;
    this.real = 0;
    this.state = 'title';
    this.timeScale = 1;
    this.hitStop = 0;
    this.night = 0;
    this.nightTarget = 0;
    this.stars = 0;
    this.kills = 0;
    this.playTime = 0;
    this.enemies = [];
    this.shots = [];
    this.pickups = [];
    this.lanterns = [];
    this.waveIdx = -1;
    this.waveState = 'idle';
    this.waveT = 0;
    this.spawnT = 0;
    this.queue = [];
    this.introT = 0;
    this.endT = 0;
    this.endShown = false;
    this.hurtFlash = 0;
    this.zoomIdx = 0;
    this.cam = { x: PLAYER_START.x, z: PLAYER_START.z - 4, dist: ZOOMS[0] };
    this.god = false;
    this._pts = [];

    // ---- 灯光 ----
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sunDir = new THREE.Vector3(-0.42, 1, -0.5).normalize();
    const sh = this.sun.shadow;
    this.sun.castShadow = true;
    sh.mapSize.set(quality.shadow, quality.shadow);
    sh.camera.left = -34;
    sh.camera.right = 34;
    sh.camera.top = 32;
    sh.camera.bottom = -32;
    sh.camera.near = 1;
    sh.camera.far = 150;
    sh.bias = -0.0006;
    sh.normalBias = 0.03;
    sh.radius = 3.5;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.lanternLights = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xffa850, 0, 15, 1.7);
      scene.add(l);
      return l;
    });
    this.dummyLight = new THREE.PointLight(0x000000, 0);
    this.lampSlots = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xffb060, 0, 17, 1.7);
      scene.add(l);
      return { l, lamp: null, fade: 0 };
    });

    // ---- 世界 / 特效 / 玩家 ----
    this.world = buildWorld(scene, ART, { groundSize: quality.ground, maxAniso: renderer.capabilities.getMaxAnisotropy() });
    this.fx = new FX(scene, ART);
    this.fx.layer = document.getElementById('numbers');
    this.fx.project = (x, y, z) => this.project(x, y, z);
    this.player = new Player(this);
    this.scene.fog = new THREE.Fog(0x2a1c12, 64, 140);
    this.scene.background = new THREE.Color(0x1c130d);

    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._v = new THREE.Vector3();
    this._ndc = new THREE.Vector2();
    this.mousePt = new THREE.Vector3();
    // 灯柱光源初始分配给最近的三盏
    const near = this.world.lamps.map((l, i) => ({ i, d: Math.hypot(l.x - this.cam.x, l.z - this.cam.z) })).sort((a, b) => a.d - b.d);
    this.lampSlots.forEach((s, k) => {
      s.lamp = near[k] ? near[k].i : null;
      s.fade = 1;
    });

    ui.setIcons(ART.heart.canvas, ART.lantern.canvas);
    ui.onButton = (act) => this.button(act);
    post.uniforms.uDof.value = quality.dof ? 1 : 0;
    this.applyLight();
    this.updateCamera(0);
    this.updateSun();
    this.refreshHud();
  }

  // ============================================================ 主循环
  frame(dtReal) {
    this.tick(dtReal);
    this.render();
  }

  /** 只推进逻辑（不渲染），测试时可手动步进 */
  tick(dtReal) {
    this.input.tick(dtReal);
    this.globalKeys();
    let dt = dtReal * this.timeScale;
    if (this.hitStop > 0) {
      this.hitStop -= dtReal;
      dt = 0;
    }
    if (this.state !== 'paused') this.update(dt, dtReal);
    this.input.endFrame();
  }

  render() {
    this.post.render(this.scene, this.camera, this.real);
  }

  update(dt, dtReal) {
    this.real += dtReal;
    this.time += dt;
    this.ui.update(dtReal);
    this.night = damp(this.night, this.nightTarget, 2.0, dtReal);
    this.applyLight();
    const p = this.player;
    if (this.state === 'intro') {
      this.introT -= dtReal;
      if (this.introT <= 0) {
        this.world.fold(1, 0.035);
        this.state = 'playing';
        this.startWave(0);
      }
    }
    if (this.state !== 'title') {
      if (this.state === 'playing') this.playTime += dt;
      p.update(dt);
      for (const e of this.enemies) if (e.alive) e.update(dt);
      this.separate();
      for (const s of this.shots) s.update(dt);
      for (const k of this.pickups) k.update(dt);
      let li = 0;
      for (const l of this.lanterns) {
        l.light = l.life > 0.5 && li < 3 ? this.lanternLights[li++] : this.dummyLight;
        l.update(dt);
      }
      if (this.state === 'playing') this.director(dt);
      this.enemies = this.enemies.filter((e) => {
        if (e.alive) return true;
        e.dispose();
        return false;
      });
      this.shots = this.shots.filter((s) => !s.dead);
      this.pickups = this.pickups.filter((k) => !k.dead);
      this.lanterns = this.lanterns.filter((l) => !l.dead);
      p.animate(dt);
      for (const e of this.enemies) e.animate(dt);
      this.refreshHud();
      // 结算
      if ((this.state === 'dead' || this.state === 'won') && !this.endShown) {
        this.endT += dtReal;
        if (this.endT > (this.state === 'dead' ? 1.7 : 3.0)) {
          this.endShown = true;
          this.ui.screen(this.state === 'dead' ? 'over' : 'win', this.stats());
        }
      }
    } else {
      p.t += dt;
      p.animate(dt);
    }
    // 会触发遮挡淡出的位置：玩家 + 已出场的墨怪
    const pts = this._pts;
    pts.length = 0;
    pts.push(p);
    for (const e of this.enemies) if (e.alive && e.state !== 'spawn') pts.push(e);
    this.world.update(dt, this.time, this.night, pts);
    this.fx.update(dt, this.time, this.cam.x, this.cam.z, this.night);
    this.updateLamps(dtReal);
    this.updateCamera(dtReal);
    this.updateSun();
    const u = this.post.uniforms;
    this.hurtFlash = Math.max(0, this.hurtFlash - dtReal * 2.2);
    u.uHurt.value = this.hurtFlash * 0.8;
    u.uShake.value.set(this.fx.shakeX * 0.006, this.fx.shakeY * 0.008);
    const boss = this.enemies.find((e) => e.type === 'boss');
    this.ui.boss(!!boss, boss ? boss.hp / boss.maxHp : 0, ENEMY_TYPES.boss.name);
  }

  // ============================================================ 输入 / 流程
  globalKeys() {
    const inp = this.input;
    if (inp.hit('KeyN')) this.toggleNight();
    if (inp.hit('KeyV')) this.zoomIdx = (this.zoomIdx + 1) % ZOOMS.length;
    if (inp.hit('KeyM')) {
      this.audio.setMusic(!this.audio.musicOn);
      this.ui.hint(this.audio.musicOn ? '音乐：开' : '音乐：关', 1.6);
    }
    if (inp.hit('Escape') || inp.hit('KeyP')) this.togglePause();
    if (inp.hit('Enter') || inp.hit('NumpadEnter')) {
      if (this.state === 'title') this.start();
      else if (this.state === 'paused') this.togglePause();
      else if (this.state === 'dead' || this.state === 'won') this.restart();
    }
    if (inp.hit('KeyR') && (this.state === 'dead' || this.state === 'won') && this.endShown) this.restart();
  }

  button(act) {
    if (act === 'start') this.start();
    else if (act === 'resume') this.togglePause();
    else if (act === 'restart') this.restart();
  }

  start() {
    if (this.state !== 'title') return;
    this.audio.init();
    this.audio.click();
    this.ui.screen(null);
    this.ui.showHud(true);
    this.ui.hint(this.ui.isTouch ? HINT_TOUCH : HINT, 10);
    this.beginIntro();
  }

  restart() {
    this.audio.init();
    this.audio.click();
    this.ui.screen(null);
    this.beginIntro();
  }

  /** 纸页先折平，再像立体书一样弹起 */
  beginIntro() {
    this.clearEntities();
    this.player.reset();
    this.stars = 0;
    this.kills = 0;
    this.playTime = 0;
    this.waveIdx = -1;
    this.waveState = 'idle';
    this.timeScale = 1;
    this.hurtFlash = 0;
    this.endShown = false;
    this.setNight(false);
    this.world.fold(0, 0.02);
    this.state = 'intro';
    this.introT = 0.75;
    this.ui.boss(false);
    this.refreshHud();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.ui.screen('pause');
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.ui.screen(null);
    }
  }

  toggleNight() {
    this.setNight(this.nightTarget < 0.5);
  }
  setNight(on) {
    this.nightTarget = on ? 1 : 0;
    this.audio.setNight(on);
  }

  clearEntities() {
    for (const e of this.enemies) e.dispose();
    for (const s of this.shots) if (!s.dead) s.pop();
    for (const k of this.pickups) if (!k.dead) {
      k.dead = true;
      this.scene.remove(k.card);
      k.card.material.dispose();
    }
    for (const l of this.lanterns) if (!l.dead) {
      l.dead = true;
      this.scene.remove(l.root, l.pool);
    }
    this.enemies = [];
    this.shots = [];
    this.pickups = [];
    this.lanterns = [];
    this.queue = [];
    this.fx.clear();
    this.hitStop = 0;
  }

  stats() {
    return { stars: this.stars, kills: this.kills, time: this.playTime, wave: this.waveIdx + 1 };
  }

  refreshHud() {
    const p = this.player;
    this.ui.setHearts(p.hp, p.maxHp);
    this.ui.setStars(this.stars);
    this.ui.setWave(Math.max(1, this.waveIdx + 1), WAVES.length);
    this.ui.setLanterns(3 - this.lanterns.filter((l) => l.life > 0.5).length, 3);
  }

  // ============================================================ 波次
  startWave(i) {
    this.waveIdx = i;
    const w = WAVES[i], rng = this.rng;
    const list = [];
    for (const [type, n] of w.spawn) for (let k = 0; k < n; k++) list.push(type);
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    if (!w.boss && i === 0) list.sort((a, b) => (a === 'blob' ? -1 : 1));
    this.queue = list;
    this.waveState = 'intro';
    this.waveT = i === 0 ? 2.4 : 1.9;
    this.ui.banner(w.title, w.sub, 2600);
    if (w.boss) {
      this.setNight(true);
      this.audio.boss();
      this.fx.shake(0.9);
    } else this.audio.wave();
    this.refreshHud();
  }

  director(dt) {
    const w = WAVES[this.waveIdx];
    if (this.waveState === 'intro') {
      this.waveT -= dt;
      if (this.waveT <= 0) {
        this.waveState = 'spawn';
        this.spawnT = 0;
      }
    } else if (this.waveState === 'spawn') {
      this.spawnT -= dt;
      const alive = this.enemies.length;
      if (this.queue.length && alive < w.cap && (this.spawnT <= 0 || alive === 0)) {
        this.spawnEnemy(this.queue.shift());
        this.spawnT = w.gap * (0.7 + this.rng() * 0.6);
      }
      if (!this.queue.length) this.waveState = 'clear';
    } else if (this.waveState === 'clear') {
      if (this.enemies.length === 0) {
        if (this.waveIdx >= WAVES.length - 1) this.win();
        else {
          this.waveState = 'rest';
          this.waveT = 3.4;
          this.ui.banner('纸页干净了一些', '下一波墨渍正在渗来…', 2200);
        }
      }
    } else if (this.waveState === 'rest') {
      this.waveT -= dt;
      if (this.waveT <= 0) this.startWave(this.waveIdx + 1);
    }
  }

  win() {
    this.state = 'won';
    this.endT = 0;
    this.endShown = false;
    this.setNight(false); // 天亮了
    this.audio.win();
  }

  // ============================================================ 战斗
  blocked(x, z, r) {
    for (const c of this.world.colliders) {
      if (c.type === 'circle') {
        if (Math.hypot(x - c.x, z - c.z) < c.r + r) return true;
      } else {
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), dx = x - c.x, dz = z - c.z;
        if (Math.abs(dx * cs - dz * sn) < c.hw + r && Math.abs(dx * sn + dz * cs) < c.hd + r) return true;
      }
    }
    return false;
  }

  spawnPoint(far) {
    const p = this.player, B = BOUNDS, rng = this.rng;
    if (far) {
      let best = null, bd = -1;
      for (const [x, z] of [[4.5, -14.5], [-3, -15.5], [13, -12], [-14, -3], [14, 9], [-14, 12]]) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > bd && !this.blocked(x, z, 2.2)) {
          bd = d;
          best = { x, z };
        }
      }
      if (best) return best;
    }
    for (let i = 0; i < 90; i++) {
      const x = B.minX + 1.5 + rng() * (B.maxX - B.minX - 3), z = B.minZ + 1.5 + rng() * (B.maxZ - B.minZ - 3);
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 8.5 || d > 20 || this.blocked(x, z, 1.0)) continue;
      return { x, z };
    }
    return { x: p.x > 0 ? B.minX + 3 : B.maxX - 3, z: p.z > 0 ? B.minZ + 3 : B.maxZ - 3 };
  }

  spawnEnemy(type, x, z) {
    if (x === undefined) {
      const s = this.spawnPoint(type === 'boss');
      x = s.x;
      z = s.z;
    }
    const e = new Enemy(this, type, x, z);
    this.enemies.push(e);
    this.fx.burst(x, 0.2, z, { count: type === 'boss' ? 30 : 6, colors: INK_COLORS, speed: type === 'boss' ? 8 : 3, up: type === 'boss' ? 7 : 3, size: 0.17, life: 0.6 });
    this.fx.stain(x, z, type === 'boss' ? 6 : 1.7);
    if (type === 'boss') this.fx.shake(0.7);
    return e;
  }

  nearestEnemy(x, z, maxD) {
    let best = null, bd = maxD;
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'spawn') continue;
      const d = Math.hypot(e.x - x, e.z - z) - e.r;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  /** 玩家挥灯的命中判定：第三击是回旋（全向） */
  playerStrike(p) {
    const spin = p.combo === 2;
    const range = spin ? 3.6 : 3.2, half = 1.25, dmg = spin ? 2 : 1;
    let any = false;
    const inArc = (x, z, r) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d > range + r) return null;
      if (!spin && d > 1.0 && Math.abs(angDiff(Math.atan2(dz, dx), p.aim)) > half) return null;
      return d > 1e-3 ? [dx / d, dz / d] : [p.facing, 0];
    };
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'spawn') continue;
      const n = inArc(e.x, e.z, e.r);
      if (!n) continue;
      this.hurtEnemy(e, dmg, n[0], n[1], spin ? 14 : 8.5);
      any = true;
    }
    for (const s of this.shots) {
      if (s.dead) continue;
      if (inArc(s.x, s.z, 0.4)) {
        s.pop();
        this.audio.pop();
        this.stars++;
        this.fx.number(s.x, 1.6, s.z, '+1', 'star');
      }
    }
    if (any) {
      this.hitStop = Math.max(this.hitStop, spin ? 0.07 : 0.045);
      this.fx.shake(spin ? 0.55 : 0.3);
    }
  }

  hurtEnemy(e, dmg, nx, nz, knock, burn = false) {
    if (!e.alive || e.state === 'spawn') return;
    const dead = e.hurt(dmg, nx, nz, knock);
    this.fx.number(e.x, (e.def.fly || 1.1) + e.r + 0.7, e.z, String(dmg), burn ? 'burn' : dmg > 1 ? 'big' : '');
    this.fx.burst(e.x, e.def.fly || 0.8, e.z, { count: burn ? 4 : 6, colors: INK_COLORS, speed: 5, up: 4, size: 0.17, life: 0.5, dirX: nx * 0.7, dirZ: nz * 0.7 });
    if (!burn) {
      this.audio.hit();
      this.hitStop = Math.max(this.hitStop, 0.04);
    }
    if (dead) this.killEnemy(e);
  }

  killEnemy(e) {
    const big = e.type === 'boss', rng = this.rng;
    e.alive = false;
    this.kills++;
    const y = e.def.fly || e.r + 0.4;
    this.fx.burst(e.x, y, e.z, { count: big ? 110 : 18, colors: INK_COLORS, speed: big ? 13 : 7, up: big ? 10 : 6, size: big ? 0.38 : 0.23, life: big ? 1.6 : 0.9 });
    this.fx.burst(e.x, y, e.z, { count: big ? 70 : 9, colors: PAPER_COLORS, speed: big ? 12 : 6, up: big ? 9 : 7, size: 0.22, life: 1.1 });
    this.fx.stain(e.x, e.z, big ? 8 : e.r * 3.6);
    this.audio.kill(big);
    this.fx.shake(big ? 1.6 : 0.38);
    const n = big ? 14 : e.def.score >= 3 ? 2 : 1;
    for (let i = 0; i < n; i++) this.pickups.push(new Pickup(this, 'star', e.x, e.z));
    if (big) for (let i = 0; i < 3; i++) this.pickups.push(new Pickup(this, 'heart', e.x, e.z));
    else if (rng() < (this.player.hp <= 3 ? 0.24 : 0.1)) this.pickups.push(new Pickup(this, 'heart', e.x, e.z));
    if (big) {
      // 王倒下时，残余的墨怪一起散掉
      for (const o of this.enemies) if (o !== e && o.alive) this.killEnemy(o);
      this.hitStop = 0.14;
    }
  }

  hurtPlayer(dmg, sx, sz) {
    const p = this.player;
    if (this.god || p.inv > 0 || p.dead || this.state !== 'playing') return false;
    p.hp -= dmg;
    p.inv = 1.15;
    p.blink = 1.15;
    let dx = p.x - sx, dz = p.z - sz;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    p.kx = dx * 11;
    p.kz = dz * 11;
    this.hurtFlash = 1;
    this.fx.shake(0.85);
    this.audio.hurt();
    this.fx.burst(p.x, 1.0, p.z, { count: 10, colors: PAPER_COLORS, speed: 5, up: 5, size: 0.2, life: 0.7 });
    this.fx.number(p.x, 2.6, p.z, '-1', 'hurt');
    this.hitStop = Math.max(this.hitStop, 0.06);
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      p.deadT = 0;
      this.state = 'dead';
      this.endT = 0;
      this.endShown = false;
      this.timeScale = 0.4;
      this.audio.lose();
      this.fx.stain(p.x, p.z, 4.5);
    }
    return true;
  }

  collect(k) {
    const p = this.player;
    if (k.kind === 'heart') {
      p.hp = Math.min(p.maxHp, p.hp + 1);
      this.audio.heart();
      this.fx.number(k.x, 1.9, k.z, '+1', 'heal');
    } else {
      this.stars++;
      this.audio.star();
      this.fx.number(k.x, 1.6, k.z, '+1', 'star');
    }
    this.fx.burst(k.x, k.y, k.z, { count: 5, colors: k.kind === 'heart' ? ['#cf3f2b', '#f0a04a'] : ['#f0cf6a', '#fbf1d8'], speed: 3, up: 3, size: 0.14, life: 0.45 });
  }

  plantLantern(x, z) {
    const p = this.player;
    const live = this.lanterns.filter((l) => l.life > 0.5);
    if (live.length >= 3) live[0].life = Math.min(live[0].life, 0.45); // 最多三盏，先收最早的
    p.lanternCd = 0.6;
    this.lanterns.push(new Lantern(this, x, z, this.dummyLight));
    this.audio.lantern();
    this.fx.burst(x, 0.4, z, { count: 8, colors: ['#f0cf6a', '#fbf1d8'], speed: 3, up: 4, size: 0.16, life: 0.6 });
    this.fx.number(x, 2.9, z, '灯笼', 'star');
  }

  shootInk(x, z, tx, tz) {
    this.shots.push(new Shot(this, x, z, tx, tz));
    this.audio.shoot();
  }

  separate() {
    const E = this.enemies;
    for (let i = 0; i < E.length; i++)
      for (let j = i + 1; j < E.length; j++) {
        const a = E[i], b = E[j];
        if (!a.alive || !b.alive || !!a.def.fly !== !!b.def.fly) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = (a.r + b.r) * 0.9;
        if (d >= min || d < 1e-4) continue;
        const k = ((min - d) / d) * 2, ma = b.def.mass / (a.def.mass + b.def.mass);
        a.x -= dx * k * ma;
        a.z -= dz * k * ma;
        b.x += dx * k * (1 - ma);
        b.z += dz * k * (1 - ma);
      }
  }

  // ============================================================ 镜头 / 灯光
  applyLight() {
    const n = this.night;
    this.hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, n);
    this.hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, n);
    this.hemi.intensity = lerp(DAY.hemiI, NIGHT.hemiI, n);
    this.sun.color.lerpColors(DAY.sun, NIGHT.sun, n);
    this.sun.intensity = lerp(DAY.sunI, NIGHT.sunI, n);
    this.scene.fog.color.lerpColors(DAY.fog, NIGHT.fog, n);
    this.scene.background.lerpColors(DAY.bg, NIGHT.bg, n);
    const u = this.post.uniforms;
    u.uExposure.value = lerp(DAY.exposure, NIGHT.exposure, n);
    u.uTint.value.set(lerp(DAY.tint[0], NIGHT.tint[0], n), lerp(DAY.tint[1], NIGHT.tint[1], n), lerp(DAY.tint[2], NIGHT.tint[2], n));
  }

  updateCamera(dt) {
    const p = this.player, c = this.cam, cam = this.camera;
    let tx = p.x, tz = p.z - 4, fx = p.x, fz = p.z;
    if (this.state === 'title') {
      tx = this.startPos.x + Math.sin(this.real * 0.13) * 2.5;
      tz = this.startPos.z - 5 + Math.cos(this.real * 0.1) * 1.2;
      fx = tx;
      fz = tz;
    } else if (this.state === 'dead') tz = p.z - 2.6;
    if (dt > 0) {
      c.x = damp(c.x, tx, 3.5, dt);
      c.z = damp(c.z, tz, 3.5, dt);
      c.dist = damp(c.dist, this.state === 'dead' ? 27 : ZOOMS[this.zoomIdx], 2.5, dt);
    } else {
      c.x = tx;
      c.z = tz;
      c.dist = ZOOMS[this.zoomIdx];
    }
    cam.position.set(c.x + DIR.x * c.dist, 0.8 + DIR.y * c.dist, c.z + DIR.z * c.dist);
    cam.lookAt(c.x, 0.8, c.z);
    cam.updateMatrixWorld();
    this.fx.camQuat.copy(cam.quaternion);
    this.post.uniforms.uFocus.value = cam.position.distanceTo(this._v.set(fx, 0.8, fz));
  }

  /** 阴影相机跟着镜头走，并按纹素对齐，避免移动时阴影边缘抖动 */
  updateSun() {
    const L = this.sunDir, sh = this.sun.shadow, texel = (sh.camera.right - sh.camera.left) / sh.mapSize.x;
    const tx = this.cam.x, tz = this.cam.z - 5;
    const f = this._v.set(-L.x, -L.y, -L.z);
    const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    const u = new THREE.Vector3().crossVectors(r, f).normalize();
    const t = new THREE.Vector3(tx, 0, tz);
    const pr = t.dot(r), pu = t.dot(u);
    t.addScaledVector(r, Math.round(pr / texel) * texel - pr).addScaledVector(u, Math.round(pu / texel) * texel - pu);
    this.sun.target.position.copy(t);
    this.sun.position.copy(t).addScaledVector(L, 75);
    this.sun.target.updateMatrixWorld();
  }

  updateLamps(dt) {
    const lamps = this.world.lamps;
    if (!lamps.length) return;
    const near = lamps.map((l, i) => ({ i, d: Math.hypot(l.x - this.cam.x, l.z - this.cam.z) })).sort((a, b) => a.d - b.d).slice(0, 3).map((o) => o.i);
    for (const s of this.lampSlots) {
      const want = s.lamp !== null && near.includes(s.lamp);
      s.fade = clamp(s.fade + (want ? dt * 3 : -dt * 5), 0, 1);
      if (!want && s.fade <= 0) s.lamp = near.find((i) => !this.lampSlots.some((q) => q.lamp === i)) ?? null;
      if (s.lamp !== null) {
        const l = lamps[s.lamp];
        s.l.position.set(l.x, l.y, l.z + 0.5);
        s.l.intensity = 26 * this.night * s.fade;
      } else s.l.intensity = 0;
    }
  }

  mouseGround() {
    const m = this.input.mouse, el = this.renderer.domElement.getBoundingClientRect();
    this._ndc.set(((m.x - el.left) / el.width) * 2 - 1, -((m.y - el.top) / el.height) * 2 + 1);
    this.ray.setFromCamera(this._ndc, this.camera);
    return this.ray.ray.intersectPlane(this.plane, this.mousePt) ? this.mousePt : null;
  }

  project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.camera);
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }
}
