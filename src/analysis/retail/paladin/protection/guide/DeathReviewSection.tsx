import { formatDuration, formatNumber, formatPercentage } from 'common/format';
import { SpellLink } from 'interface';
import { GuideProps, PerformanceMark, SubSection } from 'interface/guide';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import {
  DEATH_WINDOW_MS,
  DeathReviewEntry,
  DeathVerdict,
} from 'analysis/retail/paladin/protection/modules/features/DeathReview';
import BenchmarkNote from './BenchmarkNote';

const VERDICT_PERF: Record<DeathVerdict, QualitativePerformance> = {
  avoidable: QualitativePerformance.Fail,
  unlucky: QualitativePerformance.Ok,
  mechanic: QualitativePerformance.Ok,
};

const VERDICT_LABEL: Record<DeathVerdict, string> = {
  avoidable: 'Avoidable',
  unlucky: 'Unlucky',
  mechanic: 'Mechanic',
};

function SpellList({ ids, empty }: { ids: number[]; empty: string }) {
  if (ids.length === 0) {
    return <>{empty}</>;
  }
  return (
    <>
      {ids.map((id, idx) => (
        <span key={id}>
          {idx > 0 && ', '}
          <SpellLink spell={id} />
        </span>
      ))}
    </>
  );
}

function DeathRow({ death }: { death: DeathReviewEntry }) {
  const physicalShare = death.totalDamage > 0 ? death.physicalDamage / death.totalDamage : 0;
  return (
    <li style={{ marginBottom: '0.75em' }}>
      <div>
        <PerformanceMark perf={VERDICT_PERF[death.verdict]} />{' '}
        <strong>
          {formatDuration(death.fightTime)} - {VERDICT_LABEL[death.verdict]}:
        </strong>{' '}
        {death.explanation}
      </div>
      <div>
        Last {DEATH_WINDOW_MS / 1000}s: <strong>{formatNumber(death.totalDamage)}</strong> damage
        {death.maxHitPoints > 0 && (
          <> ({formatPercentage(death.totalDamage / death.maxHitPoints, 0)}% of max HP)</>
        )}
        , {formatPercentage(physicalShare, 0)}% physical / {formatPercentage(1 - physicalShare, 0)}%
        magic.
        {death.topAbilities.length > 0 && (
          <>
            {' '}
            Top:{' '}
            {death.topAbilities.map((a, idx) => (
              <span key={a.spellId}>
                {idx > 0 && ', '}
                <SpellLink spell={a.spellId}>{a.name}</SpellLink> {formatNumber(a.amount)} (
                {formatPercentage(a.amount / death.totalDamage, 0)}%)
              </span>
            ))}
            .
          </>
        )}
      </div>
      <div>
        Active:{' '}
        <SpellList ids={[...death.activeDefensives, ...death.activeExternals]} empty="nothing" />.
        Ready: <SpellList ids={death.readyDefensives} empty="nothing" />. Word of Glory:{' '}
        {death.wogAvailable ? 'available' : 'not available'}.
      </div>
    </li>
  );
}

/** Death review (B5): one line per death with a verdict and the numbers behind it. */
export default function DeathReviewSection({ modules }: GuideProps<typeof CombatLogParser>) {
  const deaths = modules.deathReview.deaths;
  return (
    <SubSection title="Deaths">
      <p>
        {modules.deathReview.isMythicPlus ? (
          <>
            <strong>Mythic+:</strong> most tank deaths happen at the start of a big pull or on a
            boss's tank hit. Have a major defensive ready for each big pull, and kite when your
            cooldowns are down.
          </>
        ) : (
          <>
            <strong>Raid:</strong> most tank deaths come from a known tank hit or a stacking debuff.
            Plan a defensive for each tank hit on the boss timer and taunt-swap on time.
          </>
        )}
      </p>
      <p>
        <strong>Deaths: {deaths.length}</strong>
        <BenchmarkNote
          context={modules.contentMode.benchmarkContext}
          metric="deaths"
          format={(v) => v.toFixed(1)}
        />
      </p>
      {deaths.length === 0 ? (
        <p>No deaths - nice.</p>
      ) : (
        <ul>
          {deaths.map((death) => (
            <DeathRow key={death.timestamp} death={death} />
          ))}
        </ul>
      )}
    </SubSection>
  );
}
