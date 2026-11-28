/**
 * Authentic Final Fantasy X & X-2 Magical Visual Signatures:
 *  1. Spiran Fayth Magic / Overdrive Floor Glyphs (`spawnCastGlyph`):
 *     Counter-rotating concentric Yevon/Spiran geometric runic circles with radial
 *     invocation ticks projected onto the battle floor under casters.
 *  2. Aeon Summon Sending Pillar (`spawnSummonPillar`):
 *     Rising vertical translucent Sending light shaft + expanding Fayth crest + spiral motes.
 *  3. FFX-2 Gullwings Garment Grid Ribbon (`spawnSpherechangeRibbon`):
 *     Iridescent violet-rose-cyan helical light ribbons + floating hexagonal grid pulse
 *     swirling around Yuna / Rikku / Paine on live Dressphere swaps.
 *
 * Pure Three.js procedural ShaderMaterials (zero external textures, razor-sharp at any resolution).
 */

import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  TorusGeometry,
} from 'three';

export type FaythGlyphSchool = 'white' | 'black' | 'dark' | 'summon' | 'overdrive' | 'gullwings';

const SCHOOL_PALETTE: Readonly<Record<FaythGlyphSchool, { primary: number; secondary: number }>> = {
  white: { primary: 0xffeeb0, secondary: 0x8ef5ff },
  black: { primary: 0x73d4ff, secondary: 0xb99aff },
  dark: { primary: 0xc26eff, secondary: 0x56ffa8 },
  summon: { primary: 0xffe494, secondary: 0x6ce8ff },
  overdrive: { primary: 0xffd15c, secondary: 0x88f0ff },
  gullwings: { primary: 0xf7a2e2, secondary: 0x78e8ff },
};

const GLYPH_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLYPH_FRAG = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uTime;
  uniform float uProgress;
  uniform float uHexMode;
  varying vec2 vUv;

  float ring(float r, float center, float width) {
    return smoothstep(width, 0.0, abs(r - center));
  }

  void main() {
    vec2 p = vUv;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);

    // Envelope: brisk rise, steady radiance, clean fade-out
    float env = smoothstep(0.0, 0.14, uProgress) * (1.0 - smoothstep(0.68, 1.0, uProgress));
    float expand = mix(0.68, 1.0, smoothstep(0.0, 0.25, uProgress));
    float sr = r / max(0.001, expand);

    // Outer & inner concentric Spiran circles
    float outerRing = ring(sr, 0.90, 0.032) + ring(sr, 0.82, 0.015);
    float midRing = ring(sr, 0.58, 0.022);
    float coreRing = ring(sr, 0.28, 0.024);

    // Counter-rotating Spiran script / Fayth notch bands
    float a1 = ang + uTime * 1.15;
    float a2 = ang - uTime * 1.65;
    float outerRunes = smoothstep(0.45, 0.72, sin(a1 * 18.0)) * smoothstep(0.08, 0.0, abs(sr - 0.86));
    float innerTicks = smoothstep(0.55, 0.8, sin(a2 * 12.0)) * smoothstep(0.07, 0.0, abs(sr - 0.58));

    // Geometric star / Garment Grid hexagon inlay
    float sides = mix(8.0, 6.0, uHexMode);
    float polyA = mod(a2 + 3.14159 / sides, 6.28318 / sides) - 3.14159 / sides;
    float polyDist = cos(polyA) * sr;
    float polyLine = ring(polyDist, 0.46, 0.02) * step(sr, 0.74);

    // Second rotated polygon for sacred FFX Fayth crest
    float polyB = mod(a1 + 3.14159 / sides, 6.28318 / sides) - 3.14159 / sides;
    float polyDistB = cos(polyB) * sr;
    float polyLineB = ring(polyDistB, 0.46, 0.018) * step(sr, 0.74);

    // Soft core aura bloom
    float coreGlow = exp(-sr * sr * 4.5) * 0.45;

    float intensity = outerRing * 1.0 + midRing * 0.85 + coreRing * 0.9 + outerRunes * 0.95 + innerTicks * 0.8 + (polyLine + polyLineB) * 0.72 + coreGlow;
    vec3 col = mix(uPrimary, uSecondary, smoothstep(0.32, 0.92, sr) * 0.65 + 0.15 * sin(a1 * 3.0));
    float alpha = clamp(intensity * env, 0.0, 1.0);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col * (1.15 + coreGlow), alpha);
  }
`;

const PILLAR_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PILLAR_FRAG = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uTime;
  uniform float uProgress;
  varying vec2 vUv;

  void main() {
    float env = smoothstep(0.0, 0.15, uProgress) * (1.0 - smoothstep(0.62, 1.0, uProgress));
    float vertFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float spiral = sin(vUv.x * 18.8495 - vUv.y * 10.0 - uTime * 7.0) * 0.5 + 0.5;
    float streaks = pow(spiral, 2.2) * 0.85 + 0.25;
    vec3 col = mix(uPrimary, uSecondary, vUv.y);
    float alpha = env * vertFade * streaks * 0.72;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * 1.25, alpha);
  }
`;

interface ActiveGlyphEffect {
  readonly group: Group;
  age: number;
  readonly duration: number;
  readonly update: (progress: number, clock: number) => void;
  readonly dispose: () => void;
}

export function classifyFaythSchool(abilityId: string | undefined, kind: string, game: 'ffx' | 'ffx2' = 'ffx'): FaythGlyphSchool {
  if (kind === 'overdrive') return 'overdrive';
  if (kind === 'summon') return 'summon';
  const id = (abilityId ?? '').toLowerCase();
  if (game === 'ffx2' && (id.includes('change') || id.includes('dress') || id.includes('sphere'))) return 'gullwings';
  if (id.includes('cure') || id.includes('cura') || id.includes('life') || id.includes('esuna') || id.includes('haste') || id.includes('protect') || id.includes('shell') || id.includes('reflect') || id.includes('holy') || id.includes('pray') || id.includes('regen')) {
    return 'white';
  }
  if (id.includes('bio') || id.includes('death') || id.includes('zombie') || id.includes('atrophy') || id.includes('drain') || id.includes('osmose') || id.includes('demi') || id.includes('hellbiter') || id.includes('dark') || id.includes('curse')) {
    return 'dark';
  }
  return game === 'ffx2' ? 'gullwings' : 'black';
}

export class SpiraFaythGlyphs {
  readonly group = new Group();
  private readonly active: ActiveGlyphEffect[] = [];
  private readonly planeGeo = new PlaneGeometry(1, 1);
  private readonly pillarGeo = new CylinderGeometry(0.95, 1.35, 6.2, 28, 1, true);
  private readonly ribbonGeo = new TorusGeometry(1.05, 0.045, 8, 42);
  private clock = 0;

  constructor() {
    this.group.name = 'spira-fayth-glyphs';
  }

  get activeCount(): number {
    return this.active.length;
  }

  /** Project a counter-rotating Spiran Fayth glyph circle onto the floor beneath a caster or summoner. */
  spawnCastGlyph(at: readonly [number, number, number], school: FaythGlyphSchool = 'black', scale = 1.0, duration = 1.15): void {
    const pal = SCHOOL_PALETTE[school];
    const g = new Group();
    const mat = new ShaderMaterial({
      vertexShader: GLYPH_VERT,
      fragmentShader: GLYPH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uPrimary: { value: new Color(pal.primary) },
        uSecondary: { value: new Color(pal.secondary) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uHexMode: { value: school === 'gullwings' ? 1.0 : 0.0 },
      },
    });
    const mesh = new Mesh(this.planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at[0], at[1] + 0.045, at[2]);
    mesh.scale.setScalar(2.45 * scale);
    g.add(mesh);

    const light = new PointLight(pal.primary, 4.5, 8 * scale);
    light.position.set(at[0], at[1] + 0.85, at[2]);
    g.add(light);

    this.push({
      group: g,
      age: 0,
      duration,
      update: (p, clk) => {
        mat.uniforms['uTime']!.value = clk;
        mat.uniforms['uProgress']!.value = p;
        light.intensity = 4.5 * Math.sin(p * Math.PI);
      },
      dispose: () => {
        mat.dispose();
      },
    });
  }

  /** Rising FFX Aeon Summon / Sending light pillar + wide golden Fayth floor circle. */
  spawnSummonPillar(at: readonly [number, number, number], scale = 1.35): void {
    this.spawnCastGlyph(at, 'summon', scale * 1.4, 1.65);

    const pal = SCHOOL_PALETTE.summon;
    const g = new Group();
    const mat = new ShaderMaterial({
      vertexShader: PILLAR_VERT,
      fragmentShader: PILLAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uPrimary: { value: new Color(pal.primary) },
        uSecondary: { value: new Color(pal.secondary) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
      },
    });
    const pillar = new Mesh(this.pillarGeo, mat);
    pillar.position.set(at[0], at[1] + 3.1 * scale * 0.78, at[2]);
    pillar.scale.set(scale, scale, scale);
    g.add(pillar);

    const light = new PointLight(pal.primary, 9.0, 16 * scale);
    light.position.set(at[0], at[1] + 2.2, at[2]);
    g.add(light);

    this.push({
      group: g,
      age: 0,
      duration: 1.55,
      update: (p, clk) => {
        mat.uniforms['uTime']!.value = clk;
        mat.uniforms['uProgress']!.value = p;
        pillar.rotation.y = clk * 1.8;
        const spread = 0.72 + Math.sin(p * Math.PI * 0.5) * 0.45;
        pillar.scale.set(scale * spread, scale * (0.65 + p * 0.55), scale * spread);
        light.intensity = 9.0 * Math.sin(p * Math.PI);
      },
      dispose: () => {
        mat.dispose();
      },
    });
  }

  /** Iridescent FFX-2 Gullwings Garment Grid light ribbons swirling around a girl on Dressphere swap. */
  spawnSpherechangeRibbon(at: readonly [number, number, number], scale = 1.0): void {
    this.spawnCastGlyph(at, 'gullwings', scale * 1.15, 1.25);

    const g = new Group();
    const colors = [0xf7a2e2, 0x80e8ff, 0xc98eff];
    const mats: ShaderMaterial[] = [];
    const rings: Mesh[] = [];

    for (let i = 0; i < 3; i++) {
      const m = new ShaderMaterial({
        vertexShader: PILLAR_VERT,
        fragmentShader: PILLAR_FRAG,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        uniforms: {
          uPrimary: { value: new Color(colors[i]!) },
          uSecondary: { value: new Color(colors[(i + 1) % 3]!) },
          uTime: { value: i * 1.4 },
          uProgress: { value: 0 },
        },
      });
      const ring = new Mesh(this.ribbonGeo, m);
      ring.position.set(at[0], at[1] + 0.35 + i * 0.55, at[2]);
      ring.rotation.set(Math.PI / 2 + (i - 1) * 0.36, i * 0.9, 0);
      ring.scale.setScalar(scale * (0.85 + i * 0.14));
      g.add(ring);
      mats.push(m);
      rings.push(ring);
    }

    const light = new PointLight(0xf4a2e6, 7.5, 11 * scale);
    light.position.set(at[0], at[1] + 1.2, at[2]);
    g.add(light);

    this.push({
      group: g,
      age: 0,
      duration: 1.15,
      update: (p, clk) => {
        for (let i = 0; i < rings.length; i++) {
          const r = rings[i]!;
          const m = mats[i]!;
          m.uniforms['uTime']!.value = clk + i;
          m.uniforms['uProgress']!.value = p;
          r.position.y = at[1] + (0.2 + ((p * 1.8 + i * 0.28) % 1.0) * 2.15) * scale;
          r.rotation.z = clk * (3.8 + i * 0.9) * (i % 2 === 0 ? 1 : -1);
          const s = (0.72 + Math.sin(p * Math.PI) * 0.52) * scale;
          r.scale.setScalar(s);
        }
        light.intensity = 7.5 * Math.sin(p * Math.PI);
      },
      dispose: () => {
        for (const m of mats) m.dispose();
      },
    });
  }

  private push(effect: ActiveGlyphEffect): void {
    this.group.add(effect.group);
    this.active.push(effect);
  }

  update(dt: number): void {
    this.clock += Math.max(0, dt);
    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i]!;
      e.age += Math.max(0, dt);
      const p = Math.min(1, e.age / Math.max(0.05, e.duration));
      e.update(p, this.clock);
      if (e.age >= e.duration) {
        e.group.removeFromParent();
        e.dispose();
        this.active.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const e of this.active) {
      e.group.removeFromParent();
      e.dispose();
    }
    this.active.length = 0;
    this.planeGeo.dispose();
    this.pillarGeo.dispose();
    this.ribbonGeo.dispose();
    this.group.removeFromParent();
  }
}
