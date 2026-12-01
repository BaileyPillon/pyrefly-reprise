/**
 * True World-Space 3D Battle VFX for Echoes of Spira (`src/engine/spira3d/Spira3dVfx.ts`).
 *
 * Delivers rich Painterly PBR combat feedback synchronized with 3D arenas & actors:
 *  - World-space 3D elemental bursts (Slash, Fire, Ice, Thunder, Water, Heal, Buff, Holy, Dark, Overdrive)
 *  - Real 3D traveling projectiles (`spawnProjectile`): Fireballs, Ice Spears, Water Orbs, Dark Bolts,
 *    and **Wakka's spinning Blitzball** (parabolic lob -> bounce impact -> return arc!)
 *  - Curved 3D weapon slash ribbons (`spawnWeaponArc`) + dash speed wisps
 *  - Persistent 3D status auras (`syncStatusAuras`): Haste golden wind rings, Protect/Shell hex domes,
 *    Regen emerald motes, and Poison/Zombie miasma rings
 *  - Dynamic `PointLight` illumination so spells and impacts bounce real light off 3D heroes and floors
 */

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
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
    float front = clamp(uProgress * 0.96, 0.02, 0.98);
    float mainRing = exp(-pow((r - front) * 14.0, 2.0));
    float innerRing = exp(-pow((r - front * 0.68) * 18.0, 2.0)) * 0.55;
    float ang = atan(d.y, d.x);
    float rays = 0.72 + 0.28 * sin(ang * 16.0 + uProgress * 6.0);
    float fade = (1.0 - smoothstep(0.55, 1.0, uProgress)) * smoothstep(0.0, 0.08, uProgress);
    float alpha = clamp((mainRing + innerRing) * rays * fade, 0.0, 1.0);
    if (alpha < 0.01) discard;
    vec3 col = mix(uColor, vec3(1.0, 0.98, 0.94), mainRing * 0.58);
    gl_FragColor = vec4(col * 1.5, alpha * 0.82);
  }
`;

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

export type SpiraStatusAuraKind = 'haste' | 'protect' | 'shell' | 'regen' | 'poison' | 'zombie';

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
  readonly ring: Mesh;
  readonly ringMat: MeshBasicMaterial;
  readonly dome: Mesh | null;
  readonly domeMat: MeshBasicMaterial | null;
  kind: SpiraStatusAuraKind;
}

interface ActiveBattleScar {
  readonly mesh: Mesh;
  readonly mat: ShaderMaterial;
  age: number;
  readonly lifetime: number;
}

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
  if (id.includes('water') || id.includes('aqua') || id.includes('tidal') || id.includes('breath')) return 'water';
  if (id.includes('cure') || id.includes('cura') || id.includes('curaga') || id.includes('regen') || id.includes('life') || id.includes('potion') || id.includes('elixir') || id.includes('pray') || id.includes('esuna')) return 'heal';
  if (id.includes('haste') || id.includes('protect') || id.includes('shell') || id.includes('reflect') || id.includes('cheer') || id.includes('focus') || id.includes('null') || id.includes('defend') || id.includes('guard') || id.includes('sentinel')) return 'buff';
  if (id.includes('holy') || id.includes('ultima') || id.includes('banish') || id.includes('ray')) return 'holy';
  if (id.includes('bio') || id.includes('drain') || id.includes('osmose') || id.includes('zombie') || id.includes('atrophy') || id.includes('hellbiter') || id.includes('dark') || id.includes('gravity') || id.includes('demi') || id.includes('death') || id.includes('poison')) return 'dark';
  if (actorId === 'wakka' && (kind === 'attack' || id.includes('buster') || id.includes('attack-reels') || id.includes('element-reels'))) return 'blitzball';
  if (kind === 'cast') return 'holy';
  if (kind === 'item') return 'heal';
  return 'slash';
}

const STATUS_AURA_COLORS: Readonly<Record<SpiraStatusAuraKind, number>> = {
  haste: 0xffdf78,
  protect: 0xffb85c,
  shell: 0x70f0c8,
  regen: 0x6dff9c,
  poison: 0xb45eff,
  zombie: 0x8ad64e,
};

export class Spira3dVfx {
  readonly group = new Group();
  private readonly bursts: ActiveBurst[] = [];
  private readonly scars: ActiveBattleScar[] = [];
  private readonly ultimates = new SpiraUltimateFx();
  private readonly statusAuras = new Map<string, StatusAuraEntry>();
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

  get targetHaloActive(): boolean {
    return this.targetHalo.visible;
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

    if (kind === 'blitzball') {
      this.spawnBlitzballArc(start, end, Math.max(0.32, travelSeconds), scale);
      return;
    }

    const colorMap: Partial<Record<VfxKind, { core: number; trail: number }>> = {
      fire: { core: 0xff8c2b, trail: 0xffd269 },
      ice: { core: 0x9ef0ff, trail: 0xdffbff },
      water: { core: 0x3fd2ff, trail: 0x99f6ff },
      dark: { core: 0xae52ff, trail: 0x56ffa8 },
      holy: { core: 0xfff1b0, trail: 0x8be9ff },
      overdrive: { core: 0xffdf78, trail: 0x70e4ff },
    };
    const pal = colorMap[kind];
    if (!pal) return;

    const g = new Group();
    const coreMat = new MeshBasicMaterial({
      color: pal.core,
      transparent: true,
      opacity: 0.96,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const trailMat = new MeshBasicMaterial({
      color: pal.trail,
      transparent: true,
      opacity: 0.72,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const head = new Mesh(kind === 'ice' ? this.shardGeo : this.ballGeo, coreMat);
    head.scale.setScalar(kind === 'ice' ? 1.65 * scale : 0.95 * scale);
    g.add(head);

    const trail: Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const m = new Mesh(this.shardGeo, trailMat);
      m.scale.setScalar((0.7 - i * 0.09) * scale);
      g.add(m);
      trail.push(m);
    }

    const light = new PointLight(pal.core, 6.5, 10 * scale);
    g.add(light);

    const arcLift = kind === 'fire' || kind === 'water' ? 1.15 : 0.55;
    const posAt = (u: number, out: Vector3): Vector3 => {
      out.lerpVectors(start, end, u);
      out.y += Math.sin(u * Math.PI) * arcLift;
      return out;
    };
    const tmp = new Vector3();

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: Math.max(0.18, travelSeconds),
      update: (p, dt) => {
        posAt(p, head.position);
        head.rotation.x += dt * 14;
        head.rotation.y += dt * 11;
        light.position.copy(head.position);
        for (let i = 0; i < trail.length; i++) {
          const tu = Math.max(0, p - (i + 1) * 0.045);
          posAt(tu, tmp);
          trail[i]!.position.copy(tmp);
          trail[i]!.rotation.z += dt * 9;
        }
        const fade = 1 - Math.max(0, (p - 0.85) / 0.15);
        coreMat.opacity = fade;
        trailMat.opacity = fade * 0.65;
        light.intensity = 6.5 * fade;
      },
      dispose: () => {
        coreMat.dispose();
        trailMat.dispose();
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

  /** Synchronize subtle, unmistakable 3D status rings on affected combatants (Haste, Protect, Shell, Regen, Poison, Zombie). */
  syncStatusAura(id: string, pos: readonly [number, number, number] | null, kind: SpiraStatusAuraKind | null): void {
    const existing = this.statusAuras.get(id);
    if (!pos || !kind) {
      if (existing) {
        existing.group.removeFromParent();
        existing.ringMat.dispose();
        existing.domeMat?.dispose();
        this.statusAuras.delete(id);
      }
      return;
    }

    if (existing && existing.kind === kind) {
      existing.group.position.set(pos[0], pos[1], pos[2]);
      return;
    }

    if (existing) {
      existing.group.removeFromParent();
      existing.ringMat.dispose();
      existing.domeMat?.dispose();
      this.statusAuras.delete(id);
    }

    const col = STATUS_AURA_COLORS[kind];
    const g = new Group();
    g.position.set(pos[0], pos[1], pos[2]);
    const ringMat = new MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.52,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const ring = new Mesh(this.auraRingGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = kind === 'poison' || kind === 'zombie' ? 1.45 : 0.25;
    g.add(ring);

    let dome: Mesh | null = null;
    let domeMat: MeshBasicMaterial | null = null;
    if (kind === 'protect' || kind === 'shell') {
      domeMat = new MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.16,
        wireframe: true,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      dome = new Mesh(this.domeGeo, domeMat);
      dome.scale.setScalar(0.82);
      dome.position.y = 0.95;
      g.add(dome);
    }

    this.group.add(g);
    this.statusAuras.set(id, { group: g, ring, ringMat, dome, domeMat, kind });
  }

  /** Spawn a dramatic 3D burst at world position `at` (feet position — raised automatically to body center). */
  spawn(kind: VfxKind, at: readonly [number, number, number], scale = 1.0): void {
    const center = new Vector3(at[0], at[1] + 1.05 * Math.min(1.8, Math.max(0.8, scale)), at[2]);
    const floor = new Vector3(at[0], at[1] + 0.06, at[2]);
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
        this.spawnElementOrb(center, floor, 0x9b30ff, 0x45ff98, scale, 0.85);
        break;
      case 'overdrive':
        this.spawnOverdrive(center, floor, scale);
        break;
      case 'holy':
      default:
        this.spawnElementOrb(center, floor, 0xfff1b0, 0x8be9ff, scale, 0.9);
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
        uOpacity: { value: 0.98 },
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
        uOpacity: { value: 0.88 },
      },
    });
    const arc2 = new Mesh(this.slashArcGeo, arc2Mat);
    arc2.position.copy(center);
    arc2.rotation.set(-0.42, 0.35, 0.85);
    arc2.scale.setScalar(0.74 * scale);
    g.add(arc2);

    const ringMat = new MeshBasicMaterial({
      color: 0xffe8a6,
      transparent: true,
      opacity: 0.8,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const ring = new Mesh(this.shockRingGeo, ringMat);
    ring.position.copy(floor);
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const sparks: Array<{ mesh: Mesh; vel: Vector3 }> = [];
    const sparkMat = new MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 18; i++) {
      const m = new Mesh(this.shardGeo, sparkMat);
      m.position.copy(center);
      m.scale.set(0.18, 0.65, 0.18);
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 2.9 + Math.random() * 3.5;
      sparks.push({ mesh: m, vel: new Vector3(Math.cos(ang) * spd, 1.3 + Math.random() * 2.8, Math.sin(ang) * spd) });
      g.add(m);
    }

    const light = new PointLight(0xdbf6ff, 8.6, 12.5 * scale);
    light.position.copy(center);
    g.add(light);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: 0.50,
      update: (p, dt) => {
        arc.rotation.z = -0.75 + p * 2.5;
        arc.scale.setScalar((0.72 + p * 0.92) * scale);
        arcMat.uniforms['uProgress']!.value = p;
        arcMat.uniforms['uOpacity']!.value = Math.max(0, 1.0 - p * 1.05);
        arc2.rotation.z = 0.85 - p * 2.1;
        arc2.scale.setScalar((0.60 + p * 0.76) * scale);
        arc2Mat.uniforms['uProgress']!.value = Math.min(1, p * 1.12);
        arc2Mat.uniforms['uOpacity']!.value = Math.max(0, 0.90 - p * 1.15);
        ring.scale.setScalar((0.5 + p * 2.5) * scale);
        ringMat.opacity = Math.max(0, 0.78 * (1 - p));
        sparkMat.opacity = Math.max(0, 1 - p * 1.25);
        for (const s of sparks) {
          s.mesh.position.addScaledVector(s.vel, dt);
          s.vel.y -= 6.8 * dt;
          s.mesh.rotation.x += dt * 10;
        }
        light.intensity = 8.6 * Math.pow(1 - p, 2);
      },
      dispose: () => {
        arcMat.dispose();
        arc2Mat.dispose();
        ringMat.dispose();
        sparkMat.dispose();
      },
    });
  }

  private spawnFire(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const coreMat = new MeshBasicMaterial({ color: 0xff8c2b, transparent: true, opacity: 0.88, blending: AdditiveBlending, depthWrite: false });
    const core = new Mesh(this.orbGeo, coreMat);
    core.position.copy(center);
    g.add(core);

    const ringMat = new MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const ring = new Mesh(this.shockRingGeo, ringMat);
    ring.position.copy(floor);
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const emberMat = new MeshBasicMaterial({ color: 0xffd269, transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false });
    const embers: Array<{ mesh: Mesh; ang: number; rad: number; speed: number }> = [];
    for (let i = 0; i < 18; i++) {
      const m = new Mesh(this.shardGeo, emberMat);
      m.scale.setScalar(0.35 + (i % 3) * 0.18);
      embers.push({ mesh: m, ang: (i / 18) * Math.PI * 2, rad: (0.45 + (i % 4) * 0.25) * scale, speed: 3.4 + (i % 5) * 0.5 });
      g.add(m);
    }

    const light = new PointLight(0xff7722, 8.5, 15 * scale);
    light.position.copy(center);
    g.add(light);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: 0.82,
      update: (p) => {
        const s = (0.4 + Math.sin(p * Math.PI) * 1.35) * scale;
        core.scale.set(s, s * 1.25, s);
        coreMat.opacity = Math.sin(p * Math.PI) * 0.82;
        ring.scale.setScalar((0.5 + p * 3.1) * scale);
        ringMat.opacity = Math.max(0, 0.8 * (1 - p));
        emberMat.opacity = Math.max(0, 1 - Math.pow(p, 1.5));
        for (const e of embers) {
          const a = e.ang + p * e.speed;
          const r = e.rad * (0.65 + p * 1.15);
          e.mesh.position.set(floor.x + Math.cos(a) * r, floor.y + p * 3.4 * scale, floor.z + Math.sin(a) * r);
          e.mesh.rotation.y = a;
        }
        light.intensity = 8.5 * Math.sin(p * Math.PI);
      },
      dispose: () => {
        coreMat.dispose();
        ringMat.dispose();
        emberMat.dispose();
      },
    });
  }

  private spawnIce(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const crystalMat = new MeshBasicMaterial({ color: 0x9ef0ff, transparent: true, opacity: 0.92, blending: AdditiveBlending, depthWrite: false });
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

    const ringMat = new MeshBasicMaterial({ color: 0xc2f7ff, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const ring = new Mesh(this.shockRingGeo, ringMat);
    ring.position.copy(floor);
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const light = new PointLight(0x7be8ff, 7.5, 14 * scale);
    light.position.copy(center);
    g.add(light);

    this.addBurst({
      group: g,
      light,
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
        crystalMat.opacity = Math.max(0, 1 - shatter * 1.15);
        ring.scale.setScalar((0.4 + p * 2.8) * scale);
        ringMat.opacity = Math.max(0, 0.8 * (1 - p));
        light.intensity = 7.5 * (1 - p);
      },
      dispose: () => {
        crystalMat.dispose();
        ringMat.dispose();
      },
    });
  }

  private spawnThunder(center: Vector3, floor: Vector3, scale: number): void {
    const g = new Group();
    const bolts: Array<{ line: Line; geo: BufferGeometry }> = [];
    const boltMat = new LineBasicMaterial({ color: 0x99d6ff, transparent: true, opacity: 1, blending: AdditiveBlending });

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

    const ringMat = new MeshBasicMaterial({ color: 0xaadfff, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const ring = new Mesh(this.shockRingGeo, ringMat);
    ring.position.copy(floor);
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const light = new PointLight(0x88bfff, 10.5, 17 * scale);
    light.position.copy(center);
    g.add(light);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: 0.62,
      update: (p) => {
        const flicker = Math.sin(p * Math.PI * 12) > -0.25 ? 1 : 0.25;
        boltMat.opacity = Math.max(0, (1 - p) * flicker);
        ring.scale.setScalar((0.5 + p * 3.4) * scale);
        ringMat.opacity = Math.max(0, 0.9 * (1 - p));
        light.intensity = 10.5 * (1 - p) * flicker;
      },
      dispose: () => {
        for (const b of bolts) b.geo.dispose();
        boltMat.dispose();
        ringMat.dispose();
      },
    });
  }

  private spawnWater(center: Vector3, floor: Vector3, scale: number): void {
    this.spawnElementOrb(center, floor, 0x3fd2ff, 0x99f6ff, scale, 0.85);
  }

  private spawnHeal(floor: Vector3, scale: number): void {
    const g = new Group();
    const moteMat = new MeshBasicMaterial({ color: 0x7bffbd, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false });
    const goldMat = new MeshBasicMaterial({ color: 0xffe88c, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false });
    const motes: Array<{ mesh: Mesh; ang: number; strand: number }> = [];
    for (let i = 0; i < 20; i++) {
      const strand = i % 2;
      const m = new Mesh(this.shardGeo, strand === 0 ? moteMat : goldMat);
      m.scale.setScalar(0.32 * scale);
      motes.push({ mesh: m, ang: (i / 20) * Math.PI * 4, strand });
      g.add(m);
    }
    const light = new PointLight(0x6effb8, 5.5, 10 * scale);
    light.position.set(floor.x, floor.y + 1.2 * scale, floor.z);
    g.add(light);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: 0.95,
      update: (p) => {
        const alpha = Math.sin(p * Math.PI);
        moteMat.opacity = alpha * 0.95;
        goldMat.opacity = alpha * 0.95;
        for (let i = 0; i < motes.length; i++) {
          const item = motes[i]!;
          const t = (p + i * 0.03) % 1;
          const a = item.ang + p * 6.5 + item.strand * Math.PI;
          const r = (0.78 - t * 0.32) * scale;
          item.mesh.position.set(floor.x + Math.cos(a) * r, floor.y + t * 2.6 * scale, floor.z + Math.sin(a) * r);
        }
        light.intensity = 5.5 * alpha;
      },
      dispose: () => {
        moteMat.dispose();
        goldMat.dispose();
      },
    });
  }

  private spawnBuff(center: Vector3, scale: number): void {
    const g = new Group();
    const domeMat = new MeshBasicMaterial({
      color: 0x8be9ff,
      transparent: true,
      opacity: 0.52,
      wireframe: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const dome = new Mesh(this.domeGeo, domeMat);
    dome.position.copy(center);
    g.add(dome);

    const light = new PointLight(0x8be9ff, 4.5, 9 * scale);
    light.position.copy(center);
    g.add(light);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration: 0.78,
      update: (p) => {
        const s = (0.75 + Math.sin(p * Math.PI * 0.5) * 0.55) * scale;
        dome.scale.setScalar(s);
        dome.rotation.y = p * 2.2;
        domeMat.opacity = Math.sin(p * Math.PI) * 0.65;
        light.intensity = 4.5 * Math.sin(p * Math.PI);
      },
      dispose: () => {
        domeMat.dispose();
      },
    });
  }

  private spawnElementOrb(center: Vector3, floor: Vector3, mainHex: number, rimHex: number, scale: number, duration: number): void {
    const g = new Group();
    const orbMat = new MeshBasicMaterial({ color: mainHex, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false });
    const orb = new Mesh(this.orbGeo, orbMat);
    orb.position.copy(center);
    g.add(orb);

    const ringMat = new MeshBasicMaterial({ color: rimHex, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const ring = new Mesh(this.shockRingGeo, ringMat);
    ring.position.copy(floor);
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const light = new PointLight(mainHex, 7.5, 14 * scale);
    light.position.copy(center);
    g.add(light);

    this.addBurst({
      group: g,
      light,
      age: 0,
      duration,
      update: (p) => {
        const s = (0.35 + Math.sin(p * Math.PI) * 1.6) * scale;
        orb.scale.setScalar(s);
        orbMat.opacity = Math.sin(p * Math.PI) * 0.72;
        ring.scale.setScalar((0.5 + p * 3.2) * scale);
        ringMat.opacity = Math.max(0, 0.85 * (1 - p));
        light.intensity = 7.5 * Math.sin(p * Math.PI);
      },
      dispose: () => {
        orbMat.dispose();
        ringMat.dispose();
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

    // Crisp rising golden & azure Limit Break sparks spiraling outside the hero silhouette
    const sparkGoldMat = new MeshBasicMaterial({ color: primary, transparent: true, opacity: 0.92, blending: AdditiveBlending, depthWrite: false });
    const sparkCyanMat = new MeshBasicMaterial({ color: secondary, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false });
    const sparks: Array<{ mesh: Mesh; ang: number; phase: number; speed: number; radius: number }> = [];
    for (let i = 0; i < 20; i++) {
      const m = new Mesh(this.shardGeo, i % 3 === 0 ? sparkCyanMat : sparkGoldMat);
      sparks.push({
        mesh: m,
        ang: (i / 20) * Math.PI * 2 + (i % 2) * 0.16,
        phase: (i * 0.17) % 1,
        speed: 0.85 + (i % 4) * 0.16,
        radius: 0.76 + (i % 3) * 0.24,
      });
      g.add(m);
    }

    const ringMat = new MeshBasicMaterial({ color: primary, transparent: true, opacity: 0.78, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const ring = new Mesh(this.shockRingGeo, ringMat);
    ring.position.copy(floor);
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);

    const light = new PointLight(new Color(primary).getHex(), 4.0, 14 * scale);
    light.position.set(center.x, center.y + 0.35, center.z);
    g.add(light);

    this.addBurst({
      group: g,
      light,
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

        sparkGoldMat.opacity = Math.max(0, pulse * 0.95);
        sparkCyanMat.opacity = Math.max(0, pulse * 0.85);
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i]!;
          const t = (p * sp.speed + sp.phase) % 1;
          const a = sp.ang + p * 3.8;
          const r = (sp.radius + t * 0.55) * scale;
          const s = (1 - t * 0.55) * scale;
          sp.mesh.position.set(floor.x + Math.cos(a) * r, floor.y + (0.12 + t * 2.55) * scale, floor.z + Math.sin(a) * r);
          sp.mesh.scale.set(0.15 * s, 0.5 * s, 0.15 * s);
          sp.mesh.rotation.y = -a;
        }

        ring.scale.setScalar((0.85 + p * 4.6) * scale);
        ringMat.opacity = Math.max(0, 0.78 * (1 - p));
        light.intensity = 4.0 * pulse;
      },
      dispose: () => {
        auraMat.dispose();
        haloAMat.dispose();
        haloBMat.dispose();
        sparkGoldMat.dispose();
        sparkCyanMat.dispose();
        ringMat.dispose();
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
      aura.ring.rotation.z = this.clock * (aura.kind === 'haste' ? 4.2 : 1.4);
      const bob = Math.sin(this.clock * 3.2) * 0.08;
      aura.ring.position.y = (aura.kind === 'poison' || aura.kind === 'zombie' ? 1.45 : 0.28) + bob;
      if (aura.dome) {
        aura.dome.rotation.y = this.clock * 0.9;
        if (aura.domeMat) aura.domeMat.opacity = 0.12 + 0.06 * Math.sin(this.clock * 2.5);
      }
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
      aura.group.removeFromParent();
      aura.ringMat.dispose();
      aura.domeMat?.dispose();
    }
    this.statusAuras.clear();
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
