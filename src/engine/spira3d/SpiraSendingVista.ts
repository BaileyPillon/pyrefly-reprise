/**
 * Kilika Bay · The Sending — 4th Live 3D Title Screen Vista (`src/engine/spira3d/SpiraSendingVista.ts`).
 *
 * Release 92 10x Hero Environment Overhaul:
 *  - 2026 Gerstner + Dual-Octave FBM Normal-Mapped Moonlit Ocean Shader (`Reflector` + animated
 *    wave-normal planar reflection distortion, broken silver moon-path specular glints, deep
 *    emerald-indigo Fresnel absorption, pier/torii water-contact foam, and crisp turquoise-gold
 *    interactive Sending concentric ripples — ZERO HDR whiteout)
 *  - Multi-layered procedural FBM-displaced jagged volcanic mountain ridge silhouettes (3 depth
 *    layers with craggy peaks, cliff terraces, animated coastal mist bands, and warm twinkling
 *    distant Kilika cliff-village lights along the far shoreline)
 *  - Crafted floating Kilika wooden water-lanterns (lacquered cedar square raft, 4 corner frame
 *    posts, overhanging miniature pagoda roof cap, translucent rice-paper shade with custom GLSL
 *    internal flickering candle-flame gradient, and dancing warm radial water reflection rings)
 *  - Ornate weathered Kilika Shrine Torii Archways (curved upward kasagi eave, secondary shimaki
 *    beam, nuki tie-beam with bronze collar rings & central gakuzuka shrine plaque, tapered
 *    weathered vermilion-umber wood columns, mossy wet piling bases with water-contact rings,
 *    crafted hanging shrine lanterns) & weathered planked wooden jetty with moored rope posts
 *  - Authentic Square Enix FFX HD Yuna (`models-exp/spira-hd/yuna.glb`) + Summoner Staff
 *    (`yuna-weapon.glb`) shaded matte-filmic with cool silver moonlit rim & 2048x2048 shadows
 */

import {
  AdditiveBlending,
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Plane,
  PlaneGeometry,
  PointLight,
  Points,
  Raycaster,
  ShaderMaterial,
  ShadowMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Camera,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { audio } from '../../audio/index.ts';
import { hasSfx } from '../../audio/sfx/index.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { computePosedBox } from './Spira3dStage.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { patchSpiraPbr, SpiraStudioEnv } from './SpiraCharacterLook.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome } from './SpiraSkyDomes.ts';
import type { TitleVistaHandle } from './ZanarkandCampfireBackdrop.ts';

export interface SendingVistaHandle extends Omit<TitleVistaHandle, 'id'> {
  readonly id: 'kilika';
  triggerSendingPulse(ndcX?: number, ndcY?: number): void;
}

const YUNA_X = 1.4;
const YUNA_Z = 0.6;
const YUNA_HEIGHT = 1.64;
const WATER_RADIUS = 84;
const PULSE_SLOT_COUNT = 4;

// ---------------------------------------------------------------------------
// Custom GLSL Shaders — 2026 Gerstner Moonlit Ocean, Volcanic Ridges, Lanterns
// ---------------------------------------------------------------------------

const KILIKA_WATER_VERT = /* glsl */ `
  uniform mat4 textureMatrix;
  uniform float uTime;
  uniform vec2 uYunaPos;
  varying vec4 vProj;
  varying vec3 vWP;
  varying float vWaveH;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // Gentle calm-bay Gerstner swell displacement (damped cleanly to 0 right beneath Yuna's feet)
    float dy = length(wp.xz - uYunaPos);
    float swellMask = smoothstep(0.9, 5.2, dy) * (1.0 - smoothstep(52.0, 82.0, length(wp.xz)));
    float g1 = sin(dot(wp.xz, vec2(0.42, 0.24)) + uTime * 1.15) * 0.026;
    float g2 = sin(dot(wp.xz, vec2(-0.28, 0.56)) + uTime * 0.92) * 0.020;
    float g3 = sin(dot(wp.xz, vec2(0.68, -0.44)) + uTime * 1.48) * 0.012;
    float h = (g1 + g2 + g3) * swellMask;

    vec3 displacedLocal = position + vec3(0.0, 0.0, h);
    vProj = textureMatrix * vec4(displacedLocal, 1.0);
    wp.y += h;
    vWP = wp.xyz;
    vWaveH = h;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const KILIKA_WATER_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform vec2 uYunaPos;
  uniform vec3 uMoonDir;
  uniform vec2 uPulseOrigin0;
  uniform vec2 uPulseOrigin1;
  uniform vec2 uPulseOrigin2;
  uniform vec2 uPulseOrigin3;
  uniform float uPulseAge0;
  uniform float uPulseAge1;
  uniform float uPulseAge2;
  uniform float uPulseAge3;
  varying vec4 vProj;
  varying vec3 vWP;
  varying float vWaveH;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.06 + vec2(4.1, 2.7);
      a *= 0.48;
    }
    return v;
  }

  // Analytical Gerstner + Dual-Octave FBM capillary wave heightfield for physical normal mapping
  float oceanHeight(vec2 p, float t) {
    float g1 = sin(dot(p, vec2(0.46, 0.28)) + t * 1.18) * 0.20;
    float g2 = sin(dot(p, vec2(-0.34, 0.62)) + t * 0.94) * 0.16;
    float g3 = sin(dot(p, vec2(0.88, -0.52)) + t * 1.56) * 0.095;
    float g4 = sin(dot(p, vec2(-0.96, -0.78)) + t * 1.88) * 0.055;
    float oct1 = (fbm2(p * 0.52 + vec2(t * 0.14, -t * 0.09)) - 0.5) * 0.48;
    float oct2 = (fbm2(p * 1.65 + vec2(-t * 0.24, t * 0.19)) - 0.5) * 0.24;
    return g1 + g2 + g3 + g4 + oct1 + oct2;
  }

  vec2 evalPulseRipple(vec2 p, vec2 origin, float age) {
    if (age < 0.0 || age > 3.2) return vec2(0.0);
    float d = length(p - origin);
    float front = age * 3.85 + 0.16;
    float fade = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(1.35, 3.2, age));
    float ring1 = exp(-pow((d - front) * 3.6, 2.0));
    float ring2 = exp(-pow((d - max(0.08, front * 0.68)) * 4.4, 2.0)) * 0.65;
    float ring3 = exp(-pow((d - max(0.04, front * 0.40)) * 5.2, 2.0)) * 0.40;
    float ang = atan(p.y - origin.y, p.x - origin.x);
    float lotus = 0.74 + 0.26 * sin(ang * 8.0 + age * 2.4 - d * 2.0);
    float glow = (ring1 + ring2 + ring3) * lotus * fade;
    float wave = sin((d - front) * 12.0) * exp(-abs(d - front) * 2.2) * fade;
    return vec2(glow, wave);
  }

  // Soft shore/piling water-contact ripple ring helper
  float pilingFoam(vec2 p, vec2 c, float radius, float t) {
    float d = length(p - c);
    float ring = exp(-pow((d - radius) * 3.4, 2.0));
    float waveRing = exp(-pow((d - (radius + 0.24 + fract(t * 0.28 + c.x * 0.17) * 0.55)) * 4.5, 2.0)) * 0.55;
    float breakup = 0.55 + 0.45 * noise(p * 3.4 + vec2(t * 0.4, -t * 0.3));
    return (ring + waveRing) * breakup;
  }

  void main() {
    vec2 p = vWP.xz;
    float distFromOrigin = length(p);
    float normR = clamp(distFromOrigin / 84.0, 0.0, 1.0);
    float camDist = length(cameraPosition - vWP);

    // Compute animated Gerstner + dual-octave FBM wave normal via central differences
    float eps = mix(0.10, 0.34, clamp(camDist / 55.0, 0.0, 1.0));
    float hC = oceanHeight(p, uTime);
    float hX = oceanHeight(p + vec2(eps, 0.0), uTime);
    float hZ = oceanHeight(p + vec2(0.0, eps), uTime);
    vec2 waveGrad = vec2(hX - hC, hZ - hC) / eps;

    // Continuous serene concentric water ripples expanding from Yuna's feet
    vec2 fromYuna = p - uYunaPos;
    float dy = length(fromYuna);
    vec2 radialDir = dy > 0.001 ? fromYuna / dy : vec2(0.0);
    float footPhase1 = fract(uTime * 0.34);
    float footPhase2 = fract(uTime * 0.34 + 0.5);
    float r1 = footPhase1 * 4.6 + 0.16;
    float r2 = footPhase2 * 4.6 + 0.16;
    float footRing1 = exp(-pow((dy - r1) * 5.8, 2.0)) * (1.0 - footPhase1) * smoothstep(0.0, 0.14, footPhase1);
    float footRing2 = exp(-pow((dy - r2) * 5.8, 2.0)) * (1.0 - footPhase2) * smoothstep(0.0, 0.14, footPhase2);
    float footGlowPool = exp(-dy * dy * 2.1) * (0.09 + 0.025 * sin(uTime * 2.2));
    float footShimmer = (footRing1 + footRing2) * 0.40 + footGlowPool;
    float footWave = (sin(dy * 9.8 - uTime * 3.1) * exp(-dy * 0.52)) * 0.38;

    // Interactive Sending pulse waves (up to 4 overlapping ripples)
    vec2 p0 = evalPulseRipple(p, uPulseOrigin0, uPulseAge0);
    vec2 p1 = evalPulseRipple(p, uPulseOrigin1, uPulseAge1);
    vec2 p2 = evalPulseRipple(p, uPulseOrigin2, uPulseAge2);
    vec2 p3 = evalPulseRipple(p, uPulseOrigin3, uPulseAge3);
    float pulseGlow = p0.x + p1.x + p2.x + p3.x;
    float pulseWave = p0.y + p1.y + p2.y + p3.y;

    // Physical wave normal combining Gerstner/FBM slopes + interactive concentric ripple slopes
    float calmNearYuna = mix(0.46, 1.0, smoothstep(0.8, 4.0, dy));
    vec2 combinedSlope = waveGrad * 0.21 * calmNearYuna + radialDir * (footWave * 0.13 + pulseWave * 0.24);
    vec3 N = normalize(vec3(-combinedSlope.x, 1.0, -combinedSlope.y));

    vec3 V = normalize(cameraPosition - vWP);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    // Physically based Schlick Fresnel for clear nocturnal ocean water
    float fresnel = clamp(0.04 + 0.86 * pow(1.0 - ndotv, 4.2), 0.04, 0.88);

    // Organically wave-normal-distorted planar reflection (4-tap soft kernel to avoid jagged aliasing)
    vec2 distort = N.xz * 0.036 + radialDir * (footWave * 0.0045 + pulseWave * 0.012);
    vec3 refl = vec3(0.0);
    vec4 pj0 = vProj; pj0.xy += distort * pj0.w;
    vec4 pj1 = vProj; pj1.xy += (distort + vec2(0.0018, 0.0022)) * pj1.w;
    vec4 pj2 = vProj; pj2.xy += (distort + vec2(-0.0018, -0.0020)) * pj2.w;
    vec4 pj3 = vProj; pj3.xy += (distort + vec2(0.0012, -0.0024)) * pj3.w;
    refl = (texture2DProj(tDiffuse, pj0).rgb + texture2DProj(tDiffuse, pj1).rgb + texture2DProj(tDiffuse, pj2).rgb + texture2DProj(tDiffuse, pj3).rgb) * 0.25;
    // Cap HDR reflection peaks so moon/sky/ribbons stay silky without whiteout
    refl = min(refl, vec3(0.84));

    // Deep emerald-indigo Fresnel water color absorption with subtle wave-crest teal subsurface scatter
    vec3 abyssIndigo = vec3(0.004, 0.012, 0.036);
    vec3 deepEmerald = vec3(0.009, 0.038, 0.068);
    vec3 midTealIndigo = vec3(0.014, 0.052, 0.096);
    vec3 horizonMist = vec3(0.022, 0.056, 0.118);

    float waveCrest = smoothstep(-0.18, 0.32, hC + vWaveH * 4.0);
    vec3 waterBody = mix(abyssIndigo, deepEmerald, smoothstep(0.05, 0.52, normR) * 0.72 + waveCrest * 0.28);
    waterBody = mix(waterBody, midTealIndigo, pow(1.0 - ndotv, 1.8) * 0.45);
    waterBody = mix(waterBody, horizonMist, smoothstep(0.55, 0.96, normR) * 0.62);

    // Shimmering broken silver moon-path specular glints dancing across real wave crests
    vec3 L = normalize(uMoonDir);
    vec3 H = normalize(L + V);
    float ndoth = max(dot(N, H), 0.0);
    float sharpGlint = pow(ndoth, 420.0) * 1.15;
    float midSheen = pow(ndoth, 78.0) * 0.20;
    float broadGlow = pow(ndoth, 22.0) * 0.045;
    // Fine sparkling diamond capillary facets breaking the moon path organically
    float microSparkle = smoothstep(0.62, 0.94, noise(p * 4.8 + N.xz * 4.5 + vec2(uTime * 0.58, -uTime * 0.42)));
    float sparkleMask = pow(ndoth, 36.0) * microSparkle * 0.52;
    float yunaClear = smoothstep(0.75, 3.6, dy);
    vec3 silverMoon = mix(vec3(0.58, 0.84, 1.0), vec3(0.92, 0.97, 1.0), clamp(sharpGlint, 0.0, 1.0));
    vec3 moonPath = silverMoon * (sharpGlint + midSheen + broadGlow + sparkleMask) * (0.20 + 0.80 * yunaClear) * (1.0 - smoothstep(0.76, 0.99, normR));

    // Soft translucent shore/piling foam rings around the wooden jetty pilings & Torii columns
    float foam = 0.0;
    foam += pilingFoam(p, vec2(8.15, -9.0), 0.34, uTime);
    foam += pilingFoam(p, vec2(10.25, -9.0), 0.34, uTime);
    foam += pilingFoam(p, vec2(9.1, -13.4), 0.34, uTime);
    foam += pilingFoam(p, vec2(11.2, -13.4), 0.34, uTime);
    foam += pilingFoam(p, vec2(10.1, -17.8), 0.34, uTime);
    foam += pilingFoam(p, vec2(12.2, -17.8), 0.34, uTime);
    foam += pilingFoam(p, vec2(11.6, -21.6), 0.52, uTime);
    foam += pilingFoam(p, vec2(17.4, -23.4), 0.52, uTime);
    foam += pilingFoam(p, vec2(-10.3, -25.3), 0.46, uTime);
    foam += pilingFoam(p, vec2(-5.3, -26.7), 0.46, uTime);
    vec3 foamCol = vec3(0.32, 0.58, 0.78) * clamp(foam, 0.0, 1.0) * 0.24;

    // Luminous turquoise-gold ripples around Yuna and Sending pulses (tasteful non-blowout HDR)
    vec3 cyanCol = vec3(0.28, 0.84, 0.96);
    vec3 goldCol = vec3(0.95, 0.76, 0.38);
    vec3 footTint = mix(cyanCol, goldCol, 0.28 + 0.18 * sin(uTime * 1.4 - dy * 1.8));
    vec3 pulseTint = mix(cyanCol, goldCol, clamp(0.45 + 0.35 * sin(uTime * 3.2 - dy * 2.2), 0.0, 1.0));

    float edgeFade = 1.0 - smoothstep(0.72, 1.0, normR);
    vec3 col = mix(waterBody, refl * 0.68 + waterBody * 0.14, fresnel * (0.38 + 0.62 * edgeFade));
    col += moonPath * 0.72;
    col += foamCol;
    col += footTint * footShimmer * 0.42;
    col += pulseTint * clamp(pulseGlow, 0.0, 0.85) * 0.48;

    // Smooth atmospheric blend into the dark night bay horizon fog
    col = mix(horizonMist * 0.44, col, 0.24 + 0.76 * edgeFade);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const VOLCANIC_RIDGE_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vElev;
  varying float vU;
  attribute float aElev;
  void main() {
    vElev = aElev;
    vU = uv.x;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const VOLCANIC_RIDGE_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uCrestColor;
  uniform vec3 uMistColor;
  uniform vec3 uMoonDir;
  uniform float uDepthFog;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vElev;
  varying float vU;

  float vHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(vHash(i), vHash(i + vec2(1.0, 0.0)), u.x),
      mix(vHash(i + vec2(0.0, 1.0)), vHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float vFbm(vec2 p) {
    float v = 0.0; float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * vNoise(p);
      p = p * 2.12 + vec2(3.1, 1.7);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    // Procedural craggy volcanic basalt strata + forested cliff-ledge micro-detail (no smooth clay shading!)
    vec2 rockUv = vec2(vWorldPos.x * 0.14, vWorldPos.y * 0.28);
    float strata = vFbm(vec2(rockUv.x * 1.4, rockUv.y * 3.2));
    float crag = vFbm(rockUv * 3.8 + vec2(strata * 1.2, 0.0));
    float cliffRibs = smoothstep(0.32, 0.78, crag * 0.65 + strata * 0.35);

    vec3 N = normalize(vNormalW + vec3((crag - 0.5) * 0.42, (strata - 0.5) * 0.28, 0.0));
    vec3 L = normalize(uMoonDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float ndotl = max(dot(N, L), 0.0);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8) * smoothstep(0.45, 1.0, vElev);
    float crestMoon = smoothstep(0.62, 1.0, vElev) * (0.25 + 0.75 * ndotl) * (0.65 + 0.35 * cliffRibs);

    vec3 col = mix(uBaseColor * (0.72 + 0.45 * cliffRibs), uCrestColor, clamp(vElev * 0.48 + ndotl * 0.26, 0.0, 1.0));
    col += vec3(0.20, 0.42, 0.68) * (rim * 0.22 + crestMoon * 0.20);

    // Coastal base mist hugging the shoreline + atmospheric depth perspective
    float baseMist = (1.0 - smoothstep(0.0, 0.36, vElev)) * 0.52;
    float edgeSoft = smoothstep(0.0, 0.08, vU) * (1.0 - smoothstep(0.92, 1.0, vU));
    col = mix(col, uMistColor, clamp(baseMist + uDepthFog * 0.54, 0.0, 0.84));
    float alpha = clamp(edgeSoft * 1.15, 0.0, 1.0);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const COASTAL_MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COASTAL_MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  float mHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float mNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
      mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float mFbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * mNoise(p);
      p = p * 2.05 + vec2(2.3, 4.1);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    float xFade = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float yFade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.38, 1.0, vUv.y));
    float n1 = mFbm(vec2(vUv.x * 5.2 + uTime * uSpeed, vUv.y * 2.2));
    float n2 = mFbm(vec2(vUv.x * 9.8 - uTime * uSpeed * 0.65, vUv.y * 3.8 + 1.9));
    float cloud = smoothstep(0.28, 0.84, n1 * 0.65 + n2 * 0.35);
    float alpha = xFade * yFade * cloud * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const VILLAGE_LIGHT_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aSeed;
  varying float vTwinkle;
  varying float vWarmth;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(8.0, -mv.z);
    float tw = 0.68 + 0.32 * sin(uTime * (1.5 + aSeed.x * 2.6) + aSeed.y * 42.0);
    vTwinkle = tw;
    vWarmth = aSeed.z;
    gl_PointSize = clamp((5.4 + aSeed.x * 5.6) * (46.0 / dist), 2.8, 10.5);
  }
`;

const VILLAGE_LIGHT_FRAG = /* glsl */ `
  varying float vTwinkle;
  varying float vWarmth;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 6.2);
    float halo = pow(max(0.0, 1.0 - d), 2.0) * 0.68;
    vec3 col = mix(vec3(1.0, 0.64, 0.22), vec3(1.0, 0.88, 0.54), vWarmth);
    gl_FragColor = vec4(col * 1.08, clamp((core + halo) * vTwinkle * 0.96, 0.0, 0.96));
  }
`;

const LANTERN_PAPER_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const LANTERN_PAPER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  float pHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float pNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(pHash(i), pHash(i + vec2(1.0, 0.0)), f.x),
      mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // Organic candle flame flicker swaying softly inside the translucent rice-paper panels
    float flick = 0.88 + 0.08 * sin(uTime * 6.8 + uPhase) + 0.05 * cos(uTime * 11.3 + uPhase * 1.7);
    float swayX = sin(uTime * 4.2 + uPhase) * 0.045;
    vec2 flameCenter = vec2(0.5 + swayX, 0.27);
    vec2 delta = (vUv - flameCenter) * vec2(1.15, 0.88);
    float dist = length(delta);

    // Bright golden-orange candle core at bottom fading smoothly to warm amber-ochre top
    float core = exp(-dist * dist * 6.4) * flick;
    float midGlow = exp(-dist * dist * 1.9) * (1.0 - vUv.y * 0.42);
    float fiber = 0.90 + 0.10 * pNoise(vUv * vec2(18.0, 26.0));

    // Subtle shadowed wooden frame edge darkening along panel borders
    float edgeX = smoothstep(0.0, 0.11, vUv.x) * (1.0 - smoothstep(0.89, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.09, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
    float frameShade = 0.56 + 0.44 * edgeX * edgeY;

    vec3 deepAmber = vec3(0.52, 0.19, 0.04);
    vec3 warmHoney = vec3(0.94, 0.48, 0.12);
    vec3 candleCore = vec3(1.14, 0.84, 0.38);

    vec3 col = mix(deepAmber, warmHoney, clamp(midGlow * 0.95, 0.0, 1.0));
    col = mix(col, candleCore, clamp(core * 0.92, 0.0, 1.0));
    col *= fiber * frameShade;

    // Gentle paper translucency fresnel boost
    float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
    col *= 0.82 + 0.18 * facing;
    gl_FragColor = vec4(col, 0.92);
  }
`;

const LANTERN_WATER_RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;

  float rHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float rNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(rHash(i), rHash(i + vec2(1.0, 0.0)), f.x),
      mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float flick = 0.86 + 0.14 * sin(uTime * 6.4 + uPhase);
    float rippleNoise = rNoise(vUv * 4.5 + vec2(uTime * 0.55 + uPhase, -uTime * 0.42));
    float rDistort = r + (rippleNoise - 0.5) * 0.09;

    // Soft glowing candle pool + dancing concentric water-reflection rings beneath each lantern
    float pool = exp(-rDistort * rDistort * 5.8) * 0.55;
    float ringA = exp(-pow((rDistort - (0.34 + 0.04 * sin(uTime * 2.2 + uPhase))) * 10.0, 2.0)) * 0.42;
    float ringB = exp(-pow((rDistort - fract(uTime * 0.24 + uPhase * 0.17) * 0.88) * 9.5, 2.0)) * (1.0 - r) * 0.34;
    float energy = (pool + ringA + ringB) * flick * (0.76 + 0.24 * rippleNoise);
    float alpha = clamp(energy * 0.56, 0.0, 0.48);
    if (alpha < 0.008) discard;
    vec3 col = mix(vec3(0.92, 0.46, 0.12), vec3(1.0, 0.78, 0.36), clamp(pool * 1.4, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

const PILING_CONTACT_RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r > 1.0 || r < 0.28) discard;
    float ang = atan(vUv.y, vUv.x);
    float wave = 0.04 * sin(ang * 5.0 + uTime * 1.8 + uPhase);
    float baseRing = exp(-pow((r - (0.48 + wave)) * 12.0, 2.0)) * 0.52;
    float expandR = 0.46 + fract(uTime * 0.24 + uPhase * 0.21) * 0.52;
    float expandRing = exp(-pow((r - expandR) * 14.0, 2.0)) * (1.0 - r) * 0.44;
    float alpha = clamp((baseRing + expandRing) * 0.36, 0.0, 0.34);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(vec3(0.46, 0.74, 0.92), alpha);
  }
`;

const SENDING_RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SENDING_RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  void main() {
    float head = clamp(uProgress * 1.32, 0.0, 1.25);
    float tail = max(0.0, uProgress * 1.32 - 0.68);
    float span = smoothstep(tail - 0.06, tail + 0.16, vUv.x) * (1.0 - smoothstep(head - 0.10, head + 0.06, vUv.x));
    float endSoft = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
    float facing = pow(clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0), 1.15);
    float shimmer = 0.68 + 0.32 * sin(vUv.x * 26.0 - uTime * 8.5 + vUv.y * 6.2831);
    float alpha = clamp(span * endSoft * (0.42 + 0.58 * facing) * shimmer * uOpacity, 0.0, 0.74);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, vUv.x + 0.18 * sin(uTime * 3.0 + vUv.x * 8.0)));
    col = mix(col, vec3(0.96, 0.94, 0.82), pow(facing, 3.2) * 0.16);
    gl_FragColor = vec4(col * 0.94, alpha);
  }
`;

const AMBIENT_MOTE_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec2 uOrigin;
  attribute vec3 aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float cycle = mod(uTime * (0.11 + aSeed.x * 0.11) + aSeed.y, 1.0);
    float ang = aSeed.z * 6.2831853 + uTime * (0.36 + aSeed.x * 0.32) + cycle * 3.4;
    float baseR = 0.38 + pow(aSeed.x, 0.85) * 2.55;
    float rad = baseR * (0.65 + 0.45 * sin(cycle * 3.14159 + aSeed.z * 4.0)) + cycle * 0.55;
    vec3 p = vec3(
      uOrigin.x + cos(ang) * rad,
      0.08 + cycle * 5.8,
      uOrigin.y + sin(ang) * rad
    );
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(1.5, -mv.z);
    gl_PointSize = clamp((13.0 + aSeed.x * 16.0) * (9.0 / dist), 2.4, 24.0);
    float env = smoothstep(0.0, 0.16, cycle) * (1.0 - smoothstep(0.72, 1.0, cycle));
    float tw = 0.65 + 0.35 * sin(uTime * (2.2 + aSeed.z * 2.5) + aSeed.y * 24.0);
    vAlpha = env * tw * 0.86;
    vColor = aColor;
  }
`;

const PULSE_EMBER_VERT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec2 uOrigin;
  attribute vec3 aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float delay = aSeed.y * 0.32;
    float t = clamp((uProgress - delay) / max(0.01, 1.0 - delay), 0.0, 1.0);
    float ease = 1.0 - pow(1.0 - t, 2.2);
    float swirlDir = aSeed.x > 0.5 ? 1.0 : -1.0;
    float ang = aSeed.z * 6.2831853 + swirlDir * (ease * 5.4 + uTime * 0.6);
    float rad = (0.35 + aSeed.x * 1.45) * (1.0 + ease * 1.35) + sin(t * 9.0 + aSeed.z * 6.0) * 0.12;
    float y = 0.06 + ease * (3.8 + aSeed.x * 4.4);
    vec3 p = vec3(uOrigin.x + cos(ang) * rad, y, uOrigin.y + sin(ang) * rad);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(1.5, -mv.z);
    float pop = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.62, 1.0, t));
    gl_PointSize = clamp((15.0 + aSeed.x * 18.0) * (0.65 + 0.55 * pop) * (9.5 / dist), 2.5, 28.0);
    float tw = 0.72 + 0.28 * sin(uTime * 7.5 + aSeed.z * 32.0);
    vAlpha = pop * tw * 0.94;
    vColor = aColor;
  }
`;

const SPIRIT_MOTE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 8.5);
    float halo = pow(max(0.0, 1.0 - d), 2.3) * 0.54;
    float crossH = exp(-abs(uv.y) * 22.0) * exp(-abs(uv.x) * 4.5);
    float crossV = exp(-abs(uv.x) * 22.0) * exp(-abs(uv.y) * 4.5);
    float star = (crossH + crossV) * 0.36 * (1.0 - d);
    float lum = core + halo + star;
    vec3 col = mix(vColor, vec3(0.96, 0.95, 0.86), clamp(core * 0.32, 0.0, 0.40));
    gl_FragColor = vec4(col * 0.94, clamp(lum * vAlpha, 0.0, 0.82));
  }
`;

const LOTUS_HALO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LOTUS_HALO_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  varying vec2 vUv;

  float ringBand(float r, float c, float w) {
    return smoothstep(w, 0.0, abs(r - c));
  }

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float ang = atan(vUv.y, vUv.x);
    float a1 = ang + uTime * 0.45;
    float a2 = ang - uTime * 0.72;
    float outer = ringBand(r, 0.84, 0.035) * 0.75 + ringBand(r, 0.62, 0.024) * 0.65;
    float petals = smoothstep(0.45, 0.88, sin(a1 * 8.0)) * smoothstep(0.11, 0.0, abs(r - 0.72)) * 0.78;
    float runes = smoothstep(0.48, 0.84, sin(a2 * 16.0)) * smoothstep(0.06, 0.0, abs(r - 0.84)) * 0.72;
    float wave = ringBand(r, fract(uTime * 0.36) * 0.92 + 0.06, 0.06) * (1.0 - r) * 0.55;
    float wash = exp(-r * r * 5.2) * 0.10;
    float boost = 0.42 + uPulse * 0.46;
    float alpha = clamp((outer + petals + runes + wave + wash) * boost * 0.44, 0.0, 0.50);
    if (alpha < 0.008) discard;
    vec3 cyan = vec3(0.30, 0.86, 0.96);
    vec3 gold = vec3(0.95, 0.78, 0.42);
    vec3 col = mix(cyan, gold, clamp(petals * 0.65 + uPulse * 0.32, 0.0, 1.0));
    gl_FragColor = vec4(col * 0.90, alpha);
  }
`;

const MOON_DISC_FRAG = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float disc = smoothstep(0.38, 0.32, r);
    // Subtle lunar mare shading inside the moon disc
    float mare = sin(vUv.x * 11.0 + 1.2) * cos(vUv.y * 9.0 - 0.6) * 0.06;
    float innerHalo = exp(-r * r * 6.5) * 0.34;
    float outerHalo = exp(-r * r * 2.2) * 0.12;
    vec3 coreCol = vec3(0.90, 0.95, 1.0) * (1.0 - mare * disc);
    vec3 haloCol = vec3(0.32, 0.66, 0.92);
    vec3 col = mix(haloCol, coreCol, clamp(disc + innerHalo * 0.45, 0.0, 1.0));
    float alpha = clamp(disc * 0.90 + innerHalo + outerHalo, 0.0, 0.86);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * 0.88, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Procedural Geometry Builders (Volcanic Ridges, Curved Torii Beams, Ribbons)
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash1d(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise1d(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1d(i) * (1 - u) + hash1d(i + 1) * u;
}

/** Multi-octave ridged FBM noise with craggy volcanic peaks and cliff terraces. */
function ridgedVolcanicFbm(x: number, seed: number): number {
  let sum = 0;
  let amp = 0.54;
  let freq = 1.0;
  let weight = 1.0;
  for (let o = 0; o < 5; o++) {
    const n = noise1d(x * freq + seed * 17.3 + o * 11.7);
    let ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    ridge = ridge * ridge * weight;
    weight = Math.min(1.0, Math.max(0.25, ridge * 1.45));
    sum += ridge * amp;
    freq *= 2.18;
    amp *= 0.48;
  }
  return sum;
}

interface VolcanicRidgeOpts {
  readonly xStart: number;
  readonly xEnd: number;
  readonly zBase: number;
  readonly zArc: number;
  readonly maxHeight: number;
  readonly depthThickness: number;
  readonly seed: number;
  readonly segsX: number;
  readonly segsY: number;
  readonly channelDipX?: number;
  readonly channelDipWidth?: number;
  readonly terraceSteps?: number;
}

/**
 * Builds a procedural 3D FBM-displaced jagged volcanic mountain ridge silhouette mesh
 * with stepped coastal cliff terraces, forward crag buttresses, and vertex elevation weights.
 */
function buildVolcanicRidgeGeometry(opts: VolcanicRidgeOpts): BufferGeometry {
  const { segsX, segsY, xStart, xEnd, zBase, zArc, maxHeight, depthThickness, seed } = opts;
  const cols = segsX + 1;
  const rows = segsY + 1;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const elevAttr = new Float32Array(cols * rows);
  const indices: number[] = [];

  const terraceSteps = opts.terraceSteps ?? 4.5;

  for (let ix = 0; ix < cols; ix++) {
    const u = ix / segsX;
    const x = xStart + (xEnd - xStart) * u;
    const env = Math.sin(u * Math.PI);
    const endTaper = Math.pow(Math.max(0, env), 0.55);

    // Optional open-bay channel dip so the moon & reflection stay dramatically framed
    let channelMask = 1.0;
    if (opts.channelDipX !== undefined && opts.channelDipWidth !== undefined) {
      const dx = (x - opts.channelDipX) / opts.channelDipWidth;
      channelMask = 1.0 - 0.78 * Math.exp(-dx * dx);
    }

    const crag = ridgedVolcanicFbm(u * 4.6, seed);
    const shoulder = noise1d(u * 3.1 + seed * 4.2) * 0.36;
    const secondaryCrag = ridgedVolcanicFbm(u * 8.4 + 2.3, seed + 7) * 0.22;
    // Soft-clamp upper peaks smoothly so volcanic caldera ridges never poke into needle-sharp pyramid spikes
    const shaped = Math.min(1.04, 0.16 + crag * 0.68 + shoulder + secondaryCrag);
    const rawH = shaped * endTaper * channelMask * maxHeight;

    // Gentle stepped volcanic cliff terrace profile
    const terraced = rawH * 0.78 + (Math.floor(rawH * terraceSteps / Math.max(1, maxHeight)) / terraceSteps) * maxHeight * 0.22;
    const ridgeTopY = Math.max(0.25, terraced);
    const arcZ = zBase + Math.pow((u - 0.5) * 2.0, 2.0) * zArc;

    for (let iy = 0; iy < rows; iy++) {
      const v = iy / segsY;
      const idx = iy * cols + ix;
      // Forward cliff-face crag protrusion + coastal talus foot extending toward the bay
      const faceNoise = (noise1d(u * 19.0 + v * 7.3 + seed * 5.1) - 0.5) * 2.0;
      const buttress = Math.sin(u * 23.0 + seed * 3.0) * (1.0 - v) * 0.55;
      const cliffStep = Math.sin(v * Math.PI * terraceSteps) * 0.24 * (1.0 - v * 0.5);
      const z = arcZ + (1.0 - v) * depthThickness + (faceNoise * 0.9 + buttress + cliffStep) * (depthThickness * 0.28);
      const y = -0.35 + v * (ridgeTopY + 0.35);

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      elevAttr[idx] = v;
    }
  }

  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setAttribute('aElev', new BufferAttribute(elevAttr, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a gracefully upward-curved Shinto/Kilika Torii kasagi or shimaki crossbeam. */
function makeCurvedToriiBeamGeometry(
  spanWidth: number,
  archRise: number,
  radiusX: number,
  radiusY: number,
  segments = 28,
): BufferGeometry {
  const pts: Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * 2 - 1; // -1..1
    const x = t * (spanWidth * 0.5);
    const y = Math.pow(Math.abs(t), 2.15) * archRise;
    pts.push(new Vector3(x, y, 0));
  }
  const curve = new CatmullRomCurve3(pts);
  const geo = new TubeGeometry(curve, segments, 1.0, 8, false);
  // Sculpt cross-section into an authentic rectangular/beveled eave lintel profile
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = Math.max(-1, Math.min(1, vx / Math.max(0.01, spanWidth * 0.5)));
    const centerY = Math.pow(Math.abs(t), 2.15) * archRise;
    const dy = vy - centerY;
    // Slight graceful flare toward the upward-curved eave tips
    const tipFlare = 1.0 + Math.pow(Math.abs(t), 2.4) * 0.24;
    pos.setY(i, centerY + dy * radiusY * tipFlare);
    pos.setZ(i, vz * radiusX * tipFlare);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeHelixRibbonGeometry(
  phaseOffset: number,
  radiusBottom: number,
  radiusTop: number,
  height: number,
  turns: number,
  tubeRadius: number,
): TubeGeometry {
  const pts: Vector3[] = [];
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = phaseOffset + t * Math.PI * 2 * turns;
    const rad = radiusBottom + (radiusTop - radiusBottom) * t + Math.sin(t * Math.PI) * 0.26;
    pts.push(new Vector3(Math.cos(ang) * rad, 0.14 + t * height, Math.sin(ang) * rad));
  }
  const curve = new CatmullRomCurve3(pts);
  return new TubeGeometry(curve, 64, tubeRadius, 6, false);
}

interface FloatingLantern {
  readonly group: Group;
  readonly paperMat: ShaderMaterial;
  readonly ringMat: ShaderMaterial;
  readonly baseY: number;
  readonly phase: number;
  readonly driftX: number;
  readonly driftZ: number;
  readonly originX: number;
  readonly originZ: number;
}

export function buildKilikaSendingVista(lowEffects = false): SendingVistaHandle {
  const group = new Group();
  group.name = 'title-vista:kilika-sending';

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const lights: Array<{ dispose(): void }> = [];
  const loadedRoots: Object3D[] = [];
  const mistMats: ShaderMaterial[] = [];
  const pilingRingMats: ShaderMaterial[] = [];
  const shrineLanternPaperMats: ShaderMaterial[] = [];

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  let disposed = false;
  let lastCamera: Camera | null = null;
  let yunaWrap: Group | null = null;
  let yunaMixer: AnimationMixer | null = null;
  let yunaIdleAction: AnimationAction | null = null;
  let yunaCastAction: AnimationAction | null = null;
  const yunaBaseYaw = -0.34;
  let castReturnTimer = 0;

  const moonDirection = new Vector3(0.18, 0.32, -0.93).normalize();

  // 1. Deep Indigo-Navy Starry Moonlit Kilika Night Sky Dome + Macalania Studio IBL
  const sky = createSpiraSkyDome('macalania-aurora', 400);
  (sky.material.uniforms['uTop']!.value as Color).setHex(0x010410);
  (sky.material.uniforms['uMid']!.value as Color).setHex(0x050e28);
  (sky.material.uniforms['uHorizon']!.value as Color).setHex(0x0d2648);
  (sky.material.uniforms['uGlow']!.value as Color).setHex(0x286284);
  (sky.material.uniforms['uAccent']!.value as Color).setHex(0x8fd6f2);
  (sky.material.uniforms['uSunDir']!.value as Vector3).copy(moonDirection);
  sky.material.uniforms['uStarStrength']!.value = 0.94;
  sky.material.uniforms['uSwirlStrength']!.value = 0.08;
  sky.material.uniforms['uCloudStrength']!.value = 0.22;

  const studioEnv = new SpiraStudioEnv('macalania');
  const origSkyBefore = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origSkyBefore.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    lastCamera = camera;
    if (!studioEnv.ready) studioEnv.build(renderer, scene, camera);
  };
  group.add(sky.mesh);

  // Crisp Luminous Spiran Moon elevated in the dark starry Kilika night sky
  const moonMat = trackMat(
    new ShaderMaterial({
      vertexShader: LOTUS_HALO_VERT,
      fragmentShader: MOON_DISC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  );
  const moonMesh = new Mesh(trackGeo(new PlaneGeometry(8.8, 8.8)), moonMat);
  moonMesh.name = 'kilika:moon';
  moonMesh.position.set(14.5, 20.5, -62);
  moonMesh.lookAt(-2.6, 1.85, 7.6);
  group.add(moonMesh);

  // 2. Calibrated Moonlit Night Bay Lighting + Real-Time 2048x2048 Shadows & Cool Silver Rim
  const moonKey = new DirectionalLight(0xa4d8ff, 1.48);
  moonKey.position.set(12, 22, -20);
  moonKey.target.position.set(YUNA_X, 0.5, YUNA_Z - 4.0);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
  moonKey.shadow.camera.near = 2;
  moonKey.shadow.camera.far = 68;
  moonKey.shadow.camera.left = -22;
  moonKey.shadow.camera.right = 22;
  moonKey.shadow.camera.top = 22;
  moonKey.shadow.camera.bottom = -22;
  moonKey.shadow.bias = -0.0005;
  moonKey.shadow.normalBias = 0.03;

  // Delicate cool silver moonlit rim light sculpting Yuna's silhouette against the dark sparkling ocean
  const moonRim = new DirectionalLight(0xc2e6ff, 1.28);
  moonRim.position.set(7.5, 9.5, -13.5);
  moonRim.target.position.set(YUNA_X, 1.0, YUNA_Z);

  const frontFill = new DirectionalLight(0xc8e4ff, 0.78);
  frontFill.position.set(-10, 8.5, 14);
  const lanternRim = new DirectionalLight(0xffae56, 0.76);
  lanternRim.position.set(9, 4.2, 6.5);
  const hemi = new HemisphereLight(0x4f7db4, 0x0a1c36, 0.58);
  const yunaGlowLight = new PointLight(0x58daff, 0.90, 7.5, 1.6);
  yunaGlowLight.position.set(YUNA_X, 1.35, YUNA_Z + 0.45);
  const sendingBurstLight = new PointLight(0xf6cf78, 0, 11, 1.6);
  sendingBurstLight.position.set(YUNA_X, 1.9, YUNA_Z);
  group.add(moonKey, moonKey.target, moonRim, moonRim.target, frontFill, lanternRim, hemi, yunaGlowLight, sendingBurstLight);
  lights.push(moonKey, moonRim, frontFill, lanternRim, hemi, yunaGlowLight, sendingBurstLight);

  // 3. 2026 Gerstner + Dual-Octave FBM Normal-Mapped Moonlit Ocean Surface
  const waterGeo = trackGeo(new CircleGeometry(WATER_RADIUS, lowEffects ? 64 : 96));
  const waterShader = {
    name: 'kilika-sending-water-2026',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uTime: { value: 0 },
      uYunaPos: { value: new Vector2(YUNA_X, YUNA_Z) },
      uMoonDir: { value: moonDirection.clone() },
      uPulseOrigin0: { value: new Vector2(YUNA_X, YUNA_Z) },
      uPulseOrigin1: { value: new Vector2(YUNA_X, YUNA_Z) },
      uPulseOrigin2: { value: new Vector2(YUNA_X, YUNA_Z) },
      uPulseOrigin3: { value: new Vector2(YUNA_X, YUNA_Z) },
      uPulseAge0: { value: -1 },
      uPulseAge1: { value: -1 },
      uPulseAge2: { value: -1 },
      uPulseAge3: { value: -1 },
    },
    vertexShader: KILIKA_WATER_VERT,
    fragmentShader: KILIKA_WATER_FRAG,
  };
  const water = new Reflector(waterGeo, {
    textureWidth: lowEffects ? 512 : 1024,
    textureHeight: lowEffects ? 288 : 576,
    multisample: lowEffects ? 0 : 4,
    clipBias: 0.003,
    shader: waterShader,
  });
  water.name = 'kilika:mirror-bay-water';
  water.rotation.x = -Math.PI / 2;
  const waterMat = water.material as ShaderMaterial;
  waterMat.side = DoubleSide;

  // Transparent shadow-catcher plane right atop the bay surface for real-time moonlit shadows of Yuna & Torii gates
  const waterShadowMat = trackMat(
    new ShadowMaterial({
      color: 0x030b1c,
      opacity: 0.28,
      transparent: true,
      depthWrite: false,
      side: FrontSide,
    }),
  );
  const waterShadowCatcher = new Mesh(trackGeo(new CircleGeometry(42, 48)), waterShadowMat);
  waterShadowCatcher.name = 'kilika:water-shadow-catcher';
  waterShadowCatcher.rotation.x = -Math.PI / 2;
  waterShadowCatcher.position.set(YUNA_X, 0.008, YUNA_Z - 8.0);
  waterShadowCatcher.receiveShadow = true;
  waterShadowCatcher.renderOrder = 2;

  const origWaterBefore = water.onBeforeRender;
  water.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    lastCamera = camera;
    const prevShadowVis = waterShadowCatcher.visible;
    waterShadowCatcher.visible = false;
    origWaterBefore.call(water, renderer, scene, camera, geometry, material, batch);
    waterShadowCatcher.visible = prevShadowVis;
  };
  group.add(water, waterShadowCatcher);

  // Subtle glowing turquoise-gold lotus ripple halo directly beneath Yuna's feet
  const footHaloMat = trackMat(
    new ShaderMaterial({
      vertexShader: LOTUS_HALO_VERT,
      fragmentShader: LOTUS_HALO_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uPulse: { value: 0 },
      },
    }),
  );
  const footHalo = new Mesh(trackGeo(new PlaneGeometry(2.5, 2.5)), footHaloMat);
  footHalo.name = 'kilika:yuna-water-halo';
  footHalo.rotation.x = -Math.PI / 2;
  footHalo.position.set(YUNA_X, 0.022, YUNA_Z);
  footHalo.renderOrder = 3;
  group.add(footHalo);

  // 4. Multi-Layered Procedural FBM-Displaced Jagged Volcanic Mountain Ridges + Coastal Mist + Cliff Village Lights
  const mountainGroup = new Group();
  mountainGroup.name = 'kilika:volcanic-archipelago';

  const makeRidgeMat = (baseHex: number, crestHex: number, mistHex: number, depthFog: number): ShaderMaterial =>
    trackMat(
      new ShaderMaterial({
        vertexShader: VOLCANIC_RIDGE_VERT,
        fragmentShader: VOLCANIC_RIDGE_FRAG,
        transparent: true,
        depthWrite: true,
        side: DoubleSide,
        uniforms: {
          uBaseColor: { value: new Color(baseHex) },
          uCrestColor: { value: new Color(crestHex) },
          uMistColor: { value: new Color(mistHex) },
          uMoonDir: { value: moonDirection.clone() },
          uDepthFog: { value: depthFog },
        },
      }),
    );

  // Layer 1 (Near Flanking Volcanic Headlands — left & right sea-cliff arms framing the bay mouth)
  const nearRidgeMat = makeRidgeMat(0x061022, 0x122a4d, 0x0d2444, 0.16);
  const leftHeadlandGeo = trackGeo(
    buildVolcanicRidgeGeometry({
      xStart: -78,
      xEnd: -5.5,
      zBase: -49,
      zArc: 11,
      maxHeight: 14.5,
      depthThickness: 7.5,
      seed: 13.7,
      segsX: lowEffects ? 56 : 92,
      segsY: 14,
      terraceSteps: 5,
    }),
  );
  const rightHeadlandGeo = trackGeo(
    buildVolcanicRidgeGeometry({
      xStart: 16.5,
      xEnd: 82,
      zBase: -47,
      zArc: 12,
      maxHeight: 13.4,
      depthThickness: 8.0,
      seed: 31.8,
      segsX: lowEffects ? 56 : 92,
      segsY: 14,
      terraceSteps: 5,
    }),
  );
  const leftHeadland = new Mesh(leftHeadlandGeo, nearRidgeMat);
  leftHeadland.name = 'kilika:volcanic-headland-left';
  const rightHeadland = new Mesh(rightHeadlandGeo, nearRidgeMat);
  rightHeadland.name = 'kilika:volcanic-headland-right';
  mountainGroup.add(leftHeadland, rightHeadland);

  // Layer 2 (Mid Kilika Volcanic Mountain Spine with dramatic crags & open central moon channel)
  const midRidgeMat = makeRidgeMat(0x091834, 0x1a3a64, 0x122c52, 0.42);
  const midRangeGeo = trackGeo(
    buildVolcanicRidgeGeometry({
      xStart: -88,
      xEnd: 92,
      zBase: -64,
      zArc: 14,
      maxHeight: 19.5,
      depthThickness: 9.0,
      seed: 47.9,
      segsX: lowEffects ? 68 : 112,
      segsY: 14,
      channelDipX: 11.5,
      channelDipWidth: 16.5,
      terraceSteps: 4,
    }),
  );
  const midRange = new Mesh(midRangeGeo, midRidgeMat);
  midRange.name = 'kilika:volcanic-ridge-mid';
  mountainGroup.add(midRange);

  // Layer 3 (Far Distant Misty Volcanic Caldera Horizon Range)
  const farRidgeMat = makeRidgeMat(0x0d2144, 0x224672, 0x15345c, 0.68);
  const farRangeGeo = trackGeo(
    buildVolcanicRidgeGeometry({
      xStart: -110,
      xEnd: 115,
      zBase: -82,
      zArc: 16,
      maxHeight: 22.0,
      depthThickness: 10.0,
      seed: 83.2,
      segsX: lowEffects ? 64 : 104,
      segsY: 12,
      channelDipX: 13.5,
      channelDipWidth: 20.0,
      terraceSteps: 3.5,
    }),
  );
  const farRange = new Mesh(farRangeGeo, farRidgeMat);
  farRange.name = 'kilika:volcanic-ridge-far';
  mountainGroup.add(farRange);

  // Layered Animated Coastal Mist Bands drifting gently between the 3 volcanic mountain layers
  const mistLayers: ReadonlyArray<{ z: number; y: number; w: number; h: number; speed: number; opacity: number; color: number }> = [
    { z: -43.5, y: 2.8, w: 128, h: 6.2, speed: 0.014, opacity: 0.16, color: 0x1d426c },
    { z: -56.5, y: 4.4, w: 158, h: 9.5, speed: -0.011, opacity: 0.22, color: 0x214a76 },
    { z: -72.0, y: 6.2, w: 186, h: 12.0, speed: 0.008, opacity: 0.24, color: 0x255280 },
  ];
  for (let i = 0; i < mistLayers.length; i++) {
    const ml = mistLayers[i]!;
    const mm = trackMat(
      new ShaderMaterial({
        vertexShader: COASTAL_MIST_VERT,
        fragmentShader: COASTAL_MIST_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: ml.speed },
          uOpacity: { value: ml.opacity },
          uColor: { value: new Color(ml.color) },
        },
      }),
    );
    mistMats.push(mm);
    const mistMesh = new Mesh(trackGeo(new PlaneGeometry(ml.w, ml.h)), mm);
    mistMesh.name = `kilika:coastal-mist-${i}`;
    mistMesh.position.set(2.0, ml.y, ml.z);
    mistMesh.renderOrder = 4;
    mountainGroup.add(mistMesh);
  }

  // Tiny warm twinkling distant Kilika cliff-village lights along the far terraced shoreline (placed cleanly forward of cliff face)
  const villageRng = mulberry32(2026092);
  const villageCount = lowEffects ? 52 : 96;
  const vPos = new Float32Array(villageCount * 3);
  const vSeed = new Float32Array(villageCount * 3);
  // 4 believable coastal Kilika stilt-village settlements framing both sides of the bay mouth
  const villageClusters: ReadonlyArray<readonly [number, number, number, number]> = [
    [-19.0, 12.5, -40.5, 0.35], // Left inner harbor village
    [-38.0, 14.0, -42.0, 0.50], // Far-left cliff hamlet
    [22.5, 11.5, -38.5, 0.35],  // Right inner Kilika port village
    [39.5, 14.5, -40.0, 0.55],  // Far-right terraced cliff homes
  ];
  for (let i = 0; i < villageCount; i++) {
    const cl = villageClusters[i % villageClusters.length]!;
    const spread = (villageRng() - 0.5) * 2.0;
    const vx = cl[0] + spread * cl[1];
    const vz = cl[2] + (villageRng() - 0.5) * 3.8;
    // Cluster near shoreline stilts + ascending cliff terraces
    const terraceBand = villageRng() < 0.68 ? cl[3] + villageRng() * 1.15 : cl[3] + 1.2 + villageRng() * 2.2;
    vPos[i * 3] = vx;
    vPos[i * 3 + 1] = terraceBand;
    vPos[i * 3 + 2] = vz;
    vSeed[i * 3] = villageRng();
    vSeed[i * 3 + 1] = villageRng();
    vSeed[i * 3 + 2] = villageRng();
  }
  const villageGeo = trackGeo(new BufferGeometry());
  villageGeo.setAttribute('position', new BufferAttribute(vPos, 3));
  villageGeo.setAttribute('aSeed', new BufferAttribute(vSeed, 3));
  const villageMat = trackMat(
    new ShaderMaterial({
      vertexShader: VILLAGE_LIGHT_VERT,
      fragmentShader: VILLAGE_LIGHT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  const villageLights = new Points(villageGeo, villageMat);
  villageLights.name = 'kilika:cliff-village-lights';
  villageLights.frustumCulled = false;
  mountainGroup.add(villageLights);
  group.add(mountainGroup);

  // 5. Ornate Weathered Kilika Shrine Torii Archways & Planked Wooden Jetty
  const toriiVermilionMat = trackMat(
    new MeshStandardMaterial({
      color: 0x52211b,
      roughness: 0.74,
      metalness: 0.06,
      emissive: 0x0b0405,
      emissiveIntensity: 0.4,
    }),
  );
  const toriiEaveDarkMat = trackMat(
    new MeshStandardMaterial({
      color: 0x191d2a,
      roughness: 0.58,
      metalness: 0.24,
    }),
  );
  const toriiBronzeMat = trackMat(
    new MeshStandardMaterial({
      color: 0x6a5738,
      roughness: 0.38,
      metalness: 0.82,
      emissive: 0x140d04,
      emissiveIntensity: 0.35,
    }),
  );
  const plaqueGoldMat = trackMat(
    new MeshStandardMaterial({
      color: 0xdab464,
      roughness: 0.36,
      metalness: 0.75,
      emissive: 0x543812,
      emissiveIntensity: 0.65,
    }),
  );
  const mossyBaseMat = trackMat(
    new MeshStandardMaterial({
      color: 0x152725,
      roughness: 0.42,
      metalness: 0.08,
    }),
  );
  const pierPlankMatA = trackMat(
    new MeshStandardMaterial({ color: 0x2e231e, roughness: 0.82, metalness: 0.05 }),
  );
  const pierPlankMatB = trackMat(
    new MeshStandardMaterial({ color: 0x251d1a, roughness: 0.86, metalness: 0.04 }),
  );
  const ropeMat = trackMat(
    new MeshStandardMaterial({ color: 0x5d4b34, roughness: 0.94, metalness: 0.02 }),
  );

  // Shared sculpted Torii geometries
  const hashiraGeo = trackGeo(new CylinderGeometry(0.145, 0.205, 4.35, 12));
  const mossyNemakiGeo = trackGeo(new CylinderGeometry(0.24, 0.31, 0.78, 12));
  const collarRingGeo = trackGeo(new TorusGeometry(0.175, 0.036, 8, 16));
  const midBandGeo = trackGeo(new CylinderGeometry(0.18, 0.185, 0.14, 12));
  const kasagiGeo = trackGeo(makeCurvedToriiBeamGeometry(6.3, 0.42, 0.24, 0.18, 28));
  const kasagiCapGeo = trackGeo(makeCurvedToriiBeamGeometry(6.48, 0.46, 0.28, 0.085, 28));
  const shimakiGeo = trackGeo(makeCurvedToriiBeamGeometry(5.65, 0.28, 0.16, 0.11, 24));
  const nukiGeo = trackGeo(new BoxGeometry(5.15, 0.22, 0.16));
  const kusabiWedgeGeo = trackGeo(new BoxGeometry(0.18, 0.34, 0.24));
  const gakuzukaFrameGeo = trackGeo(new BoxGeometry(0.62, 0.76, 0.14));
  const gakuzukaTabletGeo = trackGeo(new BoxGeometry(0.48, 0.62, 0.16));
  const gakuzukaGlyphGeo = trackGeo(new TorusGeometry(0.12, 0.022, 6, 12));
  const contactRingGeo = trackGeo(new PlaneGeometry(1.45, 1.45));

  // Shared miniature cedar lantern geometry (reused for floating lanterns, torii hanging lanterns, and pier lanterns)
  const cedarLacquerMat = trackMat(
    new MeshStandardMaterial({
      color: 0x2a150c,
      roughness: 0.46,
      metalness: 0.10,
    }),
  );
  const pagodaRoofMat = trackMat(
    new MeshStandardMaterial({
      color: 0x1b1210,
      roughness: 0.56,
      metalness: 0.16,
    }),
  );
  const raftOuterGeo = trackGeo(new BoxGeometry(0.44, 0.044, 0.44));
  const raftInnerGeo = trackGeo(new BoxGeometry(0.32, 0.036, 0.32));
  const cornerPostGeo = trackGeo(new BoxGeometry(0.024, 0.32, 0.024));
  const railBarGeo = trackGeo(new BoxGeometry(0.28, 0.020, 0.022));
  const shadeBoxGeo = trackGeo(new BoxGeometry(0.23, 0.28, 0.23));
  const pagodaEaveGeo = trackGeo(new BoxGeometry(0.36, 0.024, 0.36));
  const pagodaRoofGeo = trackGeo(new ConeGeometry(0.29, 0.125, 4));
  const pagodaFinialGeo = trackGeo(new SphereGeometry(0.026, 8, 6));
  const chainGeo = trackGeo(new CylinderGeometry(0.012, 0.012, 0.46, 6));
  const lanternWaterRingGeo = trackGeo(new PlaneGeometry(1.95, 1.95));

  const createLanternPaperMat = (phase: number): ShaderMaterial =>
    trackMat(
      new ShaderMaterial({
        vertexShader: LANTERN_PAPER_VERT,
        fragmentShader: LANTERN_PAPER_FRAG,
        transparent: true,
        depthWrite: true,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: phase },
        },
      }),
    );

  const buildCraftedLanternHousing = (phase: number, includeRaft: boolean): { housing: Group; paperMat: ShaderMaterial } => {
    const housing = new Group();
    const paperMat = createLanternPaperMat(phase);

    if (includeRaft) {
      const raft = new Mesh(raftOuterGeo, cedarLacquerMat);
      raft.position.y = 0.022;
      raft.receiveShadow = true;
      const plinth = new Mesh(raftInnerGeo, cedarLacquerMat);
      plinth.position.y = 0.056;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      housing.add(raft, plinth);
    } else {
      const baseTray = new Mesh(raftInnerGeo, cedarLacquerMat);
      baseTray.position.y = 0.056;
      housing.add(baseTray);
    }

    // 4 slender cedar corner frame posts
    for (const sx of [-0.125, 0.125]) {
      for (const sz of [-0.125, 0.125]) {
        const post = new Mesh(cornerPostGeo, cedarLacquerMat);
        post.position.set(sx, 0.22, sz);
        housing.add(post);
      }
    }
    // Lower & upper horizontal lattice rails framing the rice paper
    for (const ry of [0.088, 0.355]) {
      const rF = new Mesh(railBarGeo, cedarLacquerMat);
      rF.position.set(0, ry, 0.125);
      const rB = new Mesh(railBarGeo, cedarLacquerMat);
      rB.position.set(0, ry, -0.125);
      const rL = new Mesh(railBarGeo, cedarLacquerMat);
      rL.rotation.y = Math.PI / 2;
      rL.position.set(-0.125, ry, 0);
      const rR = new Mesh(railBarGeo, cedarLacquerMat);
      rR.rotation.y = Math.PI / 2;
      rR.position.set(0.125, ry, 0);
      housing.add(rF, rB, rL, rR);
    }

    // Translucent warm rice-paper shade with custom GLSL internal flickering candle gradient
    const shade = new Mesh(shadeBoxGeo, paperMat);
    shade.position.y = 0.22;
    housing.add(shade);

    // Overhanging miniature pagoda roof cap + bronze finial
    const eave = new Mesh(pagodaEaveGeo, pagodaRoofMat);
    eave.position.y = 0.382;
    const roof = new Mesh(pagodaRoofGeo, pagodaRoofMat);
    roof.position.y = 0.452;
    roof.rotation.y = Math.PI / 4;
    const finial = new Mesh(pagodaFinialGeo, toriiBronzeMat);
    finial.position.y = 0.525;
    housing.add(eave, roof, finial);

    return { housing, paperMat };
  };

  const createWaterContactRing = (x: number, z: number, scale: number, phase: number): Mesh => {
    const rm = trackMat(
      new ShaderMaterial({
        vertexShader: LOTUS_HALO_VERT,
        fragmentShader: PILING_CONTACT_RING_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: phase },
        },
      }),
    );
    pilingRingMats.push(rm);
    const mesh = new Mesh(contactRingGeo, rm);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.018, z);
    mesh.scale.setScalar(scale);
    mesh.renderOrder = 3;
    return mesh;
  };

  const buildOrnateToriiGate = (x: number, z: number, yaw: number, scale: number, seedPhase: number): void => {
    const g = new Group();
    g.name = `kilika:ornate-torii-${seedPhase}`;
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);

    const addPart = (mesh: Mesh): Mesh => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };

    // Tapered weathered vermilion-umber columns + mossy wet piling bases + bronze collar rings
    for (const side of [-1, 1]) {
      const colX = side * 1.96;
      const post = new Mesh(hashiraGeo, toriiVermilionMat);
      post.position.set(colX, 2.08, 0);
      post.rotation.z = side * 0.048;
      addPart(post);

      const base = new Mesh(mossyNemakiGeo, mossyBaseMat);
      base.position.set(colX * 1.045, 0.24, 0);
      addPart(base);

      // Aged bronze daiwa neck ring & mid-column collar
      const topCollar = new Mesh(collarRingGeo, toriiBronzeMat);
      topCollar.rotation.x = Math.PI / 2;
      topCollar.position.set(colX * 0.91, 4.02, 0);
      addPart(topCollar);

      const midCollar = new Mesh(midBandGeo, toriiBronzeMat);
      midCollar.position.set(colX * 0.94, 3.44, 0);
      midCollar.rotation.z = side * 0.048;
      addPart(midCollar);

      // Decorative protruding kusabi wedge where nuki pierces the column
      const wedge = new Mesh(kusabiWedgeGeo, toriiEaveDarkMat);
      wedge.position.set(colX * 0.94, 3.44, 0);
      addPart(wedge);
    }

    // Gracefully upward-curved kasagi top eave + dark roof cap + secondary shimaki beam
    const kasagi = new Mesh(kasagiGeo, toriiVermilionMat);
    kasagi.position.set(0, 4.24, 0);
    addPart(kasagi);

    const kasagiCap = new Mesh(kasagiCapGeo, toriiEaveDarkMat);
    kasagiCap.position.set(0, 4.38, 0);
    addPart(kasagiCap);

    const shimaki = new Mesh(shimakiGeo, toriiEaveDarkMat);
    shimaki.position.set(0, 4.04, 0);
    addPart(shimaki);

    // Nuki tie-beam with bronze end caps
    const nuki = new Mesh(nukiGeo, toriiVermilionMat);
    nuki.position.set(0, 3.44, 0);
    addPart(nuki);

    // Central shrine plaque (gakuzuka) with bronze frame & golden Spiran crest
    const plaqueFrame = new Mesh(gakuzukaFrameGeo, toriiBronzeMat);
    plaqueFrame.position.set(0, 3.74, 0);
    addPart(plaqueFrame);
    const plaqueTablet = new Mesh(gakuzukaTabletGeo, toriiEaveDarkMat);
    plaqueTablet.position.set(0, 3.74, 0);
    addPart(plaqueTablet);
    const glyphF = new Mesh(gakuzukaGlyphGeo, plaqueGoldMat);
    glyphF.position.set(0, 3.75, 0.088);
    g.add(glyphF);

    // Pair of crafted wooden hanging shrine lanterns suspended beneath the nuki crossbar
    for (const side of [-1.22, 1.22]) {
      const chain = new Mesh(chainGeo, toriiBronzeMat);
      chain.position.set(side, 3.16, 0);
      g.add(chain);
      const { housing, paperMat } = buildCraftedLanternHousing(seedPhase + side * 1.7, false);
      housing.position.set(side, 2.54, 0);
      housing.scale.setScalar(0.95);
      shrineLanternPaperMats.push(paperMat);
      g.add(housing);
    }

    group.add(g);

    // Water-contact ripple rings around both Torii piling footprints in world space
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const side of [-1, 1]) {
      const lx = side * 2.04 * scale;
      const wx = x + lx * cosY;
      const wz = z - lx * sinY;
      group.add(createWaterContactRing(wx, wz, 1.35 * scale, seedPhase + side * 0.9));
    }
  };

  // Frame the Kilika Bay horizon with two iconic ornate Kilika Shrine Torii Archways
  buildOrnateToriiGate(14.5, -22.5, -0.32, 1.55, 1.2);
  buildOrnateToriiGate(-7.8, -26.0, 0.28, 1.32, 4.7);

  // Weathered Planked Wooden Jetty with Mossy Pilings, Mooring Bollards & Draped Hemp Ropes
  const pierGroup = new Group();
  pierGroup.name = 'kilika:wooden-pier';
  const pierStart = new Vector3(9.2, 0.78, -9.0);
  const pierEnd = new Vector3(12.2, 0.78, -22.2);
  const pierDir = pierEnd.clone().sub(pierStart);
  const pierLen = pierDir.length();
  const pierYaw = Math.atan2(pierDir.x, pierDir.z);

  const pierLocal = new Group();
  pierLocal.position.copy(pierStart);
  pierLocal.rotation.y = pierYaw;

  // Twin heavy longitudinal cedar stringers underneath the planks
  const stringerGeo = trackGeo(new BoxGeometry(0.18, 0.16, pierLen + 0.4));
  for (const sx of [-0.95, 0.95]) {
    const st = new Mesh(stringerGeo, pierPlankMatB);
    st.position.set(sx, -0.09, pierLen * 0.5);
    st.castShadow = true;
    st.receiveShadow = true;
    pierLocal.add(st);
  }

  // Individual weathered timber deck planks with subtle organic height & pitch variation
  const plankGeo = trackGeo(new BoxGeometry(2.68, 0.065, 0.42));
  const plankRng = mulberry32(8842);
  const plankCount = lowEffects ? 20 : 28;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1);
    const plank = new Mesh(plankGeo, i % 3 === 0 ? pierPlankMatB : pierPlankMatA);
    plank.position.set((plankRng() - 0.5) * 0.06, (plankRng() - 0.5) * 0.016, t * pierLen);
    plank.rotation.z = (plankRng() - 0.5) * 0.018;
    plank.rotation.y = (plankRng() - 0.5) * 0.016;
    plank.castShadow = true;
    plank.receiveShadow = true;
    pierLocal.add(plank);
  }

  // Weathered timber pilings with mossy waterline collars, mooring rope posts & pier lanterns
  const pilingGeo = trackGeo(new CylinderGeometry(0.11, 0.135, 1.85, 10));
  const pilingMossGeo = trackGeo(new CylinderGeometry(0.145, 0.175, 0.55, 10));
  const bollardCapGeo = trackGeo(new CylinderGeometry(0.13, 0.12, 0.07, 10));
  const leftPostTops: Vector3[] = [];
  const rightPostTops: Vector3[] = [];
  const pilingPairs = 7;

  for (let i = 0; i < pilingPairs; i++) {
    const pz = (i / (pilingPairs - 1)) * pierLen;
    for (const side of [-1, 1]) {
      const px = side * 1.18;
      const isBollard = i % 2 === 0;
      const topY = isBollard ? 0.62 : 0.18;
      const pil = new Mesh(pilingGeo, pierPlankMatB);
      pil.position.set(px, topY - 0.92, pz);
      pil.castShadow = true;
      pil.receiveShadow = true;
      pierLocal.add(pil);

      const moss = new Mesh(pilingMossGeo, mossyBaseMat);
      moss.position.set(px, -0.68, pz);
      pierLocal.add(moss);

      if (isBollard) {
        const cap = new Mesh(bollardCapGeo, toriiBronzeMat);
        cap.position.set(px, topY + 0.02, pz);
        pierLocal.add(cap);
        const ropeAnchor = new Vector3(px, topY - 0.08, pz);
        if (side < 0) leftPostTops.push(ropeAnchor);
        else rightPostTops.push(ropeAnchor);
      }

      // Waterline contact foam ring in world coordinates
      const worldPt = new Vector3(px, 0, pz).applyAxisAngle(new Vector3(0, 1, 0), pierYaw).add(pierStart);
      group.add(createWaterContactRing(worldPt.x, worldPt.z, 0.72, i * 1.1 + side));
    }

    // Crafted wooden pier-post lanterns along the bay-facing side of the jetty
    if (i === 0 || i === 3 || i === 6) {
      const { housing, paperMat } = buildCraftedLanternHousing(11.3 + i * 2.1, false);
      housing.position.set(-1.18, 0.66, pz);
      housing.scale.setScalar(0.86);
      shrineLanternPaperMats.push(paperMat);
      pierLocal.add(housing);
    }
  }

  // Sagging hemp mooring ropes draped organically between bollard posts
  const addMooringRopeSpan = (posts: readonly Vector3[]): void => {
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i]!;
      const b = posts[i + 1]!;
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= 0.34;
      mid.x += a.x < 0 ? -0.05 : 0.05;
      const curve = new CatmullRomCurve3([a, mid, b]);
      const ropeMesh = new Mesh(trackGeo(new TubeGeometry(curve, 14, 0.024, 6, false)), ropeMat);
      ropeMesh.castShadow = true;
      pierLocal.add(ropeMesh);
    }
  };
  addMooringRopeSpan(leftPostTops);
  addMooringRopeSpan(rightPostTops);
  pierGroup.add(pierLocal);
  group.add(pierGroup);

  // 6. Crafted Floating Kilika Wooden Water-Lanterns Drifting Across the Moonlit Bay
  const lanterns: FloatingLantern[] = [];
  const lanternPlacements: ReadonlyArray<readonly [number, number, number]> = [
    [-4.8, -3.4, 0.96],
    [-2.4, -7.8, 1.05],
    [-6.2, -11.5, 0.92],
    [-1.2, -15.2, 1.0],
    [4.4, -2.6, 1.02],
    [6.4, -6.2, 1.10],
    [3.8, -11.4, 0.94],
    [8.2, -12.6, 1.0],
    [0.6, -9.2, 0.90],
    [5.8, -17.4, 0.96],
    [-3.8, -18.5, 0.88],
    [2.6, -21.0, 0.94],
    [7.4, -2.2, 0.90],
    [-0.6, -4.6, 0.84],
    [10.2, -7.5, 0.96],
    [-7.6, -6.4, 0.92],
  ];
  const lanternCount = lowEffects ? 10 : lanternPlacements.length;
  for (let i = 0; i < lanternCount; i++) {
    const [lx, lz, sc] = lanternPlacements[i]!;
    const phase = i * 1.37;
    const lg = new Group();
    lg.name = `kilika:floating-lantern-${i}`;
    lg.scale.setScalar(sc);

    const { housing, paperMat } = buildCraftedLanternHousing(phase, true);
    lg.add(housing);

    const ringMat = trackMat(
      new ShaderMaterial({
        vertexShader: LOTUS_HALO_VERT,
        fragmentShader: LANTERN_WATER_RING_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: phase },
        },
      }),
    );
    const pool = new Mesh(lanternWaterRingGeo, ringMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.015;
    pool.renderOrder = 3;
    lg.add(pool);

    lg.position.set(lx, 0, lz);
    lg.rotation.y = phase * 0.65;
    group.add(lg);
    lanterns.push({
      group: lg,
      paperMat,
      ringMat,
      baseY: 0,
      phase,
      driftX: 0.14 + (i % 3) * 0.05,
      driftZ: 0.12 + ((i + 1) % 3) * 0.04,
      originX: lx,
      originZ: lz,
    });
  }

  // Warm floating lantern bounce lights reflecting softly in the mirror water
  const warmLanternLightA = new PointLight(0xffad52, 2.35, 16, 1.5);
  warmLanternLightA.position.set(5.2, 0.68, -4.5);
  const warmLanternLightB = new PointLight(0xffa44a, 1.85, 16, 1.5);
  warmLanternLightB.position.set(-4.2, 0.68, -6.8);
  group.add(warmLanternLightA, warmLanternLightB);
  lights.push(warmLanternLightA, warmLanternLightB);

  // 7. Continuous Ambient Spira Spirit Motes + Dedicated Kilika Ascending Column around Yuna
  const pyreflies = new SpiraPyreflies({
    theme: 'macalania',
    count: lowEffects ? 85 : 190,
    radius: 22,
    height: 11,
    minY: 0.12,
    center: [1.8, 0, -9],
    sizeScale: 1.12,
  });
  group.add(pyreflies.points);

  const rng = mulberry32(2026091);
  const buildMoteCloud = (count: number, vert: string, uniforms: Record<string, { value: unknown }>): { points: Points; mat: ShaderMaterial } => {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const cCyan = new Color(0x6eeeff);
    const cGold = new Color(0xffdd7e);
    const cIvory = new Color(0xfff7e2);
    const tmp = new Color();
    for (let i = 0; i < count; i++) {
      seed[i * 3] = rng();
      seed[i * 3 + 1] = i / count;
      seed[i * 3 + 2] = rng();
      const pick = rng();
      if (pick < 0.48) tmp.copy(cCyan).lerp(cGold, rng() * 0.25);
      else if (pick < 0.84) tmp.copy(cGold).lerp(cCyan, rng() * 0.22);
      else tmp.copy(cIvory);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    const geo = trackGeo(new BufferGeometry());
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new BufferAttribute(seed, 3));
    geo.setAttribute('aColor', new BufferAttribute(col, 3));
    const mat = trackMat(
      new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: SPIRIT_MOTE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms,
      }),
    );
    const pts = new Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 22;
    return { points: pts, mat };
  };

  const ambientColumn = buildMoteCloud(lowEffects ? 70 : 145, AMBIENT_MOTE_VERT, {
    uTime: { value: 0 },
    uOrigin: { value: new Vector2(YUNA_X, YUNA_Z) },
  });
  ambientColumn.points.name = 'kilika:ascending-sending-motes';
  group.add(ambientColumn.points);

  // 8. Interactive Sending PulseFX: Twin Ascending Golden-Turquoise Spiral Ribbons + ~140 Embers
  const ribbonGroup = new Group();
  ribbonGroup.name = 'kilika:sending-ribbons';
  ribbonGroup.position.set(YUNA_X, 0, YUNA_Z);
  ribbonGroup.visible = false;

  const ribbonGeoA = trackGeo(makeHelixRibbonGeometry(0, 0.55, 1.65, 6.2, 2.35, 0.055));
  const ribbonGeoB = trackGeo(makeHelixRibbonGeometry(Math.PI, 0.55, 1.65, 6.2, 2.35, 0.055));
  const ribbonMatA = trackMat(
    new ShaderMaterial({
      vertexShader: SENDING_RIBBON_VERT,
      fragmentShader: SENDING_RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0x64ecff) },
        uColorB: { value: new Color(0xffe084) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    }),
  );
  const ribbonMatB = trackMat(
    new ShaderMaterial({
      vertexShader: SENDING_RIBBON_VERT,
      fragmentShader: SENDING_RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0xffd872) },
        uColorB: { value: new Color(0x72f2ff) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    }),
  );
  const ribbonMeshA = new Mesh(ribbonGeoA, ribbonMatA);
  const ribbonMeshB = new Mesh(ribbonGeoB, ribbonMatB);
  ribbonMeshA.renderOrder = 20;
  ribbonMeshB.renderOrder = 20;
  ribbonGroup.add(ribbonMeshA, ribbonMeshB);
  group.add(ribbonGroup);

  const pulseEmberCloud = buildMoteCloud(lowEffects ? 96 : 144, PULSE_EMBER_VERT, {
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uOrigin: { value: new Vector2(YUNA_X, YUNA_Z) },
  });
  pulseEmberCloud.points.name = 'kilika:sending-pulse-embers';
  pulseEmberCloud.points.visible = false;
  group.add(pulseEmberCloud.points);

  // Pulse state (4 overlapping water ripple slots + active Sending burst spectacle)
  const pulseAges = [-1, -1, -1, -1];
  const pulseOrigins = [
    new Vector2(YUNA_X, YUNA_Z),
    new Vector2(YUNA_X, YUNA_Z),
    new Vector2(YUNA_X, YUNA_Z),
    new Vector2(YUNA_X, YUNA_Z),
  ];
  let nextPulseSlot = 0;
  let burstAge = -1;
  const burstDuration = 2.85;

  const raycaster = new Raycaster();
  const waterPlane = new Plane(new Vector3(0, 1, 0), 0);
  const hitPoint = new Vector3();
  const ndcTmp = new Vector2();

  const resolveWaterHit = (ndcX?: number, ndcY?: number): [number, number] => {
    if (typeof ndcX === 'number' && typeof ndcY === 'number' && Number.isFinite(ndcX) && Number.isFinite(ndcY) && lastCamera) {
      ndcTmp.set(Math.max(-1, Math.min(1, ndcX)), Math.max(-1, Math.min(1, ndcY)));
      raycaster.setFromCamera(ndcTmp, lastCamera);
      if (raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
        const dist = Math.hypot(hitPoint.x - YUNA_X, hitPoint.z - YUNA_Z);
        if (dist < 28 && hitPoint.z < 9) {
          return [hitPoint.x, hitPoint.z];
        }
      }
    }
    return [YUNA_X, YUNA_Z];
  };

  const triggerSendingPulse = (ndcX?: number, ndcY?: number): void => {
    if (disposed) return;
    const [wx, wz] = resolveWaterHit(ndcX, ndcY);

    // 1. Always spawn a ripple at the clicked water point (plus one at Yuna's feet if clicked elsewhere)
    const slot = nextPulseSlot % PULSE_SLOT_COUNT;
    nextPulseSlot = (nextPulseSlot + 1) % PULSE_SLOT_COUNT;
    pulseOrigins[slot]!.set(wx, wz);
    pulseAges[slot] = 0;

    if (Math.hypot(wx - YUNA_X, wz - YUNA_Z) > 0.65) {
      const ySlot = nextPulseSlot % PULSE_SLOT_COUNT;
      nextPulseSlot = (nextPulseSlot + 1) % PULSE_SLOT_COUNT;
      pulseOrigins[ySlot]!.set(YUNA_X, YUNA_Z);
      pulseAges[ySlot] = 0;
    }

    // 2. Launch twin ascending golden-turquoise spiral ribbons + ~140 luminous spirit embers around Yuna
    burstAge = 0;
    ribbonGroup.visible = true;
    pulseEmberCloud.points.visible = true;

    // 3. Crossfade Yuna into her serene Summoner cast gesture and return gently to calm idle
    if (yunaCastAction && yunaIdleAction) {
      yunaCastAction.reset();
      yunaCastAction.setLoop(LoopOnce, 1);
      yunaCastAction.clampWhenFinished = false;
      yunaCastAction.timeScale = 0.72;
      yunaIdleAction.crossFadeTo(yunaCastAction, 0.28, false);
      yunaCastAction.play();
      castReturnTimer = 1.65;
    }

    // 4. Play ethereal Kilika Sending chime SFX (guarded cleanly for headless/parallel safety)
    if (hasSfx('sending-chime')) {
      audio.playSfx('sending-chime');
    }
  };

  group.userData['sendingVista'] = { triggerSendingPulse };

  // 9. Stream Authentic Square Enix FFX HD Yuna + Summoner Staff (`yuna.glb` + `yuna-weapon.glb`)
  const base = spiraBaseUrl();
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    const [yunaBytes, staffBytes] = await Promise.all([
      fetchGlb(`${base}models-exp/spira-hd/yuna.glb`),
      fetchGlb(`${base}models-exp/spira-hd/yuna-weapon.glb`),
    ]);
    if (!yunaBytes || disposed) return;
    try {
      const gltf = await loader.parseAsync(yunaBytes, '');
      if (disposed) return;
      const body = gltf.scene;
      body.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (mats.every((mat) => /cloth_ribbon/i.test(mat?.name || ''))) {
          m.visible = false;
          return;
        }
        m.frustumCulled = false;
        m.castShadow = true;
        m.receiveShadow = true;
        for (const mat of mats) {
          const std = mat as MeshStandardMaterial;
          if (std?.isMeshStandardMaterial) {
            std.side = DoubleSide;
            if (std.map) std.map.anisotropy = 8;
            if (std.normalMap) std.normalMap.anisotropy = 8;
            const skinBoost = /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
            patchSpiraPbr(std, { biome: 'macalania', role: 'hero', skinBoost, hasAuthoredPbr: true });
          }
        }
      });

      const pickClip = (names: readonly string[]): AnimationClip | undefined => {
        for (const n of names) {
          const exact = gltf.animations.find((c) => c.name.toLowerCase() === n);
          if (exact) return exact;
        }
        return undefined;
      };

      if (gltf.animations.length > 0) {
        yunaMixer = new AnimationMixer(body);
        const idleClip =
          pickClip(['idle', 'cast_hold', 'idle2', 'victory_loop']) ?? gltf.animations[0]!;
        const castClip = pickClip(['cast2', 'cast', 'skill', 'cast_windup']);
        yunaIdleAction = yunaMixer.clipAction(idleClip);
        yunaIdleAction.setLoop(LoopRepeat, Infinity);
        yunaIdleAction.timeScale = 0.56;
        yunaIdleAction.play();
        if (castClip) {
          yunaCastAction = yunaMixer.clipAction(castClip);
        }
        yunaMixer.update(0.45);
      }

      // Measure posed body BEFORE attaching her Summoner Staff so Yuna grounds cleanly on the mirror water
      const box = computePosedBox(body);
      const fit = new Group();
      if (!box.isEmpty()) {
        const sz = box.getSize(new Vector3());
        const ctr = box.getCenter(new Vector3());
        body.position.set(-ctr.x, -box.min.y, -ctr.z);
        fit.scale.setScalar(YUNA_HEIGHT / Math.max(sz.y, 0.1));
      }
      fit.add(body);

      // Attach Yuna's authentic FFX HD Summoner Staff cleanly onto her right hand (`SkeletonNode_24`)
      if (staffBytes && !disposed) {
        try {
          const staffGltf = await loader.parseAsync(staffBytes, '');
          if (!disposed) {
            const staffRoot = staffGltf.scene;
            staffRoot.traverse((o) => {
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
                    std.emissiveIntensity = 1.05;
                  }
                  patchSpiraPbr(std, { biome: 'macalania', role: 'hero', surface: 'weapon', hasAuthoredPbr: true });
                }
              }
            });
            const attachBone = body.getObjectByName('SkeletonNode_24');
            if (attachBone) {
              staffRoot.quaternion.set(1, 0, 0, 0);
              attachBone.add(staffRoot);
            } else {
              staffRoot.position.set(0.32, 0.0, 0.14);
              fit.add(staffRoot);
            }
          }
        } catch {
          // Non-fatal cosmetic staff load
        }
      }

      const wrap = new Group();
      wrap.name = 'kilika-hero:yuna';
      wrap.position.set(YUNA_X, 0.015, YUNA_Z);
      wrap.rotation.y = yunaBaseYaw;
      wrap.add(fit);
      group.add(wrap);
      loadedRoots.push(wrap);
      yunaWrap = wrap;
    } catch {
      // Non-fatal cosmetic vista cast
    }
  });

  let pointerX = 0;
  let pointerY = 0;
  let vortexEnergy = 0;

  return {
    id: 'kilika',
    label: 'Kilika Bay · The Sending',
    group,
    fogColor: 0x050e24,
    fogNear: 34,
    fogFar: 155,
    baseCam: new Vector3(-2.6, 1.85, 7.6),
    baseLook: new Vector3(0.45, 1.38, -2.5),
    orbitPivot: new Vector3(YUNA_X, 1.0, YUNA_Z),
    setPointer(nx: number, ny: number): void {
      pointerX = nx;
      pointerY = ny;
      vortexEnergy = 1;
    },
    triggerSendingPulse,
    update(t: number, dt: number): void {
      sky.update(t);
      waterMat.uniforms['uTime']!.value = t;
      footHaloMat.uniforms['uTime']!.value = t;
      ambientColumn.mat.uniforms['uTime']!.value = t;
      villageMat.uniforms['uTime']!.value = t;
      for (const mm of mistMats) mm.uniforms['uTime']!.value = t;
      for (const rm of pilingRingMats) rm.uniforms['uTime']!.value = t;
      for (const pm of shrineLanternPaperMats) pm.uniforms['uTime']!.value = t;

      // Advance Yuna's calm Sending stance & graceful sway atop the bay water
      if (yunaMixer) {
        yunaMixer.update(dt);
        if (castReturnTimer > 0) {
          castReturnTimer -= dt;
          if (castReturnTimer <= 0 && yunaIdleAction && yunaCastAction) {
            yunaIdleAction.reset();
            yunaIdleAction.play();
            yunaCastAction.crossFadeTo(yunaIdleAction, 0.45, false);
          }
        }
      }
      if (yunaWrap) {
        yunaWrap.position.y = 0.015 + Math.sin(t * 1.15) * 0.012;
        yunaWrap.rotation.y = yunaBaseYaw + Math.sin(t * 0.62) * 0.055;
        yunaWrap.rotation.z = Math.sin(t * 0.78) * 0.016;
      }

      // Gently bob & rock crafted Kilika floating water-lanterns on the Gerstner bay swell
      for (const l of lanterns) {
        l.group.position.y = l.baseY + Math.sin(t * 1.32 + l.phase) * 0.026;
        l.group.position.x = l.originX + Math.sin(t * 0.34 + l.phase) * l.driftX;
        l.group.position.z = l.originZ + Math.cos(t * 0.28 + l.phase) * l.driftZ;
        l.group.rotation.y = l.phase * 0.65 + Math.sin(t * 0.38 + l.phase) * 0.22;
        l.group.rotation.x = Math.sin(t * 1.12 + l.phase * 1.3) * 0.036;
        l.group.rotation.z = Math.cos(t * 1.04 + l.phase * 0.9) * 0.036;
        l.paperMat.uniforms['uTime']!.value = t;
        l.ringMat.uniforms['uTime']!.value = t;
      }
      warmLanternLightA.intensity = 2.25 + Math.sin(t * 3.1) * 0.22;
      warmLanternLightB.intensity = 1.75 + Math.cos(t * 2.6 + 1.1) * 0.18;

      // Update overlapping concentric Sending water ripple slots
      let maxRippleBoost = 0;
      for (let i = 0; i < PULSE_SLOT_COUNT; i++) {
        if (pulseAges[i]! >= 0) {
          pulseAges[i]! += dt;
          if (pulseAges[i]! > 3.25) {
            pulseAges[i] = -1;
          } else {
            const f = Math.sin(Math.min(1, pulseAges[i]! / 1.4) * Math.PI);
            if (f > maxRippleBoost) maxRippleBoost = f;
          }
        }
        (waterMat.uniforms[`uPulseOrigin${i}`]!.value as Vector2).copy(pulseOrigins[i]!);
        waterMat.uniforms[`uPulseAge${i}`]!.value = pulseAges[i]!;
      }

      // Update twin ascending spiral light ribbons & ~140 rising Sending pulse embers
      if (burstAge >= 0) {
        burstAge += dt;
        const p = Math.min(1, burstAge / burstDuration);
        const env = Math.sin(Math.min(1, p / 0.14) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.72) / 0.28));
        ribbonGroup.rotation.y = t * 1.15 + p * 2.6;
        ribbonMatA.uniforms['uTime']!.value = t;
        ribbonMatA.uniforms['uProgress']!.value = p;
        ribbonMatA.uniforms['uOpacity']!.value = env * 0.66;
        ribbonMatB.uniforms['uTime']!.value = t;
        ribbonMatB.uniforms['uProgress']!.value = p;
        ribbonMatB.uniforms['uOpacity']!.value = env * 0.62;

        pulseEmberCloud.mat.uniforms['uProgress']!.value = p;
        pulseEmberCloud.mat.uniforms['uTime']!.value = t;

        sendingBurstLight.intensity = env * 1.75;
        sendingBurstLight.position.y = 1.4 + p * 3.4;
        yunaGlowLight.intensity = 0.90 + env * 0.80;
        footHaloMat.uniforms['uPulse']!.value = Math.max(env * 0.85, maxRippleBoost * 0.7);

        if (burstAge >= burstDuration) {
          burstAge = -1;
          ribbonGroup.visible = false;
          pulseEmberCloud.points.visible = false;
          sendingBurstLight.intensity = 0;
          yunaGlowLight.intensity = 0.90;
        }
      } else {
        footHaloMat.uniforms['uPulse']!.value = maxRippleBoost * 0.55;
        yunaGlowLight.intensity = 0.88 + Math.sin(t * 2.2) * 0.12;
      }

      // Ambient Spira spirit motes respond softly to pointer & Sending pulses
      if (vortexEnergy > 0.005) vortexEnergy = Math.max(0, vortexEnergy - dt * 0.45);
      const pulseLift = burstAge >= 0 ? 1.15 : 0;
      pyreflies.setVortex(
        YUNA_X + pointerX * 3.2,
        1.8 - pointerY * 1.4,
        YUNA_Z - 1.2,
        Math.max(vortexEnergy * 0.75, pulseLift),
      );
      pyreflies.setIntensity(1 + (burstAge >= 0 ? 0.55 : 0), 1 + (burstAge >= 0 ? 0.35 : 0));
      pyreflies.update(t);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      lastCamera = null;
      delete group.userData['sendingVista'];
      yunaMixer?.stopAllAction();
      yunaMixer = null;
      yunaIdleAction = null;
      yunaCastAction = null;
      yunaWrap = null;
      for (const r of loadedRoots) {
        disposeSkeletonsUnder(r);
        r.removeFromParent();
      }
      loadedRoots.length = 0;
      mistMats.length = 0;
      pilingRingMats.length = 0;
      shrineLanternPaperMats.length = 0;
      lanterns.length = 0;
      pyreflies.dispose();
      water.dispose();
      waterMat.dispose();
      for (const g of geometries) g.dispose();
      geometries.length = 0;
      for (const m of materials) m.dispose();
      materials.length = 0;
      for (const l of lights) l.dispose();
      lights.length = 0;
      studioEnv.dispose();
      sky.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
