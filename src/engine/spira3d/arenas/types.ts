/**
 * Shared contract & procedural Painterly PBR CanvasTexture generators for the
 * 4 Bespoke Modular 3D Spira Arenas (`src/engine/spira3d/arenas/`).
 *
 * Generates crisp albedo + bump/roughness variation in ~4 ms on startup so every
 * sculpted surface (snow, alpine granite, Al Bhed riveted steel, Zanarkand marble,
 * volcanic obsidian) catches directional key/rim light and spell PointLights richly —
 * zero flat untextured plastic surfaces and ~0 KB network overhead.
 */

import { CanvasTexture, Group, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

export type ModularArenaId = 'gagazet' | 'fahrenheit' | 'zanarkand-dome' | 'dreams-end';

export interface ModularArenaOptions {
  readonly quality?: 'low' | 'high';
}

export interface ModularArenaBuild {
  readonly group: Group;
  update(clock: number, dt: number): void;
  dispose(): void;
}

export interface PbrMapSet {
  readonly map: CanvasTexture;
  readonly bumpMap: CanvasTexture;
  dispose(): void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0;
    s = (Math.imul(s ^ (s >>> 13), 3266489909) ^ (s >>> 16)) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(size = 256): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return { c, ctx: c.getContext('2d') };
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, isColor: boolean): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Packed alpine snow with soft organic drifts and fine frost grain (zero horizontal stripes). */
export function makeSnowPbrMaps(repeat = 5): PbrMapSet {
  const size = 256;
  const { c: colC, ctx: col } = makeCanvas(size);
  const { c: bmpC, ctx: bmp } = makeCanvas(size);
  const rnd = seededRand(101);

  if (col && bmp) {
    col.fillStyle = '#c9ddf0';
    col.fillRect(0, 0, size, size);
    bmp.fillStyle = '#808080';
    bmp.fillRect(0, 0, size, size);

    // Soft organic radial snowdrift patches (tile-friendly)
    for (let i = 0; i < 85; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const rad = 18 + rnd() * 44;
      const bright = rnd() > 0.42;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const cx = x + ox;
          const cy = y + oy;
          if (cx + rad < 0 || cx - rad > size || cy + rad < 0 || cy - rad > size) continue;
          const grad = col.createRadialGradient(cx, cy, 0, cx, cy, rad);
          grad.addColorStop(0, bright ? 'rgba(246, 251, 255, 0.22)' : 'rgba(136, 174, 212, 0.16)');
          grad.addColorStop(1, 'rgba(200, 220, 240, 0)');
          col.fillStyle = grad;
          col.beginPath();
          col.arc(cx, cy, rad, 0, Math.PI * 2);
          col.fill();

          const bGrad = bmp.createRadialGradient(cx, cy, 0, cx, cy, rad);
          bGrad.addColorStop(0, bright ? 'rgba(210, 210, 210, 0.24)' : 'rgba(72, 72, 72, 0.20)');
          bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
          bmp.fillStyle = bGrad;
          bmp.beginPath();
          bmp.arc(cx, cy, rad, 0, Math.PI * 2);
          bmp.fill();
        }
      }
    }

    // Subtle crystalline frost sparkle
    for (let i = 0; i < 1200; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 0.8 + rnd() * 1.8;
      col.fillStyle = rnd() > 0.35 ? 'rgba(255,255,255,0.28)' : 'rgba(150,185,220,0.18)';
      col.fillRect(x, y, r, r);
      const bVal = Math.round(108 + rnd() * 90);
      bmp.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bmp.fillRect(x, y, r, r);
    }
  }

  const map = finalizeTexture(colC, repeat, repeat, true);
  const bumpMap = finalizeTexture(bmpC, repeat, repeat, false);
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/** Carved stone / alpine granite / weathered Zanarkand marble with masonry seams & mottling. */
export function makeStonePbrMaps(baseHex: string, veinHex: string, seamHex: string, repeat = 4, seed = 202): PbrMapSet {
  const size = 256;
  const { c: colC, ctx: col } = makeCanvas(size);
  const { c: bmpC, ctx: bmp } = makeCanvas(size);
  const rnd = seededRand(seed);

  if (col && bmp) {
    col.fillStyle = baseHex;
    col.fillRect(0, 0, size, size);
    bmp.fillStyle = '#888888';
    bmp.fillRect(0, 0, size, size);

    // Painterly mineral blotches
    for (let i = 0; i < 160; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const rad = 6 + rnd() * 26;
      col.fillStyle = veinHex;
      col.globalAlpha = 0.08 + rnd() * 0.14;
      col.beginPath();
      col.arc(x, y, rad, 0, Math.PI * 2);
      col.fill();

      const shade = Math.round(90 + rnd() * 90);
      bmp.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
      bmp.beginPath();
      bmp.arc(x, y, rad, 0, Math.PI * 2);
      bmp.fill();
    }
    col.globalAlpha = 1;

    // Carved block seams
    col.strokeStyle = seamHex;
    col.lineWidth = 2;
    bmp.strokeStyle = '#282828';
    bmp.lineWidth = 3;
    for (let row = 0; row < 4; row++) {
      const y = row * 64;
      col.beginPath();
      col.moveTo(0, y);
      col.lineTo(size, y);
      col.stroke();
      bmp.beginPath();
      bmp.moveTo(0, y);
      bmp.lineTo(size, y);
      bmp.stroke();

      const offset = (row % 2) * 64;
      for (let x = offset; x < size; x += 128) {
        col.beginPath();
        col.moveTo(x, y);
        col.lineTo(x, y + 64);
        col.stroke();
        bmp.beginPath();
        bmp.moveTo(x, y);
        bmp.lineTo(x, y + 64);
        bmp.stroke();
      }
    }
  }

  const map = finalizeTexture(colC, repeat, repeat, true);
  const bumpMap = finalizeTexture(bmpC, repeat, repeat, false);
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/** Al Bhed riveted airship steel deck plating with panel borders, brass bolts & brushed grain. */
export function makeDeckMetalPbrMaps(repeatX = 5, repeatY = 5): PbrMapSet {
  const size = 256;
  const { c: colC, ctx: col } = makeCanvas(size);
  const { c: bmpC, ctx: bmp } = makeCanvas(size);
  const rnd = seededRand(303);

  if (col && bmp) {
    col.fillStyle = '#475666';
    col.fillRect(0, 0, size, size);
    bmp.fillStyle = '#808080';
    bmp.fillRect(0, 0, size, size);

    // Subtle brushed metal streaks
    for (let i = 0; i < 220; i++) {
      const y = rnd() * size;
      col.fillStyle = rnd() > 0.5 ? 'rgba(195,218,238,0.09)' : 'rgba(22,30,42,0.12)';
      col.fillRect(0, y, size, 1 + rnd() * 2);
    }

    // Panel grid seams + bevel highlights
    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        col.strokeStyle = '#202b38';
        col.lineWidth = 2.5;
        col.strokeRect(x + 1, y + 1, step - 2, step - 2);
        col.strokeStyle = 'rgba(180,210,235,0.22)';
        col.lineWidth = 1;
        col.strokeRect(x + 3, y + 3, step - 6, step - 6);

        bmp.strokeStyle = '#202020';
        bmp.lineWidth = 3;
        bmp.strokeRect(x + 1, y + 1, step - 2, step - 2);

        // Corner brass rivets
        for (const rx of [x + 8, x + step - 8]) {
          for (const ry of [y + 8, y + step - 8]) {
            col.fillStyle = '#b9935a';
            col.beginPath();
            col.arc(rx, ry, 2.3, 0, Math.PI * 2);
            col.fill();
            bmp.fillStyle = '#efefef';
            bmp.beginPath();
            bmp.arc(rx, ry, 2.5, 0, Math.PI * 2);
            bmp.fill();
          }
        }
      }
    }
  }

  const map = finalizeTexture(colC, repeatX, repeatY, true);
  const bumpMap = finalizeTexture(bmpC, repeatX, repeatY, false);
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

export function disposeTextures(list: readonly Texture[]): void {
  for (const t of list) t.dispose();
}
