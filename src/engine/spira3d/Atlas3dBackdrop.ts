/**
 * Living 3D Spira Sphere Grid & Pilgrimage Astrolabe Backdrop (`src/engine/spira3d/Atlas3dBackdrop.ts`).
 *
 * Powers the Spira 3D Atlas (`ChapterSelectScreen`) with a real-time 60 fps Final Fantasy X
 * holographic 3D Sphere Grid constellation behind the translucent glass chapter cards:
 *  - Three counter-rotating golden-cyan Spiran Fayth Astrolabe rings with animated rune glow
 *  - 66-node 3D FFX Sphere Grid constellation with animated traveling AP energy pulse filaments
 *  - Six orbiting biome Memory Spheres (Macalania, Fahrenheit, Gagazet, Zanarkand, Dream's End,
 *    Bevelle) that smoothly rotate forward and pulse when each chapter is highlighted
 *  - Interactive 3D pointer parallax & Sending pyrefly curl-vortex
 *  - Silent low-priority HTTP pre-warming of the hovered chapter's 4x PBR `stage-*.glb` so
 *    launching a live 3D cutscene or battle opens with zero cold-cache stage pop-in
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Fog,
  Group,
  IcosahedronGeometry,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  RingGeometry,
  Scene,
  ShaderMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { audio, biomeForTrack, type SpiraBiome } from '../../audio/index.ts';
import { WENDIGO_CHAPTER_ID } from '../../data/ffx/wendigo-ids.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, SPIRA_SKY_THEMES, type SpiraSkyDomeHandle, type SpiraSkyPreset } from './SpiraSkyDomes.ts';

interface AtlasChapterVisual {
  readonly preset: SpiraSkyPreset;
  readonly biome: SpiraBiome;
  readonly index: number;
  readonly primary: number;
  readonly secondary: number;
  readonly stageGlb: string | null;
  /** Soft atmospheric panorama exposure keeping glass chapter cards 100% legible. */
  readonly panoExposure: number;
  /** Vertical framing offset for the curved 2K UE5 panorama behind the astrolabe. */
  readonly panoYOffset: number;
}

const ATLAS_VISUALS: Readonly<Record<string, AtlasChapterVisual>> = {
  [WENDIGO_CHAPTER_ID]: {
    preset: 'macalania-aurora',
    biome: 'macalania',
    index: 0,
    primary: 0x5ef2ff,
    secondary: 0x8effca,
    stageGlb: null,
    panoExposure: 0.68,
    panoYOffset: 10,
  },
  'wendigo-lake': {
    preset: 'macalania-aurora',
    biome: 'macalania',
    index: 0,
    primary: 0x5ef2ff,
    secondary: 0x8effca,
    stageGlb: null,
    panoExposure: 0.68,
    panoYOffset: 10,
  },
  'evrae-airship': {
    preset: 'fahrenheit-daylight',
    biome: 'fahrenheit',
    index: 1,
    primary: 0xffe082,
    secondary: 0x8be6ff,
    stageGlb: 'models-exp/spira-stages/stage-fahrenheit.glb',
    panoExposure: 0.56,
    panoYOffset: 10,
  },
  'seymour-flux': {
    preset: 'gagazet-squall',
    biome: 'gagazet',
    index: 2,
    primary: 0xa0dcff,
    secondary: 0xe6f4ff,
    stageGlb: 'models-exp/spira-stages/stage-gagazet.glb',
    panoExposure: 0.72,
    panoYOffset: 11,
  },
  yunalesca: {
    preset: 'zanarkand-twilight',
    biome: 'zanarkand',
    index: 3,
    primary: 0xffce70,
    secondary: 0xc996ff,
    stageGlb: 'models-exp/spira-stages/stage-dome.glb',
    panoExposure: 0.74,
    panoYOffset: 12,
  },
  'braskas-final-aeon': {
    preset: 'dreams-end-sin',
    biome: 'dreams-end',
    index: 4,
    primary: 0xff7b42,
    secondary: 0xffd27a,
    stageGlb: 'models-exp/spira-stages/stage-dreams-end.glb',
    panoExposure: 0.64,
    panoYOffset: 10,
  },
  'ffx2-bahamut': {
    preset: 'bevelle-vault',
    biome: 'bevelle',
    index: 5,
    primary: 0xff94dc,
    secondary: 0x9eb8ff,
    stageGlb: null,
    panoExposure: 0.72,
    panoYOffset: 11,
  },
};

const ORBIT_COLORS = [0x5ef2ff, 0xffe082, 0xa0dcff, 0xffce70, 0xff7b42, 0xff94dc] as const;

const warmedStages = new Set<string>();

/** Silently pre-warm the hovered chapter's 4x PBR stage GLB into the browser HTTP cache. */
export function warmSpiraStageForChapter(chapterId: string): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  const vis = ATLAS_VISUALS[chapterId];
  if (!vis?.stageGlb || warmedStages.has(vis.stageGlb)) return;
  warmedStages.add(vis.stageGlb);
  const url = `${spiraBaseUrl()}${vis.stageGlb}`;
  try {
    void fetch(url, { priority: 'low' } as RequestInit)
      .then((res) => (res.ok ? res.arrayBuffer() : undefined))
      .catch(() => {
        warmedStages.delete(vis.stageGlb!);
      });
  } catch {
    warmedStages.delete(vis.stageGlb);
  }
}

export function skyPresetForChapter(chapterId: string): SpiraSkyPreset {
  return (ATLAS_VISUALS[chapterId] ?? ATLAS_VISUALS['yunalesca']!).preset;
}

/** Resolve the live Spira ambience biome synced with any hovered Atlas chapter. */
export function biomeForAtlasChapter(chapterId: string): SpiraBiome {
  const direct = ATLAS_VISUALS[chapterId];
  if (direct) return direct.biome;
  const inferred = biomeForTrack(chapterId);
  return inferred !== 'silent' ? inferred : 'zanarkand';
}

const ASTROLABE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ASTROLABE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uPulse;
  uniform float uFreq;
  varying vec2 vUv;
  void main() {
    float ang = vUv.x * 6.2831853;
    float ticks = smoothstep(0.35, 0.85, sin(ang * uFreq + uTime * 0.75) * 0.5 + 0.5);
    float fine = smoothstep(0.6, 0.96, sin(ang * (uFreq * 4.0) - uTime * 1.4) * 0.5 + 0.5);
    float band = pow(sin(vUv.y * 3.14159265), 1.3);
    float wave = 0.65 + 0.35 * sin(ang * 3.0 - uTime * 2.1);
    float alpha = clamp((0.18 + ticks * 0.36 + fine * 0.28 + uPulse * 0.32) * band * wave, 0.0, 0.95);
    vec3 col = mix(uColorA, uColorB, ticks * 0.65 + fine * 0.35);
    col = mix(col, vec3(1.0, 0.98, 0.9), fine * 0.45 + uPulse * 0.35);
    gl_FragColor = vec4(col * 1.25, alpha * 0.52);
  }
`;

const FILAMENT_VERT = /* glsl */ `
  attribute float aPhase;
  varying float vPhase;
  varying float vRadial;
  void main() {
    vPhase = aPhase;
    vRadial = length(position.xy) / 12.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FILAMENT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uRipple;
  varying float vPhase;
  varying float vRadial;
  void main() {
    // Traveling AP energy wave streaming smoothly along the 3D Sphere Grid paths
    float flow = sin(vPhase * 12.56637 - uTime * 2.6);
    float spark = pow(max(0.0, flow), 5.0);
    float rippleRing = exp(-pow((vRadial - (1.0 - uRipple) * 1.25) * 6.5, 2.0)) * uRipple;
    float alpha = clamp(0.16 + spark * 0.52 + rippleRing * 0.68, 0.0, 0.95);
    vec3 col = mix(uColorA, uColorB, 0.45 + 0.55 * sin(vPhase * 6.28 + uTime * 0.6));
    col = mix(col, vec3(1.0, 0.97, 0.88), clamp(spark * 0.65 + rippleRing * 0.8, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.35, alpha * 0.62);
  }
`;

const NODE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uRipple;
  attribute float aSize;
  attribute float aPhase;
  varying float vGlow;
  varying float vPhase;
  void main() {
    vPhase = aPhase;
    float rad = length(position.xy) / 12.5;
    float rWave = exp(-pow((rad - (1.0 - uRipple) * 1.25) * 6.0, 2.0)) * uRipple;
    float beat = 0.72 + 0.28 * sin(uTime * 2.2 + aPhase * 6.28318);
    vGlow = clamp(beat + rWave * 0.9, 0.0, 1.8);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * (1.0 + rWave * 0.65) * (210.0 / max(1.0, -mv.z)), 4.0, 38.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const NODE_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying float vGlow;
  varying float vPhase;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 11.0);
    float ring = smoothstep(0.42, 0.62, d) * (1.0 - smoothstep(0.62, 0.88, d)) * 0.55;
    float halo = pow(max(0.0, 1.0 - d), 2.3) * 0.42;
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vPhase * 6.28318));
    col = mix(col, vec3(1.0, 0.99, 0.94), clamp(core * 0.82, 0.0, 1.0));
    gl_FragColor = vec4(col * (1.35 + core * 0.6), clamp((core + ring + halo) * vGlow * 0.78, 0.0, 1.0));
  }
`;

interface MemorySphereOrb {
  readonly group: Group;
  readonly coreMat: MeshBasicMaterial;
  readonly haloMat: MeshBasicMaterial;
  readonly baseAngle: number;
}

export class Atlas3dBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 16 / 9, 0.2, 420);
  private readonly sky: SpiraSkyDomeHandle;
  private readonly pyreflies: SpiraPyreflies;
  private readonly gridRoot = new Group();
  private readonly astrolabeRings: Array<{ mesh: Mesh; mat: ShaderMaterial; speedZ: number; speedY: number }> = [];
  private readonly filamentMat: ShaderMaterial;
  private readonly nodeMat: ShaderMaterial;
  private readonly memoryOrbs: MemorySphereOrb[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Array<{ dispose(): void }> = [];

  private readonly bgColor = new Color(0x09162d);
  private readonly targetBg = new Color(0x09162d);
  private readonly accentA = new Color(0x5ef2ff);
  private readonly targetAccentA = new Color(0x5ef2ff);
  private readonly accentB = new Color(0xffe082);
  private readonly targetAccentB = new Color(0xffe082);

  private readonly pointer = new Vector2(0, 0);
  private readonly smoothPointer = new Vector2(0, 0);
  private targetPreset: SpiraSkyPreset = 'macalania-aurora';
  private activeBiome: SpiraBiome = 'macalania';
  private panoExposure = 0.68;
  private targetPanoExposure = 0.68;
  private activeChapterIdx = 0;
  private targetGridAngle = 0;
  private gridAngle = 0;
  private ripple = 0;
  private vortexEnergy = 0;
  private clock = 0;
  private disposed = false;

  private readonly onPointerMove = (e: PointerEvent): void => {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    this.pointer.set((e.clientX / w) * 2 - 1, (e.clientY / h) * 2 - 1);
    this.vortexEnergy = 1.0;
  };

  constructor(initialChapterId = 'wendigo-lake', lowEffects = false) {
    const vis = ATLAS_VISUALS[initialChapterId] ?? ATLAS_VISUALS['wendigo-lake']!;
    this.targetPreset = vis.preset;
    this.activeBiome = biomeForAtlasChapter(initialChapterId);
    this.targetPanoExposure = vis.panoExposure;
    this.panoExposure = vis.panoExposure;
    this.activeChapterIdx = vis.index;
    this.targetGridAngle = -(vis.index / 6) * Math.PI * 2;
    this.gridAngle = this.targetGridAngle;

    const theme = SPIRA_SKY_THEMES[this.targetPreset];
    this.bgColor.setHex(theme.mid);
    this.targetBg.setHex(theme.mid);
    this.accentA.setHex(vis.primary);
    this.targetAccentA.setHex(vis.primary);
    this.accentB.setHex(vis.secondary);
    this.targetAccentB.setHex(vis.secondary);

    this.scene.background = this.bgColor;
    this.scene.fog = new Fog(this.bgColor, 18, 120);

    this.sky = createSpiraSkyDome(this.targetPreset, 180);
    this.applyPanoramaFraming(vis, true);
    this.scene.add(this.sky.mesh);

    // 1. Holographic 3D Spira Sphere Grid Constellation & Counter-Rotating Fayth Astrolabe
    this.gridRoot.name = 'spira-atlas:sphere-grid';
    this.gridRoot.position.set(1.2, 0.85, -16.5);
    this.gridRoot.rotation.set(-0.34, 0.14, 0);
    this.scene.add(this.gridRoot);

    const ringSpecs = [
      { radius: 6.4, tube: 0.055, freq: 18, speedZ: 0.09, speedY: 0.03, tiltX: 0.04 },
      { radius: 9.2, tube: 0.065, freq: 24, speedZ: -0.065, speedY: -0.025, tiltX: -0.09 },
      { radius: 12.2, tube: 0.075, freq: 32, speedZ: 0.045, speedY: 0.02, tiltX: 0.07 },
    ];
    for (const rs of ringSpecs) {
      const geo = new TorusGeometry(rs.radius, rs.tube, 10, lowEffects ? 64 : 120);
      this.geometries.push(geo);
      const mat = new ShaderMaterial({
        vertexShader: ASTROLABE_VERT,
        fragmentShader: ASTROLABE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: this.accentA.clone() },
          uColorB: { value: this.accentB.clone() },
          uPulse: { value: 0 },
          uFreq: { value: rs.freq },
        },
      });
      this.materials.push(mat);
      const mesh = new Mesh(geo, mat);
      mesh.rotation.x = rs.tiltX;
      this.gridRoot.add(mesh);
      this.astrolabeRings.push({ mesh, mat, speedZ: rs.speedZ, speedY: rs.speedY });
    }

    // Build 66-node 3D FFX Sphere Grid paths & crystalline nodes
    const nodePositions: number[] = [];
    const nodeSizes: number[] = [];
    const nodePhases: number[] = [];
    const linePositions: number[] = [];
    const linePhases: number[] = [];

    const gridRings = [
      { r: 3.1, count: 10, zOff: 0.6 },
      { r: 5.6, count: 16, zOff: 0.2 },
      { r: 8.3, count: 20, zOff: -0.35 },
      { r: 11.2, count: 20, zOff: -0.85 },
    ];
    const ringPoints: Vector3[][] = [];
    for (let ri = 0; ri < gridRings.length; ri++) {
      const gr = gridRings[ri]!;
      const pts: Vector3[] = [];
      for (let i = 0; i < gr.count; i++) {
        const a = (i / gr.count) * Math.PI * 2 + ri * 0.28;
        const wobble = Math.sin(a * 3 + ri * 1.4) * 0.34;
        const rr = gr.r + wobble;
        const p = new Vector3(Math.cos(a) * rr, Math.sin(a) * rr, gr.zOff + Math.cos(a * 2 + ri) * 0.42);
        pts.push(p);
        nodePositions.push(p.x, p.y, p.z);
        nodeSizes.push(i % 4 === 0 ? 1.85 : 1.05);
        nodePhases.push((ri * 0.25 + i / gr.count) % 1);
      }
      ringPoints.push(pts);
      // Connect adjacent Sphere Grid nodes along the ring
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[i]!;
        const p1 = pts[(i + 1) % pts.length]!;
        linePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
        linePhases.push(i / pts.length, (i + 1) / pts.length);
      }
      // Connect spokes to previous ring
      if (ri > 0) {
        const prev = ringPoints[ri - 1]!;
        for (let i = 0; i < prev.length; i += 2) {
          const p0 = prev[i]!;
          const targetIdx = Math.round((i / prev.length) * pts.length) % pts.length;
          const p1 = pts[targetIdx]!;
          linePositions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
          linePhases.push(0.0, 1.0);
        }
      }
    }

    const lineGeo = new BufferGeometry();
    lineGeo.setAttribute('position', new BufferAttribute(new Float32Array(linePositions), 3));
    lineGeo.setAttribute('aPhase', new BufferAttribute(new Float32Array(linePhases), 1));
    this.geometries.push(lineGeo);
    this.filamentMat = new ShaderMaterial({
      vertexShader: FILAMENT_VERT,
      fragmentShader: FILAMENT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: this.accentA.clone() },
        uColorB: { value: this.accentB.clone() },
        uRipple: { value: 0 },
      },
    });
    this.materials.push(this.filamentMat);
    const filaments = new LineSegments(lineGeo, this.filamentMat);
    this.gridRoot.add(filaments);

    const nodeGeo = new BufferGeometry();
    nodeGeo.setAttribute('position', new BufferAttribute(new Float32Array(nodePositions), 3));
    nodeGeo.setAttribute('aSize', new BufferAttribute(new Float32Array(nodeSizes), 1));
    nodeGeo.setAttribute('aPhase', new BufferAttribute(new Float32Array(nodePhases), 1));
    this.geometries.push(nodeGeo);
    this.nodeMat = new ShaderMaterial({
      vertexShader: NODE_VERT,
      fragmentShader: NODE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: this.accentA.clone() },
        uColorB: { value: this.accentB.clone() },
        uRipple: { value: 0 },
      },
    });
    this.materials.push(this.nodeMat);
    const nodes = new Points(nodeGeo, this.nodeMat);
    this.gridRoot.add(nodes);

    // 2. Six Orbiting Biome Crystal Memory Spheres (Macalania -> Bevelle)
    const orbCoreGeo = new IcosahedronGeometry(0.46, 2);
    const orbHaloGeo = new RingGeometry(0.62, 0.84, 32);
    this.geometries.push(orbCoreGeo, orbHaloGeo);
    for (let i = 0; i < 6; i++) {
      const baseAngle = (i / 6) * Math.PI * 2;
      const orbGroup = new Group();
      const col = new Color(ORBIT_COLORS[i]!);
      const coreMat = new MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.72,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const haloMat = new MeshBasicMaterial({
        color: col.clone().lerp(new Color(0xffffff), 0.35),
        transparent: true,
        opacity: 0.48,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      });
      this.materials.push(coreMat, haloMat);
      orbGroup.add(new Mesh(orbCoreGeo, coreMat), new Mesh(orbHaloGeo, haloMat));
      orbGroup.position.set(Math.cos(baseAngle) * 7.8, Math.sin(baseAngle) * 7.8, 0.9);
      this.gridRoot.add(orbGroup);
      this.memoryOrbs.push({ group: orbGroup, coreMat, haloMat, baseAngle });
    }

    // 3. Ambient Spira Pyreflies with interactive Sending vortex
    this.pyreflies = new SpiraPyreflies({
      theme: 'title',
      count: lowEffects ? 80 : 195,
      radius: 19,
      height: 12,
      minY: -3.5,
      center: [0, 0, -14],
      sizeScale: 1.18,
    });
    this.scene.add(this.pyreflies.points);

    this.camera.position.set(0, 1.4, 8.5);
    this.camera.lookAt(0, 1.6, -28);

    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    }
    audio.setSpiraAmbience?.(this.activeBiome);
    warmSpiraStageForChapter(initialChapterId);
  }

  get preset(): SpiraSkyPreset {
    return this.targetPreset;
  }

  get biome(): SpiraBiome {
    return this.activeBiome;
  }

  get panoramaName(): string | null {
    return this.sky.panorama?.mesh.name ?? null;
  }

  /** Frame the curved 2K UE5 panorama cleanly behind the Sphere Grid Astrolabe & glass cards. */
  private applyPanoramaFraming(vis: AtlasChapterVisual, immediate: boolean): void {
    const pano = this.sky.panorama;
    this.targetPanoExposure = vis.panoExposure;
    this.panoExposure = immediate ? vis.panoExposure : vis.panoExposure * 0.16;
    if (!pano) return;
    pano.mesh.position.y = vis.panoYOffset;
    pano.setExposure(this.panoExposure);
  }

  /** Alias matching the chapter-select hover/selection contract. */
  setChapter(chapterId: string): void {
    this.setThemeForChapter(chapterId);
  }

  setThemeForChapter(chapterId: string): void {
    const vis = ATLAS_VISUALS[chapterId] ?? ATLAS_VISUALS['yunalesca']!;
    const biome = biomeForAtlasChapter(chapterId);
    const presetChanged = vis.preset !== this.targetPreset;

    if (presetChanged) {
      // Preserve current sky shader uniforms across setPreset() so the new 2K UE5 panorama
      // mounts cleanly while surrounding sky colors still crossfade smoothly via lerpToward().
      const u = this.sky.material.uniforms;
      const prevTop = (u['uTop']!.value as Color).clone();
      const prevMid = (u['uMid']!.value as Color).clone();
      const prevHorizon = (u['uHorizon']!.value as Color).clone();
      const prevGlow = (u['uGlow']!.value as Color).clone();
      const prevAccent = (u['uAccent']!.value as Color).clone();
      const prevSunDir = (u['uSunDir']!.value as Vector3).clone();
      const prevCloudSpeed = u['uCloudSpeed']!.value as number;
      const prevCloudStrength = u['uCloudStrength']!.value as number;
      const prevStarStrength = u['uStarStrength']!.value as number;
      const prevSwirlStrength = u['uSwirlStrength']!.value as number;
      const prevAuroraStrength = u['uAuroraStrength']!.value as number;
      const prevNebulaStrength = u['uNebulaStrength']!.value as number;

      this.sky.setPreset(vis.preset);

      (u['uTop']!.value as Color).copy(prevTop);
      (u['uMid']!.value as Color).copy(prevMid);
      (u['uHorizon']!.value as Color).copy(prevHorizon);
      (u['uGlow']!.value as Color).copy(prevGlow);
      (u['uAccent']!.value as Color).copy(prevAccent);
      (u['uSunDir']!.value as Vector3).copy(prevSunDir);
      u['uCloudSpeed']!.value = prevCloudSpeed;
      u['uCloudStrength']!.value = prevCloudStrength;
      u['uStarStrength']!.value = prevStarStrength;
      u['uSwirlStrength']!.value = prevSwirlStrength;
      u['uAuroraStrength']!.value = prevAuroraStrength;
      u['uNebulaStrength']!.value = prevNebulaStrength;

      this.applyPanoramaFraming(vis, false);
    }

    this.targetPreset = vis.preset;
    this.activeBiome = biome;
    this.targetBg.setHex(SPIRA_SKY_THEMES[this.targetPreset].mid);
    this.targetAccentA.setHex(vis.primary);
    this.targetAccentB.setHex(vis.secondary);
    this.activeChapterIdx = vis.index;
    this.targetGridAngle = -(vis.index / 6) * Math.PI * 2;
    this.ripple = 1.0;
    audio.setSpiraAmbience?.(biome);
    warmSpiraStageForChapter(chapterId);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (!reducedMotion) {
      this.clock += step;
      this.smoothPointer.lerp(this.pointer, 1 - Math.exp(-step * 4.0));
      if (this.ripple > 0.004) this.ripple = Math.max(0, this.ripple - step * 1.15);
      if (this.vortexEnergy > 0.004) this.vortexEnergy = Math.max(0, this.vortexEnergy - step * 0.55);
    }

    const blend = reducedMotion ? 1 : 1 - Math.exp(-step * 4.5);
    this.sky.lerpToward(this.targetPreset, blend);
    const panoBlend = reducedMotion ? 1 : 1 - Math.exp(-step * 5.2);
    this.panoExposure += (this.targetPanoExposure - this.panoExposure) * panoBlend;
    this.sky.panorama?.setExposure(this.panoExposure);
    this.sky.update(this.clock);
    this.bgColor.lerp(this.targetBg, blend);
    this.accentA.lerp(this.targetAccentA, blend);
    this.accentB.lerp(this.targetAccentB, blend);
    if (this.scene.fog instanceof Fog) this.scene.fog.color.copy(this.bgColor);

    // Animate 3D Sphere Grid rotation, AP pulse filaments, astrolabe rings & active chapter Memory Sphere
    this.gridAngle += (this.targetGridAngle - this.gridAngle) * (reducedMotion ? 1 : 1 - Math.exp(-step * 3.2));
    this.gridRoot.rotation.z = this.gridAngle + (reducedMotion ? 0 : this.clock * 0.025);
    this.gridRoot.rotation.x = -0.34 - this.smoothPointer.y * 0.12;
    this.gridRoot.rotation.y = 0.14 + this.smoothPointer.x * 0.18;

    for (const ar of this.astrolabeRings) {
      if (!reducedMotion) {
        ar.mesh.rotation.z += step * ar.speedZ;
        ar.mesh.rotation.y += step * ar.speedY;
      }
      ar.mat.uniforms['uTime']!.value = this.clock;
      (ar.mat.uniforms['uColorA']!.value as Color).copy(this.accentA);
      (ar.mat.uniforms['uColorB']!.value as Color).copy(this.accentB);
      ar.mat.uniforms['uPulse']!.value = this.ripple;
    }

    this.filamentMat.uniforms['uTime']!.value = this.clock;
    (this.filamentMat.uniforms['uColorA']!.value as Color).copy(this.accentA);
    (this.filamentMat.uniforms['uColorB']!.value as Color).copy(this.accentB);
    this.filamentMat.uniforms['uRipple']!.value = this.ripple;

    this.nodeMat.uniforms['uTime']!.value = this.clock;
    (this.nodeMat.uniforms['uColorA']!.value as Color).copy(this.accentA);
    (this.nodeMat.uniforms['uColorB']!.value as Color).copy(this.accentB);
    this.nodeMat.uniforms['uRipple']!.value = this.ripple;

    for (let i = 0; i < this.memoryOrbs.length; i++) {
      const orb = this.memoryOrbs[i]!;
      const isActive = i === this.activeChapterIdx;
      const targetScale = isActive ? 1.55 + Math.sin(this.clock * 3.1) * 0.08 : 0.78;
      const curScale = orb.group.scale.x + (targetScale - orb.group.scale.x) * (reducedMotion ? 1 : 1 - Math.exp(-step * 5.0));
      orb.group.scale.setScalar(curScale);
      const targetZ = isActive ? 2.4 : 0.7;
      orb.group.position.z += (targetZ - orb.group.position.z) * (reducedMotion ? 1 : 1 - Math.exp(-step * 4.5));
      if (!reducedMotion) {
        orb.group.rotation.y = this.clock * (isActive ? 1.2 : 0.45);
        orb.group.rotation.x = this.clock * 0.35;
      }
      orb.coreMat.opacity = isActive ? 0.94 : 0.44;
      orb.haloMat.opacity = isActive ? 0.78 : 0.24;
    }

    this.pyreflies.setVortex(this.smoothPointer.x * 7.5, 1.4 - this.smoothPointer.y * 3.2, -13.5, this.vortexEnergy * 0.95);
    this.pyreflies.update(this.clock);

    if (!reducedMotion) {
      this.camera.position.x = Math.sin(this.clock * 0.16) * 0.65 + this.smoothPointer.x * 0.75;
      this.camera.position.y = 1.4 + Math.cos(this.clock * 0.12) * 0.22 - this.smoothPointer.y * 0.35;
      this.camera.lookAt(0.4, 1.3, -24);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this.onPointerMove);
    }
    this.pyreflies.dispose();
    this.sky.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.scene.clear();
  }
}
