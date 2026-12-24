import SPELLS from 'common/SPELLS/paladin';
import Spell from 'common/SPELLS/Spell';
import TALENTS from 'common/TALENTS/paladin';
import { SubSection, useInfo } from 'interface/guide';
import CastEfficiencyPanel from 'interface/guide/components/CastEfficiencyPanel';
import Explanation from 'interface/guide/components/Explanation';
import Combatant from 'parser/core/Combatant';
import { getLayOnHandsSpell } from 'analysis/retail/paladin/shared/constants';

/**
 * Spells to list, each as the id its `Abilities` entry is keyed on. Holy Bulwark is listed as
 * Holy Armaments because it shares its charges with Sacred Weapon.
 */
const defensiveSpells = (combatant: Combatant): Spell[] => [
  TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT,
  ...(combatant.hasTalent(TALENTS.ARDENT_DEFENDER_TALENT) ? [TALENTS.ARDENT_DEFENDER_TALENT] : []),
  ...(combatant.hasTalent(TALENTS.SENTINEL_TALENT) ? [SPELLS.SENTINEL] : []),
  ...(combatant.hasTalent(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT)
    ? [TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT]
    : []),
  SPELLS.DIVINE_SHIELD,
  ...(combatant.hasTalent(TALENTS.LAY_ON_HANDS_TALENT) ? [getLayOnHandsSpell(combatant)] : []),
  ...(combatant.hasTalent(TALENTS.BLESSING_OF_SPELLWARDING_TALENT)
    ? [TALENTS.BLESSING_OF_SPELLWARDING_TALENT]
    : []),
  ...(combatant.hasTalent(TALENTS.BLESSING_OF_SACRIFICE_TALENT)
    ? [TALENTS.BLESSING_OF_SACRIFICE_TALENT]
    : []),
];

/**
 * Casts used vs possible casts for each major defensive over the selected fight (or pull).
 */
export default function DefensiveUsageSection() {
  const info = useInfo();
  if (!info?.combatant) {
    return null;
  }
  return (
    <SubSection title="Defensive casts used vs possible">
      <Explanation>
        <p>
          Each bar shows how many times you pressed a major defensive against how many times it was
          ready in this fight. An unused cooldown protects no one: if a defensive sat ready for most
          of the fight, plan where to press it next time. Holy Bulwark shares its charges with
          Sacred Weapon, so they are counted together as{' '}
          {TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT.name}.
        </p>
      </Explanation>
      {defensiveSpells(info.combatant).map((spell) => (
        <CastEfficiencyPanel key={spell.id} spell={spell} useSpellLink useThresholds />
      ))}
    </SubSection>
  );
}
