/**
 * Iconic 3D Final Fantasy X "Listen to my story..." Zanarkand Ruins Campfire Vista
 * (`src/engine/spira3d/ZanarkandCampfireBackdrop.ts`).
 *
 * Renders the unmistakable opening mood of Final Fantasy X in real-time PBR 3D:
 *  - Twilight cliffside stone ruins ledge in the foreground with a live animated campfire
 *    (weathered stone ring, charred crossed logs, glowing ember bed, custom GLSL dancing
 *    flame tongues, rising orange embers & dynamic flickering warm firelight!)
 *  - Real PBR hero weapons from `public/models-exp/lake/weapons/`:
 *      • Tidus's `brotherhood.glb` planted heroically into the stone beside the fire
 *      • Auron's `katana.glb` & `jug.glb` planted on the far side of the stone ring
 *      • Yuna's `staff.glb` resting against a weathered Zanarkand ruin block
 *  - Ruined Zanarkand skyline panorama: shattered Blitzball stadium arches, broken towers
 *    with faint amber/cyan windows, sweeping twilight aqueducts, drifting valley mist,
 *    animated `zanarkand-twilight` sky dome, and golden-blue Spira Pyreflies.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { fetchGlb } from '../lake3d/load.ts';
import { makeStonePbrMaps } from './arenas/types.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, createVolumetricShafts } from './SpiraSkyDomes.ts';

const FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uTime * 7.2 + uv.y * 5.0 + uPhase) * 0.12 * uv.y;
    float pinch = 1.0 - uv.y * 0.65;
    p.x = p.x * pinch + sway;
    p.z += cos(uTime * 6.4 + uv.y * 4.2 + uPhase) * 0.08 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float lick = sin(vUv.y * 10.0 - uTime * 11.0 + uPhase) * 0.14;
    float shape = 1.0 - smoothstep(0.0, 0.95 - vUv.y * 0.72 + lick, cx);
    float vert = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.58, 1.0, vUv.y));
    float mask = clamp(shape * vert, 0.0, 1.0);
    if (mask < 0.02) discard;
    vec3 inner = vec3(1.0, 0.96, 0.72);
    vec3 mid = vec3(1.0, 0.56, 0.16);
    vec3 tip = vec3(0.85, 0.18, 0.08);
    vec3 col = mix(mid, inner, smoothstep(0.45, 0.92, mask * (1.0 - vUv.y * 0.45)));
    col = mix(col, tip, smoothstep(0.55, 0.95, vUv.y));
    gl_FragColor = vec4(col * 1.35, mask * 0.92);
  }
`;

const EMBER_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aSeed;
  varying float vAlpha;
  void main() {
    float t = mod(uTime * (0.45 + aSeed.x * 0.45) + aSeed.y * 5.0, 5.0);
    vec3 p = position;
    p.y += t * 1.15;
    p.x += sin(uTime * 1.8 + aSeed.z * 6.28 + t * 1.4) * (0.18 + t * 0.12);
    p.z += cos(uTime * 1.5 + aSeed.x * 6.28 + t * 1.2) * (0.15 + t * 0.1);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((16.0 + aSeed.x * 16.0) / max(1.0, -mv.z), 1.8, 5.5);
    vAlpha = smoothstep(0.0, 0.45, t) * (1.0 - smoothstep(3.2, 5.0, t));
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

  const stoneMaps = makeStonePbrMaps('#49455c', '#7a708c', '#1e1c2b', 4, 701);
  const ruinMaps = makeStonePbrMaps('#353149', '#61587a', '#161424', 3, 702);

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const weaponClones: Object3D[] = [];
  let disposed = false;

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Animated Zanarkand Twilight Sky Dome + Calibrated Twilight Lighting
  const sky = createSpiraSkyDome('zanarkand-twilight', 220);
  group.add(sky.mesh);

  const moonKey = new DirectionalLight(0xa8c8ff, 1.45);
  moonKey.position.set(-14, 18, 12);
  const horizonRim = new DirectionalLight(0xffb56e, 1.85);
  horizonRim.position.set(16, 8, -22);
  const hemi = new HemisphereLight(0x6474b8, 0x24192b, 0.95);
  group.add(moonKey, horizonRim, hemi);

  const stoneMat = trackMat(
    new MeshStandardMaterial({
      color: 0x76708a,
      map: stoneMaps.map,
      bumpMap: stoneMaps.bumpMap,
      bumpScale: 0.16,
      roughness: 0.84,
      metalness: 0.08,
    }),
  );

  const ruinMat = trackMat(
    new MeshStandardMaterial({
      color: 0x45415e,
      map: ruinMaps.map,
      bumpMap: ruinMaps.bumpMap,
      bumpScale: 0.14,
      roughness: 0.86,
      metalness: 0.1,
    }),
  );

  const charredWoodMat = trackMat(new MeshStandardMaterial({ color: 0x261a15, roughness: 0.95, metalness: 0.02 }));
  const coalMat = trackMat(
    new MeshBasicMaterial({
      color: 0xff6b1c,
      transparent: true,
      opacity: 0.92,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  // 2. Foreground Zanarkand Cliffside Ruins Ledge (positioned on the right two-thirds!)
  const FIRE_X = 2.6;
  const FIRE_Z = -3.4;

  const plateau = new Mesh(trackGeo(new CylinderGeometry(7.2, 5.4, 2.6, 28)), stoneMat);
  plateau.position.set(FIRE_X + 0.6, -1.32, FIRE_Z + 0.2);
  group.add(plateau);

  // Weathered low ruined Zanarkand parapet & broken stone blocks framing the camp
  const slabGeo = trackGeo(new BoxGeometry(1.9, 0.34, 1.25));
  for (const [sx, sy, sz, ry] of [
    [FIRE_X + 2.8, 0.14, FIRE_Z - 1.4, -0.35],
    [FIRE_X - 2.4, 0.12, FIRE_Z - 1.9, 0.42],
    [FIRE_X + 3.6, 0.36, FIRE_Z + 0.6, -0.85],
  ] as const) {
    const slab = new Mesh(slabGeo, stoneMat);
    slab.position.set(sx, sy, sz);
    slab.rotation.y = ry;
    group.add(slab);
  }

  // Weathered broken Zanarkand column stub behind the right edge (Yuna's staff leans here!)
  const stub = new Mesh(trackGeo(new CylinderGeometry(0.46, 0.56, 2.3, 12)), stoneMat);
  stub.position.set(FIRE_X + 2.55, 1.12, FIRE_Z - 1.35);
  stub.rotation.z = 0.06;
  group.add(stub);

  // 3. The Iconic Campfire: Stone Ring, Crossed Logs, Glowing Embers, 3D GLSL Flame Tongues & Flickering Firelight
  const rockGeo = trackGeo(new DodecahedronGeometry(0.24, 0));
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const stone = new Mesh(rockGeo, stoneMat);
    stone.position.set(FIRE_X + Math.cos(a) * 0.72, 0.12, FIRE_Z + Math.sin(a) * 0.72);
    stone.scale.set(1.1 + (i % 3) * 0.18, 0.72, 0.95);
    stone.rotation.set(i * 0.4, a, i * 0.2);
    group.add(stone);
  }

  const logGeo = trackGeo(new CylinderGeometry(0.08, 0.11, 1.15, 8));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const log = new Mesh(logGeo, charredWoodMat);
    log.position.set(FIRE_X + Math.cos(a) * 0.22, 0.18, FIRE_Z + Math.sin(a) * 0.22);
    log.rotation.set(0.95, a, 0.42);
    group.add(log);
  }

  const coalBed = new Mesh(trackGeo(new CylinderGeometry(0.52, 0.58, 0.12, 16)), coalMat);
  coalBed.position.set(FIRE_X, 0.07, FIRE_Z);
  group.add(coalBed);

  const flameGeo = trackGeo(new PlaneGeometry(0.95, 1.45, 6, 12));
  const flameMats: ShaderMaterial[] = [];
  for (let i = 0; i < 3; i++) {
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
          uPhase: { value: i * 2.1 },
        },
      }),
    );
    flameMats.push(fm);
    const flame = new Mesh(flameGeo, fm);
    flame.position.set(FIRE_X, 0.76, FIRE_Z);
    flame.rotation.y = (i / 3) * Math.PI;
    flame.scale.setScalar(i === 0 ? 1.05 : 0.88);
    group.add(flame);
  }

  const fireLight = new PointLight(0xff8c38, 7.2, 14);
  fireLight.position.set(FIRE_X, 1.15, FIRE_Z);
  const brotherhoodGlint = new PointLight(0x6ce4ff, 2.2, 4.5);
  brotherhoodGlint.position.set(FIRE_X + 1.15, 1.05, FIRE_Z + 0.65);
  group.add(fireLight, brotherhoodGlint);

  // Rising glowing campfire embers
  const emberCount = lowEffects ? 35 : 75;
  const ePos = new Float32Array(emberCount * 3);
  const eSeed = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.45;
    ePos[i * 3] = FIRE_X + Math.cos(a) * r;
    ePos[i * 3 + 1] = 0.35;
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
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();
    const mountWeapon = async (
      file: string,
      pos: readonly [number, number, number],
      rot: readonly [number, number, number],
      scale: number,
      emissiveHex?: number,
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
            std.roughness = Math.min(0.42, std.roughness || 0.35);
            std.metalness = Math.max(0.35, std.metalness || 0.45);
            if (emissiveHex !== undefined) {
              std.emissive.setHex(emissiveHex);
              std.emissiveIntensity = 0.22;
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

    // Remember: lake weapons have origin at grip and +Y toward tip -> flip X by PI to plant blade into stone!
    await Promise.all([
      mountWeapon('brotherhood.glb', [FIRE_X + 1.15, 1.38, FIRE_Z + 0.62], [Math.PI - 0.14, 0.65, 0.16], 1.18, 0x38b8ff),
      mountWeapon('katana.glb', [FIRE_X - 1.32, 1.56, FIRE_Z - 0.48], [Math.PI + 0.1, -0.55, -0.14], 1.12),
      mountWeapon('staff.glb', [FIRE_X + 2.25, 0.25, FIRE_Z - 0.95], [0.22, -0.45, -0.28], 1.05, 0xffd680),
      mountWeapon('jug.glb', [FIRE_X - 0.95, 0.26, FIRE_Z + 0.58], [0.15, 0.8, 0.18], 1.05),
    ]);
  });

  // 5. Distant Panoramic Ruined Zanarkand Skyline across the Twilight Valley (z = -72..-118)
  // Scaled to sit low and majestic across the horizon valley — NEVER giant close vertical bars!
  const ruinWinAmber = trackMat(
    new MeshBasicMaterial({ color: 0xffc272, transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false }),
  );
  const ruinWinCyan = trackMat(
    new MeshBasicMaterial({ color: 0x76d8ff, transparent: true, opacity: 0.38, blending: AdditiveBlending, depthWrite: false }),
  );
  const towerGeo = trackGeo(new BoxGeometry(1, 1, 1));
  const cityTowers: readonly [number, number, number, number, number, number, number][] = [
    [16, -18, -82, 3.8, 17, 3.8, 0.08],
    [25, -19, -92, 4.4, 24, 4.4, -0.05],
    [35, -18, -88, 3.6, 15, 3.6, 0.11],
    [6, -19, -98, 4.8, 22, 4.8, -0.04],
    [-6, -20, -104, 4.2, 16, 4.2, 0.06],
    [44, -19, -96, 4.5, 19, 4.5, -0.08],
    [-19, -20, -96, 4.0, 14, 4.0, 0.05],
  ];
  cityTowers.forEach(([x, y, z, w, h, d, tilt], idx) => {
    const t = new Mesh(towerGeo, ruinMat);
    t.position.set(x, y + h * 0.5, z);
    t.scale.set(w, h, d);
    t.rotation.z = tilt;
    group.add(t);

    // Subtle tiny distant amber/cyan ruin embers rather than thick neon strips
    const dot = new Mesh(towerGeo, idx % 2 === 0 ? ruinWinAmber : ruinWinCyan);
    dot.position.set(x, y + h * 0.68, z + d * 0.52);
    dot.scale.set(w * 0.18, 0.55, 0.15);
    dot.rotation.z = tilt;
    group.add(dot);
  });

  // Iconic Distant Shattered Zanarkand Blitzball Stadium Great Ring rising softly out of the valley mist
  const blitzArch = new Mesh(trackGeo(new TorusGeometry(15.5, 0.72, 12, 54, Math.PI * 1.18)), ruinMat);
  blitzArch.position.set(22, -4.5, -94);
  blitzArch.rotation.set(0.28, -0.38, -0.45);
  group.add(blitzArch);

  const blitzGlowArc = new Mesh(trackGeo(new TorusGeometry(14.9, 0.12, 8, 48, Math.PI * 1.08)), ruinWinCyan);
  blitzGlowArc.position.copy(blitzArch.position);
  blitzGlowArc.rotation.copy(blitzArch.rotation);
  group.add(blitzGlowArc);

  // 6. Rising Golden & Cyan Spira Pyreflies drifting across the Ruins & Campfire
  const pyreflies = new SpiraPyreflies({
    theme: 'title',
    count: lowEffects ? 95 : 240,
    radius: 22,
    height: 11,
    minY: 0.1,
    center: [FIRE_X + 1.5, 0, FIRE_Z - 7],
    sizeScale: 1.22,
  });
  group.add(pyreflies.points);

  const shafts = createVolumetricShafts(0xffc982, [
    { pos: [20, -6, -78], radius: 6.5, height: 32, tiltZ: -0.25, opacity: 0.06 },
  ]);
  group.add(shafts.group);

  return {
    id: 'zanarkand',
    label: 'Zanarkand Ruins · Campfire',
    group,
    fogColor: 0x16142c,
    fogNear: 24,
    fogFar: 135,
    // Slightly elevated vantage looking down past the glowing campfire & Brotherhood over the twilight valley
    baseCam: new Vector3(-2.1, 2.08, 3.65),
    baseLook: new Vector3(1.85, 0.92, -7.8),
    update(clock: number): void {
      sky.update(clock);
      pyreflies.update(clock);
      shafts.update(clock);
      emberMat.uniforms['uTime']!.value = clock;
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      const flicker = 0.84 + Math.sin(clock * 8.4) * 0.12 + Math.cos(clock * 13.7) * 0.07 + Math.sin(clock * 21.3) * 0.04;
      fireLight.intensity = 7.4 * flicker;
      coalMat.opacity = 0.78 + 0.18 * flicker;
      brotherhoodGlint.intensity = 2.1 + 0.45 * Math.sin(clock * 2.2);
    },
    dispose(): void {
      disposed = true;
      for (const w of weaponClones) w.removeFromParent();
      weaponClones.length = 0;
      pyreflies.dispose();
      shafts.dispose();
      sky.dispose();
      stoneMaps.dispose();
      ruinMaps.dispose();
      moonKey.dispose();
      horizonRim.dispose();
      hemi.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
