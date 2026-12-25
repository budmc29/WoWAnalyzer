import SPELLS from 'common/SPELLS';
import HIT_TYPES from 'game/HIT_TYPES';
import { HolyPowerTracker } from 'analysis/retail/paladin/shared';
import Analyzer, { SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, {
  ApplyBuffEvent,
  ApplyBuffStackEvent,
  CastEvent,
  DamageEvent,
  EventType,
  HealEvent,
  RefreshBuffEvent,
  RemoveBuffEvent,
  RemoveBuffStackEvent,
  ResourceActor,
} from 'parser/core/Events';
import { Options } from 'parser/core/Module';
import { ThresholdStyle } from 'parser/core/ParseResults';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import ContentMode from '../features/ContentMode';

const OVERHEAL_THRESHOLD = 0.75;

/** A self-cast Word of Glory at or above this health is wasted. */
export const WOG_HIGH_HP_THRESHOLD = 0.7;
/** Dropping below this health with Word of Glory ready is a missed save. */
export const WOG_LOW_HP_THRESHOLD = 0.35;
/** Holy Power needed for a paid Word of Glory. */
export const WOG_HOLY_POWER_COST = 3;
/**
 * A dip only counts as a missed Word of Glory when WoG was castable for at least this long during
 * it. Measured from when WoG became usable (Holy Power or a free proc), not from the start of
 * the dip: nobody can react faster, and a proc just before the healers fix it is not a miss.
 */
export const WOG_LOW_HP_REACTION_MS = 1000;
/** Cast and heal/buff events for the same Word of Glory land within this window. */
const SAME_CAST_WINDOW_MS = 100;

/** Share of Shining Light procs lost (expired or overwritten), raid. Lower is better. */
export const WOG_SHINING_LIGHT_WASTE = { perfect: 0, good: 0.1, ok: 0.25 };
/**
 * Mythic+: stricter. Free heals carry a tank through trash pulls with no tank healer focus, so
 * every lost proc matters more.
 */
export const WOG_SHINING_LIGHT_WASTE_MYTHIC_PLUS = { perfect: 0, good: 0.05, ok: 0.15 };
/** Share of self-cast Word of Glory at high health. Lower is better. Same in raid and M+. */
export const WOG_HIGH_HP_CASTS = { perfect: 0.05, good: 0.15, ok: 0.3 };
/** Number of low-HP moments with Word of Glory ready but unused, raid. Lower is better. */
export const WOG_MISSED_LOW_HP = { perfect: 0, good: 1, ok: 3 };
/** Mythic+: stricter. One healer, many dips: an unused Word of Glory at low HP is a likely death. */
export const WOG_MISSED_LOW_HP_MYTHIC_PLUS = { perfect: 0, good: 0, ok: 2 };

export interface LowerIsBetterThresholds {
  perfect: number;
  good: number;
  ok: number;
}

export function lowerIsBetterPerformance(
  actual: number,
  { perfect, good, ok }: LowerIsBetterThresholds,
): QualitativePerformance {
  if (actual <= perfect) {
    return QualitativePerformance.Perfect;
  } else if (actual <= good) {
    return QualitativePerformance.Good;
  } else if (actual <= ok) {
    return QualitativePerformance.Ok;
  }
  return QualitativePerformance.Fail;
}

export interface WogSelfCast {
  timestamp: number;
  /** Player health (0-1) right before the heal landed. */
  hpBefore: number;
  free: boolean;
}

export interface LowHpMoment {
  start: number;
  end: number;
  /** Lowest health (0-1) during the dip. */
  lowestHp: number;
  /** Word of Glory was castable at some point during the dip. */
  available: boolean;
  /** How it was available the first time we saw it castable. */
  availableVia?: 'free' | 'holyPower';
  /** When Word of Glory first became castable during the dip. */
  availableAt?: number;
  /** Total time (ms) Word of Glory was castable during the dip. */
  availableMs: number;
  /** Longest single unbroken stretch (ms) Word of Glory was castable during the dip. */
  longestAvailableMs: number;
  /** A Word of Glory was cast during the dip. */
  used: boolean;
  /**
   * There was time to react: WoG was castable for at least WOG_LOW_HP_REACTION_MS in one unbroken
   * stretch, or, if it never was, the dip itself lasted that long. Separate short stretches do not
   * add up: none of them gave you time to react.
   */
  reactable: boolean;
}

export default class WordOfGlory extends Analyzer {
  static dependencies = {
    holyPowerTracker: HolyPowerTracker,
    contentMode: ContentMode,
  };

  declare protected holyPowerTracker: HolyPowerTracker;
  declare protected contentMode: ContentMode;

  // Shining Light procs
  slGained = 0;
  slOverwritten = 0;
  /** Shining Light stacks spent on a Word of Glory cast (matched stack loss and cast). */
  slUsed = 0;
  /** Shining Light stacks that fell off without being spent. */
  slExpired = 0;
  private slStacks = 0;
  /** A Shining Light stack loss waiting for its Word of Glory cast. */
  private pendingSlLoss?: { timestamp: number; lost: number };
  /** A Word of Glory cast with Shining Light up, waiting for its stack loss. */
  private pendingSlCast?: { timestamp: number };
  // sotr casts w/ SL up.
  slSotrs = 0;

  castsFree = 0;
  castsPayed = 0;
  // casts that overhealed by enough to be concerning
  castsOverhealed = 0;

  selfCasts: WogSelfCast[] = [];
  lowHpMoments: LowHpMoment[] = [];

  /** The low-HP moment open when the cast or heal landed, credited once the self-cast is confirmed. */
  private pendingCast?: { timestamp: number; free: boolean; moment?: LowHpMoment };
  private pendingSelfHeal?: { timestamp: number; hpBefore: number; moment?: LowHpMoment };
  private currentLowHp?: LowHpMoment;
  /** Start of the current stretch of WoG being castable inside the open dip. */
  private availableFrom?: number;

  constructor(options: Options) {
    super(options);

    this.addEventListener(Events.cast.spell(SPELLS.WORD_OF_GLORY).by(SELECTED_PLAYER), this.cast);
    this.addEventListener(
      Events.cast.spell(SPELLS.SHIELD_OF_THE_RIGHTEOUS).by(SELECTED_PLAYER),
      this.sotrCast,
    );
    this.addEventListener(
      Events.applybuff.spell(SPELLS.SHINING_LIGHT).to(SELECTED_PLAYER),
      this.slGain,
    );
    this.addEventListener(
      Events.applybuffstack.spell(SPELLS.SHINING_LIGHT).to(SELECTED_PLAYER),
      this.slGain,
    );
    this.addEventListener(
      Events.refreshbuff.spell(SPELLS.SHINING_LIGHT).to(SELECTED_PLAYER),
      this.slRefresh,
    );
    this.addEventListener(
      Events.removebuff.spell(SPELLS.SHINING_LIGHT).to(SELECTED_PLAYER),
      this.slRemove,
    );
    this.addEventListener(
      Events.removebuffstack.spell(SPELLS.SHINING_LIGHT).to(SELECTED_PLAYER),
      this.slRemove,
    );
    this.addEventListener(Events.heal.spell(SPELLS.WORD_OF_GLORY).by(SELECTED_PLAYER), this.heal);
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.trackHp);
    this.addEventListener(Events.heal.to(SELECTED_PLAYER), this.trackHp);
    // Word of Glory can become castable (or stop being castable) mid-dip without any HP change:
    // Holy Power gained or spent, or a free proc gained or used.
    this.addEventListener(Events.resourcechange.to(SELECTED_PLAYER), this.onAvailabilityChange);
    this.addEventListener(Events.cast.by(SELECTED_PLAYER), this.onAvailabilityChange);
    this.addEventListener(
      Events.applybuff
        .to(SELECTED_PLAYER)
        .spell([SPELLS.SHINING_LIGHT, SPELLS.DIVINE_PURPOSE_BUFF]),
      this.onAvailabilityChange,
    );
    this.addEventListener(
      Events.removebuff
        .to(SELECTED_PLAYER)
        .spell([SPELLS.SHINING_LIGHT, SPELLS.DIVINE_PURPOSE_BUFF]),
      this.onAvailabilityChange,
    );
    this.addEventListener(Events.death.to(SELECTED_PLAYER), this.closeLowHp);
    this.addEventListener(Events.fightend, this.onFightEnd);
  }

  private onFightEnd(event: { timestamp: number }) {
    this.closeLowHp(event);
    // A loss with no cast after it is an expiry; stacks still up at the end are not counted.
    this.flushSlPending(Infinity);
  }

  private heal(event: HealEvent) {
    const totalHeal = event.amount + (event.overheal || 0) + (event.absorbed || 0);

    if (event.hitType !== HIT_TYPES.CRIT && event.amount / totalHeal < OVERHEAL_THRESHOLD) {
      this.castsOverhealed += 1;
    }

    if (event.targetID !== this.selectedCombatant.id || !event.maxHitPoints) {
      return;
    }
    // Heal hitPoints are after the heal; WoG can also proc without a cast, so pair with a cast.
    const hpBefore = (event.hitPoints - event.amount) / event.maxHitPoints;
    if (this.pendingCast && event.timestamp - this.pendingCast.timestamp <= SAME_CAST_WINDOW_MS) {
      this.recordSelfCast(
        this.pendingCast.timestamp,
        hpBefore,
        this.pendingCast.free,
        this.pendingCast.moment ?? this.currentLowHp,
      );
      this.pendingCast = undefined;
    } else {
      // The heal can arrive before the cast and lift you out of the dip: remember the dip so the
      // cast can credit it once it confirms this was a self-cast.
      this.pendingSelfHeal = { timestamp: event.timestamp, hpBefore, moment: this.currentLowHp };
    }
  }

  private cast(event: CastEvent) {
    // The buff can be removed just before the cast event, so allow a small buffer.
    const slUp = this.selectedCombatant.hasBuff(
      SPELLS.SHINING_LIGHT.id,
      event.timestamp,
      SAME_CAST_WINDOW_MS,
    );
    const free = slUp || this.selectedCombatant.hasBuff(SPELLS.DIVINE_PURPOSE_BUFF.id);
    if (free) {
      this.castsFree += 1;
    } else {
      this.castsPayed += 1;
    }

    // Shining Light is only spent when a stack loss lands with the cast. A Divine Purpose cast
    // with Shining Light up leaves the stacks alone.
    this.flushSlPending(event.timestamp);
    if (this.pendingSlLoss) {
      this.spendSlLoss(this.pendingSlLoss.lost);
      this.pendingSlLoss = undefined;
    } else if (slUp) {
      this.pendingSlCast = { timestamp: event.timestamp };
    }

    if (
      this.pendingSelfHeal &&
      event.timestamp - this.pendingSelfHeal.timestamp <= SAME_CAST_WINDOW_MS
    ) {
      this.recordSelfCast(
        event.timestamp,
        this.pendingSelfHeal.hpBefore,
        free,
        this.pendingSelfHeal.moment ?? this.currentLowHp,
      );
      this.pendingSelfHeal = undefined;
    } else {
      this.pendingCast = { timestamp: event.timestamp, free, moment: this.currentLowHp };
    }
  }

  private recordSelfCast(
    timestamp: number,
    hpBefore: number,
    free: boolean,
    moment: LowHpMoment | undefined,
  ) {
    this.selfCasts.push({ timestamp, hpBefore: Math.min(hpBefore, 1), free });
    // Only a confirmed self-cast answers a low-HP dip; a heal on an ally does not.
    if (moment) {
      moment.used = true;
    }
  }

  /** One stack paid for the cast; any others lost at the same moment expired. */
  private spendSlLoss(lost: number) {
    this.slUsed += 1;
    this.slExpired += Math.max(0, lost - 1);
  }

  /** Settles pending Shining Light losses and casts that are too old to be matched. */
  private flushSlPending(timestamp: number) {
    if (this.pendingSlLoss && timestamp - this.pendingSlLoss.timestamp > SAME_CAST_WINDOW_MS) {
      this.slExpired += this.pendingSlLoss.lost;
      this.pendingSlLoss = undefined;
    }
    if (this.pendingSlCast && timestamp - this.pendingSlCast.timestamp > SAME_CAST_WINDOW_MS) {
      this.pendingSlCast = undefined;
    }
  }

  private sotrCast(_event: CastEvent) {
    if (this.selectedCombatant.hasBuff(SPELLS.SHINING_LIGHT.id)) {
      this.slSotrs += 1;
    }
  }

  private slGain(event: ApplyBuffEvent | ApplyBuffStackEvent) {
    this.slGained += 1;
    this.slStacks = event.type === EventType.ApplyBuffStack ? event.stack : 1;
  }

  /** Shining Light refreshes only when you're already at max stacks: that proc is lost. */
  private slRefresh(_event: RefreshBuffEvent) {
    this.slGained += 1;
    this.slOverwritten += 1;
  }

  private slRemove(event: RemoveBuffEvent | RemoveBuffStackEvent) {
    const remaining = event.type === EventType.RemoveBuffStack ? event.stack : 0;
    // A removebuff takes every remaining stack with it; count at least one.
    const lost = Math.max(1, this.slStacks - remaining);
    this.slStacks = remaining;
    // Stacks still up when the fight ends were not wasted.
    if (event.timestamp >= this.owner.fight.end_time) {
      return;
    }
    this.flushSlPending(event.timestamp);
    if (this.pendingSlCast) {
      this.spendSlLoss(lost);
      this.pendingSlCast = undefined;
      return;
    }
    if (this.pendingSlLoss) {
      // Two losses with no cast between them: the first one expired.
      this.slExpired += this.pendingSlLoss.lost;
    }
    this.pendingSlLoss = { timestamp: event.timestamp, lost };
  }

  /** Player health (0-1) from an event that targets the player, if the event carries it. */
  private playerHp(event: DamageEvent | HealEvent): number | undefined {
    if (!event.maxHitPoints || event.hitPoints === undefined) {
      return undefined;
    }
    const resourcesAreTarget =
      event.resourceActor === ResourceActor.Target || event.sourceID === this.selectedCombatant.id;
    return resourcesAreTarget ? event.hitPoints / event.maxHitPoints : undefined;
  }

  private wogAvailable(): 'free' | 'holyPower' | undefined {
    if (
      this.selectedCombatant.hasBuff(SPELLS.SHINING_LIGHT.id) ||
      this.selectedCombatant.hasBuff(SPELLS.DIVINE_PURPOSE_BUFF.id)
    ) {
      return 'free';
    }
    if (this.holyPowerTracker.current >= WOG_HOLY_POWER_COST) {
      return 'holyPower';
    }
    return undefined;
  }

  private trackHp(event: DamageEvent | HealEvent) {
    const hp = this.playerHp(event);
    if (hp === undefined) {
      return;
    }

    if (hp >= WOG_LOW_HP_THRESHOLD) {
      this.closeLowHp(event);
      return;
    }
    if (hp <= 0) {
      return;
    }

    if (!this.currentLowHp) {
      this.currentLowHp = {
        start: event.timestamp,
        end: event.timestamp,
        lowestHp: hp,
        available: false,
        availableMs: 0,
        longestAvailableMs: 0,
        used: false,
        reactable: false,
      };
    }
    const moment = this.currentLowHp;
    moment.end = event.timestamp;
    moment.lowestHp = Math.min(moment.lowestHp, hp);
    this.updateAvailability(event.timestamp);
  }

  private onAvailabilityChange(event: { timestamp: number }) {
    this.updateAvailability(event.timestamp);
  }

  /** Opens or closes a stretch of WoG being castable inside the open dip. */
  private updateAvailability(timestamp: number) {
    const moment = this.currentLowHp;
    if (!moment) {
      return;
    }
    const via = this.wogAvailable();
    if (via) {
      if (!moment.available) {
        moment.available = true;
        moment.availableVia = via;
        moment.availableAt = timestamp;
      }
      this.availableFrom ??= timestamp;
    } else if (this.availableFrom !== undefined) {
      this.closeAvailableStretch(moment, timestamp);
    }
  }

  /** Ends the current castable stretch at `end`, adding it to the total and the longest. */
  private closeAvailableStretch(moment: LowHpMoment, end: number) {
    if (this.availableFrom === undefined) {
      return;
    }
    const stretch = end - this.availableFrom;
    moment.availableMs += stretch;
    moment.longestAvailableMs = Math.max(moment.longestAvailableMs, stretch);
    this.availableFrom = undefined;
  }

  private closeLowHp(event: { timestamp: number }) {
    const moment = this.currentLowHp;
    if (!moment) {
      return;
    }
    moment.end = event.timestamp;
    this.closeAvailableStretch(moment, moment.end);
    moment.reactable = moment.available
      ? moment.longestAvailableMs >= WOG_LOW_HP_REACTION_MS
      : moment.end - moment.start >= WOG_LOW_HP_REACTION_MS;
    this.lowHpMoments.push(moment);
    this.currentLowHp = undefined;
  }

  get totalCasts() {
    return this.castsFree + this.castsPayed;
  }

  get slWasted() {
    return this.slOverwritten + this.slExpired;
  }

  get slWastedRatio() {
    return this.slGained === 0 ? 0 : Math.min(1, this.slWasted / this.slGained);
  }

  get slWasteThresholds(): LowerIsBetterThresholds {
    return this.contentMode.isMythicPlus
      ? WOG_SHINING_LIGHT_WASTE_MYTHIC_PLUS
      : WOG_SHINING_LIGHT_WASTE;
  }

  get slPerformance() {
    return lowerIsBetterPerformance(this.slWastedRatio, this.slWasteThresholds);
  }

  get highHpSelfCasts() {
    return this.selfCasts.filter((cast) => cast.hpBefore >= WOG_HIGH_HP_THRESHOLD);
  }

  get highHpRatio() {
    return this.selfCasts.length === 0 ? 0 : this.highHpSelfCasts.length / this.selfCasts.length;
  }

  get highHpPerformance() {
    return lowerIsBetterPerformance(this.highHpRatio, WOG_HIGH_HP_CASTS);
  }

  /** Reactable low-HP moments where WoG was ready but not pressed. */
  get missedLowHpMoments() {
    return this.lowHpMoments.filter(
      (moment) => moment.reactable && moment.available && !moment.used,
    );
  }

  /** Low-HP moments you answered with a self-cast WoG. With the missed ones, every chance you had. */
  get answeredLowHpMoments() {
    return this.lowHpMoments.filter((moment) => moment.used);
  }

  get missedLowHpThresholds(): LowerIsBetterThresholds {
    return this.contentMode.isMythicPlus ? WOG_MISSED_LOW_HP_MYTHIC_PLUS : WOG_MISSED_LOW_HP;
  }

  get missedLowHpPerformance() {
    return lowerIsBetterPerformance(this.missedLowHpMoments.length, this.missedLowHpThresholds);
  }

  get isMythicPlus() {
    return this.contentMode.isMythicPlus;
  }

  /** Word of Glory casts per minute of fight time. */
  get castsPerMinute() {
    const minutes = this.owner.fightDuration / 60000;
    return minutes > 0 ? this.totalCasts / minutes : 0;
  }

  get overhealSuggestion() {
    return {
      actual: this.totalCasts === 0 ? 0 : this.castsOverhealed / this.totalCasts,
      isGreaterThan: {
        minor: 0.1,
        average: 0.15,
        major: 0.2,
      },
      style: ThresholdStyle.PERCENTAGE,
    };
  }

  get wastedSlSuggestion() {
    return {
      actual: this.slWasted,
      isGreaterThan: {
        minor: 1,
        average: 3,
        major: 4,
      },
      style: ThresholdStyle.NUMBER,
    };
  }
}
