/**
 * Live 3D In-Engine Cutscene Stage (`src/engine/spira3d/Spira3dCutsceneStage.ts`).
 *
 * Replaces static 2D backdrop PNGs + 2D Animagine sprite cutouts on all 6 Flagship 3D
 * chapters with the chapter's REAL Bespoke Modular 3D Arena + live 3D party heroes and
 * boss models, driven by smooth speaker-focused 3D camera cuts, ambient Spira Pyreflies,
 * and Spiran Fayth glyph pulses — handing off via FFX's glass-shatter straight into battle!
 */

import {
  AdditiveBlending,
  AnimationMixer,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  FrontSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Scene,
  ShadowMaterial,
  SpotLight,
  TorusGeometry,
  Vector3,
} from 'three';
import { WENDIGO_CHAPTER_ID } from '../../data/ffx/wendigo-ids.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { buildLakeStage, type LakeStage } from '../lake3d/stage.ts';
import { loadProps, type Props } from '../lake3d/props.ts';
import { buildModularSpiraArena, type ModularArenaBuild, type ModularArenaId } from './arenas/index.ts';
import { patchSpiraPbr, SpiraStudioEnv, updateBrotherhoodWater, type SpiraLookBiome } from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraFaythGlyphs } from './SpiraFaythGlyphs.ts';
import { loadSpiraHdActor, SPIRA_HD_HEIGHT, type SpiraHdActorId, type SpiraHdActorModel } from './SpiraHdPartySkin.ts';
import { SpiraLivingWorld, type LivingWorldTheme } from './SpiraLivingWorld.ts';
import { candidateAssetPaths, loadSpiraPbrIndex, modularStageForced } from './SpiraPbrManifest.ts';
import { createSpiraPbrMaterial } from './SpiraPbrTextures.ts';
import { SpiraPyreflies, type PyreflyTheme } from './SpiraPyreflies.ts';
import { SpiraReflectiveFloor } from './SpiraReflectiveFloor.ts';
import { createSpiraSkyDome, createVolumetricShafts, type SpiraSkyDomeHandle, type SpiraSkyPreset, type VolumetricShaftsHandle } from './SpiraSkyDomes.ts';
import { updateSpiraStageTime, type SpiraStageBiome } from './SpiraStageLook.ts';
import {
  computePosedBox,
  createSpiraPbrArenaPlatform,
  enableStageShadowFlags,
  prepareFfxHdStage,
  SPIRA_CHIAROSCURO_FOG,
  type FfxStagePrepOptions,
  type SpiraPbrArenaPlatformHandle,
} from './Spira3dStage.ts';

interface CutsceneStageGlbSpec extends FfxStagePrepOptions {
  readonly file: string;
}

export type CutscenePartyActorId = SpiraHdActorId | 'paine';

export interface CutsceneChapterConfig {
  readonly arena: ModularArenaId | 'lake-macalania' | 'bevelle-3d';
  readonly stageGlb?: CutsceneStageGlbSpec;
  readonly sky: SpiraSkyPreset;
  readonly theme: PyreflyTheme;
  readonly fogColor: number;
  readonly party: readonly CutscenePartyActorId[];
  readonly bossId: string;
  readonly bossHeight: number;
  readonly bossYaw?: number;
  readonly bossLiftY?: number;
  readonly keyColor: number;
  readonly rimColor: number;
}

const LAKE_CUTSCENE_CONFIG: CutsceneChapterConfig = {
  arena: 'lake-macalania',
  sky: 'macalania-aurora',
  theme: 'macalania',
  fogColor: 0x0c1f33,
  // Matches `wendigoBuild.activeSlots` (`['tidus', 'yuna', 'rikku']`) 1:1
  party: ['tidus', 'yuna', 'rikku'],
  bossId: 'wendigo',
  bossHeight: 2.75,
  bossYaw: -0.92,
  keyColor: 0xd4ecff,
  rimColor: 0x8ef2de,
};

const BEVELLE_CUTSCENE_CONFIG: CutsceneChapterConfig = {
  arena: 'bevelle-3d',
  sky: 'bevelle-vault',
  theme: 'bevelle',
  fogColor: 0x120d2b,
  // Matches `bevelleBuild.members` (`['yuna', 'rikku', 'paine']`) 1:1
  party: ['yuna', 'rikku', 'paine'],
  bossId: 'bahamut',
  bossHeight: 4.2,
  bossYaw: -0.95,
  keyColor: 0xf4e4ff,
  rimColor: 0x8be8ff,
};

export const CUTSCENE_CONFIGS: Readonly<Record<string, CutsceneChapterConfig>> = {
  [WENDIGO_CHAPTER_ID]: LAKE_CUTSCENE_CONFIG,
  'wendigo-lake': LAKE_CUTSCENE_CONFIG,
  'seymour-flux': {
    arena: 'gagazet',
    stageGlb: { file: 'models-exp/spira-stages/stage-gagazet.glb', scale: 0.78, offset: [0, 0, -1.5], yaw: -Math.PI * 0.5, flipX: true, autoGroundFloor: true, emissiveLift: 0.04 },
    sky: 'gagazet-squall',
    theme: 'gagazet',
    fogColor: 0x0f2138,
    party: ['tidus', 'yuna', 'kimahri'],
    bossId: 'seymour-flux',
    bossHeight: 4.1,
    bossYaw: -0.78,
    keyColor: 0xeaf4ff,
    rimColor: 0xffd796,
  },
  'evrae-airship': {
    arena: 'fahrenheit',
    stageGlb: { file: 'models-exp/spira-stages/stage-fahrenheit.glb', scale: 0.62, offset: [-1.8, -3.02, -3.8], yaw: Math.PI * 0.65, flipX: true, isFahrenheitDeck: false, autoGroundFloor: false, hiddenMeshes: [/^FBXASC0490_/, /^FBXASC055_0Shape/], emissiveLift: 0.04 },
    sky: 'fahrenheit-daylight',
    theme: 'fahrenheit',
    fogColor: 0x4882bc,
    party: ['tidus', 'wakka', 'rikku'],
    bossId: 'evrae',
    bossHeight: 4.5,
    bossYaw: -Math.PI / 2 + 0.52,
    bossLiftY: 0.55,
    keyColor: 0xfff4df,
    rimColor: 0x8be2ff,
  },
  yunalesca: {
    arena: 'zanarkand-dome',
    stageGlb: { file: 'models-exp/spira-stages/stage-dome.glb', scale: 0.56, offset: [0, 0, -2.0], yaw: Math.PI * 1.18, flipX: true, autoGroundFloor: true, emissiveLift: 0.05 },
    sky: 'zanarkand-twilight',
    theme: 'zanarkand',
    fogColor: 0x160e2b,
    party: ['tidus', 'yuna', 'auron'],
    bossId: 'yunalesca',
    bossHeight: 4.5,
    bossYaw: -0.45,
    bossLiftY: 0.15,
    keyColor: 0xfff0d6,
    rimColor: 0xd0a8ff,
  },
  'braskas-final-aeon': {
    arena: 'dreams-end',
    stageGlb: { file: 'models-exp/spira-stages/stage-dreams-end.glb', scale: 0.54, offset: [0, 0, -1.0], flipX: true, autoGroundFloor: true, hiddenMeshes: [/^FBXASC050_Shape1/, /^FBXASC051_Shape0/, /^FBXASC056_0Shape/, /^FBXASC048_Shape0/, /^FBXASC056_Shape1/, /^FBXASC056_Shape2/], emissiveLift: 0.05 },
    sky: 'dreams-end-sin',
    theme: 'dreams-end',
    fogColor: 0x22090d,
    party: ['tidus', 'yuna', 'auron'],
    bossId: 'braskas-final-aeon',
    bossHeight: 4.5,
    bossYaw: -0.46,
    keyColor: 0xffd6a8,
    rimColor: 0x7bdfff,
  },
  'ffx2-bahamut': BEVELLE_CUTSCENE_CONFIG,
  'exp-yrp-3d': BEVELLE_CUTSCENE_CONFIG,
};

export function has3dCutsceneStage(chapterId: string | undefined): boolean {
  return chapterId !== undefined && chapterId in CUTSCENE_CONFIGS;
}

const PARTY_SPOTS: readonly [number, number, number][] = [
  [-2.25, 0, 1.45],
  [-1.25, 0, 0.15],
  [-3.25, 0, -0.4],
];
const BOSS_SPOT: readonly [number, number, number] = [2.45, 0, -2.25];

const MATERIAL_TEX_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'specularMap',
  'lightMap',
  'displacementMap',
] as const;

/** Dispose every geometry, material, and material texture inside a parsed GLB hierarchy so zero GPU memory leaks on cutscene exit. */
function disposeObjectTree(root: Object3D | null): void {
  if (!root) return;
  const disposedGeos = new Set<BufferGeometry>();
  const disposedMats = new Set<unknown>();
  const disposedTexs = new Set<unknown>();
  root.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      const rec = mat as unknown as Record<string, { dispose?: () => void } | null | undefined>;
      for (const k of MATERIAL_TEX_KEYS) {
        const tex = rec[k];
        if (tex && !disposedTexs.has(tex) && typeof tex.dispose === 'function') {
          disposedTexs.add(tex);
          tex.dispose();
        }
      }
      if (typeof mat.dispose === 'function') mat.dispose();
    }
  });
  root.removeFromParent();
}

/** Keep every cutscene camera strictly inside the open spectator front hemisphere (clear of arena walls/pillars & never behind a speaker). */
function clampSafeFrontHemisphere(pos: Vector3): Vector3 {
  pos.x = Math.max(-5.2, Math.min(5.2, pos.x));
  pos.y = Math.max(1.25, Math.min(4.6, pos.y));
  pos.z = Math.max(2.35, Math.min(10.6, pos.z));
  return pos;
}

interface ActorFocus {
  readonly pos: Vector3;
  readonly height: number;
  readonly side: 'party' | 'boss';
  readonly slotIndex?: number;
}

export class Spira3dCutsceneStage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(35, 16 / 9, 0.2, 420);
  /** Resolves once the 3D stage GLB, party heroes, and boss have streamed & mounted (prevents floating-sky flashes on CDN). */
  readonly ready: Promise<void>;

  private readonly cfg: CutsceneChapterConfig;
  private readonly sky: SpiraSkyDomeHandle | null = null;
  private modular: ModularArenaBuild | null = null;
  private stageRoot: Object3D | null = null;
  private readonly pbrPlatform: SpiraPbrArenaPlatformHandle | null = null;
  private readonly heroRimSpot: SpotLight | null = null;
  private readonly baseHeroRimSpotIntensity: number = 11.5;
  private readonly lakeStage: LakeStage | null = null;
  private readonly bevelleFloor: SpiraReflectiveFloor | null = null;
  private readonly bevelleShafts: VolumetricShaftsHandle | null = null;
  private readonly bevelleVaultGeos: BufferGeometry[] = [];
  private readonly bevelleVaultMats: Array<{ dispose(): void }> = [];
  private readonly bevelleVaultGroup: Group | null = null;
  private readonly pyreflies: SpiraPyreflies;
  private readonly glyphs: SpiraFaythGlyphs;
  private readonly shadows: SpiraContactShadows;
  private readonly livingWorld: SpiraLivingWorld;
  private readonly studioEnv: SpiraStudioEnv | null = null;
  private readonly lookBiome: SpiraLookBiome;
  private readonly lights: Array<{ dispose(): void }> = [];
  private readonly mixers: AnimationMixer[] = [];
  private readonly extraPartyRoots: Object3D[] = [];
  private readonly focusMap = new Map<string, ActorFocus>();
  private lakeProps: Props | null = null;
  private readonly hdPartyModels: SpiraHdActorModel[] = [];
  private bossRoot: Object3D | null = null;

  private readonly camPos = new Vector3(-1.45, 2.65, 9.85);
  private readonly camLook = new Vector3(0.15, 1.55, -1.05);
  private readonly fromPos = new Vector3(-1.45, 2.65, 9.85);
  private readonly fromLook = new Vector3(0.15, 1.55, -1.05);
  private readonly targetPos = new Vector3(-1.45, 2.65, 9.85);
  private readonly targetLook = new Vector3(0.15, 1.55, -1.05);
  private cutElapsed = 1;
  private cutDuration = 0.85;
  private clock = 0;
  private disposed = false;

  constructor(chapterId: string, lowEffects = false) {
    this.cfg = CUTSCENE_CONFIGS[chapterId] ?? CUTSCENE_CONFIGS['seymour-flux']!;
    const stageBiome: SpiraStageBiome | undefined =
      this.cfg.arena === 'fahrenheit' ||
      this.cfg.arena === 'gagazet' ||
      this.cfg.arena === 'dreams-end'
        ? this.cfg.arena
        : this.cfg.arena === 'zanarkand-dome'
          ? 'zanarkand'
          : undefined;
    const fogCfg = stageBiome ? SPIRA_CHIAROSCURO_FOG[stageBiome] : null;
    const fogColor = fogCfg?.color ?? this.cfg.fogColor;
    const fogNear = fogCfg?.near ?? 34;
    const fogFar = fogCfg?.far ?? 136;
    this.scene.background = new Color(fogColor);
    this.scene.fog = new Fog(fogColor, fogNear, fogFar);

    const quality = lowEffects ? 'low' : 'high';
    if (this.cfg.arena === 'lake-macalania') {
      this.lakeStage = buildLakeStage({ quality });
      this.lakeStage.crystals.mesh.visible = false;
      enableStageShadowFlags(this.lakeStage.group);
      // Enforce PCFShadowMap (never PCFSoftShadowMap) on Lake Macalania cutscenes
      const lakeSkyMesh = this.lakeStage.sky.mesh;
      const origLakeSky = lakeSkyMesh.onBeforeRender;
      lakeSkyMesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
        origLakeSky.call(lakeSkyMesh, renderer, scene, camera, geometry, material, batch);
        if (!renderer.shadowMap.enabled || renderer.shadowMap.type !== PCFShadowMap) {
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = PCFShadowMap;
        }
      };
      // Transparent real-time PCFShadowMap receiver layered atop the crystal mirror ice (hidden during mirror pass)
      const iceShadowGeo = new CircleGeometry(16, 48);
      const iceShadowMat = new ShadowMaterial({
        color: 0x05142c,
        opacity: 0.34,
        transparent: true,
        depthWrite: false,
        side: FrontSide,
      });
      const iceShadowCatcher = new Mesh(iceShadowGeo, iceShadowMat);
      iceShadowCatcher.name = 'cutscene-macalania-shadow-catcher';
      iceShadowCatcher.rotation.x = -Math.PI / 2;
      iceShadowCatcher.position.set(0, 0.006, -1.0);
      iceShadowCatcher.receiveShadow = true;
      iceShadowCatcher.renderOrder = 2;
      this.bevelleVaultGeos.push(iceShadowGeo);
      this.bevelleVaultMats.push(iceShadowMat);
      const iceMesh = this.lakeStage.ice.mesh;
      const origIceBefore = iceMesh.onBeforeRender;
      iceMesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
        const prevVis = iceShadowCatcher.visible;
        iceShadowCatcher.visible = false;
        origIceBefore.call(iceMesh, renderer, scene, camera, geometry, material, batch);
        iceShadowCatcher.visible = prevVis;
      };
      this.scene.add(this.lakeStage.group, iceShadowCatcher);
    } else if (this.cfg.arena === 'bevelle-3d') {
      this.sky = createSpiraSkyDome('bevelle-vault', 220);
      this.bevelleFloor = new SpiraReflectiveFloor({ preset: 'bevelle-tile', radius: 18, quality });
      this.bevelleFloor.mesh.position.y = -0.02;
      this.bevelleFloor.mesh.receiveShadow = true;
      this.bevelleShafts = createVolumetricShafts(0xd8a8ff, [
        { pos: [2.4, 0, -3.5], radius: 3.6, height: 18, tiltZ: -0.2, opacity: 0.14 },
        { pos: [-2.8, 0, -4.5], radius: 3.2, height: 17, tiltZ: 0.18, opacity: 0.11 },
      ]);
      // Real 1K `pbr-bevelle-marble` Cathedral Floor Dais + Sculpted Vault Columns, Arches & Lanterns
      const vGroup = new Group();
      const daisPbr = createSpiraPbrMaterial('bevelle-marble', {
        repeatX: 7,
        repeatY: 7,
        normalScale: 1.32,
        roughness: 0.72,
        metalness: 0.22,
        envMapIntensity: 0.85,
        color: 0xdcd6f0,
      });
      const colPbr = createSpiraPbrMaterial('bevelle-marble', {
        repeatX: 2,
        repeatY: 4,
        normalScale: 1.25,
        roughness: 0.66,
        metalness: 0.24,
        envMapIntensity: 0.75,
        color: 0xb8aed8,
      });
      const glowMat = new MeshBasicMaterial({ color: 0x8be8ff, transparent: true, opacity: 0.68, blending: AdditiveBlending, depthWrite: false });
      const goldMat = new MeshStandardMaterial({ color: 0xc29e68, roughness: 0.36, metalness: 0.68, envMapIntensity: 0.92 });
      const curbMat = new MeshStandardMaterial({ color: 0x1e1834, roughness: 0.76, metalness: 0.28, envMapIntensity: 0.72 });
      this.bevelleVaultMats.push(daisPbr, colPbr, glowMat, goldMat, curbMat);

      const daisGeo = new CircleGeometry(13.6, 72);
      const curbGeo = new TorusGeometry(13.6, 0.22, 8, 72);
      const inlayGeo = new TorusGeometry(13.42, 0.042, 6, 72);
      const colGeo = new CylinderGeometry(0.62, 0.78, 12.5, 12);
      const ringGeo = new TorusGeometry(0.84, 0.08, 8, 20);
      const archGeo = new TorusGeometry(13.5, 0.48, 8, 36, Math.PI * 0.55);
      this.bevelleVaultGeos.push(daisGeo, curbGeo, inlayGeo, colGeo, ringGeo, archGeo);

      const daisMesh = new Mesh(daisGeo, daisPbr.material);
      daisMesh.name = 'cutscene-bevelle-pbr-marble-dais';
      daisMesh.rotation.x = -Math.PI / 2;
      daisMesh.position.set(0, 0.004, -1.0);
      daisMesh.receiveShadow = true;
      daisMesh.castShadow = false;
      const curbMesh = new Mesh(curbGeo, curbMat);
      curbMesh.rotation.x = Math.PI / 2;
      curbMesh.scale.set(1, 1, 0.42);
      curbMesh.position.set(0, -0.02, -1.0);
      curbMesh.receiveShadow = true;
      const inlayMesh = new Mesh(inlayGeo, goldMat);
      inlayMesh.rotation.x = Math.PI / 2;
      inlayMesh.scale.set(1, 1, 0.48);
      inlayMesh.position.set(0, 0.012, -1.0);
      inlayMesh.receiveShadow = true;
      vGroup.add(daisMesh, curbMesh, inlayMesh);

      for (const deg of [-152, -124, -96, -68, -40, -14]) {
        const rad = (deg * Math.PI) / 180;
        const cx = Math.cos(rad) * 14.2;
        const cz = Math.sin(rad) * 14.2;
        const pillar = new Mesh(colGeo, colPbr.material);
        pillar.position.set(cx, 6.2, cz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        const trim = new Mesh(ringGeo, goldMat);
        trim.rotation.x = Math.PI / 2;
        trim.position.set(cx, 2.2, cz);
        trim.castShadow = true;
        trim.receiveShadow = true;
        const lamp = new Mesh(ringGeo, glowMat);
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(cx, 4.8, cz);
        vGroup.add(pillar, trim, lamp);
      }
      for (const ry of [-0.55, 0.15, 0.85]) {
        const arch = new Mesh(archGeo, colPbr.material);
        arch.position.set(0, 10.2, -2);
        arch.rotation.y = ry;
        arch.rotation.z = 0.22;
        arch.castShadow = true;
        arch.receiveShadow = true;
        vGroup.add(arch);
      }
      const vaultGlow = new PointLight(0xb88cff, 4.2, 16);
      vaultGlow.position.set(0, 5.5, -5.5);
      vGroup.add(vaultGlow);
      this.lights.push(vaultGlow);
      this.bevelleVaultGroup = vGroup;
      this.scene.add(this.sky.mesh, this.bevelleFloor.mesh, this.bevelleShafts.group, vGroup);
    } else {
      this.sky = createSpiraSkyDome(this.cfg.sky, 220);
      if (this.cfg.sky === 'gagazet-squall') this.sky.mesh.rotation.y = 1.65;
      if (this.cfg.sky === 'fahrenheit-daylight') this.sky.mesh.rotation.y = 1.95;
      this.scene.add(this.sky.mesh);
      if (!this.cfg.stageGlb || modularStageForced()) {
        this.modular = buildModularSpiraArena(this.cfg.arena, { quality });
        enableStageShadowFlags(this.modular.group);
        this.scene.add(this.modular.group);
      }
    }

    this.lookBiome =
      this.cfg.arena === 'bevelle-3d'
        ? 'bevelle'
        : this.cfg.arena === 'lake-macalania'
          ? 'macalania'
          : this.cfg.arena === 'fahrenheit'
            ? 'fahrenheit'
            : this.cfg.arena === 'zanarkand-dome'
              ? 'zanarkand'
              : this.cfg.arena === 'dreams-end'
                ? 'dreams-end'
                : 'gagazet';
    if (this.sky) {
      this.studioEnv = new SpiraStudioEnv(this.lookBiome);
      const origSky = this.sky.mesh.onBeforeRender;
      const env = this.studioEnv;
      this.sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
        origSky.call(this.sky!.mesh, renderer, scene, camera, geometry, material, batch);
        if (!renderer.shadowMap.enabled || renderer.shadowMap.type !== PCFShadowMap) {
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = PCFShadowMap;
        }
        if (!env.ready) env.build(renderer, scene, camera);
      };
    }

    // Dramatic 2026 chiaroscuro 3-point cutscene lighting + 2048x2048 PCFShadowMap + Cinema Hero Rim Spotlight
    const key = new DirectionalLight(this.cfg.keyColor, 3.45);
    key.position.set(-10.5, 19.5, 13.5);
    key.target.position.set(0.3, 0, -0.8);
    key.castShadow = true;
    const shadowRes = lowEffects ? 1024 : 2048;
    key.shadow.mapSize.set(shadowRes, shadowRes);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 48;
    key.shadow.camera.left = -13;
    key.shadow.camera.right = 13;
    key.shadow.camera.top = 13;
    key.shadow.camera.bottom = -13;
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.00045;
    key.shadow.normalBias = 0.028;
    key.shadow.radius = 2.2;
    const rim = new DirectionalLight(this.cfg.rimColor, 2.55);
    rim.position.set(14, 12, -14);
    const fill = new DirectionalLight(0xb0d6ff, 0.48);
    fill.position.set(4, 8, 14);
    const hemi = new HemisphereLight(this.cfg.keyColor, 0x1b1e34, 0.50);
    this.baseHeroRimSpotIntensity = stageBiome === 'fahrenheit' ? 8.5 : 11.5;
    const heroRimSpot = new SpotLight(this.cfg.rimColor, this.baseHeroRimSpotIntensity, 28, Math.PI * 0.30, 0.78, 1.35);
    heroRimSpot.position.set(6.5, 7.6, -8.2);
    heroRimSpot.target.position.set(-0.2, 1.35, -0.4);
    heroRimSpot.castShadow = false;
    this.heroRimSpot = heroRimSpot;
    this.scene.add(key, key.target, rim, fill, hemi, heroRimSpot, heroRimSpot.target);
    this.lights.push(key, rim, fill, hemi, heroRimSpot);

    if (stageBiome) {
      this.pbrPlatform = createSpiraPbrArenaPlatform(stageBiome);
      if (this.pbrPlatform) {
        this.scene.add(this.pbrPlatform.group);
      }
    }

    this.pyreflies = new SpiraPyreflies({
      theme: this.cfg.theme,
      count: lowEffects ? 85 : 190,
      radius: 16,
      height: 10,
      center: [0, 0, -2],
    });
    this.glyphs = new SpiraFaythGlyphs();
    this.shadows = new SpiraContactShadows(0.014, 0.30);
    const livingTheme: LivingWorldTheme =
      this.cfg.arena === 'bevelle-3d'
        ? 'bevelle'
        : this.cfg.arena === 'lake-macalania'
          ? 'macalania'
          : this.cfg.arena === 'fahrenheit'
            ? 'fahrenheit'
            : this.cfg.arena === 'zanarkand-dome'
              ? 'zanarkand'
              : this.cfg.arena === 'dreams-end'
                ? 'dreams-end'
                : 'gagazet';
    this.livingWorld = new SpiraLivingWorld({ theme: livingTheme, lowEffects });
    this.scene.add(this.pyreflies.points, this.glyphs.group, this.shadows.group, this.livingWorld.group);

    // Pre-register actor spatial anchors so speaker cuts work immediately even while GLBs stream in
    this.shadows.beginFrame();
    this.cfg.party.forEach((id, i) => {
      const sp = PARTY_SPOTS[i] ?? PARTY_SPOTS[0]!;
      this.focusMap.set(id, { pos: new Vector3(...sp), height: id === 'paine' ? 1.78 : 1.72, side: 'party', slotIndex: i });
      this.shadows.sync(`party:${id}`, sp[0], sp[1], sp[2], 0.68, 1);
    });
    this.focusMap.set(this.cfg.bossId, { pos: new Vector3(...BOSS_SPOT), height: this.cfg.bossHeight, side: 'boss' });
    this.shadows.sync(`boss:${this.cfg.bossId}`, BOSS_SPOT[0], BOSS_SPOT[1] + (this.cfg.bossLiftY ?? 0), BOSS_SPOT[2], Math.min(2.0, this.cfg.bossHeight * 0.4), 1);
    this.shadows.endFrame();
    // Common dialogue aliases (e.g. 'seymour' -> 'seymour-flux', 'jecht' -> 'braskas-final-aeon')
    if (this.cfg.bossId === 'seymour-flux') this.focusMap.set('seymour', this.focusMap.get('seymour-flux')!);
    if (this.cfg.bossId === 'braskas-final-aeon') this.focusMap.set('jecht', this.focusMap.get('braskas-final-aeon')!);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.ready = this.loadCast().catch(() => {
      /* non-fatal fallback if offline */
    });
  }

  private async loadCast(): Promise<void> {
    const base = spiraBaseUrl();
    const [{ GLTFLoader }, pbrIndex] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      loadSpiraPbrIndex(base),
    ]);
    const loader = new GLTFLoader();

    // Load real compressed Square Enix FFX HD 3D stage in parallel with cast so both arrive before the screen wipe clears!
    const stagePromise: Promise<void> =
      this.cfg.stageGlb && !this.modular
        ? (async () => {
            const stageSpec = this.cfg.stageGlb!;
            const bytes = await fetchGlb(`${base}${stageSpec.file}`);
            if (!bytes || this.disposed) return;
            try {
              const gltf = await loader.parseAsync(bytes, '');
              if (this.disposed) {
                disposeObjectTree(gltf.scene);
                return;
              }
              const root = gltf.scene;
              const stageBiome: SpiraStageBiome | undefined =
                this.cfg.arena === 'fahrenheit' ||
                this.cfg.arena === 'gagazet' ||
                this.cfg.arena === 'dreams-end'
                  ? this.cfg.arena
                  : this.cfg.arena === 'zanarkand-dome'
                    ? 'zanarkand'
                    : undefined;
              prepareFfxHdStage(root, { ...stageSpec, ...(stageBiome ? { biome: stageBiome } : {}) });
              this.stageRoot = root;
              this.scene.add(root);
            } catch {
              if (!this.disposed && !this.modular && this.cfg.arena !== 'lake-macalania' && this.cfg.arena !== 'bevelle-3d') {
                this.modular = buildModularSpiraArena(this.cfg.arena, { quality: 'high' });
                enableStageShadowFlags(this.modular.group);
                this.scene.add(this.modular.group);
              }
            }
          })()
        : Promise.resolve();

    if (this.cfg.arena === 'bevelle-3d') {
      // Load ALL THREE real animated FFX-2 Gullwings (Yuna, Rikku, Paine) playing their live idle clips (ZERO T-pose!)
      const yrpCast: readonly { id: string; file: string; spot: readonly [number, number, number]; height: number }[] = [
        { id: 'yuna', file: 'models-exp/yrp/yuna-anims.glb', spot: PARTY_SPOTS[0]!, height: 1.72 },
        { id: 'rikku', file: 'models-exp/yrp/rikku-anims.glb', spot: PARTY_SPOTS[1]!, height: 1.66 },
        { id: 'paine', file: 'models-exp/yrp/paine-anims.glb', spot: PARTY_SPOTS[2]!, height: 1.78 },
      ];
      await Promise.all(
        yrpCast.map(async (member, slotIdx) => {
          const bytes = await fetchGlb(`${base}${member.file}`);
          if (!bytes || this.disposed) return;
          try {
            const gltf = await loader.parseAsync(bytes, '');
            if (this.disposed) {
              disposeObjectTree(gltf.scene);
              return;
            }
            const root = gltf.scene;
            root.traverse((o) => {
              const m = o as Mesh;
              if (!m.isMesh) return;
              m.frustumCulled = false;
              m.castShadow = true;
              m.receiveShadow = true;
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              for (const mat of mats) {
                const std = mat as MeshStandardMaterial;
                if (std?.isMeshStandardMaterial) {
                  std.roughness = 0.68;
                  std.metalness = 0.08;
                  patchSpiraPbr(std, { biome: this.lookBiome, role: 'hero', hasAuthoredPbr: Boolean(std.normalMap) });
                }
              }
            });
            if (gltf.animations.length > 0) {
              const mixer = new AnimationMixer(root);
              const idleClip = gltf.animations.find((a) => /idle|wait|stand/i.test(a.name)) ?? gltf.animations[0]!;
              mixer.clipAction(idleClip).play();
              mixer.update(0.12);
              this.mixers.push(mixer);
            }
            const box = computePosedBox(root);
            const fit = new Group();
            if (!box.isEmpty()) {
              const sz = box.getSize(new Vector3());
              const ctr = box.getCenter(new Vector3());
              root.position.set(-ctr.x, -box.min.y, -ctr.z);
              fit.scale.setScalar(member.height / Math.max(sz.y, 0.1));
            }
            fit.add(root);
            fit.position.set(member.spot[0], member.spot[1], member.spot[2]);
            fit.rotation.y = slotIdx === 2 ? Math.PI / 2 - 0.68 : Math.PI / 2 - 0.45;
            this.scene.add(fit);
            this.extraPartyRoots.push(fit);
          } catch {
            // Optional Gullwing animation load
          }
        }),
      );
    } else {
      if (this.cfg.arena === 'lake-macalania') {
        void loadProps({ base }).then((p) => {
          if (this.disposed) return p.dispose();
          p.group.traverse((o) => {
            const m = o as Mesh;
            if (!m.isMesh) return;
            m.castShadow = true;
            m.receiveShadow = true;
          });
          this.lakeProps = p;
          this.scene.add(p.group);
        });
      }

      // Load real Square Enix FFX HD heroes holding their signature weapons!
      const ffxParty = this.cfg.party.filter((id): id is SpiraHdActorId => id !== 'paine');
      const loadedHeroes = await Promise.all(
        ffxParty.map(async (id, i) => ({
          id,
          slotIdx: i,
          spot: PARTY_SPOTS[i] ?? PARTY_SPOTS[0]!,
          model: await loadSpiraHdActor(id, base, this.lookBiome, loader),
        })),
      );
      if (this.disposed) {
        for (const h of loadedHeroes) h.model?.dispose();
        return;
      }
      for (const h of loadedHeroes) {
        if (!h.model) continue;
        h.model.setYaw(h.slotIdx === 2 ? Math.PI / 2 - 0.68 : Math.PI / 2 - 0.52);
        h.model.fitTo(SPIRA_HD_HEIGHT[h.id]);
        h.model.root.position.set(h.spot[0], h.spot[1], h.spot[2]);
        this.scene.add(h.model.root);
        this.hdPartyModels.push(h.model);
      }
    }

    // Load boss via SpiraPbrManifest (skipping unindexed spira-pbr drop-ins for ZERO 404s!)
    const rawCandidates =
      this.cfg.bossId === 'wendigo'
        ? [
            { relPath: 'models-exp/spira-hd/wendigo.glb', emissiveLift: 0.04, dropin: false },
            { relPath: 'models-exp/lake/wendigo.glb', emissiveLift: 0.08, dropin: false },
          ]
        : this.cfg.bossId === 'bahamut'
          ? [
              { relPath: 'models-exp/spira-pbr/bahamut.glb', emissiveLift: 0.06, dropin: true },
              { relPath: 'models-exp/yrp-hd/bahamut.glb', emissiveLift: 0.22, dropin: false },
              { relPath: 'models-exp/spira/bahamut-ffx.glb', emissiveLift: 0.24, dropin: false },
            ]
          : candidateAssetPaths(this.cfg.bossId).map((c) => ({ relPath: c.relPath, emissiveLift: c.emissiveLift, dropin: c.source === 'pbr-dropin' }));
    const candidates = rawCandidates.filter((c) => {
      if (!c.dropin) return true;
      const fn = c.relPath.split('/').pop() ?? '';
      return pbrIndex.has(fn) || pbrIndex.has(c.relPath);
    });

    for (const c of candidates) {
      const bytes = await fetchGlb(`${base}${c.relPath}`);
      if (!bytes || this.disposed) continue;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (this.disposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        const root = gltf.scene;
        root.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              const hasAuthoredPbr = Boolean(std.normalMap || std.roughnessMap || std.metalnessMap || std.emissiveMap);
              if (hasAuthoredPbr && std.emissiveMap) {
                std.emissive.setRGB(1, 1, 1);
                std.emissiveIntensity = Math.max(std.emissiveIntensity || 1.0, 1.2);
              }
              patchSpiraPbr(std, { biome: this.lookBiome, role: 'boss', skinBoost: /sss|skin|face/i.test(std.name || ''), hasAuthoredPbr });
            }
          }
        });

        let mixer: AnimationMixer | null = null;
        if (gltf.animations.length > 0) {
          mixer = new AnimationMixer(root);
          const idleClip = gltf.animations.find((a) => a.name.toLowerCase().includes('idle')) ?? gltf.animations[0]!;
          mixer.clipAction(idleClip).play();
          mixer.update(0.08);
          this.mixers.push(mixer);
        }

        const box = computePosedBox(root);
        const fit = new Group();
        if (!box.isEmpty()) {
          const size = box.getSize(new Vector3());
          const center = box.getCenter(new Vector3());
          const span = Math.max(size.y, size.x * 0.45, size.z * 0.45, 0.1);
          const scale = this.cfg.bossHeight / span;
          root.position.set(-center.x, -box.min.y, -center.z);
          fit.scale.setScalar(scale);
        }
        fit.add(root);
        fit.position.set(BOSS_SPOT[0], BOSS_SPOT[1] + (this.cfg.bossLiftY ?? 0), BOSS_SPOT[2]);
        fit.rotation.y = this.cfg.bossYaw ?? -Math.PI / 2 + 0.3;
        this.bossRoot = fit;
        this.scene.add(fit);
        break;
      } catch {
        // Try next candidate cleanly
      }
    }
    await stagePromise;
  }

  /** Commit a smooth eased camera move inside the arena-safe front hemisphere. */
  private setCameraTarget(px: number, py: number, pz: number, lx: number, ly: number, lz: number, duration = 0.85): void {
    this.fromPos.copy(this.camPos);
    this.fromLook.copy(this.camLook);
    this.targetPos.set(px, py, pz);
    clampSafeFrontHemisphere(this.targetPos);
    this.targetLook.set(lx, ly, lz);
    this.cutDuration = Math.max(0.2, duration);
    this.cutElapsed = 0;
  }

  /** Smoothly frame the active speaking character in unobstructed 3/4 front view (or balanced two-shot for narration). */
  focusSpeaker(who: string): void {
    const clean = who.replace(/-x2$/, '').replace(/-(macalania|omnis|natus)$/, '');
    const f = this.focusMap.get(clean) ?? this.focusMap.get(who);
    if (!f) {
      // Wide balanced establishing two-shot centered in the open spectator front hemisphere
      this.setCameraTarget(-1.45, 2.65, 9.85, 0.15, 1.55, -1.05, 0.9);
      return;
    }

    if (f.side === 'party') {
      // Per-slot unobstructed 3/4 front portrait framing lifting each hero cleanly above the lower dialogue box
      if (f.slotIndex === 2) {
        // Back-left slot (Kimahri/Auron/Rikku/Paine): front-left 3/4 angle clears Slot 0 completely
        this.setCameraTarget(f.pos.x - 0.2, f.pos.y + 1.48, f.pos.z + 3.65, f.pos.x + 0.1, f.pos.y + 1.12, f.pos.z, 0.8);
      } else if (f.slotIndex === 1) {
        this.setCameraTarget(f.pos.x + 1.8, f.pos.y + 1.42, f.pos.z + 3.4, f.pos.x - 0.12, f.pos.y + 1.08, f.pos.z, 0.8);
      } else {
        this.setCameraTarget(f.pos.x + 1.65, f.pos.y + 1.42, f.pos.z + 3.45, f.pos.x - 0.1, f.pos.y + 1.08, f.pos.z, 0.8);
      }
    } else {
      // Imposing low-angle 3/4 front boss framing in the open center-left corridor (clear of all party heroes & arena pillars)
      const lookY = f.pos.y + Math.min(2.2, f.height * 0.46);
      this.setCameraTarget(f.pos.x - 3.35, f.pos.y + 1.85, f.pos.z + 5.75, f.pos.x, lookY, f.pos.z, 0.9);
    }
  }

  /** Handle DSL `camera(rig)` cues with arena-safe front-hemisphere cinematography & seamless pre-shatter standoff framing. */
  focusCameraCue(cueName: string): void {
    const low = cueName.toLowerCase();
    if (
      low.includes('boss') ||
      low.includes('enemy') ||
      low.includes('wendigo') ||
      low.includes('seymour') ||
      low.includes('yunalesca') ||
      low.includes('evrae') ||
      low.includes('jecht') ||
      low.includes('bahamut')
    ) {
      this.focusSpeaker(this.cfg.bossId);
    } else if (low.includes('action') || low.includes('standoff') || low.includes('battle')) {
      // Dramatic hero-vs-boss standoff framing right before 3D Glass-Shatter triggers into battle!
      this.setCameraTarget(-0.45, 2.25, 8.65, 0.25, 1.65, -1.05, 0.85);
    } else if (low.includes('victory')) {
      // Warm front-hemisphere hero triad victory framing
      this.setCameraTarget(-0.85, 1.95, 5.85, -2.25, 1.25, 0.35, 0.9);
    } else if (low.includes('party') || low.includes('tidus') || low.includes('yuna') || low.includes('rikku') || low.includes('paine')) {
      const matched = this.cfg.party.find((id) => low.includes(id));
      this.focusSpeaker(matched ?? this.cfg.party[0] ?? 'tidus');
    } else if (low.includes('low')) {
      this.setCameraTarget(-1.15, 1.45, 7.85, 0.55, 1.95, -1.35, 0.85);
    } else {
      // Balanced wide front-hemisphere establishing two-shot (`idle` / default)
      this.setCameraTarget(-1.45, 2.65, 9.85, 0.15, 1.55, -1.05, 0.95);
    }
  }

  /** Trigger a subtle in-world 3D glyph pulse on cutscene `fx()` steps. */
  triggerFx(key: string, at?: string): void {
    const f = (at ? this.focusMap.get(at) : undefined) ?? this.focusMap.get(this.cfg.bossId);
    if (!f) return;
    const p: readonly [number, number, number] = [f.pos.x, f.pos.y, f.pos.z];
    if (key.includes('summon') || key.includes('pillar') || key.includes('send')) {
      this.glyphs.spawnSummonPillar(p, 1.2);
    } else {
      this.glyphs.spawnCastGlyph(p, f.side === 'boss' ? 'dark' : 'white', 1.15, 1.15);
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
    this.clock += step;
    updateSpiraStageTime(this.clock);
    updateBrotherhoodWater(this.clock);

    this.sky?.update(this.clock);
    this.modular?.update(this.clock, step);
    this.lakeStage?.update(this.clock);
    this.bevelleFloor?.update(this.clock);
    this.bevelleShafts?.update(this.clock);
    this.livingWorld.update(this.clock, step);
    this.pyreflies.update(this.clock);
    this.glyphs.update(step);
    if (this.heroRimSpot) {
      this.heroRimSpot.intensity = this.baseHeroRimSpotIntensity * (1 + (reducedMotion ? 0 : 0.07 * Math.sin(this.clock * 1.15)));
    }

    for (const m of this.hdPartyModels) {
      m.update(step, reducedMotion);
    }
    if (!reducedMotion) {
      for (const m of this.mixers) m.update(step);
    }

    if (reducedMotion) {
      this.cutElapsed = this.cutDuration;
      this.camPos.copy(this.targetPos);
      this.camLook.copy(this.targetLook);
    } else if (this.cutElapsed < this.cutDuration) {
      this.cutElapsed = Math.min(this.cutDuration, this.cutElapsed + step);
      const t = this.cutElapsed / this.cutDuration;
      // C2-continuous quintic smootherstep for silky cinema camera glides between speaker lines
      const ease = t * t * t * (t * (t * 6 - 15) + 10);
      this.camPos.lerpVectors(this.fromPos, this.targetPos, ease);
      this.camLook.lerpVectors(this.fromLook, this.targetLook, ease);
    } else {
      this.camPos.copy(this.targetPos);
      this.camLook.copy(this.targetLook);
    }

    const driftX = reducedMotion ? 0 : Math.sin(this.clock * 0.42) * 0.1;
    const driftY = reducedMotion ? 0 : Math.cos(this.clock * 0.34) * 0.045;
    this.camera.position.set(this.camPos.x + driftX, this.camPos.y + driftY, this.camPos.z);
    clampSafeFrontHemisphere(this.camera.position);
    this.camera.lookAt(this.camLook);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.mixers) m.stopAllAction();
    this.mixers.length = 0;
    disposeObjectTree(this.bossRoot);
    this.bossRoot = null;
    for (const r of this.extraPartyRoots) disposeObjectTree(r);
    this.extraPartyRoots.length = 0;
    for (const m of this.hdPartyModels) m.dispose();
    this.hdPartyModels.length = 0;
    disposeObjectTree(this.stageRoot);
    this.stageRoot = null;
    this.pbrPlatform?.dispose();
    this.lakeProps?.dispose();
    this.lakeProps = null;
    this.modular?.dispose();
    this.lakeStage?.dispose();
    this.bevelleFloor?.dispose();
    this.bevelleShafts?.dispose();
    this.bevelleVaultGroup?.removeFromParent();
    for (const g of this.bevelleVaultGeos) g.dispose();
    this.bevelleVaultGeos.length = 0;
    for (const m of this.bevelleVaultMats) m.dispose();
    this.bevelleVaultMats.length = 0;
    this.studioEnv?.dispose();
    this.sky?.dispose();
    this.livingWorld.dispose();
    this.shadows.dispose();
    this.pyreflies.dispose();
    this.glyphs.dispose();
    for (const l of this.lights) l.dispose();
    this.lights.length = 0;
    this.scene.clear();
  }
}
