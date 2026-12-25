import { useState } from 'react';
import { abilityToSpell } from 'common/abilityToSpell';
import { formatDuration, formatNumber, formatPercentage } from 'common/format';
import TALENTS from 'common/TALENTS/paladin';
import { SpellLink } from 'interface';
import { GuideProps, PerformanceMark, SubSection } from 'interface/guide';
import Explanation from 'interface/guide/components/Explanation';
import ExplanationRow from 'interface/guide/components/ExplanationRow';
import { RoundedPanel } from 'interface/guide/components/GuideDivs';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import {
  AD_HELD_THRESHOLD_MS,
  BIG_HIT_SHARE,
  BigHit,
  HitVerdictKind,
} from '../modules/features/DefensiveChoice';
import { formatShare } from './percent';

/**
 * Rows shown in the table before "Show all"; the biggest hits are kept, then listed in time
 * order. Every graded hit can still be opened with the toggle.
 */
const MAX_TABLE_ROWS = 15;

const cellStyle = { padding: '0 1em 0.5em 0', verticalAlign: 'top' } as const;

const VERDICT_PERFORMANCE: Record<HitVerdictKind, QualitativePerformance> = {
  good: QualitativePerformance.Good,
  bad: QualitativePerformance.Fail,
  neutral: QualitativePerformance.Ok,
};

function activeLabel(hit: BigHit) {
  const parts = [
    hit.goakActive && 'GoAK',
    hit.adActive && 'AD',
    hit.sentinelActive && 'Sentinel',
    hit.sotrActive && 'SotR',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'nothing';
}

function readyLabel(hit: BigHit) {
  const parts = [hit.goakReady && 'GoAK', hit.adReady && 'AD'].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'nothing';
}

export default function DefensiveChoiceSection({
  modules,
  info,
}: GuideProps<typeof CombatLogParser>) {
  const [showAll, setShowAll] = useState(false);
  const choice = modules.defensiveChoice;
  if (!choice?.active) {
    return null;
  }

  const truncated = !showAll && choice.bigHits.length > MAX_TABLE_ROWS;
  const rows = (
    truncated
      ? [...choice.bigHits].sort((a, b) => b.amount - a.amount).slice(0, MAX_TABLE_ROWS)
      : [...choice.bigHits]
  ).sort((a, b) => a.timestamp - b.timestamp);
  const time = (timestamp: number) => formatDuration(timestamp - info.fightStart);

  return (
    <SubSection title="Ardent Defender or Kings?">
      <ExplanationRow>
        <Explanation>
          <p>
            <strong>
              <SpellLink spell={TALENTS.ARDENT_DEFENDER_TALENT} /> on cooldown for steady damage;{' '}
              <SpellLink spell={TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT} /> for hits that would
              kill you.
            </strong>
          </p>
          <p>
            Ardent Defender comes back quickly, so holding it costs you uses. Guardian of Ancient
            Kings halves the damage you take: save it for the biggest hits, and don't stack both on
            the same small hit if that leaves you with nothing for the next big one.
          </p>
          {choice.isMythicPlus ? (
            <p>
              <strong>Mythic+:</strong> plan one major defensive per big pull. Press it as the pack
              lands, while every mob is still alive and hitting you, and let the next one come back
              before the next big pull.
            </p>
          ) : (
            <p>
              <strong>Raid:</strong> boss tank hits come on a timer. Plan a defensive for each one
              in advance instead of reacting after you drop low.
              {choice.hasKnownTankHits && (
                <>
                  {' '}
                  Hits marked <em>known tank hit</em> are this boss's listed tank busters: taking
                  one with nothing up always counts against you, however big or small it was.
                </>
              )}
            </p>
          )}
          <p>
            Below are your biggest hits (the top {formatPercentage(BIG_HIT_SHARE, 0)}% by damage, at
            least {formatNumber(choice.bigHitCutoff)} each) with what was up and what was ready.
          </p>
        </Explanation>
        <RoundedPanel>
          <p>
            <PerformanceMark perf={choice.performance} />{' '}
            <strong>{choice.goakMissedHits.length}</strong> of {choice.bigHits.length} big hits (
            {formatShare(choice.goakMissedHits.length, choice.bigHits.length)}) with{' '}
            <SpellLink spell={TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT} /> ready and nothing up,{' '}
            <strong>{choice.adHeldWindows.length}</strong>{' '}
            {choice.adHeldWindows.length === 1 ? 'time' : 'times'}{' '}
            <SpellLink spell={TALENTS.ARDENT_DEFENDER_TALENT} /> sat ready for more than{' '}
            {AD_HELD_THRESHOLD_MS / 1000}s ({formatShare(choice.adHeldMs, info.fightDuration)} of
            the fight)
            {choice.stackCount > 0 ? (
              <>
                , <strong>{choice.wastedStacks.length}</strong> of the {choice.stackCount}{' '}
                {choice.stackCount === 1 ? 'time' : 'times'} you stacked both (
                {formatShare(choice.wastedStacks.length, choice.stackCount)}) went on small damage
                before a big hit
              </>
            ) : (
              <>, and you never stacked both</>
            )}
            {choice.hasKnownTankHits && choice.knownTankHitCount > 0 && (
              <>
                , <strong>{choice.knownTankHitsUncovered.length}</strong> other known tank hits (
                {formatShare(choice.knownTankHitsUncovered.length, choice.knownTankHitCount)} of{' '}
                {choice.knownTankHitCount}) with nothing major up
              </>
            )}
            .
          </p>
          {choice.adHeldWindows.length > 0 && (
            <p>
              <small>
                AD held:{' '}
                {choice.adHeldWindows
                  .map(
                    (window) =>
                      `${time(window.start)}-${time(window.end)} (${Math.round(window.heldMs / 1000)}s ready)`,
                  )
                  .join(', ')}
              </small>
            </p>
          )}
          {choice.wastedStacks.length > 0 && (
            <p>
              <small>
                Stacked on small damage:{' '}
                {choice.wastedStacks
                  .map(
                    (stack) =>
                      `${time(stack.start)} (next big hit ${time(stack.nextBigHit.timestamp)} with neither up)`,
                  )
                  .join(', ')}
              </small>
            </p>
          )}
          {choice.goakMissedHits.length > 0 && (
            <p>
              <small>
                <SpellLink spell={TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT} /> ready, nothing up:{' '}
                {choice.goakMissedHits.map((hit, idx) => (
                  <span key={`${hit.timestamp}-${hit.ability.guid}`}>
                    {idx > 0 && ', '}
                    {time(hit.timestamp)}{' '}
                    <SpellLink spell={abilityToSpell(hit.ability)}>{hit.ability.name}</SpellLink> (
                    {formatNumber(hit.amount)})
                  </span>
                ))}
              </small>
            </p>
          )}
          {choice.knownTankHitsNothingUp.length > 0 && (
            <p>
              <small>
                Known tank hits with nothing major up:{' '}
                {choice.knownTankHitsNothingUp.map((hit, idx) => (
                  <span key={`${hit.timestamp}-${hit.ability.guid}`}>
                    {idx > 0 && ', '}
                    {time(hit.timestamp)}{' '}
                    <SpellLink spell={abilityToSpell(hit.ability)}>{hit.ability.name}</SpellLink> (
                    {formatNumber(hit.amount)})
                  </span>
                ))}
                . Each one counts once in the grade, even if it is also listed above.
              </small>
            </p>
          )}
        </RoundedPanel>
      </ExplanationRow>
      {rows.length > 0 && (
        <>
          <table>
            <thead>
              <tr>
                <th style={cellStyle}>Time</th>
                <th style={cellStyle}>Ability</th>
                <th style={cellStyle}>Damage</th>
                <th style={cellStyle}>Active</th>
                <th style={cellStyle}>Ready</th>
                <th style={cellStyle}>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((hit) => (
                <tr key={`${hit.timestamp}-${hit.ability.guid}`}>
                  <td style={cellStyle}>{time(hit.timestamp)}</td>
                  <td style={cellStyle}>
                    <SpellLink spell={abilityToSpell(hit.ability)}>{hit.ability.name}</SpellLink>
                    {hit.knownTankHit && (
                      <>
                        {' '}
                        <small>(known tank hit)</small>
                      </>
                    )}
                  </td>
                  <td style={cellStyle}>{formatNumber(hit.amount)}</td>
                  <td style={cellStyle}>{activeLabel(hit)}</td>
                  <td style={cellStyle}>{readyLabel(hit)}</td>
                  <td style={cellStyle}>
                    <PerformanceMark perf={VERDICT_PERFORMANCE[hit.verdictKind]} /> {hit.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {choice.bigHits.length > MAX_TABLE_ROWS && (
            <p>
              <small>
                {truncated
                  ? `Showing the ${rows.length} biggest of ${choice.bigHits.length} big hits. `
                  : `Showing all ${choice.bigHits.length} big hits. `}
                <button
                  type="button"
                  className="btn btn-link btn-xs"
                  style={{ padding: 0, verticalAlign: 'baseline' }}
                  onClick={() => setShowAll((value) => !value)}
                >
                  {truncated
                    ? `Show all ${choice.bigHits.length}`
                    : `Show the ${MAX_TABLE_ROWS} biggest`}
                </button>
              </small>
            </p>
          )}
        </>
      )}
    </SubSection>
  );
}
