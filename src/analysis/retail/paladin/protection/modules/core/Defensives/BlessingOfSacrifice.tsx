import { formatPercentage } from 'common/format';
import TALENTS from 'common/TALENTS/paladin';
import { SpellLink } from 'interface';
import {
  absoluteMitigation,
  buff,
  MajorDefensiveBuff,
} from 'interface/guide/components/MajorDefensives/MajorDefensiveAnalyzer';
import MajorDefensiveStatistic from 'interface/MajorDefensiveStatistic';
import { Options } from 'parser/core/Analyzer';
import Events, { DamageEvent } from 'parser/core/Events';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import { ReactNode } from 'react';

/**
 * Blessing of Sacrifice (6940) splits 30% of the damage the target takes to the paladin for 12
 * sec (Wowhead spell data, effect "Split Damage %" = 30, checked 24 Dec 2026).
 *
 * Mitigation is credited per damage event to the buffed ally: the damage they took is the 70%
 * left after the split, so the redirected share is `absoluteMitigation(event, 0.3)`. That is the
 * damage the ally did not take (and that you took instead).
 */
export const BLESSING_OF_SACRIFICE_SPLIT = 0.3;

export default class BlessingOfSacrifice extends MajorDefensiveBuff {
  constructor(options: Options) {
    super(
      TALENTS.BLESSING_OF_SACRIFICE_TALENT,
      buff(TALENTS.BLESSING_OF_SACRIFICE_TALENT),
      options,
    );
    this.active = this.selectedCombatant.hasTalent(TALENTS.BLESSING_OF_SACRIFICE_TALENT);
    this.addEventListener(Events.damage, this.recordDamage);
  }

  private recordDamage(event: DamageEvent) {
    if (
      event.targetID === this.selectedCombatant.id ||
      event.sourceIsFriendly ||
      !this.defensiveActive(event)
    ) {
      return;
    }
    this.recordMitigation({
      event,
      mitigatedAmount: absoluteMitigation(event, BLESSING_OF_SACRIFICE_SPLIT),
    });
  }

  description(): ReactNode {
    return (
      <p>
        <SpellLink spell={TALENTS.BLESSING_OF_SACRIFICE_TALENT} /> moves{' '}
        {formatPercentage(BLESSING_OF_SACRIFICE_SPLIT, 0)}% of the damage an ally takes onto you for
        12 seconds. The amount shown is the damage redirected away from the ally. Use it on a healer
        or damage dealer about to take a big hit, while you have a defensive up yourself.
      </p>
    );
  }

  statistic(): ReactNode {
    return <MajorDefensiveStatistic analyzer={this} category={STATISTIC_CATEGORY.GENERAL} />;
  }
}
