import { apolex, Baloop, Theo } from 'CONTRIBUTORS';
import SPELLS from 'common/SPELLS/paladin';
import SPELLS_OTHERS from 'common/SPELLS/others';
import { TALENTS_PALADIN as TALENTS } from 'common/TALENTS';
import { SpellLink } from 'interface';
import GameBranch from 'game/GameBranch';
import SPECS from 'game/SPECS';

import CHANGELOG from './CHANGELOG';
import { SupportLevel } from 'parser/Config';

export default {
  // The people that have contributed to this spec recently. People don't have to sign up to be long-time maintainers to be included in this list. If someone built a large part of the spec or contributed something recently to that spec, they can be added to the contributors list. If someone goes MIA, they may be removed after major changes or during a new expansion.
  contributors: [Theo, Baloop, apolex],
  branch: GameBranch.Retail,
  // The WoW client patch this spec was last updated.
  patchCompatibility: '12.1.7',
  supportLevel: SupportLevel.MaintainedPartial,
  // Explain the status of this spec's analysis here. Try to mention how complete it is, and perhaps show links to places users can learn more.
  // If this spec's analysis does not show a complete picture please mention this in the `<Warning>` component.
  description: (
    <>
      <p>
        Hello, and welcome to the Protection Paladin Analyzer! It is maintained by Theo, with recent
        Midnight work by Baloop and apolex. Earlier versions were built by emallson and Woliance.
      </p>
      <p>
        The Summary tab lists only what to fix. The Overview tab has the full Guide. It opens with a
        Survive section that grades how well you stayed alive:{' '}
        <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} /> coverage,{' '}
        <SpellLink spell={SPELLS.WORD_OF_GLORY} /> usage, your major defensive cooldowns and a
        review of each death. Below that it covers your rotation, including Lightsmith, and your
        Holy Power usage. The Statistics tab has further detail on your abilities, gear and stats.
      </p>
      <p>
        <strong>How to survive</strong>
      </p>
      <ul>
        <li>
          <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} /> first, always. Keep it up whenever
          you are taking physical hits.
        </li>
        <li>
          Use <SpellLink spell={TALENTS.ARDENT_DEFENDER_TALENT} /> on cooldown for steady damage,
          and save <SpellLink spell={TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT} /> for hits that
          would kill you.
        </li>
        <li>
          Spend free <SpellLink spell={SPELLS.SHINING_LIGHT} /> procs on{' '}
          <SpellLink spell={SPELLS.WORD_OF_GLORY} /> when you are at 30-50% health, not when you are
          nearly full.
        </li>
        <li>
          Only trade survival talents for damage on farm content, where you already know the fight
          is safe.
        </li>
        <li>
          In raid, plan a defensive for each known tank hit. In Mythic+, have a defensive ready for
          each big pull; <SpellLink spell={SPELLS_OTHERS.LEECH} /> and{' '}
          <SpellLink spell={SPELLS.WORD_OF_GLORY} /> matter more there.
        </li>
      </ul>
      <p>
        If you have questions about the output, please ask in the <code>#protection-questions</code>{' '}
        channel of the <a href="https://discord.gg/0dvRDgpa5xZHFfnD">Hammer of Wrath</a>. If you
        have theorycrafting questions or want to contribute, feel free to ask in{' '}
        <code>#protection</code>.
      </p>
    </>
  ),
  // A recent example report to see interesting parts of the spec. Will be shown on the homepage.
  exampleReport: '/report/BnXCLyJp2jcKH7aN/46/83/standard',
  // Don't change anything below this line;
  // The current spec identifier. This is the only place (in code) that specifies which spec this parser is about.
  spec: SPECS.PROTECTION_PALADIN,
  // The contents of your changelog.
  changelog: CHANGELOG,
  // The CombatLogParser class for your spec.
  parser: () =>
    import('./CombatLogParser' /* webpackChunkName: "ProtectionPaladin" */).then(
      (exports) => exports.default,
    ),
  // The path to the current directory (relative form project root). This is used for generating a GitHub link directly to your spec's code.
  path: import.meta.url,
};
