import { abilityToSpell } from 'common/abilityToSpell';
import { formatDuration, formatNumber, formatPercentage } from 'common/format';
import SPELLS from 'common/SPELLS/paladin';
import RESOURCE_TYPES from 'game/RESOURCE_TYPES';
import { ResourceLink, SpellLink } from 'interface';
import { BadColor, GoodColor, GuideProps, SubSection, useInfo } from 'interface/guide';
import DamageTakenPointChart, {
  TrackedHit,
} from 'interface/guide/components/DamageTakenPointChart';
import Explanation from 'interface/guide/components/Explanation';
import ExplanationRow from 'interface/guide/components/ExplanationRow';
import { Highlight } from 'interface/Highlight';
import PerformancePercentage from 'analysis/retail/demonhunter/shared/guide/PerformancePercentage';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import uptimeBarSubStatistic from 'parser/ui/UptimeBarSubStatistic';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import BenchmarkNote, { formatBenchmarkPercent } from './BenchmarkNote';

function HitTooltipContent({ hit }: { hit: TrackedHit }) {
  const info = useInfo()!;
  const damage = hit.event.amount + (hit.event.absorbed || 0);
  return (
    <div>
      <div>
        <strong>Time:</strong> {formatDuration(hit.event.timestamp - info.fightStart)}
      </div>
      <div>
        <strong>Shield of the Righteous:</strong>{' '}
        {hit.mitigated === QualitativePerformance.Fail ? 'down' : 'up'}
      </div>
      <div>
        You took <strong>{formatNumber(damage)}</strong> from{' '}
        <SpellLink spell={abilityToSpell(hit.event.ability)}>{hit.event.ability.name}</SpellLink>.
      </div>
    </div>
  );
}

export default function ShieldOfTheRighteousSection({
  modules,
  info,
}: GuideProps<typeof CombatLogParser>) {
  const sotr = modules.shieldOfTheRighteous;
  const holyPower = modules.holyPowerTracker;
  const thresholds = sotr.unmitigatedThresholds;
  const coveredGoal = formatPercentage(1 - thresholds.good, 0);
  const contentLabel = sotr.isMythicPlus ? 'Mythic+' : 'raid';

  const uptimeBar = uptimeBarSubStatistic(
    { start_time: info.fightStart, end_time: info.fightEnd },
    {
      spells: [SPELLS.SHIELD_OF_THE_RIGHTEOUS_BUFF],
      uptimes: sotr.uptimes,
      color: GoodColor,
    },
  );

  const biggest = sotr.biggestUnmitigatedHits;

  return (
    <SubSection title="Shield of the Righteous">
      <ExplanationRow>
        <Explanation>
          <p>
            <strong>
              Keep <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} /> up whenever you're taking
              melee hits.
            </strong>{' '}
            Its buff adds a lot of armor, and armor only reduces direct physical damage such as boss
            and trash melee. That is the damage that kills tanks fastest.
          </p>
          <p>
            Spend <ResourceLink id={RESOURCE_TYPES.HOLY_POWER.id} /> on{' '}
            <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} /> as soon as you have 3, and never
            sit at 5. Holy Power you can't spend is a missed shield.
          </p>
          <p>
            Aim for at least <strong>{coveredGoal}%</strong> of physical hits covered in{' '}
            {contentLabel}. Red dots on the chart are hits you took without it.
          </p>
        </Explanation>
        <div>
          <p>
            <strong>Physical hits taken without the buff:</strong>{' '}
            <PerformancePercentage
              performance={sotr.coveragePerformance}
              perfectPercentage={thresholds.perfect}
              goodPercentage={thresholds.good}
              okPercentage={thresholds.ok}
              percentage={sotr.unmitigatedHitRatio}
              flatAmount={sotr.unmitigatedHits}
            />{' '}
            of {sotr.totalHits}.
          </p>
          <strong>
            Uptime: {formatPercentage(sotr.uptimePercent, 1)}% of the fight. You covered{' '}
            {sotr.sotrHits} / {sotr.totalHits} physical hits (
            {formatPercentage(sotr.coveredHitRatio, 0)}%)
          </strong>
          <BenchmarkNote
            context={modules.contentMode.benchmarkContext}
            metric="sotrCoverage"
            format={formatBenchmarkPercent}
          />
          <strong>.</strong>
          {uptimeBar}
          <strong>Physical hits taken</strong>{' '}
          <small>
            - without the buff in{' '}
            <Highlight color={BadColor} textColor="white">
              red
            </Highlight>
            , with it in{' '}
            <Highlight color={GoodColor} textColor="white">
              green
            </Highlight>
          </small>
          <DamageTakenPointChart hits={sotr.hits} tooltip={HitTooltipContent} />
          {biggest.length > 0 && (
            <>
              <strong>Biggest hits without the buff</strong>
              <ul>
                {biggest.map((hit) => (
                  <li key={`${hit.event.timestamp}-${hit.event.ability.guid}`}>
                    {formatDuration(hit.event.timestamp - info.fightStart)}:{' '}
                    <strong>{formatNumber(hit.event.amount + (hit.event.absorbed || 0))}</strong>{' '}
                    from{' '}
                    <SpellLink spell={abilityToSpell(hit.event.ability)}>
                      {hit.event.ability.name}
                    </SpellLink>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p>
            You sat at max <ResourceLink id={RESOURCE_TYPES.HOLY_POWER.id} /> for{' '}
            <strong>{(holyPower.timeAtCap / 1000).toFixed(1)} sec</strong> and wasted{' '}
            <strong>{holyPower.wasted}</strong> <ResourceLink id={RESOURCE_TYPES.HOLY_POWER.id} />.
            Time at cap is time you could have pressed{' '}
            <SpellLink spell={SPELLS.SHIELD_OF_THE_RIGHTEOUS} />.
          </p>
          <p>
            <small>
              {formatPercentage(modules.noDamageSOTR.sotrCastToHitRatio, 0)}% of your casts hit an
              enemy. A miss still gives you the armor, but you lose its damage.
            </small>
          </p>
        </div>
      </ExplanationRow>
    </SubSection>
  );
}
