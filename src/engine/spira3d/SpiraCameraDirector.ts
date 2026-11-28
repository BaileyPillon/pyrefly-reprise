/**
 * Expedition 33 x FFX Dynamic 3D Camera Director for Echoes of Spira.
 *
 * Replaces static wide-angle cameras and jarring instant cuts with smooth,
 * spring-damped cinematic cinematography:
 *  - Sweeping aerial opening fly-in across the 3D arena
 *  - Gentle handheld breathing idle
 *  - Dynamic action push-in with subtle dutch roll during attacks & spells
 *  - Dramatic circular orbit during Summons, Overdrives & Victory
 *  - World-space 3D VFX dispatch synchronized with ShotDirector beats
 */

import { Vector3 } from 'three';
import type { BattleCamera } from '../BattleCamera.ts';
import type { ActionShot, ActorShot, BattleStartShot, ShotAnswer, ShotCtx, ShotDirector } from '../ShotDirector.ts';
import { classifyAbilityVfx, type Spira3dVfx } from './Spira3dVfx.ts';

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
  readonly vfx?: Spira3dVfx;
  readonly where: (id: string) => V3 | null;
  readonly onVictoryStart?: () => void;
}

const SPIRA_RIG = 'spira-cinematic';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface ActiveShot {
  readonly kind: 'opening' | 'action' | 'overdrive' | 'victory';
  readonly duration: number;
  readonly awaitAt: number;
  readonly fromPos: Vector3;
  readonly fromLook: Vector3;
  readonly fromFov: number;
  readonly midPos: Vector3;
  readonly midLook: Vector3;
  readonly midFov: number;
  readonly toPos: Vector3;
  readonly toLook: Vector3;
  readonly toFov: number;
  readonly rollPeak: number;
  readonly orbitCenter?: Vector3;
  readonly orbitRadius?: number;
  readonly orbitHeight?: number;
  t: number;
  rate: number;
  resolved: boolean;
  resolve: (() => void) | null;
}

export class SpiraCameraDirector {
  private cam: BattleCamera | null = null;
  private shot: ActiveShot | null = null;
  private clock = 0;
  private readonly curPos = new Vector3();
  private readonly curLook = new Vector3();
  private readonly scratchA = new Vector3();
  private readonly scratchB = new Vector3();
  private curFov: number;

  constructor(private readonly cfg: SpiraCameraConfig) {
    this.curPos.set(...cfg.idle.pos);
    this.curLook.set(...cfg.idle.look);
    this.curFov = cfg.idle.fov;
  }

  bind(cam: BattleCamera | null): void {
    this.cam = cam;
    if (!cam) {
      this.stop();
      return;
    }
    const start = this.cfg.opening[0];
    this.curPos.set(...start.pos);
    this.curLook.set(...start.look);
    this.curFov = start.fov;
    this.writeRig(this.curPos, this.curLook, this.curFov, start.roll ?? 0);
  }

  stop(): void {
    const r = this.shot?.resolve;
    this.shot = null;
    this.cam?.setRoll(0);
    r?.();
  }

  private rateOf(ctx: ShotCtx): number {
    const ms = ctx.ms(1000);
    return ms > 0 ? Math.min(3.0, Math.max(0.5, 1000 / ms)) : 1;
  }

  private writeRig(pos: Vector3, look: Vector3, fov: number, roll: number): void {
    if (!this.cam) return;
    this.cam.addRig(SPIRA_RIG, {
      position: [pos.x, pos.y, pos.z],
      lookAt: [look.x, look.y, look.z],
      fov,
      sway: 0,
    });
    this.cam.snapTo(SPIRA_RIG);
    this.cam.setRoll(roll);
  }

  private eye(): Vector3 {
    const p = this.cam?.camera.position;
    return p ? p.clone() : this.curPos.clone();
  }

  private launch(s: Omit<ActiveShot, 't' | 'resolved' | 'resolve'>): Promise<void> {
    this.stop();
    if (!this.cam) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.shot = { ...s, t: 0, resolved: false, resolve };
    });
  }

  update(dt: number): void {
    this.clock += dt;
    const cam = this.cam;
    const s = this.shot;
    if (!cam || !s) return;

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
    const e = easeInOutCubic(u);

    if (s.orbitCenter && s.orbitRadius) {
      // Smooth 3D cinematic arc around subject (Overdrive / Summon / Victory)
      const startAng = Math.atan2(s.fromPos.z - s.orbitCenter.z, s.fromPos.x - s.orbitCenter.x);
      const sweep = s.kind === 'victory' ? Math.PI * 0.65 : Math.PI * 0.55;
      const ang = startAng + sweep * e;
      const r = lerp(s.fromPos.distanceTo(s.orbitCenter), s.orbitRadius, Math.min(1, e * 1.4));
      this.curPos.set(
        s.orbitCenter.x + Math.cos(ang) * r,
        lerp(s.fromPos.y, s.orbitHeight ?? s.toPos.y, e),
        s.orbitCenter.z + Math.sin(ang) * r,
      );
      this.curLook.lerpVectors(s.fromLook, s.toLook, Math.min(1, e * 1.6));
      this.curFov = lerp(s.fromFov, s.toFov, e);
    } else {
      // Quadratic Bezier fly-through (from -> mid -> to)
      const omt = 1 - e;
      this.scratchA.copy(s.fromPos).multiplyScalar(omt * omt);
      this.scratchB.copy(s.midPos).multiplyScalar(2 * omt * e);
      this.curPos.copy(s.toPos).multiplyScalar(e * e).add(this.scratchA).add(this.scratchB);

      this.scratchA.copy(s.fromLook).multiplyScalar(omt * omt);
      this.scratchB.copy(s.midLook).multiplyScalar(2 * omt * e);
      this.curLook.copy(s.toLook).multiplyScalar(e * e).add(this.scratchA).add(this.scratchB);

      this.curFov = omt * omt * s.fromFov + 2 * omt * e * s.midFov + e * e * s.toFov;
    }

    const roll = s.rollPeak * Math.sin(u * Math.PI);
    this.writeRig(this.curPos, this.curLook, this.curFov, roll);

    if (u >= 1) {
      const done = s.resolve;
      this.shot = null;
      if (s.kind !== 'victory') {
        cam.setRoll(0);
      }
      done?.();
    }
  }

  readonly shotDirector: ShotDirector = {
    battleStart: (ctx: BattleStartShot): ShotAnswer => {
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam) {
        ctx.camera.snapTo('idle');
        return true;
      }
      const [k0, k1, k2] = this.cfg.opening;
      return this.launch({
        kind: 'opening',
        duration: 2.8,
        awaitAt: 2.2,
        fromPos: new Vector3(...k0.pos),
        fromLook: new Vector3(...k0.look),
        fromFov: k0.fov,
        midPos: new Vector3(...k1.pos),
        midLook: new Vector3(...k1.look),
        midFov: k1.fov,
        toPos: new Vector3(...k2.pos),
        toLook: new Vector3(...k2.look),
        toFov: k2.fov,
        rollPeak: -0.025,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    actionOpen: (ctx: ActionShot): ShotAnswer => {
      const actorPos = this.cfg.where(ctx.actor.id);
      const targetPos = ctx.targets[0] ? this.cfg.where(ctx.targets[0].id) : null;
      const vfxKind = classifyAbilityVfx(ctx.action.abilityId, ctx.action.kind);

      // Highlight the acting fighter on the ground
      if (actorPos) this.cfg.vfx?.setActiveAnchor(actorPos);

      // Spawn world-space 3D VFX at the target (or caster for self-buffs/heals)
      if (this.cfg.vfx && !ctx.skipping) {
        const at = targetPos ?? actorPos;
        if (at) {
          const isBig = vfxKind === 'overdrive' || ctx.targets.length > 1;
          const delayMs = ctx.action.kind === 'cast' ? 280 : 180;
          window.setTimeout(() => {
            if (ctx.targets.length > 1) {
              for (const t of ctx.targets) {
                const tp = this.cfg.where(t.id);
                if (tp) this.cfg.vfx?.spawn(vfxKind, tp, isBig ? 1.25 : 1.0);
              }
            } else {
              this.cfg.vfx?.spawn(vfxKind, at, isBig ? 1.35 : 1.05);
            }
          }, Math.max(40, ctx.ms(delayMs)));
        }
      }

      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;

      // Expedition 33 dynamic action shot: smooth push-in framing attacker & target
      const a = new Vector3(...actorPos);
      const b = targetPos ? new Vector3(...targetPos) : new Vector3(...this.cfg.idle.look);
      const mid = a.clone().lerp(b, 0.45);
      const isCast = ctx.action.kind === 'cast';
      const side = this.cfg.partySign;
      const toPos = new Vector3(
        lerp(this.cfg.idle.pos[0], a.x + side * 3.6, 0.58),
        isCast ? 2.45 : 2.15,
        lerp(this.cfg.idle.pos[2], Math.max(a.z, b.z) + 5.6, 0.62),
      );
      const toLook = new Vector3(mid.x, Math.max(1.25, mid.y + 1.35), mid.z);

      return this.launch({
        kind: 'action',
        duration: 1.05,
        awaitAt: 0.36,
        fromPos: this.eye(),
        fromLook: this.curLook.clone(),
        fromFov: this.cam.camera.fov,
        midPos: this.eye().lerp(toPos, 0.55).add(new Vector3(0, 0.25, 0)),
        midLook: this.curLook.clone().lerp(toLook, 0.6),
        midFov: this.cfg.idle.fov - 2,
        toPos,
        toLook,
        toFov: isCast ? this.cfg.idle.fov - 4.5 : this.cfg.idle.fov - 3.0,
        rollPeak: ctx.actor.side === 'party' ? -0.032 : 0.032,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    overdriveStart: (ctx: ActionShot): ShotAnswer => {
      const actorPos = this.cfg.where(ctx.actor.id);
      if (actorPos && this.cfg.vfx && !ctx.skipping) {
        this.cfg.vfx.spawn('overdrive', actorPos, 1.45);
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;
      const center = new Vector3(actorPos[0], actorPos[1] + 1.35, actorPos[2]);
      return this.launch({
        kind: 'overdrive',
        duration: 1.8,
        awaitAt: 0.85,
        fromPos: this.eye(),
        fromLook: this.curLook.clone(),
        fromFov: this.cam.camera.fov,
        midPos: this.eye(),
        midLook: center.clone(),
        midFov: 32,
        toPos: center.clone().add(new Vector3(3.5, 1.4, 4.5)),
        toLook: center.clone(),
        toFov: 30,
        rollPeak: -0.045,
        orbitCenter: center,
        orbitRadius: 4.8,
        orbitHeight: actorPos[1] + 2.35,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    overdriveEnd: (_ctx: ActorShot): ShotAnswer => false,

    actionClose: (_ctx: ActorShot): ShotAnswer => {
      if (!this.cam) return false;
      // Gently return camera to the idle framing after each beat
      this.cam.moveTo('idle', 520, 'cubicOut');
      return false;
    },

    victory: (ctx: ShotCtx): ShotAnswer => {
      this.cfg.onVictoryStart?.();
      this.cfg.vfx?.setActiveAnchor(null);
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam) return false;
      const focus = new Vector3(this.cfg.partySign * 2.2, 1.35, 0.5);
      void this.launch({
        kind: 'victory',
        duration: 4.5,
        awaitAt: 0.1,
        fromPos: this.eye(),
        fromLook: this.curLook.clone(),
        fromFov: this.cam.camera.fov,
        midPos: this.eye(),
        midLook: focus,
        midFov: 32,
        toPos: focus.clone().add(new Vector3(0, 1.5, 5.2)),
        toLook: focus,
        toFov: 31,
        rollPeak: 0,
        orbitCenter: focus,
        orbitRadius: 5.4,
        orbitHeight: 2.3,
        rate: this.rateOf(ctx),
      });
      return true;
    },
  };

  dispose(): void {
    this.stop();
    this.cam = null;
  }
}
