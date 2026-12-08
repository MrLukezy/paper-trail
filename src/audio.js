// 声音：全部用 WebAudio 现场合成（无素材）
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// 白天 F 大调，夜晚 D 小调
const PROG_DAY = [
  { pad: [53, 57, 60, 64], bass: 41, tones: [65, 69, 72, 77] },
  { pad: [50, 53, 57, 60], bass: 38, tones: [62, 65, 69, 74] },
  { pad: [46, 50, 53, 57], bass: 34, tones: [65, 70, 74, 77] },
  { pad: [48, 52, 55, 60], bass: 36, tones: [64, 67, 72, 76] },
];
const PROG_NIGHT = [
  { pad: [50, 53, 57], bass: 38, tones: [62, 65, 69, 74] },
  { pad: [46, 50, 53], bass: 34, tones: [62, 65, 70, 74] },
  { pad: [53, 57, 60], bass: 41, tones: [65, 69, 72, 77] },
  { pad: [48, 52, 55], bass: 36, tones: [64, 67, 72, 76] },
];
const SCALE_DAY = [65, 67, 69, 72, 74, 77, 79, 81];
const SCALE_NIGHT = [62, 65, 67, 69, 72, 74, 77, 79];
const STEP = 0.34;

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicOn = true;
    this.night = false;
    this.starN = 0;
    this.starT = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.9;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp);
    comp.connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.gain.value = 0.75;
    this.sfx.connect(this.master);
    this.music = c.createGain();
    this.music.gain.value = this.musicOn ? 0.6 : 0;
    this.music.connect(this.master);
    this.delay = c.createDelay(1.5);
    this.delay.delayTime.value = STEP * 1.5;
    const fb = c.createGain();
    fb.gain.value = 0.3;
    const wet = c.createGain();
    wet.gain.value = 0.3;
    this.delay.connect(fb);
    fb.connect(this.delay);
    this.delay.connect(wet);
    wet.connect(this.music);
    const len = c.sampleRate;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nextT = c.currentTime + 0.15;
    this.step = 0;
    this.timer = setInterval(() => this._schedule(), 110);
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.ctx) this.music.gain.setTargetAtTime(on ? 0.6 : 0, this.ctx.currentTime, 0.15);
  }
  setNight(n) {
    this.night = n;
  }

  // ---------- 基础发声 ----------
  tone({ type = 'sine', f0 = 440, f1 = 0, dur = 0.2, gain = 0.2, attack = 0.005, delay = 0, dest = null }) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfx);
    o.start(t);
    o.stop(t + dur + 0.03);
  }
  noise({ dur = 0.15, gain = 0.2, type = 'bandpass', f0 = 1000, f1 = 0, q = 1, delay = 0, attack = 0.004 }) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.03);
  }

  // ---------- 音效 ----------
  slash(combo) {
    if (combo === 2) {
      this.noise({ dur: 0.3, gain: 0.26, f0: 500, f1: 2600, q: 0.9 });
      this.noise({ dur: 0.26, gain: 0.16, f0: 2400, f1: 700, q: 1.2, delay: 0.06 });
    } else this.noise({ dur: 0.16, gain: 0.24, f0: combo ? 1500 : 1000, f1: combo ? 800 : 2400, q: 1.3 });
  }
  hit() {
    this.tone({ f0: 190, f1: 70, dur: 0.1, gain: 0.42 });
    this.noise({ dur: 0.05, gain: 0.2, type: 'highpass', f0: 2200 });
  }
  kill(big) {
    this.tone({ f0: big ? 240 : 430, f1: big ? 40 : 110, dur: big ? 0.7 : 0.16, gain: big ? 0.6 : 0.34 });
    this.noise({ dur: big ? 0.6 : 0.14, gain: big ? 0.4 : 0.22, type: 'lowpass', f0: big ? 900 : 1600, f1: 200 });
    if (big) for (let i = 0; i < 5; i++) this.tone({ type: 'triangle', f0: mtof(72 + i * 4), dur: 0.5, gain: 0.1, delay: 0.15 + i * 0.09 });
  }
  hurt() {
    this.tone({ type: 'sawtooth', f0: 320, f1: 105, dur: 0.24, gain: 0.24 });
    this.noise({ dur: 0.12, gain: 0.2, type: 'lowpass', f0: 800 });
  }
  dash() {
    this.noise({ dur: 0.14, gain: 0.16, type: 'highpass', f0: 900, f1: 3200 });
  }
  lantern() {
    this.tone({ f0: 660, dur: 0.7, gain: 0.16 });
    this.tone({ f0: 990, dur: 0.9, gain: 0.11, delay: 0.07 });
    this.tone({ f0: 1320, dur: 0.6, gain: 0.05, delay: 0.14 });
  }
  star() {
    const now = this.ctx ? this.ctx.currentTime : 0;
    this.starN = now - this.starT < 0.5 ? Math.min(7, this.starN + 1) : 0;
    this.starT = now;
    this.tone({ type: 'triangle', f0: mtof(81 + [0, 2, 4, 7, 9, 12, 14, 16][this.starN]), dur: 0.13, gain: 0.12 });
  }
  heart() {
    this.tone({ type: 'triangle', f0: 523, dur: 0.16, gain: 0.16 });
    this.tone({ type: 'triangle', f0: 784, dur: 0.3, gain: 0.16, delay: 0.11 });
  }
  wave() {
    for (const [m, g] of [[67, 0.14], [74, 0.09], [81, 0.06]]) this.tone({ f0: mtof(m), dur: 1.3, gain: g });
  }
  boss() {
    this.tone({ type: 'sawtooth', f0: 55, f1: 41, dur: 1.5, gain: 0.3, attack: 0.3 });
    this.tone({ type: 'sawtooth', f0: 82.4, f1: 61, dur: 1.5, gain: 0.18, attack: 0.3 });
    this.noise({ dur: 1.4, gain: 0.2, type: 'lowpass', f0: 300, f1: 90, attack: 0.4 });
  }
  warn() {
    this.tone({ type: 'square', f0: 520, dur: 0.07, gain: 0.07 });
    this.tone({ type: 'square', f0: 520, dur: 0.07, gain: 0.07, delay: 0.11 });
  }
  lunge() {
    this.noise({ dur: 0.22, gain: 0.2, f0: 700, f1: 2200, q: 1.5 });
  }
  slam() {
    this.tone({ f0: 95, f1: 32, dur: 0.45, gain: 0.8 });
    this.noise({ dur: 0.32, gain: 0.45, type: 'lowpass', f0: 500, f1: 90 });
  }
  shoot() {
    this.tone({ f0: 720, f1: 280, dur: 0.12, gain: 0.12 });
  }
  pop() {
    this.tone({ f0: 520, f1: 200, dur: 0.07, gain: 0.12 });
  }
  click() {
    this.tone({ type: 'triangle', f0: 880, dur: 0.06, gain: 0.1 });
  }
  lose() {
    [67, 64, 60, 57].forEach((m, i) => this.tone({ type: 'triangle', f0: mtof(m), dur: 0.5, gain: 0.16, delay: i * 0.24 }));
  }
  win() {
    [65, 69, 72, 77, 81].forEach((m, i) => this.tone({ type: 'triangle', f0: mtof(m), dur: 0.6, gain: 0.14, delay: i * 0.12 }));
    for (const m of [65, 69, 72, 77]) this.tone({ f0: mtof(m), dur: 2.2, gain: 0.08, delay: 0.7, attack: 0.05 });
  }

  // ---------- 音乐：按拍调度的生成式小曲 ----------
  _schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (this.nextT < c.currentTime - 1) this.nextT = c.currentTime + 0.05; // 标签页切回来后别补拍
    while (this.nextT < c.currentTime + 0.32) {
      if (this.musicOn) this._playStep(this.step, this.nextT);
      this.step++;
      this.nextT += STEP;
    }
  }
  _pluck(m, t, gain, dur, send) {
    const c = this.ctx, f = mtof(m);
    const o = c.createOscillator(), o2 = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o2.type = 'triangle';
    o2.frequency.value = f * 2.005;
    const g = c.createGain(), g2 = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g2.gain.value = 0.22;
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.music);
    if (send) g.connect(this.delay);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  }
  _pad(m, t, dur) {
    const c = this.ctx, f = mtof(m);
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.02, t + 0.6);
    g.gain.setValueAtTime(0.02, t + dur - 0.5);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.music);
    o.start(t);
    o.stop(t + dur + 0.7);
  }
  _playStep(step, t) {
    const bar = Math.floor(step / 8) % 4, s = step % 8;
    const ch = (this.night ? PROG_NIGHT : PROG_DAY)[bar];
    if (s === 0) for (const m of ch.pad) this._pad(m, t, STEP * 8);
    if (s === 0 || s === 4 || (this.night && s === 6)) this._pluck(ch.bass, t, 0.085, 0.9, false);
    const prob = this.night ? [0.75, 0.15, 0.4, 0.25, 0.6, 0.15, 0.45, 0.3] : [0.9, 0.3, 0.6, 0.4, 0.85, 0.25, 0.65, 0.45];
    if (Math.random() < prob[s]) {
      const pool = s % 4 === 0 || Math.random() < 0.45 ? ch.tones : this.night ? SCALE_NIGHT : SCALE_DAY;
      this._pluck(pool[Math.floor(Math.random() * pool.length)] - (this.night ? 12 : 0), t, 0.055, 0.8, true);
    }
  }
}
