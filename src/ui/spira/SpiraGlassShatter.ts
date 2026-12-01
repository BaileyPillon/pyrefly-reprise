/**
 * Real-Time FFX 3D Glass-Shatter Battle Entry Transition (`src/ui/spira/SpiraGlassShatter.ts`).
 *
 * Captures the live rendered viewport (or paints a luminous sapphire/violet Spira crystal
 * shimmer fallback if WebGL readback is blank/unavailable), fractures it into ~44 irregular
 * Voronoi crystalline glass shards, and animates them in a 60fps overlay canvas:
 *  - Phase 1 (0..130ms): Sharp crystalline crack lines spider-web across the pane with a
 *    luminous white-cyan (FFX) or pearl-violet (FFX-2) flash glint + `glass-shatter` SFX.
 *  - Phase 2 (130..820ms): Each fractured glass shard tumbles in 3D perspective (pitch, yaw,
 *    roll + outward radial velocity + gravity drop + forward Z zoom toward the camera),
 *    with luminous sapphire-white specular bevel edges and subtle prismatic dispersion,
 *    dramatically revealing the live 3D battle arena underneath.
 *
 * Self-cleans 100% of DOM/RAF handles in `finally` and cleanly no-ops in headless Node,
 * `reduce-motion`, or `durationMs <= 0`.
 */

import { audio } from '../../audio/index.ts';
import { hasSfx } from '../../audio/sfx/index.ts';

export type SpiraShatterTint = 'ffx' | 'ffx2';

export interface SpiraGlassShatterOptions {
  /** Active WebGL / 2D canvas to snapshot before swapping screens. Defaults to the game canvas. */
  sourceCanvas?: HTMLCanvasElement | null;
  /** Visual palette tint: sapphire-cyan for FFX, luminous violet-rose for FFX-2. */
  tint?: SpiraShatterTint;
  /** Total duration in milliseconds (default 820ms: 130ms crack + 690ms 3D shatter). */
  durationMs?: number;
  /**
   * Optional readiness promise (e.g., BattleScreen mount) so Phase 2 reveals a live
   * rendered arena instead of a blank frame if loading takes slightly past 130ms.
   * Capped internally so the transition can never stall.
   */
  ready?: Promise<unknown>;
}

type Pt = readonly [number, number];

interface GlassShard {
  readonly poly: readonly Pt[];
  readonly cx: number;
  readonly cy: number;
  readonly distNorm: number;
  /** Phase 2 start delay as a fraction of Phase 2 duration (0..0.18). */
  readonly delay: number;
  /** Outward velocity in screen px per Phase-2 duration. */
  readonly vx: number;
  readonly vy: number;
  /** Gravity acceleration in px / unit^2. */
  readonly gravity: number;
  /** Forward Z velocity toward the camera (positive zooms past lens). */
  readonly vz: number;
  /** 3D angular velocities (radians across Phase 2). */
  readonly rxVel: number;
  readonly ryVel: number;
  readonly rzVel: number;
  /** Slight per-shard prism phase offset for sparkling bevel glints. */
  readonly glintSeed: number;
}

interface TintTheme {
  readonly crackCore: string;
  readonly crackGlow: string;
  readonly flashCore: string;
  readonly flashHalo: string;
  readonly faceTint: string;
  readonly bevelBright: string;
  readonly bevelMid: string;
  readonly prismA: string;
  readonly prismB: string;
  readonly fallbackTop: string;
  readonly fallbackMid: string;
  readonly fallbackBot: string;
  readonly fallbackGlow: string;
}

const THEMES: Readonly<Record<SpiraShatterTint, TintTheme>> = {
  ffx: {
    crackCore: 'rgba(244, 252, 255, 0.96)',
    crackGlow: 'rgba(116, 224, 255, 0.82)',
    flashCore: 'rgba(238, 252, 255, 0.92)',
    flashHalo: 'rgba(92, 206, 255, 0.42)',
    faceTint: 'rgba(138, 224, 255, 0.18)',
    bevelBright: 'rgba(244, 252, 255, 0.94)',
    bevelMid: 'rgba(128, 218, 255, 0.72)',
    prismA: 'rgba(94, 236, 255, 0.56)',
    prismB: 'rgba(255, 204, 138, 0.44)',
    fallbackTop: '#07142a',
    fallbackMid: '#12335c',
    fallbackBot: '#060c1b',
    fallbackGlow: 'rgba(112, 216, 255, 0.44)',
  },
  ffx2: {
    crackCore: 'rgba(255, 244, 255, 0.96)',
    crackGlow: 'rgba(214, 146, 255, 0.84)',
    flashCore: 'rgba(255, 240, 255, 0.92)',
    flashHalo: 'rgba(218, 132, 255, 0.44)',
    faceTint: 'rgba(218, 168, 255, 0.18)',
    bevelBright: 'rgba(255, 244, 255, 0.94)',
    bevelMid: 'rgba(222, 152, 255, 0.74)',
    prismA: 'rgba(132, 232, 255, 0.52)',
    prismB: 'rgba(255, 138, 216, 0.52)',
    fallbackTop: '#160a28',
    fallbackMid: '#371b5e',
    fallbackBot: '#090616',
    fallbackGlow: 'rgba(216, 136, 255, 0.46)',
  },
};

const SHARD_COUNT = 44;
const CRACK_RATIO = 130 / 820;
const READY_CAP_MS = 220;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clipHalfPlane(poly: Pt[], nx: number, ny: number, d: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const da = nx * a[0] + ny * a[1] - d;
    const db = nx * b[0] + ny * b[1] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Build ~44 crisp irregular Voronoi crystalline glass shards radiating from the strike point. */
function buildVoronoiShards(w: number, h: number, tint: SpiraShatterTint, seed = 20261201): GlassShard[] {
  const rnd = mulberry32(seed);
  const ix = w * 0.52;
  const iy = h * 0.45;
  const diag = Math.hypot(w, h);
  const scale = diag / Math.hypot(1280, 720);

  const sites: Pt[] = [];
  // Dense inner crystalline cluster around the impact point + organic concentric rings to the corners
  const innerCount = 12;
  for (let i = 0; i < innerCount; i++) {
    const a = (i / innerCount) * Math.PI * 2 + (rnd() - 0.5) * 0.42;
    const r = (42 + 175 * Math.pow(rnd(), 0.9)) * scale;
    sites.push([ix + Math.cos(a) * r, iy + Math.sin(a) * r * 0.78]);
  }
  const midCount = SHARD_COUNT - innerCount - 10;
  for (let i = 0; i < midCount; i++) {
    const a = (i / midCount) * Math.PI * 2 + (rnd() - 0.5) * 0.36;
    const r = (195 + 360 * Math.pow(rnd(), 1.05)) * scale;
    sites.push([ix + Math.cos(a) * r, iy + Math.sin(a) * r * 0.72]);
  }
  // Outer border & corner sites so the entire viewport fractures cleanly with jagged silhouettes
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.18 + (rnd() - 0.5) * 0.22;
    const r = (560 + rnd() * 260) * scale;
    sites.push([ix + Math.cos(a) * r, iy + Math.sin(a) * r * 0.68]);
  }

  const pad = 24 * scale;
  const shards: GlassShard[] = [];
  const maxDist = Math.max(1, diag * 0.62);

  for (let i = 0; i < sites.length; i++) {
    const s = sites[i]!;
    let poly: Pt[] = [
      [-pad, -pad],
      [w + pad, -pad],
      [w + pad, h + pad],
      [-pad, h + pad],
    ];
    for (let j = 0; j < sites.length && poly.length >= 3; j++) {
      if (i === j) continue;
      const o = sites[j]!;
      const nx = o[0] - s[0];
      const ny = o[1] - s[1];
      const midX = (s[0] + o[0]) * 0.5;
      const midY = (s[1] + o[1]) * 0.5;
      poly = clipHalfPlane(poly, nx, ny, nx * midX + ny * midY);
    }
    if (poly.length < 3) continue;

    let cx = 0;
    let cy = 0;
    for (const p of poly) {
      cx += p[0];
      cy += p[1];
    }
    cx /= poly.length;
    cy /= poly.length;

    const dx = cx - ix;
    const dy = cy - iy;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const distNorm = clamp01(d / maxDist);

    // Subtle right-to-left FFX cascade or radial FFX-2 burst, kept tight so peak mid-shatter (~320ms) fills the frame
    const delay =
      tint === 'ffx'
        ? 0.14 * (1 - clamp01(cx / Math.max(1, w))) + rnd() * 0.03
        : 0.13 * distNorm + rnd() * 0.03;

    const radialBase = (210 + (1 - distNorm * 0.35) * 260 + rnd() * 190) * scale;
    const sweepBias = tint === 'ffx' ? -95 * scale : 0;
    const flyForward = rnd() < 0.68 ? 1 : -0.35;
    const vz = flyForward * (360 + (1 - distNorm * 0.5) * 440 + rnd() * 260) * scale;

    shards.push({
      poly,
      cx,
      cy,
      distNorm,
      delay,
      vx: ux * radialBase + sweepBias + (rnd() - 0.5) * 90 * scale,
      vy: uy * radialBase - (60 + rnd() * 90) * scale,
      gravity: (520 + rnd() * 540) * scale,
      vz,
      rxVel: (rnd() < 0.5 ? -1 : 1) * (1.8 + rnd() * 3.1),
      ryVel: (rnd() < 0.5 ? -1 : 1) * (2.2 + rnd() * 3.6),
      rzVel: (rnd() - 0.5) * 3.8,
      glintSeed: rnd() * Math.PI * 2,
    });
  }

  return shards;
}

/** Paint a sleek sapphire/violet Spira crystalline shimmer frame when WebGL readback is blank/unavailable. */
function paintSpiraCrystalFallback(ctx: CanvasRenderingContext2D, w: number, h: number, theme: TintTheme): void {
  const bg = ctx.createLinearGradient(0, 0, w * 0.25, h);
  bg.addColorStop(0, theme.fallbackTop);
  bg.addColorStop(0.52, theme.fallbackMid);
  bg.addColorStop(1, theme.fallbackBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Luminous radial crystal core
  const rad = ctx.createRadialGradient(w * 0.52, h * 0.45, 0, w * 0.52, h * 0.45, Math.hypot(w, h) * 0.62);
  rad.addColorStop(0, theme.fallbackGlow);
  rad.addColorStop(0.5, theme.faceTint);
  rad.addColorStop(1, 'rgba(4, 8, 22, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Diagonal prismatic crystal light bands & subtle Farplane motes
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 6; i++) {
    const x0 = w * (-0.1 + i * 0.24);
    const band = ctx.createLinearGradient(x0, 0, x0 + w * 0.22, h);
    band.addColorStop(0, 'rgba(255, 255, 255, 0)');
    band.addColorStop(0.5, i % 2 === 0 ? theme.prismA : theme.prismB);
    band.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = band;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + w * 0.14, 0);
    ctx.lineTo(x0 + w * 0.34, h);
    ctx.lineTo(x0 + w * 0.2, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Check if a captured snapshot canvas has visible non-black pixel data. */
function isSnapshotVisiblyLit(doc: Document, snap: HTMLCanvasElement): boolean {
  try {
    const probe = doc.createElement('canvas');
    probe.width = 16;
    probe.height = 9;
    const pctx = probe.getContext('2d');
    if (!pctx) return false;
    pctx.drawImage(snap, 0, 0, 16, 9);
    const data = pctx.getImageData(0, 0, 16, 9).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i]! + data[i + 1]! + data[i + 2]!;
    }
    const mean = sum / (16 * 9 * 3);
    return mean > 6.5;
  } catch {
    return false;
  }
}

/** Snapshot the live outgoing WebGL frame (or synthesize the Spira crystalline shimmer fallback). */
function captureOutgoingSnapshot(
  doc: Document,
  w: number,
  h: number,
  sourceCanvas: HTMLCanvasElement | null | undefined,
  theme: TintTheme,
): HTMLCanvasElement {
  const snap = doc.createElement('canvas');
  snap.width = w;
  snap.height = h;
  const ctx = snap.getContext('2d');
  if (!ctx) return snap;

  const src =
    sourceCanvas ??
    doc.querySelector<HTMLCanvasElement>('canvas[data-role="game-canvas"]') ??
    doc.querySelector<HTMLCanvasElement>('canvas');

  let captured = false;
  if (src && src.width > 0 && src.height > 0) {
    try {
      ctx.fillStyle = theme.fallbackBot;
      ctx.fillRect(0, 0, w, h);
      const rect = src.getBoundingClientRect();
      const dw = rect.width > 1 ? rect.width : w;
      const dh = rect.height > 1 ? rect.height : h;
      const dx = rect.width > 1 ? rect.left : 0;
      const dy = rect.height > 1 ? rect.top : 0;
      ctx.drawImage(src, dx, dy, dw, dh);
      captured = isSnapshotVisiblyLit(doc, snap);
    } catch {
      captured = false;
    }
  }

  if (!captured) {
    paintSpiraCrystalFallback(ctx, w, h, theme);
  } else {
    // Subtle crystalline sheen over the live captured frame so even dark night skies read as faceted glass
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const sheen = ctx.createRadialGradient(w * 0.52, h * 0.45, 0, w * 0.52, h * 0.45, Math.hypot(w, h) * 0.65);
    sheen.addColorStop(0, theme.faceTint);
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  return snap;
}

function tracePoly(ctx: CanvasRenderingContext2D, poly: readonly Pt[]): void {
  ctx.beginPath();
  ctx.moveTo(poly[0]![0], poly[0]![1]);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i]![0], poly[i]![1]);
  }
  ctx.closePath();
}

function drawPhase1Cracks(
  ctx: CanvasRenderingContext2D,
  snap: HTMLCanvasElement,
  shards: readonly GlassShard[],
  w: number,
  h: number,
  t: number,
  theme: TintTheme,
): void {
  const ix = w * 0.52;
  const iy = h * 0.45;
  const diag = Math.hypot(w, h);
  const eased = 1 - Math.pow(1 - clamp01(t), 2.4);

  // Subtle physical impact shock tremor on the glass pane
  const jolt = (1 - clamp01(t * 1.4)) * 3.5;
  const jx = Math.sin(t * 72) * jolt;
  const jy = Math.cos(t * 64) * jolt * 0.7;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(jx, jy);
  ctx.drawImage(snap, 0, 0, w, h);

  // Spider-web crystalline fracture wave racing outward across Voronoi edges
  const wave = eased * diag * 0.92;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'round';

  for (const s of shards) {
    const dist = Math.hypot(s.cx - ix, s.cy - iy);
    const localAlpha = clamp01((wave - dist * 0.78) / (diag * 0.22));
    if (localAlpha <= 0.01) continue;

    // Outer luminous sapphire/violet crack glow
    ctx.globalAlpha = localAlpha * 0.85;
    ctx.strokeStyle = theme.crackGlow;
    ctx.lineWidth = 3.2;
    tracePoly(ctx, s.poly);
    ctx.stroke();

    // Inner razor-sharp white crystal fracture line
    ctx.globalAlpha = localAlpha * 0.96;
    ctx.strokeStyle = theme.crackCore;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // Secondary micro-spiderweb radial stress rays from the strike focal point
  ctx.globalAlpha = clamp01(t * 1.8) * 0.9;
  ctx.strokeStyle = theme.crackCore;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.23;
    const len = wave * (0.36 + (i % 3) * 0.16);
    const midX = ix + Math.cos(a + 0.04) * len * 0.52;
    const midY = iy + Math.sin(a + 0.04) * len * 0.52;
    ctx.beginPath();
    ctx.moveTo(ix, iy);
    ctx.lineTo(midX, midY);
    ctx.lineTo(ix + Math.cos(a - 0.03) * len, iy + Math.sin(a - 0.03) * len);
    ctx.stroke();
  }

  ctx.restore();

  // Sharp white-cyan / pearl-violet flash glint right at impact
  const flash = Math.pow(Math.max(0, 1 - t * 1.65), 1.8);
  if (flash > 0.01) {
    const radius = diag * (0.18 + eased * 0.52);
    const g = ctx.createRadialGradient(ix, iy, 0, ix, iy, radius);
    g.addColorStop(0, theme.flashCore);
    g.addColorStop(0.32, theme.flashHalo);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = flash * 0.88;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

interface ProjectedShard {
  readonly shard: GlassShard;
  readonly u: number;
  readonly tz: number;
  readonly persp: number;
  readonly sx: number;
  readonly sy: number;
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly nz: number;
  readonly specular: number;
}

function drawPhase2Shatter(
  ctx: CanvasRenderingContext2D,
  snap: HTMLCanvasElement,
  shards: readonly GlassShard[],
  w: number,
  h: number,
  dpr: number,
  t: number,
  theme: TintTheme,
): void {
  // Fully transparent backdrop so the live 3D battle arena shines cleanly underneath the flying shards!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const fov = Math.max(w, h) * 0.92;
  const drawList: ProjectedShard[] = [];

  for (const shard of shards) {
    const u = clamp01((t - shard.delay) / Math.max(0.05, 1 - shard.delay));
    if (u >= 0.995) continue;

    // Accelerating shatter kinematics: brisk pop right at break + accelerating outward & gravity tumble
    const move = u * u * 0.62 + u * 0.38;
    const tx = shard.cx + shard.vx * move;
    const ty = shard.cy + shard.vy * move + 0.5 * shard.gravity * u * u;
    const tz = shard.vz * (u * u * 0.72 + u * 0.28);

    // Clip shards that have already flown past the camera lens
    if (tz > fov * 0.82) continue;

    const rx = shard.rxVel * move;
    const ry = shard.ryVel * move;
    const rz = shard.rzVel * move;

    const cxr = Math.cos(rx);
    const sxr = Math.sin(rx);
    const cyr = Math.cos(ry);
    const syr = Math.sin(ry);
    const czr = Math.cos(rz);
    const szr = Math.sin(rz);

    // 3x3 rotation matrix R = Rz * Ry * Rx (columns 0 & 1 = local shard axes, column 2 = surface normal)
    const r00 = czr * cyr;
    const r10 = szr * cyr;
    const r01 = czr * syr * sxr - szr * cxr;
    const r11 = szr * syr * sxr + czr * cxr;
    const nx = czr * syr * cxr + szr * sxr;
    const ny = szr * syr * cxr - czr * sxr;
    const nz = cyr * cxr;

    const persp = fov / Math.max(120, fov - tz);
    const sx = halfW + (tx - halfW) * persp;
    const sy = halfH + (ty - halfH) * persp;

    // Specular reflection off an upper-right cinema key light direction
    const lightDot = Math.abs(nx * 0.36 - ny * 0.44 + nz * 0.82);
    const specular = Math.pow(clamp01(lightDot), 4.2);

    drawList.push({
      shard,
      u,
      tz,
      persp,
      sx,
      sy,
      a: r00 * persp,
      b: r10 * persp,
      c: r01 * persp,
      d: r11 * persp,
      nz,
      specular,
    });
  }

  // Painter's order: draw farther shards first, near-camera flying shards last
  drawList.sort((p, q) => p.tz - q.tz);

  for (const item of drawList) {
    const { shard, u, tz, sx, sy, a, b, c, d, nz, specular } = item;
    if (Math.abs(nz) < 0.035) continue;

    // Smooth opacity fade near end of flight or right as a shard rushes past the camera lens
    const flightFade = u < 0.72 ? 1 : 1 - (u - 0.72) / 0.28;
    const nearClipFade = tz > fov * 0.56 ? clamp01(1 - (tz - fov * 0.56) / (fov * 0.26)) : 1;
    const alpha = clamp01(flightFade * nearClipFade);
    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.transform(a, b, c, d, sx, sy);
    ctx.translate(-shard.cx, -shard.cy);

    // 1. Clipped captured frame inside the 3D-rotated Voronoi polygon
    tracePoly(ctx, shard.poly);
    ctx.save();
    ctx.clip();
    ctx.drawImage(snap, 0, 0, w, h);

    // 2. Crystalline glass tint + dynamic 3D specular glint across the tumbling facet
    const glintAlpha = 0.14 + specular * 0.42 + (1 - Math.abs(nz)) * 0.22;
    ctx.fillStyle = theme.faceTint;
    ctx.globalAlpha = alpha * clamp01(glintAlpha);
    ctx.fill();

    if (specular > 0.32) {
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = theme.bevelBright;
      ctx.globalAlpha = alpha * (specular - 0.32) * 0.55;
      ctx.fill();
    }
    ctx.restore();

    // 3. Subtle prismatic chromatic dispersion bevel (cyan / gold-rose offset edges)
    const disp = 1.7 / Math.max(0.65, item.persp);
    ctx.lineJoin = 'miter';
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(disp, -disp * 0.5);
    ctx.strokeStyle = theme.prismA;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = alpha * 0.78;
    tracePoly(ctx, shard.poly);
    ctx.stroke();

    ctx.translate(-disp * 2, disp);
    ctx.strokeStyle = theme.prismB;
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = alpha * 0.68;
    tracePoly(ctx, shard.poly);
    ctx.stroke();
    ctx.restore();

    // 4. Crisp luminous sapphire-white specular glass bevel edge
    ctx.strokeStyle = theme.bevelMid;
    ctx.lineWidth = 2.6;
    ctx.globalAlpha = alpha * 0.76;
    tracePoly(ctx, shard.poly);
    ctx.stroke();

    ctx.strokeStyle = theme.bevelBright;
    ctx.lineWidth = 1.15;
    ctx.globalAlpha = alpha * (0.78 + 0.22 * Math.sin(shard.glintSeed + u * 8));
    ctx.stroke();

    ctx.restore();
  }

  // Brief crisp luminous flash bloom right at the moment the cracked pane bursts open (0..0.18 of Phase 2)
  const breakBloom = Math.pow(Math.max(0, 1 - t * 5.2), 2.0);
  if (breakBloom > 0.01) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ix = w * 0.52;
    const iy = h * 0.45;
    const g = ctx.createRadialGradient(ix, iy, 0, ix, iy, Math.hypot(w, h) * 0.78);
    g.addColorStop(0, theme.flashCore);
    g.addColorStop(0.42, theme.flashHalo);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = breakBloom * 0.76;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function shouldSkipShatter(durationMs: number): boolean {
  if (durationMs <= 0) return true;
  if (typeof document === 'undefined' || typeof window === 'undefined') return true;
  if (document.documentElement?.classList?.contains('reduce-motion')) return true;
  try {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
  } catch {
    /* ignore matchMedia errors in partial environments */
  }
  return false;
}

/**
 * Play the iconic Final Fantasy X 3D glass-shatter battle entry transition over the viewport.
 *
 * Captures the outgoing rendered frame synchronously at call time, spider-webs crystalline
 * cracks across the glass in Phase 1 (0..130ms), and bursts ~44 Voronoi shards tumbling in
 * 3D perspective toward the camera in Phase 2 (130..820ms), revealing the live 3D arena below.
 */
export function playSpiraGlassShatter(opts: SpiraGlassShatterOptions = {}): Promise<void> {
  const durationMs = opts.durationMs ?? 820;
  if (shouldSkipShatter(durationMs)) return Promise.resolve();

  const doc = document;
  const win = doc.defaultView ?? window;
  const w = Math.max(1, Math.round(win.innerWidth || 1280));
  const h = Math.max(1, Math.round(win.innerHeight || 720));
  const dpr = Math.min(2, Math.max(1, win.devicePixelRatio || 1));
  const tint: SpiraShatterTint = opts.tint === 'ffx2' ? 'ffx2' : 'ffx';
  const theme = THEMES[tint];

  const overlay = doc.createElement('canvas');
  const ctx = overlay.getContext('2d');
  if (!ctx) return Promise.resolve();

  // Capture outgoing frame synchronously before any screen swap clears the buffer
  const snap = captureOutgoingSnapshot(doc, w, h, opts.sourceCanvas, theme);
  const shards = buildVoronoiShards(w, h, tint);

  overlay.width = Math.round(w * dpr);
  overlay.height = Math.round(h * dpr);
  overlay.setAttribute('data-role', 'spira-glass-shatter');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;display:block;';

  // Draw initial cracked frame immediately so the screen swap beneath is seamlessly covered
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPhase1Cracks(ctx, snap, shards, w, h, 0.04, theme);
  doc.body.appendChild(overlay);

  // Trigger procedural cinema glass-shatter SFX safely if registered
  try {
    if (hasSfx('glass-shatter')) {
      audio.playSfx('glass-shatter');
    }
  } catch {
    /* audio may be locked or unavailable in headless tests */
  }

  const crackMs = Math.max(20, Math.round(durationMs * CRACK_RATIO));
  const shatterMs = Math.max(40, durationMs - crackMs);

  let readySettled = !opts.ready;
  if (opts.ready) {
    void Promise.resolve(opts.ready).then(
      () => {
        readySettled = true;
      },
      () => {
        readySettled = true;
      },
    );
  }

  return new Promise<void>((resolve) => {
    let rafId = 0;
    let timerId = 0;
    let finished = false;
    const startNow = performance.now();
    let phase2Start: number | null = null;

    const cleanup = (): void => {
      if (finished) return;
      finished = true;
      if (rafId) {
        try {
          win.cancelAnimationFrame(rafId);
        } catch {
          /* ignore */
        }
        rafId = 0;
      }
      if (timerId) {
        clearTimeout(timerId);
        timerId = 0;
      }
      try {
        overlay.remove();
      } catch {
        /* ignore */
      }
      resolve();
    };

    const scheduleNext = (cb: (now: number) => void): void => {
      if (typeof win.requestAnimationFrame === 'function') {
        rafId = win.requestAnimationFrame(cb);
      } else {
        timerId = win.setTimeout(() => cb(performance.now()), 16);
      }
    };

    const step = (now: number): void => {
      try {
        const elapsed = Math.max(0, now - startNow);
        if (elapsed < crackMs) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawPhase1Cracks(ctx, snap, shards, w, h, elapsed / crackMs, theme);
          scheduleNext(step);
          return;
        }

        // Wait briefly (up to READY_CAP_MS) if the 3D arena is still finishing its first mount frame
        if (!readySettled && elapsed < crackMs + READY_CAP_MS) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawPhase1Cracks(ctx, snap, shards, w, h, 1, theme);
          scheduleNext(step);
          return;
        }

        if (phase2Start === null) {
          phase2Start = now;
        }
        const p2Elapsed = Math.max(0, now - phase2Start);
        const p2T = clamp01(p2Elapsed / shatterMs);
        drawPhase2Shatter(ctx, snap, shards, w, h, dpr, p2T, theme);

        if (p2T >= 1) {
          cleanup();
          return;
        }
        scheduleNext(step);
      } catch {
        cleanup();
      }
    };

    try {
      scheduleNext(step);
    } catch {
      cleanup();
    }
  }).finally(() => {
    try {
      overlay.remove();
    } catch {
      /* ignore */
    }
  });
}
