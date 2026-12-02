import '../spira/spira-battle-juice.css';
import type { AnyCombatant, CombatantId, TurnPreview } from '../../battle/common/types.ts';
import { aeonChipHtml, portraitChipHtml, resolvePortraitKey, tintFor, wirePortraitFallbacks } from './portraits.ts';
import { ffxCtbIconsHtml } from '../common/statusRows.ts';
import { ctbSlideOn, measureRows, slideRows } from './CtbSlide.ts'; // MF-13: `?ctbslide=flip`, the rows slide to their new places (FFX only)

/** Ink & Gold spec: "CTB queue ... Six rows visible" (presentation-ink-and-gold.md "Components"). */
const VISIBLE_ROWS = 6;

export type CtbShiftDirection = 'up' | 'down';

export interface CtbRowShift {
  readonly direction: CtbShiftDirection;
  readonly delta: number;
}

/**
 * Compare a previewed CTB turn order against the active turn's baseline forecast.
 * Slot 0 (currently acting unit) never carries a shift badge; later rows report
 * `'up'` (accelerated / earlier rank or faster recovery) or `'down'` (delayed).
 */
export function computeCtbShifts(
  baseline: readonly TurnPreview[],
  current: readonly TurnPreview[],
  visibleRows = VISIBLE_ROWS,
): Array<CtbRowShift | null> {
  if (baseline.length === 0 || current.length === 0) {
    return current.slice(0, visibleRows).map(() => null);
  }
  const baseByKey = new Map<string, { index: number; tickValue: number }>();
  const baseSeen = new Map<string, number>();
  for (let i = 0; i < baseline.length; i++) {
    const row = baseline[i]!;
    const occ = baseSeen.get(row.actorId) ?? 0;
    baseSeen.set(row.actorId, occ + 1);
    baseByKey.set(`${row.actorId}#${occ}`, { index: i, tickValue: row.tickValue });
  }

  const curSeen = new Map<string, number>();
  return current.slice(0, visibleRows).map((row, i) => {
    const occ = curSeen.get(row.actorId) ?? 0;
    curSeen.set(row.actorId, occ + 1);
    if (i === 0) return null;
    const base = baseByKey.get(`${row.actorId}#${occ}`);
    if (!base) {
      return { direction: 'up', delta: Math.max(1, baseline.length - i) };
    }
    const rankDelta = base.index - i;
    if (rankDelta > 0) return { direction: 'up', delta: rankDelta };
    if (rankDelta < 0) return { direction: 'down', delta: rankDelta };
    const tickDelta = base.tickValue - row.tickValue;
    if (tickDelta > 0) return { direction: 'up', delta: 0 };
    if (tickDelta < 0) return { direction: 'down', delta: 0 };
    return null;
  });
}

/**
 * True when `current` is a command-hover preview for the same turn as `baseline`
 * rather than a fresh turn advance (even when the same unit acts twice in a row).
 */
function isSameTurnPreview(baseline: readonly TurnPreview[], current: readonly TurnPreview[]): boolean {
  if (baseline.length === 0 || current.length === 0) return false;
  const actorId = current[0]!.actorId;
  if (baseline[0]!.actorId !== actorId) return false;
  if (baseline[0]!.tickValue !== current[0]!.tickValue) return false;

  const baseOther = new Map<string, number>();
  for (const row of baseline) {
    if (row.actorId !== actorId && !baseOther.has(row.actorId)) baseOther.set(row.actorId, row.tickValue);
  }
  const curOther = new Map<string, number>();
  for (const row of current) {
    if (row.actorId !== actorId && !curOther.has(row.actorId)) curOther.set(row.actorId, row.tickValue);
  }

  let shared = 0;
  let uniformDrop: number | null = null;
  let allDroppedUniformly = true;
  for (const [id, curTick] of curOther) {
    const baseTick = baseOther.get(id);
    if (baseTick === undefined) continue;
    shared++;
    const drop = baseTick - curTick;
    if (drop <= 0) {
      allDroppedUniformly = false;
      break;
    }
    if (uniformDrop === null) uniformDrop = drop;
    else if (drop !== uniformDrop) {
      allDroppedUniformly = false;
      break;
    }
  }
  if (shared > 0 && allDroppedUniformly) return false;
  return true;
}

/**
 * Font sizes `fitNames` may give a queue name plate, largest first, in the
 * 640x360 grid's own px.
 *
 * 5.6 is the legibility floor `ffx-hud.css` sets for a HUD label (14 device px
 * at 1600x900) and is what every name in the five chapters actually renders at
 * — the ladder exists for a name a later encounter brings that is one
 * unbreakable word wider than the 48px cap. 4.9 is 12 device px, below the
 * floor but still a readable plate, and a long name at 12px beats the same name
 * ellipsised to "Seymour F…".
 */
const NAME_SIZES = [5.6, 5.2, 4.9] as const;

/** Most lines a name plate may wrap to before `fitNames` steps the size down. */
const NAME_MAX_LINES = 3;

/** Vertical padding on `.ig-ctb__name`, both edges together (`ffx-hud.css`). */
const NAME_PAD_Y = 3.2;

/** `line-height` on `.ig-ctb__name` (`ffx-hud.css`). */
const NAME_LINE_HEIGHT = 1.16;

/** Not part of the Ink & Gold component set (no accent may compete with gold);
 * kept as small functional state dots so Overdrive-ready and a boss's charge
 * stage stay legible, using the same amber/red pair the FFX visual-bible used. */
const CHARGE_DOT: Record<1 | 2, string> = { 1: '#f2a33a', 2: '#e8412e' };

/**
 * The CTB / Act List, restyled onto Ink & Gold's `.ig-ctb` component
 * (`src/ui/inkgold/slabs.css`, spec "Components" > "CTB queue"): right
 * 44,112 @1440, 46px tiles cascading -8px further left per row, the current
 * actor's tile scaled up with a gold glow. Re-sorting is the renderer's only
 * job; `TurnPreview[]` from `predictTurnOrder()` already arrives sorted
 * ascending by `tickValue`.
 */
export class CtbList {
  readonly el: HTMLElement;

  /**
   * The size {@link fitNames} settled on for a given name, so the measuring
   * only happens once per name instead of on every render.
   *
   * The queue re-renders on every `sync` *and* on every `previewRank` while the
   * player moves the cursor, which is several times a second; measuring
   * `scrollHeight` forces a layout each time. The cast of a battle is a handful
   * of names and a name's fit depends on nothing but the name, so one
   * measurement each is all that is ever needed. The map is per-list, so a new
   * battle (a new `CtbList`) measures afresh.
   */
  private readonly fittedSizes = new Map<string, number>();
  /** Baseline forecast captured when a new turn opens; command-hover previews diff against this. */
  private baseline: readonly TurnPreview[] = [];

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'ig-ctb';
    this.el.dataset['role'] = 'ctb-list';
  }

  render(preview: TurnPreview[], combatants: Record<CombatantId, AnyCombatant>): void {
    const sameTurn = isSameTurnPreview(this.baseline, preview);
    const shifts = sameTurn ? computeCtbShifts(this.baseline, preview, VISIBLE_ROWS) : [];
    if (!sameTurn) {
      this.baseline = preview.slice();
    }
    const rows = preview
      .slice(0, VISIBLE_ROWS)
      .map((row, i, all) =>
        this.rowHtml(row, i, combatants, all.findIndex((r) => r.actorId === row.actorId) === i, shifts[i] ?? null),
      );
    const slide = ctbSlideOn() && this.el.isConnected;
    const before = slide ? measureRows(this.el) : null; // MF-13: where every row is drawn now (First)
    this.el.innerHTML = rows.join('');
    wirePortraitFallbacks(this.el);
    this.fitNames();
    if (before) slideRows(this.el, before); // Last, Invert, Play
  }

  /**
   * Fit every name plate inside the 48px cap without ellipsis.
   *
   * The plate wraps (`ffx-hud.css` sets `white-space: normal`), so the only
   * thing that can still overflow is a name whose *longest single word* is
   * wider than the cap, or one that needs more than {@link NAME_MAX_LINES}.
   * Both are answered by stepping the font down {@link NAME_SIZES} until the
   * measured `scrollHeight`/`scrollWidth` fit, and the smallest rung is used if
   * none do — a slightly small plate still reads, a clipped one does not.
   *
   * jsdom reports 0 for every box, so the loop takes the first rung there and
   * the plate renders at full size, which is what the unit tests assert.
   */
  private fitNames(): void {
    for (const el of this.el.querySelectorAll<HTMLElement>('.ig-ctb__name')) {
      const name = el.textContent ?? '';
      const cached = this.fittedSizes.get(name);
      if (cached !== undefined) {
        el.style.setProperty('--ffx-ctb-name-size', `${cached}px`);
        continue;
      }
      let chosen = NAME_SIZES[NAME_SIZES.length - 1]!;
      for (const size of NAME_SIZES) {
        el.style.setProperty('--ffx-ctb-name-size', `${size}px`);
        const maxHeight = NAME_PAD_Y + size * NAME_LINE_HEIGHT * NAME_MAX_LINES + 0.5;
        if (el.scrollHeight <= maxHeight && el.scrollWidth <= el.clientWidth + 0.5) {
          chosen = size;
          break;
        }
      }
      el.style.setProperty('--ffx-ctb-name-size', `${chosen}px`);
      this.fittedSizes.set(name, chosen);
    }
  }

  private rowHtml(
    row: TurnPreview,
    i: number,
    combatants: Record<CombatantId, AnyCombatant>,
    first: boolean,
    shift: CtbRowShift | null,
  ): string {
    const current = i === 0;
    const combatant = combatants[row.actorId];
    const name = combatant?.name ?? row.actorId;
    const side = row.isParty ? 'party' : 'enemy';
    const rowCls = [
      'ig-ctb__row',
      shift ? `ig-ctb__row--shift-${shift.direction}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const tileCls = [
      'ig-ctb__tile',
      !row.isParty ? 'ig-ctb__tile--enemy' : '',
      current ? 'ig-ctb__tile--now' : '',
      shift ? `ig-ctb__tile--shift-${shift.direction}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    // Enemy `TurnPreview` rows never carry `portraitKey` (`EnemyDef` has no
    // such field) — the letter tag was the only identity the tile showed.
    // Resolve one here: try the dedicated `portraits/<id>.png` first
    // (`resolvePortraitKey` covers the one id/file mismatch, Seymour Flux),
    // then fall to a crop of the enemy's own idle painting via `bodyId`
    // (`combatant.spriteKey`, since a multi-form boss's idle art is keyed by
    // form — `yunalesca-1`/`-2`/`-3` — not by its one shared fight id).
    // An aeon's combatant carries no `portraitKey` (PR-0176): its tile takes
    // its own `portraits/<aeon>.png` over a crop of its idle painting, through
    // `resolvePortraitKey` so the unapproved navy Yojimbo stays out (D-054).
    // Its idle crop is skipped for the same reason as the portrait: Yojimbo's
    // `characters/yojimbo/idle.png` is that same navy painting.
    const aeon = combatant?.side === 'aeon';
    const face = aeon
      ? aeonChipHtml(combatant?.spriteKey ?? row.actorId, name, row.portraitKey)
      : row.isParty
      ? portraitChipHtml(row.portraitKey, name, tintFor(side))
      : portraitChipHtml(row.portraitKey ?? resolvePortraitKey(row.actorId), name, tintFor(side), combatant?.spriteKey ?? row.actorId);
    const tag = row.letterTag ? `<span class="ig-ctb__tag">${escapeHtml(row.letterTag)}</span>` : '';
    const od = row.overdriveReady
      ? `<span class="ffx-ctb-od" title="Overdrive ready"></span>`
      : '';
    const charge = row.chargeStage
      ? `<span class="ffx-ctb-charge" style="background:${CHARGE_DOT[row.chargeStage]}" title="Charging"></span>`
      : '';
    const shiftBadge = shift
      ? `<span class="ffx-ctb-shift ffx-ctb-shift--${shift.direction}" aria-label="${shift.direction === 'up' ? 'Earlier turn' : 'Later turn'}" title="${shift.direction === 'up' ? 'Earlier turn' : 'Later turn'}">${shift.direction === 'up' ? '▲' : '▼'}</span>`
      : '';
    const shiftAttrs = shift
      ? ` data-shift="${shift.direction}"${shift.delta !== 0 ? ` data-shift-delta="${shift.delta > 0 ? '+' : ''}${shift.delta}"` : ''}`
      : '';
    // Status display O2 (2026-09-29): medallions beside the name, on each unit's first row only
    // (the approved mockup; the old single-colour dots are replaced). `ui/common/statusRows.ts`.
    const statusHtml = first ? ffxCtbIconsHtml(combatant) : '';
    return `<div class="${rowCls}" style="transform:translateX(calc(var(--ig-ctb-step) * ${i}))" data-actor="${escapeHtml(row.actorId)}"${shiftAttrs}>
      ${statusHtml}<span class="ig-ctb__name">${escapeHtml(name)}</span>
      <span class="${tileCls}">${face}${tag}${od}${charge}${shiftBadge}</span>
    </div>`;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
