import { TALENTS_PALADIN as TALENTS } from 'common/TALENTS';
import { Talent } from 'common/TALENTS/types';

import CONFIG from '../CONFIG';

/**
 * Survival talents that top Protection Paladins take, keyed by patch.
 *
 * Top-player data: murlok.io, u.gg, seemeta and mythicstats, M+ top 50 Protection
 * Paladins, collected December 2026 (patch 12.1.7).
 *
 * Survival values are qualitative unless the number is backed by a source:
 * - Unbreakable Spirit's 30% shorter cooldowns come from this spec's `Abilities.tsx`.
 * - Empyrean Authority's second Guardian of Ancient Kings charge and Righteous Protector's
 *   halved wings cooldown come from `Abilities.tsx`; the shorter wings duration (20 to 12 sec)
 *   comes from the Wings section of the Guide.
 * - Gift of the Golden Val'kyr's 30% health trigger comes from the Wowhead spell data.
 * The generated TALENTS data has no tooltips, and Wowhead does not show tooltip text for
 * the Midnight versions, so we do not invent percentages.
 *
 * Patch gating: data is keyed by `major.minor.patch`. `getSurvivalTalents()` returns the
 * entry whose `major.minor` matches the spec's `patchCompatibility`; if none matches it
 * falls back to the newest entry and flags it as `outdated` so the UI can say so.
 */

export const TOP_PLAYER_SAMPLE_SIZE = 50;

export interface SurvivalTalent {
  talent: Talent;
  /** What the talent does for survival, in one plain sentence. */
  survival: string;
  /** Rough value. Numbers only when sourced (see the file comment). */
  value: string;
  /** How many of the top players take it, out of TOP_PLAYER_SAMPLE_SIZE. */
  takenBy: number;
}

const SURVIVAL_TALENTS_12_1_7: SurvivalTalent[] = [
  {
    talent: TALENTS.ARDENT_DEFENDER_TALENT,
    survival: 'A major cooldown that cuts damage taken and saves you from one killing blow.',
    value: 'Big damage reduction plus a cheat death',
    takenBy: 50,
  },
  {
    talent: TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT,
    survival: 'Your largest damage-reduction cooldown, for the biggest tank hits.',
    value: 'Largest damage reduction you have',
    takenBy: 50,
  },
  {
    talent: TALENTS.SENTINEL_TALENT,
    survival:
      'Replaces Avenging Wrath with a version that also lowers damage taken and raises health.',
    value: 'Damage reduction and extra health on a cooldown',
    takenBy: 50,
  },
  {
    talent: TALENTS.EMPYREAN_AUTHORITY_TALENT,
    survival: 'Gives Guardian of Ancient Kings a second charge.',
    value: 'Two Guardian of Ancient Kings for back-to-back big hits',
    takenBy: 50,
  },
  {
    talent: TALENTS.GIFT_OF_THE_GOLDEN_VALKYR_TALENT,
    survival: 'When you fall low, a short Guardian of Ancient Kings is summoned for you.',
    value: 'Extra cheat death below 30% health',
    takenBy: 50,
  },
  {
    talent: TALENTS.RIGHTEOUS_PROTECTOR_TALENT,
    survival:
      'Halves the cooldown of Avenging Wrath or Sentinel, but each cast lasts a shorter time.',
    value: 'Wings every 60 sec instead of 120 sec, for 12 sec instead of 20 sec',
    takenBy: 50,
  },
  {
    talent: TALENTS.BULWARK_OF_RIGHTEOUS_FURY_TALENT,
    survival:
      'Avenger’s Shield hits raise the damage of your next Shield of the Righteous. It adds damage, not mitigation.',
    value: 'More Shield of the Righteous damage in packs, no extra damage reduction',
    takenBy: 50,
  },
  {
    talent: TALENTS.SANCTIFIED_PLATES_TALENT,
    survival: 'Passively increases your armor and Stamina.',
    value: 'Always-on armor and health',
    takenBy: 50,
  },
  {
    talent: TALENTS.UNBREAKABLE_SPIRIT_TALENT,
    survival: 'Shortens the cooldown of Ardent Defender, Divine Shield and other defensives.',
    value: '~30% shorter defensive cooldowns',
    takenBy: 50,
  },
  {
    talent: TALENTS.BLESSING_OF_SACRIFICE_TALENT,
    survival: 'Takes part of an ally’s damage onto you to save them from a big hit.',
    value: 'External defensive for the group',
    takenBy: 50,
  },
  {
    talent: TALENTS.LAY_ON_HANDS_TALENT,
    survival: 'Instantly heals you (or an ally) for a huge amount in an emergency.',
    value: 'Emergency full heal',
    takenBy: 50,
  },
  {
    talent: TALENTS.FINAL_STAND_TALENT,
    survival: 'Lets you use Divine Shield while tanking, as it taunts nearby enemies.',
    value: 'Turns Divine Shield into a tanking immunity',
    takenBy: 49,
  },
  {
    talent: TALENTS.SANCTUARY_TALENT,
    survival: 'Strengthens Consecration as a defensive tool.',
    value: 'More value from standing in Consecration',
    takenBy: 48,
  },
  {
    talent: TALENTS.STRENGTH_IN_ADVERSITY_TALENT,
    survival: 'Avenger’s Shield hits raise your parry chance for each enemy struck.',
    value: 'More avoidance in big pulls',
    takenBy: 48,
  },
  {
    talent: TALENTS.FAITHS_ARMOR_TALENT,
    survival: 'Shield of the Righteous also gives you bonus armor.',
    value: 'Extra armor while Shield of the Righteous is up',
    takenBy: 47,
  },
  {
    talent: TALENTS.BLESSING_OF_SPELLWARDING_TALENT,
    survival: 'Makes you or an ally immune to magic damage for a short time.',
    value: 'Magic immunity for spell-heavy hits',
    takenBy: 46,
  },
];

const SURVIVAL_TALENTS_BY_PATCH: Record<string, SurvivalTalent[]> = {
  '12.1.7': SURVIVAL_TALENTS_12_1_7,
};

const majorMinor = (patch: string) => patch.split('.').slice(0, 2).join('.');

const comparePatches = (a: string, b: string) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
};

export interface SurvivalTalentData {
  /** Patch the data was collected on. */
  patch: string;
  /** True when no data matches the spec's major.minor patch and the newest data is used. */
  outdated: boolean;
  talents: SurvivalTalent[];
}

/**
 * Returns the survival talent list for the spec's current `patchCompatibility`.
 * Matches on `major.minor`; falls back to the newest data with `outdated: true`.
 */
export function getSurvivalTalents(
  patch: string | null = CONFIG.patchCompatibility,
): SurvivalTalentData {
  const patches = Object.keys(SURVIVAL_TALENTS_BY_PATCH).sort(comparePatches).reverse();
  const match = patch ? patches.find((p) => majorMinor(p) === majorMinor(patch)) : undefined;
  const chosen = match ?? patches[0];
  return {
    patch: chosen,
    outdated: match === undefined,
    talents: SURVIVAL_TALENTS_BY_PATCH[chosen],
  };
}
