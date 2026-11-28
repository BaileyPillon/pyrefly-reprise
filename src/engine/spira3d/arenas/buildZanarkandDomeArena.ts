/**
 * Bespoke Modular 3D Arena — Zanarkand Dome: Cloister of the Final Aeon (Lady Yunalesca).
 *
 * Reverent twilight sanctuary built on real planar `Reflector` mirror water:
 *  - Circular sunken dark lapis water floor (`SpiraReflectiveFloor('zanarkand-water')`)
 *    with concentric illuminated golden Fayth inlays reflecting Yunalesca, columns & party
 *  - Stepped Zanarkand marble perimeter curb & concentric sanctuary ring
 *  - Ring of monumental fluted ruined Zanarkand marble columns & sweeping broken dome arch ribs
 *  - Lit Zanarkand pyrefly braziers with animated custom GLSL flames (zero sphere eggs!)
 *  - Warm golden-violet volumetric twilight shafts descending over Yunalesca's altar
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  TorusGeometry,
} from 'three';
import { SpiraReflectiveFloor } from '../SpiraReflectiveFloor.ts';
import { createVolumetricShafts } from '../SpiraSkyDomes.ts';
import { makeStonePbrMaps, type ModularArenaBuild, type ModularArenaOptions } from './types.ts';

const BRAZIER_FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.x = p.x * (1.0 - uv.y * 0.62) + sin(uTime * 7.5 + uv.y * 5.0 + uPhase) * 0.1 * uv.y;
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
    gl_FragColor = vec4(col * 1.28, mask * 0.9);
  }
`;

export function buildZanarkandDomeArena(opts: ModularArenaOptions = {}): ModularArenaBuild {
  const group = new Group();
  group.name = 'modular-arena:zanarkand-dome';

  const marbleMaps = makeStonePbrMaps('#6f6982', '#b3aac7', '#353147', 3, 511);
  const goldTrimMaps = makeStonePbrMaps('#8f7958', '#d4b882', '#4a3d29', 2, 512);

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
      color: 0x9b94b0,
      map: marbleMaps.map,
      bumpMap: marbleMaps.bumpMap,
      bumpScale: 0.14,
      roughness: 0.68,
      metalness: 0.12,
    }),
  );

  const goldStoneMat = trackMat(
    new MeshStandardMaterial({
      color: 0xc2a878,
      map: goldTrimMaps.map,
      bumpMap: goldTrimMaps.bumpMap,
      bumpScale: 0.1,
      roughness: 0.45,
      metalness: 0.38,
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

  // Circular stepped Zanarkand marble perimeter curb & outer foundation ring
  const outerCurb = new Mesh(trackGeo(new TorusGeometry(17.6, 0.65, 12, 64)), marbleMat);
  outerCurb.rotation.x = Math.PI / 2;
  outerCurb.position.y = 0.08;
  group.add(outerCurb);

  const innerRing = new Mesh(trackGeo(new TorusGeometry(13.4, 0.16, 8, 64)), goldStoneMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 0.04;
  group.add(innerRing);

  const plinthUnder = new Mesh(trackGeo(new CylinderGeometry(18.2, 14.5, 4.5, 48)), marbleMat);
  plinthUnder.position.y = -2.35;
  group.add(plinthUnder);

  // 2. Monumental Ring of Fluted Ruined Zanarkand Columns + Animated GLSL Flame Braziers
  const colPlinthGeo = trackGeo(new BoxGeometry(2.1, 1.1, 2.1));
  const colCapGeo = trackGeo(new BoxGeometry(2.3, 0.65, 2.3));
  const archRibGeo = trackGeo(new TorusGeometry(15.2, 0.55, 8, 28, Math.PI * 0.44));
  const brazierBowlGeo = trackGeo(new CylinderGeometry(0.62, 0.34, 0.55, 12));
  const flameGeo = trackGeo(new PlaneGeometry(0.85, 1.35, 6, 12));

  const colSpecs: readonly { deg: number; height: number; broken: boolean; brazier?: boolean }[] = [
    { deg: -165, height: 10.5, broken: false },
    { deg: -138, height: 11.4, broken: false, brazier: true },
    { deg: -112, height: 7.2, broken: true },
    { deg: -88, height: 12.2, broken: false, brazier: true },
    { deg: -62, height: 11.8, broken: false },
    { deg: -35, height: 6.4, broken: true, brazier: true },
    { deg: -10, height: 10.8, broken: false },
    { deg: 18, height: 5.5, broken: true },
    { deg: 168, height: 6.2, broken: true },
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

    const plinth = new Mesh(colPlinthGeo, marbleMat);
    plinth.position.y = 0.55;
    const shaft = new Mesh(trackGeo(new CylinderGeometry(0.68, 0.82, c.height, 14)), marbleMat);
    shaft.position.y = 1.0 + c.height * 0.5;
    cGroup.add(plinth, shaft);

    if (!c.broken) {
      const cap = new Mesh(colCapGeo, goldStoneMat);
      cap.position.y = 1.0 + c.height + 0.3;
      cGroup.add(cap);
    }

    if (c.brazier) {
      const bx = -Math.cos(rad) * 2.2;
      const bz = -Math.sin(rad) * 2.2;
      const bowl = new Mesh(brazierBowlGeo, goldStoneMat);
      bowl.position.set(cx + bx, 1.45, cz + bz);
      const stand = new Mesh(trackGeo(new CylinderGeometry(0.22, 0.36, 1.35, 10)), marbleMat);
      stand.position.set(cx + bx, 0.68, cz + bz);

      for (let f = 0; f < 2; f++) {
        const fm = trackMat(
          new ShaderMaterial({
            vertexShader: BRAZIER_FLAME_VERT,
            fragmentShader: BRAZIER_FLAME_FRAG,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            side: DoubleSide,
            uniforms: { uTime: { value: 0 }, uPhase: { value: i * 1.9 + f * 1.6 } },
          }),
        );
        flameMats.push(fm);
        const fl = new Mesh(flameGeo, fm);
        fl.position.set(cx + bx, 2.22, cz + bz);
        fl.rotation.y = (f * Math.PI) / 2 + 0.4;
        group.add(fl);
      }

      const light = new PointLight(0xffb85c, 4.2, 12);
      light.position.set(cx + bx, 2.35, cz + bz);
      group.add(stand, bowl, light);
      braziers.push({ light, phase: i * 1.3 });
    }

    group.add(cGroup);
  }

  // Sweeping broken Zanarkand Dome curved arch ribs + outer distant amphitheater tiers
  for (const rotY of [-0.58, 0.12, 0.88]) {
    const rib = new Mesh(archRibGeo, marbleMat);
    rib.position.set(0, 10.6, -2.2);
    rib.rotation.y = rotY;
    rib.rotation.z = 0.28;
    group.add(rib);
  }

  // Distant ruined outer colonnade arc silhouetted softly in twilight haze
  const outerArc = new Mesh(trackGeo(new TorusGeometry(34, 1.4, 8, 48, Math.PI * 0.9)), marbleMat);
  outerArc.rotation.x = Math.PI / 2;
  outerArc.rotation.z = Math.PI * 0.05;
  outerArc.position.set(0, 3.2, -6);
  group.add(outerArc);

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
      for (const fm of flameMats) fm.uniforms['uTime']!.value = clock;
      for (const b of braziers) {
        const flick = 0.86 + Math.sin(clock * 7.2 + b.phase) * 0.14 + Math.cos(clock * 11.4 + b.phase) * 0.07;
        b.light.intensity = 3.9 * flick;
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
