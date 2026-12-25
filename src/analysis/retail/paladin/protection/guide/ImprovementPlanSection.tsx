import { useMemo } from 'react';
import { GuideProps, Section, SubSection } from 'interface/guide';
import { RoundedPanel, SideBySidePanels } from 'interface/guide/components/GuideDivs';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import { buildImprovementPlan, CATEGORY_LABELS, FocusItem } from './improvementPlan';
import { aplAccuracyOf, checkRotation, gatherMetrics, safe } from './gatherMetrics';

type Props = GuideProps<typeof CombatLogParser>;

function FocusCard({ item, rank }: { item: FocusItem; rank: number }) {
  return (
    <RoundedPanel>
      <small>
        {rank}. {CATEGORY_LABELS[item.category]}
      </small>
      <p>
        <strong>{item.what}</strong>
      </p>
      <p>
        <strong>Why:</strong> {item.why}
      </p>
      <p>
        <strong>Next pull:</strong> {item.drill}
      </p>
    </RoundedPanel>
  );
}

/**
 * "Your improvement plan", rendered last in the Guide. The scoring lives in
 * `./improvementPlan.ts`; this component only gathers metrics and renders.
 */
export default function ImprovementPlanSection(props: Props) {
  const { events, info } = props;
  const aplAccuracy = useMemo(() => aplAccuracyOf(checkRotation(events, info)), [events, info]);
  const plan = safe(() => buildImprovementPlan(gatherMetrics(props, aplAccuracy)));

  if (!plan) {
    return null;
  }

  return (
    <Section title="Your improvement plan">
      <p>
        Work on one or two things at a time. Fix the top items first, then come back for the next
        ones. Survival weighs more than damage.
      </p>
      {plan.evaluated === 0 ? (
        <p>There is not enough data in this fight to build a plan.</p>
      ) : plan.workOnNow.length === 0 ? (
        <SubSection title="You're on top of the basics">
          <p>
            Everything we checked ({plan.evaluated} {plan.evaluated === 1 ? 'habit' : 'habits'}) is
            on target. Nice work.
          </p>
          {plan.stretchGoal && (
            <p>
              <strong>Stretch goal:</strong> {plan.stretchGoal}
            </p>
          )}
        </SubSection>
      ) : (
        <>
          <SubSection title="Work on now">
            <SideBySidePanels>
              {plan.workOnNow.map((item, idx) => (
                <FocusCard key={item.id} item={item} rank={idx + 1} />
              ))}
            </SideBySidePanels>
          </SubSection>
          {plan.nextUp.length > 0 && (
            <SubSection title="Next up">
              <ul>
                {plan.nextUp.map((item) => (
                  <li key={item.id}>
                    <strong>{item.what}</strong> {item.why} <strong>Next pull:</strong> {item.drill}
                  </li>
                ))}
              </ul>
            </SubSection>
          )}
        </>
      )}
    </Section>
  );
}
