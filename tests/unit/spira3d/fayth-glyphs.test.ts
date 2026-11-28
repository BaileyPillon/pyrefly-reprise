import { describe, expect, it } from 'vitest';
import { classifyFaythSchool, SpiraFaythGlyphs } from '../../../src/engine/spira3d/SpiraFaythGlyphs.ts';

describe('SpiraFaythGlyphs', () => {
  it('classifies FFX and FFX-2 abilities into authentic Spiran magic schools', () => {
    expect(classifyFaythSchool('curaga', 'cast', 'ffx')).toBe('white');
    expect(classifyFaythSchool('firaga', 'cast', 'ffx')).toBe('black');
    expect(classifyFaythSchool('mega-death', 'cast', 'ffx')).toBe('dark');
    expect(classifyFaythSchool('spiral-cut', 'overdrive', 'ffx')).toBe('overdrive');
    expect(classifyFaythSchool('valefor', 'summon', 'ffx')).toBe('summon');
    expect(classifyFaythSchool('dressphere-change', 'ability', 'ffx2')).toBe('gullwings');
  });

  it('spawns, ticks, expires, and disposes glyphs, summon pillars, and spherechange ribbons cleanly', () => {
    const glyphs = new SpiraFaythGlyphs();
    glyphs.spawnCastGlyph([0, 0, 0], 'white', 1.0, 0.5);
    glyphs.spawnSummonPillar([1, 0, -1], 1.2);
    glyphs.spawnSpherechangeRibbon([-1, 0, 1], 1.0);
    // Summon pillar + spherechange each also spawn a floor glyph (1 + 2 + 2 = 5 active)
    expect(glyphs.activeCount).toBe(5);

    glyphs.update(0.6);
    expect(glyphs.activeCount).toBe(4);

    glyphs.update(2.0);
    expect(glyphs.activeCount).toBe(0);

    glyphs.spawnCastGlyph([0, 0, 0], 'overdrive', 1.4, 1.5);
    expect(glyphs.activeCount).toBe(1);
    glyphs.dispose();
    expect(glyphs.activeCount).toBe(0);
  });
});
