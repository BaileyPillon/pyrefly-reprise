/**
 * **The Pilgrimage's pictures** (prototype, FFX only): each stop's plate is the chapter-select board's own painted plate (the boss on its scene, `app/screens/frontend/chapterPlates.ts`), so nothing here is new art and the
 * run reads as the same game as the board. A plate is built from the chapter's tile, with its images loaded at once (a run screen is a short list, not the board's long rail, so no lazy lane).
 *
 * Game case: FFX only.
 */

import { artUrl } from '../../engine/PaintedArt.ts';
import { buildChapterTiles, type ChapterTile } from '../screens/frontend/chapterGrid.ts';
import { plateArtHtml, spira3dVistaUrl } from '../screens/frontend/chapterPlates.ts';
import { spira3dPortraitUrl } from '../../ui/ffx/portraits.ts';
import type { ChapterId } from '../../data/encounters.ts';

let tiles: Map<string, ChapterTile> | null = null;

function tileOf(id: ChapterId): ChapterTile | undefined {
  tiles ??= new Map(buildChapterTiles({ isCleared: () => false }).map((t) => [t.id, t]));
  return tiles.get(id);
}

/** The 3D vista plate of a flagship chapter (or painted fallback for archive chapters). */
export function plateHtml(id: ChapterId): string {
  const tile = tileOf(id);
  if (!tile) return '';
  return plateArtHtml(tile, 'hero', true).replace(/data-lazy-src=/g, 'src=').replace(/ data-lazy-full="[^"]*"/g, '').replace(/<img class="[^"]*cs-art__ph"[^>]*>/g, '');
}

/** The chapter's 3D vista (or painted scene) as a full-screen wash. */
export function washUrl(id: ChapterId): string | null {
  const vista = spira3dVistaUrl(id);
  if (vista) return vista;
  const key = tileOf(id)?.sceneKey;
  return key ? artUrl(`art/backdrops/${key}.png`) : null;
}

/** A character's 3D studio portrait (falling back to painted portrait). */
export function portraitUrl(id: string): string {
  return spira3dPortraitUrl(id) ?? artUrl(`art/portraits/${id}.png`);
}
