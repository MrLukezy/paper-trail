// Contact sheet for src/art.js.
//
//   node tools/spritesheet.mjs              -> shots/spritesheet.png + shots/detail_*.png
//   node tools/spritesheet.mjs detail_trees -> only that sheet
//
// Bundles src/art.js with esbuild, draws every sprite on a khaki page with the cream paper rim
// applied the way the engine does it (silhouette dilated on a 16-point circle, source-in cream,
// art on top), labels them, and screenshots the page with headless Chrome.
// It also checks the transparent margins of every sprite and fails on console/page errors.
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, fileUrl, sleep } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'shots');
fs.mkdirSync(shots, { recursive: true });

// ── page side (serialised with toString, must not touch node scope) ──
function pageMain() {
  const KH = '#d8c79c', CREAM = '#f3e6c8', INK = '#4a2b1a';
  const art = {};
  const errors = [];
  for (const n of window.ART.SPRITE_NAMES) {
    try {
      Object.assign(art, window.ART.buildArt({ seed: 1, only: [n] }));
    } catch (err) {
      errors.push(`${n}: ${err.message}`);
    }
  }
  window.__errors = errors;
  const names = Object.keys(art);

  function rimmed(s) {
    if (!s.rim) return { canvas: s.canvas, pad: 0 };
    const rimPx = 0.05 * (s.canvas.width / s.w);
    const pad = Math.ceil(rimPx) + 2;
    const out = document.createElement('canvas');
    out.width = s.canvas.width + pad * 2;
    out.height = s.canvas.height + pad * 2;
    const c = out.getContext('2d');
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      c.drawImage(s.canvas, pad + Math.cos(a) * rimPx, pad + Math.sin(a) * rimPx);
    }
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = CREAM;
    c.fillRect(0, 0, out.width, out.height);
    c.globalCompositeOperation = 'source-over';
    c.drawImage(s.canvas, pad, pad);
    return { canvas: out, pad };
  }
  const cache = {};
  const getRim = (n) => cache[n] || (cache[n] = rimmed(art[n]));

  function bbox(s) {
    const w = s.canvas.width, h = s.canvas.height;
    const d = s.canvas.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    return x1 < 0 ? null : { l: x0, t: y0, r: w - 1 - x1, b: h - 1 - y1 };
  }

  window.__info = () => {
    // determinism + seed check: build everything again and compare the pixels
    const sig = (a) => Object.keys(a).sort().map((n) => n + ':' + a[n].canvas.toDataURL()).join('|');
    const t0 = performance.now();
    const again = window.ART.buildArt({ seed: 1 });
    const ms = performance.now() - t0;
    const seeded = window.ART.buildArt({ seed: 2 });
    const changed = Object.keys(art).filter((n) => sig({ [n]: art[n] }) !== sig({ [n]: seeded[n] }));
    return {
      ms, deterministic: sig(art) === sig(again), seededChanged: changed.length,
      sprites: names.map((n) => {
        const s = art[n], bb = bbox(s);
        return {
          name: n, cw: s.canvas.width, ch: s.canvas.height, w: s.w, h: s.h, px: s.px, py: s.py, rim: s.rim,
          glow: s.glow || null, hand: s.hand || null, margins: bb,
        };
      }),
    };
  };

  function drawSprite(ctx, e, x, y, sc, cfg) {
    const s = art[e.n];
    const pageShadow = () => {
      ctx.shadowColor = 'rgba(70,35,12,0.35)';
      ctx.shadowBlur = 0.06 * cfg.ppu;
      ctx.shadowOffsetY = 0.03 * cfg.ppu;
    };
    if (e.back) {
      // composite preview: the back sprite, scaled about its pivot, behind the front sprite
      const sb = art[e.back], k = e.backScale || 1.08, r = getRim(e.back);
      const bppu = sb.canvas.width / sb.w, fppu = s.canvas.width / s.w;
      const fx = x + (s.px / fppu) * cfg.ppu, fy = y + (s.py / (s.canvas.height / s.h)) * cfg.ppu;
      const m = k * cfg.ppu / bppu;
      ctx.save();
      pageShadow();
      ctx.drawImage(r.canvas, fx - sb.px * m - r.pad * m, fy - sb.py * m - r.pad * m, r.canvas.width * m, r.canvas.height * m);
      ctx.restore();
    }
    const r = getRim(e.n);
    ctx.save();
    if (s.rim) pageShadow();
    ctx.drawImage(r.canvas, x - r.pad * sc, y - r.pad * sc, r.canvas.width * sc, r.canvas.height * sc);
    if (e.tile) ctx.drawImage(r.canvas, x - r.pad * sc + s.canvas.width * sc, y - r.pad * sc, r.canvas.width * sc, r.canvas.height * sc);
    ctx.restore();
    if (cfg.marks) {
      const px = x + s.px * sc, py = y + s.py * sc;
      ctx.save();
      ctx.strokeStyle = '#ff2bd6'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px - 7, py); ctx.lineTo(px + 7, py); ctx.moveTo(px, py - 7); ctx.lineTo(px, py + 7); ctx.stroke();
      if (s.glow) {
        ctx.strokeStyle = '#19c8e6'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x + s.glow.x * sc, y + s.glow.y * sc, s.glow.r * sc, 0, Math.PI * 2); ctx.stroke();
      }
      if (s.hand) {
        ctx.fillStyle = '#1fd14a';
        ctx.beginPath(); ctx.arc(x + s.hand.x * sc, y + s.hand.y * sc, 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  window.__sheet = (cfg) => {
    const cv = document.getElementById('c');
    const ctx = cv.getContext('2d');
    const pad = 18, labelH = 40, headH = 34;
    const cells = [];
    for (const grp of cfg.groups) {
      for (const e of grp.entries) {
        const s = art[e.n];
        if (!s) continue; // build failed, already reported
        const sc = e.s || cfg.ppu / (s.canvas.width / s.w);
        const dw = Math.round(s.canvas.width * sc), dh = Math.round(s.canvas.height * sc);
        cells.push({ grp, e, s, sc, w: dw, h: dh, cw: Math.max(dw, 104) * (e.tile ? 2 : 1) });
      }
    }
    let x = pad, y = pad, rowH = 0, last = null;
    for (const c of cells) {
      const cw = c.cw + pad * 2;
      if (c.grp !== last) {
        if (x > pad) { y += rowH + labelH + pad; x = pad; rowH = 0; }
        y += headH;
        last = c.grp;
      }
      if (x + cw > cfg.maxW && x > pad) { y += rowH + labelH + pad; x = pad; rowH = 0; }
      c.x = x; c.y = y;
      x += cw;
      rowH = Math.max(rowH, c.h);
    }
    const W = cfg.maxW, H = y + rowH + labelH + pad;
    cv.width = W; cv.height = H;
    ctx.fillStyle = KH;
    ctx.fillRect(0, 0, W, H);
    let cur = null;
    for (const c of cells) {
      if (c.grp !== cur) {
        cur = c.grp;
        ctx.fillStyle = INK;
        ctx.font = 'bold 20px system-ui, "Segoe UI", sans-serif';
        ctx.fillText(c.grp.title, pad, c.y - 12);
      }
      try {
        drawSprite(ctx, c.e, c.x + (c.cw - c.w) / 2, c.y, c.sc, cfg);
      } catch (err) {
        ctx.fillStyle = '#c00';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.fillText('ERROR ' + c.e.n + ': ' + err.message, c.x, c.y + 20);
      }
      ctx.fillStyle = INK;
      ctx.font = 'bold 12px system-ui, "Segoe UI", sans-serif';
      ctx.fillText(c.e.n + (c.e.tile ? ' (tiled ×2)' : ''), c.x, c.y + c.h + 17);
      ctx.font = '11px system-ui, "Segoe UI", sans-serif';
      ctx.fillText(`${c.s.w}×${c.s.h} · ${c.s.canvas.width}×${c.s.canvas.height}px`, c.x, c.y + c.h + 32);
    }
    return { W, H };
  };
}

// ── sheet definitions ──
const G = {
  characters: ['traveller_idle', 'traveller_walk1', 'traveller_walk2', 'staff', 'duck', 'cat', 'butterfly_1', 'butterfly_2'],
  enemies: ['blob', 'fox', 'moth_1', 'moth_2', 'boss', 'inkdrop'],
  pickups: ['star', 'heart'],
  lanterns: ['lamp_post', 'lantern'],
  trees: [
    'tree_round_a_back', 'tree_round_a_front', 'tree_round_b_back', 'tree_round_b_front', 'tree_round_c_back', 'tree_round_c_front',
    'tree_tall_a_back', 'tree_tall_a_front', 'tree_tall_b_back', 'tree_tall_b_front', 'pine_a', 'pine_b',
  ],
  decor: [
    'bush_a', 'bush_b', 'bush_c', 'flowers_a', 'flowers_b', 'grass_a', 'grass_b', 'mushrooms_a', 'mushrooms_b',
    'rock_a', 'rock_b', 'rock_c', 'signpost', 'hive', 'fence', 'well', 'bench', 'reeds', 'cart',
  ],
  fx: ['slash', 'glow', 'scrap', 'leaf_1', 'leaf_2', 'leaf_3', 'ripple', 'telegraph_ring', 'telegraph_strip'],
  house: ['house_wall_front', 'house_wall_side', 'house_roof', 'house_gable', 'house_wall_front_glow', 'house_wall_side_glow'],
};
const E = (names) => names.map((n) => ({ n }));
const comp = (k) => ({ n: `tree_${k}_front`, back: `tree_${k}_back`, backScale: 1.08 });
const treeSet = (keys) => keys.flatMap((k) => [{ n: `tree_${k}_back` }, { n: `tree_${k}_front` }, comp(k)]);

const SHEETS = {
  spritesheet: {
    out: 'spritesheet.png', ppu: 56, maxW: 2400, marks: false,
    groups: [
      { title: 'Characters', entries: E(G.characters) },
      { title: 'Enemies', entries: E(G.enemies) },
      { title: 'Pickups · Lanterns', entries: E([...G.pickups, ...G.lanterns]) },
      { title: 'Trees (front sprite with the back sprite composited behind it at 1.08×)', entries: ['round_a', 'round_b', 'round_c', 'tall_a', 'tall_b'].map(comp).concat(E(['pine_a', 'pine_b'])) },
      { title: 'Decor', entries: E(G.decor) },
      { title: 'FX', entries: E(G.fx) },
      { title: 'House textures', entries: E(G.house) },
    ],
  },
  detail_characters: {
    out: 'detail_characters.png', ppu: 128, maxW: 2400, marks: true,
    groups: [
      { title: 'Characters  (magenta = pivot, cyan = glow, green = staff hand anchor)', entries: E(G.characters) },
      { title: 'Enemies', entries: E(G.enemies) },
      { title: 'Pickups · Lanterns', entries: E([...G.pickups, ...G.lanterns]) },
    ],
  },
  detail_trees: {
    out: 'detail_trees.png', ppu: 80, maxW: 2400, marks: true,
    groups: [
      { title: 'Round trees — back / front / composited (back at 1.08×)', entries: treeSet(['round_a', 'round_b', 'round_c']) },
      { title: 'Tall trees — back / front / composited', entries: treeSet(['tall_a', 'tall_b']) },
      { title: 'Pines', entries: E(['pine_a', 'pine_b']) },
    ],
  },
  detail_decor: {
    out: 'detail_decor.png', ppu: 80, maxW: 2400, marks: true,
    groups: [{ title: 'Decor', entries: E(G.decor) }],
  },
  detail_fx_house: {
    out: 'detail_fx_house.png', ppu: 128, maxW: 2400, marks: false,
    groups: [
      { title: 'FX (native canvas pixels)', entries: E(G.fx).map((e) => ({ ...e, s: 1 })) },
      { title: 'House textures (native canvas pixels; the roof is shown tiled twice to check the seam)', entries: E(G.house).map((e) => ({ ...e, s: 1, tile: e.n === 'house_roof' })) },
    ],
  },
  detail_zoom: {
    out: 'detail_zoom.png', ppu: 256, maxW: 2400, marks: true,
    groups: [
      {
        title: 'Zoom ×2 — player, enemies, critters, pickups  (magenta = pivot, cyan = glow, green = staff hand anchor)',
        entries: E(['traveller_idle', 'traveller_walk1', 'traveller_walk2', 'staff', 'fox', 'blob', 'moth_1', 'moth_2', 'duck', 'cat', 'star', 'heart', 'inkdrop', 'butterfly_1', 'butterfly_2'])
          .map((e) => ({ ...e, s: 2 })),
      },
    ],
  },
};

const REQUIRED = Object.values(G).flat();
const TEXTURES = new Set(['house_wall_front', 'house_wall_side', 'house_roof', 'house_gable', 'house_wall_front_glow', 'house_wall_side_glow']);

// ── bundle ──
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-sheet-'));
const built = await build({
  stdin: {
    contents: `import * as ART from ${JSON.stringify(path.join(root, 'src', 'art.js'))};\nwindow.ART = ART;\n`,
    resolveDir: root,
    loader: 'js',
  },
  bundle: true,
  format: 'iife',
  write: false,
  logLevel: 'warning',
});
const bundle = path.join(tmp, 'art.bundle.js');
fs.writeFileSync(bundle, built.outputFiles[0].text);
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#d8c79c}canvas{display:block}</style><canvas id="c"></canvas><script src="art.bundle.js"></script><script>(${pageMain.toString()})();</script>`;
const pageFile = path.join(tmp, 'sheet.html');
fs.writeFileSync(pageFile, html);

const { browser, page, logs } = await launch({ width: 1600, height: 1000 });
let failed = false;
try {
  await page.goto(fileUrl(pageFile));
  await sleep(200);
  const info = await page.evaluate(() => window.__info());
  const byName = new Map(info.sprites.map((i) => [i.name, i]));
  const buildErrors = await page.evaluate(() => window.__errors);
  if (buildErrors.length) { failed = true; console.error('BUILD ERRORS:\n  ' + buildErrors.join('\n  ')); }
  console.log(`buildArt(): ${info.ms.toFixed(0)} ms for ${info.sprites.length} sprites, deterministic: ${info.deterministic}, sprites changed by seed 2: ${info.seededChanged}`);
  if (!info.deterministic) failed = true;

  const missing = REQUIRED.filter((n) => !byName.has(n));
  if (missing.length) { failed = true; console.error('MISSING SPRITES: ' + missing.join(', ')); }
  const extra = info.sprites.map((i) => i.name).filter((n) => !REQUIRED.includes(n));
  if (extra.length) console.log('extra sprites: ' + extra.join(', '));

  console.log('name                      canvas    world     pivot      rim  margins L/T/R/B');
  for (const i of info.sprites) {
    const m = i.margins;
    const bad = !m || (!TEXTURES.has(i.name) && Math.min(m.l, m.t, m.r, m.b) < 8);
    if (bad) failed = true;
    console.log(
      `${i.name.padEnd(25)} ${String(i.cw).padStart(4)}×${String(i.ch).padEnd(4)} ${String(i.w).padStart(5)}×${String(i.h).padEnd(5)} ` +
      `(${i.px.toFixed(1)},${i.py.toFixed(1)})`.padEnd(12) + `${i.rim ? 'yes' : 'no '}  ` +
      (m ? `${m.l}/${m.t}/${m.r}/${m.b}` : 'EMPTY') + (bad ? '   <-- margin/empty problem' : '') +
      (i.glow ? `  glow(${i.glow.x.toFixed(0)},${i.glow.y.toFixed(0)},r${i.glow.r.toFixed(0)})` : '') +
      (i.hand ? `  hand(${i.hand.x},${i.hand.y})` : ''),
    );
  }

  const only = process.argv.slice(2);
  for (const [name, cfg] of Object.entries(SHEETS)) {
    if (only.length && !only.includes(name)) continue;
    const { W, H } = await page.evaluate((c) => window.__sheet(c), cfg);
    await page.setViewportSize({ width: W, height: H });
    await sleep(120);
    const out = path.join(shots, cfg.out);
    await page.locator('#c').screenshot({ path: out });
    console.log(`wrote ${path.relative(root, out)}  ${W}×${H}`);
  }
} finally {
  const bad = logs.filter((l) => /^\[(error|pageerror)\]/.test(l));
  if (logs.length) console.log(logs.join('\n'));
  if (bad.length) failed = true;
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (failed) {
  console.error('spritesheet: FAILED (see above)');
  process.exit(1);
}
console.log('spritesheet: OK');
