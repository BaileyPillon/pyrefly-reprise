/**
 * 2026 Biome-Intelligent Stage PBR Shader (`src/engine/spira3d/SpiraStageLook.ts`).
 *
 * Augments our 4x CUDA Real-ESRGAN + Normal/ORM remastered Square Enix FFX HD 3D stages
 * with procedural micro-surface realism running at 60 fps in WebGL2:
 *  - `gagazet`: view-dependent glistening alpine snow diamond micro-facet sparkles & frost rim
 *  - `zanarkand`: polished ancient sanctuary marble specular sheen & golden-violet bounce
 *  - `dreams-end`: crystalline iridescent Farplane floor reflection shimmer on flat stone
 *  - `fahrenheit`: crisp high-altitude sky/sun brushed-metal specular glint on hull plates
 *  - `campfire`: warm hearth mineral micro-sparkle & stone crevice contrast
 */

import { Color, type MeshStandardMaterial } from 'three';

export type SpiraStageBiome = 'campfire' | 'gagazet' | 'fahrenheit' | 'zanarkand' | 'dreams-end';

const STAGE_TIME_UNIFORM = { value: 0 };

/** Advance shared stage micro-detail clock once per frame (drives subtle snow glint & Farplane sheen). */
export function updateSpiraStageTime(clockSec: number): void {
  STAGE_TIME_UNIFORM.value = clockSec;
}

const BIOME_TINTS: Readonly<Record<SpiraStageBiome, { spec: number; sparkle: number; sparkleAmt: number; sheenAmt: number }>> = {
  campfire: { spec: 0xffb368, sparkle: 0xffd796, sparkleAmt: 0.14, sheenAmt: 0.16 },
  gagazet: { spec: 0xb8e6ff, sparkle: 0xffffff, sparkleAmt: 0.58, sheenAmt: 0.22 },
  fahrenheit: { spec: 0xffeec8, sparkle: 0xfff8e6, sparkleAmt: 0.10, sheenAmt: 0.28 },
  zanarkand: { spec: 0xdab8ff, sparkle: 0xffe4a8, sparkleAmt: 0.18, sheenAmt: 0.26 },
  'dreams-end': { spec: 0x8ce8ff, sparkle: 0xffc876, sparkleAmt: 0.24, sheenAmt: 0.30 },
};

const f32 = (n: number): string => (Number.isInteger(n) ? `${n}.0` : n.toFixed(4));

/**
 * Patches a `MeshStandardMaterial` belonging to an authentic FFX HD 3D stage with
 * world-space micro-detail specular sheen and biome-specific surface intelligence
 * while fully preserving its 4x CUDA Real-ESRGAN albedo, normalMap, roughnessMap, and aoMap.
 */
export function patchSpiraStagePbr(mat: MeshStandardMaterial, biome: SpiraStageBiome): void {
  const cfg = BIOME_TINTS[biome];
  const specCol = new Color(cfg.spec);
  const sparkCol = new Color(cfg.sparkle);
  const tag = `spira-stage-pbr1:${biome}`;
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
        ].join('\n'),
      )
      .replace(
        '#include <lights_fragment_end>',
        [
          '#include <lights_fragment_end>',
          '{',
          '  vec3 stV = normalize( vViewPosition );',
          '  float stNdotV = clamp( dot( normal, stV ), 0.0, 1.0 );',
          '  float stFres = pow( 1.0 - stNdotV, 3.2 );',
          '  float stUp = smoothstep( 0.25, 0.88, abs( vSpiraWorldNorm.y ) );',
          '  float stGloss = 1.0 - clamp( roughnessFactor, 0.0, 1.0 );',
          // Grazing biome specular sheen (wet ancient marble, polished steel, icy floor, warm hearth bounce)
          `  reflectedLight.indirectSpecular += vec3( ${f32(specCol.r)}, ${f32(specCol.g)}, ${f32(specCol.b)} ) * stFres * ( 0.35 + 0.65 * stGloss ) * ( 0.35 + 0.65 * stUp ) * ${f32(cfg.sheenAmt)};`,
          // View-dependent high-frequency micro-facet snow/mineral diamond glint!
          '  float stBright = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );',
          '  vec3 stCell = floor( vSpiraWorldPos * 16.0 + stV * 1.4 );',
          '  float stRnd = spiraHash31( stCell );',
          '  float stTwinkle = 0.55 + 0.45 * sin( uSpiraStageTime * 2.8 + stRnd * 40.0 );',
          '  float stSpark = smoothstep( 0.968, 0.999, stRnd ) * stTwinkle * stUp * smoothstep( 0.22, 0.68, stBright );',
          `  reflectedLight.directSpecular += vec3( ${f32(sparkCol.r)}, ${f32(sparkCol.g)}, ${f32(sparkCol.b)} ) * stSpark * ${f32(cfg.sparkleAmt)};`,
          '}',
        ].join('\n'),
      );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}
