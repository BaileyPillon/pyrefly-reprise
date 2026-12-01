/**
 * **3D Garment Grid Dressphere Swap Ribbon Vortex** (`src/engine/yrp3d/dressRibbon.ts`, FFX-2 only).
 *
 * Whenever Yuna, Rikku, or Paine changes Dresspheres mid-battle in Bevelle Underground, spawns a
 * brief luminous 1.1s 3D spectacle anchored to the heroine's position on the arena floor:
 *  1. **Grounded Garment Grid Ring**: spinning hex-node circuit & luminous runic ring (`y = 0.035`).
 *  2. **Twin Prismatic Ribbon Helices**: counter-spiraling translucent iridescent silk ribbons
 *     sweeping upward around the heroine from boots to shoulders with feathered additive glow.
 *  3. **Ascending Prism Crown Ring**: sweeping horizontal light ring rising through the swap peak.
 *
 * 100% pure analytic GLSL shaders with **ZERO GPU Texture allocations** (preserving zero-leak
 * invariants in `tests/unit/yrp3d/retry-leak.test.ts`); every geometry & material is disposed
 * automatically on completion (`1.1s`) or immediately when `dispose()` is called.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
  type Object3D,
} from 'three';
import type { Girl } from './dress.ts';

/** Default total duration of one Garment Grid Dressphere swap ribbon vortex (seconds). */
export const DRESS_RIBBON_DURATION_SEC = 1.1;

const HEROINE_COLORS: Readonly<Record<Girl, readonly [number, number]>> = {
  yuna: [0x6ce8ff, 0xffa8e6],
  rikku: [0xffe066, 0x6ef5c8],
  paine: [0xc884ff, 0xff7aa8],
};

// ---------------------------------------------------------------------------
// Analytic GLSL Shaders (ZERO Texture uniforms -> zero GPU texture leaks!)
// ---------------------------------------------------------------------------

const GARMENT_GRID_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GARMENT_GRID_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  float ring(float r, float c, float w) {
    return smoothstep(w, 0.0, abs(r - c));
  }

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;

    float ang = atan(vUv.y, vUv.x);
    float spin = ang + uTime * 2.4;
    float counter = ang - uTime * 3.1;

    // Expanding activation envelope (crisp entry, smooth radiant decay)
    float envIn = smoothstep(0.0, 0.14, uProgress);
    float envOut = 1.0 - smoothstep(0.68, 1.0, uProgress);
    float env = envIn * envOut;
    if (env <= 0.002) discard;

    float outerRing = ring(r, 0.90, 0.036) + ring(r, 0.78, 0.020);
    float innerRing = ring(r, 0.50, 0.022);

    // Six orbiting Garment Grid node gems + connecting hex polygon
    float sector = 6.2831853 / 6.0;
    float localA = mod(spin + sector * 0.5, sector) - sector * 0.5;
    float hexEdge = ring(cos(localA) * r, 0.68, 0.018) * step(r, 0.84);
    vec2 nodePos = vec2(cos(localA), sin(localA)) * r;
    float nodeDot = smoothstep(0.095, 0.02, length(nodePos - vec2(0.78, 0.0)));

    // Radial shockwave ripple expanding outward at swap peak
    float waveR = clamp(uProgress * 1.18, 0.0, 1.05);
    float shock = exp(-pow((r - waveR) * 11.0, 2.0)) * (1.0 - uProgress * 0.65);

    // Subtle rotating filigree ticks
    float ticks = smoothstep(0.45, 0.85, sin(counter * 18.0)) * ring(r, 0.62, 0.048);

    float lum = outerRing * 0.95 + innerRing * 0.72 + hexEdge * 0.82 + nodeDot * 1.35 + shock * 0.90 + ticks * 0.48;
    vec3 prism = 0.55 + 0.45 * cos(vec3(0.0, 2.094, 4.188) + spin * 1.5 - uTime * 4.2);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.25, 0.92, r));
    col = mix(col, prism, 0.42);
    col = mix(col, vec3(1.0, 0.98, 0.95), clamp(nodeDot * 0.75 + shock * 0.65, 0.0, 1.0));

    float alpha = clamp(lum * env * uIntensity * 0.88, 0.0, 0.95);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * (1.35 * uIntensity), alpha);
  }
`;

const RIBBON_HELIX_VERT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    // Gentle outward radial flare & silk wave flutter as the transformation unfolds
    float radialFlare = 1.0 + smoothstep(0.55, 1.0, uProgress) * 0.36;
    float wave = sin(uv.x * 16.0 - uTime * 11.0) * 0.035;
    pos.x = pos.x * radialFlare + normalize(vec2(pos.x, pos.z) + vec2(1e-4)).x * wave;
    pos.z = pos.z * radialFlare + normalize(vec2(pos.x, pos.z) + vec2(1e-4)).y * wave;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RIBBON_HELIX_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    // Ribbon head sweeps rapidly upward (0..0.38), tail follows cleanly (0.52..1.0)
    float head = smoothstep(0.0, 0.36, uProgress) * 1.15;
    float tail = smoothstep(0.46, 0.98, uProgress) * 1.15 - 0.12;
    float along = smoothstep(head + 0.04, head - 0.16, vUv.x) * smoothstep(tail - 0.14, tail + 0.08, vUv.x);
    if (along <= 0.002) discard;

    // Silk ribbon cross-section: bright luminous spine with feathered translucent edges
    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float silk = pow(clamp(edge, 0.0, 1.0), 1.35);
    float core = pow(clamp(edge, 0.0, 1.0), 4.2);

    // Flowing prismatic Dressphere shimmer along the ribbon length
    float flow = vUv.x * 6.2831853 * 1.6 - uTime * 7.5;
    vec3 prism = 0.56 + 0.44 * cos(vec3(0.0, 2.094, 4.188) + flow);
    vec3 col = mix(uColorA, uColorB, clamp(vUv.x, 0.0, 1.0));
    col = mix(col, prism, 0.52);
    col = mix(col, vec3(1.0, 0.99, 0.96), core * 0.72);

    float fadeEnds = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.90, 1.0, vUv.x));
    float alpha = clamp((silk * 0.72 + core * 0.55) * along * fadeEnds * uIntensity, 0.0, 0.92);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * (1.42 * uIntensity), alpha);
  }
`;

const CROWN_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CROWN_RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float env = smoothstep(0.05, 0.20, uProgress) * (1.0 - smoothstep(0.62, 0.94, uProgress));
    if (env <= 0.002) discard;
    float ang = vUv.x * 6.2831853;
    float glint = 0.65 + 0.35 * sin(ang * 12.0 - uTime * 9.0);
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(ang * 2.0 + uTime * 5.0));
    col = mix(col, vec3(1.0), 0.38 * glint);
    gl_FragColor = vec4(col * (1.5 * uIntensity), clamp(env * glint * uIntensity * 0.85, 0.0, 0.92));
  }
`;

/** Build a smooth helical silk ribbon `BufferGeometry` spiraling around Y from `0.06` up to `height * 1.08`. */
function createHelixRibbonGeometry(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  turns: number,
  ribbonWidth: number,
  phaseOffset: number,
  segments = 64,
): BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = phaseOffset + t * turns * Math.PI * 2;
    const waist = 1.0 - 0.14 * Math.sin(t * Math.PI);
    const r = (radiusBottom + (radiusTop - radiusBottom) * t) * waist;
    const y = 0.06 + t * height;
    const taper = Math.sin(t * Math.PI);
    const halfW = ribbonWidth * (0.28 + 0.72 * taper) * 0.5;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Slight radial tilt so the ribbon catches camera angles from both front and side
    const x0 = cosA * (r - halfW * 0.22);
    const z0 = sinA * (r - halfW * 0.22);
    const y0 = y - halfW;

    const x1 = cosA * (r + halfW * 0.22);
    const z1 = sinA * (r + halfW * 0.22);
    const y1 = y + halfW;

    const vBase = i * 6;
    positions[vBase] = x0;
    positions[vBase + 1] = y0;
    positions[vBase + 2] = z0;
    positions[vBase + 3] = x1;
    positions[vBase + 4] = y1;
    positions[vBase + 5] = z1;

    const uvBase = i * 4;
    uvs[uvBase] = t;
    uvs[uvBase + 1] = 0;
    uvs[uvBase + 2] = t;
    uvs[uvBase + 3] = 1;

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

interface ActiveRibbonBurst {
  readonly group: Group;
  readonly anchor: Object3D;
  readonly ribbonPivot: Group;
  readonly crownRing: Mesh;
  readonly geometries: BufferGeometry[];
  readonly materials: ShaderMaterial[];
  readonly height: number;
  readonly duration: number;
  age: number;
}

/**
 * Manages active 3D Garment Grid Dressphere Swap Ribbon Vortices for `YrpSkin`.
 * Pure procedural geometry & shaders — zero GPU textures allocated or leaked.
 */
export class DressRibbonSystem {
  private readonly bursts: ActiveRibbonBurst[] = [];
  private readonly worldPos = new Vector3();

  /** Active burst count (read by unit tests). */
  get activeCount(): number {
    return this.bursts.length;
  }

  /**
   * Spawn a 1.1s luminous 3D Garment Grid Ring & Prismatic Ribbon Helix centered on `anchor`
   * (the heroine's `PaintedActor`), parented under `host` (the scene's root group).
   */
  spawn(host: Object3D, anchor: Object3D, girl: Girl, height = 1.9, soft = false): void {
    const [hexA, hexB] = HEROINE_COLORS[girl];
    const colA = new Color(hexA);
    const colB = new Color(hexB);
    const intensity = soft ? 0.45 : 1.0;
    const h = Number.isFinite(height) && height > 0.5 ? height : 1.9;

    const group = new Group();
    group.name = `yrp-dress-ribbon:${girl}`;
    const geometries: BufferGeometry[] = [];
    const materials: ShaderMaterial[] = [];

    // 1. Grounded Garment Grid Hex-Node Floor Ring
    const gridGeo = new PlaneGeometry(2.35, 2.35);
    const gridMat = new ShaderMaterial({
      vertexShader: GARMENT_GRID_VERT,
      fragmentShader: GARMENT_GRID_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uIntensity: { value: intensity },
        uColorA: { value: colA.clone() },
        uColorB: { value: colB.clone() },
      },
    });
    const gridMesh = new Mesh(gridGeo, gridMat);
    gridMesh.rotation.x = -Math.PI / 2;
    gridMesh.position.y = 0.035;
    gridMesh.renderOrder = 6;
    group.add(gridMesh);
    geometries.push(gridGeo);
    materials.push(gridMat);

    // 2. Twin Counter-Spiraling Prismatic Silk Ribbon Helices
    const ribbonPivot = new Group();
    const helixSpecs = [
      { rBot: 0.72, rTop: 0.56, turns: 2.35, width: 0.22, phase: 0, swapColors: false },
      { rBot: 0.58, rTop: 0.78, turns: 2.05, width: 0.16, phase: Math.PI, swapColors: true },
    ];
    for (const hs of helixSpecs) {
      const rGeo = createHelixRibbonGeometry(hs.rBot, hs.rTop, h * 1.06, hs.turns, hs.width, hs.phase);
      const rMat = new ShaderMaterial({
        vertexShader: RIBBON_HELIX_VERT,
        fragmentShader: RIBBON_HELIX_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uProgress: { value: 0 },
          uTime: { value: 0 },
          uIntensity: { value: intensity },
          uColorA: { value: (hs.swapColors ? colB : colA).clone() },
          uColorB: { value: (hs.swapColors ? colA : colB).clone() },
        },
      });
      const rMesh = new Mesh(rGeo, rMat);
      rMesh.renderOrder = 7;
      ribbonPivot.add(rMesh);
      geometries.push(rGeo);
      materials.push(rMat);
    }
    group.add(ribbonPivot);

    // 3. Ascending Prism Crown Ring sweeping from boots to shoulders
    const crownGeo = new TorusGeometry(0.74, 0.022, 8, 56);
    const crownMat = new ShaderMaterial({
      vertexShader: CROWN_RING_VERT,
      fragmentShader: CROWN_RING_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uIntensity: { value: intensity },
        uColorA: { value: colA.clone() },
        uColorB: { value: colB.clone() },
      },
    });
    const crownRing = new Mesh(crownGeo, crownMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 0.06;
    crownRing.renderOrder = 8;
    group.add(crownRing);
    geometries.push(crownGeo);
    materials.push(crownMat);

    this.syncAnchorPosition(group, host, anchor);
    host.add(group);

    this.bursts.push({
      group,
      anchor,
      ribbonPivot,
      crownRing,
      geometries,
      materials,
      height: h,
      duration: DRESS_RIBBON_DURATION_SEC,
      age: 0,
    });
  }

  private syncAnchorPosition(group: Group, host: Object3D, anchor: Object3D): void {
    anchor.getWorldPosition(this.worldPos);
    if (host.parent) {
      host.worldToLocal(this.worldPos);
    }
    group.position.set(this.worldPos.x, 0, this.worldPos.z);
  }

  /** Advance all active ribbon vortices and dispose any that finished their 1.1s lifespan. */
  update(dt: number): void {
    if (this.bursts.length === 0) return;
    const step = Math.max(0, dt);

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]!;
      b.age += step;
      if (b.age >= b.duration) {
        this.disposeBurst(b);
        this.bursts.splice(i, 1);
        continue;
      }

      const u = Math.min(1, b.age / b.duration);
      if (b.group.parent) {
        this.syncAnchorPosition(b.group, b.group.parent, b.anchor);
      }

      b.ribbonPivot.rotation.y += step * (5.2 - u * 1.8);
      const sweepEase = 1 - Math.pow(1 - Math.min(1, u / 0.82), 2.2);
      b.crownRing.position.y = 0.06 + sweepEase * b.height * 1.04;
      const crownScale = 1.0 + Math.sin(u * Math.PI) * 0.16;
      b.crownRing.scale.setScalar(crownScale);

      for (const mat of b.materials) {
        mat.uniforms['uProgress']!.value = u;
        mat.uniforms['uTime']!.value = b.age;
      }
    }
  }

  private disposeBurst(b: ActiveRibbonBurst): void {
    b.group.removeFromParent();
    for (const g of b.geometries) g.dispose();
    for (const m of b.materials) m.dispose();
  }

  /** Dispose all active bursts immediately (called by `YrpSkin.dispose()`). */
  dispose(): void {
    for (const b of this.bursts) this.disposeBurst(b);
    this.bursts.length = 0;
  }
}
