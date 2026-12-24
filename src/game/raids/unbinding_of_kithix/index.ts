import type { Raid } from 'game/raids';
import { buildBoss } from 'game/raids/builders';
// No Kith'ix artwork yet, so this reuses the Venomous Abyss background (same Coiled Isle setting).
import background from '../venomous_abyss/backgrounds/VenomousAbyss.jpg';

export default {
  name: "The Unbinding of Kith'ix",
  background,
  bosses: {
    Kithix: buildBoss({
      // Blizzard DungeonEncounter id, which WCL uses as its encounter id.
      id: 3513,
      name: "Kith'ix",
      // Tank bomb (CL.tank_bomb) in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheUnbindingOfKithix/Kithix.lua
      // Shadow + Physical in one spell (https://www.wowhead.com/spell=1304930); a multi-school hit is
      // not pure Physical, so MitigationCheck reads it from the magical list.
      softMitigationChecks: {
        physical: [],
        magical: [
          1304930, // Dark Devastation
        ],
      },
    }),
  },
} satisfies Raid;
