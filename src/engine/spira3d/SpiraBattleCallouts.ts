/**
 * Diegetic FFX / FFX-2 Battle Callout Ribbons (`src/engine/spira3d/SpiraBattleCallouts.ts`).
 *
 * Mounts an unobtrusive translucent Spira Crystal Glass callout ribbon in the battle overlay
 * (top-center-right, clear of Turn Order, Action Banner, Command Deck, and Party HP bars)
 * triggered from `SpiraCameraDirector` on iconic combat beats:
 *  - Overdrives & Grand Summons
 *  - Aeon Summons ("Come, Valefor!", "Rise, Bahamut!", ...)
 *  - Boss Telegraphs & Form Changes
 *  - Heavy & Lethal Finishers
 *  - Signature Guardian Arts (Tidus Haste/Slash, Auron Breaks, Yuna Prayers, Wakka Blitzball, Lulu Black Magic)
 *
 * Rate-limited so normal turns never spam, auto-fading cleanly in ~2.2s, and 100% disposed in `dispose()`.
 */

import '../../ui/spira/spira-battle-juice.css';

export type BattleCalloutTone =
  | 'overdrive'
  | 'summon'
  | 'telegraph'
  | 'form'
  | 'finisher'
  | 'ability'
  | 'victory';

export interface BattleCalloutSpec {
  readonly speaker: string;
  readonly tag: string;
  readonly line: string;
  readonly tone: BattleCalloutTone;
  /** 1 = standard art, 2 = heavy impact, 3 = telegraph, 4 = summon/form, 5 = overdrive/finisher/victory. */
  readonly priority: number;
  readonly durationMs?: number;
}

export type BattleCalloutMoment =
  | {
      readonly kind: 'overdrive';
      readonly actorId: string;
      readonly abilityId?: string;
      readonly abilityName?: string;
      readonly game?: 'ffx' | 'ffx2';
    }
  | {
      readonly kind: 'summon';
      readonly actorId: string;
      readonly abilityId?: string;
      readonly abilityName?: string;
    }
  | {
      readonly kind: 'telegraph';
      readonly enemyId: string;
      readonly stage: 1 | 2;
      readonly name?: string;
      readonly game?: 'ffx' | 'ffx2';
    }
  | {
      readonly kind: 'formChange';
      readonly enemyId: string;
      readonly game?: 'ffx' | 'ffx2';
    }
  | {
      readonly kind: 'finisher';
      readonly actorId?: string;
      readonly targetId: string;
      readonly game?: 'ffx' | 'ffx2';
    }
  | {
      readonly kind: 'heavy';
      readonly actorId?: string;
      readonly targetId: string;
      readonly game?: 'ffx' | 'ffx2';
    }
  | {
      readonly kind: 'spherechange';
      readonly actorId: string;
      readonly from?: string;
      readonly to?: string;
      readonly game?: 'ffx2';
    }
  | {
      readonly kind: 'ability';
      readonly actorId: string;
      readonly actionKind: string;
      readonly abilityId?: string;
      readonly abilityName?: string;
      readonly game?: 'ffx' | 'ffx2';
    }
  | {
      readonly kind: 'victory';
      readonly game?: 'ffx' | 'ffx2';
    };

export interface SpiraBattleCalloutsOptions {
  /** Optional explicit mount container (defaults to the live `.screen.battle-screen` overlay). */
  readonly mountRoot?: HTMLElement;
  /** Minimum interval in ms between standard-priority callouts. Default: 2600 ms. */
  readonly minIntervalMs?: number;
  /** Total visible hold duration before fade-out in ms. Default: 1880 ms (~2.2 s including fade). */
  readonly displayMs?: number;
}

const SPEAKER_NAMES: Readonly<Record<string, string>> = {
  tidus: 'TIDUS',
  yuna: 'YUNA',
  auron: 'AURON',
  wakka: 'WAKKA',
  lulu: 'LULU',
  kimahri: 'KIMAHRI',
  rikku: 'RIKKU',
  paine: 'PAINE',
  valefor: 'VALEFOR',
  ifrit: 'IFRIT',
  ixion: 'IXION',
  shiva: 'SHIVA',
  bahamut: 'BAHAMUT',
  anima: 'ANIMA',
  yojimbo: 'YOJIMBO',
  'seymour-flux': 'SEYMOUR FLUX',
  mortiorchis: 'MORTIORCHIS',
  evrae: 'EVRAE',
  yunalesca: 'LADY YUNALESCA',
  'braskas-final-aeon': "BRASKA'S FINAL AEON",
  wendigo: 'WENDIGO',
  'dark-bahamut': 'DARK BAHAMUT',
  'ffx2-bahamut': 'DARK BAHAMUT',
};

function speakerLabel(id?: string, game?: 'ffx' | 'ffx2'): string {
  if (!id) return 'SPIRA';
  const low = id.toLowerCase();
  if (low === 'bahamut' && game === 'ffx2') return 'DARK BAHAMUT';
  if (SPEAKER_NAMES[low]) return SPEAKER_NAMES[low]!;
  return low
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.toUpperCase())
    .join(' ');
}

function resolveSummonCallout(actorId: string, abilityId?: string, abilityName?: string): BattleCalloutSpec {
  const key = `${abilityId ?? ''} ${abilityName ?? ''}`.toLowerCase();
  const speaker = speakerLabel(actorId);
  if (key.includes('valefor')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Come, Valefor!', tone: 'summon', priority: 4 };
  }
  if (key.includes('ifrit')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Rise in flame, Ifrit!', tone: 'summon', priority: 4 };
  }
  if (key.includes('ixion')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Heed the storm, Ixion!', tone: 'summon', priority: 4 };
  }
  if (key.includes('shiva')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Grace us with frost, Shiva!', tone: 'summon', priority: 4 };
  }
  if (key.includes('bahamut')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Rise, Bahamut!', tone: 'summon', priority: 4 };
  }
  if (key.includes('anima')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Answer from the abyss, Anima!', tone: 'summon', priority: 4 };
  }
  if (key.includes('yojimbo')) {
    return { speaker, tag: 'AEON SUMMON', line: 'Lend us your blade, Yojimbo!', tone: 'summon', priority: 4 };
  }
  return { speaker, tag: 'AEON SUMMON', line: 'Hear the Fayth — come forth!', tone: 'summon', priority: 4 };
}

function resolveOverdriveCallout(
  actorId: string,
  abilityId?: string,
  abilityName?: string,
  game: 'ffx' | 'ffx2' = 'ffx',
): BattleCalloutSpec {
  const id = actorId.toLowerCase();
  const ab = `${abilityId ?? ''} ${abilityName ?? ''}`.toLowerCase();
  const isFfx2 = game === 'ffx2' || id === 'paine' || ab.includes('x2-');
  const speaker = speakerLabel(id, isFfx2 ? 'ffx2' : 'ffx');
  const tag = isFfx2 ? 'SPECIAL ART' : 'OVERDRIVE';

  // FFX-2 Gullwings Special Dresspheres & Signature Burst Arts (NEVER FFX Summoner lines!)
  if (isFfx2) {
    if (id === 'yuna') {
      if (ab.includes('floral')) {
        return { speaker, tag: 'SPECIAL DRESSPHERE', line: 'Floral Fallal — bloom in full light!', tone: 'overdrive', priority: 5 };
      }
      if (ab.includes('trigger-happy') || ab.includes('trigger happy')) {
        return { speaker, tag: 'GUNPLAY', line: 'Trigger Happy — locking on, rapid fire!', tone: 'overdrive', priority: 5 };
      }
      return { speaker, tag, line: 'Gullwings ready — giving it everything!', tone: 'overdrive', priority: 5 };
    }
    if (id === 'rikku') {
      if (ab.includes('machina')) {
        return { speaker, tag: 'SPECIAL DRESSPHERE', line: 'Machina Maw — full Al Bhed power!', tone: 'overdrive', priority: 5 };
      }
      return { speaker, tag, line: 'Gullwings combo — time to mix it up!', tone: 'overdrive', priority: 5 };
    }
    if (id === 'paine') {
      if (ab.includes('full-throttle') || ab.includes('throttle')) {
        return { speaker, tag: 'SPECIAL DRESSPHERE', line: 'Full Throttle — cutting straight through.', tone: 'overdrive', priority: 5 };
      }
      return { speaker, tag, line: 'Stay sharp. Ending this now.', tone: 'overdrive', priority: 5 };
    }
  }

  if (id === 'tidus') {
    if (ab.includes('blitz-ace') || ab.includes('blitz ace')) {
      return { speaker, tag, line: 'Blitz Ace — full speed!', tone: 'overdrive', priority: 5 };
    }
    if (ab.includes('spiral')) {
      return { speaker, tag, line: 'Spiral Cut — watch this!', tone: 'overdrive', priority: 5 };
    }
    return { speaker, tag, line: "Let's finish this — my story!", tone: 'overdrive', priority: 5 };
  }
  if (id === 'yuna') {
    return { speaker, tag, line: 'Hear my prayer — Grand Summon!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'auron') {
    if (ab.includes('banishing')) {
      return { speaker, tag, line: 'Banishing Blade — enough!', tone: 'overdrive', priority: 5 };
    }
    if (ab.includes('shooting')) {
      return { speaker, tag, line: 'Begone! Shooting Star!', tone: 'overdrive', priority: 5 };
    }
    return { speaker, tag, line: 'Enough! This ends right now.', tone: 'overdrive', priority: 5 };
  }
  if (id === 'wakka') {
    return { speaker, tag, line: 'Boom! Like happy festival fireworks!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'lulu') {
    return { speaker, tag, line: 'Brace yourself — Fury unleashed.', tone: 'overdrive', priority: 5 };
  }
  if (id === 'kimahri') {
    return { speaker, tag, line: 'Ronso pride — feel our strength!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'rikku') {
    return { speaker, tag, line: 'Time to mix things up!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'valefor') {
    return { speaker, tag: 'AEON OVERDRIVE', line: 'Energy Blast — pierce the sky!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'ifrit') {
    return { speaker, tag: 'AEON OVERDRIVE', line: 'Hellfire — burn to ash!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'ixion') {
    return { speaker, tag: 'AEON OVERDRIVE', line: "Thor's Hammer — strike true!", tone: 'overdrive', priority: 5 };
  }
  if (id === 'shiva') {
    return { speaker, tag: 'AEON OVERDRIVE', line: 'Diamond Dust — shatter in frost!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'bahamut') {
    return { speaker, tag: 'AEON OVERDRIVE', line: 'Mega Flare — heaven descends!', tone: 'overdrive', priority: 5 };
  }
  if (id === 'anima') {
    return { speaker, tag: 'AEON OVERDRIVE', line: 'Oblivion — drag them beneath!', tone: 'overdrive', priority: 5 };
  }
  const cleanName = abilityName?.trim();
  return {
    speaker,
    tag,
    line: cleanName ? `${cleanName} — unleashed!` : 'Power unleashed!',
    tone: 'overdrive',
    priority: 5,
  };
}

function resolveSpherechangeCallout(actorId: string, to?: string): BattleCalloutSpec {
  const id = actorId.toLowerCase();
  const sphere = (to ?? '').toLowerCase();
  const speaker = speakerLabel(id, 'ffx2');

  if (id === 'yuna') {
    if (sphere.includes('gunner')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Gunner ready — locking onto the target!', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('white-mage') || sphere.includes('white mage')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'White Mage — I will keep everyone standing!', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('dark-knight') || sphere.includes('dark knight')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Dark Knight — stepping into the shadows!', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('floral')) {
      return { speaker, tag: 'SPECIAL DRESSPHERE', line: 'Floral Fallal — full bloom!', tone: 'overdrive', priority: 5 };
    }
    return { speaker, tag: 'DRESSPHERE SWAP', line: 'Dressphere shift — ready for anything!', tone: 'ability', priority: 3 };
  }

  if (id === 'rikku') {
    if (sphere.includes('thief')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Thief mode — catch me if you can!', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('dark-knight') || sphere.includes('dark knight')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Dark Knight Rikku — armor, watch out!', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('alchemist')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Alchemist ready — mixing time!', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('machina')) {
      return { speaker, tag: 'SPECIAL DRESSPHERE', line: 'Machina Maw — rolling out!', tone: 'overdrive', priority: 5 };
    }
    return { speaker, tag: 'DRESSPHERE SWAP', line: 'Spherechange — check out this new look!', tone: 'ability', priority: 3 };
  }

  if (id === 'paine') {
    if (sphere.includes('warrior')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Warrior. Ready to cut through.', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('dark-knight') || sphere.includes('dark knight')) {
      return { speaker, tag: 'DRESSPHERE SWAP', line: 'Dark Knight. Let us see them endure this.', tone: 'ability', priority: 3 };
    }
    if (sphere.includes('full-throttle') || sphere.includes('throttle')) {
      return { speaker, tag: 'SPECIAL DRESSPHERE', line: 'Full Throttle — no holding back.', tone: 'overdrive', priority: 5 };
    }
    return { speaker, tag: 'DRESSPHERE SWAP', line: 'Changing spheres. Stay out of my way.', tone: 'ability', priority: 3 };
  }

  return { speaker, tag: 'DRESSPHERE SWAP', line: 'Garment Grid aligned — shifting spheres!', tone: 'ability', priority: 3 };
}

function resolveTelegraphCallout(
  enemyId: string,
  stage: 1 | 2,
  name?: string,
  game?: 'ffx' | 'ffx2',
): BattleCalloutSpec {
  const id = enemyId.toLowerCase();
  const isDarkBahamut = id.includes('bahamut') && (game === 'ffx2' || id.includes('dark') || id.includes('x2'));
  const speaker = isDarkBahamut ? 'DARK BAHAMUT' : speakerLabel(id, game);
  const cleanName = name?.trim();
  const tag = stage === 2 ? 'IMMINENT THREAT' : 'BOSS TELEGRAPH';

  if (stage === 2) {
    if (id.includes('seymour') || id.includes('mortiorchis')) {
      return { speaker, tag, line: 'Total Annihilation — brace for impact!', tone: 'telegraph', priority: 4 };
    }
    if (id.includes('evrae')) {
      return { speaker, tag, line: 'Poison Breath imminent — pull back!', tone: 'telegraph', priority: 4 };
    }
    if (id.includes('yunalesca')) {
      return { speaker, tag, line: 'Mega-Death approaches — hold the line!', tone: 'telegraph', priority: 4 };
    }
    if (id.includes('braska')) {
      return { speaker, tag, line: 'Triumphant Grasp builds — guard up!', tone: 'telegraph', priority: 4 };
    }
    if (id.includes('bahamut')) {
      return {
        speaker: isDarkBahamut ? 'DARK BAHAMUT' : speaker,
        tag,
        line: 'Mega Flare at zero — raise Shell and brace!',
        tone: 'telegraph',
        priority: 4,
      };
    }
    return {
      speaker,
      tag,
      line: cleanName ? `${cleanName} — brace for impact!` : 'Devastating blow imminent!',
      tone: 'telegraph',
      priority: 4,
    };
  }

  if (id.includes('bahamut')) {
    const hasCount = Boolean(cleanName && /\b[1-5]\b|countdown/i.test(cleanName));
    return {
      speaker: isDarkBahamut ? 'DARK BAHAMUT' : speaker,
      tag: 'MEGA FLARE COUNTDOWN',
      line: hasCount
        ? `${cleanName} — keep up the pressure and ready Shell!`
        : 'Mega Flare countdown — break its magic and raise Shell!',
      tone: 'telegraph',
      priority: 3,
    };
  }

  return {
    speaker,
    tag,
    line: cleanName ? `${cleanName} — gathering power...` : 'Ominous energy surges across the arena...',
    tone: 'telegraph',
    priority: 3,
  };
}

function resolveFormChangeCallout(enemyId: string, game?: 'ffx' | 'ffx2'): BattleCalloutSpec {
  const id = enemyId.toLowerCase();
  const speaker = speakerLabel(id, game);
  if (id.includes('yunalesca')) {
    return { speaker, tag: 'PHASE SHIFT', line: 'She sheds her form — the true trial begins!', tone: 'form', priority: 4 };
  }
  if (id.includes('seymour')) {
    return { speaker, tag: 'PHASE SHIFT', line: 'The unsent surges with dark resolve!', tone: 'form', priority: 4 };
  }
  if (id.includes('braska')) {
    return { speaker, tag: 'PHASE SHIFT', line: 'The Final Aeon draws its great blade!', tone: 'form', priority: 4 };
  }
  return { speaker, tag: 'PHASE SHIFT', line: 'The foe shifts form — stay sharp!', tone: 'form', priority: 4 };
}

function resolveFinisherCallout(actorId?: string, targetId?: string, game?: 'ffx' | 'ffx2'): BattleCalloutSpec {
  const id = (actorId ?? '').toLowerCase();
  const target = (targetId ?? '').toLowerCase();
  const isFfx2 = game === 'ffx2' || id === 'paine';
  const speaker = speakerLabel(id || undefined, isFfx2 ? 'ffx2' : 'ffx');

  if (isFfx2) {
    if (id === 'yuna') {
      return {
        speaker,
        tag: 'FINISHING BLOW',
        line: target.includes('bahamut')
          ? 'Rest peacefully now, old friend.'
          : 'Time to wrap this up — Gullwings style!',
        tone: 'finisher',
        priority: 5,
      };
    }
    if (id === 'rikku') {
      return { speaker, tag: 'FINISHING BLOW', line: 'Gullwings win — chalk up another one!', tone: 'finisher', priority: 5 };
    }
    if (id === 'paine') {
      return { speaker, tag: 'FINISHING BLOW', line: 'Done and dusted.', tone: 'finisher', priority: 5 };
    }
  }

  const lines: Readonly<Record<string, string>> = {
    tidus: "That's game — decisive strike!",
    auron: 'Rest in peace.',
    yuna: 'May you find peace in the Farplane.',
    wakka: 'Right through the goal, ya!',
    lulu: 'Ashes and silence.',
    kimahri: 'Ronso honor stands unbroken.',
    rikku: "Boom — got 'em!",
    paine: 'Done and dusted.',
  };
  return {
    speaker,
    tag: 'FINISHING BLOW',
    line: lines[id] ?? 'Decisive finishing blow!',
    tone: 'finisher',
    priority: 5,
  };
}

function resolveFfx2AbilityCallout(
  id: string,
  actionKind: string,
  ab: string,
  abilityName?: string,
): BattleCalloutSpec | null {
  const speaker = speakerLabel(id, 'ffx2');
  const full = `${ab} ${(abilityName ?? '').toLowerCase()}`;

  // Dressphere swap via actionKind or abilityId
  if (actionKind === 'spherechange' || ab.includes('spherechange') || ab.includes('dressphere')) {
    return resolveSpherechangeCallout(id, abilityName ?? ab);
  }

  // Shared FFX-2 signature dressphere arts across all 3 Gullwings (any girl can wear any sphere!)
  if (full.includes('trigger-happy') || full.includes('trigger happy')) {
    const line =
      id === 'yuna'
        ? 'Trigger Happy — locking on, rapid fire!'
        : id === 'rikku'
          ? 'Trigger Happy — firing nonstop!'
          : 'Trigger Happy — locking targets down.';
    return { speaker, tag: 'GUNPLAY', line, tone: 'overdrive', priority: 4 };
  }
  if (full.includes('darkness') || full.includes('black-sky') || full.includes('black sky') || full.includes('charon')) {
    const line =
      id === 'paine'
        ? 'Darkness — cleave right through.'
        : id === 'rikku'
          ? 'Darkness — slicing straight past that armor!'
          : 'Channeling Darkness — brace yourselves!';
    return { speaker, tag: 'DARK KNIGHT', line, tone: 'ability', priority: 3 };
  }
  if (full.includes('sentinel')) {
    const line =
      id === 'paine'
        ? 'Sentinel up. Come at me.'
        : id === 'rikku'
          ? 'Sentinel stance — try getting past me!'
          : 'Holding the front — stand behind me!';
    return { speaker, tag: 'SENTINEL', line, tone: 'ability', priority: 3 };
  }

  // Yuna (FFX-2 Gullwing: Gunner, White Mage, Songstress, etc. — ZERO FFX Summoner lines!)
  if (id === 'yuna') {
    if (
      ab.includes('cheap-shot') ||
      ab.includes('table-turner') ||
      ab.includes('enchanted-ammo') ||
      ab.includes('on-the-level') ||
      ab.includes('burst-shot') ||
      ab.includes('potshot') ||
      ab.includes('scatter') ||
      ab.includes('target-mp') ||
      ab.includes('quarter-pounder')
    ) {
      return { speaker, tag: 'GUNPLAY', line: 'Right through their guard — fire!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('cure') || ab.includes('cura') || ab.includes('curaga') || ab.includes('pray') || ab.includes('life') || ab.includes('esuna') || ab.includes('vigor')) {
      return { speaker, tag: 'WHITE MAGIC', line: 'Hang in there — patching you up!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('protect') || ab.includes('shell') || ab.includes('reflect') || ab.includes('dispel') || ab.includes('regen')) {
      return { speaker, tag: 'WHITE MAGIC', line: 'Barriers up — stay sharp, everyone!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('break')) {
      return { speaker, tag: 'SWORDPLAY', line: 'Weakening their stance — keep pressing!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack' || ab.includes('gunner-attack')) {
      return { speaker, tag: 'GUNNER', line: 'Take aim — steady now!', tone: 'ability', priority: 1 };
    }
  }

  // Rikku (FFX-2 Gullwing: Thief, Alchemist, Dark Knight, etc.)
  if (id === 'rikku') {
    if (ab.includes('steal') || ab.includes('pilfer') || ab.includes('sticky') || ab.includes('master-thief') || ab.includes('soul-swipe')) {
      return { speaker, tag: 'THIEF', line: "Finders keepers — I'll take that!", tone: 'ability', priority: 2 };
    }
    if (ab.includes('borrowed-time')) {
      return { speaker, tag: 'THIEF', line: 'Hold still — Borrowed Time!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('mix') || ab.includes('stash') || ab.includes('use') || actionKind === 'item') {
      return { speaker, tag: 'ALCHEMIST', line: 'Al Bhed mix coming right up!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('cure') || ab.includes('cura') || ab.includes('curaga') || ab.includes('pray') || ab.includes('esuna')) {
      return { speaker, tag: 'WHITE MAGIC', line: 'Quick patch-up — back in the fight!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack' || ab.includes('thief-attack')) {
      return { speaker, tag: 'THIEF', line: 'Double strike — too fast for ya!', tone: 'ability', priority: 1 };
    }
  }

  // Paine (FFX-2 Gullwing: Warrior, Dark Knight, Samurai, etc.)
  if (id === 'paine') {
    if (ab.includes('break')) {
      return { speaker, tag: 'SWORDPLAY', line: 'Breaking their guard — now strike.', tone: 'ability', priority: 2 };
    }
    if (
      ab.includes('flametongue') ||
      ab.includes('ice-brand') ||
      ab.includes('thunder-blade') ||
      ab.includes('liquid-steel') ||
      ab.includes('excalibur') ||
      ab.includes('demi-sword')
    ) {
      return { speaker, tag: 'SWORDPLAY', line: 'Steel and edge — feel this.', tone: 'ability', priority: 2 };
    }
    if (ab.includes('assault')) {
      return { speaker, tag: 'WARRIOR', line: 'All out — Assault.', tone: 'ability', priority: 2 };
    }
    if (ab.includes('delay')) {
      return { speaker, tag: 'SWORDPLAY', line: 'Knock them back — buy us time.', tone: 'ability', priority: 2 };
    }
    if (ab.includes('cure') || ab.includes('cura') || ab.includes('curaga') || ab.includes('shell') || ab.includes('protect')) {
      return { speaker, tag: 'WHITE MAGIC', line: 'Stay standing. We are not done yet.', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack' || ab.includes('warrior-attack')) {
      return { speaker, tag: 'WARRIOR', line: 'Out of my way.', tone: 'ability', priority: 1 };
    }
  }

  if (abilityName && (actionKind === 'cast' || actionKind === 'ability')) {
    return { speaker, tag: 'DRESSPHERE ART', line: `${abilityName.trim()}!`, tone: 'ability', priority: 1 };
  }
  return null;
}

function resolveAbilityCallout(
  actorId: string,
  actionKind: string,
  abilityId?: string,
  abilityName?: string,
  game: 'ffx' | 'ffx2' = 'ffx',
): BattleCalloutSpec | null {
  const id = actorId.toLowerCase();
  const ab = (abilityId ?? '').toLowerCase();
  const isFfx2 =
    game === 'ffx2' ||
    id === 'paine' ||
    actionKind === 'spherechange' ||
    ab.startsWith('x2-') ||
    ab.includes('spherechange') ||
    ab.includes('dressphere');

  if (isFfx2) {
    return resolveFfx2AbilityCallout(id, actionKind, ab, abilityName);
  }

  const speaker = speakerLabel(id, 'ffx');

  // Tidus — Haste, Slow/Delay, Cheer, Quick Hit & Blade Arts
  if (id === 'tidus') {
    if (ab.includes('haste')) {
      return { speaker, tag: 'TIME MAGIC', line: 'Speeding things up — Haste!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('slow') || ab.includes('delay')) {
      return { speaker, tag: 'BLADE ART', line: 'Not so fast — hold right there!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('cheer')) {
      return { speaker, tag: 'RALLY', line: 'Keep your spirits up — we got this!', tone: 'ability', priority: 1 };
    }
    if (ab.includes('provoke')) {
      return { speaker, tag: 'BLADE ART', line: 'Over here — eyes on me!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('quick-hit') || ab.includes('slash')) {
      return { speaker, tag: 'QUICK STRIKE', line: 'Too slow — cutting straight through!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack') {
      return { speaker, tag: 'BROTHERHOOD', line: 'Here I come!', tone: 'ability', priority: 1 };
    }
  }

  // Auron — Power/Armor/Magic/Mental Breaks & Sentinel
  if (id === 'auron') {
    if (ab.includes('power-break') || ab.includes('magic-break')) {
      return { speaker, tag: 'GUARD BREAK', line: 'Break their strength!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('break')) {
      return { speaker, tag: 'GUARD BREAK', line: 'Shatter their defense!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('sentinel') || ab.includes('guard')) {
      return { speaker, tag: 'VANGUARD', line: 'Stand behind me.', tone: 'ability', priority: 2 };
    }
    if (ab.includes('threaten')) {
      return { speaker, tag: 'BUSHIDO', line: 'Freeze where you stand.', tone: 'ability', priority: 1 };
    }
    if (actionKind === 'attack') {
      return { speaker, tag: 'KATANA', line: 'Out of my way.', tone: 'ability', priority: 1 };
    }
  }

  // Yuna (FFX Summoner) — Prayers, White Magic, Holy & Protective Wards
  if (id === 'yuna') {
    if (ab.includes('holy')) {
      return { speaker, tag: 'SACRED LIGHT', line: 'Sacred light — banish the dark!', tone: 'summon', priority: 3 };
    }
    if (ab.includes('cure') || ab.includes('cura') || ab.includes('curaga') || ab.includes('pray') || ab.includes('life') || ab.includes('esuna') || ab.includes('regen')) {
      return { speaker, tag: 'WHITE MAGIC', line: 'Light of Spira, mend our wounds!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('protect') || ab.includes('shell') || ab.includes('reflect') || ab.includes('nul') || ab.includes('dispel')) {
      return { speaker, tag: 'FAYTH WARD', line: 'May the Fayth shield us!', tone: 'ability', priority: 2 };
    }
  }

  // Wakka — Blitzball Strikes & Status Busters
  if (id === 'wakka') {
    if (ab.includes('buster') || ab.includes('dark') || ab.includes('silence') || ab.includes('sleep') || ab.includes('drain')) {
      return { speaker, tag: 'BLITZ ART', line: 'Aurochs curveball — catch this, ya!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack') {
      return { speaker, tag: 'BLITZBALL', line: 'Heads up — coming right at ya!', tone: 'ability', priority: 1 };
    }
  }

  // Lulu — Black Magic
  if (id === 'lulu') {
    if (ab.includes('fire') || ab.includes('fira') || ab.includes('firaga')) {
      return { speaker, tag: 'BLACK MAGIC', line: 'Burn to cinders!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('blizz')) {
      return { speaker, tag: 'BLACK MAGIC', line: 'Yield to frozen stillness!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('thund')) {
      return { speaker, tag: 'BLACK MAGIC', line: 'Heavens, strike them down!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('water')) {
      return { speaker, tag: 'BLACK MAGIC', line: 'Drown in the deep!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'cast' || ab.includes('bio') || ab.includes('flare') || ab.includes('ultima') || ab.includes('demi') || ab.includes('drain') || ab.includes('osmose')) {
      return { speaker, tag: 'BLACK MAGIC', line: 'Witness true Black Magic.', tone: 'ability', priority: 2 };
    }
  }

  // Kimahri — Ronso Arts (chapter-agnostic so lines stay authentic aboard the Fahrenheit, Gagazet, Zanarkand & Sin!)
  if (id === 'kimahri') {
    if (ab.includes('mighty-guard') || ab.includes('white-wind')) {
      return { speaker, tag: 'RONSO ART', line: 'Kimahri shields the guardians!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('lancet') || ab.includes('jump') || ab.includes('breath') || ab.includes('seed') || ab.includes('kick') || ab.includes('nova')) {
      return { speaker, tag: 'RONSO ART', line: 'Ronso spear strikes true!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack') {
      return { speaker, tag: 'RONSO SPEAR', line: 'Kimahri will not yield!', tone: 'ability', priority: 1 };
    }
  }

  // Rikku (FFX) — Al Bhed Craft
  if (id === 'rikku') {
    if (ab.includes('steal') || ab.includes('mug')) {
      return { speaker, tag: 'AL BHED CRAFT', line: "Yoink — I'll be taking that!", tone: 'ability', priority: 2 };
    }
    if (ab.includes('use') || ab.includes('mix') || actionKind === 'item') {
      return { speaker, tag: 'AL BHED CRAFT', line: 'Al Bhed ingenuity to the rescue!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack') {
      return { speaker, tag: 'AL BHED', line: 'Ready or not, here I come!', tone: 'ability', priority: 1 };
    }
  }

  // Generic named special ability
  if (abilityName && (actionKind === 'cast' || actionKind === 'ability')) {
    return { speaker, tag: 'COMBAT ART', line: `${abilityName.trim()}!`, tone: 'ability', priority: 1 };
  }
  return null;
}

/** Pure resolver converting a battle moment into an authentic Spira callout spec (or `null`). */
export function resolveBattleCallout(moment: BattleCalloutMoment): BattleCalloutSpec | null {
  switch (moment.kind) {
    case 'overdrive':
      return resolveOverdriveCallout(moment.actorId, moment.abilityId, moment.abilityName, moment.game ?? 'ffx');
    case 'summon':
      return resolveSummonCallout(moment.actorId, moment.abilityId, moment.abilityName);
    case 'spherechange':
      return resolveSpherechangeCallout(moment.actorId, moment.to);
    case 'telegraph':
      return resolveTelegraphCallout(moment.enemyId, moment.stage, moment.name, moment.game);
    case 'formChange':
      return resolveFormChangeCallout(moment.enemyId, moment.game);
    case 'finisher':
      return resolveFinisherCallout(moment.actorId, moment.targetId, moment.game);
    case 'heavy':
      return {
        speaker: speakerLabel(moment.actorId, moment.game),
        tag: 'CRITICAL IMPACT',
        line: 'Breakthrough strike — right on the mark!',
        tone: 'finisher',
        priority: 2,
      };
    case 'ability':
      return resolveAbilityCallout(
        moment.actorId,
        moment.actionKind,
        moment.abilityId,
        moment.abilityName,
        moment.game ?? 'ffx',
      );
    case 'victory':
      return {
        speaker: moment.game === 'ffx2' ? 'GULLWINGS' : 'GUARDIANS',
        tag: 'VICTORY',
        line:
          moment.game === 'ffx2'
            ? 'Mission complete — Y, R, P in position!'
            : 'The echoes settle — well fought!',
        tone: 'victory',
        priority: 5,
        durationMs: 2400,
      };
  }
}

export class SpiraBattleCallouts {
  private container: HTMLElement | null = null;
  private activeEl: HTMLElement | null = null;
  private active: BattleCalloutSpec | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private removeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastShownAt = -Infinity;
  private lastPriority = 0;
  private disposed = false;

  private readonly minIntervalMs: number;
  private readonly displayMs: number;
  private readonly explicitRoot?: HTMLElement;

  constructor(
    private readonly game: 'ffx' | 'ffx2' = 'ffx',
    opts: SpiraBattleCalloutsOptions = {},
  ) {
    this.minIntervalMs = opts.minIntervalMs ?? 2600;
    this.displayMs = opts.displayMs ?? 1880;
    this.explicitRoot = opts.mountRoot;
  }

  get activeSpec(): BattleCalloutSpec | null {
    return this.active;
  }

  get mounted(): boolean {
    return this.container !== null && this.container.isConnected;
  }

  private resolveHost(): HTMLElement | null {
    if (this.explicitRoot) return this.explicitRoot;
    if (typeof document === 'undefined') return null;
    return (
      document.querySelector<HTMLElement>('.screen.battle-screen') ??
      document.getElementById('ui')
    );
  }

  private ensureMounted(): HTMLElement | null {
    if (this.disposed) return null;
    if (this.container && this.container.isConnected) return this.container;
    const host = this.resolveHost();
    if (!host) return null;
    const el = document.createElement('div');
    el.className = this.game === 'ffx2' ? 'spira-callouts spira-callouts--ffx2' : 'spira-callouts spira-callouts--ffx';
    el.dataset['role'] = 'spira-battle-callouts';
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    host.appendChild(el);
    this.container = el;
    return el;
  }

  private clearTimers(): void {
    if (this.fadeTimer !== null) {
      clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
    }
    if (this.removeTimer !== null) {
      clearTimeout(this.removeTimer);
      this.removeTimer = null;
    }
  }

  /**
   * Show a callout ribbon if allowed by the rate-limiter & priority rules.
   * High-priority moments (priority >= 4: Overdrives, Summons, Form Changes, Finishers, Victory)
   * can preempt lower-priority callouts cleanly with a short 450 ms double-fire guard.
   */
  show(spec: BattleCalloutSpec, opts: { reducedMotion?: boolean; nowMs?: number } = {}): boolean {
    if (this.disposed) return false;
    const now = opts.nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const elapsed = now - this.lastShownAt;

    const canPreempt = spec.priority >= 4 && spec.priority > this.lastPriority && elapsed >= 450;
    const isUrgent = spec.priority >= 5 && elapsed >= 450;
    if (!canPreempt && !isUrgent) {
      if (this.active && spec.priority <= this.lastPriority && elapsed < this.minIntervalMs) {
        return false;
      }
      if (elapsed < this.minIntervalMs) {
        return false;
      }
    }

    const root = this.ensureMounted();
    if (!root) return false;

    this.clearTimers();
    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }

    const reduced =
      opts.reducedMotion === true ||
      (typeof document !== 'undefined' && document.documentElement.classList.contains('reduce-motion'));

    const card = document.createElement('div');
    card.className = `spira-callout spira-callout--${spec.tone}${reduced ? ' spira-callout--reduced' : ''}`;
    card.dataset['tone'] = spec.tone;

    const edge = document.createElement('div');
    edge.className = 'spira-callout__edge';

    const body = document.createElement('div');
    body.className = 'spira-callout__body';

    const meta = document.createElement('div');
    meta.className = 'spira-callout__meta';

    const gem = document.createElement('span');
    gem.className = 'spira-callout__gem';
    const speaker = document.createElement('span');
    speaker.className = 'spira-callout__speaker';
    speaker.textContent = spec.speaker;
    const sep = document.createElement('span');
    sep.className = 'spira-callout__sep';
    sep.textContent = '·';
    const tag = document.createElement('span');
    tag.className = 'spira-callout__tag';
    tag.textContent = spec.tag;

    meta.append(gem, speaker, sep, tag);

    const line = document.createElement('div');
    line.className = 'spira-callout__line';
    line.textContent = spec.line;

    body.append(meta, line);

    const sheen = document.createElement('div');
    sheen.className = 'spira-callout__sheen';

    card.append(edge, body, sheen);
    root.appendChild(card);

    this.activeEl = card;
    this.active = spec;
    this.lastShownAt = now;
    this.lastPriority = spec.priority;

    const holdMs = spec.durationMs ?? this.displayMs;
    const fadeOutMs = 320;

    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null;
      if (this.disposed || this.activeEl !== card) return;
      card.classList.add('spira-callout--out');
      this.removeTimer = setTimeout(() => {
        this.removeTimer = null;
        if (this.activeEl === card) {
          card.remove();
          this.activeEl = null;
          this.active = null;
          this.lastPriority = 0;
        }
      }, fadeOutMs);
    }, holdMs);

    return true;
  }

  /** Resolve a semantic combat moment and display its callout ribbon if applicable. */
  trigger(moment: BattleCalloutMoment, opts: { reducedMotion?: boolean; nowMs?: number } = {}): boolean {
    const normalized: BattleCalloutMoment =
      moment.kind === 'summon' || moment.kind === 'spherechange'
        ? moment
        : moment.game !== undefined
          ? moment
          : { ...moment, game: this.game };
    const spec = resolveBattleCallout(normalized);
    if (!spec) return false;
    return this.show(spec, opts);
  }

  clear(): void {
    this.clearTimers();
    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }
    this.active = null;
    this.lastPriority = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
  }
}
