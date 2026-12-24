import { isMythicPlus } from 'common/isMythicPlus';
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

  constructor(options: Options) {
    super(options);
    this.isMythicPlus = isMythicPlus(this.owner.fight);
    const checks = this.isMythicPlus ? undefined : this.owner.boss?.fight.softMitigationChecks;
    this.knownTankHitIds = new Set([...(checks?.physical ?? []), ...(checks?.magical ?? [])]);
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

  isKnownTankHit(spellId: number) {
    return this.knownTankHitIds.has(spellId);
  }
}
