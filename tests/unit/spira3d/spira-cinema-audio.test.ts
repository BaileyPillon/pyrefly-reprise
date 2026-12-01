import { afterEach, describe, expect, it, vi } from 'vitest';

import { AudioManager } from '../../../src/audio/AudioManager.ts';
import {
  BATTLE_INTENSITY_RAMP_SEC,
  CRISIS_INTENSITY_THRESHOLD,
  HEROIC_STING_DURATION_SEC,
  SpiraAmbience,
  type HeroicStingKind,
} from '../../../src/audio/SpiraAmbience.ts';
import { peakOfStereo, rmsOf } from '../../../src/audio/dsp/buffer.ts';
import {
  getSfx,
  hasSfx,
  renderSfx,
  resolveSfx,
  spiraCinemaSfxNames,
} from '../../../src/audio/sfx/index.ts';

interface ParamCall {
  op: 'set' | 'linear' | 'exp' | 'curve' | 'cancel';
  value?: number;
  at: number;
  duration?: number;
}

function createMockAudioParam(initial = 0) {
  const calls: ParamCall[] = [];
  return {
    value: initial,
    calls,
    setValueAtTime(v: number, at: number) {
      this.value = v;
      calls.push({ op: 'set', value: v, at });
    },
    linearRampToValueAtTime(v: number, at: number) {
      this.value = v;
      calls.push({ op: 'linear', value: v, at });
    },
    exponentialRampToValueAtTime(v: number, at: number) {
      if (v <= 0) throw new RangeError('exponentialRamp target must be positive');
      this.value = v;
      calls.push({ op: 'exp', value: v, at });
    },
    setValueCurveAtTime(curve: Float32Array, at: number, duration: number) {
      this.value = curve[curve.length - 1] ?? this.value;
      calls.push({ op: 'curve', at, duration });
    },
    cancelScheduledValues(at: number) {
      calls.push({ op: 'cancel', at });
    },
  };
}

function createMockAudioContext(initialState: AudioContextState = 'running') {
  let state: AudioContextState = initialState;
  let now = 5;
  const listeners = new Map<string, Set<() => void>>();
  const gains: Array<{ gain: ReturnType<typeof createMockAudioParam>; disconnected: boolean }> = [];
  const filters: Array<{
    type: BiquadFilterType;
    frequency: ReturnType<typeof createMockAudioParam>;
    Q: ReturnType<typeof createMockAudioParam>;
    disconnected: boolean;
  }> = [];
  const sources: Array<{
    buffer: unknown;
    started: boolean;
    stopped: boolean;
    disconnected: boolean;
    onended: (() => void) | null;
  }> = [];
  const oscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createMockAudioParam>;
    detune: ReturnType<typeof createMockAudioParam>;
    started: boolean;
    stopped: boolean;
    stopAt: number | null;
    disconnected: boolean;
    onended: (() => void) | null;
  }> = [];

  const ctx = {
    get state(): AudioContextState {
      return state;
    },
    get currentTime(): number {
      return now;
    },
    sampleRate: 44100,
    destination: { connect() {}, disconnect() {} },
    addEventListener(type: string, fn: () => void) {
      const set = listeners.get(type) ?? new Set();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
    resume: vi.fn(async () => {
      state = 'running';
      for (const fn of listeners.get('statechange') ?? []) fn();
    }),
    close: vi.fn(async () => {
      state = 'closed';
    }),
    createGain() {
      const node = {
        gain: createMockAudioParam(1),
        disconnected: false,
        connect() {},
        disconnect() {
          node.disconnected = true;
        },
      };
      gains.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        type: 'lowpass' as BiquadFilterType,
        frequency: createMockAudioParam(350),
        Q: createMockAudioParam(1),
        disconnected: false,
        connect() {},
        disconnect() {
          node.disconnected = true;
        },
      };
      filters.push(node);
      return node;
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
      const node = {
        buffer: null as unknown,
        loop: false,
        playbackRate: createMockAudioParam(1),
        started: false,
        stopped: false,
        disconnected: false,
        onended: null as (() => void) | null,
        connect() {},
        disconnect() {
          node.disconnected = true;
        },
        start() {
          node.started = true;
        },
        stop() {
          node.stopped = true;
        },
      };
      sources.push(node);
      return node;
    },
    createOscillator() {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: createMockAudioParam(440),
        detune: createMockAudioParam(0),
        started: false,
        stopped: false,
        stopAt: null as number | null,
        disconnected: false,
        onended: null as (() => void) | null,
        connect() {},
        disconnect() {
          node.disconnected = true;
        },
        start() {
          node.started = true;
        },
        stop(when?: number) {
          node.stopped = true;
          node.stopAt = typeof when === 'number' ? when : now;
        },
      };
      oscillators.push(node);
      return node;
    },
    createDynamicsCompressor() {
      return {
        threshold: createMockAudioParam(-2),
        knee: createMockAudioParam(0),
        ratio: createMockAudioParam(20),
        attack: createMockAudioParam(0.003),
        release: createMockAudioParam(0.25),
        connect() {},
        disconnect() {},
      };
    },
    createConvolver() {
      return {
        buffer: null as unknown,
        normalize: true,
        connect() {},
        disconnect() {},
      };
    },
    createWaveShaper() {
      return {
        curve: null as unknown,
        oversample: 'none',
        connect() {},
        disconnect() {},
      };
    },
  };

  return {
    ctx: ctx as unknown as AudioContext,
    raw: ctx,
    gains,
    filters,
    sources,
    oscillators,
    setTime(t: number) {
      now = t;
    },
    setState(next: AudioContextState) {
      state = next;
      for (const fn of listeners.get('statechange') ?? []) fn();
    },
  };
}

function isFiniteBuffer(data: Float32Array): boolean {
  for (let i = 0; i < data.length; i++) {
    if (!Number.isFinite(data[i]!)) return false;
  }
  return true;
}

const CINEMA_CUES = [
  { name: 'glass-shatter', approxDur: 0.62 },
  { name: 'ultimate-charge', approxDur: 0.55 },
  { name: 'ultimate-impact', approxDur: 0.68 },
  { name: 'dressphere-swap', approxDur: 0.42 },
  { name: 'sending-chime', approxDur: 1.6 },
  { name: 'boss-intro-horn', approxDur: 1.5 },
] as const;

describe('Spira Cinema procedural DSP SFX cues', () => {
  it('registers all 6 cinema SFX cues via hasSfx(), resolveSfx(), and getSfx()', () => {
    expect(spiraCinemaSfxNames()).toEqual([
      'glass-shatter',
      'ultimate-charge',
      'ultimate-impact',
      'dressphere-swap',
      'sending-chime',
      'boss-intro-horn',
    ]);
    for (const { name } of CINEMA_CUES) {
      expect(hasSfx(name), name).toBe(true);
      expect(resolveSfx(name), name).toBe(name);
      const def = getSfx(name);
      expect(def.about.length, name).toBeGreaterThan(12);
    }
  });

  it.each(CINEMA_CUES)(
    'renders $name as a finite, non-silent stereo buffer without clipping at 44.1 kHz and 8 kHz',
    ({ name, approxDur }) => {
      for (const sr of [44100, 8000]) {
        const stereo = renderSfx(name, sr);
        expect(stereo.left.length).toBe(stereo.right.length);
        expect(stereo.left.length / sr).toBeCloseTo(approxDur, 1);

        expect(isFiniteBuffer(stereo.left), `${name}@${sr} left finite`).toBe(true);
        expect(isFiniteBuffer(stereo.right), `${name}@${sr} right finite`).toBe(true);

        const peak = peakOfStereo(stereo);
        expect(peak, `${name}@${sr} audible`).toBeGreaterThan(0.4);
        expect(peak, `${name}@${sr} no clipping`).toBeLessThanOrEqual(0.99);

        expect(rmsOf(stereo.left), `${name}@${sr} left rms`).toBeGreaterThan(0.01);
        expect(rmsOf(stereo.right), `${name}@${sr} right rms`).toBeGreaterThan(0.01);
      }

      // Deterministic rendering
      const a = renderSfx(name, 22050);
      const b = renderSfx(name, 22050);
      expect(Array.from(a.left.slice(0, 256))).toEqual(Array.from(b.left.slice(0, 256)));
      expect(Array.from(a.right.slice(0, 256))).toEqual(Array.from(b.right.slice(0, 256)));
    },
  );
});

describe('SpiraAmbience adaptive battle crisis score & heroic stings', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clamps battleIntensity cleanly and acts as a silent no-op in headless Node environments', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});

    const amb = new SpiraAmbience();
    expect(amb.battleIntensity).toBe(0);
    expect(amb.isCrisisActive).toBe(false);

    amb.setBattleIntensity(-0.5);
    expect(amb.battleIntensity).toBe(0);

    amb.setBattleIntensity(2.4);
    expect(amb.battleIntensity).toBe(1);

    // Non-finite values are safely ignored without poisoning state
    amb.setBattleIntensity(Number.NaN);
    amb.setBattleIntensity(Number.POSITIVE_INFINITY);
    amb.setBattleIntensity(Number.NEGATIVE_INFINITY);
    expect(amb.battleIntensity).toBe(1);

    amb.setBattleIntensity(0.65);
    expect(amb.battleIntensity).toBeCloseTo(0.65, 5);

    const kinds: HeroicStingKind[] = ['overdrive', 'summon', 'victory'];
    for (const kind of kinds) {
      expect(() => amb.pulseHeroicSting(kind)).not.toThrow();
    }
    expect(() => amb.pulseHeroicSting()).not.toThrow();

    amb.dispose();
    expect(amb.battleIntensity).toBe(0);
    expect(warn).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });

  it('activates the Boss Crisis Tension Layer above 0.15, ramps over ~1.5s, retunes across biomes, and cleans up at 0', () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext('running');
    const amb = new SpiraAmbience();
    amb.attach(mock.ctx);
    amb.setBiome('zanarkand');

    // Below threshold: crisis layer does not activate
    const oscBefore = mock.oscillators.length;
    amb.setBattleIntensity(CRISIS_INTENSITY_THRESHOLD);
    expect(amb.isCrisisActive).toBe(false);
    expect(mock.oscillators.length).toBe(oscBefore);

    // Above threshold: crisis layer activates with smooth ~1.5s linear ramp
    amb.setBattleIntensity(0.85);
    expect(amb.isCrisisActive).toBe(true);
    expect(mock.oscillators.length).toBeGreaterThan(oscBefore);

    const rampedGain = mock.gains.find((g) =>
      g.gain.calls.some(
        (c) => c.op === 'linear' && Math.abs(c.at - (5 + BATTLE_INTENSITY_RAMP_SEC)) < 0.05 && (c.value ?? 0) > 0,
      ),
    );
    expect(rampedGain).toBeDefined();
    expect(rampedGain!.gain.value).toBeLessThanOrEqual(0.65);

    // Biome switch retunes the active crisis layer smoothly without throwing
    mock.setTime(7);
    expect(() => amb.setBiome('dreams-end', 0.8)).not.toThrow();
    expect(amb.isCrisisActive).toBe(true);

    // Dropping intensity to 0 ramps down and cleans up crisis nodes
    mock.setTime(9);
    amb.setBattleIntensity(0, 0.4);
    expect(amb.battleIntensity).toBe(0);
    expect(amb.isCrisisActive).toBe(false);
    vi.advanceTimersByTime(700);

    amb.dispose();
  });

  it('triggers lush 1.4s crystalline heroic stings for overdrive, summon, and victory, and obeys mute', () => {
    const mock = createMockAudioContext('running');
    const amb = new SpiraAmbience();
    amb.attach(mock.ctx);
    amb.setBiome('bevelle');

    for (const kind of ['overdrive', 'summon', 'victory'] as const) {
      const before = mock.oscillators.length;
      amb.pulseHeroicSting(kind);
      const spawned = mock.oscillators.slice(before);
      expect(spawned.length, kind).toBeGreaterThanOrEqual(6);
      for (const osc of spawned) {
        expect(osc.started).toBe(true);
        expect(osc.stopped).toBe(true);
        expect(osc.stopAt).toBeGreaterThanOrEqual(5 + HEROIC_STING_DURATION_SEC - 0.1);
        osc.onended?.();
        expect(osc.disconnected).toBe(true);
      }
    }

    // Muted: pulseHeroicSting is a clean no-op
    amb.setMuted(true);
    const mutedBefore = mock.oscillators.length;
    amb.pulseHeroicSting('overdrive');
    expect(mock.oscillators.length).toBe(mutedBefore);

    amb.dispose();
  });

  it('queues battle intensity while AudioContext is suspended and starts smoothly once running', () => {
    const mock = createMockAudioContext('suspended');
    const amb = new SpiraAmbience();
    amb.attach(mock.ctx);

    amb.setBattleIntensity(0.75);
    expect(amb.battleIntensity).toBeCloseTo(0.75, 5);
    expect(mock.oscillators.length).toBe(0);

    mock.setState('running');
    expect(amb.isCrisisActive).toBe(true);
    expect(mock.oscillators.length).toBeGreaterThan(0);

    amb.dispose();
  });
});

describe('AudioManager adaptive battle intensity & cinema SFX integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('clamps intensity, auto-resets on stopMusic / pause / title / victory, and is headless-safe', async () => {
    const am = new AudioManager({ useWorker: false, synthOnly: true });

    expect(am.battleIntensity).toBe(0);
    am.setBattleIntensity(1.5);
    expect(am.battleIntensity).toBe(1);
    am.setBattleIntensity(-0.4);
    expect(am.battleIntensity).toBe(0);

    // Boss music preserves battle intensity
    await am.playMusic('boss-seymour');
    am.setBattleIntensity(0.8);
    expect(am.battleIntensity).toBeCloseTo(0.8, 5);
    await am.playMusic('boss-dread');
    expect(am.battleIntensity).toBeCloseTo(0.8, 5);

    // stopMusic resets battleIntensity cleanly to 0
    am.stopMusic();
    expect(am.battleIntensity).toBe(0);

    // Pause, Title, Chapter Select, Victory, and Defeat all auto-reset battleIntensity to 0
    for (const calmTrack of [
      'pause',
      'title',
      'chapter-select',
      'victory-ffx',
      'victory-ffx2',
      'victory-bahamut',
      'defeat-ffx',
      'scene-zanarkand-dome',
    ]) {
      am.setBattleIntensity(0.9);
      expect(am.battleIntensity).toBeCloseTo(0.9, 5);
      await am.playMusic(calmTrack);
      expect(am.battleIntensity, calmTrack).toBe(0);
    }

    expect(() => am.pulseHeroicSting('overdrive')).not.toThrow();
    expect(() => am.pulseHeroicSting('summon')).not.toThrow();
    expect(() => am.pulseHeroicSting('victory')).not.toThrow();

    // Playing cinema SFX headlessly (without AudioContext) is a safe no-op
    for (const { name } of CINEMA_CUES) {
      expect(() => am.playSfx(name)).not.toThrow();
    }

    am.dispose();
  });

  it('plays all 4 cinema SFX cues and heroic stings through an unlocked AudioContext', async () => {
    const mock = createMockAudioContext('running');
    vi.stubGlobal('window', { AudioContext: function FakeCtx() { return mock.raw; } });

    const am = new AudioManager({ useWorker: false, synthOnly: true });
    (am as unknown as Record<string, unknown>)['warmSfx'] = () => {};
    (am as unknown as Record<string, unknown>)['loadManifest'] = async () => {};

    expect(am.unlock()).toBe(true);

    for (const { name } of CINEMA_CUES) {
      const srcBefore = mock.sources.length;
      expect(() => am.playSfx(name)).not.toThrow();
      expect(mock.sources.length, name).toBeGreaterThan(srcBefore);
    }

    am.setBattleIntensity(0.7);
    expect(am.battleIntensity).toBeCloseTo(0.7, 5);

    const oscBefore = mock.oscillators.length;
    am.pulseHeroicSting('summon');
    expect(mock.oscillators.length).toBeGreaterThan(oscBefore);

    am.stopMusic(0.1);
    expect(am.battleIntensity).toBe(0);

    am.dispose();
  });

  it('exposes safe frequency energy, live AnalyserNode readings, current cue, and ambience toggle', async () => {
    const am = new AudioManager({ useWorker: false, synthOnly: true });

    // Headless / pre-unlock safety: returns zeros and tracks queued cue
    expect(am.getCurrentMusicCue()).toBeNull();
    const cold = am.getFrequencyEnergy();
    expect(cold.bass).toBe(0);
    expect(cold.mid).toBe(0);
    expect(cold.treble).toBe(0);
    expect(cold.peak).toBe(0);
    expect(cold.bins).toHaveLength(64);
    expect(cold.bins.every((b) => b === 0)).toBe(true);

    await am.playMusic('title');
    expect(am.getCurrentMusicCue()).toBe('title');
    am.stopMusic(0.05);
    expect(am.getCurrentMusicCue()).toBeNull();

    // Unlocked context with mock AnalyserNode returns normalized [0..1] bands
    const mock = createMockAudioContext('running');
    const analyserMock = {
      fftSize: 2048,
      smoothingTimeConstant: 0.8,
      frequencyBinCount: 64,
      connect() {},
      disconnect() {},
      getByteFrequencyData(arr: Uint8Array) {
        arr.fill(0);
        arr[0] = 255;
        arr[1] = 204;
        arr[6] = 153;
        arr[20] = 102;
      },
    };
    const rawWithAnalyser = Object.assign(mock.raw, {
      createAnalyser: () => analyserMock,
    });
    vi.stubGlobal('window', { AudioContext: function FakeCtx() { return rawWithAnalyser; } });

    const live = new AudioManager({ useWorker: false, synthOnly: true });
    (live as unknown as Record<string, unknown>)['warmSfx'] = () => {};
    (live as unknown as Record<string, unknown>)['loadManifest'] = async () => {};
    expect(live.unlock()).toBe(true);
    expect(analyserMock.fftSize).toBe(128);
    expect(analyserMock.smoothingTimeConstant).toBeCloseTo(0.82, 3);

    const energy = live.getFrequencyEnergy();
    expect(energy.bass).toBeGreaterThan(0.4);
    expect(energy.bass).toBeLessThanOrEqual(1);
    expect(energy.mid).toBeGreaterThan(0);
    expect(energy.treble).toBeGreaterThan(0);
    expect(energy.peak).toBeCloseTo(1, 5);
    expect(energy.bins).toHaveLength(64);

    // Muting forces zeros immediately
    live.setMuted(true);
    expect(live.getFrequencyEnergy().peak).toBe(0);
    live.setMuted(false);

    // Ambience toggle flips cleanly without throwing
    expect(live.isAmbienceEnabled).toBe(true);
    live.setAmbienceEnabled(false);
    expect(live.isAmbienceEnabled).toBe(false);
    live.setAmbienceEnabled(true);
    expect(live.isAmbienceEnabled).toBe(true);

    am.dispose();
    live.dispose();
  });
});
