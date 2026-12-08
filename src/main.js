// 启动：渲染器、画质档位、贴图加纸边、主循环
import * as THREE from 'three';
import { buildArt } from './art.js';
import { withRim } from './paper.js';
import { Game } from './game.js';
import { Post } from './post.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { initTouch } from './touch.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('atlas');
// 触屏设备（手机 / 平板）：换触屏操作 + 降一档画质
const isTouch =
  (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
  (navigator.maxTouchPoints || 0) > 0;
document.body.classList.add(isTouch ? 'touch' : 'mouse');

function boot() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rname = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  // 软件渲染（无显卡）自动降档
  const soft = /swiftshader|llvmpipe|software|basic render/i.test(rname);
  const q = params.get('q') || (soft ? 'low' : isTouch ? 'mid' : 'high');
  const quality =
    q === 'low'
      ? { name: 'low', dpr: 1, samples: 0, shadow: 1024, ground: 2048, dof: false }
      : q === 'mid'
        // 手机：保留移轴景深的味道，但砍采样、贴地阴影和地面贴图尺寸
        ? { name: 'mid', dpr: 1.5, samples: 0, shadow: 1024, ground: 2048, dof: true }
        : { name: 'high', dpr: 2, samples: 4, shadow: 2048, ground: 4096, dof: true };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const post = new Post(renderer, { samples: quality.samples, hdr });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 16 / 9, 2, 240);
  const ui = new UI(isTouch);
  const audio = new Audio();
  const input = new Input(canvas);

  const raw = buildArt({ seed: 1 });
  const ART = {};
  for (const k in raw) ART[k] = raw[k].rim === false ? raw[k] : withRim(raw[k]);

  const game = new Game({ renderer, scene, camera, ART, ui, audio, input, post, quality });
  const touch = isTouch ? initTouch(input, game) : null;

  let dpr = Math.min(window.devicePixelRatio || 1, quality.dpr);
  const maxDpr = dpr;
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    post.setSize(w * dpr, h * dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();
  ui.screen('title');

  let last = performance.now();
  let manual = params.has('manual');
  let ema = 1 / 60, slowT = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (manual) return;
    const raw = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, raw);
    last = now;
    game.frame(dt);
    if (touch) touch.sync();
    // 帧率持续偏低就自动降一档分辨率（只降不升，避免来回抖动）
    if (game.state === 'playing' && raw < 0.5) {
      ema = ema * 0.95 + raw * 0.05;
      slowT = ema > 0.027 ? slowT + raw : 0;
      if (slowT > 2.5 && dpr > 1) {
        dpr = Math.max(1, dpr - 0.25);
        slowT = 0;
        resize();
      }
    }
  }
  requestAnimationFrame(loop);

  // 调试 / 自动化测试入口
  window.__pt = {
    game,
    THREE,
    renderer,
    quality,
    gpu: rname,
    touch,
    isTouch,
    get dpr() {
      return dpr;
    },
    maxDpr,
    manual(on) {
      manual = on;
      last = performance.now();
    },
    step(n = 1, dt = 1 / 60) {
      for (let i = 0; i < n; i++) game.tick(dt);
      if (touch) touch.sync();
    },
    render() {
      game.render();
    },
  };
}

// 先让"正在折纸…"画出来，再做耗时的初始化
requestAnimationFrame(() => setTimeout(boot, 20));
