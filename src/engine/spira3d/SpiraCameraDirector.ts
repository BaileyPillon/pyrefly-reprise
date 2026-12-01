/**
 * Expedition 33 x FFX Dynamic 3D Camera Director for Echoes of Spira.
 *
 * Replaces static wide-angle cameras and jarring cuts with smooth, spring-damped cinematography:
 *  - Sweeping aerial opening fly-in across the modular 3D arena
 *  - Subtle Expedition 33 active-turn over-the-shoulder hero focus (`turnStart`) with organic breathing
 *  - Dynamic action push-in framing melee sprints, spell casts & projectiles (`actionOpen`)
 *  - Punchy impact recoil, brief FOV kick & directional micro-shake (`impact`)
 *  - Dramatic low-angle boss telegraph push-in (`telegraph`) & form-change orbit (`formChange`)
 *  - Sweeping circular orbit during Overdrives, Aeon Summons & Victory
 *  - Synchronized world-space Spiran Fayth glyphs, 3D projectiles, and VFX bursts
 */

import { Vector3 } from 'three';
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
import { classifyAbilityVfx, type Spira3dVfx } from './Spira3dVfx.ts';
import { audio } from '../../audio/index.ts';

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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface ActiveShot {
  readonly kind: 'opening' | 'turn' | 'action' | 'telegraph' | 'formChange' | 'overdrive' | 'victory';
  readonly duration: number;
  readonly awaitAt: number;
  readonly holdBreathing?: boolean;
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
  private readonly breathPos = new Vector3();
  private readonly breathLook = new Vector3();
  private readonly scratchA = new Vector3();
  private readonly scratchB = new Vector3();
  private curFov: number;
  /** Brief impact recoil & FOV punch spring decaying smoothly over 220 ms. */
  private impactPunch = 0;
  private impactRoll = 0;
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
    this.holdingBreath = false;
    this.writeRig(this.curPos, this.curLook, this.curFov, start.roll ?? 0);
  }

  stop(): void {
    const r = this.shot?.resolve;
    this.shot = null;
    this.holdingBreath = false;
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
    this.curPos.copy(s.fromPos);
    this.curLook.copy(s.fromLook);
    this.curFov = s.fromFov;
    this.writeRig(this.curPos, this.curLook, this.curFov, 0);
    return new Promise<void>((resolve) => {
      this.shot = { ...s, t: 0, resolved: false, resolve };
    });
  }

  update(dt: number): void {
    this.clock += Math.max(0, dt);
    const cam = this.cam;
    if (!cam) return;

    // Decay impact FOV/roll punch smoothly
    if (this.impactPunch > 0.001) {
      this.impactPunch *= Math.exp(-dt * 12.5);
      this.impactRoll *= Math.exp(-dt * 10.0);
    } else {
      this.impactPunch = 0;
      this.impactRoll = 0;
    }

    const s = this.shot;
    if (!s) {
      // Gentle handheld Expedition 33 breathing while holding an active-turn over-the-shoulder view
      if (this.holdingBreath && cam.rigName === SPIRA_RIG) {
        const bx = Math.sin(this.clock * 1.15) * 0.085;
        const by = Math.cos(this.clock * 0.85) * 0.045;
        this.breathPos.set(this.curPos.x + bx, this.curPos.y + by, this.curPos.z);
        this.breathLook.set(this.curLook.x + bx * 0.25, this.curLook.y + by * 0.25, this.curLook.z);
        this.writeRig(this.breathPos, this.breathLook, this.curFov - this.impactPunch * 1.75, this.impactRoll);
      } else if (this.impactPunch > 0.002 && cam.rigName === SPIRA_RIG) {
        this.writeRig(this.curPos, this.curLook, this.curFov - this.impactPunch * 1.75, this.impactRoll);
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
    const e = easeInOutCubic(u);

    if (s.orbitCenter && s.orbitRadius) {
      const startAng = Math.atan2(s.fromPos.z - s.orbitCenter.z, s.fromPos.x - s.orbitCenter.x);
      const sweep = s.kind === 'victory' ? Math.PI * 0.65 : s.kind === 'formChange' ? Math.PI * 0.42 : Math.PI * 0.55;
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
      const omt = 1 - e;
      this.scratchA.copy(s.fromPos).multiplyScalar(omt * omt);
      this.scratchB.copy(s.midPos).multiplyScalar(2 * omt * e);
      this.curPos.copy(s.toPos).multiplyScalar(e * e).add(this.scratchA).add(this.scratchB);

      this.scratchA.copy(s.fromLook).multiplyScalar(omt * omt);
      this.scratchB.copy(s.midLook).multiplyScalar(2 * omt * e);
      this.curLook.copy(s.toLook).multiplyScalar(e * e).add(this.scratchA).add(this.scratchB);

      this.curFov = omt * omt * s.fromFov + 2 * omt * e * s.midFov + e * e * s.toFov;
    }

    const roll = s.rollPeak * Math.sin(u * Math.PI) + this.impactRoll;
    this.writeRig(this.curPos, this.curLook, this.curFov - this.impactPunch * 1.75, roll);

    if (u >= 1) {
      const done = s.resolve;
      const keepBreath = s.holdBreathing === true;
      this.shot = null;
      this.holdingBreath = keepBreath;
      if (s.kind !== 'victory' && !keepBreath) {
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
        duration: 2.6,
        awaitAt: 2.0,
        holdBreathing: true,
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

    turnStart: (ctx: ActorShot): ShotAnswer => {
      const actor = ctx.actor;
      if (!actor) return false;
      const actorPos = this.cfg.where(actor.id);
      if (actorPos) this.cfg.vfx?.setActiveAnchor(actorPos);

      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;
      // Subtle Expedition 33 over-the-shoulder framing on active player/aeon turns (leaves HUD clear!)
      if (actor.side !== 'party' && actor.side !== 'aeon') return false;

      const side = this.cfg.partySign;
      const idlePos = new Vector3(...this.cfg.idle.pos);
      const idleLook = new Vector3(...this.cfg.idle.look);
      const a = new Vector3(...actorPos);

      // Blend ~36% from idle toward an over-the-shoulder vantage behind the active hero looking across to the boss
      const shoulderPos = new Vector3(a.x + side * 2.9, Math.max(1.85, a.y + 1.95), a.z + 5.8);
      const toPos = idlePos.clone().lerp(shoulderPos, 0.36);
      const toLook = idleLook.clone().lerp(new Vector3(idleLook.x - side * 0.35, Math.max(1.5, idleLook.y), idleLook.z), 0.45);
      const fromPos = this.eye();
      const fromLook = this.curLook.clone();

      void this.launch({
        kind: 'turn',
        duration: 0.65,
        awaitAt: 0.05,
        holdBreathing: true,
        fromPos,
        fromLook,
        fromFov: this.cam.camera.fov,
        midPos: fromPos.clone().lerp(toPos, 0.55),
        midLook: fromLook.clone().lerp(toLook, 0.55),
        midFov: this.cfg.idle.fov - 0.8,
        toPos,
        toLook,
        toFov: this.cfg.idle.fov - 1.4,
        rollPeak: side * 0.008,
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
      const isCast = ctx.action.kind === 'cast' || vfxKind === 'fire' || vfxKind === 'ice' || vfxKind === 'thunder' || vfxKind === 'water' || vfxKind === 'holy' || vfxKind === 'dark' || vfxKind === 'heal' || vfxKind === 'buff';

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

      if (actorPos) {
        this.cfg.vfx?.setActiveAnchor(actorPos);

        // Authentic FFX/FFX-2 Spiran Fayth glyphs & Aeon Sending pillar underfoot + World-Reactive Lighting!
        if (this.cfg.glyphs && !ctx.skipping) {
          if (isSummon) {
            this.cfg.glyphs.spawnSummonPillar(actorPos, 1.35);
            this.cfg.vfx?.spawnGroundShockwave(actorPos, 0xffe296, 5.8, 0.92);
            this.cfg.onWorldReaction?.({ color: 0xffe296, pos: [actorPos[0], actorPos[1] + 2.6, actorPos[2]], intensity: 14.5, eclipse: 0.64 });
            this.cfg.onImpact?.(0.88);
          } else if (isCast) {
            const school = classifyFaythSchool(ctx.action.abilityId, ctx.action.kind, this.cfg.game ?? 'ffx');
            this.cfg.glyphs.spawnCastGlyph(actorPos, school, 1.05, 1.15);
            const elemColor = VFX_ELEMENT_LIGHT[vfxKind] ?? 0x92ecff;
            this.cfg.onWorldReaction?.({ color: elemColor, pos: [actorPos[0], actorPos[1] + 1.8, actorPos[2]], intensity: 9.2, eclipse: 0.22 });
          }
        }
      }

      // World-space 3D projectile travel (Fire, Ice, Water, Dark, Holy, Wakka Blitzball) + impact burst
      if (this.cfg.vfx && !ctx.skipping) {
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
          const delayMs = flies ? Math.round(travelMs * 0.85) : ctx.action.kind === 'cast' ? 260 : 165;
          this.schedule(() => {
            if (ctx.targets.length > 1) {
              for (const t of ctx.targets) {
                const tp = this.cfg.where(t.id);
                if (tp) {
                  this.cfg.vfx?.spawn(vfxKind, tp, isBig ? 1.25 : 1.0);
                  this.cfg.vfx?.spawnGroundShockwave(tp, VFX_ELEMENT_LIGHT[vfxKind] ?? 0x8beeff, isBig ? 4.4 : 3.2, 0.64);
                }
              }
            } else {
              this.cfg.vfx?.spawn(vfxKind, at, isBig ? 1.35 : 1.05);
              this.cfg.vfx?.spawnGroundShockwave(at, VFX_ELEMENT_LIGHT[vfxKind] ?? 0x8beeff, isBig ? 4.8 : 3.4, 0.66);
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

      // Dramatic ascending Sending-Pillar crane shot for Aeon Summons!
      if (isSummon) {
        const a = new Vector3(...actorPos);
        const toPos = new Vector3(a.x + this.cfg.partySign * 2.8, a.y + 3.4, a.z + 5.2);
        const toLook = new Vector3(a.x, a.y + 2.2, a.z);
        return this.launch({
          kind: 'action',
          duration: 1.45,
          awaitAt: 0.55,
          fromPos: this.eye(),
          fromLook: this.curLook.clone(),
          fromFov: this.cam.camera.fov,
          midPos: this.eye().lerp(toPos, 0.55).add(new Vector3(0, 0.45, 0)),
          midLook: this.curLook.clone().lerp(toLook, 0.6),
          midFov: this.cfg.idle.fov - 3.5,
          toPos,
          toLook,
          toFov: this.cfg.idle.fov - 5.5,
          rollPeak: -0.028,
          rate: this.rateOf(ctx),
        }).then(() => true);
      }

      // Expedition 33 dynamic action shot: smooth push-in framing attacker & target
      const a = new Vector3(...actorPos);
      const b = targetPos ? new Vector3(...targetPos) : new Vector3(...this.cfg.idle.look);
      const mid = a.clone().lerp(b, 0.48);
      const side = this.cfg.partySign;
      const toPos = new Vector3(
        lerp(this.cfg.idle.pos[0], a.x + side * 3.5, 0.56),
        isCast ? 2.45 : 2.1,
        lerp(this.cfg.idle.pos[2], Math.max(a.z, b.z) + 5.4, 0.62),
      );
      const toLook = new Vector3(mid.x, Math.max(1.25, mid.y + 1.35), mid.z);

      return this.launch({
        kind: 'action',
        duration: 0.98,
        awaitAt: 0.34,
        fromPos: this.eye(),
        fromLook: this.curLook.clone(),
        fromFov: this.cam.camera.fov,
        midPos: this.eye().lerp(toPos, 0.55).add(new Vector3(0, 0.22, 0)),
        midLook: this.curLook.clone().lerp(toLook, 0.6),
        midFov: this.cfg.idle.fov - 2,
        toPos,
        toLook,
        toFov: isCast ? this.cfg.idle.fov - 4.5 : this.cfg.idle.fov - 3.2,
        rollPeak: ctx.actor.side === 'party' ? -0.032 : 0.032,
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
      this.impactRoll = (ctx.target.side === 'enemy' ? 1 : -1) * (isFinisher ? 0.032 : 0.022) * strength;
      this.cam.shake(isFinisher ? 0.18 : ctx.heavy || ctx.lethal ? 0.14 : 0.055, isFinisher ? 280 : ctx.heavy ? 240 : 130);
      this.cfg.onImpact?.(strength);
      const tPos = this.cfg.where(ctx.target.id);
      if (isFinisher) {
        this.cfg.onSlowMo?.(650);
        audio.pulseSlowMo?.(650);
        if (tPos) {
          this.cfg.vfx?.spawn('overdrive', tPos, 1.65);
          this.cfg.vfx?.spawnGroundShockwave(tPos, 0xffe494, 7.2, 1.15);
          this.cfg.onWorldReaction?.({ color: 0xffe494, pos: [tPos[0], tPos[1] + 2.0, tPos[2]], intensity: 16.0, eclipse: 0.72 });
        }
      } else if (tPos && (ctx.heavy || ctx.lethal || ctx.hitIndex === 0)) {
        const col = ctx.heavy || ctx.lethal ? 0xffdc7a : 0x88ecff;
        this.cfg.vfx?.spawnGroundShockwave(tPos, col, ctx.heavy || ctx.lethal ? 4.2 : 2.8, 0.56);
        this.cfg.onWorldReaction?.({ color: col, pos: [tPos[0], tPos[1] + 1.5, tPos[2]], intensity: ctx.heavy || ctx.lethal ? 10.5 : 6.2, eclipse: ctx.heavy || ctx.lethal ? 0.24 : 0 });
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
        }
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !enemyPos) return false;

      const ePos = new Vector3(...enemyPos);
      const look = new Vector3(ePos.x, ePos.y + 2.15, ePos.z);
      const toPos = new Vector3(ePos.x + this.cfg.partySign * 4.2, ePos.y + 1.9, ePos.z + 6.4);
      return this.launch({
        kind: 'telegraph',
        duration: 1.25,
        awaitAt: 0.45,
        fromPos: this.eye(),
        fromLook: this.curLook.clone(),
        fromFov: this.cam.camera.fov,
        midPos: this.eye().lerp(toPos, 0.5),
        midLook: this.curLook.clone().lerp(look, 0.65),
        midFov: this.cfg.idle.fov - 3,
        toPos,
        toLook: look,
        toFov: ctx.stage === 2 ? this.cfg.idle.fov - 7.5 : this.cfg.idle.fov - 5.0,
        rollPeak: ctx.stage === 2 ? 0.036 : 0.018,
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
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !enemyPos) return false;

      const center = new Vector3(enemyPos[0], enemyPos[1] + 2.0, enemyPos[2]);
      return this.launch({
        kind: 'formChange',
        duration: 1.65,
        awaitAt: 0.6,
        fromPos: this.eye(),
        fromLook: this.curLook.clone(),
        fromFov: this.cam.camera.fov,
        midPos: this.eye(),
        midLook: center.clone(),
        midFov: 31,
        toPos: center.clone().add(new Vector3(-3.8, 1.6, 5.8)),
        toLook: center.clone(),
        toFov: 29,
        rollPeak: 0.03,
        orbitCenter: center,
        orbitRadius: 6.4,
        orbitHeight: enemyPos[1] + 2.5,
        rate: this.rateOf(ctx),
      }).then(() => true);
    },

    overdriveStart: (ctx: ActionShot): ShotAnswer => {
      const actorPos = this.cfg.where(ctx.actor.id);
      if (!ctx.skipping) {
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
          this.cfg.glyphs?.spawnCastGlyph(actorPos, 'overdrive', 1.5, 1.55);
          this.cfg.vfx?.spawn('overdrive', actorPos, 1.45);
          this.cfg.vfx?.spawnGroundShockwave(actorPos, 0xffdf78, 5.8, 0.9);
          this.cfg.onWorldReaction?.({ color: 0xffdf78, pos: [actorPos[0], actorPos[1] + 2.2, actorPos[2]], intensity: 14.0, eclipse: 0.58 });
          this.cfg.onImpact?.(0.95);
        }
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam || !actorPos) return false;
      const center = new Vector3(actorPos[0], actorPos[1] + 1.35, actorPos[2]);
      return this.launch({
        kind: 'overdrive',
        duration: 1.75,
        awaitAt: 0.8,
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
      this.holdingBreath = false;
      this.cfg.vfx?.setTargetAnchor(null);
      if (!this.cam) return false;
      this.cam.moveTo('idle', 480, 'cubicOut');
      return false;
    },

    victory: (ctx: ShotCtx): ShotAnswer => {
      this.cfg.onVictoryStart?.();
      this.cfg.vfx?.setActiveAnchor(null);
      this.cfg.vfx?.setTargetAnchor(null);
      this.holdingBreath = false;
      const victoryOrigin: V3 = [this.cfg.partySign * 2.2, 0, 0.5];
      if (!ctx.skipping) {
        this.cfg.vfx?.spawnVictorySending(victoryOrigin, 1.18);
        this.cfg.onWorldReaction?.({ color: 0xffe494, pos: [victoryOrigin[0], 2.4, victoryOrigin[2]], intensity: 11.5, eclipse: 0 });
        this.callouts?.trigger(
          { kind: 'victory', game: this.cfg.game ?? 'ffx' },
          { reducedMotion: ctx.reducedMotion === true },
        );
      }
      if (ctx.skipping || ctx.reducedMotion === true || !this.cam) return false;
      const focus = new Vector3(victoryOrigin[0], 1.35, victoryOrigin[2]);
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
    for (const id of this.pendingTimers) clearTimeout(id);
    this.pendingTimers.clear();
    this.callouts?.dispose();
    this.cam = null;
  }
}
