/**
 * Teaching, wrapped around a battle HUD instead of built into one.
 *
 * {@link withCoach} takes the real `HudPort` and returns one that behaves
 * identically except that, the first time a mechanic is genuinely real, it puts
 * one line from `coachCopy.ts` on screen. Everything else is delegation.
 *
 * ## Why a wrapper and not an edit to the two HUDs
 *
 * `FFXBattleHud` and `FFX2BattleHud` already run five text surfaces between
 * them and are the two files every other onboarding defect in round 02 lives
 * in. A wrapper keeps the whole feature in one folder that
 * `node tools/orphans.mjs` can see, keeps both HUDs' line counts where they
 * are, and — the part that matters — makes the FFX/FFX-2 difference a single
 * readable branch instead of two divergent edits nobody can diff.
 *
 * ## Keyed by mechanic, not by chapter
 *
 * `docs/plans/onboarding-review.md` REQUIRED 1: a first-timer who opens the
 * board and picks Chapter 3 must be taught the same things as one who starts at
 * Chapter 1, and nothing may be authored against the unbuilt Macalania and
 * Leblanc chapters. So the triggers are situations, not places:
 *
 * | mark | fires when | game |
 * |---|---|---|
 * | `ffx-turn-order` | the command menu opens for the first time | FFX |
 * | `ffx-overdrive` | an Overdrive row is first offered and enabled | FFX |
 * | `ffx-aeon` | a Summon row is first offered and enabled | FFX |
 * | `ffx-omnis-disc` | the card's top row first turns a disc (`coachDisc.ts`) | FFX, Ch. XII |
 * | `ffx2-gauge` | the command menu opens for the first time | FFX-2 |
 * | `ffx2-dressphere` | the first `spherechange` event | FFX-2 |
 * | `ffx2-chain` | the first `chain` event above 1 | FFX-2 |
 *
 * ## What is never allowed to happen
 *
 * - **An FFX-2 fight is never held.** Every X-2 path here returns or resolves
 *   without awaiting the line, and the inner HUD's menu is opened in the *same
 *   turn of the event loop* as the line goes up; `onEvent` returns `undefined`,
 *   so the presenter does not wait for it either. Teaching costs an X-2 fight
 *   nothing (`research/ffx-vs-ffx2-presentation.md` §4.2 / FC-4). What this
 *   layer does **not** claim is anything about the engine's own clock during
 *   command input — see the badge note in `CoachMark.ts`.
 * - **A game never shows the other's speaker.** `marksFor(game)` is the only
 *   source of a line, so an FFX chapter cannot reach Rikku's deck.
 * - **Two surfaces are never up at once** (REQUIRED 4). One live mark, and the
 *   advisor card stands down under it (`coach.css`).
 * - **Nothing appears with coaching off**, by the player's own switch or by the
 *   harness's (`coachState.ts`).
 */

import type {
  AtbSnapshot,
  AvailableCommand,
  BattleEvent,
  BattleState,
  Command,
  CombatantId,
  GameId,
  MinigameKind,
  MinigameResult,
  TurnPreview,
} from '../../battle/common/types.ts';
import type { ActingSignal, HudPort, LayoutProjector, TargetingPort } from '../../engine/HudPort.ts';
import { readSetting } from '../../app/SaveData.ts';
import { CoachMark } from './CoachMark.ts';
import {
  coachSpeakerContext,
  ffx2GaugeBody,
  marksFor,
  type CoachMark as CoachMarkDef,
  type CoachMarkId,
  type CoachSpeakerPresence,
} from './coachCopy.ts';
import { turnOrderBodyFor } from './turnOrderLine.ts';
import { BeatHold, beatUp } from './coachHold.ts';
import { ActorRects, keepMarkClear } from './coachActorAvoid.ts';
import { ffx2CoachClock, markSeen, shouldShow } from './coachState.ts';
import { DiscWatch } from './coachDisc.ts';
import { firstRunBattleBegan, firstRunTurnGuide } from './firstRunGuide.ts'; // O2 (D-289): step 3 wears FFX's first line
import type { IntentSource } from '../common/EnemyIntent.ts';

/**
 * `setIntentSource` is not part of the typed `HudPort` (see `EnemyIntent.ts`'s
 * own `IntentAwareHud`), so `attachEnemyIntent` duck-types it; `BattleScreen`
 * always hands it this `CoachedHud` (`withCoach`), never the concrete HUD, and
 * before this wrapper forwarded it the real panel was never wired to an engine
 * (PR-0090, both games, round 09). Duck-typed on this side too.
 */
interface IntentAwareHud {
  setIntentSource?(source: IntentSource | null): void;
  /** See {@link CoachedHud.setIntentSuspended} — the same wrapper hole, PR-0122. */
  setIntentSuspended?(suspended: boolean): void;
}

export interface CoachLayerOptions {
  /** Drop the fades. Defaults to `Settings.reduceMotion`. */
  reduceMotion?: boolean;
  setTimer?: (fn: () => void, ms: number) => number; // injectable clock, for the unit tests' fake timers
  clearTimer?: (handle: number) => void;
  /**
   * FFX-2's ATB clock mode, for `ffx2-gauge`'s mode-aware body (see
   * `chooseCommand`'s `withResolvedBody`). Defaults to the save's own
   * `ffx2CoachClock()` ('hold' is `?wait=hold`); injectable so a unit test
   * can pick 'active' without a `SaveStore` — this file's own tests assume
   * `activeSave()` stays null throughout.
   */
  ffx2AtbMode?: 'active' | 'wait' | 'hold';
  /**
   * The chapter being fought (release 62, PR-0487, FFX only): Auron's first-command line is keyed by chapter (`turnOrderLine.ts`), a chapter without a line shows none.
   * Unset (a unit test, a harness): the line as `coachCopy.ts` has it, whatever the chapter.
   */
  chapterId?: string;
}

/**
 * Which mark, if any, the command menu about to open should carry.
 *
 * Pure so it can be asserted without a DOM: hand it a game, the rows the engine
 * offered and a "has this been seen?" predicate, and it answers with the one
 * line to show — or null. The order inside a game is the deck's order, so the
 * most basic lesson always wins a tie. FFX: with `chapterId` given, a chapter that has no first-command line shows none (`turnOrderLine.ts`).
 */
export function markForMenu(
  game: GameId,
  commands: readonly AvailableCommand[],
  seen: (id: CoachMarkId) => boolean,
  chapterId?: string,
): CoachMarkDef | null {
  const offers = (kind: Command['kind']): boolean =>
    commands.some((c) => c.enabled && c.command.kind === kind);
  for (const mark of marksFor(game)) {
    if (seen(mark.id)) continue;
    if (mark.id === 'ffx-turn-order') {
      if (chapterId !== undefined && turnOrderBodyFor(chapterId) === null) continue; // PR-0487: no true line for this chapter's first menu
      return mark;
    }
    if (mark.id === 'ffx2-gauge') return mark;
    if (mark.id === 'ffx-overdrive' && offers('overdrive')) return mark;
    if (mark.id === 'ffx-aeon' && offers('summon')) return mark;
  }
  return null;
}

/**
 * Which mark an event should carry. FFX-2 only — FFX teaches at the menu,
 * where the player is deciding and nothing is running.
 */
export function markForEvent(
  game: GameId,
  event: BattleEvent,
  seen: (id: CoachMarkId) => boolean,
): CoachMarkDef | null {
  if (game !== 'ffx2') return null;
  const want: CoachMarkId | null =
    event.type === 'spherechange'
      ? 'ffx2-dressphere'
      : event.type === 'chain' && event.count > 1
        ? 'ffx2-chain'
        : null;
  if (!want || seen(want)) return null;
  return marksFor(game).find((m) => m.id === want) ?? null;
}

const SPIRA_COACH_STYLE = `
.coach-layer .coach-mark:not(.coach-mark--guide) {
  max-width: min(460px, 60vw);
  min-width: 240px;
  padding: 9px 15px 8px;
  background: linear-gradient(155deg, rgba(10, 14, 24, 0.84), rgba(6, 9, 16, 0.90));
  backdrop-filter: blur(18px) saturate(1.25);
  -webkit-backdrop-filter: blur(18px) saturate(1.25);
  border: 1px solid rgba(235, 198, 114, 0.28);
  border-left: 2px solid rgba(241, 205, 122, 0.82);
  border-radius: 4px;
  box-shadow: 0 12px 34px rgba(2, 5, 14, 0.62), inset 0 1px 0 rgba(245, 222, 164, 0.14);
}
.coach-layer .coach-mark[data-game='ffx']:not(.coach-mark--guide) {
  bottom: 14px;
}
.coach-layer .coach-mark[data-game='ffx2']:not(.coach-mark--guide) {
  bottom: 14px;
  background: linear-gradient(155deg, rgba(24, 11, 36, 0.86), rgba(12, 6, 22, 0.92));
  border-color: rgba(255, 184, 220, 0.30);
  border-left-color: rgba(255, 159, 208, 0.85);
}
.coach-layer .coach-mark:not(.coach-mark--guide) .coach-mark__who {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 11px;
  letter-spacing: 0.24em;
  margin-bottom: 4px;
}
.coach-layer .coach-mark__ctx {
  font-weight: 600;
  font-size: 10px;
  letter-spacing: 0.18em;
  color: rgba(232, 224, 204, 0.64);
}
.coach-layer .coach-mark:not(.coach-mark--guide) .coach-mark__body {
  font-size: 15px;
  line-height: 1.32;
  color: rgba(246, 243, 236, 0.95);
}
.coach-layer .coach-mark:not(.coach-mark--guide) .coach-mark__foot {
  margin-top: 6px;
  padding-top: 5px;
  border-top-color: rgba(235, 198, 114, 0.16);
  font-size: 11px;
  color: rgba(226, 220, 206, 0.66);
}
@media (max-width: 900px) {
  .coach-layer .coach-mark[data-game='ffx']:not(.coach-mark--guide),
  .coach-layer .coach-mark[data-game='ffx2']:not(.coach-mark--guide) {
    bottom: auto;
    max-width: min(340px, 88vw);
    min-width: 0;
  }
}
`;

class CoachedHud implements HudPort {
  private layer: HTMLElement | null = null;
  private live: CoachMark | null = null;
  private liveDef: CoachMarkDef | null = null;
  /** The girl whose X-2 command menu raised {@link live}, if a menu raised it. */
  private liveOwner: CombatantId | null = null;
  /** Whether FFX's Auron or FFX-2's Rikku is fielded on the front line, in reserve, or off-field counsel. */
  private speakerPresence: CoachSpeakerPresence = 'fielded';
  /** PR-0119: a mark waits while a mid-battle beat's card is up (`coachHold.ts`). */
  private readonly hold = new BeatHold(() => beatUp(this.layer));
  private readonly actors = new ActorRects(); // PR-0237: the fighters a line keeps off
  private readonly disc = new DiscWatch(); // D-216: Chapter XII's disc line

  constructor(
    private readonly game: GameId,
    private readonly inner: HudPort,
    private readonly opts: CoachLayerOptions,
  ) {}

  // ------------------------------------------------------------ delegation

  mount(root: HTMLElement): void {
    this.inner.mount(root);
    const layer = document.createElement('div');
    layer.className = 'coach-layer';
    layer.dataset['role'] = 'coach-layer';
    const style = document.createElement('style');
    style.dataset['spiraCoach'] = '1';
    style.textContent = SPIRA_COACH_STYLE;
    layer.appendChild(style);
    root.appendChild(layer);
    this.layer = layer;
    firstRunBattleBegan(this.game);
  }

  unmount(): void {
    this.clear();
    this.layer?.remove();
    this.layer = null;
    this.inner.unmount();
  }

  sync(state: BattleState, preview: TurnPreview[] | AtbSnapshot): void {
    this.inner.sync(state, preview);
    this.actors.track(state);
    this.disc.track(state);
    if (Array.isArray(state?.activeIds)) {
      const mentorId = this.game === 'ffx' ? 'auron' : 'rikku';
      if (state.activeIds.includes(mentorId)) this.speakerPresence = 'fielded';
      else if (Array.isArray(state.reserveIds) && state.reserveIds.includes(mentorId)) this.speakerPresence = 'reserve';
      else this.speakerPresence = 'counsel';
    }
  }

  syncVitals(state: BattleState): void {
    this.inner.syncVitals?.(state);
  }

  // The optional FFX-2 clock methods (and `onMenuLevel` below). A wrapper that leaves an optional `HudPort`
  // method out hides it from the presenter: until the Wait-mode repair pass the Active pump's `syncGauges`
  // never reached the real HUD (the bars stood still under an open menu while the clock ran), a torn-down
  // menu's `closeCommandMenu` never released its keyboard claim, and the mode chip was never told Wait from
  // Active. `ffx2-wait-mode-repair.test.ts`.

  syncGauges(snapshot: AtbSnapshot): void {
    this.inner.syncGauges?.(snapshot);
  }

  // PR-0104 (FFX-2 only), the same wrapper hole a sixth time: the chip naming a girl's charging command.
  syncQueued(state: BattleState): void {
    this.inner.syncQueued?.(state);
  }

  closeCommandMenu(): void {
    this.inner.closeCommandMenu?.();
  }

  setAtbMode(mode: 'wait' | 'active'): void {
    this.inner.setAtbMode?.(mode);
  }

  // Wait's split (§1.5): the menu level, the same wrapper hole a third time.
  onMenuLevel(listener: (level: 'top' | 'deep') => void): () => void {
    return this.inner.onMenuLevel?.(listener) ?? (() => undefined);
  }
  // B2's acting signal (PR-0157 FFX, A-15 FFX-2), the same hole a fourth time: `coached-hud-acting.test.ts`.
  setActing(signal: ActingSignal): void { this.inner.setActing?.(signal); }
  // Advisor v4's duck-typed card probe (`app/advisorV4/wiring.ts`), the same hole a fifth time: `advisor-v4-coach-wrapper.test.ts`.
  get moveAdvisor(): unknown { return (this.inner as { moveAdvisor?: unknown }).moveAdvisor; }

  // PR-0090: forwards `attachEnemyIntent`'s duck-typed wiring to the real HUD. Always present (not
  // `?.`-guarded on this side) so a HUD mock that lacks it still gets `undefined` from the inner call,
  // and `attachEnemyIntent`'s `typeof h.setIntentSource === 'function'` probe sees a real function on
  // every `CoachedHud`, in both games.
  setIntentSource(source: IntentSource | null): void {
    (this.inner as IntentAwareHud).setIntentSource?.(source);
  }

  /**
   * PR-0122, the same wrapper hole as `setIntentSource` (PR-0090): `BattleScreen.openPause` calls
   * `EnemyIntent.setIntentSuspended(this.hud, paused)`, and `this.hud` is always this wrapper. Left
   * out, the duck-typed probe finds nothing here and the slab paints over the pause (round 09, live).
   */
  setIntentSuspended(suspended: boolean): void {
    (this.inner as IntentAwareHud).setIntentSuspended?.(suspended);
  }

  openMinigame(kind: MinigameKind, params: Record<string, unknown>): Promise<MinigameResult> {
    // A minigame owns the whole screen; a line left under it would be the
    // second surface REQUIRED 4 forbids.
    this.clear();
    return this.inner.openMinigame(kind, params);
  }

  setVisible(visible: boolean): void {
    if (!visible) this.clear();
    if (this.layer) this.layer.style.display = visible ? '' : 'none';
    this.inner.setVisible(visible);
  }

  setProjector(
    project: (id: CombatantId, anchor?: 'head' | 'chest' | 'feet') => { x: number; y: number } | null,
  ): void {
    this.inner.setProjector(project);
  }

  /** fb2-0929: the line (and the HUD's panels) keep off the fighters where the shot rests. */
  setLayoutProjector(layout: LayoutProjector): void { this.actors.rest = (id) => layout.rect(id); this.inner.setLayoutProjector?.(layout); }

  setTargetingPort(port: TargetingPort): void {
    this.inner.setTargetingPort?.(port); this.actors.port = port;
  }

  update(dt: number): void {
    this.inner.update?.(dt);
    // PR-0119: a live line steps aside for a beat's card; a held one comes back after it.
    if (this.live && !this.live.finished && this.liveDef && this.hold.defer(this.liveDef)) this.clear();
    const held = this.hold.release();
    if (held) void this.raise(held);
    // FOC-05: `.mad__card` is re-solved by `MoveAdvisor.layout()` on its own schedule
    // (`CoachMark.recheckPosition`), so an FFX line keeps checking, not only once.
    this.live?.recheckPosition();
    if (this.live && !this.live.finished && this.layer?.parentElement) keepMarkClear(this.game, this.live.el, this.layer.parentElement, this.actors); // t1-b3a slab (FFX), PR-0237 fighters
  }

  // ----------------------------------------------------------- the teaching

  /**
   * The menu opens in the same turn of the event loop as the line, **in both
   * games** (FOC-01, critic/reviews/5e92289…-focused.json). It used to be the
   * game-aware split: FFX awaited the line before opening the menu at all, on
   * the theory that the engine is already parked waiting for a command so
   * holding *that* freezes nothing. It does not freeze the engine, but it did
   * freeze the presentation — the approved tile
   * `docs/concepts/onboarding/c-aurons-briefing/c2-first-use-ffx.png` pictures
   * Auron's line **beside** a visible command menu and a populated advisor
   * card, and the build measured `display: none` / zero children instead, with
   * the strategy guide's idle "Waiting for your turn." printed as if it were
   * still the player's turn to wait for it. FFX-2 never had this problem: it
   * already calls `show()` and throws the promise away — `CoachMark` resolves
   * an X-2 line immediately by construction — then opens the menu in the same
   * turn, so no gauge sees a gap. FFX now does the same thing structurally,
   * and only `CoachMark`'s own `holds` flag decides whether the line itself
   * waits for a confirm or fades on its own; see `CoachMark.show`.
   *
   * `raise()` runs **before** `inner.chooseCommand()`, not after: both attach
   * a `keydown` listener to `window`, and `CoachMark.onConfirmCapture` swallows
   * the confirm key only if it is already registered when the real menu's own
   * (bubble-phase) watcher would otherwise see the same press — the FFX
   * equivalent of PR-0051 (`docs/handoff/onboarding-c.md`). Registration order
   * is also what keeps a `window.dispatchEvent` test (no real capture-vs-bubble
   * traversal when the target *is* `window`) agreeing with a browser.
   */
  chooseCommand(
    actorId: CombatantId,
    commands: AvailableCommand[],
    previewRank: (cmd: AvailableCommand | null) => TurnPreview[] | AtbSnapshot,
  ): Promise<Command> {
    const mark = this.due(markForMenu(this.game, commands, (id) => !shouldShow(id), this.opts.chapterId));
    if (mark) {
      markSeen(mark.id);
      void this.raise(this.withResolvedBody(mark));
      if (this.game === 'ffx2') this.liveOwner = actorId;
    }
    const answer = this.inner.chooseCommand(actorId, commands, previewRank);
    const disc = this.due(this.disc.markFor(this.game, this.inner, (id) => !shouldShow(id))); // the card's top row exists only now
    if (disc) { markSeen(disc.id); void this.raise(disc); }
    return answer;
  }

  /**
   * `ffx2-gauge`'s body reads whichever clock is true at show time (`coachCopy.ts#ffx2GaugeBody`):
   * Active's "we all go at once" is backwards under Wait. The mark shows under both modes (Bailey's
   * Wait draft, D-029 follow-up 4) and is marked seen the first time it is shown, in either.
   */
  private withResolvedBody(mark: CoachMarkDef): CoachMarkDef {
    if (mark.id === 'ffx-turn-order' && this.opts.chapterId !== undefined) {
      const body = turnOrderBodyFor(this.opts.chapterId); // PR-0487 (FFX only): the line true at this chapter's first menu
      return body === null ? mark : { ...mark, body };
    }
    if (mark.id !== 'ffx2-gauge') return mark;
    return { ...mark, body: ffx2GaugeBody(this.opts.ffx2AtbMode ?? ffx2CoachClock()) };
  }

  /**
   * Never returns a promise the presenter has to wait on.
   *
   * `HudPort.onEvent` may resolve within ~600 ms, and an X-2 line lasts five
   * seconds. Returning `undefined` is what lets the fight carry on underneath
   * it — the whole point of C3's non-blocking voice.
   */
  onEvent(event: BattleEvent): void {
    // The menu was answered by something other than the player (`setAutoPlay`
    // racing the HUD's promise): a held FFX line would otherwise sit there
    // forever with nobody to press confirm.
    //
    // FFX-2's menu line is the exception: the clock runs under her top-level
    // list (Active, and Wait's split, the default since D-029 follow-up 2), so
    // an enemy can act while the line is up, and that used to take the line
    // down in 0.8 s in chapter 6. It fades on its own, so only her own action
    // (her menu answered) ends it early. FFX-2 only: every FFX line holds.
    const otherActor = event.type === 'action-start' && this.liveOwner !== null && event.actorId !== this.liveOwner;
    if (event.type === 'action-start' && this.live?.finished === false && !otherActor) this.clear();
    const mark = this.due(markForEvent(this.game, event, (id) => !shouldShow(id)));
    if (mark) {
      markSeen(mark.id);
      void this.raise(mark);
    }
    void this.inner.onEvent(event);
  }

  /** One surface at a time: a second candidate is simply dropped. */
  private due(mark: CoachMarkDef | null): CoachMarkDef | null {
    return !mark || !this.layer || (this.live && !this.live.finished) ? null : mark;
  }

  private raise(mark: CoachMarkDef): Promise<unknown> {
    const layer = this.layer;
    if (!layer || this.hold.defer(mark)) return Promise.resolve(null);
    const guide = this.game === 'ffx' && mark.id === 'ffx-turn-order' ? firstRunTurnGuide() : null;
    const line = new CoachMark({
      root: layer,
      mark,
      game: this.game,
      reduceMotion: this.opts.reduceMotion ?? readSetting('reduceMotion'),
      guide,
      ...(this.opts.setTimer ? { setTimer: this.opts.setTimer } : {}),
      ...(this.opts.clearTimer ? { clearTimer: this.opts.clearTimer } : {}),
    });
    if (!guide) {
      const ctx = coachSpeakerContext(mark.speaker, this.speakerPresence);
      if (ctx) {
        line.el.dataset['presence'] = this.speakerPresence;
        const whoEl = line.el.querySelector('.coach-mark__who');
        if (whoEl) {
          const badge = document.createElement('span');
          badge.className = 'coach-mark__ctx';
          badge.textContent = `· ${ctx}`;
          whoEl.appendChild(badge);
        }
      }
    }
    this.live = line;
    this.liveDef = mark;
    this.liveOwner = null;
    return line.show();
  }

  private clear(): void {
    this.live?.dismiss();
    this.live = this.liveDef = this.liveOwner = null;
  }
}

/**
 * Wrap a HUD so it teaches once, in its own game's voice.
 *
 * `app/screens/BattleScreenWiring.ts`'s `createHud` is the only caller; every
 * battle in the game goes through it, which is what makes this module reachable
 * (AGENTS.md hard rule 4) rather than a subsystem nothing imports.
 */
export function withCoach(game: GameId, hud: HudPort, opts: CoachLayerOptions = {}): HudPort {
  if (game === 'ff7') return hud; // FF7: no coach (never Rikku's lines on an FF7 HUD; audit)
  return new CoachedHud(game, hud, opts);
}
