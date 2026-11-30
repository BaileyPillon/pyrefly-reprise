/**
 * The 4 newly-built 3D Flagship FFX Battle Scenes (Path A — True 3D Spira):
 *  1. Seymour Flux & Mortiorchis — Mt. Gagazet (`gagazet`)
 *  2. Evrae — The Fahrenheit Airship (`fahrenheit-deck`)
 *  3. Lady Yunalesca — Zanarkand Dome (`zanarkand-dome`)
 *  4. Braska's Final Aeon & Yu Pagodas — Dream's End (`dreams-end`)
 *
 * Calibrated with exact walkable floor grounding (`autoGroundFloor`), open camera-side
 * orientations, and `computePosedBox` skinned boss sizing.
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
//    side +Z is the open mountain cliff edge (y_max=-0.04); side -Z rises into
//    snowy Gagazet rock cliffs behind Seymour!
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
    [-1.95, 0, 1.5],
    [-0.95, 0, 0.3],
    [-2.35, 0, -0.55],
  ],
  enemySlots: [
    [2.6, 0, -2.3],
    [1.6, 0, -2.9],
  ],
  enemySpots: {
    'seymour-flux': [2.6, 0, -2.3],
    mortiorchis: [1.55, 0, -2.85],
  },
  figureHeights: {
    'seymour-flux': 4.1,
    mortiorchis: 2.4,
  },
  bosses: [
    { id: 'seymour-flux', file: 'models-exp/spira/seymour-flux.glb', height: 4.1, yaw: -0.78, emissiveLift: 0.36 },
    { id: 'mortiorchis', file: null, height: 2.4, spiritCoreColor: 0xc26eff },
  ],
  extraAeons: SHARED_AEONS,
  eagerParty: ['tidus', 'yuna', 'kimahri'],
  rigs: {
    intro: { position: [-3.4, 3.6, 8.8], lookAt: [0.8, 2.0, -1.8], fov: 36, sway: 0.8 },
    idle: { position: [-1.45, 2.55, 7.65], lookAt: [0.35, 1.8, -1.1], fov: 37, sway: 0.45 },
    action: { position: [-0.9, 2.35, 7.1], lookAt: [0.6, 1.8, -1.1], fov: 35, sway: 0.35 },
    party: { position: [0.25, 2.15, 6.2], lookAt: [-2.0, 1.3, 0.45], fov: 34, sway: 0.35 },
    enemy: { position: [-0.5, 2.6, 7.4], lookAt: [2.2, 2.1, -2.3], fov: 34, sway: 0.35 },
    victory: { position: [0.2, 2.1, 6.4], lookAt: [-2.0, 1.25, 0.5], fov: 33, sway: 0.5 },
  },
  openingFlight: [
    { pos: [-3.8, 3.9, 9.0], look: [2.0, 2.2, -2.2], fov: 38 },
    { pos: [-2.5, 3.0, 8.2], look: [0.9, 1.9, -1.5], fov: 37 },
    { pos: [-1.45, 2.55, 7.65], look: [0.35, 1.8, -1.1], fov: 37 },
  ],
  idleKey: { pos: [-1.45, 2.55, 7.65], look: [0.35, 1.8, -1.1], fov: 37 },
};

// ---------------------------------------------------------------------------
// 2. The Fahrenheit Airship — Evrae
//    Uses `isFahrenheitDeck: true` (`FFX_STAGE_PARTS` open hull deck) + auto floor
//    grounding + real FFX HD animated Evrae hovering beside the foredeck!
// ---------------------------------------------------------------------------
const EVRAE_3D_SPEC: SpiraArenaSpec = {
  key: 'evrae-3d',
  theme: 'fahrenheit',
  modularArena: 'fahrenheit',
  skyPreset: 'fahrenheit-daylight',
  stageFile: 'models-exp/spira-stages/stage-fahrenheit.glb',
  stageScale: 0.62,
  stageOffset: [-1.8, -3.02, -3.8],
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
    [-0.95, 0, 1.35],
    [-0.1, 0, -0.05],
    [-1.55, 0, -0.65],
  ],
  enemySlots: [
    [3.1, 0, -2.4],
    [3.1, 0, -2.4],
  ],
  enemySpots: {
    evrae: [3.1, 0, -2.4],
    cid: [3.1, 0, -2.4],
  },
  figureHeights: {
    evrae: 4.5,
  },
  bosses: [
    { id: 'evrae', file: 'models-exp/evrae/evrae-anims.glb', height: 4.5, yaw: -Math.PI / 2 + 0.52, liftY: 0.55, emissiveLift: 0.24 },
    { id: 'cid', file: null, height: 1.75 },
  ],
  eagerParty: ['tidus', 'wakka', 'rikku'],
  rigs: {
    intro: { position: [-6.5, 4.4, 13.5], lookAt: [1.4, 2.2, -1.8], fov: 36, sway: 0.8 },
    idle: { position: [-3.35, 2.8, 10.6], lookAt: [0.2, 1.9, -1.1], fov: 35, sway: 0.5 },
    'idle-far': { position: [-3.5, 3.1, 12.2], lookAt: [0.75, 2.0, -2.2], fov: 36, sway: 0.5 },
    action: { position: [-1.2, 2.35, 8.5], lookAt: [0.8, 1.8, -1.2], fov: 33, sway: 0.35 },
    'action-far': { position: [-2.0, 2.8, 10.6], lookAt: [1.2, 2.0, -2.0], fov: 34, sway: 0.35 },
    party: { position: [0.55, 2.0, 6.4], lookAt: [-0.85, 1.25, 0.3], fov: 32, sway: 0.35 },
    enemy: { position: [-0.8, 2.65, 8.2], lookAt: [2.6, 2.25, -2.2], fov: 34, sway: 0.35 },
    'enemy-far': { position: [-1.6, 3.1, 10.8], lookAt: [3.4, 2.4, -3.4], fov: 35, sway: 0.35 },
    victory: { position: [0.4, 2.05, 6.8], lookAt: [-0.85, 1.25, 0.3], fov: 32, sway: 0.5 },
  },
  openingFlight: [
    { pos: [-7.8, 5.0, 14.0], look: [2.4, 2.4, -2.2], fov: 38 },
    { pos: [-4.6, 3.3, 11.4], look: [0.9, 2.0, -1.5], fov: 36 },
    { pos: [-3.35, 2.8, 10.6], look: [0.2, 1.9, -1.1], fov: 35 },
  ],
  idleKey: { pos: [-3.35, 2.8, 10.6], look: [0.2, 1.9, -1.1], fov: 35 },
};

// ---------------------------------------------------------------------------
// 3. Zanarkand Dome — Lady Yunalesca
//    Auto-grounds the circular hall floor to `y = 0` at generous scale (`0.18`) so
//    the ornate Zanarkand pillars surround the combat cleanly without burying heroes.
// ---------------------------------------------------------------------------
const YUNALESCA_3D_SPEC: SpiraArenaSpec = {
  key: 'zanarkand-dome-3d',
  theme: 'zanarkand',
  modularArena: 'zanarkand-dome',
  skyPreset: 'zanarkand-twilight',
  stageFile: 'models-exp/spira-stages/stage-dome.glb',
  stageScale: 0.56,
  stageOffset: [0, 0, -2.0],
  stageYaw: Math.PI * 0.85,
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
    [-1.75, 0, 1.45],
    [-0.8, 0, 0.25],
    [-2.2, 0, -0.6],
  ],
  enemySlots: [[2.5, 0, -2.35]],
  enemySpots: {
    yunalesca: [2.5, 0, -2.35],
  },
  figureHeights: {
    yunalesca: 4.5,
  },
  bosses: [{ id: 'yunalesca', file: 'models-exp/spira/yunalesca.glb', height: 4.5, yaw: -0.45, liftY: 0.24, emissiveLift: 0.50 }],
  extraAeons: SHARED_AEONS,
  eagerParty: ['tidus', 'yuna', 'auron'],
  rigs: {
    intro: { position: [-5.6, 4.2, 11.8], lookAt: [1.0, 2.05, -1.7], fov: 36, sway: 0.8 },
    idle: { position: [-2.75, 2.75, 9.75], lookAt: [0.1, 1.95, -1.05], fov: 35, sway: 0.45 },
    action: { position: [-1.1, 2.35, 8.2], lookAt: [0.75, 1.9, -1.05], fov: 33, sway: 0.35 },
    party: { position: [0.65, 1.95, 6.2], lookAt: [-1.35, 1.2, 0.45], fov: 32, sway: 0.35 },
    enemy: { position: [-0.45, 2.45, 7.4], lookAt: [2.3, 2.15, -2.2], fov: 33, sway: 0.35 },
    yunalesca: { position: [-0.35, 1.85, 6.6], lookAt: [2.35, 2.2, -2.3], fov: 32, sway: 0.35 },
    victory: { position: [0.45, 2.0, 6.6], lookAt: [-1.4, 1.25, 0.45], fov: 32, sway: 0.5 },
  },
  openingFlight: [
    { pos: [-6.6, 4.7, 12.6], look: [2.2, 2.1, -2.1], fov: 38 },
    { pos: [-4.2, 3.1, 10.6], look: [0.9, 1.9, -1.5], fov: 36 },
    { pos: [-2.75, 2.75, 9.75], look: [0.1, 1.95, -1.05], fov: 35 },
  ],
  idleKey: { pos: [-2.75, 2.75, 9.75], look: [0.1, 1.95, -1.05], fov: 35 },
};

// ---------------------------------------------------------------------------
// 4. Dream's End (Inside Sin) — Braska's Final Aeon & Yu Pagodas
//    `stage-dreams-end.glb` already has its flat circular battle platform
//    (`FBXASC057_1Shape`) authored right at `y = 0`, so we keep `autoGroundFloor: false`
//    and place the party + full 16,991-vertex Braska's Final Aeon directly on it!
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
    [-1.8, 0, 1.45],
    [-0.85, 0, 0.3],
    [-2.25, 0, -0.55],
  ],
  enemySlots: [
    [2.05, 0, -2.5],
    [0.05, 0, -3.75],
    [5.1, 0, -1.9],
  ],
  enemySpots: {
    'braskas-final-aeon': [2.05, 0, -2.5],
    'yu-pagoda-left': [0.05, 0, -3.75],
    'yu-pagoda-right': [5.1, 0, -1.9],
  },
  figureHeights: {
    'braskas-final-aeon': 4.5,
    'yu-pagoda-left': 2.5,
    'yu-pagoda-right': 2.5,
  },
  bosses: [
    { id: 'braskas-final-aeon', file: 'models-exp/spira/bfa.glb', height: 4.6, yaw: -0.46, emissiveLift: 0.42 },
    { id: 'yu-pagoda-left', file: 'models-exp/spira/pagoda-l.glb', height: 2.5, yaw: -Math.PI / 2 + 0.45, emissiveLift: 0.28 },
    { id: 'yu-pagoda-right', file: 'models-exp/spira/pagoda-r.glb', height: 2.5, yaw: -Math.PI / 2 + 0.65, emissiveLift: 0.28 },
  ],
  extraAeons: SHARED_AEONS,
  eagerParty: ['tidus', 'yuna', 'auron'],
  rigs: {
    intro: { position: [-6.0, 4.3, 12.0], lookAt: [1.1, 2.2, -2.0], fov: 36, sway: 0.8 },
    idle: { position: [-3.15, 2.85, 10.65], lookAt: [0.25, 2.0, -1.35], fov: 35, sway: 0.45 },
    action: { position: [-1.4, 2.45, 8.8], lookAt: [0.85, 1.9, -1.3], fov: 33, sway: 0.35 },
    party: { position: [0.6, 2.0, 6.4], lookAt: [-1.35, 1.25, 0.5], fov: 32, sway: 0.35 },
    enemy: { position: [-0.8, 2.75, 8.2], lookAt: [2.05, 2.3, -2.4], fov: 34, sway: 0.35 },
    victory: { position: [0.45, 2.05, 6.8], lookAt: [-1.4, 1.25, 0.5], fov: 32, sway: 0.5 },
  },
  openingFlight: [
    { pos: [-7.0, 4.9, 12.8], look: [2.0, 2.4, -2.3], fov: 38 },
    { pos: [-4.5, 3.3, 11.2], look: [0.95, 2.05, -1.7], fov: 36 },
    { pos: [-3.15, 2.85, 10.65], look: [0.25, 2.0, -1.35], fov: 35 },
  ],
  idleKey: { pos: [-3.15, 2.85, 10.65], look: [0.25, 2.0, -1.35], fov: 35 },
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
