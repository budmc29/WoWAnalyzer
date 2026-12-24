import { buildBoss } from '../builders';

export default buildBoss({
  id: 3445,
  name: 'Entombed Sentinels',
  // Both flagged "TANK" in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/Sentinels.lua
  // Physical hits per https://www.wowhead.com/spell=1284458 and https://www.wowhead.com/spell=1284487
  softMitigationChecks: {
    physical: [
      1284458, // Empowering Slam
      1284487, // Bloodvenom Injection (initial Physical hit; the Shadow DoT ticks are ignored)
    ],
    magical: [],
  },
});
