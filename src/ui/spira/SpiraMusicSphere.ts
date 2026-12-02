/**
 * Spira Sphere Theater · Interactive Music Sphere (`src/ui/spira/SpiraMusicSphere.ts`).
 *
 * A sleek, translucent obsidian-and-gold Spiran glass drawer that opens from
 * a compact `♪ MUSIC SPHERE` (`M`) button on the Title Screen and Spira 3D Atlas
 * without obscuring the live 3D scene behind it:
 *   - Live 60fps Audio-Reactive Fayth Spectrum Halo (`<canvas>`) synced to
 *     `audio.getFrequencyEnergy()`, with a serene ambient breathing fallback
 *     before first user gesture or while muted.
 *   - Curated 4-tab soundtrack library containing ONLY verified shipped cues
 *     from `public/audio/manifest.json` & `src/audio/tracks/index.ts`.
 *   - Smooth crossfade track selection (`audio.playMusic(cueId)`), active
 *     playing pulse highlight, Mute/Unmute toggle, and Biome Ambience toggle.
 */

import './spira-music-sphere.css';
import { audio, hasTrack, isRetiredMusic, type SpiraBiome } from '../../audio/index.ts';
import {
  SPIRA_AMBIENCE_CHANGE_EVENT,
  getCurrentBiome,
  isSpiraBiome,
} from '../../audio/SpiraAmbience.ts';
import { escapeHtml } from '../common/html.ts';

export type MusicSphereTabId = 'pilgrimage' | 'bosses' | 'biomes' | 'gullwings';

export interface MusicSphereTrack {
  readonly cueId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly game: 'FFX' | 'FFX-2' | 'FFX / X-2';
}

export interface MusicSphereSection {
  readonly id: MusicSphereTabId;
  readonly tabLabel: string;
  readonly heading: string;
  readonly tracks: readonly MusicSphereTrack[];
}

/**
 * Curated Spira Soundtrack Library — strictly verified shipped cues present in
 * `public/audio/manifest.json` and `src/audio/tracks/index.ts` (zero retired or
 * unshipped cues, zero forbidden copy).
 */
export const MUSIC_SPHERE_SECTIONS: readonly MusicSphereSection[] = [
  {
    id: 'pilgrimage',
    tabLabel: 'Pilgrimage',
    heading: 'Pilgrimage & Title',
    tracks: [
      { cueId: 'title', title: 'Tide, Remembered', subtitle: 'Zanarkand Ruins · Campfire Vigil', game: 'FFX' },
      { cueId: 'chapter-select', title: 'Threshold, Unhurried', subtitle: 'Spira 3D Atlas · World Map', game: 'FFX / X-2' },
      { cueId: 'pause', title: 'Still Water', subtitle: 'Hymn of the Fayth · Quiet Rest', game: 'FFX / X-2' },
      { cueId: 'scene-farplane', title: 'Where Spirits Rest', subtitle: 'The Farplane · Moonlit Veil', game: 'FFX-2' },
      { cueId: 'ending-ffx', title: 'The Dream That Has To End', subtitle: 'Final Farewell · Dawn Over Spira', game: 'FFX' },
    ],
  },
  {
    id: 'bosses',
    tabLabel: 'Bosses',
    heading: 'Flagship Boss Anthems · Ch. I–VI',
    tracks: [
      { cueId: 'boss-challenge', title: 'Rite of Challenge', subtitle: 'Ch. I & IV · Wendigo & Lady Yunalesca', game: 'FFX' },
      { cueId: 'boss-evrae', title: 'Open Sky, Closed Gate', subtitle: 'Ch. II · Evrae · Airship Fahrenheit', game: 'FFX' },
      { cueId: 'boss-seymour', title: 'Noble Rot', subtitle: 'Ch. III · Seymour Flux · Mt. Gagazet', game: 'FFX' },
      { cueId: 'boss-jecht', title: 'Blitz for Two', subtitle: "Ch. V · Braska's Final Aeon · Dream's End", game: 'FFX' },
      { cueId: 'boss-bahamut', title: 'Dark Wings of Bevelle', subtitle: 'Ch. VI · Dark Bahamut · Bevelle Underground', game: 'FFX-2' },
      { cueId: 'boss-yu-yevon', title: 'No End', subtitle: 'Ch. V Finale · Yu Yevon · Heart of Sin', game: 'FFX' },
      { cueId: 'boss-seymour-macalania', title: 'The Courtesy', subtitle: 'Classic · Seymour & Anima · Lake Macalania', game: 'FFX' },
      { cueId: 'boss-yojimbo', title: "The Summoner's Sorrow", subtitle: 'Classic · Yojimbo · Stolen Fayth Cavern', game: 'FFX' },
      { cueId: 'boss-vegnagun', title: 'Iron Verdict', subtitle: 'Classic · Vegnagun · Farplane Abyss', game: 'FFX-2' },
      { cueId: 'boss-shuyin', title: 'The Weight of a Thousand Years', subtitle: 'Classic · Shuyin · Farplane Core', game: 'FFX-2' },
    ],
  },
  {
    id: 'biomes',
    tabLabel: 'Biomes',
    heading: 'Sacred Biomes · Ch. I–VI',
    tracks: [
      { cueId: 'scene-macalania-temple', title: 'The Frozen Temple', subtitle: 'Ch. I · Lake Macalania · Ice Cloister', game: 'FFX' },
      { cueId: 'scene-fahrenheit', title: 'Within the Hour', subtitle: 'Ch. II · Airship Fahrenheit · Cloud Deck', game: 'FFX' },
      { cueId: 'scene-gagazet', title: 'Where the Horns Fell Silent', subtitle: 'Ch. III · Mt. Gagazet · Mountain Gate', game: 'FFX' },
      { cueId: 'scene-zanarkand-dome', title: 'Where the Tide Stopped', subtitle: 'Ch. IV · Zanarkand Dome · Shattered Road', game: 'FFX' },
      { cueId: 'scene-dreams-end', title: 'A City That Never Was', subtitle: "Ch. V · Dream's End · Inside Sin", game: 'FFX' },
      { cueId: 'scene-bevelle-underground', title: 'Iron Undertow', subtitle: 'Ch. VI · Bevelle Underground · Ancient Vault', game: 'FFX-2' },
    ],
  },
  {
    id: 'gullwings',
    tabLabel: 'Gullwings',
    heading: 'Victory & Gullwings',
    tracks: [
      { cueId: 'battle-ffx', title: 'Hold the Trail', subtitle: 'Spira Pilgrimage · Battle Theme', game: 'FFX' },
      { cueId: 'boss-ffx2-fallen-aeons', title: 'Fallen Aeons', subtitle: 'Gullwings · High-Energy Clash', game: 'FFX-2' },
      { cueId: 'victory-ffx', title: 'Bright After the Storm', subtitle: 'FFX Victory Fanfare', game: 'FFX' },
      { cueId: 'victory-bahamut', title: 'Quiet Resolve', subtitle: 'Bevelle Triumph · Victory', game: 'FFX-2' },
      { cueId: 'victory-ffx2', title: 'Sphere Shine', subtitle: 'Gullwings Victory Groove', game: 'FFX-2' },
      { cueId: 'ending-ffx2', title: 'Wherever the Tide Takes Me', subtitle: 'FFX-2 Epilogue · New Horizon', game: 'FFX-2' },
    ],
  },
];

export const MUSIC_SPHERE_TRACKS: readonly MusicSphereTrack[] = MUSIC_SPHERE_SECTIONS.flatMap((s) => s.tracks);

const TRACK_BY_ID = new Map<string, MusicSphereTrack>(
  MUSIC_SPHERE_TRACKS.map((track) => [track.cueId, track]),
);

const BIOME_LABELS: Readonly<Record<SpiraBiome, string>> = {
  campfire: 'Zanarkand Campfire',
  kilika: 'Kilika Bay Tide',
  macalania: 'Macalania Aurora',
  fahrenheit: 'Fahrenheit Sky',
  gagazet: 'Gagazet Summit',
  zanarkand: 'Zanarkand Ruins',
  'dreams-end': "Dream's End",
  bevelle: 'Bevelle Prism',
  silent: 'Stillness',
};

const HALO_BAR_COUNT = 48;

export interface SpiraMusicSphereOptions {
  /** Screen root element where the drawer mounts (auto-cleans up if detached). */
  hostRoot: HTMLElement;
  /** Optional pre-existing trigger button (e.g., rendered inside `.spira-atlas-bar`). */
  triggerBtn?: HTMLButtonElement | null;
  /** Container to append a generated trigger pill when `triggerBtn` is omitted. */
  triggerMount?: HTMLElement | null;
  /** Visual placement hint for an auto-created trigger button. */
  floatingTrigger?: boolean;
  /** Optional guard preventing `M` toggle while a modal or screen transition is active. */
  isBlocked?: () => boolean;
  /** Optional reduced-motion getter. */
  reduceMotion?: () => boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function defaultReduceMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Interactive Spira Sphere Theater · Music Sphere controller.
 */
export class SpiraMusicSphere {
  private readonly hostRoot: HTMLElement;
  private readonly isBlocked: () => boolean;
  private readonly reduceMotion: () => boolean;
  private readonly triggerBtn: HTMLButtonElement | null;
  private readonly ownsTrigger: boolean;

  private drawer: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private activeTab: MusicSphereTabId = 'pilgrimage';
  private openState = false;
  private disposed = false;

  private rafId: number | null = null;
  private haloClock = 0;
  private lastFrameMs = 0;
  private lastKnownCue: string | null = null;
  private lastKnownMuted = false;
  private lastKnownAmbience = true;
  private lastKnownBiome: SpiraBiome = 'silent';
  private lastAudioBiome: SpiraBiome = audio.spiraAmbience;
  private eventBiome: SpiraBiome | null = null;
  private readonly smoothBars = new Float32Array(HALO_BAR_COUNT);
  private observer: MutationObserver | null = null;

  constructor(opts: SpiraMusicSphereOptions) {
    this.hostRoot = opts.hostRoot;
    this.isBlocked = opts.isBlocked ?? (() => false);
    this.reduceMotion = opts.reduceMotion ?? defaultReduceMotion;

    if (opts.triggerBtn) {
      this.triggerBtn = opts.triggerBtn;
      this.ownsTrigger = false;
    } else if (opts.triggerMount && typeof document !== 'undefined') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spira-ms-trigger${opts.floatingTrigger ? ' spira-ms-trigger--floating' : ''}`;
      btn.dataset['spiraMsTrigger'] = '1';
      btn.title = 'Open Spira Music Sphere (M)';
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML =
        `<span class="spira-ms-trigger__dot" aria-hidden="true"></span>` +
        `<span class="spira-ms-trigger__note" aria-hidden="true">♪</span>` +
        `<span>Music Sphere</span>` +
        `<span class="spira-ms-key">M</span>`;
      opts.triggerMount.appendChild(btn);
      this.triggerBtn = btn;
      this.ownsTrigger = true;
    } else {
      this.triggerBtn = null;
      this.ownsTrigger = false;
    }

    this.triggerBtn?.addEventListener('pointerdown', this.onStopPointer);
    this.triggerBtn?.addEventListener('click', this.onTriggerClick);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener(SPIRA_AMBIENCE_CHANGE_EVENT, this.onAmbienceChange);
    }
    if (typeof MutationObserver !== 'undefined') {
      this.observer = new MutationObserver(() => {
        if (!this.hostRoot.isConnected || (this.triggerBtn && !this.triggerBtn.isConnected)) {
          this.dispose();
        }
      });
      this.observer.observe(this.hostRoot, { childList: true });
    }
    this.syncTriggerState();
  }

  get isOpen(): boolean {
    return this.openState;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get currentTab(): MusicSphereTabId {
    return this.activeTab;
  }

  open(): void {
    if (this.disposed || this.openState) return;
    if (this.isBlocked()) return;
    this.openState = true;
    const playing = audio.getCurrentMusicCue();
    if (playing) {
      const ownerSection = MUSIC_SPHERE_SECTIONS.find((s) => s.tracks.some((t) => t.cueId === playing));
      if (ownerSection) this.activeTab = ownerSection.id;
    }
    this.mountDrawer();
    this.syncTriggerState();
    this.startLoop();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.stopLoop();
    this.unmountDrawer();
    this.syncTriggerState();
  }

  toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  selectTab(tabId: MusicSphereTabId): void {
    if (this.activeTab === tabId) return;
    this.activeTab = tabId;
    this.renderTrackSection();
  }

  playTrack(cueId: string): void {
    if (this.disposed) return;
    if (!hasTrack(cueId) || isRetiredMusic(cueId)) return;
    audio.unlock();
    void audio.playMusic(cueId, { fade: 0.85 }).catch(() => {
      /* audio unlocks on user gesture */
    });
    this.lastKnownCue = cueId;
    this.syncNowPlaying();
    this.syncTrackHighlight();
    this.syncTriggerState();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.openState = false;
    this.stopLoop();
    this.unmountDrawer();
    this.observer?.disconnect();
    this.observer = null;
    this.triggerBtn?.removeEventListener('pointerdown', this.onStopPointer);
    this.triggerBtn?.removeEventListener('click', this.onTriggerClick);
    if (this.ownsTrigger) {
      this.triggerBtn?.remove();
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener(SPIRA_AMBIENCE_CHANGE_EVENT, this.onAmbienceChange);
    }
  }

  // ------------------------------------------------------------------ DOM ---

  private mountDrawer(): void {
    if (typeof document === 'undefined' || this.drawer) return;
    const el = document.createElement('aside');
    el.className = 'spira-ms-drawer spira-ms-drawer--open';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Spira Music Sphere');
    el.dataset['spiraMsDrawer'] = '1';

    const tabButtons = MUSIC_SPHERE_SECTIONS.map(
      (s) =>
        `<button type="button" class="spira-ms-tab${s.id === this.activeTab ? ' spira-ms-tab--active' : ''}" data-ms-tab="${s.id}">${escapeHtml(s.tabLabel)}</button>`,
    ).join('');

    el.innerHTML = `
      <header class="spira-ms-head">
        <div>
          <div class="spira-ms-head__eyebrow">Spira Sphere Theater</div>
          <h2 class="spira-ms-head__title">Music Sphere</h2>
        </div>
        <button type="button" class="spira-ms-close" data-ms-act="close" title="Close Music Sphere (Esc)">Esc · Close</button>
      </header>
      <div class="spira-ms-stage">
        <div class="spira-ms-halo-wrap">
          <canvas class="spira-ms-canvas" width="296" height="296" aria-hidden="true"></canvas>
        </div>
        <div class="spira-ms-now">
          <div class="spira-ms-now__state" data-ms-role="state">♪ Now Playing</div>
          <div class="spira-ms-now__title" data-ms-role="title">Tide, Remembered</div>
          <div class="spira-ms-now__sub" data-ms-role="sub">Zanarkand Ruins · Campfire Vigil</div>
          <div class="spira-ms-now__biome" data-ms-role="biome">Ambience · Zanarkand Campfire</div>
        </div>
      </div>
      <div class="spira-ms-controls">
        <button type="button" class="spira-ms-toggle" data-ms-act="mute">
          <span>Audio</span>
          <span class="spira-ms-toggle__pill" data-ms-role="mute-pill">ON</span>
        </button>
        <button type="button" class="spira-ms-toggle" data-ms-act="ambience">
          <span>Ambience</span>
          <span class="spira-ms-toggle__pill" data-ms-role="ambience-pill">ON</span>
        </button>
      </div>
      <div class="spira-ms-tabs" role="tablist" aria-label="Soundtrack collections">${tabButtons}</div>
      <div class="spira-ms-section-label" data-ms-role="section-heading"></div>
      <div class="spira-ms-list" data-ms-role="list"></div>
      <footer class="spira-ms-foot">
        <span><b>M</b> Sphere · <b>Esc</b> Close</span>
        <span>${MUSIC_SPHERE_TRACKS.length} Curated Tracks</span>
      </footer>
    `;

    el.addEventListener('pointerdown', this.onStopPointer);
    el.addEventListener('click', this.onDrawerClick);
    this.hostRoot.appendChild(el);
    this.drawer = el;

    this.canvas = el.querySelector<HTMLCanvasElement>('.spira-ms-canvas');
    this.ctx2d = this.canvas ? this.safeGet2d(this.canvas) : null;
    this.sizeCanvas();
    this.renderTrackSection();
    this.syncNowPlaying();
    this.syncToggles();
    this.drawHalo(0);
  }

  private unmountDrawer(): void {
    if (!this.drawer) return;
    this.drawer.removeEventListener('pointerdown', this.onStopPointer);
    this.drawer.removeEventListener('click', this.onDrawerClick);
    this.drawer.remove();
    this.drawer = null;
    this.canvas = null;
    this.ctx2d = null;
  }

  private safeGet2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
      return null;
    }
    try {
      return canvas.getContext('2d');
    } catch {
      return null;
    }
  }

  private sizeCanvas(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const cssSize = canvas.clientWidth || 148;
    const px = Math.max(120, Math.round(cssSize * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
  }

  private renderTrackSection(): void {
    const drawer = this.drawer;
    if (!drawer) return;
    const section = MUSIC_SPHERE_SECTIONS.find((s) => s.id === this.activeTab) ?? MUSIC_SPHERE_SECTIONS[0]!;
    for (const tab of drawer.querySelectorAll<HTMLButtonElement>('[data-ms-tab]')) {
      const active = tab.dataset['msTab'] === section.id;
      tab.classList.toggle('spira-ms-tab--active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    const heading = drawer.querySelector<HTMLElement>('[data-ms-role="section-heading"]');
    if (heading) heading.textContent = section.heading;

    const list = drawer.querySelector<HTMLElement>('[data-ms-role="list"]');
    if (!list) return;
    const activeCue = audio.getCurrentMusicCue();
    list.innerHTML = section.tracks
      .map((track) => {
        const playing = track.cueId === activeCue;
        const gameCls = track.game === 'FFX-2' ? ' spira-ms-track__game--ffx2' : '';
        const eq = playing ? '<span class="spira-ms-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : '';
        return `<button type="button" class="spira-ms-track${playing ? ' spira-ms-track--playing' : ''}" data-ms-cue="${escapeHtml(track.cueId)}" aria-pressed="${playing ? 'true' : 'false'}">
          <span class="spira-ms-track__meta">
            <span class="spira-ms-track__title">${escapeHtml(track.title)}</span>
            <span class="spira-ms-track__sub">${escapeHtml(track.subtitle)}</span>
          </span>
          <span class="spira-ms-track__right">
            ${eq}
            <span class="spira-ms-track__game${gameCls}">${escapeHtml(track.game)}</span>
          </span>
        </button>`;
      })
      .join('');
  }

  private syncTrackHighlight(): void {
    const drawer = this.drawer;
    if (!drawer) return;
    const activeCue = audio.getCurrentMusicCue();
    for (const btn of drawer.querySelectorAll<HTMLButtonElement>('[data-ms-cue]')) {
      const playing = btn.dataset['msCue'] === activeCue;
      btn.classList.toggle('spira-ms-track--playing', playing);
      btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      const right = btn.querySelector<HTMLElement>('.spira-ms-track__right');
      const existingEq = btn.querySelector('.spira-ms-eq');
      if (playing && right && !existingEq) {
        const eq = document.createElement('span');
        eq.className = 'spira-ms-eq';
        eq.setAttribute('aria-hidden', 'true');
        eq.innerHTML = '<i></i><i></i><i></i>';
        right.prepend(eq);
      } else if (!playing && existingEq) {
        existingEq.remove();
      }
    }
  }

  private resolveLiveBiome(): SpiraBiome {
    const audioBiome = audio.spiraAmbience;
    if (audioBiome !== this.lastAudioBiome) {
      this.lastAudioBiome = audioBiome;
      this.eventBiome = null;
    }
    if (this.eventBiome !== null) return this.eventBiome;
    if (audioBiome !== 'silent') return audioBiome;
    return getCurrentBiome();
  }

  private syncNowPlaying(): void {
    const drawer = this.drawer;
    if (!drawer) return;
    const cueId = audio.getCurrentMusicCue();
    const muted = audio.isMuted;
    const ambOn = audio.isAmbienceEnabled;
    const biome = this.resolveLiveBiome();
    this.lastKnownCue = cueId;
    this.lastKnownMuted = muted;
    this.lastKnownAmbience = ambOn;
    this.lastKnownBiome = biome;

    const meta = cueId ? TRACK_BY_ID.get(cueId) : undefined;
    const stateEl = drawer.querySelector<HTMLElement>('[data-ms-role="state"]');
    const titleEl = drawer.querySelector<HTMLElement>('[data-ms-role="title"]');
    const subEl = drawer.querySelector<HTMLElement>('[data-ms-role="sub"]');
    const biomeEl = drawer.querySelector<HTMLElement>('[data-ms-role="biome"]');

    if (stateEl) {
      stateEl.classList.toggle('spira-ms-now__state--muted', muted || !cueId);
      stateEl.textContent = muted ? '♪ Audio Muted' : cueId ? '♪ Now Playing' : '♪ Sphere Ready';
    }
    if (titleEl) {
      titleEl.textContent = meta?.title ?? (cueId ? formatFallbackCueTitle(cueId) : 'Select a Sphere');
    }
    if (subEl) {
      subEl.textContent = meta?.subtitle ?? 'Spira Orchestral Collection';
    }
    if (biomeEl) {
      const label = BIOME_LABELS[biome] ?? 'Stillness';
      biomeEl.textContent = ambOn && !muted ? `Ambience · ${label}` : 'Ambience · Off';
    }
  }

  private syncToggles(): void {
    const drawer = this.drawer;
    if (!drawer) return;
    const muted = audio.isMuted;
    const ambOn = audio.isAmbienceEnabled;

    const muteBtn = drawer.querySelector<HTMLButtonElement>('[data-ms-act="mute"]');
    const mutePill = drawer.querySelector<HTMLElement>('[data-ms-role="mute-pill"]');
    if (muteBtn && mutePill) {
      muteBtn.classList.toggle('spira-ms-toggle--on', !muted);
      muteBtn.classList.toggle('spira-ms-toggle--off', muted);
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      mutePill.textContent = muted ? 'MUTED' : 'ON';
    }

    const ambBtn = drawer.querySelector<HTMLButtonElement>('[data-ms-act="ambience"]');
    const ambPill = drawer.querySelector<HTMLElement>('[data-ms-role="ambience-pill"]');
    if (ambBtn && ambPill) {
      ambBtn.classList.toggle('spira-ms-toggle--on', ambOn && !muted);
      ambBtn.classList.toggle('spira-ms-toggle--off', !ambOn || muted);
      ambBtn.setAttribute('aria-pressed', ambOn ? 'true' : 'false');
      ambPill.textContent = ambOn ? 'ON' : 'OFF';
    }
  }

  private syncTriggerState(): void {
    const btn = this.triggerBtn;
    if (!btn) return;
    btn.classList.toggle('spira-ms-trigger--open', this.openState);
    btn.classList.toggle('spira-ms-trigger--muted', audio.isMuted);
    btn.setAttribute('aria-expanded', this.openState ? 'true' : 'false');
  }

  // --------------------------------------------------------------- EVENTS ---

  private readonly onAmbienceChange = (e: Event): void => {
    if (this.disposed) return;
    const detail = (e as CustomEvent<{ biome?: unknown }>).detail;
    if (detail && isSpiraBiome(detail.biome)) {
      this.lastAudioBiome = audio.spiraAmbience;
      this.eventBiome = detail.biome;
    } else {
      this.lastAudioBiome = audio.spiraAmbience;
      this.eventBiome = null;
    }
    if (this.openState) {
      this.syncNowPlaying();
    }
  };

  private readonly onStopPointer = (e: Event): void => {
    e.stopPropagation();
  };

  private readonly onTriggerClick = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    audio.unlock();
    this.toggle();
  };

  private readonly onDrawerClick = (e: Event): void => {
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const closeOrAct = target.closest<HTMLElement>('[data-ms-act]');
    if (closeOrAct) {
      const act = closeOrAct.dataset['msAct'];
      if (act === 'close') {
        this.close();
      } else if (act === 'mute') {
        audio.unlock();
        audio.setMuted(!audio.isMuted);
        this.syncNowPlaying();
        this.syncToggles();
        this.syncTriggerState();
      } else if (act === 'ambience') {
        audio.unlock();
        audio.setAmbienceEnabled(!audio.isAmbienceEnabled);
        this.syncNowPlaying();
        this.syncToggles();
      }
      return;
    }

    const tabBtn = target.closest<HTMLElement>('[data-ms-tab]');
    if (tabBtn) {
      const tabId = tabBtn.dataset['msTab'] as MusicSphereTabId | undefined;
      if (tabId) this.selectTab(tabId);
      return;
    }

    const cueBtn = target.closest<HTMLElement>('[data-ms-cue]');
    if (cueBtn) {
      const cueId = cueBtn.dataset['msCue'];
      if (cueId) this.playTrack(cueId);
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed) return;
    if (!this.hostRoot.isConnected || (this.triggerBtn && !this.triggerBtn.isConnected)) {
      this.dispose();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (isEditableTarget(e.target)) return;

    if (e.code === 'Escape' && this.openState) {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }

    if (e.code === 'KeyM') {
      if (this.isBlocked() && !this.openState) return;
      this.toggle();
    }
  };

  // ------------------------------------------------ SPECTRUM HALO RENDERER ---

  private startLoop(): void {
    if (this.rafId !== null || typeof requestAnimationFrame !== 'function') return;
    this.lastFrameMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = (nowMs: number): void => {
      if (this.disposed || !this.openState) {
        this.rafId = null;
        return;
      }
      if (!this.hostRoot.isConnected) {
        this.dispose();
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      // Sync live state if music/biome changed externally (e.g., vista switch)
      const cueNow = audio.getCurrentMusicCue();
      const mutedNow = audio.isMuted;
      const ambNow = audio.isAmbienceEnabled;
      const biomeNow = this.resolveLiveBiome();
      if (
        cueNow !== this.lastKnownCue ||
        mutedNow !== this.lastKnownMuted ||
        ambNow !== this.lastKnownAmbience ||
        biomeNow !== this.lastKnownBiome
      ) {
        this.syncNowPlaying();
        this.syncTrackHighlight();
        this.syncToggles();
        this.syncTriggerState();
      }

      this.drawHalo(this.reduceMotion() ? 0 : dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private drawHalo(dt: number): void {
    const ctx = this.ctx2d;
    const canvas = this.canvas;
    if (!ctx || !canvas) return;

    this.haloClock += dt;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const unit = Math.min(w, h) * 0.5;

    ctx.clearRect(0, 0, w, h);

    const energy = audio.getFrequencyEnergy();
    const hasLiveAudio = !audio.isMuted && energy.peak >= 0.012;
    const t = this.haloClock;

    const breathe = 0.5 + 0.5 * Math.sin(t * 1.45);
    const bassPulse = hasLiveAudio ? energy.bass : 0.14 + breathe * 0.14;
    const midPulse = hasLiveAudio ? energy.mid : 0.12 + 0.08 * Math.sin(t * 2.1 + 1.2);
    const peakPulse = hasLiveAudio ? energy.peak : 0.18 + breathe * 0.12;

    // 1. Ambient obsidian-cyan-gold radial aura
    const auraRadius = unit * (0.86 + bassPulse * 0.12);
    const aura = ctx.createRadialGradient(cx, cy, unit * 0.16, cx, cy, auraRadius);
    aura.addColorStop(0, `rgba(126, 232, 255, ${(0.28 + bassPulse * 0.24).toFixed(3)})`);
    aura.addColorStop(0.55, `rgba(240, 201, 108, ${(0.11 + midPulse * 0.14).toFixed(3)})`);
    aura.addColorStop(1, 'rgba(6, 16, 36, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    // 2. Outer Spiran compass ring & 4 golden cardinal diamonds
    const outerR = unit * 0.90;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.12);
    ctx.strokeStyle = `rgba(240, 201, 108, ${(0.24 + peakPulse * 0.22).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, unit * 0.012);
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.stroke();

    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const dx = Math.cos(ang) * outerR;
      const dy = Math.sin(ang) * outerR;
      const sz = unit * 0.042;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(ang + Math.PI / 4);
      ctx.fillStyle = k % 2 === 0 ? '#f6d57e' : '#9ef0ff';
      ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
      ctx.restore();
    }
    ctx.restore();

    // 3. 48 Radial Fayth Harmonic Spectrum Bars
    const innerR = unit * 0.48;
    const maxBarLen = unit * 0.36;
    const binLen = Math.max(1, energy.bins.length);
    const barWidth = Math.max(1.8, (Math.PI * 2 * innerR) / (HALO_BAR_COUNT * 1.9));
    const lerpK = dt > 0 ? 1 - Math.exp(-dt * 14) : 1;

    ctx.lineCap = 'round';
    for (let i = 0; i < HALO_BAR_COUNT; i++) {
      // Mirror symmetric spectrum around vertical axis for a refined Spiran halo
      const symIdx = i < HALO_BAR_COUNT / 2 ? i : HALO_BAR_COUNT - 1 - i;
      const norm = symIdx / (HALO_BAR_COUNT / 2);
      const target = hasLiveAudio
        ? (() => {
            const binIdx = Math.min(binLen - 1, Math.floor(Math.pow(norm, 1.35) * (binLen * 0.72)));
            const sample = energy.bins[binIdx] ?? 0;
            return Math.min(1, sample * 1.18 + energy.bass * 0.12 * (1 - norm));
          })()
        : 0.14 +
          0.11 * Math.sin(t * 1.9 + symIdx * 0.42) +
          0.07 * Math.cos(t * 1.15 - symIdx * 0.25);

      const prev = this.smoothBars[i] ?? 0;
      const level = prev + (Math.max(0.05, target) - prev) * lerpK;
      this.smoothBars[i] = level;

      const angle = (i / HALO_BAR_COUNT) * Math.PI * 2 - Math.PI * 0.5;
      const len = Math.max(unit * 0.04, level * maxBarLen);
      const x0 = cx + Math.cos(angle) * innerR;
      const y0 = cy + Math.sin(angle) * innerR;
      const x1 = cx + Math.cos(angle) * (innerR + len);
      const y1 = cy + Math.sin(angle) * (innerR + len);

      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, 'rgba(126, 232, 255, 0.72)');
      grad.addColorStop(0.58, 'rgba(246, 213, 126, 0.90)');
      grad.addColorStop(1, level > 0.6 ? 'rgba(255, 252, 232, 0.98)' : 'rgba(182, 244, 255, 0.92)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = barWidth;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // 4. Inner Luminous Crystal Music Sphere Core
    const coreR = unit * (0.39 + bassPulse * 0.032);
    const orb = ctx.createRadialGradient(
      cx - coreR * 0.32,
      cy - coreR * 0.34,
      coreR * 0.08,
      cx,
      cy,
      coreR,
    );
    orb.addColorStop(0, '#eefcff');
    orb.addColorStop(0.28, '#7ce6ff');
    orb.addColorStop(0.66, '#1a5a96');
    orb.addColorStop(1, '#081834');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle golden equatorial ring inside the crystal sphere
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.34 + Math.sin(t * 0.7) * 0.08);
    ctx.strokeStyle = `rgba(246, 216, 134, ${(0.52 + midPulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, unit * 0.016);
    ctx.beginPath();
    ctx.ellipse(0, 0, coreR * 0.92, coreR * 0.30, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Crisp rim highlight & Fayth center note crest
    ctx.strokeStyle = 'rgba(220, 248, 255, 0.65)';
    ctx.lineWidth = Math.max(1, unit * 0.014);
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 250, 232, 0.92)';
    ctx.font = `600 ${Math.round(coreR * 0.78)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪', cx, cy + coreR * 0.04);
  }
}

function formatFallbackCueTitle(cueId: string): string {
  return cueId
    .split('-')
    .map((w) => (w === 'ffx' ? 'FFX' : w === 'ffx2' ? 'FFX-2' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
