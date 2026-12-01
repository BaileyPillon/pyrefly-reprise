/**
 * 2026 Biome-Intelligent Stage PBR Shader (`src/engine/spira3d/SpiraStageLook.ts`).
 *
 * Augments our 4x CUDA Real-ESRGAN + Normal/ORM remastered Square Enix FFX HD 3D stages
 * with procedural micro-surface realism & subtle aerial perspective running at 60 fps in WebGL2:
 *  - `gagazet`: dual-scale view-dependent alpine snow/ice diamond micro-facet sparkles & glacial depth haze
 *  - `zanarkand`: wet ancient sanctuary marble moisture sheen, micro-mineral glint & twilight aerial depth
 *  - `dreams-end`: crystalline iridescent Farplane floor moisture shimmer & crimson abyss perspective
 *  - `fahrenheit`: anisotropic brushed-metal & riveted steel plate glint + high-altitude sunlit aerial scatter
 *  - `campfire`: warm hearth mineral micro-sparkle, damp stone crevice sheen & twilight ruin depth
 */

import { Color, type MeshStandardMaterial } from 'three';
import { eyeCandy } from '../fx/EyeCandy.ts';

export type SpiraStageBiome = 'campfire' | 'gagazet' | 'fahrenheit' | 'zanarkand' | 'dreams-end';

const STAGE_TIME_UNIFORM = { value: 0 };

/** Advance shared stage micro-detail clock once per frame (drives subtle snow glint & Farplane sheen). */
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
  readonly aerialColor: number;
  readonly aerialNear: number;
  readonly aerialFar: number;
  readonly aerialMax: number;
}

const BIOME_TINTS: Readonly<Record<SpiraStageBiome, StageBiomeLook>> = {
  campfire: {
    spec: 0xffb66e,
    sparkle: 0xffdc9c,
    sparkleAmt: 0.16,
    sheenAmt: 0.18,
    wetness: 0.42,
    metalGrain: 0.0,
    aerialColor: 0x2a1f42,
    aerialNear: 15.0,
    aerialFar: 68.0,
    aerialMax: 0.24,
  },
  gagazet: {
    spec: 0xbce8ff,
    sparkle: 0xf6fcff,
    sparkleAmt: 0.56,
    sheenAmt: 0.25,
    wetness: 0.22,
    metalGrain: 0.0,
    aerialColor: 0x26486e,
    aerialNear: 14.0,
    aerialFar: 62.0,
    aerialMax: 0.26,
  },
  fahrenheit: {
    spec: 0xfff0cc,
    sparkle: 0xfff9ea,
    sparkleAmt: 0.18,
    sheenAmt: 0.30,
    wetness: 0.08,
    metalGrain: 0.46,
    aerialColor: 0x6ea6d8,
    aerialNear: 18.0,
    aerialFar: 82.0,
    aerialMax: 0.22,
  },
  zanarkand: {
    spec: 0xdebaff,
    sparkle: 0xffe6ac,
    sparkleAmt: 0.21,
    sheenAmt: 0.27,
    wetness: 0.52,
    metalGrain: 0.0,
    aerialColor: 0x2a1d48,
    aerialNear: 14.0,
    aerialFar: 64.0,
    aerialMax: 0.24,
  },
  'dreams-end': {
    spec: 0x8aeaff,
    sparkle: 0xffca7a,
    sparkleAmt: 0.26,
    sheenAmt: 0.31,
    wetness: 0.58,
    metalGrain: 0.0,
    aerialColor: 0x4b1a1e,
    aerialNear: 15.0,
    aerialFar: 66.0,
    aerialMax: 0.25,
  },
};

const f32 = (n: number): string => (Number.isInteger(n) ? `${n}.0` : n.toFixed(4));

/**
 * Patches a `MeshStandardMaterial` belonging to an authentic FFX HD 3D stage with
 * world-space micro-detail specular sheen, highlight-safe sparkle, and height-weighted
 * aerial perspective while fully preserving its 4x CUDA Real-ESRGAN albedo, normalMap,
 * roughnessMap, and aoMap.
 */
export function patchSpiraStagePbr(mat: MeshStandardMaterial, biome: SpiraStageBiome): void {
  const cfg = BIOME_TINTS[biome];
  const specCol = new Color(cfg.spec);
  const sparkCol = new Color(cfg.sparkle);
  const aerialCol = new Color(cfg.aerialColor);
  const tag = `spira-stage-pbr2:${biome}`;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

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
          '  float stUp = smoothstep( 0.22, 0.88, abs( vSpiraWorldNorm.y ) );',
          '  float stGloss = 1.0 - clamp( roughnessFactor, 0.0, 1.0 );',
          // Highlight-safe specular guard so micro-sparkle & sheen never clip or blow out highlights
          '  float stSpecCur = dot( reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3( 0.2126, 0.7152, 0.0722 ) );',
          '  float stGuard = 1.0 / ( 1.0 + max( stSpecCur, 0.0 ) * 0.95 );',
          // Organic wet-stone moisture patches & brushed riveted airship hull grain
          `  float stWet = smoothstep( 0.42, 0.80, spiraNoise2( vSpiraWorldPos.xz * 0.58 ) ) * stUp * ${f32(cfg.wetness)};`,
          '  float stRivet = ( 0.45 + 0.55 * abs( sin( vSpiraWorldPos.x * 9.5 + vSpiraWorldPos.z * 2.2 ) ) )',
          '    * ( 0.65 + 0.35 * smoothstep( 0.86, 0.99, abs( sin( vSpiraWorldPos.x * 3.2 ) * sin( vSpiraWorldPos.z * 3.2 ) ) ) );',
          `  float stMetalBoost = 1.0 + stRivet * ${f32(cfg.metalGrain)};`,
          // Grazing biome specular sheen (wet ancient stone, polished steel, icy frost rim, hearth bounce)
          '  float stSheenMask = stFres * ( 0.34 + 0.66 * max( stGloss, stWet * 0.72 ) ) * ( 0.35 + 0.65 * stUp ) * stMetalBoost;',
          `  reflectedLight.indirectSpecular += vec3( ${f32(specCol.r)}, ${f32(specCol.g)}, ${f32(specCol.b)} ) * stSheenMask * stGuard * ${f32(cfg.sheenAmt)};`,
          // Dual-scale view-dependent high-frequency micro-facet snow/ice/mineral/metal diamond glint
          '  float stBright = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );',
          '  vec3 stCellA = floor( vSpiraWorldPos * 16.0 + stV * 1.4 );',
          '  vec3 stCellB = floor( vSpiraWorldPos * 34.0 + stV * 2.1 );',
          '  float stRndA = spiraHash31( stCellA );',
          '  float stRndB = spiraHash31( stCellB );',
          '  float stTwA = 0.55 + 0.45 * sin( uSpiraStageTime * 2.6 + stRndA * 40.0 );',
          '  float stTwB = 0.50 + 0.50 * cos( uSpiraStageTime * 3.8 + stRndB * 62.0 );',
          '  float stSpark = ( smoothstep( 0.966, 0.999, stRndA ) * stTwA + smoothstep( 0.978, 0.999, stRndB ) * stTwB * 0.72 )',
          '    * ( stUp * 0.75 + 0.25 * stFres )',
          `    * smoothstep( 0.16, 0.62, stBright + stWet * 0.28 + ${f32(cfg.metalGrain * 0.25)} );`,
          `  reflectedLight.directSpecular += vec3( ${f32(sparkCol.r)}, ${f32(sparkCol.g)}, ${f32(sparkCol.b)} ) * min( stSpark * stMetalBoost, 0.95 ) * stGuard * ${f32(cfg.sparkleAmt)};`,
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
          '}',
        ].join('\n'),
      );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}
