/**
 * Release 98 Pillar 1 — Zero Legacy Cream-Paper (`--ig-paper`) Leaks, Battle Submenus,
 * Pilgrim & Chronicle Focus Polish.
 *
 * Verifies:
 *  1. FFX & FFX-2 Top Target Plates (`.ffx-tplate`, `.ffx2-tplate`, `.ffx2-aplate`) override
 *     legacy cream-paper into obsidian sapphire-gold (FFX) & plum-rose (FFX-2) glass with ivory ink.
 *  2. FFX `DEFEND` pill extends to all `.screen--spira3d .ffx-cmd-defend` (covering Ch. II–V `.hud-f1`)
 *     and all remaining cream-paper slabs (`.ig-cutin__slab`, `.bstart__wedge`, `.ig-minigame`,
 *     `.ffx-mg-dial::before`, `.ffx-cmd-breadcrumb`, `.ffx-cmd-more`, `.ffx-cmd__badge--ready`,
 *     `.ffx-cmd__badge--taken`, `.ffx-trigger`, `.stwarn-on`) use Spira obsidian glass.
 *  3. FFX-2 submenus, help slabs & ATB Stop (`.ffx2-cmd-info`, `.ffx2cmd__title`, `.ffx2cmd__fold`,
 *     `.ffx2cmd__grants`, `.ffx2atb--stop .ffx2atb__fill`) use obsidian plum-rose glass & frosted
 *     glacier-silver ATB Stop fill.
 *  4. `G Intel` (`StrategyGuide`, `EnemyIntent`, `SensorPanel`) panels & chips carry explicit
 *     FFX sapphire-gold AND `.ig--ffx2` plum-rose obsidian glass styling.
 *  5. Title Chronicle suppresses harsh `:focus:not(:focus-visible)` outline and adds subtle gold
 *     `:focus-visible` ring in `spira-pause-briefing.css`.
 *  6. Pilgrim Boon & Run-Over cards/pills/waiting states are hardened in `pilgrim.css` & `pilgrim-prep.css`.
 *  7. Zero bare `.screen` / `.screen.pgx` stacking-context selectors and zero `.ffx-target__c`
 *     `border-width` shorthand rules across owned stylesheets.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '..', '..', '..');
const readSheet = (...parts: string[]): string => readFileSync(resolve(REPO_ROOT, ...parts), 'utf8');
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

const SPIRA_HUD = stripComments(readSheet('src', 'ui', 'spira', 'spira-hud.css'));
const SPIRA_PAUSE = stripComments(readSheet('src', 'ui', 'spira', 'spira-pause-briefing.css'));
const PILGRIM = stripComments(readSheet('src', 'app', 'pilgrim', 'pilgrim.css'));
const PILGRIM_PREP = stripComments(readSheet('src', 'app', 'pilgrim', 'pilgrim-prep.css'));

function extractBlocks(css: string): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    out.push({ selector: m[1]!.trim().replace(/\s+/g, ' '), body: m[2]! });
  }
  return out;
}

function findRule(css: string, selectorPart: string): { selector: string; body: string } | undefined {
  return extractBlocks(css).find((b) => b.selector.includes(selectorPart));
}

describe('R98 Pillar 1 — FFX & FFX-2 Top Target Plates in obsidian crystal glass', () => {
  it('overrides .ffx-tplate into obsidian sapphire-gold glass with ivory ink and pill spacing', () => {
    const plate = findRule(SPIRA_HUD, "body:not([data-hud='classic']) .screen--spira3d .ffx-tplate");
    expect(plate).toBeDefined();
    expect(plate!.body).toContain('linear-gradient');
    expect(plate!.body).toContain('#f3efe6');
    expect(plate!.body).toContain('#f0cc76');
    expect(plate!.body).toContain('gap:');

    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx-tplate__label");
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx-tplate__name");
    expect(SPIRA_HUD).toContain('.ffx-tplate__pills');
  });

  it('overrides .ffx2-tplate and .ffx2-aplate into obsidian plum-rose glass with ivory ink', () => {
    const plate = findRule(SPIRA_HUD, "body:not([data-hud='classic']) .screen--spira3d .ffx2-tplate");
    expect(plate).toBeDefined();
    expect(plate!.body).toContain('rgba(40, 15, 64');
    expect(plate!.body).toContain('#f3efe6');

    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx2-tplate__label");
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx2-tplate__name");
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx2-tplate__tag");
  });
});

describe('R98 Pillar 1 — FFX DEFEND pill (.hud-f1) & zero remaining cream-paper slabs', () => {
  it('applies obsidian-gold styling to ALL .screen--spira3d .ffx-cmd-defend (including Ch. II–V .hud-f1)', () => {
    const defend = findRule(SPIRA_HUD, "body:not([data-hud='classic']) .screen--spira3d .ffx-cmd-defend");
    expect(defend).toBeDefined();
    expect(defend!.body).toContain('linear-gradient');
    expect(defend!.body).toContain('#f0cc76');
    expect(defend!.body).toContain('#f3efe6');
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx-cmd-defend__key");
  });

  it.each([
    '.ig-cutin__slab',
    '.bstart__wedge',
    '.ig-minigame',
    '.ffx-mg-dial::before',
    '.ffx-cmd-breadcrumb',
    '.ffx-cmd-more',
    '.ffx-cmd__badge--ready',
    '.ffx-cmd__badge--taken',
    '.ffx-trigger',
    '.ffx-trigger__face',
    '.ffx-cmd-info.stwarn-on',
  ])('overrides %s under .screen--spira3d without legacy cream-paper backgrounds', (selectorPart) => {
    const rule = findRule(SPIRA_HUD, selectorPart);
    expect(rule, `missing override for ${selectorPart}`).toBeDefined();
    expect(rule!.selector).toContain('.screen--spira3d');
    expect(rule!.body).not.toContain('var(--ig-paper');
    expect(rule!.body).not.toContain('#f4f1e8');
  });
});

describe('R98 Pillar 1 — FFX-2 submenus, help slabs & frosted glacier-silver ATB Stop', () => {
  it.each([
    '.ffx2-cmd-info',
    '.ffx2cmd__title',
    '.ffx2cmd__fold',
    '.ffx2cmd__grants',
  ])('overrides %s in obsidian plum-rose glass under .screen--spira3d', (selectorPart) => {
    const rule = findRule(SPIRA_HUD, selectorPart);
    expect(rule, `missing FFX-2 override for ${selectorPart}`).toBeDefined();
    expect(rule!.selector).toContain('.screen--spira3d');
    expect(rule!.body).not.toContain('var(--ig-paper');
  });

  it('overrides .ffx2atb--stop .ffx2atb__fill with frosted glacier-silver gradient', () => {
    const stop = findRule(SPIRA_HUD, '.ffx2atb--stop .ffx2atb__fill');
    expect(stop).toBeDefined();
    expect(stop!.selector).toContain('.screen--spira3d');
    expect(stop!.body).toContain('linear-gradient(90deg, #b8d8ec, #e4f4ff)');
  });

  it('overrides .ffx2sf__plate (SpherechangeFlourish) into obsidian plum-rose glass with ivory/gold ink', () => {
    const plate = findRule(SPIRA_HUD, "body:not([data-hud='classic']) .screen--spira3d .ffx2sf__plate");
    expect(plate).toBeDefined();
    expect(plate!.body).toContain('rgba(42, 16, 68');
    expect(plate!.body).toContain('#ff9ad8');
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx2sf__who");
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx2sf__name");
    expect(SPIRA_HUD).toContain("body:not([data-hud='classic']) .screen--spira3d .ffx2sf__gate");
  });
});

describe('R98 Pillar 1 — G Intel (StrategyGuide, EnemyIntent, SensorPanel) across Ch. I–VI', () => {
  it.each([
    '.sgd__panel',
    '.ig--ffx2 .sgd__panel',
    '.sgd__hint',
    '.ig--ffx2 .sgd__hint',
    '.sgd__loot',
    '.ig--ffx2 .sgd__loot',
    '.sgd__field',
    '.eint__panel',
    '.ig--ffx2 .eint__panel',
    '.eint__card',
    '.ffx-sensor',
    '.ffx-sensor__chip',
  ])('tightens %s with explicit Spira obsidian glass & ivory legibility', (selectorPart) => {
    const rule = findRule(SPIRA_HUD, selectorPart);
    expect(rule, `missing G Intel rule for ${selectorPart}`).toBeDefined();
  });

  it('elevates and positions .screen--spira3d .ffx-sensor clear of floating field target plates', () => {
    const sensor = findRule(SPIRA_HUD, "body:not([data-hud='classic']) .screen--spira3d .ffx-sensor");
    expect(sensor).toBeDefined();
    expect(sensor!.body).toMatch(/z-index:\s*38\b/);
    const lifted = findRule(SPIRA_HUD, '.screen--spira3d .ffxhud:not(.hud-f1) .ffx-sensor');
    expect(lifted).toBeDefined();
    expect(lifted!.body).toContain('top: calc(74px');
  });
});

describe('R98 Pillar 1 — Title Chronicle focus ring & Pilgrim boon/run-over polish', () => {
  it('suppresses harsh non-keyboard Chronicle focus outline and provides subtle gold :focus-visible ring', () => {
    const suppress = findRule(SPIRA_PAUSE, '.fe-title--spira3d .fe-info__scroll:focus:not(:focus-visible)');
    expect(suppress).toBeDefined();
    expect(suppress!.selector).toContain('.fe-title--spira3d .fe-info__body:focus:not(:focus-visible)');
    expect(suppress!.body).toMatch(/outline:\s*none/);

    const visible = findRule(SPIRA_PAUSE, '.fe-title--spira3d .fe-info__scroll:focus-visible');
    expect(visible).toBeDefined();
    expect(visible!.selector).toContain('.fe-title--spira3d .fe-info__body:focus-visible');
    expect(visible!.body).toContain('1px solid rgba(240, 204, 118, 0.55)');
  });

  it('hardens Pilgrim boon, wait, route, chip, reason & boon-list pills in pilgrim.css & pilgrim-prep.css', () => {
    for (const sel of [
      '.pgx-card[data-held]',
      '.pgx-fork--wait',
      '.pgx-btn--wait',
      '.pgx-over__chip',
      '.pgx-over__route',
      '.pgx-over__list .m',
      '.pgx-why',
    ]) {
      const rule = findRule(PILGRIM, sel);
      expect(rule, `missing Pilgrim rule for ${sel}`).toBeDefined();
    }
    expect(PILGRIM).toContain('.pgx-over__list .m .c');
    expect(PILGRIM_PREP).toContain('.pgx-prow__kind');
    expect(PILGRIM_PREP).toContain('.pgx-strip');
    expect(PILGRIM_PREP).toContain('.pgx-chipsbar span');
  });
});

describe('R98 Pillar 1 — Stacking-context, target-bracket & cleanliness invariants', () => {
  it('never uses bare .screen or .screen.pgx selectors in any Pillar 1 stylesheet', () => {
    for (const [name, sheet] of [
      ['spira-hud.css', SPIRA_HUD],
      ['spira-pause-briefing.css', SPIRA_PAUSE],
      ['pilgrim.css', PILGRIM],
      ['pilgrim-prep.css', PILGRIM_PREP],
    ] as const) {
      expect(sheet, `${name} must not target bare .screen`).not.toMatch(/\.screen(?![\w-])/);
      expect(sheet, `${name} must not target .screen.pgx`).not.toMatch(/\.screen\.pgx/);
    }
  });

  it('never sets border-width shorthand on .ffx-target__c in spira-hud.css', () => {
    const offenders = extractBlocks(SPIRA_HUD).filter(
      (b) => /\.ffx-target__c/.test(b.selector) && /\bborder-width\s*:/.test(b.body),
    );
    expect(offenders).toEqual([]);
  });
});
