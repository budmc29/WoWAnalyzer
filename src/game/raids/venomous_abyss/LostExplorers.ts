import { buildBoss } from '../builders';

export default buildBoss({
  id: 3497,
  name: 'Lost Explorers',
  // Scrollsage Epu's tank channel, flagged "TANK" in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/Explorers.lua
  // Frost damage per https://www.wowhead.com/spell=1295854
  softMitigationChecks: {
    physical: [],
    magical: [
      1295854, // Shredding Shards (cast)
      1295858, // Shredding Shards (damage / stacking debuff)
    ],
  },
});
