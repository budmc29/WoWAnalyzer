import {
  BenchmarkContext,
  BenchmarkMedians,
  getBenchmarkMedian,
} from 'analysis/retail/paladin/protection/benchmarks';

interface Props {
  /** 'raid' or 'mplus', from `ContentMode.benchmarkContext`. */
  context: BenchmarkContext;
  metric: keyof BenchmarkMedians;
  /** Formats the median for display, e.g. `(v) => `${v.toFixed(0)}%``. */
  format?: (value: number) => string;
}

/**
 * "(top 10 median 93%)" next to a grade, from the generated top-player benchmark file.
 * Renders nothing when no benchmark file is registered or the metric is missing, so the Guide
 * never shows a made-up comparison.
 */
export default function BenchmarkNote({ context, metric, format = (v) => v.toFixed(2) }: Props) {
  const median = getBenchmarkMedian(context, metric);
  if (median === undefined || !Number.isFinite(median)) {
    return null;
  }
  return <small> (top 10 median {format(median)})</small>;
}

/** Formats a 0-100 benchmark percentage. */
export const formatBenchmarkPercent = (value: number) => `${value.toFixed(0)}%`;
