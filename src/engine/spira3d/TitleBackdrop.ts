/**
 * Living 3D Spira Multi-Vista Title Screen Backdrop (`src/engine/spira3d/TitleBackdrop.ts`).
 *
 * Opens by default on the iconic **Zanarkand Ruins Campfire ("Listen to my story...")**
 * with Tidus's real PBR `brotherhood.glb` & Auron's `katana.glb` illuminated by flickering
 * firelight, and cycles smoothly (via `T` key or clickable vista chip) across 4 live 3D Spira vistas:
 *  1. `zanarkand` — Zanarkand Ruins Campfire (Default)
 *  2. `macalania` — Frozen Lake Macalania Mirror Ice, Aurora & Crystal Temple
 *  3. `fahrenheit` — Sunlit Fahrenheit Airship Foredeck over the Spira Cloud Sea
 *  4. `kilika` — Kilika Bay · The Sending (Moonlit Mirror Bay & Interactive Sending Ritual)
 */

import {
  AnimationMixer,
  Box3,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  FrontSide,
  Group,
  HemisphereLight,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
} from 'three';
import { buildLakeStage, type LakeStage } from '../lake3d/stage.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { loadProps, type Props } from '../lake3d/props.ts';
import { LOOK } from '../lake3d/look.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { computePosedBox, prepareFfxHdStage } from './Spira3dStage.ts';
import { patchSpiraPbr, SpiraStudioEnv } from './SpiraCharacterLook.ts';
import { SpiraLivingWorld } from './SpiraLivingWorld.ts';
import { createSpiraPanoramaCyclorama, loadSpiraPbrPack } from './SpiraPbrTextures.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { updateSpiraStageTime } from './SpiraStageLook.ts';
import { createSpiraSkyDome } from './SpiraSkyDomes.ts';
import { buildZanarkandCampfireVista, type TitleVistaHandle } from './ZanarkandCampfireBackdrop.ts';
import { buildKilikaSendingVista, type SendingVistaHandle } from './SpiraSendingVista.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';

export type TitleVistaId = 'zanarkand' | 'macalania' | 'fahrenheit' | 'kilika';

export const TITLE_VISTAS: readonly TitleVistaId[] = ['zanarkand', 'macalania', 'fahrenheit', 'kilika'];

export type AnyTitleVistaHandle = TitleVistaHandle | SendingVistaHandle;

function buildMacalaniaVista(lowEffects: boolean): TitleVistaHandle {
  const group = new Group();
  group.name = 'title-vista:macalania';
  let disposed = false;
  let props: Props | null = null;
  const castRoots: Object3D[] = [];
  const castMixers: AnimationMixer[] = [];

  const stage: LakeStage = buildLakeStage({ quality: lowEffects ? 'low' : 'high' });
  stage.crystals.mesh.visible = false;

  // Real-time 2048x2048 PCFShadowMap cast shadows on Lake Macalania crystal mirror ice
  stage.key.castShadow = true;
  stage.key.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
  stage.key.shadow.camera.near = 2;
  stage.key.shadow.camera.far = 115;
  stage.key.shadow.camera.left = -16;
  stage.key.shadow.camera.right = 16;
  stage.key.shadow.camera.top = 16;
  stage.key.shadow.camera.bottom = -16;
  stage.key.shadow.bias = -0.0005;
  stage.key.shadow.normalBias = 0.03;
  stage.key.target.position.set(2.0, 0, -4.5);

  // Transparent real-time shadow receiver layered atop the crystal mirror ice (hidden during reflector pass)
  const iceShadowGeo = new CircleGeometry(24, 48);
  const iceShadowMat = new ShadowMaterial({
    color: 0x05142c,
    opacity: 0.34,
    transparent: true,
    depthWrite: false,
    side: FrontSide,
  });
  const iceShadowCatcher = new Mesh(iceShadowGeo, iceShadowMat);
  iceShadowCatcher.name = 'macalania:ice-shadow-catcher';
  iceShadowCatcher.rotation.x = -Math.PI / 2;
  iceShadowCatcher.position.set(2.0, 0.006, -4.5);
  iceShadowCatcher.receiveShadow = true;
  iceShadowCatcher.renderOrder = 2;

  const origIceBefore = stage.ice.mesh.onBeforeRender;
  stage.ice.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    const prevVis = iceShadowCatcher.visible;
    iceShadowCatcher.visible = false;
    origIceBefore.call(stage.ice.mesh, renderer, scene, camera, geometry, material, batch);
    iceShadowCatcher.visible = prevVis;
  };

  group.add(stage.group, stage.key.target, iceShadowCatcher);

  const base = spiraBaseUrl();
  void loadProps({
    base,
    placements: [
      { prop: 'temple', at: [11.5, -38], scale: 7.4, yaw: -0.24, sink: 0.45 },
      { prop: 'drift', at: [-26, -54], scale: 11, yaw: 0.6, sink: 2.2 },
      { prop: 'drift', at: [32, -52], scale: 12, yaw: 2.1, sink: 2.4 },
      { prop: 'crystals', at: [6.8, -14], scale: 2.6, yaw: 1.4, sink: 0.15 },
      { prop: 'crystals', at: [17.5, -24], scale: 3.6, yaw: 3.2, sink: 0.18 },
      { prop: 'crystals', at: [-5.5, -25], scale: 2.5, yaw: 4.5, sink: 0.15 },
      { prop: 'slabs', at: [4.2, -6.5], scale: 1.3, yaw: 0.8, sink: 0.05 },
      { prop: 'slabs', at: [11.5, -10.5], scale: 1.55, yaw: 2.6, sink: 0.05 },
      { prop: 'reeds', at: [15.5, -16], scale: 2.6, yaw: 1.1, sink: 0.1 },
      { prop: 'reeds', at: [-8.5, -19], scale: 2.3, yaw: 3.5, sink: 0.1 },
    ],
  }).then((p) => {
    if (disposed) {
      p.dispose();
      return;
    }
    p.group.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
    });
    props = p;
    group.add(p.group);
  });

  // Living Lake Macalania Moment: Tidus & Yuna standing together on the crystal mirror ice reflected upside down in real time!
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    const mountIceHero = async (id: 'tidus' | 'yuna', x: number, z: number, yaw: number, height: number, phase: number): Promise<void> => {
      const bytes = await fetchGlb(`${base}models-exp/spira-hd/${id}.glb`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const body = gltf.scene;
        body.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          if (mats.every((mat) => /cloth_ribbon/i.test(mat?.name || ''))) {
            m.visible = false;
            return;
          }
          m.frustumCulled = false;
          m.castShadow = true;
          m.receiveShadow = true;
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              std.side = DoubleSide;
              if (std.map) std.map.anisotropy = 8;
              if (std.normalMap) std.normalMap.anisotropy = 8;
              const skinBoost = /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
              patchSpiraPbr(std, { biome: 'macalania', role: 'hero', skinBoost, hasAuthoredPbr: true });
            }
          }
        });
        if (gltf.animations.length > 0) {
          const mx = new AnimationMixer(body);
          const pick =
            gltf.animations.find((c) => /^victory_loop$/i.test(c.name)) ??
            gltf.animations.find((c) => /^idle2$/i.test(c.name)) ??
            gltf.animations.find((c) => /idle/i.test(c.name)) ??
            gltf.animations[0]!;
          const act = mx.clipAction(pick);
          act.setLoop(LoopRepeat, Infinity);
          act.timeScale = 0.56;
          act.play();
          mx.update(phase);
          castMixers.push(mx);
        }
        const box = computePosedBox(body);
        const fit = new Group();
        if (!box.isEmpty()) {
          const sz = box.getSize(new Vector3());
          const ctr = box.getCenter(new Vector3());
          body.position.set(-ctr.x, -box.min.y, -ctr.z);
          fit.scale.setScalar(height / Math.max(sz.y, 0.1));
        }
        fit.add(body);
        const wrap = new Group();
        wrap.name = `macalania-hero:${id}`;
        wrap.position.set(x, 0.01, z);
        wrap.rotation.y = yaw;
        wrap.add(fit);
        group.add(wrap);
        castRoots.push(wrap);
      } catch {
        // Non-fatal cosmetic vista cast
      }
    };
    await Promise.all([
      mountIceHero('tidus', 1.48, -0.68, -0.18, 1.75, 0.3),
      mountIceHero('yuna', 2.32, -0.88, -0.62, 1.61, 1.1),
    ]);
  });

  const pyreflies = new SpiraPyreflies({
    theme: 'title',
    count: lowEffects ? 95 : 240,
    radius: 24,
    height: 11,
    minY: 0.15,
    center: [4, 0, -16],
    sizeScale: 1.2,
  });
  const livingWorld = new SpiraLivingWorld({ theme: 'macalania', lowEffects });
  group.add(pyreflies.points, livingWorld.group);

  let mVortexX = 4;
  let mVortexY = 2.4;
  let mVortexZ = -12;
  let mVortexEnergy = 0;

  return {
    id: 'macalania',
    label: 'Frozen Lake Macalania',
    group,
    fogColor: new Color(LOOK.fog.colour).getHex(),
    fogNear: LOOK.fog.near,
    fogFar: LOOK.fog.far,
    baseCam: new Vector3(-7.5, 2.25, 11.5),
    baseLook: new Vector3(5.5, 3.8, -42),
    orbitPivot: new Vector3(2.4, 1.4, -3.2),
    setPointer(nx: number, ny: number): void {
      mVortexX = 4 + nx * 10;
      mVortexY = 3.2 - ny * 2.8;
      mVortexZ = -14;
      mVortexEnergy = 1;
    },
    update(clock: number, dt: number): void {
      stage.update(clock);
      for (const mx of castMixers) mx.update(dt);
      if (mVortexEnergy > 0.005) mVortexEnergy = Math.max(0, mVortexEnergy - dt * 0.45);
      pyreflies.setVortex(mVortexX, mVortexY, mVortexZ, mVortexEnergy * 0.9);
      pyreflies.update(clock);
      livingWorld.update(clock, dt);
    },
    dispose(): void {
      disposed = true;
      for (const mx of castMixers) mx.stopAllAction();
      castMixers.length = 0;
      for (const r of castRoots) {
        disposeSkeletonsUnder(r);
        r.removeFromParent();
      }
      castRoots.length = 0;
      livingWorld.dispose();
      pyreflies.dispose();
      props?.dispose();
      props = null;
      iceShadowGeo.dispose();
      iceShadowMat.dispose();
      stage.dispose();
      group.removeFromParent();
    },
  };
}

function buildFahrenheitVista(lowEffects: boolean): TitleVistaHandle {
  const group = new Group();
  group.name = 'title-vista:fahrenheit';
  let disposed = false;
  let stageRoot: Object3D | null = null;
  let evraePivot: Group | null = null;
  let evraeMixer: AnimationMixer | null = null;

  const sky = createSpiraSkyDome('fahrenheit-daylight', 260);
  sky.mesh.rotation.y = 1.95;
  // Warm the lower sky-dome horizon/ground bounce to sunlit golden cloud mist so no blue-white void ever peeks below the hull
  (sky.material.uniforms['uHorizon']!.value as Color).setHex(0xd4c8b4);
  // Hide the sky dome's default -Z cloud panorama so our title-camera-aligned `cloudPano` (`yawOffset: 0.66`) renders cleanly without doubling
  if (sky.panorama) sky.panorama.mesh.visible = false;
  const env = new SpiraStudioEnv('fahrenheit');
  const origSky = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origSky.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    if (!env.ready) env.build(renderer, scene, camera);
  };

  // Real 2026 UE5 sunlit Spira cloud-sea & towering cumulus panorama extended cleanly below the downward-tilted Fahrenheit hull
  const cloudPano = createSpiraPanoramaCyclorama('sky-fahrenheit-clouds', {
    radius: 175,
    height: 176,
    arcRadians: 1.62,
    yawOffset: 0.66,
    yOffset: -36,
    exposure: 1.04,
    zenithColor: 0x0a3478,
    groundColor: 0xd4c8b4,
    topFade: 0.18,
    bottomFade: 0.16,
    sideFade: 0.10,
    shimmer: 0.45,
  });

  // Real 1024x1024 riveted titanium Al Bhed deck PBR pack applied to the Fahrenheit foredeck surfaces
  const deckPbrPack = loadSpiraPbrPack('fahrenheit-deck', 6, 6);

  // Real-time 2048x2048 PCFShadowMap sunlight casting Evrae & superstructure shadows onto the Fahrenheit deck
  const key = new DirectionalLight(0xfff4df, 2.38);
  key.position.set(-12, 24, 16);
  key.target.position.set(3.2, 0.5, -6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 75;
  key.shadow.camera.left = -22;
  key.shadow.camera.right = 22;
  key.shadow.camera.top = 22;
  key.shadow.camera.bottom = -22;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.03;

  const rim = new DirectionalLight(0x8be2ff, 1.22);
  rim.position.set(14, 14, -14);
  const hemi = new HemisphereLight(0x99ccff, 0x3a4d62, 0.78);
  const pyreflies = new SpiraPyreflies({
    theme: 'fahrenheit',
    count: lowEffects ? 75 : 160,
    radius: 18,
    height: 9,
    minY: 0.2,
    center: [-2, 0, -2],
    sizeScale: 1.05,
  });
  const livingWorld = new SpiraLivingWorld({ theme: 'fahrenheit', lowEffects });
  group.add(sky.mesh, cloudPano.mesh, key, key.target, rim, hemi, pyreflies.points, livingWorld.group);

  const base = spiraBaseUrl();
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    const loadAirship = async (): Promise<void> => {
      const bytes = await fetchGlb(`${base}models-exp/spira-stages/stage-fahrenheit.glb`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        stageRoot = gltf.scene;
        prepareFfxHdStage(stageRoot, {
          scale: 0.42,
          offset: [2.8, -3.2, -5.5],
          yaw: Math.PI * 0.58,
          flipX: true,
          isFahrenheitDeck: false,
          autoGroundFloor: false,
          hiddenMeshes: [/^FBXASC0490_/, /^FBXASC055_0Shape/],
          emissiveLift: 0.04,
          biome: 'fahrenheit',
        });
        stageRoot.updateMatrixWorld(true);
        const meshBox = new Box3();
        const meshSize = new Vector3();
        stageRoot.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh || !m.visible) return;
          m.castShadow = true;
          m.receiveShadow = true;
          meshBox.setFromObject(m);
          meshBox.getSize(meshSize);
          const isDeckPlate =
            /deck|floor|plate|walk|hull/i.test(m.name) ||
            (meshSize.y < Math.max(meshSize.x, meshSize.z) * 0.44 && Math.max(meshSize.x, meshSize.z) > 2.5);
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (!std?.isMeshStandardMaterial) continue;
            // Apply real 1024x1024 `pbr-fahrenheit-deck` riveted titanium normal & roughness relief
            if (isDeckPlate) {
              std.map = deckPbrPack.map;
              std.color.setHex(0xd4dde6);
              std.metalness = 0.56;
              std.roughness = 0.74;
              std.envMapIntensity = 0.68;
            } else {
              std.metalness = Math.max(std.metalness, 0.34);
              std.roughness = Math.min(std.roughness, 0.82);
            }
            std.normalMap = deckPbrPack.normalMap;
            std.normalScale.set(isDeckPlate ? 1.32 : 0.78, isDeckPlate ? 1.32 : 0.78);
            std.roughnessMap = deckPbrPack.roughnessMap;
            std.needsUpdate = true;
          }
        });
        group.add(stageRoot);
      } catch {
        // Optional airship deck load
      }
    };

    // Living Cloud Sea Guardian: Evrae soaring & wheeling live above the Fahrenheit in real 3D!
    const loadEvrae = async (): Promise<void> => {
      const bytes = await fetchGlb(`${base}models-exp/spira-pbr/evrae.glb`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const body = gltf.scene;
        body.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.frustumCulled = false;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              std.side = DoubleSide;
              if (std.map) std.map.anisotropy = 8;
              if (std.normalMap) std.normalMap.anisotropy = 8;
              const skinBoost = /(?:^|[^a-z])(?:sss|skin|face|flesh)(?:[^a-z]|$)/i.test(std.name || '');
              patchSpiraPbr(std, { biome: 'fahrenheit', role: 'boss', skinBoost, hasAuthoredPbr: true });
            }
          }
        });
        if (gltf.animations.length > 0) {
          evraeMixer = new AnimationMixer(body);
          const pick = gltf.animations.find((c) => /idle|fly/i.test(c.name)) ?? gltf.animations[0]!;
          const act = evraeMixer.clipAction(pick);
          act.setLoop(LoopRepeat, Infinity);
          act.timeScale = 0.85;
          act.play();
          evraeMixer.update(0.2);
        }
        const box = computePosedBox(body);
        const fit = new Group();
        if (!box.isEmpty()) {
          const sz = box.getSize(new Vector3());
          const ctr = box.getCenter(new Vector3());
          body.position.set(-ctr.x, -ctr.y, -ctr.z);
          fit.scale.setScalar(6.2 / Math.max(sz.y, 0.1));
        }
        fit.add(body);
        evraePivot = new Group();
        evraePivot.name = 'fahrenheit-hero:evrae';
        evraePivot.position.set(6.5, 6.2, -9.5);
        evraePivot.add(fit);
        group.add(evraePivot);
      } catch {
        // Optional cosmetic soaring Evrae
      }
    };

    await Promise.all([loadAirship(), loadEvrae()]);
  });

  return {
    id: 'fahrenheit',
    label: 'The Fahrenheit · Cloud Sea',
    group,
    fogColor: 0x5c96cc,
    fogNear: 68,
    fogFar: 250,
    baseCam: new Vector3(17.5, 8.8, 17.5),
    baseLook: new Vector3(-0.5, 1.6, -5.5),
    orbitPivot: new Vector3(1.5, 1.5, -5.5),
    update(clock: number, dt: number): void {
      updateSpiraStageTime(clock);
      sky.update(clock);
      cloudPano.update(clock);
      pyreflies.update(clock);
      livingWorld.update(clock, dt);
      evraeMixer?.update(dt);
      if (stageRoot) {
        stageRoot.position.y = -3.2 + Math.sin(clock * 0.9) * 0.10;
        stageRoot.rotation.z = Math.sin(clock * 0.58) * 0.009;
      }
      if (evraePivot) {
        // Graceful aerial figure-8 soaring cleanly framed above the sunlit Fahrenheit foredeck
        const t = clock * 0.34;
        const x = 4.6 + Math.sin(t) * 5.4;
        const z = -9.2 + Math.sin(t * 2.0) * 3.0;
        const y = 5.9 + Math.cos(t * 1.4) * 1.15;
        const dx = Math.cos(t) * 5.4;
        const dz = Math.cos(t * 2.0) * 6.0;
        evraePivot.position.set(x, y, z);
        evraePivot.rotation.y = Math.atan2(dx, dz) + Math.PI * 0.12;
        evraePivot.rotation.z = -Math.cos(t) * 0.22;
      }
    },
    dispose(): void {
      disposed = true;
      evraeMixer?.stopAllAction();
      evraeMixer = null;
      if (evraePivot) {
        disposeSkeletonsUnder(evraePivot);
        evraePivot.removeFromParent();
        evraePivot = null;
      }
      stageRoot?.removeFromParent();
      stageRoot = null;
      livingWorld.dispose();
      pyreflies.dispose();
      env.dispose();
      cloudPano.dispose();
      deckPbrPack.dispose();
      sky.dispose();
      key.dispose();
      rim.dispose();
      hemi.dispose();
      group.removeFromParent();
    },
  };
}

export class TitleBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(36, 16 / 9, 0.2, 500);
  private vista: AnyTitleVistaHandle;
  private readonly pointer = new Vector2(0, 0);
  private readonly smoothPointer = new Vector2(0, 0);
  private orbitYaw = 0;
  private orbitPitch = 0;
  private targetOrbitYaw = 0;
  private targetOrbitPitch = 0;
  private dragging = false;
  private cinemaMode = false;
  private cinemaBlend = 0;
  private clock = 0;
  private pendingNextVista: TitleVistaId | null = null;
  private disposed = false;

  constructor(private readonly lowEffects = false, initialVista: TitleVistaId = 'zanarkand') {
    this.scene.userData['titleBackdrop'] = this;
    this.vista = this.createVista(initialVista);
    this.mountVista(this.vista);
  }

  get vistaId(): TitleVistaId {
    return this.vista.id;
  }

  get vistaLabel(): string {
    return this.vista.label;
  }

  isSendingVista(): boolean {
    return this.vista.id === 'kilika';
  }

  triggerSendingPulse(ndcX?: number, ndcY?: number): void {
    if (this.disposed || this.vista.id !== 'kilika') return;
    (this.vista as SendingVistaHandle).triggerSendingPulse(ndcX, ndcY);
  }

  private createVista(id: TitleVistaId): AnyTitleVistaHandle {
    if (id === 'macalania') return buildMacalaniaVista(this.lowEffects);
    if (id === 'fahrenheit') return buildFahrenheitVista(this.lowEffects);
    if (id === 'kilika') return buildKilikaSendingVista(this.lowEffects);
    return buildZanarkandCampfireVista(this.lowEffects);
  }

  private mountVista(v: AnyTitleVistaHandle): void {
    this.scene.background = new Color(v.fogColor);
    this.scene.fog = new Fog(v.fogColor, v.fogNear, v.fogFar);
    this.scene.add(v.group);
    this.camera.position.copy(v.baseCam);
    this.camera.lookAt(v.baseLook);
  }

  /** Queue a specific target vista for the next `cycleVista()` pass (lets TitleScreen apply matching palette). */
  requestVista(id: TitleVistaId): void {
    this.pendingNextVista = id;
  }

  /** Cycle cleanly to the next live 3D Spira vista (Zanarkand -> Macalania -> Fahrenheit -> Kilika Bay). */
  cycleVista(): TitleVistaId {
    const requested = this.pendingNextVista;
    this.pendingNextVista = null;
    if (requested) {
      this.setVista(requested);
      return this.vista.id;
    }
    const idx = TITLE_VISTAS.indexOf(this.vista.id);
    const next = TITLE_VISTAS[(idx + 1) % TITLE_VISTAS.length]!;
    this.setVista(next);
    return next;
  }

  setVista(id: TitleVistaId): void {
    if (this.disposed || this.vista.id === id) return;
    this.vista.dispose();
    this.vista = this.createVista(id);
    this.mountVista(this.vista);
  }

  setPointer(nx: number, ny: number): void {
    const cx = Math.max(-1, Math.min(1, nx));
    const cy = Math.max(-1, Math.min(1, ny));
    this.pointer.set(cx, cy);
    this.vista.setPointer?.(cx, cy);
  }

  /** Interactive click-drag orbit around the live 3D Spira vista. */
  setDragging(active: boolean): void {
    this.dragging = active;
  }

  addOrbitDelta(dyaw: number, dpitch: number): void {
    this.targetOrbitYaw = Math.max(-1.05, Math.min(1.05, this.targetOrbitYaw + dyaw));
    this.targetOrbitPitch = Math.max(-0.26, Math.min(0.32, this.targetOrbitPitch + dpitch));
  }

  /** Toggle borderless 3D Cinema View (smooth orbital hero sweep + center framing). */
  setCinemaMode(on: boolean): void {
    this.cinemaMode = on;
    if (!on) {
      this.targetOrbitYaw = 0;
      this.targetOrbitPitch = 0;
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Widen FOV gracefully on portrait mobile (390x844) so campfire, Brotherhood & Blitzball Stadium stay framed!
    this.camera.fov = aspect < 0.85 ? 48 : 36;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (!reducedMotion) {
      this.clock += step;
      this.smoothPointer.lerp(this.pointer, 1 - Math.exp(-step * 3.2));
      if (!this.dragging && !this.cinemaMode) {
        const decay = Math.exp(-step * 2.2);
        this.targetOrbitYaw *= decay;
        this.targetOrbitPitch *= decay;
      }
      const orbitSmooth = 1 - Math.exp(-step * 5.2);
      this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * orbitSmooth;
      this.orbitPitch += (this.targetOrbitPitch - this.orbitPitch) * orbitSmooth;
      this.cinemaBlend += ((this.cinemaMode ? 1 : 0) - this.cinemaBlend) * (1 - Math.exp(-step * 3.0));
    }
    this.vista.update(this.clock, reducedMotion ? 0 : step);

    const portraitShift =
      this.camera.aspect < 0.85
        ? this.vista.id === 'zanarkand'
          ? 1.05
          : this.vista.id === 'kilika'
            ? 0.55
            : 0
        : 0;
    const driftX = reducedMotion ? 0 : Math.sin(this.clock * 0.22) * 0.42;
    const driftY = reducedMotion ? 0 : Math.cos(this.clock * 0.17) * 0.14;
    const autoCinemaYaw = !reducedMotion && this.cinemaBlend > 0.01 ? Math.sin(this.clock * 0.24) * 0.36 * this.cinemaBlend : 0;
    const totalYaw = this.orbitYaw + autoCinemaYaw;
    const totalPitch = this.orbitPitch;

    const basePos = new Vector3(
      this.vista.baseCam.x + driftX + this.smoothPointer.x * 0.85 + portraitShift * 0.6,
      this.vista.baseCam.y + driftY - this.smoothPointer.y * 0.26,
      this.vista.baseCam.z + portraitShift * 0.9,
    );
    const baseTarget = new Vector3(
      this.vista.baseLook.x + this.smoothPointer.x * 1.4 + portraitShift,
      this.vista.baseLook.y - this.smoothPointer.y * 0.55,
      this.vista.baseLook.z,
    );
    const pivot = this.vista.orbitPivot ?? baseTarget;
    if (Math.abs(totalYaw) > 0.001 || Math.abs(totalPitch) > 0.001 || this.cinemaBlend > 0.005) {
      // Orbit smoothly around the campfire / temple pivot, gently framing center in Cinema View!
      const rel = basePos.clone().sub(pivot);
      const cy = Math.cos(totalYaw);
      const sy = Math.sin(totalYaw);
      const rx = rel.x * cy + rel.z * sy;
      const rz = -rel.x * sy + rel.z * cy;
      rel.set(rx, Math.max(0.55, rel.y + totalPitch * 5.2), rz);
      this.camera.position.copy(pivot).add(rel);
      const look = baseTarget.clone().lerp(pivot, 0.52 * this.cinemaBlend + Math.min(0.45, Math.abs(totalYaw) * 0.5));
      this.camera.lookAt(look);
    } else {
      this.camera.position.copy(basePos);
      this.camera.lookAt(baseTarget);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    delete this.scene.userData['titleBackdrop'];
    this.vista.dispose();
    this.scene.clear();
  }
}
