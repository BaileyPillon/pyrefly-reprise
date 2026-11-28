/**
 * True 3D Melee Sprint-In -> Strike -> Agile Backflip Retreat (`ActionMotionPort`).
 *
 * Powers physical weight and fluidity across all Flagship 3D FFX & FFX-2 battles:
 *  - Melee heroes (Tidus, Auron, Kimahri, Rikku; FFX-2 Warrior, Dark Knight, Thief,
 *    Samurai, Berserker) physically sprint across the 3D arena floor to a calibrated
 *    stand-off distance right in front of the target (`open`), execute a crisp follow-through
 *    strike lunge (`lungeFor`), and leap/backflip cleanly back to their exact slot (`close`).
 *  - Ranged & magic fighters (Yuna, Lulu, Wakka; FFX-2 Gunner, White/Black Mage, Alchemist,
 *    Gun Mage, Lady Luck, Trainer) hold stance while casting over Spiran Fayth glyphs or
 *    launching 3D projectiles (Wakka's spinning Blitzball, Fire/Blizzard/Thunder/Water).
 *  - Pure presentation only (no engine state or RNG mutations). Honors `Reduce Motion`,
 *    `ctx.still`, `fast`, and `skip` speeds cleanly.
 */

import type { BattleState, CombatantId, GameId } from '../../battle/common/types.ts';
import { STANDARD_DRESSPHERES } from '../../data/ffx2/dresspheres/index.ts';
import type { ActionMotionPort, ActionStartEvent, MotionCtx } from '../BattlePresenterMotion.ts';
import { motionMs } from '../BattlePresenterMotion.ts';
import type { Point3 } from '../BattlePresenterPorts.ts';
import { ownPlace } from '../motion/PlaceOwner.ts';

/** FFX heroes & aeons whose physical attacks sprint into close melee range. */
const FFX_MELEE_ACTORS: ReadonlySet<string> = new Set([
  'tidus',
  'auron',
  'kimahri',
  'rikku',
  'valefor',
  'ifrit',
  'ixion',
]);

/** Nimble fighters get a crisp acrobatic backflip retreat arc; heavy fighters get a grounded step-back leap. */
const AGILE_BACKFLIP_ACTORS: ReadonlySet<string> = new Set(['tidus', 'rikku', 'yuna', 'paine']);

/** Physical skills & Overdrives that still execute in melee range (everything else like Fire/Cure/Pray stays at slot). */
const MELEE_SKILL_PATTERNS = [
  'break',
  'quick-hit',
  'delay',
  'mug',
  'steal',
  'lancet',
  'jump',
  'spiral-cut',
  'slice',
  'blitz-ace',
  'dragon-fang',
  'shooting-star',
  'tornado',
  'sonic-wings',
  'meteor-strike',
  'aerospark',
  'swordplay',
  'darkness',
  'assault',
  'slash',
  'flurry',
  'sparkler',
  'fireworks',
] as const;

/** Spells & ranged moves that NEVER trigger a melee run-in even on melee characters. */
const NON_MELEE_PATTERNS = [
  'fire',
  'fira',
  'firaga',
  'blizz',
  'thund',
  'water',
  'cure',
  'cura',
  'curaga',
  'life',
  'haste',
  'slow',
  'protect',
  'shell',
  'reflect',
  'esuna',
  'dispel',
  'cheer',
  'focus',
  'reflex',
  'aim',
  'luck',
  'jinx',
  'pray',
  'provoke',
  'threaten',
  'defend',
  'guard',
  'sentinel',
  'use',
  'mix',
  'item',
  'potion',
  'summon',
  'flare',
  'ultima',
  'holy',
  'bio',
  'drain',
  'osmose',
  'demi',
  'death',
  'energy-ray',
  'energy-blast',
  'hellfire',
  'thor',
  'diamond',
  'oblivion',
  'gun',
  'trigger-happy',
] as const;

export const SPIRA_STRIKE_LUNGE = 0.42;

interface ActiveRun {
  readonly home: Point3;
  readonly spot: Point3;
  readonly figure: object;
  readonly agile: boolean;
}

const cubicInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const cubicOut = (t: number): number => 1 - Math.pow(1 - t, 3);

export function isMeleeMove(event: ActionStartEvent): boolean {
  const kind = event.command.kind;
  if (kind === 'attack') return true;
  if (kind === 'item' || kind === 'defend' || kind === 'summon' || kind === 'escape' || kind === 'switch' || kind === 'spherechange') {
    return false;
  }
  const id = (event.abilityId ?? '').toLowerCase();
  if (!id) return false;
  if (NON_MELEE_PATTERNS.some((p) => id.includes(p))) return false;
  return MELEE_SKILL_PATTERNS.some((p) => id.includes(p));
}

export class Spira3dActionMotion implements ActionMotionPort {
  private readonly runs = new Map<CombatantId, ActiveRun>();

  constructor(
    private readonly state: () => BattleState | null = () => null,
    private readonly game: GameId = 'ffx',
  ) {}

  private dressphereOf(id: CombatantId): string | undefined {
    const c = this.state()?.combatants[id] as { dresspheres?: { current?: string } } | undefined;
    return c?.dresspheres?.current;
  }

  /** Long-range check (FFX-2 dresspheres + FFX ranged heroes Wakka/Yuna/Lulu). */
  longRange(id: CombatantId): boolean {
    if (this.game === 'ffx2') {
      const cur = this.dressphereOf(id);
      return cur !== undefined && (STANDARD_DRESSPHERES as Record<string, { longRange?: boolean } | undefined>)[cur]?.longRange === true;
    }
    return !FFX_MELEE_ACTORS.has(id);
  }

  /** While a hero has already run up to the target, trim the house lunge to a crisp sword follow-through. */
  lungeFor(id: CombatantId): number | undefined {
    return this.runs.has(id) ? SPIRA_STRIKE_LUNGE : undefined;
  }

  reachFor(id: CombatantId): boolean {
    // Enemies keep normal reach; party fighters who already ran in use the tight follow-through lunge
    return this.state()?.combatants[id]?.side === 'enemy' || this.runs.has(id);
  }

  async open(event: ActionStartEvent, ctx: MotionCtx): Promise<void> {
    if (ctx.still === true || ctx.speed === 'skip') return;
    const id = event.actorId;
    if (this.runs.has(id)) return;
    if (!isMeleeMove(event)) return;

    const side = ctx.stage.sideOf(id);
    if (side !== 'party' && side !== 'aeon') return;
    if (this.longRange(id)) return;

    const actor = ctx.stage.actor(id);
    const targetId = (event.targets ?? []).find((t) => ctx.stage.sideOf(t) === 'enemy' && ctx.stage.actor(t));
    const target = targetId ? ctx.stage.actor(targetId) : undefined;
    if (!actor || !target) return;

    const home: Point3 = { x: actor.position.x, y: actor.position.y, z: actor.position.z };
    const dx = target.position.x - home.x;
    const dz = target.position.z - home.z;
    const dist = Math.hypot(dx, dz);

    // Skip if already adjacent or if boss is airborne far off the prow (Evrae at far range)
    if (dist < 1.65 || dist > 11.5) return;

    // Stand-off right in front of the target's footprint so blades connect without clipping inside the mesh
    const standOff = Math.min(2.35, Math.max(1.55, dist * 0.34));
    const travelRatio = Math.max(0.25, (dist - standOff) / dist);
    const spot: Point3 = {
      x: home.x + dx * travelRatio,
      y: home.y,
      z: home.z + dz * travelRatio,
    };

    const agile = AGILE_BACKFLIP_ACTORS.has(id);
    const baseMs = Math.min(430, Math.max(250, 175 + dist * 34));
    const runMs = motionMs(baseMs, ctx.speed);

    ownPlace(actor, true);
    this.runs.set(id, { home, spot, figure: actor, agile });

    // Dash forward with a low energetic sprint hop
    actor.setPose('attack');
    await Promise.all([
      actor.moveTo(spot, runMs, cubicInOut),
      runMs > 30 ? actor.hop(agile ? 0.24 : 0.12, runMs) : Promise.resolve(),
    ]);
  }

  async close(actorId: CombatantId, ctx: MotionCtx): Promise<void> {
    const run = this.runs.get(actorId);
    if (!run) return;
    this.runs.delete(actorId);

    try {
      const actor = ctx.stage.actor(actorId);
      if (!actor) return;
      const down = (actor as { pose?: string }).pose === 'ko';
      const instant = ctx.still === true || down || ctx.speed === 'skip';
      const away = Math.hypot(actor.position.x - run.home.x, actor.position.z - run.home.z);
      const backMs = instant ? 1 : motionMs(Math.min(380, Math.max(220, 150 + away * 28)), ctx.speed);

      actor.setPose('idle');
      await Promise.all([
        actor.moveTo(run.home, backMs, cubicOut),
        !instant && backMs > 30 ? actor.hop(run.agile ? 0.64 : 0.24, backMs) : Promise.resolve(),
      ]);
    } finally {
      ownPlace(run.figure, false);
    }
  }
}
