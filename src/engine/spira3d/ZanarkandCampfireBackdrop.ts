/**
 * Authentic 3D Final Fantasy X "Listen to my story..." Zanarkand Ruins Campfire Vista
 * (`src/engine/spira3d/ZanarkandCampfireBackdrop.ts`).
 *
 * Release 93 — Photorealistic 2026 Spira 10x Breakthrough:
 *  - Seamless curved 3D UE5-grade painted Zanarkand Ruins cyclorama (`sky-zanarkand-campfire`:
 *    shattered Art-Deco glass skyscrapers, collapsed Blitzball dome glowing with cyan Fayth
 *    conduits, golden-violet volumetric sunset shafts) towering cleanly behind the hearth ridge
 *  - Sculpted 3D contoured stone ruin plateau (`PlaneGeometry(46, 36, 96, 72)`) textured with
 *    real 1024x1024 `pbr-zanarkand-stone` Albedo + Normal + Roughness PBR maps (`repeat: 8x6`,
 *    `normalScale: 1.35`, radial charred soot darkening right under the hearth pit)
 *  - High-density 60 FPS `InstancedMesh` set dressing: 160 chiseled ruined stone rubble chunks
 *    & broken fluted column fragments (`pbr-zanarkand-stone`, real-time cast & receive shadows)
 *    + 420 wind-swaying dry twilight grass tufts sprouting organically from stone cracks
 *  - Dramatic chiaroscuro lighting with roaring warm firelight (`0xff8b38`), restrained deep
 *    indigo twilight shadows, cool violet-cyan moonlight rim, 2048px `PCFShadowMap` shadows,
 *    volumetric 9-ribbon campfire flames, soft rising volumetric hearth smoke wisps, glowing
 *    charred firelogs, craggy soot-charred hearth cairn stones, all 7 Guardians & 4 weapons
 */

import {
  AdditiveBlending,
  AnimationMixer,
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
  InstancedBufferAttribute,
  InstancedMesh,
  LoopRepeat,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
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
import { createSpiraPanoramaCyclorama, createSpiraPbrMaterial } from './SpiraPbrTextures.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, createVolumetricShafts } from './SpiraSkyDomes.ts';
import { updateSpiraStageTime } from './SpiraStageLook.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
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
    ctxA.fillStyle = '#18110e';
    ctxA.fillRect(0, 0, size, size);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    for (let i = 0; i < 160; i++) {
      const x = rnd() * size;
      const w = 1.5 + rnd() * 5.5;
      const shade = Math.floor(14 + rnd() * 24);
      ctxA.fillStyle = `rgb(${shade + 5}, ${shade}, ${Math.max(8, shade - 3)})`;
      ctxA.fillRect(x, 0, w, size);
    }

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
    g.addColorStop(0.0, 'rgba(255, 142, 46, 0.50)');
    g.addColorStop(0.45, 'rgba(232, 82, 20, 0.20)');
    g.addColorStop(1.0, 'rgba(175, 40, 10, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Custom GLSL Shaders — Flames, Smoke Wisps, Ember Bed, Sparks, Grass & Mist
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
  uniform float uLayerKind;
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

    vec3 smokyCrimson = vec3(0.42, 0.045, 0.014);
    vec3 deepEmber = vec3(0.76, 0.14, 0.025);
    vec3 vividTangerine = vec3(0.98, 0.44, 0.065);
    vec3 warmWhiteGold = vec3(1.10, 0.88, 0.54);

    float temp = clamp(mask * (1.12 - h * 0.78) + turb2 * 0.18, 0.0, 1.0);
    vec3 col = mix(smokyCrimson, deepEmber, smoothstep(0.04, 0.34, temp));
    col = mix(col, vividTangerine, smoothstep(0.28, 0.68, temp));
    col = mix(col, warmWhiteGold, smoothstep(0.66, 0.98, temp));

    if (uLayerKind < 0.5) {
      vec3 smokeTip = mix(vec3(0.14, 0.04, 0.03), col, smoothstep(0.08, 0.52, temp));
      gl_FragColor = vec4(smokeTip * 0.92, clamp(mask * 0.64, 0.0, 0.66));
    } else if (uLayerKind < 1.5) {
      gl_FragColor = vec4(col * 0.94, clamp(mask * 0.56, 0.0, 0.58));
    } else {
      vec3 coreCol = mix(vividTangerine, warmWhiteGold, smoothstep(0.22, 0.85, temp));
      gl_FragColor = vec4(coreCol * 1.02, clamp(mask * 0.62, 0.0, 0.64));
    }
  }
`;

const SMOKE_WISP_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 p = position;
    float h = clamp(uv.y, 0.0, 1.0);
    // Gentle convective expansion & evening breeze drift as smoke curls upward
    float expand = 0.68 + h * 1.15;
    p.x = p.x * expand + sin(uTime * 1.25 + h * 3.8 + uPhase) * 0.28 * h + h * 0.26;
    p.z = p.z * expand + cos(uTime * 1.05 + h * 3.2 + uPhase * 1.3) * 0.22 * h;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SMOKE_WISP_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float sNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
      mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float sFbm(vec2 p) {
    float v = 0.0; float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * sNoise(p);
      p = rot * p * 2.05 + vec2(1.7, 3.1);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float h = vUv.y;
    float radial = 1.0 - smoothstep(0.08, 0.94, cx);
    float vert = smoothstep(0.0, 0.24, h) * (1.0 - smoothstep(0.46, 1.0, h));
    vec2 uv1 = vec2(vUv.x * 2.6 + uPhase, h * 3.1 - uTime * 0.46);
    float warp = sFbm(uv1 * 1.1 + vec2(0.0, -uTime * 0.22)) - 0.5;
    float billow = sFbm(uv1 + vec2(warp * 0.75, 0.0));
    float wisp = smoothstep(0.32, 0.84, billow);
    float facing = pow(clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0), 0.75);
    float alpha = radial * vert * wisp * (0.45 + 0.55 * facing) * 0.22;
    if (alpha < 0.005) discard;

    // Warm firelight underglow near flame tips fading to cool charcoal-indigo night smoke aloft
    vec3 warmLitSmoke = vec3(0.46, 0.24, 0.14);
    vec3 coolNightSmoke = vec3(0.11, 0.10, 0.16);
    vec3 col = mix(warmLitSmoke, coolNightSmoke, smoothstep(0.06, 0.62, h));
    gl_FragColor = vec4(col, alpha);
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

    float radialHeat = 1.0 - smoothstep(0.14, 0.96, r);
    float crust = eFbm(centered * 6.5);
    float cracks = smoothstep(0.38, 0.72, 1.0 - abs(eFbm(centered * 9.5 + vec2(uTime * 0.06, -uTime * 0.04)) * 2.0 - 1.0));
    float breath = 0.76 + 0.24 * sin(uTime * 2.6 + crust * 6.2831) * uFlicker;
    float glow = clamp((radialHeat * 0.75 + cracks * 0.65 * radialHeat) * breath, 0.0, 1.0);

    vec3 ashChar = vec3(0.045, 0.030, 0.028);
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
    vec3 charCol = vec3(0.05, 0.03, 0.026);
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
    float alpha = radial * vert * wisp * 0.18;
    if (alpha < 0.008) discard;
    vec3 col = mix(vec3(0.95, 0.48, 0.14), vec3(1.0, 0.80, 0.48), w2);
    gl_FragColor = vec4(col, alpha);
  }
`;

const GRASS_TUFT_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aGrassSeed;
  varying float vTip;
  varying float vWarmth;
  varying vec3 vWorldPos;

  void main() {
    vTip = clamp(uv.y, 0.0, 1.0);
    vWarmth = aGrassSeed.z;
    vec3 p = position;
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
    // Natural wind-swaying dry twilight breeze weighted quadratically toward arching blade tips
    float gust = sin(uTime * 1.75 + wp.x * 0.55 + wp.z * 0.38 + aGrassSeed.x * 6.2831853);
    float flutter = sin(uTime * 3.85 + wp.x * 1.65 - wp.z * 1.15 + aGrassSeed.x * 11.4) * 0.35;
    float bend = (gust + flutter) * 0.105 * vTip * vTip * (0.75 + 0.5 * aGrassSeed.y);
    wp.x += bend;
    wp.z += bend * 0.48;
    wp.y -= abs(bend) * 0.18 * vTip;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GRASS_TUFT_FRAG = /* glsl */ `
  uniform vec3 uFirePos;
  uniform float uFlicker;
  varying float vTip;
  varying float vWarmth;
  varying vec3 vWorldPos;

  void main() {
    // Moody twilight olive-umber (#3d3826 base -> #6d5c3b warm firelit tips, linear-calibrated for 16-bit HDR)
    vec3 rootCol = vec3(0.022, 0.020, 0.015);
    vec3 midOlive = mix(vec3(0.042, 0.036, 0.020), vec3(0.056, 0.045, 0.024), vWarmth);
    vec3 tipUmber = mix(vec3(0.112, 0.084, 0.036), vec3(0.152, 0.106, 0.044), vWarmth);

    vec3 col = mix(rootCol, midOlive, smoothstep(0.06, 0.56, vTip));
    col = mix(col, tipUmber, smoothstep(0.46, 1.0, vTip));

    // Restrained warm campfire rim glow illuminating nearby grass tips without bright straw blowout
    float dFire = length(vWorldPos.xz - uFirePos.xz);
    float fireFalloff = 1.0 / (1.0 + dFire * dFire * 0.095);
    vec3 fireRim = vec3(0.56, 0.30, 0.10) * fireFalloff * (0.28 + 0.72 * vTip) * (0.85 + 0.25 * uFlicker);

    // Subtle cool violet-indigo twilight distance fade toward the canyon drop-off
    float farFade = smoothstep(7.5, 16.5, dFire);
    vec3 twilightRim = vec3(0.14, 0.11, 0.22) * pow(vTip, 2.0) * 0.24;
    col = mix(col + fireRim + twilightRim, vec3(0.045, 0.04, 0.07), farFade * 0.58);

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
    float density = smoothstep(0.28, 0.84, n1 * 0.65 + n2 * 0.35);
    float alpha = xFade * yFade * density * uOpacity;
    if (alpha < 0.004) discard;
    vec3 col = mix(uColorLow, uColorHigh, smoothstep(0.15, 0.85, vUv.y + (n2 - 0.5) * 0.25));
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Procedural 2026 Geometry Builders — Stone Rubble, Fluted Columns, Grass
// ---------------------------------------------------------------------------

/** Deterministic sculpted stone-rubble block geometry with angular fractures & clean box UVs. */
function makeChiseledRubbleGeo(): BufferGeometry {
  const geo = new DodecahedronGeometry(0.46, 1);
  const pos = geo.getAttribute('position');
  const uvArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.max(0.0001, Math.hypot(vx, vy, vz));
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;
    // Architectural stone fracture planes (subtle blocky chiseling + weathered crags)
    const blockX = Math.sign(nx) * Math.pow(Math.abs(nx), 0.72);
    const blockY = Math.sign(ny) * Math.pow(Math.abs(ny), 0.68);
    const blockZ = Math.sign(nz) * Math.pow(Math.abs(nz), 0.72);
    const f1 = Math.sin(nx * 5.6 + 1.4) * Math.cos(nz * 4.9 - 2.1);
    const f2 = Math.cos((ny * 6.2 + nx * 4.4) + 3.2) * 0.5;
    const disp = 0.86 + f1 * 0.16 + f2 * 0.12;
    const px = blockX * 0.46 * disp * 1.18;
    let py = blockY * 0.46 * disp * 0.72;
    const pz = blockZ * 0.46 * disp * 0.96;
    if (py < -0.18) py = -0.18 + (py + 0.18) * 0.25;
    pos.setXYZ(i, px, py, pz);
    // Planar-triplanar-like UV projection for crisp stone texture detail
    uvArr[i * 2] = (px + pz * 0.55) * 0.95 + 0.5;
    uvArr[i * 2 + 1] = (py + pz * 0.35) * 0.95 + 0.5;
  }
  geo.setAttribute('uv', new BufferAttribute(uvArr, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Broken fluted Zanarkand marble/stone column drum geometry with jagged snapped crown. */
function makeFlutedColumnGeo(): BufferGeometry {
  const geo = new CylinderGeometry(0.32, 0.35, 1.35, 24, 6);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    const ang = Math.atan2(vz, vx);
    // 12 crisp classical architectural flutes carved vertically around the shaft
    const flute = r > 0.08 ? 1.0 - Math.max(0, Math.cos(ang * 12.0)) * 0.095 : 1.0;
    let px = vx * flute;
    let pz = vz * flute;
    let py = vy;
    // Jagged diagonal fracture across the broken upper end of the column
    if (vy > 0.32) {
      const topT = (vy - 0.32) / 0.36;
      const diagBreak = Math.sin(ang * 1.0 + 0.6) * 0.26 + Math.cos(ang * 3.0 - 0.4) * 0.09;
      py += diagBreak * topT;
    }
    pos.setXYZ(i, px, py, pz);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Multi-blade arching dry twilight grass tuft (5 tapered blades, 3 segments each, single draw call via InstancedMesh). */
function makeGrassTuftGeo(): BufferGeometry {
  const bladeCount = 5;
  const segs = 3;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rng = mulberry32(93088);
  let vertOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const yaw = (b / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const h = 0.17 + rng() * 0.15;
    const baseW = 0.020 + rng() * 0.012;
    const lean = 0.055 + rng() * 0.085;
    const offsetR = rng() * 0.05;
    const ox = cosY * offsetR;
    const oz = sinY * offsetR;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = baseW * (1.0 - t * 0.92);
      const arch = t * t * lean;
      const cx = ox + cosY * arch;
      const cz = oz + sinY * arch;
      const cy = t * h;
      // Perpendicular width vector
      const tx = -sinY * w;
      const tz = cosY * w;
      positions.push(cx - tx, cy, cz - tz);
      positions.push(cx + tx, cy, cz + tz);
      uvs.push(0, t, 1, t);
    }

    for (let s = 0; s < segs; s++) {
      const a = vertOffset + s * 2;
      const b0 = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b0, d, a, d, c);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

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
  const smokeMats: ShaderMaterial[] = [];
  const veilMats: ShaderMaterial[] = [];
  let focusedSubjectId: string | null = null;
  let disposed = false;

  const shadows = new SpiraContactShadows();
  group.add(shadows.group);

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // World anchor for the iconic cliffside campfire
  const FIRE_X = 2.4;
  const FIRE_Z = -3.6;

  // Authoritative 3D sculpted stone ruin plateau heightfield:
  // Level central hearth plaza (y = 0.0) beneath all 7 Guardians & 4 leaning weapons,
  // transitioning into terraced stone-ruin flank ridges and a rear canyon drop-off
  // overlooking the shattered Zanarkand skyline & collapsed Blitzball dome.
  const plateauHeightAt = (wx: number, wz: number): number => {
    const dx = wx - FIRE_X;
    const dz = wz - FIRE_Z;
    const r = Math.hypot(dx, dz);
    if (r <= 4.35) return 0.0;

    // Gentle stepped stone-terrace elevation flanking the left/right amphitheater rim
    const flankMask = smoothstep(4.35, 11.8, Math.abs(dx)) * (1.0 - smoothstep(-3.8, -9.8, dz));
    // Keep foreground camera approach clear & low
    const camKeepLow = 1.0 - smoothstep(2.4, 6.2, dz) * (1.0 - smoothstep(2.5, 8.5, Math.abs(wx + 1.5)));
    const organic =
      0.55 +
      0.28 * Math.sin(wx * 0.34 + 0.8) * Math.cos(wz * 0.31 - 0.5) +
      0.17 * Math.sin(wx * 0.72 - wz * 0.58);
    const rawRise = flankMask * camKeepLow * organic * 1.48;
    // Subtle terraced stone shelf quantization
    const terraceRise = rawRise * 0.72 + Math.floor(rawRise * 3.0) / 3.0 * 0.28;

    // Rear canyon rim gently drops away behind the Guardians so the painted Zanarkand skyline towers unobstructed
    const rearDrop = smoothstep(-5.0, -14.2, dz) * 3.45;
    const outerRimDip = smoothstep(14.5, 22.0, r) * 1.4;
    return terraceRise - rearDrop - outerRimDip;
  };

  // 1. Deep Twilight Violet-Indigo Sky Dome + Photorealistic 2026 Zanarkand Panorama Cyclorama + Studio IBL
  const sky = createSpiraSkyDome('zanarkand-twilight', 480);
  (sky.material.uniforms['uTop']!.value as Color).setHex(0x060514);
  (sky.material.uniforms['uMid']!.value as Color).setHex(0x181130);
  (sky.material.uniforms['uHorizon']!.value as Color).setHex(0x522a3e);
  (sky.material.uniforms['uGlow']!.value as Color).setHex(0xd4763c);
  (sky.material.uniforms['uAccent']!.value as Color).setHex(0x4b3478);
  sky.material.uniforms['uCloudStrength']!.value = 0.36;
  sky.material.uniforms['uStarStrength']!.value = 0.86;
  // Hide the sky dome's default battle-arena panorama (`sky-zanarkand-dome`) so ONLY our iconic campfire skyline displays
  if (sky.panorama) sky.panorama.mesh.visible = false;

  const campfireEnv = new SpiraStudioEnv('campfire');
  const origCampSky = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origCampSky.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    if (!campfireEnv.ready) campfireEnv.build(renderer, scene, camera);
  };
  group.add(sky.mesh);

  // Real 2026 UE5 shattered Art-Deco glass skyscrapers, collapsed Blitzball dome glowing with cyan Fayth conduits & volumetric sunset shafts!
  const panorama = createSpiraPanoramaCyclorama('sky-zanarkand-campfire', {
    radius: 106,
    height: 46,
    arcRadians: 1.32,
    yawOffset: -0.31,
    yOffset: 6.4,
    exposure: 1.06,
    zenithColor: 0x060514,
    groundColor: 0x090710,
    topFade: 0.16,
    bottomFade: 0.10,
    sideFade: 0.09,
    shimmer: 0.48,
  });
  group.add(panorama.mesh);

  // 1b. Dramatic Chiaroscuro Lighting — Warm Roaring Firelight vs. Deep Indigo Twilight & Cool Violet-Cyan Moonlight Rim
  const moonKey = new DirectionalLight(0x8eb8ff, 1.36);
  moonKey.position.set(-14, 19, -15);
  moonKey.target.position.set(FIRE_X, 0.7, FIRE_Z - 0.8);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
  moonKey.shadow.camera.near = 1;
  moonKey.shadow.camera.far = 52;
  moonKey.shadow.camera.left = -11;
  moonKey.shadow.camera.right = 11;
  moonKey.shadow.camera.top = 11;
  moonKey.shadow.camera.bottom = -11;
  moonKey.shadow.bias = -0.0005;
  moonKey.shadow.normalBias = 0.03;

  // Sunset twilight rim echoing the golden-violet shafts piercing the ruined Zanarkand towers
  const horizonRim = new DirectionalLight(0xf28e4b, 1.12);
  horizonRim.position.set(17, 10, -24);
  // Restrained hemisphere fill preserves deep indigo chiaroscuro shadows on the unlit sides of Guardians & stone blocks
  const hemi = new HemisphereLight(0x46588e, 0x160f1c, 0.42);
  group.add(moonKey, moonKey.target, horizonRim, hemi);

  // 2. Sculpted 3D Contoured Stone Ruin Plateau with Real 1024x1024 `pbr-zanarkand-stone` PBR Pack + Radial Charred Soot
  const plateauPbr = trackMat(
    createSpiraPbrMaterial('zanarkand-stone', {
      repeatX: 8,
      repeatY: 6,
      normalScale: 1.35,
      roughness: 0.96,
      metalness: 0.06,
      envMapIntensity: 0.30,
    }),
  );
  plateauPbr.material.vertexColors = true;

  const plateauGeo = trackGeo(new PlaneGeometry(46, 36, 96, 72));
  plateauGeo.rotateX(-Math.PI / 2);
  const pPos = plateauGeo.getAttribute('position');
  const pCols = new Float32Array(pPos.count * 3);
  const plateauCenterX = FIRE_X;
  const plateauCenterZ = FIRE_Z - 2.0;

  for (let i = 0; i < pPos.count; i++) {
    const lx = pPos.getX(i);
    const lz = pPos.getZ(i);
    const wx = lx + plateauCenterX;
    const wz = lz + plateauCenterZ;
    const y = plateauHeightAt(wx, wz);
    pPos.setY(i, y);

    const distFire = Math.hypot(wx - FIRE_X, wz - FIRE_Z);
    // Radial charred ash & soot darkening right under the campfire hearth
    const sootFade = smoothstep(0.65, 2.55, distFire);
    // Subtle weathering mottling across the chiseled flagstones
    const mottle = 0.92 + 0.08 * Math.sin(wx * 1.15 + wz * 0.85) * Math.cos(wx * 0.62 - wz * 1.32);
    // Canyon rim perimeter darkening melts the 3D stone plateau cleanly into the dark canyon foreground of the panorama
    const rimDark = 1.0 - smoothstep(10.5, 20.5, distFire) * 0.68 - smoothstep(-6.0, -14.5, wz - FIRE_Z) * 0.42;
    const shade = Math.max(0.18, rimDark) * mottle;

    const rCol = (0.14 + 0.86 * sootFade) * shade;
    const gCol = (0.11 + 0.89 * sootFade) * shade;
    const bCol = (0.10 + 0.90 * sootFade) * (shade * (1.0 + (1.0 - Math.min(1, rimDark)) * 0.14));
    pCols[i * 3] = Math.min(1, rCol);
    pCols[i * 3 + 1] = Math.min(1, gCol);
    pCols[i * 3 + 2] = Math.min(1, bCol);
  }
  plateauGeo.setAttribute('color', new BufferAttribute(pCols, 3));
  plateauGeo.computeVertexNormals();

  const stonePlateau = new Mesh(plateauGeo, plateauPbr.material);
  stonePlateau.name = 'zanarkand:stone-plateau';
  stonePlateau.position.set(plateauCenterX, 0, plateauCenterZ);
  stonePlateau.receiveShadow = true;
  stonePlateau.castShadow = false;
  group.add(stonePlateau);

  // 2a. High-Density 3D InstancedMesh Set Dressing — 160 Ruined Stone Rubble Chunks & Broken Fluted Columns
  const rubblePbr = trackMat(
    createSpiraPbrMaterial('zanarkand-stone', {
      repeatX: 2,
      repeatY: 2,
      normalScale: 1.4,
      roughness: 0.94,
      metalness: 0.05,
      envMapIntensity: 0.28,
    }),
  );

  // Known Guardian positions & camera sightline guard so rubble & grass never clip feet or block the vista
  const guardianClearSpots: ReadonlyArray<readonly [number, number, number]> = [
    [FIRE_X - 1.48, FIRE_Z - 1.05, 1.10], // Auron
    [FIRE_X + 0.12, FIRE_Z - 1.58, 1.05], // Yuna
    [FIRE_X + 1.62, FIRE_Z - 0.72, 1.05], // Tidus
    [FIRE_X - 2.18, FIRE_Z - 1.72, 1.10], // Wakka
    [FIRE_X - 0.68, FIRE_Z - 2.28, 1.08], // Lulu
    [FIRE_X + 1.92, FIRE_Z - 1.92, 1.02], // Rikku
    [FIRE_X + 2.86, FIRE_Z - 1.15, 1.20], // Kimahri
    [FIRE_X + 0.94, FIRE_Z + 0.48, 0.75], // Brotherhood
    [FIRE_X - 1.10, FIRE_Z + 0.04, 0.75], // Katana
    [FIRE_X - 0.78, FIRE_Z + 0.86, 0.65], // Blitzball
    [FIRE_X + 0.42, FIRE_Z - 0.48, 0.65], // Yuna Staff
  ];

  const isInCamCorridor = (wx: number, wz: number, margin: number): boolean => {
    // Keep clear view from baseCam (-2.15, 3.65) toward fire (2.4, -3.6) and flanking Guardians
    if (wz > FIRE_Z + 0.6 && wz < 4.5 && wx > -3.8 && wx < 4.6) {
      const t = Math.max(0, Math.min(1, ((wx + 2.15) * 4.55 + (wz - 3.65) * -7.25) / (4.55 * 4.55 + 7.25 * 7.25)));
      const px = -2.15 + t * 4.55;
      const pz = 3.65 - t * 7.25;
      if (Math.hypot(wx - px, wz - pz) < margin) return true;
    }
    return false;
  };

  const isClearOfGuardians = (wx: number, wz: number, extraPad = 0): boolean => {
    for (const [gx, gz, rad] of guardianClearSpots) {
      if (Math.hypot(wx - gx, wz - gz) < rad + extraPad) return false;
    }
    return true;
  };

  const rubbleGeo = trackGeo(makeChiseledRubbleGeo());
  const columnGeo = trackGeo(makeFlutedColumnGeo());
  const rubbleCount = lowEffects ? 52 : 116;
  const columnCount = lowEffects ? 20 : 44; // 116 + 44 = 160 instanced stone pieces!

  const rubbleInst = new InstancedMesh(rubbleGeo, rubblePbr.material, rubbleCount);
  rubbleInst.name = 'zanarkand:instanced-stone-rubble';
  rubbleInst.castShadow = true;
  rubbleInst.receiveShadow = true;

  const columnInst = new InstancedMesh(columnGeo, rubblePbr.material, columnCount);
  columnInst.name = 'zanarkand:instanced-fluted-columns';
  columnInst.castShadow = true;
  columnInst.receiveShadow = true;

  const dressingRng = mulberry32(93026);
  const tmpMat4 = new Matrix4();
  const tmpPos = new Vector3();
  const tmpQuat = new Quaternion();
  const tmpScale = new Vector3();
  const tmpColor = new Color();
  const upAxis = new Vector3(0, 1, 0);
  const tiltAxis = new Vector3(1, 0, 0);
  const qYaw = new Quaternion();
  const qTilt = new Quaternion();

  // Populate 116 chiseled ruined stone rubble chunks framing the plateau rim & campfire flanks
  let placedRubble = 0;
  let attempts = 0;
  while (placedRubble < rubbleCount && attempts < 2400) {
    attempts++;
    const ringBias = dressingRng();
    const ang = dressingRng() * Math.PI * 2;
    const rad = ringBias < 0.25 ? 3.55 + dressingRng() * 2.4 : 5.4 + Math.pow(dressingRng(), 0.78) * 10.6;
    const wx = FIRE_X + Math.cos(ang) * rad * 1.18;
    const wz = FIRE_Z + Math.sin(ang) * rad * 0.92;
    if (Math.abs(wx - plateauCenterX) > 20.5 || Math.abs(wz - plateauCenterZ) > 15.5) continue;
    if (isInCamCorridor(wx, wz, 2.35)) continue;
    if (!isClearOfGuardians(wx, wz, 0.22)) continue;

    const gy = plateauHeightAt(wx, wz);
    const rearCenter = Math.abs(wx - FIRE_X) < 5.5 && wz < FIRE_Z - 4.0;
    const baseSc = (ringBias < 0.25 ? 0.45 + dressingRng() * 0.55 : 0.65 + dressingRng() * 1.45) * (rearCenter ? 0.55 : 1.0);
    const sx = baseSc * (0.75 + dressingRng() * 0.75);
    const sy = baseSc * (0.48 + dressingRng() * 0.62);
    const sz = baseSc * (0.72 + dressingRng() * 0.68);

    tmpPos.set(wx, gy + sy * 0.16, wz);
    qYaw.setFromAxisAngle(upAxis, dressingRng() * Math.PI * 2);
    tiltAxis.set(dressingRng() - 0.5, 0, dressingRng() - 0.5).normalize();
    qTilt.setFromAxisAngle(tiltAxis, (dressingRng() - 0.5) * 0.48);
    tmpQuat.multiplyQuaternions(qYaw, qTilt);
    tmpScale.set(sx, sy, sz);
    tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
    rubbleInst.setMatrixAt(placedRubble, tmpMat4);

    const tint = 0.62 + dressingRng() * 0.38;
    tmpColor.setRGB(tint * 1.02, tint * 0.97, tint * 0.94);
    rubbleInst.setColorAt(placedRubble, tmpColor);
    placedRubble++;
  }
  rubbleInst.count = placedRubble;
  rubbleInst.instanceMatrix.needsUpdate = true;
  if (rubbleInst.instanceColor) rubbleInst.instanceColor.needsUpdate = true;
  group.add(rubbleInst);

  // Populate 44 broken fluted marble/stone column drums & toppled shafts framing the amphitheater flanks
  let placedColumns = 0;
  attempts = 0;
  while (placedColumns < columnCount && attempts < 1800) {
    attempts++;
    // Favor left & right amphitheater flanks + mid-far ruins, keeping center skyline open
    const side = placedColumns % 2 === 0 ? -1 : 1;
    const wx = FIRE_X + side * (4.6 + dressingRng() * 12.2) + (dressingRng() - 0.5) * 2.2;
    const wz = FIRE_Z - 7.8 + dressingRng() * 11.5;
    const distFire = Math.hypot(wx - FIRE_X, wz - FIRE_Z);
    if (distFire < 4.5 || distFire > 17.5) continue;
    if (isInCamCorridor(wx, wz, 2.7)) continue;
    if (!isClearOfGuardians(wx, wz, 0.45)) continue;

    const gy = plateauHeightAt(wx, wz);
    const toppled = dressingRng() < 0.54;
    const radScale = 0.68 + dressingRng() * 0.82;
    const heightScale = toppled ? 0.85 + dressingRng() * 1.05 : 0.65 + dressingRng() * 1.45;

    if (toppled) {
      tmpPos.set(wx, gy + radScale * 0.24, wz);
      qYaw.setFromAxisAngle(upAxis, dressingRng() * Math.PI * 2);
      qTilt.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI * 0.47 + (dressingRng() - 0.5) * 0.16);
      tmpQuat.multiplyQuaternions(qYaw, qTilt);
    } else {
      tmpPos.set(wx, gy + heightScale * 0.52, wz);
      qYaw.setFromAxisAngle(upAxis, dressingRng() * Math.PI * 2);
      tiltAxis.set(dressingRng() - 0.5, 0, dressingRng() - 0.5).normalize();
      qTilt.setFromAxisAngle(tiltAxis, (dressingRng() - 0.5) * 0.22);
      tmpQuat.multiplyQuaternions(qYaw, qTilt);
    }
    tmpScale.set(radScale, heightScale, radScale);
    tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
    columnInst.setMatrixAt(placedColumns, tmpMat4);

    const tint = 0.68 + dressingRng() * 0.34;
    tmpColor.setRGB(tint * 1.04, tint * 0.99, tint * 0.96);
    columnInst.setColorAt(placedColumns, tmpColor);
    placedColumns++;
  }
  columnInst.count = placedColumns;
  columnInst.instanceMatrix.needsUpdate = true;
  if (columnInst.instanceColor) columnInst.instanceColor.needsUpdate = true;
  group.add(columnInst);

  // 2b. 420 Instanced Wind-Swaying Dry Twilight Grass Tufts Sprouting from Stone Cracks
  const grassCount = lowEffects ? 180 : 420;
  const grassGeo = trackGeo(makeGrassTuftGeo());
  const grassSeeds = new Float32Array(grassCount * 3);
  const grassMat = trackMat(
    new ShaderMaterial({
      vertexShader: GRASS_TUFT_VERT,
      fragmentShader: GRASS_TUFT_FRAG,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uFirePos: { value: new Vector3(FIRE_X, 0, FIRE_Z) },
        uFlicker: { value: 1.0 },
      },
    }),
  );
  const grassInst = new InstancedMesh(grassGeo, grassMat, grassCount);
  grassInst.name = 'zanarkand:instanced-twilight-grass';
  grassInst.frustumCulled = false;

  const grassRng = mulberry32(93099);
  let placedGrass = 0;
  attempts = 0;
  while (placedGrass < grassCount && attempts < 5500) {
    attempts++;
    const ang = grassRng() * Math.PI * 2;
    const rad = 3.15 + Math.pow(grassRng(), 0.72) * 10.8;
    const wx = FIRE_X + Math.cos(ang) * rad * 1.15;
    const wz = FIRE_Z + Math.sin(ang) * rad * 0.92;
    if (wz > 2.4 || wz < FIRE_Z - 9.8) continue;
    // Keep foreground left menu zone completely free of grass so the 1K Zanarkand flagstones & menu read razor-clean
    if (wx <= -0.85 && wz > FIRE_Z - 3.6) continue;
    if (!isClearOfGuardians(wx, wz, -0.25)) continue;
    if (Math.hypot(wx + 2.15, wz - 3.65) < 2.2) continue;

    const gy = plateauHeightAt(wx, wz);
    const sc = 0.68 + grassRng() * 0.78;
    const hSc = sc * (0.72 + grassRng() * 0.42);
    tmpPos.set(wx, gy - 0.015, wz);
    tmpQuat.setFromAxisAngle(upAxis, grassRng() * Math.PI * 2);
    tmpScale.set(sc, hSc, sc);
    tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
    grassInst.setMatrixAt(placedGrass, tmpMat4);

    grassSeeds[placedGrass * 3] = grassRng();
    grassSeeds[placedGrass * 3 + 1] = grassRng();
    grassSeeds[placedGrass * 3 + 2] = grassRng();
    placedGrass++;
  }
  grassGeo.setAttribute('aGrassSeed', new InstancedBufferAttribute(grassSeeds, 3));
  grassInst.count = placedGrass;
  grassInst.instanceMatrix.needsUpdate = true;
  group.add(grassInst);

  // 3. Glowing 3D Coal Ember Bed, Charred Cracked Logs, Craggy Soot-Charred Hearth Stones, Volumetric Flames & Smoke Wisps
  const emberBedGeo = trackGeo(new PlaneGeometry(1.36, 1.36, 18, 18));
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
  coalBed.position.set(FIRE_X, 0.012, FIRE_Z);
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
      0.05 + (1.0 - rad / 0.48) * 0.09,
      FIRE_Z + Math.sin(ang) * rad,
    );
    chunk.rotation.set(coalRng() * 3.1, coalRng() * 3.1, coalRng() * 3.1);
    chunk.scale.set(0.75 + coalRng() * 0.85, 0.55 + coalRng() * 0.55, 0.75 + coalRng() * 0.85);
    group.add(chunk);
  }

  // Sculpted Crossed Charred Cracked Firelogs
  const charredLogMat = trackMat(
    new MeshStandardMaterial({
      map: charredTex.map,
      emissive: new Color(0xff6b1c),
      emissiveMap: charredTex.emissiveMap,
      emissiveIntensity: 1.5,
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const logGeo = trackGeo(new CylinderGeometry(0.056, 0.072, 0.92, 9, 5));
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
    [0.0, 0.22, 0.13, 0.92, 0.24, 0.42],
    [1.08, 0.24, 0.11, 0.88, 0.28, -0.36],
    [2.15, 0.20, 0.14, 0.96, 0.22, 0.34],
    [3.22, 0.25, 0.12, 0.86, 0.30, -0.38],
    [4.28, 0.21, 0.15, 0.94, 0.24, 0.36],
    [5.35, 0.23, 0.11, 0.90, 0.26, -0.32],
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

  // Ring of Craggy Soot-Charred Hearth Cairn Stones textured with real `pbr-zanarkand-stone`
  const makeCraggyRockGeometry = (seed: number, radius: number): BufferGeometry => {
    const geo = new DodecahedronGeometry(radius, 1);
    const pos = geo.getAttribute('position');
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const len = Math.max(0.0001, Math.hypot(vx, vy, vz));
      const nx = vx / len;
      const ny = vy / len;
      const nz = vz / len;
      const f1 = Math.sin(nx * 5.2 + seed * 3.1) * Math.cos(nz * 4.7 - seed * 2.3);
      const f2 = Math.sin(ny * 6.8 + nx * 4.3 + seed * 5.7) * 0.55;
      const f3 = Math.cos(nz * 9.1 - ny * 7.4 + seed * 1.9) * 0.28;
      const disp = 0.82 + (f1 * 0.24 + f2 * 0.18 + f3 * 0.14);
      const px = vx * disp;
      let py = vy * disp;
      const pz = vz * disp;
      if (py < -radius * 0.22) {
        py = -radius * 0.22 + (py + radius * 0.22) * 0.25;
      }
      pos.setXYZ(i, px, py, pz);
      uvs[i * 2] = Math.atan2(nz, nx) / (Math.PI * 2) + 0.5;
      uvs[i * 2 + 1] = ny * 0.5 + 0.5;
    }
    geo.setAttribute('uv', new BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  };

  const hearthStonePbr = trackMat(
    createSpiraPbrMaterial('zanarkand-stone', {
      repeatX: 1.4,
      repeatY: 1.4,
      normalScale: 1.55,
      roughness: 0.97,
      metalness: 0.02,
      color: 0x4c403c,
      envMapIntensity: 0.16,
    }),
  );
  const stoneRng = mulberry32(92055);
  const stoneCount = 12;
  for (let i = 0; i < stoneCount; i++) {
    const ang = (i / stoneCount) * Math.PI * 2 + (stoneRng() - 0.5) * 0.16;
    const rad = 0.64 + stoneRng() * 0.11;
    const rockGeo = trackGeo(makeCraggyRockGeometry(i * 1.73 + 0.5, 0.135 + stoneRng() * 0.038));
    const stone = new Mesh(rockGeo, hearthStonePbr.material);
    stone.name = `campfire:hearth-stone-${i}`;
    stone.position.set(FIRE_X + Math.cos(ang) * rad, 0.05 + stoneRng() * 0.024, FIRE_Z + Math.sin(ang) * rad);
    stone.rotation.set((stoneRng() - 0.5) * 0.55, ang + stoneRng() * 1.2, (stoneRng() - 0.5) * 0.55);
    stone.scale.set(0.95 + stoneRng() * 0.44, 0.64 + stoneRng() * 0.36, 0.86 + stoneRng() * 0.38);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  const glowPoolMat = trackMat(
    new MeshBasicMaterial({
      map: fireGlowTex,
      transparent: true,
      opacity: 0.52,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const glowPool = new Mesh(trackGeo(new PlaneGeometry(4.6, 4.6)), glowPoolMat);
  glowPool.rotation.x = -Math.PI / 2;
  glowPool.position.set(FIRE_X, 0.008, FIRE_Z);
  group.add(glowPool);

  // Volumetric 9-Ribbon Multi-Layered Procedural Turbulent GLSL Flame Tongues (ZERO HDR whiteout!)
  const flameGeo = trackGeo(new PlaneGeometry(1.02, 1.62, 8, 18));
  const flameMats: ShaderMaterial[] = [];
  const flameSpecs: ReadonlyArray<{ kind: 0 | 1 | 2; radius: number; y: number; yaw: number; scale: number; curl: number; phase: number }> = [
    { kind: 0, radius: 0.16, y: 0.63, yaw: 0.2, scale: 1.06, curl: 0.24, phase: 0.4 },
    { kind: 0, radius: 0.16, y: 0.59, yaw: 1.25, scale: 1.00, curl: -0.22, phase: 2.3 },
    { kind: 0, radius: 0.16, y: 0.61, yaw: 2.30, scale: 1.02, curl: 0.20, phase: 4.1 },
    { kind: 1, radius: 0.11, y: 0.61, yaw: 0.0, scale: 0.96, curl: 0.32, phase: 1.1 },
    { kind: 1, radius: 0.12, y: 0.57, yaw: 0.78, scale: 0.88, curl: -0.28, phase: 2.9 },
    { kind: 1, radius: 0.11, y: 0.59, yaw: 1.57, scale: 0.92, curl: 0.30, phase: 4.7 },
    { kind: 1, radius: 0.12, y: 0.55, yaw: 2.35, scale: 0.86, curl: -0.34, phase: 6.2 },
    { kind: 2, radius: 0.03, y: 0.51, yaw: 0.45, scale: 0.72, curl: 0.18, phase: 0.8 },
    { kind: 2, radius: 0.03, y: 0.49, yaw: 2.02, scale: 0.68, curl: -0.18, phase: 3.5 },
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

  // Soft Rising Volumetric Hearth Smoke Wisps curling gently aloft into the Zanarkand twilight
  const smokeGeo = trackGeo(new PlaneGeometry(1.48, 3.25, 6, 16));
  const smokeCount = lowEffects ? 2 : 3;
  for (let i = 0; i < smokeCount; i++) {
    const sm = trackMat(
      new ShaderMaterial({
        vertexShader: SMOKE_WISP_VERT,
        fragmentShader: SMOKE_WISP_FRAG,
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: i * 2.15 + 0.6 },
        },
      }),
    );
    smokeMats.push(sm);
    const smoke = new Mesh(smokeGeo, sm);
    smoke.name = `campfire:volumetric-smoke-${i}`;
    smoke.position.set(FIRE_X, 2.38, FIRE_Z);
    smoke.rotation.y = (i / smokeCount) * Math.PI + 0.22;
    smoke.renderOrder = 4;
    group.add(smoke);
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
    heat.position.set(FIRE_X, 1.56, FIRE_Z);
    heat.rotation.y = i * (Math.PI * 0.5) + 0.35;
    group.add(heat);
  }

  // Real-Time 2048x2048 PCFShadowMap Roaring Hearth Firelight (vivid warm chiaroscuro key!)
  const fireLight = new PointLight(0xff8b38, 13.2, 24, 1.42);
  fireLight.position.set(FIRE_X, 1.12, FIRE_Z);
  fireLight.castShadow = !lowEffects;
  if (!lowEffects) {
    fireLight.shadow.mapSize.set(2048, 2048);
    fireLight.shadow.camera.near = 0.22;
    fireLight.shadow.camera.far = 18;
    fireLight.shadow.bias = -0.0005;
    fireLight.shadow.normalBias = 0.03;
  }
  const cliffWarmBounce = new PointLight(0xff9644, 1.85, 22, 1.5);
  cliffWarmBounce.position.set(FIRE_X - 0.8, 2.1, FIRE_Z + 3.4);
  const brotherhoodGlint = new PointLight(0x6ae6ff, 2.8, 6.2, 1.5);
  brotherhoodGlint.position.set(FIRE_X + 1.15, 0.95, FIRE_Z + 0.65);
  const focusFireHighlight = new PointLight(0xff9b42, 0, 5.5, 1.45);
  focusFireHighlight.position.set(FIRE_X, 1.35, FIRE_Z);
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
    ePos[i * 3 + 1] = 0.26;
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

  // Subtle Drifting Atmospheric Valley Mist Veils behind the Guardians bridging the stone rim to the painted Zanarkand skyline
  const veilSpecs: ReadonlyArray<{ x: number; y: number; z: number; w: number; h: number; speed: number; opacity: number; lowHex: number; highHex: number }> = [
    { x: FIRE_X + 1.5, y: 1.3, z: FIRE_Z - 8.4, w: 30, h: 4.4, speed: 0.012, opacity: 0.13, lowHex: 0x46283c, highHex: 0x24193a },
    { x: FIRE_X + 4.0, y: 2.2, z: FIRE_Z - 16.5, w: 48, h: 6.4, speed: -0.009, opacity: 0.15, lowHex: 0x582e40, highHex: 0x221638 },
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
    group.add(veil);
  }

  // 3b. Yuna's Iconic Besaid Summoner Staff (planted firmly into the chiseled Zanarkand flagstones)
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

  yunaStaff.position.set(FIRE_X + 0.42, 0.0, FIRE_Z - 0.48);
  yunaStaff.rotation.set(0.05, -0.45, 0.12);
  yunaStaff.userData['campfireFocusId'] = 'staff';
  const staffHitProxy = new Mesh(trackGeo(new CylinderGeometry(0.15, 0.14, 1.78, 8)), hitProxyMat);
  staffHitProxy.position.set(0, 0.9, 0);
  staffHitProxy.userData['campfireFocusId'] = 'staff';
  staffHitProxy.userData['campfireHitProxy'] = true;
  yunaStaff.add(staffHitProxy);
  group.add(yunaStaff);

  // 4. Stream Real Square Enix FFX HD Weapons + ALL 7 Guardians IN PARALLEL directly onto our 2026 PBR Stone Plaza!
  const base = spiraBaseUrl();
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();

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
        wrapper.position.set(x, plateauHeightAt(x, z), z);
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
      } catch {
        // Non-fatal cosmetic campfire vigil cast
      }
    };

    // Wave 1 (Simultaneous parallel fetch): Iconic Leaning Weapons + Lead Trio (Auron, Yuna, Tidus)
    await Promise.all([
      mountHdWeapon('brotherhood', 'models-exp/spira-hd/tidus-weapon.glb', [FIRE_X + 0.94, 0.80, FIRE_Z + 0.48], [0.06, 0.35, -Math.PI / 2 + 0.14], 0.094),
      mountHdWeapon('katana', 'models-exp/spira-hd/auron-weapon.glb', [FIRE_X - 1.10, 0.92, FIRE_Z + 0.04], [-0.06, 0.28, -Math.PI / 2 - 0.12], 0.098),
      mountHdWeapon('blitzball', 'models-exp/spira-hd/wakka-weapon.glb', [FIRE_X - 0.78, 0.14, FIRE_Z + 0.86], [0.24, 0.65, -0.18], 0.118),
      mountCampfireHero('auron', FIRE_X - 1.48, FIRE_Z - 1.05, 0.58, 1.80, 0.58, 1.5),
      mountCampfireHero('yuna', FIRE_X + 0.12, FIRE_Z - 1.58, 0.04, 1.58, 0.62, 0.8),
      mountCampfireHero('tidus', FIRE_X + 1.62, FIRE_Z - 0.72, -0.68, 1.72, 0.60, 0.0),
    ]);

    // Wave 2 (Seamless background arrival): Complete the Full 7-Guardian Amphitheater Semicircle
    if (!disposed && !lowEffects) {
      await Promise.all([
        mountCampfireHero('wakka', FIRE_X - 2.18, FIRE_Z - 1.72, 0.72, 1.84, 0.58, 0.4),
        mountCampfireHero('lulu', FIRE_X - 0.68, FIRE_Z - 2.28, 0.28, 1.66, 0.58, 1.1, 'idle'),
        mountCampfireHero('rikku', FIRE_X + 1.92, FIRE_Z - 1.92, -0.52, 1.54, 0.64, 1.9),
        mountCampfireHero('kimahri', FIRE_X + 2.86, FIRE_Z - 1.15, -0.92, 2.06, 0.54, 0.6),
      ]);
    }
  });

  // 5. Rising Golden & Cyan Spira Pyreflies + Soft Twilight Horizon Shafts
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

  const shafts = createVolumetricShafts(0xffba70, [
    { pos: [14, -4, -74], radius: 7.2, height: 34, tiltZ: -0.24, opacity: 0.055 },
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
    fogColor: 0x161026,
    fogNear: 52,
    fogFar: 280,
    baseCam: new Vector3(-2.15, 2.02, 3.65),
    baseLook: new Vector3(1.85, 1.02, -8.5),
    orbitPivot: new Vector3(FIRE_X, 0.90, FIRE_Z - 0.5),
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
      panorama.update(clock);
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
      grassMat.uniforms['uTime']!.value = clock;
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      for (const sm of smokeMats) sm.uniforms['uTime']!.value = clock;
      for (const cm of coalChunkMats) cm.uniforms['uTime']!.value = clock;
      for (const vm of veilMats) vm.uniforms['uTime']!.value = clock;
      for (const mx of mixers) mx.update(dt);

      const flicker = 0.84 + Math.sin(clock * 8.4) * 0.12 + Math.cos(clock * 13.7) * 0.07 + Math.sin(clock * 21.3) * 0.04;
      emberBedMat.uniforms['uFlicker']!.value = flicker;
      grassMat.uniforms['uFlicker']!.value = flicker;
      charredLogMat.emissiveIntensity = 1.2 + 0.55 * flicker;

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
      focusFireHighlight.intensity = focusLightStrength * (1.75 + 0.65 * flicker);

      fireLight.intensity = 13.2 * flicker;
      fireLight.position.set(
        FIRE_X + Math.sin(clock * 6.3) * 0.085,
        1.10 + Math.cos(clock * 9.1) * 0.065,
        FIRE_Z + Math.cos(clock * 5.7) * 0.075,
      );
      glowPoolMat.opacity = 0.44 + 0.16 * flicker;
      brotherhoodGlint.intensity = 2.4 + 0.55 * Math.sin(clock * 2.2);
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
      smokeMats.length = 0;
      veilMats.length = 0;
      rubbleInst.dispose();
      columnInst.dispose();
      grassInst.dispose();
      shadows.dispose();
      livingWorld.dispose();
      pyreflies.dispose();
      shafts.dispose();
      campfireEnv.dispose();
      panorama.dispose();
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
      group.removeFromParent();
      group.clear();
    },
  };
}
