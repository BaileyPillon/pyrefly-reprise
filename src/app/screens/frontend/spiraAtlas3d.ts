/**
 * Path A — Pure 3D Spira Atlas shell helpers extracted from `ChapterSelectScreen.ts`
 * so the board screen stays well under the repo's 400-line house rule.
 */

import { audio } from '../../../audio/index.ts';
import { Atlas3dBackdrop, biomeForAtlasChapter } from '../../../engine/spira3d/Atlas3dBackdrop.ts';
import { specimenIdForChapter } from '../../../engine/spira3d/SpiraBestiaryBackdrop.ts';
import { vault2dEnabled } from '../../../engine/spira3d/SpiraPbrManifest.ts';
import { classic2dForced } from '../../../scenes/spira-flagship-scenes.ts';
import { readSetting } from '../../SaveData.ts';
import type { App } from '../../App.ts';
import type { ScenePalette } from '../../../engine/Renderer.ts';
import { SpiraBestiaryScreen } from '../SpiraBestiaryScreen.ts';
import { SpiraMusicSphere } from '../../../ui/spira/SpiraMusicSphere.ts';
import { FLAGSHIP_3D_SET } from './chapterGrid.ts';

const atlasMusicSpheres = new WeakMap<HTMLElement, SpiraMusicSphere>();
let activeAtlasMusicSphere: SpiraMusicSphere | null = null;
let activeAtlasApp: App | null = null;

function disposeActiveAtlasMusicSphere(): void {
  if (activeAtlasMusicSphere) {
    activeAtlasMusicSphere.dispose();
    activeAtlasMusicSphere = null;
  }
}

function mountAtlasMusicSphere(rail: HTMLElement): void {
  if (typeof document === 'undefined') return;
  const screenRoot = rail.closest<HTMLElement>('.fe-cselect');
  if (!screenRoot) return;
  const triggerBtn = screenRoot.querySelector<HTMLButtonElement>('[data-spira-ms-trigger]');
  if (!triggerBtn) return;

  const existing = atlasMusicSpheres.get(screenRoot);
  if (existing && !existing.isDisposed) return;

  disposeActiveAtlasMusicSphere();
  const sphere = new SpiraMusicSphere({
    hostRoot: screenRoot,
    triggerBtn,
    isBlocked: () =>
      !screenRoot.isConnected ||
      Boolean((activeAtlasApp as { overlayActive?: boolean } | null)?.overlayActive) ||
      document.querySelector('.spira-bestiary') !== null,
  });
  atlasMusicSpheres.set(screenRoot, sphere);
  activeAtlasMusicSphere = sphere;
}

export type AtlasBoardMode = 'flagship' | 'archive';

const ATLAS_3D_PALETTE: ScenePalette = {
  name: 'spira-atlas-3d',
  filmic: true,
  exposure: 1.05,
  saturation: 1.06,
  bloomThreshold: 1.02,
  bloomStrength: 0.28,
  bloomRadius: 0.60,
  vignette: 0.24,
  vignetteRadius: 0.86,
  grain: 0.006,
  tiltMaxBlur: 0,
  anamorphic: 0.22,
  anamorphicTint: [0.78, 0.94, 1.0],
};

export function applyAtlas3dPalette(app: App): void {
  const renderer = (app as { renderer?: { applyPalette?: (p: ScenePalette) => void } } | undefined)?.renderer;
  renderer?.applyPalette?.(ATLAS_3D_PALETTE);
}

/** Open the Interactive 3D Spira Bestiary & Guardian Model Studio overlay above the Atlas. */
export function openSpiraBestiary(app: App, selectedChapterId?: string | null, keyEvent?: KeyboardEvent): boolean {
  if (keyEvent) {
    const tag = (keyEvent.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
  }
  const push = (app as { pushOverlay?: App['pushOverlay']; overlayActive?: boolean } | undefined)?.pushOverlay;
  if (typeof push !== 'function' || app.overlayActive) return false;
  activeAtlasMusicSphere?.close();
  const restoreBiome = selectedChapterId ? biomeForAtlasChapter(selectedChapterId) : audio.spiraAmbience;
  void app.pushOverlay(
    new SpiraBestiaryScreen({
      initialSpecimenId: specimenIdForChapter(selectedChapterId),
      onClose: () => {
        applyAtlas3dPalette(app);
        if (restoreBiome && restoreBiome !== 'silent') {
          audio.setSpiraAmbience?.(restoreBiome);
        }
      },
    }),
  );
  return true;
}

export function resolveInitialAtlasMode(
  hasCustomTiles: boolean,
  hasRenderer: boolean,
  search = typeof location === 'undefined' ? '' : location.search,
): AtlasBoardMode {
  const board = new URLSearchParams(search).get('board');
  const classicRequested = board === 'classic' || (!hasRenderer && board !== 'flagship');
  return hasCustomTiles || classicRequested ? 'archive' : 'flagship';
}

export function mountAtlasBackdrop(
  app: App,
  firstId: string,
  hasCustomTiles: boolean,
  onResize: () => void,
): Atlas3dBackdrop | null {
  activeAtlasApp = app;
  const hasRenderer = Boolean((app as { renderer?: unknown } | undefined)?.renderer);
  if (!hasRenderer || typeof document === 'undefined' || hasCustomTiles) return null;
  const previousBiome = audio.spiraAmbience;
  try {
    const backdrop = new Atlas3dBackdrop(firstId, readSetting('lowEffects') === true);
    backdrop.resize(window.innerWidth || 1280, window.innerHeight || 720);
    applyAtlas3dPalette(app);
    window.addEventListener('resize', onResize, { passive: true });
    const origDispose = backdrop.dispose.bind(backdrop);
    backdrop.dispose = () => {
      disposeActiveAtlasMusicSphere();
      if (activeAtlasApp === app) activeAtlasApp = null;
      const ownedBiome = backdrop.biome;
      origDispose();
      if (audio.spiraAmbience === ownedBiome) {
        audio.setSpiraAmbience?.(previousBiome);
      }
    };
    return backdrop;
  } catch {
    return null;
  }
}

/** Mount a live 3D Spira Sphere Grid & biome sky behind Party Prep on Flagship 3D chapters. */
export function mountPrep3dBackdrop(
  app: App,
  chapterId: string,
  onResize: () => void,
): Atlas3dBackdrop | null {
  const hasRenderer = Boolean((app as { renderer?: unknown } | undefined)?.renderer);
  if (!hasRenderer || typeof document === 'undefined' || !FLAGSHIP_3D_SET.has(chapterId) || classic2dForced()) {
    return null;
  }
  const previousBiome = audio.spiraAmbience;
  try {
    const backdrop = new Atlas3dBackdrop(chapterId, readSetting('lowEffects') === true);
    backdrop.resize(window.innerWidth || 1280, window.innerHeight || 720);
    app.renderer.applyPalette({
      name: 'spira-prep-3d',
      filmic: true,
      exposure: 1.0,
      saturation: 1.04,
      bloomThreshold: 1.05,
      bloomStrength: 0.24,
      bloomRadius: 0.56,
      vignette: 0.26,
      vignetteRadius: 0.85,
      grain: 0.005,
      tiltMaxBlur: 0,
      anamorphic: 0.18,
      anamorphicTint: [0.78, 0.94, 1.0],
    });
    window.addEventListener('resize', onResize, { passive: true });
    const origDispose = backdrop.dispose.bind(backdrop);
    backdrop.dispose = () => {
      const ownedBiome = backdrop.biome;
      origDispose();
      if (audio.spiraAmbience === ownedBiome) {
        audio.setSpiraAmbience?.(previousBiome);
      }
    };
    return backdrop;
  } catch {
    return null;
  }
}

export function atlasHeaderBarHtml(mode: AtlasBoardMode, hasCustomTiles: boolean, search = typeof location === 'undefined' ? '' : location.search): string {
  if (hasCustomTiles) return '';
  const archiveTab = vault2dEnabled(search)
    ? `<button type="button" class="spira-atlas-tab${mode === 'archive' ? ' spira-atlas-tab--active' : ''}" data-action="atlas:archive">Classic Vault (19)</button>`
    : '';
  return `<div class="spira-atlas-bar" role="tablist" aria-label="Encounter roster">
    <button type="button" class="spira-atlas-tab${mode === 'flagship' ? ' spira-atlas-tab--active' : ''}" data-action="atlas:flagship">Spira 3D Atlas (6)</button>
    ${archiveTab}
    <button type="button" class="spira-atlas-tab spira-atlas-tab--pilgrim" data-action="atlas:pilgrimage">★ 3D Pilgrimage</button>
    <button type="button" class="spira-atlas-tab spira-atlas-tab--bestiary" data-action="atlas:bestiary" title="Open 3D Bestiary &amp; Guardian Model Studio (B)">✦ 3D Bestiary</button>
    <button type="button" class="spira-atlas-tab spira-atlas-tab--music" data-spira-ms-trigger title="Open Spira Music Sphere (M)" aria-haspopup="dialog" aria-expanded="false">♪ Music Sphere <span class="spira-ms-key">M</span></button>
  </div>`;
}

export function atlasEyebrowLabel(mode: AtlasBoardMode): string {
  return mode === 'flagship' ? 'Spira 3D Atlas' : 'Chapter select';
}

export function decorateFlagship3dTags(rail: HTMLElement): void {
  for (const card of rail.querySelectorAll<HTMLElement>('.fe-card[data-card]')) {
    const cid = card.dataset['card'] ?? '';
    if (FLAGSHIP_3D_SET.has(cid) && !card.querySelector('.fe-card__ribbon')) {
      const tag = document.createElement('span');
      tag.className = 'spira-3d-tag';
      tag.textContent = '3D';
      card.appendChild(tag);
    }
  }
  mountAtlasMusicSphere(rail);
}
