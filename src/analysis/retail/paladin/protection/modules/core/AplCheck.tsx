import SPELLS from 'common/SPELLS';
import Spell from 'common/SPELLS/Spell';
import { SpellLink } from 'interface';
import TALENTS from 'common/TALENTS/paladin';
import RESOURCE_TYPES from 'game/RESOURCE_TYPES';
import { AnyEvent, EventType } from 'parser/core/Events';
import { suggestion as buildSuggestion } from 'parser/core/Analyzer';
import aplCheck, {
  Apl,
  build,
  CheckResult,
  Condition,
  PlayerInfo,
  Rule,
  tenseAlt,
} from 'parser/shared/metrics/apl';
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

// Rules shared by both hero trees, in priority order, up to (not including) Judgment.
const coreRules: Rule[] = [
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
];

const judgmentAtMaxChargesRule: Rule = {
  spell: SPELLS.JUDGMENT_CAST_PROTECTION,
  condition: cnd.and(judgmentCastable, judgmentAtMaxCharges),
};

const filler: Rule = [
  SPELLS.JUDGMENT_CAST_PROTECTION,
  TALENTS.AVENGERS_SHIELD_TALENT,
  TALENTS.BLESSED_HAMMER_TALENT,
  TALENTS.HAMMER_OF_THE_RIGHTEOUS_TALENT,
];

/** Templar (Light's Guidance) and any build without a hero tree. */
const templarApl = build([...coreRules, judgmentAtMaxChargesRule, filler]);

/*
 * Lightsmith (Holy Armaments). Sources, all reviewed for patch 12.1.7 (Dec 2026):
 * - Maxroll, Protection Paladin M+ guide, "Lightsmith Priority List" (updated 8 Dec 2026):
 *   https://maxroll.gg/wow/class-guides/protection-paladin-mythic-plus-guide
 * - Method, Protection Paladin "Playstyle and Rotation", Lightsmith priority (updated 2 Dec 2026):
 *   https://www.method.gg/guides/protection-paladin/playstyle-and-rotation
 * - Icy Veins, Protection Paladin rotation (reviewed for 12.1.7, 30 Nov 2026):
 *   https://www.icy-veins.com/wow/protection-paladin-pve-tank-rotation-cooldowns-abilities
 *
 * On top of the shared rules the guides agree on:
 * - Sacred Weapon whenever you don't already have one. With Blessing of the Forge, wings summon a
 *   Sacred Weapon, so use that one first and cast your own after wings (Maxroll, Method).
 * - Hammer of the Righteous / Blessed Hammer while Blessed Assurance is up (Method).
 * - Blessed Hammer at 3 charges (Maxroll).
 * - Holy Bulwark at 2 charges of Holy Armaments outside of wings, so charges are never wasted
 *   (Method). Timing it right before wings is graded in the Holy Bulwark part of the wings section.
 *
 * Holy Armaments has one set of charges but alternates between two spells: the button is Holy
 * Bulwark, then Sacred Weapon, then Holy Bulwark again. Abilities registers both spells as one
 * ability with Sacred Weapon as the primary id, so cooldown data is keyed on Sacred Weapon.
 */
const holyArmamentsCharges = (atLeast: number) =>
  cnd.spellCharges(SPELLS.SACRED_WEAPON_TALENT, { atLeast });

interface HolyArmamentState {
  /** The selected player; only their casts advance the alternation. */
  playerId: number;
  /** The Holy Armaments spell they cast last, or null before their first cast. */
  last: number | null;
}

/**
 * Matches when `spell` is the next Holy Armaments spell, based on which of the two the selected
 * player cast last. Until their first cast we don't know which one is up, so neither rule is
 * enforced. Casts by another Lightsmith (for example Holy Bulwark on the tank) are ignored.
 */
const nextHolyArmamentIs = (spell: Spell): Condition<HolyArmamentState> => ({
  key: `nextHolyArmamentIs-${spell.id}`,
  init: (info) => ({ playerId: info.playerId, last: null }),
  update: (state, event) => {
    if (
      event.type === EventType.Cast &&
      event.sourceID === state.playerId &&
      (event.ability.guid === SPELLS.SACRED_WEAPON_TALENT.id ||
        event.ability.guid === TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT.id)
    ) {
      return { ...state, last: event.ability.guid };
    }
    return state;
  },
  validate: (state) => state.last !== null && state.last !== spell.id,
  describe: () => null,
});

const sacredWeaponRule: Rule = {
  spell: SPELLS.SACRED_WEAPON_TALENT,
  condition: cnd.describe(
    cnd.and(
      nextHolyArmamentIs(SPELLS.SACRED_WEAPON_TALENT),
      cnd.buffMissing(SPELLS.SACRED_WEAPON_BUFF),
      cnd.or(cnd.not(cnd.hasTalent(TALENTS.BLESSING_OF_THE_FORGE_TALENT)), judgmentCastable),
    ),
    (tense) => (
      <>
        you {tenseAlt(tense, 'do', 'did')} not have <SpellLink spell={SPELLS.SACRED_WEAPON_BUFF} />{' '}
        active
      </>
    ),
  ),
};

const blessedAssuranceRule: Rule = {
  spell: [TALENTS.BLESSED_HAMMER_TALENT, TALENTS.HAMMER_OF_THE_RIGHTEOUS_TALENT],
  condition: cnd.and(
    cnd.hasTalent(TALENTS.BLESSED_ASSURANCE_TALENT),
    cnd.buffPresent(SPELLS.BLESSED_ASSURANCE_BUFF),
  ),
};

const blessedHammerCappedRule: Rule = {
  spell: TALENTS.BLESSED_HAMMER_TALENT,
  condition: cnd.describe(
    cnd.spellCharges(TALENTS.BLESSED_HAMMER_TALENT, { atLeast: 3 }),
    (tense) => (
      <>
        <SpellLink spell={TALENTS.BLESSED_HAMMER_TALENT} /> {tenseAlt(tense, 'is', 'was')} at max
        charges
      </>
    ),
  ),
};

const holyBulwarkRule: Rule = {
  spell: TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT,
  condition: cnd.describe(
    cnd.and(
      nextHolyArmamentIs(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT),
      holyArmamentsCharges(2),
      judgmentCastable,
    ),
    (tense) => (
      <>
        <SpellLink spell={TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT} />{' '}
        {tenseAlt(tense, 'is', 'was')} at max charges outside of wings
      </>
    ),
  ),
};

const lightsmithApl = build([
  ...coreRules,
  sacredWeaponRule,
  blessedAssuranceRule,
  judgmentAtMaxChargesRule,
  blessedHammerCappedRule,
  holyBulwarkRule,
  filler,
]);

export const apl = (info: PlayerInfo): Apl =>
  info.combatant.hasTalent(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT) ? lightsmithApl : templarApl;

const templarCheck = aplCheck(templarApl);
const lightsmithCheck = aplCheck(lightsmithApl);

export const check = (events: AnyEvent[], info: PlayerInfo): CheckResult =>
  info.combatant.hasTalent(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT)
    ? lightsmithCheck(events, info)
    : templarCheck(events, info);

export default buildSuggestion((events, info) => {
  const { violations } = check(events, info);
  annotateTimeline(violations);

  return undefined;
});
