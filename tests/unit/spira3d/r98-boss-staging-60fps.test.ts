// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BufferGeometry, Group, Mesh, PointLight, ShaderMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import type { BattleState } from '../../../src/battle/common/types.ts';
import { syncBattleSpiraUserData } from '../../../src/app/screens/battleSpiraSync.ts';
import {
  computeBfaStagingState,
  computeMortiorchisVisualState,
  computeYunalescaFormPose,
} from '../../../src/engine/spira3d/Spira3dStage.ts';
import { SpiraFaythGlyphs } from '../../../src/engine/spira3d/SpiraFaythGlyphs.ts';
import {
  DRESS_RIBBON_DURATION_SEC,
  DRESS_RIBBON_HELIX_SEGMENTS,
  DRESS_RIBBON_POOL_SIZE,
  DressRibbonSystem,
  createDressRibbonPrewarmGroup,
} from '../../../src/engine/yrp3d/dressRibbon.ts';
import { computeBahamutChargeState } from '../../../src/scenes/exp-yrp-3d-stage.ts';
import { computeWendigoCounterPose } from '../../../src/scenes/wendigo-lake.ts';

const ROOT = join(__dirname, '../../..');

function countPointLights(root: Group): PointLight[] {
  const out: PointLight[] = [];
  root.traverse((obj) => {
    if (obj instanceof PointLight) out.push(obj);
  });
  return out;
}

describe('R98 Pillar 2 — Extended battleSpiraSync live boss telemetry', () => {
  it('publishes boss forms, Wendigo arms, Mortiorchis charge, BFA gauge/Talk, and Bahamut countdown', () => {
    const userData: Record<string, unknown> = {};
    const state = {
      combatants: {
        yunalesca: {
          id: 'yunalesca',
          side: 'enemy',
          alive: true,
          removed: false,
          hp: 48000,
          stats: { maxHp: 60000 },
          enemy: { formIndex: 2 },
          statuses: {},
          flags: {},
        },
        'braskas-final-aeon': {
          id: 'braskas-final-aeon',
          side: 'enemy',
          alive: true,
          removed: false,
          hp: 90000,
          stats: { maxHp: 120000 },
          enemy: { formIndex: 1 },
          statuses: {},
          flags: {},
        },
        mortiorchis: {
          id: 'mortiorchis',
          side: 'enemy',
          alive: true,
          removed: false,
          hp: 4000,
          stats: { maxHp: 4000 },
          charge: { stage: 2 },
          statuses: {},
          flags: {},
        },
      },
      flags: {
        'wendigo.arms': true,
        'bfa.gauge': 85,
        'bfa.talkUsed': 2,
        'bfa.talkPending': true,
        bahamutCountdown: 3,
      },
    } as unknown as BattleState;

    const summary = syncBattleSpiraUserData(userData, state);
    expect(summary.bossForms).toEqual({
      yunalesca: 2,
      'braskas-final-aeon': 1,
      mortiorchis: 0,
    });
    expect(userData['spiraBossForms']).toEqual(summary.bossForms);
    expect(summary.wendigoArms).toBe(true);
    expect(userData['spiraWendigoArms']).toBe(true);
    expect(summary.mortiorchisCharge).toBe(2);
    expect(userData['spiraMortiorchisCharge']).toBe(2);
    expect(summary.bfaGauge).toBe(85);
    expect(userData['spiraBfaGauge']).toBe(85);
    expect(summary.bfaTalkCount).toBe(2);
    expect(userData['spiraBfaTalkCount']).toBe(2);
    expect(summary.bfaTalkPending).toBe(true);
    expect(userData['spiraBfaTalkPending']).toBe(true);
    expect(summary.bahamutCountdown).toBe(3);
    expect(userData['spiraBahamutCountdown']).toBe(3);
  });

  it('resolves Mortiorchis charge cleanly from flux.phase and live seymour.phase/seymour.cycle flags', () => {
    const ud: Record<string, unknown> = {};

    syncBattleSpiraUserData(ud, { combatants: {}, flags: { 'flux.phase': 1 } } as unknown as BattleState);
    expect(ud['spiraMortiorchisCharge']).toBe(1);

    syncBattleSpiraUserData(ud, { combatants: {}, flags: { 'flux.phase': 2 } } as unknown as BattleState);
    expect(ud['spiraMortiorchisCharge']).toBe(2);

    syncBattleSpiraUserData(ud, {
      combatants: {},
      flags: { 'seymour.phase': 2, 'seymour.cycle': 1 },
    } as unknown as BattleState);
    expect(ud['spiraMortiorchisCharge']).toBe(1);

    syncBattleSpiraUserData(ud, {
      combatants: {},
      flags: { 'seymour.phase': 2, 'seymour.cycle': 3 },
    } as unknown as BattleState);
    expect(ud['spiraMortiorchisCharge']).toBe(2);

    syncBattleSpiraUserData(ud, { combatants: {}, flags: {} } as unknown as BattleState);
    expect(ud['spiraMortiorchisCharge']).toBe(0);
    expect(ud['spiraWendigoArms']).toBe(false);
    expect(ud['spiraBahamutCountdown']).toBe(0);
  });
});

describe('R98 Pillar 2 — Iconic Multi-Form & Companion Boss 3D Transforms (Ch. I–VI)', () => {
  it('Ch. I Wendigo counter stance lifts torso & ignites crimson-amber telegraph cleanly', () => {
    const calm = computeWendigoCounterPose(0, 1.0);
    const raised = computeWendigoCounterPose(1, 1.0);
    expect(calm.liftY).toBe(0);
    expect(calm.scaleY).toBe(1);
    expect(calm.ringOpacity).toBe(0);
    expect(calm.emberIntensity).toBe(0);
    expect(raised.liftY).toBeGreaterThan(0.18);
    expect(raised.scaleY).toBeGreaterThan(1.04);
    expect(raised.ringOpacity).toBeGreaterThan(0.5);
    expect(raised.emberIntensity).toBeGreaterThan(3.0);
  });

  it('Ch. III Mortiorchis halo core escalates scale, spin speed, and flare across stages 0 -> 1 -> 2', () => {
    const s0 = computeMortiorchisVisualState(0);
    const s1 = computeMortiorchisVisualState(1);
    const s2 = computeMortiorchisVisualState(2);
    expect(s1.coreScale).toBeGreaterThan(s0.coreScale);
    expect(s2.coreScale).toBeGreaterThan(s1.coreScale);
    expect(s1.spinSpeed).toBeGreaterThan(s0.spinSpeed);
    expect(s2.spinSpeed).toBeGreaterThan(s1.spinSpeed);
    expect(s2.lightIntensity).toBeGreaterThan(s1.lightIntensity);
    expect(s2.flareColorHex).not.toBe(s0.flareColorHex);
  });

  it('Ch. IV Lady Yunalesca Forms I -> II -> III match exact lift, scale, lighting shifts, and dread halo', () => {
    const f1 = computeYunalescaFormPose(0);
    const f2 = computeYunalescaFormPose(1);
    const f3 = computeYunalescaFormPose(2);

    expect(f1.liftY).toBe(0);
    expect(f1.scale).toBe(1.0);
    expect(f1.rimColorHex).toBeNull();
    expect(f1.dreadHaloOpacity).toBe(0);

    expect(f2.liftY).toBeCloseTo(0.35, 5);
    expect(f2.scale).toBeCloseTo(1.06, 5);
    expect(f2.rimColorHex).toBe(0xb968ff);
    expect(f2.fillColorHex).toBe(0x8f58d6);

    expect(f3.liftY).toBeCloseTo(0.70, 5);
    expect(f3.scale).toBeCloseTo(1.14, 5);
    expect(f3.rimColorHex).toBe(0xe23c7a);
    expect(f3.fillColorHex).toBe(0x7b2d68);
    expect(f3.dreadHaloOpacity).toBeGreaterThan(0.8);
    expect(f3.dreadHaloScale).toBeGreaterThan(f2.dreadHaloScale);
  });

  it('Ch. V Braska Final Aeon ignites Form II Jecht Sword, scales Yu Pagoda pulse with gauge, and dampens glare on Tidus Talk', () => {
    const f1Low = computeBfaStagingState(0, 20, false, 0);
    const f1High = computeBfaStagingState(0, 95, false, 0);
    const f2Blazing = computeBfaStagingState(1, 80, false, 0);
    const f2TalkCalmed = computeBfaStagingState(1, 80, true, 1.0);

    expect(f1Low.swordActive).toBe(false);
    expect(f1Low.swordGlow).toBe(0);
    expect(f1High.pagodaPulse).toBeGreaterThan(f1Low.pagodaPulse);

    expect(f2Blazing.swordActive).toBe(true);
    expect(f2Blazing.swordGlow).toBeGreaterThan(0.9);
    expect(f2Blazing.emberGlare).toBe(1.0);
    expect(f2Blazing.lightingShift).toBe(1.0);

    // Tidus `Talk` visibly dampens Sin-ember glare, sword glow, and volcanic lighting escalation
    expect(f2TalkCalmed.calmFactor).toBeGreaterThanOrEqual(0.78);
    expect(f2TalkCalmed.emberGlare).toBeLessThan(f2Blazing.emberGlare * 0.5);
    expect(f2TalkCalmed.swordGlow).toBeLessThan(f2Blazing.swordGlow * 0.6);
    expect(f2TalkCalmed.lightingShift).toBeLessThan(f2Blazing.lightingShift * 0.6);
  });

  it('Ch. VI Dark Bahamut Mega Flare escalates intensity, spin, scale, and hover lift across countdown 3 -> 2 -> 1', () => {
    const idle = computeBahamutChargeState(0);
    const c3 = computeBahamutChargeState(3);
    const c2 = computeBahamutChargeState(2);
    const c1 = computeBahamutChargeState(1);

    expect(idle.active).toBe(false);
    expect(idle.intensity).toBe(0);
    expect(c3.active).toBe(true);
    expect(c2.intensity).toBeGreaterThan(c3.intensity);
    expect(c1.intensity).toBeGreaterThan(c2.intensity);
    expect(c1.spinSpeed).toBeGreaterThan(c2.spinSpeed);
    expect(c1.ringScale).toBeGreaterThan(c2.ringScale);
    expect(c1.hoverLift).toBeGreaterThan(c2.hoverLift);
  });
});

describe('R98 Pillar 2 — Locked 60 FPS Pooled PointLight & Cached Dressphere Ribbon Geometries', () => {
  it('SpiraFaythGlyphs mounts exactly ONE persistent pooled PointLight (zero dynamic light add/remove)', () => {
    const glyphs = new SpiraFaythGlyphs();
    const initialLights = countPointLights(glyphs.group);
    expect(initialLights).toHaveLength(1);
    expect(initialLights[0]).toBe(glyphs.pooledLight);
    expect(glyphs.pooledLight.intensity).toBe(0);

    glyphs.spawnCastGlyph([0, 0, 0], 'white', 1.0, 0.8);
    glyphs.spawnSummonPillar([1, 0, -1], 1.2);
    glyphs.spawnSpherechangeRibbon([-1, 0, 1], 1.0);
    expect(countPointLights(glyphs.group)).toEqual(initialLights);

    glyphs.update(0.35);
    expect(countPointLights(glyphs.group)).toEqual(initialLights);
    expect(glyphs.pooledLight.intensity).toBeGreaterThan(0);

    // After all effects expire, pooled light stays mounted at intensity 0 (zero shader recompiles!)
    glyphs.update(2.5);
    expect(glyphs.activeCount).toBe(0);
    expect(countPointLights(glyphs.group)).toEqual(initialLights);
    expect(glyphs.pooledLight.intensity).toBe(0);

    // Lightweight floor-only Gullwings flash spawns only 1 effect (used alongside DressRibbonSystem)
    glyphs.spawnSpherechangeRibbon([0, 0, 0], 1.05, true);
    expect(glyphs.activeCount).toBe(1);
    expect(countPointLights(glyphs.group)).toEqual(initialLights);

    glyphs.dispose();
    expect(glyphs.activeCount).toBe(0);
    expect(glyphs.pooledLight.intensity).toBe(0);
  });

  it('DressRibbonSystem pools both unit geometries (segments = 36) AND ShaderMaterials (zero per-swap allocs/disposes, zero Textures)', () => {
    expect(DRESS_RIBBON_HELIX_SEGMENTS).toBe(36);
    expect(DRESS_RIBBON_POOL_SIZE).toBe(3);

    const ribbons = new DressRibbonSystem();
    const host = new Group();
    const anchor = new Group();
    anchor.position.set(1.5, 0, 0.5);
    host.add(anchor);

    expect(ribbons.cachedGeometryCount).toBe(0);
    expect(ribbons.pooledSlotCount).toBe(0);
    expect(ribbons.pooledMaterialCount).toBe(0);

    // Pre-warming or first swap initializes all 4 cached geometries + 3 pooled slots (12 ShaderMaterials) ONCE
    ribbons.spawn(host, anchor, 'yuna', 1.9);
    expect(ribbons.activeCount).toBe(1);
    expect(ribbons.cachedGeometryCount).toBe(4);
    expect(ribbons.pooledSlotCount).toBe(DRESS_RIBBON_POOL_SIZE);
    expect(ribbons.pooledMaterialCount).toBe(DRESS_RIBBON_POOL_SIZE * 4);

    const collectPoolResources = (root: Group): { geos: Set<BufferGeometry>; mats: Set<ShaderMaterial> } => {
      const geos = new Set<BufferGeometry>();
      const mats = new Set<ShaderMaterial>();
      root.traverse((obj) => {
        if (!(obj instanceof Mesh)) return;
        geos.add(obj.geometry);
        const mat = obj.material as ShaderMaterial;
        mats.add(mat);
        for (const u of Object.values(mat.uniforms)) {
          expect((u.value as Texture | null)?.isTexture === true).toBe(false);
        }
      });
      return { geos, mats };
    };

    const first = collectPoolResources(host);
    expect(first.geos.size).toBe(4);
    expect(first.mats.size).toBe(DRESS_RIBBON_POOL_SIZE * 4);

    let disposedGeoCount = 0;
    let disposedMatCount = 0;
    for (const g of first.geos) {
      g.addEventListener('dispose', () => {
        disposedGeoCount++;
      });
    }
    for (const m of first.mats) {
      m.addEventListener('dispose', () => {
        disposedMatCount++;
      });
    }

    // Complete Swap 1 — ZERO geometries AND ZERO materials disposed!
    ribbons.update(DRESS_RIBBON_DURATION_SEC + 0.05);
    expect(ribbons.activeCount).toBe(0);
    expect(disposedGeoCount).toBe(0);
    expect(disposedMatCount).toBe(0);

    // Swap 2 & Swap 3 reuse the EXACT SAME pooled BufferGeometry AND ShaderMaterial instances in place!
    ribbons.spawn(host, anchor, 'rikku', 1.85);
    ribbons.spawn(host, anchor, 'paine', 1.95);
    expect(ribbons.activeCount).toBe(2);
    const afterSwaps = collectPoolResources(host);
    expect(afterSwaps.geos).toEqual(first.geos);
    expect(afterSwaps.mats).toEqual(first.mats);
    expect(disposedGeoCount).toBe(0);
    expect(disposedMatCount).toBe(0);

    // Final system dispose frees all 4 cached geometries and all 12 pooled ShaderMaterials cleanly
    ribbons.dispose();
    expect(ribbons.activeCount).toBe(0);
    expect(ribbons.cachedGeometryCount).toBe(0);
    expect(ribbons.pooledSlotCount).toBe(0);
    expect(ribbons.pooledMaterialCount).toBe(0);
    expect(disposedGeoCount).toBe(4);
    expect(disposedMatCount).toBe(DRESS_RIBBON_POOL_SIZE * 4);
  });

  it('createDressRibbonPrewarmGroup compiles all 3 ribbon programs with zero Textures, auto-hides after 2 ticks, and disposes cleanly', () => {
    const prewarm = createDressRibbonPrewarmGroup();
    expect(prewarm.group.visible).toBe(true);
    const meshes: Mesh[] = [];
    prewarm.group.traverse((o) => {
      if (o instanceof Mesh) {
        meshes.push(o);
        const mat = o.material as ShaderMaterial;
        for (const u of Object.values(mat.uniforms)) {
          expect((u.value as Texture | null)?.isTexture === true).toBe(false);
        }
      }
    });
    expect(meshes).toHaveLength(3);
    prewarm.tick();
    expect(prewarm.group.visible).toBe(true);
    prewarm.tick();
    expect(prewarm.group.visible).toBe(false);
    prewarm.dispose();
    expect(prewarm.group.children).toHaveLength(0);
  });

  it('exp-yrp-3d-stage.ts uses lean floorOnly Gullwings glyph flash and no scene code references PCFSoftShadowMap', () => {
    const stripComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '');
    const expSrc = stripComments(readFileSync(join(ROOT, 'src/scenes/exp-yrp-3d-stage.ts'), 'utf8'));
    const wendigoSrc = stripComments(readFileSync(join(ROOT, 'src/scenes/wendigo-lake.ts'), 'utf8'));
    const stageSrc = stripComments(readFileSync(join(ROOT, 'src/engine/spira3d/Spira3dStage.ts'), 'utf8'));

    expect(expSrc).toContain('spawnSpherechangeRibbon([tmpActorPos.x, tmpActorPos.y, tmpActorPos.z], 1.05, true)');
    expect(expSrc).not.toContain('PCFSoftShadowMap');
    expect(wendigoSrc).not.toContain('PCFSoftShadowMap');
    expect(stageSrc).not.toContain('PCFSoftShadowMap');
  });
});
