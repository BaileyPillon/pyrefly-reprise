/**
 * Authentic 3D Final Fantasy X "Listen to my story..." Zanarkand Ruins Campfire Vista
 * (`src/engine/spira3d/ZanarkandCampfireBackdrop.ts`).
 *
 * Release 92 10x Hero Environment Overhaul:
 *  - Real-time 2048x2048 PCFSoftShadowMap Firelight & Moonlight shadows (`bias: -0.0005`,
 *    `normalBias: 0.03`) casting dancing shadows from all 7 Guardians, Brotherhood, Auron's
 *    Katana, Yuna's Staff, ruined stone blocks, hearth rocks, and charred firelogs
 *  - Volumetric 9-ribbon multi-layered procedural turbulent GLSL campfire flames (warm white-gold
 *    core -> vivid tangerine -> smoky crimson tips with smooth alpha taper, ZERO HDR whiteout!)
 *    nestled over glowing cracked charred firelogs, 3D pulsing crimson-orange coal ember bed,
 *    weathered hearth stones, rising spiral sparks, and twilight atmospheric valley mist
 *  - Distant Ruined Zanarkand Skyline Silhouettes: weathered ruined blitz-stadium arches,
 *    shattered skyscraper spires, and drifting violet-amber sunset twilight clouds
 *  - Real Square Enix FFX HD Zanarkand Ruins Campfire stage (`stage-zkrn00.glb`), signature
 *    weapons, and ALL 7 Guardians breathing quietly around the hearth
 */

import {
  AdditiveBlending,
  AnimationMixer,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { fetchGlb } from '../lake3d/load.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { computePosedBox } from './Spira3dStage.ts';
import { patchBrotherhoodWater, patchSpiraPbr, SpiraStudioEnv, updateBrotherhoodWater } from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraLivingWorld } from './SpiraLivingWorld.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, createVolumetricShafts } from './SpiraSkyDomes.ts';
import { patchSpiraStagePbr, updateSpiraStageTime } from './SpiraStageLook.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Procedural charred firelog bark albedo + incandescent cracked ember emissive map. */
function makeCharredBarkTextures(): { map: CanvasTexture; emissiveMap: CanvasTexture } {
  const size = 256;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctxA = cMap.getContext('2d');

  const cEm = document.createElement('canvas');
  cEm.width = size;
  cEm.height = size;
  const ctxE = cEm.getContext('2d');

  const rnd = mulberry32(92044);
  if (ctxA && ctxE) {
    // Dark charred wood grain base
    ctxA.fillStyle = '#18110e';
    ctxA.fillRect(0, 0, size, size);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    // Longitudinal bark ridges + charred ash streaks
    for (let i = 0; i < 160; i++) {
      const x = rnd() * size;
      const w = 1.5 + rnd() * 5.5;
      const shade = Math.floor(14 + rnd() * 24);
      ctxA.fillStyle = `rgb(${shade + 5}, ${shade}, ${Math.max(8, shade - 3)})`;
      ctxA.fillRect(x, 0, w, size);
    }

    // Glowing cracked charcoal fissure grid concentrated toward the hot end of each log
    for (let i = 0; i < 85; i++) {
      const cx = rnd() * size;
      const cy = size * (0.28 + rnd() * 0.72);
      const len = 10 + rnd() * 34;
      const thick = 1.2 + rnd() * 2.6;
      const heat = Math.max(0, (cy / size - 0.22) / 0.78);
      if (heat <= 0.05) continue;

      ctxE.strokeStyle =
        heat > 0.65
          ? `rgba(255, 148, 34, ${(0.55 + rnd() * 0.45) * heat})`
          : `rgba(218, 52, 12, ${(0.45 + rnd() * 0.45) * heat})`;
      ctxE.lineWidth = thick;
      ctxE.beginPath();
      ctxE.moveTo(cx, cy);
      ctxE.lineTo(cx + (rnd() - 0.5) * 14, cy + (rnd() - 0.5) * len);
      ctxE.stroke();
    }

    // Soft radial coal-heat bleed at the fire-facing tip
    const grad = ctxE.createLinearGradient(0, size * 0.35, 0, size);
    grad.addColorStop(0.0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.55, 'rgba(180,38,8,0.34)');
    grad.addColorStop(1.0, 'rgba(255,112,24,0.68)');
    ctxE.fillStyle = grad;
    ctxE.fillRect(0, 0, size, size);
  }

  const map = new CanvasTexture(cMap);
  map.colorSpace = SRGBColorSpace;
  const emissiveMap = new CanvasTexture(cEm);
  emissiveMap.colorSpace = SRGBColorSpace;
  return { map, emissiveMap };
}

/** Soft additive ground fire-glow pool under the campfire & weapons (controlled for 16-bit HDR). */
function makeFireGlowTexture(): CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx);
    g.addColorStop(0.0, 'rgba(255, 148, 52, 0.54)');
    g.addColorStop(0.45, 'rgba(236, 86, 22, 0.22)');
    g.addColorStop(1.0, 'rgba(180, 44, 10, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Custom GLSL Shaders — Volumetric Flames, Pulsing Ember Bed, Skyline & Mist
// ---------------------------------------------------------------------------

const VOLUMETRIC_FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uCurl;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 p = position;
    float h = clamp(uv.y, 0.0, 1.0);
    // Organic turbulent flame ribbon taper + curling convective twist
    float pinch = 1.0 - pow(h, 0.85) * 0.72;
    float swayX = sin(uTime * 7.2 + h * 5.8 + uPhase) * 0.14 * h + sin(uTime * 12.6 + h * 9.0 + uPhase * 1.4) * 0.04 * h;
    float swayZ = cos(uTime * 6.4 + h * 4.9 + uPhase * 1.2) * 0.11 * h;
    float twist = sin(h * 3.14159 + uTime * 3.6 + uPhase) * uCurl * h;
    float ct = cos(twist);
    float st = sin(twist);
    float bx = p.x * pinch;
    float bz = p.z;
    p.x = bx * ct - bz * st + swayX;
    p.z = bx * st + bz * ct + swayZ;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const VOLUMETRIC_FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uLayerKind; // 0 = smoky crimson outer veil, 1 = mid tangerine ribbon, 2 = hot white-gold core
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  float fHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float fNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
      mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fFbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * fNoise(p);
      p = rot * p * 2.08 + vec2(2.7, 1.9);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float h = vUv.y;

    // Multi-octave upward-advecting turbulent flame tongues
    float speed = uLayerKind > 1.5 ? 4.4 : (uLayerKind > 0.5 ? 3.8 : 3.1);
    vec2 nUv = vec2(vUv.x * 3.6 + uPhase * 0.7, h * 4.4 - uTime * speed);
    float warp = fFbm(nUv * 1.25 + vec2(0.0, -uTime * 1.6)) - 0.5;
    float turb1 = fFbm(nUv + vec2(warp * 0.85, 0.0));
    float turb2 = fFbm(nUv * 2.25 - vec2(warp * 0.5, uTime * 2.6));
    float turb = turb1 * 0.64 + turb2 * 0.36;

    float baseWidth = uLayerKind > 1.5 ? 0.64 : (uLayerKind > 0.5 ? 0.84 : 0.96);
    float width = (baseWidth - h * 0.72) * (0.68 + 0.62 * turb);
    float edge = 1.0 - smoothstep(width * 0.22, max(0.06, width), cx);
    float lick = smoothstep(0.16 + h * 0.54, 0.78, turb);
    float vert = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.42, 0.98, h));
    float viewSoft = 0.58 + 0.42 * pow(clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0), 0.7);
    float mask = clamp(edge * vert * (0.38 + 0.92 * lick) * viewSoft, 0.0, 1.0);
    if (mask < 0.025) discard;

    // 16-bit HDR balanced thermal ramp: smoky crimson tips -> vivid tangerine -> warm white-gold core (ZERO whiteout!)
    vec3 smokyCrimson = vec3(0.42, 0.045, 0.014);
    vec3 deepEmber = vec3(0.76, 0.14, 0.025);
    vec3 vividTangerine = vec3(0.98, 0.44, 0.065);
    vec3 warmWhiteGold = vec3(1.10, 0.88, 0.54);

    float temp = clamp(mask * (1.12 - h * 0.78) + turb2 * 0.18, 0.0, 1.0);
    vec3 col = mix(smokyCrimson, deepEmber, smoothstep(0.04, 0.34, temp));
    col = mix(col, vividTangerine, smoothstep(0.28, 0.68, temp));
    col = mix(col, warmWhiteGold, smoothstep(0.66, 0.98, temp));

    if (uLayerKind < 0.5) {
      // Outer smoky-crimson normal-blended veil gives dark warm volume & crisp tips
      vec3 smokeTip = mix(vec3(0.14, 0.04, 0.03), col, smoothstep(0.08, 0.52, temp));
      gl_FragColor = vec4(smokeTip * 0.92, clamp(mask * 0.64, 0.0, 0.66));
    } else if (uLayerKind < 1.5) {
      // Mid primary tangerine-gold additive flame tongues
      gl_FragColor = vec4(col * 0.94, clamp(mask * 0.56, 0.0, 0.58));
    } else {
      // Inner hot white-gold campfire heart
      vec3 coreCol = mix(vividTangerine, warmWhiteGold, smoothstep(0.22, 0.85, temp));
      gl_FragColor = vec4(coreCol * 1.02, clamp(mask * 0.62, 0.0, 0.64));
    }
  }
`;

const EMBER_BED_VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vHeight;
  void main() {
    vUv = uv;
    vHeight = position.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EMBER_BED_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFlicker;
  varying vec2 vUv;
  varying float vHeight;

  float eHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float eNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(eHash(i), eHash(i + vec2(1.0, 0.0)), u.x),
      mix(eHash(i + vec2(0.0, 1.0)), eHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float eFbm(vec2 p) {
    float v = 0.0; float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * eNoise(p);
      p = p * 2.12 + vec2(1.9, 3.3);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float r = length(centered);
    if (r > 1.0) discard;

    // Breathing glowing coal bed with dark charred ash crust cracking open into incandescent orange fissures
    float radialHeat = 1.0 - smoothstep(0.14, 0.96, r);
    float crust = eFbm(centered * 6.5);
    float cracks = smoothstep(0.38, 0.72, 1.0 - abs(eFbm(centered * 9.5 + vec2(uTime * 0.06, -uTime * 0.04)) * 2.0 - 1.0));
    float breath = 0.76 + 0.24 * sin(uTime * 2.6 + crust * 6.2831) * uFlicker;
    float glow = clamp((radialHeat * 0.75 + cracks * 0.65 * radialHeat) * breath, 0.0, 1.0);

    vec3 ashChar = vec3(0.055, 0.036, 0.034);
    vec3 crimsonCoal = vec3(0.68, 0.11, 0.02);
    vec3 orangeEmber = vec3(1.04, 0.44, 0.07);
    vec3 goldHeart = vec3(1.12, 0.84, 0.42);

    vec3 col = mix(ashChar, crimsonCoal, smoothstep(0.10, 0.44, glow));
    col = mix(col, orangeEmber, smoothstep(0.42, 0.76, glow));
    col = mix(col, goldHeart, smoothstep(0.78, 1.0, glow));

    float edgeAlpha = 1.0 - smoothstep(0.76, 1.0, r);
    gl_FragColor = vec4(col, edgeAlpha);
  }
`;

const COAL_CHUNK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    float pulse = 0.65 + 0.35 * sin(uTime * 3.1 + uPhase);
    float seam = smoothstep(0.24, 0.78, sin(vUv.x * 16.0 + uPhase) * cos(vUv.y * 14.0 - uPhase) * 0.5 + 0.5);
    vec3 charCol = vec3(0.06, 0.035, 0.03);
    vec3 hotCol = mix(vec3(0.78, 0.16, 0.02), vec3(1.08, 0.58, 0.14), pulse);
    vec3 col = mix(charCol, hotCol, seam * (0.55 + 0.45 * pulse));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const EMBER_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aSeed;
  varying float vAlpha;
  varying float vLife;
  void main() {
    float duration = 3.6 + aSeed.x * 2.4;
    float t = mod(uTime * (0.58 + aSeed.x * 0.52) + aSeed.y * duration, duration);
    float life = t / duration;
    vec3 p = position;
    // Helical rising spiral spark stream curling upward on convective campfire draft
    float spiralAng = aSeed.z * 6.2831853 + life * (4.2 + aSeed.x * 3.4) + uTime * 0.65;
    float spiralR = (0.10 + aSeed.x * 0.34) * (1.0 + life * 2.25);
    p.x += cos(spiralAng) * spiralR + sin(uTime * 1.4 + aSeed.z * 9.0) * 0.16 * life;
    p.z += sin(spiralAng) * spiralR + cos(uTime * 1.2 + aSeed.x * 8.0) * 0.14 * life;
    p.y += pow(life, 0.88) * (4.4 + aSeed.x * 2.8);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.65 + 0.35 * sin(uTime * (8.5 + aSeed.x * 6.0) + aSeed.z * 32.0);
    gl_PointSize = clamp((15.0 + aSeed.x * 16.0) * (1.0 - life * 0.45) / max(1.0, -mv.z), 1.8, 5.8);
    vAlpha = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.64, 1.0, life)) * tw;
    vLife = life;
  }
`;

const EMBER_FRAG = /* glsl */ `
  varying float vAlpha;
  varying float vLife;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = smoothstep(0.5, 0.04, d);
    // Warm golden-white spark near fire cooling to vivid orange & smoky crimson as it rises
    vec3 hotSpark = vec3(1.08, 0.84, 0.42);
    vec3 midSpark = vec3(1.0, 0.48, 0.10);
    vec3 coolSpark = vec3(0.76, 0.16, 0.04);
    vec3 col = mix(hotSpark, midSpark, smoothstep(0.0, 0.45, vLife));
    col = mix(col, coolSpark, smoothstep(0.45, 0.95, vLife));
    gl_FragColor = vec4(col, glow * vAlpha * 0.92);
  }
`;

const HEAT_SHIMMER_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uTime * 3.8 + uv.y * 5.2) * 0.085 * uv.y;
    p.x += sway;
    p.z += cos(uTime * 3.1 + uv.y * 4.4) * 0.06 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const HEAT_SHIMMER_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float hHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hHash(i), hHash(i + vec2(1.0, 0.0)), u.x), mix(hHash(i + vec2(0.0, 1.0)), hHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float radial = 1.0 - smoothstep(0.1, 0.96, cx);
    float vert = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float w1 = hNoise(vec2(vUv.x * 5.0, vUv.y * 4.5 - uTime * 2.4));
    float w2 = hNoise(vec2(vUv.x * 9.5 + 2.1, vUv.y * 8.0 - uTime * 3.6));
    float wisp = smoothstep(0.32, 0.86, w1 * 0.6 + w2 * 0.4);
    float alpha = radial * vert * wisp * 0.20;
    if (alpha < 0.008) discard;
    vec3 col = mix(vec3(0.95, 0.48, 0.14), vec3(1.0, 0.80, 0.48), w2);
    gl_FragColor = vec4(col, alpha);
  }
`;

const ZANARKAND_SKYLINE_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ZANARKAND_SKYLINE_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uRimColor;
  uniform vec3 uHazeColor;
  uniform vec3 uSunDir;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    float elev = clamp((vWorldPos.y + 4.0) / 36.0, 0.0, 1.0);
    float rim = pow(1.0 - abs(dot(N, V)), 2.2) * (0.35 + 0.65 * elev);
    float sunCatch = max(dot(N, L), 0.0) * 0.42;

    vec3 col = mix(uBaseColor, uBaseColor * 1.45, elev * 0.6);
    col += uRimColor * (rim * 0.48 + sunCatch * 0.36);

    // Warm violet-amber twilight horizon haze pooling at the base of the ruined city
    float baseHaze = (1.0 - smoothstep(0.0, 0.45, elev)) * 0.62;
    col = mix(col, uHazeColor, clamp(baseHaze, 0.0, 0.78));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const TWILIGHT_VEIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TWILIGHT_VEIL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uOpacity;
  uniform vec3 uColorLow;
  uniform vec3 uColorHigh;
  varying vec2 vUv;

  float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float tNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
      mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float tFbm(vec2 p) {
    float v = 0.0; float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * tNoise(p);
      p = p * 2.04 + vec2(3.1, 2.3);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    float xFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
    float yFade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
    float n1 = tFbm(vec2(vUv.x * 4.5 + uTime * uSpeed, vUv.y * 2.6));
    float n2 = tFbm(vec2(vUv.x * 8.4 - uTime * uSpeed * 0.6, vUv.y * 4.2 + 1.5));
    float density = smoothstep(0.26, 0.84, n1 * 0.65 + n2 * 0.35);
    float alpha = xFade * yFade * density * uOpacity;
    if (alpha < 0.004) discard;
    vec3 col = mix(uColorLow, uColorHigh, smoothstep(0.15, 0.85, vUv.y + (n2 - 0.5) * 0.25));
    gl_FragColor = vec4(col, alpha);
  }
`;

export interface TitleVistaHandle {
  readonly id: 'zanarkand' | 'macalania' | 'fahrenheit';
  readonly label: string;
  readonly group: Group;
  readonly fogColor: number;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly baseCam: Vector3;
  readonly baseLook: Vector3;
  /** Optional orbit pivot for Cinema View drag-orbit (defaults to baseLook). */
  readonly orbitPivot?: Vector3;
  setPointer?(nx: number, ny: number): void;
  setFocusedSubject?(id: string | null): void;
  update(clock: number, dt: number): void;
  dispose(): void;
}

interface HeroMaterialState {
  mat: MeshStandardMaterial;
  baseEmissive: Color;
  baseIntensity: number;
}

interface CampfireHeroSlot {
  id: string;
  wrapper: Group;
  fit: Group;
  baseScale: number;
  baseYaw: number;
  x: number;
  z: number;
  radius: number;
  height: number;
  phase: number;
  headBone: Object3D | null;
  materials: HeroMaterialState[];
  focusWeight: number;
}

export function buildZanarkandCampfireVista(lowEffects = false): TitleVistaHandle {
  const group = new Group();
  group.name = 'title-vista:zanarkand-campfire';

  const charredTex = makeCharredBarkTextures();
  const fireGlowTex = makeFireGlowTexture();

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const loadedRoots: Object3D[] = [];
  const mixers: AnimationMixer[] = [];
  const heroSlots: CampfireHeroSlot[] = [];
  const coalChunkMats: ShaderMaterial[] = [];
  const veilMats: ShaderMaterial[] = [];
  let stagePivotRef: Object3D | null = null;
  let focusedSubjectId: string | null = null;
  let disposed = false;

  const shadows = new SpiraContactShadows();
  group.add(shadows.group);

  const groundRay = new Raycaster();
  const rayOrigin = new Vector3();
  const rayDown = new Vector3(0, -1, 0);
  const sampleGroundY = (x: number, z: number, fallback: number): number => {
    if (!stagePivotRef) return fallback;
    stagePivotRef.updateMatrixWorld(true);
    rayOrigin.set(x, 6.0, z);
    groundRay.set(rayOrigin, rayDown);
    const hits = groundRay.intersectObject(stagePivotRef, true);
    for (const h of hits) {
      if (h.point.y > -1.5 && h.point.y < 3.5) return h.point.y;
    }
    return fallback;
  };
  const regroundHeroes = (): void => {
    for (const h of heroSlots) {
      const gy = sampleGroundY(h.x, h.z, 0.14);
      h.wrapper.position.y = gy;
    }
  };

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // World anchor for the iconic cliffside campfire (aligned directly to real stage-zkrn00 FBXASC057_0Shape!)
  const FIRE_X = 2.4;
  const FIRE_Z = -3.6;

  // 1. Deeper Violet-Amber Zanarkand Twilight Sky Dome + Campfire Studio IBL
  const sky = createSpiraSkyDome('zanarkand-twilight', 480);
  (sky.material.uniforms['uTop']!.value as Color).setHex(0x09071a);
  (sky.material.uniforms['uMid']!.value as Color).setHex(0x21153a);
  (sky.material.uniforms['uHorizon']!.value as Color).setHex(0x6e3646);
  (sky.material.uniforms['uGlow']!.value as Color).setHex(0xdd7a3d);
  (sky.material.uniforms['uAccent']!.value as Color).setHex(0x5b3c86);
  sky.material.uniforms['uCloudStrength']!.value = 0.46;

  const campfireEnv = new SpiraStudioEnv('campfire');
  const origCampSky = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origCampSky.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    if (!campfireEnv.ready) campfireEnv.build(renderer, scene, camera);
  };
  group.add(sky.mesh);

  // Calibrated twilight moonlight + sunset horizon rim + real-time 2048x2048 PCFSoftShadowMap
  const moonKey = new DirectionalLight(0xb8d4ff, 1.48);
  moonKey.position.set(-14, 20, 14);
  moonKey.target.position.set(FIRE_X, 0.8, FIRE_Z - 1.0);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
  moonKey.shadow.camera.near = 1;
  moonKey.shadow.camera.far = 52;
  moonKey.shadow.camera.left = -10;
  moonKey.shadow.camera.right = 10;
  moonKey.shadow.camera.top = 10;
  moonKey.shadow.camera.bottom = -10;
  moonKey.shadow.bias = -0.0005;
  moonKey.shadow.normalBias = 0.03;

  const horizonRim = new DirectionalLight(0xff9c50, 1.55);
  horizonRim.position.set(16, 11, -24);
  const hemi = new HemisphereLight(0x768ad0, 0x362238, 0.90);
  group.add(moonKey, moonKey.target, horizonRim, hemi);

  // 2. Glowing 3D Coal Ember Bed, Charred Cracked Logs, Weathered Hearth Stones & 9-Ribbon Volumetric Flames
  const emberBedGeo = trackGeo(new PlaneGeometry(1.36, 1.36, 18, 18));
  // Gently mound the coal ember bed upward in the center so it has real 3D charcoal mass
  const ebPos = emberBedGeo.getAttribute('position');
  for (let i = 0; i < ebPos.count; i++) {
    const lx = ebPos.getX(i);
    const lz = ebPos.getY(i);
    const r = Math.hypot(lx, lz) / 0.68;
    const mound = Math.max(0, 1.0 - r * r) * 0.14;
    ebPos.setZ(i, mound);
  }
  emberBedGeo.computeVertexNormals();
  const emberBedMat = trackMat(
    new ShaderMaterial({
      vertexShader: EMBER_BED_VERT,
      fragmentShader: EMBER_BED_FRAG,
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: { value: 0 },
        uFlicker: { value: 1 },
      },
    }),
  );
  const coalBed = new Mesh(emberBedGeo, emberBedMat);
  coalBed.name = 'campfire:ember-bed';
  coalBed.rotation.x = -Math.PI / 2;
  coalBed.position.set(FIRE_X, 0.02, FIRE_Z);
  group.add(coalBed);

  // 3D Pulsing Crimson-Orange Coal Chunks nestled inside the glowing ember mound
  const coalChunkGeo = trackGeo(new DodecahedronGeometry(0.072, 0));
  const coalRng = mulberry32(92011);
  const coalCount = lowEffects ? 12 : 22;
  for (let i = 0; i < coalCount; i++) {
    const ang = coalRng() * Math.PI * 2;
    const rad = Math.sqrt(coalRng()) * 0.44;
    const cm = trackMat(
      new ShaderMaterial({
        vertexShader: TWILIGHT_VEIL_VERT,
        fragmentShader: COAL_CHUNK_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: i * 0.93 },
        },
      }),
    );
    coalChunkMats.push(cm);
    const chunk = new Mesh(coalChunkGeo, cm);
    chunk.position.set(
      FIRE_X + Math.cos(ang) * rad,
      0.06 + (1.0 - rad / 0.48) * 0.09,
      FIRE_Z + Math.sin(ang) * rad,
    );
    chunk.rotation.set(coalRng() * 3.1, coalRng() * 3.1, coalRng() * 3.1);
    chunk.scale.set(0.75 + coalRng() * 0.85, 0.55 + coalRng() * 0.55, 0.75 + coalRng() * 0.85);
    group.add(chunk);
  }

  // Sculpted Crossed Charred Cracked Firelogs (cast & receive real firelight shadows + glowing ember cracks!)
  const charredLogMat = trackMat(
    new MeshStandardMaterial({
      map: charredTex.map,
      emissive: new Color(0xff6b1c),
      emissiveMap: charredTex.emissiveMap,
      emissiveIntensity: 1.45,
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const logGeo = trackGeo(new CylinderGeometry(0.056, 0.072, 0.92, 9, 5));
  // Add organic gnarled bark surface displacement to the log geometry
  const lPos = logGeo.getAttribute('position');
  for (let i = 0; i < lPos.count; i++) {
    const vx = lPos.getX(i);
    const vy = lPos.getY(i);
    const vz = lPos.getZ(i);
    const bump = 1.0 + Math.sin(vy * 14.0 + Math.atan2(vz, vx) * 4.0) * 0.09;
    lPos.setXYZ(i, vx * bump, vy, vz * bump);
  }
  logGeo.computeVertexNormals();

  const logPlacements: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [0.0, 0.22, 0.14, 0.92, 0.24, 0.42],
    [1.08, 0.24, 0.12, 0.88, 0.28, -0.36],
    [2.15, 0.20, 0.15, 0.96, 0.22, 0.34],
    [3.22, 0.25, 0.13, 0.86, 0.30, -0.38],
    [4.28, 0.21, 0.16, 0.94, 0.24, 0.36],
    [5.35, 0.23, 0.12, 0.90, 0.26, -0.32],
  ];
  for (let i = 0; i < logPlacements.length; i++) {
    const [ang, dist, y, lenScale, tiltIn, roll] = logPlacements[i]!;
    const log = new Mesh(logGeo, charredLogMat);
    log.name = `campfire:charred-log-${i}`;
    log.position.set(FIRE_X + Math.cos(ang) * dist, y, FIRE_Z + Math.sin(ang) * dist);
    log.rotation.set(Math.PI * 0.5 - tiltIn, -ang + Math.PI * 0.5, roll);
    log.scale.set(1, lenScale, 1);
    log.castShadow = true;
    log.receiveShadow = true;
    group.add(log);
  }

  // Ring of Craggy Weathered Volcanic Zanarkand Hearth Rocks around the firepit (cast radial firelight shadows!)
  const makeCraggyRockGeometry = (seed: number, radius: number): BufferGeometry => {
    const geo = new DodecahedronGeometry(radius, 1);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const len = Math.max(0.0001, Math.hypot(vx, vy, vz));
      const nx = vx / len;
      const ny = vy / len;
      const nz = vz / len;
      // Deterministic angular fracture displacement for irregular chiseled volcanic rock facets
      const f1 = Math.sin(nx * 5.2 + seed * 3.1) * Math.cos(nz * 4.7 - seed * 2.3);
      const f2 = Math.sin((ny * 6.8 + nx * 4.3) + seed * 5.7) * 0.55;
      const f3 = Math.cos(nz * 9.1 - ny * 7.4 + seed * 1.9) * 0.28;
      const disp = 0.82 + (f1 * 0.24 + f2 * 0.18 + f3 * 0.14);
      let px = vx * disp;
      let py = vy * disp;
      let pz = vz * disp;
      // Flatten underside so each rock embeds naturally into Zanarkand soil
      if (py < -radius * 0.22) {
        py = -radius * 0.22 + (py + radius * 0.22) * 0.25;
      }
      pos.setXYZ(i, px, py, pz);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const hearthRockColors = [0x26201f, 0x2e2725, 0x201b1b, 0x342c29];
  const hearthRockMats = hearthRockColors.map((hex) =>
    trackMat(
      new MeshStandardMaterial({
        color: hex,
        roughness: 0.96,
        metalness: 0.0,
        flatShading: true,
        envMapIntensity: 0.15,
      }),
    ),
  );
  const stoneRng = mulberry32(92055);
  const stoneCount = 11;
  for (let i = 0; i < stoneCount; i++) {
    const ang = (i / stoneCount) * Math.PI * 2 + (stoneRng() - 0.5) * 0.18;
    const rad = 0.64 + stoneRng() * 0.11;
    const rockGeo = trackGeo(makeCraggyRockGeometry(i * 1.73 + 0.5, 0.13 + stoneRng() * 0.035));
    const stone = new Mesh(rockGeo, hearthRockMats[i % hearthRockMats.length]!);
    stone.name = `campfire:hearth-stone-${i}`;
    stone.position.set(FIRE_X + Math.cos(ang) * rad, 0.055 + stoneRng() * 0.025, FIRE_Z + Math.sin(ang) * rad);
    stone.rotation.set((stoneRng() - 0.5) * 0.55, ang + stoneRng() * 1.2, (stoneRng() - 0.5) * 0.55);
    stone.scale.set(0.92 + stoneRng() * 0.42, 0.62 + stoneRng() * 0.34, 0.84 + stoneRng() * 0.38);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  const glowPoolMat = trackMat(
    new MeshBasicMaterial({
      map: fireGlowTex,
      transparent: true,
      opacity: 0.56,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const glowPool = new Mesh(trackGeo(new PlaneGeometry(4.8, 4.8)), glowPoolMat);
  glowPool.rotation.x = -Math.PI / 2;
  glowPool.position.set(FIRE_X, -0.04, FIRE_Z);
  group.add(glowPool);

  // Volumetric 9-Ribbon Multi-Layered Procedural Turbulent GLSL Flame Tongues (ZERO HDR whiteout!)
  const flameGeo = trackGeo(new PlaneGeometry(1.02, 1.62, 8, 18));
  const flameMats: ShaderMaterial[] = [];
  const flameSpecs: ReadonlyArray<{ kind: 0 | 1 | 2; radius: number; y: number; yaw: number; scale: number; curl: number; phase: number }> = [
    // Layer 0: Outer smoky-crimson normal-blended flame veil (3 wide tongues)
    { kind: 0, radius: 0.16, y: 0.64, yaw: 0.2, scale: 1.06, curl: 0.24, phase: 0.4 },
    { kind: 0, radius: 0.16, y: 0.60, yaw: 1.25, scale: 1.00, curl: -0.22, phase: 2.3 },
    { kind: 0, radius: 0.16, y: 0.62, yaw: 2.30, scale: 1.02, curl: 0.20, phase: 4.1 },
    // Layer 1: Mid primary tangerine-gold curling flame tongues (4 ribbons)
    { kind: 1, radius: 0.11, y: 0.62, yaw: 0.0, scale: 0.96, curl: 0.32, phase: 1.1 },
    { kind: 1, radius: 0.12, y: 0.58, yaw: 0.78, scale: 0.88, curl: -0.28, phase: 2.9 },
    { kind: 1, radius: 0.11, y: 0.60, yaw: 1.57, scale: 0.92, curl: 0.30, phase: 4.7 },
    { kind: 1, radius: 0.12, y: 0.56, yaw: 2.35, scale: 0.86, curl: -0.34, phase: 6.2 },
    // Layer 2: Compact inner warm white-gold flame core (2 crossed tongues)
    { kind: 2, radius: 0.03, y: 0.52, yaw: 0.45, scale: 0.72, curl: 0.18, phase: 0.8 },
    { kind: 2, radius: 0.03, y: 0.50, yaw: 2.02, scale: 0.68, curl: -0.18, phase: 3.5 },
  ];
  const activeFlameSpecs = lowEffects ? flameSpecs.filter((_, idx) => idx !== 2 && idx !== 6) : flameSpecs;
  for (let i = 0; i < activeFlameSpecs.length; i++) {
    const sp = activeFlameSpecs[i]!;
    const fm = trackMat(
      new ShaderMaterial({
        vertexShader: VOLUMETRIC_FLAME_VERT,
        fragmentShader: VOLUMETRIC_FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: sp.kind === 0 ? NormalBlending : AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: sp.phase },
          uCurl: { value: sp.curl },
          uLayerKind: { value: sp.kind },
        },
      }),
    );
    flameMats.push(fm);
    const flame = new Mesh(flameGeo, fm);
    flame.name = `campfire:volumetric-flame-${i}`;
    flame.position.set(FIRE_X + Math.cos(sp.yaw * 2.0) * sp.radius, sp.y, FIRE_Z + Math.sin(sp.yaw * 2.0) * sp.radius);
    flame.rotation.y = sp.yaw;
    flame.scale.setScalar(sp.scale);
    flame.renderOrder = sp.kind === 0 ? 5 : sp.kind === 1 ? 6 : 7;
    group.add(flame);
  }

  // Rising convective campfire heat-haze shimmer wisps directly above the flames
  const heatMat = trackMat(
    new ShaderMaterial({
      vertexShader: HEAT_SHIMMER_VERT,
      fragmentShader: HEAT_SHIMMER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  const heatGeo = trackGeo(new PlaneGeometry(1.18, 1.95, 4, 12));
  for (let i = 0; i < 2; i++) {
    const heat = new Mesh(heatGeo, heatMat);
    heat.position.set(FIRE_X, 1.58, FIRE_Z);
    heat.rotation.y = i * (Math.PI * 0.5) + 0.35;
    group.add(heat);
  }

  // Real-Time 2048x2048 PCFSoftShadowMap Flickering Hearth Light
  const fireLight = new PointLight(0xff842e, 11.4, 24, 1.42);
  fireLight.position.set(FIRE_X, 1.12, FIRE_Z);
  fireLight.castShadow = !lowEffects;
  if (!lowEffects) {
    fireLight.shadow.mapSize.set(2048, 2048);
    fireLight.shadow.camera.near = 0.22;
    fireLight.shadow.camera.far = 16;
    fireLight.shadow.bias = -0.0005;
    fireLight.shadow.normalBias = 0.03;
  }
  const cliffWarmBounce = new PointLight(0xff9c4c, 3.2, 26, 1.4);
  cliffWarmBounce.position.set(FIRE_X - 0.8, 2.3, FIRE_Z + 3.6);
  const brotherhoodGlint = new PointLight(0x6ae6ff, 3.2, 6.2, 1.5);
  brotherhoodGlint.position.set(FIRE_X + 1.15, 1.05, FIRE_Z + 0.65);
  const focusFireHighlight = new PointLight(0xff9b42, 0, 5.5, 1.45);
  focusFireHighlight.position.set(FIRE_X, 1.4, FIRE_Z);
  group.add(fireLight, cliffWarmBounce, brotherhoodGlint, focusFireHighlight);

  // Invisible low-poly raycast hit proxy material for responsive Guardian & planted weapon selection
  const hitProxyMat = trackMat(
    new MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );

  // Rising helical spiral stream of warm glowing sparks
  const sparkRng = mulberry32(92077);
  const emberCount = lowEffects ? 54 : 132;
  const ePos = new Float32Array(emberCount * 3);
  const eSeed = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    const a = sparkRng() * Math.PI * 2;
    const r = sparkRng() * 0.36;
    ePos[i * 3] = FIRE_X + Math.cos(a) * r;
    ePos[i * 3 + 1] = 0.28;
    ePos[i * 3 + 2] = FIRE_Z + Math.sin(a) * r;
    eSeed[i * 3] = sparkRng();
    eSeed[i * 3 + 1] = sparkRng();
    eSeed[i * 3 + 2] = sparkRng();
  }
  const emberGeo = trackGeo(new BufferGeometry());
  emberGeo.setAttribute('position', new BufferAttribute(ePos, 3));
  emberGeo.setAttribute('aSeed', new BufferAttribute(eSeed, 3));
  const emberMat = trackMat(
    new ShaderMaterial({
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  const embers = new Points(emberGeo, emberMat);
  embers.name = 'campfire:rising-spiral-sparks';
  embers.frustumCulled = false;
  group.add(embers);

  // 2a. Distant Ruined Zanarkand Skyline Silhouettes (Blitz-Stadium Arches, Shattered Spires & Twilight Clouds)
  const skylineGroup = new Group();
  skylineGroup.name = 'zanarkand:ruined-skyline';
  const skylineSunDir = new Vector3(0.42, 0.26, -0.86).normalize();
  const skylineNearMat = trackMat(
    new ShaderMaterial({
      vertexShader: ZANARKAND_SKYLINE_VERT,
      fragmentShader: ZANARKAND_SKYLINE_FRAG,
      side: DoubleSide,
      uniforms: {
        uBaseColor: { value: new Color(0x161026) },
        uRimColor: { value: new Color(0xd87948) },
        uHazeColor: { value: new Color(0x3a2244) },
        uSunDir: { value: skylineSunDir.clone() },
      },
    }),
  );
  const skylineFarMat = trackMat(
    new ShaderMaterial({
      vertexShader: ZANARKAND_SKYLINE_VERT,
      fragmentShader: ZANARKAND_SKYLINE_FRAG,
      side: DoubleSide,
      uniforms: {
        uBaseColor: { value: new Color(0x201534) },
        uRimColor: { value: new Color(0xe48952) },
        uHazeColor: { value: new Color(0x4b2a4d) },
        uSunDir: { value: skylineSunDir.clone() },
      },
    }),
  );

  // Iconic Colossal Ruined Zanarkand Blitz-Stadium Arches framing the twilight horizon
  const buildRuinedBlitzArch = (x: number, y: number, z: number, radius: number, arcRad: number, yaw: number, tiltZ: number, mat: ShaderMaterial): void => {
    const ag = new Group();
    ag.position.set(x, y, z);
    ag.rotation.y = yaw;
    ag.rotation.z = tiltZ;

    // Shattered primary outer stadium arch ring
    const outerArch = new Mesh(trackGeo(new TorusGeometry(radius, radius * 0.068, 8, 36, arcRad)), mat);
    ag.add(outerArch);
    // Secondary inner broken ring rib
    const innerArch = new Mesh(trackGeo(new TorusGeometry(radius * 0.84, radius * 0.036, 6, 28, arcRad * 0.82)), mat);
    innerArch.rotation.z = 0.14;
    ag.add(innerArch);

    // Radial structural stadium rib struts connecting inner & outer arches
    const ribCount = 6;
    const ribGeo = trackGeo(new BoxGeometry(radius * 0.045, radius * 0.22, radius * 0.055));
    for (let i = 1; i <= ribCount; i++) {
      const a = (i / (ribCount + 1)) * arcRad * 0.84 + 0.08;
      const rib = new Mesh(ribGeo, mat);
      rib.position.set(Math.cos(a) * radius * 0.92, Math.sin(a) * radius * 0.92, 0);
      rib.rotation.z = a - Math.PI * 0.5;
      ag.add(rib);
    }

    // Slanted buttress legs anchoring the shattered stadium into the canyon mist
    const legGeo = trackGeo(new BoxGeometry(radius * 0.16, radius * 0.72, radius * 0.18));
    const legL = new Mesh(legGeo, mat);
    legL.position.set(radius * 0.94, -radius * 0.26, 0);
    legL.rotation.z = 0.16;
    const legR = new Mesh(legGeo, mat);
    legR.position.set(-radius * 0.82, -radius * 0.22, 0);
    legR.rotation.z = -0.22;
    ag.add(legL, legR);

    skylineGroup.add(ag);
  };

  buildRuinedBlitzArch(28, 3.0, -108, 17.5, Math.PI * 0.78, -0.24, -0.06, skylineNearMat);
  buildRuinedBlitzArch(-24, 1.5, -122, 15.0, Math.PI * 0.68, 0.32, 0.12, skylineFarMat);

  // Shattered Art-Deco / Futuristic Zanarkand Skyscraper Spires spanning the twilight horizon
  const spireSpecs: ReadonlyArray<readonly [number, number, number, number, number, boolean]> = [
    // [x, z, width, height, shatterTilt, isFar]
    [-64, -104, 7.2, 29, 0.08, false],
    [-52, -112, 6.4, 36, -0.05, true],
    [-40, -98, 5.8, 25, 0.11, false],
    [-10, -118, 6.8, 31, -0.07, true],
    [4, -114, 5.4, 24, 0.09, true],
    [14, -104, 6.2, 28, -0.04, false],
    [44, -100, 7.4, 38, 0.06, false],
    [56, -110, 6.8, 32, -0.10, true],
    [68, -96, 8.0, 27, 0.08, false],
    [80, -108, 7.2, 34, -0.06, true],
    [-76, -116, 8.5, 24, -0.09, true],
    [-31, -108, 4.8, 22, 0.14, false],
    [35, -116, 5.6, 30, -0.08, true],
    [22, -124, 6.4, 35, 0.05, true],
  ];
  const unitBoxGeo = trackGeo(new BoxGeometry(1, 1, 1));
  const spireTipGeo = trackGeo(new CylinderGeometry(0.06, 0.36, 1, 5));
  for (let i = 0; i < spireSpecs.length; i++) {
    const [sx, sz, sw, sh, tilt, isFar] = spireSpecs[i]!;
    const mat = isFar ? skylineFarMat : skylineNearMat;
    const tower = new Group();
    tower.position.set(sx, -5.0, sz);

    // Lower monolithic tower base
    const baseBody = new Mesh(unitBoxGeo, mat);
    baseBody.scale.set(sw, sh * 0.62, sw * 0.85);
    baseBody.position.y = sh * 0.31;
    tower.add(baseBody);

    // Stepped upper setback tier with jagged shattered angle
    const upperTier = new Mesh(unitBoxGeo, mat);
    upperTier.scale.set(sw * 0.66, sh * 0.36, sw * 0.62);
    upperTier.position.set((i % 2 === 0 ? 1 : -1) * sw * 0.10, sh * 0.72, 0);
    upperTier.rotation.z = tilt;
    tower.add(upperTier);

    // Broken antenna spire needle rising from the shattered crown
    const needle = new Mesh(spireTipGeo, mat);
    needle.scale.set(sw * 0.24, sh * 0.28, sw * 0.24);
    needle.position.set((i % 2 === 0 ? -1 : 1) * sw * 0.14, sh * 0.96, 0);
    needle.rotation.z = tilt * 1.4;
    tower.add(needle);

    skylineGroup.add(tower);
  }

  // Drifting Twilight Sunset Clouds + Subtle Atmospheric Valley Mist behind the Guardians
  const veilSpecs: ReadonlyArray<{ x: number; y: number; z: number; w: number; h: number; speed: number; opacity: number; lowHex: number; highHex: number }> = [
    // Subtle twilight valley mist behind the 7 Guardians
    { x: FIRE_X + 1.5, y: 1.6, z: FIRE_Z - 7.8, w: 28, h: 4.8, speed: 0.014, opacity: 0.16, lowHex: 0x5c3648, highHex: 0x302246 },
    { x: FIRE_X + 4.0, y: 2.8, z: FIRE_Z - 16.0, w: 46, h: 7.4, speed: -0.010, opacity: 0.19, lowHex: 0x6e3a46, highHex: 0x2c1d42 },
    // High-altitude drifting violet-amber twilight clouds framing the ruined Zanarkand skyline
    { x: 12, y: 22, z: -130, w: 220, h: 28, speed: 0.006, opacity: 0.34, lowHex: 0xd47144, highHex: 0x3b2358 },
    { x: -16, y: 31, z: -148, w: 260, h: 34, speed: -0.004, opacity: 0.28, lowHex: 0xb45c4c, highHex: 0x261844 },
  ];
  for (let i = 0; i < veilSpecs.length; i++) {
    const vs = veilSpecs[i]!;
    const vm = trackMat(
      new ShaderMaterial({
        vertexShader: TWILIGHT_VEIL_VERT,
        fragmentShader: TWILIGHT_VEIL_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: vs.speed },
          uOpacity: { value: vs.opacity },
          uColorLow: { value: new Color(vs.lowHex) },
          uColorHigh: { value: new Color(vs.highHex) },
        },
      }),
    );
    veilMats.push(vm);
    const veil = new Mesh(trackGeo(new PlaneGeometry(vs.w, vs.h)), vm);
    veil.name = `zanarkand:twilight-veil-${i}`;
    veil.position.set(vs.x, vs.y, vs.z);
    veil.renderOrder = 3;
    skylineGroup.add(veil);
  }
  group.add(skylineGroup);

  // 2b. Yuna's Iconic Besaid Summoner Staff (sculpted PBR rosewood shaft, hammered gold crescent head & Fayth crystal orb)
  const yunaStaff = new Group();
  yunaStaff.name = 'spira:yuna-summoner-staff';
  const staffWoodMat = trackMat(
    new MeshStandardMaterial({ color: 0x4b2a1c, roughness: 0.68, metalness: 0.02 }),
  );
  const staffGoldMat = trackMat(
    new MeshStandardMaterial({
      color: 0xe8c474,
      roughness: 0.24,
      metalness: 0.88,
      emissive: 0x3a2409,
      emissiveIntensity: 0.45,
    }),
  );
  const staffSilkMat = trackMat(
    new MeshStandardMaterial({ color: 0xd94b6b, roughness: 0.92, metalness: 0.0, side: DoubleSide }),
  );
  const staffOrbMat = trackMat(
    new MeshStandardMaterial({
      color: 0x7ef2ff,
      roughness: 0.14,
      metalness: 0.15,
      emissive: 0x40d8ff,
      emissiveIntensity: 1.25,
    }),
  );
  patchSpiraPbr(staffWoodMat, { biome: 'campfire', role: 'hero', surface: 'leather', hasAuthoredPbr: true });
  patchSpiraPbr(staffGoldMat, { biome: 'campfire', role: 'hero', surface: 'metal', hasAuthoredPbr: true });
  patchSpiraPbr(staffSilkMat, { biome: 'campfire', role: 'hero', surface: 'cloth', hasAuthoredPbr: true });

  const addStaffPart = (geo: BufferGeometry, mat: MeshStandardMaterial, pos: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]): Mesh => {
    const m = new Mesh(trackGeo(geo), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    yunaStaff.add(m);
    return m;
  };
  addStaffPart(new CylinderGeometry(0.022, 0.017, 1.56, 14), staffWoodMat, [0, 0.78, 0]);
  addStaffPart(new CylinderGeometry(0.026, 0.026, 0.22, 14), staffSilkMat, [0, 0.96, 0]);
  addStaffPart(new TorusGeometry(0.032, 0.0085, 10, 20), staffGoldMat, [0, 1.08, 0], [Math.PI / 2, 0, 0]);
  addStaffPart(new TorusGeometry(0.034, 0.009, 10, 20), staffGoldMat, [0, 1.44, 0], [Math.PI / 2, 0, 0]);
  addStaffPart(new CylinderGeometry(0.068, 0.026, 0.12, 16), staffGoldMat, [0, 1.52, 0]);
  addStaffPart(new TorusGeometry(0.135, 0.018, 12, 28, Math.PI * 1.42), staffGoldMat, [0.015, 1.67, 0], [0, 0, -Math.PI * 0.22]);
  addStaffPart(new TorusGeometry(0.072, 0.011, 10, 22, Math.PI * 1.3), staffGoldMat, [-0.07, 1.77, 0], [0, 0, Math.PI * 0.52]);
  addStaffPart(new OctahedronGeometry(0.052, 1), staffOrbMat, [0.015, 1.68, 0], [0.25, 0.4, 0.15]);
  addStaffPart(new SphereGeometry(0.028, 12, 12), staffGoldMat, [0.135, 1.76, 0]);
  addStaffPart(new PlaneGeometry(0.055, 0.34, 2, 6), staffSilkMat, [-0.04, 1.32, 0.015], [0.08, 0.35, 0.24]);
  addStaffPart(new PlaneGeometry(0.042, 0.28, 2, 6), staffSilkMat, [0.035, 1.34, -0.015], [-0.06, -0.25, -0.20]);

  yunaStaff.position.set(FIRE_X + 0.42, 0.14, FIRE_Z - 0.48);
  yunaStaff.rotation.set(0.05, -0.45, 0.12);
  yunaStaff.userData['campfireFocusId'] = 'staff';
  const staffHitProxy = new Mesh(trackGeo(new CylinderGeometry(0.15, 0.14, 1.78, 8)), hitProxyMat);
  staffHitProxy.position.set(0, 0.9, 0);
  staffHitProxy.userData['campfireFocusId'] = 'staff';
  staffHitProxy.userData['campfireHitProxy'] = true;
  yunaStaff.add(staffHitProxy);
  group.add(yunaStaff);

  // 3. Stream Real Square Enix FFX HD Zanarkand Ruins Stage + Weapons + ALL 7 Guardians IN PARALLEL!
  const base = spiraBaseUrl();
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();

    // 3a. Real FFX HD Zanarkand Ruins Campfire Stage (`stage-zkrn00.glb`)
    const loadStage = async (): Promise<void> => {
      const stageBytes = await fetchGlb(`${base}models-exp/spira-stages/stage-zkrn00.glb`);
      if (!stageBytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(stageBytes, '');
        if (disposed) return;
        const root = gltf.scene;
        root.name = 'ffx-hd:stage-zkrn00';
        root.rotation.x = Math.PI;
        const ffxSky = root.getObjectByName('sky');
        if (ffxSky) ffxSky.visible = false;

        root.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.frustumCulled = false;
          m.receiveShadow = true;
          // Enable real-time castShadow on ruined stone blocks, pillars & masonry props for dancing firelight shadows!
          m.castShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              // Keep Zanarkand hillside dirt & ruined masonry authentically matte dusty stone (zero glossy patches!)
              if (std.normalMap) std.normalMap.anisotropy = 8;
              std.roughnessMap = null;
              std.metalnessMap = null;
              std.roughness = 0.94;
              std.metalness = 0.02;
              std.envMapIntensity = 0.22;
              std.side = DoubleSide;
              if (std.map) {
                std.map.anisotropy = 8;
                std.emissive.setRGB(0.028, 0.024, 0.038);
                std.emissiveMap = std.map;
                std.emissiveIntensity = 1.0;
              }
              patchSpiraStagePbr(std, 'campfire');
            }
          }
        });

        const pivot = new Group();
        pivot.name = 'ffx-hd:stage-zkrn00-pivot';
        const stageScale = 2.6;
        root.scale.setScalar(stageScale);
        root.updateMatrixWorld(true);
        const hearth = root.getObjectByName('FBXASC057_0Shape');
        if (hearth) {
          const hb = new Box3().setFromObject(hearth);
          const hc = hb.getCenter(new Vector3());
          root.position.set(-hc.x, -hb.max.y + 0.22, -hc.z);
        } else {
          root.position.set(-1.43, -0.25, -5.72);
        }
        pivot.add(root);
        pivot.position.set(FIRE_X, 0, FIRE_Z);
        pivot.rotation.y = -0.98;
        group.add(pivot);
        loadedRoots.push(pivot);
        stagePivotRef = pivot;
        regroundHeroes();
      } catch (e) {
        console.warn('[title] failed to parse stage-zkrn00.glb:', e);
      }
    };

    // 3b. Real Square Enix FFX HD Weapons beside the Campfire (Brotherhood, Auron's Katana, Wakka's Blitzball)
    const mountHdWeapon = async (
      weaponId: 'brotherhood' | 'katana' | 'blitzball',
      rel: string,
      pos: readonly [number, number, number],
      rot: readonly [number, number, number],
      scale: number,
    ): Promise<void> => {
      const bytes = await fetchGlb(`${base}${rel}`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const root = gltf.scene;
        root.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.frustumCulled = false;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              std.side = DoubleSide;
              if (std.map) std.map.anisotropy = 8;
              if (std.normalMap) std.normalMap.anisotropy = 8;
              if (std.emissiveMap) {
                std.emissive.setRGB(1, 1, 1);
                std.emissiveIntensity = 1.25;
              }
              patchSpiraPbr(std, { biome: 'campfire', role: 'hero', surface: 'weapon', hasAuthoredPbr: true });
              if (rel.includes('tidus-weapon')) patchBrotherhoodWater(std);
            }
          }
        });
        root.rotation.set(rot[0], rot[1], rot[2]);
        root.scale.setScalar(scale);

        const weaponWrapper = new Group();
        weaponWrapper.name = `campfire-weapon:${weaponId}`;
        weaponWrapper.position.set(pos[0], pos[1], pos[2]);
        weaponWrapper.userData['campfireFocusId'] = weaponId;
        weaponWrapper.add(root);

        const proxyGeo =
          weaponId === 'blitzball'
            ? trackGeo(new SphereGeometry(0.26, 10, 8))
            : trackGeo(new CylinderGeometry(0.16, 0.14, weaponId === 'katana' ? 1.38 : 1.24, 8));
        const proxy = new Mesh(proxyGeo, hitProxyMat);
        proxy.position.set(0, weaponId === 'blitzball' ? 0.06 : -0.28, 0);
        proxy.userData['campfireFocusId'] = weaponId;
        proxy.userData['campfireHitProxy'] = true;
        weaponWrapper.add(proxy);

        group.add(weaponWrapper);
        loadedRoots.push(weaponWrapper);
      } catch {
        // Non-fatal cosmetic weapon mount
      }
    };

    // 3c. Living Zanarkand Campfire Vigil: ALL 7 Square Enix FFX HD Guardians breathing quietly around the fire!
    const mountCampfireHero = async (
      id: 'tidus' | 'yuna' | 'auron' | 'wakka' | 'lulu' | 'kimahri' | 'rikku',
      x: number,
      z: number,
      yaw: number,
      targetHeight: number,
      tempo: number,
      phaseOffset: number,
      preferClip: 'victory_loop' | 'idle' = 'victory_loop',
    ): Promise<void> => {
      const bytes = await fetchGlb(`${base}models-exp/spira-hd/${id}.glb`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const body = gltf.scene;
        let headBone: Object3D | null = null;
        const heroMatSet = new Set<MeshStandardMaterial>();
        body.traverse((o) => {
          if (!headBone && /head|neck/i.test(o.name) && (o as { isBone?: boolean }).isBone) {
            headBone = o;
          }
          const m = o as Mesh;
          if (!m.isMesh) return;
          const rawMats = Array.isArray(m.material) ? m.material : [m.material];
          if (rawMats.every((mat) => /cloth_ribbon/i.test(mat?.name || ''))) {
            m.visible = false;
            return;
          }
          m.frustumCulled = false;
          m.castShadow = true;
          m.receiveShadow = true;
          for (const mat of rawMats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              std.side = DoubleSide;
              if (std.map) std.map.anisotropy = 8;
              if (std.normalMap) std.normalMap.anisotropy = 8;
              const skinBoost = /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
              patchSpiraPbr(std, { biome: 'campfire', role: 'hero', skinBoost, hasAuthoredPbr: true });
              heroMatSet.add(std);
            }
          }
        });
        const heroMaterials: HeroMaterialState[] = [...heroMatSet].map((mat) => ({
          mat,
          baseEmissive: mat.emissive.clone(),
          baseIntensity: mat.emissiveIntensity,
        }));

        let mixer: AnimationMixer | null = null;
        if (gltf.animations.length > 0) {
          mixer = new AnimationMixer(body);
          const pick =
            gltf.animations.find((c) => c.name.toLowerCase() === preferClip) ??
            gltf.animations.find((c) => /^victory_loop$/i.test(c.name)) ??
            gltf.animations.find((c) => /^idle$/i.test(c.name)) ??
            gltf.animations[0]!;
          const act = mixer.clipAction(pick);
          act.setLoop(LoopRepeat, Infinity);
          act.timeScale = tempo;
          act.play();
          mixer.update(0.15 + phaseOffset);
          mixers.push(mixer);
        }

        const box = computePosedBox(body);
        const fit = new Group();
        let baseScale = 1;
        if (!box.isEmpty()) {
          const size = box.getSize(new Vector3());
          const center = box.getCenter(new Vector3());
          baseScale = targetHeight / Math.max(size.y, 0.1);
          body.position.set(-center.x, -box.min.y, -center.z);
          fit.scale.setScalar(baseScale);
        }
        fit.add(body);

        const wrapper = new Group();
        wrapper.name = `campfire-hero:${id}`;
        wrapper.position.set(x, sampleGroundY(x, z, 0.14), z);
        wrapper.rotation.y = yaw;
        wrapper.userData['campfireFocusId'] = id;
        wrapper.add(fit);

        const hitR = id === 'kimahri' ? 0.36 : id === 'auron' ? 0.30 : 0.28;
        const heroHitProxy = new Mesh(trackGeo(new CylinderGeometry(hitR, hitR, targetHeight * 1.02, 8)), hitProxyMat);
        heroHitProxy.position.set(0, targetHeight * 0.51, 0);
        heroHitProxy.userData['campfireFocusId'] = id;
        heroHitProxy.userData['campfireHitProxy'] = true;
        wrapper.add(heroHitProxy);

        group.add(wrapper);
        loadedRoots.push(wrapper);
        heroSlots.push({
          id,
          wrapper,
          fit,
          baseScale,
          baseYaw: yaw,
          x,
          z,
          radius: id === 'kimahri' ? 0.68 : id === 'auron' ? 0.62 : 0.52,
          height: targetHeight,
          phase: phaseOffset,
          headBone,
          materials: heroMaterials,
          focusWeight: 0,
        });
        regroundHeroes();
      } catch {
        // Non-fatal cosmetic campfire vigil cast
      }
    };

    // Wave 1 (Simultaneous parallel fetch): Stage + Iconic Weapons + Lead Trio (Auron, Yuna, Tidus)
    await Promise.all([
      loadStage(),
      mountHdWeapon('brotherhood', 'models-exp/spira-hd/tidus-weapon.glb', [FIRE_X + 0.94, 0.92, FIRE_Z + 0.48], [0.06, 0.35, -Math.PI / 2 + 0.14], 0.094),
      mountHdWeapon('katana', 'models-exp/spira-hd/auron-weapon.glb', [FIRE_X - 1.10, 1.04, FIRE_Z + 0.04], [-0.06, 0.28, -Math.PI / 2 - 0.12], 0.098),
      mountHdWeapon('blitzball', 'models-exp/spira-hd/wakka-weapon.glb', [FIRE_X - 0.78, 0.17, FIRE_Z + 0.86], [0.24, 0.65, -0.18], 0.118),
      mountCampfireHero('auron', FIRE_X - 1.48, FIRE_Z - 1.05, 0.58, 1.80, 0.58, 1.5),
      mountCampfireHero('yuna', FIRE_X + 0.12, FIRE_Z - 1.58, 0.04, 1.58, 0.62, 0.8),
      mountCampfireHero('tidus', FIRE_X + 1.62, FIRE_Z - 0.72, -0.68, 1.72, 0.60, 0.0),
    ]);
    regroundHeroes();

    // Wave 2 (Seamless background arrival): Complete the Full 7-Guardian Amphitheater Semicircle
    if (!disposed && !lowEffects) {
      await Promise.all([
        mountCampfireHero('wakka', FIRE_X - 2.18, FIRE_Z - 1.72, 0.72, 1.84, 0.58, 0.4),
        mountCampfireHero('lulu', FIRE_X - 0.68, FIRE_Z - 2.28, 0.28, 1.66, 0.58, 1.1, 'idle'),
        mountCampfireHero('rikku', FIRE_X + 1.92, FIRE_Z - 1.92, -0.52, 1.54, 0.64, 1.9),
        mountCampfireHero('kimahri', FIRE_X + 2.86, FIRE_Z - 1.15, -0.92, 2.06, 0.54, 0.6),
      ]);
      regroundHeroes();
    }
  });

  // 4. Rising Golden & Cyan Spira Pyreflies + Soft Twilight Horizon Shafts
  const pyreflies = new SpiraPyreflies({
    theme: 'title',
    count: lowEffects ? 100 : 255,
    radius: 22,
    height: 11,
    minY: 0.12,
    center: [FIRE_X + 1.4, 0, FIRE_Z - 7],
    sizeScale: 1.24,
  });
  group.add(pyreflies.points);

  const shafts = createVolumetricShafts(0xffc07a, [
    { pos: [18, -4, -74], radius: 7.5, height: 36, tiltZ: -0.25, opacity: 0.065 },
  ]);
  const livingWorld = new SpiraLivingWorld({ theme: 'campfire', lowEffects });
  group.add(shafts.group, livingWorld.group);

  let vortexTargetX = FIRE_X;
  let vortexTargetY = 1.6;
  let vortexTargetZ = FIRE_Z - 0.8;
  let vortexEnergy = 0;
  let focusLightStrength = 0;
  const focusWarmColor = new Color(0xff9238);
  const scratchEmissive = new Color();
  const scratchVec = new Vector3();

  const setFocusedSubject = (id: string | null): void => {
    focusedSubjectId = id;
  };
  group.userData['campfireBackdrop'] = { setFocusedSubject };

  return {
    id: 'zanarkand',
    label: 'Zanarkand Ruins · Campfire',
    group,
    fogColor: 0x221734,
    fogNear: 58,
    fogFar: 330,
    baseCam: new Vector3(-2.15, 2.08, 3.65),
    baseLook: new Vector3(1.85, 1.05, -8.5),
    orbitPivot: new Vector3(FIRE_X, 0.95, FIRE_Z - 0.5),
    setPointer(nx: number, ny: number): void {
      vortexTargetX = FIRE_X + nx * 4.2;
      vortexTargetY = 1.65 - ny * 1.45;
      vortexTargetZ = FIRE_Z - 0.5 - ny * 1.2;
      vortexEnergy = 1.0;
    },
    setFocusedSubject,
    update(clock: number, dt: number): void {
      updateSpiraStageTime(clock);
      updateBrotherhoodWater(clock);
      sky.update(clock);
      if (vortexEnergy > 0.005) {
        vortexEnergy = Math.max(0, vortexEnergy - dt * 0.45);
      }
      pyreflies.setVortex(vortexTargetX, vortexTargetY, vortexTargetZ, vortexEnergy * 0.95);
      pyreflies.update(clock);
      shafts.update(clock);
      livingWorld.update(clock, dt);
      heatMat.uniforms['uTime']!.value = clock;
      emberMat.uniforms['uTime']!.value = clock;
      emberBedMat.uniforms['uTime']!.value = clock;
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      for (const cm of coalChunkMats) cm.uniforms['uTime']!.value = clock;
      for (const vm of veilMats) vm.uniforms['uTime']!.value = clock;
      for (const mx of mixers) mx.update(dt);

      const flicker = 0.84 + Math.sin(clock * 8.4) * 0.12 + Math.cos(clock * 13.7) * 0.07 + Math.sin(clock * 21.3) * 0.04;
      emberBedMat.uniforms['uFlicker']!.value = flicker;
      charredLogMat.emissiveIntensity = 1.15 + 0.55 * flicker;

      const focusFadeStep = 1 - Math.exp(-Math.max(dt, 0) * 5.5);
      let focusedSlot: CampfireHeroSlot | null = null;

      shadows.beginFrame();
      for (const h of heroSlots) {
        const breath = Math.sin(clock * 1.48 + h.phase * 1.95) * 0.0075;
        h.fit.scale.set(h.baseScale * (1 - breath * 0.2), h.baseScale * (1 + breath), h.baseScale * (1 - breath * 0.2));
        h.fit.rotation.z = Math.sin(clock * 0.54 + h.phase * 1.45) * 0.0085;
        h.fit.rotation.x = Math.cos(clock * 0.41 + h.phase * 1.1) * 0.0065;
        const glance = Math.sin(clock * 0.34 + h.phase * 2.3) * 0.032;
        h.wrapper.rotation.y = h.baseYaw + glance * (1 - h.focusWeight * 0.55);
        if (h.headBone) {
          h.headBone.rotation.y += Math.sin(clock * 0.46 + h.phase * 2.6) * 0.048 * (1 - h.focusWeight * 0.4);
          h.headBone.rotation.x += Math.sin(clock * 0.32 + h.phase * 1.3) * 0.02;
        }

        const isFocused = focusedSubjectId === h.id;
        if (isFocused) focusedSlot = h;
        const prevWeight = h.focusWeight;
        h.focusWeight += ((isFocused ? 1 : 0) - h.focusWeight) * focusFadeStep;
        if (h.focusWeight > 0.003 || prevWeight > 0.003) {
          const emberPulse = Math.max(0, Math.sin(clock * 5.2 + h.phase) * 0.5 + 0.5) * 0.35 + flicker * 0.65;
          const highlight = h.focusWeight * (0.02 + 0.024 * emberPulse);
          for (const ms of h.materials) {
            if (h.focusWeight <= 0.003) {
              ms.mat.emissive.copy(ms.baseEmissive);
              ms.mat.emissiveIntensity = ms.baseIntensity;
            } else {
              scratchEmissive.copy(ms.baseEmissive).lerp(focusWarmColor, Math.min(0.28, highlight * 2.0));
              ms.mat.emissive.copy(scratchEmissive);
              ms.mat.emissiveIntensity = Math.max(ms.baseIntensity, ms.baseIntensity + highlight * 0.7);
            }
          }
        }

        shadows.sync(h.id, h.wrapper.position.x, h.wrapper.position.y, h.wrapper.position.z, h.radius, 0.85);
      }
      shadows.endFrame();

      focusLightStrength += ((focusedSlot ? 1 : 0) - focusLightStrength) * focusFadeStep;
      if (focusedSlot) {
        const dx = FIRE_X - focusedSlot.wrapper.position.x;
        const dz = FIRE_Z - focusedSlot.wrapper.position.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const tx = focusedSlot.wrapper.position.x + (dx / len) * 0.82;
        const ty = focusedSlot.wrapper.position.y + focusedSlot.height * 0.72 + Math.sin(clock * 7.4) * 0.05;
        const tz = focusedSlot.wrapper.position.z + (dz / len) * 0.82;
        focusFireHighlight.position.lerp(scratchVec.set(tx, ty, tz), focusFadeStep * 1.4);
      }
      focusFireHighlight.intensity = focusLightStrength * (1.65 + 0.65 * flicker);

      fireLight.intensity = 11.4 * flicker;
      // Subtle dancing flame centroid makes sword, staff, stone & guardian shadows breathe dynamically across the ground!
      fireLight.position.set(
        FIRE_X + Math.sin(clock * 6.3) * 0.085,
        1.10 + Math.cos(clock * 9.1) * 0.065,
        FIRE_Z + Math.cos(clock * 5.7) * 0.075,
      );
      glowPoolMat.opacity = 0.48 + 0.16 * flicker;
      brotherhoodGlint.intensity = 2.6 + 0.60 * Math.sin(clock * 2.2);
    },
    dispose(): void {
      disposed = true;
      for (const mx of mixers) mx.stopAllAction();
      mixers.length = 0;
      for (const r of loadedRoots) {
        disposeSkeletonsUnder(r);
        r.removeFromParent();
      }
      loadedRoots.length = 0;
      heroSlots.length = 0;
      coalChunkMats.length = 0;
      veilMats.length = 0;
      shadows.dispose();
      livingWorld.dispose();
      pyreflies.dispose();
      shafts.dispose();
      campfireEnv.dispose();
      sky.dispose();
      charredTex.map.dispose();
      charredTex.emissiveMap.dispose();
      fireGlowTex.dispose();
      fireLight.dispose();
      cliffWarmBounce.dispose();
      brotherhoodGlint.dispose();
      focusFireHighlight.dispose();
      moonKey.dispose();
      horizonRim.dispose();
      hemi.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      delete group.userData['campfireBackdrop'];
      group.removeFromParent();
    },
  };
}
