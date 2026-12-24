import { buildBoss } from '../builders';

export default buildBoss({
  id: 3421,
  name: 'Twin Fangs',
  // Ithraz's tank slams, flagged "TANK" in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/TwinFangs.lua
  // Physical per https://www.wowhead.com/spell=1288538
  softMitigationChecks: {
    physical: [
      1288538, // Stone Breaker
    ],
    magical: [],
  },
});
