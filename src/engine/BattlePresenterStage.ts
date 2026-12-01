/**
 * The painted battle field: one {@link PaintedActor} per live combatant, the
 * camera rigs, the VFX bank and the world->screen projection the HUD and the
 * damage numerals position themselves with.
 *
 * This is the only half of the presenter that touches Three.js. It implements
 * {@link BattleStage} from `BattlePresenterPorts.ts`, which is what keeps
 * `BattlePresenter.ts` headless and unit-testable.
 */

import { Vector3, type PerspectiveCamera, type Scene } from 'three';
import type { AnyCombatant, BattleState, CombatantId, Side } from '../battle/common/types.ts';
import { ART_KEY, artCandidatesFor, characterUrl, resolveArt, resolvePoseMap, summonArtId, worldHeightFor } from './BattlePresenterArt.ts';
import { figureHeight, formPlanScale, partyStature, sceneOwnHeight, STATURE_KEY } from './PartyStature.ts';
import { formLiftFor } from './FormLift.ts'; // a scene's lift for one form's painting (`SceneStaging.formLifts`: Penance's half disc, FFX only)
import { backToShared, statureOf } from './SharedHeight.ts';
import { inArtNamespace } from '../data/art/artNamespace.ts';
import { artUrl, tryLoadTexture } from './PaintedArt.ts';
import { paintedPoses } from './EnemyActionPose.ts';
import type { ArrivalClock, BattleStage, Point2, VfxPort } from './BattlePresenterPorts.ts';
import { arrivalsOf, type ArrivalCleanup, type ArrivalDirectors } from './StageArrivals.ts';
import type { BattleCamera } from './BattleCamera.ts';
import { PaintedActor } from './PaintedActor.ts';
import { tryRigFigure, type BuiltFigure } from './rig/RigStage.ts'; // the rig: one painting cut into parts, when the figure has a gated one (docs/plans/rig-review.md)
import { unregisterRigUse } from './rig/RigLoad.ts';
import { figureKind, figureSpec, type FigureEnv } from './StageFigureRequest.ts'; // lane "prebuild": the question a figure answers, one function for the stage and the demo's prebuild
import { takeParkedFigure } from './FigureCache.ts';
import { tagRimFigure } from './look/pro/RimFigures.ts'; // r63-play: which figures the rim mask flags besides the bosses (the party with `?partyrim=off`, Mortiorchis)
import { attachBossClean, tickBossClean } from './look/pro/BossClean.ts'; // lane boss-matte: the two re-cut bosses draw no rim light and cast their shadow under their footprint (`?boss=clean`, off by default)
import { HitEffects } from './VFX.ts';
import { LOW_EFFECTS_SPARK_SHARE, StillCamera, type ComfortFlags } from './ComfortCamera.ts';
import { CAMERA_PRESETS, PresetCamera, type CameraPresetSpec } from './CameraPreset.ts';
import type { SceneSlots } from '../scenes/index.ts';
import { solveFormation, type FormationMember } from './Formation.ts';
import { occludersOf, visibilityOf, type DepthRect, type ScreenRect } from './ScreenRects.ts';
import { laneFrom, relaxActorsOf, relaxField } from './StageRelax.ts';
import { TargetHighlight } from './TargetHighlight.ts';
import { HoldableCamera } from './TargetFrameHold.ts';
import { stageCamera } from './StageFacing.ts';
import { departureKindOf } from './BattlePresenterDepartures.ts';
import { disposeStoneShards, stoneShatter } from './StoneShards.ts';
import { layProneFigures, slideEaseDt } from './ProneLay.ts';
import { holdHeads } from './HeadLockStage.ts';
import { downWithoutKoPainting } from './KoFallback.ts';
import { cutRigsOf } from './motion/CutRig.ts';
import { PartRings, type ParentPose, type PartAnchor } from './PartAnchors.ts';
import * as SA from './StageAnchors.ts';
import { stageSpellFx, type StageSpellFxOptions } from './spellfx/stageSpellFx.ts';
import type { SpellFxLayer } from './spellfx/SpellFxLayer.ts';
import { StageMotion } from './motion/StageMotion.ts'; // r38-motion RUN-IN's field: painted spans, camera truck, smear
import { profileOfActor } from './motion/Silhouette.ts'; // r391-reach: a painting's rows, for the strike
import { PyreflyStage } from './PyreflyStage.ts';
import { StageEntrances, type EntranceActor } from './entrance/StageEntrances.ts'; // E-PYRE: the boss entrance (decision 61e)
import { PhaseLighting, type GradeTarget } from './PhaseLighting.ts';
import { phaseForFlags, phaseForFormation } from './phaseCanon.ts';
import { KEY_FEATURES, featureRect } from './keyFeatures.ts';
import { attachFootOcclusion, contactShadowStyle, disposeFootOcclusion, groundLumaOf } from './ContactShadow.ts';
import { heldOffStage } from './SummonStaging.ts';
import { paceRate } from './pace.ts';
import { ItemOrbStage } from './ItemOrbStage.ts'; // FFX item gesture: the orb of light and the hand it leaves (`BattlePresenterItem.ts`)
import { SOFT_BLOOM_CAP, softWash } from './flashRules.ts'; // PR-0032: REDUCE FLASHES
import { impactsOwned, withOwnImpacts } from './ownImpacts.ts'; // a scene that draws its own hits (`SceneStaging.ownImpacts`)
import { StageArt } from './StageArt.ts';
import type { StageHost } from './TextureStager.ts';
import { classifyAbilityVfx, type Spira3dVfx, type VfxKind } from './spira3d/Spira3dVfx.ts';

export interface PaintedStageOptions {
  scene: Scene;
  camera: PerspectiveCamera;
  battleCamera: BattleCamera;
  slots: SceneSlots;
  /** The WebGL canvas, for projecting world points into CSS pixels. */
  canvas: HTMLCanvasElement;
  /** Overlay element the screen flash paints into. Optional. */
  overlayRoot?: HTMLElement | null;
  /** Rim colour handed down from the scene's light rig. */
  rim?: { color: number | string; dir: [number, number] };
  /** Mid-battle entrances by combatant id. Defaults to what the scene published (`StageArrivals.ts`). */
  arrivals?: ArrivalDirectors;
  /** The spell effects' skin, overlay hook, quality tier and flash rules (`spellfx/`). Without `overlay` they never draw. */
  spellFx?: Pick<StageSpellFxOptions, 'game' | 'overlay' | 'quality' | 'flash' | 'rate' | 'onLand'>;
  /** The location's key, for its pyrefly canon row (`pyreflyCanon.ts`). */
  sceneKey?: string;
  /** The renderer's grade, which D-224's phase lighting turns (`PhaseLighting.ts`). */
  grade?: GradeTarget | null;
  /**
   * REDUCE FLASHES (PR-0032), read live: phase lighting lands without its tween, every screen wash and flash on a fighter runs
   * through `flashRules.ts` (35 % peak, white turns ivory, covers stay opaque but dim) and the bloom at a blow peaks at 35 %.
   * `BattleScreen` wires it to the setting; absent reads as off.
   */
  reduceFlashes?: () => boolean;
  /** REDUCE MOTION and LOW EFFECTS (D-285, `ComfortCamera.ts`), read live. Absent = both off. */
  comfort?: () => ComfortFlags;
  /**
   * CHAPTER FRAMING's plan is still to land (`fx/mix/MaxMix.ts` `framingPlanOwed`): it re-sizes a boss in one frame, so the boss entrance lets no figure in before it has
   * (`entrance/StageEntrances.ts`, FOC44A-05). Read live. Absent = never owed, as for a stage with no framing.
   */
  planOwed?: () => boolean;
  /** The opening's wait for that plan (`fx/mix/MaxMix.ts` `framingPlanSettled`): resolves once it has landed or been given up. Absent = nothing to wait for. */
  planSettled?: () => Promise<void>;
  /** The installed master is up and the resting camera has not gone onto it (`framingArrivalOwed`). Absent = never. */
  arrivalOwed?: () => boolean;
  /** Camera comfort preset (fb2-0929 options, default `current` = untouched; `CameraPreset.ts`). */
  cameraPreset?: () => CameraPresetSpec;
  /** The renderer, so a master the art governor loads is uploaded ahead of its swap (release 39.1, `TextureStager.ts`); without it the swap is release 39's. */
  renderer?: StageHost;
  /** The hidden `fxRig` setting, read live: false draws every figure as its painting set. Absent reads as on (`?rig=on|off` overrides it; `rig/RigLoad.ts`). */
  rigs?: () => boolean;
}

interface StagedActor {
  actor: PaintedActor;
  side: Side;
  slot: number;
  artId: string;
  kind: 'party' | 'enemy';
  /** Poses with a painting of their own, not a fallback (`paints`, `EnemyActionPose.ts`). */
  painted: ReadonlySet<string>;
  /** True for a destructible part of a larger machine (Vegnagun's leg). */
  isPart?: boolean;
  /** The machine this is a part of, when `isPart`. */
  parentId?: CombatantId;
  /** Set for a figure-less part placed on its parent (`PartAnchors.ts`); the solver never moves it. */
  anchor?: PartAnchor;
  /** Stood on its scene's `enemySpots` entry; the solver and the relaxation leave it there. */
  pinned?: boolean;
}

/** Colour a VFX key plays in. Unknown keys fall through to the generic impact. */
const VFX_COLOURS: Readonly<Record<string, number>> = {
  fire: 0xff8a4a,
  ice: 0x9fe4ff,
  lightning: 0xfff08a,
  thunder: 0xfff08a,
  water: 0x6fd0ff,
  holy: 0xfff6d0,
  heal: 0x9dffc4,
  cure: 0x9dffc4,
  pyrefly: 0x9dffc4,
  slash: 0xffffff,
  impact: 0xdff0ff,
  dark: 0xb08aff,
};

export class PaintedStage implements BattleStage {
  /** The battle camera behind the FFX-2 target-frame hold (`TargetFrameHold.ts`, PR-0150). */
  readonly camera: HoldableCamera;
  readonly vfx: VfxPort;
  /** True when the scene owns its impacts (`SceneStaging.ownImpacts`) OR a Flagship 3D stage is mounted (so Spectacle's 2D hit overlays stay off while 3D VFX carry hits). */
  get ownImpacts(): boolean { return impactsOwned(this.opts.slots) || this.hasFlagship3d; }
  /**
   * The selection marks on the field — the accent pool and the quiet dim of
   * option B. The HUD drives it; the debug API reads it back.
   */
  readonly highlight: TargetHighlight;

  private readonly opts: PaintedStageOptions;
  /** Mounted Flagship 3D VFX bank (`Spira3dVfx`) when a Flagship 3D arena is active, else null (legacy 2D). */
  private readonly spira3dVfx: Spira3dVfx | null;
  /** True when a Flagship 3D stage (`spira3d`, `wendigo-lake` 3D, or `yrp3d`) is mounted in `opts.scene`. */
  private readonly hasFlagship3d: boolean;
  /** Pending rich 3D VFX context from `vfx.land()` consumed on the synchronized `vfx.impact()` frame. */
  private readonly pending3dLand = new Map<CombatantId, { kind: VfxKind; crit: boolean; hitIndex: number; abilityId?: string }>();
  private readonly actors = new Map<CombatantId, StagedActor>();
  private readonly hits: HitEffects;
  private readonly scratch = new Vector3();
  private readonly ground = new Vector3();
  private readonly paintScratch = new Vector3();
  private readonly quad: [Vector3, Vector3, Vector3, Vector3] = [
    new Vector3(),
    new Vector3(),
    new Vector3(),
    new Vector3(),
  ];
  /** HUD panel rectangles that count as occluders. Published by the HUD. */
  private panels: ScreenRect[] = [];
  private flashEl: HTMLElement | null = null;
  /**
   * The state last staged from. The engines hand out their live state object,
   * so this is also where {@link arrive} finds a combatant revealed mid-fight.
   */
  private lastState: BattleState | null = null;
  private readonly arrivals: ArrivalDirectors;
  /** What each arrival left on the field, undone when that figure leaves it. */
  private readonly arrivalCleanups = new Map<CombatantId, ArrivalCleanup>();
  /** The rings a figure-less part wears on its parent (Vegnagun's Bulwarks and Redoubts, D-044). */
  private readonly partRings: PartRings;
  /** The B1 spell effects (option B); `impact` skips the bloom where they carry the hit. */
  readonly spellFx: SpellFxLayer;
  private readonly unhookSpellFx: () => void;
  /** RUN-IN's field (r38-motion, FFX-2 only): where each painted shape stands, the camera truck, the smear. */
  readonly motion: StageMotion;
  /** A-5 / A-6 / D-225: the dissolve's lights, the lens band and held motes (`PyreflyStage.ts`). */
  private readonly pyreflies: PyreflyStage;
  /** E-PYRE (decision 61e): the enemy and aeon figures this field builds wait unseen for the opening to let them in; off until the screen turns it on (`setEntrances`). */
  private entrances: StageEntrances | null = null;
  /** True while {@link stage} builds the field: the figures `add` makes then are held for their entrance. */
  private staging = false;
  /** D-224 phase lighting: the presenter's `lighting` port (`BattlePresenterPhase.ts`). */
  readonly lighting: PhaseLighting;
  /** A-8: the floor's luma, which sets how strong a contact shadow must be to read on it (`ContactShadow.ts`). */
  private readonly groundLuma: number | null;
  /** Release 39: which master of each painting the figures draw from, measured against the camera that is looking at them (`StageArt.ts`). */
  readonly art: StageArt;
  /** The FFX item gesture's light: an orb tossed from the user's hand, a glow around the user (`ItemOrbStage.ts`); idle unless an FFX chapter's item use asks for it. */
  private readonly itemOrb: ItemOrbStage;

  /** The scene's shot director (`SceneStaging.shotDirector`), which `BattleMoments` asks before it moves the camera for a beat; absent for every scene but the hidden Fayth chapter's. */
  get shotDirector(): SceneSlots['shotDirector'] {
    return this.opts.slots.shotDirector;
  }

  constructor(opts: PaintedStageOptions) {
    this.opts = opts;
    const vfxNode = typeof opts.scene.getObjectByName === 'function' ? opts.scene.getObjectByName('spira3d-vfx') : undefined;
    this.spira3dVfx = (vfxNode?.userData?.['spira3dVfx'] as Spira3dVfx | undefined) ?? null;
    this.hasFlagship3d =
      this.spira3dVfx !== null ||
      vfxNode !== undefined ||
      (Array.isArray(opts.scene.children) && opts.scene.children.some((c) => c.name.startsWith('spira3d:')));
    this.partRings = new PartRings(opts.scene, (path) => tryLoadTexture(artUrl(path))); // a floor ring's painting (the Keeper's glyphs, `FloorDecal`); a missing file leaves the ring
    this.groundLuma = groundLumaOf(opts.scene);
    this.arrivals = opts.arrivals ?? arrivalsOf(opts.scene);
    this.highlight = new TargetHighlight({
      actor: (id) => this.actor(id),
      staged: () => this.staged(),
    });
    const still = (): boolean => opts.comfort?.().reduceMotion === true;
    opts.battleCamera.swayOff = still;
    const preset = new PresetCamera(opts.battleCamera, opts.cameraPreset ?? (() => CAMERA_PRESETS.current));
    this.camera = stageCamera(new StillCamera(preset, still), opts.slots.fixedCamera); // FF7's fixed angle when the scene asks (StageFacing.ts)
    this.hits = new HitEffects(
      { size: 4.2, coreColor: 0xffffff, edgeColor: 0x9fd8ff, arc: 2.45, thickness: 0.075 },
      { count: 110, speed: 6.4, life: 0.5, size: 10, bias: [0.4, 0.45, 0.2], focus: 0.5 },
      { color: 0xdff0ff, size: 3.0 },
    );
    if (!this.hasFlagship3d) opts.scene.add(this.hits);
    // On Flagship 3D stages, suppress the flat 2D SpellFxLayer overlay pass while keeping 100% of
    // `spellFx` timing, update(), land(), pendingLand(), markIn(), fly(), onLand, and snapshot() intact!
    const spellFxOpts = this.hasFlagship3d && opts.spellFx
      ? { ...opts.spellFx, overlay: undefined }
      : opts.spellFx;
    const fx = stageSpellFx({ ...spellFxOpts, canvas: opts.canvas, projectRect: (id) => this.projectRect(id) });
    this.spellFx = fx.layer;
    this.unhookSpellFx = fx.unhook;
    this.pyreflies = new PyreflyStage(opts.scene, () => this.spellFx.quality, opts.sceneKey, opts.camera);
    this.lighting = new PhaseLighting({
      scene: opts.scene,
      grade: opts.grade,
      figures: () => [...this.actors.values()].map((s) => s.actor),
      partyCentre: () => this.partyFloorCentre(),
      baseRim: { color: opts.rim?.color ?? 0xbfe0ff, strength: opts.rim ? 0.8 : 0.7 },
      ...(opts.reduceFlashes ? { reduceFlashes: opts.reduceFlashes } : {}),
    });
    this.itemOrb = new ItemOrbStage(
      opts.scene,
      (id) => {
        const staged = this.actors.get(id);
        return staged ? { actor: staged.actor, artId: staged.artId } : undefined;
      },
      () => paceRate('action') * (opts.spellFx?.rate?.() ?? 1),
    );
    this.vfx = withOwnImpacts(this.makeVfxPort(), impactsOwned(opts.slots)); // a scene that draws its own hits has the shared impact effects off (`ownImpacts.ts`); any other scene keeps this very port
    this.art = new StageArt({
      actors: () => [...this.actors.values()].map((s) => s.actor),
      party: () => [...this.actors.values()].filter((s) => s.kind === 'party').map((s) => s.actor),
      camera: opts.camera,
      canvas: opts.canvas,
      battleCamera: opts.battleCamera,
      ...(opts.spellFx?.game ? { game: opts.spellFx.game } : {}),
      ...(opts.renderer ? { host: opts.renderer } : {}),
    });
    this.motion = new StageMotion({
      scene: opts.scene,
      camera: opts.battleCamera,
      quadOf: (id, out, pose) => {
        const s = this.actors.get(id);
        if (!s) return null;
        const other = pose && !s.anchor ? s.actor.poseShape(pose) : null; // r391-reach: the pose a blow ends on, not yet showing
        const q = other ? other.corners : s.anchor ? this.anchoredQuad(s) : s.actor.contentQuad(out);
        if (q !== out) for (let i = 0; i < 4; i++) out[i]!.copy(q[i]!);
        return out;
      },
      figure: (id) => this.actors.get(id)?.actor,
      view: () => this.motionView(),
      cutRigs: (runner) => cutRigsOf(this, this.camera, runner, (r) => preset.shotRig(r)),
      realRig: (asked) => preset.shotRig(asked), // r391-reach: the strike reads the rig the first hit's cut really lands on
      lowEffects: () => opts.comfort?.().lowEffects === true,
      warmFor: () => this.smearWarmId(),
      profileOf: (id, pose) => {
        const s = this.actors.get(id);
        return s && !s.anchor ? profileOfActor(s.actor, pose) : undefined; // a figure-less part has no painting: its box stands in
      },
    });
    opts.battleCamera.proRig.setBoxes((id) => this.proBox(id)); // `?camera=pro`: where each figure's painted box stands, for the directed camera's never-crop dolly (read only while a directed shot plays)
  }

  /** A figure's painted box in world space (the directed camera's fit): the four corners of its alpha box, or of its anchored part. Null when it is not on the field. */
  private proBox(id: string): { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number } | null {
    const s = this.actors.get(id);
    if (!s) return null;
    const q = s.anchor ? this.anchoredQuad(s) : s.actor.contentQuad(this.quad);
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const c of q) {
      b.x0 = Math.min(b.x0, c.x); b.x1 = Math.max(b.x1, c.x);
      b.y0 = Math.min(b.y0, c.y); b.y1 = Math.max(b.y1, c.y);
      b.z0 = Math.min(b.z0, c.z); b.z1 = Math.max(b.z1, c.z);
    }
    return b;
  }

  /**
   * The canvas's size and the part of it the window shows, in canvas px (`StageMotionPort.view`): the upright phone shows a slice of a
   * wider field, and a girl outside the slice is out of the frame the player has (round 21, PR-0364). Whole canvas where it cannot be read.
   */
  private motionView(): { w: number; h: number; l?: number; r?: number; t?: number; b?: number } {
    const canvas = this.opts.canvas;
    const w = canvas.clientWidth || 1600;
    const h = canvas.clientHeight || 900;
    const box = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
    if (!box || !(box.width > 0) || !(box.height > 0) || typeof window === 'undefined' || !(window.innerWidth > 0)) return { w, h };
    const frac = (lo: number, hi: number): [number, number] => [Math.min(1, Math.max(0, lo)), Math.min(1, Math.max(0, hi))];
    const [fl, fr] = frac(-box.left / box.width, (window.innerWidth - box.left) / box.width);
    const [ft, fb] = frac(-box.top / box.height, (window.innerHeight - box.top) / box.height);
    if (fr <= fl || fb <= ft) return { w, h };
    return { w, h, l: fl * w, r: fr * w, t: ft * h, b: fb * h };
  }

  /** FFX-2 only (RUN-IN is the one user of the smear): which party figure's painting builds the smear's program in the opening; none under REDUCE MOTION, which never runs. */
  private smearWarmId(): CombatantId | undefined {
    if (this.opts.spellFx?.game !== 'ffx2' || this.opts.comfort?.().reduceMotion === true) return undefined;
    for (const [id, s] of this.actors) if (s.kind === 'party') return id;
    return undefined;
  }

  // ------------------------------------------------------------------ staging

  /**
   * Build an actor for every combatant that is on the field right now.
   *
   * Explicitly the active party, the summoned aeon and the enemy formation —
   * **not** every combatant in the record. A bench member and a form waiting
   * off-stage are both in `state.combatants`, and staging them would pile a
   * second Wakka onto slot 0.
   */
  async stage(state: BattleState): Promise<void> {
    this.lastState = state;
    const ids = new Set<CombatantId>([
      ...state.activeIds,
      ...(state.aeonIds ?? (state.aeonId ? [state.aeonId] : [])),
      ...state.enemyIds,
    ]);
    // Destructible parts are separate combatants that still need drawing.
    for (const c of Object.values(state.combatants)) {
      if (c.flags.isPart && !c.flags.hidden && !c.removed) ids.add(c.id);
    }

    for (const id of [...this.actors.keys()]) {
      if (!ids.has(id)) this.removeCombatant(id);
    }

    const live = [...ids]
      .map((id) => state.combatants[id])
      .filter((c): c is AnyCombatant => !!c && !c.flags.hidden && !c.removed);
    this.staging = true; // E-PYRE: the enemies and aeons built in this call are held for the opening (`add`)
    try {
      await Promise.all(live.map((c) => this.add(c)));
    } finally {
      this.staging = false;
    }
    // Only after every actor exists: the solver needs each fiend's real world
    // height, which is not known until its idle painting has loaded.
    this.applyFormation();
    // PR-0181 (FFX): a re-stage while an aeon is out keeps the party off the field (`SummonStaging.ts`).
    if (state.aeonId) for (const id of state.activeIds) this.actors.get(id)?.actor.setAlpha(0);
    // D-224: a Vegnagun link's seam re-stages the field (FFX-2, Ch V).
    const link = phaseForFormation(state.enemyIds);
    if (link) this.lighting.phase(link);
  }

  /** The party's centre on the floor, for the phase floor glow; null with no party staged. */
  private partyFloorCentre(): { x: number; z: number } | null {
    let n = 0;
    let x = 0;
    let z = 0;
    for (const s of this.actors.values()) {
      if (s.kind !== 'party') continue;
      x += s.actor.position.x;
      z += s.actor.position.z;
      n++;
    }
    return n ? { x: x / n, z: z / n } : null;
  }

  /** What a figure's request reads of this stage (`StageFigureRequest.ts`). */
  private figureEnv(): FigureEnv {
    return { slots: this.opts.slots, rim: this.opts.rim, rigs: this.opts.rigs, groundLuma: this.groundLuma, game: this.lastState?.game };
  }

  /** Add (or replace) one combatant's actor. */
  async add(c: AnyCombatant, worldHeight?: number): Promise<PaintedActor | undefined> {
    this.removeCombatant(c.id);
    const kind = figureKind(c);
    // The mapped id first, then the raw ones, so a figure whose art has not
    // been renamed yet still shows its painting instead of a silhouette.
    // The scene's art namespace (`data/art/artNamespace.ts`, the experimental Leblanc chapter): every candidate is read from the namespaced set; none: the base art, as always.
    const art = await resolveArt(artCandidatesFor(c, this.opts.slots.artNamespace), kind);
    // What `PaintedActor` is asked for is one pure function (`StageFigureRequest.ts`), so the demo's prebuild asks the same question behind the picker (lane "prebuild").
    const spec = figureSpec(this.figureEnv(), c, art, worldHeight);
    const { artId, poses, size, anchor, request } = spec;
    // The rig first (its awaits all come before the figure exists), then the painting set made right here by the one `await PaintedActor.create` it always was: no extra tick between a built figure and what the presenter does with it.
    // A figure the demo's prebuild parked for this very question (`FigureCache.ts`) is taken instead, its textures already up and its programs built; with nothing parked this line is what it always was.
    const built: BuiltFigure = takeParkedFigure(this.opts.sceneKey, c.id, spec.fingerprint) ?? (await tryRigFigure(request)) ?? { actor: await PaintedActor.create(request.opts), rig: null };
    const actor = built.actor; actor.userData[ART_KEY] = artId; // the art id the battle says this figure is, for a model that stands in for the painting (`BattlePresenterArt.ART_KEY`)
    const planned = size.stature !== 1 ? size.stature : formPlanScale(this.opts.slots, c.id, artId, spec.shared, worldHeight); // a figure at a scene's form height is planned at the shared one too
    if (planned !== 1) actor.userData[STATURE_KEY] = planned; // the framing plans the party at the shared height, as before (`fx/mix/planFig.ts`)

    const spots = kind === 'party' ? this.opts.slots.party : this.opts.slots.enemy;
    const pin = kind === 'enemy' ? this.opts.slots.enemySpots?.[c.id] : undefined;
    const spot = pin ?? spots[Math.min(c.slot, spots.length - 1)] ?? spots[0] ?? [0, 0, 0];
    actor.position.set(spot[0], spot[1], spot[2]);
    const perch = formLiftFor(this.opts.slots, artId, actor.height); // a figure staged already in a lifted form (a re-stage mid-fight); 0 for every other, which is not touched
    if (perch > 0) actor.setPerch(perch);
    // The poses with a painting of their own (a rigged figure: its keys), which `paints` answers from.
    const painted = built.rig ? new Set(built.rig.rigKeys) : paintedPoses(artId, poses, characterUrl);
    // Already down when staged: snap to it (`immediate`: no topple on frame one). Seymour's
    // body (D-046) is the one enemy that stays down; a figure with no KO painting lies down.
    if (!c.alive && (c.side === 'party' || departureKindOf(c.id) === 'body')) {
      actor.setPose('ko', { immediate: true });
      if (c.side === 'party') downWithoutKoPainting(actor, 0); // VP-1001-04
      else if (!painted.has('ko')) void actor.lieDown(0); // D-301: a painted fall lies by itself
    }

    tagRimFigure(actor, c.id, c.side); // r63-play: the party (and aeons) and Seymour Flux's companion are known to the rim mask (`look/pro/RimFigures.ts`)
    attachBossClean(actor, artId, c.side); // lane boss-matte: a controller for Bahamut and Seymour Flux only (it acts only while `?boss=clean` / `?pack=demo` plays in Chapter I or IV)
    this.opts.scene.add(actor);
    actor.still = () => this.opts.comfort?.().reduceMotion === true;
    actor.softFlash = () => this.opts.reduceFlashes?.() === true; // PR-0032: REDUCE FLASHES softens every flash on this figure
    if (!anchor) this.pyreflies.stage(c.id, c.side, actor);
    if (this.staging && !anchor && c.side !== 'party') this.entrances?.hold(actor, c.id); // before it can be drawn: no frame shows it whole
    // A-8: a tight dark ellipse under the feet; a hovering figure keeps none.
    if (!anchor && !actor.levitates) attachFootOcclusion(actor.shadow, contactShadowStyle(this.groundLuma));
    this.actors.set(c.id, {
      actor,
      side: c.side,
      slot: c.slot,
      artId,
      kind,
      painted,
      // A destructible part is laid out along its machine rather than given a
      // lane of its own — Vegnagun's leg is not a fourth fiend.
      ...(c.flags.isPart ? { isPart: true } : {}),
      ...(c.flags.partOf ? { parentId: c.flags.partOf } : {}),
      ...(anchor ? { anchor } : {}),
      ...(pin ? { pinned: true } : {}),
    });
    if (anchor) {
      this.partRings.add(c.id, anchor);
      this.placeAnchored(c.id);
    }
    return actor;
  }

  // ---------------------------------------------------------- BattleStage API

  actor(id: CombatantId): PaintedActor | undefined {
    return this.actors.get(id)?.actor;
  }

  sideOf(id: CombatantId): Side | undefined {
    return this.actors.get(id)?.side;
  }

  /** The art id the combatant is drawn with (`BattleStage.artOf`; the real-motion table is keyed by it). */
  artOf(id: CombatantId): string | undefined {
    return this.actors.get(id)?.artId;
  }

  /** Its own painting for `pose`, not a fallback or a stand-in. See `BattleStage.paints`. */
  paints(id: CombatantId, pose: string): boolean {
    const staged = this.actors.get(id);
    return !!staged && !staged.actor.isPlaceholder && staged.painted.has(pose);
  }

  /** The pose of an FFX item use, with no flask in it. See `BattleStage.itemStance`. */
  itemStance(id: CombatantId): string | undefined {
    return this.itemOrb.stance(id);
  }

  /** Which standing slot this combatant is on. See `BattleStage.slotOf`. */
  slotOf(id: CombatantId): number | undefined {
    return this.actors.get(id)?.slot;
  }

  staged(): CombatantId[] {
    const ids = [...this.actors.entries()];
    ids.sort((a, b) => rank(a[1].side) - rank(b[1].side) || a[1].slot - b[1].slot);
    return ids.map(([id]) => id);
  }

  /** `cam`: the live camera, or the shot it is settling on for a HUD panel's layout (`BattleCamera.restCamera`, fb2-0929). */
  project(id: CombatantId, anchor: 'head' | 'chest' | 'feet' = 'head', cam: PerspectiveCamera = this.opts.camera): Point2 | null {
    const staged = this.actors.get(id);
    if (!staged) return null;
    const parent = staged.anchor ? this.parentPose(staged) : undefined;
    if (staged.anchor && parent) SA.anchoredAim(staged.anchor, parent, anchor, this.scratch);
    else if (anchor === 'chest') staged.actor.centerPoint(this.scratch);
    else if (anchor === 'feet') this.scratch.copy(staged.actor.position);
    else staged.actor.headPoint(this.scratch);
    this.scratch.project(cam);
    const rect = this.opts.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: rect.left + (this.scratch.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-this.scratch.y * 0.5 + 0.5) * rect.height,
    };
  }

  /**
   * The combatant's painted silhouette as a screen rectangle, in CSS pixels,
   * with its distance from the camera.
   *
   * Projects the four corners of the pose's **tight alpha box**
   * (`PaintedActor.contentQuad`) and takes their axis-aligned bounds, so the
   * rectangle hugs the figure instead of the padded PNG — a Yu Pagoda's plane
   * is most of a 1024-square canvas and only the middle strip of it is pagoda.
   * That is what makes a bracket scaled to this land on the fiend, and what
   * makes the 25%-coverage rule in the task mean what it says.
   *
   * Null for a combatant that is not staged, or while the canvas has no size.
   *
   * `shared` (r3941-heights): a hero the stage drew at his own height is read at the party's shared one (`SharedHeight.ts`), the figure the
   * formation relaxation has always settled the fiends against, so a taller or shorter party does not walk a fiend (and with it the phone's
   * camera fit and the colossi) off the place it stood. The default is the figure as drawn, which is what everything that shows it reads.
   */
  projectRect(id: CombatantId, cam: PerspectiveCamera = this.opts.camera, shared = false): DepthRect | null {
    const staged = this.actors.get(id);
    if (!staged) return null;
    const rect = this.opts.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const corners = staged.anchor ? this.anchoredQuad(staged) : staged.actor.contentQuad(this.quad);
    const k = shared && !staged.anchor ? statureOf(staged.actor) : 1;
    if (k !== 1) {
      staged.actor.getWorldPosition(this.ground);
      for (const c of corners) backToShared(c, this.ground, k);
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of corners) {
      c.project(cam);
      const x = rect.left + (c.x * 0.5 + 0.5) * rect.width;
      const y = rect.top + (-c.y * 0.5 + 0.5) * rect.height;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

    // Depth from the figure's own centre, not a corner: the corners of a plane
    // yawed 30 degrees differ by most of a unit, and a tie-break on one of them
    // flips which of two neighbours counts as "in front".
    staged.actor.centerPoint(this.scratch);
    if (k !== 1) backToShared(this.scratch, this.ground, k); // the centre of the figure at the shared height too: who stands in front of whom is read as it always was
    const depth = this.scratch.distanceTo(cam.position);

    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY, depth };
  }

  /** Every staged combatant's screen rectangle, keyed by id (`shared`: the heroes at the party's shared height, see {@link projectRect}). */
  screenRects(shared = false): Map<CombatantId, DepthRect> {
    const out = new Map<CombatantId, DepthRect>();
    for (const id of this.actors.keys()) {
      const r = this.projectRect(id, this.opts.camera, shared);
      if (r) out.set(id, r);
    }
    return out;
  }

  /**
   * How much of each combatant is clear **of other combatants**, 0..1.
   *
   * This is the one the x-ray fade answers to, and the separation is not
   * pedantry: fading the fiends in front of a target does nothing whatever
   * about a HUD card sitting on top of it, so triggering the fade off a
   * panel-inclusive number would fade the wrong things and still leave the
   * target hidden.
   */
  visibility(): Map<CombatantId, number> {
    return visibilityOf(this.screenRects());
  }

  /**
   * How much of each combatant is clear of *everything* — other combatants
   * **and** the HUD panels that have declared themselves ({@link setPanels}).
   *
   * The honest answer to "can the player see this fiend", and what the
   * formation is relaxed against, because a fiend standing under the turn list
   * is every bit as hidden as one standing behind the aeon. Measured live, it
   * is also how the Sensor card was caught opening squarely on top of the very
   * enemy the player had just aimed at.
   */
  visibilityInFrame(): Map<CombatantId, number> {
    return visibilityOf(this.screenRects(), this.panels);
  }

  /** Which staged combatants are covering `id`. Drives the x-ray fade. */
  occluders(id: CombatantId): CombatantId[] {
    return occludersOf(id, this.screenRects());
  }

  /**
   * HUD rectangles that cover the field — the command stack, the party-status
   * panel, the turn list. The HUD publishes them so `visibility()` counts a
   * fiend hidden behind a panel as hidden, which is the other half of "not
   * clearly visible".
   */
  setPanels(panels: readonly ScreenRect[]): void {
    this.panels = [...panels];
  }

  /**
   * Fade whatever is covering `id` down to `alpha`, and restore everything
   * else.
   *
   * The **fallback** path, not the main one: option B answers occlusion by
   * spreading the formation (see `Formation.ts`), and the x-ray fade was
   * option C's answer, which Bailey did not pick. It stays for the case the
   * layout genuinely cannot solve — Vegnagun's parts, which touch because they
   * are one machine — and for a scene whose slot table has not been re-laid
   * yet. Pass `null` to restore the field.
   */
  xray(id: CombatantId | null, alpha = 0.35): void {
    // A figure-less part is drawn on its parent's painting: fading the parent
    // to show the part would erase the very thing the ring marks (D-044).
    const anchored = id ? !!this.actors.get(id)?.anchor : false;
    const cover = id && !anchored ? new Set(this.occluders(id)) : new Set<CombatantId>();
    const off = heldOffStage(this); // PR-0181: the party stays off while an aeon is out
    for (const [otherId, staged] of this.actors) {
      const wanted = off.has(otherId) ? 0 : cover.has(otherId) ? alpha : 1;
      if (Math.abs(staged.actor.alpha - wanted) > 0.01) void staged.actor.fadeTo(wanted, 140);
    }
  }

  /**
   * Re-lay the enemy lane so no fiend's silhouette crosses another's.
   *
   * Runs after {@link stage}, over whoever actually ended up on the field, and
   * only moves **enemies** — the party's arc is FFX's own and is not ours to
   * restage. A scene's `SceneSlots.enemy` table stays the source of the lane's
   * extent (near/far z, left/right x are read off it), so a location still
   * decides where its fiends may stand; the solver only decides where in that
   * lane each one goes. See `Formation.ts` for the rule and the game-aware
   * case (both games).
   */
  applyFormation(): void {
    const members: FormationMember[] = [];
    for (const [id, staged] of this.actors) {
      // A figure-less part stands on its parent's painting, not in the lane (D-044).
      if (staged.kind !== 'enemy' || staged.anchor || staged.pinned) continue;
      const m: FormationMember = { id, height: staged.actor.height };
      if (staged.isPart) {
        m.isPart = true;
        if (staged.parentId) m.parentId = staged.parentId;
      }
      members.push(m);
    }
    if (members.length < 2) return;

    const lane = laneFrom(this.opts.slots.enemy);
    // A scene may pin the lane's x (Chapter 6: keep the Syndicate off Paine).
    if (this.opts.slots.enemyLaneX) lane.x = [...this.opts.slots.enemyLaneX];
    for (const slot of solveFormation(members, lane)) {
      const staged = this.actors.get(slot.id);
      if (!staged) continue;
      staged.actor.position.set(slot.spot[0], slot.spot[1], slot.spot[2]);
    }
  }

  /**
   * Push the fiends apart until their **projected** silhouettes clear
   * (`StageRelax.ts`). Runs while the field is being staged, **never while a
   * command is live**: moving enemies when the player has already opened a
   * menu was option D's idea, and Bailey did not pick it.
   *
   * Returns true only when the field is **settled**: nothing moved on this
   * call. False means "call me again" — either nothing could be measured yet
   * (no canvas), or the passes ran out before it converged.
   */
  relaxFormation(passes = 14): boolean {
    const rect = this.opts.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    if (this.actors.size < 2) return true;
    const field = {
      actors: relaxActorsOf(this.actors),
      rects: () => this.screenRects(true), // the fiends settle against the party at the shared height, as they always did (r3941-heights)
      panels: this.panels,
      camera: this.opts.camera,
      canvasW: rect.width,
      slots: this.opts.slots,
    };
    return relaxField(field, passes);
  }

  /** Swap a combatant's painting in place — form change, spherechange. */
  async setArt(id: CombatantId, baseArtId: string): Promise<void> {
    const artId = inArtNamespace(this.opts.slots.artNamespace, baseArtId); // a spherechange stays inside the scene's art namespace
    const staged = this.actors.get(id);
    if (!staged || staged.artId === artId) return;
    const before = staged.artId;
    staged.artId = staged.actor.userData[ART_KEY] = artId; // both at once, before the paintings load: a model that stands in for them swaps with the flash, not after the files
    const poses = await resolvePoseMap(artId, staged.kind);
    staged.painted = paintedPoses(artId, poses, characterUrl);
    this.fitFormHeight(id, staged, before, artId); // before the poses load, so their scale is solved at the new height
    const lift = formLiftFor(this.opts.slots, artId, staged.actor.height); // the scene's lift for this form: 0 for every figure but Penance's half disc, and the actor is touched only on the way into or out of a lifted form
    if (lift > 0 || formLiftFor(this.opts.slots, before, staged.actor.height) > 0) staged.actor.setPerch(lift);
    await staged.actor.loadPoses(poses, 'idle');
  }

  /**
   * The figure's height for the painting that has just replaced another (`SceneStaging.formHeights`): Yunalesca's first form stands at her wing tips and her second and third at the shared
   * boss height. Only a scene that names a height for the painting going out or the one coming in is touched; every other swap (a spherechange, a form whose scene names none) is left exactly as
   * it was. The numbers are `add`'s own (`figureHeight`, the ring and the shadow at the same radii for the same `ringScale`), so a form that goes back to the shared height gets today's bit for bit.
   */
  private fitFormHeight(id: CombatantId, staged: StagedActor, fromArt: string, toArt: string): void {
    const forms = this.opts.slots.formHeights;
    const c = this.lastState?.combatants[id];
    if (!forms || !c || staged.anchor || (forms[fromArt] === undefined && forms[toArt] === undefined)) return;
    const heights = { party: this.opts.slots.partyHeight ?? 1.82, enemy: this.opts.slots.enemyHeight ?? 4.1 };
    const size = figureHeight({ shared: worldHeightFor(c, heights), own: sceneOwnHeight(this.opts.slots, id, toArt), given: undefined, stature: partyStature(this.lastState?.game, c.side, id) });
    const k = size.ringScale;
    const party = staged.kind === 'party';
    staged.actor.setWorldHeight(size.height, { shadow: (party ? 0.62 : 1.5) * k, ring: (party ? 0.78 : 1.7) * k });
    // and the framing keeps reading her at the shared height while she stands at the form's: the key is set for her first painting and gone for the others, as `add` writes it
    const planned = size.stature !== 1 ? size.stature : formPlanScale(this.opts.slots, id, toArt, worldHeightFor(c, heights));
    if (planned !== 1) staged.actor.userData[STATURE_KEY] = planned;
    else delete staged.actor.userData[STATURE_KEY];
  }

  async addCombatant(
    id: CombatantId,
    opts: { artId: string; side: 'party' | 'enemy' | 'aeon'; slot: number },
  ): Promise<PaintedActor | undefined> {
    const stub = {
      id,
      name: id,
      side: opts.side,
      spriteKey: opts.side === 'aeon' ? summonArtId(this.lastState?.combatants[id], opts.artId) : opts.artId, // r50.1: a summoned aeon draws its combatant's art, not only the id the event names
      slot: opts.slot,
      alive: true,
      removed: false,
      flags: {},
    } as unknown as AnyCombatant;
    return this.add(stub);
  }

  /**
   * Stage a combatant revealed mid-fight and play its entrance. See
   * `BattleStage.arrive`; the scene's director, when it has one, is in
   * `StageArrivals.ts`.
   */
  async arrive(id: CombatantId, clock: ArrivalClock): Promise<PaintedActor | undefined> {
    const existing = this.actors.get(id)?.actor;
    if (existing) return existing;
    const c = this.lastState?.combatants[id];
    if (!c || c.removed) return undefined;
    const director = this.arrivals[id];
    const heights = { party: this.opts.slots.partyHeight ?? 1.82, enemy: this.opts.slots.enemyHeight ?? 4.1 };
    const actor = await this.add(c, director?.worldHeight?.(heights));
    if (!actor) return undefined;
    actor.setAlpha(0);
    if (!director) {
      await actor.fadeTo(1, clock.instant ? 0 : 520);
      return actor;
    }
    const spots = this.opts.slots.enemy;
    const cleanup = await director.play({
      ...clock,
      id,
      actor,
      other: (other) => this.actors.get(other)?.actor,
      enemySlot: (i) => (spots[i] ? [spots[i]![0], spots[i]![1], spots[i]![2]] : undefined),
      camera: this.opts.battleCamera,
      rect: (other) => this.projectRect(other),
      overlayRoot: this.opts.overlayRoot ?? null,
    });
    // Only if she is still here: a figure KO'd mid-entrance has already left.
    if (cleanup && this.actors.get(id)?.actor === actor) this.arrivalCleanups.set(id, cleanup);
    else cleanup?.();
    return actor;
  }

  /**
   * E-PYRE (decision 61e): hold the enemy and aeon figures this field builds unseen until the opening lets them in (`enter`), or stop. The battle screen turns it on for a real
   * fight of FFX or FFX-2 and leaves it off for a preview (no opening ever lets a figure in) and for FF7 (not Spira: no pyreflies); every other stage never holds a figure.
   */
  setEntrances(on: boolean): void {
    if (!on) {
      this.entrances?.settle(true, true); // switched off: every figure is on the field now, plan or no plan
      this.entrances = null;
      return;
    }
    if (this.entrances) return;
    this.entrances = new StageEntrances({
      spawn: (m) => this.pyreflies.emitter.spawn(m),
      hush: (a: EntranceActor, hushed) => this.pyreflies.hush(a as unknown as Parameters<PyreflyStage['hush']>[0], hushed),
      tracked: (id) => this.pyreflies.tracks(id),
      comfort: () => this.opts.comfort?.() ?? { reduceMotion: false, lowEffects: false },
      reduceFlashes: () => this.opts.reduceFlashes?.() === true,
      cameraAt: () => this.opts.camera.position,
      tier: () => this.spellFx.quality,
      planOwed: () => this.opts.planOwed?.() === true, // FOC44A-05: CHAPTER FRAMING's plan lands while the figure is unseen
    });
  }

  /** `BattleStage.enter`: the opening has begun. */
  enter(clock: Pick<ArrivalClock, 'instant'>): Promise<void> {
    return this.entrances?.enter(clock.instant) ?? Promise.resolve();
  }

  /** `BattleStage.settleEntrances`: the opening is over. */
  settleEntrances(now = true): void {
    this.entrances?.settle(now);
  }

  /** `BattleStage.planSettled`: the opening waits for CHAPTER FRAMING's first plan. */
  planSettled(): Promise<void> {
    return this.opts.planSettled?.() ?? Promise.resolve();
  }

  /** `BattleStage.planArrivalOwed`. */
  planArrivalOwed(): boolean {
    return this.opts.arrivalOwed?.() === true;
  }

  /** For the debug snapshot and the tests: who is held and who is playing which entrance. */
  entranceSnapshot(): ReturnType<StageEntrances['snapshot']> {
    return this.entrances?.snapshot() ?? { held: [], playing: [] };
  }

  removeCombatant(id: CombatantId): void {
    const undo = this.arrivalCleanups.get(id);
    this.arrivalCleanups.delete(id);
    undo?.();
    const staged = this.actors.get(id);
    if (!staged) return;
    this.actors.delete(id);
    this.entrances?.forget(id);
    this.pyreflies.leave(id);
    disposeFootOcclusion(staged.actor.shadow);
    unregisterRigUse(id);
    this.partRings.remove(id);
    staged.actor.dispose();
  }

  // ------------------------------------------------------------------ effects

  private actorFeetPos(id: CombatantId): [number, number, number] | null {
    const staged = this.actors.get(id);
    if (!staged) return null;
    staged.actor.getWorldPosition(this.ground);
    return [this.ground.x, this.ground.y, this.ground.z];
  }

  private resolve3dVfxKind(opts: { abilityId?: string | undefined; element?: string | undefined; heal?: boolean | undefined; sourceId?: string | undefined; key?: string | undefined }): VfxKind {
    if (opts.heal) return 'heal';
    if (opts.abilityId) {
      const classified = classifyAbilityVfx(opts.abilityId, 'cast', opts.sourceId);
      if (classified !== 'holy' || /holy|ultima|banish|ray/i.test(opts.abilityId)) return classified;
    }
    const el = (opts.element ?? opts.key ?? '').toLowerCase();
    if (el === 'fire') return 'fire';
    if (el === 'ice' || el === 'blizzard') return 'ice';
    if (el === 'lightning' || el === 'thunder') return 'thunder';
    if (el === 'water') return 'water';
    if (el === 'holy') return 'holy';
    if (el === 'dark' || el === 'gravity' || el === 'poison') return 'dark';
    if (el === 'heal' || el === 'cure' || el === 'pyrefly') return 'heal';
    if (el === 'buff') return 'buff';
    if (el === 'overdrive') return 'overdrive';
    if (opts.abilityId) return classifyAbilityVfx(opts.abilityId, 'attack', opts.sourceId);
    return 'slash';
  }

  private makeVfxPort(): VfxPort {
    const impactAt = async (
      at: CombatantId | 'screen',
      key: string,
      crit: boolean,
      quiet = false, // REDUCE FLASHES: a later blow of an action draws its sparks and slash but no bloom
    ): Promise<void> => {
      const colour = VFX_COLOURS[key] ?? VFX_COLOURS['impact']!;
      if (at === 'screen') {
        this.screenFlash(`#${colour.toString(16).padStart(6, '0')}`, 220);
        return;
      }
      const staged = this.actors.get(at);
      if (!staged) return;
      // A petrified figure breaks into stone chips, not light (`StoneShards.ts`).
      if (key === 'stone-shatter') return stoneShatter(this.opts.scene, staged.actor.position, staged.actor.height);
      // On Flagship 3D stages, route every impact into pure 3D volumetric VFX + dynamic PointLight pool (zero flat 2D hit billboards!)
      if (this.hasFlagship3d) {
        const pending = this.pending3dLand.get(at);
        if (pending) this.pending3dLand.delete(at);
        const pos = this.actorFeetPos(at);
        if (this.spira3dVfx && pos) {
          const kind = pending?.kind ?? this.resolve3dVfxKind({ key });
          const scale = Math.min(1.45, Math.max(0.85, staged.actor.height / 2.2));
          this.spira3dVfx.spawnLandImpact(kind, pos, {
            scale,
            crit: crit || pending?.crit === true,
            hitIndex: pending?.hitIndex ?? 0,
            ...(pending?.abilityId ? { abilityId: pending.abilityId } : {}),
          });
        }
        return;
      }
      const point = staged.actor.centerPoint(this.scratch.clone());
      // The bloom is sized to the figure it lands on: `HitEffects` is set up for
      // a boss, and unscaled it turned Rikku into a white blob
      // (docs/screenshots/70/52-ffx2-bahamut.png). `colour` is the element's,
      // so a heal reads as a green glow rather than a white hole in the figure.
      const bloom = bloomScale(staged.actor.height) * (crit ? 1.3 : 1);
      const soft = this.opts.reduceFlashes?.() === true;
      if (!(soft && quiet)) this.hits.flash.play(point, crit ? 320 : 260, bloom, colour, soft ? SOFT_BLOOM_CAP : undefined);
      this.hits.sparks.emit(point, crit ? 1.35 : 1, this.opts.comfort?.().lowEffects ? LOW_EFFECTS_SPARK_SHARE : 1);
      if (key === 'slash' || key === 'impact') {
        await this.hits.slash.play(point, 300, -0.62);
      }
    };

    return {
      play: (key, at) => impactAt(at, key, false),
      impact: async (at, o) =>
        !this.hasFlagship3d && this.spellFx.covers(at)
          ? undefined
          : impactAt(at, o?.element && o.element !== 'none' ? o.element : 'slash', o?.crit === true, o?.quiet === true),
      screenFlash: (colour, ms) => this.screenFlash(colour, ms),
      land: (at, o) => {
        const ms = this.spellFx.land(at, o);
        if (this.hasFlagship3d && this.spira3dVfx && !o.deco) {
          const kind = this.resolve3dVfxKind({
            abilityId: o.abilityId,
            element: o.element,
            heal: o.heal,
            sourceId: o.sourceId,
          });
          if (o.status === true) {
            const pos = this.actorFeetPos(at);
            const staged = this.actors.get(at);
            if (pos && staged) {
              const scale = Math.min(1.45, Math.max(0.85, staged.actor.height / 2.2));
              this.spira3dVfx.spawnLandImpact(kind, pos, {
                scale,
                crit: o.crit === true,
                hitIndex: o.hitIndex ?? 0,
                ...(o.abilityId ? { abilityId: o.abilityId } : {}),
              });
            }
          } else {
            this.pending3dLand.set(at, {
              kind,
              crit: o.crit === true,
              hitIndex: o.hitIndex ?? 0,
              ...(o.abilityId ? { abilityId: o.abilityId } : {}),
            });
          }
        }
        return ms;
      },
      pendingLand: (at, action) => this.spellFx.pendingLand(at, action), // FF7: the numeral on the drawn strike
      markIn: (at, action) => this.spellFx.markIn(at, action), // r38-motion: a held numeral waits for the drawn strike
      travel: (from, to, o) => {
        const res = this.spellFx.fly(from, to, o);
        if (this.hasFlagship3d && this.spira3dVfx && res.ms > 0) {
          const fromPos = this.actorFeetPos(from);
          const toPos = this.actorFeetPos(to);
          if (fromPos && toPos) {
            const kind: VfxKind =
              o.kind === 'beam' ? 'dark' : this.resolve3dVfxKind({ abilityId: o.abilityId, sourceId: from });
            this.spira3dVfx.spawnTravelBridge(kind, fromPos, toPos, res.ms / 1000, 1.0);
          }
        }
        return res;
      }, // r38-motion SKILL TRAVEL: drawn in the spell layer's batch on 2D; routed to 3D projectiles on Flagship 3D
      canTravel: (abilityId, from) => this.spellFx.canFly(abilityId, from),
      itemToss: (from, to, o) => this.itemOrb.toss(from, to, o), // FFX item gesture: an orb from the user's hand to the ally
      itemGlow: (at, o) => this.itemOrb.glow(at, o), // FFX item gesture: a glow rising around the user
    };
  }

  // ------------------------------------------------------- anchored parts

  /** The live parent of an anchored part, as the anchor math reads it. */
  private parentPose(staged: StagedActor): ParentPose | undefined {
    const parent = staged.parentId ? this.actors.get(staged.parentId)?.actor : undefined;
    return parent ? SA.parentPoseOf(parent, this.paintScratch) : undefined;
  }

  /** Put a figure-less part where its anchor says, every frame, so the parent's hop or lunge carries it. */
  private placeAnchored(id: CombatantId): void {
    const staged = this.actors.get(id);
    const parent = staged?.anchor ? this.parentPose(staged) : undefined;
    if (!staged?.anchor || !parent) return;
    staged.actor.position.set(...SA.anchoredSpot(staged.anchor, parent, staged.actor.height));
  }

  private anchoredQuad(staged: StagedActor): [Vector3, Vector3, Vector3, Vector3] {
    const p = staged.actor.position;
    return SA.anchoredQuad(staged.anchor!, this.parentPose(staged) ?? { x: p.x, y: p.y, z: p.z, height: 1 }, this.quad);
  }

  /**
   * The faces and weapons HUD panels must never cover (CHK-008), on screen:
   * each staged idle painting's key-feature boxes (`keyFeatures.ts`), pushed
   * through its live plane. PR-0094: the FFX-2 intent slab treats them as hard.
   */
  keyFeatureRects(): ScreenRect[] {
    const out: ScreenRect[] = [];
    const rect = this.opts.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return out;
    for (const [id, s] of this.actors) {
      const table = KEY_FEATURES[s.artId] ?? KEY_FEATURES[id];
      if (!table || s.anchor || s.actor.pose !== 'idle' || this.lastState?.combatants[id]?.alive === false) continue;
      const toScreen = (u: number, t: number): { x: number; y: number } | null => {
        const p = s.actor.paintPoint(u, t, this.paintScratch).project(this.opts.camera);
        if (p.z > 1) return null;
        return { x: rect.left + (p.x * 0.5 + 0.5) * rect.width, y: rect.top + (-p.y * 0.5 + 0.5) * rect.height };
      };
      for (const box of Object.values(table.boxes)) {
        const r = featureRect(table, box, toScreen);
        if (r) out.push(r);
      }
    }
    return out;
  }

  /** The part rings' state, for the debug surface and the tests. */
  partRingSnapshot(): ReturnType<PartRings['snapshot']> {
    return this.partRings.snapshot();
  }

  /** A full-screen colour wash. No-ops when the screen gave us no overlay. */
  screenFlash(colour = '#ffffff', ms = 220): void {
    const root = this.opts.overlayRoot;
    if (!root || typeof document === 'undefined') return;
    if (!this.flashEl) {
      const el = document.createElement('div');
      el.className = 'battle-screen-flash';
      el.style.cssText =
        'position:absolute;inset:0;pointer-events:none;opacity:0;z-index:40;mix-blend-mode:screen';
      root.appendChild(el);
      this.flashEl = el;
    }
    const el = this.flashEl;
    // PR-0032: REDUCE FLASHES. Off paints what it always painted (the colour as given, opacity 1).
    const soft = this.opts.reduceFlashes?.() === true ? softWash(colour, ms) : null;
    el.style.background = soft ? soft.colour : colour;
    el.style.transition = 'none';
    el.style.opacity = soft ? String(soft.opacity) : '1';
    // Next frame, so the browser sees the 1 -> 0 transition.
    requestAnimationFrame(() => {
      el.style.transition = `opacity ${ms}ms ease-out`;
      el.style.opacity = '0';
    });
  }

  /**
   * @param dt seconds. Drive from the screen's update loop.
   * @param realDt the same frame's unscaled seconds (default `dt`): the actors' pose blends run on it, so a hit-stop that holds the field (`dt` 0) never freezes a crossfade half-mixed (FB-1, `PoseBlend.ts`).
   */
  update(dt: number, realDt: number = dt): void {
    for (const id of this.actors.keys()) this.placeAnchored(id);
    for (const { actor } of this.actors.values()) { actor.update(dt, realDt); tickBossClean(actor); } // boss-matte: after the actor's own update, so its shadow and ring fit is the last word
    this.motion.update(dt); // RUN-IN: the camera truck and the smear's afterimages
    this.partRings.update(
      dt,
      (id) => {
        const staged = this.actors.get(id);
        if (!staged) return undefined;
        this.partRings.sync(id, this.lastState); // alive, and (a floor ring with a `litFlag`: the Keeper's glyphs) lit
        return this.parentPose(staged);
      },
      this.opts.camera,
    );
    const figures = [...this.actors.values()];
    const pinned = new Set(figures.filter((s) => s.pinned).map((s) => s.actor));
    layProneFigures(
      figures.map((s) => s.actor),
      this.opts.camera,
      this.opts.battleCamera,
      pinned, slideEaseDt(realDt, this.opts.comfort?.().reduceMotion === true), // r72-motion: the lying body eases to the place it was laid (ProneLay.SLIDE_EASE_MS) on the real clock, only where the new curves play and never under REDUCE MOTION (motion/SlideEase.ts)
    );
    // D-510: every shown plane's head held to the idle's on screen, under this frame's camera (HeadLockStage.ts). After `layProneFigures`, which slides a body along
    // the floor on the very frame it lies down: the lock reads the plane where it will be drawn.
    holdHeads(figures, this.opts.camera);
    const paced = dt * paceRate('action'); // the pacing option (`pace.ts`): sparks and spell effects keep step with the actors
    this.hits.update(paced, this.opts.camera);
    this.spellFx.update(paced);
    this.itemOrb.update(dt); // the item gesture's light, on the same clock (the pacing option and the playback speed are in its rate)
    this.entrances?.update(realDt); // E-PYRE: after the actors, before the motes: this frame's gather motes are in the emitter the next line moves
    this.pyreflies.update(dt, (id) => this.lastState?.combatants[id]?.alive !== false);
    // D-224: Evrae's range is a flag only its encounter sets (FFX, Ch VIII).
    const range = phaseForFlags(this.lastState?.flags);
    if (range) this.lighting.phase(range);
    this.lighting.update(dt);
    this.art.update();
  }

  /** The pyreflies' state, for the debug snapshot and the capture script. */
  pyreflySnapshot(): ReturnType<PyreflyStage['snapshot']> {
    return this.pyreflies.snapshot();
  }

  setPixelScale(v: number): void {
    this.hits.sparks.setPixelScale(v);
    this.pyreflies.setPixelScale(v);
  }

  /** Everything the debug snapshot wants about the field. */
  snapshot(): Array<{
    id: string;
    side: Side;
    art: string;
    pose: string;
    placeholder: boolean;
    /** Body facing: 1 = turned toward +x, -1 = toward -x. */
    facing: 1 | -1;
    /** True when this pose's plane is being drawn flipped. */
    mirrored: boolean;
    life: string;
  }> {
    return [...this.actors.entries()].map(([id, s]) => ({
      id,
      side: s.side,
      art: s.artId,
      pose: s.actor.pose,
      placeholder: s.actor.isPlaceholder,
      facing: s.actor.facingDir,
      mirrored: s.actor.mirrored,
      life: s.actor.lifeState,
    }));
  }

  dispose(): void {
    for (const undo of this.arrivalCleanups.values()) undo();
    this.arrivalCleanups.clear();
    for (const { actor } of this.actors.values()) {
      disposeFootOcclusion(actor.shadow); // the ellipse's material is a clone nobody else frees; `removeCombatant` always did this, the full teardown did not (four materials a battle entry)
      actor.dispose();
    }
    this.actors.clear();
    this.pending3dLand.clear();
    this.motion.dispose();
    this.partRings.dispose();
    this.hits.dispose();
    this.itemOrb.dispose();
    this.unhookSpellFx();
    this.spellFx.dispose();
    this.entrances?.dispose();
    this.pyreflies.dispose();
    this.lighting.dispose();
    this.art.dispose();
    disposeStoneShards(this.opts.scene);
    this.flashEl?.remove();
    this.flashEl = null;
  }
}

/** The contact blob's opacity and colour for this floor (A-8, `ContactShadow.ts`). */
function rank(side: Side): number {
  return side === 'party' ? 0 : side === 'aeon' ? 1 : 2;
}

const BOSS_HEIGHT = 4.1;

/**
 * Impact-bloom scale for a figure of `worldHeight` units.
 *
 * `HitEffects` is built with `size: 3.0`, which is tuned for the 4.1-unit boss
 * slot; a party member is 1.82. The ratio is softened (square root) rather than
 * taken straight, so a small figure still gets a bloom that reads, and it is
 * bounded at both ends so neither a destructible part nor Vegnagun produces an
 * absurd one.
 */
function bloomScale(worldHeight: number): number {
  const ratio = Math.max(0.1, worldHeight) / BOSS_HEIGHT;
  return Math.min(1.15, Math.max(0.34, Math.sqrt(ratio)));
}
