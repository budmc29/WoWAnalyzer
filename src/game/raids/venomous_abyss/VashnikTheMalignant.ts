import { buildBoss } from '../builders';

export default buildBoss({
  id: 3455,
  name: 'Vashnik the Malignant',
  // Flagged "TANK" / CL.tank_hit in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/Vashnik.lua
  // Physical hit per https://www.wowhead.com/spell=1280935
  softMitigationChecks: {
    physical: [
      1280935, // Dripping Fangs
    ],
    magical: [],
  },
});
