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

interface GlyphLightContribution {
  color: number;
  x: number;
  y: number;
  z: number;
  intensity: number;
  distance: number;
}

interface ActiveGlyphEffect {
  readonly group: Group;
  age: number;
  readonly duration: number;
  readonly update: (progress: number, clock: number) => void;
  readonly light?: GlyphLightContribution;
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

interface PooledCastGlyphSlot {
  readonly mesh: Mesh;
  readonly mat: ShaderMaterial;
  readonly light: GlyphLightContribution;
  active: boolean;
  age: number;
  duration: number;
}

export class SpiraFaythGlyphs {
  readonly group = new Group();
  private readonly active: ActiveGlyphEffect[] = [];
  private readonly castPool: PooledCastGlyphSlot[] = [];
  private readonly planeGeo = new PlaneGeometry(1, 1);
  private readonly pillarGeo = new CylinderGeometry(0.95, 1.35, 6.2, 24, 1, true);
  private readonly ribbonGeo = new TorusGeometry(1.05, 0.045, 8, 36);
  /** Persistent pre-mounted pooled PointLight (`intensity = 0` when idle) — zero mid-frame PBR shader recompiles! */
  readonly pooledLight = new PointLight(0xffffff, 0, 14);
  private clock = 0;
  private warmupFrames = 2;

  constructor() {
    this.group.name = 'spira-fayth-glyphs';
    this.pooledLight.name = 'spira-fayth-pooled-light';
    this.pooledLight.intensity = 0;
    this.group.add(this.pooledLight);
    // Pre-allocate 3 pooled cast-glyph slots; slot 0 runs a 2-frame sub-pixel near-zero boot warmup so D3D11/WebGL compiles GLYPH_FRAG at boot.
    for (let i = 0; i < 3; i++) {
      const slot = this.createCastSlot();
      if (i === 0) {
        slot.mesh.visible = true;
        slot.mesh.frustumCulled = false;
        slot.mesh.position.set(0, 1.2, -1.5);
        slot.mesh.scale.setScalar(0.0001);
        (slot.mat.uniforms['uPrimary']!.value as Color).setHex(0x000000);
        (slot.mat.uniforms['uSecondary']!.value as Color).setHex(0x000000);
        slot.mat.uniforms['uProgress']!.value = 0.5;
      }
      this.castPool.push(slot);
    }
  }

  private createCastSlot(): PooledCastGlyphSlot {
    const mat = new ShaderMaterial({
      vertexShader: GLYPH_VERT,
      fragmentShader: GLYPH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uPrimary: { value: new Color(0x73d4ff) },
        uSecondary: { value: new Color(0xb99aff) },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uHexMode: { value: 0 },
      },
    });
    const mesh = new Mesh(this.planeGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    this.group.add(mesh);
    return {
      mesh,
      mat,
      light: { color: 0x73d4ff, x: 0, y: 0.85, z: 0, intensity: 0, distance: 8 },
      active: false,
      age: 0,
      duration: 1.15,
    };
  }

  get activeCount(): number {
    let castActive = 0;
    for (const s of this.castPool) {
      if (s.active) castActive++;
    }
    return castActive + this.active.length;
  }

  /** Project a counter-rotating Spiran Fayth glyph circle onto the floor beneath a caster or summoner (zero material churn via pool). */
  spawnCastGlyph(at: readonly [number, number, number], school: FaythGlyphSchool = 'black', scale = 1.0, duration = 1.15): void {
    const pal = SCHOOL_PALETTE[school];
    let slot = this.castPool.find((s) => !s.active);
    if (!slot) {
      slot = this.createCastSlot();
      this.castPool.push(slot);
    }
    this.warmupFrames = 0;
    slot.mesh.frustumCulled = true;
    slot.mesh.position.set(at[0], at[1] + 0.045, at[2]);
    slot.mesh.scale.setScalar(2.45 * scale);
    slot.mesh.visible = true;
    (slot.mat.uniforms['uPrimary']!.value as Color).setHex(pal.primary);
    (slot.mat.uniforms['uSecondary']!.value as Color).setHex(pal.secondary);
    slot.mat.uniforms['uTime']!.value = 0;
    slot.mat.uniforms['uProgress']!.value = 0;
    slot.mat.uniforms['uHexMode']!.value = school === 'gullwings' ? 1.0 : 0.0;
    slot.light.color = pal.primary;
    slot.light.x = at[0];
    slot.light.y = at[1] + 0.85;
    slot.light.z = at[2];
    slot.light.intensity = 0;
    slot.light.distance = 8 * scale;
    slot.age = 0;
    slot.duration = duration;
    slot.active = true;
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

    const light: GlyphLightContribution = {
      color: pal.primary,
      x: at[0],
      y: at[1] + 2.2,
      z: at[2],
      intensity: 0,
      distance: 16 * scale,
    };

    this.push({
      group: g,
      age: 0,
      duration: 1.55,
      light,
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

  /**
   * Iridescent FFX-2 Gullwings Garment Grid light ribbons swirling around a girl on Dressphere swap.
   * Pass `floorOnly = true` when `DressRibbonSystem` already drives the primary 3D ribbon helices so
   * we emit only a crisp lightweight Gullwings ground glyph flash (zero redundant ribbon churn).
   */
  spawnSpherechangeRibbon(at: readonly [number, number, number], scale = 1.0, floorOnly = false): void {
    this.spawnCastGlyph(at, 'gullwings', scale * (floorOnly ? 1.05 : 1.15), floorOnly ? 0.95 : 1.25);
    if (floorOnly) return;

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

    const light: GlyphLightContribution = {
      color: 0xf4a2e6,
      x: at[0],
      y: at[1] + 1.2,
      z: at[2],
      intensity: 0,
      distance: 11 * scale,
    };

    this.push({
      group: g,
      age: 0,
      duration: 1.15,
      light,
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
    const step = Math.max(0, dt);
    this.clock += step;
    if (this.warmupFrames > 0) {
      this.warmupFrames--;
      if (this.warmupFrames === 0 && this.castPool[0] && !this.castPool[0].active) {
        this.castPool[0].mesh.visible = false;
        this.castPool[0].mesh.frustumCulled = true;
      }
    }
    let bestLight: GlyphLightContribution | null = null;
    for (const s of this.castPool) {
      if (!s.active) continue;
      s.age += step;
      const p = Math.min(1, s.age / Math.max(0.05, s.duration));
      s.mat.uniforms['uTime']!.value = this.clock;
      s.mat.uniforms['uProgress']!.value = p;
      s.light.intensity = 4.5 * Math.sin(p * Math.PI);
      if (s.age >= s.duration) {
        s.active = false;
        s.mesh.visible = false;
        s.light.intensity = 0;
      } else if (s.light.intensity > (bestLight?.intensity ?? 0.01)) {
        bestLight = s.light;
      }
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i]!;
      e.age += step;
      const p = Math.min(1, e.age / Math.max(0.05, e.duration));
      e.update(p, this.clock);
      if (e.age >= e.duration) {
        e.group.removeFromParent();
        e.dispose();
        this.active.splice(i, 1);
      } else if (e.light && e.light.intensity > (bestLight?.intensity ?? 0.01)) {
        bestLight = e.light;
      }
    }
    if (bestLight) {
      this.pooledLight.color.setHex(bestLight.color);
      this.pooledLight.position.set(bestLight.x, bestLight.y, bestLight.z);
      this.pooledLight.distance = bestLight.distance;
      this.pooledLight.intensity = bestLight.intensity;
    } else if (this.pooledLight.intensity !== 0) {
      this.pooledLight.intensity = 0;
    }
  }

  dispose(): void {
    for (const s of this.castPool) {
      s.active = false;
      s.mesh.visible = false;
      s.mesh.removeFromParent();
      s.mat.dispose();
    }
    this.castPool.length = 0;
    for (const e of this.active) {
      e.group.removeFromParent();
      e.dispose();
    }
    this.active.length = 0;
    this.pooledLight.intensity = 0;
    this.pooledLight.removeFromParent();
    this.pooledLight.dispose();
    this.planeGeo.dispose();
    this.pillarGeo.dispose();
    this.ribbonGeo.dispose();
    this.group.removeFromParent();
  }
}
