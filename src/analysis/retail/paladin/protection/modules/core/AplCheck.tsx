import SPELLS from 'common/SPELLS';
import Spell from 'common/SPELLS/Spell';
import { SpellLink } from 'interface';
import TALENTS from 'common/TALENTS/paladin';
import RESOURCE_TYPES from 'game/RESOURCE_TYPES';
import { suggestion as buildSuggestion } from 'parser/core/Analyzer';
import aplCheck, { build, Condition, tenseAlt } from 'parser/shared/metrics/apl';
import annotateTimeline from 'parser/shared/metrics/apl/annotate';
import * as cnd from 'parser/shared/metrics/apl/conditions';

const wingsUp = cnd.describe(
  cnd.or(cnd.buffPresent(TALENTS.AVENGING_WRATH_TALENT), cnd.buffPresent(SPELLS.SENTINEL)),
  () => null,
);

const howCastable = cnd.always(wingsUp);

const judgmentCastable = cnd.describe(
  cnd.and(cnd.buffMissing(TALENTS.AVENGING_WRATH_TALENT), cnd.buffMissing(SPELLS.SENTINEL)),
  () => null,
);

const judgmentAtMaxCharges = cnd.describe(
  cnd.or(
    cnd.not(cnd.hasTalent(TALENTS.CRUSADERS_JUDGMENT_TALENT)),
    cnd.spellCharges(SPELLS.JUDGMENT_CAST_PROTECTION, { atLeast: 2 }),
  ),
  (tense) => (
    <>
      <SpellLink spell={SPELLS.JUDGMENT_CAST_PROTECTION} /> {tenseAlt(tense, 'is', 'was')} at max
      charges
    </>
  ),
);

/**
 * Matches when the cast being checked is one of `spells`. Used to grade a rule only against those
 * casts: the Divine Guidance rule below should only flag a Shield of the Righteous that would add
 * a stack past the cap, not every cast made while sitting at 5 stacks.
 */
const actualCastIs = (spells: Spell[]): Condition<null> => ({
  key: `actualCastIs-${spells.map((spell) => spell.id).join('-')}`,
  init: () => null,
  update: (state) => state,
  validate: (_state, event) => spells.some((spell) => spell.id === event.ability.guid),
  describe: () => null,
});

// Holy Power from before the cast, so a builder's own gain logged just before it doesn't count.
const atMaxHolyPower = cnd.hasResource(RESOURCE_TYPES.HOLY_POWER, { atLeast: 5 }, undefined, true);

const divineGuidanceCapped = cnd.and(
  cnd.hasTalent(TALENTS.DIVINE_GUIDANCE_TALENT),
  cnd.buffStacks(SPELLS.DIVINE_GUIDANCE_BUFF, { atLeast: 5 }, true),
);

export const apl = build([
  {
    spell: TALENTS.AVENGERS_SHIELD_TALENT,
    condition: cnd.optionalRule(
      cnd.and(judgmentCastable, cnd.buffMissing(SPELLS.VANGUARD_BUFF), atMaxHolyPower),
    ),
  },
  // Spend capped Divine Guidance on Consecration outside of wings instead of overcapping it with
  // Shield of the Righteous. `always` keeps the Consecration cast that spends the stacks valid.
  {
    spell: SPELLS.CONSECRATION_CAST,
    condition: cnd.always(
      cnd.describe(
        cnd.and(
          judgmentCastable,
          actualCastIs([SPELLS.SHIELD_OF_THE_RIGHTEOUS]),
          divineGuidanceCapped,
        ),
        (tense) => (
          <>
            you {tenseAlt(tense, 'have', 'had')} 5 stacks of{' '}
            <SpellLink spell={SPELLS.DIVINE_GUIDANCE_BUFF} />
          </>
        ),
      ),
    ),
  },
  // SotR is never a mistake (it isn't in the filler list), hence `always`.
  {
    spell: SPELLS.SHIELD_OF_THE_RIGHTEOUS,
    condition: cnd.always(atMaxHolyPower),
  },
  // Keep standing in Consecration for its buff.
  {
    spell: SPELLS.CONSECRATION_CAST,
    condition: cnd.buffMissing(SPELLS.CONSECRATION_BUFF),
  },
  {
    spell: SPELLS.HAMMER_OF_WRATH_PROTECTION,
    condition: cnd.describe(
      cnd.and(howCastable, cnd.spellCharges(SPELLS.HAMMER_OF_WRATH_PROTECTION, { atLeast: 2 })),
      (tense) => (
        <>
          <SpellLink spell={SPELLS.HAMMER_OF_WRATH_PROTECTION} /> {tenseAlt(tense, 'is', 'was')} at
          max charges
        </>
      ),
    ),
  },
  {
    spell: TALENTS.AVENGERS_SHIELD_TALENT,
    condition: cnd.optionalRule(cnd.or(wingsUp, cnd.buffPresent(SPELLS.VANGUARD_BUFF))),
  },
  { spell: SPELLS.HAMMER_OF_WRATH_PROTECTION, condition: howCastable },
  {
    spell: SPELLS.JUDGMENT_CAST_PROTECTION,
    condition: cnd.and(judgmentCastable, judgmentAtMaxCharges),
  },
  [
    SPELLS.JUDGMENT_CAST_PROTECTION,
    TALENTS.AVENGERS_SHIELD_TALENT,
    TALENTS.BLESSED_HAMMER_TALENT,
    TALENTS.HAMMER_OF_THE_RIGHTEOUS_TALENT,
  ],
]);

export const check = aplCheck(apl);

export default buildSuggestion((events, info) => {
  const { violations } = check(events, info);
  annotateTimeline(violations);

  return undefined;
});
