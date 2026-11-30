/**
 * Ambient 3D Spira Pyreflies — floating luminous spirit motes with soft radial
 * bokeh glow, gentle curl drift, and per-arena color palettes.
 *
 * Designed for both battle arenas and the living 3D Title Screen. Pure Three.js,
 * zero external textures needed.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';

export type PyreflyTheme =
  | 'macalania'
  | 'gagazet'
  | 'fahrenheit'
  | 'zanarkand'
  | 'dreams-end'
  | 'bevelle'
  | 'title';

export interface PyreflyOptions {
  readonly theme: PyreflyTheme;
  readonly count?: number;
  readonly radius?: number;
  readonly height?: number;
  readonly minY?: number;
  readonly center?: readonly [number, number, number];
  readonly sizeScale?: number;
}

interface ThemeColors {
  readonly primary: number;
  readonly secondary: number;
  readonly accent: number;
  readonly speed: number;
  readonly drift: number;
}

const THEMES: Readonly<Record<PyreflyTheme, ThemeColors>> = {
  macalania: { primary: 0x7ef2ff, secondary: 0xffe291, accent: 0xb7ffd8, speed: 0.32, drift: 0.9 },
  gagazet: { primary: 0xa8dcff, secondary: 0xffdf8e, accent: 0xffffff, speed: 0.45, drift: 1.3 },
  fahrenheit: { primary: 0xfff0b8, secondary: 0x9de6ff, accent: 0xffffff, speed: 0.55, drift: 1.6 },
  zanarkand: { primary: 0xffd578, secondary: 0x99e0ff, accent: 0xdf9cff, speed: 0.28, drift: 0.75 },
  'dreams-end': { primary: 0xff9b54, secondary: 0xffe28a, accent: 0x79e2ff, speed: 0.42, drift: 1.1 },
  bevelle: { primary: 0xe6a8ff, secondary: 0xffc6e0, accent: 0xffe69c, speed: 0.34, drift: 0.85 },
  title: { primary: 0xffe394, secondary: 0x8be9ff, accent: 0xf9c8ff, speed: 0.24, drift: 0.7 },
};

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uMinY;
  uniform float uSpeed;
  uniform float uDrift;
  uniform float uSizeScale;
  uniform vec3 uVortexPos;
  uniform float uVortexStrength;
  attribute vec3 aSeed;
  attribute vec3 aColor;
  attribute float aSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec3 p = position;
    float phase = aSeed.x * 6.2831853;
    float rate = 0.55 + aSeed.y * 0.9;
    float rise = mod(p.y - uMinY + uTime * uSpeed * rate, uHeight);
    p.y = uMinY + rise;

    float swayT = uTime * (0.45 + aSeed.z * 0.5) + phase;
    p.x += sin(swayT) * uDrift * (0.35 + aSeed.z * 0.65);
    p.z += cos(swayT * 0.83 + aSeed.y * 5.0) * uDrift * (0.35 + aSeed.x * 0.65);

    // Interactive FFX Sending pyrefly curl-vortex responding to pointer/focus in 3D space
    float vortexGlow = 0.0;
    if (uVortexStrength > 0.005) {
      vec3 toV = p - uVortexPos;
      float d = length(toV);
      float pull = exp(-d * d * 0.042) * uVortexStrength;
      if (pull > 0.005) {
        float ang = pull * (1.8 + aSeed.x * 1.4);
        float ca = cos(ang);
        float sa = sin(ang);
        vec2 rotXZ = vec2(toV.x * ca - toV.z * sa, toV.x * sa + toV.z * ca);
        p.x = uVortexPos.x + rotXZ.x * (1.0 - pull * 0.22);
        p.z = uVortexPos.z + rotXZ.y * (1.0 - pull * 0.22);
        p.y += pull * (0.65 + aSeed.y * 0.75);
        vortexGlow = clamp(pull * 1.35, 0.0, 1.0);
      }
    }

    // Softly fade in near the floor and fade out near the top of the rise band
    float normY = rise / max(uHeight, 0.001);
    float edgeFade = smoothstep(0.0, 0.14, normY) * (1.0 - smoothstep(0.80, 1.0, normY));
    float twinkle = 0.62 + 0.38 * sin(uTime * (2.1 + aSeed.y * 2.4) + phase * 2.0);
    vAlpha = clamp(edgeFade * twinkle * (1.0 + vortexGlow * 0.55), 0.0, 1.35);
    // Gentle FFX Farplane iridescence shifting subtly between sapphire-cyan and warm gold
    float shift = 0.5 + 0.5 * sin(uTime * 1.1 + phase * 1.7);
    vColor = mix(aColor, vec3(aColor.b * 0.95 + 0.12, aColor.g * 0.98 + 0.05, aColor.r * 0.92 + 0.12), shift * 0.22);
    vColor = mix(vColor, vec3(0.75, 0.96, 1.0), vortexGlow * 0.38);
    vSparkle = smoothstep(0.85, 1.9, aSize) * (0.55 + 0.45 * twinkle) + vortexGlow * 0.75;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float dist = max(1.5, -mvPos.z);
    gl_PointSize = clamp(aSize * uSizeScale * (1.0 + vortexGlow * 0.35) * (195.0 / dist), 2.8, 52.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uGlowBoost;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 9.5);
    float halo = pow(max(0.0, 1.0 - d), 2.4) * 0.52;
    // Delicate 4-point optical diffraction star-cross flare on hero-sized Spira pyreflies
    float crossH = exp(-abs(uv.y) * 24.0) * exp(-abs(uv.x) * 4.5);
    float crossV = exp(-abs(uv.x) * 24.0) * exp(-abs(uv.y) * 4.5);
    float star = (crossH + crossV) * 0.42 * vSparkle * (1.0 - d);
    float bokehRing = smoothstep(0.45, 0.72, d) * (1.0 - smoothstep(0.72, 0.96, d)) * 0.18 * vSparkle;
    float lum = core + halo + star + bokehRing;
    vec3 col = mix(vColor, vec3(1.0, 0.99, 0.94), clamp(core * 0.75 + star * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * (1.22 + core * 0.65) * uGlowBoost, lum * vAlpha);
  }
`;

/** Deterministic PRNG so snapshots are crisp and reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SpiraPyreflies {
  readonly points: Points;
  private readonly geometry: BufferGeometry;
  private readonly material: ShaderMaterial;
  private speedMult = 1.0;
  private phaseTime = 0;
  private lastTimeSec: number | null = null;

  constructor(opts: PyreflyOptions) {
    const palette = THEMES[opts.theme];
    const count = opts.count ?? 180;
    const radius = opts.radius ?? 14;
    const height = opts.height ?? 9;
    const minY = opts.minY ?? 0.05;
    const cx = opts.center?.[0] ?? 0;
    const cy = opts.center?.[1] ?? 0;
    const cz = opts.center?.[2] ?? -2;

    const rng = mulberry32(opts.theme.split('').reduce((s, c) => s * 31 + c.charCodeAt(0), 1337));
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    const c1 = new Color(palette.primary);
    const c2 = new Color(palette.secondary);
    const c3 = new Color(palette.accent);
    const tmp = new Color();

    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(rng()) * radius;
      const theta = rng() * Math.PI * 2;
      positions[i * 3] = cx + Math.cos(theta) * r;
      positions[i * 3 + 1] = cy + minY + rng() * height;
      positions[i * 3 + 2] = cz + Math.sin(theta) * r;

      seeds[i * 3] = rng();
      seeds[i * 3 + 1] = rng();
      seeds[i * 3 + 2] = rng();

      const pick = rng();
      if (pick < 0.55) tmp.copy(c1).lerp(c2, rng() * 0.35);
      else if (pick < 0.85) tmp.copy(c2).lerp(c1, rng() * 0.3);
      else tmp.copy(c3);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;

      sizes[i] = 0.55 + Math.pow(rng(), 2.2) * 1.65;
    }

    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(positions, 3));
    this.geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));
    this.geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
    this.geometry.setAttribute('aSize', new BufferAttribute(sizes, 1));

    this.material = new ShaderMaterial({
      name: `spira-pyreflies-${opts.theme}`,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uHeight: { value: height },
        uMinY: { value: cy + minY },
        uSpeed: { value: palette.speed },
        uDrift: { value: palette.drift },
        uSizeScale: { value: opts.sizeScale ?? 1.0 },
        uVortexPos: { value: new Vector3(0, -999, 0) },
        uVortexStrength: { value: 0 },
        uGlowBoost: { value: 1.0 },
      },
    });

    this.points = new Points(this.geometry, this.material);
    this.points.name = `spira-pyreflies:${opts.theme}`;
    this.points.frustumCulled = false;
    this.points.renderOrder = 25;
  }

  /** Swirl nearby pyreflies in a gentle 3D FFX Sending curl-vortex (strength 0..1). */
  setVortex(x: number, y: number, z: number, strength: number): void {
    (this.material.uniforms['uVortexPos']!.value as Vector3).set(x, y, z);
    this.material.uniforms['uVortexStrength']!.value = Math.max(0, Math.min(1.5, strength));
  }

  /** Scale pyrefly rise velocity & luminescence smoothly (e.g., as a boss enters crisis phase). */
  setIntensity(speedMult: number, glowMult: number): void {
    this.speedMult = Math.max(0.25, Math.min(3.0, speedMult));
    this.material.uniforms['uGlowBoost']!.value = Math.max(0.5, Math.min(2.2, glowMult));
  }

  update(timeSec: number): void {
    if (this.lastTimeSec === null) {
      this.phaseTime = timeSec;
    } else {
      const dt = Math.max(0, Math.min(0.1, timeSec - this.lastTimeSec));
      this.phaseTime += dt * this.speedMult;
    }
    this.lastTimeSec = timeSec;
    this.material.uniforms['uTime']!.value = this.phaseTime;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
