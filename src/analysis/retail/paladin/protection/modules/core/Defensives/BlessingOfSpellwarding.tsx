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
 * Blessing of Spellwarding (204018): 10 sec immunity to magic damage on yourself or an ally
 * (Wowhead spell data, 24 Dec 2026). The buff is applied by the paladin to whoever is targeted,
 * so `buff()` tracks it on any target. Like Divine Shield, an immunity leaves nothing in the log
 * to measure, so no mitigation is credited; the windows still show on the timeline.
 */
export default class BlessingOfSpellwarding extends MajorDefensiveBuff {
  constructor(options: Options) {
    super(
      TALENTS.BLESSING_OF_SPELLWARDING_TALENT,
      buff(TALENTS.BLESSING_OF_SPELLWARDING_TALENT),
      options,
    );
    this.active = this.selectedCombatant.hasTalent(TALENTS.BLESSING_OF_SPELLWARDING_TALENT);
  }

  explainPerformance(_mit: Mitigation<EventType.ApplyBuff, EventType.RemoveBuff>): {
    perf: QualitativePerformance;
    explanation?: ReactNode;
  } {
    return {
      perf: QualitativePerformance.Good,
      explanation: 'Magic immunity: damage prevented cannot be measured from the log',
    };
  }

  description(): ReactNode {
    return (
      <p>
        <SpellLink spell={TALENTS.BLESSING_OF_SPELLWARDING_TALENT} /> makes you or an ally immune to
        magic damage for 10 seconds. Save it for big magic hits or deadly magic debuffs on yourself,
        or to save an ally from a magic mechanic.
      </p>
    );
  }
}
