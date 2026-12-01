/**
 * Living & Breathing Spira World Atmosphere (`src/engine/spira3d/SpiraLivingWorld.ts`).
 *
 * Elevates authentic Square Enix FFX / FFX-2 3D stages into a living 2026 world with
 * bespoke, lore-accurate procedural GLSL environmental motion & dynamic lighting per arena:
 *  - `campfire` (Zanarkand Ruins): diagonal amber sunset god-rays, golden-violet Farplane Spirit Ribbons & floating low-gravity ruin stones
 *  - `fahrenheit` (Airship Foredeck): rushing 2-layer FBM cloud sea, passing volumetric cloud-sea mist banks, slipstream contrails & Evrae aura
 *  - `zanarkand` (Zanarkand Dome): cathedral god-rays, Fayth Mandala halos, Farplane Spirit Ribbons & low-gravity cathedral stone fragments
 *  - `dreams-end` (Inside Sin): liquid-memory floor caustics, spiraling Sin Gravity Storm arcs & amber-cyan Yu Pagoda -> BFA Fayth plasma streams
 *  - `gagazet` (Mt. Gagazet): rolling snow-mist sheets, horizontal blizzard snow-squall streaks, glacial sunbeams & Mortiorchis glow
 *  - `macalania` (Frozen Lake): vertical emerald-cyan aurora curtains, prismatic aurora ice-floor refraction caustics & diamond ice-glitter mist
 *  - `bevelle` (FFX-2 Underground): machina prism god-rays, Gullwings Garment-Grid halos & ascending neon-magenta / cerulean Dressphere ribbon arcs
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  PointLight,
  Points,
  RingGeometry,
  ShaderMaterial,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { eyeCandy } from '../fx/EyeCandy.ts';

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

// ============================================================================
// 9. Flowing Volumetric Energy / Spirit / Contrail / Garment-Grid Ribbon Shader
// ============================================================================
const RIBBON_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uSway;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 p = position;
    float env = sin(uv.x * 3.14159265);
    float waveA = sin(uv.x * 9.4247 - uTime * (1.25 * uSpeed) + uPhase);
    float waveB = cos(uv.x * 15.708 - uTime * (1.85 * uSpeed) + uPhase * 1.7);
    p += normal * (waveA * 0.65 + waveB * 0.35) * uSway * env;
    p.y += sin(uv.x * 6.2831 - uTime * (0.9 * uSpeed) + uPhase) * uSway * 0.75 * env;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uPhase;
  uniform float uPulseFreq;
  uniform float uFeather;
  uniform float uGain;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fres = pow(clamp(ndv, 0.0, 1.0), uFeather);
    float lenFade = smoothstep(0.0, 0.20, vUv.x) * (1.0 - smoothstep(0.80, 1.0, vUv.x));
    float spiral = 0.55
      + 0.30 * sin(vUv.y * 12.5663 + vUv.x * 16.0 - uTime * 2.6 * uSpeed + uPhase)
      + 0.15 * cos(vUv.y * 25.1327 - vUv.x * 9.0 + uTime * 1.9 * uSpeed);
    float pulse = pow(0.5 + 0.5 * sin(vUv.x * uPulseFreq - uTime * 3.1 * uSpeed + uPhase), 3.0);
    float ribbon = clamp(fres * lenFade * (0.58 * spiral + 0.52 * pulse), 0.0, 1.0);
    float alpha = ribbon * uOpacity;
    if (alpha < 0.004) discard;
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vUv.x * 6.2831 - uTime * 0.85 * uSpeed + uPhase));
    col += mix(uColorA, uColorB, 0.45) * pulse * 0.38;
    gl_FragColor = vec4(col * uGain, alpha);
  }
`;

// ============================================================================
// 10. Low-Gravity Ruined Stone Fragments Caught in Fayth Currents (Zanarkand)
// ============================================================================
const FAYTH_STONE_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aCenter;
  attribute vec3 aAxis;
  attribute vec3 aSeed;
  varying vec3 vWorldNorm;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  varying float vCamDist;
  varying float vPhase;

  vec3 rotateAxis(vec3 v, vec3 k, float a) {
    float c = cos(a);
    float s = sin(a);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
  }

  void main() {
    float ang = uTime * aSeed.x + aSeed.z * 6.2831853;
    vec3 rotPos = rotateAxis(position, aAxis, ang);
    vec3 rotNorm = normalize(rotateAxis(normal, aAxis, ang));

    vec3 ctr = aCenter;
    ctr.y += sin(uTime * 0.62 + aSeed.z * 6.2831853) * aSeed.y;
    ctr.x += cos(uTime * 0.30 + aSeed.z * 9.42) * 0.11;
    ctr.z += sin(uTime * 0.26 + aSeed.z * 7.85) * 0.10;

    vec4 wp = modelMatrix * vec4(ctr + rotPos, 1.0);
    vec4 mvPos = viewMatrix * wp;
    vWorldNorm = normalize(mat3(modelMatrix) * rotNorm);
    vViewDir = normalize(-mvPos.xyz);
    vLocalPos = position;
    vCamDist = length(mvPos.xyz);
    vPhase = aSeed.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FAYTH_STONE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uBaseColor;
  uniform vec3 uKeyColor;
  uniform vec3 uRimColor;
  uniform vec3 uFogColor;
  uniform vec2 uFogRange;
  varying vec3 vWorldNorm;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  varying float vCamDist;
  varying float vPhase;

  void main() {
    vec3 n = normalize(vWorldNorm);
    vec3 v = normalize(vViewDir);
    float ndl = max(0.0, dot(n, normalize(vec3(0.42, 0.72, -0.55))));
    float grain = 0.86 + 0.14 * sin(vLocalPos.x * 26.0 + vLocalPos.y * 21.0) * cos(vLocalPos.z * 23.0 + vPhase * 9.0);
    float underGlow = clamp(-n.y * 0.55 + 0.25, 0.0, 1.0);
    float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.8);
    float pulse = 0.78 + 0.22 * sin(uTime * 1.25 + vPhase * 12.0);
    vec3 col = uBaseColor * grain * (0.28 + 0.72 * ndl) + uKeyColor * ndl * 0.22;
    col += uRimColor * (fres * 0.34 + underGlow * 0.16) * pulse;
    float fogK = smoothstep(uFogRange.x, uFogRange.y, vCamDist) * 0.76;
    col = mix(col, uFogColor, fogK);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ============================================================================
// 11. Wind-Driven Horizontal Blizzard Snow-Squall Streaks (Mt. Gagazet)
// ============================================================================
const SQUALL_STREAK_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uVelocity;
  uniform vec3 uSpan;
  uniform vec3 uCenter;
  attribute vec3 aDir;
  attribute vec3 aSeed;
  attribute float aWidth;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vPhase;

  void main() {
    vUv = uv;
    vPhase = aSeed.y;
    vec3 base = position + uVelocity * (uTime * (0.72 + aSeed.x * 0.58));
    base = uCenter + mod(base - uCenter + uSpan * 0.5, uSpan) - uSpan * 0.5;
    base.y += sin(uTime * 2.4 + aSeed.y * 6.2831853) * 0.16;

    vec3 norm = abs((base - uCenter) / max(uSpan * 0.5, vec3(0.01)));
    float boxFade = (1.0 - smoothstep(0.68, 1.0, norm.x))
      * (1.0 - smoothstep(0.72, 1.0, norm.y))
      * (1.0 - smoothstep(0.68, 1.0, norm.z));
    vAlpha = boxFade * (0.45 + 0.55 * aSeed.z);

    vec3 wp = base + aDir * (uv.x - 0.5);
    wp.y += sin(uTime * 5.2 + aSeed.y * 9.0 + uv.x * 3.14159) * 0.045;
    vec3 viewVec = normalize(cameraPosition - wp);
    vec3 dirN = normalize(aDir);
    vec3 perp = normalize(cross(dirN, viewVec) + vec3(0.0, 0.001, 0.0));
    wp += perp * ((uv.y - 0.5) * aWidth);

    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const SQUALL_STREAK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vPhase;

  void main() {
    float along = pow(max(0.0, sin(vUv.x * 3.14159265)), 1.35);
    float across = exp(-pow((vUv.y - 0.5) * 3.6, 2.0));
    float gust = 0.68 + 0.32 * sin(uTime * 1.45 + vPhase * 6.2831853);
    float alpha = along * across * gust * vAlpha * uOpacity;
    if (alpha < 0.006) discard;
    vec3 col = mix(uColorB, uColorA, along * across);
    gl_FragColor = vec4(col * 1.25, alpha);
  }
`;

// ============================================================================
// 12. Prismatic Aurora Ice-Floor Refraction Caustics (Lake Macalania)
// ============================================================================
const ICE_CAUSTIC_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ICE_CAUSTIC_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  float iceCaustic(vec2 p, float t) {
    vec2 i = p;
    float c = 0.0;
    float inten = 0.052;
    for (int n = 0; n < 3; n++) {
      float fn = float(n + 1);
      float tn = t * (0.34 - 0.06 * fn);
      i = p + vec2(cos(tn - i.x) + sin(tn + i.y), sin(tn - i.y) + cos(tn + i.x));
      c += 1.0 / max(0.18, length(vec2(p.x / (sin(i.x + tn) / inten), p.y / (cos(i.y + tn) / inten))));
    }
    c /= 3.0;
    return pow(clamp(1.12 - pow(c, 1.28), 0.0, 1.0), 5.2);
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float radialFade = 1.0 - smoothstep(0.32, 0.98, r);
    if (radialFade < 0.008) discard;

    vec2 p = centered * 4.4;
    vec2 drift = vec2(uTime * 0.045, -uTime * 0.032);
    float cR = iceCaustic(p + drift + vec2(0.035, -0.02), uTime * 0.72);
    float cG = iceCaustic(p + drift, uTime * 0.72 + 0.14);
    float cB = iceCaustic(p + drift - vec2(0.035, 0.025), uTime * 0.72 + 0.28);
    float cSub = iceCaustic(p * 1.48 - drift * 1.2, uTime * 0.55 + 1.9);

    vec3 prism = vec3(
      cR * 0.44 + cSub * 0.30,
      cG * 0.92 + cSub * 0.54,
      cB * 1.00 + cSub * 0.66
    );
    float auroraBand = 0.52 + 0.48 * sin(centered.x * 4.2 + centered.y * 2.4 - uTime * 0.62 + sin(centered.y * 3.0 + uTime * 0.35));
    vec3 auroraTint = mix(vec3(0.34, 0.96, 0.84), vec3(0.68, 0.58, 1.0), 0.5 + 0.5 * sin(centered.x * 2.8 - uTime * 0.4));
    vec3 col = (prism * 0.78 + auroraTint * (cG * 0.55 + cSub * 0.45)) * (0.62 + 0.58 * auroraBand);
    float energy = max(max(cR, cG), max(cB, cSub));
    float alpha = clamp(energy * radialFade * (0.55 + 0.45 * auroraBand) * uOpacity, 0.0, 0.52);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col * 1.25, alpha);
  }
`;

// ============================================================================
// 13. Passing High-Altitude Volumetric Cloud-Sea Mist Banks (The Fahrenheit)
// ============================================================================
const SLIP_MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform vec3 uSunColor;
  uniform vec3 uShadowColor;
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
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.07 + vec2(3.1, 1.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float xFade = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
    float yFade = smoothstep(0.0, 0.30, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
    vec2 flow = vec2(vUv.x * 2.8 + uTime * uSpeed + uPhase, vUv.y * 1.8 - uTime * 0.05);
    float n1 = fbm(flow);
    float n2 = fbm(flow * 1.9 + vec2(uTime * uSpeed * 0.4, 1.4));
    float bank = smoothstep(0.30, 0.80, n1 * 0.62 + n2 * 0.38);
    float silverEdge = smoothstep(0.42, 0.88, vUv.y) * smoothstep(0.35, 0.78, n2);
    vec3 col = mix(uShadowColor, uSunColor, clamp(0.45 + bank * 0.35 + silverEdge * 0.45, 0.0, 1.0));
    float alpha = bank * xFade * yFade * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// ============================================================================
// 14. Volumetric Ground-Level Drifting Mist / Alpine Spindrift / Ruin Fog Ribbons
// ============================================================================
const GROUND_MIST_VERT = /* glsl */ `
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

const GROUND_MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uDrift;
  uniform vec2 uScale;
  uniform vec3 uColorCore;
  uniform vec3 uColorRim;
  uniform float uOpacity;
  uniform float uPhase;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  float gmHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float gmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = gmHash(i);
    float b = gmHash(i + vec2(1.0, 0.0));
    float c = gmHash(i + vec2(0.0, 1.0));
    float d = gmHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float gmFbm(vec2 p) {
    float v = 0.0;
    float a = 0.54;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * gmNoise(p);
      p = rot * p * 2.05 + vec2(2.3, 5.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Soft radial elliptical falloff so planes NEVER expose hard quad corners
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float radialFade = 1.0 - smoothstep(0.24, 0.98, r);
    if (radialFade < 0.004) discard;

    // Gentle view-angle grazing softness to prevent flat-plane horizon lines
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float angleFade = smoothstep(0.03, 0.28, ndv);

    // Dual-layer domain-warped volumetric mist tendrils
    vec2 uvFlow = vUv * uScale + uDrift * uTime + vec2(uPhase * 1.7, -uPhase * 0.9);
    float warp = gmFbm(uvFlow * 0.85 - uDrift * uTime * 0.35);
    float wispA = gmFbm(uvFlow + vec2(warp * 0.65, -warp * 0.42));
    float wispB = gmFbm(uvFlow * 1.75 - uDrift * uTime * 0.55 + vec2(3.8, 1.6));
    float density = smoothstep(0.28, 0.86, wispA * 0.64 + wispB * 0.36);

    float breath = 0.86 + 0.14 * sin(uTime * 0.38 + uPhase * 3.14159 + centered.x * 1.8);
    float alpha = clamp(density * radialFade * angleFade * breath * uOpacity, 0.0, 0.48);
    if (alpha < 0.004) discard;

    float rimMix = clamp(wispB * 0.65 + (1.0 - r) * 0.22, 0.0, 1.0);
    vec3 col = mix(uColorCore, uColorRim, rimMix);
    gl_FragColor = vec4(col, alpha);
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

  private addEnergyRibbon(cfg: {
    points: readonly (readonly [number, number, number])[];
    radius: number;
    colorA: number;
    colorB: number;
    opacity: number;
    speed?: number;
    sway?: number;
    phase?: number;
    pulseFreq?: number;
    segments?: number;
    feather?: number;
    gain?: number;
  }): void {
    const curve = new CatmullRomCurve3(cfg.points.map((p) => new Vector3(p[0], p[1], p[2])));
    const geo = new TubeGeometry(curve, cfg.segments ?? 48, cfg.radius, 8, false);
    const mat = new ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new Color(cfg.colorA) },
        uColorB: { value: new Color(cfg.colorB) },
        uOpacity: { value: cfg.opacity },
        uSpeed: { value: cfg.speed ?? 1.0 },
        uSway: { value: cfg.sway ?? 0.24 },
        uPhase: { value: cfg.phase ?? 0 },
        uPulseFreq: { value: cfg.pulseFreq ?? 18.0 },
        uFeather: { value: cfg.feather ?? 1.35 },
        uGain: { value: cfg.gain ?? 1.28 },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 17;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
  }

  private addFloatingStones(cfg: {
    count: number;
    center: readonly [number, number, number];
    span: readonly [number, number, number];
    minSize: number;
    maxSize: number;
    baseColor: number;
    keyColor: number;
    rimColor: number;
    fogColor: number;
    fogRange: readonly [number, number];
    seed: number;
  }): void {
    let s = cfg.seed >>> 0;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const rawTemplate = new DodecahedronGeometry(1, 0);
    const template = rawTemplate.index ? rawTemplate.toNonIndexed() : rawTemplate;
    if (template !== rawTemplate) rawTemplate.dispose();
    const tPos = template.getAttribute('position') as BufferAttribute;
    const tNorm = template.getAttribute('normal') as BufferAttribute;
    const vertsPerRock = tPos.count;
    const totalVerts = vertsPerRock * cfg.count;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const centers = new Float32Array(totalVerts * 3);
    const axes = new Float32Array(totalVerts * 3);
    const seeds = new Float32Array(totalVerts * 3);

    const axisTmp = new Vector3();
    for (let i = 0; i < cfg.count; i++) {
      const cx = cfg.center[0] + (rnd() - 0.5) * cfg.span[0];
      const cy = cfg.center[1] + (rnd() - 0.5) * cfg.span[1];
      const cz = cfg.center[2] + (rnd() - 0.5) * cfg.span[2];
      const baseScale = cfg.minSize + rnd() * (cfg.maxSize - cfg.minSize);
      const sx = baseScale * (0.76 + rnd() * 0.68);
      const sy = baseScale * (0.42 + rnd() * 0.48);
      const sz = baseScale * (0.68 + rnd() * 0.60);
      axisTmp.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
      if (axisTmp.lengthSq() < 1e-4) axisTmp.set(0.3, 0.9, 0.2);
      axisTmp.normalize();
      const tumbleSpeed = (rnd() > 0.5 ? 1 : -1) * (0.12 + rnd() * 0.20);
      const bobAmp = 0.10 + rnd() * 0.20;
      const phase = rnd();
      const rockSeed = i * 17.3 + cfg.seed * 0.01;

      const baseIdx = i * vertsPerRock;
      for (let v = 0; v < vertsPerRock; v++) {
        const o3 = (baseIdx + v) * 3;
        const vx = tPos.getX(v);
        const vy = tPos.getY(v);
        const vz = tPos.getZ(v);
        // Watertight irregular stone chisel keyed to shared vertex coordinates
        const chisel = 0.84 + 0.30 * Math.abs(Math.sin(vx * 5.7 + vy * 8.3 + vz * 6.1 + rockSeed));
        positions[o3] = vx * sx * chisel;
        positions[o3 + 1] = vy * sy * chisel;
        positions[o3 + 2] = vz * sz * chisel;
        normals[o3] = tNorm.getX(v);
        normals[o3 + 1] = tNorm.getY(v);
        normals[o3 + 2] = tNorm.getZ(v);
        centers[o3] = cx;
        centers[o3 + 1] = cy;
        centers[o3 + 2] = cz;
        axes[o3] = axisTmp.x;
        axes[o3 + 1] = axisTmp.y;
        axes[o3 + 2] = axisTmp.z;
        seeds[o3] = tumbleSpeed;
        seeds[o3 + 1] = bobAmp;
        seeds[o3 + 2] = phase;
      }
    }
    template.dispose();

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setAttribute('normal', new BufferAttribute(normals, 3));
    geo.setAttribute('aCenter', new BufferAttribute(centers, 3));
    geo.setAttribute('aAxis', new BufferAttribute(axes, 3));
    geo.setAttribute('aSeed', new BufferAttribute(seeds, 3));

    const mat = new ShaderMaterial({
      vertexShader: FAYTH_STONE_VERT,
      fragmentShader: FAYTH_STONE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uBaseColor: { value: new Color(cfg.baseColor) },
        uKeyColor: { value: new Color(cfg.keyColor) },
        uRimColor: { value: new Color(cfg.rimColor) },
        uFogColor: { value: new Color(cfg.fogColor) },
        uFogRange: { value: new Vector2(cfg.fogRange[0], cfg.fogRange[1]) },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
  }

  private addBlizzardStreaks(cfg: {
    count: number;
    center: readonly [number, number, number];
    span: readonly [number, number, number];
    velocity: readonly [number, number, number];
    colorA: number;
    colorB: number;
    opacity: number;
    seed: number;
  }): void {
    let s = cfg.seed >>> 0;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const totalVerts = cfg.count * 6;
    const positions = new Float32Array(totalVerts * 3);
    const dirs = new Float32Array(totalVerts * 3);
    const seeds = new Float32Array(totalVerts * 3);
    const widths = new Float32Array(totalVerts);
    const uvs = new Float32Array(totalVerts * 2);

    const wind = new Vector3(...cfg.velocity).normalize();
    const quadUvs: readonly [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ];

    for (let i = 0; i < cfg.count; i++) {
      const bx = cfg.center[0] + (rnd() - 0.5) * cfg.span[0];
      const by = cfg.center[1] + (rnd() - 0.5) * cfg.span[1];
      const bz = cfg.center[2] + (rnd() - 0.5) * cfg.span[2];
      const len = 1.65 + rnd() * 2.25;
      const dx = wind.x * len;
      const dy = (wind.y + (rnd() - 0.5) * 0.12) * len;
      const dz = (wind.z + (rnd() - 0.5) * 0.14) * len;
      const w = 0.032 + rnd() * 0.044;
      const s0 = rnd();
      const s1 = rnd();
      const s2 = rnd();

      for (let v = 0; v < 6; v++) {
        const idx = i * 6 + v;
        const o3 = idx * 3;
        const o2 = idx * 2;
        positions[o3] = bx;
        positions[o3 + 1] = by;
        positions[o3 + 2] = bz;
        dirs[o3] = dx;
        dirs[o3 + 1] = dy;
        dirs[o3 + 2] = dz;
        seeds[o3] = s0;
        seeds[o3 + 1] = s1;
        seeds[o3 + 2] = s2;
        widths[idx] = w;
        uvs[o2] = quadUvs[v]![0];
        uvs[o2 + 1] = quadUvs[v]![1];
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setAttribute('aDir', new BufferAttribute(dirs, 3));
    geo.setAttribute('aSeed', new BufferAttribute(seeds, 3));
    geo.setAttribute('aWidth', new BufferAttribute(widths, 1));
    geo.setAttribute('uv', new BufferAttribute(uvs, 2));

    const mat = new ShaderMaterial({
      vertexShader: SQUALL_STREAK_VERT,
      fragmentShader: SQUALL_STREAK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uVelocity: { value: new Vector3(...cfg.velocity) },
        uSpan: { value: new Vector3(...cfg.span) },
        uCenter: { value: new Vector3(...cfg.center) },
        uColorA: { value: new Color(cfg.colorA) },
        uColorB: { value: new Color(cfg.colorB) },
        uOpacity: { value: cfg.opacity },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 21;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
  }

  private addPrismaticIceCaustics(pos: readonly [number, number, number], size: number, opacity: number): void {
    const geo = new PlaneGeometry(size, size, 1, 1);
    const mat = new ShaderMaterial({
      vertexShader: ICE_CAUSTIC_VERT,
      fragmentShader: ICE_CAUSTIC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: opacity },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
  }

  private addSlipMistBank(cfg: {
    pos: readonly [number, number, number];
    w: number;
    h: number;
    rotY: number;
    rotX?: number;
    speed: number;
    opacity: number;
    phase: number;
  }): void {
    const geo = new PlaneGeometry(cfg.w, cfg.h, 1, 1);
    const mat = new ShaderMaterial({
      vertexShader: CLOUD_VERT,
      fragmentShader: SLIP_MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: cfg.speed },
        uSunColor: { value: new Color(0xfff9ee) },
        uShadowColor: { value: new Color(0x8bc2ea) },
        uOpacity: { value: cfg.opacity },
        uPhase: { value: cfg.phase },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    mesh.rotation.y = cfg.rotY;
    if (cfg.rotX) mesh.rotation.x = cfg.rotX;
    mesh.frustumCulled = false;
    mesh.renderOrder = 16;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
  }

  private addGroundMistLayer(cfg: {
    pos: readonly [number, number, number];
    w: number;
    d: number;
    rotX?: number;
    rotY?: number;
    drift: readonly [number, number];
    scale?: readonly [number, number];
    colorCore: number;
    colorRim: number;
    opacity: number;
    phase: number;
    renderOrder?: number;
  }): void {
    const geo = new PlaneGeometry(cfg.w, cfg.d, 1, 1);
    const mat = new ShaderMaterial({
      vertexShader: GROUND_MIST_VERT,
      fragmentShader: GROUND_MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uDrift: { value: new Vector2(cfg.drift[0], cfg.drift[1]) },
        uScale: { value: new Vector2(cfg.scale?.[0] ?? 3.2, cfg.scale?.[1] ?? 2.6) },
        uColorCore: { value: new Color(cfg.colorCore) },
        uColorRim: { value: new Color(cfg.colorRim) },
        uOpacity: { value: cfg.opacity },
        uPhase: { value: cfg.phase },
      },
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    mesh.rotation.x = cfg.rotX ?? -Math.PI / 2;
    if (cfg.rotY) mesh.rotation.y = cfg.rotY;
    mesh.frustumCulled = false;
    mesh.renderOrder = cfg.renderOrder ?? 11;
    this.geometries.push(geo);
    this.materials.push(mat);
    this.group.add(mesh);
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

    // Delicate gossamer golden-violet Farplane Spirit Ribbons rising over the distant ruined skyline
    this.addEnergyRibbon({
      points: [
        [5.4, 1.6, -18.5],
        [7.8, 3.6, -21.5],
        [10.4, 5.8, -24.5],
        [12.6, 8.4, -27.5],
        [14.8, 11.0, -30.5],
      ],
      radius: 0.15,
      colorA: 0xffc978,
      colorB: 0xa27ae8,
      opacity: 0.19,
      speed: 0.38,
      sway: 0.34,
      phase: 0.3,
      pulseFreq: 12.0,
      feather: 2.6,
      gain: 0.90,
    });
    if (!low) {
      this.addEnergyRibbon({
        points: [
          [10.6, 1.4, -20.5],
          [12.8, 3.5, -23.5],
          [14.4, 5.9, -26.8],
          [16.8, 8.6, -30.0],
        ],
        radius: 0.13,
        colorA: 0xb188ec,
        colorB: 0xffd288,
        opacity: 0.16,
        speed: 0.34,
        sway: 0.30,
        phase: 2.4,
        pulseFreq: 10.0,
        feather: 2.7,
        gain: 0.88,
      });
    }

    // Distant weathered Zanarkand ruin stone fragments drifting low along the twilight viaduct skyline
    this.addFloatingStones({
      count: low ? 5 : 10,
      center: [11.2, 2.3, -24.5],
      span: [10.5, 2.2, 8.5],
      minSize: 0.08,
      maxSize: 0.18,
      baseColor: 0x5c473e,
      keyColor: 0xffbf7a,
      rimColor: 0xffb86c,
      fogColor: 0x241c38,
      fogRange: [12, 34],
      seed: 1094,
    });

    // Soft twilight ruin ground-mist drifting far behind the campfire ridge (never obscuring the Guardians)
    this.addGroundMistLayer({
      pos: [6.0, 0.55, -20.0],
      w: 38,
      d: 18,
      rotX: -Math.PI / 2 + 0.12,
      drift: [0.06, -0.02],
      scale: [3.2, 2.4],
      colorCore: 0x30214a,
      colorRim: 0xb87664,
      opacity: 0.24,
      phase: 0.7,
    });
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

    // High-altitude passing volumetric cloud-sea mist banks rushing right past the Fahrenheit hull flanks
    this.addSlipMistBank({
      pos: [7.8, -0.8, -8.5],
      w: 28,
      h: 5.4,
      rotY: -0.32,
      speed: 0.46,
      opacity: 0.28,
      phase: 0.6,
    });
    if (!low) {
      this.addSlipMistBank({
        pos: [-8.6, 0.6, -6.2],
        w: 24,
        h: 4.6,
        rotY: 0.34,
        speed: 0.54,
        opacity: 0.24,
        phase: 2.9,
      });
      this.addSlipMistBank({
        pos: [2.4, -2.2, 4.8],
        w: 22,
        h: 3.4,
        rotY: -0.18,
        rotX: -0.35,
        speed: 0.62,
        opacity: 0.18,
        phase: 4.5,
      });
    }

    // Crisp aerodynamic slipstream contrails whipping cleanly past the airship prow & wings
    this.addEnergyRibbon({
      points: [
        [10.5, 1.4, -8.6],
        [5.2, 1.65, -6.2],
        [-0.4, 1.85, -3.6],
        [-6.8, 2.05, -0.8],
        [-13.0, 2.2, 2.2],
      ],
      radius: 0.085,
      colorA: 0xf4fbff,
      colorB: 0x8ad8ff,
      opacity: 0.34,
      speed: 2.4,
      sway: 0.12,
      phase: 0.5,
      pulseFreq: 22.0,
    });
    if (!low) {
      this.addEnergyRibbon({
        points: [
          [7.4, 3.6, -11.2],
          [1.8, 3.75, -8.6],
          [-4.2, 3.9, -5.8],
          [-10.8, 4.05, -2.8],
        ],
        radius: 0.075,
        colorA: 0xfff8e6,
        colorB: 0x9cdfff,
        opacity: 0.26,
        speed: 2.75,
        sway: 0.10,
        phase: 2.8,
        pulseFreq: 24.0,
      });
    }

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

    // Gossamer golden-violet Farplane Spirit Ribbons arching high around the cathedral perimeter, framing Yunalesca
    this.addEnergyRibbon({
      points: [
        [-6.8, 4.8, -8.2],
        [-2.2, 7.2, -9.2],
        [2.6, 8.2, -8.8],
        [7.2, 6.8, -7.6],
        [9.4, 4.4, -6.2],
      ],
      radius: 0.13,
      colorA: 0xffd588,
      colorB: 0xa67be8,
      opacity: 0.19,
      speed: 0.42,
      sway: 0.26,
      phase: 0.8,
      pulseFreq: 14.0,
      feather: 2.6,
      gain: 0.90,
    });
    if (!low) {
      this.addEnergyRibbon({
        points: [
          [6.8, 2.4, -8.6],
          [8.0, 4.6, -9.2],
          [6.6, 6.9, -9.6],
          [4.2, 8.8, -9.8],
        ],
        radius: 0.11,
        colorA: 0xb48ae8,
        colorB: 0x86d6f5,
        opacity: 0.16,
        speed: 0.38,
        sway: 0.22,
        phase: 3.1,
        pulseFreq: 12.0,
        feather: 2.7,
        gain: 0.88,
      });
    }

    // Subtle low-gravity ancient sanctuary stone fragments hovering along the distant outer dome ruins
    this.addFloatingStones({
      count: low ? 5 : 10,
      center: [2.4, 3.2, -9.8],
      span: [13.5, 2.4, 4.6],
      minSize: 0.08,
      maxSize: 0.18,
      baseColor: 0x54484d,
      keyColor: 0xffd79e,
      rimColor: 0xffcc88,
      fogColor: 0x211838,
      fogRange: [7, 22],
      seed: 3347,
    });

    // Pulsing spectral violet altar light painting rim highlights onto Yunalesca & ruins
    this.addPulsingLight(0xc28cff, [2.5, 3.6, -3.4], 4.5, 14, 1.7, 1.2, 0.0);

    // Layered volumetric twilight ruin fog ribbons drifting across the far/mid Zanarkand Dome floor
    this.addGroundMistLayer({
      pos: [0.6, 0.14, -5.8],
      w: 24,
      d: 14,
      drift: [0.085, 0.025],
      scale: [3.4, 2.8],
      colorCore: 0x322256,
      colorRim: 0xb58ce6,
      opacity: 0.22,
      phase: 0.4,
    });
    if (!low) {
      this.addGroundMistLayer({
        pos: [2.4, 0.68, -9.8],
        w: 30,
        d: 9.5,
        rotX: -Math.PI / 2 + 0.34,
        rotY: -0.10,
        drift: [-0.072, 0.018],
        scale: [3.8, 2.2],
        colorCore: 0x422d6c,
        colorRim: 0xffce8a,
        opacity: 0.21,
        phase: 2.3,
        renderOrder: 12,
      });
      this.addGroundMistLayer({
        pos: [-1.0, 1.35, -15.4],
        w: 38,
        d: 10.0,
        rotX: -Math.PI / 2 + 0.62,
        rotY: 0.08,
        drift: [0.055, -0.014],
        scale: [3.0, 2.0],
        colorCore: 0x2d1e4c,
        colorRim: 0xa27be0,
        opacity: 0.24,
        phase: 4.1,
        renderOrder: 12,
      });
    }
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

    // Glowing amber-cyan Fayth plasma streams arcing live from both Yu Pagodas into Braska's Final Aeon
    this.addEnergyRibbon({
      points: [
        [0.05, 1.9, -3.75],
        [0.55, 2.75, -3.55],
        [1.35, 3.1, -3.05],
        [2.05, 2.65, -2.5],
      ],
      radius: 0.095,
      colorA: 0x72f0ff,
      colorB: 0xffbe64,
      opacity: 0.56,
      speed: 1.55,
      sway: 0.15,
      phase: 0.4,
      pulseFreq: 20.0,
      segments: 36,
    });
    this.addEnergyRibbon({
      points: [
        [5.1, 1.9, -1.9],
        [4.2, 2.85, -2.1],
        [3.1, 3.15, -2.35],
        [2.05, 2.65, -2.5],
      ],
      radius: 0.095,
      colorA: 0xffc668,
      colorB: 0x6aeaff,
      opacity: 0.56,
      speed: 1.65,
      sway: 0.15,
      phase: 2.2,
      pulseFreq: 20.0,
      segments: 36,
    });

    // Intensified spiraling Sin Gravity Storm arcs sweeping across the Inner Sin abyss behind BFA
    this.addEnergyRibbon({
      points: [
        [-6.4, 1.6, -5.8],
        [-2.2, 4.4, -7.8],
        [2.8, 6.2, -8.4],
        [7.2, 4.8, -6.2],
        [8.4, 2.0, -3.8],
      ],
      radius: 0.22,
      colorA: 0xff7838,
      colorB: 0x6eeeff,
      opacity: 0.40,
      speed: 1.25,
      sway: 0.42,
      phase: 0.9,
      pulseFreq: 18.0,
    });
    if (!low) {
      this.addEnergyRibbon({
        points: [
          [8.0, 1.4, -7.6],
          [3.6, 5.2, -9.2],
          [-1.6, 7.0, -8.2],
          [-6.2, 4.4, -5.6],
        ],
        radius: 0.18,
        colorA: 0x68e8ff,
        colorB: 0xff9848,
        opacity: 0.34,
        speed: 1.38,
        sway: 0.38,
        phase: 3.4,
        pulseFreq: 22.0,
      });
    }

    // Fiery molten Sin-core PointLight + warm portrait sculpt light illuminating Braska's Final Aeon's chest & face!
    this.addPulsingLight(0xff8438, [2.05, 1.9, -2.1], 5.6, 13, 2.3, 1.4, 0.2);
    this.addPulsingLight(0xffddb0, [1.45, 3.6, -0.8], 4.4, 9.5, 1.4, 0.6, 1.0);

    // Layered Farplane abyssal ground mist ribbons drifting behind BFA & the Yu Pagodas
    this.addGroundMistLayer({
      pos: [1.2, 0.16, -6.0],
      w: 26,
      d: 14,
      drift: [-0.095, 0.03],
      scale: [3.6, 2.6],
      colorCore: 0x5c1f1a,
      colorRim: 0xf08c4a,
      opacity: 0.23,
      phase: 1.1,
    });
    if (!low) {
      this.addGroundMistLayer({
        pos: [2.2, 0.74, -10.2],
        w: 32,
        d: 9.5,
        rotX: -Math.PI / 2 + 0.36,
        rotY: 0.12,
        drift: [0.08, -0.022],
        scale: [3.4, 2.2],
        colorCore: 0x6e241b,
        colorRim: 0x6edfff,
        opacity: 0.20,
        phase: 3.2,
        renderOrder: 12,
      });
      this.addGroundMistLayer({
        pos: [-0.8, 1.55, -15.8],
        w: 40,
        d: 11.0,
        rotX: -Math.PI / 2 + 0.65,
        rotY: -0.08,
        drift: [-0.06, 0.015],
        scale: [2.9, 2.0],
        colorCore: 0x4c1714,
        colorRim: 0xd96b34,
        opacity: 0.24,
        phase: 5.0,
        renderOrder: 12,
      });
    }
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

    addMist([0.5, 1.15, -5.8], 18, 3.2, 0.18, 0.16, 0.0);
    if (!low) {
      addMist([-1.6, 0.85, -7.8], 16, 2.4, -0.14, 0.14, 2.7);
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

    // Wind-driven horizontal blizzard snow-squall streaks racing across the icy Mt. Gagazet ridge
    this.addBlizzardStreaks({
      count: low ? 26 : 68,
      center: [0.4, 2.9, -1.8],
      span: [22, 7.6, 13.5],
      velocity: [-11.5, -2.2, 1.6],
      colorA: 0xf4fbff,
      colorB: 0x8ccfff,
      opacity: 0.34,
      seed: 7907,
    });

    // Pulsing eerie violet-magenta Mortiorchis bio-luminescent glow!
    this.addPulsingLight(0xc26eff, [1.55, 2.4, -2.85], 4.8, 12, 2.6, 1.4, 1.1);

    // Layered alpine spindrift & drifting mountain-pass ground mist behind the ridge fighters
    this.addGroundMistLayer({
      pos: [0.6, 0.15, -5.2],
      w: 26,
      d: 14,
      drift: [-0.24, 0.045],
      scale: [3.8, 2.4],
      colorCore: 0x5c8ab8,
      colorRim: 0xdaf0ff,
      opacity: 0.24,
      phase: 0.6,
    });
    if (!low) {
      this.addGroundMistLayer({
        pos: [2.0, 0.58, -9.2],
        w: 32,
        d: 9.0,
        rotX: -Math.PI / 2 + 0.34,
        rotY: 0.14,
        drift: [-0.30, 0.032],
        scale: [4.2, 2.2],
        colorCore: 0x4c7ba8,
        colorRim: 0xcbe9ff,
        opacity: 0.22,
        phase: 2.8,
        renderOrder: 12,
      });
      this.addGroundMistLayer({
        pos: [-1.4, 1.25, -14.8],
        w: 40,
        d: 10.5,
        rotX: -Math.PI / 2 + 0.60,
        rotY: -0.10,
        drift: [-0.18, 0.02],
        scale: [3.1, 2.0],
        colorCore: 0x3b6796,
        colorRim: 0xb6e2ff,
        opacity: 0.25,
        phase: 4.6,
        renderOrder: 12,
      });
    }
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

    // Shimmering prismatic aurora ice-floor refraction caustics pulsing gently across the frozen lake
    this.addPrismaticIceCaustics([1.6, 0.019, -5.4], 28, low ? 0.24 : 0.34);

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

    // Layered glacial frost-vapor ground mist drifting silently over frozen Lake Macalania
    this.addGroundMistLayer({
      pos: [0.8, 0.12, -7.2],
      w: 30,
      d: 16,
      drift: [-0.075, 0.024],
      scale: [3.4, 2.8],
      colorCore: 0x2a6684,
      colorRim: 0x8ef5e4,
      opacity: 0.20,
      phase: 1.2,
    });
    if (!low) {
      this.addGroundMistLayer({
        pos: [-1.8, 0.52, -13.2],
        w: 38,
        d: 11.5,
        rotX: -Math.PI / 2 + 0.32,
        rotY: -0.12,
        drift: [0.062, -0.018],
        scale: [3.6, 2.2],
        colorCore: 0x225678,
        colorRim: 0x92d6ff,
        opacity: 0.21,
        phase: 3.5,
        renderOrder: 12,
      });
      this.addGroundMistLayer({
        pos: [2.6, 1.18, -22.0],
        w: 50,
        d: 13.0,
        rotX: -Math.PI / 2 + 0.58,
        rotY: 0.10,
        drift: [-0.048, 0.012],
        scale: [3.0, 2.0],
        colorCore: 0x1c4566,
        colorRim: 0x7ef2dc,
        opacity: 0.23,
        phase: 5.4,
        renderOrder: 12,
      });
    }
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

    // Graceful ascending neon-magenta & cerulean Dressphere Garment Grid ribbon arcs framing the cathedral colonnade
    this.addEnergyRibbon({
      points: [
        [-6.6, 0.5, -5.2],
        [-5.8, 2.8, -5.9],
        [-6.4, 5.2, -5.4],
        [-4.8, 7.6, -4.6],
        [-1.8, 9.2, -4.0],
      ],
      radius: 0.13,
      colorA: 0xff52c8,
      colorB: 0x3fe4ff,
      opacity: 0.42,
      speed: 0.92,
      sway: 0.22,
      phase: 0.4,
      pulseFreq: 20.0,
    });
    this.addEnergyRibbon({
      points: [
        [5.8, 0.5, -4.4],
        [5.1, 2.9, -5.2],
        [5.7, 5.4, -4.8],
        [4.2, 7.7, -4.2],
        [1.4, 9.2, -3.8],
      ],
      radius: 0.13,
      colorA: 0x3fe4ff,
      colorB: 0xff52c8,
      opacity: 0.42,
      speed: 0.96,
      sway: 0.22,
      phase: 2.6,
      pulseFreq: 20.0,
    });
    if (!low) {
      this.addEnergyRibbon({
        points: [
          [-6.4, 2.2, -6.9],
          [-3.2, 5.8, -7.2],
          [0.0, 7.4, -7.0],
          [3.4, 5.8, -7.1],
          [6.2, 2.2, -6.6],
        ],
        radius: 0.11,
        colorA: 0xff7ae0,
        colorB: 0x62ecff,
        opacity: 0.34,
        speed: 0.85,
        sway: 0.18,
        phase: 1.5,
        pulseFreq: 24.0,
      });
    }

    // Pulsing Bahamut Mega-Flare energy core light!
    this.addPulsingLight(0xe09cff, [-2.4, 3.2, -2.5], 4.2, 14, 1.9, 1.3, 0.7);

    // Subtle cathedral vault floor mist behind Bahamut & the colonnade
    this.addGroundMistLayer({
      pos: [0.0, 0.14, -7.8],
      w: 24,
      d: 13,
      drift: [0.06, -0.02],
      scale: [3.2, 2.4],
      colorCore: 0x261e52,
      colorRim: 0x8cc8ff,
      opacity: 0.20,
      phase: 1.8,
    });
  }

  update(clock: number, dt = 0.016): void {
    if (this.disposed) return;
    const motionScale = eyeCandy.reduceMotion ? 0.22 : 1.0;
    const t = clock * motionScale;
    const step = dt * motionScale;
    for (const m of this.materials) {
      const u = m.uniforms['uTime'];
      if (u) u.value = t;
    }
    for (const r of this.rotators) {
      r.mesh.rotation.z += r.speed * step;
    }
    for (const l of this.lights) {
      l.light.intensity = Math.max(0.2, l.base + Math.sin(t * l.freq + l.phase) * l.amp);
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
