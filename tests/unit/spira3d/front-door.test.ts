import { describe, expect, it } from 'vitest';
import { plateArtHtml, spira3dVistaUrl } from '../../../src/app/screens/frontend/chapterPlates.ts';
import { FLAGSHIP_3D_IDS } from '../../../src/app/screens/frontend/chapterGrid.ts';
import { has3dCutsceneStage } from '../../../src/engine/spira3d/Spira3dCutsceneStage.ts';

describe('Pure 3D Front Door & Unified 3D Vista Plates', () => {
  it('serves real in-engine 3D vista WebP plates with zero 2D character cutouts for all 6 flagship chapters', () => {
    expect(FLAGSHIP_3D_IDS).toHaveLength(6);
    for (const id of FLAGSHIP_3D_IDS) {
      const url = spira3dVistaUrl(id);
      expect(url).toContain(`vistas/${id}.webp`);
      expect(has3dCutsceneStage(id)).toBe(true);

      const heroHtml = plateArtHtml({ id, sceneKey: 'gagazet', silhouetteKeys: ['seymour-flux-body'], title: 'Test' }, 'hero', true);
      expect(heroHtml).toContain(`data-lazy-src="${url}"`);
      expect(heroHtml).not.toContain('art/characters/');
      expect(heroHtml).not.toContain('art/backdrops/');
    }
  });

  it('preserves legacy plate composition for non-flagship vault chapters', () => {
    expect(spira3dVistaUrl('yojimbo-cavern')).toBeNull();
    const html = plateArtHtml({ id: 'yojimbo-cavern', sceneKey: 'cavern', silhouetteKeys: ['yojimbo-cavern'], title: 'Yojimbo' }, 'hero');
    expect(html).toContain('art/backdrops/cavern.png');
    expect(html).toContain('art/characters/yojimbo-cavern/idle.png');
  });
});
