#!/usr/bin/env node
/**
 * Authentic Square Enix FFX HD Remaster Pipeline (`tools/spira-hd-remaster.mjs`).
 *
 * Replaces ALL AI-slop character/boss models with authentic Square Enix FFX HD Remaster
 * geometry & animations, cleanly enhanced on RTX 5070 Ti:
 *  1. Extracts embedded diffuse atlas from each FFX HD GLB.
 *  2. Runs CUDA fp16 RealESRGAN_x4plus 4x super-resolution (faithful anime-realistic colors,
 *     zero deep-fried contrast or garish saturation!).
 *  3. Synthesizes CLEAN, RESTRAINED PBR maps (gentle micro-normal `normalScale: 0.55`,
 *     high-floor AO `0.80..1.00` so faces NEVER turn charcoal, natural matte skin & cloth,
 *     crisp metallic blades/armor trim, selective true emissive glow only!).
 *  4. Packs via skeleton-preserving Curved Phong 1:4 subdivision (`packPbrGlb`) into:
 *     - `public/models-exp/spira-hd/` (all 7 FFX HD Party Heroes + 7 Weapons + 4 Aeons)
 *     - `public/models-exp/spira-pbr/` (authentic FFX HD Braska's Final Aeon, Lady Yunalesca,
 *       Seymour Flux, Evrae, Bahamut, Anima, Yu Pagoda — 100% purging AI-sculpted bosses!)
 */

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packPbrGlb } from './spira-glb-pbr-pack.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
sharp.cache(false);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PYTHON_CUDA = 'D:/Tools/ComfyUI/python_embeded/python.exe';
const UPSCALE_PY = join(ROOT, 'tools', 'spira-upscale-cuda.py');
const RAW_DIR = 'C:/Users/Antigravity2/.gemini/antigravity/brain/fd49bc42-d8fc-49d1-b0de-64f91413d3ce/scratch/ffx-hd-raw';
const TMP_DIR = 'C:/Users/Antigravity2/.gemini/antigravity/brain/fd49bc42-d8fc-49d1-b0de-64f91413d3ce/scratch/ffx-hd-tmp';
const HD_OUT = join(ROOT, 'public', 'models-exp', 'spira-hd');
const PBR_OUT = join(ROOT, 'public', 'models-exp', 'spira-pbr');

const HERO_JOBS = [
  { id: 'tidus',   src: join(RAW_DIR, 'tidus.glb'),   out: join(HD_OUT, 'tidus.glb'),   size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.45 },
  { id: 'yuna',    src: join(RAW_DIR, 'yuna.glb'),    out: join(HD_OUT, 'yuna.glb'),    size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.42 },
  { id: 'auron',   src: join(RAW_DIR, 'auron.glb'),   out: join(HD_OUT, 'auron.glb'),   size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.48 },
  { id: 'kimahri', src: join(RAW_DIR, 'kimahri.glb'), out: join(HD_OUT, 'kimahri.glb'), size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.55 },
  { id: 'wakka',   src: join(RAW_DIR, 'wakka.glb'),   out: join(HD_OUT, 'wakka.glb'),   size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.45 },
  { id: 'lulu',    src: join(RAW_DIR, 'lulu.glb'),    out: join(HD_OUT, 'lulu.glb'),    size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.48 },
  { id: 'rikku',   src: join(RAW_DIR, 'rikku.glb'),   out: join(HD_OUT, 'rikku.glb'),   size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.42 },
  // Weapons (sharp 1024 WebP PBR, crisp steel/gold/water-crystal specular!)
  { id: 'tidus-weapon',   src: join(RAW_DIR, 'tidus-weapon.glb'),   out: join(HD_OUT, 'tidus-weapon.glb'),   size: 1024, subdiv: 0, recipe: 'brotherhood', normalScale: 0.65 },
  { id: 'yuna-weapon',    src: join(RAW_DIR, 'yuna-weapon.glb'),    out: join(HD_OUT, 'yuna-weapon.glb'),    size: 1024, subdiv: 0, recipe: 'weapon', normalScale: 0.60 },
  { id: 'auron-weapon',   src: join(RAW_DIR, 'auron-weapon.glb'),   out: join(HD_OUT, 'auron-weapon.glb'),   size: 1024, subdiv: 0, recipe: 'weapon', normalScale: 0.60 },
  { id: 'kimahri-weapon', src: join(RAW_DIR, 'kimahri-weapon.glb'), out: join(HD_OUT, 'kimahri-weapon.glb'), size: 1024, subdiv: 0, recipe: 'weapon', normalScale: 0.60 },
  { id: 'wakka-weapon',   src: join(RAW_DIR, 'wakka-weapon.glb'),   out: join(HD_OUT, 'wakka-weapon.glb'),   size: 1024, subdiv: 0, recipe: 'weapon', normalScale: 0.55 },
  { id: 'lulu-weapon',    src: join(RAW_DIR, 'lulu-weapon.glb'),    out: join(HD_OUT, 'lulu-weapon.glb'),    size: 1024, subdiv: 0, recipe: 'hero',   normalScale: 0.45 },
  { id: 'rikku-weapon',   src: join(RAW_DIR, 'rikku-weapon.glb'),   out: join(HD_OUT, 'rikku-weapon.glb'),   size: 1024, subdiv: 0, recipe: 'weapon', normalScale: 0.60 },
  // 4 FFX HD Aeons
  { id: 'valefor', src: join(RAW_DIR, 'valefor.glb'), out: join(HD_OUT, 'valefor.glb'), size: 2048, subdiv: 1, recipe: 'boss', normalScale: 0.60 },
  { id: 'ifrit',   src: join(RAW_DIR, 'ifrit.glb'),   out: join(HD_OUT, 'ifrit.glb'),   size: 2048, subdiv: 1, recipe: 'boss', normalScale: 0.65 },
  { id: 'ixion',   src: join(RAW_DIR, 'ixion.glb'),   out: join(HD_OUT, 'ixion.glb'),   size: 2048, subdiv: 1, recipe: 'boss', normalScale: 0.62 },
  { id: 'shiva',   src: join(RAW_DIR, 'shiva.glb'),   out: join(HD_OUT, 'shiva.glb'),   size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.50 },
  // Lake Macalania Authentic FFX HD Foes (Wendigo m212 & Guado Guardian m213)
  { id: 'wendigo',        src: join(RAW_DIR, 'wendigo.glb'),        out: join(HD_OUT, 'wendigo.glb'),        size: 2048, subdiv: 1, recipe: 'boss', normalScale: 0.62 },
  { id: 'guado-guardian', src: join(RAW_DIR, 'guado-guardian.glb'), out: join(HD_OUT, 'guado-guardian.glb'), size: 2048, subdiv: 1, recipe: 'hero', normalScale: 0.52 },
];

// Authentic Square Enix FFX HD Bosses (100% replacing the AI-slop Viking BFA & Medusa Yunalesca!)
const BOSS_JOBS = [
  { id: 'braskas-final-aeon', src: join(ROOT, 'public', 'models-exp', 'spira', 'bfa.glb'),          out: join(PBR_OUT, 'braskas-final-aeon.glb'), size: 2048, subdiv: 1, recipe: 'bfa',       normalScale: 0.68 },
  { id: 'yunalesca',          src: join(ROOT, 'public', 'models-exp', 'spira', 'yunalesca.glb'),    out: join(PBR_OUT, 'yunalesca.glb'),          size: 2048, subdiv: 1, recipe: 'yunalesca', normalScale: 0.52 },
  { id: 'seymour-flux',       src: join(ROOT, 'public', 'models-exp', 'spira', 'seymour-flux.glb'), out: join(PBR_OUT, 'seymour-flux.glb'),       size: 2048, subdiv: 1, recipe: 'boss',      normalScale: 0.64 },
  { id: 'evrae',              src: join(ROOT, 'public', 'models-exp', 'evrae', 'evrae-anims.glb'),  out: join(PBR_OUT, 'evrae.glb'),              size: 2048, subdiv: 1, recipe: 'evrae',     normalScale: 0.68 },
  { id: 'bahamut',            src: join(ROOT, 'public', 'models-exp', 'spira', 'bahamut-ffx.glb'),  out: join(PBR_OUT, 'bahamut.glb'),            size: 2048, subdiv: 1, recipe: 'boss',      normalScale: 0.65 },
  { id: 'anima',              src: join(ROOT, 'public', 'models-exp', 'spira', 'anima-ffx.glb'),    out: join(PBR_OUT, 'anima.glb'),              size: 2048, subdiv: 1, recipe: 'boss',      normalScale: 0.65 },
  { id: 'yu-pagoda',          src: join(ROOT, 'public', 'models-exp', 'spira', 'pagoda-l.glb'),     out: join(PBR_OUT, 'yu-pagoda.glb'),          size: 1024, subdiv: 0, recipe: 'pagoda',    normalScale: 0.72 },
];

function extractFirstImage(glbPath, outPng) {
  const buf = readFileSync(glbPath);
  const jlen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
  const binOff = 20 + jlen;
  const binLen = buf.readUInt32LE(binOff);
  const bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
  const img = gltf.images?.[0];
  if (!img || img.bufferView === undefined) return false;
  const bv = gltf.bufferViews[img.bufferView];
  const off = bv.byteOffset || 0;
  writeFileSync(outPng, bin.subarray(off, off + bv.byteLength));
  return true;
}

function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h * 360, max > 1e-5 ? d / max : 0, max];
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

async function buildCleanPbrMaps(upPng, alphaPng, recipe, size) {
  // Faithful Square Enix color: NO garish oversaturation, NO harsh USM halos!
  const rgbRaw = await sharp(upPng)
    .resize(size, size, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const alphaRaw = await sharp(alphaPng)
    .ensureAlpha()
    .extractChannel(3)
    .resize(size, size, { kernel: 'lanczos3' })
    .raw()
    .toBuffer();

  const rgbaRaw = Buffer.allocUnsafe(size * size * 4);
  const lum = new Float32Array(size * size);
  const lumU8 = Buffer.allocUnsafe(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = rgbRaw[i * 3], g = rgbRaw[i * 3 + 1], b = rgbRaw[i * 3 + 2];
    rgbaRaw[i * 4] = r;
    rgbaRaw[i * 4 + 1] = g;
    rgbaRaw[i * 4 + 2] = b;
    rgbaRaw[i * 4 + 3] = alphaRaw[i];
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    lum[i] = l;
    lumU8[i] = Math.round(clamp01(l) * 255);
  }

  const [medBuf, broadBuf] = await Promise.all([
    sharp(lumU8, { raw: { width: size, height: size, channels: 1 } }).blur(1.4).raw().toBuffer(),
    sharp(lumU8, { raw: { width: size, height: size, channels: 1 } }).blur(4.5).raw().toBuffer(),
  ]);

  const normalBuf = Buffer.allocUnsafe(size * size * 3);
  const ormBuf = Buffer.allocUnsafe(size * size * 3);
  const emiBuf = Buffer.allocUnsafe(size * size * 3);

  const sample = (arr, x, y, s255 = false) => {
    const cx = x < 0 ? 0 : x >= size ? size - 1 : x;
    const cy = y < 0 ? 0 : y >= size ? size - 1 : y;
    const v = arr[cy * size + cx];
    return s255 ? v / 255 : v;
  };

  const normGain = recipe === 'hero' ? 0.72 : recipe === 'weapon' || recipe === 'brotherhood' ? 0.95 : 0.88;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const r = rgbRaw[idx * 3] / 255;
      const g = rgbRaw[idx * 3 + 1] / 255;
      const b = rgbRaw[idx * 3 + 2] / 255;
      const [h, s, v] = rgbToHsv(r, g, b);

      const dx1 = (sample(lum, x + 1, y) - sample(lum, x - 1, y)) * 0.85;
      const dy1 = (sample(lum, x, y + 1) - sample(lum, x, y - 1)) * 0.85;
      const dx2 = (sample(medBuf, x + 2, y, true) - sample(medBuf, x - 2, y, true)) * 0.95;
      const dy2 = (sample(medBuf, x, y + 2, true) - sample(medBuf, x, y - 2, true)) * 0.95;
      const gx = (dx1 + dx2) * normGain;
      const gy = (dy1 + dy2) * normGain;
      const invLen = 1 / Math.hypot(gx, gy, 1.0);
      normalBuf[idx * 3] = Math.round((-gx * invLen * 0.5 + 0.5) * 255);
      normalBuf[idx * 3 + 1] = Math.round((gy * invLen * 0.5 + 0.5) * 255);
      normalBuf[idx * 3 + 2] = Math.round((invLen * 0.5 + 0.5) * 255);

      // Clean high-floor AO (0.80..1.00) so faces/skin NEVER darken to charcoal!
      const cavity = clamp01(1.0 - Math.max(0, broadBuf[idx] / 255 - lum[idx]) * 1.05);
      const ao = clamp01(0.80 + 0.20 * cavity);

      let rough = 0.66;
      let metal = 0.04;
      let er = 0, eg = 0, eb = 0;

      if (recipe === 'brotherhood') {
        const isAquaBlade = h >= 175 && h <= 240 && s > 0.28 && v > 0.35;
        if (isAquaBlade) {
          metal = 0.25; rough = 0.16;
          const gl = clamp01((v - 0.30) * 1.4);
          er = r * gl * 0.45; eg = g * gl * 0.85; eb = Math.min(1, b * gl * 1.15);
        } else {
          metal = 0.72; rough = 0.28;
        }
      } else if (recipe === 'weapon') {
        metal = s < 0.28 || (h >= 28 && h <= 56) ? 0.76 : 0.22;
        rough = metal > 0.5 ? 0.26 : 0.46;
      } else if (recipe === 'hero' || recipe === 'yunalesca') {
        // Authentic Square Enix anime-realistic shading: matte skin/hair/cloth, subtle specular gold/steel trims only
        const isSkin = h >= 8 && h <= 42 && s >= 0.08 && s <= 0.48 && v > 0.45;
        const isGoldOrBuckle = h >= 32 && h <= 54 && s > 0.38 && v > 0.48 && v < 0.88;
        if (isSkin) {
          metal = 0.0; rough = 0.62;
        } else if (isGoldOrBuckle) {
          metal = 0.55; rough = 0.32;
        } else {
          metal = 0.04; rough = 0.70;
        }
      } else if (recipe === 'bfa') {
        // Authentic FFX HD Braska's Final Aeon: carved bronze/crimson/gold Spiran armor + subtle glowing chest/sword accents
        const isGold = h >= 28 && h <= 56 && s > 0.30 && v > 0.36;
        const isGlow = h >= 18 && h <= 52 && s > 0.68 && v > 0.68;
        if (isGlow) {
          metal = 0.2; rough = 0.22;
          er = r * 0.75; eg = g * 0.55; eb = b * 0.2;
        } else if (isGold) {
          metal = 0.62; rough = 0.34;
        } else {
          metal = 0.12; rough = 0.58;
        }
      } else if (recipe === 'evrae') {
        const isIridescentWing = (h >= 255 || h <= 15) && s > 0.25 && v > 0.35;
        const isSteel = s < 0.22 && v > 0.36;
        if (isIridescentWing) { metal = 0.18; rough = 0.34; }
        else if (isSteel) { metal = 0.68; rough = 0.30; }
        else { metal = 0.10; rough = 0.52; }
      } else if (recipe === 'pagoda') {
        const isGlyph = h >= 100 && h <= 190 && s > 0.32 && v > 0.44;
        if (isGlyph) {
          metal = 0.2; rough = 0.24;
          er = r * 0.35; eg = g * 0.85; eb = b * 0.70;
        } else {
          metal = 0.42; rough = 0.52;
        }
      } else {
        const isGold = h >= 28 && h <= 56 && s > 0.30 && v > 0.36;
        const isMetal = s < 0.22 && v > 0.35 && v < 0.82;
        if (isGold) { metal = 0.62; rough = 0.32; }
        else if (isMetal) { metal = 0.52; rough = 0.38; }
        else { metal = 0.06; rough = 0.62; }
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
    sharp(rgbaRaw, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 92, alphaQuality: 96, effort: 5 }).toBuffer(),
    sharp(normalBuf, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88, effort: 5 }).toBuffer(),
    sharp(ormBuf, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88, effort: 5 }).toBuffer(),
    sharp(emiBuf, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 86, effort: 5 }).toBuffer(),
  ]);
  return { albedoWebpBuf, normalWebpBuf, ormWebpBuf, emissiveWebpBuf };
}

async function main() {
  mkdirSync(TMP_DIR, { recursive: true });
  mkdirSync(HD_OUT, { recursive: true });
  mkdirSync(PBR_OUT, { recursive: true });

  const requested = process.argv.slice(2);
  const allJobs = [...HERO_JOBS, ...BOSS_JOBS];
  const jobs = requested.length ? allJobs.filter((j) => requested.includes(j.id)) : allJobs;

  // Step 1: Extract every source PNG atlas & batch-upscale all via RTX 5070 Ti CUDA Real-ESRGAN in ONE fast GPU load!
  const pairArgs = [];
  const jobMeta = [];
  for (const job of jobs) {
    if (!existsSync(job.src)) {
      console.warn(`[hd-remaster] SKIP missing ${job.src}`);
      continue;
    }
    const rawPng = join(TMP_DIR, `${job.id}-raw.png`);
    const upPng = join(TMP_DIR, `${job.id}-up.png`);
    if (!extractFirstImage(job.src, rawPng)) {
      console.warn(`[hd-remaster] SKIP no embedded image in ${job.src}`);
      continue;
    }
    if (!existsSync(upPng)) {
      pairArgs.push(`${rawPng}=${upPng}`);
    }
    jobMeta.push({ job, rawPng, upPng });
  }

  if (pairArgs.length > 0) {
    console.log(`[hd-remaster] Running RTX 5070 Ti CUDA RealESRGAN_x4plus on ${pairArgs.length} FFX HD atlases...`);
    const res = spawnSync(PYTHON_CUDA, [UPSCALE_PY, ...pairArgs], { cwd: ROOT, stdio: 'inherit', encoding: 'utf8' });
    if (res.status !== 0) throw new Error('CUDA Real-ESRGAN batch failed');
  }

  // Step 2: Synthesize clean Square Enix PBR maps & pack with curved Phong subdivision (preserving 100% of FFX animations!)
  for (const { job, rawPng, upPng } of jobMeta) {
    const t0 = Date.now();
    const maps = await buildCleanPbrMaps(upPng, rawPng, job.recipe, job.size);
    const packed = packPbrGlb({
      srcGlbPath: job.src,
      outGlbPath: job.out,
      ...maps,
      subdiv: job.subdiv,
      normalScale: job.normalScale,
      emissiveStrength: 1.25,
    });
    console.log(
      `[hd-remaster] ${job.id.padEnd(20)} ${(packed.bytes / 1048576).toFixed(2)} MiB (${packed.trisBefore} -> ${packed.trisAfter} tris, ${((Date.now() - t0) / 1000).toFixed(1)}s)`,
    );
  }

  // Copy weapons.json into public/models-exp/spira-hd/
  const srcWeapons = join(RAW_DIR, 'weapons.json');
  if (existsSync(srcWeapons)) {
    copyFileSync(srcWeapons, join(HD_OUT, 'weapons.json'));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
