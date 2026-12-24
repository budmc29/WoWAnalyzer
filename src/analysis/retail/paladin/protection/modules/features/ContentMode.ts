import { isMythicPlus } from 'common/isMythicPlus';
import MAGIC_SCHOOLS from 'game/MAGIC_SCHOOLS';
import Analyzer, { Options } from 'parser/core/Analyzer';
import type { BenchmarkContext } from 'analysis/retail/paladin/protection/benchmarks';

/**
 * Raid or Mythic+? The single place the Survive coach reads the content type from.
 *
 * Guide `info` has no fight, and `isMythicPlus` needs one, so the Guide reads the mode from this
 * analyzer (which has `this.owner.fight`) instead.
 */
export default class ContentMode extends Analyzer {
  readonly isMythicPlus: boolean;
  /**
   * Boss tank-hit spell ids from the encounter's `softMitigationChecks` (physical and magical).
   * Empty in M+ and on bosses that define none.
   */
  readonly knownTankHitIds: ReadonlySet<number>;
  private readonly physicalTankHitIds: ReadonlySet<number>;
  private readonly magicalTankHitIds: ReadonlySet<number>;

  constructor(options: Options) {
    super(options);
    this.isMythicPlus = isMythicPlus(this.owner.fight);
    const checks = this.isMythicPlus ? undefined : this.owner.boss?.fight.softMitigationChecks;
    this.physicalTankHitIds = new Set(checks?.physical ?? []);
    this.magicalTankHitIds = new Set(checks?.magical ?? []);
    this.knownTankHitIds = new Set([...this.physicalTankHitIds, ...this.magicalTankHitIds]);
  }

  get isRaid() {
    return !this.isMythicPlus;
  }

  /** Short label for tip text. */
  get label(): 'Mythic+' | 'raid' {
    return this.isMythicPlus ? 'Mythic+' : 'raid';
  }

  /** Which top-10 benchmark set to compare against. */
  get benchmarkContext(): BenchmarkContext {
    return this.isMythicPlus ? 'mplus' : 'raid';
  }

  /**
   * Same rule as the core MitigationCheck: a physical-school hit must be on the physical list,
   * any other school on the magical list.
   */
  isKnownTankHit(spellId: number, school: number) {
    return school === MAGIC_SCHOOLS.ids.PHYSICAL
      ? this.physicalTankHitIds.has(spellId)
      : this.magicalTankHitIds.has(spellId);
  }
}
