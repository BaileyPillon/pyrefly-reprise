/**
 * Bespoke Modular 3D Arena — Mt. Gagazet: The Prominence (Seymour Flux & Mortiorchis).
 *
 * Painterly PBR alpine pass engineered to Lake Macalania's organic terrain standard:
 *  - Continuous vertex-displaced FBM + ridged alpine mountain range & snowbank rim
 *    (modeled directly on `lake3d/shore.ts` — ZERO cone pyramids or low-poly blobs!)
 *  - Organic snow clearing flush at `y = 0` framed by real Meshy PBR snowdrifts & stone slabs
 *  - Slender carved Ronso granite Fayth stelae with subtle glowing Spiran cyan-gold glyphs
 *  - Wind-whipped Spiran cloth prayer banners (GLSL flutter) & horizontal alpine snow squall
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
} from 'three';
import { loadProps, type Props } from '../../lake3d/props.ts';
import { createVolumetricShafts } from '../SpiraSkyDomes.ts';
import { makeSnowPbrMaps, makeStonePbrMaps, type ModularArenaBuild, type ModularArenaOptions } from './types.ts';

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
    x = x * 2.04 + 5.7;
    y = y * 2.04 + 2.9;
    a *= 0.5;
  }
  return s;
}
function ridged(x: number, y: number): number {
  let s = 0;
  let a = 0.58;
  for (let i = 0; i < 4; i++) {
    s += a * (1 - Math.abs(vnoise(x, y) * 2 - 1));
    x = x * 2.12 + 3.4;
    y = y * 2.12 + 8.1;
    a *= 0.5;
  }
  return s;
}

/** Lake Macalania-grade vertex-colored ridged alpine mountain amphitheater surrounding Gagazet pass. */
function buildGagazetTerrain(segments = 160, rings = 48): { geo: BufferGeometry; mat: MeshStandardMaterial; mesh: Mesh } {
  const inner = 11.5;
  const outer = 175;
  const positions = new Float32Array((segments + 1) * (rings + 1) * 3);
  const colors = new Float32Array(positions.length);
  const snowCol = new Color(0x9bb8d6);
  const peakCol = new Color(0xd9ecff);
  const rockCol = new Color(0x233349);
  const tmp = new Color();

  let k = 0;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const r = inner + (outer - inner) * Math.pow(t, 1.65);
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      // High jagged peaks behind Seymour (-Z) and flanks (±X); open cliff drop-off on camera side (+Z)!
      const north = 0.5 + 0.5 * Math.cos(a);
      const side = Math.abs(Math.sin(a));
      const southMask = Math.max(0, -Math.cos(a)); // 1 toward +Z camera side
      let h = -0.05;
      if (southMask > 0.65 && r < 24) {
        // Dramatic alpine abyss drop-off on the camera side
        h = -Math.pow((r - inner) / 10, 1.4) * 5.0 * (southMask - 0.65) * 2.8;
      } else {
        const bias = Math.max(0.08, north * 1.15 + side * 0.55 - southMask * 0.92);
        const nearDrift = (1 - Math.exp(-(r - inner) / 9)) * (1.2 + 3.2 * fbm(x * 0.09, z * 0.09));
        const farRange = Math.pow(Math.max(0, (r - 22) / 120), 1.18);
        const peaks = farRange * (18 + 52 * ridged(x * 0.022 + 2.1, z * 0.022 + 5.4)) * bias;
        h = nearDrift * bias + peaks - 0.08;
      }
      positions[k] = x;
      positions[k + 1] = h;
      positions[k + 2] = z;

      const steep = Math.min(1, Math.max(0, ridged(x * 0.055, z * 0.055) - 0.48));
      tmp.copy(snowCol).lerp(peakCol, Math.min(1, Math.max(0, h / 32))).lerp(rockCol, steep * Math.min(1, Math.max(0, h / 14)) * 0.72);
      colors[k] = tmp.r;
      colors[k + 1] = tmp.g;
      colors[k + 2] = tmp.b;
      k += 3;
    }
  }

  const index: number[] = [];
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * (segments + 1) + i;
      const b = a + 1;
      const c = a + segments + 1;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, fog: true });
  const mesh = new Mesh(geo, mat);
  mesh.name = 'gagazet-alpine-terrain';
  mesh.frustumCulled = false;
  return { geo, mat, mesh };
}

const BANNER_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    float flutter = (1.0 - uv.y);
    float wave = sin(uv.y * 7.5 - uTime * 5.2 + uPhase) * 0.22 + sin(uv.x * 4.0 + uTime * 7.4) * 0.07;
    pos.z += wave * flutter * flutter;
    pos.x += (0.16 + 0.12 * sin(uTime * 3.1 + uPhase)) * flutter;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const BANNER_FRAG = /* glsl */ `
  uniform vec3 uFabric;
  uniform vec3 uTrim;
  varying vec2 vUv;
  void main() {
    float border = step(vUv.x, 0.11) + step(0.89, vUv.x) + step(vUv.y, 0.08);
    float emblem = smoothstep(0.13, 0.09, abs(length(vUv - vec2(0.5, 0.52)) - 0.17));
    vec3 col = mix(uFabric, uTrim, clamp(border + emblem, 0.0, 1.0));
    float shade = 0.72 + 0.28 * vUv.y;
    gl_FragColor = vec4(col * shade, 1.0);
  }
`;

const SNOW_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aSeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.x = mod(p.x + uTime * (2.6 + aSeed.x * 2.2) + 22.0, 44.0) - 22.0;
    p.y = mod(p.y - uTime * (1.2 + aSeed.y * 1.4) + 14.0, 14.0);
    p.z += sin(uTime * 1.5 + aSeed.z * 6.28) * 0.65;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((15.0 + aSeed.x * 15.0) / max(1.0, -mv.z), 1.5, 5.0);
    vAlpha = smoothstep(0.0, 1.8, p.y) * (1.0 - smoothstep(11.5, 14.0, p.y)) * 0.68;
  }
`;

const SNOW_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(0.86, 0.94, 1.0, soft * vAlpha);
  }
`;

export function buildGagazetArena(opts: ModularArenaOptions = {}): ModularArenaBuild {
  const group = new Group();
  group.name = 'modular-arena:gagazet';

  const snowMaps = makeSnowPbrMaps(5);
  const monolithMaps = makeStonePbrMaps('#4d6078', '#8aa5c4', '#212f42', 2, 412);

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const bannerMats: ShaderMaterial[] = [];
  let lakeProps: Props | null = null;
  let disposed = false;

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Organic Snow Clearing at y = 0 + Ridged Alpine Mountain Amphitheater
  const snowMat = trackMat(
    new MeshStandardMaterial({
      color: 0xd0e3f6,
      map: snowMaps.map,
      bumpMap: snowMaps.bumpMap,
      bumpScale: 0.06,
      roughness: 0.78,
      metalness: 0.03,
    }),
  );
  const clearing = new Mesh(trackGeo(new CircleGeometry(13.5, 64)), snowMat);
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.set(0, -0.01, -0.5);
  group.add(clearing);

  const terrain = buildGagazetTerrain(opts.quality === 'low' ? 96 : 160, opts.quality === 'low' ? 30 : 48);
  trackGeo(terrain.geo);
  trackMat(terrain.mat);
  group.add(terrain.mesh);

  // 2. Real High-Detail Meshy PBR Snowdrifts & Weathered Stone Slabs from `models-exp/lake/props/`
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  void loadProps({
    base,
    placements: [
      { prop: 'drift', at: [-11.5, -10.5], scale: 5.5, yaw: 0.6, sink: 0.7 },
      { prop: 'drift', at: [12.5, -10.0], scale: 6.0, yaw: 2.3, sink: 0.8 },
      { prop: 'drift', at: [0.5, -14.0], scale: 6.8, yaw: 1.4, sink: 1.0 },
      { prop: 'slabs', at: [-7.2, -5.5], scale: 1.65, yaw: 0.7, sink: 0.06 },
      { prop: 'slabs', at: [8.4, -5.2], scale: 1.75, yaw: 2.5, sink: 0.06 },
      { prop: 'slabs', at: [-4.0, -9.2], scale: 1.5, yaw: 1.9, sink: 0.06 },
      { prop: 'crystals', at: [-9.8, -6.8], scale: 2.2, yaw: 1.2, sink: 0.2 },
      { prop: 'crystals', at: [10.4, -6.2], scale: 2.4, yaw: 3.1, sink: 0.2 },
    ],
  }).then((p) => {
    if (disposed) return p.dispose();
    lakeProps = p;
    group.add(p.group);
  });

  // 3. Slender Carved Ronso Fayth Granite Stelae framing Seymour's approach
  const monolithMat = trackMat(
    new MeshStandardMaterial({
      color: 0x627791,
      map: monolithMaps.map,
      bumpMap: monolithMaps.bumpMap,
      bumpScale: 0.14,
      roughness: 0.76,
      metalness: 0.12,
    }),
  );
  const runeGlowMat = trackMat(
    new MeshBasicMaterial({
      color: 0x8be8ff,
      transparent: true,
      opacity: 0.62,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const steleBaseGeo = trackGeo(new CylinderGeometry(0.82, 1.02, 0.55, 6));
  const steleShaftGeo = trackGeo(new CylinderGeometry(0.32, 0.64, 5.4, 6));
  const steleRuneGeo = trackGeo(new BoxGeometry(0.08, 3.2, 0.45));
  const steleSpots: readonly [number, number, number, number][] = [
    [-6.6, 0, -6.8, 0.35],
    [7.6, 0, -6.4, -0.42],
    [2.6, 0, -10.2, -0.1],
    [-2.8, 0, -10.0, 0.16],
  ];
  for (const [x, y, z, yaw] of steleSpots) {
    const sGroup = new Group();
    sGroup.position.set(x, y, z);
    sGroup.rotation.y = yaw;
    const sBase = new Mesh(steleBaseGeo, monolithMat);
    sBase.position.y = 0.27;
    const shaft = new Mesh(steleShaftGeo, monolithMat);
    shaft.position.y = 3.1;
    const rune = new Mesh(steleRuneGeo, runeGlowMat);
    rune.position.set(0, 2.85, 0.25);
    sGroup.add(sBase, shaft, rune);
    group.add(sGroup);
  }

  // 4. Wind-Whipped Spiran Ronso Prayer Banners (GLSL flutter)
  const woodMat = trackMat(new MeshStandardMaterial({ color: 0x4c372a, roughness: 0.9, metalness: 0.05 }));
  const poleGeo = trackGeo(new CylinderGeometry(0.05, 0.075, 4.4, 8));
  const armGeo = trackGeo(new CylinderGeometry(0.035, 0.035, 1.05, 6));
  const clothGeo = trackGeo(new PlaneGeometry(0.76, 2.2, 8, 16));
  const bannerSpots: readonly [number, number, number, number, number][] = [
    [-8.2, 0, -3.2, 0.45, 0.0],
    [8.6, 0, -2.9, -0.5, 1.9],
    [-4.8, 0, -8.5, 0.25, 3.4],
    [5.4, 0, -8.2, -0.3, 4.7],
  ];
  for (const [x, y, z, yaw, phase] of bannerSpots) {
    const bGroup = new Group();
    bGroup.position.set(x, y, z);
    bGroup.rotation.y = yaw;
    const pole = new Mesh(poleGeo, woodMat);
    pole.position.y = 2.2;
    pole.rotation.z = 0.06;
    const arm = new Mesh(armGeo, woodMat);
    arm.position.set(0.42, 4.18, 0);
    arm.rotation.z = Math.PI / 2;

    const bMat = trackMat(
      new ShaderMaterial({
        vertexShader: BANNER_VERT,
        fragmentShader: BANNER_FRAG,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPhase: { value: phase },
          uFabric: { value: new Color(0x1b3c6e) },
          uTrim: { value: new Color(0xe8c474) },
        },
      }),
    );
    bannerMats.push(bMat);
    const cloth = new Mesh(clothGeo, bMat);
    cloth.position.set(0.42, 3.02, 0);
    bGroup.add(pole, arm, cloth);
    group.add(bGroup);
  }

  // 5. Wind-Driven Alpine Snow Squall Particles
  const snowCount = opts.quality === 'low' ? 140 : 320;
  const snowPos = new Float32Array(snowCount * 3);
  const snowSeed = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 44;
    snowPos[i * 3 + 1] = Math.random() * 14;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 28 - 2;
    snowSeed[i * 3] = Math.random();
    snowSeed[i * 3 + 1] = Math.random();
    snowSeed[i * 3 + 2] = Math.random();
  }
  const snowGeo = trackGeo(new BufferGeometry());
  snowGeo.setAttribute('position', new BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSeed', new BufferAttribute(snowSeed, 3));
  const snowPartMat = trackMat(
    new ShaderMaterial({
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  const snowPoints = new Points(snowGeo, snowPartMat);
  snowPoints.frustumCulled = false;
  group.add(snowPoints);

  // 6. Cold Moonlit Volumetric Light Shafts behind Seymour Flux
  const shafts = createVolumetricShafts(0x9ed8ff, [
    { pos: [2.8, -0.5, -6.5], radius: 3.4, height: 18, tiltZ: -0.22, opacity: 0.12 },
    { pos: [-3.5, -0.5, -8.2], radius: 2.8, height: 16, tiltZ: -0.22, opacity: 0.09 },
  ]);
  group.add(shafts.group);

  return {
    group,
    update(clock: number): void {
      snowPartMat.uniforms['uTime']!.value = clock;
      for (const m of bannerMats) m.uniforms['uTime']!.value = clock;
      runeGlowMat.opacity = 0.52 + 0.16 * Math.sin(clock * 2.1);
      shafts.update(clock);
    },
    dispose(): void {
      disposed = true;
      lakeProps?.dispose();
      lakeProps = null;
      shafts.dispose();
      snowMaps.dispose();
      monolithMaps.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
