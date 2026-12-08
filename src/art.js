/**
 * 纸径 · Paper Trail — 2D paper-cut art (browser Canvas 2D only, no imports).
 *
 *   import { PAL, buildArt } from './art.js';
 *   const art = buildArt({ seed: 1 });        // -> { [name]: Sprite }
 *   Sprite = { canvas, w, h, px, py, rim, glow?, hand? }
 *
 *  canvas : transparent background, art inset >= 8 px on every side
 *           (the four house textures are full-bleed / opaque instead).
 *  w, h   : world size of the WHOLE canvas (engine maps the full canvas on a w x h card).
 *  px, py : pivot in canvas px (origin top-left). Default = ground contact:
 *           horizontally centred, 96 % down the canvas (H - 9 px on canvases shorter than 225 px,
 *           so the >= 8 px transparent margin is always kept).
 *  rim    : true  -> engine adds the cream paper rim by dilating the silhouette (not drawn here).
 *           false -> textures / FX, use as-is.
 *  glow   : { x, y, r } light source (lantern pane) in canvas px.
 *  hand   : traveller / staff sprites — suggested canvas px of the shoulder joint, i.e. where the
 *           `staff` pivot should sit (the arm+staff rig rotates about the shoulder, not the hand).
 *
 * Deterministic: every sprite draws from its own seeded stream (mulberry32 keyed by name + seed),
 * so editing one sprite never changes another. The two halves of a tree (`*_back` / `*_front`)
 * deliberately share one layout stream keyed by the base name so the canopies register.
 */

export const PAL = {
  // paper
  paper: '#f3e6c8', khaki: '#d8c79c', line: '#4a2b1a',
  // autumn
  orange: '#e8862e', orangeDeep: '#d9601f', red: '#cf3f2b', crimson: '#a82a26',
  mustard: '#e5b53c', straw: '#f0cf6a',
  // greens
  olive: '#8a9440', moss: '#6f8440', greenDark: '#3f6b4a', tealGreen: '#2f7f73', pine: '#4f7440',
  // water
  water: '#63b3a6', waterLight: '#9fd6c8',
  // wood / rock
  wood: '#8a5430', woodDark: '#5e3520', rock: '#b99b6c', rockLight: '#d6bf90',
  // ink
  ink: '#2a2340', inkMid: '#4b3f6b', inkHi: '#7a6aa0', eye: '#fff6dc',
  // neighbouring tones
  orangeLight: '#f3a24c', orangeMid: '#ec9338', redLight: '#e0623f', crimsonDark: '#7e2022', mustardDark: '#c28d2c', mustardDarker: '#a37426', strawLight: '#f9e6a2',
  oliveDark: '#6b7534', oliveLight: '#a9b257', mossDark: '#566b36', greenDarker: '#2c4d37',
  tealDark: '#235f58', tealLight: '#49a393', pineDark: '#395a34', pineLight: '#6f9b56',
  woodLight: '#a96d42', woodDarker: '#3d2416', rockDark: '#96784e', rockMid: '#ad8f61', creamShade: '#e3d1a9',
  lantern: '#ffd568', lanternLight: '#fff1b4', inkDark: '#1b1630', white: '#ffffff',
};

const TAU = Math.PI * 2;

// ───────────────────────── seeded RNG ─────────────────────────
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeRng(name, seed) {
  return mulberry32((hashStr(name) ^ Math.imul((seed | 0) + 1, 0x9e3779b1)) >>> 0);
}

// ───────────────────────── canvases ─────────────────────────
function makeCanvas(w, h, doc) {
  const c = doc.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
const _scratch = new Map();
function scratch(g) {
  const key = g.W + 'x' + g.H;
  let c = _scratch.get(key);
  if (!c || c.ownerDocument !== g.doc) { c = makeCanvas(g.W, g.H, g.doc); _scratch.set(key, c); }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, g.W, g.H);
  return c;
}

// ───────────────────────── path helpers ─────────────────────────
function poly(ctx, pts) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
}
function rrect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
function smoothClosed(ctx, pts) {
  const n = pts.length;
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}
/** Scalloped edge from (x0,y0) to (x1,y1); bulges "down" for a left→right run (flip for right→left). */
function scallops(ctx, x0, y0, x1, y1, n, depth, flip = false) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L, ny = dx / L;
  if (flip) { nx = -nx; ny = -ny; }
  for (let i = 0; i < n; i++) {
    const ax = x0 + (dx * i) / n, ay = y0 + (dy * i) / n;
    const bx = x0 + (dx * (i + 1)) / n, by = y0 + (dy * (i + 1)) / n;
    ctx.quadraticCurveTo((ax + bx) / 2 + nx * depth * 2, (ay + by) / 2 + ny * depth * 2, bx, by);
  }
}
/** Half-ellipse dome with a scalloped top, flat bottom at `base`. */
function domePath(ctx, x, base, w, h, n, depth) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    pts.push([x + (Math.cos(a) * w) / 2, base + Math.sin(a) * h]);
  }
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1];
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
    ctx.quadraticCurveTo((p[0] + q[0]) / 2 + (dy / L) * depth * 2, (p[1] + q[1]) / 2 - (dx / L) * depth * 2, q[0], q[1]);
  }
  ctx.closePath();
}
/** Small pointed leaf mark centred on (x,y). */
function leafPath(ctx, x, y, len, ang, wid = 0.5) {
  const dx = (Math.cos(ang) * len) / 2, dy = (Math.sin(ang) * len) / 2;
  const nx = -Math.sin(ang) * len * wid, ny = Math.cos(ang) * len * wid;
  ctx.moveTo(x - dx, y - dy);
  ctx.quadraticCurveTo(x + nx, y + ny, x + dx, y + dy);
  ctx.quadraticCurveTo(x - nx, y - ny, x - dx, y - dy);
  ctx.closePath();
}
function sprig(ctx, x, y, len, ang) {
  for (const da of [-0.75, 0, 0.75]) {
    const a = ang + da;
    leafPath(ctx, x + Math.cos(a) * len * 0.52, y + Math.sin(a) * len * 0.52, len, a, 0.5);
  }
}
function dropPath(ctx, x, y, r) {
  ctx.moveTo(x, y - r * 2.1);
  ctx.bezierCurveTo(x + r * 0.5, y - r * 1.2, x + r, y - r * 0.6, x + r, y);
  ctx.arc(x, y, r, 0, Math.PI);
  ctx.bezierCurveTo(x - r, y - r * 0.6, x - r * 0.5, y - r * 1.2, x, y - r * 2.1);
  ctx.closePath();
}
function starPts(cx, cy, R, r, n = 5, rot = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i / (n * 2)) * TAU, rr = i % 2 ? r : R;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

// ───────────────────────── paint helpers ─────────────────────────
/**
 * Contact shadow of a paper piece. It is composited with `source-atop`, so it only ever lands on
 * art that is already on the canvas — the sprite silhouette itself stays crisp (the engine adds
 * the rim and the card shadow).
 */
function castShadow(g, drawFn, k = 1) {
  const { ctx, S } = g;
  const c = scratch(g);
  const s = c.getContext('2d');
  const m = ctx.getTransform();
  s.setTransform(m);
  s.shadowColor = 'rgba(70,35,12,0.35)';
  s.shadowBlur = 5 * S * k;
  s.shadowOffsetX = 0;
  s.shadowOffsetY = 2 * S * k;
  drawFn(s);
  s.shadowColor = 'rgba(0,0,0,0)';
  s.shadowBlur = 0; s.shadowOffsetY = 0;
  s.globalCompositeOperation = 'destination-out';
  drawFn(s);
  s.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.drawImage(c, 0, 0);
  ctx.restore();
}
/** Fill a shape, optional soft contact shadow, optional dark outline. */
function shape(g, path, fill, lw, o = {}) {
  const { ctx } = g;
  const { shadow = true, stroke = PAL.line, k = 1 } = o;
  if (fill) {
    if (shadow) castShadow(g, (s) => { s.beginPath(); path(s); s.fillStyle = fill; s.fill(); }, k);
    ctx.save();
    ctx.beginPath(); path(ctx);
    ctx.fillStyle = fill; ctx.fill();
    ctx.restore();
  }
  if (lw > 0) {
    ctx.save();
    ctx.beginPath(); path(ctx);
    ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
}
function flat(g, path, fill) {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath(); path(ctx);
  ctx.fillStyle = fill; ctx.fill();
  ctx.restore();
}
function line(g, pts, color, lw, close = false) {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
  ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}
function strokePath(g, path, color, lw) {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath(); path(ctx);
  ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}
function clip(g, path, fn) {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath(); path(ctx); ctx.clip();
  fn();
  ctx.restore();
}
/** Several paths merged into ONE paper piece: outline around the union, flat fill inside. */
function union(g, paths, fill, lw = g.lw, shadow = true) {
  const { ctx } = g;
  const sil = (s) => {
    s.lineJoin = 'round'; s.strokeStyle = PAL.line; s.fillStyle = PAL.line; s.lineWidth = lw * 2;
    for (const p of paths) { s.beginPath(); p(s); s.fill(); s.stroke(); }
  };
  if (shadow) castShadow(g, sil, 1);
  ctx.save(); sil(ctx); ctx.restore();
  for (const p of paths) flat(g, p, fill);
}
/** Run fn twice: as-is and mirrored about the canvas centre line (same RNG stream → symmetric). */
function mirror(g, fn) {
  fn(g);
  const { ctx, W } = g;
  ctx.save();
  ctx.translate(W, 0); ctx.scale(-1, 1);
  fn({ ...g, ctx, rnd: makeRng(g.name, g.seed) });
  ctx.restore();
}
function dashes(g, x0, y0, x1, y1, color, lw, pattern) {
  const { ctx } = g;
  ctx.save();
  ctx.setLineDash(pattern);
  line(g, [[x0, y0], [x1, y1]], color, lw);
  ctx.restore();
}

// ───────────────────────── registry ─────────────────────────
const DEFS = {};
function def(name, w, h, ppu, draw, extra = {}) {
  DEFS[name] = { w, h, ppu, draw, rim: true, ...extra };
}

function makeSprite(name, d, seed, doc) {
  const W = d.cw || Math.round(d.w * d.ppu), H = d.ch || Math.round(d.h * d.ppu);
  const ppu = W / d.w;
  const lw = Math.max(2.4, 3.2 * (ppu / 128));
  const canvas = makeCanvas(W, H, doc);
  const ctx = canvas.getContext('2d');
  const g = {
    ctx, W, H, w: d.w, h: d.h, ppu, S: ppu / 128, lw, lw2: lw * 0.72, lw3: lw * 0.5,
    rnd: makeRng(name, seed), name, seed, doc,
    ground: Math.min(H * 0.96, H - 9) - lw / 2,
  };
  const ret = d.draw(g) || {};
  const s = {
    canvas, w: d.w, h: d.h,
    px: d.px ?? ret.px ?? W / 2,
    py: d.py ?? ret.py ?? Math.min(H * 0.96, H - 9),
    rim: d.rim,
  };
  if (ret.glow) s.glow = ret.glow;
  if (ret.hand) s.hand = ret.hand;
  return s;
}

// ═════════════════════════ characters ═════════════════════════
function drawTraveller(g, pose) {
  const { ctx, lw, lw2 } = g;
  const cx = 128;
  const by = pose === 'walk1' ? -1 : pose === 'walk2' ? -3 : 0;
  const y = (v) => v + by;
  const ay = g.ground - 22; // planted ankle height (boot sole = ground line)

  // ---- legs + boots ----
  const P = {
    idle: { L: [cx - 17, ay, 0], R: [cx + 13, ay, 0] },
    walk1: { L: [cx - 30, ay + 1, 0.1], R: [cx + 30, ay - 8, -0.36] },
    walk2: { L: [cx + 6, ay - 10, -0.26], R: [cx - 4, ay, 0.02] },
  }[pose];
  const boot = (c) => {
    c.moveTo(-11, -8);
    c.lineTo(9, -8);
    c.quadraticCurveTo(11, 4, 19, 7);
    c.quadraticCurveTo(29, 11, 26, 22);
    c.lineTo(-11, 22);
    c.quadraticCurveTo(-15, 6, -11, -8);
    c.closePath();
  };
  const leg = (hip, a) => {
    shape(g, (c) => poly(c, [[hip[0] - 10, hip[1]], [hip[0] + 10, hip[1]], [a[0] + 9, a[1] - 2], [a[0] - 9, a[1] - 2]]), PAL.tealDark, lw);
    ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(a[2]);
    shape(g, boot, PAL.woodDark, lw);
    ctx.restore();
  };
  leg([cx + 15, y(224)], P.R);
  leg([cx - 16, y(224)], P.L);

  // ---- backpack (left = the back, since the figure faces right) ----
  const pack = (c) => rrect(c, 58, y(160), 60, 76, 14);
  shape(g, pack, PAL.wood, lw);
  clip(g, pack, () => {
    flat(g, (c) => c.rect(50, y(150), 80, 40), PAL.woodDark);
    flat(g, (c) => c.rect(50, y(212), 80, 40), PAL.woodLight);
  });
  strokePath(g, pack, PAL.line, lw);
  line(g, [[58, y(190)], [118, y(190)]], PAL.line, lw2);
  shape(g, (c) => rrect(c, 80, y(183), 13, 15, 3), PAL.mustard, lw2);

  // ---- scarf tail fluttering behind ----
  const tail = (c) => {
    c.moveTo(108, y(150));
    c.quadraticCurveTo(82, y(138), 48, y(150));
    c.lineTo(60, y(158));
    c.lineTo(46, y(170));
    c.quadraticCurveTo(80, y(164), 108, y(168));
    c.closePath();
  };
  shape(g, tail, PAL.red, lw);
  clip(g, tail, () => flat(g, (c) => c.rect(60, y(130), 12, 50), PAL.crimson));

  // ---- coat ----
  const coat = (c) => {
    c.moveTo(98, y(164));
    c.quadraticCurveTo(130, y(156), 162, y(164));
    c.quadraticCurveTo(178, y(170), 181, y(192));
    c.lineTo(190, y(234));
    c.quadraticCurveTo(130, y(243), 70, y(234));
    c.lineTo(78, y(192));
    c.quadraticCurveTo(82, y(170), 98, y(164));
    c.closePath();
  };
  shape(g, coat, PAL.tealGreen, lw);
  clip(g, coat, () => {
    flat(g, (c) => poly(c, [[60, y(150)], [106, y(150)], [98, y(250)], [60, y(250)]]), PAL.tealDark);
    flat(g, (c) => poly(c, [[154, y(150)], [200, y(150)], [200, y(250)], [162, y(250)]]), PAL.tealLight);
    for (let i = 0; i < 7; i++) line(g, [[80 + i * 15, y(229)], [88 + i * 15, y(229)]], PAL.tealDark, lw2);
  });
  strokePath(g, coat, PAL.line, lw);
  line(g, [[150, y(170)], [156, y(236)]], PAL.line, lw2);
  for (const b of [[160, 188], [162, 205], [164, 222]]) shape(g, (c) => ellipse(c, b[0], y(b[1]), 3.6, 3.6), PAL.straw, 0, { shadow: false });

  // ---- near arm (hanging, in front of the pack) ----
  const arm = (c) => {
    c.moveTo(92, y(168));
    c.quadraticCurveTo(106, y(164), 108, y(178));
    c.lineTo(103, y(212));
    c.quadraticCurveTo(93, y(221), 83, y(212));
    c.lineTo(84, y(182));
    c.quadraticCurveTo(86, y(171), 92, y(168));
    c.closePath();
  };
  shape(g, arm, PAL.tealGreen, lw);
  clip(g, arm, () => flat(g, (c) => c.rect(70, y(160), 20, 70), PAL.tealDark));
  strokePath(g, arm, PAL.line, lw);
  shape(g, (c) => ellipse(c, 92, y(219), 9, 9), PAL.paper, lw);

  // ---- scarf wrap ----
  const wrap = (c) => {
    c.moveTo(102, y(150));
    c.quadraticCurveTo(132, y(160), 164, y(150));
    c.lineTo(167, y(166));
    c.quadraticCurveTo(132, y(178), 99, y(166));
    c.closePath();
  };
  shape(g, wrap, PAL.red, lw);
  clip(g, wrap, () => flat(g, (c) => c.rect(96, y(160), 80, 30), PAL.crimson));

  // ---- head ----
  shape(g, (c) => ellipse(c, 134, y(134), 35, 30), PAL.paper, lw);
  flat(g, (c) => ellipse(c, 118, y(153), 6.5, 4), PAL.orangeLight);
  flat(g, (c) => ellipse(c, 143, y(140), 4.7, 5.4), PAL.line);
  flat(g, (c) => ellipse(c, 162, y(140), 4.3, 5), PAL.line);
  line(g, [[148, y(152)], [152, y(155)], [156, y(152)]], PAL.line, lw2);

  // ---- straw hat ----
  shape(g, (c) => ellipse(c, 132, y(110), 84, 15), PAL.mustardDark, lw); // back brim
  const brim = (c) => ellipse(c, 132, y(104), 84, 16);
  shape(g, brim, PAL.mustard, lw);
  clip(g, brim, () => {
    for (let i = 0; i < 11; i++) {
      const a = 0.12 * Math.PI + (i / 10) * 0.76 * Math.PI;
      line(g, [[132 + Math.cos(a) * 52, y(104) + Math.sin(a) * 9.5], [132 + Math.cos(a) * 76, y(104) + Math.sin(a) * 14]], PAL.mustardDark, lw2);
    }
  });
  const dome = (c) => {
    c.moveTo(88, y(103));
    c.bezierCurveTo(88, y(70), 104, y(42), 132, y(42));
    c.bezierCurveTo(160, y(42), 176, y(70), 176, y(103));
    c.quadraticCurveTo(132, y(112), 88, y(103));
    c.closePath();
  };
  shape(g, dome, PAL.straw, lw);
  clip(g, dome, () => {
    flat(g, (c) => c.rect(80, y(87), 110, 40), PAL.wood);
    for (const k of [0.42, 0.7]) {
      ctx.save(); ctx.setLineDash([7, 7]);
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const a = (0.12 + (i / 12) * 0.76) * Math.PI;
        const px = 132 + Math.cos(a) * 46 * k, py = y(103) - Math.sin(a) * 61 * k;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.lineWidth = lw2; ctx.strokeStyle = PAL.mustardDark; ctx.stroke();
      ctx.restore();
    }
  });
  strokePath(g, dome, PAL.line, lw);
  line(g, [[89, y(87)], [132, y(94)], [175, y(87)]], PAL.line, lw2);
  shape(g, (c) => rrect(c, 148, y(86), 14, 15, 3), PAL.straw, lw2, { shadow: false });

  return { hand: { x: 186, y: 204 } };
}

function drawLantern(g, cx, cy, w, h) {
  const { lw, lw2 } = g;
  const frame = PAL.woodDarker;
  const top = cy - h / 2, bot = cy + h / 2;
  g.ctx.save();
  g.ctx.strokeStyle = frame; g.ctx.lineWidth = lw2;
  g.ctx.beginPath(); g.ctx.arc(cx, top - h * 0.42, h * 0.11, 0, TAU); g.ctx.stroke();
  g.ctx.restore();
  const body = (c) => {
    c.moveTo(cx - w * 0.46, top); c.lineTo(cx + w * 0.46, top); c.lineTo(cx + w * 0.6, cy);
    c.lineTo(cx + w * 0.4, bot); c.lineTo(cx - w * 0.4, bot); c.lineTo(cx - w * 0.6, cy); c.closePath();
  };
  shape(g, body, PAL.lantern, lw, { stroke: frame });
  clip(g, body, () => flat(g, (c) => ellipse(c, cx, cy + h * 0.05, w * 0.3, h * 0.3), PAL.lanternLight));
  line(g, [[cx, top], [cx, bot]], frame, lw2);
  line(g, [[cx - w * 0.6, cy], [cx + w * 0.6, cy]], frame, lw2);
  shape(g, (c) => poly(c, [[cx - w * 0.66, top + 1], [cx - w * 0.2, top - h * 0.28], [cx + w * 0.2, top - h * 0.28], [cx + w * 0.66, top + 1]]), frame, lw2);
  shape(g, (c) => rrect(c, cx - w * 0.3, bot - 1, w * 0.6, h * 0.13, 2), frame, lw2);
  return { x: cx, y: cy, r: Math.max(w, h) * 0.5 };
}

/**
 * 右臂（袖子 + 拳头），旋转支点在**肩膀**（画布 86,128）。
 *
 * 手臂向右下伸出，末端是握拳的手；灯杖是单独的贴图（drawStaff），挂在手腕上。
 * 这样引擎可以「肩转一点、腕转很多」，挥灯时手臂不会整条甩到脸上去。
 */
function drawArm(g) {
  const { lw, lw2 } = g;
  const SH = [86, 128];
  const L = 70;                      // 手臂长度（画布 px）
  const ux = 0.819, uy = 0.574;      // 手臂方向：向右下约 35°，自然下垂
  const nx = -uy, ny = ux;           // 手臂法线（指向下缘）
  const q = (t, o) => [SH[0] + ux * L * t + nx * o, SH[1] + uy * L * t + ny * o];
  const WR = q(1, 0);
  const S1 = q(0, 17), S2 = q(0, -17);
  const W1 = q(1, 13), W2 = q(1, -13);

  // 肩头圆盖：把转动接缝盖住（圆形转起来形状不变）
  shape(g, (c) => ellipse(c, SH[0], SH[1], 18, 17), PAL.tealGreen, lw);

  const sleeve = (c) => {
    c.moveTo(S1[0], S1[1]);
    c.quadraticCurveTo(...q(-0.16, 15), S2[0], S2[1]);
    c.lineTo(W2[0], W2[1]);
    c.lineTo(W1[0], W1[1]);
    c.quadraticCurveTo(...q(1.06, 15), S1[0], S1[1]);
    c.closePath();
  };
  shape(g, sleeve, PAL.tealGreen, lw);
  clip(g, sleeve, () => {
    flat(g, (c) => poly(c, [q(0, 5), q(0, 22), q(1.1, 26), q(1.1, 9)]), PAL.tealDark);
    flat(g, (c) => poly(c, [q(0.05, -15), q(0.1, -8), q(0.95, -6), q(0.85, -13)]), PAL.tealLight);
  });
  strokePath(g, sleeve, PAL.line, lw);

  // 袖口
  shape(g, (c) => poly(c, [q(0.82, 14), q(0.95, 13), q(0.95, -13), q(0.82, -14)]), PAL.tealDark, lw2);

  // 握拳的手
  const [hx, hy] = q(1.06, 0);
  shape(g, (c) => ellipse(c, hx, hy, 12.5, 11.5, 0.61), PAL.paper, lw);
  line(g, [[hx - 9, hy - 3], [hx - 2, hy - 8]], PAL.line, lw2);
  line(g, [[hx - 7, hy + 3], [hx + 2, hy - 3]], PAL.line, lw2);
  line(g, [[hx - 4, hy + 8], [hx + 4, hy + 2]], PAL.line, lw2);
  return { hand: { x: Math.round(hx), y: Math.round(hy) } };
}

/**
 * 灯杖：杖身 + 弯钩 + 灯笼，旋转支点在**握点**（画布 100,150），不是杖的中间。
 * 引擎把这张卡挂在手腕上绕握点转，杖就绕着握点划弧（像真的在挥一根杖）。
 * 杖尖朝右上约 62°，灯笼垂在弯钩下方。
 */
function drawStaff(g) {
  const { ctx, lw, lw2 } = g;
  const P = [100, 150];                 // 握点 = 旋转支点
  const px = 0.469, py = -0.883;        // 杖的方向（右上，约 62°）
  const B = [P[0] - px * 44, P[1] - py * 44];   // 杖尾
  const T = [P[0] + px * 112, P[1] + py * 112]; // 杖身顶端
  const pole = (c) => {
    c.moveTo(B[0], B[1]);
    c.lineTo(T[0], T[1]);
    c.quadraticCurveTo(T[0] + 30, T[1] - 22, T[0] + 34, T[1] + 16);
    c.quadraticCurveTo(T[0] + 36, T[1] + 40, T[0] + 18, T[1] + 34);
  };
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pole(ctx); ctx.lineWidth = 9.5 + lw * 2; ctx.strokeStyle = PAL.line; ctx.stroke();
  ctx.beginPath(); pole(ctx); ctx.lineWidth = 9.5; ctx.strokeStyle = PAL.wood; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(B[0] + 2.8, B[1] + 2.4); ctx.lineTo(T[0] + 2.8, T[1] + 2.4);
  ctx.lineWidth = 2.8; ctx.strokeStyle = PAL.woodDark; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(B[0] - 4, B[1] + 3); ctx.lineTo(B[0] + 5, B[1] - 5);
  ctx.lineWidth = 9.5; ctx.strokeStyle = PAL.woodDark; ctx.stroke();
  ctx.restore();

  // 从弯钩垂下的灯笼
  const hook = [T[0] + 22, T[1] + 39];
  line(g, [hook, [hook[0] - 3, hook[1] + 9]], PAL.line, lw2);
  const glow = drawLantern(g, hook[0] - 5, hook[1] + 29, 34, 42);
  return { glow };
}

function drawBlob(g) {
  const { lw, lw2 } = g;
  const b = g.ground;
  const y = (v) => v + (b - 149) - 4;
  // feet
  shape(g, (c) => ellipse(c, 58, y(146), 15, 7), PAL.ink, lw);
  shape(g, (c) => ellipse(c, 102, y(146), 15, 7), PAL.ink, lw);
  // drips on top
  const drip = (x, w, h) => shape(g, (c) => {
    c.moveTo(x - w / 2, y(72)); c.lineTo(x - w / 2, y(62 - h + w / 2));
    c.arc(x, y(62 - h + w / 2), w / 2, Math.PI, 0); c.lineTo(x + w / 2, y(72)); c.closePath();
  }, PAL.ink, lw);
  drip(54, 16, 12); drip(80, 19, 27); drip(106, 15, 10);
  shape(g, (c) => dropPath(c, 80, y(25), 5.5), PAL.ink, lw2);
  // body
  const body = (c) => {
    c.moveTo(24, y(126));
    c.bezierCurveTo(20, y(84), 46, y(56), 80, y(56));
    c.bezierCurveTo(114, y(56), 140, y(84), 136, y(126));
    c.bezierCurveTo(136, y(146), 116, y(151), 80, y(151));
    c.bezierCurveTo(44, y(151), 24, y(146), 24, y(126));
    c.closePath();
  };
  shape(g, body, PAL.ink, lw);
  clip(g, body, () => {
    flat(g, (c) => ellipse(c, 56, y(84), 23, 13, -0.55), PAL.inkMid);
    flat(g, (c) => ellipse(c, 42, y(104), 5, 5), PAL.inkHi);
  });
  strokePath(g, body, PAL.line, lw);
  // eyes
  for (const e of [[58, 106], [102, 106]]) {
    shape(g, (c) => ellipse(c, e[0], y(e[1]), 15, 16), PAL.eye, lw);
    flat(g, (c) => ellipse(c, e[0] + 4, y(e[1] + 3), 7, 7.5), PAL.ink);
    flat(g, (c) => ellipse(c, e[0] + 6, y(e[1] + 0), 2.2, 2.2), PAL.eye);
  }
  // angry brows
  line(g, [[38, y(84)], [70, y(95)]], PAL.ink, 7);
  line(g, [[122, y(84)], [90, y(95)]], PAL.ink, 7);
  line(g, [[38, y(84)], [70, y(95)]], PAL.inkHi, 2);
  line(g, [[122, y(84)], [90, y(95)]], PAL.inkHi, 2);
  // mouth
  line(g, [[70, y(130)], [75, y(134)], [80, y(130)], [85, y(134)], [90, y(130)]], PAL.inkHi, lw2);
}

function drawFox(g) {
  const { lw, lw2 } = g;
  const b = g.ground;
  const O = PAL.orange, OD = PAL.orangeDeep;
  const tail = [[126, 122], [88, 62], [34, 44], [12, 66], [48, 122], [124, 164]];
  shape(g, (c) => poly(c, tail), O, lw);
  clip(g, (c) => poly(c, tail), () => {
    flat(g, (c) => poly(c, [[124, 164], [48, 122], [12, 66], [70, 108], [130, 140]]), OD);
    flat(g, (c) => poly(c, [[12, 66], [34, 44], [62, 50], [40, 78]]), PAL.paper);
  });
  strokePath(g, (c) => poly(c, tail), PAL.line, lw);
  line(g, [[12, 66], [70, 108], [130, 140]], PAL.line, lw2);
  line(g, [[62, 50], [40, 78]], PAL.line, lw2);
  // far legs
  shape(g, (c) => poly(c, [[138, 156], [154, 160], [150, b - 8], [160, b], [140, b]]), PAL.woodDarker, lw);
  shape(g, (c) => poly(c, [[180, 150], [194, 150], [191, b - 8], [201, b], [182, b]]), PAL.woodDarker, lw);
  // body
  const body = [[108, 124], [150, 104], [196, 96], [216, 128], [206, 162], [150, 172], [112, 162]];
  shape(g, (c) => poly(c, body), O, lw);
  clip(g, (c) => poly(c, body), () => flat(g, (c) => poly(c, [[100, 148], [150, 138], [220, 126], [210, 180], [100, 180]]), OD));
  strokePath(g, (c) => poly(c, body), PAL.line, lw);
  line(g, [[108, 148], [150, 138], [216, 128]], PAL.line, lw2);
  // near legs
  shape(g, (c) => poly(c, [[116, 150], [138, 156], [131, b - 8], [141, b], [118, b]]), PAL.woodDark, lw);
  shape(g, (c) => poly(c, [[196, 146], [212, 146], [209, b - 8], [219, b], [198, b]]), PAL.woodDark, lw);
  // neck + chest
  const neck = [[186, 80], [216, 86], [234, 114], [218, 160], [196, 150]];
  shape(g, (c) => poly(c, neck), O, lw);
  clip(g, (c) => poly(c, neck), () => flat(g, (c) => poly(c, [[216, 86], [234, 114], [218, 160], [206, 124]]), PAL.paper));
  strokePath(g, (c) => poly(c, neck), PAL.line, lw);
  line(g, [[216, 86], [206, 124], [218, 160]], PAL.line, lw2);
  // ears + head
  shape(g, (c) => poly(c, [[192, 64], [194, 28], [212, 56]]), OD, lw);
  const head = [[198, 60], [214, 24], [230, 56], [248, 62], [276, 94], [246, 108], [214, 108], [198, 92]];
  shape(g, (c) => poly(c, head), O, lw);
  clip(g, (c) => poly(c, head), () => {
    flat(g, (c) => poly(c, [[226, 98], [248, 84], [280, 94], [246, 112], [210, 112]]), PAL.paper);
    flat(g, (c) => poly(c, [[214, 36], [224, 58], [208, 58]]), OD);
  });
  strokePath(g, (c) => poly(c, head), PAL.line, lw);
  line(g, [[230, 56], [214, 108]], PAL.line, lw2);
  line(g, [[226, 98], [248, 84], [276, 94]], PAL.line, lw2);
  flat(g, (c) => ellipse(c, 273, 93, 4.6, 4.2), PAL.line);
  shape(g, (c) => poly(c, [[230, 70], [252, 78], [250, 83], [232, 77]]), PAL.line, 0, { shadow: false });
}

function drawMoth(g, spread) {
  const { ctx, W, lw, lw2, lw3 } = g;
  const cx = W / 2, cy = 106;
  const mix = (a, b) => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * spread, p[1] + (b[i][1] - p[1]) * spread]);
  const UP = mix([[4, -24], [-44, -76], [-94, -64], [-100, -16], [-62, 12], [-4, 2]], [[4, -24], [-26, -92], [-52, -98], [-62, -64], [-48, -12], [-4, 2]]);
  const LO = mix([[-2, 0], [-56, 14], [-78, 50], [-54, 76], [-16, 52], [2, 16]], [[-2, 0], [-40, -6], [-52, 18], [-40, 44], [-16, 36], [2, 16]]);
  const spotU = mix([[-46, -34]], [[-32, -56]])[0];
  const spotL = mix([[-46, 36]], [[-32, 20]])[0];
  const bandU = mix([[-80, -40]], [[-54, -72]])[0];
  mirror(g, (q) => {
    const lo = (c) => smoothClosed(c, LO.map((p) => [cx + p[0], cy + p[1]]));
    shape(q, lo, PAL.inkMid, lw);
    clip(q, lo, () => {
      flat(q, (c) => ellipse(c, cx + spotL[0] - 6, cy + spotL[1] + 6, 30, 26), PAL.ink);
      flat(q, (c) => ellipse(c, cx + spotL[0], cy + spotL[1], 9.5, 9.5), PAL.eye);
      flat(q, (c) => ellipse(c, cx + spotL[0], cy + spotL[1], 4, 4), PAL.ink);
    });
    const up = (c) => smoothClosed(c, UP.map((p) => [cx + p[0], cy + p[1]]));
    shape(q, up, PAL.ink, lw);
    clip(q, up, () => {
      flat(q, (c) => ellipse(c, cx + bandU[0], cy + bandU[1], 30, 42, 0.35), PAL.inkMid);
      flat(q, (c) => ellipse(c, cx + spotU[0], cy + spotU[1], 16, 16), PAL.eye);
      flat(q, (c) => ellipse(c, cx + spotU[0], cy + spotU[1], 10, 10), PAL.inkMid);
      flat(q, (c) => ellipse(c, cx + spotU[0], cy + spotU[1], 4.6, 4.6), PAL.eye);
      for (const d of [[-86, -22], [-76, 2], [-58, -64]]) flat(q, (c) => ellipse(c, cx + d[0] * (0.6 + 0.4 * spread), cy + d[1] * (0.6 + 0.4 * spread), 3.2, 3.2), PAL.eye);
    });
  });
  // antennae
  for (const s of [-1, 1]) {
    line(g, [[cx + s * 4, cy - 46], [cx + s * 14, cy - 64], [cx + s * 28, cy - 76]], PAL.ink, lw2);
    for (let i = 0; i < 3; i++) line(g, [[cx + s * (8 + i * 6), cy - 55 - i * 7], [cx + s * (15 + i * 6), cy - 52 - i * 8]], PAL.ink, lw3);
  }
  // body
  shape(g, (c) => ellipse(c, cx, cy + 10, 10, 36), PAL.ink, lw);
  clip(g, (c) => ellipse(c, cx, cy + 10, 10, 36), () => {
    for (const yy of [4, 16, 28]) line(g, [[cx - 12, cy + yy], [cx + 12, cy + yy]], PAL.inkMid, 4);
  });
  strokePath(g, (c) => ellipse(c, cx, cy + 10, 10, 36), PAL.line, lw);
  shape(g, (c) => ellipse(c, cx, cy - 22, 14, 13), PAL.inkMid, lw);
  shape(g, (c) => ellipse(c, cx, cy - 40, 10, 9), PAL.ink, lw);
  flat(g, (c) => ellipse(c, cx - 5, cy - 41, 3, 3), PAL.eye);
  flat(g, (c) => ellipse(c, cx + 5, cy - 41, 3, 3), PAL.eye);
}

function drawBoss(g) {
  const { lw, lw2 } = g;
  // ground puddle
  shape(g, (c) => {
    c.moveTo(70, 600); c.bezierCurveTo(90, 574, 220, 568, 320, 568); c.bezierCurveTo(420, 568, 550, 574, 570, 600);
    c.bezierCurveTo(540, 622, 100, 622, 70, 600); c.closePath();
  }, PAL.inkMid, lw);
  // body
  const body = (c) => {
    c.moveTo(320, 128);
    c.bezierCurveTo(410, 128, 470, 176, 492, 250);
    c.bezierCurveTo(536, 330, 580, 420, 572, 520);
    c.bezierCurveTo(566, 592, 500, 614, 320, 614);
    c.bezierCurveTo(140, 614, 74, 592, 68, 520);
    c.bezierCurveTo(60, 420, 104, 330, 148, 250);
    c.bezierCurveTo(170, 176, 230, 128, 320, 128);
    c.closePath();
  };
  shape(g, body, PAL.ink, lw);
  clip(g, body, () => {
    flat(g, (c) => poly(c, [[140, 250], [250, 168], [292, 262], [200, 334]]), PAL.inkMid);
    flat(g, (c) => poly(c, [[430, 176], [504, 262], [470, 362], [398, 290]]), PAL.inkMid);
    flat(g, (c) => poly(c, [[246, 522], [392, 500], [474, 580], [330, 618], [218, 592]]), PAL.inkMid);
    flat(g, (c) => poly(c, [[188, 212], [240, 180], [250, 216], [206, 248]]), PAL.inkHi);
    flat(g, (c) => poly(c, [[468, 418], [522, 398], [518, 452]]), PAL.inkHi);
    flat(g, (c) => poly(c, [[118, 470], [150, 452], [146, 498]]), PAL.inkHi);
    line(g, [[140, 250], [250, 168], [292, 262], [200, 334], [140, 250]], PAL.line, lw2);
    line(g, [[430, 176], [504, 262], [470, 362], [398, 290], [430, 176]], PAL.line, lw2);
    line(g, [[246, 522], [392, 500], [474, 580]], PAL.line, lw2);
  });
  strokePath(g, body, PAL.line, lw);
  // stubby arms (in front of the body sides, lighter so they read as separate pieces)
  mirror(g, (q) => {
    const arm = (c) => {
      c.moveTo(150, 336);
      c.bezierCurveTo(96, 322, 42, 372, 32, 440);
      c.bezierCurveTo(26, 486, 38, 532, 60, 550);
      c.lineTo(54, 584); c.lineTo(78, 558); c.lineTo(90, 592); c.lineTo(106, 558); c.lineTo(126, 580); c.lineTo(136, 542);
      c.bezierCurveTo(160, 522, 172, 470, 172, 424);
      c.quadraticCurveTo(170, 350, 150, 336);
      c.closePath();
    };
    shape(q, arm, PAL.inkMid, lw);
    clip(q, arm, () => {
      flat(q, (c) => ellipse(c, 70, 500, 46, 60, -0.2), PAL.ink);
      flat(q, (c) => poly(c, [[64, 386], [100, 360], [110, 404], [78, 426]]), PAL.inkHi);
    });
    strokePath(q, arm, PAL.line, lw);
  });
  // crown of drips
  const crown = (c) => {
    c.moveTo(186, 192);
    c.lineTo(196, 92); c.quadraticCurveTo(205, 66, 214, 92);
    c.lineTo(232, 150);
    c.lineTo(250, 58); c.quadraticCurveTo(261, 26, 272, 58);
    c.lineTo(292, 140);
    c.lineTo(306, 44); c.quadraticCurveTo(320, 8, 334, 44);
    c.lineTo(348, 140);
    c.lineTo(368, 58); c.quadraticCurveTo(379, 26, 390, 58);
    c.lineTo(408, 150);
    c.lineTo(426, 92); c.quadraticCurveTo(435, 66, 444, 92);
    c.lineTo(454, 192);
    c.quadraticCurveTo(320, 218, 186, 192);
    c.closePath();
  };
  shape(g, crown, PAL.inkMid, lw);
  clip(g, crown, () => {
    flat(g, (c) => c.rect(170, 168, 300, 60), PAL.ink);
    for (const x of [214, 267, 320, 373, 426]) flat(g, (c) => ellipse(c, x, 186, 7, 7), PAL.inkHi);
    flat(g, (c) => poly(c, [[306, 44], [320, 8], [334, 44], [320, 120]]), PAL.inkHi);
  });
  strokePath(g, crown, PAL.line, lw);
  for (const d of [[205, 40, 7], [261, 10, 0], [379, 12, 0], [436, 40, 6]]) {
    if (d[2]) shape(g, (c) => dropPath(c, d[0], d[1] + 8, d[2]), PAL.inkMid, lw2);
  }
  // eyes
  mirror(g, (q) => {
    const eye = (c) => ellipse(c, 246, 322, 50, 56);
    shape(q, eye, PAL.eye, lw);
    clip(q, eye, () => {
      flat(q, (c) => ellipse(c, 246, 372, 60, 44), PAL.straw);
      flat(q, (c) => ellipse(c, 258, 330, 15, 26), PAL.ink);
      flat(q, (c) => ellipse(c, 252, 320, 5, 5), PAL.eye);
    });
    strokePath(q, eye, PAL.line, lw);
    shape(q, (c) => poly(c, [[186, 262], [304, 306], [298, 326], [190, 292]]), PAL.ink, lw2);
  });
  // jagged mouth
  const top = [];
  for (let i = 0; i <= 10; i++) top.push([200 + i * 24, i % 2 ? 434 : 408]);
  const mouth = (c) => {
    c.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i++) c.lineTo(top[i][0], top[i][1]);
    c.bezierCurveTo(432, 486, 208, 486, 200, 408);
    c.closePath();
  };
  shape(g, mouth, PAL.inkDark, lw);
  clip(g, mouth, () => {
    for (let i = 1; i < 10; i += 2) flat(g, (c) => poly(c, [[top[i][0] - 11, 426], [top[i][0] + 11, 426], [top[i][0], 452]]), PAL.eye);
    for (const x of [248, 296, 344, 392]) flat(g, (c) => poly(c, [[x - 10, 474], [x + 10, 474], [x, 448]]), PAL.eye);
  });
  strokePath(g, mouth, PAL.line, lw);
  // splatter dots around the base
  for (const d of [[44, 596, 12], [28, 560, 6], [598, 594, 13], [612, 556, 7], [548, 622, 6], [92, 624, 6]]) {
    shape(g, (c) => ellipse(c, d[0], d[1], d[2], d[2] * 0.9), PAL.ink, lw2, { shadow: false });
  }
}

function drawInkdrop(g) {
  const lw = g.lw * 0.8;
  shape(g, (c) => dropPath(c, 32, 39, 13), PAL.ink, lw);
  clip(g, (c) => dropPath(c, 32, 39, 13), () => flat(g, (c) => ellipse(c, 25, 39, 4, 7, 0.3), PAL.inkHi));
  strokePath(g, (c) => dropPath(c, 32, 39, 13), PAL.line, lw);
}

function drawStar(g) {
  const cx = 48, cy = 50, R = 38, r = 17, lw = g.lw * 0.85;
  const p = starPts(cx, cy, R, r);
  shape(g, (c) => poly(c, p), PAL.straw, lw);
  for (let i = 0; i < 10; i += 2) {
    flat(g, (c) => poly(c, [[cx, cy], p[(i + 9) % 10], p[i]]), PAL.strawLight);
    flat(g, (c) => poly(c, [[cx, cy], p[i], p[(i + 1) % 10]]), PAL.mustard);
  }
  strokePath(g, (c) => poly(c, p), PAL.line, lw);
  for (let i = 0; i < 10; i += 2) line(g, [[cx, cy], p[i]], PAL.line, g.lw3);
}

function drawHeart(g) {
  const { lw } = g;
  const heart = (c) => {
    c.moveTo(48, 84);
    c.bezierCurveTo(8, 56, 10, 20, 32, 16);
    c.bezierCurveTo(42, 14, 46, 22, 48, 30);
    c.bezierCurveTo(50, 22, 54, 14, 64, 16);
    c.bezierCurveTo(86, 20, 88, 56, 48, 84);
    c.closePath();
  };
  shape(g, heart, PAL.red, lw);
  clip(g, heart, () => {
    flat(g, (c) => poly(c, [[48, 30], [62, 8], [96, 30], [62, 92]]), PAL.crimson);
    flat(g, (c) => ellipse(c, 30, 34, 9, 6, -0.6), PAL.redLight);
    flat(g, (c) => ellipse(c, 26, 47, 3.5, 2.5, -0.6), PAL.redLight);
  });
  strokePath(g, heart, PAL.line, lw);
  line(g, [[48, 30], [48, 84]], PAL.crimsonDark, g.lw3);
}

def('traveller_idle', 2.0, 2.25, 128, (g) => drawTraveller(g, 'idle'));
def('traveller_walk1', 2.0, 2.25, 128, (g) => drawTraveller(g, 'walk1'));
def('traveller_walk2', 2.0, 2.25, 128, (g) => drawTraveller(g, 'walk2'));
def('arm', 2.0, 2.0, 128, drawArm, { px: 86, py: 128 });
def('staff', 2.0, 2.0, 128, drawStaff, { px: 100, py: 150 });
def('blob', 1.25, 1.25, 128, drawBlob);
def('fox', 2.25, 1.75, 128, drawFox);
def('moth_1', 1.75, 1.5, 128, (g) => drawMoth(g, 0)); // wings spread
def('moth_2', 1.75, 1.5, 128, (g) => drawMoth(g, 1)); // wings folded up
def('boss', 5.0, 5.0, 128, drawBoss);
def('inkdrop', 0.5, 0.5, 128, drawInkdrop);
def('star', 0.75, 0.75, 128, drawStar);
def('heart', 0.75, 0.75, 128, drawHeart);

// ═════════════════════════ lanterns ═════════════════════════
def('lamp_post', 2.0, 3.5, 96, (g) => {
  const { lw, lw2 } = g;
  const b = g.ground, px = 62;
  const post = (c) => {
    c.moveTo(px - 16, b); c.quadraticCurveTo(px - 10, b - 22, px - 9, 44);
    c.lineTo(px + 9, 44); c.quadraticCurveTo(px + 10, b - 22, px + 16, b); c.closePath();
  };
  const arm = (c) => rrect(c, px - 18, 50, 132, 16, 5);
  const brace = (c) => poly(c, [[px + 6, 122], [px + 18, 122], [px + 80, 68], [px + 68, 63]]);
  union(g, [post, arm, brace], PAL.wood, lw);
  clip(g, post, () => flat(g, (c) => c.rect(px + 1, 40, 30, 300), PAL.woodDark));
  clip(g, arm, () => flat(g, (c) => c.rect(px - 20, 60, 140, 10), PAL.woodDark));
  shape(g, (c) => rrect(c, px - 14, 33, 28, 15, 4), PAL.woodDark, lw);
  for (const yy of [150, 200, 250]) line(g, [[px - 5, yy], [px - 4, yy + 16]], PAL.line, lw2);
  line(g, [[150, 66], [150, 92]], PAL.line, lw2);
  const glow = drawLantern(g, 150, 150, 44, 58);
  return { glow };
});

def('lantern', 1.5, 2.5, 96, (g) => {
  const { ctx, lw, lw2 } = g;
  const b = g.ground, px = 46;
  const stake = (c) => {
    c.moveTo(px - 14, b); c.quadraticCurveTo(px - 9, b - 20, px - 8, 52);
    c.lineTo(px + 8, 52); c.quadraticCurveTo(px + 9, b - 20, px + 14, b); c.closePath();
  };
  const arm = (c) => {
    c.moveTo(px - 12, 60); c.lineTo(104, 60); c.quadraticCurveTo(120, 60, 118, 78);
    c.lineTo(108, 78); c.quadraticCurveTo(108, 70, 100, 70); c.lineTo(px - 12, 70); c.closePath();
  };
  union(g, [stake, arm], PAL.wood, lw);
  clip(g, stake, () => flat(g, (c) => c.rect(px + 1, 40, 30, 220), PAL.woodDark));
  for (const yy of [120, 170]) line(g, [[px - 4, yy], [px - 3, yy + 14]], PAL.line, lw2);
  // paper lantern
  const cx = 96, cy = 136, rx = 29, ry = 34;
  line(g, [[113, 78], [96, 92]], PAL.line, lw2);
  const frame = PAL.woodDarker;
  shape(g, (c) => rrect(c, cx - 13, cy - ry - 9, 26, 13, 3), frame, lw2);
  shape(g, (c) => rrect(c, cx - 13, cy + ry - 4, 26, 13, 3), frame, lw2);
  const globe = (c) => ellipse(c, cx, cy, rx, ry);
  shape(g, globe, PAL.lantern, lw, { stroke: frame });
  clip(g, globe, () => {
    flat(g, (c) => ellipse(c, cx, cy, rx * 0.5, ry * 0.62), PAL.lanternLight);
    for (const k of [-0.5, 0, 0.5]) {
      ctx.save(); ctx.beginPath();
      ctx.moveTo(cx - rx, cy + k * ry * 1.2); ctx.quadraticCurveTo(cx, cy + k * ry * 1.2 + 9, cx + rx, cy + k * ry * 1.2);
      ctx.lineWidth = lw2; ctx.strokeStyle = PAL.orangeDeep; ctx.stroke(); ctx.restore();
    }
  });
  strokePath(g, globe, frame, lw);
  line(g, [[cx, cy + ry + 8], [cx, cy + ry + 20]], PAL.line, lw2);
  shape(g, (c) => poly(c, [[cx - 5, cy + ry + 18], [cx + 5, cy + ry + 18], [cx + 3, cy + ry + 34], [cx - 3, cy + ry + 34]]), PAL.red, lw2);
  return { glow: { x: cx, y: cy, r: 28 } };
});

// ═════════════════════════ decor ═════════════════════════
const TREE_TONES = {
  a: { // orange
    front: { base: PAL.orange, base2: PAL.orangeMid, shade: PAL.orangeDeep, markA: PAL.red, markB: PAL.straw, edge: PAL.crimson },
    back: { base: PAL.orangeDeep, base2: PAL.red, shade: PAL.crimson, markA: PAL.crimsonDark, markB: PAL.orangeLight, edge: PAL.crimsonDark },
  },
  b: { // red / crimson
    front: { base: PAL.red, base2: PAL.redLight, shade: PAL.crimson, markA: PAL.crimsonDark, markB: PAL.orange, edge: PAL.crimsonDark },
    back: { base: PAL.crimson, base2: PAL.crimsonDark, shade: PAL.crimsonDark, markA: PAL.woodDarker, markB: PAL.red, edge: PAL.woodDarker },
  },
  c: { // mustard + olive
    front: [
      { base: PAL.mustard, base2: PAL.mustardDark, shade: PAL.mustardDark, markA: PAL.orange, markB: PAL.strawLight, edge: PAL.wood },
      { base: PAL.olive, base2: PAL.moss, shade: PAL.oliveDark, markA: PAL.mossDark, markB: PAL.straw, edge: PAL.mossDark },
    ],
    back: [
      { base: PAL.mustardDark, base2: PAL.mustardDarker, shade: PAL.mustardDarker, markA: PAL.wood, markB: PAL.straw, edge: PAL.woodDark },
      { base: PAL.oliveDark, base2: PAL.moss, shade: PAL.mossDark, markA: PAL.greenDarker, markB: PAL.oliveLight, edge: PAL.greenDarker },
    ],
  },
};

function mkClump(rnd, x, y, r) {
  const n = 9, pts = [], rot = rnd() * TAU;
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU, k = 1 + (rnd() - 0.5) * 0.3;
    pts.push([Math.cos(a) * k, Math.sin(a) * k]);
  }
  return { x, y, r, pts };
}
function clumpPath(ctx, c, grow = 0) {
  const r = c.r + grow;
  smoothClosed(ctx, c.pts.map((p) => [c.x + p[0] * r, c.y + p[1] * r]));
}
function leafMarks(g, c, r, tone, n, size) {
  const { ctx, rnd } = g;
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * 0.8;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    const ang = rnd() * TAU, len = size * (0.8 + rnd() * 0.45);
    ctx.fillStyle = i % 2 ? tone.markA : tone.markB;
    ctx.beginPath();
    if (rnd() < 0.5) sprig(ctx, x, y, len, ang); else leafPath(ctx, x, y, len * 1.15, ang);
    ctx.fill();
  }
}
function drawClump(g, c, grow, tone) {
  const r = c.r + grow;
  const path = (cc) => clumpPath(cc, c, grow);
  shape(g, path, tone.base, 0, { shadow: true, k: 0.8 });
  clip(g, path, () => {
    // one flat darker crescent for form, then the printed leaf marks
    flat(g, (cc) => ellipse(cc, c.x + r * 0.8, c.y + r * 0.82, r * 0.9, r * 0.85), tone.shade);
    leafMarks(g, c, r, tone, Math.round(5 + r / 8), r * 0.3);
  });
  strokePath(g, path, tone.edge, g.lw2);
}
/** Cluster of round leaf clumps as one paper silhouette (outline around the union only). */
function drawCanopy(g, clumps, grow, toneOf) {
  const { ctx } = g;
  const sil = (s) => {
    s.lineJoin = 'round'; s.strokeStyle = PAL.line; s.fillStyle = PAL.line; s.lineWidth = g.lw * 2;
    for (const c of clumps) { s.beginPath(); clumpPath(s, c, grow); s.fill(); s.stroke(); }
  };
  ctx.save(); sil(ctx); ctx.restore();
  ctx.save();
  ctx.beginPath();
  for (const c of clumps) clumpPath(ctx, c, grow);
  ctx.clip();
  for (let i = 0; i < clumps.length; i++) drawClump(g, clumps[i], grow, toneOf(i));
  ctx.restore();
}
function branchPath(b) {
  const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
  const dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
  const qx = mx + nx * b.bend, qy = my + ny * b.bend, wm = (b.w0 + b.w1) / 2;
  return (c) => {
    c.moveTo(b.x0 + nx * b.w0, b.y0 + ny * b.w0);
    c.quadraticCurveTo(qx + nx * wm, qy + ny * wm, b.x1 + nx * b.w1, b.y1 + ny * b.w1);
    c.lineTo(b.x1 - nx * b.w1, b.y1 - ny * b.w1);
    c.quadraticCurveTo(qx - nx * wm, qy - ny * wm, b.x0 - nx * b.w0, b.y0 - ny * b.w0);
    c.closePath();
  };
}
function tonePicker(tones) {
  const pick = Array.isArray(tones) ? (i) => tones[(i * 5 + (i >> 1)) % tones.length] : () => tones;
  return (i) => {
    const t = pick(i);
    return i % 2 ? t : { ...t, base: t.base2 || t.base };
  };
}

function roundTreeLayout(rnd, W, H) {
  const cx = W / 2, cy = H * 0.385, rx = W * 0.345, ry = H * 0.275;
  const a0 = rnd() * TAU, clumps = [];
  for (let i = 0; i < 11; i++) {
    const a = a0 + (i / 11) * TAU + (rnd() - 0.5) * 0.22, d = 0.6 + rnd() * 0.07;
    clumps.push(mkClump(rnd, cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, W * (0.125 + rnd() * 0.03)));
  }
  for (let i = 0; i < 6; i++) {
    const a = a0 + 0.4 + (i / 6) * TAU + (rnd() - 0.5) * 0.3, d = 0.26 + rnd() * 0.08;
    clumps.push(mkClump(rnd, cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, W * (0.135 + rnd() * 0.03)));
  }
  clumps.push(mkClump(rnd, cx + (rnd() - 0.5) * 10, cy - 6, W * 0.165));
  return { cx, cy, clumps };
}
function drawRoundTree(g, base, isBack) {
  const { W, H, lw, lw2, rnd } = g;
  const L = roundTreeLayout(makeRng(base, g.seed), W, H);
  const tones = TREE_TONES[base[base.length - 1]][isBack ? 'back' : 'front'];
  const toneOf = tonePicker(tones);
  drawCanopy(g, L.clumps, isBack ? 8 : 0, toneOf);
  if (isBack) return;
  const { cx, cy } = L, b = g.ground;
  const trunk = (c) => {
    c.moveTo(cx - 30, b); c.quadraticCurveTo(cx - 16, b - 26, cx - 13, cy + 20);
    c.lineTo(cx + 13, cy + 20); c.quadraticCurveTo(cx + 16, b - 26, cx + 30, b); c.closePath();
  };
  const br = [
    { x0: cx - 4, y0: cy + 40, x1: cx - 74, y1: cy - 36, w0: 9, w1: 3, bend: -14 },
    { x0: cx + 2, y0: cy + 36, x1: cx + 8, y1: cy - 96, w0: 10, w1: 3, bend: 10 },
    { x0: cx + 5, y0: cy + 40, x1: cx + 80, y1: cy - 26, w0: 9, w1: 3, bend: 14 },
    { x0: cx - 30, y0: cy + 4, x1: cx - 52, y1: cy - 78, w0: 5, w1: 2, bend: -8 },
    { x0: cx + 40, y0: cy + 6, x1: cx + 60, y1: cy - 74, w0: 5, w1: 2, bend: 8 },
  ].map(branchPath);
  union(g, [trunk, ...br], PAL.wood, lw);
  clip(g, trunk, () => {
    flat(g, (c) => c.rect(cx + 2, cy, 40, H), PAL.woodDark);
    for (let i = 0; i < 6; i++) {
      const x = cx - 9 + rnd() * 14, y = cy + 70 + rnd() * (b - cy - 100);
      line(g, [[x, y], [x + (rnd() - 0.5) * 3, y + 10 + rnd() * 8]], PAL.line, lw2 * 0.8);
    }
  });
}

function tallTreeLayout(rnd, W) {
  const cx = W / 2, clumps = [];
  const prof = (t) => Math.pow(Math.sin(Math.PI * (0.1 + 0.8 * t)), 0.75) * W * 0.3;
  for (let i = 0; i < 8; i++) {
    const t = i / 7, y = 62 + t * 372, hw = prof(t), r = 24 + hw * 0.48;
    clumps.push(mkClump(rnd, cx - hw * 0.52 + (rnd() - 0.5) * 10, y + (rnd() - 0.5) * 10, r));
    clumps.push(mkClump(rnd, cx + hw * 0.52 + (rnd() - 0.5) * 10, y + (rnd() - 0.5) * 10, r));
  }
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6, y = 80 + t * 340, hw = prof(t);
    clumps.push(mkClump(rnd, cx + (rnd() - 0.5) * 16, y, 26 + hw * 0.42));
  }
  return { cx, clumps };
}
function drawTallTree(g, base, isBack) {
  const { W, H, lw, lw2, rnd } = g;
  const L = tallTreeLayout(makeRng(base, g.seed), W);
  const tones = TREE_TONES[base[base.length - 1]][isBack ? 'back' : 'front'];
  const toneOf = tonePicker(tones);
  drawCanopy(g, L.clumps, isBack ? 7 : 0, toneOf);
  if (isBack) return;
  const cx = W / 2, b = g.ground;
  const trunk = (c) => {
    c.moveTo(cx - 21, b); c.quadraticCurveTo(cx - 11, b - 22, cx - 9, 392);
    c.lineTo(cx + 9, 392); c.quadraticCurveTo(cx + 11, b - 22, cx + 21, b); c.closePath();
  };
  const br = [
    { x0: cx - 3, y0: 410, x1: cx - 44, y1: 300, w0: 7, w1: 2.5, bend: -10 },
    { x0: cx + 3, y0: 410, x1: cx + 46, y1: 290, w0: 7, w1: 2.5, bend: 10 },
    { x0: cx, y0: 400, x1: cx + 2, y1: 150, w0: 8, w1: 2.5, bend: 8 },
    { x0: cx - 20, y0: 330, x1: cx - 30, y1: 210, w0: 4, w1: 2, bend: -6 },
    { x0: cx + 22, y0: 320, x1: cx + 34, y1: 200, w0: 4, w1: 2, bend: 6 },
  ].map(branchPath);
  union(g, [trunk, ...br], PAL.wood, lw);
  clip(g, trunk, () => {
    flat(g, (c) => c.rect(cx + 2, 380, 30, H), PAL.woodDark);
    for (let i = 0; i < 4; i++) {
      const x = cx - 6 + rnd() * 9, y = 450 + rnd() * 70;
      line(g, [[x, y], [x, y + 12]], PAL.line, lw2 * 0.8);
    }
  });
}

function drawPine(g, T) {
  const { ctx, W, lw, lw2, rnd } = g;
  const cx = W / 2, b = g.ground;
  const trunk = (c) => {
    c.moveTo(cx - 22, b); c.quadraticCurveTo(cx - 14, b - 24, cx - 14, b - 130);
    c.lineTo(cx + 14, b - 130); c.quadraticCurveTo(cx + 14, b - 24, cx + 22, b); c.closePath();
  };
  shape(g, trunk, PAL.wood, lw);
  clip(g, trunk, () => flat(g, (c) => c.rect(cx + 2, b - 140, 30, 150), PAL.woodDark));
  strokePath(g, trunk, PAL.line, lw);
  const yb = [b - 46, b - 122, b - 198, b - 274, b - 350];
  const w = [300, 250, 200, 150, 100];
  const h = [134, 128, 124, 128, 150];
  for (let i = 0; i < 5; i++) {
    const y1 = yb[i], y0 = y1 - h[i], hw = w[i] / 2, ox = (i % 2 ? 1 : -1) * 6;
    const n = Math.max(3, Math.round(w[i] / 46));
    const path = (c) => {
      c.moveTo(cx + ox, y0);
      c.quadraticCurveTo(cx + ox + hw * 0.36, y1 - h[i] * 0.5, cx + hw, y1 - 12);
      scallops(c, cx + hw, y1 - 12, cx - hw, y1 - 12, n, 18, true);
      c.quadraticCurveTo(cx + ox - hw * 0.36, y1 - h[i] * 0.5, cx + ox, y0);
      c.closePath();
    };
    const fringe = (c) => {
      c.moveTo(cx + hw, y1 - 12);
      scallops(c, cx + hw, y1 - 12, cx - hw, y1 - 12, n, 18, true);
      c.lineTo(cx - hw + 8, y1 - 27);
      scallops(c, cx - hw + 8, y1 - 27, cx + hw - 8, y1 - 27, n, 18, false);
      c.closePath();
    };
    shape(g, path, T.base, lw);
    clip(g, path, () => {
      flat(g, (c) => poly(c, [[cx + ox, y0], [cx + hw + 6, y1 + 10], [cx + hw * 0.3, y1 + 10]]), T.dark);
      flat(g, fringe, T.light);
      for (let k = 0; k < 7; k++) {
        const x = cx - hw * 0.7 + rnd() * hw * 1.2, y = y0 + h[i] * 0.3 + rnd() * h[i] * 0.5;
        line(g, [[x, y], [x + 5, y + 11]], T.dark, lw2);
      }
    });
    strokePath(g, path, PAL.line, lw);
  }
}

function flower(g, x, y, r, petal, centre, n = 5, rot = 0) {
  const paths = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU, px = x + Math.cos(a) * r * 0.6, py = y + Math.sin(a) * r * 0.6;
    paths.push((c) => ellipse(c, px, py, r * 0.46, r * 0.46));
  }
  union(g, paths, petal, g.lw3, false);
  shape(g, (c) => ellipse(c, x, y, r * 0.34, r * 0.34), centre, g.lw3, { shadow: false });
}
function daisy(g, x, y, r, petal, centre) {
  const paths = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2, px = x + Math.cos(a) * r * 0.62, py = y + Math.sin(a) * r * 0.62;
    paths.push((c) => ellipse(c, px, py, r * 0.46, r * 0.24, a));
  }
  union(g, paths, petal, g.lw3, false);
  shape(g, (c) => ellipse(c, x, y, r * 0.32, r * 0.32), centre, g.lw3, { shadow: false });
}
function blade(g, x, base, h, lean, w, color, lw) {
  const tx = x + lean, ty = base - h, mx = x + lean * 0.3, my = base - h * 0.55;
  shape(g, (c) => {
    c.moveTo(x - w / 2, base);
    c.quadraticCurveTo(mx - w * 0.45, my, tx, ty);
    c.quadraticCurveTo(mx + w * 0.55, my, x + w / 2, base);
    c.closePath();
  }, color, lw);
}
function decoFlowers(g, m, rnd) {
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (0.15 + rnd() * 0.7) * Math.PI, d = 0.45 + rnd() * 0.45;
    flower(g, m.x + (Math.cos(a) * m.w) / 2 * d, m.b + Math.sin(a) * m.h * d, 8.5, PAL.red, PAL.straw, 5, rnd() * TAU);
  }
}
function decoBerries(g, m, rnd) {
  for (let i = 0; i < 4; i++) {
    const a = Math.PI + (0.15 + rnd() * 0.7) * Math.PI, d = 0.4 + rnd() * 0.45;
    const x = m.x + (Math.cos(a) * m.w) / 2 * d, y = m.b + Math.sin(a) * m.h * d;
    for (const [dx, dy] of [[0, 0], [9, 3], [4, 9]]) shape(g, (c) => ellipse(c, x + dx, y + dy, 5, 5), PAL.orange, g.lw3, { shadow: false });
  }
}
function decoLeaves(g, m, rnd) {
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (0.1 + rnd() * 0.8) * Math.PI, d = 0.35 + rnd() * 0.55;
    const x = m.x + (Math.cos(a) * m.w) / 2 * d, y = m.b + Math.sin(a) * m.h * d;
    g.ctx.save();
    g.ctx.fillStyle = i % 2 ? PAL.olive : PAL.strawLight;
    g.ctx.beginPath(); leafPath(g.ctx, x, y, 13, rnd() * TAU, 0.5); g.ctx.fill();
    g.ctx.restore();
  }
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (0.2 + rnd() * 0.6) * Math.PI, d = 0.5 + rnd() * 0.4;
    flat(g, (c) => ellipse(c, m.x + (Math.cos(a) * m.w) / 2 * d, m.b + Math.sin(a) * m.h * d, 3, 3), PAL.paper);
  }
}
function drawBush(g, T) {
  const { ctx, W, lw, rnd } = g;
  const b = g.ground, cx = W / 2;
  const ms = [
    { x: 92 + (rnd() - 0.5) * 10, w: 128, h: 92, t: T.side },
    { x: W - 92 + (rnd() - 0.5) * 10, w: 130, h: 100, t: T.side },
    { x: cx + 62 + (rnd() - 0.5) * 10, w: 150, h: 126, t: T.mid },
    { x: cx - 34 + (rnd() - 0.5) * 10, w: 172, h: 156, t: T.main },
  ];
  for (const m of ms) {
    m.b = b;
    const n = Math.max(4, Math.round(m.w / 30));
    const dome = (c) => domePath(c, m.x, b, m.w, m.h, n, 11);
    shape(g, dome, m.t.light, lw);
    clip(g, dome, () => {
      ctx.save(); ctx.translate(0, 13); flat(g, dome, m.t.base); ctx.restore();
      flat(g, (c) => ellipse(c, m.x + m.w * 0.1, b + 6, m.w * 0.52, m.h * 0.34), m.t.dark);
      T.deco(g, m, rnd);
    });
    strokePath(g, dome, PAL.line, lw);
  }
}
function drawGrass(g, cA, cB) {
  const { W, lw2, rnd } = g;
  const b = g.ground, n = 11;
  const bl = [];
  for (let i = 0; i < n; i++) {
    const x = 22 + (i * (W - 44)) / (n - 1) + (rnd() - 0.5) * 8;
    const h = 58 + rnd() * 46, lean = Math.max(14 - x, Math.min(W - 14 - x, (rnd() - 0.5) * 60));
    bl.push([x, h, lean, 15 + rnd() * 6]);
  }
  const order = bl.map((_, i) => i).sort((p, q) => Math.abs(q - (n - 1) / 2) - Math.abs(p - (n - 1) / 2));
  for (const i of order) blade(g, bl[i][0], b, bl[i][1], bl[i][2] * (bl[i][1] / 100), bl[i][3], i % 2 ? cA : cB, lw2);
}
function mushroom(g, x, capY, rx, ry, stemW, capCol, capDark) {
  const { lw, lw2, rnd } = g;
  const b = g.ground, capBottom = capY + ry * 0.3;
  const stem = (c) => {
    c.moveTo(x - stemW * 0.4, capBottom - 6);
    c.quadraticCurveTo(x - stemW * 0.5, b - 16, x - stemW * 0.66, b);
    c.lineTo(x + stemW * 0.66, b);
    c.quadraticCurveTo(x + stemW * 0.5, b - 16, x + stemW * 0.4, capBottom - 6);
    c.closePath();
  };
  shape(g, stem, PAL.paper, lw);
  clip(g, stem, () => flat(g, (c) => c.rect(x + stemW * 0.1, capBottom - 10, stemW, b - capBottom + 20), PAL.creamShade));
  strokePath(g, stem, PAL.line, lw);
  const cap = (c) => {
    c.moveTo(x - rx, capBottom);
    c.bezierCurveTo(x - rx * 1.04, capY - ry * 1.25, x + rx * 1.04, capY - ry * 1.25, x + rx, capBottom);
    c.quadraticCurveTo(x, capBottom + ry * 0.45, x - rx, capBottom);
    c.closePath();
  };
  shape(g, cap, capCol, lw);
  clip(g, cap, () => {
    flat(g, (c) => ellipse(c, x + rx * 0.55, capY + ry * 0.2, rx * 0.75, ry * 0.85), capDark);
    const n = Math.round(3 + rx / 12);
    for (let i = 0; i < n; i++) {
      const px = x + (rnd() - 0.5) * rx * 1.5, py = capY - ry * 0.75 + rnd() * ry * 0.9, pr = 3.5 + rnd() * (rx / 12);
      flat(g, (c) => ellipse(c, px, py, pr, pr * 0.85), PAL.paper);
    }
  });
  strokePath(g, cap, PAL.line, lw);
  line(g, [[x - rx * 0.8, capBottom + ry * 0.16], [x, capBottom + ry * 0.3], [x + rx * 0.8, capBottom + ry * 0.16]], PAL.line, lw2);
}
function drawRock(g, pts, light, dark, mid, marks, ticks) {
  const { lw, lw2 } = g;
  const b = g.ground;
  const P = (a) => a.map((p) => [p[0], b + p[1]]);
  const body = (c) => poly(c, P(pts));
  shape(g, body, PAL.rock, lw);
  clip(g, body, () => {
    flat(g, (c) => poly(c, P(mid)), PAL.rockMid);
    flat(g, (c) => poly(c, P(dark)), PAL.rockDark);
    flat(g, (c) => poly(c, P(light)), PAL.rockLight);
    for (const m of marks) line(g, P([m]), PAL.line, lw2);
    for (const t of ticks) line(g, P([[t[0], t[1]], [t[0] + t[2], t[1] - 2]]), PAL.rockDark, lw2);
  });
  strokePath(g, body, PAL.line, lw);
}
function pumpkin(g, x, y, rx, ry, col, dark) {
  const { ctx, lw, lw2 } = g;
  const body = (c) => ellipse(c, x, y, rx, ry);
  shape(g, body, col, lw);
  clip(g, body, () => {
    for (const k of [-0.5, 0, 0.5]) {
      ctx.save(); ctx.beginPath();
      ctx.moveTo(x + k * rx * 0.5, y - ry); ctx.quadraticCurveTo(x + k * rx * 1.7, y, x + k * rx * 0.5, y + ry);
      ctx.lineWidth = lw2; ctx.strokeStyle = dark; ctx.stroke(); ctx.restore();
    }
    flat(g, (c) => ellipse(c, x - rx * 0.45, y - ry * 0.4, rx * 0.2, ry * 0.28), PAL.orangeLight);
  });
  strokePath(g, body, PAL.line, lw);
  shape(g, (c) => poly(c, [[x - 4, y - ry + 3], [x - 2, y - ry - 11], [x + 7, y - ry - 13], [x + 5, y - ry + 3]]), PAL.moss, lw2);
}

for (const k of ['a', 'b', 'c']) {
  def(`tree_round_${k}_back`, 5.0, 6.0, 80, (g) => drawRoundTree(g, 'tree_round_' + k, true));
  def(`tree_round_${k}_front`, 5.0, 6.0, 80, (g) => drawRoundTree(g, 'tree_round_' + k, false));
}
for (const k of ['a', 'b']) {
  def(`tree_tall_${k}_back`, 3.2, 7.2, 80, (g) => drawTallTree(g, 'tree_tall_' + k, true));
  def(`tree_tall_${k}_front`, 3.2, 7.2, 80, (g) => drawTallTree(g, 'tree_tall_' + k, false));
}
def('pine_a', 4.4, 6.8, 80, (g) => drawPine(g, { base: PAL.pine, light: PAL.oliveLight, dark: PAL.pineDark }));
def('pine_b', 4.4, 6.8, 80, (g) => drawPine(g, { base: PAL.greenDark, light: PAL.moss, dark: PAL.greenDarker }));

const teal = { base: PAL.tealGreen, light: PAL.tealLight, dark: PAL.tealDark };
const dgreen = { base: PAL.greenDark, light: PAL.pine, dark: PAL.greenDarker };
def('bush_a', 4.4, 2.6, 80, (g) => drawBush(g, { main: teal, mid: teal, side: teal, deco: decoFlowers }));
def('bush_b', 4.4, 2.6, 80, (g) => drawBush(g, { main: dgreen, mid: dgreen, side: dgreen, deco: decoBerries }));
def('bush_c', 4.4, 2.6, 80, (g) => drawBush(g, {
  main: { base: PAL.red, light: PAL.redLight, dark: PAL.crimson },
  mid: { base: PAL.mustard, light: PAL.straw, dark: PAL.mustardDark },
  side: { base: PAL.orange, light: PAL.orangeLight, dark: PAL.orangeDeep },
  deco: decoLeaves,
}));

def('flowers_a', 3.2, 2.0, 80, (g) => {
  const { W, lw, lw2, rnd } = g;
  const b = g.ground;
  const blades = [];
  for (let i = 0; i < 12; i++) {
    const x = 24 + i * 19 + (rnd() - 0.5) * 10;
    const lean = Math.max(14 - x, Math.min(W - 14 - x, (rnd() - 0.5) * 34));
    blades.push([x, 34 + rnd() * 50, lean, 13 + rnd() * 5, i % 2 ? PAL.mossDark : PAL.olive]);
  }
  for (const bl of blades) if (bl[0] < W / 2) blade(g, bl[0], b, bl[1], bl[2], bl[3], bl[4], lw2);
  for (const [x, top, r] of [[58, 56, 17], [112, 36, 20], [168, 48, 18], [214, 72, 15]]) {
    const lean = (rnd() - 0.5) * 14;
    line(g, [[x - lean, b - 4], [x - lean * 0.3, (b + top) / 2], [x, top]], PAL.moss, lw * 0.8);
    blade(g, x - lean * 0.6, b - 4, 30, 14, 10, PAL.olive, lw2);
    daisy(g, x, top, r, PAL.paper, PAL.mustard);
  }
  for (const bl of blades) if (bl[0] >= W / 2) blade(g, bl[0], b, bl[1], bl[2], bl[3], bl[4], lw2);
});
def('flowers_b', 3.2, 2.0, 80, (g) => {
  const { W, lw, lw2, rnd } = g;
  const b = g.ground;
  const blades = [];
  for (let i = 0; i < 12; i++) {
    const x = 24 + i * 19 + (rnd() - 0.5) * 10;
    const lean = Math.max(14 - x, Math.min(W - 14 - x, (rnd() - 0.5) * 34));
    blades.push([x, 30 + rnd() * 46, lean, 13 + rnd() * 5, i % 2 ? PAL.greenDark : PAL.moss]);
  }
  for (const bl of blades) if (bl[0] < W / 2) blade(g, bl[0], b, bl[1], bl[2], bl[3], bl[4], lw2);
  const fl = [[40, 78, PAL.orange], [70, 46, PAL.straw], [100, 72, PAL.red], [128, 34, PAL.orange], [160, 64, PAL.straw], [190, 86, PAL.red], [218, 54, PAL.orange]];
  fl.forEach(([x, top, col], i) => {
    const lean = (rnd() - 0.5) * 16;
    line(g, [[x - lean, b - 4], [x - lean * 0.3, (b + top) / 2], [x, top]], PAL.mossDark, lw * 0.8);
    blade(g, x - lean * 0.5, b - 4, 26, i % 2 ? 12 : -12, 10, PAL.olive, lw2);
    flower(g, x, top, 13, col, col === PAL.straw ? PAL.orangeDeep : PAL.strawLight, 5, i * 0.7);
  });
  for (const bl of blades) if (bl[0] >= W / 2) blade(g, bl[0], b, bl[1], bl[2], bl[3], bl[4], lw2);
});
def('grass_a', 2.4, 1.6, 80, (g) => drawGrass(g, PAL.olive, PAL.moss));
def('grass_b', 2.4, 1.6, 80, (g) => drawGrass(g, PAL.greenDark, PAL.pine));

def('mushrooms_a', 2.4, 2.0, 80, (g) => {
  mushroom(g, 38, 128, 22, 19, 17, PAL.red, PAL.crimson);
  mushroom(g, 146, 112, 34, 27, 24, PAL.red, PAL.crimson);
  mushroom(g, 88, 66, 52, 40, 34, PAL.red, PAL.crimson);
});
def('mushrooms_b', 2.4, 2.0, 80, (g) => {
  mushroom(g, 150, 126, 23, 19, 17, PAL.mustard, PAL.mustardDark);
  mushroom(g, 50, 108, 36, 28, 25, PAL.mustard, PAL.mustardDark);
  mushroom(g, 104, 68, 50, 39, 33, PAL.mustard, PAL.mustardDark);
});

def('rock_a', 3.2, 2.4, 80, (g) => drawRock(g,
  [[26, 0], [40, -72], [98, -138], [172, -146], [228, -86], [236, 0]],
  [[98, -138], [172, -146], [228, -86], [150, -98]],
  [[228, -86], [236, 0], [176, 0], [150, -98]],
  [[26, 0], [40, -72], [98, -138], [150, -98], [96, -44], [70, 0]],
  [[[98, -138], [150, -98], [228, -86]], [[150, -98], [176, 0]], [[110, -40], [124, -46]], [[96, -22], [116, -30]], [[196, -40], [210, -34]]],
  [[112, -60, 13], [132, -44, 10], [104, -26, 9], [150, -122, 10], [196, -22, 9]]));
def('rock_b', 3.2, 2.4, 80, (g) => drawRock(g,
  [[18, 0], [30, -44], [84, -92], [150, -106], [212, -84], [240, -34], [238, 0]],
  [[84, -92], [150, -106], [212, -84], [140, -66]],
  [[212, -84], [240, -34], [238, 0], [186, 0], [140, -66]],
  [[18, 0], [30, -44], [84, -92], [140, -66], [80, -30], [60, 0]],
  [[[84, -92], [140, -66], [212, -84]], [[140, -66], [186, 0]], [[100, -28], [118, -34]], [[84, -14], [100, -20]], [[200, -30], [214, -24]]],
  [[104, -44, 13], [124, -28, 10], [150, -50, 9], [160, -90, 10], [204, -16, 9]]));
def('rock_c', 3.2, 2.4, 80, (g) => drawRock(g,
  [[20, 0], [34, -64], [70, -100], [104, -88], [130, -124], [180, -136], [226, -84], [238, 0]],
  [[70, -100], [104, -88], [130, -124], [180, -136], [226, -84], [160, -70], [100, -62]],
  [[226, -84], [238, 0], [180, 0], [160, -70]],
  [[20, 0], [34, -64], [70, -100], [100, -62], [70, 0]],
  [[[70, -100], [100, -62], [160, -70], [226, -84]], [[160, -70], [180, 0]], [[100, -62], [70, 0]], [[112, -30], [130, -36]], [[120, -14], [140, -20]]],
  [[116, -44, 13], [138, -28, 10], [150, -98, 10], [96, -22, 9], [204, -20, 9]]));

def('signpost', 2.6, 3.2, 80, (g) => {
  const { lw, lw2 } = g;
  const b = g.ground, cx = 104;
  const post = (c) => rrect(c, cx - 11, 38, 22, b - 38, 4);
  shape(g, post, PAL.wood, lw);
  clip(g, post, () => flat(g, (c) => c.rect(cx + 2, 30, 20, 230), PAL.woodDark));
  strokePath(g, post, PAL.line, lw);
  shape(g, (c) => poly(c, [[cx - 13, 40], [cx, 26], [cx + 13, 40]]), PAL.woodDark, lw);
  const b1 = [[34, 54], [150, 54], [178, 76], [150, 98], [34, 98]];
  const b2 = [[174, 116], [62, 116], [34, 138], [62, 160], [174, 160]];
  shape(g, (c) => poly(c, b1), PAL.orange, lw);
  clip(g, (c) => poly(c, b1), () => {
    flat(g, (c) => c.rect(30, 86, 160, 20), PAL.orangeDeep);
    line(g, [[34, 70], [160, 70]], PAL.orangeDeep, lw2);
  });
  strokePath(g, (c) => poly(c, b1), PAL.line, lw);
  shape(g, (c) => poly(c, b2), PAL.woodLight, lw);
  clip(g, (c) => poly(c, b2), () => {
    flat(g, (c) => c.rect(30, 148, 160, 20), PAL.wood);
    line(g, [[52, 132], [174, 132]], PAL.wood, lw2);
  });
  strokePath(g, (c) => poly(c, b2), PAL.line, lw);
  for (const [x, y] of [[98, 64], [98, 88], [110, 126], [110, 150]]) shape(g, (c) => ellipse(c, x, y, 2.6, 2.6), PAL.line, 0, { shadow: false });
});

def('hive', 3.0, 3.3, 80, (g) => {
  const { lw, lw2 } = g;
  const b = g.ground, cx = 120;
  const posts = [(c) => rrect(c, 34, 40, 17, b - 40, 4), (c) => rrect(c, 189, 40, 17, b - 40, 4)];
  union(g, posts, PAL.wood, lw);
  for (const [x, p] of [[34, posts[0]], [189, posts[1]]]) {
    clip(g, p, () => flat(g, (c) => c.rect(x + 10, 30, 20, 240), PAL.woodDark));
  }
  const beam = (c) => rrect(c, 18, 28, 204, 22, 6);
  shape(g, beam, PAL.woodLight, lw);
  clip(g, beam, () => flat(g, (c) => c.rect(10, 43, 220, 14), PAL.wood));
  strokePath(g, beam, PAL.line, lw);
  line(g, [[cx, 50], [cx, 84]], PAL.line, lw * 1.2);
  const dome = (c) => {
    c.moveTo(56, 232); c.bezierCurveTo(54, 128, 84, 86, 120, 86);
    c.bezierCurveTo(156, 86, 186, 128, 184, 232); c.closePath();
  };
  shape(g, dome, PAL.straw, lw);
  clip(g, dome, () => {
    for (let i = 0; i < 6; i += 2) flat(g, (c) => c.rect(40, 86 + i * 24.4, 160, 24.4), PAL.mustard);
    for (let i = 1; i < 6; i++) line(g, [[40, 86 + i * 24.4], [200, 86 + i * 24.4]], PAL.line, lw2);
    flat(g, (c) => ellipse(c, 96, 116, 18, 9, -0.5), PAL.strawLight);
  });
  strokePath(g, dome, PAL.line, lw);
  shape(g, (c) => { c.moveTo(106, 232); c.lineTo(106, 214); c.arc(120, 214, 14, Math.PI, 0); c.lineTo(134, 232); c.closePath(); }, PAL.woodDarker, lw2);
  shape(g, (c) => rrect(c, 98, 228, 44, 10, 3), PAL.wood, lw2);
});

def('fence', 4.0, 2.0, 80, (g) => {
  const { lw, rnd } = g;
  const b = g.ground;
  for (const yy of [64, 112]) shape(g, (c) => rrect(c, 10, yy, 300, 18, 4), PAL.red, lw);
  for (let i = 0; i < 6; i++) {
    const x = 22 + i * 48, top = 30 + (i % 2) * 8 + (rnd() - 0.5) * 6;
    const p = (c) => poly(c, [[x, b], [x, top + 18], [x + 14, top], [x + 28, top + 18], [x + 28, b]]);
    const col = i % 2 ? PAL.orange : PAL.orangeDeep, dark = i % 2 ? PAL.orangeDeep : PAL.crimson;
    shape(g, p, col, lw);
    clip(g, p, () => flat(g, (c) => c.rect(x + 18, top, 20, 140), dark));
    strokePath(g, p, PAL.line, lw);
    for (const yy of [73, 121]) shape(g, (c) => ellipse(c, x + 14, yy, 2.4, 2.4), PAL.line, 0, { shadow: false });
  }
});

def('well', 3.4, 3.75, 80, (g) => {
  const { ctx, lw, lw2 } = g;
  const b = g.ground, cx = 136;
  for (const x of [56, 200]) {
    const p = (c) => rrect(c, x, 76, 16, 104, 4);
    shape(g, p, PAL.wood, lw);
    clip(g, p, () => flat(g, (c) => c.rect(x + 9, 70, 20, 120), PAL.woodDark));
    strokePath(g, p, PAL.line, lw);
  }
  shape(g, (c) => rrect(c, 64, 100, 144, 12, 5), PAL.woodDark, lw);
  line(g, [[cx, 112], [cx, 134]], PAL.line, lw2);
  const bucket = (c) => poly(c, [[cx - 17, 134], [cx + 17, 134], [cx + 13, 162], [cx - 13, 162]]);
  shape(g, bucket, PAL.wood, lw);
  clip(g, bucket, () => flat(g, (c) => c.rect(cx + 2, 130, 30, 40), PAL.woodDark));
  strokePath(g, bucket, PAL.line, lw);
  line(g, [[cx - 15, 146], [cx + 15, 146]], PAL.line, lw2);
  const stone = (c) => rrect(c, 44, 182, 184, b - 182, 8);
  shape(g, stone, PAL.rock, lw);
  clip(g, stone, () => {
    flat(g, (c) => c.rect(150, 180, 90, 120), PAL.rockDark);
    flat(g, (c) => c.rect(92, 184, 56, 32), PAL.rockLight);
    flat(g, (c) => c.rect(44, 220, 74, 30), PAL.rockLight);
    for (const yy of [218, 252]) line(g, [[40, yy], [232, yy]], PAL.line, lw2);
    for (const [x, y0, y1] of [[90, 182, 218], [150, 182, 218], [210, 182, 218], [120, 218, 252], [180, 218, 252], [84, 252, 300], [156, 252, 300]]) line(g, [[x, y0], [x, y1]], PAL.line, lw2);
  });
  strokePath(g, stone, PAL.line, lw);
  const rim = (c) => rrect(c, 32, 166, 208, 24, 8);
  shape(g, rim, PAL.rockLight, lw);
  clip(g, rim, () => flat(g, (c) => c.rect(30, 183, 220, 20), PAL.rock));
  strokePath(g, rim, PAL.line, lw);
  const roof = (c) => poly(c, [[20, 88], [50, 30], [222, 30], [252, 88]]);
  shape(g, roof, PAL.red, lw);
  clip(g, roof, () => {
    flat(g, (c) => poly(c, [[20, 88], [50, 30], [92, 30], [72, 88]]), PAL.redLight);
    for (const yy of [56, 80]) {
      ctx.save(); ctx.beginPath(); ctx.moveTo(10, yy); scallops(ctx, 10, yy, 262, yy, 9, 9);
      ctx.lineWidth = lw2; ctx.strokeStyle = PAL.line; ctx.stroke(); ctx.restore();
    }
  });
  strokePath(g, roof, PAL.line, lw);
  shape(g, (c) => rrect(c, 44, 22, 184, 14, 5), PAL.crimson, lw);
});

def('bench', 3.2, 2.25, 80, (g) => {
  const { lw } = g;
  const b = g.ground;
  for (const x of [56, 186]) shape(g, (c) => rrect(c, x, 30, 14, b - 30, 3), PAL.woodDark, lw);
  for (const [yy, col] of [[42, PAL.wood], [72, PAL.woodLight]]) {
    const p = (c) => rrect(c, 34, yy, 188, 22, 5);
    shape(g, p, col, lw);
    clip(g, p, () => flat(g, (c) => c.rect(30, yy + 15, 200, 12), PAL.woodDark));
    strokePath(g, p, PAL.line, lw);
  }
  const seat = (c) => rrect(c, 24, 104, 208, 22, 6);
  shape(g, seat, PAL.woodLight, lw);
  clip(g, seat, () => flat(g, (c) => c.rect(20, 119, 220, 20), PAL.wood));
  strokePath(g, seat, PAL.line, lw);
  for (const x of [46, 194]) shape(g, (c) => rrect(c, x, 122, 16, b - 122, 3), PAL.wood, lw);
  for (const x of [18, 214]) {
    shape(g, (c) => rrect(c, x + 5, 94, 12, 36, 3), PAL.wood, lw);
    shape(g, (c) => rrect(c, x, 84, 24, 14, 5), PAL.woodDark, lw);
  }
  for (const x of [63, 193]) for (const yy of [53, 83]) shape(g, (c) => ellipse(c, x, yy, 2.4, 2.4), PAL.line, 0, { shadow: false });
});

def('reeds', 2.8, 3.2, 80, (g) => {
  const { lw, lw2 } = g;
  const b = g.ground;
  const leaf = (x, lean, h, w, col) => shape(g, (c) => {
    c.moveTo(x - w / 2, b);
    c.quadraticCurveTo(x + lean * 0.2 - w * 0.5, b - h * 0.6, x + lean, b - h);
    c.quadraticCurveTo(x + lean * 0.5 + w * 0.5, b - h * 0.5, x + w / 2, b);
    c.closePath();
  }, col, lw2);
  for (const [x, lean, h, w, col] of [[44, -24, 150, 16, PAL.greenDark], [74, -8, 190, 18, PAL.olive], [108, 12, 204, 18, PAL.greenDark], [142, -16, 170, 16, PAL.olive], [170, 20, 150, 16, PAL.greenDark], [192, 8, 118, 14, PAL.olive]]) leaf(x, lean, h, w, col);
  for (const [x, lean, top] of [[58, -8, 96], [90, 6, 60], [120, -6, 84], [152, 10, 110], [178, -4, 72]]) {
    const hx = x + lean;
    g.ctx.save(); g.ctx.beginPath(); g.ctx.moveTo(x, b); g.ctx.quadraticCurveTo(x, (b + top) / 2, hx, top);
    g.ctx.lineWidth = lw; g.ctx.strokeStyle = PAL.mossDark; g.ctx.lineCap = 'round'; g.ctx.stroke(); g.ctx.restore();
    line(g, [[hx, top - 6], [hx, top - 22]], PAL.line, lw2);
    shape(g, (c) => rrect(c, hx - 8, top - 6, 16, 42, 8), PAL.wood, lw2);
    flat(g, (c) => ellipse(c, hx - 3, top + 8, 2.4, 8), PAL.woodLight);
  }
  for (const [x, lean, h, w, col] of [[60, 16, 96, 15, PAL.moss], [104, -18, 120, 16, PAL.oliveLight], [136, 20, 104, 15, PAL.moss], [184, -10, 84, 14, PAL.oliveLight]]) leaf(x, lean, h, w, col);
});

def('cart', 3.6, 2.95, 80, (g) => {
  const { lw, lw2 } = g;
  const b = g.ground;
  shape(g, (c) => poly(c, [[224, 116], [272, 94], [277, 107], [230, 130]]), PAL.wood, lw);
  shape(g, (c) => rrect(c, 198, 170, 14, b - 170, 3), PAL.woodDark, lw);
  pumpkin(g, 156, 92, 36, 32, PAL.orangeDeep, PAL.crimson);
  pumpkin(g, 96, 100, 42, 36, PAL.orange, PAL.orangeDeep);
  pumpkin(g, 206, 108, 28, 25, PAL.mustard, PAL.mustardDark);
  const tray = (c) => poly(c, [[40, 116], [240, 116], [228, 176], [52, 176]]);
  shape(g, tray, PAL.wood, lw);
  clip(g, tray, () => {
    flat(g, (c) => c.rect(40, 160, 220, 30), PAL.woodDark);
    for (const x of [90, 144, 196]) line(g, [[x, 110], [x + (x - 140) * 0.1, 180]], PAL.line, lw2);
  });
  strokePath(g, tray, PAL.line, lw);
  const rim = (c) => rrect(c, 30, 106, 220, 17, 5);
  shape(g, rim, PAL.woodLight, lw);
  clip(g, rim, () => flat(g, (c) => c.rect(20, 117, 240, 14), PAL.wood));
  strokePath(g, rim, PAL.line, lw);
  const wx = 104, wy = b - 39, wr = 39;
  shape(g, (c) => ellipse(c, wx, wy, wr, wr), PAL.woodDark, lw);
  flat(g, (c) => ellipse(c, wx, wy, wr - 9, wr - 9), PAL.woodLight);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    line(g, [[wx, wy], [wx + Math.cos(a) * (wr - 8), wy + Math.sin(a) * (wr - 8)]], PAL.line, lw2);
  }
  strokePath(g, (c) => ellipse(c, wx, wy, wr - 9, wr - 9), PAL.line, lw2);
  shape(g, (c) => ellipse(c, wx, wy, 8, 8), PAL.mustard, lw2);
});

def('duck', 0.75, 0.75, 128, (g) => {
  const { lw } = g;
  const b = g.ground, lw1 = lw * 0.85;
  for (const x of [34, 50]) shape(g, (c) => poly(c, [[x - 5, b - 9], [x + 5, b - 9], [x + 10, b], [x - 4, b]]), PAL.orange, lw1 * 0.8);
  const body = (c) => {
    c.moveTo(14, 58);
    c.quadraticCurveTo(22, 50, 34, 48);
    c.bezierCurveTo(42, 47, 48, 46, 52, 40);
    c.bezierCurveTo(54, 30, 56, 22, 66, 22);
    c.bezierCurveTo(76, 22, 78, 32, 76, 40);
    c.bezierCurveTo(74, 46, 70, 48, 68, 54);
    c.bezierCurveTo(68, 70, 56, 80, 40, 80);
    c.bezierCurveTo(26, 80, 18, 72, 14, 58);
    c.closePath();
  };
  shape(g, body, PAL.paper, lw1);
  shape(g, (c) => { c.moveTo(26, 58); c.quadraticCurveTo(40, 50, 54, 58); c.quadraticCurveTo(42, 72, 26, 58); c.closePath(); }, PAL.straw, lw1 * 0.8);
  shape(g, (c) => poly(c, [[75, 30], [86, 35], [75, 40]]), PAL.orange, lw1 * 0.8);
  flat(g, (c) => ellipse(c, 68, 30, 2.6, 2.8), PAL.line);
});

def('cat', 1.0, 1.125, 128, (g) => {
  const { ctx, lw } = g;
  const b = g.ground, lw1 = lw * 0.85, lw2 = g.lw2;
  const tp = [[88, b - 8], [104, b - 10], [110, b - 34], [102, b - 52]];
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(tp[0][0], tp[0][1]);
  for (const p of tp) ctx.lineTo(p[0], p[1]);
  ctx.lineWidth = 13 + lw1 * 2; ctx.strokeStyle = PAL.line; ctx.stroke();
  ctx.lineWidth = 13; ctx.strokeStyle = PAL.orange; ctx.stroke();
  ctx.restore();
  shape(g, (c) => ellipse(c, 102, b - 54, 7.5, 7.5), PAL.paper, lw1);
  const body = (c) => {
    c.moveTo(38, b); c.bezierCurveTo(28, 100, 42, 72, 64, 72);
    c.bezierCurveTo(86, 72, 100, 100, 90, b); c.closePath();
  };
  shape(g, body, PAL.orange, lw1);
  clip(g, body, () => flat(g, (c) => ellipse(c, 64, 104, 14, 22), PAL.paper));
  strokePath(g, body, PAL.line, lw1);
  for (const x of [48, 68]) shape(g, (c) => rrect(c, x, 94, 13, b - 94, 6), PAL.orange, lw1);
  for (const x of [54.5, 74.5]) shape(g, (c) => ellipse(c, x, b - 4, 8.5, 5), PAL.paper, lw1);
  for (const s of [-1, 1]) {
    shape(g, (c) => poly(c, [[64 + s * 28, 42], [64 + s * 25, 12], [64 + s * 6, 30]]), PAL.orange, lw1);
    shape(g, (c) => poly(c, [[64 + s * 23, 36], [64 + s * 22, 20], [64 + s * 12, 30]]), PAL.redLight, 0, { shadow: false });
  }
  const head = (c) => ellipse(c, 64, 52, 32, 26);
  shape(g, head, PAL.orange, lw1);
  clip(g, head, () => flat(g, (c) => ellipse(c, 64, 64, 14, 10), PAL.paper));
  strokePath(g, head, PAL.line, lw1);
  for (const x of [56, 64, 72]) line(g, [[x, 27], [x, 38]], PAL.orangeDeep, lw * 1.1);
  for (const s of [-1, 1]) {
    flat(g, (c) => ellipse(c, 64 + s * 12, 50, 3.8, 4.4), PAL.line);
    line(g, [[64 + s * 16, 62], [64 + s * 34, 58]], PAL.line, lw2 * 0.8);
    line(g, [[64 + s * 16, 66], [64 + s * 34, 69]], PAL.line, lw2 * 0.8);
  }
  shape(g, (c) => poly(c, [[60, 57], [68, 57], [64, 62]]), PAL.red, 0, { shadow: false });
  line(g, [[64, 62], [59, 67]], PAL.line, lw2 * 0.8);
  line(g, [[64, 62], [69, 67]], PAL.line, lw2 * 0.8);
});

function drawButterfly(g, open) {
  const lw1 = 3.2, cx = 52, cy = 54;
  const UP = open ? [[-2, -6], [-24, -38], [-38, -32], [-40, -8], [-26, 6], [-2, 4]] : [[-2, -6], [-18, -40], [-32, -36], [-34, -12], [-20, 4], [-2, 4]];
  const LO = open ? [[-2, 4], [-26, 8], [-34, 24], [-22, 38], [-6, 26], [0, 12]] : [[-2, 4], [-20, 6], [-26, 20], [-16, 30], [-6, 20], [0, 12]];
  mirror(g, (q) => {
    const lo = (c) => smoothClosed(c, LO.map((p) => [cx + p[0], cy + p[1]]));
    shape(q, lo, PAL.mustard, lw1);
    clip(q, lo, () => flat(q, (c) => ellipse(c, cx + (open ? -22 : -17), cy + (open ? 22 : 18), 5, 5), PAL.red));
    strokePath(q, lo, PAL.line, lw1);
    const up = (c) => smoothClosed(c, UP.map((p) => [cx + p[0], cy + p[1]]));
    shape(q, up, PAL.red, lw1);
    clip(q, up, () => {
      flat(q, (c) => ellipse(c, cx + (open ? -24 : -19), cy + (open ? -18 : -22), 6.5, 6.5), PAL.straw);
      flat(q, (c) => ellipse(c, cx + (open ? -12 : -10), cy + (open ? -8 : -10), 3, 3), PAL.paper);
    });
    strokePath(q, up, PAL.line, lw1);
  });
  line(g, [[cx - 2, cy - 16], [cx - 10, cy - 30]], PAL.woodDarker, 2);
  line(g, [[cx + 2, cy - 16], [cx + 10, cy - 30]], PAL.woodDarker, 2);
  shape(g, (c) => ellipse(c, cx, cy + 2, 4.5, 19), PAL.woodDarker, 2);
  shape(g, (c) => ellipse(c, cx, cy - 18, 5, 5), PAL.woodDarker, 2);
}
def('butterfly_1', 0.4, 0.4, 260, (g) => drawButterfly(g, true), { cw: 104, ch: 104 });
def('butterfly_2', 0.4, 0.4, 260, (g) => drawButterfly(g, false), { cw: 104, ch: 104 });

// ═════════════════════════ FX (rim: false) ═════════════════════════
def('slash', 3.0, 3.0, 128, (g) => {
  const { ctx, W } = g;
  const c = W / 2, Ro = 176, a = (60 * Math.PI) / 180;
  // inner arc passes through both tips and the point (c + 96, c) -> thick middle, pointed ends
  const tipX = c + Math.cos(a) * Ro, half = Math.sin(a) * Ro, sag = 96 - (tipX - c);
  const Ri = (half * half + sag * sag) / (2 * sag), icx = c + 96 - Ri;
  const ai = Math.atan2(half, tipX - icx);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, Ro, -a, a);
  ctx.arc(icx, c, Ri, ai, -ai, true);
  ctx.closePath();
  ctx.fillStyle = '#fffaf0';
  ctx.fill();
  ctx.clip();
  ctx.beginPath(); ctx.arc(icx, c, Ri + 9, -ai, ai);
  ctx.lineWidth = 26; ctx.strokeStyle = '#ffe9a0'; ctx.stroke();
  ctx.restore();
}, { rim: false });

def('glow', 1.0, 1.0, 256, (g) => {
  const { ctx, W } = g;
  const c = W / 2;
  const gr = ctx.createRadialGradient(c, c, 0, c, c, c - 8);
  gr.addColorStop(0, 'rgba(255,247,210,1)');
  gr.addColorStop(0.2, 'rgba(255,238,176,0.85)');
  gr.addColorStop(0.5, 'rgba(255,222,134,0.32)');
  gr.addColorStop(1, 'rgba(255,212,112,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, W, W);
}, { rim: false, cw: 256, ch: 256 });

def('scrap', 0.25, 0.25, 256, (g) => {
  const { ctx } = g;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  poly(ctx, [[14, 18], [42, 12], [54, 34], [44, 52], [18, 50], [10, 34]]);
  ctx.fill();
}, { rim: false, cw: 64, ch: 64 });

function drawLeaf(g, col, dark, kind) {
  const { ctx } = g;
  const shapes = [
    (c) => { c.moveTo(14, 50); c.bezierCurveTo(16, 22, 38, 10, 52, 12); c.bezierCurveTo(56, 30, 44, 50, 14, 50); c.closePath(); },
    (c) => {
      c.moveTo(12, 52); c.bezierCurveTo(14, 40, 12, 30, 22, 26); c.bezierCurveTo(20, 16, 32, 10, 38, 16);
      c.bezierCurveTo(46, 8, 56, 14, 52, 24); c.bezierCurveTo(56, 34, 46, 40, 42, 40); c.bezierCurveTo(36, 52, 22, 54, 12, 52); c.closePath();
    },
    (c) => { c.moveTo(12, 52); c.bezierCurveTo(18, 26, 36, 12, 54, 10); c.bezierCurveTo(52, 32, 38, 50, 12, 52); c.closePath(); },
  ];
  ctx.save();
  ctx.beginPath(); shapes[kind](ctx); ctx.fillStyle = col; ctx.fill();
  ctx.clip();
  ctx.beginPath(); ctx.moveTo(10, 56); ctx.quadraticCurveTo(30, 34, 56, 8); ctx.lineTo(60, 60); ctx.closePath();
  ctx.fillStyle = dark; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.moveTo(10, 55); ctx.quadraticCurveTo(30, 34, 52, 12);
  ctx.lineWidth = 2.4; ctx.strokeStyle = PAL.line; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}
def('leaf_1', 0.4, 0.4, 160, (g) => drawLeaf(g, PAL.orange, PAL.orangeDeep, 0), { rim: false, cw: 64, ch: 64 });
def('leaf_2', 0.4, 0.4, 160, (g) => drawLeaf(g, PAL.red, PAL.crimson, 1), { rim: false, cw: 64, ch: 64 });
def('leaf_3', 0.4, 0.4, 160, (g) => drawLeaf(g, PAL.mustard, PAL.mustardDark, 2), { rim: false, cw: 64, ch: 64 });

def('ripple', 1.0, 1.0, 128, (g) => {
  const { ctx, W } = g;
  const c = W / 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(c, c, 52, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(c, c, 36, 0, TAU); ctx.stroke();
  ctx.restore();
}, { rim: false });

def('telegraph_ring', 1.0, 1.0, 256, (g) => {
  const { ctx, W } = g;
  const c = W / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.arc(c, c, 112, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 9; ctx.setLineDash([22, 14]);
  ctx.beginPath(); ctx.arc(c, c, 112, 0, TAU); ctx.stroke();
  ctx.restore();
}, { rim: false, cw: 256, ch: 256 });

def('telegraph_strip', 2.0, 0.5, 128, (g) => {
  const { ctx } = g;
  const arrow = [[12, 21], [180, 21], [180, 11], [242, 32], [180, 53], [180, 43], [12, 43]];
  ctx.save();
  ctx.beginPath(); poly(ctx, arrow);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
  ctx.setLineDash([14, 9]); ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff'; ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}, { rim: false, cw: 256, ch: 64 });

// ═════════════════════════ house textures (rim: false, full-bleed) ═════════════════════════
const FRONT_WINDOWS = [[78, 112, 80, 84], [354, 112, 80, 84]];
const SIDE_WINDOWS = [[92, 112, 84, 88], [336, 112, 84, 88]];

function housePlaster(g) {
  const { W, H, rnd } = g;
  flat(g, (c) => c.rect(0, 0, W, H), PAL.paper);
  for (let i = 0; i < 9; i++) {
    flat(g, (c) => ellipse(c, rnd() * W, rnd() * H, 26 + rnd() * 40, 12 + rnd() * 18, (rnd() - 0.5) * 0.6), PAL.creamShade);
  }
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W, y = rnd() * H, l = 5 + rnd() * 8;
    line(g, [[x, y], [x + l, y + (rnd() - 0.5) * 3]], PAL.rock, 2);
  }
}
function houseWindow(g, x, y, w, h) {
  const { lw } = g;
  const frame = (c) => rrect(c, x - 8, y - 8, w + 16, h + 16, 4);
  shape(g, frame, PAL.wood, lw);
  const pane = (c) => c.rect(x, y, w, h);
  flat(g, pane, PAL.straw);
  clip(g, pane, () => flat(g, (c) => poly(c, [[x, y], [x + w * 0.62, y], [x + w * 0.22, y + h], [x, y + h]]), PAL.lanternLight));
  line(g, [[x + w / 2, y], [x + w / 2, y + h]], PAL.wood, lw * 1.6);
  line(g, [[x, y + h / 2], [x + w, y + h / 2]], PAL.wood, lw * 1.6);
  strokePath(g, pane, PAL.line, lw);
  const by = y + h + 8;
  for (let i = 0; i < 9; i++) {
    flat(g, (c) => ellipse(c, x - 4 + (i / 8) * (w + 8), by - 1 - (i % 2) * 5, 9, 7), i % 2 ? PAL.moss : PAL.olive);
  }
  for (let i = 0; i < 6; i++) {
    flower(g, x + 2 + (i / 5) * (w - 4), by - 8 - (i % 2) * 5, 9, [PAL.red, PAL.orange, PAL.paper][i % 3], PAL.straw, 5, i);
  }
  const box = (c) => rrect(c, x - 12, by, w + 24, 20, 4);
  shape(g, box, PAL.woodLight, lw);
  clip(g, box, () => flat(g, (c) => c.rect(x - 20, by + 13, w + 40, 14), PAL.wood));
  strokePath(g, box, PAL.line, lw);
}
function houseFrame(g, extra) {
  const { W, H, lw } = g;
  const beams = [
    (c) => c.rect(0, 0, W, 16), (c) => c.rect(0, H - 14, W, 14),
    (c) => c.rect(0, 0, 16, H), (c) => c.rect(W - 16, 0, 16, H),
    (c) => c.rect(16, 80, W - 32, 10),
    (c) => poly(c, [[16, 16], [50, 16], [16, 50]]), (c) => poly(c, [[W - 16, 16], [W - 50, 16], [W - 16, 50]]),
    ...extra,
  ];
  union(g, beams, PAL.wood, lw, false);
}
function drawWallGlow(g, windows) {
  const { ctx, W, H } = g;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, w, h] of windows) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#000000'; // the wooden cross bars are not pane
    ctx.fillRect(x + w / 2 - 2.5, y, 5, h);
    ctx.fillRect(x, y + h / 2 - 2.5, w, 5);
  }
}

def('house_wall_front', 5.0, 2.5, 102.4, (g) => {
  const { lw, lw2, H } = g;
  housePlaster(g);
  houseFrame(g, [(c) => c.rect(178, 90, 10, 152), (c) => c.rect(324, 90, 10, 152)]);
  const door = (c) => { c.moveTo(216, H); c.lineTo(216, 136); c.quadraticCurveTo(256, 108, 296, 136); c.lineTo(296, H); c.closePath(); };
  shape(g, door, PAL.woodLight, lw);
  clip(g, door, () => {
    flat(g, (c) => c.rect(270, 100, 40, 170), PAL.wood);
    for (const x of [236, 256, 276]) line(g, [[x, 110], [x, H]], PAL.line, lw2);
  });
  strokePath(g, door, PAL.line, lw);
  shape(g, (c) => ellipse(c, 284, 196, 5, 5), PAL.mustard, lw2);
  for (const w of FRONT_WINDOWS) houseWindow(g, w[0], w[1], w[2], w[3]);
}, { rim: false, cw: 512, ch: 256 });

def('house_wall_side', 4.0, 2.5, 102.4, (g) => {
  housePlaster(g);
  houseFrame(g, [(c) => poly(c, [[226, 242], [242, 242], [290, 90], [274, 90]])]);
  for (const w of SIDE_WINDOWS) houseWindow(g, w[0], w[1], w[2], w[3]);
}, { rim: false, cw: 512, ch: 256 });

def('house_wall_front_glow', 5.0, 2.5, 102.4, (g) => drawWallGlow(g, FRONT_WINDOWS), { rim: false, cw: 512, ch: 256 });
def('house_wall_side_glow', 4.0, 2.5, 102.4, (g) => drawWallGlow(g, SIDE_WINDOWS), { rim: false, cw: 512, ch: 256 });

def('house_roof', 5.4, 2.2, 94.8, (g) => {
  const { ctx, W, H, lw, rnd } = g;
  flat(g, (c) => c.rect(0, 0, W, H), PAL.red);
  const tw = 64, rows = 5, pitch = H / rows; // 8 tiles per row, half-tile offset on odd rows -> tiles horizontally
  const TONES = [PAL.red, PAL.red, PAL.redLight, PAL.crimson];
  for (let r = rows - 1; r >= 0; r--) {
    const yBot = (r + 1) * pitch, off = r % 2 ? tw / 2 : 0;
    const tones = [];
    for (let i = 0; i < 8; i++) tones.push(TONES[Math.floor(rnd() * TONES.length)]);
    for (let i = -1; i <= 8; i++) {
      const x = i * tw + off, col = tones[(i + 8) % 8];
      const tile = (c) => {
        c.moveTo(x, yBot - pitch - 34); c.lineTo(x + tw, yBot - pitch - 34); c.lineTo(x + tw, yBot - tw / 2);
        c.arc(x + tw / 2, yBot - tw / 2, tw / 2, 0, Math.PI); c.closePath();
      };
      shape(g, tile, col, lw);
      ctx.save();
      ctx.beginPath(); ctx.arc(x + tw / 2, yBot - tw / 2, tw / 2 - 10, 0.3 * Math.PI, 0.8 * Math.PI);
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.strokeStyle = col === PAL.red ? PAL.redLight : PAL.orangeLight; ctx.stroke();
      ctx.restore();
    }
  }
}, { rim: false, cw: 512, ch: 256 });

def('house_gable', 5.0, 1.875, 102.4, (g) => {
  const { ctx, W, H, lw, lw2, rnd } = g;
  const tri = (c) => poly(c, [[0, H], [W / 2, 0], [W, H]]);
  flat(g, tri, PAL.paper);
  clip(g, tri, () => {
    for (let i = 0; i < 6; i++) flat(g, (c) => ellipse(c, 80 + rnd() * 350, 60 + rnd() * 120, 24 + rnd() * 30, 10 + rnd() * 14, (rnd() - 0.5) * 0.5), PAL.creamShade);
    for (let i = 0; i < 14; i++) {
      const x = 60 + rnd() * 390, y = 50 + rnd() * 130;
      line(g, [[x, y], [x + 6 + rnd() * 6, y]], PAL.rock, 2);
    }
    union(g, [
      (c) => poly(c, [[0, H], [W / 2, 0], [W, H], [W - 36, H], [W / 2, 26], [36, H]]),
      (c) => c.rect(246, 26, 20, H - 26),
      (c) => c.rect(140, 108, 232, 16),
    ], PAL.wood, lw, false);
    shape(g, (c) => ellipse(c, 256, 156, 30, 30), PAL.wood, lw);
    flat(g, (c) => ellipse(c, 256, 156, 23, 23), PAL.straw);
    clip(g, (c) => ellipse(c, 256, 156, 23, 23), () => flat(g, (c) => ellipse(c, 250, 150, 14, 14), PAL.lanternLight));
    line(g, [[256, 133], [256, 179]], PAL.wood, lw * 1.6);
    line(g, [[233, 156], [279, 156]], PAL.wood, lw * 1.6);
    strokePath(g, (c) => ellipse(c, 256, 156, 23, 23), PAL.line, lw2);
  });
  ctx.save();
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(W / 2, 0); ctx.lineTo(W, H);
  ctx.lineWidth = lw * 2; ctx.strokeStyle = PAL.line; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}, { rim: false, cw: 512, ch: 192 });

/** Build every sprite. `opts.seed` (default 1) shifts all randomness; `opts.only` (names) builds a subset. */
export function buildArt(opts = {}) {
  const seed = Number.isFinite(opts.seed) ? opts.seed : 1;
  const doc = opts.document || (typeof document !== 'undefined' ? document : null);
  if (!doc) throw new Error('buildArt() needs a browser document (or opts.document)');
  const only = Array.isArray(opts.only) ? new Set(opts.only) : null;
  const out = {};
  for (const name of Object.keys(DEFS)) if (!only || only.has(name)) out[name] = makeSprite(name, DEFS[name], seed, doc);
  return out;
}

export const SPRITE_NAMES = Object.keys(DEFS);
