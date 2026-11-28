/**
 * Bespoke Modular 3D Arena — Aboard the Fahrenheit Airship (Evrae).
 *
 * Sunlit high-altitude Al Bhed machina foredeck gliding over racing Spira clouds:
 *  - Riveted steel deck hull flush at `y = 0` with a sleek, LOW tapered prow nose (flush below
 *    `y = 0` so Evrae and the open sky lane are 100% unobstructed!)
 *  - Brushed steel & brass deck paneling, subtle recessed Al Bhed turbine vents, far-side brass rail
 *  - Twin outboard Al Bhed wing-nacelles with actively spinning brass turbine rotors
 *  - Multi-layered scrolling GLSL volumetric cloud sea rushing beneath the airship
 *  - Soft distant sunlit horizon cloud banks (ZERO primitive cones!)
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
      roughness: 0.52,
      metalness: 0.58,
    }),
  );

  const brassMat = trackMat(
    new MeshStandardMaterial({
      color: 0xd6a65c,
      roughness: 0.34,
      metalness: 0.74,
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
      opacity: 0.64,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  // 1. Sleek Tapered Al Bhed Airship Foredeck Hull FLUSH at y = 0 (open prow nose pointing +X toward Evrae!)
  const hullShape = new Shape();
  hullShape.moveTo(-11.0, -5.2);
  hullShape.lineTo(3.2, -5.0);
  hullShape.lineTo(8.8, -1.6);
  hullShape.lineTo(10.6, 0.0);
  hullShape.lineTo(8.8, 1.6);
  hullShape.lineTo(3.2, 5.0);
  hullShape.lineTo(-11.0, 5.2);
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
  // Extrude goes downward from y = 0 so walkable top is flush at y = 0.0!
  deckMesh.position.set(0, -0.02, -0.4);
  group.add(deckMesh);

  // Deep lower keel hull strictly underneath the deck (y < -0.8)
  const keel = new Mesh(trackGeo(new BoxGeometry(16.0, 2.8, 7.6)), hullDarkMat);
  keel.position.set(-2.5, -2.35, -0.4);
  group.add(keel);

  // Subtle brass prow trim & centerline machina seam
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

  // Far-side safety stanchions & brass rail (-Z side only so camera +Z stays open!)
  const postGeo = trackGeo(new CylinderGeometry(0.05, 0.06, 0.95, 8));
  for (let x = -9.2; x <= 2.8; x += 2.4) {
    const post = new Mesh(postGeo, brassMat);
    post.position.set(x, 0.48, -5.25);
    group.add(post);
  }
  const rail = new Mesh(trackGeo(new BoxGeometry(12.6, 0.065, 0.075)), brassMat);
  rail.position.set(-3.2, 0.92, -5.25);
  group.add(rail);

  // Aft Al Bhed Bridge Silhouette far behind the party (x = -13.2)
  const bridgeBase = new Mesh(trackGeo(new BoxGeometry(4.0, 4.4, 8.2)), hullDarkMat);
  bridgeBase.position.set(-13.0, 1.9, -0.4);
  const bridgeGlass = new Mesh(trackGeo(new BoxGeometry(0.26, 1.1, 5.0)), cyanGlowMat);
  bridgeGlass.position.set(-10.95, 2.95, -0.4);
  const mast = new Mesh(trackGeo(new CylinderGeometry(0.07, 0.14, 5.6, 8)), brassMat);
  mast.position.set(-12.6, 6.4, -0.4);
  group.add(bridgeBase, bridgeGlass, mast);

  // 2. Twin Outboard Al Bhed Wing Pylons & Actively Spinning Brass Turbine Rotors
  const wingGeo = trackGeo(new BoxGeometry(4.2, 0.38, 6.8));
  const nacelleGeo = trackGeo(new CylinderGeometry(1.05, 1.25, 4.4, 18));
  const bladeGeo = trackGeo(new BoxGeometry(0.11, 1.88, 0.32));
  for (const side of [-1, 1]) {
    const wing = new Mesh(wingGeo, hullDarkMat);
    wing.position.set(-3.2, -0.75, side * 8.2 - 0.4);
    wing.rotation.x = side * 0.08;
    group.add(wing);

    const nacelle = new Mesh(nacelleGeo, steelMat);
    nacelle.rotation.z = Math.PI / 2;
    nacelle.position.set(-1.6, -0.85, side * 10.3 - 0.4);
    group.add(nacelle);

    const ring = new Mesh(trackGeo(new CylinderGeometry(1.12, 1.12, 0.28, 18, 1, true)), brassMat);
    ring.rotation.z = Math.PI / 2;
    ring.position.set(0.65, -0.85, side * 10.3 - 0.4);
    group.add(ring);

    const rotor = new Group();
    rotor.position.set(0.75, -0.85, side * 10.3 - 0.4);
    for (let b = 0; b < 4; b++) {
      const blade = new Mesh(bladeGeo, brassMat);
      blade.rotation.x = (b / 4) * Math.PI;
      rotor.add(blade);
    }
    group.add(rotor);
    turbines.push(rotor);
  }

  // 3. Multi-Layered Scrolling Volumetric Cloud Sea rushing beneath the hull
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

  // 4. Soft Golden High-Altitude Sunlight Shafts (clean, zero cone spires!)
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
