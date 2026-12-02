// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { App } from '../../../src/app/App.ts';
import { SaveStore } from '../../../src/app/SaveData.ts';
import { CutsceneScreen } from '../../../src/app/screens/CutsceneScreen.ts';
import { ResultsScreen } from '../../../src/app/screens/ResultsScreen.ts';
import { FLAGSHIP_3D_IDS, FLAGSHIP_3D_NUMERALS } from '../../../src/app/screens/frontend/chapterGrid.ts';
import { audio } from '../../../src/audio/index.ts';
import {
  HEROIC_STING_DURATION_SEC,
  SpiraAmbience,
  biomeForChapterId,
  type HeroicStingKind,
  type SpiraBiomeId,
} from '../../../src/audio/SpiraAmbience.ts';
import type { BattleResult } from '../../../src/battle/common/types.ts';
import { getChapterMeta } from '../../../src/data/chapter-meta.ts';
import type { ChapterId } from '../../../src/data/encounters.ts';
import { eyebrowHtml } from '../../../src/ui/common/chapterPanel.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function createMockAudioParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime(v: number) {
      this.value = v;
    },
    linearRampToValueAtTime(v: number) {
      this.value = v;
    },
    exponentialRampToValueAtTime(v: number) {
      if (v <= 0) throw new RangeError('exponentialRamp target must be positive');
      this.value = v;
    },
    setValueCurveAtTime(curve: Float32Array) {
      this.value = curve[curve.length - 1] ?? this.value;
    },
    cancelScheduledValues() {},
  };
}

function createMockAudioContext() {
  const oscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createMockAudioParam>;
    detune: ReturnType<typeof createMockAudioParam>;
    started: boolean;
    stopped: boolean;
    stopAt: number;
    disconnected: boolean;
    onended: (() => void) | null;
  }> = [];

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 5,
    sampleRate: 44100,
    destination: { connect() {}, disconnect() {} },
    addEventListener() {},
    removeEventListener() {},
    createGain() {
      return {
        gain: createMockAudioParam(1),
        connect() {},
        disconnect() {},
      };
    },
    createBiquadFilter() {
      return {
        type: 'lowpass' as BiquadFilterType,
        frequency: createMockAudioParam(350),
        Q: createMockAudioParam(1),
        connect() {},
        disconnect() {},
      };
    },
    createStereoPanner() {
      return {
        pan: createMockAudioParam(0),
        connect() {},
        disconnect() {},
      };
    },
    createBuffer(channels: number, length: number, sampleRate: number) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData(ch: number) {
          return data[ch]!;
        },
      };
    },
    createBufferSource() {
      return {
        buffer: null as unknown,
        loop: false,
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    },
    createOscillator() {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: createMockAudioParam(440),
        detune: createMockAudioParam(0),
        started: false,
        stopped: false,
        stopAt: 0,
        disconnected: false,
        onended: null as (() => void) | null,
        connect() {},
        disconnect() {
          node.disconnected = true;
        },
        start() {
          node.started = true;
        },
        stop(when = 0) {
          node.stopped = true;
          node.stopAt = when;
        },
      };
      oscillators.push(node);
      return node;
    },
  };

  return { ctx: ctx as unknown as AudioContext, oscillators };
}

function sampleResult(outcome: BattleResult['outcome'] = 'victory'): BattleResult {
  return {
    outcome,
    turns: 9,
    elapsedTicks: 310,
    elapsedMs: 48_000,
    ap: 40,
    exp: 900,
    gil: 1800,
    drops: [],
    overkilled: [],
    sphereLevelsGained: {},
  };
}

afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
  audio.setSpiraAmbience('silent', 0.02);
  vi.restoreAllMocks();
});

describe('R98 Pillar 4: biomeForChapterId & phase-shift orchestral sting', () => {
  it('maps all 6 Flagship 3D chapters (plus exp-yrp-3d) to exact authentic Spira biomes', () => {
    const expected: ReadonlyArray<readonly [string, SpiraBiomeId]> = [
      ['wendigo', 'macalania'],
      ['evrae-airship', 'fahrenheit'],
      ['seymour-flux', 'gagazet'],
      ['yunalesca', 'zanarkand'],
      ['braskas-final-aeon', 'dreams-end'],
      ['ffx2-bahamut', 'bevelle'],
      ['exp-yrp-3d', 'bevelle'],
    ];
    for (const [id, biome] of expected) {
      expect(biomeForChapterId(id), id).toBe(biome);
    }
    expect(biomeForChapterId(undefined)).toBe('silent');
    expect(biomeForChapterId(null)).toBe('silent');
    expect(biomeForChapterId('')).toBe('silent');
    expect(biomeForChapterId('unknown-encounter-id')).toBe('silent');
  });

  it('supports HeroicStingKind "phase-shift" safely headlessly and with warm orchestral voices when attached', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const headless = new SpiraAmbience();
    const kind: HeroicStingKind = 'phase-shift';
    expect(() => headless.pulseHeroicSting(kind)).not.toThrow();
    expect(warn).not.toHaveBeenCalled();

    const mock = createMockAudioContext();
    const amb = new SpiraAmbience();
    expect(amb.attach(mock.ctx)).toBe(true);

    for (const biome of ['macalania', 'fahrenheit', 'gagazet', 'zanarkand', 'dreams-end', 'bevelle'] as const) {
      amb.setBiome(biome, 0.1);
      const before = mock.oscillators.length;
      amb.pulseHeroicSting('phase-shift');
      const spawned = mock.oscillators.slice(before);
      expect(spawned.length, biome).toBe(8);
      expect(spawned.some((o) => o.type === 'triangle')).toBe(true);
      expect(spawned.some((o) => o.type === 'sine')).toBe(true);
      for (const osc of spawned) {
        expect(osc.started).toBe(true);
        expect(osc.stopped).toBe(true);
        expect(osc.stopAt).toBeGreaterThanOrEqual(5 + HEROIC_STING_DURATION_SEC - 0.1);
        osc.onended?.();
        expect(osc.disconnected).toBe(true);
      }
    }

    amb.setMuted(true);
    const mutedBefore = mock.oscillators.length;
    amb.pulseHeroicSting('phase-shift');
    expect(mock.oscillators.length).toBe(mutedBefore);
    amb.dispose();
  });
});

describe('R98 Pillar 4: Results & Battle biome ambience continuity', () => {
  it('preserves authentic chapter biome ambience on Victory and Defeat across all 6 Flagship chapters', () => {
    window.history.replaceState({}, '', '/?mode=3d');
    const cases: ReadonlyArray<readonly [ChapterId, SpiraBiomeId]> = [
      ['wendigo', 'macalania'],
      ['evrae-airship', 'fahrenheit'],
      ['seymour-flux', 'gagazet'],
      ['yunalesca', 'zanarkand'],
      ['braskas-final-aeon', 'dreams-end'],
      ['ffx2-bahamut', 'bevelle'],
    ];

    for (const outcome of ['victory', 'defeat'] as const) {
      for (const [id, expectedBiome] of cases) {
        audio.setSpiraAmbience('silent', 0.02);
        const save = new SaveStore(`r98-res-${outcome}-${id}`, null);
        save.recordAttempt(id);
        const screen = new ResultsScreen({ chapterId: id, result: sampleResult(outcome) });
        const root = document.createElement('div');
        document.body.appendChild(root);
        screen.app = { save, fade: () => Promise.resolve() } as unknown as App;
        screen.root = root;
        screen.enter();

        expect(audio.spiraAmbience, `${id} (${outcome}) on enter`).toBe(expectedBiome);

        // Simulate deferred victory-ffx ('zanarkand') or defeat ('silent') cue drifting ambience after enter()
        audio.setSpiraAmbience(outcome === 'victory' ? 'zanarkand' : 'silent', 0.02);
        screen.update(0.016);
        expect(audio.spiraAmbience, `${id} (${outcome}) restored on update`).toBe(expectedBiome);

        screen.exit();
        root.remove();
      }
    }
  });

  it('wires battle biome lock and phase-shift audio escalation in BattleScreen while keeping line budgets <= 400', () => {
    const battleSrc = readFileSync(join(ROOT, 'src/app/screens/BattleScreen.ts'), 'utf8');
    const resultsSrc = readFileSync(join(ROOT, 'src/app/screens/ResultsScreen.ts'), 'utf8');

    expect(battleSrc).toContain('biomeForChapterId');
    expect(battleSrc).toContain('audio.setSpiraAmbience?.(');
    expect(battleSrc).toContain("audio.pulseHeroicSting?.('phase-shift')");
    expect(battleSrc).toContain("phase.tone === 'crisis' ? 1.0 : 0.78");
    expect(battleSrc).toContain('audio.setBattleIntensity?.(phaseIntensity, 0.9)');

    expect(resultsSrc).toContain('biomeForChapterId');
    expect(resultsSrc).toContain('audio.setSpiraAmbience?.(');

    const battleLines = battleSrc.split(/\r?\n/).length;
    const resultsLines = resultsSrc.split(/\r?\n/).length;
    expect(battleLines).toBeLessThanOrEqual(385);
    expect(battleLines).toBeLessThanOrEqual(400);
    expect(resultsLines).toBeLessThanOrEqual(396);
    expect(resultsLines).toBeLessThanOrEqual(400);
  });
});

describe('R98 Pillar 4: chronological I-VI chapter numerals in CutsceneScreen & chapterPanel.eyebrowHtml', () => {
  const archiveCutsceneLabels: Readonly<Record<string, string>> = {
    wendigo: 'EXPERIMENTAL',
    'evrae-airship': 'CHAPTER VIII',
    'seymour-flux': 'CHAPTER I',
    yunalesca: 'CHAPTER II',
    'braskas-final-aeon': 'CHAPTER III',
    'ffx2-bahamut': 'CHAPTER IV',
  };

  it('displays chronological CHAPTER I-VI on CutsceneScreen in default 3D mode and preserves archive labels under ?mode=2d', () => {
    window.history.replaceState({}, '', '/?mode=3d');
    for (const id of FLAGSHIP_3D_IDS) {
      const screen = new CutsceneScreen({ chapterId: id as ChapterId, script: [], startSkipped: true });
      const root = document.createElement('div');
      document.body.appendChild(root);
      screen.app = {
        fade: () => Promise.resolve(),
        renderer: { applyPalette: () => undefined },
      } as unknown as App;
      screen.root = root;
      screen.enter();

      const label = root.querySelector('.cutscene__eyebrow-label')?.textContent ?? '';
      expect(label, `${id} 3D cutscene eyebrow`).toContain(`CHAPTER ${FLAGSHIP_3D_NUMERALS[id]}`);
      expect(label, `${id} no EXPERIMENTAL leak`).not.toContain('EXPERIMENTAL');
      expect(label, `${id} no CHAPTER VIII leak`).not.toContain('CHAPTER VIII');
      screen.exit();
      root.remove();
    }

    window.history.replaceState({}, '', '/?mode=2d');
    for (const id of FLAGSHIP_3D_IDS) {
      const screen = new CutsceneScreen({ chapterId: id as ChapterId, script: [], startSkipped: true });
      const root = document.createElement('div');
      document.body.appendChild(root);
      screen.app = {
        fade: () => Promise.resolve(),
        renderer: { applyPalette: () => undefined },
      } as unknown as App;
      screen.root = root;
      screen.enter();

      const label = root.querySelector('.cutscene__eyebrow-label')?.textContent ?? '';
      expect(label, `${id} 2D archive cutscene eyebrow`).toContain(archiveCutsceneLabels[id]!);
      screen.exit();
      root.remove();
    }
  });

  it('displays chronological I-VI in chapterPanel.eyebrowHtml in default 3D mode and preserves archive numerals under ?mode=2d', () => {
    window.history.replaceState({}, '', '/?mode=3d');
    for (const id of FLAGSHIP_3D_IDS) {
      const meta = getChapterMeta(id as ChapterId);
      expect(meta, `${id} meta`).toBeDefined();
      const html = eyebrowHtml(meta!);
      expect(html, `${id} 3D eyebrowHtml`).toContain(`<span class="cpanel__numeral">${FLAGSHIP_3D_NUMERALS[id]}</span>`);
      expect(html, `${id} no EXP leak`).not.toContain('>EXP<');
      expect(html, `${id} no VIII leak`).not.toContain('>VIII<');
    }

    window.history.replaceState({}, '', '/?mode=2d');
    for (const id of FLAGSHIP_3D_IDS) {
      const meta = getChapterMeta(id as ChapterId);
      expect(meta, `${id} meta`).toBeDefined();
      const html = eyebrowHtml(meta!);
      expect(html, `${id} 2D archive eyebrowHtml`).toContain(`<span class="cpanel__numeral">${meta!.numeral}</span>`);
    }
  });
});
