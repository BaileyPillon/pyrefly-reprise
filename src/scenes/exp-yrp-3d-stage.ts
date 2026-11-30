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

import { PointLight, Vector3, type DirectionalLight, type Light, type Object3D } from 'three';
import type { CameraRig } from '../engine/BattleCamera.ts';
import { PaintedActor } from '../engine/PaintedActor.ts';
import { SpiraLivingWorld } from '../engine/spira3d/SpiraLivingWorld.ts';
import { SpiraPyreflies } from '../engine/spira3d/SpiraPyreflies.ts';
import { classifyFaythSchool, SpiraFaythGlyphs } from '../engine/spira3d/SpiraFaythGlyphs.ts';
import { classifyAbilityVfx, Spira3dVfx } from '../engine/spira3d/Spira3dVfx.ts';
import { tapDirector } from '../engine/yrp3d/beats.ts';
import { YRP_SHOT_DIRECTOR } from '../engine/yrp3d/director.ts';
import { DEFAULT_FRAME, frameChoice, partySlotsFor, rigsFor, type FrameName } from '../engine/yrp3d/frames.ts';
import { BOSS_HEIGHT, BOSS_SPOT, ENEMY_SLOTS, PARTY_HEIGHT, YRP_BOSS_ID, YRP_CAST, bossChoice, type RigData, type V3 } from '../engine/yrp3d/layout.ts';
import { LOOK, mergeRig, type Rig, type RigPatch } from '../engine/yrp3d/look.ts';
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
  let pyreflies: SpiraPyreflies | null = null;
  let livingWorld: SpiraLivingWorld | null = null;
  let vfx: Spira3dVfx | null = null;
  let glyphs: SpiraFaythGlyphs | null = null;
  const lastDress = new Map<string, string>();
  let clock = 0;
  let directed: SceneStaging['shotDirector'] = YRP_SHOT_DIRECTOR;
  if (!paintedForced(search)) {
    const [{ YrpSkin }, { loadYrpModels, modelDirs }, { applyStage }, rig, { openDressLibrary }, { reachFor }, { dressOff }] = await Promise.all([
      import('../engine/yrp3d/skin.ts'),
      import('../engine/yrp3d/load.ts'),
      import('../engine/yrp3d/stageLook.ts'),
      import('../engine/yrp3d/rig.ts'),
      import('../engine/yrp3d/dressLib.ts'),
      import('../engine/yrp3d/dressReach.ts'),
      import('../engine/yrp3d/dress.ts'),
    ]);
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
    // Subtle studio portrait key-fill focused on the Gullwings trio (Yuna, Rikku, Paine) so faces & dresspheres gleam cleanly in Bevelle!
    const yrpHeroFill = new PointLight(0xfff5ec, 2.25, 7.8, 1.45);
    yrpHeroFill.position.set(1.35, 2.35, 3.85);
    figureLights.push(yrpHeroFill);
    for (const light of figureLights) base.group.add(light, ...((light as DirectionalLight).target ? [(light as DirectionalLight).target] : []));
    room = rig.dimRoom(base.group, base.lights);
    const stage = applyStage(base.group, base.backdrop.group, YRP_CAST);
    look = stage;
    pyreflies = new SpiraPyreflies({ theme: 'bevelle', count: opts.quality === 'low' ? 90 : 185, radius: 14, height: 8.5, center: [0, 0, -1.5] });
    livingWorld = new SpiraLivingWorld({ theme: 'bevelle', lowEffects: opts.quality === 'low' });
    vfx = new Spira3dVfx('ffx2');
    glyphs = new SpiraFaythGlyphs();
    base.group.add(pyreflies.points, livingWorld.group, vfx.group, glyphs.group);
    const whereYrp = (id: string): [number, number, number] | null => {
      const actor = base.group.parent?.children.find((c) => c instanceof PaintedActor && c.name === id);
      if (!actor) return null;
      const p = actor.getWorldPosition(new Vector3());
      return [p.x, p.y, p.z];
    };
    const vfxListener = {
      open: (actorId: string, kind: string, lead?: number, abilityId?: string) => {
        made.listener.open?.(actorId, kind, lead ?? 0);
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
          window.setTimeout(() => vfx?.spawn(vKind, target, actorId === YRP_BOSS_ID ? 1.4 : 1.05), 220);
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
      clock += dt;
      base.update(dt);
      room?.apply();
      livingWorld?.update(clock, dt);
      pyreflies?.update(clock);
      glyphs?.update(dt);
      vfx?.update(dt);
      skin?.update(dt);
      // Detect live FFX-2 Dressphere swaps on Yuna/Rikku/Paine and swirl iridescent Gullwings Garment Grid ribbons!
      if (glyphs && base.group.parent) {
        for (const child of base.group.parent.children) {
          if (!(child instanceof PaintedActor)) continue;
          if (child.name !== 'yuna' && child.name !== 'rikku' && child.name !== 'paine') continue;
          const art = (child as unknown as { artId?: string }).artId ?? '';
          const prev = lastDress.get(child.name);
          if (prev !== undefined && prev !== art && art) {
            const p = child.getWorldPosition(new Vector3());
            glyphs.spawnSpherechangeRibbon([p.x, p.y, p.z], 1.1);
          }
          if (art) lastDress.set(child.name, art);
        }
      }
      if (followed) look?.follow(followed);
    },
    dispose(): void {
      const g = globalThis as { __yrp3d?: { skin?: unknown } };
      if (skin && g.__yrp3d?.skin === skin) delete g.__yrp3d;
      glyphs?.dispose();
      vfx?.dispose();
      livingWorld?.dispose();
      pyreflies?.dispose();
      look?.dispose();
      room?.restore();
      for (const light of figureLights) {
        (light as DirectionalLight).target?.removeFromParent();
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
