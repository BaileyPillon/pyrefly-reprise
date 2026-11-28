/**
 * Soft Grounded 3D Contact Shadows for Echoes of Spira (`src/engine/spira3d/SpiraContactShadows.ts`).
 *
 * Ensures EVERY 3D party hero, Aeon, and boss feels physically grounded on snow,
 * riveted steel decks, planar water mirrors, and wet obsidian — zero floating feet!
 * Dynamically softens and widens slightly whenever a fighter leaps (sprint hop, backflip)
 * or hovers (Evrae above the Fahrenheit prow, Yunalesca floating above water).
 */

import { CanvasTexture, CircleGeometry, Group, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';

function makeContactShadowTexture(): CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.48);
    g.addColorStop(0.0, 'rgba(4, 8, 18, 0.72)');
    g.addColorStop(0.38, 'rgba(6, 12, 24, 0.46)');
    g.addColorStop(0.72, 'rgba(6, 12, 24, 0.16)');
    g.addColorStop(1.0, 'rgba(6, 12, 24, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

interface ShadowSlot {
  readonly mesh: Mesh;
  readonly mat: MeshBasicMaterial;
  readonly baseRadius: number;
  seen: boolean;
}

export class SpiraContactShadows {
  readonly group = new Group();
  private readonly tex: CanvasTexture;
  private readonly geo: CircleGeometry;
  private readonly slots = new Map<string, ShadowSlot>();
  private disposed = false;

  constructor(private readonly floorY = 0.014, private readonly opacityScale = 1.0) {
    this.group.name = 'spira-contact-shadows';
    this.tex = makeContactShadowTexture();
    this.geo = new CircleGeometry(1, 28);
    this.geo.rotateX(-Math.PI / 2);
  }

  /** Begin a frame sync pass (call before updating active fighters, then `endFrame()`). */
  beginFrame(): void {
    for (const s of this.slots.values()) s.seen = false;
  }

  /** Position & height-scale a soft contact shadow under `id` at world `(x, y, z)`. */
  sync(id: string, x: number, y: number, z: number, radius: number, alpha = 1.0): void {
    if (this.disposed) return;
    let slot = this.slots.get(id);
    if (!slot) {
      const mat = new MeshBasicMaterial({
        map: this.tex,
        transparent: true,
        opacity: 0.75 * this.opacityScale,
        depthWrite: false,
      });
      const mesh = new Mesh(this.geo, mat);
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      slot = { mesh, mat, baseRadius: radius, seen: true };
      this.slots.set(id, slot);
    }
    slot.seen = true;
    const lift = Math.max(0, y);
    const spread = 1 + Math.min(0.65, lift * 0.24);
    const fade = Math.max(0.18, 1 / (1 + lift * 0.62)) * Math.max(0, Math.min(1, alpha));
    slot.mesh.visible = fade > 0.03;
    slot.mesh.position.set(x, this.floorY, z);
    slot.mesh.scale.set(radius * spread, 1, radius * spread * 0.88);
    slot.mat.opacity = 0.82 * this.opacityScale * fade;
  }

  /** Hide any shadows whose actors were absent or downed this frame. */
  endFrame(): void {
    for (const s of this.slots.values()) {
      if (!s.seen) s.mesh.visible = false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.slots.values()) {
      s.mat.dispose();
      s.mesh.removeFromParent();
    }
    this.slots.clear();
    this.geo.dispose();
    this.tex.dispose();
    this.group.removeFromParent();
  }
}
