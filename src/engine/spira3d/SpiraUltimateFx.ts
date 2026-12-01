/**
 * Signature 3D Aeon Overdrive, Boss Ultimate & Phase-Shift Set-Pieces (`src/engine/spira3d/SpiraUltimateFx.ts`).
 *
 * Handcrafted multi-beat GLSL/Three.js theatrical combat spectacles designed for Echoes of Spira:
 *  - Bahamut (`mega-flare`): arena eclipse, elevated spinning solar-plasma charge orb, colossal
 *    multi-layered volumetric energy beam across the arena + cascading concentric floor shockwaves
 *  - Shiva (`diamond-dust`): towering translucent sapphire ice-spire prism cage erupting around
 *    the target, dazzling diamond frost-flash pulse, and shattering crystal explosion
 *  - Ifrit (`hellfire`): glowing molten floor fissures cracking open beneath the target, rising
 *    volcanic fire plume, and blazing descending meteor detonation
 *  - Valefor (`energy-ray`): sweeping twin luminous azure-gold sky beams cutting diagonally
 *  - Ixion (`thors-hammer`): crackling sapphire lightning pillar cage + central sky thunderbolt
 *  - Anima (`oblivion`): erupting dark obsidian Farplane chain spires + abyssal vortex rift
 *  - Seymour Flux (`total-annihilation`): radiant magenta-gold converging Fayth lance barrage
 *  - Lady Yunalesca (`mega-death` / `yunalesca-phase`): swirling obsidian-crimson Farplane halo
 *    and escalating Form II/III spectral aura burst
 *  - Braska's Final Aeon (`bfa-ultimate` / `bfa-phase`): molten ember shockwave, golden-magma
 *    beam/pillar strike, and Phase-2 caldera ignition flare
 *  - Evrae (`poison-breath`): sweeping toxic emerald-violet miasma plume
 *
 * All shaders use additive or translucent edge-softened blending with `depthWrite: false` and
 * open sightlines so hero & boss silhouettes and faces stay crisp and never wash out.
 */

import {
  AdditiveBlending,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';

export type BattleScarKind = 'scorch' | 'frost' | 'lightning' | 'fayth';

export type UltimateKind =
  | 'mega-flare'
  | 'diamond-dust'
  | 'hellfire'
  | 'energy-ray'
  | 'thors-hammer'
  | 'oblivion'
  | 'total-annihilation'
  | 'mega-death'
  | 'yunalesca-phase'
  | 'bfa-ultimate'
  | 'bfa-phase'
  | 'poison-breath';

export interface UltimateMeta {
  readonly kind: UltimateKind;
  readonly duration: number;
  readonly impactDelayMs: number;
  readonly color: number;
  readonly accentColor: number;
  readonly eclipse: number;
  readonly lightIntensity: number;
  readonly scarKind: BattleScarKind;
  readonly scarRadius: number;
  readonly dofAmount: number;
}

export const ULTIMATE_META: Readonly<Record<UltimateKind, UltimateMeta>> = {
  'mega-flare': {
    kind: 'mega-flare',
    duration: 2.35,
    impactDelayMs: 920,
    color: 0xffa838,
    accentColor: 0xff3b24,
    eclipse: 0.68,
    lightIntensity: 7.2,
    scarKind: 'fayth',
    scarRadius: 3.1,
    dofAmount: 0.52,
  },
  'diamond-dust': {
    kind: 'diamond-dust',
    duration: 2.25,
    impactDelayMs: 1220,
    color: 0x7ae8ff,
    accentColor: 0xdff8ff,
    eclipse: 0.52,
    lightIntensity: 6.5,
    scarKind: 'frost',
    scarRadius: 2.85,
    dofAmount: 0.5,
  },
  hellfire: {
    kind: 'hellfire',
    duration: 2.3,
    impactDelayMs: 1240,
    color: 0xff621a,
    accentColor: 0xffcf5c,
    eclipse: 0.58,
    lightIntensity: 7.0,
    scarKind: 'scorch',
    scarRadius: 3.0,
    dofAmount: 0.5,
  },
  'energy-ray': {
    kind: 'energy-ray',
    duration: 1.95,
    impactDelayMs: 680,
    color: 0x62d8ff,
    accentColor: 0xffe48f,
    eclipse: 0.42,
    lightIntensity: 6.0,
    scarKind: 'fayth',
    scarRadius: 2.5,
    dofAmount: 0.46,
  },
  'thors-hammer': {
    kind: 'thors-hammer',
    duration: 2.05,
    impactDelayMs: 880,
    color: 0x7cb8ff,
    accentColor: 0xe6f2ff,
    eclipse: 0.5,
    lightIntensity: 6.8,
    scarKind: 'lightning',
    scarRadius: 2.75,
    dofAmount: 0.48,
  },
  oblivion: {
    kind: 'oblivion',
    duration: 2.35,
    impactDelayMs: 1180,
    color: 0x9b46ff,
    accentColor: 0xff4c78,
    eclipse: 0.66,
    lightIntensity: 6.8,
    scarKind: 'fayth',
    scarRadius: 2.95,
    dofAmount: 0.52,
  },
  'total-annihilation': {
    kind: 'total-annihilation',
    duration: 2.15,
    impactDelayMs: 960,
    color: 0xff4cc6,
    accentColor: 0xffdf7a,
    eclipse: 0.56,
    lightIntensity: 6.5,
    scarKind: 'fayth',
    scarRadius: 2.7,
    dofAmount: 0.48,
  },
  'mega-death': {
    kind: 'mega-death',
    duration: 2.1,
    impactDelayMs: 940,
    color: 0xe8325a,
    accentColor: 0x9b48ff,
    eclipse: 0.62,
    lightIntensity: 6.2,
    scarKind: 'fayth',
    scarRadius: 2.65,
    dofAmount: 0.48,
  },
  'yunalesca-phase': {
    kind: 'yunalesca-phase',
    duration: 1.95,
    impactDelayMs: 620,
    color: 0xd9305c,
    accentColor: 0xb678ff,
    eclipse: 0.54,
    lightIntensity: 6.0,
    scarKind: 'fayth',
    scarRadius: 2.55,
    dofAmount: 0.44,
  },
  'bfa-ultimate': {
    kind: 'bfa-ultimate',
    duration: 2.2,
    impactDelayMs: 940,
    color: 0xff8026,
    accentColor: 0xffe07d,
    eclipse: 0.6,
    lightIntensity: 7.2,
    scarKind: 'scorch',
    scarRadius: 2.95,
    dofAmount: 0.5,
  },
  'bfa-phase': {
    kind: 'bfa-phase',
    duration: 2.05,
    impactDelayMs: 680,
    color: 0xff9430,
    accentColor: 0xfff0a0,
    eclipse: 0.56,
    lightIntensity: 6.8,
    scarKind: 'scorch',
    scarRadius: 2.8,
    dofAmount: 0.46,
  },
  'poison-breath': {
    kind: 'poison-breath',
    duration: 2.0,
    impactDelayMs: 780,
    color: 0x45e88a,
    accentColor: 0xa44aff,
    eclipse: 0.36,
    lightIntensity: 5.5,
    scarKind: 'scorch',
    scarRadius: 2.4,
    dofAmount: 0.38,
  },
};

/**
 * Identify whether an action corresponds to a handcrafted signature 3D Aeon Overdrive or Boss Ultimate.
 * Returns `null` for standard moves so regular combat VFX runs untouched.
 */
export function classifySignatureUltimate(
  abilityId: string | undefined,
  abilityName: string | undefined,
  actorId: string | undefined,
  actionKind: string | undefined,
): UltimateKind | null {
  const id = (abilityId ?? '').toLowerCase();
  const name = (abilityName ?? '').toLowerCase();
  const actor = (actorId ?? '').toLowerCase();
  const kind = (actionKind ?? '').toLowerCase();
  const isOverdrive = kind === 'overdrive';

  // Bahamut — Mega Flare
  if (id.includes('mega-flare') || name.includes('mega flare') || (actor.includes('bahamut') && isOverdrive)) {
    return 'mega-flare';
  }
  // Shiva — Diamond Dust
  if (id.includes('diamond-dust') || name.includes('diamond dust') || (actor.includes('shiva') && isOverdrive)) {
    return 'diamond-dust';
  }
  // Ifrit — Hellfire
  if (
    id.includes('hellfire') ||
    id.includes('hell-fire') ||
    name.includes('hellfire') ||
    (actor.includes('ifrit') && isOverdrive)
  ) {
    return 'hellfire';
  }
  // Valefor — Energy Ray / Energy Blast
  if (
    id.includes('energy-ray') ||
    id.includes('energy-blast') ||
    name.includes('energy ray') ||
    name.includes('energy blast') ||
    (actor.includes('valefor') && isOverdrive)
  ) {
    return 'energy-ray';
  }
  // Ixion — Thor's Hammer
  if (
    id.includes('thors-hammer') ||
    name.includes("thor's hammer") ||
    name.includes('thors hammer') ||
    (actor.includes('ixion') && isOverdrive)
  ) {
    return 'thors-hammer';
  }
  // Anima — Oblivion / Pain (careful not to match FFX-2 hero 'paine')
  const isPainAbility =
    id === 'pain' || id.endsWith('-pain') || name === 'pain' || (actor.includes('anima') && id.includes('pain'));
  if (id.includes('oblivion') || name.includes('oblivion') || isPainAbility || (actor.includes('anima') && isOverdrive)) {
    return 'oblivion';
  }
  // Seymour Flux — Total Annihilation / Lance of Atrophy
  if (
    id.includes('total-annihilation') ||
    name.includes('total annihilation') ||
    id.includes('lance-of-atrophy') ||
    name.includes('lance of atrophy') ||
    (actor.includes('seymour') && isOverdrive)
  ) {
    return 'total-annihilation';
  }
  // Lady Yunalesca — Mega-Death
  if (id.includes('mega-death') || name.includes('mega-death') || name.includes('mega death')) {
    return 'mega-death';
  }
  // Braska's Final Aeon — Triumphant Grasp / Jecht Beam / Ultimate Jecht Shot
  if (
    id.includes('triumphant-grasp') ||
    name.includes('triumphant grasp') ||
    id.includes('jecht-beam') ||
    name.includes('jecht beam') ||
    id.includes('ultimate-jecht-shot') ||
    name.includes('ultimate jecht shot') ||
    ((actor.includes('braska') || actor.includes('bfa')) && isOverdrive)
  ) {
    return 'bfa-ultimate';
  }
  // Evrae — Poison Breath
  if (id.includes('poison-breath') || name.includes('poison breath')) {
    return 'poison-breath';
  }

  return null;
}

/** Identify bespoke 3D phase-shift flourishes for multi-form flagship bosses. */
export function classifyFormChangeUltimate(enemyId: string | undefined): UltimateKind | null {
  const id = (enemyId ?? '').toLowerCase();
  if (id.includes('yunalesca')) return 'yunalesca-phase';
  if (id.includes('braska') || id.includes('bfa') || id.includes('jecht')) return 'bfa-phase';
  return null;
}

// ---------------------------------------------------------------------------
// Custom GLSL Shaders (Additive / Edge-Softened Volumetric Set-Piece Materials)
// ---------------------------------------------------------------------------

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_BEAM_FRAG = /* glsl */ `
  uniform vec3 uColorCore;
  uniform vec3 uColorOuter;
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    // Smooth lengthwise growth from emitter (vUv.y = 0) to target (vUv.y = 1)
    float head = smoothstep(uGrow + 0.08, uGrow - 0.06, vUv.y);
    float ends = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));
    // Sculpted volumetric cylinder falloff: crisp luminous spine, soft edge feather with zero whiteout veil
    float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float vol = pow(clamp(facing, 0.0, 1.0), 1.9);
    // Helical streaming plasma bands racing toward target
    float helixA = 0.5 + 0.5 * sin(vUv.x * 18.8495 - vUv.y * 14.0 + uTime * 22.0);
    float helixB = 0.5 + 0.5 * sin(vUv.x * 12.5663 + vUv.y * 22.0 - uTime * 16.0);
    float plasma = 0.52 + 0.48 * (helixA * 0.65 + helixB * 0.35);
    float alpha = clamp(head * ends * vol * plasma * uOpacity, 0.0, 0.92);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorOuter, uColorCore, pow(vol, 1.55));
    col = mix(col, vec3(1.0, 0.96, 0.86), pow(vol, 5.2) * 0.42);
    gl_FragColor = vec4(col * 1.08, alpha);
  }
`;

const SOLAR_ORB_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 2.5);
    float core = pow(clamp(ndotv, 0.0, 1.0), 3.4);
    float veins = 0.5 + 0.5 * sin(vUv.x * 24.0 + uTime * 12.0) * cos(vUv.y * 18.0 - uTime * 9.0);
    float intensity = rim * (0.72 + 0.42 * veins) + core * 0.42;
    float alpha = clamp(intensity * uOpacity, 0.0, 0.88);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorB, uColorA, smoothstep(0.18, 0.88, core + veins * 0.35));
    col = mix(col, vec3(1.0, 0.95, 0.82), pow(core, 3.0) * 0.42);
    gl_FragColor = vec4(col * 1.06, alpha);
  }
`;

const ICE_PRISM_FRAG = /* glsl */ `
  uniform vec3 uColorDeep;
  uniform vec3 uColorBright;
  uniform float uFlash;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(clamp(1.0 - ndotv, 0.0, 1.0), 2.3);
    float facets = 0.55 + 0.45 * sin(vUv.x * 31.4159 + vUv.y * 8.0);
    float tipGlow = smoothstep(0.05, 0.95, vUv.y);
    float baseFade = smoothstep(0.0, 0.12, vUv.y);
    float alpha = clamp((0.24 + fresnel * 0.66) * baseFade * uOpacity, 0.0, 0.86);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorDeep, uColorBright, clamp(fresnel * 0.78 + tipGlow * 0.32, 0.0, 1.0));
    col *= (0.82 + 0.32 * facets);
    col = mix(col, vec3(0.95, 0.99, 1.0), clamp(uFlash * (0.45 + 0.25 * tipGlow), 0.0, 0.58));
    gl_FragColor = vec4(col * (1.02 + uFlash * 0.28), alpha);
  }
`;

const PLANE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LAVA_FISSURE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float spread = smoothstep(0.0, 0.35, uProgress);
    float outerMask = 1.0 - smoothstep(0.45 * spread + 0.25, 1.0, r);
    // Jagged radial magma cracks
    float warp = sin(r * 14.0 - ang * 3.0) * 0.16;
    float crackA = pow(abs(sin((ang + warp) * 5.0)), 14.0);
    float crackB = pow(abs(sin((ang - warp * 1.3 + 0.4) * 7.0)), 18.0) * 0.78;
    float ringCrack = exp(-pow((r - 0.42) * 14.0, 2.0)) * (0.55 + 0.45 * sin(ang * 9.0));
    float corePool = exp(-r * r * 6.5) * 0.72;
    float pulse = 0.78 + 0.22 * sin(uTime * 11.0 - r * 8.0);
    float heat = clamp((crackA + crackB + ringCrack + corePool) * outerMask * pulse, 0.0, 1.0);
    float alpha = clamp(heat * uOpacity, 0.0, 0.88);
    if (alpha < 0.015) discard;
    vec3 col = mix(vec3(0.92, 0.16, 0.04), vec3(1.0, 0.58, 0.12), clamp(heat * 0.85, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.92, 0.65), pow(heat, 3.2) * 0.52);
    gl_FragColor = vec4(col * 1.12, alpha);
  }
`;

const VORTEX_HALO_FRAG = /* glsl */ `
  uniform vec3 uColorInner;
  uniform vec3 uColorOuter;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.16) discard;
    float ang = atan(p.y, p.x);
    float ringBand = smoothstep(0.18, 0.46, r) * (1.0 - smoothstep(0.68, 1.0, r));
    float spiralA = 0.5 + 0.5 * sin(ang * 6.0 + r * 12.0 - uTime * 7.5);
    float spiralB = 0.5 + 0.5 * sin(ang * 10.0 - r * 16.0 + uTime * 5.0);
    float runeRim = exp(-pow((r - 0.74) * 22.0, 2.0)) * (0.65 + 0.35 * sin(ang * 16.0 + uTime * 4.0));
    float energy = ringBand * (0.42 + 0.58 * (spiralA * 0.6 + spiralB * 0.4)) + runeRim * 0.85;
    float alpha = clamp(energy * uOpacity, 0.0, 0.84);
    if (alpha < 0.015) discard;
    vec3 col = mix(uColorOuter, uColorInner, smoothstep(0.25, 0.85, spiralA + runeRim * 0.5));
    gl_FragColor = vec4(col * 1.08, alpha);
  }
`;

const MIASMA_PLUME_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float head = smoothstep(uProgress * 1.35 + 0.1, uProgress * 1.35 - 0.35, vUv.x);
    float edgeX = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float edgeY = pow(sin(vUv.y * 3.14159265), 1.55);
    float swirlA = 0.5 + 0.5 * sin(vUv.x * 16.0 - uTime * 9.0 + sin(vUv.y * 9.0) * 1.6);
    float swirlB = 0.5 + 0.5 * cos(vUv.x * 11.0 + vUv.y * 14.0 - uTime * 6.5);
    float wisp = 0.35 + 0.65 * (swirlA * 0.65 + swirlB * 0.35);
    float alpha = clamp(head * edgeX * edgeY * wisp * uOpacity, 0.0, 0.64);
    if (alpha < 0.012) discard;
    vec3 col = mix(uColorB, uColorA, smoothstep(0.2, 0.85, swirlA));
    gl_FragColor = vec4(col * 1.04, alpha);
  }
`;

const CASCADE_SHOCK_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  varying vec2 vUv;
  void main() {
    vec2 d = (vUv - 0.5) * 2.0;
    float r = length(d);
    if (r > 1.0) discard;
    float front = clamp(uProgress * 0.96, 0.02, 0.98);
    float ringA = exp(-pow((r - front) * 16.0, 2.0));
    float ringB = exp(-pow((r - front * 0.66) * 20.0, 2.0)) * 0.45;
    float ang = atan(d.y, d.x);
    float rays = 0.74 + 0.26 * sin(ang * 14.0 - uProgress * 7.0);
    float env = smoothstep(0.0, 0.08, uProgress) * (1.0 - smoothstep(0.55, 1.0, uProgress));
    float alpha = clamp((ringA + ringB) * rays * env, 0.0, 0.9);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColor, vec3(1.0, 0.96, 0.88), ringA * 0.35);
    gl_FragColor = vec4(col * 1.12, alpha * 0.62);
  }
`;

const SENDING_LOTUS_RUNE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;

  float band(float r, float c, float w) {
    return smoothstep(w, 0.0, abs(r - c));
  }

  void main() {
    vec2 d = (vUv - 0.5) * 2.0;
    float r = length(d);
    if (r > 1.0) discard;
    float ang = atan(d.y, d.x);
    float expand = clamp(0.28 + uProgress * 0.70, 0.0, 0.98);
    float a1 = ang + uTime * 0.75;
    float a2 = ang - uTime * 1.15;

    float outerRing = band(r, expand, 0.036);
    float midRing = band(r, expand * 0.72, 0.024) * 0.82;
    float innerRing = band(r, expand * 0.44, 0.020) * 0.68;
    float petals = smoothstep(0.36, 0.86, sin(a1 * 8.0)) * smoothstep(0.11, 0.0, abs(r - expand * 0.74)) * 0.85;
    float runes = smoothstep(0.42, 0.84, sin(a2 * 16.0)) * smoothstep(0.06, 0.0, abs(r - expand * 0.90)) * 0.75;
    float coreWash = exp(-r * r * 5.2) * (1.0 - smoothstep(0.45, 1.0, uProgress)) * 0.28;

    float energy = outerRing + midRing + innerRing + petals + runes + coreWash;
    float alpha = clamp(energy * uOpacity, 0.0, 0.78);
    if (alpha < 0.01) discard;

    vec3 turquoise = vec3(0.30, 0.90, 0.96);
    vec3 gold = vec3(1.0, 0.84, 0.46);
    vec3 col = mix(turquoise, gold, clamp(petals * 0.62 + innerRing * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.08, alpha);
  }
`;

const SENDING_DISSOLVE_RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float head = clamp(uProgress * 1.38, 0.0, 1.30);
    float tail = max(0.0, uProgress * 1.38 - 0.72);
    float span = smoothstep(tail - 0.06, tail + 0.16, vUv.x) * (1.0 - smoothstep(head - 0.10, head + 0.06, vUv.x));
    float ends = smoothstep(0.0, 0.05, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
    float facing = pow(clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0), 1.15);
    float shimmer = 0.70 + 0.30 * sin(vUv.x * 28.0 - uTime * 9.0 + vUv.y * 6.2831);
    float alpha = clamp(span * ends * (0.42 + 0.58 * facing) * shimmer * uOpacity, 0.0, 0.82);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColorA, uColorB, smoothstep(0.12, 0.88, vUv.x + 0.15 * sin(uTime * 3.2 + vUv.x * 6.0)));
    col = mix(col, vec3(0.98, 0.96, 0.86), pow(facing, 3.2) * 0.24);
    gl_FragColor = vec4(col * 1.06, alpha);
  }
`;

const SENDING_DISSOLVE_EMBER_VERT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uScale;
  attribute vec3 aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float delay = aSeed.y * 0.28;
    float t = clamp((uProgress - delay) / max(0.01, 1.0 - delay), 0.0, 1.0);
    float ease = 1.0 - pow(1.0 - t, 2.1);
    float dir = aSeed.x > 0.5 ? 1.0 : -1.0;
    float ang = aSeed.z * 6.2831853 + dir * (ease * 5.8 + uTime * 0.75);
    float rad = (0.35 + aSeed.x * 1.45) * uScale * (0.75 + ease * 1.18) + sin(t * 8.0 + aSeed.z * 6.0) * 0.12;
    float y = (0.12 + ease * (4.2 + aSeed.x * 4.4)) * uScale;
    vec3 p = vec3(cos(ang) * rad, y, sin(ang) * rad);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(1.5, -mv.z);
    float env = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.62, 1.0, t));
    gl_PointSize = clamp((15.0 + aSeed.x * 18.0) * (0.65 + 0.55 * env) * (10.0 / dist), 2.4, 24.0);
    float tw = 0.72 + 0.28 * sin(uTime * 8.2 + aSeed.z * 31.4);
    vAlpha = env * tw * 0.88;
    vColor = aColor;
  }
`;

const SENDING_DISSOLVE_EMBER_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 8.2);
    float halo = pow(max(0.0, 1.0 - d), 2.4) * 0.48;
    float crossH = exp(-abs(uv.y) * 22.0) * exp(-abs(uv.x) * 4.5);
    float crossV = exp(-abs(uv.x) * 22.0) * exp(-abs(uv.y) * 4.5);
    float star = (crossH + crossV) * 0.30 * (1.0 - d);
    float lum = core + halo + star;
    vec3 col = mix(vColor, vec3(0.98, 0.97, 0.90), clamp(core * 0.45, 0.0, 0.55));
    gl_FragColor = vec4(col * 1.08, clamp(lum * vAlpha, 0.0, 0.90));
  }
`;

const UP = new Vector3(0, 1, 0);

interface ActiveUltimate {
  readonly group: Group;
  age: number;
  readonly duration: number;
  readonly update: (progress: number, dt: number, age: number) => void;
  readonly dispose: () => void;
}

/** Helper to orient a unit-Y cylinder (`y in [0, 1]`) so it spans cleanly from `a` to `b`. */
function orientCylinderBetween(
  mesh: Mesh,
  a: Vector3,
  b: Vector3,
  radius: number,
  tmpDir: Vector3,
  tmpQuat: Quaternion,
): number {
  tmpDir.subVectors(b, a);
  const len = Math.max(0.05, tmpDir.length());
  tmpDir.divideScalar(len);
  mesh.position.copy(a).addScaledVector(tmpDir, len * 0.5);
  tmpQuat.setFromUnitVectors(UP, tmpDir);
  mesh.quaternion.copy(tmpQuat);
  mesh.scale.set(radius, len, radius);
  return len;
}

export class SpiraUltimateFx {
  readonly group = new Group();
  private readonly active: ActiveUltimate[] = [];
  private readonly tmpDir = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpA = new Vector3();
  private readonly tmpB = new Vector3();

  // Shared unit geometries reused across all ultimates (zero GPU buffer churn!)
  private readonly beamCylGeo = new CylinderGeometry(1, 1, 1, 20, 1, true);
  private readonly coneGeo = new ConeGeometry(0.42, 3.6, 5, 1, false);
  private readonly spireGeo = new ConeGeometry(0.32, 4.4, 6, 1, false);
  private readonly lanceGeo = new ConeGeometry(0.14, 2.35, 6, 1, false);
  private readonly orbGeo = new SphereGeometry(0.65, 22, 16);
  private readonly meteorGeo = new IcosahedronGeometry(0.9, 1);
  private readonly shardGeo = new OctahedronGeometry(0.18, 0);
  private readonly torusGeo = new TorusGeometry(1.0, 0.045, 8, 40);
  private readonly ringGeo = new RingGeometry(0.65, 0.92, 40);
  private readonly planeGeo = new PlaneGeometry(1, 1);

  constructor() {
    this.group.name = 'spira3d-ultimate-fx';
  }

  get activeCount(): number {
    return this.active.length;
  }

  /**
   * Launch a handcrafted signature 3D ultimate set-piece from `from` (caster feet) toward
   * `to` (target feet) and return its choreography metadata for camera/audio/scar sync.
   */
  spawn(
    kind: UltimateKind,
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    scale = 1.0,
  ): UltimateMeta {
    const start = new Vector3(from[0], from[1], from[2]);
    const target = new Vector3(to[0], to[1], to[2]);
    // Ensure distinct beam axis when caster and target coincide (e.g. self-centered phase bursts)
    if (start.distanceToSquared(target) < 0.04) {
      start.set(target.x - 4.2, target.y, target.z + 0.6);
    }

    switch (kind) {
      case 'mega-flare':
        this.spawnMegaFlare(start, target, scale);
        break;
      case 'diamond-dust':
        this.spawnDiamondDust(target, scale);
        break;
      case 'hellfire':
        this.spawnHellfire(target, scale);
        break;
      case 'energy-ray':
        this.spawnEnergyRay(start, target, scale);
        break;
      case 'thors-hammer':
        this.spawnThorsHammer(target, scale);
        break;
      case 'oblivion':
        this.spawnOblivion(target, scale);
        break;
      case 'total-annihilation':
        this.spawnTotalAnnihilation(start, target, scale);
        break;
      case 'mega-death':
        this.spawnMegaDeath(start, target, scale);
        break;
      case 'yunalesca-phase':
        this.spawnYunalescaPhase(new Vector3(from[0], from[1], from[2]), scale);
        break;
      case 'bfa-ultimate':
        this.spawnBfaUltimate(start, target, scale);
        break;
      case 'bfa-phase':
        this.spawnBfaPhase(new Vector3(from[0], from[1], from[2]), scale);
        break;
      case 'poison-breath':
        this.spawnPoisonBreath(start, target, scale);
        break;
    }

    return ULTIMATE_META[kind];
  }

  /**
   * Dramatic 2.2s Boss Defeat Sending Dissolve Finale:
   *  - Upward helical column of glowing golden-cyan spirit embers rising from the defeated boss
   *  - Twin intertwined helical Sending light ribbons ascending gracefully into the sky
   *  - Expanding turquoise-gold lotus rune ring blooming across the arena floor
   *  - Tasteful HDR luminance (zero white blowout) with complete GPU disposal on completion
   */
  playSendingDissolve(origin: Vector3, scale = 1.0): void {
    const s = Math.max(0.55, Math.min(2.4, Number.isFinite(scale) ? scale : 1.0));
    const g = new Group();
    g.name = 'ultimate-sending-dissolve';
    g.position.copy(origin);

    // 1. Expanding turquoise-gold lotus rune ring on the arena floor
    const lotusMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: SENDING_LOTUS_RUNE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const lotusRing = new Mesh(this.planeGeo, lotusMat);
    lotusRing.name = 'sending-dissolve-lotus-ring';
    lotusRing.rotation.x = -Math.PI / 2;
    lotusRing.position.set(0, 0.048, 0);
    lotusRing.scale.setScalar(7.6 * s);
    lotusRing.renderOrder = 6;
    g.add(lotusRing);

    // 2. Twin helical Sending light ribbons weaving upward from the boss into the sky
    const buildHelixGeo = (phase: number): TubeGeometry => {
      const pts: Vector3[] = [];
      const steps = 44;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = phase + t * Math.PI * 2 * 2.4;
        const rad = (0.95 + t * 1.25 + Math.sin(t * Math.PI) * 0.32) * s;
        pts.push(new Vector3(Math.cos(ang) * rad, (0.12 + t * 7.2) * s, Math.sin(ang) * rad));
      }
      return new TubeGeometry(new CatmullRomCurve3(pts), 60, 0.068 * s, 6, false);
    };
    const ribbonGeoA = buildHelixGeo(0);
    const ribbonGeoB = buildHelixGeo(Math.PI);
    const ribbonMatA = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: SENDING_DISSOLVE_RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0x4beaff) },
        uColorB: { value: new Color(0xffda76) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const ribbonMatB = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: SENDING_DISSOLVE_RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0xffd268) },
        uColorB: { value: new Color(0x62f2ff) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const ribbonPivot = new Group();
    ribbonPivot.name = 'sending-dissolve-ribbons';
    const ribbonA = new Mesh(ribbonGeoA, ribbonMatA);
    const ribbonB = new Mesh(ribbonGeoB, ribbonMatB);
    ribbonA.renderOrder = 14;
    ribbonB.renderOrder = 14;
    ribbonPivot.add(ribbonA, ribbonB);
    g.add(ribbonPivot);

    // 3. Upward spiral column of ~140 glowing golden-cyan spirit embers
    const emberCount = 144;
    const posArr = new Float32Array(emberCount * 3);
    const seedArr = new Float32Array(emberCount * 3);
    const colArr = new Float32Array(emberCount * 3);
    const cCyan = new Color(0x5ceeff);
    const cGold = new Color(0xffd874);
    const cIvory = new Color(0xfff5dc);
    const tmpCol = new Color();
    let prng = 0x53454e44;
    const rnd = (): number => {
      prng = (prng * 1664525 + 1013904223) >>> 0;
      return prng / 4294967296;
    };
    for (let i = 0; i < emberCount; i++) {
      seedArr[i * 3] = rnd();
      seedArr[i * 3 + 1] = i / emberCount;
      seedArr[i * 3 + 2] = rnd();
      const pick = rnd();
      if (pick < 0.48) tmpCol.copy(cCyan).lerp(cGold, rnd() * 0.26);
      else if (pick < 0.86) tmpCol.copy(cGold).lerp(cCyan, rnd() * 0.22);
      else tmpCol.copy(cIvory);
      colArr[i * 3] = tmpCol.r;
      colArr[i * 3 + 1] = tmpCol.g;
      colArr[i * 3 + 2] = tmpCol.b;
    }
    const emberGeo = new BufferGeometry();
    emberGeo.setAttribute('position', new Float32BufferAttribute(posArr, 3));
    emberGeo.setAttribute('aSeed', new Float32BufferAttribute(seedArr, 3));
    emberGeo.setAttribute('aColor', new Float32BufferAttribute(colArr, 3));
    const emberMat = new ShaderMaterial({
      vertexShader: SENDING_DISSOLVE_EMBER_VERT,
      fragmentShader: SENDING_DISSOLVE_EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uScale: { value: s },
      },
    });
    const embers = new Points(emberGeo, emberMat);
    embers.name = 'sending-dissolve-embers';
    embers.frustumCulled = false;
    embers.renderOrder = 16;
    g.add(embers);

    // 4. Tasteful ascending turquoise-gold luminescence (capped to prevent HDR whiteout)
    const sendingLight = new PointLight(0x74eeff, 0, 15 * s, 1.5);
    sendingLight.position.set(0, 1.2 * s, 0);
    g.add(sendingLight);

    const duration = 2.2;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const fadeIn = Math.min(1, p / 0.14);
        const fadeOut = 1 - Math.max(0, (p - 0.70) / 0.30);
        const env = fadeIn * fadeOut;

        lotusMat.uniforms['uTime']!.value = age;
        lotusMat.uniforms['uProgress']!.value = p;
        lotusMat.uniforms['uOpacity']!.value = env * 0.86;

        ribbonPivot.rotation.y = p * 3.1;
        ribbonMatA.uniforms['uTime']!.value = age;
        ribbonMatA.uniforms['uProgress']!.value = p;
        ribbonMatA.uniforms['uOpacity']!.value = env * 0.82;
        ribbonMatB.uniforms['uTime']!.value = age;
        ribbonMatB.uniforms['uProgress']!.value = p;
        ribbonMatB.uniforms['uOpacity']!.value = env * 0.78;

        emberMat.uniforms['uProgress']!.value = p;
        emberMat.uniforms['uTime']!.value = age;

        sendingLight.position.y = (1.1 + p * 3.8) * s;
        sendingLight.intensity = 4.4 * env;
      },
      dispose: () => {
        lotusMat.dispose();
        ribbonGeoA.dispose();
        ribbonGeoB.dispose();
        ribbonMatA.dispose();
        ribbonMatB.dispose();
        emberGeo.dispose();
        emberMat.dispose();
        sendingLight.dispose();
      },
    });
  }

  private push(u: ActiveUltimate): void {
    this.group.add(u.group);
    this.active.push(u);
  }

  private makeBeamMat(coreHex: number, outerHex: number): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: PLASMA_BEAM_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorCore: { value: new Color(coreHex) },
        uColorOuter: { value: new Color(outerHex) },
        uTime: { value: 0 },
        uGrow: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
  }

  private makeShockPlane(pos: Vector3, colorHex: number, maxRadius: number): { mesh: Mesh; mat: ShaderMaterial } {
    const mat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: CASCADE_SHOCK_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColor: { value: new Color(colorHex) },
        uProgress: { value: 0 },
      },
    });
    const mesh = new Mesh(this.planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, pos.y + 0.048, pos.z);
    mesh.scale.setScalar(maxRadius * 2);
    mesh.visible = false;
    return { mesh, mat };
  }

  // -------------------------------------------------------------------------
  // 1. BAHAMUT — MEGA FLARE
  // -------------------------------------------------------------------------
  private spawnMegaFlare(from: Vector3, to: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-mega-flare';
    // Charge point sits high above Bahamut's crest so Bahamut's silhouette & head remain crystal-clear!
    const chargeOrigin = new Vector3(from.x, from.y + 3.05 * scale, from.z);
    const impactCenter = new Vector3(to.x, to.y + 1.35 * scale, to.z);

    // Rising spinning golden-crimson solar-plasma charge orb (compact sculpted sun, zero whiteout veil)
    const orbMat = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: SOLAR_ORB_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uColorA: { value: new Color(0xffcc4d) },
        uColorB: { value: new Color(0xc81e18) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const orb = new Mesh(this.orbGeo, orbMat);
    orb.position.copy(chargeOrigin);
    g.add(orb);

    // 3 counter-spinning charge rings framing the solar orb
    const ringMatA = new MeshBasicMaterial({ color: 0xffc854, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const ringMatB = new MeshBasicMaterial({ color: 0xe0341c, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const chargeRings: Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new Mesh(this.torusGeo, i === 1 ? ringMatB : ringMatA);
      m.position.copy(chargeOrigin);
      m.rotation.set(0.4 + i * 0.7, i * 0.9, i * 0.55);
      g.add(m);
      chargeRings.push(m);
    }

    // 24 inward-spiraling crimson-gold plasma shards during charge -> radial burst on impact
    const shardGoldMat = new MeshBasicMaterial({ color: 0xffd262, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const shardRedMat = new MeshBasicMaterial({ color: 0xe83b1e, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const shards: Array<{ mesh: Mesh; ang: number; elev: number; dist: number; vel: Vector3 }> = [];
    for (let i = 0; i < 24; i++) {
      const m = new Mesh(this.shardGeo, i % 2 === 0 ? shardGoldMat : shardRedMat);
      const ang = (i / 24) * Math.PI * 2;
      const elev = ((i % 5) - 2) * 0.42;
      shards.push({
        mesh: m,
        ang,
        elev,
        dist: (2.0 + (i % 4) * 0.55) * scale,
        vel: new Vector3(Math.cos(ang) * (4.0 + (i % 3) * 1.3), 1.5 + (i % 4) * 1.0, Math.sin(ang) * (4.0 + (i % 3) * 1.3)),
      });
      g.add(m);
    }

    // Sculpted 3-layer volumetric energy beam: slim golden-white spine, rich crimson-orange plasma sheath,
    // and translucent ruby outer corona so UnrealBloomPass glows cleanly without whiteout!
    const coreBeamMat = this.makeBeamMat(0xfff0b8, 0xffa832);
    const midBeamMat = this.makeBeamMat(0xff7a1f, 0xc41818);
    const outerBeamMat = this.makeBeamMat(0xd9301c, 0x7a0c18);
    const coreBeam = new Mesh(this.beamCylGeo, coreBeamMat);
    const midBeam = new Mesh(this.beamCylGeo, midBeamMat);
    const outerBeam = new Mesh(this.beamCylGeo, outerBeamMat);
    coreBeam.visible = midBeam.visible = outerBeam.visible = false;
    g.add(coreBeam, midBeam, outerBeam);

    // 5 luminous pulse rings racing down the Mega Flare beam axis
    const beamRingMat = new MeshBasicMaterial({ color: 0xffcf64, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const beamRings: Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const m = new Mesh(this.torusGeo, beamRingMat);
      m.visible = false;
      g.add(m);
      beamRings.push(m);
    }

    // 3 cascading concentric floor shockwaves at the target
    const shock1 = this.makeShockPlane(to, 0xffcf64, 4.4 * scale);
    const shock2 = this.makeShockPlane(to, 0xe8421e, 5.8 * scale);
    const shock3 = this.makeShockPlane(to, 0xffe490, 7.0 * scale);
    g.add(shock1.mesh, shock2.mesh, shock3.mesh);

    const chargeLight = new PointLight(0xff8a28, 0, 14 * scale);
    chargeLight.position.copy(chargeOrigin);
    const impactLight = new PointLight(0xffa83c, 0, 18 * scale);
    impactLight.position.copy(impactCenter);
    g.add(chargeLight, impactLight);

    const duration = ULTIMATE_META['mega-flare'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const liftY = chargeOrigin.y + Math.min(1, p / 0.42) * 0.45 * scale;
        this.tmpA.set(chargeOrigin.x, liftY, chargeOrigin.z);

        // Beat 1 (0..0.44): Rising solar plasma orb + inward charge rings
        const chargePhase = Math.min(1, p / 0.42);
        const orbFade = p < 0.72 ? Math.sin(Math.min(1, p / 0.42) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.72) / 0.28);
        const orbScale = (0.28 + chargePhase * 0.56 + Math.sin(age * 28) * 0.04) * scale;
        orb.position.copy(this.tmpA);
        orb.scale.setScalar(orbScale);
        orb.rotation.y = age * 4.5;
        orb.rotation.z = age * 2.8;
        orbMat.uniforms['uTime']!.value = age;
        orbMat.uniforms['uOpacity']!.value = orbFade * 0.76;

        ringMatA.opacity = orbFade * 0.54;
        ringMatB.opacity = orbFade * 0.48;
        for (let i = 0; i < chargeRings.length; i++) {
          const r = chargeRings[i]!;
          r.position.copy(this.tmpA);
          r.rotation.x += 0.06 * (i % 2 === 0 ? 1 : -1);
          r.rotation.y += 0.09 * (i + 1) * 0.55;
          r.scale.setScalar((0.52 + (1 - chargePhase * 0.35) * (0.42 + i * 0.24)) * scale);
        }
        chargeLight.position.copy(this.tmpA);
        chargeLight.intensity = orbFade * 4.5;

        // Beat 2 (0.34..0.88): Sculpted 3-layer volumetric energy beam
        if (p >= 0.34 && p <= 0.92) {
          const bp = (p - 0.34) / 0.58;
          const grow = Math.min(1, bp / 0.16);
          const beamEnv = Math.sin(Math.min(1, bp / 0.14) * Math.PI * 0.5) * (1 - Math.max(0, (bp - 0.65) / 0.35));
          const pulse = 1 + Math.sin(age * 36) * 0.08;
          coreBeam.visible = midBeam.visible = outerBeam.visible = true;
          orientCylinderBetween(coreBeam, this.tmpA, impactCenter, 0.16 * pulse * scale, this.tmpDir, this.tmpQuat);
          orientCylinderBetween(midBeam, this.tmpA, impactCenter, 0.42 * pulse * scale, this.tmpDir, this.tmpQuat);
          orientCylinderBetween(outerBeam, this.tmpA, impactCenter, 0.78 * pulse * scale, this.tmpDir, this.tmpQuat);

          for (const mat of [coreBeamMat, midBeamMat, outerBeamMat]) {
            mat.uniforms['uTime']!.value = age;
            mat.uniforms['uGrow']!.value = grow;
          }
          coreBeamMat.uniforms['uOpacity']!.value = beamEnv * 0.84;
          midBeamMat.uniforms['uOpacity']!.value = beamEnv * 0.54;
          outerBeamMat.uniforms['uOpacity']!.value = beamEnv * 0.28;

          // Pulse rings racing along the beam axis
          beamRingMat.opacity = beamEnv * 0.52;
          for (let i = 0; i < beamRings.length; i++) {
            const br = beamRings[i]!;
            br.visible = true;
            const u = (bp * 2.4 + i / beamRings.length) % 1;
            br.position.lerpVectors(this.tmpA, impactCenter, u * grow);
            br.quaternion.copy(this.tmpQuat);
            br.rotateX(Math.PI / 2);
            br.scale.setScalar((0.46 + u * 0.64) * scale);
          }
        } else {
          coreBeam.visible = midBeam.visible = outerBeam.visible = false;
          for (const br of beamRings) br.visible = false;
        }

        // Shards: spiral inward during charge, then burst outward from impact target
        if (p < 0.42) {
          shardGoldMat.opacity = chargePhase * 0.72;
          shardRedMat.opacity = chargePhase * 0.68;
          for (const s of shards) {
            const r = s.dist * (1 - chargePhase * 0.82);
            const a = s.ang + age * 4.8;
            s.mesh.position.set(this.tmpA.x + Math.cos(a) * r, this.tmpA.y + s.elev * (1 - chargePhase * 0.7), this.tmpA.z + Math.sin(a) * r);
            s.mesh.scale.set(0.15 * scale, 0.44 * scale, 0.15 * scale);
            s.mesh.rotation.y = -a;
          }
        } else {
          const ep = (p - 0.42) / 0.58;
          const fade = Math.max(0, 1 - ep * 1.15);
          shardGoldMat.opacity = fade * 0.76;
          shardRedMat.opacity = fade * 0.72;
          for (const s of shards) {
            const t = ep * 1.15;
            s.mesh.position.set(
              impactCenter.x + s.vel.x * t * scale,
              Math.max(to.y + 0.08, impactCenter.y + s.vel.y * t * scale - 2.6 * t * t),
              impactCenter.z + s.vel.z * t * scale,
            );
            s.mesh.rotation.x = age * 9;
            s.mesh.scale.setScalar((0.36 * (1 - ep * 0.5)) * scale);
          }
        }

        // Beat 3: Cascading concentric floor shockwaves
        const shocks = [
          { s: shock1, start: 0.40, dur: 0.42 },
          { s: shock2, start: 0.52, dur: 0.42 },
          { s: shock3, start: 0.64, dur: 0.36 },
        ];
        for (const item of shocks) {
          if (p >= item.start && p <= item.start + item.dur) {
            item.s.mesh.visible = true;
            item.s.mat.uniforms['uProgress']!.value = (p - item.start) / item.dur;
          } else {
            item.s.mesh.visible = false;
          }
        }

        impactLight.intensity = p >= 0.40 ? 6.8 * Math.sin(((p - 0.40) / 0.60) * Math.PI) : 0;
      },
      dispose: () => {
        orbMat.dispose();
        ringMatA.dispose();
        ringMatB.dispose();
        shardGoldMat.dispose();
        shardRedMat.dispose();
        coreBeamMat.dispose();
        midBeamMat.dispose();
        outerBeamMat.dispose();
        beamRingMat.dispose();
        shock1.mat.dispose();
        shock2.mat.dispose();
        shock3.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 2. SHIVA — DIAMOND DUST
  // -------------------------------------------------------------------------
  private spawnDiamondDust(target: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-diamond-dust';
    const center = new Vector3(target.x, target.y + 1.45 * scale, target.z);

    // 12 towering translucent sapphire ice-spire prisms forming a cathedral cage
    const spireMat = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: ICE_PRISM_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorDeep: { value: new Color(0x1f8fff) },
        uColorBright: { value: new Color(0xc8f6ff) },
        uFlash: { value: 0 },
        uOpacity: { value: 0 },
      },
    });

    const spires: Array<{
      mesh: Mesh;
      ang: number;
      rad: number;
      heightScale: number;
      tiltIn: number;
      burstDir: Vector3;
    }> = [];
    for (let i = 0; i < 12; i++) {
      const m = new Mesh(this.coneGeo, spireMat);
      const ang = (i / 12) * Math.PI * 2;
      const rad = (i % 2 === 0 ? 1.65 : 2.15) * scale;
      const heightScale = (0.95 + (i % 3) * 0.28) * scale;
      spires.push({
        mesh: m,
        ang,
        rad,
        heightScale,
        tiltIn: i % 2 === 0 ? 0.22 : -0.14,
        burstDir: new Vector3(Math.cos(ang), 0.55 + (i % 3) * 0.22, Math.sin(ang)).normalize(),
      });
      g.add(m);
    }

    // Elevated hovering crystalline diamond snap sigil above the prism cage
    const diamondMat = new MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const diamond = new Mesh(this.shardGeo, diamondMat);
    diamond.position.set(target.x, target.y + 4.35 * scale, target.z);
    g.add(diamond);

    // 36 exploding crystal ice shards on the snap climax
    const shardMatA = new MeshBasicMaterial({ color: 0xaef4ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const shardMatB = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const shards: Array<{ mesh: Mesh; startPos: Vector3; vel: Vector3; spin: number }> = [];
    for (let i = 0; i < 36; i++) {
      const m = new Mesh(this.shardGeo, i % 3 === 0 ? shardMatB : shardMatA);
      const ang = (i / 36) * Math.PI * 2 + (i % 3) * 0.14;
      const r = (0.7 + (i % 5) * 0.32) * scale;
      const y = target.y + (0.4 + (i % 6) * 0.52) * scale;
      const spd = (3.4 + (i % 4) * 1.4) * scale;
      shards.push({
        mesh: m,
        startPos: new Vector3(target.x + Math.cos(ang) * r, y, target.z + Math.sin(ang) * r),
        vel: new Vector3(Math.cos(ang) * spd, 1.4 + (i % 5) * 0.9, Math.sin(ang) * spd),
        spin: 6 + (i % 4) * 3,
      });
      m.visible = false;
      g.add(m);
    }

    const frostWaveA = this.makeShockPlane(target, 0x7beeff, 5.2 * scale);
    const frostWaveB = this.makeShockPlane(target, 0xe8fbff, 7.0 * scale);
    g.add(frostWaveA.mesh, frostWaveB.mesh);

    const light = new PointLight(0x88ebff, 0, 20 * scale);
    light.position.copy(center);
    g.add(light);

    const duration = ULTIMATE_META['diamond-dust'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        // Beat 1 (0..0.42): Ice spires erupt swiftly around target
        const rise = Math.min(1, p / 0.36);
        const riseEase = 1 - Math.pow(1 - rise, 3);
        // Beat 2 (0.44..0.60): Brilliant diamond flash pulse
        const flashPulse = p >= 0.42 && p <= 0.64 ? Math.sin(((p - 0.42) / 0.22) * Math.PI) : 0;
        // Beat 3 (0.56..1.0): Shatter outward!
        const shatter = Math.max(0, (p - 0.56) / 0.44);

        spireMat.uniforms['uFlash']!.value = flashPulse * 0.72;
        spireMat.uniforms['uOpacity']!.value = shatter > 0 ? Math.max(0, 0.74 * (1 - shatter * 1.35)) : riseEase * 0.72;

        for (const sp of spires) {
          const sx = target.x + Math.cos(sp.ang) * sp.rad;
          const sz = target.z + Math.sin(sp.ang) * sp.rad;
          const baseY = target.y + (sp.heightScale * 1.75) * riseEase - (1 - riseEase) * 1.2;
          if (shatter <= 0) {
            sp.mesh.position.set(sx, baseY, sz);
            sp.mesh.scale.set(0.82 * scale, sp.heightScale * riseEase, 0.82 * scale);
            sp.mesh.rotation.set(Math.sin(sp.ang) * sp.tiltIn, -sp.ang, -Math.cos(sp.ang) * sp.tiltIn);
          } else {
            const dist = shatter * 5.2 * scale;
            sp.mesh.position.set(
              sx + sp.burstDir.x * dist,
              baseY + sp.burstDir.y * dist - shatter * shatter * 2.2,
              sz + sp.burstDir.z * dist,
            );
            sp.mesh.scale.setScalar(Math.max(0.05, (1 - shatter * 0.75) * scale));
            sp.mesh.rotation.x += 0.14;
            sp.mesh.rotation.z += 0.11;
          }
        }

        // Hovering diamond snap crystal
        diamond.visible = p < 0.66;
        diamond.rotation.y = age * 5.5;
        diamond.scale.setScalar((0.68 + flashPulse * 1.35) * scale);
        diamondMat.opacity = p < 0.42 ? riseEase * 0.68 : flashPulse * 0.8;

        // Shattering ice shards burst on Beat 3
        if (shatter > 0) {
          const sf = Math.max(0, 1 - shatter * 1.1);
          shardMatA.opacity = sf * 0.76;
          shardMatB.opacity = sf * 0.8;
          for (const sh of shards) {
            sh.mesh.visible = true;
            const t = shatter * 1.25;
            sh.mesh.position.set(
              sh.startPos.x + sh.vel.x * t,
              Math.max(target.y + 0.06, sh.startPos.y + sh.vel.y * t - 3.6 * t * t),
              sh.startPos.z + sh.vel.z * t,
            );
            sh.mesh.scale.set(0.22 * scale, 0.66 * scale, 0.22 * scale);
            sh.mesh.rotation.set(age * sh.spin, age * sh.spin * 0.7, 0);
          }
        }

        if (p <= 0.45) {
          frostWaveA.mesh.visible = true;
          frostWaveA.mat.uniforms['uProgress']!.value = p / 0.45;
        } else {
          frostWaveA.mesh.visible = false;
        }
        if (p >= 0.56) {
          frostWaveB.mesh.visible = true;
          frostWaveB.mat.uniforms['uProgress']!.value = (p - 0.56) / 0.44;
        } else {
          frostWaveB.mesh.visible = false;
        }

        light.intensity = (riseEase * 3.6 + flashPulse * 3.6) * (1 - shatter * 0.9);
      },
      dispose: () => {
        spireMat.dispose();
        diamondMat.dispose();
        shardMatA.dispose();
        shardMatB.dispose();
        frostWaveA.mat.dispose();
        frostWaveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 3. IFRIT — HELLFIRE
  // -------------------------------------------------------------------------
  private spawnHellfire(target: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-hellfire';

    // Glowing molten floor fissures cracking open beneath the target
    const fissureMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: LAVA_FISSURE_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const fissure = new Mesh(this.planeGeo, fissureMat);
    fissure.rotation.x = -Math.PI / 2;
    fissure.position.set(target.x, target.y + 0.032, target.z);
    fissure.scale.setScalar(6.4 * scale);
    g.add(fissure);

    // Rising volcanic fire plume (28 spiraling magma embers)
    const emberMatA = new MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const emberMatB = new MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const embers: Array<{ mesh: Mesh; ang: number; rad: number; phase: number; speed: number }> = [];
    for (let i = 0; i < 28; i++) {
      const m = new Mesh(this.shardGeo, i % 3 === 0 ? emberMatB : emberMatA);
      embers.push({
        mesh: m,
        ang: (i / 28) * Math.PI * 4,
        rad: (0.65 + (i % 5) * 0.42) * scale,
        phase: (i / 28) * 0.7,
        speed: 3.6 + (i % 4) * 0.85,
      });
      g.add(m);
    }

    // Blazing descending volcanic meteor + trailing fire cone
    const meteorStart = new Vector3(target.x - 2.6 * scale, target.y + 11.2 * scale, target.z - 2.2 * scale);
    const meteorImpact = new Vector3(target.x, target.y + 0.9 * scale, target.z);
    const meteorMat = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: SOLAR_ORB_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      uniforms: {
        uColorA: { value: new Color(0xffe070) },
        uColorB: { value: new Color(0xff2c0c) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const meteor = new Mesh(this.meteorGeo, meteorMat);
    meteor.visible = false;
    g.add(meteor);

    const tailMat = this.makeBeamMat(0xffd252, 0xff340e);
    const tail = new Mesh(this.beamCylGeo, tailMat);
    tail.visible = false;
    g.add(tail);

    // Cataclysmic fire geyser pillar + dual magma shockwaves on meteor impact
    const geyserMat = this.makeBeamMat(0xfff099, 0xff3d14);
    const geyser = new Mesh(this.beamCylGeo, geyserMat);
    geyser.visible = false;
    g.add(geyser);

    const waveA = this.makeShockPlane(target, 0xff5a18, 6.2 * scale);
    const waveB = this.makeShockPlane(target, 0xffd058, 7.8 * scale);
    g.add(waveA.mesh, waveB.mesh);

    const light = new PointLight(0xff5a14, 0, 22 * scale);
    light.position.set(target.x, target.y + 2.2 * scale, target.z);
    g.add(light);

    const duration = ULTIMATE_META.hellfire.duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        // Beat 1: Molten floor fissures open and glow throughout
        fissureMat.uniforms['uTime']!.value = age;
        fissureMat.uniforms['uProgress']!.value = p;
        const fissureFade = Math.min(1, p / 0.16) * (1 - Math.max(0, (p - 0.78) / 0.22));
        fissureMat.uniforms['uOpacity']!.value = fissureFade * 0.82;

        // Rising volcanic ember plume -> explodes wider on meteor hit (p = 0.56)
        const postHit = Math.max(0, (p - 0.54) / 0.46);
        const emberEnv = Math.min(1, p / 0.12) * (1 - Math.max(0, (p - 0.82) / 0.18));
        emberMatA.opacity = emberEnv * 0.72;
        emberMatB.opacity = emberEnv * 0.76;
        for (const e of embers) {
          const t = (p * 1.35 + e.phase) % 1;
          const a = e.ang + age * e.speed;
          const r = e.rad * (0.75 + t * 0.55 + postHit * 1.45);
          e.mesh.position.set(
            target.x + Math.cos(a) * r,
            target.y + 0.12 + (t * 4.2 + postHit * 1.6) * scale,
            target.z + Math.sin(a) * r,
          );
          e.mesh.scale.set(0.22 * scale, 0.54 * scale, 0.22 * scale);
          e.mesh.rotation.set(age * 6, a, 0);
        }

        // Beat 2 (0.18..0.56): Blazing descending meteor
        if (p >= 0.18 && p <= 0.57) {
          const mp = (p - 0.18) / 0.39;
          const mEase = mp * mp; // accelerating gravity plunge!
          this.tmpA.lerpVectors(meteorStart, meteorImpact, mEase);
          meteor.visible = true;
          meteor.position.copy(this.tmpA);
          meteor.scale.setScalar((0.62 + mp * 0.32) * scale);
          meteor.rotation.set(age * 4.5, age * 6.2, 0);
          meteorMat.uniforms['uTime']!.value = age;
          meteorMat.uniforms['uOpacity']!.value = 0.82 * Math.min(1, mp * 3.5);

          this.tmpB.lerpVectors(meteorStart, meteorImpact, Math.max(0, mEase - 0.32));
          tail.visible = true;
          orientCylinderBetween(tail, this.tmpA, this.tmpB, 0.52 * scale, this.tmpDir, this.tmpQuat);
          tailMat.uniforms['uTime']!.value = age;
          tailMat.uniforms['uGrow']!.value = 1;
          tailMat.uniforms['uOpacity']!.value = 0.54 * Math.min(1, mp * 3);
        } else {
          meteor.visible = false;
          tail.visible = false;
        }

        // Beat 3 (0.54..1.0): Cataclysmic magma detonation & towering volcanic plume
        if (p >= 0.54) {
          const gp = (p - 0.54) / 0.46;
          const env = Math.sin(Math.min(1, gp / 0.18) * Math.PI * 0.5) * (1 - Math.max(0, (gp - 0.55) / 0.45));
          geyser.visible = true;
          this.tmpA.set(target.x, target.y, target.z);
          this.tmpB.set(target.x, target.y + (4.6 + gp * 2.8) * scale, target.z);
          orientCylinderBetween(geyser, this.tmpA, this.tmpB, (0.85 + gp * 0.45) * scale, this.tmpDir, this.tmpQuat);
          geyserMat.uniforms['uTime']!.value = age;
          geyserMat.uniforms['uGrow']!.value = Math.min(1, gp * 3.2);
          geyserMat.uniforms['uOpacity']!.value = env * 0.52;

          waveA.mesh.visible = true;
          waveA.mat.uniforms['uProgress']!.value = Math.min(1, gp * 1.15);
          if (gp >= 0.16) {
            waveB.mesh.visible = true;
            waveB.mat.uniforms['uProgress']!.value = (gp - 0.16) / 0.84;
          }
          light.intensity = 7.0 * env;
        } else {
          geyser.visible = false;
          waveA.mesh.visible = false;
          waveB.mesh.visible = false;
          light.intensity = 3.8 * fissureFade;
        }
      },
      dispose: () => {
        fissureMat.dispose();
        emberMatA.dispose();
        emberMatB.dispose();
        meteorMat.dispose();
        tailMat.dispose();
        geyserMat.dispose();
        waveA.mat.dispose();
        waveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 4. VALEFOR — ENERGY RAY / ENERGY BLAST
  // -------------------------------------------------------------------------
  private spawnEnergyRay(from: Vector3, to: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-energy-ray';

    // Sweeping twin luminous azure-gold sky beams cutting diagonally across the target
    const beamMatA = this.makeBeamMat(0xfff4b8, 0x3ec8ff);
    const beamMatB = this.makeBeamMat(0xe0fbff, 0xffcf54);
    const beamA = new Mesh(this.beamCylGeo, beamMatA);
    const beamB = new Mesh(this.beamCylGeo, beamMatB);
    beamA.visible = beamB.visible = false;
    g.add(beamA, beamB);

    const haloMat = new MeshBasicMaterial({ color: 0x8beeff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const skyHaloA = new Mesh(this.torusGeo, haloMat);
    const skyHaloB = new Mesh(this.torusGeo, haloMat);
    g.add(skyHaloA, skyHaloB);

    // Shimmering feather/spark motes rising off the swept arc
    const moteMat = new MeshBasicMaterial({ color: 0xffe896, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const motes: Array<{ mesh: Mesh; ang: number; rad: number; phase: number }> = [];
    for (let i = 0; i < 20; i++) {
      const m = new Mesh(this.shardGeo, moteMat);
      motes.push({ mesh: m, ang: (i / 20) * Math.PI * 2, rad: (0.8 + (i % 4) * 0.55) * scale, phase: (i % 5) * 0.18 });
      g.add(m);
    }

    const waveA = this.makeShockPlane(to, 0x62d8ff, 5.2 * scale);
    const waveB = this.makeShockPlane(to, 0xffe48f, 6.2 * scale);
    g.add(waveA.mesh, waveB.mesh);

    const light = new PointLight(0x7be8ff, 0, 18 * scale);
    light.position.set(to.x, to.y + 2.0 * scale, to.z);
    g.add(light);

    const skyAnchorA = new Vector3(from.x * 0.45 + to.x * 0.55 - 2.6 * scale, to.y + 9.4 * scale, to.z - 2.4 * scale);
    const skyAnchorB = new Vector3(from.x * 0.45 + to.x * 0.55 + 2.6 * scale, to.y + 9.4 * scale, to.z + 1.8 * scale);

    const duration = ULTIMATE_META['energy-ray'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const sweep = Math.min(1, Math.max(0, (p - 0.14) / 0.66));
        const env = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.72) / 0.28));

        skyHaloA.position.copy(skyAnchorA);
        skyHaloB.position.copy(skyAnchorB);
        skyHaloA.rotation.set(Math.PI / 2, 0, age * 4.5);
        skyHaloB.rotation.set(Math.PI / 2, 0, -age * 4.5);
        skyHaloA.scale.setScalar((0.8 + env * 0.45) * scale);
        skyHaloB.scale.setScalar((0.8 + env * 0.45) * scale);
        haloMat.opacity = env * 0.58;

        if (p >= 0.14 && p <= 0.90) {
          beamA.visible = beamB.visible = true;
          const grow = Math.min(1, sweep / 0.18);
          const sweepSpan = 3.2 * scale;
          const offset = (sweep - 0.5) * 2 * sweepSpan;
          this.tmpB.set(to.x + offset, to.y + 0.1, to.z - offset * 0.45);
          orientCylinderBetween(beamA, skyAnchorA, this.tmpB, 0.28 * scale, this.tmpDir, this.tmpQuat);

          this.tmpB.set(to.x - offset, to.y + 0.1, to.z + offset * 0.45);
          orientCylinderBetween(beamB, skyAnchorB, this.tmpB, 0.28 * scale, this.tmpDir, this.tmpQuat);

          for (const mat of [beamMatA, beamMatB]) {
            mat.uniforms['uTime']!.value = age;
            mat.uniforms['uGrow']!.value = grow;
            mat.uniforms['uOpacity']!.value = env * 0.68;
          }
        } else {
          beamA.visible = beamB.visible = false;
        }

        moteMat.opacity = env * 0.72;
        for (const m of motes) {
          const t = (p * 1.2 + m.phase) % 1;
          const a = m.ang + age * 2.8;
          m.mesh.position.set(to.x + Math.cos(a) * m.rad * (0.8 + t * 0.5), to.y + 0.2 + t * 3.8 * scale, to.z + Math.sin(a) * m.rad);
          m.mesh.scale.set(0.18 * scale, 0.55 * scale, 0.18 * scale);
          m.mesh.rotation.y = -a;
        }

        if (p >= 0.32 && p <= 0.84) {
          waveA.mesh.visible = true;
          waveA.mat.uniforms['uProgress']!.value = (p - 0.32) / 0.52;
        } else {
          waveA.mesh.visible = false;
        }
        if (p >= 0.48) {
          waveB.mesh.visible = true;
          waveB.mat.uniforms['uProgress']!.value = (p - 0.48) / 0.52;
        } else {
          waveB.mesh.visible = false;
        }

        light.intensity = 6.0 * env;
      },
      dispose: () => {
        beamMatA.dispose();
        beamMatB.dispose();
        haloMat.dispose();
        moteMat.dispose();
        waveA.mat.dispose();
        waveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 5. IXION — THOR'S HAMMER
  // -------------------------------------------------------------------------
  private spawnThorsHammer(target: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-thors-hammer';

    // 6 hexagonal crackling sapphire lightning cage pillars + 1 colossal central thunderbolt
    const cageMat = this.makeBeamMat(0xeef6ff, 0x4594ff);
    const centerMat = this.makeBeamMat(0xffffff, 0x6cb8ff);
    const pillars: Array<{ mesh: Mesh; ang: number }> = [];
    for (let i = 0; i < 6; i++) {
      const m = new Mesh(this.beamCylGeo, cageMat);
      pillars.push({ mesh: m, ang: (i / 6) * Math.PI * 2 });
      g.add(m);
    }
    const centerBolt = new Mesh(this.beamCylGeo, centerMat);
    centerBolt.visible = false;
    g.add(centerBolt);

    // 8 jagged multi-segment electric arcs crackling around the cage
    const arcMat = new LineBasicMaterial({ color: 0xbce2ff, transparent: true, opacity: 1, blending: AdditiveBlending });
    const arcs: Array<{ line: Line; geo: BufferGeometry }> = [];
    for (let b = 0; b < 8; b++) {
      const pts: number[] = [];
      const ang = (b / 8) * Math.PI * 2;
      const rad = (1.8 + (b % 2) * 0.45) * scale;
      for (let s = 0; s <= 12; s++) {
        const u = s / 12;
        const jit = s === 0 || s === 12 ? 0 : 0.48 * scale;
        pts.push(
          target.x + Math.cos(ang) * rad + (Math.random() - 0.5) * jit,
          target.y + (1 - u) * 7.8 * scale,
          target.z + Math.sin(ang) * rad + (Math.random() - 0.5) * jit,
        );
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
      const line = new Line(geo, arcMat);
      arcs.push({ line, geo });
      g.add(line);
    }

    const crownMat = new MeshBasicMaterial({ color: 0xa4d8ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const crown = new Mesh(this.torusGeo, crownMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(target.x, target.y + 6.2 * scale, target.z);
    g.add(crown);

    const waveA = this.makeShockPlane(target, 0x7cb8ff, 5.4 * scale);
    const waveB = this.makeShockPlane(target, 0xe8f4ff, 7.2 * scale);
    g.add(waveA.mesh, waveB.mesh);

    const light = new PointLight(0x88c2ff, 0, 22 * scale);
    light.position.set(target.x, target.y + 2.4 * scale, target.z);
    g.add(light);

    const duration = ULTIMATE_META['thors-hammer'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const flicker = Math.sin(age * 46) > -0.35 ? 1.0 : 0.32;
        const env = Math.sin(Math.min(1, p / 0.14) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.76) / 0.24));
        const cageRad = (2.15 - Math.min(1, p / 0.45) * 0.42) * scale;

        cageMat.uniforms['uTime']!.value = age;
        cageMat.uniforms['uGrow']!.value = Math.min(1, p / 0.22);
        cageMat.uniforms['uOpacity']!.value = env * 0.52 * flicker;

        for (const pl of pillars) {
          const a = pl.ang + age * 0.7;
          this.tmpA.set(target.x + Math.cos(a) * cageRad, target.y + 7.2 * scale, target.z + Math.sin(a) * cageRad);
          this.tmpB.set(target.x + Math.cos(a) * cageRad, target.y, target.z + Math.sin(a) * cageRad);
          orientCylinderBetween(pl.mesh, this.tmpA, this.tmpB, 0.16 * scale, this.tmpDir, this.tmpQuat);
        }

        // Beat 2 (0.38..0.88): Central Judgment Thunderbolt slams straight down
        if (p >= 0.38 && p <= 0.90) {
          const bp = (p - 0.38) / 0.52;
          const bEnv = Math.sin(Math.min(1, bp / 0.12) * Math.PI * 0.5) * (1 - Math.max(0, (bp - 0.58) / 0.42));
          centerBolt.visible = true;
          this.tmpA.set(target.x, target.y + 11.5 * scale, target.z);
          this.tmpB.set(target.x, target.y, target.z);
          orientCylinderBetween(centerBolt, this.tmpA, this.tmpB, (0.44 + Math.sin(age * 40) * 0.08) * scale, this.tmpDir, this.tmpQuat);
          centerMat.uniforms['uTime']!.value = age * 1.4;
          centerMat.uniforms['uGrow']!.value = Math.min(1, bp / 0.12);
          centerMat.uniforms['uOpacity']!.value = bEnv * 0.76 * (0.75 + 0.25 * flicker);
        } else {
          centerBolt.visible = false;
        }

        arcMat.opacity = env * 0.82 * flicker;
        crown.scale.setScalar(cageRad * 1.15);
        crown.rotation.z = age * 3.8;
        crownMat.opacity = env * 0.56;

        if (p >= 0.15 && p <= 0.65) {
          waveA.mesh.visible = true;
          waveA.mat.uniforms['uProgress']!.value = (p - 0.15) / 0.50;
        } else {
          waveA.mesh.visible = false;
        }
        if (p >= 0.42) {
          waveB.mesh.visible = true;
          waveB.mat.uniforms['uProgress']!.value = (p - 0.42) / 0.58;
        } else {
          waveB.mesh.visible = false;
        }

        light.intensity = (p >= 0.38 ? 6.8 : 3.8) * env * flicker;
      },
      dispose: () => {
        cageMat.dispose();
        centerMat.dispose();
        for (const a of arcs) a.geo.dispose();
        arcMat.dispose();
        crownMat.dispose();
        waveA.mat.dispose();
        waveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 6. ANIMA — OBLIVION / PAIN
  // -------------------------------------------------------------------------
  private spawnOblivion(target: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-oblivion';

    // Swirling abyssal Farplane vortex underfoot
    const vortexMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: VORTEX_HALO_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorInner: { value: new Color(0xff4278) },
        uColorOuter: { value: new Color(0x6d22cc) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const vortex = new Mesh(this.planeGeo, vortexMat);
    vortex.rotation.x = -Math.PI / 2;
    vortex.position.set(target.x, target.y + 0.036, target.z);
    vortex.scale.setScalar(7.0 * scale);
    g.add(vortex);

    // 6 dark obsidian Farplane chain spires erupting around the abyssal rift
    const spireMat = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: ICE_PRISM_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorDeep: { value: new Color(0x2e0d4d) },
        uColorBright: { value: new Color(0xc75cff) },
        uFlash: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const spires: Array<{ mesh: Mesh; ang: number; rad: number }> = [];
    for (let i = 0; i < 6; i++) {
      const m = new Mesh(this.spireGeo, spireMat);
      spires.push({ mesh: m, ang: (i / 6) * Math.PI * 2 + 0.2, rad: 2.35 * scale });
      g.add(m);
    }

    // Twin tilted spinning Farplane chain halos locking around the target
    const chainMat = new MeshBasicMaterial({ color: 0xd068ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const chainA = new Mesh(this.torusGeo, chainMat);
    const chainB = new Mesh(this.torusGeo, chainMat);
    chainA.position.set(target.x, target.y + 1.8 * scale, target.z);
    chainB.position.set(target.x, target.y + 2.2 * scale, target.z);
    g.add(chainA, chainB);

    // Abyssal violet-crimson rift pillar erupting skyward at climax
    const pillarMat = this.makeBeamMat(0xff6b9d, 0x6e1fe0);
    const pillar = new Mesh(this.beamCylGeo, pillarMat);
    pillar.visible = false;
    g.add(pillar);

    const waveA = this.makeShockPlane(target, 0x9b46ff, 6.2 * scale);
    const waveB = this.makeShockPlane(target, 0xff4278, 7.6 * scale);
    g.add(waveA.mesh, waveB.mesh);

    const light = new PointLight(0xa446ff, 0, 22 * scale);
    light.position.set(target.x, target.y + 2.2 * scale, target.z);
    g.add(light);

    const duration = ULTIMATE_META.oblivion.duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const rise = Math.min(1, p / 0.34);
        const riseEase = 1 - Math.pow(1 - rise, 3);
        const env = Math.min(1, p / 0.14) * (1 - Math.max(0, (p - 0.78) / 0.22));
        const flash = p >= 0.44 && p <= 0.62 ? Math.sin(((p - 0.44) / 0.18) * Math.PI) : 0;

        vortexMat.uniforms['uTime']!.value = age;
        vortexMat.uniforms['uOpacity']!.value = env * 0.74;

        spireMat.uniforms['uFlash']!.value = flash * 0.55;
        spireMat.uniforms['uOpacity']!.value = env * 0.72;
        for (const sp of spires) {
          const pull = p >= 0.46 ? 1 - Math.min(1, (p - 0.46) / 0.25) * 0.3 : 1;
          const r = sp.rad * pull;
          sp.mesh.position.set(
            target.x + Math.cos(sp.ang) * r,
            target.y + riseEase * 1.95 * scale - (1 - riseEase) * 1.8,
            target.z + Math.sin(sp.ang) * r,
          );
          sp.mesh.scale.set(0.95 * scale, riseEase * 1.05 * scale, 0.95 * scale);
          sp.mesh.rotation.set(Math.sin(sp.ang) * 0.28, -sp.ang, -Math.cos(sp.ang) * 0.28);
        }

        chainA.scale.setScalar((1.65 - rise * 0.28) * scale);
        chainB.scale.setScalar((1.45 - rise * 0.22) * scale);
        chainA.rotation.set(0.68, age * 2.8, 0.35);
        chainB.rotation.set(-0.62, -age * 3.2, -0.45);
        chainMat.opacity = env * 0.58;

        if (p >= 0.46 && p <= 0.94) {
          const bp = (p - 0.46) / 0.48;
          const bEnv = Math.sin(Math.min(1, bp / 0.18) * Math.PI * 0.5) * (1 - Math.max(0, (bp - 0.58) / 0.42));
          pillar.visible = true;
          this.tmpA.set(target.x, target.y, target.z);
          this.tmpB.set(target.x, target.y + 8.6 * scale, target.z);
          orientCylinderBetween(pillar, this.tmpA, this.tmpB, (0.72 + bp * 0.38) * scale, this.tmpDir, this.tmpQuat);
          pillarMat.uniforms['uTime']!.value = age;
          pillarMat.uniforms['uGrow']!.value = Math.min(1, bp / 0.16);
          pillarMat.uniforms['uOpacity']!.value = bEnv * 0.6;
        } else {
          pillar.visible = false;
        }

        if (p >= 0.48 && p <= 0.94) {
          waveA.mesh.visible = true;
          waveA.mat.uniforms['uProgress']!.value = (p - 0.48) / 0.46;
        } else {
          waveA.mesh.visible = false;
        }
        if (p >= 0.60) {
          waveB.mesh.visible = true;
          waveB.mat.uniforms['uProgress']!.value = (p - 0.60) / 0.40;
        } else {
          waveB.mesh.visible = false;
        }

        light.intensity = (3.8 + flash * 3.2) * env;
      },
      dispose: () => {
        vortexMat.dispose();
        spireMat.dispose();
        chainMat.dispose();
        pillarMat.dispose();
        waveA.mat.dispose();
        waveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 7. SEYMOUR FLUX — TOTAL ANNIHILATION / LANCE OF ATROPHY
  // -------------------------------------------------------------------------
  private spawnTotalAnnihilation(from: Vector3, to: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-total-annihilation';
    const targetCenter = new Vector3(to.x, to.y + 1.25 * scale, to.z);

    // 7 radiant magenta-gold Fayth lances arranged in an arc behind Seymour, converging on target!
    const lanceMat = new MeshBasicMaterial({ color: 0xff62d4, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const ringMat = new MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const trailMat = this.makeBeamMat(0xfff0a0, 0xff3cb8);

    const lances: Array<{
      mesh: Mesh;
      halo: Mesh;
      trail: Mesh;
      origin: Vector3;
      launchAt: number;
    }> = [];

    for (let i = 0; i < 7; i++) {
      const fan = ((i / 6) - 0.5) * 2.0; // -1 .. +1
      const origin = new Vector3(
        from.x + Math.cos(fan * 0.7) * 0.45 * scale,
        from.y + (2.35 + (1 - Math.abs(fan)) * 1.45) * scale,
        from.z + fan * 2.4 * scale,
      );
      const mesh = new Mesh(this.lanceGeo, lanceMat);
      const halo = new Mesh(this.ringGeo, ringMat);
      halo.position.copy(origin);
      halo.lookAt(targetCenter);
      halo.scale.setScalar(0.55 * scale);
      const trail = new Mesh(this.beamCylGeo, trailMat);
      trail.visible = false;
      g.add(mesh, halo, trail);
      lances.push({ mesh, halo, trail, origin, launchAt: 0.24 + i * 0.045 });
    }

    const waveA = this.makeShockPlane(to, 0xff4cc6, 5.4 * scale);
    const waveB = this.makeShockPlane(to, 0xffdf7a, 6.8 * scale);
    g.add(waveA.mesh, waveB.mesh);

    const light = new PointLight(0xff52cc, 0, 20 * scale);
    light.position.copy(targetCenter);
    g.add(light);

    const duration = ULTIMATE_META['total-annihilation'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const spawnFade = Math.min(1, p / 0.16);
        const endFade = 1 - Math.max(0, (p - 0.78) / 0.22);
        lanceMat.opacity = spawnFade * endFade * 0.8;
        ringMat.opacity = spawnFade * (1 - Math.max(0, (p - 0.58) / 0.25)) * 0.62;
        trailMat.uniforms['uTime']!.value = age;
        trailMat.uniforms['uGrow']!.value = 1;
        trailMat.uniforms['uOpacity']!.value = endFade * 0.56;

        for (const item of lances) {
          item.halo.rotation.z = age * 4.0;
          const fly = Math.max(0, Math.min(1, (p - item.launchAt) / 0.28));
          const flyEase = fly * fly;
          this.tmpA.lerpVectors(item.origin, targetCenter, flyEase);
          item.mesh.position.copy(this.tmpA);
          this.tmpDir.subVectors(targetCenter, item.origin).normalize();
          this.tmpQuat.setFromUnitVectors(UP, this.tmpDir);
          item.mesh.quaternion.copy(this.tmpQuat);
          item.mesh.scale.setScalar((0.75 + spawnFade * 0.35) * scale);
          item.mesh.visible = fly < 0.98;

          if (fly > 0.04 && fly < 1.0) {
            item.trail.visible = true;
            this.tmpB.lerpVectors(item.origin, targetCenter, Math.max(0, flyEase - 0.42));
            orientCylinderBetween(item.trail, this.tmpB, this.tmpA, 0.11 * scale, this.tmpDir, this.tmpQuat);
          } else {
            item.trail.visible = false;
          }
        }

        if (p >= 0.44 && p <= 0.90) {
          waveA.mesh.visible = true;
          waveA.mat.uniforms['uProgress']!.value = (p - 0.44) / 0.46;
        } else {
          waveA.mesh.visible = false;
        }
        if (p >= 0.56) {
          waveB.mesh.visible = true;
          waveB.mat.uniforms['uProgress']!.value = (p - 0.56) / 0.44;
        } else {
          waveB.mesh.visible = false;
        }

        light.intensity = p >= 0.42 ? 6.5 * Math.sin(((p - 0.42) / 0.58) * Math.PI) : 3.2 * spawnFade;
      },
      dispose: () => {
        lanceMat.dispose();
        ringMat.dispose();
        trailMat.dispose();
        waveA.mat.dispose();
        waveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 8. LADY YUNALESCA — MEGA-DEATH
  // -------------------------------------------------------------------------
  private spawnMegaDeath(from: Vector3, to: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-mega-death';

    // Towering slanted obsidian-crimson Farplane halo rising behind Yunalesca
    const haloMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: VORTEX_HALO_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorInner: { value: new Color(0xff2e55) },
        uColorOuter: { value: new Color(0x52124e) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const casterHalo = new Mesh(this.planeGeo, haloMat);
    casterHalo.position.set(from.x, from.y + 2.6 * scale, from.z - 0.35);
    casterHalo.lookAt(to.x, to.y + 1.5, to.z + 2.5);
    g.add(casterHalo);

    // Reaping crimson-obsidian spectral ring surging around target
    const targetHalo = new Mesh(this.planeGeo, haloMat);
    targetHalo.rotation.x = -Math.PI / 2;
    targetHalo.position.set(to.x, to.y + 0.05, to.z);
    g.add(targetHalo);

    const wispMat = new MeshBasicMaterial({ color: 0xff4c78, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const wisps: Array<{ mesh: Mesh; ang: number; rad: number; phase: number }> = [];
    for (let i = 0; i < 24; i++) {
      const m = new Mesh(this.shardGeo, wispMat);
      wisps.push({ mesh: m, ang: (i / 24) * Math.PI * 4, rad: (0.7 + (i % 5) * 0.42) * scale, phase: (i / 24) * 0.85 });
      g.add(m);
    }

    const wave = this.makeShockPlane(to, 0xe8325a, 6.4 * scale);
    g.add(wave.mesh);

    const light = new PointLight(0xe8325a, 0, 20 * scale);
    light.position.set(to.x, to.y + 2.0 * scale, to.z);
    g.add(light);

    const duration = ULTIMATE_META['mega-death'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const env = Math.sin(Math.min(1, p / 0.18) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.74) / 0.26));
        haloMat.uniforms['uTime']!.value = age;
        haloMat.uniforms['uOpacity']!.value = env * 0.72;

        casterHalo.scale.setScalar((2.4 + Math.min(1, p / 0.35) * 3.0) * scale);
        targetHalo.scale.setScalar((1.4 + p * 4.8) * scale);

        wispMat.opacity = env * 0.7;
        for (const w of wisps) {
          const t = (p * 1.15 + w.phase) % 1;
          const a = w.ang + age * 3.4;
          const r = w.rad * (0.65 + Math.sin(t * Math.PI) * 0.75);
          w.mesh.position.set(to.x + Math.cos(a) * r, to.y + 0.15 + t * 3.8 * scale, to.z + Math.sin(a) * r);
          w.mesh.scale.set(0.22 * scale, 0.55 * scale, 0.22 * scale);
          w.mesh.rotation.y = -a;
        }

        if (p >= 0.42) {
          wave.mesh.visible = true;
          wave.mat.uniforms['uProgress']!.value = (p - 0.42) / 0.58;
        } else {
          wave.mesh.visible = false;
        }
        light.intensity = 6.2 * env;
      },
      dispose: () => {
        haloMat.dispose();
        wispMat.dispose();
        wave.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 9. LADY YUNALESCA — FORM II / III PHASE-SHIFT AURA BURST
  // -------------------------------------------------------------------------
  private spawnYunalescaPhase(pos: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-yunalesca-phase';

    const haloMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: VORTEX_HALO_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorInner: { value: new Color(0xff3b6b) },
        uColorOuter: { value: new Color(0x8832d6) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const floorHalo = new Mesh(this.planeGeo, haloMat);
    floorHalo.rotation.x = -Math.PI / 2;
    floorHalo.position.set(pos.x, pos.y + 0.04, pos.z);
    g.add(floorHalo);

    const ringMatA = new MeshBasicMaterial({ color: 0xff4578, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const ringMatB = new MeshBasicMaterial({ color: 0xb470ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const ringA = new Mesh(this.torusGeo, ringMatA);
    const ringB = new Mesh(this.torusGeo, ringMatB);
    ringA.position.set(pos.x, pos.y + 1.8 * scale, pos.z);
    ringB.position.set(pos.x, pos.y + 2.4 * scale, pos.z);
    g.add(ringA, ringB);

    const wispMat = new MeshBasicMaterial({ color: 0xe668ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const wisps: Array<{ mesh: Mesh; ang: number; rad: number; phase: number }> = [];
    for (let i = 0; i < 24; i++) {
      const m = new Mesh(this.shardGeo, wispMat);
      wisps.push({ mesh: m, ang: (i / 24) * Math.PI * 4, rad: (1.05 + (i % 4) * 0.4) * scale, phase: (i / 24) * 0.8 });
      g.add(m);
    }

    const wave = this.makeShockPlane(pos, 0xd9305c, 6.2 * scale);
    g.add(wave.mesh);

    const light = new PointLight(0xd9305c, 0, 20 * scale);
    light.position.set(pos.x, pos.y + 2.4 * scale, pos.z);
    g.add(light);

    const duration = ULTIMATE_META['yunalesca-phase'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const env = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.72) / 0.28));
        haloMat.uniforms['uTime']!.value = age;
        haloMat.uniforms['uOpacity']!.value = env * 0.72;
        floorHalo.scale.setScalar((2.4 + p * 4.4) * scale);

        ringA.scale.setScalar((1.2 + p * 1.8) * scale);
        ringA.rotation.set(0.55, age * 4.2, 0.35);
        ringMatA.opacity = env * 0.62;

        ringB.scale.setScalar((1.0 + p * 2.1) * scale);
        ringB.rotation.set(-0.55, -age * 3.8, -0.4);
        ringMatB.opacity = env * 0.56;

        wispMat.opacity = env * 0.72;
        for (const w of wisps) {
          const t = (p * 1.2 + w.phase) % 1;
          const a = w.ang + age * 4.4;
          w.mesh.position.set(pos.x + Math.cos(a) * w.rad, pos.y + 0.15 + t * 4.6 * scale, pos.z + Math.sin(a) * w.rad);
          w.mesh.scale.set(0.22 * scale, 0.62 * scale, 0.22 * scale);
          w.mesh.rotation.y = -a;
        }

        if (p >= 0.28) {
          wave.mesh.visible = true;
          wave.mat.uniforms['uProgress']!.value = (p - 0.28) / 0.72;
        }
        light.intensity = 6.0 * env;
      },
      dispose: () => {
        haloMat.dispose();
        ringMatA.dispose();
        ringMatB.dispose();
        wispMat.dispose();
        wave.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 10. BRASKA'S FINAL AEON — TRIUMPHANT GRASP / JECHT BEAM
  // -------------------------------------------------------------------------
  private spawnBfaUltimate(from: Vector3, to: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-bfa';
    const emitter = new Vector3(from.x, from.y + 2.55 * scale, from.z);
    const impact = new Vector3(to.x, to.y + 1.25 * scale, to.z);

    // Searing golden-magma volumetric beam + magma impact eruption
    const beamCoreMat = this.makeBeamMat(0xfff5c0, 0xff7c1f);
    const beamOuterMat = this.makeBeamMat(0xff9c36, 0xc82214);
    const beamCore = new Mesh(this.beamCylGeo, beamCoreMat);
    const beamOuter = new Mesh(this.beamCylGeo, beamOuterMat);
    beamCore.visible = beamOuter.visible = false;
    g.add(beamCore, beamOuter);

    const fissureMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: LAVA_FISSURE_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const fissure = new Mesh(this.planeGeo, fissureMat);
    fissure.rotation.x = -Math.PI / 2;
    fissure.position.set(to.x, to.y + 0.032, to.z);
    fissure.scale.setScalar(6.2 * scale);
    g.add(fissure);

    const emberMat = new MeshBasicMaterial({ color: 0xffca54, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const embers: Array<{ mesh: Mesh; vel: Vector3 }> = [];
    for (let i = 0; i < 26; i++) {
      const m = new Mesh(this.shardGeo, emberMat);
      const ang = (i / 26) * Math.PI * 2;
      const spd = (3.2 + (i % 4) * 1.3) * scale;
      embers.push({ mesh: m, vel: new Vector3(Math.cos(ang) * spd, 2.0 + (i % 5) * 0.9, Math.sin(ang) * spd) });
      m.visible = false;
      g.add(m);
    }

    const waveA = this.makeShockPlane(to, 0xff7c1f, 5.8 * scale);
    const waveB = this.makeShockPlane(to, 0xffe07d, 7.4 * scale);
    g.add(waveA.mesh, waveB.mesh);

    const light = new PointLight(0xff8a26, 0, 22 * scale);
    light.position.copy(impact);
    g.add(light);

    const duration = ULTIMATE_META['bfa-ultimate'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const env = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.76) / 0.24));

        if (p >= 0.20 && p <= 0.86) {
          const bp = (p - 0.20) / 0.66;
          const bEnv = Math.sin(Math.min(1, bp / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (bp - 0.62) / 0.38));
          const pulse = 1 + Math.sin(age * 32) * 0.08;
          beamCore.visible = beamOuter.visible = true;
          orientCylinderBetween(beamCore, emitter, impact, 0.20 * pulse * scale, this.tmpDir, this.tmpQuat);
          orientCylinderBetween(beamOuter, emitter, impact, 0.56 * pulse * scale, this.tmpDir, this.tmpQuat);
          for (const mat of [beamCoreMat, beamOuterMat]) {
            mat.uniforms['uTime']!.value = age;
            mat.uniforms['uGrow']!.value = Math.min(1, bp / 0.18);
          }
          beamCoreMat.uniforms['uOpacity']!.value = bEnv * 0.82;
          beamOuterMat.uniforms['uOpacity']!.value = bEnv * 0.42;
        } else {
          beamCore.visible = beamOuter.visible = false;
        }

        fissureMat.uniforms['uTime']!.value = age;
        fissureMat.uniforms['uProgress']!.value = Math.max(0, (p - 0.28) / 0.72);
        fissureMat.uniforms['uOpacity']!.value = p >= 0.28 ? env * 0.82 : 0;

        if (p >= 0.40) {
          const ep = (p - 0.40) / 0.60;
          emberMat.opacity = Math.max(0, 0.78 * (1 - ep * 1.15));
          for (const e of embers) {
            e.mesh.visible = true;
            const t = ep * 1.15;
            e.mesh.position.set(
              impact.x + e.vel.x * t,
              Math.max(to.y + 0.08, impact.y + e.vel.y * t - 3.2 * t * t),
              impact.z + e.vel.z * t,
            );
            e.mesh.scale.set(0.22 * scale, 0.56 * scale, 0.22 * scale);
            e.mesh.rotation.x = age * 8;
          }
          waveA.mesh.visible = true;
          waveA.mat.uniforms['uProgress']!.value = Math.min(1, ep * 1.25);
          if (ep >= 0.18) {
            waveB.mesh.visible = true;
            waveB.mat.uniforms['uProgress']!.value = (ep - 0.18) / 0.82;
          }
        }

        light.intensity = (p >= 0.36 ? 7.2 : 3.8) * env;
      },
      dispose: () => {
        beamCoreMat.dispose();
        beamOuterMat.dispose();
        fissureMat.dispose();
        emberMat.dispose();
        waveA.mat.dispose();
        waveB.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 11. BRASKA'S FINAL AEON — PHASE-2 GOLDEN-MAGMA IGNITION FLARE
  // -------------------------------------------------------------------------
  private spawnBfaPhase(pos: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-bfa-phase';

    const fissureMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: LAVA_FISSURE_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const fissure = new Mesh(this.planeGeo, fissureMat);
    fissure.rotation.x = -Math.PI / 2;
    fissure.position.set(pos.x, pos.y + 0.036, pos.z);
    fissure.scale.setScalar(7.2 * scale);
    g.add(fissure);

    const flareMat = this.makeBeamMat(0xfff4b0, 0xff6b1a);
    const flare = new Mesh(this.beamCylGeo, flareMat);
    g.add(flare);

    const ringMat = new MeshBasicMaterial({ color: 0xffd266, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const ringA = new Mesh(this.torusGeo, ringMat);
    const ringB = new Mesh(this.torusGeo, ringMat);
    ringA.position.set(pos.x, pos.y + 1.8 * scale, pos.z);
    ringB.position.set(pos.x, pos.y + 2.6 * scale, pos.z);
    g.add(ringA, ringB);

    const emberMat = new MeshBasicMaterial({ color: 0xffe482, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const embers: Array<{ mesh: Mesh; ang: number; rad: number; phase: number }> = [];
    for (let i = 0; i < 28; i++) {
      const m = new Mesh(this.shardGeo, emberMat);
      embers.push({ mesh: m, ang: (i / 28) * Math.PI * 4, rad: (1.15 + (i % 5) * 0.42) * scale, phase: (i / 28) * 0.8 });
      g.add(m);
    }

    const wave = this.makeShockPlane(pos, 0xff9430, 7.2 * scale);
    g.add(wave.mesh);

    const light = new PointLight(0xff9430, 0, 24 * scale);
    light.position.set(pos.x, pos.y + 2.6 * scale, pos.z);
    g.add(light);

    const duration = ULTIMATE_META['bfa-phase'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const env = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.72) / 0.28));
        fissureMat.uniforms['uTime']!.value = age;
        fissureMat.uniforms['uProgress']!.value = p;
        fissureMat.uniforms['uOpacity']!.value = env * 0.82;

        this.tmpA.set(pos.x, pos.y, pos.z);
        this.tmpB.set(pos.x, pos.y + (4.2 + p * 3.8) * scale, pos.z);
        orientCylinderBetween(flare, this.tmpA, this.tmpB, (0.72 + p * 0.48) * scale, this.tmpDir, this.tmpQuat);
        flareMat.uniforms['uTime']!.value = age;
        flareMat.uniforms['uGrow']!.value = Math.min(1, p / 0.25);
        flareMat.uniforms['uOpacity']!.value = env * 0.5;

        ringA.scale.setScalar((1.4 + p * 2.0) * scale);
        ringA.rotation.set(0.42, age * 4.6, 0.3);
        ringB.scale.setScalar((1.1 + p * 2.4) * scale);
        ringB.rotation.set(-0.46, -age * 4.2, -0.35);
        ringMat.opacity = env * 0.6;

        emberMat.opacity = env * 0.74;
        for (const e of embers) {
          const t = (p * 1.25 + e.phase) % 1;
          const a = e.ang + age * 4.8;
          e.mesh.position.set(pos.x + Math.cos(a) * e.rad, pos.y + 0.15 + t * 5.2 * scale, pos.z + Math.sin(a) * e.rad);
          e.mesh.scale.set(0.22 * scale, 0.58 * scale, 0.22 * scale);
          e.mesh.rotation.y = -a;
        }

        if (p >= 0.26) {
          wave.mesh.visible = true;
          wave.mat.uniforms['uProgress']!.value = (p - 0.26) / 0.74;
        }
        light.intensity = 6.8 * env;
      },
      dispose: () => {
        fissureMat.dispose();
        flareMat.dispose();
        ringMat.dispose();
        emberMat.dispose();
        wave.mat.dispose();
      },
    });
  }

  // -------------------------------------------------------------------------
  // 12. EVRAE — POISON BREATH
  // -------------------------------------------------------------------------
  private spawnPoisonBreath(from: Vector3, to: Vector3, scale: number): void {
    const g = new Group();
    g.name = 'ultimate-poison-breath';
    const maw = new Vector3(from.x, from.y + 2.35 * scale, from.z);
    const target = new Vector3(to.x, to.y + 1.15 * scale, to.z);
    const mid = maw.clone().lerp(target, 0.52);
    const len = Math.max(2.5, maw.distanceTo(target));

    // 3 layered intersecting volumetric emerald-violet miasma plume ribbons sweeping from Evrae
    const plumeMat = new ShaderMaterial({
      vertexShader: PLANE_VERT,
      fragmentShader: MIASMA_PLUME_FRAG,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uColorA: { value: new Color(0x4aff8c) },
        uColorB: { value: new Color(0x9a3dff) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
    });

    const ribbons: Mesh[] = [];
    const yaw = Math.atan2(target.z - maw.z, target.x - maw.x);
    for (let i = 0; i < 3; i++) {
      const m = new Mesh(this.planeGeo, plumeMat);
      m.position.copy(mid);
      m.position.y += (i - 1) * 0.28 * scale;
      m.rotation.set((i - 1) * 0.42, -yaw, 0);
      m.scale.set(len * 1.15, (2.2 + i * 0.35) * scale, 1);
      g.add(m);
      ribbons.push(m);
    }

    // 28 swirling emerald-violet venom motes billowing toward the party
    const moteMatA = new MeshBasicMaterial({ color: 0x52ff98, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const moteMatB = new MeshBasicMaterial({ color: 0xb05cff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
    const motes: Array<{ mesh: Mesh; phase: number; spreadY: number; spreadZ: number }> = [];
    for (let i = 0; i < 28; i++) {
      const m = new Mesh(this.shardGeo, i % 2 === 0 ? moteMatA : moteMatB);
      motes.push({
        mesh: m,
        phase: (i / 28) * 0.65,
        spreadY: ((i % 5) - 2) * 0.48 * scale,
        spreadZ: (((i * 7) % 11) - 5) * 0.36 * scale,
      });
      g.add(m);
    }

    const wave = this.makeShockPlane(to, 0x45e88a, 5.4 * scale);
    g.add(wave.mesh);

    const light = new PointLight(0x4dff96, 0, 18 * scale);
    light.position.copy(target);
    g.add(light);

    const duration = ULTIMATE_META['poison-breath'].duration;
    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, _dt, age) => {
        const env = Math.sin(Math.min(1, p / 0.16) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.72) / 0.28));
        plumeMat.uniforms['uTime']!.value = age;
        plumeMat.uniforms['uProgress']!.value = p;
        plumeMat.uniforms['uOpacity']!.value = env * 0.58;

        // Subtle sweeping arc motion across the party line
        const sweepAngle = Math.sin(p * Math.PI * 1.4) * 0.16;
        for (let i = 0; i < ribbons.length; i++) {
          ribbons[i]!.rotation.y = -yaw + sweepAngle;
        }

        moteMatA.opacity = env * 0.68;
        moteMatB.opacity = env * 0.64;
        for (const mt of motes) {
          const u = Math.max(0, Math.min(1, (p - mt.phase * 0.45) / 0.55));
          mt.mesh.position.lerpVectors(maw, target, u);
          mt.mesh.position.y += mt.spreadY * u + Math.sin(age * 6 + mt.phase * 12) * 0.22;
          mt.mesh.position.z += mt.spreadZ * u;
          mt.mesh.scale.setScalar((0.25 + u * 0.35) * scale);
          mt.mesh.rotation.set(age * 4, age * 5, 0);
        }

        if (p >= 0.38) {
          wave.mesh.visible = true;
          wave.mat.uniforms['uProgress']!.value = (p - 0.38) / 0.62;
        }
        light.intensity = 5.5 * env;
      },
      dispose: () => {
        plumeMat.dispose();
        moteMatA.dispose();
        moteMatB.dispose();
        wave.mat.dispose();
      },
    });
  }

  update(dt: number): void {
    const safeDt = Math.max(0, dt);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const u = this.active[i]!;
      u.age += safeDt;
      const p = Math.min(1, u.age / Math.max(0.05, u.duration));
      u.update(p, safeDt, u.age);
      if (u.age >= u.duration) {
        u.group.removeFromParent();
        u.dispose();
        this.active.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const u of this.active) {
      u.group.removeFromParent();
      u.dispose();
    }
    this.active.length = 0;
    this.beamCylGeo.dispose();
    this.coneGeo.dispose();
    this.spireGeo.dispose();
    this.lanceGeo.dispose();
    this.orbGeo.dispose();
    this.meteorGeo.dispose();
    this.shardGeo.dispose();
    this.torusGeo.dispose();
    this.ringGeo.dispose();
    this.planeGeo.dispose();
    this.group.removeFromParent();
  }
}
