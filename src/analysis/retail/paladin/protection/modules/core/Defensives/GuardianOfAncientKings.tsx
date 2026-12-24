import { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { DamageEvent } from 'parser/core/Events';

import { SpellLink } from 'interface';
import { ReactNode } from 'react';
import {
  buff,
  MajorDefensiveBuff,
  absoluteMitigation,
} from 'interface/guide/components/MajorDefensives/MajorDefensiveAnalyzer';
import MajorDefensiveStatistic from 'interface/MajorDefensiveStatistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import TALENTS from 'common/TALENTS/paladin';

/**
 * Glyph of the Queen gives Guardian of Ancient Kings a different spell id (212641) for both the
 * cast and the buff. The glyph has no talent to check, and the `GuardianOfAncientQueens`
 * normalizer rewrites every 212641 event to the talent id (86659) before analyzers run, so the
 * Queen id never reaches this module. Tracking the talent id therefore covers both variants; the
 * old per-variant lookup read normalized events and always fell through to Kings anyway.
 */
export default class GuardianOfAncientKings extends MajorDefensiveBuff {
  static dependencies = {
    ...MajorDefensiveBuff.dependencies,
  };

  constructor(options: Options) {
    super(
      TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT,
      buff(TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT),
      options,
    );
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.recordDamage);
  }

  private recordDamage(event: DamageEvent) {
    if (!this.defensiveActive(event) || event.sourceIsFriendly) {
      return;
    }
    this.recordMitigation({
      event,
      mitigatedAmount: absoluteMitigation(event, 0.5),
    });
  }

  description(): ReactNode {
    return (
      <p>
        <SpellLink spell={TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT} /> reduces the damage you take
        by 50%. This grants incredible survivablity and makes it your biggest defensive cooldown.
      </p>
    );
  }

  statistic(): ReactNode {
    return <MajorDefensiveStatistic analyzer={this} category={STATISTIC_CATEGORY.GENERAL} />;
  }
}
