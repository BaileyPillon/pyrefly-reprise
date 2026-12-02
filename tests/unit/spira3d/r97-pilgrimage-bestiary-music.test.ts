// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { App } from '../../../src/app/App.ts';
import { audio } from '../../../src/audio/index.ts';
import {
  boonHtml,
  isFlagship3dStop,
  pilgrimStopLabel,
  routeHtml,
  runPanelHtml,
} from '../../../src/app/pilgrim/pilgrimMarkup.ts';
import { STOPS, type StopId } from '../../../src/app/pilgrim/route.ts';
import { chooseRoad, finishFight, newRun, pickBoon } from '../../../src/app/pilgrim/runState.ts';
import {
  flagshipChapterBadge,
  SpiraBestiaryScreen,
} from '../../../src/app/screens/SpiraBestiaryScreen.ts';
import { MUSIC_SPHERE_SECTIONS } from '../../../src/ui/spira/SpiraMusicSphere.ts';

const REPO = join(__dirname, '..', '..', '..');
const MANIFEST = JSON.parse(readFileSync(join(REPO, 'public/audio/manifest.json'), 'utf8')) as {
  music: Record<string, unknown>;
};

const FORBIDDEN = /\b(pyrefly|pyreflies|leblanc|limit|ff7)\b/i;

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('R97 Pillar 4 — Pilgrimage sequential STOP 1..4 badges & honest stage pills', () => {
  it('renders STOP 1, STOP 2A, STOP 2B, STOP 3A, STOP 3B, STOP 4 with honest 3D STAGE / CLASSIC 2D pills', () => {
    const host = document.createElement('div');
    host.innerHTML = routeHtml({ runs: 0, clears: 0, best: null, last: null });

    const expected: ReadonlyArray<{ id: StopId; label: string; is3d: boolean }> = [
      { id: 'macalania', label: 'STOP 1', is3d: false },
      { id: 'evrae', label: 'STOP 2A', is3d: true },
      { id: 'yojimbo', label: 'STOP 2B', is3d: false },
      { id: 'natus', label: 'STOP 3A', is3d: false },
      { id: 'mirror', label: 'STOP 3B', is3d: false },
      { id: 'braska', label: 'STOP 4', is3d: true },
    ];

    expect(STOPS.map((s) => s.id)).toEqual(expected.map((e) => e.id));

    for (const item of expected) {
      const stop = STOPS.find((s) => s.id === item.id)!;
      expect(pilgrimStopLabel(item.id)).toBe(item.label);
      expect(isFlagship3dStop(stop.chapter)).toBe(item.is3d);

      const node = host.querySelector<HTMLElement>(`.pgx-node[data-stop="${item.id}"]`);
      expect(node, `route node for ${item.id}`).not.toBeNull();

      const badge = node!.querySelector<HTMLElement>('.pgx-node__num');
      expect(badge?.textContent).toBe(item.label);

      const pill = node!.querySelector<HTMLElement>(item.is3d ? '.pgx-tag--3d' : '.pgx-tag--classic');
      expect(pill, `stage pill for ${item.id}`).not.toBeNull();
      expect(pill!.textContent).toBe(item.is3d ? '3D STAGE' : 'CLASSIC 2D');
    }

    expect(host.textContent).not.toMatch(FORBIDDEN);
  });

  it('uses STOP labels and honest stage pills on boon fork cards and the run panel', () => {
    const afterMacalania = pickBoon(finishFight(newRun(42, 0), 'victory', 10), 0);
    const host = document.createElement('div');
    host.innerHTML = boonHtml(afterMacalania, { zone: 'road', boonSel: 0, roadSel: 0, notice: '' });

    expect(host.querySelector('.pgx-recap .k')?.textContent).toBe('STOP 1 · cleared');

    const evraeFork = host.querySelector<HTMLElement>('.pgx-fork[data-stop="evrae"]')!;
    const yojimboFork = host.querySelector<HTMLElement>('.pgx-fork[data-stop="yojimbo"]')!;
    expect(evraeFork.querySelector('.pgx-tag--3d')?.textContent).toBe('3D STAGE');
    expect(evraeFork.querySelector('.pgx-fork__cap .l')?.textContent).toContain('STOP 2A ·');
    expect(yojimboFork.querySelector('.pgx-tag--classic')?.textContent).toBe('CLASSIC 2D');
    expect(yojimboFork.querySelector('.pgx-fork__cap .l')?.textContent).toContain('STOP 2B ·');

    const onEvrae = chooseRoad(afterMacalania, 'evrae');
    const panelHost = document.createElement('div');
    panelHost.innerHTML = runPanelHtml(onEvrae, []);
    expect(panelHost.textContent).toContain('STOP 2A fights with');
    expect(panelHost.textContent).not.toMatch(FORBIDDEN);
  });

  it('defines .pgx-node__num, .pgx-tag--3d, and .pgx-tag--classic in pilgrim.css without bare .screen.pgx selectors', () => {
    const css = readFileSync(join(REPO, 'src/app/pilgrim/pilgrim.css'), 'utf8');
    expect(css).toContain('.pgx-node__num');
    expect(css).toContain('.pgx-tag--3d');
    expect(css).toContain('.pgx-tag--classic');
    expect(css).not.toMatch(/\.screen\.pgx/);
  });
});

describe('R97 Pillar 4 — 3D Bestiary chronological CHAPTER I–VI continuity', () => {
  it('stamps CHAPTER I–VI badges on all 6 Flagship Boss rail cards and dossier headers', () => {
    vi.spyOn(audio, 'playSfx').mockImplementation(() => undefined as never);

    const screen = new SpiraBestiaryScreen({ initialSpecimenId: 'wendigo' });
    const root = document.body.appendChild(document.createElement('div'));
    screen.root = root;
    screen.app = { popOverlay: vi.fn() } as unknown as App;
    screen.enter();

    const bossChapters: ReadonlyArray<[string, string]> = [
      ['wendigo', 'CHAPTER I'],
      ['evrae', 'CHAPTER II'],
      ['seymour-flux', 'CHAPTER III'],
      ['yunalesca', 'CHAPTER IV'],
      ['braskas-final-aeon', 'CHAPTER V'],
      ['bahamut', 'CHAPTER VI'],
    ];

    expect(flagshipChapterBadge('ffx2-bahamut')).toBe('CHAPTER VI');
    expect(flagshipChapterBadge('tidus')).toBeNull();

    for (const [id, expectedBadge] of bossChapters) {
      const railCard = root.querySelector<HTMLElement>(`.spira-bestiary__item[data-specimen="${id}"]`);
      expect(railCard, `rail card for ${id}`).not.toBeNull();
      expect(railCard!.querySelector('.spira-bestiary__chapter-pill')?.textContent).toBe(expectedBadge);

      screen.trigger(`bestiary:select:${id}`);
      const dossierBadge = root.querySelector<HTMLElement>(
        '.spira-bestiary__dossier .spira-bestiary__chapter-pill--dossier',
      );
      expect(dossierBadge?.textContent, `dossier badge for ${id}`).toBe(expectedBadge);
      if (id === 'bahamut') {
        expect(dossierBadge?.classList.contains('spira-bestiary__chapter-pill--ffx2')).toBe(true);
      }
    }

    // Non-boss specimens (Guardians & Gullwings) do not get boss chapter pills
    const tidusCard = root.querySelector<HTMLElement>('.spira-bestiary__item[data-specimen="tidus"]');
    expect(tidusCard?.querySelector('.spira-bestiary__chapter-pill')).toBeNull();
    screen.trigger('bestiary:select:tidus');
    expect(root.querySelector('.spira-bestiary__dossier .spira-bestiary__chapter-pill--dossier')).toBeNull();

    expect(root.textContent).not.toMatch(FORBIDDEN);
    screen.exit();
  });
});

describe('R97 Pillar 4 — Music Sphere chronological Ch. I–VI subtitles', () => {
  it('orders Sacred Biomes chronologically Ch. I–VI and stamps Bosses with Ch. I–VI references using shipped cues', () => {
    const biomes = MUSIC_SPHERE_SECTIONS.find((s) => s.id === 'biomes')!;
    const bosses = MUSIC_SPHERE_SECTIONS.find((s) => s.id === 'bosses')!;

    expect(biomes.tracks.map((t) => t.subtitle)).toEqual([
      'Ch. I · Lake Macalania · Ice Cloister',
      'Ch. II · Airship Fahrenheit · Cloud Deck',
      'Ch. III · Mt. Gagazet · Mountain Gate',
      'Ch. IV · Zanarkand Dome · Shattered Road',
      "Ch. V · Dream's End · Inside Sin",
      'Ch. VI · Bevelle Underground · Ancient Vault',
    ]);

    const bossByCue = new Map(bosses.tracks.map((t) => [t.cueId, t.subtitle]));
    expect(bossByCue.get('boss-challenge')).toContain('Ch. I & IV');
    expect(bossByCue.get('boss-evrae')).toContain('Ch. II ·');
    expect(bossByCue.get('boss-seymour')).toContain('Ch. III ·');
    expect(bossByCue.get('boss-jecht')).toContain('Ch. V ·');
    expect(bossByCue.get('boss-bahamut')).toContain('Ch. VI ·');

    for (const track of [...biomes.tracks, ...bosses.tracks]) {
      expect(MANIFEST.music[track.cueId], `${track.cueId} must exist in manifest.json`).toBeDefined();
      expect(track.title).not.toMatch(FORBIDDEN);
      expect(track.subtitle).not.toMatch(FORBIDDEN);
    }
  });
});
