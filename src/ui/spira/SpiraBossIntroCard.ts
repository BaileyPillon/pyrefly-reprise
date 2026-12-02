/**
 * 2026 AAA Cinematic Boss Intro Title Cards & OVERKILL! Crest Stamp
 * (`src/ui/spira/SpiraBossIntroCard.ts`).
 *
 * - Non-blocking (`pointer-events: none`) FFVII Rebirth x FFX HD theatrical boss
 *   title banner that glides into the upper-center safe zone when a Flagship 3D
 *   battle opens, holds for ~2.5s, and dissolves cleanly out.
 * - Authentic FFX / FFX-2 Sensor affinity intel chips for all 6 Flagship 3D bosses.
 * - Razor-sharp metallic gold-cyan `OVERKILL!` Spiran crest stamp with radial
 *   light rays (`showOverkillStamp`) for lethal boss / final enemy finishers.
 * - Full `prefers-reduced-motion` & `.reduce-motion` compliance, zero input
 *   interception, and 100% deterministic DOM + timer cleanup.
 */

import './spira-boss-intro.css';
import type { BattleState } from '../../battle/common/types.ts';
import { WENDIGO_CHAPTER_ID } from '../../data/ffx/wendigo-ids.ts';
import { escapeHtml } from '../common/html.ts';

export type SensorChipTone = 'weak' | 'immune' | 'phase';

export interface BossSensorChip {
  readonly label: string;
  readonly tone: SensorChipTone;
}

export interface BossIntroMeta {
  readonly chapterId: string;
  readonly game: 'ffx' | 'ffx2';
  readonly eyebrow: string;
  readonly title: string;
  readonly epithet: string;
  readonly chips: readonly BossSensorChip[];
}

export interface SpiraBossIntroOptions {
  readonly chapterId?: string;
  readonly game?: 'ffx' | 'ffx2';
  readonly eyebrow?: string;
  readonly title?: string;
  readonly epithet?: string;
  readonly chips?: readonly BossSensorChip[];
  /** Visible hold time in ms before dissolving out (default: 2500ms). */
  readonly holdMs?: number;
  readonly reducedMotion?: boolean;
}

export interface OverkillStampOptions {
  readonly damage?: number;
  readonly bossName?: string;
  readonly reducedMotion?: boolean;
  /** Total lifetime including dissolve fade in ms (default: 1800ms). */
  readonly durationMs?: number;
}

const DEFAULT_INTRO_HOLD_MS = 2500;
const INTRO_FADE_MS = 460;
const DEFAULT_OVERKILL_MS = 1800;
const OVERKILL_FADE_MS = 420;

const WENDIGO_META: BossIntroMeta = {
  chapterId: WENDIGO_CHAPTER_ID,
  game: 'ffx',
  eyebrow: 'LAKE MACALANIA · FROZEN BASIN',
  title: 'WENDIGO',
  epithet: 'Beast of Macalania',
  chips: [
    { label: 'Counter Stance', tone: 'phase' },
    { label: 'Vulnerable: Power Break', tone: 'weak' },
    { label: 'Immune: Slow & Poison', tone: 'immune' },
  ],
};

const EVRAE_META: BossIntroMeta = {
  chapterId: 'evrae-airship',
  game: 'ffx',
  eyebrow: 'AIRSHIP FAHRENHEIT · OPEN SKY',
  title: 'EVRAE',
  epithet: 'Guardian Wyrm of Bevelle',
  chips: [
    { label: 'Halves Elements', tone: 'immune' },
    { label: 'Airship Range Shift', tone: 'phase' },
    { label: 'Vulnerable: Slow & Delay', tone: 'weak' },
  ],
};

const SEYMOUR_FLUX_META: BossIntroMeta = {
  chapterId: 'seymour-flux',
  game: 'ffx',
  eyebrow: 'MT. GAGAZET · MOUNTAIN GATE',
  title: 'SEYMOUR FLUX',
  epithet: 'Maester of the Unsent',
  chips: [
    { label: 'Vulnerable: Poison', tone: 'weak' },
    { label: 'Linked: Mortiorchis', tone: 'phase' },
    { label: 'Immune: Breaks & Gravity', tone: 'immune' },
  ],
};

const YUNALESCA_META: BossIntroMeta = {
  chapterId: 'yunalesca',
  game: 'ffx',
  eyebrow: 'ZANARKAND DOME · HALL OF THE FAYTH',
  title: 'LADY YUNALESCA',
  epithet: 'First High Summoner',
  chips: [
    { label: 'Three-Form Phase Shift', tone: 'phase' },
    { label: 'Inflicts: Zombie', tone: 'phase' },
    { label: 'Immune: Statuses & Gravity', tone: 'immune' },
  ],
};

const BFA_META: BossIntroMeta = {
  chapterId: 'braskas-final-aeon',
  game: 'ffx',
  eyebrow: "INSIDE SIN · THE DREAM'S END",
  title: "BRASKA'S FINAL AEON",
  epithet: 'Guardian of the Final Summoning',
  chips: [
    { label: 'Two-Form Phase Shift', tone: 'phase' },
    { label: 'Linked: Yu Pagodas', tone: 'phase' },
    { label: 'Vulnerable: Zombie & Breaks', tone: 'weak' },
    { label: 'Immune: Delay & Gravity', tone: 'immune' },
  ],
};

const DARK_BAHAMUT_META: BossIntroMeta = {
  chapterId: 'ffx2-bahamut',
  game: 'ffx2',
  eyebrow: 'BEVELLE UNDERGROUND · FALLEN TEMPLE',
  title: 'DARK BAHAMUT',
  epithet: 'Fallen Fayth of Bevelle',
  chips: [
    { label: 'Vulnerable: Magic & Breaks', tone: 'weak' },
    { label: 'Mega Flare Countdown', tone: 'phase' },
    { label: 'Immune: Gravity & Delay', tone: 'immune' },
  ],
};

/** Bespoke lore-accurate metadata for all 6 Flagship 3D bosses (plus scene/experiment aliases). */
export const BOSS_INTRO_CARDS: Readonly<Record<string, BossIntroMeta>> = {
  [WENDIGO_CHAPTER_ID]: WENDIGO_META,
  'wendigo-lake': WENDIGO_META,
  'evrae-airship': EVRAE_META,
  'seymour-flux': SEYMOUR_FLUX_META,
  yunalesca: YUNALESCA_META,
  'braskas-final-aeon': BFA_META,
  'ffx2-bahamut': DARK_BAHAMUT_META,
  'exp-yrp-3d': DARK_BAHAMUT_META,
};

/** Resolve bespoke Flagship 3D boss intro metadata by chapter or scene id. */
export function getBossIntroMeta(chapterId: string): BossIntroMeta | null {
  if (!chapterId) return null;
  const direct = BOSS_INTRO_CARDS[chapterId];
  if (direct) return direct;
  return BOSS_INTRO_CARDS[chapterId.toLowerCase()] ?? null;
}

function prefersReducedMotion(explicit?: boolean): boolean {
  if (explicit === true) return true;
  if (typeof document !== 'undefined' && document.documentElement?.classList?.contains('reduce-motion')) {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }
  return false;
}

const activeIntroByRoot = new WeakMap<HTMLElement, SpiraBossIntroCard>();
const activeOverkillCleanupByRoot = new WeakMap<HTMLElement, () => void>();

export class SpiraBossIntroCard {
  readonly el: HTMLElement | null = null;
  private readonly root: HTMLElement;
  private readonly holdMs: number;
  private readonly reduced: boolean;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private removeTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(root: HTMLElement, opts: SpiraBossIntroOptions = {}) {
    this.root = root;
    this.holdMs = Math.max(250, opts.holdMs ?? DEFAULT_INTRO_HOLD_MS);
    this.reduced = prefersReducedMotion(opts.reducedMotion);

    if (typeof document === 'undefined') return;

    const base = opts.chapterId ? getBossIntroMeta(opts.chapterId) : null;
    const game = opts.game ?? base?.game ?? 'ffx';
    const eyebrow = (opts.eyebrow ?? base?.eyebrow ?? 'SPIRA · BOSS ENCOUNTER').trim();
    const title = (opts.title ?? base?.title ?? 'GUARDIAN OF SPIRA').trim();
    const epithet = (opts.epithet ?? base?.epithet ?? '').trim();
    const chips = opts.chips ?? base?.chips ?? [];

    const el = document.createElement('div');
    el.className = [
      'spira-boss-intro',
      game === 'ffx2' ? 'spira-boss-intro--ffx2' : '',
      this.reduced ? 'spira-boss-intro--reduced' : '',
    ]
      .filter(Boolean)
      .join(' ');
    el.dataset['role'] = 'spira-boss-intro';
    if (opts.chapterId) el.dataset['chapter'] = opts.chapterId;
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');

    const chipsHtml =
      chips.length > 0
        ? `<div class="spira-boss-intro__chips" data-role="spira-boss-chips">${chips
            .map(
              (c) =>
                `<span class="spira-boss-intro__chip spira-boss-intro__chip--${escapeHtml(c.tone)}">${escapeHtml(c.label)}</span>`,
            )
            .join('')}</div>`
        : '';

    const epithetHtml = epithet
      ? `<p class="spira-boss-intro__epithet">${escapeHtml(epithet)}</p>`
      : '';

    el.innerHTML =
      `<div class="spira-boss-intro__veil">` +
      `<div class="spira-boss-intro__halo" aria-hidden="true"></div>` +
      `<div class="spira-boss-intro__sheen" aria-hidden="true"></div>` +
      `<div class="spira-boss-intro__content">` +
      `<div class="spira-boss-intro__eyebrow">` +
      `<span class="spira-boss-intro__eyebrow-gem" aria-hidden="true"></span>` +
      `<span>${escapeHtml(eyebrow)}</span>` +
      `<span class="spira-boss-intro__eyebrow-gem" aria-hidden="true"></span>` +
      `</div>` +
      `<h2 class="spira-boss-intro__title">${escapeHtml(title)}</h2>` +
      `<div class="spira-boss-intro__rule" aria-hidden="true">` +
      `<span class="spira-boss-intro__rule-line"></span>` +
      `<span class="spira-boss-intro__gem"></span>` +
      `<span class="spira-boss-intro__rule-line spira-boss-intro__rule-line--right"></span>` +
      `</div>` +
      epithetHtml +
      chipsHtml +
      `</div>` +
      `</div>`;

    this.el = el;
  }

  /** Mount the non-blocking banner into the root container and schedule clean dissolve-out. */
  show(): this {
    if (this.disposed || !this.el) return this;
    const prev = activeIntroByRoot.get(this.root);
    if (prev && prev !== this) prev.dispose();
    activeIntroByRoot.set(this.root, this);

    if (!this.el.parentElement) {
      this.root.appendChild(this.el);
    }

    this.clearTimers();
    const fadeMs = this.reduced ? 220 : INTRO_FADE_MS;
    this.holdTimer = setTimeout(() => {
      this.holdTimer = null;
      if (this.disposed || !this.el) return;
      this.el.classList.add('spira-boss-intro--out');
      this.removeTimer = setTimeout(() => {
        this.removeTimer = null;
        this.dispose();
      }, fadeMs);
    }, this.holdMs);

    return this;
  }

  /** Immediately cancel timers and remove the banner from the DOM. */
  dismiss(): void {
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearTimers();
    if (activeIntroByRoot.get(this.root) === this) {
      activeIntroByRoot.delete(this.root);
    }
    this.el?.remove();
  }

  private clearTimers(): void {
    if (this.holdTimer !== null) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    if (this.removeTimer !== null) {
      clearTimeout(this.removeTimer);
      this.removeTimer = null;
    }
  }
}

/** Convenience helper to mount and show a Flagship 3D Boss Intro Title Card on `root`. */
export function showBossIntroCard(
  root: HTMLElement,
  chapterId: string,
  opts: Omit<SpiraBossIntroOptions, 'chapterId'> = {},
): SpiraBossIntroCard {
  return new SpiraBossIntroCard(root, { ...opts, chapterId }).show();
}

/**
 * Fire a non-blocking, razor-sharp metallic gold-cyan `OVERKILL!` Spiran crest stamp
 * with radial starburst light rays in the upper-center viewport (~1.8s lifetime).
 *
 * Returns a deterministic cleanup function that cancels pending timers and removes the node.
 */
export function showOverkillStamp(root: HTMLElement, opts: OverkillStampOptions = {}): () => void {
  if (typeof document === 'undefined' || !root) {
    return () => undefined;
  }

  // Replace any active Overkill stamp on this root cleanly so repeated blows never stack.
  activeOverkillCleanupByRoot.get(root)?.();

  const reduced = prefersReducedMotion(opts.reducedMotion);
  const totalMs = Math.max(600, opts.durationMs ?? DEFAULT_OVERKILL_MS);
  const fadeMs = reduced ? 220 : OVERKILL_FADE_MS;
  const holdMs = Math.max(200, totalMs - fadeMs);

  const el = document.createElement('div');
  el.className = reduced ? 'spira-overkill spira-overkill--reduced' : 'spira-overkill';
  el.dataset['role'] = 'spira-overkill';
  el.setAttribute('aria-live', 'polite');

  const dmg = typeof opts.damage === 'number' && Number.isFinite(opts.damage) && opts.damage > 0
    ? Math.round(opts.damage).toLocaleString('en-US')
    : null;
  const boss = opts.bossName?.trim();
  const subParts: string[] = [];
  if (dmg) subParts.push(`${dmg} DMG`);
  if (boss) subParts.push(boss.toUpperCase());
  subParts.push('AP ×1.5');

  el.innerHTML =
    `<div class="spira-overkill__rays" aria-hidden="true"></div>` +
    `<div class="spira-overkill__badge">` +
    `<div class="spira-overkill__flare" aria-hidden="true"></div>` +
    `<div class="spira-overkill__label">OVERKILL!</div>` +
    `</div>` +
    `<div class="spira-overkill__sub">${escapeHtml(subParts.join(' · '))}</div>`;

  root.appendChild(el);

  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let removeTimer: ReturnType<typeof setTimeout> | null = null;
  let cleaned = false;

  const cleanup = (): void => {
    if (cleaned) return;
    cleaned = true;
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    if (removeTimer !== null) {
      clearTimeout(removeTimer);
      removeTimer = null;
    }
    if (activeOverkillCleanupByRoot.get(root) === cleanup) {
      activeOverkillCleanupByRoot.delete(root);
    }
    el.remove();
  };

  activeOverkillCleanupByRoot.set(root, cleanup);

  holdTimer = setTimeout(() => {
    holdTimer = null;
    if (cleaned) return;
    el.classList.add('spira-overkill--out');
    removeTimer = setTimeout(() => {
      removeTimer = null;
      cleanup();
    }, fadeMs);
  }, holdMs);

  return cleanup;
}

export interface OverkillTriggerHit {
  readonly targetId: string;
  readonly damage?: number;
  readonly bossName?: string;
}

export interface OverkillWatcher {
  scan(liveState: Readonly<BattleState>, bossId: string | undefined, remainingEnemyHp: number): OverkillTriggerHit | null;
  reset(): void;
}

/**
 * Stateful battle-log watcher that detects authentic FFX Overkill blows, boss
 * finishers (Overdrive / high damage / victory blow), and chained-link resets.
 */
export function createOverkillWatcher(): OverkillWatcher {
  let cursor = 0;
  let lastActionWasOverdrive = false;
  let lastEnemyDamage = 0;
  const shownIds = new Set<string>();

  return {
    scan(liveState, bossId, remainingEnemyHp) {
      const log = liveState.log;
      if (!Array.isArray(log)) return null;
      if (log.length < cursor) {
        cursor = 0;
        lastActionWasOverdrive = false;
        lastEnemyDamage = 0;
        shownIds.clear();
      }
      let hit: OverkillTriggerHit | null = null;
      for (let i = cursor; i < log.length; i++) {
        const ev = log[i];
        if (!ev) continue;
        if (ev.type === 'action-start') {
          lastActionWasOverdrive = ev.command?.kind === 'overdrive' || ev.command?.kind === 'summon';
        } else if (ev.type === 'damage') {
          const target = liveState.combatants[ev.targetId];
          if (target?.side === 'enemy') {
            if (ev.amount > 0) lastEnemyDamage = ev.amount;
            if (ev.overkill === true && !shownIds.has(ev.targetId)) {
              shownIds.add(ev.targetId);
              hit = { targetId: ev.targetId, damage: ev.amount, bossName: target.name };
            }
          }
        } else if (ev.type === 'ko') {
          const target = liveState.combatants[ev.targetId];
          if (target?.side === 'enemy' && !shownIds.has(ev.targetId)) {
            const isHeadline = ev.targetId === bossId || remainingEnemyHp <= 0;
            const strongFinish = lastActionWasOverdrive || lastEnemyDamage >= 1400 || remainingEnemyHp <= 0;
            if (isHeadline && strongFinish) {
              shownIds.add(ev.targetId);
              hit = {
                targetId: ev.targetId,
                ...(lastEnemyDamage > 0 ? { damage: lastEnemyDamage } : {}),
                bossName: target.name,
              };
            }
          }
        } else if (ev.type === 'victory') {
          const first = ev.result?.overkilled?.find((id) => !shownIds.has(id));
          if (first) {
            shownIds.add(first);
            const target = liveState.combatants[first];
            hit = {
              targetId: first,
              ...(lastEnemyDamage > 0 ? { damage: lastEnemyDamage } : {}),
              ...(target?.name ? { bossName: target.name } : {}),
            };
          }
        }
      }
      cursor = log.length;
      return hit;
    },
    reset() {
      cursor = 0;
      lastActionWasOverdrive = false;
      lastEnemyDamage = 0;
      shownIds.clear();
    },
  };
}

export interface SpiraIntroPreviewApi {
  showIntro: (chapterId?: string) => void;
  showOverkill: (damage?: number, bossName?: string) => void;
  playSweep: () => void;
  clear: () => void;
}

/** Register `window.__spiraIntroPreview` safely and return an identity-checked unbind callback. */
export function bindSpiraIntroPreview(api: SpiraIntroPreviewApi): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const w = window as unknown as { __spiraIntroPreview?: SpiraIntroPreviewApi };
  w.__spiraIntroPreview = api;
  return () => {
    if (w.__spiraIntroPreview === api) {
      delete w.__spiraIntroPreview;
    }
  };
}
