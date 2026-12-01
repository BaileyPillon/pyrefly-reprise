/**
 * The 4 newly-built 3D Flagship FFX Battle Scenes (Path A — True 3D Spira):
 *  1. Seymour Flux & Mortiorchis — Mt. Gagazet (`gagazet`)
 *  2. Evrae — The Fahrenheit Airship (`fahrenheit-deck`)
 *  3. Lady Yunalesca — Zanarkand Dome (`zanarkand-dome`)
 *  4. Braska's Final Aeon & Yu Pagodas — Dream's End (`dreams-end`)
 *
 * Calibrated with exact walkable floor grounding (`autoGroundFloor`), wide FFX /
 * FFVII-Rebirth party-vs-boss battlefield separation (~7m–8m open battleground),
 * open spectator front-hemisphere orientations, and `computePosedBox` skinned boss sizing.
 */

import type { SceneBuildOptions, SceneFactory } from './types.ts';
import { buildSpiraArenaScene, type SpiraArenaSpec } from '../engine/spira3d/Spira3dStage.ts';
import { spira3dRuntimeEnabled } from '../engine/spira3d/SpiraAssetUrl.ts';

export function classic2dForced(search = typeof location === 'undefined' ? '' : location.search): boolean {
  return !spira3dRuntimeEnabled(search);
}

const SHARED_AEONS = [
  { id: 'bahamut', file: 'models-exp/spira/bahamut-ffx.glb', height: 3.7 },
  { id: 'anima', file: 'models-exp/spira/anima-ffx.glb', height: 3.9 },
] as const;

// ---------------------------------------------------------------------------
// 1. Mt. Gagazet — Seymour Flux & Mortiorchis
//    side +Z is the open mountain cliff edge; side -Z rises into snowy Gagazet
//    rock cliffs behind Seymour! Party triad on the left wing, Boss across a
//    ~7.6m open alpine pass on the far-right wing.
// ---------------------------------------------------------------------------
const GAGAZET_3D_SPEC: SpiraArenaSpec = {
  key: 'gagazet-3d',
  theme: 'gagazet',
  modularArena: 'gagazet',
  skyPreset: 'gagazet-squall',
  stageFile: 'models-exp/spira-stages/stage-gagazet.glb',
  stageScale: 0.78,
  stageOffset: [0, 0, -1.5],
  stageYaw: -Math.PI * 0.5,
  stageFlipX: true,
  autoGroundFloor: true,
  stageEmissiveLift: 0.04,
  paletteOverrides: {
    filmic: true,
    exposure: 1.06,
    bloomThreshold: 1.12,
    bloomStrength: 0.22,
    anamorphic: 0.22,
    anamorphicTint: [0.74, 0.92, 1.0],
    sunGlow: [0.64, 0.82, 0.07],
    sunColor: [0.78, 0.92, 1.0],
  },
  skyTop: 0x050d24,
  skyMid: 0x10274c,
  skyHorizon: 0x2e5e85,
  skyGlow: 0x9cd6ff,
  fogColor: 0x18314f,
  fogNear: 34,
  fogFar: 120,
  keyLight: { color: 0xeaf4ff, intensity: 2.6, pos: [-12, 20, 14] },
  rimLight: { color: 0xffd796, intensity: 1.85, pos: [14, 11, -15] },
  fillLight: { color: 0x9ac6f5, intensity: 0.72, pos: [6, 8, 15] },
  hemi: { sky: 0x7cb2ec, ground: 0x243852, intensity: 0.85 },
  partySlots: [
    [-3.6, 0, 1.65],
    [-1.95, 0, 0.35],
    [-3.05, 0, -1.15],
  ],
  enemySlots: [
    [3.75, 0, -2.55],
    [2.45, 0, -3.55],
  ],
  enemySpots: {
    'seymour-flux': [3.75, 0, -2.55],
    mortiorchis: [2.45, 0, -3.55],
  },
  figureHeights: {
    'seymour-flux': 4.1,
    mortiorchis: 2.4,
  },
  bosses: [
    { id: 'seymour-flux', file: 'models-exp/spira/seymour-flux.glb', height: 4.1, yaw: -0.84, emissiveLift: 0.36 },
    { id: 'mortiorchis', file: null, height: 2.4, spiritCoreColor: 0xc26eff },
  ],
  extraAeons: SHARED_AEONS,
  eagerParty: ['tidus', 'yuna', 'kimahri'],
  rigs: {
    intro: { position: [4.2, 4.1, 11.2], lookAt: [0.6, 2.05, -1.35], fov: 39, sway: 0.8 },
    idle: { position: [-0.25, 2.9, 11.45], lookAt: [0.45, 1.8, -0.8], fov: 38, sway: 0.45 },
    action: { position: [0.35, 2.35, 8.8], lookAt: [0.75, 1.7, -1.1], fov: 35.5, sway: 0.35 },
    party: { position: [-0.35, 1.9, 6.2], lookAt: [-2.85, 1.3, 0.35], fov: 34, sway: 0.35 },
    enemy: { position: [0.95, 2.15, 5.4], lookAt: [3.6, 2.2, -2.55], fov: 34, sway: 0.35 },
    victory: { position: [-1.8, 2.05, 6.2], lookAt: [-3.3, 1.25, 0.4], fov: 33, sway: 0.5 },
  },
  openingFlight: [
    { pos: [4.2, 4.1, 11.2], look: [0.6, 2.05, -1.35], fov: 39 },
    { pos: [1.5, 3.3, 11.6], look: [0.5, 1.9, -1.0], fov: 38.5 },
    { pos: [-0.25, 2.9, 11.45], look: [0.45, 1.8, -0.8], fov: 38 },
  ],
  idleKey: { pos: [-0.25, 2.9, 11.45], look: [0.45, 1.8, -0.8], fov: 38 },
};

// ---------------------------------------------------------------------------
// 2. The Fahrenheit Airship — Evrae
//    Party triad planted cleanly on the sunlit Al Bhed upper deck on the left wing;
//    Evrae hovering majestically off the starboard prow across a wide ~7.5m gap.
// ---------------------------------------------------------------------------
const EVRAE_3D_SPEC: SpiraArenaSpec = {
  key: 'evrae-3d',
  theme: 'fahrenheit',
  modularArena: 'fahrenheit',
  skyPreset: 'fahrenheit-daylight',
  stageFile: 'models-exp/spira-stages/stage-fahrenheit.glb',
  stageScale: 0.66,
  stageOffset: [-1.8, -2.72, -2.7],
  stageYaw: Math.PI * 0.65,
  stageFlipX: true,
  isFahrenheitDeck: false,
  autoGroundFloor: false,
  stageHiddenMeshes: [/^FBXASC0490_/, /^FBXASC055_0Shape/],
  stageEmissiveLift: 0.04,
  paletteOverrides: {
    filmic: true,
    exposure: 1.04,
    bloomThreshold: 1.14,
    bloomStrength: 0.19,
    anamorphic: 0.24,
    anamorphicTint: [1.0, 0.93, 0.78],
    sunGlow: [0.78, 0.82, 0.09],
    sunColor: [1.0, 0.94, 0.78],
  },
  skyTop: 0x0b2d68,
  skyMid: 0x1e60a8,
  skyHorizon: 0x6eaad9,
  skyGlow: 0xffe29c,
  fogColor: 0x5c96cc,
  fogNear: 52,
  fogFar: 175,
  keyLight: { color: 0xfff4df, intensity: 2.85, pos: [-11, 22, 14] },
  rimLight: { color: 0x8be2ff, intensity: 1.65, pos: [14, 14, -14] },
  fillLight: { color: 0xbad9f8, intensity: 0.82, pos: [8, 9, 14] },
  hemi: { sky: 0x99ccff, ground: 0x3a4d62, intensity: 0.95 },
  partySlots: [
    [-2.85, 0, 1.15],
    [-0.95, 0, 0.15],
    [-2.15, 0, -1.35],
  ],
  enemySlots: [
    [4.15, 0, -2.55],
    [4.15, 0, -2.55],
  ],
  enemySpots: {
    evrae: [4.15, 0, -2.55],
    cid: [4.15, 0, -2.55],
  },
  figureHeights: {
    evrae: 4.5,
  },
  bosses: [
    { id: 'evrae', file: 'models-exp/evrae/evrae-anims.glb', height: 4.5, yaw: -Math.PI / 2 + 0.56, liftY: 0.55, emissiveLift: 0.24 },
    { id: 'cid', file: null, height: 1.75 },
  ],
  eagerParty: ['tidus', 'wakka', 'rikku'],
  rigs: {
    intro: { position: [4.6, 4.3, 13.0], lookAt: [0.4, 2.2, -1.4], fov: 39, sway: 0.8 },
    idle: { position: [-0.65, 3.05, 12.8], lookAt: [-0.1, 1.95, -0.95], fov: 38, sway: 0.5 },
    'idle-far': { position: [-0.75, 3.3, 14.0], lookAt: [0.5, 2.1, -1.9], fov: 38, sway: 0.5 },
    action: { position: [0.45, 2.4, 9.4], lookAt: [0.9, 1.85, -1.15], fov: 35.5, sway: 0.35 },
    'action-far': { position: [0.2, 2.85, 11.4], lookAt: [1.3, 2.0, -1.9], fov: 36, sway: 0.35 },
    party: { position: [0.35, 1.9, 6.0], lookAt: [-2.1, 1.3, 0.0], fov: 34, sway: 0.35 },
    enemy: { position: [1.15, 2.35, 5.8], lookAt: [4.0, 2.35, -2.5], fov: 34, sway: 0.35 },
    'enemy-far': { position: [0.6, 2.9, 8.6], lookAt: [4.6, 2.5, -3.5], fov: 35, sway: 0.35 },
    victory: { position: [-1.1, 2.05, 6.1], lookAt: [-2.3, 1.25, -0.1], fov: 33, sway: 0.5 },
  },
  openingFlight: [
    { pos: [4.6, 4.3, 13.0], look: [0.4, 2.2, -1.4], fov: 39 },
    { pos: [1.4, 3.45, 12.9], look: [0.1, 2.05, -1.1], fov: 38.5 },
    { pos: [-0.65, 3.05, 12.8], look: [-0.1, 1.95, -0.95], fov: 38 },
  ],
  idleKey: { pos: [-0.65, 3.05, 12.8], look: [-0.1, 1.95, -0.95], fov: 38 },
};

// ---------------------------------------------------------------------------
// 3. Zanarkand Dome — Lady Yunalesca
//    `stageYaw: Math.PI * 1.18` aligns the circular sanctuary hall's wide open
//    spectator entrance cleanly toward +Z (zero foreground pillar obstructions!)
//    while framing Yunalesca on the right against the monumental twilight columns.
// ---------------------------------------------------------------------------
const YUNALESCA_3D_SPEC: SpiraArenaSpec = {
  key: 'zanarkand-dome-3d',
  theme: 'zanarkand',
  modularArena: 'zanarkand-dome',
  skyPreset: 'zanarkand-twilight',
  stageFile: 'models-exp/spira-stages/stage-dome.glb',
  stageScale: 0.56,
  stageOffset: [0, 0, -2.0],
  stageYaw: Math.PI * 1.18,
  stageFlipX: true,
  autoGroundFloor: true,
  stageEmissiveLift: 0.05,
  paletteOverrides: {
    filmic: true,
    exposure: 1.18,
    bloomThreshold: 1.08,
    bloomStrength: 0.25,
    anamorphic: 0.24,
    anamorphicTint: [0.92, 0.82, 1.0],
    sunGlow: [0.68, 0.78, 0.062],
    sunColor: [1.0, 0.88, 0.68],
  },
  skyTop: 0x0b081b,
  skyMid: 0x221946,
  skyHorizon: 0x52396a,
  skyGlow: 0xffd27a,
  fogColor: 0x211838,
  fogNear: 38,
  fogFar: 135,
  keyLight: { color: 0xfff0d6, intensity: 3.15, pos: [-10, 20, 14] },
  rimLight: { color: 0xd0a8ff, intensity: 2.35, pos: [14, 12, -16] },
  fillLight: { color: 0xb6dcff, intensity: 0.95, pos: [4, 8, 15] },
  hemi: { sky: 0xa694eb, ground: 0x453532, intensity: 0.98 },
  partySlots: [
    [-3.05, 0, 1.55],
    [-1.45, 0, 0.3],
    [-2.55, 0, -1.15],
  ],
  enemySlots: [[3.55, 0, -2.55]],
  enemySpots: {
    yunalesca: [3.55, 0, -2.55],
  },
  figureHeights: {
    yunalesca: 4.5,
  },
  bosses: [{ id: 'yunalesca', file: 'models-exp/spira/yunalesca.glb', height: 4.5, yaw: -0.62, liftY: 0.24, emissiveLift: 0.50 }],
  extraAeons: SHARED_AEONS,
  eagerParty: ['tidus', 'yuna', 'auron'],
  rigs: {
    intro: { position: [4.0, 4.1, 11.8], lookAt: [0.3, 2.1, -1.35], fov: 39, sway: 0.8 },
    idle: { position: [-0.55, 3.0, 12.35], lookAt: [0.05, 1.85, -0.85], fov: 38, sway: 0.45 },
    action: { position: [0.35, 2.35, 8.8], lookAt: [0.75, 1.8, -1.1], fov: 35.5, sway: 0.35 },
    party: { position: [0.0, 1.9, 6.2], lookAt: [-2.4, 1.3, 0.3], fov: 34, sway: 0.35 },
    enemy: { position: [0.85, 2.15, 5.4], lookAt: [3.5, 2.25, -2.5], fov: 34, sway: 0.35 },
    yunalesca: { position: [0.8, 1.95, 5.1], lookAt: [3.55, 2.3, -2.55], fov: 33, sway: 0.35 },
    victory: { position: [-1.4, 2.05, 6.2], lookAt: [-2.7, 1.25, 0.3], fov: 33, sway: 0.5 },
  },
  openingFlight: [
    { pos: [4.0, 4.1, 11.8], look: [0.3, 2.1, -1.35], fov: 39 },
    { pos: [1.3, 3.35, 12.15], look: [0.18, 1.95, -1.05], fov: 38.5 },
    { pos: [-0.55, 3.0, 12.35], look: [0.05, 1.85, -0.85], fov: 38 },
  ],
  idleKey: { pos: [-0.55, 3.0, 12.35], look: [0.05, 1.85, -0.85], fov: 38 },
};

// ---------------------------------------------------------------------------
// 4. Dream's End (Inside Sin) — Braska's Final Aeon & Yu Pagodas
//    Wide circular obsidian platform grounded at y = 0; party on the left wing,
//    BFA towering on the far right flanked strictly on the enemy side by both
//    Yu Pagodas (never crowding the party!).
// ---------------------------------------------------------------------------
const DREAMS_END_3D_SPEC: SpiraArenaSpec = {
  key: 'dreams-end-3d',
  theme: 'dreams-end',
  modularArena: 'dreams-end',
  skyPreset: 'dreams-end-sin',
  stageFile: 'models-exp/spira-stages/stage-dreams-end.glb',
  stageScale: 0.54,
  stageOffset: [0, 0, -1.0],
  stageFlipX: true,
  autoGroundFloor: true,
  stageHiddenMeshes: [/^FBXASC050_Shape1/, /^FBXASC051_Shape0/, /^FBXASC056_0Shape/, /^FBXASC048_Shape0/, /^FBXASC056_Shape1/, /^FBXASC056_Shape2/],
  stageEmissiveLift: 0.05,
  paletteOverrides: {
    filmic: true,
    exposure: 1.08,
    bloomThreshold: 1.1,
    bloomStrength: 0.25,
    anamorphic: 0.26,
    anamorphicTint: [1.0, 0.82, 0.62],
    sunGlow: [0.66, 0.64, 0.09],
    sunColor: [1.0, 0.66, 0.36],
  },
  skyTop: 0x16070c,
  skyMid: 0x451214,
  skyHorizon: 0x8f341b,
  skyGlow: 0xd96828,
  fogColor: 0x2d0e11,
  fogNear: 42,
  fogFar: 150,
  keyLight: { color: 0xffd6a8, intensity: 2.7, pos: [-11, 21, 14] },
  rimLight: { color: 0x7bdfff, intensity: 2.0, pos: [15, 12, -15] },
  fillLight: { color: 0x9ec0ec, intensity: 0.76, pos: [6, 8, 15] },
  hemi: { sky: 0xc26e48, ground: 0x241a30, intensity: 0.86 },
  partySlots: [
    [-3.6, 0, 1.65],
    [-1.95, 0, 0.35],
    [-3.05, 0, -1.15],
  ],
  enemySlots: [
    [3.7, 0, -2.65],
    [1.85, 0, -4.35],
    [5.45, 0, -3.35],
  ],
  enemySpots: {
    'braskas-final-aeon': [3.7, 0, -2.65],
    'yu-pagoda-left': [1.85, 0, -4.35],
    'yu-pagoda-right': [5.45, 0, -3.35],
  },
  figureHeights: {
    'braskas-final-aeon': 4.5,
    'yu-pagoda-left': 2.5,
    'yu-pagoda-right': 2.5,
  },
  bosses: [
    { id: 'braskas-final-aeon', file: 'models-exp/spira/bfa.glb', height: 4.6, yaw: -0.62, emissiveLift: 0.42 },
    { id: 'yu-pagoda-left', file: 'models-exp/spira/pagoda-l.glb', height: 2.5, yaw: -Math.PI / 2 + 0.5, emissiveLift: 0.28 },
    { id: 'yu-pagoda-right', file: 'models-exp/spira/pagoda-r.glb', height: 2.5, yaw: -Math.PI / 2 + 0.65, emissiveLift: 0.28 },
  ],
  extraAeons: SHARED_AEONS,
  eagerParty: ['tidus', 'yuna', 'auron'],
  rigs: {
    intro: { position: [4.2, 4.2, 11.4], lookAt: [0.8, 2.2, -1.6], fov: 39, sway: 0.8 },
    idle: { position: [-0.25, 2.95, 11.65], lookAt: [0.5, 1.9, -0.95], fov: 38, sway: 0.45 },
    action: { position: [0.35, 2.4, 9.0], lookAt: [0.85, 1.85, -1.2], fov: 35.5, sway: 0.35 },
    party: { position: [-0.35, 1.9, 6.2], lookAt: [-2.85, 1.3, 0.35], fov: 34, sway: 0.35 },
    enemy: { position: [0.95, 2.2, 5.5], lookAt: [3.65, 2.35, -2.6], fov: 34, sway: 0.35 },
    victory: { position: [-1.8, 2.05, 6.2], lookAt: [-3.3, 1.25, 0.4], fov: 33, sway: 0.5 },
  },
  openingFlight: [
    { pos: [4.2, 4.2, 11.4], look: [0.8, 2.2, -1.6], fov: 39 },
    { pos: [1.5, 3.35, 11.8], look: [0.6, 2.0, -1.1], fov: 38.5 },
    { pos: [-0.25, 2.95, 11.65], look: [0.5, 1.9, -0.95], fov: 38 },
  ],
  idleKey: { pos: [-0.25, 2.95, 11.65], look: [0.5, 1.9, -0.95], fov: 38 },
};

export function makeFlagship3dFactory(spec: SpiraArenaSpec, classicFallback: SceneFactory): SceneFactory {
  return async (opts: SceneBuildOptions = {}) => {
    if (classic2dForced()) return classicFallback(opts);
    return buildSpiraArenaScene(spec, opts);
  };
}

export const SPIRA_FLAGSHIP_SPECS = {
  gagazet: GAGAZET_3D_SPEC,
  evrae: EVRAE_3D_SPEC,
  zanarkand: YUNALESCA_3D_SPEC,
  dreamsEnd: DREAMS_END_3D_SPEC,
} as const;
