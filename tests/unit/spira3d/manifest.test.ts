import { describe, expect, it } from 'vitest';
import {
  candidateAssetPaths,
  rippedStageForced,
  SPIRA_PBR_DIR,
  SPIRA_PBR_MANIFEST,
  vault2dEnabled,
} from '../../../src/engine/spira3d/SpiraPbrManifest.ts';

describe('SpiraPbrManifest', () => {
  it('always prefers custom Meshy PBR drop-in paths before local fallbacks', () => {
    const paths = candidateAssetPaths('seymour-flux');
    expect(paths).toHaveLength(2);
    expect(paths[0]).toEqual({
      relPath: `${SPIRA_PBR_DIR}/seymour-flux.glb`,
      source: 'pbr-dropin',
      emissiveLift: 0.06,
    });
    expect(paths[1]!.source).toBe('fallback');
    expect(paths[1]!.relPath).toBe('models-exp/spira/seymour-flux.glb');
  });

  it('covers all flagship FFX bosses and extra Aeons with positive target heights', () => {
    for (const id of ['seymour-flux', 'evrae', 'yunalesca', 'braskas-final-aeon', 'yu-pagoda-left', 'yu-pagoda-right', 'bahamut', 'anima']) {
      const entry = SPIRA_PBR_MANIFEST[id];
      expect(entry).toBeDefined();
      expect(entry!.targetHeight).toBeGreaterThan(2.0);
      expect(entry!.pbrFile.startsWith(SPIRA_PBR_DIR)).toBe(true);
    }
  });

  it('keeps ripped stages and the 2D vault disabled by default and enables them on query flags', () => {
    expect(rippedStageForced('')).toBe(false);
    expect(rippedStageForced('?stage=rip')).toBe(true);
    expect(vault2dEnabled('')).toBe(false);
    expect(vault2dEnabled('?vault=2d')).toBe(true);
    expect(vault2dEnabled('?board=classic')).toBe(true);
  });
});
