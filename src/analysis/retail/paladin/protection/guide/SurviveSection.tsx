import { GuideProps, Section } from 'interface/guide';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';

/**
 * The "Survive" coach. Each survival topic lives in its own sub-section file in
 * this folder and is rendered here, in priority order.
 */
export default function SurviveSection({
  modules,
  events,
  info,
}: GuideProps<typeof CombatLogParser>) {
  void modules;
  void events;
  void info;
  return (
    <Section title="Survive">
      <p>
        Staying alive comes first. This section grades the habits that keep a Protection Paladin
        alive in raid and Mythic+.
      </p>
    </Section>
  );
}
