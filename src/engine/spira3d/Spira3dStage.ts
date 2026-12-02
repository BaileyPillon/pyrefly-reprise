/**
 * Unified 3D Spira Battle Arena & Actor Skinner (`src/engine/spira3d/Spira3dStage.ts`).
 *
 * Powers the 4 newly upgraded FFX Flagship 3D battles (Seymour Flux on Mt. Gagazet,
 * Evrae aboard the Fahrenheit, Lady Yunalesca in Zanarkand Dome, and Braska's Final
 * Aeon at Dream's End) using:
 *  - Real FFX HD battle arenas (`models-exp/spira/stage-*.glb` & `evrae/stage.glb`)
 *  - Real FFX HD animated bosses & summons (`models-exp/spira/*.glb`, `evrae/evrae-anims.glb`)
 *  - Accurate posed-skin bounding boxes (`computePosedBox` via `SkinnedMesh.applyBoneTransform`)
 *    so every boss stands at exact target height with feet flush on `y = 0`
 *  - All 7 PBR 3D FFX party heroes + 4 3D Aeons (`models-exp/lake/*.glb`) + 3D Bahamut & Anima
 *  - Custom procedural Spira atmospheric sky domes, calibrated 3-point hero lighting,
 *    ambient Spira Pyreflies, world-space 3D VFX, and Expedition 33 dynamic cameras.
 */

import {
  AdditiveBlending,
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  Box3,
  CircleGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LinearFilter,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  RGBAFormat,
  Raycaster,
  SkinnedMesh,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  UnsignedByteType,
  Vector3,
} from 'three';
import { audio } from '../../audio/index.ts';
import { hasSfx } from '../../audio/sfx/index.ts';
import { Backdrop } from '../Backdrop.ts';
import type { BattleCamera, CameraRig } from '../BattleCamera.ts';
import { LightRig } from '../Lighting.ts';
import { PaintedActor } from '../PaintedActor.ts';
import type { ScenePalette } from '../Renderer.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import type { LakeId } from '../../data/ffx/lake-models.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { hidePaintedFigure, internalsOf } from '../lake3d/skin.ts';
import { tapDirector, type BeatListener } from '../lake3d/beats.ts';
import { shapeStage } from '../ffx3d/models.ts';
import type { SceneBuild, SceneBuildOptions } from '../../scenes/types.ts';
import type { Spot } from '../../scenes/index.ts';
import { buildModularSpiraArena, type ModularArenaBuild, type ModularArenaId } from './arenas/index.ts';
import { patchSpiraPbr, SpiraStudioEnv, updateBrotherhoodWater, type SpiraLookBiome } from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraFaythGlyphs } from './SpiraFaythGlyphs.ts';
import { SpiraHdPartySkin, type SpiraHdActorId } from './SpiraHdPartySkin.ts';
import { SpiraLivingWorld, type LivingWorldTheme } from './SpiraLivingWorld.ts';
import { createSpiraPbrMaterial, type SpiraPbrPackId } from './SpiraPbrTextures.ts';
import { patchSpiraStagePbr, updateSpiraStageTime, type SpiraStageBiome } from './SpiraStageLook.ts';
import { candidateAssetPaths, loadSpiraPbrIndex, modularStageForced } from './SpiraPbrManifest.ts';
import { SpiraPyreflies, type PyreflyTheme } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, type SpiraSkyPreset } from './SpiraSkyDomes.ts';
import { Spira3dVfx, type SpiraStatusAuraKind } from './Spira3dVfx.ts';
import { SpiraUltimateFx } from './SpiraUltimateFx.ts';
import { SpiraCameraDirector, type SpiraCamKey, type V3 } from './SpiraCameraDirector.ts';

export interface SpiraBossSpec {
  readonly id: string;
  readonly file: string | null;
  readonly height: number;
  readonly yaw?: number;
  readonly liftY?: number;
  readonly emissiveLift?: number;
  readonly spiritCoreColor?: number;
}

export interface SpiraArenaSpec {
  readonly key: string;
  readonly theme: PyreflyTheme;
  /** Bespoke Modular PBR 3D Arena built by default (override locally with `?stage=rip`). */
  readonly modularArena?: ModularArenaId;
  /** Animated GLSL sky dome preset tailored to this Spira biome. */
  readonly skyPreset?: SpiraSkyPreset;
  readonly stageFile: string;
  readonly stageScale: number;
  readonly stageOffset: readonly [number, number, number];
  readonly stageYaw?: number;
  /** Flip FFX Y-down stages upright via `rotation.x = Math.PI` (`(x, -y, -z)`). Defaults to `true` when `!isFahrenheitDeck`. */
  readonly stageFlipX?: boolean;
  /** Optional node/mesh name patterns to hide (e.g. baked FFX sky cards or low-poly cutout ribbons). */
  readonly stageHiddenMeshes?: readonly RegExp[];
  readonly stageEmissiveLift?: number;
  /** Optional post-grade overrides (e.g., daylight bloom threshold for sunlit Evrae aboard the Fahrenheit). */
  readonly paletteOverrides?: Partial<ScenePalette>;
  /** When true, keeps & mirrors the Fahrenheit open deck hull meshes (`polySurfaceShape5*`, `FBXASC048_Shape0*`). */
  readonly isFahrenheitDeck?: boolean;
  /** When true, raycasts down onto visible stage geometry at the battle center to align the walkable platform flush with `y = 0`. */
  readonly autoGroundFloor?: boolean;
  readonly skyTop: number;
  readonly skyMid: number;
  readonly skyHorizon: number;
  readonly skyGlow: number;
  readonly fogColor: number;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly keyLight: { color: number; intensity: number; pos: V3 };
  readonly rimLight: { color: number; intensity: number; pos: V3 };
  readonly fillLight: { color: number; intensity: number; pos: V3 };
  readonly hemi: { sky: number; ground: number; intensity: number };
  readonly partySlots: readonly Spot[];
  readonly enemySlots: readonly Spot[];
  readonly enemySpots?: Readonly<Record<string, Spot>>;
  readonly figureHeights?: Readonly<Record<string, number>>;
  readonly bosses: readonly SpiraBossSpec[];
  readonly extraAeons?: readonly { id: string; file: string; height: number }[];
  readonly rigs: Readonly<Record<string, CameraRig>>;
  readonly openingFlight: readonly [SpiraCamKey, SpiraCamKey, SpiraCamKey];
  readonly idleKey: SpiraCamKey;
  readonly eagerParty?: readonly LakeId[];
}

export const SPIRA_3D_PALETTE: ScenePalette = {
  name: 'spira-3d-filmic',
  filmic: true,
  lift: [0, 0, 0],
  gain: [1.0, 1.0, 1.0],
  saturation: 1.06,
  vignette: 0.2,
  vignetteRadius: 0.86,
  shadowTintAmount: 0,
  grain: 0.006,
  exposure: 1.08,
  bloomThreshold: 1.08,
  bloomStrength: 0.22,
  bloomRadius: 0.56,
  tiltMaxBlur: 0,
  figureBloomMask: 0,
};

function flatBg(hex: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 9;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 16, 9);
  }
  return c;
}

/**
 * Compute the ACTUAL posed world bounding box of a skinned or static GLB scene.
 *
 * `Box3.setFromObject()` reads the unskinned bind-pose buffer (where FFX bosses like
 * Seymour Flux & Braska's Final Aeon store meshes horizontally along X or in local bone
 * coordinates!). Evaluating `SkinnedMesh.applyBoneTransform()` on sampled vertices
 * after advancing the `idle` clip gives the exact live silhouette height & foot level.
 */
export function computePosedBox(root: Object3D): Box3 {
  root.updateMatrixWorld(true);
  const box = new Box3();
  const v = new Vector3();

  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos || pos.count === 0) return;

    const skinned = (mesh as SkinnedMesh).isSkinnedMesh ? (mesh as SkinnedMesh) : null;
    if (skinned?.skeleton) {
      skinned.skeleton.update();
    }

    const stride = pos.count > 1200 ? Math.max(1, Math.floor(pos.count / 900)) : 1;
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i);
      if (skinned?.skeleton) {
        skinned.applyBoneTransform(i, v);
      }
      v.applyMatrix4(mesh.matrixWorld);
      if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
        box.expandByPoint(v);
      }
    }
  });
  return box;
}

function isEffectivelyVisible(o: Object3D | null): boolean {
  let cur = o;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/** Raycast down onto VISIBLE geometry of `stageRoot` around the battle area and shift Y so the walkable floor lands cleanly at `y = 0`. */
export function alignStageFloorToZero(stageRoot: Object3D): void {
  stageRoot.updateMatrixWorld(true);
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const samples: readonly [number, number][] = [
    [0, 0],
    [-2.2, 1.0],
    [-1.6, 0.2],
    [2.2, -2.0],
    [0, -1.5],
  ];
  const hitsY: number[] = [];
  for (const [x, z] of samples) {
    ray.set(new Vector3(x, 60, z), down);
    const hits = ray.intersectObject(stageRoot, true);
    // Pick the hit closest to y = 0 (skipping high ceiling/dome canopies!)
    let bestY: number | null = null;
    let bestDist = Infinity;
    for (const h of hits) {
      if (!isEffectivelyVisible(h.object)) continue;
      if (h.point.y < 14 && h.point.y > -20) {
        const d = Math.abs(h.point.y);
        if (d < bestDist) {
          bestDist = d;
          bestY = h.point.y;
        }
      }
    }
    if (bestY !== null) hitsY.push(bestY);
  }
  if (hitsY.length > 0) {
    hitsY.sort((a, b) => a - b);
    const floorY = hitsY[Math.floor(hitsY.length / 2)]!;
    stageRoot.position.y -= floorY + 0.02;
    stageRoot.updateMatrixWorld(true);
  }
}

export interface FfxStagePrepOptions {
  readonly scale: number;
  readonly offset: readonly [number, number, number];
  readonly yaw?: number;
  readonly flipX?: boolean;
  readonly isFahrenheitDeck?: boolean;
  readonly autoGroundFloor?: boolean;
  readonly emissiveLift?: number;
  readonly hiddenMeshes?: readonly RegExp[];
  readonly biome?: SpiraStageBiome;
}

/**
 * Enable `receiveShadow = true` across opaque stage meshes and `castShadow = true` on
 * localized vertical architectural features (pillars, arches, monoliths, rails) while
 * keeping wide floors, skies, and overhead canopies from casting self-darkening shadows.
 */
export function enableStageShadowFlags(root: Object3D): void {
  root.updateMatrixWorld(true);
  const meshBox = new Box3();
  const meshSize = new Vector3();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const isAdditiveFx = mats.length > 0 && mats.every((m) => m && m.transparent && m.blending === AdditiveBlending);
    if (isAdditiveFx) return;
    mesh.receiveShadow = true;
    if (/pillar|column|arch|statue|obelisk|pylon|post|rail|monolith|altar/i.test(mesh.name || '')) {
      mesh.castShadow = true;
      return;
    }
    meshBox.setFromObject(mesh);
    if (meshBox.isEmpty()) return;
    meshBox.getSize(meshSize);
    const isLocalizedVerticalFeature =
      meshBox.min.y < 3.2 &&
      meshSize.y >= 1.5 &&
      meshSize.y <= 15.0 &&
      meshSize.x <= 9.5 &&
      meshSize.z <= 9.5;
    if (isLocalizedVerticalFeature) {
      mesh.castShadow = true;
    }
  });
}

export interface SpiraPbrArenaPlatformHandle {
  readonly group: Group;
  dispose(): void;
}

interface ArenaPbrFloorSpec {
  readonly pack: SpiraPbrPackId;
  readonly repeatX: number;
  readonly repeatY: number;
  readonly normalScale: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly envMapIntensity: number;
  readonly color?: number;
  readonly radius: number;
  readonly center: readonly [number, number, number];
  readonly curbRadius: number;
  readonly curbColor: number;
  readonly curbAccent: number;
}

const ARENA_PBR_FLOORS: Readonly<Partial<Record<SpiraStageBiome, ArenaPbrFloorSpec>>> = {
  gagazet: {
    pack: 'gagazet-snow',
    repeatX: 7,
    repeatY: 7,
    normalScale: 1.35,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.42,
    color: 0xc2d2e2,
    radius: 13.4,
    center: [0.2, 0.004, -1.0],
    curbRadius: 10.6,
    curbColor: 0x222e3d,
    curbAccent: 0x4b8eb2,
  },
  zanarkand: {
    pack: 'zanarkand-marble',
    repeatX: 7,
    repeatY: 7,
    normalScale: 1.3,
    roughness: 0.86,
    metalness: 0.08,
    envMapIntensity: 0.72,
    radius: 13.6,
    center: [0.2, 0.004, -1.2],
    curbRadius: 10.8,
    curbColor: 0x231b34,
    curbAccent: 0xa6864c,
  },
  'dreams-end': {
    pack: 'dreams-end-crystal',
    repeatX: 7,
    repeatY: 7,
    normalScale: 1.4,
    roughness: 0.88,
    metalness: 0.14,
    envMapIntensity: 0.58,
    color: 0xd8cec8,
    radius: 13.2,
    center: [0.5, 0.004, -1.2],
    curbRadius: 10.5,
    curbColor: 0x1a121b,
    curbAccent: 0xa65024,
  },
  fahrenheit: {
    pack: 'fahrenheit-deck',
    repeatX: 6,
    repeatY: 6,
    normalScale: 1.25,
    roughness: 0.82,
    metalness: 0.42,
    envMapIntensity: 0.92,
    radius: 6.6,
    center: [-1.5, 0.004, -0.4],
    curbRadius: 0,
    curbColor: 0x2b3440,
    curbAccent: 0x7d8ea2,
  },
};

let cachedRadialEdgeAlpha: DataTexture | null = null;

function getRadialEdgeAlphaMap(): DataTexture {
  if (cachedRadialEdgeAlpha) return cachedRadialEdgeAlpha;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const dy = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const t = Math.max(0, Math.min(1, (r - 0.76) / (0.985 - 0.76)));
      const smooth = 1 - t * t * (3 - 2 * t);
      const v = Math.round(smooth * 255);
      const o = (y * size + x) * 4;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  cachedRadialEdgeAlpha = tex;
  return tex;
}

/**
 * Mount a crisp 1024x1024 Real-PBR Walkable Arena Platform (`y = 0.004`, `receiveShadow = true`)
 * backed by `SpiraPbrTextures` + `patchSpiraStagePbr` with smooth radial edge falloff and
 * a grounded low-profile stone/mineral perimeter curb ring.
 */
export function createSpiraPbrArenaPlatform(biome: SpiraStageBiome): SpiraPbrArenaPlatformHandle | null {
  const cfg = ARENA_PBR_FLOORS[biome];
  if (!cfg) return null;

  const group = new Group();
  group.name = `spira-pbr-platform:${biome}`;
  const geos: Array<{ dispose(): void }> = [];
  const mats: Array<{ dispose(): void }> = [];

  const pbr = createSpiraPbrMaterial(cfg.pack, {
    repeatX: cfg.repeatX,
    repeatY: cfg.repeatY,
    normalScale: cfg.normalScale,
    roughness: cfg.roughness,
    metalness: cfg.metalness,
    envMapIntensity: cfg.envMapIntensity,
    ...(cfg.color !== undefined ? { color: cfg.color } : {}),
  });
  pbr.material.alphaMap = getRadialEdgeAlphaMap();
  pbr.material.transparent = true;
  pbr.material.depthWrite = true;
  pbr.material.alphaTest = 0.02;
  pbr.material.polygonOffset = true;
  pbr.material.polygonOffsetFactor = -1;
  pbr.material.polygonOffsetUnits = -1;
  patchSpiraStagePbr(pbr.material, biome);
  mats.push(pbr);

  const floorGeo = new CircleGeometry(cfg.radius, 72);
  geos.push(floorGeo);
  const floorMesh = new Mesh(floorGeo, pbr.material);
  floorMesh.name = `spira-pbr-floor:${biome}`;
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(cfg.center[0], cfg.center[1], cfg.center[2]);
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = false;
  floorMesh.frustumCulled = false;
  group.add(floorMesh);

  if (cfg.curbRadius > 0) {
    const curbGeo = new TorusGeometry(cfg.curbRadius, 0.24, 8, 72);
    const curbMat = new MeshStandardMaterial({
      color: cfg.curbColor,
      roughness: 0.84,
      metalness: 0.12,
      envMapIntensity: 0.55,
    });
    const curb = new Mesh(curbGeo, curbMat);
    curb.rotation.x = Math.PI / 2;
    curb.scale.set(1, 1, 0.42);
    curb.position.set(cfg.center[0], -0.02, cfg.center[2]);
    curb.receiveShadow = true;
    curb.castShadow = false;
    curb.frustumCulled = false;

    const inlayGeo = new TorusGeometry(cfg.curbRadius - 0.18, 0.042, 6, 72);
    const inlayMat = new MeshStandardMaterial({
      color: cfg.curbAccent,
      emissive: cfg.curbAccent,
      emissiveIntensity: biome === 'dreams-end' ? 0.18 : 0.10,
      roughness: 0.42,
      metalness: 0.58,
      envMapIntensity: 0.72,
    });
    const inlay = new Mesh(inlayGeo, inlayMat);
    inlay.rotation.x = Math.PI / 2;
    inlay.scale.set(1, 1, 0.48);
    inlay.position.set(cfg.center[0], 0.014, cfg.center[2]);
    inlay.receiveShadow = true;
    inlay.castShadow = false;
    inlay.frustumCulled = false;

    geos.push(curbGeo, inlayGeo);
    mats.push(curbMat, inlayMat);
    group.add(curb, inlay);
  }

  return {
    group,
    dispose(): void {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}

/**
 * Biome-aware horizon-opening filters that strip enclosing 2001 PS2 perimeter walls &
 * sky shells so our 2026 UE5 painted panoramas (`SpiraSkyDomes`) tower unobstructed behind
 * the 3D battlefield while preserving walkable floor geometry & low sculptural foreground framing.
 */
const BIOME_HORIZON_OPEN_MESHES: Readonly<Partial<Record<SpiraStageBiome, readonly RegExp[]>>> = {
  gagazet: [
    /^FBXASC048_[01]Shape$/,
    /^FBXASC049_0Shape$/,
    /^FBXASC050_0Shape$/,
    /^FBXASC052_[01]Shape$/,
    /^FBXASC055_1Shape$/,
    /^FBXASC056_[01]Shape$/,
  ],
  zanarkand: [
    /^FBXASC048_[01]Shape$/,
    /^FBXASC049_0Shape$/,
    /^FBXASC050_[01]Shape$/,
    /^FBXASC051_0Shape$/,
    /^FBXASC054_0Shape$/,
    /^FBXASC055_0Shape$/,
    /^FBXASC0490_0Shape$/,
  ],
  'dreams-end': [/^FBXASC052_Shape0$/, /^FBXASC054_0Shape$/, /^FBXASC055_0Shape$/],
};

/** Deepened 2026 chiaroscuro fog calibration keeping foreground fighters & 1K PBR floors razor-sharp. */
export const SPIRA_CHIAROSCURO_FOG: Readonly<Record<SpiraStageBiome, { color: number; near: number; far: number }>> = {
  gagazet: { color: 0x0f2138, near: 36, far: 132 },
  zanarkand: { color: 0x160e2b, near: 38, far: 140 },
  'dreams-end': { color: 0x22090d, near: 38, far: 138 },
  fahrenheit: { color: 0x4882bc, near: 46, far: 165 },
  campfire: { color: 0x140f24, near: 32, far: 120 },
};

/** Configure an authentic Square Enix FFX HD 3D stage GLB with upright Y-up orientation, shadow reception, and clean PBR shading. */
export function prepareFfxHdStage(stageRoot: Object3D, opts: FfxStagePrepOptions): void {
  if (opts.isFahrenheitDeck) {
    shapeStage(stageRoot, {
      flipped: [/^polySurfaceShape5(_\d+)?$/, /^FBXASC048_Shape0(_\d+)?$/],
      sky: [],
    });
  } else if (opts.flipX !== false) {
    stageRoot.rotation.x = Math.PI;
  }

  const ffxSky = stageRoot.getObjectByName('sky');
  if (ffxSky) ffxSky.visible = false;

  const lift = opts.emissiveLift ?? 0.0;
  const biomeHidden = opts.biome ? (BIOME_HORIZON_OPEN_MESHES[opts.biome] ?? []) : [];
  const hidden = biomeHidden.length > 0 ? [...(opts.hiddenMeshes ?? []), ...biomeHidden] : (opts.hiddenMeshes ?? []);
  stageRoot.traverse((o) => {
    if (hidden.length > 0 && o.name && hidden.some((re) => re.test(o.name))) {
      o.visible = false;
      return;
    }
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // Hide Square Enix Maya untextured debug arena circles / X-Z crosshair helpers (`noFBXASC032texture`)!
    if (mats.every((m) => /noFBXASC032texture/i.test(m?.name ?? ''))) {
      mesh.visible = false;
      return;
    }
    for (const m of mats) {
      const std = m as MeshStandardMaterial;
      if (std.isMeshStandardMaterial) {
        const hasAuthoredPbr = Boolean(std.normalMap || std.roughnessMap || std.metalnessMap);
        if (hasAuthoredPbr) {
          // Preserve our 4x CUDA Real-ESRGAN PBR normal/roughness/metalness/occlusion maps!
          std.roughness = 1.0;
          std.metalness = 1.0;
          std.envMapIntensity = opts.biome === 'fahrenheit' ? 0.96 : 0.84;
          if (std.normalMap) std.normalMap.anisotropy = 8;
          if (std.roughnessMap) std.roughnessMap.anisotropy = 8;
        } else {
          std.roughness = 0.78;
          std.metalness = 0.08;
          std.envMapIntensity = 0.48;
        }
        std.side = DoubleSide;
        if (std.map) {
          std.map.anisotropy = 8;
          if (lift > 0.01) {
            std.emissive.setRGB(lift, lift, lift);
            std.emissiveMap = std.map;
            std.emissiveIntensity = 1.0;
          }
        }
        if (opts.biome) {
          patchSpiraStagePbr(std, opts.biome);
        }
      }
    }
  });

  stageRoot.scale.setScalar(opts.scale);
  if (opts.yaw) stageRoot.rotation.y = opts.yaw;
  stageRoot.position.set(opts.offset[0], opts.offset[1], opts.offset[2]);
  if (opts.autoGroundFloor) {
    alignStageFloorToZero(stageRoot);
  }
  enableStageShadowFlags(stageRoot);
}

/** Skeletal animated 3D boss / summon wrapper that binds to a `PaintedActor.inner`. */
class SpiraAnimatedModel {
  readonly root = new Group();
  private readonly yawGroup = new Group();
  private readonly fitGroup = new Group();
  private readonly mixer: AnimationMixer | null;
  private readonly clips = new Map<string, AnimationClip>();
  private readonly actions = new Map<string, AnimationAction>();
  private readonly materials: Array<{ mat: MeshStandardMaterial; baseColor: Color; baseEmissive: Color; baseEmissiveI: number }> = [];
  private readonly sendingTintTmp = new Color();
  private readonly sendingCyan = new Color(0x4be8ff);
  private readonly sendingGold = new Color(0xffd874);
  private current: AnimationAction | null = null;
  private busy = false;
  private down = false;
  private lastPose = 'idle';
  private disposed = false;

  constructor(
    readonly id: string,
    scene: Object3D,
    clips: readonly AnimationClip[],
    targetHeight: number,
    yaw: number,
    liftY = 0,
    emissiveLift = 0.22,
    biome: SpiraLookBiome = 'gagazet',
  ) {
    this.root.name = `spira-model:${id}`;

    // Prepare matte-filmic boss/Aeon materials + real shadow casting (metallic artifacts stay crisp, organic hides stay matte!)
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const cloned = mats.map((m) => {
        const cm = m.clone();
        const std = cm as MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          const hasAuthoredPbr = Boolean(std.normalMap || std.roughnessMap || std.metalnessMap || std.emissiveMap);
          std.side = DoubleSide;
          if (std.map) std.map.anisotropy = 8;
          if (std.normalMap) std.normalMap.anisotropy = 8;
          if (hasAuthoredPbr) {
            if (std.emissiveMap) {
              std.emissive.setRGB(1, 1, 1);
              std.emissiveIntensity = Math.max(std.emissiveIntensity || 1.0, 1.2);
            }
          } else {
            std.roughness = Math.max(0.86, std.roughness || 0.90);
            std.metalness = std.metalness >= 0.45 ? std.metalness : 0.0;
            if (std.map && emissiveLift > 0.04) {
              std.emissive.setRGB(emissiveLift * 0.4, emissiveLift * 0.4, emissiveLift * 0.4);
              std.emissiveMap = std.map;
              std.emissiveIntensity = 1.0;
            }
          }
          const skinBoost = /(?:^|[^a-z])(?:sss|skin|face|flesh)(?:[^a-z]|$)/i.test(std.name || '');
          patchSpiraPbr(std, { biome, role: 'boss', skinBoost, hasAuthoredPbr });
          this.materials.push({
            mat: std,
            baseColor: std.color.clone(),
            baseEmissive: std.emissive.clone(),
            baseEmissiveI: std.emissiveIntensity,
          });
        }
        return cm;
      });
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]!;
    });

    // Start the idle clip BEFORE measuring the skinned bounding box!
    if (clips.length > 0) {
      this.mixer = new AnimationMixer(scene);
      for (const c of clips) this.clips.set(c.name, c);
      this.mixer.addEventListener('finished', () => {
        if (!this.down) {
          this.busy = false;
          this.playClip(this.pickIdle(), true, 0.22);
        }
      });
      this.playClip(this.pickIdle(), true, 0);
      this.mixer.update(0.08);
    } else {
      this.mixer = null;
    }

    // Now measure exact live posed silhouette so scale & foot grounding are 100% accurate!
    const box = computePosedBox(scene);
    if (!box.isEmpty()) {
      const size = box.getSize(new Vector3());
      const center = box.getCenter(new Vector3());
      // Use height, clamped gently against huge horizontal weapons/wings so nobody scales to 20m wide
      const effectiveSpan = Math.max(size.y, size.x * 0.45, size.z * 0.45, 0.1);
      const scale = targetHeight / effectiveSpan;
      scene.position.set(-center.x, -box.min.y, -center.z);
      this.fitGroup.scale.setScalar(scale);
    }

    this.fitGroup.add(scene);
    this.fitGroup.position.y = liftY;
    this.yawGroup.rotation.y = yaw;
    this.yawGroup.add(this.fitGroup);
    this.root.add(this.yawGroup);
  }

  private pickIdle(): string | null {
    if (this.clips.has('idle')) return 'idle';
    for (const k of this.clips.keys()) {
      if (k.toLowerCase().includes('idle1') || k.toLowerCase().includes('idle')) return k;
    }
    return this.clips.keys().next().value ?? null;
  }

  private pickClip(candidates: readonly string[]): string | null {
    for (const c of candidates) {
      if (this.clips.has(c)) return c;
    }
    for (const c of candidates) {
      const low = c.toLowerCase();
      for (const k of this.clips.keys()) {
        if (k.toLowerCase().includes(low)) return k;
      }
    }
    return null;
  }

  private playClip(name: string | null, loop: boolean, fade = 0.16): boolean {
    if (!this.mixer || !name) return false;
    const clip = this.clips.get(name);
    if (!clip) return false;
    let action = this.actions.get(name);
    if (!action) {
      action = this.mixer.clipAction(clip);
      this.actions.set(name, action);
    }
    if (this.current === action && loop) return true;
    action.reset();
    action.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.setEffectiveWeight(1);
    action.setEffectiveTimeScale(1);
    if (this.current && this.current !== action && fade > 0) {
      this.current.fadeOut(fade);
      action.fadeIn(fade);
    } else if (this.current && this.current !== action) {
      this.current.stop();
    }
    action.play();
    this.current = action;
    return true;
  }

  noteAction(kind: string): void {
    if (this.down) return;
    const picked =
      kind === 'overdrive'
        ? this.pickClip(['overdrive', 'sp2', 'sp1', 'cast', 'cast2', 'magic2_02', 'magic1_02', 'attack'])
        : kind === 'cast'
          ? this.pickClip(['cast', 'cast2', 'magic2_02', 'magic1_02', 'sp1', 'sp2', 'attack'])
          : this.pickClip(['attack', 'attack1_00', 'sp1', 'cast', 'cast2']);
    if (picked) {
      this.busy = this.playClip(picked, false, 0.14);
    }
  }

  notePose(pose: string, down: boolean): void {
    if (down !== this.down) {
      this.down = down;
      this.busy = false;
      if (down) {
        const ko = this.pickClip(['ko', 'dead_00', 'dead']);
        if (ko) this.playClip(ko, false, 0.16);
      } else {
        this.playClip(this.pickIdle(), true, 0.25);
      }
    }
    if (!this.down && !this.busy && pose === 'hurt' && this.lastPose !== 'hurt') {
      const hurt = this.pickClip(['hurt', 'dmg1', 'dmg']);
      if (hurt) this.busy = this.playClip(hurt, false, 0.08);
    }
    this.lastPose = pose;
  }

  applyChannels(
    tint: Color,
    brightness: number,
    flashColor: Color,
    flashAmt: number,
    opacity: number,
    sendingShimmer = 0,
    shimmerClock = 0,
  ): void {
    const fading = opacity < 0.99;
    const hasSending = sendingShimmer > 0.005;
    if (hasSending) {
      const mixAmt = 0.45 + 0.35 * Math.sin(shimmerClock * 5.2);
      this.sendingTintTmp.copy(this.sendingCyan).lerp(this.sendingGold, mixAmt);
    }
    for (const s of this.materials) {
      s.mat.color.copy(s.baseColor).multiply(tint).multiplyScalar(brightness);
      if (hasSending) {
        s.mat.emissive.copy(s.baseEmissive).lerp(this.sendingTintTmp, Math.min(1, sendingShimmer * 0.92));
        s.mat.emissiveIntensity = Math.min(0.88, Math.max(s.baseEmissiveI, sendingShimmer * 0.84));
      } else {
        s.mat.emissive.copy(flashAmt > 0.02 ? flashColor : s.baseEmissive);
        s.mat.emissiveIntensity = flashAmt > 0.02 ? Math.min(0.95, flashAmt * 0.85) : s.baseEmissiveI;
      }
      s.mat.opacity = opacity;
      if (s.mat.transparent !== fading) {
        s.mat.transparent = fading;
        s.mat.needsUpdate = true;
      }
    }
  }

  update(dt: number, frozen = false): void {
    if (this.mixer && !frozen) this.mixer.update(dt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer?.stopAllAction();
    disposeSkeletonsUnder(this.root);
    for (const s of this.materials) s.mat.dispose();
    this.root.removeFromParent();
  }
}

function makeSpiritCore(colorHex: number, height: number): { root: Group; update(t: number): void; dispose(): void } {
  const root = new Group();
  const geo = new SphereGeometry(0.14, 16, 16);
  const mat = new MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.34,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const orb = new Mesh(geo, mat);
  orb.position.y = Math.max(1.35, height * 0.62);
  const light = new PointLight(colorHex, 2.2, 6);
  light.position.copy(orb.position);
  root.add(orb, light);
  return {
    root,
    update(t: number): void {
      const s = 0.85 + Math.sin(t * 3.8) * 0.16;
      orb.scale.setScalar(s);
      orb.position.y = Math.max(1.35, height * 0.62) + Math.sin(t * 2.2) * 0.12;
      light.position.copy(orb.position);
    },
    dispose(): void {
      geo.dispose();
      mat.dispose();
      root.removeFromParent();
    },
  };
}

export const EVRAE_RANGE_POSES = {
  close: { pos: [4.15, 0.55, -2.55] as readonly [number, number, number], scale: 1.0, bankZ: 0 },
  far: { pos: [10.4, 2.1, -6.4] as readonly [number, number, number], scale: 0.88, bankZ: -0.14 },
} as const;

export type EvraeRangeKey = keyof typeof EVRAE_RANGE_POSES;

export interface EvraeSwoopPose {
  readonly actorPos: readonly [number, number, number];
  readonly worldPos: readonly [number, number, number];
  readonly scale: number;
  readonly bankZ: number;
}

/** Resolve Evrae's target 3D aerial pose for CLOSE (`'close' | 'near'`) vs FAR (`'far'`). */
export function resolveEvraeRangeTarget(range: unknown): {
  readonly range: EvraeRangeKey;
  readonly pos: readonly [number, number, number];
  readonly scale: number;
  readonly bankZ: number;
} {
  const key: EvraeRangeKey = range === 'far' ? 'far' : 'close';
  const target = EVRAE_RANGE_POSES[key];
  return { range: key, pos: target.pos, scale: target.scale, bankZ: target.bankZ };
}

/** Compute Evrae's smoothly interpolated aerial swoop pose (`blend = 0` at CLOSE, `1` at FAR). */
export function computeEvraeSwoopPose(blend: number, baseLiftY = EVRAE_RANGE_POSES.close.pos[1]): EvraeSwoopPose {
  const t = Math.max(0, Math.min(1, Number.isFinite(blend) ? blend : 0));
  const c = EVRAE_RANGE_POSES.close;
  const f = EVRAE_RANGE_POSES.far;
  const arcLift = Math.sin(t * Math.PI) * 0.48;
  const wx = c.pos[0] + (f.pos[0] - c.pos[0]) * t;
  const wy = c.pos[1] + (f.pos[1] - c.pos[1]) * t + arcLift;
  const wz = c.pos[2] + (f.pos[2] - c.pos[2]) * t;
  const scale = c.scale + (f.scale - c.scale) * t;
  const bankZ = c.bankZ + (f.bankZ - c.bankZ) * t - Math.sin(t * Math.PI) * 0.11;
  return {
    actorPos: [wx, wy - baseLiftY, wz],
    worldPos: [wx, wy, wz],
    scale,
    bankZ,
  };
}

export type SpiraArenaSceneBuild = SceneBuild & {
  /** Trigger the 3D Boss Sending Dissolve Finale deterministically (for victory/preview capture). */
  triggerSendingDissolve(bossId?: string): boolean;
};

export async function buildSpiraArenaScene(spec: SpiraArenaSpec, opts: SceneBuildOptions = {}): Promise<SpiraArenaSceneBuild> {
  const base = spiraBaseUrl();
  const group = new Group();
  group.name = `spira3d:${spec.key}`;

  const livingTheme: LivingWorldTheme =
    spec.theme === 'fahrenheit'
      ? 'fahrenheit'
      : spec.theme === 'zanarkand'
        ? 'zanarkand'
        : spec.theme === 'dreams-end'
          ? 'dreams-end'
          : 'gagazet';
  const stageBiome = livingTheme as SpiraStageBiome;
  const fogCfg = SPIRA_CHIAROSCURO_FOG[stageBiome];
  const fogColor = fogCfg.color;
  const fogNear = Math.max(spec.fogNear, fogCfg.near);
  const fogFar = Math.max(spec.fogFar, fogCfg.far);

  const bgHex = `#${fogColor.toString(16).padStart(6, '0')}`;
  const backdrop = await Backdrop.create({
    placeholder: () => flatBg(bgHex),
    ground: false,
    layers: [],
    fogPlanes: false,
    fog: { near: fogNear, far: fogFar, colorMix: 0 },
    background: bgHex,
  });
  backdrop.fog?.color.setHex(fogColor);
  backdrop.group.visible = false;
  group.add(backdrop.group);

  const lights = new LightRig({ palette: backdrop.palette, shadows: false });
  for (const l of [lights.key, lights.fill, lights.rim, lights.ambient, lights.practical]) l.visible = false;
  group.add(lights.group);

  // 1. Animated Painterly PBR Spira Sky Dome
  const skyPreset: SpiraSkyPreset =
    spec.skyPreset ??
    (spec.theme === 'fahrenheit'
      ? 'fahrenheit-daylight'
      : spec.theme === 'zanarkand'
        ? 'zanarkand-twilight'
        : spec.theme === 'dreams-end'
          ? 'dreams-end-sin'
          : 'gagazet-squall');
  const skyDome = createSpiraSkyDome(skyPreset, 230);
  if (skyPreset === 'fahrenheit-daylight') {
    // Rotate solar corona clear of both the left HUD & Evrae's silhouette so azure sky & wings read with crisp contrast
    skyDome.mesh.rotation.y = 1.95;
  }
  const lookBiome: SpiraLookBiome =
    spec.theme === 'fahrenheit'
      ? 'fahrenheit'
      : spec.theme === 'zanarkand'
        ? 'zanarkand'
        : spec.theme === 'dreams-end'
          ? 'dreams-end'
          : 'gagazet';
  const studioEnv = new SpiraStudioEnv(lookBiome);
  const origSkyRender = skyDome.mesh.onBeforeRender;
  skyDome.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origSkyRender.call(skyDome.mesh, renderer, scene, camera, geometry, material, batch);
    if (!studioEnv.ready) studioEnv.build(renderer, scene, camera);
  };
  group.add(skyDome.mesh);

  // 2. Dramatic 2026 Chiaroscuro 3-Point Filmic Lighting + 2048x2048 PCFShadowMap + Cinema Hero Rim Spotlight
  const keyMult =
    stageBiome === 'dreams-end'
      ? 0.96
      : stageBiome === 'gagazet'
        ? 0.98
        : stageBiome === 'fahrenheit'
          ? 1.12
          : 1.22;
  const key = new DirectionalLight(spec.keyLight.color, spec.keyLight.intensity * keyMult);
  key.position.set(...spec.keyLight.pos);
  key.target.position.set(0.4, 0, -1.0);
  key.castShadow = true;
  const shadowRes = opts.quality === 'low' ? 1024 : 2048;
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
  const rimMult = stageBiome === 'dreams-end' || stageBiome === 'gagazet' ? 1.10 : 1.28;
  const rim = new DirectionalLight(spec.rimLight.color, spec.rimLight.intensity * rimMult);
  rim.position.set(...spec.rimLight.pos);
  const fill = new DirectionalLight(spec.fillLight.color, spec.fillLight.intensity * 0.52);
  fill.position.set(...spec.fillLight.pos);
  const hemiMult = stageBiome === 'dreams-end' || stageBiome === 'gagazet' ? 0.46 : 0.56;
  const hemi = new HemisphereLight(spec.hemi.sky, spec.hemi.ground, spec.hemi.intensity * hemiMult);

  // Subtle dynamic Cinema Hero Rim Spot aimed at upper hero/boss silhouettes (never hotspotting snow/crystal floors!)
  const rimSpotColor =
    stageBiome === 'zanarkand'
      ? 0xe4c4ff
      : stageBiome === 'dreams-end'
        ? 0xffb874
        : stageBiome === 'fahrenheit'
          ? 0xfff0d0
          : 0xbce6ff;
  const baseHeroRimSpotIntensity =
    stageBiome === 'gagazet'
      ? 4.2
      : stageBiome === 'dreams-end'
        ? 4.8
        : stageBiome === 'fahrenheit'
          ? 7.5
          : 9.5;
  const heroRimSpot = new SpotLight(rimSpotColor, baseHeroRimSpotIntensity, 28, Math.PI * 0.28, 0.82, 1.45);
  heroRimSpot.position.set(6.8, 8.2, -8.8);
  heroRimSpot.target.position.set(0.2, 2.2, -0.8);
  heroRimSpot.castShadow = false;
  group.add(key, key.target, rim, fill, hemi, heroRimSpot, heroRimSpot.target);

  // Subtle short-range Boss Portrait Sculpt Fill so faces/crests read cleanly against twilight/ember skies
  let bossPortraitFill: PointLight | null = null;
  const leadEnemySlot = spec.enemySlots[0];
  if (leadEnemySlot) {
    const heroFillColor =
      spec.theme === 'zanarkand'
        ? 0xfff0e4
        : spec.theme === 'dreams-end'
          ? 0xffdfbe
          : spec.theme === 'gagazet'
            ? 0xfff4e6
            : 0xfff5e4;
    const heroFillIntensity =
      spec.theme === 'zanarkand'
        ? 3.4
        : spec.theme === 'fahrenheit'
          ? 2.0
          : 1.9;
    bossPortraitFill = new PointLight(heroFillColor, heroFillIntensity, 7.0, 1.6);
    bossPortraitFill.position.set(leadEnemySlot[0] - 0.85, 3.2, leadEnemySlot[2] + 2.3);
    group.add(bossPortraitFill);
  }

  // 3. Real 1024x1024 Quixel-Grade PBR Walkable Battle Platform + Ambient Pyreflies, 3D VFX, Glyphs & Living World
  const pbrPlatform = createSpiraPbrArenaPlatform(stageBiome);
  if (pbrPlatform) {
    group.add(pbrPlatform.group);
  }

  const pyreflies = new SpiraPyreflies({
    theme: spec.theme,
    count: opts.quality === 'low' ? 95 : 210,
    radius: 16,
    height: 10,
    minY: 0.08,
    center: [0.5, 0, -2.5],
  });
  group.add(pyreflies.points);

  const vfx = new Spira3dVfx('ffx');
  const ultimateFx = new SpiraUltimateFx();
  const glyphs = new SpiraFaythGlyphs();
  // Subtle ambient-occlusion foot contact beneath real 2048x2048 directional PCFShadowMap shadows
  const shadows = new SpiraContactShadows(0.014, 0.30);
  const livingWorld = new SpiraLivingWorld({ theme: livingTheme, lowEffects: opts.quality === 'low' });
  group.add(vfx.group, ultimateFx.group, glyphs.group, shadows.group, livingWorld.group);

  // 4. Load Real Compressed Square Enix FFX HD 3D Arena by default (`?stage=modular` falls back to procedural)
  const useModular = Boolean(spec.modularArena) && modularStageForced();
  let modularArena: ModularArenaBuild | null = null;
  if (useModular && spec.modularArena) {
    modularArena = buildModularSpiraArena(spec.modularArena, { quality: opts.quality === 'low' ? 'low' : 'high' });
    enableStageShadowFlags(modularArena.group);
    group.add(modularArena.group);
  }

  // 5. Load Authentic Square Enix FFX HD Party Heroes + Weapons + Aeons & Remastered FFX HD Bosses
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();

  const loadGlb = async (rel: string): Promise<{ scene: Object3D; animations: AnimationClip[] } | null> => {
    const bytes = await fetchGlb(`${base}${rel}`);
    if (!bytes) return null;
    try {
      const gltf = await loader.parseAsync(bytes, '');
      return { scene: gltf.scene, animations: gltf.animations };
    } catch (e) {
      console.warn(`[spira3d] failed to parse ${rel}:`, e);
      return null;
    }
  };

  const pbrIndex = await loadSpiraPbrIndex(base);

  /** Resolve a flagship actor through `SpiraPbrManifest` (remastered FFX HD PBR in `spira-pbr/` first). */
  const loadResolvedActor = async (
    id: string,
    fallbackFile: string | null,
    explicitLift?: number,
  ): Promise<{ scene: Object3D; animations: AnimationClip[]; emissiveLift: number } | null> => {
    const candidates = candidateAssetPaths(id, fallbackFile, explicitLift);
    for (const c of candidates) {
      if (c.source === 'pbr-dropin') {
        const fileName = c.relPath.split('/').pop() ?? '';
        if (!pbrIndex.has(fileName) && !pbrIndex.has(c.relPath)) continue;
      }
      const parsed = await loadGlb(c.relPath);
      if (parsed) return { ...parsed, emissiveLift: c.emissiveLift };
    }
    return null;
  };

  const eagerParty: readonly SpiraHdActorId[] = (spec.eagerParty ?? ['tidus', 'yuna', 'auron']) as readonly SpiraHdActorId[];
  const [stageParsed, partySkin, bossParsedList, extraAeonList] = await Promise.all([
    useModular ? Promise.resolve(null) : loadGlb(spec.stageFile),
    SpiraHdPartySkin.create({ host: group, base, biome: lookBiome, eager: eagerParty }),
    Promise.all(spec.bosses.map(async (b) => ({ spec: b, parsed: await loadResolvedActor(b.id, b.file, b.emissiveLift) }))),
    Promise.all((spec.extraAeons ?? []).map(async (a) => ({ spec: a, parsed: await loadResolvedActor(a.id, a.file) }))),
  ]);

  let stageRoot: Object3D | null = null;
  let stageBaseY = 0;
  if (stageParsed) {
    stageRoot = stageParsed.scene;
    stageRoot.name = `spira-arena:${spec.key}`;
    prepareFfxHdStage(stageRoot, {
      scale: spec.stageScale,
      offset: spec.stageOffset,
      biome: livingTheme as SpiraStageBiome,
      ...(spec.stageYaw !== undefined ? { yaw: spec.stageYaw } : {}),
      ...(spec.stageFlipX !== undefined ? { flipX: spec.stageFlipX } : {}),
      ...(spec.isFahrenheitDeck !== undefined ? { isFahrenheitDeck: spec.isFahrenheitDeck } : {}),
      ...(spec.autoGroundFloor !== undefined ? { autoGroundFloor: spec.autoGroundFloor } : {}),
      ...(spec.stageEmissiveLift !== undefined ? { emissiveLift: spec.stageEmissiveLift } : {}),
      ...(spec.stageHiddenMeshes !== undefined ? { hiddenMeshes: spec.stageHiddenMeshes } : {}),
    });
    stageBaseY = stageRoot.position.y;
    group.add(stageRoot);
  } else if (!modularArena && spec.modularArena) {
    modularArena = buildModularSpiraArena(spec.modularArena, { quality: opts.quality === 'low' ? 'low' : 'high' });
    enableStageShadowFlags(modularArena.group);
    group.add(modularArena.group);
  }

  // 6. Boss & Extra Aeon (Bahamut / Anima) models
  const customModels = new Map<string, SpiraAnimatedModel>();
  const spiritCores = new Map<string, ReturnType<typeof makeSpiritCore>>();
  const hiddenOnlyIds = new Set<string>();

  for (const item of bossParsedList) {
    if (item.parsed) {
      const yaw = item.spec.yaw ?? -Math.PI / 2 + 0.65;
      customModels.set(
        item.spec.id,
        new SpiraAnimatedModel(
          item.spec.id,
          item.parsed.scene,
          item.parsed.animations,
          item.spec.height,
          yaw,
          item.spec.liftY ?? 0,
          item.parsed.emissiveLift,
          lookBiome,
        ),
      );
    } else if (item.spec.file === null) {
      hiddenOnlyIds.add(item.spec.id);
      if (item.spec.spiritCoreColor !== undefined) {
        spiritCores.set(item.spec.id, makeSpiritCore(item.spec.spiritCoreColor, item.spec.height));
      }
    }
  }
  for (const item of extraAeonList) {
    if (item.parsed) {
      customModels.set(
        item.spec.id,
        new SpiraAnimatedModel(item.spec.id, item.parsed.scene, item.parsed.animations, item.spec.height, Math.PI / 2 - 0.45, 0, item.parsed.emissiveLift, lookBiome),
      );
    }
  }

  const boundCustom = new Map<string, { actor: PaintedActor; model: SpiraAnimatedModel; parts: NonNullable<ReturnType<typeof internalsOf>> }>();
  const boundCores = new Map<string, { actor: PaintedActor; core: ReturnType<typeof makeSpiritCore> }>();

  const where = (id: string): V3 | null => {
    const actor = group.parent?.children.find((c) => c instanceof PaintedActor && c.name === id);
    if (!actor) return null;
    const p = actor.getWorldPosition(new Vector3());
    return [p.x, p.y, p.z];
  };

  // 7. Expedition 33 Dynamic 3D Camera Director + Beat Tap + Spiran Fayth Glyphs + World-Reactive Action Light
  const worldActionLight = new PointLight(0x92ecff, 0, 32, 1.35);
  worldActionLight.position.set(0, 2.5, 0);
  group.add(worldActionLight);
  const baseKeyIntensity = key.intensity;
  const baseHemiIntensity = hemi.intensity;
  const baseRimIntensity = rim.intensity;
  let worldLightEnergy = 0;
  let worldEclipse = 0;
  let crisisBlend = 0;

  const bossIdSet = new Set<string>(spec.bosses.map((b) => b.id));
  const bossShownIds = new Set<string>();
  const sentBossIds = new Set<string>();
  const bossDissolveState = new Map<string, { age: number; preview: boolean }>();
  const SENDING_DISSOLVE_DURATION = 2.2;

  const triggerSendingDissolve = (bossId?: string, preview = false): boolean => {
    const scene = group.parent;
    let targetId = bossId;
    let targetActor: PaintedActor | null = null;
    if (scene) {
      for (const child of scene.children) {
        if (!(child instanceof PaintedActor)) continue;
        if (targetId && child.name === targetId) {
          targetActor = child;
          break;
        }
        if (!targetId && bossIdSet.has(child.name)) {
          targetActor = child;
          targetId = child.name;
          break;
        }
      }
    }
    const resolvedId = targetId ?? spec.bosses[0]?.id ?? 'boss';
    const bossSpec = spec.bosses.find((b) => b.id === resolvedId) ?? spec.bosses[0];
    const bossPos = new Vector3();
    if (targetActor) {
      targetActor.getWorldPosition(bossPos);
    } else if (spec.enemySlots[0]) {
      bossPos.set(spec.enemySlots[0][0], spec.enemySlots[0][1], spec.enemySlots[0][2]);
    } else {
      bossPos.set(2.4, 0, -2.0);
    }
    const bossScale = Math.max(0.85, Math.min(1.65, (bossSpec?.height ?? 3.6) / 3.4));
    ultimateFx.playSendingDissolve(bossPos, bossScale);
    bossDissolveState.set(resolvedId, { age: 0, preview });
    if (!preview) sentBossIds.add(resolvedId);
    if (hasSfx('sending-chime')) {
      audio.playSfx('sending-chime');
    }
    return true;
  };

  const previewSendingHook = (): boolean => triggerSendingDissolve(undefined, true);
  group.userData['triggerSendingDissolve'] = previewSendingHook;
  let markedBattleRoot: HTMLElement | null =
    typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.screen.battle-screen') : null;
  markedBattleRoot?.classList.add('screen--spira3d');
  if (typeof window !== 'undefined') {
    (window as unknown as { __spiraSendingPreview?: () => boolean }).__spiraSendingPreview = previewSendingHook;
  }

  const camDirector = new SpiraCameraDirector({
    opening: spec.openingFlight,
    idle: spec.idleKey,
    partySign: -1,
    game: 'ffx',
    vfx,
    glyphs,
    where,
    onVictoryStart: () => {
      partySkin.celebrating = true;
      if (sentBossIds.size === 0) {
        triggerSendingDissolve(undefined, false);
      }
    },
    onImpact: (strength: number) => {
      if (group.parent) {
        const cur = Number(group.parent.userData['spiraImpactPulse'] ?? 0);
        group.parent.userData['spiraImpactPulse'] = Math.max(cur, strength);
      }
    },
    onWorldReaction: ({ color, pos, intensity, eclipse }) => {
      worldActionLight.color.setHex(color);
      worldActionLight.position.set(pos[0], pos[1], pos[2]);
      worldLightEnergy = Math.max(worldLightEnergy, intensity);
      worldEclipse = Math.max(worldEclipse, eclipse);
    },
    onSlowMo: (durationMs: number) => {
      if (group.parent) {
        const cur = Number(group.parent.userData['spiraSlowMoMs'] ?? 0);
        group.parent.userData['spiraSlowMoMs'] = Math.max(cur, durationMs);
      }
    },
  });

  const combinedListener: BeatListener = {
    open: (actorId, kind, lead, abilityId) => {
      partySkin.listener.open?.(actorId, kind, lead, abilityId);
      customModels.get(actorId)?.noteAction(kind);
    },
    windup: (actorId, kind, lead, abilityId) => partySkin.listener.windup?.(actorId, kind, lead, abilityId) ?? 0,
    impact: (actorId, targetId, heavy) => {
      partySkin.listener.impact?.(actorId, targetId, heavy);
    },
    close: (actorId) => {
      partySkin.listener.close?.(actorId);
    },
  };

  const windupIds = new Set<string>([...spec.bosses.map((b) => b.id), 'valefor', 'ifrit', 'ixion', 'shiva', 'bahamut', 'anima']);
  const summonedAeonIds = new Set<string>(['valefor', 'ifrit', 'ixion', 'shiva', 'bahamut', 'anima']);
  const activeSummonedAeons = new Set<string>();
  const seenSummonedAeons = new Set<string>();
  const activeOverdriveAuraIds = new Set<string>();
  const seenOverdriveAuraIds = new Set<string>();
  const isEvraeStage = spec.key === 'evrae-3d' || spec.theme === 'fahrenheit';
  const evraeBaseLiftY = spec.bosses.find((b) => b.id === 'evrae')?.liftY ?? EVRAE_RANGE_POSES.close.pos[1];
  let evraeRangeBlend = 0;
  let evraeRangePrimed = false;
  const shotDirector = tapDirector(camDirector.shotDirector, combinedListener, windupIds);

  const colorTmp = new Color();
  let clock = 0;

  const shadowPosTmp = new Vector3();

  const updateCustomActors = (dt: number): void => {
    const scene = group.parent;
    if (!scene) return;
    shadows.beginFrame();
    seenSummonedAeons.clear();
    for (const child of scene.children) {
      if (!(child instanceof PaintedActor)) continue;
      const id = child.name;

      // Ground every live visible 3D fighter with a soft height-reactive contact shadow
      const childAlpha = child.visible ? child.alpha * (1 - Math.min(1, Math.max(0, Number.isFinite(child.dissolveLevel) ? child.dissolveLevel : 0))) : 0;
      if (childAlpha > 0.05 && child.lifeState !== 'down' && !hiddenOnlyIds.has(id)) {
        child.getWorldPosition(shadowPosTmp);
        const bossSpec = spec.bosses.find((b) => b.id === id);
        const liftOffset = bossSpec?.liftY ?? 0;
        const innerY = Math.max(0, internalsOf(child)?.inner.position.y ?? 0);
        const radius = bossSpec ? Math.min(2.1, Math.max(0.85, bossSpec.height * 0.4)) : customModels.has(id) ? 1.35 : 0.68;
        shadows.sync(id, shadowPosTmp.x, shadowPosTmp.y + innerY + liftOffset, shadowPosTmp.z, radius, childAlpha);

        // Spawn a crisp Fayth Summoning Glyph + luminous spirit burst the first frame a summoned Aeon materializes
        if (summonedAeonIds.has(id) && !bossIdSet.has(id)) {
          seenSummonedAeons.add(id);
          if (!activeSummonedAeons.has(id)) {
            activeSummonedAeons.add(id);
            const aeonPos: [number, number, number] = [shadowPosTmp.x, shadowPosTmp.y, shadowPosTmp.z];
            glyphs.spawnCastGlyph(aeonPos, 'summon', 1.45);
            vfx.spawn('holy', aeonPos, 1.25);
            worldActionLight.color.setHex(0xffe494);
            worldActionLight.position.set(aeonPos[0], aeonPos[1] + 2.2, aeonPos[2]);
            worldLightEnergy = Math.max(worldLightEnergy, 5.5);
          }
        }
      }

      if (hiddenOnlyIds.has(id)) {
        hidePaintedFigure(child);
        const core = spiritCores.get(id);
        if (core) {
          const existing = boundCores.get(id);
          if (!existing || existing.actor !== child) {
            const parts = internalsOf(child);
            if (parts) {
              parts.inner.add(core.root);
              boundCores.set(id, { actor: child, core });
            }
          }
          core.root.visible = child.visible && child.lifeState !== 'down' && child.alpha > 0.05;
          core.update(clock);
        } else {
          // Untargetable off-deck helper actors (e.g. Cid piloting the Fahrenheit): never render on deck
          child.visible = false;
        }
        continue;
      }

      const model = customModels.get(id);
      if (!model) continue;
      const existing = boundCustom.get(id);
      if (!existing || existing.actor !== child) {
        const parts = internalsOf(child);
        if (!parts) continue;
        child.setInterimYaw(0);
        hidePaintedFigure(child);
        model.root.removeFromParent();
        parts.inner.add(model.root);
        boundCustom.set(id, { actor: child, model, parts });
      }
      const b = boundCustom.get(id);
      if (!b) continue;
      if (isEvraeStage && id === 'evrae') {
        const rangeTarget = resolveEvraeRangeTarget(scene.userData['spiraAirshipRange']);
        const desiredBlend = rangeTarget.range === 'far' ? 1 : 0;
        if (!evraeRangePrimed) {
          evraeRangeBlend = desiredBlend;
          evraeRangePrimed = true;
        } else {
          evraeRangeBlend += (desiredBlend - evraeRangeBlend) * (1 - Math.exp(-Math.max(0, dt) * 2.8));
          if (Math.abs(desiredBlend - evraeRangeBlend) < 0.001) evraeRangeBlend = desiredBlend;
        }
        const swoop = computeEvraeSwoopPose(evraeRangeBlend, evraeBaseLiftY);
        child.position.set(swoop.actorPos[0], swoop.actorPos[1], swoop.actorPos[2]);
        b.model.root.scale.setScalar(swoop.scale);
        b.model.root.rotation.z = swoop.bankZ;
        if (bossPortraitFill) {
          bossPortraitFill.position.set(swoop.worldPos[0] - 0.85, swoop.worldPos[1] + 2.65, swoop.worldPos[2] + 2.3);
        }
      }
      const dissolve = Number.isFinite(child.dissolveLevel) ? Math.min(1, Math.max(0, child.dissolveLevel)) : 0;
      const down = child.lifeState === 'down';
      if (bossIdSet.has(id) && child.alpha > 0.5 && dissolve < 0.05) {
        bossShownIds.add(id);
      }
      if (bossIdSet.has(id) && (down || (bossShownIds.has(id) && dissolve > 0.08)) && !sentBossIds.has(id)) {
        triggerSendingDissolve(id, false);
      }

      const sendState = bossDissolveState.get(id);
      let sendingShimmer = 0;
      let sendingAlphaMult = 1;
      if (sendState) {
        sendState.age += dt;
        const sp = Math.min(1, sendState.age / SENDING_DISSOLVE_DURATION);
        sendingShimmer = Math.sin(sp * Math.PI);
        if (sendState.preview) {
          sendingAlphaMult = 1 - sendingShimmer * 0.38;
          if (sendState.age >= SENDING_DISSOLVE_DURATION) {
            bossDissolveState.delete(id);
          }
        } else {
          sendingAlphaMult = Math.max(0, 1 - Math.max(0, (sp - 0.14) / 0.86));
        }
      }

      const alpha = child.visible ? child.alpha * (1 - dissolve) * sendingAlphaMult : 0;
      b.model.root.visible = alpha > 0.002;
      const u = b.parts.u;
      colorTmp.copy(u.tint.value);
      b.model.applyChannels(colorTmp, u.brightness.value, u.flashColor.value, u.flashAmount.value, alpha, sendingShimmer, clock);
      const pose = child.lifeState === 'hurt' ? 'hurt' : child.pose;
      b.model.notePose(pose, down);
      const still = (child as unknown as { still?: () => boolean }).still?.() === true;
      b.model.update(dt, still);
    }

    // Reset summoned-Aeon tracking when an Aeon is dismissed or KO'd so a subsequent summon triggers fresh FX
    for (const aeonId of activeSummonedAeons) {
      if (!seenSummonedAeons.has(aeonId)) {
        activeSummonedAeons.delete(aeonId);
      }
    }

    // Synchronize subtle persistent 2026 3D volumetric status auras on all live actors
    const statusPriority: readonly SpiraStatusAuraKind[] = [
      'zombie',
      'darkness',
      'poison',
      'silence',
      'haste',
      'protect',
      'shell',
      'regen',
    ];
    const liveStatuses = scene.userData['spiraStatuses'] as Record<string, readonly string[]> | undefined;
    const rawOdReady = scene.userData['spiraOverdriveReady'];
    const odReadySet: ReadonlySet<string> =
      rawOdReady instanceof Set
        ? (rawOdReady as ReadonlySet<string>)
        : Array.isArray(rawOdReady)
          ? new Set(rawOdReady.filter((x): x is string => typeof x === 'string'))
          : new Set<string>();
    seenOverdriveAuraIds.clear();
    for (const child of scene.children) {
      if (!(child instanceof PaintedActor)) continue;
      if (hiddenOnlyIds.has(child.name) || child.lifeState === 'down' || !child.visible || child.alpha < 0.05) {
        vfx.syncStatusAura(child.name, null, null);
        if (activeOverdriveAuraIds.has(child.name)) {
          vfx.syncOverdriveAura(child.name, null);
          activeOverdriveAuraIds.delete(child.name);
        }
        continue;
      }
      child.getWorldPosition(shadowPosTmp);
      const actorStatuses = liveStatuses?.[child.name];
      const checker = (child as unknown as { hasStatus?: (s: string) => boolean }).hasStatus;
      let found: SpiraStatusAuraKind | null = null;
      if (actorStatuses && actorStatuses.length > 0) {
        found =
          statusPriority.find((st) => actorStatuses.includes(st) || (st === 'darkness' && actorStatuses.includes('blind'))) ??
          null;
      } else if (checker) {
        found =
          statusPriority.find((st) => checker.call(child, st) || (st === 'darkness' && checker.call(child, 'blind'))) ??
          null;
      }
      if (found) {
        vfx.syncStatusAura(child.name, [shadowPosTmp.x, shadowPosTmp.y, shadowPosTmp.z], found);
      } else {
        vfx.syncStatusAura(child.name, null, null);
      }

      if (odReadySet.has(child.name)) {
        vfx.syncOverdriveAura(child.name, [shadowPosTmp.x, shadowPosTmp.y, shadowPosTmp.z]);
        seenOverdriveAuraIds.add(child.name);
        activeOverdriveAuraIds.add(child.name);
      } else if (activeOverdriveAuraIds.has(child.name)) {
        vfx.syncOverdriveAura(child.name, null);
        activeOverdriveAuraIds.delete(child.name);
      }
    }
    for (const staleId of activeOverdriveAuraIds) {
      if (!seenOverdriveAuraIds.has(staleId)) {
        vfx.syncOverdriveAura(staleId, null);
        activeOverdriveAuraIds.delete(staleId);
      }
    }
    shadows.endFrame();
  };

  const benchSlots: Spot[] = [
    [-11.8, 0, 2.2],
    [-12.8, 0, 0.8],
    [-13.8, 0, -0.6],
    [-14.8, 0, -2.0],
  ];

  const rigs = Object.fromEntries(
    Object.entries(spec.rigs).map(([k, r]) => [k, { position: [...(r.position as number[])] as [number, number, number], lookAt: [...(r.lookAt as number[])] as [number, number, number], ...(r.fov !== undefined ? { fov: r.fov } : {}), ...(r.sway !== undefined ? { sway: r.sway } : {}) }]),
  ) as SceneBuild['rigs'];

  const rawPalette: ScenePalette = spec.paletteOverrides ? { ...SPIRA_3D_PALETTE, ...spec.paletteOverrides } : { ...SPIRA_3D_PALETTE };
  const calibratedPalette: ScenePalette =
    stageBiome === 'dreams-end'
      ? {
          ...rawPalette,
          exposure: Math.min(rawPalette.exposure ?? 0.96, 0.95),
          bloomThreshold: Math.max(rawPalette.bloomThreshold ?? 1.20, 1.20),
          bloomStrength: Math.min(rawPalette.bloomStrength ?? 0.14, 0.14),
          anamorphic: Math.min(rawPalette.anamorphic ?? 0.14, 0.14),
          ...(rawPalette.sunGlow ? { sunGlow: [rawPalette.sunGlow[0], rawPalette.sunGlow[1], Math.min(rawPalette.sunGlow[2], 0.018)] as [number, number, number] } : {}),
        }
      : stageBiome === 'gagazet'
        ? {
            ...rawPalette,
            exposure: Math.min(rawPalette.exposure ?? 1.00, 1.00),
            bloomThreshold: Math.max(rawPalette.bloomThreshold ?? 1.18, 1.18),
            bloomStrength: Math.min(rawPalette.bloomStrength ?? 0.15, 0.15),
            anamorphic: Math.min(rawPalette.anamorphic ?? 0.14, 0.14),
            ...(rawPalette.sunGlow ? { sunGlow: [rawPalette.sunGlow[0], rawPalette.sunGlow[1], Math.min(rawPalette.sunGlow[2], 0.020)] as [number, number, number] } : {}),
          }
        : rawPalette;

  return {
    group,
    backdrop,
    lights,
    particles: [],
    rigs,
    partySlots: [...spec.partySlots, ...benchSlots].map((s) => new Vector3(s[0], s[1], s[2])),
    enemySlots: spec.enemySlots.map((s) => new Vector3(s[0], s[1], s[2])),
    partyHeight: 1.75,
    enemyHeight: spec.bosses[0]?.height ?? 4.2,
    holdParty: true,
    noRigs: true,
    ...(spec.enemySpots ? { enemySpots: { ...spec.enemySpots } } : {}),
    ...(spec.figureHeights ? { figureHeights: { ...spec.figureHeights } } : {}),
    shotDirector,
    palette: calibratedPalette,
    ownGrade: true,
    bindCamera(c: BattleCamera | null): void {
      camDirector.bind(c);
    },
    triggerSendingDissolve(bossId?: string): boolean {
      return triggerSendingDissolve(bossId, true);
    },
    update(dt: number): void {
      if (!markedBattleRoot && typeof document !== 'undefined') {
        markedBattleRoot = document.querySelector<HTMLElement>('.screen.battle-screen');
        markedBattleRoot?.classList.add('screen--spira3d');
      }
      clock += dt;
      updateSpiraStageTime(clock);
      updateBrotherhoodWater(clock);
      skyDome.update(clock);
      modularArena?.update(clock, dt);
      livingWorld.update(clock, dt);
      if (stageRoot && spec.theme === 'fahrenheit') {
        // Gentle buoyant airship flight swell while cruising above the cloud sea
        stageRoot.position.y = stageBaseY + Math.sin(clock * 0.95) * 0.04;
        stageRoot.rotation.z = Math.sin(clock * 0.62) * 0.0038;
      }
      lights.update(dt);
      if (worldLightEnergy > 0.02 || worldEclipse > 0.005) {
        worldLightEnergy *= Math.exp(-dt * 4.2);
        worldEclipse *= Math.exp(-dt * 2.1);
        worldActionLight.intensity = worldLightEnergy;
        const dim = 1 - Math.min(0.62, worldEclipse);
        key.intensity = baseKeyIntensity * dim;
        hemi.intensity = baseHemiIntensity * (0.45 + 0.55 * dim);
      } else if (worldActionLight.intensity > 0 || key.intensity !== baseKeyIntensity) {
        worldActionLight.intensity = 0;
        key.intensity = baseKeyIntensity;
        hemi.intensity = baseHemiIntensity;
      }
      // Dynamic Boss Crisis atmosphere evolution: pyreflies accelerate & glow while arena rim intensifies
      const targetCrisis = Math.max(0, Math.min(1, Number(group.parent?.userData['spiraBossCrisis'] ?? 0)));
      crisisBlend += (targetCrisis - crisisBlend) * (1 - Math.exp(-dt * 2.4));
      pyreflies.setIntensity(1 + crisisBlend * 1.15, 1 + crisisBlend * 0.45);
      rim.intensity = baseRimIntensity * (1 + crisisBlend * 0.55);
      heroRimSpot.intensity = baseHeroRimSpotIntensity * (1 + 0.08 * Math.sin(clock * 1.15) + crisisBlend * 0.28);
      pyreflies.update(clock);
      glyphs.update(dt);
      vfx.update(dt);
      ultimateFx.update(dt);
      camDirector.update(dt);
      partySkin.update(dt);
      updateCustomActors(dt);
    },
    dispose(): void {
      markedBattleRoot?.classList.remove('screen--spira3d');
      markedBattleRoot = null;
      if (typeof window !== 'undefined') {
        const win = window as unknown as { __spiraSendingPreview?: () => boolean };
        if (win.__spiraSendingPreview === previewSendingHook) {
          delete win.__spiraSendingPreview;
        }
      }
      delete group.userData['triggerSendingDissolve'];
      bossShownIds.clear();
      sentBossIds.clear();
      bossDissolveState.clear();
      activeSummonedAeons.clear();
      seenSummonedAeons.clear();
      activeOverdriveAuraIds.clear();
      seenOverdriveAuraIds.clear();
      camDirector.dispose();
      partySkin.dispose();
      for (const m of customModels.values()) m.dispose();
      customModels.clear();
      for (const c of spiritCores.values()) c.dispose();
      spiritCores.clear();
      boundCustom.clear();
      boundCores.clear();
      modularArena?.dispose();
      pbrPlatform?.dispose();
      livingWorld.dispose();
      shadows.dispose();
      glyphs.dispose();
      vfx.dispose();
      ultimateFx.dispose();
      pyreflies.dispose();
      studioEnv.dispose();
      skyDome.dispose();
      key.dispose();
      rim.dispose();
      fill.dispose();
      hemi.dispose();
      heroRimSpot.dispose();
      bossPortraitFill?.dispose();
      worldActionLight.dispose();
      lights.dispose();
      backdrop.dispose();
      stageRoot?.removeFromParent();
      group.removeFromParent();
      group.clear();
    },
  };
}
