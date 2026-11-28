/**
 * Bespoke Modular 3D Arena — Aboard the Fahrenheit Airship (Evrae).
 *
 * Sunlit high-altitude Al Bhed machina foredeck gliding over racing Spira clouds:
 *  - Riveted steel deck hull flush at `y = 0` with sleek low tapered prow & brass edge coaming
 *  - Sculpted sloped Al Bhed armored bridge superstructure with glowing cyan canopy mullions &
 *    twin raked brass turbine exhaust funnels (ZERO blocky boxes!)
 *  - Swept-back tapered Al Bhed airship wings with actively spinning twin-ring brass turbine rotors
 *  - Multi-layered scrolling GLSL volumetric cloud sea rushing beneath the airship
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
} from 'three';
import { createVolumetricShafts } from '../SpiraSkyDomes.ts';
import { makeDeckMetalPbrMaps, type ModularArenaBuild, type ModularArenaOptions } from './types.ts';

const CLOUD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform vec3 uLitColor;
  uniform vec3 uShadeColor;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.02 + vec2(3.1, 7.4);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float edge = 1.0 - smoothstep(0.45, 0.98, length(p));
    vec2 uv = vUv * vec2(5.5, 4.5) + vec2(-uTime * uSpeed, uTime * uSpeed * 0.14);
    float c1 = fbm(uv);
    float c2 = fbm(uv * 2.15 + vec2(1.7, -0.9));
    float density = smoothstep(0.36, 0.78, c1 * 0.68 + c2 * 0.32);
    vec3 col = mix(uShadeColor, uLitColor, smoothstep(0.35, 0.85, c2));
    float alpha = density * edge * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function buildFahrenheitArena(_opts: ModularArenaOptions = {}): ModularArenaBuild {
  const group = new Group();
  group.name = 'modular-arena:fahrenheit';

  // ExtrudeGeometry emits world-space meter UVs, so fractional repeat (~0.28) produces crisp ~3.5m riveted steel plates.
  const deckMaps = makeDeckMetalPbrMaps(0.28, 0.28);
  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const cloudMats: ShaderMaterial[] = [];
  const turbines: Group[] = [];

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  const steelMat = trackMat(
    new MeshStandardMaterial({
      color: 0x9ab0c4,
      map: deckMaps.map,
      bumpMap: deckMaps.bumpMap,
      bumpScale: 0.14,
      roughness: 0.44,
      metalness: 0.56,
    }),
  );

  const hullDarkMat = trackMat(
    new MeshStandardMaterial({
      color: 0x36495e,
      roughness: 0.48,
      metalness: 0.62,
    }),
  );

  const brassMat = trackMat(
    new MeshStandardMaterial({
      color: 0xdca95d,
      roughness: 0.32,
      metalness: 0.78,
    }),
  );

  const amberGlowMat = trackMat(
    new MeshBasicMaterial({
      color: 0xffc86b,
      transparent: true,
      opacity: 0.68,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  const cyanGlowMat = trackMat(
    new MeshBasicMaterial({
      color: 0x7ceaff,
      transparent: true,
      opacity: 0.72,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  // 1. Sleek Tapered Al Bhed Airship Foredeck Hull FLUSH at y = 0
  const hullShape = new Shape();
  hullShape.moveTo(-11.4, -5.2);
  hullShape.lineTo(3.2, -5.0);
  hullShape.lineTo(8.8, -1.6);
  hullShape.lineTo(10.6, 0.0);
  hullShape.lineTo(8.8, 1.6);
  hullShape.lineTo(3.2, 5.0);
  hullShape.lineTo(-11.4, 5.2);
  hullShape.closePath();

  const deckGeo = trackGeo(
    new ExtrudeGeometry(hullShape, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.16,
      bevelSegments: 2,
    }),
  );
  deckGeo.rotateX(Math.PI / 2);
  const deckMesh = new Mesh(deckGeo, steelMat);
  deckMesh.position.set(0, -0.02, -0.4);
  group.add(deckMesh);

  // Tapered armored lower keel hull strictly underneath the deck (y < -0.8)
  const keelShape = new Shape();
  keelShape.moveTo(-10.8, -4.2);
  keelShape.lineTo(2.4, -4.0);
  keelShape.lineTo(7.4, -1.1);
  keelShape.lineTo(8.6, 0.0);
  keelShape.lineTo(7.4, 1.1);
  keelShape.lineTo(2.4, 4.0);
  keelShape.lineTo(-10.8, 4.2);
  keelShape.closePath();
  const keelGeo = trackGeo(new ExtrudeGeometry(keelShape, { depth: 2.4, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.3, bevelSegments: 2 }));
  keelGeo.rotateX(Math.PI / 2);
  const keel = new Mesh(keelGeo, hullDarkMat);
  keel.position.set(0, -0.95, -0.4);
  group.add(keel);

  // Centerline machina spine plate & glowing recessed energy vents + brass deck cleats
  const centerPlate = new Mesh(trackGeo(new BoxGeometry(15.2, 0.04, 1.25)), hullDarkMat);
  centerPlate.position.set(-1.8, 0.01, -0.4);
  group.add(centerPlate);

  const ventGeo = trackGeo(new PlaneGeometry(2.1, 0.24));
  for (let i = 0; i < 4; i++) {
    const vent = new Mesh(ventGeo, i % 2 === 0 ? cyanGlowMat : amberGlowMat);
    vent.rotation.x = -Math.PI / 2;
    vent.position.set(-6.4 + i * 3.4, 0.035, -0.4);
    group.add(vent);
  }

  // Far-side safety stanchions, angled prow rail & brass deck bollards (-Z side only so camera +Z stays open!)
  const postGeo = trackGeo(new CylinderGeometry(0.048, 0.064, 0.96, 8));
  const bollardGeo = trackGeo(new CylinderGeometry(0.14, 0.18, 0.34, 10));
  for (let x = -9.4; x <= 2.8; x += 2.4) {
    const post = new Mesh(postGeo, brassMat);
    post.position.set(x, 0.48, -5.25);
    group.add(post);
  }
  const rail = new Mesh(trackGeo(new BoxGeometry(12.8, 0.068, 0.075)), brassMat);
  rail.position.set(-3.3, 0.92, -5.25);
  const lowerRail = new Mesh(trackGeo(new BoxGeometry(12.8, 0.04, 0.05)), brassMat);
  lowerRail.position.set(-3.3, 0.48, -5.25);
  group.add(rail, lowerRail);

  for (const [bx, bz] of [
    [4.4, -4.1],
    [7.2, -2.35],
    [4.4, 3.3],
  ] as const) {
    const bol = new Mesh(bollardGeo, brassMat);
    bol.position.set(bx, 0.16, bz);
    group.add(bol);
  }

  // 2. Sculpted Sloped Al Bhed Armored Bridge Superstructure (replaces boxy cube far aft!)
  const bridgeGroup = new Group();
  bridgeGroup.position.set(-11.4, 0, -0.4);
  const bridgeProfile = new Shape();
  bridgeProfile.moveTo(-2.6, 0);
  bridgeProfile.lineTo(2.4, 0);
  bridgeProfile.lineTo(1.5, 2.6);
  bridgeProfile.lineTo(0.2, 3.85);
  bridgeProfile.lineTo(-2.4, 3.6);
  bridgeProfile.closePath();
  const bridgeHullGeo = trackGeo(
    new ExtrudeGeometry(bridgeProfile, {
      depth: 6.8,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.22,
      bevelSegments: 2,
    }),
  );
  bridgeHullGeo.translate(0, 0, -3.4);
  const bridgeHull = new Mesh(bridgeHullGeo, hullDarkMat);
  bridgeGroup.add(bridgeHull);

  // Sloped glowing Al Bhed bridge visor with vertical brass window mullions
  const visor = new Mesh(trackGeo(new BoxGeometry(0.18, 0.92, 4.8)), cyanGlowMat);
  visor.position.set(1.62, 2.25, 0);
  visor.rotation.z = 0.34;
  bridgeGroup.add(visor);
  const mullionGeo = trackGeo(new BoxGeometry(0.24, 1.02, 0.11));
  for (let mz = -1.8; mz <= 1.8; mz += 1.2) {
    const mul = new Mesh(mullionGeo, brassMat);
    mul.position.set(1.64, 2.25, mz);
    mul.rotation.z = 0.34;
    bridgeGroup.add(mul);
  }

  // Twin raked brass machina exhaust funnels & comms antenna mast
  const funnelGeo = trackGeo(new CylinderGeometry(0.32, 0.48, 3.1, 12));
  for (const fz of [-2.0, 2.0]) {
    const funnel = new Mesh(funnelGeo, brassMat);
    funnel.position.set(-0.85, 4.4, fz);
    funnel.rotation.z = 0.26;
    bridgeGroup.add(funnel);
  }
  const mast = new Mesh(trackGeo(new CylinderGeometry(0.06, 0.13, 5.2, 8)), brassMat);
  mast.position.set(-0.2, 6.2, 0);
  const spar = new Mesh(trackGeo(new CylinderGeometry(0.04, 0.04, 2.8, 6)), brassMat);
  spar.rotation.x = Math.PI / 2;
  spar.position.set(-0.2, 7.6, 0);
  bridgeGroup.add(mast, spar);
  group.add(bridgeGroup);

  // 3. Swept-Back Tapered Al Bhed Airship Wings & Actively Spinning Brass Turbine Rotors
  const wingShape = new Shape();
  wingShape.moveTo(-2.4, 0);
  wingShape.lineTo(1.8, 0);
  wingShape.lineTo(0.2, 6.8);
  wingShape.lineTo(-2.8, 6.4);
  wingShape.closePath();
  const sweptWingGeo = trackGeo(new ExtrudeGeometry(wingShape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.1, bevelSegments: 2 }));
  sweptWingGeo.rotateX(Math.PI / 2);

  const nacelleGeo = trackGeo(new CylinderGeometry(1.02, 1.28, 4.6, 20));
  const cowlingRingGeo = trackGeo(new CylinderGeometry(1.16, 1.16, 0.34, 20, 1, true));
  const spinnerGeo = trackGeo(new CylinderGeometry(0.18, 0.42, 0.75, 12));
  const bladeGeo = trackGeo(new BoxGeometry(0.1, 1.92, 0.3));

  for (const side of [-1, 1]) {
    const wing = new Mesh(sweptWingGeo, hullDarkMat);
    wing.position.set(-2.2, -0.42, side * 4.5 - 0.4);
    wing.scale.set(1, 1, side);
    wing.rotation.x = side * 0.06;
    group.add(wing);

    const nacelle = new Mesh(nacelleGeo, steelMat);
    nacelle.rotation.z = Math.PI / 2;
    nacelle.position.set(-1.5, -0.46, side * 8.6 - 0.4);
    group.add(nacelle);

    const ringFront = new Mesh(cowlingRingGeo, brassMat);
    ringFront.rotation.z = Math.PI / 2;
    ringFront.position.set(0.8, -0.46, side * 8.6 - 0.4);
    const ringMid = new Mesh(cowlingRingGeo, brassMat);
    ringMid.rotation.z = Math.PI / 2;
    ringMid.position.set(-1.5, -0.46, side * 8.6 - 0.4);
    group.add(ringFront, ringMid);

    const rotor = new Group();
    rotor.position.set(0.92, -0.46, side * 8.6 - 0.4);
    const spinner = new Mesh(spinnerGeo, brassMat);
    spinner.rotation.z = -Math.PI / 2;
    spinner.position.x = 0.22;
    rotor.add(spinner);
    for (let b = 0; b < 4; b++) {
      const blade = new Mesh(bladeGeo, brassMat);
      blade.rotation.x = (b / 4) * Math.PI;
      rotor.add(blade);
    }
    group.add(rotor);
    turbines.push(rotor);
  }

  // 4. Multi-Layered Scrolling Volumetric Cloud Sea rushing beneath the hull
  const cloudPlaneGeo = trackGeo(new PlaneGeometry(280, 240));
  const cloudLayers: readonly { y: number; speed: number; lit: number; shade: number; opacity: number }[] = [
    { y: -6.2, speed: 0.24, lit: 0xffffff, shade: 0xa2cbed, opacity: 0.72 },
    { y: -14.5, speed: 0.14, lit: 0xf4f9ff, shade: 0x76aadc, opacity: 0.85 },
    { y: -25.0, speed: 0.08, lit: 0xd9ecff, shade: 0x4b7db5, opacity: 0.94 },
  ];
  for (const l of cloudLayers) {
    const mat = trackMat(
      new ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSpeed: { value: l.speed },
          uLitColor: { value: new Color(l.lit) },
          uShadeColor: { value: new Color(l.shade) },
          uOpacity: { value: l.opacity },
        },
      }),
    );
    cloudMats.push(mat);
    const mesh = new Mesh(cloudPlaneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, l.y, -12);
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // 5. Soft Golden High-Altitude Sunlight Shafts
  const shafts = createVolumetricShafts(0xfff1c4, [
    { pos: [6.0, -1.5, -8.5], radius: 4.0, height: 22, tiltZ: -0.32, opacity: 0.09 },
    { pos: [-2.0, -1.5, -10.0], radius: 3.4, height: 20, tiltZ: -0.32, opacity: 0.07 },
  ]);
  group.add(shafts.group);

  return {
    group,
    update(clock: number, dt: number): void {
      for (const m of cloudMats) m.uniforms['uTime']!.value = clock;
      for (const r of turbines) r.rotation.x += dt * 11.5;
      amberGlowMat.opacity = 0.56 + 0.14 * Math.sin(clock * 4.5);
      shafts.update(clock);
    },
    dispose(): void {
      shafts.dispose();
      deckMaps.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
