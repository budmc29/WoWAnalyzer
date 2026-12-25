import type { GuideProps } from 'interface/guide';
import type { AnyEvent } from 'parser/core/Events';
import type { CheckResult, PlayerInfo } from 'parser/shared/metrics/apl';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import { check } from '../modules/core/AplCheck';
import {
  AD_HELD_THRESHOLD_MS,
  DEFENSIVE_CHOICE_FLAG_THRESHOLDS,
} from '../modules/features/DefensiveChoice';
import {
  SOTR_BUFF_DURATION_MS,
  SOTR_MAX_BUFF_DURATION_MS,
} from '../modules/features/ShieldOfTheRighteous';
import {
  WOG_HIGH_HP_CASTS,
  WOG_HIGH_HP_THRESHOLD,
  WOG_LOW_HP_THRESHOLD,
} from '../modules/spells/WordOfGlory';
import type { ImprovementMetrics } from './improvementPlan';
import { getSurvivalTalents } from './survivalTalents';

/** Runs `fn` and returns undefined if a module is missing or throws. */
export function safe<T>(fn: () => T | undefined): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

type Props = GuideProps<typeof CombatLogParser>;

/** Runs the rotation check, or returns undefined when there is nothing to check. */
export function checkRotation(
  events: AnyEvent[] | undefined,
  info: PlayerInfo | undefined,
): CheckResult | undefined {
  return safe(() => (info?.combatant && events?.length ? check(events, info) : undefined));
}

/** Share of rotation casts that followed the priority list. */
export function aplAccuracyOf(result: CheckResult | undefined): ImprovementMetrics['aplAccuracy'] {
  if (!result) {
    return undefined;
  }
  const casts = result.successes.length + result.violations.length;
  return { accuracy: casts > 0 ? result.successes.length / casts : 1, casts };
}

/** Gathers the graded numbers from the modules. Every access is guarded. */
export function gatherMetrics(
  { modules, info }: Props,
  aplAccuracy: ImprovementMetrics['aplAccuracy'],
): ImprovementMetrics {
  const isMythicPlus = safe(() => modules.contentMode?.isMythicPlus) ?? false;
  const fightMinutes = safe(() => info.fightDuration / 60000) ?? 0;

  return {
    isMythicPlus,
    deaths: safe(() => {
      const deaths = modules.deathReview?.deaths;
      if (!deaths) {
        return undefined;
      }
      const avoidable = deaths.filter((death) => death.verdict === 'avoidable');
      return {
        total: deaths.length,
        avoidable: avoidable.length,
        avoidableWithButtonReady: avoidable.filter(
          (death) => death.readyDefensives.length > 0 || death.wogAvailable,
        ).length,
      };
    }),
    wogMissedLowHp: safe(() => {
      const wog = modules.wordOfGlory;
      if (!wog) {
        return undefined;
      }
      return {
        missed: wog.missedLowHpMoments.length,
        chances: wog.missedLowHpMoments.length + wog.answeredLowHpMoments.length,
        target: wog.missedLowHpThresholds.good,
        lowHpPercent: Math.round(WOG_LOW_HP_THRESHOLD * 100),
      };
    }),
    defensiveChoice: safe(() => {
      const choice = modules.defensiveChoice;
      if (!choice?.active) {
        return undefined;
      }
      return {
        flagAllowance: DEFENSIVE_CHOICE_FLAG_THRESHOLDS.good,
        goakMissed: choice.hasGoak ? choice.goakMissedHits.length : 0,
        bigHits: choice.bigHits.length,
        adHeld: choice.hasAd ? choice.adHeldWindows.length : 0,
        adHeldSec: AD_HELD_THRESHOLD_MS / 1000,
        adHeldShare: choice.adHeldMs / info.fightDuration,
        stacks: choice.stackCount,
        knownNothingUp: choice.knownTankHitsNothingUp.length,
        knownTotal: choice.knownTankHitCount,
        wastedStacks: choice.wastedStacks.length,
        knownUncovered: choice.hasKnownTankHits ? choice.knownTankHitsUncovered.length : undefined,
      };
    }),
    bigPulls: safe(() => {
      const perPull = modules.defensivesPerPull;
      if (!perPull?.active || !perPull.isMythicPlus || !perPull.hasPulls) {
        return undefined;
      }
      return { missed: perPull.bigPullsWithoutDefensive.length, total: perPull.bigPulls.length };
    }),
    sotrCoverage: safe(() => {
      const sotr = modules.shieldOfTheRighteous;
      if (!sotr) {
        return undefined;
      }
      return {
        covered: sotr.coveredHitRatio,
        target: 1 - sotr.unmitigatedThresholds.good,
        perfect: 1 - sotr.unmitigatedThresholds.perfect,
        hits: sotr.totalHits,
      };
    }),
    sotrOvercap: safe(() => {
      const sotr = modules.shieldOfTheRighteous;
      if (!sotr || sotr.totalHits === 0) {
        return undefined;
      }
      return {
        lostSec: sotr.clippedMs / 1000,
        lostShare: sotr.clippedMs / (sotr.uptimeMs + sotr.clippedMs),
        fightMinutes,
        clipAboveSec: (SOTR_MAX_BUFF_DURATION_MS - SOTR_BUFF_DURATION_MS) / 1000,
      };
    }),
    shiningLight: safe(() => {
      const wog = modules.wordOfGlory;
      if (!wog) {
        return undefined;
      }
      return { wasted: wog.slWasted, gained: wog.slGained, target: wog.slWasteThresholds.good };
    }),
    wogHighHp: safe(() => {
      const wog = modules.wordOfGlory;
      if (!wog || wog.selfCasts.length === 0) {
        return undefined;
      }
      return {
        highHp: wog.highHpSelfCasts.length,
        selfCasts: wog.selfCasts.length,
        target: WOG_HIGH_HP_CASTS.good,
        highHpPercent: Math.round(WOG_HIGH_HP_THRESHOLD * 100),
      };
    }),
    skippedTalents: safe(() => {
      const combatant = info.combatant;
      if (!combatant) {
        return undefined;
      }
      const talents = getSurvivalTalents().talents;
      const names = talents
        .filter(({ talent }) => !combatant.hasTalent(talent))
        .map(({ talent }) => talent.name);
      return { names, total: talents.length };
    }),
    aplAccuracy,
  };
}
