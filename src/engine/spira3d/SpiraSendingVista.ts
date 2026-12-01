/**
 * Kilika Bay · The Sending — 4th Live 3D Title Screen Vista (`src/engine/spira3d/SpiraSendingVista.ts`).
 *
 * Recreates Final Fantasy X's unforgettable moonlit Kilika twilight Sending atop calm mirror water:
 *  - Mirror-reflective dark-cobalt bay water (`Reflector` + custom Kilika GLSL shader) with
 *    animated moonlight shimmer path, continuous gentle concentric ripples around Yuna's feet,
 *    and interactive multi-ripple Sending pulse rings on water click or `Space`
 *  - Authentic Square Enix FFX HD Yuna (`models-exp/spira-hd/yuna.glb`) holding her Summoner Staff
 *    (`yuna-weapon.glb` attached to `SkeletonNode_24`), shaded matte-filmic via `patchSpiraPbr`
 *    with `biome: 'macalania'` (zero plastic sheen)
 *  - Deep indigo-turquoise starry moonlit sky, luminous moon & lunar halo, distant silhouetted
 *    Kilika wooden harbor piers, torii shrine archways, far tropical headlands, and drifting
 *    warm-glowing Kilika floating lotus lanterns
 *  - Continuous ascending golden-cyan Sending spirit motes spiraling around Yuna, plus interactive
 *    `triggerSendingPulse()` releasing luminous water ripples, twin ascending golden-turquoise
 *    spiral light ribbons twirling skyward around Yuna's staff, and ~140 rising spirit embers
 */

import {
  AdditiveBlending,
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Plane,
  PlaneGeometry,
  PointLight,
  Points,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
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
const WATER_RADIUS = 72;
const PULSE_SLOT_COUNT = 4;

// ---------------------------------------------------------------------------
// Custom GLSL Shaders — Kilika Moonlit Water, Sending Ribbons & Spirit Embers
// ---------------------------------------------------------------------------

const KILIKA_WATER_VERT = /* glsl */ `
  uniform mat4 textureMatrix;
  varying vec4 vProj;
  varying vec3 vWP;
  void main() {
    vProj = textureMatrix * vec4(position, 1.0);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(3.7, 5.1);
      a *= 0.5;
    }
    return v;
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
    float lotus = 0.72 + 0.28 * sin(ang * 8.0 + age * 2.4 - d * 2.0);
    float glow = (ring1 + ring2 + ring3) * lotus * fade;
    float wave = sin((d - front) * 12.0) * exp(-abs(d - front) * 2.2) * fade;
    return vec2(glow, wave);
  }

  void main() {
    vec2 p = vWP.xz;
    float distFromOrigin = length(p);
    float normR = clamp(distFromOrigin / 72.0, 0.0, 1.0);

    vec3 V = normalize(cameraPosition - vWP);
    float ndotv = clamp(V.y, 0.0, 1.0);
    float fresnel = mix(0.24, 0.68, pow(1.0 - ndotv, 2.8));

    // Gentle Kilika bay swell + fine moonlit capillary ripples
    float w1 = fbm(p * 0.42 + vec2(uTime * 0.10, -uTime * 0.07)) - 0.5;
    float w2 = fbm(p * 0.95 + vec2(-uTime * 0.13, uTime * 0.09)) - 0.5;

    // Continuous serene concentric water ripples expanding from Yuna's feet
    vec2 fromYuna = p - uYunaPos;
    float dy = length(fromYuna);
    float footPhase1 = fract(uTime * 0.34);
    float footPhase2 = fract(uTime * 0.34 + 0.5);
    float r1 = footPhase1 * 4.4 + 0.16;
    float r2 = footPhase2 * 4.4 + 0.16;
    float footRing1 = exp(-pow((dy - r1) * 5.6, 2.0)) * (1.0 - footPhase1) * smoothstep(0.0, 0.14, footPhase1);
    float footRing2 = exp(-pow((dy - r2) * 5.6, 2.0)) * (1.0 - footPhase2) * smoothstep(0.0, 0.14, footPhase2);
    float footGlowPool = exp(-dy * dy * 1.95) * (0.10 + 0.03 * sin(uTime * 2.2));
    float footShimmer = (footRing1 + footRing2) * 0.42 + footGlowPool;
    float footWave = (sin(dy * 9.5 - uTime * 3.1) * exp(-dy * 0.48)) * 0.42;

    // Interactive Sending pulse waves (up to 4 overlapping ripples)
    vec2 p0 = evalPulseRipple(p, uPulseOrigin0, uPulseAge0);
    vec2 p1 = evalPulseRipple(p, uPulseOrigin1, uPulseAge1);
    vec2 p2 = evalPulseRipple(p, uPulseOrigin2, uPulseAge2);
    vec2 p3 = evalPulseRipple(p, uPulseOrigin3, uPulseAge3);
    float pulseGlow = p0.x + p1.x + p2.x + p3.x;
    float pulseWave = p0.y + p1.y + p2.y + p3.y;

    vec2 distort = vec2(w1 * 0.72 + w2 * 0.38, w2 * 0.65 - w1 * 0.35) * 0.0085;
    vec2 radialDir = dy > 0.001 ? fromYuna / dy : vec2(0.0);
    distort += radialDir * (footWave * 0.0042 + pulseWave * 0.011);

    // 3-tap soft mirror reflection sample
    vec3 refl = vec3(0.0);
    for (int i = -1; i <= 1; i++) {
      vec4 pj = vProj;
      pj.xy += (distort + vec2(0.0, float(i) * 0.0018)) * pj.w;
      refl += texture2DProj(tDiffuse, pj).rgb;
    }
    refl /= 3.0;
    // Cap HDR reflection peaks so moonlit sky/ribbons reflect crisply without blooming into whiteout
    refl = min(refl, vec3(0.85));

    // Deep midnight dark-cobalt Kilika twilight bay water body
    vec3 deepCobalt = vec3(0.008, 0.018, 0.056);
    vec3 midBay = vec3(0.014, 0.038, 0.098);
    vec3 horizonMist = vec3(0.024, 0.062, 0.135);
    vec3 waterBody = mix(deepCobalt, midBay, smoothstep(0.08, 0.55, normR));
    waterBody = mix(waterBody, horizonMist, smoothstep(0.55, 0.98, normR) * 0.55);

    // Restrained shimmering lunar reflection path dancing across the bay waves (muted directly around Yuna)
    vec3 N = normalize(vec3(
      (w1 + w2) * 0.16 + radialDir.x * (footWave * 0.12 + pulseWave * 0.22),
      1.0,
      (w2 - w1) * 0.16 + radialDir.y * (footWave * 0.12 + pulseWave * 0.22)
    ));
    vec3 L = normalize(uMoonDir);
    vec3 H = normalize(L + V);
    float moonSpec = pow(max(dot(N, H), 0.0), 160.0) * 0.32 + pow(max(dot(N, H), 0.0), 36.0) * 0.07;
    float glitter = smoothstep(0.56, 0.90, noise(p * 3.8 + vec2(uTime * 0.45, -uTime * 0.32))) * pow(max(dot(N, H), 0.0), 42.0);
    float yunaClear = smoothstep(0.65, 3.4, dy);
    vec3 moonShimmer = vec3(0.56, 0.86, 1.0) * (moonSpec + glitter * 0.24) * (0.22 + 0.78 * yunaClear) * (1.0 - smoothstep(0.72, 0.98, normR));

    // Luminous turquoise-gold ripples around Yuna and Sending pulses (tasteful non-blowout HDR)
    vec3 cyanCol = vec3(0.32, 0.84, 0.96);
    vec3 goldCol = vec3(0.96, 0.78, 0.42);
    vec3 footTint = mix(cyanCol, goldCol, 0.28 + 0.18 * sin(uTime * 1.4 - dy * 1.8));
    vec3 pulseTint = mix(cyanCol, goldCol, clamp(0.45 + 0.35 * sin(uTime * 3.2 - dy * 2.2), 0.0, 1.0));

    float edgeFade = 1.0 - smoothstep(0.74, 1.0, normR);
    vec3 col = mix(waterBody, refl * 0.62 + waterBody * 0.14, fresnel * (0.42 + 0.58 * edgeFade));
    col += moonShimmer * 0.62;
    col += footTint * footShimmer * 0.42;
    col += pulseTint * clamp(pulseGlow, 0.0, 0.85) * 0.46;

    // Smooth atmospheric blend into the dark night bay horizon fog
    col = mix(horizonMist * 0.48, col, 0.28 + 0.72 * edgeFade);
    gl_FragColor = vec4(col, 1.0);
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
    float alpha = clamp(span * endSoft * (0.42 + 0.58 * facing) * shimmer * uOpacity, 0.0, 0.76);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, vUv.x + 0.18 * sin(uTime * 3.0 + vUv.x * 8.0)));
    col = mix(col, vec3(0.98, 0.95, 0.84), pow(facing, 3.2) * 0.18);
    gl_FragColor = vec4(col * 0.96, alpha);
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
    vAlpha = env * tw * 0.88;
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
    vAlpha = pop * tw * 0.96;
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
    vec3 col = mix(vColor, vec3(0.98, 0.96, 0.88), clamp(core * 0.35, 0.0, 0.42));
    gl_FragColor = vec4(col * 0.96, clamp(lum * vAlpha, 0.0, 0.84));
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
    float alpha = clamp((outer + petals + runes + wave + wash) * boost * 0.44, 0.0, 0.52);
    if (alpha < 0.008) discard;
    vec3 cyan = vec3(0.32, 0.86, 0.96);
    vec3 gold = vec3(0.96, 0.80, 0.44);
    vec3 col = mix(cyan, gold, clamp(petals * 0.65 + uPulse * 0.32, 0.0, 1.0));
    gl_FragColor = vec4(col * 0.92, alpha);
  }
`;

const MOON_DISC_FRAG = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float disc = smoothstep(0.38, 0.32, r);
    float innerHalo = exp(-r * r * 6.5) * 0.34;
    float outerHalo = exp(-r * r * 2.2) * 0.12;
    vec3 coreCol = vec3(0.90, 0.95, 1.0);
    vec3 haloCol = vec3(0.32, 0.66, 0.92);
    vec3 col = mix(haloCol, coreCol, clamp(disc + innerHalo * 0.45, 0.0, 1.0));
    float alpha = clamp(disc * 0.90 + innerHalo + outerHalo, 0.0, 0.86);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * 0.90, alpha);
  }
`;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
  let yunaBaseYaw = -0.34;
  let castReturnTimer = 0;

  // 1. Deep Indigo-Navy Starry Moonlit Kilika Night Sky Dome + Macalania Studio IBL
  const sky = createSpiraSkyDome('macalania-aurora', 380);
  (sky.material.uniforms['uTop']!.value as Color).setHex(0x010410);
  (sky.material.uniforms['uMid']!.value as Color).setHex(0x050d26);
  (sky.material.uniforms['uHorizon']!.value as Color).setHex(0x0c2444);
  (sky.material.uniforms['uGlow']!.value as Color).setHex(0x286284);
  (sky.material.uniforms['uAccent']!.value as Color).setHex(0x8fd6f2);
  (sky.material.uniforms['uSunDir']!.value as Vector3).set(0.14, 0.34, -0.93).normalize();
  sky.material.uniforms['uStarStrength']!.value = 0.92;
  sky.material.uniforms['uSwirlStrength']!.value = 0.08;
  sky.material.uniforms['uCloudStrength']!.value = 0.20;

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
  const moonMesh = new Mesh(trackGeo(new PlaneGeometry(8.6, 8.6)), moonMat);
  moonMesh.name = 'kilika:moon';
  moonMesh.position.set(14.5, 20.5, -62);
  moonMesh.lookAt(-2.6, 1.85, 7.6);
  group.add(moonMesh);

  // 2. Calibrated Moonlit Night Bay Lighting (crisp lunar key + subtle warm harbor lantern fill, zero whiteout)
  const moonKey = new DirectionalLight(0x9ed4ff, 1.42);
  moonKey.position.set(12, 22, -22);
  const frontFill = new DirectionalLight(0xd6ebff, 0.88);
  frontFill.position.set(-10, 9, 14);
  const lanternRim = new DirectionalLight(0xffb45c, 0.82);
  lanternRim.position.set(9, 4.5, 7);
  const hemi = new HemisphereLight(0x4f7db4, 0x0b1a36, 0.62);
  const yunaGlowLight = new PointLight(0x5edcff, 0.95, 7.5, 1.6);
  yunaGlowLight.position.set(YUNA_X, 1.35, YUNA_Z + 0.45);
  const sendingBurstLight = new PointLight(0xf6cf78, 0, 11, 1.6);
  sendingBurstLight.position.set(YUNA_X, 1.9, YUNA_Z);
  group.add(moonKey, frontFill, lanternRim, hemi, yunaGlowLight, sendingBurstLight);
  lights.push(moonKey, frontFill, lanternRim, hemi, yunaGlowLight, sendingBurstLight);

  // 3. Mirror-Reflective Dark-Cobalt Kilika Bay Water with Expanding Ripple Shader
  const waterGeo = trackGeo(new CircleGeometry(WATER_RADIUS, lowEffects ? 56 : 72));
  const waterShader = {
    name: 'kilika-sending-water',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uTime: { value: 0 },
      uYunaPos: { value: new Vector2(YUNA_X, YUNA_Z) },
      uMoonDir: { value: new Vector3(0.14, 0.34, -0.93).normalize() },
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
  const origWaterBefore = water.onBeforeRender;
  water.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    lastCamera = camera;
    origWaterBefore.call(water, renderer, scene, camera, geometry, material, batch);
  };
  group.add(water);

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

  // 4. Silhouetted Kilika Wooden Pier, Torii Shrine Archways & Far Bay Headlands
  const silhouetteWoodMat = trackMat(
    new MeshStandardMaterial({ color: 0x161c2e, roughness: 0.92, metalness: 0.04 }),
  );
  const darkRoofMat = trackMat(
    new MeshStandardMaterial({ color: 0x0e1424, roughness: 0.90, metalness: 0.06 }),
  );
  const headlandMat = trackMat(
    new MeshBasicMaterial({ color: 0x08142b }),
  );
  const harborLampMat = trackMat(
    new MeshBasicMaterial({
      color: 0xffc870,
      transparent: true,
      opacity: 0.92,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  const postGeo = trackGeo(new CylinderGeometry(0.14, 0.18, 4.2, 8));
  const beamGeo = trackGeo(new CylinderGeometry(0.16, 0.16, 1.0, 8));
  const lampCoreGeo = trackGeo(new SphereGeometry(0.16, 10, 8));

  const buildToriiGate = (x: number, z: number, yaw: number, scale: number): void => {
    const g = new Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);

    const leftPost = new Mesh(postGeo, silhouetteWoodMat);
    leftPost.position.set(-1.95, 2.0, 0);
    leftPost.rotation.z = -0.045;
    const rightPost = new Mesh(postGeo, silhouetteWoodMat);
    rightPost.position.set(1.95, 2.0, 0);
    rightPost.rotation.z = 0.045;

    // Upper kasagi lintel + lower nuki crossbar
    const topLintel = new Mesh(beamGeo, darkRoofMat);
    topLintel.rotation.z = Math.PI / 2;
    topLintel.scale.set(1.35, 5.4, 1.55);
    topLintel.position.set(0, 4.18, 0);

    const subBar = new Mesh(beamGeo, silhouetteWoodMat);
    subBar.rotation.z = Math.PI / 2;
    subBar.scale.set(0.85, 4.5, 0.85);
    subBar.position.set(0, 3.45, 0);

    // Subtle curved end-caps on the Kilika archway eaves
    const capGeo = trackGeo(new CylinderGeometry(0.08, 0.22, 0.72, 6));
    const capL = new Mesh(capGeo, darkRoofMat);
    capL.position.set(-2.78, 4.32, 0);
    capL.rotation.z = 0.92;
    const capR = new Mesh(capGeo, darkRoofMat);
    capR.position.set(2.78, 4.32, 0);
    capR.rotation.z = -0.92;

    // Pair of warm glowing harbor lanterns suspended beneath the shrine crossbar
    for (const side of [-1.25, 1.25]) {
      const orb = new Mesh(lampCoreGeo, harborLampMat);
      orb.position.set(side, 2.98, 0);
      g.add(orb);
    }

    g.add(leftPost, rightPost, topLintel, subBar, capL, capR);
    group.add(g);
  };

  // Frame the bay horizon with iconic Kilika wooden torii archways & stilt piers
  buildToriiGate(14.5, -22.5, -0.32, 1.55);
  buildToriiGate(-7.8, -26.0, 0.28, 1.32);

  // Silhouetted wooden pier walkway on stilts jutting into the right-rear bay
  const pierGroup = new Group();
  pierGroup.name = 'kilika:wooden-pier';
  const deckGeo = trackGeo(new PlaneGeometry(2.6, 16.0));
  const deck = new Mesh(deckGeo, silhouetteWoodMat);
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(10.8, 0.78, -15.5);
  deck.rotation.z = -0.22;
  pierGroup.add(deck);
  for (let i = 0; i < 7; i++) {
    const pz = -9.0 - i * 2.2;
    const px = 9.2 + i * 0.48;
    for (const dx of [-1.05, 1.05]) {
      const piling = new Mesh(postGeo, silhouetteWoodMat);
      piling.scale.set(0.55, 0.42, 0.55);
      piling.position.set(px + dx, 0.35, pz);
      pierGroup.add(piling);
    }
    if (i === 0 || i === 3 || i === 6) {
      const lamp = new Mesh(lampCoreGeo, harborLampMat);
      lamp.scale.setScalar(0.75);
      lamp.position.set(px - 1.05, 1.48, pz);
      pierGroup.add(lamp);
    }
  }
  group.add(pierGroup);

  // Far misty tropical island silhouettes anchoring the twilight horizon
  const moundGeo = trackGeo(new SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const headlands: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-28, -56, 26, 6.2, 14],
    [36, -54, 24, 7.5, 14],
    [2, -64, 22, 3.6, 10],
  ];
  for (const [hx, hz, sx, sy, sz] of headlands) {
    const hill = new Mesh(moundGeo, headlandMat);
    hill.position.set(hx, -0.4, hz);
    hill.scale.set(sx, sy, sz);
    group.add(hill);
  }

  // 5. Warm Glowing Kilika Harbor Floating Lanterns Drifting Across the Bay
  const lanterns: FloatingLantern[] = [];
  const lanternBaseGeo = trackGeo(new CylinderGeometry(0.24, 0.18, 0.07, 8));
  const lanternShadeGeo = trackGeo(new CylinderGeometry(0.15, 0.19, 0.28, 8, 1, true));
  const lanternGlowGeo = trackGeo(new PlaneGeometry(1.55, 1.55));

  const lanternWoodMat = trackMat(new MeshStandardMaterial({ color: 0x3b2416, roughness: 0.86, metalness: 0.04 }));
  const lanternPaperMat = trackMat(
    new MeshBasicMaterial({
      color: 0xffd284,
      transparent: true,
      opacity: 0.92,
      side: DoubleSide,
    }),
  );
  const lanternPoolMat = trackMat(
    new ShaderMaterial({
      vertexShader: LOTUS_HALO_VERT,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          float g = exp(-r * r * 5.2);
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.34), g * 0.42);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }),
  );

  const lanternPlacements: ReadonlyArray<readonly [number, number, number]> = [
    [-4.8, -3.4, 0.95],
    [-2.4, -7.8, 1.05],
    [-6.2, -11.5, 0.9],
    [-1.2, -15.2, 1.0],
    [4.4, -2.6, 1.0],
    [6.4, -6.2, 1.1],
    [3.8, -11.4, 0.92],
    [8.2, -12.6, 1.0],
    [0.6, -9.2, 0.88],
    [5.8, -17.4, 0.95],
    [-3.8, -18.5, 0.85],
    [2.6, -21.0, 0.92],
    [7.4, -2.2, 0.88],
    [-0.6, -4.6, 0.82],
    [10.2, -7.5, 0.95],
    [-7.6, -6.4, 0.9],
  ];
  const lanternCount = lowEffects ? 10 : lanternPlacements.length;
  for (let i = 0; i < lanternCount; i++) {
    const [lx, lz, sc] = lanternPlacements[i]!;
    const lg = new Group();
    lg.scale.setScalar(sc);
    const raft = new Mesh(lanternBaseGeo, lanternWoodMat);
    raft.position.y = 0.03;
    const shade = new Mesh(lanternShadeGeo, lanternPaperMat);
    shade.position.y = 0.20;
    const core = new Mesh(lampCoreGeo, harborLampMat);
    core.scale.setScalar(0.55);
    core.position.y = 0.19;
    const pool = new Mesh(lanternGlowGeo, lanternPoolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.015;
    lg.add(raft, shade, core, pool);
    lg.position.set(lx, 0, lz);
    group.add(lg);
    lanterns.push({
      group: lg,
      baseY: 0,
      phase: i * 1.17,
      driftX: 0.14 + (i % 3) * 0.05,
      driftZ: 0.12 + ((i + 1) % 3) * 0.04,
      originX: lx,
      originZ: lz,
    });
  }

  // Warm floating lantern bounce lights reflecting softly in the mirror water
  const warmLanternLightA = new PointLight(0xffb45c, 2.4, 15, 1.5);
  warmLanternLightA.position.set(5.2, 0.65, -4.5);
  const warmLanternLightB = new PointLight(0xffa952, 1.8, 16, 1.5);
  warmLanternLightB.position.set(-4.2, 0.65, -6.8);
  group.add(warmLanternLightA, warmLanternLightB);
  lights.push(warmLanternLightA, warmLanternLightB);

  // 6. Continuous Ambient Spira Spirit Motes + Dedicated Kilika Ascending Column around Yuna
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

  // 7. Interactive Sending PulseFX: Twin Ascending Golden-Turquoise Spiral Ribbons + ~140 Embers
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

  // 8. Stream Authentic Square Enix FFX HD Yuna + Summoner Staff (`yuna.glb` + `yuna-weapon.glb`)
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
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mat of mats) {
                const std = mat as MeshStandardMaterial;
                if (std?.isMeshStandardMaterial) {
                  std.side = DoubleSide;
                  if (std.map) std.map.anisotropy = 8;
                  if (std.normalMap) std.normalMap.anisotropy = 8;
                  if (std.emissiveMap) {
                    std.emissive.setRGB(1, 1, 1);
                    std.emissiveIntensity = 1.15;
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
    fogNear: 30,
    fogFar: 145,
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

      // Gently bob floating Kilika harbor lanterns on the bay swell
      for (const l of lanterns) {
        l.group.position.y = l.baseY + Math.sin(t * 1.35 + l.phase) * 0.028;
        l.group.position.x = l.originX + Math.sin(t * 0.34 + l.phase) * l.driftX;
        l.group.position.z = l.originZ + Math.cos(t * 0.28 + l.phase) * l.driftZ;
        l.group.rotation.y = Math.sin(t * 0.42 + l.phase) * 0.24;
      }
      warmLanternLightA.intensity = 2.25 + Math.sin(t * 3.1) * 0.22;
      warmLanternLightB.intensity = 1.7 + Math.cos(t * 2.6 + 1.1) * 0.18;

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
        ribbonMatA.uniforms['uOpacity']!.value = env * 0.68;
        ribbonMatB.uniforms['uTime']!.value = t;
        ribbonMatB.uniforms['uProgress']!.value = p;
        ribbonMatB.uniforms['uOpacity']!.value = env * 0.64;

        pulseEmberCloud.mat.uniforms['uProgress']!.value = p;
        pulseEmberCloud.mat.uniforms['uTime']!.value = t;

        sendingBurstLight.intensity = env * 1.85;
        sendingBurstLight.position.y = 1.4 + p * 3.4;
        yunaGlowLight.intensity = 0.95 + env * 0.85;
        footHaloMat.uniforms['uPulse']!.value = Math.max(env * 0.85, maxRippleBoost * 0.7);

        if (burstAge >= burstDuration) {
          burstAge = -1;
          ribbonGroup.visible = false;
          pulseEmberCloud.points.visible = false;
          sendingBurstLight.intensity = 0;
          yunaGlowLight.intensity = 0.95;
        }
      } else {
        footHaloMat.uniforms['uPulse']!.value = maxRippleBoost * 0.55;
        yunaGlowLight.intensity = 0.92 + Math.sin(t * 2.2) * 0.14;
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
