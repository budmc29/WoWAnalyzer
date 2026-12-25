import { formatPercentage, formatThousands } from 'common/format';
import SPELLS from 'common/SPELLS';
import { SpellIcon } from 'interface';
import { TrackedHit } from 'interface/guide/components/DamageTakenPointChart';
import Analyzer, { SELECTED_PLAYER, Options } from 'parser/core/Analyzer';
import Events, {
  ApplyBuffEvent,
  DamageEvent,
  RefreshBuffEvent,
  RemoveBuffEvent,
} from 'parser/core/Events';
import { ThresholdStyle } from 'parser/core/ParseResults';
import { isArmorMitigated } from 'parser/retail/modules/isArmorMitigated';
import Enemies from 'parser/shared/modules/Enemies';
import { shouldIgnore } from 'parser/shared/modules/hit-tracking/utilities';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import StatisticBox, { STATISTIC_ORDER } from 'parser/ui/StatisticBox';
import { Uptime } from 'parser/ui/UptimeBar';
import ContentMode from './ContentMode';

/**
 * Share of armor-mitigated (direct physical) hits that may land without Shield of the
 * Righteous before the grade drops. Lower is better. Raid and M+ use different bars
 * because M+ trash melee much more often and much harder relative to your health.
 */
export interface UnmitigatedHitThresholds {
  perfect: number;
  good: number;
  ok: number;
}

/** Raid: >= 90% of physical hits covered is good. */
export const SOTR_UNMITIGATED_RAID: UnmitigatedHitThresholds = {
  perfect: 0.05,
  good: 0.1,
  ok: 0.2,
};

/** M+: >= 95% of physical hits covered is good. */
export const SOTR_UNMITIGATED_MYTHIC_PLUS: UnmitigatedHitThresholds = {
  perfect: 0.02,
  good: 0.05,
  ok: 0.15,
};

/** Each Shield of the Righteous cast adds this much buff duration. */
export const SOTR_BUFF_DURATION_MS = 4500;
/** Recasting extends the buff, but never past this much remaining (3x the base duration). */
export const SOTR_MAX_BUFF_DURATION_MS = 3 * SOTR_BUFF_DURATION_MS;

/** How many of the biggest unmitigated hits to call out by name. */
export const SOTR_BIGGEST_HITS_SHOWN = 5;

export type SotrTrackedHit = TrackedHit & { covered: boolean };

/**
 * Tracks Shield of the Righteous coverage of armor-mitigated hits. Feeds both the
 * statistic box and the Survive section of the Guide.
 */
class ShieldOfTheRighteous extends Analyzer {
  static dependencies = {
    enemies: Enemies,
    contentMode: ContentMode,
  };

  declare protected enemies: Enemies;
  declare protected contentMode: ContentMode;

  /** Every direct physical hit taken, in order. */
  hits: SotrTrackedHit[] = [];

  totalHits = 0;
  sotrHits = 0;
  totalDamageTaken = 0;
  sotrDamageTaken = 0;

  /** Buff time lost by recasting with more than the cap minus one cast's worth remaining. */
  clippedMs = 0;
  /** Refreshes that clipped some buff time. */
  clippedCasts = 0;
  /** When the buff is expected to run out, from its own apply and refresh events. */
  private buffEnd?: number;

  constructor(options: Options) {
    super(options);
    // M+ doesn't have a boss prop
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.trackHits);
    const buff = SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF;
    this.addEventListener(Events.applybuff.spell(buff).to(SELECTED_PLAYER), this.onBuffApply);
    this.addEventListener(Events.refreshbuff.spell(buff).to(SELECTED_PLAYER), this.onBuffRefresh);
    this.addEventListener(Events.removebuff.spell(buff).to(SELECTED_PLAYER), this.onBuffRemove);
  }

  private onBuffApply(event: ApplyBuffEvent) {
    this.buffEnd = event.timestamp + SOTR_BUFF_DURATION_MS;
  }

  /**
   * A recast adds {@link SOTR_BUFF_DURATION_MS} to what is left, capped at
   * {@link SOTR_MAX_BUFF_DURATION_MS}. Anything past the cap is clipped. The clipped time sits at
   * the end of the buff, so only the part that would have run before the fight ended counts.
   */
  private onBuffRefresh(event: RefreshBuffEvent) {
    const ts = event.timestamp;
    // Up at pull with no apply seen, or the model fell behind: treat it as nearly expired.
    const remaining = Math.max(0, (this.buffEnd ?? ts) - ts);
    const extended = remaining + SOTR_BUFF_DURATION_MS;
    const capped = Math.min(extended, SOTR_MAX_BUFF_DURATION_MS);
    const lostStart = ts + capped;
    const lost = Math.min(extended - capped, Math.max(0, this.owner.fight.end_time - lostStart));
    if (lost > 0) {
      this.clippedMs += lost;
      this.clippedCasts += 1;
    }
    this.buffEnd = lostStart;
  }

  private onBuffRemove(_event: RemoveBuffEvent) {
    this.buffEnd = undefined;
  }

  trackHits(event: DamageEvent) {
    // Only hits armor can reduce count. 0-damage hits are dodges/parries/misses.
    const amount = event.amount + (event.absorbed || 0);
    if (amount === 0 || !isArmorMitigated(event) || shouldIgnore(this.enemies, event)) {
      return;
    }

    const covered = this.selectedCombatant.hasBuff(SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF.id);
    this.totalHits += 1;
    this.totalDamageTaken += amount;
    if (covered) {
      this.sotrHits += 1;
      this.sotrDamageTaken += amount;
    }

    this.hits.push({
      event,
      covered,
      mitigated: covered ? QualitativePerformance.Good : QualitativePerformance.Fail,
    });
  }

  get unmitigatedHits() {
    return this.totalHits - this.sotrHits;
  }

  /** Share of physical hits that landed without SotR (0 when nothing hit you). */
  get unmitigatedHitRatio() {
    return this.totalHits === 0 ? 0 : this.unmitigatedHits / this.totalHits;
  }

  get coveredHitRatio() {
    return 1 - this.unmitigatedHitRatio;
  }

  get isMythicPlus() {
    return this.contentMode.isMythicPlus;
  }

  get unmitigatedThresholds(): UnmitigatedHitThresholds {
    return this.isMythicPlus ? SOTR_UNMITIGATED_MYTHIC_PLUS : SOTR_UNMITIGATED_RAID;
  }

  get coveragePerformance(): QualitativePerformance {
    const ratio = this.unmitigatedHitRatio;
    const { perfect, good, ok } = this.unmitigatedThresholds;
    if (ratio <= perfect) {
      return QualitativePerformance.Perfect;
    } else if (ratio <= good) {
      return QualitativePerformance.Good;
    } else if (ratio <= ok) {
      return QualitativePerformance.Ok;
    }
    return QualitativePerformance.Fail;
  }

  /** The largest hits taken without SotR, biggest first. */
  get biggestUnmitigatedHits(): SotrTrackedHit[] {
    return this.hits
      .filter((hit) => !hit.covered)
      .sort(
        (a, b) =>
          b.event.amount + (b.event.absorbed || 0) - (a.event.amount + (a.event.absorbed || 0)),
      )
      .slice(0, SOTR_BIGGEST_HITS_SHOWN);
  }

  get uptimeMs() {
    return this.selectedCombatant.getBuffUptime(SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF.id);
  }

  get uptimePercent() {
    return this.uptimeMs / this.owner.fightDuration;
  }

  get uptimes(): Uptime[] {
    return this.selectedCombatant
      .getBuffHistory(SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF.id)
      .map((buff) => ({ start: buff.start, end: buff.end ?? this.owner.fight.end_time }));
  }

  get hitsMitigatedThreshold() {
    const { perfect, good, ok } = this.unmitigatedThresholds;
    return {
      actual: this.coveredHitRatio,
      isLessThan: {
        minor: 1 - perfect,
        average: 1 - good,
        major: 1 - ok,
      },
      style: ThresholdStyle.PERCENTAGE,
    };
  }

  statistic() {
    return (
      <StatisticBox
        position={STATISTIC_ORDER.CORE(10)}
        icon={<SpellIcon spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} />}
        value={`${formatPercentage(this.coveredHitRatio)}%`}
        label="Physical Hits Mitigated"
        tooltip={
          <>
            Shield of the Righteous usage breakdown (direct physical hits only):
            <ul>
              <li>
                You were hit <strong>{this.sotrHits}</strong> times (
                {formatPercentage(this.totalHits > 0 ? this.coveredHitRatio : 0)}%) with your Shield
                of the Righteous buff (<strong>{formatThousands(this.sotrDamageTaken)}</strong>{' '}
                damage).
              </li>
              <li>
                You were hit <strong>{this.unmitigatedHits}</strong> times (
                {formatPercentage(this.unmitigatedHitRatio)}%){' '}
                <strong>
                  <em>without</em>
                </strong>{' '}
                your Shield of the Righteous buff (
                <strong>{formatThousands(this.totalDamageTaken - this.sotrDamageTaken)}</strong>{' '}
                damage).
              </li>
            </ul>
            <strong>{formatPercentage(this.coveredHitRatio)}%</strong> of physical attacks were
            mitigated with Shield of the Righteous.
          </>
        }
      />
    );
  }
}

export default ShieldOfTheRighteous;
