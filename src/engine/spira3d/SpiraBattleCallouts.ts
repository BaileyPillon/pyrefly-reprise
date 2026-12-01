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
    }
  | {
      readonly kind: 'formChange';
      readonly enemyId: string;
    }
  | {
      readonly kind: 'finisher';
      readonly actorId?: string;
      readonly targetId: string;
    }
  | {
      readonly kind: 'heavy';
      readonly actorId?: string;
      readonly targetId: string;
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
};

function speakerLabel(id?: string): string {
  if (!id) return 'SPIRA';
  const low = id.toLowerCase();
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
  const speaker = speakerLabel(id);
  const tag = game === 'ffx2' ? 'SPECIAL ART' : 'OVERDRIVE';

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

function resolveTelegraphCallout(enemyId: string, stage: 1 | 2, name?: string): BattleCalloutSpec {
  const id = enemyId.toLowerCase();
  const speaker = speakerLabel(id);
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
      return { speaker, tag, line: 'Mega Flare imminent — raise Shell!', tone: 'telegraph', priority: 4 };
    }
    return {
      speaker,
      tag,
      line: cleanName ? `${cleanName} — brace for impact!` : 'Devastating blow imminent!',
      tone: 'telegraph',
      priority: 4,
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

function resolveFormChangeCallout(enemyId: string): BattleCalloutSpec {
  const id = enemyId.toLowerCase();
  const speaker = speakerLabel(id);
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

function resolveFinisherCallout(actorId?: string): BattleCalloutSpec {
  const id = (actorId ?? '').toLowerCase();
  const speaker = speakerLabel(id || undefined);
  const lines: Readonly<Record<string, string>> = {
    tidus: "That's game — decisive strike!",
    auron: 'Rest in peace.',
    yuna: 'May you find peace in the Farplane.',
    wakka: 'Right through the goal, ya!',
    lulu: 'Ashes and silence.',
    kimahri: 'The mountain path is clear.',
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

function resolveAbilityCallout(
  actorId: string,
  actionKind: string,
  abilityId?: string,
  abilityName?: string,
): BattleCalloutSpec | null {
  const id = actorId.toLowerCase();
  const ab = (abilityId ?? '').toLowerCase();
  const speaker = speakerLabel(id);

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
    if (ab.includes('quick-hit') || ab.includes('slash')) {
      return { speaker, tag: 'QUICK STRIKE', line: 'Too slow — cutting straight through!', tone: 'ability', priority: 2 };
    }
    if (actionKind === 'attack') {
      return { speaker, tag: 'BROTHERHOOD', line: 'Here I come!', tone: 'ability', priority: 1 };
    }
  }

  // Auron — Power/Armor/Magic/Mental Breaks & Sentinel
  if (id === 'auron') {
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

  // Yuna — Prayers, White Magic, Holy & Protective Wards
  if (id === 'yuna') {
    if (ab.includes('holy')) {
      return { speaker, tag: 'SACRED LIGHT', line: 'Sacred light — banish the dark!', tone: 'summon', priority: 3 };
    }
    if (ab.includes('cure') || ab.includes('cura') || ab.includes('curaga') || ab.includes('pray') || ab.includes('life') || ab.includes('esuna')) {
      return { speaker, tag: 'WHITE MAGIC', line: 'Light of Spira, mend our wounds!', tone: 'ability', priority: 2 };
    }
    if (ab.includes('protect') || ab.includes('shell') || ab.includes('reflect') || ab.includes('nul') || ab.includes('dispel')) {
      return { speaker, tag: 'FAYTH WARD', line: 'May the Fayth shield us!', tone: 'ability', priority: 2 };
    }
  }

  // Wakka — Blitzball Strikes & Status Busters
  if (id === 'wakka') {
    if (ab.includes('buster') || ab.includes('dark') || ab.includes('silence') || ab.includes('sleep')) {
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
    if (actionKind === 'cast' || ab.includes('bio') || ab.includes('flare') || ab.includes('ultima') || ab.includes('demi')) {
      return { speaker, tag: 'BLACK MAGIC', line: 'Witness true Black Magic.', tone: 'ability', priority: 2 };
    }
  }

  // Kimahri — Ronso Arts
  if (id === 'kimahri') {
    if (ab.includes('lancet') || ab.includes('jump') || ab.includes('mighty-guard') || ab.includes('white-wind')) {
      return { speaker, tag: 'RONSO ART', line: 'Kimahri protects Yuna!', tone: 'ability', priority: 2 };
    }
  }

  // Rikku — Al Bhed Craft
  if (id === 'rikku') {
    if (ab.includes('steal') || ab.includes('use') || ab.includes('mix') || actionKind === 'item') {
      return { speaker, tag: 'AL BHED CRAFT', line: 'Al Bhed ingenuity to the rescue!', tone: 'ability', priority: 2 };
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
    case 'telegraph':
      return resolveTelegraphCallout(moment.enemyId, moment.stage, moment.name);
    case 'formChange':
      return resolveFormChangeCallout(moment.enemyId);
    case 'finisher':
      return resolveFinisherCallout(moment.actorId);
    case 'heavy':
      return {
        speaker: speakerLabel(moment.actorId),
        tag: 'CRITICAL IMPACT',
        line: 'Breakthrough strike — right on the mark!',
        tone: 'finisher',
        priority: 2,
      };
    case 'ability':
      return resolveAbilityCallout(moment.actorId, moment.actionKind, moment.abilityId, moment.abilityName);
    case 'victory':
      return {
        speaker: moment.game === 'ffx2' ? 'GULLWINGS' : 'GUARDIANS',
        tag: 'VICTORY',
        line: 'The echoes settle — well fought!',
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
    const spec = resolveBattleCallout(moment);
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
