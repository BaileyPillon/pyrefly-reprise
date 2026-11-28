import { buildDreamsEndArena } from './buildDreamsEndArena.ts';
import { buildFahrenheitArena } from './buildFahrenheitArena.ts';
import { buildGagazetArena } from './buildGagazetArena.ts';
import { buildZanarkandDomeArena } from './buildZanarkandDomeArena.ts';
import type { ModularArenaBuild, ModularArenaId, ModularArenaOptions } from './types.ts';

export type { ModularArenaBuild, ModularArenaId, ModularArenaOptions } from './types.ts';

export function buildModularSpiraArena(id: ModularArenaId, opts: ModularArenaOptions = {}): ModularArenaBuild {
  switch (id) {
    case 'gagazet':
      return buildGagazetArena(opts);
    case 'fahrenheit':
      return buildFahrenheitArena(opts);
    case 'zanarkand-dome':
      return buildZanarkandDomeArena(opts);
    case 'dreams-end':
      return buildDreamsEndArena(opts);
  }
}
