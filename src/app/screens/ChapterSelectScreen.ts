import './frontend/frontend.css';
import './frontend/chapter-select-c.css';
import '../../ui/spira/spira-frontend.css';
import type { Camera, Scene } from 'three';
import { Screen } from '../Screen.ts';
import { BUTTONS, type InputSnapshot } from '../Input.ts';
import { audio } from '../../audio/index.ts';
import type { ChapterId } from '../../data/encounters.ts';
import { PILGRIM_FIRST_CHAPTER } from '../pilgrim/route.ts';
import { ControlsHint, isCoarsePointer, type ControlHintItem } from '../../ui/common/ControlsHint.ts';
import { artUrl } from '../../engine/PaintedArt.ts';
import { Atlas3dBackdrop } from '../../engine/spira3d/Atlas3dBackdrop.ts';
import { vault2dEnabled } from '../../engine/spira3d/SpiraPbrManifest.ts';
import { readSetting } from '../SaveData.ts';
import { installInkGoldStyles, prefersReducedMotion } from '../../ui/inkgold/index.ts';
import { buildChapterTiles, buildFlagship3dTiles, FLAGSHIP_3D_SET, groupChapterTiles, stepGroup, stepSelection, type ChapterTile, type ClearedLookup } from './frontend/chapterGrid.ts';
import { asideHtml, heroHtml, markCardCursor, proseHtml, railHtml } from './frontend/chapterCards.ts';
import { boardProgress, progressStripHtml } from './frontend/chapterProgress.ts';
import { initialBoardIndex, rememberBoardChapter } from './frontend/boardFocus.ts';
import { BoardWarmer } from './frontend/boardWarm.ts';
import { deferSrcs, heroPlates, mountLazyPlates } from './frontend/lazyPlates.ts'; import { warmPlatesAhead } from './frontendWarm.ts'; // r44-thumbs: the plates a press from the cursor
import { BoardDoors } from './frontend/chapterDoors.ts'; // every door of the board in one table: FF7's secret door and the typed words of the hidden chapters
import { DoorField, type DoorKeyboard } from './frontend/doorField.ts'; // the phone's way to type a word: a long press on the label puts up a field that feeds the same table
import { experimentRecord } from '../experiments/experimentRecords.ts';

export interface ChapterSelectScreenOptions {
  /** Called when the player confirms a card. The presenter wires the actual transition. */
  onSelect?: (id: ChapterId) => void;
  /** Called on cancel (defaults to nothing — some flows have nowhere to go back to). */
  onCancel?: () => void;
  initialIndex?: number;
  tiles?: (save: ClearedLookup) => ChapterTile[]; hints?: ControlHintItem[]; // R61 (conference demo, `demo/demoBoard.ts`): the cards to show instead of the whole board, and the strip under them
}

/**
 * A mouse player gets the board's two-click rule in its own words: the first
 * click on a rail card brings it to the plate, the second — on the plate —
 * starts it. That is the behaviour `handleInput` has always had; nothing said
 * so, which is what made it read as a dead click.
 */
const HINTS = [
  { keyboard: 'Left/Right', gamepad: 'dpad-h', pointer: 'Click a card', label: 'choose' },
  { keyboard: 'Up/Down', gamepad: 'dpad-v', label: 'game' },
  { keyboard: 'Enter', gamepad: 'Cross', pointer: 'Click the plate', label: 'begin', action: 'confirm' },
  { keyboard: 'Esc', gamepad: 'Circle', pointer: 'Esc', label: 'back', action: 'cancel' },
];

/**
 * A touch screen has no arrows and no Enter (the chapter-select-v2 critique:
 * "The controls strip on a phone still says UP/DOWN and ENTER"). The same
 * two-tap rule, in its own words; the back chip stays a button.
 */
const TOUCH_HINTS = [
  { keyboard: 'Tap a card', gamepad: 'D-pad', label: 'choose' },
  { keyboard: 'Tap the plate', gamepad: 'Cross', label: 'begin', action: 'confirm' },
  { keyboard: 'Tap here', gamepad: 'Circle', label: 'back', action: 'cancel' },
];

/**
 * The board of the whole game: every listed encounter as its boss painted on
 * its own scene, in a fixed list of two game groups.
 *
 * Approved end state (D-183, Bailey 2026-09-25: "I'll go with C a victory
 * ribbon", then "All recommendations"): `docs/concepts/chapter-select-v2/`
 * option C. The list never changes shape (the selected card lights in place),
 * the coming card sits at its number's place, a beaten chapter wears the gold
 * ribbon, and the strip under the plate counts "N of M beaten".
 *
 * The list is derived from the chapter registry and the save
 * (`chapterGrid.ts`), so a chapter that lands lights up by itself and nothing
 * fake is ever written into `src/data` (hard rule 6).
 *
 * Game-aware (AGENTS.md rule 14): **both**. The board is shared plumbing; the
 * per-game half is the group heading and its accent, which is the existing
 * `.ig--ffx2` token swap.
 *
 * Full bleed rather than the old letterboxed 640x360 stage, for the reason
 * written down in `TitleScreen.ts`: Bailey's window is not 16:9.
 */
export class ChapterSelectScreen extends Screen {
  readonly name = 'chapter-select';

  /**
   * Resolves with the confirmed chapter, or `null` on cancel — satisfies the
   * `FlowScreen<ChapterId | null>` contract `BattleScreenFlow.ts` expects from
   * `registerFlowScreens({ chapterSelect: () => new ChapterSelectScreen() })`.
   * Firing independently of (and in addition to) `onSelect`/`onCancel` lets
   * this screen serve both the flow and a standalone debug/screenshot registration.
   */
  readonly done: Promise<ChapterId | null>;
  private resolveDone!: (id: ChapterId | null) => void;
  private settled = false;

  private hint: ControlsHint | null = null;
  protected tiles: ChapterTile[] = [];
  private boardMode: 'flagship' | 'archive' = 'flagship';
  private selected = 0;
  private confirming = false;
  /** The board's doors (`frontend/chapterDoors.ts`): FF7's secret door (Bailey's approved option A: its word, taps and pad buttons) and the typed word of each hidden chapter; they show nothing. */
  protected doors = new BoardDoors();
  private wordKey = false; // a later letter of a word was just typed: the board leaves this frame's presses alone (the A of "leblanc" and "fayth" is `left`, the S of "mushroom" is `down`)
  private opening: ChapterId | null = null; // its last letter was just typed: the door opens on the next frame, which can take that press (C is START; see `handleInput`)
  private eyebrow: HTMLElement | null = null;
  private field: DoorField | null = null;
  /** A-3: the focused chapter's battle starts loading while its card is read. */
  private readonly warmer = new BoardWarmer();
  /** r29: the selected card's plate and wash, put up decoded (`lazyPlates.ts`). */
  private readonly showHero = heroPlates();
  /** Live 3D atmospheric sky & pyrefly backdrop crossfading per hovered flagship encounter. */
  private backdrop3d: Atlas3dBackdrop | null = null;
  private reduceMotion = false;
  private readonly onResize = (): void => {
    this.backdrop3d?.resize(window.innerWidth || 1280, window.innerHeight || 720);
  };

  constructor(private readonly opts: ChapterSelectScreenOptions = {}) {
    super();
    this.done = new Promise((resolve) => {
      this.resolveDone = resolve;
    });
  }

  override enter(): void {
    installInkGoldStyles();
    this.reduceMotion = prefersReducedMotion() || readSetting('reduceMotion') === true;
    const q = typeof location === 'undefined' ? '' : location.search;
    const vaultOpen = vault2dEnabled(q);
    const hasRenderer = Boolean((this.app as { renderer?: unknown } | undefined)?.renderer);
    const classicRequested = new URLSearchParams(q).get('board') === 'classic' || (!hasRenderer && new URLSearchParams(q).get('board') !== 'flagship');
    this.boardMode = this.opts.tiles || classicRequested ? 'archive' : 'flagship';
    this.tiles = this.opts.tiles?.(this.app.save) ?? (this.boardMode === 'flagship' ? buildFlagship3dTiles(this.app.save) : buildChapterTiles(this.app.save));
    // PR-0109: back on the chapter the player last chose (prep Esc, results CONFIRM, reload).
    this.selected = initialBoardIndex(this.tiles, this.opts.initialIndex);

    // Mount live 3D atmospheric sky & pyrefly preview backdrop behind the translucent crystal atlas
    if (hasRenderer && typeof document !== 'undefined' && !this.opts.tiles) {
      try {
        const firstId = this.tiles[this.selected]?.id ?? 'wendigo-lake';
        this.backdrop3d = new Atlas3dBackdrop(firstId, readSetting('lowEffects') === true);
        this.backdrop3d.resize(window.innerWidth || 1280, window.innerHeight || 720);
        this.app.renderer.applyPalette({
          name: 'spira-atlas-3d',
          exposure: 1.0,
          bloomThreshold: 0.85,
          bloomStrength: 0.34,
          bloomRadius: 0.65,
          vignette: 0.24,
          grain: 0.006,
          tiltMaxBlur: 0,
        });
        window.addEventListener('resize', this.onResize, { passive: true });
      } catch {
        this.backdrop3d = null;
      }
    }

    this.root.className = `screen fe fe-cselect ig${this.backdrop3d ? ' fe-cselect--3d' : ''}`;
    const archiveTab = vaultOpen
      ? `<button type="button" class="spira-atlas-tab${this.boardMode === 'archive' ? ' spira-atlas-tab--active' : ''}" data-action="atlas:archive">Classic Vault (19)</button>`
      : '';
    const atlasBar = this.opts.tiles
      ? ''
      : `<div class="spira-atlas-bar" role="tablist" aria-label="Encounter roster">
          <button type="button" class="spira-atlas-tab${this.boardMode === 'flagship' ? ' spira-atlas-tab--active' : ''}" data-action="atlas:flagship">Spira 3D Atlas (6)</button>
          ${archiveTab}
          <button type="button" class="spira-atlas-tab spira-atlas-tab--pilgrim" data-action="atlas:pilgrimage">★ 3D Pilgrimage</button>
        </div>`;
    // `__scroll` is the page on a phone (one scrolling column); on a desktop
    // window it is the full-bleed frame the absolute layout sits in.
    this.root.innerHTML = `
      <div class="fe-cselect__wash"></div>
      <div class="fe-cselect__veil"></div>
      ${atlasBar}
      <div class="fe-cselect__scroll">
        <div class="fe-cselect__eyebrow"><i></i>${this.boardMode === 'flagship' ? 'Spira 3D Atlas' : 'Classic Archive'}</div>
        <div class="fe-cselect__board"></div>
        <div class="fe-rail"></div>
        <div class="fe-aside"></div>
      </div>
    `;
    this.hint = new ControlsHint({ root: this.root, items: this.opts.hints ?? (isCoarsePointer() ? TOUCH_HINTS : HINTS) });
    this.hint.mount();
    this.armDoor();
    this.rebuildRail();
    this.refresh('idle'); // nobody has pressed anything yet: nothing is fetched ahead of the first paint's own set
    void this.app.fade('clear', 500);
  }

  private rebuildRail(): void {
    const rail = this.root.querySelector('.fe-rail');
    if (!(rail instanceof HTMLElement)) return;
    rail.innerHTML = railHtml(groupChapterTiles(this.tiles), this.tiles, this.selected, (id) => this.bestTime(id), this.boardMode === 'flagship');
    // Tag every 3D Flagship card with a subtle Spira crystal 3D badge
    for (const card of rail.querySelectorAll<HTMLElement>('.fe-card[data-card]')) {
      const cid = card.dataset['card'] ?? '';
      if (FLAGSHIP_3D_SET.has(cid)) {
        const tag = document.createElement('span');
        tag.className = 'spira-3d-tag';
        tag.textContent = '3D';
        card.appendChild(tag);
      }
    }
    mountLazyPlates(rail, this.selected);
  }

  private switchBoardMode(mode: 'flagship' | 'archive'): void {
    if (this.boardMode === mode || this.opts.tiles) return;
    this.boardMode = mode;
    audio.playSfx('cursor-move');
    this.tiles = mode === 'flagship' ? buildFlagship3dTiles(this.app.save) : buildChapterTiles(this.app.save);
    this.selected = 0;
    const eyebrow = this.root.querySelector('.fe-cselect__eyebrow');
    if (eyebrow) eyebrow.innerHTML = `<i></i>${mode === 'flagship' ? 'Spira 3D Atlas' : 'Classic Archive'}`;
    for (const btn of this.root.querySelectorAll<HTMLElement>('.spira-atlas-tab[data-action]')) {
      btn.classList.toggle('spira-atlas-tab--active', btn.dataset['action'] === `atlas:${mode}`);
    }
    this.rebuildRail();
    this.refresh();
  }

  override update(dt: number): void {
    this.backdrop3d?.update(dt, this.reduceMotion);
  }

  override render(): { scene: Scene; camera: Camera } | null {
    return this.backdrop3d ? { scene: this.backdrop3d.scene, camera: this.backdrop3d.camera } : null;
  }

  override exit(): void {
    window.removeEventListener('resize', this.onResize);
    this.backdrop3d?.dispose();
    this.backdrop3d = null;
    this.disarmDoor();
    this.warmer.cancel();
    this.showHero([], null, null); // r29: the board's plates and faces stop competing with the chosen chapter
    this.hint?.unmount();
    this.root.innerHTML = '';
    this.settle(null);
  }

  override handleInput(input: InputSnapshot): void {
    this.hint?.handleInput(input);
    if (this.opening) {
      // A typed word's last key went down since the last frame. That press is the door's and nobody else's: the word's C is START, and party prep begins the fight on START, so
      // a press left latched skipped prep (F393-03). A key can be taken only inside a frame, so the door opens here, taking every press with it, as FF7's T (bound to nothing) never needed.
      const id = this.opening;
      this.opening = null;
      for (const b of BUTTONS) input.consume(b);
      this.openDoor(id);
      return;
    }
    if (this.confirming) return;
    // The door reads edges without consuming them, so the board below sees every press as before.
    for (const button of BUTTONS) {
      const id = input.justPressed(button) ? this.doors.feedButton(button, now()) : null;
      if (id) this.openDoor(id);
    }
    if (this.confirming) return;
    if (this.wordKey) { this.wordKey = false; for (const b of ['left', 'right', 'up', 'down', 'confirm', 'cancel'] as const) input.consume(b); } // a letter of the word is not a board press

    if (input.consume('left')) this.move(-1);
    else if (input.consume('right')) this.move(1);
    else if (input.consume('up')) this.moveGroup(-1);
    else if (input.consume('down')) this.moveGroup(1);

    if (input.consume('confirm') || input.actions.includes('confirm')) this.confirm();
    else if (input.consume('cancel') || input.actions.includes('cancel')) this.cancel();

    for (const action of input.actions) {
      if (action === 'atlas:flagship') {
        this.switchBoardMode('flagship');
        continue;
      }
      if (action === 'atlas:archive') {
        this.switchBoardMode('archive');
        continue;
      }
      if (action === 'atlas:pilgrimage') {
        if (!this.confirming) {
          this.confirming = true;
          audio.playSfx('confirm');
          this.app.flow.armPilgrimage(PILGRIM_FIRST_CHAPTER);
          (this.opts.onSelect ?? defaultOnSelect)(PILGRIM_FIRST_CHAPTER);
          this.settle(PILGRIM_FIRST_CHAPTER);
        }
        continue;
      }
      const m = /^fe-card-(\d+)$/.exec(action);
      if (!m?.[1]) continue;
      const index = Number(m[1]);
      if (!this.tiles[index]?.playable) continue;
      // The list is fixed, so this index is the card the player clicked, and
      // a second click on the selected card begins it, never its neighbour.
      if (index === this.selected) this.confirm();
      else {
        this.selected = index;
        audio.playSfx('cursor-move');
        this.refresh();
      }
    }
  }

  override trigger(name: string): boolean {
    if (name === 'confirm') {
      this.confirm();
      return true;
    }
    if (name.startsWith('select:')) {
      const id = name.slice('select:'.length);
      let index = this.tiles.findIndex((t) => t.id === id && t.playable);
      if (index < 0 && this.boardMode === 'flagship' && !this.opts.tiles) {
        this.switchBoardMode('archive');
        index = this.tiles.findIndex((t) => t.id === id && t.playable);
      }
      if (index < 0) return false;
      // Matches `StubChapterSelect`: picking by id also confirms it, so
      // `__pyrefly.trigger('select:seymour-flux')` jumps straight into the
      // chapter in one call.
      this.selected = index;
      this.refresh();
      this.confirm();
      return true;
    }
    return false;
  }

  override snapshot(): Record<string, unknown> {
    const tile = this.tiles[this.selected];
    const progress = boardProgress(this.tiles, this.selected);
    return {
      selectedIndex: this.selected,
      selectedId: tile?.id,
      tiles: this.tiles.length,
      coming: this.tiles.filter((t) => !t.playable).map((t) => t.id),
      cleared: this.tiles.filter((t) => t.cleared).map((t) => t.id),
      order: this.tiles.map((t) => t.id),
      beaten: progress.beaten,
      total: progress.total,
    };
  }

  // ------------------------------------------------------------------ nav

  private move(delta: number): void {
    const next = stepSelection(this.tiles, this.selected, delta);
    if (next === this.selected) return;
    this.selected = next;
    audio.playSfx('cursor-move');
    this.refresh();
    this.revealSelected();
  }

  private moveGroup(delta: number): void {
    const next = stepGroup(this.tiles, this.selected, delta);
    if (next === this.selected) return;
    this.selected = next;
    audio.playSfx('cursor-move');
    this.refresh();
    this.revealSelected();
  }

  /** On a phone the list scrolls with the page: keep a keyboard cursor in view. */
  private revealSelected(): void {
    const card = this.root.querySelector('.fe-card--sel');
    if (card instanceof HTMLElement && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ block: 'nearest' });
    }
  }

  private bestTime(id: string): number | null {
    const tile = this.tiles.find((t) => t.id === id);
    if (tile?.chapter?.experimental) return experimentRecord(id).bestTimeMs; // an experiment's best time is in its own store (reading the save's would create a record there)
    return tile?.chapter ? this.app.save.chapter(id).bestTimeMs : null;
  }

  private confirm(): void {
    if (this.confirming || this.opening) return;
    const tile = this.tiles[this.selected];
    // A COMING card is never the cursor's home, but a stray `confirm` action
    // from a click must not start a chapter that does not exist.
    if (!tile?.playable) return;
    this.confirming = true;
    audio.playSfx('confirm');
    const id = tile.id as ChapterId;
    rememberBoardChapter(id);
    (this.opts.onSelect ?? defaultOnSelect)(id);
    this.settle(id);
    // A standalone (non-flow) registration keeps living after confirm — the
    // flow instead replaces this screen, which resolves `confirming` moot.
    window.setTimeout(() => {
      this.confirming = false;
    }, 250);
  }

  // ---------------------------------------------------------- secret door

  /**
   * Listen for the door: letters on `window` (after `Input`'s capture listener,
   * so an overlay that claims the keyboard also shuts the door) and taps on the
   * "Chapter select" label, which `chapter-select-c.css` makes tappable with no
   * pointer, hover, press state or tap highlight. Nothing visible changes.
   */
  protected armDoor(): void {
    this.doors = new BoardDoors();
    window.addEventListener('keydown', this.onDoorKey);
    this.eyebrow = this.root.querySelector<HTMLElement>('.fe-cselect__eyebrow');
    if (this.eyebrow) this.field = new DoorField({ host: this.root, label: this.eyebrow, keyboard: (this.app as { input?: DoorKeyboard }).input, onDoor: (id) => this.openDoor(id) }); // first: it takes the click a long press leaves, ahead of the tap listener
    this.eyebrow?.addEventListener('click', this.onDoorTap);
  }

  private disarmDoor(): void {
    window.removeEventListener('keydown', this.onDoorKey);
    this.eyebrow?.removeEventListener('click', this.onDoorTap);
    this.field?.dispose();
    this.field = null;
    this.eyebrow = null;
  }

  private readonly onDoorKey = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || this.confirming || this.opening) return;
    const fed = this.doors.feedKey(e.key, now());
    if (fed.now) this.openDoor(fed.now); // FF7's word: its last letter is bound to nothing, so it opens on the key
    if (fed.next) this.opening = fed.next; // a hidden chapter's word: the board is shut from now (`confirm`, this handler); the door opens on the next frame
    if (fed.claimed) this.wordKey = true;
  };

  private readonly onDoorTap = (): void => {
    const id = this.confirming ? null : this.doors.feedTap(now());
    if (id) this.openDoor(id);
  };

  /**
   * Through a door (FF7's by a word, seven taps or the pad sequence; a hidden chapter's by its typed word, a frame later). With `FF7_EXPERIMENT_READY` off (the default until the FF7
   * engine and HUD exist) FF7's door does nothing at all (`BoardDoors.isOpen`). With it on, the board settles
   * on the hidden chapter **without** `rememberBoardChapter`, so the board never
   * reopens on an id it has no card for, and with no sound or sign (the success
   * flash is Bailey's pick, plan §2.2).
   */
  private openDoor(id: ChapterId): boolean {
    if (this.confirming || !this.doors.isOpen(id)) return false; // the phone's field is told, so a word behind a shut switch looks like any other word
    this.confirming = true;
    if (this.doors.isRun(id)) this.app.flow.armPilgrimage(id); // the `pilgrim` word (FFX, hidden prototype): the flow plays the run, not the chapter alone
    (this.opts.onSelect ?? defaultOnSelect)(id);
    // No reset: the FF7 swirl now holds this frozen board while the fight loads (r29 PR-0222), and a key
    // pressed then must not move the cursor or start a card's preload under it. The flow replaces the board.
    this.settle(id);
    return true;
  }

  protected settle(id: ChapterId | null): void { // protected: the booth picker's idle return (`demo/demoBoard.ts`) resolves it as Esc does
    if (this.settled) return;
    this.settled = true;
    this.resolveDone(id);
  }

  private cancel(): void {
    audio.playSfx('cancel');
    this.settle(null);
    this.opts.onCancel?.();
  }

  // --------------------------------------------------------------- render

  private refresh(lane: 'normal' | 'idle' = 'normal'): void {
    const tile = this.tiles[this.selected];
    if (!tile) return;
    this.backdrop3d?.setThemeForChapter(tile.id);
    this.warmer.focus(tile.playable ? tile.chapter : null);

    // FFX-2's half of the board carries the pyre-pink accent, the existing token swap, never a new colour (presentation-ink-and-gold.md).
    this.root.classList.toggle('ig--ffx2', tile.game === 'ffx2');

    const wash = this.root.querySelector('.fe-cselect__wash');
    const washUrl = tile.sceneKey ? artUrl(`art/backdrops/${tile.sceneKey}.png`) : null;

    const best = this.bestTime(tile.id);
    const board = this.root.querySelector('.fe-cselect__board');
    if (board instanceof HTMLElement) {
      board.innerHTML =
        heroHtml(tile, this.selected, best, this.boardMode === 'flagship') +
        progressStripHtml(boardProgress(this.tiles, this.selected)) +
        proseHtml(tile);
    }

    // The fixed list: only the selected mark moves (D-183).
    // Playable cards only: a COMING card is not a control and is left as it was drawn. The cursor is the list's one tab stop (`app/focusContract.ts`).
    for (const card of this.root.querySelectorAll('.fe-card[data-card][data-action]')) {
      markCardCursor(card, card.getAttribute('data-action') === `fe-card-${this.selected}`);
    }

    const aside = this.root.querySelector('.fe-aside');
    if (aside instanceof HTMLElement) {
      aside.innerHTML = deferSrcs(asideHtml(tile, best));
    }
    // r29 PR-0221: the plate, the faces and the wash at urgent, up decoded; the card left behind is demoted.
    const parts = [board, aside].filter((e): e is HTMLElement => e instanceof HTMLElement);
    this.showHero(parts, wash instanceof HTMLElement ? wash : null, washUrl);
    warmPlatesAhead(this.tiles, this.selected, lane); // r44-thumbs: the strips are small copies; the plates a press away load ahead (`lane`: frontendWarm.ts)
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function defaultOnSelect(id: ChapterId): void {
  // eslint-disable-next-line no-console
  console.info(`[chapter-select] confirmed "${id}" — no onSelect wired; the presenter agent replaces this factory.`);
}
