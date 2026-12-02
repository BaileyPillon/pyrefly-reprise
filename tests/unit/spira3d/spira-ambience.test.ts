import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AMBIENCE_CROSSFADE_SEC,
  AudioManager,
  DEFAULT_AMBIENCE_VOLUME,
  SPIRA_BIOMES,
  SpiraAmbience,
  biomeForTrack,
  isSpiraBiome,
  type SpiraBiome,
} from '../../../src/audio/index.ts';

interface ParamCall {
  op: 'set' | 'linear' | 'exp' | 'curve' | 'cancel';
  value?: number;
  at: number;
  duration?: number;
  curve?: Float32Array;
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
      calls.push({ op: 'curve', at, duration, curve: new Float32Array(curve) });
    },
    cancelScheduledValues(at: number) {
      calls.push({ op: 'cancel', at });
    },
  };
}

function createMockAudioContext(initialState: AudioContextState = 'running') {
  let state: AudioContextState = initialState;
  let now = 10;
  const listeners = new Map<string, Set<() => void>>();
  const gains: Array<{ gain: ReturnType<typeof createMockAudioParam>; disconnected: boolean }> = [];
  const filters: Array<{
    type: BiquadFilterType;
    frequency: ReturnType<typeof createMockAudioParam>;
    Q: ReturnType<typeof createMockAudioParam>;
    disconnected: boolean;
  }> = [];
  const sources: Array<{ started: boolean; stopped: boolean; disconnected: boolean; onended: (() => void) | null }> = [];
  const oscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createMockAudioParam>;
    detune: ReturnType<typeof createMockAudioParam>;
    started: boolean;
    stopped: boolean;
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
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

describe('biomeForTrack & SpiraBiome helpers', () => {
  it('recognises all 9 Spira biomes (including kilika) and rejects unknown strings', () => {
    expect(SPIRA_BIOMES).toEqual([
      'campfire',
      'kilika',
      'macalania',
      'fahrenheit',
      'gagazet',
      'zanarkand',
      'dreams-end',
      'bevelle',
      'silent',
    ]);
    for (const biome of SPIRA_BIOMES) {
      expect(isSpiraBiome(biome)).toBe(true);
    }
    expect(isSpiraBiome('besaid')).toBe(false);
    expect(isSpiraBiome(null)).toBe(false);
    expect(isSpiraBiome(42)).toBe(false);
  });

  it('maps Spira music tracks accurately across all flagship biomes', () => {
    // Campfire (Title / Zanarkand Ruins)
    expect(biomeForTrack('title')).toBe('campfire');
    expect(biomeForTrack('zanarkand-campfire')).toBe('campfire');

    // Kilika Bay · The Sending (moonlit coastal tide)
    expect(biomeForTrack('kilika-bay')).toBe('kilika');
    expect(biomeForTrack('kilika-sending')).toBe('kilika');

    // Lake Macalania & Wendigo (including boss-seymour-macalania precedence over seymour!)
    expect(biomeForTrack('scene-macalania-temple')).toBe('macalania');
    expect(biomeForTrack('boss-seymour-macalania')).toBe('macalania');
    expect(biomeForTrack('wendigo')).toBe('macalania');
    expect(biomeForTrack('wendigo-lake')).toBe('macalania');

    // The Fahrenheit Airship / Evrae
    expect(biomeForTrack('scene-fahrenheit')).toBe('fahrenheit');
    expect(biomeForTrack('boss-evrae')).toBe('fahrenheit');
    expect(biomeForTrack('airship-deck')).toBe('fahrenheit');

    // Mt. Gagazet / Seymour Flux
    expect(biomeForTrack('scene-gagazet')).toBe('gagazet');
    expect(biomeForTrack('boss-seymour')).toBe('gagazet');
    expect(biomeForTrack('seymour-flux')).toBe('gagazet');

    // Zanarkand Dome / Yunalesca / Farplane / Atlas
    expect(biomeForTrack('scene-zanarkand-dome')).toBe('zanarkand');
    expect(biomeForTrack('boss-yunalesca')).toBe('zanarkand');
    expect(biomeForTrack('scene-farplane')).toBe('zanarkand');
    expect(biomeForTrack('chapter-select')).toBe('zanarkand');
    expect(biomeForTrack('chapter-select-a')).toBe('zanarkand');

    // Dream's End / Inside Sin / BFA / Jecht / Yu Yevon
    expect(biomeForTrack('scene-dreams-end')).toBe('dreams-end');
    expect(biomeForTrack('boss-jecht')).toBe('dreams-end');
    expect(biomeForTrack('boss-yu-yevon')).toBe('dreams-end');
    expect(biomeForTrack('boss-sin-assault')).toBe('dreams-end');
    expect(biomeForTrack('boss-sin-countdown')).toBe('dreams-end');
    expect(biomeForTrack('bfa')).toBe('dreams-end');

    // Bevelle Underground / Bahamut / FFX-2
    expect(biomeForTrack('scene-bevelle-underground')).toBe('bevelle');
    expect(biomeForTrack('boss-bahamut')).toBe('bevelle');
    expect(biomeForTrack('boss-ffx2-aeon')).toBe('bevelle');
    expect(biomeForTrack('boss-ffx2-fallen-aeons')).toBe('bevelle');
    expect(biomeForTrack('victory-ffx2')).toBe('bevelle');
    expect(biomeForTrack('victory-bahamut')).toBe('bevelle');

    // Silence cases
    expect(biomeForTrack(null)).toBe('silent');
    expect(biomeForTrack(undefined)).toBe('silent');
    expect(biomeForTrack('')).toBe('silent');
    expect(biomeForTrack('silent')).toBe('silent');
    expect(biomeForTrack('pause')).toBe('silent');
    expect(biomeForTrack('defeat-ffx')).toBe('silent');
    expect(biomeForTrack('defeat-ffx2')).toBe('silent');
    expect(biomeForTrack('boss-ff7-guard')).toBe('silent');
    expect(biomeForTrack('nonexistent-track')).toBe('silent');
  });
});

describe('SpiraAmbience headless safety, clamping, crossfades & slow-mo pulse', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('operates as a clean silent no-op in headless/Node environments with zero console warnings', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});

    const amb = new SpiraAmbience();
    expect(amb.volume).toBe(DEFAULT_AMBIENCE_VOLUME);
    expect(DEFAULT_AMBIENCE_VOLUME).toBeGreaterThanOrEqual(0.14);
    expect(DEFAULT_AMBIENCE_VOLUME).toBeLessThanOrEqual(0.2);
    expect(amb.biome).toBe('silent');
    expect(amb.isAttached).toBe(false);
    expect(amb.isActive).toBe(false);

    expect(amb.attach(null)).toBe(false);
    expect(amb.attach({} as unknown as AudioContext)).toBe(false);

    for (const biome of SPIRA_BIOMES) {
      expect(() => amb.setBiome(biome)).not.toThrow();
      expect(amb.biome).toBe(biome);
    }

    expect(() => amb.setBiomeForTrack('title')).not.toThrow();
    expect(amb.biome).toBe('campfire');
    expect(() => amb.pulseSlowMo(750)).not.toThrow();
    expect(() => amb.syncContextState()).not.toThrow();
    expect(() => amb.dispose()).not.toThrow();
    expect(amb.biome).toBe('silent');
    expect(warn).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });

  it('clamps volume/master/balance cleanly and obeys mute state', () => {
    const mock = createMockAudioContext('running');
    const amb = new SpiraAmbience();
    expect(amb.attach(mock.ctx)).toBe(true);
    amb.setBiome('campfire');
    expect(amb.isActive).toBe(true);

    amb.setVolume(-0.75);
    expect(amb.volume).toBe(0);
    expect(amb.isActive).toBe(false);

    amb.setVolume(4.2);
    expect(amb.volume).toBe(1);
    expect(amb.isActive).toBe(true);

    // Non-finite inputs are ignored instead of poisoning gain with NaN
    amb.setVolume(Number.NaN);
    amb.setVolume(Number.POSITIVE_INFINITY);
    expect(amb.volume).toBe(1);

    amb.setVolume(0.18);
    amb.setMuted(true);
    expect(amb.isMuted).toBe(true);
    expect(amb.isActive).toBe(false);
    // Master output gain node is index 1 (ambienceBus is 0, masterGainNode is 1)
    expect(mock.gains[1]!.gain.value).toBe(0);

    amb.setMuted(false);
    expect(amb.isMuted).toBe(false);
    expect(amb.isActive).toBe(true);
    expect(mock.gains[1]!.gain.value).toBeCloseTo(0.18, 5);

    amb.setMasterVolume(0.5);
    amb.setBalance(0.5);
    expect(mock.gains[1]!.gain.value).toBeCloseTo(0.045, 5);

    amb.dispose();
  });

  it('respects browser autoplay lock and starts seamlessly once AudioContext transitions to running', () => {
    const mock = createMockAudioContext('suspended');
    const amb = new SpiraAmbience();
    expect(amb.attach(mock.ctx)).toBe(true);
    expect(mock.listenerCount('statechange')).toBe(1);

    // Queue campfire while locked/suspended: zero sources should start yet
    amb.setBiome('campfire');
    expect(amb.biome).toBe('campfire');
    expect(mock.sources.length).toBe(0);
    expect(mock.oscillators.length).toBe(0);

    // Simulate user gesture resuming the AudioContext
    mock.setState('running');
    expect(mock.sources.length).toBeGreaterThan(0);
    expect(amb.isActive).toBe(true);

    // Verify 1.4s equal-power fade-in curve was scheduled
    const voiceGain = mock.gains[2]!;
    const curveCall = voiceGain.gain.calls.find((c) => c.op === 'curve');
    expect(curveCall).toBeDefined();
    expect(curveCall!.duration).toBeCloseTo(AMBIENCE_CROSSFADE_SEC, 5);
    expect(curveCall!.curve![0]).toBeCloseTo(0, 4);
    expect(curveCall!.curve![curveCall!.curve!.length - 1]).toBeCloseTo(1, 4);

    amb.dispose();
    expect(mock.listenerCount('statechange')).toBe(0);
  });

  it('survives rapid crossfades across every biome without crashes or leaked voices', () => {
    vi.useFakeTimers();
    const mock = createMockAudioContext('running');
    const amb = new SpiraAmbience();
    amb.attach(mock.ctx);

    const sequence: SpiraBiome[] = [
      'campfire',
      'kilika',
      'macalania',
      'fahrenheit',
      'gagazet',
      'zanarkand',
      'dreams-end',
      'bevelle',
      'silent',
      'campfire',
      'kilika',
      'gagazet',
      'bevelle',
      'macalania',
      'dreams-end',
      'fahrenheit',
      'zanarkand',
    ];

    let t = 10;
    for (const biome of sequence) {
      t += 0.15;
      mock.setTime(t);
      expect(() => amb.setBiome(biome, 1.4)).not.toThrow();
      expect(amb.biome).toBe(biome);
    }

    // Advance timers so stochastic impulses fire and retiring voices clean up
    vi.advanceTimersByTime(6000);
    expect(amb.biome).toBe('zanarkand');
    expect(amb.isActive).toBe(true);

    // Transition to silent and verify everything cleans up
    mock.setTime(t + 6);
    amb.setBiome('silent', 0.4);
    vi.advanceTimersByTime(1000);
    expect(amb.biome).toBe('silent');
    expect(amb.isActive).toBe(false);

    amb.dispose();
    for (const src of mock.sources) {
      if (src.started) expect(src.stopped || src.disconnected).toBe(true);
    }
  });

  it('triggers cinematic bullet-time sub-bass thump and 420Hz resonant low-pass sweep in pulseSlowMo', () => {
    const mock = createMockAudioContext('running');
    const externalFilter = mock.ctx.createBiquadFilter();
    externalFilter.type = 'lowpass';
    externalFilter.frequency.value = 18000;
    externalFilter.Q.value = 0.7;

    const amb = new SpiraAmbience();
    amb.attach(mock.ctx, mock.ctx.destination, { externalFilter });
    amb.setBiome('dreams-end');

    const oscBefore = mock.oscillators.length;
    amb.pulseSlowMo(800);

    // Should spawn sub-bass thump + chest punch + shimmer oscillators
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(oscBefore + 3);

    // Both internal filter and external filter sweep down to 420Hz and recover back open
    const extFreqCalls = (externalFilter.frequency as unknown as { calls: ParamCall[] }).calls;
    expect(extFreqCalls.some((c) => c.op === 'exp' && c.value === 420)).toBe(true);
    expect(extFreqCalls.some((c) => c.op === 'exp' && c.value === 18000)).toBe(true);

    // Invalid durations & repeated pulses never throw
    expect(() => amb.pulseSlowMo(Number.NaN)).not.toThrow();
    expect(() => amb.pulseSlowMo(-50)).not.toThrow();
    expect(() => amb.pulseSlowMo(99999)).not.toThrow();

    // When muted, pulseSlowMo is a clean no-op
    const oscMutedBefore = mock.oscillators.length;
    amb.setMuted(true);
    amb.pulseSlowMo(650);
    expect(mock.oscillators.length).toBe(oscMutedBefore);

    amb.dispose();
  });
});

describe('AudioManager SpiraAmbience integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('maps playMusic/stopMusic to Spira biomes and exposes setSpiraAmbience & pulseSlowMo safely without AudioContext', async () => {
    const am = new AudioManager({ useWorker: false, synthOnly: true });
    expect(am.spiraAmbience).toBe('silent');

    await am.playMusic('title');
    expect(am.spiraAmbience).toBe('campfire');

    await am.playMusic('scene-macalania-temple');
    expect(am.spiraAmbience).toBe('macalania');

    await am.playMusic('boss-evrae');
    expect(am.spiraAmbience).toBe('fahrenheit');

    await am.playMusic('boss-seymour');
    expect(am.spiraAmbience).toBe('gagazet');

    await am.playMusic('scene-zanarkand-dome');
    expect(am.spiraAmbience).toBe('zanarkand');

    await am.playMusic('boss-jecht');
    expect(am.spiraAmbience).toBe('dreams-end');

    await am.playMusic('boss-bahamut');
    expect(am.spiraAmbience).toBe('bevelle');

    am.stopMusic();
    expect(am.spiraAmbience).toBe('silent');

    // Direct API controls work headlessly
    am.setSpiraAmbience('macalania');
    expect(am.spiraAmbience).toBe('macalania');
    expect(() => am.pulseSlowMo(700)).not.toThrow();
    am.setAmbienceVolume(0.16);
    am.setMuted(true);
    am.setMuted(false);
    am.dispose();
    expect(am.spiraAmbience).toBe('silent');
  });

  it('wires SpiraAmbience and shared slow-mo filter on unlock() and responds to pulseSlowMo', async () => {
    const mock = createMockAudioContext('running');
    vi.stubGlobal('window', { AudioContext: function FakeCtx() { return mock.raw; } });

    const am = new AudioManager({ useWorker: false, synthOnly: true });
    (am as unknown as Record<string, unknown>)['warmSfx'] = () => {};
    (am as unknown as Record<string, unknown>)['loadManifest'] = async () => {};

    // Queue title before gesture, then unlock
    await am.playMusic('title');
    expect(am.spiraAmbience).toBe('campfire');

    expect(am.unlock()).toBe(true);
    expect(mock.sources.length).toBeGreaterThan(0);

    const oscBefore = mock.oscillators.length;
    am.pulseSlowMo(650);
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(oscBefore + 3);

    am.setSpiraAmbience('fahrenheit', 0.5);
    expect(am.spiraAmbience).toBe('fahrenheit');

    am.stopMusic(0.2);
    expect(am.spiraAmbience).toBe('silent');

    am.dispose();
  });
});
