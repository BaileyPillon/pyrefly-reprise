/**
 * Authentic Square Enix FFX HD Party Hero, Weapon & Aeon Renderer
 * (`src/engine/spira3d/SpiraHdPartySkin.ts`).
 *
 * Replaces AI-generated party models (`models-exp/lake/`) in all Flagship 3D battles and
 * 3D cutscenes with remastered Square Enix FFX HD Remaster geometry (Curved Phong 1:4
 * subdivision + 4x CUDA Real-ESRGAN WebP PBR + all 26 original FFX battle animations),
 * attaching each hero's real FFX HD weapon directly onto its skeleton hand bone.
 */

import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  Color,
  DoubleSide,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PaintedActor } from '../PaintedActor.ts';
import { paceRate } from '../pace.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { hidePaintedFigure, internalsOf, requestedPose, type PaintedInternals } from '../lake3d/skin.ts';
import type { BeatListener } from '../lake3d/beats.ts';
import {
  patchBrotherhoodWater,
  patchSpiraPbr,
  type SpiraLookBiome,
  type SpiraMaterialSurface,
} from './SpiraCharacterLook.ts';
import { computePosedBox } from './Spira3dStage.ts';

export type SpiraHdHeroId = 'tidus' | 'yuna' | 'auron' | 'kimahri' | 'wakka' | 'lulu' | 'rikku';
export type SpiraHdAeonId = 'valefor' | 'ifrit' | 'ixion' | 'shiva';
export type SpiraHdFoeId = 'wendigo' | 'lake-guardian-a' | 'lake-guardian-b';
export type SpiraHdActorId = SpiraHdHeroId | SpiraHdAeonId | SpiraHdFoeId;

export const SPIRA_HD_HEROES: readonly SpiraHdHeroId[] = ['tidus', 'yuna', 'auron', 'kimahri', 'wakka', 'lulu', 'rikku'];
export const SPIRA_HD_AEONS: readonly SpiraHdAeonId[] = ['valefor', 'ifrit', 'ixion', 'shiva'];
export const SPIRA_HD_FOES: readonly SpiraHdFoeId[] = ['wendigo', 'lake-guardian-a', 'lake-guardian-b'];
export const SPIRA_HD_CAST: readonly SpiraHdActorId[] = [...SPIRA_HD_HEROES, ...SPIRA_HD_AEONS];

const SPIRA_HD_FILE: Readonly<Partial<Record<SpiraHdActorId, string>>> = {
  'lake-guardian-a': 'guado-guardian.glb',
  'lake-guardian-b': 'guado-guardian.glb',
};

/** Canon battlefield heights (metres, measured on posed body without weapons so spears/staves never shrink the hero). */
export const SPIRA_HD_HEIGHT: Readonly<Record<SpiraHdActorId, number>> = {
  tidus: 1.75,
  yuna: 1.61,
  auron: 1.82,
  kimahri: 2.04,
  wakka: 1.88,
  lulu: 1.66,
  rikku: 1.58,
  valefor: 2.85,
  ifrit: 2.75,
  ixion: 2.45,
  shiva: 1.98,
  wendigo: 2.71,
  'lake-guardian-a': 1.89,
  'lake-guardian-b': 1.89,
};

interface WeaponAttachSpec {
  readonly file: string;
  readonly attachNode: string;
  readonly quat: readonly [number, number, number, number];
}

/** Exact skeleton hand-bone attachments from FFX HD Remaster `weapons.json`. */
export const SPIRA_HD_WEAPONS: Readonly<Record<SpiraHdHeroId, WeaponAttachSpec>> = {
  tidus: { file: 'tidus-weapon.glb', attachNode: 'SkeletonNode_50', quat: [1, 0, 0, 0] },
  yuna: { file: 'yuna-weapon.glb', attachNode: 'SkeletonNode_24', quat: [1, 0, 0, 0] },
  // Auron's right arm rests in his sling; he famously wields his Katana in his LEFT hand (`l_weapon` = SkeletonNode_88)!
  auron: { file: 'auron-weapon.glb', attachNode: 'SkeletonNode_88', quat: [1, 0, 0, 0] },
  kimahri: { file: 'kimahri-weapon.glb', attachNode: 'SkeletonNode_36', quat: [1, 0, 0, 0] },
  wakka: { file: 'wakka-weapon.glb', attachNode: 'SkeletonNode_50', quat: [1, 0, 0, 0] },
  lulu: { file: 'lulu-weapon.glb', attachNode: 'SkeletonNode_121', quat: [1, 0, 0, 0] },
  rikku: { file: 'rikku-weapon.glb', attachNode: 'SkeletonNode_22', quat: [1, 0, 0, 0] },
};

const SPIRA_HD_DIR = 'models-exp/spira-hd';
const STONE_TINT = new Color(0.58, 0.58, 0.65);
const CAST_GLOW_HERO = new Color(0xbce6ff);
const CAST_GLOW_AEON = new Color(0xffe8b5);

interface MatRecord {
  readonly mat: MeshStandardMaterial;
  readonly baseColor: Color;
  readonly baseEmissive: Color;
  readonly baseEmissiveI: number;
  readonly hadEmissiveMap: boolean;
}

function isHeroId(id: string): id is SpiraHdHeroId {
  return (SPIRA_HD_HEROES as readonly string[]).includes(id);
}

function isAeonId(id: string): id is SpiraHdAeonId {
  return (SPIRA_HD_AEONS as readonly string[]).includes(id);
}

function isFoeId(id: string): id is SpiraHdFoeId {
  return (SPIRA_HD_FOES as readonly string[]).includes(id);
}

/** Prepare matte-filmic character/Aeon materials & metallic weapon materials with real shadow casting. */
function prepareSpiraHdMaterials(
  root: Object3D,
  biome: SpiraLookBiome,
  role: 'hero' | 'boss',
  isWeapon: boolean,
  records: MatRecord[],
  isBrotherhood = false,
  isPlushWeapon = false,
): void {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // Hide unkeyed FFX cloth-sim ribbon strips (e.g. Rikku's `cloth_ribbon1`) that stick rigid into the air without Havok cloth sim
    if (rawMats.every((m) => /cloth_ribbon/i.test(m?.name || ''))) {
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      return;
    }
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = rawMats;
    const cloned = mats.map((m) => {
      const cm = m.clone();
      const std = cm as MeshStandardMaterial;
      if (std.isMeshStandardMaterial) {
        std.side = DoubleSide;
        if (std.map) std.map.anisotropy = 8;
        if (std.normalMap) std.normalMap.anisotropy = 8;
        if (std.roughnessMap) std.roughnessMap.anisotropy = 8;
        if (std.metalnessMap) std.metalnessMap.anisotropy = 8;
        if (std.emissiveMap) std.emissiveMap.anisotropy = 8;
        const hadEmissiveMap = Boolean(std.emissiveMap);
        const isWeaponClothTrim = isWeapon && /cloth|tassel/i.test(std.name || '');
        if (hadEmissiveMap) {
          std.emissive.setRGB(1, 1, 1);
          std.emissiveIntensity =
            isWeapon && !isPlushWeapon && !isWeaponClothTrim
              ? (isBrotherhood ? 1.50 : 1.40)
              : 1.05;
        }
        if (isBrotherhood && !isWeaponClothTrim && !std.roughnessMap) {
          std.roughness = Math.min(std.roughness, 0.26);
        }
        const skinBoost = !isWeapon && /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
        const surface: SpiraMaterialSurface | undefined = isWeapon
          ? (isPlushWeapon || isWeaponClothTrim ? 'cloth' : 'weapon')
          : undefined;
        patchSpiraPbr(std, { biome, role, ...(surface ? { surface } : {}), skinBoost, hasAuthoredPbr: true });
        if (isBrotherhood && !isWeaponClothTrim) patchBrotherhoodWater(std);
        records.push({
          mat: std,
          baseColor: std.color.clone(),
          baseEmissive: std.emissive.clone(),
          baseEmissiveI: std.emissiveIntensity,
          hadEmissiveMap,
        });
      }
      return cm;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]!;
  });
}

/** Single rigged Square Enix FFX HD Hero (with hand-attached weapon) or Aeon instance. */
export class SpiraHdActorModel {
  readonly root = new Group();
  private readonly yawGroup = new Group();
  private readonly fitGroup = new Group();
  private readonly mixer: AnimationMixer | null;
  private readonly clips = new Map<string, AnimationClip>();
  private readonly actions = new Map<string, AnimationAction>();
  private readonly materials: MatRecord[] = [];
  private readonly bodyHeight: number;
  private current: AnimationAction | null = null;
  private currentName: string | null = null;
  private busy = false;
  private down = false;
  private celebrating = false;
  private castHold = false;
  private stance: 'down' | 'up' = 'down';
  private sleeping = false;
  private lastPose = 'idle';
  private disposed = false;

  constructor(
    readonly id: SpiraHdActorId,
    bodyScene: Object3D,
    clips: readonly AnimationClip[],
    weaponScene: Object3D | null,
    biome: SpiraLookBiome,
  ) {
    this.root.name = `spira-hd:${id}`;
    const role = isAeonId(id) || isFoeId(id) ? 'boss' : 'hero';
    prepareSpiraHdMaterials(bodyScene, biome, role, false, this.materials);

    if (clips.length > 0) {
      this.mixer = new AnimationMixer(bodyScene);
      for (const c of clips) this.clips.set(c.name, c);
      this.mixer.addEventListener('finished', () => {
        if (this.disposed) return;
        if (this.down) {
          const hold = this.pickClip(['ko_hold']);
          if (hold && this.currentName !== hold) this.playClip(hold, true, 0.14);
          return;
        }
        if (this.celebrating) {
          const vLoop = this.pickClip(['victory_loop']);
          if (vLoop && this.currentName !== vLoop) this.playClip(vLoop, true, 0.18);
          return;
        }
        if (this.castHold) {
          const cHold = this.pickClip(['cast_hold', 'cast2_hold']);
          if (cHold && this.currentName !== cHold) this.playClip(cHold, true, 0.14);
          return;
        }
        this.busy = false;
        this.playClip(this.pickIdle(), true, 0.22);
      });
      this.playClip(this.pickIdle(), true, 0);
      this.mixer.update(0.1);
    } else {
      this.mixer = null;
    }

    // Measure posed body BEFORE attaching weapon so tall spears/staves never distort hero height!
    const box = computePosedBox(bodyScene);
    let measuredH = 1.75;
    if (!box.isEmpty()) {
      const size = box.getSize(new Vector3());
      const center = box.getCenter(new Vector3());
      measuredH = Math.max(size.y, 0.1);
      bodyScene.position.set(-center.x, -box.min.y, -center.z);
    }
    this.bodyHeight = measuredH;
    this.fitTo(SPIRA_HD_HEIGHT[id]);

    // Mount authentic FFX HD weapon onto the exact skeleton hand bone
    if (weaponScene && isHeroId(id)) {
      const spec = SPIRA_HD_WEAPONS[id];
      prepareSpiraHdMaterials(weaponScene, biome, 'hero', true, this.materials, id === 'tidus', id === 'lulu');
      const bone = bodyScene.getObjectByName(spec.attachNode);
      if (bone) {
        weaponScene.quaternion.set(spec.quat[0], spec.quat[1], spec.quat[2], spec.quat[3]);
        bone.add(weaponScene);
      } else {
        bodyScene.add(weaponScene);
      }
    }

    this.fitGroup.add(bodyScene);
    this.yawGroup.add(this.fitGroup);
    this.root.add(this.yawGroup);
  }

  fitTo(targetHeight: number): void {
    const h = Number.isFinite(targetHeight) && targetHeight > 0.2 ? targetHeight : SPIRA_HD_HEIGHT[this.id];
    const s = h / Math.max(this.bodyHeight, 0.1);
    this.fitGroup.scale.setScalar(s);
  }

  setYaw(yaw: number): void {
    this.yawGroup.rotation.y = yaw;
  }

  private pickIdle(low = false): string | null {
    if (this.sleeping && this.clips.has('sleep')) return 'sleep';
    if (this.stance === 'up') {
      const up = this.pickClip(['idle_up', 'idle_up2']);
      if (up) return up;
    }
    if (low && this.clips.has('critical')) return 'critical';
    if (this.clips.has('idle')) return 'idle';
    for (const k of this.clips.keys()) {
      if (k.toLowerCase().includes('idle')) return k;
    }
    return this.clips.keys().next().value ?? null;
  }

  setStance(next: 'up' | 'down', rate = 1): void {
    if (this.down || this.stance === next) return;
    this.stance = next;
    const trans = this.pickClip(next === 'up' ? ['raise_arms', 'raise_arms2'] : ['lower_arms', 'lower_arms2']);
    if (trans) this.busy = this.playClip(trans, false, 0.14, rate);
    else this.playClip(this.pickIdle(), true, 0.2, 1);
  }

  setSleeping(asleep: boolean): void {
    if (this.down || this.sleeping === asleep) return;
    this.sleeping = asleep;
    if (asleep) {
      this.stance = 'down';
      this.busy = false;
      this.castHold = false;
    }
    this.playClip(this.pickIdle(), true, 0.2, 1);
  }

  private pickClip(candidates: readonly string[]): string | null {
    for (const c of candidates) {
      if (this.clips.has(c)) return c;
    }
    for (const c of candidates) {
      const low = c.toLowerCase();
      for (const k of this.clips.keys()) {
        if (k.toLowerCase().includes(low)) return k;
      }
    }
    return null;
  }

  private playClip(name: string | null, loop: boolean, fade = 0.15, rate = 1): boolean {
    if (!this.mixer || !name) return false;
    const clip = this.clips.get(name);
    if (!clip) return false;
    let action = this.actions.get(name);
    if (!action) {
      action = this.mixer.clipAction(clip);
      this.actions.set(name, action);
    }
    if (this.current === action && loop) {
      action.setEffectiveTimeScale(rate);
      return true;
    }
    action.reset();
    action.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.setEffectiveWeight(1);
    action.setEffectiveTimeScale(rate);
    if (this.current && this.current !== action && fade > 0) {
      this.current.fadeOut(fade);
      action.fadeIn(fade);
    } else if (this.current && this.current !== action) {
      this.current.stop();
    }
    action.play();
    this.current = action;
    this.currentName = name;
    return true;
  }

  noteOpen(kind: string, rate = 1): void {
    if (this.down) return;
    this.castHold = kind === 'cast';
    if (kind === 'cast') {
      const wind = this.pickClip(['cast_windup', 'cast2_windup', 'cast', 'skill_windup']);
      if (wind) this.busy = this.playClip(wind, false, 0.12, rate);
    } else if (kind === 'item') {
      const item = this.pickClip(['item_windup', 'item']);
      if (item) this.busy = this.playClip(item, false, 0.12, rate);
    } else if (kind === 'overdrive') {
      const od = this.pickClip(['attack3', 'attack2', 'skill', 'attack']);
      if (od) this.busy = this.playClip(od, false, 0.12, rate);
    } else if (kind === 'defend') {
      const def = this.pickClip(['defend_start', 'defend']);
      if (def) this.busy = this.playClip(def, false, 0.14, rate);
    } else {
      const atk = this.pickClip(['attack', 'attack2', 'skill']);
      if (atk) this.busy = this.playClip(atk, false, 0.1, rate);
    }
  }

  noteImpact(rate = 1): void {
    if (this.down) return;
    if (this.castHold) {
      this.castHold = false;
      const cast = this.pickClip(['cast', 'cast2']);
      if (cast) this.busy = this.playClip(cast, false, 0.1, rate);
    }
  }

  noteClose(): void {
    this.castHold = false;
  }

  notePose(pose: string, down: boolean, low: boolean, celebrating: boolean, rate = 1): void {
    if (down !== this.down) {
      this.down = down;
      this.busy = false;
      this.castHold = false;
      if (down) {
        const ko = this.pickClip(['ko', 'ko_hold']);
        if (ko) this.playClip(ko, false, 0.15, rate);
      } else {
        this.playClip(this.pickIdle(low), true, 0.22, 1);
      }
      this.lastPose = pose;
      return;
    }
    if (this.down) return;

    if (celebrating && !this.celebrating) {
      this.celebrating = true;
      this.busy = true;
      const vic = this.pickClip(['victory', 'victory_loop']);
      if (vic) this.playClip(vic, vic === 'victory_loop', 0.18, 1);
      return;
    }

    if (!this.busy && pose === 'hurt' && this.lastPose !== 'hurt') {
      const hurt = this.pickClip(['hurt', 'hurt2']);
      if (hurt) this.busy = this.playClip(hurt, false, 0.08, rate);
    } else if (!this.busy && !this.celebrating) {
      const wantIdle = this.pickIdle(low);
      if (wantIdle && this.currentName !== wantIdle) {
        this.playClip(wantIdle, true, 0.24, 1);
      }
    }
    this.lastPose = pose;
  }

  applyChannels(tint: Color, brightness: number, flashColor: Color, flashAmt: number, castGlow: number, desaturate: number, opacity: number): void {
    const fading = opacity < 0.99;
    for (const r of this.materials) {
      r.mat.color.copy(r.baseColor).multiply(tint).multiplyScalar(brightness);
      if (desaturate > 0.001) r.mat.color.lerp(STONE_TINT, Math.min(1, desaturate));

      if (flashAmt > 0.02) {
        r.mat.emissive.copy(flashColor);
        r.mat.emissiveIntensity = Math.min(0.85, flashAmt * 0.72);
      } else if (castGlow > 0.02 && !r.hadEmissiveMap) {
        r.mat.emissive.copy(isAeonId(this.id) ? CAST_GLOW_AEON : CAST_GLOW_HERO);
        r.mat.emissiveIntensity = castGlow * 0.24;
      } else {
        r.mat.emissive.copy(r.baseEmissive);
        r.mat.emissiveIntensity = r.baseEmissiveI;
      }

      r.mat.opacity = opacity;
      if (r.mat.transparent !== fading) {
        r.mat.transparent = fading;
        r.mat.needsUpdate = true;
      }
    }
  }

  update(dt: number, frozen = false): void {
    if (this.mixer && !frozen) this.mixer.update(dt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer?.stopAllAction();
    disposeSkeletonsUnder(this.root);
    for (const r of this.materials) r.mat.dispose();
    this.root.removeFromParent();
  }
}

async function parseGlb(loader: GLTFLoader, url: string): Promise<{ scene: Object3D; animations: AnimationClip[] } | null> {
  const bytes = await fetchGlb(url);
  if (!bytes) return null;
  try {
    const gltf = await loader.parseAsync(bytes, '');
    return { scene: gltf.scene, animations: gltf.animations };
  } catch (e) {
    console.warn(`[spira-hd] failed to parse ${url}:`, e);
    return null;
  }
}

/** Load one standalone FFX HD hero (with hand-attached signature weapon) or Aeon — used by battles AND 3D cutscenes. */
export async function loadSpiraHdActor(
  id: SpiraHdActorId,
  base: string,
  biome: SpiraLookBiome,
  loader = new GLTFLoader(),
): Promise<SpiraHdActorModel | null> {
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const weaponSpec = isHeroId(id) ? SPIRA_HD_WEAPONS[id] : null;
  const bodyFile = SPIRA_HD_FILE[id] ?? `${id}.glb`;
  const [bodyParsed, weaponParsed] = await Promise.all([
    parseGlb(loader, `${cleanBase}${SPIRA_HD_DIR}/${bodyFile}`),
    weaponSpec ? parseGlb(loader, `${cleanBase}${SPIRA_HD_DIR}/${weaponSpec.file}`) : Promise.resolve(null),
  ]);
  if (!bodyParsed) return null;
  return new SpiraHdActorModel(id, bodyParsed.scene, bodyParsed.animations, weaponParsed?.scene ?? null, biome);
}

interface BoundHdActor {
  readonly id: SpiraHdActorId;
  readonly actor: PaintedActor;
  readonly model: SpiraHdActorModel;
  readonly parts: PaintedInternals;
  castGlow: number;
  castHold: boolean;
}

export interface SpiraHdPartySkinOptions {
  readonly host: Object3D;
  readonly base: string;
  readonly biome: SpiraLookBiome;
  readonly eager: readonly SpiraHdActorId[];
  /** Optional extra FFX HD foe ids (e.g. Lake Macalania Wendigo & Guado Guardians) loaded alongside party + Aeons. */
  readonly extraActors?: readonly SpiraHdFoeId[];
}

/**
 * Drop-in FFX HD Party, Aeon & Lake Foe Skinner (`SpiraHdPartySkin`).
 * Mirrors `LakeSkin`'s exact surface (`celebrating`, `sinkOf`, `listener`, `update`, `dispose`)
 * while rendering authentic Square Enix FFX HD party heroes + weapons + Aeons (+ optional HD foes).
 */
export class SpiraHdPartySkin {
  private readonly models = new Map<SpiraHdActorId, SpiraHdActorModel>();
  private readonly bound = new Map<SpiraHdActorId, BoundHdActor>();
  private readonly activeCast: readonly SpiraHdActorId[];
  private readonly colorTmp = new Color();
  private disposed = false;
  celebrating = false;
  /** Optional sink/tilt callback (Lake Macalania ice-break epilogue fall). */
  sinkOf: (id: SpiraHdActorId) => { down: number; tilt: number } = () => ({ down: 0, tilt: 0 });

  readonly listener: BeatListener = {
    open: (actorId, kind, _lead, abilityId) => {
      const b = this.bound.get(actorId as SpiraHdActorId);
      if (!b) return;
      b.castHold = kind === 'cast';
      const stance =
        actorId === 'wendigo'
          ? abilityId === 'wendigo-raise-arms'
            ? 'up'
            : abilityId === 'wendigo-lower-arms'
              ? 'down'
              : null
          : null;
      if (stance !== null) b.model.setStance(stance, paceRate('action'));
      else b.model.noteOpen(kind, paceRate('action'));
    },
    windup: () => 0,
    impact: (actorId) => {
      const b = this.bound.get(actorId as SpiraHdActorId);
      if (!b) return;
      b.castHold = false;
      b.model.noteImpact(paceRate('action'));
    },
    close: (actorId) => {
      const b = this.bound.get(actorId as SpiraHdActorId);
      if (!b) return;
      b.castHold = false;
      b.model.noteClose();
    },
  };

  private constructor(
    private readonly host: Object3D,
    extraActors: readonly SpiraHdFoeId[] = [],
  ) {
    this.activeCast = [...SPIRA_HD_CAST, ...extraActors];
  }

  static async create(opts: SpiraHdPartySkinOptions): Promise<SpiraHdPartySkin> {
    const skin = new SpiraHdPartySkin(opts.host, opts.extraActors ?? []);
    const loader = new GLTFLoader();
    const eagerSet = new Set<SpiraHdActorId>(opts.eager);

    // Await the active battle party (and any eager foes) up front so frame 1 is 100% real FFX HD!
    const eagerList = [...eagerSet];
    const eagerLoaded = await Promise.all(
      eagerList.map(async (id) => ({ id, model: await loadSpiraHdActor(id, opts.base, opts.biome, loader) })),
    );
    if (skin.disposed) {
      for (const item of eagerLoaded) item.model?.dispose();
      return skin;
    }
    for (const item of eagerLoaded) {
      if (item.model) skin.models.set(item.id, item.model);
    }

    // Stream remaining bench heroes & 4 FFX HD Aeons in the background for instant party swap & summon!
    const lazyList = skin.activeCast.filter((id) => !eagerSet.has(id));
    void (async () => {
      for (const id of lazyList) {
        if (skin.disposed) return;
        const m = await loadSpiraHdActor(id, opts.base, opts.biome, loader);
        if (!m) continue;
        if (skin.disposed) {
          m.dispose();
          return;
        }
        skin.models.set(id, m);
      }
    })();

    return skin;
  }

  /** Facing yaw for FFX HD party, Aeons & Lake foes. */
  private facingYaw(id: SpiraHdActorId): number {
    if (id === 'wendigo') return -Math.PI / 2 + 0.72;
    if (isFoeId(id)) return -Math.PI / 2 + 0.56;
    return isAeonId(id) ? Math.PI / 2 - 0.42 : Math.PI / 2 - 0.52;
  }

  update(dt = 0): void {
    if (this.disposed) return;
    const scene = this.host.parent;
    if (!scene) return;
    for (const id of this.activeCast) {
      const model = this.models.get(id);
      if (!model) continue;
      const actor = scene.children.find((c): c is PaintedActor => c instanceof PaintedActor && c.name === id);
      if (!actor) continue;
      const have = this.bound.get(id);
      if (!have || have.actor !== actor) {
        this.attach(id, actor, model);
      }
      const now = this.bound.get(id);
      if (now) this.follow(now, dt);
    }
  }

  private attach(id: SpiraHdActorId, actor: PaintedActor, model: SpiraHdActorModel): void {
    this.bound.get(id)?.model.root.removeFromParent();
    const parts = internalsOf(actor);
    if (!parts) {
      this.bound.delete(id);
      return;
    }
    actor.setInterimYaw(0);
    hidePaintedFigure(actor);
    model.setYaw(this.facingYaw(id));
    model.fitTo(SPIRA_HD_HEIGHT[id]);
    parts.inner.add(model.root);
    this.bound.set(id, { id, actor, model, parts, castGlow: 0, castHold: false });
  }

  private follow(b: BoundHdActor, dt: number): void {
    const { actor, model, parts } = b;
    const dissolve = Number.isFinite(actor.dissolveLevel) ? Math.min(1, Math.max(0, actor.dissolveLevel)) : 0;
    const alpha = actor.visible ? actor.alpha * (1 - dissolve) : 0;
    model.root.visible = alpha > 0.002;

    const down = actor.lifeState === 'down';
    const celebrate = this.celebrating && isHeroId(b.id) && !down;
    const pose = celebrate ? 'victory' : actor.lifeState === 'hurt' || actor.lifeState === 'victory' ? actor.lifeState : actor.pose;
    const casting = pose === 'cast' || b.castHold;
    const targetGlow = casting ? 1 : 0;
    b.castGlow += (targetGlow - b.castGlow) * (dt > 0 ? 1 - Math.exp(-dt / 0.18) : 1);

    const u = parts.u;
    this.colorTmp.copy(u.tint.value);
    model.applyChannels(
      this.colorTmp,
      u.brightness.value,
      u.flashColor.value,
      u.flashAmount.value,
      b.castGlow,
      u.desaturate.value,
      alpha,
    );

    const sink = this.sinkOf(b.id);
    model.root.position.y = -sink.down;
    model.root.rotation.x = sink.tilt;

    const asleep = typeof actor.hasStatus === 'function' && actor.hasStatus('sleep');
    model.setSleeping(asleep);

    const low = !down && (requestedPose(actor) === 'critical' || actor.pose === 'critical');
    model.notePose(pose, down, low, celebrate, paceRate('action'));
    const still = (actor as unknown as { still?: () => boolean }).still?.() === true;
    const stone = u.desaturate.value > 0.5;
    model.update(dt, still || stone);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.models.values()) m.dispose();
    this.models.clear();
    this.bound.clear();
  }
}
