import { Fragment, ReactNode, useMemo } from 'react';
import SPELLS from 'common/SPELLS/paladin';
import talents from 'common/TALENTS/paladin';
import { formatDuration, formatNumber } from 'common/format';
import RESOURCE_TYPES from 'game/RESOURCE_TYPES';
import { ResourceLink, SpellLink } from 'interface';
import { GuideProps, Section, useAnalyzer } from 'interface/guide';
import { defaultExplainers, minClaimCount } from 'interface/guide/components/Apl/violations/claims';
import { PerformanceRoundedPanel } from 'interface/guide/components/GuideDivs';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import type { CheckResult, PlayerInfo, Violation } from 'parser/shared/metrics/apl';
import AugmentRuneChecker from 'parser/retail/modules/items/AugmentRuneChecker';
import PotionChecker from 'parser/retail/modules/items/PotionChecker';
import EnchantChecker from 'parser/shared/modules/items/EnchantChecker';
import FlaskChecker from 'parser/shared/modules/items/FlaskChecker';
import FoodChecker from 'parser/shared/modules/items/FoodChecker';
import GemChecker from 'parser/shared/modules/items/GemChecker';
import WeaponEnhancementChecker from 'parser/shared/modules/items/WeaponEnhancementChecker';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';

import { aplAccuracyOf, checkRotation, gatherMetrics, safe } from './guide/gatherMetrics';
import {
  DIVINE_TOLL_WITH_WINGS,
  GOOD_HOLY_POWER_WASTE,
  GOOD_VALOR_AT_MAX,
  GOOD_VANGUARD_LOST,
  HOLY_BULWARK_GOOD_BEFORE,
  holyBulwarkPerformance,
  OK_HOLY_POWER_WASTE,
  OK_VALOR_AT_MAX,
  OK_VANGUARD_LOST,
  wingsDurationPerformance,
} from './guide/grading';
import { APL_ACCURACY_TARGET, buildImprovementPlan, FocusItem } from './guide/improvementPlan';
import ParsePanel from './guide/ParsePanel';
import { formatRatio, formatShare } from './guide/percent';
import { apl } from './modules/core/AplCheck';
import { HOLY_BULWARK_PERFECT_BEFORE } from './modules/core/Wings';
import { DEATH_WINDOW_MS } from './modules/features/DeathReview';

type Props = GuideProps<typeof CombatLogParser>;

/** How many timestamps to list before "+N more". */
const MAX_EXAMPLES = 6;
/** How many rotation mistakes to list. */
const MAX_ROTATION_MISTAKES = 3;
/** Severity at or above this gets the red bar, below it the yellow one. */
const SEVERE = 0.5;
/** A death this close to the end of a wings window is what ended it. */
const DEATH_ENDED_WINGS_MS = 500;

const isMiss = (perf: unknown) =>
  perf === QualitativePerformance.Ok || perf === QualitativePerformance.Fail;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} sec`;

/** The first few examples on one line, and how many were left out. */
function Examples({ examples }: { examples: ReactNode[] }) {
  const hidden = examples.length - MAX_EXAMPLES;
  return (
    <>
      {examples.slice(0, MAX_EXAMPLES).map((example, idx) => (
        <Fragment key={idx}>
          {idx > 0 && ' | '}
          {example}
        </Fragment>
      ))}
      {hidden > 0 && ` | +${hidden} more`}
    </>
  );
}

interface ProblemProps {
  title: ReactNode;
  severe: boolean;
  /** Your number against the target. */
  detail?: ReactNode;
  /** Where it happened. */
  examples?: ReactNode[];
  /** What to do differently. */
  fix?: ReactNode;
}

function Problem({ title, severe, detail, examples = [], fix }: ProblemProps) {
  return (
    <div style={{ marginBottom: '1em' }}>
      <PerformanceRoundedPanel
        performance={severe ? QualitativePerformance.Fail : QualitativePerformance.Ok}
      >
        <div>
          <div>
            <strong>{title}</strong>
          </div>
          {detail && <div>{detail}</div>}
          {examples.length > 0 && (
            <div>
              <Examples examples={examples} />
            </div>
          )}
          {fix && (
            <div>
              <strong>Fix:</strong> {fix}
            </div>
          )}
        </div>
      </PerformanceRoundedPanel>
    </div>
  );
}

/** A section that only shows up when it has something to fix. */
function ProblemSection({ title, problems }: { title: ReactNode; problems: ReactNode[] }) {
  return problems.length === 0 ? null : (
    <Section title={title}>
      {problems.map((problem, idx) => (
        <Fragment key={idx}>{problem}</Fragment>
      ))}
    </Section>
  );
}

function deathProblems({ modules }: Props): ReactNode[] {
  return modules.deathReview.deaths.map((death) => (
    <Problem
      key={death.timestamp}
      severe={death.verdict === 'avoidable'}
      title={
        <>
          You died at {formatDuration(death.fightTime)}
          {death.verdict === 'avoidable' && ' - avoidable'}
        </>
      }
      detail={
        <>
          <div>{death.explanation}</div>
          {death.topAbilities.length > 0 && (
            <div>
              Took {formatNumber(death.totalDamage)} in {DEATH_WINDOW_MS / 1000} sec:{' '}
              {death.topAbilities.map((ability, idx) => (
                <Fragment key={ability.spellId}>
                  {idx > 0 && ', '}
                  <SpellLink spell={ability.spellId}>{ability.name}</SpellLink>{' '}
                  {formatNumber(ability.amount)}
                </Fragment>
              ))}
            </div>
          )}
        </>
      }
    />
  ));
}

function wingsProblems({ modules, info }: Props): ReactNode[] {
  const { combatant, fightStart } = info;
  const { casts, durationThresholds, holyBulwarkCasts, spell } = modules.wings;
  if (casts.length === 0) {
    return [];
  }
  const at = (timestamp: number) => formatDuration(timestamp - fightStart);
  const wings = <SpellLink spell={spell} />;
  const problems: ReactNode[] = [];

  if (combatant.hasTalent(talents.HOLY_ARMAMENTS_PROTECTION_TALENT)) {
    const bulwark = (
      <SpellLink spell={talents.HOLY_ARMAMENTS_PROTECTION_TALENT}>Holy Bulwark</SpellLink>
    );
    const mistimed = holyBulwarkCasts.filter(({ before, after, atMaxCharges }) =>
      isMiss(holyBulwarkPerformance(before, after, atMaxCharges)),
    );
    const uncovered = casts.filter(
      ({ start }) =>
        !holyBulwarkCasts.some(
          ({ timestamp }) => timestamp <= start && start - timestamp < HOLY_BULWARK_GOOD_BEFORE,
        ),
    );
    if (mistimed.length > 0 || uncovered.length > 0) {
      problems.push(
        <Problem
          severe={uncovered.length >= casts.length / 2}
          title={<>Press {bulwark} right before wings</>}
          detail={
            <>
              {uncovered.length > 0 && (
                <div>
                  {uncovered.length} of {casts.length} wings (
                  {formatShare(uncovered.length, casts.length)}) started without it pressed in the{' '}
                  {HOLY_BULWARK_GOOD_BEFORE / 1000} sec before:{' '}
                  <Examples examples={uncovered.map(({ start }) => at(start))} />
                </div>
              )}
              {holyBulwarkCasts.length === 0 && <div>You never cast it.</div>}
              {mistimed.length > 0 && (
                <div>
                  {mistimed.length} of your {holyBulwarkCasts.length} casts (
                  {formatShare(mistimed.length, holyBulwarkCasts.length)}) were badly timed:
                </div>
              )}
            </>
          }
          examples={mistimed.map(({ timestamp, before, after }) => {
            const early = before !== undefined && (after === undefined || before <= after);
            const gap = early ? before : after;
            return (
              <>
                {at(timestamp)}
                {gap !== undefined &&
                  ` (${seconds(gap)} ${early ? 'too early' : 'after wings started'})`}
              </>
            );
          })}
          fix={
            <>
              hold {bulwark} when wings are close, then press it less than{' '}
              {HOLY_BULWARK_PERFECT_BEFORE / 1000} sec before {wings}.
            </>
          }
        />,
      );
    }
  }

  const deaths = modules.deathReview.deaths;
  // The length targets assume this talent, same as in the Overview.
  const gradeDuration = combatant.hasTalent(talents.ZEALOTS_PARAGON_TALENT);
  const short = casts
    .map((cast) => ({ ...cast, duration: Math.round(cast.duration / 100) * 100 }))
    .filter(
      ({ duration, fightEnded }) =>
        gradeDuration &&
        !fightEnded &&
        isMiss(wingsDurationPerformance(duration, durationThresholds)),
    )
    .sort((a, b) => a.duration - b.duration);
  if (short.length > 0) {
    problems.push(
      <Problem
        severe={short.some(({ duration }) => duration < durationThresholds.ok)}
        title={<>Make your wings last longer</>}
        detail={
          <>
            {short.length} of {casts.length} wings ({formatShare(short.length, casts.length)}) ran
            under {durationThresholds.good / 1000} sec. A perfect one is{' '}
            {durationThresholds.perfect / 1000} sec or more. Shortest first:
          </>
        }
        examples={short.map(({ start, duration, hammerOfWrathCasts }) => {
          const died = deaths.some(
            ({ timestamp }) => Math.abs(timestamp - (start + duration)) <= DEATH_ENDED_WINGS_MS,
          );
          return (
            <>
              {at(start)} ({seconds(duration)}, {hammerOfWrathCasts}{' '}
              {hammerOfWrathCasts === 1 ? 'Hammer' : 'Hammers'}
              {died && ', you died'})
            </>
          );
        })}
        fix={
          <>
            each <SpellLink spell={SPELLS.HAMMER_OF_WRATH_PROTECTION} /> adds time, so press it the
            moment it is ready during {wings}.
          </>
        }
      />,
    );
  }

  if (combatant.hasTalent(talents.DIVINE_TOLL_TALENT)) {
    const divineToll = <SpellLink spell={talents.DIVINE_TOLL_TALENT} />;
    const missing = casts.filter(({ divineTollDelay }) => divineTollDelay === undefined);
    const late = casts.filter(
      ({ divineTollDelay }) =>
        divineTollDelay !== undefined && divineTollDelay > DIVINE_TOLL_WITH_WINGS,
    );
    const off = [...missing, ...late].sort((a, b) => a.start - b.start);
    if (off.length > 0) {
      problems.push(
        <Problem
          severe={missing.length >= casts.length / 2}
          title={<>Press {divineToll} at the start of wings</>}
          detail={
            <>
              It was late in {late.length} and missing in {missing.length} of {casts.length} wings (
              {formatShare(off.length, casts.length)}):
            </>
          }
          examples={off.map(({ start, divineTollDelay }) => (
            <>
              {at(start)} (
              {divineTollDelay === undefined ? 'missing' : `${seconds(divineTollDelay)} in`})
            </>
          ))}
          fix={
            <>
              press it in the first {DIVINE_TOLL_WITH_WINGS / 1000} sec of {wings}.
            </>
          }
        />,
      );
    }
  }
  return problems;
}

/** Where each improvement plan item happened, for the items that have timestamps. */
function focusExamples(id: string, { modules, info }: Props): ReactNode[] {
  const at = (timestamp: number) => formatDuration(timestamp - info.fightStart);
  const { defensiveChoice, defensivesPerPull, wordOfGlory } = modules;
  switch (id) {
    case 'wog-low-hp':
      return wordOfGlory.missedLowHpMoments.map(
        ({ start, lowestHp }) => `${at(start)} (down to ${formatRatio(lowestHp)})`,
      );
    case 'goak-missed':
      return [...defensiveChoice.goakMissedHits]
        .sort((a, b) => b.amount - a.amount)
        .map(({ timestamp, amount, ability }) => (
          <>
            {at(timestamp)} (<SpellLink spell={ability.guid}>{ability.name}</SpellLink>{' '}
            {formatNumber(amount)})
          </>
        ));
    case 'known-tank-hits':
      return defensiveChoice.knownTankHitsNothingUp.map(({ timestamp }) => at(timestamp));
    case 'big-pulls':
      return defensivesPerPull.bigPullsWithoutDefensive.map(
        ({ start, name }) => `${at(start)} (${name})`,
      );
    case 'ad-held':
      return defensiveChoice.adHeldWindows.map(({ start, end }) => `${at(start)}-${at(end)}`);
    case 'wasted-stacks':
      return defensiveChoice.wastedStacks.map(({ start }) => at(start));
    default:
      return [];
  }
}

const focusProblem = (item: FocusItem, props: Props) => (
  <Problem
    key={item.id}
    severe={item.severity >= SEVERE}
    title={item.what}
    detail={item.why}
    examples={safe(() => focusExamples(item.id, props))}
    fix={item.drill}
  />
);

/**
 * The most common rotation mistakes, picked the same way as "Most Common Problems" in the Overview:
 * biggest first, skipping ones that only repeat mistakes already listed.
 */
function rotationMistakes(result: CheckResult, info: PlayerInfo) {
  const priorities = apl(info);
  const listed = new Set<Violation>();
  return Object.values(defaultExplainers)
    .flatMap((explainer) =>
      explainer.claim(priorities, result).map((problem) => ({ explainer, problem })),
    )
    .sort((a, b) => b.problem.claims.size - a.problem.claims.size)
    .filter(({ problem }) => {
      const fresh = [...problem.claims].filter((violation) => !listed.has(violation));
      if (fresh.length <= minClaimCount(result)) {
        return false;
      }
      fresh.forEach((violation) => listed.add(violation));
      return true;
    })
    .slice(0, MAX_ROTATION_MISTAKES)
    .map(({ explainer, problem }) => ({
      text: explainer.render(problem, priorities, result),
      share: problem.claims.size / result.violations.length,
    }));
}

function damageProblems({ modules, info }: Props, rotation: CheckResult | undefined): ReactNode[] {
  const holyPower = <ResourceLink id={RESOURCE_TYPES.HOLY_POWER.id} />;
  const problems: ReactNode[] = [];

  const accuracy = aplAccuracyOf(rotation);
  if (rotation && accuracy && accuracy.accuracy < APL_ACCURACY_TARGET) {
    const mistakes = rotationMistakes(rotation, info);
    problems.push(
      <Problem
        severe={accuracy.accuracy < APL_ACCURACY_TARGET - 0.15}
        title="Fix your biggest rotation mistakes"
        detail={
          <>
            {formatRatio(accuracy.accuracy)} of your casts followed the priority list. Target:{' '}
            {formatRatio(APL_ACCURACY_TARGET)} or more.
            {mistakes.length > 0 && (
              <ul>
                {mistakes.map(({ text, share }, idx) => (
                  <li key={idx}>
                    {text} ({formatRatio(share)} of mistakes)
                  </li>
                ))}
              </ul>
            )}
          </>
        }
      />,
    );
  }

  const { percentWasted, wasted } = modules.holyPowerTracker;
  if (percentWasted > GOOD_HOLY_POWER_WASTE) {
    problems.push(
      <Problem
        severe={percentWasted > OK_HOLY_POWER_WASTE}
        title={<>Stop wasting {holyPower}</>}
        detail={
          <>
            You wasted {wasted} ({formatRatio(percentWasted)}). Target:{' '}
            {formatRatio(GOOD_HOLY_POWER_WASTE)} or less.
          </>
        }
        fix={
          <>
            spend on <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} /> before you press a builder
            that would take you past 5.
          </>
        }
      />,
    );
  }

  const { alwaysBeCasting } = modules;
  if (isMiss(alwaysBeCasting.DowntimePerformance)) {
    const maxDowntime = alwaysBeCasting.downtimeSuggestionThresholds.isGreaterThan;
    const target = typeof maxDowntime === 'object' ? maxDowntime.minor : maxDowntime;
    problems.push(
      <Problem
        severe={alwaysBeCasting.DowntimePerformance === QualitativePerformance.Fail}
        title="Keep pressing buttons"
        detail={
          <>
            You were active for {formatRatio(alwaysBeCasting.activeTimePercentage)} of the fight.
            {target !== undefined && ` Target: ${formatRatio(1 - target)} or more.`}
          </>
        }
        fix="use something on every global cooldown, also while you move to the next target."
      />,
    );
  }

  const { gloryOfTheVanguard, instrumentOfTheDivine } = modules;
  if (gloryOfTheVanguard.active && gloryOfTheVanguard.gained > 0) {
    const { lostCount, gained } = gloryOfTheVanguard;
    const lost = lostCount / gained;
    if (lost > GOOD_VANGUARD_LOST) {
      problems.push(
        <Problem
          severe={lost > OK_VANGUARD_LOST}
          title={
            <>
              Spend your <SpellLink spell={SPELLS.VANGUARD_BUFF} /> procs
            </>
          }
          detail={
            <>
              You lost {lostCount} of {gained} ({formatRatio(lost)}). Target:{' '}
              {formatRatio(GOOD_VANGUARD_LOST)} or less.
            </>
          }
          fix={
            <>
              cast <SpellLink spell={talents.AVENGERS_SHIELD_TALENT} /> before the proc runs out.
            </>
          }
        />,
      );
    }
  }
  if (instrumentOfTheDivine.active && instrumentOfTheDivine.valorCasts.length > 0) {
    const { castsAtMax, valorCasts } = instrumentOfTheDivine;
    const atMax = castsAtMax.length / valorCasts.length;
    if (atMax < GOOD_VALOR_AT_MAX) {
      problems.push(
        <Problem
          severe={atMax < OK_VALOR_AT_MAX}
          title={
            <>
              Hold <SpellLink spell={SPELLS.VALOR} /> for 5 {holyPower}
            </>
          }
          detail={
            <>
              Only {castsAtMax.length} of {valorCasts.length} casts ({formatRatio(atMax)}) were at
              5. Target: {formatRatio(GOOD_VALOR_AT_MAX)} or more.
            </>
          }
          fix={
            <>
              with <SpellLink spell={SPELLS.VALOR} /> up, build to 5 before{' '}
              <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} />.
            </>
          }
        />,
      );
    }
  }
  return problems;
}

function joinNodes(nodes: ReactNode[]) {
  return nodes.map((node, idx) => (
    <Fragment key={idx}>
      {idx > 0 && ', '}
      {node}
    </Fragment>
  ));
}

/** Missing or weak consumables, enchants and gems, graded like the Overview's Preparation section. */
function usePreparationMisses(): ReactNode[] {
  const enchants = useAnalyzer(EnchantChecker);
  const weapons = useAnalyzer(WeaponEnhancementChecker);
  const gems = useAnalyzer(GemChecker);
  const food = useAnalyzer(FoodChecker);
  const flask = useAnalyzer(FlaskChecker);
  const potions = useAnalyzer(PotionChecker);
  const rune = useAnalyzer(AugmentRuneChecker);

  const misses: ReactNode[] = [];
  const addSlots = (label: string, slots: ReactNode[]) => {
    if (slots.length > 0) {
      misses.push(
        <>
          {label}: {joinNodes(slots)}
        </>,
      );
    }
  };
  addSlots(
    'Missing or weak enchant',
    (enchants?.getEnchantmentBoxRowEntries() ?? [])
      .filter(({ value }) => isMiss(value))
      .map(({ slotName }) => slotName),
  );
  addSlots(
    'Missing or weak weapon oil or stone',
    (weapons?.getWeaponEnhancementBoxRowEntries() ?? [])
      .filter(({ value }) => isMiss(value))
      .map(({ slotName }) => slotName),
  );
  addSlots(
    'Missing or weak gem',
    (gems?.getGemBoxRowEntries() ?? [])
      .filter(({ value }) => isMiss(value.itemQP))
      .map(({ slotName }) => slotName),
  );
  if (food && !food.higherFoodUp) {
    misses.push(food.midTierFoodUp || food.lowerFoodUp ? 'Better food' : 'No food buff');
  }
  if (flask && !flask.startFightWithFlaskUp) {
    misses.push('No flask');
  } else if (flask && !flask.strongFlaskUsed) {
    misses.push('Better flask');
  }
  if (potions && potions.potionsUsed < potions.maxPotions) {
    misses.push(`Only ${potions.potionsUsed} of ${potions.maxPotions} possible potions`);
  }
  if (potions && potions.weakPotionsUsed > 0) {
    misses.push('Better potions');
  }
  if (rune?.active && !rune.startFightWithAugmentRuneUp) {
    misses.push('No augment rune');
  } else if (rune?.active && rune.augmentRuneUptimePercentage < 1) {
    misses.push(`Augment rune only up for ${formatRatio(rune.augmentRuneUptimePercentage)}`);
  }
  return misses;
}

/**
 * The Summary tab: the Overview cut down to what missed its target, worst first. Nothing that is on
 * target is mentioned, and sections without a problem are left out.
 */
export default function Summary(props: Props) {
  const { modules, events, info } = props;
  const preparation = usePreparationMisses();
  const { deaths, wings, survival, damage, talentItem } = useMemo(() => {
    const rotation = checkRotation(events, info);
    const ranked =
      safe(
        () => buildImprovementPlan(gatherMetrics({ modules, events, info }, undefined)).ranked,
      ) ?? [];
    return {
      deaths: safe(() => deathProblems({ modules, events, info })) ?? [],
      wings: safe(() => wingsProblems({ modules, events, info })) ?? [],
      survival: ranked
        .filter(
          ({ id, category }) =>
            id !== 'avoidable-deaths' && (category === 'survival' || category === 'mitigation'),
        )
        .map((item) => focusProblem(item, { modules, events, info })),
      damage: safe(() => damageProblems({ modules, events, info }, rotation)) ?? [],
      talentItem: ranked.find(({ category }) => category === 'talents'),
    };
  }, [modules, events, info]);

  const setup: ReactNode[] = [];
  if (talentItem) {
    setup.push(focusProblem(talentItem, props));
  }
  if (preparation.length > 0) {
    setup.push(
      <Problem
        severe={false}
        title="Sort these out before the next pull"
        detail={
          <ul>
            {preparation.map((miss, idx) => (
              <li key={idx}>{miss}</li>
            ))}
          </ul>
        }
      />,
    );
  }
  const nothingToFix = [deaths, wings, survival, damage, setup].every((list) => list.length === 0);

  return (
    <>
      <ParsePanel />
      <ProblemSection
        title={deaths.length === 1 ? 'Your death' : 'Your deaths'}
        problems={deaths}
      />
      <ProblemSection title={modules.wings.spell.name} problems={wings} />
      <ProblemSection title="Staying alive" problems={survival} />
      <ProblemSection title="Rotation and Holy Power" problems={damage} />
      <ProblemSection title="Preparation" problems={setup} />
      {nothingToFix && <p>Nothing to fix here. The Overview tab has the full breakdown.</p>}
    </>
  );
}
