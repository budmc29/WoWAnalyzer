import { useMemo } from 'react';
import { useCombatLogParser } from 'interface/report/CombatLogParserContext';
import { useResults } from 'interface/report/Results/ResultsContext';
import { usePageView } from 'interface/useGoogleAnalytics';
import ResultsLoadingIndicator from 'interface/report/Results/ResultsLoadingIndicator';
import Overview from 'interface/report/Results/Overview';
import type CombatLogParser from 'parser/core/CombatLogParser';

function SummaryOrOverview({ parser }: { parser: CombatLogParser }) {
  usePageView(parser.hasSummary ? 'Results/Summary' : 'Results/Overview');
  // Kept between renders: a new component each time would remount the page and refetch its data.
  const guide = useMemo(() => parser.buildSummary() ?? parser.buildGuide(), [parser]);

  return <Overview guide={guide} />;
}

/**
 * The tab a report opens on: the spec's summary, or the Overview for specs without one.
 */
export function Component() {
  const { combatLogParser: parser } = useCombatLogParser();
  const { isLoading, results } = useResults();

  if (isLoading || !results) {
    return <ResultsLoadingIndicator />;
  }

  return <SummaryOrOverview parser={parser} />;
}
