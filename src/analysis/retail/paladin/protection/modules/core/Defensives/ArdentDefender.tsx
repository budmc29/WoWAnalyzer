import { formatPercentage } from 'common/format';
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
 * Ardent Defender's damage reduction. Spell 31850, effect #1 "Mod % Damage Taken" is -30% for
 * all schools (Wowhead spell data, checked 24 Dec 2026 against 12.1.x), raised from 20% by a
 * Midnight hotfix. Older guides still quote 20%.
 *
 * Since 12.1, Improved Ardent Defender also grants 20% maximum health while active, and the
 * cheat-death heal no longer cancels the buff (Icy Veins 12.1 overview; 12.1.7 made no Paladin
 * changes). Mitigation is credited per damage event while the buff is up, so it follows the
 * real buff window whether or not the cheat death fired. The extra health is not counted.
 */
export const ARDENT_DEFENDER_DAMAGE_REDUCTION = 0.3;

export default class ArdentDefender extends MajorDefensiveBuff {
  constructor(options: Options) {
    super(TALENTS.ARDENT_DEFENDER_TALENT, buff(TALENTS.ARDENT_DEFENDER_TALENT), options);
    this.addEventListener(Events.damage.to(SELECTED_PLAYER), this.recordDamage);
  }

  private recordDamage(event: DamageEvent) {
    if (!this.defensiveActive(event) || event.sourceIsFriendly) {
      return;
    }
    this.recordMitigation({
      event,
      mitigatedAmount: absoluteMitigation(event, ARDENT_DEFENDER_DAMAGE_REDUCTION),
    });
  }

  description(): ReactNode {
    return (
      <p>
        <SpellLink spell={TALENTS.ARDENT_DEFENDER_TALENT} /> reduces the damage you take by{' '}
        {formatPercentage(ARDENT_DEFENDER_DAMAGE_REDUCTION, 0)}% for 12 seconds. The first hit that
        would kill you while it is active heals you instead. With{' '}
        <SpellLink spell={TALENTS.IMPROVED_ARDENT_DEFENDER_TALENT} /> it also raises your maximum
        health by 20% while active, and saving you no longer ends the buff.
      </p>
    );
  }

  statistic(): ReactNode {
    return <MajorDefensiveStatistic analyzer={this} category={STATISTIC_CATEGORY.GENERAL} />;
  }
}
