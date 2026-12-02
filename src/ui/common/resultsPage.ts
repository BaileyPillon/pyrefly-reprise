/**
 * What the results page prints, and the desktop page's markup (`results.css`,
 * the 640x360 Ink & Gold page). Moved out of `ResultsScreen.ts` unchanged
 * (house rule 7: that file had passed 400 lines) when the phone page
 * (`resultsPhone.ts`, PR-0001 option B) became a second reader of the same
 * model. Both games: the results screen is shared plumbing.
 */

import { escapeHtml } from './html.ts';
import { padGlyph } from './padGlyphs.ts';
import { partyFaceHtml } from './partyFace.ts';
import {
  formatNumber,
  ITEMS_LONG_CHARS,
  ledgerValueClass,
  resultsDensity,
  type ResultsMemberRow,
} from './resultsMath.ts';
import type { VictoryLine } from './victoryLine.ts';

/** What the player asked for from the panel. Only a defeat offers a choice. */
export type ResultsChoice = 'continue' | 'retry' | 'chapter-select' | 'other-fight';

/** One printed row of the spoils ledger. */
export type LedgerLine =
  /** A number that rolls up with the reveal. */
  | { kind: 'count'; key: string; value: number; detail?: string }
  /** A settled value (a time, a turn count) — no roll-up. */
  | { kind: 'text'; key: string; value: string; detail?: string }
  /** The drops, set as a printed list rather than a tally. */
  | { kind: 'items'; key: string; value: string; detail?: string };

/** The two things the defeat panel offers, in cursor order. */
export const DEFEAT_ACTIONS: ReadonlyArray<{ choice: ResultsChoice; label: string }> = [
  { choice: 'retry', label: 'RETRY' },
  { choice: 'chapter-select', label: 'CHAPTER SELECT' },
];

/**
 * The two things a demo fight's defeat panel offers (release 62, decision 173g, both games, demo mode only): the same fight again, fresh and on the same demo seed, or the other of the two fights.
 * `other-fight` is its own choice, so Back (`chapter-select`) still means the picker.
 */
export const DEMO_DEFEAT_ACTIONS: ReadonlyArray<{ choice: ResultsChoice; label: string }> = [
  { choice: 'retry', label: 'TRY AGAIN' },
  { choice: 'other-fight', label: 'OTHER FIGHT' },
];

/** Everything one render of the page reads. */
export interface ResultsPageModel {
  victory: boolean;
  silent: boolean;
  /** `Victory`, `Results` (silent) or `Defeat`. */
  heading: string;
  /** The clear time, already formatted (`4:28`). */
  clock: string;
  /** OVERKILL ×n, NEW BEST. */
  tags: string[];
  quip: VictoryLine | undefined;
  /** PR-0215: the engine's own line after a withdrawal, printed in the quip's slot (`withdrawal.ts`). */
  note?: string;
  ledger: LedgerLine[];
  rows: ResultsMemberRow[];
  /** The count-up's progress, 0..1. */
  progress: number;
  /** The defeat cursor. */
  actionIndex: number;
  /** The defeat panel's slabs when they are not {@link DEFEAT_ACTIONS} (a demo fight's, {@link DEMO_DEFEAT_ACTIONS}). */
  actions?: ReadonlyArray<{ choice: ResultsChoice; label: string }>;
  /** Release 61, quiet results (`quietResults.ts`; FFX-2 Chapter IV): build ids whose face tile is the head of their dressphere's painting, not their grinning portrait. Absent: every tile as it was. */
  bodyFaces?: readonly string[];
}

/** A ledger value as printed at this point of the count-up. */
export function ledgerValueText(line: LedgerLine, p: number): string {
  return line.kind === 'count' ? formatNumber(Math.round(line.value * p)) : escapeHtml(line.value);
}

/**
 * The settled amount of a rolling count, as an attribute (R77-1, release 78; both games, no pixel changes): the text of a count is the value AT THIS POINT OF THE ROLL-UP (`COUNT_UP_MS`, and longer in wall time
 * on a slow frame), so a reader of the page's text in the first seconds (a review harness, a screen reader) read a fraction of what the fight paid (the release 77 review read 347 gil and then 985 gil from the same
 * 4,000, both mid-roll). `data-final` is the amount the battle paid, the same on every frame; a settled value (a time, a turn count) is already final and carries none.
 */
export function finalAttr(line: { kind: string; value: unknown }): string {
  return line.kind === 'count' && typeof line.value === 'number' ? ` data-final="${Math.round(line.value)}"` : '';
}

/** The model's heading, tags and the like, from the screen's state. */
export function pageHeading(victory: boolean, silent: boolean): string {
  return victory ? (silent ? 'Results' : 'Victory') : 'Defeat';
}

/** The desktop page (`.rres__page`'s contents), as it has been since the Ink & Gold pass. */
export function desktopPageHtml(m: ResultsPageModel): string {
  const p = m.progress;
  // A wrapped `.rres__v--items-long` row (two lines) needs more room than a
  // normal-height ledger row budgets for in compact mode — see
  // `resultsDensity`'s own doc for the measured gap this closes.
  const itemsLine = m.ledger.find((line) => line.kind === 'items');
  const itemsLong = itemsLine !== undefined && itemsLine.value.length > ITEMS_LONG_CHARS;
  const density = resultsDensity(m.ledger.length, m.rows.length, itemsLong);
  const ledgerHtml = m.ledger
    .map((line) => {
      const value = ledgerValueText(line, p);
      const valueClass = ledgerValueClass(line.kind === 'items' ? line.value : null);
      const detail = line.detail ? `<div class="rres__d">${escapeHtml(line.detail)}</div>` : '';
      return `<div class="rres__line">
            <div class="rres__k">${escapeHtml(line.key)}</div>
            <div class="${valueClass}"${finalAttr(line)}>${value}</div>
            ${detail}
          </div>`;
    })
    .join('');

  return `
      <div class="rres__head">
        <div class="rres__chip">RESULTS${m.clock ? ` &middot; ${escapeHtml(m.clock)}` : ''}</div>
        <div class="rres__heading">${m.heading}</div>
        <div class="rres__rule-row">
          <div class="rres__rule"></div>
          ${m.tags.map((t) => `<span class="rres__tag">${escapeHtml(t)}</span>`).join('')}
        </div>
        ${m.quip ? `<div class="rres__quip" data-speaker="${escapeHtml(m.quip.speakerId)}">${escapeHtml(m.quip.line)}</div>` : ''}
        ${m.note ? `<div class="rres__quip rres__quip--note">${escapeHtml(m.note)}</div>` : ''}
      </div>

      <div class="rres__ledger rres__ledger--${density.ledger}">${ledgerHtml}</div>

      <div class="rres__party rres__party--${density.party}">${membersHtml(m)}</div>
      ${m.victory ? confirmHtml() : actionsHtml(m.actionIndex, m.actions ?? DEFEAT_ACTIONS)}
    `;
}

/** A member's face: the initial under the painted layers (a 404 removes its own <img>). `bodyFace`: the painting's head and no portrait (release 61, `quietResults.ts`). */
export function memberFaceHtml(row: ResultsMemberRow, bodyFace = false): string {
  // `partyFaceHtml` is the same dressphere/`-x2`-aware ladder the pause
  // screen and battle HUD climb (LIVE-A2-1, docs/handoff/fix3-ffx2-hud-prep.md).
  return `<span>${escapeHtml(row.name.charAt(0).toUpperCase())}</span>${partyFaceHtml({
    id: row.id,
    name: row.name,
    dressphere: row.dressphere,
    ...(row.artNamespace ? { artNamespace: row.artNamespace } : {}),
    ...(bodyFace ? { bodyOnly: true } : {}),
  })}`;
}

function membersHtml(m: ResultsPageModel): string {
  const p = m.progress;
  return m.rows
    .map((row) => {
      const face = memberFaceHtml(row, m.bodyFaces?.includes(row.id) === true);
      const levelHtml =
        m.victory && row.levelDelta > 0 && p >= 1
          ? `<span class="rres__level-up">+${row.levelDelta} ${escapeHtml(row.levelUnit)}</span>`
          : '';
      const award = m.victory
        ? `<span class="rres__member-ap"${finalAttr({ kind: 'count', value: row.award })}>+${formatNumber(Math.round(row.award * p))}<small>${row.awardUnit}</small></span>`
        : '';
      return `
          <div class="rres__member">
            <div class="rres__face">${face}</div>
            <div class="rres__member-text">
              <div class="rres__member-line">
                <span class="rres__member-name">${escapeHtml(row.name)}</span>
                ${levelHtml}
              </div>
              <div class="rres__member-detail">${escapeHtml(row.detail)}${row.noAward ? ` · ${escapeHtml(row.noAward.long)}` : ''}</div>
            </div>
            ${award}
          </div>
        `;
    })
    .join('');
}

function confirmHtml(): string {
  // A pad player sees the bottom face button before the word (release 61); a keyboard or mouse player sees what the page always said.
  return `<div class="rres__confirm" data-action="confirm"><span><span class="kh-p">${padGlyph('cross')}</span>CONFIRM ▸</span></div>`;
}

function actionsHtml(actionIndex: number, actions: ReadonlyArray<{ choice: ResultsChoice; label: string }>): string {
  const slabs = actions.map((action, i) => {
    const selected = i === actionIndex ? ' rres__action--selected' : '';
    return `<div class="rres__action${selected}" data-action="results:${action.choice}" role="button" tabindex="0"><span>${action.label}</span></div>`;
  }).join('');
  return `<div class="rres__actions">${slabs}</div>`;
}

/**
 * The vertical chapter caption down the page's right edge: `LOCATION · CLEARED` or `· FELL`.
 *
 * PR-0172 (both games): the longest locations ran the caption into the button row (CHAPTER
 * SELECT on a defeat, CONFIRM on a win). The location and the ending are two spans so
 * `results-fit.css` can end the caption above the buttons by shortening the location, never
 * the word that says how the fight ended.
 */
export function resultsCaptionHtml(
  location: string,
  victory: boolean,
  withdrew = false,
  chapterPrefix?: string,
): string {
  // PR-0215 (Bailey's pick B, D-249): a withdrawal reads WITHDREW, not FELL.
  const end = victory ? 'CLEARED' : withdrew ? 'WITHDREW' : 'FELL';
  const prefix = chapterPrefix?.trim();
  const loc = prefix ? `${prefix} · ${location}` : location;
  return (
    `<span class="rres__cap-loc">${escapeHtml(loc.toUpperCase())}</span>` +
    `<span class="rres__cap-end"> &middot; ${end}</span>`
  );
}
