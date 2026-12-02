/**
 * PR-0031 / PR-0178 (FFX only): the top TARGET plate.
 *
 * Both approved targeting frames (`docs/concepts/targeting/b-ring-and-dim/`) show a TARGET plate
 * naming the set, but the tile's reaction names only the hand, the ring and the dim as
 * must-remain; the plate is under `inferred` (`docs/plans/pr-0031-method-check.md`). Rule 15: an
 * inferred property needs Bailey's yes before it ships, so it waits behind this switch for plan
 * §8 Q5 ("build it for FFX? recommend yes"); the answer costs one flag. Bailey said yes on
 * 2026-09-27 ("I'll go with all of your recommendations", D-249), so it ships ON. Desktop only:
 * the phone HUD's own target card names the target (`phone-hud-parts.css` hides the plate).
 * FFX-2 draws its own plates.
 */

import type {
  AbilityDef,
  Affinity,
  AnyCombatant,
  AvailableCommand,
  ElementId,
  ElementalAffinities,
  FFXCombatant,
} from '../../battle/common/types.ts';
import { CORE_ABILITIES } from '../../battle/ffx/registry.ts';
import { ABILITIES, ITEMS } from '../../data/ffx/index.ts';
import { proMarkersOn } from '../common/proMarkers.ts'; // lane pro-look: the pro target flag on the field carries the name and the damage line, so this plate stands aside
import { plateNumber } from './sensorNumbers.ts';

/** Plan §8 Q5, answered yes (D-249): ON. */
export const FFX_TARGET_PLATE_ENABLED = true;

export type TargetStatusTone = 'buff' | 'debuff';

export interface TargetStatusChip {
  id: string;
  label: string;
  tone: TargetStatusTone;
}

export type TargetAffinityKind = Exclude<Affinity, 'normal'>;

export interface TargetAffinityChip {
  kind: TargetAffinityKind;
  element: Exclude<ElementId, 'none'>;
  label: string;
}

export interface FfxTargetPlateMeta {
  /** Formatted HP (`12,400 / 18,000`) — caller MUST gate enemies on `SensorPanel.isScanned(id)`. */
  hpText?: string | null;
  /** Up to 3 active tactical status pills (`ZOMBIE`, `PROTECT`, `SHELL`, etc.). */
  statuses?: readonly TargetStatusChip[];
  /** Elemental affinity pill (`WEAK: FIRE`, `RESIST`, `IMMUNE`, `ABSORB`) — caller MUST gate enemies on Sensor. */
  affinity?: TargetAffinityChip | null;
}

const TACTICAL_STATUS_ORDER: ReadonlyArray<readonly [id: string, label: string, tone: TargetStatusTone]> = [
  ['zombie', 'ZOMBIE', 'debuff'],
  ['petrify', 'PETRIFY', 'debuff'],
  ['doom', 'DOOM', 'debuff'],
  ['stop', 'STOP', 'debuff'],
  ['poison', 'POISON', 'debuff'],
  ['darkness', 'DARKNESS', 'debuff'],
  ['slow', 'SLOW', 'debuff'],
  ['silence', 'SILENCE', 'debuff'],
  ['sleep', 'SLEEP', 'debuff'],
  ['berserk', 'BERSERK', 'debuff'],
  ['confuse', 'CONFUSE', 'debuff'],
  ['curse', 'CURSE', 'debuff'],
  ['haste', 'HASTE', 'buff'],
  ['protect', 'PROTECT', 'buff'],
  ['shell', 'SHELL', 'buff'],
  ['regen', 'REGEN', 'buff'],
  ['reflect', 'REFLECT', 'buff'],
  ['auto-life', 'AUTO-LIFE', 'buff'],
];

const ELEMENT_LABEL: Record<Exclude<ElementId, 'none'>, string> = {
  fire: 'FIRE',
  ice: 'ICE',
  lightning: 'THUNDER',
  water: 'WATER',
  holy: 'HOLY',
  gravity: 'GRAV',
};

const AFFINITY_RANK: Record<TargetAffinityKind, number> = {
  absorb: 4,
  immune: 3,
  weak: 2,
  resist: 1,
};

const CORE_BY_ID = new Map(CORE_ABILITIES.map((a) => [a.id, a]));

function ffxAbilityDef(cmd: AvailableCommand): AbilityDef | null {
  const c = cmd.command;
  if (c.kind === 'attack') return ABILITIES['attack'] ?? CORE_BY_ID.get('attack') ?? null;
  if (c.kind === 'ability' || c.kind === 'overdrive') return ABILITIES[c.id] ?? CORE_BY_ID.get(c.id) ?? null;
  if (c.kind === 'item') {
    const item = ITEMS[c.id];
    if (!item) return null;
    return typeof item.effect === 'string' ? (ABILITIES[item.effect] ?? CORE_BY_ID.get(item.effect) ?? null) : item.effect;
  }
  return null;
}

/** Extract up to `max` active tactical status pills in priority order (crimson debuffs / cyan-gold buffs). */
export function extractTacticalStatuses(
  statuses: Partial<Record<string, unknown>> | undefined,
  max = 3,
): TargetStatusChip[] {
  if (!statuses) return [];
  const out: TargetStatusChip[] = [];
  for (const [id, label, tone] of TACTICAL_STATUS_ORDER) {
    const v = statuses[id];
    if (v != null && v !== false) {
      out.push({ id, label, tone });
      if (out.length >= max) break;
    }
  }
  return out;
}

/** Resolve the headline elemental affinity chip (`WEAK: FIRE`, `RESIST`, `IMMUNE`, `ABSORB`) for one or more elements. */
export function resolveAffinityChip(
  affinities: ElementalAffinities | undefined,
  elements: readonly ElementId[] | undefined,
): TargetAffinityChip | null {
  if (!affinities || !elements?.length) return null;
  let best: { kind: TargetAffinityKind; element: Exclude<ElementId, 'none'> } | null = null;
  for (const el of elements) {
    if (el === 'none') continue;
    const aff = affinities[el];
    if (!aff || aff === 'normal') continue;
    if (!best || AFFINITY_RANK[aff] > AFFINITY_RANK[best.kind]) best = { kind: aff, element: el };
  }
  if (!best) return null;
  const label =
    best.kind === 'weak'
      ? `WEAK: ${ELEMENT_LABEL[best.element]}`
      : best.kind === 'resist'
        ? 'RESIST'
        : best.kind === 'immune'
          ? 'IMMUNE'
          : 'ABSORB';
  return { kind: best.kind, element: best.element, label };
}

/** Resolve elements carried by an FFX command (including weapon elemental strikes on Attack). */
export function commandElementsForFfx(
  cmd: AvailableCommand | null,
  actor?: AnyCombatant | null,
): ElementId[] {
  if (!cmd) return [];
  const out: ElementId[] = [];
  const def = ffxAbilityDef(cmd);
  if (def?.element?.length) {
    for (const el of def.element) if (el !== 'none' && !out.includes(el)) out.push(el);
  }
  if (cmd.command.kind === 'attack' || def?.flags?.includes('inherits-weapon-properties')) {
    const auto = (actor as FFXCombatant | undefined)?.equipment?.weapon?.autoAbilities ?? [];
    if (auto.includes('firestrike') && !out.includes('fire')) out.push('fire');
    if (auto.includes('icestrike') && !out.includes('ice')) out.push('ice');
    if (auto.includes('lightningstrike') && !out.includes('lightning')) out.push('lightning');
    if (auto.includes('waterstrike') && !out.includes('water')) out.push('water');
  }
  return out;
}

/** Build Sensor-gated FFX target plate metadata for a single target. */
export function buildFfxTargetMeta(
  target: AnyCombatant,
  scanned: boolean,
  cmd: AvailableCommand | null = null,
  actor: AnyCombatant | null = null,
): FfxTargetPlateMeta | null {
  const canReveal = target.side !== 'enemy' || scanned;
  const hpText = canReveal && !target.flags.hideHpBar ? `${plateNumber(target.hp)} / ${plateNumber(target.stats.maxHp)}` : null;
  const statuses = extractTacticalStatuses(target.statuses as Partial<Record<string, unknown>>, 3);
  const affinity = canReveal ? resolveAffinityChip(target.affinities, commandElementsForFfx(cmd, actor)) : null;
  if (!hpText && statuses.length === 0 && !affinity) return null;
  return { hpText, statuses, affinity };
}

export class FfxTargetPlate {
  readonly el: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly metaEl: HTMLElement;

  constructor(private readonly enabled = FFX_TARGET_PLATE_ENABLED) {
    this.el = document.createElement('div');
    this.el.className = 'ffx-tplate';
    this.el.dataset['role'] = 'ffx-target-plate';
    this.el.hidden = true;
    const label = document.createElement('span');
    label.className = 'ffx-tplate__label';
    label.textContent = 'TARGET';
    this.nameEl = document.createElement('span');
    this.nameEl.className = 'ffx-tplate__name';
    this.metaEl = document.createElement('span');
    this.metaEl.className = 'ffx-tplate__meta';
    this.metaEl.dataset['role'] = 'ffx-target-meta';
    this.metaEl.hidden = true;
    this.el.append(label, this.nameEl, this.metaEl);
  }

  /** The live selection's names, or null when nothing is being aimed at. Optional tactical readout `meta`. */
  show(names: readonly string[] | null, meta?: FfxTargetPlateMeta | null): void {
    if (!this.enabled || !names || names.length === 0 || proMarkersOn()) {
      this.el.hidden = true;
      this.metaEl.hidden = true;
      this.metaEl.replaceChildren();
      return;
    }
    this.nameEl.textContent = names.join(' · ');
    this.renderMeta(meta ?? null);
    this.el.hidden = false;
  }

  private renderMeta(meta: FfxTargetPlateMeta | null): void {
    this.metaEl.replaceChildren();
    if (!meta) {
      this.metaEl.hidden = true;
      return;
    }
    const nodes: HTMLElement[] = [];
    if (meta.hpText) {
      const hp = document.createElement('span');
      hp.className = 'ffx-tplate__hp';
      hp.dataset['role'] = 'ffx-target-hp';
      hp.textContent = meta.hpText;
      nodes.push(hp);
    }
    if (meta.affinity) {
      const aff = document.createElement('span');
      aff.className = `ffx-tplate__aff ffx-tplate__aff--${meta.affinity.kind}`;
      aff.dataset['role'] = 'ffx-target-affinity';
      aff.textContent = meta.affinity.label;
      nodes.push(aff);
    }
    for (const st of (meta.statuses ?? []).slice(0, 3)) {
      const chip = document.createElement('span');
      chip.className = `ffx-tplate__st ffx-tplate__st--${st.tone}`;
      chip.dataset['status'] = st.id;
      chip.textContent = st.label;
      nodes.push(chip);
    }
    if (nodes.length === 0) {
      this.metaEl.hidden = true;
      return;
    }
    this.metaEl.append(...nodes);
    this.metaEl.hidden = false;
  }

  /** Step aside from the HUD panels (viewport px) it would print over; see {@link plateLeft}. */
  place(panels: readonly PlateBox[]): void {
    if (this.el.hidden) return;
    this.el.style.removeProperty('left');
    this.el.classList.remove('ffx-tplate--placed');
    const r = this.el.getBoundingClientRect();
    const host = this.el.offsetParent?.getBoundingClientRect() ?? { left: 0, width: window.innerWidth };
    if (r.width <= 0) return;
    const x = plateLeft({ x: r.left, y: r.top, w: r.width, h: r.height }, panels, host.left + host.width);
    if (Math.abs(x - r.left) < 1) return;
    this.el.classList.add('ffx-tplate--placed');
    this.el.style.left = `${Math.round(x - host.left)}px`;
  }
}

export interface PlateBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where the plate's left edge goes (viewport px): its centred place, unless a HUD panel sits in its
 * band, then just right of the panels it would cover, else just left of them. Chapter III at
 * 1600x900 had the centred plate over the advisor card's corner and the actor's name.
 */
export function plateLeft(plate: PlateBox, panels: readonly PlateBox[], viewportW: number, gap = 12): number {
  const band = panels.filter((p) => p.y < plate.y + plate.h && plate.y < p.y + p.h && p.w > 0 && p.h > 0);
  const clear = (x: number): boolean =>
    x >= 0 && x + plate.w <= viewportW && band.every((p) => x + plate.w <= p.x || p.x + p.w <= x);
  if (clear(plate.x)) return plate.x;
  const hits = band.filter((p) => plate.x < p.x + p.w && p.x < plate.x + plate.w);
  const rightOf = Math.max(...hits.map((p) => p.x + p.w)) + gap;
  if (clear(rightOf)) return rightOf;
  const leftOf = Math.min(...hits.map((p) => p.x)) - gap - plate.w;
  if (clear(leftOf)) return leftOf;
  return plate.x;
}
