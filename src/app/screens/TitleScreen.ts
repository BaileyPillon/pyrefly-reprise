import './frontend/frontend.css';
import '../../ui/spira/spira-frontend.css';
import '../../ui/spira/spira-campfire-focus.css';
import type { Camera, Scene } from 'three';
import { Screen } from '../Screen.ts';
import { TitleBackdrop, type TitleVistaId } from '../../engine/spira3d/TitleBackdrop.ts';
import { CampfireDirector, mountSpira3dTitleShell, spira3dTitlePalette } from '../../engine/spira3d/CampfireDirector.ts';
import type { InputSnapshot } from '../Input.ts';
import { audio } from '../../audio/index.ts';
import { enterDemoTitle, type DemoTitle } from '../demo/demoTitle.ts';
import { installInkGoldStyles, playWipe, prefersReducedMotion } from '../../ui/inkgold/index.ts';
import type { Briefing } from '../../ui/coach/Briefing.ts';
import { makeBriefing, briefingDue } from './raiseBriefing.ts';
import { onboardingLive } from '../../ui/coach/coachState.ts';
import { ParallaxField, normalisePointer } from './frontend/parallax.ts';
import { MoteField } from './frontend/motes.ts';
import { titleMarkup, upgradeTitlePlanes } from './frontend/titleMarkup.ts';
import { TITLE_PLACEHOLDERS, decodeTitleLayers, revealTitleWhenDecoded } from './frontend/titleReveal.ts';
import './frontend/title-echo.css';
import { readSetting } from '../SaveData.ts';
import { DEFAULT_TITLE_ART, TITLE_ARTS, cycle, titleArtOf, titleArtPick, type TitleArt } from '../saveFrontend.ts';
import { beginFrontEndWarm, holdForNextScreen, prefetchModeFrom, startFrontEndWarm } from './frontendWarm.ts';
import { BTS_KEY, BTS_LIVE } from '../changelog/behindTheScenes.ts';
import { buildTagText, readBuildInfo } from '../changelog/buildInfo.ts';
import { TitleInfo } from './frontend/titleInfo.ts';
import { BTS_ACTION, CHANGELOG_ACTION, CHANGELOG_KEY, TITLE_ART_ACTION, TITLE_ART_KEY } from './frontend/titleInfoHtml.ts';

/** Cross-fade duration (ms) when cycling 2D title art via the T key. */
export const TITLE_CROSSFADE_MS = 300;
const TITLE_SWAP_DECODE_CAP_MS = 1500;

/**
 * Shared title screen for Final Fantasy X and X-2 (`Echoes of Spira`).
 * Runs the live 3D Spira campfire/vista stage by default (with `?title=2d` fallback)
 * and delegates interactive Guardian/weapon focus to {@link CampfireDirector}.
 */
export class TitleScreen extends Screen {
  readonly name = 'title';
  private art: TitleArt = DEFAULT_TITLE_ART;
  private advancing = false;
  private swapping = false;
  private ghost: HTMLElement | null = null;
  private stage: HTMLElement | null = null;
  private parallax: ParallaxField | null = null;
  private motes: MoteField | null = null;
  private reduceMotion = false;
  private briefing: Briefing | null = null;
  private info: TitleInfo | null = null;
  private demo: DemoTitle | null = null;
  private demoChecked = false;
  private backdrop3d: TitleBackdrop | null = null;
  private campfire: CampfireDirector | null = null;
  private menuIndex = 0;
  private cinemaMode = false;

  private readonly onResize = (): void => this.layout();

  private isModalOpen(): boolean {
    return Boolean(this.info?.openKind) || Boolean(this.briefing && !this.briefing.finished);
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    const { x, y } = normalisePointer(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
    this.campfire?.setPointer(x, y);
    if (this.reduceMotion) return;
    this.parallax?.setPointer(x, y);
    this.backdrop3d?.setPointer(x, y);
  };

  private setCinemaMode(on: boolean): void {
    if (!this.backdrop3d || this.cinemaMode === on) return;
    this.cinemaMode = on;
    this.backdrop3d.setCinemaMode(on);
    this.root?.querySelector('.spira-title')?.classList.toggle('spira-title--cinema', on);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || this.advancing) return;
    if (e.code === CHANGELOG_KEY) return void (!e.repeat && this.info?.open('changelog'));
    if (BTS_LIVE && e.code === BTS_KEY) return void (!e.repeat && this.info?.open('bts'));
    if (this.isModalOpen() || this.campfire?.handleKeyDown(e)) return;
    if (e.code === TITLE_ART_KEY) return void (!e.repeat && this.cycleArt());
    if (e.code === 'KeyH' && this.backdrop3d) return void (!e.repeat && this.setCinemaMode(!this.cinemaMode));
    if (e.code === 'Escape' && this.cinemaMode) return void this.setCinemaMode(false);
    if (e.code === 'KeyB' && onboardingLive()) void this.replayBriefing();
  };

  override enter(): void {
    installInkGoldStyles();
    this.reduceMotion = prefersReducedMotion() || readSetting('reduceMotion') === true;

    this.mountArt(titleArtOf(readSetting('titleArt')), false);
    this.mountSpira3dTitle();
    this.info = new TitleInfo(this.root, this.app, () => this.reduceMotion, () => this.advancing);
    beginFrontEndWarm(this.app, () => briefingDue(this.app), prefetchModeFrom(window.location.search));

    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('keydown', this.onKey);
    this.root.addEventListener('pointermove', this.onPointerMove, { passive: true });
    this.layout();

    void audio.playMusic('title', { fade: 1.6 }).catch(() => {
      /* audio unlocks on first gesture */
    });
    if (this.backdrop3d) this.syncVistaAmbience(this.backdrop3d.vistaId);
    void this.app.fade('clear', 700);
  }

  private mountArt(art: TitleArt, swapped: boolean): void {
    this.art = art;
    this.motes?.dispose();
    this.motes = null;
    this.root.className = `screen fe fe-title ig${art === 'echo' ? ' fe-title--echo' : ''}`;
    this.root.innerHTML = titleMarkup({ briefingChip: onboardingLive(), art });
    this.stage = this.root;
    if (swapped) {
      this.root.style.setProperty('--fe-title-ph', `url("${TITLE_PLACEHOLDERS[art]}")`);
      this.root.classList.add('fe-title--decoded');
      this.root.dataset['titleReveal'] = 'swapped';
    } else {
      void revealTitleWhenDecoded(this.root, { placeholder: TITLE_PLACEHOLDERS[art] });
    }
    void upgradeTitlePlanes(this.root, art);

    const motes = this.root.querySelector('.fe-title__motes');
    if (motes instanceof HTMLElement) {
      this.motes = new MoteField(motes, {
        reduceMotion: this.reduceMotion,
        count: readSetting('lowEffects') === true ? 8 : undefined,
      });
    }

    const far = this.root.querySelector('.fe-title__plane--far');
    const near = this.root.querySelector('.fe-title__plane--near');
    const cast = this.root.querySelector('.fe-title__cast');
    const layers = [
      far instanceof HTMLElement ? { el: far, depth: 0.35, scale: 1.045 } : null,
      near instanceof HTMLElement ? { el: near, depth: 1, scale: 1.06 } : null,
      cast instanceof HTMLElement ? { el: cast, depth: 1.35, scale: 1 } : null,
    ].filter((l): l is { el: HTMLElement; depth: number; scale: number } => l !== null);
    if (art === 'echo') for (const layer of layers) layer.scale = 1;
    this.parallax = new ParallaxField({ layers, reduceMotion: this.reduceMotion });
    this.layout();
  }

  private syncVistaAmbience(vistaId: TitleVistaId): void {
    audio.setSpiraAmbience?.(vistaId === 'macalania' ? 'macalania' : vistaId === 'fahrenheit' ? 'fahrenheit' : 'campfire');
  }

  private cycleArt(): void {
    if (this.advancing || this.swapping || this.isModalOpen()) return;
    if (this.backdrop3d) {
      this.campfire?.resetImmediate();
      const nextVista = this.backdrop3d.cycleVista();
      this.syncVistaAmbience(nextVista);
      audio.playSfx('cursor-move');
      const pill = this.root.querySelector<HTMLElement>('.spira-title__vista-label');
      if (pill) pill.textContent = this.backdrop3d.vistaLabel;
      this.app.renderer.applyPalette(spira3dTitlePalette(nextVista));
      return;
    }
    void this.swapArt(cycle(TITLE_ARTS, this.art, 1));
  }

  private async swapArt(next: TitleArt): Promise<void> {
    this.swapping = true;
    try {
      this.app.save.setSettings(titleArtPick(next));
      const ghost = this.takeGhost();
      this.mountArt(next, true);
      await decodeTitleLayers(this.root, TITLE_SWAP_DECODE_CAP_MS);
      await this.fadeGhost(ghost);
    } finally {
      this.swapping = false;
    }
  }

  private takeGhost(): HTMLElement | null {
    const parent = this.root.parentElement;
    if (!parent) return null;
    this.ghost?.remove();
    const ghost = document.createElement('div');
    ghost.className = this.root.className.replace(/(^|\s)screen(?=\s|$)/, '$1fe-title__ghost');
    ghost.style.cssText = this.root.style.cssText;
    ghost.style.pointerEvents = 'none';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    while (this.root.firstChild) ghost.appendChild(this.root.firstChild);
    parent.appendChild(ghost);
    this.ghost = ghost;
    return ghost;
  }

  private fadeGhost(ghost: HTMLElement | null): Promise<void> {
    if (!ghost) return Promise.resolve();
    const done = (): void => {
      ghost.remove();
      if (this.ghost === ghost) this.ghost = null;
    };
    if (this.reduceMotion) {
      done();
      return Promise.resolve();
    }
    ghost.style.transition = `opacity ${TITLE_CROSSFADE_MS}ms ease`;
    void ghost.offsetWidth;
    ghost.style.opacity = '0';
    return new Promise<void>((resolve) => window.setTimeout(() => (done(), resolve()), TITLE_CROSSFADE_MS + 40));
  }

  private mountSpira3dTitle(): void {
    const search = typeof location === 'undefined' ? '' : location.search;
    if (new URLSearchParams(search).get('title') === '2d' || typeof document === 'undefined') return;
    if (this.app.renderer?.applyPalette) {
      try {
        this.backdrop3d = new TitleBackdrop(readSetting('lowEffects') === true);
        this.backdrop3d.resize(window.innerWidth || 1280, window.innerHeight || 720);
        this.app.renderer.applyPalette(spira3dTitlePalette('zanarkand'));
      } catch {
        this.backdrop3d?.dispose();
        this.backdrop3d = null;
      }
    }

    const overlay = mountSpira3dTitleShell(this.root, {
      vistaLabel: this.backdrop3d?.vistaLabel ?? 'Zanarkand Ruins · Campfire',
      briefingLive: onboardingLive(),
      buildLabel: buildTagText(readBuildInfo()),
      titleArtAction: TITLE_ART_ACTION,
      changelogAction: CHANGELOG_ACTION,
      onMenuHover: (idx) => this.setMenuIndex(idx),
    });
    this.menuIndex = 0;

    if (this.backdrop3d) {
      const bd = this.backdrop3d;
      this.campfire = new CampfireDirector({
        scene: bd.scene,
        camera: bd.camera,
        overlayRoot: overlay,
        eventRoot: this.root,
        isZanarkandActive: () => bd.vistaId === 'zanarkand',
        isBlocked: () => this.advancing || this.isModalOpen(),
        isReducedMotion: () => this.reduceMotion,
        onOrbitDragging: (active) => bd.setDragging(active),
        onOrbitDelta: (dyaw, dpitch) => bd.addOrbitDelta(dyaw, dpitch),
      });
    }
  }

  private setMenuIndex(idx: number): void {
    const btns = [...this.root.querySelectorAll<HTMLButtonElement>('.spira-title__btn')];
    if (btns.length === 0) return;
    this.menuIndex = ((idx % btns.length) + btns.length) % btns.length;
    btns.forEach((b, i) => b.classList.toggle('spira-title__btn--sel', i === this.menuIndex));
  }

  private activateSelectedMenu(): void {
    const act = this.root.querySelectorAll<HTMLButtonElement>('.spira-title__btn')[this.menuIndex]?.dataset['action'];
    if (act === 'title:pilgrimage') return void this.startPilgrimage();
    if (act === 'title:briefing') return void this.replayBriefing();
    if (act === CHANGELOG_ACTION) return void this.info?.open('changelog');
    void this.advance();
  }

  private async startPilgrimage(): Promise<void> {
    if (this.advancing) return;
    this.advancing = true;
    void audio.playSfxFromSprite('battle-start');
    await playWipe(this.app.uiRoot, { onCover: () => void this.app.flow.startPilgrimage() });
  }

  override render(): { scene: Scene; camera: Camera } | null {
    return this.backdrop3d ? { scene: this.backdrop3d.scene, camera: this.backdrop3d.camera } : null;
  }

  override exit(): void {
    this.campfire?.dispose();
    this.backdrop3d?.dispose();
    this.ghost?.remove();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey);
    this.root.removeEventListener('pointermove', this.onPointerMove);
    this.motes?.dispose();
    this.briefing?.skip();
    this.info?.dispose();
    this.demo?.dispose();
    this.campfire = null;
    this.backdrop3d = null;
    this.ghost = null;
    this.motes = null;
    this.parallax = null;
    this.briefing = null;
    this.info = null;
    this.demo = null;
    this.stage = null;
  }

  private async replayBriefing(): Promise<void> {
    if (this.briefing && !this.briefing.finished) return;
    const briefing = makeBriefing(this.app);
    this.briefing = briefing;
    try {
      await briefing.show();
    } finally {
      this.briefing = null;
    }
  }

  private layout(): void {
    if (!this.stage) return;
    const w = this.stage.clientWidth || window.innerWidth;
    const h = this.stage.clientHeight || window.innerHeight;
    this.motes?.resize(w, h);
    this.backdrop3d?.resize(w, h);
  }

  override update(dt: number): void {
    if (!this.demoChecked) [this.demoChecked, this.demo] = [true, enterDemoTitle(this.app)];
    this.demo?.update(this.advancing || this.briefing !== null);
    this.backdrop3d?.update(dt, this.reduceMotion);
    this.campfire?.update(dt, this.reduceMotion);
    if (this.reduceMotion) return;
    this.parallax?.update(dt);
    this.motes?.update(dt);
  }

  override handleInput(input: InputSnapshot): void {
    if (this.demo?.holding() || (this.briefing && !this.briefing.finished)) return;
    if (!this.reduceMotion) {
      this.parallax?.setStick(input.axis.x, input.axis.y);
      if (Math.abs(input.axis.x) > 0.05 || Math.abs(input.axis.y) > 0.05) this.backdrop3d?.setPointer(input.axis.x, input.axis.y);
    }
    if (input.actions.includes('title:briefing')) return void this.replayBriefing();
    if (!this.advancing && input.actions.includes('title:pilgrimage')) return void this.startPilgrimage();
    if (!this.advancing && input.actions.includes(CHANGELOG_ACTION)) return void this.info?.open('changelog');
    if (BTS_LIVE && !this.advancing && input.actions.includes(BTS_ACTION)) return void this.info?.open('bts');
    if (!this.advancing && input.actions.includes(TITLE_ART_ACTION)) return void this.cycleArt();
    if (!this.advancing && input.lastDevice === 'gamepad' && input.justPressed('triangle')) return void this.cycleArt();
    if (this.advancing) return;
    if (this.campfire?.isFocused) {
      if (input.lastDevice === 'gamepad') {
        if (input.consume('right')) this.campfire.cycleGuardian(1);
        else if (input.consume('left')) this.campfire.cycleGuardian(-1);
        else if (input.consume('cancel')) this.campfire.stepBack();
      }
      return;
    }
    if (this.root?.querySelector?.('.spira-title__btn')) {
      if (input.consume('up')) (audio.playSfx('cursor-move'), this.setMenuIndex(this.menuIndex - 1));
      else if (input.consume('down')) (audio.playSfx('cursor-move'), this.setMenuIndex(this.menuIndex + 1));
      if (input.justPressed('confirm') || input.justPressed('start')) return void this.activateSelectedMenu();
    } else if (input.justPressed('confirm') || input.justPressed('start')) {
      return void this.advance();
    }
    if (input.actions.includes('confirm')) void this.advance();
  }

  private async advance(): Promise<void> {
    if (this.advancing) return;
    this.advancing = true;
    void audio.playSfxFromSprite('battle-start');
    startFrontEndWarm(this.app, briefingDue(this.app));
    await holdForNextScreen(this.app, briefingDue(this.app));
    await playWipe(this.app.uiRoot, { onCover: () => void this.app.startFlow() });
  }

  override trigger(name: string): boolean {
    if (name !== 'confirm' && name !== 'start') return false;
    void this.advance();
    return true;
  }

  override snapshot(): Record<string, unknown> {
    return {
      advancing: this.advancing,
      skin: 'ink-and-gold',
      art: this.art,
      reduceMotion: this.reduceMotion,
      reveal: this.root.dataset['titleReveal'] ?? 'pending',
      motes: this.motes?.size ?? 0,
      parallax: this.parallax?.offset() ?? null,
      info: this.info?.snapshot() ?? null,
      demo: this.demo ? { idleSeconds: this.demo.idleSeconds() } : null,
      campfireFocus: this.campfire?.focusedSubject ?? null,
    };
  }
}
