import '../../ui/common/results.css';
import '../../ui/common/results-fit.css';
import '../../ui/spira/spira-battle-juice.css';
import type { Camera, Scene } from 'three';
import { Screen } from '../Screen.ts';
import { mountDemoResultsHint } from '../demo/demoHints.ts';
import { demoDefeatPanel } from '../demo/demoDefeat.ts';
import type { ControlsHint } from '../../ui/common/ControlsHint.ts';
import type { InputSnapshot } from '../Input.ts';
import { audio } from '../../audio/index.ts';
import { biomeForChapterId } from '../../audio/SpiraAmbience.ts';
import { NO_FLOW, startFlow, type FlowHandle } from '../../audio/sfxV2/flowSlots.ts';
import { voice } from '../../audio/voice/index.ts';
import type { BattleResult } from '../../battle/common/types.ts';
import { getChapter, type ChapterId } from '../../data/encounters.ts';
import { experimentRecord } from '../experiments/experimentRecords.ts';
import { artUrl } from '../../engine/PaintedArt.ts';
import { mountVictory3dBackdrop, type Victory3dHandle } from '../../engine/spira3d/Victory3dBackdrop.ts';
import { createFullBleedStage, createStage, type Stage } from '../../ui/common/LetterboxStage.ts';
import { installInkGoldStyles } from '../../ui/inkgold/index.ts';
import {
  buildMemberRows, clearTimeMs, dropsLabel, formatClearTime, formatNumber,
  isNewBest, isSilentResultsChapter, leaderId, victoryHeroHtml, type ResultsMemberRow,
} from '../../ui/common/resultsMath.ts';
import {
  DEFEAT_ACTIONS, DEMO_DEFEAT_ACTIONS, desktopPageHtml, pageHeading, resultsCaptionHtml,
  type LedgerLine, type ResultsChoice, type ResultsPageModel,
} from '../../ui/common/resultsPage.ts';
import { isPhoneResults, phoneHeroFigure, phoneHeroHtml, phonePageHtml, phoneShellHtml, RESULTS_PHONE_QUERY } from '../../ui/common/resultsPhone.ts';
import { victoryLine, victoryTurn, wedgeFallenArt, wedgeFigureId, wedgePortraitId, type VictoryLine } from '../../ui/common/victoryLine.ts';
import { quietResultsOf } from '../../ui/common/quietResults.ts';
import { FLAGSHIP_3D_SET, flagshipNumeralFor } from './frontend/chapterGrid.ts';
import { classic2dForced } from '../../scenes/spira-flagship-scenes.ts';
import { spira3dPortraitUrl } from '../../ui/ffx/portraits.ts';

export type { ResultsChoice } from '../../ui/common/resultsPage.ts';

const COUNT_UP_MS = 1150;

export interface ResultsScreenOptions {
  chapterId: ChapterId;
  result: BattleResult;
  silent?: boolean;
  elapsedMs?: number;
  previousBestMs?: number | null;
  withdrawLine?: string;
  finalActiveIds?: readonly string[];
  finalDresspheres?: Readonly<Record<string, string>>;
  onContinue?: () => void;
  onChoice?: (choice: ResultsChoice) => void;
}

/**
 * Post-battle Results screen (Victory, Silent, and Defeat variants on desktop & phone).
 * On Victory for all 6 Flagship 3D chapters, mounts a live 3D Victory Celebration Stage
 * behind the translucent Spira Crystal Glass AP/Rewards ledger (`Victory3dBackdrop`).
 */
export class ResultsScreen extends Screen {
  readonly name = 'results';
  readonly done: Promise<void>;
  private resolveDone!: () => void;

  private stage: Stage | null = null;
  private victory3d: Victory3dHandle | null = null;
  private phone = false;
  private phoneQuery: MediaQueryList | null = null;
  private caption = '';
  private readonly silent: boolean;
  private readonly victory: boolean;
  private demoHint: ControlsHint | null = null;
  private readonly rows: ResultsMemberRow[];
  private wasNewBest = false;
  private quip: VictoryLine | undefined;
  private readonly awardUnit: 'AP' | 'EXP';
  private readonly clearMs: number;
  private readonly ff7: boolean;
  private ledger: LedgerLine[] = [];
  private tally: FlowHandle = NO_FLOW;
  private tallyOver = false;
  private readonly gameId: string;

  private revealMs = 0;
  private dismissed = false;
  private actionIndex = 0;
  private choice: ResultsChoice = 'continue';
  private readonly actions: ReadonlyArray<{ choice: ResultsChoice; label: string }>;

  constructor(private readonly opts: ResultsScreenOptions) {
    super();
    this.done = new Promise((resolve) => {
      this.resolveDone = resolve;
    });
    const chapter = getChapter(opts.chapterId);
    this.silent = opts.silent ?? isSilentResultsChapter(opts.chapterId);
    this.victory = opts.result.outcome === 'victory';
    this.actions = demoDefeatPanel(opts.chapterId) ? DEMO_DEFEAT_ACTIONS : DEFEAT_ACTIONS;

    const game = chapter?.buildRef.game ?? 'ffx';
    this.gameId = game;
    this.awardUnit = game === 'ffx' ? 'AP' : 'EXP';
    this.clearMs = clearTimeMs(opts.result, opts.elapsedMs, game);
    this.ff7 = game === 'ff7';
    this.rows = buildMemberRows(chapter, opts.result);
  }

  override enter(): void {
    installInkGoldStyles();
    const chapter = getChapter(this.opts.chapterId);
    if (this.victory && !this.silent) {
      const banks = chapter?.scriptsRef.victoryQuips;
      const turn = victoryTurn(this.app.save.value.chapters);
      this.quip = victoryLine(banks, this.rows.map((r) => r.id), turn);
    }
    this.victory3d = mountVictory3dBackdrop(this.app, this.opts.chapterId, this.victory, this.silent, chapter, this.opts);
    this.mountStage();
    if (this.quip) {
      try {
        voice.begin({ who: this.quip.speakerId, text: this.quip.line });
      } catch {
        /* the quip shows as text; a voice failure is never a crash */
      }
    }
    this.phoneQuery = typeof window.matchMedia === 'function' ? window.matchMedia(RESULTS_PHONE_QUERY) : null;
    this.phoneQuery?.addEventListener?.('change', this.onLayoutChange);
    window.addEventListener('resize', this.onResize, { passive: true });

    const record = chapter?.experimental ? experimentRecord(this.opts.chapterId) : this.app.save.chapter(this.opts.chapterId);
    if (this.victory && !chapter?.experimental) {
      const previousBestMs =
        this.opts.previousBestMs !== undefined ? this.opts.previousBestMs : record.bestTimeMs;
      this.wasNewBest = isNewBest(previousBestMs, this.clearMs);
      this.app.save.recordClear(this.opts.chapterId, this.clearMs, this.opts.result.turns);
    }
    this.ledger = this.buildLedger(record.attempts, record.bestTimeMs);
    if (!this.victory) this.revealMs = COUNT_UP_MS;

    this.refresh();
    this.demoHint = mountDemoResultsHint(this.root, this.victory);
    audio.playSfx(this.victory && !this.silent ? 'menu-open' : 'menu-close');
    const biome = biomeForChapterId(this.opts.chapterId); if (biome !== 'silent') audio.setSpiraAmbience?.(biome);
    if (this.victory && !this.silent) this.tally = startFlow(audio, this.gameId, 'results-count');
    void this.app.fade('clear', 400);
  }

  private endTally(landed: boolean): void {
    if (this.tallyOver) return;
    this.tallyOver = true;
    this.tally.stop(0.12);
    this.tally = NO_FLOW;
    if (landed && this.victory && !this.silent) {
      startFlow(audio, this.gameId, 'results-line', this.ledger.filter((l) => l.kind === 'count').length);
    }
  }

  override exit(): void {
    this.demoHint?.unmount();
    this.endTally(false);
    voice.stop();
    this.victory3d?.dispose();
    this.victory3d = null;
    this.stage?.destroy();
    this.phoneQuery?.removeEventListener?.('change', this.onLayoutChange);
    window.removeEventListener('resize', this.onResize);
    this.resolveDone();
  }

  private mountStage(): void {
    if (this.stage) {
      this.stage.destroy();
      this.stage.el.remove();
    }
    this.phone = isPhoneResults(window);
    this.stage = this.phone ? createFullBleedStage(this.root, 'rres') : createStage(this.root, 'rres');
    this.stage.el.classList.add('ig');
    const chapter = getChapter(this.opts.chapterId);
    if (chapter?.game === 'ffx2') this.stage.el.classList.add('ig--ffx2');
    const flagship3d = FLAGSHIP_3D_SET.has(this.opts.chapterId) && !classic2dForced();
    if (flagship3d) this.stage.el.classList.add('rres--spira3d');
    if (this.victory3d) this.stage.el.classList.add('rres--spira3d-live');
    if (this.silent) this.stage.el.classList.add('rres--silent');
    if (!this.victory) this.stage.el.classList.add('rres--defeat');
    const withdrew = this.opts.result.outcome === 'escape';
    const numeral = flagship3d ? flagshipNumeralFor(this.opts.chapterId) : undefined;
    this.caption = chapter ? resultsCaptionHtml(chapter.location, this.victory, withdrew, numeral ? `CHAPTER ${numeral}` : undefined) : '';
    if (this.phone) {
      this.stage.el.classList.add('rres--phone');
      const { width, height } = this.phoneSize();
      this.stage.stage.innerHTML = phoneShellHtml(
        phoneHeroHtml(phoneHeroFigure(getChapter(this.opts.chapterId), this.victory, this.quip), width, height),
      );
      return;
    }
    this.stage.stage.innerHTML = `
      <div class="rres__ink">${this.heroHtml()}</div>
      <div class="rres__stripe"></div>
      <div class="rres__caption">${this.caption}</div>
      <div class="rres__page"></div>
    `;
  }

  private readonly onLayoutChange = (): void => {
    if (!this.stage || isPhoneResults(window) === this.phone) return;
    this.mountStage();
    this.refresh();
  };

  private readonly onResize = (): void => {
    if (!this.phone || !this.stage) return;
    const bleed = this.stage.stage.querySelector('.rresp__bleed');
    const { width, height } = this.phoneSize();
    if (bleed) bleed.innerHTML = phoneHeroHtml(phoneHeroFigure(getChapter(this.opts.chapterId), this.victory, this.quip), width, height);
  };

  private phoneSize(): { width: number; height: number } {
    const rect = this.stage?.el.getBoundingClientRect();
    return { width: rect?.width || window.innerWidth, height: rect?.height || window.innerHeight };
  }

  override handleInput(input: InputSnapshot): void {
    this.demoHint?.handleInput(input);
    if (this.dismissed) return;

    if (this.victory) {
      if (input.consume('confirm') || input.actions.includes('confirm')) this.pick('continue');
      return;
    }

    const delta =
      (input.consume('right') || input.consume('down') ? 1 : 0) -
      (input.consume('left') || input.consume('up') ? 1 : 0);
    if (delta !== 0) {
      this.actionIndex = (this.actionIndex + delta + this.actions.length) % this.actions.length;
      audio.playSfx('cursor-move');
      this.refresh();
    }
    for (const action of this.actions) {
      if (input.actions.includes(`results:${action.choice}`)) {
        this.pick(action.choice);
        return;
      }
    }
    if (input.consume('confirm')) this.pick(this.actions[this.actionIndex]!.choice);
    else if (input.consume('cancel') || input.actions.includes('cancel')) this.pick('chapter-select');
  }

  override update(dt: number): void {
    const biome = biomeForChapterId(this.opts.chapterId); if (!this.dismissed && biome !== 'silent' && audio.spiraAmbience && audio.spiraAmbience !== biome) audio.setSpiraAmbience?.(biome);
    this.victory3d?.backdrop.update(dt, document.documentElement.classList.contains('reduce-motion'));
    if (this.dismissed || this.silent) return;
    if (this.revealMs < COUNT_UP_MS) {
      this.revealMs += dt * 1000;
      this.refresh();
    }
    if (this.revealMs >= COUNT_UP_MS) this.endTally(true);
  }

  override render(): { scene: Scene; camera: Camera } | null {
    return this.victory3d ? { scene: this.victory3d.backdrop.scene, camera: this.victory3d.backdrop.camera } : null;
  }

  override trigger(name: string): boolean {
    if (name === 'results:continue' || name === 'continue') {
      this.pick('continue');
      return true;
    }
    if (name === 'results:retry' || name === 'results:chapter-select' || name === 'results:other-fight') {
      this.pick(name === 'results:retry' ? 'retry' : name === 'results:other-fight' ? 'other-fight' : 'chapter-select');
      return true;
    }
    return false;
  }

  override snapshot(): Record<string, unknown> {
    return {
      chapterId: this.opts.chapterId,
      outcome: this.opts.result.outcome,
      silent: this.silent,
      dismissed: this.dismissed,
      clearMs: this.clearMs,
      newBest: this.wasNewBest,
      choice: this.choice,
      actionIndex: this.actionIndex,
      members: this.rows.map((r) => r.id),
      victory3d: Boolean(this.victory3d),
      paid: { ap: this.opts.result.ap, exp: this.opts.result.exp, gil: this.opts.result.gil, countProgress: this.countProgress() },
    };
  }

  private pick(choice: ResultsChoice): void {
    if (this.dismissed) return;
    this.dismissed = true;
    this.choice = choice;
    audio.playSfx(this.silent || !this.victory ? 'menu-close' : 'confirm');
    this.opts.onChoice?.(choice);
    this.opts.onContinue?.();
    this.resolveDone();
  }

  private heroHtml(): string {
    const chapter = getChapter(this.opts.chapterId);
    const figure = wedgeFigureId(this.victory, this.quip, leaderId(chapter));
    if (!figure) return '';
    const isFlagship3d = FLAGSHIP_3D_SET.has(this.opts.chapterId) && !classic2dForced();
    const studio = isFlagship3d && (chapter?.game !== 'ffx2' || figure === 'paine') ? spira3dPortraitUrl(figure) : null;
    if (this.victory) {
      if (studio) {
        return `<div class="rres__hero-frame rres__hero-frame--3d"><img class="rres__hero rres__hero--3d" src="${studio}" alt="" draggable="false" data-studio3d="1" data-face-crop-manual="1" /></div>`;
      }
      return victoryHeroHtml(wedgePortraitId(figure, chapter));
    }
    if (studio) {
      return `<div class="rres__hero-frame rres__hero-frame--3d"><img class="rres__hero rres__hero--3d rres__hero--fallen" src="${studio}" alt="" draggable="false" data-studio3d="1" data-face-crop-manual="1" /></div>`;
    }
    if (isFlagship3d) return victoryHeroHtml(wedgePortraitId(figure, chapter));
    const [hurt, ko] = wedgeFallenArt(chapter, figure).map((p) => (p ? artUrl(p) : ''));
    if (!hurt) return '';
    return `<img class="rres__hero rres__hero--fallen" src="${hurt}" data-fallback="${ko}" alt=""
      draggable="false" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.remove();}" />`;
  }

  private buildLedger(attempts: number, bestTimeMs: number | null): LedgerLine[] {
    const result = this.opts.result;
    if (!this.victory) {
      return [
        { kind: 'text', key: 'TURNS', value: formatNumber(result.turns) },
        { kind: 'text', key: 'ATTEMPTS', value: formatNumber(Math.max(1, attempts)) },
        {
          kind: 'text',
          key: 'BEST',
          value: bestTimeMs === null ? '—' : formatClearTime(bestTimeMs),
          detail: bestTimeMs === null ? 'NEVER CLEARED' : undefined,
        },
      ];
    }

    const lines: LedgerLine[] = [
      {
        kind: 'count',
        key: this.awardUnit,
        value: this.awardUnit === 'AP' ? result.ap : result.exp,
        detail: this.ff7 ? undefined : `×${this.rows.length} PARTY`,
      },
    ];
    if (this.awardUnit === 'EXP' && result.ap > 0) {
      lines.push({
        kind: 'count',
        key: 'AP',
        value: result.ap,
        detail: getChapter(this.opts.chapterId)?.game === 'ff7' ? 'PER MATERIA' : 'PER DRESSPHERE',
      });
    }
    lines.push({ kind: 'count', key: 'GIL', value: result.gil });
    if (result.drops.length > 0) {
      lines.push({ kind: 'items', key: 'ITEMS', value: dropsLabel(result.drops) });
    }
    return lines;
  }

  private countProgress(): number {
    if (this.silent || !this.victory) return 1;
    return Math.min(1, this.revealMs / COUNT_UP_MS);
  }

  private refresh(): void {
    if (!this.stage) return;
    const page = this.stage.stage.querySelector('.rres__page') as HTMLElement;

    const tags: string[] = [];
    if (this.victory && this.opts.result.overkilled.length > 0) {
      tags.push(`OVERKILL ×${this.opts.result.overkilled.length}`);
    }
    if (this.wasNewBest && !this.ff7) tags.push('NEW BEST');
    const quiet = quietResultsOf(this.opts.chapterId);

    const model: ResultsPageModel = {
      victory: this.victory,
      silent: this.silent,
      heading: pageHeading(this.victory, this.silent),
      clock: this.ff7 ? '' : formatClearTime(this.clearMs),
      tags,
      quip: this.quip,
      ...(this.opts.withdrawLine ? { note: this.opts.withdrawLine } : {}),
      ledger: this.ledger,
      rows: this.rows,
      progress: this.countProgress(),
      actionIndex: this.actionIndex,
      ...(this.actions === DEFEAT_ACTIONS ? {} : { actions: this.actions }),
      ...(quiet ? { bodyFaces: quiet.bodyFaces } : {}),
    };
    page.innerHTML = this.phone ? phonePageHtml(model, this.caption) : desktopPageHtml(model);
    this.stage.el.classList.add('rres--visible');
  }
}
