// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AvailableCommand, BattleEvent, BattleState, FFX2Combatant, FFXCombatant } from '../../../src/battle/common/types.ts';
import { setDemoChapter, setTreatedScope } from '../../../src/engine/motion/DemoGate.ts';
import { setHeadlineBoss } from '../../../src/engine/HeadlineBoss.ts';
import { HudF1, type HudF1Host } from '../../../src/ui/hudf1/HudF1.ts';
import { setHudF1Mode } from '../../../src/ui/hudf1/HudF1Switch.ts';
import { FFXBattleHud } from '../../../src/ui/ffx/FFXBattleHud.ts';
import {
  FfxTargetPlate,
  buildFfxTargetMeta,
  extractTacticalStatuses,
  resolveAffinityChip,
} from '../../../src/ui/ffx/targetPlateFfx.ts';
import { makeFakeBattleState, makeFakeTurnPreview } from '../../../src/ui/ffx/testFixtures.ts';
import { enemyGaugesHtml } from '../../../src/ui/ffx2/BossGauges.ts';
import { TargetPlates, targetPlateText } from '../../../src/ui/ffx2/TargetPlates.ts';

function mountF1(game: 'ffx' | 'ffx2' = 'ffx'): { f1: HudF1; root: HTMLElement; stage: HTMLElement } {
  const root = document.createElement('div');
  const stage = document.createElement('div');
  root.append(stage);
  document.body.append(root);
  const f1 = new HudF1(game);
  const host: HudF1Host = {
    game,
    root,
    stage,
    cmdStack: () => null,
    cmdBlock: () => null,
    helpText: () => '',
    heroRow: () => null,
  };
  f1.mount(host);
  return { f1, root, stage };
}

function makeBossState(
  bossPatch: Record<string, unknown>,
  flags: Record<string, unknown> = {},
  extraCombatants: Record<string, unknown> = {},
): BattleState {
  const boss = {
    id: 'yunalesca',
    name: 'Yunalesca',
    side: 'enemy',
    hp: 24000,
    mp: 500,
    stats: { maxHp: 24000, maxMp: 500 },
    statuses: {},
    affinities: {},
    immunities: {},
    immunityFlags: [],
    alive: true,
    removed: false,
    slot: 0,
    flags: { isBoss: true },
    ...bossPatch,
  };
  return {
    game: 'ffx',
    combatants: { [boss.id as string]: boss, ...extraCombatants },
    activeIds: [],
    reserveIds: [],
    enemyIds: [boss.id as string, ...Object.keys(extraCombatants)],
    aeonId: null,
    turn: 1,
    ticks: 0,
    log: [],
    nextSeq: 1,
    triggers: [],
    firedTriggerIds: [],
    result: null,
    seed: 1,
    flags,
  } as unknown as BattleState;
}

beforeEach(() => {
  document.body.innerHTML = '';
  setHudF1Mode(null);
  setTreatedScope(null);
  setDemoChapter(undefined);
  setHeadlineBoss(undefined);
});

afterEach(() => {
  setHudF1Mode(null);
  setTreatedScope(null);
  setDemoChapter(undefined);
  setHeadlineBoss(undefined);
  document.body.innerHTML = '';
});

describe('R98 Pillar 3: Boss Bar Phase Pips & Tactical State Pill', () => {
  beforeEach(() => {
    setHudF1Mode('f1');
    setTreatedScope('all');
    setDemoChapter('seymour-flux');
  });
  it('renders Roman phase pips I / II / III for multi-form bosses (Yunalesca 3 forms, BFA 2 forms) inside .f1-ribbon__head', () => {
    const { f1, stage } = mountF1('ffx');
    const forms3 = [
      { name: 'Yunalesca', spriteKey: 'y1', hp: 24000 },
      { name: 'Yunalesca', spriteKey: 'y2', hp: 48000 },
      { name: 'Yunalesca', spriteKey: 'y3', hp: 60000 },
    ];

    f1.sync(makeBossState({ id: 'yunalesca', name: 'Yunalesca', enemy: { aiScriptId: 'yunalesca', formIndex: 1, forms: forms3 } }));
    const head = stage.querySelector<HTMLElement>('.f1-ribbon__head')!;
    expect(head).not.toBeNull();
    expect(head.querySelector('.f1-ribbon__name')?.textContent).toBe('Yunalesca');
    const pips = [...head.querySelectorAll<HTMLElement>('.f1-ribbon__pip')];
    expect(pips.map((p) => p.textContent)).toEqual(['I', 'II', 'III']);
    expect(pips[0]!.classList.contains('f1-ribbon__pip--done')).toBe(true);
    expect(pips[1]!.classList.contains('f1-ribbon__pip--active')).toBe(true);
    expect(pips[2]!.classList.contains('f1-ribbon__pip--next')).toBe(true);

    // Advance to Form III even with full HP ratio (100% -> 100%)
    f1.sync(makeBossState({ id: 'yunalesca', name: 'Yunalesca', hp: 60000, stats: { maxHp: 60000, maxMp: 500 }, enemy: { aiScriptId: 'yunalesca', formIndex: 2, forms: forms3 } }));
    const pips3 = [...head.querySelectorAll<HTMLElement>('.f1-ribbon__pip')];
    expect(pips3[0]!.classList.contains('f1-ribbon__pip--done')).toBe(true);
    expect(pips3[1]!.classList.contains('f1-ribbon__pip--done')).toBe(true);
    expect(pips3[2]!.classList.contains('f1-ribbon__pip--active')).toBe(true);

    // BFA 2 forms
    const forms2 = [
      { name: "Braska's Final Aeon", spriteKey: 'bfa1', hp: 60000 },
      { name: "Braska's Final Aeon", spriteKey: 'bfa2', hp: 120000 },
    ];
    f1.sync(makeBossState({ id: 'bfa', name: "Braska's Final Aeon", enemy: { aiScriptId: 'bfa', formIndex: 0, forms: forms2 } }));
    const bfaPips = [...head.querySelectorAll<HTMLElement>('.f1-ribbon__pip')];
    expect(bfaPips.map((p) => p.textContent)).toEqual(['I', 'II']);
    expect(bfaPips[0]!.classList.contains('f1-ribbon__pip--active')).toBe(true);
    expect(bfaPips[1]!.classList.contains('f1-ribbon__pip--next')).toBe(true);

    // Single-form boss hides phase pips
    f1.sync(makeBossState({ id: 'wendigo', name: 'Wendigo', enemy: { aiScriptId: 'wendigo', formIndex: 0, forms: [{ name: 'Wendigo', spriteKey: 'w', hp: 18000 }] } }));
    expect(head.querySelector<HTMLElement>('.f1-ribbon__pips')!.hidden).toBe(true);
    f1.unmount();
  });

  it('renders tactical state pills for COUNTER STANCE, MEGA FLARE countdown, and Mortiorchis CHARGING / ANNIHILATE', () => {
    const { f1, stage } = mountF1('ffx');
    const stateEl = (): HTMLElement => stage.querySelector<HTMLElement>('.f1-ribbon__state')!;

    // Wendigo counter stance
    f1.sync(makeBossState({ id: 'wendigo', name: 'Wendigo' }, { 'wendigo.arms': true }));
    expect(stateEl().hidden).toBe(false);
    expect(stateEl().textContent).toBe('COUNTER STANCE');
    expect(stateEl().classList.contains('f1-ribbon__state--warn')).toBe(true);

    f1.sync(makeBossState({ id: 'wendigo', name: 'Wendigo' }, { 'wendigo.arms': false }));
    expect(stateEl().hidden).toBe(true);

    // Bahamut Mega Flare countdown (3 -> warn, 1 -> crisis, 0 -> hidden)
    f1.sync(makeBossState({ id: 'bahamut', name: 'Bahamut' }, { bahamutCountdown: 3 }));
    expect(stateEl().hidden).toBe(false);
    expect(stateEl().textContent).toBe('MEGA FLARE · 3');
    expect(stateEl().classList.contains('f1-ribbon__state--warn')).toBe(true);

    f1.sync(makeBossState({ id: 'bahamut', name: 'Bahamut' }, { bahamutCountdown: 1 }));
    expect(stateEl().textContent).toBe('MEGA FLARE · 1');
    expect(stateEl().classList.contains('f1-ribbon__state--crisis')).toBe(true);

    f1.sync(makeBossState({ id: 'bahamut', name: 'Bahamut' }, { bahamutCountdown: 0 }));
    expect(stateEl().hidden).toBe(true);

    // Mortiorchis charge events
    const mort = { id: 'mortiorchis', name: 'Mortiorchis', side: 'enemy', hp: 4000, stats: { maxHp: 4000, maxMp: 0 }, alive: true, removed: false, flags: {} };
    f1.sync(makeBossState({ id: 'seymour-flux', name: 'Seymour Flux' }, {}, { mortiorchis: mort }));
    f1.onEvent({ seq: 1, type: 'charge', enemyId: 'mortiorchis', name: 'Auto-Attack Mode', turnsLeft: 1, stage: 1 } as BattleEvent);
    expect(stateEl().hidden).toBe(false);
    expect(stateEl().textContent).toBe('CHARGING');

    f1.onEvent({ seq: 2, type: 'charge', enemyId: 'mortiorchis', name: 'Ready To Annihilate', turnsLeft: 0, stage: 2 } as BattleEvent);
    expect(stateEl().textContent).toBe('ANNIHILATE');
    expect(stateEl().classList.contains('f1-ribbon__state--crisis')).toBe(true);

    f1.onEvent({ seq: 3, type: 'action-start', actorId: 'mortiorchis', command: { kind: 'ability', id: 'total-annihilation', targets: [] }, targets: [] } as BattleEvent);
    expect(stateEl().hidden).toBe(true);
    f1.unmount();
  });

  it('mirrors form pips and MEGA FLARE countdown badge on FFX-2 BossGauges', () => {
    const state = makeBossState(
      {
        id: 'bahamut',
        name: 'Bahamut',
        hp: 8400,
        stats: { maxHp: 8400, maxMp: 9999 },
        enemy: {
          aiScriptId: 'ffx2-bahamut',
          formIndex: 1,
          forms: [
            { name: 'Bahamut', spriteKey: 'b1', hp: 8400 },
            { name: 'Bahamut', spriteKey: 'b2', hp: 8400 },
          ],
        },
      },
      { bahamutCountdown: 2 },
    );
    const html = enemyGaugesHtml(state, { elapsedMs: 0, bars: [] }, { revealed: new Set(['bahamut']), charging: new Map() });
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    const pips = [...wrap.querySelectorAll('.ffx2boss__pip')];
    expect(pips.map((p) => p.textContent)).toEqual(['I', 'II']);
    expect(pips[0]!.classList.contains('ffx2boss__pip--done')).toBe(true);
    expect(pips[1]!.classList.contains('ffx2boss__pip--active')).toBe(true);
    const badge = wrap.querySelector('[data-role="boss-countdown"]');
    expect(badge?.textContent).toBe('MEGA FLARE · 2');
    expect(badge?.classList.contains('ffx2boss__countdown--crisis')).toBe(true);
  });

  it('preserves exact .f1-ribbon outer box dimensions in hudf1.css', () => {
    const css = readFileSync(resolve('src/ui/hudf1/hudf1.css'), 'utf8');
    expect(css).toMatch(/\.f1-ribbon\s*\{\s*left:\s*28px;\s*top:\s*12\.5px;\s*width:\s*160px;\s*height:\s*25px;\s*\}/);
  });
});

describe('R98 Pillar 3: Sensor-Gated Target Nameplate Tactical Readout (FFX & FFX-2)', () => {
  it('FfxTargetPlate remains backwards-compatible with 1 arg and renders HP, max 3 status pills, and elemental affinity chips with meta', () => {
    const plate = new FfxTargetPlate(true);
    plate.show(['Wendigo']);
    expect(plate.el.hidden).toBe(false);
    expect(plate.el.querySelector('.ffx-tplate__name')?.textContent).toBe('Wendigo');
    expect(plate.el.querySelector<HTMLElement>('[data-role="ffx-target-meta"]')!.hidden).toBe(true);

    plate.show(['Wendigo'], {
      hpText: '12,400 / 18,000',
      affinity: { kind: 'weak', element: 'fire', label: 'WEAK: FIRE' },
      statuses: [
        { id: 'zombie', label: 'ZOMBIE', tone: 'debuff' },
        { id: 'protect', label: 'PROTECT', tone: 'buff' },
        { id: 'shell', label: 'SHELL', tone: 'buff' },
        { id: 'haste', label: 'HASTE', tone: 'buff' },
      ],
    });
    expect(plate.el.querySelector('[data-role="ffx-target-hp"]')?.textContent).toBe('12,400 / 18,000');
    expect(plate.el.querySelector('[data-role="ffx-target-affinity"]')?.textContent).toBe('WEAK: FIRE');
    const chips = [...plate.el.querySelectorAll('.ffx-tplate__st')];
    expect(chips).toHaveLength(3);
    expect(chips.map((c) => c.textContent)).toEqual(['ZOMBIE', 'PROTECT', 'SHELL']);
    expect(chips[0]!.classList.contains('ffx-tplate__st--debuff')).toBe(true);
    expect(chips[1]!.classList.contains('ffx-tplate__st--buff')).toBe(true);
  });

  it('strictly gates FFX enemy HP and elemental affinity on SensorPanel.isScanned(id) in live FFXBattleHud', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const hud = new FFXBattleHud();
    hud.mount(root);
    hud.setProjector(() => ({ x: 400, y: 200 }));

    const state = makeFakeBattleState();
    const flux = state.combatants['seymour-flux'] as FFXCombatant;
    flux.hp = 12400;
    flux.stats.maxHp = 18000;
    flux.affinities = { fire: 'weak', ice: 'resist', water: 'immune', holy: 'absorb' };
    flux.statuses = {
      zombie: { id: 'zombie', turnsRemaining: 254, ticksRemaining: null, charges: null, stacks: 0, permanent: false },
      protect: { id: 'protect', turnsRemaining: 254, ticksRemaining: null, charges: null, stacks: 0, permanent: false },
      poison: { id: 'poison', turnsRemaining: 254, ticksRemaining: null, charges: null, stacks: 0, permanent: false },
      haste: { id: 'haste', turnsRemaining: 254, ticksRemaining: null, charges: null, stacks: 0, permanent: false },
    };
    hud.sync(state, makeFakeTurnPreview());

    const firaCmd: AvailableCommand = {
      command: { kind: 'ability', id: 'fira', targets: [] },
      label: 'Fira',
      category: 'blackmagic',
      mpCost: 8,
      enabled: true,
      validTargets: ['seymour-flux', 'mortiorchis'],
      targeting: 'single-enemy',
    };

    // Unscanned: HP and WEAK: FIRE MUST stay hidden, while status chips still display (max 3)
    expect(hud.enemyPlate.isScanned('seymour-flux')).toBe(false);
    const p1 = hud.chooseCommand('tidus', [firaCmd], () => makeFakeTurnPreview());
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); // open Black Magic list
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); // select Fira -> target cursor on seymour-flux
    const plate = root.querySelector<HTMLElement>('[data-role="ffx-target-plate"]')!;
    expect(plate.hidden).toBe(false);
    expect(plate.querySelector('[data-role="ffx-target-hp"]')).toBeNull();
    expect(plate.querySelector('[data-role="ffx-target-affinity"]')).toBeNull();
    expect([...plate.querySelectorAll('.ffx-tplate__st')].map((el) => el.textContent)).toEqual(['ZOMBIE', 'POISON', 'HASTE']);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); // confirm
    await p1;

    // After Sensor reveals seymour-flux: HP + WEAK: FIRE now appear on the target plate
    hud.onEvent({ seq: 10, type: 'sensor', targetId: 'seymour-flux', text: 'Weak to fire', full: true } as BattleEvent);
    expect(hud.enemyPlate.isScanned('seymour-flux')).toBe(true);
    const p2 = hud.chooseCommand('tidus', [firaCmd], () => makeFakeTurnPreview());
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); // open Black Magic list
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })); // select Fira -> target cursor
    expect(plate.querySelector('[data-role="ffx-target-hp"]')?.textContent).toBe('12,400 / 18,000');
    expect(plate.querySelector('[data-role="ffx-target-affinity"]')?.textContent).toBe('WEAK: FIRE');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    await p2;

    hud.unmount();
  });

  it('resolves all four affinity pills (WEAK, RESIST, IMMUNE, ABSORB) and enforces max 3 statuses', () => {
    expect(resolveAffinityChip({ fire: 'weak' }, ['fire'])).toEqual({ kind: 'weak', element: 'fire', label: 'WEAK: FIRE' });
    expect(resolveAffinityChip({ ice: 'resist' }, ['ice'])).toEqual({ kind: 'resist', element: 'ice', label: 'RESIST' });
    expect(resolveAffinityChip({ water: 'immune' }, ['water'])).toEqual({ kind: 'immune', element: 'water', label: 'IMMUNE' });
    expect(resolveAffinityChip({ holy: 'absorb' }, ['holy'])).toEqual({ kind: 'absorb', element: 'holy', label: 'ABSORB' });
    expect(extractTacticalStatuses({ zombie: {}, petrify: {}, slow: {}, protect: {}, shell: {} }, 3).map((s) => s.label)).toEqual([
      'ZOMBIE',
      'PETRIFY',
      'SLOW',
    ]);
    const enemy = {
      id: 'wendigo',
      name: 'Wendigo',
      side: 'enemy',
      hp: 12400,
      mp: 0,
      stats: { maxHp: 18000, maxMp: 0 },
      statuses: { protect: { duration: 254 } },
      affinities: { fire: 'weak' },
      flags: {},
    } as unknown as FFXCombatant;
    const firaCmd = { command: { kind: 'ability', id: 'fira', targets: [] } } as unknown as AvailableCommand;
    expect(buildFfxTargetMeta(enemy, false, firaCmd)).toEqual({
      hpText: null,
      statuses: [{ id: 'protect', label: 'PROTECT', tone: 'buff' }],
      affinity: null,
    });
    expect(buildFfxTargetMeta(enemy, true, firaCmd)).toEqual({
      hpText: '12,400 / 18,000',
      statuses: [{ id: 'protect', label: 'PROTECT', tone: 'buff' }],
      affinity: { kind: 'weak', element: 'fire', label: 'WEAK: FIRE' },
    });
  });

  it('mirrors compact status and affinity pills on FFX-2 TargetPlates without adding extra fields when empty', () => {
    const boss = {
      id: 'bahamut',
      name: 'Bahamut',
      side: 'enemy',
      hp: 8400,
      mp: 9999,
      stats: { maxHp: 8400, maxMp: 9999 },
      statuses: { poison: { duration: 254 }, protect: { duration: 254 } },
      affinities: { fire: 'weak' },
      flags: { isBoss: true },
    } as unknown as FFX2Combatant;
    const state = { combatants: { bahamut: boss } } as unknown as BattleState;
    const text = targetPlateText(
      { ids: ['bahamut'], mode: 'single', kind: 'enemy', activeId: 'bahamut' },
      1,
      state,
      null,
      ['fire'],
    );
    expect(text.target.affinity?.label).toBe('WEAK: FIRE');
    expect(text.target.statuses?.map((s) => s.label)).toEqual(['POISON', 'PROTECT']);

    const plates = new TargetPlates();
    const stage = document.createElement('div');
    plates.mount(stage);
    plates.show(text);
    expect(plates.target.querySelector('[data-role="ffx2-target-affinity"]')?.textContent).toBe('WEAK: FIRE');
    expect([...plates.target.querySelectorAll('.ffx2-tplate__st')].map((e) => e.textContent)).toEqual(['POISON', 'PROTECT']);
    plates.unmount();
  });
});

describe('R98 Pillar 3: Luminous Frosted-Silver .dnum--immune & Dark-Stage Callout Polish', () => {
  it('upgrades .dnum--immune from flat dark #6c7b90 to frosted-silver gradient (#dce8f6 -> #94abc4) with obsidian outline', () => {
    const css = readFileSync(resolve('src/ui/common/damage-numbers.css'), 'utf8');
    const block = /\.dnum--immune\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? '';
    expect(block).not.toContain('#6c7b90');
    expect(block).toContain('#dce8f6');
    expect(block).toContain('#94abc4');
    expect(block).toContain('background-clip: text');
    expect(block).toContain('drop-shadow');

    // Also verifies critical, miss, and absorbed carry luminous gradients & drop-shadow outlines
    for (const variant of ['critical', 'miss', 'absorbed'] as const) {
      const vBlock = new RegExp(`\\.dnum--${variant}\\s*\\{([\\s\\S]*?)\\}`).exec(css)?.[1] ?? '';
      expect(vBlock, variant).toContain('linear-gradient');
      expect(vBlock, variant).toContain('drop-shadow');
    }
  });

  it('adds dark-stage luminous numeral overrides, status callout badges, and tactical chip rules in spira-battle-juice.css', () => {
    const css = readFileSync(resolve('src/ui/spira/spira-battle-juice.css'), 'utf8');
    expect(css).toContain('.screen--spira3d .dnum--immune');
    expect(css).toContain('.screen--spira3d .dnum--miss');
    expect(css).toContain('.screen--spira3d .dnum--absorbed');
    expect(css).toContain('.screen--spira3d .dnum--critical');
    expect(css).toContain('.spira-callout--status');
    expect(css).toContain('.ffx-tplate__meta');
    expect(css).toContain('.ffx2-tplate__chips');
    expect(css).toContain('.ffx2boss__countdown');
    // No bare `.screen` selector
    expect(css).not.toMatch(/(^|[\s,])\.screen(?![-\w])/m);
  });
});
