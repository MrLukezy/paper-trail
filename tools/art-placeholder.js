// 占位贴图：只用于美术没就绪时调试引擎（node build.mjs --placeholder）
import { makeCanvas, hashStr, mulberry32 } from '../src/util.js';

// name: [w, h, ppu, rim, 形状]
const SPEC = {
  traveller_idle: [2.0, 2.25, 128, true, 'fig'], traveller_walk1: [2.0, 2.25, 128, true, 'fig'], traveller_walk2: [2.0, 2.25, 128, true, 'fig'],
  staff: [2.0, 2.0, 128, true, 'staff'], blob: [1.25, 1.25, 128, true, 'blob'], fox: [2.25, 1.75, 128, true, 'fig'], moth_1: [1.75, 1.5, 128, true, 'blob'], moth_2: [1.75, 1.5, 128, true, 'blob'],
  boss: [5.0, 5.0, 128, true, 'blob'], inkdrop: [0.5, 0.5, 128, true, 'blob'], star: [0.75, 0.75, 128, true, 'blob'], heart: [0.75, 0.75, 128, true, 'blob'],
  lamp_post: [2.0, 3.5, 80, true, 'post'], lantern: [1.5, 2.5, 80, true, 'post'],
  tree_round_a_front: [5.0, 6.0, 80, true, 'tree'], tree_round_a_back: [5.0, 6.0, 80, true, 'tree'], tree_round_b_front: [5.0, 6.0, 80, true, 'tree'], tree_round_b_back: [5.0, 6.0, 80, true, 'tree'],
  tree_round_c_front: [5.0, 6.0, 80, true, 'tree'], tree_round_c_back: [5.0, 6.0, 80, true, 'tree'], tree_tall_a_front: [3.2, 7.2, 80, true, 'tree'], tree_tall_a_back: [3.2, 7.2, 80, true, 'tree'],
  tree_tall_b_front: [3.2, 7.2, 80, true, 'tree'], tree_tall_b_back: [3.2, 7.2, 80, true, 'tree'], pine_a: [4.4, 6.8, 80, true, 'tree'], pine_b: [4.4, 6.8, 80, true, 'tree'],
  bush_a: [4.4, 2.6, 80, true, 'bush'], bush_b: [4.4, 2.6, 80, true, 'bush'], bush_c: [4.4, 2.6, 80, true, 'bush'], flowers_a: [3.2, 2.0, 80, true, 'bush'], flowers_b: [3.2, 2.0, 80, true, 'bush'],
  grass_a: [2.4, 1.6, 80, true, 'bush'], grass_b: [2.4, 1.6, 80, true, 'bush'], mushrooms_a: [2.4, 2.0, 80, true, 'bush'], mushrooms_b: [2.4, 2.0, 80, true, 'bush'],
  rock_a: [3.2, 2.4, 80, true, 'bush'], rock_b: [3.2, 2.4, 80, true, 'bush'], rock_c: [3.2, 2.4, 80, true, 'bush'], signpost: [2.6, 3.2, 80, true, 'post'], hive: [3.0, 3.3, 80, true, 'post'],
  fence: [4.0, 2.0, 80, true, 'bush'], well: [3.4, 3.75, 80, true, 'post'], bench: [3.2, 2.25, 80, true, 'bush'], reeds: [2.8, 3.2, 80, true, 'bush'], cart: [3.6, 2.95, 80, true, 'bush'],
  duck: [0.75, 0.75, 128, true, 'blob'], cat: [1.0, 1.125, 128, true, 'blob'], butterfly_1: [0.4, 0.4, 256, true, 'blob'], butterfly_2: [0.4, 0.4, 256, true, 'blob'],
  slash: [3.0, 3.0, 128, false, 'slash'], glow: [1.0, 1.0, 256, false, 'glow'], scrap: [0.25, 0.25, 256, false, 'scrap'], leaf_1: [0.4, 0.4, 160, false, 'scrap'], leaf_2: [0.4, 0.4, 160, false, 'scrap'], leaf_3: [0.4, 0.4, 160, false, 'scrap'],
  ripple: [1.0, 1.0, 128, false, 'ring'], telegraph_ring: [1.0, 1.0, 256, false, 'ring'], telegraph_strip: [2.0, 0.5, 128, false, 'strip'],
  house_wall_front: [5.0, 2.5, 102.4, false, 'wall'], house_wall_side: [4.0, 2.5, 128, false, 'wall'], house_roof: [5.4, 2.2, 94.8, false, 'roof'], house_gable: [4.0, 1.5, 128, false, 'gable'],
  house_wall_front_glow: [5.0, 2.5, 102.4, false, 'glowmap'], house_wall_side_glow: [4.0, 2.5, 128, false, 'glowmap'],
};
const COLORS = ['#e8862e', '#cf3f2b', '#e5b53c', '#8a9440', '#3f6b4a', '#2f7f73', '#8a5430', '#b99b6c', '#2a2340'];

export function buildArt() {
  const out = {};
  for (const name of Object.keys(SPEC)) {
    const [w, h, ppu, rim, shape] = SPEC[name];
    const cw = Math.round(w * ppu), ch = Math.round(h * ppu);
    const c = makeCanvas(cw, ch), ctx = c.getContext('2d');
    const rng = mulberry32(hashStr(name));
    const col = COLORS[Math.floor(rng() * COLORS.length)];
    ctx.lineWidth = Math.max(2, cw * 0.012);
    ctx.strokeStyle = '#4a2b1a';
    ctx.fillStyle = col;
    const m = 10;
    let px = cw / 2, py = ch * 0.96, glow;
    if (shape === 'fig') {
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.55, cw * 0.26, ch * 0.36, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0cf6a';
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.2, cw * 0.3, ch * 0.09, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
    } else if (shape === 'staff') {
      px = 96;
      py = 176;
      ctx.strokeStyle = '#8a5430';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(30, 230);
      ctx.lineTo(210, 60);
      ctx.stroke();
      ctx.fillStyle = '#f0cf6a';
      ctx.strokeStyle = '#4a2b1a';
      ctx.lineWidth = 3;
      ctx.fillRect(190, 60, 36, 46);
      ctx.strokeRect(190, 60, 36, 46);
      glow = { x: 208, y: 83, r: 12 };
    } else if (shape === 'blob') {
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.58, cw * 0.36, ch * 0.34, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff6dc';
      ctx.beginPath();
      ctx.arc(cw * 0.4, ch * 0.5, cw * 0.07, 0, 7);
      ctx.arc(cw * 0.6, ch * 0.5, cw * 0.07, 0, 7);
      ctx.fill();
    } else if (shape === 'tree') {
      ctx.fillStyle = '#6b3a22';
      ctx.fillRect(cw / 2 - cw * 0.04, ch * 0.5, cw * 0.08, ch * 0.46);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.36, cw * 0.4, ch * 0.3, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
    } else if (shape === 'bush') {
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch * 0.62, cw * 0.42, ch * 0.3, 0, 0, 7);
      ctx.fill();
      ctx.stroke();
    } else if (shape === 'post') {
      ctx.fillStyle = '#8a5430';
      ctx.fillRect(cw / 2 - cw * 0.04, ch * 0.2, cw * 0.08, ch * 0.76);
      ctx.fillStyle = '#f0cf6a';
      ctx.fillRect(cw / 2 - cw * 0.1, ch * 0.12, cw * 0.2, ch * 0.16);
      ctx.strokeRect(cw / 2 - cw * 0.1, ch * 0.12, cw * 0.2, ch * 0.16);
      glow = { x: cw / 2, y: ch * 0.2, r: cw * 0.08 };
    } else if (shape === 'slash') {
      ctx.strokeStyle = '#fff6dc';
      ctx.lineWidth = cw * 0.09;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cw * 0.4, ch / 2, cw * 0.36, -1.05, 1.05);
      ctx.stroke();
    } else if (shape === 'glow') {
      const g = ctx.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, cw / 2);
      g.addColorStop(0, 'rgba(255,236,170,1)');
      g.addColorStop(0.4, 'rgba(255,200,110,0.45)');
      g.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    } else if (shape === 'scrap') {
      ctx.fillStyle = name.startsWith('leaf') ? col : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cw * 0.15, ch * 0.3);
      ctx.lineTo(cw * 0.85, ch * 0.2);
      ctx.lineTo(cw * 0.75, ch * 0.8);
      ctx.lineTo(cw * 0.2, ch * 0.75);
      ctx.closePath();
      ctx.fill();
    } else if (shape === 'ring') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = cw * 0.04;
      if (name === 'telegraph_ring') ctx.setLineDash([cw * 0.08, cw * 0.06]);
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, cw * 0.44, 0, 7);
      ctx.stroke();
    } else if (shape === 'strip') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = ch * 0.12;
      ctx.setLineDash([cw * 0.06, cw * 0.04]);
      ctx.beginPath();
      ctx.moveTo(m, ch / 2);
      ctx.lineTo(cw - m, ch / 2);
      ctx.stroke();
    } else if (shape === 'wall') {
      ctx.fillStyle = '#eadfc4';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#5e3520';
      ctx.lineWidth = cw * 0.02;
      ctx.strokeRect(cw * 0.01, ch * 0.02, cw * 0.98, ch * 0.96);
      ctx.fillStyle = '#f6d77a';
      for (const fx of [0.16, 0.84]) ctx.fillRect(cw * (fx - 0.07), ch * 0.3, cw * 0.14, ch * 0.3);
      ctx.fillStyle = '#8a5430';
      ctx.fillRect(cw * 0.43, ch * 0.45, cw * 0.14, ch * 0.55);
    } else if (shape === 'roof') {
      ctx.fillStyle = '#cf3f2b';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#8f2a22';
      ctx.lineWidth = 3;
      for (let y = 0; y < ch; y += ch / 6) for (let x = 0; x < cw; x += cw / 8) {
        ctx.beginPath();
        ctx.arc(x + (Math.round(y / (ch / 6)) % 2 ? cw / 16 : 0), y, cw / 16, 0, Math.PI);
        ctx.stroke();
      }
    } else if (shape === 'gable') {
      ctx.fillStyle = '#eadfc4';
      ctx.beginPath();
      ctx.moveTo(0, ch);
      ctx.lineTo(cw, ch);
      ctx.lineTo(cw / 2, 0);
      ctx.closePath();
      ctx.fill();
    } else if (shape === 'glowmap') {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#fff';
      for (const fx of [0.16, 0.84]) ctx.fillRect(cw * (fx - 0.07), ch * 0.3, cw * 0.14, ch * 0.3);
    }
    out[name] = { canvas: c, w, h, px, py, rim, glow };
  }
  return out;
}
