/**
 * 2026 Multi-Octave Volumetric Painterly PBR Sky Domes & Volumetric Light Shafts for Spira 3D.
 *
 * Renders seamless atmospheric, biome-authored GLSL skies with:
 *  - Two-layer perspective-foreshortened 4-octave domain-warped FBM volumetric cloud strata
 *    with directional sun/moon light-march self-shadowing & forward-scattering silver linings
 *  - Rippling luminous multi-curtain aurora borealis (Lake Macalania & Mt. Gagazet)
 *  - Deep swirling cosmic Sin-core nebula filaments (Dream's End & Bevelle)
 *  - Rayleigh/Mie atmospheric horizon scattering gradient
 *  - Seam-free 3D spherical multi-scale twinkling starfields + faint Farplane stardust band
 */

import {
  AdditiveBlending,
  BackSide,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { eyeCandy } from '../fx/EyeCandy.ts';
import {
  createSpiraPanoramaCyclorama,
  type SpiraPanoramaHandle,
  type SpiraPanoramaId,
} from './SpiraPbrTextures.ts';

export type SpiraSkyPreset =
  | 'zanarkand-twilight'
  | 'gagazet-squall'
  | 'fahrenheit-daylight'
  | 'dreams-end-sin'
  | 'bevelle-vault'
  | 'macalania-aurora';

interface SkyThemeColors {
  readonly top: number;
  readonly mid: number;
  readonly horizon: number;
  readonly glow: number;
  readonly accent: number;
  readonly sunDir: readonly [number, number, number];
  readonly cloudSpeed: number;
  readonly cloudStrength: number;
  readonly starStrength: number;
  readonly swirlStrength: number;
  readonly auroraStrength: number;
  readonly nebulaStrength: number;
}

export const SPIRA_SKY_THEMES: Readonly<Record<SpiraSkyPreset, SkyThemeColors>> = {
  'zanarkand-twilight': {
    top: 0x070a1e,
    mid: 0x1c1944,
    horizon: 0x7b4558,
    glow: 0xffb766,
    accent: 0x86c8ff,
    sunDir: [0.34, 0.14, -0.92],
    cloudSpeed: 0.045,
    cloudStrength: 0.44,
    starStrength: 0.72,
    swirlStrength: 0.08,
    auroraStrength: 0.0,
    nebulaStrength: 0.12,
  },
  'gagazet-squall': {
    top: 0x050e24,
    mid: 0x122b52,
    horizon: 0x4b779c,
    glow: 0xbde2ff,
    accent: 0x72f0dc,
    sunDir: [0.22, 0.34, -0.91],
    cloudSpeed: 0.14,
    cloudStrength: 0.50,
    starStrength: 0.34,
    swirlStrength: 0.12,
    auroraStrength: 0.42,
    nebulaStrength: 0.06,
  },
  'fahrenheit-daylight': {
    top: 0x0a3478,
    mid: 0x2674c4,
    horizon: 0x99d2f2,
    glow: 0xffe8a8,
    accent: 0xffffff,
    sunDir: [0.42, 0.28, -0.86],
    cloudSpeed: 0.10,
    cloudStrength: 0.58,
    starStrength: 0.0,
    swirlStrength: 0.0,
    auroraStrength: 0.0,
    nebulaStrength: 0.0,
  },
  'dreams-end-sin': {
    top: 0x0b0207,
    mid: 0x2a0910,
    horizon: 0x621b10,
    glow: 0xc85820,
    accent: 0x52c4ee,
    sunDir: [0.38, 0.24, -0.89],
    cloudSpeed: 0.08,
    cloudStrength: 0.34,
    starStrength: 0.32,
    swirlStrength: 0.24,
    auroraStrength: 0.0,
    nebulaStrength: 0.52,
  },
  'bevelle-vault': {
    top: 0x090b22,
    mid: 0x1c1848,
    horizon: 0x463272,
    glow: 0xf4a6dc,
    accent: 0x7bd8ff,
    sunDir: [-0.28, 0.32, -0.9],
    cloudSpeed: 0.04,
    cloudStrength: 0.28,
    starStrength: 0.46,
    swirlStrength: 0.18,
    auroraStrength: 0.08,
    nebulaStrength: 0.30,
  },
  'macalania-aurora': {
    top: 0x041224,
    mid: 0x0d2f4d,
    horizon: 0x2a697f,
    glow: 0x7af5d8,
    accent: 0x95b8ff,
    sunDir: [0.18, 0.32, -0.93],
    cloudSpeed: 0.055,
    cloudStrength: 0.32,
    starStrength: 0.84,
    swirlStrength: 0.16,
    auroraStrength: 0.88,
    nebulaStrength: 0.14,
  },
};

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uAccent;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uCloudSpeed;
  uniform float uCloudStrength;
  uniform float uStarStrength;
  uniform float uSwirlStrength;
  uniform float uAuroraStrength;
  uniform float uNebulaStrength;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm4(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  float ridgedFbm4(vec2 p) {
    float v = 0.0;
    float amp = 0.54;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      float r = 1.0 - abs(noise(p) * 2.0 - 1.0);
      v += amp * (r * r);
      p = rot * p * 2.08 + vec2(4.3, 2.9);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = clamp(d.y, -0.45, 1.0);
    vec3 sDir = normalize(uSunDir);
    float sunDot = max(0.0, dot(d, sDir));

    // 1. Atmospheric Rayleigh/Mie horizon scattering sky dome gradient
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.04, 0.28, y));
    col = mix(col, uTop, smoothstep(0.22, 0.86, y));

    // Directional horizon Mie warm/cool scatter toward the sun/moon azimuth
    float horizScatter = pow(1.0 - smoothstep(-0.04, 0.42, abs(y)), 1.9);
    float mieAz = 0.32 + 0.68 * pow(sunDot, 2.4);
    col = mix(col, mix(uHorizon * 1.18, uGlow, 0.46), horizScatter * mieAz * 0.38);

    // Below-horizon atmospheric bounce
    float below = smoothstep(0.02, -0.32, y);
    col = mix(col, uMid * 0.52 + uHorizon * 0.24, below * 0.76);

    // Seamless perspective-foreshortened sky-plane coordinates (ZERO 360-degree seam!)
    vec2 skyPlane = d.xz / (max(y, 0.0) + 0.24);
    vec2 sunPlaneDir = normalize(sDir.xz + vec2(1e-4, 0.0));
    float az = atan(d.x, -d.z + 1e-5);

    // 2. Deep swirling cosmic Sin-core nebula filaments (Dream's End & Farplane vaults)
    if (uNebulaStrength > 0.01) {
      float nebBand = smoothstep(-0.08, 0.14, y) * (1.0 - smoothstep(0.68, 0.99, y));
      vec2 nebUv = d.xz / (max(y, -0.05) + 0.52);
      // Gentle cosmic vortex swirl around the Sin core zenith axis
      float rNeb = length(nebUv);
      float swirlAng = uTime * 0.065 + 1.15 / (rNeb + 0.42);
      float ca = cos(swirlAng * 0.45);
      float sa = sin(swirlAng * 0.45);
      vec2 swirled = mat2(ca, -sa, sa, ca) * nebUv;

      vec2 warp = vec2(
        fbm4(swirled * 1.35 + vec2(uTime * 0.035, -uTime * 0.022)),
        fbm4(swirled * 1.35 + vec2(-uTime * 0.028, uTime * 0.032) + vec2(5.2, 1.3))
      );
      float nebCloud = fbm4(swirled * 1.85 + warp * 1.45);
      float filaments = ridgedFbm4(swirled * 2.45 - warp * 1.15 + vec2(uTime * 0.04, 0.0));
      float coreVortex = smoothstep(0.26, 0.86, nebCloud) * 0.55 + pow(clamp(filaments, 0.0, 1.0), 2.1) * 0.85;
      vec3 nebDeep = mix(uMid * 1.45, uHorizon * 1.35, nebCloud);
      vec3 nebHot = mix(uGlow * 1.15, uAccent * 1.12, smoothstep(0.35, 0.82, warp.x));
      vec3 nebCol = mix(nebDeep, nebHot, smoothstep(0.32, 0.86, filaments));
      col += nebCol * coreVortex * nebBand * uNebulaStrength * 0.56;
    }

    // 3. Rippling luminous multi-curtain aurora borealis (Lake Macalania & Mt. Gagazet)
    if (uAuroraStrength > 0.01) {
      vec2 aurPlane = d.xz / (max(y, 0.04) + 0.34);
      float aurBand = smoothstep(0.04, 0.22, y) * (1.0 - smoothstep(0.46, 0.88, y));

      // Curtain A: sweeping emerald-turquoise pleated curtain
      float waveA = fbm4(vec2(aurPlane.x * 0.65 + uTime * 0.045, aurPlane.y * 0.55 - uTime * 0.028));
      float ribbonA = sin(aurPlane.x * 2.25 + aurPlane.y * 1.35 + waveA * 5.2 + uTime * 0.32) * 0.5 + 0.5;
      float raysA = 0.55 + 0.45 * sin(aurPlane.x * 16.0 - aurPlane.y * 7.5 + waveA * 8.0 + uTime * 0.82);
      float curtainA = pow(ribbonA, 3.4) * raysA;

      // Curtain B: higher counter-drifting cyan-violet harmonic curtain
      float waveB = fbm4(vec2(aurPlane.x * 0.92 - uTime * 0.038, aurPlane.y * 0.78 + uTime * 0.024) + vec2(3.4, 7.1));
      float ribbonB = sin(aurPlane.x * 3.10 - aurPlane.y * 1.85 + waveB * 4.8 - uTime * 0.26) * 0.5 + 0.5;
      float raysB = 0.58 + 0.42 * cos(aurPlane.x * 22.0 + aurPlane.y * 11.0 - uTime * 0.94);
      float curtainB = pow(ribbonB, 4.0) * raysB;

      // Vertical aurora altitude color transition: bright emerald/cyan base -> sapphire/violet top
      vec3 aurColA = mix(uGlow, uAccent, smoothstep(0.12, 0.56, y));
      vec3 aurColB = mix(uAccent, vec3(0.66, 0.52, 1.0), smoothstep(0.18, 0.64, y));
      float breath = 0.84 + 0.16 * sin(uTime * 0.44 + waveA * 4.0);
      col += (aurColA * curtainA * 0.64 + aurColB * curtainB * 0.42) * aurBand * uAuroraStrength * breath;
    }

    // 4. Layered 4-octave FBM volumetric cloud strata with directional sun/moon forward-scattering
    float cloudOcclude = 0.0;
    if (uCloudStrength > 0.01 && y > -0.06) {
      float bandFade = smoothstep(-0.04, 0.14, y) * (1.0 - smoothstep(0.62, 0.98, y));
      vec2 windDrift = vec2(uTime * uCloudSpeed * 0.85, uTime * uCloudSpeed * 0.32);

      // Stratum 1: Billowy mid-altitude cumulus/stratus cloud deck with domain warp
      vec2 uvLow = skyPlane * 0.78 + windDrift;
      float warpLow = fbm4(uvLow * 0.75 - windDrift * 0.45);
      float dLow = fbm4(uvLow + vec2(warpLow * 0.55, -warpLow * 0.35));
      float dLowSun = fbm4(uvLow + vec2(warpLow * 0.55, -warpLow * 0.35) + sunPlaneDir * 0.22);
      float lowMask = smoothstep(0.40, 0.82, dLow);
      // Beer-Lambert directional light attenuation + Henyey-Greenstein-style forward scattering
      float lowLit = exp(-max(0.0, dLowSun - dLow + 0.18) * 3.1);
      float hgPhase = 0.24 + 0.76 * pow(sunDot, 3.6);
      float lowCrest = smoothstep(0.32, 0.58, dLow) * (1.0 - smoothstep(0.58, 0.88, dLow));

      vec3 cloudShadow = mix(uMid * 0.82, uHorizon * 0.88, 0.45);
      vec3 cloudBright = mix(uHorizon * 1.18, mix(uGlow, vec3(1.0), 0.34), clamp(lowLit * 0.78 + 0.22, 0.0, 1.0));
      vec3 lowCol = mix(cloudShadow, cloudBright, clamp(lowLit * 0.85 + 0.15, 0.0, 1.0));
      // Sun/moon backlit silver lining along cloud crests
      lowCol += mix(uGlow, vec3(1.0), 0.52) * lowCrest * hgPhase * 0.68;

      // Stratum 2: High-altitude wispy cirrus & wind-sheared veil
      vec2 uvHigh = skyPlane * vec2(1.45, 0.95) - windDrift * 0.55 + vec2(4.2, -2.6);
      float dHigh = fbm4(uvHigh + vec2(fbm4(uvHigh * 1.4) * 0.42, 0.0));
      float highMask = smoothstep(0.48, 0.86, dHigh) * (1.0 - lowMask * 0.65);
      vec3 highCol = mix(uHorizon * 1.08, mix(uGlow, uAccent, 0.32), 0.55 + 0.45 * hgPhase);

      float lowBlend = lowMask * bandFade * uCloudStrength;
      float highBlend = highMask * bandFade * uCloudStrength * 0.52;
      col = mix(col, highCol, highBlend);
      col = mix(col, lowCol, lowBlend);

      // Forward-scattered silver rim glow bleeding softly across thin cloud edges near sun/moon
      float silverBreath = 0.86 + 0.14 * sin(uTime * 0.42 + dLow * 6.2831);
      col += mix(uGlow, vec3(1.0), 0.48) * lowCrest * bandFade * uCloudStrength * hgPhase * silverBreath * 0.34;
      cloudOcclude = clamp(lowBlend * 0.92 + highBlend * 0.45, 0.0, 0.95);
    }

    // 5. Secondary swirling pyrefly / Farplane ribbon accents (when swirlStrength is active)
    if (uSwirlStrength > 0.01) {
      float wave = sin(az * 4.0 + uTime * 0.35 + fbm4(skyPlane * 0.9) * 4.5) * 0.5 + 0.5;
      float ribbon = pow(wave, 2.8) * smoothstep(0.02, 0.28, y) * (1.0 - smoothstep(0.46, 0.86, y));
      float coreVein = fbm4(skyPlane * 1.15 - vec2(uTime * 0.08, 0.0));
      col += mix(uGlow, uAccent, coreVein) * ribbon * uSwirlStrength * 0.44;
    }

    // 6. Solar / lunar / Sin-core corona + dynamic horizon atmospheric glow (bloom-safe HDR ceiling)
    float halo = pow(sunDot, 6.0) * 0.22 + pow(sunDot, 46.0) * 0.30;
    float horizonBand = 1.0 - smoothstep(0.0, 0.30, abs(y));
    float horizonPulse = 0.76 + 0.24 * sin(uTime * 0.34 + az * 1.6);
    float horizonGlow = horizonBand * (0.58 + 0.42 * sin(az * 2.0 + uTime * 0.16)) * horizonPulse;
    float thinRim = pow(1.0 - smoothstep(0.0, 0.12, abs(y)), 2.2) * (0.80 + 0.20 * cos(uTime * 0.48 - az * 2.5));
    col += uGlow * (halo + horizonGlow * 0.12) + mix(uGlow, uAccent, 0.35) * thinRim * 0.08;

    // 7. Seam-free 3D multi-scale twinkling starfields + subtle Farplane stardust band
    if (uStarStrength > 0.01 && y > 0.04) {
      float starFade = smoothstep(0.06, 0.40, y) * (1.0 - cloudOcclude * 0.86);

      // Faint tilted galactic / Farplane stardust river across the upper night sky
      float bandDist = abs(dot(d, normalize(vec3(0.45, 0.32, 0.83))));
      float milkyMask = exp(-bandDist * bandDist * 14.0) * smoothstep(0.10, 0.45, y);
      float dustTex = fbm4(skyPlane * 1.65 + vec2(2.4, -1.8));
      col += mix(uAccent, uGlow, 0.28) * milkyMask * smoothstep(0.36, 0.80, dustTex) * starFade * uStarStrength * 0.16;

      // Scale 1: Bright landmark stars with warm/cool spectral tint & gentle twinkle
      vec3 sp1 = d * 78.0;
      vec3 sc1 = floor(sp1);
      vec3 sf1 = fract(sp1) - 0.5;
      float h1 = hash31(sc1);
      if (h1 > 0.986) {
        vec3 jit1 = (hash33(sc1 + 13.7) - 0.5) * 0.56;
        float dist1 = length(sf1 - jit1);
        float core1 = smoothstep(0.18, 0.015, dist1) + smoothstep(0.38, 0.05, dist1) * 0.24;
        float twinkle1 = 0.56 + 0.44 * sin(uTime * (1.8 + h1 * 3.2) + h1 * 120.0);
        vec3 tint1 = mix(vec3(1.0, 0.93, 0.82), mix(vec3(0.84, 0.94, 1.0), uAccent, 0.45), fract(h1 * 47.3));
        col += tint1 * core1 * twinkle1 * starFade * uStarStrength * 1.05;
      }

      // Scale 2: Medium crisp constellation stars
      vec3 sp2 = d * 152.0;
      vec3 sc2 = floor(sp2);
      vec3 sf2 = fract(sp2) - 0.5;
      float h2 = hash31(sc2 + 71.3);
      if (h2 > 0.982) {
        vec3 jit2 = (hash33(sc2 + 29.1) - 0.5) * 0.58;
        float core2 = smoothstep(0.22, 0.02, length(sf2 - jit2));
        float twinkle2 = 0.58 + 0.42 * cos(uTime * (2.4 + h2 * 2.9) + h2 * 95.0);
        col += mix(vec3(1.0), uAccent, 0.34) * core2 * twinkle2 * starFade * uStarStrength * 0.68;
      }

      // Scale 3: Fine pinpoint deep-field star dust
      vec3 sp3 = d * 268.0;
      vec3 sc3 = floor(sp3);
      vec3 sf3 = fract(sp3) - 0.5;
      float h3 = hash31(sc3 + 149.9);
      if (h3 > 0.980) {
        vec3 jit3 = (hash33(sc3 + 53.4) - 0.5) * 0.54;
        float core3 = smoothstep(0.25, 0.03, length(sf3 - jit3));
        float twinkle3 = 0.62 + 0.38 * sin(uTime * (3.1 + h3 * 2.2) + h3 * 73.0);
        col += mix(vec3(0.92, 0.96, 1.0), uGlow, 0.18) * core3 * twinkle3 * starFade * uStarStrength * 0.38;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

interface SkyPanoramaSpec {
  readonly id: SpiraPanoramaId;
  readonly arcRadians: number;
  readonly heightFactor: number;
  readonly yOffsetFactor: number;
  readonly exposure: number;
  readonly zenithColor: number;
  readonly groundColor: number;
  readonly topFade: number;
  readonly bottomFade: number;
  readonly sideFade: number;
  readonly shimmer: number;
}

const SKY_PANORAMA_SPECS: Readonly<Record<SpiraSkyPreset, SkyPanoramaSpec>> = {
  'gagazet-squall': {
    id: 'sky-gagazet-pass',
    arcRadians: Math.PI * 1.16,
    heightFactor: 0.94,
    yOffsetFactor: 0.26,
    exposure: 0.94,
    zenithColor: 0x050e24,
    groundColor: 0x081424,
    topFade: 0.24,
    bottomFade: 0.12,
    sideFade: 0.11,
    shimmer: 0.50,
  },
  'zanarkand-twilight': {
    id: 'sky-zanarkand-dome',
    arcRadians: Math.PI * 1.15,
    heightFactor: 0.96,
    yOffsetFactor: 0.27,
    exposure: 1.04,
    zenithColor: 0x0b0a24,
    groundColor: 0x0b0816,
    topFade: 0.24,
    bottomFade: 0.12,
    sideFade: 0.11,
    shimmer: 0.45,
  },
  'fahrenheit-daylight': {
    id: 'sky-fahrenheit-clouds',
    arcRadians: Math.PI * 1.18,
    heightFactor: 0.98,
    yOffsetFactor: 0.16,
    exposure: 1.04,
    zenithColor: 0x16529a,
    groundColor: 0xc8b896,
    topFade: 0.25,
    bottomFade: 0.10,
    sideFade: 0.10,
    shimmer: 0.68,
  },
  'dreams-end-sin': {
    id: 'sky-dreams-end',
    arcRadians: Math.PI * 1.16,
    heightFactor: 1.0,
    yOffsetFactor: 0.22,
    exposure: 0.82,
    zenithColor: 0x120409,
    groundColor: 0x080306,
    topFade: 0.24,
    bottomFade: 0.12,
    sideFade: 0.11,
    shimmer: 0.65,
  },
  'bevelle-vault': {
    id: 'sky-bevelle-vault',
    arcRadians: Math.PI * 1.18,
    heightFactor: 0.96,
    yOffsetFactor: 0.24,
    exposure: 0.96,
    zenithColor: 0x090b22,
    groundColor: 0x0d0b20,
    topFade: 0.24,
    bottomFade: 0.12,
    sideFade: 0.11,
    shimmer: 0.42,
  },
  'macalania-aurora': {
    id: 'sky-macalania-aurora',
    arcRadians: Math.PI * 1.18,
    heightFactor: 0.96,
    yOffsetFactor: 0.25,
    exposure: 0.94,
    zenithColor: 0x041224,
    groundColor: 0x091c2e,
    topFade: 0.24,
    bottomFade: 0.12,
    sideFade: 0.11,
    shimmer: 0.56,
  },
};

export interface SpiraSkyDomeHandle {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  readonly panorama?: SpiraPanoramaHandle | null;
  setPreset(preset: SpiraSkyPreset): void;
  lerpToward(preset: SpiraSkyPreset, alpha: number): void;
  update(clock: number): void;
  dispose(): void;
}

export function createSpiraSkyDome(preset: SpiraSkyPreset, radius = 230): SpiraSkyDomeHandle {
  const theme = SPIRA_SKY_THEMES[preset];
  const geo = new SphereGeometry(radius, 48, 28);
  const material = new ShaderMaterial({
    name: `spira-sky:${preset}`,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new Color(theme.top) },
      uMid: { value: new Color(theme.mid) },
      uHorizon: { value: new Color(theme.horizon) },
      uGlow: { value: new Color(theme.glow) },
      uAccent: { value: new Color(theme.accent) },
      uSunDir: { value: new Vector3(...theme.sunDir).normalize() },
      uTime: { value: 0 },
      uCloudSpeed: { value: theme.cloudSpeed },
      uCloudStrength: { value: theme.cloudStrength },
      uStarStrength: { value: theme.starStrength },
      uSwirlStrength: { value: theme.swirlStrength },
      uAuroraStrength: { value: theme.auroraStrength },
      uNebulaStrength: { value: theme.nebulaStrength },
    },
  });
  const mesh = new Mesh(geo, material);
  mesh.name = `spira-sky-dome:${preset}`;
  mesh.frustumCulled = false;
  mesh.renderOrder = -50;

  let activePreset: SpiraSkyPreset = preset;
  let panorama: SpiraPanoramaHandle | null = null;

  const syncPanoramaOrientation = (): void => {
    if (!panorama) return;
    const targetYaw = -mesh.rotation.y;
    if (panorama.mesh.rotation.y !== targetYaw) {
      panorama.mesh.rotation.y = targetYaw;
      panorama.mesh.updateMatrixWorld(true);
    }
  };

  const mountPanoramaFor = (targetPreset: SpiraSkyPreset): void => {
    if (panorama) {
      panorama.mesh.removeFromParent();
      panorama.dispose();
      panorama = null;
    }
    const spec = SKY_PANORAMA_SPECS[targetPreset];
    if (!spec) return;
    const panoRadius = radius * 0.88;
    const panoHeight = panoRadius * spec.heightFactor;
    panorama = createSpiraPanoramaCyclorama(spec.id, {
      radius: panoRadius,
      height: panoHeight,
      arcRadians: spec.arcRadians,
      yawOffset: 0,
      yOffset: panoHeight * spec.yOffsetFactor,
      exposure: spec.exposure,
      zenithColor: spec.zenithColor,
      groundColor: spec.groundColor,
      topFade: spec.topFade,
      bottomFade: spec.bottomFade,
      sideFade: spec.sideFade,
      shimmer: spec.shimmer,
    });
    // Render cleanly over the opaque sky dome (-50) while remaining behind scene-specific closer cycloramas (-40)
    panorama.mesh.renderOrder = -45;
    panorama.mesh.rotation.y = -mesh.rotation.y;
    mesh.add(panorama.mesh);
  };

  mountPanoramaFor(preset);

  mesh.onBeforeRender = () => {
    syncPanoramaOrientation();
  };

  const tmpColor = new Color();
  const tmpDir = new Vector3();

  return {
    mesh,
    material,
    get panorama(): SpiraPanoramaHandle | null {
      return panorama;
    },
    setPreset(next: SpiraSkyPreset): void {
      const t = SPIRA_SKY_THEMES[next];
      (material.uniforms['uTop']!.value as Color).setHex(t.top);
      (material.uniforms['uMid']!.value as Color).setHex(t.mid);
      (material.uniforms['uHorizon']!.value as Color).setHex(t.horizon);
      (material.uniforms['uGlow']!.value as Color).setHex(t.glow);
      (material.uniforms['uAccent']!.value as Color).setHex(t.accent);
      (material.uniforms['uSunDir']!.value as Vector3).set(...t.sunDir).normalize();
      material.uniforms['uCloudSpeed']!.value = t.cloudSpeed;
      material.uniforms['uCloudStrength']!.value = t.cloudStrength;
      material.uniforms['uStarStrength']!.value = t.starStrength;
      material.uniforms['uSwirlStrength']!.value = t.swirlStrength;
      material.uniforms['uAuroraStrength']!.value = t.auroraStrength;
      material.uniforms['uNebulaStrength']!.value = t.nebulaStrength;
      if (next !== activePreset) {
        activePreset = next;
        mountPanoramaFor(next);
      }
    },
    lerpToward(next: SpiraSkyPreset, alpha: number): void {
      const t = SPIRA_SKY_THEMES[next];
      const a = Math.min(1, Math.max(0, alpha));
      (material.uniforms['uTop']!.value as Color).lerp(tmpColor.setHex(t.top), a);
      (material.uniforms['uMid']!.value as Color).lerp(tmpColor.setHex(t.mid), a);
      (material.uniforms['uHorizon']!.value as Color).lerp(tmpColor.setHex(t.horizon), a);
      (material.uniforms['uGlow']!.value as Color).lerp(tmpColor.setHex(t.glow), a);
      (material.uniforms['uAccent']!.value as Color).lerp(tmpColor.setHex(t.accent), a);
      (material.uniforms['uSunDir']!.value as Vector3).lerp(tmpDir.set(...t.sunDir).normalize(), a).normalize();
      material.uniforms['uCloudSpeed']!.value += (t.cloudSpeed - (material.uniforms['uCloudSpeed']!.value as number)) * a;
      material.uniforms['uCloudStrength']!.value += (t.cloudStrength - (material.uniforms['uCloudStrength']!.value as number)) * a;
      material.uniforms['uStarStrength']!.value += (t.starStrength - (material.uniforms['uStarStrength']!.value as number)) * a;
      material.uniforms['uSwirlStrength']!.value += (t.swirlStrength - (material.uniforms['uSwirlStrength']!.value as number)) * a;
      material.uniforms['uAuroraStrength']!.value += (t.auroraStrength - (material.uniforms['uAuroraStrength']!.value as number)) * a;
      material.uniforms['uNebulaStrength']!.value += (t.nebulaStrength - (material.uniforms['uNebulaStrength']!.value as number)) * a;
      if (panorama) {
        const panoSpec = SKY_PANORAMA_SPECS[next];
        (panorama.material.uniforms['uZenithColor']!.value as Color).lerp(
          tmpColor.setHex(panoSpec?.zenithColor ?? t.top),
          a,
        );
        (panorama.material.uniforms['uGroundColor']!.value as Color).lerp(
          tmpColor.setHex(panoSpec?.groundColor ?? t.mid),
          a,
        );
      }
    },
    update(clock: number): void {
      const t = clock * (eyeCandy.reduceMotion ? 0.25 : 1.0);
      material.uniforms['uTime']!.value = t;
      if (panorama) {
        syncPanoramaOrientation();
        panorama.update(t);
      }
    },
    dispose(): void {
      if (panorama) {
        panorama.mesh.removeFromParent();
        panorama.dispose();
        panorama = null;
      }
      geo.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}

// ---------------------------------------------------------------------------
// Soft Painterly Volumetric God-Ray Light Shafts (Fresnel Edge-Fade + Dust Shimmer)
// ---------------------------------------------------------------------------

const SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying float vViewDist;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
    vViewDist = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SHAFT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying float vViewDist;

  float shaftHash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float shaftNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = shaftHash21(i);
    float b = shaftHash21(i + vec2(1.0, 0.0));
    float c = shaftHash21(i + vec2(0.0, 1.0));
    float d = shaftHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float shaftFbm2(vec2 p) {
    float n = shaftNoise(p) * 0.65;
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.08 + vec2(3.7, 5.1);
    n += shaftNoise(p) * 0.35;
    return n;
  }

  void main() {
    // Smooth high-order Fresnel silhouette dissolution so zero hard cone boundary ever reads
    float ndotv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
    float fresnelSoft = pow(smoothstep(0.08, 0.96, ndotv), 2.35);

    // Painterly vertical attenuation (soft ground contact + airy zenith falloff)
    float bottomSoft = smoothstep(0.0, 0.30, vUv.y);
    float topSoft = 1.0 - smoothstep(0.56, 1.0, vUv.y);
    float vertical = bottomSoft * topSoft;

    // Smooth camera near-distance fade so shafts never pop when sweeping past the lens
    float nearFade = smoothstep(1.6, 5.8, vViewDist);

    // Seamless periodic cylindrical sunbeam curtains (zero UV seam)
    float ang = vUv.x * 6.2831853;
    vec2 cyl = vec2(sin(ang), cos(ang));
    float rayFbm = shaftFbm2(cyl * 1.85 + vec2(uTime * 0.055 + uPhase, -vUv.y * 0.85));
    float ribFine = 0.5 + 0.5 * sin(ang * 3.0 + uPhase + rayFbm * 3.2 + uTime * 0.24);
    float striation = mix(0.46, 0.96, rayFbm * 0.68 + ribFine * 0.32);

    // Drifting illuminated volumetric aerosol dust shimmer floating through the beam
    vec2 dustUvA = vec2(vWorldPos.x * 0.95 + vWorldPos.z * 0.72 + uTime * 0.14, vWorldPos.y * 1.15 - uTime * 0.22);
    vec2 dustUvB = vec2(vWorldPos.x * 2.10 - vWorldPos.z * 1.60 - uTime * 0.09, vWorldPos.y * 2.40 - uTime * 0.34);
    float dustMotes = smoothstep(0.66, 0.96, shaftNoise(dustUvA * 2.4)) * 0.16
      + smoothstep(0.75, 0.98, shaftNoise(dustUvB * 3.8 + uPhase)) * 0.12;
    float shimmer = 0.84 + 0.10 * sin(uTime * 0.62 + uPhase + vUv.y * 5.0) + dustMotes * fresnelSoft;

    // Subtle atmospheric core lift keeping beam hue rich and strictly bloom-safe (zero whiteout)
    float core = pow(fresnelSoft, 1.45) * (0.45 + 0.55 * rayFbm);
    vec3 col = min(mix(uColor, mix(uColor, vec3(1.0, 0.96, 0.90), 0.20), core * 0.44), vec3(0.90));

    float alpha = min(fresnelSoft * vertical * nearFade * striation * shimmer * uOpacity, 0.12);
    if (alpha < 0.0025) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export interface LightShaftSpec {
  readonly pos: readonly [number, number, number];
  readonly radius: number;
  readonly height: number;
  readonly tiltX?: number;
  readonly tiltZ?: number;
  readonly opacity?: number;
}

export interface VolumetricShaftsHandle {
  readonly group: Group;
  update(clock: number): void;
  dispose(): void;
}

export function createVolumetricShafts(colorHex: number, specs: readonly LightShaftSpec[]): VolumetricShaftsHandle {
  const group = new Group();
  group.name = 'spira-volumetric-shafts';
  const materials: ShaderMaterial[] = [];
  const geometries: ConeGeometry[] = [];

  specs.forEach((s, idx) => {
    const geo = new ConeGeometry(s.radius, s.height, 36, 8, true);
    const mat = new ShaderMaterial({
      vertexShader: SHAFT_VERT,
      fragmentShader: SHAFT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColor: { value: new Color(colorHex) },
        uOpacity: { value: Math.min(0.11, (s.opacity ?? 0.14) * 0.58) },
        uTime: { value: 0 },
        uPhase: { value: idx * 1.7 },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(s.pos[0], s.pos[1] + s.height * 0.5, s.pos[2]);
    mesh.rotation.set(s.tiltX ?? 0, 0, s.tiltZ ?? -0.22);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    group.add(mesh);
    materials.push(mat);
    geometries.push(geo);
  });

  return {
    group,
    update(clock: number): void {
      const t = clock * (eyeCandy.reduceMotion ? 0.25 : 1.0);
      for (const m of materials) m.uniforms['uTime']!.value = t;
    },
    dispose(): void {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
