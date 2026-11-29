#!/usr/bin/env node
/**
 * The identity of a build, and proof that the live site serves exactly it.
 *
 * Matching the JavaScript bundle's file name says nothing about the painted
 * art and the audio, which ship separately (public/art is not even in git).
 * So a build's identity is a manifest of EVERY shipped file: path, bytes and
 * sha256, plus one `artifactHash` over the whole list. The deploy publishes
 * the manifest beside the game as `artifact-manifest.json`; live verification
 * (critic check CHK-017) downloads files from the real URL and compares their
 * bytes. An HTTP 200 proves nothing; identical bytes to a candidate whose
 * media decoded (CHK-019) proves the player gets a working file.
 *
 *   node tools/artifact-manifest.mjs build --dir dist-release [--out <file>] [--no-decode]
 *   node tools/artifact-manifest.mjs diff <previous.json> <next.json>
 *   node tools/artifact-manifest.mjs verify-live --manifest <file> [--url <base url>]
 *        [--changed-from <previous.json>] [--sample 40] [--full] [--out <report.json>]
 *        (--url defaults to the live address, LIVE_URL of tools/deploy-host.mjs: https://echoesofspira.com/;
 *        name the old GitHub Pages address, HOSTS.github.liveUrl, to verify a legacy deploy.)
 *   node tools/artifact-manifest.mjs rehash <stored manifest.json>
 *
 * `artifactHash` leaves out the manifest itself and the deploy-only markers
 * (DEPLOY_ONLY_FILES: exactly `.nojekyll` at the root), which the deploy adds
 * for GitHub Pages; every real file counts, and verification still compares
 * every listed file, the marker included, except the host-read files
 * (HOST_READ_FILES: `_headers`, which Cloudflare reads and never serves).
 *
 * The page is checked twice (release 39, D-418). A fetch with a generic `Accept` must
 * equal the artifact's index.html. A fetch with a browser's `Accept` must equal it too,
 * once the ONE script Cloudflare Web Analytics adds for browsers (and the line feed it
 * writes after it) is cut out: nothing else may differ. See BROWSER_ACCEPT.
 *
 * Results are PASS, FAIL or UNVERIFIED. Anything that could not be checked is
 * UNVERIFIED, never PASS: a live site with no manifest, a file that would not
 * download, audio with no decoder available.
 */

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { LIVE_URL } from './deploy-host.mjs';
import { hasSourceMapReference, isSourceMapFile } from './dist-filter.mjs';

export const MANIFEST_NAME = 'artifact-manifest.json';
const IMAGE = new Set(['.png', '.webp', '.jpg', '.jpeg']);
const AUDIO = new Set(['.mp3', '.ogg', '.wav']);
const SOURCE_TEXT = new Set(['.js', '.mjs', '.css', '.html']);
const TYPE_FAMILY = {
  '.html': 'text/html', '.js': 'javascript', '.css': 'text/css', '.json': 'json', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp3': 'audio/', '.ogg': 'audio/', '.wav': 'audio/', '.woff2': 'font', '.woff': 'font', '.svg': 'image/svg',
};
const FFPROBE = process.env.PYREFLY_FFPROBE ?? 'D:/Tools/FFmpeg/ffmpeg-9.0.1-full_build-shared/bin/ffprobe.exe';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function walk(dir, root = dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).replace(/\\/g, '/'));
  }
  return out;
}

/**
 * Deploy-only markers: files the deploy adds for the host, not part of the
 * build. `.nojekyll` (empty, site root only) tells GitHub Pages to serve every
 * path as is. They stay in the manifest's `files` and live verification still
 * downloads and compares them, but `artifactHash` leaves them out, so a
 * candidate reviewed from `dist-gate/` and the same build deployed hash the
 * same (2026-09-29). Exactly these root paths, nothing else.
 */
export const DEPLOY_ONLY_FILES = Object.freeze(['.nojekyll']);

/**
 * Root files a Cloudflare Workers upload reads as configuration and never serves. Only `_headers` is allowed, and
 * `tools/deploy-host.mjs` vets its content before an upload. It is part of the artifact (listed, hashed, counted in
 * `artifactHash`), but no address serves it, so live verification does not download it (it would answer 404, or with
 * the page). Exactly these root paths.
 */
export const HOST_READ_FILES = Object.freeze(['_headers']);

/**
 * What a browser sends for a page. Cloudflare Web Analytics (the automatic setup, kept on for echoesofspira.com, D-418)
 * adds ONE script to every HTML response whose `Accept` names text/html, and none to a generic `Accept`, so the live
 * check asks the page both ways. On 2026-10-04 the page was 3,939 bytes for a browser against the artifact's 3,572: the
 * element below, 366 bytes, and one line feed, written right before `</body>`:
 *   <script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/v<hash>" integrity="sha512-..."
 *    data-cf-beacon='{"version":"...","token":"...","r":1,"spa":2}' crossorigin="anonymous"></script>
 */
export const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const BEACON_SRC = /^https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js(?:\/v[0-9a-f]+)?$/;
const BEACON_ATTRIBUTES = new Set(['type', 'src', 'integrity', 'crossorigin', 'defer', 'async', 'nonce', 'data-cf-beacon']);
const SCRIPT_ELEMENT = /<script((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*><\/script>/gi;
const ATTRIBUTE = /\s+([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/**
 * Cloudflare Bot Fight Mode / JS Detections inline `<script>` injected at the edge right before `</body>` on
 * custom-domain HTML responses (observed live on echoesofspira.com): creates a hidden 1x1 iframe that loads
 * `/cdn-cgi/challenge-platform/scripts/jsd/main.js` with `window.__CF$cv$params`. Strictly matched with no
 * script attributes and exact Cloudflare IIFE markers so no arbitrary inline script is ever accepted.
 */
const CF_JSD_SCRIPT =
  /<script>\(function\(\)\{function c\(\)\{var b=a\.contentDocument\|\|\(a\.contentWindow&&a\.contentWindow\.document\);if\(b\)\{var d=b\.createElement\('script'\);d\.innerHTML="window\.__CF\$cv\$params=\{r:'[0-9a-f]+',t:'[A-Za-z0-9+/=]+'\};[^"]*\/cdn-cgi\/challenge-platform\/scripts\/jsd\/main\.js(?:\?ray=[0-9a-f]+)?[^"]*";b\.getElementsByTagName\('head'\)\[0\]\.appendChild\(d\)\}\}if\(document\.body\)\{var a=document\.createElement\('iframe'\);[^<]*document\.body\.appendChild\(a\);[^<]*\}\}\)\(\);<\/script>(?=(?:\s*<script\b[^>]*beacon\.min\.js[^>]*><\/script>)?\s*<\/body>)/g;

/**
 * Cut Cloudflare's Bot Fight Mode / JS Detections inline script out of a page when present exactly once right
 * before `</body>`. Returns `{ jsdCount, jsdBytes, bytes }`; any other inline script or a second match is untouched.
 */
export function withoutCloudflareJsd(page) {
  const bytes = Buffer.from(page);
  const text = bytes.toString('latin1');
  const hits = [...text.matchAll(CF_JSD_SCRIPT)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  if (hits.length !== 1) return { jsdCount: hits.length, jsdBytes: 0, bytes };
  const { start, end } = hits[0];
  return { jsdCount: 1, jsdBytes: end - start, bytes: Buffer.concat([bytes.subarray(0, start), bytes.subarray(end)]) };
}

/** Is this the attribute text of Cloudflare's beacon: its own host and path as `src`, a `data-cf-beacon`, and no attribute it does not use? */
function isBeaconScript(attributeText) {
  const attributes = new Map();
  for (const m of attributeText.matchAll(ATTRIBUTE)) {
    const name = m[1].toLowerCase();
    if (!BEACON_ATTRIBUTES.has(name) || attributes.has(name)) return false;
    attributes.set(name, m[2] ?? m[3] ?? m[4] ?? '');
  }
  return BEACON_SRC.test(attributes.get('src') ?? '') && attributes.has('data-cf-beacon');
}

/**
 * Cut Cloudflare's beacon out of a page, and nothing else. Returns how many beacon elements the page has and, only when
 * there is exactly one, the byte strings that may equal the artifact's page: the page without the element and the one line
 * feed Cloudflare writes after it (what it does), then without the element alone. Any other script, a beacon from another
 * host, a second beacon or an element with an attribute Cloudflare does not use is not removed.
 */
export function withoutCloudflareBeacon(page) {
  const bytes = Buffer.from(page);
  const text = bytes.toString('latin1'); // one char per byte: offsets in the text are offsets in the bytes
  const hits = [...text.matchAll(SCRIPT_ELEMENT)].filter((m) => isBeaconScript(m[1])).map((m) => ({ start: m.index, end: m.index + m[0].length }));
  if (hits.length !== 1) return { beacons: hits.length, beaconBytes: 0, variants: [] };
  const { start, end } = hits[0];
  const cut = (to) => Buffer.concat([bytes.subarray(0, start), bytes.subarray(to)]);
  const variants = text[end] === '\n' ? [{ bytes: cut(end + 1), lineFeed: true }, { bytes: cut(end), lineFeed: false }] : [{ bytes: cut(end), lineFeed: false }];
  return { beacons: 1, beaconBytes: end - start, variants };
}

const hashLines = (files, keep) => sha256(Object.keys(files).filter(keep).sort().map((p) => `${p}\t${files[p].sha256}\n`).join(''));

/** One hash over the sorted `path<TAB>sha256` lines; the manifest file itself and the deploy-only markers are left out. */
export function artifactHashOf(files) {
  return hashLines(files, (p) => p !== MANIFEST_NAME && !DEPLOY_ONLY_FILES.includes(p));
}

/** The rule before 2026-09-29, which counted `.nojekyll`: kept only to recognise hashes that older deploys recorded. */
export function legacyArtifactHashOf(files) {
  return hashLines(files, (p) => p !== MANIFEST_NAME);
}

/**
 * Every hash that names this manifest's file set: the current rule first, then
 * the legacy one when it differs. They differ only by the deploy-only markers,
 * so a report or a marker recorded under either rule names the same build.
 */
export function artifactHashAliases(manifest) {
  const files = manifest?.files;
  if (!files || typeof files !== 'object') return [];
  return [...new Set([artifactHashOf(files), legacyArtifactHashOf(files)])];
}

/** A rig's rim mask in a build (`tools/rig/rig-tiers.mjs`, `src/data/art/rigTypes.ts` `RigPart.rim`). */
const RIG_RIM_MASK = /^art\/rigs\/[^/]+\/(?:1x\/)?[^/]+\.rim\.(?:png|webp)$/;

/** Does this media file decode, and is it something other than a blank frame? */
async function decodeStatus(path, ext) {
  if (IMAGE.has(ext)) {
    try {
      const sharp = (await import('sharp')).default;
      const stats = await sharp(path).stats();
      // Alpha counts (2026-10-03): an alpha MASK is one RGB value whose shape lives in the alpha channel
      // (the living-portrait eye windows), so it is blank only when every channel it has, alpha included, is flat.
      const blank = stats.channels.every((c) => c.max === c.min);
      return blank ? 'blank' : 'ok';
    } catch {
      return 'failed';
    }
  }
  if (AUDIO.has(ext)) {
    if (!existsSync(FFPROBE)) return 'UNVERIFIED';
    const r = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], { encoding: 'utf8' });
    const seconds = Number.parseFloat(r.stdout);
    return r.status === 0 && Number.isFinite(seconds) && seconds > 0 ? 'ok' : 'failed';
  }
  return undefined;
}

/** Hash (and by default decode-check) every file under `dir`. */
export async function buildManifest(dir, { decode = true } = {}) {
  const root = resolve(dir);
  const files = {};
  const problems = [];
  for (const rel of walk(root).sort()) {
    if (rel === MANIFEST_NAME) continue;
    const full = join(root, rel);
    const buf = readFileSync(full);
    const entry = { sha256: sha256(buf), bytes: buf.length };
    if (buf.length === 0 && rel !== '.nojekyll') problems.push(`${rel}: empty file`);
    // PR-0328, D-335: no source map ships, and no code points at one.
    if (isSourceMapFile(rel)) problems.push(`${rel}: a source map must not ship`);
    else if (SOURCE_TEXT.has(extname(rel).toLowerCase()) && hasSourceMapReference(buf.toString('latin1'))) problems.push(`${rel}: points at a source map, and none ships`);
    if (decode) {
      let status = await decodeStatus(full, extname(rel).toLowerCase());
      // A rig's rim mask (`art/rigs/<subject>/[1x/]<part>.rim.png|webp`, an 8-bit grey: white along the painting's own outline, black along a cut between two parts) is one flat value when a
      // part's every edge is a cut or every edge is the outline; that is a mask that says so, not a blank picture. It must still decode.
      if (status === 'blank' && RIG_RIM_MASK.test(rel)) status = 'ok';
      if (status) entry.decode = status;
      if (status === 'failed' || status === 'blank') problems.push(`${rel}: ${status === 'blank' ? 'decodes to a single flat colour' : 'does not decode'}`);
    }
    files[rel] = entry;
  }
  const audioUnverified = Object.values(files).filter((f) => f.decode === 'UNVERIFIED').length;
  return {
    manifestVersion: 1, count: Object.keys(files).length, totalBytes: Object.values(files).reduce((n, f) => n + f.bytes, 0),
    artifactHash: artifactHashOf(files), decodeChecked: decode, audioUnverified, problems, files,
  };
}

/** Paths added, changed or removed between two manifests. */
export function diffManifests(previous, next) {
  const a = previous?.files ?? {}, b = next.files;
  const added = [], changed = [], removed = [];
  for (const p of Object.keys(b)) {
    if (!a[p]) added.push(p);
    else if (a[p].sha256 !== b[p].sha256) changed.push(p);
  }
  for (const p of Object.keys(a)) if (!b[p]) removed.push(p);
  return { added, changed, removed };
}

/**
 * Shipped paths as the repo-relative paths the review planner understands:
 * the build copies `public/**` to the site root, and everything the bundler
 * emits under `assets/` comes from tracked source that git already reports.
 */
export function shippedToRepoPaths(paths) {
  return paths.filter((p) => !p.startsWith('assets/') && p !== 'index.html' && p !== '.nojekyll').map((p) => `public/${p}`);
}

/** What to download: the page, all code, everything that changed, and an even sample of the rest. A host-read file (`_headers`) is never downloaded: no address serves it. */
export function selectForVerification(manifest, { changed = [], sample = 40, full = false } = {}) {
  const all = Object.keys(manifest.files).filter((p) => !HOST_READ_FILES.includes(p)).sort();
  if (full) return all;
  const picked = new Set(all.filter((p) => p === 'index.html' || p.startsWith('assets/')));
  for (const p of changed) if (manifest.files[p] && !HOST_READ_FILES.includes(p)) picked.add(p);
  const rest = all.filter((p) => !picked.has(p));
  const step = Math.max(1, Math.floor(rest.length / Math.max(1, sample)));
  for (let i = 0; i < rest.length && sample > 0; i += step) picked.add(rest[i]);
  return [...picked].sort();
}

/**
 * The page as a browser receives it: equal to the artifact's page, or to it plus exactly one Cloudflare Web Analytics beacon
 * (see BROWSER_ACCEPT). Records what it saw in `out.browserPages[path]`, and any other difference as a mismatch.
 */
async function checkBrowserPage(out, fetchImpl, url, path, expectedSha256) {
  const res = await fetchImpl(url, { headers: { Accept: BROWSER_ACCEPT } });
  if (res.status !== 200) { out.missing.push(`${path} as a browser asks for it (${res.status})`); return; }
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256(buf) === expectedSha256) { out.browserPages[path] = 'identical to the artifact'; return; }
  const jsd = withoutCloudflareJsd(buf);
  const working = jsd.jsdCount === 1 ? jsd.bytes : buf;
  if (jsd.jsdCount === 1 && sha256(working) === expectedSha256) {
    out.browserPages[path] = `identical to the artifact once Cloudflare's JS Detection script is removed (${jsd.jsdBytes} bytes)`;
    return;
  }
  const cut = withoutCloudflareBeacon(working);
  const match = cut.variants.find((v) => sha256(v.bytes) === expectedSha256);
  if (match) {
    const extraJsd = jsd.jsdCount === 1 ? ` and Cloudflare's JS Detection script (${jsd.jsdBytes} bytes)` : '';
    out.browserPages[path] = `identical to the artifact once Cloudflare's Web Analytics beacon is removed (${cut.beaconBytes} bytes${match.lineFeed ? ' and the line feed after it' : ''})${extraJsd}`;
    return;
  }
  const why = cut.beacons === 0 ? 'it differs and carries no Cloudflare beacon' : cut.beacons === 1 ? 'it differs by more than the one Cloudflare beacon' : `it carries ${cut.beacons} beacon elements`;
  out.mismatched.push(`${path} as a browser asks for it (${why})`);
}

/**
 * Download from the real URL and compare bytes with the manifest.
 * PASS: the live manifest names this artifact and every selected file matched.
 * FAIL: a file differs, is missing, or has the wrong content type.
 * UNVERIFIED: the live site publishes no manifest, or something would not download.
 * Every HTML page is fetched a second time with a browser's Accept header, and may then differ from the artifact by exactly
 * Cloudflare's one Web Analytics beacon (`withoutCloudflareBeacon`), nothing more. `assetCacheControl` only reports what the
 * first hashed bundle was served with (informational: it shows whether the host applied the artifact's `_headers`).
 */
export async function verifyLive(manifest, baseUrl, { changed = [], sample = 40, full = false, fetchImpl = fetch, bust = String(Date.now()) } = {}) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const out = { result: 'UNVERIFIED', artifactHash: manifest.artifactHash, liveManifest: 'missing', checked: 0, mismatched: [], missing: [], wrongType: [], errors: [], notes: [], browserPages: {}, assetCacheControl: null };
  try {
    const res = await fetchImpl(`${base}${MANIFEST_NAME}?v=${bust}`);
    if (res.status === 200) {
      const live = JSON.parse(await res.text());
      // A live manifest written under the legacy rule (which counted .nojekyll) still names this build.
      const own = manifest.files ? artifactHashAliases(manifest) : [manifest.artifactHash];
      out.liveManifest = own.includes(live.artifactHash) ? 'match' : 'mismatch';
    } else out.notes.push(`${MANIFEST_NAME} returned ${res.status}`);
  } catch (err) {
    out.errors.push(`${MANIFEST_NAME}: ${err.message}`);
  }
  for (const path of selectForVerification(manifest, { changed, sample, full })) {
    try {
      const res = await fetchImpl(`${base}${path}?v=${bust}`);
      if (res.status !== 200) { out.missing.push(`${path} (${res.status})`); continue; }
      const family = TYPE_FAMILY[extname(path).toLowerCase()];
      const type = res.headers.get('content-type') ?? '';
      if (family && !type.includes(family)) out.wrongType.push(`${path} (${type || 'no content-type'})`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (sha256(buf) !== manifest.files[path].sha256) {
        const jsd = extname(path).toLowerCase() === '.html' ? withoutCloudflareJsd(buf) : { jsdCount: 0, jsdBytes: 0, bytes: buf };
        if (jsd.jsdCount === 1 && sha256(jsd.bytes) === manifest.files[path].sha256) {
          out.notes.push(`${path} matched once Cloudflare's JS Detection script was removed (${jsd.jsdBytes} bytes)`);
        } else {
          out.mismatched.push(path);
        }
      }
      out.checked++;
      if (extname(path).toLowerCase() === '.html') await checkBrowserPage(out, fetchImpl, `${base}${path}?v=${bust}`, path, manifest.files[path].sha256);
      else if (!out.assetCacheControl && /^assets\/.+\.(?:js|css)$/.test(path)) out.assetCacheControl = { path, value: res.headers.get('cache-control') ?? '' };
    } catch (err) {
      out.errors.push(`${path}: ${err.message}`);
    }
  }
  const hostRead = HOST_READ_FILES.filter((p) => manifest.files?.[p]);
  if (hostRead.length) {
    out.notes.push(`${hostRead.join(', ')} ${hostRead.length > 1 ? 'are' : 'is'} part of this artifact and was not downloaded (no address serves a host-read file)${out.assetCacheControl ? `; ${out.assetCacheControl.path} was served with Cache-Control "${out.assetCacheControl.value}"` : ''}`);
  }
  if (out.mismatched.length || out.missing.length || out.wrongType.length || out.liveManifest === 'mismatch') out.result = 'FAIL';
  else if (out.errors.length || out.liveManifest !== 'match' || out.checked === 0) out.result = 'UNVERIFIED';
  else out.result = 'PASS';
  if (out.result === 'UNVERIFIED' && out.liveManifest === 'missing') out.notes.push('the live site publishes no artifact manifest, so its identity cannot be established');
  return out;
}

async function main(argv) {
  const [command, ...rest] = argv;
  const opt = (name, fallback = null) => { const i = rest.indexOf(name); return i >= 0 && rest[i + 1] ? rest[i + 1] : fallback; };
  const read = (f) => JSON.parse(readFileSync(resolve(f), 'utf8'));
  if (command === 'build') {
    const dir = opt('--dir', 'dist-release');
    const manifest = await buildManifest(dir, { decode: !rest.includes('--no-decode') });
    const out = resolve(opt('--out', join(dir, MANIFEST_NAME)));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(manifest)}\n`);
    console.log(`${manifest.count} files, ${(manifest.totalBytes / 1048576).toFixed(1)} MB, artifact ${manifest.artifactHash.slice(0, 16)} -> ${out}`);
    for (const p of manifest.problems) console.log(`PROBLEM ${p}`);
    if (manifest.audioUnverified) console.log(`UNVERIFIED ${manifest.audioUnverified} audio file(s): no ffprobe at ${FFPROBE}`);
    process.exitCode = manifest.problems.length ? 1 : 0;
  } else if (command === 'diff') {
    const d = diffManifests(read(rest[0]), read(rest[1]));
    console.log(JSON.stringify({ ...d, repoPaths: shippedToRepoPaths([...d.added, ...d.changed, ...d.removed]) }, null, 1));
  } else if (command === 'verify-live') {
    const manifest = read(opt('--manifest'));
    const previous = opt('--changed-from');
    const d = previous ? diffManifests(read(previous), manifest) : { added: [], changed: [] };
    const report = await verifyLive(manifest, opt('--url', LIVE_URL), { changed: [...d.added, ...d.changed], sample: Number(opt('--sample', '40')), full: rest.includes('--full') });
    if (opt('--out')) writeFileSync(resolve(opt('--out')), `${JSON.stringify(report, null, 1)}\n`);
    console.log(JSON.stringify(report, null, 1));
    process.exitCode = report.result === 'PASS' ? 0 : report.result === 'FAIL' ? 1 : 2;
  } else if (command === 'rehash') {
    // Recompute a stored manifest's artifactHash by the current rule; the file list is not touched.
    const file = resolve(rest[0] ?? '');
    const manifest = read(file);
    const next = artifactHashOf(manifest.files);
    if (next === manifest.artifactHash) { console.log(`${rest[0]}: artifact ${next} already follows the current rule`); return; }
    writeFileSync(file, `${JSON.stringify({ ...manifest, artifactHash: next })}\n`);
    console.log(`${rest[0]}: artifactHash ${manifest.artifactHash} -> ${next}`);
  } else {
    console.log('usage: artifact-manifest.mjs build|diff|verify-live|rehash (see the header of this file)');
    process.exitCode = 64;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
