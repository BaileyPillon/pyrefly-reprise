import {
  bodyHeadCropStyle,
  faceCropStyle,
  refineBodyCropFromAlpha,
  refineBodyCropsIn,
} from '../common/portrait.ts';
import { manifestKnowsAssetNow } from '../../engine/ArtManifest.ts';
import { artUrl } from '../../engine/PaintedArt.ts';
import { spira3dRuntimeEnabled, spiraAssetUrl } from '../../engine/spira3d/SpiraAssetUrl.ts';

/**
 * Art the build-time manifest positively denies — skip the layer rather than
 * request it. `null` (no manifest yet, or a path it does not index) is *not*
 * absent, so nothing here can hide art that is really there.
 * See `docs/handoff/adv-art-manifest.md`.
 */
function knownAbsent(path: string): boolean {
  return manifestKnowsAssetNow(artUrl(path)) === false;
}

/**
 * Portrait chip helper shared by the CTB list, party status window, trigger
 * prompt and party-prep menus.
 *
 * Portraits live at `public/art/portraits/<portraitKey>.png`: the whole
 * party plus Seymour, Yunalesca and Jecht (see {@link PORTRAIT_ALIAS} for the
 * one id/file mismatch among them). Every other boss key 404s there; rather
 * than fall straight to a broken-image icon, {@link portraitChipHtml}'s
 * `bodyId` layer tries a **crop of that enemy's own idle painting**
 * (`characters/<bodyId>/idle.png`, via {@link bodyHeadCropStyle}) before
 * giving up to an ink monogram chip — the same treatment Ink & Gold's own
 * Auron placeholder uses in `Swordplay.dc.html` (`.mono`, a centred letter
 * over an ink tile), so the HUD never looks broken while art lands.
 */

export function portraitUrl(key: string): string {
  return artUrl(`art/portraits/${key}.png`);
}

/**
 * The handful of bosses whose fight `id` differs from their dedicated
 * `portraits/<id>.png` (shared with their cutscene/dialogue speaker
 * portrait): Seymour Flux fights as `seymour-flux` but his portrait is
 * `seymour.png`. Yunalesca and Jecht need no entry — Yunalesca's combat id
 * is `yunalesca` across all three forms, and Jecht never appears as a CTB
 * row.
 */
const PORTRAIT_ALIAS: Readonly<Record<string, string>> = {
  'seymour-flux': 'seymour',
};

/**
 * Enemy ids whose `portraits/<id>.png` is **somebody else's face**, so the
 * enemy tile must skip it and take the crop of its own idle painting.
 *
 * `yojimbo`: Chapter IX's boss (Lady Ginnem's Yojimbo, `enemies/yojimbo.ts`)
 * shares the plain id with Yuna's own aeon, and `portraits/yojimbo.png` is the
 * aeon's navy-coat painting, which Bailey did not approve for this boss
 * (D-054: "the existing navy painting is not approved and is not used"). The
 * boss's tile is cut from his LOCKED painting,
 * `characters/yojimbo-cavern/idle.png` (his `spriteKey`), the path every boss
 * without a speaker portrait takes. Yuna's aeon is a party-side row that
 * carries `portraitKey: 'yojimbo'` itself and never comes through here, so it
 * is unchanged. FFX only (Chapter IX).
 */
const ENEMY_WITHOUT_PORTRAIT: ReadonlySet<string> = new Set(['yojimbo']);

/**
 * The `portraits/<id>.png` key to try first for an enemy combatant id,
 * following {@link PORTRAIT_ALIAS}; `undefined` when that file is not this
 * enemy's face ({@link ENEMY_WITHOUT_PORTRAIT}).
 */
export function resolvePortraitKey(id: string): string | undefined {
  if (ENEMY_WITHOUT_PORTRAIT.has(id)) return undefined;
  return PORTRAIT_ALIAS[id] ?? id;
}

/**
 * An aeon's chip (PR-0176, FFX only): its own `portraits/<aeon>.png` over a crop of its idle painting, both through
 * {@link resolvePortraitKey} so the unapproved navy Yojimbo stays out (D-054), whose idle crop is skipped for the same
 * reason. One rule for the turn list and the aeon's status row (FOC24-02: the row showed only its letter).
 */
export function aeonChipHtml(spriteKey: string, name: string, portraitKey?: string): string {
  const face = resolvePortraitKey(spriteKey);
  return portraitChipHtml(portraitKey ?? face, name, tintFor('aeon'), face === undefined ? undefined : spriteKey);
}

/** First glyph to show in a fallback chip: the name's first letter, upper-cased. */
export function initialFor(name: string): string {
  const ch = name.trim().charAt(0);
  return ch ? ch.toUpperCase() : '?';
}

/**
 * Build the inner HTML for a portrait chip, three layers deep (each one
 * removes itself on a 404, revealing the layer painted behind it):
 *
 * 1. an ink monogram glyph — always present, so the chip is never blank;
 * 2. if `bodyId` is given, a generic top-center crop of
 *    `characters/<bodyId>/idle.png` (an enemy's own idle painting), for a
 *    boss with no dedicated portrait file;
 * 3. `portraits/<portraitKey>.png`, the real thing, when it exists.
 *
 * The surrounding tile's own border (paper/gold for party, blood for enemy)
 * already carries the side, so the monogram itself needs no per-side tint —
 * `bg` only distinguishes it from the tile's own background colour. `bodyId`
 * is `undefined` by default, so existing callers (party rows, the trigger
 * prompt, the party-status window — none of which need a full-body idle
 * painting cropped to a face) keep today's exact two-layer output; pass it
 * explicitly (the CTB list does, for enemies) to add layer 2, since a boss's
 * fight id, its dedicated-portrait key ({@link resolvePortraitKey}) and its
 * sprite/idle-art id can all differ.
 *
 * **Every layer is positioned and carries its own `z-index`, and that is
 * load-bearing.** "Painted behind" is not what DOM order alone buys you: a
 * positioned element paints above a static one however early it appears, so
 * while the monogram was `position: absolute` (`ffx-hud.css`) and the portrait
 * `<img>` was left in flow, the letter sat *on top of* a fully loaded
 * portrait — which is what shipped to the live site, where Tidus, Kimahri and
 * Yuna showed as `T`/`K`/`Y` while their 832x1216 PNGs loaded fine behind
 * them, and where an enemy's dedicated portrait was pushed out of its own tile
 * by the body crop above it. The sibling screens that got this right
 * (`results.css`, `party-prep.css`) both pin their `<img>` down the same way.
 */
/**
 * Unified 3D studio-rendered portraits for the flagship 3D cast (`public/models-exp/portraits/<key>.webp`).
 * Placed on top (z-index: 3) so 3D heroes, aeons & bosses match their 3D battle models seamlessly;
 * if any file is absent, `onerror` removes the layer cleanly so the existing portrait/body layers show.
 */
const STUDIO_3D_PORTRAITS: Readonly<Record<string, string>> = {
  tidus: 'tidus',
  yuna: 'yuna',
  auron: 'auron',
  wakka: 'wakka',
  lulu: 'lulu',
  rikku: 'rikku',
  kimahri: 'kimahri',
  paine: 'paine',
  valefor: 'valefor',
  ifrit: 'ifrit',
  ixion: 'ixion',
  shiva: 'shiva',
  bahamut: 'bahamut',
  anima: 'anima',
  wendigo: 'wendigo',
  'lake-guardian-a': 'guardian',
  'lake-guardian-b': 'guardian',
  seymour: 'seymour-flux',
  'seymour-flux': 'seymour-flux',
  mortiorchis: 'seymour-flux',
  evrae: 'evrae',
  yunalesca: 'yunalesca',
  'braskas-final-aeon': 'bfa',
  'yu-pagoda-left': 'pagoda',
  'yu-pagoda-right': 'pagoda',
};

export function spira3dPortraitUrl(key: string): string | null {
  const mapped = STUDIO_3D_PORTRAITS[key];
  if (!mapped) return null;
  return spiraAssetUrl(`models-exp/portraits/${mapped}.webp`);
}

export function portraitChipHtml(
  portraitKey: string | undefined,
  name: string,
  bg = tintFor('party'),
  bodyId?: string,
): string {
  const letter = initialFor(name);
  const fallback = `<span class="ffx-portrait-fallback" style="background:${bg};z-index:0">${letter}</span>`;
  const body =
    bodyId && !knownAbsent(`art/characters/${bodyId}/idle.png`)
      ? `<img src="${artUrl(`art/characters/${bodyId}/idle.png`)}" alt="" data-role="portrait-img" data-body-id="${bodyId}" style="${bodyHeadCropStyle()};z-index:1" />`
      : '';
  const studioKey = spira3dRuntimeEnabled()
    ? ((portraitKey && STUDIO_3D_PORTRAITS[portraitKey] ? portraitKey : undefined) ?? (bodyId && STUDIO_3D_PORTRAITS[bodyId] ? bodyId : undefined))
    : undefined;
  const studioSrc = studioKey ? spira3dPortraitUrl(studioKey) : null;
  const studioImg = studioSrc
    ? `<img src="${studioSrc}" alt="" data-role="portrait-img" data-studio3d="1" data-face-crop-manual="1" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 18%;z-index:3" />`
    : '';
  if (!portraitKey || knownAbsent(`art/portraits/${portraitKey}.png`)) return `${fallback}${body}${studioImg}`;
  const img = `<img src="${portraitUrl(portraitKey)}" alt="" data-role="portrait-img" style="${faceCropStyle(portraitKey)};z-index:2" />`;
  return `${fallback}${body}${img}${studioImg}`;
}

/** `characters/<id>/idle.json` width/height, once fetched — keyed by `id`, shared by every chip. */
const bodyAspectCache = new Map<string, number | null>();

/** Fetch and cache `characters/<id>/idle.json`'s aspect ratio; never throws. */
function loadBodyAspect(id: string): Promise<number | null> {
  const cached = bodyAspectCache.get(id);
  if (cached !== undefined) return Promise.resolve(cached);
  // No painting, no sidecar — the manifest already knows, so don't ask.
  if (knownAbsent(`art/characters/${id}/idle.png`)) {
    bodyAspectCache.set(id, null);
    return Promise.resolve(null);
  }
  return fetch(artUrl(`art/characters/${id}/idle.json`))
    .then((res) => (res.ok ? (res.json() as Promise<{ width?: number; height?: number }>) : null))
    .then((meta) => (meta?.width && meta?.height ? meta.width / meta.height : null))
    .catch(() => null)
    .then((aspect) => {
      bodyAspectCache.set(id, aspect);
      return aspect;
    });
}

/**
 * Wire the `onerror` fallback for every portrait `<img>` inside `root`. Call
 * once after setting `innerHTML` containing {@link portraitChipHtml} output.
 * Each layer's fallback beneath it is already painted, so on error we simply
 * remove the (broken) image.
 *
 * Also kicks off the async half of the idle-painting fallback: a body-crop
 * `<img>` (tagged `data-body-id`) starts out at {@link bodyHeadCropStyle}'s
 * roster-wide guess, then tightens to that file's own aspect ratio once its
 * sidecar loads — the same "estimate now, correct in place" pattern
 * `PaintedArt.ts` uses for the 3D scene's painted planes. A no-op for a chip
 * whose dedicated portrait is already showing, since that `<img>` sits in
 * front and the fetch only matters once/if it errors out from under it.
 */
export function wirePortraitFallbacks(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-role="portrait-img"]').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        img.remove();
      },
      { once: true },
    );
    // The monogram is only a stand-in while art lands. Once any painting layer
    // has loaded it goes, so a translucent painting (Mortibody's) no longer
    // shows its letter through (FOC18-02). A chip whose every layer fails
    // keeps it.
    if (img.complete && img.naturalWidth > 0) hideMonogram(img);
    else img.addEventListener('load', () => hideMonogram(img), { once: true });
  });
  root.querySelectorAll<HTMLImageElement>('img[data-body-id]').forEach((img) => {
    const id = img.dataset['bodyId'];
    if (!id) return;
    void loadBodyAspect(id).then((aspect) => {
      // `cssText` replaces the whole attribute, so the layer's `z-index` has to
      // be re-stated or the corrected body crop would jump back in front of the
      // dedicated portrait that is meant to cover it.
      if (aspect && img.isConnected) img.style.cssText = `${bodyHeadCropStyle(aspect)};z-index:1`;
      // ...and then frame it on the painting's real silhouette. The aspect
      // correction above still assumes a humanoid head near the top of the
      // canvas; a Yu Pagoda sits small in the middle of a padded square, so
      // that crop framed sky and the ink monogram showed straight through it.
      // That is Bailey's "Yu Pagoda's turn-list portrait is a letter tile".
      if (img.isConnected) refineBodyCropFromAlpha(img);
    });
  });
  // Paintings already in the browser cache fire no `load` event after this
  // runs, so measure the complete ones now rather than waiting for one.
  refineBodyCropsIn(root);
}

/** Hide the ink monogram sitting behind `img` in the same chip. */
function hideMonogram(img: HTMLImageElement): void {
  const letter = img.parentElement?.querySelector<HTMLElement>(':scope > .ffx-portrait-fallback');
  if (letter) letter.style.visibility = 'hidden';
}

/**
 * Fallback-chip background, matching the ink shades `Swordplay.dc.html` and
 * `slabs.css` already use for a portrait-less tile (`.face { background:
 * #1a1526 }`, `.ig-ctb__tile--enemy { background: #2a0f12 }`) rather than
 * inventing new colours.
 */
export function tintFor(side: 'party' | 'enemy' | 'aeon'): string {
  if (side === 'enemy') return '#2a0f12';
  if (side === 'aeon') return '#132a26';
  return '#1a1526';
}
