import { afterEach, describe, expect, it } from 'vitest';
import { plateArtHtml, spira3dVistaUrl } from '../../../src/app/screens/frontend/chapterPlates.ts';
import {
  buildChapterTiles,
  buildFlagship3dTiles,
  FLAGSHIP_3D_IDS,
  FLAGSHIP_3D_NUMERALS,
  flagshipNumeralFor,
  type ClearedLookup,
} from '../../../src/app/screens/frontend/chapterGrid.ts';
import { boardProgress, progressStripHtml } from '../../../src/app/screens/frontend/chapterProgress.ts';
import { cardHtml, heroHtml } from '../../../src/app/screens/frontend/chapterCards.ts';
import {
  recordExperimentClear,
  setExperimentStorageForTests,
  type ExperimentStorage,
} from '../../../src/app/experiments/experimentRecords.ts';
import { has3dCutsceneStage } from '../../../src/engine/spira3d/Spira3dCutsceneStage.ts';

function memoryStorage(): ExperimentStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

function fakeSave(cleared: ReadonlySet<string> = new Set()): ClearedLookup {
  return { isCleared: (id) => cleared.has(id) };
}

afterEach(() => {
  setExperimentStorageForTests(undefined);
});

describe('Pure 3D Front Door & Unified 3D Vista Plates', () => {
  it('serves real in-engine 3D vista WebP plates with zero 2D character cutouts for all 6 flagship chapters', () => {
    expect(FLAGSHIP_3D_IDS).toHaveLength(6);
    for (const id of FLAGSHIP_3D_IDS) {
      const url = spira3dVistaUrl(id);
      expect(url).toContain(`vistas/${id}.webp`);
      expect(has3dCutsceneStage(id)).toBe(true);

      const hero = plateArtHtml({ id, sceneKey: 'gagazet', silhouetteKeys: ['seymour-flux-body'], title: 'Test' }, 'hero', true);
      expect(hero).toContain(`data-lazy-src="${url}"`);
      expect(hero).not.toContain('art/characters/');
      expect(hero).not.toContain('art/backdrops/');
    }
  });

  it('preserves legacy plate composition for non-flagship vault chapters', () => {
    expect(spira3dVistaUrl('yojimbo-cavern')).toBeNull();
    const html = plateArtHtml({ id: 'yojimbo-cavern', sceneKey: 'cavern', silhouetteKeys: ['yojimbo-cavern'], title: 'Yojimbo' }, 'hero');
    expect(html).toContain('art/backdrops/cavern.png');
    expect(html).toContain('art/characters/yojimbo-cavern/idle.png');
  });

  it('stamps clean chronological I-VI numerals across flagship cards, hero plates, and progress pips', () => {
    setExperimentStorageForTests(memoryStorage());
    const expected: ReadonlyArray<readonly [string, string]> = [
      ['wendigo', 'I'],
      ['evrae-airship', 'II'],
      ['seymour-flux', 'III'],
      ['yunalesca', 'IV'],
      ['braskas-final-aeon', 'V'],
      ['ffx2-bahamut', 'VI'],
    ];

    expect(Object.entries(FLAGSHIP_3D_NUMERALS)).toEqual(expected);
    for (const [id, numeral] of expected) {
      expect(flagshipNumeralFor(id)).toBe(numeral);
    }
    expect(flagshipNumeralFor('yojimbo-cavern')).toBeUndefined();

    const tiles = buildFlagship3dTiles(fakeSave());
    expect(tiles).toHaveLength(6);
    expect(tiles.every((t) => t.flagship === true)).toBe(true);
    expect(tiles.map((t) => [t.id, t.numeral])).toEqual(expected);

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i]!;
      const numeral = expected[i]![1];
      const card = cardHtml(tile, i, i === 0, null, true);
      expect(card).toContain(`<span class="fe-card__num">${numeral}</span>`);
      expect(card).not.toContain('>EXP<');
      const hero = heroHtml(tile, i, null, true);
      expect(hero).toContain(`<div class="fe-hero__num">Chapter ${numeral}</div>`);
      expect(hero).not.toContain('Chapter EXP');
    }
  });

  it('counts all 6 flagship encounters in boardProgress and lights pip I when Wendigo is cleared via experimentRecord', () => {
    setExperimentStorageForTests(memoryStorage());
    const freshTiles = buildFlagship3dTiles(fakeSave());
    const fresh = boardProgress(freshTiles, 0);
    expect(fresh.total).toBe(6);
    expect(fresh.beaten).toBe(0);
    expect(fresh.pips.map((p) => p.numeral)).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI']);
    expect(progressStripHtml(fresh)).toContain('of 6 beaten');

    // Clearing Wendigo writes only to the experiments store, lighting pip I and incrementing beaten to 1 of 6.
    recordExperimentClear('wendigo', 142_000);
    const afterWendigo = boardProgress(buildFlagship3dTiles(fakeSave()), 0);
    expect(afterWendigo.total).toBe(6);
    expect(afterWendigo.beaten).toBe(1);
    expect(afterWendigo.pips[0]).toMatchObject({ id: 'wendigo', numeral: 'I', lit: true });
    expect(progressStripHtml(afterWendigo)).toContain('<b>1</b><span class="cs-strip__of">of 6 beaten</span>');

    // Classic Vault keeps its 19-chapter total and original numerals intact.
    const vault = boardProgress(buildChapterTiles(fakeSave()), 0);
    expect(vault.total).toBe(19);
    expect(vault.beaten).toBe(0);
  });
});
