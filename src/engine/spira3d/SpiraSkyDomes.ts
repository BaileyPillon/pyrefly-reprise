/**
 * Animated Painterly PBR Sky Domes & Volumetric Light Shafts for Spira 3D.
 *
 * Replaces flat 4-stop gradients with atmospheric, biome-authored GLSL skies:
 *  - `zanarkand-twilight`: deep indigo zenith, sunset amethyst-amber horizon, starfield & drifting twilight clouds
 *  - `gagazet-squall`: slate-cobalt alpine night, driving blizzard wisps, moon halo & mountain mist band
 *  - `fahrenheit-daylight`: sunlit cerulean sky, warm golden solar corona & sweeping high-altitude cloud bands
 *  - `dreams-end-sin`: swirling amber-crimson Sin core nebula with luminous pyrefly fire fissures
 *  - `bevelle-vault`: cathedral sapphire-violet depth glow with faint machina shimmer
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
    cloudStrength: 0.34,
    starStrength: 0.65,
    swirlStrength: 0.08,
  },
  'gagazet-squall': {
    top: 0x050e24,
    mid: 0x122b52,
    horizon: 0x4b779c,
    glow: 0xbde2ff,
    accent: 0x8bc8ff,
    sunDir: [0.22, 0.34, -0.91],
    cloudSpeed: 0.14,
    cloudStrength: 0.42,
    starStrength: 0.25,
    swirlStrength: 0.14,
  },
  'fahrenheit-daylight': {
    top: 0x0a3478,
    mid: 0x2674c4,
    horizon: 0x99d2f2,
    glow: 0xffe8a8,
    accent: 0xffffff,
    sunDir: [0.42, 0.28, -0.86],
    cloudSpeed: 0.11,
    cloudStrength: 0.48,
    starStrength: 0.0,
    swirlStrength: 0.05,
  },
  'dreams-end-sin': {
    top: 0x0d0308,
    mid: 0x330c12,
    horizon: 0x7c2313,
    glow: 0xd96828,
    accent: 0x6dd6ff,
    sunDir: [0.38, 0.24, -0.89],
    cloudSpeed: 0.08,
    cloudStrength: 0.34,
    starStrength: 0.26,
    swirlStrength: 0.48,
  },
  'bevelle-vault': {
    top: 0x090b22,
    mid: 0x1c1848,
    horizon: 0x463272,
    glow: 0xf4a6dc,
    accent: 0x7bd8ff,
    sunDir: [-0.28, 0.32, -0.9],
    cloudSpeed: 0.04,
    cloudStrength: 0.22,
    starStrength: 0.4,
    swirlStrength: 0.18,
  },
  'macalania-aurora': {
    top: 0x041224,
    mid: 0x0d2f4d,
    horizon: 0x2a697f,
    glow: 0x8ef2de,
    accent: 0x9fc6ff,
    sunDir: [0.18, 0.32, -0.93],
    cloudSpeed: 0.06,
    cloudStrength: 0.3,
    starStrength: 0.72,
    swirlStrength: 0.28,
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
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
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

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = clamp(d.y, -0.35, 1.0);

    // Rich painterly 3-band atmospheric sky gradient
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.05, 0.28, y));
    col = mix(col, uTop, smoothstep(0.24, 0.86, y));

    // Below-horizon atmospheric bounce
    float below = smoothstep(0.02, -0.28, y);
    col = mix(col, uMid * 0.55 + uHorizon * 0.25, below * 0.72);

    vec3 sDir = normalize(uSunDir);
    float sunDot = max(0.0, dot(d, sDir));

    // Spherical UV projection for clouds & nebula swirls
    float az = atan(d.x, -d.z + 1e-5);
    vec2 cloudUv = vec2(az * 1.45 + uTime * uCloudSpeed, y * 4.2);
    float c1 = fbm(cloudUv);
    float c2 = fbm(cloudUv * 2.1 - vec2(uTime * uCloudSpeed * 1.5, 0.4));
    float cloudDensity = c1 * 0.65 + c2 * 0.35;
    float cloudMask = smoothstep(0.38, 0.82, cloudDensity);
    float bandFade = smoothstep(-0.04, 0.16, y) * (1.0 - smoothstep(0.45, 0.92, y));
    vec3 cloudCol = mix(uHorizon * 1.15, uGlow * 0.92 + uAccent * 0.28, clamp(c2, 0.0, 1.0));
    col = mix(col, cloudCol, cloudMask * bandFade * uCloudStrength);

    // Cloud-sea forward-scattered silver lining rim along sunlit / moonlit cloud crests
    float cloudRim = smoothstep(0.30, 0.56, cloudDensity) * (1.0 - smoothstep(0.56, 0.86, cloudDensity));
    float silverPhase = 0.26 + 0.74 * pow(sunDot, 3.2);
    float silverBreath = 0.84 + 0.16 * sin(uTime * 0.46 + c2 * 6.2831);
    col += mix(uGlow, vec3(1.0), 0.46) * cloudRim * bandFade * uCloudStrength * silverPhase * silverBreath * 0.52;

    // Swirling pyrefly / Sin core / dynamic aurora curtain waves
    if (uSwirlStrength > 0.01) {
      float wave = sin(az * 4.0 + uTime * 0.35 + c1 * 4.5) * 0.5 + 0.5;
      float ribbon = pow(wave, 2.5) * smoothstep(0.02, 0.28, y) * (1.0 - smoothstep(0.42, 0.85, y));
      float coreVein = fbm(vec2(az * 2.6 - uTime * 0.12, y * 3.0 + sin(az * 2.0) * 0.4));
      col += mix(uGlow, uAccent, coreVein) * ribbon * uSwirlStrength * 0.62;

      // Secondary undulating vertical aurora curtain folds & harmonic wave shimmer
      float curtainWave = sin(az * 9.0 + uTime * 0.52 + c1 * 5.2) * 0.5 + 0.5;
      float curtainFolds = pow(curtainWave, 3.2) * (0.65 + 0.35 * sin(az * 21.0 - uTime * 0.85 + y * 5.0));
      float curtainBand = smoothstep(0.05, 0.22, y) * (1.0 - smoothstep(0.38, 0.78, y));
      vec3 curtainCol = mix(uGlow, uAccent, smoothstep(0.10, 0.56, y));
      col += curtainCol * curtainFolds * curtainBand * uSwirlStrength * 0.44;
    }

    // Solar / lunar / Sin core horizon corona + subtle dynamic sky-dome horizon atmospheric pulse
    float halo = pow(sunDot, 6.0) * 0.46 + pow(sunDot, 42.0) * 0.65;
    float horizonBand = 1.0 - smoothstep(0.0, 0.32, abs(y));
    float horizonPulse = 0.72 + 0.28 * sin(uTime * 0.36 + az * 1.6);
    float horizonGlow = horizonBand * (0.58 + 0.42 * sin(az * 2.0 + uTime * 0.18)) * horizonPulse;
    float thinRim = pow(1.0 - smoothstep(0.0, 0.13, abs(y)), 2.2) * (0.78 + 0.22 * cos(uTime * 0.52 - az * 2.5));
    col += uGlow * (halo + horizonGlow * 0.17) + mix(uGlow, uAccent, 0.35) * thinRim * 0.11;

    // Crisp dual-layer sub-cell twinkling twilight stars in upper sky
    if (uStarStrength > 0.01 && y > 0.10) {
      float starFade = smoothstep(0.12, 0.46, y) * (1.0 - cloudMask * 0.78);
      vec2 sg1 = vec2(az * 36.0, y * 36.0);
      vec2 sc1 = floor(sg1);
      vec2 sf1 = fract(sg1);
      float h1 = hash21(sc1);
      if (h1 > 0.962) {
        vec2 jitter1 = vec2(hash21(sc1 + 17.3), hash21(sc1 + 41.7)) * 0.56 + 0.22;
        float core1 = smoothstep(0.24, 0.02, length(sf1 - jitter1));
        float twinkle1 = 0.52 + 0.48 * sin(uTime * (1.9 + h1 * 3.4) + h1 * 120.0);
        vec3 starTint1 = mix(vec3(1.0, 0.95, 0.86), mix(vec3(1.0), uAccent, 0.45), fract(h1 * 31.7));
        col += starTint1 * core1 * twinkle1 * starFade * uStarStrength * 0.95;
      }

      vec2 sg2 = vec2(az * 76.0, y * 76.0);
      vec2 sc2 = floor(sg2);
      vec2 sf2 = fract(sg2);
      float h2 = hash21(sc2 + 91.1);
      if (h2 > 0.972) {
        vec2 jitter2 = vec2(hash21(sc2 + 5.7), hash21(sc2 + 29.3)) * 0.54 + 0.23;
        float core2 = smoothstep(0.28, 0.03, length(sf2 - jitter2));
        float twinkle2 = 0.58 + 0.42 * cos(uTime * (2.6 + h2 * 2.8) + h2 * 95.0);
        col += mix(vec3(1.0), uAccent, 0.32) * core2 * twinkle2 * starFade * uStarStrength * 0.56;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SpiraSkyDomeHandle {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  setPreset(preset: SpiraSkyPreset): void;
  lerpToward(preset: SpiraSkyPreset, alpha: number): void;
  update(clock: number): void;
  dispose(): void;
}

export function createSpiraSkyDome(preset: SpiraSkyPreset, radius = 230): SpiraSkyDomeHandle {
  const theme = SPIRA_SKY_THEMES[preset];
  const geo = new SphereGeometry(radius, 40, 24);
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
    },
  });
  const mesh = new Mesh(geo, material);
  mesh.name = `spira-sky-dome:${preset}`;
  mesh.frustumCulled = false;

  const tmpColor = new Color();
  const tmpDir = new Vector3();

  return {
    mesh,
    material,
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
    },
    update(clock: number): void {
      material.uniforms['uTime']!.value = clock * (eyeCandy.reduceMotion ? 0.25 : 1.0);
    },
    dispose(): void {
      geo.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}

// ---------------------------------------------------------------------------
// Soft Additive Volumetric Light Shafts
// ---------------------------------------------------------------------------

const SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mv.xyz);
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

  void main() {
    float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.75);
    float vertical = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float striation = 0.78
      + 0.14 * sin(uTime * 0.72 + uPhase + vUv.x * 12.5663)
      + 0.08 * cos(uTime * 0.48 - uPhase * 0.6 + vUv.y * 6.2831);
    float alpha = edge * vertical * striation * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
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
    const geo = new ConeGeometry(s.radius, s.height, 20, 1, true);
    const mat = new ShaderMaterial({
      vertexShader: SHAFT_VERT,
      fragmentShader: SHAFT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uColor: { value: new Color(colorHex) },
        uOpacity: { value: s.opacity ?? 0.14 },
        uTime: { value: 0 },
        uPhase: { value: idx * 1.7 },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(s.pos[0], s.pos[1] + s.height * 0.5, s.pos[2]);
    mesh.rotation.set(s.tiltX ?? 0, 0, s.tiltZ ?? -0.22);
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
