/**
 * Authentic 3D Final Fantasy X "Listen to my story..." Zanarkand Ruins Campfire Vista
 * (`src/engine/spira3d/ZanarkandCampfireBackdrop.ts`).
 *
 * Built with real Square Enix FFX HD Remaster assets + modern filmic lighting & shadows:
 *  - Real FFX HD Zanarkand Ruins Campfire stage (`models-exp/spira-stages/stage-zkrn00.glb`)
 *    oriented upright (`rotation.x = Math.PI`), with the iconic ruined Zanarkand metropolis,
 *    shattered viaducts, and cliffside hearth framing the twilight sky dome
 *  - Real FFX HD signature weapons (`models-exp/spira-hd/{tidus,auron,yuna}-weapon.glb`:
 *    Brotherhood, Auron's Katana, Yuna's Summoner Staff) planted beside the firepit catching
 *    flickering warm firelight, Brotherhood's aqua crystal glint, and dynamic shadows
 *  - Animated 5-tongue GLSL campfire flames, cracked glowing charcoal ember bed, knotted
 *    charred logs, rising embers, volumetric twilight horizon glow, and Spira Pyreflies
 */

import {
  AdditiveBlending,
  AnimationMixer,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { fetchGlb } from '../lake3d/load.ts';
import { disposeSkeletonsUnder } from '../skeletons.ts';
import { computePosedBox } from './Spira3dStage.ts';
import { patchBrotherhoodWater, patchSpiraPbr, SpiraStudioEnv, updateBrotherhoodWater } from './SpiraCharacterLook.ts';
import { SpiraContactShadows } from './SpiraContactShadows.ts';
import { spiraBaseUrl } from './SpiraAssetUrl.ts';
import { SpiraLivingWorld } from './SpiraLivingWorld.ts';
import { SpiraPyreflies } from './SpiraPyreflies.ts';
import { createSpiraSkyDome, createVolumetricShafts } from './SpiraSkyDomes.ts';
import { patchSpiraStagePbr, updateSpiraStageTime } from './SpiraStageLook.ts';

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
    g.addColorStop(0.0, 'rgba(255, 165, 65, 0.62)');
    g.addColorStop(0.45, 'rgba(255, 102, 28, 0.25)');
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

  float fHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float fNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
      mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fFbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * fNoise(p);
      p = p * 2.08 + vec2(3.1, 1.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    vec2 nUv = vec2(vUv.x * 3.4 + uPhase, vUv.y * 4.2 - uTime * 3.6);
    float turb = fFbm(nUv);
    float turb2 = fFbm(nUv * 2.1 - vec2(0.0, uTime * 2.4));
    float width = (0.86 - vUv.y * 0.74) * (0.72 + 0.56 * turb);
    float edge = 1.0 - smoothstep(width * 0.25, max(0.05, width), cx);
    float lick = smoothstep(0.18 + vUv.y * 0.52, 0.76, turb * 0.68 + turb2 * 0.38);
    float vert = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.45, 0.98, vUv.y));
    float mask = clamp(edge * vert * (0.45 + 0.85 * lick), 0.0, 1.0);
    if (mask < 0.025) discard;
    vec3 core = vec3(1.0, 0.92, 0.66);
    vec3 mid = vec3(1.0, 0.44, 0.08);
    vec3 outer = vec3(0.76, 0.11, 0.03);
    float hot = smoothstep(0.46, 0.95, mask * (1.0 - vUv.y * 0.55));
    vec3 col = mix(outer, mid, smoothstep(0.08, 0.55, mask));
    col = mix(col, core, hot);
    gl_FragColor = vec4(col * (1.08 + hot * 0.42), mask * 0.76);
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

const HEAT_SHIMMER_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float sway = sin(uTime * 3.8 + uv.y * 5.2) * 0.085 * uv.y;
    p.x += sway;
    p.z += cos(uTime * 3.1 + uv.y * 4.4) * 0.06 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const HEAT_SHIMMER_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float hHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hHash(i), hHash(i + vec2(1.0, 0.0)), u.x), mix(hHash(i + vec2(0.0, 1.0)), hHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float radial = 1.0 - smoothstep(0.1, 0.96, cx);
    float vert = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float w1 = hNoise(vec2(vUv.x * 5.0, vUv.y * 4.5 - uTime * 2.4));
    float w2 = hNoise(vec2(vUv.x * 9.5 + 2.1, vUv.y * 8.0 - uTime * 3.6));
    float wisp = smoothstep(0.32, 0.86, w1 * 0.6 + w2 * 0.4);
    float alpha = radial * vert * wisp * 0.24;
    if (alpha < 0.008) discard;
    vec3 col = mix(vec3(1.0, 0.52, 0.16), vec3(1.0, 0.84, 0.52), w2);
    gl_FragColor = vec4(col, alpha);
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
  /** Optional orbit pivot for Cinema View drag-orbit (defaults to baseLook). */
  readonly orbitPivot?: Vector3;
  setPointer?(nx: number, ny: number): void;
  setFocusedSubject?(id: string | null): void;
  update(clock: number, dt: number): void;
  dispose(): void;
}

interface HeroMaterialState {
  mat: MeshStandardMaterial;
  baseEmissive: Color;
  baseIntensity: number;
}

interface CampfireHeroSlot {
  id: string;
  wrapper: Group;
  fit: Group;
  baseScale: number;
  baseYaw: number;
  x: number;
  z: number;
  radius: number;
  height: number;
  phase: number;
  headBone: Object3D | null;
  materials: HeroMaterialState[];
  focusWeight: number;
}

export function buildZanarkandCampfireVista(lowEffects = false): TitleVistaHandle {
  const group = new Group();
  group.name = 'title-vista:zanarkand-campfire';

  const charcoalTex = makeCharcoalTexture();
  const fireGlowTex = makeFireGlowTexture();

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const loadedRoots: Object3D[] = [];
  const mixers: AnimationMixer[] = [];
  const heroSlots: CampfireHeroSlot[] = [];
  let stagePivotRef: Object3D | null = null;
  let focusedSubjectId: string | null = null;
  let disposed = false;

  const shadows = new SpiraContactShadows();
  group.add(shadows.group);

  const groundRay = new Raycaster();
  const rayOrigin = new Vector3();
  const rayDown = new Vector3(0, -1, 0);
  const sampleGroundY = (x: number, z: number, fallback: number): number => {
    if (!stagePivotRef) return fallback;
    stagePivotRef.updateMatrixWorld(true);
    rayOrigin.set(x, 6.0, z);
    groundRay.set(rayOrigin, rayDown);
    const hits = groundRay.intersectObject(stagePivotRef, true);
    for (const h of hits) {
      if (h.point.y > -1.5 && h.point.y < 3.5) return h.point.y;
    }
    return fallback;
  };
  const regroundHeroes = (): void => {
    for (const h of heroSlots) {
      const gy = sampleGroundY(h.x, h.z, 0.14);
      h.wrapper.position.y = gy;
    }
  };

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Animated Zanarkand Twilight Sky Dome + Campfire Studio IBL
  const sky = createSpiraSkyDome('zanarkand-twilight', 480);
  const campfireEnv = new SpiraStudioEnv('campfire');
  const origCampSky = sky.mesh.onBeforeRender;
  sky.mesh.onBeforeRender = (renderer, scene, camera, geometry, material, batch) => {
    origCampSky.call(sky.mesh, renderer, scene, camera, geometry, material, batch);
    if (!campfireEnv.ready) campfireEnv.build(renderer, scene, camera);
  };
  group.add(sky.mesh);

  // Calibrated twilight moonlight + sunset horizon rim + real 2048x2048 shadows
  const moonKey = new DirectionalLight(0xb8d4ff, 1.55);
  moonKey.position.set(-14, 20, 14);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(lowEffects ? 1024 : 2048, lowEffects ? 1024 : 2048);
  moonKey.shadow.camera.near = 1;
  moonKey.shadow.camera.far = 55;
  moonKey.shadow.camera.left = -12;
  moonKey.shadow.camera.right = 12;
  moonKey.shadow.camera.top = 12;
  moonKey.shadow.camera.bottom = -12;
  moonKey.shadow.bias = -0.0005;
  moonKey.shadow.normalBias = 0.025;

  const horizonRim = new DirectionalLight(0xffa458, 1.6);
  horizonRim.position.set(16, 11, -24);
  const hemi = new HemisphereLight(0x7c8fd6, 0x38263b, 0.95);
  group.add(moonKey, horizonRim, hemi);

  // World anchor for the iconic cliffside campfire (aligned directly to real stage-zkrn00 FBXASC057_0Shape!)
  const FIRE_X = 2.4;
  const FIRE_Z = -3.6;

  // 2. Glowing Charcoal Pit, 5-Tongue Animated GLSL Flames & Rising Embers (seated directly inside stage-zkrn00's real FFX logs!)
  const coalMat = trackMat(
    new MeshBasicMaterial({
      map: charcoalTex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
  );
  const coalBed = new Mesh(trackGeo(new PlaneGeometry(1.18, 1.18)), coalMat);
  coalBed.rotation.x = -Math.PI / 2;
  coalBed.position.set(FIRE_X, -0.02, FIRE_Z);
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
  const glowPool = new Mesh(trackGeo(new PlaneGeometry(4.8, 4.8)), glowPoolMat);
  glowPool.rotation.x = -Math.PI / 2;
  glowPool.position.set(FIRE_X, -0.05, FIRE_Z);
  group.add(glowPool);

  const flameGeo = trackGeo(new PlaneGeometry(0.96, 1.54, 6, 14));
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
    flame.position.set(FIRE_X + Math.cos(offA) * offR, 0.56 + (i === 0 ? 0.06 : -0.04), FIRE_Z + Math.sin(offA) * offR);
    flame.rotation.y = (i / 5) * Math.PI;
    flame.scale.setScalar(i === 0 ? 1.06 : 0.74 + (i % 2) * 0.14);
    group.add(flame);
  }

  // Rising convective campfire heat-haze shimmer wisps directly above the flames
  const heatMat = trackMat(
    new ShaderMaterial({
      vertexShader: HEAT_SHIMMER_VERT,
      fragmentShader: HEAT_SHIMMER_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: { uTime: { value: 0 } },
    }),
  );
  const heatGeo = trackGeo(new PlaneGeometry(1.18, 1.95, 4, 12));
  for (let i = 0; i < 2; i++) {
    const heat = new Mesh(heatGeo, heatMat);
    heat.position.set(FIRE_X, 1.55, FIRE_Z);
    heat.rotation.y = i * (Math.PI * 0.5) + 0.35;
    group.add(heat);
  }

  const fireLight = new PointLight(0xff842e, 11.8, 24, 1.42);
  fireLight.position.set(FIRE_X, 1.12, FIRE_Z);
  fireLight.castShadow = !lowEffects;
  if (!lowEffects) {
    fireLight.shadow.mapSize.set(1024, 1024);
    fireLight.shadow.camera.near = 0.25;
    fireLight.shadow.camera.far = 16;
    fireLight.shadow.bias = -0.0012;
    fireLight.shadow.normalBias = 0.025;
  }
  const cliffWarmBounce = new PointLight(0xff9c4c, 3.4, 26, 1.4);
  cliffWarmBounce.position.set(FIRE_X - 0.8, 2.3, FIRE_Z + 3.6);
  const brotherhoodGlint = new PointLight(0x6ae6ff, 3.4, 6.2, 1.5);
  brotherhoodGlint.position.set(FIRE_X + 1.15, 1.05, FIRE_Z + 0.65);
  const focusFireHighlight = new PointLight(0xff9b42, 0, 5.5, 1.45);
  focusFireHighlight.position.set(FIRE_X, 1.4, FIRE_Z);
  group.add(fireLight, cliffWarmBounce, brotherhoodGlint, focusFireHighlight);

  // Invisible low-poly raycast hit proxy material for responsive Guardian & planted weapon selection
  const hitProxyMat = trackMat(
    new MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );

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

  // 2b. Yuna's Iconic Besaid Summoner Staff (sculpted PBR rosewood shaft, hammered gold crescent head & Fayth crystal orb)
  const yunaStaff = new Group();
  yunaStaff.name = 'spira:yuna-summoner-staff';
  const staffWoodMat = trackMat(
    new MeshStandardMaterial({ color: 0x4b2a1c, roughness: 0.68, metalness: 0.02 }),
  );
  const staffGoldMat = trackMat(
    new MeshStandardMaterial({
      color: 0xe8c474,
      roughness: 0.24,
      metalness: 0.88,
      emissive: 0x3a2409,
      emissiveIntensity: 0.45,
    }),
  );
  const staffSilkMat = trackMat(
    new MeshStandardMaterial({ color: 0xd94b6b, roughness: 0.92, metalness: 0.0, side: DoubleSide }),
  );
  const staffOrbMat = trackMat(
    new MeshStandardMaterial({
      color: 0x7ef2ff,
      roughness: 0.14,
      metalness: 0.15,
      emissive: 0x40d8ff,
      emissiveIntensity: 1.45,
    }),
  );
  patchSpiraPbr(staffWoodMat, { biome: 'campfire', role: 'hero', surface: 'leather', hasAuthoredPbr: true });
  patchSpiraPbr(staffGoldMat, { biome: 'campfire', role: 'hero', surface: 'metal', hasAuthoredPbr: true });
  patchSpiraPbr(staffSilkMat, { biome: 'campfire', role: 'hero', surface: 'cloth', hasAuthoredPbr: true });

  const addStaffPart = (geo: BufferGeometry, mat: MeshStandardMaterial, pos: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]): Mesh => {
    const m = new Mesh(trackGeo(geo), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    yunaStaff.add(m);
    return m;
  };
  // Tapered rosewood shaft planted into Zanarkand soil
  addStaffPart(new CylinderGeometry(0.022, 0.017, 1.56, 14), staffWoodMat, [0, 0.78, 0]);
  // Gold ferrule rings + crimson silk grip wrap
  addStaffPart(new CylinderGeometry(0.026, 0.026, 0.22, 14), staffSilkMat, [0, 0.96, 0]);
  addStaffPart(new TorusGeometry(0.032, 0.0085, 10, 20), staffGoldMat, [0, 1.08, 0], [Math.PI / 2, 0, 0]);
  addStaffPart(new TorusGeometry(0.034, 0.009, 10, 20), staffGoldMat, [0, 1.44, 0], [Math.PI / 2, 0, 0]);
  // Lotus bell collar at top of shaft
  addStaffPart(new CylinderGeometry(0.068, 0.026, 0.12, 16), staffGoldMat, [0, 1.52, 0]);
  // Iconic curved gold Besaid crescent arch cradling the glowing cerulean Fayth orb
  addStaffPart(new TorusGeometry(0.135, 0.018, 12, 28, Math.PI * 1.42), staffGoldMat, [0.015, 1.67, 0], [0, 0, -Math.PI * 0.22]);
  // Secondary ornate outer gold flourish
  addStaffPart(new TorusGeometry(0.072, 0.011, 10, 22, Math.PI * 1.3), staffGoldMat, [-0.07, 1.77, 0], [0, 0, Math.PI * 0.52]);
  // Glowing aqua Besaid Fayth crystal suspended inside the crescent
  addStaffPart(new OctahedronGeometry(0.052, 1), staffOrbMat, [0.015, 1.68, 0], [0.25, 0.4, 0.15]);
  addStaffPart(new SphereGeometry(0.028, 12, 12), staffGoldMat, [0.135, 1.76, 0]);
  // Softly draped crimson-pink summoner ribbon below collar
  addStaffPart(new PlaneGeometry(0.055, 0.34, 2, 6), staffSilkMat, [-0.04, 1.32, 0.015], [0.08, 0.35, 0.24]);
  addStaffPart(new PlaneGeometry(0.042, 0.28, 2, 6), staffSilkMat, [0.035, 1.34, -0.015], [-0.06, -0.25, -0.20]);

  yunaStaff.position.set(FIRE_X + 0.48, 0.14, FIRE_Z - 0.44);
  yunaStaff.rotation.set(0.05, -0.45, 0.12);
  yunaStaff.userData['campfireFocusId'] = 'staff';
  const staffHitProxy = new Mesh(trackGeo(new CylinderGeometry(0.15, 0.14, 1.78, 8)), hitProxyMat);
  staffHitProxy.position.set(0, 0.9, 0);
  staffHitProxy.userData['campfireFocusId'] = 'staff';
  staffHitProxy.userData['campfireHitProxy'] = true;
  yunaStaff.add(staffHitProxy);
  group.add(yunaStaff);

  // 3. Stream Real Square Enix FFX HD Zanarkand Ruins Stage + Weapons + ALL 7 Guardians IN PARALLEL!
  const base = spiraBaseUrl();
  void import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
    const loader = new GLTFLoader();

    // 3a. Real FFX HD Zanarkand Ruins Campfire Stage (`stage-zkrn00.glb`)
    const loadStage = async (): Promise<void> => {
      const stageBytes = await fetchGlb(`${base}models-exp/spira-stages/stage-zkrn00.glb`);
      if (!stageBytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(stageBytes, '');
        if (disposed) return;
        const root = gltf.scene;
        root.name = 'ffx-hd:stage-zkrn00';
        // Rotate from FFX Y-down `(x, y, z)` to Three.js Y-up `(x, -y, -z)` so ruined Zanarkand towers rise straight ahead at -Z!
        root.rotation.x = Math.PI;
        const ffxSky = root.getObjectByName('sky');
        if (ffxSky) ffxSky.visible = false;

        root.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.frustumCulled = false;
          m.receiveShadow = true;
          m.castShadow = false;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              const hasPbr = Boolean(std.normalMap || std.roughnessMap || std.metalnessMap);
              if (hasPbr) {
                std.roughness = 1.0;
                std.metalness = 1.0;
                std.envMapIntensity = 0.78;
                if (std.normalMap) std.normalMap.anisotropy = 8;
                if (std.roughnessMap) std.roughnessMap.anisotropy = 8;
              } else {
                std.roughness = 0.82;
                std.metalness = 0.08;
                std.envMapIntensity = 0.45;
              }
              std.side = DoubleSide;
              if (std.map) {
                std.map.anisotropy = 8;
                std.emissive.setRGB(0.035, 0.03, 0.045);
                std.emissiveMap = std.map;
                std.emissiveIntensity = 1.0;
              }
              patchSpiraStagePbr(std, 'campfire');
            }
          }
        });

        // Rotate gently around Y so the ruined Zanarkand skyscrapers frame the center-right sky behind the campfire!
        const pivot = new Group();
        pivot.name = 'ffx-hd:stage-zkrn00-pivot';
        const stageScale = 2.6;
        root.scale.setScalar(stageScale);
        root.updateMatrixWorld(true);
        const hearth = root.getObjectByName('FBXASC057_0Shape');
        if (hearth) {
          const hb = new Box3().setFromObject(hearth);
          const hc = hb.getCenter(new Vector3());
          root.position.set(-hc.x, -hb.max.y + 0.22, -hc.z);
        } else {
          root.position.set(-1.43, -0.25, -5.72);
        }
        pivot.add(root);
        pivot.position.set(FIRE_X, 0, FIRE_Z);
        pivot.rotation.y = -0.98;
        group.add(pivot);
        loadedRoots.push(pivot);
        stagePivotRef = pivot;
        regroundHeroes();
      } catch (e) {
        console.warn('[title] failed to parse stage-zkrn00.glb:', e);
      }
    };

    // 3b. Real Square Enix FFX HD Weapons beside the Campfire (Brotherhood, Auron's Katana, Wakka's Blitzball)
    const mountHdWeapon = async (
      weaponId: 'brotherhood' | 'katana' | 'blitzball',
      rel: string,
      pos: readonly [number, number, number],
      rot: readonly [number, number, number],
      scale: number,
    ): Promise<void> => {
      const bytes = await fetchGlb(`${base}${rel}`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const root = gltf.scene;
        root.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          m.frustumCulled = false;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              std.side = DoubleSide;
              if (std.map) std.map.anisotropy = 8;
              if (std.normalMap) std.normalMap.anisotropy = 8;
              if (std.emissiveMap) {
                std.emissive.setRGB(1, 1, 1);
                std.emissiveIntensity = 1.45;
              }
              patchSpiraPbr(std, { biome: 'campfire', role: 'hero', surface: 'weapon', hasAuthoredPbr: true });
              if (rel.includes('tidus-weapon')) patchBrotherhoodWater(std);
            }
          }
        });
        root.rotation.set(rot[0], rot[1], rot[2]);
        root.scale.setScalar(scale);

        const weaponWrapper = new Group();
        weaponWrapper.name = `campfire-weapon:${weaponId}`;
        weaponWrapper.position.set(pos[0], pos[1], pos[2]);
        weaponWrapper.userData['campfireFocusId'] = weaponId;
        weaponWrapper.add(root);

        const proxyGeo =
          weaponId === 'blitzball'
            ? trackGeo(new SphereGeometry(0.26, 10, 8))
            : trackGeo(new CylinderGeometry(0.16, 0.14, weaponId === 'katana' ? 1.38 : 1.24, 8));
        const proxy = new Mesh(proxyGeo, hitProxyMat);
        proxy.position.set(0, weaponId === 'blitzball' ? 0.06 : -0.28, 0);
        proxy.userData['campfireFocusId'] = weaponId;
        proxy.userData['campfireHitProxy'] = true;
        weaponWrapper.add(proxy);

        group.add(weaponWrapper);
        loadedRoots.push(weaponWrapper);
      } catch {
        // Non-fatal cosmetic weapon mount
      }
    };

    // 3c. Living Zanarkand Campfire Vigil: ALL 7 Square Enix FFX HD Guardians breathing quietly around the fire!
    const mountCampfireHero = async (
      id: 'tidus' | 'yuna' | 'auron' | 'wakka' | 'lulu' | 'kimahri' | 'rikku',
      x: number,
      z: number,
      yaw: number,
      targetHeight: number,
      tempo: number,
      phaseOffset: number,
      preferClip: 'victory_loop' | 'idle' = 'victory_loop',
    ): Promise<void> => {
      const bytes = await fetchGlb(`${base}models-exp/spira-hd/${id}.glb`);
      if (!bytes || disposed) return;
      try {
        const gltf = await loader.parseAsync(bytes, '');
        if (disposed) return;
        const body = gltf.scene;
        let headBone: Object3D | null = null;
        const heroMatSet = new Set<MeshStandardMaterial>();
        body.traverse((o) => {
          if (!headBone && /head|neck/i.test(o.name) && (o as { isBone?: boolean }).isBone) {
            headBone = o;
          }
          const m = o as Mesh;
          if (!m.isMesh) return;
          const rawMats = Array.isArray(m.material) ? m.material : [m.material];
          if (rawMats.every((mat) => /cloth_ribbon/i.test(mat?.name || ''))) {
            m.visible = false;
            return;
          }
          m.frustumCulled = false;
          m.castShadow = true;
          m.receiveShadow = true;
          for (const mat of rawMats) {
            const std = mat as MeshStandardMaterial;
            if (std?.isMeshStandardMaterial) {
              std.side = DoubleSide;
              if (std.map) std.map.anisotropy = 8;
              if (std.normalMap) std.normalMap.anisotropy = 8;
              const skinBoost = /(?:^|[^a-z])(?:sss|skin|face|flesh|body)(?:[^a-z]|$)/i.test(std.name || '');
              patchSpiraPbr(std, { biome: 'campfire', role: 'hero', skinBoost, hasAuthoredPbr: true });
              heroMatSet.add(std);
            }
          }
        });
        const heroMaterials: HeroMaterialState[] = [...heroMatSet].map((mat) => ({
          mat,
          baseEmissive: mat.emissive.clone(),
          baseIntensity: mat.emissiveIntensity,
        }));

        let mixer: AnimationMixer | null = null;
        if (gltf.animations.length > 0) {
          mixer = new AnimationMixer(body);
          // Prefer calm upright `victory_loop` stance (or `idle` for Lulu's regal upright posture) at the campfire vigil!
          const pick =
            gltf.animations.find((c) => c.name.toLowerCase() === preferClip) ??
            gltf.animations.find((c) => /^victory_loop$/i.test(c.name)) ??
            gltf.animations.find((c) => /^idle$/i.test(c.name)) ??
            gltf.animations[0]!;
          const act = mixer.clipAction(pick);
          act.setLoop(LoopRepeat, Infinity);
          act.timeScale = tempo;
          act.play();
          mixer.update(0.15 + phaseOffset);
          mixers.push(mixer);
        }

        const box = computePosedBox(body);
        const fit = new Group();
        let baseScale = 1;
        if (!box.isEmpty()) {
          const size = box.getSize(new Vector3());
          const center = box.getCenter(new Vector3());
          baseScale = targetHeight / Math.max(size.y, 0.1);
          body.position.set(-center.x, -box.min.y, -center.z);
          fit.scale.setScalar(baseScale);
        }
        fit.add(body);

        const wrapper = new Group();
        wrapper.name = `campfire-hero:${id}`;
        wrapper.position.set(x, sampleGroundY(x, z, 0.14), z);
        wrapper.rotation.y = yaw;
        wrapper.userData['campfireFocusId'] = id;
        wrapper.add(fit);

        const hitR = id === 'kimahri' ? 0.36 : id === 'auron' ? 0.30 : 0.28;
        const heroHitProxy = new Mesh(trackGeo(new CylinderGeometry(hitR, hitR, targetHeight * 1.02, 8)), hitProxyMat);
        heroHitProxy.position.set(0, targetHeight * 0.51, 0);
        heroHitProxy.userData['campfireFocusId'] = id;
        heroHitProxy.userData['campfireHitProxy'] = true;
        wrapper.add(heroHitProxy);

        group.add(wrapper);
        loadedRoots.push(wrapper);
        heroSlots.push({
          id,
          wrapper,
          fit,
          baseScale,
          baseYaw: yaw,
          x,
          z,
          radius: id === 'kimahri' ? 0.68 : id === 'auron' ? 0.62 : 0.52,
          height: targetHeight,
          phase: phaseOffset,
          headBone,
          materials: heroMaterials,
          focusWeight: 0,
        });
        regroundHeroes();
      } catch {
        // Non-fatal cosmetic campfire vigil cast
      }
    };

    // Wave 1 (Simultaneous parallel fetch — 2x faster cold CDN arrival!): Stage + Iconic Weapons + Lead Trio (Auron, Yuna, Tidus)
    await Promise.all([
      loadStage(),
      mountHdWeapon('brotherhood', 'models-exp/spira-hd/tidus-weapon.glb', [FIRE_X + 0.94, 0.92, FIRE_Z + 0.48], [0.06, 0.35, -Math.PI / 2 + 0.14], 0.094),
      mountHdWeapon('katana', 'models-exp/spira-hd/auron-weapon.glb', [FIRE_X - 1.10, 1.04, FIRE_Z + 0.04], [-0.06, 0.28, -Math.PI / 2 - 0.12], 0.098),
      mountHdWeapon('blitzball', 'models-exp/spira-hd/wakka-weapon.glb', [FIRE_X - 0.78, 0.17, FIRE_Z + 0.86], [0.24, 0.65, -0.18], 0.118),
      mountCampfireHero('auron', FIRE_X - 1.48, FIRE_Z - 1.05, 0.58, 1.80, 0.58, 1.5),
      mountCampfireHero('yuna', FIRE_X + 0.12, FIRE_Z - 1.58, 0.04, 1.58, 0.62, 0.8),
      mountCampfireHero('tidus', FIRE_X + 1.62, FIRE_Z - 0.72, -0.68, 1.72, 0.60, 0.0),
    ]);
    regroundHeroes();

    // Wave 2 (Seamless background arrival): Complete the Full 7-Guardian Amphitheater Semicircle (zero overlapping silhouettes!)
    if (!disposed && !lowEffects) {
      await Promise.all([
        mountCampfireHero('wakka', FIRE_X - 2.18, FIRE_Z - 1.72, 0.72, 1.84, 0.58, 0.4),
        mountCampfireHero('lulu', FIRE_X - 0.68, FIRE_Z - 2.28, 0.28, 1.66, 0.58, 1.1, 'idle'),
        mountCampfireHero('rikku', FIRE_X + 1.24, FIRE_Z - 2.02, -0.38, 1.54, 0.64, 1.9),
        mountCampfireHero('kimahri', FIRE_X + 2.86, FIRE_Z - 1.15, -0.92, 2.06, 0.54, 0.6),
      ]);
      regroundHeroes();
    }
  });

  // 4. Rising Golden & Cyan Spira Pyreflies + Soft Twilight Horizon Shafts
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
    { pos: [18, -4, -74], radius: 7.5, height: 36, tiltZ: -0.25, opacity: 0.07 },
  ]);
  const livingWorld = new SpiraLivingWorld({ theme: 'campfire', lowEffects });
  group.add(shafts.group, livingWorld.group);

  let vortexTargetX = FIRE_X;
  let vortexTargetY = 1.6;
  let vortexTargetZ = FIRE_Z - 0.8;
  let vortexEnergy = 0;
  let focusLightStrength = 0;
  const focusWarmColor = new Color(0xff9238);
  const scratchEmissive = new Color();
  const scratchVec = new Vector3();

  const setFocusedSubject = (id: string | null): void => {
    focusedSubjectId = id;
  };
  group.userData['campfireBackdrop'] = { setFocusedSubject };

  return {
    id: 'zanarkand',
    label: 'Zanarkand Ruins · Campfire',
    group,
    fogColor: 0x221936,
    fogNear: 55,
    fogFar: 320,
    baseCam: new Vector3(-2.15, 2.08, 3.65),
    baseLook: new Vector3(1.85, 1.05, -8.5),
    orbitPivot: new Vector3(FIRE_X, 0.95, FIRE_Z - 0.5),
    setPointer(nx: number, ny: number): void {
      vortexTargetX = FIRE_X + nx * 4.2;
      vortexTargetY = 1.65 - ny * 1.45;
      vortexTargetZ = FIRE_Z - 0.5 - ny * 1.2;
      vortexEnergy = 1.0;
    },
    setFocusedSubject,
    update(clock: number, dt: number): void {
      updateSpiraStageTime(clock);
      updateBrotherhoodWater(clock);
      sky.update(clock);
      if (vortexEnergy > 0.005) {
        vortexEnergy = Math.max(0, vortexEnergy - dt * 0.45);
      }
      pyreflies.setVortex(vortexTargetX, vortexTargetY, vortexTargetZ, vortexEnergy * 0.95);
      pyreflies.update(clock);
      shafts.update(clock);
      livingWorld.update(clock, dt);
      heatMat.uniforms['uTime']!.value = clock;
      emberMat.uniforms['uTime']!.value = clock;
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      for (const mx of mixers) mx.update(dt);

      const flicker = 0.84 + Math.sin(clock * 8.4) * 0.12 + Math.cos(clock * 13.7) * 0.07 + Math.sin(clock * 21.3) * 0.04;
      const focusFadeStep = 1 - Math.exp(-Math.max(dt, 0) * 5.5);
      let focusedSlot: CampfireHeroSlot | null = null;

      shadows.beginFrame();
      for (const h of heroSlots) {
        // Gentle phase-offset breathing & quiet vigil gaze life around the fire
        const breath = Math.sin(clock * 1.48 + h.phase * 1.95) * 0.0075;
        h.fit.scale.set(h.baseScale * (1 - breath * 0.2), h.baseScale * (1 + breath), h.baseScale * (1 - breath * 0.2));
        h.fit.rotation.z = Math.sin(clock * 0.54 + h.phase * 1.45) * 0.0085;
        h.fit.rotation.x = Math.cos(clock * 0.41 + h.phase * 1.1) * 0.0065;
        const glance = Math.sin(clock * 0.34 + h.phase * 2.3) * 0.032;
        h.wrapper.rotation.y = h.baseYaw + glance * (1 - h.focusWeight * 0.55);
        if (h.headBone) {
          h.headBone.rotation.y += Math.sin(clock * 0.46 + h.phase * 2.6) * 0.048 * (1 - h.focusWeight * 0.4);
          h.headBone.rotation.x += Math.sin(clock * 0.32 + h.phase * 1.3) * 0.02;
        }

        const isFocused = focusedSubjectId === h.id;
        if (isFocused) focusedSlot = h;
        const prevWeight = h.focusWeight;
        h.focusWeight += ((isFocused ? 1 : 0) - h.focusWeight) * focusFadeStep;
        if (h.focusWeight > 0.003 || prevWeight > 0.003) {
          const emberPulse = Math.max(0, Math.sin(clock * 5.2 + h.phase) * 0.5 + 0.5) * 0.35 + flicker * 0.65;
          const highlight = h.focusWeight * (0.02 + 0.024 * emberPulse);
          for (const ms of h.materials) {
            if (h.focusWeight <= 0.003) {
              ms.mat.emissive.copy(ms.baseEmissive);
              ms.mat.emissiveIntensity = ms.baseIntensity;
            } else {
              scratchEmissive.copy(ms.baseEmissive).lerp(focusWarmColor, Math.min(0.28, highlight * 2.0));
              ms.mat.emissive.copy(scratchEmissive);
              ms.mat.emissiveIntensity = Math.max(ms.baseIntensity, ms.baseIntensity + highlight * 0.7);
            }
          }
        }

        shadows.sync(h.id, h.wrapper.position.x, h.wrapper.position.y, h.wrapper.position.z, h.radius, 0.85);
      }
      shadows.endFrame();

      // Warm firelight flicker highlight grazing the focused Guardian from the hearth direction
      focusLightStrength += ((focusedSlot ? 1 : 0) - focusLightStrength) * focusFadeStep;
      if (focusedSlot) {
        const dx = FIRE_X - focusedSlot.wrapper.position.x;
        const dz = FIRE_Z - focusedSlot.wrapper.position.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const tx = focusedSlot.wrapper.position.x + (dx / len) * 0.82;
        const ty = focusedSlot.wrapper.position.y + focusedSlot.height * 0.72 + Math.sin(clock * 7.4) * 0.05;
        const tz = focusedSlot.wrapper.position.z + (dz / len) * 0.82;
        focusFireHighlight.position.lerp(scratchVec.set(tx, ty, tz), focusFadeStep * 1.4);
      }
      focusFireHighlight.intensity = focusLightStrength * (1.65 + 0.65 * flicker);

      fireLight.intensity = 11.8 * flicker;
      // Subtle dancing flame centroid makes sword, staff & guardian shadows breathe organically across the ground!
      fireLight.position.set(
        FIRE_X + Math.sin(clock * 6.3) * 0.075,
        1.08 + Math.cos(clock * 9.1) * 0.06,
        FIRE_Z + Math.cos(clock * 5.7) * 0.065,
      );
      coalMat.opacity = 0.84 + 0.14 * flicker;
      glowPoolMat.opacity = 0.56 + 0.18 * flicker;
      brotherhoodGlint.intensity = 2.8 + 0.65 * Math.sin(clock * 2.2);
    },
    dispose(): void {
      disposed = true;
      for (const mx of mixers) mx.stopAllAction();
      mixers.length = 0;
      for (const r of loadedRoots) {
        disposeSkeletonsUnder(r);
        r.removeFromParent();
      }
      loadedRoots.length = 0;
      heroSlots.length = 0;
      shadows.dispose();
      livingWorld.dispose();
      pyreflies.dispose();
      shafts.dispose();
      campfireEnv.dispose();
      sky.dispose();
      charcoalTex.dispose();
      fireGlowTex.dispose();
      fireLight.dispose();
      cliffWarmBounce.dispose();
      brotherhoodGlint.dispose();
      focusFireHighlight.dispose();
      moonKey.dispose();
      horizonRim.dispose();
      hemi.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      delete group.userData['campfireBackdrop'];
      group.removeFromParent();
    },
  };
}
