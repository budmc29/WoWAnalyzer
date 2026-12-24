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
    }),
  },
} satisfies Raid;
