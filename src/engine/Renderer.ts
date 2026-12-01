import {
  DepthFormat,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  RGBAFormat,
  SRGBColorSpace,
  Scene,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Camera,
} from 'three';
import { setPaintedAnisotropy } from './PaintedArt.ts';
import { artBudget, setBufferWidth, setGpuInfo, setMaxTextureSize } from './ArtDevice.ts';
import { MsaaRenderPass, parseAaOverride, type AaMode } from './PostAa.ts';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { maskBloomHighPass, setFigureBloomMask } from './BloomMask.ts';
import { TiltShiftShader } from './shaders/TiltShiftShader.ts';
import { GradeShader } from './shaders/GradeShader.ts';
import { SpiraDepthFxPass } from './spira3d/SpiraDepthFxPass.ts';
import { eyeCandy } from './fx/EyeCandy.ts';
import { GoldenHour } from './fx/a/GoldenHour.ts';
import { CrispRig } from './crisp/CrispRig.ts';
import { applyFigureTrue, bloomMaskFor, figureTrueFromAddress, figureTrueOf } from './figureTrue.ts';
import { LookRig, lookWanted } from './look/LookRig.ts'; // demo looks: `?look=` (dev flag only; nothing is built without it)
import { frameSeconds } from './FrameClock.ts';
export interface RendererOptions {
  /** Element the <canvas> is appended to. Defaults to #game. */
  container?: HTMLElement;
  /** Vertical field of view for the default camera. HD-2D wants a long lens. */
  fov?: number;
  /** Hard ceiling on devicePixelRatio, to keep the post chain affordable. */
  maxPixelRatio?: number;
}

/** Tunables surfaced for scenes and the debug API. */
export interface PostSettings {
  bloomThreshold: number;
  bloomStrength: number;
  bloomRadius: number;
  tiltFocus: number;
  tiltBandWidth: number;
  tiltMaxBlur: number;
}

const DEFAULT_POST: PostSettings = {
  bloomThreshold: 0.9,
  bloomStrength: 0.5,
  bloomRadius: 0.55,
  tiltFocus: 0.34,
  tiltBandWidth: 0.22,
  tiltMaxBlur: 6,
};

/**
 * The whole look of one scene in one object: post-chain settings plus the
 * colour grade. Scenes ship a `ScenePalette`, the debug API can patch it, and
 * `docs/ENGINE-API.md` documents the fields.
 *
 * Grade semantics match `GradeShader`: `out = ((in * gain) + lift) ^ (1/gamma)`,
 * then a shadow split-tone, saturation, grain and vignette.
 */
export interface ScenePalette {
  /** For debugging / snapshots only. */
  name?: string;
  /** Shadow offset per channel. Neutral = [0, 0, 0]. */
  lift?: [number, number, number];
  /** Midtone curve per channel. Neutral = [1, 1, 1]. */
  gamma?: [number, number, number];
  /** Highlight multiplier per channel. Neutral = [1, 1, 1]. */
  gain?: [number, number, number];
  saturation?: number;
  vignette?: number;
  vignetteRadius?: number;
  /** Hue pushed into the shadows, as a 0..1 RGB triple. */
  shadowTint?: [number, number, number];
  shadowTintAmount?: number;
  /** Animated film grain, 0..0.08. */
  grain?: number;
  /** Renderer exposure; painted backdrops usually want a touch under 1. */
  exposure?: number;
  bloomThreshold?: number;
  bloomStrength?: number;
  bloomRadius?: number;
  tiltFocus?: number;
  tiltBandWidth?: number;
  tiltMaxBlur?: number;
  /** How far the painted figures are kept out of the bloom, 0..1 (`BloomMask.ts`). Unset is 0, not "keep". */
  figureBloomMask?: number;
  /** The room's haze (`GradeShader`): a veil of `hazeColor` over all but the painted figures, `hazeAmount` thick at the bottom edge, the middle and the top edge (0..1), thinning toward the sides by `hazeSide` (0..1). Every palette resets them: unset is none. */
  hazeColor?: [number, number, number];
  hazeAmount?: [number, number, number];
  hazeSide?: number;
  /** Release 82 Real Spira 3D: enable ACES Filmic Tone Mapping + exact sRGB transfer curve in GradeShader (default false for 2D parity). */
  filmic?: boolean;
  /** Release 84 Living Spira 2026: subtle horizontal anamorphic highlight streak (only when `filmic: true`). */
  anamorphic?: number;
  /** Release 84: tint RGB of the horizontal anamorphic streak. */
  anamorphicTint?: [number, number, number];
  /** Release 84: micro-optical corner chromatic dispersion (only when `filmic: true`). */
  chroma?: number;
  /** Release 84: screen-space optical sun/aurora/sin-core radial wash `[uvX, uvY, strength]`. */
  sunGlow?: [number, number, number];
  /** Release 84: linear RGB color of the optical radial wash. */
  sunColor?: [number, number, number];
}

/**
 * Owns the WebGL renderer, the default perspective camera and the HD-2D post
 * chain:
 *
 *   RenderPass (or the supersampled scene pass) -> UnrealBloomPass -> TiltShift(H) -> TiltShift(V) -> [the MAX mix's SMAA / FXAA] -> [sharpen] -> Grade
 *
 * The scene pass, the sharpening and the anti-aliasing follow the sharpness ladder (`crisp/CrispRig.ts`). Call {@link render} every frame with
 * the scene and camera to draw.
 */
export class Renderer {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  readonly composer: EffectComposer;
  readonly container: HTMLElement;

  readonly bloomPass: UnrealBloomPass;
  readonly tiltH: ShaderPass;
  readonly tiltV: ShaderPass;
  readonly gradePass: ShaderPass;
  /** Release 92 Pillar 1: real-time screen-space GTAO + depth-aware atmospheric perspective (strictly active when `uFilmic > 0.5`). */
  readonly depthFxPass: SpiraDepthFxPass;

  private readonly renderPass: RenderPass;
  /**
   * Release 39: the scene pass of an MSAA chain (disabled unless `aaMode` is `msaa`), and the SMAA pass after the grade (`PostAa.ts`); both are
   * overrides for a capture (`?aa=`), off on every rung of the sharpness ladder (the MAX mix's own SMAA is the only one a frame needs, and a
   * supersampled frame needs none), and the SMAA pass is built only when something asks for it.
   */
  private readonly msaaPass: MsaaRenderPass;
  private smaaPass: SMAAPass | null = null;
  /** The sharpness ladder's passes and switchboard (`crisp/CrispRig.ts`): the supersampled scene pass, the sharpening, the frame-time governor. */
  readonly crisp: CrispRig;
  private aa: AaMode = 'off';
  private readonly hasAaOverride: boolean;
  private filmicAutoSmaa = false;
  private lastFilmicState = false;
  private readonly hasDepthHdrTarget: boolean;
  private readonly maxPixelRatio: number;
  /** Drawn after the post chain, straight onto the finished frame (the spell effects, `SpellFxLayer`). */
  private readonly overlays = new Set<(renderer: WebGLRenderer) => void>();
  private readonly onWindowResize = (): void => this.resize();
  private disposed = false;
  private impactPulse = 0;
  private bossCrisisOptical = 0;
  private slowMoOptical = 0;
  private cinemaDofOptical = 0;
  private lastRenderTime = 0;

  constructor(opts: RendererOptions = {}) {
    const container =
      opts.container ?? (document.getElementById('game') as HTMLElement | null) ?? document.body;
    this.container = container;
    this.maxPixelRatio = opts.maxPixelRatio ?? 2;

    this.renderer = new WebGLRenderer({
      antialias: false, // the tilt-shift + grade passes read better without MSAA edges
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
      // Keeps the framebuffer readable after compositing so e2e tests and the
      // critic can sample the canvas (drawImage / toDataURL / readPixels).
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    // NoToneMapping, per research/visual-bible.md 6.4: the painted planes are
    // unlit ShaderMaterials that never see the tone mapper, so tone-mapping the
    // lit geometry would leave the ground several stops darker than the
    // characters standing on it. Grading happens in GradeShader instead.
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setClearColor(0x04060b, 1);
    // Painted 2.5D wants real ground shadows under the figures and the props.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    setPaintedAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    // Release 39: the art budget follows the device (`ArtDevice.ts`): tell it which GPU this is, and keep the buffer width current in `resize`.
    setMaxTextureSize(this.renderer.capabilities.maxTextureSize);
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      setGpuInfo(dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : null);
    } catch {
      setGpuInfo(null);
    }
    this.renderer.domElement.setAttribute('data-role', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    const { width, height } = this.measure();

    this.camera = new PerspectiveCamera(opts.fov ?? 34, width / height, 0.1, 400);
    this.camera.position.set(0, 3.4, 9);
    this.camera.lookAt(0, 1.4, 0);

    const dpr = this.pixelRatio();
    const isWebGL2 = Boolean(this.renderer.capabilities?.isWebGL2);
    let composerTarget: WebGLRenderTarget | undefined;
    if (isWebGL2) {
      try {
        const rtW = Math.max(1, Math.round(width * dpr));
        const rtH = Math.max(1, Math.round(height * dpr));
        const depthTex = new DepthTexture(rtW, rtH, UnsignedIntType);
        depthTex.format = DepthFormat;
        composerTarget = new WebGLRenderTarget(rtW, rtH, {
          type: HalfFloatType,
          format: RGBAFormat,
          minFilter: LinearFilter,
          magFilter: LinearFilter,
          depthBuffer: true,
          depthTexture: depthTex,
        });
        composerTarget.texture.name = 'Renderer.hdrTarget1';
      } catch {
        composerTarget = undefined;
      }
    }
    this.hasDepthHdrTarget = Boolean(composerTarget?.depthTexture);
    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    // RenderPass wants a scene up front; the real one is swapped in per frame.
    this.renderPass = new RenderPass(new Scene(), this.camera);
    this.composer.addPass(this.renderPass);
    this.msaaPass = new MsaaRenderPass(new Scene(), this.camera, artBudget().msaaSamples);
    this.composer.addPass(this.msaaPass);

    // Release 92 Pillar 1: inserted right after RenderPass/MsaaRenderPass (and CrispRig inserts
    // SsaaRenderPass immediately after msaaPass, keeping SpiraDepthFxPass right before UnrealBloomPass).
    this.depthFxPass = new SpiraDepthFxPass();
    this.depthFxPass.enabled = false;
    this.composer.addPass(this.depthFxPass);

    this.bloomPass = new UnrealBloomPass(
      new Vector2(width, height),
      DEFAULT_POST.bloomStrength,
      DEFAULT_POST.bloomRadius,
      DEFAULT_POST.bloomThreshold,
    );
    // The painted characters mask themselves out of the bloom (PR-0097, BloomMask.ts).
    maskBloomHighPass(this.bloomPass);
    this.composer.addPass(this.bloomPass);

    this.tiltH = new ShaderPass(TiltShiftShader);
    this.tiltV = new ShaderPass(TiltShiftShader);
    (this.tiltH.uniforms['direction']!.value as Vector2).set(1, 0);
    (this.tiltV.uniforms['direction']!.value as Vector2).set(0, 1);
    this.composer.addPass(this.tiltH);
    this.composer.addPass(this.tiltV);

    this.gradePass = new ShaderPass(GradeShader);
    this.gradePass.renderToScreen = true; // the composer re-decides it each frame: the last enabled pass draws to the screen
    this.composer.addPass(this.gradePass);
    applyFigureTrue(this, figureTrueFromAddress(window.location?.search ?? '')); // on (D-437) unless the address asks otherwise (`?figtrue=0`)
    const aaOverride = parseAaOverride(new URLSearchParams(window.location?.search ?? '').get('aa'));
    this.hasAaOverride = aaOverride !== null;
    this.setAa(aaOverride ?? artBudget().aa);
    this.crisp = new CrispRig(
      this.renderer,
      this.composer,
      { renderPass: this.renderPass, msaaPass: this.msaaPass, gradePass: this.gradePass, tiltH: this.tiltH, aaMode: () => this.aa, setAa: (m) => this.setAaFromCrisp(m), ownSmaa: () => this.smaaPass },
      this.camera,
      window.location?.search ?? '',
    );

    this.applyPost(DEFAULT_POST);
    this.resize();

    window.addEventListener('resize', this.onWindowResize, { passive: true });
  }

  /** Switch the anti-aliasing: `msaa` (a multisampled scene target), `smaa` (a pass after the grade, built the first time it is asked for) or `off`. Captures and the budget call it. */
  setAa(mode: AaMode): void {
    this.filmicAutoSmaa = false;
    this.applyAaMode(mode);
  }

  private setAaFromCrisp(mode: AaMode): void {
    if (this.filmicAutoSmaa && mode === 'off' && !this.hasAaOverride) return;
    this.applyAaMode(mode);
  }

  private applyAaMode(mode: AaMode): void {
    this.aa = mode;
    const ssaaOn = this.crisp?.ssaa.enabled ?? false;
    this.renderPass.enabled = !ssaaOn && mode !== 'msaa';
    this.msaaPass.enabled = !ssaaOn && mode === 'msaa';
    if (mode === 'smaa') {
      if (!this.smaaPass && typeof Image !== 'undefined') {
        try {
          this.smaaPass = new SMAAPass();
          this.composer.addPass(this.smaaPass); // sized by the composer; last in the chain, after the grade
        } catch {
          this.smaaPass = null;
        }
      }
      if (this.smaaPass) this.smaaPass.enabled = true;
    } else if (this.smaaPass) this.smaaPass.enabled = false;
  }

  get aaMode(): AaMode {
    return this.aa;
  }

  /** The canvas element, for pointer handling and screenshots. */
  get domElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  private pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.maxPixelRatio, this.fxPixelCap ?? Infinity);
  }

  // ------------------------------------------------ eye-candy options round (prototype)
  /** Option A's controller, built the first time `?fx=a` (or `__pyrefly.fx`) asks for it. */
  private fxA: GoldenHour | null = null;
  private look: LookRig | null = null;
  /** The directed camera's soft background this frame (`?camera=pro`; set by the MAX mix's depth-of-field part, read by the look's blur), or null. */
  proSoft: import('./procam/ProTypes.ts').ProBand | null = null;

  /** Release 60: build the look's passes (when one is wanted) ahead of the first frame, so the shader warm-up compiles them (`LookRig.prepare`). A no-op with no look wanted. */
  prepareLook(): void {
    if (this.disposed || !lookWanted()) return;
    (this.look ??= new LookRig(this)).prepare();
  }

  /** Demo looks: what the last frame did (`__pyrefly.look.stats`), or null when no look was ever asked for. */
  get lookStats(): LookRig['stats'] | null {
    return this.look?.stats ?? null;
  }
  /** A lower DPR ceiling for a named fx tier (option A's phone tier: 1.5); null = none. */
  private fxPixelCap: number | null = null;

  setFxPixelCap(cap: number | null): void {
    if (cap === this.fxPixelCap) return;
    this.fxPixelCap = cap;
    this.resize();
  }

  /** Debug and captures: option A's per-frame state, or null before it was ever switched on. */
  get fxAStats(): GoldenHour['stats'] | null {
    return this.fxA?.stats ?? null;
  }

  private measure(): { width: number; height: number } {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || window.innerWidth));
    const height = Math.max(1, Math.round(rect.height || window.innerHeight));
    return { width, height };
  }

  /** Patch any subset of the post settings. */
  applyPost(patch: Partial<PostSettings>): void {
    if (patch.bloomThreshold !== undefined) this.bloomPass.threshold = patch.bloomThreshold;
    if (patch.bloomStrength !== undefined) this.bloomPass.strength = patch.bloomStrength;
    if (patch.bloomRadius !== undefined) this.bloomPass.radius = patch.bloomRadius;
    for (const pass of [this.tiltH, this.tiltV]) {
      if (patch.tiltFocus !== undefined) pass.uniforms['focus']!.value = patch.tiltFocus;
      if (patch.tiltBandWidth !== undefined) pass.uniforms['bandWidth']!.value = patch.tiltBandWidth;
      if (patch.tiltMaxBlur !== undefined) pass.uniforms['maxBlur']!.value = patch.tiltMaxBlur;
    }
  }

  /** Patch the grade uniforms (lift / gamma / gain are THREE.Vector3). */
  gradeUniform(name: keyof typeof GradeShader.uniforms, value: number): void {
    const u = this.gradePass.uniforms[name as string];
    if (u) u.value = value;
  }

  /**
   * Apply a whole {@link ScenePalette}: grade, vignette, grain, exposure and
   * the post-chain settings, in one call. Every field is optional, so a scene
   * can patch a single value without restating the rest.
   */
  applyPalette(palette: ScenePalette): void {
    const vec = (name: string, v: [number, number, number] | undefined): void => {
      if (!v) return;
      const u = this.gradePass.uniforms[name];
      if (u) (u.value as Vector3).set(v[0], v[1], v[2]);
    };
    const isFilmic = palette.filmic === true;
    vec('lift', palette.lift ?? (isFilmic ? [0, 0, 0] : undefined));
    vec('gamma', palette.gamma);
    vec('gain', palette.gain ?? (isFilmic ? [1, 1, 1] : undefined));
    vec('shadowTint', palette.shadowTint);
    vec('hazeColor', palette.hazeColor ?? [0, 0, 0]); // unlike the fields above, the haze is reset by every palette: never a leftover of the last room
    vec('hazeAmount', palette.hazeAmount ?? [0, 0, 0]);
    const num = (name: string, v: number | undefined): void => {
      if (v === undefined) return;
      const u = this.gradePass.uniforms[name];
      if (u) u.value = v;
    };
    num('uFilmic', isFilmic ? 1.0 : 0.0);
    num('uFilmicExposure', palette.exposure ?? 1.0);
    num('uAnamorphic', isFilmic ? (palette.anamorphic ?? 0.22) : 0.0);
    vec('uAnamorphicTint', palette.anamorphicTint ?? [0.78, 0.91, 1.0]);
    num('uChroma', isFilmic ? (palette.chroma ?? 0.00055) : 0.0);
    vec('uSunGlow', isFilmic ? (palette.sunGlow ?? [0.5, 0.78, 0]) : [0.5, 0.78, 0]);
    vec('uSunColor', palette.sunColor ?? [1.0, 0.88, 0.68]);
    this.impactPulse = 0;
    this.bossCrisisOptical = 0;
    this.slowMoOptical = 0;
    this.cinemaDofOptical = 0;
    num('uImpactPulse', 0);
    num('uSunShafts', isFilmic ? 1.0 : 0.0);
    num('uBossCrisis', 0);
    num('uSlowMo', 0);
    num('uCinemaDof', 0);
    num('saturation', palette.saturation ?? (isFilmic ? 1.04 : undefined));
    num('vignette', palette.vignette);
    num('vignetteRadius', palette.vignetteRadius ?? (isFilmic ? 0.86 : undefined));
    num('shadowTintAmount', palette.shadowTintAmount ?? (isFilmic ? 0 : undefined));
    num('hazeSide', palette.hazeSide ?? 0);
    num('grain', palette.grain);
    if (palette.exposure !== undefined) this.renderer.toneMappingExposure = palette.exposure;

    this.applyPost({
      ...(palette.bloomThreshold !== undefined ? { bloomThreshold: palette.bloomThreshold } : {}),
      ...(palette.bloomStrength !== undefined ? { bloomStrength: palette.bloomStrength } : {}),
      ...(palette.bloomRadius !== undefined ? { bloomRadius: palette.bloomRadius } : {}),
      ...(palette.tiltFocus !== undefined ? { tiltFocus: palette.tiltFocus } : {}),
      ...(palette.tiltBandWidth !== undefined ? { tiltBandWidth: palette.tiltBandWidth } : {}),
      ...(palette.tiltMaxBlur !== undefined ? { tiltMaxBlur: palette.tiltMaxBlur } : {}),
    });
    setFigureBloomMask(this.bloomPass, bloomMaskFor(palette.figureBloomMask ?? 0, figureTrueOf(this)));
    if (this.depthFxPass) {
      this.depthFxPass.enabled = isFilmic && this.hasDepthHdrTarget;
    }
    if (!this.hasAaOverride && typeof this.applyAaMode === 'function') {
      if (isFilmic && this.aa === 'off') {
        this.filmicAutoSmaa = true;
        this.applyAaMode('smaa');
      } else if (!isFilmic && this.filmicAutoSmaa) {
        this.filmicAutoSmaa = false;
        this.applyAaMode('off');
      }
    }
    this.palette = palette;
  }

  /** The palette last applied, for the debug snapshot. */
  palette: ScenePalette | null = null;

  resize(): void {
    if (this.disposed) return;
    const { width, height } = this.measure();
    const dpr = this.pixelRatio();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    setBufferWidth(width * dpr);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);

    const invW = 1 / Math.max(1, width * dpr);
    const invH = 1 / Math.max(1, height * dpr);
    (this.tiltH.uniforms['resolution']!.value as Vector2).set(invW, invH);
    (this.tiltV.uniforms['resolution']!.value as Vector2).set(invW, invH);
    const gradeTexel = this.gradePass.uniforms['uTexel'];
    if (gradeTexel) (gradeTexel.value as Vector2).set(invW, invH);
    this.crisp.noteResize(); // the frame's cost changed with its size: the governor starts a fresh window
  }

  /** Draw one frame through the post chain. */
  render(scene: Scene, camera: Camera = this.camera): void {
    if (this.disposed) return;
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.msaaPass.scene = scene;
    this.msaaPass.camera = camera;
    this.crisp.beforeRender(scene, camera);
    const t = this.gradePass.uniforms['time'];
    const nowSec = frameSeconds();
    const dtFrame = this.lastRenderTime > 0 ? Math.min(0.1, Math.max(0.001, nowSec - this.lastRenderTime)) : 0.016;
    this.lastRenderTime = nowSec;
    if (t) t.value = nowSec; // MF-20: the frame's own timestamp, the same for every reader in the frame (`FrameClock.ts`)
    const queuedPulse = scene.userData['spiraImpactPulse'];
    if (typeof queuedPulse === 'number' && queuedPulse > 0) {
      this.impactPulse = Math.min(1.0, Math.max(this.impactPulse, queuedPulse));
      scene.userData['spiraImpactPulse'] = 0;
    }
    if (this.impactPulse > 0.002) {
      this.impactPulse *= Math.exp(-dtFrame * 7.5);
    } else {
      this.impactPulse = 0;
    }
    const impU = this.gradePass.uniforms['uImpactPulse'];
    if (impU) impU.value = this.impactPulse;

    const isFilmic = ((this.gradePass.uniforms['uFilmic']?.value as number | undefined) ?? 0) > 0.5;
    if (!this.hasAaOverride) {
      if (isFilmic && this.aa === 'off' && (this.filmicAutoSmaa || !this.lastFilmicState)) {
        this.filmicAutoSmaa = true;
        this.applyAaMode('smaa');
      } else if (!isFilmic && this.filmicAutoSmaa) {
        this.filmicAutoSmaa = false;
        this.applyAaMode('off');
      }
    }
    this.lastFilmicState = isFilmic;
    const casU = this.gradePass.uniforms['uCasStrength'];
    if (casU) casU.value = isFilmic ? (this.crisp.cas.enabled ? 0.14 : 0.26) : 0.0;
    if (isFilmic && this.hasDepthHdrTarget) {
      const usePrepass = !this.renderPass.enabled;
      this.depthFxPass.enabled = this.depthFxPass.syncFrame(scene, camera, usePrepass, this.palette?.sunColor);
    } else {
      this.depthFxPass.enabled = false;
    }
    const lowTier = eyeCandy.tier === 'low';
    const calmMotion = eyeCandy.reduceMotion || eyeCandy.reduceFlashes;
    const rawCrisis = scene.userData['spiraBossCrisis'];
    const targetCrisis =
      isFilmic && typeof rawCrisis === 'number' && Number.isFinite(rawCrisis)
        ? Math.max(0, Math.min(1, rawCrisis))
        : 0;
    this.bossCrisisOptical += (targetCrisis - this.bossCrisisOptical) * (1 - Math.exp(-dtFrame * 2.6));
    if (this.bossCrisisOptical < 0.002) this.bossCrisisOptical = 0;

    const rawSlowMo = scene.userData['spiraSlowMoMs'];
    const slowMs =
      isFilmic && typeof rawSlowMo === 'number' && Number.isFinite(rawSlowMo) && rawSlowMo > 0 ? rawSlowMo : 0;
    const targetSlowMo = slowMs > 0 ? Math.min(1, slowMs / 260) : 0;
    const slowRate = targetSlowMo > this.slowMoOptical ? 14.0 : 5.5;
    this.slowMoOptical += (targetSlowMo - this.slowMoOptical) * (1 - Math.exp(-dtFrame * slowRate));
    if (this.slowMoOptical < 0.002) this.slowMoOptical = 0;

    const shaftsU = this.gradePass.uniforms['uSunShafts'];
    if (shaftsU) shaftsU.value = isFilmic && !lowTier ? (calmMotion ? 0.45 : 1.0) : 0.0;
    const crisisU = this.gradePass.uniforms['uBossCrisis'];
    if (crisisU) crisisU.value = isFilmic ? this.bossCrisisOptical * (calmMotion ? 0.35 : 1.0) : 0.0;
    const slowU = this.gradePass.uniforms['uSlowMo'];
    if (slowU) slowU.value = isFilmic ? this.slowMoOptical * (calmMotion ? 0.4 : 1.0) : 0.0;

    // Release 90 Cinema Shallow Depth-of-Field Bokeh: 0 during normal tactical gameplay;
    // smoothly engages tasteful 0.38 optical bokeh on hero close-ups (campfire focus, bestiary, bullet-time slow-mo) or explicit `spiraDofAmount`.
    const rawDof = scene.userData['spiraDofAmount'];
    const explicitDof =
      typeof rawDof === 'number' && Number.isFinite(rawDof) ? Math.max(0, Math.min(1, rawDof)) : 0;
    let campfireFocusBlend = scene.userData['campfireFocus'] ? 1 : 0;
    if (campfireFocusBlend === 0 && isFilmic && !lowTier) {
      const cfFx = scene.children.find((c) => c.name === 'campfire-director:fx');
      const aura = cfFx?.visible ? cfFx.children[0] : undefined;
      if (aura?.visible) {
        const mat = (aura as { material?: { uniforms?: { uAlpha?: { value?: unknown } } } }).material;
        const a = mat?.uniforms?.uAlpha?.value;
        campfireFocusBlend = typeof a === 'number' && Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1;
      }
    }
    const isBestiaryScene =
      scene.name.includes('spira-bestiary') || (this.palette?.name?.includes('spira-bestiary') ?? false);
    const autoHeroDof =
      isFilmic && !lowTier
        ? Math.max(
            slowMs > 0 ? 0.38 : 0,
            isBestiaryScene ? 0.38 : 0,
            campfireFocusBlend > 0.02 ? 0.38 * campfireFocusBlend : 0,
          )
        : 0;
    const targetDof = isFilmic ? Math.max(explicitDof, autoHeroDof) : 0;
    const dofRate = targetDof > this.cinemaDofOptical ? 5.5 : 4.8;
    this.cinemaDofOptical += (targetDof - this.cinemaDofOptical) * (1 - Math.exp(-dtFrame * dofRate));
    if (this.cinemaDofOptical < 0.002) this.cinemaDofOptical = 0;
    const dofU = this.gradePass.uniforms['uCinemaDof'];
    if (dofU) dofU.value = isFilmic ? this.cinemaDofOptical : 0.0;
    if (this.fxA || eyeCandy.on.a) (this.fxA ??= new GoldenHour(this)).update(scene, camera);
    if (this.look || lookWanted()) (this.look ??= new LookRig(this)).update(scene, camera);
    this.composer.render();
    for (const draw of this.overlays) draw(this.renderer);
  }

  /**
   * Draw something over every frame after the post chain: no bloom, no
   * tilt-shift, no grade. Returns the function that removes it.
   */
  addOverlay(draw: (renderer: WebGLRenderer) => void): () => void {
    this.overlays.add(draw);
    return () => this.overlays.delete(draw);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.onWindowResize);
    this.fxA?.dispose();
    this.look?.dispose();
    this.crisp.dispose();
    this.depthFxPass.dispose();
    this.msaaPass.dispose();
    this.smaaPass?.dispose();
    this.composer.renderTarget1.depthTexture?.dispose();
    this.composer.renderTarget2.depthTexture?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
