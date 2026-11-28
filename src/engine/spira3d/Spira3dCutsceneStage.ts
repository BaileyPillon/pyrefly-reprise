/**
 * Live 3D In-Engine Cutscene Stage (`src/engine/spira3d/Spira3dCutsceneStage.ts`).
 *
 * Replaces static 2D backdrop PNGs + 2D Animagine sprite cutouts on all 6 Flagship 3D
 * chapters with the chapter's REAL Bespoke Modular 3D Arena + live 3D party heroes and
 * boss models, driven by smooth speaker-focused 3D camera cuts, ambient Spira Pyreflies,
 * and Spiran Fayth glyph pulses — handing off via FFX's glass-shatter straight into battle!
 */

import {
  AnimationMixer,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
} from 'three';
import { LAKE_NATIVE_HEIGHT, type LakeId } from '../../data/ffx/lake-models.ts';
import { WENDIGO_CHAPTER_ID } from '../../data/ffx/wendigo-ids.ts';
import { fetchGlb, loadLakeModels, type LakeModels } from '../lake3d/load.ts';
import { buildLakeStage, type LakeStage } from '../lake3d/stage.ts';
import { loadProps, type Props } from '../lake3d/props.ts';
import { patchRim } from '../yrp3d/rim.ts';
import { buildModularSpiraArena, type ModularArenaBuild, type ModularArenaId } from './arenas/index.ts';
import { SpiraFaythGlyphs } from './SpiraFaythGlyphs.ts';
import { candidateAssetPaths } from './SpiraPbrManifest.ts';
import { SpiraPyreflies, type PyreflyTheme } from './SpiraPyreflies.ts';
import { SpiraReflectiveFloor } from './SpiraReflectiveFloor.ts';
import { createSpiraSkyDome, createVolumetricShafts, type SpiraSkyDomeHandle, type SpiraSkyPreset, type VolumetricShaftsHandle } from './SpiraSkyDomes.ts';
import { computePosedBox } from './Spira3dStage.ts';

interface CutsceneChapterConfig {
  readonly arena: ModularArenaId | 'lake-macalania' | 'bevelle-3d';
  readonly sky: SpiraSkyPreset;
  readonly theme: PyreflyTheme;
  readonly fogColor: number;
  readonly party: readonly LakeId[];
  readonly bossId: string;
  readonly bossHeight: number;
  readonly bossLiftY?: number;
  readonly keyColor: number;
  readonly rimColor: number;
}

const LAKE_CUTSCENE_CONFIG: CutsceneChapterConfig = {
  arena: 'lake-macalania',
  sky: 'macalania-aurora',
  theme: 'macalania',
  fogColor: 0x10283d,
  party: ['tidus', 'yuna', 'auron'],
  bossId: 'wendigo',
  bossHeight: 2.75,
  keyColor: 0xd4ecff,
  rimColor: 0x8ef2de,
};

const CUTSCENE_CONFIGS: Readonly<Record<string, CutsceneChapterConfig>> = {
  [WENDIGO_CHAPTER_ID]: LAKE_CUTSCENE_CONFIG,
  'wendigo-lake': LAKE_CUTSCENE_CONFIG,
  'seymour-flux': {
    arena: 'gagazet',
    sky: 'gagazet-squall',
    theme: 'gagazet',
    fogColor: 0x18314f,
    party: ['tidus', 'yuna', 'kimahri'],
    bossId: 'seymour-flux',
    bossHeight: 4.1,
    keyColor: 0xd8ecff,
    rimColor: 0xffd089,
  },
  'evrae-airship': {
    arena: 'fahrenheit',
    sky: 'fahrenheit-daylight',
    theme: 'fahrenheit',
    fogColor: 0x5c96cc,
    party: ['tidus', 'wakka', 'rikku'],
    bossId: 'evrae',
    bossHeight: 4.5,
    bossLiftY: 0.55,
    keyColor: 0xfff3d8,
    rimColor: 0x8be2ff,
  },
  yunalesca: {
    arena: 'zanarkand-dome',
    sky: 'zanarkand-twilight',
    theme: 'zanarkand',
    fogColor: 0x211838,
    party: ['tidus', 'yuna', 'auron'],
    bossId: 'yunalesca',
    bossHeight: 4.5,
    bossLiftY: 0.15,
    keyColor: 0xffe6c2,
    rimColor: 0xd0a2ff,
  },
  'braskas-final-aeon': {
    arena: 'dreams-end',
    sky: 'dreams-end-sin',
    theme: 'dreams-end',
    fogColor: 0x3b1312,
    party: ['tidus', 'yuna', 'auron'],
    bossId: 'braskas-final-aeon',
    bossHeight: 4.5,
    keyColor: 0xffd2a1,
    rimColor: 0x7bdfff,
  },
  'ffx2-bahamut': {
    arena: 'bevelle-3d',
    sky: 'bevelle-vault',
    theme: 'bevelle',
    fogColor: 0x181336,
    party: ['yuna', 'rikku'],
    bossId: 'bahamut',
    bossHeight: 4.2,
    keyColor: 0xf4e4ff,
    rimColor: 0x8be8ff,
  },
};

export function has3dCutsceneStage(chapterId: string | undefined): boolean {
  return chapterId !== undefined && chapterId in CUTSCENE_CONFIGS;
}

const PARTY_SPOTS: readonly [number, number, number][] = [
  [-2.35, 0, 1.35],
  [-1.35, 0, 0.25],
  [-3.05, 0, -0.55],
];
const BOSS_SPOT: readonly [number, number, number] = [2.45, 0, -2.25];

interface ActorFocus {
  readonly pos: Vector3;
  readonly height: number;
  readonly side: 'party' | 'boss';
}

export class Spira3dCutsceneStage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(35, 16 / 9, 0.2, 420);

  private readonly cfg: CutsceneChapterConfig;
  private readonly sky: SpiraSkyDomeHandle | null = null;
  private readonly modular: ModularArenaBuild | null = null;
  private readonly lakeStage: LakeStage | null = null;
  private readonly bevelleFloor: SpiraReflectiveFloor | null = null;
  private readonly bevelleShafts: VolumetricShaftsHandle | null = null;
  private readonly pyreflies: SpiraPyreflies;
  private readonly glyphs: SpiraFaythGlyphs;
  private readonly lights: Array<{ dispose(): void }> = [];
  private readonly mixers: AnimationMixer[] = [];
  private readonly focusMap = new Map<string, ActorFocus>();
  private lakeProps: Props | null = null;
  private partyModels: LakeModels | null = null;
  private bossRoot: Object3D | null = null;

  private readonly camPos = new Vector3(-3.8, 2.55, 8.8);
  private readonly camLook = new Vector3(0.3, 1.65, -1.0);
  private readonly targetPos = new Vector3(-3.8, 2.55, 8.8);
  private readonly targetLook = new Vector3(0.3, 1.65, -1.0);
  private clock = 0;
  private disposed = false;

  constructor(chapterId: string, lowEffects = false) {
    this.cfg = CUTSCENE_CONFIGS[chapterId] ?? CUTSCENE_CONFIGS['seymour-flux']!;
    this.scene.background = new Color(this.cfg.fogColor);
    this.scene.fog = new Fog(this.cfg.fogColor, 26, 125);

    const quality = lowEffects ? 'low' : 'high';
    if (this.cfg.arena === 'lake-macalania') {
      this.lakeStage = buildLakeStage({ quality });
      this.lakeStage.crystals.mesh.visible = false;
      this.scene.add(this.lakeStage.group);
    } else if (this.cfg.arena === 'bevelle-3d') {
      this.sky = createSpiraSkyDome('bevelle-vault', 220);
      this.bevelleFloor = new SpiraReflectiveFloor({ preset: 'bevelle-tile', radius: 18, quality });
      this.bevelleShafts = createVolumetricShafts(0xd8a8ff, [
        { pos: [2.4, 0, -3.5], radius: 3.6, height: 18, tiltZ: -0.2, opacity: 0.14 },
        { pos: [-2.8, 0, -4.5], radius: 3.2, height: 17, tiltZ: 0.18, opacity: 0.11 },
      ]);
      this.scene.add(this.sky.mesh, this.bevelleFloor.mesh, this.bevelleShafts.group);
    } else {
      this.sky = createSpiraSkyDome(this.cfg.sky, 220);
      this.modular = buildModularSpiraArena(this.cfg.arena, { quality });
      this.scene.add(this.sky.mesh, this.modular.group);
    }

    // Calibrated 3-point hero cutscene lighting
    const key = new DirectionalLight(this.cfg.keyColor, 2.85);
    key.position.set(-10, 18, 14);
    const rim = new DirectionalLight(this.cfg.rimColor, 2.2);
    rim.position.set(14, 12, -14);
    const fill = new DirectionalLight(0xb6dcff, 1.45);
    fill.position.set(4, 8, 14);
    const hemi = new HemisphereLight(this.cfg.keyColor, 0x262a42, 1.25);
    this.scene.add(key, rim, fill, hemi);
    this.lights.push(key, rim, fill, hemi);

    this.pyreflies = new SpiraPyreflies({
      theme: this.cfg.theme,
      count: lowEffects ? 85 : 190,
      radius: 16,
      height: 10,
      center: [0, 0, -2],
    });
    this.glyphs = new SpiraFaythGlyphs();
    this.scene.add(this.pyreflies.points, this.glyphs.group);

    // Pre-register actor spatial anchors so speaker cuts work immediately even while GLBs stream in
    this.cfg.party.forEach((id, i) => {
      const sp = PARTY_SPOTS[i] ?? PARTY_SPOTS[0]!;
      this.focusMap.set(id, { pos: new Vector3(...sp), height: 1.72, side: 'party' });
    });
    this.focusMap.set(this.cfg.bossId, { pos: new Vector3(...BOSS_SPOT), height: this.cfg.bossHeight, side: 'boss' });
    // Common dialogue aliases (e.g. 'seymour' -> 'seymour-flux', 'jecht' -> 'braskas-final-aeon')
    if (this.cfg.bossId === 'seymour-flux') this.focusMap.set('seymour', this.focusMap.get('seymour-flux')!);
    if (this.cfg.bossId === 'braskas-final-aeon') this.focusMap.set('jecht', this.focusMap.get('braskas-final-aeon')!);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    void this.loadCast();
  }

  private async loadCast(): Promise<void> {
    const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    const loadParty = loadLakeModels({
      base,
      heights: LAKE_NATIVE_HEIGHT,
      eager: this.cfg.party,
      skip: ['valefor', 'ifrit', 'ixion', 'shiva', 'wendigo', 'lake-guardian-a', 'lake-guardian-b'],
      warn: () => {},
    });

    if (this.cfg.arena === 'lake-macalania') {
      void loadProps({ base }).then((p) => {
        if (this.disposed) return p.dispose();
        this.lakeProps = p;
        this.scene.add(p.group);
      });
    }

    const party = await loadParty;
    if (this.disposed) {
      party.dispose();
      return;
    }
    this.partyModels = party;
    this.cfg.party.forEach((id, i) => {
      const m = party.models.get(id);
      const sp = PARTY_SPOTS[i] ?? PARTY_SPOTS[0]!;
      if (!m) return;
      m.setYaw(Math.PI / 2 - 0.52);
      m.fitTo(LAKE_NATIVE_HEIGHT[id]);
      m.root.position.set(sp[0], sp[1], sp[2]);
      this.scene.add(m.root);
    });

    // Load boss via SpiraPbrManifest (or Wendigo from lake/ for Lake Macalania)
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    const candidates =
      this.cfg.bossId === 'wendigo'
        ? [{ relPath: 'models-exp/lake/wendigo.glb', emissiveLift: 0.08 }]
        : this.cfg.bossId === 'bahamut'
          ? [
              { relPath: 'models-exp/spira-pbr/bahamut.glb', emissiveLift: 0.06 },
              { relPath: 'models-exp/yrp/bahamut-ai-rigged.glb', emissiveLift: 0.08 },
              { relPath: 'models-exp/spira/bahamut-ffx.glb', emissiveLift: 0.24 },
            ]
          : candidateAssetPaths(this.cfg.bossId);

    for (const c of candidates) {
      const bytes = await fetchGlb(`${base}${c.relPath}`);
      if (!bytes || this.disposed) continue;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (this.disposed) return;
        const root = gltf.scene;
        root.traverse((o) => {
          const mesh = o as Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              if (std.map && c.emissiveLift > 0.1) {
                std.emissive.setRGB(c.emissiveLift, c.emissiveLift, c.emissiveLift);
                std.emissiveMap = std.map;
                std.emissiveIntensity = 1.0;
              }
              patchRim(std);
            }
          }
        });

        let mixer: AnimationMixer | null = null;
        if (gltf.animations.length > 0) {
          mixer = new AnimationMixer(root);
          const idleClip = gltf.animations.find((a) => a.name.toLowerCase().includes('idle')) ?? gltf.animations[0]!;
          mixer.clipAction(idleClip).play();
          mixer.update(0.08);
          this.mixers.push(mixer);
        }

        const box = computePosedBox(root);
        const fit = new Group();
        if (!box.isEmpty()) {
          const size = box.getSize(new Vector3());
          const center = box.getCenter(new Vector3());
          const span = Math.max(size.y, size.x * 0.45, size.z * 0.45, 0.1);
          const scale = this.cfg.bossHeight / span;
          root.position.set(-center.x, -box.min.y, -center.z);
          fit.scale.setScalar(scale);
        }
        fit.add(root);
        fit.position.set(BOSS_SPOT[0], BOSS_SPOT[1] + (this.cfg.bossLiftY ?? 0), BOSS_SPOT[2]);
        fit.rotation.y = -Math.PI / 2 + 0.3;
        this.bossRoot = fit;
        this.scene.add(fit);
        break;
      } catch {
        // Try next candidate cleanly
      }
    }
  }

  /** Smoothly frame the active speaking character in cinematic 3/4 view (or wide establishing shot for narration). */
  focusSpeaker(who: string): void {
    const clean = who.replace(/-x2$/, '').replace(/-(macalania|omnis|natus)$/, '');
    const f = this.focusMap.get(clean) ?? this.focusMap.get(who);
    if (!f) {
      // Wide dramatic two-shot across the 3D confrontation
      this.targetPos.set(-3.4, 2.65, 9.2);
      this.targetLook.set(0.35, 1.75, -1.2);
      return;
    }

    if (f.side === 'party') {
      // Intimate 3/4 hero close-medium framing looking past them toward the arena
      this.targetPos.set(f.pos.x + 1.85, f.pos.y + 1.48, f.pos.z + 3.25);
      this.targetLook.set(f.pos.x - 0.15, f.pos.y + 1.28, f.pos.z);
    } else {
      // Imposing low-angle 3/4 boss framing emphasizing monumental scale
      const lookY = f.pos.y + Math.min(2.6, f.height * 0.56);
      this.targetPos.set(f.pos.x - 3.65, f.pos.y + 1.85, f.pos.z + 5.65);
      this.targetLook.set(f.pos.x, lookY, f.pos.z);
    }
  }

  /** Handle DSL `camera(rig)` cues with matching 3D cinematography presets. */
  focusCameraCue(cueName: string): void {
    const low = cueName.toLowerCase();
    if (low.includes('boss') || low.includes('enemy') || low.includes('seymour') || low.includes('yunalesca') || low.includes('evrae') || low.includes('bahamut')) {
      this.focusSpeaker(this.cfg.bossId);
    } else if (low.includes('party') || low.includes('tidus') || low.includes('yuna')) {
      this.focusSpeaker(this.cfg.party[0] ?? 'tidus');
    } else if (low.includes('low')) {
      this.targetPos.set(-1.6, 1.45, 7.6);
      this.targetLook.set(0.75, 2.05, -1.6);
    } else {
      this.targetPos.set(-3.6, 2.7, 9.4);
      this.targetLook.set(0.3, 1.75, -1.2);
    }
  }

  /** Trigger a subtle in-world 3D glyph pulse on cutscene `fx()` steps. */
  triggerFx(key: string, at?: string): void {
    const f = (at ? this.focusMap.get(at) : undefined) ?? this.focusMap.get(this.cfg.bossId);
    if (!f) return;
    const p: readonly [number, number, number] = [f.pos.x, f.pos.y, f.pos.z];
    if (key.includes('summon') || key.includes('pillar') || key.includes('send')) {
      this.glyphs.spawnSummonPillar(p, 1.2);
    } else {
      this.glyphs.spawnCastGlyph(p, f.side === 'boss' ? 'dark' : 'white', 1.15, 1.15);
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.clock += step;

    this.sky?.update(this.clock);
    this.modular?.update(this.clock, step);
    this.lakeStage?.update(this.clock);
    this.bevelleFloor?.update(this.clock);
    this.bevelleShafts?.update(this.clock);
    this.pyreflies.update(this.clock);
    this.glyphs.update(step);

    if (this.partyModels) {
      for (const id of this.cfg.party) {
        this.partyModels.models.get(id)?.update(step, reducedMotion);
      }
    }
    if (!reducedMotion) {
      for (const m of this.mixers) m.update(step);
    }

    const blend = reducedMotion ? 1 : 1 - Math.exp(-step * 3.6);
    this.camPos.lerp(this.targetPos, blend);
    this.camLook.lerp(this.targetLook, blend);

    const driftX = reducedMotion ? 0 : Math.sin(this.clock * 0.42) * 0.12;
    const driftY = reducedMotion ? 0 : Math.cos(this.clock * 0.34) * 0.05;
    this.camera.position.set(this.camPos.x + driftX, this.camPos.y + driftY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const m of this.mixers) m.stopAllAction();
    this.mixers.length = 0;
    this.bossRoot?.removeFromParent();
    this.bossRoot = null;
    this.partyModels?.dispose();
    this.partyModels = null;
    this.lakeProps?.dispose();
    this.lakeProps = null;
    this.modular?.dispose();
    this.lakeStage?.dispose();
    this.bevelleFloor?.dispose();
    this.bevelleShafts?.dispose();
    this.sky?.dispose();
    this.pyreflies.dispose();
    this.glyphs.dispose();
    for (const l of this.lights) l.dispose();
    this.lights.length = 0;
    this.scene.clear();
  }
}
