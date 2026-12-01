/**
 * Live 3D Victory Celebration Stage (`src/engine/spira3d/Victory3dBackdrop.ts`).
 *
 * Replaces the static Results background on Victory for all 6 Flagship 3D chapters:
 *  - Streams the chapter's victorious FFX HD party trio (`models-exp/spira-hd/*.glb` +
 *    hand-attached signature weapons) into authentic `victory` -> `victory_loop` poses
 *    standing on a luminous Spira Sanctuary Dais right behind the translucent crystal ledger.
 *  - For FFX-2 (`ffx2-bahamut`) or any unsupported/unavailable hero IDs, illuminates a
 *    glowing 3D Fayth Crystal Sphere Monument with counter-rotating astrolabe rings and
 *    rising golden Sending motes.
 *  - Bathed in golden-sapphire 3-point studio rim lighting, real PCFSoftShadowMap shadows,
 *    biome-matched SpiraStudioEnv IBL, animated GLSL sky dome, volumetric shafts & pyreflies.
 */

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { App } from '../../app/App.ts';
import { readSetting } from '../../app/SaveData.ts';
import { FLAGSHIP_3D_SET } from '../../app/screens/frontend/chapterGrid.ts';
import type { Chapter } from '../../data/encounters.ts';
import { classic2dForced } from '../../scenes/spira-flagship-scenes.ts';
import { skyPresetForChapter } from './Atlas3dBackdrop.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraStudioEnv, updateBrotherhoodWater, type SpiraLookBiome } from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import {
  loadSpiraHdActor,
  SPIRA_HD_HEROES,
  type SpiraHdActorModel,
  type SpiraHdHeroId,
} from './SpiraHdPartySkin.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import {
  createSpiraSkyDome,
  createVolumetricShafts,
  SPIRA_SKY_THEMES,
  type SpiraSkyDomeHandle,
  type VolumetricShaftsHandle,
} from './SpiraSkyDomes.ts';

const HERO_ID_SET: ReadonlySet<string> = new Set(SPIRA_HD_HEROES);
const DEFAULT_FFX_TRIO: readonly SpiraHdHeroId[] = ['tidus', 'yuna', 'auron'];

const DAIS_X = 0.60;
const DAIS_Z = -0.08;

const TRIO_SLOTS: readonly { x: number; z: number; yaw: number; shadowRadius: number }[] = [
  { x: 0.48, z: 0.48, yaw: -0.14, shadowRadius: 0.62 },
  { x: -0.22, z: -0.35, yaw: 0.14, shadowRadius: 0.58 },
  { x: 1.58, z: -0.44, yaw: -0.06, shadowRadius: 0.60 },
];

const DAIS_SEAL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DAIS_SEAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uGold;
  uniform vec3 uCyan;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    float outer = exp(-pow((r - 0.91) * 34.0, 2.0));
    float mid = exp(-pow((r - 0.66) * 36.0, 2.0));
    float inner = exp(-pow((r - 0.36) * 32.0, 2.0));
    float ticksOuter = smoothstep(0.45, 0.85, sin(ang * 24.0 + uTime * 0.45)) * exp(-pow((r - 0.82) * 18.0, 2.0));
    float ticksMid = smoothstep(0.5, 0.88, sin(ang * 16.0 - uTime * 0.65)) * exp(-pow((r - 0.52) * 18.0, 2.0));
    float spokes = pow(abs(cos(ang * 4.0 + uTime * 0.14)), 28.0) * smoothstep(0.34, 0.40, r) * (1.0 - smoothstep(0.86, 0.93, r));
    float centerGlow = exp(-r * r * 5.2) * 0.28;

    float pulse = 0.82 + 0.18 * sin(uTime * 1.9 - r * 3.5);
    float mask = clamp((outer * 0.95 + mid * 0.82 + inner * 0.65 + ticksOuter * 0.52 + ticksMid * 0.45 + spokes * 0.38 + centerGlow) * pulse, 0.0, 1.0);
    if (mask < 0.01) discard;

    vec3 col = mix(uCyan, uGold, smoothstep(0.32, 0.90, r) * 0.72 + ticksOuter * 0.35);
    col = mix(col, vec3(1.0, 0.98, 0.92), clamp(outer * 0.45 + spokes * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.35, mask * 0.58);
  }
`;

export interface Victory3dBackdropOptions {
  readonly chapterId: string;
  readonly game: string;
  readonly memberIds: readonly string[];
  readonly silent?: boolean;
  readonly lowEffects?: boolean;
}

export interface Victory3dHandle {
  readonly backdrop: Victory3dBackdrop;
  dispose(): void;
}

/**
 * Map a chapter's game and party roster onto authentic FFX HD hero IDs (`models-exp/spira-hd/*.glb`).
 * Returns an empty list for FFX-2 or unsupported rosters so the glowing 3D Fayth Crystal Sphere renders.
 */
export function resolveVictoryHeroIds(
  game: string,
  memberIds: readonly string[],
): readonly SpiraHdHeroId[] {
  if (game !== 'ffx') return [];
  const picked: SpiraHdHeroId[] = [];
  for (const raw of memberIds) {
    const id = raw.toLowerCase();
    if (HERO_ID_SET.has(id) && !picked.includes(id as SpiraHdHeroId)) {
      picked.push(id as SpiraHdHeroId);
      if (picked.length >= 3) break;
    }
  }
  return picked.length > 0 ? picked : DEFAULT_FFX_TRIO;
}

function biomeForChapter(chapterId: string, isFfx2: boolean): SpiraLookBiome {
  if (isFfx2 || chapterId === 'ffx2-bahamut') return 'bevelle';
  if (chapterId === 'evrae-airship') return 'fahrenheit';
  if (chapterId === 'seymour-flux') return 'gagazet';
  if (chapterId === 'yunalesca') return 'zanarkand';
  if (chapterId === 'braskas-final-aeon') return 'dreams-end';
  return 'macalania';
}

export class Victory3dBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(34, 16 / 9, 0.15, 360);
  readonly heroIds: readonly SpiraHdHeroId[];

  private readonly sky: SpiraSkyDomeHandle;
  private readonly studioEnv: SpiraStudioEnv;
  private readonly pyreflies: SpiraPyreflies;
  private readonly shafts: VolumetricShaftsHandle;
  private readonly shadows: SpiraContactShadows;
  private readonly sealMat: ShaderMaterial;
  private readonly crystalMonument = new Group();
  private readonly crystalRings: Array<{ mesh: Mesh; rx: number; ry: number; rz: number }> = [];
  private readonly crystalShards: Array<{ mesh: Mesh; angle: number; radius: number; height: number; speed: number }> = [];
  private readonly crystalCore: Mesh;
  private readonly crystalShell: Mesh;
  private readonly heroModels: Array<{ id: SpiraHdHeroId; model: SpiraHdActorModel; slot: (typeof TRIO_SLOTS)[number] }> = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Array<{ dispose(): void }> = [];
  private readonly lights: Array<{ dispose(): void }> = [];
  private readonly heroLight: PointLight;
  private readonly silent: boolean;

  private clock = 0;
  private disposed = false;

  constructor(opts: Victory3dBackdropOptions) {
    const isFfx2 = opts.game === 'ffx2';
    this.silent = opts.silent === true;
    const lowEffects = opts.lowEffects === true;
    this.heroIds = resolveVictoryHeroIds(opts.game, opts.memberIds);

    const preset = skyPresetForChapter(opts.chapterId);
    const skyTheme = SPIRA_SKY_THEMES[preset];
    const bgCol = new Color(skyTheme.mid);
    this.scene.background = bgCol;
    this.scene.fog = new Fog(bgCol, 14, 95);

    // 1. Biome-matched Animated Sky Dome + HDR Studio Reflection IBL
    const biome = biomeForChapter(opts.chapterId, isFfx2);
    this.sky = createSpiraSkyDome(preset, 200);
    this.studioEnv = new SpiraStudioEnv(biome);
    const origSkyRender = this.sky.mesh.onBeforeRender;
    this.sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
      origSkyRender.call(this.sky.mesh, renderer, scene, camera, geometry, material, batch);
      if (!this.studioEnv.ready) this.studioEnv.build(renderer, scene, camera);
    };
    this.scene.add(this.sky.mesh);

    // 2. Calibrated Golden-Sapphire 3-Point Filmic Studio Lighting + Real Shadows
    const keyLight = new DirectionalLight(isFfx2 ? 0xf4e8ff : 0xfff1d6, this.silent ? 1.85 : 2.15);
    keyLight.position.set(-4.2, 8.4, 6.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.camera.left = -4.6;
    keyLight.shadow.camera.right = 4.6;
    keyLight.shadow.camera.top = 4.6;
    keyLight.shadow.camera.bottom = -4.6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    keyLight.target.position.set(DAIS_X, 0.9, DAIS_Z);

    const rimSapphire = new DirectionalLight(isFfx2 ? 0xdca8ff : 0x72dcff, this.silent ? 1.35 : 1.65);
    rimSapphire.position.set(6.2, 5.2, -5.8);
    rimSapphire.target.position.set(DAIS_X, 1.0, DAIS_Z);

    const rimGold = new DirectionalLight(isFfx2 ? 0xffa6d8 : 0xffcf74, this.silent ? 1.05 : 1.35);
    rimGold.position.set(-4.8, 4.4, -5.0);
    rimGold.target.position.set(DAIS_X, 1.0, DAIS_Z);

    const portraitFill = new DirectionalLight(0xd2e8ff, 0.9);
    portraitFill.position.set(1.8, 2.2, 6.2);

    const hemi = new HemisphereLight(isFfx2 ? 0x9b8ce0 : 0x9ad4ff, isFfx2 ? 0x1b112c : 0x182542, 0.92);

    this.heroLight = new PointLight(isFfx2 ? 0xe0b4ff : 0xffe296, this.silent ? 1.5 : 2.1, 12, 1.35);
    this.heroLight.position.set(DAIS_X, 2.45, DAIS_Z + 1.15);

    this.scene.add(
      keyLight,
      keyLight.target,
      rimSapphire,
      rimSapphire.target,
      rimGold,
      rimGold.target,
      portraitFill,
      hemi,
      this.heroLight,
    );
    this.lights.push(keyLight, rimSapphire, rimGold, portraitFill, hemi, this.heroLight);

    // 3. Spira Sanctuary Pedestal Dais + Animated Fayth Seal + Contact Shadows
    const daisGeo = new CylinderGeometry(2.55, 2.95, 0.24, 64);
    const daisMat = new MeshStandardMaterial({
      color: isFfx2 ? 0x151029 : 0x0b162d,
      roughness: 0.34,
      metalness: 0.42,
      envMapIntensity: 0.95,
    });
    const dais = new Mesh(daisGeo, daisMat);
    dais.position.set(DAIS_X, -0.12, DAIS_Z);
    dais.receiveShadow = true;
    this.scene.add(dais);
    this.geometries.push(daisGeo);
    this.materials.push(daisMat);

    const trimGeo = new TorusGeometry(2.55, 0.042, 14, 72);
    const trimMat = new MeshStandardMaterial({
      color: isFfx2 ? 0xdca8ff : 0xf0c96c,
      roughness: 0.24,
      metalness: 0.86,
      emissive: new Color(isFfx2 ? 0x703ea8 : 0x6b4f18),
      emissiveIntensity: 0.45,
    });
    const trim = new Mesh(trimGeo, trimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.set(DAIS_X, 0.0, DAIS_Z);
    this.scene.add(trim);
    this.geometries.push(trimGeo);
    this.materials.push(trimMat);

    const sealGeo = new PlaneGeometry(5.0, 5.0);
    this.sealMat = new ShaderMaterial({
      vertexShader: DAIS_SEAL_VERT,
      fragmentShader: DAIS_SEAL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uGold: { value: new Color(isFfx2 ? 0xffa8db : 0xf4cf72) },
        uCyan: { value: new Color(isFfx2 ? 0xa4b4ff : 0x7ae8ff) },
      },
    });
    const seal = new Mesh(sealGeo, this.sealMat);
    seal.rotation.x = -Math.PI / 2;
    seal.position.set(DAIS_X, 0.015, DAIS_Z);
    this.scene.add(seal);
    this.geometries.push(sealGeo);
    this.materials.push(this.sealMat);

    this.shadows = new SpiraContactShadows(0.018, 0.55);
    this.scene.add(this.shadows.group);

    // 4. Glowing 3D Fayth Crystal Sphere Monument (shown immediately & permanently for FFX-2/fallbacks)
    this.crystalMonument.name = 'victory-fayth-crystal-monument';
    this.crystalMonument.position.set(DAIS_X, 1.32, DAIS_Z);

    const coreGeo = new SphereGeometry(0.36, 28, 22);
    const coreMat = new MeshBasicMaterial({
      color: isFfx2 ? 0xf5d6ff : 0xfff0be,
      transparent: true,
      opacity: 0.90,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.crystalCore = new Mesh(coreGeo, coreMat);
    this.crystalMonument.add(this.crystalCore);

    const shellGeo = new IcosahedronGeometry(0.66, 2);
    const shellMat = new MeshBasicMaterial({
      color: isFfx2 ? 0xbd9eff : 0x7ee8ff,
      transparent: true,
      opacity: 0.36,
      wireframe: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.crystalShell = new Mesh(shellGeo, shellMat);
    this.crystalMonument.add(this.crystalShell);
    this.geometries.push(coreGeo, shellGeo);
    this.materials.push(coreMat, shellMat);

    const ringSpecs = [
      { r: 0.88, tube: 0.020, col: isFfx2 ? 0xffa8db : 0xf5cf72, rx: 0.36, ry: 0.55, rz: 0.18 },
      { r: 1.08, tube: 0.016, col: isFfx2 ? 0x9cc8ff : 0x7ee8ff, rx: -0.45, ry: -0.35, rz: 0.42 },
      { r: 1.28, tube: 0.014, col: 0xfff2cc, rx: 0.22, ry: -0.62, rz: -0.25 },
    ];
    for (const rs of ringSpecs) {
      const rGeo = new TorusGeometry(rs.r, rs.tube, 10, 64);
      const rMat = new MeshBasicMaterial({
        color: rs.col,
        transparent: true,
        opacity: 0.68,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const rMesh = new Mesh(rGeo, rMat);
      rMesh.rotation.set(rs.rx * 2.2, rs.ry, rs.rz);
      this.crystalMonument.add(rMesh);
      this.crystalRings.push({ mesh: rMesh, rx: rs.rx, ry: rs.ry, rz: rs.rz });
      this.geometries.push(rGeo);
      this.materials.push(rMat);
    }

    const shardGeo = new OctahedronGeometry(0.11, 0);
    const shardMatA = new MeshBasicMaterial({
      color: isFfx2 ? 0xffbce6 : 0xffe494,
      transparent: true,
      opacity: 0.86,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const shardMatB = new MeshBasicMaterial({
      color: isFfx2 ? 0xb4c8ff : 0x84ecff,
      transparent: true,
      opacity: 0.82,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.geometries.push(shardGeo);
    this.materials.push(shardMatA, shardMatB);

    for (let i = 0; i < 12; i++) {
      const m = new Mesh(shardGeo, i % 2 === 0 ? shardMatA : shardMatB);
      const s = 0.65 + (i % 3) * 0.28;
      m.scale.set(s * 0.65, s * 1.35, s * 0.65);
      this.crystalMonument.add(m);
      this.crystalShards.push({
        mesh: m,
        angle: (i / 12) * Math.PI * 2,
        radius: 0.95 + (i % 4) * 0.24,
        height: ((i % 5) - 2) * 0.24,
        speed: i % 2 === 0 ? 0.65 : -0.52,
      });
    }
    this.scene.add(this.crystalMonument);

    // 5. Volumetric Light Shafts + Rising Golden Sending Pyreflies
    this.shafts = createVolumetricShafts(isFfx2 ? 0xcfa8ff : 0xffe6a6, [
      { pos: [DAIS_X - 0.5, -0.3, DAIS_Z - 1.4], radius: 1.9, height: 8.5, tiltZ: -0.18, opacity: this.silent ? 0.065 : 0.11 },
      { pos: [DAIS_X + 0.9, -0.3, DAIS_Z - 1.8], radius: 2.3, height: 9.2, tiltZ: -0.24, opacity: this.silent ? 0.055 : 0.095 },
    ]);
    this.scene.add(this.shafts.group);

    this.pyreflies = new SpiraPyreflies({
      theme: isFfx2 ? 'bevelle' : 'title',
      count: lowEffects ? 90 : 210,
      radius: 8.5,
      height: 7.5,
      minY: -0.25,
      center: [DAIS_X, 0, DAIS_Z],
      sizeScale: 1.15,
    });
    this.pyreflies.setIntensity(this.silent ? 0.65 : 1.12, this.silent ? 0.85 : 1.18);
    this.pyreflies.setVortex(DAIS_X, 1.35, DAIS_Z, this.silent ? 0.32 : 0.62);
    this.scene.add(this.pyreflies.points);

    // Camera framed so the dais, all 3 Guardians & crystal monument sit 100% unclipped inside the open right window (57%..96%)
    this.camera.position.set(-1.54, 1.66, 7.45);
    this.camera.lookAt(-1.48, 1.06, -0.08);

    // 6. Stream the victorious FFX HD party trio concurrently
    if (this.heroIds.length > 0 && typeof fetch === 'function') {
      void this.streamPartyTrio(biome).catch(() => undefined);
    }
  }

  private async streamPartyTrio(biome: SpiraLookBiome): Promise<void> {
    const loader = new GLTFLoader();
    const base = spiraBaseUrl();
    const loaded = await Promise.all(
      this.heroIds.map(async (id, idx) => ({
        id,
        idx,
        model: await loadSpiraHdActor(id, base, biome, loader),
      })),
    );
    if (this.disposed) {
      for (const item of loaded) item.model?.dispose();
      return;
    }

    let placedCount = 0;
    for (const item of loaded) {
      if (!item.model) continue;
      const slot = TRIO_SLOTS[Math.min(item.idx, TRIO_SLOTS.length - 1)]!;
      item.model.root.position.set(slot.x, 0, slot.z);
      item.model.setYaw(slot.yaw);
      // Enter FFX authentic victory celebration -> victory_loop cycle
      item.model.notePose('victory', false, false, true, 1);
      item.model.update(item.idx * 0.14, false);
      this.scene.add(item.model.root);
      this.heroModels.push({ id: item.id, model: item.model, slot });
      placedCount++;
    }

    // Once the live FFX heroes step onto the dais, yield center stage by hiding the fallback crystal monument
    if (placedCount > 0) {
      this.crystalMonument.visible = false;
    }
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
    }

    updateBrotherhoodWater(this.clock);
    this.sky.update(this.clock);
    this.shafts.update(this.clock);
    this.pyreflies.update(this.clock);
    this.sealMat.uniforms['uTime']!.value = this.clock;

    // Gentle celebratory studio light shimmer
    const shimmer = 1 + Math.sin(this.clock * 2.1) * 0.08;
    this.heroLight.intensity = (this.silent ? 1.5 : 2.1) * shimmer;

    // Animate fallback Fayth Crystal Sphere Monument when visible
    if (this.crystalMonument.visible) {
      const hover = Math.sin(this.clock * 1.4) * 0.07;
      this.crystalMonument.position.y = 1.32 + hover;
      const pulse = 0.94 + Math.sin(this.clock * 2.4) * 0.07;
      this.crystalCore.scale.setScalar(pulse);
      if (!reducedMotion) {
        this.crystalShell.rotation.y = this.clock * 0.42;
        this.crystalShell.rotation.x = this.clock * 0.24;
        for (const r of this.crystalRings) {
          r.mesh.rotation.x += step * r.rx;
          r.mesh.rotation.y += step * r.ry;
          r.mesh.rotation.z += step * r.rz;
        }
        for (const s of this.crystalShards) {
          const a = s.angle + this.clock * s.speed;
          s.mesh.position.set(
            Math.cos(a) * s.radius,
            s.height + Math.sin(this.clock * 1.8 + s.angle) * 0.12,
            Math.sin(a) * s.radius,
          );
          s.mesh.rotation.y = -a;
          s.mesh.rotation.z += step * 1.6;
        }
      }
      this.shadows.beginFrame();
      this.shadows.sync('fayth-monument', DAIS_X, 0.9, DAIS_Z, 0.92, 0.72);
      this.shadows.endFrame();
    } else {
      this.shadows.beginFrame();
      for (const h of this.heroModels) {
        h.model.update(reducedMotion ? 0 : step, reducedMotion);
        this.shadows.sync(h.id, h.slot.x, 0, h.slot.z, h.slot.shadowRadius, 1.0);
      }
      this.shadows.endFrame();
    }

    // Smooth opening victory dolly settle into calm celebratory breathing inside the open right 57%..96% frame
    const introU = reducedMotion ? 1 : Math.min(1, this.clock / 1.45);
    const introEase = 1 - Math.pow(1 - introU, 3);
    const swayX = reducedMotion ? 0 : Math.sin(this.clock * 0.32) * 0.08;
    const swayY = reducedMotion ? 0 : Math.cos(this.clock * 0.24) * 0.035;

    this.camera.position.set(
      -1.48 + (1 - introEase) * -0.08 + swayX,
      1.46 + (1 - introEase) * 0.22 + swayY,
      6.85 + (1 - introEase) * 0.60,
    );
    this.camera.lookAt(-1.48 + swayX * 0.35, 1.04 + swayY * 0.2, -0.08);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const h of this.heroModels) h.model.dispose();
    this.heroModels.length = 0;
    this.shadows.dispose();
    this.pyreflies.dispose();
    this.shafts.dispose();
    this.studioEnv.dispose();
    this.sky.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const l of this.lights) l.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.lights.length = 0;
    this.scene.clear();
  }
}

/**
 * Mount the Live 3D Victory Celebration Stage for Flagship 3D chapters when a WebGL renderer
 * is available and Classic 2D mode is not forced. Returns `null` on defeat, non-flagship
 * chapters, or headless test doubles without a renderer.
 */
export function mountVictory3dBackdrop(
  app: App | undefined,
  chapterId: string,
  victory: boolean,
  silent: boolean,
  chapter: Chapter | undefined,
): Victory3dHandle | null {
  const hasRenderer = Boolean((app as { renderer?: unknown } | undefined)?.renderer);
  if (!victory || !hasRenderer || typeof document === 'undefined' || !FLAGSHIP_3D_SET.has(chapterId) || classic2dForced()) {
    return null;
  }

  const build = chapter?.buildRef;
  const game = chapter?.game ?? build?.game ?? 'ffx';
  const activeSlots = build && 'activeSlots' in build && Array.isArray(build.activeSlots) ? build.activeSlots : null;
  const memberIds = activeSlots && activeSlots.length > 0
    ? activeSlots.slice(0, 3)
    : (build?.members.slice(0, 3).map((m) => m.id) ?? []);

  try {
    const backdrop = new Victory3dBackdrop({
      chapterId,
      game,
      memberIds,
      silent,
      lowEffects: readSetting('lowEffects') === true,
    });
    const onResize = (): void => {
      backdrop.resize(window.innerWidth || 1280, window.innerHeight || 720);
    };
    onResize();

    app!.renderer.applyPalette({
      name: 'spira-victory-3d',
      filmic: true,
      exposure: silent ? 0.98 : 1.04,
      saturation: silent ? 0.96 : 1.06,
      bloomThreshold: 1.12,
      bloomStrength: silent ? 0.18 : 0.22,
      bloomRadius: 0.58,
      vignette: 0.22,
      vignetteRadius: 0.86,
      grain: 0.005,
      tiltMaxBlur: 0,
      anamorphic: silent ? 0.14 : 0.24,
      anamorphicTint: game === 'ffx2' ? [0.94, 0.78, 1.0] : [1.0, 0.92, 0.76],
    });
    window.addEventListener('resize', onResize, { passive: true });
    return {
      backdrop,
      dispose(): void {
        window.removeEventListener('resize', onResize);
        backdrop.dispose();
      },
    };
  } catch {
    return null;
  }
}
