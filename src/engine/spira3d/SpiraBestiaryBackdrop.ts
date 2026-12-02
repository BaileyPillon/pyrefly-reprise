/**
 * Interactive 3D Spira Bestiary & Guardian Model Studio Turntable
 * (`src/engine/spira3d/SpiraBestiaryBackdrop.ts`).
 *
 * Real-time WebGL2 3D model showcase powered by:
 *  - Biome-matched HDR Studio PMREM IBL (`SpiraStudioEnv`) + dramatic 3-point key/rim/fill lighting
 *    with crisp PCFShadowMap directional shadows & soft foot contact grounding
 *  - Stepped obsidian-and-gold Fayth Astrolabe turntable pedestal with counter-rotating GLSL runic
 *    circles, orbiting holographic rings, Fayth magic cast flares, and rising Farplane spirit motes
 *  - Complete 16-specimen verified production GLB catalog (6 Flagship 3D Bosses + 7 Guardians of
 *    Spira with hand-attached FFX HD weapons + 3 FFX-2 Gullwings with armed Dressphere weapons)
 *  - Smooth damped 360° click-drag orbit + scroll-wheel zoom + live animation clip cycling
 *    (`idle`, `attack`, `cast`, `victory`) + cancellation-safe async streaming & full GPU disposal.
 */

import {
  AdditiveBlending,
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Scene,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { audio } from '../../audio/index.ts';
import { YRP_SHIPPED_DRESS_FOLDERS } from '../../data/yrp-ids.ts';
import { fetchGlb } from '../lake3d/load.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { computePosedBox } from './Spira3dStage.ts';
import {
  patchBrotherhoodWater,
  patchSpiraPbr,
  SpiraStudioEnv,
  updateBrotherhoodWater,
  type SpiraLookBiome,
  type SpiraMaterialSurface,
} from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import { SpiraFaythGlyphs, type FaythGlyphSchool } from './SpiraFaythGlyphs.ts';
import { SPIRA_HD_WEAPONS, type SpiraHdHeroId } from './SpiraHdPartySkin.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, SPIRA_SKY_THEMES, type SpiraSkyDomeHandle, type SpiraSkyPreset } from './SpiraSkyDomes.ts';

export type BestiaryCategory = 'boss' | 'guardian' | 'gullwing';
export type BestiaryAnimKind = 'idle' | 'attack' | 'cast' | 'victory';
export type BestiaryBadgeTone = 'weak' | 'resist' | 'immune' | 'status' | 'role';
export type BestiaryLightingMood = 'studio' | 'zanarkand' | 'macalania' | 'kilika';
export type ShippedYrpDressFolder = (typeof YRP_SHIPPED_DRESS_FOLDERS)[number];

const SHIPPED_DRESS_FOLDER_SET = new Set<string>(YRP_SHIPPED_DRESS_FOLDERS);

export function isShippedYrpDressFolder(folder: string): folder is ShippedYrpDressFolder {
  return SHIPPED_DRESS_FOLDER_SET.has(folder);
}

export interface BestiaryLightingMoodOption {
  readonly id: BestiaryLightingMood;
  readonly label: string;
  readonly title: string;
}

export const BESTIARY_LIGHTING_MOODS: readonly BestiaryLightingMoodOption[] = [
  { id: 'studio', label: 'Studio', title: 'Crisp Spira Crystal Studio' },
  { id: 'zanarkand', label: 'Zanarkand', title: 'Warm Zanarkand Sunset & Campfire' },
  { id: 'macalania', label: 'Macalania', title: 'Moonlit Lake Macalania Aurora' },
  { id: 'kilika', label: 'Sending', title: 'Kilika Sending Twilight' },
];

export interface BestiaryDressphereOption {
  readonly id: string;
  readonly label: string;
  readonly folder: ShippedYrpDressFolder;
  readonly roleNote: string;
  readonly weaponLabel?: string;
  readonly specialtyLabel?: string;
  readonly accentHex?: number;
  readonly secondaryHex?: number;
  readonly sensorQuote: string;
  readonly bio: string;
  readonly roleChip: string;
  readonly skillsChip: string;
  readonly counsel: string;
}

export interface BestiaryBadge {
  readonly label: string;
  readonly tone: BestiaryBadgeTone;
}

export interface BestiaryStatLine {
  readonly key: string;
  readonly value: string;
}

export interface BestiaryClipMap {
  readonly idle: readonly string[];
  readonly attack: readonly string[];
  readonly cast: readonly string[];
  readonly victory: readonly string[];
  readonly victoryLoop?: readonly string[];
}

export interface BestiarySpecimen {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly category: BestiaryCategory;
  readonly era: 'Final Fantasy X' | 'Final Fantasy X-2';
  readonly roleOrLocation: string;
  /** Primary shipped GLB path under `public/` (verified against `tools/dist-filter.mjs`). */
  readonly glbPath: string;
  /** Optional secondary shipped fallback GLB path. */
  readonly fallbackGlbPath?: string;
  /** Guardian id for authentic hand-bone weapon attachment (`SPIRA_HD_WEAPONS`). */
  readonly heroWeaponId?: SpiraHdHeroId;
  /** True when the GLB already carries hand-bone weapons embedded under skeleton locators (FFX-2 armed dresspheres). */
  readonly embeddedWeapons?: boolean;
  /** Live FFX-2 Dressphere wardrobe entries (strictly verified against `YRP_SHIPPED_DRESS_FOLDERS`). */
  readonly dresspheres?: readonly BestiaryDressphereOption[];
  readonly displayHeight: number;
  readonly initialYaw: number;
  readonly liftY?: number;
  readonly defaultZoom: number;
  readonly shadowRadius: number;
  readonly skyPreset: SpiraSkyPreset;
  readonly lookBiome: SpiraLookBiome;
  readonly glyphSchool: FaythGlyphSchool;
  readonly accentHex: number;
  readonly secondaryHex: number;
  readonly clips: BestiaryClipMap;
  /** Authentic in-world Sensor line. */
  readonly sensorLine: string;
  /** Authentic in-world Scan dossier excerpt. */
  readonly scanLore: string;
  /** Concise tactical combat counsel. */
  readonly tacticalNote: string;
  readonly stats: readonly BestiaryStatLine[];
  readonly badges: readonly BestiaryBadge[];
}

const GUARDIAN_CLIPS: BestiaryClipMap = {
  idle: ['idle', 'idle2'],
  attack: ['attack', 'attack2', 'attack3'],
  cast: ['skill', 'cast', 'cast2'],
  victory: ['victory', 'victory_loop'],
  victoryLoop: ['victory_loop'],
};

const MAGE_GUARDIAN_CLIPS: BestiaryClipMap = {
  idle: ['idle', 'idle2'],
  attack: ['attack', 'attack2'],
  cast: ['cast', 'cast2', 'skill'],
  victory: ['victory', 'victory_loop'],
  victoryLoop: ['victory_loop'],
};

/**
 * Complete 16-specimen production catalog (6 Flagship Bosses + 7 Guardians of Spira + 3 FFX-2 Gullwings).
 * Every `glbPath`, `fallbackGlbPath`, and `SPIRA_HD_WEAPONS` file is verified on disk (< 25 MiB)
 * and allow-listed in `tools/dist-filter.mjs` so production serves zero 404s.
 */
export const BESTIARY_SPECIMENS: readonly BestiarySpecimen[] = [
  // ------------------------------------------------------------------ FLAGSHIP BOSSES (6)
  {
    id: 'wendigo',
    name: 'Wendigo',
    subtitle: 'Brute of the Frozen Crossing',
    category: 'boss',
    era: 'Final Fantasy X',
    roleOrLocation: 'Lake Macalania — Frozen Crossing',
    glbPath: 'models-exp/spira-hd/wendigo.glb',
    fallbackGlbPath: 'models-exp/lake/wendigo.glb',
    displayHeight: 2.72,
    initialYaw: 0.32,
    defaultZoom: 5.15,
    shadowRadius: 1.25,
    skyPreset: 'macalania-aurora',
    lookBiome: 'macalania',
    glyphSchool: 'black',
    accentHex: 0x62f0ff,
    secondaryHex: 0x9bffd6,
    clips: {
      idle: ['idle', 'idle2'],
      attack: ['attack', 'attack2', 'attack3', 'combo'],
      cast: ['raise_arms', 'arms_up', 'counter'],
      victory: ['attack_up', 'raise_arms2', 'idle_up'],
    },
    sensorLine: 'It hits like a falling wall. Strip its fury and keep its retainers from restoring it.',
    scanLore:
      'A towering frost-bound titan driven onto the frozen lake by Guado retainers. When it hoists both arms above its shoulders, every physical strike invites an immediate counter-blow.',
    tacticalNote:
      'Clear the Guado retainers first, then land Power Break and Darkness to blunt its swings. Switch to spells or wait out its raised-arm stance.',
    stats: [
      { key: 'HP', value: '18,000' },
      { key: 'OVERKILL', value: '1,432' },
      { key: 'THREAT', value: 'Counter Stance' },
    ],
    badges: [
      { label: 'All Elements Neutral', tone: 'role' },
      { label: 'Vulnerable: All Breaks', tone: 'weak' },
      { label: 'Vulnerable: Darkness · Sleep', tone: 'status' },
      { label: 'Vulnerable: Doom (5)', tone: 'status' },
      { label: 'Immune: Poison · Slow', tone: 'immune' },
    ],
  },
  {
    id: 'evrae',
    name: 'Evrae',
    subtitle: 'Guardian Wyrm of Bevelle',
    category: 'boss',
    era: 'Final Fantasy X',
    roleOrLocation: 'Airship Fahrenheit — Approach to Bevelle',
    glbPath: 'models-exp/spira-pbr/evrae.glb',
    fallbackGlbPath: 'models-exp/evrae/evrae-anims.glb',
    displayHeight: 2.9,
    initialYaw: 0.42,
    liftY: 0.34,
    defaultZoom: 5.75,
    shadowRadius: 1.55,
    skyPreset: 'fahrenheit-daylight',
    lookBiome: 'fahrenheit',
    glyphSchool: 'summon',
    accentHex: 0xffe28a,
    secondaryHex: 0x8be6ff,
    clips: {
      idle: ['EF1_IDLE1', 'idle'],
      attack: ['EF1_ATTACK1_00', 'EF1_ATTACK1_01', 'attack'],
      cast: ['EF1_SKILL_00', 'EF1_SP1_00', 'EF1_SP2_00', 'cast'],
      victory: ['EF1_SP3_00', 'EF1_IDLE2'],
    },
    sensorLine: 'It draws breath before it breathes. That is the turn you get.',
    scanLore:
      'Sacred aerial wyrm tasked with guarding Bevelle from skyward approach. Its shimmering scales halve fire, ice, lightning, and water alike, while its breath saturates the deck with venom.',
    tacticalNote:
      'Order Cid to pull back whenever Evrae inhales. One of the rare bosses susceptible to Slow, Delay, Darkness, and Power Break — use Reflect to deny its late self-Haste.',
    stats: [
      { key: 'HP', value: '32,000' },
      { key: 'OVERKILL', value: '2,000' },
      { key: 'THREAT', value: 'Poison Breath · Stone Gaze' },
    ],
    badges: [
      { label: 'Halves: Fire · Ice · Lightning · Water', tone: 'resist' },
      { label: 'Vulnerable: Slow · Delay', tone: 'weak' },
      { label: 'Vulnerable: Darkness · Power Break', tone: 'status' },
      { label: 'Immune: Poison · Petrify', tone: 'immune' },
    ],
  },
  {
    id: 'seymour-flux',
    name: 'Seymour Flux',
    subtitle: 'Unsent Maester & Mortiorchis',
    category: 'boss',
    era: 'Final Fantasy X',
    roleOrLocation: 'Mt. Gagazet — The Prominence',
    glbPath: 'models-exp/spira-pbr/seymour-flux.glb',
    fallbackGlbPath: 'models-exp/spira/seymour-flux.glb',
    displayHeight: 2.9,
    initialYaw: 0.24,
    defaultZoom: 5.45,
    shadowRadius: 1.32,
    skyPreset: 'gagazet-squall',
    lookBiome: 'gagazet',
    glyphSchool: 'dark',
    accentHex: 0x9ce2ff,
    secondaryHex: 0xc892ff,
    clips: {
      idle: ['idle', 'idle2'],
      attack: ['attack', 'attack_follow', 'm142_attack1_02'],
      cast: ['cast', 'cast2', 'm142_magic1_01'],
      victory: ['m142_sp0_00', 'cast2', 'idle2'],
    },
    sensorLine: 'Turns healing into a weapon. Strike down the floating vessel before its count completes.',
    scanLore:
      'An unsent maester bound to the parasitic construct Mortiorchis atop the sacred Ronso peak. Lance of Atrophy curses a guardian into undeath so Full-Life can fell them in one cast.',
    tacticalNote:
      'Bio lands cleanly and drains 1,400 HP each turn. Dispel his Reflect and Protect, cure Zombie swiftly, and guard or summon before Total Annihilation fires.',
    stats: [
      { key: 'HP', value: '70,000' },
      { key: 'OVERKILL', value: '3,500' },
      { key: 'THREAT', value: 'Cross Cleave · Total Annihilation' },
    ],
    badges: [
      { label: 'All Elements Neutral', tone: 'role' },
      { label: 'Vulnerable: Poison (Bio)', tone: 'weak' },
      { label: 'Vulnerable: Silence · Slow', tone: 'status' },
      { label: 'Immune: All Breaks · Delay', tone: 'immune' },
    ],
  },
  {
    id: 'yunalesca',
    name: 'Lady Yunalesca',
    subtitle: 'The First Summoner',
    category: 'boss',
    era: 'Final Fantasy X',
    roleOrLocation: 'Zanarkand Dome — Great Hall',
    glbPath: 'models-exp/spira-pbr/yunalesca.glb',
    fallbackGlbPath: 'models-exp/spira/yunalesca.glb',
    displayHeight: 2.86,
    initialYaw: 0.2,
    liftY: 0.16,
    defaultZoom: 5.35,
    shadowRadius: 1.28,
    skyPreset: 'zanarkand-twilight',
    lookBiome: 'zanarkand',
    glyphSchool: 'dark',
    accentHex: 0xffd278,
    secondaryHex: 0xd198ff,
    clips: {
      idle: ['idle', 'm130_idle2'],
      attack: ['m130_skill_00', 'cast', 'm130_skill_01'],
      cast: ['cast2', 'm130_magic3_00', 'cast'],
      victory: ['m130_sp0_00', 'm130_idle3', 'idle2'],
    },
    sensorLine: 'She tests resolve across three forms. The curse she inflicts is also the shield against her decree.',
    scanLore:
      'Unsent keeper of the Final Summoning who has watched pilgrims cross Zanarkand for a millennium. Across three escalating forms she counters with dispelling blows, Hellbiter, and Mega-Death.',
    tacticalNote:
      'Keep at least one guardian afflicted with Zombie entering Form III so Mega-Death cannot wipe the field. Protect against Confusion before her Mind Blast volley.',
    stats: [
      { key: 'HP', value: '24k / 48k / 60k' },
      { key: 'FORMS', value: '3 Phases' },
      { key: 'THREAT', value: 'Hellbiter · Mega-Death' },
    ],
    badges: [
      { label: 'All Elements Neutral', tone: 'role' },
      { label: 'Tactic: Keep Zombie vs Mega-Death', tone: 'weak' },
      { label: 'Immune: All Breaks · Slow · Poison', tone: 'immune' },
      { label: 'Immune: Delay · Death', tone: 'immune' },
    ],
  },
  {
    id: 'braskas-final-aeon',
    name: "Braska's Final Aeon",
    subtitle: 'A Father Bound to the Core',
    category: 'boss',
    era: 'Final Fantasy X',
    roleOrLocation: "Dream's End — Inside Sin",
    glbPath: 'models-exp/spira-pbr/braskas-final-aeon.glb',
    fallbackGlbPath: 'models-exp/spira/bfa.glb',
    displayHeight: 2.98,
    initialYaw: 0.28,
    defaultZoom: 5.65,
    shadowRadius: 1.48,
    skyPreset: 'dreams-end-sin',
    lookBiome: 'dreams-end',
    glyphSchool: 'overdrive',
    accentHex: 0xff8a4c,
    secondaryHex: 0xffd47a,
    clips: {
      idle: ['idle', 'm132_idle3'],
      attack: ['attack', 'm132_skill_00', 'm132_skill_01'],
      cast: ['cast', 'cast2', 'm132_magic3_00'],
      victory: ['m132_skill_02', 'idle2'],
    },
    sensorLine: 'The twin pillars keep him standing. Topple the pagodas before his gauge fills.',
    scanLore:
      'The towering vessel forged at the heart of Sin, flanked by twin Yu Pagodas that restore vitality, strip ailments, and feed his Overdrive. In his second phase he draws an immense broadsword.',
    tacticalNote:
      'Slow or topple both Yu Pagodas together to stall Power Wave. Breaks, Zombie, and Bio all land, and Tidus can Talk twice to empty his Overdrive gauge.',
    stats: [
      { key: 'HP', value: '60k / 120k' },
      { key: 'FORMS', value: '2 Phases' },
      { key: 'THREAT', value: 'Jecht Beam · Ultimate Shot' },
    ],
    badges: [
      { label: 'All Elements Neutral', tone: 'role' },
      { label: 'Vulnerable: Breaks · Zombie · Poison', tone: 'weak' },
      { label: 'Pagodas: Slow · Delay', tone: 'status' },
      { label: 'Immune: Slow · Life · Delay', tone: 'immune' },
    ],
  },
  {
    id: 'bahamut',
    name: 'Dark Bahamut',
    subtitle: 'Draconic Sovereign of Bevelle',
    category: 'boss',
    era: 'Final Fantasy X-2',
    roleOrLocation: 'Bevelle Underground — Vault',
    glbPath: 'models-exp/spira-pbr/bahamut.glb',
    fallbackGlbPath: 'models-exp/spira/bahamut-ffx.glb',
    displayHeight: 2.95,
    initialYaw: 0.34,
    defaultZoom: 5.65,
    shadowRadius: 1.5,
    skyPreset: 'bevelle-vault',
    lookBiome: 'bevelle',
    glyphSchool: 'gullwings',
    accentHex: 0xf49be2,
    secondaryHex: 0x86e4ff,
    clips: {
      idle: ['idle', 'idle2'],
      attack: ['attack', 'attack_follow'],
      cast: ['cast2', 's006_100C', 's006_1004'],
      victory: ['s006_1014', 'idle2'],
    },
    sensorLine: 'An aeon that once stood beside Yuna, now counting down toward ruin.',
    scanLore:
      'The king of dragons, warped by lingering malice deep beneath Bevelle. His crystalline hide boasts tremendous physical Defense (160) while leaving his Magic Defense (10) strikingly exposed.',
    tacticalNote:
      'Exploit his low Magic Defense with Black Magic or Darkness, and stack Magic Break and Slow. Keep Shell active before his five-step countdown unleashes Mega Flare.',
    stats: [
      { key: 'HP', value: '8,400' },
      { key: 'DEF / MDEF', value: '160 / 10' },
      { key: 'THREAT', value: 'Impulse · Mega Flare' },
    ],
    badges: [
      { label: 'Low Magic Defense (10)', tone: 'weak' },
      { label: 'Vulnerable: Slow · All Breaks', tone: 'weak' },
      { label: 'Elements Neutral (Holy Incl.)', tone: 'role' },
      { label: 'Immune: Gravity · Delay', tone: 'immune' },
    ],
  },

  // ------------------------------------------------------------------ GUARDIANS OF SPIRA (7)
  {
    id: 'tidus',
    name: 'Tidus',
    subtitle: 'Star Player of the Zanarkand Abes',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'Vanguard Striker · Time Tactician',
    glbPath: 'models-exp/spira-hd/tidus.glb',
    heroWeaponId: 'tidus',
    displayHeight: 2.34,
    initialYaw: 0.24,
    defaultZoom: 4.55,
    shadowRadius: 0.92,
    skyPreset: 'macalania-aurora',
    lookBiome: 'macalania',
    glyphSchool: 'overdrive',
    accentHex: 0x62e8ff,
    secondaryHex: 0xffd978,
    clips: GUARDIAN_CLIPS,
    sensorLine: 'Unmatched turn velocity — bends the battlefield cadence with Haste, Slow, and Delay.',
    scanLore:
      'Swept across a thousand years from dream-lit Zanarkand to Spira, Tidus fights with fluid blitzball footwork and the water-forged Brotherhood blade gifted by Wakka.',
    tacticalNote:
      'Open major encounters with Hastega and Cheer, then control enemy turn bars with Slowga, Delay Buster, and Provoke.',
    stats: [
      { key: 'WEAPON', value: 'Brotherhood' },
      { key: 'OVERDRIVE', value: 'Swordplay' },
      { key: 'SPECIALTY', value: 'Time & Agility' },
    ],
    badges: [
      { label: 'Role: Speed Striker', tone: 'role' },
      { label: 'Time Magic: Hastega · Slowga', tone: 'status' },
      { label: 'Control: Delay Buster · Provoke', tone: 'weak' },
    ],
  },
  {
    id: 'yuna',
    name: 'Yuna',
    subtitle: 'Summoner of Besaid',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'High Summoner · White Mage',
    glbPath: 'models-exp/spira-hd/yuna.glb',
    heroWeaponId: 'yuna',
    displayHeight: 2.28,
    initialYaw: 0.2,
    defaultZoom: 4.5,
    shadowRadius: 0.88,
    skyPreset: 'zanarkand-twilight',
    lookBiome: 'zanarkand',
    glyphSchool: 'white',
    accentHex: 0xffe494,
    secondaryHex: 0x8beeff,
    clips: MAGE_GUARDIAN_CLIPS,
    sensorLine: 'Calls forth the Fayth and sustains the party with sacred wards, healing, and Holy.',
    scanLore:
      'Daughter of High Summoner Braska, Yuna walks the pilgrimage with quiet steel. Her prayers channel White Magic restoration while summoning Aeons to shield her guardians from lethal blows.',
    tacticalNote:
      'Pair Nul-element shields, Dispel, and Reflect with Grand Summon to absorb boss countdown bursts cleanly.',
    stats: [
      { key: 'WEAPON', value: 'Astral Rod' },
      { key: 'OVERDRIVE', value: 'Grand Summon' },
      { key: 'SPECIALTY', value: 'Summoning & White Magic' },
    ],
    badges: [
      { label: 'Role: Summoner & Healer', tone: 'role' },
      { label: 'Wards: Protect · Shell · Dispel', tone: 'status' },
      { label: 'Offense: Aeons · Holy', tone: 'weak' },
    ],
  },
  {
    id: 'auron',
    name: 'Auron',
    subtitle: 'The Legendary Guardian',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'Armor Breaker · Heavy Vanguard',
    glbPath: 'models-exp/spira-hd/auron.glb',
    heroWeaponId: 'auron',
    displayHeight: 2.42,
    initialYaw: 0.28,
    defaultZoom: 4.65,
    shadowRadius: 0.96,
    skyPreset: 'dreams-end-sin',
    lookBiome: 'dreams-end',
    glyphSchool: 'overdrive',
    accentHex: 0xff8c52,
    secondaryHex: 0xffd278,
    clips: GUARDIAN_CLIPS,
    sensorLine: 'Cleaves straight through armored shells and shatters enemy strength with disciplined Breaks.',
    scanLore:
      'Ten years after guarding Lord Braska and Jecht to Zanarkand, Auron returns in scarlet coat with a single-handed katana discipline built to endure the heaviest strikes in Spira.',
    tacticalNote:
      'Lead with Power Break or Armor Break to crack tough bosses, use Guard/Sentinel to intercept single-target hits, and Banishing Blade to apply all four Breaks at once.',
    stats: [
      { key: 'WEAPON', value: 'Katana (Left-Handed)' },
      { key: 'OVERDRIVE', value: 'Bushido' },
      { key: 'SPECIALTY', value: 'Piercing & Breaks' },
    ],
    badges: [
      { label: 'Role: Heavy Breaker', tone: 'role' },
      { label: 'Breaks: Power · Armor · Mental', tone: 'weak' },
      { label: 'Defense: Guard · Sentinel', tone: 'status' },
    ],
  },
  {
    id: 'wakka',
    name: 'Wakka',
    subtitle: 'Captain of the Besaid Aurochs',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'Ranged Marksman · Status Striker',
    glbPath: 'models-exp/spira-hd/wakka.glb',
    heroWeaponId: 'wakka',
    displayHeight: 2.38,
    initialYaw: 0.24,
    defaultZoom: 4.6,
    shadowRadius: 0.94,
    skyPreset: 'fahrenheit-daylight',
    lookBiome: 'fahrenheit',
    glyphSchool: 'overdrive',
    accentHex: 0xffd86b,
    secondaryHex: 0x7be0ff,
    clips: GUARDIAN_CLIPS,
    sensorLine: 'Pinpoint ranged blitzball volleys silence casters, blind brutes, and strike airborne foes.',
    scanLore:
      'Devoted guardian from Besaid who turns blitzball mastery into lethal ranged precision. Where melee blades fall short against hovering wyrms and evasive fliers, Wakka never misses.',
    tacticalNote:
      'Use Dark Buster and Silence Buster to shut down Wendigo and spellcasters, and unleash Attack Reels for unmatched multi-hit burst.',
    stats: [
      { key: 'WEAPON', value: 'Official Ball' },
      { key: 'OVERDRIVE', value: 'Slots · Attack Reels' },
      { key: 'SPECIALTY', value: 'Ranged Accuracy & Status' },
    ],
    badges: [
      { label: 'Role: Ranged Marksman', tone: 'role' },
      { label: 'Status: Dark · Silence · Sleep', tone: 'status' },
      { label: 'Reach: Full Damage vs Airborne', tone: 'weak' },
    ],
  },
  {
    id: 'lulu',
    name: 'Lulu',
    subtitle: 'Black Mage of Besaid',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'Elemental Arcanist · High Evasion',
    glbPath: 'models-exp/spira-hd/lulu.glb',
    heroWeaponId: 'lulu',
    displayHeight: 2.32,
    initialYaw: 0.22,
    defaultZoom: 4.55,
    shadowRadius: 0.94,
    skyPreset: 'bevelle-vault',
    lookBiome: 'bevelle',
    glyphSchool: 'black',
    accentHex: 0xc996ff,
    secondaryHex: 0x76e0ff,
    clips: MAGE_GUARDIAN_CLIPS,
    sensorLine: 'Commands the four elements, Bio, and arcane Fury through enchanted marionettes.',
    scanLore:
      'Seasoned guardian of two prior pilgrimages whose composure masks fierce loyalty to Yuna. Her high Magic Defense and Evasion anchor the line while her spells dissolve armored foes.',
    tacticalNote:
      'Cast Bio early on Seymour Flux and other Poison-vulnerable bosses, stack Focus for Magic durability, and exploit elemental vulnerabilities with -ga spells.',
    stats: [
      { key: 'WEAPON', value: 'Moogle Doll' },
      { key: 'OVERDRIVE', value: 'Fury' },
      { key: 'SPECIALTY', value: 'Black Magic & Bio' },
    ],
    badges: [
      { label: 'Role: Elemental Caster', tone: 'role' },
      { label: 'Arcana: Fire · Ice · Lightning · Water', tone: 'weak' },
      { label: 'Venom: Bio · Focus', tone: 'status' },
    ],
  },
  {
    id: 'rikku',
    name: 'Rikku',
    subtitle: 'Al Bhed Machinist & Alchemist',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'Alchemist · Swift Support',
    glbPath: 'models-exp/spira-hd/rikku.glb',
    heroWeaponId: 'rikku',
    displayHeight: 2.26,
    initialYaw: 0.24,
    defaultZoom: 4.45,
    shadowRadius: 0.88,
    skyPreset: 'fahrenheit-daylight',
    lookBiome: 'fahrenheit',
    glyphSchool: 'gullwings',
    accentHex: 0x7ef7bc,
    secondaryHex: 0xffe280,
    clips: GUARDIAN_CLIPS,
    sensorLine: 'Lightning-fast Use & Mix alchemy turns stolen spoils into full-party miracles.',
    scanLore:
      'Fearless Al Bhed diver and Yuna’s cousin who refuses to accept Spira’s fatalistic traditions. Armed with twin claws and boundless ingenuity, she outpaces every foe on the field.',
    tacticalNote:
      'Steal pouches from Guado retainers to deny enemy potions, toss Al Bhed Potions for instant full-party cleansing, and Mix Hyper Mighty G to stabilize any crisis.',
    stats: [
      { key: 'WEAPON', value: 'Al Bhed Claw' },
      { key: 'OVERDRIVE', value: 'Mix' },
      { key: 'SPECIALTY', value: 'Steal · Use · Alchemy' },
    ],
    badges: [
      { label: 'Role: Swift Alchemist', tone: 'role' },
      { label: 'Utility: Steal · Al Bhed Potion', tone: 'status' },
      { label: 'Synergy: Mix Buffs & Gems', tone: 'weak' },
    ],
  },
  {
    id: 'kimahri',
    name: 'Kimahri',
    subtitle: 'Silent Sentinel of Mt. Gagazet',
    category: 'guardian',
    era: 'Final Fantasy X',
    roleOrLocation: 'Ronso Dragoon · Blue Mage',
    glbPath: 'models-exp/spira-hd/kimahri.glb',
    heroWeaponId: 'kimahri',
    displayHeight: 2.54,
    initialYaw: 0.28,
    defaultZoom: 4.85,
    shadowRadius: 1.02,
    skyPreset: 'gagazet-squall',
    lookBiome: 'gagazet',
    glyphSchool: 'summon',
    accentHex: 0x8ad8ff,
    secondaryHex: 0xd8ecff,
    clips: GUARDIAN_CLIPS,
    sensorLine: 'Stalwart Ronso lancer who pierces heavy armor and turns enemy arts into Ronso Rage.',
    scanLore:
      'Exiled from Mt. Gagazet with a broken horn yet unbroken oath, Kimahri watched over Yuna from childhood. His halberd pierces thick carapace while Lancet learns the techniques of Spira’s beasts.',
    tacticalNote:
      'Channel Mighty Guard for instant party Protect, Shell, and Nul-shields, or open with Stone Breath and White Wind when the battle turns perilous.',
    stats: [
      { key: 'WEAPON', value: 'Ronso Halberd' },
      { key: 'OVERDRIVE', value: 'Ronso Rage' },
      { key: 'SPECIALTY', value: 'Piercing & Blue Magic' },
    ],
    badges: [
      { label: 'Role: Adaptive Dragoon', tone: 'role' },
      { label: 'Arts: Mighty Guard · White Wind', tone: 'status' },
      { label: 'Strike: Lancet · Piercing', tone: 'weak' },
    ],
  },

  // ------------------------------------------------------------------ GULLWINGS · FFX-2 (3)
  {
    id: 'yuna-gunner',
    name: 'Yuna (Gunner)',
    subtitle: 'Gullwings Marksman · Twin Pistols',
    category: 'gullwing',
    era: 'Final Fantasy X-2',
    roleOrLocation: 'Sphere Hunter · Rapid-Fire Marksman',
    glbPath: 'models-exp/yrp/dress/yuna-gunner/anims.glb',
    fallbackGlbPath: 'models-exp/yrp/yuna-anims.glb',
    embeddedWeapons: true,
    dresspheres: [
      {
        id: 'gunner',
        label: 'Gunner',
        folder: 'yuna-gunner',
        roleNote: 'Twin-pistol marksman · Trigger Happy & Tableturner',
        weaponLabel: 'Tiny Bee Pistols',
        specialtyLabel: 'Trigger Happy · Chains',
        accentHex: 0x7ce6ff,
        secondaryHex: 0xffa8e2,
        sensorQuote: 'Unleashes disciplined twin-pistol volleys that chain swiftly and pierce guarded stances.',
        bio: 'Two years after the Eternal Calm, Yuna trades summoner vestments for twin pistols aboard the Celsius. Quick Trigger chains rapid rounds while Tableturner bypasses heavy armor.',
        roleChip: 'Role: Ranged Chain Striker',
        skillsChip: 'Trigger Happy · Tableturner',
        counsel: 'Chain Trigger Happy with Rikku and Paine to multiply damage, or shift along Protection Halo into White Mage before Dark Bahamut unleashes Mega Flare.',
      },
      {
        id: 'white-mage',
        label: 'White Mage',
        folder: 'yuna-white-mage',
        roleNote: 'Sacred healer · Curaga, Protect, Shell & Full-Life',
        weaponLabel: 'White Mage Staff',
        specialtyLabel: 'Healing & Sacred Wards',
        accentHex: 0xfff0b8,
        secondaryHex: 0x8beeff,
        sensorQuote: 'Weaves sacred wards and restorative prayer to anchor the Gullwings through lethal flares.',
        bio: 'Yuna returns to her Besaid calling with the highest Magic Defense on the Celsius. Her White Magic mends party wounds with Curaga and raises Shell barriers that halve magical blasts.',
        roleChip: 'Role: Sacred Healer',
        skillsChip: 'Curaga · Full-Life · Shell',
        counsel: 'Cast Shell immediately in Bevelle Underground to halve Impulse and Mega Flare, keep Curaga ready during Countdown, and hold Esuna for status pressure.',
      },
      {
        id: 'black-mage',
        label: 'Black Mage',
        folder: 'yuna-black-mage',
        roleNote: 'Elemental arcanist · Four-element -ga spells & Focus',
        weaponLabel: 'Arcane Rod',
        specialtyLabel: 'Elemental Burst · Focus',
        accentHex: 0xb694ff,
        secondaryHex: 0x76e0ff,
        sensorQuote: 'Channels focused arcane surges straight through armored scales that turn steel aside.',
        bio: 'Cloaked in classic Spiran wizardry, Yuna commands peak Magic potency and deep MP reserves. Stacking Focus amplifies her Firaga, Blizzaga, and Thundaga volleys while MP Absorb sustains her.',
        roleChip: 'Role: Elemental Caster',
        skillsChip: 'Firaga · Blizzaga · Thundaga',
        counsel: 'Punish Dark Bahamut’s paper-thin Magic Defense (10) during his five-step Countdown, weave Focus between spells, and pivot to White Mage when Shell fades.',
      },
      {
        id: 'warrior',
        label: 'Warrior',
        folder: 'yuna-warrior',
        roleNote: 'Frontline swordfighter · Elemental Swordplay & Breaks',
        weaponLabel: 'Warrior Broadsword',
        specialtyLabel: 'Swordplay · Breaks',
        accentHex: 0xffb26b,
        secondaryHex: 0xffe48c,
        sensorQuote: 'Steps boldly to the vanguard with measured broadsword strikes and crippling Breaks.',
        bio: 'Inspired by the guardians who walked beside her to Zanarkand, Yuna wields a heavy broadsword with resolute poise. Her Swordplay strips enemy Magic and Defense while Sentinel guards the line.',
        roleChip: 'Role: Frontline Blade',
        skillsChip: 'Power Break · Magic Break · Sentinel',
        counsel: 'Open Bevelle Underground with Magic Break to blunt Impulse and Mega Flare, then brace with Sentinel or cross Protection Halo back into White Mage.',
      },
      {
        id: 'thief',
        label: 'Thief',
        folder: 'yuna-thief',
        roleNote: 'Swift dual-dagger scout · Double Strike & Pilfer',
        weaponLabel: 'Twin Daggers',
        specialtyLabel: 'First Strike · Pilfer',
        accentHex: 0x7ef7bc,
        secondaryHex: 0xffe07a,
        sensorQuote: 'Darts through heavy swings with twin daggers, snatching spoils before foes can react.',
        bio: 'Light on her feet and sharper in evasion, Yuna pairs rapid double strikes with agile Gullwings footwork. First Strike secures the opening turn while Steal and Pilfer drain enemy reserves.',
        roleChip: 'Role: High-Speed Duelist',
        skillsChip: 'Pilfer HP · Borrowed Time',
        counsel: 'Snatch a Mute Shock from Dark Bahamut early, dodge his plain physical swings with high Evasion, and chain fast twin hits during Countdown.',
      },
    ],
    displayHeight: 2.28,
    initialYaw: 0.24,
    defaultZoom: 5.2,
    shadowRadius: 0.88,
    skyPreset: 'bevelle-vault',
    lookBiome: 'bevelle',
    glyphSchool: 'gullwings',
    accentHex: 0x7ce6ff,
    secondaryHex: 0xffa8e2,
    clips: {
      idle: ['APPEAR_00', 'SEQ_001A10F8', 'IDLE2'],
      attack: ['ATTACK1_02', 'ATTACK1_01', 'ATTACK1_00', 'ATTACK1_03'],
      cast: ['MAGIC2_02', 'MAGIC1_02', 'MAGIC2_00', 'MAGIC1_00', 'MAGIC2_01', 'MAGIC1_01'],
      victory: ['WIN_00', 'WIN_01'],
      victoryLoop: ['WIN_01'],
    },
    sensorLine: 'Unleashes disciplined twin-pistol volleys that chain swiftly and pierce guarded stances.',
    scanLore:
      'Two years after the Eternal Calm, Yuna trades summoner vestments for twin pistols aboard the Celsius. Quick Trigger chains rapid rounds while Tableturner bypasses heavy armor.',
    tacticalNote:
      'Chain Trigger Happy with Rikku and Paine to multiply damage, or shift along the Protection Halo grid into White Mage when the party needs healing.',
    stats: [
      { key: 'DRESSPHERE', value: 'Gunner' },
      { key: 'WEAPON', value: 'Tiny Bee Pistols' },
      { key: 'SPECIALTY', value: 'Trigger Happy · Chains' },
    ],
    badges: [
      { label: 'Role: Ranged Chain Striker', tone: 'role' },
      { label: 'Skills: Trigger Happy · Tableturner', tone: 'weak' },
      { label: 'Grid: Protection Halo', tone: 'status' },
    ],
  },
  {
    id: 'rikku-thief',
    name: 'Rikku (Thief)',
    subtitle: 'Gullwings Vanguard · Twin Daggers',
    category: 'gullwing',
    era: 'Final Fantasy X-2',
    roleOrLocation: 'Sphere Hunter · Speed & Pilferer',
    glbPath: 'models-exp/yrp/dress/rikku-thief/anims.glb',
    fallbackGlbPath: 'models-exp/yrp/rikku-anims.glb',
    embeddedWeapons: true,
    dresspheres: [
      {
        id: 'thief',
        label: 'Thief',
        folder: 'rikku-thief',
        roleNote: 'High-speed duelist · Double Strike & Pilfer HP/MP',
        weaponLabel: 'Twin Daggers',
        specialtyLabel: 'Double Strike · Pilfer',
        accentHex: 0xffe072,
        secondaryHex: 0x7af5c4,
        sensorQuote: 'Strikes twice in a heartbeat, drains enemy vigor, and sets the tempo for every chain.',
        bio: 'Restless Al Bhed scout and co-founder of the Gullwings. Her dual daggers land twin slashes per turn while Pilfer HP and Borrowed Time keep her moving without pause.',
        roleChip: 'Role: High-Speed Duelist',
        skillsChip: 'Pilfer HP · Borrowed Time',
        counsel: 'Use Rikku’s top Agility and Evasion to steal Mute Shock from Dark Bahamut, open chains, and shift across Hour of Need into Dark Knight.',
      },
      {
        id: 'dark-knight',
        label: 'Dark Knight',
        folder: 'rikku-dark-knight',
        roleNote: 'Armored vanguard · Darkness waves & Charon strikes',
        weaponLabel: 'Dark Knight Blade',
        specialtyLabel: 'Darkness · Iron Guard',
        accentHex: 0xc98eff,
        secondaryHex: 0xff7aa8,
        sensorQuote: 'Trades her own vitality to unleash defense-piercing dark waves from behind iron plate.',
        bio: 'Clad in heavy crimson-black armor, Rikku commands the highest combined HP and Defense on the squad. Darkness bypasses enemy armor completely while built-in status wards shrug off ruinous hexes.',
        roleChip: 'Role: Armored Dark Vanguard',
        skillsChip: 'Darkness · Charon · Black Sky',
        counsel: 'Spam Darkness in Bevelle Underground to slice straight past Dark Bahamut’s 160 Defense, pairing with Yuna’s White Mage healing to offset its HP cost.',
      },
      {
        id: 'gunner',
        label: 'Gunner',
        folder: 'rikku-gunner',
        roleNote: 'Rapid-fire scout · Trigger Happy & piercing volleys',
        weaponLabel: 'Twin Pistols',
        specialtyLabel: 'Trigger Happy · Chains',
        accentHex: 0x7ce6ff,
        secondaryHex: 0xffe072,
        sensorQuote: 'Keeps the pressure relentless from range with zero-charge bursts and rapid follow-ups.',
        bio: 'Trading daggers for twin pistols, Rikku turns Al Bhed marksmanship into nonstop ranged chains. Instant-fire shots require zero charge time while Tableturner punches through thick hide.',
        roleChip: 'Role: Ranged Chain Striker',
        skillsChip: 'Trigger Happy · Tableturner',
        counsel: 'Fire rapid Trigger Happy bursts to build chain multipliers for Paine and Yuna during Dark Bahamut’s Countdown, or shift into Dark Knight for heavy armor.',
      },
      {
        id: 'warrior',
        label: 'Warrior',
        folder: 'rikku-warrior',
        roleNote: 'Agile blade breaker · Power Break & Sentinel guard',
        weaponLabel: 'Warrior Blade',
        specialtyLabel: 'Breaks · Swordplay',
        accentHex: 0xffaa64,
        secondaryHex: 0xffe48c,
        sensorQuote: 'Swings a heavy steel blade with fearless momentum to crack enemy power and hold the line.',
        bio: 'Reinforced in vanguard plate, Rikku pairs sturdy HP and Defense with disciplined Swordplay. She stacks Power Break, Armor Break, and Magic Break swiftly to strip towering foes of their edge.',
        roleChip: 'Role: Frontline Blade',
        skillsChip: 'Power Break · Sentinel',
        counsel: 'Stack Magic Break and Armor Break on Dark Bahamut to weaken Mega Flare and open up physical bursts, then guard heavy turns with Sentinel.',
      },
      {
        id: 'black-mage',
        label: 'Black Mage',
        folder: 'rikku-black-mage',
        roleNote: 'Quick-casting mage · Swift elemental chains & Focus',
        weaponLabel: 'Black Mage Rod',
        specialtyLabel: 'Elemental Chains',
        accentHex: 0x9cd8ff,
        secondaryHex: 0xd09cff,
        sensorQuote: 'Unleashes crackling elemental barrages that shred armored foes weak to raw arcana.',
        bio: 'Channeling Spira’s four primal elements through her arcane rod, Rikku turns raw Magic into relentless spell chains. Focus sharpens her burst while MP Absorb keeps her casting nonstop.',
        roleChip: 'Role: Elemental Caster',
        skillsChip: 'Firaga · Blizzaga · Thundaga',
        counsel: 'Exploit Dark Bahamut’s low Magic Defense (10) with chained -ga spells during Countdown, and shift back to Dark Knight if Mega Flare threatens her low HP.',
      },
    ],
    displayHeight: 2.24,
    initialYaw: 0.26,
    defaultZoom: 5.15,
    shadowRadius: 0.86,
    skyPreset: 'fahrenheit-daylight',
    lookBiome: 'fahrenheit',
    glyphSchool: 'gullwings',
    accentHex: 0xffe072,
    secondaryHex: 0x7af5c4,
    clips: {
      idle: ['SEQ_001A10F8', 'APPEAR_00', 'IDLE2'],
      attack: ['ATTACK1_01', 'ATTACK1_02', 'ATTACK1_03', 'ATTACK1_00'],
      cast: ['MAGIC2_00', 'MAGIC1_00', 'MAGIC2_02', 'MAGIC1_02', 'MAGIC2_01', 'MAGIC1_01'],
      victory: ['WIN_00', 'WIN_01'],
      victoryLoop: ['WIN_01'],
    },
    sensorLine: 'Strikes twice in a heartbeat, drains enemy vigor, and sets the tempo for every chain.',
    scanLore:
      'Restless Al Bhed scout and co-founder of the Gullwings. Her dual daggers land twin slashes per turn while Pilfer HP and Pilfer MP keep her moving without pause.',
    tacticalNote:
      'Use Rikku’s top Agility to open chains, strip buffs with Borrowed Time, and pivot across the Hour of Need grid into Dark Knight or Black Mage.',
    stats: [
      { key: 'DRESSPHERE', value: 'Thief' },
      { key: 'WEAPON', value: 'Twin Daggers' },
      { key: 'SPECIALTY', value: 'Double Strike · Pilfer' },
    ],
    badges: [
      { label: 'Role: High-Speed Duelist', tone: 'role' },
      { label: 'Skills: Pilfer HP · Borrowed Time', tone: 'weak' },
      { label: 'Grid: Hour of Need', tone: 'status' },
    ],
  },
  {
    id: 'paine-warrior',
    name: 'Paine (Warrior)',
    subtitle: 'Gullwings Blade · Heavy Vanguard',
    category: 'gullwing',
    era: 'Final Fantasy X-2',
    roleOrLocation: 'Sphere Hunter · Swordplay & Breaks',
    glbPath: 'models-exp/yrp/dress/paine-warrior/anims.glb',
    fallbackGlbPath: 'models-exp/yrp/paine-anims.glb',
    embeddedWeapons: true,
    dresspheres: [
      {
        id: 'warrior',
        label: 'Warrior',
        folder: 'paine-warrior',
        roleNote: 'Frontline breaker · Power Break, Magic Break & Sentinel',
        weaponLabel: 'Warrior Broadsword',
        specialtyLabel: 'Breaks · Swordplay',
        accentHex: 0xd89eff,
        secondaryHex: 0xff8ea6,
        sensorQuote: 'Carves through dragon hide with disciplined Breaks and anchors the front line under fire.',
        bio: 'Guarded swordswoman who joined the Gullwings to uncover the buried truth of the Crimson Squad. Her broadsword delivers elemental Swordplay and crushing defensive Breaks.',
        roleChip: 'Role: Frontline Blade',
        skillsChip: 'Power Break · Sentinel',
        counsel: 'Lead against Dark Bahamut with Magic Break and Armor Break, brace behind Sentinel before heavy turns, or cross Stonehewn into Black Mage.',
      },
      {
        id: 'gunner',
        label: 'Gunner',
        folder: 'paine-gunner',
        roleNote: 'Precision marksman · Disciplined twin-pistol chains',
        weaponLabel: 'Twin Pistols',
        specialtyLabel: 'Trigger Happy · Precision',
        accentHex: 0x82e6ff,
        secondaryHex: 0xd89eff,
        sensorQuote: 'Measures every shot with cold poise, threading rapid volleys straight through armored gaps.',
        bio: 'Swapping broadsword steel for twin pistols, Paine brings military discipline to ranged Gunplay. Her zero-charge shots maintain high Accuracy while Tableturner bypasses stubborn Defense.',
        roleChip: 'Role: Ranged Chain Striker',
        skillsChip: 'Trigger Happy · Tableturner',
        counsel: 'Open Countdown windows with Trigger Happy chains or Tableturner to bypass Dark Bahamut’s 160 Defense, then shift back across Stonehewn for extra Defense.',
      },
      {
        id: 'thief',
        label: 'Thief',
        folder: 'paine-thief',
        roleNote: 'Relentless skirmisher · Twin blades & Borrowed Time',
        weaponLabel: 'Twin Daggers',
        specialtyLabel: 'Speed · Pilfer',
        accentHex: 0x7ef5c4,
        secondaryHex: 0xd89eff,
        sensorQuote: 'Cuts in fast with twin blades, evading heavy blows while stripping enemy momentum.',
        bio: 'Stripping away heavy plate for twin daggers, Paine trades brute force for razor Agility and top-tier Evasion. Double Strike builds rapid chains while Pilfer HP sustains her under pressure.',
        roleChip: 'Role: High-Speed Duelist',
        skillsChip: 'Pilfer HP · Borrowed Time',
        counsel: 'Dodge Dark Bahamut’s physical swings with Thief Evasion, swipe his Mute Shock early, and pivot across Stonehewn into Warrior or Black Mage for Countdown.',
      },
      {
        id: 'black-mage',
        label: 'Black Mage',
        folder: 'paine-black-mage',
        roleNote: 'Stoic spellcaster · High-potency elemental strikes & Focus',
        weaponLabel: 'Black Mage Staff',
        specialtyLabel: 'High-Potency Arcana',
        accentHex: 0xb694ff,
        secondaryHex: 0x80e4ff,
        sensorQuote: 'Turns cool composure into devastating elemental spells that melt through heavy armor.',
        bio: 'Wielding an arcane staff with quiet mastery, Paine unleashes high-potency Fire, Ice, Lightning, and Water magic. Focus amplifies her spell surge while high Magic Defense shrugs off enemy casts.',
        roleChip: 'Role: Elemental Caster',
        skillsChip: 'Firaga · Blizzaga · Thundaga',
        counsel: 'Cross Stonehewn into Black Mage once Magic Break lands, then hammer Dark Bahamut’s Magic Defense (10) with chained -ga spells while Shell holds.',
      },
    ],
    displayHeight: 2.34,
    initialYaw: 0.24,
    defaultZoom: 5.25,
    shadowRadius: 0.92,
    skyPreset: 'bevelle-vault',
    lookBiome: 'bevelle',
    glyphSchool: 'overdrive',
    accentHex: 0xd89eff,
    secondaryHex: 0xff8ea6,
    clips: {
      idle: ['APPEAR_00', 'SEQ_001A10F8', 'IDLE2'],
      attack: ['ATTACK1_01', 'ATTACK1_02', 'ATTACK1_03', 'ATTACK1_00'],
      cast: ['MAGIC2_00', 'MAGIC1_00', 'MAGIC2_02', 'MAGIC1_02', 'MAGIC2_01', 'MAGIC1_01'],
      victory: ['WIN_00', 'WIN_01'],
      victoryLoop: ['WIN_01'],
    },
    sensorLine: 'Carves through dragon hide with disciplined Breaks and anchors the front line under fire.',
    scanLore:
      'Guarded swordswoman who joined the Gullwings to uncover the buried truth of the Crimson Squad. Her broadsword delivers elemental Swordplay and crushing defensive Breaks.',
    tacticalNote:
      'Lead against Dark Bahamut with Armor Break and Power Break, brace behind Sentinel before Mega Flare, or shift across Stonehewn into Black Mage.',
    stats: [
      { key: 'DRESSPHERE', value: 'Warrior' },
      { key: 'WEAPON', value: 'Warrior Broadsword' },
      { key: 'SPECIALTY', value: 'Breaks · Swordplay' },
    ],
    badges: [
      { label: 'Role: Frontline Breaker', tone: 'role' },
      { label: 'Breaks: Armor · Power · Delay', tone: 'weak' },
      { label: 'Grid: Stonehewn', tone: 'status' },
    ],
  },
];

const SPECIMEN_BY_ID = new Map<string, BestiarySpecimen>(BESTIARY_SPECIMENS.map((s) => [s.id, s]));

/** Map an Atlas chapter id (e.g. `'evrae-airship'`, `'ffx2-bahamut'`) to its matching Bestiary specimen id. */
export function specimenIdForChapter(chapterId?: string | null): string {
  if (!chapterId) return 'seymour-flux';
  if (SPECIMEN_BY_ID.has(chapterId)) return chapterId;
  if (chapterId === 'wendigo-lake') return 'wendigo';
  if (chapterId === 'evrae-airship') return 'evrae';
  if (chapterId === 'ffx2-bahamut') return 'bahamut';
  return 'seymour-flux';
}

export function getBestiarySpecimen(id: string): BestiarySpecimen {
  return SPECIMEN_BY_ID.get(id) ?? BESTIARY_SPECIMENS[0]!;
}

// ---------------------------------------------------------------------------
// Glowing Fayth Astrolabe Turntable Pedestal Shaders
// ---------------------------------------------------------------------------

const PEDESTAL_RUNE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PEDESTAL_RUNE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uPulse;
  varying vec2 vUv;

  float ring(float r, float c, float w) {
    return smoothstep(w, 0.0, abs(r - c));
  }

  void main() {
    vec2 p = vUv;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    float a1 = ang + uTime * 0.38;
    float a2 = ang - uTime * 0.56;

    float outer = ring(r, 0.93, 0.022) + ring(r, 0.86, 0.011);
    float mid = ring(r, 0.63, 0.018) + ring(r, 0.42, 0.014);
    float inner = ring(r, 0.22, 0.016);

    float outerRunes = smoothstep(0.45, 0.78, sin(a1 * 24.0)) * smoothstep(0.06, 0.0, abs(r - 0.895));
    float innerTicks = smoothstep(0.50, 0.82, sin(a2 * 16.0)) * smoothstep(0.055, 0.0, abs(r - 0.63));

    // Sacred Spiran octagram inlay
    float sides = 8.0;
    float pa = mod(a1 + 3.14159 / sides, 6.28318 / sides) - 3.14159 / sides;
    float pb = mod(a2 + 3.14159 / sides, 6.28318 / sides) - 3.14159 / sides;
    float starA = ring(cos(pa) * r, 0.52, 0.016) * step(r, 0.82);
    float starB = ring(cos(pb) * r, 0.52, 0.014) * step(r, 0.82);

    float sweep = 0.76 + 0.24 * sin(ang * 3.0 - uTime * 1.4);
    float coreGlow = exp(-r * r * 5.2) * (0.28 + uPulse * 0.45);
    float radialPulse = exp(-pow((r - (1.0 - uPulse) * 1.05) * 9.0, 2.0)) * uPulse * 0.95;

    float lum = (outer + mid * 0.82 + inner * 0.75 + outerRunes * 0.85 + innerTicks * 0.75 + (starA + starB) * 0.62) * sweep + coreGlow + radialPulse;
    vec3 col = mix(uColorA, uColorB, smoothstep(0.25, 0.92, r) * 0.7 + 0.15 * sin(a1 * 2.0));
    col = mix(col, vec3(1.0, 0.98, 0.92), clamp(coreGlow * 0.7 + radialPulse * 0.8, 0.0, 1.0));
    float alpha = clamp(lum * (0.58 + uPulse * 0.35), 0.0, 0.96);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * (1.22 + uPulse * 0.45), alpha);
  }
`;

const ORBIT_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ORBIT_RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uPulse;
  varying vec2 vUv;
  void main() {
    float ang = vUv.x * 6.2831853;
    float seg = smoothstep(0.32, 0.82, sin(ang * 16.0 + uTime * 0.9) * 0.5 + 0.5);
    float band = pow(sin(vUv.y * 3.14159265), 1.2);
    vec3 col = mix(uColorA, uColorB, seg * 0.7);
    float alpha = clamp((0.18 + seg * 0.36 + uPulse * 0.35) * band, 0.0, 0.85);
    gl_FragColor = vec4(col * 1.2, alpha * 0.55);
  }
`;

// ---------------------------------------------------------------------------
// Soft Volumetric Studio Backdrop Glow Halo (smoothly lerps across 4 moods)
// ---------------------------------------------------------------------------

const STUDIO_HALO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STUDIO_HALO_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uOpacity;
  uniform float uPulse;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float radial = exp(-r * r * 3.4) * (1.0 - smoothstep(0.65, 1.0, r));
    float ang = atan(vUv.y, vUv.x);
    float shimmer = 0.88 + 0.12 * sin(ang * 2.0 + uTime * 0.55);
    vec3 col = mix(uColorA, uColorB, smoothstep(-0.6, 0.75, vUv.y));
    float alpha = clamp(radial * shimmer * (uOpacity + uPulse * 0.16), 0.0, 0.65);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col * (1.05 + uPulse * 0.25), alpha);
  }
`;

// ---------------------------------------------------------------------------
// 3D Prismatic Dressphere Transformation Ribbon Vortex (1.1s, ZERO leaks!)
// ---------------------------------------------------------------------------

const DRESS_VORTEX_DURATION_SEC = 1.1;

const DRESS_SEAL_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec3 uGold;
  uniform vec3 uRose;
  uniform vec3 uCyan;
  varying vec2 vUv;

  float ring(float r, float c, float w) {
    return smoothstep(w, 0.0, abs(r - c));
  }

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float env = smoothstep(0.0, 0.14, uProgress) * (1.0 - smoothstep(0.66, 1.0, uProgress));
    if (env <= 0.002) discard;

    float ang = atan(vUv.y, vUv.x);
    float spin = ang + uTime * 2.8;
    float sector = 6.2831853 / 6.0;
    float localA = mod(spin + sector * 0.5, sector) - sector * 0.5;
    float hexEdge = ring(cos(localA) * r, 0.66, 0.022) * step(r, 0.84);
    vec2 nodePos = vec2(cos(localA), sin(localA)) * r;
    float nodeDot = smoothstep(0.10, 0.02, length(nodePos - vec2(0.76, 0.0)));
    float outer = ring(r, 0.90, 0.036) + ring(r, 0.76, 0.018) + ring(r, 0.48, 0.020);
    float waveR = clamp(uProgress * 1.18, 0.0, 1.06);
    float shock = exp(-pow((r - waveR) * 10.0, 2.0)) * (1.0 - uProgress * 0.6);

    vec3 col = mix(uGold, uRose, 0.5 + 0.5 * sin(spin * 2.0 - uTime * 3.5));
    col = mix(col, uCyan, smoothstep(0.25, 0.92, r));
    col = mix(col, vec3(1.0, 0.98, 0.94), clamp(nodeDot * 0.75 + shock * 0.7, 0.0, 1.0));
    float lum = outer * 0.9 + hexEdge * 0.85 + nodeDot * 1.4 + shock * 0.95;
    float alpha = clamp(lum * env * 0.9, 0.0, 0.95);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * 1.42, alpha);
  }
`;

const DRESS_RIBBON_VERT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float flare = 1.0 + smoothstep(0.55, 1.0, uProgress) * 0.34;
    float wave = sin(uv.x * 16.0 - uTime * 11.5) * 0.042;
    vec2 rad = normalize(vec2(pos.x, pos.z) + vec2(1e-4));
    pos.x = pos.x * flare + rad.x * wave;
    pos.z = pos.z * flare + rad.y * wave;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const DRESS_RIBBON_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float head = smoothstep(0.0, 0.36, uProgress) * 1.16;
    float tail = smoothstep(0.46, 0.98, uProgress) * 1.16 - 0.12;
    float along = smoothstep(head + 0.04, head - 0.16, vUv.x) * smoothstep(tail - 0.14, tail + 0.08, vUv.x);
    if (along <= 0.002) discard;

    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float silk = pow(clamp(edge, 0.0, 1.0), 1.3);
    float core = pow(clamp(edge, 0.0, 1.0), 4.0);

    float flow = vUv.x * 6.2831853 * 1.65 - uTime * 7.8;
    vec3 prism = 0.58 + 0.42 * cos(vec3(0.0, 2.094, 4.188) + flow);
    vec3 col = mix(uColorA, uColorB, clamp(vUv.x, 0.0, 1.0));
    col = mix(col, prism, 0.45);
    col = mix(col, vec3(1.0, 0.99, 0.96), core * 0.72);

    float fadeEnds = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.90, 1.0, vUv.x));
    float alpha = clamp((silk * 0.74 + core * 0.56) * along * fadeEnds, 0.0, 0.92);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * 1.48, alpha);
  }
`;

const DRESS_SPARKLE_VERT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  attribute vec3 aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float delay = aSeed.x * 0.24;
    float localU = clamp((uProgress - delay) / max(0.05, 1.0 - delay), 0.0, 1.0);
    float spin = aSeed.y * 6.2831853 + localU * (5.2 + aSeed.z * 3.0);
    float radius = (0.48 + aSeed.z * 0.62) * (1.0 + smoothstep(0.5, 1.0, localU) * 0.48);
    float y = 0.08 + pow(localU, 0.82) * (2.25 + aSeed.x * 0.85);
    vec3 pos = vec3(cos(spin) * radius, y, sin(spin) * radius);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float env = smoothstep(0.0, 0.16, localU) * (1.0 - smoothstep(0.62, 1.0, localU));
    float twinkle = 0.62 + 0.38 * sin(uTime * 18.0 + aSeed.y * 42.0);
    vColor = aColor;
    vAlpha = env * twinkle;
    gl_PointSize = clamp((16.0 + aSeed.z * 14.0) * (3.2 / max(1.0, -mvPos.z)) * (0.6 + 0.5 * env), 2.0, 26.0);
  }
`;

const DRESS_SPARKLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float star = exp(-r * r * 5.2) + exp(-abs(p.x) * 10.0 - abs(p.y) * 2.2) * 0.45 + exp(-abs(p.y) * 10.0 - abs(p.x) * 2.2) * 0.45;
    vec3 col = mix(vColor, vec3(1.0, 0.99, 0.96), clamp(star * 0.55, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.4, clamp(star * vAlpha * 0.85, 0.0, 0.96));
  }
`;

function createDressHelixGeometry(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  turns: number,
  ribbonWidth: number,
  phaseOffset: number,
  segments = 60,
): BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = phaseOffset + t * turns * Math.PI * 2;
    const waist = 1.0 - 0.14 * Math.sin(t * Math.PI);
    const r = (radiusBottom + (radiusTop - radiusBottom) * t) * waist;
    const y = 0.06 + t * height;
    const taper = Math.sin(t * Math.PI);
    const halfW = ribbonWidth * (0.28 + 0.72 * taper) * 0.5;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const vBase = i * 6;
    positions[vBase] = cosA * (r - halfW * 0.24);
    positions[vBase + 1] = y - halfW;
    positions[vBase + 2] = sinA * (r - halfW * 0.24);
    positions[vBase + 3] = cosA * (r + halfW * 0.24);
    positions[vBase + 4] = y + halfW;
    positions[vBase + 5] = sinA * (r + halfW * 0.24);

    const uvBase = i * 4;
    uvs[uvBase] = t;
    uvs[uvBase + 1] = 0;
    uvs[uvBase + 2] = t;
    uvs[uvBase + 3] = 1;

    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

interface ActiveDressVortex {
  readonly group: Group;
  readonly ribbonPivot: Group;
  readonly crownRing: Mesh;
  readonly geometries: BufferGeometry[];
  readonly materials: ShaderMaterial[];
  readonly height: number;
  readonly duration: number;
  age: number;
}

// ---------------------------------------------------------------------------
// 4 Live 3D Studio Lighting Moods (smoothly lerped across all 16 specimens)
// ---------------------------------------------------------------------------

interface LightingMoodTargets {
  readonly skyPreset: SpiraSkyPreset;
  readonly fogHex: number;
  readonly keyHex: number;
  readonly keyIntensity: number;
  readonly rimHex: number;
  readonly rimIntensity: number;
  readonly counterRimHex: number;
  readonly counterRimIntensity: number;
  readonly fillHex: number;
  readonly fillIntensity: number;
  readonly hemiSkyHex: number;
  readonly hemiGroundHex: number;
  readonly hemiIntensity: number;
  readonly pedestalHex: number;
  readonly pedestalIntensity: number;
  readonly runeAHex: number;
  readonly runeBHex: number;
  readonly haloAHex: number;
  readonly haloBHex: number;
  readonly haloOpacity: number;
}

function resolveLightingMoodTargets(
  mood: BestiaryLightingMood,
  spec: BestiarySpecimen,
  dressOption: BestiaryDressphereOption | null,
): LightingMoodTargets {
  const accentA = dressOption?.accentHex ?? spec.accentHex;
  const accentB = dressOption?.secondaryHex ?? spec.secondaryHex;

  if (mood === 'zanarkand') {
    return {
      skyPreset: 'zanarkand-twilight',
      fogHex: 0x22163b,
      keyHex: 0xffc67c,
      keyIntensity: 2.72,
      rimHex: 0xff823e,
      rimIntensity: 2.18,
      counterRimHex: 0x8cc2ff,
      counterRimIntensity: 0.96,
      fillHex: 0x9c7ae4,
      fillIntensity: 0.86,
      hemiSkyHex: 0xc292e6,
      hemiGroundHex: 0x361c14,
      hemiIntensity: 0.64,
      pedestalHex: 0xff9a48,
      pedestalIntensity: 2.15,
      runeAHex: 0xffb85c,
      runeBHex: 0xb982ff,
      haloAHex: 0xff9a4c,
      haloBHex: 0x7e4cc8,
      haloOpacity: 0.46,
    };
  }

  if (mood === 'macalania') {
    return {
      skyPreset: 'macalania-aurora',
      fogHex: 0x081e3b,
      keyHex: 0xcdf4ff,
      keyIntensity: 2.52,
      rimHex: 0x56f8c8,
      rimIntensity: 2.16,
      counterRimHex: 0xffd28c,
      counterRimIntensity: 0.84,
      fillHex: 0x5eb4ff,
      fillIntensity: 0.80,
      hemiSkyHex: 0x7ce6ff,
      hemiGroundHex: 0x0d2640,
      hemiIntensity: 0.66,
      pedestalHex: 0x5cf2d8,
      pedestalIntensity: 2.10,
      runeAHex: 0x5ceeff,
      runeBHex: 0x68f7be,
      haloAHex: 0x4ee6d4,
      haloBHex: 0x2462b8,
      haloOpacity: 0.44,
    };
  }

  if (mood === 'kilika') {
    return {
      skyPreset: 'zanarkand-twilight',
      fogHex: 0x0f1b38,
      keyHex: 0xe4ecff,
      keyIntensity: 2.56,
      rimHex: 0x6ef4e2,
      rimIntensity: 2.08,
      counterRimHex: 0xffb862,
      counterRimIntensity: 1.04,
      fillHex: 0xffc070,
      fillIntensity: 0.88,
      hemiSkyHex: 0x98c4e8,
      hemiGroundHex: 0x281e28,
      hemiIntensity: 0.64,
      pedestalHex: 0xffe084,
      pedestalIntensity: 2.15,
      runeAHex: 0x6ef0de,
      runeBHex: 0xffda78,
      haloAHex: 0x6ef2e0,
      haloBHex: 0xffc86b,
      haloOpacity: 0.46,
    };
  }

  // Default: 'studio' — Museum-Grade 2026 Spira Crystal Studio (high-contrast warm-white key + gilded rim + cool crystal bounce)
  const goldRim = new Color(0xffd87c).lerp(new Color(accentA), 0.30).getHex();
  const coolCounter = new Color(0x78d8ff).lerp(new Color(accentB), 0.32).getHex();
  const crystalFill = new Color(0x8cdbff).lerp(new Color(accentB), 0.28).getHex();
  return {
    skyPreset: spec.skyPreset,
    fogHex: SPIRA_SKY_THEMES[spec.skyPreset].mid,
    keyHex: 0xfff8ee,
    keyIntensity: 2.62,
    rimHex: goldRim,
    rimIntensity: 1.98,
    counterRimHex: coolCounter,
    counterRimIntensity: 0.94,
    fillHex: crystalFill,
    fillIntensity: 0.76,
    hemiSkyHex: 0xbbe2ff,
    hemiGroundHex: 0x151e34,
    hemiIntensity: 0.64,
    pedestalHex: accentA,
    pedestalIntensity: 1.80,
    runeAHex: accentA,
    runeBHex: accentB,
    haloAHex: accentA,
    haloBHex: 0xffde96,
    haloOpacity: 0.32,
  };
}

interface LoadedSpecimenRig {
  readonly specimen: BestiarySpecimen;
  readonly root: Group;
  readonly yawGroup: Group;
  readonly mixer: AnimationMixer | null;
  readonly clips: Map<string, AnimationClip>;
  readonly actions: Map<string, AnimationAction>;
  readonly materials: Array<{ dispose(): void }>;
  currentAction: AnimationAction | null;
  currentClipName: string | null;
  attackVariant: number;
  victoryMode: boolean;
  appearAge: number;
  readonly baseLiftY: number;
}

function isEmbeddedWeaponMesh(mesh: Mesh): boolean {
  if ((mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) return false;
  let cur: Object3D | null = mesh;
  while (cur) {
    if (/(?:^|_)w\d{3}(?:_|$)|weapon/i.test(cur.name || '')) return true;
    cur = cur.parent;
  }
  return false;
}

function disposeObjectTree(root: Object3D, extraMaterials?: ReadonlyArray<{ dispose(): void }>): void {
  disposeSkeletonsUnder(root);
  const geometries = new Set<{ dispose(): void }>();
  const materials = new Set<{ dispose(): void }>();
  const textures = new Set<{ dispose(): void }>();
  const collectTextures = (mat: unknown): void => {
    const std = mat as Partial<MeshStandardMaterial> | null;
    if (!std) return;
    for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap, std.aoMap, std.alphaMap]) {
      if (tex && typeof tex.dispose === 'function') textures.add(tex);
    }
  };
  if (extraMaterials) {
    for (const m of extraMaterials) {
      materials.add(m);
      collectTextures(m);
    }
  }
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m) {
        materials.add(m);
        collectTextures(m);
      }
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of textures) t.dispose();
  root.removeFromParent();
}

export interface BestiaryLoadCallbacks {
  readonly onLoadingChange?: (loading: boolean, specimenId: string) => void;
  readonly onAnimChange?: (kind: BestiaryAnimKind, clipName: string | null) => void;
  readonly onDressphereChange?: (folder: ShippedYrpDressFolder | null) => void;
  readonly onLightingMoodChange?: (mood: BestiaryLightingMood) => void;
  readonly onError?: (specimenId: string) => void;
}

export class SpiraBestiaryBackdrop {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(35, 16 / 9, 0.1, 260);

  private readonly loader = new GLTFLoader();
  private readonly studioEnv = new SpiraStudioEnv('studio');
  private readonly sky: SpiraSkyDomeHandle;
  private readonly pyreflies: SpiraPyreflies;
  private readonly glyphs = new SpiraFaythGlyphs();
  private readonly contactShadows = new SpiraContactShadows(0.015, 0.62);

  private readonly pedestalGroup = new Group();
  private readonly runeMat: ShaderMaterial;
  private readonly backdropHaloMesh: Mesh;
  private readonly backdropHaloMat: ShaderMaterial;
  private readonly orbitRings: Array<{ mesh: Mesh; mat: ShaderMaterial; speedZ: number }> = [];
  private readonly pedestalUpLight: PointLight;
  private readonly keyLight: DirectionalLight;
  private readonly rimLight: DirectionalLight;
  private readonly counterRimLight: DirectionalLight;
  private readonly fillLight: DirectionalLight;
  private readonly hemiLight: HemisphereLight;
  private readonly specimenMount = new Group();

  private readonly ownedGeometries: Array<{ dispose(): void }> = [];
  private readonly ownedMaterials: Array<{ dispose(): void }> = [];

  private readonly bgColor = new Color(0x09162d);
  private readonly targetBg = new Color(0x09162d);
  private readonly accentA = new Color(0x62f0ff);
  private readonly targetAccentA = new Color(0x62f0ff);
  private readonly accentB = new Color(0xffe28a);
  private readonly targetAccentB = new Color(0xffe28a);
  private readonly targetKeyColor = new Color(0xfff8ee);
  private readonly targetRimColor = new Color(0xffd87c);
  private readonly targetCounterRimColor = new Color(0x78d8ff);
  private readonly targetFillColor = new Color(0x8cdbff);
  private readonly targetHemiSkyColor = new Color(0xbbe2ff);
  private readonly targetHemiGroundColor = new Color(0x151e34);
  private readonly targetPedestalColor = new Color(0x62f0ff);
  private readonly haloColorA = new Color(0x62f0ff);
  private readonly targetHaloColorA = new Color(0x62f0ff);
  private readonly haloColorB = new Color(0xffde96);
  private readonly targetHaloColorB = new Color(0xffde96);
  private targetKeyIntensity = 2.62;
  private targetRimIntensity = 1.98;
  private targetCounterRimIntensity = 0.94;
  private targetFillIntensity = 0.76;
  private targetHemiIntensity = 0.64;
  private targetPedestalIntensity = 1.80;
  private haloOpacity = 0.32;
  private targetHaloOpacity = 0.32;
  private readonly lookTarget = new Vector3(0, 1.38, 0);

  private targetSkyPreset: SpiraSkyPreset = 'gagazet-squall';
  private currentLightingMood: BestiaryLightingMood = 'studio';
  private activeDressFolder: ShippedYrpDressFolder | null = null;
  private activeDressVortex: ActiveDressVortex | null = null;
  private activeRig: LoadedSpecimenRig | null = null;
  private currentSpecimen: BestiarySpecimen = getBestiarySpecimen('seymour-flux');
  private activeAnim: BestiaryAnimKind = 'idle';
  private loadToken = 0;
  private loading = false;
  private readonly lowEffects: boolean;

  // Smooth turntable orbit & zoom camera state
  private orbitYaw = 0.24;
  private targetOrbitYaw = 0.24;
  private orbitPitch = 0.14;
  private targetOrbitPitch = 0.14;
  private zoomDist = 5.45;
  private targetZoomDist = 5.45;
  private autoRotate = true;
  private dragging = false;

  private pulse = 0.85;
  private vortexEnergy = 0.6;
  private clock = 0;
  private disposed = false;
  private readonly callbacks: BestiaryLoadCallbacks;

  constructor(
    initialSpecimenId = 'seymour-flux',
    lowEffects = false,
    callbacks: BestiaryLoadCallbacks = {},
  ) {
    this.lowEffects = lowEffects;
    this.callbacks = callbacks;
    const initial = getBestiarySpecimen(initialSpecimenId);
    this.currentSpecimen = initial;
    this.activeDressFolder = initial.dresspheres?.[0]?.folder ?? null;
    this.targetOrbitYaw = initial.initialYaw;
    this.orbitYaw = initial.initialYaw;
    this.targetZoomDist = initial.defaultZoom;
    this.zoomDist = initial.defaultZoom;

    const moodInit = resolveLightingMoodTargets(this.currentLightingMood, initial, initial.dresspheres?.[0] ?? null);
    this.targetSkyPreset = moodInit.skyPreset;
    this.bgColor.setHex(moodInit.fogHex);
    this.targetBg.setHex(moodInit.fogHex);
    this.accentA.setHex(moodInit.runeAHex);
    this.targetAccentA.setHex(moodInit.runeAHex);
    this.accentB.setHex(moodInit.runeBHex);
    this.targetAccentB.setHex(moodInit.runeBHex);
    this.haloColorA.setHex(moodInit.haloAHex);
    this.targetHaloColorA.setHex(moodInit.haloAHex);
    this.haloColorB.setHex(moodInit.haloBHex);
    this.targetHaloColorB.setHex(moodInit.haloBHex);
    this.haloOpacity = moodInit.haloOpacity;
    this.targetHaloOpacity = moodInit.haloOpacity;

    this.scene.background = this.bgColor;
    this.scene.fog = new Fog(this.bgColor, 16, 86);

    // 1. Animated Spira Sky Dome + Lazy Studio PMREM IBL + PCFShadowMap Verification
    this.sky = createSpiraSkyDome(moodInit.skyPreset, 150);
    const origSkyRender = this.sky.mesh.onBeforeRender;
    this.sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
      origSkyRender.call(this.sky.mesh, renderer, scene, camera, geometry, material, batch);
      if (!renderer.shadowMap.enabled || renderer.shadowMap.type !== PCFShadowMap) {
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = PCFShadowMap;
      }
      if (!this.studioEnv.ready) this.studioEnv.build(renderer, scene, camera);
    };
    this.scene.add(this.sky.mesh);

    // 2. Museum-Grade 2026 4-Point Studio Lighting (Key + Colored Rim + Counter-Rim + Soft Bounce) & 2048x2048 Soft Shadows
    this.keyLight = new DirectionalLight(moodInit.keyHex, moodInit.keyIntensity);
    this.keyLight.position.set(3.6, 7.2, 4.8);
    this.keyLight.target.position.set(0, 1.25, 0);
    this.keyLight.castShadow = true;
    const shadowSize = lowEffects ? 1024 : 2048;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 1.5;
    this.keyLight.shadow.camera.far = 18.5;
    this.keyLight.shadow.camera.left = -3.1;
    this.keyLight.shadow.camera.right = 3.1;
    this.keyLight.shadow.camera.top = 3.5;
    this.keyLight.shadow.camera.bottom = -2.2;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.radius = 2.8;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    this.rimLight = new DirectionalLight(moodInit.rimHex, moodInit.rimIntensity);
    this.rimLight.position.set(-4.6, 4.6, -4.6);
    this.rimLight.target.position.set(0, 1.35, 0);

    this.counterRimLight = new DirectionalLight(moodInit.counterRimHex, moodInit.counterRimIntensity);
    this.counterRimLight.position.set(4.8, 3.8, -4.2);
    this.counterRimLight.target.position.set(0, 1.35, 0);

    this.fillLight = new DirectionalLight(moodInit.fillHex, moodInit.fillIntensity);
    this.fillLight.position.set(-4.2, 2.4, 4.2);
    this.fillLight.target.position.set(0, 1.2, 0);

    this.hemiLight = new HemisphereLight(moodInit.hemiSkyHex, moodInit.hemiGroundHex, moodInit.hemiIntensity);

    this.pedestalUpLight = new PointLight(moodInit.pedestalHex, moodInit.pedestalIntensity, 7.5, 1.5);
    this.pedestalUpLight.position.set(0, 0.42, 0.45);

    this.applyLightingTargets();
    this.scene.add(
      this.keyLight,
      this.keyLight.target,
      this.rimLight,
      this.rimLight.target,
      this.counterRimLight,
      this.counterRimLight.target,
      this.fillLight,
      this.fillLight.target,
      this.hemiLight,
      this.pedestalUpLight,
    );

    // 2b. Soft Studio Backdrop Glow Halo (subtly frames silhouette and lerps cleanly across 4 moods)
    const haloGeo = new PlaneGeometry(8.6, 8.6);
    this.backdropHaloMat = new ShaderMaterial({
      vertexShader: STUDIO_HALO_VERT,
      fragmentShader: STUDIO_HALO_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: this.haloColorA.clone() },
        uColorB: { value: this.haloColorB.clone() },
        uOpacity: { value: this.haloOpacity },
        uPulse: { value: this.pulse },
      },
    });
    this.backdropHaloMesh = new Mesh(haloGeo, this.backdropHaloMat);
    this.backdropHaloMesh.position.set(0, 1.8, -5.2);
    this.backdropHaloMesh.renderOrder = 1;
    this.ownedGeometries.push(haloGeo);
    this.ownedMaterials.push(this.backdropHaloMat);
    this.scene.add(this.backdropHaloMesh);

    // 3. Glowing Fayth Astrolabe Turntable Pedestal (real shadow receiver + GLSL rune inlay)
    this.pedestalGroup.name = 'spira-bestiary:pedestal';
    const topPlinthGeo = new CylinderGeometry(2.04, 2.18, 0.16, 64);
    const topPlinthMat = new MeshStandardMaterial({
      color: 0x0e172a,
      roughness: 0.34,
      metalness: 0.52,
      envMapIntensity: 0.88,
    });
    const topPlinth = new Mesh(topPlinthGeo, topPlinthMat);
    topPlinth.position.y = -0.08;
    topPlinth.receiveShadow = true;
    topPlinth.castShadow = false;

    const basePlinthGeo = new CylinderGeometry(2.26, 2.54, 0.24, 64);
    const basePlinthMat = new MeshStandardMaterial({
      color: 0x091020,
      roughness: 0.46,
      metalness: 0.64,
      envMapIntensity: 0.82,
    });
    const basePlinth = new Mesh(basePlinthGeo, basePlinthMat);
    basePlinth.position.y = -0.28;
    basePlinth.receiveShadow = true;

    const rimTorusGeo = new TorusGeometry(2.06, 0.032, 12, 96);
    const rimTorusMat = new MeshStandardMaterial({
      color: 0xe8c574,
      emissive: 0x4e3b12,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.08,
    });
    const rimTorus = new Mesh(rimTorusGeo, rimTorusMat);
    rimTorus.rotation.x = Math.PI / 2;
    rimTorus.position.y = -0.008;
    rimTorus.receiveShadow = true;

    const runeGeo = new PlaneGeometry(4.02, 4.02);
    this.runeMat = new ShaderMaterial({
      vertexShader: PEDESTAL_RUNE_VERT,
      fragmentShader: PEDESTAL_RUNE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: this.accentA.clone() },
        uColorB: { value: this.accentB.clone() },
        uPulse: { value: this.pulse },
      },
    });
    const runeDisc = new Mesh(runeGeo, this.runeMat);
    runeDisc.rotation.x = -Math.PI / 2;
    runeDisc.position.y = 0.011;
    runeDisc.renderOrder = 3;

    this.ownedGeometries.push(topPlinthGeo, basePlinthGeo, rimTorusGeo, runeGeo);
    this.ownedMaterials.push(topPlinthMat, basePlinthMat, rimTorusMat, this.runeMat);
    this.pedestalGroup.add(topPlinth, basePlinth, rimTorus, runeDisc);

    // Outer flat Astrolabe orbital rings framing the pedestal base cleanly (y <= 0.14, zero tilt, in-plane Z spin only)
    // so orbital light rings NEVER cross in front of any hero, boss, or Dressphere at any orbit angle.
    const ringSpecs = [
      { radius: 2.36, tube: 0.016, y: -0.02, speedZ: 0.22 },
      { radius: 2.72, tube: 0.013, y: 0.06, speedZ: -0.15 },
    ];
    for (const rs of ringSpecs) {
      const geo = new TorusGeometry(rs.radius, rs.tube, 8, lowEffects ? 56 : 96);
      const mat = new ShaderMaterial({
        vertexShader: ORBIT_RING_VERT,
        fragmentShader: ORBIT_RING_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: this.accentA.clone() },
          uColorB: { value: this.accentB.clone() },
          uPulse: { value: this.pulse },
        },
      });
      const mesh = new Mesh(geo, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.y = 0;
      mesh.position.y = rs.y;
      this.ownedGeometries.push(geo);
      this.ownedMaterials.push(mat);
      this.pedestalGroup.add(mesh);
      this.orbitRings.push({ mesh, mat, speedZ: rs.speedZ });
    }

    this.scene.add(this.pedestalGroup);

    // 4. Specimen mount, soft grounded shadows, Fayth magic glyphs & rising spirit motes
    this.specimenMount.name = 'spira-bestiary:specimen-mount';
    this.scene.add(this.specimenMount, this.contactShadows.group, this.glyphs.group);

    this.pyreflies = new SpiraPyreflies({
      theme: 'title',
      count: lowEffects ? 60 : 145,
      radius: 5.4,
      height: 6.2,
      minY: -0.15,
      center: [0, 0, 0],
      sizeScale: 1.05,
    });
    this.scene.add(this.pyreflies.points);

    this.syncCameraPosition();
    void this.selectSpecimen(initial.id);
  }

  get specimen(): BestiarySpecimen {
    return this.currentSpecimen;
  }

  get isLoading(): boolean {
    return this.loading;
  }

  get animationKind(): BestiaryAnimKind {
    return this.activeAnim;
  }

  get isAutoRotating(): boolean {
    return this.autoRotate;
  }

  get activeClipName(): string | null {
    return this.activeRig?.currentClipName ?? null;
  }

  get lightingMood(): BestiaryLightingMood {
    return this.currentLightingMood;
  }

  get activeDressphereFolder(): ShippedYrpDressFolder | null {
    return this.activeDressFolder;
  }

  /** Switch the live 3D studio lighting mood smoothly across all 16 Bestiary specimens. */
  setLightingMood(mood: BestiaryLightingMood): void {
    if (this.disposed) return;
    this.currentLightingMood = mood;
    this.applyLightingTargets();
    this.pulse = Math.max(this.pulse, 0.58);
    this.callbacks.onLightingMoodChange?.(mood);
  }

  private resolveActiveDressOption(): BestiaryDressphereOption | null {
    if (!this.activeDressFolder || !this.currentSpecimen.dresspheres) return null;
    return this.currentSpecimen.dresspheres.find((d) => d.folder === this.activeDressFolder) ?? null;
  }

  private applyLightingTargets(): void {
    const t = resolveLightingMoodTargets(
      this.currentLightingMood,
      this.currentSpecimen,
      this.resolveActiveDressOption(),
    );
    this.targetSkyPreset = t.skyPreset;
    this.targetBg.setHex(t.fogHex);
    this.targetKeyColor.setHex(t.keyHex);
    this.targetKeyIntensity = t.keyIntensity;
    this.targetRimColor.setHex(t.rimHex);
    this.targetRimIntensity = t.rimIntensity;
    this.targetCounterRimColor.setHex(t.counterRimHex);
    this.targetCounterRimIntensity = t.counterRimIntensity;
    this.targetFillColor.setHex(t.fillHex);
    this.targetFillIntensity = t.fillIntensity;
    this.targetHemiSkyColor.setHex(t.hemiSkyHex);
    this.targetHemiGroundColor.setHex(t.hemiGroundHex);
    this.targetHemiIntensity = t.hemiIntensity;
    this.targetPedestalColor.setHex(t.pedestalHex);
    this.targetPedestalIntensity = t.pedestalIntensity;
    this.targetAccentA.setHex(t.runeAHex);
    this.targetAccentB.setHex(t.runeBHex);
    this.targetHaloColorA.setHex(t.haloAHex);
    this.targetHaloColorB.setHex(t.haloBHex);
    this.targetHaloOpacity = t.haloOpacity;
  }

  /**
   * Live FFX-2 Dressphere swap on the active Gullwings specimen:
   *  1. Validates `folder` strictly against `YRP_SHIPPED_DRESS_FOLDERS` (zero CDN 404s!)
   *  2. Triggers a 1.1s 3D Prismatic Dressphere Transformation Ribbon Vortex + `'dressphere-swap'` SFX
   *  3. Streams `models-exp/yrp/dress/<folder>/anims.glb`, applies matte-filmic PBR, grounds/scales
   *     consistently on the turntable, and plays a celebratory pose settling smoothly into idle.
   */
  async setDressphere(folder: string): Promise<void> {
    if (this.disposed) return;
    if (!isShippedYrpDressFolder(folder)) return;
    const spec = this.currentSpecimen;
    const dressOption = spec.dresspheres?.find((d) => d.folder === folder);
    if (!dressOption) return;

    const token = ++this.loadToken;
    this.activeDressFolder = dressOption.folder;
    this.activeAnim = 'victory';
    this.applyLightingTargets();
    this.pulse = 1.0;
    this.vortexEnergy = 1.0;
    this.loading = true;
    this.callbacks.onDressphereChange?.(dressOption.folder);
    this.callbacks.onLoadingChange?.(true, spec.id);

    audio.playSfx('dressphere-swap');
    this.spawnDressphereVortex(spec.displayHeight);
    this.glyphs.spawnCastGlyph([0, 0.02, 0], 'gullwings', 0.96, 1.15);

    const base = spiraBaseUrl();
    const rel = `models-exp/yrp/dress/${dressOption.folder}/anims.glb`;
    const bytes = await fetchGlb(`${base}${rel}`);
    if (!bytes || this.disposed || token !== this.loadToken) {
      if (token === this.loadToken && !this.disposed) {
        this.loading = false;
        this.callbacks.onLoadingChange?.(false, spec.id);
      }
      return;
    }

    let parsed: { scene: Object3D; animations: AnimationClip[] } | null = null;
    try {
      const gltf = await this.loader.parseAsync(bytes, '');
      parsed = { scene: gltf.scene, animations: gltf.animations };
    } catch (err) {
      console.warn(`[spira-bestiary] failed to parse dressphere ${rel}:`, err);
    }

    if (this.disposed || token !== this.loadToken) {
      if (parsed) disposeObjectTree(parsed.scene);
      return;
    }

    if (!parsed) {
      this.loading = false;
      this.callbacks.onLoadingChange?.(false, spec.id);
      this.callbacks.onError?.(spec.id);
      return;
    }

    this.clearActiveRig();
    const rig = this.buildSpecimenRig(spec, parsed.scene, parsed.animations, null);
    this.activeRig = rig;
    this.specimenMount.add(rig.root);
    this.loading = false;
    this.pulse = 1.0;
    this.callbacks.onLoadingChange?.(false, spec.id);

    // Strike celebratory Dressphere swap pose (WIN_00) that transitions gracefully into idle
    const celebrateClip = this.resolveClipName(rig, spec.clips.victory);
    if (celebrateClip && rig.mixer) {
      rig.victoryMode = false;
      this.activeAnim = 'victory';
      this.playRigClip(rig, celebrateClip, false, 0.14);
      this.callbacks.onAnimChange?.('victory', rig.currentClipName);
    } else {
      this.activeAnim = 'idle';
      this.callbacks.onAnimChange?.('idle', rig.currentClipName);
    }
  }

  /** Stream and showcase a specimen by id (cancels any stale in-flight load cleanly). */
  async selectSpecimen(id: string): Promise<void> {
    if (this.disposed) return;
    const spec = getBestiarySpecimen(id);
    const token = ++this.loadToken;
    this.currentSpecimen = spec;
    this.activeDressFolder = spec.dresspheres?.[0]?.folder ?? null;
    this.activeAnim = 'idle';
    this.applyLightingTargets();
    this.targetOrbitYaw = spec.initialYaw;
    this.targetOrbitPitch = 0.14;
    this.targetZoomDist = spec.defaultZoom;
    this.pulse = 1.0;
    this.vortexEnergy = 1.0;
    this.loading = true;
    this.callbacks.onDressphereChange?.(this.activeDressFolder);
    this.callbacks.onLoadingChange?.(true, spec.id);
    this.callbacks.onAnimChange?.('idle', null);

    // Clear any previous specimen & active transformation vortex cleanly before summoning the new specimen
    this.clearDressVortex();
    this.clearActiveRig();
    this.glyphs.spawnCastGlyph([0, 0.02, 0], spec.glyphSchool, 0.82, 0.95);

    const base = spiraBaseUrl();
    const parseUrl = async (rel: string): Promise<{ scene: Object3D; animations: AnimationClip[] } | null> => {
      const bytes = await fetchGlb(`${base}${rel}`);
      if (!bytes || this.disposed || token !== this.loadToken) return null;
      try {
        const gltf = await this.loader.parseAsync(bytes, '');
        return { scene: gltf.scene, animations: gltf.animations };
      } catch (err) {
        console.warn(`[spira-bestiary] failed to parse ${rel}:`, err);
        return null;
      }
    };

    const weaponSpec = spec.heroWeaponId ? SPIRA_HD_WEAPONS[spec.heroWeaponId] : null;
    const [bodyPrimary, weaponParsed] = await Promise.all([
      parseUrl(spec.glbPath),
      weaponSpec ? parseUrl(`models-exp/spira-hd/${weaponSpec.file}`) : Promise.resolve(null),
    ]);

    if (this.disposed || token !== this.loadToken) {
      if (bodyPrimary) disposeObjectTree(bodyPrimary.scene);
      if (weaponParsed) disposeObjectTree(weaponParsed.scene);
      return;
    }

    let bodyParsed = bodyPrimary;
    if (!bodyParsed && spec.fallbackGlbPath) {
      bodyParsed = await parseUrl(spec.fallbackGlbPath);
      if (this.disposed || token !== this.loadToken) {
        if (bodyParsed) disposeObjectTree(bodyParsed.scene);
        if (weaponParsed) disposeObjectTree(weaponParsed.scene);
        return;
      }
    }

    if (!bodyParsed) {
      if (weaponParsed) disposeObjectTree(weaponParsed.scene);
      this.loading = false;
      this.callbacks.onLoadingChange?.(false, spec.id);
      this.callbacks.onError?.(spec.id);
      return;
    }

    const rig = this.buildSpecimenRig(spec, bodyParsed.scene, bodyParsed.animations, weaponParsed?.scene ?? null);
    this.activeRig = rig;
    this.specimenMount.add(rig.root);
    this.loading = false;
    this.pulse = 1.0;
    this.callbacks.onLoadingChange?.(false, spec.id);
    this.callbacks.onAnimChange?.('idle', rig.currentClipName);
  }

  private buildSpecimenRig(
    spec: BestiarySpecimen,
    bodyScene: Object3D,
    animations: readonly AnimationClip[],
    weaponScene: Object3D | null,
  ): LoadedSpecimenRig {
    const materials: Array<{ dispose(): void }> = [];
    const role: 'hero' | 'boss' = spec.category === 'boss' ? 'boss' : 'hero';

    const prepTree = (
      tree: Object3D,
      isWeapon: boolean,
      isBrotherhood: boolean,
      isPlushWeapon = false,
      detectEmbeddedWeapons = false,
    ): void => {
      tree.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        // Hide unkeyed FFX cloth-sim ribbon strips (e.g. Rikku's `cloth_ribbon1`)
        if (rawMats.every((m) => /cloth_ribbon/i.test(m?.name || ''))) {
          mesh.visible = false;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          return;
        }
        const meshIsWeapon = isWeapon || (detectEmbeddedWeapons && isEmbeddedWeaponMesh(mesh));
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloned = rawMats.map((m) => {
          const cm = m.clone();
          const std = cm as MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            const hasAuthoredPbr = Boolean(std.normalMap || std.roughnessMap || std.metalnessMap || std.emissiveMap);
            const isWeaponClothTrim = meshIsWeapon && /cloth|tassel/i.test(std.name || '');
            std.side = DoubleSide;
            if (std.map) std.map.anisotropy = 8;
            if (std.normalMap) std.normalMap.anisotropy = 8;
            if (std.roughnessMap) std.roughnessMap.anisotropy = 8;
            if (std.metalnessMap) std.metalnessMap.anisotropy = 8;
            if (std.emissiveMap) std.emissiveMap.anisotropy = 8;
            if (hasAuthoredPbr) {
              if (std.emissiveMap) {
                std.emissive.setRGB(1, 1, 1);
                std.emissiveIntensity = Math.max(
                  std.emissiveIntensity || 1.0,
                  meshIsWeapon && !isPlushWeapon && !isWeaponClothTrim ? (isBrotherhood ? 1.50 : 1.40) : 1.15,
                );
              }
            } else {
              const isYrpBody = detectEmbeddedWeapons && !meshIsWeapon;
              std.roughness = meshIsWeapon && !isPlushWeapon && !isWeaponClothTrim
                ? Math.min(0.38, Math.max(0.20, std.roughness || 0.28))
                : isYrpBody
                  ? Math.max(0.90, std.roughness || 0.94)
                  : Math.max(0.88, std.roughness || 0.92);
              std.metalness = meshIsWeapon && !isPlushWeapon && !isWeaponClothTrim
                ? Math.max(0.68, std.metalness || 0.76)
                : isYrpBody
                  ? 0.0
                  : (std.metalness >= 0.45 ? std.metalness : 0.0);
              if (std.map) {
                const lift = isYrpBody ? 0.055 : 0.12;
                std.emissive.setRGB(lift, lift, lift);
                std.emissiveMap = std.map;
                std.emissiveIntensity = 1.0;
              }
            }
            if (isBrotherhood && !isWeaponClothTrim && !std.roughnessMap) {
              std.roughness = Math.min(std.roughness, 0.26);
            }
            const skinBoost = !meshIsWeapon && /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
            const surface: SpiraMaterialSurface | undefined = meshIsWeapon
              ? (isPlushWeapon || isWeaponClothTrim ? 'cloth' : 'weapon')
              : (detectEmbeddedWeapons && !skinBoost && /cloth|alpha|double/i.test(std.name || '') ? 'cloth' : undefined);
            patchSpiraPbr(std, { biome: 'studio', role, ...(surface ? { surface } : {}), skinBoost, hasAuthoredPbr });
            if (isBrotherhood && !isWeaponClothTrim) patchBrotherhoodWater(std);
            materials.push(std);
          } else {
            materials.push(cm);
          }
          return cm;
        });
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]!;
      });
    };

    prepTree(bodyScene, false, false, false, spec.embeddedWeapons === true);

    const clips = new Map<string, AnimationClip>();
    const actions = new Map<string, AnimationAction>();
    let mixer: AnimationMixer | null = null;
    if (animations.length > 0) {
      mixer = new AnimationMixer(bodyScene);
      for (const c of animations) clips.set(c.name, c);
    }

    const root = new Group();
    root.name = `spira-bestiary:${spec.id}`;
    const yawGroup = new Group();
    const fitGroup = new Group();

    const rig: LoadedSpecimenRig = {
      specimen: spec,
      root,
      yawGroup,
      mixer,
      clips,
      actions,
      materials,
      currentAction: null,
      currentClipName: null,
      attackVariant: 0,
      victoryMode: false,
      appearAge: 0,
      baseLiftY: spec.liftY ?? 0,
    };

    // Start idle pose BEFORE measuring posed skin bounds!
    if (mixer) {
      const idleClip = this.resolveClipName(rig, spec.clips.idle);
      if (idleClip) {
        this.playRigClip(rig, idleClip, true, 0);
        mixer.update(0.08);
      }
      mixer.addEventListener('finished', () => {
        if (this.disposed || this.activeRig !== rig) return;
        if (rig.victoryMode && spec.clips.victoryLoop) {
          const vLoop = this.resolveClipName(rig, spec.clips.victoryLoop);
          if (vLoop && rig.currentClipName !== vLoop) {
            this.playRigClip(rig, vLoop, true, 0.18);
            this.callbacks.onAnimChange?.('victory', vLoop);
            return;
          }
        }
        rig.victoryMode = false;
        this.activeAnim = 'idle';
        const backIdle = this.resolveClipName(rig, spec.clips.idle);
        if (backIdle) this.playRigClip(rig, backIdle, true, 0.24);
        this.callbacks.onAnimChange?.('idle', rig.currentClipName);
      });
    }

    // Exact posed-skin auto-centering & foot grounding on y = 0 BEFORE weapon attachment (exclude embedded weapons while measuring body height)
    const hiddenWeapons: Mesh[] = [];
    if (spec.embeddedWeapons) {
      bodyScene.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh && mesh.visible && isEmbeddedWeaponMesh(mesh)) {
          mesh.visible = false;
          hiddenWeapons.push(mesh);
        }
      });
    }
    const box = computePosedBox(bodyScene);
    for (const wm of hiddenWeapons) wm.visible = true;
    if (!box.isEmpty()) {
      const size = box.getSize(new Vector3());
      const center = box.getCenter(new Vector3());
      const effectiveSpan = Math.max(size.y, size.x * 0.5, size.z * 0.5, 0.1);
      const scale = spec.displayHeight / effectiveSpan;
      bodyScene.position.set(-center.x, -box.min.y, -center.z);
      fitGroup.scale.setScalar(scale);
    }

    // Attach authentic FFX HD hand weapon onto Guardian skeleton hand bone
    if (weaponScene && spec.heroWeaponId) {
      const weaponSpec = SPIRA_HD_WEAPONS[spec.heroWeaponId];
      prepTree(weaponScene, true, spec.heroWeaponId === 'tidus', spec.heroWeaponId === 'lulu');
      const bone = bodyScene.getObjectByName(weaponSpec.attachNode);
      if (bone) {
        weaponScene.quaternion.set(weaponSpec.quat[0], weaponSpec.quat[1], weaponSpec.quat[2], weaponSpec.quat[3]);
        bone.add(weaponScene);
      } else {
        bodyScene.add(weaponScene);
      }
    }

    fitGroup.add(bodyScene);
    fitGroup.position.y = rig.baseLiftY;
    yawGroup.add(fitGroup);
    root.add(yawGroup);
    return rig;
  }

  private resolveClipName(rig: LoadedSpecimenRig, candidates: readonly string[]): string | null {
    for (const c of candidates) {
      if (rig.clips.has(c)) return c;
    }
    for (const c of candidates) {
      const low = c.toLowerCase();
      for (const k of rig.clips.keys()) {
        if (k.toLowerCase().includes(low)) return k;
      }
    }
    return rig.clips.keys().next().value ?? null;
  }

  private playRigClip(rig: LoadedSpecimenRig, name: string | null, loop: boolean, fade = 0.16): boolean {
    if (!rig.mixer || !name) return false;
    const clip = rig.clips.get(name);
    if (!clip) return false;
    let action = rig.actions.get(name);
    if (!action) {
      action = rig.mixer.clipAction(clip);
      rig.actions.set(name, action);
    }
    if (rig.currentAction === action && loop) return true;
    action.reset();
    action.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    action.clampWhenFinished = !loop;
    action.setEffectiveWeight(1);
    action.setEffectiveTimeScale(1);
    if (rig.currentAction && rig.currentAction !== action && fade > 0) {
      rig.currentAction.fadeOut(fade);
      action.fadeIn(fade);
    } else if (rig.currentAction && rig.currentAction !== action) {
      rig.currentAction.stop();
    }
    action.play();
    rig.currentAction = action;
    rig.currentClipName = name;
    return true;
  }

  /** Trigger a live showcase animation (`idle`, `attack`, `cast`, `victory`) on the active 3D model. */
  playAction(kind: BestiaryAnimKind): boolean {
    const rig = this.activeRig;
    if (!rig || !rig.mixer) return false;
    const spec = rig.specimen;
    this.activeAnim = kind;

    if (kind === 'idle') {
      rig.victoryMode = false;
      const clip = this.resolveClipName(rig, spec.clips.idle);
      const ok = this.playRigClip(rig, clip, true, 0.22);
      this.callbacks.onAnimChange?.('idle', rig.currentClipName);
      return ok;
    }

    if (kind === 'attack') {
      rig.victoryMode = false;
      const available = spec.clips.attack.filter((c) => rig.clips.has(c));
      const pick =
        available.length > 0
          ? available[rig.attackVariant++ % available.length]!
          : this.resolveClipName(rig, spec.clips.attack);
      this.pulse = Math.max(this.pulse, 0.65);
      const ok = this.playRigClip(rig, pick, false, 0.12);
      this.callbacks.onAnimChange?.('attack', rig.currentClipName);
      return ok;
    }

    if (kind === 'cast') {
      rig.victoryMode = false;
      const pick = this.resolveClipName(rig, spec.clips.cast);
      this.pulse = 1.0;
      this.vortexEnergy = 1.0;
      this.glyphs.spawnCastGlyph([0, 0.02, 0], spec.glyphSchool, 1.05, 1.45);
      const ok = this.playRigClip(rig, pick, false, 0.14);
      this.callbacks.onAnimChange?.('cast', rig.currentClipName);
      return ok;
    }

    // Victory / Signature pose
    rig.victoryMode = Boolean(spec.clips.victoryLoop);
    const pick = this.resolveClipName(rig, spec.clips.victory);
    const loopDirect = pick !== null && spec.clips.victoryLoop?.includes(pick) === true;
    this.pulse = Math.max(this.pulse, 0.85);
    this.vortexEnergy = Math.max(this.vortexEnergy, 0.75);
    const ok = this.playRigClip(rig, pick, loopDirect, 0.18);
    this.callbacks.onAnimChange?.('victory', rig.currentClipName);
    return ok;
  }

  /** Smooth 360° click-drag turntable spin + vertical inspection angle. */
  addOrbitDelta(deltaYaw: number, deltaPitch: number): void {
    this.targetOrbitYaw += deltaYaw;
    this.targetOrbitPitch = Math.max(-0.22, Math.min(0.62, this.targetOrbitPitch + deltaPitch));
  }

  /** Smooth mouse-wheel / pinch zoom (positive zooms out, negative zooms in). */
  addZoomDelta(delta: number): void {
    this.targetZoomDist = Math.max(2.65, Math.min(8.4, this.targetZoomDist + delta));
  }

  setDragging(active: boolean): void {
    this.dragging = active;
  }

  setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
  }

  resetView(): void {
    this.targetOrbitYaw = this.currentSpecimen.initialYaw;
    this.targetOrbitPitch = 0.14;
    this.targetZoomDist = this.currentSpecimen.defaultZoom;
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private syncCameraPosition(): void {
    const dockOffset = this.currentSpecimen.dresspheres ? -0.09 : 0;
    const focusY = this.currentSpecimen.displayHeight * 0.5 + (this.currentSpecimen.liftY ?? 0) * 0.55 + dockOffset;
    this.lookTarget.y += (focusY - this.lookTarget.y) * 0.14;
    const cosP = Math.cos(this.orbitPitch);
    const camX = Math.sin(this.orbitYaw) * cosP * this.zoomDist;
    const camY = this.lookTarget.y + Math.sin(this.orbitPitch) * this.zoomDist;
    const camZ = Math.cos(this.orbitYaw) * cosP * this.zoomDist;
    this.camera.position.set(camX, Math.max(0.32, camY), camZ);
    this.camera.lookAt(this.lookTarget);
  }

  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);

    if (!reducedMotion) {
      this.clock += step;
      if (this.autoRotate && !this.dragging) {
        this.targetOrbitYaw += step * 0.24;
      }
      if (this.pulse > 0.004) this.pulse = Math.max(0, this.pulse - step * 0.85);
      if (this.vortexEnergy > 0.004) this.vortexEnergy = Math.max(0, this.vortexEnergy - step * 0.45);
    }

    const damp = reducedMotion ? 1 : 1 - Math.exp(-step * 9.0);
    this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * damp;
    this.orbitPitch += (this.targetOrbitPitch - this.orbitPitch) * damp;
    this.zoomDist += (this.targetZoomDist - this.zoomDist) * damp;

    const blend = reducedMotion ? 1 : 1 - Math.exp(-step * 4.2);
    this.sky.lerpToward(this.targetSkyPreset, blend);
    this.sky.update(this.clock);
    this.bgColor.lerp(this.targetBg, blend);
    this.accentA.lerp(this.targetAccentA, blend);
    this.accentB.lerp(this.targetAccentB, blend);
    this.haloColorA.lerp(this.targetHaloColorA, blend);
    this.haloColorB.lerp(this.targetHaloColorB, blend);
    this.haloOpacity += (this.targetHaloOpacity - this.haloOpacity) * blend;
    if (this.scene.fog instanceof Fog) this.scene.fog.color.copy(this.bgColor);

    this.keyLight.color.lerp(this.targetKeyColor, blend);
    this.keyLight.intensity += (this.targetKeyIntensity - this.keyLight.intensity) * blend;
    this.rimLight.color.lerp(this.targetRimColor, blend);
    this.rimLight.intensity += (this.targetRimIntensity - this.rimLight.intensity) * blend;
    this.counterRimLight.color.lerp(this.targetCounterRimColor, blend);
    this.counterRimLight.intensity += (this.targetCounterRimIntensity - this.counterRimLight.intensity) * blend;
    this.fillLight.color.lerp(this.targetFillColor, blend);
    this.fillLight.intensity += (this.targetFillIntensity - this.fillLight.intensity) * blend;
    this.hemiLight.color.lerp(this.targetHemiSkyColor, blend);
    this.hemiLight.groundColor.lerp(this.targetHemiGroundColor, blend);
    this.hemiLight.intensity += (this.targetHemiIntensity - this.hemiLight.intensity) * blend;
    this.pedestalUpLight.color.lerp(this.targetPedestalColor, blend);
    const pedestalTarget = this.targetPedestalIntensity + this.pulse * 1.25;
    this.pedestalUpLight.intensity += (pedestalTarget - this.pedestalUpLight.intensity) * blend;

    this.backdropHaloMat.uniforms['uTime']!.value = this.clock;
    (this.backdropHaloMat.uniforms['uColorA']!.value as Color).copy(this.haloColorA);
    (this.backdropHaloMat.uniforms['uColorB']!.value as Color).copy(this.haloColorB);
    this.backdropHaloMat.uniforms['uOpacity']!.value = this.haloOpacity;
    this.backdropHaloMat.uniforms['uPulse']!.value = this.pulse;

    this.runeMat.uniforms['uTime']!.value = this.clock;
    (this.runeMat.uniforms['uColorA']!.value as Color).copy(this.accentA);
    (this.runeMat.uniforms['uColorB']!.value as Color).copy(this.accentB);
    this.runeMat.uniforms['uPulse']!.value = this.pulse;

    for (const ring of this.orbitRings) {
      if (!reducedMotion) {
        ring.mesh.rotation.z += step * ring.speedZ;
      }
      ring.mat.uniforms['uTime']!.value = this.clock;
      (ring.mat.uniforms['uColorA']!.value as Color).copy(this.accentA);
      (ring.mat.uniforms['uColorB']!.value as Color).copy(this.accentB);
      ring.mat.uniforms['uPulse']!.value = this.pulse;
    }

    updateBrotherhoodWater(this.clock);
    this.glyphs.update(reducedMotion ? 0 : step);
    this.updateDressVortex(reducedMotion ? step * 2.0 : step);
    this.pyreflies.setVortex(0, 1.35, 0, this.vortexEnergy * 0.85);
    this.pyreflies.update(this.clock);

    // Advance active 3D model animation & entrance polish
    this.contactShadows.beginFrame();
    if (this.activeRig) {
      if (!reducedMotion) {
        this.activeRig.mixer?.update(step);
      }
      this.activeRig.appearAge = Math.min(1, this.activeRig.appearAge + (reducedMotion ? 1 : step * 3.4));
      const ease = 1 - Math.pow(1 - this.activeRig.appearAge, 3);
      const scalePop = 0.92 + 0.08 * ease;
      this.activeRig.root.scale.setScalar(scalePop);
      const hoverBob =
        !reducedMotion && this.activeRig.baseLiftY > 0.05 ? Math.sin(this.clock * 1.9) * 0.065 : 0;
      this.activeRig.root.position.y = hoverBob;
      this.contactShadows.sync(
        this.activeRig.specimen.id,
        0,
        this.activeRig.baseLiftY + Math.max(0, hoverBob),
        0,
        this.activeRig.specimen.shadowRadius,
        ease,
      );
    }
    this.contactShadows.endFrame();

    this.syncCameraPosition();
    // Keep soft studio backdrop halo gracefully framed behind the specimen opposite the camera
    const haloDist = 5.4;
    this.backdropHaloMesh.position.set(
      -Math.sin(this.orbitYaw) * haloDist,
      this.lookTarget.y + 0.35,
      -Math.cos(this.orbitYaw) * haloDist,
    );
    this.backdropHaloMesh.lookAt(this.camera.position);
  }

  /**
   * Spawns a 1.1s 3D Prismatic Dressphere Transformation Ribbon Vortex swirling upward around
   * the turntable pedestal (golden-rose-cyan translucent ribbons + rising sparkle burst).
   * Disposes any prior vortex first and cleans up every geometry & material automatically on finish.
   */
  private spawnDressphereVortex(height = 2.3): void {
    this.clearDressVortex();

    const group = new Group();
    group.name = 'spira-bestiary:dressphere-vortex';
    const geometries: BufferGeometry[] = [];
    const materials: ShaderMaterial[] = [];

    const gold = new Color(0xffd872);
    const rose = new Color(0xff8cd6);
    const cyan = new Color(0x6ceeff);

    // 1. Grounded Garment Grid Hex-Node Floor Seal
    const sealGeo = new PlaneGeometry(3.45, 3.45);
    const sealMat = new ShaderMaterial({
      vertexShader: PEDESTAL_RUNE_VERT,
      fragmentShader: DRESS_SEAL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uGold: { value: gold.clone() },
        uRose: { value: rose.clone() },
        uCyan: { value: cyan.clone() },
      },
    });
    const sealMesh = new Mesh(sealGeo, sealMat);
    sealMesh.rotation.x = -Math.PI / 2;
    sealMesh.position.y = 0.032;
    sealMesh.renderOrder = 6;
    group.add(sealMesh);
    geometries.push(sealGeo);
    materials.push(sealMat);

    // 2. Three Counter-Spiraling Golden / Rose / Cyan Translucent Silk Ribbon Helices
    const ribbonPivot = new Group();
    const h = Math.max(1.8, height * 1.12);
    const helixSpecs = [
      { rBot: 0.96, rTop: 0.72, turns: 2.35, width: 0.25, phase: 0, colA: gold, colB: rose },
      { rBot: 0.78, rTop: 1.02, turns: 2.05, width: 0.20, phase: (Math.PI * 2) / 3, colA: rose, colB: cyan },
      { rBot: 0.88, rTop: 0.82, turns: 2.55, width: 0.17, phase: (Math.PI * 4) / 3, colA: cyan, colB: gold },
    ];
    for (const hs of helixSpecs) {
      const rGeo = createDressHelixGeometry(
        hs.rBot,
        hs.rTop,
        h,
        hs.turns,
        hs.width,
        hs.phase,
        this.lowEffects ? 40 : 60,
      );
      const rMat = new ShaderMaterial({
        vertexShader: DRESS_RIBBON_VERT,
        fragmentShader: DRESS_RIBBON_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uProgress: { value: 0 },
          uTime: { value: 0 },
          uColorA: { value: hs.colA.clone() },
          uColorB: { value: hs.colB.clone() },
        },
      });
      const rMesh = new Mesh(rGeo, rMat);
      rMesh.renderOrder = 7;
      ribbonPivot.add(rMesh);
      geometries.push(rGeo);
      materials.push(rMat);
    }
    group.add(ribbonPivot);

    // 3. Ascending Prism Crown Ring sweeping from boots to halo apex
    const crownGeo = new TorusGeometry(0.96, 0.024, 8, this.lowEffects ? 40 : 64);
    const crownMat = new ShaderMaterial({
      vertexShader: ORBIT_RING_VERT,
      fragmentShader: ORBIT_RING_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: gold.clone() },
        uColorB: { value: cyan.clone() },
        uPulse: { value: 1.0 },
      },
    });
    const crownRing = new Mesh(crownGeo, crownMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 0.08;
    crownRing.renderOrder = 8;
    group.add(crownRing);
    geometries.push(crownGeo);
    materials.push(crownMat);

    // 4. Rising Golden-Rose-Cyan Sparkle Burst spiraling around the heroine
    const sparkleCount = this.lowEffects ? 36 : 72;
    const sparklePos = new Float32Array(sparkleCount * 3);
    const sparkleSeed = new Float32Array(sparkleCount * 3);
    const sparkleCol = new Float32Array(sparkleCount * 3);
    const palette = [gold, rose, cyan];
    for (let i = 0; i < sparkleCount; i++) {
      const i3 = i * 3;
      const frac = i / sparkleCount;
      sparklePos[i3] = 0;
      sparklePos[i3 + 1] = 0;
      sparklePos[i3 + 2] = 0;
      // Deterministic golden-ratio spiral dispersion (reproducible & visually even)
      sparkleSeed[i3] = (i * 0.6180339887) % 1;
      sparkleSeed[i3 + 1] = frac;
      sparkleSeed[i3 + 2] = ((i * 0.3819660113) + 0.17) % 1;
      const c = palette[i % palette.length]!;
      sparkleCol[i3] = c.r;
      sparkleCol[i3 + 1] = c.g;
      sparkleCol[i3 + 2] = c.b;
    }
    const sparkleGeo = new BufferGeometry();
    sparkleGeo.setAttribute('position', new BufferAttribute(sparklePos, 3));
    sparkleGeo.setAttribute('aSeed', new BufferAttribute(sparkleSeed, 3));
    sparkleGeo.setAttribute('aColor', new BufferAttribute(sparkleCol, 3));
    const sparkleMat = new ShaderMaterial({
      vertexShader: DRESS_SPARKLE_VERT,
      fragmentShader: DRESS_SPARKLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
      },
    });
    const sparklePoints = new Points(sparkleGeo, sparkleMat);
    sparklePoints.frustumCulled = false;
    sparklePoints.renderOrder = 9;
    group.add(sparklePoints);
    geometries.push(sparkleGeo);
    materials.push(sparkleMat);

    this.scene.add(group);
    this.activeDressVortex = {
      group,
      ribbonPivot,
      crownRing,
      geometries,
      materials,
      height: h,
      duration: DRESS_VORTEX_DURATION_SEC,
      age: 0,
    };
  }

  private updateDressVortex(dt: number): void {
    const v = this.activeDressVortex;
    if (!v) return;
    v.age += Math.max(0, dt);
    if (v.age >= v.duration) {
      this.clearDressVortex();
      return;
    }

    const u = Math.min(1, v.age / v.duration);
    v.ribbonPivot.rotation.y += dt * (5.4 - u * 1.9);
    const sweepEase = 1 - Math.pow(1 - Math.min(1, u / 0.82), 2.2);
    v.crownRing.position.y = 0.08 + sweepEase * v.height * 0.98;
    v.crownRing.scale.setScalar(1.0 + Math.sin(u * Math.PI) * 0.22);

    for (const mat of v.materials) {
      if (mat.uniforms['uProgress']) mat.uniforms['uProgress'].value = u;
      if (mat.uniforms['uTime']) mat.uniforms['uTime'].value = v.age;
      if (mat.uniforms['uPulse']) mat.uniforms['uPulse'].value = Math.max(0, 1 - u);
    }
  }

  private clearDressVortex(): void {
    const v = this.activeDressVortex;
    if (!v) return;
    v.group.removeFromParent();
    for (const g of v.geometries) g.dispose();
    for (const m of v.materials) m.dispose();
    this.activeDressVortex = null;
  }

  private clearActiveRig(): void {
    if (!this.activeRig) return;
    this.activeRig.mixer?.stopAllAction();
    disposeObjectTree(this.activeRig.root, this.activeRig.materials);
    this.activeRig = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadToken++;
    this.clearDressVortex();
    this.clearActiveRig();
    this.pyreflies.dispose();
    this.glyphs.dispose();
    this.contactShadows.dispose();
    this.sky.dispose();
    this.studioEnv.dispose();
    this.keyLight.dispose();
    this.rimLight.dispose();
    this.counterRimLight.dispose();
    this.fillLight.dispose();
    this.hemiLight.dispose();
    this.pedestalUpLight.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.scene.clear();
  }
}
