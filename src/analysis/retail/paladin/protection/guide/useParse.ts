import { useEffect, useState } from 'react';
import fetchWcl from 'common/fetchWclApi';
import { isMythicPlus } from 'common/isMythicPlus';
import { isHiddenParsesResponse, WCLParse, WCLParsesResponse } from 'common/WCL_TYPES';
import ZONES from 'game/ZONES';
import { useConfig } from 'interface/report/ConfigContext';
import { useFight } from 'interface/report/context/FightContext';
import { usePlayer } from 'interface/report/context/PlayerContext';
import { useReport } from 'interface/report/context/ReportContext';

export interface RunParse {
  dps: number;
  /** Percentile (0-100) and rank against every ranked run of this fight by your spec. */
  overall: { percentile: number; rank: number; outOf: number };
  /**
   * The same against runs in your own Warcraft Logs bracket: item level in raid, keystone level in
   * Mythic+. `value` is your item level or key level.
   */
  bracket?: { percentile: number; rank: number; outOf: number; value: number };
  isMythicPlus: boolean;
}

export type ParseState =
  | { status: 'loading' }
  | { status: 'unranked' | 'hidden' | 'error' }
  | { status: 'ranked'; parse: RunParse };

/** Asks WCL to rank each run inside its own bracket. */
const BRACKET_OWN = -1;

const toRank = ({ percentile, rank, outOf }: WCLParse) => ({ percentile, rank, outOf });

/** Your Warcraft Logs DPS ranking for the run being analyzed. */
export default function useParse(): ParseState {
  const { report } = useReport();
  const { fight } = useFight();
  const { player } = usePlayer();
  const { wclSpecName } = useConfig().spec;
  const [state, setState] = useState<ParseState>({ status: 'loading' });

  const reportCode = report.code;
  const { id: fightId, boss } = fight;
  const mythicPlus = isMythicPlus(fight);
  const zone = ZONES.find(({ encounters }) => encounters.some(({ id }) => id === boss))?.id;
  const character = report.exportedCharacters?.find(({ name }) => name === player.name);
  const { name, server, region } = character ?? {};

  useEffect(() => {
    let cancelled = false;
    const fetchParse = async (bracket?: number): Promise<WCLParse | 'hidden' | null> => {
      const parses = await fetchWcl<WCLParsesResponse>(
        `parses/character/${encodeURIComponent(name!)}/${encodeURIComponent(server!)}/${region}`,
        {
          metric: 'dps',
          zone,
          encounter: boss,
          timeframe: 'historical',
          partition: -1,
          bracket,
        },
      );
      if (isHiddenParsesResponse(parses)) {
        return 'hidden';
      }
      return (
        parses.find(
          (parse) =>
            parse.reportID === reportCode &&
            parse.fightID === fightId &&
            parse.spec === wclSpecName,
        ) ?? null
      );
    };

    const load = async (): Promise<ParseState> => {
      if (!name || !server || !region || !boss) {
        return { status: 'unranked' };
      }
      const [overall, bracket] = await Promise.all([
        fetchParse(),
        // The overall ranking is still worth showing when only this one fails.
        fetchParse(BRACKET_OWN).catch(() => null),
      ]);
      if (overall === 'hidden') {
        return { status: 'hidden' };
      }
      if (overall === null) {
        return { status: 'unranked' };
      }
      return {
        status: 'ranked',
        parse: {
          dps: overall.total,
          overall: toRank(overall),
          bracket:
            bracket && bracket !== 'hidden'
              ? { ...toRank(bracket), value: bracket.ilvlKeyOrPatch }
              : undefined,
          isMythicPlus: mythicPlus,
        },
      };
    };

    setState({ status: 'loading' });
    load()
      .catch((): ParseState => ({ status: 'error' }))
      .then((next) => {
        if (!cancelled) {
          setState(next);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [name, server, region, zone, boss, reportCode, fightId, wclSpecName, mythicPlus]);

  return state;
}
