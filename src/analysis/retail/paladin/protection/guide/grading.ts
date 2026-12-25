import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import { HOLY_BULWARK_PERFECT_BEFORE } from '../modules/core/Wings';

/** Thresholds and grading shared by the Overview and Summary tabs, so both flag the same things. */

/** Share of Holy Power wasted. Lower is better. */
export const PERFECT_HOLY_POWER_WASTE = 0.05;
export const GOOD_HOLY_POWER_WASTE = 0.1;
export const OK_HOLY_POWER_WASTE = 0.2;

export const DIVINE_TOLL_WITH_WINGS = 3000;
export const HOLY_BULWARK_GOOD_BEFORE = 5000;
export const HOLY_BULWARK_OK_BEFORE = 8000;
export const HOLY_BULWARK_OK_AFTER = 8000;
export function holyBulwarkPerformance(
  before: number | undefined,
  after: number | undefined,
  atMaxCharges: boolean,
) {
  if (before !== undefined && before < HOLY_BULWARK_PERFECT_BEFORE) {
    return QualitativePerformance.Perfect;
  } else if ((before !== undefined && before < HOLY_BULWARK_GOOD_BEFORE) || atMaxCharges) {
    return QualitativePerformance.Good;
  } else if (
    (before !== undefined && before < HOLY_BULWARK_OK_BEFORE) ||
    (after !== undefined && after <= HOLY_BULWARK_OK_AFTER)
  ) {
    return QualitativePerformance.Ok;
  }
  return QualitativePerformance.Fail;
}
export function wingsDurationPerformance(
  duration: number,
  thresholds: { perfect: number; good: number; ok: number },
) {
  if (duration >= thresholds.perfect) {
    return QualitativePerformance.Perfect;
  } else if (duration >= thresholds.good) {
    return QualitativePerformance.Good;
  } else if (duration >= thresholds.ok) {
    return QualitativePerformance.Ok;
  }
  return QualitativePerformance.Fail;
}

/** Share of Valor casts at 5 Holy Power. Higher is better. */
export const PERFECT_VALOR_AT_MAX = 0.9;
export const GOOD_VALOR_AT_MAX = 0.8;
export const OK_VALOR_AT_MAX = 0.7;

/** Share of Vanguard procs lost. Lower is better. */
export const PERFECT_VANGUARD_LOST = 0;
export const GOOD_VANGUARD_LOST = 0.05;
export const OK_VANGUARD_LOST = 0.1;
