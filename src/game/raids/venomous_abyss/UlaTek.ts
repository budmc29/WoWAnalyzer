import { buildBoss } from '../builders';

export default buildBoss({
  id: 3492,
  name: "Ula'tek",
  // Flagged "TANK" / CL.tank_knockback in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/Ulatek.lua
  // Nature damage per https://www.wowhead.com/spell=1298367
  softMitigationChecks: {
    physical: [],
    magical: [
      1298367, // Mother's Wrath
    ],
  },
});
