/**
 * **The hidden 3D Bahamut chapter's scene, the real-models version** (`../data/chapter-exp-yrp-3d.ts`; branch `exp-yrp-real`; FFX-2 only): Chapter IV's chamber (the Bevelle underground: the painted plate and wings, the machina deck, the torn hole, the lamps, the
 * shafts) under **end-state frame A, "classic, now in 3D"** (Bailey's picked target, art room image p_2e12f3ab, kept out of the repo and never shipped): a high three-quarter camera, the trio in a loose diagonal on the right facing left (Paine at the
 * back, Rikku in the middle, Yuna at the front), Bahamut filling the left half with his wings spread, calm floor along the bottom for the HUD. Frame B's low, close view is the `action` rig, and frame C's (behind and
 * above the trio as Bahamut rears with his orb) the `overdrive` rig the shot director takes for Mega Flare (`../engine/yrp3d/director.ts`). The numbers are `../engine/yrp3d/layout.ts`'s (pure, and pinned by `tests/unit/yrp3d/layout.test.ts` without a browser).
 *
 * **Framing** (Bailey picked "b: dolly in", 2026-10-22): **frame b is the default**, the camera in and down and the party's three slots 1.9 m toward Bahamut, the girls at about a third of the frame's height and the menu clear of
 * them (`../engine/yrp3d/frames.ts`); `?frame=a` is the old, approved layout unchanged and `?frame=c` the opt-in lower three-quarter.
 *
 * **Dresspheres** (Bailey picked "match + change live", 2026-10-22): each girl's model is the game's own for the dressphere her battle says (Yuna White Mage, Rikku Dark Knight, Paine Warrior at the opening, with the weapon the game
 * gives it), and a change of dressphere mid-fight swaps her model at the moment the presenter swaps her painting (`../engine/yrp3d/dress.ts`, `dressLib.ts`, `skin.ts`); `?dress=off`, or no `dress/` folder, keeps the single model per girl.
 *
 * Game case: FFX-2 only [AGENTS.md rule 14; research/ffx2-bahamut.md]. It is Chapter IV's room (`./bevelle-underground.ts`, built by that factory and not touched), so the painting, the lamps and the set pieces are
 * Chapter IV's; what this scene changes is the staging, the camera and **the look** (the girls must read clearly in the arena: Bailey found the first in-game shots too dark, too blue and too small), and what it adds is the figures'
 * light and the skin that carries the real models:
 *
 * - **Staging.** The party's three slots are the frame's (frame A's, moved 1.9 m toward Bahamut in the default frame b), Bahamut's spot and the reserve spots are frame A's; the girls stand at 1.9 and Bahamut's idle silhouette at 4.5 (`PARTY_HEIGHT`, `BOSS_HEIGHT`); bodies face each other along x (the party toward -x,
 *   Bahamut toward +x: `SceneStaging.sideFacing`, the switch FF7's reactor and the hidden Fayth chapter use); `holdParty` keeps the stage's relaxation off the row. The light pools under the figures move with them.
 * - **The camera.** `idle`, `intro`, `action`, `party`, `enemy`, `bahamut` and `victory` are `RIGS` (the names Chapter IV's presenter and script ask for); the close shots take a long lens from further back and none is tighter
 *   than waist-up. The painting's parallax stack is aligned for the new `idle` (`SceneBuildOptions.cameraRef`), so the bands register at rest.
 * - **Light.** The soft studio of the turntable sheets Bailey liked, as one table (`LOOK`, `../engine/yrp3d/look.ts`; built by `rig.ts`): a neutral-warm key from the front left and above, a cool-neutral fill, a soft rim from behind and
 *   a grey world (an ambient light), none casting a shadow, fixed in the world from frame A's camera and on the figure layer too (the floor's mirror). Chapter IV's own cyan key, cold fill, rust rim and dark-blue ambient, which
 *   light every real surface, are taken down to `LOOK.room`'s share (none: with the deck hidden the figures are the only lit things in the room), so nothing of the arena's blue swamps them; the lamps and the hit-and-cast flash
 *   stay. Fog does not reach the figures.
 * - **The stage's look** (`../engine/yrp3d/stageLook.ts`, brought over from the look lab's branch without its toon material, ink or stepped motion): the wet tile floor with the lantern streaks and the figures reflected in place
 *   of the deck, a soft contact shadow under each figure, and a neutral grade that encodes (Bailey called the first in-game stage "very dark with heavy post-processing"). `?yrp=painted` keeps Chapter IV's room, lights and grade.
 * - **The models.** `../engine/yrp3d/` (loaded on use, so no other chapter carries it): the real FFX-2 Yuna, Rikku and Paine, `public/models-exp/yrp-hd/` (4x textures, one subdivision level) when their file is there and
 *   `public/models-exp/yrp/` when not, with their own battle motions, on the stage's actors, with the painted planes switched off. `?models=base` takes the base folder alone (the comparison between the two). **The boss is the
 *   game's own Bahamut** (`bahamut.glb`, his real clips at 4x; the driver's pick of 2026-11-02, his to overturn); `?boss=ai` fights the AI-made one playing the game's clips (the v2 rig, `bahamut-ai-rigged.glb` and `bahamut-ai-anims.glb`;
 *   his own physically based look), `?boss=ai&bossrig=simple`, or a disk without the rigged files, his first motion (`bahamut-ai.glb`, the procedural wing flap and breath): local comparisons, the AI files are never shipped. A slot whose file is missing stands on a
 *   neutral capsule, so the chapter always plays. `?yrp=painted` keeps every figure a painted billboard (the comparison with the paintings).
 *
 * The upright phone is not staged (Chapter IV's phone rig and slice fit are for its own layout); this chapter is a desktop experiment.
 */

import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  DataTexture,
  Fog,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PointLight,
  RGBAFormat,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  UnsignedByteType,
  Vector3,
  type DirectionalLight,
  type Light,
  type Object3D,
  type ShaderMaterial,
} from 'three';
import type { CameraRig } from '../engine/BattleCamera.ts';
import { PaintedActor } from '../engine/PaintedActor.ts';
import { SpiraStudioEnv } from '../engine/spira3d/SpiraCharacterLook.ts';
import { SpiraLivingWorld } from '../engine/spira3d/SpiraLivingWorld.ts';
import { createSpiraPbrMaterial } from '../engine/spira3d/SpiraPbrTextures.ts';
import { SpiraPyreflies } from '../engine/spira3d/SpiraPyreflies.ts';
import { classifyFaythSchool, SpiraFaythGlyphs } from '../engine/spira3d/SpiraFaythGlyphs.ts';
import { createSpiraSkyDome, type SpiraSkyDomeHandle } from '../engine/spira3d/SpiraSkyDomes.ts';
import { classifyAbilityVfx, Spira3dVfx, type SpiraStatusAuraKind } from '../engine/spira3d/Spira3dVfx.ts';
import { tapDirector } from '../engine/yrp3d/beats.ts';
import { YRP_SHOT_DIRECTOR } from '../engine/yrp3d/director.ts';
import { createDressRibbonPrewarmGroup, type DressRibbonPrewarmHandle } from '../engine/yrp3d/dressRibbon.ts';
import { DEFAULT_FRAME, frameChoice, partySlotsFor, rigsFor, type FrameName } from '../engine/yrp3d/frames.ts';
import { BOSS_HEIGHT, BOSS_SPOT, ENEMY_SLOTS, PARTY_HEIGHT, YRP_BOSS_ID, YRP_CAST, bossChoice, type RigData, type V3 } from '../engine/yrp3d/layout.ts';
import { LAYER, LOOK, mergeRig, type Rig, type RigPatch } from '../engine/yrp3d/look.ts';
import type { RoomDim } from '../engine/yrp3d/rig.ts';
import type { YrpModels } from '../engine/yrp3d/load.ts';
import { EXP_YRP_SCENE, YRP_MODEL_DIRS } from '../data/yrp-ids.ts';
import { buildDemoScene } from './demo.ts';
import { buildBevelleUndergroundScene } from './bevelle-underground.ts';
import { bevelleBuild } from '../data/ffx2/builds/bevelle.ts'; // static: the build is in the main bundle already (`data/encounters.ts` imports it), and a dynamic import of it only made the bundler split its neighbours into shared chunks (ch-yrp review minor 2)
import type { ScenePalette } from '../engine/Renderer.ts';
import type { SceneEntry, SceneSlots } from './index.ts';
import type { SceneBuild, SceneBuildOptions, SceneFactory, SceneStaging } from './types.ts';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** `build` with some of its fields replaced. The getters (the backdrop that hot-swaps) are copied as getters, so the scene still reads the live one. */
function derive(build: SceneBuild, over: Partial<Mutable<SceneBuild>>): SceneBuild {
  const out = Object.defineProperties(Object.create(Object.getPrototypeOf(build)) as object, Object.getOwnPropertyDescriptors(build)) as Mutable<SceneBuild>;
  Object.assign(out, over);
  return out;
}

const toRig = (r: RigData): CameraRig => ({ position: [...r.position], lookAt: [...r.lookAt], fov: r.fov, ...(r.sway === undefined ? {} : { sway: r.sway }) });
const toRigs = (table: Readonly<Record<string, RigData>>): Record<string, CameraRig> => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, toRig(v)]));
const toVec = (v: V3): Vector3 => new Vector3(v[0], v[1], v[2]);
const toSpot = (v: V3): [number, number, number] => [v[0], v[1], v[2]];

/** The staging switches and spots the scene publishes (also the scene-table row's slots). */
const STAGING: Pick<SceneStaging, 'holdParty' | 'noRigs' | 'sideFacing' | 'enemySpots' | 'figureHeights' | 'shotDirector'> = {
  holdParty: true,
  noRigs: true,
  sideFacing: { party: -1, enemy: 1 },
  enemySpots: { [YRP_BOSS_ID]: toSpot(BOSS_SPOT) },
  figureHeights: { [YRP_BOSS_ID]: BOSS_HEIGHT },
  shotDirector: YRP_SHOT_DIRECTOR, // Bahamut's Mega Flare takes frame C's camera (`../engine/yrp3d/director.ts`); every other beat is Chapter IV's own
};

export const EXP_YRP_SLOTS: SceneSlots = {
  party: partySlotsFor(DEFAULT_FRAME).slice(0, 3).map(toSpot), // the default frame's (a page that asks for `?frame=a` or `c` gets its own, from the build below)
  enemy: ENEMY_SLOTS.map(toSpot),
  partyHeight: PARTY_HEIGHT,
  enemyHeight: BOSS_HEIGHT,
  ...STAGING,
};

export interface BahamutChargeVisualState {
  readonly active: boolean;
  readonly intensity: number;
  readonly spinSpeed: number;
  readonly ringScale: number;
  readonly hoverLift: number;
  readonly colorHex: number;
}

/** Resolve Dark Bahamut's Mega Flare charge escalation across `spiraBahamutCountdown` (`5..1`, `0` idle). */
export function computeBahamutChargeState(countdown: unknown): BahamutChargeVisualState {
  const n = typeof countdown === 'number' && Number.isFinite(countdown) ? Math.floor(countdown) : 0;
  if (n <= 0) {
    return { active: false, intensity: 0, spinSpeed: 0, ringScale: 1.0, hoverLift: 0, colorHex: 0xffc65c };
  }
  if (n === 1) {
    return { active: true, intensity: 1.0, spinSpeed: 5.0, ringScale: 1.38, hoverLift: 0.36, colorHex: 0xff3b2f };
  }
  if (n === 2) {
    return { active: true, intensity: 0.82, spinSpeed: 3.4, ringScale: 1.24, hoverLift: 0.24, colorHex: 0xff6b38 };
  }
  if (n === 3) {
    return { active: true, intensity: 0.58, spinSpeed: 2.2, ringScale: 1.12, hoverLift: 0.14, colorHex: 0xffa644 };
  }
  const early = n === 4 ? 0.38 : 0.24;
  return { active: true, intensity: early, spinSpeed: 1.35, ringScale: 1.0, hoverLift: 0.06, colorHex: 0xffcc62 };
}

interface BahamutMegaFlareRig {
  readonly group: Group;
  update(dt: number, clock: number, countdown: number, bossPos: readonly [number, number, number] | null): void;
  dispose(): void;
}

/** Pure procedural (zero-texture, pre-mounted pooled light) golden-crimson Mega Flare charge rig for Dark Bahamut. */
function buildBahamutMegaFlareRig(): BahamutMegaFlareRig {
  const group = new Group();
  group.name = 'bahamut-megaflare-charge-rig';
  group.visible = false;

  const outerRingGeo = new TorusGeometry(1.95, 0.055, 8, 42);
  const outerRingMat = new MeshBasicMaterial({
    color: 0xffaa44,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const outerRing = new Mesh(outerRingGeo, outerRingMat);
  outerRing.position.set(0, 2.35, 0);
  outerRing.renderOrder = 9;

  const innerRingGeo = new TorusGeometry(1.22, 0.038, 8, 36);
  const innerRingMat = new MeshBasicMaterial({
    color: 0xffe07d,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const innerRing = new Mesh(innerRingGeo, innerRingMat);
  innerRing.position.set(0, 2.35, 0);
  innerRing.renderOrder = 10;

  const chestGeo = new SphereGeometry(0.32, 14, 14);
  const chestMat = new MeshBasicMaterial({
    color: 0xffd078,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const chestCore = new Mesh(chestGeo, chestMat);
  chestCore.position.set(0.35, 2.45, 0);
  chestCore.renderOrder = 11;

  const wingGeo = new SphereGeometry(0.20, 10, 10);
  const wingMat = new MeshBasicMaterial({
    color: 0xff6b38,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const wingLeft = new Mesh(wingGeo, wingMat);
  wingLeft.position.set(-0.55, 3.05, -1.65);
  wingLeft.renderOrder = 10;
  const wingRight = new Mesh(wingGeo, wingMat);
  wingRight.position.set(-0.55, 3.05, 1.65);
  wingRight.renderOrder = 10;

  // Pre-mounted PointLight (`intensity = 0` when idle) -> zero mid-frame PBR shader recompilations!
  const chargeLight = new PointLight(0xffaa44, 0, 16, 1.35);
  chargeLight.name = 'bahamut-megaflare-light';
  chargeLight.position.set(0.4, 2.5, 0);

  group.add(outerRing, innerRing, chestCore, wingLeft, wingRight, chargeLight);

  let blend = 0;
  let spinAccum = 0;
  const targetCol = new Color(0xffaa44);
  const goldCol = new Color(0xffe48c);

  return {
    group,
    update(dt: number, clock: number, countdown: number, bossPos: readonly [number, number, number] | null): void {
      const state = computeBahamutChargeState(countdown);
      const target = bossPos ? state.intensity : 0;
      blend += (target - blend) * (1 - Math.exp(-Math.max(0, dt) * 4.5));
      if (blend < 0.004 && target === 0) {
        blend = 0;
        group.visible = false;
        chargeLight.intensity = 0;
        return;
      }
      group.visible = true;
      if (bossPos) {
        group.position.set(bossPos[0], bossPos[1] + state.hoverLift * blend, bossPos[2]);
      }
      spinAccum += Math.max(0, dt) * Math.max(0.8, state.spinSpeed);
      const pulse = 0.86 + 0.14 * Math.sin(clock * (4.0 + state.intensity * 6.5));
      targetCol.setHex(state.colorHex);

      outerRingMat.color.copy(targetCol);
      outerRingMat.opacity = Math.min(0.85, blend * 0.78 * pulse);
      outerRing.scale.setScalar(state.ringScale * (0.94 + 0.08 * pulse));
      outerRing.rotation.set(Math.PI * 0.44 + Math.sin(clock * 2.1) * 0.14, spinAccum * 0.75, spinAccum * 0.45);

      innerRingMat.color.copy(goldCol).lerp(targetCol, state.intensity * 0.55);
      innerRingMat.opacity = Math.min(0.92, blend * 0.86 * pulse);
      innerRing.scale.setScalar(state.ringScale * (0.9 + 0.12 * pulse));
      innerRing.rotation.set(Math.PI * 0.56, -spinAccum * 1.15, Math.cos(clock * 2.6) * 0.25);

      chestMat.color.copy(goldCol).lerp(targetCol, state.intensity * 0.4);
      chestMat.opacity = Math.min(0.9, blend * 0.82 * pulse);
      chestCore.scale.setScalar(0.75 + blend * 0.95 * pulse);

      wingMat.color.copy(targetCol);
      wingMat.opacity = Math.min(0.76, blend * 0.68 * pulse);
      const wingS = 0.7 + blend * 0.85 * pulse;
      wingLeft.scale.setScalar(wingS);
      wingRight.scale.setScalar(wingS);

      chargeLight.color.copy(targetCol);
      chargeLight.intensity = blend * 8.2 * pulse;
    },
    dispose(): void {
      chargeLight.intensity = 0;
      chargeLight.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      chestGeo.dispose();
      chestMat.dispose();
      wingGeo.dispose();
      wingMat.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}

/** Detect a live mid-battle Dressphere art change on Yuna, Rikku, or Paine via `artOf(actor)`. */
export function detectDressphereChange(
  actor: PaintedActor,
  lastDress: Map<string, string>,
  readArt: (a: PaintedActor) => string | undefined,
): string | null {
  if (actor.name !== 'yuna' && actor.name !== 'rikku' && actor.name !== 'paine') return null;
  const art = readArt(actor) ?? '';
  if (!art) return null;
  const prev = lastDress.get(actor.name);
  lastDress.set(actor.name, art);
  return prev !== undefined && prev !== art ? art : null;
}

/** The query switch: `?yrp=painted` keeps every figure a painted billboard (the comparison); anything else, or nothing, loads the models that are on disk. */
export function paintedForced(search: string): boolean {
  return new URLSearchParams(search).get('yrp') === 'painted';
}

/** Move the chamber's light pools (a faint additive disc under each standing spot) to the new spots, by the names the factory gave them. */
function movePools(group: Object3D, slots: readonly V3[]): void {
  const pools = group.children.filter((c) => c.name === 'light-pool');
  pools.slice(0, 3).forEach((p, i) => p.position.set(slots[i]![0], 0.02, slots[i]![2] - 0.55)); // behind the slot, as Chapter IV's are
  group.getObjectByName('enemy-pool')?.position.set(BOSS_SPOT[0], 0.018, BOSS_SPOT[2]);
  group.getObjectByName('enemy-reflection')?.position.set(BOSS_SPOT[0], 0.016, BOSS_SPOT[2] + 2.6);
}

/** Smooth radial edge-feather alpha map so the 1K Bevelle cathedral marble floor blends seamlessly into the subterranean vault abyss. */
function createBevelleFloorAlphaMap(): DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const dy = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const t = Math.max(0, Math.min(1, (r - 0.72) / (0.985 - 0.72)));
      const smooth = 1 - t * t * (3 - 2 * t);
      const v = Math.round(smooth * 255);
      const o = (y * size + x) * 4;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Build the 1K `pbr-bevelle-marble` cathedral battle floor & antique bronze perimeter curb receiving real PCFShadowMap shadows. */
function buildBevelleMarbleDais(): { readonly group: Group; dispose(): void } {
  const group = new Group();
  group.name = 'bevelle-pbr-marble-dais';
  const geos: Array<{ dispose(): void }> = [];
  const disposables: Array<{ dispose(): void }> = [];

  const edgeAlpha = createBevelleFloorAlphaMap();
  const pbr = createSpiraPbrMaterial('bevelle-marble', {
    repeatX: 9,
    repeatY: 9,
    normalScale: 1.32,
    roughness: 0.72,
    metalness: 0.22,
    envMapIntensity: 0.85,
    color: 0xdcd6f0,
  });
  pbr.material.alphaMap = edgeAlpha;
  pbr.material.transparent = true;
  pbr.material.depthWrite = true;
  pbr.material.alphaTest = 0.02;
  pbr.material.polygonOffset = true;
  pbr.material.polygonOffsetFactor = -1;
  pbr.material.polygonOffsetUnits = -1;
  disposables.push(pbr, edgeAlpha);

  const floorGeo = new CircleGeometry(21, 72);
  geos.push(floorGeo);
  const floorMesh = new Mesh(floorGeo, pbr.material);
  floorMesh.name = 'bevelle-pbr-marble-floor';
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0.4, 0.002, -1.6);
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = false;
  floorMesh.frustumCulled = false;
  floorMesh.renderOrder = -60;
  group.add(floorMesh);

  const curbGeo = new TorusGeometry(13.8, 0.22, 8, 72);
  const curbMat = new MeshStandardMaterial({
    color: 0x1e1834,
    roughness: 0.76,
    metalness: 0.28,
    envMapIntensity: 0.75,
  });
  const curb = new Mesh(curbGeo, curbMat);
  curb.rotation.x = Math.PI / 2;
  curb.scale.set(1, 1, 0.42);
  curb.position.set(0.4, -0.02, -1.6);
  curb.receiveShadow = true;
  curb.castShadow = false;
  curb.frustumCulled = false;

  const inlayGeo = new TorusGeometry(13.6, 0.042, 6, 72);
  const inlayMat = new MeshStandardMaterial({
    color: 0xc29e68,
    emissive: 0x6b4b24,
    emissiveIntensity: 0.22,
    roughness: 0.34,
    metalness: 0.76,
    envMapIntensity: 0.95,
  });
  const inlay = new Mesh(inlayGeo, inlayMat);
  inlay.rotation.x = Math.PI / 2;
  inlay.scale.set(1, 1, 0.48);
  inlay.position.set(0.4, 0.012, -1.6);
  inlay.receiveShadow = true;
  inlay.castShadow = false;
  inlay.frustumCulled = false;

  geos.push(curbGeo, inlayGeo);
  disposables.push(curbMat, inlayMat);
  group.add(curb, inlay);

  return {
    group,
    dispose(): void {
      for (const g of geos) g.dispose();
      for (const d of disposables) d.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}

/**
 * The scene: Chapter IV's chamber (`./bevelle-underground.ts`, aligned to the new `idle`), restaged, with the skin of real models on its actors where the models are on disk and the stage's look and the figures' light around
 * them (`../engine/yrp3d/look.ts`, `rig.ts`, `stageLook.ts`). The models load before the scene is handed back (a fight does not open on a half-loaded figure), in parallel; a file that is not there is replaced by the neutral
 * capsule. `?yrp=painted` leaves Chapter IV's room, lights and grade exactly as they were.
 */
export const buildExpYrp3dStageScene: SceneFactory = async (opts: SceneBuildOptions = {}) => {
  const search = typeof location === 'undefined' ? '' : location.search;
  const frame: FrameName = frameChoice(search); // frame b unless the page asks for `?frame=a` (the old framing) or `?frame=c` (`../engine/yrp3d/frames.ts`)
  const frameRigs = rigsFor(frame);
  const frameSlots = partySlotsFor(frame);
  const base = await buildBevelleUndergroundScene({ ...opts, cameraRef: frameRigs['idle']!.position as [number, number, number] });
  movePools(base.group, frameSlots);

  let skin: { update(dt: number): void; dispose(): void } | null = null;
  let look: { follow(models: YrpModels['models']): void; dispose(): void; palette: ScenePalette } | null = null;
  let room: RoomDim | null = null;
  let followed: YrpModels['models'] | null = null;
  let figureLights: Light[] = [];
  let skyDome: SpiraSkyDomeHandle | null = null;
  let studioEnv: SpiraStudioEnv | null = null;
  let marbleDais: { readonly group: Group; dispose(): void } | null = null;
  let prevBackdropVisible: boolean | null = null;
  let prevFogRange: { near: number; far: number } | null = null;
  const lightShaftMats: MeshBasicMaterial[] = [];
  const holeShaftMats: MeshBasicMaterial[] = [];
  const dustOpacityRestore: Array<{ mat: { opacity?: number; uniforms?: Record<string, { value: number }> }; prev: number; isUniform: boolean }> = [];
  let markedBattleRoot: HTMLElement | null = null;
  const pendingVfxTimers = new Set<number>();
  let disposed = false;
  let pyreflies: SpiraPyreflies | null = null;
  let livingWorld: SpiraLivingWorld | null = null;
  let vfx: Spira3dVfx | null = null;
  let glyphs: SpiraFaythGlyphs | null = null;
  let ribbonPrewarm: DressRibbonPrewarmHandle | null = null;
  let bahamutChargeRig: BahamutMegaFlareRig | null = null;
  let lastBahamutCountdown = 0;
  let artOf: ((actor: PaintedActor) => string | undefined) | null = null;
  const lastDress = new Map<string, string>();
  let clock = 0;
  let directed: SceneStaging['shotDirector'] = YRP_SHOT_DIRECTOR;
  const statusPriority: readonly SpiraStatusAuraKind[] = [
    'zombie',
    'darkness',
    'poison',
    'silence',
    'haste',
    'protect',
    'shell',
    'regen',
  ];
  const tmpActorPos = new Vector3();
  if (!paintedForced(search)) {
    const [{ YrpSkin, artOf: readYrpArt }, { loadYrpModels, modelDirs }, { applyStage, putOnLayer }, rig, { openDressLibrary }, { reachFor }, { dressOff }] = await Promise.all([
      import('../engine/yrp3d/skin.ts'),
      import('../engine/yrp3d/load.ts'),
      import('../engine/yrp3d/stageLook.ts'),
      import('../engine/yrp3d/rig.ts'),
      import('../engine/yrp3d/dressLib.ts'),
      import('../engine/yrp3d/dressReach.ts'),
      import('../engine/yrp3d/dress.ts'),
    ]);
    artOf = readYrpArt;
    const heights = { yuna: PARTY_HEIGHT, rikku: PARTY_HEIGHT, paine: PARTY_HEIGHT, bahamut: BOSS_HEIGHT };
    const dirs = modelDirs(search, YRP_MODEL_DIRS);
    const dress = dressOff(search) ? null : await openDressLibrary({ base: import.meta.env.BASE_URL, modelsDir: YRP_MODEL_DIRS.base, preferHd: dirs.length > 1, heights, reach: reachFor(bevelleBuild.members), warn: (m) => console.warn(m) });
    const qParams = new URLSearchParams(search);
    const aiExplicit = qParams.get('boss') === 'ai';
    const retailForced = qParams.get('boss') === 'real' || qParams.get('boss') === 'retail' || (!import.meta.env.DEV && !aiExplicit);
    const chosenBoss = retailForced ? bossChoice(search) : { boss: 'ai' as const, rig: qParams.get('bossrig') !== 'simple' };
    // In production, only Bahamut ships in `models-exp/yrp-hd/` (`YRP_SHIPPED_HD_FILES`); skip 404 probes for hero HD folders.
    const dirsFor = !import.meta.env.DEV ? (id: (typeof YRP_CAST)[number]) => (id === YRP_BOSS_ID ? dirs : [YRP_MODEL_DIRS.base]) : undefined;
    let models = await loadYrpModels({ base: import.meta.env.BASE_URL, dirs, ...(dirsFor ? { dirsFor } : {}), choice: chosenBoss, heights, ...(dress ? { preload: dress } : {}), warn: (m) => console.warn(m) });
    // Live Cloudflare builds enforce a 25 MiB per-file ceiling and omit the 32+ MiB local AI Bahamut files;
    // when those files are absent on the host, seamlessly fall back to the shipped HD Bahamut rather than a capsule.
    if (chosenBoss.boss === 'ai' && models.capsules.includes(YRP_BOSS_ID)) {
      models.dispose();
      models = await loadYrpModels({ base: import.meta.env.BASE_URL, dirs, ...(dirsFor ? { dirsFor } : {}), choice: { boss: 'real', rig: false }, heights, ...(dress ? { preload: dress } : {}), warn: (m) => console.warn(m) });
    }
    const made = new YrpSkin({ host: base.group, models, ...(dress ? { dress } : {}) });
    skin = made;
    followed = models.models;
    figureLights = rig.figureLights();
    // Enable crisp PCFShadowMap grounded shadows on the primary key light covering Yuna, Rikku, Paine, and Dark Bahamut
    const yrpKey = figureLights.find((l): l is DirectionalLight => l.name === 'yrp-key' && 'shadow' in l);
    if (yrpKey) {
      yrpKey.castShadow = true;
      const shadowRes = opts.quality === 'low' ? 1024 : 2048;
      yrpKey.shadow.mapSize.set(shadowRes, shadowRes);
      yrpKey.shadow.camera.near = 2;
      yrpKey.shadow.camera.far = 46;
      yrpKey.shadow.camera.left = -12.5;
      yrpKey.shadow.camera.right = 12.5;
      yrpKey.shadow.camera.top = 12.5;
      yrpKey.shadow.camera.bottom = -12.5;
      yrpKey.shadow.bias = -0.00045;
      yrpKey.shadow.normalBias = 0.028;
      yrpKey.shadow.radius = 2.4;
      yrpKey.shadow.camera.updateProjectionMatrix();
    }
    // Targeted Gullwings trio (Yuna, Rikku, Paine) warm-gold key fill + cool-lavender silhouette rim
    // anchored to the active frame's party slots so Paine & Rikku's dark armor reads razor-sharp against Bevelle marble (zero whiteout, zero plastic sheen)
    const activeHeroSlots = frameSlots.slice(0, 3);
    const gx = activeHeroSlots.reduce((sum, s) => sum + s[0], 0) / Math.max(1, activeHeroSlots.length);
    const gz = activeHeroSlots.reduce((sum, s) => sum + s[2], 0) / Math.max(1, activeHeroSlots.length);

    const yrpHeroWarmKey = new PointLight(0xffe9c8, 1.95, 11.5, 1.45);
    yrpHeroWarmKey.name = 'yrp-gullwings-warm-key';
    yrpHeroWarmKey.position.set(gx + 1.35, 2.55, gz + 3.85);
    yrpHeroWarmKey.layers.enable(LAYER.figure);
    figureLights.push(yrpHeroWarmKey);

    const yrpHeroLavenderRim = new SpotLight(0xcab6ff, 6.8, 15.5, Math.PI * 0.25, 0.84, 1.25);
    yrpHeroLavenderRim.name = 'yrp-gullwings-lavender-rim';
    yrpHeroLavenderRim.position.set(gx - 3.5, 3.7, gz - 3.8);
    yrpHeroLavenderRim.target.position.set(gx, 1.32, gz);
    yrpHeroLavenderRim.castShadow = false;
    yrpHeroLavenderRim.layers.enable(LAYER.figure);
    figureLights.push(yrpHeroLavenderRim);

    // Focused matte-safe cool-silver silhouette rim aimed specifically at Rikku (Dark Knight, slot 1)
    // so her dark pauldrons separate cleanly from the Bevelle marble/columns without blowing out Yuna's white robe.
    const rikkuSlot = activeHeroSlots[1];
    if (rikkuSlot) {
      const yrpRikkuSilverRim = new SpotLight(0xdce8ff, 4.2, 9.5, Math.PI * 0.14, 0.78, 1.5);
      yrpRikkuSilverRim.name = 'yrp-rikku-silver-rim';
      yrpRikkuSilverRim.position.set(rikkuSlot[0] - 1.55, 2.85, rikkuSlot[2] - 2.45);
      yrpRikkuSilverRim.target.position.set(rikkuSlot[0], 1.45, rikkuSlot[2]);
      yrpRikkuSilverRim.castShadow = false;
      yrpRikkuSilverRim.layers.enable(LAYER.figure);
      figureLights.push(yrpRikkuSilverRim);
    }

    for (const light of figureLights) {
      const target = (light as DirectionalLight | SpotLight).target;
      base.group.add(light, ...(target ? [target] : []));
    }
    room = rig.dimRoom(base.group, base.lights);
    const stage = applyStage(base.group, base.backdrop.group, YRP_CAST);
    look = stage;

    // Push Bevelle scene fog further behind the fighters (near >= 26, far >= 115) so mid-vault haze never washes out Paine & Rikku
    if (base.backdrop.fog instanceof Fog) {
      prevFogRange = { near: base.backdrop.fog.near, far: base.backdrop.fog.far };
      base.backdrop.fog.near = 28;
      base.backdrop.fog.far = 122;
    }

    // Collect foreground/mid-vault shaft veils & dust bands so we gently attenuate haze directly across the Gullwings silhouettes
    base.group.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as MeshBasicMaterial | undefined;
      if (!mat || typeof mat.opacity !== 'number') return;
      if (obj.name === 'light-shaft') lightShaftMats.push(mat);
      else if (obj.name === 'hole-shaft') holeShaftMats.push(mat);
    });
    for (const field of base.particles) {
      field.traverse((obj) => {
        const mat = (obj as { material?: { opacity?: number; uniforms?: Record<string, { value: number }> } }).material;
        if (!mat) return;
        if (mat.uniforms?.['uOpacity'] && typeof mat.uniforms['uOpacity'].value === 'number') {
          const prev = mat.uniforms['uOpacity'].value;
          dustOpacityRestore.push({ mat, prev, isUniform: true });
          mat.uniforms['uOpacity'].value = prev * 0.58;
        } else if (typeof mat.opacity === 'number') {
          const prev = mat.opacity;
          dustOpacityRestore.push({ mat, prev, isUniform: false });
          mat.opacity = prev * 0.58;
        }
      });
    }

    markedBattleRoot =
      typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.screen.battle-screen') : null;
    markedBattleRoot?.classList.add('screen--spira3d');

    // 2026 Photorealistic Bevelle Vault 2K UE5 Panorama Sky Dome + PCFShadowMap Guard + Bevelle IBL
    skyDome = createSpiraSkyDome('bevelle-vault', 180);
    skyDome.mesh.renderOrder = -90;
    if (skyDome.panorama) {
      skyDome.panorama.mesh.renderOrder = -80;
    }
    putOnLayer(skyDome.mesh, LAYER.backdrop);
    studioEnv = new SpiraStudioEnv('bevelle');
    const origSkyRender = skyDome.mesh.onBeforeRender;
    const domeMesh = skyDome.mesh;
    const env = studioEnv;
    domeMesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
      origSkyRender.call(domeMesh, renderer, scene, camera, geometry, material, batch);
      if (!renderer.shadowMap.enabled || renderer.shadowMap.type !== PCFShadowMap) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFShadowMap;
      }
      if (!env.ready) env.build(renderer, scene, camera);
    };
    prevBackdropVisible = base.backdrop.group.visible;
    base.backdrop.group.visible = false;

    // 1K Seamless `pbr-bevelle-marble` Cathedral Battle Floor/Dais receiving real PCFShadowMap shadows
    marbleDais = buildBevelleMarbleDais();

    // Integrate the wet-floor specular cathedral streaks & live Gullwings/Bahamut reflections cleanly over the 1K marble dais
    stage.floor.mesh.position.y = 0.006;
    stage.floor.mesh.renderOrder = -40;
    const wetMat = stage.floor.mesh.material as ShaderMaterial;
    wetMat.blending = AdditiveBlending;
    (wetMat.uniforms['uBaseNear']!.value as Color).setHex(0x000000);
    (wetMat.uniforms['uBaseFar']!.value as Color).setHex(0x000000);
    wetMat.uniforms['uSeamDark']!.value = 0;
    wetMat.uniforms['uStreak']!.value = 0.65;
    wetMat.uniforms['uSeamGlow']!.value = 1.1;
    wetMat.uniforms['uFigRefl']!.value = 0.38;

    // Keep rich, non-milky chiaroscuro contrast matching Release 93/94 Flagship arenas
    stage.palette.vignette = 0.18;
    stage.palette.bloomThreshold = 1.02;
    stage.palette.bloomStrength = 0.16;
    stage.palette.saturation = 1.04;

    pyreflies = new SpiraPyreflies({ theme: 'bevelle', count: opts.quality === 'low' ? 90 : 185, radius: 14, height: 8.5, center: [0, 0, -1.5] });
    livingWorld = new SpiraLivingWorld({ theme: 'bevelle', lowEffects: opts.quality === 'low' });
    // Soften the foreground Bevelle cathedral god-ray cylinder that passes across the center dais so Paine & Rikku stay razor-sharp
    livingWorld.group.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh || mesh.renderOrder !== 14) return;
      const mat = mesh.material as ShaderMaterial | undefined;
      if (mat?.uniforms?.['uOpacity'] && typeof mat.uniforms['uOpacity'].value === 'number') {
        mat.uniforms['uOpacity'].value *= 0.45;
      }
    });
    vfx = new Spira3dVfx('ffx2');
    glyphs = new SpiraFaythGlyphs();
    ribbonPrewarm = createDressRibbonPrewarmGroup();
    bahamutChargeRig = buildBahamutMegaFlareRig();
    base.group.add(skyDome.mesh, marbleDais.group, pyreflies.points, livingWorld.group, vfx.group, glyphs.group, ribbonPrewarm.group, bahamutChargeRig.group);
    const whereYrp = (id: string): [number, number, number] | null => {
      const actor = base.group.parent?.children.find((c) => c instanceof PaintedActor && c.name === id);
      if (!actor) return null;
      const p = actor.getWorldPosition(new Vector3());
      return [p.x, p.y, p.z];
    };
    const vfxListener = {
      open: (actorId: string, kind: string, lead?: number, abilityId?: string) => {
        made.listener.open?.(actorId, kind, lead ?? 0);
        if (disposed) return;
        const pos = whereYrp(actorId);
        if (pos && vfx) {
          vfx.setActiveAnchor(pos);
          const vKind = classifyAbilityVfx(abilityId, kind, actorId);
          if (kind === 'cast' || kind === 'overdrive' || vKind === 'heal' || vKind === 'buff') {
            glyphs?.spawnCastGlyph(pos, classifyFaythSchool(abilityId, kind, 'ffx2'), kind === 'overdrive' ? 1.45 : 1.05);
          }
          const target = actorId === YRP_BOSS_ID ? whereYrp('yuna') ?? pos : whereYrp(YRP_BOSS_ID) ?? pos;
          if (vKind === 'fire' || vKind === 'ice' || vKind === 'water' || vKind === 'dark' || vKind === 'holy') {
            vfx.spawnProjectile(vKind, pos, target, 0.3, 1.0);
          }
          const tid = window.setTimeout(() => {
            pendingVfxTimers.delete(tid);
            if (!disposed) vfx?.spawn(vKind, target, actorId === YRP_BOSS_ID ? 1.4 : 1.05);
          }, 220);
          pendingVfxTimers.add(tid);
        }
      },
      windup: (actorId: string, kind: string, lead?: number) => made.listener.windup?.(actorId, kind, lead ?? 0) ?? 0,
      impact: (actorId: string) => made.listener.impact?.(actorId),
      close: (actorId: string) => made.listener.close?.(actorId),
    };
    directed = tapDirector(YRP_SHOT_DIRECTOR, vfxListener, new Set([YRP_BOSS_ID]));
    if (import.meta.env.DEV) {
      let current: Rig = LOOK.rig;
      const tune = (patch: RigPatch): Rig => (rig.setRig(figureLights, (current = mergeRig(current, patch))), current);
      (globalThis as { __yrp3d?: unknown }).__yrp3d = { skin: made, models, dress, stage, tune, look: LOOK };
    }
  }

  return derive(base, {
    rigs: toRigs(frameRigs) as SceneBuild['rigs'],
    partySlots: frameSlots.map(toVec),
    enemySlots: ENEMY_SLOTS.map(toVec),
    partyHeight: PARTY_HEIGHT,
    enemyHeight: BOSS_HEIGHT,
    ...STAGING,
    ...(directed ? { shotDirector: directed } : {}),
    ...(look ? { palette: look.palette } : {}),
    update(dt: number): void {
      if (skin && !markedBattleRoot && typeof document !== 'undefined') {
        markedBattleRoot = document.querySelector<HTMLElement>('.screen.battle-screen');
        markedBattleRoot?.classList.add('screen--spira3d');
      }
      clock += dt;
      base.update(dt);
      room?.apply();
      // Keep Bevelle fog pushed behind fighters & foreground light/hole shafts subtly attenuated
      if (skin) {
        const sceneFog = (base.group.parent as { fog?: unknown } | null)?.fog;
        if (sceneFog instanceof Fog) {
          if (sceneFog.near < 28) sceneFog.near = 28;
          if (sceneFog.far < 122) sceneFog.far = 122;
        }
        for (const m of lightShaftMats) m.opacity *= 0.4;
        for (const m of holeShaftMats) m.opacity *= 0.55;
      }
      skyDome?.update(clock);
      livingWorld?.update(clock, dt);
      pyreflies?.update(clock);
      ribbonPrewarm?.tick();
      glyphs?.update(dt);
      vfx?.update(dt);
      skin?.update(dt);
      // Detect live FFX-2 Dressphere swaps on Yuna/Rikku/Paine, sync subtle 3D volumetric status auras & escalate Bahamut Mega Flare charge
      if (base.group.parent) {
        const liveStatuses = base.group.parent.userData['spiraStatuses'] as Record<string, readonly string[]> | undefined;
        const rawCountdown = Number(base.group.parent.userData['spiraBahamutCountdown'] ?? 0);
        const bahamutCountdown = Number.isFinite(rawCountdown) && rawCountdown > 0 ? Math.floor(rawCountdown) : 0;
        let bahamutPos: [number, number, number] | null = null;
        for (const child of base.group.parent.children) {
          if (!(child instanceof PaintedActor)) continue;
          if (child.name === YRP_BOSS_ID && child.visible && child.lifeState !== 'down' && child.alpha >= 0.05) {
            child.getWorldPosition(tmpActorPos);
            bahamutPos = [tmpActorPos.x, tmpActorPos.y, tmpActorPos.z];
          }
          if (glyphs && artOf && detectDressphereChange(child, lastDress, artOf)) {
            child.getWorldPosition(tmpActorPos);
            // `DressRibbonSystem` on `YrpSkin` drives the primary 3D ribbon helices; emit only the lean Gullwings floor glyph flash here for locked 60 FPS!
            glyphs.spawnSpherechangeRibbon([tmpActorPos.x, tmpActorPos.y, tmpActorPos.z], 1.05, true);
          }
          if (vfx) {
            if (child.lifeState === 'down' || !child.visible || child.alpha < 0.05) {
              vfx.syncStatusAura(child.name, null, null);
              continue;
            }
            const actorStatuses = liveStatuses?.[child.name];
            const checker = (child as unknown as { hasStatus?: (s: string) => boolean }).hasStatus;
            let found: SpiraStatusAuraKind | null = null;
            if (actorStatuses && actorStatuses.length > 0) {
              found =
                statusPriority.find((st) => actorStatuses.includes(st) || (st === 'darkness' && actorStatuses.includes('blind'))) ??
                null;
            } else if (checker) {
              found =
                statusPriority.find((st) => checker.call(child, st) || (st === 'darkness' && checker.call(child, 'blind'))) ??
                null;
            }
            if (found) {
              child.getWorldPosition(tmpActorPos);
              vfx.syncStatusAura(child.name, [tmpActorPos.x, tmpActorPos.y, tmpActorPos.z], found);
            } else {
              vfx.syncStatusAura(child.name, null, null);
            }
          }
        }
        if (bahamutChargeRig) {
          bahamutChargeRig.update(dt, clock, bahamutCountdown, bahamutPos);
        }
        if (bahamutPos && bahamutCountdown > 0 && bahamutCountdown <= 3 && bahamutCountdown !== lastBahamutCountdown) {
          glyphs?.spawnCastGlyph(bahamutPos, 'overdrive', bahamutCountdown === 1 ? 1.55 : 1.25, 1.1);
          if (bahamutCountdown === 1) {
            vfx?.spawn('fire', [bahamutPos[0], bahamutPos[1] + 2.2, bahamutPos[2]], 1.25);
          }
        }
        lastBahamutCountdown = bahamutCountdown;
      }
      if (followed) look?.follow(followed);
    },
    dispose(): void {
      disposed = true;
      for (const tid of pendingVfxTimers) window.clearTimeout(tid);
      pendingVfxTimers.clear();
      markedBattleRoot?.classList.remove('screen--spira3d');
      markedBattleRoot = null;
      if (prevFogRange && base.backdrop.fog instanceof Fog) {
        base.backdrop.fog.near = prevFogRange.near;
        base.backdrop.fog.far = prevFogRange.far;
      }
      for (const d of dustOpacityRestore) {
        if (d.isUniform && d.mat.uniforms?.['uOpacity']) d.mat.uniforms['uOpacity'].value = d.prev;
        else if (!d.isUniform) d.mat.opacity = d.prev;
      }
      dustOpacityRestore.length = 0;
      lightShaftMats.length = 0;
      holeShaftMats.length = 0;
      const g = globalThis as { __yrp3d?: { skin?: unknown } };
      if (skin && g.__yrp3d?.skin === skin) delete g.__yrp3d;
      lastDress.clear();
      lastBahamutCountdown = 0;
      ribbonPrewarm?.dispose();
      bahamutChargeRig?.dispose();
      glyphs?.dispose();
      vfx?.dispose();
      livingWorld?.dispose();
      pyreflies?.dispose();
      marbleDais?.dispose();
      studioEnv?.dispose();
      skyDome?.dispose();
      if (prevBackdropVisible !== null) base.backdrop.group.visible = prevBackdropVisible;
      look?.dispose();
      room?.restore();
      for (const light of figureLights) {
        (light as DirectionalLight | SpotLight).target?.removeFromParent();
        light.removeFromParent();
        light.dispose();
      }
      skin?.dispose();
      base.dispose();
    },
  });
};

/** The scene-table row: real (the factory wins); `build` is the unreachable demo diorama, as for every scene with a factory of its own. */
export const EXP_YRP_SCENE_ENTRY: SceneEntry = {
  key: EXP_YRP_SCENE,
  title: 'Bevelle Underground — Bahamut, in 3D (experimental)',
  build: buildDemoScene,
  slots: EXP_YRP_SLOTS,
  placeholder: false,
};
