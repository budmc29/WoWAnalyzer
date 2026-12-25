import { formatThousands } from 'common/format';
import rankingColor from 'common/getRankingColor';
import { RoundedPanel, SideBySidePanels } from 'interface/guide/components/GuideDivs';
import { formatRatio } from './percent';
import useParse from './useParse';

interface ParseStatProps {
  percentile: number;
  rank: number;
  outOf: number;
  label: string;
  note?: string;
}

function ParseStat({ percentile, rank, outOf, label, note }: ParseStatProps) {
  return (
    <RoundedPanel>
      <div>
        <strong className={rankingColor(percentile / 100)} style={{ fontSize: '2em' }}>
          {formatRatio(percentile / 100)}
        </strong>{' '}
        <strong>{label}</strong>
        <div>
          <small>
            Rank {formatThousands(rank)} of {formatThousands(outOf)}.{note && ` ${note}`}
          </small>
        </div>
      </div>
    </RoundedPanel>
  );
}

const MESSAGES = {
  loading: 'Loading your DPS parse...',
  unranked: 'Warcraft Logs has no DPS parse for this run (yet).',
  hidden: 'Your DPS parse is hidden on Warcraft Logs.',
  error: 'Could not load your DPS parse from Warcraft Logs.',
};

/** Your Warcraft Logs DPS percentile for this run, in your bracket and overall. */
export default function ParsePanel() {
  const state = useParse();
  if (state.status !== 'ranked') {
    return (
      <p>
        <small>{MESSAGES[state.status]}</small>
      </p>
    );
  }

  const { dps, overall, bracket, isMythicPlus } = state.parse;
  return (
    <div>
      <p>
        <strong>DPS parse for the whole run</strong> ({formatThousands(dps)} DPS as Warcraft Logs
        ranks it)
      </p>
      <SideBySidePanels>
        {bracket && (
          <ParseStat
            {...bracket}
            label={
              isMythicPlus
                ? `against other +${bracket.value} keys`
                : `in your item level bracket (${bracket.value})`
            }
            note={
              isMythicPlus
                ? 'Warcraft Logs brackets Mythic+ by key level, not item level.'
                : undefined
            }
          />
        )}
        <ParseStat
          {...overall}
          label="overall"
          note={isMythicPlus ? 'Higher keys rank first here, whatever your DPS.' : undefined}
        />
      </SideBySidePanels>
    </div>
  );
}
