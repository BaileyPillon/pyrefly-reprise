/**
 * Iconic 3D Final Fantasy X "Listen to my story..." Zanarkand Ruins Campfire Vista
 * (`src/engine/spira3d/ZanarkandCampfireBackdrop.ts`).
 *
 * Crafted to FFX Remaster art-direction standards (zero blocky primitive placeholders):
 *  - Sculpted vertex-displaced twilight cliffside outcrop + distant crater valley terrain
 *  - Real Meshy PBR stone ruin slabs (`models-exp/lake/props/slabs.glb`) + procedural 16-flute
 *    broken Zanarkand marble column resting on a stepped Spiran plinth
 *  - Organic vertex-sculpted campfire boulder ring, cracked glowing charcoal ember bed,
 *    knotted charred logs, 5-tongue animated GLSL campfire flames, rising embers & warm bounce glow
 *  - Real PBR hero weapons (`brotherhood.glb`, `katana.glb`, `staff.glb`, `jug.glb`) lit by
 *    dynamic flickering firelight & Brotherhood's crystalline aqua glint
 *  - Architectural ruined Zanarkand skyline: multi-tiered Art-Deco Spiran spires with glowing
 *    window grids, shattered sweeping highway viaducts, and the twin-ring ruined Blitzball Stadium
 *    cradling a ghostly aqua-gold core over the misty twilight valley
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  ShaderMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { fetchGlb } from '../lake3d/load.ts';
import { loadProps, type Props } from '../lake3d/props.ts';
import { makeStonePbrMaps } from './arenas/types.ts';
import { SpiraStudioEnv } from './SpiraCharacterLook.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, createVolumetricShafts } from './SpiraSkyDomes.ts';

function hash2(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return (
    hash2(ix, iy) * (1 - u) * (1 - v) +
    hash2(ix + 1, iy) * u * (1 - v) +
    hash2(ix, iy + 1) * (1 - u) * v +
    hash2(ix + 1, iy + 1) * u * v
  );
}

function fbm(x: number, y: number): number {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < 4; i++) {
    s += a * vnoise(x, y);
    x = x * 2.05 + 3.1;
    y = y * 2.05 + 7.4;
    a *= 0.5;
  }
  return s;
}

/** Vertex-displaced organic Zanarkand cliff outcrop (flat worn clearing around fire, rocky drop-off rim). */
function buildCliffOutcrop(cx: number, cz: number): BufferGeometry {
  const segs = 72;
  const rings = 22;
  const maxR = 8.4;
  const positions = new Float32Array((segs + 1) * (rings + 1) * 3);
  const uvs = new Float32Array((segs + 1) * (rings + 1) * 2);
  const colors = new Float32Array(positions.length);

  const ashCol = new Color(0x3a2e34);
  const stoneCol = new Color(0x8e86a8);
  const rimRockCol = new Color(0x524b6e);
  const mossTint = new Color(0x66728c);
  const tmp = new Color();

  let pk = 0;
  let uk = 0;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const baseR = t * maxR;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const edgeWarp = 1 + (fbm(Math.cos(a) * 2.1 + 1.3, Math.sin(a) * 2.1 + 4.7) - 0.5) * 0.28 * Math.min(1, t * 1.6);
      const r = baseR * edgeWarp;
      const lx = Math.cos(a) * r;
      const lz = Math.sin(a) * r;

      let y = 0;
      if (t < 0.48) {
        // Worn clearing flush near y = 0 so weapons & campfire stones sit solidly
        const bowl = Math.max(0, 1 - r / 1.05) * -0.05;
        y = bowl + (fbm(lx * 0.65 + 2.0, lz * 0.65 + 5.0) - 0.5) * 0.08 * Math.min(1, r / 1.8);
      } else {
        // Craggy terraced cliff drop-off plunging into the twilight valley
        const dropT = (t - 0.48) / 0.52;
        const ledge = Math.sin(dropT * Math.PI * 3.0) * 0.14;
        const crag = (fbm(lx * 0.42 + 8.1, lz * 0.42 + 2.7) - 0.5) * 0.72;
        y = -Math.pow(dropT, 1.85) * 4.4 + ledge + crag * dropT;
      }

      positions[pk] = cx + lx;
      positions[pk + 1] = y;
      positions[pk + 2] = cz + lz;

      uvs[uk] = lx * 0.24 + 0.5;
      uvs[uk + 1] = lz * 0.24 + 0.5;

      const ashMix = Math.exp(-r * r * 0.48);
      const dropMix = Math.max(0, (t - 0.45) / 0.55);
      const patch = fbm(lx * 0.55 + 10.2, lz * 0.55 + 3.4);
      tmp.copy(stoneCol).lerp(mossTint, patch * 0.35).lerp(rimRockCol, dropMix * 0.78).lerp(ashCol, ashMix * 0.72);
      colors[pk] = tmp.r;
      colors[pk + 1] = tmp.g;
      colors[pk + 2] = tmp.b;

      pk += 3;
      uk += 2;
    }
  }

  const index: number[] = [];
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i;
      const b = a + 1;
      const c = a + segs + 1;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Distant twilight Zanarkand valley rim & terraced canyon backdrop cradling the ruined metropolis. */
function buildValleyBackdrop(): BufferGeometry {
  const cols = 64;
  const rows = 18;
  const positions = new Float32Array((cols + 1) * (rows + 1) * 3);
  const colors = new Float32Array(positions.length);
  const valleyLow = new Color(0x131128);
  const ridgeMid = new Color(0x282346);
  const rimLit = new Color(0x523959);
  const tmp = new Color();

  let k = 0;
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const z = -26 - v * 125;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * 230;
      const basin = Math.pow(Math.abs(u - 0.54) * 2.0, 1.8) * 22;
      const backWall = Math.pow(v, 2.2) * 26;
      const noiseH = fbm(x * 0.025 + 3.1, z * 0.025 + 6.7) * 18 * (0.35 + v * 0.65);
      const y = -25 + basin * (0.4 + v * 0.6) + backWall + noiseH;
      positions[k] = x;
      positions[k + 1] = y;
      positions[k + 2] = z;

      tmp.copy(valleyLow).lerp(ridgeMid, Math.min(1, Math.max(0, (y + 22) / 26))).lerp(rimLit, Math.min(1, Math.max(0, (y - 2) / 24)) * 0.55);
      colors[k] = tmp.r;
      colors[k + 1] = tmp.g;
      colors[k + 2] = tmp.b;
      k += 3;
    }
  }

  const index: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** True 16-flute carved Zanarkand column with tapered entasis and jagged broken diagonal crown. */
function buildBrokenFlutedColumn(height: number, radiusBottom: number, radiusTop: number): BufferGeometry {
  const geo = new CylinderGeometry(radiusTop, radiusBottom, height, 48, 12, false);
  const pos = geo.getAttribute('position');
  const halfH = height * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const normY = (y + halfH) / height;

    // 16 classical concave flutes along the vertical shaft
    const fluteMask = Math.min(1, Math.min(normY / 0.12, (1 - normY) / 0.14));
    const flute = 1 - 0.055 * Math.pow(Math.abs(Math.sin(ang * 8)), 1.4) * fluteMask;
    const chip = 1 + (vnoise(ang * 3.0 + 1.5, normY * 6.0) - 0.5) * 0.045;

    // Asymmetric jagged diagonal fracture at the top crown
    let ny = y;
    if (normY > 0.72) {
      const topT = (normY - 0.72) / 0.28;
      const bevel = Math.sin(ang + 0.8) * 0.34 + Math.cos(ang * 3.0 - 0.5) * 0.14;
      ny -= Math.max(0, bevel) * topT * 0.85;
    }

    if (r > 0.001) {
      const s = flute * chip;
      pos.setXYZ(i, x * s, ny, z * s);
    } else {
      pos.setY(i, ny - 0.18);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Organic vertex-sculpted boulder for the campfire stone ring (replaces faceted dodecahedra). */
function buildOrganicRock(radius: number, seed: number): BufferGeometry {
  const geo = new IcosahedronGeometry(radius, 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = fbm(x * 4.5 + seed * 11.3, z * 4.5 + y * 3.2 + seed * 7.1);
    const scale = 0.78 + n * 0.44;
    x *= scale;
    y *= scale * 0.72;
    z *= scale;
    // Flatten underside so every stone rests naturally in the dirt/ash
    if (y < -radius * 0.32) y = -radius * 0.32 + (y + radius * 0.32) * 0.25;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Cracked incandescent charcoal & ash ember-bed texture for the campfire pit. */
function makeCharcoalTexture(): CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx);
    g.addColorStop(0.0, '#fff4b8');
    g.addColorStop(0.28, '#ff7b1c');
    g.addColorStop(0.6, '#8c2208');
    g.addColorStop(0.84, '#241410');
    g.addColorStop(1.0, 'rgba(18,12,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Charred coal chunks breaking up the glowing heart
    let seed = 404;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 95; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = Math.sqrt(rnd()) * (cx * 0.82);
      const px = cx + Math.cos(ang) * dist;
      const py = cx + Math.sin(ang) * dist;
      const rr = 4 + rnd() * 11;
      ctx.fillStyle = dist < cx * 0.45 ? 'rgba(28, 12, 8, 0.72)' : 'rgba(20, 14, 14, 0.88)';
      ctx.beginPath();
      ctx.ellipse(px, py, rr, rr * (0.6 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Soft additive ground fire-glow pool under the campfire & weapons. */
function makeFireGlowTexture(): CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx);
    g.addColorStop(0.0, 'rgba(255, 165, 65, 0.58)');
    g.addColorStop(0.45, 'rgba(255, 102, 28, 0.24)');
    g.addColorStop(1.0, 'rgba(255, 70, 15, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

const FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uTime * 7.6 + uv.y * 5.2 + uPhase) * 0.13 * uv.y;
    float pinch = 1.0 - uv.y * 0.68;
    p.x = p.x * pinch + sway;
    p.z += cos(uTime * 6.8 + uv.y * 4.4 + uPhase) * 0.09 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float lick = sin(vUv.y * 11.0 - uTime * 12.0 + uPhase) * 0.14 + cos(vUv.y * 6.0 - uTime * 8.0 + uPhase) * 0.06;
    float shape = 1.0 - smoothstep(0.0, 0.94 - vUv.y * 0.76 + lick, cx);
    float vert = smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float mask = clamp(shape * vert, 0.0, 1.0);
    if (mask < 0.02) discard;
    vec3 inner = vec3(1.0, 0.98, 0.78);
    vec3 mid = vec3(1.0, 0.58, 0.16);
    vec3 tip = vec3(0.88, 0.18, 0.06);
    vec3 col = mix(mid, inner, smoothstep(0.42, 0.92, mask * (1.0 - vUv.y * 0.42)));
    col = mix(col, tip, smoothstep(0.56, 0.96, vUv.y));
    gl_FragColor = vec4(col * 1.38, mask * 0.94);
  }
`;

const EMBER_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aSeed;
  varying float vAlpha;
  void main() {
    float t = mod(uTime * (0.45 + aSeed.x * 0.48) + aSeed.y * 5.0, 5.0);
    vec3 p = position;
    p.y += t * 1.25;
    p.x += sin(uTime * 1.9 + aSeed.z * 6.28 + t * 1.5) * (0.18 + t * 0.14);
    p.z += cos(uTime * 1.6 + aSeed.x * 6.28 + t * 1.2) * (0.15 + t * 0.11);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((17.0 + aSeed.x * 16.0) / max(1.0, -mv.z), 1.8, 5.5);
    vAlpha = smoothstep(0.0, 0.42, t) * (1.0 - smoothstep(3.1, 5.0, t));
  }
`;

const EMBER_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(1.0, 0.68, 0.24, glow * vAlpha);
  }
`;

/** Delicate procedural window-ember texture for distant ruined Zanarkand skyscrapers. */
function makeRuinWindowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2d2942';
    ctx.fillRect(0, 0, 128, 256);
    // Subtle vertical Art-Deco fluted stone ribs
    for (let x = 0; x < 128; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? 'rgba(130, 124, 168, 0.18)' : 'rgba(14, 12, 24, 0.34)';
      ctx.fillRect(x, 0, 6, 256);
    }
    // Delicate sparse warm amber & pale cyan distant window glints
    let s = 919;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let y = 26; y < 235; y += 14) {
      for (let x = 10; x < 118; x += 16) {
        if (rnd() > 0.84) {
          ctx.fillStyle = rnd() > 0.45 ? 'rgba(255, 198, 120, 0.72)' : 'rgba(128, 224, 255, 0.62)';
          ctx.fillRect(x, y, 5, 6);
        }
      }
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export interface TitleVistaHandle {
  readonly id: 'zanarkand' | 'macalania' | 'fahrenheit';
  readonly label: string;
  readonly group: Group;
  readonly fogColor: number;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly baseCam: Vector3;
  readonly baseLook: Vector3;
  update(clock: number, dt: number): void;
  dispose(): void;
}

export function buildZanarkandCampfireVista(lowEffects = false): TitleVistaHandle {
  const group = new Group();
  group.name = 'title-vista:zanarkand-campfire';

  const stoneMaps = makeStonePbrMaps('#4f4a64', '#867c9a', '#1d1b2c', 4, 701);
  const ruinMaps = makeStonePbrMaps('#353149', '#61587a', '#161424', 3, 702);
  const charcoalTex = makeCharcoalTexture();
  const fireGlowTex = makeFireGlowTexture();
  const windowTex = makeRuinWindowTexture();

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const weaponClones: Object3D[] = [];
  let ruinSlabs: Props | null = null;
  let disposed = false;

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Animated Zanarkand Twilight Sky Dome + Calibrated Hero Rim Lighting
  const sky = createSpiraSkyDome('zanarkand-twilight', 235);
  const campfireEnv = new SpiraStudioEnv('campfire');
  const origCampSky = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origCampSky.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    if (!campfireEnv.ready) campfireEnv.build(renderer, scene, camera);
  };
  group.add(sky.mesh);

  const moonKey = new DirectionalLight(0xb8d4ff, 2.35);
  moonKey.position.set(-12, 18, 14);
  const horizonRim = new DirectionalLight(0xffb56e, 2.25);
  horizonRim.position.set(16, 10, -22);
  const hemi = new HemisphereLight(0x8496df, 0x3b2c44, 1.45);
  group.add(moonKey, horizonRim, hemi);

  const cliffMat = trackMat(
    new MeshStandardMaterial({
      vertexColors: true,
      map: stoneMaps.map,
      bumpMap: stoneMaps.bumpMap,
      bumpScale: 0.22,
      emissive: new Color(0x221728),
      emissiveIntensity: 0.42,
      roughness: 0.78,
      metalness: 0.08,
    }),
  );

  const marbleMat = trackMat(
    new MeshStandardMaterial({
      color: 0xa29bc0,
      map: stoneMaps.map,
      bumpMap: stoneMaps.bumpMap,
      bumpScale: 0.16,
      roughness: 0.74,
      metalness: 0.12,
    }),
  );

  const ruinTowerMat = trackMat(
    new MeshStandardMaterial({
      color: 0x6f6894,
      map: windowTex,
      emissive: new Color(0x6d5a8a),
      emissiveMap: windowTex,
      emissiveIntensity: 0.62,
      bumpMap: ruinMaps.bumpMap,
      bumpScale: 0.12,
      roughness: 0.8,
      metalness: 0.14,
    }),
  );

  const ruinArchMat = trackMat(
    new MeshStandardMaterial({
      color: 0x6a608e,
      map: ruinMaps.map,
      bumpMap: ruinMaps.bumpMap,
      bumpScale: 0.14,
      emissive: new Color(0x30213d),
      emissiveIntensity: 0.44,
      roughness: 0.8,
      metalness: 0.14,
    }),
  );

  const valleyMat = trackMat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.02 }));
  const charredWoodMat = trackMat(new MeshStandardMaterial({ color: 0x241712, roughness: 0.94, metalness: 0.03 }));

  // 2. Sculpted Vertex-Displaced Cliff Outcrop & Distant Twilight Valley Ridge
  const FIRE_X = 2.55;
  const FIRE_Z = -3.45;

  const cliffMesh = new Mesh(trackGeo(buildCliffOutcrop(FIRE_X + 0.45, FIRE_Z + 0.15)), cliffMat);
  group.add(cliffMesh);

  const valleyMesh = new Mesh(trackGeo(buildValleyBackdrop()), valleyMat);
  valleyMesh.frustumCulled = false;
  group.add(valleyMesh);

  // Real Meshy PBR stone ruin slabs framing the cliff ledge (zero raw box blocks!)
  const base = spiraBaseUrl();
  void loadProps({
    base,
    placements: [
      { prop: 'slabs', at: [FIRE_X + 2.95, FIRE_Z - 1.55], scale: 1.45, yaw: -0.45, sink: 0.16 },
      { prop: 'slabs', at: [FIRE_X - 2.35, FIRE_Z - 1.95], scale: 1.35, yaw: 0.65, sink: 0.18 },
      { prop: 'slabs', at: [FIRE_X + 3.85, FIRE_Z + 0.72], scale: 1.55, yaw: -1.1, sink: 0.14 },
    ],
  }).then((p) => {
    if (disposed) return p.dispose();
    ruinSlabs = p;
    // Tint frost slabs to warm twilight Zanarkand stone so they harmonize seamlessly with the cliff
    p.group.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const std = mat as MeshStandardMaterial;
        if (std?.isMeshStandardMaterial) {
          std.color.setHex(0x6e6582);
          std.roughness = 0.85;
        }
      }
    });
    group.add(p.group);
  });

  // Sculpted 16-Flute Broken Zanarkand Column Stub on Stepped Molded Plinth (Yuna's staff leans clearly in front!)
  const colGroup = new Group();
  colGroup.position.set(FIRE_X + 3.12, 0, FIRE_Z - 1.55);
  const plinthA = new Mesh(trackGeo(new CylinderGeometry(0.76, 0.84, 0.24, 8)), marbleMat);
  plinthA.position.y = 0.11;
  const plinthB = new Mesh(trackGeo(new TorusGeometry(0.56, 0.1, 10, 24)), marbleMat);
  plinthB.rotation.x = Math.PI / 2;
  plinthB.position.y = 0.28;
  const flutedStub = new Mesh(trackGeo(buildBrokenFlutedColumn(2.45, 0.54, 0.45)), marbleMat);
  flutedStub.position.y = 1.42;
  flutedStub.rotation.z = 0.05;
  colGroup.add(plinthA, plinthB, flutedStub);
  group.add(colGroup);

  // 3. The Iconic Campfire: Organic River Boulders, Cracked Charcoal Pit, Knotted Logs & 5-Tongue GLSL Flames
  const stoneCount = 12;
  for (let i = 0; i < stoneCount; i++) {
    const a = (i / stoneCount) * Math.PI * 2 + (i % 2) * 0.08;
    const rad = 0.72 + (i % 3) * 0.05;
    const rockGeo = trackGeo(buildOrganicRock(0.21 + (i % 3) * 0.035, i + 1));
    const stone = new Mesh(rockGeo, marbleMat);
    stone.position.set(FIRE_X + Math.cos(a) * rad, 0.09, FIRE_Z + Math.sin(a) * rad);
    stone.rotation.y = a + i * 0.6;
    group.add(stone);
  }

  // Tapered slightly bent charred campfire logs
  const logGeo = trackGeo(new CylinderGeometry(0.058, 0.105, 1.2, 10, 6));
  const lPos = logGeo.getAttribute('position');
  for (let i = 0; i < lPos.count; i++) {
    const ly = lPos.getY(i);
    lPos.setX(i, lPos.getX(i) + Math.sin(ly * 3.1) * 0.035);
  }
  logGeo.computeVertexNormals();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const log = new Mesh(logGeo, charredWoodMat);
    log.position.set(FIRE_X + Math.cos(a) * 0.22, 0.18 + (i % 2) * 0.04, FIRE_Z + Math.sin(a) * 0.22);
    log.rotation.set(0.92 + (i % 2) * 0.12, a, 0.36);
    group.add(log);
  }

  // Cracked incandescent charcoal bed & warm ground bounce decal
  const coalMat = trackMat(
    new MeshBasicMaterial({
      map: charcoalTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    }),
  );
  const coalBed = new Mesh(trackGeo(new PlaneGeometry(1.38, 1.38)), coalMat);
  coalBed.rotation.x = -Math.PI / 2;
  coalBed.position.set(FIRE_X, 0.03, FIRE_Z);
  group.add(coalBed);

  const glowPoolMat = trackMat(
    new MeshBasicMaterial({
      map: fireGlowTex,
      transparent: true,
      opacity: 0.65,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const glowPool = new Mesh(trackGeo(new PlaneGeometry(4.4, 4.4)), glowPoolMat);
  glowPool.rotation.x = -Math.PI / 2;
  glowPool.position.set(FIRE_X, 0.02, FIRE_Z);
  group.add(glowPool);

  const flameGeo = trackGeo(new PlaneGeometry(0.98, 1.56, 6, 14));
  const flameMats: ShaderMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const fm = trackMat(
      new ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: i * 1.45 },
        },
      }),
    );
    flameMats.push(fm);
    const flame = new Mesh(flameGeo, fm);
    const offA = (i / 5) * Math.PI * 2;
    const offR = i === 0 ? 0 : 0.14;
    flame.position.set(FIRE_X + Math.cos(offA) * offR, 0.78 + (i === 0 ? 0.06 : -0.04), FIRE_Z + Math.sin(offA) * offR);
    flame.rotation.y = (i / 5) * Math.PI;
    flame.scale.setScalar(i === 0 ? 1.08 : 0.76 + (i % 2) * 0.14);
    group.add(flame);
  }

  const fireLight = new PointLight(0xff8a34, 9.2, 18);
  fireLight.position.set(FIRE_X, 1.15, FIRE_Z);
  const cliffWarmBounce = new PointLight(0xff9c4c, 4.4, 22);
  cliffWarmBounce.position.set(FIRE_X - 0.5, 2.25, FIRE_Z + 3.4);
  const brotherhoodGlint = new PointLight(0x6ae6ff, 3.0, 5.8);
  brotherhoodGlint.position.set(FIRE_X + 1.15, 1.05, FIRE_Z + 0.65);
  group.add(fireLight, cliffWarmBounce, brotherhoodGlint);

  // Rising campfire embers
  const emberCount = lowEffects ? 42 : 95;
  const ePos = new Float32Array(emberCount * 3);
  const eSeed = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.48;
    ePos[i * 3] = FIRE_X + Math.cos(a) * r;
    ePos[i * 3 + 1] = 0.32;
    ePos[i * 3 + 2] = FIRE_Z + Math.sin(a) * r;
    eSeed[i * 3] = Math.random();
    eSeed[i * 3 + 1] = Math.random();
    eSeed[i * 3 + 2] = Math.random();
  }
  const emberGeo = trackGeo(new BufferGeometry());
  emberGeo.setAttribute('position', new BufferAttribute(ePos, 3));
  emberGeo.setAttribute('aSeed', new BufferAttribute(eSeed, 3));
  const emberMat = trackMat(
    new ShaderMaterial({
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  const embers = new Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  group.add(embers);

  // 4. Load Real PBR Hero Weapons beside the Campfire (Brotherhood, Auron's Katana, Jug, Yuna's Staff)
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    const mountWeapon = async (
      file: string,
      pos: readonly [number, number, number],
      rot: readonly [number, number, number],
      scale: number,
      emissiveHex?: number,
      emissiveI = 0.24,
    ): Promise<void> => {
      const bytes = await fetchGlb(`${base}models-exp/lake/weapons/${file}`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const root = gltf.scene;
        root.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.frustumCulled = false;
          const std = m.material as MeshStandardMaterial;
          if (std?.isMeshStandardMaterial) {
            std.roughness = Math.min(0.4, std.roughness || 0.34);
            std.metalness = Math.max(0.38, std.metalness || 0.48);
            if (emissiveHex !== undefined) {
              std.emissive.setHex(emissiveHex);
              std.emissiveIntensity = emissiveI;
            }
          }
        });
        root.position.set(pos[0], pos[1], pos[2]);
        root.rotation.set(rot[0], rot[1], rot[2]);
        root.scale.setScalar(scale);
        group.add(root);
        weaponClones.push(root);
      } catch {
        // Optional cosmetic enhancement; never fail the title scene
      }
    };

    await Promise.all([
      // Tidus's Brotherhood planted heroically in foreground stone catching firelight & aqua sheen
      mountWeapon('brotherhood.glb', [FIRE_X + 1.18, 1.36, FIRE_Z + 0.65], [Math.PI - 0.14, 0.62, 0.16], 1.2, 0x3ac2ff, 0.3),
      // Auron's massive Katana planted beside the firepit framed clearly against the sunset sky gap
      mountWeapon('katana.glb', [FIRE_X - 0.78, 1.48, FIRE_Z - 0.34], [Math.PI + 0.1, -0.44, -0.15], 1.18, 0xffc682, 0.2),
      // Yuna's Summoner Staff leaning cleanly in front of the sculpted fluted Zanarkand column catching firelight
      mountWeapon('staff.glb', [FIRE_X + 2.25, 0.18, FIRE_Z - 0.58], [0.18, -0.35, -0.26], 1.12, 0xffd680, 0.28),
      // Auron's crimson Sake Jug resting in the firelight
      mountWeapon('jug.glb', [FIRE_X - 0.92, 0.22, FIRE_Z + 0.56], [0.14, 0.82, 0.16], 1.06),
    ]);
  });

  // 5. Architectural Ruined Zanarkand Metropolis Skyline (Multi-tiered Art-Deco spires & Twin-Ring Blitzball Stadium!)
  const buildSpire = (x: number, baseY: number, z: number, radius: number, h: number, tiltZ: number): void => {
    const sg = new Group();
    sg.position.set(x, baseY, z);
    sg.rotation.z = tiltZ;

    // Terraced tapered hexagonal/octagonal base
    const tier1 = new Mesh(trackGeo(new CylinderGeometry(radius * 0.86, radius * 1.15, h * 0.45, 8)), ruinTowerMat);
    tier1.position.y = h * 0.225;
    // Setback fluted mid-shaft
    const tier2 = new Mesh(trackGeo(new CylinderGeometry(radius * 0.62, radius * 0.84, h * 0.38, 8)), ruinTowerMat);
    tier2.position.y = h * 0.62;
    // Fractured crown spire ribs
    const crown = new Mesh(trackGeo(new CylinderGeometry(radius * 0.2, radius * 0.56, h * 0.22, 6)), ruinArchMat);
    crown.position.y = h * 0.9;
    crown.rotation.y = 0.5;
    sg.add(tier1, tier2, crown);
    group.add(sg);
  };

  const spireSpecs: readonly [number, number, number, number, number, number][] = [
    [14, -20, -82, 2.5, 21, 0.06],
    [26, -21, -92, 3.1, 29, -0.04],
    [38, -20, -88, 2.3, 18, 0.09],
    [4, -21, -98, 3.2, 26, -0.05],
    [-9, -22, -104, 2.6, 19, 0.05],
    [48, -21, -98, 2.9, 23, -0.07],
    [-22, -22, -96, 2.4, 17, 0.04],
  ];
  for (const [x, y, z, r, h, tilt] of spireSpecs) buildSpire(x, y, z, r, h, tilt);

  // Iconic Distant Ruined Zanarkand Abes Blitzball Stadium Twin-Ring Crown & Ghostly Water-Sphere Core
  const stadiumGroup = new Group();
  stadiumGroup.position.set(22, -4.2, -92);
  stadiumGroup.rotation.set(0.28, -0.36, -0.42);

  const outerStadiumRing = new Mesh(trackGeo(new TorusGeometry(15.8, 0.78, 12, 60, Math.PI * 1.24)), ruinArchMat);
  const innerStadiumRing = new Mesh(trackGeo(new TorusGeometry(13.6, 0.42, 10, 54, Math.PI * 1.12)), ruinArchMat);
  innerStadiumRing.rotation.z = 0.14;

  const blitzGlowCyan = trackMat(
    new MeshBasicMaterial({ color: 0x76e0ff, transparent: true, opacity: 0.46, blending: AdditiveBlending, depthWrite: false }),
  );
  const blitzGlowGold = trackMat(
    new MeshBasicMaterial({ color: 0xffca72, transparent: true, opacity: 0.34, blending: AdditiveBlending, depthWrite: false }),
  );
  const glowTrack = new Mesh(trackGeo(new TorusGeometry(14.8, 0.13, 8, 54, Math.PI * 1.15)), blitzGlowCyan);
  const glowTrack2 = new Mesh(trackGeo(new TorusGeometry(13.2, 0.09, 8, 48, Math.PI * 0.95)), blitzGlowGold);
  glowTrack2.rotation.z = 0.22;

  // Radial stadium structural struts linking the twin arches
  const strutGeo = trackGeo(new CylinderGeometry(0.18, 0.24, 2.35, 6));
  for (let s = 0; s < 9; s++) {
    const sa = (s / 8) * Math.PI * 1.1;
    const strut = new Mesh(strutGeo, ruinArchMat);
    strut.position.set(Math.cos(sa) * 14.7, Math.sin(sa) * 14.7, 0);
    strut.rotation.z = sa - Math.PI / 2;
    stadiumGroup.add(strut);
  }
  stadiumGroup.add(outerStadiumRing, innerStadiumRing, glowTrack, glowTrack2);
  group.add(stadiumGroup);

  // 6. Rising Golden & Cyan Spira Pyreflies + Soft Twilight Horizon Shafts
  const pyreflies = new SpiraPyreflies({
    theme: 'title',
    count: lowEffects ? 100 : 255,
    radius: 22,
    height: 11,
    minY: 0.12,
    center: [FIRE_X + 1.4, 0, FIRE_Z - 7],
    sizeScale: 1.24,
  });
  group.add(pyreflies.points);

  const shafts = createVolumetricShafts(0xffc982, [
    { pos: [20, -6, -78], radius: 6.8, height: 32, tiltZ: -0.25, opacity: 0.065 },
  ]);
  group.add(shafts.group);

  return {
    id: 'zanarkand',
    label: 'Zanarkand Ruins · Campfire',
    group,
    fogColor: 0x2a1f3e,
    fogNear: 26,
    fogFar: 132,
    baseCam: new Vector3(-2.15, 2.02, 3.65),
    baseLook: new Vector3(1.85, 0.92, -7.8),
    update(clock: number): void {
      sky.update(clock);
      pyreflies.update(clock);
      shafts.update(clock);
      emberMat.uniforms['uTime']!.value = clock;
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      const flicker = 0.84 + Math.sin(clock * 8.4) * 0.12 + Math.cos(clock * 13.7) * 0.07 + Math.sin(clock * 21.3) * 0.04;
      fireLight.intensity = 8.4 * flicker;
      coalMat.opacity = 0.84 + 0.14 * flicker;
      glowPoolMat.opacity = 0.56 + 0.18 * flicker;
      brotherhoodGlint.intensity = 2.6 + 0.55 * Math.sin(clock * 2.2);
      blitzGlowCyan.opacity = 0.38 + 0.12 * Math.sin(clock * 1.4);
    },
    dispose(): void {
      disposed = true;
      ruinSlabs?.dispose();
      ruinSlabs = null;
      for (const w of weaponClones) w.removeFromParent();
      weaponClones.length = 0;
      pyreflies.dispose();
      shafts.dispose();
      campfireEnv.dispose();
      sky.dispose();
      stoneMaps.dispose();
      ruinMaps.dispose();
      charcoalTex.dispose();
      fireGlowTex.dispose();
      windowTex.dispose();
      moonKey.dispose();
      horizonRim.dispose();
      hemi.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
