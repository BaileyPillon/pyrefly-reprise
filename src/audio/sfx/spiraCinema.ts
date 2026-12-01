/**
 * Procedural Cinema SFX Bank for Echoes of Spira (`src/audio/sfx/spiraCinema.ts`).
 *
 * Six handcrafted, 100% procedural DSP sound-design cues — zero external audio
 * files and zero synthetic voices — tuned to Spira's B-minor / D-major prism
 * harmonic palette so they sit naturally inside the orchestral concert hall:
 *
 *   - `'glass-shatter'`   (~0.62s): Iconic FFX sharp crystalline glass fracture
 *                                   transient + glittering stereo shard cascade.
 *   - `'ultimate-charge'` (~0.55s): Resonant Fayth harmonic power-draw hum +
 *                                   ascending crystalline shimmer.
 *   - `'ultimate-impact'` (~0.68s): Cinematic deep sub-bass detonation + airy
 *                                   luminous harmonic decay.
 *   - `'dressphere-swap'` (~0.42s): Bright FFX-2 Garment Grid prismatic
 *                                   ascending chime flourish.
 *   - `'sending-chime'`   (~1.60s): Ethereal FFX Kilika Sending pentatonic
 *                                   harp/celesta glissando with shimmering
 *                                   water-bell harmonics.
 *   - `'boss-intro-horn'` (~1.50s): Deep cinematic low-brass + subtle taiko
 *                                   resonance swell for Flagship Boss Intro
 *                                   Title Cards.
 *
 * Every cue is deterministic, Nyquist-safe across any sample rate (8 kHz..96 kHz),
 * soft-clipped and peak-normalised cleanly below full scale (<= 0.92).
 */

import {
  fadeIn,
  fadeOut,
  makeStereo,
  mixStereoInto,
  peakOfStereo,
  scaleStereo,
  type Stereo,
} from '../dsp/buffer.ts';
import { biquad } from '../dsp/filter.ts';
import { applySoftClip, applyWidth, panGains } from '../dsp/shaper.ts';
import { fmTone, noiseBurst, tone, type SfxDef } from './kit.ts';

function clampFreq(hz: number, sampleRate: number): number {
  return Math.max(20, Math.min(hz, sampleRate * 0.44));
}

function mixAt(
  dst: Stereo,
  src: Stereo,
  atSec: number,
  sampleRate: number,
  gain = 1,
  pan = 0,
): void {
  const g = panGains(pan);
  mixStereoInto(
    dst,
    src,
    Math.round(atSec * sampleRate),
    gain * g.left * 1.41,
    gain * g.right * 1.41,
  );
}

function reverseStereo(buf: Stereo): void {
  buf.left.reverse();
  buf.right.reverse();
}

function applyLowpass(buf: Stereo, sampleRate: number, hz: number, q = 0.65): void {
  const cutoff = clampFreq(hz, sampleRate);
  const lpL = biquad('lowpass', sampleRate, cutoff, q);
  const lpR = biquad('lowpass', sampleRate, cutoff, q);
  for (let i = 0; i < buf.left.length; i++) {
    buf.left[i] = lpL.process(buf.left[i]!);
    buf.right[i] = lpR.process(buf.right[i]!);
  }
}

function sweepPan(buf: Stereo, from: number, to: number): void {
  const n = buf.left.length;
  if (n <= 1) return;
  for (let i = 0; i < n; i++) {
    const mono = (buf.left[i]! + buf.right[i]!) * 0.5;
    const g = panGains(from + (to - from) * (i / (n - 1)));
    buf.left[i] = mono * g.left * 1.41;
    buf.right[i] = mono * g.right * 1.41;
  }
}

function makePrng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100_000) / 100_000;
  };
}

function finalizeCue(
  buf: Stereo,
  sampleRate: number,
  opts: { topHz: number; attackSec: number; releaseSec: number; targetPeak: number; width?: number },
): Stereo {
  applyLowpass(buf, sampleRate, opts.topHz, 0.6);
  if (opts.width !== undefined && opts.width !== 1) {
    applyWidth(buf, opts.width);
  }
  const att = Math.max(1, Math.round(opts.attackSec * sampleRate));
  const rel = Math.max(2, Math.round(opts.releaseSec * sampleRate));
  fadeIn(buf.left, att);
  fadeIn(buf.right, att);
  fadeOut(buf.left, Math.min(rel, buf.left.length));
  fadeOut(buf.right, Math.min(rel, buf.right.length));

  applySoftClip(buf, 1.04);
  const peak = peakOfStereo(buf);
  if (peak > 0 && Number.isFinite(peak)) {
    scaleStereo(buf, Math.min(0.95, opts.targetPeak) / peak);
  }
  return buf;
}

/**
 * 1. `'glass-shatter'` (~0.62s):
 *    Iconic FFX sharp crystalline glass fracture transient + glittering stereo shard cascade.
 */
function renderGlassShatter(sampleRate: number): Stereo {
  const dur = 0.62;
  const out = makeStereo(Math.max(2, Math.ceil(dur * sampleRate)));
  const rand = makePrng(0x46583130); // "FX10"

  // Phase 1: Sharp crystalline fracture crack + theatrical screen-break pressure thump
  const subPop = tone(sampleRate, {
    freq: clampFreq(104, sampleRate),
    toFreq: clampFreq(44, sampleRate),
    dur: 0.095,
    wave: 'sine',
    attack: 0.0015,
    curve: 4.2,
    gain: 0.42,
  });
  mixAt(out, subPop, 0, sampleRate, 1, 0);

  const crackBody = noiseBurst(sampleRate, {
    dur: 0.052,
    freq: clampFreq(1650, sampleRate),
    freqTo: clampFreq(920, sampleRate),
    q: 1.7,
    attack: 0.001,
    curve: 6.2,
    gain: 0.62,
    highpass: clampFreq(420, sampleRate),
    seed: 1011,
  });
  mixAt(out, crackBody, 0, sampleRate, 1, 0);

  const crackSnap = noiseBurst(sampleRate, {
    dur: 0.068,
    freq: clampFreq(3800, sampleRate),
    freqTo: clampFreq(6400, sampleRate),
    q: 2.5,
    attack: 0.001,
    curve: 6.5,
    gain: 0.72,
    highpass: clampFreq(1600, sampleRate),
    seed: 2027,
  });
  mixAt(out, crackSnap, 0.001, sampleRate, 1, 0.08);

  // Initial crystalline stress ring (D7 / B6 glass pane fracture resonance)
  const stressFreq = clampFreq(2349.32, sampleRate);
  const stressRing = fmTone(sampleRate, {
    freq: stressFreq,
    ratio: 2.756,
    index: 1.85,
    indexTo: 0.14,
    dur: 0.17,
    attack: 0.0012,
    curve: 5.0,
    gain: 0.48,
  });
  mixAt(out, stressRing, 0.002, sampleRate, 1, -0.14);

  const stressHigh = fmTone(sampleRate, {
    freq: clampFreq(3135.96, sampleRate),
    ratio: 2.41,
    index: 1.35,
    indexTo: 0.12,
    dur: 0.14,
    attack: 0.0015,
    curve: 5.2,
    gain: 0.34,
  });
  mixAt(out, stressHigh, 0.008, sampleRate, 1, 0.22);

  // Phase 2: Glittering stereo crystalline shard cascade
  const shardPalette = [1975.53, 2217.46, 2349.32, 2637.02, 2959.96, 3520.0, 3951.07, 4434.92];
  const modalRatios = [2.756, 2.414, 3.142, 2.004];
  const shardCount = 18;
  for (let i = 0; i < shardCount; i++) {
    const progress = i / (shardCount - 1);
    const at = 0.026 + Math.pow(progress, 1.15) * 0.41 + rand() * 0.022;
    const remaining = Math.max(0.045, dur - at - 0.02);
    const baseHz = shardPalette[Math.floor(rand() * shardPalette.length)]! * (0.94 + rand() * 0.16);
    const freq = clampFreq(baseHz, sampleRate);
    const pan = (i % 2 === 0 ? -1 : 1) * (0.18 + rand() * 0.68);
    const shardDur = Math.min(remaining, 0.075 + rand() * 0.13);
    const shardLevel = (0.34 - progress * 0.18) * (0.72 + rand() * 0.48);

    const shardPing = fmTone(sampleRate, {
      freq,
      ratio: modalRatios[i % modalRatios.length]!,
      index: 0.9 + rand() * 0.75,
      indexTo: 0.08,
      dur: shardDur,
      attack: 0.0015,
      curve: 4.4 + rand() * 1.8,
      gain: shardLevel,
    });
    mixAt(out, shardPing, at, sampleRate, 1, pan);

    // Tiny glassy tinkle impulse on the first two-thirds of the cascade
    if (i < 13) {
      const glint = noiseBurst(sampleRate, {
        dur: Math.min(remaining, 0.02 + rand() * 0.024),
        freq: clampFreq(4200 + rand() * 3400, sampleRate),
        q: 3.4,
        attack: 0.001,
        curve: 7.0,
        gain: shardLevel * 0.55,
        highpass: clampFreq(1900, sampleRate),
        seed: 4100 + i * 97,
      });
      mixAt(out, glint, at, sampleRate, 1, pan * 0.9);
    }
  }

  // Cohesive luminous crystal mist tying the cascade together
  const mist = noiseBurst(sampleRate, {
    dur: 0.36,
    freq: clampFreq(3400, sampleRate),
    freqTo: clampFreq(6800, sampleRate),
    q: 0.95,
    attack: 0.014,
    curve: 3.2,
    gain: 0.16,
    highpass: clampFreq(1800, sampleRate),
    seed: 9017,
  });
  mixAt(out, mist, 0.02, sampleRate, 1, 0);

  return finalizeCue(out, sampleRate, {
    topHz: 12800,
    attackSec: 0.0015,
    releaseSec: 0.05,
    targetPeak: 0.88,
    width: 1.18,
  });
}

/**
 * 2. `'ultimate-charge'` (~0.55s):
 *    Resonant Fayth harmonic power-draw hum + ascending crystalline shimmer.
 */
function renderUltimateCharge(sampleRate: number): Stereo {
  const dur = 0.55;
  const out = makeStereo(Math.max(2, Math.ceil(dur * sampleRate)));

  // Resonant Fayth harmonic power-draw hum (B1 -> B2 rising core + fifth warmth)
  const coreLow = tone(sampleRate, {
    freq: clampFreq(61.74, sampleRate),
    toFreq: clampFreq(123.47, sampleRate),
    glide: 1.35,
    wave: 'sine',
    dur: 0.52,
    attack: 0.055,
    hold: 0.58,
    curve: 2.6,
    gain: 0.56,
  });
  mixAt(out, coreLow, 0, sampleRate, 1, 0);

  const coreFifthL = tone(sampleRate, {
    freq: clampFreq(92.5, sampleRate),
    toFreq: clampFreq(185.0, sampleRate),
    glide: 1.3,
    wave: 'tri',
    cutoff: clampFreq(520, sampleRate),
    cutoffTo: clampFreq(1450, sampleRate),
    resonance: 1.1,
    dur: 0.51,
    attack: 0.07,
    hold: 0.54,
    curve: 2.5,
    gain: 0.34,
  });
  mixAt(out, coreFifthL, 0.01, sampleRate, 1, -0.32);

  const coreFifthR = tone(sampleRate, {
    freq: clampFreq(93.1, sampleRate),
    toFreq: clampFreq(186.1, sampleRate),
    glide: 1.3,
    wave: 'tri',
    cutoff: clampFreq(540, sampleRate),
    cutoffTo: clampFreq(1520, sampleRate),
    resonance: 1.1,
    dur: 0.51,
    attack: 0.075,
    hold: 0.54,
    curve: 2.5,
    gain: 0.32,
  });
  mixAt(out, coreFifthR, 0.012, sampleRate, 1, 0.32);

  // Reverse-suction air pull drawing energy inward
  const suction = noiseBurst(sampleRate, {
    dur: 0.44,
    freq: clampFreq(2800, sampleRate),
    freqTo: clampFreq(460, sampleRate),
    q: 1.2,
    attack: 0.012,
    curve: 2.6,
    gain: 0.34,
    highpass: clampFreq(220, sampleRate),
    seed: 5519,
  });
  reverseStereo(suction);
  mixAt(out, suction, 0.02, sampleRate, 1, 0);

  // Ascending B-minor crystalline Fayth shimmer arpeggio
  const shimmerNotes = [493.88, 587.33, 739.99, 987.77, 1174.66, 1479.98, 1975.53];
  shimmerNotes.forEach((hz, idx) => {
    const at = 0.045 + idx * 0.056;
    const rem = Math.max(0.06, dur - at - 0.015);
    const pan = -0.58 + (idx / (shimmerNotes.length - 1)) * 1.16;
    const mote = fmTone(sampleRate, {
      freq: clampFreq(hz, sampleRate),
      ratio: 2.003,
      index: 0.85,
      indexTo: 0.12,
      dur: Math.min(rem, 0.24),
      attack: 0.014,
      curve: 2.8,
      gain: 0.22 + idx * 0.025,
    });
    mixAt(out, mote, at, sampleRate, 1, pan);
  });

  // High crystalline harmonic apex swell right before detonation
  const apex = tone(sampleRate, {
    freq: clampFreq(987.77, sampleRate),
    toFreq: clampFreq(1975.53, sampleRate),
    glide: 1.4,
    wave: 'sine',
    dur: 0.36,
    attack: 0.16,
    hold: 0.35,
    curve: 3.0,
    vibrato: 0.008,
    vibratoRate: 7.5,
    gain: 0.26,
  });
  mixAt(out, apex, 0.16, sampleRate, 1, 0);

  return finalizeCue(out, sampleRate, {
    topHz: 11800,
    attackSec: 0.008,
    releaseSec: 0.045,
    targetPeak: 0.86,
    width: 1.14,
  });
}

/**
 * 3. `'ultimate-impact'` (~0.68s):
 *    Cinematic deep sub-bass detonation + airy luminous harmonic decay.
 */
function renderUltimateImpact(sampleRate: number): Stereo {
  const dur = 0.68;
  const out = makeStereo(Math.max(2, Math.ceil(dur * sampleRate)));

  // Deep cinema sub-bass detonation drop (96 Hz -> 30.87 Hz B0)
  const subDrop = tone(sampleRate, {
    freq: clampFreq(96, sampleRate),
    toFreq: clampFreq(30.87, sampleRate),
    glide: 0.42,
    wave: 'sine',
    dur: 0.56,
    attack: 0.002,
    hold: 0.12,
    curve: 2.7,
    gain: 0.86,
  });
  mixAt(out, subDrop, 0, sampleRate, 1, 0);

  // Warm punchy low-mid chest shockwave (for clarity on laptop/phone speakers too)
  const chestPunch = tone(sampleRate, {
    freq: clampFreq(172, sampleRate),
    toFreq: clampFreq(54, sampleRate),
    glide: 0.55,
    wave: 'tri',
    cutoff: clampFreq(520, sampleRate),
    cutoffTo: clampFreq(135, sampleRate),
    resonance: 1.2,
    drive: 1.65,
    dur: 0.32,
    attack: 0.002,
    curve: 3.6,
    gain: 0.54,
  });
  mixAt(out, chestPunch, 0, sampleRate, 1, 0);

  // Broadband impact concussion + wide stereo shockwave air
  const concussion = noiseBurst(sampleRate, {
    dur: 0.28,
    freq: clampFreq(1150, sampleRate),
    freqTo: clampFreq(210, sampleRate),
    q: 0.85,
    attack: 0.0015,
    curve: 4.1,
    gain: 0.52,
    seed: 7301,
  });
  mixAt(out, concussion, 0, sampleRate, 1, 0);

  const blastWave = noiseBurst(sampleRate, {
    dur: 0.48,
    freq: clampFreq(2500, sampleRate),
    freqTo: clampFreq(540, sampleRate),
    q: 1.0,
    attack: 0.008,
    curve: 2.8,
    gain: 0.3,
    highpass: clampFreq(240, sampleRate),
    seed: 7309,
  });
  mixAt(out, blastWave, 0.012, sampleRate, 1, 0);

  // Airy luminous B-minor Fayth harmonic cathedral decay
  const bloomChord: Array<{ hz: number; pan: number; gain: number; ratio: number }> = [
    { hz: 246.94, pan: -0.22, gain: 0.28, ratio: 2.0 },
    { hz: 369.99, pan: 0.24, gain: 0.24, ratio: 2.002 },
    { hz: 493.88, pan: -0.42, gain: 0.22, ratio: 2.004 },
    { hz: 587.33, pan: 0.42, gain: 0.19, ratio: 2.0 },
    { hz: 739.99, pan: 0.0, gain: 0.16, ratio: 3.002 },
  ];
  for (const voice of bloomChord) {
    const partial = fmTone(sampleRate, {
      freq: clampFreq(voice.hz, sampleRate),
      ratio: voice.ratio,
      index: 0.72,
      indexTo: 0.06,
      dur: 0.62,
      attack: 0.024,
      curve: 2.5,
      gain: voice.gain,
    });
    mixAt(out, partial, 0.018, sampleRate, 1, voice.pan);
  }

  // Luminous upper-air pyrefly shimmer tail
  const haloAir = noiseBurst(sampleRate, {
    dur: 0.56,
    freq: clampFreq(4800, sampleRate),
    freqTo: clampFreq(2100, sampleRate),
    q: 0.8,
    attack: 0.035,
    curve: 2.3,
    gain: 0.18,
    highpass: clampFreq(1700, sampleRate),
    seed: 7333,
  });
  mixAt(out, haloAir, 0.03, sampleRate, 1, 0);

  return finalizeCue(out, sampleRate, {
    topHz: 12200,
    attackSec: 0.0015,
    releaseSec: 0.065,
    targetPeak: 0.9,
    width: 1.15,
  });
}

/**
 * 4. `'dressphere-swap'` (~0.42s):
 *    Bright FFX-2 Garment Grid prismatic ascending chime flourish.
 */
function renderDressphereSwap(sampleRate: number): Stereo {
  const dur = 0.42;
  const out = makeStereo(Math.max(2, Math.ceil(dur * sampleRate)));

  // Bright sweeping Garment Grid silk-prism ribbon whoosh
  const ribbon = noiseBurst(sampleRate, {
    dur: 0.25,
    freq: clampFreq(1350, sampleRate),
    freqTo: clampFreq(5200, sampleRate),
    q: 1.25,
    attack: 0.016,
    curve: 2.5,
    gain: 0.24,
    highpass: clampFreq(650, sampleRate),
    seed: 8821,
  });
  sweepPan(ribbon, -0.55, 0.55);
  mixAt(out, ribbon, 0, sampleRate, 1, 0);

  // Sparkling ascending D-major9 / B-minor-relative prismatic chime cascade
  const chimes = [587.33, 739.99, 880.0, 987.77, 1174.66, 1479.98, 1760.0];
  const pans = [-0.55, 0.42, -0.28, 0.28, -0.14, 0.46, 0.62];
  chimes.forEach((hz, idx) => {
    const at = 0.012 + idx * 0.031;
    const rem = Math.max(0.055, dur - at - 0.012);
    const bellChime = fmTone(sampleRate, {
      freq: clampFreq(hz, sampleRate),
      ratio: 3.004,
      index: 0.82,
      indexTo: 0.08,
      dur: Math.min(rem, 0.21),
      attack: 0.003,
      curve: 3.4,
      gain: 0.3 + idx * 0.018,
    });
    mixAt(out, bellChime, at, sampleRate, 1, pans[idx]!);

    // Pure crystalline harmonic octave sparkle
    const octHz = hz * 2;
    if (octHz < sampleRate * 0.43) {
      const glint = tone(sampleRate, {
        freq: octHz,
        wave: 'sine',
        dur: Math.min(rem, 0.14),
        attack: 0.003,
        curve: 4.2,
        gain: 0.13,
      });
      mixAt(out, glint, at + 0.004, sampleRate, 1, -pans[idx]! * 0.5);
    }
  });

  // Final radiant prism lock chord bloom
  for (const [hz, pan] of [
    [1174.66, -0.35],
    [1479.98, 0.0],
    [1760.0, 0.35],
  ] as const) {
    const glow = tone(sampleRate, {
      freq: clampFreq(hz, sampleRate),
      wave: 'sine',
      dur: 0.19,
      attack: 0.012,
      curve: 2.8,
      gain: 0.22,
    });
    mixAt(out, glow, 0.2, sampleRate, 1, pan);
  }

  return finalizeCue(out, sampleRate, {
    topHz: 12600,
    attackSec: 0.003,
    releaseSec: 0.045,
    targetPeak: 0.84,
    width: 1.2,
  });
}

/**
 * 5. `'sending-chime'` (~1.60s):
 *    Ethereal FFX Kilika Sending pentatonic harp/celesta glissando with
 *    shimmering water-bell harmonics and moonlit bay air wash.
 */
function renderSendingChime(sampleRate: number): Stereo {
  const dur = 1.6;
  const out = makeStereo(Math.max(2, Math.ceil(dur * sampleRate)));

  // Soft moonlit Kilika water-shimmer air bed tying the glissando together
  const waterMist = noiseBurst(sampleRate, {
    dur: 1.48,
    freq: clampFreq(1150, sampleRate),
    freqTo: clampFreq(2950, sampleRate),
    q: 0.9,
    attack: 0.14,
    hold: 0.25,
    curve: 2.3,
    gain: 0.11,
    highpass: clampFreq(620, sampleRate),
    seed: 9103,
  });
  sweepPan(waterMist, -0.35, 0.35);
  mixAt(out, waterMist, 0.02, sampleRate, 1, 0);

  // Warm translucent Sending harmonic halo (D3 + A3 + B3)
  const haloVoices: ReadonlyArray<readonly [number, number, number]> = [
    [146.83, -0.34, 0.2],
    [220.0, 0.32, 0.18],
    [246.94, 0.0, 0.16],
  ];
  for (const [hz, pan, gain] of haloVoices) {
    const pad = tone(sampleRate, {
      freq: clampFreq(hz, sampleRate),
      wave: 'sine',
      dur: 1.44,
      attack: 0.16,
      hold: 0.32,
      curve: 2.6,
      vibrato: 0.0045,
      vibratoRate: 4.8,
      gain,
    });
    mixAt(out, pad, 0.04, sampleRate, 1, pan);
  }

  // Ascending D-major / B-minor pentatonic harp & celesta glissando
  const pentatonicHz = [
    246.94, // B3
    293.66, // D4
    329.63, // E4
    369.99, // F#4
    440.0, // A4
    493.88, // B4
    587.33, // D5
    659.25, // E5
    739.99, // F#5
    880.0, // A5
    987.77, // B5
    1174.66, // D6
    1479.98, // F#6
  ];
  const count = pentatonicHz.length;
  for (let i = 0; i < count; i++) {
    const progress = i / (count - 1);
    const at = 0.02 + Math.pow(progress, 0.94) * 0.78;
    const rem = Math.max(0.18, dur - at - 0.04);
    const baseHz = pentatonicHz[i]!;
    const pan = -0.62 + progress * 1.24;

    // Warm plucked harp body
    const harp = fmTone(sampleRate, {
      freq: clampFreq(baseHz, sampleRate),
      ratio: 2.002,
      index: 0.56 - progress * 0.16,
      indexTo: 0.05,
      dur: Math.min(rem, 0.72),
      attack: 0.006,
      curve: 3.1,
      gain: 0.24 + progress * 0.05,
    });
    mixAt(out, harp, at, sampleRate, 1, pan);

    // Celesta / water-bell shimmering upper harmonic
    const bellHz = baseHz * 2;
    if (bellHz < sampleRate * 0.43) {
      const celesta = fmTone(sampleRate, {
        freq: bellHz,
        ratio: i % 2 === 0 ? 3.003 : 2.756,
        index: 0.34,
        indexTo: 0.04,
        dur: Math.min(rem, 0.62),
        attack: 0.008,
        curve: 3.5,
        gain: 0.13 + progress * 0.03,
      });
      mixAt(out, celesta, at + 0.008, sampleRate, 1, -pan * 0.45);
    }
  }

  // Apex water-bell harmonic bloom floating into stillness
  const waterBells: ReadonlyArray<readonly [number, number, number, number]> = [
    [1174.66, 0.74, -0.44, 0.24],
    [1479.98, 0.8, 0.44, 0.22],
    [1760.0, 0.87, -0.22, 0.17],
    [1975.53, 0.93, 0.24, 0.14],
  ];
  for (const [hz, at, pan, gain] of waterBells) {
    if (hz >= sampleRate * 0.44) continue;
    const rem = Math.max(0.22, dur - at - 0.04);
    const bell = fmTone(sampleRate, {
      freq: hz,
      ratio: 2.005,
      index: 0.45,
      indexTo: 0.03,
      dur: rem,
      attack: 0.014,
      curve: 2.7,
      gain,
    });
    mixAt(out, bell, at, sampleRate, 1, pan);
  }

  return finalizeCue(out, sampleRate, {
    topHz: 11800,
    attackSec: 0.012,
    releaseSec: 0.14,
    targetPeak: 0.82,
    width: 1.18,
  });
}

/**
 * 6. `'boss-intro-horn'` (~1.50s):
 *    Deep cinematic low-brass + subtle taiko resonance swell for Flagship Boss
 *    Intro Title Cards (clean headroom, zero clipping, zero synthetic voices).
 */
function renderBossIntroHorn(sampleRate: number): Stereo {
  const dur = 1.5;
  const out = makeStereo(Math.max(2, Math.ceil(dur * sampleRate)));

  // Subtle ceremonial taiko resonance strike opening the boss title card
  const taikoSub = tone(sampleRate, {
    freq: clampFreq(86, sampleRate),
    toFreq: clampFreq(41.2, sampleRate),
    glide: 0.55,
    wave: 'sine',
    dur: 0.52,
    attack: 0.008,
    hold: 0.08,
    curve: 3.1,
    gain: 0.54,
  });
  mixAt(out, taikoSub, 0.015, sampleRate, 1, 0);

  const taikoBody = tone(sampleRate, {
    freq: clampFreq(142, sampleRate),
    toFreq: clampFreq(66, sampleRate),
    glide: 0.65,
    wave: 'tri',
    cutoff: clampFreq(340, sampleRate),
    cutoffTo: clampFreq(110, sampleRate),
    resonance: 1.1,
    drive: 1.35,
    dur: 0.34,
    attack: 0.007,
    curve: 3.8,
    gain: 0.34,
  });
  mixAt(out, taikoBody, 0.015, sampleRate, 1, -0.08);

  const taikoSkin = noiseBurst(sampleRate, {
    dur: 0.22,
    freq: clampFreq(360, sampleRate),
    freqTo: clampFreq(125, sampleRate),
    q: 0.9,
    attack: 0.005,
    curve: 4.5,
    gain: 0.24,
    seed: 9127,
  });
  mixAt(out, taikoSkin, 0.012, sampleRate, 1, 0.06);

  // Cinematic low-brass unison + fifths swell (B1, F#2, B2, D3, F#3)
  const brassVoices: ReadonlyArray<{
    hz: number;
    wave: 'saw' | 'tri';
    cutoff: number;
    cutoffTo: number;
    pan: number;
    at: number;
    attack: number;
    gain: number;
  }> = [
    { hz: 61.74, wave: 'saw', cutoff: 210, cutoffTo: 620, pan: -0.18, at: 0.03, attack: 0.18, gain: 0.44 },
    { hz: 62.04, wave: 'tri', cutoff: 230, cutoffTo: 560, pan: 0.18, at: 0.04, attack: 0.2, gain: 0.36 },
    { hz: 92.5, wave: 'saw', cutoff: 280, cutoffTo: 860, pan: -0.34, at: 0.05, attack: 0.2, gain: 0.34 },
    { hz: 123.47, wave: 'saw', cutoff: 320, cutoffTo: 1080, pan: 0.32, at: 0.06, attack: 0.22, gain: 0.31 },
    { hz: 146.83, wave: 'tri', cutoff: 360, cutoffTo: 980, pan: -0.46, at: 0.1, attack: 0.24, gain: 0.2 },
    { hz: 185.0, wave: 'saw', cutoff: 420, cutoffTo: 1240, pan: 0.44, at: 0.12, attack: 0.26, gain: 0.18 },
  ];
  for (const v of brassVoices) {
    const horn = tone(sampleRate, {
      freq: clampFreq(v.hz, sampleRate),
      wave: v.wave,
      cutoff: clampFreq(v.cutoff, sampleRate),
      cutoffTo: clampFreq(v.cutoffTo, sampleRate),
      resonance: 1.05,
      drive: 1.22,
      dur: Math.max(0.3, dur - v.at - 0.04),
      attack: v.attack,
      hold: 0.44,
      curve: 2.4,
      vibrato: 0.004,
      vibratoRate: 4.6,
      gain: v.gain,
    });
    mixAt(out, horn, v.at, sampleRate, 1, v.pan);
  }

  // Subtle brassy harmonic bloom + warm hall air
  const brassSheen = fmTone(sampleRate, {
    freq: clampFreq(123.47, sampleRate),
    ratio: 1.0,
    index: 0.62,
    indexTo: 0.18,
    dur: 1.24,
    attack: 0.22,
    curve: 2.3,
    gain: 0.22,
  });
  mixAt(out, brassSheen, 0.08, sampleRate, 1, 0);

  const hallAir = noiseBurst(sampleRate, {
    dur: 1.28,
    freq: clampFreq(520, sampleRate),
    freqTo: clampFreq(240, sampleRate),
    q: 0.75,
    attack: 0.16,
    hold: 0.35,
    curve: 2.5,
    gain: 0.1,
    highpass: clampFreq(110, sampleRate),
    seed: 9151,
  });
  mixAt(out, hallAir, 0.05, sampleRate, 1, 0);

  return finalizeCue(out, sampleRate, {
    topHz: 6800,
    attackSec: 0.008,
    releaseSec: 0.16,
    targetPeak: 0.86,
    width: 1.12,
  });
}

export const SPIRA_CINEMA_SFX: Record<string, SfxDef> = {
  'glass-shatter': {
    about: 'Iconic FFX sharp crystalline glass fracture transient with glittering stereo shard cascade.',
    render: renderGlassShatter,
  },
  'ultimate-charge': {
    about: 'Resonant Fayth harmonic power-draw hum with ascending crystalline shimmer.',
    render: renderUltimateCharge,
  },
  'ultimate-impact': {
    about: 'Cinematic deep sub-bass detonation dissolving into airy luminous harmonic decay.',
    render: renderUltimateImpact,
  },
  'dressphere-swap': {
    about: 'Bright FFX-2 Garment Grid prismatic ascending chime flourish.',
    render: renderDressphereSwap,
  },
  'sending-chime': {
    about: 'Ethereal FFX Kilika Sending pentatonic harp/celesta glissando with shimmering water-bell harmonics.',
    render: renderSendingChime,
  },
  'boss-intro-horn': {
    about: 'Deep cinematic low-brass and subtle taiko resonance swell for Flagship Boss Intro Title Cards.',
    render: renderBossIntroHorn,
  },
};

export function spiraCinemaSfxNames(): string[] {
  return Object.keys(SPIRA_CINEMA_SFX);
}
