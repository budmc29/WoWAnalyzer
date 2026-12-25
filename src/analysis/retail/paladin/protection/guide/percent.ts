/**
 * Percentages shown next to counts in the Guide. One decimal, dropped when it is zero, so a value
 * just past a threshold (5.4% against "5% or less") does not read as if it were on it.
 */
export const formatRatio = (ratio: number): string =>
  `${Math.round((Number.isFinite(ratio) ? ratio : 0) * 1000) / 10}%`;

/** `count` as a percentage of `total`; 0% when there is nothing to count. */
export const formatShare = (count: number, total: number): string =>
  formatRatio(total > 0 ? count / total : 0);
