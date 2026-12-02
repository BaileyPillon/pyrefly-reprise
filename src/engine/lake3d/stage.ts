/**
 * **The frozen lake** (the hidden Wendigo chapter's 3D stage; FFX only): the whole world as one object. A disc of mirror ice (`./ice.ts`) in a ring of snowy shore and far mountains (`./shore.ts`), under the aurora and the
 * moon (`./sky.ts`), with falling snow (`./snow.ts`), four volumetric light shafts and a low mist (`./air.ts`), and ice crystals grown in clusters and along the shore (`./crystals.ts`); lit by the cold key, the sky-and-ice
 * hemisphere and the aurora's rim (`./look.ts`). It owns no actors: the stage (`PaintedStage`) puts those in the scene beside it.
 *
 * `update(t)` advances the aurora, the snow, the shafts, the mist and the ice's glitter to absolute time `t`; `epilogue(frame)` sets the ice break (`./epilogue.ts`). `dispose` frees everything it built.
 *
 * Staging, not game data: the sources do not describe the lake's sky or ice beyond the field event (`docs/handoff/ch-wendigo.md`). Needs three.js; no DOM. Game case: FFX only.
 */

import { DirectionalLight, Group, HemisphereLight, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Scene } from 'three';
import { createSpiraPanoramaCyclorama, type SpiraPanoramaHandle } from '../spira3d/SpiraPbrTextures.ts';
import { buildAir, type Air } from './air.ts';
import { buildCrystals, type Crystals } from './crystals.ts';
import { SkyEnvironment } from './env.ts';
import type { EpilogueFrame } from './epilogue.ts';
import { MirrorIce } from './ice.ts';
import { LOOK } from './look.ts';
import { buildShore, type Shore } from './shore.ts';
import { buildSky, type Sky } from './sky.ts';
import { buildSnow, type Snow } from './snow.ts';

/** The white a screen fades to at the end of the break: one quad drawn in clip space over everything, its alpha the only uniform. */
export function buildWhiteout(): { readonly mesh: Mesh; set(white: number): void; dispose(): void } {
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    name: 'lake-whiteout',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { uWhite: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float uWhite; void main() { gl_FragColor = vec4(vec3(1.0), uWhite); }',
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'lake-whiteout';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.visible = false;
  return {
    mesh,
    set(white: number): void {
      material.uniforms['uWhite']!.value = white;
      mesh.visible = white > 0.001;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}

export interface LakeStage {
  readonly group: Group;
  readonly sky: Sky;
  /** Seamless 2K painted Lake Macalania crystal forest & aurora horizon cyclorama behind the lake. */
  readonly panorama: SpiraPanoramaHandle;
  readonly ice: MirrorIce;
  readonly shore: Shore;
  readonly air: Air;
  readonly crystals: Crystals;
  readonly snow: Snow;
  /** The sky's still as the materials' environment (made on the first frame; `./env.ts`). */
  readonly env: SkyEnvironment;
  readonly key: DirectionalLight;
  readonly rim: DirectionalLight;
  readonly hemi: HemisphereLight;
  /** Advance the world to absolute time `t` seconds. */
  update(t: number): void;
  /** Set the ice break's state (the lake's side of it). */
  epilogue(frame: EpilogueFrame): void;
  dispose(): void;
}

export interface StageOptions {
  readonly quality?: 'low' | 'high';
}

/**
 * Smoothly taper down ONLY the far procedural mountain peaks beyond the temple & shore drifts (`r > 118 m`)
 * so zero duplicate procedural horizon hills intrude in front of the 2K UE5 `sky-macalania-aurora` panorama,
 * while keeping every shoreline drift and the Macalania Temple hill (`r <= 114 m`) 100% flush.
 */
function flattenFarHorizonHills(shore: Shore): void {
  const posAttr = shore.mesh.geometry.getAttribute('position');
  if (!posAttr) return;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 118) {
      const t = Math.min(1, (r - 118) / 62);
      const smooth = t * t * (3 - 2 * t);
      const horizonShelf = Math.min(y, 4.8) * (1 - smooth * 0.85);
      posAttr.setY(i, y * (1 - smooth) + horizonShelf * smooth);
    }
  }
  posAttr.needsUpdate = true;
  shore.mesh.geometry.computeVertexNormals();
}

/** Build the lake. */
export function buildLakeStage(opts: StageOptions = {}): LakeStage {
  const quality = opts.quality ?? 'high';
  const group = new Group();
  group.name = 'lake-stage';
  const sky = buildSky();
  const env = new SkyEnvironment(sky.mesh);
  const follow = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch): void => {
    follow.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    if (!env.ready) env.build(renderer, scene as Scene, camera);
  };
  // 2K UE5 Lake Macalania crystal forest, snow peaks & emerald-violet aurora cyclorama
  // positioned well outside the temple (114 m) & shore props, with the painted shoreline tucked
  // cleanly at/below y = 0 so ONLY the glowing crystal forest, jagged snow peaks & aurora
  // rise seamlessly behind the 3D snow shore and reflect cleanly in MirrorIce!
  const panorama = createSpiraPanoramaCyclorama('sky-macalania-aurora', {
    radius: 195,
    height: 160,
    arcRadians: Math.PI * 1.42,
    yawOffset: 0,
    yOffset: 14,
    exposure: 0.94,
    zenithColor: 0x081930,
    groundColor: 0x224c64,
    topFade: 0.24,
    bottomFade: 0.42,
    sideFade: 0.12,
    shimmer: 0.52,
  });
  panorama.mesh.renderOrder = -65;

  const shore = buildShore(quality === 'low' ? 160 : 400, quality === 'low' ? 48 : 108);
  flattenFarHorizonHills(shore);
  const ice = new MirrorIce(quality);
  const air = buildAir();
  const crystals = buildCrystals(LOOK.key.toward);
  const snow = buildSnow(quality === 'low' ? 2600 : undefined);
  const whiteout = buildWhiteout();
  group.add(sky.mesh, panorama.mesh, shore.mesh, ice.mesh, ice.water, ice.shards, crystals.mesh, air.group, snow.points, whiteout.mesh);

  const key = new DirectionalLight(LOOK.key.colour, LOOK.key.intensity);
  key.name = 'lake-key';
  key.position.copy(new Vector3(...LOOK.key.toward).multiplyScalar(60));
  const rim = new DirectionalLight(LOOK.rim.colour, LOOK.rim.intensity);
  rim.name = 'lake-rim';
  rim.position.copy(new Vector3(...LOOK.rim.toward).multiplyScalar(60));
  const hemi = new HemisphereLight(LOOK.hemi.sky, LOOK.hemi.ground, LOOK.hemi.intensity);
  hemi.name = 'lake-hemi';
  group.add(key, rim, hemi);

  return {
    group,
    sky,
    panorama,
    ice,
    shore,
    air,
    crystals,
    snow,
    env,
    key,
    rim,
    hemi,
    update(t: number): void {
      sky.update(t);
      panorama.update(t);
      snow.update(t);
      air.update(t);
      ice.update(t);
    },
    epilogue(frame: EpilogueFrame): void {
      ice.set(frame.ice);
      whiteout.set(frame.white);
    },
    dispose(): void {
      whiteout.dispose();
      env.dispose();
      panorama.mesh.removeFromParent();
      panorama.dispose();
      sky.dispose();
      shore.dispose();
      ice.dispose();
      air.dispose();
      crystals.dispose();
      snow.dispose();
      key.dispose();
      rim.dispose();
      hemi.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
}
