/**
 * Live 3D Atmospheric Preview Backdrop for the Spira Crystal Atlas (`ChapterSelectScreen`).
 *
 * Smoothly crossfades sky dome shader uniforms, horizon mist, and floating pyreflies
 * in real time at 60 fps whenever the player hovers or selects any of the 6 Flagship 3D
 * encounters (Macalania Aurora -> Fahrenheit Sunlit Gold -> Gagazet Alpine Snow ->
 * Zanarkand Twilight -> Dream's End Burning Sin -> Bevelle Gullwings Violet).
 */

import { Color, Fog, PerspectiveCamera, Scene } from 'three';
import { WENDIGO_CHAPTER_ID } from '../../data/ffx/wendigo-ids.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, SPIRA_SKY_THEMES, type SpiraSkyDomeHandle, type SpiraSkyPreset } from './SpiraSkyDomes.ts';

const CHAPTER_SKY_PRESET: Readonly<Record<string, SpiraSkyPreset>> = {
  [WENDIGO_CHAPTER_ID]: 'macalania-aurora',
  'wendigo-lake': 'macalania-aurora',
  'evrae-airship': 'fahrenheit-daylight',
  'seymour-flux': 'gagazet-squall',
  yunalesca: 'zanarkand-twilight',
  'braskas-final-aeon': 'dreams-end-sin',
  'ffx2-bahamut': 'bevelle-vault',
};

export function skyPresetForChapter(chapterId: string): SpiraSkyPreset {
  return CHAPTER_SKY_PRESET[chapterId] ?? 'zanarkand-twilight';
}

export class Atlas3dBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 16 / 9, 0.2, 420);
  private readonly sky: SpiraSkyDomeHandle;
  private readonly pyreflies: SpiraPyreflies;
  private readonly bgColor = new Color(0x09162d);
  private readonly targetBg = new Color(0x09162d);
  private targetPreset: SpiraSkyPreset = 'macalania-aurora';
  private clock = 0;
  private disposed = false;

  constructor(initialChapterId = 'wendigo-lake', lowEffects = false) {
    this.targetPreset = skyPresetForChapter(initialChapterId);
    const theme = SPIRA_SKY_THEMES[this.targetPreset];
    this.bgColor.setHex(theme.mid);
    this.targetBg.setHex(theme.mid);
    this.scene.background = this.bgColor;
    this.scene.fog = new Fog(this.bgColor, 18, 120);

    this.sky = createSpiraSkyDome(this.targetPreset, 180);
    this.scene.add(this.sky.mesh);

    this.pyreflies = new SpiraPyreflies({
      theme: 'title',
      count: lowEffects ? 70 : 170,
      radius: 18,
      height: 11,
      minY: -3.5,
      center: [0, 0, -14],
      sizeScale: 1.15,
    });
    this.scene.add(this.pyreflies.points);

    this.camera.position.set(0, 1.4, 8.5);
    this.camera.lookAt(0, 1.8, -32);
  }

  setThemeForChapter(chapterId: string): void {
    this.targetPreset = skyPresetForChapter(chapterId);
    this.targetBg.setHex(SPIRA_SKY_THEMES[this.targetPreset].mid);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (!reducedMotion) this.clock += step;

    const blend = reducedMotion ? 1 : 1 - Math.exp(-step * 4.5);
    this.sky.lerpToward(this.targetPreset, blend);
    this.sky.update(this.clock);
    this.bgColor.lerp(this.targetBg, blend);
    if (this.scene.fog instanceof Fog) this.scene.fog.color.copy(this.bgColor);
    this.pyreflies.update(this.clock);

    if (!reducedMotion) {
      this.camera.position.x = Math.sin(this.clock * 0.16) * 0.7;
      this.camera.position.y = 1.4 + Math.cos(this.clock * 0.12) * 0.25;
      this.camera.lookAt(0, 1.8, -32);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pyreflies.dispose();
    this.sky.dispose();
    this.scene.clear();
  }
}
