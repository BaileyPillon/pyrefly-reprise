/**
 * 2026 Biome-Intelligent World-Space Triplanar Stage PBR Shader (`src/engine/spira3d/SpiraStageLook.ts`).
 *
 * Augments our 4x CUDA Real-ESRGAN + Normal/ORM remastered Square Enix FFX HD 3D stages
 * with analytical dual-octave world-space 3D height-field normal perturbation (`dFdx`/`dFdy`),
 * micro-roughness variation, micro-crevice AO darkening, highlight-safe sparkle, and
 * soft height-weighted ground mist running at 60 fps in WebGL2:
 *  - `gagazet`: sculpted wind-carved alpine snow ripples (sastrugi), glazed blue-ice specular veins,
 *               crisp diamond snow-glint micro-facets & subtle shadow-blue snow scatter
 *  - `zanarkand`: chiseled ancient marble micro-grain, damp twilight stone puddles reflecting
 *                 violet/amber sky sheen & mossy mortar crevice darkening
 *  - `fahrenheit`: brushed directional titanium deck sheen, subtle riveted panel seam micro-relief
 *                  & warm sunlit metallic edge glint
 *  - `dreams-end`: fractured iridescent Farplane crystal slabs with subtle molten gold-crimson micro-veins
 *  - `campfire`: weathered cracked Zanarkand flagstones with warm damp firelit crevice sheen
 */

import { CircleGeometry, Color, FrontSide, Mesh, type MeshStandardMaterial } from 'three';
import { eyeCandy } from '../fx/EyeCandy.ts';
import { createSpiraPbrMaterial, type SpiraPbrPackId } from './SpiraPbrTextures.ts';

export type SpiraStageBiome = 'campfire' | 'gagazet' | 'fahrenheit' | 'zanarkand' | 'dreams-end';

const STAGE_TIME_UNIFORM = { value: 0 };

/** Advance shared stage micro-detail clock once per frame (drives snow glint, crystal veins & ground mist drift). */
export function updateSpiraStageTime(clockSec: number): void {
  STAGE_TIME_UNIFORM.value = clockSec * (eyeCandy.reduceMotion ? 0.25 : 1.0);
}

interface StageBiomeLook {
  readonly spec: number;
  readonly sparkle: number;
  readonly sparkleAmt: number;
  readonly sheenAmt: number;
  readonly wetness: number;
  readonly metalGrain: number;
  readonly bumpStrength: number;
  readonly puddleFlatten: number;
  readonly creviceAo: number;
  readonly aerialColor: number;
  readonly aerialNear: number;
  readonly aerialFar: number;
  readonly aerialMax: number;
  readonly mistColor: number;
  readonly mistNear: number;
  readonly mistFar: number;
  readonly mistHeight: number;
  readonly mistMax: number;
}

const BIOME_TINTS: Readonly<Record<SpiraStageBiome, StageBiomeLook>> = {
  campfire: {
    spec: 0xffb66e,
    sparkle: 0xffdc9c,
    sparkleAmt: 0.16,
    sheenAmt: 0.20,
    wetness: 0.46,
    metalGrain: 0.0,
    bumpStrength: 0.14,
    puddleFlatten: 0.56,
    creviceAo: 0.24,
    aerialColor: 0x2a1f42,
    aerialNear: 15.0,
    aerialFar: 68.0,
    aerialMax: 0.24,
    mistColor: 0x3b284d,
    mistNear: 10.0,
    mistFar: 42.0,
    mistHeight: 2.1,
    mistMax: 0.18,
  },
  gagazet: {
    spec: 0xbce8ff,
    sparkle: 0xf6fcff,
    sparkleAmt: 0.62,
    sheenAmt: 0.28,
    wetness: 0.28,
    metalGrain: 0.0,
    bumpStrength: 0.16,
    puddleFlatten: 0.35,
    creviceAo: 0.20,
    aerialColor: 0x26486e,
    aerialNear: 14.0,
    aerialFar: 62.0,
    aerialMax: 0.26,
    mistColor: 0x6ba2cc,
    mistNear: 9.0,
    mistFar: 38.0,
    mistHeight: 2.2,
    mistMax: 0.20,
  },
  fahrenheit: {
    spec: 0xfff0cc,
    sparkle: 0xfff9ea,
    sparkleAmt: 0.20,
    sheenAmt: 0.34,
    wetness: 0.08,
    metalGrain: 0.52,
    bumpStrength: 0.12,
    puddleFlatten: 0.10,
    creviceAo: 0.22,
    aerialColor: 0x6ea6d8,
    aerialNear: 18.0,
    aerialFar: 82.0,
    aerialMax: 0.22,
    mistColor: 0x9ac6e8,
    mistNear: 15.0,
    mistFar: 58.0,
    mistHeight: 1.6,
    mistMax: 0.12,
  },
  zanarkand: {
    spec: 0xdebaff,
    sparkle: 0xffe6ac,
    sparkleAmt: 0.22,
    sheenAmt: 0.30,
    wetness: 0.58,
    metalGrain: 0.0,
    bumpStrength: 0.15,
    puddleFlatten: 0.68,
    creviceAo: 0.26,
    aerialColor: 0x2a1d48,
    aerialNear: 14.0,
    aerialFar: 64.0,
    aerialMax: 0.24,
    mistColor: 0x45326b,
    mistNear: 9.5,
    mistFar: 40.0,
    mistHeight: 2.3,
    mistMax: 0.20,
  },
  'dreams-end': {
    spec: 0x8aeaff,
    sparkle: 0xffca7a,
    sparkleAmt: 0.28,
    sheenAmt: 0.34,
    wetness: 0.60,
    metalGrain: 0.0,
    bumpStrength: 0.16,
    puddleFlatten: 0.32,
    creviceAo: 0.25,
    aerialColor: 0x4b1a1e,
    aerialNear: 15.0,
    aerialFar: 66.0,
    aerialMax: 0.25,
    mistColor: 0x7a2b20,
    mistNear: 10.0,
    mistFar: 42.0,
    mistHeight: 2.4,
    mistMax: 0.22,
  },
};

const f32 = (n: number): string => (Number.isInteger(n) ? `${n}.0` : n.toFixed(4));

function buildBiomeReliefChunk(biome: SpiraStageBiome, cfg: StageBiomeLook): string {
  switch (biome) {
    case 'gagazet':
      return [
        // Sculpted wind-carved alpine snow ripples (sastrugi) + glazed blue-ice specular veins
        '  vec2 stSnowUv = vec2( stWp.x * 0.86 + stWp.z * 0.51, -stWp.x * 0.51 + stWp.z * 0.86 );',
        '  float stSasA = spiraNoise2( stSnowUv * vec2( 0.72, 2.35 ) );',
        '  float stSasB = spiraRidge2( stSnowUv * vec2( 1.85, 5.40 ) + vec2( stSasA * 0.72, stSasA * 0.35 ) );',
        '  vec2 stTri = spiraTriDualOctave( stWp, stTriW, 1.35, 4.80 );',
        '  stStageHeight = mix( stTri.x * 0.60 + stTri.y * 0.40, stSasA * 0.54 + stSasB * 0.46, stStageUp );',
        '  float stIcePatch = smoothstep( 0.54, 0.82, spiraFbm2( stSnowUv * vec2( 0.48, 1.05 ) + vec2( 3.7, 1.9 ) ) );',
        '  stStageVein = stIcePatch * smoothstep( 0.36, 0.80, stSasB ) * ( 0.35 + 0.65 * stStageUp );',
        '  stStageWet = stStageVein * 0.88;',
        '  stStageCrevice = clamp( ( 1.0 - smoothstep( 0.16, 0.50, stStageHeight ) ) * ( 0.45 + 0.55 * stStageUp ), 0.0, 1.0 );',
        '  roughnessFactor = clamp( roughnessFactor * mix( 1.04, 0.30, stStageVein ), 0.16, 0.96 );',
        // Subtle shadow-blue snow scatter inside sastrugi troughs so alpine snow reads powdery and luminous
        '  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.74, 0.86, 1.06 ), stStageCrevice * 0.26 );',
      ].join('\n');

    case 'zanarkand':
      return [
        // Chiseled ancient marble micro-grain, damp twilight stone puddles & mossy mortar crevice darkening
        '  vec2 stTri = spiraTriDualOctave( stWp, stTriW, 1.65, 5.80 );',
        '  vec2 stTile = abs( fract( stWp.xz * 0.52 + vec2( 0.16, 0.24 ) * ( stTri.x - 0.5 ) ) - 0.5 ) * 2.0;',
        '  float stMortar = smoothstep( 0.88, 0.985, max( stTile.x, stTile.y ) ) * stStageUp;',
        '  float stCrack = pow( clamp( 1.0 - spiraRidge2( stWp.xz * 2.15 + stTri.x * 0.85 ), 0.0, 1.0 ), 3.0 ) * 0.58 * stStageUp;',
        '  stStageCrevice = clamp( stMortar * 0.88 + stCrack + ( 1.0 - smoothstep( 0.18, 0.48, stTri.y ) ) * 0.24, 0.0, 1.0 );',
        '  stStageHeight = ( stTri.x * 0.55 + stTri.y * 0.45 ) - stStageCrevice * 0.42;',
        `  float stPuddle = smoothstep( 0.46, 0.78, spiraFbm2( stWp.xz * 0.36 + vec2( 4.2, -2.7 ) ) ) * stStageUp * ${f32(cfg.wetness)};`,
        '  stStageWet = clamp( stPuddle * ( 1.0 - stMortar * 0.35 ), 0.0, 1.0 );',
        '  stStageVein = stStageWet;',
        '  roughnessFactor = clamp( mix( roughnessFactor * ( 0.92 + stTri.y * 0.16 ), 0.16, stStageWet * 0.86 ), 0.14, 0.96 );',
        '  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.66, 0.74, 0.64 ), stStageCrevice * 0.38 );',
        '  diffuseColor.rgb *= ( 1.0 - stStageWet * 0.14 );',
      ].join('\n');

    case 'fahrenheit':
      return [
        // Brushed directional titanium deck sheen, subtle riveted panel seam micro-relief & metallic edge glint
        '  float stBrush = spiraNoise2( vec2( stWp.x * 16.0, stWp.z * 2.4 ) ) * 0.62 + spiraNoise2( vec2( stWp.x * 36.0, stWp.z * 4.8 ) ) * 0.38;',
        '  vec2 stTri = spiraTriDualOctave( stWp, stTriW, 2.10, 7.20 );',
        '  vec2 stPanel = fract( stWp.xz * 0.64 );',
        '  vec2 stEdgeD = min( stPanel, 1.0 - stPanel );',
        '  float stSeam = ( 1.0 - smoothstep( 0.014, 0.040, min( stEdgeD.x, stEdgeD.y ) ) ) * stStageUp;',
        '  vec2 stRivetPt = abs( stPanel - clamp( floor( stPanel * 2.0 ) * 0.86 + 0.07, 0.07, 0.93 ) );',
        '  float stRivet = ( 1.0 - smoothstep( 0.016, 0.036, length( stRivetPt ) ) ) * stStageUp;',
        '  float stBevel = ( 1.0 - smoothstep( 0.040, 0.088, min( stEdgeD.x, stEdgeD.y ) ) ) * ( 1.0 - stSeam ) * stStageUp;',
        '  stStageCrevice = clamp( stSeam * 0.92 + ( 1.0 - smoothstep( 0.20, 0.46, stTri.y ) ) * 0.16, 0.0, 1.0 );',
        '  stStageVein = clamp( stBevel * 0.85 + stRivet * 0.75, 0.0, 1.0 );',
        '  stStageHeight = mix( stTri.x * 0.52 + stTri.y * 0.48, stBrush * 0.38 + stTri.y * 0.24 + stRivet * 0.36 - stSeam * 0.48, stStageUp );',
        `  stStageMetal = 1.0 + ( stBrush * 0.42 + stStageVein * 0.45 ) * ${f32(cfg.metalGrain)};`,
        '  roughnessFactor = clamp( roughnessFactor * mix( 0.80, 1.08, 1.0 - stBrush ) - stStageVein * 0.18 + stSeam * 0.14, 0.16, 0.95 );',
        '  diffuseColor.rgb *= ( 1.0 - stStageCrevice * 0.26 );',
      ].join('\n');

    case 'dreams-end':
      return [
        // Fractured iridescent Farplane crystal slabs with subtle molten gold-crimson micro-veins
        '  vec2 stWarp = vec2( spiraNoise2( stWp.xz * 0.85 + vec2( 1.3, 4.1 ) ), spiraNoise2( stWp.xz * 0.85 + vec2( 7.9, 2.6 ) ) );',
        '  float stSlabA = spiraRidge2( stWp.xz * 0.92 + stWarp * 0.56 );',
        '  float stSlabB = spiraRidge2( stWp.xz * 2.35 - stWarp * 0.42 );',
        '  vec2 stTri = spiraTriDualOctave( stWp, stTriW, 1.45, 5.20 );',
        '  float stFissure = smoothstep( 0.80, 0.975, stSlabA ) * ( 0.48 + 0.52 * stSlabB );',
        '  float stCrystalStep = floor( stSlabA * 5.0 ) * 0.12 + stSlabB * 0.46;',
        '  stStageHeight = mix( stTri.x * 0.55 + stTri.y * 0.45, stCrystalStep * 0.60 + stTri.y * 0.40 - stFissure * 0.46, stStageUp );',
        '  stStageCrevice = clamp( stFissure * 0.86 + ( 1.0 - smoothstep( 0.20, 0.50, stTri.x ) ) * 0.22, 0.0, 1.0 );',
        '  float stVeinPulse = 0.62 + 0.38 * sin( uSpiraStageTime * 1.45 + stWp.x * 1.1 + stWp.z * 0.9 );',
        '  stStageVein = smoothstep( 0.85, 0.985, stSlabA ) * stVeinPulse * ( 0.45 + 0.55 * stStageUp );',
        `  stStageWet = smoothstep( 0.36, 0.78, stSlabB ) * stStageUp * ${f32(cfg.wetness)};`,
        '  roughnessFactor = clamp( mix( roughnessFactor * 0.88, 0.18, stStageWet * 0.74 ) + stFissure * 0.14, 0.15, 0.95 );',
        '  diffuseColor.rgb *= ( 1.0 - stStageCrevice * 0.28 );',
      ].join('\n');

    case 'campfire':
      return [
        // Weathered cracked Zanarkand flagstones with warm damp firelit crevice sheen
        '  vec2 stTri = spiraTriDualOctave( stWp, stTriW, 1.75, 6.00 );',
        '  vec2 stFlag = abs( fract( stWp.xz * 0.62 + vec2( 0.08, 0.11 ) * ( stTri.x - 0.5 ) ) - 0.5 ) * 2.0;',
        '  float stMortar = smoothstep( 0.87, 0.985, max( stFlag.x, stFlag.y ) ) * stStageUp;',
        '  float stCrack = smoothstep( 0.80, 0.975, spiraRidge2( stWp.xz * 2.55 + stTri.x * 0.68 ) ) * 0.58 * stStageUp;',
        '  stStageCrevice = clamp( stMortar * 0.88 + stCrack * 0.72 + ( 1.0 - smoothstep( 0.18, 0.48, stTri.y ) ) * 0.24, 0.0, 1.0 );',
        '  stStageHeight = ( stTri.x * 0.52 + stTri.y * 0.48 ) - stStageCrevice * 0.44;',
        `  stStageWet = clamp( smoothstep( 0.45, 0.78, spiraFbm2( stWp.xz * 0.48 + vec2( 2.1, -1.6 ) ) ) * stStageUp * ${f32(cfg.wetness)} + stMortar * 0.30, 0.0, 1.0 );`,
        '  stStageVein = clamp( stMortar * 0.65 + stStageWet * 0.55, 0.0, 1.0 );',
        '  roughnessFactor = clamp( mix( roughnessFactor * ( 0.93 + stTri.y * 0.14 ), 0.22, stStageWet * 0.68 ), 0.18, 0.96 );',
        '  diffuseColor.rgb *= ( 1.0 - stStageCrevice * 0.34 );',
      ].join('\n');
  }
}

function buildBiomeAccentLightChunk(biome: SpiraStageBiome): string {
  switch (biome) {
    case 'gagazet':
      return [
        // Cool glacial snow subsurface scatter in crevices + glazed blue-ice specular lift
        '  reflectedLight.indirectDiffuse += vec3( 0.14, 0.30, 0.52 ) * stStageCrevice * stStageUp * 0.16 * stGuard;',
        '  reflectedLight.indirectSpecular += vec3( 0.64, 0.88, 1.0 ) * stStageVein * ( 0.24 + 0.76 * stFres ) * stGuard * 0.22;',
      ].join('\n');
    case 'zanarkand':
      return [
        // Damp twilight stone puddles reflecting violet-amber sanctuary sky
        '  vec3 stPuddleSky = mix( vec3( 0.78, 0.62, 1.0 ), vec3( 1.0, 0.82, 0.54 ), clamp( stFres * 1.15, 0.0, 1.0 ) );',
        '  reflectedLight.indirectSpecular += stPuddleSky * stStageWet * ( 0.26 + 0.74 * stFres ) * stGuard * 0.28;',
      ].join('\n');
    case 'fahrenheit':
      return [
        // Warm sunlit metallic edge glint along hull panel bevels & rivets
        '  reflectedLight.directSpecular += vec3( 1.0, 0.93, 0.78 ) * stStageVein * ( 0.25 + 0.75 * stFres ) * stGuard * 0.24;',
      ].join('\n');
    case 'dreams-end':
      return [
        // Subtle molten amber-gold & Farplane cyan hairline crystal seams + iridescent cyan grazing sheen
        '  vec3 stMolten = mix( vec3( 0.92, 0.26, 0.10 ), vec3( 1.0, 0.78, 0.34 ), smoothstep( 0.25, 0.85, stStageVein ) );',
        '  float stCyanHair = smoothstep( 0.88, 0.99, spiraRidge2( vSpiraWorldPos.xz * 1.95 - vec2( 2.4, -3.1 ) ) )',
        '    * ( 0.55 + 0.45 * cos( uSpiraStageTime * 1.15 - vSpiraWorldPos.x * 0.8 + vSpiraWorldPos.z * 1.2 ) ) * stStageUp;',
        '  reflectedLight.directDiffuse += ( stMolten * stStageVein * 0.52 + vec3( 0.32, 0.90, 1.0 ) * stCyanHair * 0.42 ) * stGuard;',
        '  vec3 stIrid = mix( vec3( 0.42, 0.90, 1.0 ), vec3( 1.0, 0.70, 0.38 ), stFres );',
        '  reflectedLight.indirectSpecular += stIrid * stStageWet * stFres * stGuard * 0.24;',
      ].join('\n');
    case 'campfire':
      return [
        // Warm damp firelit flagstone crevice sheen
        '  reflectedLight.indirectSpecular += vec3( 1.0, 0.68, 0.36 ) * stStageVein * ( 0.20 + 0.80 * stFres ) * stGuard * 0.22;',
      ].join('\n');
  }
}

/**
 * Patches a `MeshStandardMaterial` belonging to an authentic FFX HD 3D stage with
 * world-space analytical triplanar micro-normal relief, micro-roughness variation,
 * micro-crevice AO darkening, highlight-safe sparkle, and height-weighted ground mist
 * while fully preserving its 4x CUDA Real-ESRGAN albedo, normalMap, roughnessMap, and aoMap.
 */
export function patchSpiraStagePbr(mat: MeshStandardMaterial, biome: SpiraStageBiome): void {
  const cfg = BIOME_TINTS[biome];
  const specCol = new Color(cfg.spec);
  const sparkCol = new Color(cfg.sparkle);
  const aerialCol = new Color(cfg.aerialColor);
  const mistCol = new Color(cfg.mistColor);
  const tag = `spira-stage-pbr3:${biome}`;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  const reliefChunk = buildBiomeReliefChunk(biome, cfg);
  const accentLightChunk = buildBiomeAccentLightChunk(biome);

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);
    shader.uniforms['uSpiraStageTime'] = STAGE_TIME_UNIFORM;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSpiraWorldPos;\nvarying vec3 vSpiraWorldNorm;',
      )
      .replace(
        '#include <worldpos_vertex>',
        [
          '#include <worldpos_vertex>',
          'vec4 spiraWp = modelMatrix * vec4( transformed, 1.0 );',
          'vSpiraWorldPos = spiraWp.xyz;',
          'vSpiraWorldNorm = normalize( mat3( modelMatrix ) * objectNormal );',
        ].join('\n'),
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        [
          '#include <common>',
          'uniform float uSpiraStageTime;',
          'varying vec3 vSpiraWorldPos;',
          'varying vec3 vSpiraWorldNorm;',
          'float spiraHash31( vec3 p ) {',
          '  p = fract( p * 0.1031 );',
          '  p += dot( p, p.yzx + 33.33 );',
          '  return fract( ( p.x + p.y ) * p.z );',
          '}',
          'float spiraNoise2( vec2 p ) {',
          '  vec2 i = floor( p );',
          '  vec2 f = fract( p );',
          '  f = f * f * ( 3.0 - 2.0 * f );',
          '  float a = spiraHash31( vec3( i, 1.0 ) );',
          '  float b = spiraHash31( vec3( i + vec2( 1.0, 0.0 ), 1.0 ) );',
          '  float c = spiraHash31( vec3( i + vec2( 0.0, 1.0 ), 1.0 ) );',
          '  float d = spiraHash31( vec3( i + vec2( 1.0, 1.0 ), 1.0 ) );',
          '  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );',
          '}',
          'float spiraFbm2( vec2 p ) {',
          '  float n = spiraNoise2( p ) * 0.65;',
          '  p = mat2( 0.8, 0.6, -0.6, 0.8 ) * p * 2.06 + vec2( 1.7, 9.2 );',
          '  n += spiraNoise2( p ) * 0.35;',
          '  return n;',
          '}',
          'float spiraRidge2( vec2 p ) {',
          '  return 1.0 - abs( spiraNoise2( p ) * 2.0 - 1.0 );',
          '}',
          'float spiraTriSample( vec3 wp, vec3 w, float sc ) {',
          '  return spiraNoise2( wp.yz * sc ) * w.x + spiraNoise2( wp.xz * sc ) * w.y + spiraNoise2( wp.xy * sc ) * w.z;',
          '}',
          'vec2 spiraTriDualOctave( vec3 wp, vec3 w, float scA, float scB ) {',
          '  float a = spiraTriSample( wp, w, scA );',
          '  float b = spiraTriSample( wp + vec3( 3.1, 1.7, 5.3 ), w, scB );',
          '  return vec2( a, b );',
          '}',
        ].join('\n'),
      )
      .replace(
        '#include <roughnessmap_fragment>',
        [
          '#include <roughnessmap_fragment>',
          'float stStageHeight = 0.0;',
          'float stStageCrevice = 0.0;',
          'float stStageWet = 0.0;',
          'float stStageVein = 0.0;',
          'float stStageUp = 0.0;',
          'float stStageMetal = 1.0;',
          '{',
          '  vec3 stWp = vSpiraWorldPos;',
          '  vec3 stWn = normalize( vSpiraWorldNorm );',
          '  vec3 stTriW = pow( abs( stWn ), vec3( 4.0 ) );',
          '  stTriW /= ( stTriW.x + stTriW.y + stTriW.z + 1e-5 );',
          '  stStageUp = smoothstep( 0.22, 0.88, abs( stWn.y ) );',
          reliefChunk,
          '}',
        ].join('\n'),
      )
      .replace(
        '#include <normal_fragment_maps>',
        [
          '#include <normal_fragment_maps>',
          '{',
          // Analytical screen-space surface-gradient bump perturbation (Mikkelsen formulation)
          '  vec3 stSurfPos = -vViewPosition;',
          '  vec3 stSigmaX = dFdx( stSurfPos );',
          '  vec3 stSigmaY = dFdy( stSurfPos );',
          '  float stHdx = dFdx( stStageHeight );',
          '  float stHdy = dFdy( stStageHeight );',
          '  vec3 stR1 = cross( stSigmaY, normal );',
          '  vec3 stR2 = cross( normal, stSigmaX );',
          '  float stDet = dot( stSigmaX, stR1 );',
          '  if ( abs( stDet ) > 1e-7 ) {',
          '    vec3 stSurfGrad = ( stHdx * stR1 + stHdy * stR2 ) / stDet;',
          '    float stGradLen = length( stSurfGrad );',
          '    if ( stGradLen > 2.2 ) stSurfGrad *= ( 2.2 / stGradLen );',
          '    float stBumpFade = 1.0 - smoothstep( 14.0, 46.0, length( vViewPosition ) );',
          `    float stPuddleDamp = 1.0 - stStageWet * ${f32(cfg.puddleFlatten)};`,
          `    float stBumpAmt = ${f32(cfg.bumpStrength)} * stBumpFade * stPuddleDamp;`,
          '    normal = normalize( normal - stSurfGrad * stBumpAmt );',
          '  }',
          '}',
        ].join('\n'),
      )
      .replace(
        '#include <lights_fragment_end>',
        [
          '#include <lights_fragment_end>',
          '{',
          '  vec3 stV = normalize( vViewPosition );',
          '  float stNdotV = clamp( dot( normal, stV ), 0.0, 1.0 );',
          '  float stFres = pow( 1.0 - stNdotV, 3.1 );',
          '  float stGloss = 1.0 - clamp( roughnessFactor, 0.0, 1.0 );',
          // Micro-crevice AO darkening on ambient/indirect diffuse bounce for tactile stone/snow/hull joints
          `  reflectedLight.indirectDiffuse *= ( 1.0 - stStageCrevice * ${f32(cfg.creviceAo)} );`,
          // Highlight-safe specular guard so micro-sparkle & sheen never clip or blow out highlights
          '  float stSpecCur = dot( reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3( 0.2126, 0.7152, 0.0722 ) );',
          '  float stGuard = 1.0 / ( 1.0 + max( stSpecCur, 0.0 ) * 0.95 );',
          // Grazing biome specular sheen (wet ancient stone, polished steel, icy frost rim, hearth bounce)
          '  float stSheenMask = stFres * ( 0.34 + 0.66 * max( stGloss, stStageWet * 0.72 ) ) * ( 0.35 + 0.65 * stStageUp ) * stStageMetal;',
          `  reflectedLight.indirectSpecular += vec3( ${f32(specCol.r)}, ${f32(specCol.g)}, ${f32(specCol.b)} ) * stSheenMask * stGuard * ${f32(cfg.sheenAmt)};`,
          accentLightChunk,
          // Dual-scale view-dependent high-frequency micro-facet snow/ice/mineral/metal diamond glint
          '  float stBright = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );',
          '  vec3 stCellA = floor( vSpiraWorldPos * 16.0 + stV * 1.4 );',
          '  vec3 stCellB = floor( vSpiraWorldPos * 34.0 + stV * 2.1 );',
          '  float stRndA = spiraHash31( stCellA );',
          '  float stRndB = spiraHash31( stCellB );',
          '  float stTwA = 0.55 + 0.45 * sin( uSpiraStageTime * 2.6 + stRndA * 40.0 );',
          '  float stTwB = 0.50 + 0.50 * cos( uSpiraStageTime * 3.8 + stRndB * 62.0 );',
          '  float stSpark = ( smoothstep( 0.964, 0.999, stRndA ) * stTwA + smoothstep( 0.976, 0.999, stRndB ) * stTwB * 0.74 )',
          '    * ( stStageUp * 0.75 + 0.25 * stFres )',
          `    * smoothstep( 0.15, 0.60, stBright + stStageWet * 0.28 + stStageVein * 0.22 + ${f32(cfg.metalGrain * 0.25)} );`,
          `  reflectedLight.directSpecular += vec3( ${f32(sparkCol.r)}, ${f32(sparkCol.g)}, ${f32(sparkCol.b)} ) * min( stSpark * stStageMetal, 0.95 ) * stGuard * ${f32(cfg.sparkleAmt)};`,
          '}',
        ].join('\n'),
      )
      .replace(
        '#include <opaque_fragment>',
        [
          '#include <opaque_fragment>',
          '{',
          '  float stCamDist = length( vViewPosition );',
          `  float stDepth = smoothstep( ${f32(cfg.aerialNear)}, ${f32(cfg.aerialFar)}, stCamDist );`,
          '  float stHeightMask = mix( 1.0, exp( -max( vSpiraWorldPos.y + 1.2, 0.0 ) * 0.065 ), 0.55 );',
          `  float stAerial = clamp( stDepth * stHeightMask * ${f32(cfg.aerialMax)}, 0.0, ${f32(cfg.aerialMax)} );`,
          `  gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( ${f32(aerialCol.r)}, ${f32(aerialCol.g)}, ${f32(aerialCol.b)} ), stAerial );`,
          // Soft height-weighted drifting ground mist blend hugging the far/mid arena floor
          `  float stMistDist = smoothstep( ${f32(cfg.mistNear)}, ${f32(cfg.mistFar)}, stCamDist );`,
          `  float stMistH = 1.0 - smoothstep( -0.35, ${f32(cfg.mistHeight)}, vSpiraWorldPos.y );`,
          '  float stMistWisp = 0.68 + 0.32 * spiraNoise2( vSpiraWorldPos.xz * 0.14 + vec2( uSpiraStageTime * 0.045, -uSpiraStageTime * 0.025 ) );',
          `  float stGroundMist = clamp( stMistDist * stMistH * stMistWisp * ${f32(cfg.mistMax)}, 0.0, ${f32(cfg.mistMax)} );`,
          `  gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( ${f32(mistCol.r)}, ${f32(mistCol.g)}, ${f32(mistCol.b)} ), stGroundMist );`,
          '}',
        ].join('\n'),
      );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// 2026 Real 1K Quixel-Grade PBR Walkable Arena Floor Builder
// ---------------------------------------------------------------------------

interface RealPbrFloorConfig {
  readonly pack: SpiraPbrPackId;
  readonly defaultRepeat: number;
  readonly normalScale: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly envMapIntensity: number;
  readonly color: number;
  readonly edgeNoiseAmp: number;
  readonly scorchCenter: boolean;
}

const REAL_PBR_FLOOR_CFG: Readonly<Record<SpiraStageBiome, RealPbrFloorConfig>> = {
  campfire: {
    pack: 'zanarkand-stone',
    defaultRepeat: 7,
    normalScale: 1.35,
    roughness: 0.94,
    metalness: 0.06,
    envMapIntensity: 0.62,
    color: 0xf4ece2,
    edgeNoiseAmp: 0.14,
    scorchCenter: true,
  },
  gagazet: {
    pack: 'gagazet-snow',
    defaultRepeat: 7,
    normalScale: 1.35,
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.72,
    color: 0xeef6ff,
    edgeNoiseAmp: 0.15,
    scorchCenter: false,
  },
  zanarkand: {
    pack: 'zanarkand-marble',
    defaultRepeat: 7,
    normalScale: 1.32,
    roughness: 0.88,
    metalness: 0.14,
    envMapIntensity: 0.78,
    color: 0xf5eeff,
    edgeNoiseAmp: 0.10,
    scorchCenter: false,
  },
  fahrenheit: {
    pack: 'fahrenheit-deck',
    defaultRepeat: 6,
    normalScale: 1.28,
    roughness: 0.84,
    metalness: 0.42,
    envMapIntensity: 0.88,
    color: 0xf0f4fa,
    edgeNoiseAmp: 0.06,
    scorchCenter: false,
  },
  'dreams-end': {
    pack: 'dreams-end-crystal',
    defaultRepeat: 7,
    normalScale: 1.40,
    roughness: 0.86,
    metalness: 0.18,
    envMapIntensity: 0.80,
    color: 0xf6eef8,
    edgeNoiseAmp: 0.14,
    scorchCenter: false,
  },
};

export interface SpiraRealPbrFloorOptions {
  readonly radius?: number;
  readonly repeat?: number;
  readonly y?: number;
}

export interface SpiraRealPbrFloorHandle {
  readonly mesh: Mesh;
  dispose(): void;
}

/**
 * Builds a high-detail walkable arena disc (`CircleGeometry(radius, 96)`, `receiveShadow = true`)
 * textured with our baked 1024x1024 seamless Quixel-grade PBR material packs, augmented with
 * `patchSpiraStagePbr(mat, biome)` (snow sparkles, wet marble specular, brushed steel grain,
 * molten amber/cyan crystal fissures) and an organic radial outer-edge alpha fade so the crisp
 * 1K floor blends invisibly into the surrounding Spira terrain & painted panorama.
 */
export function createSpiraRealPbrFloor(
  biome: SpiraStageBiome,
  opts?: SpiraRealPbrFloorOptions,
): SpiraRealPbrFloorHandle {
  const cfg = REAL_PBR_FLOOR_CFG[biome];
  const radius = Math.max(2, opts?.radius ?? 22);
  const repeat = opts?.repeat ?? cfg.defaultRepeat;
  const y = opts?.y ?? 0.004;

  const geo = new CircleGeometry(radius, 96);
  geo.rotateX(-Math.PI / 2);

  const pbr = createSpiraPbrMaterial(cfg.pack, {
    repeatX: repeat,
    repeatY: repeat,
    normalScale: cfg.normalScale,
    roughness: cfg.roughness,
    metalness: cfg.metalness,
    envMapIntensity: cfg.envMapIntensity,
    color: cfg.color,
    side: FrontSide,
  });

  const mat = pbr.material;
  mat.name = `spira-pbr-floor-mat:${biome}`;
  mat.transparent = true;
  mat.depthWrite = true;

  patchSpiraStagePbr(mat, biome);

  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const floorTag = `spira-pbr-floor:${biome}:${radius.toFixed(2)}`;

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);

    if (cfg.scorchCenter) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        [
          '#include <map_fragment>',
          '{',
          '  float stScorchR = length( vSpiraWorldPos.xz );',
          '  float stScorchNoise = spiraFbm2( vSpiraWorldPos.xz * 0.65 + vec2( 1.3, 2.7 ) );',
          '  float stScorchMask = 1.0 - smoothstep( 0.7, 3.8, stScorchR + ( stScorchNoise - 0.5 ) * 1.1 );',
          '  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.56, 0.50, 0.46 ), stScorchMask * 0.68 );',
          '}',
        ].join('\n'),
      );
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      [
        '{',
        '  float stFloorR = length( vSpiraWorldPos.xz );',
        `  float stEdgeN = ( spiraFbm2( vSpiraWorldPos.xz * 0.22 + vec2( 1.7, -2.3 ) ) - 0.5 ) * ${f32(radius * cfg.edgeNoiseAmp)};`,
        `  float stEdgeAlpha = smoothstep( ${f32(radius)}, ${f32(radius * 0.62)}, stFloorR + stEdgeN );`,
        '  if ( stEdgeAlpha < 0.008 ) discard;',
        '  gl_FragColor.a *= stEdgeAlpha;',
        '}',
        '#include <tonemapping_fragment>',
      ].join('\n'),
    );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${floorTag}`;
  mat.needsUpdate = true;

  const mesh = new Mesh(geo, mat);
  mesh.name = `spira-pbr-floor:${biome}`;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    dispose(): void {
      geo.dispose();
      pbr.dispose();
      mesh.removeFromParent();
    },
  };
}
