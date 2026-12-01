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
import type { Atlas3dBackdrop } from '../../engine/spira3d/Atlas3dBackdrop.ts';
import { readSetting } from '../SaveData.ts';
import { installInkGoldStyles, prefersReducedMotion } from '../../ui/inkgold/index.ts';
import { buildChapterTiles, buildFlagship3dTiles, groupChapterTiles, stepGroup, stepSelection, type ChapterTile, type ClearedLookup } from './frontend/chapterGrid.ts';
import { atlasEyebrowLabel, atlasHeaderBarHtml, decorateFlagship3dTags, mountAtlasBackdrop, openSpiraBestiary, resolveInitialAtlasMode, type AtlasBoardMode } from './frontend/spiraAtlas3d.ts';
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

/** Controls hints for desktop/gamepad and coarse-pointer touch screens. */
const HINTS = [
  { keyboard: 'Left/Right', gamepad: 'dpad-h', pointer: 'Click a card', label: 'choose' },
  { keyboard: 'Up/Down', gamepad: 'dpad-v', label: 'game' },
  { keyboard: 'Enter', gamepad: 'Cross', pointer: 'Click the plate', label: 'begin', action: 'confirm' },
  { keyboard: 'Esc', gamepad: 'Circle', pointer: 'Esc', label: 'back', action: 'cancel' },
];

const TOUCH_HINTS = [
  { keyboard: 'Tap a card', gamepad: 'D-pad', label: 'choose' },
  { keyboard: 'Tap the plate', gamepad: 'Cross', label: 'begin', action: 'confirm' },
  { keyboard: 'Tap here', gamepad: 'Circle', label: 'back', action: 'cancel' },
];

/** Chapter select / Pure 3D Spira Atlas screen (full-bleed, both FFX and FFX-2). */
export class ChapterSelectScreen extends Screen {
  readonly name = 'chapter-select';
  readonly done: Promise<ChapterId | null>;
  private resolveDone!: (id: ChapterId | null) => void;
  private settled = false;

  private hint: ControlsHint | null = null;
  protected tiles: ChapterTile[] = [];
  private boardMode: AtlasBoardMode = 'flagship';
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
    const hasRenderer = Boolean((this.app as { renderer?: unknown } | undefined)?.renderer);
    this.boardMode = resolveInitialAtlasMode(Boolean(this.opts.tiles), hasRenderer);
    this.tiles = this.opts.tiles?.(this.app.save) ?? (this.boardMode === 'flagship' ? buildFlagship3dTiles(this.app.save) : buildChapterTiles(this.app.save));
    this.selected = initialBoardIndex(this.tiles, this.opts.initialIndex);
    this.backdrop3d = mountAtlasBackdrop(this.app, this.tiles[this.selected]?.id ?? 'wendigo-lake', Boolean(this.opts.tiles), this.onResize);
    this.root.className = `screen fe fe-cselect ig${this.backdrop3d ? ' fe-cselect--3d' : ''}`;
    this.root.innerHTML = `
      <div class="fe-cselect__wash"></div>
      <div class="fe-cselect__veil"></div>
      ${atlasHeaderBarHtml(this.boardMode, Boolean(this.opts.tiles))}
      <div class="fe-cselect__scroll">
        <div class="fe-cselect__eyebrow"><i></i>${atlasEyebrowLabel(this.boardMode)}</div>
        <div class="fe-cselect__board"></div>
        <div class="fe-rail"></div>
        <div class="fe-aside"></div>
      </div>
    `;
    this.hint = new ControlsHint({ root: this.root, items: this.opts.hints ?? (isCoarsePointer() ? TOUCH_HINTS : HINTS) });
    this.hint.mount();
    this.armDoor();
    this.rebuildRail();
    this.refresh('idle');
    void this.app.fade('clear', 500);
  }

  private rebuildRail(): void {
    const rail = this.root.querySelector('.fe-rail');
    if (!(rail instanceof HTMLElement)) return;
    rail.innerHTML = railHtml(groupChapterTiles(this.tiles), this.tiles, this.selected, (id) => this.bestTime(id), this.boardMode === 'flagship');
    decorateFlagship3dTags(rail);
    mountLazyPlates(rail, this.selected);
  }

  private switchBoardMode(mode: AtlasBoardMode): void {
    if (this.boardMode === mode || this.opts.tiles) return;
    this.boardMode = mode;
    audio.playSfx('cursor-move');
    this.tiles = mode === 'flagship' ? buildFlagship3dTiles(this.app.save) : buildChapterTiles(this.app.save);
    this.selected = 0;
    const eyebrow = this.root.querySelector('.fe-cselect__eyebrow');
    if (eyebrow) eyebrow.innerHTML = `<i></i>${atlasEyebrowLabel(mode)}`;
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
      const id = this.opening;
      this.opening = null;
      for (const b of BUTTONS) input.consume(b);
      this.openDoor(id);
      return;
    }
    if (this.confirming) return;
    for (const button of BUTTONS) {
      const id = input.justPressed(button) ? this.doors.feedButton(button, now()) : null;
      if (id) this.openDoor(id);
    }
    if (this.confirming) return;
    if (this.wordKey) { this.wordKey = false; for (const b of ['left', 'right', 'up', 'down', 'confirm', 'cancel'] as const) input.consume(b); }

    if (input.consume('left')) this.move(-1);
    else if (input.consume('right')) this.move(1);
    else if (input.consume('up')) this.moveGroup(-1);
    else if (input.consume('down')) this.moveGroup(1);

    if (input.consume('confirm') || input.actions.includes('confirm')) this.confirm();
    else if (input.consume('cancel') || input.actions.includes('cancel')) this.cancel();

    for (const action of input.actions) {
      if (action === 'atlas:flagship') { this.switchBoardMode('flagship'); continue; }
      if (action === 'atlas:archive') { this.switchBoardMode('archive'); continue; }
      if (action === 'atlas:bestiary') { openSpiraBestiary(this.app, this.tiles[this.selected]?.id); continue; }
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
      if (index === this.selected) this.confirm();
      else {
        this.selected = index;
        audio.playSfx('cursor-move');
        this.refresh();
      }
    }
  }

  override trigger(name: string): boolean {
    if (name === 'atlas:bestiary') return openSpiraBestiary(this.app, this.tiles[this.selected]?.id);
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

  protected armDoor(): void {
    this.doors = new BoardDoors();
    window.addEventListener('keydown', this.onDoorKey);
    this.eyebrow = this.root.querySelector<HTMLElement>('.fe-cselect__eyebrow');
    if (this.eyebrow) this.field = new DoorField({ host: this.root, label: this.eyebrow, keyboard: (this.app as { input?: DoorKeyboard }).input, onDoor: (id) => this.openDoor(id) });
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
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || this.confirming || this.opening || this.app.overlayActive) return;
    const fed = this.doors.feedKey(e.key, now());
    if (fed.now) this.openDoor(fed.now);
    if (fed.next) this.opening = fed.next;
    if (fed.claimed) this.wordKey = true;
    if (!fed.now && !fed.next && !fed.claimed && e.code === 'KeyB' && !this.opts.tiles) openSpiraBestiary(this.app, this.tiles[this.selected]?.id, e);
  };

  private readonly onDoorTap = (): void => {
    const id = this.confirming ? null : this.doors.feedTap(now());
    if (id) this.openDoor(id);
  };

  private openDoor(id: ChapterId): boolean {
    if (this.confirming || !this.doors.isOpen(id)) return false;
    this.confirming = true;
    if (this.doors.isRun(id)) this.app.flow.armPilgrimage(id);
    (this.opts.onSelect ?? defaultOnSelect)(id);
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
