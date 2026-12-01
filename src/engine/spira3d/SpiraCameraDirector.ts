/**
 * Heroic FFX x FFVII-Rebirth Dynamic 3D Camera Director for Echoes of Spira.
 *
 * Engineered strictly around the Open Spectator Front Hemisphere (+Z side of the
 * battle axis) so NO combat camera ever clips through stage walls, Zanarkand Dome
 * pillars, Gagazet cliff faces, or boss backs, and NEVER drops below y = 1.35:
 *  - Grand establishing opening sweep across the open spectator side -> `idleKey`
 *  - Tasteful front-3/4 active-turn spotlight (`turnStart`) preserving the wide party-vs-boss gap
 *  - Choreographed per-action camera grammar (`actionOpen`):
 *      * Party Melee / Skill / Blitzball: dynamic side-front tracking framing both hero & boss
 *      * Party Magic Cast / Item: clean front-3/4 caster showcase + Spiran Fayth glyph underfoot
 *      * Aeon Summon: iconic FFX low-angle front-3/4 heroic reveal tilting up at Yuna & descending Aeon
 *      * Boss / Enemy Action: dramatic low-angle boss threat framing keeping targeted hero visible
 *  - Arena-safe front-3/4 Overdrive push-in & clamped ±19° front-hemisphere sweep (`overdriveStart`)
 *  - Clamped front-hemisphere boss telegraph (`telegraph`) & form-change arc (`formChange`)
 *  - Continuous dedicated cubic `return` shot (`actionClose`) with zero rig-fighting or snapping
 *  - Graceful front-side party triad celebration sweep (`victory`)
 *  - Synchronized world-space Spiran Fayth glyphs, 3D projectiles, VFX bursts, callouts & slow-mo audio
 */

import { Object3D, Vector3 } from 'three';
import type { BattleCamera } from '../BattleCamera.ts';
import type {
  ActionShot,
  ActorShot,
  BattleStartShot,
  FormChangeShot,
  ImpactShot,
  ShotAnswer,
  ShotCtx,
  ShotDirector,
  TelegraphShot,
} from '../ShotDirector.ts';
import { classifyFaythSchool, type SpiraFaythGlyphs } from './SpiraFaythGlyphs.ts';
import { SpiraBattleCallouts } from './SpiraBattleCallouts.ts';
import {
  ULTIMATE_META,
  classifyAbilityVfx,
  classifyFormChangeUltimate,
  classifySignatureUltimate,
  type BattleScarKind,
  type Spira3dVfx,
  type UltimateKind,
  type VfxKind,
} from './Spira3dVfx.ts';
import { audio } from '../../audio/index.ts';
import { hasSfx } from '../../audio/sfx/index.ts';

export type V3 = readonly [number, number, number];

export interface SpiraCamKey {
  readonly pos: V3;
  readonly look: V3;
  readonly fov: number;
  readonly roll?: number;
}

export interface SpiraCameraConfig {
  readonly opening: readonly [SpiraCamKey, SpiraCamKey, SpiraCamKey];
  readonly idle: SpiraCamKey;
  readonly partySign: 1 | -1; // -1 if party is on -x facing +x (FFX), +1 if party is on +x facing -x (FFX-2)
  readonly game?: 'ffx' | 'ffx2';
  readonly vfx?: Spira3dVfx;
  readonly glyphs?: SpiraFaythGlyphs;
  /** Optional externally constructed callouts controller (defaults to an auto-mounted SpiraBattleCallouts instance). */
  readonly callouts?: SpiraBattleCallouts;
  /** Disable diegetic battle callout ribbons explicitly when false (defaults to true). */
  readonly enableCallouts?: boolean;
  readonly where: (id: string) => V3 | null;
  readonly onVictoryStart?: () => void;
  /** Optional hook triggered on combat impacts & Overdrives to drive optical chromatic / light-flash surges. */
  readonly onImpact?: (strength: number) => void;
  /** Optional hook triggered on spells, Aeon summons, Overdrives & heavy hits to flash world lighting & Fayth eclipse. */
  readonly onWorldReaction?: (reaction: { color: number; pos: V3; intensity: number; eclipse: number }) => void;
  /** Optional hook triggered on lethal enemy finishing blows to cue dramatic 3D bullet-time slow-motion. */
  readonly onSlowMo?: (durationMs: number) => void;
  /** Optional hook triggered to drive subtle Cinema Shallow Depth-of-Field bokeh (`0..1`, always `0` in neutral combat). */
  readonly onDof?: (amount: number) => void;
}

function vfxKindToScar(kind: VfxKind): BattleScarKind | null {
  switch (kind) {
    case 'fire':
      return 'scorch';
    case 'ice':
      return 'frost';
    case 'thunder':
      return 'lightning';
    case 'holy':
    case 'dark':
    case 'overdrive':
      return 'fayth';
    default:
      return null;
  }
}

function elementToScar(element: string | undefined): BattleScarKind | null {
  const el = (element ?? '').toLowerCase();
  if (el === 'fire') return 'scorch';
  if (el === 'ice') return 'frost';
  if (el === 'lightning' || el === 'thunder') return 'lightning';
  if (el === 'holy' || el === 'dark') return 'fayth';
  return null;
}

const VFX_ELEMENT_LIGHT: Readonly<Record<string, number>> = {
  fire: 0xff6e2b,
  ice: 0x7eeaff,
  thunder: 0xd8c8ff,
  water: 0x3ed4ff,
  heal: 0x6bffae,
  buff: 0xffdf80,
  holy: 0xfff0b4,
  dark: 0xa65cff,
  overdrive: 0xffd978,
  slash: 0x8beeff,
  blitzball: 0xffc66e,
};

const SPIRA_RIG = 'spira-cinematic';

/** Floor clearance floor (m) and open spectator hemisphere lateral bounds (m). */
const MIN_CAM_Y = 1.35;
const MAX_ABS_CAM_X = 6.8;
const MAX_CAM_Z = 14.5;

const PARTY_CANDIDATE_IDS = [
  'tidus',
  'yuna',
  'auron',
  'kimahri',
  'wakka',
  'lulu',
  'rikku',
  'paine',
  'valefor',
  'ifrit',
  'ixion',
  'shiva',
  'bahamut',
  'anima',
] as const;

const BOSS_CANDIDATE_IDS = [
  'seymour-flux',
  'evrae',
  'yunalesca',
  'braskas-final-aeon',
  'wendigo',
  'bahamut',
  'mortiorchis',
] as const;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** Responsive brisk ease: silky zero-jolt start yet arrives decisively right as spells, summons & strikes peak! */
function easeBrisk(t: number): number {
  return 0.35 * easeInOutCubic(t) + 0.65 * easeOutCubic(t);
}

/** Clamped front-hemisphere arc specification (NEVER blind 100° wall-clipping orbits!). */
interface FrontArcSpec {
  readonly pivot: Vector3;
  readonly radius: number;
  readonly fromAng: number;
  readonly toAng: number;
  readonly yStart: number;
  readonly yEnd: number;
  readonly minZ: number;
  /** Fraction of the shot used to blend continuously from `fromPos` into the front arc. */
  readonly blendInFrac: number;
}

interface ActiveShot {
  readonly kind: 'opening' | 'bossIntro' | 'turn' | 'action' | 'telegraph' | 'formChange' | 'overdrive' | 'return' | 'victory';
  readonly duration: number;
  readonly awaitAt: number;
  readonly holdBreathing?: boolean;
  readonly settleToIdle?: boolean;
  readonly fromPos: Vector3;
  readonly fromLook: Vector3;
  readonly fromFov: number;
  readonly midPos: Vector3;
  readonly midLook: Vector3;
  readonly midFov: number;
  readonly toPos: Vector3;
  readonly toLook: Vector3;
  readonly toFov: number;
  /** Peak dutch roll in degrees (subtle cinematic energy; `BattleCamera.setRoll` uses degrees). */
  readonly rollPeak: number;
  readonly arc?: FrontArcSpec;
  t: number;
  rate: number;
  resolved: boolean;
  resolve: (() => void) | null;
}

export class SpiraCameraDirector {
  private static readonly byCamera = new WeakMap<BattleCamera, SpiraCameraDirector>();

  /** Retrieve the active SpiraCameraDirector bound to a BattleCamera, if any. */
  static forCamera(cam: BattleCamera | null | undefined): SpiraCameraDirector | null {
    return cam ? (SpiraCameraDirector.byCamera.get(cam) ?? null) : null;
  }

  private cam: BattleCamera | null = null;
  private shot: ActiveShot | null = null;
  private clock = 0;
  private readonly curPos = new Vector3();
  private readonly curLook = new Vector3();
  private readonly breathPos = new Vector3();
  private readonly breathLook = new Vector3();
  private readonly scratchA = new Vector3();
  private readonly scratchB = new Vector3();
  private readonly arcPos = new Vector3();
  private curFov: number;
  /** Brief impact recoil & FOV punch spring decaying smoothly over 220 ms. */
  private impactPunch = 0;
  /** Brief impact roll kick in degrees. */
  private impactRoll = 0;
  /** Subtle Cinema Shallow Depth-of-Field state (`0` during neutral combat, ramped smoothly on close-ups). */
  private dofTarget = 0;
  private dofCurrent = 0;
  /** Deduplicate signature ultimate launches when both `overdriveStart` and `actionOpen` fire for the same move. */
  private lastUltimateSig: { key: string; at: number } | null = null;
  private holdingBreath = false;
  private readonly callouts: SpiraBattleCallouts | null;
  private readonly pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(private readonly cfg: SpiraCameraConfig) {
    this.curPos.set(...cfg.idle.pos);
    this.curLook.set(...cfg.idle.look);
    this.curFov = cfg.idle.fov;
    this.callouts =
      cfg.enableCallouts === false
        ? null
        : (cfg.callouts ?? new SpiraBattleCallouts(cfg.game ?? 'ffx'));
  }

  private schedule(fn: () => void, ms: number): void {
    const id = setTimeout(() => {
      this.pendingTimers.delete(id);
      fn();
    }, ms);
    this.pendingTimers.add(id);
  }

  private playGuardedSfx(name: string, options?: { volume?: number; pitch?: number }): void {
    if (hasSfx(name)) {
      audio.playSfx(name, options);
    }
  }

  private writeSceneDof(amount: number): void {
    const clamped = clamp(amount, 0, 1);
    this.cfg.onDof?.(clamped);
    const anchor: Object3D | null =
      this.cfg.vfx?.group ?? this.cfg.glyphs?.group ?? this.cam?.camera.parent ?? null;
    let root: Object3D | null = anchor;
    while (root?.parent) root = root.parent;
    if (root && root.userData) {
      root.userData['spiraDofAmount'] = clamped;
    }
  }

  private setDof(target: number, immediate = false): void {
    this.dofTarget = clamp(target, 0, 1);
    if (immediate) {
      this.dofCurrent = this.dofTarget;
      this.writeSceneDof(this.dofCurrent);
    }
  }

  /**
   * Launch a signature 3D Aeon Overdrive / Boss Ultimate / Phase-Shift set-piece with
   * synchronized eclipse lighting, guarded ultimate audio cues, subtle shallow DoF, and
   * persistent arena floor battle scars on impact.
   */
  private triggerSignatureUltimate(
    ultKind: UltimateKind,
    actorId: string,
    fromPos: V3,
    targetPositions: readonly V3[],
    ctx: ShotCtx,
  ): boolean {
    const sigKey = `${actorId}:${ultKind}`;
    if (this.lastUltimateSig && this.lastUltimateSig.key === sigKey && this.clock - this.lastUltimateSig.at < 1.35) {
      return true;
    }
    this.lastUltimateSig = { key: sigKey, at: this.clock };

    const primaryTarget = targetPositions[0] ?? fromPos;
    const meta = this.cfg.vfx?.spawnUltimate(ultKind, fromPos, primaryTarget, 1.0) ?? ULTIMATE_META[ultKind];

    this.playGuardedSfx('ultimate-charge', { volume: 0.92 });
    this.cfg.onWorldReaction?.({
      color: meta.color,
      pos: [fromPos[0], fromPos[1] + 2.4, fromPos[2]],
      intensity: meta.lightIntensity * 0.65,
      eclipse: meta.eclipse,
    });
    this.cfg.onImpact?.(0.58);
    if (ctx.reducedMotion !== true) {
      this.setDof(meta.dofAmount);
    }

    const scarTargets = targetPositions.length > 0 ? targetPositions : [primaryTarget];
    this.schedule(() => {
      this.playGuardedSfx('ultimate-impact', { volume: 0.96 });
      for (const tp of scarTargets) {
        this.cfg.vfx?.spawnBattleScar(tp, meta.scarKind, meta.scarRadius);
      }
      this.cfg.onWorldReaction?.({
        color: meta.accentColor,
        pos: [primaryTarget[0], primaryTarget[1] + 2.0, primaryTarget[2]],
        intensity: meta.lightIntensity,
        eclipse: meta.eclipse,
      });
      this.cfg.onImpact?.(0.68);
      if (ctx.reducedMotion !== true) {
        this.impactPunch = Math.max(this.impactPunch, 0.85);
        this.cam?.shake(0.14, 240);
      }
    }, Math.max(60, ctx.ms(meta.impactDelayMs)));

    return true;
  }

  /** Clamp any camera position strictly inside the open spectator front hemisphere and above floor height. */
  private clampSafe(v: Vector3, minZ = 3.8, minY = MIN_CAM_Y): Vector3 {
    v.x = clamp(v.x, -MAX_ABS_CAM_X, MAX_ABS_CAM_X);
    v.y = Math.max(minY, v.y);
    v.z = clamp(v.z, minZ, MAX_CAM_Z);
    return v;
  }

  /** Measure centroid of staged party / aeon combatants for front-hemisphere victory framing. */
  private partyCenter(): Vector3 {
    let sx = 0;
    let sz = 0;
    let n = 0;
    for (const id of PARTY_CANDIDATE_IDS) {
      const p = this.cfg.where(id);
      if (!p) continue;
      // Exclude bench slots parked far off-stage (|x| > 8)
      if (Math.abs(p[0]) > 8) continue;
      sx += p[0];
      sz += p[2];
      n++;
    }
    if (n > 0) return new Vector3(sx / n, 0, sz / n);
    return new Vector3(this.cfg.partySign * 3.3, 0, 0.4);
  }

  /** Locate the primary boss combatant on stage, falling back to the opposing wing of the arena. */
  private bossPosition(): Vector3 {
    for (const id of BOSS_CANDIDATE_IDS) {
      const p = this.cfg.where(id);
      if (!p) continue;
      if (Math.abs(p[0]) > 9) continue;
      return new Vector3(p[0], p[1], p[2]);
    }
    return new Vector3(-this.cfg.partySign * 3.4, 0, -2.4);
  }

  private writeSceneDirector(dir: SpiraCameraDirector | null): void {
    const anchor: Object3D | null =
      this.cfg.vfx?.group ?? this.cfg.glyphs?.group ?? this.cam?.camera.parent ?? null;
    let root: Object3D | null = anchor;
    while (root?.parent) root = root.parent;
    if (root && root.userData) {
      if (dir) {
        root.userData['spiraCameraDirector'] = dir;
      } else if (root.userData['spiraCameraDirector'] === this) {
        delete root.userData['spiraCameraDirector'];
      }
    }
  }

  /** True while the non-blocking Boss Intro Reveal sweep is running. */
  get isBossIntroActive(): boolean {
    return this.shot?.kind === 'bossIntro';
  }

  /**
   * Release 91 Arena-Safe Boss Intro Reveal Camera Sweep (~1.5s):
   * Sweeps smoothly from a dramatic low-angle heroic front-3/4 framing of the boss
   * (strictly inside the Release 89 open spectator front hemisphere: +Z front,
   * never behind walls, never clipping the boss, never facing the boss's back)
   * out into the wide party-vs-boss tactical stance (`cfg.idle`).
   *
   * Yields immediately if any combat action camera (melee, spell, summon, overdrive,
   * telegraph, formChange, victory) starts — never delays gameplay.
   */
  playBossIntroSweep(bossPos?: Vector3, partyCenter?: Vector3): void {
    if (!this.cam) return;

    // Never interrupt an active combat action camera.
    if (
      this.shot &&
      (this.shot.kind === 'action' ||
        this.shot.kind === 'overdrive' ||
        this.shot.kind === 'telegraph' ||
        this.shot.kind === 'formChange' ||
        this.shot.kind === 'victory')
    ) {
      return;
    }

    const reduced =
      (typeof document !== 'undefined' && document.documentElement?.classList?.contains('reduce-motion') === true) ||
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    const idlePos = new Vector3(...this.cfg.idle.pos);
    const idleLook = new Vector3(...this.cfg.idle.look);
    if (reduced) {
      this.stop();
      this.curPos.copy(idlePos);
      this.curLook.copy(idleLook);
      this.curFov = this.cfg.idle.fov;
      this.cam.snapTo('idle');
      return;
    }

    const side = this.cfg.partySign;
    const b = bossPos ? bossPos.clone() : this.bossPosition();
    const p = partyCenter ? partyCenter.clone() : this.partyCenter();

    // Dramatic low-angle heroic framing strictly in the open front hemisphere (+Z side).
    const minBossFrontZ = Math.max(b.z + 5.6, 5.2);
    const fromPos = this.clampSafe(
      new Vector3(b.x + side * 2.15, Math.max(1.58, b.y + 1.65), Math.max(b.z + 6.4, 5.4)),
      minBossFrontZ,
      1.55,
    );
    const fromLook = new Vector3(b.x, Math.max(1.9, b.y + 2.35), b.z);
    const fromFov = Math.max(30, this.cfg.idle.fov - 5.5);

    // Sweeping front-hemisphere mid-arc opening out to show both party and boss.
    const midPos = this.clampSafe(
      fromPos.clone().lerp(idlePos, 0.52).add(new Vector3(0, 0.28, 0.65)),
      5.6,
      1.85,
    );
    const arenaMid = p.clone().lerp(b, 0.55);
    const midLook = new Vector3(
      lerp(arenaMid.x, idleLook.x, 0.5),
      Math.max(1.75, idleLook.y + 0.12),
      lerp(arenaMid.z, idleLook.z, 0.5),
    );
    const midFov = lerp(fromFov, this.cfg.idle.fov, 0.55);

    void this.launch({
      kind: 'bossIntro',
      duration: 1.5,
      awaitAt: 0.05,
      settleToIdle: true,
      fromPos,
      fromLook,
      fromFov,
      midPos,
      midLook,
      midFov,
      toPos: idlePos,
      toLook: idleLook,
      toFov: this.cfg.idle.fov,
      rollPeak: -1.15 * side,
      rate: 1,
    });
  }

  bind(cam: BattleCamera | null): void {
    if (this.cam && this.cam !== cam) {
      SpiraCameraDirector.byCamera.delete(this.cam);
    }
    this.cam = cam;
    if (!cam) {
      this.writeSceneDirector(null);
      this.stop();
      return;
    }
    SpiraCameraDirector.byCamera.set(cam, this);
    this.writeSceneDirector(this);
    const start = this.cfg.opening[0];
    this.curPos.set(...start.pos);
    this.curLook.set(...start.look);
    this.curFov = start.fov;
    this.holdingBreath = false;
    this.writeRig(this.curPos, this.curLook, this.curFov, start.roll ?? 0);
  }

  private cancelShot(): void {
    const r = this.shot?.resolve;
    this.shot = null;
    this.holdingBreath = false;
    this.cam?.setRoll(0);
    r?.();
  }

  stop(): void {
    this.cancelShot();
    this.setDof(0, true);
  }

  private rateOf(ctx: ShotCtx): number {
    const ms = ctx.ms(1000);
    return ms > 0 ? Math.min(3.0, Math.max(0.5, 1000 / ms)) : 1;
  }

  private writeRig(pos: Vector3, look: Vector3, fov: number, rollDeg: number): void {
    if (!this.cam) return;
    this.cam.addRig(SPIRA_RIG, {
      position: [pos.x, pos.y, pos.z],
      lookAt: [look.x, look.y, look.z],
      fov,
      sway: 0,
    });
    this.cam.snapTo(SPIRA_RIG);
    this.cam.setRoll(rollDeg);
  }

  private eye(): Vector3 {
    const p = this.cam?.camera.position;
    return p ? p.clone() : this.curPos.clone();
  }

  private launch(s: Omit<ActiveShot, 't' | 'resolved' | 'resolve'>): Promise<void> {
    this.cancelShot();
    if (!this.cam) return Promise.resolve();
    this.curPos.copy(s.fromPos);
    this.curLook.copy(s.fromLook);
    this.curFov = s.fromFov;
    this.writeRig(this.curPos, this.curLook, this.curFov, 0);
    return new Promise<void>((resolve) => {
      this.shot = { ...s, t: 0, resolved: false, resolve };
    });
  }

  update(dt: number): void {
    const safeDt = Math.max(0, dt);
    this.clock += safeDt;

    // Smoothly ramp subtle Cinema Shallow DoF toward target (`0` in neutral combat)
    if (Math.abs(this.dofCurrent - this.dofTarget) > 0.002) {
      this.dofCurrent += (this.dofTarget - this.dofCurrent) * (1 - Math.exp(-safeDt * 6.5));
      if (this.dofTarget === 0 && this.dofCurrent < 0.004) this.dofCurrent = 0;
      this.writeSceneDof(this.dofCurrent);
    }

    const cam = this.cam;
    if (!cam) return;

    // Decay impact FOV/roll punch smoothly
    if (this.impactPunch > 0.001) {
      this.impactPunch *= Math.exp(-safeDt * 12.5);
      this.impactRoll *= Math.exp(-safeDt * 10.0);
    } else {
      this.impactPunch = 0;
      this.impactRoll = 0;
    }

    const s = this.shot;
    if (!s) {
      // Gentle handheld breathing while holding an active-turn view
      if (this.holdingBreath && cam.rigName === SPIRA_RIG) {
        const bx = Math.sin(this.clock * 1.1) * 0.065;
        const by = Math.cos(this.clock * 0.85) * 0.035;
        this.breathPos.set(this.curPos.x + bx, Math.max(MIN_CAM_Y, this.curPos.y + by), this.curPos.z);
        this.breathLook.set(this.curLook.x + bx * 0.22, this.curLook.y + by * 0.22, this.curLook.z);
        this.writeRig(this.breathPos, this.breathLook, this.curFov - this.impactPunch * 1.65, this.impactRoll);
      } else if (this.impactPunch > 0.002 && cam.rigName === SPIRA_RIG) {
        this.writeRig(this.curPos, this.curLook, this.curFov - this.impactPunch * 1.65, this.impactRoll);
      }
      return;
    }

    if (cam.rigName !== SPIRA_RIG) {
      this.stop();
      return;
    }

    s.t += Math.max(0, dt) * s.rate;
    if (!s.resolved && s.t >= s.awaitAt) {
      s.resolved = true;
      const r = s.resolve;
      s.resolve = null;
      r?.();
    }

    const u = Math.min(1, s.t / Math.max(0.05, s.duration));
    const e = s.kind === 'action' || s.kind === 'telegraph' ? easeBrisk(u) : easeInOutCubic(u);

    if (s.arc) {
      const arc = s.arc;
      const ang = lerp(arc.fromAng, arc.toAng, e);
      this.arcPos.set(
        arc.pivot.x + Math.cos(ang) * arc.radius,
        lerp(arc.yStart, arc.yEnd, e),
        arc.pivot.z + Math.sin(ang) * arc.radius,
      );
      this.clampSafe(this.arcPos, arc.minZ);
      const blendIn = easeOutCubic(Math.min(1, u / Math.max(0.05, arc.blendInFrac)));
      this.curPos.lerpVectors(s.fromPos, this.arcPos, blendIn);
      this.clampSafe(this.curPos, arc.minZ);
      this.curLook.lerpVectors(s.fromLook, s.toLook, easeOutCubic(Math.min(1, u * 1.65)));
      this.curFov = lerp(s.fromFov, s.toFov, blendIn);
    } else {
      const omt = 1 - e;
      this.scratchA.copy(s.fromPos).multiplyScalar(omt * omt);
      this.scratchB.copy(s.midPos).multiplyScalar(2 * omt * e);
      this.curPos.copy(s.toPos).multiplyScalar(e * e).add(this.scratchA).add(this.scratchB);
      if (s.kind === 'bossIntro') {
        this.clampSafe(this.curPos, 4.4, MIN_CAM_Y);
      } else {
        this.curPos.y = Math.max(MIN_CAM_Y, this.curPos.y);
      }

      this.scratchA.copy(s.fromLook).multiplyScalar(omt * omt);
      this.scratchB.copy(s.midLook).multiplyScalar(2 * omt * e);
      this.curLook.copy(s.toLook).multiplyScalar(e * e).add(this.scratchA).add(this.scratchB);

      this.curFov = omt * omt * s.fromFov + 2 * omt * e * s.midFov + e * e * s.toFov;
    }

    const roll = s.rollPeak * Math.sin(u * Math.PI) + this.impactRoll;
    this.writeRig(this.curPos, this.curLook, this.curFov - this.impactPunch * 1.65, roll);

    if (u >= 1) {
      const done = s.resolve;
      const keepBreath = s.holdBreathing === true;
      const settleIdle = s.settleToIdle === true;
      this.shot = null;
      this.holdingBreath = keepBreath;
      if (settleIdle) {
        cam.setRoll(0);
        // `rigs.idle` matches `cfg.idle` to the exact digit, so handing back to `idle`
        // keeps `settleForMenu` instant and 100% jump-free!
        cam.snapTo('idle');
      } else if (s.kind !== 'victory' && !keepBreath) {
        cam.setRoll(0);
      }
      done?.();
    }
  }

  readonly shotDirector: ShotDirector = {
    battleStart: (ctx: BattleStartShot): ShotAnswer => {
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam) {
        this.curPos.set(...this.cfg.idle.pos);
        this.curLook.set(...this.cfg.idle.look);
        this.curFov = this.cfg.idle.fov;
        ctx.camera.snapTo('idle');
        return true;
      }
      if (this.shot?.kind === 'bossIntro') {
        return true;
      }
      const [k0, k1, k2] = this.cfg.opening;
      return this.launch({
        kind: 'opening',
        duration: 2.5,
        awaitAt: 1.9,
        settleToIdle: true,
        fromPos: new Vector3(...k0.pos),
        fromLook: new Vector3(...k0.look),
        fromFov: k0.fov,
        midPos: new Vector3(...k1.pos),
        midLook: new Vector3(...k1.look),
        midFov: k1.fov,
        toPos: new Vector3(...k2.pos),
        toLook: new Vector3(...k2.look),
        toFov: k2.fov,
        rollPeak: -1.1,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    turnStart: (ctx: ActorShot): ShotAnswer => {
      this.setDof(0);
      const actor = ctx.actor;
      if (!actor) return false;
      const actorPos = this.cfg.where(actor.id);
      if (actorPos) this.cfg.vfx?.setActiveAnchor(actorPos);

      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;
      if (actor.side !== 'party' && actor.side !== 'aeon') return false;
      if (this.shot?.kind === 'bossIntro') return true;

      // Subtle ~20% front-3/4 drift from neutral `idle` spotlighting the active hero on the
      // left while preserving the wide open battleground gap & boss clearly on the right!
      const side = this.cfg.partySign;
      const idlePos = new Vector3(...this.cfg.idle.pos);
      const idleLook = new Vector3(...this.cfg.idle.look);
      const a = new Vector3(...actorPos);

      const frontVantage = this.clampSafe(
        new Vector3(
          a.x - side * 2.8, // strictly in front of hero, NEVER behind their elbow!
          Math.max(2.15, a.y + 2.25),
          Math.max(idlePos.z - 1.2, a.z + 7.4),
        ),
        6.8,
      );
      const toPos = this.clampSafe(idlePos.clone().lerp(frontVantage, 0.2), 6.8);
      const toLook = idleLook.clone().lerp(
        new Vector3(lerp(a.x, idleLook.x, 0.62), Math.max(1.55, idleLook.y - 0.08), lerp(a.z, idleLook.z, 0.65)),
        0.22,
      );
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();

      void this.launch({
        kind: 'turn',
        duration: 0.58,
        awaitAt: 0.05,
        holdBreathing: true,
        fromPos,
        fromLook,
        fromFov: this.cam.camera.fov,
        midPos: fromPos.clone().lerp(toPos, 0.52),
        midLook: fromLook.clone().lerp(toLook, 0.52),
        midFov: lerp(this.cam.camera.fov, this.cfg.idle.fov - 0.9, 0.52),
        toPos,
        toLook,
        toFov: this.cfg.idle.fov - 0.9,
        rollPeak: 0,
        rate: this.rateOf(ctx),
      });
      return true;
    },

    actionOpen: (ctx: ActionShot): ShotAnswer => {
      const actorPos = this.cfg.where(ctx.actor.id);
      const targetPos = ctx.targets[0] ? this.cfg.where(ctx.targets[0].id) : null;
      if (targetPos && ctx.targets[0]?.side === 'enemy') {
        this.cfg.vfx?.setTargetAnchor(targetPos, 1.35);
      } else {
        this.cfg.vfx?.setTargetAnchor(null);
      }
      const vfxKind = classifyAbilityVfx(ctx.action.abilityId, ctx.action.kind, ctx.actor.id);
      const isSummon = ctx.action.commandKind === 'summon' || ctx.action.kind === 'summon';
      const isCast =
        ctx.action.kind === 'cast' ||
        vfxKind === 'fire' ||
        vfxKind === 'ice' ||
        vfxKind === 'thunder' ||
        vfxKind === 'water' ||
        vfxKind === 'holy' ||
        vfxKind === 'dark' ||
        vfxKind === 'heal' ||
        vfxKind === 'buff';

      if (!ctx.skipping && this.callouts) {
        const reduced = ctx.reducedMotion === true;
        if (isSummon) {
          this.callouts.trigger(
            {
              kind: 'summon',
              actorId: ctx.actor.id,
              ...(ctx.action.abilityId ? { abilityId: ctx.action.abilityId } : {}),
              ...(ctx.action.name ? { abilityName: ctx.action.name } : {}),
            },
            { reducedMotion: reduced },
          );
        } else if (ctx.actor.side === 'party') {
          this.callouts.trigger(
            {
              kind: 'ability',
              actorId: ctx.actor.id,
              actionKind: ctx.action.kind,
              ...(ctx.action.abilityId ? { abilityId: ctx.action.abilityId } : {}),
              ...(ctx.action.name ? { abilityName: ctx.action.name } : {}),
              game: this.cfg.game ?? 'ffx',
            },
            { reducedMotion: reduced },
          );
        }
      }

      if (!ctx.skipping && isSummon) {
        audio.pulseHeroicSting?.('summon');
      }

      if (actorPos) {
        this.cfg.vfx?.setActiveAnchor(actorPos);

        // Authentic FFX/FFX-2 Spiran Fayth glyphs & Aeon Sending pillar underfoot + World-Reactive Lighting!
        if (this.cfg.glyphs && !ctx.skipping) {
          if (isSummon) {
            this.cfg.glyphs.spawnSummonPillar(actorPos, 0.92);
            this.cfg.vfx?.spawnGroundShockwave(actorPos, 0xffe296, 4.4, 0.72);
            this.cfg.vfx?.spawnBattleScar(actorPos, 'fayth', 2.0);
            this.cfg.onWorldReaction?.({ color: 0xffe296, pos: [actorPos[0], actorPos[1] + 2.6, actorPos[2]], intensity: 7.5, eclipse: 0.38 });
            this.cfg.onImpact?.(0.55);
            if (ctx.reducedMotion !== true) this.setDof(0.46);
          } else if (isCast) {
            const school = classifyFaythSchool(ctx.action.abilityId, ctx.action.kind, this.cfg.game ?? 'ffx');
            this.cfg.glyphs.spawnCastGlyph(actorPos, school, 1.05, 1.15);
            const elemColor = VFX_ELEMENT_LIGHT[vfxKind] ?? 0x92ecff;
            this.cfg.onWorldReaction?.({ color: elemColor, pos: [actorPos[0], actorPos[1] + 1.8, actorPos[2]], intensity: 9.2, eclipse: 0.22 });
          }
        }
      }

      // Signature 3D Aeon Overdrives & Boss Ultimates (Bahamut Mega Flare, Shiva Diamond Dust,
      // Ifrit Hellfire, Seymour Total Annihilation, Yunalesca Mega-Death, BFA, Evrae Poison Breath...)
      const sigUltimate = classifySignatureUltimate(
        ctx.action.abilityId,
        ctx.action.name,
        ctx.actor.id,
        ctx.action.kind,
      );
      let handledByUltimate = false;
      if (sigUltimate && actorPos && !ctx.skipping) {
        const allTargets: V3[] = [];
        for (const t of ctx.targets) {
          const tp = this.cfg.where(t.id);
          if (tp) allTargets.push(tp);
        }
        handledByUltimate = this.triggerSignatureUltimate(
          sigUltimate,
          ctx.actor.id,
          actorPos,
          allTargets.length > 0 ? allTargets : [targetPos ?? actorPos],
          ctx,
        );
      }

      // World-space 3D projectile travel (Fire, Ice, Water, Dark, Holy, Wakka Blitzball) + impact burst + battle scars
      if (this.cfg.vfx && !ctx.skipping && !handledByUltimate) {
        const at = targetPos ?? actorPos;
        const flies =
          actorPos &&
          targetPos &&
          (vfxKind === 'fire' || vfxKind === 'ice' || vfxKind === 'water' || vfxKind === 'dark' || vfxKind === 'holy' || vfxKind === 'blitzball');
        const travelMs = flies ? Math.max(120, ctx.ms(320)) : 0;

        if (flies && actorPos && targetPos) {
          this.cfg.vfx.spawnProjectile(vfxKind, actorPos, targetPos, travelMs / 1000, 1.0);
        } else if (actorPos && targetPos && vfxKind === 'slash' && ctx.actor.side === 'party') {
          this.cfg.vfx.spawnDashWisp(actorPos, targetPos, 1.0);
        }

        if (at && vfxKind !== 'blitzball') {
          const isBig = vfxKind === 'overdrive' || ctx.targets.length > 1;
          const scarKind = vfxKindToScar(vfxKind);
          const delayMs = flies ? Math.round(travelMs * 0.85) : ctx.action.kind === 'cast' ? 260 : 165;
          this.schedule(() => {
            if (ctx.targets.length > 1) {
              for (const t of ctx.targets) {
                const tp = this.cfg.where(t.id);
                if (tp) {
                  this.cfg.vfx?.spawn(vfxKind, tp, isBig ? 1.25 : 1.0);
                  this.cfg.vfx?.spawnGroundShockwave(tp, VFX_ELEMENT_LIGHT[vfxKind] ?? 0x8beeff, isBig ? 4.4 : 3.2, 0.64);
                  if (scarKind) {
                    this.cfg.vfx?.spawnBattleScar(tp, scarKind, isBig ? 2.25 : 1.75);
                  }
                }
              }
            } else {
              this.cfg.vfx?.spawn(vfxKind, at, isBig ? 1.35 : 1.05);
              this.cfg.vfx?.spawnGroundShockwave(at, VFX_ELEMENT_LIGHT[vfxKind] ?? 0x8beeff, isBig ? 4.8 : 3.4, 0.66);
              if (scarKind) {
                this.cfg.vfx?.spawnBattleScar(at, scarKind, isBig ? 2.4 : 1.85);
              }
            }
            this.cfg.onWorldReaction?.({
              color: VFX_ELEMENT_LIGHT[vfxKind] ?? 0x8beeff,
              pos: [at[0], at[1] + 1.9, at[2]],
              intensity: isBig ? 12.5 : 8.2,
              eclipse: isBig ? 0.34 : 0.14,
            });
          }, Math.max(35, ctx.ms(delayMs)));
        }
      }

      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;

      const side = this.cfg.partySign;
      const a = new Vector3(...actorPos);
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();
      const fromFov = this.cam.camera.fov;

      // 1. AEON SUMMON — Iconic FFX Low-Angle Front-3/4 Heroic Reveal!
      //    Camera sits LOW and IN FRONT of Yuna, tilting UP to frame her face, the golden
      //    Sending pillar, and the descending Aeon silhouetted against the sky dome!
      if (isSummon) {
        const toPos = this.clampSafe(
          new Vector3(a.x - side * 2.8, Math.max(1.42, a.y + 1.45), Math.max(a.z + 5.4, 5.6)),
          4.4,
        );
        const toLook = new Vector3(a.x, a.y + 2.35, a.z - 0.4);
        const midPos = this.clampSafe(fromPos.clone().lerp(toPos, 0.55), 4.4);
        midPos.y = Math.max(1.5, midPos.y);
        return this.launch({
          kind: 'action',
          duration: 1.75,
          awaitAt: 0.58,
          fromPos,
          fromLook,
          fromFov,
          midPos,
          midLook: fromLook.clone().lerp(toLook, 0.6),
          midFov: lerp(fromFov, this.cfg.idle.fov - 4.5, 0.55),
          toPos,
          toLook,
          toFov: this.cfg.idle.fov - 4.5,
          rollPeak: -1.3,
          rate: this.rateOf(ctx),
        }).then(() => true);
      }

      // 2. BOSS / ENEMY ACTION — Dramatic Low-Angle Boss Threat Framing from Open Front-Left!
      if (ctx.actor.side === 'enemy') {
        const b = targetPos ? new Vector3(...targetPos) : this.partyCenter();
        const mid = a.clone().lerp(b, 0.4);
        const toPos = this.clampSafe(
          new Vector3(
            lerp(this.cfg.idle.pos[0], mid.x + side * 1.25, 0.68),
            2.32,
            Math.max(Math.max(a.z, b.z) + 8.3, 8.8),
          ),
          6.4,
        );
        const toLook = new Vector3(a.x * 0.65 + b.x * 0.35, 2.28, a.z * 0.65 + b.z * 0.35);
        const midPos = this.clampSafe(fromPos.clone().lerp(toPos, 0.55), 6.4);
        return this.launch({
          kind: 'action',
          duration: 1.0,
          awaitAt: 0.36,
          fromPos,
          fromLook,
          fromFov,
          midPos,
          midLook: fromLook.clone().lerp(toLook, 0.6),
          midFov: lerp(fromFov, this.cfg.idle.fov - 1.9, 0.55),
          toPos,
          toLook,
          toFov: this.cfg.idle.fov - 1.9,
          rollPeak: 1.35,
          rate: this.rateOf(ctx),
        }).then(() => true);
      }

      // 3. PARTY MAGIC CAST / ITEM — Clean Front-3/4 Caster Showcase + Fayth Glyph Underfoot!
      if ((isCast || ctx.action.kind === 'item') && ctx.actor.side === 'party') {
        const toPos = this.clampSafe(
          new Vector3(a.x - side * 2.45, Math.max(1.65, a.y + 1.85), Math.max(a.z + 5.25, 5.5)),
          4.4,
        );
        const toLook = new Vector3(a.x - side * 0.6, a.y + 1.35, a.z - 0.3);
        const midPos = this.clampSafe(fromPos.clone().lerp(toPos, 0.55), 4.4);
        return this.launch({
          kind: 'action',
          duration: 1.05,
          awaitAt: 0.42,
          fromPos,
          fromLook,
          fromFov,
          midPos,
          midLook: fromLook.clone().lerp(toLook, 0.6),
          midFov: lerp(fromFov, this.cfg.idle.fov - 3.6, 0.55),
          toPos,
          toLook,
          toFov: this.cfg.idle.fov - 3.6,
          rollPeak: -1.1,
          rate: this.rateOf(ctx),
        }).then(() => true);
      }

      // 4. PARTY / AEON MELEE, SKILL & BLITZBALL — Dynamic Mid-Arena Side-Front Tracking Shot!
      //    Frames BOTH the dashing hero (or Wakka throwing Blitzball) AND the target boss
      //    clearly across the open battleground from the open spectator front!
      const b = targetPos ? new Vector3(...targetPos) : new Vector3(...this.cfg.idle.look);
      const mid = a.clone().lerp(b, 0.5);
      const span = a.distanceTo(b);
      const zPad = span > 4.6 ? 8.2 : 7.2;
      const toPos = this.clampSafe(
        new Vector3(
          lerp(this.cfg.idle.pos[0], mid.x + side * 0.85, 0.68),
          2.35,
          Math.max(Math.max(a.z, b.z) + zPad, 7.6),
        ),
        6.0,
      );
      const toLook = new Vector3(mid.x, Math.max(1.5, mid.y + 1.65), mid.z);
      const midPos = this.clampSafe(fromPos.clone().lerp(toPos, 0.55), 6.0);
      midPos.y = Math.max(2.1, midPos.y + 0.14);

      return this.launch({
        kind: 'action',
        duration: 0.96,
        awaitAt: 0.32,
        fromPos,
        fromLook,
        fromFov,
        midPos,
        midLook: fromLook.clone().lerp(toLook, 0.6),
        midFov: lerp(fromFov, this.cfg.idle.fov - 2.5, 0.55),
        toPos,
        toLook,
        toFov: this.cfg.idle.fov - 2.5,
        rollPeak: -1.25,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    impact: (ctx: ImpactShot): boolean => {
      const isFinisher = Boolean(ctx.lethal && ctx.target.side === 'enemy');
      if (!ctx.skipping && this.callouts) {
        if (isFinisher) {
          this.callouts.trigger(
            {
              kind: 'finisher',
              ...(ctx.actor?.id ? { actorId: ctx.actor.id } : {}),
              targetId: ctx.target.id,
            },
            { reducedMotion: ctx.reducedMotion === true },
          );
        } else if (ctx.heavy && ctx.target.side === 'enemy' && ctx.hitIndex === 0) {
          this.callouts.trigger(
            {
              kind: 'heavy',
              ...(ctx.actor?.id ? { actorId: ctx.actor.id } : {}),
              targetId: ctx.target.id,
            },
            { reducedMotion: ctx.reducedMotion === true },
          );
        }
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam) return false;
      // Punchy impact recoil + micro-shake + slight FOV kick + cinema chromatic surge on landed blows
      const strength = isFinisher || ctx.heavy || ctx.lethal ? 1.0 : ctx.hitIndex === 0 ? 0.58 : 0.36;
      this.impactPunch = Math.max(this.impactPunch, strength);
      this.impactRoll = (ctx.target.side === 'enemy' ? 1 : -1) * (isFinisher ? 1.65 : 1.05) * strength;
      this.cam.shake(isFinisher ? 0.18 : ctx.heavy || ctx.lethal ? 0.14 : 0.055, isFinisher ? 280 : ctx.heavy ? 240 : 130);
      this.cfg.onImpact?.(strength);
      const tPos = this.cfg.where(ctx.target.id);
      if (isFinisher) {
        this.cfg.onSlowMo?.(650);
        audio.pulseSlowMo?.(650);
        if (tPos) {
          this.cfg.vfx?.spawn('overdrive', tPos, 1.65);
          this.cfg.vfx?.spawnGroundShockwave(tPos, 0xffe494, 7.2, 1.15);
          this.cfg.vfx?.spawnBattleScar(tPos, 'fayth', 2.75);
          this.cfg.onWorldReaction?.({ color: 0xffe494, pos: [tPos[0], tPos[1] + 2.0, tPos[2]], intensity: 16.0, eclipse: 0.72 });
        }
      } else if (tPos && (ctx.heavy || ctx.lethal || ctx.hitIndex === 0)) {
        const col = ctx.heavy || ctx.lethal ? 0xffdc7a : 0x88ecff;
        this.cfg.vfx?.spawnGroundShockwave(tPos, col, ctx.heavy || ctx.lethal ? 4.2 : 2.8, 0.56);
        if ((ctx.heavy || ctx.lethal) && ctx.hitIndex === 0) {
          const elemScar = elementToScar(ctx.element);
          if (elemScar) {
            this.cfg.vfx?.spawnBattleScar(tPos, elemScar, 2.05);
          }
        }
        this.cfg.onWorldReaction?.({
          color: col,
          pos: [tPos[0], tPos[1] + 1.5, tPos[2]],
          intensity: ctx.heavy || ctx.lethal ? 10.5 : 6.2,
          eclipse: ctx.heavy || ctx.lethal ? 0.24 : 0,
        });
      }
      return true;
    },

    telegraph: (ctx: TelegraphShot): ShotAnswer => {
      const enemyPos = this.cfg.where(ctx.enemy.id);
      if (!ctx.skipping) {
        this.callouts?.trigger(
          {
            kind: 'telegraph',
            enemyId: ctx.enemy.id,
            stage: ctx.stage,
            ...(ctx.name ? { name: ctx.name } : {}),
          },
          { reducedMotion: ctx.reducedMotion === true },
        );
        if (enemyPos && this.cfg.glyphs) {
          this.cfg.glyphs.spawnCastGlyph(enemyPos, 'dark', ctx.stage === 2 ? 1.55 : 1.15, 1.3);
        }
        if (enemyPos && ctx.stage === 2) {
          this.cfg.onWorldReaction?.({ color: 0xff5a7a, pos: [enemyPos[0], enemyPos[1] + 2.2, enemyPos[2]], intensity: 11.0, eclipse: 0.36 });
          this.playGuardedSfx('ultimate-charge', { volume: 0.72, pitch: 0.92 });
          if (ctx.reducedMotion !== true) this.setDof(0.32);
        }
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !enemyPos) return false;

      const side = this.cfg.partySign;
      const ePos = new Vector3(...enemyPos);
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();
      const fromFov = this.cam.camera.fov;
      // Clamped front-hemisphere dramatic low-angle boss framing — NEVER behind the boss!
      const toPos = this.clampSafe(
        new Vector3(ePos.x + side * 2.6, Math.max(1.85, ePos.y + 1.95), Math.max(ePos.z + 6.8, 4.6)),
        4.6,
      );
      const toLook = new Vector3(ePos.x, ePos.y + 2.25, ePos.z);
      const midPos = this.clampSafe(fromPos.clone().lerp(toPos, 0.52), 4.6);
      const targetFov = ctx.stage === 2 ? this.cfg.idle.fov - 6.8 : this.cfg.idle.fov - 4.8;

      return this.launch({
        kind: 'telegraph',
        duration: 1.25,
        awaitAt: 0.45,
        fromPos,
        fromLook,
        fromFov,
        midPos,
        midLook: fromLook.clone().lerp(toLook, 0.65),
        midFov: lerp(fromFov, targetFov, 0.55),
        toPos,
        toLook,
        toFov: targetFov,
        rollPeak: ctx.stage === 2 ? 1.85 : 1.0,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    formChange: (ctx: FormChangeShot): ShotAnswer => {
      const enemyPos = this.cfg.where(ctx.enemy.id);
      if (!ctx.skipping) {
        this.callouts?.trigger(
          { kind: 'formChange', enemyId: ctx.enemy.id },
          { reducedMotion: ctx.reducedMotion === true },
        );
        if (enemyPos && this.cfg.glyphs) {
          this.cfg.glyphs.spawnSummonPillar(enemyPos, 1.55);
        }
        if (enemyPos) {
          const phaseUlt = classifyFormChangeUltimate(ctx.enemy.id);
          if (phaseUlt) {
            this.triggerSignatureUltimate(phaseUlt, ctx.enemy.id, enemyPos, [enemyPos], ctx);
          } else {
            this.playGuardedSfx('ultimate-charge', { volume: 0.85 });
            this.cfg.vfx?.spawnBattleScar(enemyPos, 'fayth', 2.45);
            this.cfg.vfx?.spawnGroundShockwave(enemyPos, 0xffd266, 5.4, 0.9);
            this.cfg.onWorldReaction?.({ color: 0xffc864, pos: [enemyPos[0], enemyPos[1] + 2.4, enemyPos[2]], intensity: 12.0, eclipse: 0.44 });
            if (ctx.reducedMotion !== true) this.setDof(0.44);
          }
        }
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !enemyPos) return false;

      const side = this.cfg.partySign;
      const ePos = new Vector3(...enemyPos);
      const pivot = new Vector3(ePos.x, ePos.y + 2.25, ePos.z);
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();
      const fromFov = this.cam.camera.fov;
      // Safe front-hemisphere ±18° arc strictly in front of the transforming boss!
      const centerAng = Math.PI / 2 - side * 0.34; // front-left of boss in FFX
      const arc: FrontArcSpec = {
        pivot,
        radius: 7.4,
        fromAng: centerAng - 0.3,
        toAng: centerAng + 0.3,
        yStart: Math.max(1.9, ePos.y + 2.05),
        yEnd: Math.max(2.15, ePos.y + 2.4),
        minZ: Math.max(ePos.z + 6.2, 4.4),
        blendInFrac: 0.42,
      };
      const endPos = this.clampSafe(
        new Vector3(pivot.x + Math.cos(arc.toAng) * arc.radius, arc.yEnd, pivot.z + Math.sin(arc.toAng) * arc.radius),
        arc.minZ,
      );

      return this.launch({
        kind: 'formChange',
        duration: 1.65,
        awaitAt: 0.6,
        fromPos,
        fromLook,
        fromFov,
        midPos: fromPos.clone().lerp(endPos, 0.5),
        midLook: pivot.clone(),
        midFov: 32,
        toPos: endPos,
        toLook: pivot.clone(),
        toFov: 31,
        rollPeak: 1.5,
        arc,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    overdriveStart: (ctx: ActionShot): ShotAnswer => {
      const actorPos = this.cfg.where(ctx.actor.id);
      const targetPos = ctx.targets[0] ? this.cfg.where(ctx.targets[0].id) : null;
      const sigUltimate = classifySignatureUltimate(
        ctx.action.abilityId,
        ctx.action.name,
        ctx.actor.id,
        ctx.action.kind,
      );
      if (!ctx.skipping) {
        audio.pulseHeroicSting?.('overdrive');
        this.callouts?.trigger(
          {
            kind: 'overdrive',
            actorId: ctx.actor.id,
            ...(ctx.action.abilityId ? { abilityId: ctx.action.abilityId } : {}),
            ...(ctx.action.name ? { abilityName: ctx.action.name } : {}),
            game: this.cfg.game ?? 'ffx',
          },
          { reducedMotion: ctx.reducedMotion === true },
        );
        if (actorPos) {
          this.cfg.glyphs?.spawnCastGlyph(actorPos, 'overdrive', 1.35, 1.5);
          if (sigUltimate) {
            const allTargets: V3[] = [];
            for (const t of ctx.targets) {
              const tp = this.cfg.where(t.id);
              if (tp) allTargets.push(tp);
            }
            this.triggerSignatureUltimate(
              sigUltimate,
              ctx.actor.id,
              actorPos,
              allTargets.length > 0 ? allTargets : [targetPos ?? actorPos],
              ctx,
            );
          } else {
            this.cfg.vfx?.spawn('overdrive', actorPos, 0.95);
            this.cfg.vfx?.spawnGroundShockwave(actorPos, 0xffdf78, 4.6, 0.85);
            this.cfg.onWorldReaction?.({ color: 0xffdf78, pos: [actorPos[0], actorPos[1] + 2.2, actorPos[2]], intensity: 4.8, eclipse: 0.28 });
            this.cfg.onImpact?.(0.62);
            this.playGuardedSfx('ultimate-charge', { volume: 0.85 });
            if (ctx.reducedMotion !== true) this.setDof(0.48);
            const scarAt = targetPos ?? actorPos;
            this.schedule(() => {
              this.cfg.vfx?.spawnBattleScar(scarAt, 'fayth', 2.45);
              this.playGuardedSfx('ultimate-impact', { volume: 0.88 });
            }, Math.max(80, ctx.ms(620)));
          }
        }
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;

      const side = this.cfg.partySign;
      const a = new Vector3(...actorPos);
      const b = targetPos ? new Vector3(...targetPos) : null;
      const isTall = ctx.actor.side === 'aeon' || ctx.actor.side === 'enemy';
      const dashedNearTarget = ctx.actor.side !== 'enemy' && b !== null && a.distanceTo(b) < 3.4;

      // Arena-Safe Front-3/4 Heroic Push-In & Clamped ±19° Front-Hemisphere Arc!
      // NEVER orbits blindly behind stage pillars or cliff faces; strictly enforces z >= a.z + 3.8!
      const pivot = new Vector3(a.x, a.y + (isTall ? 2.05 : 1.35), a.z);
      const spansArena =
        sigUltimate === 'mega-flare' ||
        sigUltimate === 'energy-ray' ||
        sigUltimate === 'total-annihilation' ||
        sigUltimate === 'bfa-ultimate';
      const lookTarget =
        spansArena && b !== null
          ? pivot.clone().lerp(new Vector3(b.x, b.y + 1.55, b.z), 0.28)
          : pivot.clone();
      const radius = isTall ? (spansArena ? 7.2 : 6.6) : 5.65;
      const centerAng =
        ctx.actor.side === 'enemy'
          ? Math.PI / 2 - side * 0.36
          : dashedNearTarget
            ? Math.PI / 2 - side * 0.14
            : Math.PI / 2 + side * 0.42;
      const halfSweep = 0.31; // ±17.8° safe front-hemisphere sweep!
      const arc: FrontArcSpec = {
        pivot,
        radius,
        fromAng: centerAng + side * halfSweep,
        toAng: centerAng - side * halfSweep,
        yStart: Math.max(1.48, a.y + (isTall ? 1.95 : 1.55)),
        yEnd: Math.max(1.68, a.y + (isTall ? 2.3 : 1.78)),
        minZ: Math.max(a.z + 3.8, 3.8),
        blendInFrac: 0.4,
      };
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();
      const fromFov = this.cam.camera.fov;
      const endPos = this.clampSafe(
        new Vector3(pivot.x + Math.cos(arc.toAng) * arc.radius, arc.yEnd, pivot.z + Math.sin(arc.toAng) * arc.radius),
        arc.minZ,
      );
      const targetFov = isTall ? (spansArena ? 35 : 33) : 30;

      return this.launch({
        kind: 'overdrive',
        duration: sigUltimate ? 2.0 : 1.7,
        awaitAt: sigUltimate ? 0.88 : 0.78,
        fromPos,
        fromLook,
        fromFov,
        midPos: fromPos.clone().lerp(endPos, 0.5),
        midLook: lookTarget.clone(),
        midFov: lerp(fromFov, targetFov, 0.6),
        toPos: endPos,
        toLook: lookTarget.clone(),
        toFov: targetFov,
        rollPeak: ctx.actor.side === 'enemy' ? 1.7 : -1.7,
        arc,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    overdriveEnd: (_ctx: ActorShot): ShotAnswer => false,

    actionClose: (ctx: ActorShot): ShotAnswer => {
      this.holdingBreath = false;
      this.lastUltimateSig = null;
      this.setDof(0);
      this.cfg.vfx?.setTargetAnchor(null);
      if (!this.cam) return false;
      const idlePos = new Vector3(...this.cfg.idle.pos);
      const idleLook = new Vector3(...this.cfg.idle.look);
      if (ctx.skipping || ctx.reducedMotion === true) {
        this.stop();
        this.curPos.copy(idlePos);
        this.curLook.copy(idleLook);
        this.curFov = this.cfg.idle.fov;
        ctx.camera.snapTo('idle');
        return true;
      }

      // Dedicated continuous `return` shot inside SpiraCameraDirector — eliminates rig fights & snaps!
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();
      const fromFov = this.cam.camera.fov;
      return this.launch({
        kind: 'return',
        duration: 0.55,
        awaitAt: 0.48,
        settleToIdle: true,
        fromPos,
        fromLook,
        fromFov,
        midPos: fromPos.clone().lerp(idlePos, 0.52),
        midLook: fromLook.clone().lerp(idleLook, 0.52),
        midFov: lerp(fromFov, this.cfg.idle.fov, 0.52),
        toPos: idlePos,
        toLook: idleLook,
        toFov: this.cfg.idle.fov,
        rollPeak: 0,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    victory: (ctx: ShotCtx): ShotAnswer => {
      this.cfg.onVictoryStart?.();
      this.cfg.vfx?.setActiveAnchor(null);
      this.cfg.vfx?.setTargetAnchor(null);
      this.holdingBreath = false;
      const center = this.partyCenter();
      const victoryOrigin: V3 = [center.x, 0, center.z];
      if (!ctx.skipping) {
        this.cfg.vfx?.spawnVictorySending(victoryOrigin, 1.18);
        this.cfg.onWorldReaction?.({ color: 0xffe494, pos: [victoryOrigin[0], 2.4, victoryOrigin[2]], intensity: 11.5, eclipse: 0 });
        this.callouts?.trigger(
          { kind: 'victory', game: this.cfg.game ?? 'ffx' },
          { reducedMotion: ctx.reducedMotion === true },
        );
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam) return false;
      this.setDof(0.42);

      // Graceful front-hemisphere celebration sweep across the celebrating party triad!
      const focus = new Vector3(center.x, 1.3, center.z);
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();
      const fromFov = this.cam.camera.fov;
      const arc: FrontArcSpec = {
        pivot: focus,
        radius: 5.8,
        fromAng: Math.PI / 2 - 0.36, // front-right 3/4 of celebrating triad
        toAng: Math.PI / 2 + 0.28,   // smoothly sweeping across front-left
        yStart: 2.05,
        yEnd: 2.2,
        minZ: Math.max(center.z + 4.8, 5.2),
        blendInFrac: 0.32,
      };
      const endPos = this.clampSafe(
        new Vector3(focus.x + Math.cos(arc.toAng) * arc.radius, arc.yEnd, focus.z + Math.sin(arc.toAng) * arc.radius),
        arc.minZ,
      );

      void this.launch({
        kind: 'victory',
        duration: 4.4,
        awaitAt: 0.1,
        fromPos,
        fromLook,
        fromFov,
        midPos: fromPos.clone().lerp(endPos, 0.5),
        midLook: focus.clone(),
        midFov: 33,
        toPos: endPos,
        toLook: focus.clone(),
        toFov: 32,
        rollPeak: 0,
        arc,
        rate: this.rateOf(ctx),
      });
      return true;
    },
  };

  dispose(): void {
    this.lastUltimateSig = null;
    this.stop();
    if (this.cam) {
      SpiraCameraDirector.byCamera.delete(this.cam);
    }
    this.writeSceneDirector(null);
    for (const id of this.pendingTimers) clearTimeout(id);
    this.pendingTimers.clear();
    this.callouts?.dispose();
    this.cam = null;
  }
}
