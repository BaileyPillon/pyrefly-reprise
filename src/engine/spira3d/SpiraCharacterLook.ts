/**
 * 2026 Next-Gen Filmic Matte-PBR Character & Boss Material System (`src/engine/spira3d/SpiraCharacterLook.ts`).
 *
 * Elevates every Hero, Dressphere, Boss, and Aeon in WebGL2 to FFVII Rebirth / Clair Obscur fidelity
 * while keeping Bailey's matte-filmic rule 100% sacred (ZERO glossy plastic/vinyl skin or cloth!):
 *  1. High-Contrast Biome Sky-to-Ground Gradient + HDR Metallic Strip PMREM (`SpiraStudioEnv`):
 *     Smooth zenith-to-horizon-to-ground gradient dome, colored horizon bounce, diffused studio
 *     fill cards, and focused HDR metallic reflection strips that ONLY ignite `metal`/`weapon`
 *     because matte `skin`/`cloth`/`organic` enforce ultra-low `envMapIntensity` & restrained F0/F90.
 *  2. Physically Grounded 2026 Surface Shader Suite (`classifySpiraSurface` + `patchSpiraPbr`):
 *     - `skin`: Pre-Integrated Dual-Lobe Subsurface Scattering — warm hemoglobin crimson-peach
 *       wrap-diffuse shadow terminator (`wrap = 0.34`) + subtle warm back-lit rim translucency,
 *       with strictly matte roughness (`0.86..0.95`) and zero plastic glare.
 *     - `cloth`: Charlie/velvet microfiber grazing loom sheen (`pow(1.0 - NoV, 3.2)` tinted by
 *       desaturated cloth albedo) + anti-aliased procedural world-scale woven fabric micro-normal
 *       perturbation (`dFdx`/`dFdy`) for tactile close-up detail, strictly matte (`0.90..0.96`).
 *     - `hair`: Dual-Band Anisotropic Kajiya-Kay silk sheen (narrow cool sky-tinted primary band +
 *       broader warm albedo-shifted secondary band with fine strand jitter along vertical tangent).
 *     - `leather`: Procedural fine-grain pebble-leather micro-bump (`dFdx`/`dFdy`) + warm
 *       low-contrast oiled saddle grazing sheen on belts, boots, and gauntlets.
 *     - `metal` & `weapon`: High-contrast HDR-ready metallic studio reflections (`envMapIntensity:
 *       0.98..1.12`), subtle brushed anisotropic micro-grain normal & roughness relief, and sharp
 *       metallic bevel Fresnel highlights.
 *  3. Enhanced Brotherhood Water-Crystal Shader (`patchBrotherhoodWater`):
 *     Crisp flowing internal caustic light ribbons, rising crystalline bubbles, and sparkling aqua
 *     edge refraction tuned for the 16-bit HDR pipeline (strictly masked to cerulean blade pixels).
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
  ShaderMaterial,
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
  | 'organic'
  | 'eye';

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
    zenith: 0x091b3d,
    horizon: 0x62a4dc,
    ground: 0x1d3249,
    keyPanel: 0xe2f0ff,
    keyBoost: 0.92,
    rimPanel: 0xf8d49a,
    rimBoost: 0.88,
    fillPanel: 0x80b6e4,
    envIntensity: 0.36,
    rimTint: 0x9ee0ff,
    rimStrength: 0.088,
    sssTint: 0xdf927e,
  },
  fahrenheit: {
    zenith: 0x0d3d86,
    horizon: 0x96cef2,
    ground: 0x3f5062,
    keyPanel: 0xfcf0dc,
    keyBoost: 1.02,
    rimPanel: 0x96dcfa,
    rimBoost: 0.86,
    fillPanel: 0xb6daf6,
    envIntensity: 0.40,
    rimTint: 0xffe4b3,
    rimStrength: 0.078,
    sssTint: 0xe89478,
  },
  zanarkand: {
    zenith: 0x130c2e,
    horizon: 0x7252a8,
    ground: 0x1e1533,
    keyPanel: 0xf8e0c4,
    keyBoost: 0.96,
    rimPanel: 0x94dcfa,
    rimBoost: 0.94,
    fillPanel: 0xc890ec,
    envIntensity: 0.38,
    rimTint: 0xb6dfff,
    rimStrength: 0.096,
    sssTint: 0xe8909e,
  },
  'dreams-end': {
    zenith: 0x200810,
    horizon: 0xb84a24,
    ground: 0x2c1620,
    keyPanel: 0xfad6aa,
    keyBoost: 1.0,
    rimPanel: 0x7cdcf5,
    rimBoost: 0.98,
    fillPanel: 0xe68856,
    envIntensity: 0.39,
    rimTint: 0x8be4ff,
    rimStrength: 0.098,
    sssTint: 0xf08662,
  },
  macalania: {
    zenith: 0x071834,
    horizon: 0x56b6d8,
    ground: 0x17364d,
    keyPanel: 0xdcf0fc,
    keyBoost: 0.90,
    rimPanel: 0x7ef0d6,
    rimBoost: 0.88,
    fillPanel: 0x7abce8,
    envIntensity: 0.36,
    rimTint: 0x8ceeff,
    rimStrength: 0.088,
    sssTint: 0xdf907e,
  },
  bevelle: {
    zenith: 0x100926,
    horizon: 0x564096,
    ground: 0x1a1330,
    keyPanel: 0xeae0fa,
    keyBoost: 0.94,
    rimPanel: 0xf5a6d8,
    rimBoost: 0.92,
    fillPanel: 0x7ec2ec,
    envIntensity: 0.38,
    rimTint: 0xd4b4ff,
    rimStrength: 0.092,
    sssTint: 0xe48e98,
  },
  campfire: {
    zenith: 0x140e26,
    horizon: 0xd46c32,
    ground: 0x26140e,
    keyPanel: 0xf6b268,
    keyBoost: 1.08,
    rimPanel: 0x84c8f2,
    rimBoost: 0.94,
    fillPanel: 0xecc08e,
    envIntensity: 0.40,
    rimTint: 0xffba72,
    rimStrength: 0.098,
    sssTint: 0xf2885e,
  },
  studio: {
    zenith: 0x142240,
    horizon: 0x5c80ae,
    ground: 0x1b2534,
    keyPanel: 0xf8efe2,
    keyBoost: 0.98,
    rimPanel: 0x8ad8f8,
    rimBoost: 0.92,
    fillPanel: 0xb0c8ea,
    envIntensity: 0.40,
    rimTint: 0xa2e6ff,
    rimStrength: 0.084,
    sssTint: 0xe6927c,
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
  /** Pre-integrated dual-lobe subsurface scattering strength (crimson-peach terminator wrap + back translucency). */
  readonly sssStrength: number;
  /** Charlie/velvet grazing-angle microfiber sheen (`pow(1 - NoV, 3.2)` tinted by desaturated albedo, strictly diffuse). */
  readonly velvetSheen: number;
  /** Dual-band directional Kajiya-Kay silky strand sheen (non-zero ONLY on `hair`). */
  readonly hairSheen: number;
  /** Warm low-contrast oiled saddle leather grazing highlight (non-zero ONLY on `leather`). */
  readonly leatherSheen: number;
  /** World-scale procedural micro-detail normal relief in meters (`cloth` weave, `leather` pebble, `metal` brush). */
  readonly microNormalMeters: number;
  /** Crisp HDR-ready metallic bevel Fresnel & brushed anisotropic glint (`metal` & `weapon`). */
  readonly metalFresnel: number;
  /** Real-time wet cornea micro-specular eye catchlight strength (`eye` surfaces). */
  readonly eyeCatchlight: number;
  /** True for metallic armor, gold trim, and blades that should retain crisp specular & authored roughness. */
  readonly isMetallic: boolean;
}

export const SPIRA_SURFACE_PROFILES: Readonly<Record<SpiraMaterialSurface, SpiraSurfaceProfile>> = {
  skin: {
    minRoughness: 0.86,
    maxRoughness: 0.95,
    envMapIntensity: 0.13,
    specF0Scale: 0.20,
    specF90: 0.14,
    diffuseRimScale: 0.94,
    sssStrength: 0.24,
    velvetSheen: 0.0,
    hairSheen: 0.0,
    leatherSheen: 0.0,
    microNormalMeters: 0.0,
    metalFresnel: 0.0,
    eyeCatchlight: 0.0,
    isMetallic: false,
  },
  cloth: {
    minRoughness: 0.90,
    maxRoughness: 0.96,
    envMapIntensity: 0.11,
    specF0Scale: 0.13,
    specF90: 0.09,
    diffuseRimScale: 0.86,
    sssStrength: 0.0,
    velvetSheen: 0.22,
    hairSheen: 0.0,
    leatherSheen: 0.0,
    microNormalMeters: 0.00034,
    metalFresnel: 0.0,
    eyeCatchlight: 0.0,
    isMetallic: false,
  },
  hair: {
    minRoughness: 0.82,
    maxRoughness: 0.92,
    envMapIntensity: 0.16,
    specF0Scale: 0.26,
    specF90: 0.20,
    diffuseRimScale: 0.84,
    sssStrength: 0.0,
    velvetSheen: 0.0,
    hairSheen: 0.075,
    leatherSheen: 0.0,
    microNormalMeters: 0.0,
    metalFresnel: 0.0,
    eyeCatchlight: 0.0,
    isMetallic: false,
  },
  leather: {
    minRoughness: 0.78,
    maxRoughness: 0.88,
    envMapIntensity: 0.21,
    specF0Scale: 0.40,
    specF90: 0.28,
    diffuseRimScale: 0.74,
    sssStrength: 0.0,
    velvetSheen: 0.0,
    hairSheen: 0.0,
    leatherSheen: 0.12,
    microNormalMeters: 0.00044,
    metalFresnel: 0.0,
    eyeCatchlight: 0.0,
    isMetallic: false,
  },
  organic: {
    minRoughness: 0.85,
    maxRoughness: 0.95,
    envMapIntensity: 0.15,
    specF0Scale: 0.24,
    specF90: 0.18,
    diffuseRimScale: 1.02,
    sssStrength: 0.12,
    velvetSheen: 0.04,
    hairSheen: 0.0,
    leatherSheen: 0.0,
    microNormalMeters: 0.0,
    metalFresnel: 0.0,
    eyeCatchlight: 0.0,
    isMetallic: false,
  },
  metal: {
    minRoughness: 0.11,
    maxRoughness: 0.64,
    envMapIntensity: 1.14,
    specF0Scale: 1.0,
    specF90: 1.0,
    diffuseRimScale: 0.44,
    sssStrength: 0.0,
    velvetSheen: 0.0,
    hairSheen: 0.0,
    leatherSheen: 0.0,
    microNormalMeters: 0.00018,
    metalFresnel: 0.36,
    eyeCatchlight: 0.0,
    isMetallic: true,
  },
  weapon: {
    minRoughness: 0.08,
    maxRoughness: 0.58,
    envMapIntensity: 1.32,
    specF0Scale: 1.0,
    specF90: 1.0,
    diffuseRimScale: 0.48,
    sssStrength: 0.0,
    velvetSheen: 0.0,
    hairSheen: 0.0,
    leatherSheen: 0.0,
    microNormalMeters: 0.00020,
    metalFresnel: 0.44,
    eyeCatchlight: 0.0,
    isMetallic: true,
  },
  eye: {
    minRoughness: 0.08,
    maxRoughness: 0.16,
    envMapIntensity: 0.96,
    specF0Scale: 1.0,
    specF90: 0.92,
    diffuseRimScale: 0.36,
    sssStrength: 0.0,
    velvetSheen: 0.0,
    hairSheen: 0.0,
    leatherSheen: 0.0,
    microNormalMeters: 0.0,
    metalFresnel: 0.0,
    eyeCatchlight: 0.85,
    isMetallic: false,
  },
};

const EYE_NAME_RE = /eye|iris|cornea|pupil|hitomi|yanjing|eyeball/i;
const FACE_ATLAS_RE = /mat_cta|(?:^|[^a-z])face(?:[^a-z]|$)/i;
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
  if (EYE_NAME_RE.test(name)) return 'eye';
  if (METAL_NAME_RE.test(name) || mat.metalness >= 0.45) return 'metal';
  if (HAIR_NAME_RE.test(name)) return 'hair';
  if (LEATHER_NAME_RE.test(name)) return 'leather';
  if (opts?.skinBoost || SKIN_NAME_RE.test(name) || FACE_ATLAS_RE.test(name)) return 'skin';
  if (CLOTH_NAME_RE.test(name)) return 'cloth';
  return opts?.role === 'boss' ? 'organic' : 'skin';
}

const STUDIO_ENV_DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize( position );
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const STUDIO_ENV_DOME_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uRimTint;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize( vDir );
    float y = d.y;
    // Deeper 2026 chiaroscuro sky-to-ground directional contrast (zero hard seam bands!)
    vec3 sky = mix( uHorizon, uZenith * 0.86, pow( clamp( y, 0.0, 1.0 ), 0.56 ) );
    vec3 earth = mix( uHorizon * 0.62, uGround * 0.82, pow( clamp( -y, 0.0, 1.0 ), 0.48 ) );
    vec3 col = y >= 0.0 ? sky : earth;
    // Luminous colored horizon bounce band (warm/cool directional split across azimuth)
    float horBand = exp( -pow( y * 5.6, 2.0 ) );
    float azSplit = smoothstep( -0.62, 0.62, d.x * 0.78 - d.z * 0.62 );
    vec3 horAccent = mix( uHorizon * 1.32, uRimTint * 1.24, azSplit );
    col += horAccent * horBand * 0.36;
    // Deep chiaroscuro nadir cavity so metallic blades & armor undersides carry rich dark-to-bright contrast
    col *= mix( 1.0, 0.44, smoothstep( -0.10, -0.82, y ) );
    gl_FragColor = vec4( col, 1.0 );
  }
`;

/**
 * Generates a high-contrast biome-matched sky-to-ground gradient + HDR metallic accent PMREM cubemap
 * once on first render and binds it to `scene.environment`.
 *
 * Focused HDR specular reflection strips give forged steel weapons, gold trim, and Bahamut's halo
 * crisp 2026 photographic sheen while matte `skin`, `cloth`, and `organic` surfaces stay 100% plastic-free
 * via ultra-low `envMapIntensity` (`0.11..0.15`) and suppressed dielectric F0/F90.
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

      // 1. Seamless high-contrast directional sky-to-ground gradient dome + colored horizon bounce
      const domeGeo = new SphereGeometry(24, 32, 20);
      const domeMat = new ShaderMaterial({
        vertexShader: STUDIO_ENV_DOME_VERT,
        fragmentShader: STUDIO_ENV_DOME_FRAG,
        side: BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new Color(spec.zenith) },
          uHorizon: { value: new Color(spec.horizon) },
          uGround: { value: new Color(spec.ground) },
          uRimTint: { value: new Color(spec.rimTint) },
        },
      });
      envScene.add(new Mesh(domeGeo, domeMat));
      disposables.push(domeGeo, domeMat);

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

      // 2. Soft diffused biome sky/rim/fill bounce panels (tighter fill for richer chiaroscuro modeling)
      addPanel(spec.keyPanel, spec.keyBoost * 1.08, [-10, 13, 11], [14.5, 10.5]);
      addPanel(spec.rimPanel, spec.rimBoost * 1.10, [11, 9, -11], [12.5, 8.5]);
      addPanel(spec.fillPanel, 0.46, [10, 5.5, 11], [12.0, 8.5]);
      addPanel(spec.horizon, 0.46, [0, 17, 0], [17, 17]);

      // 3. Focused HDR metallic accent strips (razor-crisp studio blades for forged steel, Brotherhood,
      //    Auron's katana, Dark Knight armor & wet eye catchlights; negligible on matte skin/cloth!)
      addPanel(spec.keyPanel, 3.40, [-8.2, 14.5, 7.6], [13.5, 1.65]);
      addPanel(spec.rimPanel, 3.05, [12.5, 7.8, -9.5], [11.0, 1.40]);
      addPanel(spec.rimTint, 2.35, [-13.0, 2.6, -4.5], [15.5, 1.05]);
      addPanel(spec.horizon, 1.85, [0, 1.6, 15.5], [17.0, 0.95]);

      const pmrem = new PMREMGenerator(renderer);
      this.target = pmrem.fromScene(envScene, 0.036, 0.1, 60);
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
 * shader onto Tidus's Brotherhood blade with crisp HDR internal caustic light ribbons and
 * sparkling aqua edge refraction (strictly masked to cerulean/aqua blade pixels so the orange
 * cord grip and forged steel crossguard stay 100% crisp!).
 */
export function patchBrotherhoodWater(mat: MeshStandardMaterial): void {
  const tag = 'spira-brotherhood-water-v2';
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
          '  // Mask strictly to Brotherhood cerulean/aqua translucent water blade (leaves orange handle & steel guard untouched!)',
          '  float bhWaterMask = smoothstep( 0.05, 0.22, diffuseColor.b - diffuseColor.r * 0.85 ) * smoothstep( 0.13, 0.40, diffuseColor.b );',
          '  if ( bhWaterMask > 0.01 ) {',
          '    float bt = uBrotherhoodTime;',
          '    vec2 bp = vec2( vBhLocalPos.x * 0.44 + vBhLocalPos.z * 0.26, vBhLocalPos.y * 0.58 );',
          '    // Domain-warped flowing internal caustic light ribbons drifting hilt -> tip',
          '    vec2 warp = vec2( sin( bp.y * 4.8 + bt * 2.1 ) * 0.34, cos( bp.x * 4.2 - bt * 2.6 ) * 0.28 );',
          '    vec2 wp = bp + warp;',
          '    float r1 = sin( wp.x * 6.8 - bt * 3.8 + sin( wp.y * 5.6 + bt * 2.2 ) );',
          '    float r2 = cos( wp.x * 11.4 - bt * 5.2 - wp.y * 7.4 );',
          '    float ribbonA = pow( clamp( 1.0 - abs( r1 ), 0.0, 1.0 ), 4.4 );',
          '    float ribbonB = pow( clamp( 1.0 - abs( r2 ), 0.0, 1.0 ), 5.2 );',
          '    float causticWeb = clamp( ribbonA * 0.72 + ribbonB * 0.58 + ribbonA * ribbonB * 0.90, 0.0, 1.35 );',
          '    // Effervescent rising crystal micro-bubbles catching HDR highlights',
          '    float bubbleA = pow( max( 0.0, sin( bp.x * 18.0 - bt * 6.2 + warp.y * 3.0 ) * cos( bp.y * 15.0 + bt * 2.8 ) ), 7.0 );',
          '    float bubbleB = pow( max( 0.0, sin( bp.x * 27.0 - bt * 8.4 - 1.3 ) * cos( bp.y * 23.0 + bt * 3.6 + 0.7 ) ), 9.0 );',
          '    float bubbles = bubbleA * 0.75 + bubbleB * 1.05;',
          '    // Sparkling view-dependent aqua edge refraction + subtle prismatic cyan-ice dispersion',
          '    vec3 bhV = normalize( vViewPosition );',
          '    float bhNoV = clamp( dot( normal, bhV ), 0.0, 1.0 );',
          '    float bhFres = pow( 1.0 - bhNoV, 2.35 );',
          '    float bhEdgeSpark = pow( 1.0 - bhNoV, 4.6 ) * ( 0.65 + 0.35 * sin( bp.x * 22.0 - bt * 7.5 + bp.y * 14.0 ) );',
          '    vec3 deepAqua = vec3( 0.10, 0.72, 1.0 );',
          '    vec3 ribbonCyan = vec3( 0.52, 0.95, 1.0 );',
          '    vec3 crystalSpark = vec3( 0.92, 0.99, 1.0 );',
          '    vec3 refractTint = mix( deepAqua, vec3( 0.36, 0.98, 0.94 ), bhFres );',
          '    vec3 causticCol = mix( ribbonCyan, crystalSpark, clamp( causticWeb * 0.58 + bubbles * 0.65, 0.0, 1.0 ) );',
          '    // Subtle internal translucent aqua depth glow + HDR specular caustic crests',
          '    reflectedLight.indirectDiffuse += deepAqua * ( 0.14 + causticWeb * 0.22 ) * bhWaterMask;',
          '    reflectedLight.directSpecular += ( causticCol * ( causticWeb * 0.68 + bubbles * 0.92 ) + refractTint * bhFres * 0.66 + crystalSpark * bhEdgeSpark * 0.85 ) * bhWaterMask;',
          '  }',
          '}',
        ].join('\n'),
      );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}

/**
 * Calibrates a `MeshStandardMaterial` for 2026 Next-Gen Filmic Matte-PBR character & boss rendering:
 *  - Auto-classifies surface (`skin`, `cloth`, `hair`, `leather`, `organic`, `metal`, `weapon`)
 *  - Enforces Bailey's matte-filmic discipline on `skin`/`cloth`/`organic` (`roughness 0.85..0.96`,
 *    restrained dielectric F0/F90, low `envMapIntensity: 0.11..0.15`, ZERO plastic sheen)
 *  - Injects Pre-Integrated Dual-Lobe Subsurface Scattering (`wrap = 0.34` crimson-peach terminator +
 *    warm back-lit translucency) on `skin`/`organic`
 *  - Injects Charlie/velvet microfiber grazing loom sheen + world-scale woven fabric micro-normals
 *    (`dFdx`/`dFdy`) on `cloth`
 *  - Injects Dual-Band Anisotropic Kajiya-Kay silk sheen on `hair`
 *  - Injects fine-grain pebble micro-bump + warm saddle sheen on `leather`
 *  - Injects high-contrast brushed anisotropic micro-grain & sharp HDR Fresnel highlights on `metal`/`weapon`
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

  const sssStrength = opts.skinBoost ? Math.max(profile.sssStrength, 0.24) : profile.sssStrength;
  const isEyeSurface = surface === 'eye';
  const isFaceAtlas = surface === 'skin' && FACE_ATLAS_RE.test(mat.name || '');
  const diffuseRimStrength =
    spec.rimStrength * profile.diffuseRimScale * (opts.role === 'boss' ? 1.08 : 0.92);
  const rimPower = opts.role === 'boss' ? 2.85 : 3.05;
  const needsSurfacePos =
    profile.microNormalMeters > 0 || profile.hairSheen > 0.001 || profile.isMetallic;

  // Enforce matte discipline on non-metallic character & boss surfaces; keep eyes wet (`0.08`) and metals/weapons crisp & HDR-ready
  mat.envMapIntensity = profile.envMapIntensity;
  if (isEyeSurface) {
    mat.metalness = 0.0;
    mat.roughness = profile.minRoughness;
  } else if (!profile.isMetallic) {
    if (mat.metalness < 0.35) {
      mat.metalness = 0.0;
    }
    if (!mat.roughnessMap) {
      mat.roughness = Math.max(mat.roughness, profile.minRoughness);
    }
  }
  if (mat.normalMap && !mat.normalScale) {
    mat.normalScale = new Vector2(0.55, 0.55);
  }

  const tag = `spira-nextgen93:${opts.biome}:${opts.role}:${surface}:${opts.skinBoost ? 'sss' : 'std'}:${isFaceAtlas ? 'face' : 'body'}`;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);

    // 0. Bind-pose real-world-meter surface coordinate (bone-locked so animated cloth/leather/metal NEVER swims!)
    if (needsSurfacePos) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSpiraSurfacePos;')
        .replace(
          '#include <begin_vertex>',
          [
            '#include <begin_vertex>',
            '{',
            '  vec3 spiraModelScale = vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );',
            '  vSpiraSurfacePos = position * max( spiraModelScale, vec3( 1e-4 ) );',
            '}',
          ].join('\n'),
        );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSpiraSurfacePos;',
      );
    }

    // 1. Surface-class roughness calibration, wet cornea gloss & brushed metal grain
    if (isEyeSurface) {
      // Crisp wet cornea gloss (`roughness 0.08..0.16`) so dedicated eye/iris meshes look alive!
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        [
          '#include <metalnessmap_fragment>',
          `roughnessFactor = clamp( min( roughnessFactor, ${f32(profile.maxRoughness)} ), ${f32(profile.minRoughness)}, ${f32(profile.maxRoughness)} );`,
        ].join('\n'),
      );
    } else if (!profile.isMetallic) {
      // Remap baked glossy roughnessMap values (0.18..0.75) into a true matte range while preserving
      // micro-texture variation and sparing any genuinely metallic pixels (`metalnessFactor > 0.35`).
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
        // Physically attenuate default plastic dielectric F0 (0.04) and grazing F90 (1.0) on
        // non-metal skin, woven cloth, hair, leather, and organic hides.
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
    } else {
      // Subtle brushed anisotropic roughness variation on forged metal & weapon surfaces
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        [
          '#include <metalnessmap_fragment>',
          '{',
          '  float spiraFootM = max( length( dFdx( vSpiraSurfacePos ) ), length( dFdy( vSpiraSurfacePos ) ) );',
          '  float spiraFadeM = 1.0 - smoothstep( 0.0025, 0.012, spiraFootM );',
          '  float spiraGrainR = sin( vSpiraSurfacePos.x * 420.0 + vSpiraSurfacePos.z * 380.0 + sin( vSpiraSurfacePos.y * 52.0 ) * 1.3 );',
          `  roughnessFactor = clamp( roughnessFactor + spiraGrainR * 0.026 * spiraFadeM * ( 0.30 + 0.70 * metalnessFactor ), ${f32(profile.minRoughness)}, ${f32(profile.maxRoughness)} );`,
          '}',
        ].join('\n'),
      );
    }

    // 2. Anti-aliased procedural close-up micro-detail normals (`dFdx`/`dFdy` screen-space surface gradient)
    if (profile.microNormalMeters > 0) {
      let heightExpr = '0.0';
      let maskExpr = '1.0 - clamp( metalnessFactor, 0.0, 1.0 )';
      if (surface === 'cloth') {
        // Fine ~3mm woven warp/weft/twill fabric loom relief for robes, obi sashes, coats & dresspheres
        heightExpr = [
          '  vec3 spiraWp = vSpiraSurfacePos * 310.0;',
          '  float spiraWarp = sin( spiraWp.x + spiraWp.z * 0.85 );',
          '  float spiraWeft = sin( spiraWp.y * 1.15 - spiraWp.z * 0.45 );',
          '  float spiraTwill = sin( ( spiraWp.x + spiraWp.y + spiraWp.z ) * 0.72 );',
          '  float spiraMicroH = ( spiraWarp * spiraWeft ) * 0.65 + spiraTwill * 0.35;',
        ].join('\n');
      } else if (surface === 'leather') {
        // Fine ~4mm pebbled saddle leather grain relief for belts, boots & gauntlets
        heightExpr = [
          '  vec3 spiraLp = vSpiraSurfacePos * 235.0;',
          '  float spiraPebA = sin( spiraLp.x * 1.13 + sin( spiraLp.y * 1.41 + spiraLp.z * 0.87 ) );',
          '  float spiraPebB = cos( spiraLp.y * 1.27 - cos( spiraLp.z * 1.19 + spiraLp.x * 0.93 ) );',
          '  float spiraPebC = sin( ( spiraLp.x - spiraLp.y + spiraLp.z ) * 1.63 );',
          '  float spiraMicroH = clamp( spiraPebA * spiraPebB * 0.65 + spiraPebC * 0.35, -1.0, 1.0 );',
        ].join('\n');
      } else {
        // Directional brushed forged-steel micro-grain for armor, blades & gold filigree
        heightExpr = [
          '  vec3 spiraMp = vSpiraSurfacePos;',
          '  float spiraMicroH = sin( spiraMp.x * 420.0 + spiraMp.z * 380.0 + sin( spiraMp.y * 55.0 ) * 1.4 ) * 0.60',
          '                    + cos( ( spiraMp.x - spiraMp.z ) * 680.0 + spiraMp.y * 38.0 ) * 0.40;',
        ].join('\n');
        maskExpr = '0.35 + 0.65 * clamp( metalnessFactor, 0.0, 1.0 )';
      }

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        [
          '#include <normal_fragment_maps>',
          '{',
          '  float spiraFoot = max( length( dFdx( vSpiraSurfacePos ) ), length( dFdy( vSpiraSurfacePos ) ) );',
          '  float spiraDetailFade = ( 1.0 - smoothstep( 0.0024, 0.0115, spiraFoot ) ) * ( ' + maskExpr + ' );',
          '  if ( spiraDetailFade > 0.01 ) {',
          heightExpr,
          '    vec3 spiraPosV = -vViewPosition;',
          '    vec3 spiraSigmaS = dFdx( spiraPosV );',
          '    vec3 spiraSigmaT = dFdy( spiraPosV );',
          '    vec3 spiraR1 = cross( spiraSigmaT, normal );',
          '    vec3 spiraR2 = cross( normal, spiraSigmaS );',
          '    float spiraDet = dot( spiraSigmaS, spiraR1 );',
          '    float spiraAbsDet = abs( spiraDet );',
          '    if ( spiraAbsDet > 1e-9 ) {',
          '      vec3 spiraGrad = ( sign( spiraDet ) / spiraAbsDet ) * ( dFdx( spiraMicroH ) * spiraR1 + dFdy( spiraMicroH ) * spiraR2 );',
          '      float spiraGradLen = length( spiraGrad );',
          `      vec3 spiraClampedGrad = spiraGradLen > 1e-5 ? spiraGrad * ( min( spiraGradLen * ${f32(profile.microNormalMeters)}, 0.34 ) / spiraGradLen ) : vec3( 0.0 );`,
          '      normal = normalize( normal - spiraClampedGrad * spiraDetailFade );',
          '    }',
          '  }',
          '}',
        ].join('\n'),
      );
    }

    // 3. Surface-specific 2026 lighting responses in `#include <lights_fragment_end>`:
    //    - Painterly albedo-masked diffuse rim + dual-hemisphere sky/ground bounce
    //    - `skin`/`organic`: Pre-Integrated Dual-Lobe SSS (wrap=0.34 crimson-peach terminator + back translucency)
    //    - `cloth`: Charlie/velvet microfiber grazing sheen (strictly matte diffuse!)
    //    - `hair`: Dual-Band Anisotropic Kajiya-Kay silk sheen
    //    - `leather`: Warm low-contrast saddle grazing sheen
    //    - `metal`/`weapon`: High-contrast brushed anisotropic glint + crisp HDR bevel Fresnel
    const lightEndLines: string[] = [
      '#include <lights_fragment_end>',
      '{',
      '  vec3 spiraV = normalize( vViewPosition );',
      '  float spiraNdotV = clamp( dot( normal, spiraV ), 0.0, 1.0 );',
      `  float spiraRim = pow( 1.0 - spiraNdotV, ${f32(rimPower)} );`,
      '  float spiraHeadroom = clamp( 1.0 - max( reflectedLight.directDiffuse.r, max( reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b ) ) * 0.76, 0.16, 1.0 );',
      '  float spiraNonMetal = 1.0 - clamp( metalnessFactor, 0.0, 1.0 );',
      '  vec3 spiraViewUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
      '#if NUM_DIR_LIGHTS > 0',
      '  vec3 spiraKeyL = normalize( directionalLights[ 0 ].direction );',
      '  vec3 spiraKeyRaw = directionalLights[ 0 ].color;',
      '  vec3 spiraKeyTint = spiraKeyRaw / ( 1.0 + max( spiraKeyRaw.r, max( spiraKeyRaw.g, spiraKeyRaw.b ) ) * 0.42 );',
      '#else',
      '  vec3 spiraKeyL = normalize( vec3( -0.35, 0.76, 0.54 ) );',
      '  vec3 spiraKeyTint = vec3( 0.95, 0.90, 0.84 );',
      '#endif',
      '  float spiraNoL = dot( normal, spiraKeyL );',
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
      const isHumanSkin = surface === 'skin' || opts.skinBoost === true;
      lightEndLines.push(
        // Pre-Integrated Dual-Lobe Subsurface Scattering (wrap = 0.34 hemoglobin crimson-peach terminator on skin,
        // or biome-tinted wrap translucency on organic boss hides + warm back-lit rim translucency)
        '  float spiraWrapBroad = clamp( ( spiraNoL + 0.34 ) / 1.34, 0.0, 1.0 );',
        '  float spiraTermBand = clamp( spiraWrapBroad - max( spiraNoL, 0.0 ), 0.0, 1.0 );',
        '  float spiraTermPeak = exp( -pow( ( spiraNoL - 0.04 ) * 2.85, 2.0 ) );',
        isHumanSkin
          ? `  vec3 spiraSssCrimson = mix( vec3( 0.96, 0.30, 0.20 ), vec3( ${f32(sssCol.r)}, ${f32(sssCol.g)}, ${f32(sssCol.b)} ), 0.38 );`
          : `  vec3 spiraSssCrimson = vec3( ${f32(sssCol.r)}, ${f32(sssCol.g)}, ${f32(sssCol.b)} ) * 0.95;`,
        isHumanSkin
          ? `  vec3 spiraSssPeach = mix( vec3( 1.00, 0.66, 0.50 ), vec3( ${f32(sssCol.r)}, ${f32(sssCol.g)}, ${f32(sssCol.b)} ), 0.32 );`
          : `  vec3 spiraSssPeach = mix( vec3( ${f32(sssCol.r)}, ${f32(sssCol.g)}, ${f32(sssCol.b)} ), vec3( 1.0, 0.88, 0.78 ), 0.28 );`,
        '  vec3 spiraDualTerm = spiraSssCrimson * ( spiraTermPeak * 0.64 + spiraTermBand * 0.72 ) + spiraSssPeach * spiraTermBand * 0.56;',
        // Subtle warm back-lit rim translucency across ears, cheeks, fingers & shoulders
        '  vec3 spiraBackH = normalize( -spiraKeyL + normal * 0.45 );',
        '  float spiraBackTrans = pow( clamp( dot( spiraV, spiraBackH ), 0.0, 1.0 ), 3.0 ) * pow( 1.0 - spiraNdotV, 1.8 );',
        // Soft shadow-side ambient warmth so unlit skin never goes dead clay grey
        '  float spiraShadowFill = clamp( 1.0 - max( dot( reflectedLight.directDiffuse, vec3( 0.333 ) ), 0.0 ) * 1.45, 0.0, 1.0 ) * ( 0.35 + 0.65 * spiraNdotV );',
        `  vec3 spiraSssTotal = spiraDualTerm * spiraKeyTint + spiraSssCrimson * spiraBackTrans * 0.52 + spiraSssPeach * spiraShadowFill * 0.24;`,
        `  reflectedLight.indirectDiffuse += diffuseColor.rgb * spiraSssTotal * spiraNonMetal * spiraHeadroom * ${f32(sssStrength)};`,
      );
    }

    if (profile.velvetSheen > 0.001) {
      lightEndLines.push(
        // Charlie / Velvet microfiber grazing-angle fabric sheen (strictly matte diffuse — ZERO plastic glare!)
        '  float spiraVelvet = pow( 1.0 - spiraNdotV, 3.2 );',
        '  float spiraClothLit = clamp( 0.36 + dot( reflectedLight.directDiffuse, vec3( 0.44 ) ), 0.36, 1.12 );',
        '  float spiraClothLuma = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );',
        '  vec3 spiraSheenTint = mix( vec3( max( spiraClothLuma, 0.07 ) ), diffuseColor.rgb, 0.50 ) * 1.16 + vec3( 0.022 );',
        `  reflectedLight.indirectDiffuse += spiraSheenTint * spiraVelvet * spiraClothLit * ${f32(profile.velvetSheen)} * spiraNonMetal * spiraHeadroom;`,
      );
    }

    if (profile.hairSheen > 0.001) {
      lightEndLines.push(
        // Dual-Band Anisotropic Kajiya-Kay Silk Hair Sheen (primary cool sky-tinted band + broader warm albedo-shifted secondary band)
        '  vec3 spiraT = normalize( spiraViewUp - normal * dot( spiraViewUp, normal ) + vec3( 1e-4 ) );',
        '  float spiraStrandShift = sin( ( vSpiraSurfacePos.x * 165.0 + vSpiraSurfacePos.z * 165.0 ) + sin( vSpiraSurfacePos.y * 28.0 ) * 1.6 ) * 0.075;',
        '  vec3 spiraHairH = normalize( spiraV + normalize( mix( spiraKeyL, vec3( -0.30, 0.80, 0.52 ), 0.32 ) ) );',
        '  vec3 spiraT1 = normalize( spiraT + normal * ( -0.10 + spiraStrandShift ) );',
        '  vec3 spiraT2 = normalize( spiraT + normal * ( 0.14 + spiraStrandShift * 1.25 ) );',
        '  float spiraT1H = dot( spiraT1, spiraHairH );',
        '  float spiraT2H = dot( spiraT2, spiraHairH );',
        '  float spiraBandPrimary = pow( sqrt( max( 0.0, 1.0 - spiraT1H * spiraT1H ) ), 48.0 );',
        '  float spiraBandSecondary = pow( sqrt( max( 0.0, 1.0 - spiraT2H * spiraT2H ) ), 18.0 );',
        '  float spiraHairFacing = smoothstep( -0.18, 0.45, spiraNoL );',
        `  vec3 spiraHairPrimaryCol = mix( diffuseColor.rgb * 0.92 + vec3( 0.10 ), vec3( ${f32(skyCol.r)}, ${f32(skyCol.g)}, ${f32(skyCol.b)} ) * 0.95 + vec3( 0.20 ), 0.44 );`,
        '  vec3 spiraHairSecondaryCol = diffuseColor.rgb * vec3( 1.26, 1.08, 0.92 ) + vec3( 0.025 );',
        `  reflectedLight.indirectSpecular += ( spiraHairPrimaryCol * spiraBandPrimary * 0.62 + spiraHairSecondaryCol * spiraBandSecondary * 0.52 ) * spiraHairFacing * ${f32(profile.hairSheen)} * spiraNonMetal * spiraHeadroom;`,
      );
    }

    if (profile.leatherSheen > 0.001) {
      lightEndLines.push(
        // Warm low-contrast oiled saddle leather grazing highlight on belts, boots & gauntlets
        '  float spiraSaddleGrazing = pow( 1.0 - spiraNdotV, 2.45 ) * ( 0.42 + 0.58 * max( spiraNoL, 0.0 ) );',
        '  vec3 spiraSaddleCol = mix( diffuseColor.rgb * 1.20, vec3( 0.96, 0.80, 0.62 ), 0.28 );',
        `  reflectedLight.indirectDiffuse += spiraSaddleCol * spiraSaddleGrazing * ${f32(profile.leatherSheen)} * spiraNonMetal * spiraHeadroom;`,
        `  reflectedLight.indirectSpecular += spiraSaddleCol * pow( 1.0 - spiraNdotV, 3.6 ) * max( spiraNoL, 0.0 ) * 0.042 * spiraNonMetal * spiraHeadroom;`,
      );
    }

    if (profile.metalFresnel > 0.001) {
      lightEndLines.push(
        // 2026 UE5-grade Brushed Metal, Weapon & Armor HDR Fresnel + Directional Anisotropic Glint + Bevel Specular Crest
        '  float spiraMetalWeight = 0.38 + 0.62 * clamp( metalnessFactor, 0.0, 1.0 );',
        '  float spiraMetalEdge = pow( 1.0 - spiraNdotV, 3.2 );',
        '  float spiraMetalCrest = pow( 1.0 - spiraNdotV, 5.2 ) * smoothstep( -0.10, 0.65, spiraNoL );',
        '  vec3 spiraMetalT = normalize( spiraViewUp - normal * dot( spiraViewUp, normal ) + vec3( 1e-4 ) );',
        '  vec3 spiraMetalH = normalize( spiraV + spiraKeyL );',
        '  float spiraMetalTH = dot( spiraMetalT, spiraMetalH );',
        '  float spiraBrushedGlint = pow( sqrt( max( 0.0, 1.0 - spiraMetalTH * spiraMetalTH ) ), 34.0 ) * smoothstep( -0.04, 0.55, spiraNoL );',
        '  float spiraSharpSpec = pow( max( dot( normal, spiraMetalH ), 0.0 ), 42.0 ) * ( 1.0 - smoothstep( 0.25, 0.62, roughnessFactor ) );',
        '  vec3 spiraMetalTint = mix( vec3( 0.94, 0.97, 1.0 ), diffuseColor.rgb * 1.38 + vec3( 0.16 ), clamp( metalnessFactor, 0.0, 1.0 ) );',
        `  reflectedLight.indirectSpecular += spiraMetalTint * ( spiraMetalEdge * 0.78 + spiraBrushedGlint * 0.68 + spiraMetalCrest * 0.62 + spiraSharpSpec * 0.48 ) * spiraKeyTint * ${f32(profile.metalFresnel)} * spiraMetalWeight;`,
      );
    }

    if (profile.eyeCatchlight > 0.001) {
      lightEndLines.push(
        // Dedicated wet cornea twin micro-specular catchlight (`roughness 0.08`) so character eyes look truly alive!
        '  vec3 spiraEyeH1 = normalize( spiraV + normalize( mix( spiraKeyL, vec3( -0.28, 0.58, 0.76 ), 0.35 ) ) );',
        '  vec3 spiraEyeH2 = normalize( spiraV + normalize( vec3( 0.42, 0.36, 0.83 ) ) );',
        '  float spiraGlint1 = pow( max( dot( normal, spiraEyeH1 ), 0.0 ), 180.0 );',
        '  float spiraGlint2 = pow( max( dot( normal, spiraEyeH2 ), 0.0 ), 92.0 );',
        `  vec3 spiraCatchCol = spiraKeyTint * spiraGlint1 * 1.15 + vec3( ${f32(skyCol.r)}, ${f32(skyCol.g)}, ${f32(skyCol.b)} ) * spiraGlint2 * 0.42;`,
        `  reflectedLight.directSpecular += spiraCatchCol * ${f32(profile.eyeCatchlight)};`,
      );
    } else if (isFaceAtlas) {
      lightEndLines.push(
        // FFX HD Face/CTA Atlas: keep face skin 100% MATTE while giving iris/sclera/pupil pixels a crisp living
        // cornea micro-specular catchlight + subtle warm chiaroscuro facial rim-contrast lift for Bestiary & Campfire close-ups!
        '  float spiraWarmSkin = smoothstep( 0.03, 0.11, diffuseColor.r - diffuseColor.b ) * smoothstep( 0.01, 0.06, diffuseColor.r - diffuseColor.g );',
        '  float spiraFaceLuma = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );',
        '  float spiraCoolIris = smoothstep( 0.02, 0.13, max( diffuseColor.b, diffuseColor.g ) - diffuseColor.r );',
        '  float spiraScleraOrPupil = smoothstep( 0.40, 0.66, spiraFaceLuma ) * 0.72 + smoothstep( 0.14, 0.03, spiraFaceLuma ) * 0.90;',
        '  float spiraEyePixelMask = clamp( ( 1.0 - spiraWarmSkin ) * ( spiraCoolIris + spiraScleraOrPupil ), 0.0, 1.0 ) * spiraNonMetal;',
        '  if ( spiraEyePixelMask > 0.01 ) {',
        '    vec3 spiraEyeH1 = normalize( spiraV + normalize( mix( spiraKeyL, vec3( -0.26, 0.56, 0.78 ), 0.38 ) ) );',
        '    vec3 spiraEyeH2 = normalize( spiraV + normalize( vec3( 0.44, 0.34, 0.83 ) ) );',
        '    float spiraEyeSpec1 = pow( max( dot( normal, spiraEyeH1 ), 0.0 ), 210.0 );',
        '    float spiraEyeSpec2 = pow( max( dot( normal, spiraEyeH2 ), 0.0 ), 108.0 );',
        `    reflectedLight.directSpecular += ( spiraKeyTint * spiraEyeSpec1 * 0.92 + vec3( ${f32(skyCol.r)}, ${f32(skyCol.g)}, ${f32(skyCol.b)} ) * spiraEyeSpec2 * 0.32 ) * spiraEyePixelMask;`,
        '  }',
        // Warm grazing chiaroscuro rim-contrast lift on character faces (strictly diffuse, zero plastic glare!)
        '  float spiraFaceWarmRim = pow( 1.0 - spiraNdotV, 2.75 ) * smoothstep( -0.18, 0.58, spiraNoL );',
        `  vec3 spiraWarmLiftCol = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.24, 1.04, 0.88 ), 0.62 );`,
        '  reflectedLight.indirectDiffuse += spiraWarmLiftCol * spiraFaceWarmRim * 0.078 * spiraNonMetal * spiraHeadroom;',
      );
    }

    lightEndLines.push('}');
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', lightEndLines.join('\n'));
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}
