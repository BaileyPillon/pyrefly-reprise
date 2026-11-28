/**
 * Bespoke Modular 3D Arena — Dream's End: Inside Sin (Braska's Final Aeon & Yu Pagodas).
 *
 * Climactic FFX finale platform floating in Sin's fiery amber-crimson core:
 *  - Shattered circular obsidian-crystal Blitzball battle platform flush at `y = 0` with
 *    wet planar reflections & glowing golden-cyan pyrefly fissures (`SpiraReflectiveFloor('obsidian-wet')`)
 *  - Sculpted beveled fractured obsidian rim ring (ZERO uniform pentagon rim rocks!)
 *  - Distant hovering ruined Zanarkand Blitzball towers & glowing sphere-ring arches in the Sin abyss
 *  - Balanced atmospheric pyrefly light curtains (rich amber-crimson contrast, ZERO whiteout bloom!)
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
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
  TorusGeometry,
} from 'three';
import { SpiraReflectiveFloor } from '../SpiraReflectiveFloor.ts';
import { createVolumetricShafts } from '../SpiraSkyDomes.ts';
import { makeStonePbrMaps, type ModularArenaBuild, type ModularArenaOptions } from './types.ts';

const WATERFALL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATERFALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float edge = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
    float vert = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
    float streak1 = sin(vUv.x * 24.0 + sin(vUv.y * 5.0 - uTime * 2.1)) * 0.5 + 0.5;
    float streak2 = sin(vUv.x * 38.0 - uTime * 1.3 + vUv.y * 11.0) * 0.5 + 0.5;
    float stream = pow(streak1 * 0.65 + streak2 * 0.35, 2.2);
    vec3 col = mix(uColorA, uColorB, vUv.y);
    float alpha = edge * vert * stream * 0.22;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const EMBER_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aSeed;
  varying float vAlpha;
  varying float vWarm;
  void main() {
    vec3 p = position;
    float t = mod(uTime * (0.45 + aSeed.x * 0.55) + aSeed.y * 12.0, 12.0);
    p.y = -2.0 + t * 1.45;
    p.x += sin(uTime * 1.1 + aSeed.z * 6.28) * 0.9;
    p.z += cos(uTime * 0.9 + aSeed.x * 6.28) * 0.9;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((18.0 + aSeed.x * 20.0) / max(1.0, -mv.z), 2.0, 6.2);
    vAlpha = smoothstep(0.0, 2.0, t) * (1.0 - smoothstep(9.0, 12.0, t));
    vWarm = aSeed.z;
  }
`;

const EMBER_FRAG = /* glsl */ `
  varying float vAlpha;
  varying float vWarm;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.05, d);
    vec3 col = mix(vec3(1.0, 0.52, 0.18), vec3(0.55, 0.92, 1.0), step(0.76, vWarm));
    gl_FragColor = vec4(col * 1.15, core * vAlpha * 0.78);
  }
`;

export function buildDreamsEndArena(opts: ModularArenaOptions = {}): ModularArenaBuild {
  const group = new Group();
  group.name = 'modular-arena:dreams-end';

  const obsidianMaps = makeStonePbrMaps('#261d2b', '#4d3138', '#120a14', 4, 611);
  const ruinMaps = makeStonePbrMaps('#3a2732', '#704440', '#180d14', 3, 612);

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const orbiters: Array<{ obj: Group; baseY: number; phase: number; bobSpeed: number; spinSpeed: number }> = [];

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  const obsidianMat = trackMat(
    new MeshStandardMaterial({
      color: 0x342638,
      map: obsidianMaps.map,
      bumpMap: obsidianMaps.bumpMap,
      bumpScale: 0.16,
      roughness: 0.52,
      metalness: 0.28,
    }),
  );

  const ruinMat = trackMat(
    new MeshStandardMaterial({
      color: 0x4b333a,
      map: ruinMaps.map,
      bumpMap: ruinMaps.bumpMap,
      bumpScale: 0.14,
      roughness: 0.76,
      metalness: 0.16,
    }),
  );

  const amberGlowMat = trackMat(
    new MeshBasicMaterial({
      color: 0xffa742,
      transparent: true,
      opacity: 0.58,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  const cyanGlowMat = trackMat(
    new MeshBasicMaterial({
      color: 0x76e8ff,
      transparent: true,
      opacity: 0.52,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  // 1. Shattered Obsidian-Crystal Blitzball Battle Platform at y = 0 + Clean Beveled Stone Rim
  const floor = new SpiraReflectiveFloor({
    preset: 'obsidian-wet',
    radius: 14.8,
    quality: opts.quality ?? 'high',
    segments: 64,
  });
  group.add(floor.mesh);

  const underRock = new Mesh(trackGeo(new CylinderGeometry(15.2, 8.2, 5.2, 32)), obsidianMat);
  underRock.position.y = -2.64;
  group.add(underRock);

  const rimCollar = new Mesh(trackGeo(new TorusGeometry(14.95, 0.42, 10, 64)), obsidianMat);
  rimCollar.rotation.x = Math.PI / 2;
  rimCollar.position.y = -0.08;
  group.add(rimCollar);

  const rimGlow = new Mesh(trackGeo(new TorusGeometry(14.75, 0.08, 8, 64)), amberGlowMat);
  rimGlow.rotation.x = Math.PI / 2;
  rimGlow.position.y = 0.05;
  group.add(rimGlow);

  // 2. Iconic Floating Ruined Zanarkand Blitzball Stadium Spires & Glowing Goal Rings (pushed back cleanly!)
  const towerGeo = trackGeo(new BoxGeometry(3.2, 18, 3.2));
  const blitzRingGeo = trackGeo(new TorusGeometry(7.2, 0.34, 10, 48));
  const spireTopGeo = trackGeo(new CylinderGeometry(0.45, 2.2, 6.8, 6));

  const towerSpecs: readonly [number, number, number, number, number][] = [
    [-28, 3.5, -38, 0.22, 1.05],
    [30, 5.5, -36, -0.28, 1.15],
    [-6, 8.2, -52, 0.12, 1.3],
    [16, 3.2, -46, -0.16, 0.95],
    [-38, 1.8, -18, 0.32, 0.85],
    [40, 2.4, -16, -0.34, 0.9],
  ];
  for (let i = 0; i < towerSpecs.length; i++) {
    const [x, y, z, tilt, scale] = towerSpecs[i]!;
    const tGroup = new Group();
    tGroup.position.set(x, y, z);
    tGroup.rotation.set(tilt * 0.4, i * 0.7, tilt);
    tGroup.scale.setScalar(scale);

    const shaft = new Mesh(towerGeo, ruinMat);
    const cap = new Mesh(spireTopGeo, obsidianMat);
    cap.position.y = 12.2;
    tGroup.add(shaft, cap);

    if (i < 3) {
      const ring = new Mesh(blitzRingGeo, i === 2 ? cyanGlowMat : amberGlowMat);
      ring.position.set(0, 5.5, 0);
      ring.rotation.set(0.42, i * 0.9, 0.28);
      tGroup.add(ring);
    }

    group.add(tGroup);
    orbiters.push({ obj: tGroup, baseY: y, phase: i * 1.4, bobSpeed: 0.32 + (i % 3) * 0.1, spinSpeed: (i % 2 === 0 ? 1 : -1) * 0.03 });
  }

  // 3. Subtle Golden-Amber Pyrefly Waterfalls in the Deep Sin Core (balanced opacity so bloom stays crisp!)
  const fallGeo = trackGeo(new PlaneGeometry(14, 34));
  const fallMat = trackMat(
    new ShaderMaterial({
      vertexShader: WATERFALL_VERT,
      fragmentShader: WATERFALL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new Color(0xd96822) },
        uColorB: { value: new Color(0x6ad6ff) },
      },
    }),
  );
  for (const [fx, fz, ry] of [
    [-20, -56, 0.24],
    [6, -64, 0],
    [28, -54, -0.28],
  ] as const) {
    const fall = new Mesh(fallGeo, fallMat);
    fall.position.set(fx, 11, fz);
    fall.rotation.y = ry;
    group.add(fall);
  }

  // 4. Rising Molten Sin-Core Ember & Pyrefly Sparks
  const emberCount = opts.quality === 'low' ? 110 : 240;
  const ePos = new Float32Array(emberCount * 3);
  const eSeed = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 5 + Math.random() * 24;
    ePos[i * 3] = Math.cos(ang) * rad;
    ePos[i * 3 + 1] = 0;
    ePos[i * 3 + 2] = Math.sin(ang) * rad - 4;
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

  // 5. Controlled Fiery Amber Volumetric Columns behind Braska's Final Aeon
  const shafts = createVolumetricShafts(0xe8863c, [
    { pos: [2.2, -1.0, -7.5], radius: 3.8, height: 22, tiltZ: -0.16, opacity: 0.08 },
    { pos: [10.0, -1.0, -9.5], radius: 3.0, height: 19, tiltZ: -0.2, opacity: 0.06 },
  ]);
  group.add(shafts.group);

  return {
    group,
    update(clock: number, dt: number): void {
      floor.update(clock);
      shafts.update(clock);
      fallMat.uniforms['uTime']!.value = clock;
      emberMat.uniforms['uTime']!.value = clock;
      for (const o of orbiters) {
        o.obj.position.y = o.baseY + Math.sin(clock * o.bobSpeed + o.phase) * 0.72;
        o.obj.rotation.y += dt * o.spinSpeed;
      }
    },
    dispose(): void {
      floor.dispose();
      shafts.dispose();
      obsidianMaps.dispose();
      ruinMaps.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
