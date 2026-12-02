import { CircleGeometry, DirectionalLight, FrontSide, Group, Mesh, PCFShadowMap, ShadowMaterial, Vector3 } from 'three';
import { Backdrop } from '../engine/Backdrop.ts';
import type { BattleCamera, CameraRig } from '../engine/BattleCamera.ts';
import { LightRig } from '../engine/Lighting.ts';
import { eyeCandy } from '../engine/fx/EyeCandy.ts';
import { PaintedActor } from '../engine/PaintedActor.ts';
import { updateBrotherhoodWater } from '../engine/spira3d/SpiraCharacterLook.ts';
import { SpiraContactShadows } from '../engine/spira3d/SpiraContactShadows.ts';
import { SpiraLivingWorld } from '../engine/spira3d/SpiraLivingWorld.ts';
import { SpiraPyreflies } from '../engine/spira3d/SpiraPyreflies.ts';
import { classifyFaythSchool, SpiraFaythGlyphs } from '../engine/spira3d/SpiraFaythGlyphs.ts';
import { classifyAbilityVfx, Spira3dVfx, type SpiraStatusAuraKind } from '../engine/spira3d/Spira3dVfx.ts';
import type { SceneBuild, SceneBuildOptions, SceneFactory } from './types.ts';
import type { SceneEntry, SceneSlots, Spot } from './index.ts';
import { buildDemoScene } from './demo.ts';
import { buildMacalaniaTempleScene, MACALANIA_TEMPLE_ACTOR_HEIGHTS, MACALANIA_TEMPLE_SLOTS } from './macalania-temple.ts';
import { LAKE_GUARDIAN_A_ID, LAKE_GUARDIAN_B_ID, WENDIGO_ID, WENDIGO_SCENE } from '../data/ffx/wendigo-ids.ts';
import { LAKE_AEONS, LAKE_NATIVE_HEIGHT } from '../data/ffx/lake-models.ts';

// ---------------------------------------------------------------------------
// Lake Macalania (FFX): the hidden Wendigo chapter's stage, a 3D frozen lake
// ---------------------------------------------------------------------------
//
// Game case: FFX only [AGENTS.md rule 14]. Wendigo and the two Guado Guardians (`research/re-ffx-wendigo-lake-macalania.md`; the paper preflight is `docs/plans/ch-wendigo-review.md`).
//
// **The stage is a real 3D lake** (`../engine/lake3d/`, loaded on use so no other chapter carries it): a disc of mirror ice under an aurora sky with falling snow, volumetric light shafts and ice crystals, the Meshy party,
// Wendigo and Guardians on the battle's actors with the party's real FFX motions retargeted onto them, a flying camera director for the opening, the big moves and the win, and the ice-break epilogue after the win (the field
// event, RE 2). The seam is the one the battle lane left: the scene key `wendigo-lake` and `WENDIGO_LAKE_SLOTS` (Chapter VII's picked party layout B, kept: the party stands clear of the FFX command stack, the three enemies
// on the formation's spots). `?lake=painted` plays the stand-in the battle lane shipped (Chapter VII's painted Macalania Temple with a procedural Wendigo), the comparison; a tree without the model files plays on neutral
// capsules.
//
// HEIGHTS (presentation, not game data: rule 6). The game draws Wendigo **1.55 times Tidus** and the Guardian **1.08 times** (`research/re-ffx-wendigo-lake-macalania.md` 1.1 and 1.3, from the size table's drawn heights), so on this
// stage's Tidus of 1.75 they stand 2.71 and 1.89 (the Temple's own Guardian is 1.85). The Meshy models are made to those heights.

/** The party's shared world height on this stage: Chapter VII's Tidus, 1.75. */
const PARTY_HEIGHT = MACALANIA_TEMPLE_ACTOR_HEIGHTS.tidus;

/** Wendigo as a multiple of Tidus (the size table's drawn heights: 28.07 against Tidus's 18.15, a measured fact, `research/re-ffx-wendigo-lake-macalania.md` 1.1; its design height E, 26.4, is not what is drawn). */
export const WENDIGO_OVER_TIDUS = 1.55;
/** The Guardian as a multiple of Tidus (19.58 against 18.15). */
export const GUARDIAN_OVER_TIDUS = 1.08;

/** Wendigo's and the Guardian's world heights on this stage. */
export const WENDIGO_HEIGHT = Math.round(PARTY_HEIGHT * WENDIGO_OVER_TIDUS * 100) / 100;
export const LAKE_GUARDIAN_HEIGHT = Math.round(PARTY_HEIGHT * GUARDIAN_OVER_TIDUS * 100) / 100;

/** Chapter VII's picked party layout B, kept: the three in front, the bench off frame-left (`macalania-temple.ts` `MACALANIA_TEMPLE_SLOTS`). */
const PARTY_SLOTS: Spot[] = MACALANIA_TEMPLE_SLOTS.party.map((s) => [...s] as Spot);

/** Where the three stand, in the formation's order (Guardian A, Wendigo, Guardian B): layout B's three enemy spots, Wendigo on Seymour's focal point. */
const ENEMY_SPOTS: Readonly<Record<string, Spot>> = {
  [LAKE_GUARDIAN_A_ID]: [1.0, 0, -3.6],
  [WENDIGO_ID]: [2.5, 0, -5.8],
  [LAKE_GUARDIAN_B_ID]: [3.6, 0, -1.8],
};

/** This fight's staging: the party held on its slots, the three pinned to their spots at their heights. */
export const WENDIGO_LAKE_STAGING = {
  holdParty: true,
  enemySpots: ENEMY_SPOTS as Record<string, Spot>,
  figureHeights: { [WENDIGO_ID]: WENDIGO_HEIGHT, [LAKE_GUARDIAN_A_ID]: LAKE_GUARDIAN_HEIGHT, [LAKE_GUARDIAN_B_ID]: LAKE_GUARDIAN_HEIGHT } as Record<string, number>,
} as const;

/** The published slots, same shape every other scene exports (the registry row, `./experiment-scenes.ts`): enemy index = the formation's `slot` field (0 Guardian A, 1 Wendigo, 2 Guardian B). */
export const WENDIGO_LAKE_SLOTS: SceneSlots = {
  party: PARTY_SLOTS,
  enemy: [ENEMY_SPOTS[LAKE_GUARDIAN_A_ID], ENEMY_SPOTS[WENDIGO_ID], ENEMY_SPOTS[LAKE_GUARDIAN_B_ID]].map((s) => [...(s as Spot)] as Spot),
  partyHeight: PARTY_HEIGHT,
  enemyHeight: WENDIGO_HEIGHT,
  ...WENDIGO_LAKE_STAGING,
};

/** The scene-table row (the anime chapter's pattern, `./exp-anime-stage.ts` `EXP_ANIME_SCENE_ENTRY`): real (the factory wins); `build` is the unreachable demo diorama, as for every scene with a factory of its own. */
export const WENDIGO_SCENE_ENTRY: SceneEntry = {
  key: WENDIGO_SCENE,
  title: 'Lake Macalania — Wendigo',
  build: buildDemoScene,
  slots: WENDIGO_LAKE_SLOTS,
  placeholder: false,
};

/** What the 3D stage adds to the staging: the painted rigs are off (a rig's parts are not planes the skin could hide). */
export const WENDIGO_LAKE_3D_STAGING = { ...WENDIGO_LAKE_STAGING, noRigs: true } as const;

/** The query switch: `?lake=painted` plays the painted stand-in (the comparison); anything else, or nothing, is the 3D lake. */
export function paintedForced(search: string): boolean {
  return new URLSearchParams(search).get('lake') === 'painted';
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** `build` with some fields replaced; the getters (the backdrop that hot-swaps in a dev server) are copied as getters, so the scene still reads the live one. */
function derive(build: SceneBuild, over: Partial<Mutable<SceneBuild>>): SceneBuild {
  const out = Object.defineProperties(Object.create(Object.getPrototypeOf(build)) as object, Object.getOwnPropertyDescriptors(build)) as Mutable<SceneBuild>;
  Object.assign(out, over);
  return out;
}

/** The stand-in the battle lane shipped: Chapter VII's Macalania Temple scene with this fight's staging (`?lake=painted`). */
export const buildTempleStandIn: SceneFactory = async (opts: SceneBuildOptions = {}) => {
  const base = await buildMacalaniaTempleScene(opts);
  const out = derive(base, {});
  return Object.assign(out, { holdParty: WENDIGO_LAKE_STAGING.holdParty, enemySpots: WENDIGO_LAKE_STAGING.enemySpots, figureHeights: WENDIGO_LAKE_STAGING.figureHeights });
};

/** A tiny flat canvas: the backdrop's stand-in painting, which is never drawn (the lake is 3D) but gives the engine's scene contract the palette, fog and background it expects. */
function flatPainting(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 9;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#16384f';
    g.fillRect(0, 0, 16, 9);
  }
  return c;
}

/**
 * **The lake for Wendigo**: a bare backdrop (hidden: fog and background only), the engine's light rig (hidden: the stage has its own), the 3D lake, the Meshy models on the actors, the flying camera and the epilogue. It owns
 * no actors (`docs/ENGINE-API.md#scene-builder-contract`). The models load before the scene is handed back (the front line and the three enemies; the bench follows in the background); a file that is not there is replaced by a
 * neutral capsule, so the chapter always plays.
 */
export const buildWendigoLakeScene: SceneFactory = async (opts: SceneBuildOptions = {}) => {
  const search = typeof location === 'undefined' ? '' : location.search;
  if (paintedForced(search)) return buildTempleStandIn(opts);

  // where the scene's own time goes (a dev server's debug handle reads it as `__lake3d.timings`, milliseconds since the factory was called)
  const t0 = typeof performance === 'undefined' ? 0 : performance.now();
  const timings: Record<string, number> = {};
  const mark = (name: string): void => {
    if (typeof performance !== 'undefined') timings[name] = Math.round(performance.now() - t0);
  };
  const [{ buildLakeStage }, { loadLakeModels }, { loadProps }, { LakeSkin }, { tapDirector }, { CameraDirector }, { Epilogue, sinkFor }, { RIGS, EPILOGUE, BENCH_SLOTS }, { LAKE_PALETTE, LOOK }] = await Promise.all([
    import('../engine/lake3d/stage.ts'),
    import('../engine/lake3d/load.ts'),
    import('../engine/lake3d/props.ts'),
    import('../engine/lake3d/skin.ts'),
    import('../engine/lake3d/beats.ts'),
    import('../engine/lake3d/director.ts'),
    import('../engine/lake3d/epilogue.ts'),
    import('../engine/lake3d/layout.ts'),
    import('../engine/lake3d/look.ts'),
  ]);

  mark('imports');
  const group = new Group();
  group.name = 'scene:wendigo-lake';
  // The engine's scene contract wants a backdrop (its fog and background are installed by `mountScene`) and a light rig: both are kept and neither is seen.
  const backdrop = await Backdrop.create({ placeholder: flatPainting, ground: false, layers: [], fogPlanes: false, fog: { near: LOOK.fog.near, far: LOOK.fog.far, colorMix: 0 }, background: LOOK.background });
  backdrop.fog?.color.set(LOOK.fog.colour);
  backdrop.group.visible = false;
  group.add(backdrop.group);
  const lights = new LightRig({ palette: backdrop.palette, shadows: false });
  for (const l of [lights.key, lights.fill, lights.rim, lights.ambient, lights.practical]) l.visible = false;
  group.add(lights.group);

  mark('backdrop');
  const stage = buildLakeStage({ ...(opts.quality ? { quality: opts.quality } : {}) });
  // Enable real-time dynamic 2048x2048 PCFShadowMap shadows on Lake Macalania's moon key light
  stage.key.castShadow = true;
  stage.key.shadow.mapSize.set(opts.quality === 'low' ? 1024 : 2048, opts.quality === 'low' ? 1024 : 2048);
  stage.key.shadow.camera.near = 2;
  stage.key.shadow.camera.far = 120;
  stage.key.shadow.camera.left = -12;
  stage.key.shadow.camera.right = 12;
  stage.key.shadow.camera.top = 12;
  stage.key.shadow.camera.bottom = -12;
  stage.key.shadow.bias = -0.0005;
  stage.key.shadow.normalBias = 0.025;
  stage.key.shadow.radius = 2.2;
  stage.key.shadow.camera.updateProjectionMatrix();
  // Enforce PCFShadowMap (never PCFSoftShadowMap) cohesively with Chapters 2-6
  const lakeSkyMesh = stage.sky.mesh;
  const origLakeSkyRender = lakeSkyMesh.onBeforeRender;
  lakeSkyMesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origLakeSkyRender.call(lakeSkyMesh, renderer, scene, camera, geometry, material, batch);
    if (renderer?.shadowMap && (!renderer.shadowMap.enabled || renderer.shadowMap.type !== PCFShadowMap)) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
    }
  };
  // Transparent real-time PCFShadowMap receiver layered cleanly over MirrorIce (hidden during mirror reflection pass & ice-break)
  const iceShadowGeo = new CircleGeometry(16, 48);
  const iceShadowMat = new ShadowMaterial({
    color: 0x05142c,
    opacity: 0.28,
    transparent: true,
    depthWrite: false,
    side: FrontSide,
  });
  const iceShadowCatcher = new Mesh(iceShadowGeo, iceShadowMat);
  iceShadowCatcher.name = 'lake-macalania-shadow-catcher';
  iceShadowCatcher.rotation.x = -Math.PI / 2;
  iceShadowCatcher.position.set(0, 0.006, -1.5);
  iceShadowCatcher.receiveShadow = true;
  iceShadowCatcher.castShadow = false;
  iceShadowCatcher.renderOrder = 2;
  const iceMesh = stage.ice.mesh;
  const origIceBefore = iceMesh.onBeforeRender;
  iceMesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    const prevVis = iceShadowCatcher.visible;
    iceShadowCatcher.visible = false;
    origIceBefore.call(iceMesh, renderer, scene, camera, geometry, material, batch);
    iceShadowCatcher.visible = prevVis;
  };
  group.add(stage.group, iceShadowCatcher);
  // Path A Spira 3D polish: luminous aurora pyreflies, world-space 3D battle VFX, and gentle matte front hero fill
  const heroFill = new DirectionalLight(0xcbe8ff, 0.55);
  heroFill.position.set(5, 9, 15);
  const pyreflies = new SpiraPyreflies({ theme: 'macalania', count: opts.quality === 'low' ? 90 : 190, radius: 15, height: 9, center: [0.5, 0, -2.5] });
  const vfx = new Spira3dVfx('ffx');
  const glyphs = new SpiraFaythGlyphs();
  const shadows = new SpiraContactShadows(0.014, 0.36);
  const livingWorld = new SpiraLivingWorld({ theme: 'macalania', lowEffects: opts.quality === 'low' });
  group.add(heroFill, pyreflies.points, vfx.group, glyphs.group, shadows.group, livingWorld.group);

  let markedBattleRoot: HTMLElement | null =
    typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.screen.battle-screen') : null;
  markedBattleRoot?.classList.add('screen--spira3d');

  const useMeshy = new URLSearchParams(search).get('lake') === 'meshy';
  const [{ SpiraHdPartySkin }, props] = await Promise.all([
    import('../engine/spira3d/SpiraHdPartySkin.ts'),
    loadProps({ base: import.meta.env.BASE_URL, warn: (m) => console.warn(m) }),
  ]);
  let models: Awaited<ReturnType<typeof loadLakeModels>> | null = null;
  let skin: {
    celebrating: boolean;
    sinkOf: (id: never) => { down: number; tilt: number };
    readonly listener: ReturnType<typeof tapDirector> extends never ? never : import('../engine/lake3d/beats.ts').BeatListener;
    update(dt: number): void;
    dispose(): void;
  };
  if (useMeshy) {
    models = await loadLakeModels({ base: import.meta.env.BASE_URL, heights: LAKE_NATIVE_HEIGHT, warn: (m) => console.warn(m) });
    skin = new LakeSkin({ host: group, models }) as unknown as typeof skin;
  } else {
    const hdSkin = await SpiraHdPartySkin.create({
      host: group,
      base: import.meta.env.BASE_URL,
      biome: 'macalania',
      eager: ['tidus', 'yuna', 'rikku', 'wendigo', 'lake-guardian-a', 'lake-guardian-b'],
      extraActors: ['wendigo', 'lake-guardian-a', 'lake-guardian-b'],
    });
    skin = hdSkin as unknown as typeof skin;
  }
  mark('models-and-props');
  group.add(props.group);
  let cam: BattleCamera | null = null;
  const where = (id: string): [number, number, number] | null => {
    const actor = group.parent?.children.find((c) => c instanceof PaintedActor && c.name === id);
    if (!actor) return null;
    const p = actor.getWorldPosition(new Vector3());
    return [p.x, p.y, p.z];
  };
  const FOES = [WENDIGO_ID, LAKE_GUARDIAN_A_ID, LAKE_GUARDIAN_B_ID];
  const isDown = (id: string): boolean => {
    const actor = group.parent?.children.find((c): c is PaintedActor => c instanceof PaintedActor && c.name === id);
    if (!actor) return true; // never staged
    const stone = (actor as unknown as { u?: { desaturate?: { value: number } } }).u?.desaturate?.value ?? 0;
    return actor.lifeState === 'down' || !actor.visible || actor.alpha < 0.05 || stone > 0.5;
  };
  let breakDone: (() => void) | null = null;
  const director = new CameraDirector(where, {
    finished: () => FOES.every(isDown),
    start: () => {
      skin.celebrating = true;
      vfx.setActiveAnchor(null);
      epilogue.start();
      return new Promise<void>((resolve) => {
        breakDone = resolve;
      });
    },
  });
  const epilogue = new Epilogue((n) => {
    if (!eyeCandy.reduceMotion) cam?.shake(n === 0 ? 0.16 : 0.3, n === 0 ? 700 : 950);
  });
  const windupFor = new Set<string>(['wendigo', LAKE_GUARDIAN_A_ID, LAKE_GUARDIAN_B_ID, ...LAKE_AEONS]);
  const pendingVfxTimers = new Set<number>();
  let disposed = false;
  const vfxListener = {
    open: (actorId: string, kind: string, lead: number, abilityId?: string) => {
      skin.listener.open?.(actorId, kind, lead, abilityId);
      if (disposed) return;
      const pos = where(actorId);
      if (pos) {
        vfx.setActiveAnchor(pos);
        const vKind = classifyAbilityVfx(abilityId, kind, actorId);
        if (kind === 'summon') {
          glyphs.spawnSummonPillar(pos, 0.92);
        } else if (kind === 'cast' || kind === 'overdrive' || vKind === 'fire' || vKind === 'ice' || vKind === 'thunder' || vKind === 'water' || vKind === 'heal' || vKind === 'buff') {
          glyphs.spawnCastGlyph(pos, classifyFaythSchool(abilityId, kind, 'ffx'), kind === 'overdrive' ? 1.4 : 1.05);
        }
        const isEnemy = (FOES as readonly string[]).includes(actorId);
        const targetPos = isEnemy ? where('tidus') ?? pos : where(WENDIGO_ID) ?? pos;
        if (vKind === 'fire' || vKind === 'ice' || vKind === 'water' || vKind === 'dark' || vKind === 'holy' || vKind === 'blitzball') {
          vfx.spawnProjectile(vKind, pos, targetPos, 0.32, 1.0);
        }
        if (vKind !== 'blitzball') {
          const tid = window.setTimeout(() => {
            pendingVfxTimers.delete(tid);
            if (!disposed) vfx.spawn(vKind, targetPos, kind === 'overdrive' ? 1.4 : 1.05);
          }, 240);
          pendingVfxTimers.add(tid);
        }
      }
    },
    windup: (actorId: string, kind: string, lead: number, abilityId?: string) => skin.listener.windup?.(actorId, kind, lead, abilityId) ?? 0,
    impact: (actorId: string, targetId: string | undefined, heavy: boolean) => {
      skin.listener.impact?.(actorId, targetId, heavy);
      if (group.parent) {
        const cur = Number(group.parent.userData['spiraImpactPulse'] ?? 0);
        group.parent.userData['spiraImpactPulse'] = Math.max(cur, heavy ? 0.95 : 0.45);
      }
    },
    close: (actorId: string) => skin.listener.close?.(actorId),
  };
  const directed = tapDirector(director.shotDirector, vfxListener, windupFor);
  let layersNow: readonly number[] = [];
  const none = { down: 0, tilt: 0 };
  skin.sinkOf = (id) => {
    if (layersNow.length === 0) return none;
    const at = where(id);
    return at ? sinkFor(layersNow, at[0], at[2]) : none; // whoever stands on a layer falls with it
  };
  if (import.meta.env.DEV) (globalThis as { __lake3d?: unknown }).__lake3d = { skin, models, stage, director, epilogue, props, timings };

  const toRig = (r: (typeof RIGS)[string]): CameraRig => ({ position: [...r.position], lookAt: [...r.lookAt], fov: r.fov, ...(r.sway === undefined ? {} : { sway: r.sway }) });
  const rigs = Object.fromEntries(Object.entries(RIGS).map(([k, v]) => [k, toRig(v)])) as SceneBuild['rigs'];
  const partySlots = [...PARTY_SLOTS, ...BENCH_SLOTS.map((s) => [...s] as Spot)].map((s) => new Vector3(s[0], s[1], s[2]));
  const enemySlots = WENDIGO_LAKE_SLOTS.enemy.map((s) => new Vector3(s[0], s[1], s[2]));

  let clock = 0;
  let crisisBlend = 0;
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
  const tmpPos = new Vector3();
  const build: SceneBuild = {
    group,
    backdrop,
    lights,
    particles: [],
    rigs,
    partySlots,
    enemySlots,
    partyHeight: PARTY_HEIGHT,
    enemyHeight: WENDIGO_HEIGHT,
    ...WENDIGO_LAKE_3D_STAGING,
    shotDirector: directed,
    palette: useMeshy
      ? LAKE_PALETTE
      : {
          ...LAKE_PALETTE,
          filmic: true,
          exposure: 1.06,
          bloomThreshold: 1.08,
          bloomStrength: 0.22,
          anamorphic: 0.24,
          anamorphicTint: [0.68, 0.96, 1.0],
          sunGlow: [0.58, 0.80, 0.075],
          sunColor: [0.58, 0.98, 0.88],
        },
    ownGrade: true, // the palette above is the whole grade: the painted chapters' eye-candy post would blow the aurora out
    bindCamera(c: BattleCamera | null): void {
      cam = c;
      director.bind(c);
      c?.snapTo('opening'); // the battle camera is made on `idle`; the scene opens on the fly-in's first key, so no frame of the fight shows from the wrong place before the flight starts
    },
    update(dt: number): void {
      if (!markedBattleRoot && typeof document !== 'undefined') {
        markedBattleRoot = document.querySelector<HTMLElement>('.screen.battle-screen');
        markedBattleRoot?.classList.add('screen--spira3d');
      }
      clock += dt;
      updateBrotherhoodWater(clock);
      lights.update(dt);
      stage.update(clock);
      livingWorld.update(clock, dt);
      const targetCrisis = Math.max(0, Math.min(1, Number(group.parent?.userData['spiraBossCrisis'] ?? 0)));
      crisisBlend += (targetCrisis - crisisBlend) * (1 - Math.exp(-dt * 2.4));
      pyreflies.setIntensity(1 + crisisBlend * 1.15, 1 + crisisBlend * 0.45);
      pyreflies.update(clock);
      glyphs.update(dt);
      vfx.update(dt);
      director.update(dt);
      const frame = epilogue.update(dt);
      if (breakDone && epilogue.time >= EPILOGUE.length) {
        breakDone(); // the break is over: the presenter goes on to the victory beat, under the white
        breakDone = null;
      }
      layersNow = frame.ice.layers;
      iceShadowCatcher.visible = layersNow.length === 0;
      stage.epilogue(frame);
      skin.update(dt);
      shadows.beginFrame();
      const parentScene = group.parent;
      if (parentScene) {
        const liveStatuses = parentScene.userData['spiraStatuses'] as Record<string, readonly string[]> | undefined;
        for (const child of parentScene.children) {
          if (!(child instanceof PaintedActor)) continue;
          const active = child.visible && child.lifeState !== 'down' && child.alpha >= 0.05 && layersNow.length === 0;
          if (!active) {
            vfx.syncStatusAura(child.name, null, null);
            continue;
          }
          child.getWorldPosition(tmpPos);
          const r = child.name === WENDIGO_ID ? 1.25 : child.name === LAKE_GUARDIAN_A_ID || child.name === LAKE_GUARDIAN_B_ID ? 0.8 : 0.66;
          shadows.sync(child.name, tmpPos.x, tmpPos.y, tmpPos.z, r, child.alpha);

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
          vfx.syncStatusAura(child.name, found ? [tmpPos.x, tmpPos.y, tmpPos.z] : null, found);
        }
      }
      shadows.endFrame();
    },
    dispose(): void {
      disposed = true;
      for (const tid of pendingVfxTimers) window.clearTimeout(tid);
      pendingVfxTimers.clear();
      markedBattleRoot?.classList.remove('screen--spira3d');
      markedBattleRoot = null;
      const g = globalThis as { __lake3d?: { skin?: unknown } };
      if (g.__lake3d?.skin === skin) delete g.__lake3d; // not a newer scene's handle
      director.dispose();
      skin.dispose(); // frees the models
      livingWorld.dispose();
      shadows.dispose();
      glyphs.dispose();
      vfx.dispose();
      pyreflies.dispose();
      heroFill.dispose();
      iceShadowCatcher.removeFromParent();
      iceShadowGeo.dispose();
      iceShadowMat.dispose();
      props.dispose();
      stage.dispose();
      lights.dispose();
      backdrop.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
  return build;
};
