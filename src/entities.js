// 玩家、墨怪、墨弹、掉落物、灯笼
import * as THREE from 'three';
import { makeCard, spriteTexture, fxMaterial } from './paper.js';
import { damp, clamp, TAU, mulberry32, angDiff } from './util.js';
import { groundY, inRiver, onBridge, clampToBounds, BOUNDS } from './layout.js';
import { resolveColliders } from './world.js';
import { INK_COLORS, PAPER_COLORS } from './fx.js';

const _hit = { nx: 0, nz: 0 };
const rng = mulberry32(31337);

export const ATK_DUR = 0.25;
const SPEED = 7.2, DASH_SPEED = 27, DASH_TIME = 0.17, DASH_CD = 0.85;

// =====================================================================
// 玩家：提灯旅人
// =====================================================================
export class Player {
  constructor(game) {
    this.g = game;
    const A = game.ART;
    this.root = new THREE.Group();
    this.body = makeCard(A.traveller_idle, { dynamic: true });
    this.root.add(this.body);
    this.frameTex = [A.traveller_idle, A.traveller_walk1, A.traveller_walk2].map((s) => spriteTexture(s.canvas));
    // 两节骨：肩膀 → 手腕 → 灯杖握点。
    // 立牌永远正对镜头，所以只能绕 z（屏幕平面）转：绕 y 会把卡片侧过去，手臂看着就错位了。
    this.armPivot = new THREE.Group();
    this.armPivot.position.set(0.33, 0.85, 0.05); // 角色右肩（贴图袖根的位置）
    this.arm = makeCard(A.arm, { dynamic: true });
    this.armPivot.add(this.arm);
    this.root.add(this.armPivot);

    this.staffPivot = new THREE.Group();
    this.staffPivot.position.set(0.477, -0.336, 0.01); // 手腕相对肩膀的偏移
    this.armPivot.add(this.staffPivot);
    this.staff = makeCard(A.staff, { dynamic: true });
    this.staffPivot.add(this.staff);
    const s = A.staff;
    if (s.glow) {
      const lx = ((s.glow.x - s.px) / s.canvas.width) * s.w, ly = ((s.py - s.glow.y) / s.canvas.height) * s.h;
      this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMaterial(spriteTexture(A.glow.canvas), { additive: true, color: 0xffc070, opacity: 0 }));
      this.halo.position.set(lx, ly, 0.05);
      this.halo.rotation.x = -0.65;
      this.halo.scale.setScalar(2.2);
      this.halo.renderOrder = 6;
      this.staffPivot.add(this.halo);
      this.light = new THREE.PointLight(0xffb060, 0, 16, 1.7);
      this.light.position.set(lx, ly + 0.2, 0.6);
      this.staffPivot.add(this.light);
      this.tipX = lx;
      this.tipY = ly;
    }
    game.scene.add(this.root);
    this.reset();
  }

  reset() {
    this.x = this.g.startPos.x;
    this.z = this.g.startPos.z;
    this.vx = this.vz = this.kx = this.kz = 0;
    this.facing = 1;
    this.hp = this.maxHp = 6;
    this.inv = 0;
    this.blink = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.dashX = 1;
    this.dashZ = 0;
    this.atkT = -1;
    this.atkHit = false;
    this.combo = 0;
    this.comboT = 9;
    this.aim = 0;
    this.swingDir = 1;
    this.walkT = 0;
    this.t = 0;
    this.frame = 0;
    this.dead = false;
    this.deadT = 0;
    this.lanternCd = 0;
    this.rippleT = 0;
    this.root.visible = true;
    this.root.rotation.set(0, 0, 0);
    this.root.position.set(this.x, 0, this.z);
    this.body.rotation.z = 0;
  }

  get dashing() {
    return this.dashT > 0;
  }

  update(dt) {
    const g = this.g, inp = g.input;
    this.t += dt;
    this.inv = Math.max(0, this.inv - dt);
    this.blink = Math.max(0, this.blink - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.lanternCd = Math.max(0, this.lanternCd - dt);
    this.comboT += dt;
    if (this.dead) {
      this.deadT += dt;
      this.root.rotation.x = -1.45 * Math.min(1, this.deadT / 0.5);
      this.vx = this.vz = 0;
      return;
    }
    const ax = inp.axis(); // 键盘方向键 + 触屏摇杆
    let mx = ax.x, mz = ax.z;
    const ml = ax.len;

    // 冲刺（带无敌帧）
    if ((inp.hit('ShiftLeft') || inp.hit('ShiftRight') || inp.hit('KeyK')) && this.dashCd <= 0) {
      if (ml > 0.2) {
        const dl = Math.hypot(mx, mz) || 1;
        this.dashX = mx / dl;
        this.dashZ = mz / dl;
      } else {
        this.dashX = this.facing;
        this.dashZ = 0;
      }
      this.dashT = DASH_TIME;
      this.dashCd = DASH_CD;
      this.inv = Math.max(this.inv, 0.26);
      this.atkT = -1;
      g.audio.dash();
      g.fx.burst(this.x, 0.3, this.z, { count: 7, colors: PAPER_COLORS, speed: 3, up: 2.5, size: 0.18, life: 0.5 });
    }

    // 攻击：三连击，第三下是回旋
    const wantAtk = inp.mouse.down || inp.down('Space') || inp.down('KeyJ');
    if (wantAtk && this.dashT <= 0 && (this.atkT < 0 || this.atkT >= ATK_DUR * 0.72)) this.startAttack();
    if (this.atkT >= 0) {
      this.atkT += dt;
      if (!this.atkHit && this.atkT >= 0.075) {
        this.atkHit = true;
        g.playerStrike(this);
      }
      if (this.atkT >= ATK_DUR) this.atkT = -1;
    }

    // 挂灯笼
    if (inp.hit('KeyE') && this.lanternCd <= 0) g.plantLantern(this.x, this.z);

    // 位移
    const speed = SPEED * (this.atkT >= 0 ? 0.6 : 1);
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.vx = this.dashX * DASH_SPEED;
      this.vz = this.dashZ * DASH_SPEED;
    } else {
      this.vx = damp(this.vx, mx * speed, 20, dt);
      this.vz = damp(this.vz, mz * speed, 20, dt);
    }
    this.x += (this.vx + this.kx) * dt;
    this.z += (this.vz + this.kz) * dt;
    this.kx = damp(this.kx, 0, 9, dt);
    this.kz = damp(this.kz, 0, 9, dt);
    resolveColliders(this, 0.45, g.world.colliders, _hit);
    clampToBounds(this);
    if (Math.abs(mx) > 0.1 && this.atkT < 0) this.facing = mx > 0 ? 1 : -1;

    // 涉水涟漪
    if (inRiver(this.x, this.z) && !onBridge(this.x, this.z) && Math.hypot(this.vx, this.vz) > 1.5) {
      this.rippleT -= dt;
      if (this.rippleT <= 0) {
        this.rippleT = 0.22;
        g.fx.ripple(this.x, this.z, 1.1);
      }
    }
  }

  startAttack() {
    const g = this.g;
    this.combo = this.comboT < 0.65 ? (this.combo + 1) % 3 : 0;
    this.comboT = 0;
    this.atkT = 0;
    this.atkHit = false;
    const spin = this.combo === 2;
    let aim = this.facing > 0 ? 0 : Math.PI;
    if (g.input.mouseFresh(3) && g.mouseGround) {
      const p = g.mouseGround();
      if (p && Math.hypot(p.x - this.x, p.z - this.z) > 0.35) aim = Math.atan2(p.z - this.z, p.x - this.x);
      // 鼠标附近有怪就吸附过去
      const e = g.nearestEnemy(p ? p.x : this.x, p ? p.z : this.z, 2.4);
      if (e) aim = Math.atan2(e.z - this.z, e.x - this.x);
    } else {
      const e = g.nearestEnemy(this.x, this.z, 6);
      if (e) aim = Math.atan2(e.z - this.z, e.x - this.x);
    }
    this.aim = aim;
    this.facing = Math.cos(aim) >= 0 ? 1 : -1;
    this.swingDir = this.combo === 1 ? -1 : 1;
    const y = groundY(this.x, this.z) + 1.05;
    if (spin) {
      for (let i = 0; i < 3; i++) g.fx.slash(this.x, y, this.z, aim + (i * TAU) / 3, 3.7, 1, 0.3);
    } else g.fx.slash(this.x, y, this.z, aim, 3.2, this.swingDir, 0.2);
    g.audio.slash(this.combo);
  }

  animate(dt) {
    const g = this.g;
    const moving = Math.hypot(this.vx, this.vz) > 0.9 && this.dashT <= 0 && !this.dead;
    if (moving) this.walkT += dt * 9.5;
    else this.walkT = 0;
    const fr = moving ? (Math.floor(this.walkT) % 2 === 0 ? 1 : 2) : 0;
    if (fr !== this.frame) {
      this.frame = fr;
      this.body.material.map = this.frameTex[fr];
    }
    this.body.scale.x = this.facing;
    this.body.position.y = moving ? Math.abs(Math.sin(this.walkT * Math.PI)) * 0.07 : Math.sin(this.t * 2.2) * 0.012;
    let tilt = moving ? Math.sin(this.walkT * Math.PI) * 0.075 * this.facing : 0;
    if (this.dashT > 0) tilt = -0.55 * this.dashX;
    if (this.atkT >= 0) tilt = -0.2 * this.facing * Math.sin((this.atkT / ATK_DUR) * Math.PI);
    this.body.rotation.z = damp(this.body.rotation.z, tilt, 18, dt);
    this.armPivot.position.x = 0.33 * this.facing;
    this.armPivot.scale.x = this.facing; // 左朝向整体镜像，姿势不用再算一遍

    // 灯杖：给「杖在屏幕上的角度」定姿势，再拆成肩转一点、腕转很多
    const POLE_ART = 1.08; // 贴图里杖身本身的上扬角（约 62°）
    let poleScreen = 1.30 + Math.sin(this.t * 1.7) * 0.06; // 平时斜举
    if (this.atkT >= 0) {
      const e = Math.min(1, this.atkT / (ATK_DUR * 0.8));
      const k = e * e * (3 - 2 * e);
      poleScreen = this.combo === 2
        ? 1.2 - TAU * k                                          // 第三下：整圈回旋
        : (this.swingDir > 0 ? 1.95 - 2.45 * k : -0.5 + 2.45 * k); // 一、二下：一上一下对砍
    }
    const rig = poleScreen - POLE_ART;
    const armAngle = clamp(rig * 0.12, -0.22, 0.22);
    this.armPivot.rotation.z = armAngle;
    this.staffPivot.rotation.z = rig - armAngle;
    // 走动时手臂轻微起伏
    this.arm.position.y = moving ? Math.abs(Math.sin(this.walkT * Math.PI)) * 0.04 : 0;
    // 灯杖轻微起伏
    this.staff.position.y = moving ? Math.abs(Math.sin(this.walkT * Math.PI)) * 0.05 : 0;

    this.root.position.set(this.x, groundY(this.x, this.z), this.z);
    this.root.visible = !(this.blink > 0 && Math.floor(this.blink * 18) % 2 === 0);
    const night = g.night;
    if (this.halo) {
      this.halo.material.uniforms.uOpacity.value = 0.04 + 0.55 * night;
      this.light.intensity = 3 + 19 * night + (this.atkT >= 0 ? 8 : 0);
    }
  }
}

// =====================================================================
// 墨怪
// =====================================================================
export const ENEMY_TYPES = {
  blob: { hp: 2, r: 0.5, speed: 5.0, score: 1, sprite: 'blob', mass: 1, touch: 0.55, name: '墨团' },
  fox: { hp: 5, r: 0.7, speed: 6.0, score: 3, sprite: 'fox', mass: 1.4, touch: 0.5, name: '折狐' },
  moth: { hp: 3, r: 0.6, speed: 4.4, score: 2, sprite: 'moth_1', sprite2: 'moth_2', mass: 0.8, fly: 2.1, name: '墨蛾' },
  boss: { hp: 160, r: 1.9, speed: 2.3, score: 20, sprite: 'boss', mass: 5, touch: 0.5, name: '墨纸之王' },
};

export class Enemy {
  constructor(game, type, x, z) {
    const def = ENEMY_TYPES[type];
    this.g = game;
    this.type = type;
    this.def = def;
    this.x = x;
    this.z = z;
    this.vx = this.vz = this.kx = this.kz = 0;
    this.r = def.r;
    this.hp = this.maxHp = def.hp;
    this.alive = true;
    this.t = rng() * 10;
    this.st = 0;
    this.state = 'spawn';
    this.fold = 0;
    this.foldV = 0;
    this.flash = 0;
    this.punch = 0;
    this.hitCd = 0.3;
    this.slow = 0;
    this.facing = x > game.player.x ? -1 : 1;
    this.hop = 0;
    this.jump = 0;
    this.patience = rng() * 1.2;
    this.cd = 1.2 + rng() * 1.6;
    this.orbit = rng() * TAU;
    this.orbitDir = rng() < 0.5 ? -1 : 1;
    this.slamCd = 2.5;
    this.summonCd = 6;
    this.adds = 0;
    this.tele = null;
    this.root = new THREE.Group();
    this.card = makeCard(game.ART[def.sprite], { dynamic: true });
    this.root.add(this.card);
    if (def.sprite2) {
      this.card2 = makeCard(game.ART[def.sprite2], { dynamic: true });
      this.card2.visible = false;
      this.root.add(this.card2);
    }
    this.root.position.set(x, 0, z);
    this.root.rotation.x = -1.45;
    game.scene.add(this.root);
  }

  setState(s) {
    this.state = s;
    this.st = 0;
  }

  update(dt) {
    const g = this.g, p = g.player;
    this.t += dt;
    this.st += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.punch = damp(this.punch, 0, 14, dt);
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.slow = Math.max(0, this.slow - dt);

    if (this.state === 'spawn') {
      this.foldV += (1 - this.fold) * 170 * dt;
      this.foldV *= Math.exp(-12 * dt);
      this.fold += this.foldV * dt;
      if (this.fold > 0.93 && Math.abs(this.foldV) < 2.5) {
        this.fold = 1;
        this.setState(this.type === 'fox' ? 'chase' : this.type === 'moth' ? 'hover' : 'walk');
      }
    } else {
      const k = this.slow > 0 ? 0.6 : 1;
      if (this.type === 'blob') this.thinkBlob(dt, p, k);
      else if (this.type === 'fox') this.thinkFox(dt, p, k);
      else if (this.type === 'moth') this.thinkMoth(dt, p, k);
      else this.thinkBoss(dt, p, k);
    }

    this.x += (this.vx + this.kx) * dt;
    this.z += (this.vz + this.kz) * dt;
    this.kx = damp(this.kx, 0, 7, dt);
    this.kz = damp(this.kz, 0, 7, dt);
    if (!this.def.fly) {
      if (resolveColliders(this, this.r * 0.85, g.world.colliders, _hit)) {
        // 被挡住：沿切线滑向玩家，避免卡在树/屋后
        const tx = -_hit.nz, tz = _hit.nx;
        const s = (p.x - this.x) * tx + (p.z - this.z) * tz > 0 ? 1 : -1;
        this.x += tx * s * 3.2 * dt;
        this.z += tz * s * 3.2 * dt;
      }
    }
    clampToBounds(this, this.r * 0.5);
  }

  touch(p, extra = 0) {
    if (Math.hypot(p.x - this.x, p.z - this.z) < this.r + extra && this.hitCd <= 0) {
      if (this.g.hurtPlayer(1, this.x, this.z)) this.hitCd = 0.9;
    }
  }

  thinkBlob(dt, p, k) {
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1;
    const ph = this.st % 0.54;
    if (ph < 0.4) {
      const sp = this.def.speed * k;
      this.vx = damp(this.vx, (dx / d) * sp, 9, dt);
      this.vz = damp(this.vz, (dz / d) * sp, 9, dt);
      this.hop = Math.sin((ph / 0.4) * Math.PI);
    } else {
      this.vx = damp(this.vx, 0, 18, dt);
      this.vz = damp(this.vz, 0, 18, dt);
      this.hop = 0;
    }
    this.touch(p, this.def.touch);
  }

  thinkFox(dt, p, k) {
    const g = this.g;
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
    switch (this.state) {
      case 'chase': {
        const sp = this.def.speed * k;
        this.vx = damp(this.vx, nx * sp, 6, dt);
        this.vz = damp(this.vz, nz * sp, 6, dt);
        if (d < 9.5 && this.st > 0.4 + this.patience) {
          this.setState('strafe');
          this.strafeDir = rng() < 0.5 ? -1 : 1;
          this.strafeDur = 0.45 + rng() * 0.8;
        }
        break;
      }
      case 'strafe': {
        const tx = -nz * this.strafeDir, tz = nx * this.strafeDir;
        const radial = d > 8 ? 0.7 : d < 5.5 ? -0.7 : 0;
        const sp = 3.8 * k;
        this.vx = damp(this.vx, (tx + nx * radial) * sp, 6, dt);
        this.vz = damp(this.vz, (tz + nz * radial) * sp, 6, dt);
        if (this.st > this.strafeDur) {
          this.setState('windup');
          this.lungeA = Math.atan2(dz, dx);
          this.facing = Math.cos(this.lungeA) >= 0 ? 1 : -1;
          this.tele = g.fx.strip(this.x, this.z, this.lungeA, 9.4, 1.8, 0.62);
          g.audio.warn();
        }
        break;
      }
      case 'windup':
        this.vx = damp(this.vx, 0, 14, dt);
        this.vz = damp(this.vz, 0, 14, dt);
        if (this.st > 0.62) {
          this.setState('lunge');
          g.fx.cancel(this.tele);
          this.tele = null;
          g.audio.lunge();
        }
        break;
      case 'lunge':
        this.vx = Math.cos(this.lungeA) * 24;
        this.vz = Math.sin(this.lungeA) * 24;
        if (this.st > 0.38) this.setState('recover');
        break;
      case 'recover':
        this.vx = damp(this.vx, 0, 6, dt);
        this.vz = damp(this.vz, 0, 6, dt);
        if (this.st > 0.95) {
          this.setState('chase');
          this.patience = rng() * 1.3;
        }
        break;
    }
    this.touch(p, this.def.touch);
  }

  thinkMoth(dt, p, k) {
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1;
    this.orbit += this.orbitDir * dt * 0.3;
    const ta = Math.atan2(-dz, -dx) + this.orbit;
    const tx = p.x + Math.cos(ta) * 9.5 - this.x, tz = p.z + Math.sin(ta) * 9.5 - this.z;
    const td = Math.hypot(tx, tz) || 1;
    const sp = this.def.speed * k * Math.min(1, td / 3);
    this.vx = damp(this.vx, (tx / td) * sp, 3, dt);
    this.vz = damp(this.vz, (tz / td) * sp, 3, dt);
    this.cd -= dt;
    if (this.state === 'hover') {
      if (this.cd <= 0 && d < 17) this.setState('charge');
    } else if (this.st > 0.5) {
      this.g.shootInk(this.x, this.z, p.x + p.vx * 0.22, p.z + p.vz * 0.22);
      this.setState('hover');
      this.cd = 2.3 + rng() * 1.3;
    }
  }

  thinkBoss(dt, p, k) {
    const g = this.g;
    const rage = this.hp < this.maxHp * 0.4;
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
    this.slamCd -= dt;
    this.summonCd -= dt;
    switch (this.state) {
      case 'walk': {
        const sp = this.def.speed * (rage ? 1.55 : 1) * k;
        this.vx = damp(this.vx, nx * sp, 3, dt);
        this.vz = damp(this.vz, nz * sp, 3, dt);
        if (this.slamCd <= 0 && d < 10) {
          this.setState('slamWind');
          this.slamDur = rage ? 0.85 : 1.05;
          this.slamX = p.x;
          this.slamZ = p.z;
          this.tele = g.fx.ring(p.x, p.z, 4.4, this.slamDur);
          g.audio.warn();
        } else if (this.summonCd <= 0 && this.adds < 4) {
          this.setState('summon');
          this.summonCd = 9;
        }
        break;
      }
      case 'slamWind': {
        this.vx = damp(this.vx, 0, 9, dt);
        this.vz = damp(this.vz, 0, 9, dt);
        const tt = Math.min(1, this.st / (this.slamDur * 0.6));
        const m = Math.min(1, dt * 5);
        this.x += (this.slamX - this.x) * m;
        this.z += (this.slamZ - this.z) * m;
        this.jump = Math.sin(tt * Math.PI * 0.5) * 2.8;
        if (this.st >= this.slamDur) {
          this.setState('slam');
          this.jump = 0;
          g.fx.cancel(this.tele);
          this.tele = null;
          if (Math.hypot(p.x - this.slamX, p.z - this.slamZ) < 4.6) g.hurtPlayer(1, this.slamX, this.slamZ);
          g.fx.shake(1.3);
          g.audio.slam();
          g.fx.burst(this.slamX, 0.3, this.slamZ, { count: 34, colors: INK_COLORS, speed: 11, up: 7, size: 0.3, life: 1.1 });
          g.fx.burst(this.slamX, 0.3, this.slamZ, { count: 18, colors: PAPER_COLORS, speed: 9, up: 6, size: 0.24, life: 1.0 });
          g.fx.stain(this.slamX, this.slamZ, 5.5);
        }
        break;
      }
      case 'slam':
        this.vx = this.vz = 0;
        if (this.st > (rage ? 0.75 : 1.15)) {
          this.setState('walk');
          this.slamCd = rage ? 1.5 : 2.6;
        }
        break;
      case 'summon':
        this.vx = damp(this.vx, 0, 8, dt);
        this.vz = damp(this.vz, 0, 8, dt);
        if (this.st > 0.85) {
          for (let i = 0; i < 2; i++) {
            const a = rng() * TAU;
            g.spawnEnemy('blob', this.x + Math.cos(a) * 3.2, this.z + Math.sin(a) * 3.2, true);
            this.adds++;
          }
          g.audio.warn();
          this.setState('walk');
        }
        break;
    }
    this.touch(p, this.def.touch);
  }

  hurt(dmg, nx, nz, knock) {
    this.hp -= dmg;
    this.flash = 0.11;
    this.punch = 1;
    const k = knock / this.def.mass;
    this.kx += nx * k;
    this.kz += nz * k;
    return this.hp <= 0;
  }

  animate(dt) {
    const g = this.g;
    let y = 0, sx = 1, sy = 1, tilt = 0;
    const flip = this.facing;
    if (this.type === 'blob') {
      y = this.hop * 0.55;
      sy = 1 + this.hop * 0.14 - (this.hop === 0 && this.st % 0.54 > 0.4 ? 0.16 : 0);
      sx = 2 - sy;
      tilt = clamp(-this.vx * 0.04, -0.3, 0.3);
      if (Math.abs(this.vx) > 0.5) this.facing = this.vx > 0 ? 1 : -1;
    } else if (this.type === 'fox') {
      const run = Math.hypot(this.vx, this.vz);
      y = Math.abs(Math.sin(this.t * 12)) * 0.1 * Math.min(1, run / 3);
      tilt = Math.sin(this.t * 12) * 0.06 * Math.min(1, run / 3);
      if (this.state === 'windup') {
        sy = 0.8;
        sx = 1.12;
        tilt = Math.sin(this.t * 70) * 0.05;
        this.root.position.x = this.x + Math.sin(this.t * 90) * 0.05;
      } else if (this.state === 'lunge') {
        sx = 1.25;
        sy = 0.88;
        tilt = -0.25 * flip;
      }
      if (this.state !== 'windup' && this.state !== 'lunge' && Math.abs(this.vx) > 0.6) this.facing = this.vx > 0 ? 1 : -1;
    } else if (this.type === 'moth') {
      y = this.def.fly + Math.sin(this.t * 2.6) * 0.28;
      tilt = clamp(-this.vx * 0.06, -0.4, 0.4);
      const open = Math.floor(this.t * 11) % 2 === 0;
      this.card.visible = open;
      this.card2.visible = !open;
      if (this.state === 'charge') {
        this.flash = Math.max(this.flash, 0.04 + 0.06 * Math.sin(this.t * 40));
        sy = 1.12;
      }
    } else {
      y = this.jump;
      const sq = this.state === 'slam' ? Math.max(0, 1 - this.st / 0.35) : 0;
      sy = 1 - sq * 0.28 + (this.state === 'slamWind' ? 0.1 : 0);
      sx = 1 + sq * 0.25;
      tilt = Math.sin(this.t * 2.2) * 0.035;
      if (Math.abs(this.vx) > 0.3) this.facing = this.vx > 0 ? 1 : -1;
    }
    const px = 1 + this.punch * 0.22, py = 1 - this.punch * 0.18;
    for (const c of [this.card, this.card2]) {
      if (!c) continue;
      c.scale.set(sx * px * this.facing, sy * py, 1);
      c.rotation.z = tilt;
      c.position.y = y;
      c.material.emissive.setScalar(this.flash > 0 ? 0.75 : 0);
    }
    this.root.rotation.x = -(1 - this.fold) * 1.45;
    this.root.position.set(this.x, groundY(this.x, this.z), this.z);
  }

  dispose() {
    this.g.scene.remove(this.root);
    this.card.material.dispose();
    if (this.card2) this.card2.material.dispose();
    if (this.tele) this.g.fx.cancel(this.tele);
  }
}

// =====================================================================
// 墨弹
// =====================================================================
export class Shot {
  constructor(game, x, z, tx, tz) {
    this.g = game;
    this.x = x;
    this.z = z;
    const d = Math.hypot(tx - x, tz - z) || 1;
    this.vx = ((tx - x) / d) * 10.5;
    this.vz = ((tz - z) / d) * 10.5;
    this.life = 3.4;
    this.dead = false;
    this.t = 0;
    this.card = makeCard(game.ART.inkdrop, { dynamic: true });
    this.card.scale.setScalar(1.45);
    game.scene.add(this.card);
  }
  update(dt) {
    const g = this.g, p = g.player;
    this.t += dt;
    this.life -= dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (Math.floor(this.t * 30) !== Math.floor((this.t - dt) * 30)) g.fx.burst(this.x, 1.1, this.z, { count: 1, colors: INK_COLORS, speed: 0.6, up: 0.5, size: 0.12, life: 0.35, grav: 6 });
    const out = this.x < BOUNDS.minX - 2 || this.x > BOUNDS.maxX + 2 || this.z < BOUNDS.minZ - 2 || this.z > BOUNDS.maxZ + 2;
    if (this.life <= 0 || out || resolveColliders(this, 0.25, g.world.colliders, _hit) || Math.hypot(p.x - this.x, p.z - this.z) < 0.85) {
      if (!out && this.life > 0) g.hurtPlayer(1, this.x - this.vx, this.z - this.vz);
      this.pop();
      return;
    }
    this.card.position.set(this.x, 1.05 + Math.sin(this.t * 9) * 0.08, this.z);
    this.card.rotation.z = this.t * 9;
  }
  pop() {
    if (this.dead) return;
    this.dead = true;
    this.g.fx.burst(this.x, 1.1, this.z, { count: 8, colors: INK_COLORS, speed: 4, up: 3, size: 0.16, life: 0.5 });
    this.g.scene.remove(this.card);
    this.card.material.dispose();
  }
}

// =====================================================================
// 掉落物：纸星 / 纸心
// =====================================================================
export class Pickup {
  constructor(game, kind, x, z) {
    this.g = game;
    this.kind = kind;
    this.x = x;
    this.z = z;
    const a = rng() * TAU, sp = 2 + rng() * 3;
    this.vx = Math.cos(a) * sp;
    this.vz = Math.sin(a) * sp;
    this.vy = 6 + rng() * 2;
    this.y = 0.8;
    this.t = 0;
    this.life = 16;
    this.dead = false;
    this.card = makeCard(game.ART[kind === 'heart' ? 'heart' : 'star'], { dynamic: true });
    game.scene.add(this.card);
  }
  update(dt) {
    const g = this.g, p = g.player;
    this.t += dt;
    this.life -= dt;
    this.vy -= 20 * dt;
    this.y += this.vy * dt;
    if (this.y < 0.55) {
      this.y = 0.55;
      this.vy = Math.abs(this.vy) > 1.5 ? -this.vy * 0.35 : 0;
    }
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1;
    if (this.t > 0.45 && d < 5.5 && !p.dead) {
      const pull = 26 * (1 - d / 6.5) + 5;
      this.vx = damp(this.vx, (dx / d) * pull, 10, dt);
      this.vz = damp(this.vz, (dz / d) * pull, 10, dt);
    } else {
      this.vx = damp(this.vx, 0, 4, dt);
      this.vz = damp(this.vz, 0, 4, dt);
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    clampToBounds(this, 0.8);
    if (d < 0.95 && this.t > 0.3 && !p.dead) {
      g.collect(this);
      this.dead = true;
    } else if (this.life <= 0) this.dead = true;
    if (this.dead) {
      g.scene.remove(this.card);
      this.card.material.dispose();
      return;
    }
    this.card.visible = this.life > 3 || Math.floor(this.life * 8) % 2 === 0;
    this.card.position.set(this.x, this.y + Math.sin(this.t * 4) * 0.08, this.z);
    this.card.rotation.y = this.t * 3.2;
  }
}

// =====================================================================
// 插在地上的灯笼：照亮并灼烧范围内的墨怪
// =====================================================================
export const LANTERN_R = 4.6;
export class Lantern {
  constructor(game, x, z, light) {
    this.g = game;
    this.x = x;
    this.z = z;
    this.light = light;
    this.life = 14;
    this.fold = 0;
    this.foldV = 0;
    this.tick = 0.3;
    this.t = 0;
    this.dead = false;
    const s = game.ART.lantern;
    this.root = new THREE.Group();
    this.card = makeCard(s, { dynamic: true });
    this.root.add(this.card);
    const glowTex = spriteTexture(game.ART.glow.canvas);
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fxMaterial(glowTex, { additive: true, color: 0xffa850, opacity: 0 }));
    this.pool.position.set(x, 0.065, z);
    this.pool.scale.setScalar(LANTERN_R * 2.5);
    this.pool.renderOrder = 2;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMaterial(glowTex, { additive: true, color: 0xffc070, opacity: 0 }));
    this.halo.rotation.x = -0.65;
    this.halo.scale.setScalar(2.4);
    this.halo.renderOrder = 6;
    this.root.add(this.halo);
    if (s.glow) this.halo.position.set(((s.glow.x - s.px) / s.canvas.width) * s.w, ((s.py - s.glow.y) / s.canvas.height) * s.h, 0.1);
    this.root.position.set(x, groundY(x, z), z);
    game.scene.add(this.root, this.pool);
  }
  update(dt) {
    const g = this.g;
    this.t += dt;
    this.life -= dt;
    const target = this.life > 0.5 ? 1 : 0;
    this.foldV += (target - this.fold) * 150 * dt;
    this.foldV *= Math.exp(-11 * dt);
    this.fold = Math.min(1.2, Math.max(0, this.fold + this.foldV * dt));
    if (this.life <= 0 && this.fold < 0.03) {
      this.dead = true;
      g.scene.remove(this.root, this.pool);
      this.card.material.dispose();
      this.pool.material.dispose();
      this.halo.material.dispose();
      return;
    }
    const fl = 0.9 + 0.1 * Math.sin(this.t * 13) * Math.sin(this.t * 7.3);
    const night = g.night;
    this.root.rotation.x = -(1 - this.fold) * 1.45;
    this.pool.material.uniforms.uOpacity.value = (0.22 + 0.6 * night) * this.fold * fl;
    this.halo.material.uniforms.uOpacity.value = (0.2 + 0.5 * night) * this.fold * fl;
    this.light.position.set(this.x, 1.9, this.z + 0.4);
    this.light.intensity = (7 + 20 * night) * this.fold * fl;
    // 灼烧
    if (this.life > 0.5) {
      this.tick -= dt;
      const burn = this.tick <= 0;
      if (burn) this.tick = 0.6;
      for (const e of g.enemies) {
        if (!e.alive || e.state === 'spawn') continue;
        if (Math.hypot(e.x - this.x, e.z - this.z) < LANTERN_R + e.r * 0.5) {
          e.slow = 0.3;
          if (burn) g.hurtEnemy(e, 1, 0, 0, 0, true);
        }
      }
    }
  }
}

export { angDiff };
