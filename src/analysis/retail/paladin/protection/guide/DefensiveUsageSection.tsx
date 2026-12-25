import { formatDuration } from 'common/format';
import SPELLS from 'common/SPELLS/paladin';
import Spell from 'common/SPELLS/Spell';
import TALENTS from 'common/TALENTS/paladin';
import { SpellLink } from 'interface';
import { GuideProps, PerformanceMark, SubSection } from 'interface/guide';
import CastEfficiencyPanel from 'interface/guide/components/CastEfficiencyPanel';
import Explanation from 'interface/guide/components/Explanation';
import Combatant from 'parser/core/Combatant';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import { getLayOnHandsSpell } from 'analysis/retail/paladin/shared/constants';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';
import BenchmarkNote from './BenchmarkNote';
import { formatShare } from './percent';
import {
  BIG_PULL_MIN_ENEMIES,
  MajorDefensiveKey,
} from 'analysis/retail/paladin/protection/modules/features/DefensivesPerPull';

/**
 * Holy Armaments under its `Abilities` primary id (Sacred Weapon, 432472), which is the id
 * `SpellUsable` emits cooldown updates under and `CooldownBar` filters on. The talent id
 * (432459) would show an empty "never used" bar. Name and icon stay Holy Armaments.
 */
const HOLY_ARMAMENTS_COOLDOWN: Spell = {
  id: SPELLS.SACRED_WEAPON_TALENT.id,
  name: TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT.name,
  icon: TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT.icon,
};

/**
 * Spells to list, each as the id its `Abilities` entry is keyed on. Holy Bulwark is listed as
 * Holy Armaments because it shares its charges with Sacred Weapon.
 */
const defensiveSpells = (combatant: Combatant): Spell[] => [
  TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT,
  ...(combatant.hasTalent(TALENTS.ARDENT_DEFENDER_TALENT) ? [TALENTS.ARDENT_DEFENDER_TALENT] : []),
  ...(combatant.hasTalent(TALENTS.SENTINEL_TALENT) ? [SPELLS.SENTINEL] : []),
  ...(combatant.hasTalent(TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT)
    ? [HOLY_ARMAMENTS_COOLDOWN]
    : []),
  SPELLS.DIVINE_SHIELD,
  ...(combatant.hasTalent(TALENTS.LAY_ON_HANDS_TALENT) ? [getLayOnHandsSpell(combatant)] : []),
  ...(combatant.hasTalent(TALENTS.BLESSING_OF_SPELLWARDING_TALENT)
    ? [TALENTS.BLESSING_OF_SPELLWARDING_TALENT]
    : []),
  ...(combatant.hasTalent(TALENTS.BLESSING_OF_SACRIFICE_TALENT)
    ? [TALENTS.BLESSING_OF_SACRIFICE_TALENT]
    : []),
];

const MAJOR_SPELLS: Record<MajorDefensiveKey, Spell> = {
  ad: TALENTS.ARDENT_DEFENDER_TALENT,
  goak: TALENTS.GUARDIAN_OF_ANCIENT_KINGS_TALENT,
  sentinel: SPELLS.SENTINEL,
};

const cellStyle = { padding: '0 1em 0.25em 0', verticalAlign: 'top' } as const;

/** Top-10 benchmark metric per defensive, where the benchmark file has one. */
const BENCHMARK_METRIC: Partial<Record<MajorDefensiveKey, 'adCpm' | 'goakCpm'>> = {
  ad: 'adCpm',
  goak: 'goakCpm',
};

/**
 * Major defensive casts per minute (raid and M+) and, in Mythic+, per dungeon pull. Without a
 * pull list, the per-minute line stands in for "per pull".
 */
function DefensivesPerPullPanel({ modules, info }: GuideProps<typeof CombatLogParser>) {
  const perPull = modules.defensivesPerPull;
  if (!perPull.active) {
    return null;
  }
  const context = modules.contentMode.benchmarkContext;
  const spells = perPull.tracked.map((key) => ({ key, spell: MAJOR_SPELLS[key] }));
  const perMinute = (
    <p>
      <strong>Casts per minute:</strong>{' '}
      {spells.map(({ key, spell }, idx) => {
        const metric = BENCHMARK_METRIC[key];
        return (
          <span key={key}>
            {idx > 0 && ', '}
            <SpellLink spell={spell} /> {perPull.castsPerMinute(key).toFixed(2)}
            {metric && <BenchmarkNote context={context} metric={metric} />}
          </span>
        );
      })}
      .
      {perPull.isMythicPlus && !perPull.hasPulls && (
        <small> This log has no pull list, so casts per minute stand in for casts per pull.</small>
      )}
    </p>
  );

  if (!perPull.isMythicPlus || !perPull.hasPulls) {
    return perMinute;
  }

  const missed = perPull.bigPullsWithoutDefensive;
  return (
    <>
      {perMinute}
      <p>
        <strong>Major defensives per pull.</strong> Big pulls (a boss, or at least{' '}
        {BIG_PULL_MIN_ENEMIES} enemies) should get at least one.{' '}
        <PerformanceMark
          perf={missed.length === 0 ? QualitativePerformance.Good : QualitativePerformance.Fail}
        />{' '}
        <strong>{missed.length}</strong> of {perPull.bigPulls.length} big pulls (
        {formatShare(missed.length, perPull.bigPulls.length)}) had a major defensive ready, none
        already up at the first hit, and you pressed none. A defensive pressed just before the pull
        still counts when it was up at the first hit.
      </p>
      <table>
        <thead>
          <tr>
            <th style={cellStyle}>Pull</th>
            <th style={cellStyle}>Start</th>
            <th style={cellStyle}>Enemies</th>
            {spells.map(({ key, spell }) => (
              <th key={key} style={cellStyle}>
                <SpellLink spell={spell} />
              </th>
            ))}
            <th style={cellStyle} />
          </tr>
        </thead>
        <tbody>
          {perPull.pulls.map((pull) => {
            const flagged = missed.includes(pull);
            return (
              <tr key={pull.id}>
                <td style={cellStyle}>{pull.isBig ? <strong>{pull.name}</strong> : pull.name}</td>
                <td style={cellStyle}>{formatDuration(pull.start - info.fightStart)}</td>
                <td style={cellStyle}>{pull.isBoss ? 'boss' : (pull.enemies ?? '?')}</td>
                {spells.map(({ key }) => (
                  <td key={key} style={cellStyle}>
                    {pull.casts[key]}
                  </td>
                ))}
                <td style={cellStyle}>
                  {flagged && (
                    <>
                      <PerformanceMark perf={QualitativePerformance.Fail} /> big pull, nothing
                      pressed
                    </>
                  )}
                  {!flagged && pull.coveredAtStart && <>covered at pull</>}
                  {!flagged && !pull.coveredAtStart && pull.divineShieldUsed && (
                    <>Divine Shield used</>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/**
 * Casts used vs possible casts for each major defensive over the selected fight (or pull).
 * In Mythic+ it also shows the major defensives pressed per dungeon pull.
 */
export default function DefensiveUsageSection(props: GuideProps<typeof CombatLogParser>) {
  const { info } = props;
  if (!info?.combatant) {
    return null;
  }
  return (
    <SubSection title="Defensive casts used vs possible">
      <Explanation>
        <p>
          Each bar shows how many times you pressed a major defensive against how many times it was
          ready in this fight. An unused cooldown protects no one: if a defensive sat ready for most
          of the fight, plan where to press it next time. Holy Bulwark shares its charges with
          Sacred Weapon, so they are counted together as{' '}
          {TALENTS.HOLY_ARMAMENTS_PROTECTION_TALENT.name}.
        </p>
      </Explanation>
      <DefensivesPerPullPanel {...props} />
      {defensiveSpells(info.combatant).map((spell) => (
        <CastEfficiencyPanel key={spell.id} spell={spell} useSpellLink useThresholds />
      ))}
    </SubSection>
  );
}
