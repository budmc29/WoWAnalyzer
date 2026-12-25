import SPELLS from 'common/SPELLS/paladin';
import TALENTS from 'common/TALENTS/paladin';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { Ability, CastEvent, DamageEvent } from 'parser/core/Events';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import SpellUsable from './SpellUsable';
import ContentMode from './ContentMode';

/** Share of hits (by damage) that count as "big hits". */
export const BIG_HIT_SHARE = 0.05;
/** Always look at at least this many hits, when the fight has that many. */
export const MIN_BIG_HITS = 3;
/** Ardent Defender sitting ready for longer than this while you take damage is flagged. */
export const AD_HELD_THRESHOLD_MS = 30000;
/**
 * Gaps between damage events longer than this are treated as out of combat (between pulls or
 * during a phase with no tank damage) and do not count towards AD being held.
 */
export const AD_HELD_MAX_DAMAGE_GAP_MS = 5000;
/** Overall grade: total flags at or below each value. */
export const DEFENSIVE_CHOICE_FLAG_THRESHOLDS = { perfect: 0, good: 1, ok: 3 };

const AD_ID = TALENTS.ARDENT_DEFENDER_TALENT.id;
const GOAK_ID = TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT.id;

export type HitVerdictKind = 'good' | 'bad' | 'neutral';

export interface TrackedDamage {
  timestamp: number;
  amount: number;
  ability: Ability;
  adActive: boolean;
  goakActive: boolean;
  sentinelActive: boolean;
  sotrActive: boolean;
  adReady: boolean;
  goakReady: boolean;
  /** Raid only: the ability is one of the boss's listed tank hits (`softMitigationChecks`). */
  knownTankHit: boolean;
}

export interface BigHit extends TrackedDamage {
  verdict: string;
  verdictKind: HitVerdictKind;
  /**
   * Nothing major (AD, GoAK or Sentinel) was up, and neither AD nor GoAK was ready, because both
   * had been stacked on smaller damage before.
   * A hit with GoAK (or AD) still ready is not blamed on the stack.
   */
  afterWastedStack: boolean;
}

export interface AdHeldWindow {
  start: number;
  end: number;
  /** Time AD was ready while you were taking damage. */
  heldMs: number;
}

export interface WastedStack {
  /** First damage event taken with both AD and GoAK up. */
  start: number;
  /** Biggest hit taken during the stack. */
  biggestHit: number;
  /** The next big hit, taken with neither up. */
  nextBigHit: BigHit;
}

/**
 * "Ardent Defender or Kings?" check. Records every hit you take with what was active and what
 * was ready, then grades the biggest hits: Ardent Defender belongs on cooldown for steady
 * damage, Guardian of Ancient Kings on the hits that would kill you.
 */
export default class DefensiveChoice extends Analyzer {
  static dependencies = {
    spellUsable: SpellUsable,
    contentMode: ContentMode,
  };

  declare protected spellUsable: SpellUsable;
  declare protected contentMode: ContentMode;

  readonly hasAd: boolean;
  readonly hasGoak: boolean;

  private hits: TrackedDamage[] = [];
  private adWindow: { start: number; lastSeen: number; heldMs: number } | null = null;

  adHeldWindows: AdHeldWindow[] = [];
  bigHits: BigHit[] = [];
  /** Big hits taken with nothing major up while GoAK was ready. */
  goakMissedHits: BigHit[] = [];
  wastedStacks: WastedStack[] = [];
  /** Times both AD and GoAK were up together while you took damage, wasted or not. */
  stackCount = 0;
  /**
   * Raid: the boss's known tank hits taken with no major defensive up, whatever their size. These
   * are on the timer, so they count as a flag even when everything was on cooldown. Hits already
   * flagged as a GoAK miss or after a wasted stack are not counted again.
   */
  knownTankHitsUncovered: BigHit[] = [];
  /**
   * For display: every known tank hit taken with no major defensive up, in time order, whether it
   * was flagged here, as a GoAK miss, or after a wasted stack. Not used for the grade.
   */
  knownTankHitsNothingUp: BigHit[] = [];
  /** Every known tank hit taken, covered or not. */
  knownTankHitCount = 0;
  /** Smallest hit that still counts as a big hit. */
  bigHitCutoff = 0;

  constructor(options: Options) {
    super(options);
    this.hasAd = this.selectedCombatant.hasTalent(TALENTS.ARDENT_DEFENDER_TALENT);
    this.hasGoak = this.selectedCombatant.hasTalent(TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT);
    this.active = this.hasAd || this.hasGoak;
    if (!this.active) {
      return;
    }
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.onDamage);
    if (this.hasAd) {
      this.addEventListener(
        Events.cast.by(SELECTED_PLAYER).spell(TALENTS.ARDENT_DEFENDER_TALENT),
        this.onAdCast,
      );
    }
    this.addEventListener(Events.fightend, this.onFightEnd);
  }

  private onDamage(event: DamageEvent) {
    // Skip friendly and environmental damage (Falling, Drowning, Lava: sourceID -1).
    if (event.sourceIsFriendly || event.sourceID === -1) {
      return;
    }
    const amount = event.amount + (event.absorbed || 0);
    if (amount <= 0) {
      return;
    }
    const ts = event.timestamp;
    const combatant = this.selectedCombatant;
    const adReady = this.hasAd && this.spellUsable.isAvailable(AD_ID);
    const goakReady = this.hasGoak && this.spellUsable.isAvailable(GOAK_ID);
    this.hits.push({
      timestamp: ts,
      amount,
      ability: event.ability,
      adActive: combatant.hasBuff(AD_ID, ts),
      goakActive: combatant.hasBuff(GOAK_ID, ts),
      sentinelActive: combatant.hasBuff(SPELLS.SENTINEL.id, ts),
      sotrActive: combatant.hasBuff(SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF.id, ts),
      adReady,
      goakReady,
      // Same checks as MitigationCheck: school-matched list, direct hits only.
      knownTankHit:
        !event.tick && this.contentMode.isKnownTankHit(event.ability.guid, event.ability.type),
    });
    this.trackAdHeld(ts, adReady);
  }

  private trackAdHeld(ts: number, adReady: boolean) {
    if (!this.hasAd) {
      return;
    }
    if (!adReady) {
      this.closeAdWindow(ts);
      return;
    }
    if (!this.adWindow) {
      this.adWindow = { start: ts, lastSeen: ts, heldMs: 0 };
      return;
    }
    const gap = ts - this.adWindow.lastSeen;
    if (gap <= AD_HELD_MAX_DAMAGE_GAP_MS) {
      this.adWindow.heldMs += gap;
    }
    this.adWindow.lastSeen = ts;
  }

  private onAdCast(event: CastEvent) {
    this.closeAdWindow(event.timestamp);
  }

  private closeAdWindow(end: number) {
    if (!this.adWindow) {
      return;
    }
    if (this.adWindow.heldMs > AD_HELD_THRESHOLD_MS) {
      this.adHeldWindows.push({
        start: this.adWindow.start,
        end,
        heldMs: this.adWindow.heldMs,
      });
    }
    this.adWindow = null;
  }

  private onFightEnd() {
    this.closeAdWindow(this.adWindow?.lastSeen ?? this.owner.fight.end_time);
    this.gradeBigHits();
  }

  private gradeBigHits() {
    if (this.hits.length === 0) {
      return;
    }
    const count = Math.min(
      this.hits.length,
      Math.max(MIN_BIG_HITS, Math.ceil(this.hits.length * BIG_HIT_SHARE)),
    );
    this.knownTankHitCount = this.hits.filter((hit) => hit.knownTankHit).length;
    const bySize = [...this.hits].sort((a, b) => b.amount - a.amount);
    const cutoff = bySize[count - 1].amount;
    const bigSet = new Set(bySize.slice(0, count));

    // Episodes of AD and GoAK both being up. An episode with no big hit in it was spent on
    // smaller damage; it is wasted if the next big hit then lands with neither up.
    const pendingStacks: Array<{ start: number; biggestHit: number }> = [];
    let stack: { start: number; biggestHit: number; hadBigHit: boolean } | null = null;

    this.hits.forEach((hit) => {
      const isBig = bigSet.has(hit);
      if (!isBig && hit.knownTankHit) {
        // Known tank hits are graded whatever their size, not only when they make the top 5%.
        if (!hit.adActive && !hit.goakActive && !hit.sentinelActive) {
          const knownHit: BigHit = { ...hit, afterWastedStack: false, ...this.verdict(hit, false) };
          this.knownTankHitsUncovered.push(knownHit);
          this.knownTankHitsNothingUp.push(knownHit);
        }
      }
      if (hit.adActive && hit.goakActive) {
        if (!stack) {
          stack = { start: hit.timestamp, biggestHit: 0, hadBigHit: false };
          this.stackCount += 1;
        }
        stack.biggestHit = Math.max(stack.biggestHit, hit.amount);
        // A known tank hit counts as a worthy target even when the stack shrank it below the
        // big-hit cutoff: that is the stack doing its job, not a waste.
        stack.hadBigHit = stack.hadBigHit || isBig || hit.knownTankHit;
      } else if (stack) {
        if (!stack.hadBigHit) {
          pendingStacks.push({ start: stack.start, biggestHit: stack.biggestHit });
        }
        stack = null;
      }
      if (!isBig) {
        return;
      }

      // Same coverage rule as the verdict: AD, GoAK or Sentinel up means the hit was covered.
      const nothingMajorUp = !hit.adActive && !hit.goakActive && !hit.sentinelActive;
      // Only blame the earlier stack when it actually left you with nothing: if GoAK or AD was
      // ready, the hit is a "ready but not pressed" miss and is charged once, as that.
      const neitherReady = !hit.goakReady && !hit.adReady;
      const afterWastedStack = nothingMajorUp && neitherReady && pendingStacks.length > 0;
      const bigHit: BigHit = { ...hit, afterWastedStack, ...this.verdict(hit, afterWastedStack) };
      if (afterWastedStack) {
        pendingStacks.forEach((wasted) =>
          this.wastedStacks.push({ ...wasted, nextBigHit: bigHit }),
        );
      }
      // A big hit settles any earlier stacks: either it was covered or it was flagged above.
      pendingStacks.length = 0;
      if (hit.knownTankHit && nothingMajorUp) {
        this.knownTankHitsNothingUp.push(bigHit);
      }
      if (bigHit.goakReady && nothingMajorUp) {
        this.goakMissedHits.push(bigHit);
      } else if (hit.knownTankHit && nothingMajorUp && !afterWastedStack) {
        // Not already flagged as a GoAK miss or a wasted stack: count it once here.
        this.knownTankHitsUncovered.push(bigHit);
      }
      this.bigHits.push(bigHit);
    });
    this.bigHitCutoff = cutoff;
  }

  private verdict(
    hit: TrackedDamage,
    afterWastedStack: boolean,
  ): { verdict: string; verdictKind: HitVerdictKind } {
    if (hit.goakActive) {
      return { verdict: 'Covered by Guardian of Ancient Kings - good.', verdictKind: 'good' };
    }
    if (hit.adActive) {
      return { verdict: 'Covered by Ardent Defender - good.', verdictKind: 'good' };
    }
    if (hit.sentinelActive) {
      return { verdict: 'Covered by Sentinel - good.', verdictKind: 'good' };
    }
    if (hit.goakReady) {
      return {
        verdict:
          'GoAK was ready and you took this hit with nothing up - press GoAK for hits like this.',
        verdictKind: 'bad',
      };
    }
    if (hit.adReady) {
      return {
        verdict:
          'AD was ready and you took this hit with nothing up - press AD before hits like this.',
        verdictKind: 'bad',
      };
    }
    if (afterWastedStack) {
      return {
        verdict: 'Nothing left: AD and GoAK were stacked earlier on smaller damage. Split them.',
        verdictKind: 'bad',
      };
    }
    if (hit.knownTankHit) {
      return {
        verdict:
          'Known tank hit on the boss timer with nothing up - plan a defensive for every cast of it.',
        verdictKind: 'bad',
      };
    }
    return {
      verdict: 'Both were on cooldown - plan them for hits like this next time.',
      verdictKind: 'neutral',
    };
  }

  /** Total time AD sat ready across the flagged windows. */
  get adHeldMs(): number {
    return this.adHeldWindows.reduce((total, window) => total + window.heldMs, 0);
  }

  get flagCount(): number {
    return (
      this.goakMissedHits.length +
      this.adHeldWindows.length +
      this.wastedStacks.length +
      this.knownTankHitsUncovered.length
    );
  }

  get isMythicPlus() {
    return this.contentMode.isMythicPlus;
  }

  /** Raid boss defines its tank hits, so known-hit grading applies. */
  get hasKnownTankHits() {
    return this.contentMode.knownTankHitIds.size > 0;
  }

  get performance(): QualitativePerformance {
    const flags = this.flagCount;
    if (flags <= DEFENSIVE_CHOICE_FLAG_THRESHOLDS.perfect) {
      return QualitativePerformance.Perfect;
    }
    if (flags <= DEFENSIVE_CHOICE_FLAG_THRESHOLDS.good) {
      return QualitativePerformance.Good;
    }
    if (flags <= DEFENSIVE_CHOICE_FLAG_THRESHOLDS.ok) {
      return QualitativePerformance.Ok;
    }
    return QualitativePerformance.Fail;
  }
}
