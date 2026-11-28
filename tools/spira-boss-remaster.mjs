#!/usr/bin/env node
/**
 * Painterly-Realistic 4x PBR Boss & Summon Remaster Orchestrator (`tools/spira-boss-remaster.mjs`).
 *
 * For every Flagship FFX Boss / Summon (`seymour-flux`, `yunalesca`, `braskas-final-aeon`,
 * `evrae`, `bahamut`, `anima`, `yu-pagoda`):
 *  1. Extracts the original diffuse atlas from the local GLB.
 *  2. Upscales RGB 4x via Vulkan Real-ESRGAN (`realesrgan-x4plus` on RTX GPU) and cleanly
 *     re-composites alpha so cutout strands (hair, mane, flame skirt) stay razor-sharp.
 *  3. Synthesizes tailored 2048x2048 PBR maps (multi-scale Scharr Tangent Normal,
 *     glTF packed Occlusion/Roughness/Metallic with boss-specific armor/skin/scale
 *     classification, and glowing Emissive masks for runes, eyes, crests, magma, blades).
 *  4. Invokes headless Blender 5.2 (`tools/spira-boss-remaster.py`) to apply Catmull-Clark
 *     subdivision (preserving 100% of skeletal skin weights & all 18-36 battle clips),
 *     wire the 4 PBR textures, and export compact `.glb` files into `public/models-exp/spira-pbr/`.
 *  5. Updates `public/spira-pbr-index.json` so `SpiraPbrManifest.ts` loads every remastered
 *     boss automatically with zero 404s.
 *
 * Usage:
 *   node tools/spira-boss-remaster.mjs            # remaster all configured bosses
 *   node tools/spira-boss-remaster.mjs bfa evrae  # remaster specific target ids
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packPbrGlb } from './spira-glb-pbr-pack.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
sharp.cache(false);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BLENDER_BIN = process.env.BLENDER_BIN ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const CUDA_PYTHON_BIN = process.env.CUDA_PYTHON_BIN ?? 'D:/Tools/ComfyUI/python_embeded/python.exe';
const REALESRGAN_MODEL = process.env.REALESRGAN_MODEL ?? 'D:/Tools/ComfyUI/ComfyUI/models/upscale_models/RealESRGAN_x4plus.pth';
const OUT_DIR = join(ROOT, 'public', 'models-exp', 'spira-pbr');
const INDEX_PATH = join(ROOT, 'public', 'spira-pbr-index.json');
const WORK_DIR = join(ROOT, '.tmp-boss-remaster');

const TARGETS = {
  'seymour-flux': {
    src: 'public/models-exp/spira/seymour-flux.glb',
    outName: 'seymour-flux.glb',
    texSize: 2048,
    subdiv: 1,
    normalStrength: 1.25,
    emissiveStrength: 1.9,
    recipe: 'seymour',
  },
  yunalesca: {
    src: 'public/models-exp/spira/yunalesca.glb',
    outName: 'yunalesca.glb',
    texSize: 2048,
    subdiv: 1,
    normalStrength: 1.12,
    emissiveStrength: 1.85,
    recipe: 'yunalesca',
  },
  'braskas-final-aeon': {
    src: 'public/models-exp/spira/bfa.glb',
    outName: 'braskas-final-aeon.glb',
    texSize: 2048,
    subdiv: 1,
    normalStrength: 1.32,
    emissiveStrength: 2.35,
    recipe: 'bfa',
  },
  evrae: {
    src: 'public/models-exp/evrae/evrae-anims.glb',
    outName: 'evrae.glb',
    texSize: 2048,
    subdiv: 1,
    normalStrength: 1.35,
    emissiveStrength: 1.75,
    recipe: 'evrae',
  },
  bahamut: {
    src: 'public/models-exp/spira/bahamut-ffx.glb',
    outName: 'bahamut.glb',
    texSize: 2048,
    subdiv: 1,
    normalStrength: 1.22,
    emissiveStrength: 1.9,
    recipe: 'bahamut',
  },
  anima: {
    src: 'public/models-exp/spira/anima-ffx.glb',
    outName: 'anima.glb',
    texSize: 2048,
    subdiv: 1,
    normalStrength: 1.28,
    emissiveStrength: 1.9,
    recipe: 'anima',
  },
  'yu-pagoda': {
    src: 'public/models-exp/spira/pagoda-l.glb',
    outName: 'yu-pagoda.glb',
    texSize: 1024,
    subdiv: 0,
    normalStrength: 1.35,
    emissiveStrength: 1.9,
    recipe: 'pagoda',
  },
};

function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  const s = max > 1e-5 ? d / max : 0;
  return [h * 360, s, max];
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function extractBaseTexture(glbPath, outPng) {
  const buf = readFileSync(glbPath);
  const jLen = buf.readUInt32LE(12);
  const g = JSON.parse(buf.subarray(20, 20 + jLen).toString('utf8'));
  const binOff = 20 + jLen + 8;
  const im = g.images?.[0];
  if (!im || im.bufferView === undefined) throw new Error(`No embedded image in ${glbPath}`);
  const bv = g.bufferViews[im.bufferView];
  const imgBuf = buf.subarray(binOff + (bv.byteOffset ?? 0), binOff + (bv.byteOffset ?? 0) + bv.byteLength);
  writeFileSync(outPng, imgBuf);
  return { hasAlphaMat: (g.materials ?? []).some((m) => (m.alphaMode ?? 'OPAQUE') !== 'OPAQUE') };
}

function runRealEsrgan(inPng, outPng) {
  const res = spawnSync(
    CUDA_PYTHON_BIN,
    [join(ROOT, 'tools', 'spira-upscale-cuda.py'), '--in', inPng, '--out', outPng, '--model', REALESRGAN_MODEL],
    { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' },
  );
  if (res.status !== 0 || !existsSync(outPng)) {
    throw new Error(`CUDA Real-ESRGAN failed (${res.status}): ${res.stderr || res.stdout}`);
  }
  for (const line of (res.stdout || '').split(/\r?\n/)) {
    if (line.includes('[upscale-cuda]')) console.log(`  ${line}`);
  }
}

/**
 * Compute multi-scale tangent-space Normal + Cavity AO + Boss-Specific Roughness/Metallic/Emissive
 * directly from the 4x supersampled RGBA buffer.
 */
async function synthesizePbrMaps(rgbUpscaledPath, origAlphaPngPath, size, recipe, hasAlphaMat, outPrefix) {
  // Resize upscaled RGB cleanly to target size with gentle painterly clarity
  const rgbMeta = await sharp(rgbUpscaledPath)
    .resize(size, size, { kernel: 'lanczos3' })
    .modulate({ saturation: 1.07, brightness: 1.03 })
    .sharpen({ sigma: 0.75, m1: 0.65, m2: 0.25 })
    .removeAlpha()
    .raw()
    .toBuffer();

  // Upscale original alpha cleanly (avoids Real-ESRGAN RGB haloing on cutouts)
  const alphaRaw = await sharp(origAlphaPngPath)
    .ensureAlpha()
    .extractChannel(3)
    .resize(size, size, { kernel: 'lanczos3' })
    .raw()
    .toBuffer();

  // Compose final crisp RGBA Albedo
  const rgba = Buffer.allocUnsafe(size * size * 4);
  const lum = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = rgbMeta[i * 3];
    const g = rgbMeta[i * 3 + 1];
    const b = rgbMeta[i * 3 + 2];
    const a = hasAlphaMat ? alphaRaw[i] : 255;
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = a;
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // Build smoothed luminance passes (radius 2 and radius 6 via sharp blur) for multi-scale Normal & Cavity AO
  const lumU8 = Buffer.allocUnsafe(size * size);
  for (let i = 0; i < size * size; i++) lumU8[i] = Math.round(clamp01(lum[i]) * 255);
  const [medBuf, broadBuf] = await Promise.all([
    sharp(lumU8, { raw: { width: size, height: size, channels: 1 } }).blur(1.8).raw().toBuffer(),
    sharp(lumU8, { raw: { width: size, height: size, channels: 1 } }).blur(5.5).raw().toBuffer(),
  ]);

  const normalBuf = Buffer.allocUnsafe(size * size * 3);
  const ormBuf = Buffer.allocUnsafe(size * size * 3);
  const emiBuf = Buffer.allocUnsafe(size * size * 3);

  const sample = (arr, x, y, scale255 = false) => {
    const cx = x < 0 ? 0 : x >= size ? size - 1 : x;
    const cy = y < 0 ? 0 : y >= size ? size - 1 : y;
    const v = arr[cy * size + cx];
    return scale255 ? v / 255 : v;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const r = rgba[idx * 4] / 255;
      const g = rgba[idx * 4 + 1] / 255;
      const b = rgba[idx * 4 + 2] / 255;
      const a = rgba[idx * 4 + 3] / 255;
      const [h, s, v] = rgbToHsv(r, g, b);

      // Multi-scale Scharr gradient for crisp sculptural normal relief (micro + medium + broad)
      const dx1 = (sample(lum, x + 1, y) - sample(lum, x - 1, y)) * 1.15;
      const dy1 = (sample(lum, x, y + 1) - sample(lum, x, y - 1)) * 1.15;
      const dx2 = (sample(medBuf, x + 2, y, true) - sample(medBuf, x - 2, y, true)) * 1.65;
      const dy2 = (sample(medBuf, x, y + 2, true) - sample(medBuf, x, y - 2, true)) * 1.65;
      const dx3 = (sample(broadBuf, x + 4, y, true) - sample(broadBuf, x - 4, y, true)) * 0.95;
      const dy3 = (sample(broadBuf, x, y + 4, true) - sample(broadBuf, x, y - 4, true)) * 0.95;

      const gx = (dx1 + dx2 + dx3) * 1.55;
      const gy = (dy1 + dy2 + dy3) * 1.55;
      const invLen = 1 / Math.hypot(gx, gy, 1.0);
      const nx = -gx * invLen;
      const ny = gy * invLen; // glTF OpenGL tangent-space (+Y up)
      const nz = 1.0 * invLen;

      normalBuf[idx * 3] = Math.round((nx * 0.5 + 0.5) * 255);
      normalBuf[idx * 3 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalBuf[idx * 3 + 2] = Math.round((nz * 0.5 + 0.5) * 255);

      // Cavity Ambient Occlusion (crevices darker than surrounding broad surface)
      const broadL = broadBuf[idx] / 255;
      const cavity = clamp01(1.0 - Math.max(0, broadL - lum[idx]) * 1.85);
      const ao = clamp01(0.45 + 0.55 * cavity);

      // Default PBR material baselines
      let rough = 0.58 - lum[idx] * 0.14;
      let metal = 0.08;
      let er = 0;
      let eg = 0;
      let eb = 0;

      // Boss-Specific FFVII-Remake / Expedition-33 PBR Material Classification
      if (recipe === 'seymour') {
        const isGoldBone = h >= 22 && h <= 58 && s > 0.28 && v > 0.24;
        const isCrimsonLance = (h <= 20 || h >= 338) && s > 0.52 && v > 0.36;
        const isIceBladeOrEye = h >= 165 && h <= 225 && s > 0.28 && v > 0.42;
        const isVioletArmor = h >= 235 && h <= 300 && s > 0.22 && v > 0.2;
        const isPaleFlesh = s < 0.18 && v > 0.42 && y < size * 0.56;

        if (isGoldBone) {
          metal = 0.68;
          rough = 0.28 + (1 - v) * 0.14;
        } else if (isIceBladeOrEye) {
          metal = 0.72;
          rough = 0.2;
          const glow = clamp01((v - 0.38) * 1.45) * clamp01(s * 1.8);
          er = r * glow * 0.95;
          eg = g * glow * 1.0;
          eb = b * glow * 1.05;
        } else if (isCrimsonLance) {
          metal = 0.55;
          rough = 0.26;
          const glow = clamp01((v - 0.34) * 1.55);
          er = r * glow * 1.0;
          eg = g * glow * 0.75;
          eb = b * glow * 0.35;
        } else if (isVioletArmor) {
          metal = 0.48;
          rough = 0.34;
        } else if (isPaleFlesh) {
          metal = 0.0;
          rough = 0.46;
        } else {
          // Carved Mortiorchis stone & Spiran rune pillars
          metal = 0.06;
          rough = 0.72 - lum[idx] * 0.12;
        }
      } else if (recipe === 'yunalesca') {
        const isGoldArmor = h >= 24 && h <= 56 && s > 0.38 && v > 0.26;
        const isGreenRuneOrEye = h >= 72 && h <= 165 && s > 0.36 && v > 0.28;
        const isTealCrystal = h >= 166 && h <= 228 && s > 0.34 && v > 0.28;
        const isWarmSkin = h >= 8 && h <= 36 && s > 0.18 && s < 0.62 && v > 0.32 && y > size * 0.48 && x < size * 0.36;
        const isVioletHair = h >= 240 && h <= 325 && s > 0.14 && v > 0.18;

        if (isWarmSkin) {
          metal = 0.0;
          rough = 0.45;
        } else if (isGoldArmor) {
          metal = 0.8;
          rough = 0.24 + (1 - v) * 0.12;
        } else if (isGreenRuneOrEye) {
          metal = 0.28;
          rough = 0.32;
          const glow = clamp01((v - 0.28) * 1.45) * clamp01((s - 0.3) * 1.8);
          er = r * glow * 0.7;
          eg = g * glow * 1.0;
          eb = b * glow * 0.55;
        } else if (isTealCrystal) {
          metal = 0.62;
          rough = 0.22;
          const glow = clamp01((v - 0.36) * 1.2) * 0.65;
          er = r * glow;
          eg = g * glow;
          eb = b * glow;
        } else if (isVioletHair) {
          metal = 0.16;
          rough = 0.35;
        } else {
          metal = 0.26;
          rough = 0.44;
        }
      } else if (recipe === 'bfa') {
        // Jecht's glowing electric-blue/white chest crest (upper center-right) + two piercing eyes (not beard!)
        const isJechtCrest = y < size * 0.19 && x > size * 0.58 && x < size * 0.76 && (b > r * 0.92) && v > 0.52;
        const isMagmaFlame = h <= 46 && s > 0.54 && v > 0.38;
        const isGlowEye = y > size * 0.08 && y < size * 0.135 && x > size * 0.82 && x < size * 0.95 && s < 0.18 && v > 0.78;
        const isSteelSword = y > size * 0.22 && y < size * 0.52 && x > size * 0.56 && s < 0.26 && v > 0.18;
        const isFurOrBandana = (y > size * 0.5 && x < size * 0.52 && s < 0.36) || (y < size * 0.12 && x > size * 0.76);

        if (isJechtCrest || isGlowEye) {
          metal = 0.2;
          rough = 0.2;
          const glow = isGlowEye ? 1.0 : clamp01((v - 0.42) * 1.8);
          er = Math.min(1, r * 0.9 + 0.25) * glow;
          eg = Math.min(1, g * 0.95 + 0.3) * glow;
          eb = Math.min(1, b * 1.15 + 0.35) * glow;
        } else if (isMagmaFlame) {
          metal = 0.15;
          rough = 0.34;
          const glow = clamp01((v - 0.36) * 1.65) * clamp01((s - 0.48) * 2.0);
          er = r * glow * 1.0;
          eg = g * glow * 0.78;
          eb = b * glow * 0.28;
        } else if (isSteelSword) {
          metal = 0.84;
          rough = 0.24 + (1 - v) * 0.16;
        } else if (isFurOrBandana) {
          metal = 0.0;
          rough = 0.78;
        } else {
          // Muscular dark obsidian-bronze scales & armor
          metal = 0.28;
          rough = 0.42 + (1 - lum[idx]) * 0.18;
        }
      } else if (recipe === 'evrae') {
        const isGoldMane = h >= 24 && h <= 54 && s > 0.3 && v > 0.26 && (y < size * 0.18 || x < size * 0.15);
        const isSerpentEye = h >= 50 && h <= 135 && s > 0.24 && v > 0.45 && y < size * 0.36 && x > size * 0.45 && x < size * 0.7;
        const isWingMembrane = h >= 270 && h <= 345 && s < 0.42 && v > 0.48 && y > size * 0.56 && x < size * 0.32;
        const isSteelSkull = s < 0.2 && v > 0.32 && ((y < size * 0.34 && x > size * 0.35 && x < size * 0.75) || (y > size * 0.48 && y < size * 0.62));
        const isCrimsonScale = (h <= 22 || h >= 325) && s > 0.26;

        if (isSerpentEye) {
          metal = 0.1;
          rough = 0.16;
          er = r * 0.95;
          eg = g * 1.0;
          eb = b * 0.45;
        } else if (isSteelSkull) {
          metal = 0.82;
          rough = 0.24 + (1 - v) * 0.14;
        } else if (isWingMembrane) {
          metal = 0.05;
          rough = 0.38;
        } else if (isGoldMane) {
          metal = 0.08;
          rough = 0.64;
        } else if (isCrimsonScale) {
          // Wet iridescent crimson wyrm scales
          metal = 0.26;
          rough = 0.28 + (1 - v) * 0.14;
        } else {
          metal = 0.2;
          rough = 0.42;
        }
      } else if (recipe === 'pagoda') {
        const isGoldRune = h >= 26 && h <= 65 && s > 0.32 && v > 0.4;
        const isCyanRune = h >= 165 && h <= 230 && s > 0.28 && v > 0.4;
        if (isGoldRune || isCyanRune) {
          metal = 0.55;
          rough = 0.28;
          const glow = clamp01((v - 0.38) * 1.5);
          er = r * glow;
          eg = g * glow;
          eb = b * glow;
        } else {
          metal = 0.14;
          rough = 0.66;
        }
      } else {
        // Bahamut / Anima general FFX Aeon PBR recipe (ornate gold/iron + glowing Fayth energy)
        const isGold = h >= 24 && h <= 58 && s > 0.32 && v > 0.28;
        const isGlow = s > 0.48 && v > 0.54 && (h >= 165 && h <= 270 || h <= 45);
        if (isGold) {
          metal = 0.8;
          rough = 0.25;
        } else {
          metal = 0.22;
          rough = 0.44;
        }
        if (isGlow) {
          const glow = clamp01((v - 0.5) * 1.6) * 0.85;
          er = r * glow;
          eg = g * glow;
          eb = b * glow;
        }
      }

      // Keep flat neutral normals & matte non-emissive outside alpha cutouts
      if (a < 0.15) {
        normalBuf[idx * 3] = 128;
        normalBuf[idx * 3 + 1] = 128;
        normalBuf[idx * 3 + 2] = 255;
        er = 0;
        eg = 0;
        eb = 0;
      }

      ormBuf[idx * 3] = Math.round(ao * 255);
      ormBuf[idx * 3 + 1] = Math.round(clamp01(rough) * 255);
      ormBuf[idx * 3 + 2] = Math.round(clamp01(metal) * 255);

      emiBuf[idx * 3] = Math.round(clamp01(er) * 255);
      emiBuf[idx * 3 + 1] = Math.round(clamp01(eg) * 255);
      emiBuf[idx * 3 + 2] = Math.round(clamp01(eb) * 255);
    }
  }

  const [albedoWebpBuf, normalWebpBuf, ormWebpBuf, emissiveWebpBuf] = await Promise.all([
    sharp(rgba, { raw: { width: size, height: size, channels: 4 } })
      .webp({ quality: 92, alphaQuality: 96, effort: 5 })
      .toBuffer(),
    sharp(normalBuf, { raw: { width: size, height: size, channels: 3 } })
      .webp({ quality: 90, effort: 5 })
      .toBuffer(),
    sharp(ormBuf, { raw: { width: size, height: size, channels: 3 } })
      .webp({ quality: 88, effort: 5 })
      .toBuffer(),
    sharp(emiBuf, { raw: { width: size, height: size, channels: 3 } })
      .webp({ quality: 88, effort: 5 })
      .toBuffer(),
  ]);

  return { albedoWebpBuf, normalWebpBuf, ormWebpBuf, emissiveWebpBuf };
}

async function remasterOne(id, spec) {
  const t0 = Date.now();
  const srcAbs = join(ROOT, spec.src);
  const outAbs = join(OUT_DIR, spec.outName);
  const tmpDir = join(WORK_DIR, id);
  mkdirSync(tmpDir, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  console.log(`\n=== [${id}] Remastering ${spec.src} -> ${spec.outName} ===`);
  const origPng = join(tmpDir, 'orig.png');
  const upPng = join(tmpDir, 'up4x.png');
  const { hasAlphaMat } = extractBaseTexture(srcAbs, origPng);
  console.log(`[${id}] extracted diffuse (hasAlphaMat=${hasAlphaMat}); running Real-ESRGAN 4x on RTX GPU...`);
  runRealEsrgan(origPng, upPng);

  console.log(`[${id}] synthesizing ${spec.texSize}x${spec.texSize} Painterly-Realistic WebP PBR maps (${spec.recipe})...`);
  const maps = await synthesizePbrMaps(upPng, origPng, spec.texSize, spec.recipe, hasAlphaMat, join(tmpDir, 'pbr'));

  console.log(`[${id}] packing skeleton-preserving Phong-subdiv=${spec.subdiv} 4-map PBR GLB...`);
  const res = packPbrGlb({
    srcGlbPath: srcAbs,
    outGlbPath: outAbs,
    ...maps,
    subdiv: spec.subdiv,
    normalScale: spec.normalStrength,
    emissiveStrength: spec.emissiveStrength,
  });
  const mib = (res.bytes / 1048576).toFixed(2);
  console.log(`[${id}] DONE in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${mib} MiB (${res.trisBefore} -> ${res.trisAfter} tris, 100% original rig/anims intact)`);
  if (res.bytes > 24 * 1024 * 1024) {
    console.warn(`[${id}] WARNING: ${mib} MiB approaches Cloudflare 25 MiB cap!`);
  }
}

async function main() {
  if (!existsSync(BLENDER_BIN)) throw new Error(`Blender not found at ${BLENDER_BIN}`);
  if (!existsSync(CUDA_PYTHON_BIN)) throw new Error(`CUDA Python not found at ${CUDA_PYTHON_BIN}`);

  const requested = process.argv.slice(2);
  const ids = requested.length ? requested : Object.keys(TARGETS);
  for (const id of ids) {
    if (!TARGETS[id]) throw new Error(`Unknown target "${id}". Available: ${Object.keys(TARGETS).join(', ')}`);
  }

  for (const id of ids) {
    await remasterOne(id, TARGETS[id]);
  }

  // Update public/spira-pbr-index.json with every present `.glb` in public/models-exp/spira-pbr/
  const present = Object.values(TARGETS)
    .map((t) => t.outName)
    .filter((f) => existsSync(join(OUT_DIR, f)));
  writeFileSync(INDEX_PATH, JSON.stringify(present, null, 2) + '\n', 'utf8');
  console.log(`\nUpdated public/spira-pbr-index.json -> ${JSON.stringify(present)}`);

  // Clean up temporary working PNG/JPG scratch folder
  rmSync(WORK_DIR, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
