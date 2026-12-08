// 后期：景深（移轴微缩感）+ 调色 + 暗角 + 颗粒
import * as THREE from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxCoc;
uniform float uTime;
uniform float uExposure;
uniform float uSat;
uniform float uContrast;
uniform vec3 uTint;
uniform float uVignette;
uniform vec2 uShake;
uniform float uHurt;
uniform float uFade;
uniform float uDof;
varying vec2 vUv;

float linDepth( float d ) {
  float z = d * 2.0 - 1.0;
  return 2.0 * uNear * uFar / ( uFar + uNear - z * ( uFar - uNear ) );
}
float cocAt( vec2 uv ) {
  float d = linDepth( texture2D( tDepth, uv ).r );
  return clamp( abs( d - uFocus ) * uAperture, 0.0, uMaxCoc );
}
float ign( vec2 p ) {
  return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) );
}

void main() {
  vec2 uv = clamp( vUv + uShake, 0.001, 0.999 );
  vec3 col = texture2D( tColor, uv ).rgb;
  float coc = cocAt( uv );
  if ( uDof > 0.5 && coc > 0.6 ) {
    // 散景采集：只有自身模糊半径够大的采样才参与，避免清晰前景渗进虚化背景
    float phi = ign( gl_FragCoord.xy ) * 6.2831853;
    float wsum = 1.0;
    for ( int i = 0; i < 22; i ++ ) {
      float r = sqrt( ( float( i ) + 0.5 ) / 22.0 ) * coc;
      float a = float( i ) * 2.39996323 + phi;
      vec2 suv = uv + vec2( cos( a ), sin( a ) ) * r * uTexel;
      float w = smoothstep( r - 1.0, r + 1.0, cocAt( suv ) + 0.5 );
      col += texture2D( tColor, suv ).rgb * w;
      wsum += w;
    }
    col /= wsum;
  }
  col *= uExposure;
  col = ( col * ( 2.51 * col + 0.03 ) ) / ( col * ( 2.43 * col + 0.59 ) + 0.14 );
  float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  col = mix( vec3( l ), col, uSat );
  col = ( col - 0.42 ) * uContrast + 0.42;
  col *= uTint;
  vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 0.86 );
  float v = smoothstep( 0.82, 0.25, length( q ) * 1.25 );
  col *= mix( 1.0 - uVignette, 1.0, v );
  col = mix( col, vec3( 0.55, 0.06, 0.04 ), uHurt * ( 1.0 - v ) );
  col = pow( max( col, 0.0 ), vec3( 1.0 / 2.2 ) );
  col += ( ign( gl_FragCoord.xy + fract( uTime ) * 61.0 ) - 0.5 ) * 0.028;
  col *= uFade;
  gl_FragColor = vec4( col, 1.0 );
}`;

export class Post {
  constructor(renderer, { samples = 4, hdr = true } = {}) {
    this.renderer = renderer;
    this.samples = samples;
    this.hdr = hdr;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.uniforms = {
      tColor: { value: null },
      tDepth: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 1 },
      uFar: { value: 200 },
      uFocus: { value: 40 },
      uAperture: { value: 0.4 },
      uMaxCoc: { value: 6 },
      uDof: { value: 1 },
      uTime: { value: 0 },
      uExposure: { value: 1.0 },
      uSat: { value: 1.12 },
      uContrast: { value: 1.06 },
      uTint: { value: new THREE.Vector3(1.03, 1.0, 0.93) },
      uVignette: { value: 0.5 },
      uShake: { value: new THREE.Vector2() },
      uHurt: { value: 0 },
      uFade: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
    const tri = new THREE.Mesh(geo, mat);
    tri.frustumCulled = false;
    this.scene.add(tri);
    this.rt = null;
    this.w = this.h = 0;
  }

  setSize(w, h) {
    w = Math.max(2, Math.floor(w));
    h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    if (this.rt) {
      this.rt.depthTexture?.dispose();
      this.rt.dispose();
    }
    const depthTexture = new THREE.DepthTexture(w, h);
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: this.samples,
      depthBuffer: true,
      depthTexture,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.uniforms.tColor.value = this.rt.texture;
    this.uniforms.tDepth.value = depthTexture;
    this.uniforms.uTexel.value.set(1 / w, 1 / h);
    // 模糊半径按 1080p 标定
    this.uniforms.uMaxCoc.value = 6.5 * (h / 1080);
    this.uniforms.uAperture.value = 0.4 * (h / 1080);
  }

  render(scene, camera, time) {
    const r = this.renderer, u = this.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uTime.value = time;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.scene, this.cam);
  }
}
