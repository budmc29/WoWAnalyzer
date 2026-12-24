import ArdentDefender from './ArdentDefender';
import GuardianOfAncientKings from './GuardianOfAncientKings';
import Sentinel from './Sentinel';
import ConsecrationDefensives from './ConsecrationDefensives';
import DivineShield from './DivineShield';
import LayOnHands from './LayOnHands';
import BlessingOfSpellwarding from './BlessingOfSpellwarding';
import BlessingOfSacrifice from './BlessingOfSacrifice';
import HolyBulwark from './HolyBulwark';
import Combatant from 'parser/core/Combatant';
import type Analyzer from 'parser/core/Analyzer';
import TALENTS from 'common/TALENTS/paladin';

/**
 * Major defensives shown in the Guide, biggest first. Light of the Titans is not here: it is a
 * passive Word of Glory heal-over-time with no cooldown of its own, so it is not a cooldown to
 * plan around.
 */
export const MAJOR_ANALYZERS = (combatant: Combatant): (typeof Analyzer)[] => {
  return [
    GuardianOfAncientKings,
    ArdentDefender,
    ...(combatant.hasTalent(TALENTS.SENTINEL_TALENT) ? [Sentinel] : []),
    ...(combatant.hasTalent(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT) ? [HolyBulwark] : []),
    DivineShield,
    ...(combatant.hasTalent(TALENTS.LAY_ON_HANDS_TALENT) ? [LayOnHands] : []),
    ...(combatant.hasTalent(TALENTS.BLESSING_OF_SPELLWARDING_TALENT)
      ? [BlessingOfSpellwarding]
      : []),
    ...(combatant.hasTalent(TALENTS.BLESSING_OF_SACRIFICE_TALENT) ? [BlessingOfSacrifice] : []),
  ];
};
export const TIMELINE_ANALYZERS = [ConsecrationDefensives] as const;
