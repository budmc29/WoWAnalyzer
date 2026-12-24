import { GuideProps, Section } from 'interface/guide';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import ShieldOfTheRighteousSection from './ShieldOfTheRighteousSection';
import WordOfGlorySection from './WordOfGlorySection';
import DefensiveUsageSection from './DefensiveUsageSection';
import DefensiveChoiceSection from './DefensiveChoiceSection';
import DeathReviewSection from './DeathReviewSection';
import SurvivalTalentsSection from './SurvivalTalentsSection';

/**
 * The "Survive" coach. Each survival topic lives in its own sub-section file in
 * this folder and is rendered here, in priority order.
 */
export default function SurviveSection({
  modules,
  events,
  info,
}: GuideProps<typeof CombatLogParser>) {
  return (
    <Section title="Survive">
      <p>
        Staying alive comes first. This section grades the habits that keep a Protection Paladin
        alive in raid and Mythic+.
      </p>
      <ShieldOfTheRighteousSection modules={modules} events={events} info={info} />
      <WordOfGlorySection modules={modules} events={events} info={info} />
      <DefensiveChoiceSection modules={modules} events={events} info={info} />
      <DefensiveUsageSection modules={modules} events={events} info={info} />
      <DeathReviewSection modules={modules} events={events} info={info} />
      <SurvivalTalentsSection info={info} />
    </Section>
  );
}
