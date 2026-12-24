import { buildBoss } from '../builders';

export default buildBoss({
  id: 3420,
  name: "Ss'zorak",
  // Ravage is the tank frontal of the Apex Predator combo (CL.tank_combo) in BigWigs:
  // https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/Sszorak.lua
  // Physical damage per https://www.wowhead.com/spell=1277002 (Mutilate is a group soak, so not listed).
  softMitigationChecks: {
    physical: [
      1277002, // Ravage (cast)
      1277105, // Ravage (damage / stacking debuff)
    ],
    magical: [],
  },
});
