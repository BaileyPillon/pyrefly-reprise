/**
 * Live 3D Victory Celebration Stage (`src/engine/spira3d/Victory3dBackdrop.ts`).
 *
 * Replaces the static Results background on Victory for all 6 Flagship 3D chapters:
 *  - Streams the chapter's victorious FFX HD party trio (`models-exp/spira-hd/<hero>.glb` +
 *    hand-attached signature weapons) OR the FFX-2 Gullwings trio in their active/final shipped
 *    Dresspheres (`models-exp/yrp/dress/<dress>/anims.glb`) into authentic `victory` -> hold
 *    celebration poses (or a calm standing stance when `silent === true`) on a luminous Spira Sanctuary Dais.
 *  - Displays a glowing 3D Fayth Crystal Sphere Monument as an instant placeholder while GLBs
 *    stream in (or permanently if a load fails or for unsupported rosters).
 *  - Bathed in golden-sapphire / violet-gold 3-point studio rim lighting, real PCFShadowMap
 *    shadows, biome-matched SpiraStudioEnv IBL, 1K PBR biome dais materials, 2K panorama sky dome,
 *    volumetric shafts & spirit motes.
 */

import {
  AdditiveBlending,
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { App } from '../../app/App.ts';
import { readSetting } from '../../app/SaveData.ts';
import { FLAGSHIP_3D_SET } from '../../app/screens/frontend/chapterGrid.ts';
import type { Chapter } from '../../data/encounters.ts';
import { YRP_SHIPPED_DRESS_FOLDERS } from '../../data/yrp-ids.ts';
import { classic2dForced } from '../../scenes/spira-flagship-scenes.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { skyPresetForChapter } from './Atlas3dBackdrop.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { computePosedBox } from './Spira3dStage.ts';
import {
  patchSpiraPbr,
  SpiraStudioEnv,
  updateBrotherhoodWater,
  type SpiraLookBiome,
  type SpiraMaterialSurface,
} from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import {
  loadSpiraHdActor,
  SPIRA_HD_HEROES,
  type SpiraHdActorModel,
  type SpiraHdHeroId,
} from './SpiraHdPartySkin.ts';
import { createSpiraPbrMaterial, type SpiraPbrPackId } from './SpiraPbrTextures.ts';
import { SpiraPyreflies, type PyreflyTheme } from './SpiraPyreflies.ts';
import {
  createSpiraSkyDome,
  createVolumetricShafts,
  SPIRA_SKY_THEMES,
  type SpiraSkyDomeHandle,
  type SpiraSkyPreset,
  type VolumetricShaftsHandle,
} from './SpiraSkyDomes.ts';

const HERO_ID_SET: ReadonlySet<string> = new Set(SPIRA_HD_HEROES);
const DEFAULT_FFX_TRIO: readonly SpiraHdHeroId[] = ['tidus', 'yuna', 'auron'];

export type VictoryGullwingId = 'yuna' | 'rikku' | 'paine';

const GULLWING_IDS: readonly VictoryGullwingId[] = ['yuna', 'rikku', 'paine'];
const GULLWING_ID_SET: ReadonlySet<string> = new Set(GULLWING_IDS);
const SHIPPED_DRESS_SET: ReadonlySet<string> = new Set(YRP_SHIPPED_DRESS_FOLDERS);

/** Canonical Chapter VI (Bevelle Underground) starting Dressphere per Gullwing. */
export const DEFAULT_GULLWING_DRESSPHERES: Readonly<Record<VictoryGullwingId, string>> = {
  yuna: 'white-mage',
  rikku: 'dark-knight',
  paine: 'warrior',
};

interface GullwingVictorySpec {
  readonly height: number;
  readonly slot: { readonly x: number; readonly z: number; readonly yaw: number; readonly shadowRadius: number };
  readonly silentYaw: number;
  readonly victoryLoop: readonly string[];
  readonly silentLoop: readonly string[];
}

/**
 * Verified shipped armed Dressphere GLBs (< 25 MiB, allow-listed in `tools/dist-filter.mjs`).
 * Celebratory `slot.yaw` offsets compensate for each heroine's native FFX-2 `WIN_01` torso
 * orientation so all three face the camera cleanly inside the open right Results window (`57%..96%`).
 * When `silent === true`, `silentYaw` aligns the native `+Z` standing idle stance (`APPEAR_00`/`IDLE2`).
 */
const GULLWING_VICTORY_SPECS: Readonly<Record<VictoryGullwingId, GullwingVictorySpec>> = {
  yuna: {
    height: 1.64,
    slot: { x: 0.56, z: 0.54, yaw: -0.18, shadowRadius: 0.62 },
    silentYaw: -0.14,
    victoryLoop: ['WIN_01', 'WIN_00'],
    silentLoop: ['APPEAR_00', 'IDLE2'],
  },
  rikku: {
    height: 1.58,
    slot: { x: -0.32, z: -0.34, yaw: -1.62, shadowRadius: 0.58 },
    silentYaw: 0.14,
    victoryLoop: ['WIN_01', 'WIN_00'],
    silentLoop: ['APPEAR_00', 'SEQ_001A10F8', 'IDLE2'],
  },
  paine: {
    height: 1.72,
    slot: { x: 1.62, z: -0.34, yaw: -2.62, shadowRadius: 0.60 },
    silentYaw: -0.12,
    victoryLoop: ['WIN_01', 'WIN_00'],
    silentLoop: ['APPEAR_00', 'IDLE2'],
  },
};

function dressFolderCandidate(id: VictoryGullwingId, dressphere: string | null | undefined): string | null {
  if (!dressphere) return null;
  const clean = dressphere.trim().toLowerCase();
  if (!clean) return null;
  const folder = clean.startsWith(`${id}-`) ? clean : `${id}-${clean}`;
  return SHIPPED_DRESS_SET.has(folder) ? folder : null;
}

/**
 * Resolve a Gullwing's shipped Dressphere folder validated against `YRP_SHIPPED_DRESS_FOLDERS`,
 * falling back to her chapter default (`white-mage` / `dark-knight` / `warrior`) when unshipped.
 */
export function resolveVictoryGullwingDressFolder(
  id: VictoryGullwingId,
  dressphere?: string | null,
  fallbackDressphere?: string | null,
): string {
  return (
    dressFolderCandidate(id, dressphere) ??
    dressFolderCandidate(id, fallbackDressphere) ??
    `${id}-${DEFAULT_GULLWING_DRESSPHERES[id]}`
  );
}

/** Resolve the shipped GLB path for a Gullwing's active/final Dressphere. */
export function resolveVictoryGullwingGlbPath(
  id: VictoryGullwingId,
  dressphere?: string | null,
  fallbackDressphere?: string | null,
): string {
  return `models-exp/yrp/dress/${resolveVictoryGullwingDressFolder(id, dressphere, fallbackDressphere)}/anims.glb`;
}

/** Resolve shipped Dressphere folders for all three Gullwings from chapter build + live battle overrides. */
export function resolveChapterGullwingDresspheres(
  chapter?: Chapter,
  finalDresspheres?: Readonly<Record<string, string>>,
): Readonly<Record<VictoryGullwingId, string>> {
  const build = chapter?.buildRef;
  const buildMap: Partial<Record<VictoryGullwingId, string>> = {};
  if (build && build.game === 'ffx2') {
    for (const m of build.members) {
      const id = m.id.toLowerCase();
      if (GULLWING_ID_SET.has(id) && m.currentDressphere) {
        buildMap[id as VictoryGullwingId] = m.currentDressphere;
      }
    }
  }
  return {
    yuna: resolveVictoryGullwingDressFolder('yuna', finalDresspheres?.['yuna'], buildMap.yuna),
    rikku: resolveVictoryGullwingDressFolder('rikku', finalDresspheres?.['rikku'], buildMap.rikku),
    paine: resolveVictoryGullwingDressFolder('paine', finalDresspheres?.['paine'], buildMap.paine),
  };
}

/** Ordered animation clip candidates for a Gullwing on the Victory Dais (no celebratory `WIN_*` when silent). */
export function selectVictoryGullwingClipNames(
  id: VictoryGullwingId,
  silent: boolean,
): readonly string[] {
  const spec = GULLWING_VICTORY_SPECS[id];
  return silent ? spec.silentLoop : [...spec.victoryLoop, ...spec.silentLoop];
}

/** Pick the exact clip name from an animation list, strictly avoiding `WIN_*` cheer loops on silent endings. */
export function selectVictoryGullwingClip(
  id: VictoryGullwingId,
  silent: boolean,
  availableClipNames: readonly string[],
): string | null {
  const available = new Set(availableClipNames);
  for (const name of selectVictoryGullwingClipNames(id, silent)) {
    if (available.has(name)) return name;
  }
  if (silent) {
    return availableClipNames.find((name) => !/^WIN_/i.test(name)) ?? null;
  }
  return availableClipNames[0] ?? null;
}

/** Snapshot of the live party lineup and active FFX-2 Dresspheres at the end of a victorious battle. */
export interface VictoryPartySnapshot {
  readonly finalActiveIds?: readonly string[];
  readonly finalDresspheres?: Readonly<Record<string, string>>;
}

const pendingVictorySnapshots = new Map<string, VictoryPartySnapshot>();

/** Record the live finishing party lineup & Dresspheres so ResultsScreen's 3D Victory stage reflects them. */
export function noteVictoryPartySnapshot(chapterId: string, snapshot: VictoryPartySnapshot | null): void {
  if (!snapshot) {
    pendingVictorySnapshots.delete(chapterId);
    return;
  }
  pendingVictorySnapshots.set(chapterId, snapshot);
}

/** Consume any pending battle-end party snapshot recorded for `chapterId`. */
export function takeVictoryPartySnapshot(chapterId: string): VictoryPartySnapshot | null {
  const snap = pendingVictorySnapshots.get(chapterId) ?? null;
  pendingVictorySnapshots.delete(chapterId);
  return snap;
}

/** Safely extract the final active party IDs and active FFX-2 Dressphere map from a battle engine state. */
export function extractVictoryPartySnapshot(state: unknown): VictoryPartySnapshot | null {
  if (!state || typeof state !== 'object') return null;
  const s = state as {
    activeIds?: unknown;
    combatants?: Record<string, { id?: string; side?: string; dresspheres?: { current?: unknown } }>;
  };
  const finalActiveIds = Array.isArray(s.activeIds)
    ? s.activeIds.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 3)
    : [];
  const finalDresspheres: Record<string, string> = {};
  if (s.combatants && typeof s.combatants === 'object') {
    for (const [key, c] of Object.entries(s.combatants)) {
      if (!c || c.side === 'enemy') continue;
      const cur = c.dresspheres?.current;
      if (typeof cur === 'string' && cur.length > 0) {
        finalDresspheres[(c.id || key).toLowerCase()] = cur.toLowerCase();
      }
    }
  }
  if (finalActiveIds.length === 0 && Object.keys(finalDresspheres).length === 0) return null;
  return {
    ...(finalActiveIds.length > 0 ? { finalActiveIds } : {}),
    ...(Object.keys(finalDresspheres).length > 0 ? { finalDresspheres } : {}),
  };
}

function isEmbeddedWeaponMesh(mesh: Mesh): boolean {
  if ((mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) return false;
  let cur: Object3D | null = mesh;
  while (cur) {
    if (/(?:^|_)w\d{3}(?:_|$)|weapon/i.test(cur.name || '')) return true;
    cur = cur.parent;
  }
  return false;
}

function disposeVictoryObjectTree(root: Object3D, extraMaterials?: ReadonlyArray<{ dispose(): void }>): void {
  disposeSkeletonsUnder(root);
  const geometries = new Set<{ dispose(): void }>();
  const materials = new Set<{ dispose(): void }>();
  const textures = new Set<{ dispose(): void }>();
  const collectTex = (mat: unknown): void => {
    const std = mat as Partial<MeshStandardMaterial> | null;
    if (!std) return;
    for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap, std.aoMap, std.alphaMap]) {
      if (tex && typeof tex.dispose === 'function') textures.add(tex);
    }
  };
  if (extraMaterials) {
    for (const m of extraMaterials) {
      materials.add(m);
      collectTex(m);
    }
  }
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m) {
        materials.add(m);
        collectTex(m);
      }
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of textures) t.dispose();
  root.removeFromParent();
}

interface VictoryActorRig {
  readonly id: string;
  readonly root: Group;
  readonly slot: (typeof TRIO_SLOTS)[number];
  update(dt: number, frozen: boolean): void;
  dispose(): void;
}

const DAIS_X = 0.60;
const DAIS_Z = -0.08;

const TRIO_SLOTS: readonly { x: number; z: number; yaw: number; shadowRadius: number }[] = [
  { x: 0.48, z: 0.48, yaw: -0.14, shadowRadius: 0.62 },
  { x: -0.22, z: -0.35, yaw: 0.14, shadowRadius: 0.58 },
  { x: 1.58, z: -0.44, yaw: -0.06, shadowRadius: 0.60 },
];

const DAIS_SEAL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DAIS_SEAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uGold;
  uniform vec3 uCyan;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    float outer = exp(-pow((r - 0.91) * 34.0, 2.0));
    float mid = exp(-pow((r - 0.66) * 36.0, 2.0));
    float inner = exp(-pow((r - 0.36) * 32.0, 2.0));
    float ticksOuter = smoothstep(0.45, 0.85, sin(ang * 24.0 + uTime * 0.45)) * exp(-pow((r - 0.82) * 18.0, 2.0));
    float ticksMid = smoothstep(0.5, 0.88, sin(ang * 16.0 - uTime * 0.65)) * exp(-pow((r - 0.52) * 18.0, 2.0));
    float spokes = pow(abs(cos(ang * 4.0 + uTime * 0.14)), 28.0) * smoothstep(0.34, 0.40, r) * (1.0 - smoothstep(0.86, 0.93, r));
    float centerGlow = exp(-r * r * 5.2) * 0.28;

    float pulse = 0.82 + 0.18 * sin(uTime * 1.9 - r * 3.5);
    float mask = clamp((outer * 0.95 + mid * 0.82 + inner * 0.65 + ticksOuter * 0.52 + ticksMid * 0.45 + spokes * 0.38 + centerGlow) * pulse, 0.0, 1.0);
    if (mask < 0.01) discard;

    vec3 col = mix(uCyan, uGold, smoothstep(0.32, 0.90, r) * 0.72 + ticksOuter * 0.35);
    col = mix(col, vec3(1.0, 0.98, 0.92), clamp(outer * 0.45 + spokes * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.35, mask * 0.58);
  }
`;

export interface Victory3dBackdropOptions {
  readonly chapterId: string;
  readonly game: string;
  readonly memberIds: readonly string[];
  readonly finalActiveIds?: readonly string[];
  readonly finalDresspheres?: Readonly<Record<string, string>>;
  readonly silent?: boolean;
  readonly lowEffects?: boolean;
}

export interface Victory3dHandle {
  readonly backdrop: Victory3dBackdrop;
  dispose(): void;
}

/**
 * Map a chapter's game and party roster onto authentic FFX HD hero IDs (`models-exp/spira-hd/*.glb`).
 * Returns an empty list for FFX-2 or unsupported rosters so the glowing 3D Fayth Crystal Sphere renders.
 */
export function resolveVictoryHeroIds(
  game: string,
  memberIds: readonly string[],
): readonly SpiraHdHeroId[] {
  if (game !== 'ffx') return [];
  const picked: SpiraHdHeroId[] = [];
  for (const raw of memberIds) {
    const id = raw.toLowerCase();
    if (HERO_ID_SET.has(id) && !picked.includes(id as SpiraHdHeroId)) {
      picked.push(id as SpiraHdHeroId);
      if (picked.length >= 3) break;
    }
  }
  return picked.length > 0 ? picked : DEFAULT_FFX_TRIO;
}

/**
 * Map a chapter's game and party roster onto authentic FFX-2 Gullwings IDs (`models-exp/yrp/dress/<dress>/anims.glb`).
 * Returns an empty list for non-FFX-2 chapters.
 */
export function resolveVictoryGullwingIds(
  game: string,
  memberIds: readonly string[],
): readonly VictoryGullwingId[] {
  if (game !== 'ffx2') return [];
  const picked: VictoryGullwingId[] = [];
  for (const raw of memberIds) {
    const id = raw.toLowerCase();
    if (GULLWING_ID_SET.has(id) && !picked.includes(id as VictoryGullwingId)) {
      picked.push(id as VictoryGullwingId);
      if (picked.length >= 3) break;
    }
  }
  return picked.length > 0 ? picked : GULLWING_IDS;
}

export interface VictoryBiomeDaisSpec {
  readonly pack: SpiraPbrPackId;
  readonly color: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly normalScale: number;
  readonly envMapIntensity: number;
  readonly trimColor: number;
  readonly trimEmissive: number;
  readonly sealGold: number;
  readonly sealCyan: number;
  readonly shaftColor: number;
  readonly pyreflyTheme: PyreflyTheme;
}

/** Real 1K seamless PBR dais material packs & accent palettes matching each conquered Spira arena 1:1. */
export const VICTORY_BIOME_DAIS: Readonly<Record<SpiraLookBiome, VictoryBiomeDaisSpec>> = {
  bevelle: {
    pack: 'bevelle-marble',
    color: 0xdcd6f0,
    roughness: 0.70,
    metalness: 0.24,
    normalScale: 1.32,
    envMapIntensity: 0.92,
    trimColor: 0xdca8ff,
    trimEmissive: 0x703ea8,
    sealGold: 0xffa8db,
    sealCyan: 0xa4b4ff,
    shaftColor: 0xcfa8ff,
    pyreflyTheme: 'bevelle',
  },
  gagazet: {
    pack: 'gagazet-snow',
    color: 0xcbd9e8,
    roughness: 0.90,
    metalness: 0.04,
    normalScale: 1.35,
    envMapIntensity: 0.56,
    trimColor: 0xa8d8ff,
    trimEmissive: 0x2c5c8a,
    sealGold: 0xdceeff,
    sealCyan: 0x72f0dc,
    shaftColor: 0xbce2ff,
    pyreflyTheme: 'gagazet',
  },
  zanarkand: {
    pack: 'zanarkand-marble',
    color: 0xe6e0d8,
    roughness: 0.78,
    metalness: 0.10,
    normalScale: 1.28,
    envMapIntensity: 0.82,
    trimColor: 0xf0c96c,
    trimEmissive: 0x6b4f18,
    sealGold: 0xf4cf72,
    sealCyan: 0x9eb8ff,
    shaftColor: 0xffe6a6,
    pyreflyTheme: 'zanarkand',
  },
  'dreams-end': {
    pack: 'dreams-end-crystal',
    color: 0xd8cec8,
    roughness: 0.76,
    metalness: 0.18,
    normalScale: 1.38,
    envMapIntensity: 0.72,
    trimColor: 0xf29a58,
    trimEmissive: 0x7a3414,
    sealGold: 0xffa860,
    sealCyan: 0x68d4ff,
    shaftColor: 0xffc288,
    pyreflyTheme: 'dreams-end',
  },
  fahrenheit: {
    pack: 'fahrenheit-deck',
    color: 0xe2e8f0,
    roughness: 0.72,
    metalness: 0.44,
    normalScale: 1.25,
    envMapIntensity: 0.95,
    trimColor: 0xe8c47a,
    trimEmissive: 0x6e5420,
    sealGold: 0xffe08a,
    sealCyan: 0x8be2ff,
    shaftColor: 0xfff0c4,
    pyreflyTheme: 'fahrenheit',
  },
  macalania: {
    pack: 'gagazet-snow',
    color: 0x90cce8,
    roughness: 0.58,
    metalness: 0.16,
    normalScale: 1.22,
    envMapIntensity: 0.96,
    trimColor: 0x7ef5e2,
    trimEmissive: 0x1c6878,
    sealGold: 0x94ffe2,
    sealCyan: 0x7ac8ff,
    shaftColor: 0xa4f4ff,
    pyreflyTheme: 'macalania',
  },
  campfire: {
    pack: 'zanarkand-stone',
    color: 0xe0d6c8,
    roughness: 0.84,
    metalness: 0.06,
    normalScale: 1.25,
    envMapIntensity: 0.65,
    trimColor: 0xf0c96c,
    trimEmissive: 0x6b4f18,
    sealGold: 0xf4cf72,
    sealCyan: 0x7ae8ff,
    shaftColor: 0xffe6a6,
    pyreflyTheme: 'title',
  },
  studio: {
    pack: 'zanarkand-stone',
    color: 0xd8dce8,
    roughness: 0.82,
    metalness: 0.08,
    normalScale: 1.2,
    envMapIntensity: 0.68,
    trimColor: 0xf0c96c,
    trimEmissive: 0x6b4f18,
    sealGold: 0xf4cf72,
    sealCyan: 0x7ae8ff,
    shaftColor: 0xffe6a6,
    pyreflyTheme: 'title',
  },
};

export function victorySkyPresetForChapter(chapterId: string, isFfx2: boolean): SpiraSkyPreset {
  if (isFfx2 || chapterId === 'ffx2-bahamut' || chapterId === 'exp-yrp-3d') return 'bevelle-vault';
  return skyPresetForChapter(chapterId);
}

function biomeForChapter(chapterId: string, isFfx2: boolean): SpiraLookBiome {
  if (isFfx2 || chapterId === 'ffx2-bahamut' || chapterId === 'exp-yrp-3d') return 'bevelle';
  if (chapterId === 'evrae-airship') return 'fahrenheit';
  if (chapterId === 'seymour-flux') return 'gagazet';
  if (chapterId === 'yunalesca') return 'zanarkand';
  if (chapterId === 'braskas-final-aeon') return 'dreams-end';
  return 'macalania';
}

export class Victory3dBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(34, 16 / 9, 0.15, 360);
  readonly heroIds: readonly SpiraHdHeroId[];
  readonly gullwingIds: readonly VictoryGullwingId[];
  readonly gullwingDressFolders: Readonly<Record<VictoryGullwingId, string>>;

  private readonly sky: SpiraSkyDomeHandle;
  private readonly studioEnv: SpiraStudioEnv;
  private readonly pyreflies: SpiraPyreflies;
  private readonly shafts: VolumetricShaftsHandle;
  private readonly shadows: SpiraContactShadows;
  private readonly sealMat: ShaderMaterial;
  private readonly crystalMonument = new Group();
  private readonly crystalRings: Array<{ mesh: Mesh; rx: number; ry: number; rz: number }> = [];
  private readonly crystalShards: Array<{ mesh: Mesh; angle: number; radius: number; height: number; speed: number }> = [];
  private readonly crystalCore: Mesh;
  private readonly crystalShell: Mesh;
  private readonly partyRigs: VictoryActorRig[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Array<{ dispose(): void }> = [];
  private readonly lights: Array<{ dispose(): void }> = [];
  private readonly heroLight: PointLight;
  private readonly silent: boolean;

  private clock = 0;
  private disposed = false;

  constructor(opts: Victory3dBackdropOptions) {
    const isFfx2 = opts.game === 'ffx2';
    this.silent = opts.silent === true;
    const lowEffects = opts.lowEffects === true;
    const effectiveMembers = opts.finalActiveIds && opts.finalActiveIds.length > 0 ? opts.finalActiveIds : opts.memberIds;
    this.heroIds = resolveVictoryHeroIds(opts.game, effectiveMembers);
    this.gullwingIds = resolveVictoryGullwingIds(opts.game, effectiveMembers);
    this.gullwingDressFolders = resolveChapterGullwingDresspheres(undefined, opts.finalDresspheres);

    const biome = biomeForChapter(opts.chapterId, isFfx2);
    const daisSpec = VICTORY_BIOME_DAIS[biome];
    const preset = victorySkyPresetForChapter(opts.chapterId, isFfx2);
    const skyTheme = SPIRA_SKY_THEMES[preset];
    const bgCol = new Color(skyTheme.mid);
    this.scene.background = bgCol;
    this.scene.fog = new Fog(bgCol, 14, 95);

    // 1. Biome-matched 2K Panorama Sky Dome + HDR Studio Reflection IBL + PCFShadowMap Verification
    this.sky = createSpiraSkyDome(preset, 200);
    this.studioEnv = new SpiraStudioEnv(biome);
    const origSkyRender = this.sky.mesh.onBeforeRender;
    this.sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
      origSkyRender.call(this.sky.mesh, renderer, scene, camera, geometry, material, batch);
      if (!renderer.shadowMap.enabled || renderer.shadowMap.type !== PCFShadowMap) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFShadowMap;
      }
      if (!this.studioEnv.ready) this.studioEnv.build(renderer, scene, camera);
    };
    this.scene.add(this.sky.mesh);

    // 2. Calibrated Golden-Sapphire 2026 Celebration Studio Lighting + 2048x2048 PCFShadowMap Soft Shadows
    const keyLight = new DirectionalLight(isFfx2 ? 0xf6ecff : 0xfff4de, this.silent ? 2.05 : 2.48);
    keyLight.position.set(-4.0, 8.2, 6.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
    keyLight.shadow.camera.near = 2.0;
    keyLight.shadow.camera.far = 22.0;
    keyLight.shadow.camera.left = -3.4;
    keyLight.shadow.camera.right = 3.4;
    keyLight.shadow.camera.top = 3.6;
    keyLight.shadow.camera.bottom = -2.4;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    keyLight.shadow.radius = 2.8;
    keyLight.target.position.set(DAIS_X, 0.9, DAIS_Z);
    keyLight.shadow.camera.updateProjectionMatrix();

    const rimSapphire = new DirectionalLight(isFfx2 ? 0xe0b0ff : 0x76e0ff, this.silent ? 1.55 : 1.92);
    rimSapphire.position.set(6.2, 5.2, -5.8);
    rimSapphire.target.position.set(DAIS_X, 1.0, DAIS_Z);

    const rimGold = new DirectionalLight(isFfx2 ? 0xffa8dc : 0xffd276, this.silent ? 1.25 : 1.62);
    rimGold.position.set(-4.8, 4.4, -5.0);
    rimGold.target.position.set(DAIS_X, 1.0, DAIS_Z);

    const portraitFill = new DirectionalLight(0xd2e8ff, 0.72);
    portraitFill.position.set(1.8, 2.2, 6.2);

    const hemi = new HemisphereLight(isFfx2 ? 0x9b8ce0 : 0x9ad4ff, isFfx2 ? 0x1b112c : 0x16223e, 0.68);

    this.heroLight = new PointLight(isFfx2 ? 0xe0b4ff : 0xffe296, this.silent ? 1.5 : 2.1, 12, 1.35);
    this.heroLight.position.set(DAIS_X, 2.45, DAIS_Z + 1.15);

    this.scene.add(
      keyLight,
      keyLight.target,
      rimSapphire,
      rimSapphire.target,
      rimGold,
      rimGold.target,
      portraitFill,
      hemi,
      this.heroLight,
    );
    this.lights.push(keyLight, rimSapphire, rimGold, portraitFill, hemi, this.heroLight);

    // 3. Real 1K PBR Biome-Matched Sanctuary Pedestal Dais + Animated Fayth Seal + Contact Shadows
    const daisGeo = new CylinderGeometry(2.55, 2.95, 0.24, 64);
    const daisPbr = createSpiraPbrMaterial(daisSpec.pack, {
      repeatX: 2.5,
      repeatY: 2.5,
      normalScale: daisSpec.normalScale,
      roughness: daisSpec.roughness,
      metalness: daisSpec.metalness,
      envMapIntensity: daisSpec.envMapIntensity,
      color: daisSpec.color,
    });
    const dais = new Mesh(daisGeo, daisPbr.material);
    dais.name = `victory-pbr-dais:${biome}`;
    dais.position.set(DAIS_X, -0.12, DAIS_Z);
    dais.receiveShadow = true;
    this.scene.add(dais);
    this.geometries.push(daisGeo);
    this.materials.push(daisPbr);

    const trimGeo = new TorusGeometry(2.55, 0.042, 14, 72);
    const trimMat = new MeshStandardMaterial({
      color: daisSpec.trimColor,
      roughness: 0.22,
      metalness: 0.88,
      envMapIntensity: 1.12,
      emissive: new Color(daisSpec.trimEmissive),
      emissiveIntensity: 0.45,
    });
    const trim = new Mesh(trimGeo, trimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.set(DAIS_X, 0.0, DAIS_Z);
    trim.receiveShadow = true;
    this.scene.add(trim);
    this.geometries.push(trimGeo);
    this.materials.push(trimMat);

    const sealGeo = new PlaneGeometry(5.0, 5.0);
    this.sealMat = new ShaderMaterial({
      vertexShader: DAIS_SEAL_VERT,
      fragmentShader: DAIS_SEAL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uGold: { value: new Color(daisSpec.sealGold) },
        uCyan: { value: new Color(daisSpec.sealCyan) },
      },
    });
    const seal = new Mesh(sealGeo, this.sealMat);
    seal.rotation.x = -Math.PI / 2;
    seal.position.set(DAIS_X, 0.015, DAIS_Z);
    this.scene.add(seal);
    this.geometries.push(sealGeo);
    this.materials.push(this.sealMat);

    this.shadows = new SpiraContactShadows(0.018, 0.55);
    this.scene.add(this.shadows.group);

    // 4. Glowing 3D Fayth Crystal Sphere Monument (shown immediately & permanently for FFX-2/fallbacks)
    this.crystalMonument.name = 'victory-fayth-crystal-monument';
    this.crystalMonument.position.set(DAIS_X, 1.32, DAIS_Z);

    const coreGeo = new SphereGeometry(0.36, 28, 22);
    const coreMat = new MeshBasicMaterial({
      color: isFfx2 ? 0xf5d6ff : 0xfff0be,
      transparent: true,
      opacity: 0.90,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.crystalCore = new Mesh(coreGeo, coreMat);
    this.crystalMonument.add(this.crystalCore);

    const shellGeo = new IcosahedronGeometry(0.66, 2);
    const shellMat = new MeshBasicMaterial({
      color: isFfx2 ? 0xbd9eff : 0x7ee8ff,
      transparent: true,
      opacity: 0.36,
      wireframe: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.crystalShell = new Mesh(shellGeo, shellMat);
    this.crystalMonument.add(this.crystalShell);
    this.geometries.push(coreGeo, shellGeo);
    this.materials.push(coreMat, shellMat);

    const ringSpecs = [
      { r: 0.88, tube: 0.020, col: isFfx2 ? 0xffa8db : 0xf5cf72, rx: 0.36, ry: 0.55, rz: 0.18 },
      { r: 1.08, tube: 0.016, col: isFfx2 ? 0x9cc8ff : 0x7ee8ff, rx: -0.45, ry: -0.35, rz: 0.42 },
      { r: 1.28, tube: 0.014, col: 0xfff2cc, rx: 0.22, ry: -0.62, rz: -0.25 },
    ];
    for (const rs of ringSpecs) {
      const rGeo = new TorusGeometry(rs.r, rs.tube, 10, 64);
      const rMat = new MeshBasicMaterial({
        color: rs.col,
        transparent: true,
        opacity: 0.68,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const rMesh = new Mesh(rGeo, rMat);
      rMesh.rotation.set(rs.rx * 2.2, rs.ry, rs.rz);
      this.crystalMonument.add(rMesh);
      this.crystalRings.push({ mesh: rMesh, rx: rs.rx, ry: rs.ry, rz: rs.rz });
      this.geometries.push(rGeo);
      this.materials.push(rMat);
    }

    const shardGeo = new OctahedronGeometry(0.11, 0);
    const shardMatA = new MeshBasicMaterial({
      color: isFfx2 ? 0xffbce6 : 0xffe494,
      transparent: true,
      opacity: 0.86,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const shardMatB = new MeshBasicMaterial({
      color: isFfx2 ? 0xb4c8ff : 0x84ecff,
      transparent: true,
      opacity: 0.82,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.geometries.push(shardGeo);
    this.materials.push(shardMatA, shardMatB);

    for (let i = 0; i < 12; i++) {
      const m = new Mesh(shardGeo, i % 2 === 0 ? shardMatA : shardMatB);
      const s = 0.65 + (i % 3) * 0.28;
      m.scale.set(s * 0.65, s * 1.35, s * 0.65);
      this.crystalMonument.add(m);
      this.crystalShards.push({
        mesh: m,
        angle: (i / 12) * Math.PI * 2,
        radius: 0.95 + (i % 4) * 0.24,
        height: ((i % 5) - 2) * 0.24,
        speed: i % 2 === 0 ? 0.65 : -0.52,
      });
    }
    this.scene.add(this.crystalMonument);

    // 5. Biome-Matched Volumetric Light Shafts + Rising Sending Pyreflies
    this.shafts = createVolumetricShafts(daisSpec.shaftColor, [
      { pos: [DAIS_X - 0.5, -0.3, DAIS_Z - 1.4], radius: 1.9, height: 8.5, tiltZ: -0.18, opacity: this.silent ? 0.065 : 0.11 },
      { pos: [DAIS_X + 0.9, -0.3, DAIS_Z - 1.8], radius: 2.3, height: 9.2, tiltZ: -0.24, opacity: this.silent ? 0.055 : 0.095 },
    ]);
    this.scene.add(this.shafts.group);

    this.pyreflies = new SpiraPyreflies({
      theme: daisSpec.pyreflyTheme,
      count: lowEffects ? 90 : 210,
      radius: 8.5,
      height: 7.5,
      minY: -0.25,
      center: [DAIS_X, 0, DAIS_Z],
      sizeScale: 1.15,
    });
    this.pyreflies.setIntensity(this.silent ? 0.65 : 1.12, this.silent ? 0.85 : 1.18);
    this.pyreflies.setVortex(DAIS_X, 1.35, DAIS_Z, this.silent ? 0.32 : 0.62);
    this.scene.add(this.pyreflies.points);

    // Camera framed so the dais, all 3 Guardians & crystal monument sit 100% unclipped inside the open right window (57%..96%)
    this.camera.position.set(-1.54, 1.66, 7.45);
    this.camera.lookAt(-1.48, 1.06, -0.08);

    // 6. Stream the victorious FFX HD party trio OR FFX-2 Gullwings trio concurrently
    if (typeof fetch === 'function') {
      if (this.heroIds.length > 0) {
        void this.streamPartyTrio(biome).catch(() => undefined);
      } else if (this.gullwingIds.length > 0) {
        void this.streamGullwingsTrio(biome).catch(() => undefined);
      }
    }
  }

  private async streamPartyTrio(biome: SpiraLookBiome): Promise<void> {
    const loader = new GLTFLoader();
    const base = spiraBaseUrl();
    const loaded = await Promise.all(
      this.heroIds.map(async (id, idx) => ({
        id,
        idx,
        model: await loadSpiraHdActor(id, base, biome, loader),
      })),
    );
    if (this.disposed) {
      for (const item of loaded) item.model?.dispose();
      return;
    }

    let placedCount = 0;
    for (const item of loaded) {
      if (!item.model) continue;
      const slot = TRIO_SLOTS[Math.min(item.idx, TRIO_SLOTS.length - 1)]!;
      item.model.root.position.set(slot.x, 0, slot.z);
      item.model.setYaw(slot.yaw);
      // Guarantee every visible celebration hero & weapon mesh casts and receives real soft shadows
      item.model.root.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh && m.visible) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      // Enter FFX authentic victory celebration -> victory_loop cycle (or calm idle when silent)
      item.model.notePose(this.silent ? 'idle' : 'victory', false, false, true, 1);
      item.model.update(item.idx * 0.14, false);
      this.scene.add(item.model.root);
      const model: SpiraHdActorModel = item.model;
      this.partyRigs.push({
        id: item.id,
        root: model.root,
        slot,
        update: (dt, frozen) => model.update(dt, frozen),
        dispose: () => model.dispose(),
      });
      placedCount++;
    }

    // Once the live FFX heroes step onto the dais, yield center stage by hiding the fallback crystal monument
    if (placedCount > 0) {
      this.crystalMonument.visible = false;
    }
  }

  private async streamGullwingsTrio(biome: SpiraLookBiome): Promise<void> {
    const loader = new GLTFLoader();
    const base = spiraBaseUrl();
    const loaded = await Promise.all(
      this.gullwingIds.map(async (id, idx) => {
        const dressFolder = this.gullwingDressFolders[id];
        const glbPath = resolveVictoryGullwingGlbPath(id, dressFolder);
        const bytes = await fetchGlb(`${base}${glbPath}`);
        if (!bytes || this.disposed) return { id, idx, parsed: null };
        try {
          const gltf = await loader.parseAsync(bytes, '');
          return { id, idx, parsed: { scene: gltf.scene, animations: gltf.animations } };
        } catch (err) {
          console.warn(`[victory-3d] failed to parse ${glbPath}:`, err);
          return { id, idx, parsed: null };
        }
      }),
    );
    if (this.disposed) {
      for (const item of loaded) {
        if (item.parsed) disposeVictoryObjectTree(item.parsed.scene);
      }
      return;
    }

    let placedCount = 0;
    for (const item of loaded) {
      if (!item.parsed) continue;
      const spec = GULLWING_VICTORY_SPECS[item.id];
      const slot = this.silent ? { ...spec.slot, yaw: spec.silentYaw } : spec.slot;
      const rig = this.buildGullwingVictoryRig(item.id, spec, item.parsed.scene, item.parsed.animations, biome, slot, item.idx);
      this.scene.add(rig.root);
      this.partyRigs.push(rig);
      placedCount++;
    }

    if (placedCount > 0) {
      this.crystalMonument.visible = false;
    }
  }

  private buildGullwingVictoryRig(
    id: VictoryGullwingId,
    spec: GullwingVictorySpec,
    bodyScene: Object3D,
    animations: readonly AnimationClip[],
    biome: SpiraLookBiome,
    slot: (typeof TRIO_SLOTS)[number],
    idx: number,
  ): VictoryActorRig {
    const clonedMaterials: Array<{ dispose(): void }> = [];
    const weaponMeshes: Mesh[] = [];

    bodyScene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const isWeapon = isEmbeddedWeaponMesh(mesh);
      if (isWeapon) weaponMeshes.push(mesh);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const cloned = rawMats.map((m) => {
        const cm = m.clone();
        const std = cm as MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.side = DoubleSide;
          if (std.map) std.map.anisotropy = 8;
          if (std.normalMap) std.normalMap.anisotropy = 8;
          if (std.roughnessMap) std.roughnessMap.anisotropy = 8;
          if (std.metalnessMap) std.metalnessMap.anisotropy = 8;
          std.roughness = isWeapon ? 0.26 : Math.max(0.88, std.roughness || 0.92);
          std.metalness = isWeapon ? 0.78 : 0.0;
          if (std.map && !isWeapon) {
            std.emissive.setRGB(0.06, 0.06, 0.06);
            std.emissiveMap = std.map;
            std.emissiveIntensity = 1.0;
          }
          const skinBoost = !isWeapon && /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
          const surface: SpiraMaterialSurface | undefined = isWeapon
            ? 'weapon'
            : (!skinBoost && /cloth|alpha|double/i.test(std.name || '') ? 'cloth' : undefined);
          patchSpiraPbr(std, { biome, role: 'hero', ...(surface ? { surface } : {}), skinBoost, hasAuthoredPbr: false });
          clonedMaterials.push(std);
        } else {
          clonedMaterials.push(cm);
        }
        return cm;
      });
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]!;
    });

    const clips = new Map<string, AnimationClip>();
    for (const c of animations) clips.set(c.name, c);

    const mixer = animations.length > 0 ? new AnimationMixer(bodyScene) : null;
    let activeAction: AnimationAction | null = null;
    const playClip = (clip: AnimationClip | null, loop: boolean, fade = 0): void => {
      if (!mixer || !clip) return;
      const next = mixer.clipAction(clip);
      next.reset();
      next.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
      next.clampWhenFinished = !loop;
      next.setEffectiveWeight(1);
      next.setEffectiveTimeScale(1);
      if (activeAction && activeAction !== next && fade > 0) {
        activeAction.fadeOut(fade);
        next.fadeIn(fade);
      } else if (activeAction && activeAction !== next) {
        activeAction.stop();
      }
      next.play();
      activeAction = next;
    };

    // Pose directly in the target stance (respectful idle when silent, or settled `WIN_01` hold
    // on celebratory chapters) BEFORE measuring `computePosedBox` so root-bone XZ drift is cancelled
    // cleanly, standing height is exact, and both boots ground squarely on y = 0.
    const chosenName = selectVictoryGullwingClip(id, this.silent, animations.map((c) => c.name));
    const stanceClip = chosenName ? (clips.get(chosenName) ?? null) : null;
    if (mixer && stanceClip) {
      playClip(stanceClip, true, 0);
      mixer.update(0.12 + idx * 0.14);
    }

    for (const wm of weaponMeshes) wm.visible = false;
    const box = computePosedBox(bodyScene);
    for (const wm of weaponMeshes) wm.visible = true;

    const root = new Group();
    root.name = `victory-gullwing:${id}`;
    const yawGroup = new Group();
    const fitGroup = new Group();
    if (!box.isEmpty()) {
      const size = box.getSize(new Vector3());
      const center = box.getCenter(new Vector3());
      const scale = spec.height / Math.max(size.y, 0.1);
      bodyScene.position.set(-center.x, -box.min.y, -center.z);
      fitGroup.scale.setScalar(scale);
    }
    fitGroup.add(bodyScene);
    yawGroup.rotation.y = slot.yaw;
    yawGroup.add(fitGroup);
    root.position.set(slot.x, 0, slot.z);
    root.add(yawGroup);

    return {
      id: `gullwing-${id}`,
      root,
      slot,
      update: (dt, frozen) => {
        if (mixer && !frozen) mixer.update(dt);
      },
      dispose: () => {
        mixer?.stopAllAction();
        disposeVictoryObjectTree(root, clonedMaterials);
      },
    };
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (!reducedMotion) {
      this.clock += step;
    }

    updateBrotherhoodWater(this.clock);
    this.sky.update(this.clock);
    this.shafts.update(this.clock);
    this.pyreflies.update(this.clock);
    this.sealMat.uniforms['uTime']!.value = this.clock;

    // Gentle celebratory studio light shimmer
    const shimmer = 1 + Math.sin(this.clock * 2.1) * 0.08;
    this.heroLight.intensity = (this.silent ? 1.5 : 2.1) * shimmer;

    // Animate fallback Fayth Crystal Sphere Monument when visible
    if (this.crystalMonument.visible) {
      const hover = Math.sin(this.clock * 1.4) * 0.07;
      this.crystalMonument.position.y = 1.32 + hover;
      const pulse = 0.94 + Math.sin(this.clock * 2.4) * 0.07;
      this.crystalCore.scale.setScalar(pulse);
      if (!reducedMotion) {
        this.crystalShell.rotation.y = this.clock * 0.42;
        this.crystalShell.rotation.x = this.clock * 0.24;
        for (const r of this.crystalRings) {
          r.mesh.rotation.x += step * r.rx;
          r.mesh.rotation.y += step * r.ry;
          r.mesh.rotation.z += step * r.rz;
        }
        for (const s of this.crystalShards) {
          const a = s.angle + this.clock * s.speed;
          s.mesh.position.set(
            Math.cos(a) * s.radius,
            s.height + Math.sin(this.clock * 1.8 + s.angle) * 0.12,
            Math.sin(a) * s.radius,
          );
          s.mesh.rotation.y = -a;
          s.mesh.rotation.z += step * 1.6;
        }
      }
      this.shadows.beginFrame();
      this.shadows.sync('fayth-monument', DAIS_X, 0.9, DAIS_Z, 0.92, 0.72);
      this.shadows.endFrame();
    } else {
      this.shadows.beginFrame();
      for (const h of this.partyRigs) {
        h.update(reducedMotion ? 0 : step, reducedMotion);
        this.shadows.sync(h.id, h.slot.x, 0, h.slot.z, h.slot.shadowRadius, 1.0);
      }
      this.shadows.endFrame();
    }

    // Smooth opening victory dolly settle into calm celebratory breathing inside the open right 57%..96% frame
    const introU = reducedMotion ? 1 : Math.min(1, this.clock / 1.45);
    const introEase = 1 - Math.pow(1 - introU, 3);
    const swayX = reducedMotion ? 0 : Math.sin(this.clock * 0.32) * 0.08;
    const swayY = reducedMotion ? 0 : Math.cos(this.clock * 0.24) * 0.035;

    this.camera.position.set(
      -1.48 + (1 - introEase) * -0.08 + swayX,
      1.46 + (1 - introEase) * 0.22 + swayY,
      6.85 + (1 - introEase) * 0.60,
    );
    this.camera.lookAt(-1.48 + swayX * 0.35, 1.04 + swayY * 0.2, -0.08);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const h of this.partyRigs) h.dispose();
    this.partyRigs.length = 0;
    this.shadows.dispose();
    this.pyreflies.dispose();
    this.shafts.dispose();
    this.studioEnv.dispose();
    this.sky.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const l of this.lights) l.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.lights.length = 0;
    this.scene.clear();
  }
}

/**
 * Mount the Live 3D Victory Celebration Stage for Flagship 3D chapters when a WebGL renderer
 * is available and Classic 2D mode is not forced. Returns `null` on defeat, non-flagship
 * chapters, or headless test doubles without a renderer.
 */
export function mountVictory3dBackdrop(
  app: App | undefined,
  chapterId: string,
  victory: boolean,
  silent: boolean,
  chapter: Chapter | undefined,
  partySnapshot?: VictoryPartySnapshot,
): Victory3dHandle | null {
  const flowSnapshot = takeVictoryPartySnapshot(chapterId);
  const hasRenderer = Boolean((app as { renderer?: unknown } | undefined)?.renderer);
  const supportedChapter = FLAGSHIP_3D_SET.has(chapterId) || chapterId === 'exp-yrp-3d';
  if (!victory || !hasRenderer || typeof document === 'undefined' || !supportedChapter || classic2dForced()) {
    return null;
  }

  const build = chapter?.buildRef;
  const game = chapter?.game ?? build?.game ?? 'ffx';
  const activeSlots = build && 'activeSlots' in build && Array.isArray(build.activeSlots) ? build.activeSlots : null;
  const memberIds = activeSlots && activeSlots.length > 0
    ? activeSlots.slice(0, 3)
    : (build?.members.slice(0, 3).map((m) => m.id) ?? []);
  const finalActiveIds = partySnapshot?.finalActiveIds ?? flowSnapshot?.finalActiveIds;
  const mergedDresspheres: Record<string, string> = {
    ...(flowSnapshot?.finalDresspheres ?? {}),
    ...(partySnapshot?.finalDresspheres ?? {}),
  };
  const finalDresspheres = game === 'ffx2' ? resolveChapterGullwingDresspheres(chapter, mergedDresspheres) : undefined;

  try {
    const backdrop = new Victory3dBackdrop({
      chapterId,
      game,
      memberIds,
      ...(finalActiveIds && finalActiveIds.length > 0 ? { finalActiveIds } : {}),
      ...(finalDresspheres ? { finalDresspheres } : {}),
      silent,
      lowEffects: readSetting('lowEffects') === true,
    });
    const onResize = (): void => {
      backdrop.resize(window.innerWidth || 1280, window.innerHeight || 720);
    };
    onResize();

    app!.renderer.applyPalette({
      name: 'spira-victory-3d',
      filmic: true,
      exposure: silent ? 0.98 : 1.04,
      saturation: silent ? 0.96 : 1.06,
      bloomThreshold: 1.12,
      bloomStrength: silent ? 0.18 : 0.22,
      bloomRadius: 0.58,
      vignette: 0.22,
      vignetteRadius: 0.86,
      grain: 0.005,
      tiltMaxBlur: 0,
      anamorphic: silent ? 0.14 : 0.24,
      anamorphicTint: game === 'ffx2' ? [0.94, 0.78, 1.0] : [1.0, 0.92, 0.76],
    });
    window.addEventListener('resize', onResize, { passive: true });
    return {
      backdrop,
      dispose(): void {
        window.removeEventListener('resize', onResize);
        backdrop.dispose();
      },
    };
  } catch {
    return null;
  }
}
