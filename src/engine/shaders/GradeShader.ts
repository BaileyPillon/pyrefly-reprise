import { Data3DTexture, LinearFilter, Vector2, Vector3, Vector4 } from 'three';

/**
 * A 2-cube identity LUT: the `uLook` default, so the sampler is always bound. With
 * `lookAmount` 0 (every build without the eye-candy option A switch) the look is never mixed
 * in and the grade is exactly what it was.
 */
function identityLook(): Data3DTexture {
  const d = new Uint8Array(2 * 2 * 2 * 4);
  for (let i = 0; i < 8; i++) d.set([(i & 1) * 255, ((i >> 1) & 1) * 255, ((i >> 2) & 1) * 255, 255], i * 4);
  const t = new Data3DTexture(d, 2, 2, 2);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Final composite pass: vignette + lift / gamma / gain colour grade,
 * plus saturation control and ordered dither to kill banding in the big dark
 * gradients this game lives in.
 */
export const GradeShader = {
  name: 'GradeShader',

  uniforms: {
    tDiffuse: { value: null as unknown },
    /** Shadow tint / offset. Neutral = (0,0,0). */
    lift: { value: new Vector3(0.004, 0.008, 0.02) },
    /** Midtone curve, per channel. Neutral = (1,1,1). */
    gamma: { value: new Vector3(1.0, 1.0, 1.02) },
    /** Highlight multiplier. Neutral = (1,1,1). */
    gain: { value: new Vector3(1.04, 1.01, 0.99) },
    /** 1 = untouched, >1 richer. */
    saturation: { value: 1.08 },
    /** 0 = no vignette, 1 = heavy. */
    vignette: { value: 0.46 },
    /** Larger = the clear centre reaches further out. */
    vignetteRadius: { value: 0.78 },
    /** Ordered-dither amount in 0..1 units (1/255 ~ 0.0039). */
    dither: { value: 0.0035 },
    /** Animated film grain opacity. 0 = off, ~0.03 is a gentle painted grain. */
    grain: { value: 0.03 },
    /** Seconds; drives the grain's animation. Written by `Renderer.render`. */
    time: { value: 0 },
    /** Colour pushed into the shadows (split-toning). */
    shadowTint: { value: new Vector3(0.4, 0.5, 0.85) },
    /** How much of `shadowTint` reaches the shadows, 0..1. */
    shadowTintAmount: { value: 0.12 },
    // --- eye-candy option A (`src/engine/fx/a/`); every default leaves the grade as it was.
    /** The per-chapter look LUT (`fx/a/LookLut.ts`), input encoded `sqrt(c / 2)`. */
    uLook: { value: identityLook() as unknown },
    /** 0 = no look (the default), 1 = all of it. */
    lookAmount: { value: 0 },
    /** The vignette darkens toward `c * vignetteTint`; black (the default) is the old vignette. */
    vignetteTint: { value: new Vector3(0, 0, 0) },
    /** Grain steps per second (24 = film); 0 = the old continuous grain. */
    grainFps: { value: 0 },
    /** Grain cell size in pixels; 1 = the old per-pixel grain. */
    grainSize: { value: 1 },
    /** How much of the grain the highlights keep; 1 = the old weighting. */
    grainHighlights: { value: 1 },
    /**
     * Release 39 colour fidelity (`engine/figureTrue.ts`): 0 = off (the pass's own neutral value; the renderer applies FIGURE_TRUE_DEFAULT, on since 39.1), the grade exactly as it was; 1 = a painted figure
     * (where the frame's alpha, the bloom mask, is 0) skips the scene grade, the shadow tint, the saturation and the look and takes the sRGB
     * encode this pass never applied to anything. Between the two it is a mix.
     */
    figureTrue: { value: 0 },
    /** The bloom pass's own light (its last composite target) and whether a figure that shows its own colour gives it back (`figureTrue.ts`). */
    tBloom: { value: null as unknown },
    bloomRemove: { value: 0 },
    // --- the room's haze (the experimental Leblanc room's grade, `ScenePalette.hazeColor` / `hazeAmount`); every default leaves the grade exactly as it was.
    /** The colour of the milk the haze veils the frame with (linear, 0..1 per channel). */
    hazeColor: { value: new Vector3(0, 0, 0) },
    /** How much of it veils the frame at the bottom edge, at the middle and at the top edge (each 0..1, linear between them). (0, 0, 0) is no haze: the block is skipped. */
    hazeAmount: { value: new Vector3(0, 0, 0) },
    /** How far the haze thins toward the left and right edges of the frame, 0..1 (0 = the same all the way across, the default; 1 = none at the edge itself). */
    hazeSide: { value: 0 },
    // --- the pro arena's cone of light (lane pro-look, `look/pro/ProGrade.ts`): one soft cone from the room's one light, added after the look LUT. Strength 0 (the default): the block is skipped.
    /** xy the light (frame uv, 0 bottom-left), z the cone's half width, w its reach (frame heights). */
    uCone: { value: new Vector4(0.5, 0.98, 0.26, 1.9) },
    /** rgb the light's colour, w its strength (0 = no cone). */
    uConeCol: { value: new Vector4(0.7, 0.88, 1.0, 0) },
    /** x how beam-like (0 smooth .. 1 beams), y the beams' drift clock, z the frame's aspect. */
    uConeP: { value: new Vector3(0.45, 0, 1.78) },
    // --- Release 82 Real Spira 3D Filmic Pipeline: opt-in ACES Filmic Tone Mapping + exact sRGB encode (0 = legacy untouched).
    uFilmic: { value: 0 },
    uFilmicExposure: { value: 1.0 },
    // --- Release 84 Living Spira 2026 Cinema Optics (active strictly inside `uFilmic > 0.5`; zero effect on legacy 2D chapters).
    uAnamorphic: { value: 0 },
    uAnamorphicTint: { value: new Vector3(0.78, 0.91, 1.0) },
    uChroma: { value: 0 },
    uImpactPulse: { value: 0 },
    uSunGlow: { value: new Vector3(0.5, 0.78, 0) },
    uSunColor: { value: new Vector3(1.0, 0.88, 0.68) },
    // --- Release 88 2026 AAA Cinema Optics: Screen-Space Crepuscular Shafts & Dynamic Boss Crisis / Slow-Mo Focus (strictly inside `uFilmic > 0.5`).
    uSunShafts: { value: 0 },
    uBossCrisis: { value: 0 },
    uSlowMo: { value: 0 },
    // --- Release 90 Cinema Shallow Depth-of-Field Bokeh (strictly inside `uFilmic > 0.5`; 0 = razor-sharp tactical default).
    uCinemaDof: { value: 0 },
    // --- Release 92 16-bit Linear HDR + FidelityFX CAS Micro-Sharpening (strictly inside `uFilmic > 0.5`).
    uTexel: { value: new Vector2(1 / 1280, 1 / 720) },
    uCasStrength: { value: 0.26 },
  },

  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 lift;
    uniform vec3 gamma;
    uniform vec3 gain;
    uniform float saturation;
    uniform float vignette;
    uniform float vignetteRadius;
    uniform float dither;
    uniform float grain;
    uniform float time;
    uniform vec3 shadowTint;
    uniform float shadowTintAmount;
    uniform highp sampler3D uLook;
    uniform float lookAmount;
    uniform vec3 vignetteTint;
    uniform float grainFps;
    uniform float grainSize;
    uniform float grainHighlights;
    uniform float figureTrue;
    uniform sampler2D tBloom;
    uniform float bloomRemove;
    uniform vec3 hazeColor;
    uniform vec3 hazeAmount;
    uniform float hazeSide;
    uniform vec4 uCone;
    uniform vec4 uConeCol;
    uniform vec3 uConeP;
    uniform float uFilmic;
    uniform float uFilmicExposure;
    uniform float uAnamorphic;
    uniform vec3 uAnamorphicTint;
    uniform float uChroma;
    uniform float uImpactPulse;
    uniform vec3 uSunGlow;
    uniform vec3 uSunColor;
    uniform float uSunShafts;
    uniform float uBossCrisis;
    uniform float uSlowMo;
    uniform float uCinemaDof;
    uniform vec2 uTexel;
    uniform float uCasStrength;

    varying vec2 vUv;

    // Stephen Hill RRT+ODT Filmic Sigmoid Fit
    vec3 acesRrtAndOdtFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }

    // Release 92: 2026 AgX-Inspired Filmic Tone Mapping (working-space highlight inset/outset
    // matrices around the filmic sigmoid). Neutral grays remain exposure-invariant while intense
    // fire, cyan Sending light, Bahamut beams & moonlight roll off smoothly like 35mm cinema stock
    // instead of clipping to harsh chalky white, neon yellow, or magenta.
    vec3 agxFilmicToneMap(vec3 color) {
      const mat3 AgxInsetMat = mat3(
        vec3(0.85600, 0.11800, 0.07600),
        vec3(0.09600, 0.79200, 0.08800),
        vec3(0.04800, 0.09000, 0.83600)
      );
      const mat3 AgxOutsetMat = mat3(
        vec3( 1.16134, -0.14053, -0.07624),
        vec3(-0.11638,  1.24978, -0.10413),
        vec3(-0.04496, -0.10925,  1.18037)
      );
      color = max(color, 0.0) * (1.0 / 0.6);
      color = AgxInsetMat * color;
      color = acesRrtAndOdtFit(max(color, 0.0));
      color = AgxOutsetMat * color;
      return clamp(color, 0.0, 1.0);
    }

    vec3 linearToSrgbExact(vec3 lin) {
      vec3 s = clamp(lin, 0.0, 1.0);
      return mix(s * 12.92, 1.055 * pow(s, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), s));
    }

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    // 4x4 ordered dither with no dynamic array indexing (GLSL ES 1.00 safe).
    float bayer2(vec2 a) {
      a = floor(a);
      return fract(a.x * 0.5 + a.y * a.y * 0.75);
    }
    // Returns -0.5 .. 0.5
    float bayer(vec2 p) {
      return (bayer2(0.5 * p) * 0.25 + bayer2(p)) - 0.5;
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = max(texel.rgb, 0.0);
      // A painted figure writes 0 into the frame's alpha (BloomMask.ts), everything else 1: figm is how far this pixel is a figure that shows its own colour.
      float figm = figureTrue > 0.0 ? (1.0 - clamp(texel.a, 0.0, 1.0)) * figureTrue : 0.0;
      vec3 rawc = c;
      float luma = 0.0;

      if (uFilmic > 0.5) {
        // Release 84 + 88 Living Spira 2026 Cinema Optics (linear HDR space, strictly opt-in under uFilmic)
        float crisisPulse = uBossCrisis > 0.004 ? (0.72 + 0.28 * sin(time * 3.1)) : 0.0;

        // 1. Delicate radial optical lens dispersion near corners + synchronized combat impact & boss crisis edge tension
        float caStrength = uChroma + uImpactPulse * 0.0042 + uBossCrisis * crisisPulse * 0.00185 + uSlowMo * 0.0012;
        if (caStrength > 0.00005) {
          vec2 fromC = vUv - 0.5;
          float r2 = dot(fromC, fromC) * 4.0;
          vec2 caOff = fromC * caStrength * (0.25 + r2 * 1.45);
          float rCh = max(texture2D(tDiffuse, clamp(vUv + caOff, 0.001, 0.999)).r, 0.0);
          float bCh = max(texture2D(tDiffuse, clamp(vUv - caOff, 0.001, 0.999)).b, 0.0);
          c = vec3(rCh, c.g, bCh);
        }

        // 1b. Release 90 Subtle Cinema Shallow Depth-of-Field Bokeh (50mm f/1.8 prime: razor-sharp hero center, soft optical bokeh periphery)
        if (uCinemaDof > 0.002) {
          vec2 dofOff = (vUv - 0.5) * vec2(1.06, 1.0);
          float dofDist = length(dofOff);
          float coc = smoothstep(0.24, 0.68, dofDist) * clamp(uCinemaDof, 0.0, 1.0);
          if (coc > 0.004) {
            vec2 rad = vec2(0.0068, 0.0120) * min(coc, 0.65);
            vec3 bAccum = c * 1.15;
            float wAccum = 1.15;

            vec3 s0 = max(texture2D(tDiffuse, clamp(vUv + vec2( 1.0000,  0.0000) * rad, 0.001, 0.999)).rgb, 0.0);
            vec3 s1 = max(texture2D(tDiffuse, clamp(vUv + vec2( 0.5000,  0.8660) * rad, 0.001, 0.999)).rgb, 0.0);
            vec3 s2 = max(texture2D(tDiffuse, clamp(vUv + vec2(-0.5000,  0.8660) * rad, 0.001, 0.999)).rgb, 0.0);
            vec3 s3 = max(texture2D(tDiffuse, clamp(vUv + vec2(-1.0000,  0.0000) * rad, 0.001, 0.999)).rgb, 0.0);
            vec3 s4 = max(texture2D(tDiffuse, clamp(vUv + vec2(-0.5000, -0.8660) * rad, 0.001, 0.999)).rgb, 0.0);
            vec3 s5 = max(texture2D(tDiffuse, clamp(vUv + vec2( 0.5000, -0.8660) * rad, 0.001, 0.999)).rgb, 0.0);

            float w0 = 1.0 + 0.45 * smoothstep(0.65, 2.2, dot(s0, vec3(0.2126, 0.7152, 0.0722)));
            float w1 = 1.0 + 0.45 * smoothstep(0.65, 2.2, dot(s1, vec3(0.2126, 0.7152, 0.0722)));
            float w2 = 1.0 + 0.45 * smoothstep(0.65, 2.2, dot(s2, vec3(0.2126, 0.7152, 0.0722)));
            float w3 = 1.0 + 0.45 * smoothstep(0.65, 2.2, dot(s3, vec3(0.2126, 0.7152, 0.0722)));
            float w4 = 1.0 + 0.45 * smoothstep(0.65, 2.2, dot(s4, vec3(0.2126, 0.7152, 0.0722)));
            float w5 = 1.0 + 0.45 * smoothstep(0.65, 2.2, dot(s5, vec3(0.2126, 0.7152, 0.0722)));

            bAccum += s0 * w0 + s1 * w1 + s2 * w2 + s3 * w3 + s4 * w4 + s5 * w5;
            wAccum += w0 + w1 + w2 + w3 + w4 + w5;
            c = mix(c, bAccum / wAccum, clamp(coc * 0.92, 0.0, 0.88));
          }
        }

        // 1c. Release 92 FidelityFX HDR Contrast-Adaptive Sharpening (CAS) before tone mapping:
        //     sharpens mid-contrast character/armor/stone/weapon detail while clamping against ringing on HDR peaks.
        if (uCasStrength > 0.005) {
          vec3 cN = max(texture2D(tDiffuse, clamp(vUv + vec2(0.0, uTexel.y), 0.001, 0.999)).rgb, 0.0);
          vec3 cS = max(texture2D(tDiffuse, clamp(vUv - vec2(0.0, uTexel.y), 0.001, 0.999)).rgb, 0.0);
          vec3 cE = max(texture2D(tDiffuse, clamp(vUv + vec2(uTexel.x, 0.0), 0.001, 0.999)).rgb, 0.0);
          vec3 cW = max(texture2D(tDiffuse, clamp(vUv - vec2(uTexel.x, 0.0), 0.001, 0.999)).rgb, 0.0);

          // Reinhard-compressed neighborhood for HDR-safe adaptive contrast headroom
          vec3 pC = rawc / (1.0 + rawc);
          vec3 pN = cN / (1.0 + cN);
          vec3 pS = cS / (1.0 + cS);
          vec3 pE = cE / (1.0 + cE);
          vec3 pW = cW / (1.0 + cW);

          vec3 mnP = min(min(min(pN, pS), min(pE, pW)), pC);
          vec3 mxP = max(max(max(pN, pS), max(pE, pW)), pC);

          vec3 amp = clamp(min(mnP, 1.0 - mxP) / max(mxP, vec3(1e-4)), 0.0, 1.0);
          amp = sqrt(amp);

          vec3 rngV = mxP - mnP;
          float localContrast = max(max(rngV.r, rngV.g), rngV.b);
          float detailGate = smoothstep(0.015, 0.085, localContrast);

          float peakLuma = dot(max(max(cN, cS), max(max(cE, cW), rawc)), vec3(0.2126, 0.7152, 0.0722));
          float hdrGuard = 1.0 - smoothstep(1.15, 2.40, peakLuma);
          float dofGuard = 1.0 - clamp(uCinemaDof * smoothstep(0.24, 0.62, length(vUv - 0.5)), 0.0, 0.90);

          vec3 w = amp * (-0.175 * clamp(uCasStrength, 0.0, 1.0) * detailGate * hdrGuard * dofGuard);
          vec3 rcp = 1.0 / max(vec3(1.0) + 4.0 * w, vec3(0.25));
          vec3 sharpened = ((cN + cS + cE + cW) * w + rawc) * rcp;

          vec3 mnH = min(min(min(cN, cS), min(cE, cW)), rawc);
          vec3 mxH = max(max(max(cN, cS), max(cE, cW)), rawc);
          vec3 pad = (mxH - mnH) * 0.08;
          vec3 casDelta = clamp(sharpened, max(mnH - pad, vec3(0.0)), mxH + pad) - rawc;
          c = max(c + casDelta, vec3(0.0));
        }

        // 2. Silky continuous horizontal anamorphic cinema lens sheen strictly on HDR specular / pyrefly / spell peaks
        float ana = uAnamorphic + uImpactPulse * 0.20 + uBossCrisis * 0.08 + uSlowMo * 0.16;
        if (ana > 0.005) {
          vec3 streak = vec3(0.0);
          float th = 1.22;
          streak += (max(texture2D(tDiffuse, clamp(vUv + vec2(0.0022, 0.0), 0.001, 0.999)).rgb - th, 0.0)
                   + max(texture2D(tDiffuse, clamp(vUv - vec2(0.0022, 0.0), 0.001, 0.999)).rgb - th, 0.0)) * 0.28;
          streak += (max(texture2D(tDiffuse, clamp(vUv + vec2(0.0050, 0.0), 0.001, 0.999)).rgb - th, 0.0)
                   + max(texture2D(tDiffuse, clamp(vUv - vec2(0.0050, 0.0), 0.001, 0.999)).rgb - th, 0.0)) * 0.24;
          streak += (max(texture2D(tDiffuse, clamp(vUv + vec2(0.0084, 0.0), 0.001, 0.999)).rgb - th, 0.0)
                   + max(texture2D(tDiffuse, clamp(vUv - vec2(0.0084, 0.0), 0.001, 0.999)).rgb - th, 0.0)) * 0.18;
          streak += (max(texture2D(tDiffuse, clamp(vUv + vec2(0.0124, 0.0), 0.001, 0.999)).rgb - th, 0.0)
                   + max(texture2D(tDiffuse, clamp(vUv - vec2(0.0124, 0.0), 0.001, 0.999)).rgb - th, 0.0)) * 0.12;
          streak += (max(texture2D(tDiffuse, clamp(vUv + vec2(0.0170, 0.0), 0.001, 0.999)).rgb - th, 0.0)
                   + max(texture2D(tDiffuse, clamp(vUv - vec2(0.0170, 0.0), 0.001, 0.999)).rgb - th, 0.0)) * 0.07;
          // Soft HDR knee keeps streaks silky under 16-bit >4.0 radiance peaks
          streak = streak / (1.0 + streak * 0.35);
          c += streak * uAnamorphicTint * (ana * 0.65);
        }

        // 2b. Release 92 16-bit HDR Optical Bloom Halation: delicate 35mm emulsion + spectral scatter around >1.18 HDR peaks
        {
          vec3 hal = vec3(0.0);
          float hTh = 1.18;
          vec2 h1 = vec2(0.0040, 0.0028);
          vec2 h2 = vec2(0.0090, 0.0064);
          hal += max(texture2D(tDiffuse, clamp(vUv + h1, 0.001, 0.999)).rgb - hTh, 0.0);
          hal += max(texture2D(tDiffuse, clamp(vUv - h1, 0.001, 0.999)).rgb - hTh, 0.0);
          hal += max(texture2D(tDiffuse, clamp(vUv + vec2(h1.x, -h1.y), 0.001, 0.999)).rgb - hTh, 0.0);
          hal += max(texture2D(tDiffuse, clamp(vUv + vec2(-h1.x, h1.y), 0.001, 0.999)).rgb - hTh, 0.0);
          hal += max(texture2D(tDiffuse, clamp(vUv + h2, 0.001, 0.999)).rgb - hTh, 0.0) * 0.55;
          hal += max(texture2D(tDiffuse, clamp(vUv - h2, 0.001, 0.999)).rgb - hTh, 0.0) * 0.55;
          hal = hal / (1.0 + hal * 0.45);
          float halLuma = dot(hal, vec3(0.2126, 0.7152, 0.0722));
          vec3 halHue = hal / max(halLuma, 0.001);
          vec3 halTint = mix(vec3(1.0, 0.46, 0.24), clamp(halHue, 0.2, 1.3), 0.30);
          c += halTint * halLuma * 0.026;
        }

        // 3. Silky atmospheric radial sun/aurora/sin-core optical scatter + Screen-Space Crepuscular Volumetric Shafts
        if (uSunGlow.z > 0.002) {
          vec2 sd = (vUv - uSunGlow.xy) * vec2(1.42, 1.0);
          float sunDist = length(sd);
          float sunHalo = pow(clamp(1.0 - sunDist * 0.88, 0.0, 1.0), 3.1);
          c += uSunColor * sunHalo * (uSunGlow.z * 0.90);

          if (uSunShafts > 0.01) {
            vec2 toSun = uSunGlow.xy - vUv;
            vec2 rayStep = toSun * (0.46 / 6.0);
            float jitter = bayer(gl_FragCoord.xy) + 0.5;
            vec3 shaftAccum = vec3(0.0);
            float weight = 0.27;
            for (int i = 0; i < 6; i++) {
              vec2 sUv = clamp(vUv + rayStep * (float(i) + jitter), 0.002, 0.998);
              vec3 tap = max(texture2D(tDiffuse, sUv).rgb, 0.0);
              float tapLuma = dot(tap, vec3(0.2126, 0.7152, 0.0722));
              float brightMask = smoothstep(0.46, 1.55, tapLuma);
              vec3 rayTint = mix(uSunColor, tap / max(tapLuma, 0.001), 0.26);
              shaftAccum += rayTint * brightMask * weight;
              weight *= 0.80;
            }
            float sunAng = atan(sd.y, sd.x + 1e-5);
            float rayFan = 0.74
              + 0.16 * sin(sunAng * 7.0 + time * 0.14)
              + 0.10 * cos(sunAng * 13.0 - time * 0.19);
            float rayReach = pow(clamp(1.0 - sunDist * 0.76, 0.0, 1.0), 1.8) * smoothstep(0.04, 0.25, vUv.y);
            float cLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
            float blackGuard = smoothstep(0.012, 0.20, cLuma + rayReach * 0.36);
            vec3 crepuscular = shaftAccum * rayFan * rayReach * blackGuard * min(uSunGlow.z * 2.1, 0.22) * uSunShafts;
            c += min(crepuscular, vec3(0.24));
          }
        }

        // 4. Kinetic radial speed-focus on heavy impacts, Overdrives & silky bullet-time slow-motion finishers
        float radialMix = max(uImpactPulse, uSlowMo * 0.42);
        if (radialMix > 0.005) {
          vec2 fromC = vUv - 0.5;
          float radEdge = smoothstep(0.18, 0.65, length(fromC));
          vec2 rStep = fromC * ((0.018 * uImpactPulse + 0.0085 * uSlowMo) * radEdge);
          vec3 blurA = max(texture2D(tDiffuse, clamp(vUv - rStep, 0.001, 0.999)).rgb, 0.0);
          vec3 blurB = max(texture2D(tDiffuse, clamp(vUv - rStep * 2.0, 0.001, 0.999)).rgb, 0.0);
          c = mix(c, (c + blurA + blurB) / 3.0, clamp(radialMix * radEdge * 0.62, 0.0, 0.55));
          c *= 1.0 + uImpactPulse * 0.16 + uSlowMo * (1.0 - radEdge) * 0.075;
        }

        // Real Spira 3D PBR Filmic Pipeline: linear exposure -> AgX-Inspired Filmic Tone Map -> exact sRGB transfer
        c = max(c * uFilmicExposure * gain + lift, 0.0);
        c = agxFilmicToneMap(c);
        c = linearToSrgbExact(c);

        // Filmic velvet-toe micro-contrast curve (richer darks, cleaner specular separation)
        c = mix(c, smoothstep(0.0, 1.0, c), 0.11);

        // Release 92 subtle warm-cool shadow/highlight split-depth (balanced neutral luminance)
        luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float coolShadowDepth = (1.0 - smoothstep(0.02, 0.36, luma)) * smoothstep(0.0, 0.05, luma);
        float warmHighlightSep = smoothstep(0.54, 0.94, luma);
        c = mix(c, c * vec3(0.955, 0.978, 1.048), coolShadowDepth * 0.20);
        c = mix(c, c * vec3(1.022, 1.008, 0.980), warmHighlightSep * 0.14);

        // Subtle shadow split-tone & gentle saturation polish in display-referred space
        luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float shadowMask = 1.0 - smoothstep(0.0, 0.42, luma);
        c = mix(c, c * shadowTint * 1.65, shadowMask * shadowTintAmount);
        c = mix(vec3(luma), c, saturation);
        luma = dot(c, vec3(0.2126, 0.7152, 0.0722));

        // 5. Dynamic Boss Crisis peripheral tension & silky golden-sapphire slow-motion vignette focus
        if (uBossCrisis > 0.004 || uSlowMo > 0.004) {
          vec2 od = vUv - 0.5;
          od.x *= 1.08;
          float orad = length(od) * 1.4142;
          if (uBossCrisis > 0.004) {
            float cEdge = smoothstep(0.56, 1.12, orad);
            vec3 crisisTinted = c * vec3(0.92, 0.78, 0.86) + vec3(0.028, 0.006, 0.020) * crisisPulse;
            c = mix(c, crisisTinted, cEdge * uBossCrisis * (0.24 + 0.10 * crisisPulse));
          }
          if (uSlowMo > 0.004) {
            float smOuter = smoothstep(0.46, 1.06, orad);
            float smRing = smoothstep(0.36, 0.72, orad) * (1.0 - smoothstep(0.72, 1.06, orad));
            vec3 sapphireIris = c * vec3(0.38, 0.58, 0.88) + vec3(0.022, 0.055, 0.12);
            c = mix(c, sapphireIris, smOuter * uSlowMo * 0.44);
            c += vec3(0.20, 0.15, 0.06) * smRing * uSlowMo * (0.45 + 0.55 * luma);
          }
          luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        }
      } else {
        // lift / gamma / gain
        c = c * gain + lift;
        c = pow(max(c, 0.0), vec3(1.0) / max(gamma, vec3(0.001)));

        // split-tone: push the shadows toward a single hue before saturation, so
        // the darks stay coloured instead of collapsing to neutral black
        float shadowMask = 1.0 - smoothstep(0.0, 0.45, dot(c, vec3(0.2126, 0.7152, 0.0722)));
        c = mix(c, c * shadowTint * 2.0, shadowMask * shadowTintAmount);

        // saturation around Rec.709 luma
        luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(luma), c, saturation);

        // eye-candy A2: the chapter's look LUT (a no-op at lookAmount 0)
        if (lookAmount > 0.0) {
          vec3 u = sqrt(clamp(c * 0.5, 0.0, 1.0));
          vec3 looked = texture(uLook, u * (31.0 / 32.0) + 0.5 / 32.0).rgb;
          c = mix(c, looked, lookAmount);
          luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        }

        // the room's haze: a veil of hazeColor over everything that is not a painted figure (the figure mix below puts the figure's own colour over it), thicker or thinner
        // from the bottom of the frame to its top, like a graduated filter. (0, 0, 0) is no haze: nothing in this block runs.
        if (hazeAmount.x + hazeAmount.y + hazeAmount.z > 0.0) {
          float hz = vUv.y < 0.5 ? mix(hazeAmount.x, hazeAmount.y, vUv.y * 2.0) : mix(hazeAmount.y, hazeAmount.z, vUv.y * 2.0 - 1.0);
          hz *= 1.0 - hazeSide * smoothstep(0.2, 0.5, abs(vUv.x - 0.5));
          c = mix(c, hazeColor, clamp(hz, 0.0, 1.0));
          luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        }

        // the pro arena's cone of light (lane pro-look): a soft cone from the room's one light falling toward the floor, beams in it, laid on the graded stage (screen blend); a figure takes a fifth of it. Zero strength skips it.
        if (uConeCol.w > 0.0) {
          vec2 cd = vec2((vUv.x - uCone.x) * uConeP.z, uCone.y - vUv.y);
          float cdist = length(cd) + 1e-4;
          float cas = atan(cd.x, max(cd.y, 1e-3)) / uCone.z;
          float cg = exp(-cas * cas) * smoothstep(-0.03, 0.02, cd.y) * exp(-cdist / uCone.w);
          float cang = atan(cd.x, max(cd.y, 1e-3));
          float beam = (sin(cang * 6.1 + 0.7 + uConeP.y * 0.05) + sin(cang * 9.7 + 2.9 - uConeP.y * 0.04) + sin(cang * 13.3 + 4.1 + uConeP.y * 0.03) + sin(cang * 7.9 + 1.3)) * 0.25;
          cg *= 1.0 - uConeP.x + uConeP.x * (0.5 + 0.5 * beam);
          float ck = cg * uConeCol.w * (1.0 - 0.8 * (1.0 - clamp(texel.a, 0.0, 1.0)));
          c = 1.0 - (1.0 - c) * (1.0 - uConeCol.rgb * ck);
          luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        }

        // release 39: the figure's own colour, through the sRGB encode (the chain works in linear light and nothing else encodes it)
        if (figm > 0.0) {
          vec3 s = clamp(rawc - (bloomRemove > 0.0 ? texture2D(tBloom, vUv).rgb : vec3(0.0)), 0.0, 1.0);
          vec3 enc = mix(s * 12.92, 1.055 * pow(s, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), s));
          c = mix(c, enc, figm);
          luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        }
      }

      // film grain: fine, animated, and strongest in the mid-tones so it reads
      // as paper/film tooth rather than as noise in the blacks
      if (grain > 0.0) {
        float gt = grainFps > 0.0 ? floor(time * grainFps) / grainFps : time;
        vec2 gp = grainSize > 1.0 ? floor(gl_FragCoord.xy / grainSize) : gl_FragCoord.xy;
        float g = hash21(gp + fract(gt) * 137.13) - 0.5;
        float mids = 1.0 - abs(luma * 2.0 - 1.0);
        float hiKeep = mix(1.0, grainHighlights, smoothstep(0.6, 1.0, luma));
        c += g * grain * (0.35 + 0.65 * mids) * hiKeep;
      }

      // vignette (toward c * vignetteTint; black = the plain darkening)
      vec2 d = vUv - 0.5;
      d.x *= 1.06;
      float r = length(d) * 1.4142;
      float v = smoothstep(vignetteRadius, 1.05, r);
      c = mix(c, c * vignetteTint, v * vignette);

      // dither
      c += bayer(gl_FragCoord.xy) * dither;

      // Opaque: the frame alpha carries the bloom mask (BloomMask.ts) and must not reach the canvas.
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};
