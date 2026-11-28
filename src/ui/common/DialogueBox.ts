import './dialogue-box.css';
import type { InputSnapshot } from '../../app/Input.ts';
import type { ChoiceStep, NarrateStep, SayStep, SpeakerId } from '../../story/dsl.ts';
import type { DialoguePort } from '../../story/runner/CutsceneRunner.ts';
import type { VoicePort } from '../../story/voice/voicePort.ts';
import { LineVoice } from './dialogueVoice.ts';
import { dialogueObjectPosition, portraitImgHtml } from './portrait.ts';
import { portraitIdIn } from './portraitNamespace.ts';
import { spira3dPortraitUrl } from '../ffx/portraits.ts';
import { FARPLANE_VOICE_ROLE, isFarplaneVoice, speakerRole } from './speaker-roles.ts';
import { escapeHtml } from './html.ts';
import { autoAdvanceHoldMs, computeRevealCount, isFullyRevealed, typingDurationMs } from './typewriter.ts';

/**
 * FFX-style dialogue window: blue-to-black gradient chrome, a name tag, an
 * optional portrait (`public/art/portraits/<id>.png`, silently absent when
 * missing), typewriter reveal, advance-or-skip on `confirm`, an "auto mode"
 * that reads on by itself, and a `narrate` variant (Tidus's retrospective —
 * no name tag, italic, over a plain scrim) [visual-bible §3.9/§3.10,
 * writing-bible §1.2/§2.1].
 *
 * Implements {@link DialoguePort} directly, so a `CutsceneRunner` can drive it
 * with no adapter: `new CutsceneRunner({ dialogue: dialogueBox, ... })`.
 *
 * Presentation only — mount it, then call `handleInput`/`update` every frame
 * exactly like a `SpriteActor` (see `docs/ENGINE-API.md`'s frame contract).
 */
export interface DialogueBoxOptions {
  /** Where the box is mounted. Usually the screen's root element. */
  root: HTMLElement;
  /** Display label for a speaker id. Defaults to a title-cased id. */
  nameFor?: (who: SpeakerId) => string;
  /** Portrait key for a speaker id. Defaults to the id itself. */
  portraitFor?: (who: SpeakerId) => string | undefined;
  /**
   * The art namespace of the scene the box is in (the experimental Leblanc chapter, `data/art/artNamespace.ts`): a speaker the namespace has repainted
   * shows its own portrait (`portraitNamespace.ts`), whichever way the portrait id was chosen (a step's own `portrait`, `portraitFor`, the speaker id).
   * Absent: every id is read from the base art, as it always was.
   */
  artNamespace?: string;
  /**
   * The tracked tag beside the name (`Tidus [GUARDIAN]`). Defaults to
   * {@link speakerRole}; return `undefined` for a bare name.
   */
  roleFor?: (who: SpeakerId) => string | undefined;
  /**
   * Which game's box this is. Only read to tell a Farplane voice from a present speaker (PR-0161): read from
   * the mounted FFX-2 HUD when absent (the mid-battle box is built before anyone says it).
   */
  game?: 'ffx' | 'ffx2';
  /** `SaveData.settings.textSpeed` multiplier; 1 = normal. */
  textSpeed?: number;
  /** Start in "auto mode" (advances without input once each line finishes typing). */
  autoMode?: boolean;
  /** The recorded voice (`audio/voice`): a line with a recording speaks beside its text and is held until the voice is done. Absent: text only. */
  voice?: VoicePort;
  /** Prefer unified 3D studio portraits (`models-exp/portraits/<id>.webp`) over 2D paintings when available. Defaults to true unless an artNamespace overrides it. */
  prefer3dPortraits?: boolean;
}

type TypingState = 'idle' | 'typing' | 'waiting';

interface ChoiceState {
  count: number;
  getSelected: () => number;
  move: (delta: number) => void;
  resolve: (index: number) => void;
}

const CHOICE_ACTION_RE = /^dbox-choice-(\d+)$/;

function defaultName(who: SpeakerId): string {
  if (who === 'none' || who === 'narrator') return '';
  // `yuna-x2` / `rikku-x2` are the FFX-2 voice and portrait sets of Yuna and
  // Rikku (dsl.ts); the suffix is an internal id, never part of her name.
  // `seymour-macalania` / `seymour-omnis` / `seymour-natus` are Chapters VII's, XII's and X's portraits of Seymour; the plate reads "Seymour".
  return who
    .replace(/-x2$/, '')
    .replace(/-(macalania|omnis|natus)$/, '')
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export class DialogueBox implements DialoguePort {
  readonly el: HTMLElement;
  private readonly portraitEl: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly roleEl: HTMLElement;
  private readonly textEl: HTMLElement;

  private textSpeed: number;
  private autoModeOn: boolean;
  private mounted = false;

  private typingState: TypingState = 'idle';
  private fullText = '';
  private elapsedMs = 0;
  private explicitAutoMs: number | undefined;
  private autoDeadline: number | null = null;
  private resolveAdvance: (() => void) | null = null;
  private choiceState: ChoiceState | null = null;
  private readonly voice: LineVoice;

  constructor(private readonly opts: DialogueBoxOptions) {
    this.textSpeed = opts.textSpeed ?? 1;
    this.autoModeOn = opts.autoMode ?? false;
    this.voice = new LineVoice(opts.voice);

    this.el = document.createElement('div');
    this.el.className = 'dbox';
    this.el.dataset['role'] = 'dialogue-box';
    this.el.classList.toggle('dbox--auto', this.autoModeOn);
    this.el.innerHTML = `
      <div class="dbox__win" data-action="confirm">
        <div class="dbox__slab"></div>
        <div class="dbox__edge"></div>
        <div class="dbox__portrait"></div>
        <div class="dbox__body">
          <div class="dbox__name"><span class="dbox__speaker"></span><span class="dbox__role"></span></div>
          <div class="dbox__text"></div>
        </div>
        <div class="dbox__advance"></div>
        <div class="dbox__auto">AUTO</div>
      </div>
    `;
    this.portraitEl = this.el.querySelector('.dbox__portrait') as HTMLElement;
    this.nameEl = this.el.querySelector('.dbox__speaker') as HTMLElement;
    this.roleEl = this.el.querySelector('.dbox__role') as HTMLElement;
    this.textEl = this.el.querySelector('.dbox__text') as HTMLElement;
  }

  // ------------------------------------------------------------------ mount

  mount(): void {
    if (this.mounted) return;
    this.opts.root.appendChild(this.el);
    this.mounted = true;
  }

  unmount(): void {
    this.voice.stop();
    if (!this.mounted) return;
    this.el.remove();
    this.mounted = false;
  }

  get visible(): boolean {
    return this.el.classList.contains('dbox--visible');
  }

  /**
   * True when a Confirm press has something to do **here**: a line is still
   * typing, a revealed line is waiting to be advanced past, or a choice is
   * open.
   *
   * `handleInput` returns without consuming anything when this is false, which
   * is correct — the box has no line in flight — but it left the press with
   * nowhere to go, and a cutscene spends most of its length in exactly that
   * state (`beat`, `wait`, `camera`). The screen reads this to decide whether
   * Confirm belongs to the box or to the script (critic round 02 #30).
   */
  get awaitingAdvance(): boolean {
    return this.choiceState !== null || this.typingState !== 'idle';
  }

  /** Hide immediately and drop any in-flight advance/choice (used by skip-scene teardown). */
  hide(): void {
    this.voice.stop();
    this.el.classList.remove('dbox--visible', 'dbox--waiting', 'dbox--narrate', 'dbox--choice', 'dbox--no-portrait');
    this.typingState = 'idle';
    this.autoDeadline = null;
    this.choiceState = null;
    this.resolveAdvance = null;
  }

  setTextSpeed(speed: number): void {
    this.textSpeed = speed > 0 ? speed : 1;
  }

  setAutoMode(on: boolean): void {
    this.autoModeOn = on;
    this.el.classList.toggle('dbox--auto', on);
  }

  get autoMode(): boolean {
    return this.autoModeOn;
  }

  // --------------------------------------------------------- DialoguePort

  say(step: SayStep): Promise<void> {
    return this.beginLine({ who: step.who, text: step.text, portrait: step.portrait, auto: step.auto, voiceKey: step.voiceKey, narrate: false });
  }

  narrate(step: NarrateStep): Promise<void> {
    return this.beginLine({ who: 'narrator', text: step.text, auto: step.auto, narrate: true });
  }

  choice(step: ChoiceStep): Promise<string | number | boolean> {
    this.voice.stop();
    this.typingState = 'idle';
    this.resolveAdvance = null;
    this.el.classList.remove('dbox--narrate', 'dbox--waiting');
    this.el.classList.add('dbox--choice', 'dbox--no-portrait');
    this.nameEl.textContent = '';
    this.roleEl.textContent = '';
    this.roleEl.hidden = true;
    (this.nameEl.parentElement as HTMLElement).hidden = true;
    this.portraitEl.innerHTML = '';

    let selected = 0;
    const render = (): void => {
      const prompt = step.prompt ? `<div class="dbox__choice-prompt">${escapeHtml(step.prompt)}</div>` : '';
      const rows = step.options
        .map((o, i) => {
          const cls = i === selected ? 'dbox__choice-row dbox__choice-row--selected' : 'dbox__choice-row';
          return `<div class="${cls}" data-action="dbox-choice-${i}">${escapeHtml(o.label)}</div>`;
        })
        .join('');
      this.textEl.innerHTML = `${prompt}<div class="dbox__choice-list">${rows}</div>`;
    };
    render();
    this.show();

    return new Promise((resolve) => {
      this.choiceState = {
        count: step.options.length,
        getSelected: () => selected,
        move: (delta) => {
          selected = (selected + delta + step.options.length) % step.options.length;
          render();
        },
        resolve: (index) => {
          this.choiceState = null;
          this.el.classList.remove('dbox--choice');
          const value = step.options[index]?.value ?? step.options[0]?.value ?? '';
          resolve(value);
        },
      };
    });
  }

  // ------------------------------------------------------------------ frame

  handleInput(input: InputSnapshot): void {
    if (!this.visible) return;

    if (this.choiceState) {
      const choice = this.choiceState;
      if (input.consume('up') || input.consume('left')) choice.move(-1);
      else if (input.consume('down') || input.consume('right')) choice.move(1);
      else if (input.consume('confirm')) choice.resolve(choice.getSelected());
      for (const action of input.actions) {
        const m = CHOICE_ACTION_RE.exec(action);
        if (m?.[1] !== undefined) choice.resolve(Number(m[1]));
      }
      return;
    }

    if (this.typingState === 'idle') return;
    const pressed = input.consume('confirm') || input.actions.includes('confirm');
    if (pressed) this.advance();
  }

  /**
   * Do whatever a confirm press would do right now — skip the remaining
   * typewriter reveal, or complete the advance if already fully revealed.
   * Debug-API hook for `trigger('cutscene:advance')`; a mid-choice call picks
   * whatever option is currently highlighted.
   */
  forceAdvance(): void {
    if (this.choiceState) {
      this.choiceState.resolve(this.choiceState.getSelected());
      return;
    }
    if (this.typingState !== 'idle') this.advance();
  }

  private advance(): void {
    if (this.typingState === 'typing') {
      this.elapsedMs = typingDurationMs(this.fullText, this.textSpeed);
      this.renderRevealed();
      this.enterWaiting();
      return;
    }
    if (this.typingState === 'waiting') this.completeAdvance();
  }

  update(dt: number): void {
    if (this.typingState === 'typing') {
      this.elapsedMs += dt * 1000;
      this.renderRevealed();
      if (isFullyRevealed(this.fullText, this.elapsedMs, this.textSpeed)) this.enterWaiting();
    } else if (this.typingState === 'waiting') {
      // A spoken line is never cut by its own timer: the hold lasts until its voice is done (or fails; a voice failure is never a wait).
      if (this.autoDeadline !== null && performance.now() >= this.autoDeadline && !this.voice.holding()) this.completeAdvance();
    }
  }

  // ----------------------------------------------------------------- inner

  private beginLine(opts: {
    who: SpeakerId;
    text: string;
    portrait?: string;
    auto?: number;
    voiceKey?: string;
    narrate: boolean;
  }): Promise<void> {
    this.fullText = opts.text;
    this.elapsedMs = 0;
    this.explicitAutoMs = opts.auto;
    this.typingState = 'typing';
    this.autoDeadline = null;
    // The recording starts with the text, at the same instant; the text does not wait for it and it does not wait for the text.
    this.voice.begin({ who: opts.who, text: opts.text, ...(opts.voiceKey ? { voiceKey: opts.voiceKey } : {}) });

    this.el.classList.remove('dbox--waiting', 'dbox--choice');
    this.el.classList.toggle('dbox--narrate', opts.narrate);

    this.nameEl.textContent = opts.narrate ? '' : (this.opts.nameFor?.(opts.who) ?? defaultName(opts.who));
    (this.nameEl.parentElement as HTMLElement).hidden = !this.nameEl.textContent;
    const game = this.opts.game ?? (this.opts.root.querySelector('.ffx2hud') ? 'ffx2' : undefined);
    const voice = !opts.narrate && isFarplaneVoice(game, opts.who);
    this.el.classList.toggle('dbox--voice', voice);
    const role = opts.narrate ? undefined : voice ? FARPLANE_VOICE_ROLE : (this.opts.roleFor ?? speakerRole)(opts.who);
    this.roleEl.textContent = role ?? '';
    this.roleEl.hidden = !role;

    const chosenId = opts.narrate || opts.who === 'none' ? undefined : (opts.portrait ?? this.opts.portraitFor?.(opts.who) ?? opts.who);
    const portraitId = portraitIdIn(this.opts.artNamespace, chosenId);
    const style = portraitId ? `object-position:${dialogueObjectPosition(portraitId)}` : undefined;
    const basePortraitHtml = portraitImgHtml(portraitId, '', { style, manualCrop: true });
    const studioKey =
      !this.opts.artNamespace && this.opts.prefer3dPortraits !== false && portraitId
        ? portraitId.replace(/-x2$/, '').replace(/-(macalania|omnis|natus)$/, '')
        : undefined;
    const studioSrc = studioKey ? spira3dPortraitUrl(studioKey) : null;
    const studioLayer = studioSrc
      ? `<img src="${studioSrc}" alt="" data-studio3d="1" data-face-crop-manual="1" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 18%;z-index:2" draggable="false" onerror="this.remove()" />`
      : '';
    // On explicit 3D stages (`prefer3dPortraits: true`), emit ONLY the unified 3D studio portrait (zero 2D cutout);
    // elsewhere layer the 3D studio portrait cleanly on top so legacy crop assertions & fallbacks remain intact.
    const portraitHtml =
      this.opts.prefer3dPortraits === true && studioLayer
        ? studioLayer
        : basePortraitHtml
          ? `${basePortraitHtml}${studioLayer}`
          : studioLayer;
    this.portraitEl.innerHTML = portraitHtml;
    this.el.classList.toggle('dbox--no-portrait', opts.narrate || !portraitHtml);
    if (portraitHtml) {
      const imgs = [...this.portraitEl.querySelectorAll('img')];
      let alive = imgs.length;
      for (const img of imgs) {
        img.addEventListener(
          'error',
          () => {
            img.remove();
            alive--;
            if (alive <= 0) this.el.classList.add('dbox--no-portrait');
          },
          { once: true },
        );
      }
    }

    this.renderRevealed();
    this.show();

    return new Promise((resolve) => {
      this.resolveAdvance = resolve;
    });
  }

  private enterWaiting(): void {
    this.typingState = 'waiting';
    this.el.classList.add('dbox--waiting');
    if (this.explicitAutoMs !== undefined) {
      this.autoDeadline = performance.now() + this.explicitAutoMs;
    } else if (this.autoModeOn) {
      this.autoDeadline = performance.now() + autoAdvanceHoldMs(this.fullText);
    } else {
      this.autoDeadline = null;
    }
  }

  private completeAdvance(): void {
    this.voice.stop(); // Confirm (or the timer) moved on: the line's voice fades out; a line never talks over the next
    this.typingState = 'idle';
    this.autoDeadline = null;
    this.el.classList.remove('dbox--waiting');
    const resolve = this.resolveAdvance;
    this.resolveAdvance = null;
    resolve?.();
  }

  private renderRevealed(): void {
    const n = computeRevealCount(this.fullText, this.elapsedMs, this.textSpeed);
    this.textEl.textContent = this.fullText.slice(0, n);
  }

  private show(): void {
    this.el.classList.add('dbox--visible');
  }
}
