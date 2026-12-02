// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import type { App } from '../../../src/app/App.ts';
import { SaveStore } from '../../../src/app/SaveData.ts';
import { ResultsScreen } from '../../../src/app/screens/ResultsScreen.ts';
import { FLAGSHIP_3D_IDS, FLAGSHIP_3D_NUMERALS } from '../../../src/app/screens/frontend/chapterGrid.ts';
import type { BattleResult } from '../../../src/battle/common/types.ts';
import { getChapter, type ChapterId } from '../../../src/data/encounters.ts';
import { YRP_SHIPPED_DRESS_FOLDERS } from '../../../src/data/yrp-ids.ts';
import {
  DEFAULT_GULLWING_DRESSPHERES,
  Victory3dBackdrop,
  extractVictoryPartySnapshot,
  noteVictoryPartySnapshot,
  resolveChapterGullwingDresspheres,
  resolveVictoryGullwingDressFolder,
  resolveVictoryGullwingGlbPath,
  selectVictoryGullwingClip,
  selectVictoryGullwingClipNames,
  takeVictoryPartySnapshot,
  type VictoryGullwingId,
} from '../../../src/engine/spira3d/Victory3dBackdrop.ts';
import { resultsCaptionHtml } from '../../../src/ui/common/resultsPage.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHIPPED_SET = new Set<string>(YRP_SHIPPED_DRESS_FOLDERS);

function sampleResult(outcome: BattleResult['outcome'] = 'victory'): BattleResult {
  return {
    outcome,
    turns: 12,
    elapsedTicks: 420,
    elapsedMs: 64_000,
    ap: 45,
    exp: 1200,
    gil: 2400,
    drops: [],
    overkilled: [],
    sphereLevelsGained: {},
  };
}

afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
  for (const id of FLAGSHIP_3D_IDS) noteVictoryPartySnapshot(id, null);
});

describe('R97 Pillar 2: dynamic FFX-2 Victory Dresspheres & final party carry-over', () => {
  it('defaults Chapter VI (ffx2-bahamut) to its starting Dresspheres (White Mage, Dark Knight, Warrior)', () => {
    const ch = getChapter('ffx2-bahamut')!;
    const resolved = resolveChapterGullwingDresspheres(ch);
    expect(resolved).toEqual({
      yuna: 'yuna-white-mage',
      rikku: 'rikku-dark-knight',
      paine: 'paine-warrior',
    });
    for (const folder of Object.values(resolved)) {
      expect(SHIPPED_SET.has(folder), `${folder} must be shipped`).toBe(true);
    }
    expect(DEFAULT_GULLWING_DRESSPHERES).toEqual({
      yuna: 'white-mage',
      rikku: 'dark-knight',
      paine: 'warrior',
    });
  });

  it('honors mid-battle Spherechange overrides when shipped and safely falls back when unshipped', () => {
    const ch = getChapter('ffx2-bahamut')!;
    const swapped = resolveChapterGullwingDresspheres(ch, {
      yuna: 'black-mage',
      rikku: 'warrior',
      paine: 'gunner',
    });
    expect(swapped).toEqual({
      yuna: 'yuna-black-mage',
      rikku: 'rikku-warrior',
      paine: 'paine-gunner',
    });
    expect(resolveVictoryGullwingGlbPath('yuna', 'black-mage')).toBe('models-exp/yrp/dress/yuna-black-mage/anims.glb');

    const fallback = resolveChapterGullwingDresspheres(ch, {
      yuna: 'songstress',
      rikku: 'alchemist',
      paine: 'samurai',
    });
    expect(fallback).toEqual({
      yuna: 'yuna-white-mage',
      rikku: 'rikku-dark-knight',
      paine: 'paine-warrior',
    });
    expect(resolveVictoryGullwingDressFolder('rikku', 'rikku-thief')).toBe('rikku-thief');
  });

  it('extracts and round-trips final active party IDs & Dresspheres from battle state', () => {
    const snap = extractVictoryPartySnapshot({
      activeIds: ['wakka', 'lulu', 'rikku'],
      combatants: {
        yuna: { id: 'yuna', side: 'party', dresspheres: { current: 'black-mage' } },
        rikku: { id: 'rikku', side: 'party', dresspheres: { current: 'thief' } },
        bahamut: { id: 'bahamut', side: 'enemy' },
      },
    });
    expect(snap).toEqual({
      finalActiveIds: ['wakka', 'lulu', 'rikku'],
      finalDresspheres: { yuna: 'black-mage', rikku: 'thief' },
    });

    noteVictoryPartySnapshot('seymour-flux', snap);
    expect(takeVictoryPartySnapshot('seymour-flux')).toEqual(snap);
    expect(takeVictoryPartySnapshot('seymour-flux')).toBeNull();
  });

  it('Victory3dBackdrop carries over finalActiveIds (FFX Switch) and finalDresspheres (FFX-2 Spherechange)', () => {
    const ffxBackdrop = new Victory3dBackdrop({
      chapterId: 'seymour-flux',
      game: 'ffx',
      memberIds: ['tidus', 'yuna', 'kimahri'],
      finalActiveIds: ['auron', 'wakka', 'lulu'],
    });
    expect(ffxBackdrop.heroIds).toEqual(['auron', 'wakka', 'lulu']);
    ffxBackdrop.dispose();

    const ffx2Backdrop = new Victory3dBackdrop({
      chapterId: 'ffx2-bahamut',
      game: 'ffx2',
      memberIds: ['yuna', 'rikku', 'paine'],
      finalDresspheres: { yuna: 'warrior', rikku: 'black-mage', paine: 'thief' },
      silent: true,
    });
    expect(ffx2Backdrop.gullwingDressFolders).toEqual({
      yuna: 'yuna-warrior',
      rikku: 'rikku-black-mage',
      paine: 'paine-thief',
    });
    ffx2Backdrop.dispose();
  });
});

describe('R97 Pillar 2: silent-ending stance selection (no celebratory WIN_01 loops)', () => {
  const girls: readonly VictoryGullwingId[] = ['yuna', 'rikku', 'paine'];

  it('never includes WIN_00 or WIN_01 when silent === true', () => {
    for (const id of girls) {
      const candidates = selectVictoryGullwingClipNames(id, true);
      expect(candidates.length).toBeGreaterThan(0);
      expect(candidates.some((c) => /^WIN_/i.test(c))).toBe(false);
      expect(selectVictoryGullwingClip(id, true, ['WIN_00', 'WIN_01', 'APPEAR_00', 'IDLE2'])).toBe('APPEAR_00');
      expect(selectVictoryGullwingClip(id, true, ['WIN_01', 'IDLE2'])).toBe('IDLE2');
      expect(selectVictoryGullwingClip(id, true, ['WIN_00', 'WIN_01'])).toBeNull();
    }
  });

  it('uses celebratory WIN_01 when silent === false', () => {
    for (const id of girls) {
      expect(selectVictoryGullwingClip(id, false, ['APPEAR_00', 'IDLE2', 'WIN_00', 'WIN_01'])).toBe('WIN_01');
    }
  });
});

describe('R97 Pillar 2: chronological CHAPTER I–VI Results caption continuity', () => {
  it('supports optional chapterPrefix on resultsCaptionHtml while preserving legacy callers', () => {
    expect(resultsCaptionHtml('Bevelle Underground', true, false, 'CHAPTER VI')).toBe(
      '<span class="rres__cap-loc">CHAPTER VI · BEVELLE UNDERGROUND</span><span class="rres__cap-end"> &middot; CLEARED</span>',
    );
    expect(resultsCaptionHtml('Bevelle Underground', true)).toBe(
      '<span class="rres__cap-loc">BEVELLE UNDERGROUND</span><span class="rres__cap-end"> &middot; CLEARED</span>',
    );
  });

  it('stamps chronological CHAPTER I through CHAPTER VI on all 6 Flagship 3D Results screens', () => {
    window.history.replaceState({}, '', '/?mode=3d');
    for (const id of FLAGSHIP_3D_IDS) {
      const save = new SaveStore(`r97-cap-${id}`, null);
      save.recordAttempt(id as ChapterId);
      const screen = new ResultsScreen({ chapterId: id as ChapterId, result: sampleResult('victory') });
      const root = document.createElement('div');
      document.body.appendChild(root);
      screen.app = { save, fade: () => Promise.resolve() } as unknown as App;
      screen.root = root;
      screen.enter();

      const expected = `CHAPTER ${FLAGSHIP_3D_NUMERALS[id]}`;
      const cap = root.querySelector('.rres__caption')?.textContent ?? '';
      expect(cap, `${id} caption`).toContain(expected);
      expect(cap, `${id} caption ending`).toContain('CLEARED');
      screen.exit();
      root.remove();
    }
  });
});

describe('R97 Pillar 2: FFX-2 plum-rose Results glass, luminous level-up badge & budgets', () => {
  const frontendCss = readFileSync(join(ROOT, 'src/ui/spira/spira-frontend.css'), 'utf8');
  const juiceCss = readFileSync(join(ROOT, 'src/ui/spira/spira-battle-juice.css'), 'utf8');
  const backdropSrc = readFileSync(join(ROOT, 'src/engine/spira3d/Victory3dBackdrop.ts'), 'utf8');
  const resultsScreenLines = readFileSync(join(ROOT, 'src/app/screens/ResultsScreen.ts'), 'utf8').split(/\r?\n/).length;
  const flowLines = readFileSync(join(ROOT, 'src/app/screens/BattleScreenFlow.ts'), 'utf8').split(/\r?\n/).length;

  it('provides complete .rres.ig.ig--ffx2 plum-rose glass styling and luminous .rres__level-up badges', () => {
    for (const selector of [
      '.rres.ig .rres__level-up',
      '.rres.ig.ig--ffx2 .rres__chip',
      '.rres.ig.ig--ffx2 .rres__heading',
      '.rres.ig.ig--ffx2 .rres__rule',
      '.rres.ig.ig--ffx2 .rres__k',
      '.rres.ig.ig--ffx2 .rres__tag',
      '.rres.ig.ig--ffx2 .rres__face',
      '.rres.ig.ig--ffx2 .rres__member-ap small',
      '.rres.ig.ig--ffx2 .rres__level-up',
      '.rres.ig.ig--ffx2 .rres__confirm',
    ]) {
      expect(frontendCss, selector).toContain(selector);
    }
    expect(frontendCss).toContain('#ff9ad8');
    expect(juiceCss).toContain('.rres.ig.ig--ffx2.rres--spira3d-live .rres__confirm');
    expect(juiceCss).toContain('.rres.ig.rres--spira3d-live .rres__caption');
  });

  it('respects Three.js r186 PCFShadowMap and screen line budgets (<= 400 lines)', () => {
    expect(backdropSrc).not.toContain('PCFSoftShadowMap');
    expect(resultsScreenLines).toBeLessThanOrEqual(400);
    expect(flowLines).toBeLessThanOrEqual(400);
  });
});
