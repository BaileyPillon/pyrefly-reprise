// @vitest-environment jsdom
/**
 * Release 97 Pillar 1 — Title Chronicle Obsidian-Gold Glass, `BRIEFING · AURON` 2026 Framing
 * & In-Battle Pause/Settings Continuity.
 *
 * Verifies:
 *  1. In-battle Pause displays chronological Flagship 3D chapter numerals `I`–`VI` (never stale
 *     archive numerals `EXP` / `VIII`) in 3D mode, and preserves classic numerals when `?classic2d=1`.
 *  2. `Briefing` mounts `.coach-brief--spira3d` in 3D mode (and omits it when `?classic2d=1`).
 *  3. `TitleInfo` tags Chronicle release chips (`ffx` / `ffx2` / `both`) without altering copy.
 *  4. `spira-pause-briefing.css` provides obsidian-gold Chronicle/Briefing selectors, lifted Pause
 *     contrast over bright 3D stages, and authentic FFX-2 plum-rose Pause accents (`#ff9ad8` /
 *     `rgba(24, 11, 36, 0.90)`), without opening `.screen` stacking contexts.
 *  5. `PRESENTATION_ROWS` (`TITLE SCREEN`) accurately documents `T` cycling live 3D Title vistas
 *     as well as 2D art in Classic mode.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PerspectiveCamera } from 'three';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { App } from '../../../src/app/App.ts';
import { Input } from '../../../src/app/Input.ts';
import { SAVE_KEY, SaveStore } from '../../../src/app/SaveData.ts';
import { registerBattleContent } from '../../../src/app/screens/BattleScreenContent.ts';
import { PauseScreen } from '../../../src/app/screens/PauseScreen.ts';
import { PRESENTATION_ROWS } from '../../../src/app/screens/pause/presentationPage.ts';
import { TitleInfo } from '../../../src/app/screens/frontend/titleInfo.ts';
import { getChapter } from '../../../src/data/encounters.ts';
import { WENDIGO_CHAPTER_ID } from '../../../src/data/ffx/wendigo-ids.ts';
import { Briefing } from '../../../src/ui/coach/Briefing.ts';
import { resetCoach, setOnboardingLive } from '../../../src/ui/coach/coachState.ts';

const REPO_ROOT = resolve(__dirname, '..', '..', '..');
const SPIRA_PAUSE_CSS = readFileSync(resolve(REPO_ROOT, 'src', 'ui', 'spira', 'spira-pause-briefing.css'), 'utf8');

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  };
}

function setSearch(search: string): void {
  window.history.replaceState({}, '', search ? `/${search}` : '/');
}

function mountPause(chapterId: string): { root: HTMLElement; dispose(): void } {
  const chapter = getChapter(chapterId)!;
  const save = new SaveStore(SAVE_KEY, memoryStorage());
  const input = new Input({ keyboardTarget: window });
  input.attach();
  const root = document.createElement('div');
  document.body.appendChild(root);
  const screen = new PauseScreen({ chapter, chainLength: 1, onResume: () => {} });
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  screen.app = { save, input, screens: [screen], renderer: { camera } } as unknown as App;
  screen.root = root;
  void screen.enter();
  return {
    root,
    dispose: () => {
      screen.exit();
      input.detach();
      root.remove();
    },
  };
}

beforeAll(async () => {
  await registerBattleContent();
});

afterEach(() => {
  setSearch('');
  resetCoach();
  document.body.innerHTML = '';
});

describe('R97 Pillar 1 — In-battle Pause chronological Flagship 3D numerals (I–VI)', () => {
  const EXPECTED: ReadonlyArray<readonly [string, string, string]> = [
    [WENDIGO_CHAPTER_ID, 'Chapter I', 'Chapter EXP'],
    ['evrae-airship', 'Chapter II', 'Chapter VIII'],
    ['seymour-flux', 'Chapter III', 'Chapter II'],
    ['yunalesca', 'Chapter IV', 'Chapter IV'],
    ['braskas-final-aeon', 'Chapter V', 'Chapter III'],
    ['ffx2-bahamut', 'Chapter VI', 'Chapter IV'],
  ];

  it.each(EXPECTED)('%s prints %s in 3D mode (never stale EXP/VIII)', (chapterId, expected3d) => {
    setSearch('?mode=3d');
    const h = mountPause(chapterId);
    try {
      const eyebrow = h.root.querySelector('.pause__eyebrow')?.textContent ?? '';
      expect(eyebrow).toContain(`${expected3d} ·`);
      expect(eyebrow).not.toContain('Chapter EXP');
      expect(eyebrow).not.toContain('Chapter VIII');
      const stage = h.root.querySelector('.pause');
      expect(stage?.classList.contains('pause--spira3d')).toBe(true);
      if (chapterId === 'ffx2-bahamut') {
        expect(stage?.classList.contains('ig--ffx2')).toBe(true);
      }
    } finally {
      h.dispose();
    }
  });

  it('restores classic archive numerals when classic 2D mode is explicitly forced', () => {
    setSearch('?mode=2d');
    const h = mountPause('evrae-airship');
    try {
      const eyebrow = h.root.querySelector('.pause__eyebrow')?.textContent ?? '';
      expect(eyebrow).toContain('Chapter VIII ·');
      expect(h.root.querySelector('.pause')?.classList.contains('pause--spira3d')).toBe(false);
    } finally {
      h.dispose();
    }
  });
});

describe('R97 Pillar 1 — Briefing 2026 class & Chronicle tag attributes', () => {
  it('Briefing applies .coach-brief--spira3d in 3D mode and omits it in Classic 2D mode', () => {
    setOnboardingLive(true);
    new SaveStore(SAVE_KEY, memoryStorage());
    const root = document.body.appendChild(document.createElement('div'));

    setSearch('?mode=3d');
    const b3d = new Briefing({ root, reduceMotion: true });
    expect(b3d.el.classList.contains('coach-brief')).toBe(true);
    expect(b3d.el.classList.contains('coach-brief--spira3d')).toBe(true);

    setSearch('?mode=2d');
    const b2d = new Briefing({ root, reduceMotion: true });
    expect(b2d.el.classList.contains('coach-brief')).toBe(true);
    expect(b2d.el.classList.contains('coach-brief--spira3d')).toBe(false);
  });

  it('TitleInfo stamps data-tag on Chronicle release chips for FFX cyan, FFX-2 plum-rose & Both gold styling', () => {
    const root = document.body.appendChild(document.createElement('div'));
    root.className = 'fe fe-title fe-title--spira3d ig';
    const input = new Input({ pointerRoot: root, keyboardTarget: window });
    input.attach();
    const info = new TitleInfo(root, { input } as unknown as App);
    try {
      info.open('changelog');
      const chips = [...root.querySelectorAll<HTMLElement>('.fe-info__chip')];
      expect(chips.length).toBeGreaterThan(0);
      for (const chip of chips) {
        const expected = (chip.textContent ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        expect(chip.dataset['tag']).toBe(expected);
      }
      const tags = new Set(chips.map((c) => c.dataset['tag']));
      expect(tags.has('both') || tags.has('ffx') || tags.has('ffx2')).toBe(true);
    } finally {
      info.dispose();
      input.detach();
    }
  });
});

describe('R97 Pillar 1 — spira-pause-briefing.css selectors & Presentation T-key copy', () => {
  it('defines obsidian-gold Chronicle glass, FFX-2 plum-rose Pause, and 2026 Briefing framing without bare .screen selectors', () => {
    const clean = SPIRA_PAUSE_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    // Chronicle obsidian-gold glass
    expect(clean).toContain('.fe-title--spira3d .fe-info__panel');
    expect(clean).toContain('rgba(9, 13, 24, 0.92)');
    expect(clean).toContain('#f0cc76');
    expect(clean).toContain('#f3efe6');
    expect(clean).toContain(".fe-title--spira3d .fe-info__chip[data-tag='ffx2']");

    // In-battle Pause 2026 contrast + FFX-2 plum-rose theme
    expect(clean).toContain('.pause.pause--spira3d .pause__col > h3');
    expect(clean).toContain('.pause.pause--spira3d.ig--ffx2');
    expect(clean).toContain('#ff9ad8');
    expect(clean).toContain('rgba(24, 11, 36, 0.90)');

    // Briefing 2026 obsidian-gold crystal framing & footer contrast
    expect(clean).toContain('.coach-brief.coach-brief--spira3d .coach-brief__text');
    expect(clean).toContain('.coach-brief.coach-brief--spira3d .coach-brief__foot');
    expect(clean).toContain('rgba(244, 241, 232, 0.88)');

    // Never target `.screen` directly (preserves ui-pause-stack.test.ts)
    expect(clean).not.toMatch(/\.screen(?![\w-])/);
  });

  it('TITLE SCREEN presentation help mentions live 3D vistas as well as Classic 2D art', () => {
    const row = PRESENTATION_ROWS.find((r) => r.id === 'titleArt')!;
    expect(row.help).toContain('THE ECHO is Yuna kneeling in still water');
    expect(row.help).toContain('3D vistas');
    expect(row.help).toContain('Zanarkand Campfire');
    expect(row.help).toContain('Kilika Bay');
    expect(row.help).toContain('Classic 2D');
  });
});
