/**
 * "Your improvement plan": turns the graded metrics into a short, ordered list of things to work
 * on. Pure: no analyzer or React imports, so it can be tested with a plain object.
 *
 * Scoring:
 * - Each metric that misses its target gets a severity from 0 to 1: how far it is from the target,
 *   divided by a per-metric scale (the distance at which it counts as fully off track).
 * - Severity is then weighted by category (see CATEGORY_WEIGHT), so survival tends to lead but a
 *   big rotation miss can still outrank a tiny mitigation one.
 * - Items are ranked by weighted severity, rounded to one decimal so near-equal scores tie, then
 *   by a fixed priority: survival > mitigation habits > talents > rotation, then by the order
 *   listed below.
 * - The top 2 are "Work on now", the next 2 are "Next up". Metrics on target are left out.
 */

import { formatRatio, formatShare } from './percent';

export type FocusCategory = 'survival' | 'mitigation' | 'talents' | 'rotation';

export const CATEGORY_PRIORITY: Record<FocusCategory, number> = {
  survival: 0,
  mitigation: 1,
  talents: 2,
  rotation: 3,
};

/**
 * Weight applied to severity before ranking. Survival 1.0: a death or a missed save costs the
 * pull. Mitigation 0.9: habits that keep you out of danger. Talents 0.7: a fix before the next
 * pull, not during it. Rotation 0.6: damage matters, but only once you stay alive. A severity 1
 * rotation miss (0.6) still beats a severity 0.5 mitigation miss (0.45).
 */
export const CATEGORY_WEIGHT: Record<FocusCategory, number> = {
  survival: 1,
  mitigation: 0.9,
  talents: 0.7,
  rotation: 0.6,
};

export const CATEGORY_LABELS: Record<FocusCategory, string> = {
  survival: 'Survival',
  mitigation: 'Mitigation habit',
  talents: 'Talents',
  rotation: 'Rotation',
};

/** How many items go in "Work on now" and "Next up". */
export const WORK_ON_NOW_COUNT = 2;
export const NEXT_UP_COUNT = 2;

/** Shield of the Righteous buff time lost to overcapping, in sec per minute, that is on target. */
export const SOTR_OVERCAP_TARGET_SEC_PER_MIN = 1;
/** Share of casts that follow the priority list that is on target. */
export const APL_ACCURACY_TARGET = 0.8;

/** Distance from target at which an item counts as fully off track (severity 1). */
const SCALE = {
  deaths: 1,
  wogMissed: 3,
  goakMissed: 3,
  knownUncovered: 3,
  bigPullsShare: 0.5,
  sotrCoverage: 0.2,
  sotrOvercapSecPerMin: 4,
  shiningLightShare: 0.3,
  wogHighHpShare: 0.3,
  adHeld: 3,
  wastedStacks: 2,
  skippedTalents: 3,
  aplAccuracy: 0.3,
};

export interface ImprovementMetrics {
  isMythicPlus: boolean;
  /**
   * Deaths of the selected player, how many the death review judged avoidable, and how many of
   * those had a defensive or Word of Glory ready when you died.
   */
  deaths?: { avoidable: number; total: number; avoidableWithButtonReady: number };
  /** Reactable low-HP dips with Word of Glory ready but unused, vs the highest count still on target. */
  wogMissedLowHp?: { missed: number; chances: number; target: number; lowHpPercent: number };
  /**
   * "Ardent Defender or Kings?" flags. `knownUncovered` is only set when the boss lists tank hits.
   * `flagAllowance` is the most flags, summed across all four, that still grade Good: at or
   * below it, none of them is coached.
   */
  defensiveChoice?: {
    flagAllowance: number;
    goakMissed: number;
    bigHits: number;
    adHeld: number;
    adHeldSec: number;
    /** Share of the fight Ardent Defender sat ready in those windows (0-1). */
    adHeldShare: number;
    wastedStacks: number;
    stacks: number;
    knownUncovered?: number;
    /**
     * For the text: every known tank hit with nothing major up, including ones already flagged as
     * a Guardian of Ancient Kings miss, out of all known tank hits.
     */
    knownNothingUp: number;
    knownTotal: number;
  };
  /** Mythic+ only: big pulls with a major defensive ready and none pressed. */
  bigPulls?: { missed: number; total: number };
  /** Share of direct physical hits taken with Shield of the Righteous up (0-1). */
  sotrCoverage?: { covered: number; target: number; perfect: number; hits: number };
  /** Shield of the Righteous buff time thrown away by recasting near the cap. */
  sotrOvercap?: { lostSec: number; lostShare: number; fightMinutes: number; clipAboveSec: number };
  /** Shining Light procs lost (expired or overwritten). `target` is the highest share on target. */
  shiningLight?: { wasted: number; gained: number; target: number };
  /**
   * Self-cast Word of Glory at or above `highHpPercent` health, out of all self-casts. `target` is
   * the highest share on target.
   */
  wogHighHp?: { highHp: number; selfCasts: number; target: number; highHpPercent: number };
  /** Survival talents most top players take that you skipped. */
  skippedTalents?: { names: string[]; total: number };
  /** Share of rotation casts that followed the priority list (0-1). */
  aplAccuracy?: { accuracy: number; casts: number };
}

export interface FocusItem {
  id: string;
  category: FocusCategory;
  /** 0-1: how far from target. Only items above 0 are returned. */
  severity: number;
  /** What to work on, in one line. */
  what: string;
  /** Why it matters, with your number vs the target. */
  why: string;
  /** One concrete habit or drill for the next pull. */
  drill: string;
}

export interface ImprovementPlan {
  workOnNow: FocusItem[];
  nextUp: FocusItem[];
  /** Every item that missed its target, in ranked order. */
  ranked: FocusItem[];
  /** How many metrics had enough data to grade. 0 means the plan has nothing to go on. */
  evaluated: number;
  /** Set when nothing misses its target. */
  stretchGoal?: string;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const severityOf = (gap: number, scale: number) => (gap > 0 ? clamp01(gap / scale) : 0);
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

type Candidate = Omit<FocusItem, 'severity'> & { severity: number };

function candidates(m: ImprovementMetrics): Candidate[] {
  const items: Candidate[] = [];
  const mode = m.isMythicPlus ? 'Mythic+' : 'raid';

  // Survival
  if (m.deaths && m.deaths.total > 0) {
    const { avoidable, total, avoidableWithButtonReady } = m.deaths;
    const readyNote =
      avoidableWithButtonReady > 0
        ? ` In ${avoidableWithButtonReady} of those ${avoidable} (${formatShare(avoidableWithButtonReady, avoidable)}) a defensive or Word of Glory was ready.`
        : '';
    items.push({
      id: 'avoidable-deaths',
      category: 'survival',
      severity: severityOf(avoidable, SCALE.deaths),
      what: 'Stop the avoidable deaths.',
      why: `The death review marked ${avoidable} of your ${total} ${plural(total, 'death', 'deaths')} (${formatShare(avoidable, total)}) as avoidable.${readyNote} Target: 0.`,
      drill:
        avoidableWithButtonReady > 0
          ? 'Next pull, press a defensive or Word of Glory as soon as you drop below half health. Do not wait for the healer.'
          : 'Read the reason for each death in the Deaths section. Next pull, plan a defensive so one is up when that damage comes.',
    });
  }
  if (m.wogMissedLowHp) {
    const { missed, chances, target, lowHpPercent } = m.wogMissedLowHp;
    items.push({
      id: 'wog-low-hp',
      category: 'survival',
      severity: severityOf(missed - target, SCALE.wogMissed),
      what: 'Press Word of Glory when you drop low.',
      why: `You fell below ${lowHpPercent}% with Word of Glory ready and unused ${missed} of ${chances} ${plural(chances, 'time', 'times')} (${formatShare(missed, chances)}). Target: ${target} or fewer.`,
      drill: `Next pull, treat ${lowHpPercent}% health as a trigger: with 3 Holy Power or a free proc, press Word of Glory on yourself.`,
    });
  }
  // One allowance across every "Ardent Defender or Kings?" flag, matching its Good grade: a single
  // flag of any kind is not coached, two flags of any kinds are.
  const defensiveFlagsOk =
    m.defensiveChoice !== undefined &&
    m.defensiveChoice.goakMissed +
      m.defensiveChoice.adHeld +
      m.defensiveChoice.wastedStacks +
      (m.defensiveChoice.knownUncovered ?? 0) <=
      m.defensiveChoice.flagAllowance;
  const flagSeverity = (count: number, scale: number) =>
    defensiveFlagsOk ? 0 : severityOf(count, scale);
  if (m.defensiveChoice) {
    const { goakMissed, bigHits, knownUncovered, knownNothingUp, knownTotal } = m.defensiveChoice;
    items.push({
      id: 'goak-missed',
      category: 'survival',
      severity: flagSeverity(goakMissed, SCALE.goakMissed),
      what: 'Press Guardian of Ancient Kings for the biggest hits.',
      why: `${goakMissed} of ${bigHits} big ${plural(bigHits, 'hit', 'hits')} (${formatShare(goakMissed, bigHits)}) landed with Guardian of Ancient Kings ready and nothing up. Target: 0.`,
      drill:
        'Pick the next big hit you know is coming and press Guardian of Ancient Kings just before it lands.',
    });
    if (knownUncovered !== undefined) {
      items.push({
        id: 'known-tank-hits',
        category: 'survival',
        severity: flagSeverity(knownUncovered, SCALE.knownUncovered),
        what: 'Cover every boss tank hit with a major defensive.',
        why: `${knownNothingUp} of the boss's ${knownTotal} tank ${plural(knownTotal, 'hit', 'hits')} (${formatShare(knownNothingUp, knownTotal)}) landed with no major defensive up. Target: 0.`,
        drill:
          'Before the next pull, write down the tank-hit timers and assign Ardent Defender, Guardian of Ancient Kings or Sentinel to each one.',
      });
    }
  }
  if (m.isMythicPlus && m.bigPulls && m.bigPulls.total > 0) {
    const { missed, total } = m.bigPulls;
    items.push({
      id: 'big-pulls',
      category: 'survival',
      severity: severityOf(missed / total, SCALE.bigPullsShare),
      what: 'Use a major defensive on every big pull.',
      why: `${missed} of ${total} big pulls (${formatShare(missed, total)}) had a major defensive ready and you pressed none. Target: 0.`,
      drill:
        'On the next big pull, press Ardent Defender as the pack reaches you, while every mob is still alive.',
    });
  }

  // Mitigation habits
  if (m.sotrCoverage && m.sotrCoverage.hits > 0) {
    const { covered, target } = m.sotrCoverage;
    items.push({
      id: 'sotr-coverage',
      category: 'mitigation',
      severity: severityOf(target - covered, SCALE.sotrCoverage),
      what: 'Keep Shield of the Righteous up for physical hits.',
      why: `${formatRatio(covered)} of physical hits landed with it up. Target: ${formatRatio(target)} or more in ${mode}.`,
      drill:
        'Next pull, spend Holy Power on Shield of the Righteous before the buff drops, not after it falls off.',
    });
  }
  if (m.sotrOvercap && m.sotrOvercap.fightMinutes > 0) {
    const { lostSec, lostShare, fightMinutes, clipAboveSec } = m.sotrOvercap;
    const perMinute = lostSec / fightMinutes;
    items.push({
      id: 'sotr-overcap',
      category: 'mitigation',
      severity: severityOf(perMinute - SOTR_OVERCAP_TARGET_SEC_PER_MIN, SCALE.sotrOvercapSecPerMin),
      what: 'Stop overcapping the Shield of the Righteous buff.',
      why: `You threw away ${lostSec.toFixed(1)} sec of buff (${formatRatio(lostShare)}), ${perMinute.toFixed(1)} sec per minute. Target: ${SOTR_OVERCAP_TARGET_SEC_PER_MIN} sec per minute or less.`,
      drill: `When the buff already has more than ${clipAboveSec} sec left, spend the Holy Power on Word of Glory instead.`,
    });
  }
  if (m.shiningLight && m.shiningLight.gained > 0) {
    const { wasted, gained, target } = m.shiningLight;
    const share = wasted / gained;
    items.push({
      id: 'shining-light',
      category: 'mitigation',
      severity: severityOf(share - target, SCALE.shiningLightShare),
      what: 'Spend your Shining Light procs.',
      why: `You lost ${wasted} of ${gained} procs (${formatRatio(share)}). Target: ${formatRatio(target)} or less in ${mode}.`,
      drill:
        'When Shining Light is up, spend it on Word of Glory before it expires: on yourself if you are hurt, or on an ally who needs it.',
    });
  }
  if (m.wogHighHp && m.wogHighHp.selfCasts > 0) {
    const { highHp, selfCasts, target, highHpPercent } = m.wogHighHp;
    const share = highHp / selfCasts;
    items.push({
      id: 'wog-high-hp',
      category: 'mitigation',
      severity: severityOf(share - target, SCALE.wogHighHpShare),
      what: 'Save Word of Glory for when you are hurt.',
      why: `${highHp} of your ${selfCasts} Word of Glory self-heals (${formatRatio(share)}) went out at ${highHpPercent}% health or more. Target: ${formatRatio(target)} or less.`,
      drill: `Above ${highHpPercent}% health, spend Holy Power on Shield of the Righteous instead, and keep free procs for an ally or the next dip.`,
    });
  }
  if (m.defensiveChoice) {
    const { adHeld, adHeldSec, adHeldShare, wastedStacks, stacks } = m.defensiveChoice;
    items.push({
      id: 'ad-held',
      category: 'mitigation',
      severity: flagSeverity(adHeld, SCALE.adHeld),
      what: 'Use Ardent Defender on cooldown.',
      why: `Ardent Defender sat ready for more than ${adHeldSec} sec while you took damage ${adHeld} ${plural(adHeld, 'time', 'times')} (${formatRatio(adHeldShare)} of the fight). Target: 0.`,
      drill:
        'Next pull, press Ardent Defender as soon as steady damage starts, and again each time it comes back.',
    });
    items.push({
      id: 'wasted-stacks',
      category: 'mitigation',
      severity: flagSeverity(wastedStacks, SCALE.wastedStacks),
      what: 'Do not stack Ardent Defender and Guardian of Ancient Kings on small damage.',
      why: `${wastedStacks} of the ${stacks} ${plural(stacks, 'time', 'times')} you stacked both (${formatShare(wastedStacks, stacks)}), you then took a big hit with neither ready. Target: 0.`,
      drill: 'Press one major defensive at a time. Keep the other for the next big hit.',
    });
  }

  // Talents
  if (m.skippedTalents) {
    const { names, total } = m.skippedTalents;
    items.push({
      id: 'survival-talents',
      category: 'talents',
      severity: severityOf(names.length, SCALE.skippedTalents),
      what: 'Take back the survival talents you skipped.',
      why: `You skipped ${names.length} of the ${total} survival ${plural(total, 'talent', 'talents')} (${formatShare(names.length, total)}) most top players take: ${names.join(', ')}. Target: 0.`,
      drill: `Before your next progression pull, swap a damage talent for ${names[0] ?? 'one of them'}.`,
    });
  }

  // Rotation
  if (m.aplAccuracy && m.aplAccuracy.casts > 0) {
    const { accuracy } = m.aplAccuracy;
    items.push({
      id: 'rotation',
      category: 'rotation',
      severity: severityOf(APL_ACCURACY_TARGET - accuracy, SCALE.aplAccuracy),
      what: 'Tighten your rotation.',
      why: `${formatRatio(accuracy)} of your casts followed the priority list. Target: ${formatRatio(APL_ACCURACY_TARGET)} or more.`,
      drill: 'Pick the spell the Rotation section flags most and focus only on that for one pull.',
    });
  }
  return items;
}

function stretchGoal(m: ImprovementMetrics): string {
  if (
    m.sotrCoverage &&
    m.sotrCoverage.hits > 0 &&
    m.sotrCoverage.covered < m.sotrCoverage.perfect
  ) {
    return `Push Shield of the Righteous coverage from ${formatRatio(m.sotrCoverage.covered)} to ${formatRatio(m.sotrCoverage.perfect)} of physical hits.`;
  }
  if (m.aplAccuracy && m.aplAccuracy.casts > 0 && m.aplAccuracy.accuracy < 0.9) {
    return `Push your rotation accuracy from ${formatRatio(m.aplAccuracy.accuracy)} to 90%.`;
  }
  return m.isMythicPlus
    ? 'Try a higher key and keep these numbers on target.'
    : 'Try a harder difficulty and keep these numbers on target.';
}

/** Builds the plan from plain metrics. Missing metrics are skipped. */
export function buildImprovementPlan(metrics: ImprovementMetrics): ImprovementPlan {
  const order = (item: Candidate, all: Candidate[]) => all.indexOf(item);
  const all = candidates(metrics);
  const weighted = (item: Candidate) =>
    Math.round(item.severity * CATEGORY_WEIGHT[item.category] * 10);
  const ranked = all
    .filter((item) => item.severity > 0)
    .sort((a, b) => {
      const bySeverity = weighted(b) - weighted(a);
      if (bySeverity !== 0) {
        return bySeverity;
      }
      const byCategory = CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category];
      return byCategory !== 0 ? byCategory : order(a, all) - order(b, all);
    });
  return {
    workOnNow: ranked.slice(0, WORK_ON_NOW_COUNT),
    nextUp: ranked.slice(WORK_ON_NOW_COUNT, WORK_ON_NOW_COUNT + NEXT_UP_COUNT),
    ranked,
    evaluated: all.length,
    stretchGoal: ranked.length === 0 && all.length > 0 ? stretchGoal(metrics) : undefined,
  };
}
