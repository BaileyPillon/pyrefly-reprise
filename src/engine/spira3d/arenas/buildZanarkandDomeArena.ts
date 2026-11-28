/**
 * Bespoke Modular 3D Arena — Zanarkand Dome: Cloister of the Final Aeon (Lady Yunalesca).
 *
 * Reverent twilight sanctuary built on real planar `Reflector` mirror water:
 *  - Circular sunken dark lapis water floor (`SpiraReflectiveFloor('zanarkand-water')`)
 *    with concentric illuminated golden Fayth inlays reflecting Yunalesca, columns & party
 *  - Stepped Zanarkand marble perimeter sanctuary tiers & inlaid golden cloister rings
 *  - Ring of monumental 16-flute vertex-carved marble columns with molded capitals, jagged
 *    fractured crowns on broken columns, and gilded ribbed Zanarkand Dome arches overhead
 *  - Sculpted flared lotus-bronze braziers with animated GLSL flames & warm flickering lights
 */

import {
  AdditiveBlending,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  TorusGeometry,
} from 'three';
import { SpiraReflectiveFloor } from '../SpiraReflectiveFloor.ts';
import { createVolumetricShafts } from '../SpiraSkyDomes.ts';
import { makeStonePbrMaps, type ModularArenaBuild, type ModularArenaOptions } from './types.ts';

/** True 16-flute carved marble column shaft with optional diagonal fractured top crown. */
function buildFlutedMarbleShaft(height: number, broken: boolean): BufferGeometry {
  const geo = new CylinderGeometry(0.66, 0.82, height, 48, 12);
  const pos = geo.getAttribute('position');
  const halfH = height * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const normY = (y + halfH) / height;

    const fluteMask = Math.min(1, Math.min(normY / 0.08, (1 - normY) / 0.1));
    const flute = 1 - 0.06 * Math.pow(Math.abs(Math.sin(ang * 8)), 1.35) * fluteMask;
    let ny = y;
    if (broken && normY > 0.74) {
      const topT = (normY - 0.74) / 0.26;
      const jagged = Math.sin(ang + 0.6) * 0.55 + Math.cos(ang * 3.0) * 0.22;
      ny -= Math.max(0, jagged) * topT * 1.15;
    }
    if (r > 0.001) {
      pos.setXYZ(i, x * flute, ny, z * flute);
    } else if (broken && y > 0) {
      pos.setY(i, ny - 0.35);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const BRAZIER_FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.x = p.x * (1.0 - uv.y * 0.64) + sin(uTime * 7.5 + uv.y * 5.0 + uPhase) * 0.11 * uv.y;
    p.z += cos(uTime * 6.5 + uv.y * 4.5 + uPhase) * 0.08 * uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const BRAZIER_FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    float cx = abs(vUv.x - 0.5) * 2.0;
    float lick = sin(vUv.y * 10.0 - uTime * 11.0 + uPhase) * 0.14;
    float shape = 1.0 - smoothstep(0.0, 0.92 - vUv.y * 0.72 + lick, cx);
    float vert = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.56, 1.0, vUv.y));
    float mask = clamp(shape * vert, 0.0, 1.0);
    if (mask < 0.02) discard;
    vec3 col = mix(vec3(1.0, 0.58, 0.22), vec3(1.0, 0.96, 0.74), smoothstep(0.42, 0.9, mask * (1.0 - vUv.y * 0.4)));
    gl_FragColor = vec4(col * 1.32, mask * 0.92);
  }
`;

export function buildZanarkandDomeArena(opts: ModularArenaOptions = {}): ModularArenaBuild {
  const group = new Group();
  group.name = 'modular-arena:zanarkand-dome';

  const marbleMaps = makeStonePbrMaps('#726b88', '#b8afc9', '#35304a', 3, 511);
  const goldTrimMaps = makeStonePbrMaps('#947c56', '#dec188', '#4a3d29', 2, 512);

  const geometries: BufferGeometry[] = [];
  const materials: Array<{ dispose(): void }> = [];
  const flameMats: ShaderMaterial[] = [];
  const braziers: Array<{ light: PointLight; phase: number }> = [];

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { dispose(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  const marbleMat = trackMat(
    new MeshStandardMaterial({
      color: 0xa099b8,
      map: marbleMaps.map,
      bumpMap: marbleMaps.bumpMap,
      bumpScale: 0.15,
      roughness: 0.64,
      metalness: 0.14,
    }),
  );

  const goldStoneMat = trackMat(
    new MeshStandardMaterial({
      color: 0xc9ae7c,
      map: goldTrimMaps.map,
      bumpMap: goldTrimMaps.bumpMap,
      bumpScale: 0.1,
      roughness: 0.42,
      metalness: 0.44,
    }),
  );

  const filigreeGlowMat = trackMat(
    new MeshBasicMaterial({
      color: 0xffd786,
      transparent: true,
      opacity: 0.42,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );

  // 1. Real Planar Water-Mirror Sanctuary Floor at y = 0
  const floor = new SpiraReflectiveFloor({
    preset: 'zanarkand-water',
    radius: 17.5,
    quality: opts.quality ?? 'high',
    segments: 80,
  });
  group.add(floor.mesh);

  // Stepped circular Zanarkand marble perimeter sanctuary tiers & golden inlaid rings
  const outerCurb = new Mesh(trackGeo(new TorusGeometry(17.6, 0.62, 12, 72)), marbleMat);
  outerCurb.rotation.x = Math.PI / 2;
  outerCurb.position.y = 0.08;
  const upperCurb = new Mesh(trackGeo(new TorusGeometry(18.6, 0.55, 10, 72)), marbleMat);
  upperCurb.rotation.x = Math.PI / 2;
  upperCurb.position.y = 0.48;
  const innerRing = new Mesh(trackGeo(new TorusGeometry(13.4, 0.15, 8, 72)), goldStoneMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.04;
  const innerGlowRing = new Mesh(trackGeo(new TorusGeometry(13.4, 0.05, 8, 72)), filigreeGlowMat);
  innerGlowRing.rotation.x = Math.PI / 2;
  innerGlowRing.position.y = 0.06;
  const plinthUnder = new Mesh(trackGeo(new CylinderGeometry(19.0, 14.8, 4.6, 56)), marbleMat);
  plinthUnder.position.y = -2.35;
  group.add(outerCurb, upperCurb, innerRing, innerGlowRing, plinthUnder);

  // 2. Monumental Ring of 16-Flute Carved Zanarkand Marble Columns + Flared Lotus-Bronze Braziers
  const plinthOctGeo = trackGeo(new CylinderGeometry(1.18, 1.34, 0.68, 8));
  const plinthMoldingGeo = trackGeo(new TorusGeometry(0.88, 0.14, 10, 24));
  const capNeckGeo = trackGeo(new TorusGeometry(0.74, 0.12, 10, 24));
  const capBellGeo = trackGeo(new CylinderGeometry(1.24, 0.72, 0.72, 8));
  const archRibGeo = trackGeo(new TorusGeometry(15.2, 0.52, 10, 36, Math.PI * 0.46));
  const archFiligreeGeo = trackGeo(new TorusGeometry(14.7, 0.08, 8, 36, Math.PI * 0.44));

  const brazierBaseGeo = trackGeo(new CylinderGeometry(0.32, 0.52, 0.35, 8));
  const brazierPedestalGeo = trackGeo(new CylinderGeometry(0.2, 0.3, 1.12, 10));
  const brazierBowlGeo = trackGeo(new CylinderGeometry(0.72, 0.28, 0.54, 12));
  const brazierRimGeo = trackGeo(new TorusGeometry(0.7, 0.06, 8, 18));
  const flameGeo = trackGeo(new PlaneGeometry(0.88, 1.42, 6, 12));

  const colSpecs: readonly { deg: number; height: number; broken: boolean; brazier?: boolean }[] = [
    { deg: -165, height: 10.6, broken: false },
    { deg: -138, height: 11.4, broken: false, brazier: true },
    { deg: -112, height: 7.4, broken: true },
    { deg: -88, height: 12.2, broken: false, brazier: true },
    { deg: -48, height: 11.8, broken: false },
    { deg: -26, height: 6.6, broken: true, brazier: true },
    { deg: -10, height: 10.8, broken: false },
    { deg: 18, height: 5.8, broken: true },
    { deg: 168, height: 6.4, broken: true },
  ];

  for (let i = 0; i < colSpecs.length; i++) {
    const c = colSpecs[i]!;
    const rad = (c.deg * Math.PI) / 180;
    const r = 16.4;
    const cx = Math.cos(rad) * r;
    const cz = Math.sin(rad) * r;

    const cGroup = new Group();
    cGroup.position.set(cx, 0, cz);
    cGroup.rotation.y = -rad;

    const plinth = new Mesh(plinthOctGeo, marbleMat);
    plinth.position.y = 0.34;
    const baseRing = new Mesh(plinthMoldingGeo, goldStoneMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.72;
    const shaft = new Mesh(trackGeo(buildFlutedMarbleShaft(c.height, c.broken)), marbleMat);
    shaft.position.y = 0.72 + c.height * 0.5;
    cGroup.add(plinth, baseRing, shaft);

    if (!c.broken) {
      const neck = new Mesh(capNeckGeo, goldStoneMat);
      neck.rotation.x = Math.PI / 2;
      neck.position.y = 0.72 + c.height;
      const cap = new Mesh(capBellGeo, goldStoneMat);
      cap.position.y = 0.72 + c.height + 0.38;
      cGroup.add(neck, cap);
    }

    if (c.brazier) {
      const bx = -Math.cos(rad) * 2.25;
      const bz = -Math.sin(rad) * 2.25;
      const bBase = new Mesh(brazierBaseGeo, marbleMat);
      bBase.position.set(cx + bx, 0.18, cz + bz);
      const stand = new Mesh(brazierPedestalGeo, marbleMat);
      stand.position.set(cx + bx, 0.85, cz + bz);
      const bowl = new Mesh(brazierBowlGeo, goldStoneMat);
      bowl.position.set(cx + bx, 1.56, cz + bz);
      const rim = new Mesh(brazierRimGeo, goldStoneMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(cx + bx, 1.82, cz + bz);

      for (let f = 0; f < 3; f++) {
        const fm = trackMat(
          new ShaderMaterial({
            vertexShader: BRAZIER_FLAME_VERT,
            fragmentShader: BRAZIER_FLAME_FRAG,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            side: DoubleSide,
            uniforms: { uTime: { value: 0 }, uPhase: { value: i * 1.9 + f * 1.25 } },
          }),
        );
        flameMats.push(fm);
        const fl = new Mesh(flameGeo, fm);
        fl.position.set(cx + bx, 2.38, cz + bz);
        fl.rotation.y = (f * Math.PI) / 3 + 0.3;
        fl.scale.setScalar(f === 0 ? 1.0 : 0.82);
        group.add(fl);
      }

      const light = new PointLight(0xffb85c, 4.6, 13);
      light.position.set(cx + bx, 2.48, cz + bz);
      group.add(bBase, stand, bowl, rim, light);
      braziers.push({ light, phase: i * 1.3 });
    }

    group.add(cGroup);
  }

  // Sweeping gilded Zanarkand Dome ribbed vault arches overhead
  for (const rotY of [-0.58, 0.12, 0.88]) {
    const rib = new Mesh(archRibGeo, marbleMat);
    rib.position.set(0, 10.8, -2.2);
    rib.rotation.y = rotY;
    rib.rotation.z = 0.28;
    const fil = new Mesh(archFiligreeGeo, filigreeGlowMat);
    fil.position.copy(rib.position);
    fil.rotation.copy(rib.rotation);
    group.add(rib, fil);
  }

  // Distant ruined outer colonnade arc silhouetted softly in twilight haze
  const outerArc = new Mesh(trackGeo(new TorusGeometry(34, 1.4, 10, 56, Math.PI * 0.92)), marbleMat);
  outerArc.rotation.x = Math.PI / 2;
  outerArc.rotation.z = Math.PI * 0.04;
  outerArc.position.set(0, 3.2, -6);
  group.add(outerArc);

  // Dedicated camera-side warm-gold Altar Spotlight & rose fill sculpting Lady Yunalesca against the twilight halo
  const altarSpot = new PointLight(0xffe6c2, 13.5, 16);
  altarSpot.position.set(0.4, 4.1, 4.0);
  const altarFill = new PointLight(0xffcce8, 5.5, 14);
  altarFill.position.set(2.0, 2.5, 3.6);
  group.add(altarSpot, altarFill);

  // 3. Warm Golden-Violet Twilight Volumetric Shafts over Yunalesca's Dais
  const shafts = createVolumetricShafts(0xffd699, [
    { pos: [2.6, 0.0, -2.5], radius: 3.8, height: 20, tiltZ: -0.18, opacity: 0.13 },
    { pos: [-2.4, 0.0, -5.8], radius: 3.1, height: 18, tiltZ: -0.18, opacity: 0.09 },
  ]);
  group.add(shafts.group);

  return {
    group,
    update(clock: number): void {
      floor.update(clock);
      shafts.update(clock);
      filigreeGlowMat.opacity = 0.36 + 0.1 * Math.sin(clock * 1.8);
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      for (const b of braziers) {
        const flick = 0.86 + Math.sin(clock * 7.2 + b.phase) * 0.14 + Math.cos(clock * 11.4 + b.phase) * 0.07;
        b.light.intensity = 4.4 * flick;
      }
    },
    dispose(): void {
      floor.dispose();
      shafts.dispose();
      marbleMaps.dispose();
      goldTrimMaps.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
    },
  };
}
