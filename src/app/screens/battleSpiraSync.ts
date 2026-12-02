/**
 * Synchronizes live combat telemetry from `BattleState` onto the 3D scene's
 * `userData` channel so Flagship 3D arenas (`Spira3dStage`, `exp-yrp-3d-stage`)
 * react cleanly to statuses, boss crisis intensity, Fahrenheit airship range /
 * missile volleys, and 100% Overdrive-ready heroes without coupling 3D stages
 * directly to the battle engine.
 */

import type { BattleState, FFXCombatant } from '../../battle/common/types.ts';
import {
  AIRSHIP_MISSILES,
  AIRSHIP_ORDER,
  AIRSHIP_RANGE,
  MISSILE_COUNT,
} from '../../battle/ffx/ai/evrae-rules.ts';

export type SpiraAirshipRange = 'close' | 'far';
export type SpiraMortiorchisCharge = 0 | 1 | 2;

export interface BattleSpiraSyncSummary {
  readonly enemyHp: number;
  readonly enemyMaxHp: number;
  readonly crisis: number;
  readonly airshipRange: SpiraAirshipRange | undefined;
  readonly airshipOrder: SpiraAirshipRange | undefined;
  readonly airshipMissiles: number | undefined;
  readonly overdriveReady: readonly string[];
  readonly bossForms: Readonly<Record<string, number>>;
  readonly wendigoArms: boolean;
  readonly mortiorchisCharge: SpiraMortiorchisCharge;
  readonly bfaGauge: number;
  readonly bfaTalkCount: number;
  readonly bfaTalkPending: boolean;
  readonly bahamutCountdown: number;
}

export function normalizeAirshipRange(raw: unknown): SpiraAirshipRange | undefined {
  if (raw === 'far') return 'far';
  if (raw === 'near' || raw === 'close') return 'close';
  return undefined;
}

function resolveMortiorchisCharge(
  combatants: BattleState['combatants'] | undefined,
  flags: BattleState['flags'] | undefined,
): SpiraMortiorchisCharge {
  const mount = combatants?.['mortiorchis'] as
    | (FFXCombatant & { charge?: { stage?: number } | null })
    | undefined;
  const directStage = mount?.charge?.stage;
  if (directStage === 2) return 2;
  if (directStage === 1) return 1;

  const fluxPhase = flags?.['flux.phase'];
  if (typeof fluxPhase === 'number' && Number.isFinite(fluxPhase)) {
    if (fluxPhase >= 2) return 2;
    if (fluxPhase >= 1) return 1;
    return 0;
  }

  const seymourPhase = flags?.['seymour.phase'];
  if (seymourPhase === 2) {
    const cycle = flags?.['seymour.cycle'];
    return cycle === 3 || cycle === 4 ? 2 : 1;
  }

  return 0;
}

/**
 * Project live `BattleState` fields onto `scene.userData`:
 *  - `spiraStatuses`: active status id list per combatant
 *  - `spiraBossCrisis`: 0..1 crisis blend as enemy HP drops below 65%
 *  - `spiraAirshipRange`: `'close' | 'far'` on Airship encounters (removed elsewhere)
 *  - `spiraAirshipOrder`: queued Cid maneuver `'close' | 'far'` when standing
 *  - `spiraAirshipMissiles`: remaining Cid missile volleys when active
 *  - `spiraOverdriveReady`: hero/aeon ids currently at 100% Overdrive & alive
 *  - `spiraBossForms`: live `formIndex` per enemy combatant (Yunalesca 0|1|2, BFA 0|1)
 *  - `spiraWendigoArms`: Wendigo Raised Fists / Counter Stance flag
 *  - `spiraMortiorchisCharge`: Mortiorchis spectral charge stage (`0 | 1 | 2`)
 *  - `spiraBfaGauge`, `spiraBfaTalkCount`, `spiraBfaTalkPending`: BFA Overdrive & Tidus Talk state
 *  - `spiraBahamutCountdown`: Dark Bahamut Mega Flare countdown (`5..1`, `0` when idle)
 */
export function syncBattleSpiraUserData(
  userData: Record<string, unknown>,
  state: BattleState,
): BattleSpiraSyncSummary {
  const statusMap: Record<string, readonly string[]> = {};
  const bossForms: Record<string, number> = {};
  const overdriveReady: string[] = [];
  let enemyHp = 0;
  let enemyMaxHp = 0;

  const combatants = state.combatants ?? {};
  for (const [cid, c] of Object.entries(combatants)) {
    if (!c) continue;
    const maxHp = c.stats?.maxHp ?? 0;
    if (c.side === 'enemy') {
      const rawForm = (c as FFXCombatant).enemy?.formIndex;
      bossForms[cid] =
        typeof rawForm === 'number' && Number.isFinite(rawForm) && rawForm > 0
          ? Math.floor(rawForm)
          : 0;
      if (maxHp > 0 && !c.flags?.untargetable) {
        enemyHp += Math.max(0, c.hp ?? 0);
        enemyMaxHp += maxHp;
      }
    }
    if ((c.side === 'party' || c.side === 'aeon') && c.alive !== false && !c.removed) {
      const gauge = (c as FFXCombatant).overdrive?.gauge ?? 0;
      if (gauge >= 100) overdriveReady.push(cid);
    }
    const raw = (c as unknown as { statuses?: unknown }).statuses;
    if (Array.isArray(raw) && raw.length > 0) {
      const list = raw
        .map((s) => (typeof s === 'string' ? s : String((s as { id?: string } | null)?.id ?? '')))
        .filter(Boolean);
      if (list.length > 0) statusMap[cid] = list;
    } else if (raw && typeof raw === 'object') {
      const keys = Object.entries(raw as Record<string, unknown>)
        .filter(([, v]) => v != null && v !== false)
        .map(([k]) => k);
      if (keys.length > 0) statusMap[cid] = keys;
    }
  }

  const enemyRatio = enemyMaxHp > 0 ? enemyHp / enemyMaxHp : 1;
  const crisis = Math.max(0, Math.min(1, (0.65 - enemyRatio) / 0.5));

  const flags = state.flags;
  const airshipRange = normalizeAirshipRange(flags?.[AIRSHIP_RANGE]);
  const airshipOrder = normalizeAirshipRange(flags?.[AIRSHIP_ORDER]);
  const rawMissiles = flags?.[AIRSHIP_MISSILES];
  const airshipMissiles =
    airshipRange !== undefined && typeof rawMissiles === 'number' && Number.isFinite(rawMissiles)
      ? Math.max(0, Math.min(MISSILE_COUNT, Math.floor(rawMissiles)))
      : undefined;

  const wendigoArms = flags?.['wendigo.arms'] === true;
  const mortiorchisCharge = resolveMortiorchisCharge(combatants, flags);

  const bfaActor = combatants['braskas-final-aeon'] as FFXCombatant | undefined;
  const rawBfaGauge = flags?.['bfa.gauge'];
  const bfaGaugeNum =
    typeof rawBfaGauge === 'number' && Number.isFinite(rawBfaGauge)
      ? rawBfaGauge
      : bfaActor?.overdrive?.gauge ?? 0;
  const bfaGauge = Math.max(0, Math.min(100, Number.isFinite(bfaGaugeNum) ? bfaGaugeNum : 0));

  const rawTalkUsed = flags?.['bfa.talkUsed'];
  const bfaTalkCount =
    typeof rawTalkUsed === 'number' && Number.isFinite(rawTalkUsed) && rawTalkUsed > 0
      ? Math.floor(rawTalkUsed)
      : 0;
  const bfaTalkPending = flags?.['bfa.talkPending'] === true;

  const rawBahamutCd = flags?.['bahamutCountdown'];
  const bahamutCountdown =
    typeof rawBahamutCd === 'number' && Number.isFinite(rawBahamutCd) && rawBahamutCd > 0
      ? Math.floor(rawBahamutCd)
      : 0;

  userData['spiraStatuses'] = statusMap;
  userData['spiraBossCrisis'] = crisis;
  userData['spiraOverdriveReady'] = overdriveReady;
  userData['spiraBossForms'] = bossForms;
  userData['spiraWendigoArms'] = wendigoArms;
  userData['spiraMortiorchisCharge'] = mortiorchisCharge;
  userData['spiraBfaGauge'] = bfaGauge;
  userData['spiraBfaTalkCount'] = bfaTalkCount;
  userData['spiraBfaTalkPending'] = bfaTalkPending;
  userData['spiraBahamutCountdown'] = bahamutCountdown;

  if (airshipRange !== undefined) userData['spiraAirshipRange'] = airshipRange;
  else delete userData['spiraAirshipRange'];

  if (airshipOrder !== undefined) userData['spiraAirshipOrder'] = airshipOrder;
  else delete userData['spiraAirshipOrder'];

  if (airshipMissiles !== undefined) userData['spiraAirshipMissiles'] = airshipMissiles;
  else delete userData['spiraAirshipMissiles'];

  return {
    enemyHp,
    enemyMaxHp,
    crisis,
    airshipRange,
    airshipOrder,
    airshipMissiles,
    overdriveReady,
    bossForms,
    wendigoArms,
    mortiorchisCharge,
    bfaGauge,
    bfaTalkCount,
    bfaTalkPending,
    bahamutCountdown,
  };
}
