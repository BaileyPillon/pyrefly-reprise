#!/usr/bin/env node
/**
 * Authentic Square Enix FFX HD 3D Stage WebP Optimizer (`tools/spira-stage-optimize.mjs`).
 *
 * Converts every embedded PNG texture inside the retail-extracted FFX HD 3D stages
 * (`stage-gagazet`, `stage-fahrenheit`, `stage-dome`, `stage-dreams-end`, `stage-zkrn00`)
 * to crisp `EXT_texture_webp` (preserving alpha channels and all geometry/nodes/materials
 * 100% intact) so every authentic FFX HD 3D stage ships comfortably under Cloudflare's 25 MiB cap!
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
sharp.cache(false);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = 'C:/Users/Antigravity2/.gemini/antigravity/brain/fd49bc42-d8fc-49d1-b0de-64f91413d3ce/scratch/ffx-hd-raw';
const OUT_DIR = join(ROOT, 'public', 'models-exp', 'spira-stages');

const STAGES = [
  { id: 'stage-gagazet',    src: join(ROOT, 'public', 'models-exp', 'spira', 'stage-gagazet.glb'),    maxSide: 1024, quality: 86 },
  { id: 'stage-fahrenheit', src: join(ROOT, 'public', 'models-exp', 'evrae', 'stage.glb'),            maxSide: 1024, quality: 86 },
  { id: 'stage-dome',       src: join(ROOT, 'public', 'models-exp', 'spira', 'stage-dome.glb'),       maxSide: 1024, quality: 86 },
  { id: 'stage-dreams-end', src: join(ROOT, 'public', 'models-exp', 'spira', 'stage-dreams-end.glb'), maxSide: 1024, quality: 86 },
  { id: 'stage-zkrn00',     src: join(RAW_DIR, 'stage-zkrn00.glb'),                                   maxSide: 1024, quality: 86 },
];

const pad4 = (n) => (n + 3) & ~3;

async function optimizeStageGlb(srcPath, outPath, maxSide = 1024, quality = 86) {
  const srcBuf = readFileSync(srcPath);
  const jlen = srcBuf.readUInt32LE(12);
  const gltf = JSON.parse(srcBuf.subarray(20, 20 + jlen).toString('utf8'));
  const binOff = 20 + jlen;
  const binLen = srcBuf.readUInt32LE(binOff);
  const srcBin = srcBuf.subarray(binOff + 8, binOff + 8 + binLen);

  // Strip any stray local path strings from extras/generator
  if (gltf.asset) gltf.asset.generator = 'Echoes of Spira HD Stage Pack';
  if (gltf.scenes) {
    for (const s of gltf.scenes) {
      if (s.extras?.ffx?.source) s.extras = { ffx: { source: s.extras.ffx.source } };
      else delete s.extras;
    }
  }

  // Convert every embedded image to crisp WebP
  const oldImgViews = new Set();
  const newWebps = [];
  for (const img of gltf.images ?? []) {
    if (img.bufferView === undefined) {
      newWebps.push(null);
      continue;
    }
    oldImgViews.add(img.bufferView);
    const bv = gltf.bufferViews[img.bufferView];
    const off = bv.byteOffset || 0;
    const raw = srcBin.subarray(off, off + bv.byteLength);
    const meta = await sharp(raw).metadata();
    let pipe = sharp(raw);
    if ((meta.width ?? 0) > maxSide || (meta.height ?? 0) > maxSide) {
      pipe = pipe.resize(maxSide, maxSide, { fit: 'inside', kernel: 'lanczos3' });
    }
    const webp = await pipe.webp({ quality, effort: 5, alphaQuality: 92 }).toBuffer();
    newWebps.push(webp);
  }

  // Rebuild compact binary buffer keeping all non-image bufferViews + new WebP images
  const newViews = [];
  const viewRemap = new Map();
  const chunks = [];
  let cursor = 0;

  const pushChunk = (buf, target, byteStride) => {
    const byteOffset = cursor;
    chunks.push(buf);
    const pad = pad4(buf.length) - buf.length;
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    cursor += pad4(buf.length);
    const bv = { buffer: 0, byteOffset, byteLength: buf.length };
    if (target !== undefined) bv.target = target;
    if (byteStride !== undefined) bv.byteStride = byteStride;
    newViews.push(bv);
    return newViews.length - 1;
  };

  for (let i = 0; i < (gltf.bufferViews ?? []).length; i++) {
    if (oldImgViews.has(i)) continue;
    const oldBv = gltf.bufferViews[i];
    const off = oldBv.byteOffset || 0;
    const raw = srcBin.subarray(off, off + oldBv.byteLength);
    viewRemap.set(i, pushChunk(raw, oldBv.target, oldBv.byteStride));
  }

  for (const acc of gltf.accessors ?? []) {
    if (acc.bufferView !== undefined) acc.bufferView = viewRemap.get(acc.bufferView);
    if (acc.sparse) {
      if (acc.sparse.indices?.bufferView !== undefined) acc.sparse.indices.bufferView = viewRemap.get(acc.sparse.indices.bufferView);
      if (acc.sparse.values?.bufferView !== undefined) acc.sparse.values.bufferView = viewRemap.get(acc.sparse.values.bufferView);
    }
  }

  for (let i = 0; i < (gltf.images ?? []).length; i++) {
    const webp = newWebps[i];
    if (!webp) continue;
    gltf.images[i].mimeType = 'image/webp';
    gltf.images[i].bufferView = pushChunk(webp);
  }

  for (const tex of gltf.textures ?? []) {
    if (tex.source !== undefined) {
      const srcIdx = tex.source;
      delete tex.source;
      tex.extensions = { ...(tex.extensions ?? {}), EXT_texture_webp: { source: srcIdx } };
    }
  }

  const exts = new Set(gltf.extensionsUsed ?? []);
  exts.add('EXT_texture_webp');
  gltf.extensionsUsed = [...exts];
  gltf.bufferViews = newViews;
  gltf.buffers = [{ byteLength: cursor }];

  const finalBin = Buffer.concat(chunks);
  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jPad = pad4(jsonBuf.length) - jsonBuf.length;
  if (jPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + finalBin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jChunk = Buffer.alloc(8);
  jChunk.writeUInt32LE(jsonBuf.length, 0);
  jChunk.writeUInt32LE(0x4e4f534a, 4);

  const bChunk = Buffer.alloc(8);
  bChunk.writeUInt32LE(finalBin.length, 0);
  bChunk.writeUInt32LE(0x004e4942, 4);

  writeFileSync(outPath, Buffer.concat([header, jChunk, jsonBuf, bChunk, finalBin]));
  return { before: srcBuf.length, after: totalLen, images: (gltf.images ?? []).length };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const st of STAGES) {
    if (!existsSync(st.src)) {
      console.warn(`[stage-opt] MISSING ${st.src}`);
      continue;
    }
    const outPath = join(OUT_DIR, `${st.id}.glb`);
    const r = await optimizeStageGlb(st.src, outPath, st.maxSide, st.quality);
    console.log(
      `[stage-opt] ${st.id.padEnd(18)} ${(r.before / 1048576).toFixed(2)} MiB -> ${(r.after / 1048576).toFixed(2)} MiB (${r.images} WebP textures)`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
