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

/** Tuned radial/axial segment count for cached Dressphere ribbon helices (60 FPS locked). */
export const DRESS_RIBBON_HELIX_SEGMENTS = 36;

/** Fixed pooled slot count (Yuna, Rikku, Paine can all swap concurrently with zero allocations). */
export const DRESS_RIBBON_POOL_SIZE = 3;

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

/** Build a smooth unit-height helical silk ribbon `BufferGeometry` spiraling around Y from `0` up to `height`. */
function createHelixRibbonGeometry(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  turns: number,
  ribbonWidth: number,
  phaseOffset: number,
  segments = DRESS_RIBBON_HELIX_SEGMENTS,
): BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = phaseOffset + t * turns * Math.PI * 2;
    const waist = 1.0 - 0.14 * Math.sin(t * Math.PI);
    const r = (radiusBottom + (radiusTop - radiusBottom) * t) * waist;
    const y = t * height;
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

interface CachedRibbonGeometries {
  readonly grid: PlaneGeometry;
  readonly helices: readonly [BufferGeometry, BufferGeometry];
  readonly crown: TorusGeometry;
}

interface PooledRibbonSlot {
  readonly group: Group;
  readonly ribbonPivot: Group;
  readonly crownRing: Mesh;
  readonly gridMat: ShaderMaterial;
  readonly helixMatA: ShaderMaterial;
  readonly helixMatB: ShaderMaterial;
  readonly crownMat: ShaderMaterial;
  readonly materials: readonly [ShaderMaterial, ShaderMaterial, ShaderMaterial, ShaderMaterial];
  active: boolean;
  anchor: Object3D | null;
  height: number;
  duration: number;
  age: number;
  seq: number;
}

const HELIX_SPECS = [
  { rBot: 0.72, rTop: 0.56, turns: 2.35, width: 0.11, phase: 0, swapColors: false },
  { rBot: 0.58, rTop: 0.78, turns: 2.05, width: 0.08, phase: Math.PI, swapColors: true },
] as const;

function makeGridMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: GARMENT_GRID_VERT,
    fragmentShader: GARMENT_GRID_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new Color(0x6ce8ff) },
      uColorB: { value: new Color(0xffa8e6) },
    },
  });
}

function makeHelixMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: RIBBON_HELIX_VERT,
    fragmentShader: RIBBON_HELIX_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new Color(0x6ce8ff) },
      uColorB: { value: new Color(0xffa8e6) },
    },
  });
}

function makeCrownMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: CROWN_RING_VERT,
    fragmentShader: CROWN_RING_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new Color(0x6ce8ff) },
      uColorB: { value: new Color(0xffa8e6) },
    },
  });
}

export interface DressRibbonPrewarmHandle {
  readonly group: Group;
  /** Advance boot warmup frame counter; hides after 2 rendered frames once D3D11/WebGL has compiled all 3 programs. */
  tick(): void;
  dispose(): void;
}

/**
 * Tiny zero-texture boot pre-warm group carrying the exact 3 `DressRibbonSystem` shader programs
 * (`GARMENT_GRID`, `RIBBON_HELIX`, `CROWN_RING`) at sub-pixel scale and near-zero alpha so ANGLE/D3D11
 * compiles & caches every ribbon pipeline on stage boot rather than stalling Swap 1 mid-battle.
 */
export function createDressRibbonPrewarmGroup(): DressRibbonPrewarmHandle {
  const group = new Group();
  group.name = 'yrp-dress-ribbon-prewarm';
  group.position.set(0, 1.2, -1.5);
  group.scale.setScalar(0.0001);

  const geo = new PlaneGeometry(0.1, 0.1);
  const gridMat = makeGridMaterial();
  const helixMat = makeHelixMaterial();
  const crownMat = makeCrownMaterial();
  for (const m of [gridMat, helixMat, crownMat]) {
    m.uniforms['uProgress']!.value = 0.5;
    m.uniforms['uTime']!.value = 0.25;
    m.uniforms['uIntensity']!.value = 0.0001;
  }

  for (const m of [gridMat, helixMat, crownMat]) {
    const probe = new Mesh(geo, m);
    probe.frustumCulled = false;
    group.add(probe);
  }

  let framesLeft = 2;
  return {
    group,
    tick(): void {
      if (framesLeft > 0) {
        framesLeft--;
        if (framesLeft === 0) group.visible = false;
      }
    },
    dispose(): void {
      geo.dispose();
      gridMat.dispose();
      helixMat.dispose();
      crownMat.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}

/**
 * Manages active 3D Garment Grid Dressphere Swap Ribbon Vortices for `YrpSkin`.
 * Pools & reuses both unit geometries AND pre-built `ShaderMaterial`s across all swaps
 * (zero per-swap `new ShaderMaterial` / `new BufferGeometry` / `dispose` churn; zero GPU textures).
 */
export class DressRibbonSystem {
  private readonly pool: PooledRibbonSlot[] = [];
  private readonly worldPos = new Vector3();
  private cachedGeos: CachedRibbonGeometries | null = null;
  private poolHost: Object3D | null = null;
  private spawnSeq = 0;

  /** Active burst count (read by unit tests). */
  get activeCount(): number {
    let count = 0;
    for (const slot of this.pool) {
      if (slot.active) count++;
    }
    return count;
  }

  /** Number of cached shared unit geometries currently allocated (`0` before first spawn/prewarm or after `dispose()`, `4` while warm). */
  get cachedGeometryCount(): number {
    return this.cachedGeos ? 4 : 0;
  }

  /** Number of pre-built pooled ribbon slots currently allocated (`0` before warm or after `dispose()`, `DRESS_RIBBON_POOL_SIZE` while warm). */
  get pooledSlotCount(): number {
    return this.pool.length;
  }

  /** Number of pooled `ShaderMaterial` instances reused across swaps (`0` before warm/after `dispose()`, `DRESS_RIBBON_POOL_SIZE * 4` while warm). */
  get pooledMaterialCount(): number {
    return this.pool.length * 4;
  }

  private ensureGeometries(): CachedRibbonGeometries {
    if (this.cachedGeos) return this.cachedGeos;
    const grid = new PlaneGeometry(2.35, 2.35);
    const h0 = HELIX_SPECS[0];
    const h1 = HELIX_SPECS[1];
    const helixA = createHelixRibbonGeometry(h0.rBot, h0.rTop, 1.0, h0.turns, h0.width, h0.phase, DRESS_RIBBON_HELIX_SEGMENTS);
    const helixB = createHelixRibbonGeometry(h1.rBot, h1.rTop, 1.0, h1.turns, h1.width, h1.phase, DRESS_RIBBON_HELIX_SEGMENTS);
    const crown = new TorusGeometry(0.74, 0.022, 8, DRESS_RIBBON_HELIX_SEGMENTS);
    this.cachedGeos = { grid, helices: [helixA, helixB], crown };
    return this.cachedGeos;
  }

  private createSlot(geos: CachedRibbonGeometries, index: number): PooledRibbonSlot {
    const group = new Group();
    group.name = `yrp-dress-ribbon:slot-${index}`;
    group.visible = false;

    const gridMat = makeGridMaterial();
    const gridMesh = new Mesh(geos.grid, gridMat);
    gridMesh.rotation.x = -Math.PI / 2;
    gridMesh.position.y = 0.035;
    gridMesh.renderOrder = 6;
    group.add(gridMesh);

    const ribbonPivot = new Group();
    ribbonPivot.position.y = 0.06;
    const helixMatA = makeHelixMaterial();
    const helixMeshA = new Mesh(geos.helices[0], helixMatA);
    helixMeshA.renderOrder = 7;
    const helixMatB = makeHelixMaterial();
    const helixMeshB = new Mesh(geos.helices[1], helixMatB);
    helixMeshB.renderOrder = 7;
    ribbonPivot.add(helixMeshA, helixMeshB);
    group.add(ribbonPivot);

    const crownMat = makeCrownMaterial();
    const crownRing = new Mesh(geos.crown, crownMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 0.06;
    crownRing.renderOrder = 8;
    group.add(crownRing);

    return {
      group,
      ribbonPivot,
      crownRing,
      gridMat,
      helixMatA,
      helixMatB,
      crownMat,
      materials: [gridMat, helixMatA, helixMatB, crownMat],
      active: false,
      anchor: null,
      height: 1.9,
      duration: DRESS_RIBBON_DURATION_SEC,
      age: 0,
      seq: 0,
    };
  }

  /** Pre-allocate & mount the fixed slot pool onto `host` so swaps perform zero material or geometry allocations. */
  prewarm(host: Object3D): void {
    const geos = this.ensureGeometries();
    if (this.pool.length === 0) {
      for (let i = 0; i < DRESS_RIBBON_POOL_SIZE; i++) {
        const slot = this.createSlot(geos, i);
        host.add(slot.group);
        this.pool.push(slot);
      }
      this.poolHost = host;
    } else if (this.poolHost !== host) {
      for (const slot of this.pool) {
        slot.group.removeFromParent();
        host.add(slot.group);
      }
      this.poolHost = host;
    }
  }

  private acquireSlot(host: Object3D): PooledRibbonSlot {
    this.prewarm(host);
    for (const slot of this.pool) {
      if (!slot.active) return slot;
    }
    // All slots busy: recycle oldest active slot cleanly in place
    let oldest = this.pool[0]!;
    for (let i = 1; i < this.pool.length; i++) {
      if (this.pool[i]!.seq < oldest.seq) oldest = this.pool[i]!;
    }
    return oldest;
  }

  /**
   * Activate a pooled 1.1s luminous 3D Garment Grid Ring & Prismatic Ribbon Helix centered on `anchor`
   * (the heroine's `PaintedActor`), parented under `host` (the scene's root group).
   * Zero `ShaderMaterial` or `BufferGeometry` allocations on warm swaps!
   */
  spawn(host: Object3D, anchor: Object3D, girl: Girl, height = 1.9, soft = false): void {
    const slot = this.acquireSlot(host);
    const [hexA, hexB] = HEROINE_COLORS[girl];
    const intensity = soft ? 0.45 : 1.0;
    const h = Number.isFinite(height) && height > 0.5 ? height : 1.9;

    slot.group.name = `yrp-dress-ribbon:${girl}`;
    slot.ribbonPivot.rotation.y = 0;
    slot.ribbonPivot.scale.set(1, h * 1.06, 1);
    slot.crownRing.position.y = 0.06;
    slot.crownRing.scale.setScalar(1);

    // Update all 4 pooled ShaderMaterials in place (zero allocations!)
    (slot.gridMat.uniforms['uColorA']!.value as Color).setHex(hexA);
    (slot.gridMat.uniforms['uColorB']!.value as Color).setHex(hexB);
    (slot.helixMatA.uniforms['uColorA']!.value as Color).setHex(hexA);
    (slot.helixMatA.uniforms['uColorB']!.value as Color).setHex(hexB);
    (slot.helixMatB.uniforms['uColorA']!.value as Color).setHex(hexB);
    (slot.helixMatB.uniforms['uColorB']!.value as Color).setHex(hexA);
    (slot.crownMat.uniforms['uColorA']!.value as Color).setHex(hexA);
    (slot.crownMat.uniforms['uColorB']!.value as Color).setHex(hexB);

    for (const mat of slot.materials) {
      mat.uniforms['uProgress']!.value = 0;
      mat.uniforms['uTime']!.value = 0;
      mat.uniforms['uIntensity']!.value = intensity;
    }

    slot.anchor = anchor;
    slot.height = h;
    slot.duration = DRESS_RIBBON_DURATION_SEC;
    slot.age = 0;
    slot.seq = ++this.spawnSeq;
    slot.active = true;
    slot.group.visible = true;
    this.syncAnchorPosition(slot.group, host, anchor);
  }

  private syncAnchorPosition(group: Group, host: Object3D, anchor: Object3D): void {
    anchor.getWorldPosition(this.worldPos);
    if (host.parent) {
      host.worldToLocal(this.worldPos);
    }
    group.position.set(this.worldPos.x, 0, this.worldPos.z);
  }

  /** Advance all active pooled ribbon vortices and hide any that finished their 1.1s lifespan (zero disposal churn). */
  update(dt: number): void {
    if (this.pool.length === 0) return;
    const step = Math.max(0, dt);

    for (const slot of this.pool) {
      if (!slot.active) continue;
      slot.age += step;
      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.anchor = null;
        slot.group.visible = false;
        continue;
      }

      const u = Math.min(1, slot.age / slot.duration);
      if (slot.group.parent && slot.anchor) {
        this.syncAnchorPosition(slot.group, slot.group.parent, slot.anchor);
      }

      slot.ribbonPivot.rotation.y += step * (5.2 - u * 1.8);
      const sweepEase = 1 - Math.pow(1 - Math.min(1, u / 0.82), 2.2);
      slot.crownRing.position.y = 0.06 + sweepEase * slot.height * 1.04;
      const crownScale = 1.0 + Math.sin(u * Math.PI) * 0.16;
      slot.crownRing.scale.setScalar(crownScale);

      for (const mat of slot.materials) {
        mat.uniforms['uProgress']!.value = u;
        mat.uniforms['uTime']!.value = slot.age;
      }
    }
  }

  /** Dispose all pooled materials, slots, and cached unit geometries cleanly (called by `YrpSkin.dispose()`). */
  dispose(): void {
    for (const slot of this.pool) {
      slot.active = false;
      slot.anchor = null;
      slot.group.visible = false;
      slot.group.removeFromParent();
      for (const m of slot.materials) m.dispose();
    }
    this.pool.length = 0;
    this.poolHost = null;
    if (this.cachedGeos) {
      this.cachedGeos.grid.dispose();
      this.cachedGeos.helices[0].dispose();
      this.cachedGeos.helices[1].dispose();
      this.cachedGeos.crown.dispose();
      this.cachedGeos = null;
    }
  }
}
