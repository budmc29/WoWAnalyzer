import { useMemo } from 'react';
import { GuideProps, Section, SubSection } from 'interface/guide';
import { RoundedPanel, SideBySidePanels } from 'interface/guide/components/GuideDivs';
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
import {
  buildImprovementPlan,
  CATEGORY_LABELS,
  FocusItem,
  ImprovementMetrics,
} from './improvementPlan';
import { getSurvivalTalents } from './survivalTalents';

/** Runs `fn` and returns undefined if a module is missing or throws. */
function safe<T>(fn: () => T | undefined): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

type Props = GuideProps<typeof CombatLogParser>;

/** Gathers the graded numbers from the modules. Every access is guarded. */
function gatherMetrics(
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

function FocusCard({ item, rank }: { item: FocusItem; rank: number }) {
  return (
    <RoundedPanel>
      <small>
        {rank}. {CATEGORY_LABELS[item.category]}
      </small>
      <p>
        <strong>{item.what}</strong>
      </p>
      <p>
        <strong>Why:</strong> {item.why}
      </p>
      <p>
        <strong>Next pull:</strong> {item.drill}
      </p>
    </RoundedPanel>
  );
}

/**
 * "Your improvement plan", rendered last in the Guide. The scoring lives in
 * `./improvementPlan.ts`; this component only gathers metrics and renders.
 */
export default function ImprovementPlanSection(props: Props) {
  const { events, info } = props;
  const aplAccuracy = useMemo(
    () =>
      safe(() => {
        if (!info?.combatant || !events?.length) {
          return undefined;
        }
        const { successes, violations } = check(events, info);
        const casts = successes.length + violations.length;
        return { accuracy: casts > 0 ? successes.length / casts : 1, casts };
      }),
    [events, info],
  );
  const plan = safe(() => buildImprovementPlan(gatherMetrics(props, aplAccuracy)));

  if (!plan) {
    return null;
  }

  return (
    <Section title="Your improvement plan">
      <p>
        Work on one or two things at a time. Fix the top items first, then come back for the next
        ones. Survival weighs more than damage.
      </p>
      {plan.evaluated === 0 ? (
        <p>There is not enough data in this fight to build a plan.</p>
      ) : plan.workOnNow.length === 0 ? (
        <SubSection title="You're on top of the basics">
          <p>
            Everything we checked ({plan.evaluated} {plan.evaluated === 1 ? 'habit' : 'habits'}) is
            on target. Nice work.
          </p>
          {plan.stretchGoal && (
            <p>
              <strong>Stretch goal:</strong> {plan.stretchGoal}
            </p>
          )}
        </SubSection>
      ) : (
        <>
          <SubSection title="Work on now">
            <SideBySidePanels>
              {plan.workOnNow.map((item, idx) => (
                <FocusCard key={item.id} item={item} rank={idx + 1} />
              ))}
            </SideBySidePanels>
          </SubSection>
          {plan.nextUp.length > 0 && (
            <SubSection title="Next up">
              <ul>
                {plan.nextUp.map((item) => (
                  <li key={item.id}>
                    <strong>{item.what}</strong> {item.why} <strong>Next pull:</strong> {item.drill}
                  </li>
                ))}
              </ul>
            </SubSection>
          )}
        </>
      )}
    </Section>
  );
}
