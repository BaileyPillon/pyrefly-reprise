#!/usr/bin/env node
/**
 * Finalize Ground-Up Sculpted 3D Bosses (`tools/spira-sculpt-finalize.mjs`).
 *
 * Orchestrates:
 *  1. Blender 5.2 (`tools/spira-sculpt-bake-rig.py`): floater cleanup, decimation (~32k tris),
 *     Smart UV Project, 360-degree Front+Back Cycles Albedo Projection Bake (2048x2048),
 *     15-bone Armature + Automatic Bone Heat Weights, and 5 authored FFX battle clips
 *     (`idle`, `attack`, `cast`, `hurt`, `ko`).
 *  2. Painterly-Realistic PBR Map Synthesis (Multi-scale Scharr Tangent Normal + Cavity AO +
 *     Metallic/Roughness + Blazing Emissive Masks for Jecht's Chest Crest / Molten Armor /
 *     Glowing Eyes and Yunalesca's Glowing Emerald Runes / Golden Eyes).
 *  3. Exact glTF 2.0 WebP PBR Packing (`packPbrGlb`, `subdiv: 0`) straight into
 *     `public/models-exp/spira-pbr/<id>.glb` (<10 MiB each!).
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packPbrGlb } from './spira-glb-pbr-pack.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
sharp.cache(false);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BLENDER_BIN = process.env.BLENDER_BIN ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const ARTIFACT_DIR = 'C:/Users/Antigravity2/.gemini/antigravity/brain/fd49bc42-d8fc-49d1-b0de-64f91413d3ce';
const SCULPT_DIR = join(ARTIFACT_DIR, 'scratch', 'sculpt-refs');
const OUT_DIR = join(ROOT, 'public', 'models-exp', 'spira-pbr');
const INDEX_PATH = join(ROOT, 'public', 'spira-pbr-index.json');

const JOBS = {
  'braskas-final-aeon': {
    mesh: join(SCULPT_DIR, 'bfa-sculpt.glb'),
    frontImg: join(SCULPT_DIR, 'bfa_proj_front.png'),
    backImg: join(SCULPT_DIR, 'bfa_proj_back.png'),
    archetype: 'bfa',
    outName: 'braskas-final-aeon.glb',
    normalScale: 1.25,
    emissiveStrength: 2.4,
    targetFaces: 32000,
  },
  yunalesca: {
    mesh: join(SCULPT_DIR, 'yunalesca-sculpt.glb'),
    frontImg: join(SCULPT_DIR, 'yunalesca_proj_front.png'),
    backImg: join(SCULPT_DIR, 'yunalesca_proj_back.png'),
    archetype: 'yunalesca',
    outName: 'yunalesca.glb',
    normalScale: 1.05,
    emissiveStrength: 3.2,
    targetFaces: 36000,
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

async function composeFrontBackAtlas(frontPath, backPath, outAtlasPath, halfSize = 1024) {
  const [fBuf, bBuf] = await Promise.all([
    sharp(frontPath).resize(halfSize, halfSize, { kernel: 'lanczos3' }).removeAlpha().toBuffer(),
    sharp(backPath).resize(halfSize, halfSize, { kernel: 'lanczos3' }).removeAlpha().toBuffer(),
  ]);
  await sharp({
    create: { width: halfSize * 2, height: halfSize, channels: 3, background: { r: 24, g: 24, b: 30 } },
  })
    .composite([
      { input: fBuf, left: 0, top: 0 },
      { input: bBuf, left: halfSize, top: 0 },
    ])
    .png()
    .toFile(outAtlasPath);
}

async function synthesizeSculptPbr(albedoPngPath, archetype, width = 2048, height = 1024) {
  // Subtle painterly-realistic clarity lift so porcelain skin, golden filigree & Jecht crest pop vividly
  const brightness = archetype === 'yunalesca' ? 1.12 : 1.14;
  const saturation = archetype === 'yunalesca' ? 1.08 : 1.10;
  const rgbRaw = await sharp(albedoPngPath)
    .resize(width, height, { kernel: 'lanczos3' })
    .modulate({ saturation, brightness })
    .sharpen({ sigma: 0.75, m1: 0.65, m2: 0.25 })
    .removeAlpha()
    .raw()
    .toBuffer();

  const total = width * height;
  const lum = new Float32Array(total);
  const lumU8 = Buffer.allocUnsafe(total);
  for (let i = 0; i < total; i++) {
    const l = (0.299 * rgbRaw[i * 3] + 0.587 * rgbRaw[i * 3 + 1] + 0.114 * rgbRaw[i * 3 + 2]) / 255;
    lum[i] = l;
    lumU8[i] = Math.round(clamp01(l) * 255);
  }

  const [medBuf, broadBuf] = await Promise.all([
    sharp(lumU8, { raw: { width, height, channels: 1 } }).blur(1.6).raw().toBuffer(),
    sharp(lumU8, { raw: { width, height, channels: 1 } }).blur(5.0).raw().toBuffer(),
  ]);

  const normalBuf = Buffer.allocUnsafe(total * 3);
  const ormBuf = Buffer.allocUnsafe(total * 3);
  const emiBuf = Buffer.allocUnsafe(total * 3);

  const sample = (arr, x, y, s255 = false) => {
    const cx = x < 0 ? 0 : x >= width ? width - 1 : x;
    const cy = y < 0 ? 0 : y >= height ? height - 1 : y;
    const v = arr[cy * width + cx];
    return s255 ? v / 255 : v;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const r = rgbRaw[idx * 3] / 255;
      const g = rgbRaw[idx * 3 + 1] / 255;
      const b = rgbRaw[idx * 3 + 2] / 255;
      const [h, s, v] = rgbToHsv(r, g, b);

      // Avoid cross-seam derivative right at the front/back midline (x === width/2)
      const dx1 = (sample(lum, x + 1, y) - sample(lum, x - 1, y)) * 1.05;
      const dy1 = (sample(lum, x, y + 1) - sample(lum, x, y - 1)) * 1.05;
      const dx2 = (sample(medBuf, x + 2, y, true) - sample(medBuf, x - 2, y, true)) * 1.35;
      const dy2 = (sample(medBuf, x, y + 2, true) - sample(medBuf, x, y - 2, true)) * 1.35;
      const gx = (dx1 + dx2) * 1.3;
      const gy = (dy1 + dy2) * 1.3;
      const invLen = 1 / Math.hypot(gx, gy, 1.0);
      normalBuf[idx * 3] = Math.round((-gx * invLen * 0.5 + 0.5) * 255);
      normalBuf[idx * 3 + 1] = Math.round((gy * invLen * 0.5 + 0.5) * 255);
      normalBuf[idx * 3 + 2] = Math.round((invLen * 0.5 + 0.5) * 255);

      const cavity = clamp01(1.0 - Math.max(0, broadBuf[idx] / 255 - lum[idx]) * 1.35);
      const ao = clamp01(0.68 + 0.32 * cavity);

      let rough = 0.54;
      let metal = 0.04;
      let er = 0;
      let eg = 0;
      let eb = 0;

      // Normalized local coordinates inside front half (uLocal in 0..1, vFromTop in 0..1)
      const isFront = x < width * 0.5;
      const uLocal = isFront ? x / (width * 0.5) : (x - width * 0.5) / (width * 0.5);
      const vTop = y / height;

      if (archetype === 'bfa') {
        // Blazing electric sapphire-blue Jecht chest crest!
        const isBlueCrest = h >= 190 && h <= 255 && s > 0.22 && v > 0.36;
        // Glowing white eyes inside face box (front only)
        const isGlowingEye = isFront && uLocal > 0.44 && uLocal < 0.56 && vTop > 0.16 && vTop < 0.23 && s < 0.22 && v > 0.72;
        // Glowing molten-amber gauntlet & waist cracks (high-sat bright orange/yellow)
        const isMagmaCrack = h >= 10 && h <= 52 && s > 0.56 && v > 0.52;
        // Tarnished gold armor trim & gauntlets
        const isGoldTrim = h >= 28 && h <= 54 && s > 0.24 && s <= 0.56 && v > 0.32 && v < 0.80;
        // Forged dark iron armor / boots / greaves (only lower/arm region, never face skin!)
        const isDarkIron = vTop > 0.32 && s < 0.18 && v > 0.12 && v < 0.44;
        // Ivory-brown fur shoulder mantle
        const isFur = h >= 22 && h <= 48 && s >= 0.12 && s <= 0.38 && v > 0.40 && vTop < 0.44;

        if (isBlueCrest) {
          metal = 0.22;
          rough = 0.16;
          const glow = clamp01((v - 0.30) * 1.9) * clamp01((s - 0.18) * 2.2);
          er = Math.min(1, r * 0.9 + 0.18) * glow;
          eg = Math.min(1, g * 1.0 + 0.28) * glow;
          eb = Math.min(1, b * 1.2 + 0.40) * glow;
        } else if (isGlowingEye) {
          metal = 0.0;
          rough = 0.1;
          er = 1.0;
          eg = 0.96;
          eb = 0.85;
        } else if (isMagmaCrack) {
          metal = 0.14;
          rough = 0.22;
          const glow = clamp01((v - 0.46) * 2.2);
          er = Math.min(1, r * 1.15) * glow;
          eg = Math.min(1, g * 0.9) * glow;
          eb = b * glow * 0.35;
        } else if (isGoldTrim) {
          metal = 0.72;
          rough = 0.28 + (1 - v) * 0.12;
        } else if (isDarkIron) {
          metal = 0.56;
          rough = 0.36 + (1 - v) * 0.14;
        } else if (isFur) {
          metal = 0.0;
          rough = 0.82;
        } else {
          // Muscular dark bronze scarred skin & face
          metal = 0.0;
          rough = 0.48;
        }
      } else {
        // Lady Yunalesca: blazing emerald-cyan Spiran wing runes, golden tiara/bodice filigree,
        // luminous pale porcelain skin (0% metal!), amethyst serpent braids, royal indigo silk robes
        const isEmeraldRune = h >= 122 && h <= 205 && s > 0.22 && v > 0.32;
        const isGoldenEye = isFront && uLocal > 0.45 && uLocal < 0.55 && vTop > 0.17 && vTop < 0.22 && h >= 22 && h <= 56 && s > 0.32 && v > 0.44;
        const isGoldFiligree = h >= 30 && h <= 58 && s > 0.28 && v > 0.32;
        const isPorcelainSkin = s < 0.20 && v > 0.36;
        const isIndigoSilk = h >= 218 && h <= 268 && s > 0.22 && v < 0.62;
        const isAmethystWingOrHair = h >= 255 && h <= 325 && s > 0.10;

        if (isEmeraldRune) {
          metal = 0.25;
          rough = 0.18;
          const glow = clamp01((v - 0.26) * 1.85) * clamp01((s - 0.18) * 2.1);
          er = Math.min(1, r * 0.65) * glow;
          eg = Math.min(1, g * 1.2 + 0.18) * glow;
          eb = Math.min(1, b * 1.1 + 0.14) * glow;
        } else if (isGoldenEye) {
          metal = 0.0;
          rough = 0.12;
          er = 1.0;
          eg = 0.78;
          eb = 0.22;
        } else if (isGoldFiligree) {
          metal = 0.78;
          rough = 0.24 + (1 - v) * 0.10;
        } else if (isPorcelainSkin) {
          metal = 0.0;
          rough = 0.44;
        } else if (isIndigoSilk) {
          metal = 0.04;
          rough = 0.60;
        } else if (isAmethystWingOrHair) {
          metal = 0.22;
          rough = 0.34;
        } else {
          metal = 0.05;
          rough = 0.48;
        }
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
    sharp(rgbRaw, { raw: { width, height, channels: 3 } }).webp({ quality: 93, effort: 5 }).toBuffer(),
    sharp(normalBuf, { raw: { width, height, channels: 3 } }).webp({ quality: 90, effort: 5 }).toBuffer(),
    sharp(ormBuf, { raw: { width, height, channels: 3 } }).webp({ quality: 88, effort: 5 }).toBuffer(),
    sharp(emiBuf, { raw: { width, height, channels: 3 } }).webp({ quality: 88, effort: 5 }).toBuffer(),
  ]);

  return { albedoWebpBuf, normalWebpBuf, ormWebpBuf, emissiveWebpBuf };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const requested = process.argv.slice(2);
  const ids = requested.length ? requested : Object.keys(JOBS);

  for (const id of ids) {
    const job = JOBS[id];
    if (!job) throw new Error(`Unknown sculpt id "${id}"`);
    const t0 = Date.now();
    const tmpGlb = join(SCULPT_DIR, `${id}-rigged-raw.glb`);
    const tmpAlbedo = join(SCULPT_DIR, `${id}-atlas-albedo.png`);
    const outGlb = join(OUT_DIR, job.outName);

    console.log(`\n=== [${id}] Composing Seamless 2048x1024 Front|Back Concept Atlas ===`);
    await composeFrontBackAtlas(job.frontImg, job.backImg, tmpAlbedo, 1024);

    console.log(`[${id}] Blender 5.2 Seamless Planar UV + Auto-Rig + Heroic FFX Battle Clips...`);
    const bRes = spawnSync(
      BLENDER_BIN,
      [
        '--background',
        '--python',
        join(ROOT, 'tools', 'spira-sculpt-bake-rig.py'),
        '--',
        '--mesh', job.mesh,
        '--front-img', job.frontImg,
        '--back-img', job.backImg,
        '--out-glb', tmpGlb,
        '--out-albedo', tmpAlbedo,
        '--archetype', job.archetype,
        '--target-faces', String(job.targetFaces),
        '--tex-size', '2048',
      ],
      { cwd: ROOT, stdio: 'inherit', encoding: 'utf8' },
    );
    if (bRes.status !== 0 || !existsSync(tmpGlb)) {
      throw new Error(`Blender sculpt-bake-rig failed for ${id}`);
    }

    console.log(`[${id}] Synthesizing 2048x1024 Painterly-Realistic PBR Normal + ORM + Emissive...`);
    const maps = await synthesizeSculptPbr(tmpAlbedo, job.archetype, 2048, 1024);

    console.log(`[${id}] Packing final 4-map WebP PBR rigged GLB -> ${outGlb}`);
    const packed = packPbrGlb({
      srcGlbPath: tmpGlb,
      outGlbPath: outGlb,
      ...maps,
      subdiv: 0,
      normalScale: job.normalScale,
      emissiveStrength: job.emissiveStrength,
    });
    console.log(`[${id}] DONE in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${(packed.bytes / 1048576).toFixed(2)} MiB (${packed.trisAfter} tris)`);
  }

  // Ensure spira-pbr-index.json stays up to date
  const index = [
    'seymour-flux.glb',
    'yunalesca.glb',
    'braskas-final-aeon.glb',
    'evrae.glb',
    'bahamut.glb',
    'anima.glb',
    'yu-pagoda.glb',
  ].filter((f) => existsSync(join(OUT_DIR, f)));
  writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2) + '\n', 'utf8');
  console.log('Updated spira-pbr-index.json:', index);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
