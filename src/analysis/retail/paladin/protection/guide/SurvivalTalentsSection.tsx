import { SpellLink } from 'interface';
import { GuideProps, SubSection } from 'interface/guide';
import CombatLogParser from 'analysis/retail/paladin/protection/CombatLogParser';

import { formatShare } from './percent';
import { getSurvivalTalents, TOP_PLAYER_SAMPLE_SIZE } from './survivalTalents';

/**
 * Lists the survival talents that top players take but this player skipped.
 * Data lives in `./survivalTalents.ts` and is gated by patch.
 */
export default function SurvivalTalentsSection({
  info,
}: Pick<GuideProps<typeof CombatLogParser>, 'info'>) {
  const data = getSurvivalTalents();
  const skipped = data.talents.filter(({ talent }) => !info.combatant.hasTalent(talent));

  return (
    <SubSection title="Survival talents">
      <p>
        These are the survival talents that the top {TOP_PLAYER_SAMPLE_SIZE} Mythic+ Protection
        Paladins take (patch {data.patch}). Trading a survival talent for damage is fine on farm
        content you already survive comfortably; on progression, take them back first.
      </p>
      {data.outdated && (
        <p>
          <small>
            This list was collected on patch {data.patch} and may be out of date for this log.
          </small>
        </p>
      )}
      {skipped.length === 0 ? (
        <p>You took every survival talent the top players take. Nice work.</p>
      ) : (
        <table className="table table-condensed">
          <thead>
            <tr>
              <th>Skipped talent</th>
              <th>What you lose</th>
              <th>Top players</th>
            </tr>
          </thead>
          <tbody>
            {skipped.map(({ talent, survival, value, takenBy }) => (
              <tr key={talent.id}>
                <td>
                  <SpellLink spell={talent} />
                </td>
                <td>
                  {survival} <small>({value})</small>
                </td>
                <td>
                  taken by {takenBy}/{TOP_PLAYER_SAMPLE_SIZE} (
                  {formatShare(takenBy, TOP_PLAYER_SAMPLE_SIZE)})
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </SubSection>
  );
}
