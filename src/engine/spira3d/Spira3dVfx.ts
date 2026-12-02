/**
 * True World-Space 3D Battle VFX for Echoes of Spira (`src/engine/spira3d/Spira3dVfx.ts`).
 *
 * Delivers rich Painterly PBR combat feedback synchronized with 3D arenas & actors:
 *  - World-space 3D elemental bursts (Slash, Fire, Ice, Thunder, Water, Heal, Buff, Holy, Dark, Overdrive)
 *  - Real 3D traveling projectiles (`spawnProjectile`): Fireballs, Ice Spears, Water Orbs, Dark Bolts,
 *    and **Wakka's spinning Blitzball** (parabolic lob -> bounce impact -> return arc!)
 *  - Curved 3D weapon slash ribbons (`spawnWeaponArc`) + dash speed wisps
 *  - Persistent 3D status auras (`syncStatusAura`): Zombie pale-emerald spirit wisps & cursed boot rune,
 *    Darkness twilight-indigo shoulder ribbons, Poison violet-magenta shimmer droplets, Silence pale-cyan seal,
 *    Haste golden-amber wind trails, Protect/Shell grazing-edge Fresnel hex-auras, and Regen warm emerald motes
 *  - Dynamic `PointLight` illumination so spells and impacts bounce real light off 3D heroes and floors
 */

import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import {
  SpiraUltimateFx,
  ULTIMATE_META,
  classifyFormChangeUltimate,
  classifySignatureUltimate,
  type BattleScarKind,
  type UltimateKind,
  type UltimateMeta,
} from './SpiraUltimateFx.ts';

export {
  ULTIMATE_META,
  classifyFormChangeUltimate,
  classifySignatureUltimate,
  type BattleScarKind,
  type UltimateKind,
  type UltimateMeta,
};

const SLASH_RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SLASH_RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    // Tapered glowing crescent ribbon sweeping smoothly from leading tip to fading wake
    float sweepHead = clamp(uProgress * 1.35, 0.0, 1.15);
    float trailMask = smoothstep(sweepHead - 0.72, sweepHead, vUv.x) * (1.0 - smoothstep(sweepHead, sweepHead + 0.14, vUv.x));
    float endTaper = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float coreBand = pow(sin(vUv.y * 3.14159265), 1.6);
    float streaks = 0.72 + 0.28 * sin(vUv.y * 18.0 - uProgress * 10.0);
    float alpha = clamp(trailMask * endTaper * coreBand * streaks * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorB, uColorA, smoothstep(0.25, 0.9, coreBand));
    col = mix(col, vec3(1.0), pow(coreBand, 4.0) * 0.65);
    gl_FragColor = vec4(col * 1.55, alpha);
  }
`;

const SHOCKWAVE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  varying vec2 vUv;
  void main() {
    vec2 d = (vUv - 0.5) * 2.0;
    float r = length(d);
    if (r > 1.0) discard;
    float front = clamp(uProgress * 0.94, 0.02, 0.96);
    float mainRing = exp(-pow((r - front) * 11.5, 2.0));
    float softHalo = exp(-pow((r - front * 0.88) * 5.2, 2.0)) * 0.34;
    float innerRing = exp(-pow((r - front * 0.64) * 15.0, 2.0)) * 0.48;
    float ang = atan(d.y, d.x);
    float wisps = 0.74 + 0.26 * sin(ang * 12.0 + uProgress * 5.5 + r * 4.0);
    float edgeSoft = smoothstep(1.0, 0.72, r);
    float fade = (1.0 - smoothstep(0.50, 1.0, uProgress)) * smoothstep(0.0, 0.08, uProgress);
    float alpha = clamp((mainRing + innerRing + softHalo) * wisps * edgeSoft * fade, 0.0, 1.0);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColor, vec3(1.0, 0.96, 0.90), mainRing * 0.42);
    gl_FragColor = vec4(col * 1.28, alpha * 0.76);
  }
`;

const VOLUMETRIC_ORB_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = normalize(position);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_ORB_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  void main() {
    float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
    // Soft volumetric falloff: dissolves cleanly toward the silhouette so ZERO hard sphere outline appears
    float volumeFalloff = pow(ndotv, 1.35);
    float hotCore = pow(ndotv, 3.2);
    vec3 p = vLocalPos;
    float swirlA = sin(p.x * 7.5 + uTime * 5.2 + cos(p.y * 6.0 - uTime * 3.8) * 1.6);
    float swirlB = cos(p.y * 8.5 - uTime * 4.6 + sin(p.z * 7.0 + uTime * 4.1) * 1.5);
    float filaments = 0.52 + 0.48 * clamp((swirlA * swirlB) * 0.65 + 0.35, 0.0, 1.0);
    float alpha = clamp(volumeFalloff * (0.58 + 0.42 * filaments) * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorB, uColorA, clamp(filaments * 0.75 + hotCore * 0.45, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.96, 0.90), hotCore * 0.36);
    gl_FragColor = vec4(col * 1.24, alpha);
  }
`;

let cachedVolumetricGlowTex: CanvasTexture | null | undefined;
let cachedVolumetricRingTex: CanvasTexture | null | undefined;

/**
 * Procedural soft-radial HDR plasma texture (smooth Gaussian glow core + delicate wispy filaments),
 * built once and cached across all 3D VFX sprites so every spark, ember, and flare reads as volumetric plasma.
 */
export function getVolumetricGlowTexture(): CanvasTexture | null {
  if (cachedVolumetricGlowTex !== undefined) return cachedVolumetricGlowTex;
  if (typeof document === 'undefined') {
    cachedVolumetricGlowTex = null;
    return null;
  }
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedVolumetricGlowTex = null;
    return null;
  }

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    const dy = (y - half) / half;
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const r = Math.hypot(dx, dy);
      const idx = (y * size + x) * 4;
      if (r >= 1.0) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }
      const ang = Math.atan2(dy, dx);
      // Smooth dual-Gaussian volumetric core + delicate swirling plasma filament ring
      const core = Math.exp(-r * r * 14.5);
      const halo = Math.exp(-r * r * 4.4) * 0.62;
      const filamentRing =
        Math.exp(-Math.pow((r - 0.44) * 6.8, 2)) *
        (0.22 + 0.16 * Math.sin(ang * 5.0 + r * 5.5) * Math.cos(ang * 3.0 - r * 3.2));
      const outerWisp =
        Math.exp(-Math.pow((r - 0.68) * 7.5, 2)) * (0.10 + 0.08 * Math.cos(ang * 7.0 - r * 4.0));
      const edgeFade = Math.max(0, 1 - r * r * r);
      const val = Math.min(1, (core * 0.92 + halo + Math.max(0, filamentRing) + Math.max(0, outerWisp)) * edgeFade);
      const rgb = Math.round(Math.min(255, (0.76 + core * 0.24) * 255));
      data[idx] = rgb;
      data[idx + 1] = rgb;
      data[idx + 2] = rgb;
      data[idx + 3] = Math.round(val * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedVolumetricGlowTex = tex;
  return tex;
}

/**
 * Procedural soft-radial volumetric shockwave ripple texture (smooth double-peaked Gaussian plasma rings),
 * replacing hard-edged geometric `RingGeometry` bands across ground ripples and expanding shockwaves.
 */
export function getVolumetricRingTexture(): CanvasTexture | null {
  if (cachedVolumetricRingTex !== undefined) return cachedVolumetricRingTex;
  if (typeof document === 'undefined') {
    cachedVolumetricRingTex = null;
    return null;
  }
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    cachedVolumetricRingTex = null;
    return null;
  }

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    const dy = (y - half) / half;
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const r = Math.hypot(dx, dy);
      const idx = (y * size + x) * 4;
      if (r >= 1.0) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }
      const ang = Math.atan2(dy, dx);
      const outer = Math.exp(-Math.pow((r - 0.72) / 0.11, 2));
      const inner = Math.exp(-Math.pow((r - 0.45) / 0.095, 2)) * 0.46;
      const veil = Math.exp(-Math.pow((r - 0.62) / 0.22, 2)) * 0.22;
      const wisp = 0.78 + 0.22 * Math.sin(ang * 9.0 + r * 6.0);
      const edgeFade = Math.min(1, r / 0.12) * Math.max(0, (1.0 - r) / 0.18);
      const val = Math.min(1, (outer + inner + veil) * wisp * Math.min(1, edgeFade));
      const rgb = Math.round(Math.min(255, (0.82 + outer * 0.18) * 255));
      data[idx] = rgb;
      data[idx + 1] = rgb;
      data[idx + 2] = rgb;
      data[idx + 3] = Math.round(val * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedVolumetricRingTex = tex;
  return tex;
}

const OVERDRIVE_FRESNEL_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const OVERDRIVE_FRESNEL_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    // Pure grazing-edge Fresnel halo: 0.0 across the interior so hero face & weapon stay 100% clear!
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 3.6);
    float alpha = rim * uOpacity;
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorB, uColorA, smoothstep(0.18, 0.9, rim));
    gl_FragColor = vec4(col * 1.12, alpha);
  }
`;

const STATUS_HEX_FRESNEL_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = normalize(position);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STATUS_HEX_FRESNEL_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  float hexEdge(vec2 p) {
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float d = max(abs(gv.x), dot(abs(gv), normalize(r)));
    return smoothstep(0.40, 0.49, d);
  }

  void main() {
    // Pure grazing-edge Fresnel barrier: interior stays 0% alpha so faces & weapons stay unobstructed!
    float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
    float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 2.75);
    if (rim < 0.03) discard;

    float ang = atan(vLocalPos.z, vLocalPos.x);
    vec2 hexUv = vec2(ang * 3.2 + uTime * 0.35, vLocalPos.y * 5.2 - uTime * 0.25);
    float hexLine = hexEdge(hexUv);
    float shimmer = 0.78 + 0.22 * sin(vLocalPos.y * 8.0 - uTime * 2.8 + ang * 2.0);
    float pattern = mix(0.28, 1.0, hexLine) * shimmer;
    float vertMask = smoothstep(-0.92, -0.35, vLocalPos.y) * smoothstep(0.95, 0.42, vLocalPos.y);
    float alpha = clamp(rim * pattern * vertMask * uOpacity, 0.0, 0.62);
    if (alpha < 0.008) discard;
    vec3 col = mix(uColorB, uColorA, clamp(hexLine * 0.7 + rim * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.04, alpha);
  }
`;

const STATUS_RUNE_RING_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uGlyphFreq;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.28) discard;
    float ang = atan(p.y, p.x);

    float outer = exp(-pow((r - 0.80) * 14.0, 2.0));
    float inner = exp(-pow((r - 0.56) * 16.0, 2.0)) * 0.72;
    float glyphBand = smoothstep(0.55, 0.62, r) * (1.0 - smoothstep(0.75, 0.82, r));
    float ticks = pow(0.5 + 0.5 * sin(ang * uGlyphFreq + uTime * 1.2), 4.0);
    float dash = 0.55 + 0.45 * sin(ang * (uGlyphFreq * 0.5) - uTime * 0.9);
    float pulse = 0.82 + 0.18 * sin(uTime * 2.4 + r * 6.0);
    float mask = (outer * dash + inner * (0.65 + 0.35 * ticks) + glyphBand * ticks * 0.68) * pulse;
    float alpha = clamp(mask * uOpacity, 0.0, 0.65);
    if (alpha < 0.008) discard;
    vec3 col = mix(uColorB, uColorA, clamp(outer + ticks * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.02, alpha);
  }
`;

const BATTLE_SCAR_FRAG = /* glsl */ `
  uniform float uKind;     // 0 = scorch, 1 = frost, 2 = lightning, 3 = fayth
  uniform float uTime;
  uniform float uAgeFrac;  // 0..1 across ~22s lifetime
  uniform float uOpacity;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x) + uSeed;
    float edgeNoise = 0.08 * sin(ang * 5.0 + uSeed * 3.0) + 0.05 * cos(ang * 9.0 - uSeed * 2.0);
    float nr = r + edgeNoise;
    float radialFade = smoothstep(1.0, 0.34, nr);
    if (radialFade < 0.005) discard;

    // Procedural branching fracture veins
    float warpA = sin(r * 13.0 - ang * 2.0 + uSeed) * 0.14;
    float warpB = cos(r * 19.0 + ang * 3.0 - uSeed) * 0.10;
    float cracksA = pow(abs(sin((ang + warpA) * 4.5)), 18.0);
    float cracksB = pow(abs(sin((ang - warpB + 0.52) * 7.5)), 22.0) * 0.8;
    float crackMask = clamp((cracksA + cracksB) * smoothstep(0.06, 0.24, r) * smoothstep(0.96, 0.42, r), 0.0, 1.0);

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (uKind < 0.5) {
      // SCORCH: charred dark-basalt crater + cooling molten ember veins
      float soot = smoothstep(0.92, 0.12, nr) * 0.62;
      float heatCool = 1.0 - smoothstep(0.0, 0.85, uAgeFrac) * 0.65;
      float emberPulse = (0.72 + 0.28 * sin(uTime * 3.2 - r * 7.0 + uSeed)) * heatCool;
      float emberCore = exp(-r * r * 7.5) * 0.42 * emberPulse;
      float embers = clamp(crackMask * 1.15 * emberPulse + emberCore, 0.0, 1.0);
      vec3 sootCol = vec3(0.06, 0.04, 0.035);
      vec3 emberCol = mix(vec3(0.95, 0.24, 0.04), vec3(1.0, 0.72, 0.22), clamp(embers * 1.15, 0.0, 1.0));
      col = mix(sootCol, emberCol * 1.35, clamp(embers * 1.35, 0.0, 1.0));
      alpha = clamp((soot + embers * 0.78) * radialFade * uOpacity, 0.0, 0.88);
    } else if (uKind < 1.5) {
      // FROST: crystalline hexagonal fracture lines + glistening icy rime sheen
      float hex = pow(abs(cos(ang * 3.0)), 14.0) * smoothstep(0.92, 0.2, r);
      float ring = exp(-pow((r - 0.56) * 14.0, 2.0)) * 0.55;
      float frostWeb = clamp(crackMask * 0.9 + hex * 0.85 + ring, 0.0, 1.0);
      float rime = smoothstep(0.95, 0.22, nr) * 0.34;
      float glint = 0.82 + 0.18 * sin(uTime * 2.4 + ang * 6.0 + r * 10.0);
      vec3 baseIce = vec3(0.36, 0.78, 0.98);
      vec3 brightIce = vec3(0.88, 0.98, 1.0);
      col = mix(baseIce, brightIce * 1.2, clamp(frostWeb * glint, 0.0, 1.0));
      alpha = clamp((rime + frostWeb * 0.68) * radialFade * uOpacity, 0.0, 0.82);
    } else if (uKind < 2.5) {
      // LIGHTNING: dark-charred fulgurite veins + intermittent crackling sapphire sparks
      float charBase = smoothstep(0.88, 0.18, nr) * 0.44;
      float sparkFlicker = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * 15.0 + ang * 5.0 + r * 18.0), 4.0);
      float boltVeins = clamp(crackMask * 1.25 * (1.0 - uAgeFrac * 0.45), 0.0, 1.0);
      vec3 charCol = vec3(0.08, 0.10, 0.16);
      vec3 arcCol = mix(vec3(0.38, 0.72, 1.0), vec3(0.94, 0.98, 1.0), sparkFlicker);
      col = mix(charCol, arcCol * 1.4, clamp(boltVeins * (0.65 + 0.55 * sparkFlicker), 0.0, 1.0));
      alpha = clamp((charBase + boltVeins * 0.82) * radialFade * uOpacity, 0.0, 0.86);
    } else {
      // FAYTH: golden-cyan etched floor fractures + delicate concentric Spiran sigil rings
      float ringOuter = exp(-pow((r - 0.74) * 20.0, 2.0)) * (0.65 + 0.35 * sin(ang * 12.0));
      float ringInner = exp(-pow((r - 0.40) * 20.0, 2.0)) * (0.65 + 0.35 * cos(ang * 8.0));
      float runeGlow = clamp((crackMask * 0.85 + ringOuter + ringInner * 0.85), 0.0, 1.0);
      float pulse = 0.76 + 0.24 * sin(uTime * 2.8 - r * 6.0 + uSeed);
      float baseTint = smoothstep(0.92, 0.20, nr) * 0.24;
      vec3 cyanCol = vec3(0.38, 0.88, 1.0);
      vec3 goldCol = vec3(1.0, 0.86, 0.46);
      col = mix(cyanCol, goldCol, clamp(ringOuter + crackMask * 0.65, 0.0, 1.0)) * (1.15 * pulse);
      alpha = clamp((baseTint + runeGlow * 0.76) * radialFade * uOpacity, 0.0, 0.84);
    }

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const MAX_BATTLE_SCARS = 10;
const BATTLE_SCAR_LIFETIME = 22.0;
const SCAR_KIND_INDEX: Readonly<Record<BattleScarKind, number>> = {
  scorch: 0,
  frost: 1,
  lightning: 2,
  fayth: 3,
};

export type VfxKind =
  | 'slash'
  | 'fire'
  | 'ice'
  | 'thunder'
  | 'water'
  | 'heal'
  | 'buff'
  | 'holy'
  | 'dark'
  | 'overdrive'
  | 'blitzball';

export type SpiraStatusAuraKind =
  | 'zombie'
  | 'darkness'
  | 'poison'
  | 'silence'
  | 'haste'
  | 'protect'
  | 'shell'
  | 'regen'
  | 'overdrive';

interface ActiveBurst {
  readonly group: Group;
  readonly light: PointLight | null;
  age: number;
  readonly duration: number;
  readonly update: (progress: number, dt: number) => void;
  readonly dispose: () => void;
}

interface StatusAuraEntry {
  readonly group: Group;
  kind: SpiraStatusAuraKind;
  readonly update: (clock: number) => void;
  readonly dispose: () => void;
}

interface ActiveBattleScar {
  readonly mesh: Mesh;
  readonly mat: ShaderMaterial;
  age: number;
  readonly lifetime: number;
}

interface PooledImpactLight {
  readonly light: PointLight;
  age: number;
  duration: number;
  peakIntensity: number;
  active: boolean;
}

interface RecentBurstStamp {
  readonly x: number;
  readonly z: number;
  readonly at: number;
}

const IMPACT_LIGHT_POOL_SIZE = 2;

export const IMPACT_LIGHT_COLORS: Readonly<Record<VfxKind, number>> = {
  fire: 0xff6e24,
  ice: 0x68e4ff,
  thunder: 0xa8d4ff,
  water: 0x32c8ff,
  heal: 0x66ffb2,
  buff: 0xffe07a,
  holy: 0xffe89c,
  dark: 0xb038ff,
  overdrive: 0xffd258,
  slash: 0x9ceeff,
  blitzball: 0xffc864,
};

/** Infer a 3D VFX kind from an ability id / action kind so every move gets authentic Spira flair. */
export function classifyAbilityVfx(abilityId: string | undefined, kind: string, actorId?: string): VfxKind {
  const id = (abilityId ?? '').toLowerCase();
  if (
    kind === 'overdrive' ||
    id.includes('flare') ||
    id.includes('annihilation') ||
    id.includes('jecht') ||
    id.includes('blitz-ace') ||
    id.includes('spiral') ||
    id.includes('energy') ||
    id.includes('overdrive') ||
    id.includes('mega-death')
  ) {
    return 'overdrive';
  }
  if (id.includes('fire') || id.includes('fira') || id.includes('firaga') || id.includes('hellfire') || id.includes('flame') || id.includes('meteor')) return 'fire';
  if (id.includes('blizz') || id.includes('ice') || id.includes('diamond') || id.includes('frost')) return 'ice';
  if (id.includes('thund') || id.includes('bolt') || id.includes('thor') || id.includes('lightning')) return 'thunder';
  if (
    id.includes('bio') ||
    id.includes('drain') ||
    id.includes('osmose') ||
    id.includes('zombie') ||
    id.includes('atrophy') ||
    id.includes('lance') ||
    id.includes('hellbiter') ||
    id.includes('slap') ||
    id.includes('dispel') ||
    id.includes('curse') ||
    id.includes('miasma') ||
    id.includes('cross-cleave') ||
    id.includes('dark') ||
    id.includes('gravity') ||
    id.includes('demi') ||
    id.includes('death') ||
    id.includes('poison')
  ) {
    return 'dark';
  }
  if (id.includes('water') || id.includes('aqua') || id.includes('tidal') || id.includes('breath')) return 'water';
  if (id.includes('cure') || id.includes('cura') || id.includes('curaga') || id.includes('regen') || id.includes('life') || id.includes('potion') || id.includes('elixir') || id.includes('pray') || id.includes('esuna')) return 'heal';
  if (id.includes('haste') || id.includes('protect') || id.includes('shell') || id.includes('reflect') || id.includes('cheer') || id.includes('focus') || id.includes('null') || id.includes('defend') || id.includes('guard') || id.includes('sentinel')) return 'buff';
  if (id.includes('holy') || id.includes('ultima') || id.includes('banish') || id.includes('ray')) return 'holy';
  if (actorId === 'wakka' && (kind === 'attack' || id.includes('buster') || id.includes('attack-reels') || id.includes('element-reels'))) return 'blitzball';
  if (kind === 'cast') return 'holy';
  if (kind === 'item') return 'heal';
  return 'slash';
}

const STATUS_AURA_COLORS: Readonly<Record<SpiraStatusAuraKind, { primary: number; secondary: number }>> = {
  zombie: { primary: 0x7ce896, secondary: 0x2e7552 },
  darkness: { primary: 0x7c6cf0, secondary: 0x3b2c86 },
  poison: { primary: 0xc05cff, secondary: 0xe64fb8 },
  silence: { primary: 0x8eeeff, secondary: 0x4ca6c8 },
  haste: { primary: 0xffe074, secondary: 0xffa83c },
  protect: { primary: 0xffc862, secondary: 0xff8a32 },
  shell: { primary: 0x72f4dc, secondary: 0x38b4ef },
  regen: { primary: 0x6cff9e, secondary: 0xe4ffa2 },
  overdrive: { primary: 0xffd666, secondary: 0xff9a2e },
};

export class Spira3dVfx {
  readonly group = new Group();
  private readonly bursts: ActiveBurst[] = [];
  private readonly scars: ActiveBattleScar[] = [];
  private readonly ultimates = new SpiraUltimateFx();
  private readonly statusAuras = new Map<string, StatusAuraEntry>();
  private readonly overdriveAuras = new Map<string, StatusAuraEntry>();
  private readonly impactLightPool: PooledImpactLight[] = [];
  private readonly recentBursts: RecentBurstStamp[] = [];
  private readonly recentProjectiles: RecentBurstStamp[] = [];
  private readonly glowTex: CanvasTexture | null;
  private readonly ringTex: CanvasTexture | null;
  private readonly activeRing: Mesh;
  private readonly activeRingMat: MeshBasicMaterial;
  private readonly activeOuter: Mesh;
  private readonly activeOuterMat: MeshBasicMaterial;
  private readonly activeChevrons: Group;
  private readonly activeChevronMat: MeshBasicMaterial;
  private readonly targetHalo: Group;
  private readonly targetHaloMat: MeshBasicMaterial;
  private readonly targetAccentMat: MeshBasicMaterial;
  private readonly targetChevronMat: MeshBasicMaterial;
  private readonly targetOuterRing: Mesh;
  private readonly targetDiamondA: Mesh;
  private readonly targetDiamondB: Mesh;
  private readonly targetChevronsLower: Group;
  private readonly targetChevronsUpper: Group;
  private targetBaseRadius = 1.25;
  private targetSnap = 0;
  private clock = 0;

  // Shared geometries reused across bursts to avoid GPU buffer churn
  private readonly shardGeo = new OctahedronGeometry(0.18, 0);
  private readonly orbGeo = new SphereGeometry(0.55, 18, 14);
  private readonly ballGeo = new SphereGeometry(0.24, 16, 12);
  private readonly domeGeo = new IcosahedronGeometry(1.15, 1);
  private readonly slashArcGeo = new TorusGeometry(1.05, 0.068, 8, 28, Math.PI * 0.92);
  private readonly shockRingGeo = new RingGeometry(0.55, 0.85, 32);
  private readonly shockPlaneGeo = new PlaneGeometry(1, 1);
  private readonly auraRingGeo = new TorusGeometry(0.68, 0.025, 8, 32);

  constructor(private readonly game: 'ffx' | 'ffx2' = 'ffx') {
    this.group.name = 'spira3d-vfx';
    this.group.userData['spira3dVfx'] = this;
    this.glowTex = getVolumetricGlowTexture();
    this.ringTex = getVolumetricRingTexture();

    // Reusable 2-light Dynamic Impact PointLight Pool so impacts light up 1K PBR floors & heroes
    // in real time without per-burst scene light add/remove shader recompilations!
    for (let i = 0; i < IMPACT_LIGHT_POOL_SIZE; i++) {
      const light = new PointLight(0x9ceeff, 0, 15, 1.5);
      light.name = `spira3d-impact-light-${i}`;
      light.position.set(0, -100, 0);
      this.group.add(light);
      this.impactLightPool.push({
        light,
        age: 0,
        duration: 0.45,
        peakIntensity: 3.5,
        active: false,
      });
    }

    const ringColor = game === 'ffx2' ? 0xf7b6d9 : 0x6bdcff;
    const outerColor = game === 'ffx2' ? 0xc084fc : 0xf0c967;

    this.activeRingMat = new MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.65,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.activeRing = new Mesh(new RingGeometry(0.52, 0.62, 40), this.activeRingMat);
    this.activeRing.rotation.x = -Math.PI / 2;
    this.activeRing.position.y = 0.04;
    this.activeRing.visible = false;

    this.activeOuterMat = new MeshBasicMaterial({
      color: outerColor,
      transparent: true,
      opacity: 0.42,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.activeOuter = new Mesh(new RingGeometry(0.72, 0.77, 40), this.activeOuterMat);
    this.activeOuter.rotation.x = -Math.PI / 2;
    this.activeOuter.position.y = 0.035;
    this.activeOuter.visible = false;

    // 4 floating rotating Spiran diamond pips orbiting the active fighter's feet
    this.activeChevrons = new Group();
    this.activeChevronMat = new MeshBasicMaterial({
      color: outerColor,
      transparent: true,
      opacity: 0.72,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 4; i++) {
      const pip = new Mesh(this.shardGeo, this.activeChevronMat);
      const a = (i / 4) * Math.PI * 2;
      pip.position.set(Math.cos(a) * 0.84, 0.16, Math.sin(a) * 0.84);
      pip.scale.set(0.24, 0.42, 0.24);
      this.activeChevrons.add(pip);
    }
    this.activeChevrons.visible = false;

    // 3D Tactical Target Resonance Halo: outer ground lock ring + dual counter-rotating crystalline FFX Fayth diamonds & chevrons
    this.targetHalo = new Group();
    this.targetHalo.name = 'spira3d-target-resonance-halo';
    this.targetHaloMat = new MeshBasicMaterial({
      color: game === 'ffx2' ? 0xff7eb6 : 0xff9e5e,
      transparent: true,
      opacity: 0.56,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.targetAccentMat = new MeshBasicMaterial({
      color: game === 'ffx2' ? 0xc8a4ff : 0x7ee8ff,
      transparent: true,
      opacity: 0.64,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.targetChevronMat = new MeshBasicMaterial({
      color: game === 'ffx2' ? 0xffd0ea : 0xffe494,
      transparent: true,
      opacity: 0.86,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    this.targetOuterRing = new Mesh(new RingGeometry(0.90, 0.99, 48), this.targetHaloMat);
    this.targetOuterRing.rotation.x = -Math.PI / 2;
    this.targetHalo.add(this.targetOuterRing);

    // Dual counter-rotating 4-sided crystalline Fayth diamond lock frames on the ground
    this.targetDiamondA = new Mesh(new RingGeometry(0.73, 0.80, 4), this.targetAccentMat);
    this.targetDiamondA.rotation.x = -Math.PI / 2;
    this.targetDiamondA.position.y = 0.014;
    this.targetDiamondB = new Mesh(new RingGeometry(0.58, 0.64, 4), this.targetHaloMat);
    this.targetDiamondB.rotation.x = -Math.PI / 2;
    this.targetDiamondB.rotation.z = Math.PI / 4;
    this.targetDiamondB.position.y = 0.022;
    this.targetHalo.add(this.targetDiamondA, this.targetDiamondB);

    // Dual counter-rotating elevated crystalline Fayth diamond chevron orbits
    this.targetChevronsLower = new Group();
    this.targetChevronsUpper = new Group();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const lower = new Mesh(this.shardGeo, this.targetChevronMat);
      lower.position.set(Math.cos(a) * 1.04, 0.24, Math.sin(a) * 1.04);
      lower.scale.set(0.24, 0.56, 0.24);
      lower.rotation.set(0, -a, 0.36);
      this.targetChevronsLower.add(lower);

      const b = a + Math.PI / 4;
      const upper = new Mesh(this.shardGeo, this.targetAccentMat);
      upper.position.set(Math.cos(b) * 0.88, 0.56, Math.sin(b) * 0.88);
      upper.scale.set(0.20, 0.48, 0.20);
      upper.rotation.set(0, -b, -0.34);
      this.targetChevronsUpper.add(upper);
    }
    this.targetHalo.add(this.targetChevronsLower, this.targetChevronsUpper);
    this.targetHalo.visible = false;

    this.group.add(this.activeRing, this.activeOuter, this.activeChevrons, this.targetHalo, this.ultimates.group);
  }

  get activeBurstCount(): number {
    return this.bursts.length;
  }

  get activeScarCount(): number {
    return this.scars.length;
  }

  get activeUltimateCount(): number {
    return this.ultimates.activeCount;
  }

  get activeImpactLightCount(): number {
    let n = 0;
    for (const slot of this.impactLightPool) if (slot.active) n++;
    return n;
  }

  get targetHaloActive(): boolean {
    return this.targetHalo.visible;
  }

  get activeStatusAuraCount(): number {
    return this.statusAuras.size;
  }

  getStatusAuraKind(id: string): SpiraStatusAuraKind | null {
    return this.statusAuras.get(id)?.kind ?? null;
  }

  get activeOverdriveAuraCount(): number {
    return this.overdriveAuras.size;
  }

  hasOverdriveAura(id: string): boolean {
    return this.overdriveAuras.has(id);
  }

  /**
   * Flash one of the 2 pooled dynamic impact `PointLight`s at `pos` (`intensity 3.5 -> 0` over `0.45s`)
   * so real 1K PBR arena floors & nearby characters illuminate dynamically on every spell or weapon hit!
   */
  flashImpactLight(
    pos: readonly [number, number, number],
    colorHex: number,
    intensity = 3.5,
    duration = 0.45,
    distance = 15,
  ): void {
    let chosen = this.impactLightPool.find((s) => !s.active);
    if (!chosen) {
      // Steal the slot closest to finishing so rapid multi-hit combos stay responsive
      chosen = this.impactLightPool.reduce((best, cur) =>
        cur.age / Math.max(0.05, cur.duration) > best.age / Math.max(0.05, best.duration) ? cur : best,
      );
    }
    if (!chosen) return;
    chosen.light.color.setHex(colorHex);
    chosen.light.distance = distance;
    chosen.light.position.set(pos[0], pos[1] + 1.15, pos[2]);
    chosen.peakIntensity = Math.max(0.5, intensity);
    chosen.duration = Math.max(0.12, duration);
    chosen.age = 0;
    chosen.active = true;
    chosen.light.intensity = chosen.peakIntensity;
  }

  private hasRecentBurstNear(x: number, z: number, windowSec = 0.38): boolean {
    const cutoff = this.clock - windowSec;
    for (let i = this.recentBursts.length - 1; i >= 0; i--) {
      const s = this.recentBursts[i]!;
      if (s.at < cutoff) {
        this.recentBursts.splice(i, 1);
        continue;
      }
      if (Math.hypot(s.x - x, s.z - z) < 1.45) return true;
    }
    return false;
  }

  private recordBurstAt(x: number, z: number): void {
    this.recentBursts.push({ x, z, at: this.clock });
    if (this.recentBursts.length > 24) this.recentBursts.shift();
  }

  /**
   * Bridge entry point for `BattlePresenterStage` on Flagship 3D stages:
   *  - Always flashes the dynamic impact `PointLight` pool at the exact impact coordinate.
   *  - Spawns a full 3D volumetric burst + shockwave if no recent burst already covered `pos`
   *    (or on multi-hit follow-ups / crits), otherwise adds a crisp volumetric plasma impact accent.
   */
  spawnLandImpact(
    kind: VfxKind,
    pos: readonly [number, number, number],
    opts?: { readonly scale?: number; readonly crit?: boolean; readonly hitIndex?: number; readonly abilityId?: string },
  ): void {
    const scale = (opts?.scale ?? 1.0) * (opts?.crit ? 1.18 : 1.0);
    const lightHex = IMPACT_LIGHT_COLORS[kind] ?? 0x9ceeff;
    const isFollowUp = (opts?.hitIndex ?? 0) > 0;
    const alreadyCovered = this.hasRecentBurstNear(pos[0], pos[2], 0.38);

    if (!alreadyCovered || isFollowUp || opts?.crit) {
      this.spawn(kind, pos, scale);
      this.spawnGroundShockwave(pos, lightHex, (opts?.crit ? 4.2 : 3.2) * scale, 0.56);
    } else {
      this.flashImpactLight(pos, lightHex, opts?.crit ? 4.2 : 3.5, 0.45, 15 * scale);
      this.spawnImpactAccent(kind, pos, scale);
    }
  }

  /**
   * Bridge entry point for `BattlePresenterStage.vfx.travel` on Flagship 3D stages:
   * launches a 3D volumetric projectile if `SpiraCameraDirector` hasn't already launched one for this shot.
   */
  spawnTravelBridge(
    kind: VfxKind,
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    travelSeconds = 0.36,
    scale = 1.0,
  ): void {
    const cutoff = this.clock - 0.35;
    for (let i = this.recentProjectiles.length - 1; i >= 0; i--) {
      const s = this.recentProjectiles[i]!;
      if (s.at < cutoff) {
        this.recentProjectiles.splice(i, 1);
        continue;
      }
      if (Math.hypot(s.x - to[0], s.z - to[2]) < 1.5) return;
    }
    this.spawnProjectile(kind, from, to, travelSeconds, scale);
  }

  private makeGlowSpriteMat(colorHex: number, opacity = 0.9): SpriteMaterial {
    return new SpriteMaterial({
      color: colorHex,
      map: this.glowTex,
      transparent: true,
      opacity,
      blending: AdditiveBlending,
      depthWrite: false,
    });
  }

  private makeVolumetricRipple(
    floor: Vector3,
    colorHex: number,
    opacity = 0.82,
  ): { mesh: Mesh; mat: MeshBasicMaterial } {
    const mat = new MeshBasicMaterial({
      color: colorHex,
      map: this.ringTex,
      transparent: true,
      opacity,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(this.ringTex ? this.shockPlaneGeo : this.shockRingGeo, mat);
    mesh.position.copy(floor);
    mesh.rotation.x = -Math.PI / 2;
    return { mesh, mat };
  }

  private makeVolumetricOrbMat(colorA: number, colorB: number, opacity = 0.86): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader: VOLUMETRIC_ORB_VERT,
      fragmentShader: VOLUMETRIC_ORB_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uColorA: { value: new Color(colorA) },
        uColorB: { value: new Color(colorB) },
        uTime: { value: this.clock },
        uOpacity: { value: opacity },
      },
    });
  }

  /** Lightweight volumetric plasma flare + ripple accent synced to exact damage-numeral landing frames. */
  private spawnImpactAccent(kind: VfxKind, pos: readonly [number, number, number], scale: number): void {
    const colorHex = IMPACT_LIGHT_COLORS[kind] ?? 0x9ceeff;
    const g = new Group();
    const center = new Vector3(pos[0], pos[1] + 1.05 * Math.min(1.6, Math.max(0.85, scale)), pos[2]);
    const floor = new Vector3(pos[0], pos[1] + 0.055, pos[2]);

    const flareMat = this.makeGlowSpriteMat(colorHex, 0.88);
    const flare = new Sprite(flareMat);
    flare.position.copy(center);
    flare.scale.setScalar(1.35 * scale);
    g.add(flare);

    const ripple = this.makeVolumetricRipple(floor, colorHex, 0.72);
    g.add(ripple.mesh);

    const sparkMat = this.makeGlowSpriteMat(0xfff2d8, 0.85);
    const sparks: Array<{ sprite: Sprite; vel: Vector3; baseScale: number }> = [];
    for (let i = 0; i < 8; i++) {
      const sp = new Sprite(sparkMat);
      sp.position.copy(center);
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.2 + Math.random() * 2.4;
      const bs = (0.28 + Math.random() * 0.22) * scale;
      sp.scale.setScalar(bs);
      sparks.push({ sprite: sp, vel: new Vector3(Math.cos(ang) * spd, 0.9 + Math.random() * 1.8, Math.sin(ang) * spd), baseScale: bs });
      g.add(sp);
    }

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.36,
      update: (p, dt) => {
        const s = (1.1 + p * 1.55) * scale;
        flare.scale.setScalar(s);
        flareMat.opacity = Math.max(0, 0.88 * Math.pow(1 - p, 1.5));
        ripple.mesh.scale.setScalar((0.75 + p * 2.8) * scale);
        ripple.mat.opacity = Math.max(0, 0.72 * (1 - p));
        sparkMat.opacity = Math.max(0, 0.85 * (1 - p * 1.15));
        for (const item of sparks) {
          item.sprite.position.addScaledVector(item.vel, dt);
          item.vel.y -= 5.2 * dt;
          item.sprite.scale.setScalar(item.baseScale * (1 - p * 0.5));
        }
      },
      dispose: () => {
        flareMat.dispose();
        ripple.mat.dispose();
        sparkMat.dispose();
      },
    });
  }

  /**
   * Launch a handcrafted signature 3D Aeon Overdrive, Boss Ultimate, or Boss Phase-Shift set-piece.
   */
  spawnUltimate(
    kind: UltimateKind,
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    scale = 1.0,
  ): UltimateMeta {
    return this.ultimates.spawn(kind, from, to, scale);
  }

  /**
   * Place a persistent grounded (`y = 0.018`) GLSL arena floor battle scar (scorch, frost,
   * lightning, or Fayth cracks) that lingers for ~22 seconds before smoothly fading out.
   * Capped at 10 active scars with clean FIFO disposal so GPU memory never grows unbounded.
   */
  spawnBattleScar(pos: readonly [number, number, number], kind: BattleScarKind, radius = 2.1): void {
    while (this.scars.length >= MAX_BATTLE_SCARS) {
      const oldest = this.scars.shift();
      if (oldest) {
        oldest.mesh.removeFromParent();
        oldest.mat.dispose();
      }
    }

    const clampedRadius = Math.max(0.85, Math.min(4.8, radius));
    const mat = new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: BATTLE_SCAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uKind: { value: SCAR_KIND_INDEX[kind] },
        uTime: { value: this.clock },
        uAgeFrac: { value: 0 },
        uOpacity: { value: 0 },
        uSeed: { value: Math.random() * Math.PI * 2 },
      },
    });

    const mesh = new Mesh(this.shockPlaneGeo, mat);
    mesh.name = `spira3d-battle-scar-${kind}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.position.set(pos[0], pos[1] + 0.018, pos[2]);
    mesh.scale.setScalar(clampedRadius * 2);
    mesh.renderOrder = 2;
    this.group.add(mesh);

    this.scars.push({
      mesh,
      mat,
      age: 0,
      lifetime: BATTLE_SCAR_LIFETIME,
    });
  }

  /** Place a gentle luminous ground glyph beneath the currently active fighter. */
  setActiveAnchor(pos: readonly [number, number, number] | null): void {
    if (!pos) {
      this.activeRing.visible = false;
      this.activeOuter.visible = false;
      this.activeChevrons.visible = false;
      return;
    }
    this.activeRing.visible = true;
    this.activeOuter.visible = true;
    this.activeChevrons.visible = true;
    this.activeRing.position.set(pos[0], pos[1] + 0.045, pos[2]);
    this.activeOuter.position.set(pos[0], pos[1] + 0.038, pos[2]);
    this.activeChevrons.position.set(pos[0], pos[1], pos[2]);
  }

  /** Highlight a targeted enemy with a dual counter-rotating 3D Tactical Target Resonance Halo. */
  setTargetAnchor(pos: readonly [number, number, number] | null, radius = 1.25): void {
    if (!pos) {
      this.targetHalo.visible = false;
      this.targetSnap = 0;
      return;
    }
    const switched =
      !this.targetHalo.visible ||
      Math.hypot(this.targetHalo.position.x - pos[0], this.targetHalo.position.z - pos[2]) > 0.15;
    this.targetBaseRadius = Math.max(0.55, radius);
    this.targetHalo.visible = true;
    this.targetHalo.position.set(pos[0], pos[1] + 0.04, pos[2]);
    if (switched) {
      this.targetSnap = 1.0;
    }
    this.targetHalo.scale.setScalar(this.targetBaseRadius * (1 + this.targetSnap * 0.26));
  }

  /**
   * Launch a real 3D elemental projectile or Wakka's spinning Blitzball from `from` to `to`,
   * triggering an impact burst on arrival!
   */
  spawnProjectile(
    kind: VfxKind,
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    travelSeconds = 0.38,
    scale = 1.0,
  ): void {
    const start = new Vector3(from[0], from[1] + 1.25, from[2]);
    const end = new Vector3(to[0], to[1] + 1.3, to[2]);
    this.recentProjectiles.push({ x: to[0], z: to[2], at: this.clock });
    if (this.recentProjectiles.length > 24) this.recentProjectiles.shift();

    if (kind === 'blitzball') {
      this.spawnBlitzballArc(start, end, Math.max(0.32, travelSeconds), scale);
      return;
    }

    const colorMap: Partial<Record<VfxKind, { core: number; trail: number; ember: number }>> = {
      fire: { core: 0xff7824, trail: 0xffc85a, ember: 0xff4c12 },
      ice: { core: 0x8cecff, trail: 0xdaf8ff, ember: 0x52c8ff },
      water: { core: 0x35c8ff, trail: 0x8ef2ff, ember: 0x1e96e8 },
      dark: { core: 0xa238ff, trail: 0xe23b7a, ember: 0xff8c3c },
      holy: { core: 0xffeaa0, trail: 0x82e6ff, ember: 0xffd268 },
      thunder: { core: 0xa8d6ff, trail: 0xfff09a, ember: 0x6cb8ff },
      overdrive: { core: 0xffd86b, trail: 0x70e4ff, ember: 0xff9d4a },
    };
    const pal = colorMap[kind];
    if (!pal) return;

    const g = new Group();
    const coreMat = this.makeVolumetricOrbMat(pal.core, pal.ember, 0.94);
    const haloMat = this.makeGlowSpriteMat(pal.core, 0.86);
    const trailMat = this.makeGlowSpriteMat(pal.trail, 0.78);
    const emberMat = this.makeGlowSpriteMat(pal.ember, 0.72);

    const head = new Mesh(kind === 'ice' ? this.shardGeo : this.ballGeo, coreMat);
    head.scale.setScalar(kind === 'ice' ? 1.55 * scale : 0.96 * scale);
    g.add(head);

    const headHalo = new Sprite(haloMat);
    headHalo.scale.setScalar(1.38 * scale);
    g.add(headHalo);

    const trail: Array<{ sprite: Sprite; baseScale: number; swirlPhase: number }> = [];
    for (let i = 0; i < 10; i++) {
      const m = new Sprite(i % 2 === 0 ? trailMat : emberMat);
      const baseScale = (0.86 - i * 0.068) * scale;
      m.scale.setScalar(baseScale);
      g.add(m);
      trail.push({ sprite: m, baseScale, swirlPhase: i * 1.15 });
    }

    const arcLift = kind === 'fire' || kind === 'water' ? 1.15 : kind === 'dark' ? 0.72 : 0.55;
    const posAt = (u: number, out: Vector3): Vector3 => {
      out.lerpVectors(start, end, u);
      out.y += Math.sin(u * Math.PI) * arcLift;
      return out;
    };
    const tmp = new Vector3();
    const duration = Math.max(0.18, travelSeconds);
    // Cast a soft dynamic flash at the launch point for spells
    this.flashImpactLight(from, pal.core, 2.2, Math.min(0.32, duration), 11 * scale);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration,
      update: (p, dt) => {
        posAt(p, head.position);
        head.rotation.x += dt * 14;
        head.rotation.y += dt * 11;
        headHalo.position.copy(head.position);
        const pulse = 1.0 + Math.sin(p * Math.PI * 6) * 0.14;
        headHalo.scale.setScalar(1.32 * pulse * scale);
        coreMat.uniforms['uTime']!.value = this.clock;
        for (let i = 0; i < trail.length; i++) {
          const tItem = trail[i]!;
          const tu = Math.max(0, p - (i + 1) * 0.036);
          posAt(tu, tmp);
          const swirlR = kind === 'dark' ? 0.16 * scale : 0.07 * scale;
          const swAng = this.clock * 14 + tItem.swirlPhase;
          tItem.sprite.position.set(
            tmp.x + Math.cos(swAng) * swirlR,
            tmp.y + Math.sin(swAng) * swirlR,
            tmp.z + Math.sin(swAng * 0.7) * swirlR,
          );
          tItem.sprite.scale.setScalar(tItem.baseScale * (0.85 + 0.25 * (1 - p)));
        }
        const fade = 1 - Math.max(0, (p - 0.84) / 0.16);
        coreMat.uniforms['uOpacity']!.value = 0.94 * fade;
        haloMat.opacity = 0.86 * fade;
        trailMat.opacity = 0.76 * fade;
        emberMat.opacity = 0.68 * fade;
      },
      dispose: () => {
        coreMat.dispose();
        haloMat.dispose();
        trailMat.dispose();
        emberMat.dispose();
      },
    });
  }

  /** Wakka's iconic FFX Besaid Aurochs Blitzball lob -> target strike -> buoyant rebound catch with water spray! */
  private spawnBlitzballArc(start: Vector3, end: Vector3, halfDur: number, scale: number): void {
    const g = new Group();
    const ballMat = new MeshBasicMaterial({ color: 0x2ebfff });
    const stripeMat = new MeshBasicMaterial({
      color: 0xffd74a,
      transparent: true,
      opacity: 0.94,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const wakeMat = new MeshBasicMaterial({
      color: 0xa4f4ff,
      transparent: true,
      opacity: 0.72,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const ball = new Mesh(this.ballGeo, ballMat);
    ball.scale.setScalar(1.12 * scale);
    // Two intersecting golden Blitzball seam hoops so the spin reads unmistakably in motion!
    const ring1 = new Mesh(this.auraRingGeo, stripeMat);
    ring1.scale.setScalar(0.39 * scale);
    const ring2 = new Mesh(this.auraRingGeo, stripeMat);
    ring2.scale.setScalar(0.39 * scale);
    ring2.rotation.y = Math.PI / 2;
    ball.add(ring1, ring2);
    g.add(ball);

    const wake: Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const m = new Mesh(this.shardGeo, wakeMat);
      m.scale.setScalar((0.55 - i * 0.07) * scale);
      g.add(m);
      wake.push(m);
    }

    const light = new PointLight(0x6ad6ff, 4.8, 8);
    g.add(light);

    const sampleAt = (prog: number, out: Vector3): Vector3 => {
      if (prog < 0.5) {
        const u = prog * 2.0;
        out.lerpVectors(start, end, u);
        out.y += Math.sin(u * Math.PI) * 1.45;
      } else {
        const u = (prog - 0.5) * 2.0;
        out.lerpVectors(end, start, u);
        out.y += Math.sin(u * Math.PI) * 2.25;
      }
      return out;
    };
    const tmp = new Vector3();

    let impacted = false;
    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: halfDur * 2.0,
      update: (p, dt) => {
        sampleAt(p, ball.position);
        if (p >= 0.5 && !impacted) {
          impacted = true;
          this.spawn('slash', [end.x, end.y - 1.25, end.z], scale * 1.0);
        }
        for (let i = 0; i < wake.length; i++) {
          const wp = Math.max(0, p - (i + 1) * 0.025);
          sampleAt(wp, tmp);
          wake[i]!.position.copy(tmp);
          wake[i]!.rotation.z += dt * 10;
        }
        ball.rotation.x += dt * 20;
        ball.rotation.z += dt * 14;
        wakeMat.opacity = 0.68 * (1 - Math.abs(p - 0.5) * 1.2);
        light.position.copy(ball.position);
      },
      dispose: () => {
        ballMat.dispose();
        stripeMat.dispose();
        wakeMat.dispose();
      },
    });
  }

  /** Crisp foot-level dust & cyan pyrefly trail bursting behind a hero launching into a melee sprint! */
  spawnDashWisp(from: readonly [number, number, number], to: readonly [number, number, number], scale = 1.0): void {
    const g = new Group();
    const wispMat = new MeshBasicMaterial({
      color: this.game === 'ffx2' ? 0xffbce2 : 0x9cf0ff,
      transparent: true,
      opacity: 0.72,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const start = new Vector3(from[0], from[1] + 0.35, from[2]);
    const end = new Vector3(to[0], to[1] + 0.45, to[2]);
    const motes: Array<{ mesh: Mesh; u: number; off: Vector3 }> = [];
    for (let i = 0; i < 8; i++) {
      const m = new Mesh(this.shardGeo, wispMat);
      m.scale.set(0.2 * scale, 0.2 * scale, 0.75 * scale);
      const u = i / 9;
      motes.push({
        mesh: m,
        u,
        off: new Vector3((Math.random() - 0.5) * 0.45, Math.random() * 0.65, (Math.random() - 0.5) * 0.45),
      });
      g.add(m);
    }
    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.38,
      update: (p, dt) => {
        wispMat.opacity = Math.max(0, 0.72 * (1 - p));
        for (const item of motes) {
          const t = Math.min(1, item.u * 0.75 + p * 0.45);
          item.mesh.position.lerpVectors(start, end, t).add(item.off);
          item.mesh.position.y += p * 0.4;
          item.mesh.rotation.y += dt * 8;
        }
      },
      dispose: () => {
        wispMat.dispose();
      },
    });
  }

  private makeRuneRingMat(primary: number, secondary: number, opacity: number, glyphFreq: number): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: STATUS_RUNE_RING_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(primary) },
        uColorB: { value: new Color(secondary) },
        uTime: { value: this.clock },
        uOpacity: { value: opacity },
        uGlyphFreq: { value: glyphFreq },
      },
    });
  }

  private createStatusAuraEntry(kind: SpiraStatusAuraKind): StatusAuraEntry {
    const pal = STATUS_AURA_COLORS[kind];
    const g = new Group();
    g.name = `spira3d-status-aura-${kind}`;
    const disposables: Array<{ dispose(): void }> = [];

    if (kind === 'zombie') {
      // Eerie pale-emerald rising translucent spirit wisps + dim cursed rune ring at boots (ZERO black dots!)
      const runeMat = this.makeRuneRingMat(pal.primary, pal.secondary, 0.44, 12.0);
      disposables.push(runeMat);
      const runeMesh = new Mesh(this.shockPlaneGeo, runeMat);
      runeMesh.rotation.x = -Math.PI / 2;
      runeMesh.position.y = 0.055;
      runeMesh.scale.setScalar(1.62);
      g.add(runeMesh);

      const wispMatA = this.makeGlowSpriteMat(pal.primary, 0.36);
      const wispMatB = this.makeGlowSpriteMat(pal.secondary, 0.32);
      disposables.push(wispMatA, wispMatB);
      const wisps: Array<{ sprite: Sprite; ang: number; phase: number; radius: number; speed: number; baseScale: number }> = [];
      for (let i = 0; i < 8; i++) {
        const sp = new Sprite(i % 2 === 0 ? wispMatA : wispMatB);
        const baseScale = 0.28 + (i % 3) * 0.08;
        sp.scale.setScalar(baseScale);
        wisps.push({
          sprite: sp,
          ang: (i / 8) * Math.PI * 2,
          phase: i / 8,
          radius: 0.48 + (i % 3) * 0.09,
          speed: 0.42 + (i % 3) * 0.08,
          baseScale,
        });
        g.add(sp);
      }

      return {
        group: g,
        kind,
        update: (clock: number) => {
          runeMat.uniforms['uTime']!.value = clock;
          runeMesh.rotation.z = -clock * 0.55;
          const breath = 0.85 + 0.15 * Math.sin(clock * 2.1);
          wispMatA.opacity = 0.36 * breath;
          wispMatB.opacity = 0.30 * breath;
          for (const w of wisps) {
            const t = (clock * w.speed + w.phase) % 1;
            const a = w.ang + clock * 0.72 + Math.sin(t * Math.PI * 2) * 0.22;
            const r = w.radius + t * 0.14;
            const y = 0.16 + t * 1.38; // dissolves smoothly below face height
            const env = Math.sin(t * Math.PI);
            w.sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
            w.sprite.scale.set(w.baseScale * (0.75 + 0.35 * env), w.baseScale * (1.2 + 0.45 * env), 1);
          }
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    if (kind === 'darkness') {
      // Delicate swirling twilight-indigo shadow ribbon ring around shoulders (never obscuring face)
      const ribbonAMat = new MeshBasicMaterial({
        color: pal.primary,
        transparent: true,
        opacity: 0.38,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      const ribbonBMat = new MeshBasicMaterial({
        color: pal.secondary,
        transparent: true,
        opacity: 0.46,
        blending: NormalBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      disposables.push(ribbonAMat, ribbonBMat);

      const ribbonA = new Mesh(this.slashArcGeo, ribbonAMat);
      ribbonA.position.y = 1.24;
      ribbonA.scale.set(0.62, 0.52, 0.62);
      ribbonA.rotation.set(Math.PI / 2 + 0.22, 0, 0);
      g.add(ribbonA);

      const ribbonB = new Mesh(this.slashArcGeo, ribbonBMat);
      ribbonB.position.y = 1.20;
      ribbonB.scale.set(0.66, 0.56, 0.66);
      ribbonB.rotation.set(Math.PI / 2 - 0.24, 0, Math.PI);
      g.add(ribbonB);

      const moteMat = this.makeGlowSpriteMat(pal.primary, 0.34);
      disposables.push(moteMat);
      const motes: Array<{ sprite: Sprite; ang: number; bobPhase: number; baseScale: number }> = [];
      for (let i = 0; i < 6; i++) {
        const sp = new Sprite(moteMat);
        const baseScale = 0.22 + (i % 2) * 0.07;
        sp.scale.setScalar(baseScale);
        motes.push({ sprite: sp, ang: (i / 6) * Math.PI * 2, bobPhase: i * 1.1, baseScale });
        g.add(sp);
      }

      return {
        group: g,
        kind,
        update: (clock: number) => {
          ribbonA.rotation.z = clock * 1.85;
          ribbonB.rotation.z = Math.PI - clock * 1.45;
          const pulse = 0.84 + 0.16 * Math.sin(clock * 2.6);
          ribbonAMat.opacity = 0.36 * pulse;
          moteMat.opacity = 0.32 * pulse;
          for (const m of motes) {
            const a = m.ang + clock * 1.35;
            const r = 0.64;
            const y = 1.22 + Math.sin(clock * 2.2 + m.bobPhase) * 0.08;
            m.sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
          }
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    if (kind === 'poison') {
      // Softly rising violet-magenta toxic shimmer droplets + faint miasma floor ring
      const floorRipple = this.makeVolumetricRipple(new Vector3(0, 0.055, 0), pal.primary, 0.24);
      floorRipple.mesh.scale.setScalar(1.38);
      disposables.push(floorRipple.mat);
      g.add(floorRipple.mesh);

      const dropMatA = this.makeGlowSpriteMat(pal.primary, 0.44);
      const dropMatB = this.makeGlowSpriteMat(pal.secondary, 0.40);
      disposables.push(dropMatA, dropMatB);
      const drops: Array<{ sprite: Sprite; ang: number; phase: number; radius: number; speed: number; baseScale: number }> = [];
      for (let i = 0; i < 9; i++) {
        const sp = new Sprite(i % 2 === 0 ? dropMatA : dropMatB);
        const baseScale = 0.20 + (i % 3) * 0.06;
        sp.scale.setScalar(baseScale);
        drops.push({
          sprite: sp,
          ang: (i / 9) * Math.PI * 2,
          phase: i / 9,
          radius: 0.48 + (i % 3) * 0.08,
          speed: 0.52 + (i % 3) * 0.09,
          baseScale,
        });
        g.add(sp);
      }

      return {
        group: g,
        kind,
        update: (clock: number) => {
          floorRipple.mesh.rotation.z = clock * 0.7;
          floorRipple.mat.opacity = 0.20 + 0.06 * Math.sin(clock * 2.4);
          for (const d of drops) {
            const t = (clock * d.speed + d.phase) % 1;
            const a = d.ang + clock * 0.85;
            const r = d.radius + Math.sin(t * Math.PI) * 0.08;
            const y = 0.22 + t * 1.44;
            const env = Math.sin(t * Math.PI);
            d.sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
            d.sprite.scale.setScalar(d.baseScale * (0.65 + 0.5 * env));
          }
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    if (kind === 'silence') {
      // Translucent pale-cyan muted seal ring at collarbone/chest height + hushed cardinal motes
      const sealMat = this.makeRuneRingMat(pal.primary, pal.secondary, 0.42, 8.0);
      disposables.push(sealMat);
      const sealPlane = new Mesh(this.shockPlaneGeo, sealMat);
      sealPlane.rotation.set(-Math.PI / 2 + 0.14, 0, 0);
      sealPlane.position.y = 1.16;
      sealPlane.scale.setScalar(1.32);
      g.add(sealPlane);

      const bandMat = new MeshBasicMaterial({
        color: pal.primary,
        transparent: true,
        opacity: 0.34,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      disposables.push(bandMat);
      const band = new Mesh(this.auraRingGeo, bandMat);
      band.rotation.x = Math.PI / 2;
      band.scale.setScalar(0.84);
      band.position.y = 1.16;
      g.add(band);

      const moteMat = this.makeGlowSpriteMat(pal.primary, 0.36);
      disposables.push(moteMat);
      const motes: Array<{ sprite: Sprite; ang: number }> = [];
      for (let i = 0; i < 4; i++) {
        const sp = new Sprite(moteMat);
        sp.scale.setScalar(0.18);
        motes.push({ sprite: sp, ang: (i / 4) * Math.PI * 2 });
        g.add(sp);
      }

      return {
        group: g,
        kind,
        update: (clock: number) => {
          sealMat.uniforms['uTime']!.value = clock;
          const bob = Math.sin(clock * 1.9) * 0.04;
          sealPlane.position.y = 1.16 + bob;
          sealPlane.rotation.z = clock * 0.48;
          band.position.y = 1.16 + bob;
          band.rotation.z = -clock * 0.65;
          bandMat.opacity = 0.28 + 0.08 * Math.sin(clock * 2.1);
          for (const m of motes) {
            const a = m.ang + clock * 0.65;
            m.sprite.position.set(Math.cos(a) * 0.60, 1.16 + bob, Math.sin(a) * 0.60);
          }
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    if (kind === 'haste') {
      // Crisp orbiting golden-amber wind trails
      const trailAMat = new MeshBasicMaterial({
        color: pal.primary,
        transparent: true,
        opacity: 0.46,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      const trailBMat = new MeshBasicMaterial({
        color: pal.secondary,
        transparent: true,
        opacity: 0.38,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      disposables.push(trailAMat, trailBMat);

      const trailA = new Mesh(this.slashArcGeo, trailAMat);
      trailA.position.y = 0.46;
      trailA.scale.set(0.62, 0.50, 0.62);
      trailA.rotation.set(Math.PI / 2 + 0.16, 0, 0);
      g.add(trailA);

      const trailB = new Mesh(this.slashArcGeo, trailBMat);
      trailB.position.y = 0.98;
      trailB.scale.set(0.56, 0.46, 0.56);
      trailB.rotation.set(Math.PI / 2 - 0.18, 0, Math.PI);
      g.add(trailB);

      const moteMat = this.makeGlowSpriteMat(pal.primary, 0.42);
      disposables.push(moteMat);
      const motes: Array<{ sprite: Sprite; ang: number; baseY: number; radius: number }> = [];
      for (let i = 0; i < 6; i++) {
        const sp = new Sprite(moteMat);
        sp.scale.setScalar(0.20 + (i % 2) * 0.06);
        motes.push({
          sprite: sp,
          ang: (i / 6) * Math.PI * 2,
          baseY: 0.28 + (i % 3) * 0.34,
          radius: 0.60 + (i % 2) * 0.10,
        });
        g.add(sp);
      }

      return {
        group: g,
        kind,
        update: (clock: number) => {
          trailA.rotation.z = clock * 4.4;
          trailB.rotation.z = Math.PI - clock * 3.8;
          for (let i = 0; i < motes.length; i++) {
            const m = motes[i]!;
            const a = m.ang + clock * 4.6;
            m.sprite.position.set(Math.cos(a) * m.radius, m.baseY + Math.sin(clock * 4.2 + i) * 0.08, Math.sin(a) * m.radius);
          }
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    if (kind === 'protect' || kind === 'shell') {
      // Soft grazing-edge Fresnel amber/aqua protective hex-aura (zero face obstruction!)
      const hexMat = new ShaderMaterial({
        vertexShader: STATUS_HEX_FRESNEL_VERT,
        fragmentShader: STATUS_HEX_FRESNEL_FRAG,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uColorA: { value: new Color(pal.primary) },
          uColorB: { value: new Color(pal.secondary) },
          uTime: { value: this.clock },
          uOpacity: { value: 0.56 },
        },
      });
      disposables.push(hexMat);

      const barrier = new Mesh(this.orbGeo, hexMat);
      barrier.position.y = 0.94;
      barrier.scale.set(1.16, 1.54, 1.16);
      g.add(barrier);

      const floorRipple = this.makeVolumetricRipple(new Vector3(0, 0.055, 0), pal.primary, 0.24);
      floorRipple.mesh.scale.setScalar(1.48);
      disposables.push(floorRipple.mat);
      g.add(floorRipple.mesh);

      return {
        group: g,
        kind,
        update: (clock: number) => {
          hexMat.uniforms['uTime']!.value = clock;
          hexMat.uniforms['uOpacity']!.value = 0.48 + 0.10 * Math.sin(clock * 2.2);
          barrier.rotation.y = clock * (kind === 'protect' ? 0.35 : -0.42);
          floorRipple.mesh.rotation.z = clock * (kind === 'protect' ? 0.5 : -0.5);
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    if (kind === 'overdrive') {
      // Subtle warm golden-amber Overdrive-ready floor aura ring + gentle boot-level motes
      const runeMat = this.makeRuneRingMat(pal.primary, pal.secondary, 0.42, 10.0);
      disposables.push(runeMat);
      const runeMesh = new Mesh(this.shockPlaneGeo, runeMat);
      runeMesh.rotation.x = -Math.PI / 2;
      runeMesh.position.y = 0.048;
      runeMesh.scale.setScalar(1.52);
      g.add(runeMesh);

      const floorRipple = this.makeVolumetricRipple(new Vector3(0, 0.042, 0), pal.primary, 0.24);
      floorRipple.mesh.scale.setScalar(1.38);
      disposables.push(floorRipple.mat);
      g.add(floorRipple.mesh);

      const moteMatA = this.makeGlowSpriteMat(pal.primary, 0.44);
      const moteMatB = this.makeGlowSpriteMat(pal.secondary, 0.36);
      disposables.push(moteMatA, moteMatB);
      const motes: Array<{ sprite: Sprite; ang: number; phase: number; radius: number; speed: number; baseScale: number }> = [];
      for (let i = 0; i < 6; i++) {
        const sp = new Sprite(i % 2 === 0 ? moteMatA : moteMatB);
        const baseScale = 0.17 + (i % 2) * 0.05;
        sp.scale.setScalar(baseScale);
        motes.push({
          sprite: sp,
          ang: (i / 6) * Math.PI * 2,
          phase: i / 6,
          radius: 0.56 + (i % 2) * 0.09,
          speed: 0.46 + (i % 3) * 0.07,
          baseScale,
        });
        g.add(sp);
      }

      return {
        group: g,
        kind,
        update: (clock: number) => {
          runeMat.uniforms['uTime']!.value = clock;
          const pulse = 0.84 + 0.16 * Math.sin(clock * 2.8);
          runeMat.uniforms['uOpacity']!.value = 0.40 * pulse;
          runeMesh.rotation.z = clock * 0.52;
          floorRipple.mesh.rotation.z = -clock * 0.38;
          floorRipple.mat.opacity = 0.20 + 0.08 * Math.sin(clock * 2.8);
          moteMatA.opacity = 0.42 * pulse;
          moteMatB.opacity = 0.34 * pulse;
          for (const m of motes) {
            const t = (clock * m.speed + m.phase) % 1;
            const a = m.ang + clock * 0.85;
            const r = m.radius * (1 - t * 0.14);
            const y = 0.10 + t * 0.88;
            const env = Math.sin(t * Math.PI);
            m.sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
            m.sprite.scale.setScalar(m.baseScale * (0.65 + 0.45 * env));
          }
        },
        dispose: () => {
          for (const d of disposables) d.dispose();
          g.removeFromParent();
          g.clear();
        },
      };
    }

    // `regen`: gentle rising warm emerald healing motes + soft floor bloom
    const floorRipple = this.makeVolumetricRipple(new Vector3(0, 0.055, 0), pal.primary, 0.24);
    floorRipple.mesh.scale.setScalar(1.42);
    disposables.push(floorRipple.mat);
    g.add(floorRipple.mesh);

    const moteMatA = this.makeGlowSpriteMat(pal.primary, 0.42);
    const moteMatB = this.makeGlowSpriteMat(pal.secondary, 0.38);
    disposables.push(moteMatA, moteMatB);
    const motes: Array<{ sprite: Sprite; ang: number; phase: number; radius: number; speed: number; baseScale: number }> = [];
    for (let i = 0; i < 10; i++) {
      const sp = new Sprite(i % 3 === 0 ? moteMatB : moteMatA);
      const baseScale = 0.20 + (i % 3) * 0.06;
      sp.scale.setScalar(baseScale);
      motes.push({
        sprite: sp,
        ang: (i / 10) * Math.PI * 2,
        phase: i / 10,
        radius: 0.52 + (i % 3) * 0.08,
        speed: 0.38 + (i % 3) * 0.07,
        baseScale,
      });
      g.add(sp);
    }

    return {
      group: g,
      kind,
      update: (clock: number) => {
        floorRipple.mesh.rotation.z = -clock * 0.45;
        floorRipple.mat.opacity = 0.20 + 0.06 * Math.sin(clock * 2.0);
        for (const m of motes) {
          const t = (clock * m.speed + m.phase) % 1;
          const a = m.ang + clock * 0.55;
          const r = m.radius * (1 - t * 0.12);
          const y = 0.16 + t * 1.56;
          const env = Math.sin(t * Math.PI);
          m.sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
          m.sprite.scale.setScalar(m.baseScale * (0.65 + 0.45 * env));
        }
      },
      dispose: () => {
        for (const d of disposables) d.dispose();
        g.removeFromParent();
        g.clear();
      },
    };
  }

  /** Synchronize subtle, unmistakable 2026 3D volumetric status auras on affected combatants. */
  syncStatusAura(id: string, pos: readonly [number, number, number] | null, kind: SpiraStatusAuraKind | null): void {
    const existing = this.statusAuras.get(id);
    if (!pos || !kind) {
      if (existing) {
        existing.dispose();
        this.statusAuras.delete(id);
      }
      return;
    }

    if (existing && existing.kind === kind) {
      existing.group.position.set(pos[0], pos[1], pos[2]);
      return;
    }

    if (existing) {
      existing.dispose();
      this.statusAuras.delete(id);
    }

    const entry = this.createStatusAuraEntry(kind);
    entry.group.position.set(pos[0], pos[1], pos[2]);
    entry.update(this.clock);
    this.group.add(entry.group);
    this.statusAuras.set(id, entry);
  }

  /** Synchronize a subtle golden-amber 3D floor aura ring beneath heroes with a full 100% Overdrive gauge. */
  syncOverdriveAura(id: string, pos: readonly [number, number, number] | null): void {
    const existing = this.overdriveAuras.get(id);
    if (!pos) {
      if (existing) {
        existing.dispose();
        this.overdriveAuras.delete(id);
      }
      return;
    }
    if (existing) {
      existing.group.position.set(pos[0], pos[1], pos[2]);
      return;
    }
    const entry = this.createStatusAuraEntry('overdrive');
    entry.group.name = `spira3d-overdrive-aura:${id}`;
    entry.group.position.set(pos[0], pos[1], pos[2]);
    entry.update(this.clock);
    this.group.add(entry.group);
    this.overdriveAuras.set(id, entry);
  }

  /** Spawn a dramatic 3D volumetric burst at world position `at` (feet position — raised automatically to body center). */
  spawn(kind: VfxKind, at: readonly [number, number, number], scale = 1.0): void {
    const center = new Vector3(at[0], at[1] + 1.05 * Math.min(1.8, Math.max(0.8, scale)), at[2]);
    const floor = new Vector3(at[0], at[1] + 0.06, at[2]);
    this.recordBurstAt(at[0], at[2]);
    // Flash the pooled Dynamic Impact PointLight so real 1K PBR arena floors & nearby characters light up in real time!
    const lightHex = IMPACT_LIGHT_COLORS[kind] ?? 0x9ceeff;
    const lightIntensity =
      kind === 'overdrive' ? 4.2 : kind === 'thunder' || kind === 'fire' || kind === 'dark' ? 3.8 : 3.5;
    this.flashImpactLight(at, lightHex, lightIntensity, 0.45, 15.5 * Math.max(0.85, scale));

    switch (kind) {
      case 'slash':
      case 'blitzball':
        this.spawnSlash(center, floor, scale);
        break;
      case 'fire':
        this.spawnFire(center, floor, scale);
        break;
      case 'ice':
        this.spawnIce(center, floor, scale);
        break;
      case 'thunder':
        this.spawnThunder(center, floor, scale);
        break;
      case 'water':
        this.spawnWater(center, floor, scale);
        break;
      case 'heal':
        this.spawnHeal(floor, scale);
        break;
      case 'buff':
        this.spawnBuff(center, scale);
        break;
      case 'dark':
        this.spawnDark(center, floor, scale);
        break;
      case 'overdrive':
        this.spawnOverdrive(center, floor, scale);
        break;
      case 'holy':
      default:
        this.spawnElementOrb(center, floor, 0xffeaa4, 0x7ee6ff, scale, 0.9);
        break;
    }
  }

  private addBurst(burst: ActiveBurst): void {
    this.group.add(burst.group);
    this.bursts.push(burst);
  }

  private spawnSlash(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const arcMat = new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: SLASH_RIBBON_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(this.game === 'ffx2' ? 0xffd0ea : 0x9ef4ff) },
        uColorB: { value: new Color(this.game === 'ffx2' ? 0xb87dff : 0x38b6ff) },
        uProgress: { value: 0 },
        uOpacity: { value: 0.94 },
      },
    });
    const arc = new Mesh(this.slashArcGeo, arcMat);
    arc.position.copy(center);
    arc.rotation.set(0.35, -0.4 + (Math.random() - 0.5) * 0.5, -0.55);
    arc.scale.setScalar(0.92 * scale);
    g.add(arc);

    // Secondary cross-slash golden crescent ribbon for weighty 2026 blade impact
    const arc2Mat = new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: SLASH_RIBBON_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0xfff0b0) },
        uColorB: { value: new Color(0xffb84d) },
        uProgress: { value: 0 },
        uOpacity: { value: 0.84 },
      },
    });
    const arc2 = new Mesh(this.slashArcGeo, arc2Mat);
    arc2.position.copy(center);
    arc2.rotation.set(-0.42, 0.35, 0.85);
    arc2.scale.setScalar(0.74 * scale);
    g.add(arc2);

    // Soft volumetric Gaussian plasma flash at blade contact point
    const flareMat = this.makeGlowSpriteMat(this.game === 'ffx2' ? 0xffd0ea : 0xcaf4ff, 0.9);
    const flare = new Sprite(flareMat);
    flare.position.copy(center);
    flare.scale.setScalar(1.4 * scale);
    g.add(flare);

    const ripple = this.makeVolumetricRipple(floor, 0xffe49e, 0.72);
    g.add(ripple.mesh);

    const sparks: Array<{ sprite: Sprite; vel: Vector3; baseScale: number }> = [];
    const sparkMat = this.makeGlowSpriteMat(0xffeaa8, 0.96);
    for (let i = 0; i < 18; i++) {
      const sp = new Sprite(sparkMat);
      sp.position.copy(center);
      const baseScale = (0.24 + (i % 3) * 0.12) * scale;
      sp.scale.setScalar(baseScale);
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 2.9 + Math.random() * 3.5;
      sparks.push({ sprite: sp, vel: new Vector3(Math.cos(ang) * spd, 1.3 + Math.random() * 2.8, Math.sin(ang) * spd), baseScale });
      g.add(sp);
    }

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.50,
      update: (p, dt) => {
        arc.rotation.z = -0.75 + p * 2.5;
        arc.scale.setScalar((0.72 + p * 0.92) * scale);
        arcMat.uniforms['uProgress']!.value = p;
        arcMat.uniforms['uOpacity']!.value = Math.max(0, 0.94 - p * 1.0);
        arc2.rotation.z = 0.85 - p * 2.1;
        arc2.scale.setScalar((0.60 + p * 0.76) * scale);
        arc2Mat.uniforms['uProgress']!.value = Math.min(1, p * 1.12);
        arc2Mat.uniforms['uOpacity']!.value = Math.max(0, 0.86 - p * 1.12);
        flare.scale.setScalar((1.2 + p * 1.4) * scale);
        flareMat.opacity = Math.max(0, 0.9 * Math.pow(1 - p, 1.8));
        ripple.mesh.scale.setScalar((0.9 + p * 3.8) * scale);
        ripple.mat.opacity = Math.max(0, 0.72 * (1 - p));
        sparkMat.opacity = Math.max(0, 0.96 * (1 - p * 1.18));
        for (const s of sparks) {
          s.sprite.position.addScaledVector(s.vel, dt);
          s.vel.y -= 6.8 * dt;
          s.sprite.scale.setScalar(s.baseScale * (1 - p * 0.45));
        }
      },
      dispose: () => {
        arcMat.dispose();
        arc2Mat.dispose();
        flareMat.dispose();
        ripple.mat.dispose();
        sparkMat.dispose();
      },
    });
  }

  private spawnFire(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const coreMat = this.makeVolumetricOrbMat(0xffa838, 0xe83b0c, 0.86);
    const core = new Mesh(this.orbGeo, coreMat);
    core.position.copy(center);
    g.add(core);

    const glowMat = this.makeGlowSpriteMat(0xff7d26, 0.85);
    const glow = new Sprite(glowMat);
    glow.position.copy(center);
    glow.scale.setScalar(2.4 * scale);
    g.add(glow);

    const ripple = this.makeVolumetricRipple(floor, 0xff9d3b, 0.78);
    g.add(ripple.mesh);

    const emberMatA = this.makeGlowSpriteMat(0xffc95e, 0.95);
    const emberMatB = this.makeGlowSpriteMat(0xff5e1a, 0.88);
    const embers: Array<{ sprite: Sprite; ang: number; rad: number; speed: number; baseScale: number }> = [];
    for (let i = 0; i < 22; i++) {
      const sp = new Sprite(i % 2 === 0 ? emberMatA : emberMatB);
      const baseScale = (0.34 + (i % 4) * 0.14) * scale;
      sp.scale.setScalar(baseScale);
      embers.push({
        sprite: sp,
        ang: (i / 22) * Math.PI * 2,
        rad: (0.42 + (i % 4) * 0.28) * scale,
        speed: 3.2 + (i % 5) * 0.52,
        baseScale,
      });
      g.add(sp);
    }

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.82,
      update: (p) => {
        const pulse = Math.sin(p * Math.PI);
        const s = (0.45 + pulse * 1.45) * scale;
        core.scale.set(s, s * 1.28, s);
        coreMat.uniforms['uTime']!.value = this.clock;
        coreMat.uniforms['uOpacity']!.value = pulse * 0.86;
        glow.scale.setScalar((1.65 + pulse * 1.95) * scale);
        glowMat.opacity = pulse * 0.78;
        ripple.mesh.scale.setScalar((1.1 + p * 4.8) * scale);
        ripple.mat.opacity = Math.max(0, 0.76 * (1 - p));
        const emberAlpha = Math.max(0, 1 - Math.pow(p, 1.45));
        emberMatA.opacity = emberAlpha * 0.94;
        emberMatB.opacity = emberAlpha * 0.86;
        for (const e of embers) {
          const a = e.ang + p * e.speed;
          const r = e.rad * (0.62 + p * 1.25);
          e.sprite.position.set(floor.x + Math.cos(a) * r, floor.y + p * 3.5 * scale, floor.z + Math.sin(a) * r);
          e.sprite.scale.setScalar(e.baseScale * (1 - p * 0.4));
        }
      },
      dispose: () => {
        coreMat.dispose();
        glowMat.dispose();
        ripple.mat.dispose();
        emberMatA.dispose();
        emberMatB.dispose();
      },
    });
  }

  private spawnIce(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const crystalMat = new MeshBasicMaterial({ color: 0x9ef0ff, transparent: true, opacity: 0.88, blending: AdditiveBlending, depthWrite: false });
    const shards: Array<{ mesh: Mesh; dir: Vector3; targetY: number }> = [];
    for (let i = 0; i < 14; i++) {
      const m = new Mesh(this.shardGeo, crystalMat);
      const ang = (i / 14) * Math.PI * 2;
      const dist = (0.35 + (i % 3) * 0.4) * scale;
      m.position.set(floor.x + Math.cos(ang) * dist, floor.y, floor.z + Math.sin(ang) * dist);
      m.scale.set(0.5 * scale, (1.4 + (i % 3) * 0.7) * scale, 0.5 * scale);
      m.rotation.set((Math.random() - 0.5) * 0.45, ang, (Math.random() - 0.5) * 0.45);
      shards.push({ mesh: m, dir: new Vector3(Math.cos(ang), 0.7, Math.sin(ang)), targetY: floor.y + (0.65 + (i % 3) * 0.35) * scale });
      g.add(m);
    }

    // Soft volumetric glacial mist flares billowing around the ice shards
    const mistMat = this.makeGlowSpriteMat(0x88ecff, 0.72);
    const mists: Array<{ sprite: Sprite; vel: Vector3; baseScale: number }> = [];
    for (let i = 0; i < 12; i++) {
      const sp = new Sprite(mistMat);
      const ang = (i / 12) * Math.PI * 2;
      sp.position.set(center.x + Math.cos(ang) * 0.45 * scale, center.y - 0.25, center.z + Math.sin(ang) * 0.45 * scale);
      const baseScale = (0.85 + (i % 3) * 0.35) * scale;
      sp.scale.setScalar(baseScale);
      mists.push({ sprite: sp, vel: new Vector3(Math.cos(ang) * 1.4, 0.6 + (i % 3) * 0.4, Math.sin(ang) * 1.4), baseScale });
      g.add(sp);
    }

    const ripple = this.makeVolumetricRipple(floor, 0x9ef0ff, 0.76);
    g.add(ripple.mesh);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.85,
      update: (p, dt) => {
        const rise = Math.min(1, p / 0.35);
        const shatter = Math.max(0, (p - 0.55) / 0.45);
        for (const s of shards) {
          if (shatter <= 0) {
            s.mesh.position.y = floor.y + (s.targetY - floor.y) * rise;
          } else {
            s.mesh.position.addScaledVector(s.dir, dt * 3.8 * scale);
            s.mesh.rotation.x += dt * 7;
          }
        }
        crystalMat.opacity = Math.max(0, 0.88 * (1 - shatter * 1.15));
        mistMat.opacity = Math.max(0, Math.sin(p * Math.PI) * 0.68);
        for (const m of mists) {
          m.sprite.position.addScaledVector(m.vel, dt);
          m.sprite.scale.setScalar(m.baseScale * (0.9 + p * 0.95));
        }
        ripple.mesh.scale.setScalar((0.9 + p * 4.4) * scale);
        ripple.mat.opacity = Math.max(0, 0.76 * (1 - p));
      },
      dispose: () => {
        crystalMat.dispose();
        mistMat.dispose();
        ripple.mat.dispose();
      },
    });
  }

  private spawnThunder(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const bolts: Array<{ line: Line; geo: BufferGeometry }> = [];
    const boltMat = new LineBasicMaterial({ color: 0xaadfff, transparent: true, opacity: 1, blending: AdditiveBlending });

    for (let b = 0; b < 5; b++) {
      const pts: number[] = [];
      const steps = 10;
      const topOffsetX = (b - 2) * 0.45 * scale;
      const topOffsetZ = ((b % 2) - 0.5) * 0.4 * scale;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const jitter = i === 0 || i === steps ? 0 : 0.45 * scale;
        pts.push(
          floor.x + topOffsetX * (1 - t) + (Math.random() - 0.5) * jitter,
          floor.y + (1 - t) * 8.2 * scale,
          floor.z + topOffsetZ * (1 - t) + (Math.random() - 0.5) * jitter,
        );
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
      const line = new Line(geo, boltMat);
      bolts.push({ line, geo });
      g.add(line);
    }

    const coreFlareMat = this.makeGlowSpriteMat(0x9ed6ff, 0.92);
    const coreFlare = new Sprite(coreFlareMat);
    coreFlare.position.copy(center);
    coreFlare.scale.setScalar(2.2 * scale);
    g.add(coreFlare);

    const sparkMat = this.makeGlowSpriteMat(0xffe994, 0.9);
    const sparks: Array<{ sprite: Sprite; vel: Vector3; baseScale: number }> = [];
    for (let i = 0; i < 14; i++) {
      const sp = new Sprite(sparkMat);
      sp.position.copy(center);
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.6 + Math.random() * 3.2;
      const baseScale = (0.28 + (i % 3) * 0.14) * scale;
      sp.scale.setScalar(baseScale);
      sparks.push({ sprite: sp, vel: new Vector3(Math.cos(ang) * spd, 1.2 + Math.random() * 2.4, Math.sin(ang) * spd), baseScale });
      g.add(sp);
    }

    const ripple = this.makeVolumetricRipple(floor, 0x9cd8ff, 0.84);
    g.add(ripple.mesh);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.62,
      update: (p, dt) => {
        const flicker = Math.sin(p * Math.PI * 12) > -0.25 ? 1 : 0.3;
        boltMat.opacity = Math.max(0, (1 - p) * flicker);
        coreFlareMat.opacity = Math.max(0, 0.88 * (1 - p) * flicker);
        coreFlare.scale.setScalar((1.6 + p * 1.8) * scale);
        sparkMat.opacity = Math.max(0, 0.9 * (1 - p * 1.1));
        for (const s of sparks) {
          s.sprite.position.addScaledVector(s.vel, dt);
          s.vel.y -= 5.8 * dt;
          s.sprite.scale.setScalar(s.baseScale * (1 - p * 0.5));
        }
        ripple.mesh.scale.setScalar((1.1 + p * 5.0) * scale);
        ripple.mat.opacity = Math.max(0, 0.84 * (1 - p));
      },
      dispose: () => {
        for (const b of bolts) b.geo.dispose();
        boltMat.dispose();
        coreFlareMat.dispose();
        sparkMat.dispose();
        ripple.mat.dispose();
      },
    });
  }

  private spawnWater(center: Vector3, floor: Vector3, scale: number): void {
    this.spawnElementOrb(center, floor, 0x3fd2ff, 0x99f6ff, scale, 0.85);
  }

  private spawnHeal(floor: Vector3, scale: number): void {
    const g = new Group();
    const moteMat = this.makeGlowSpriteMat(0x7bffbd, 0.92);
    const goldMat = this.makeGlowSpriteMat(0xffe88c, 0.92);
    const motes: Array<{ sprite: Sprite; ang: number; strand: number; baseScale: number }> = [];
    for (let i = 0; i < 22; i++) {
      const strand = i % 2;
      const sp = new Sprite(strand === 0 ? moteMat : goldMat);
      const baseScale = (0.34 + (i % 3) * 0.12) * scale;
      sp.scale.setScalar(baseScale);
      motes.push({ sprite: sp, ang: (i / 22) * Math.PI * 4, strand, baseScale });
      g.add(sp);
    }

    const ripple = this.makeVolumetricRipple(floor, 0x7bffbd, 0.72);
    g.add(ripple.mesh);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.95,
      update: (p) => {
        const alpha = Math.sin(p * Math.PI);
        moteMat.opacity = alpha * 0.92;
        goldMat.opacity = alpha * 0.90;
        for (let i = 0; i < motes.length; i++) {
          const item = motes[i]!;
          const t = (p + i * 0.03) % 1;
          const a = item.ang + p * 6.5 + item.strand * Math.PI;
          const r = (0.78 - t * 0.32) * scale;
          item.sprite.position.set(floor.x + Math.cos(a) * r, floor.y + t * 2.6 * scale, floor.z + Math.sin(a) * r);
          item.sprite.scale.setScalar(item.baseScale * (0.75 + 0.35 * Math.sin(t * Math.PI)));
        }
        ripple.mesh.scale.setScalar((1.0 + p * 3.0) * scale);
        ripple.mat.opacity = alpha * 0.68;
      },
      dispose: () => {
        moteMat.dispose();
        goldMat.dispose();
        ripple.mat.dispose();
      },
    });
  }

  private spawnBuff(center: Vector3, scale: number): void {
    const g = new Group();
    const domeMat = new MeshBasicMaterial({
      color: 0x8be9ff,
      transparent: true,
      opacity: 0.44,
      wireframe: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const dome = new Mesh(this.domeGeo, domeMat);
    dome.position.copy(center);
    g.add(dome);

    const glowMat = this.makeGlowSpriteMat(0xffe084, 0.62);
    const glow = new Sprite(glowMat);
    glow.position.copy(center);
    glow.scale.setScalar(1.85 * scale);
    g.add(glow);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.78,
      update: (p) => {
        const pulse = Math.sin(p * Math.PI);
        const s = (0.75 + Math.sin(p * Math.PI * 0.5) * 0.55) * scale;
        dome.scale.setScalar(s);
        dome.rotation.y = p * 2.2;
        domeMat.opacity = pulse * 0.52;
        glow.scale.setScalar((1.5 + pulse * 0.9) * scale);
        glowMat.opacity = pulse * 0.56;
      },
      dispose: () => {
        domeMat.dispose();
        glowMat.dispose();
      },
    });
  }

  /**
   * 2026 Boss / Maester Dark Cast VFX (Seymour's Lance of Atrophy, Yunalesca's Dispelling Slap /
   * Hellbiter, Evrae's Poison Breath, BFA dark strikes):
   *  - Volumetric Fresnel plasma vortex core (violet-crimson, zero hard primitive edges)
   *  - Twisting 3D helical violet-crimson & smoldering amber plasma tendrils
   *  - Directional volumetric ember trails
   *  - Soft dual-tone volumetric ground shockwave ripples (tasteful 16-bit HDR glow, zero white blowout!)
   */
  private spawnDark(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();

    // 1. Volumetric violet-crimson core vortex
    const coreMat = this.makeVolumetricOrbMat(0xd93878, 0x6c1eff, 0.82);
    const core = new Mesh(this.orbGeo, coreMat);
    core.position.copy(center);
    g.add(core);

    const coreHaloMat = this.makeGlowSpriteMat(0xb63cff, 0.74);
    const coreHalo = new Sprite(coreHaloMat);
    coreHalo.position.copy(center);
    coreHalo.scale.setScalar(2.1 * scale);
    g.add(coreHalo);

    // 2. Twin twisting 3D curved plasma tendril ribbons wrapping the target
    const tendrilAMat = new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: SLASH_RIBBON_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0xe04284) },
        uColorB: { value: new Color(0x7c22ff) },
        uProgress: { value: 0 },
        uOpacity: { value: 0.88 },
      },
    });
    const tendrilA = new Mesh(this.slashArcGeo, tendrilAMat);
    tendrilA.position.copy(center);
    tendrilA.rotation.set(0.62, 0.25, -0.45);
    g.add(tendrilA);

    const tendrilBMat = new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: SLASH_RIBBON_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0xff9442) },
        uColorB: { value: new Color(0xc82b6e) },
        uProgress: { value: 0 },
        uOpacity: { value: 0.78 },
      },
    });
    const tendrilB = new Mesh(this.slashArcGeo, tendrilBMat);
    tendrilB.position.copy(center);
    tendrilB.rotation.set(-0.55, -0.35, 0.72);
    g.add(tendrilB);

    // 3. 3-strand twisting 3D volumetric helical plasma tendril nodes (violet, crimson, smoldering amber)
    const violetNodeMat = this.makeGlowSpriteMat(0x9a38ff, 0.86);
    const crimsonNodeMat = this.makeGlowSpriteMat(0xe63b72, 0.84);
    const amberNodeMat = this.makeGlowSpriteMat(0xff9244, 0.78);
    const tendrilNodes: Array<{
      sprite: Sprite;
      strand: number;
      frac: number;
      baseScale: number;
    }> = [];
    const totalNodes = 24;
    for (let i = 0; i < totalNodes; i++) {
      const strand = i % 3;
      const frac = Math.floor(i / 3) / (totalNodes / 3);
      const mat = strand === 0 ? violetNodeMat : strand === 1 ? crimsonNodeMat : amberNodeMat;
      const sp = new Sprite(mat);
      const baseScale = (0.38 + (1 - frac) * 0.34) * scale;
      sp.scale.setScalar(baseScale);
      tendrilNodes.push({ sprite: sp, strand, frac, baseScale });
      g.add(sp);
    }

    // 4. Directional volumetric ember trails arcing away from the strike
    const embers: Array<{ sprite: Sprite; vel: Vector3; curl: number; baseScale: number }> = [];
    for (let i = 0; i < 16; i++) {
      const sp = new Sprite(i % 3 === 0 ? amberNodeMat : i % 2 === 0 ? crimsonNodeMat : violetNodeMat);
      sp.position.copy(center);
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 2.0 + Math.random() * 2.8;
      const baseScale = (0.24 + (i % 3) * 0.11) * scale;
      sp.scale.setScalar(baseScale);
      embers.push({
        sprite: sp,
        vel: new Vector3(Math.cos(ang) * spd, 0.85 + Math.random() * 2.1, Math.sin(ang) * spd),
        curl: (i % 2 === 0 ? 1 : -1) * (1.8 + Math.random() * 1.4),
        baseScale,
      });
      g.add(sp);
    }

    // 5. Soft dual-tone volumetric ground shockwave ripples (violet outer + smoldering amber echo)
    const outerRipple = this.makeVolumetricRipple(floor, 0xb842ff, 0.78);
    const innerRipple = this.makeVolumetricRipple(
      new Vector3(floor.x, floor.y + 0.015, floor.z),
      0xff8a40,
      0.56,
    );
    g.add(outerRipple.mesh, innerRipple.mesh);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 0.92,
      update: (p, dt) => {
        const env = Math.sin(p * Math.PI);
        const fadeOut = Math.max(0, 1 - Math.pow(p, 1.35));

        const s = (0.38 + env * 1.42) * scale;
        core.scale.set(s, s * 1.18, s);
        core.rotation.y = p * 4.5;
        coreMat.uniforms['uTime']!.value = this.clock;
        coreMat.uniforms['uOpacity']!.value = env * 0.82;

        coreHalo.scale.setScalar((1.45 + env * 1.85) * scale);
        coreHaloMat.opacity = env * 0.7;

        tendrilA.rotation.y = p * 5.8;
        tendrilA.rotation.z = -0.45 + p * 2.2;
        tendrilA.scale.setScalar((0.72 + p * 1.12) * scale);
        tendrilAMat.uniforms['uProgress']!.value = Math.min(1, p * 1.15);
        tendrilAMat.uniforms['uOpacity']!.value = Math.max(0, 0.88 * env);

        tendrilB.rotation.y = -p * 5.2;
        tendrilB.rotation.z = 0.72 - p * 2.0;
        tendrilB.scale.setScalar((0.62 + p * 1.24) * scale);
        tendrilBMat.uniforms['uProgress']!.value = Math.min(1, p * 1.08);
        tendrilBMat.uniforms['uOpacity']!.value = Math.max(0, 0.78 * env);

        violetNodeMat.opacity = fadeOut * 0.86;
        crimsonNodeMat.opacity = fadeOut * 0.84;
        amberNodeMat.opacity = fadeOut * 0.78;

        for (const n of tendrilNodes) {
          const u = Math.min(1, p * 1.15 + n.frac * 0.45);
          const strandAngle = (n.strand / 3) * Math.PI * 2 + u * 6.8 + n.frac * 2.4;
          const radius = (0.35 + Math.sin(u * Math.PI) * 0.92 + n.frac * 0.28) * scale;
          const y = floor.y + (0.18 + u * 2.45 + Math.sin(strandAngle * 1.5) * 0.16) * scale;
          n.sprite.position.set(floor.x + Math.cos(strandAngle) * radius, y, floor.z + Math.sin(strandAngle) * radius);
          n.sprite.scale.setScalar(n.baseScale * (0.65 + 0.55 * env));
        }

        for (const e of embers) {
          const vx = e.vel.x;
          const vz = e.vel.z;
          const rot = e.curl * dt;
          const cr = Math.cos(rot);
          const sr = Math.sin(rot);
          e.vel.x = vx * cr - vz * sr;
          e.vel.z = vx * sr + vz * cr;
          e.vel.y -= 3.6 * dt;
          e.sprite.position.addScaledVector(e.vel, dt);
          e.sprite.scale.setScalar(e.baseScale * (1 - p * 0.48));
        }

        outerRipple.mesh.scale.setScalar((1.0 + p * 4.8) * scale);
        outerRipple.mesh.rotation.z = p * 1.8;
        outerRipple.mat.opacity = Math.max(0, 0.76 * (1 - p));

        const pi = Math.max(0, (p - 0.12) / 0.88);
        innerRipple.mesh.scale.setScalar((0.75 + pi * 3.8) * scale);
        innerRipple.mesh.rotation.z = -pi * 2.2;
        innerRipple.mat.opacity = Math.max(0, 0.54 * (1 - pi));
      },
      dispose: () => {
        coreMat.dispose();
        coreHaloMat.dispose();
        tendrilAMat.dispose();
        tendrilBMat.dispose();
        violetNodeMat.dispose();
        crimsonNodeMat.dispose();
        amberNodeMat.dispose();
        outerRipple.mat.dispose();
        innerRipple.mat.dispose();
      },
    });
  }

  private spawnElementOrb(center: Vector3, floor: Vector3, mainHex: number, rimHex: number, scale: number, duration: number): void {
    const g = new Group();
    const orbMat = this.makeVolumetricOrbMat(mainHex, rimHex, 0.82);
    const orb = new Mesh(this.orbGeo, orbMat);
    orb.position.copy(center);
    g.add(orb);

    const haloMat = this.makeGlowSpriteMat(mainHex, 0.78);
    const halo = new Sprite(haloMat);
    halo.position.copy(center);
    halo.scale.setScalar(2.1 * scale);
    g.add(halo);

    const sparkMat = this.makeGlowSpriteMat(rimHex, 0.88);
    const flares: Array<{ sprite: Sprite; ang: number; rad: number; speed: number; baseScale: number }> = [];
    for (let i = 0; i < 14; i++) {
      const sp = new Sprite(sparkMat);
      const baseScale = (0.30 + (i % 3) * 0.14) * scale;
      sp.scale.setScalar(baseScale);
      flares.push({
        sprite: sp,
        ang: (i / 14) * Math.PI * 2,
        rad: (0.48 + (i % 3) * 0.34) * scale,
        speed: 3.4 + (i % 4) * 0.45,
        baseScale,
      });
      g.add(sp);
    }

    const ripple = this.makeVolumetricRipple(floor, rimHex, 0.80);
    g.add(ripple.mesh);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration,
      update: (p) => {
        const pulse = Math.sin(p * Math.PI);
        const s = (0.38 + pulse * 1.55) * scale;
        orb.scale.setScalar(s);
        orb.rotation.y = p * 3.8;
        orbMat.uniforms['uTime']!.value = this.clock;
        orbMat.uniforms['uOpacity']!.value = pulse * 0.8;
        halo.scale.setScalar((1.5 + pulse * 1.8) * scale);
        haloMat.opacity = pulse * 0.72;
        sparkMat.opacity = Math.max(0, 0.88 * (1 - p * 1.08));
        for (const f of flares) {
          const a = f.ang + p * f.speed;
          const r = f.rad * (0.55 + p * 1.45);
          f.sprite.position.set(
            center.x + Math.cos(a) * r,
            center.y + (Math.sin(a * 1.5) * 0.45 + p * 0.9) * scale,
            center.z + Math.sin(a) * r,
          );
          f.sprite.scale.setScalar(f.baseScale * (1 - p * 0.4));
        }
        ripple.mesh.scale.setScalar((1.0 + p * 4.8) * scale);
        ripple.mat.opacity = Math.max(0, 0.8 * (1 - p));
      },
      dispose: () => {
        orbMat.dispose();
        haloMat.dispose();
        sparkMat.dispose();
        ripple.mat.dispose();
      },
    });
  }

  private spawnOverdrive(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const primary = this.game === 'ffx2' ? 0xf7a8e0 : 0xffdf78;
    const secondary = this.game === 'ffx2' ? 0x99f2ff : 0x70e4ff;

    // Edge-only Fresnel aura shell: transparent across the center so the hero's face & weapon stay crystal-clear
    const auraMat = new ShaderMaterial({
      vertexShader: OVERDRIVE_FRESNEL_VERT,
      fragmentShader: OVERDRIVE_FRESNEL_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uColorA: { value: new Color(primary) },
        uColorB: { value: new Color(secondary) },
        uOpacity: { value: 0.58 },
      },
    });
    const aura = new Mesh(this.orbGeo, auraMat);
    aura.position.copy(center);
    g.add(aura);

    // Twin sleek counter-spinning tilted orbital energy rings framing the hero cleanly
    const haloAMat = new MeshBasicMaterial({ color: primary, transparent: true, opacity: 0.72, blending: AdditiveBlending, depthWrite: false });
    const haloA = new Mesh(this.auraRingGeo, haloAMat);
    haloA.position.copy(center);
    haloA.rotation.set(0.55, 0, 0.34);
    g.add(haloA);

    const haloBMat = new MeshBasicMaterial({ color: secondary, transparent: true, opacity: 0.62, blending: AdditiveBlending, depthWrite: false });
    const haloB = new Mesh(this.auraRingGeo, haloBMat);
    haloB.position.copy(center);
    haloB.rotation.set(-0.58, 0.4, -0.38);
    g.add(haloB);

    // Crisp rising golden & azure Limit Break volumetric plasma sparks spiraling outside the hero silhouette
    const sparkGoldMat = this.makeGlowSpriteMat(primary, 0.92);
    const sparkCyanMat = this.makeGlowSpriteMat(secondary, 0.85);
    const sparks: Array<{ sprite: Sprite; ang: number; phase: number; speed: number; radius: number; baseScale: number }> = [];
    for (let i = 0; i < 20; i++) {
      const sp = new Sprite(i % 3 === 0 ? sparkCyanMat : sparkGoldMat);
      const baseScale = (0.36 + (i % 3) * 0.14) * scale;
      sp.scale.setScalar(baseScale);
      sparks.push({
        sprite: sp,
        ang: (i / 20) * Math.PI * 2 + (i % 2) * 0.16,
        phase: (i * 0.17) % 1,
        speed: 0.85 + (i % 4) * 0.16,
        radius: 0.76 + (i % 3) * 0.24,
        baseScale,
      });
      g.add(sp);
    }

    const ripple = this.makeVolumetricRipple(floor, primary, 0.78);
    g.add(ripple.mesh);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration: 1.25,
      update: (p) => {
        const pulse = Math.sin(p * Math.PI);
        aura.scale.setScalar((1.15 + p * 2.15) * scale);
        auraMat.uniforms['uOpacity']!.value = pulse * 0.56;

        haloA.scale.setScalar((1.25 + p * 1.65) * scale);
        haloA.rotation.y = p * 5.2;
        haloA.rotation.z = 0.34 + p * 1.4;
        haloAMat.opacity = pulse * 0.72;

        haloB.scale.setScalar((1.05 + p * 1.95) * scale);
        haloB.rotation.y = -p * 4.6;
        haloB.rotation.x = -0.58 - p * 1.2;
        haloBMat.opacity = pulse * 0.62;

        sparkGoldMat.opacity = Math.max(0, pulse * 0.92);
        sparkCyanMat.opacity = Math.max(0, pulse * 0.84);
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i]!;
          const t = (p * sp.speed + sp.phase) % 1;
          const a = sp.ang + p * 3.8;
          const r = (sp.radius + t * 0.55) * scale;
          const s = 1 - t * 0.45;
          sp.sprite.position.set(floor.x + Math.cos(a) * r, floor.y + (0.12 + t * 2.55) * scale, floor.z + Math.sin(a) * r);
          sp.sprite.scale.setScalar(sp.baseScale * s);
        }

        ripple.mesh.scale.setScalar((1.3 + p * 6.2) * scale);
        ripple.mat.opacity = Math.max(0, 0.76 * (1 - p));
      },
      dispose: () => {
        auraMat.dispose();
        haloAMat.dispose();
        haloBMat.dispose();
        sparkGoldMat.dispose();
        sparkCyanMat.dispose();
        ripple.mat.dispose();
      },
    });
  }

  /** Real-time GLSL expanding planar floor shockwave ring (elemental blasts, heavy strikes, Aeon summons & Overdrives). */
  spawnGroundShockwave(pos: readonly [number, number, number], colorHex: number, maxRadius = 4.2, duration = 0.68): void {
    const g = new Group();
    const mat = new ShaderMaterial({
      vertexShader: SLASH_RIBBON_VERT,
      fragmentShader: SHOCKWAVE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColor: { value: new Color(colorHex) },
        uProgress: { value: 0 },
      },
    });
    const plane = new Mesh(this.shockPlaneGeo, mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(pos[0], pos[1] + 0.045, pos[2]);
    plane.scale.setScalar(maxRadius * 2);
    g.add(plane);

    this.addBurst({
      group: g,
      light: null,
      age: 0,
      duration,
      update: (p) => {
        mat.uniforms['uProgress']!.value = p;
      },
      dispose: () => {
        mat.dispose();
      },
    });
  }

  /**
   * Radiant golden-sapphire Victory Sending Swirl Burst rising in intertwined double-helix ribbons
   * around the victorious party with expanding Fayth resonance rings and warm dynamic illumination.
   */
  spawnVictorySending(at: readonly [number, number, number], scale = 1.0): void {
    const g = new Group();
    g.name = 'spira3d-victory-sending';
    const goldColor = this.game === 'ffx2' ? 0xffb6df : 0xffe28a;
    const cyanColor = this.game === 'ffx2' ? 0xc2a8ff : 0x7ee8ff;
    const ivoryColor = 0xfff8e4;

    const goldMat = new MeshBasicMaterial({
      color: goldColor,
      transparent: true,
      opacity: 0.96,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const cyanMat = new MeshBasicMaterial({
      color: cyanColor,
      transparent: true,
      opacity: 0.92,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const ivoryMat = new MeshBasicMaterial({
      color: ivoryColor,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });

    const motes: Array<{
      mesh: Mesh;
      baseAngle: number;
      strand: number;
      baseRadius: number;
      speed: number;
      phase: number;
      baseScale: number;
    }> = [];

    for (let i = 0; i < 36; i++) {
      const strand = i % 3;
      const mat = strand === 0 ? goldMat : strand === 1 ? cyanMat : ivoryMat;
      const m = new Mesh(this.shardGeo, mat);
      const baseScale = (0.24 + (i % 4) * 0.11) * scale;
      m.scale.set(baseScale * 0.72, baseScale * 1.45, baseScale * 0.72);
      motes.push({
        mesh: m,
        baseAngle: (i / 36) * Math.PI * 6,
        strand,
        baseRadius: (0.95 + (i % 5) * 0.42) * scale,
        speed: strand === 1 ? -4.8 : 5.4,
        phase: (i / 36) * 0.85,
        baseScale,
      });
      g.add(m);
    }

    // Two ascending glowing halo bands gliding upward through the Sending column
    const riseRingMatA = new MeshBasicMaterial({
      color: goldColor,
      transparent: true,
      opacity: 0.75,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const riseRingA = new Mesh(this.shockRingGeo, riseRingMatA);
    riseRingA.rotation.x = -Math.PI / 2;
    riseRingA.position.set(at[0], at[1] + 0.12, at[2]);
    g.add(riseRingA);

    const riseRingMatB = new MeshBasicMaterial({
      color: cyanColor,
      transparent: true,
      opacity: 0.65,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const riseRingB = new Mesh(this.shockRingGeo, riseRingMatB);
    riseRingB.rotation.x = -Math.PI / 2;
    riseRingB.position.set(at[0], at[1] + 0.25, at[2]);
    g.add(riseRingB);

    const light = new PointLight(goldColor, 9.5, 19 * scale);
    light.position.set(at[0], at[1] + 1.4 * scale, at[2]);
    g.add(light);

    this.spawnGroundShockwave(at, goldColor, 6.2 * scale, 1.35);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: 2.8,
      update: (p, dt) => {
        const env = Math.sin(Math.min(1, p) * Math.PI);
        const fadeOut = 1 - Math.max(0, (p - 0.68) / 0.32);
        const fadeIn = Math.min(1, p / 0.14);
        const alpha = fadeIn * fadeOut;

        goldMat.opacity = 0.96 * alpha;
        cyanMat.opacity = 0.90 * alpha;
        ivoryMat.opacity = 0.94 * alpha;

        for (const item of motes) {
          const t = Math.min(1.25, p * 1.15 + item.phase * 0.45);
          const ang = item.baseAngle + p * item.speed;
          const rad = item.baseRadius * (0.72 + Math.sin(t * Math.PI * 0.85) * 0.58 + p * 0.32);
          const y = at[1] + 0.15 + (t * 3.85 + Math.sin(p * 7 + item.baseAngle) * 0.18) * scale;
          item.mesh.position.set(at[0] + Math.cos(ang) * rad, y, at[2] + Math.sin(ang) * rad);
          item.mesh.rotation.y += dt * 4.5;
          item.mesh.rotation.z = Math.sin(ang) * 0.35;
        }

        riseRingA.position.y = at[1] + 0.1 + p * 3.9 * scale;
        riseRingA.scale.setScalar((1.1 + p * 2.8) * scale);
        riseRingA.rotation.z = p * 3.2;
        riseRingMatA.opacity = 0.72 * env;

        const pb = Math.max(0, (p - 0.12) / 0.88);
        riseRingB.position.y = at[1] + 0.18 + pb * 3.5 * scale;
        riseRingB.scale.setScalar((0.85 + pb * 3.4) * scale);
        riseRingB.rotation.z = -pb * 2.6;
        riseRingMatB.opacity = 0.64 * Math.sin(pb * Math.PI);

        light.position.y = at[1] + (1.2 + p * 2.1) * scale;
        light.intensity = 9.5 * env;
      },
      dispose: () => {
        goldMat.dispose();
        cyanMat.dispose();
        ivoryMat.dispose();
        riseRingMatA.dispose();
        riseRingMatB.dispose();
      },
    });
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.activeRing.visible) {
      const pulse = 1 + Math.sin(this.clock * 3.4) * 0.055;
      this.activeRing.scale.setScalar(pulse);
      this.activeRing.rotation.z = this.clock * 0.55;
      this.activeOuter.rotation.z = -this.clock * 0.35;
      this.activeRingMat.opacity = 0.52 + Math.sin(this.clock * 3.4) * 0.16;
      this.activeChevrons.rotation.y = this.clock * 1.1;
      this.activeChevrons.position.y = Math.sin(this.clock * 3.4) * 0.04;
      this.activeChevronMat.opacity = 0.56 + Math.sin(this.clock * 3.4) * 0.22;
    }
    if (this.targetHalo.visible) {
      if (this.targetSnap > 0.002) {
        this.targetSnap *= Math.exp(-Math.max(0, dt) * 9.5);
      } else {
        this.targetSnap = 0;
      }
      const breathe = 1 + Math.sin(this.clock * 4.4) * 0.032;
      this.targetHalo.scale.setScalar(this.targetBaseRadius * breathe * (1 + this.targetSnap * 0.26));
      this.targetOuterRing.rotation.z = -this.clock * 0.65;
      this.targetDiamondA.rotation.z = this.clock * 1.15;
      this.targetDiamondB.rotation.z = Math.PI / 4 - this.clock * 1.45;
      this.targetChevronsLower.rotation.y = this.clock * 1.55;
      this.targetChevronsLower.position.y = Math.sin(this.clock * 4.0) * 0.045;
      this.targetChevronsUpper.rotation.y = -this.clock * 1.95;
      this.targetChevronsUpper.position.y = Math.cos(this.clock * 4.0) * 0.055;
      const snapBoost = this.targetSnap * 0.32;
      this.targetHaloMat.opacity = Math.min(1, 0.44 + Math.sin(this.clock * 4.4) * 0.14 + snapBoost);
      this.targetAccentMat.opacity = Math.min(1, 0.54 + Math.cos(this.clock * 3.8) * 0.16 + snapBoost);
      this.targetChevronMat.opacity = Math.min(1, 0.74 + Math.sin(this.clock * 5.2) * 0.16 + snapBoost);
    }

    for (const aura of this.statusAuras.values()) {
      aura.update(this.clock);
    }
    for (const aura of this.overdriveAuras.values()) {
      aura.update(this.clock);
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]!;
      b.age += dt;
      const p = Math.min(1, b.age / b.duration);
      b.update(p, dt);
      if (b.age >= b.duration) {
        b.group.removeFromParent();
        b.dispose();
        this.bursts.splice(i, 1);
      }
    }

    const safeDt = Math.max(0, dt);
    // Decay the 2 pooled Dynamic Impact PointLights smoothly (`intensity -> 0` over ~0.45s)
    for (const slot of this.impactLightPool) {
      if (!slot.active) continue;
      slot.age += safeDt;
      const u = Math.min(1, slot.age / slot.duration);
      if (u >= 1) {
        slot.active = false;
        slot.light.intensity = 0;
      } else {
        slot.light.intensity = slot.peakIntensity * Math.pow(1 - u, 1.85);
      }
    }

    for (let i = this.scars.length - 1; i >= 0; i--) {
      const scar = this.scars[i]!;
      scar.age += safeDt;
      const ageFrac = Math.min(1, scar.age / scar.lifetime);
      const fadeIn = Math.min(1, scar.age / 0.28);
      const fadeOut = scar.age > scar.lifetime - 4.0 ? Math.max(0, (scar.lifetime - scar.age) / 4.0) : 1.0;
      scar.mat.uniforms['uTime']!.value = this.clock;
      scar.mat.uniforms['uAgeFrac']!.value = ageFrac;
      scar.mat.uniforms['uOpacity']!.value = fadeIn * fadeOut * 0.88;
      if (scar.age >= scar.lifetime) {
        scar.mesh.removeFromParent();
        scar.mat.dispose();
        this.scars.splice(i, 1);
      }
    }

    this.ultimates.update(safeDt);
  }

  dispose(): void {
    this.ultimates.dispose();
    delete this.group.userData['spira3dVfx'];
    for (const slot of this.impactLightPool) {
      slot.active = false;
      slot.light.intensity = 0;
      slot.light.removeFromParent();
      slot.light.dispose();
    }
    this.impactLightPool.length = 0;
    this.recentBursts.length = 0;
    this.recentProjectiles.length = 0;
    for (const scar of this.scars) {
      scar.mesh.removeFromParent();
      scar.mat.dispose();
    }
    this.scars.length = 0;
    for (const b of this.bursts) {
      b.group.removeFromParent();
      b.dispose();
    }
    this.bursts.length = 0;
    for (const aura of this.statusAuras.values()) {
      aura.dispose();
    }
    this.statusAuras.clear();
    for (const aura of this.overdriveAuras.values()) {
      aura.dispose();
    }
    this.overdriveAuras.clear();
    this.activeRing.geometry.dispose();
    this.activeRingMat.dispose();
    this.activeOuter.geometry.dispose();
    this.activeOuterMat.dispose();
    this.activeChevronMat.dispose();
    this.targetOuterRing.geometry.dispose();
    this.targetDiamondA.geometry.dispose();
    this.targetDiamondB.geometry.dispose();
    this.targetHaloMat.dispose();
    this.targetAccentMat.dispose();
    this.targetChevronMat.dispose();
    this.shardGeo.dispose();
    this.orbGeo.dispose();
    this.ballGeo.dispose();
    this.domeGeo.dispose();
    this.slashArcGeo.dispose();
    this.shockRingGeo.dispose();
    this.shockPlaneGeo.dispose();
    this.auraRingGeo.dispose();
    this.group.removeFromParent();
  }
}
