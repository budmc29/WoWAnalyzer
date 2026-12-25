import { formatDuration, formatPercentage } from 'common/format';
import SPELLS from 'common/SPELLS/paladin';
import RESOURCE_TYPES from 'game/RESOURCE_TYPES';
import { ResourceLink, SpellLink } from 'interface';
import { GuideProps, PerformanceMark, SubSection } from 'interface/guide';
import Explanation from 'interface/guide/components/Explanation';
import ExplanationRow from 'interface/guide/components/ExplanationRow';
import { RoundedPanel } from 'interface/guide/components/GuideDivs';
import PassFailBar from 'interface/guide/components/PassFailBar';
import PerformanceStrongWithTooltip from 'interface/PerformanceStrongWithTooltip';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import BenchmarkNote, { formatBenchmarkPercent } from './BenchmarkNote';
import { formatRatio, formatShare } from './percent';
import {
  LowerIsBetterThresholds,
  WOG_HIGH_HP_CASTS,
  WOG_HIGH_HP_THRESHOLD,
  WOG_HOLY_POWER_COST,
  WOG_LOW_HP_REACTION_MS,
  WOG_LOW_HP_THRESHOLD,
} from '../modules/spells/WordOfGlory';

const cellStyle = { padding: '0 1em 0.5em 0', verticalAlign: 'middle' } as const;

function thresholdTooltip(thresholds: LowerIsBetterThresholds, asPercent: boolean) {
  const fmt = (value: number) => (asPercent ? `${formatPercentage(value, 0)}%` : `${value}`);
  return (
    <>
      <div>
        <PerformanceMark perf={QualitativePerformance.Perfect} /> Perfect: {fmt(thresholds.perfect)}{' '}
        or less
      </div>
      <div>
        <PerformanceMark perf={QualitativePerformance.Good} /> Good: {fmt(thresholds.good)} or less
      </div>
      <div>
        <PerformanceMark perf={QualitativePerformance.Ok} /> OK: {fmt(thresholds.ok)} or less
      </div>
      <div>
        <PerformanceMark perf={QualitativePerformance.Fail} /> Bad: more than {fmt(thresholds.ok)}
      </div>
    </>
  );
}

export default function WordOfGlorySection({ modules, info }: GuideProps<typeof CombatLogParser>) {
  const wog = modules.wordOfGlory;
  const missed = wog.missedLowHpMoments;
  const lowHpChances = missed.length + wog.answeredLowHpMoments.length;
  const selfCasts = wog.selfCasts.length;
  const goodSelfCasts = selfCasts - wog.highHpSelfCasts.length;
  const highHp = formatPercentage(WOG_HIGH_HP_THRESHOLD, 0);
  const lowHp = formatPercentage(WOG_LOW_HP_THRESHOLD, 0);
  const benchmarkContext = modules.contentMode.benchmarkContext;

  return (
    <SubSection title="Word of Glory">
      <ExplanationRow>
        <Explanation>
          <p>
            <strong>
              Save <SpellLink spell={SPELLS.WORD_OF_GLORY} /> for when you're low, and never let a
              free one go to waste.
            </strong>
          </p>
          <p>
            <SpellLink spell={SPELLS.SHINING_LIGHT} /> makes your next{' '}
            <SpellLink spell={SPELLS.WORD_OF_GLORY} /> free. When you're already holding the
            maximum, new procs are lost, so spend one before the next one lands.
          </p>
          <p>
            A heal above {highHp}% health mostly overheals. Below {lowHp}% health, a free proc or{' '}
            {WOG_HOLY_POWER_COST} <ResourceLink id={RESOURCE_TYPES.HOLY_POWER.id} /> should go into{' '}
            <SpellLink spell={SPELLS.WORD_OF_GLORY} /> right away; that heal is often what keeps you
            alive until your healers catch up.
          </p>
          {wog.isMythicPlus ? (
            <p>
              <strong>Mythic+:</strong> self-healing matters more here. One healer covers five
              players, so your own <SpellLink spell={SPELLS.WORD_OF_GLORY} /> and Leech do a lot of
              the work on big pulls. Wasted procs and unused heals at low health are graded more
              strictly than in raid.
            </p>
          ) : (
            <p>
              <strong>Raid:</strong> healers watch the tanks closely, so{' '}
              <SpellLink spell={SPELLS.WORD_OF_GLORY} /> is a top-up for tank hits and debuff
              stacks. Use free procs before they're lost and keep one for when you drop low.
            </p>
          )}
        </Explanation>
        <RoundedPanel>
          <table>
            <tbody>
              <tr>
                <td style={cellStyle}>
                  <SpellLink spell={SPELLS.SHINING_LIGHT} /> procs used
                </td>
                <td style={cellStyle}>
                  <PerformanceStrongWithTooltip
                    performance={wog.slPerformance}
                    tooltip={
                      <>
                        Procs lost (expired or overwritten):
                        {thresholdTooltip(wog.slWasteThresholds, true)}
                      </>
                    }
                  >
                    {wog.slUsed} / {wog.slGained}
                    {wog.slGained > 0 && <> ({formatRatio(wog.slWastedRatio)} lost)</>}
                  </PerformanceStrongWithTooltip>
                </td>
                <td style={{ ...cellStyle, width: '40%' }}>
                  <PassFailBar pass={wog.slUsed} total={Math.max(wog.slGained, wog.slUsed)} />
                </td>
              </tr>
              <tr>
                <td colSpan={3} style={cellStyle}>
                  <small>
                    {wog.slOverwritten} ({formatShare(wog.slOverwritten, wog.slGained)}) overwritten
                    at max stacks, {wog.slExpired} ({formatShare(wog.slExpired, wog.slGained)})
                    expired.
                  </small>
                </td>
              </tr>
              <tr>
                <td style={cellStyle}>Self-heals below {highHp}% health</td>
                <td style={cellStyle}>
                  <PerformanceStrongWithTooltip
                    performance={wog.highHpPerformance}
                    tooltip={
                      <>
                        Casts at or above {highHp}% health:
                        {thresholdTooltip(WOG_HIGH_HP_CASTS, true)}
                      </>
                    }
                  >
                    {goodSelfCasts} / {selfCasts}
                    {selfCasts > 0 && (
                      <>
                        {' '}
                        ({formatRatio(wog.highHpRatio)} at {highHp}%+ health)
                      </>
                    )}
                  </PerformanceStrongWithTooltip>
                  <BenchmarkNote
                    context={benchmarkContext}
                    metric="wogAbove70Pct"
                    format={(v) => `${formatBenchmarkPercent(v)} above ${highHp}%`}
                  />
                </td>
                <td style={cellStyle}>
                  {selfCasts > 0 && <PassFailBar pass={goodSelfCasts} total={selfCasts} />}
                </td>
              </tr>
              <tr>
                <td style={cellStyle}>
                  Times below {lowHp}% with <SpellLink spell={SPELLS.WORD_OF_GLORY} /> ready but
                  unused
                </td>
                <td style={cellStyle}>
                  <PerformanceStrongWithTooltip
                    performance={wog.missedLowHpPerformance}
                    tooltip={
                      <>
                        Only dips where Word of Glory was ready for at least{' '}
                        {WOG_LOW_HP_REACTION_MS / 1000} sec in a row, or where you pressed it,
                        count. Graded on the number missed, not the percentage.
                        {thresholdTooltip(wog.missedLowHpThresholds, false)}
                      </>
                    }
                  >
                    {missed.length}
                    {lowHpChances > 0 && (
                      <>
                        {' '}
                        / {lowHpChances} ({formatShare(missed.length, lowHpChances)} missed)
                      </>
                    )}
                  </PerformanceStrongWithTooltip>
                </td>
                <td style={cellStyle} />
              </tr>
            </tbody>
          </table>
          <p>
            <small>
              {wog.totalCasts} casts, {wog.castsPerMinute.toFixed(2)} per minute
              <BenchmarkNote context={benchmarkContext} metric="wogCpm" />.
            </small>
          </p>
          {missed.length > 0 && (
            <p>
              <small>
                Missed at{' '}
                {missed
                  .map(
                    (moment) =>
                      `${formatDuration(moment.start - info.fightStart)} (${formatPercentage(
                        moment.lowestHp,
                        0,
                      )}%, ${moment.availableVia === 'free' ? 'free proc' : 'Holy Power'})`,
                  )
                  .join(', ')}
              </small>
            </p>
          )}
        </RoundedPanel>
      </ExplanationRow>
      <strong>Health and Word of Glory casts</strong>{' '}
      <small>- white dots are your self-heals, red lines are deaths</small>
      {modules.wogTiming.plot}
    </SubSection>
  );
}
