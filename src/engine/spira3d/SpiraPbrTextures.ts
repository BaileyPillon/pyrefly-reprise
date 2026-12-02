/**
 * 2026 Real Photorealistic PBR Material Packs & Painted Panorama Loader
 * (`src/engine/spira3d/SpiraPbrTextures.ts`).
 *
 * Loads our baked 1024x1024 seamless Quixel-grade PBR `.webp` material packs
 * (albedo + Sobel tangent-space normal + calibrated roughness) and 1920x1080
 * painted Unreal-Engine-5-grade panoramic vistas from `public/models-exp/vistas/`
 * (already shipped by `tools/dist-filter.mjs`).
 *
 * Safe in headless/JSDOM unit tests (returns clean no-op handles when WebGL/DOM
 * image loading is unavailable).
 */

import {
  BackSide,
  ClampToEdgeWrapping,
  Color,
  CylinderGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  ShaderMaterial,
  Texture,
  TextureLoader,
  Vector2,
  type Side,
} from 'three';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';

export type SpiraPbrPackId =
  | 'zanarkand-stone'
  | 'gagazet-snow'
  | 'zanarkand-marble'
  | 'kilika-wood'
  | 'fahrenheit-deck'
  | 'dreams-end-crystal'
  | 'bevelle-marble';

export type SpiraPanoramaId =
  | 'sky-zanarkand-campfire'
  | 'sky-kilika-bay'
  | 'sky-gagazet-pass'
  | 'sky-zanarkand-dome'
  | 'sky-fahrenheit-clouds'
  | 'sky-dreams-end'
  | 'sky-bevelle-vault'
  | 'sky-macalania-aurora';

export interface SpiraPbrMapSet {
  readonly map: Texture;
  readonly normalMap: Texture;
  readonly roughnessMap: Texture;
  dispose(): void;
}

interface CachedTextureEntry {
  texture: Texture;
  readonly listeners: Array<(img: unknown) => void>;
  loadedImage: unknown;
}

const loader = new TextureLoader();
const basePbrCache = new Map<string, CachedTextureEntry>();
const basePanoCache = new Map<string, CachedTextureEntry>();

function canLoadBrowserTextures(): boolean {
  return typeof window !== 'undefined' && typeof Image !== 'undefined';
}

function isTextureImageReady(img: unknown): boolean {
  if (!img || typeof img !== 'object') return false;
  const el = img as { complete?: boolean; naturalWidth?: number; width?: number };
  if (typeof el.complete === 'boolean') return el.complete && (el.naturalWidth ?? 0) > 0;
  return (el.width ?? 0) > 0;
}

function loadCachedTextureEntry(
  relPath: string,
  colorSpace: typeof SRGBColorSpace | typeof NoColorSpace,
  repeat: boolean,
): CachedTextureEntry {
  const url = `${spiraBaseUrl()}${relPath}`;
  const key = `${url}|${colorSpace}|${repeat ? 'R' : 'C'}`;
  const cache = repeat ? basePbrCache : basePanoCache;
  const cached = cache.get(key);
  if (cached) return cached;

  if (!canLoadBrowserTextures()) {
    const stub = new Texture();
    stub.colorSpace = colorSpace;
    const entry: CachedTextureEntry = { texture: stub, listeners: [], loadedImage: null };
    cache.set(key, entry);
    return entry;
  }

  const entry: CachedTextureEntry = { texture: null as unknown as Texture, listeners: [], loadedImage: null };
  const tex = loader.load(url, (loadedTex) => {
    const img = loadedTex.image;
    entry.loadedImage = img;
    const pending = entry.listeners.splice(0);
    for (const fn of pending) {
      fn(img);
    }
  });
  tex.colorSpace = colorSpace;
  tex.anisotropy = 8;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  if (repeat) {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
  } else {
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = ClampToEdgeWrapping;
  }
  entry.texture = tex;
  cache.set(key, entry);
  return entry;
}

function loadCachedTexture(
  relPath: string,
  colorSpace: typeof SRGBColorSpace | typeof NoColorSpace,
  repeat: boolean,
): Texture {
  return loadCachedTextureEntry(relPath, colorSpace, repeat).texture;
}

/**
 * Load a repeat-configured 1024x1024 seamless PBR texture set
 * (`albedo` + `normal` + `roughness`) for a Spira biome.
 *
 * Consumer textures are constructed fresh (`new Texture()`, keeping `version === 0`
 * until the underlying image decodes) instead of calling `src.clone()` (whose `copy()`
 * unconditionally bumps `needsUpdate = true` while `image === null`, triggering
 * Three.js Frame 1 warnings).
 */
export function loadSpiraPbrPack(
  id: SpiraPbrPackId,
  repeatX = 4,
  repeatY = 4,
): SpiraPbrMapSet {
  const albedoBase = loadCachedTextureEntry(`models-exp/vistas/pbr-${id}-albedo.webp`, SRGBColorSpace, true);
  const normalBase = loadCachedTextureEntry(`models-exp/vistas/pbr-${id}-normal.webp`, NoColorSpace, true);
  const roughBase = loadCachedTextureEntry(`models-exp/vistas/pbr-${id}-rough.webp`, NoColorSpace, true);
  const unsubscribes: Array<() => void> = [];

  const createConsumerTexture = (entry: CachedTextureEntry): Texture => {
    const src = entry.texture;
    const t = new Texture();
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.minFilter = src.minFilter;
    t.magFilter = src.magFilter;
    t.generateMipmaps = src.generateMipmaps;
    t.anisotropy = src.anisotropy || 8;
    t.colorSpace = src.colorSpace;
    t.flipY = src.flipY;

    const readyImg = isTextureImageReady(entry.loadedImage)
      ? entry.loadedImage
      : isTextureImageReady(src.image)
        ? src.image
        : null;
    if (readyImg) {
      t.image = readyImg;
      t.needsUpdate = true;
    } else if (canLoadBrowserTextures()) {
      const onLoaded = (img: unknown): void => {
        if (!isTextureImageReady(img)) return;
        t.image = img;
        t.needsUpdate = true;
      };
      entry.listeners.push(onLoaded);
      unsubscribes.push(() => {
        const idx = entry.listeners.indexOf(onLoaded);
        if (idx >= 0) entry.listeners.splice(idx, 1);
      });
    }
    return t;
  };

  const map = createConsumerTexture(albedoBase);
  const normalMap = createConsumerTexture(normalBase);
  const roughnessMap = createConsumerTexture(roughBase);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose(): void {
      for (const unsub of unsubscribes) unsub();
      unsubscribes.length = 0;
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/** Build a ready-to-render `MeshStandardMaterial` using a real 1K seamless PBR pack. */
export function createSpiraPbrMaterial(
  id: SpiraPbrPackId,
  opts: {
    repeatX?: number;
    repeatY?: number;
    normalScale?: number;
    roughness?: number;
    metalness?: number;
    color?: number;
    envMapIntensity?: number;
    side?: Side;
  } = {},
): { material: MeshStandardMaterial; dispose(): void } {
  const pack = loadSpiraPbrPack(id, opts.repeatX ?? 4, opts.repeatY ?? 4);
  const nScale = opts.normalScale ?? 1.15;
  const material = new MeshStandardMaterial({
    color: opts.color ?? 0xffffff,
    map: pack.map,
    normalMap: pack.normalMap,
    normalScale: new Vector2(nScale, nScale),
    roughnessMap: pack.roughnessMap,
    roughness: opts.roughness ?? 1.0,
    metalness: opts.metalness ?? 0.04,
    envMapIntensity: opts.envMapIntensity ?? 0.55,
    ...(opts.side !== undefined ? { side: opts.side } : {}),
  });
  return {
    material,
    dispose(): void {
      material.dispose();
      pack.dispose();
    },
  };
}

/** Load one of the 6 baked 1920x1080 photorealistic panoramic skybox textures. */
export function loadSpiraPanoramaTexture(id: SpiraPanoramaId): Texture {
  return loadCachedTexture(`models-exp/vistas/${id}.webp`, SRGBColorSpace, false);
}

export interface SpiraPanoramaHandle {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  setExposure(v: number): void;
  update(clockSec: number): void;
  dispose(): void;
}

const PANO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PANO_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uExposure;
  uniform vec3 uZenithColor;
  uniform vec3 uGroundColor;
  uniform float uTopFade;
  uniform float uBottomFade;
  uniform float uSideFade;
  uniform float uShimmer;
  varying vec2 vUv;

  void main() {
    // Flip U so looking inside BackSide cylinder reads left-to-right naturally
    vec2 uv = vec2(1.0 - vUv.x, vUv.y);
    // Gentle atmospheric shimmer/drift on upper sky clouds only
    float skyMask = smoothstep(0.42, 0.88, uv.y);
    uv.x = clamp(uv.x + sin(uTime * 0.14 + uv.y * 5.0) * 0.0018 * uShimmer * skyMask, 0.001, 0.999);

    vec4 tex = texture2D(uMap, uv);
    vec3 col = tex.rgb * uExposure;

    // Seamless blend into sky dome zenith at top & terrain/ocean horizon at bottom
    float topBlend = smoothstep(1.0 - uTopFade, 1.0, vUv.y);
    float botBlend = smoothstep(uBottomFade, 0.0, vUv.y);
    col = mix(col, uZenithColor, topBlend);
    col = mix(col, uGroundColor, botBlend);

    // Smooth horizontal edge taper into the surrounding sky dome so zero hard border ever appears
    float edgeL = smoothstep(0.0, uSideFade, vUv.x);
    float edgeR = smoothstep(1.0, 1.0 - uSideFade, vUv.x);
    float alpha = edgeL * edgeR * (1.0 - topBlend * 0.92);

    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Mount a seamless curved 3D panoramic backdrop cyclorama (`BackSide` cylinder arc)
 * behind a Spira vista or battle arena, seamlessly fading into the sky zenith, horizon fog,
 * and side sky dome so camera parallax feels genuinely 3D with zero distortion or hard edges.
 */
export function createSpiraPanoramaCyclorama(
  id: SpiraPanoramaId,
  opts: {
    radius?: number;
    height?: number;
    arcRadians?: number;
    yawOffset?: number;
    yOffset?: number;
    exposure?: number;
    zenithColor?: number;
    groundColor?: number;
    topFade?: number;
    bottomFade?: number;
    sideFade?: number;
    shimmer?: number;
  } = {},
): SpiraPanoramaHandle {
  const radius = opts.radius ?? 96;
  const height = opts.height ?? 56;
  const arc = opts.arcRadians ?? Math.PI * 1.12;
  const thetaStart = Math.PI - arc * 0.5 + (opts.yawOffset ?? 0);

  const geo = new CylinderGeometry(radius, radius, height, 64, 1, true, thetaStart, arc);
  const tex = loadSpiraPanoramaTexture(id);

  const material = new ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uTime: { value: 0 },
      uExposure: { value: opts.exposure ?? 1.05 },
      uZenithColor: { value: new Color(opts.zenithColor ?? 0x070a1e) },
      uGroundColor: { value: new Color(opts.groundColor ?? 0x080c16) },
      uTopFade: { value: opts.topFade ?? 0.22 },
      uBottomFade: { value: opts.bottomFade ?? 0.14 },
      uSideFade: { value: opts.sideFade ?? 0.08 },
      uShimmer: { value: opts.shimmer ?? 0.6 },
    },
    vertexShader: PANO_VERT,
    fragmentShader: PANO_FRAG,
    side: BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const mesh = new Mesh(geo, material);
  mesh.position.y = opts.yOffset ?? height * 0.34;
  mesh.renderOrder = -40;
  mesh.frustumCulled = false;
  mesh.name = `spira-panorama:${id}`;

  return {
    mesh,
    material,
    setExposure(v: number): void {
      material.uniforms['uExposure']!.value = v;
    },
    update(clockSec: number): void {
      material.uniforms['uTime']!.value = clockSec;
    },
    dispose(): void {
      geo.dispose();
      material.dispose();
    },
  };
}
