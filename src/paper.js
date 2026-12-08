// 纸张质感：纤维纹理、纸片材质、奶油色纸边、贴图卡片
import * as THREE from 'three';
import { mulberry32, makeCanvas, TAU } from './util.js';

export const RIM_COLOR = '#fbf1d8';
export const RIM_WORLD = 0.055; // 纸边宽度（世界单位），所有贴图统一

// ---------- 纸纤维纹理（可平铺）：R=细颗粒 G=纤维丝 B=云状斑驳 ----------
let _paperTex = null;
export function paperTexture() {
  if (_paperTex) return _paperTex;
  const S = 512;
  const rng = mulberry32(20240);
  const grid = (n) => {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rng();
    const at = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    return (x, y) => {
      const fx = (x / S) * n, fy = (y / S) * n;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
    };
  };
  const n1 = grid(5), n2 = grid(13), n3 = grid(41), n4 = grid(140);
  // 纤维丝画在独立画布上，再并入 G 通道
  const fc = makeCanvas(S, S), f = fc.getContext('2d');
  f.fillStyle = 'rgb(128,128,128)';
  f.fillRect(0, 0, S, S);
  for (let i = 0; i < 1700; i++) {
    const x = rng() * S, y = rng() * S, a = rng() * TAU, len = 5 + rng() * 22, bend = (rng() - 0.5) * 10;
    f.strokeStyle = rng() < 0.6 ? `rgba(255,252,240,${0.1 + rng() * 0.22})` : `rgba(40,26,14,${0.08 + rng() * 0.16})`;
    f.lineWidth = 0.6 + rng() * 0.9;
    for (let ox = -S; ox <= S; ox += S)
      for (let oy = -S; oy <= S; oy += S) {
        if (x + ox < -30 || x + ox > S + 30 || y + oy < -30 || y + oy > S + 30) continue;
        f.beginPath();
        f.moveTo(x + ox, y + oy);
        f.quadraticCurveTo(
          x + ox + Math.cos(a) * len * 0.5 - Math.sin(a) * bend,
          y + oy + Math.sin(a) * len * 0.5 + Math.cos(a) * bend,
          x + ox + Math.cos(a) * len,
          y + oy + Math.sin(a) * len
        );
        f.stroke();
      }
  }
  const fd = f.getImageData(0, 0, S, S).data;
  const c = makeCanvas(S, S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const cloud = n1(x, y) * 0.5 + n2(x, y) * 0.32 + n3(x, y) * 0.18;
      const grain = n4(x, y) * 0.55 + rng() * 0.45;
      img.data[i] = Math.round(grain * 255);
      img.data[i + 1] = fd[i];
      img.data[i + 2] = Math.round(cloud * 255);
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  _paperTex = t;
  return t;
}

// ---------- 纸片材质：Lambert + 纤维调制 + 透光包裹光照 ----------
const paperUniforms = { uPaperTex: { value: null } };

const PAPER_NL = `float paperNL = abs( dot( geometryNormal, directLight.direction ) );
	float dotNL = 0.80 + 0.20 * smoothstep( 0.25, 0.85, paperNL );`;
const LAMBERT_PARS = (() => {
  const src = THREE.ShaderChunk.lights_lambert_pars_fragment;
  const needle = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
  if (!src.includes(needle)) console.warn('[paper] lambert chunk changed; using stock lighting');
  return src.replace(needle, PAPER_NL);
})();

/**
 * @param {object} o
 * @param {'world'|'local'} [o.mode] 纤维贴图坐标：世界坐标（静态）/ 本地坐标（会动的纸片）
 */
export function paperMaterial({ map = null, color = 0xffffff, mode = 'world', scale = 0.55, amt = 1, alphaTest = 0, alphaToCoverage = false, side = THREE.DoubleSide, emissive = 0x000000, emissiveMap = null, emissiveIntensity = 1, vertexColors = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ map, color, side, emissive, emissiveMap, emissiveIntensity, vertexColors });
  if (alphaTest > 0) {
    m.alphaTest = alphaTest;
    m.alphaToCoverage = alphaToCoverage;
  }
  const uScale = { value: scale }, uAmt = { value: amt }, uFade = { value: 1 };
  m.userData.paper = { uScale, uAmt, uFade };
  m.onBeforeCompile = (shader) => {
    paperUniforms.uPaperTex.value = paperTexture();
    shader.uniforms.uPaperTex = paperUniforms.uPaperTex;
    shader.uniforms.uPaperScale = uScale;
    shader.uniforms.uPaperAmt = uAmt;
    shader.uniforms.uFade = uFade;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaperPos;\nvarying vec3 vPaperNrm;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 paperM = modelMatrix * instanceMatrix;
        #else
          mat4 paperM = modelMatrix;
        #endif
        ${
          mode === 'world'
            ? 'vPaperPos = ( paperM * vec4( transformed, 1.0 ) ).xyz; vPaperNrm = mat3( paperM ) * objectNormal;'
            : 'vPaperPos = transformed * vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) ); vPaperNrm = objectNormal;'
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaperPos;\nvarying vec3 vPaperNrm;\nuniform sampler2D uPaperTex;\nuniform float uPaperScale;\nuniform float uPaperAmt;\nuniform float uFade;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // 贴图为预乘 alpha：先还原，避免镂空边缘发黑
        diffuseColor.rgb /= max( diffuseColor.a, 0.001 );
        {
          vec3 pn = abs( normalize( vPaperNrm ) );
          vec2 puv = pn.y > 0.6 ? vPaperPos.xz : ( pn.x > pn.z ? vPaperPos.zy : vPaperPos.xy );
          vec3 pa = texture2D( uPaperTex, puv * uPaperScale ).rgb;
          vec3 pb = texture2D( uPaperTex, puv * uPaperScale * 0.31 + vec2( 0.37, 0.61 ) ).rgb;
          float pk = ( pa.r - 0.5 ) * 0.16 + ( pa.g - 0.5 ) * 0.13 + ( pb.b - 0.5 ) * 0.24;
          diffuseColor.rgb *= 1.0 + pk * uPaperAmt;
        }`
      )
      .replace('#include <lights_lambert_pars_fragment>', LAMBERT_PARS);
    if (alphaToCoverage) {
      // 镂空边缘用 alpha-to-coverage 抗锯齿；uFade 让整张纸片按覆盖率变淡（被遮挡时用）
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `#ifdef USE_ALPHATEST
          float paperTa = diffuseColor.a;
          diffuseColor.a = uFade * clamp( paperTa / max( fwidth( paperTa ), 1e-4 ), 0.0, 1.0 );
          if ( diffuseColor.a < 0.02 ) discard;
        #endif`
      );
    }
  };
  m.customProgramCacheKey = () => 'paper|' + mode + (alphaToCoverage ? '|a2c' : '');
  return m;
}

// ---------- 贴图 ----------
const texCache = new WeakMap();
export function spriteTexture(canvas, { premultiply = true } = {}) {
  let t = texCache.get(canvas);
  if (!t) {
    t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.premultiplyAlpha = premultiply;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    texCache.set(canvas, t);
  }
  return t;
}

/** 给贴图加奶油色纸边：把剪影向外膨胀一圈再垫在下面。返回新的 sprite（不改动原图） */
export function withRim(sprite, rimWorld = RIM_WORLD, color = RIM_COLOR) {
  const src = sprite.canvas;
  const ppu = src.width / sprite.w;
  const rimPx = Math.max(2, rimWorld * ppu);
  const pad = Math.ceil(rimPx) + 3;
  const w = src.width + pad * 2, h = src.height + pad * 2;
  const sil = makeCanvas(w, h), s = sil.getContext('2d');
  const N = 24;
  for (const k of [1, 0.5]) {
    const n = k === 1 ? N : 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      s.drawImage(src, pad + Math.cos(a) * rimPx * k, pad + Math.sin(a) * rimPx * k);
    }
  }
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = color;
  s.fillRect(0, 0, w, h);
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  ctx.drawImage(sil, 0, 0);
  ctx.drawImage(src, pad, pad);
  const kx = w / src.width, ky = h / src.height;
  return {
    ...sprite,
    canvas: c,
    w: sprite.w * kx,
    h: sprite.h * ky,
    px: sprite.px + pad,
    py: sprite.py + pad,
    glow: sprite.glow ? { x: sprite.glow.x + pad, y: sprite.glow.y + pad, r: sprite.glow.r } : undefined,
    rim: false,
  };
}

// ---------- 纸片卡片 ----------
const geoCache = new Map();
/** 单位纸片几何：原点在贴图的锚点（通常是底部中心），尺寸为世界单位 */
export function cardGeometry(sprite) {
  let g = geoCache.get(sprite);
  if (!g) {
    g = new THREE.PlaneGeometry(1, 1);
    g.translate(0, 0.5, 0);
    g.scale(sprite.w, sprite.h, 1);
    g.translate(-(sprite.px / sprite.canvas.width - 0.5) * sprite.w, -(1 - sprite.py / sprite.canvas.height) * sprite.h, 0);
    geoCache.set(sprite, g);
  }
  return g;
}

export function makeCard(sprite, { dynamic = false, lean = 0, scale = 1, amt = 1 } = {}) {
  const mat = paperMaterial({ map: spriteTexture(sprite.canvas), mode: dynamic ? 'local' : 'world', alphaTest: 0.5, alphaToCoverage: true, amt });
  const mesh = new THREE.Mesh(cardGeometry(sprite), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false; // 纸片透光：不接收阴影，保持印刷面的明亮
  if (lean) mesh.rotation.x = -lean;
  if (scale !== 1) mesh.scale.setScalar(scale);
  mesh.userData.sprite = sprite;
  return mesh;
}

// ---------- 特效材质（预乘 alpha 的贴图） ----------
const FX_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
void main() {
  vUv = uv;
  vCol = vec3( 1.0 );
  #ifdef USE_INSTANCING
    mat4 m = modelMatrix * instanceMatrix;
  #else
    mat4 m = modelMatrix;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vCol = instanceColor;
  #endif
  gl_Position = projectionMatrix * viewMatrix * m * vec4( position, 1.0 );
}`;
const FX_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vCol;
void main() {
  vec4 t = texture2D( map, vUv );
  gl_FragColor = vec4( t.rgb * uColor * vCol * uOpacity, t.a * uOpacity );
}`;

export function fxMaterial(map, { additive = false, color = 0xffffff, opacity = 1, depthTest = true, side = THREE.DoubleSide } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: FX_VERT,
    fragmentShader: FX_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest,
    side,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
  });
  return m;
}
