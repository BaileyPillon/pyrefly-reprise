import { PAD } from '../../app/padMap.ts';
import { ProFieldMarks } from '../common/ProFieldMarks.ts'; // lane pro-look: the KO wash and mark on the field
import { HudF1 } from '../hudf1/HudF1.ts'; // lane hud-f1: the Clear Stage layer (inert unless ?hud=f1 / ?pack=demo in Chapter I)
import '../common/cmd-od-selected.css';
import '../common/hud-floor.css';
import './ffx-hud.css'; import '../spira/spira-hud.css';
import { grownFromTopLeft } from '../common/hudTextSize.ts';
import type {
  AtbSnapshot, AvailableCommand,
  BattleEngine,
  BattleEvent,
  BattleState,
  Command,
  CombatantId,
  MessageKind,
  MinigameKind,
  MinigameResult,
  TurnPreview,
} from '../../battle/common/types.ts';
import type { ActingSignal, HudPort, LayoutProjector, TargetingPort } from '../../engine/HudPort.ts';
import { letterTagsOf } from '../../battle/ffx/letterTags.ts';
import { installInkGoldStyles } from '../inkgold/index.ts';
import { CommandMenu } from './CommandMenu.ts';
import { CtbList } from './CtbList.ts';
import { DamageNumbers, type Projector } from './DamageNumbers.ts';
import { openMinigame as dispatchMinigame } from './minigames/index.ts';
import { PartyStatusWindow } from './PartyStatusWindow.ts';
import { SensorPanel } from './SensorPanel.ts';
import { bannerSpeaker } from './bannerSpeaker.ts';
import { MAX_DENSITY, MoveAdvisor } from '../common/MoveAdvisor.ts';
import { StrategyGuide } from '../common/StrategyGuide.ts';
import { EnemyIntentPanel, type IntentSource } from '../common/EnemyIntent.ts';
import { solidPanelRects } from '../common/panel-rects.ts';
import { sensorSteerDx } from './sensorSteer.ts';
import { keepSensorOffCtb } from './sensorCtbClear.ts';
import { partyFaceRects } from './plateFaces.ts';
import { TelegraphBanner } from './TelegraphBanner.ts';
import { ActionHelpBar } from './actionBanner.ts';
import { ActingFade } from './actingFade.ts';
import { IntentOpeningHold } from '../ffx2/intentOpeningHold.ts';
import { AIM_FOLD_CLEAR, AIM_FOLD_FLOOR_TOP, chipLiftDy, foldWhileAiming } from './sensorAimFold.ts';
import { statusRowIds } from './fieldRows.ts';
import { fitGroupLabel } from './groupLabelFit.ts';
import { clipOffStack, commandRowBoxes } from './bracketClip.ts';
import { clearHandOfCards } from './handClear.ts';
import { publishOdHang } from './odHang.ts';
import { FfxTargetPlate, buildFfxTargetMeta, type FfxTargetPlateMeta } from './targetPlateFfx.ts';
import { TriggerPrompt } from './TriggerPrompt.ts';
import { AirshipOrders } from './AirshipOrders.ts';
import { AirshipOrderWidget } from './AirshipOrderWidget.ts';
import {
  AIRSHIP_MISSILES,
  AIRSHIP_ORDER,
  AIRSHIP_RANGE,
  MISSILE_COUNT,
} from '../../battle/ffx/ai/evrae-rules.ts';
import { ZanmatoGauge } from './ZanmatoGauge.ts';
import { withOverdriveFocus } from './overdriveFocus.ts';
import { showOverdrivePlate } from './overdrivePlate.ts';
import { INTENT_AVOID_SELECTORS, advisorInkRects, advisorKeepOffRects, chipReserveOf, omnisFlagPanelRects, omnisSensorFlagRect, rectsOf, type ViewportRect } from './hudAvoidSelectors.ts';
import { growToGrid, panelPresence, rectKey, sizeKey, unionOf } from './hudPlacementKeys.ts';
import { doomNoteOf } from './DoomCounters.ts';
import { zombieTargetNote } from './zombieTargetNote.ts';
import { enemyObstacleRect } from './enemyObstacleRect.ts';
import type { CursorSelection } from './TargetCursor.ts';
import {
  advisorChipDock,
  GAP,
  SPRITE_FOOT_MARGIN_RATIO,
  SPRITE_HALF_WIDTH_RATIO,
  SPRITE_TOP_MARGIN_RATIO,
  STAGE,
  type AdvisorZone,
  type Rect,
} from './hudSafeZones.ts';
import { advisorZone } from './advisorStrip.ts';
import { NChipMeter } from './advisorChipSizes.ts';
import { underTheChipRow } from './advisorFolded.ts';
import { TIP_BADGE } from './advisorTip.ts';
import { demoAdvisorOneLine, demoPanelStart } from '../../app/demo/demoHud.ts'; // R61: the conference demo's cleaner HUD (`?demo=1` only)
import { intentChipDockAt } from './intentChipDock.ts';
import { readColourVision } from '../../app/accessFlags.ts';
import { cvdColour, hexToInt } from '../common/colourVision.ts';

export { intentChipDockAt } from './intentChipDock.ts';

/** How often the HUD re-measures its own panels for the field, in ms. */
const PANEL_PUBLISH_MS = 250;

/** Clearance between the advisor card's top edge and its chip, in grid px. */
const ADVISOR_CHIP_GAP = 2;
/** Frames in a row the folded guide's card may stay taller than its rail on the last rung before the tip takes its place for the decision (`guardFoldedCard`). */
const FOLDED_STUCK_FRAMES = 4;

/**
 * The top of the fixed slot the command window's help slab is parked in.
 *
 * `ffx-hud.css` pins `.ffx-cmd-info` to `bottom: 206px` on the 360-tall grid —
 * a bottom edge at y 154 — and caps it at 29 grid px, so the slot is
 * y 125..154 and nothing it prints ever leaves it. Repeated here because two
 * other things in this file are solved against it: the strategy guide's floor,
 * and the reserved rect the advisor's solver is handed on the frames the slab
 * happens to be empty (a stale box is better than a band that opens and shuts).
 *
 * **Why 154 and not "six px above the stack".** Measured on the round-02 gate
 * build, the highest party head inside the command column's x-span is Yuna's
 * at y 158.4 (Chapter 1); Chapters 2 and 3 put her at 188. A slab that stops
 * at 154 is clear of all three by 4.4 grid px at the worst, in every state,
 * which is the whole of the gate's third refutation.
 */
const CMD_INFO_TOP = 121;

/**
 * The whole slot, as the advisor's solver is handed it — the **painted** box,
 * so the slab's own `skewX` reach is already inside these four numbers.
 *
 * It is a constant rather than a measurement because the slab is empty on the
 * frames between one decision and the next, and a box the solver won while the
 * slab was empty would be taken away by the next keystroke. Its width was
 * `max-width: 240px` and the slab sized itself to its sentence, so SWITCH's —
 * "Swap in a reserve member (L1 / Q). The member coming in takes this turn." —
 * grew it to 248 grid px and ran it under the enemy-intent slab, 11 830 grid
 * px² of overlap from one keypress. A fixed width wraps instead.
 *
 * `right: 196` is the number with the least room to spare: Kimahri's
 * reconstructed rect in Chapter 1 starts at x 200.8, so the slab clears the
 * only party member who stands this high in the command column by 4.8 grid px.
 */
const CMD_INFO_SLOT = { left: 24, top: CMD_INFO_TOP, right: 196, bottom: 154 } as const;

/** What `solveAdvisorPlacement` holds for the length of one decision. */
interface HeldAdvisorPlacement {
  key: string;
  zone: AdvisorZone | null;
  /** Where the chip parks when `zone` is `null`; solved on the same frame. */
  chipDock: { left: number; bottom: number } | null;
}

/**
 * `appliedAdvisorBox`'s value while the card is on its own placement.
 *
 * Any string no `${kind}@...` box key can collide with; it is only ever
 * compared, never parsed.
 */
const FREE_PLACEMENT = 'free';

/**
 * The real FFX battle HUD: CTB queue, command stack, party status, telegraph
 * banner, sensor panel and damage numerals, composed from the shared Ink &
 * Gold presentation layer (`src/ui/inkgold/`, Direction A approved
 * 2026-09-15) instead of the retired blue-glass FFX window chrome. Still
 * authored on the 640x360 grid and letterbox-scaled like `HudMock` (which
 * stays as a static art-direction reference per its own header comment, and
 * predates this restyle).
 */
export class FFXBattleHud implements HudPort {
  readonly el: HTMLElement;
  private readonly stage: HTMLElement;
  /** PR-0005 B: the empty layer the command cascade rides in during a turn cut-in (`cutInLift.ts`). */
  private readonly lift: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly infoEl: HTMLElement;

  private readonly ctbList = new CtbList();
  private readonly partyStatus = new PartyStatusWindow();
  /**
   * FFX's command stack — and, explicitly, FFX's cursor chrome: the pointing
   * hand. `'ffx'` is the component's default, so this is belt and braces, but
   * it is stated because the alternative is a rule violation rather than a
   * cosmetic slip (AGENTS.md rule 14: the two games' chromes must never be
   * mixed, `research/ffx-vs-ffx2-presentation.md` §9 row 2).
   */
  private readonly commandMenu = new CommandMenu();
  private readonly telegraph = new TelegraphBanner();
  /** PR-0180: the enemy's ability name, top centre, for the span of the action. */
  private readonly actionHelp = new ActionHelpBar();
  /** PR-0157: the cards step back while an action plays (B2's acting signal). */
  private readonly actingFade: ActingFade;
  /** PR-0146 (FFX half): the slab waits for the opening, FFX-2's hold reused. */
  private readonly openingHold = new IntentOpeningHold((s) => this.intent.setSuspended(s));
  /** PR-0031 / PR-0178: the top TARGET plate, built OFF (`targetPlateFfx.ts`). */
  private readonly targetPlate = new FfxTargetPlate();
  private readonly sensorPanel = new SensorPanel();
  /** PR-0186: this fight folds the Sensor card while aiming (Chapter III). */
  private aimFoldDy = false;
  private readonly damageNumbers = new DamageNumbers();
  /** Lane pro-look: the KO wash and mark on the field (`ui/common/ProFieldMarks.ts`); draws nothing unless the pro look's `markers` piece is on. */
  private readonly proMarks = new ProFieldMarks('ffx');
  /** Lane hud-f1: the boss ribbon, the hero, the cue and the prompt bar of the F1 HUD, and its step-back (`ui/hudf1/`); draws nothing unless the switch is on. */
  private readonly f1 = new HudF1('ffx');
  private readonly triggerPrompt = new TriggerPrompt();
  private readonly airship = new AirshipOrders(); // Evrae (FFX) only; inert without the range flag
  private airshipRangeEl: HTMLElement | null = null;
  private lastAirshipBadgeKey = '';
  private readonly zanmato = new ZanmatoGauge(); // Yojimbo (FFX, Chapter IX) only; hidden without his gauge
  /**
   * The optional strategy guide (`src/ui/common/StrategyGuide.ts`), a left rail
   * measured to sit between the action banner and the command stack.
   *
   * Both anchors are resolved lazily, per frame, rather than captured once:
   * `.ffx-cmd-area` is `column-reverse` and bottom-anchored, so its *top* edge
   * — the edge the rail has to clear — moves every time a submenu opens or
   * closes. `top`/`bottom` are the fallbacks used before the HUD has been laid
   * out, or if either anchor is ever removed.
   */
  private readonly guide = new StrategyGuide({
    game: 'ffx',
    anchors: {
      below: () => this.bannerEl,
      // **A constant floor, not the command area's travelling top edge.**
      //
      // The rail used to stop `CLEARANCE_GAP` above `.ffx-cmd-area`, which
      // meant it grew and shrank by 90 grid px as the command stack did: the
      // round-02 gate captured it at y 44..126 on the top-level menu and at
      // y 44..202 with a Skill list open, in the same fight. Now the left
      // column's other tenant — the help slab — has a fixed slot at
      // {@link CMD_INFO_TOP}, so the rail ends a clearance above that slot and
      // the two never trade pixels. Nothing rises past the slot either: the
      // command stack's tallest measured top is 166.4 with `MAX_VISIBLE_ROWS`
      // rows, 41 grid px below this floor.
      top: 44,
      bottom: STAGE.height - (CMD_INFO_TOP - GAP),
    },
    ...demoPanelStart('guide'), // R61: folded at the start of a demo fight, not persisted
  });
  /**
   * The optional move advisor (`src/ui/common/MoveAdvisor.ts`), a card in the
   * bottom-centre band between the command stack and the party status column.
   *
   * Both anchors are resolved per frame for the same reason the guide's are:
   * `.ffx-cmd-area` is `column-reverse` and bottom-anchored, so its *right*
   * edge moves with the widest row a submenu currently holds, and the card has
   * to give way rather than be drawn over. The party list is the wall on the
   * other side; the fallbacks are those two anchors' authored edges.
   */
  private readonly advisor = new MoveAdvisor({
    game: 'ffx',
    anchors: {
      after: () => this.cmdAreaEl,
      before: () => this.partyStatus.el,
      left: 196,
      right: 414,
      bottom: 26,
    },
    ...demoPanelStart('advisor'), // R61: the one-line card, not persisted
  });
  private readonly cmdAreaEl: HTMLElement;
  /** R61: this is a demo fight's HUD (`?demo=1`): the advisor card is the one-row tip. Read once, when the HUD is built. */
  private readonly demoOneLine = demoAdvisorOneLine();
  /**
   * The enemy-intent slab (`src/ui/common/EnemyIntent.ts`).
   *
   * Mounted on the **overlay**, not the scaled stage, because it is pinned to a
   * projected actor position and the projector answers in viewport pixels — the
   * same reason the damage numerals live there. `avoid` names the CTB list and
   * the command stack: those are the two panels a slab hanging over a boss can
   * genuinely land on, and the queue is the one the player is reading the
   * prediction *against*.
   */
  private readonly intent = new EnemyIntentPanel({
    game: 'ffx',
    // **FFX opens every battle with the read-out folded to its chip, and the
    // player's `E` opens it for that fight.**
    //
    // Round 02 #14 asked for "a default that does not hide the fight" and the
    // previous answer was a shorter *body* (`density: 'brief'`). The gate
    // measured what that actually ships: 150 x 119 grid px, hung at x 165..315
    // in Chapter 1 and x 176..326 in Chapter 2 — the band directly above the
    // party's heads, which on a 640x360 stage is also the only ground wide
    // enough for the advisor card. Two opaque slabs, one band; something had
    // to yield, and the one that explains *the decision the player is making
    // right now* is the one to keep. With the slab folded, all three chapters
    // solve a 132-wide advisor card in clear sky (`hudSafeZones.ts`).
    //
    // `readVisible`/`writeVisible` are overridden rather than the shared
    // `Settings.intentVisible` default being changed, because that setting is
    // FFX-2's as well and Bailey's rule of 2026-09-19 is that a change true of
    // one game is not applied to the other. FFX-2 passes neither and keeps its
    // persisted, default-on behaviour exactly as it shipped.
    readVisible: () => false,
    writeVisible: () => {},
  });

  private lastState: BattleState | null = null;
  private targetingCmd: AvailableCommand | null = null;
  private targetingActorId: CombatantId | null = null;
  /** Whoever's `turn-start`/`action-start` fired most recently, for the message banner's name slab. `message` events carry no actor of their own. */
  private currentActorId: CombatantId | null = null;
  /** Who the last `minigame-request` named: the actor on the Overdrive plate (PR-0128). */
  private minigameActorId: CombatantId | null = null;
  private mounted = false;
  /**
   * Bumped every time a decision opens or closes, so the advisor's placement is
   * solved once per decision rather than once per frame. See
   * `solveAdvisorPlacement` for why that matters.
   */
  private advisorDecisionSeq = 0;
  /**
   * The decision that gave up on a measured zone, and **the set of panels that
   * were on the screen when it did**. See `solveAdvisorPlacement`.
   *
   * It was the decision alone for one build, and that cost the player the
   * advice: one press of `E` opened the enemy-move read-out over the only band
   * the card fits in, the solve declined, and the decline was then pinned for
   * the rest of the turn — so the second `E`, which folds the read-out and
   * hands the band straight back, changed nothing. 53 measured states of one
   * Chapter 1 decision with no card on any of them
   * (`docs/handoff/fix3-verify2-findings.json`, `ffx-hud` failure 1).
   */
  private advisorFree: { seq: number; panels: string } | null = null;
  private heldAdvisor: HeldAdvisorPlacement | null = null;
  /** Chapters I and III (`SceneStaging.guideFolded`): this fight started with the strategy guide folded, and the card stands in its place while the guide stays folded (`advisorFolded.ts`). */
  private guideStartsFolded = false;
  /** The advisor's N chip at both of its sizes, for the dock beside the folded guide's G chip (`advisorChipSizes.ts`). */
  private readonly nChipMeter = new NChipMeter();
  /** The decision (`advisorDecisionSeq`) whose card did not fit the folded guide's rail even printed bare, so the tip stands in for it; -1: none (`guardFoldedCard`). */
  private foldedClipped = -1;
  /** Frames in a row the folded card has been taller than its rail on the last rung. */
  private foldedStuck = 0;
  /** The box last written to the card, so a new one can be fitted on arrival. */
  private appliedAdvisorBox = '';
  private readonly onResize = (): void => {
    this.layout();
    // A resize is the one layout change that moves every rect at once, and the
    // letterbox scale is in the placement key anyway — but the party's
    // projected rects lag it by a frame, so drop the held placement outright.
    this.heldAdvisor = null;
  };

  constructor() {
    installInkGoldStyles();
    // FFX's hand, never FFX-2's flower. Stated rather than left to the
    // component's default — see the field's own comment.
    this.commandMenu.setChrome('ffx');

    this.el = document.createElement('div');
    this.el.className = 'ffxhud ig';
    this.el.dataset['role'] = 'ffx-battle-hud';
    this.actingFade = new ActingFade(this.el);

    this.stage = document.createElement('div');
    this.stage.className = 'ffxhud__stage';
    this.lift = document.createElement('div');
    this.lift.className = 'ffxhud__stage ffxhud__lift';
    this.overlay = document.createElement('div');
    this.overlay.className = 'ffxhud__overlay';

    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'ig-banner';
    this.bannerEl.hidden = true;
    this.bannerEl.innerHTML = `
      <span class="ig-banner__name" data-role="name"></span>
      <span class="ig-banner__chip" data-role="chip"></span>
    `;

    // Command stack, its breadcrumb (shown one level down, e.g. "MAGIC") and
    // the selected row's description all anchor together bottom-up, so the
    // description and breadcrumb float above the stack regardless of how
    // many rows it currently holds (`column-reverse`: the first DOM child —
    // the stack — sits at the anchored bottom edge).
    const cmdArea = document.createElement('div');
    this.cmdAreaEl = cmdArea;
    cmdArea.className = 'ffx-cmd-area';
    this.infoEl = document.createElement('div');
    this.infoEl.className = 'ig-cutin__info ffx-cmd-info';
    this.infoEl.hidden = true;
    this.infoEl.innerHTML = `<div class="ig-cutin__info-desc" data-role="text"></div>`;
    cmdArea.append(this.commandMenu.stackEl, this.commandMenu.breadcrumbEl, this.commandMenu.pagerEl, this.airship.el, this.commandMenu.defendEl);

    this.stage.append(
      this.bannerEl,
      this.ctbList.el,
      cmdArea,
      // **Not inside `cmdArea`.** It used to be the middle child of that
      // column-reverse stack, which pinned it `GAP` above whatever height the
      // command stack happened to have — and the stack's height is the most
      // variable thing on an FFX screen: 168 grid px at the top-level menu, 103
      // while a Skill list is open, 76 during targeting. So the one panel that
      // is up on *every* decision slid up and down the left column by 90 grid
      // px, and at the bottom of that travel it printed across Yuna's chest
      // (1 366 grid px² at 1280x720, Chapter 3, measured on the round-02 gate
      // build) in ten of thirteen states.
      //
      // Given its own anchor it does not move at all — see
      // `ffx-hud.css`'s `.ffx-cmd-info`, which parks it at y 125..154, above
      // every party head in all three chapters and below the guide's rail.
      // Two panels with two jobs, two rects, and the advisor's solver is told
      // about both of them rather than about their union.
      this.infoEl,
      this.triggerPrompt.el,
      this.partyStatus.el,
      this.sensorPanel.el,
      this.telegraph.el,
      this.telegraph.borderEl,
      this.actionHelp.el,
    );
    this.overlay.append(this.commandMenu.targetCursor.el, this.proMarks.el, this.damageNumbers.el, this.targetPlate.el);
    // PR-0019 (FFX only): so the "ALL ALLIES"/"ALL ENEMIES" chip can clear
    // the slab instead of painting over it — src/ui/ffx/targetChipClear.ts.
    this.commandMenu.targetCursor.setCmdInfoElement(this.infoEl); this.commandMenu.targetCursor.setStackRows(() => commandRowBoxes(this.el.ownerDocument, this.commandMenu.stackEl)); // 2026-11-07: the cone docks away from the command rows it would be hidden behind (`targetCone.coneFlips`)
    // PR-0193 (FFX only): the ALL label steps off the panels and the intent card (`groupLabelFit.ts`);
    // PR-0178: the cursor's layer is clipped off the command rows, so brackets go behind them (`bracketClip.ts`).
    this.commandMenu.targetCursor.setAfterLayout((el) => {
      fitGroupLabel(el, this.el, this.panelRects());
      clearHandOfCards(el, this.el); // r37-ui-floor: the hand steps off the advisor and Sensor cards
      clipOffStack(el, this.commandMenu.stackEl);
    });

    // A CTB tile doubles as a click target while aiming: routes through the
    // same confirm path as the reticle and Enter, and is a no-op — returns
    // `false`, nothing happens — outside targeting or for a non-candidate id.
    this.ctbList.el.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-actor]');
      const id = row?.dataset['actor'];
      if (id) this.commandMenu.tryConfirmTargetById(id);
    });

    const surface = document.createElement('div');
    surface.className = 'ig-surface';
    surface.innerHTML = '<div class="ig-surface__grain"></div><div class="ig-surface__vignette"></div>';

    this.el.append(this.stage, this.lift, this.overlay, surface);
  }

  // -------------------------------------------------------------- HudPort

  mount(root: HTMLElement): void {
    if (this.mounted) return;
    root.appendChild(this.el);
    this.mounted = true;
    // Into the scaled stage, not `this.el`: the rail is authored on the same
    // 640x360 grid as the rest of the chrome and measures its anchors in that
    // grid's own pixels (`StrategyGuide.layout`). Mounted here rather than in
    // the constructor so its window-level key listener has the same lifetime as
    // the HUD that owns it.
    this.guide.mount(this.stage);
    this.advisor.mount(this.stage);
    // `reset`, not merely `mount`: what Sensor revealed belongs to one battle,
    // and a HUD instance that is mounted a second time is a second battle. (It
    // also keeps this round's own rule — a method with no caller is how the
    // plate got into trouble in the first place.)
    this.sensorPanel.reset();
    this.sensorPanel.mount();
    this.zanmato.mount(this.stage, this.el);
    this.intent.mount(this.overlay, {
      host: this.el,
      scale: () => this.hudScale(),
      project: (id, anchor) => (this.labelsAtRest() && this.layoutProject ? this.layoutProject : this.project)(id, anchor), // fb2-0929 option
      avoid: () => this.intentAvoidRects(),
      chipDock: () => this.intentChipDock(),
      // FFX ships the slab **on** and the fight is what the player came for, so
      // the default has to be the short read-out. See
      // `EnemyIntentMountOptions.density` and round 02 #14. FFX-2 passes
      // nothing and keeps the full slab, which is the rule Bailey set on
      // 2026-09-19: a change true of one game is not applied to the other.
      density: 'brief',
      // The pad's Triangle is Defend at the command menu (release 39: the original's input, named on the tab under the
      // window, `defendControl.ts`), so the slab's pad toggle is not on Y. It was on Back / Select (button 8) until
      // release 61: the conference booth resets the demo with Back + Start held (decision 169), and a Back press must not
      // also flip a setting the next visitor inherits. It is the right stick's press now (button 11, R3; `app/padMap.ts`): the
      // left trigger is the slab's own hold-for-more (`enemy-intent-overflow.ts`), the bumpers are the party swap, and nothing else in a fight reads R3. FFX only: FFX-2's menu lists Defend as a row, Y is free there, and its chip keeps saying Y (it passes nothing).
      padToggle: { index: PAD.RS, label: 'R3' },
    });
    this.openingHold.start();
    this.layout();
    this.f1.mount({
      game: 'ffx', root: this.el, stage: this.stage,
      cmdStack: () => this.commandMenu.stackEl, cmdBlock: () => this.cmdAreaEl, helpText: () => this.infoEl.textContent ?? '',
      heroRow: (id) => this.el.querySelector<HTMLElement>(id ? `.ig-stat[data-actor="${CSS.escape(id)}"]` : '.ig-stat--acting'),
      hpKnown: (id) => this.sensorPanel.isScanned(id), // r63-play, FFX's rule: an enemy has no HP bar until Sensor has read it (`SensorPanel`, round 02 #28)
    });
    window.addEventListener('resize', this.onResize, { passive: true });
  }

  /** PR-0157 (FFX): B2's acting signal drives the fade (`actingFade.ts`). */
  setActing(signal: ActingSignal): void {
    this.actingFade.set(signal);
    this.f1.setActing(signal);
  }

  unmount(): void {
    this.actingFade.clear();
    this.f1.unmount();
    if (!this.mounted) return;
    window.removeEventListener('resize', this.onResize);
    this.guide.unmount();
    this.advisor.unmount();
    this.intent.unmount();
    this.sensorPanel.unmount();
    this.damageNumbers.clear();
    this.proMarks.clear();
    this.telegraph.dispose();
    // Ends any live selection, so no accent pool or quiet dim can outlive the
    // HUD that lit it (`CommandMenu.close`).
    this.commandMenu.close();
    this.airship.dispose();
    this.airshipRangeEl?.remove();
    this.airshipRangeEl = null;
    this.lastAirshipBadgeKey = '';
    this.zanmato.dispose();
    this.clearTransientOverlays();
    this.el.remove();
    this.mounted = false;
  }

  sync(state: BattleState, preview: TurnPreview[] | AtbSnapshot): void {
    // A decided battle keeps nothing transient on the field: the results
    // screen fades up over this frame and anything still drawn is drawn over
    // it. `result` going non-null is the one state change that means "the
    // fight is over", and it is idempotent, so re-syncing is harmless.
    if (state.result) {
      // The fight is over, so any command menu still standing is standing over
      // the results screen — and anything its cursor lit (the accent pool, the
      // quiet dim, the lit party rows) would be painted under it.
      this.commandMenu.close();
      this.airship.abandon();
      this.clearTransientOverlays();
      // The enemy plate goes with them (before this round one Sensor in Chapter 1
      // left the card up for the rest of the fight, `critic/rounds/round-02.md`).
      this.sensorPanel.hide();
    }
    this.sensorPanel.release(state.combatants); // its subject left the field
    this.lastState = state;
    this.syncAirshipRange(state);
    this.zanmato.sync(state);
    this.damageNumbers.syncState(state); // Doom's counts, reconciled (and cleared once there is a result)
    this.proMarks.sync(state); // lane pro-look: who is down
    this.f1.sync(state); // lane hud-f1: the boss ribbon
    if (Array.isArray(preview)) {
      // Kept so the field's name plate can print the same letter tag the queue
      // tile shows — the only mark that tells Yu Pagoda B from Yu Pagoda C.
      this.lastPreviewRows = preview;
      this.ctbList.render(preview, state.combatants);
      this.airship.dockChip(this.ctbList.el, state);
    }
    const actingId = state.log.length ? findLastActorId(state.log) : null;
    this.partyStatus.render(statusRowIds(state), state.combatants, actingId); // PR-0181: the aeon's row while it is out
    this.guide.sync(state);
    this.advisor.sync(state);
    // Where the chrome is, so the field can settle its lane clear of it while
    // the opening camera move is still running. Published on every sync rather
    // than only when a cursor opens: by then the formation has stopped moving,
    // and a fiend standing under the turn list is as hidden as one behind the
    // aeon.
    this.targeting?.setPanels(this.panelRects());
    // The prediction deep-clones the board two dozen times, so it is refreshed
    // when the engine state actually moved — once per playback step — and never
    // from `update(dt)`, which only re-projects the slab that is already drawn.
    this.intent.refresh();
  }

  /**
   * The party rows only, from a state the presenter has projected to the event
   * it is playing right now (`HudPort.syncVitals`).
   *
   * Critic round 03 #9: the rows used to be re-rendered once per *burst*, so a
   * KO'd Yuna stayed drawn alive at 711/1500 for 2145 ms and an ordinary hit's
   * numeral led its own bar by 4.5 s. This is the cheap per-hit path — no
   * forecast rebuild, no advisor, no enemy-intent prediction (which deep-clones
   * the board two dozen times) — so it can run on every damage event.
   *
   * `lastState` is deliberately **not** reassigned: the menu, the guide and the
   * advisor keep reading the engine's own state from the last full `sync`,
   * which lands at the end of the burst a moment later.
   *
   * Game case: both. Shared playback plumbing, FFX-2 has the same call (AGENTS.md rule 14 / CHK-020).
   */
  syncVitals(state: BattleState): void {
    this.sensorPanel.release(state.combatants); // at the blow: a last enemy's fall plays with no `sync` (Evrae)
    const actingId = state.log.length ? findLastActorId(state.log) : null;
    this.partyStatus.render(statusRowIds(state), state.combatants, actingId); // PR-0181: the aeon's row while it is out
    this.f1.sync(state); // lane hud-f1: the ribbon's bar, at the blow
  }

  /** Hand the panel its engine. See `EnemyIntent.attachEnemyIntent`. */
  setIntentSource(source: IntentSource | null): void {
    this.intent.setSource(source);
  }

  /**
   * Hide the intent slab while the pause screen is up, and restore it exactly
   * as it was on resume. See `EnemyIntent.setIntentSuspended` /
   * `EnemyIntentPanel.setSuspended` (PR-0122).
   */
  setIntentSuspended(suspended: boolean): void {
    this.openingHold.pause(suspended); // folded with the opening hold (PR-0146)
  }

  /** The intent slab, for tests and the debug snapshot. */
  get enemyIntent(): EnemyIntentPanel {
    return this.intent;
  }

  async chooseCommand(
    actorId: CombatantId,
    commands: AvailableCommand[],
    previewRank: (cmd: AvailableCommand | null) => TurnPreview[] | AtbSnapshot,
  ): Promise<Command> {
    const combatants = this.lastState?.combatants ?? {};
    const wrapped = (cmd: AvailableCommand | null): TurnPreview[] | AtbSnapshot => {
      const result = previewRank(cmd);
      if (Array.isArray(result) && this.lastState) {
        this.ctbList.render(result, this.lastState.combatants);
        this.airship.dockChip(this.ctbList.el, this.lastState);
      }
      return result;
    };

    // A new decision is open, so nothing from the previous one may still be on
    // the field — see `clearTransientOverlays`. This is the "on submit" and
    // "on actor change" hook both at once: the presenter only asks for the next
    // command after the previous one has been submitted and played out.
    this.clearTransientOverlays();
    this.openingHold.decision(); // PR-0146: the opening is over
    this.f1.setMenuActor(actorId); // lane hud-f1: the hero over the command block is whoever's menu this is

    const triggerOnly = commands.length > 0 && commands.every((c) => c.command.kind === 'trigger');
    if (triggerOnly) return this.triggerPrompt.open(commands, combatants);

    // The advisor's card explains this decision, so it opens and closes with the
    // menu — including when the menu loses to a strategy that raced its promise,
    // which is why the clear sits in a `finally`. The strategy guide is a
    // document and does not follow the decision (it never reads the advisor).
    this.advisorDecisionSeq++;
    if (this.lastState) this.advisor.showDecision(actorId, commands, this.lastState);
    this.targetingCmd = null;
    this.targetingActorId = actorId;
    try {
      // Evrae only: the orders fold into one row (`AirshipOrders`); elsewhere `commands` as is.
      return await this.airship.choose(commands, this.lastState, (menuCommands) => this.commandMenu.open({
        actorId,
        commands: menuCommands,
        previewRank: wrapped,
        combatants,
        setHelp: (t) => this.setHelp(t),
        // The enemy plate is the surface targeting gets for itself, so the
        // command slab can go on saying what the *command* does while the
        // player is aiming [round-02 #27]. It is also one of the two moments
        // the plate is allowed to open [the fix-3 addendum's (a)].
        onTargetChange: (id) => this.focusEnemyPlate(id),
        // The whole selection: the field's accent pool and quiet dim, the
        // party rows, the turn-list tiles and the status panel's yield all
        // read from this one call, so the surfaces can never disagree about
        // what is being aimed at.
        onSelection: (sel) => this.applySelection(sel),
        letterTagOf: (id) => this.letterTagOf(id),
        // fb-0929: a Zombie ally says so, and what a restorative will do to it (`zombieTargetNote.ts`).
        targetNoteOf: (id, cmd) => {
          this.targetingCmd = cmd;
          return zombieTargetNote(this.lastState, actorId, id, cmd) ?? this.targetNoteOf(id, cmd);
        },
      }));
    } finally {
      this.targetingCmd = null;
      this.targetingActorId = null;
      this.advisor.clearDecision();
      this.advisorDecisionSeq++;
    }
  }

  onEvent(event: BattleEvent): void {
    this.zanmato.onEvent(event);
    this.f1.onEvent(event); // lane hud-f1: the step-back reads the same stream
    this.actionHelp.onEvent(event, this.lastState?.combatants);
    if (this.actionHelp.text) this.telegraph.hide(); // one top-centre slot
    this.damageNumbers.watch(event); // Doom's count ticks at the event, not at the burst's end
    switch (event.type) {
      case 'action-start':
        this.currentActorId = event.actorId;
        // An action resolving means the decision has been made — by the
        // player, or by a strategy that raced the menu's promise and won
        // (`BattlePresenter.chooseCommand`). Either way the command stack and
        // its help line must not sit over the action.
        this.commandMenu.suspend();
        this.airship.abandon();
        return;
      case 'turn-start':
        // The turn passing is the actor change: whatever the last actor left
        // on the field — a message banner, an Overdrive picker whose promise
        // was abandoned — is stale from this event on.
        if (this.currentActorId !== event.actorId) this.clearTransientOverlays();
        this.currentActorId = event.actorId;
        return;
      case 'message':
        this.setMessage(event.text, event.kind);
        return;
      case 'minigame-request':
        this.minigameActorId = event.who;
        return;
      case 'charge':
        this.telegraph.show(this.nameOf(event.enemyId), event.name, event.stage);
        return;
      case 'sensor': {
        const target = this.lastState?.combatants[event.targetId];
        // Sensor auto-reveals every enemy id, Cid too; untargetable ones never open the plate (e2e F5).
        if (target && !target.flags.untargetable) this.sensorPanel.show(target);
        return;
      }
      case 'damage':
      case 'heal':
      case 'miss':
      case 'mp-damage':
      case 'mp-heal':
        this.damageNumbers.spawn(event);
        return;
      case 'action-end':
        this.telegraph.clearBorder();
        return;
      case 'victory':
      case 'defeat':
        this.clearTransientOverlays(); // F5: the last action's banner and the held advice go with the fight
        this.advisor.clearDecision();
        return;
      default:
        return;
    }
  }

  openMinigame(kind: MinigameKind, params: Record<string, unknown>): Promise<MinigameResult> {
    // Mounted into the scaled 640x360 stage (not `this.el`, the raw
    // viewport-sized root) so `.ig-minigame`'s spec pixel geometry lands at
    // the same scale as the rest of the HUD instead of rendering pinned to
    // the real top-left corner.
    //
    // Bracketed by `removeMinigameOverlays` on both sides. Each overlay is
    // expected to take itself off the field (every `finish`/`cancel` awaits
    // `overlay.close()` *before* it settles the promise, so this sweep has
    // nothing to do on the happy path); the sweep is what makes "no title slab
    // outlives its decision" true even for an overlay that threw, or that was
    // abandoned by a strategy racing the menu.
    this.removeMinigameOverlays();
    // PR-0128: the actor's plate goes above the slab (`overdrivePlate.ts`),
    // and the guide card steps aside for it (`overdriveFocus.ts`). Under the
    // upright phone battle layout (`html[data-phone-battle]`, phoneBattle.ts)
    // the plate lands under the rail and overlaps the Overdrive slab
    // (RCHK-B2A-01), so it stays off there, matching main's behaviour; desktop
    // and landscape phone (no attribute) still get it.
    const actorId = this.minigameActorId ?? this.currentActorId;
    this.minigameActorId = null;
    const onPhoneBattle = !!this.el.ownerDocument.documentElement.dataset['phoneBattle'];
    const takePlateDown = onPhoneBattle
      ? (): void => {}
      : showOverdrivePlate(this.bannerEl, actorId ? this.nameOf(actorId) : '');
    return withOverdriveFocus(this.el, () => dispatchMinigame(this.stage, kind, params)).finally(() => {
      takePlateDown();
      this.removeMinigameOverlays();
    });
  }

  setVisible(visible: boolean): void {
    this.el.hidden = !visible;
    this.openingHold.visible(visible);
    if (visible) this.layout();
  }

  /** Frame tick from `BattleScreen`, forwarded to the only things here that animate themselves. */
  update(dt: number): void {
    this.damageNumbers.update(dt);
    this.proMarks.update(dt);
    this.f1.update(dt); // lane hud-f1
    // Before the advisor, because folding the enemy plate gives the shelf its
    // height back and `placeAdvisor` should see that on the same frame.
    this.sensorPanel.update(dt);
    keepSensorOffCtb(this.sensorPanel.el, this.ctbList.el, this.hudScale(), this.intent.el.querySelector<HTMLElement>('.eint__toggle')); // PR-0233: off the turn list's names; FOC52-002: and off the parked E ENEMY MOVE chip
    // r37-ui-floor, third attempt (FFX only): the Sensor card settles after the cursor's layout (steered sideways, kept off the turn list,
    // folded), so the hand is cleared of it every frame the hand is up, against where the card is now (`handClear.ts`).
    clearHandOfCards(this.commandMenu.targetCursor.el, this.el);
    if (this.el.classList.contains('ffxhud--targeting-enemy')) publishOdHang(this.partyStatus.el, this.hudScale()); // r381-ui-floor: the rows re-render as HP changes
    this.guide.update(dt);
    this.advisor.update(dt);
    // After the advisor's own `layout()`, never before: `MoveAdvisor` measures
    // itself into the band between two HUD panels and knows nothing about the
    // party standing in that band, which is how the card ended up printed
    // across Tidus and Kimahri. `placeAdvisor` is FFX overruling that with the
    // measured zone in `hudSafeZones.ts`. See the handoff — the right end state
    // is the advisor taking a zone from its owner instead of being moved after
    // the fact, and that is a change to a file this track does not own.
    this.placeAdvisor();
    this.intent.update(dt);
    this.republishPanels(dt);
  }

  /**
   * Keep the field's idea of where the chrome is from going stale.
   *
   * Panels used to be published only on an engine sync and when a cursor
   * opened, and between those two the number lied: measured live with the
   * command list open and nothing aimed at yet, Tidus was 56% behind the list
   * while `visibleInFrame` still said 1.000. The advisor card and the Sensor
   * shelf move on their own clock — `placeAdvisor` above has just moved one of
   * them — so the rectangles are re-read on a slow timer of their own, four
   * times a second, which is cheap and never stale by more than a frame or two
   * of animation.
   */
  private republishPanels(dt: number): void {
    if (!this.targeting) return;
    this.panelPublishMs -= dt * 1000;
    if (this.panelPublishMs > 0) return;
    this.panelPublishMs = PANEL_PUBLISH_MS;
    this.targeting.setPanels(this.panelRects());
  }

  /** Mount and update the compact Fahrenheit range & volley pip badge strictly on Airship encounters. */
  private syncAirshipRange(state: BattleState): void {
    const range = state.flags?.[AIRSHIP_RANGE];
    if (state.result || !AirshipOrderWidget.applies(range)) {
      if (this.airshipRangeEl) {
        this.airshipRangeEl.remove();
        this.airshipRangeEl = null;
        this.lastAirshipBadgeKey = '';
      }
      return;
    }
    const mode = range === 'far' ? 'far' : 'close';
    const rawMissiles = state.flags?.[AIRSHIP_MISSILES];
    const volleys =
      typeof rawMissiles === 'number' && Number.isFinite(rawMissiles)
        ? Math.max(0, Math.min(MISSILE_COUNT, Math.floor(rawMissiles)))
        : null;
    const rawOrder = state.flags?.[AIRSHIP_ORDER];
    const order = rawOrder === 'far' ? 'far' : rawOrder === 'near' ? 'close' : null;
    const key = `${mode}|${volleys ?? 'none'}|${order ?? ''}`;
    if (this.airshipRangeEl && key === this.lastAirshipBadgeKey) return;
    this.lastAirshipBadgeKey = key;

    if (!this.airshipRangeEl) {
      this.airshipRangeEl = document.createElement('div');
      this.airshipRangeEl.dataset['role'] = 'airship-range';
      this.stage.appendChild(this.airshipRangeEl);
    }
    this.airshipRangeEl.className = `ffx-airship-range ffx-airship-range--${mode}`;
    this.airshipRangeEl.dataset['range'] = mode;

    const pipsHtml =
      volleys === null
        ? ''
        : `<span class="ffx-airship-range__volleys" title="Volleys left ${volleys}">${Array.from(
            { length: MISSILE_COUNT },
            (_, i) => `<i class="${i < volleys ? 'ffx-airship-range__pip--live' : 'ffx-airship-range__pip--spent'}"></i>`,
          ).join('')}</span>`;
    const orderHtml =
      order === null
        ? ''
        : `<span class="ffx-airship-range__order">${order === 'far' ? 'PULLING BACK' : 'MOVING IN'}</span>`;
    this.airshipRangeEl.innerHTML = `<span class="ffx-airship-range__label">AIRSHIP &middot; ${mode === 'far' ? 'FAR' : 'CLOSE'}</span>${pipsHtml}${orderHtml}`;
  }

  /** The guide rail, for tests and the debug snapshot. */
  get strategyGuide(): StrategyGuide { return this.guide; }

  /** This fight starts with the guide folded to its chip and the card in its place (`SceneStaging.guideFolded`; Chapters I and III). Called once, before the HUD is mounted. */
  startGuideFolded(): void {
    this.guideStartsFolded = true;
    this.guide.startFolded();
  }

  /**
   * Hand the card the live engine, read-only (release 59, decision 145; FFX only): it reads the chapter's line through it on the boards where the card puts the line first
   * (`AdvisorOptions.lineEngine`, `engine/tactics/advisor-line.ts`), and for nothing else. Called once, before the first menu, by `createHud`; a HUD without it reads the line off the state.
   */
  setLineEngine(engine: BattleEngine | null): void {
    this.advisor.setAdvisorOptions(engine ? () => ({ lineEngine: () => engine }) : undefined);
  }

  /** The move-advisor card, for tests and the debug snapshot. */
  get moveAdvisor(): MoveAdvisor { return this.advisor; }

  /**
   * The painted field's targeting surface — silhouette rectangles in, accent
   * pool and quiet dim out. See {@link TargetingPort}.
   *
   * Optional on the port, so the HUD mock screens (which have no 3D field)
   * simply never call it and keep the fixed-box fallback.
   */
  setTargetingPort(port: TargetingPort): void {
    this.targeting = port;
    this.proMarks.setFigures({ rect: (id) => port.rect(id), visibility: (id) => port.visibility(id) }); // r63-play: the KO mark stands on the downed member's own sprite
    this.commandMenu.setProjector((id) => port.rect(id));
  }

  /** fb2-0929 camera comfort: the advisor zone dodges the fighters where the shot rests, not mid-move. */
  setLayoutProjector(layout: LayoutProjector): void {
    this.layoutProject = (id, anchor) => layout.point(id, anchor);
    this.labelsAtRest = () => layout.labelsAtRest?.() === true;
  }

  setProjector(project: Projector): void {
    const p: Projector = project;
    this.project = p;
    // The point projector still drives the damage numerals; the target cursor
    // wants a rectangle, and gets one from `setTargetingPort` when there is a
    // field to ask. Until then it falls back to a box around this point.
    this.commandMenu.setProjector((id) => {
      const r = this.targeting?.rect(id);
      if (r) return r;
      const pt = p(id, 'chest');
      return pt ? { x: pt.x, y: pt.y, w: 0, h: 0 } : null;
    });
    this.damageNumbers.setProjector(p);
    this.proMarks.setProjector(p);
    this.damageNumbers.setSideResolver((id) => {
      const side = this.lastState?.combatants[id]?.side;
      return side === 'party' || side === 'enemy' || side === 'aeon' ? side : null;
    });
  }

  // ------------------------------------------------------------------ misc

  /**
   * `.ig-banner`: the acting character's name in serif italic (tracked from
   * `turn-start`/`action-start`, never parsed out of the message text — a
   * `message` event carries only `text` and `kind`, and its text is free-form
   * per `AbilityDef.messageTemplate` (`"<user> uses <ability>"` for an
   * ability, but "Critical hit!", "Mix failed!" and other system/story
   * copy lead with neither a name nor even necessarily a space). The full
   * text always goes in the chip; the one cosmetic step is trimming an exact
   * `"<name> "` prefix when the text happens to restate the tracked actor's
   * name, so "Tidus uses Cure" doesn't read "Tidus / Tidus uses Cure".
   */
  private setMessage(text: string, kind?: MessageKind): void {
    const nameEl = this.bannerEl.querySelector<HTMLElement>('[data-role="name"]')!;
    const chipEl = this.bannerEl.querySelector<HTMLElement>('[data-role="chip"]')!;
    // A scripted enemy beat names the enemy, not whoever acted last (`bannerSpeaker.ts`).
    const { name, chip: chipText } = bannerSpeaker(text, kind, this.currentActorId, this.lastState?.combatants);
    nameEl.textContent = name;
    nameEl.hidden = !name;
    chipEl.textContent = chipText;
    chipEl.hidden = chipText.length === 0;
    this.bannerEl.hidden = false;
  }

  /** `.ig-cutin__info`: the highlighted command's help/description text. */
  private setHelp(text: string): void {
    this.infoEl.hidden = !text;
    if (text) this.infoEl.querySelector('[data-role="text"]')!.textContent = text;
  }

  private targetPlateMeta(sel: CursorSelection): FfxTargetPlateMeta | null {
    if (sel.mode !== 'single' || sel.ids.length !== 1) return null;
    const id = sel.activeId ?? sel.ids[0];
    const target = id ? this.lastState?.combatants[id] : undefined;
    if (!target) return null;
    const actor = this.targetingActorId ? (this.lastState?.combatants[this.targetingActorId] ?? null) : null;
    return buildFfxTargetMeta(target, this.sensorPanel.isScanned(target.id), this.targetingCmd, actor);
  }

  private nameOf(id: CombatantId): string {
    return this.lastState?.combatants[id]?.name ?? id;
  }

  /**
   * Point the enemy plate at whoever the player is aiming at.
   *
   * Enemies only: aiming a Potion at Yuna is not a question about an enemy, and
   * swapping the plate's subject to a party member would make the one panel that
   * prints enemy health mean two different things [round-02 #28]. `null` — the
   * picker closed — leaves the plate where it is; it folds itself on its own
   * clock (`SensorPanel.update`).
   */
  private focusEnemyPlate(id: CombatantId | null): void {
    if (!id) return void this.sensorPanel.aimEnded(); // U5: the plate the aim opened folds at once
    const c = this.lastState?.combatants[id];
    if (!c || c.side === 'party') return;
    const onPhone = !!this.el.ownerDocument.documentElement.dataset['phoneBattle'];
    this.aimFoldDy = foldWhileAiming(this.lastState?.enemyIds ?? [], onPhone);
    this.sensorPanel.focus(c, this.aimFoldDy); // PR-0186
    this.liftAimFoldChip(true);
  }

  /** The enemy plate, for tests and the debug snapshot. */
  get enemyPlate(): SensorPanel {
    return this.sensorPanel;
  }

  /** The command menu, for the Doublecast wrapper (`withDoublecastHud`) and tests. */
  get menu(): CommandMenu { return this.commandMenu; }

  // ------------------------------------------------------- target selection

  /**
   * One selection, painted on every surface that has to agree about it.
   *
   * Bailey's Chapter 3 frame had four places a player might look for the
   * answer to *"what am I aiming at?"* — the field, the party rows, the turn
   * list and the enemy plate — and only the field said anything at all, in a
   * hairline bracket. They are driven from this one call now:
   *
   * - the **field**: the accent pool under each target, the quiet dim on
   *   everyone else, and the x-ray fade for the one case the spread formation
   *   cannot clear (`TargetingPort`);
   * - the **party rows**: every targeted ally's row lights green, which is
   *   what makes a party-wide Hastega read as party-wide;
   * - the **turn list**: the same combatants' tiles ring in the same accent,
   *   so "Yu Pagoda C" on the field and "Yu Pagoda C" in the queue are
   *   obviously the same fiend;
   * - the **status panel**: it yields while an *enemy* is being aimed at, so
   *   the spread formation fits a 16:9 frame. On an ally cast it stays lit and
   *   the rows light instead — the same rule read the other way, exactly as
   *   the approved frames state it.
   *
   * `null` restores all four.
   */
  private applySelection(sel: CursorSelection | null): void {
    const ids = new Set(sel?.ids ?? []);
    const kind = sel?.kind ?? 'enemy';
    if (!sel) this.targetingCmd = null;
    this.targetPlate.show(sel ? sel.ids.map((id) => this.nameOf(id)) : null, sel ? this.targetPlateMeta(sel) : null); // PR-0031: ON since D-249

    // The same panel set the field measures against also decides which side of
    // the figure the name plate hangs off, so the plate can never be printed
    // across the command list's own rows (`TargetCursor.dockFor`).
    const panels = this.panelRects();
    // PR-0183: and off the party's faces (`plateFaces.ts`); the field's own
    // visibility sums below still get the panels alone.
    // r37-ui-floor, blocker 4 (FFX phone): the intent card is a fixed strip across the top there, so the plate
    // docked above a high enemy landed on its third line. The desktop card hangs on the boss and is not listed.
    // Its box is grown 4 px each way: the plate's real height is 36 px against the dock's 34 px estimate, so a plate docked flush read 1 to 2 px onto the strip's border.
    const intentStrip = this.el.ownerDocument.documentElement.dataset['phoneBattle'] ? solidPanelRects([this.intent.el]).map((r) => ({ x: r.x - 4, y: r.y - 4, w: r.w + 8, h: r.h + 8 })) : [];
    this.commandMenu.setPanels([...panels, ...intentStrip, ...omnisFlagPanelRects(this.el), ...partyFaceRects(this.fieldPartyIds(), (id) => this.targeting?.rect(id) ?? null)]); // r74-omnis: in Chapter XII on the F1 HUD the plate also docks off the Enemy Intent line
    // The cursor drew itself before this call (the selection is published from
    // `TargetCursor.publish`, downstream of `reposition`), so the first frame
    // of a new aim would otherwise dock its plate against the *previous*
    // decision's panels. One re-layout per change of selection, never per
    // frame.
    if (sel) this.commandMenu.targetCursor.reposition();
    this.targetPlate.place(panels); // PR-0031: off the advisor card and the other panels

    // The field.
    if (this.targeting) {
      // Tell the field where the HUD's own panels are before asking it how
      // much of the target is visible — a fiend behind the command stack is
      // just as hidden as one behind the aeon, and it is the other half of
      // "they are not clearly visible".
      this.targeting.setPanels(panels);
      if (!sel) {
        this.targeting.select(null);
        this.targeting.xray(null);
      } else {
        // COLOUR VISION (PR-0032, FFX only): the accent pool takes the mode's ally and self colours, to agree with the bracket and plate.
        const cvd = readColourVision();
        this.targeting.select({ ids: [...ids], mode: sel.mode, accent: kind, ...(cvd === 'off' ? {} : { colour: hexToInt(cvdColour('target', kind, cvd)) }) });
        // Only when the layout genuinely left it covered. Option B answers
        // occlusion by spreading the lane; this is the fallback for parts of
        // one machine, and it stays off whenever the target is already clear.
        const active = sel.activeId;
        const covered = active !== null && this.targeting.visibility(active) < 0.75;
        this.targeting.xray(covered ? active : null);
      }
    }

    // The party rows and the turn-list tiles.
    for (const el of this.el.querySelectorAll<HTMLElement>('[data-actor]')) {
      const on = ids.has(el.dataset['actor'] ?? '');
      el.classList.toggle('ig-party-row--targeted', on && el.classList.contains('ig-stat'));
      const tile = el.querySelector<HTMLElement>('.ig-ctb__tile');
      tile?.classList.toggle('ig-ctb__tile--targeted', on);
      tile?.classList.toggle('ig-ctb__tile--targeted-ally', on && kind !== 'enemy');
    }

    // The status panel's yield.
    // r381-ui-floor (FFX only): the slide is clamped by the room the OD bar really leaves (`odHang.ts`), measured before the class lands.
    publishOdHang(this.partyStatus.el, this.hudScale());
    this.el.classList.toggle('ffxhud--targeting-enemy', !!sel && kind === 'enemy');

    this.steerSensor(sel);
    this.liftAimFoldChip(!!sel && sel.kind === 'enemy');
  }

  /** PR-0186 (Chapter III): the folded chip, while aiming, rises above the enemies it meets (`sensorAimFold.ts`). */
  private liftAimFoldChip(aimingEnemy: boolean): void {
    if (!this.aimFoldDy) return; // every other chapter: untouched (Chapter XII's own dy is OmnisReadout's)
    const el = this.sensorPanel.el;
    const on = aimingEnemy && !el.hidden && this.sensorPanel.isFolded;
    el.style.setProperty('--ffx-sensor-dy', '0px');
    const chip = on ? this.stageRect(el) : null;
    const scale = this.hudScale();
    const host = this.el.getBoundingClientRect();
    const ox = host.left + (host.width - STAGE.width * scale) / 2;
    const oy = host.top + (host.height - STAGE.height * scale) / 2;
    const enemies = (this.lastState?.enemyIds ?? []).flatMap((id) => {
      const r = this.targeting?.rect(id);
      return r && scale ? [{ left: (r.x - ox) / scale, right: (r.x + r.w - ox) / scale, top: (r.y - oy) / scale, bottom: (r.y + r.h - oy) / scale }] : [];
    });
    // P-01: clear of every bracket and of the aimed target's name plate, with room to spare.
    const plate = on ? this.stageRect(this.el.querySelector<HTMLElement>('.ffx-target__plate')) : null;
    const dy = chip ? chipLiftDy(chip, plate ? [...enemies, plate] : enemies, AIM_FOLD_FLOOR_TOP, 2, AIM_FOLD_CLEAR) : null;
    if (dy === null) el.style.removeProperty('--ffx-sensor-dy');
    else el.style.setProperty('--ffx-sensor-dy', `${Math.round(dy * 10) / 10}px`);
  }

  /**
   * Move the Sensor card off the fiend it is describing.
   *
   * `.ffx-sensor` is pinned at grid 436,166 — squarely in the lane the enemies
   * stand in. Aim at a Yu Pagoda and the read-out opens across its base, over
   * the gold bracket and over the "Yu Pagoda C" plate, which is what the
   * adversarial capture caught: the card that answers *"what am I looking
   * at?"* printed on top of the thing being looked at. No formation can avoid
   * it — the card is transient and follows whatever the player aims at — so it
   * is steered instead of the field being restaged.
   *
   * Deliberately small: one horizontal offset, in grid px, published as a
   * custom property the stylesheet adds to its own `left`. The card slides to
   * whichever side of the target has more room inside the stage and never
   * crosses into the turn list's column; if neither side fits, it stays put
   * and the x-ray fallback still reads. Cleared the instant the cursor closes,
   * so nothing about the card's resting place changes for a player who never
   * opens a target cursor.
   *
   * GAME-AWARE (AGENTS.md rule 14): **FFX only.** `SensorPanel` is FFX's own
   * Sensor read-out — the ability, the plate and its `I` fold key are all
   * FFX's [research/visual-bible.md §3.5]. FFX-2's equivalent is the boss
   * gauge strip, which stands clear of the lane already and has no card to
   * move. Asserted in tests/unit/ui-sensor-steer.test.ts.
   */
  private steerSensor(sel: CursorSelection | null): void {
    const el = this.sensorPanel.el;
    if (!sel || sel.kind !== 'enemy' || el.hidden) {
      el.style.removeProperty('--ffx-sensor-dx');
      return;
    }
    const id = sel.activeId ?? sel.ids[0];
    const target = id ? this.targeting?.rect(id) : null;
    const card = this.stageRect(el);
    if (!target || !card) {
      el.style.removeProperty('--ffx-sensor-dx');
      return;
    }
    // Both in grid space, so the answer is resolution-independent.
    const scale = this.hudScale();
    if (!scale) return;
    const host = this.el.getBoundingClientRect();
    const ox = host.left + (host.width - STAGE.width * scale) / 2;
    const oy = host.top + (host.height - STAGE.height * scale) / 2;
    const figure = {
      left: (target.x - ox) / scale,
      right: (target.x + target.w - ox) / scale,
      top: (target.y - oy) / scale,
      bottom: (target.y + target.h - oy) / scale,
    };
    // Measured with whatever steer is already on it taken back off, so the
    // answer is against the card's resting place and cannot drift a step at a
    // time across the field.
    const dx0 = parseFloat(el.style.getPropertyValue('--ffx-sensor-dx')) || 0;
    const home = {
      left: card.left - dx0,
      right: card.right - dx0,
      top: card.top,
      bottom: card.bottom,
    };

    const dx = sensorSteerDx(home, figure, STAGE.width, undefined, omnisSensorFlagRect(this.el, (e) => this.stageRect(e))); // r74-omnis + R72-1 (219r): Chapter XII, on the F1 HUD and in the old looks, also steers clear of the target flag (`flagSteer.ts`); null everywhere else
    if (dx === null) el.style.removeProperty('--ffx-sensor-dx');
    else el.style.setProperty('--ffx-sensor-dx', `${Math.round(dx * 10) / 10}px`);
  }

  /** The party-side fighters on the field now: the aeon alone while one is out (PR-0181, the party has left the field). */
  private fieldPartyIds(): CombatantId[] {
    const state = this.lastState;
    if (!state) return [];
    const ids = statusRowIds(state);
    return ids.filter((id) => state.combatants[id]?.alive !== false);
  }

  /**
   * The HUD panels that genuinely cover the field, in viewport pixels.
   *
   * The command stack, the turn list and the party-status panel. Measured
   * rather than declared, because all three are laid out by the letterbox
   * scale and their sizes change with the window. A panel that is hidden or
   * has collapsed to nothing is skipped, so the status panel stops counting
   * as an occluder the moment it yields.
   */
  private panelRects(): Array<{ x: number; y: number; w: number; h: number }> {
    const out: Array<{ x: number; y: number; w: number; h: number }> = [];
    // The Sensor card counts too, and leaving it out was a live miss: in the
    // first capture of this pass both Yu Pagodas stood behind it with a
    // reported visibility of 1.000, because nothing had told the field that a
    // card was sitting on top of them.
    // The persistent chrome only. The Sensor card is deliberately absent: it
    // opens *because* the player aimed and it follows whatever they aimed at,
    // so a formation that settled seconds earlier cannot avoid it, and feeding
    // it in only reports the fiend the player is looking at as invisible.
    // That collision is real and is reported in docs/handoff/fix3-targeting.md
    // rather than papered over here.
    //
    // Resolved through `solidPanelRects`, which descends a wrapper that paints
    // nothing and takes its painted card instead. Handing over the roots
    // directly was a live lie: `.mad` and `.sgd` are `inset: 0` transparent
    // wrappers, they measured 0,0,1600,900, and every combatant on the field
    // therefore reported `visibleInFrame` 0.000 — including allies standing in
    // the open — which also stopped the formation's panel clause ever running.
    out.push(
      ...solidPanelRects([
        this.commandMenu.stackEl,
        this.ctbList.el,
        this.partyStatus.el,
        this.advisor.el,
        this.guide.el,
      ]),
    );
    return out;
  }

  /**
   * The letter that tells one Yu Pagoda from the other.
   *
   * Read off the turn preview the CTB list last rendered rather than
   * re-derived, so the field plate and the queue tile can never print
   * different letters for one fiend. A fiend **off** the forecast (a Slowed
   * Pagoda past its depth) reads the same roster rule the tile and the advisor
   * card use (`letterTagsOf`), so it never loses its letter (PR-0208).
   */
  private letterTagOf(id: CombatantId): string | undefined {
    const row = this.lastPreviewRows.find((r) => r.actorId === id);
    if (row) return row.letterTag;
    return this.lastState ? letterTagsOf(this.lastState).get(id) : undefined;
  }

  /**
   * A one-line preview for a buff or heal, when it is knowable from state the
   * player can already see: "already Hasted", "HP full".
   *
   * Deliberately narrow. It answers only from the target's own status list and
   * HP, never from battle math, so it cannot disagree with what the engine
   * will do, and it says nothing at all when it has nothing true to say.
   */
  private targetNoteOf(id: CombatantId, cmd: AvailableCommand): string | undefined {
    const c = this.lastState?.combatants[id];
    if (!c) return undefined;
    const label = cmd.label.toLowerCase();
    const statuses = (c as { statuses?: Record<string, unknown> }).statuses ?? {};
    const has = (s: string): boolean => Boolean(statuses[s]);
    if (label.startsWith('haste') && has('haste')) return 'already Hasted';
    if (label.startsWith('protect') && has('protect')) return 'already Protected';
    if (label.startsWith('shell') && has('shell')) return 'already Shelled';
    if (label.startsWith('reflect') && has('reflect')) return 'already Reflecting';
    if (cmd.category === 'whitemagic' && label.startsWith('cur') && c.alive && c.hp >= c.stats.maxHp) {
      return 'HP full';
    }
    return doomNoteOf(c); // "Doom 3": research/ffx-combat-core.md §4, the count is shown
  }

  /**
   * Take every one-decision-long piece of chrome off the field.
   *
   * Two things live exactly as long as one decision and had no owner making
   * sure of it:
   *
   * - an **Overdrive overlay** (`minigames/OverdriveOverlay.ts`), which is only
   *   removed by its own `close()`. A picker whose promise never settled — the
   *   empty-list case `minigames/params.ts` documents — left its ivory title
   *   slab on the stage for the rest of the fight, printed over the `G GUIDE`
   *   chip and the Sensor card. That is Bailey's "stale Ronso Rage banner".
   * - the **message banner** (`.ig-banner`), which {@link setMessage} shows and
   *   nothing ever hid again, so the last line of the previous actor's turn sat
   *   over the next actor's.
   *
   * Called when a decision ends — a new `chooseCommand`, a `turn-start` for a
   * different actor, the state carrying a `result`, and (F5) the presented
   * `victory` / `defeat` event, which the state's result runs ahead of — plus
   * `unmount`. Idempotent; a live picker is always inside the `await` these sit past.
   */
  private clearTransientOverlays(): void {
    this.removeMinigameOverlays();
    this.bannerEl.hidden = true;
  }

  /** The sweep half of {@link clearTransientOverlays}; see `openMinigame`. */
  private removeMinigameOverlays(): void {
    for (const el of this.stage.querySelectorAll<HTMLElement>('.ig-minigame')) el.remove();
  }

  // ------------------------------------------------------------- safe zones

  /**
   * Move the advisor card (and its chip) into the zone `hudSafeZones.ts` picks,
   * or — when no zone fits — hand the card back to its own placement, whole.
   *
   * Runs after `MoveAdvisor.update`, so the inline `left`/`width`/`bottom` it
   * writes are the ones that stand. Everything is read and written in the
   * stage's own grid px: the card is a child of the scaled stage, so
   * `offsetLeft`/`offsetWidth` are already grid units, while the projector
   * answers in viewport px and has to be divided back through the letterbox.
   *
   * **No zone takes the card down and docks the chip — and the card comes back
   * on the first frame the room does.** Both halves of that sentence are the
   * contract, and for one build only the first half was true.
   *
   * The first half is the round-02 gate's finding. The branch used to clear the
   * inline box and hand the card back to `MoveAdvisor`'s own unguarded anchor,
   * on the reasoning that "a card in an imperfect place answers the question; a
   * card that is not there does not" — and in Chapter 2, at all four viewports,
   * "imperfect" came to 7 465 grid px² of card on Tidus, 4 125 on Yuna and
   * 1 781 on Auron. That is not an imperfect place, it is the fight with a slab
   * over it. `advisorZone` declines only when **no** rectangle on the frame
   * holds even an 80px card clear of every panel and every fighter, so a
   * decline means the screen is genuinely full, and what the player keeps is a
   * real `N BEST MOVE` chip on measured clear ground rather than two words on
   * Tidus.
   *
   * The second half is the pre-release verifier's, and it is the half this
   * docblock used to deny outright (it read "this method gets out of the way —
   * it never takes the card down" above a branch that took it down). A decline
   * is about *this frame's* screen and nothing more: see
   * {@link solveAdvisorPlacement} for the latch that holds one against the set
   * of panels that caused it, so that folding the enemy-move read-out, the
   * Sensor card timing out or the guide being switched off all hand the card
   * straight back inside the same decision.
   *
   * A sliced card was the other half of the round-02 report and it is still
   * impossible: `hudSafeZones.MIN_ADVISOR_HEIGHT` is why a *zone* is never 24px
   * tall, and the 104px cap plus the density ladder is why the card fits the
   * box it is given.
   *
   * The **chip is placed whether the card is up or not**, but only while there
   * is a zone: `MoveAdvisor` deliberately clears the chip's inline `left` when
   * the player hides the card, and the stylesheet anchor it falls back to
   * (`move-advisor.css`, `left: 196px`) is in the middle of the party — in
   * chapters 1 and 3 the `N BEST MOVE` chip landed on Tidus the moment the
   * player pressed `N`. With no zone there is no measured band to dock it in
   * and the chip rides with the card, which is where `MoveAdvisor.layout` puts
   * it and where the live build has it.
   */
  private placeAdvisor(): void {
    const card = this.advisor.el.querySelector<HTMLElement>('[data-role="move-advisor-card"]');
    const chip = this.advisor.el.querySelector<HTMLElement>('[data-role="move-advisor-toggle"]');
    if (!card) return;

    const zone = this.solveAdvisorPlacement().zone;
    // **One input, and it is the player's.** `MoveAdvisor.applyVisible` is the
    // only other writer of this flag and it writes the same answer; nothing
    // measured on this screen may take the card down.
    const cardUp = this.advisor.isVisible;
    card.hidden = !cardUp;
    this.advisor.el.dataset['zone'] = zone ? zone.kind : 'free';

    if (!zone) {
      // **The card comes down, and the chip stays.** For one round this branch did the opposite: it cleared the inline box
      // and handed the card back to `MoveAdvisor`'s own anchors, on the
      // reasoning that "a card in an imperfect place answers the question; a
      // card that is not there does not". The round-02 gate measured what
      // "imperfect" came to in Chapter 2 — the card printed across all three
      // party sprites, 7 465 grid px² of it on Tidus alone, at every one of
      // four viewports — and that is not an imperfect place, it is the fight
      // with a slab over it.
      //
      // It should now be unreachable in the shipped chapters: `advisorZone`
      // (`advisorStrip.ts`, F3: with its deck strip) declines only when **no**
      // rectangle holds even a short card clear of every panel and fighter. The
      // chip is docked by the same solver, a readable `N BEST MOVE` on clear ground.
      if (this.appliedAdvisorBox !== FREE_PLACEMENT) {
        this.appliedAdvisorBox = FREE_PLACEMENT;
        this.clearAdvisorBox(card, chip);
      }
      card.hidden = true;
      this.advisor.el.classList.remove('mad--tip');
      if (chip) {
        const dock = this.heldAdvisorChipDock;
        if (dock) {
          chip.style.left = `${dock.left.toFixed(2)}px`;
          chip.style.bottom = `${dock.bottom.toFixed(2)}px`;
        }
      }
      return;
    }

    if (cardUp) {
      const applied = `${zone.kind}@${zone.left}@${zone.width}@${zone.bottom}@${zone.maxHeight}`;
      this.writeAdvisorBox(card, zone);
      if (applied !== this.appliedAdvisorBox) {
        // **Fit the card to the box in the same frame it is given it.**
        //
        // `MoveAdvisor.update` measures the card against the box that was on
        // screen for the *previous* frame — deliberately, because that is the
        // box the player saw — and `placeAdvisor` runs after it. So on the one
        // frame a new box is applied, the card is painted at the density the
        // old box earned, and if the new box is the smaller of the two that
        // frame is a clipped card. It is a single frame, and a screenshot of a
        // Chapter 1 turn where the card returned from a declined zone caught it.
        //
        // Ticking the advisor again closes the gap: `fitCard` now measures the
        // box just written and walks its ladder against it. `update` ends by
        // re-running the advisor's own `layout()`, which overwrites the card's
        // left/width/bottom with its anchor geometry, so the box is written a
        // second time afterwards. `maxHeight` survives — `layout` does not set
        // it — which is what `fitCard` needed in between.
        this.advisor.update(0);
        this.writeAdvisorBox(card, zone);
        this.appliedAdvisorBox = applied;
      }
    } else {
      delete card.dataset['zone'];
      this.appliedAdvisorBox = '';
    }
    this.guardFoldedCard(card, zone, cardUp);
    // The tip (`advisorTip.ts`): the chip is the bar's badge, on its left in the same row, key only (`move-advisor-tip.css`, `.mad--tip`).
    const tip = zone.kind === 'tip';
    // The folded guide's dock can be the badge's (`zone.chip.badge`: the whole label did not fit in the chip row): with the card up the chip is the badge there; with the card put away it reads in full where the card stood.
    const badgeDock = zone.chip?.badge === true;
    this.advisor.el.classList.toggle('mad--tip', (tip || badgeDock) && cardUp);
    if (chip) {
      // With the card up the chip rides just above it; with the player's `N`
      // holding the card down it takes the zone's own bottom edge, rather than
      // the stylesheet anchor in the middle of the party.
      // A zone that parks the chip itself (beside the folded guide's G chip, in the chip row: `advisorFolded.ts`) keeps it there whether the card is up or put away with N; a badge dock only while the card is up.
      const dock = badgeDock && !cardUp ? undefined : zone.chip;
      chip.style.left = `${(dock ? dock.left : tip ? zone.left - TIP_BADGE : zone.left).toFixed(2)}px`;
      const bottom = dock ? dock.bottom : cardUp ? (tip ? zone.bottom + Math.max(0, card.offsetHeight - chip.offsetHeight) / 2 : zone.bottom + card.offsetHeight + ADVISOR_CHIP_GAP) : zone.bottom;
      chip.style.bottom = `${bottom.toFixed(2)}px`;
    }
  }

  /**
   * The card in the folded guide's rail, measured: when even the last rung of the density ladder is taller than the rail for {@link FOLDED_STUCK_FRAMES} frames in a row, the card would be cut off at its foot
   * and hide the move (the board's note alone is 87 grid px at the second decision of Chapter I at 1024x768, in a rail of 66), so the tip stands in for the rest of the decision, and the card is tried again at
   * the next one. A few frames, because the ladder settles over the first one or two of a decision.
   */
  private guardFoldedCard(card: HTMLElement, zone: AdvisorZone, cardUp: boolean): void {
    if (!cardUp || !zone.chip || zone.kind === 'tip' || this.foldedClipped === this.advisorDecisionSeq) {
      this.foldedStuck = 0;
      return;
    }
    const stuck = this.advisor.printedDensity >= MAX_DENSITY && card.scrollHeight > zone.maxHeight + 1;
    this.foldedStuck = stuck ? this.foldedStuck + 1 : 0;
    if (this.foldedStuck < FOLDED_STUCK_FRAMES) return;
    this.foldedClipped = this.advisorDecisionSeq;
    this.foldedStuck = 0;
    this.heldAdvisor = null; // the next frame solves the tip (`AdvisorZoneInput.foldedFallback`)
  }

  /** The four inline values `placeAdvisor` writes, in one statement. */
  private writeAdvisorBox(card: HTMLElement, zone: AdvisorZone): void {
    card.style.left = `${zone.left.toFixed(2)}px`;
    card.style.width = `${zone.width.toFixed(2)}px`;
    card.style.bottom = `${zone.bottom.toFixed(2)}px`;
    card.style.maxHeight = `${zone.maxHeight.toFixed(2)}px`;
    card.dataset['zone'] = zone.kind;
  }

  /**
   * Every inline value and data attribute {@link writeAdvisorBox} wrote, undone.
   *
   * `top` is in here although nothing writes it, because the contract this
   * clears to is "the card carries no geometry the HUD measured" and the next
   * agent to add a `top` should not have to remember two lists. What the card
   * carries after this is whatever `MoveAdvisor.layout` measures for itself on
   * the very next tick — the live build's placement — and, for `max-height`,
   * `move-advisor.css`'s 104px.
   */
  private clearAdvisorBox(card: HTMLElement, chip: HTMLElement | null): void {
    card.style.left = '';
    card.style.top = '';
    card.style.width = '';
    card.style.bottom = '';
    card.style.maxHeight = '';
    delete card.dataset['zone'];
    if (chip) {
      chip.style.left = '';
      chip.style.bottom = '';
    }
  }

  /**
   * The placement for the decision that is open, solved once and then held.
   *
   * Re-solving every frame is what made the card teleport. The zone's inputs
   * include the party's projected rects, and a sprite's idle animation breathes
   * a pixel or two either way, which is enough to flip a band from just-solvable
   * to just-not several times a second: the card jumped between the shelf and
   * its own bottom-right placement, changing width as it went, while the player
   * was reading it [advisor track, `docs/handoff/fix3-advisor.md` §1]. It also
   * fights `MoveAdvisor.fitCard`, which re-walks its density ladder whenever the
   * width it is measured against moves by more than 4px.
   *
   * So the placement is keyed on the things that are genuinely *layout*: which
   * decision is open, the letterbox, and every panel's box rounded to the grid's
   * own pixel. A submenu opening, the Sensor card arriving, the guide being
   * switched off and a window resize all change that key and re-solve.
   *
   * **Where the party is standing is deliberately not in the key.** It is an
   * input to the zone, and it is read afresh on every re-solve, but it never
   * *causes* one. A first attempt re-solved when the party's projected union
   * drifted more than 8 grid px, on the reasoning that an idle cycle breathes a
   * sprite by less than a pixel while a KO moves one by tens — and the live
   * matrix failed on it at Chapter 1's second decision, three different boxes
   * inside one turn, because the acting character steps forward. Every way the
   * party can genuinely relocate — a KO, a switch, an Overdrive — is a command
   * that *ends the decision*, and the decision ending is already in the key.
   */
  /** fb2-0929: the intent slab (hung on its enemy's head) moved to where that head rests, in grid px. */
  private atRest(rect: Rect | null): Rect | null {
    const id = this.intent.view()?.enemyId;
    const live = rect && id && this.layoutProject ? this.project(id, 'head') : null;
    const rest = live && id ? this.layoutProject?.(id, 'head') : null;
    if (!rect || !live || !rest) return rect;
    const k = this.hudScale() || 1;
    const dx = (rest.x - live.x) / k, dy = (rest.y - live.y) / k;
    return { ...rect, left: rect.left + dx, right: rect.right + dx, top: rect.top + dy, bottom: rect.bottom + dy };
  }

  private solveAdvisorPlacement(): HeldAdvisorPlacement {
    // **Everything is snapped to whole grid px before it is used**, not merely
    // before it is hashed. A zone solved from raw rects is a continuous
    // function of them, so a panel settling half a pixel — or a boss breathing,
    // which moves the intent slab through the render camera — re-solved to a
    // box one pixel along, and the card stepped sideways inside a decision that
    // had not changed. Snapped, the zone is a pure function of the key below:
    // re-solving without a real change cannot produce a different answer.
    //
    // Outwards, never inwards, so a snapped obstacle is never smaller than the
    // panel it stands for. The intent slab gets a coarser quantum because it is
    // the only input that moves *every frame*.
    // Yojimbo's Zanmato gauge and banner (FFX, Chapter IX only) and Omnis's disc strip and intent line (Chapter XII only): ink, as solid as a boss; in XII, with the F1 HUD on, the F1 boss ribbon too (r72-hud: `advisorInkRects`).
    const inkRects = advisorInkRects(this.el, this.zanmato.obstacleEls(), (e) => this.stageRect(e));
    // Chapters I and III while the guide is folded: its G chip and the N chip's size, for the card that stands in the guide's place (`advisorFolded.ts`); null in every other fight and while the guide is open.
    const foldedGuide = this.guideStartsFolded && !this.guide.isVisible && !document.documentElement.dataset['phoneBattle']; // the upright phone keeps its own guide sheet and card
    const guideChip = foldedGuide ? growToGrid(this.stageRect(this.el.querySelector<HTMLElement>('.sgd__toggle')), 1) : null;
    const nChip = foldedGuide ? this.nChipMeter.measure(this.advisor.el.querySelector<HTMLElement>('[data-role="move-advisor-toggle"]'), (e) => this.stageRect(e), this.hudScale()) : null;
    const input = {
      // `.ig-cmd-stack` and the breadcrumb, **not** `.ffx-cmd-area`'s union
      // with the help slab. The union's top edge was the slab's — y 131 in
      // every state — so every box above the party was measured down to a line
      // 35 grid px lower than the command window really reaches, and Chapter
      // 1's open band came out 24 grid px tall. The slab is its own rect below.
      // The breadcrumb really is in it now: Chapter IX printed the card over "OVERDRIVE".
      cmdArea: growToGrid(unionOf(this.stageRect(this.commandMenu.stackEl), this.stageRect(this.commandMenu.breadcrumbEl)), 1) ?? { left: 30, top: 205, right: 211, bottom: 334 },
      // The slab's **reserved slot**, not its measured box, and never `null`:
      // it is up on every decision, it is 29 grid px at its tallest, and a box
      // solved while it happened to be empty would be taken away on the next
      // keystroke. See `CMD_INFO_TOP`.
      cmdInfo: grownFromTopLeft(CMD_INFO_SLOT), // at TEXT SIZE 115 / 130 % the slab is that much bigger (D-285)
      partyStatus:
        growToGrid(this.stageRect(this.partyStatus.el), 1) ?? { left: 403, top: 258, right: 617, bottom: 348 },
      guide: growToGrid(this.stageRect(this.el.querySelector<HTMLElement>('.sgd__panel')), 1),
      sensor: growToGrid(this.stageRect(this.sensorPanel.el), 1), chipReserve: chipReserveOf(growToGrid(this.stageRect(this.advisor.el.querySelector<HTMLElement>('[data-role="move-advisor-toggle"]')), 1), ADVISOR_CHIP_GAP, this.el), // PR-0266
      intent: growToGrid(this.atRest(this.stageRect(this.intent.el.querySelector<HTMLElement>('.eint__panel'))), 4), // hung on the boss: where it rests
      intentChip: growToGrid(this.stageRect(this.intent.el.querySelector<HTMLElement>('.eint__toggle')), 4),
      ctb: growToGrid(this.stageRect(this.ctbList.el), 1),
      // Coarser again: the cast is the one input that moves on *every* frame
      // and is never a reason to re-solve, so its snap has to be wide enough
      // that an idle cycle cannot change it even when a panel opening does
      // force a fresh solve mid-decision.
      sprites: this.partySpriteRects().map((r) => growToGrid(r, 4)!),
      // **The bosses.** Absent from this input for two rounds, which is why the
      // card was printed 773 grid px² deep into Seymour Flux and 1 626 into
      // Braska's Final Aeon: the only fighters the solver had ever been told
      // about were the party's.
      // Plus the ink (`inkRects`, above).
      enemies: [...this.enemySpriteRects().map((r) => growToGrid(r, 4)!), ...inkRects],
      // What only the one-row tip reads (`advisorTip.ts`): the small chips along the top, the guide's G and scroll chips and the PAUSE chip.
      keepOff: advisorKeepOffRects(this.el, (e) => this.stageRect(e)),
      guideChip,
      chipSize: guideChip && nChip ? nChip.full : null,
      badgeSize: guideChip && nChip ? nChip.badge : null,
      foldedFallback: guideChip !== null && (this.foldedClipped === this.advisorDecisionSeq || this.demoOneLine), // R61: a demo fight's card is always the one-row tip (FFX Chapters I and III, where the guide is folded)
    };
    const key = [
      this.advisorDecisionSeq,
      this.hudScale().toFixed(3),
      rectKey(input.cmdArea),
      rectKey(input.cmdInfo),
      rectKey(input.partyStatus),
      rectKey(input.guide),
      rectKey(input.sensor),
      rectKey(input.intent),
      rectKey(input.intentChip),
      rectKey(input.ctb),
      // The cast's *positions* are deliberately absent — see below. Their
      // number is not: a KO or a switch changes it, and both are worth a fresh
      // solve on the frame they land.
      input.sprites.length,
      input.enemies.length, input.chipReserve,
      input.keepOff.map(rectKey).join(';'),
      rectKey(input.guideChip),
      sizeKey(input.chipSize),
      sizeKey(input.badgeSize),
      input.foldedFallback ? 'tip' : '-',
    ].join('|');

    const held = this.heldAdvisor;
    if (held && held.key === key) return held;

    // **A decline is held until the screen genuinely changes shape — and no
    // longer.**
    //
    // The key above already holds one *zone* still for a decision, but it is
    // built from measured boxes, and a panel settling or a boss breathing moves
    // one by a quantum. Without a second guard the card could cross between a
    // measured zone and nothing at all — the decline takes the card *down* —
    // while the player was reading it, several times a second.
    //
    // The guard used to be the decision: once a solve declined, the free
    // placement was pinned until the next actor was asked for a command. That
    // is what made `E` a one-way door. Opening the enemy-move read-out puts a
    // 150 x 168 slab in the band, the solve honestly declines, and folding it
    // one second later hands the band back — but nothing ever asked again, so
    // the card stayed gone for every later state of that decision.
    //
    // So the decline is held against **which panels are up**, not against the
    // decision. Frame noise never adds or removes a panel; the player pressing
    // `E`, the Sensor card folding on its clock, the guide being switched off
    // and a KO all do, and every one of them is a real reason to ask again. The
    // decision seq stays in the latch so a new decision always starts fresh.
    const panels = panelPresence(input);
    const stale = this.advisorFree;
    const holdFree = stale !== null && stale.seq === this.advisorDecisionSeq && stale.panels === panels;
    // F3: the strip is for the Sin fights; the one-row tip (`advisorTip.ts`, r3942-giants-ffx) is for any fight whose frame is too full for the card, but not while the enemy-move read-out is open: it takes the band.
    // The tip also reads the fighters where the camera's shot comes to rest (`enemiesAtRest`), which only a fresh solve needs, so it is not built for every frame's key.
    const solveInput = holdFree ? input : { ...input, enemiesAtRest: [...this.enemySpriteRectsAtRest().map((r) => growToGrid(r, 4)!), ...inkRects] };
    const zone = holdFree ? null : advisorZone(solveInput, Object.keys(this.lastState?.flags ?? {}).some((k) => k.startsWith('sin.')), input.intent === null);
    this.advisorFree = zone ? null : { seq: this.advisorDecisionSeq, panels };
    const solved: HeldAdvisorPlacement = {
      key,
      zone,
      chipDock: zone ? null : advisorChipDock(underTheChipRow(input)),
    };
    this.heldAdvisor = solved;
    return solved;
  }

  /** Where the `N BEST MOVE` chip parks while the card is declined, or `null`. */
  private get heldAdvisorChipDock(): { left: number; bottom: number } | null {
    return this.heldAdvisor?.chipDock ?? null;
  }

  /** The advisor's held placement, for tests, the e2e harness and the debug snapshot. */
  get advisorPlacement(): AdvisorZone | null {
    return this.heldAdvisor?.zone ?? null;
  }

  /**
   * **Any** element's box in the stage's own 640x360 grid px.
   *
   * Every rect the advisor's solver is given goes through this, and it is not
   * a stylistic preference: {@link gridRect} reads `offsetLeft`/`offsetTop`,
   * which are relative to the element's **offset parent**, so it is only
   * correct for a direct child of the scaled stage. The moment the command
   * stack was handed over on its own rather than inside `.ffx-cmd-area` — which
   * is `position: absolute` and therefore its children's offset parent — it
   * started reporting a box at the stage's top-left corner, roughly
   * x 0..188 / y 0..168, and that phantom rect sat across the exact band
   * Chapter 1's card had just been given. The first browser pass after the
   * rewrite caught it: all three chapters fell back to the 86px compact card
   * with a 150px box free beside them.
   *
   * `getBoundingClientRect` is in viewport px for everything, so one division
   * through the letterbox answers for a stage child, an overlay child and the
   * enemy-intent slab alike.
   */
  private stageRect(el: HTMLElement | null): Rect | null {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return null;
    const scale = this.hudScale();
    if (!scale) return null;
    const host = this.el.getBoundingClientRect();
    const ox = host.left + (host.width - STAGE.width * scale) / 2;
    const oy = host.top + (host.height - STAGE.height * scale) / 2;
    return {
      left: (b.left - ox) / scale,
      top: (b.top - oy) / scale,
      right: (b.right - ox) / scale,
      bottom: (b.bottom - oy) / scale,
    };
  }

  /**
   * Every **active** party member's sprite, as a grid-space rect.
   *
   * Reconstructed from the projector's head and feet points — see
   * `SPRITE_HALF_WIDTH_RATIO` for why the width is an estimate and why the
   * estimate is deliberately generous. A member the projector cannot answer for
   * (off stage for a frame while the stage re-stages it) is simply skipped;
   * the zone is recomputed next frame.
   */
  private partySpriteRects(): Rect[] {
    return this.spriteRects(this.lastState?.activeIds ?? []);
  }

  /**
   * Every **living enemy**'s sprite, as a grid-space rect.
   *
   * A boss is as much of the fight as a party member is, and for two rounds
   * `hudSafeZones.ts` was never told one was there: the card's bottom-right
   * pocket ran from the party's right edge to the party-status column, which in
   * all three chapters is straight through the boss. A dead enemy is skipped
   * because its quad is already leaving the field.
   */
  private enemySpriteRects(): Rect[] {
    const state = this.lastState;
    if (!state) return [];
    // The estimate grown to the painted silhouette the target bracket is drawn
    // on (R13-02), and Evrae's FAR streak by its own sourced rule — see
    // `enemyObstacleRect.ts` and `evraeFarStreakBounds.ts`. FFX only.
    return this.spriteRects(
      state.enemyIds.filter((id) => state.combatants[id]?.alive !== false),
      (rect, id, toGrid) => enemyObstacleRect(rect, id, state, this.targeting?.rect(id) ?? null, toGrid),
    );
  }

  /**
   * {@link enemySpriteRects} with each painted silhouette carried to where the camera's shot comes to rest (the head point's way from where it is drawn to where it settles), for the
   * one-row tip (`advisorTip.ts`, `AdvisorZoneInput.enemiesAtRest`): the estimate is already the resting one, the live box is what a camera still gliding in the first seconds of a
   * decision carries 25 to 30 grid px over the top row. At rest the two lists are the same.
   */
  private enemySpriteRectsAtRest(): Rect[] {
    const state = this.lastState;
    if (!state) return [];
    return this.spriteRects(
      state.enemyIds.filter((id) => state.combatants[id]?.alive !== false),
      (rect, id, toGrid) => {
        const real = this.targeting?.rect(id) ?? null;
        const live = real ? this.project(id, 'head') : null;
        const rest = live ? this.layoutProject?.(id, 'head') : null;
        const settled = real && live && rest ? { ...real, x: real.x + rest.x - live.x, y: real.y + rest.y - live.y } : real;
        return enemyObstacleRect(rect, id, state, settled, toGrid);
      },
    );
  }

  /** The shared half of {@link partySpriteRects} and {@link enemySpriteRects}. */
  private spriteRects(
    ids: readonly CombatantId[],
    adjust?: (rect: Rect, id: CombatantId, toGrid: (x: number, y: number) => { x: number; y: number }) => Rect,
  ): Rect[] {
    if (!this.lastState) return [];
    const scale = this.hudScale();
    if (!scale) return [];
    const host = this.el.getBoundingClientRect();
    const ox = host.left + (host.width - STAGE.width * scale) / 2;
    const oy = host.top + (host.height - STAGE.height * scale) / 2;
    // Shared with `evraeFarStreakRect`: converts a viewport-CSS-px point (as
    // `PaintedStage.projectRect` reports) into this method's own grid space.
    const toGrid = (x: number, y: number): { x: number; y: number } => ({ x: (x - ox) / scale, y: (y - oy) / scale });
    const out: Rect[] = [];
    const project = this.layoutProject ?? this.project;
    for (const id of ids) {
      const head = project(id, 'head');
      const feet = project(id, 'feet');
      if (!head || !feet) continue;
      const headY = (head.y - oy) / scale;
      const feetY = (feet.y - oy) / scale;
      const cx = (head.x - ox) / scale;
      const span = Math.abs(feetY - headY);
      const half = span * SPRITE_HALF_WIDTH_RATIO;
      // The head anchor is on the figure's head, not on the top of the painted
      // quad — there is hair, a weapon and an aura above it. `top` is lifted by
      // the measured margin so the rect covers what the player actually sees.
      const top = Math.min(headY, feetY) - span * SPRITE_TOP_MARGIN_RATIO;
      const bottom = Math.max(headY, feetY) + span * SPRITE_FOOT_MARGIN_RATIO;
      const rect = { left: cx - half, right: cx + half, top, bottom };
      out.push(adjust ? adjust(rect, id, toGrid) : rect);
    }
    return out;
  }

  /** The presenter's projector, installed by `setProjector`. */
  private project: Projector = () => null;
  /** fb2-0929: fighters where the camera's shot comes to rest, for the advisor zone (`HudPort.setLayoutProjector`). */
  private layoutProject: Projector | null = null;
  private labelsAtRest: () => boolean = () => false;
  /** The painted field's targeting surface, when there is a field. */
  private targeting: TargetingPort | null = null;
  /** The turn preview last rendered, for the letter tags. */
  private lastPreviewRows: TurnPreview[] = [];
  /** Countdown to the next panel re-measure. See `republishPanels`. */
  private panelPublishMs = 0;

  /** The HUD panels (`INTENT_AVOID_SELECTORS`, which says why each) and every fighter the intent slab may not cover, viewport px. */
  private intentAvoidRects(): ViewportRect[] {
    return [...rectsOf(this.el, INTENT_AVOID_SELECTORS), ...this.fighterViewportRects()];
  }

  /**
   * Every fighter on the field, as a viewport-pixel rectangle.
   *
   * **This list is the whole of round 02 #14.** `avoid` named HUD panels and
   * nothing else, so a slab that had dodged the CTB queue and the command stack
   * was free to sit on the encounter: measured live at 1000x562 the Chapter 1
   * slab held x 532–766, y 6–269, with Seymour Flux, the Mortiorchis *and* both
   * target reticles entirely behind it. CHK-008 asked for exactly this and it
   * had never been done.
   *
   * Enemies as well as party, because both halves of that measurement are the
   * fight. Reconstructed from the projector's head/feet points by the same
   * three measured ratios {@link partySpriteRects} uses — that method answers in
   * grid px for the advisor's arithmetic, and the slab lives on the unscaled
   * overlay, so this one stays in viewport px rather than converting twice.
   *
   * **The slab's own subject is a special case, and has to be.** The panel
   * hangs over that enemy's head with a tail pointing at it — that relationship
   * *is* the answer to "whose turn", and a rect that reached above the head
   * point would push the slab off the boss on every frame and delete the one
   * thing the design is for. So the anchor enemy contributes its body from the
   * head point **down**: air above the head stays legal, and a slab that has
   * been clamped down onto the boss's chest is moved, which is the case #14
   * actually measured.
   *
   * Snapped outwards to 4px. The slab re-lays out every frame and a sprite's
   * idle cycle breathes a pixel either way; without the snap a fighter's edge
   * crosses the dodge threshold several times a second and the slab twitches.
   */
  private fighterViewportRects(): Array<{ left: number; top: number; right: number; bottom: number }> {
    const state = this.lastState;
    if (!state) return [];
    const out: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    const anchorId = this.intent.view()?.enemyId ?? null;
    const ids = [...state.activeIds, ...state.enemyIds];
    for (const id of ids) {
      const c = state.combatants[id];
      if (c && !c.alive) continue;
      const head = this.project(id, 'head');
      const feet = this.project(id, 'feet');
      if (!head || !feet) continue;
      const span = Math.abs(feet.y - head.y);
      if (span <= 0) continue;
      const half = span * SPRITE_HALF_WIDTH_RATIO;
      const top =
        id === anchorId ? Math.min(head.y, feet.y) : Math.min(head.y, feet.y) - span * SPRITE_TOP_MARGIN_RATIO;
      const bottom = Math.max(head.y, feet.y) + span * SPRITE_FOOT_MARGIN_RATIO;
      out.push({
        left: Math.floor((head.x - half) / 4) * 4,
        right: Math.ceil((head.x + half) / 4) * 4,
        top: Math.floor(top / 4) * 4,
        bottom: Math.ceil(bottom / 4) * 4,
      });
    }
    return out;
  }

  /**
   * Where `E ENEMY MOVE` parks when the intent panel is off — see
   * `EnemyIntentMountOptions.chipDock`.
   *
   * The CTB queue's own top-right corner, so the chip reads as a label on the
   * queue it annotates instead of as graffiti on the boss. The queue's top edge
   * is grid y 49.8 and the band above it holds nothing but the telegraph
   * banner, which is centred on the stage and 150 grid px away.
   *
   * **The queue is not always laid out, and that is when the chip used to land
   * on the boss.** Between one decision and the next — while an action plays
   * out — the command stack, the guide rail, the advisor card *and* the CTB
   * list are all down; the chip is the only thing left on the field, and with
   * nothing to measure this returned `null` and `EnemyIntent.layout` fell back
   * to the head anchor. The round-03 browser matrix caught it in exactly one
   * state of thirteen, in chapters 2 and 3, at 2 442 grid px² of Yunalesca and
   * of Braska's Final Aeon — which is Bailey's own report that "the E ENEMY
   * MOVE chip floats over the boss art", surviving in the one state nobody
   * screenshots. So the fallback is the queue's **authored** rail rather than
   * no answer: `docs/ENGINE-API.md#hud-safe-area` fixes its right edge at
   * 0.970 of the frame and its top at 0.138, which is where the queue will be
   * when it comes back anyway.
   */
  private intentChipDock(): { x: number; y: number } | null {
    return intentChipDockAt(this.ctbList.el.getBoundingClientRect(), this.el.getBoundingClientRect(), this.hudScale());
  }

  /** The letterbox scale `layout()` applies to the 640x360 grid. */
  private hudScale(): number {
    const rect = this.el.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    if (!w || !h) return 1;
    return Math.min(w / 640, h / 360);
  }

  /** Letterbox the 640x360 grid into whatever the viewport is, exactly as `HudMock`. */
  private layout(): void {
    const rect = this.el.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    const scale = Math.min(w / 640, h / 360);
    const [x, y] = [(w - 640 * scale) / 2, (h - 360 * scale) / 2];
    this.stage.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(4)})`;
    this.lift.style.transform = this.stage.style.transform;
    this.el.style.setProperty('--lb-scale', scale.toFixed(4)); // FOC-06: move-advisor.css's type floor divides by it
  }
}

function findLastActorId(log: BattleState['log']): CombatantId | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]!;
    if (e.type === 'turn-start' || e.type === 'action-start') return e.actorId;
  }
  return null;
}
