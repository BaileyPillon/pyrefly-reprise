// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { audio, hasTrack, isRetiredMusic } from '../../../src/audio/index.ts';
import {
  MUSIC_SPHERE_SECTIONS,
  MUSIC_SPHERE_TRACKS,
  SpiraMusicSphere,
} from '../../../src/ui/spira/SpiraMusicSphere.ts';
import { atlasHeaderBarHtml, decorateFlagship3dTags } from '../../../src/app/screens/frontend/spiraAtlas3d.ts';

const REPO = join(__dirname, '..', '..', '..');
const MANIFEST = JSON.parse(readFileSync(join(REPO, 'public/audio/manifest.json'), 'utf8')) as {
  music: Record<string, unknown>;
};

const FORBIDDEN = /\b(pyrefly|pyreflies|leblanc|limit|ff7)\b/i;

afterEach(() => {
  document.body.innerHTML = '';
  audio.setMuted(false);
  audio.setAmbienceEnabled(true);
  vi.restoreAllMocks();
});

describe('SpiraMusicSphere curated soundtrack library & copy', () => {
  it('contains 4 sections whose tracks are 100% real, non-retired shipped cues in manifest.json', () => {
    expect(MUSIC_SPHERE_SECTIONS).toHaveLength(4);
    expect(MUSIC_SPHERE_TRACKS.length).toBeGreaterThanOrEqual(20);

    const seen = new Set<string>();
    for (const section of MUSIC_SPHERE_SECTIONS) {
      expect(section.tabLabel).not.toMatch(FORBIDDEN);
      expect(section.heading).not.toMatch(FORBIDDEN);
      expect(section.tracks.length).toBeGreaterThanOrEqual(4);

      for (const track of section.tracks) {
        expect(seen.has(track.cueId), `duplicate cue ${track.cueId}`).toBe(false);
        seen.add(track.cueId);

        expect(MANIFEST.music[track.cueId], `${track.cueId} missing from manifest.json`).toBeDefined();
        expect(hasTrack(track.cueId), `${track.cueId} missing from TRACKS`).toBe(true);
        expect(isRetiredMusic(track.cueId), `${track.cueId} is retired`).toBe(false);

        expect(track.title).not.toMatch(FORBIDDEN);
        expect(track.subtitle).not.toMatch(FORBIDDEN);
        expect(track.game).not.toMatch(FORBIDDEN);
      }
    }
  });

  it('opens via trigger click or M key, ignores M in inputs, switches tabs, toggles audio, and cleans up on dispose', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const bar = host.appendChild(document.createElement('div'));
    const sphere = new SpiraMusicSphere({ hostRoot: host, triggerMount: bar });

    const trigger = bar.querySelector<HTMLButtonElement>('[data-spira-ms-trigger]');
    expect(trigger).not.toBeNull();
    expect(sphere.isOpen).toBe(false);

    // M key opens the drawer cleanly
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true, cancelable: true }));
    expect(sphere.isOpen).toBe(true);
    const drawer = host.querySelector<HTMLElement>('[data-spira-ms-drawer]');
    expect(drawer).not.toBeNull();
    expect(drawer!.textContent).not.toMatch(FORBIDDEN);

    // Tab switching renders each section
    const bossTab = drawer!.querySelector<HTMLButtonElement>('[data-ms-tab="bosses"]')!;
    bossTab.click();
    expect(sphere.currentTab).toBe('bosses');
    expect(drawer!.querySelector('[data-ms-cue="boss-seymour"]')).not.toBeNull();

    // Clicking a track invokes audio.playMusic
    const playSpy = vi.spyOn(audio, 'playMusic').mockResolvedValue();
    drawer!.querySelector<HTMLButtonElement>('[data-ms-cue="boss-seymour"]')!.click();
    expect(playSpy).toHaveBeenCalledWith('boss-seymour', expect.objectContaining({ fade: expect.any(Number) }));

    // Mute and Ambience toggles work cleanly
    drawer!.querySelector<HTMLButtonElement>('[data-ms-act="mute"]')!.click();
    expect(audio.isMuted).toBe(true);
    drawer!.querySelector<HTMLButtonElement>('[data-ms-act="mute"]')!.click();
    expect(audio.isMuted).toBe(false);

    drawer!.querySelector<HTMLButtonElement>('[data-ms-act="ambience"]')!.click();
    expect(audio.isAmbienceEnabled).toBe(false);
    drawer!.querySelector<HTMLButtonElement>('[data-ms-act="ambience"]')!.click();
    expect(audio.isAmbienceEnabled).toBe(true);

    // Escape closes the drawer
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }));
    expect(sphere.isOpen).toBe(false);
    expect(host.querySelector('[data-spira-ms-drawer]')).toBeNull();

    // Typing M inside an input does NOT open the Music Sphere
    const input = document.body.appendChild(document.createElement('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true, cancelable: true }));
    expect(sphere.isOpen).toBe(false);

    // Dispose cleans up trigger and listeners
    sphere.dispose();
    expect(bar.querySelector('[data-spira-ms-trigger]')).toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true, cancelable: true }));
    expect(sphere.isOpen).toBe(false);
  });

  it('mounts Music Sphere button cleanly in the Spira 3D Atlas header bar via spiraAtlas3d helpers', () => {
    const screenRoot = document.body.appendChild(document.createElement('div'));
    screenRoot.className = 'fe-cselect';
    screenRoot.innerHTML = `${atlasHeaderBarHtml('flagship', false, '')}<div class="fe-rail"></div>`;
    const rail = screenRoot.querySelector<HTMLElement>('.fe-rail')!;

    decorateFlagship3dTags(rail);
    const trigger = screenRoot.querySelector<HTMLButtonElement>('[data-spira-ms-trigger]');
    expect(trigger).not.toBeNull();

    trigger!.click();
    expect(screenRoot.querySelector('[data-spira-ms-drawer]')).not.toBeNull();

    // Clearing screen root (as ChapterSelectScreen.exit does) cleans up cleanly
    screenRoot.innerHTML = '';
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true, cancelable: true }));
    expect(screenRoot.querySelector('[data-spira-ms-drawer]')).toBeNull();
  });

  it('keeps the ambience pill synced live on open and on spira:ambience-change across all title vistas', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const bar = host.appendChild(document.createElement('div'));

    audio.setSpiraAmbience('kilika');
    const sphere = new SpiraMusicSphere({ hostRoot: host, triggerMount: bar });
    sphere.open();

    const drawer = host.querySelector<HTMLElement>('[data-spira-ms-drawer]')!;
    expect(drawer.classList.contains('spira-ms-drawer--open')).toBe(true);
    const biomeEl = drawer.querySelector<HTMLElement>('[data-ms-role="biome"]')!;
    expect(biomeEl.textContent).toBe('Ambience · Kilika Bay Tide');

    audio.setSpiraAmbience('macalania');
    expect(biomeEl.textContent).toBe('Ambience · Macalania Aurora');

    audio.setSpiraAmbience('fahrenheit');
    expect(biomeEl.textContent).toBe('Ambience · Fahrenheit Sky');

    audio.setSpiraAmbience('campfire');
    expect(biomeEl.textContent).toBe('Ambience · Zanarkand Campfire');

    // Synthetic spira:ambience-change event updates live immediately
    window.dispatchEvent(new CustomEvent('spira:ambience-change', { detail: { biome: 'kilika' } }));
    expect(biomeEl.textContent).toBe('Ambience · Kilika Bay Tide');

    sphere.dispose();
    audio.setSpiraAmbience('silent');
  });
});
