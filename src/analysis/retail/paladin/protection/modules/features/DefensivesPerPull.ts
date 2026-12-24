import SPELLS from 'common/SPELLS/paladin';
import TALENTS from 'common/TALENTS/paladin';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { CastEvent, DamageEvent } from 'parser/core/Events';
import { WCLDungeonPull } from 'parser/core/Fight';
import ContentMode from './ContentMode';
import SpellUsable from './SpellUsable';

/** A trash pull with at least this many enemies is a "big pull". Boss pulls are always big. */
export const BIG_PULL_MIN_ENEMIES = 5;

export type MajorDefensiveKey = 'ad' | 'goak' | 'sentinel';

/** Cast ids per major defensive (GoAK and Sentinel have more than one cast id). */
const CAST_IDS: Record<MajorDefensiveKey, number[]> = {
  ad: [TALENTS.ARDENT_DEFENDER_TALENT.id],
  goak: [TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT.id, SPELLS.GUARDIAN_OF_ANCIENT_KINGS_QUEEN.id],
  sentinel: [TALENTS.SENTINEL_TALENT.id, SPELLS.SENTINEL.id],
};

/** The id each defensive's `Abilities` entry (and so `SpellUsable`) is keyed on. */
const COOLDOWN_IDS: Record<MajorDefensiveKey, number> = {
  ad: TALENTS.ARDENT_DEFENDER_TALENT.id,
  goak: TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT.id,
  sentinel: SPELLS.SENTINEL.id,
};

/**
 * Major defensive buffs that count as covering a pull when they are already up at its first
 * damaging hit (for example Ardent Defender pressed just before the pull timer ran out).
 */
const MAJOR_BUFF_IDS: number[] = [
  TALENTS.ARDENT_DEFENDER_TALENT.id,
  SPELLS.GUARDIAN_OF_ANCIENT_KINGS.id,
  SPELLS.GUARDIAN_OF_ANCIENT_KINGS_QUEEN.id,
  SPELLS.SENTINEL.id,
  SPELLS.DIVINE_SHIELD.id,
];

export interface PullDefensives {
  id: number;
  name: string;
  start: number;
  end: number;
  isBoss: boolean;
  /** Approximate enemy count, from the pull's NPC instance ranges. Undefined when WCL gave none. */
  enemies?: number;
  isBig: boolean;
  casts: Record<MajorDefensiveKey, number>;
  totalCasts: number;
  /** A major defensive was off cooldown when you first took damage in this pull. */
  readyAtStart?: boolean;
  /**
   * A major defensive buff was already up when you first took damage in this pull, even if it
   * was cast before the pull started (and so is not in `casts`).
   */
  coveredAtStart?: boolean;
  /** You took damage during this pull. */
  tookDamage: boolean;
  /**
   * Divine Shield was cast during this pull. Not one of the displayed defensives, but an immunity
   * covers the pull, so it suppresses the missed-defensive flag.
   */
  divineShieldUsed: boolean;
}

function enemyCount(pull: WCLDungeonPull): number | undefined {
  if (!pull.enemyNPCs || pull.enemyNPCs.length === 0) {
    return undefined;
  }
  // Instance ids for the same NPC are numbered 1..n within a report, so the range size is a
  // good approximation of how many of that NPC were in the pull.
  return pull.enemyNPCs.reduce(
    (sum, npc) => sum + Math.max(1, npc.maximumInstanceID - npc.minimumInstanceID + 1),
    0,
  );
}

/**
 * Ardent Defender, Guardian of Ancient Kings and Sentinel casts per minute (raid and M+) and, in
 * Mythic+, per dungeon pull, using the pull list WCL attaches to the fight (`fight.dungeonPulls`).
 * Flags big pulls with no major defensive pressed and none already up at the first hit. When an M+ log has no pull list, the Guide
 * falls back to casts per minute.
 */
export default class DefensivesPerPull extends Analyzer {
  static dependencies = {
    contentMode: ContentMode,
    spellUsable: SpellUsable,
  };

  declare protected contentMode: ContentMode;
  declare protected spellUsable: SpellUsable;

  readonly tracked: MajorDefensiveKey[];
  pulls: PullDefensives[] = [];
  /** Total casts per defensive over the whole selection, for the per-minute fallback. */
  totals: Record<MajorDefensiveKey, number> = { ad: 0, goak: 0, sentinel: 0 };

  private readonly castIdToKey = new Map<number, MajorDefensiveKey>();

  constructor(options: Options) {
    super(options);
    const combatant = this.selectedCombatant;
    this.tracked = (
      [
        ['ad', TALENTS.ARDENT_DEFENDER_TALENT],
        ['goak', TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT],
        ['sentinel', TALENTS.SENTINEL_TALENT],
      ] as const
    )
      .filter(([, talent]) => combatant.hasTalent(talent))
      .map(([key]) => key);
    this.active = this.tracked.length > 0;
    if (!this.active) {
      return;
    }
    this.tracked.forEach((key) => CAST_IDS[key].forEach((id) => this.castIdToKey.set(id, key)));
    this.addEventListener(Events.cast.by(SELECTED_PLAYER), this.onCast);
    if (!this.contentMode.isMythicPlus) {
      return;
    }

    const { start_time, end_time } = this.owner.fight;
    this.pulls = (this.owner.fight.dungeonPulls ?? [])
      .filter((pull) => pull.end_time > start_time && pull.start_time < end_time)
      .map((pull) => {
        const enemies = enemyCount(pull);
        const isBoss = pull.boss !== 0;
        return {
          id: pull.id,
          name: pull.name,
          start: Math.max(pull.start_time, start_time),
          end: Math.min(pull.end_time, end_time),
          isBoss,
          enemies,
          isBig: isBoss || (enemies ?? 0) >= BIG_PULL_MIN_ENEMIES,
          casts: { ad: 0, goak: 0, sentinel: 0 },
          totalCasts: 0,
          tookDamage: false,
          divineShieldUsed: false,
        };
      });

    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.onDamage);
  }

  private pullAt(timestamp: number): PullDefensives | undefined {
    return this.pulls.find((pull) => timestamp >= pull.start && timestamp <= pull.end);
  }

  private onCast(event: CastEvent) {
    if (event.ability.guid === SPELLS.DIVINE_SHIELD.id) {
      const pull = this.pullAt(event.timestamp);
      if (pull) {
        pull.divineShieldUsed = true;
      }
      return;
    }
    const key = this.castIdToKey.get(event.ability.guid);
    if (!key) {
      return;
    }
    this.totals[key] += 1;
    const pull = this.pullAt(event.timestamp);
    if (pull) {
      pull.casts[key] += 1;
      pull.totalCasts += 1;
    }
  }

  private onDamage(event: DamageEvent) {
    // Skip friendly and environmental damage (sourceID -1), and hits that did nothing (parries,
    // dodges, immunes). A fully absorbed hit still counts.
    if (event.sourceIsFriendly || event.sourceID === -1) {
      return;
    }
    if (event.amount + (event.absorbed || 0) <= 0) {
      return;
    }
    const pull = this.pullAt(event.timestamp);
    if (!pull || pull.tookDamage) {
      return;
    }
    pull.tookDamage = true;
    pull.readyAtStart = this.tracked.some((key) => this.spellUsable.isAvailable(COOLDOWN_IDS[key]));
    pull.coveredAtStart = MAJOR_BUFF_IDS.some((id) =>
      this.selectedCombatant.hasBuff(id, event.timestamp),
    );
  }

  get isMythicPlus() {
    return this.contentMode.isMythicPlus;
  }

  get hasPulls() {
    return this.pulls.length > 0;
  }

  get bigPulls() {
    return this.pulls.filter((pull) => pull.isBig);
  }

  /**
   * Big pulls where you took damage, had a major defensive ready, were not already covered by a
   * major defensive buff at the first hit, and pressed none (nor Divine Shield) during the pull.
   */
  get bigPullsWithoutDefensive() {
    return this.bigPulls.filter(
      (pull) =>
        pull.tookDamage &&
        pull.readyAtStart &&
        !pull.coveredAtStart &&
        pull.totalCasts === 0 &&
        !pull.divineShieldUsed,
    );
  }

  /** Casts per minute of the selection, per defensive. */
  castsPerMinute(key: MajorDefensiveKey) {
    const minutes = this.owner.fightDuration / 60000;
    return minutes > 0 ? this.totals[key] / minutes : 0;
  }
}
