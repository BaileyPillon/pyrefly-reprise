/**
 * Living 3D Spira Title Screen Backdrop (Path A — True 3D Spira).
 *
 * Uses the real PBR 3D Frozen Lake Macalania engine (`lake3d/stage.ts` + `lake3d/props.ts`:
 * planar mirror ice Reflector, volumetric aurora curtains, moonlit mountain ring,
 * real 3D Macalania Crystal Temple cathedral, PBR ice crystal clusters, volumetric light
 * shafts, gentle snow) + rising golden/cyan Spira Pyreflies, framed cleanly on the right
 * half so the minimalist metallic-gold `Echoes of Spira` wordmark and menu shine on the left.
 */

import { Color, Fog, PerspectiveCamera, Scene, Vector2, Vector3 } from 'three';
import { buildLakeStage, type LakeStage } from '../lake3d/stage.ts';
import { loadProps, type Props } from '../lake3d/props.ts';
import { LOOK } from '../lake3d/look.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';

export class TitleBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(36, 16 / 9, 0.2, 500);
  private readonly stage: LakeStage;
  private readonly pyreflies: SpiraPyreflies;
  private props: Props | null = null;
  private disposed = false;
  private readonly pointer = new Vector2(0, 0);
  private readonly smoothPointer = new Vector2(0, 0);
  private readonly baseCam = new Vector3(-9.5, 2.35, 13.5);
  private readonly baseLook = new Vector3(-16.5, 4.2, -55);
  private clock = 0;

  constructor(lowEffects = false) {
    this.scene.background = new Color(LOOK.background);
    this.scene.fog = new Fog(LOOK.fog.colour, LOOK.fog.near, LOOK.fog.far);

    // 1. Real PBR 3D Frozen Lake Macalania (planar mirror ice, aurora curtains, moon, light shafts, snow)
    this.stage = buildLakeStage({ quality: lowEffects ? 'low' : 'high' });
    // Hide the procedural cyan crystal columns so only the real high-detail PBR Meshy props & Temple frame the mirror lake
    this.stage.crystals.mesh.visible = false;
    this.scene.add(this.stage.group);

    // 2. Real 3D Macalania Crystal Temple cathedral & crystal clusters grounded directly on the frozen lake & shore
    const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    void loadProps({
      base,
      placements: [
        // Hero Macalania Crystal Temple resting solidly on the frozen mirror lake (r < 46 => shoreHeight = 0, zero gap!)
        { prop: 'temple', at: [11.5, -38], scale: 7.4, yaw: -0.24, sink: 0.45 },
        // Distant shoreline snow drifts framing the horizon cleanly
        { prop: 'drift', at: [-26, -54], scale: 11, yaw: 0.6, sink: 2.2 },
        { prop: 'drift', at: [32, -52], scale: 12, yaw: 2.1, sink: 2.4 },
        // Framing PBR ice crystal clusters anchored flush on the mirror ice
        { prop: 'crystals', at: [6.8, -14], scale: 2.6, yaw: 1.4, sink: 0.15 },
        { prop: 'crystals', at: [17.5, -24], scale: 3.6, yaw: 3.2, sink: 0.18 },
        { prop: 'crystals', at: [-5.5, -25], scale: 2.5, yaw: 4.5, sink: 0.15 },
        { prop: 'slabs', at: [4.2, -6.5], scale: 1.3, yaw: 0.8, sink: 0.05 },
        { prop: 'slabs', at: [11.5, -10.5], scale: 1.55, yaw: 2.6, sink: 0.05 },
        { prop: 'reeds', at: [15.5, -16], scale: 2.6, yaw: 1.1, sink: 0.1 },
        { prop: 'reeds', at: [-8.5, -19], scale: 2.3, yaw: 3.5, sink: 0.1 },
      ],
    }).then((p) => {
      if (this.disposed) {
        p.dispose();
        return;
      }
      this.props = p;
      this.scene.add(p.group);
    });

    // 3. Rising Golden & Cyan Spira Pyreflies over the mirror ice
    this.pyreflies = new SpiraPyreflies({
      theme: 'title',
      count: lowEffects ? 95 : 240,
      radius: 24,
      height: 11,
      minY: 0.15,
      center: [4, 0, -16],
      sizeScale: 1.2,
    });
    this.scene.add(this.pyreflies.points);

    // Frame the Macalania Crystal Temple & Aurora on the right while keeping calm reflective ice on the left for the Title & Menu
    this.baseCam.set(-7.5, 2.25, 11.5);
    this.baseLook.set(5.5, 3.8, -42);
    this.camera.position.copy(this.baseCam);
    this.camera.lookAt(this.baseLook);
  }

  setPointer(nx: number, ny: number): void {
    this.pointer.set(Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)));
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, reducedMotion = false): void {
    if (!reducedMotion) {
      this.clock += Math.min(dt, 0.05);
      this.smoothPointer.lerp(this.pointer, 1 - Math.exp(-dt * 3.2));
    }
    this.stage.update(this.clock);
    this.pyreflies.update(this.clock);

    const driftX = reducedMotion ? 0 : Math.sin(this.clock * 0.22) * 0.65;
    const driftY = reducedMotion ? 0 : Math.cos(this.clock * 0.17) * 0.18;
    this.camera.position.set(
      this.baseCam.x + driftX + this.smoothPointer.x * 1.15,
      this.baseCam.y + driftY - this.smoothPointer.y * 0.35,
      this.baseCam.z,
    );
    this.camera.lookAt(
      this.baseLook.x + this.smoothPointer.x * 1.8,
      this.baseLook.y - this.smoothPointer.y * 0.7,
      this.baseLook.z,
    );
  }

  dispose(): void {
    this.disposed = true;
    this.pyreflies.dispose();
    this.props?.dispose();
    this.props = null;
    this.stage.dispose();
    this.scene.clear();
  }
}
