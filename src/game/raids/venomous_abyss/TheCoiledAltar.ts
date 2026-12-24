import { buildBoss } from '../builders';

export default buildBoss({
  id: 3429,
  name: 'The Coiled Altar',
  // Tank frontals flagged CL.tank_frontal in BigWigs: https://github.com/BigWigsMods/BigWigs/blob/master/TheVenomousAbyss/CoiledAltar.lua
  // Cast ids from BigWigs, damage ids from the Wowhead tooltips (wowhead.com/spell=<id>).
  softMitigationChecks: {
    physical: [
      1299680, // Sever (cast)
      1299684, // Sever (damage)
    ],
    magical: [
      1286573, // Soul Sever (cast)
      1286620, // Soul Sever (damage)
      1307279, // Blighted Sever (cast)
      1307292, // Blighted Sever (damage)
      1307295, // Blighted Sever (damage)
    ],
  },
});
