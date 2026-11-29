/**
 * Dev-only 3D Studio Portrait Renderer (`src/engine/spira3d/portraitStudio.ts`).
 * Imported via Vite during local asset generation so Three.js & GLTFLoader resolve cleanly.
 */

import {
  ACESFilmicToneMapping,
  AnimationMixer,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { patchSpiraPbr, SpiraStudioEnv } from './SpiraCharacterLook.ts';
import { computePosedBox } from './Spira3dStage.ts';

export interface StudioPortraitConfig {
  readonly file: string;
  readonly focusY: number;
  readonly zoom: number;
  readonly bg: string;
  readonly rim: number;
  readonly yaw?: number;
  readonly offsetX?: number;
  readonly camYOffset?: number;
  readonly clipName?: string;
}

export async function renderPortraitDataUrl(cfg: StudioPortraitConfig): Promise<string> {
  const res = await fetch(cfg.file);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${cfg.file}`);
  const buf = await res.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buf, '');
  const model = gltf.scene;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setSize(256, 256, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new Scene();
  scene.background = new Color(cfg.bg);
  const studioEnv = new SpiraStudioEnv('studio');
  studioEnv.build(renderer, scene);

  const key = new DirectionalLight(0xfff5e4, 2.9);
  key.position.set(2.5, 4.5, 4.5);
  const fill = new DirectionalLight(0x9bd6ff, 1.45);
  fill.position.set(-3.5, 2.0, 3.0);
  const rim = new DirectionalLight(cfg.rim, 2.6);
  rim.position.set(-1.5, 3.5, -4.0);
  const hemi = new HemisphereLight(0xa4d2ff, 0x221a30, 1.2);
  scene.add(key, fill, rim, hemi);

  if (cfg.clipName !== 'none' && gltf.animations && gltf.animations.length > 0) {
    const picked =
      (cfg.clipName ? gltf.animations.find((a) => a.name.toLowerCase() === cfg.clipName!.toLowerCase()) : undefined) ??
      gltf.animations.find((a) => a.name.toLowerCase().includes('idle')) ??
      gltf.animations[0]!;
    const mixer = new AnimationMixer(model);
    mixer.clipAction(picked).play();
    mixer.update(0.15);
  }

  model.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.every((m) => /cloth_ribbon/i.test(m?.name || ''))) {
      mesh.visible = false;
      return;
    }
    mesh.frustumCulled = false;
    for (const m of mats) {
      const std = m as MeshStandardMaterial;
      if (std.isMeshStandardMaterial) {
        const hasAuthoredPbr = Boolean(std.normalMap || std.roughnessMap || std.metalnessMap || std.emissiveMap);
        std.side = DoubleSide;
        if (hasAuthoredPbr) {
          if (std.emissiveMap) {
            std.emissive.setRGB(1, 1, 1);
            std.emissiveIntensity = Math.max(std.emissiveIntensity || 1.0, 1.35);
          }
        } else {
          std.roughness = Math.min(0.78, Math.max(0.32, std.roughness || 0.62));
          std.metalness = Math.min(0.24, std.metalness || 0.08);
          if (std.map) {
            std.emissive.setRGB(0.24, 0.24, 0.24);
            std.emissiveMap = std.map;
            std.emissiveIntensity = 1.0;
          }
        }
        patchSpiraPbr(std, { biome: 'studio', role: 'boss', skinBoost: /sss|skin|face/i.test(std.name || ''), hasAuthoredPbr });
      }
    }
  });

  const box = computePosedBox(model);
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const h = Math.max(0.1, size.y);
  model.position.set(-center.x, -box.min.y, -center.z);
  model.rotation.y = cfg.yaw ?? 0.24;
  scene.add(model);

  const cam = new PerspectiveCamera(28, 1, 0.02, 500);
  const targetY = h * cfg.focusY;
  const targetX = h * (cfg.offsetX ?? 0);
  const span = Math.max(h * cfg.zoom, Math.min(size.x, h) * 0.34);
  const dist = (span / Math.tan((14 * Math.PI) / 180)) * 0.88;
  cam.position.set(targetX + dist * 0.14, targetY + h * (cfg.camYOffset ?? 0.025), dist);
  cam.lookAt(targetX, targetY, 0);

  renderer.render(scene, cam);
  const url = canvas.toDataURL('image/webp', 0.92);
  studioEnv.dispose();
  renderer.dispose();
  return url;
}
