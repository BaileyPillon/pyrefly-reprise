/**
 * Painterly-Realistic PBR Character & Boss Look (`src/engine/spira3d/SpiraCharacterLook.ts`).
 *
 * Bridges FFVII Remake / Clair Obscur: Expedition 33 material fidelity into WebGL2:
 *  1. Biome-matched HDR Studio + Sky PMREM Environment Map (`SpiraStudioEnv`) so metallic
 *     armor, Brotherhood's water-crystal blade, gold filigree, silk, leather, and iridescent
 *     wyrm scales reflect realistic studio softboxes + arena horizon bounce.
 *  2. `patchSpiraPbr()` — injects physically grounded subsurface-scattering wrap warmth
 *     (lifelike skin/flesh in shadow terminators) and biome-tinted Fresnel rim lighting into
 *     `MeshStandardMaterial` while preserving authored PBR normal/roughness/metallic/emissive maps.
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
    keyPanel: 0xeaf4ff,
    keyBoost: 1.25,
    rimPanel: 0xffd796,
    rimBoost: 1.3,
    fillPanel: 0x8bc2f0,
    envIntensity: 0.44,
    rimTint: 0x9ee0ff,
    rimStrength: 0.16,
    sssTint: 0xdc9684,
  },
  fahrenheit: {
    zenith: 0x11458e,
    horizon: 0x8ec4eb,
    ground: 0x455668,
    keyPanel: 0xfff5e4,
    keyBoost: 1.32,
    rimPanel: 0x9ce3ff,
    rimBoost: 1.18,
    fillPanel: 0xc2e2ff,
    envIntensity: 0.5,
    rimTint: 0xffe4b3,
    rimStrength: 0.15,
    sssTint: 0xe6987e,
  },
  zanarkand: {
    zenith: 0x160f34,
    horizon: 0x644c98,
    ground: 0x221a38,
    keyPanel: 0xffe6cc,
    keyBoost: 1.28,
    rimPanel: 0x96e2ff,
    rimBoost: 1.38,
    fillPanel: 0xd296f5,
    envIntensity: 0.48,
    rimTint: 0xb6dfff,
    rimStrength: 0.2,
    sssTint: 0xe696a6,
  },
  'dreams-end': {
    zenith: 0x240b12,
    horizon: 0xa44222,
    ground: 0x321c26,
    keyPanel: 0xffdeb4,
    keyBoost: 1.34,
    rimPanel: 0x7ce6ff,
    rimBoost: 1.45,
    fillPanel: 0xf08e5c,
    envIntensity: 0.5,
    rimTint: 0x8be4ff,
    rimStrength: 0.2,
    sssTint: 0xee8a68,
  },
  macalania: {
    zenith: 0x091d3a,
    horizon: 0x52accb,
    ground: 0x1c3c54,
    keyPanel: 0xe4f5ff,
    keyBoost: 1.22,
    rimPanel: 0x7effdf,
    rimBoost: 1.24,
    fillPanel: 0x82c4f5,
    envIntensity: 0.46,
    rimTint: 0x8ceeff,
    rimStrength: 0.16,
    sssTint: 0xdc9484,
  },
  bevelle: {
    zenith: 0x130c29,
    horizon: 0x4d3b86,
    ground: 0x201836,
    keyPanel: 0xf0e6ff,
    keyBoost: 1.26,
    rimPanel: 0xffa8df,
    rimBoost: 1.34,
    fillPanel: 0x84ccf5,
    envIntensity: 0.48,
    rimTint: 0xd0b0ff,
    rimStrength: 0.18,
    sssTint: 0xe2929c,
  },
  campfire: {
    zenith: 0x18132c,
    horizon: 0xd96b2c,
    ground: 0x2a1812,
    keyPanel: 0xffb366,
    keyBoost: 2.4,
    rimPanel: 0x8ad4ff,
    rimBoost: 1.85,
    fillPanel: 0xffd29e,
    envIntensity: 0.78,
    rimTint: 0xffb870,
    rimStrength: 0.24,
    sssTint: 0xf08c64,
  },
  studio: {
    zenith: 0x1a2846,
    horizon: 0x55739b,
    ground: 0x202a38,
    keyPanel: 0xfff6ea,
    keyBoost: 1.35,
    rimPanel: 0x8ce2ff,
    rimBoost: 1.3,
    fillPanel: 0xb8d0f2,
    envIntensity: 0.52,
    rimTint: 0x9ee2ff,
    rimStrength: 0.16,
    sssTint: 0xe49884,
  },
};

/**
 * Generates a biome-matched HDR studio + sky PMREM cubemap once on first render
 * and binds it to `scene.environment` so metallic armor, blades, silk, leather, and
 * scales receive crisp physically based reflections.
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

      // Soft biome gradient dome (top / horizon / ground bounce)
      const upperGeo = new SphereGeometry(24, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const upperMat = new MeshBasicMaterial({ color: spec.zenith, side: BackSide });
      const upper = new Mesh(upperGeo, upperMat);
      envScene.add(upper);

      const bandGeo = new SphereGeometry(23.5, 24, 8, 0, Math.PI * 2, Math.PI * 0.38, Math.PI * 0.26);
      const bandMat = new MeshBasicMaterial({ color: spec.horizon, side: BackSide });
      envScene.add(new Mesh(bandGeo, bandMat));

      const lowerGeo = new SphereGeometry(23.8, 24, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48);
      const lowerMat = new MeshBasicMaterial({ color: spec.ground, side: BackSide });
      envScene.add(new Mesh(lowerGeo, lowerMat));

      disposables.push(upperGeo, upperMat, bandGeo, bandMat, lowerGeo, lowerMat);

      // HDR specular softboxes so armor/steel/crystal catch clean studio highlights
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

      addPanel(spec.keyPanel, spec.keyBoost, [-10, 12, 11], [12, 8]);
      addPanel(spec.rimPanel, spec.rimBoost, [11, 8, -11], [11, 7]);
      addPanel(spec.fillPanel, 0.85, [9, 6, 12], [10, 6]);
      addPanel(spec.horizon, 0.72, [0, 16, 0], [16, 16]);

      const pmrem = new PMREMGenerator(renderer);
      this.target = pmrem.fromScene(envScene, 0.032, 0.1, 60);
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
  /** Role adjusts rim and subsurface wrap intensity (`boss` gets dramatic hero silhouette rim). */
  readonly role: 'hero' | 'boss';
  /** Extra SSS boost for explicit flesh/skin materials (e.g. `sss-Skinned` on Seymour/Evrae). */
  readonly skinBoost?: boolean;
  /** Whether the mesh carries authored normal/MR/emissive maps (`spira-pbr` or Meshy PBR). */
  readonly hasAuthoredPbr?: boolean;
}

const f32 = (n: number): string => (Number.isInteger(n) ? `${n}.0` : n.toFixed(4));

/**
 * Enhances a `MeshStandardMaterial` with Painterly-Realistic PBR shading:
 *  - Soft subsurface wrap warmth in shadow terminators (eliminates dead grey clay shadows)
 *  - Grazing Fresnel rim highlight tinted by the active Spira biome
 *  - Crisp environment map reflection boost & tangent normal strength
 *
 * Chains safely with `patchRim` (`yrp3d/rim.ts`) via a distinct `customProgramCacheKey`.
 */
export function patchSpiraPbr(mat: MeshStandardMaterial, opts: SpiraPbrPatchOptions): void {
  const spec = BIOME_ENV_SPECS[opts.biome];
  const rimCol = new Color(spec.rimTint);
  const sssCol = new Color(spec.sssTint);
  const groundCol = new Color(spec.ground);
  const skyCol = new Color(spec.horizon);

  const sssStrength = opts.skinBoost ? 0.14 : opts.role === 'boss' ? 0.085 : 0.075;
  const rimStrength = spec.rimStrength * (opts.role === 'boss' ? 0.98 : 0.68);
  const rimPower = opts.role === 'boss' ? 3.0 : 3.2;
  const sheenStrength = opts.role === 'boss' ? 0.11 : 0.15;

  // Respect authored GLB normalScale (gentle 0.42..0.68 on FFX HD faces/cloth!) instead of forcing deep-fried >=1.15 bumps
  mat.envMapIntensity = opts.role === 'boss' ? (opts.hasAuthoredPbr ? 0.92 : 0.62) : 0.7;
  if (mat.normalMap && !mat.normalScale) {
    mat.normalScale = new Vector2(0.55, 0.55);
  }

  const tag = `spira-pbr3:${opts.biome}:${opts.role}:${opts.skinBoost ? 'sss' : 'std'}`;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(mat, shader, renderer);
    const injection = [
      '#include <lights_fragment_end>',
      '{',
      '  vec3 spiraV = normalize( vViewPosition );',
      '  float spiraNdotV = clamp( dot( normal, spiraV ), 0.0, 1.0 );',
      `  float spiraFres = pow( 1.0 - spiraNdotV, ${f32(rimPower)} );`,
      // Suppress rim/SSS boost on already-bright white surfaces (Yuna's white obi, Kimahri's mane) so bloom stays clean
      '  float spiraHeadroom = clamp( 1.0 - max( reflectedLight.directDiffuse.r, max( reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b ) ) * 0.72, 0.16, 1.0 );',
      '  float spiraRough = clamp( roughnessFactor, 0.0, 1.0 );',
      '  float spiraMetal = clamp( metalnessFactor, 0.0, 1.0 );',
      '  float spiraSpecMask = mix( 1.32, 0.48, spiraRough );',
      `  reflectedLight.directSpecular += vec3( ${f32(rimCol.r)}, ${f32(rimCol.g)}, ${f32(rimCol.b)} ) * spiraFres * ${f32(rimStrength)} * spiraSpecMask * spiraHeadroom;`,
      // 2026 Kajiya-Kay / Charlie fabric & hair grazing velvet sheen on non-metallic textiles & hair
      '  float spiraClothMask = smoothstep( 0.25, 0.82, spiraRough ) * ( 1.0 - spiraMetal );',
      '  float spiraSheen = pow( 1.0 - spiraNdotV, 2.2 ) * spiraClothMask * spiraHeadroom;',
      `  vec3 spiraSheenCol = mix( diffuseColor.rgb * 1.25 + vec3( 0.14 ), vec3( ${f32(rimCol.r)}, ${f32(rimCol.g)}, ${f32(rimCol.b)} ), 0.42 );`,
      `  reflectedLight.indirectSpecular += spiraSheenCol * spiraSheen * ${f32(sheenStrength)};`,
      // Dual-hemisphere sky-vs-ground biome bounce so heroes & bosses feel physically embedded in their arena
      '  vec3 spiraViewUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
      '  float spiraUpDot = dot( normal, spiraViewUp );',
      '  float spiraGroundMask = clamp( -spiraUpDot, 0.0, 1.0 );',
      '  float spiraSkyMask = clamp( spiraUpDot, 0.0, 1.0 );',
      `  vec3 spiraBounce = vec3( ${f32(groundCol.r)}, ${f32(groundCol.g)}, ${f32(groundCol.b)} ) * spiraGroundMask * 0.16 + vec3( ${f32(skyCol.r)}, ${f32(skyCol.g)}, ${f32(skyCol.b)} ) * spiraSkyMask * 0.07;`,
      '  reflectedLight.indirectDiffuse += diffuseColor.rgb * spiraBounce * ( 1.0 - spiraMetal ) * spiraHeadroom;',
      // Warm subsurface-scattering wrap fill strictly in deep shadow terminators
      '  float spiraWrap = clamp( 1.0 - max( dot( reflectedLight.directDiffuse, vec3( 0.333 ) ), 0.0 ) * 1.4, 0.0, 1.0 );',
      '  float spiraSkinFactor = ( 1.0 - spiraMetal ) * spiraWrap * ( 0.42 + 0.58 * spiraNdotV ) * spiraHeadroom;',
      `  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( ${f32(sssCol.r)}, ${f32(sssCol.g)}, ${f32(sssCol.b)} ) * spiraSkinFactor * ${f32(sssStrength)};`,
      '}',
    ].join('\n');
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', injection);
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}|${tag}`;
  mat.needsUpdate = true;
}
