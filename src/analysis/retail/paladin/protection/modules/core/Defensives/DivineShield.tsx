import SPELLS from 'common/SPELLS/paladin';
import TALENTS from 'common/TALENTS/paladin';
import { SpellLink } from 'interface';
import {
  buff,
  MajorDefensiveBuff,
  Mitigation,
} from 'interface/guide/components/MajorDefensives/MajorDefensiveAnalyzer';
import { Options } from 'parser/core/Analyzer';
import { EventType } from 'parser/core/Events';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import { ReactNode } from 'react';

/**
 * Divine Shield (642): 8 sec immunity to all damage, 5 min cooldown (Wowhead spell data, 24 Dec
 * 2026). Nothing gets through an immunity, so there is no damage to measure; the framework still
 * tracks each window so it shows on the timeline and in the cast breakdown. Same shape as Holy's
 * Divine Shield and Mage's Ice Block.
 *
 * Final Stand (204077) is passive: its only effect is a dummy aura with value 15, the radius of
 * the taunt it adds to Divine Shield. It does not turn the immunity into damage reduction, so the
 * window is still an immunity and nothing is credited.
 */
export default class DivineShield extends MajorDefensiveBuff {
  private readonly hasFinalStand: boolean;

  constructor(options: Options) {
    super(SPELLS.DIVINE_SHIELD, buff(SPELLS.DIVINE_SHIELD), options);
    this.hasFinalStand = this.selectedCombatant.hasTalent(TALENTS.FINAL_STAND_TALENT);
  }

  explainPerformance(_mit: Mitigation<EventType.ApplyBuff, EventType.RemoveBuff>): {
    perf: QualitativePerformance;
    explanation?: ReactNode;
  } {
    return {
      perf: QualitativePerformance.Good,
      explanation: 'Immunity: damage prevented cannot be measured from the log',
    };
  }

  description(): ReactNode {
    return (
      <>
        <p>
          <SpellLink spell={SPELLS.DIVINE_SHIELD} /> makes you immune to all damage for 8 seconds.
          Nothing gets through it, so there is no mitigation to measure. What matters is that the
          window covered a hit or mechanic that would otherwise have killed you.
        </p>
        {this.hasFinalStand && (
          <p>
            With <SpellLink spell={TALENTS.FINAL_STAND_TALENT} />, it also taunts every enemy within
            15 yards, so you keep threat while immune. Use it to soak a deadly tank hit rather than
            to drop aggro.
          </p>
        )}
      </>
    );
  }
}
