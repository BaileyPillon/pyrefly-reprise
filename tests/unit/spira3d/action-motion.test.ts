import { describe, expect, it, vi } from 'vitest';
import type { BattleEvent, CombatantId } from '../../../src/battle/common/types.ts';
import type { MotionCtx } from '../../../src/engine/BattlePresenterMotion.ts';
import type { BattleStage, Point3 } from '../../../src/engine/BattlePresenterPorts.ts';
import { isMeleeMove, SPIRA_STRIKE_LUNGE, Spira3dActionMotion } from '../../../src/engine/spira3d/Spira3dActionMotion.ts';

type StageActorPort = NonNullable<ReturnType<BattleStage['actor']>>;

function makeActor(id: string, x: number, z: number) {
  const pos: Point3 = { x, y: 0, z };
  const poses: string[] = [];
  const moves: Point3[] = [];
  const hops: number[] = [];
  const actor = {
    id,
    position: pos,
    pose: 'idle',
    setPose: (p: string) => {
      poses.push(p);
      actor.pose = p;
    },
    moveTo: vi.fn(async (to: Point3) => {
      moves.push({ ...to });
      pos.x = to.x;
      pos.y = to.y;
      pos.z = to.z;
    }),
    hop: vi.fn(async (h: number) => {
      hops.push(h);
    }),
  } as unknown as StageActorPort & { pose: string };
  return { actor, pos, poses, moves, hops };
}

function makeCtx(actors: Record<string, { actor: StageActorPort; side: 'party' | 'enemy' | 'aeon' }>, opts: Partial<MotionCtx> = {}): MotionCtx {
  const stage = {
    sideOf: (id: CombatantId) => actors[id]?.side,
    actor: (id: CombatantId) => actors[id]?.actor,
  } as unknown as BattleStage;
  return {
    stage,
    speed: opts.speed ?? 'normal',
    sleep: async () => {},
    ...(opts.still !== undefined ? { still: opts.still } : {}),
  };
}

describe('Spira3dActionMotion', () => {
  it('classifies physical attacks & melee skills vs spells correctly', () => {
    expect(isMeleeMove({ type: 'action-start', actorId: 'tidus', command: { kind: 'attack' } } as Extract<BattleEvent, { type: 'action-start' }>)).toBe(true);
    expect(isMeleeMove({ type: 'action-start', actorId: 'tidus', command: { kind: 'ability' }, abilityId: 'quick-hit' } as Extract<BattleEvent, { type: 'action-start' }>)).toBe(true);
    expect(isMeleeMove({ type: 'action-start', actorId: 'lulu', command: { kind: 'ability' }, abilityId: 'firaga' } as Extract<BattleEvent, { type: 'action-start' }>)).toBe(false);
    expect(isMeleeMove({ type: 'action-start', actorId: 'yuna', command: { kind: 'summon' } } as Extract<BattleEvent, { type: 'action-start' }>)).toBe(false);
  });

  it('sprints Tidus up to the boss on open(), trims lungeFor(), and backflips back to exact home on close()', async () => {
    const tidus = makeActor('tidus', -2.5, 1.5);
    const seymour = makeActor('seymour-flux', 2.6, -2.3);
    const ctx = makeCtx({
      tidus: { actor: tidus.actor, side: 'party' },
      'seymour-flux': { actor: seymour.actor, side: 'enemy' },
    });
    const motion = new Spira3dActionMotion(() => null, 'ffx');
    const ev = {
      type: 'action-start',
      actorId: 'tidus',
      command: { kind: 'attack' },
      targets: ['seymour-flux'],
    } as Extract<BattleEvent, { type: 'action-start' }>;

    await motion.open(ev, ctx);
    expect(tidus.moves).toHaveLength(1);
    expect(tidus.pos.x).toBeGreaterThan(0);
    expect(motion.lungeFor('tidus')).toBe(SPIRA_STRIKE_LUNGE);

    await motion.close('tidus', ctx);
    expect(tidus.pos.x).toBeCloseTo(-2.5, 5);
    expect(tidus.pos.z).toBeCloseTo(1.5, 5);
    expect(tidus.hops.some((h) => h >= 0.5)).toBe(true);
    expect(motion.lungeFor('tidus')).toBeUndefined();
  });

  it('keeps ranged casters & Wakka planted at their slots without running in', async () => {
    const wakka = makeActor('wakka', -1.5, 0.3);
    const evrae = makeActor('evrae', 3.1, -2.4);
    const ctx = makeCtx({
      wakka: { actor: wakka.actor, side: 'party' },
      evrae: { actor: evrae.actor, side: 'enemy' },
    });
    const motion = new Spira3dActionMotion(() => null, 'ffx');
    await motion.open(
      { type: 'action-start', actorId: 'wakka', command: { kind: 'attack' }, targets: ['evrae'] } as Extract<BattleEvent, { type: 'action-start' }>,
      ctx,
    );
    expect(wakka.moves).toHaveLength(0);
    expect(motion.longRange('wakka')).toBe(true);
    expect(motion.longRange('tidus')).toBe(false);
  });

  it('skips run-in motion cleanly under Reduce Motion (`still: true`) or `skip` speed', async () => {
    const auron = makeActor('auron', -3.0, -0.5);
    const boss = makeActor('yunalesca', 2.5, -2.3);
    const ctx = makeCtx(
      { auron: { actor: auron.actor, side: 'party' }, yunalesca: { actor: boss.actor, side: 'enemy' } },
      { still: true },
    );
    const motion = new Spira3dActionMotion(() => null, 'ffx');
    await motion.open(
      { type: 'action-start', actorId: 'auron', command: { kind: 'attack' }, targets: ['yunalesca'] } as Extract<BattleEvent, { type: 'action-start' }>,
      ctx,
    );
    expect(auron.moves).toHaveLength(0);
  });
});
