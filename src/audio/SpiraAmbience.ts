/**
 * Adaptive 3D Biome Soundscape & Cinematic Bullet-Time Audio Engine
 * (`src/audio/SpiraAmbience.ts`).
 *
 * Pure Web Audio procedural ambient synthesis — zero external audio files.
 * Smooth 1.4s equal-power crossfades across all Spira biomes plus a cinematic
 * bullet-time sub-bass thump and resonant low-pass sweep (`pulseSlowMo`).
 *
 * Designed to be 100% headless/SSR/autoplay-lock safe: never throws or logs
 * warnings before an AudioContext exists or starts running, gracefully fades in
 * once unlocked, and cleans up every node and timer on biome switch or dispose.
 */

export type SpiraBiome =
  | 'campfire'
  | 'kilika'
  | 'macalania'
  | 'fahrenheit'
  | 'gagazet'
  | 'zanarkand'
  | 'dreams-end'
  | 'bevelle'
  | 'silent';

export type SpiraBiomeId = SpiraBiome;

export const SPIRA_BIOMES: readonly SpiraBiome[] = [
  'campfire',
  'kilika',
  'macalania',
  'fahrenheit',
  'gagazet',
  'zanarkand',
  'dreams-end',
  'bevelle',
  'silent',
] as const;

/** Window CustomEvent dispatched whenever the active Spira biome soundscape changes. */
export const SPIRA_AMBIENCE_CHANGE_EVENT = 'spira:ambience-change';

let latestActiveBiome: SpiraBiome = 'silent';

/** Read-only getter returning the most recently activated Spira biome soundscape. */
export function getCurrentBiome(): SpiraBiome {
  return latestActiveBiome;
}

function dispatchAmbienceChange(biome: SpiraBiome): void {
  latestActiveBiome = biome;
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    if (typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent<{ biome: SpiraBiome }>(SPIRA_AMBIENCE_CHANGE_EVENT, { detail: { biome } }));
    }
  } catch {
    /* safe no-op in headless/mocked window environments */
  }
}

/** Default relative ambience gain (~0.14–0.20 so it breathes without overpowering music/SFX). */
export const DEFAULT_AMBIENCE_VOLUME = 0.17;
/** Default equal-power crossfade time in seconds. */
export const AMBIENCE_CROSSFADE_SEC = 1.4;
/** Smooth ramp duration for adaptive boss-crisis battle intensity (seconds). */
export const BATTLE_INTENSITY_RAMP_SEC = 1.5;
/** Threshold above which the Boss Crisis Tension Layer smoothly enters. */
export const CRISIS_INTENSITY_THRESHOLD = 0.15;
/** Duration of the lush crystalline heroic shimmer sting swell (seconds). */
export const HEROIC_STING_DURATION_SEC = 1.4;

export type HeroicStingKind = 'overdrive' | 'summon' | 'victory' | 'phase-shift';

const CURVE_STEPS = 32;
const NOISE_DURATION_SEC = 4;
const IMPULSE_DURATION_SEC = 1.5;
const MAX_RETIRING_VOICES = 2;
const FILTER_OPEN_HZ = 18000;
const FILTER_SLOWMO_HZ = 420;
const FILTER_BASE_Q = 0.7;
const MAX_CRISIS_BUS_GAIN = 0.62;

interface BiomeHarmony {
  /** Low-end crisis pulse fundamental (Hz). */
  readonly rootHz: number;
  /** High harmonic string/choir shimmer chord (Hz) tuned to the biome key. */
  readonly shimmerHz: readonly [number, number, number];
  /** Heroic sting shimmer chord notes (Hz) per kind. */
  readonly overdriveHz: readonly [number, number, number, number];
  readonly summonHz: readonly [number, number, number, number];
  readonly victoryHz: readonly [number, number, number, number];
  readonly phaseShiftHz: readonly [number, number, number, number];
}

const BIOME_HARMONY: Record<SpiraBiome, BiomeHarmony> = {
  // B minor (Zanarkand / Farewell key)
  zanarkand: {
    rootHz: 61.74,
    shimmerHz: [493.88, 587.33, 739.99],
    overdriveHz: [493.88, 739.99, 987.77, 1479.98],
    summonHz: [246.94, 369.99, 739.99, 1108.73],
    victoryHz: [493.88, 622.25, 739.99, 987.77],
    phaseShiftHz: [123.47, 246.94, 369.99, 587.33],
  },
  // F# minor (Frozen Lake Macalania aurora key)
  macalania: {
    rootHz: 46.25,
    shimmerHz: [369.99, 440.0, 554.37],
    overdriveHz: [369.99, 554.37, 739.99, 1108.73],
    summonHz: [185.0, 277.18, 554.37, 830.61],
    victoryHz: [369.99, 466.16, 554.37, 739.99],
    phaseShiftHz: [92.5, 185.0, 277.18, 440.0],
  },
  // A minor (The Fahrenheit airship turbine key)
  fahrenheit: {
    rootHz: 55.0,
    shimmerHz: [440.0, 523.25, 659.25],
    overdriveHz: [440.0, 659.25, 880.0, 1318.51],
    summonHz: [220.0, 329.63, 659.25, 987.77],
    victoryHz: [440.0, 554.37, 659.25, 880.0],
    phaseShiftHz: [110.0, 220.0, 329.63, 523.25],
  },
  // D minor (Mt. Gagazet / heroic alpine key)
  gagazet: {
    rootHz: 73.42,
    shimmerHz: [587.33, 698.46, 880.0],
    overdriveHz: [587.33, 880.0, 1174.66, 1760.0],
    summonHz: [293.66, 440.0, 880.0, 1318.51],
    victoryHz: [587.33, 739.99, 880.0, 1174.66],
    phaseShiftHz: [146.83, 293.66, 440.0, 698.46],
  },
  // E minor (Dream's End / Inside Sin gravity key)
  'dreams-end': {
    rootHz: 41.2,
    shimmerHz: [659.25, 783.99, 987.77],
    overdriveHz: [659.25, 987.77, 1318.51, 1975.53],
    summonHz: [329.63, 493.88, 987.77, 1479.98],
    victoryHz: [659.25, 830.61, 987.77, 1318.51],
    phaseShiftHz: [82.41, 164.81, 246.94, 392.0],
  },
  // D major / B minor luminous prism (Bevelle Underground / FFX-2)
  bevelle: {
    rootHz: 73.42,
    shimmerHz: [587.33, 739.99, 880.0],
    overdriveHz: [587.33, 880.0, 1174.66, 1479.98],
    summonHz: [293.66, 440.0, 739.99, 1174.66],
    victoryHz: [587.33, 739.99, 880.0, 1174.66],
    phaseShiftHz: [146.83, 293.66, 440.0, 659.25],
  },
  // G major / E minor moonlit coastal tide (Kilika Bay · The Sending)
  kilika: {
    rootHz: 49.0,
    shimmerHz: [392.0, 493.88, 587.33],
    overdriveHz: [392.0, 587.33, 783.99, 1174.66],
    summonHz: [196.0, 293.66, 587.33, 880.0],
    victoryHz: [392.0, 493.88, 587.33, 783.99],
    phaseShiftHz: [98.0, 196.0, 293.66, 493.88],
  },
  // Fallbacks when called on campfire or silent (B minor)
  campfire: {
    rootHz: 61.74,
    shimmerHz: [493.88, 587.33, 739.99],
    overdriveHz: [493.88, 739.99, 987.77, 1479.98],
    summonHz: [246.94, 369.99, 739.99, 1108.73],
    victoryHz: [493.88, 622.25, 739.99, 987.77],
    phaseShiftHz: [123.47, 246.94, 369.99, 587.33],
  },
  silent: {
    rootHz: 61.74,
    shimmerHz: [493.88, 587.33, 739.99],
    overdriveHz: [493.88, 739.99, 987.77, 1479.98],
    summonHz: [246.94, 369.99, 739.99, 1108.73],
    victoryHz: [493.88, 622.25, 739.99, 987.77],
    phaseShiftHz: [123.47, 246.94, 369.99, 587.33],
  },
};

export interface SpiraAmbienceOptions {
  /** Base ambience volume in [0, 1] (default 0.17). */
  volume?: number;
  /** Default equal-power crossfade duration in seconds (default 1.4). */
  crossfadeSec?: number;
}

export interface SpiraAmbienceAttachOptions {
  /**
   * Optional shared low-pass filter (e.g. AudioManager's music bus filter)
   * swept in lockstep during `pulseSlowMo(durationMs)`.
   */
  externalFilter?: BiquadFilterNode | null;
  /**
   * When false, the destination already applies master volume (e.g. AudioManager.master),
   * so SpiraAmbience avoids double-attenuating by `masterVolume`. Defaults to true.
   */
  ownsMasterGain?: boolean;
}

export function isSpiraBiome(value: unknown): value is SpiraBiome {
  return typeof value === 'string' && (SPIRA_BIOMES as readonly string[]).includes(value);
}

function clamp01(value: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampFade(seconds: number | undefined, fallback: number): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return fallback;
  return Math.max(0.02, Math.min(10, seconds));
}

/**
 * Map a music track key (or scene identifier) to its corresponding Spira biome ambience.
 *
 * Specific biome markers (e.g. `macalania` in `boss-seymour-macalania`) take
 * precedence over broader character markers (`seymour` -> `gagazet`).
 */
export function biomeForTrack(trackKey: string | null | undefined): SpiraBiome {
  if (typeof trackKey !== 'string') return 'silent';
  const key = trackKey.trim().toLowerCase();
  if (!key || key === 'silent' || key === 'none') return 'silent';

  // Pause, defeat screens, and non-Spira secret cues stay still.
  if (key === 'pause' || key.startsWith('defeat') || key.includes('ff7')) return 'silent';

  // Title / Zanarkand Ruins campfire vigil
  if (key === 'title' || key.includes('campfire') || /(^|[-_ /])title($|[-_ /])/.test(key)) {
    return 'campfire';
  }

  // Kilika Bay · The Sending (moonlit coastal tide)
  if (key.includes('kilika') || key.includes('sending')) {
    return 'kilika';
  }

  // Frozen Lake Macalania & Macalania Temple (checked before `seymour` for `boss-seymour-macalania`)
  if (key.includes('macalania') || key.includes('wendigo')) {
    return 'macalania';
  }

  // The Fahrenheit Airship / Evrae cloud-sea deck
  if (key.includes('fahrenheit') || key.includes('evrae') || key.includes('airship')) {
    return 'fahrenheit';
  }

  // Mt. Gagazet / Seymour Flux
  if (key.includes('gagazet') || key.includes('seymour')) {
    return 'gagazet';
  }

  // Dream's End / Inside Sin / Braska's Final Aeon / Jecht / Yu Yevon
  if (
    key.includes('dreams-end') ||
    key.includes('dream-end') ||
    key.includes('jecht') ||
    key.includes('yu-yevon') ||
    key.includes('yuyevon') ||
    /(^|[-_ /])(bfa|sin)($|[-_ /])/.test(key)
  ) {
    return 'dreams-end';
  }

  // Bevelle Underground & FFX-2 crystalline prism spaces
  if (
    key.includes('bevelle') ||
    key.includes('bahamut') ||
    key.includes('ffx2') ||
    key.includes('vegnagun') ||
    key.includes('trema') ||
    key.includes('leblanc') ||
    key.includes('den-of-woe') ||
    key.includes('experiment') ||
    key.includes('isaaru')
  ) {
    return 'bevelle';
  }

  // Zanarkand Dome, Yunalesca, Farplane, Spira Atlas, and general FFX encounters/victories
  if (
    key.includes('zanarkand') ||
    key.includes('yunalesca') ||
    key.includes('dome') ||
    key.includes('farplane') ||
    key.includes('shuyin') ||
    key.includes('yojimbo') ||
    key.startsWith('chapter-select') ||
    key === 'boss-challenge' ||
    key === 'boss-dread' ||
    key === 'boss-gui' ||
    key === 'battle-ffx' ||
    key === 'victory-ffx' ||
    key === 'ending-ffx'
  ) {
    return 'zanarkand';
  }

  return 'silent';
}

const CHAPTER_BIOME_MAP: Readonly<Record<string, SpiraBiomeId>> = {
  wendigo: 'macalania',
  'wendigo-lake': 'macalania',
  'seymour-anima-macalania': 'macalania',
  spherimorph: 'macalania',
  'evrae-airship': 'fahrenheit',
  'exp-fayth': 'fahrenheit',
  'sin-fins-core': 'fahrenheit',
  'sin-face': 'fahrenheit',
  penance: 'fahrenheit',
  'seymour-flux': 'gagazet',
  'biran-yenke': 'gagazet',
  'sanctuary-keeper': 'gagazet',
  'ffx2-garik-ronso': 'gagazet',
  yunalesca: 'zanarkand',
  'spectral-keeper': 'zanarkand',
  'yojimbo-cavern': 'zanarkand',
  'mirror-aeons': 'zanarkand',
  'braskas-final-aeon': 'dreams-end',
  'last-summoning': 'dreams-end',
  'seymour-omnis': 'dreams-end',
  'omega-ruins': 'dreams-end',
  'ffx2-bahamut': 'bevelle',
  'exp-yrp-3d': 'bevelle',
  'isaaru-via-purifico': 'bevelle',
  'seymour-natus': 'bevelle',
  'ffx2-bevelle-guardians': 'bevelle',
  'ffx2-fallen-maesters': 'bevelle',
  'ffx2-trema': 'bevelle',
  'ffx2-ifrit-kilika': 'kilika',
  'ffx2-valefor-besaid': 'kilika',
  'flooded-ways': 'kilika',
  shinryu: 'kilika',
  oblitzerator: 'kilika',
};

/**
 * Resolve the exact Spira biome ambience for a chapter id across all 6 Flagship
 * chapters (`wendigo`, `evrae-airship`, `seymour-flux`, `yunalesca`,
 * `braskas-final-aeon`, `ffx2-bahamut` / `exp-yrp-3d`) and archive chapters.
 */
export function biomeForChapterId(chapterId?: string | null): SpiraBiomeId {
  if (typeof chapterId !== 'string') return 'silent';
  const key = chapterId.trim().toLowerCase();
  if (!key) return 'silent';
  const exact = CHAPTER_BIOME_MAP[key];
  if (exact) return exact;
  if (key.includes('wendigo') || key.includes('macalania')) return 'macalania';
  if (key.includes('evrae') || key.includes('airship') || key.includes('fahrenheit')) return 'fahrenheit';
  if (key.includes('gagazet') || key.includes('seymour-flux')) return 'gagazet';
  if (key.includes('yunalesca') || key.includes('zanarkand')) return 'zanarkand';
  if (key.includes('braska') || key.includes('dreams-end') || key.includes('final-aeon')) return 'dreams-end';
  if (key.includes('bahamut') || key.includes('yrp-3d') || key.includes('bevelle')) return 'bevelle';
  if (key.includes('kilika') || key.includes('besaid')) return 'kilika';
  return biomeForTrack(key);
}

// ------------------------------------------------------------------ curves ---

function equalPowerFadeIn(steps = CURVE_STEPS): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(steps * 4));
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    curve[i] = Math.sin(t * Math.PI * 0.5);
  }
  return curve;
}

function equalPowerFadeOut(fromLevel: number, steps = CURVE_STEPS): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(steps * 4));
  const start = Math.max(0, Math.min(1, fromLevel));
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    curve[i] = start * Math.cos(t * Math.PI * 0.5);
  }
  return curve;
}

const FADE_IN_CURVE = equalPowerFadeIn();

// ----------------------------------------------------------- noise buffers ---

interface NoiseBank {
  pink: AudioBuffer;
  brown: AudioBuffer;
  crisp: AudioBuffer;
}

/** Simple deterministic PRNG so generated noise buffers are consistent and fast. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Crossfade loop seam (last 8% wrapped into first 8%) so buffer loops seamlessly without clicks. */
function seamlessLoop(data: Float32Array): void {
  const seam = Math.min(Math.floor(data.length * 0.08), 4096);
  if (seam < 16) return;
  for (let i = 0; i < seam; i++) {
    const t = i / seam;
    const wIn = Math.sin(t * Math.PI * 0.5);
    const wOut = Math.cos(t * Math.PI * 0.5);
    const tailIdx = data.length - seam + i;
    data[i] = data[i]! * wIn + data[tailIdx]! * wOut;
  }
}

function buildNoiseBank(ctx: AudioContext): NoiseBank {
  const sr = Math.max(8000, ctx.sampleRate || 44100);
  const len = Math.floor(sr * NOISE_DURATION_SEC);
  const crispLen = Math.floor(sr * IMPULSE_DURATION_SEC);
  const rng = makeRng(0x53504952); // "SPIR"

  const pink = ctx.createBuffer(2, len, sr);
  const brown = ctx.createBuffer(2, len, sr);
  const crisp = ctx.createBuffer(2, crispLen, sr);

  for (let ch = 0; ch < 2; ch++) {
    // Paul Kellet pink-noise approximation
    const pData = pink.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    seamlessLoop(pData);

    // Warm leaky-integrated brown noise
    const brData = brown.getChannelData(ch);
    let acc = 0;
    for (let i = 0; i < len; i++) {
      const white = rng() * 2 - 1;
      acc = (acc + 0.02 * white) / 1.02;
      brData[i] = Math.max(-1, Math.min(1, acc * 3.1));
    }
    seamlessLoop(brData);

    // Crisp white noise for ember crackles & ice glints
    const cData = crisp.getChannelData(ch);
    for (let i = 0; i < crispLen; i++) {
      cData[i] = rng() * 2 - 1;
    }
  }

  return { pink, brown, crisp };
}

// ------------------------------------------------------------ voice graphs ---

interface BiomeVoice {
  readonly biome: Exclude<SpiraBiome, 'silent'>;
  readonly gain: GainNode;
  readonly nodes: AudioNode[];
  readonly sources: AudioScheduledSourceNode[];
  readonly timers: Set<ReturnType<typeof setTimeout>>;
  fadeStart: number;
  fadeDur: number;
  fadeFrom: number;
  fadeTo: number;
  retiring: boolean;
  disposed: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

interface CrisisVoice {
  biome: SpiraBiome;
  readonly gain: GainNode;
  readonly lowFilter: BiquadFilterNode;
  readonly pulseLfo: OscillatorNode;
  readonly rootOsc: OscillatorNode;
  readonly fifthOsc: OscillatorNode;
  readonly shimmerOscs: readonly OscillatorNode[];
  readonly nodes: AudioNode[];
  readonly sources: AudioScheduledSourceNode[];
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  disposed: boolean;
}

function estimateVoiceLevel(voice: BiomeVoice, now: number): number {
  if (voice.fadeDur <= 0) return voice.fadeTo;
  const t = Math.max(0, Math.min(1, (now - voice.fadeStart) / voice.fadeDur));
  if (voice.fadeTo >= voice.fadeFrom) {
    return voice.fadeFrom + (voice.fadeTo - voice.fadeFrom) * Math.sin(t * Math.PI * 0.5);
  }
  return voice.fadeFrom * Math.cos(t * Math.PI * 0.5);
}

function canSynthesize(ctx: AudioContext | null | undefined): ctx is AudioContext {
  if (!ctx) return false;
  const candidate = ctx as unknown as Record<string, unknown>;
  return (
    typeof candidate['createGain'] === 'function' &&
    typeof candidate['createBiquadFilter'] === 'function' &&
    typeof candidate['createOscillator'] === 'function' &&
    typeof candidate['createBuffer'] === 'function' &&
    typeof candidate['createBufferSource'] === 'function'
  );
}

function safeConnectStereoPan(ctx: AudioContext, source: AudioNode, panValue: number, dest: AudioNode): AudioNode | null {
  if (typeof ctx.createStereoPanner === 'function') {
    try {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, panValue));
      source.connect(panner);
      panner.connect(dest);
      return panner;
    } catch {
      // Fall through to direct connect
    }
  }
  source.connect(dest);
  return null;
}

function safeApplyFadeCurve(
  param: AudioParam,
  now: number,
  durationSec: number,
  curve: Float32Array<ArrayBuffer>,
  fallbackStart: number,
  fallbackEnd: number,
): void {
  try {
    param.cancelScheduledValues(now);
    if (typeof param.setValueCurveAtTime === 'function') {
      param.setValueCurveAtTime(curve, now, durationSec);
      return;
    }
  } catch {
    // Fall back to linear ramp if browser rejects curve scheduling
  }
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(fallbackStart, now);
    param.linearRampToValueAtTime(fallbackEnd, now + durationSec);
  } catch {
    param.value = fallbackEnd;
  }
}

function safeSweepFilter(filter: BiquadFilterNode, now: number, durationSec: number): void {
  const swoopDown = Math.min(0.11, durationSec * 0.22);
  const holdUntil = now + Math.max(swoopDown + 0.04, durationSec * 0.62);
  const recoverEnd = now + durationSec + 0.24;

  try {
    const startFreq = Math.max(60, Math.min(20000, filter.frequency.value || FILTER_OPEN_HZ));
    filter.frequency.cancelScheduledValues(now);
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(FILTER_SLOWMO_HZ, now + swoopDown);
    filter.frequency.setValueAtTime(FILTER_SLOWMO_HZ, holdUntil);
    filter.frequency.exponentialRampToValueAtTime(FILTER_OPEN_HZ, recoverEnd);
  } catch {
    try {
      filter.frequency.value = FILTER_SLOWMO_HZ;
    } catch {
      /* ignore mock errors */
    }
  }

  try {
    const startQ = Math.max(0.1, Math.min(18, filter.Q.value || FILTER_BASE_Q));
    filter.Q.cancelScheduledValues(now);
    filter.Q.setValueAtTime(startQ, now);
    filter.Q.linearRampToValueAtTime(2.6, now + swoopDown);
    filter.Q.linearRampToValueAtTime(3.2, holdUntil + (recoverEnd - holdUntil) * 0.35);
    filter.Q.linearRampToValueAtTime(FILTER_BASE_Q, recoverEnd);
  } catch {
    /* ignore mock errors */
  }
}

/**
 * Pure Web Audio procedural Spira biome soundscape engine.
 */
export class SpiraAmbience {
  private ctx: AudioContext | null = null;
  private destination: AudioNode | null = null;
  private externalFilter: BiquadFilterNode | null = null;
  private ownsMasterGain = true;

  private masterGainNode: GainNode | null = null;
  private slowMoFilter: BiquadFilterNode | null = null;
  private ambienceBus: GainNode | null = null;
  private noiseBank: NoiseBank | null = null;

  private currentBiome: SpiraBiome = 'silent';
  private activeVoice: BiomeVoice | null = null;
  private retiringVoices = new Set<BiomeVoice>();
  private intensity = 0;
  private crisisVoice: CrisisVoice | null = null;

  private baseVolume: number;
  private masterVolume = 1;
  private balance = 1;
  private muted = false;
  private defaultCrossfadeSec: number;
  private disposed = false;
  private stateListenerAttached = false;

  private readonly onContextStateChange = (): void => {
    this.syncContextState();
  };

  constructor(options: SpiraAmbienceOptions = {}) {
    this.baseVolume = clamp01(options.volume ?? DEFAULT_AMBIENCE_VOLUME, DEFAULT_AMBIENCE_VOLUME);
    this.defaultCrossfadeSec = clampFade(options.crossfadeSec, AMBIENCE_CROSSFADE_SEC);
  }

  get biome(): SpiraBiome {
    return this.currentBiome;
  }

  getCurrentBiome(): SpiraBiome {
    return this.currentBiome;
  }

  get battleIntensity(): number {
    return this.intensity;
  }

  get isCrisisActive(): boolean {
    return this.crisisVoice !== null && !this.crisisVoice.disposed && this.intensity > CRISIS_INTENSITY_THRESHOLD;
  }

  get volume(): number {
    return this.baseVolume;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  get isAttached(): boolean {
    return this.ctx !== null && this.ambienceBus !== null;
  }

  get isActive(): boolean {
    return this.activeVoice !== null && !this.activeVoice.disposed && !this.muted && this.effectiveOutputGain() > 0;
  }

  /**
   * Attach to a browser `AudioContext`. Safe to call before the context is running;
   * synthesis begins automatically as soon as `ctx.state === 'running'`.
   */
  attach(ctx: AudioContext | null | undefined, destination?: AudioNode | null, options: SpiraAmbienceAttachOptions = {}): boolean {
    if (this.disposed) this.disposed = false;
    if (!canSynthesize(ctx)) return false;
    if (this.ctx === ctx && this.ambienceBus) {
      this.externalFilter = options.externalFilter ?? this.externalFilter;
      this.syncContextState();
      return true;
    }

    this.detachContext();
    this.ctx = ctx;
    this.destination = destination ?? ctx.destination;
    this.externalFilter = options.externalFilter ?? null;
    this.ownsMasterGain = options.ownsMasterGain ?? true;

    try {
      const bus = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = FILTER_OPEN_HZ;
      filter.Q.value = FILTER_BASE_Q;

      const outGain = ctx.createGain();
      outGain.gain.value = this.effectiveOutputGain();

      bus.connect(filter);
      filter.connect(outGain);
      outGain.connect(this.destination);

      this.ambienceBus = bus;
      this.slowMoFilter = filter;
      this.masterGainNode = outGain;
      this.noiseBank = buildNoiseBank(ctx);

      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', this.onContextStateChange);
        this.stateListenerAttached = true;
      }

      this.syncContextState();
      return true;
    } catch {
      this.detachContext();
      return false;
    }
  }

  /**
   * Start any queued biome (and active Boss Crisis Tension Layer) once the
   * browser `AudioContext` transitions to `'running'`.
   * Safe to call repeatedly after user gestures.
   */
  syncContextState(): void {
    if (this.disposed || !this.ctx || !this.ambienceBus) return;
    if (this.ctx.state !== 'running') return;
    if (this.currentBiome !== 'silent' && (!this.activeVoice || this.activeVoice.biome !== this.currentBiome)) {
      this.crossfadeToActive(this.currentBiome, this.defaultCrossfadeSec);
      dispatchAmbienceChange(this.currentBiome);
    }
    if (this.intensity > CRISIS_INTENSITY_THRESHOLD) {
      this.applyBattleIntensity(BATTLE_INTENSITY_RAMP_SEC);
    }
  }

  /**
   * Smoothly equal-power crossfade to the requested Spira biome.
   * Safe to call in headless/Node environments or before audio unlock.
   */
  setBiome(biome: SpiraBiome, fadeSec = this.defaultCrossfadeSec): void {
    const next: SpiraBiome = isSpiraBiome(biome) ? biome : 'silent';
    const dur = clampFade(fadeSec, this.defaultCrossfadeSec);
    if (next === this.currentBiome) {
      // If context unlocked after this biome was queued, make sure it starts now.
      if (next !== 'silent' && !this.activeVoice) this.syncContextState();
      return;
    }
    this.currentBiome = next;
    dispatchAmbienceChange(next);
    if (this.disposed || !this.ctx || !this.ambienceBus) return;
    if (this.ctx.state !== 'running') {
      // While locked/suspended, drop any stale voices silently and wait for unlock.
      if (next === 'silent') this.stopAllVoicesImmediate();
      return;
    }
    this.crossfadeToActive(next, dur);
    if (this.crisisVoice && !this.crisisVoice.disposed) {
      this.retuneCrisisVoice(this.crisisVoice, next, this.ctx.currentTime, dur);
    }
  }

  /** Convenience helper matching `AudioManager.playMusic(trackKey)` mapping. */
  setBiomeForTrack(trackKey: string | null | undefined, fadeSec = this.defaultCrossfadeSec): SpiraBiome {
    const mapped = biomeForTrack(trackKey);
    this.setBiome(mapped, fadeSec);
    return mapped;
  }

  setVolume(value: number): void {
    this.baseVolume = clamp01(value, this.baseVolume);
    this.applyOutputGain();
  }

  setMasterVolume(value: number): void {
    this.masterVolume = clamp01(value, this.masterVolume);
    this.applyOutputGain();
  }

  /** Optional SFX/music balance multiplier in [0, 1] pushed by `AudioManager`. */
  setBalance(value: number): void {
    this.balance = clamp01(value, this.balance);
    this.applyOutputGain();
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyOutputGain();
  }

  /**
   * Adaptive Multi-Layer Boss Crisis Battle Tension (`0..1`).
   *
   * Smoothly ramps over ~1.5s. Above `0.15`, brings in a warm filtered low-end
   * rhythmic pulse and dramatic high harmonic string/choir shimmer tuned to the
   * active biome key, capped cleanly so it enriches the score without clipping
   * or drowning melody. Completely safe no-op in headless/Node environments.
   */
  setBattleIntensity(level: number, rampSec = BATTLE_INTENSITY_RAMP_SEC): void {
    const clamped = clamp01(level, this.intensity);
    this.intensity = clamped;
    const dur = clampFade(rampSec, BATTLE_INTENSITY_RAMP_SEC);
    if (this.disposed || !this.ctx || !this.ambienceBus) return;
    if (this.ctx.state !== 'running') {
      if (clamped <= CRISIS_INTENSITY_THRESHOLD) this.disposeCrisisVoiceImmediate();
      return;
    }
    this.applyBattleIntensity(dur);
  }

  /**
   * Trigger a lush, musical 1.4s crystalline harmonic shimmer swell tuned to
   * the active biome key during Overdrives, Aeon Summons, or Victory moments.
   * Completely safe no-op when headless, muted, or locked.
   */
  pulseHeroicSting(kind: HeroicStingKind = 'overdrive'): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ctx;
    const dest = this.destination;
    if (!ctx || !dest || ctx.state !== 'running') return;
    const safeKind: HeroicStingKind =
      kind === 'summon' || kind === 'victory' || kind === 'overdrive' || kind === 'phase-shift'
        ? kind
        : 'overdrive';
    this.triggerHeroicSting(ctx, dest, ctx.currentTime, safeKind);
  }

  /**
   * Cinematic Bullet-Time Audio Pulse:
   * triggers a deep sub-bass impact thump + smooth low-pass swoop down to ~420 Hz
   * and resonant sweep back open as slow-motion recovers.
   */
  pulseSlowMo(durationMs = 650): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const rawMs = typeof durationMs === 'number' && Number.isFinite(durationMs) ? durationMs : 650;
    const clampedMs = Math.max(120, Math.min(4000, rawMs));
    const durSec = clampedMs / 1000;
    const now = ctx.currentTime;

    if (this.slowMoFilter) safeSweepFilter(this.slowMoFilter, now, durSec);
    if (this.externalFilter) safeSweepFilter(this.externalFilter, now, durSec);

    // Deep sub-bass impact thump + subtle time-dilation downward shimmer
    this.triggerSlowMoImpact(ctx, now, durSec);
  }

  dispose(): void {
    const hadBiome = this.currentBiome !== 'silent';
    this.disposed = true;
    this.currentBiome = 'silent';
    this.intensity = 0;
    this.disposeCrisisVoiceImmediate();
    this.stopAllVoicesImmediate();
    this.detachContext();
    if (hadBiome) dispatchAmbienceChange('silent');
  }

  // ------------------------------------------------------------- internals ---

  private effectiveOutputGain(): number {
    if (this.muted) return 0;
    const masterScale = this.ownsMasterGain ? this.masterVolume : 1;
    return Math.max(0, Math.min(1, this.baseVolume * this.balance * masterScale));
  }

  private applyOutputGain(): void {
    const ctx = this.ctx;
    const node = this.masterGainNode;
    if (!ctx || !node) return;
    const target = this.effectiveOutputGain();
    try {
      const now = ctx.currentTime;
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(node.gain.value, now);
      node.gain.linearRampToValueAtTime(target, now + 0.04);
    } catch {
      node.gain.value = target;
    }
  }

  private detachContext(): void {
    this.disposeCrisisVoiceImmediate();
    this.stopAllVoicesImmediate();
    if (this.ctx && this.stateListenerAttached && typeof this.ctx.removeEventListener === 'function') {
      try {
        this.ctx.removeEventListener('statechange', this.onContextStateChange);
      } catch {
        /* ignore */
      }
    }
    this.stateListenerAttached = false;
    try {
      this.ambienceBus?.disconnect();
      this.slowMoFilter?.disconnect();
      this.masterGainNode?.disconnect();
    } catch {
      /* ignore */
    }
    this.ambienceBus = null;
    this.slowMoFilter = null;
    this.masterGainNode = null;
    this.externalFilter = null;
    this.destination = null;
    this.noiseBank = null;
    this.ctx = null;
  }

  private crossfadeToActive(biome: SpiraBiome, fadeSec: number): void {
    const ctx = this.ctx;
    const bus = this.ambienceBus;
    const bank = this.noiseBank;
    if (!ctx || !bus || !bank) return;

    const now = ctx.currentTime;
    if (this.activeVoice) {
      this.retireVoice(this.activeVoice, now, fadeSec);
      this.activeVoice = null;
    }

    // Cap concurrent retiring voices on rapid switching to prevent node buildup.
    while (this.retiringVoices.size > MAX_RETIRING_VOICES) {
      const oldest = this.retiringVoices.values().next().value as BiomeVoice | undefined;
      if (!oldest) break;
      this.disposeVoice(oldest);
    }

    if (biome === 'silent') return;

    try {
      const voice = this.buildBiomeVoice(ctx, bus, bank, biome, now, fadeSec);
      this.activeVoice = voice;
    } catch {
      this.activeVoice = null;
    }
  }

  private retireVoice(voice: BiomeVoice, now: number, fadeSec: number): void {
    if (voice.disposed) return;
    voice.retiring = true;
    for (const timer of voice.timers) clearTimeout(timer);
    voice.timers.clear();

    const currentLevel = estimateVoiceLevel(voice, now);
    if (currentLevel < 0.002) {
      this.disposeVoice(voice);
      return;
    }

    voice.fadeStart = now;
    voice.fadeDur = fadeSec;
    voice.fadeFrom = currentLevel;
    voice.fadeTo = 0;

    const curve = equalPowerFadeOut(currentLevel);
    safeApplyFadeCurve(voice.gain.gain, now, fadeSec, curve, currentLevel, 0);

    this.retiringVoices.add(voice);
    if (voice.cleanupTimer) clearTimeout(voice.cleanupTimer);
    voice.cleanupTimer = setTimeout(() => {
      this.disposeVoice(voice);
    }, Math.ceil((fadeSec + 0.12) * 1000));
  }

  private disposeVoice(voice: BiomeVoice): void {
    if (voice.disposed) return;
    voice.disposed = true;
    voice.retiring = true;
    if (voice.cleanupTimer) {
      clearTimeout(voice.cleanupTimer);
      voice.cleanupTimer = null;
    }
    for (const timer of voice.timers) clearTimeout(timer);
    voice.timers.clear();
    for (const src of voice.sources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect();
      } catch {
        /* ignore */
      }
    }
    for (const node of voice.nodes) {
      try {
        node.disconnect();
      } catch {
        /* ignore */
      }
    }
    try {
      voice.gain.disconnect();
    } catch {
      /* ignore */
    }
    this.retiringVoices.delete(voice);
    if (this.activeVoice === voice) this.activeVoice = null;
  }

  private stopAllVoicesImmediate(): void {
    if (this.activeVoice) {
      this.disposeVoice(this.activeVoice);
      this.activeVoice = null;
    }
    for (const voice of Array.from(this.retiringVoices)) {
      this.disposeVoice(voice);
    }
    this.retiringVoices.clear();
  }

  private triggerSlowMoImpact(ctx: AudioContext, now: number, durSec: number): void {
    const dest = this.destination;
    if (!dest) return;
    const masterScale = this.ownsMasterGain ? this.masterVolume : 1;
    const impactLevel = Math.max(0.06, Math.min(0.42, 0.34 * Math.max(0.45, this.balance) * masterScale));
    if (impactLevel <= 0.001) return;

    try {
      // Sub-bass body drop (118 Hz -> 30 Hz)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(118, now);
      subOsc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.38);

      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(impactLevel, now + 0.012);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

      subOsc.connect(subGain);
      subGain.connect(dest);
      subOsc.onended = () => {
        try {
          subOsc.disconnect();
          subGain.disconnect();
        } catch {
          /* ignore */
        }
      };
      subOsc.start(now);
      subOsc.stop(now + 0.46);

      // Warm chest-punch harmonic (triangle through lowpass) for small speakers
      const punchOsc = ctx.createOscillator();
      punchOsc.type = 'triangle';
      punchOsc.frequency.setValueAtTime(185, now);
      punchOsc.frequency.exponentialRampToValueAtTime(58, now + 0.11);

      const punchLp = ctx.createBiquadFilter();
      punchLp.type = 'lowpass';
      punchLp.frequency.value = 270;

      const punchGain = ctx.createGain();
      punchGain.gain.setValueAtTime(0.0001, now);
      punchGain.gain.linearRampToValueAtTime(impactLevel * 0.48, now + 0.008);
      punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      punchOsc.connect(punchLp);
      punchLp.connect(punchGain);
      punchGain.connect(dest);
      punchOsc.onended = () => {
        try {
          punchOsc.disconnect();
          punchLp.disconnect();
          punchGain.disconnect();
        } catch {
          /* ignore */
        }
      };
      punchOsc.start(now);
      punchOsc.stop(now + 0.18);

      // Subtle downward crystalline time-dilation shimmer into the ambience bus
      if (this.ambienceBus) {
        const warpOsc = ctx.createOscillator();
        warpOsc.type = 'sine';
        const warpDur = Math.min(0.9, Math.max(0.22, durSec * 0.55));
        warpOsc.frequency.setValueAtTime(528, now);
        warpOsc.frequency.exponentialRampToValueAtTime(220, now + warpDur);

        const warpGain = ctx.createGain();
        warpGain.gain.setValueAtTime(0.0001, now);
        warpGain.gain.linearRampToValueAtTime(0.14, now + 0.03);
        warpGain.gain.exponentialRampToValueAtTime(0.0001, now + warpDur);

        warpOsc.connect(warpGain);
        warpGain.connect(this.ambienceBus);
        warpOsc.onended = () => {
          try {
            warpOsc.disconnect();
            warpGain.disconnect();
          } catch {
            /* ignore */
          }
        };
        warpOsc.start(now);
        warpOsc.stop(now + warpDur + 0.02);
      }
    } catch {
      /* never throw on partial mocks */
    }
  }

  // ----------------------------------------- adaptive crisis & heroic stings ---

  private applyBattleIntensity(rampSec: number): void {
    const ctx = this.ctx;
    const targetBus = this.slowMoFilter ?? this.ambienceBus;
    if (!ctx || !targetBus) return;

    const now = ctx.currentTime;
    if (this.intensity <= CRISIS_INTENSITY_THRESHOLD) {
      const voice = this.crisisVoice;
      if (!voice || voice.disposed) return;
      if (voice.cleanupTimer) {
        clearTimeout(voice.cleanupTimer);
        voice.cleanupTimer = null;
      }
      try {
        const cur = Math.max(0, Math.min(MAX_CRISIS_BUS_GAIN, voice.gain.gain.value || 0));
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(cur, now);
        voice.gain.gain.linearRampToValueAtTime(0, now + rampSec);
      } catch {
        voice.gain.gain.value = 0;
      }
      voice.cleanupTimer = setTimeout(() => {
        if (this.crisisVoice === voice && this.intensity <= CRISIS_INTENSITY_THRESHOLD) {
          this.disposeCrisisVoiceImmediate();
        }
      }, Math.ceil((rampSec + 0.14) * 1000));
      return;
    }

    let voice = this.crisisVoice;
    if (!voice || voice.disposed) {
      try {
        voice = this.buildCrisisVoice(ctx, targetBus, this.currentBiome, now);
        this.crisisVoice = voice;
      } catch {
        this.crisisVoice = null;
        return;
      }
    } else if (voice.cleanupTimer) {
      clearTimeout(voice.cleanupTimer);
      voice.cleanupTimer = null;
    }

    if (voice.biome !== this.currentBiome) {
      this.retuneCrisisVoice(voice, this.currentBiome, now, Math.min(rampSec, 1.2));
    }

    const norm = Math.max(
      0,
      Math.min(1, (this.intensity - CRISIS_INTENSITY_THRESHOLD) / (1 - CRISIS_INTENSITY_THRESHOLD)),
    );
    const targetGain = Math.min(MAX_CRISIS_BUS_GAIN, 0.08 + Math.pow(norm, 1.15) * (MAX_CRISIS_BUS_GAIN - 0.08));
    const targetPulseHz = 1.8 + norm * 1.05;
    const targetCutoffHz = 165 + norm * 80;

    try {
      const curGain = Math.max(0, Math.min(MAX_CRISIS_BUS_GAIN, voice.gain.gain.value || 0));
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(curGain, now);
      voice.gain.gain.linearRampToValueAtTime(targetGain, now + rampSec);
    } catch {
      voice.gain.gain.value = targetGain;
    }

    try {
      const curRate = Math.max(0.2, Math.min(10, voice.pulseLfo.frequency.value || 1.8));
      voice.pulseLfo.frequency.cancelScheduledValues(now);
      voice.pulseLfo.frequency.setValueAtTime(curRate, now);
      voice.pulseLfo.frequency.linearRampToValueAtTime(targetPulseHz, now + rampSec);
    } catch {
      voice.pulseLfo.frequency.value = targetPulseHz;
    }

    try {
      const curCut = Math.max(80, Math.min(1000, voice.lowFilter.frequency.value || 165));
      voice.lowFilter.frequency.cancelScheduledValues(now);
      voice.lowFilter.frequency.setValueAtTime(curCut, now);
      voice.lowFilter.frequency.linearRampToValueAtTime(targetCutoffHz, now + rampSec);
    } catch {
      voice.lowFilter.frequency.value = targetCutoffHz;
    }
  }

  private buildCrisisVoice(
    ctx: AudioContext,
    dest: AudioNode,
    biome: SpiraBiome,
    now: number,
  ): CrisisVoice {
    const harmony = BIOME_HARMONY[biome] ?? BIOME_HARMONY.zanarkand;
    const nodes: AudioNode[] = [];
    const sources: AudioScheduledSourceNode[] = [];

    const busGain = ctx.createGain();
    busGain.gain.value = 0;
    busGain.connect(dest);
    nodes.push(busGain);

    // Sub-layer A: Warm filtered low-end rhythmic pulse (root sine + soft fifth triangle)
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 165;
    lowFilter.Q.value = 1.15;

    const pulseGain = ctx.createGain();
    pulseGain.gain.value = 0.24;

    lowFilter.connect(pulseGain);
    pulseGain.connect(busGain);
    nodes.push(lowFilter, pulseGain);

    const rootOsc = ctx.createOscillator();
    rootOsc.type = 'sine';
    rootOsc.frequency.value = harmony.rootHz;
    const rootGain = ctx.createGain();
    rootGain.gain.value = 0.62;
    rootOsc.connect(rootGain);
    rootGain.connect(lowFilter);
    sources.push(rootOsc);
    nodes.push(rootGain);

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = 'triangle';
    fifthOsc.frequency.value = harmony.rootHz * 1.5;
    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.26;
    fifthOsc.connect(fifthGain);
    fifthGain.connect(lowFilter);
    sources.push(fifthOsc);
    nodes.push(fifthGain);

    // Smooth orchestral pulse LFO keeping pulseGain strictly positive [0.10 .. 0.38]
    const pulseLfo = ctx.createOscillator();
    pulseLfo.type = 'sine';
    pulseLfo.frequency.value = 1.8;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.13;
    pulseLfo.connect(pulseDepth);
    pulseDepth.connect(pulseGain.gain);
    sources.push(pulseLfo);
    nodes.push(pulseDepth);

    // Sub-layer B: Dramatic high harmonic string/choir shimmer tuned to active biome key
    const shimmerBus = ctx.createGain();
    shimmerBus.gain.value = 0.22;

    const formantBp = ctx.createBiquadFilter();
    formantBp.type = 'bandpass';
    formantBp.frequency.value = 980;
    formantBp.Q.value = 1.35;

    const shimmerLp = ctx.createBiquadFilter();
    shimmerLp.type = 'lowpass';
    shimmerLp.frequency.value = 2800;
    shimmerLp.Q.value = 0.8;

    shimmerBus.connect(formantBp);
    shimmerBus.connect(shimmerLp);
    formantBp.connect(busGain);
    shimmerLp.connect(busGain);
    nodes.push(shimmerBus, formantBp, shimmerLp);

    const chorusLfo = ctx.createOscillator();
    chorusLfo.type = 'sine';
    chorusLfo.frequency.value = 0.19;
    sources.push(chorusLfo);

    const shimmerOscs: OscillatorNode[] = [];
    const shimmerPans = [-0.36, 0.0, 0.36] as const;
    const shimmerLevels = [0.24, 0.2, 0.16] as const;
    harmony.shimmerHz.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = hz;

      const oscGain = ctx.createGain();
      oscGain.gain.value = shimmerLevels[idx]!;
      osc.connect(oscGain);
      const panner = safeConnectStereoPan(ctx, oscGain, shimmerPans[idx]!, shimmerBus);
      if (panner) nodes.push(panner);
      nodes.push(oscGain);

      if (osc.detune) {
        const detuneDepth = ctx.createGain();
        detuneDepth.gain.value = idx % 2 === 0 ? 5.5 : -4.8;
        chorusLfo.connect(detuneDepth);
        detuneDepth.connect(osc.detune);
        nodes.push(detuneDepth);
      }

      shimmerOscs.push(osc);
      sources.push(osc);
    });

    for (const src of sources) src.start(now);

    return {
      biome,
      gain: busGain,
      lowFilter,
      pulseLfo,
      rootOsc,
      fifthOsc,
      shimmerOscs,
      nodes,
      sources,
      cleanupTimer: null,
      disposed: false,
    };
  }

  private retuneCrisisVoice(voice: CrisisVoice, biome: SpiraBiome, now: number, glideSec: number): void {
    const harmony = BIOME_HARMONY[biome] ?? BIOME_HARMONY.zanarkand;
    voice.biome = biome;
    const rampParam = (param: AudioParam, targetHz: number): void => {
      try {
        const cur = Math.max(20, Math.min(18000, param.value || targetHz));
        param.cancelScheduledValues(now);
        param.setValueAtTime(cur, now);
        param.exponentialRampToValueAtTime(Math.max(20, targetHz), now + glideSec);
      } catch {
        param.value = targetHz;
      }
    };
    rampParam(voice.rootOsc.frequency, harmony.rootHz);
    rampParam(voice.fifthOsc.frequency, harmony.rootHz * 1.5);
    voice.shimmerOscs.forEach((osc, idx) => {
      const hz = harmony.shimmerHz[idx];
      if (hz) rampParam(osc.frequency, hz);
    });
  }

  private disposeCrisisVoiceImmediate(): void {
    const voice = this.crisisVoice;
    if (!voice) return;
    this.crisisVoice = null;
    if (voice.disposed) return;
    voice.disposed = true;
    if (voice.cleanupTimer) {
      clearTimeout(voice.cleanupTimer);
      voice.cleanupTimer = null;
    }
    for (const src of voice.sources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect();
      } catch {
        /* ignore */
      }
    }
    for (const node of voice.nodes) {
      try {
        node.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  private triggerHeroicSting(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    kind: HeroicStingKind,
  ): void {
    const masterScale = this.ownsMasterGain ? this.masterVolume : 1;
    const stingLevel = Math.max(0.05, Math.min(0.24, 0.18 * Math.max(0.45, this.balance) * masterScale));
    if (stingLevel <= 0.001) return;

    const harmony = BIOME_HARMONY[this.currentBiome] ?? BIOME_HARMONY.zanarkand;
    const notes =
      kind === 'summon'
        ? harmony.summonHz
        : kind === 'victory'
          ? harmony.victoryHz
          : kind === 'phase-shift'
            ? harmony.phaseShiftHz
            : harmony.overdriveHz;
    const staggerSec =
      kind === 'phase-shift' ? 0.09 : kind === 'summon' ? 0.085 : kind === 'victory' ? 0.065 : 0.055;
    const attackSec = kind === 'phase-shift' ? 0.16 : kind === 'summon' ? 0.11 : 0.065;
    const totalDur = HEROIC_STING_DURATION_SEC;
    const pans = [-0.46, -0.14, 0.2, 0.48] as const;

    try {
      const stingLp = ctx.createBiquadFilter();
      stingLp.type = 'lowpass';
      stingLp.frequency.setValueAtTime(
        kind === 'phase-shift' ? 3800 : kind === 'summon' ? 4800 : 6200,
        now,
      );
      stingLp.Q.value = 0.7;

      const stingBus = ctx.createGain();
      stingBus.gain.setValueAtTime(0.0001, now);
      stingBus.gain.linearRampToValueAtTime(stingLevel, now + attackSec);
      stingBus.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

      stingLp.connect(stingBus);
      stingBus.connect(dest);

      let remainingVoices = notes.length;
      const cleanupBus = (): void => {
        remainingVoices--;
        if (remainingVoices <= 0) {
          try {
            stingLp.disconnect();
            stingBus.disconnect();
          } catch {
            /* ignore */
          }
        }
      };

      notes.forEach((hz, idx) => {
        const startAt = now + idx * staggerSec;
        const voiceDur = Math.max(0.45, totalDur - idx * staggerSec);

        const osc = ctx.createOscillator();
        osc.type =
          (idx <= 1 && kind === 'phase-shift') || (idx === 0 && kind === 'summon')
            ? 'triangle'
            : 'sine';
        osc.frequency.setValueAtTime(hz, startAt);

        // Subtle crystalline octave sparkle harmonic
        const sparkle = ctx.createOscillator();
        sparkle.type = 'sine';
        sparkle.frequency.setValueAtTime(hz * 2.002, startAt);

        const sparkleGain = ctx.createGain();
        sparkleGain.gain.value = kind === 'phase-shift' ? 0.2 : kind === 'summon' ? 0.22 : 0.3;

        const env = ctx.createGain();
        const peak = 0.42 - idx * 0.05;
        env.gain.setValueAtTime(0.0001, startAt);
        env.gain.linearRampToValueAtTime(peak, startAt + attackSec);
        env.gain.exponentialRampToValueAtTime(0.0001, startAt + voiceDur);

        osc.connect(env);
        sparkle.connect(sparkleGain);
        sparkleGain.connect(env);

        const panner = safeConnectStereoPan(ctx, env, pans[idx]!, stingLp);
        const stopAt = startAt + voiceDur + 0.03;

        osc.onended = () => {
          try {
            osc.disconnect();
            sparkle.disconnect();
            sparkleGain.disconnect();
            env.disconnect();
            panner?.disconnect();
          } catch {
            /* ignore */
          }
          cleanupBus();
        };

        osc.start(startAt);
        sparkle.start(startAt);
        osc.stop(stopAt);
        sparkle.stop(stopAt);
      });
    } catch {
      /* never throw on partial mocks */
    }
  }

  // ------------------------------------------------------- biome synthesis ---

  private buildBiomeVoice(
    ctx: AudioContext,
    bus: GainNode,
    bank: NoiseBank,
    biome: Exclude<SpiraBiome, 'silent'>,
    now: number,
    fadeSec: number,
  ): BiomeVoice {
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0;
    voiceGain.connect(bus);

    const voice: BiomeVoice = {
      biome,
      gain: voiceGain,
      nodes: [],
      sources: [],
      timers: new Set(),
      fadeStart: now,
      fadeDur: fadeSec,
      fadeFrom: 0,
      fadeTo: 1,
      retiring: false,
      disposed: false,
      cleanupTimer: null,
    };

    safeApplyFadeCurve(voiceGain.gain, now, fadeSec, FADE_IN_CURVE, 0, 1);

    switch (biome) {
      case 'campfire':
        this.populateCampfire(ctx, bank, voice, now);
        break;
      case 'kilika':
        this.populateKilika(ctx, bank, voice, now);
        break;
      case 'macalania':
        this.populateMacalania(ctx, bank, voice, now);
        break;
      case 'fahrenheit':
        this.populateFahrenheit(ctx, bank, voice, now);
        break;
      case 'gagazet':
        this.populateGagazet(ctx, bank, voice, now);
        break;
      case 'zanarkand':
        this.populateZanarkand(ctx, bank, voice, now);
        break;
      case 'dreams-end':
        this.populateDreamsEnd(ctx, bank, voice, now);
        break;
      case 'bevelle':
        this.populateBevelle(ctx, bank, voice, now);
        break;
    }

    return voice;
  }

  private addNoiseLoop(
    ctx: AudioContext,
    voice: BiomeVoice,
    buffer: AudioBuffer,
    filterType: BiquadFilterType,
    freqHz: number,
    q: number,
    level: number,
    now: number,
    lfo?: { rateHz: number; freqDepthHz?: number; gainDepth?: number },
  ): { filter: BiquadFilterNode; gain: GainNode } {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freqHz;
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.value = level;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(voice.gain);

    voice.sources.push(src);
    voice.nodes.push(filter, gain);

    if (lfo) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = lfo.rateHz;
      if (lfo.freqDepthHz) {
        const modGain = ctx.createGain();
        modGain.gain.value = lfo.freqDepthHz;
        osc.connect(modGain);
        modGain.connect(filter.frequency);
        voice.nodes.push(modGain);
      }
      if (lfo.gainDepth) {
        const modGain = ctx.createGain();
        modGain.gain.value = lfo.gainDepth;
        osc.connect(modGain);
        modGain.connect(gain.gain);
        voice.nodes.push(modGain);
      }
      voice.sources.push(osc);
      osc.start(now);
    }

    src.start(now);
    return { filter, gain };
  }

  private addDroneOsc(
    ctx: AudioContext,
    voice: BiomeVoice,
    type: OscillatorType,
    freqHz: number,
    level: number,
    now: number,
    target: AudioNode,
    lfo?: { rateHz: number; gainDepth?: number; detuneDepth?: number },
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freqHz;

    const gain = ctx.createGain();
    gain.gain.value = level;

    osc.connect(gain);
    gain.connect(target);
    voice.sources.push(osc);
    voice.nodes.push(gain);

    if (lfo) {
      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.value = lfo.rateHz;
      if (lfo.gainDepth) {
        const mg = ctx.createGain();
        mg.gain.value = lfo.gainDepth;
        mod.connect(mg);
        mg.connect(gain.gain);
        voice.nodes.push(mg);
      }
      if (lfo.detuneDepth && osc.detune) {
        const dg = ctx.createGain();
        dg.gain.value = lfo.detuneDepth;
        mod.connect(dg);
        dg.connect(osc.detune);
        voice.nodes.push(dg);
      }
      voice.sources.push(mod);
      mod.start(now);
    }

    osc.start(now);
  }

  private scheduleRecurring(
    voice: BiomeVoice,
    minMs: number,
    maxMs: number,
    fire: (ctx: AudioContext, now: number) => void,
  ): void {
    const step = (): void => {
      if (voice.disposed || voice.retiring || this.disposed) return;
      const delay = minMs + Math.random() * Math.max(10, maxMs - minMs);
      const timer = setTimeout(() => {
        voice.timers.delete(timer);
        if (voice.disposed || voice.retiring || this.disposed) return;
        const ctx = this.ctx;
        if (ctx && ctx.state === 'running' && !this.muted) {
          try {
            fire(ctx, ctx.currentTime);
          } catch {
            /* keep scheduler resilient */
          }
        }
        step();
      }, delay);
      voice.timers.add(timer);
    };
    step();
  }

  private spawnCrystalTone(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    freqHz: number,
    overtoneRatio: number,
    level: number,
    attackSec: number,
    decaySec: number,
    pan: number,
  ): void {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(level, now + attackSec);
    env.gain.exponentialRampToValueAtTime(0.0001, now + attackSec + decaySec);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freqHz, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freqHz * overtoneRatio, now);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.28;

    osc1.connect(env);
    osc2.connect(overGain);
    overGain.connect(env);

    const panner = safeConnectStereoPan(ctx, env, pan, dest);
    const stopAt = now + attackSec + decaySec + 0.05;
    osc1.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        overGain.disconnect();
        env.disconnect();
        panner?.disconnect();
      } catch {
        /* ignore */
      }
    };
    osc1.start(now);
    osc2.start(now);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  /**
   * 1. 'campfire' (Zanarkand Ruins Title):
   *    Warm crackling wood/ember pops + soft hearth low warmth + gentle twilight
   *    desert breeze + delicate harmonic pentatonic crystal pyrefly chimes.
   */
  private populateCampfire(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Soft hearth low warmth
    this.addNoiseLoop(ctx, voice, bank.brown, 'lowpass', 165, 0.85, 0.62, now, {
      rateHz: 0.43,
      freqDepthHz: 42,
      gainDepth: 0.14,
    });
    // Gentle twilight desert breeze over the ruins
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 360, 1.15, 0.34, now, {
      rateHz: 0.11,
      freqDepthHz: 115,
      gainDepth: 0.08,
    });
    // Subtle secondary fire-body crackle shimmer
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 920, 1.8, 0.09, now, {
      rateHz: 0.85,
      freqDepthHz: 240,
      gainDepth: 0.04,
    });

    // Organic crackling wood & ember pops
    this.scheduleRecurring(voice, 130, 520, (c, t) => {
      const burst = c.createBufferSource();
      burst.buffer = bank.crisp;
      const crispDur = typeof bank.crisp.duration === 'number' && Number.isFinite(bank.crisp.duration) ? bank.crisp.duration : IMPULSE_DURATION_SEC;
      const offset = Math.random() * Math.max(0.05, crispDur - 0.1);
      const isDeepSnap = Math.random() < 0.22;
      const dur = isDeepSnap ? 0.022 + Math.random() * 0.025 : 0.008 + Math.random() * 0.018;

      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isDeepSnap ? 520 + Math.random() * 520 : 1650 + Math.random() * 3100;
      bp.Q.value = isDeepSnap ? 2.4 : 4.2 + Math.random() * 3.5;

      const g = c.createGain();
      const peak = (isDeepSnap ? 0.36 : 0.28) * (0.45 + Math.random() * 0.75);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      burst.connect(bp);
      bp.connect(g);
      const panner = safeConnectStereoPan(c, g, (Math.random() - 0.5) * 0.7, voice.gain);
      burst.onended = () => {
        try {
          burst.disconnect();
          bp.disconnect();
          g.disconnect();
          panner?.disconnect();
        } catch {
          /* ignore */
        }
      };
      burst.start(t, offset, dur + 0.02);
    });

    // Delicate A-minor pentatonic crystal pyrefly chimes
    const pyreflyNotes = [880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
    this.scheduleRecurring(voice, 2400, 5200, (c, t) => {
      const freq = pyreflyNotes[Math.floor(Math.random() * pyreflyNotes.length)]!;
      const pan = (Math.random() - 0.5) * 1.3;
      this.spawnCrystalTone(c, voice.gain, t, freq, 2.003, 0.065 + Math.random() * 0.035, 0.09, 2.4 + Math.random() * 1.1, pan);
    });
  }

  /**
   * 1b. 'kilika' (Kilika Bay · Moonlit Tide):
   *     Gentle rhythmic lapping ocean surf waves via slow LFO-modulated filtered
   *     pink/brown noise + soft nocturnal coastal breeze + delicate distant temple
   *     wind-chime harmonic shimmer.
   */
  private populateKilika(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Deep rolling moonlit bay ocean swell (~8s tidal breathing cycle)
    this.addNoiseLoop(ctx, voice, bank.brown, 'lowpass', 210, 0.78, 0.56, now, {
      rateHz: 0.125,
      freqDepthHz: 95,
      gainDepth: 0.22,
    });
    // Rhythmic lapping coastal surf foam washing across the pilings
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 620, 1.15, 0.28, now, {
      rateHz: 0.14,
      freqDepthHz: 250,
      gainDepth: 0.12,
    });
    // Soft nocturnal coastal breeze drifting past Kilika boardwalk & torii banners
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 1480, 1.65, 0.11, now, {
      rateHz: 0.085,
      freqDepthHz: 310,
      gainDepth: 0.04,
    });

    // Periodic gentle shoreline wave lap crests with slow stereo drift
    this.scheduleRecurring(voice, 3800, 7200, (c, t) => {
      const src = c.createBufferSource();
      src.buffer = bank.pink;
      src.loop = true;

      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.1;
      bp.frequency.setValueAtTime(280, t);
      bp.frequency.exponentialRampToValueAtTime(840, t + 1.15);
      bp.frequency.exponentialRampToValueAtTime(240, t + 2.7);

      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 1.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);

      src.connect(bp);
      bp.connect(g);
      const panner = safeConnectStereoPan(c, g, (Math.random() - 0.5) * 1.1, voice.gain);
      src.onended = () => {
        try {
          src.disconnect();
          bp.disconnect();
          g.disconnect();
          panner?.disconnect();
        } catch {
          /* ignore */
        }
      };
      src.start(t);
      src.stop(t + 2.85);
    });

    // Delicate distant Kilika temple wind-chime harmonic shimmer (E-minor / G-major pentatonic)
    const templeChimes = [587.33, 659.25, 783.99, 987.77, 1174.66, 1318.51];
    this.scheduleRecurring(voice, 2600, 5800, (c, t) => {
      const idx = Math.floor(Math.random() * templeChimes.length);
      const freq = templeChimes[idx]!;
      const pan = (Math.random() - 0.5) * 1.35;
      this.spawnCrystalTone(c, voice.gain, t, freq, 2.502, 0.052 + Math.random() * 0.026, 0.045, 2.6 + Math.random() * 1.2, pan);
      if (Math.random() < 0.35) {
        const companion = templeChimes[(idx + 2) % templeChimes.length]!;
        this.spawnCrystalTone(c, voice.gain, t + 0.19, companion, 2.502, 0.036, 0.05, 2.3, -pan * 0.55);
      }
    });
  }

  /**
   * 2. 'macalania' (Frozen Lake Macalania):
   *    Crystalline glacial wind + shimmering glassy high-harmonic ice-bell resonances.
   */
  private populateMacalania(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Low glacial wind sheet
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 410, 1.8, 0.44, now, {
      rateHz: 0.08,
      freqDepthHz: 145,
      gainDepth: 0.11,
    });
    // High frost-glitter air shimmer
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 2150, 2.8, 0.18, now, {
      rateHz: 0.14,
      freqDepthHz: 480,
      gainDepth: 0.06,
    });

    // Ethereal frozen aurora pad (F# minor open fifth + ninth)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1350;
    padFilter.Q.value = 1.2;
    padFilter.connect(voice.gain);
    voice.nodes.push(padFilter);

    this.addDroneOsc(ctx, voice, 'sine', 369.99, 0.075, now, padFilter, { rateHz: 0.07, gainDepth: 0.025 });
    this.addDroneOsc(ctx, voice, 'sine', 554.37, 0.055, now, padFilter, { rateHz: 0.09, gainDepth: 0.02 });
    this.addDroneOsc(ctx, voice, 'sine', 830.61, 0.032, now, padFilter, { rateHz: 0.12, gainDepth: 0.015 });

    // Shimmering glassy high-harmonic ice-bell resonances (modal ratio 2.756)
    const iceBells = [739.99, 880, 987.77, 1108.73, 1318.51, 1479.98];
    this.scheduleRecurring(voice, 1800, 4100, (c, t) => {
      const freq = iceBells[Math.floor(Math.random() * iceBells.length)]!;
      const pan = (Math.random() - 0.5) * 1.5;
      this.spawnCrystalTone(c, voice.gain, t, freq, 2.756, 0.075 + Math.random() * 0.04, 0.022, 2.6 + Math.random() * 1.3, pan);
    });
  }

  /**
   * 3. 'fahrenheit' (The Fahrenheit Airship):
   *    High-altitude rushing cloud-sea windstream + subtle rhythmic low-frequency Al Bhed turbine hum.
   */
  private populateFahrenheit(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Deep rushing cloud-sea slipstream
    this.addNoiseLoop(ctx, voice, bank.brown, 'lowpass', 390, 0.9, 0.62, now, {
      rateHz: 0.21,
      freqDepthHz: 130,
      gainDepth: 0.12,
    });
    // High-altitude deck windstream
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 1080, 1.05, 0.36, now, {
      rateHz: 0.18,
      freqDepthHz: 320,
      gainDepth: 0.09,
    });

    // Subtle rhythmic low-frequency Al Bhed turbine hum
    const turbineLp = ctx.createBiquadFilter();
    turbineLp.type = 'lowpass';
    turbineLp.frequency.value = 185;
    turbineLp.Q.value = 1.6;
    turbineLp.connect(voice.gain);
    voice.nodes.push(turbineLp);

    this.addDroneOsc(ctx, voice, 'sawtooth', 55, 0.15, now, turbineLp, { rateHz: 3.2, gainDepth: 0.028 });
    this.addDroneOsc(ctx, voice, 'sine', 110.4, 0.11, now, turbineLp, { rateHz: 1.6, gainDepth: 0.02 });

    // Passing volumetric cloud-mist swells across the hull
    this.scheduleRecurring(voice, 2800, 5600, (c, t) => {
      const src = c.createBufferSource();
      src.buffer = bank.pink;
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(380, t);
      bp.frequency.exponentialRampToValueAtTime(980, t + 0.9);
      bp.frequency.exponentialRampToValueAtTime(340, t + 2.1);

      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);

      src.connect(bp);
      bp.connect(g);
      const panner = safeConnectStereoPan(c, g, (Math.random() - 0.5) * 1.4, voice.gain);
      src.onended = () => {
        try {
          src.disconnect();
          bp.disconnect();
          g.disconnect();
          panner?.disconnect();
        } catch {
          /* ignore */
        }
      };
      src.start(t);
      src.stop(t + 2.25);
    });
  }

  /**
   * 4. 'gagazet' (Mt. Gagazet):
   *    Sweeping mountain blizzard gusts with whistling alpine resonance.
   */
  private populateGagazet(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Deep mountain pressure rumble
    this.addNoiseLoop(ctx, voice, bank.brown, 'lowpass', 220, 0.9, 0.52, now, {
      rateHz: 0.12,
      freqDepthHz: 75,
      gainDepth: 0.14,
    });
    // Sweeping blizzard snow-squall body
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 640, 1.5, 0.44, now, {
      rateHz: 0.17,
      freqDepthHz: 340,
      gainDepth: 0.15,
    });
    // High-Q whistling alpine pass resonance
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 920, 11, 0.22, now, {
      rateHz: 0.13,
      freqDepthHz: 320,
      gainDepth: 0.09,
    });

    // Dynamic sweeping whistling blizzard gusts
    this.scheduleRecurring(voice, 2100, 4700, (c, t) => {
      const src = c.createBufferSource();
      src.buffer = bank.pink;
      src.loop = true;

      const basePitch = 620 + Math.random() * 440;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 8.5 + Math.random() * 4.5;
      bp.frequency.setValueAtTime(basePitch * 0.72, t);
      bp.frequency.exponentialRampToValueAtTime(basePitch * 1.32, t + 1.0);
      bp.frequency.exponentialRampToValueAtTime(basePitch * 0.68, t + 2.5);

      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);

      src.connect(bp);
      bp.connect(g);
      const panner = safeConnectStereoPan(c, g, (Math.random() - 0.5) * 1.5, voice.gain);
      src.onended = () => {
        try {
          src.disconnect();
          bp.disconnect();
          g.disconnect();
          panner?.disconnect();
        } catch {
          /* ignore */
        }
      };
      src.start(t);
      src.stop(t + 2.65);
    });
  }

  /**
   * 5. 'zanarkand' (Zanarkand Dome):
   *    Cavernous cathedral air tone + haunting distant Farplane choir-pad shimmer.
   */
  private populateZanarkand(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Cavernous stone cathedral air tone
    this.addNoiseLoop(ctx, voice, bank.brown, 'lowpass', 155, 1.25, 0.54, now, {
      rateHz: 0.06,
      freqDepthHz: 35,
      gainDepth: 0.08,
    });
    // Subtle vaulted hall resonance
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 240, 3.2, 0.2, now, {
      rateHz: 0.08,
      freqDepthHz: 45,
      gainDepth: 0.05,
    });

    // Haunting distant Farplane choir-pad shimmer (dual vowel formants over B-minor quartal voicing)
    const formantLow = ctx.createBiquadFilter();
    formantLow.type = 'bandpass';
    formantLow.frequency.value = 510;
    formantLow.Q.value = 2.4;

    const formantHigh = ctx.createBiquadFilter();
    formantHigh.type = 'bandpass';
    formantHigh.frequency.value = 1080;
    formantHigh.Q.value = 3.1;

    const choirBus = ctx.createGain();
    choirBus.gain.value = 1;
    choirBus.connect(formantLow);
    choirBus.connect(formantHigh);
    formantLow.connect(voice.gain);
    formantHigh.connect(voice.gain);
    voice.nodes.push(choirBus, formantLow, formantHigh);

    this.addDroneOsc(ctx, voice, 'triangle', 246.94, 0.14, now, choirBus, { rateHz: 0.06, gainDepth: 0.04, detuneDepth: 6 });
    this.addDroneOsc(ctx, voice, 'sine', 369.99, 0.12, now, choirBus, { rateHz: 0.08, gainDepth: 0.035, detuneDepth: 8 });
    this.addDroneOsc(ctx, voice, 'triangle', 440.0, 0.08, now, choirBus, { rateHz: 0.07, gainDepth: 0.03, detuneDepth: 7 });
    this.addDroneOsc(ctx, voice, 'sine', 587.33, 0.06, now, choirBus, { rateHz: 0.09, gainDepth: 0.025, detuneDepth: 9 });

    // Distant ascending Farplane shimmer glints
    const farplaneNotes = [493.88, 587.33, 739.99, 880, 987.77];
    this.scheduleRecurring(voice, 3100, 5900, (c, t) => {
      const freq = farplaneNotes[Math.floor(Math.random() * farplaneNotes.length)]!;
      const pan = (Math.random() - 0.5) * 1.4;
      this.spawnCrystalTone(c, voice.gain, t, freq, 1.501, 0.055 + Math.random() * 0.03, 0.45, 2.8 + Math.random() * 1.2, pan);
    });
  }

  /**
   * 6. 'dreams-end' (Dream's End / Inside Sin):
   *    Deep resonant Sin gravity thrum + crystalline Fayth pulse.
   */
  private populateDreamsEnd(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Dark turbulent Sin interior air
    this.addNoiseLoop(ctx, voice, bank.brown, 'bandpass', 105, 1.9, 0.58, now, {
      rateHz: 0.09,
      freqDepthHz: 34,
      gainDepth: 0.12,
    });

    // Deep resonant Sin gravity thrum (beating sub-harmonics)
    const gravityLp = ctx.createBiquadFilter();
    gravityLp.type = 'lowpass';
    gravityLp.frequency.value = 145;
    gravityLp.Q.value = 2.0;
    gravityLp.connect(voice.gain);
    voice.nodes.push(gravityLp);

    this.addDroneOsc(ctx, voice, 'sine', 41.2, 0.24, now, gravityLp, { rateHz: 0.16, gainDepth: 0.05 });
    this.addDroneOsc(ctx, voice, 'sine', 41.65, 0.22, now, gravityLp, { rateHz: 0.11, gainDepth: 0.04 });
    this.addDroneOsc(ctx, voice, 'triangle', 82.41, 0.11, now, gravityLp, { rateHz: 0.22, gainDepth: 0.03 });

    // Crystalline Fayth pulse (tidal shimmer chord)
    const faythBus = ctx.createGain();
    faythBus.gain.value = 0.85;
    faythBus.connect(voice.gain);
    voice.nodes.push(faythBus);

    this.addDroneOsc(ctx, voice, 'sine', 587.33, 0.055, now, faythBus, { rateHz: 0.23, gainDepth: 0.032 });
    this.addDroneOsc(ctx, voice, 'sine', 880.0, 0.042, now, faythBus, { rateHz: 0.23, gainDepth: 0.026 });
    this.addDroneOsc(ctx, voice, 'sine', 1318.51, 0.028, now, faythBus, { rateHz: 0.29, gainDepth: 0.018 });

    // Periodic Fayth resonance ripple
    const faythPitches = [587.33, 659.25, 880, 1174.66, 1318.51];
    this.scheduleRecurring(voice, 2900, 5400, (c, t) => {
      const freq = faythPitches[Math.floor(Math.random() * faythPitches.length)]!;
      this.spawnCrystalTone(c, voice.gain, t, freq, 2.0, 0.065, 0.28, 2.5 + Math.random() * 1.1, (Math.random() - 0.5) * 1.2);
    });
  }

  /**
   * 7. 'bevelle' (Bevelle Underground FFX-2):
   *    Subterranean marble hall resonance + bright luminous prism chimes.
   */
  private populateBevelle(ctx: AudioContext, bank: NoiseBank, voice: BiomeVoice, now: number): void {
    // Subterranean marble chamber air resonance
    this.addNoiseLoop(ctx, voice, bank.brown, 'bandpass', 210, 2.6, 0.44, now, {
      rateHz: 0.08,
      freqDepthHz: 40,
      gainDepth: 0.08,
    });
    this.addNoiseLoop(ctx, voice, bank.pink, 'bandpass', 640, 3.0, 0.18, now, {
      rateHz: 0.11,
      freqDepthHz: 110,
      gainDepth: 0.05,
    });

    // Subtle deep machina marble hum + luminous Garment-Grid shimmer pad
    const padLp = ctx.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.value = 1850;
    padLp.Q.value = 1.0;
    padLp.connect(voice.gain);
    voice.nodes.push(padLp);

    this.addDroneOsc(ctx, voice, 'sine', 73.42, 0.13, now, padLp, { rateHz: 0.18, gainDepth: 0.025 });
    this.addDroneOsc(ctx, voice, 'sine', 392.0, 0.052, now, padLp, { rateHz: 0.13, gainDepth: 0.02 });
    this.addDroneOsc(ctx, voice, 'sine', 587.33, 0.044, now, padLp, { rateHz: 0.16, gainDepth: 0.018 });
    this.addDroneOsc(ctx, voice, 'sine', 739.99, 0.03, now, padLp, { rateHz: 0.19, gainDepth: 0.014 });

    // Bright luminous prism chimes (paired crystalline sparkles)
    const prismNotes = [783.99, 880, 987.77, 1174.66, 1479.98, 1760];
    this.scheduleRecurring(voice, 1600, 3500, (c, t) => {
      const idx = Math.floor(Math.random() * prismNotes.length);
      const freq = prismNotes[idx]!;
      const pan = (Math.random() - 0.5) * 1.4;
      this.spawnCrystalTone(c, voice.gain, t, freq, 3.005, 0.07 + Math.random() * 0.03, 0.015, 2.0 + Math.random() * 0.9, pan);
      // Occasional delicate second prism sparkle a fifth/step higher
      if (Math.random() < 0.55) {
        const nextFreq = prismNotes[(idx + 2) % prismNotes.length]!;
        this.spawnCrystalTone(c, voice.gain, t + 0.11, nextFreq, 3.005, 0.05, 0.015, 1.9, -pan * 0.65);
      }
    });
  }
}
