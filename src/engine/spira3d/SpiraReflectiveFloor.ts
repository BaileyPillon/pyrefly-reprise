/**
 * Reusable Planar Reflective Floor (`src/engine/spira3d/SpiraReflectiveFloor.ts`).
 *
 * Modeled on Frozen Lake Macalania's `MirrorIce` (`lake3d/ice.ts`), wrapping Three.js
 * `Reflector` with custom painterly PBR water/obsidian/marble shaders so bosses,
 * heroes, pillars, skies, and spell bursts reflect cleanly on the arena floor.
 *
 * Presets:
 *  - `zanarkand-water`: sunken lapis water sanctuary with concentric golden Fayth rings & gentle ripples
 *  - `obsidian-wet`: dark crystalline Blitzball platform with glowing amber-cyan pyrefly fissures & wet sheen
 *  - `bevelle-tile`: polished dark machina marble reflection for Bevelle Underground
 */

import { CircleGeometry, Color, DoubleSide, ShaderMaterial, type Camera, type Scene, type WebGLRenderer } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export type ReflectiveFloorPreset = 'zanarkand-water' | 'obsidian-wet' | 'bevelle-tile';

const REFL_VERT = /* glsl */ `
  uniform mat4 textureMatrix;
  varying vec4 vProj;
  varying vec3 vWP;
  void main() {
    vProj = textureMatrix * vec4(position, 1.0);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const REFL_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform float uRadius;
  uniform vec3 uBaseColor;
  uniform vec3 uEdgeColor;
  uniform vec3 uRuneColor;
  uniform vec3 uAccentColor;
  uniform float uMirrorLow;
  uniform float uMirrorHigh;
  uniform float uRippleAmp;
  uniform float uRuneStrength;
  uniform float uCrackStrength;
  varying vec4 vProj;
  varying vec3 vWP;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + 7.13;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vWP.xz;
    float r = length(p);
    float normR = clamp(r / max(0.1, uRadius), 0.0, 1.0);

    vec3 V = normalize(cameraPosition - vWP);
    float fresnel = mix(uMirrorLow, uMirrorHigh, pow(1.0 - clamp(V.y, 0.0, 1.0), 3.2));

    // Gentle animated water ripple / surface undulation
    float rip1 = sin(r * 2.2 - uTime * 1.45) * 0.5 + 0.5;
    float rip2 = fbm(p * 0.65 + vec2(uTime * 0.12, -uTime * 0.09)) - 0.5;
    vec2 distort = vec2(
      rip2 + (rip1 - 0.5) * 0.35,
      (fbm(p * 0.65 + vec2(-uTime * 0.1, uTime * 0.14)) - 0.5)
    ) * uRippleAmp;

    // 3-tap soft reflection sample
    vec3 refl = vec3(0.0);
    for (int i = -1; i <= 1; i++) {
      vec4 pj = vProj;
      pj.xy += (distort + vec2(0.0, float(i) * 0.0022)) * pj.w;
      refl += texture2DProj(tDiffuse, pj).rgb;
    }
    refl /= 3.0;

    // Subtle stone / water body texture
    float grain = fbm(p * 1.35);
    vec3 body = mix(uBaseColor, uEdgeColor, smoothstep(0.35, 0.96, normR));
    body *= 0.86 + grain * 0.28;

    // Illuminated concentric Zanarkand Fayth rings inlaid beneath the water
    vec3 glow = vec3(0.0);
    if (uRuneStrength > 0.01) {
      float ang = atan(p.y, p.x);
      float ringA = smoothstep(0.14, 0.0, abs(r - 4.4));
      float ringB = smoothstep(0.12, 0.0, abs(r - 8.6));
      float ringC = smoothstep(0.18, 0.0, abs(r - 13.4));
      float ticksA = smoothstep(0.42, 0.78, sin(ang * 24.0 + uTime * 0.25)) * smoothstep(0.32, 0.0, abs(r - 4.4));
      float ticksB = smoothstep(0.45, 0.82, sin(ang * 36.0 - uTime * 0.18)) * smoothstep(0.38, 0.0, abs(r - 8.6));
      float spokes = smoothstep(0.965, 0.995, abs(sin(ang * 4.0))) * smoothstep(2.4, 4.4, r) * (1.0 - smoothstep(12.2, 13.8, r));
      float pulse = 0.76 + 0.24 * sin(uTime * 1.5 - r * 0.45);
      float runeMask = (ringA + ringB * 0.85 + ringC * 0.7 + ticksA * 0.7 + ticksB * 0.6 + spokes * 0.35) * pulse;
      glow += mix(uRuneColor, uAccentColor, smoothstep(4.0, 13.0, r)) * runeMask * uRuneStrength;
    }

    // Glowing obsidian pyrefly magma / Blitzball court fissures (Dream's End)
    if (uCrackStrength > 0.01) {
      float n1 = fbm(p * 0.55 + vec2(1.4, 2.7));
      float ridge = 1.0 - smoothstep(0.0, 0.045, abs(n1 - 0.5));
      float courtRing = smoothstep(0.14, 0.0, abs(r - 5.2)) + smoothstep(0.16, 0.0, abs(r - 10.6));
      float fissurePulse = 0.72 + 0.28 * sin(uTime * 2.1 + n1 * 9.0);
      glow += mix(uRuneColor, uAccentColor, smoothstep(0.2, 0.8, grain)) * (ridge * 0.85 + courtRing * 0.55) * fissurePulse * uCrackStrength;
    }

    float edgeFade = 1.0 - smoothstep(0.76, 1.0, normR);
    vec3 finalCol = mix(body, refl * 0.92 + body * 0.14, fresnel * (0.45 + 0.55 * edgeFade)) + glow;

    // Gentle radial edge darkening to blend into perimeter stonework
    finalCol = mix(uEdgeColor * 0.75, finalCol, 0.35 + 0.65 * edgeFade);
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

interface FloorPresetConfig {
  readonly baseColor: number;
  readonly edgeColor: number;
  readonly runeColor: number;
  readonly accentColor: number;
  readonly mirrorLow: number;
  readonly mirrorHigh: number;
  readonly rippleAmp: number;
  readonly runeStrength: number;
  readonly crackStrength: number;
}

const PRESETS: Readonly<Record<ReflectiveFloorPreset, FloorPresetConfig>> = {
  'zanarkand-water': {
    baseColor: 0x0b1228,
    edgeColor: 0x161430,
    runeColor: 0xffd27a,
    accentColor: 0x86c8ff,
    mirrorLow: 0.36,
    mirrorHigh: 0.86,
    rippleAmp: 0.011,
    runeStrength: 0.62,
    crackStrength: 0,
  },
  'obsidian-wet': {
    baseColor: 0x14101a,
    edgeColor: 0x261214,
    runeColor: 0xffa642,
    accentColor: 0x6ee4ff,
    mirrorLow: 0.22,
    mirrorHigh: 0.66,
    rippleAmp: 0.004,
    runeStrength: 0,
    crackStrength: 0.72,
  },
  'bevelle-tile': {
    baseColor: 0x101324,
    edgeColor: 0x1d1633,
    runeColor: 0xdca4ff,
    accentColor: 0x7bdcff,
    mirrorLow: 0.28,
    mirrorHigh: 0.76,
    rippleAmp: 0.005,
    runeStrength: 0.32,
    crackStrength: 0,
  },
};

export interface SpiraReflectiveFloorOptions {
  readonly preset: ReflectiveFloorPreset;
  readonly radius: number;
  readonly quality?: 'low' | 'high';
  readonly segments?: number;
}

export class SpiraReflectiveFloor {
  readonly mesh: Reflector;
  private readonly mat: ShaderMaterial;
  private readonly geo: CircleGeometry;

  constructor(opts: SpiraReflectiveFloorOptions) {
    const cfg = PRESETS[opts.preset];
    const isLow = opts.quality === 'low';
    const w = isLow ? 512 : 1024;
    const h = isLow ? 288 : 576;

    const shader = {
      name: `spira-refl:${opts.preset}`,
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uTime: { value: 0 },
        uRadius: { value: opts.radius },
        uBaseColor: { value: new Color(cfg.baseColor) },
        uEdgeColor: { value: new Color(cfg.edgeColor) },
        uRuneColor: { value: new Color(cfg.runeColor) },
        uAccentColor: { value: new Color(cfg.accentColor) },
        uMirrorLow: { value: cfg.mirrorLow },
        uMirrorHigh: { value: cfg.mirrorHigh },
        uRippleAmp: { value: cfg.rippleAmp },
        uRuneStrength: { value: cfg.runeStrength },
        uCrackStrength: { value: cfg.crackStrength },
      },
      vertexShader: REFL_VERT,
      fragmentShader: REFL_FRAG,
    };

    this.geo = new CircleGeometry(opts.radius, opts.segments ?? 72);
    this.mesh = new Reflector(this.geo, {
      textureWidth: w,
      textureHeight: h,
      multisample: isLow ? 0 : 4,
      clipBias: 0.003,
      shader,
    });
    this.mesh.name = `spira-reflective-floor:${opts.preset}`;
    this.mesh.rotation.x = -Math.PI / 2;
    this.mat = this.mesh.material as ShaderMaterial;
    this.mat.side = DoubleSide;

    const origBefore = this.mesh.onBeforeRender;
    this.mesh.onBeforeRender = (renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry, material, group): void => {
      origBefore.call(this.mesh, renderer, scene, camera, geometry, material, group);
    };
  }

  update(clock: number): void {
    this.mat.uniforms['uTime']!.value = clock;
  }

  dispose(): void {
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}
