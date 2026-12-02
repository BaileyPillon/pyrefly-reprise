/**
 * Interactive 3D Spira Bestiary & Guardian Model Studio Overlay
 * (`src/app/screens/SpiraBestiaryScreen.ts`).
 *
 * Pushed cleanly over the Spira 3D Atlas via `app.pushOverlay(...)`:
 *  - Renders its own live 3D studio scene (`SpiraBestiaryBackdrop`) via `override render()`
 *  - Temporarily hides sibling `.screen` DOM layers underneath so the 3D turntable shines cleanly
 *  - Full 360° click-drag orbit + scroll-wheel zoom + animation cycling (`Idle / Attack / Cast / Victory`)
 *  - Authentic FFX/FFX-2 Sensor / Scan tactical dossier for all 6 Flagship Bosses, 7 Guardians & 3 Gullwings
 */

import '../../ui/spira/spira-bestiary.css';
import type { Camera, Scene } from 'three';
import { Screen } from '../Screen.ts';
import type { InputSnapshot } from '../Input.ts';
import { readSetting } from '../SaveData.ts';
import { audio } from '../../audio/index.ts';
import { escapeHtml } from '../../ui/common/html.ts';
import { installInkGoldStyles, prefersReducedMotion } from '../../ui/inkgold/index.ts';
import {
  BESTIARY_LIGHTING_MOODS,
  BESTIARY_SPECIMENS,
  getBestiarySpecimen,
  SpiraBestiaryBackdrop,
  type BestiaryAnimKind,
  type BestiaryDressphereOption,
  type BestiaryLightingMood,
  type BestiarySpecimen,
  type ShippedYrpDressFolder,
} from '../../engine/spira3d/SpiraBestiaryBackdrop.ts';

export interface SpiraBestiaryScreenOptions {
  /** Initial specimen id to showcase when opening the Bestiary. */
  readonly initialSpecimenId?: string;
  /** Invoked on close so the caller can restore its renderer palette. */
  readonly onClose?: () => void;
}

/** Chronological Atlas Chapter I–VI mapping for the 6 Flagship Boss specimens. */
export const BESTIARY_FLAGSHIP_CHAPTERS: Readonly<Record<string, string>> = {
  wendigo: 'I',
  evrae: 'II',
  'evrae-airship': 'II',
  'seymour-flux': 'III',
  yunalesca: 'IV',
  'braskas-final-aeon': 'V',
  bahamut: 'VI',
  'ffx2-bahamut': 'VI',
};

export function flagshipChapterBadge(specimenId: string): string | null {
  const numeral = BESTIARY_FLAGSHIP_CHAPTERS[specimenId];
  return numeral ? `CHAPTER ${numeral}` : null;
}

const ANIM_BUTTONS: ReadonlyArray<{ readonly kind: BestiaryAnimKind; readonly label: string; readonly key: string }> = [
  { kind: 'idle', label: 'Idle', key: '1' },
  { kind: 'attack', label: 'Attack', key: '2' },
  { kind: 'cast', label: 'Cast', key: '3' },
  { kind: 'victory', label: 'Victory', key: '4' },
];

export class SpiraBestiaryScreen extends Screen {
  readonly name = 'spira-bestiary';

  private backdrop: SpiraBestiaryBackdrop | null = null;
  private selectedId: string;
  private activeDressFolder: ShippedYrpDressFolder | null = null;
  private lightingMood: BestiaryLightingMood = 'studio';
  private activeAnim: BestiaryAnimKind = 'idle';
  private loading = false;
  private autoRotate = true;
  private reduceMotion = false;
  private closing = false;

  private stageEl: HTMLElement | null = null;
  private dragging = false;
  private dragPointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  private releaseKeyboard: (() => void) | null = null;
  private readonly hiddenSiblings: Array<{ el: HTMLElement; prevDisplay: string }> = [];

  private readonly onResize = (): void => {
    this.backdrop?.resize(window.innerWidth || 1280, window.innerHeight || 720);
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !this.backdrop || !this.stageEl) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, [data-action]')) return;
    this.dragging = true;
    this.dragPointerId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.backdrop.setDragging(true);
    this.stageEl.classList.add('spira-bestiary__stage--dragging');
    try {
      this.stageEl.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests may not have an active pointer id
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging || !this.backdrop) return;
    if (this.dragPointerId !== null && e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.backdrop.addOrbitDelta(-dx * 0.0072, dy * 0.0048);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    if (this.dragPointerId !== null && e.pointerId !== this.dragPointerId) return;
    this.dragging = false;
    this.dragPointerId = null;
    this.backdrop?.setDragging(false);
    this.stageEl?.classList.remove('spira-bestiary__stage--dragging');
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!this.backdrop) return;
    const target = e.target as HTMLElement | null;
    // Let the left rail and right dossier scroll naturally when hovering over them
    if (target?.closest('.spira-bestiary__rail, .spira-bestiary__dossier')) return;
    e.preventDefault();
    const step = Math.sign(e.deltaY) * Math.min(0.65, Math.max(0.14, Math.abs(e.deltaY) * 0.0032));
    this.backdrop.addZoomDelta(step);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.closing) return;
    if (e.code === 'Escape' || e.code === 'Backspace' || e.code === 'KeyB') {
      if (!e.repeat) {
        e.preventDefault();
        this.close();
      }
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      this.stepSpecimen(-1);
      return;
    }
    if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      e.preventDefault();
      this.stepSpecimen(1);
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault();
      this.backdrop?.addOrbitDelta(0.28, 0);
      return;
    }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault();
      this.backdrop?.addOrbitDelta(-0.28, 0);
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Digit1') this.playAnimation('idle');
    else if (e.code === 'Digit2') this.playAnimation('attack');
    else if (e.code === 'Digit3') this.playAnimation('cast');
    else if (e.code === 'Digit4') this.playAnimation('victory');
    else if (e.code === 'Space') {
      e.preventDefault();
      this.toggleAutoRotate();
    } else if (e.code === 'KeyR') {
      this.resetCamera();
    } else if (e.code === 'KeyL') {
      this.cycleLightingMood();
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      this.backdrop?.addZoomDelta(-0.45);
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      this.backdrop?.addZoomDelta(0.45);
    }
  };

  constructor(private readonly opts: SpiraBestiaryScreenOptions = {}) {
    super();
    const initial = getBestiarySpecimen(opts.initialSpecimenId ?? 'seymour-flux');
    this.selectedId = initial.id;
    this.activeDressFolder = initial.dresspheres?.[0]?.folder ?? null;
  }

  override enter(): void {
    installInkGoldStyles();
    this.reduceMotion = prefersReducedMotion() || readSetting('reduceMotion') === true;
    this.autoRotate = !this.reduceMotion;
    audio.playSfx('menu-page');

    // Hide sibling screens underneath in `#ui` so the 3D turntable stage has zero DOM bleed-through
    const parent = this.root.parentElement;
    if (parent) {
      for (const child of Array.from(parent.children)) {
        if (child !== this.root && child instanceof HTMLElement && child.classList.contains('screen')) {
          this.hiddenSiblings.push({ el: child, prevDisplay: child.style.display });
          child.style.display = 'none';
        }
      }
    }

    // Claim keyboard so ChapterSelect's door listeners never receive keys while inspecting models
    if (typeof this.app.input?.claimKeyboard === 'function') {
      this.releaseKeyboard = this.app.input.claimKeyboard(this.onKey);
    }

    // Mount 3D Bestiary studio backdrop when WebGL renderer is available
    const hasRenderer = Boolean((this.app as { renderer?: unknown } | undefined)?.renderer);
    if (hasRenderer && typeof document !== 'undefined') {
      try {
        this.backdrop = new SpiraBestiaryBackdrop(this.selectedId, readSetting('lowEffects') === true, {
          onLoadingChange: (loading) => {
            this.loading = loading;
            this.syncLoadingBadge();
          },
          onAnimChange: (kind) => {
            this.activeAnim = kind;
            this.syncAnimButtons();
          },
          onDressphereChange: (folder) => {
            this.activeDressFolder = folder;
            this.syncRailCardsDom();
            this.syncWardrobeDom();
            this.syncDossierDom();
          },
          onLightingMoodChange: (mood) => {
            this.lightingMood = mood;
            this.syncLightingButtons();
          },
        });
        this.backdrop.setAutoRotate(this.autoRotate);
        this.backdrop.resize(window.innerWidth || 1280, window.innerHeight || 720);
        this.app.renderer.applyPalette({
          name: 'spira-bestiary-studio',
          filmic: true,
          exposure: 1.12,
          saturation: 1.07,
          bloomThreshold: 1.08,
          bloomStrength: 0.20,
          bloomRadius: 0.54,
          vignette: 0.22,
          vignetteRadius: 0.88,
          grain: 0.004,
          tiltMaxBlur: 0,
          anamorphic: 0.16,
          anamorphicTint: [0.78, 0.94, 1.0],
        });
        window.addEventListener('resize', this.onResize, { passive: true });
      } catch {
        this.backdrop = null;
      }
    }

    this.root.className = 'screen ig';
    this.renderShell();
    this.syncSelectionDom();

    this.stageEl = this.root.querySelector<HTMLElement>('.spira-bestiary__stage');
    this.stageEl?.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this.onPointerUp, { passive: true });
    this.root.addEventListener('wheel', this.onWheel, { passive: false });
  }

  override update(dt: number): void {
    this.backdrop?.update(dt, this.reduceMotion);
  }

  override render(): { scene: Scene; camera: Camera } | null {
    return this.backdrop ? { scene: this.backdrop.scene, camera: this.backdrop.camera } : null;
  }

  override handleInput(input: InputSnapshot): void {
    if (this.closing) return;

    for (const action of input.actions) {
      if (action === 'bestiary:back') {
        this.close();
        return;
      }
      if (action === 'bestiary:spin') {
        this.toggleAutoRotate();
        continue;
      }
      if (action === 'bestiary:reset') {
        this.resetCamera();
        continue;
      }
      if (action.startsWith('bestiary:select:')) {
        this.selectSpecimen(action.slice('bestiary:select:'.length));
        continue;
      }
      if (action.startsWith('bestiary:anim:')) {
        const kind = action.slice('bestiary:anim:'.length) as BestiaryAnimKind;
        this.playAnimation(kind);
        continue;
      }
      if (action.startsWith('bestiary:dress:')) {
        this.selectDressphere(action.slice('bestiary:dress:'.length));
        continue;
      }
      if (action.startsWith('bestiary:lighting:')) {
        this.selectLightingMood(action.slice('bestiary:lighting:'.length) as BestiaryLightingMood);
        continue;
      }
    }

    // Gamepad navigation & back support (keyboard is already handled immediately via claimKeyboard)
    if (input.lastDevice === 'gamepad') {
      if (input.consume('cancel') || input.consume('start')) {
        this.close();
        return;
      }
      if (input.consume('up')) this.stepSpecimen(-1);
      else if (input.consume('down')) this.stepSpecimen(1);
      if (input.pressed('left')) this.backdrop?.addOrbitDelta(0.04, 0);
      if (input.pressed('right')) this.backdrop?.addOrbitDelta(-0.04, 0);
      if (input.consume('l1')) this.cycleAnim(-1);
      else if (input.consume('r1')) this.cycleAnim(1);
    }
  }

  override trigger(name: string): boolean {
    if (name === 'bestiary:back' || name === 'close') {
      this.close();
      return true;
    }
    if (name.startsWith('bestiary:select:')) {
      this.selectSpecimen(name.slice('bestiary:select:'.length));
      return true;
    }
    if (name.startsWith('bestiary:anim:')) {
      const kind = name.slice('bestiary:anim:'.length) as BestiaryAnimKind;
      this.playAnimation(kind);
      return true;
    }
    if (name.startsWith('bestiary:dress:')) {
      this.selectDressphere(name.slice('bestiary:dress:'.length));
      return true;
    }
    if (name.startsWith('bestiary:lighting:')) {
      this.selectLightingMood(name.slice('bestiary:lighting:'.length) as BestiaryLightingMood);
      return true;
    }
    if (name === 'bestiary:reset') {
      this.resetCamera();
      return true;
    }
    return false;
  }

  override snapshot(): Record<string, unknown> {
    return {
      specimenId: this.selectedId,
      specimenCount: BESTIARY_SPECIMENS.length,
      dressphereFolder: this.activeDressFolder,
      lightingMood: this.lightingMood,
      animation: this.activeAnim,
      clipName: this.backdrop?.activeClipName ?? null,
      loading: this.loading,
      autoRotate: this.autoRotate,
    };
  }

  override exit(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.stageEl?.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('wheel', this.onWheel);
    this.stageEl = null;

    this.releaseKeyboard?.();
    this.releaseKeyboard = null;

    // Absorb any pending cancel edge so Esc closing the Bestiary never also cancels the Atlas below
    if (typeof this.app.input?.claimKeyboard === 'function') {
      this.app.input.claimKeyboard(() => undefined, { exclusive: true })();
    }

    this.backdrop?.dispose();
    this.backdrop = null;

    for (const item of this.hiddenSiblings) {
      item.el.style.display = item.prevDisplay;
    }
    this.hiddenSiblings.length = 0;

    this.opts.onClose?.();
    this.root.innerHTML = '';
  }

  // ------------------------------------------------------------------ actions

  private selectSpecimen(id: string): void {
    const spec = getBestiarySpecimen(id);
    if (spec.id === this.selectedId) return;
    this.selectedId = spec.id;
    this.activeDressFolder = spec.dresspheres?.[0]?.folder ?? null;
    this.activeAnim = 'idle';
    audio.playSfx('cursor-move');
    void this.backdrop?.selectSpecimen(spec.id);
    this.syncSelectionDom();
  }

  private getActiveDressOption(spec: BestiarySpecimen): BestiaryDressphereOption | null {
    const list = spec.dresspheres;
    if (!list || list.length === 0) return null;
    return list.find((d) => d.folder === this.activeDressFolder) ?? list[0]!;
  }

  private selectDressphere(folder: string): void {
    const spec = getBestiarySpecimen(this.selectedId);
    const opt = spec.dresspheres?.find((d) => d.folder === folder);
    if (!opt || opt.folder === this.activeDressFolder) return;
    this.activeDressFolder = opt.folder;
    if (this.backdrop) {
      void this.backdrop.setDressphere(opt.folder);
    } else {
      audio.playSfx('dressphere-swap');
    }
    this.syncRailCardsDom();
    this.syncWardrobeDom();
    this.syncDossierDom();
  }

  private selectLightingMood(mood: BestiaryLightingMood): void {
    if (!BESTIARY_LIGHTING_MOODS.some((m) => m.id === mood)) return;
    if (mood === this.lightingMood) return;
    this.lightingMood = mood;
    audio.playSfx('cursor-move');
    this.backdrop?.setLightingMood(mood);
    this.syncLightingButtons();
  }

  private cycleLightingMood(): void {
    const idx = BESTIARY_LIGHTING_MOODS.findIndex((m) => m.id === this.lightingMood);
    const next = BESTIARY_LIGHTING_MOODS[(idx + 1) % BESTIARY_LIGHTING_MOODS.length]!;
    this.selectLightingMood(next.id);
  }

  private stepSpecimen(delta: number): void {
    const idx = BESTIARY_SPECIMENS.findIndex((s) => s.id === this.selectedId);
    const next = BESTIARY_SPECIMENS[(idx + delta + BESTIARY_SPECIMENS.length) % BESTIARY_SPECIMENS.length]!;
    this.selectSpecimen(next.id);
  }

  private playAnimation(kind: BestiaryAnimKind): void {
    if (!ANIM_BUTTONS.some((b) => b.kind === kind)) return;
    this.activeAnim = kind;
    audio.playSfx('confirm');
    this.backdrop?.playAction(kind);
    this.syncAnimButtons();
  }

  private cycleAnim(delta: number): void {
    const idx = ANIM_BUTTONS.findIndex((b) => b.kind === this.activeAnim);
    const next = ANIM_BUTTONS[(idx + delta + ANIM_BUTTONS.length) % ANIM_BUTTONS.length]!;
    this.playAnimation(next.kind);
  }

  private toggleAutoRotate(): void {
    this.autoRotate = !this.autoRotate;
    this.backdrop?.setAutoRotate(this.autoRotate);
    audio.playSfx('cursor-move');
    const btn = this.root.querySelector<HTMLElement>('[data-action="bestiary:spin"]');
    if (btn) {
      btn.classList.toggle('spira-bestiary__pill--active', this.autoRotate);
      btn.setAttribute('aria-pressed', String(this.autoRotate));
    }
  }

  private resetCamera(): void {
    this.backdrop?.resetView();
    audio.playSfx('cursor-move');
  }

  private close(): void {
    if (this.closing) return;
    this.closing = true;
    audio.playSfx('cancel');
    void this.app.popOverlay();
  }

  // ------------------------------------------------------------------- markup

  private renderShell(): void {
    const bosses = BESTIARY_SPECIMENS.filter((s) => s.category === 'boss');
    const guardians = BESTIARY_SPECIMENS.filter((s) => s.category === 'guardian');
    const gullwings = BESTIARY_SPECIMENS.filter((s) => s.category === 'gullwing');

    const groupHtml = (title: string, items: readonly BestiarySpecimen[], mod = ''): string => `
      <div class="spira-bestiary__group${mod ? ` spira-bestiary__group--${mod}` : ''}">
        <div class="spira-bestiary__group-hdr">
          <span>${escapeHtml(title)}</span>
          <span class="spira-bestiary__group-count">${items.length}</span>
        </div>
        ${items
          .map((s) => {
            const chapterBadge = s.category === 'boss' ? flagshipChapterBadge(s.id) : null;
            const chapterMod = s.era === 'Final Fantasy X-2' ? ' spira-bestiary__chapter-pill--ffx2' : '';
            return `
          <button type="button" class="spira-bestiary__item" data-specimen="${escapeHtml(s.id)}" data-action="bestiary:select:${escapeHtml(s.id)}">
            <span class="spira-bestiary__item-top">
              <span class="spira-bestiary__item-name">${escapeHtml(s.name)}</span>
              ${chapterBadge ? `<span class="spira-bestiary__chapter-pill${chapterMod}">${escapeHtml(chapterBadge)}</span>` : ''}
            </span>
            <span class="spira-bestiary__item-sub">${escapeHtml(s.subtitle)}</span>
          </button>`;
          })
          .join('')}
      </div>
    `;

    const lightingButtonsHtml = BESTIARY_LIGHTING_MOODS.map(
      (m) => `
      <button type="button" class="spira-bestiary__mood-btn${m.id === this.lightingMood ? ' spira-bestiary__mood-btn--active' : ''}" data-lighting="${m.id}" data-action="bestiary:lighting:${m.id}" title="${escapeHtml(m.title)}" aria-pressed="${String(m.id === this.lightingMood)}">
        ${escapeHtml(m.label)}
      </button>`,
    ).join('');

    const animButtonsHtml = ANIM_BUTTONS.map(
      (b) => `
      <button type="button" class="spira-bestiary__anim-btn" data-anim="${b.kind}" data-action="bestiary:anim:${b.kind}">
        <span>${escapeHtml(b.label)}</span>
        <span class="spira-bestiary__anim-key">[${b.key}]</span>
      </button>`,
    ).join('');

    this.root.innerHTML = `
      <div class="spira-bestiary" role="dialog" aria-label="Spira 3D Bestiary and Guardian Model Studio">
        <header class="spira-bestiary__top">
          <div class="spira-bestiary__brand">
            <div class="spira-bestiary__eyebrow">✦ Spira 3D Bestiary</div>
            <div class="spira-bestiary__sub">Guardian Model Studio</div>
          </div>
          <div class="spira-bestiary__lighting" role="group" aria-label="Studio Lighting Mood">
            <span class="spira-bestiary__lighting-lbl">Lighting</span>
            ${lightingButtonsHtml}
          </div>
          <div class="spira-bestiary__tools">
            <button type="button" class="spira-bestiary__pill${this.autoRotate ? ' spira-bestiary__pill--active' : ''}" data-action="bestiary:spin" aria-pressed="${String(this.autoRotate)}">
              <span>Turntable</span>
              <span class="spira-bestiary__kbd">SPACE</span>
            </button>
            <button type="button" class="spira-bestiary__pill" data-action="bestiary:reset">
              <span>Reset View</span>
              <span class="spira-bestiary__kbd">R</span>
            </button>
            <button type="button" class="spira-bestiary__pill spira-bestiary__pill--back" data-action="bestiary:back">
              <span>← Back</span>
              <span class="spira-bestiary__kbd">ESC</span>
            </button>
          </div>
        </header>

        <nav class="spira-bestiary__rail" aria-label="Spira 3D Specimens">
          ${groupHtml('Flagship Bosses', bosses)}
          ${groupHtml('Guardians of Spira', guardians)}
          ${groupHtml('Gullwings · FFX-2', gullwings, 'gullwing')}
        </nav>

        <section class="spira-bestiary__stage" aria-label="3D Turntable Stage">
          <div class="spira-bestiary__loading" role="status" aria-live="polite">
            <span class="spira-bestiary__loading-dot"></span>
            <span>Summoning 3D Model…</span>
          </div>
          <div class="spira-bestiary__dock">
            <div class="spira-bestiary__wardrobe" role="group" aria-label="Garment Grid Dressphere Wardrobe" hidden></div>
            <div class="spira-bestiary__anims" role="group" aria-label="Animation Controls">
              ${animButtonsHtml}
            </div>
            <div class="spira-bestiary__hint">Drag to Spin 360° · Scroll to Zoom · ↑↓ Model · 1–4 Animate · L Lighting · Esc Back</div>
          </div>
        </section>

        <aside class="spira-bestiary__dossier" aria-label="Tactical Sensor Dossier"></aside>
      </div>
    `;
  }

  private syncSelectionDom(): void {
    const spec = getBestiarySpecimen(this.selectedId);
    for (const btn of this.root.querySelectorAll<HTMLElement>('.spira-bestiary__item[data-specimen]')) {
      const active = btn.dataset['specimen'] === spec.id;
      btn.classList.toggle('spira-bestiary__item--active', active);
      btn.setAttribute('aria-current', active ? 'true' : 'false');
      if (active && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ block: 'nearest' });
      }
    }

    this.syncRailCardsDom();
    this.syncWardrobeDom();
    this.syncDossierDom();
    this.syncLightingButtons();
    this.syncAnimButtons();
    this.syncLoadingBadge();
  }

  private syncRailCardsDom(): void {
    for (const btn of this.root.querySelectorAll<HTMLElement>('.spira-bestiary__item[data-specimen]')) {
      const id = btn.dataset['specimen'];
      if (!id) continue;
      const spec = getBestiarySpecimen(id);
      const activeDress = spec.id === this.selectedId ? this.getActiveDressOption(spec) : null;
      const nameEl = btn.querySelector<HTMLElement>('.spira-bestiary__item-name');
      const subEl = btn.querySelector<HTMLElement>('.spira-bestiary__item-sub');
      if (nameEl) {
        nameEl.textContent = activeDress
          ? `${spec.name.replace(/\s*\([^)]*\)\s*$/, '')} (${activeDress.label})`
          : spec.name;
      }
      if (subEl) {
        subEl.textContent = activeDress
          ? `Gullwings · ${activeDress.weaponLabel ?? activeDress.label}`
          : spec.subtitle;
      }
    }
  }

  private syncWardrobeDom(): void {
    const el = this.root.querySelector<HTMLElement>('.spira-bestiary__wardrobe');
    if (!el) return;
    const spec = getBestiarySpecimen(this.selectedId);
    const list = spec.dresspheres;
    if (!list || list.length === 0) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    const active = this.getActiveDressOption(spec)!;
    const pillsHtml = list
      .map(
        (d) => `
        <button type="button" class="spira-bestiary__dress-btn${d.folder === active.folder ? ' spira-bestiary__dress-btn--active' : ''}" data-dress="${escapeHtml(d.folder)}" data-action="bestiary:dress:${escapeHtml(d.folder)}" aria-pressed="${String(d.folder === active.folder)}">
          ${escapeHtml(d.label)}
        </button>`,
      )
      .join('');

    el.hidden = false;
    el.innerHTML = `
      <div class="spira-bestiary__wardrobe-hdr">
        <span class="spira-bestiary__wardrobe-lbl">✦ Garment Grid · Dressphere</span>
        <span class="spira-bestiary__wardrobe-note">${escapeHtml(active.roleNote)}</span>
      </div>
      <div class="spira-bestiary__wardrobe-pills">${pillsHtml}</div>
    `;
  }

  private syncDossierDom(): void {
    const spec = getBestiarySpecimen(this.selectedId);
    const dossier = this.root.querySelector<HTMLElement>('.spira-bestiary__dossier');
    if (!dossier) return;

    const activeDress = this.getActiveDressOption(spec);
    const displayName = activeDress
      ? `${spec.name.replace(/\s*\([^)]*\)\s*$/, '')} (${activeDress.label})`
      : spec.name;
    const displaySubtitle = activeDress
      ? `Gullwings · ${activeDress.label}`
      : spec.subtitle;
    const displayWhere = activeDress ? activeDress.roleNote : spec.roleOrLocation;
    const displayStats = activeDress
      ? spec.stats.map((st) => {
          if (st.key === 'DRESSPHERE') return { key: st.key, value: activeDress.label };
          if (st.key === 'WEAPON' && activeDress.weaponLabel) return { key: st.key, value: activeDress.weaponLabel };
          if (st.key === 'SPECIALTY' && activeDress.specialtyLabel) return { key: st.key, value: activeDress.specialtyLabel };
          return st;
        })
      : spec.stats;

    const displaySensor = activeDress ? activeDress.sensorQuote : spec.sensorLine;
    const displayLore = activeDress ? activeDress.bio : spec.scanLore;
    const displayTactic = activeDress ? activeDress.counsel : spec.tacticalNote;
    const displayBadges = activeDress
      ? [
          { label: activeDress.roleChip, tone: 'role' as const },
          {
            label: /^skills:/i.test(activeDress.skillsChip)
              ? activeDress.skillsChip
              : `Skills: ${activeDress.skillsChip}`,
            tone: 'weak' as const,
          },
          ...spec.badges.filter((b) => /^grid:/i.test(b.label)),
        ]
      : spec.badges;

    const catLabel =
      spec.category === 'boss'
        ? 'Flagship Boss'
        : spec.category === 'gullwing'
          ? 'Gullwings · FFX-2'
          : 'Guardian of Spira';
    const catMod =
      spec.category === 'guardian'
        ? ' spira-bestiary__cat-tag--guardian'
        : spec.category === 'gullwing'
          ? ' spira-bestiary__cat-tag--gullwing'
          : '';
    const statsHtml = displayStats
      .map(
        (st) => `
        <div class="spira-bestiary__stat">
          <span class="spira-bestiary__stat-k">${escapeHtml(st.key)}</span>
          <span class="spira-bestiary__stat-v">${escapeHtml(st.value)}</span>
        </div>`,
      )
      .join('');
    const badgesHtml = displayBadges
      .map(
        (b) => `<span class="spira-bestiary__badge spira-bestiary__badge--${b.tone}">${escapeHtml(b.label)}</span>`,
      )
      .join('');

    const chapterBadge = spec.category === 'boss' ? flagshipChapterBadge(spec.id) : null;
    const chapterMod = spec.era === 'Final Fantasy X-2' ? ' spira-bestiary__chapter-pill--ffx2' : '';

    dossier.innerHTML = `
      <div class="spira-bestiary__meta-row">
        <div class="spira-bestiary__meta-tags">
          <span class="spira-bestiary__cat-tag${catMod}">${escapeHtml(catLabel)}</span>
          ${chapterBadge ? `<span class="spira-bestiary__chapter-pill spira-bestiary__chapter-pill--dossier${chapterMod}">${escapeHtml(chapterBadge)}</span>` : ''}
        </div>
        <span class="spira-bestiary__era">${escapeHtml(spec.era)}</span>
      </div>
      <h2 class="spira-bestiary__name">${escapeHtml(displayName)}</h2>
      <div class="spira-bestiary__epithet">${escapeHtml(displaySubtitle)}</div>
      <div class="spira-bestiary__where">${escapeHtml(displayWhere)}</div>

      <div class="spira-bestiary__stats">${statsHtml}</div>

      <div class="spira-bestiary__section">
        <div class="spira-bestiary__sec-lbl">Sensor · Scan</div>
        <blockquote class="spira-bestiary__sensor">“${escapeHtml(displaySensor)}”</blockquote>
        <p class="spira-bestiary__lore">${escapeHtml(displayLore)}</p>
      </div>

      <div class="spira-bestiary__section">
        <div class="spira-bestiary__sec-lbl">Affinities & Tactical Profile</div>
        <div class="spira-bestiary__badges">${badgesHtml}</div>
      </div>

      <div class="spira-bestiary__section">
        <div class="spira-bestiary__sec-lbl">Field Counsel</div>
        <p class="spira-bestiary__tactic">${escapeHtml(displayTactic)}</p>
      </div>
    `;
  }

  private syncLightingButtons(): void {
    for (const btn of this.root.querySelectorAll<HTMLElement>('.spira-bestiary__mood-btn[data-lighting]')) {
      const active = btn.dataset['lighting'] === this.lightingMood;
      btn.classList.toggle('spira-bestiary__mood-btn--active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  private syncAnimButtons(): void {
    for (const btn of this.root.querySelectorAll<HTMLElement>('.spira-bestiary__anim-btn[data-anim]')) {
      btn.classList.toggle('spira-bestiary__anim-btn--active', btn.dataset['anim'] === this.activeAnim);
    }
  }

  private syncLoadingBadge(): void {
    const el = this.root.querySelector<HTMLElement>('.spira-bestiary__loading');
    if (el) el.classList.toggle('spira-bestiary__loading--show', this.loading);
  }
}
