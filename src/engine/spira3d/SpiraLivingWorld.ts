/**
 * Living & Breathing Spira World Atmosphere (`src/engine/spira3d/SpiraLivingWorld.ts`).
 *
 * Elevates authentic Square Enix FFX / FFX-2 3D stages into a living 2026 world with
 * bespoke, lore-accurate procedural GLSL environmental motion & dynamic lighting per arena:
 *  - `campfire` (Zanarkand Ruins): diagonal amber sunset god-rays & rising Farplane Sending ribbons
 *  - `fahrenheit` (Airship Foredeck): rushing 2-layer FBM cumulus cloud sea, high-altitude wind streaks & Evrae aura
 *  - `zanarkand` (Zanarkand Dome): cathedral golden-violet god-rays, floating Spiran Fayth Mandala halos & altar light
 *  - `dreams-end` (Inside Sin): shimmering Farplane liquid-memory floor caustics, live Yu Pagoda -> BFA energy tethers & Sin core glow
 *  - `gagazet` (Mt. Gagazet): driving alpine snow-mist wind sheets, glacial sunbeams & pulsing Mortiorchis light
 *  - `macalania` (Frozen Lake): shimmering vertical emerald-cyan aurora curtains & diamond ice-glitter mist
 *  - `bevelle` (FFX-2 Underground): machina cathedral prism god-rays, floating Gullwings Garment-Grid rings & Mega-Flare pulse
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  PointLight,
  Points,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';

export type LivingWorldTheme =
  | 'campfire'
  | 'fahrenheit'
  | 'zanarkand'
  | 'dreams-end'
  | 'gagazet'
  | 'macalania'
  | 'bevelle';

export interface LivingWorldOptions {
  readonly theme: LivingWorldTheme;
  readonly lowEffects?: boolean;
}

// ============================================================================
// 1. Soft Fresnel-Feathered Volumetric God-Ray Shader (zero hard cylinder edges)
// ============================================================================
const GODRAY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GODRAY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    // Soft Fresnel radial falloff so cylinder walls dissolve seamlessly into air
    float fres = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.75);
    // Smooth top/bottom vertical fade
    float vFade = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    // Animated subtle light-curtain striations
    float angle = vUv.x * 6.2831853;
    float rays = 0.65
      + 0.22 * sin(angle * 3.0 + uTime * 0.35 + uPhase)
      + 0.13 * cos(angle * 5.0 - uTime * 0.48 + vUv.y * 4.0);
    float dust = 0.85 + 0.15 * sin(vUv.y * 14.0 - uTime * 1.15 + uPhase * 2.0);
    float alpha = clamp(fres * vFade * rays * dust * uOpacity, 0.0, 0.55);
    if (alpha < 0.004) discard;
    vec3 col = mix(uColorB, uColorA, vUv.y);
    gl_FragColor = vec4(col, alpha);
  }
`;

// ============================================================================
// 2. Rushing Volumetric FBM Cloud Sea Shader (Fahrenheit Airship)
// ============================================================================
const CLOUD_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform vec3 uSunColor;
  uniform vec3 uShadowColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float dist = length(centered);
    float edgeFade = 1.0 - smoothstep(0.42, 0.98, dist);
    if (edgeFade < 0.01) discard;

    vec2 flow = vUv * vec2(7.5, 7.5) + vec2(uTime * uSpeed, uTime * uSpeed * 0.42);
    float n1 = fbm(flow);
    float n2 = fbm(flow * 1.85 - vec2(uTime * uSpeed * 0.5, 0.0) + n1 * 0.65);
    float billow = smoothstep(0.32, 0.82, n1 * 0.65 + n2 * 0.45);
    float ridge = smoothstep(0.55, 0.92, n2);

    vec3 col = mix(uShadowColor, uSunColor, billow * 0.78 + ridge * 0.32);
    float alpha = billow * edgeFade * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// ============================================================================
// 3. Farplane Liquid-Memory Water Caustics Overlay (Dream's End Battle Floor)
// ============================================================================
const CAUSTIC_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CAUSTIC_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorWarm;
  uniform vec3 uColorCool;
  uniform float uOpacity;
  varying vec2 vUv;

  float causticPattern(vec2 p, float t) {
    vec2 i = p;
    float c = 0.0;
    float inten = 0.055;
    for (int n = 0; n < 4; n++) {
      float fn = float(n + 1);
      float tn = t * (0.45 - 0.08 * fn);
      i = p + vec2(cos(tn - i.x) + sin(tn + i.y), sin(tn - i.y) + cos(tn + i.x));
      c += 1.0 / max(0.15, length(vec2(p.x / (sin(i.x + tn) / inten), p.y / (cos(i.y + tn) / inten))));
    }
    c /= 4.0;
    return pow(clamp(1.15 - pow(c, 1.3), 0.0, 1.0), 5.0);
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float mask = (1.0 - smoothstep(0.45, 1.0, r)) * smoothstep(0.02, 0.16, r);
    if (mask < 0.01) discard;

    vec2 p = centered * 3.8;
    float c1 = causticPattern(p + vec2(uTime * 0.07, -uTime * 0.05), uTime * 0.9);
    float c2 = causticPattern(p * 1.35 - vec2(uTime * 0.05, uTime * 0.08), uTime * 0.72 + 2.1);
    float net = clamp(c1 * 0.65 + c2 * 0.55, 0.0, 1.0);
    float shimmer = 0.5 + 0.5 * sin(r * 7.0 - uTime * 1.6 + centered.x * 2.5);
    vec3 col = mix(uColorWarm, uColorCool, shimmer * 0.55);
    float alpha = net * mask * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

// ============================================================================
// 4. Sacred Spiran Mandala / Gullwings Prism Halo Ring Shader
// ============================================================================
const MANDALA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MANDALA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uSpokes;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.58) discard;
    float ang = atan(p.y, p.x);

    float outerLine = smoothstep(0.045, 0.0, abs(r - 0.94));
    float innerLine = smoothstep(0.04, 0.0, abs(r - 0.66));
    float runeBand = smoothstep(0.68, 0.74, r) * (1.0 - smoothstep(0.86, 0.92, r));
    float spokes = pow(0.5 + 0.5 * cos(ang * uSpokes + uTime * 0.4), 5.0);
    float ticks = pow(0.5 + 0.5 * cos(ang * uSpokes * 3.0 - uTime * 0.6), 4.0) * 0.5;
    float pattern = max(max(outerLine, innerLine), runeBand * (spokes * 0.85 + ticks));
    float breathe = 0.75 + 0.25 * sin(uTime * 1.4 + ang * 2.0);
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(ang * 2.0 - uTime * 0.7));
    float alpha = clamp(pattern * breathe * uOpacity, 0.0, 0.72);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * 1.4, alpha);
  }
`;

// ============================================================================
// 6. Drifting Ground Snow-Mist / Blizzard Wind Sheet Shader (Mt. Gagazet)
// ============================================================================
const MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uPhase;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    float xFade = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
    float yFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    vec2 uv1 = vec2(vUv.x * 3.8 + uTime * 0.42 + uPhase, vUv.y * 2.2 - uTime * 0.08);
    vec2 uv2 = vec2(vUv.x * 7.2 + uTime * 0.75 - uPhase, vUv.y * 4.0 + uTime * 0.06);
    float wisp = noise(uv1) * 0.62 + noise(uv2) * 0.38;
    float alpha = smoothstep(0.32, 0.85, wisp) * xFade * yFade * uOpacity;
    if (alpha < 0.006) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

// ============================================================================
// 7. Shimmering Aurora Curtain Shader (Lake Macalania)
// ============================================================================
const AURORA_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.z += sin(uv.x * 6.2831 + uTime * 0.45 + uPhase) * 3.2;
    p.y += cos(uv.x * 4.5 - uTime * 0.32 + uPhase) * 1.1;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const AURORA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uPhase;
  varying vec2 vUv;

  void main() {
    float hFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
    float vFade = smoothstep(0.0, 0.28, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.65);
    float fold = 0.55
      + 0.28 * sin(vUv.x * 18.0 + uTime * 0.72 + uPhase)
      + 0.17 * cos(vUv.x * 31.0 - uTime * 0.95 + vUv.y * 2.5);
    float shimmer = pow(clamp(fold, 0.0, 1.0), 1.7);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, vUv.y));
    float alpha = clamp(hFade * vFade * shimmer * uOpacity, 0.0, 0.45);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

// ============================================================================
// 8. Wind-Driven Blizzard Flakes / Airship Speed Sparks Shader
// ============================================================================
const WIND_PARTICLES_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uVelocity;
  uniform vec3 uSpan;
  uniform vec3 uCenter;
  uniform float uSize;
  attribute vec3 aSeed;
  varying float vAlpha;

  void main() {
    vec3 p = position + uVelocity * (uTime * (0.75 + aSeed.x * 0.65));
    // Wrap smoothly inside bounding volume
    p = uCenter + mod(p - uCenter + uSpan * 0.5, uSpan) - uSpan * 0.5;
    p.y += sin(uTime * 1.8 + aSeed.y * 6.2831) * 0.22;

    vec3 norm = abs((p - uCenter) / max(uSpan * 0.5, vec3(0.01)));
    float boxFade = (1.0 - smoothstep(0.72, 1.0, norm.x))
      * (1.0 - smoothstep(0.75, 1.0, norm.y))
      * (1.0 - smoothstep(0.72, 1.0, norm.z));
    vAlpha = boxFade * (0.45 + 0.55 * aSeed.z);

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float dist = max(1.5, -mvPos.z);
    gl_PointSize = clamp(uSize * (0.65 + aSeed.x * 0.9) * (90.0 / dist), 1.6, 14.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WIND_PARTICLES_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float glow = exp(-d * d * 4.5);
    gl_FragColor = vec4(uColor, glow * vAlpha * uOpacity);
  }
`;

export class SpiraLivingWorld {
  readonly group = new Group();
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: ShaderMaterial[] = [];
  private readonly lights: Array<{ light: PointLight; base: number; freq: number; amp: number; phase: number }> = [];
  private readonly rotators: Array<{ mesh: Mesh; speed: number }> = [];
  private disposed = false;

  constructor(opts: LivingWorldOptions) {
    this.group.name = `spira-living-world:${opts.theme}`;
    const low = opts.lowEffects === true;

    switch (opts.theme) {
      case 'campfire':
        this.buildCampfire(low);
        break;
      case 'fahrenheit':
        this.buildFahrenheit(low);
        break;
      case 'zanarkand':
        this.buildZanarkand(low);
        break;
      case 'dreams-end':
        this.buildDreamsEnd(low);
        break;
      case 'gagazet':
        this.buildGagazet(low);
        break;
      case 'macalania':
        this.buildMacalania(low);
        break;
      case 'bevelle':
        this.buildBevelle(low);
        break;
    }
  }

  private addGodRay(cfg: {
    pos: readonly [number, number, number];
    topR: number;
    botR: number;
    height: number;
    rotZ?: number;
    rotX?: number;
    colorA: number;
    colorB: number;
    opacity: number;
    phase?: number;
  }): void {
    const geo = new CylinderGeometry(cfg.topR, cfg.botR, cfg.height, 24, 1, true);
    const mat = new ShaderMaterial({
      vertexShader: GODRAY_VERT,
      fragmentShader: GODRAY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new Color(cfg.colorA) },
        uColorB: { value: new Color(cfg.colorB) },
        uOpacity: { value: cfg.opacity },
        uPhase: { value: cfg.phase ?? 0 },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    if (cfg.rotZ) mesh.rotation.z = cfg.rotZ;
    if (cfg.rotX) mesh.rotation.x = cfg.rotX;
    mesh.frustumCulled = false;
    mesh.renderOrder = 14;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
  }

  private addMandala(cfg: {
    pos: readonly [number, number, number];
    radius: number;
    colorA: number;
    colorB: number;
    opacity: number;
    spokes: number;
    spinSpeed: number;
    tiltX?: number;
  }): void {
    const geo = new RingGeometry(cfg.radius * 0.56, cfg.radius, 64, 1);
    const mat = new ShaderMaterial({
      vertexShader: MANDALA_VERT,
      fragmentShader: MANDALA_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new Color(cfg.colorA) },
        uColorB: { value: new Color(cfg.colorB) },
        uOpacity: { value: cfg.opacity },
        uSpokes: { value: cfg.spokes },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    mesh.rotation.x = cfg.tiltX ?? Math.PI / 2;
    mesh.frustumCulled = false;
    mesh.renderOrder = 15;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.rotators.push({ mesh, speed: cfg.spinSpeed });
    this.group.add(mesh);
  }

  private addWindParticles(cfg: {
    count: number;
    center: readonly [number, number, number];
    span: readonly [number, number, number];
    velocity: readonly [number, number, number];
    color: number;
    size: number;
    opacity: number;
    seed: number;
  }): void {
    let s = cfg.seed >>> 0;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const pos = new Float32Array(cfg.count * 3);
    const seeds = new Float32Array(cfg.count * 3);
    for (let i = 0; i < cfg.count; i++) {
      pos[i * 3] = cfg.center[0] + (rnd() - 0.5) * cfg.span[0];
      pos[i * 3 + 1] = cfg.center[1] + (rnd() - 0.5) * cfg.span[1];
      pos[i * 3 + 2] = cfg.center[2] + (rnd() - 0.5) * cfg.span[2];
      seeds[i * 3] = rnd();
      seeds[i * 3 + 1] = rnd();
      seeds[i * 3 + 2] = rnd();
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new BufferAttribute(seeds, 3));
    const mat = new ShaderMaterial({
      vertexShader: WIND_PARTICLES_VERT,
      fragmentShader: WIND_PARTICLES_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uVelocity: { value: new Vector3(...cfg.velocity) },
        uSpan: { value: new Vector3(...cfg.span) },
        uCenter: { value: new Vector3(...cfg.center) },
        uSize: { value: cfg.size },
        uColor: { value: new Color(cfg.color) },
        uOpacity: { value: cfg.opacity },
      },
    });
    const pts = new Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 22;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(pts);
  }

  private addPulsingLight(color: number, pos: readonly [number, number, number], base: number, distance: number, freq: number, amp: number, phase = 0): void {
    const light = new PointLight(color, base, distance, 1.55);
    light.position.set(pos[0], pos[1], pos[2]);
    this.lights.push({ light, base, freq, amp, phase });
    this.group.add(light);
  }

  // --------------------------------------------------------------------------
  // 1. ZANARKAND RUINS CAMPFIRE (Title Vista)
  // --------------------------------------------------------------------------
  private buildCampfire(low: boolean): void {
    // Diagonal golden-amber twilight god-rays filtering over ruined Zanarkand viaducts
    this.addGodRay({
      pos: [12, 11, -34],
      topR: 3.4,
      botR: 7.2,
      height: 30,
      rotZ: -0.34,
      colorA: 0xffc778,
      colorB: 0x8b68c4,
      opacity: 0.14,
      phase: 0.4,
    });
    this.addGodRay({
      pos: [22, 13, -46],
      topR: 4.5,
      botR: 9.0,
      height: 36,
      rotZ: -0.38,
      colorA: 0xffb35c,
      colorB: 0x62509e,
      opacity: 0.11,
      phase: 2.1,
    });

    // Iconic FFX Farplane Sending pyrefly vortex spiraling softly upward out of ruined Zanarkand!
    this.addWindParticles({
      count: low ? 45 : 130,
      center: [6.8, 5.4, -17.5],
      span: [9.5, 13.0, 9.5],
      velocity: [0.35, 0.92, -0.22],
      color: 0x9cf2ff,
      size: 2.1,
      opacity: 0.72,
      seed: 3141,
    });
    if (!low) {
      this.addWindParticles({
        count: 95,
        center: [10.5, 6.2, -23.0],
        span: [11.0, 14.5, 10.0],
        velocity: [-0.28, 0.78, -0.18],
        color: 0xffe296,
        size: 1.9,
        opacity: 0.65,
        seed: 6283,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 2. THE FAHRENHEIT AIRSHIP (Evrae Battle + Title Vista)
  // --------------------------------------------------------------------------
  private buildFahrenheit(low: boolean): void {
    // Two-layer rushing volumetric FBM cloud sea far beneath the Fahrenheit hull!
    const addCloudLayer = (y: number, size: number, speed: number, sunHex: number, shadowHex: number, opacity: number) => {
      const geo = new PlaneGeometry(size, size, 1, 1);
      const mat = new ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: speed },
          uSunColor: { value: new Color(sunHex) },
          uShadowColor: { value: new Color(shadowHex) },
          uOpacity: { value: opacity },
        },
      });
      const mesh = new Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, y, -10);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.geometries.push(geo);
      this.materials.push(mat);
      this.group.add(mesh);
    };

    addCloudLayer(-6.5, 220, 0.072, 0xfff8eb, 0x7cb0db, 0.80);
    if (!low) {
      addCloudLayer(-13.5, 260, 0.038, 0xffe8c6, 0x5288bd, 0.70);
    }

    // Billowing sunlit cumulus cloud banks visible directly behind Evrae & the Fahrenheit horizon!
    const addCloudBank = (pos: readonly [number, number, number], w: number, h: number, rotY: number, speed: number, opacity: number) => {
      const geo = new PlaneGeometry(w, h, 1, 1);
      const mat = new ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: speed },
          uSunColor: { value: new Color(0xfff9ee) },
          uShadowColor: { value: new Color(0x7fb4df) },
          uOpacity: { value: opacity },
        },
      });
      const mesh = new Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.y = rotY;
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      this.geometries.push(geo);
      this.materials.push(mat);
      this.group.add(mesh);
    };

    addCloudBank([8, 2.5, -42], 95, 24, -0.18, 0.085, 0.68);
    if (!low) {
      addCloudBank([-14, 9.5, -58], 115, 22, 0.14, 0.052, 0.44);
    }

    // Crisp sunlit shafts breaking across the high-altitude sky over Evrae
    this.addGodRay({
      pos: [6.5, 12, -14],
      topR: 3.0,
      botR: 7.5,
      height: 30,
      rotZ: 0.36,
      colorA: 0xfff4d4,
      colorB: 0x8cd6ff,
      opacity: 0.12,
      phase: 1.0,
    });

    // High-altitude racing wind-stream wisps past the airship deck
    this.addWindParticles({
      count: low ? 45 : 110,
      center: [0.5, 2.6, -2.0],
      span: [26, 9, 18],
      velocity: [-7.5, 0.25, 2.2],
      color: 0xeaf7ff,
      size: 1.15,
      opacity: 0.42,
      seed: 2026,
    });

    // Subtle cool cyan-violet bio-luminescence pulsing around Evrae
    this.addPulsingLight(0x7beeff, [3.1, 2.9, -2.4], 3.0, 12, 2.1, 0.9, 0.5);
  }

  // --------------------------------------------------------------------------
  // 3. ZANARKAND DOME (Lady Yunalesca Sanctuary)
  // --------------------------------------------------------------------------
  private buildZanarkand(low: boolean): void {
    // Cathedral god-rays pouring down from the great carved Spiran wheel onto Yunalesca
    this.addGodRay({
      pos: [2.6, 9.0, -2.7],
      topR: 1.5,
      botR: 3.8,
      height: 18,
      rotZ: -0.14,
      colorA: 0xffe7aa,
      colorB: 0xb788ff,
      opacity: 0.13,
      phase: 0.2,
    });
    this.addGodRay({
      pos: [-1.4, 8.6, -0.4],
      topR: 1.4,
      botR: 3.4,
      height: 17.5,
      rotZ: -0.18,
      colorA: 0xffdf9e,
      colorB: 0x90c8ff,
      opacity: 0.11,
      phase: 2.5,
    });
    if (!low) {
      this.addGodRay({
        pos: [5.4, 9.2, -5.8],
        topR: 1.8,
        botR: 4.5,
        height: 19,
        rotZ: -0.12,
        colorA: 0xd9a8ff,
        colorB: 0x86c8ff,
        opacity: 0.12,
        phase: 4.1,
      });
    }

    // Floating counter-rotating ancient Spiran Fayth Mandala light rings above the altar!
    this.addMandala({
      pos: [2.45, 6.4, -2.35],
      radius: 3.8,
      colorA: 0xffe096,
      colorB: 0xc292ff,
      opacity: 0.26,
      spokes: 12,
      spinSpeed: 0.12,
    });
    if (!low) {
      this.addMandala({
        pos: [2.45, 7.6, -2.35],
        radius: 5.2,
        colorA: 0x8ae4ff,
        colorB: 0xd8a8ff,
        opacity: 0.16,
        spokes: 16,
        spinSpeed: -0.08,
      });
    }

    // Pulsing spectral violet altar light painting rim highlights onto Yunalesca & ruins
    this.addPulsingLight(0xc28cff, [2.5, 3.6, -3.4], 4.5, 14, 1.7, 1.2, 0.0);
  }

  // --------------------------------------------------------------------------
  // 4. DREAM'S END — INSIDE SIN (Braska's Final Aeon & Yu Pagodas)
  // --------------------------------------------------------------------------
  private buildDreamsEnd(low: boolean): void {
    // Shimmering Farplane liquid-memory caustic veil rippling softly across the battle floor!
    const floorGeo = new PlaneGeometry(15.5, 15.5, 1, 1);
    const floorMat = new ShaderMaterial({
      vertexShader: CAUSTIC_VERT,
      fragmentShader: CAUSTIC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColorWarm: { value: new Color(0xffb458) },
        uColorCool: { value: new Color(0x74ecff) },
        uOpacity: { value: 0.30 },
      },
    });
    const floorMesh = new Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0.3, 0.025, -1.2);
    floorMesh.frustumCulled = false;
    floorMesh.renderOrder = 10;
    this.geometries.push(floorGeo);
    this.materials.push(floorMat);
    this.group.add(floorMesh);

    // Warm crimson-amber Farplane horizon mist veil melting far background ledges into living Sin-core depth!
    const mistGeo = new PlaneGeometry(34, 6.2, 1, 1);
    const mistMat = new ShaderMaterial({
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new Color(0xd8663a) },
        uOpacity: { value: 0.32 },
        uPhase: { value: 1.4 },
      },
    });
    const mistMesh = new Mesh(mistGeo, mistMat);
    mistMesh.position.set(1.2, 1.5, -5.4);
    mistMesh.rotation.y = 0.14;
    mistMesh.frustumCulled = false;
    mistMesh.renderOrder = 13;
    this.geometries.push(mistGeo);
    this.materials.push(mistMat);
    this.group.add(mistMesh);

    // Iconic FFX lore: flowing golden-azure Fayth energy streams drifting from BOTH Yu Pagodas into Braska's Final Aeon!
    this.addWindParticles({
      count: low ? 38 : 95,
      center: [1.1, 2.1, -3.1],
      span: [2.8, 1.5, 1.8],
      velocity: [1.35, 0.45, 0.85],
      color: 0x8ef2ff,
      size: 1.55,
      opacity: 0.78,
      seed: 9012,
    });
    this.addWindParticles({
      count: low ? 38 : 95,
      center: [3.5, 2.1, -2.2],
      span: [3.2, 1.5, 1.4],
      velocity: [-1.45, 0.48, -0.45],
      color: 0xffcf78,
      size: 1.55,
      opacity: 0.78,
      seed: 9044,
    });

    // Rising Sin-core molten embers & golden Farplane sparks drifting upward behind BFA
    this.addWindParticles({
      count: low ? 45 : 115,
      center: [1.8, 2.8, -3.2],
      span: [16, 8.5, 10],
      velocity: [0.3, 1.15, 0.15],
      color: 0xffa652,
      size: 1.4,
      opacity: 0.68,
      seed: 9120,
    });

    // Dramatic Sin-core crimson-amber shafts rising behind BFA
    this.addGodRay({
      pos: [2.2, 8.5, -5.2],
      topR: 2.2,
      botR: 5.0,
      height: 19,
      rotZ: 0.18,
      colorA: 0xffa652,
      colorB: 0xd6482e,
      opacity: 0.14,
      phase: 0.8,
    });
    if (!low) {
      this.addGodRay({
        pos: [-3.5, 9.5, -7.0],
        topR: 2.0,
        botR: 4.8,
        height: 20,
        rotZ: -0.22,
        colorA: 0x7ce4ff,
        colorB: 0xff8a46,
        opacity: 0.09,
        phase: 2.6,
      });
    }

    // Fiery molten Sin-core PointLight + warm portrait sculpt light illuminating Braska's Final Aeon's chest & face!
    this.addPulsingLight(0xff8438, [2.05, 1.9, -2.1], 5.6, 13, 2.3, 1.4, 0.2);
    this.addPulsingLight(0xffddb0, [1.45, 3.6, -0.8], 4.4, 9.5, 1.4, 0.6, 1.0);
  }

  // --------------------------------------------------------------------------
  // 5. MT. GAGAZET (Seymour Flux & Mortiorchis)
  // --------------------------------------------------------------------------
  private buildGagazet(low: boolean): void {
    // Low rolling alpine snow-mist wind sheets skimming across the sacred mountain ridge
    const addMist = (pos: readonly [number, number, number], w: number, h: number, rotY: number, opacity: number, phase: number) => {
      const geo = new PlaneGeometry(w, h, 1, 1);
      const mat = new ShaderMaterial({
        vertexShader: MIST_VERT,
        fragmentShader: MIST_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new Color(0xc8e4ff) },
          uOpacity: { value: opacity },
          uPhase: { value: phase },
        },
      });
      const mesh = new Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.y = rotY;
      mesh.frustumCulled = false;
      mesh.renderOrder = 16;
      this.geometries.push(geo);
      this.materials.push(mat);
      this.group.add(mesh);
    };

    addMist([0.5, 1.15, -4.8], 18, 3.2, 0.18, 0.18, 0.0);
    if (!low) {
      addMist([-1.2, 0.72, 2.2], 14, 2.0, -0.14, 0.13, 2.7);
    }

    // Crisp glacial sunlight cutting down through alpine cloud break
    this.addGodRay({
      pos: [3.4, 9.2, -5.2],
      topR: 1.8,
      botR: 4.6,
      height: 20,
      rotZ: -0.28,
      colorA: 0xe0f3ff,
      colorB: 0x8cc8ff,
      opacity: 0.14,
      phase: 1.2,
    });

    // Wind-whipped Gagazet snow squall sweeping across the pass!
    this.addWindParticles({
      count: low ? 65 : 165,
      center: [0.2, 2.8, -1.2],
      span: [20, 9.5, 15],
      velocity: [-4.4, -1.65, 1.1],
      color: 0xeef8ff,
      size: 1.3,
      opacity: 0.62,
      seed: 7742,
    });

    // Pulsing eerie violet-magenta Mortiorchis bio-luminescent glow!
    this.addPulsingLight(0xc26eff, [1.55, 2.4, -2.85], 4.8, 12, 2.6, 1.4, 1.1);
  }

  // --------------------------------------------------------------------------
  // 6. FROZEN LAKE MACALANIA (Wendigo Battle + Title Vista)
  // --------------------------------------------------------------------------
  private buildMacalania(low: boolean): void {
    // Shimmering vertical emerald-cyan aurora curtains floating over the crystal lake
    const addAurora = (pos: readonly [number, number, number], w: number, h: number, rotY: number, colorA: number, colorB: number, opacity: number, phase: number) => {
      const geo = new PlaneGeometry(w, h, 36, 4);
      const mat = new ShaderMaterial({
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: new Color(colorA) },
          uColorB: { value: new Color(colorB) },
          uOpacity: { value: opacity },
          uPhase: { value: phase },
        },
      });
      const mesh = new Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.y = rotY;
      mesh.frustumCulled = false;
      mesh.renderOrder = 12;
      this.geometries.push(geo);
      this.materials.push(mat);
      this.group.add(mesh);
    };

    addAurora([4, 17, -46], 62, 20, -0.18, 0x5ef8d4, 0x76b8ff, 0.22, 0.3);
    if (!low) {
      addAurora([-12, 21, -56], 54, 18, 0.24, 0x8ef7ff, 0xc38eff, 0.16, 2.4);
    }

    // Sparkling low-altitude diamond ice-glitter mist drifting above the mirror ice
    this.addWindParticles({
      count: low ? 40 : 95,
      center: [0.5, 1.4, -3.0],
      span: [18, 3.6, 14],
      velocity: [-0.9, -0.25, 0.35],
      color: 0xb8f6ff,
      size: 1.05,
      opacity: 0.48,
      seed: 5519,
    });
  }

  // --------------------------------------------------------------------------
  // 7. BEVELLE UNDERGROUND (FFX-2 Gullwings vs. Bahamut)
  // --------------------------------------------------------------------------
  private buildBevelle(low: boolean): void {
    // Cathedral machina prism god-rays streaming down onto Bahamut & Gullwings
    this.addGodRay({
      pos: [0.4, 9.2, -3.2],
      topR: 1.8,
      botR: 4.5,
      height: 19,
      rotZ: 0.16,
      colorA: 0xffb6e2,
      colorB: 0x90d8ff,
      opacity: 0.15,
      phase: 0.5,
    });
    if (!low) {
      this.addGodRay({
        pos: [-3.8, 9.4, -4.6],
        topR: 1.6,
        botR: 4.0,
        height: 19,
        rotZ: -0.2,
        colorA: 0xc292ff,
        colorB: 0x7ce6ff,
        opacity: 0.12,
        phase: 3.0,
      });
    }

    // Floating iridescent FFX-2 Gullwings Garment-Grid Prism Halos high in the cathedral vault
    this.addMandala({
      pos: [0.0, 6.8, -3.5],
      radius: 4.4,
      colorA: 0xffa6de,
      colorB: 0x88e6ff,
      opacity: 0.24,
      spokes: 10,
      spinSpeed: 0.15,
    });
    if (!low) {
      this.addMandala({
        pos: [0.0, 8.2, -3.5],
        radius: 5.8,
        colorA: 0xc792ff,
        colorB: 0xffe49e,
        opacity: 0.15,
        spokes: 14,
        spinSpeed: -0.1,
      });
    }

    // Pulsing Bahamut Mega-Flare energy core light!
    this.addPulsingLight(0xe09cff, [-2.4, 3.2, -2.5], 4.2, 14, 1.9, 1.3, 0.7);
  }

  update(clock: number, dt = 0.016): void {
    if (this.disposed) return;
    for (const m of this.materials) {
      const u = m.uniforms['uTime'];
      if (u) u.value = clock;
    }
    for (const r of this.rotators) {
      r.mesh.rotation.z += r.speed * dt;
    }
    for (const l of this.lights) {
      l.light.intensity = Math.max(0.2, l.base + Math.sin(clock * l.freq + l.phase) * l.amp);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    this.geometries.length = 0;
    for (const m of this.materials) m.dispose();
    this.materials.length = 0;
    for (const l of this.lights) l.light.dispose();
    this.lights.length = 0;
    this.rotators.length = 0;
    this.group.removeFromParent();
    this.group.clear();
  }
}
