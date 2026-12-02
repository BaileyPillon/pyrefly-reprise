import '../../ui/common/cutscene.css';
import '../../ui/spira/spira-hud.css';
import type { Camera, Scene } from 'three';
import { Screen } from '../Screen.ts';
import type { InputSnapshot } from '../Input.ts';
import { audio } from '../../audio/index.ts';
import { fadeMsToSec } from '../../audio/AudioManager.ts';
import { voice } from '../../audio/voice/index.ts';
import { gatedVoice } from '../../story/voice/voicePort.ts';
import { artNamespaceOfScene, backdropFileOf } from '../../data/art/artNamespace.ts';
import { getChapter, type ChapterId } from '../../data/encounters.ts';
import { battleStart, beat, camera, fx, music, narrate, say, type SpeakerId, type StoryScript } from '../../story/dsl.ts';
import {
  CutsceneRunner,
  createNoopPorts,
  type CutscenePorts,
  type CutsceneRunResult,
} from '../../story/runner/CutsceneRunner.ts';
import { DialogueBox } from '../../ui/common/DialogueBox.ts';
import { ControlsHint, type ControlHintItem } from '../../ui/common/ControlsHint.ts';
import { chapterLabel } from '../../ui/common/roman.ts';
import { escapeHtml } from '../../ui/common/html.ts';
import { installInkGoldStyles, prefersReducedMotion } from '../../ui/inkgold/index.ts';
import { setPauseMusic } from '../../ui/common/pauseMusic.ts';
import { readSetting } from '../SaveData.ts';
import { classic2dForced } from '../../scenes/spira-flagship-scenes.ts';
import { flagshipNumeralFor } from './frontend/chapterGrid.ts';
import { has3dCutsceneStage, Spira3dCutsceneStage } from '../../engine/spira3d/Spira3dCutsceneStage.ts';
import { PauseScreen } from './PauseScreen.ts';
import { createPauseKeyLatch, type PauseKeyLatch } from './pause/keys.ts';
import { CutsceneStage } from './CutsceneStage.ts';
import { swapCutscenePlate } from './cutscenePlate.ts';
import { stageScene } from './sceneArt.ts';

/**
 * One row, and it says what the keys actually do.
 *
 * Critic round 02 #30 measured runs of 13, 17, 29 and 36 consecutive Enter
 * presses changing nothing, because the script spends 38.6 s of Chapter 1's
 * opening inside `beat`/`wait` steps the dialogue box never sees — and the
 * strip advertised only ADVANCE, with SKIP SCENE buried as the eighth row of
 * the pause list. Enter now moves the script on at any point (see
 * {@link CutsceneScreen.handleInput}), holding it fast-forwards, and the strip
 * says both.
 */
export const CUTSCENE_HINTS: ControlHintItem[] = [
  // Touch (PR-0073): a tap on this chip or on the dialogue card advances (both carry `confirm`). A held touch or
  // mouse button fast-forwards nothing (`Input` reports clicks only, CHK-015), so skip is left to the menu chip.
  { keyboard: 'Enter', gamepad: 'Cross', label: 'advance', action: 'confirm', touch: 'Tap' },
  { keyboard: 'Hold Enter', gamepad: 'Hold Cross', label: 'skip', pointer: null, touch: null },
  // Esc opens the pause menu, which is where SKIP SCENE also lives.
  { keyboard: 'Esc', gamepad: 'Circle', label: 'menu', action: 'cancel', touch: 'Tap here' },
];

/**
 * How long Confirm has to be held before it stops advancing line by line and
 * starts fast-forwarding. Long enough that a firm tap on a slow frame is still
 * a tap.
 */
const HOLD_TO_SKIP_MS = 550;

/**
 * A tiny built-in script so `window.__pyrefly.goto('cutscene')` always has
 * something to play for screenshots even before a story agent's chapter
 * scripts are filled in — see `src/story/scripts/*.ts`'s `TODO(story-agent)`
 * placeholders. Not chapter content.
 */
export const DEMO_CUTSCENE_SCRIPT: StoryScript = [
  music('boss-gui'), // 2026-10-12: `boss-dread`'s MP3 is retired (music batch 2); `boss-gui` plays the same dread, as an original
  camera('cutscene_low', 0),
  // Leads with a `say` (portrait + name tag) rather than the `narrate`
  // variant, so a plain `goto('cutscene')`/screenshot with no advance shows
  // the fuller of the two box styles by default.
  say('tidus', 'So... Auron, you seeing this?', { emotion: 'determined' }),
  say('auron', 'Something is waiting for us up ahead.', { emotion: 'determined' }),
  narrate('The Prominence, near the summit. This is where it happened.'),
  beat(1200),
  say('tidus', "Great. My favorite kind of hike.", { emotion: 'smug' }),
  fx('spark', 'seymour'),
  say('seymour', "You've come a long way, son of Jecht.", { emotion: 'neutral' }),
  beat(1400),
  say('yuna', 'Kimahri...', { emotion: 'sad' }),
  battleStart(),
];

export interface CutsceneScreenOptions {
  /** Drives the backdrop image and, unless `ports.music` is overridden, is left to the script's own `music()` steps. */
  chapterId?: ChapterId;
  /** Explicit backdrop scene key, overriding `chapterId`'s. */
  backdropKey?: string;
  /** Defaults to {@link DEMO_CUTSCENE_SCRIPT}. */
  script?: StoryScript;
  /** Speaker -> display name / portrait overrides, passed straight to `DialogueBox`. */
  nameFor?: (who: SpeakerId) => string;
  portraitFor?: (who: SpeakerId) => string | undefined;
  /** Speaker -> role-chip tag; defaults to `speakerRole` (see `src/ui/common/speaker-roles.ts`). */
  roleFor?: (who: SpeakerId) => string | undefined;
  /** Override or extend the default ports (camera/moveActor are no-ops; fx/showActor/hideActor act on `CutsceneStage`). */
  ports?: Partial<CutscenePorts>;
  /** Esc fast-forwards the script. Default true. */
  skippable?: boolean;
  /**
   * Fast-forward the whole script from the first frame — matches
   * `BattleScreenFlow.ts`'s `CutsceneScreenOptions.skip` (a cutscene the
   * player has already seen, or `SaveData.settings.skipSeenCutscenes`).
   * Instantaneous port calls (`music`, `sfx`, flags) still fire; only the
   * timed ones (dialogue, wait, camera, fx, moveActor) are skipped.
   */
  startSkipped?: boolean;
  /**
   * Index of the first step to play, from a previous run's
   * `CutsceneRunResult.resumeAt`. This is how a `post` script plays its
   * authored scenes *after* the results panel instead of being thrown away at
   * the `results()` marker (critic round 02 #04).
   */
  resumeFrom?: number;
  onBattleStart?: (transition: Extract<CutsceneRunResult, { type: 'battleStart' }>['transition']) => void;
  /** `resumeAt` is the step index the script stopped on; hand it back as {@link resumeFrom}. */
  onResults?: (silent: boolean, resumeAt: number) => void;
  /** Called when the script falls off the end with neither marker (a mid-battle-style script run as a standalone screen). */
  onEnd?: () => void;
}

/**
 * Runs a `StoryScript` through `CutsceneRunner`, presenting it with a
 * `DialogueBox` over a backdrop image. Figures, drawn effects, flash and shake
 * live on a DOM-only `CutsceneStage` (no Three.js here); camera and movement
 * are no-ops. Pass `ports` to wire a real presenter in without touching this file.
 */
export class CutsceneScreen extends Screen {
  readonly name = 'cutscene';

  /**
   * Resolves once the script finishes (for any reason — `battleStart()`,
   * `results()`, or falling off the end) — satisfies the `FlowScreen<void>`
   * contract `BattleScreenFlow.ts` expects from `registerFlowScreens({ cutscene: ... })`.
   */
  readonly done: Promise<void>;
  private resolveDone!: () => void;

  /**
   * True once the player has hurried this scene: it started skipped (`startSkipped`, a seen scene), they held Confirm
   * past the hold-to-skip time, or they skipped it from the pause menu or Escape. The battle that follows opens
   * hurried too (PR-0061: `BattleScreenFlow` passes it on, `openingHurry.ts`).
   */
  get hurriedByPlayer(): boolean {
    return this.hurried;
  }

  private dialogueBox: DialogueBox | null = null;
  private hint: ControlsHint | null = null;
  private runner: CutsceneRunner | null = null;
  private hurried = false;
  private eyebrowEl: HTMLElement | null = null;
  private stage: CutsceneStage | null = null;
  private finished = false;
  private gone = false; // set on exit: a late decode or a late opening does nothing
  private lastResult: CutsceneRunResult | null = null;
  /** The pause overlay while it is up. */
  private pauseScreen: PauseScreen | null = null;
  /** True while the script's own waits are held on the pause gate. */
  private scriptPaused = false;
  private pauseWaiters: Array<() => void> = [];
  /** Confirm still held as of the last `handleInput`. See {@link update}. */
  private confirmDown = false;
  /** How long it has been held, in ms. Past {@link HOLD_TO_SKIP_MS} it fast-forwards. */
  private confirmHeldMs = 0;
  /** P opens the pause here too, as in battle (PR-0115). */
  private pKey: PauseKeyLatch | null = null;
  /** Live 3D in-engine cutscene arena & speaker-focused camera stage for Flagship 3D chapters. */
  private stage3d: Spira3dCutsceneStage | null = null;
  private reduceMotion = false;
  private readonly onResize = (): void => {
    this.stage3d?.resize(window.innerWidth || 1280, window.innerHeight || 720);
  };

  constructor(private readonly opts: CutsceneScreenOptions = {}) {
    super();
    this.done = new Promise((resolve) => {
      this.resolveDone = resolve;
    });
  }

  override enter(): void {
    installInkGoldStyles();
    this.reduceMotion = prefersReducedMotion() || readSetting('reduceMotion') === true;
    const chapter = this.opts.chapterId ? getChapter(this.opts.chapterId) : undefined;
    const use3dStage = Boolean(chapter && has3dCutsceneStage(chapter.id) && !classic2dForced() && typeof document !== 'undefined');
    if (use3dStage && chapter) {
      try {
        this.stage3d = new Spira3dCutsceneStage(chapter.id, readSetting('lowEffects') === true);
        this.stage3d.resize(window.innerWidth || 1280, window.innerHeight || 720);
        this.app.renderer.applyPalette({
          name: 'spira-cutscene-3d',
          filmic: true,
          exposure: 1.08,
          saturation: 1.05,
          bloomThreshold: 1.08,
          bloomStrength: 0.22,
          bloomRadius: 0.54,
          vignette: 0.22,
          vignetteRadius: 0.86,
          grain: 0.006,
          tiltMaxBlur: 0,
          anamorphic: 0.24,
          sunGlow: [0.62, 0.78, 0.065],
          sunColor: [0.96, 0.90, 0.78],
        });
        window.addEventListener('resize', this.onResize, { passive: true });
      } catch {
        this.stage3d = null;
      }
    }

    this.root.className = `screen cutscene ig${this.stage3d ? ' cutscene--3d' : ''}`;
    const sceneKey = backdropFileOf(this.opts.backdropKey ?? chapter?.sceneKey); // a code key names its plate (`artNamespace.ts#SCENE_BACKDROP_FILE`)
    // Wait cleanly for the live 3D stage + cast to finish streaming (capped at 8.5s) so even cold CDN viewers see the complete 3D arena on frame 1!
    const opening = this.stage3d
      ? this.opts.startSkipped === true
        ? null
        : Promise.race([this.stage3d.ready, new Promise<void>((r) => window.setTimeout(r, 8500))])
      : stageScene(this.root, this.opts.script ?? DEMO_CUTSCENE_SCRIPT, sceneKey, this.opts.startSkipped === true, () => this.gone);
    if (chapter?.game === 'ffx2') this.root.classList.add('ig--ffx2');

    // Chapter eyebrow, top-left: gold rule + `CHAPTER I  MT. GAGAZET - THE
    // PROMINENCE` [presentation-ink-and-gold.md, A-dialogue mockup].
    if (chapter) {
      this.eyebrowEl = document.createElement('div');
      this.eyebrowEl.className = 'cutscene__eyebrow';
      const flagshipNum = !classic2dForced() ? flagshipNumeralFor(chapter.id) : undefined;
      const label = flagshipNum ? `CHAPTER ${flagshipNum}` : chapterLabel(chapter);
      this.eyebrowEl.innerHTML = `<span class="cutscene__eyebrow-rule"></span><span class="cutscene__eyebrow-label">${label} &middot; ${escapeHtml(chapter.location.toUpperCase())}</span>`;
      this.root.appendChild(this.eyebrowEl);
    }

    // Backdrop, then the stage (figures, effects, and the box inside its shake layer), then the flash.
    const artNamespace = artNamespaceOfScene(sceneKey); // the experimental Leblanc chapter's story figures stand on its own paintings (`data/art/artNamespace.ts`)
    this.stage = new CutsceneStage(this.root, { wait: (ms) => this.waitGate(ms), skipping: () => this.runner?.skipped === true, ...(artNamespace ? { artNamespace } : {}) });
    this.stage.mount();
    this.stage.prepare(this.opts.script ?? DEMO_CUTSCENE_SCRIPT);
    voice.prefetchScript(this.opts.script ?? DEMO_CUTSCENE_SCRIPT); // the next few spoken lines are decoded before the box reaches them

    this.dialogueBox = new DialogueBox({
      root: this.stage.shakeEl,
      // Silent while skipping: the runner keeps calling `say` after a skip, and a held Confirm advances a line per frame; none of those may speak.
      voice: gatedVoice(voice, () => this.runner?.skipped === true || this.confirmHeldMs >= HOLD_TO_SKIP_MS),
      ...(chapter?.game === 'ffx' || chapter?.game === 'ffx2' ? { game: chapter.game } : {}),
      ...(this.opts.nameFor ? { nameFor: this.opts.nameFor } : {}),
      ...(this.opts.portraitFor ? { portraitFor: this.opts.portraitFor } : {}),
      ...(this.opts.roleFor ? { roleFor: this.opts.roleFor } : {}),
      ...(this.stage3d ? { prefer3dPortraits: true } : {}),
      ...(artNamespace ? { artNamespace } : {}), // the experimental Leblanc chapter's speakers show its own portraits
    });
    this.dialogueBox.mount();

    this.hint = new ControlsHint({ root: this.root, items: CUTSCENE_HINTS });
    this.hint.mount();
    this.pKey = createPauseKeyLatch(window);

    this.runner = new CutsceneRunner(this.buildPorts());
    if (this.opts.startSkipped) {
      this.hurried = true;
      this.runner.skip();
    }
    if (opening) void opening.then(() => this.gone || this.open());
    else this.open();
  }

  private open(): void {
    void this.app.fade('clear', 500);
    void this.playScript();
  }

  override exit(): void {
    this.gone = true;
    window.removeEventListener('resize', this.onResize);
    this.stage3d?.dispose();
    this.stage3d = null;
    // Anything parked on the gate must be released, or a script that was
    // paused when the screen went away would never finish its `run()`.
    this.setScriptPaused(false);
    this.pauseScreen = null;
    this.pKey?.dispose();
    this.hint?.unmount();
    voice.stop();
    this.dialogueBox?.unmount();
    this.stage?.unmount();
    this.eyebrowEl?.remove();
    this.resolveDone();
  }

  override handleInput(input: InputSnapshot): void {
    this.hint?.handleInput(input);

    // Confirm, in order of who has a use for it:
    //
    // 1. the dialogue box, if a line is typing or waiting — it completes the
    //    reveal, then advances;
    // 2. otherwise the **script**, which is where the 38.6 s of `beat`/`wait`
    //    steps live. The box was the only reader, and it returns early when it
    //    has no line in flight, so every press between lines was swallowed
    //    (critic round 02 #30). `nudge()` releases the step in flight and
    //    nothing more, so the next one still plays at its authored length.
    //
    // Held, it stops being an advance and becomes a fast-forward: `nudge()`
    // every frame runs the rest of the scene at whatever speed the player's
    // thumb asks for, without throwing the scene away the way SKIP does.
    const box = this.dialogueBox;
    const boxBusy = box?.visible === true && box.awaitingAdvance;
    if (boxBusy) box?.handleInput(input);

    // The hold itself is measured on the frame clock in `update`; this only
    // records whether the key is still down.
    this.confirmDown = input.pressed('confirm');

    if (!boxBusy && (input.consume('confirm') || input.actions.includes('confirm'))) {
      audio.playSfx('cursor-move');
      this.runner?.nudge();
    }

    const skippable = this.opts.skippable ?? true;
    const backedOut = input.consume('cancel') || input.actions.includes('cancel');
    const pPressed = this.pKey?.take() === true;
    if (!backedOut && !input.justPressed('start') && !pPressed) return;

    // Esc used to skip the scene outright. It now opens the same pause menu
    // the battle uses, with SKIP SCENE as one entry on it — so the key that
    // throws away a cutscene is a menu choice rather than a reflex, and the
    // options, the music player and the chapter dossier are reachable from a
    // cutscene too. A screen with no chapter behind it (the demo script, a
    // bare `goto('cutscene')`) has no dossier to show and keeps the old
    // straight-to-skip behaviour.
    const chapter = this.opts.chapterId ? getChapter(this.opts.chapterId) : undefined;
    if (!chapter) {
      if (skippable && backedOut) this.skipByPlayer();
      return;
    }
    if (this.pauseScreen) return;
    void this.openPause(chapter, skippable);
  }

  // ------------------------------------------------------------- the pause

  private async openPause(chapter: NonNullable<ReturnType<typeof getChapter>>, skippable: boolean): Promise<void> {
    if (this.pauseScreen || this.app.overlayActive) return;
    const screen = new PauseScreen({
      chapter,
      // A cutscene has no battle behind it, so the dossier's objectives all
      // read as untouched and ENCOUNTER PROGRESS has nothing to report —
      // which is the honest picture before the fight starts.
      onPause: (paused) => {
        this.setScriptPaused(paused);
        // Same hush as the battle's pause menu — see `ui/common/pauseMusic.ts`.
        setPauseMusic(audio, paused);
        voice.setPaused(paused); // a line freezes where it is and carries on when the menu closes
      },
      onResume: () => void this.closePause(),
      onChapterSelect: () => void this.app.goto('chapter-select'),
      onQuitToTitle: () => void this.app.goto('title'),
      ...(skippable
        ? {
            extraRows: [
              {
                id: 'skip-scene',
                label: 'Skip Scene',
                run: () => {
                  void this.closePause().then(() => this.skipByPlayer());
                },
              },
            ],
          }
        : {}),
    });
    this.pauseScreen = screen;
    await this.app.pushOverlay(screen);
  }

  private async closePause(): Promise<void> {
    if (!this.pauseScreen) return;
    this.pauseScreen = null;
    await this.app.popOverlay();
  }

  /**
   * Hold the script's own timed waits.
   *
   * The dialogue typewriter already stops with the App loop (it ticks from
   * `update`, which an overlay suspends), but `CutsceneRunner`'s `wait` port
   * is a bare `setTimeout` and would keep counting behind the menu — so a
   * player who paused mid-beat would come back to a line that had already
   * advanced. Same gate shape as `BattleScreen.pauseGate`.
   */
  private setScriptPaused(paused: boolean): void {
    this.scriptPaused = paused;
    if (paused) return;
    const waiters = this.pauseWaiters;
    this.pauseWaiters = [];
    for (const resolve of waiters) resolve();
  }

  private waitGate(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      window.setTimeout(() => {
        if (!this.scriptPaused) return resolve();
        this.pauseWaiters.push(resolve);
      }, ms);
    });
  }

  override render(): { scene: Scene; camera: Camera } | null {
    return this.stage3d ? { scene: this.stage3d.scene, camera: this.stage3d.camera } : null;
  }

  override update(dt: number): void {
    this.stage3d?.update(dt, this.reduceMotion);
    this.dialogueBox?.update(dt);

    // Held Confirm = fast-forward. Measured here rather than in `handleInput`
    // because this is the method with a clock, and a hold has to mean the same
    // length of time on a 144 Hz monitor as on a 30 fps one.
    if (!this.confirmDown) {
      this.confirmHeldMs = 0;
      return;
    }
    this.confirmHeldMs += dt * 1000;
    if (this.confirmHeldMs < HOLD_TO_SKIP_MS) return;
    this.hurried = true;
    this.runner?.nudge();
    this.dialogueBox?.forceAdvance();
  }

  /** The player skips the scene: remembered, so the battle after it opens hurried. */
  private skipByPlayer(): void {
    this.hurried = true;
    this.runner?.skip();
    voice.stop(); // the line in flight stops at once; the runner's later `say` calls are gated by `runner.skipped`
  }

  override trigger(name: string): boolean {
    if (name === 'skip' || name === 'cutscene:skip') {
      this.skipByPlayer();
      return true;
    }
    if (name === 'cutscene:advance') {
      this.dialogueBox?.forceAdvance();
      return true;
    }
    return false;
  }

  override snapshot(): Record<string, unknown> {
    return { finished: this.finished, result: this.lastResult, paused: this.pauseScreen !== null, cast: this.stage?.cast() ?? [] };
  }

  // ------------------------------------------------------------------ run

  private async playScript(): Promise<void> {
    if (!this.runner) return;
    const script = this.opts.script ?? DEMO_CUTSCENE_SCRIPT;
    const from = this.opts.resumeFrom ?? 0;
    const result = await this.runner.run(script, undefined, from > 0 ? { from } : {});
    this.lastResult = result;
    this.finished = true;
    // `fade('black')` is the stage's veil (under the box, `CutsceneStage.veil`); a scene that ends under it hands the black to #fade for the next screen.
    if (this.stage?.veiled) void this.app.fade('opaque', 0);
    if (result.type === 'battleStart') this.opts.onBattleStart?.(result.transition);
    else if (result.type === 'results') this.opts.onResults?.(result.silent, result.resumeAt);
    else this.opts.onEnd?.();

    // Resolve now, not in `exit()`: the flow's `await screen.done` triggers the replace that calls it.
    this.resolveDone();
  }

  private buildPorts(): CutscenePorts {
    const stage = this.stage;
    if (!this.dialogueBox || !stage) throw new Error('CutsceneScreen: buildPorts() called before the stage and dialogue box exist.');
    const box = this.dialogueBox;
    const s3d = this.stage3d;
    const dialoguePort = s3d
      ? {
          say: (step: Parameters<DialogueBox['say']>[0]) => {
            s3d.focusSpeaker(step.who);
            return box.say(step);
          },
          narrate: (step: Parameters<DialogueBox['narrate']>[0]) => {
            s3d.focusSpeaker('narrator');
            return box.narrate(step);
          },
          choice: (step: Parameters<DialogueBox['choice']>[0]) => box.choice(step),
          hide: () => box.hide(),
        }
      : box;
    const base = createNoopPorts({
      dialogue: dialoguePort,
      camera: (rig) => {
        s3d?.focusCameraCue(rig);
      },
      fx: (key, at) => {
        s3d?.triggerFx(key, at);
        stage.fx(key, at);
      },
      showActor: (step) => {
        if (!s3d) stage.showActor(step);
      },
      hideActor: (step) => {
        if (!s3d) stage.hideActor(step);
      },
      setPose: (step) => {
        if (!s3d) stage.setPose(step);
      },
      music: (track, fade) => {
        // `fade` is the DSL's `MusicStep.fade`, authored in milliseconds
        // (`story/dsl.ts`); `AudioManager` wants seconds. PR-0089: this used to
        // forward the raw ms value, scheduling a multi-minute ramp instead of a
        // sub-two-second one, and `track === null` (stop the music) was
        // silently dropped instead of reaching `stopMusic`.
        if (track) void audio.playMusic(track, { fade: fadeMsToSec(fade, 1200) });
        else audio.stopMusic(fadeMsToSec(fade, 800));
      },
      wait: (ms) => this.waitGate(ms),
      moveActor: () => {},
      // A missing cue must cost a sound, never the scene. `playSfx` throws on
      // an unknown name, and the runner calls this synchronously mid-script:
      // unguarded, one bad key stopped every chapter's opening cutscene before
      // its first line. Same policy as the battle presenter's `cue()`.
      sfx: (key) => {
        try {
          audio.playSfx(key);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.warn(`[cutscene] sfx "${key}" skipped:`, err instanceof Error ? err.message.split('.')[0] : err);
        }
      },
      flash: (color, ms) => stage.flash(color, ms),
      backdrop: (key, ms, place) =>
        s3d ? Promise.resolve() : swapCutscenePlate(this.root, key, this.runner?.skipped ? 0 : ms, (m) => this.waitGate(m), place), // DSL `backdrop()` (2026-09-27)
      shake: (px, ms) => stage.shake(px, ms),
      fadeScreen: (to, ms) => (to === 'clear' ? Promise.all([this.app.fade('clear', ms), stage.veil(false, ms)]).then(() => {}) : stage.veil(true, ms)),
    });
    return { ...base, ...this.opts.ports };
  }
}
