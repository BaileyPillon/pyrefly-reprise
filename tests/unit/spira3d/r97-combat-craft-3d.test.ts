// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BattleState } from '../../../src/battle/common/types.ts';
import {
  AIRSHIP_MISSILES,
  AIRSHIP_ORDER,
  AIRSHIP_RANGE,
} from '../../../src/battle/ffx/ai/evrae-rules.ts';
import { normalizeAirshipRange, syncBattleSpiraUserData } from '../../../src/app/screens/battleSpiraSync.ts';
import {
  EVRAE_RANGE_POSES,
  computeEvraeSwoopPose,
  resolveEvraeRangeTarget,
} from '../../../src/engine/spira3d/Spira3dStage.ts';
import { Spira3dVfx } from '../../../src/engine/spira3d/Spira3dVfx.ts';
import { ART_KEY } from '../../../src/engine/BattlePresenterArt.ts';
import { PaintedActor } from '../../../src/engine/PaintedActor.ts';
import { artOf } from '../../../src/engine/yrp3d/skin.ts';
import { detectDressphereChange } from '../../../src/scenes/exp-yrp-3d-stage.ts';
import { FFXBattleHud } from '../../../src/ui/ffx/FFXBattleHud.ts';
import { makeFakeBattleState, makeFakeTurnPreview } from '../../../src/ui/ffx/testFixtures.ts';

const ROOT = join(__dirname, '../../..');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('R97 Pillar 3 — battleSpiraSync telemetry', () => {
  it('syncs statuses, boss crisis (excluding untargetable Cid), airship range/missiles, and 100% Overdrive heroes', () => {
    const userData: Record<string, unknown> = {};
    const state = {
      combatants: {
        tidus: {
          id: 'tidus',
          side: 'party',
          alive: true,
          removed: false,
          hp: 1500,
          stats: { maxHp: 2000 },
          overdrive: { gauge: 100 },
          statuses: { haste: { remaining: 3 } },
          flags: {},
        },
        wakka: {
          id: 'wakka',
          side: 'party',
          alive: true,
          removed: false,
          hp: 1800,
          stats: { maxHp: 1800 },
          overdrive: { gauge: 62 },
          statuses: {},
          flags: {},
        },
        rikku: {
          id: 'rikku',
          side: 'party',
          alive: false,
          removed: false,
          hp: 0,
          stats: { maxHp: 1200 },
          overdrive: { gauge: 100 },
          statuses: {},
          flags: {},
        },
        evrae: {
          id: 'evrae',
          side: 'enemy',
          alive: true,
          removed: false,
          hp: 12800,
          stats: { maxHp: 32000 },
          statuses: { darkness: true },
          flags: {},
        },
        cid: {
          id: 'cid',
          side: 'enemy',
          alive: true,
          removed: false,
          hp: 410,
          stats: { maxHp: 410 },
          statuses: {},
          flags: { untargetable: true, hideHpBar: true },
        },
      },
      flags: {
        [AIRSHIP_RANGE]: 'near',
        [AIRSHIP_ORDER]: 'far',
        [AIRSHIP_MISSILES]: 2,
      },
    } as unknown as BattleState;

    const summary = syncBattleSpiraUserData(userData, state);
    expect(summary.enemyHp).toBe(12800);
    expect(summary.enemyMaxHp).toBe(32000);
    expect(summary.crisis).toBeCloseTo(0.5, 4);
    expect(userData['spiraStatuses']).toEqual({
      tidus: ['haste'],
      evrae: ['darkness'],
    });
    expect(userData['spiraAirshipRange']).toBe('close');
    expect(userData['spiraAirshipOrder']).toBe('far');
    expect(userData['spiraAirshipMissiles']).toBe(2);
    expect(userData['spiraOverdriveReady']).toEqual(['tidus']);
  });

  it('clears airship keys on non-Evrae battles and normalizes range tokens cleanly', () => {
    expect(normalizeAirshipRange('near')).toBe('close');
    expect(normalizeAirshipRange('close')).toBe('close');
    expect(normalizeAirshipRange('far')).toBe('far');
    expect(normalizeAirshipRange(undefined)).toBeUndefined();

    const userData: Record<string, unknown> = {
      spiraAirshipRange: 'far',
      spiraAirshipOrder: 'close',
      spiraAirshipMissiles: 3,
    };
    const nonEvrae = makeFakeBattleState();
    syncBattleSpiraUserData(userData, nonEvrae);
    expect('spiraAirshipRange' in userData).toBe(false);
    expect('spiraAirshipOrder' in userData).toBe(false);
    expect('spiraAirshipMissiles' in userData).toBe(false);
  });
});

describe('R97 Pillar 3 — Evrae 3D range swoop geometry', () => {
  it('resolves exact CLOSE and FAR 3D target poses', () => {
    expect(resolveEvraeRangeTarget('close')).toEqual({
      range: 'close',
      pos: [4.15, 0.55, -2.55],
      scale: 1.0,
      bankZ: 0,
    });
    expect(resolveEvraeRangeTarget('near')).toEqual(resolveEvraeRangeTarget('close'));
    expect(resolveEvraeRangeTarget('far')).toEqual({
      range: 'far',
      pos: [10.4, 2.1, -6.4],
      scale: 0.88,
      bankZ: -0.14,
    });
  });

  it('computes a smooth aerial banking arc between CLOSE and FAR', () => {
    const close = computeEvraeSwoopPose(0, EVRAE_RANGE_POSES.close.pos[1]);
    const mid = computeEvraeSwoopPose(0.5, EVRAE_RANGE_POSES.close.pos[1]);
    const far = computeEvraeSwoopPose(1, EVRAE_RANGE_POSES.close.pos[1]);

    expect(close.worldPos).toEqual([4.15, 0.55, -2.55]);
    expect(close.actorPos[1]).toBeCloseTo(0, 5);
    expect(far.worldPos[0]).toBeCloseTo(10.4, 5);
    expect(far.worldPos[1]).toBeCloseTo(2.1, 5);
    expect(far.worldPos[2]).toBeCloseTo(-6.4, 5);
    expect(far.scale).toBeCloseTo(0.88, 5);

    // Mid-swoop lifts gracefully above the linear chord and banks into the glide
    const linearMidY = (0.55 + 2.1) / 2;
    expect(mid.worldPos[1]).toBeGreaterThan(linearMidY + 0.3);
    expect(mid.bankZ).toBeLessThan(far.bankZ);
  });
});

describe('R97 Pillar 3 — FFXBattleHud Airship range badge mount gate', () => {
  it('stays strictly absent on non-Evrae battles and mounts obsidian-gold CLOSE/FAR + volley pips on Evrae', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const hud = new FFXBattleHud();
    hud.mount(root);

    const baseState = makeFakeBattleState();
    const preview = makeFakeTurnPreview();

    // Non-Evrae battle: strictly absent from DOM
    hud.sync(baseState, preview);
    expect(root.querySelector('[data-role="airship-range"]')).toBeNull();

    // Evrae CLOSE with 3 volleys
    const evraeNear: BattleState = {
      ...baseState,
      flags: { [AIRSHIP_RANGE]: 'near', [AIRSHIP_MISSILES]: 3, [AIRSHIP_ORDER]: '' },
    };
    hud.sync(evraeNear, preview);
    const badge = root.querySelector<HTMLElement>('[data-role="airship-range"]');
    expect(badge).not.toBeNull();
    expect(badge!.dataset['range']).toBe('close');
    expect(badge!.textContent).toContain('AIRSHIP · CLOSE');
    expect(badge!.querySelectorAll('.ffx-airship-range__pip--live')).toHaveLength(3);
    expect(badge!.querySelectorAll('.ffx-airship-range__pip--spent')).toHaveLength(0);

    // Evrae FAR with 1 volley left and Moving In order queued
    const evraeFar: BattleState = {
      ...baseState,
      flags: { [AIRSHIP_RANGE]: 'far', [AIRSHIP_MISSILES]: 1, [AIRSHIP_ORDER]: 'near' },
    };
    hud.sync(evraeFar, preview);
    expect(badge!.dataset['range']).toBe('far');
    expect(badge!.textContent).toContain('AIRSHIP · FAR');
    expect(badge!.textContent).toContain('MOVING IN');
    expect(badge!.querySelectorAll('.ffx-airship-range__pip--live')).toHaveLength(1);
    expect(badge!.querySelectorAll('.ffx-airship-range__pip--spent')).toHaveLength(2);

    // Battle ended: badge cleanly removed
    hud.sync({ ...evraeFar, result: { outcome: 'victory', turns: 5, survivors: ['tidus'] } as unknown as BattleState['result'] }, preview);
    expect(root.querySelector('[data-role="airship-range"]')).toBeNull();

    hud.unmount();
  });
});

describe('R97 Pillar 3 — Overdrive-ready 3D floor aura', () => {
  it('mounts, coexists with status auras, animates, and disposes cleanly', () => {
    const vfx = new Spira3dVfx('ffx');
    vfx.syncStatusAura('tidus', [-2.5, 0, 1.0], 'haste');
    vfx.syncOverdriveAura('tidus', [-2.5, 0, 1.0]);

    expect(vfx.getStatusAuraKind('tidus')).toBe('haste');
    expect(vfx.hasOverdriveAura('tidus')).toBe(true);
    expect(vfx.activeOverdriveAuraCount).toBe(1);

    vfx.update(0.25);
    vfx.syncOverdriveAura('tidus', null);
    expect(vfx.hasOverdriveAura('tidus')).toBe(false);
    expect(vfx.activeOverdriveAuraCount).toBe(0);
    expect(vfx.getStatusAuraKind('tidus')).toBe('haste');

    vfx.syncOverdriveAura('yuna', [-1.5, 0, 0.2]);
    vfx.dispose();
    expect(vfx.activeOverdriveAuraCount).toBe(0);
    expect(vfx.activeStatusAuraCount).toBe(0);
  });
});

describe('R97 Pillar 3 — FFX-2 Dressphere ribbon vortex trigger via artOf(child)', () => {
  it('detects mid-battle Dressphere art changes stored on ART_KEY and ignores unchanged or boss actors', () => {
    const lastDress = new Map<string, string>();
    const makeActorStub = (name: string, artId: string): PaintedActor =>
      ({ name, userData: { [ART_KEY]: artId } }) as unknown as PaintedActor;

    const yuna = makeActorStub('yuna', 'yuna-white-mage');

    // Initial observation seeds the map without triggering a spurious swap ribbon
    expect(detectDressphereChange(yuna, lastDress, artOf)).toBeNull();
    expect(detectDressphereChange(yuna, lastDress, artOf)).toBeNull();

    // Mid-battle Spherechange rewrites ART_KEY -> fires!
    yuna.userData[ART_KEY] = 'yuna-gunner';
    expect(detectDressphereChange(yuna, lastDress, artOf)).toBe('yuna-gunner');
    // Subsequent frames on the same dressphere stay quiet
    expect(detectDressphereChange(yuna, lastDress, artOf)).toBeNull();

    const bahamut = makeActorStub('bahamut', 'bahamut');
    expect(detectDressphereChange(bahamut, lastDress, artOf)).toBeNull();
  });

  it('exp-yrp-3d-stage.ts no longer reads dead .artId and wires artOf from yrp3d/skin', () => {
    const src = readFileSync(join(ROOT, 'src/scenes/exp-yrp-3d-stage.ts'), 'utf8');
    expect(src).not.toContain('.artId');
    expect(src).toContain('artOf');
    expect(src).toContain('spawnSpherechangeRibbon');
  });
});

describe('R97 Pillar 3 — Live CSS selectors, zero PaintedArt cleanup warnings & line budget', () => {
  it('spira-hud.css targets live .screen--spira3d Overdrive, Airship glass, and Garment Grid glass', () => {
    const css = readFileSync(join(ROOT, 'src/ui/spira/spira-hud.css'), 'utf8');
    expect(css).toContain('.screen--spira3d .ig-stat .ffx-stat__od--ready');
    expect(css).toContain('.screen--spira3d .ffx-airship-order__slab');
    expect(css).toContain('.screen--spira3d .ffx-cmd--trigger');
    expect(css).toContain('.ffx-airship-range');
    expect(css).toContain('.screen--spira3d .ffx2sc__panel');
  });

  it('PaintedArt.ts silences auto-reconciled sidecar size & white studio matte console warnings', () => {
    const src = readFileSync(join(ROOT, 'src/engine/PaintedArt.ts'), 'utf8');
    expect(src).not.toContain('the sidecar says');
    expect(src).not.toContain('still had an opaque white studio background');
    // Automatic cleanup logic remains intact
    expect(src).toContain('cleanMatte(image, matte)');
  });

  it('BattleScreen.ts stays within the <= 400 line budget', () => {
    const lines = readFileSync(join(ROOT, 'src/app/screens/BattleScreen.ts'), 'utf8').split(/\r?\n/).length;
    expect(lines).toBeLessThanOrEqual(400);
  });
});
