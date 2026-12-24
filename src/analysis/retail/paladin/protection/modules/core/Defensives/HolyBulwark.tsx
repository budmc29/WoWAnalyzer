import SPELLS from 'common/SPELLS/paladin';
import TALENTS from 'common/TALENTS/paladin';
import { SpellLink } from 'interface';
import {
  buff,
  MajorDefensiveBuff,
} from 'interface/guide/components/MajorDefensives/MajorDefensiveAnalyzer';
import MajorDefensiveStatistic from 'interface/MajorDefensiveStatistic';
import { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { AbsorbedEvent } from 'parser/core/Events';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import { ReactNode } from 'react';

/**
 * Holy Bulwark (Lightsmith, via Holy Armaments). The 20 sec buff (432496) periodically refreshes
 * an absorb shield (432607) on whoever holds it, you or an ally (Wowhead spell data, 24 Dec 2026).
 *
 * Mitigation is the damage the shield actually absorbed: each `absorbed` event from 432607 cast
 * by you is credited to the buff window of the shielded target.
 *
 * The display spell is the buff, not the Holy Armaments cast: Holy Bulwark and Sacred Weapon
 * share one ability and its charges, so the shared cast-efficiency boxes would count Sacred
 * Weapon casts as missed Bulwarks.
 */
export default class HolyBulwark extends MajorDefensiveBuff {
  constructor(options: Options) {
    super(SPELLS.HOLY_BULWARK_BUFF, buff(SPELLS.HOLY_BULWARK_BUFF), options);
    this.active = this.selectedCombatant.hasTalent(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT);
    this.addEventListener(
      Events.absorbed.by(SELECTED_PLAYER).spell(SPELLS.HOLY_BULWARK_ABSORB),
      this.onAbsorb,
    );
  }

  private onAbsorb(event: AbsorbedEvent) {
    if (!this.defensiveActive(event)) {
      return;
    }
    // recordMitigation expects the damage source as `ability`; copy so the shared event is
    // not mutated for other analyzers.
    this.recordMitigation({
      event: { ...event, ability: event.extraAbility },
      mitigatedAmount: event.amount,
    });
  }

  description(): ReactNode {
    return (
      <p>
        <SpellLink spell={SPELLS.HOLY_BULWARK_BUFF} /> keeps refreshing an absorb shield on you or
        an ally for 20 seconds. The amount shown is the damage the shield absorbed. Cast it just
        before heavy damage, and on yourself before your other cooldowns, so the shield gets used.
      </p>
    );
  }

  statistic(): ReactNode {
    return <MajorDefensiveStatistic analyzer={this} category={STATISTIC_CATEGORY.GENERAL} />;
  }
}
