/**
 * 2026 Filmic Matte-PBR Character & Boss Material System (`src/engine/spira3d/SpiraCharacterLook.ts`).
 *
 * Eliminates synthetic plastic/vinyl specular sheen across every Hero, Boss, and Aeon in WebGL2
 * while preserving crisp metallic reflections on armor, gold filigree, and signature weapons:
 *  1. Diffused Biome Sky + Bounce PMREM Environment (`SpiraStudioEnv`) with soft overcast bounce
 *     panels (zero harsh HDR white specular softboxes reflecting across faces or fabrics).
 *  2. Physically Grounded Surface Classification (`classifySpiraSurface` + `patchSpiraPbr`):
 *     - Matte `skin`, `cloth`, and `organic` surfaces enforce true matte roughness (`0.86..0.98`
 *       even through glossy baked GLB roughness maps), zero out spurious non-metal metalness,
 *       slash dielectric F0/F90 plastic glare and `envMapIntensity` (`0.14..0.22`), and replace
 *       glossy specular rim coats with soft albedo-masked painterly `indirectDiffuse` rim +
 *       warm subsurface shadow-terminator wrap.
 *     - `hair` surfaces add only a restrained, albedo-tinted Kajiya-Kay directional strand sheen.
 *     - `metal` and `weapon` surfaces preserve full authored metallic roughness, specular Fresnel,
 *       and studio reflections (`envMapIntensity: 0.66..0.76`), keeping Brotherhood's flowing
 *       water-crystal blade (`patchBrotherhoodWater`) gleaming crisply.
 */

import {
  BackSide,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Vector2,
  type Camera,
  type Texture,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

export type SpiraLookBiome =
  | 'gagazet'
  | 'fahrenheit'
  | 'zanarkand'
  | 'dreams-end'
  | 'macalania'
  | 'bevelle'
  | 'campfire'
  | 'studio';

export type SpiraMaterialSurface =
  | 'skin'
  | 'cloth'
  | 'hair'
  | 'leather'
  | 'metal'
  | 'weapon'
  | 'organic';

export interface BiomeEnvSpec {
  readonly zenith: number;
  readonly horizon: number;
  readonly ground: number;
  readonly keyPanel: number;
  readonly keyBoost: number;
  readonly rimPanel: number;
  readonly rimBoost: number;
  readonly fillPanel: number;
  readonly envIntensity: number;
  readonly rimTint: number;
  readonly rimStrength: number;
  readonly sssTint: number;
}

export const BIOME_ENV_SPECS: Readonly<Record<SpiraLookBiome, BiomeEnvSpec>> = {
  gagazet: {
    zenith: 0x0b1f44,
    horizon: 0x5c96c8,
    ground: 0x223850,
    keyPanel: 0xdceafb,
    keyBoost: 0.80,
    rimPanel: 0xf4cf94,
    rimBoost: 0.76,
    fillPanel: 0x82b4de,
    envIntensity: 0.24,
    rimTint: 0x9ee0ff,
    rimStrength: 0.085,
    sssTint: 0xdc9684,
  },
  fahrenheit: {
    zenith: 0x11458e,
    horizon: 0x8ec4eb,
    ground: 0x455668,
    keyPanel: 0xf6ebd8,
    keyBoost: 0.88,
    rimPanel: 0x94d8f5,
    rimBoost: 0.74,
    fillPanel: 0xb6d6f2,
    envIntensity: 0.28,
    rimTint: 0xffe4b3,
    rimStrength: 0.075,
    sssTint: 0xe6987e,
  },
  zanarkand: {
    zenith: 0x160f34,
    horizon: 0x644c98,
    ground: 0x221a38,
    keyPanel: 0xf2dcc4,
    keyBoost: 0.82,
    rimPanel: 0x90d6f5,
    rimBoost: 0.82,
    fillPanel: 0xc28ce6,
    envIntensity: 0.26,
    rimTint: 0xb6dfff,
    rimStrength: 0.095,
    sssTint: 0xe696a6,
  },
  'dreams-end': {
    zenith: 0x240b12,
    horizon: 0xa44222,
    ground: 0x321c26,
    keyPanel: 0xf4d2aa,
    keyBoost: 0.86,
    rimPanel: 0x7ad6f0,
    rimBoost: 0.86,
    fillPanel: 0xe08456,
    envIntensity: 0.26,
    rimTint: 0x8be4ff,
    rimStrength: 0.095,
    sssTint: 0xee8a68,
  },
  macalania: {
    zenith: 0x091d3a,
    horizon: 0x52accb,
    ground: 0x1c3c54,
    keyPanel: 0xd6eaf8,
    keyBoost: 0.78,
    rimPanel: 0x7ae8d0,
    rimBoost: 0.76,
    fillPanel: 0x7ab8e6,
    envIntensity: 0.24,
    rimTint: 0x8ceeff,
    rimStrength: 0.085,
    sssTint: 0xdc9484,
  },
  bevelle: {
    zenith: 0x130c29,
    horizon: 0x4d3b86,
    ground: 0x201836,
    keyPanel: 0xe4daf5,
    keyBoost: 0.80,
    rimPanel: 0xefa0d2,
    rimBoost: 0.78,
    fillPanel: 0x7cbde6,
    envIntensity: 0.25,
    rimTint: 0xd0b0ff,
    rimStrength: 0.09,
    sssTint: 0xe2929c,
  },
  campfire: {
    zenith: 0x18132c,
    horizon: 0xc46430,
    ground: 0x2a1812,
    keyPanel: 0xf0ab68,
    keyBoost: 0.96,
    rimPanel: 0x82c4ec,
    rimBoost: 0.82,
    fillPanel: 0xe6bc8e,
    envIntensity: 0.28,
    rimTint: 0xffb870,
    rimStrength: 0.095,
    sssTint: 0xf08c64,
  },
  studio: {
    zenith: 0x1a2846,
    horizon: 0x55739b,
    ground: 0x202a38,
    keyPanel: 0xf2e9dc,
    keyBoost: 0.84,
    rimPanel: 0x86d2f0,
    rimBoost: 0.78,
    fillPanel: 0xaac2e4,
    envIntensity: 0.26,
    rimTint: 0x9ee2ff,
    rimStrength: 0.08,
    sssTint: 0xe49884,
  },
};

export interface SpiraSurfaceProfile {
  readonly minRoughness: number;
  readonly maxRoughness: number;
  readonly envMapIntensity: number;
  /** Scales Three.js's default dielectric F0 (`0.04`) on non-metallic pixels so skin/fabric stay genuinely matte. */
  readonly specF0Scale: number;
  /** Caps Three.js's dielectric grazing Fresnel F90 (`1.0`) on non-metallic pixels to eliminate vinyl edge shine. */
  readonly specF90: number;
  /** Multiplier applied to biome `rimStrength` for subtle albedo-masked painterly `indirectDiffuse` rim. */
  readonly diffuseRimScale: number;
  /** Warm shadow-terminator subsurface wrap added strictly to `indirectDiffuse`. */
  readonly sssStrength: number;
  /** Restrained directional Kajiya-Kay strand sheen (non-zero ONLY on `hair`). */
  readonly hairSheen: number;
  /** True for metallic armor, gold trim, and blades that should retain crisp specular & authored roughness. */
  readonly isMetallic: boolean;
}

export const SPIRA_SURFACE_PROFILES: Readonly<Record<SpiraMaterialSurface, SpiraSurfaceProfile>> = {
  skin: {
    minRoughness: 0.88,
    maxRoughness: 0.96,
    envMapIntensity: 0.16,
    specF0Scale: 0.22,
    specF90: 0.16,
    diffuseRimScale: 0.95,
    sssStrength: 0.14,
    hairSheen: 0.0,
    isMetallic: false,
  },
  cloth: {
    minRoughness: 0.92,
    maxRoughness: 0.98,
    envMapIntensity: 0.14,
    specF0Scale: 0.14,
    specF90: 0.10,
    diffuseRimScale: 0.90,
    sssStrength: 0.05,
    hairSheen: 0.0,
    isMetallic: false,
  },
  hair: {
    minRoughness: 0.82,
    maxRoughness: 0.92,
    envMapIntensity: 0.18,
    specF0Scale: 0.28,
    specF90: 0.22,
    diffuseRimScale: 0.85,
    sssStrength: 0.06,
    hairSheen: 0.042,
    isMetallic: false,
  },
  leather: {
    minRoughness: 0.78,
    maxRoughness: 0.88,
    envMapIntensity: 0.22,
    specF0Scale: 0.42,
    specF90: 0.30,
    diffuseRimScale: 0.75,
    sssStrength: 0.03,
    hairSheen: 0.0,
    isMetallic: false,
  },
  organic: {
    minRoughness: 0.86,
    maxRoughness: 0.95,
    envMapIntensity: 0.18,
    specF0Scale: 0.26,
    specF90: 0.20,
    diffuseRimScale: 1.05,
    sssStrength: 0.085,
    hairSheen: 0.0,
    isMetallic: false,
  },
  metal: {
    minRoughness: 0.16,
    maxRoughness: 0.72,
    envMapIntensity: 0.66,
    specF0Scale: 1.0,
    specF90: 1.0,
    diffuseRimScale: 0.45,
    sssStrength: 0.0,
    hairSheen: 0.0,
    isMetallic: true,
  },
  weapon: {
    minRoughness: 0.12,
    maxRoughness: 0.65,
    envMapIntensity: 0.76,
    specF0Scale: 1.0,
    specF90: 1.0,
    diffuseRimScale: 0.50,
    sssStrength: 0.0,
    hairSheen: 0.0,
    isMetallic: true,
  },
};

const METAL_NAME_RE = /metal|steel|iron|gold|silver|bronze|chrome|blade|sword|armor|armour|buckle|jewel|crystal|gem/i;
const HAIR_NAME_RE = /hair|hiar|toufa|banghair|huxu|mane/i;
const LEATHER_NAME_RE = /leather|belt|shoe|boot|strap|glove/i;
const SKIN_NAME_RE = /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i;
const CLOTH_NAME_RE = /cloth|colth|silk|obi|skirt|qunzi|xiuzi|xiukou|piaodai|hudie|erzhui|trousers|coat|robe|dress|fur|yumao|xiabai|bianzi/i;

/**
 * Classifies a `MeshStandardMaterial` into its physical surface category using an explicit
 * override first, then material metalness and Square Enix FFX HD / glTF naming conventions.
 */
export function classifySpiraSurface(
  mat: Pick<MeshStandardMaterial, 'name' | 'metalness' | 'roughness'>,
  opts?: {
    readonly role?: 'hero' | 'boss';
    readonly skinBoost?: boolean;
    readonly surface?: SpiraMaterialSurface;
    readonly isWeapon?: boolean;
  },
): SpiraMaterialSurface {
  if (opts?.surface) return opts.surface;
  if (opts?.isWeapon) return 'weapon';

  const name = mat.name || '';
  if (METAL_NAME_RE.test(name) || mat.metalness >= 0.45) return 'metal';
  if (HAIR_NAME_RE.test(name)) return 'hair';
  if (LEATHER_NAME_RE.test(name)) return 'leather';
  if (opts?.skinBoost || SKIN_NAME_RE.test(name)) return 'skin';
  if (CLOTH_NAME_RE.test(name)) return 'cloth';
  return opts?.role === 'boss' ? 'organic' : 'skin';
}

/**
 * Generates a soft, biome-matched diffused sky + bounce PMREM cubemap once on first render
 * and binds it to `scene.environment`. Uses wide diffused bounce cards and a silky PMREM
 * filter (`sigma = 0.068`) so metallic armor and blades catch handsome tonal gradients while
 * matte skin and woven fabric never pick up harsh white studio softbox rectangles.
 */
export class SpiraStudioEnv {
  private target: WebGLRenderTarget | null = null;
  private scene: Scene | null = null;
  private prev: { texture: Texture | null; intensity: number } | null = null;
  private built = false;

  constructor(private readonly biome: SpiraLookBiome) {}

  get ready(): boolean {
    return this.target !== null;
  }

  build(renderer: WebGLRenderer, scene: Scene, _camera?: Camera): void {
    if (this.built) return;
    this.built = true;
    const spec = BIOME_ENV_SPECS[this.biome];
    try {
      const envScene = new Scene();
      const disposables: Array<{ dispose(): void }> = [];

      // Soft biome overcast hemisphere dome (zenith / horizon / ground bounce)
      const upperGeo = new SphereGeometry(24, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const upperMat = new MeshBasicMaterial({ color: spec.zenith, side: BackSide });
      envScene.add(new Mesh(upperGeo, upperMat));

      const bandGeo = new SphereGeometry(23.5, 24, 8, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.28);
      const bandMat = new MeshBasicMaterial({ color: spec.horizon, side: BackSide });
      envScene.add(new Mesh(bandGeo, bandMat));

      const lowerGeo = new SphereGeometry(23.8, 24, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48);
      const lowerMat = new MeshBasicMaterial({ color: spec.ground, side: BackSide });
      envScene.add(new Mesh(lowerGeo, lowerMat));

      disposables.push(upperGeo, upperMat, bandGeo, bandMat, lowerGeo, lowerMat);

      // Gentle diffused sky-bounce cards (no overdriven HDR white rectangles!)
      const addPanel = (hex: number, boost: number, pos: [number, number, number], size: [number, number]) => {
        const g = new PlaneGeometry(size[0], size[1]);
        const c = new Color(hex).multiplyScalar(boost);
        const m = new MeshBasicMaterial({ color: c, side: 2 });
        const mesh = new Mesh(g, m);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.lookAt(0, 0, 0);
        envScene.add(mesh);
        disposables.push(g, m);
      };

      addPanel(spec.keyPanel, spec.keyBoost, [-10, 13, 11], [16, 12]);
      addPanel(spec.rimPanel, spec.rimBoost, [11, 9, -11], [14, 10]);
      addPanel(spec.fillPanel, 0.50, [9, 6, 12], [14, 10]);
      addPanel(spec.horizon, 0.44, [0, 17, 0], [20, 20]);

      const pmrem = new PMREMGenerator(renderer);
      this.target = pmrem.fromScene(envScene, 0.068, 0.1, 60);
      pmrem.dispose();
      for (const d of disposables) d.dispose();

      this.scene = scene;
      this.prev = { texture: scene.environment, intensity: scene.environmentIntensity };
      scene.environment = this.target.texture;
      scene.environmentIntensity = spec.envIntensity;
    } catch {
      this.target = null;
    }
  }

  dispose(): void {
    if (this.scene && this.target && this.scene.environment === this.target.texture) {
      this.scene.environment = this.prev?.texture ?? null;
      this.scene.environmentIntensity = this.prev?.intensity ?? 1;
    }
    this.target?.dispose();
    this.target = null;
    this.scene = null;
  }
}

export interface SpiraPbrPatchOptions {
  readonly biome: SpiraLookBiome;
  /** Role adjusts painterly silhouette lift and subsurface wrap (`boss` vs `hero`). */
  readonly role: 'hero' | 'boss';
  /** Optional physical surface category; auto-classified from material name & metalness when omitted. */
  readonly surface?: SpiraMaterialSurface;
  /** Extra SSS boost for explicit flesh/skin materials (e.g. `sss-Skinned` on Seymour/Evrae). */
  readonly skinBoost?: boolean;
  /** Whether the mesh carries authored normal/MR/emissive maps (`spira-pbr` or Meshy PBR). */
  readonly hasAuthoredPbr?: boolean;
}

const f32 = (n: number): string => (Number.isInteger(n) ? `${n}.0` : n.toFixed(4));

const BROTHERHOOD_TIME_UNIFORM = { value: 0 };

/** Advance the shared flowing-water clock for Tidus's iconic Brotherhood crystal blade. */
export function updateBrotherhoodWater(clockSec: number): void {
  BROTHERHOOD_TIME_UNIFORM.value = clockSec;
}

/**
 * Injects an authentic Final Fantasy X flowing translucent liquid-water & rising crystal-bubble
 * shader onto Tidus's Brotherhood blade (strictly masked to its cerulean/aqua blade pixels so
 * the orange cord grip and steel crossguard stay 100% crisp!).
 */
export function patchBrotherhoodWater(mat: MeshStandardMaterial): void {
  const tag = 'spira-brotherhood-water-v1';
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);
    shader.uniforms['uBrotherhoodTime'] = BROTHERHOOD_TIME_UNIFORM;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBhLocalPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBhLocalPos = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        [
          '#include <common>',
          'uniform float uBrotherhoodTime;',
          'varying vec3 vBhLocalPos;',
        ].join('\n'),
      )
      .replace(
        '#include <lights_fragment_end>',
        [
          '#include <lights_fragment_end>',
          '{',
          '  // Mask strictly to Brotherhood cerulean/aqua translucent water blade (leaves orange handle untouched!)',
          '  float bhWaterMask = smoothstep( 0.06, 0.24, diffuseColor.b - diffuseColor.r * 0.85 ) * smoothstep( 0.14, 0.42, diffuseColor.b );',
          '  if ( bhWaterMask > 0.01 ) {',
          '    float bt = uBrotherhoodTime;',
          '    vec2 bp = vec2( vBhLocalPos.x * 0.42 + vBhLocalPos.z * 0.25, vBhLocalPos.y * 0.55 );',
          '    float w1 = sin( bp.x * 5.2 - bt * 3.4 + sin( bp.y * 4.5 + bt * 1.9 ) );',
          '    float w2 = cos( bp.x * 8.6 - bt * 4.8 - bp.y * 6.0 );',
          '    float caustic = pow( clamp( 0.5 + 0.5 * ( w1 * 0.6 + w2 * 0.4 ), 0.0, 1.0 ), 3.2 );',
          '    float bubble = pow( max( 0.0, sin( bp.x * 16.0 - bt * 5.6 ) * cos( bp.y * 14.0 + bt * 2.4 ) ), 6.0 );',
          '    vec3 bhV = normalize( vViewPosition );',
          '    float bhFres = pow( 1.0 - clamp( dot( normal, bhV ), 0.0, 1.0 ), 2.2 );',
          '    vec3 aquaGlow = mix( vec3( 0.18, 0.78, 1.0 ), vec3( 0.82, 0.98, 1.0 ), caustic * 0.65 + bubble * 0.5 );',
          '    reflectedLight.directSpecular += aquaGlow * ( caustic * 0.48 + bubble * 0.65 + bhFres * 0.55 ) * bhWaterMask;',
          '  }',
          '}',
        ].join('\n'),
      );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}

/**
 * Calibrates a `MeshStandardMaterial` for 2026 Filmic Matte-PBR character & boss rendering:
 *  - Auto-classifies surface (`skin`, `cloth`, `hair`, `leather`, `organic`, `metal`, `weapon`)
 *  - Enforces genuinely matte roughness and low `envMapIntensity` (`0.14..0.22`) on skin, cloth,
 *    and organic boss surfaces while preserving crisp specular reflections on metals & weapons
 *  - Physically attenuates Three.js's dielectric F0/F90 plastic sheen on matte non-metals
 *  - Replaces glossy specular rim coats with soft, albedo-masked painterly `indirectDiffuse` rim,
 *    arena hemisphere bounce, and warm subsurface shadow-terminator wrap
 *  - Applies a restrained directional Kajiya-Kay strand highlight strictly to `hair` materials
 *
 * Chains safely with `patchBrotherhoodWater` and `patchRim` via distinct shader chunks & cache keys.
 */
export function patchSpiraPbr(mat: MeshStandardMaterial, opts: SpiraPbrPatchOptions): void {
  const spec = BIOME_ENV_SPECS[opts.biome];
  const surface = classifySpiraSurface(mat, opts);
  const profile = SPIRA_SURFACE_PROFILES[surface];

  const rimCol = new Color(spec.rimTint);
  const sssCol = new Color(spec.sssTint);
  const groundCol = new Color(spec.ground);
  const skyCol = new Color(spec.horizon);

  const sssStrength = opts.skinBoost ? Math.max(profile.sssStrength, 0.14) : profile.sssStrength;
  const diffuseRimStrength =
    spec.rimStrength * profile.diffuseRimScale * (opts.role === 'boss' ? 1.08 : 0.92);
  const rimPower = opts.role === 'boss' ? 2.85 : 3.05;

  // Enforce matte discipline on non-metallic character & boss surfaces; keep metals/weapons crisp
  mat.envMapIntensity = profile.envMapIntensity;
  if (!profile.isMetallic) {
    if (mat.metalness < 0.35) {
      mat.metalness = 0.0;
    }
    if (!mat.roughnessMap) {
      mat.roughness = Math.max(mat.roughness, profile.minRoughness);
    }
  }
  if (mat.normalMap && !mat.normalScale) {
    mat.normalScale = new Vector2(0.50, 0.50);
  }

  const tag = `spira-matte5:${opts.biome}:${opts.role}:${surface}:${opts.skinBoost ? 'sss' : 'std'}`;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);

    if (!profile.isMetallic) {
      // 1. Remap baked glossy roughnessMap values (0.18..0.75) into a true matte range while preserving
      //    micro-texture variation and sparing any genuinely metallic pixels (`metalnessFactor > 0.35`).
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <metalnessmap_fragment>',
          [
            '#include <metalnessmap_fragment>',
            '{',
            '  float spiraMetalMask = smoothstep( 0.35, 0.75, metalnessFactor );',
            `  float spiraMatteR = mix( ${f32(profile.minRoughness)}, ${f32(profile.maxRoughness)}, clamp( ( roughnessFactor - 0.25 ) / 0.55, 0.0, 1.0 ) );`,
            '  roughnessFactor = mix( max( roughnessFactor, spiraMatteR ), roughnessFactor, spiraMetalMask );',
            '}',
          ].join('\n'),
        )
        // 2. Physically attenuate default plastic dielectric F0 (0.04) and grazing F90 (1.0) on
        //    non-metal skin, woven cloth, hair, leather, and organic hides.
        .replace(
          '#include <lights_physical_fragment>',
          [
            '#include <lights_physical_fragment>',
            '{',
            '  float spiraMetalBlend = smoothstep( 0.35, 0.75, material.metalness );',
            `  material.specularColor *= mix( ${f32(profile.specF0Scale)}, 1.0, spiraMetalBlend );`,
            '  material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, material.metalness );',
            `  material.specularF90 = mix( ${f32(profile.specF90)}, 1.0, spiraMetalBlend );`,
            '}',
          ].join('\n'),
        );
    }

    // 3. Soft painterly filmic diffuse rim, arena hemisphere bounce & warm SSS terminator wrap
    //    (strictly `indirectDiffuse`, albedo-masked — ZERO plastic specular rim coat!)
    const lightEndLines: string[] = [
      '#include <lights_fragment_end>',
      '{',
      '  vec3 spiraV = normalize( vViewPosition );',
      '  float spiraNdotV = clamp( dot( normal, spiraV ), 0.0, 1.0 );',
      `  float spiraRim = pow( 1.0 - spiraNdotV, ${f32(rimPower)} );`,
      '  float spiraHeadroom = clamp( 1.0 - max( reflectedLight.directDiffuse.r, max( reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b ) ) * 0.78, 0.14, 1.0 );',
      '  float spiraNonMetal = 1.0 - clamp( metalnessFactor, 0.0, 1.0 );',
      '  vec3 spiraViewUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
      // Albedo-masked painterly diffuse rim (never turns dark cloth or warm skin milky/plastic!)
      `  vec3 spiraRimCol = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( ${f32(rimCol.r)}, ${f32(rimCol.g)}, ${f32(rimCol.b)} ) * 1.45, 0.65 );`,
      `  reflectedLight.indirectDiffuse += spiraRimCol * spiraRim * ${f32(diffuseRimStrength)} * spiraNonMetal * spiraHeadroom;`,
      // Dual-hemisphere sky-vs-ground biome bounce grounding figures in the arena
      '  float spiraUpDot = dot( normal, spiraViewUp );',
      '  float spiraGroundMask = clamp( -spiraUpDot, 0.0, 1.0 );',
      '  float spiraSkyMask = clamp( spiraUpDot, 0.0, 1.0 );',
      `  vec3 spiraBounce = vec3( ${f32(groundCol.r)}, ${f32(groundCol.g)}, ${f32(groundCol.b)} ) * spiraGroundMask * 0.14 + vec3( ${f32(skyCol.r)}, ${f32(skyCol.g)}, ${f32(skyCol.b)} ) * spiraSkyMask * 0.06;`,
      '  reflectedLight.indirectDiffuse += diffuseColor.rgb * spiraBounce * spiraNonMetal * spiraHeadroom;',
    ];

    if (sssStrength > 0.001) {
      lightEndLines.push(
        // Warm subsurface-scattering shadow-terminator wrap (eliminates dead grey clay shadows)
        '  float spiraWrap = clamp( 1.0 - max( dot( reflectedLight.directDiffuse, vec3( 0.333 ) ), 0.0 ) * 1.5, 0.0, 1.0 );',
        '  float spiraSkinFactor = spiraNonMetal * spiraWrap * ( 0.40 + 0.60 * spiraNdotV ) * spiraHeadroom;',
        `  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( ${f32(sssCol.r)}, ${f32(sssCol.g)}, ${f32(sssCol.b)} ) * spiraSkinFactor * ${f32(sssStrength)};`,
      );
    }

    if (profile.hairSheen > 0.001) {
      lightEndLines.push(
        // Restrained albedo-tinted directional Kajiya-Kay strand sheen strictly on explicit hair materials
        '  vec3 spiraT = normalize( spiraViewUp - normal * dot( spiraViewUp, normal ) + vec3( 1e-4 ) );',
        '  vec3 spiraH = normalize( spiraV + normalize( vec3( -0.35, 0.78, 0.52 ) ) );',
        '  float spiraTdotH = dot( spiraT, spiraH );',
        '  float spiraAniso = pow( sqrt( max( 0.0, 1.0 - spiraTdotH * spiraTdotH ) ), 34.0 );',
        `  vec3 spiraHairCol = mix( diffuseColor.rgb * 1.12, diffuseColor.rgb * vec3( ${f32(rimCol.r)}, ${f32(rimCol.g)}, ${f32(rimCol.b)} ) * 1.35, 0.35 );`,
        `  reflectedLight.indirectSpecular += spiraHairCol * spiraAniso * ${f32(profile.hairSheen)} * spiraNonMetal * spiraHeadroom;`,
      );
    }

    lightEndLines.push('}');
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', lightEndLines.join('\n'));
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}
