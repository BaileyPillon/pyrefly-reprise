import {
  Color,
  DepthFormat,
  DepthTexture,
  DoubleSide,
  Fog,
  FogExp2,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  NoBlending,
  Object3D,
  PerspectiveCamera,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/**
 * Release 92 Pillar 1: Real-Time Screen-Space Ground-Truth Ambient Occlusion (GTAO-lite)
 * + Depth-Aware Atmospheric Perspective & Height Haze (`src/engine/spira3d/SpiraDepthFxPass.ts`).
 *
 * Runs strictly in 16-bit linear HDR space right AFTER the scene pass (`RenderPass`,
 * `MsaaRenderPass`, or `SsaaRenderPass`) and BEFORE `UnrealBloomPass`, enabled ONLY when
 * `filmic` is active (`uFilmic > 0.5`) with a valid hardware `DepthTexture` + `PerspectiveCamera`.
 *
 * - 8-direction horizon-based ambient occlusion with per-pixel Interleaved Gradient Noise (zero banding)
 * - 3-tap minimum-delta view-space normal reconstruction (zero dark halos on character silhouettes)
 * - Emissive & sky preservation (`depth >= 0.9995` skipped; bright linear HDR lights stay luminous)
 * - Depth-aware aerial perspective & low-lying height haze synced to `scene.fog`, keeping
 *   foreground heroes (< ~18.5 m) 100% crisp and contrasty while adding cinematic atmospheric depth
 *   and warm/moonlit ridge lift to far mountains and ruins.
 */

const DEPTH_FX_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DEPTH_FX_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform mat4 uInvProjection;
  uniform mat4 uCameraMatrixWorld;
  uniform float uAoStrength;
  uniform float uAoRadius;
  uniform float uDepthFogStrength;
  uniform vec3 uFogColor;
  uniform vec3 uFogRimColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uAoTint;
  uniform float uHasDepth;

  varying vec2 vUv;

  // Per-pixel Interleaved Gradient Noise (Jimenez) — zero banding across 8-direction spiral sampling
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  vec3 reconstructViewPos(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 viewH = uInvProjection * clip;
    return viewH.xyz / max(abs(viewH.w), 1e-6) * (viewH.w < 0.0 ? -1.0 : 1.0);
  }

  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec3 color = max(texel.rgb, 0.0);

    if (uHasDepth < 0.5) {
      gl_FragColor = vec4(color, texel.a);
      return;
    }

    float centerDepth = texture2D(tDepth, vUv).r;
    // Skip sky & far background pixels completely (keep painted skies & stars 100% untouched)
    if (centerDepth >= 0.9995 || centerDepth <= 0.00001) {
      gl_FragColor = vec4(color, texel.a);
      return;
    }

    vec2 texelSize = 1.0 / max(uResolution, vec2(1.0));
    vec3 viewPos = reconstructViewPos(vUv, centerDepth);
    float viewDepth = max(-viewPos.z, uCameraNear);

    // 1. Discontinuity-safe view-space normal reconstruction (3-tap minimum delta per axis)
    //    Prevents dark halos on foreground character silhouettes against far mountains/ruins.
    float dR = texture2D(tDepth, clamp(vUv + vec2(texelSize.x, 0.0), 0.001, 0.999)).r;
    float dL = texture2D(tDepth, clamp(vUv - vec2(texelSize.x, 0.0), 0.001, 0.999)).r;
    float dU = texture2D(tDepth, clamp(vUv + vec2(0.0, texelSize.y), 0.001, 0.999)).r;
    float dD = texture2D(tDepth, clamp(vUv - vec2(0.0, texelSize.y), 0.001, 0.999)).r;

    vec3 posR = reconstructViewPos(vUv + vec2(texelSize.x, 0.0), dR);
    vec3 posL = reconstructViewPos(vUv - vec2(texelSize.x, 0.0), dL);
    vec3 posU = reconstructViewPos(vUv + vec2(0.0, texelSize.y), dU);
    vec3 posD = reconstructViewPos(vUv - vec2(0.0, texelSize.y), dD);

    vec3 dxR = posR - viewPos;
    vec3 dxL = viewPos - posL;
    vec3 dyU = posU - viewPos;
    vec3 dyD = viewPos - posD;

    vec3 dx = abs(dxR.z) < abs(dxL.z) ? dxR : dxL;
    vec3 dy = abs(dyU.z) < abs(dyD.z) ? dyU : dyD;

    vec3 crossN = cross(dx, dy);
    float crossLen = length(crossN);
    vec3 N = crossLen > 1e-6 ? (crossN / crossLen) : vec3(0.0, 0.0, 1.0);
    vec3 V = normalize(-viewPos);
    if (dot(N, V) < 0.0) N = -N;

    // Fade AO smoothly on 1px-thin silhouette slivers where both neighbors jump across huge depth gaps
    float maxEdgeJump = max(abs(dx.z), abs(dy.z));
    float edgeReliability = 1.0 - smoothstep(viewDepth * 0.045, viewDepth * 0.14, maxEdgeJump);

    float hdrLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));

    // 2. 8-Direction Screen-Space Horizon-Based Ambient Occlusion (GTAO-lite)
    if (uAoStrength > 0.005 && edgeReliability > 0.01) {
      float aoDistFade = 1.0 - smoothstep(max(uFogNear * 0.75, 22.0), max(uFogFar * 0.82, 58.0), viewDepth);
      if (aoDistFade > 0.01) {
        // Project world-space AO radius onto screen UV using inverse projection diagonal
        float invProjX = max(abs(uInvProjection[0][0]), 0.1);
        float invProjY = max(abs(uInvProjection[1][1]), 0.1);
        vec2 uvRadius = vec2(
          uAoRadius / max(viewDepth * invProjX * 2.0, 1e-4),
          uAoRadius / max(viewDepth * invProjY * 2.0, 1e-4)
        );
        float maxUvRad = 0.062;
        float radLen = length(uvRadius);
        if (radLen > maxUvRad) uvRadius *= maxUvRad / radLen;
        uvRadius = max(uvRadius, texelSize * 2.5);

        float baseAngle = ign(gl_FragCoord.xy) * 6.2831853;
        float stepJitter = ign(gl_FragCoord.xy + vec2(17.0, 31.0));
        float falloffDist = max(uAoRadius * 1.45, 0.12);
        float occ = 0.0;

        for (int i = 0; i < 8; i++) {
          float angle = baseAngle + float(i) * 0.78539816; // 2*PI / 8
          vec2 dir = vec2(cos(angle), sin(angle)) * uvRadius;
          float maxHorizon = 0.0;

          // Inner micro-crevice sample + outer contact-horizon sample
          for (int s = 0; s < 2; s++) {
            float frac = s == 0 ? (0.24 + 0.18 * stepJitter) : (0.60 + 0.40 * stepJitter);
            vec2 sUv = vUv + dir * frac;
            if (sUv.x < 0.001 || sUv.x > 0.999 || sUv.y < 0.001 || sUv.y > 0.999) continue;

            float sd = texture2D(tDepth, sUv).r;
            if (sd >= 0.9995 || sd <= 0.00001) continue;

            vec3 sPos = reconstructViewPos(sUv, sd);
            vec3 diff = sPos - viewPos;
            float dist2 = dot(diff, diff);
            float dist = sqrt(max(dist2, 1e-8));

            // Quadratic 3D distance falloff cleanly rejects background/foreground mismatches
            float falloff = clamp(1.0 - dist / falloffDist, 0.0, 1.0);
            falloff *= falloff;
            if (falloff <= 0.001) continue;

            float nDotD = dot(N, diff / dist);
            // Bias prevents self-occlusion acne on curved low-poly surfaces
            float horizon = max(0.0, nDotD - 0.065) * falloff;
            maxHorizon = max(maxHorizon, horizon);
          }

          occ += maxHorizon;
        }

        occ *= 0.125; // / 8.0
        float ao = clamp(1.0 - occ * 1.45, 0.42, 1.0);

        // Preserve bright emissives, fire, pyreflies, spells & specular peaks
        float emissivePreserve = 1.0 - smoothstep(0.65, 1.95, hdrLuma);
        float aoAmt = clamp((1.0 - ao) * uAoStrength * emissivePreserve * aoDistFade * edgeReliability, 0.0, 0.62);
        color *= mix(vec3(1.0), uAoTint, aoAmt);
      }
    }

    // 3. Subtle Depth-Aware Atmospheric Perspective & Height Haze
    //    Foreground heroes (< ~18.5 m) remain 100% crisp and contrasty; far ruins/mountains
    //    receive layered depth haze + delicate warm/moonlit ridge rim lift.
    if (uDepthFogStrength > 0.005) {
      float fogStart = max(uFogNear * 0.62, 18.5);
      float fogEnd = max(uFogFar * 0.96, fogStart + 24.0);
      float distT = smoothstep(fogStart, fogEnd, viewDepth);
      if (distT > 0.001) {
        vec4 worldPos = uCameraMatrixWorld * vec4(viewPos, 1.0);
        float lowMist = exp(-max(worldPos.y + 1.5, 0.0) * 0.11);
        float ridgeLift = smoothstep(2.5, 18.0, worldPos.y);
        float fogAmt = clamp(distT * (0.68 + 0.42 * lowMist) * uDepthFogStrength, 0.0, 0.46);
        vec3 aerialColor = mix(uFogColor, uFogRimColor, ridgeLift * 0.34 * distT);
        // Keep distant glowing beacons, fire, and magic bright through the haze
        float fogEmissiveGuard = 1.0 - smoothstep(1.1, 3.2, hdrLuma) * 0.65;
        color = mix(color, aerialColor, fogAmt * fogEmissiveGuard);
      }
    }

    gl_FragColor = vec4(max(color, vec3(0.0)), texel.a);
  }
`;

export interface SpiraDepthFxUniforms {
  tDiffuse: { value: Texture | null };
  tDepth: { value: DepthTexture | null };
  uResolution: { value: Vector2 };
  uCameraNear: { value: number };
  uCameraFar: { value: number };
  uInvProjection: { value: Matrix4 };
  uCameraMatrixWorld: { value: Matrix4 };
  uAoStrength: { value: number };
  uAoRadius: { value: number };
  uDepthFogStrength: { value: number };
  uFogColor: { value: Color };
  uFogRimColor: { value: Color };
  uFogNear: { value: number };
  uFogFar: { value: number };
  uAoTint: { value: Color };
  uHasDepth: { value: number };
}

const DEFAULT_FOG_COLOR = new Color(0x1c2a44);
const DEFAULT_RIM_COLOR = new Color(0xffdfa8);
const BASE_AO_TINT = new Color(0x121726);
const TEMP_COLOR = new Color();
const NOOP_BEFORE_RENDER: Object3D['onBeforeRender'] = () => undefined;

function materialSkipsDepth(mat: Material | Material[]): boolean {
  if (Array.isArray(mat)) {
    return mat.length > 0 && mat.every((m) => materialSkipsDepth(m));
  }
  if (mat.depthWrite === false) return true;
  if (mat.transparent && (mat.alphaTest ?? 0) <= 0) return true;
  return false;
}

export class SpiraDepthFxPass extends Pass {
  readonly uniforms: SpiraDepthFxUniforms;
  readonly material: ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly depthMaterial: MeshDepthMaterial;
  private depthPrepassTarget: WebGLRenderTarget | null = null;
  private width = 1280;
  private height = 720;

  private activeScene: Scene | null = null;
  private activeCamera: PerspectiveCamera | null = null;
  private needsDepthPrepass = false;

  constructor() {
    super();
    this.needsSwap = true;
    this.enabled = false;

    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uResolution: { value: new Vector2(this.width, this.height) },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 400.0 },
      uInvProjection: { value: new Matrix4() },
      uCameraMatrixWorld: { value: new Matrix4() },
      uAoStrength: { value: 0.85 },
      uAoRadius: { value: 0.62 },
      uDepthFogStrength: { value: 0.34 },
      uFogColor: { value: DEFAULT_FOG_COLOR.clone() },
      uFogRimColor: { value: DEFAULT_RIM_COLOR.clone() },
      uFogNear: { value: 28.0 },
      uFogFar: { value: 120.0 },
      uAoTint: { value: BASE_AO_TINT.clone() },
      uHasDepth: { value: 0.0 },
    };

    this.material = new ShaderMaterial({
      name: 'SpiraDepthFxPass',
      uniforms: this.uniforms as unknown as Record<string, { value: unknown }>,
      vertexShader: DEPTH_FX_VERT,
      fragmentShader: DEPTH_FX_FRAG,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new FullScreenQuad(this.material);
    this.depthMaterial = new MeshDepthMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      side: DoubleSide,
    });
  }

  /**
   * Synchronize camera matrices, scene fog, and depth acquisition mode for the current frame.
   * When `usePrepass` is false, the pass reads `readBuffer.depthTexture` directly (zero extra draw calls).
   * When `usePrepass` is true (e.g. `SsaaRenderPass` / `MsaaRenderPass` resolved color only),
   * the pass performs a lightweight Z-only depth prepass with shadows/reflectors/particles suppressed.
   */
  syncFrame(
    scene: Scene,
    camera: Camera,
    usePrepass: boolean,
    sunColor?: readonly [number, number, number],
  ): boolean {
    const isPerspective =
      camera instanceof PerspectiveCamera ||
      Boolean((camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera);

    if (!isPerspective) {
      this.activeScene = null;
      this.activeCamera = null;
      this.needsDepthPrepass = false;
      this.uniforms.uHasDepth.value = 0.0;
      return false;
    }

    const persp = camera as PerspectiveCamera;
    this.activeScene = scene;
    this.activeCamera = persp;
    this.needsDepthPrepass = usePrepass;

    this.uniforms.uCameraNear.value = persp.near;
    this.uniforms.uCameraFar.value = persp.far;
    this.uniforms.uInvProjection.value.copy(persp.projectionMatrixInverse);
    this.uniforms.uCameraMatrixWorld.value.copy(persp.matrixWorld);

    // Sync atmospheric perspective colors & range from scene.fog
    const fog = scene.fog;
    if (fog instanceof Fog) {
      this.uniforms.uFogColor.value.copy(fog.color);
      this.uniforms.uFogNear.value = fog.near;
      this.uniforms.uFogFar.value = fog.far;
      this.uniforms.uDepthFogStrength.value = 0.34;
    } else if (fog instanceof FogExp2) {
      this.uniforms.uFogColor.value.copy(fog.color);
      const dens = Math.max(fog.density, 1e-4);
      this.uniforms.uFogNear.value = Math.max(20.0, 0.55 / dens);
      this.uniforms.uFogFar.value = Math.max(68.0, 2.2 / dens);
      this.uniforms.uDepthFogStrength.value = 0.30;
    } else {
      this.uniforms.uFogColor.value.copy(DEFAULT_FOG_COLOR);
      this.uniforms.uFogNear.value = 30.0;
      this.uniforms.uFogFar.value = 125.0;
      this.uniforms.uDepthFogStrength.value = 0.16;
    }

    // Harmonize ambient crevice tint subtly with the scene's fog/ambient hue
    this.uniforms.uAoTint.value.copy(BASE_AO_TINT).lerp(this.uniforms.uFogColor.value, 0.24);

    // Subtle golden/moonlit ridge atmospheric lift derived from palette sunColor + scene fog
    if (sunColor) {
      TEMP_COLOR.setRGB(sunColor[0], sunColor[1], sunColor[2]);
    } else {
      TEMP_COLOR.copy(DEFAULT_RIM_COLOR);
    }
    this.uniforms.uFogRimColor.value.copy(this.uniforms.uFogColor.value).lerp(TEMP_COLOR, 0.55);

    return true;
  }

  private ensureDepthPrepassTarget(w: number, h: number): WebGLRenderTarget {
    const rw = Math.max(1, Math.round(w));
    const rh = Math.max(1, Math.round(h));
    if (!this.depthPrepassTarget) {
      const depthTex = new DepthTexture(rw, rh, UnsignedIntType);
      depthTex.format = DepthFormat;
      this.depthPrepassTarget = new WebGLRenderTarget(rw, rh, {
        type: UnsignedByteType,
        format: RGBAFormat,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: true,
        depthTexture: depthTex,
      });
      this.depthPrepassTarget.texture.name = 'SpiraDepthFxPass.depthPrepass';
    } else if (this.depthPrepassTarget.width !== rw || this.depthPrepassTarget.height !== rh) {
      this.depthPrepassTarget.setSize(rw, rh);
    }
    return this.depthPrepassTarget;
  }

  private renderDepthPrepass(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: PerspectiveCamera,
    w: number,
    h: number,
  ): DepthTexture | null {
    const target = this.ensureDepthPrepassTarget(w, h);
    const hidden: Object3D[] = [];
    const mutedHooks: Array<{ obj: Object3D; fn: Object3D['onBeforeRender'] }> = [];
    const defaultHook = Object3D.prototype.onBeforeRender;

    scene.traverse((obj) => {
      if (!obj.visible) return;
      const typed = obj as Object3D & { isPoints?: boolean; isSprite?: boolean; isLine?: boolean; isMesh?: boolean };
      if (typed.isPoints || typed.isSprite || typed.isLine) {
        obj.visible = false;
        hidden.push(obj);
        return;
      }
      if (typed.isMesh) {
        const mesh = obj as Mesh;
        if (mesh.material && materialSkipsDepth(mesh.material)) {
          obj.visible = false;
          hidden.push(obj);
          return;
        }
      }
      if (obj.onBeforeRender !== defaultHook) {
        mutedHooks.push({ obj, fn: obj.onBeforeRender });
        obj.onBeforeRender = NOOP_BEFORE_RENDER;
      }
    });

    const prevOverride = scene.overrideMaterial;
    const prevBackground = scene.background;
    const prevShadowAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : false;
    const prevAutoClear = renderer.autoClear;
    const prevTarget = renderer.getRenderTarget();

    try {
      scene.overrideMaterial = this.depthMaterial;
      scene.background = null;
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.clear(false, true, false);
      renderer.render(scene, camera);
    } finally {
      scene.overrideMaterial = prevOverride;
      scene.background = prevBackground;
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTarget);
      for (let i = 0; i < mutedHooks.length; i++) {
        const entry = mutedHooks[i]!;
        entry.obj.onBeforeRender = entry.fn;
      }
      for (let i = 0; i < hidden.length; i++) {
        hidden[i]!.visible = true;
      }
    }

    return target.depthTexture;
  }

  override setSize(width: number, height: number): void {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.uniforms.uResolution.value.set(this.width, this.height);
    if (this.depthPrepassTarget) {
      this.depthPrepassTarget.setSize(this.width, this.height);
    }
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
  ): void {
    const rw = Math.max(1, readBuffer.width || this.width);
    const rh = Math.max(1, readBuffer.height || this.height);
    this.uniforms.uResolution.value.set(rw, rh);
    this.uniforms.tDiffuse.value = readBuffer.texture;

    let depthTex: DepthTexture | null = null;
    if (this.activeCamera && this.activeScene) {
      if (!this.needsDepthPrepass && readBuffer.depthTexture) {
        depthTex = readBuffer.depthTexture;
      } else if (renderer.capabilities?.isWebGL2) {
        depthTex = this.renderDepthPrepass(renderer, this.activeScene, this.activeCamera, rw, rh);
      }
    }

    this.uniforms.tDepth.value = depthTex;
    this.uniforms.uHasDepth.value = depthTex ? 1.0 : 0.0;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) {
        renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
      }
    }
    this.quad.render(renderer);
  }

  override dispose(): void {
    if (this.depthPrepassTarget) {
      this.depthPrepassTarget.depthTexture?.dispose();
      this.depthPrepassTarget.dispose();
      this.depthPrepassTarget = null;
    }
    this.depthMaterial.dispose();
    this.material.dispose();
    this.quad.dispose();
    super.dispose();
  }
}
