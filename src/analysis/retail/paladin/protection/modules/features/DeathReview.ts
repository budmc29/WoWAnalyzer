import SPELLS from 'common/SPELLS/paladin';
import TALENTS from 'common/TALENTS/paladin';
import { Talent } from 'common/TALENTS/types';
import MAGIC_SCHOOLS from 'game/MAGIC_SCHOOLS';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, {
  AnyEvent,
  DamageEvent,
  DeathEvent,
  EventType,
  ResurrectEvent,
} from 'parser/core/Events';
import Abilities from 'parser/core/modules/Abilities';
import DEFENSIVE_BUFFS from 'parser/shared/modules/DEFENSIVE_BUFFS';
import DeathRecapTracker from 'parser/shared/modules/DeathRecapTracker';
import SpellUsable from 'parser/shared/modules/SpellUsable';
import { HolyPowerTracker } from 'analysis/retail/paladin/shared';
import { getLayOnHandsSpell } from 'analysis/retail/paladin/shared/constants';
import ContentMode from './ContentMode';

/** How far back from the death we look at damage taken. */
export const DEATH_WINDOW_MS = 5000;
/** A single hit (after mitigation) at or above this share of max HP is a mechanic death. */
export const MECHANIC_HIT_FRACTION_OF_MAX_HP = 1;
/** Damage in the window at or above this share of max HP counts as "big damage". */
export const BIG_DAMAGE_FRACTION_OF_MAX_HP = 1;
/** Blessing of Spellwarding only counts as "ready" when at least this share of the damage was magic. */
export const SPELLWARDING_MIN_MAGIC_SHARE = 0.5;
/** Holy Power needed for a paid Word of Glory. */
export const WOG_HOLY_POWER_COST = 3;
/** How many abilities to list per death. */
export const TOP_ABILITIES = 3;

/** Forbearance (25771) blocks Divine Shield, Lay on Hands and Blessing of Spellwarding. */
const FORBEARANCE_ID = 25771;

export type DeathVerdict = 'avoidable' | 'unlucky' | 'mechanic';

export interface DeathAbilityDamage {
  spellId: number;
  name: string;
  amount: number;
}

export interface DeathReviewEntry {
  timestamp: number;
  /** ms since the fight started */
  fightTime: number;
  maxHitPoints: number;
  totalDamage: number;
  physicalDamage: number;
  magicDamage: number;
  topAbilities: DeathAbilityDamage[];
  biggestHit?: DamageEvent;
  instakill: boolean;
  /** Spell ids of your own defensive buffs that were up */
  activeDefensives: number[];
  /** Spell ids of external defensive buffs from others that were up */
  activeExternals: number[];
  /** Spell ids of major defensives that were off cooldown and usable */
  readyDefensives: number[];
  sotrActive: boolean;
  wogAvailable: boolean;
  verdict: DeathVerdict;
  explanation: string;
}

interface Snapshot {
  timestamp: number;
  activeDefensives: number[];
  activeExternals: number[];
  readyDefensives: number[];
  forbearance: boolean;
  sotrActive: boolean;
  wogAvailable: boolean;
  maxHitPoints: number;
}

/** Own defensive buffs worth calling out. GoAK has a second id when Queens replaces it. */
const OWN_DEFENSIVE_BUFFS: number[] = [
  TALENTS.ARDENT_DEFENDER_TALENT.id,
  SPELLS.GUARDIAN_OF_ANCIENT_KINGS.id,
  SPELLS.GUARDIAN_OF_ANCIENT_KINGS_QUEEN.id,
  SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF.id,
  SPELLS.SENTINEL.id,
  SPELLS.DIVINE_SHIELD.id,
  TALENTS.BLESSING_OF_SPELLWARDING_TALENT.id,
  SPELLS.HOLY_BULWARK_BUFF.id,
];

/** Major defensives we check for "ready at death". */
const MAJOR_DEFENSIVES: {
  id: number;
  /** Talent that grants it; undefined for baseline spells */
  talent?: Talent;
  usesForbearance: boolean;
  magicOnly: boolean;
}[] = [
  {
    id: TALENTS.ARDENT_DEFENDER_TALENT.id,
    talent: TALENTS.ARDENT_DEFENDER_TALENT,
    usesForbearance: false,
    magicOnly: false,
  },
  {
    id: TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT.id,
    talent: TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT,
    usesForbearance: false,
    magicOnly: false,
  },
  {
    id: TALENTS.SENTINEL_TALENT.id,
    talent: TALENTS.SENTINEL_TALENT,
    usesForbearance: false,
    magicOnly: false,
  },
  { id: SPELLS.DIVINE_SHIELD.id, usesForbearance: true, magicOnly: false },
  {
    id: TALENTS.LAY_ON_HANDS_TALENT.id,
    talent: TALENTS.LAY_ON_HANDS_TALENT,
    usesForbearance: true,
    magicOnly: false,
  },
  {
    id: TALENTS.BLESSING_OF_SPELLWARDING_TALENT.id,
    talent: TALENTS.BLESSING_OF_SPELLWARDING_TALENT,
    usesForbearance: true,
    magicOnly: true,
  },
];

/**
 * Death review (B5). For each death of the selected player: the damage taken in the last
 * {@link DEATH_WINDOW_MS}, which defensives were up, which major defensives and Word of Glory
 * were ready, and a verdict.
 *
 * Damage history is read from the core {@link DeathRecapTracker}, limited to the current life (after
 * the previous death or resurrect) as well as the recap window. Buffs and cooldowns are
 * snapshotted on every hit taken and at an instant-kill event. For an instant kill the snapshot
 * at the instakill is used. Otherwise the killing-blow snapshot is used when it falls in the
 * current life and the {@link DEATH_WINDOW_MS} recap window (buffs are removed around the death
 * event, so reading them at the death itself is less reliable); failing that, state is read at
 * the death. Snapshots are cleared after each death.
 */
class DeathReview extends Analyzer {
  static dependencies = {
    deathRecapTracker: DeathRecapTracker,
    spellUsable: SpellUsable,
    abilities: Abilities,
    holyPowerTracker: HolyPowerTracker,
    contentMode: ContentMode,
  };

  declare protected deathRecapTracker: DeathRecapTracker;
  declare protected spellUsable: SpellUsable;
  declare protected abilities: Abilities;
  declare protected holyPowerTracker: HolyPowerTracker;
  declare protected contentMode: ContentMode;

  deaths: DeathReviewEntry[] = [];
  /** Snapshot at the last hit taken in the current life. */
  private lastSnapshot: Snapshot | null = null;
  /** Snapshot at the last instant-kill event in the current life. */
  private instakillSnapshot: Snapshot | null = null;
  private lastInstakillTimestamp = -Infinity;
  /** Start of the current life: the previous death or resurrect. Earlier hits never count. */
  private lifeStart = -Infinity;
  /** Max HP persists across deaths, so instakill and death snapshots can fall back to it. */
  private lastMaxHitPoints = 0;
  private readonly trackedMajors: typeof MAJOR_DEFENSIVES;

  constructor(options: Options) {
    super(options);
    // With Empyreal Ward, Lay on Hands is cast (and goes on cooldown) as a different spell id.
    const layOnHandsId = getLayOnHandsSpell(this.selectedCombatant).id;
    this.trackedMajors = MAJOR_DEFENSIVES.map((major) =>
      major.id === TALENTS.LAY_ON_HANDS_TALENT.id ? { ...major, id: layOnHandsId } : major,
    ).filter(
      ({ id, talent }) =>
        this.abilities.getAbility(id) !== undefined &&
        (!talent || this.selectedCombatant.hasTalent(talent)),
    );
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.onDamage);
    this.addEventListener(Events.instakill.to(SELECTED_PLAYER), this.onInstakill);
    this.addEventListener(Events.death.to(SELECTED_PLAYER), this.onDeath);
    this.addEventListener(Events.resurrect.to(SELECTED_PLAYER), this.onResurrect);
  }

  private takeSnapshot(timestamp: number, maxHitPoints: number): Snapshot {
    const playerId = this.selectedCombatant.id;
    const activeDefensives = OWN_DEFENSIVE_BUFFS.filter((id) => this.selectedCombatant.hasBuff(id));
    const activeExternals = DEFENSIVE_BUFFS.map(({ spell }) => spell).filter((id) => {
      const buff = this.selectedCombatant.getBuff(id);
      return buff !== undefined && buff.sourceID !== playerId;
    });
    const forbearance = this.selectedCombatant.hasBuff(FORBEARANCE_ID);
    const readyDefensives = this.trackedMajors
      .filter(({ id, usesForbearance }) => {
        if (usesForbearance && forbearance) {
          return false;
        }
        if (this.selectedCombatant.hasBuff(id)) {
          return false;
        }
        return this.spellUsable.isAvailable(id);
      })
      .map(({ id }) => id);
    const wogAvailable =
      this.selectedCombatant.hasBuff(SPELLS.SHINING_LIGHT.id) ||
      this.selectedCombatant.hasBuff(SPELLS.DIVINE_PURPOSE_BUFF.id) ||
      this.holyPowerTracker.current >= WOG_HOLY_POWER_COST;
    return {
      timestamp,
      activeDefensives,
      activeExternals,
      readyDefensives,
      forbearance,
      sotrActive: this.selectedCombatant.hasBuff(SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF.id),
      wogAvailable,
      maxHitPoints,
    };
  }

  private onDamage(event: DamageEvent) {
    if (event.maxHitPoints) {
      this.lastMaxHitPoints = event.maxHitPoints;
    }
    this.lastSnapshot = this.takeSnapshot(event.timestamp, this.lastMaxHitPoints);
  }

  private onInstakill(event: AnyEvent) {
    this.lastInstakillTimestamp = event.timestamp;
    this.instakillSnapshot = this.takeSnapshot(event.timestamp, this.lastMaxHitPoints);
  }

  /** Forget everything from the life that just ended. */
  private startNewLife(timestamp: number) {
    this.lifeStart = timestamp;
    this.lastSnapshot = null;
    this.instakillSnapshot = null;
    this.lastInstakillTimestamp = -Infinity;
  }

  private onResurrect(event: ResurrectEvent) {
    this.startNewLife(event.timestamp);
  }

  private onDeath(event: DeathEvent) {
    if (event.timestamp <= this.owner.fight.start_time) {
      this.startNewLife(event.timestamp);
      return;
    }
    // Only this life's hits: a hit that killed you in a previous life must not count again.
    const windowStart = Math.max(event.timestamp - DEATH_WINDOW_MS, this.lifeStart);
    const hits = (this.deathRecapTracker.events as Array<{ type: string; timestamp: number }>)
      .filter(
        (e) =>
          e.type === EventType.Damage &&
          e.timestamp > this.lifeStart &&
          e.timestamp >= windowStart &&
          e.timestamp <= event.timestamp,
      )
      .map((e) => e as unknown as DamageEvent);

    const instakill = event.timestamp - this.lastInstakillTimestamp < 100;
    const recentHit =
      this.lastSnapshot && this.lastSnapshot.timestamp >= windowStart ? this.lastSnapshot : null;
    const snapshot =
      (instakill ? this.instakillSnapshot : null) ??
      recentHit ??
      this.takeSnapshot(event.timestamp, hits.at(-1)?.maxHitPoints ?? this.lastMaxHitPoints);
    // Nothing carries into the next life.
    this.startNewLife(event.timestamp);
    const maxHitPoints = snapshot.maxHitPoints || hits.at(-1)?.maxHitPoints || 0;

    let totalDamage = 0;
    let physicalDamage = 0;
    let biggestHit: DamageEvent | undefined;
    const byAbility = new Map<number, DeathAbilityDamage>();
    hits.forEach((hit) => {
      const amount = hit.amount;
      totalDamage += amount;
      if (hit.ability.type === MAGIC_SCHOOLS.ids.PHYSICAL) {
        physicalDamage += amount;
      }
      if (!biggestHit || amount > biggestHit.amount) {
        biggestHit = hit;
      }
      const entry = byAbility.get(hit.ability.guid) ?? {
        spellId: hit.ability.guid,
        name: hit.ability.name,
        amount: 0,
      };
      entry.amount += amount;
      byAbility.set(hit.ability.guid, entry);
    });
    const magicDamage = totalDamage - physicalDamage;
    const topAbilities = [...byAbility.values()]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, TOP_ABILITIES);

    const magicShare = totalDamage > 0 ? magicDamage / totalDamage : 0;
    const readyDefensives = snapshot.readyDefensives.filter(
      (id) =>
        !this.trackedMajors.find((m) => m.id === id)?.magicOnly ||
        magicShare >= SPELLWARDING_MIN_MAGIC_SHARE,
    );

    const entry: DeathReviewEntry = {
      timestamp: event.timestamp,
      fightTime: event.timestamp - this.owner.fight.start_time,
      maxHitPoints,
      totalDamage,
      physicalDamage,
      magicDamage,
      topAbilities,
      biggestHit,
      instakill,
      activeDefensives: snapshot.activeDefensives,
      activeExternals: snapshot.activeExternals,
      readyDefensives,
      sotrActive: snapshot.sotrActive,
      wogAvailable: snapshot.wogAvailable,
      verdict: 'unlucky',
      explanation: '',
    };
    const { verdict, explanation } = this.judge(entry);
    entry.verdict = verdict;
    entry.explanation = explanation;
    this.deaths.push(entry);
  }

  get isMythicPlus() {
    return this.contentMode.isMythicPlus;
  }

  private spellName(id: number): string {
    return SPELL_NAMES[id] ?? `spell ${id}`;
  }

  private judge(d: DeathReviewEntry): { verdict: DeathVerdict; explanation: string } {
    const pct = (n: number) => (d.maxHitPoints > 0 ? Math.round((n / d.maxHitPoints) * 100) : 0);
    if (d.instakill) {
      return {
        verdict: 'mechanic',
        explanation: 'An instant-kill mechanic killed you. No defensive saves you from this.',
      };
    }
    if (
      d.biggestHit &&
      d.maxHitPoints > 0 &&
      d.biggestHit.amount >= d.maxHitPoints * MECHANIC_HIT_FRACTION_OF_MAX_HP
    ) {
      return {
        verdict: 'mechanic',
        explanation: `One ${d.biggestHit.ability.name} hit for ${pct(d.biggestHit.amount)}% of your max HP after mitigation. That is a mechanic: immune it, soak it with a cooldown stack planned in advance, or let a co-tank take it.`,
      };
    }
    const ready = d.readyDefensives.map((id) => this.spellName(id));
    const anyActive = d.activeDefensives.length > 0 || d.activeExternals.length > 0;
    if (!d.sotrActive && (ready.length > 0 || d.wogAvailable)) {
      const options = [...ready, ...(d.wogAvailable ? ['Word of Glory'] : [])];
      return {
        verdict: 'avoidable',
        explanation: `Shield of the Righteous was down while ${joinList(options)} ${options.length > 1 ? 'were' : 'was'} ready. Keep SotR up and press a defensive before you drop low.`,
      };
    }
    if (!anyActive && d.totalDamage >= d.maxHitPoints * BIG_DAMAGE_FRACTION_OF_MAX_HP) {
      return {
        verdict: 'avoidable',
        explanation: `You took ${pct(d.totalDamage)}% of your max HP in ${DEATH_WINDOW_MS / 1000}s with no defensive up.`,
      };
    }
    if (ready.length > 0) {
      return {
        verdict: 'avoidable',
        explanation: `Shield of the Righteous was up, but ${joinList(ready)} ${ready.length > 1 ? 'were' : 'was'} still ready. Use it before the damage lands, not after.`,
      };
    }
    if (d.wogAvailable) {
      return {
        verdict: 'avoidable',
        explanation:
          'Your major defensives were spent, but a Word of Glory was available and not used.',
      };
    }
    return {
      verdict: 'unlucky',
      explanation: `Everything was on cooldown or already active and you still took ${pct(d.totalDamage)}% of your max HP in ${DEATH_WINDOW_MS / 1000}s. ${
        this.contentMode.isMythicPlus
          ? 'Kite or line of sight the pack until a defensive is back, or pull smaller when your cooldowns are down.'
          : 'Ask for an external or plan cooldowns around this spike.'
      }`,
    };
  }
}

/** Fallback names for spells that may not be in Abilities. */
const SPELL_NAMES: Record<number, string> = {
  [TALENTS.ARDENT_DEFENDER_TALENT.id]: TALENTS.ARDENT_DEFENDER_TALENT.name,
  [TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT.id]: TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT.name,
  [TALENTS.SENTINEL_TALENT.id]: TALENTS.SENTINEL_TALENT.name,
  [SPELLS.DIVINE_SHIELD.id]: SPELLS.DIVINE_SHIELD.name,
  [TALENTS.LAY_ON_HANDS_TALENT.id]: TALENTS.LAY_ON_HANDS_TALENT.name,
  [SPELLS.LAY_ON_HANDS_EMPYREAL_WARD.id]: SPELLS.LAY_ON_HANDS_EMPYREAL_WARD.name,
  [TALENTS.BLESSING_OF_SPELLWARDING_TALENT.id]: TALENTS.BLESSING_OF_SPELLWARDING_TALENT.name,
};

function joinList(items: string[]): string {
  if (items.length <= 1) {
    return items.join('');
  }
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export default DeathReview;
