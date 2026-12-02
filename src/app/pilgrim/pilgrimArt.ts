/**
 * **The Pilgrimage's art** (FFX): each stop resolves to its live 2026 2K vista plate (flagship plate when present, else its biome-matched `models-exp/vistas/*.webp` plate), keeping every Pilgrimage screen aligned with Spira 3D.
 *
 * Game case: FFX only.
 */

import { artUrl } from '../../engine/PaintedArt.ts';
import { spiraAssetUrl } from '../../engine/spira3d/SpiraAssetUrl.ts';
import { buildChapterTiles, type ChapterTile } from '../screens/frontend/chapterGrid.ts';
import { plateArtHtml, spira3dVistaUrl } from '../screens/frontend/chapterPlates.ts';
import { spira3dPortraitUrl } from '../../ui/ffx/portraits.ts';
import type { ChapterId } from '../../data/encounters.ts';

/** Biome mapping from each Pilgrimage stop's chapter to its live 2K Flagship 3D Atlas chapter. */
export const PILGRIM_VISTA_CHAPTER: Readonly<Partial<Record<ChapterId, string>>> = {
  'seymour-anima-macalania': 'wendigo',
  'evrae-airship': 'evrae-airship',
  'yojimbo-cavern': 'yunalesca',
  'seymour-natus': 'seymour-flux',
  'mirror-aeons': 'yunalesca',
  'braskas-final-aeon': 'braskas-final-aeon',
};

let tiles: Map<string, ChapterTile> | null = null;

function tileOf(id: ChapterId): ChapterTile | undefined {
  tiles ??= new Map(buildChapterTiles({ isCleared: () => false }).map((t) => [t.id, t]));
  return tiles.get(id);
}

/** Resolve the Flagship 3D Atlas chapter id driving the live 3D vista & ambience for a Pilgrimage stop. */
export function pilgrimVistaChapter(id: ChapterId): string {
  return PILGRIM_VISTA_CHAPTER[id] ?? id;
}

/** Resolve the 2026 2K vista image URL for a Pilgrimage stop (dedicated flagship plate or biome-matched `models-exp/vistas/*.webp`). */
export function pilgrimVistaUrl(id: ChapterId): string | null {
  const direct = spira3dVistaUrl(id);
  if (direct) return direct;
  const mapped = PILGRIM_VISTA_CHAPTER[id];
  return mapped ? spiraAssetUrl(`models-exp/vistas/${mapped}.webp`) : null;
}

/** The 2026 2K vista plate of a Pilgrimage stop (dedicated flagship plate or biome-matched `models-exp/vistas/*.webp`). */
export function plateHtml(id: ChapterId): string {
  const direct = spira3dVistaUrl(id);
  if (!direct) {
    const mapped = PILGRIM_VISTA_CHAPTER[id];
    if (mapped) {
      const url = spiraAssetUrl(`models-exp/vistas/${mapped}.webp`);
      return `<div class="cs-art cs-art--hero cs-art--spira3d"><img class="cs-art__scene cs-art__vista3d" src="${url}" alt="" style="object-position:50% 45%" draggable="false" onerror="this.remove()"></div>`;
    }
  }
  const tile = tileOf(id);
  if (!tile) return '';
  return plateArtHtml(tile, 'hero', true).replace(/data-lazy-src=/g, 'src=').replace(/ data-lazy-full="[^"]*"/g, '').replace(/<img class="[^"]*cs-art__ph"[^>]*>/g, '');
}

/** The stop's 2026 2K vista as a full-screen wash fallback when WebGL is absent. */
export function washUrl(id: ChapterId): string | null {
  const vista = pilgrimVistaUrl(id);
  if (vista) return vista;
  const key = tileOf(id)?.sceneKey;
  return key ? artUrl(`art/backdrops/${key}.png`) : null;
}

/** A character's 3D studio portrait (falling back to painted portrait). */
export function portraitUrl(id: string): string {
  return spira3dPortraitUrl(id) ?? artUrl(`art/portraits/${id}.png`);
}
