/**
 * Pulls top Protection Paladin logs from the Warcraft Logs v2 API and writes
 * median survivability benchmarks to
 * `src/analysis/retail/paladin/protection/benchmarks/<patch>.json`.
 *
 * Run once per patch, not live. See `scripts/benchmarks/README.md`.
 *
 *   WCL_CLIENT_ID=... WCL_CLIENT_SECRET=... pnpm run benchmarks:prot-paladin -- --patch 12.1.7
 */
import fs from 'fs';
import path from 'path';
import type {
  BenchmarkContext,
  BenchmarkMedians,
  Benchmarks,
} from '../../src/analysis/retail/paladin/protection/benchmarks/types';
// Same list the Guide's `shouldIgnore` uses for SotR coverage (a plain number[] with no imports).
import IGNORED_ABILITIES from '../../src/parser/shared/modules/hit-tracking/IgnoredAbilities';

const TOKEN_URL = 'https://www.warcraftlogs.com/oauth/token';
const API_URL = 'https://www.warcraftlogs.com/api/v2/client';

const RAIDS_DIR = './src/game/raids';
const VENOMOUS_ABYSS_DIR = `${RAIDS_DIR}/venomous_abyss`;
const MYTHIC_PLUS_DIR = `${RAIDS_DIR}/mythicplusseasontwo`;
const OUTPUT_DIR = './src/analysis/retail/paladin/protection/benchmarks';

// Spell ids, verified against src/common/SPELLS/paladin.ts and src/common/TALENTS/paladin.ts.
const SHIELD_OF_THE_RIGHTEOUS_BUFF = 132403;
const ARDENT_DEFENDER = 31850;
const GUARDIAN_OF_ANCIENT_KINGS = 86659;
/** Guardian of Ancient Kings cast id when Queens replaces Kings; counted with Kings, as in the Guide. */
const GUARDIAN_OF_ANCIENT_KINGS_QUEEN = 212641;
const WORD_OF_GLORY = 85673;

const PHYSICAL_SCHOOL = 1;
const MELEE_ABILITY_ID = 1;
/** Same as WOG_HIGH_HP_THRESHOLD in modules/spells/WordOfGlory.tsx: pre-heal HP at or above this. */
const WOG_HIGH_HP_THRESHOLD = 0.7;
/** Same as WordOfGlory.tsx: a cast and its heal land within this window. */
const WOG_SAME_CAST_WINDOW_MS = 100;

const DIFFICULTY_MYTHIC = 5;
const DIFFICULTY_MYTHIC_PLUS = 10;

// TODO: the Unbinding of Kith'ix raid is being added under src/game/raids/ in a
// separate change. Until then its encounter ids are auto-discovered from any
// src/game/raids/*kith* folder, or can be passed with --kithix-encounters.
const KITHIX_ENCOUNTER_IDS: number[] = [];

interface Options {
  patch: string;
  top: number;
  raidMetric: string;
  mplusMetric: string;
  raidEncounters: number[];
  mplusEncounters: number[];
  skipMplus: boolean;
  skipRaid: boolean;
  output?: string;
}

interface Sample {
  context: Exclude<BenchmarkContext, 'overall'>;
  label: string;
  metrics: BenchmarkMedians;
}

// ---------------------------------------------------------------------------
// CLI

const HELP = `Usage: pnpm run benchmarks:prot-paladin -- [options]

Required environment:
  WCL_CLIENT_ID, WCL_CLIENT_SECRET   Warcraft Logs API client (https://www.warcraftlogs.com/api/clients/)

Options:
  --patch <x.y.z>               Patch label for the output file (default 12.1.7)
  --top <n>                     Rankings to sample per encounter (default 10)
  --raid-encounters <ids>       Comma-separated raid encounter ids (default: Venomous Abyss + Kith'ix from src/game/raids)
  --kithix-encounters <ids>     Extra raid encounter ids for the Unbinding of Kith'ix
  --mplus-encounters <ids>      Comma-separated M+ dungeon encounter ids (default: src/game/raids/mythicplusseasontwo)
  --raid-metric <metric>        WCL ranking metric for raid (default dps)
  --mplus-metric <metric>       WCL ranking metric for M+ (default playerscore)
  --skip-raid / --skip-mplus    Only pull one context
  --output <file>               Override output path
  --help                        Show this message
`;

function parseIds(value: string | undefined, flag: string): number[] {
  if (!value) {
    throw new Error(`${flag} needs a comma-separated list of encounter ids`);
  }
  const ids = value.split(',').map((part) => Number(part.trim()));
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new Error(`${flag}: invalid encounter id list "${value}"`);
  }
  return ids;
}

/** Reads every `id: <number>` from the TypeScript files of a raid folder. */
function readEncounterIds(dir: string): number[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const ids = new Set<number>();
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.ts')) {
      continue;
    }
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const match of source.matchAll(/\bid:\s*(\d+)/g)) {
      ids.add(Number(match[1]));
    }
  }
  return [...ids];
}

function discoverKithixEncounterIds(): number[] {
  if (!fs.existsSync(RAIDS_DIR)) {
    return [];
  }
  return fs
    .readdirSync(RAIDS_DIR)
    .filter((name) => /kith/i.test(name))
    .flatMap((name) => readEncounterIds(path.join(RAIDS_DIR, name)));
}

function parseArgs(argv: string[]): Options | null {
  let raidEncounters: number[] | undefined;
  const kithix: number[] = [...KITHIX_ENCOUNTER_IDS];
  const options: Options = {
    patch: '12.1.7',
    top: 10,
    raidMetric: 'dps',
    mplusMetric: 'playerscore',
    raidEncounters: [],
    mplusEncounters: readEncounterIds(MYTHIC_PLUS_DIR),
    skipMplus: false,
    skipRaid: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case '--':
        break;
      case '--help':
      case '-h':
        return null;
      case '--patch':
        options.patch = next() ?? options.patch;
        break;
      case '--top':
        options.top = Number(next());
        break;
      case '--raid-encounters':
        raidEncounters = parseIds(next(), arg);
        break;
      case '--kithix-encounters':
        kithix.push(...parseIds(next(), arg));
        break;
      case '--mplus-encounters':
        options.mplusEncounters = parseIds(next(), arg);
        break;
      case '--raid-metric':
        options.raidMetric = next() ?? options.raidMetric;
        break;
      case '--mplus-metric':
        options.mplusMetric = next() ?? options.mplusMetric;
        break;
      case '--skip-raid':
        options.skipRaid = true;
        break;
      case '--skip-mplus':
        options.skipMplus = true;
        break;
      case '--output':
        options.output = next();
        break;
      default:
        throw new Error(`Unknown argument "${arg}". Run with --help.`);
    }
  }

  if (!/^\d+\.\d+(\.\d+)?$/.test(options.patch)) {
    throw new Error(`--patch must look like 12.1.7, got "${options.patch}"`);
  }
  if (!Number.isInteger(options.top) || options.top <= 0 || options.top > 100) {
    throw new Error('--top must be an integer between 1 and 100');
  }

  const kithixIds = kithix.length > 0 ? kithix : discoverKithixEncounterIds();
  if (kithixIds.length === 0 && !raidEncounters && !options.skipRaid) {
    console.warn(
      "warning: no Unbinding of Kith'ix encounter ids found; pass --kithix-encounters <id> to include it.",
    );
  }
  options.raidEncounters = [
    ...new Set(raidEncounters ?? [...readEncounterIds(VENOMOUS_ABYSS_DIR), ...kithixIds]),
  ];
  return options;
}

// ---------------------------------------------------------------------------
// Warcraft Logs API

async function getAccessToken(clientId: string, clientSecret: string): Promise<string> {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!response.ok) {
    // Do not echo the response body or credentials; the status is enough.
    throw new Error(
      `OAuth token request failed with HTTP ${response.status}. Check WCL_CLIENT_ID / WCL_CLIENT_SECRET.`,
    );
  }
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error('OAuth token response did not contain an access_token.');
  }
  return json.access_token;
}

function createClient(token: string) {
  return async function query<T>(gql: string, variables: Record<string, unknown>): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: gql, variables }),
      });
      if (response.status === 429 && attempt < 3) {
        const waitSeconds = Number(response.headers.get('retry-after')) || 60;
        console.warn(`rate limited, waiting ${waitSeconds}s...`);
        await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
        continue;
      }
      if (!response.ok) {
        throw new Error(`WCL API request failed with HTTP ${response.status}`);
      }
      const json = (await response.json()) as { data?: T; errors?: { message: string }[] };
      if (json.errors?.length) {
        throw new Error(`WCL API error: ${json.errors.map((e) => e.message).join('; ')}`);
      }
      if (!json.data) {
        throw new Error('WCL API returned no data');
      }
      return json.data;
    }
  };
}

type Query = ReturnType<typeof createClient>;

interface Ranking {
  name: string;
  server?: { name?: string };
  report: { code: string; fightID: number };
}

interface WclEvent {
  timestamp: number;
  type: string;
  sourceID?: number;
  targetID?: number;
  abilityGameID?: number;
  amount?: number;
  absorbed?: number;
  tick?: boolean;
  hitPoints?: number;
  maxHitPoints?: number;
}

interface Actor {
  id: number;
  name: string;
  server?: string;
  subType?: string;
}

const RANKINGS_QUERY = `
query Rankings($encounterId: Int!, $difficulty: Int!, $metric: CharacterRankingMetricType!) {
  worldData {
    encounter(id: $encounterId) {
      name
      characterRankings(
        className: "Paladin"
        specName: "Protection"
        difficulty: $difficulty
        metric: $metric
        page: 1
      )
    }
  }
}`;

const FIGHT_QUERY = `
query Fight($code: String!, $fightId: Int!) {
  reportData {
    report(code: $code) {
      fights(fightIDs: [$fightId]) { id startTime endTime enemyNPCs { id } }
      masterData {
        actors(type: "Player") { id name server subType }
        abilities { gameID type }
      }
    }
  }
}`;

const EVENTS_QUERY = `
query Events(
  $code: String!
  $fightId: Int!
  $startTime: Float!
  $endTime: Float!
  $dataType: EventDataType!
  $sourceId: Int
  $abilityId: Float
) {
  reportData {
    report(code: $code) {
      events(
        fightIDs: [$fightId]
        startTime: $startTime
        endTime: $endTime
        dataType: $dataType
        sourceID: $sourceId
        abilityID: $abilityId
        includeResources: true
        limit: 10000
      ) {
        data
        nextPageTimestamp
      }
    }
  }
}`;

async function fetchRankings(
  query: Query,
  encounterId: number,
  difficulty: number,
  metric: string,
  top: number,
): Promise<{ encounterName: string; rankings: Ranking[] }> {
  const data = await query<{
    worldData: {
      encounter: { name: string; characterRankings: { rankings?: Ranking[] } | null } | null;
    };
  }>(RANKINGS_QUERY, { encounterId, difficulty, metric });
  const encounter = data.worldData.encounter;
  if (!encounter) {
    console.warn(`  encounter ${encounterId} not found on WCL, skipping`);
    return { encounterName: String(encounterId), rankings: [] };
  }
  return {
    encounterName: encounter.name,
    rankings: (encounter.characterRankings?.rankings ?? []).slice(0, top),
  };
}

async function fetchEvents(
  query: Query,
  code: string,
  fightId: number,
  startTime: number,
  endTime: number,
  dataType: string,
  sourceId?: number,
  abilityId?: number,
): Promise<WclEvent[]> {
  const events: WclEvent[] = [];
  let cursor: number | null = startTime;
  while (cursor !== null) {
    const data: {
      reportData: {
        report: { events: { data: WclEvent[]; nextPageTimestamp: number | null } };
      };
    } = await query(EVENTS_QUERY, {
      code,
      fightId,
      startTime: cursor,
      endTime,
      dataType,
      sourceId,
      abilityId,
    });
    const page = data.reportData.report.events;
    events.push(...page.data);
    cursor = page.nextPageTimestamp ?? null;
  }
  return events;
}

// ---------------------------------------------------------------------------
// Metrics

/** Builds [start, end) intervals for a self-buff from apply/remove events. */
function buffIntervals(
  events: WclEvent[],
  actorId: number,
  fightStart: number,
  fightEnd: number,
): [number, number][] {
  const intervals: [number, number][] = [];
  let activeSince: number | null = null;
  let seenAny = false;
  for (const event of events) {
    if (event.targetID !== actorId) {
      continue;
    }
    if (event.type === 'applybuff') {
      seenAny = true;
      activeSince ??= event.timestamp;
    } else if (event.type === 'refreshbuff') {
      if (!seenAny) {
        activeSince = fightStart;
      }
      seenAny = true;
    } else if (event.type === 'removebuff') {
      // A remove with no prior apply means the buff was up at pull.
      const start: number = activeSince ?? (seenAny ? event.timestamp : fightStart);
      intervals.push([start, event.timestamp]);
      activeSince = null;
      seenAny = true;
    }
  }
  if (activeSince !== null) {
    intervals.push([activeSince, fightEnd]);
  }
  return intervals;
}

function isWithin(intervals: [number, number][], timestamp: number): boolean {
  return intervals.some(([start, end]) => timestamp >= start && timestamp < end);
}

/**
 * Keeps the heals that pair with a cast within `windowMs`, in either order. Each cast is used at
 * most once: a heal takes the nearest unused cast in the window.
 */
function pairOneToOne(heals: WclEvent[], casts: WclEvent[], windowMs: number): WclEvent[] {
  const sortedCasts = [...casts].sort((a, b) => a.timestamp - b.timestamp);
  const used = new Set<number>();
  const paired: WclEvent[] = [];
  for (const heal of [...heals].sort((a, b) => a.timestamp - b.timestamp)) {
    let best = -1;
    let bestGap = Infinity;
    sortedCasts.forEach((cast, idx) => {
      const gap = Math.abs(cast.timestamp - heal.timestamp);
      if (!used.has(idx) && gap <= windowMs && gap < bestGap) {
        best = idx;
        bestGap = gap;
      }
    });
    if (best >= 0) {
      used.add(best);
      paired.push(heal);
    }
  }
  return paired;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function computeFightMetrics(
  query: Query,
  ranking: Ranking,
): Promise<BenchmarkMedians | null> {
  const { code, fightID } = ranking.report;
  const fightData = await query<{
    reportData: {
      report: {
        fights: {
          id: number;
          startTime: number;
          endTime: number;
          enemyNPCs?: { id: number }[] | null;
        }[];
        masterData: { actors: Actor[]; abilities: { gameID: number; type: string | number }[] };
      };
    };
  }>(FIGHT_QUERY, { code, fightId: fightID });
  const report = fightData.reportData.report;
  const fight = report.fights[0];
  if (!fight) {
    return null;
  }

  const serverName = ranking.server?.name?.replace(/\s|'/g, '').toLowerCase();
  const candidates = report.masterData.actors.filter((actor) => actor.name === ranking.name);
  const actor =
    candidates.find(
      (candidate) => candidate.server?.replace(/\s|'/g, '').toLowerCase() === serverName,
    ) ?? candidates[0];
  if (!actor) {
    return null;
  }

  const physicalAbilities = new Set(
    report.masterData.abilities
      .filter((ability) => Number(ability.type) === PHYSICAL_SCHOOL)
      .map((ability) => ability.gameID),
  );
  physicalAbilities.add(MELEE_ABILITY_ID);

  const { startTime, endTime } = fight;
  const durationMinutes = (endTime - startTime) / 60000;
  if (durationMinutes <= 0) {
    return null;
  }

  const [damageTaken, sotrBuffs, casts, deaths, wogHeals] = await Promise.all([
    fetchEvents(query, code, fightID, startTime, endTime, 'DamageTaken', actor.id),
    fetchEvents(
      query,
      code,
      fightID,
      startTime,
      endTime,
      'Buffs',
      actor.id,
      SHIELD_OF_THE_RIGHTEOUS_BUFF,
    ),
    fetchEvents(query, code, fightID, startTime, endTime, 'Casts', actor.id),
    fetchEvents(query, code, fightID, startTime, endTime, 'Deaths'),
    fetchEvents(query, code, fightID, startTime, endTime, 'Healing', actor.id, WORD_OF_GLORY),
  ]);

  const hits = damageTaken.filter(
    (event) => event.type === 'damage' && event.targetID === actor.id,
  );

  // SotR coverage: direct (non-tick) physical hits only, since armor does not reduce bleeds.
  // Zero-damage hits (dodges, parries, misses) are skipped, as in the Guide. Like the Guide's
  // `shouldIgnore`, only hits from the fight's enemy NPCs count (no friendly or environmental
  // sources, sourceID -1) and abilities on the shared ignore list are left out.
  const enemyIds = new Set((fight.enemyNPCs ?? []).map((npc) => npc.id));
  const ignoredAbilities = new Set(IGNORED_ABILITIES);
  const sotrIntervals = buffIntervals(sotrBuffs, actor.id, startTime, endTime);
  const physicalHits = hits.filter(
    (event) =>
      !event.tick &&
      (event.amount ?? 0) + (event.absorbed ?? 0) > 0 &&
      event.sourceID !== undefined &&
      enemyIds.has(event.sourceID) &&
      event.abilityGameID !== undefined &&
      !ignoredAbilities.has(event.abilityGameID) &&
      physicalAbilities.has(event.abilityGameID),
  );
  const coveredHits = physicalHits.filter((event) => isWithin(sotrIntervals, event.timestamp));

  const playerCasts = casts.filter((event) => event.type === 'cast' && event.sourceID === actor.id);
  const castsOf = (spellId: number) =>
    playerCasts.filter((event) => event.abilityGameID === spellId);
  const wogCasts = castsOf(WORD_OF_GLORY);
  // High-HP share, as in WordOfGlory.tsx: self-heals paired with a cast (procs without a cast and
  // heals on allies are left out), graded on health before the heal landed. Each cast pairs with
  // at most one self-heal, whichever event comes first.
  const wogSelfHeals = pairOneToOne(
    wogHeals.filter(
      (event) =>
        event.type === 'heal' &&
        event.sourceID === actor.id &&
        event.targetID === actor.id &&
        event.hitPoints !== undefined &&
        event.maxHitPoints !== undefined &&
        event.maxHitPoints > 0,
    ),
    wogCasts,
    WOG_SAME_CAST_WINDOW_MS,
  );
  const wogHighHp = wogSelfHeals.filter(
    (event) =>
      Math.min(1, (event.hitPoints! - (event.amount ?? 0)) / event.maxHitPoints!) >=
      WOG_HIGH_HP_THRESHOLD,
  );

  const totalDamage = hits.reduce(
    (sum, event) => sum + (event.amount ?? 0) + (event.absorbed ?? 0),
    0,
  );

  const metrics: BenchmarkMedians = {
    adCpm: round(castsOf(ARDENT_DEFENDER).length / durationMinutes, 3),
    goakCpm: round(
      (castsOf(GUARDIAN_OF_ANCIENT_KINGS).length +
        castsOf(GUARDIAN_OF_ANCIENT_KINGS_QUEEN).length) /
        durationMinutes,
      3,
    ),
    wogCpm: round(wogCasts.length / durationMinutes, 3),
    dtps: round(totalDamage / (durationMinutes * 60), 0),
    deaths: deaths.filter((event) => event.type === 'death' && event.targetID === actor.id).length,
  };
  if (physicalHits.length > 0) {
    metrics.sotrCoverage = round((coveredHits.length / physicalHits.length) * 100, 1);
  }
  if (wogSelfHeals.length > 0) {
    metrics.wogAbove70Pct = round((wogHighHp.length / wogSelfHeals.length) * 100, 1);
  }
  return metrics;
}

// ---------------------------------------------------------------------------
// Aggregation

function median(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

const METRIC_KEYS: (keyof BenchmarkMedians)[] = [
  'sotrCoverage',
  'adCpm',
  'goakCpm',
  'wogCpm',
  'wogAbove70Pct',
  'dtps',
  'deaths',
];

function aggregate(samples: Sample[]): BenchmarkMedians {
  const result: BenchmarkMedians = {};
  for (const key of METRIC_KEYS) {
    const values = samples
      .map((sample) => sample.metrics[key])
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const value = median(values);
    if (value !== undefined) {
      result[key] = round(value, 3);
    }
  }
  return result;
}

function buildBenchmarks(patch: string, samples: Sample[]): Benchmarks {
  const contexts: Record<BenchmarkContext, Sample[]> = {
    raid: samples.filter((sample) => sample.context === 'raid'),
    mplus: samples.filter((sample) => sample.context === 'mplus'),
    overall: samples,
  };
  const benchmarks: Benchmarks = {
    patch,
    generatedAt: new Date().toISOString(),
    sampleSize: {},
    medians: {},
  };
  for (const context of Object.keys(contexts) as BenchmarkContext[]) {
    benchmarks.sampleSize![context] = contexts[context].length;
    if (contexts[context].length > 0) {
      benchmarks.medians![context] = aggregate(contexts[context]);
    }
  }
  return benchmarks;
}

// ---------------------------------------------------------------------------
// Main

async function collect(
  query: Query,
  context: Sample['context'],
  encounterIds: number[],
  difficulty: number,
  metric: string,
  top: number,
): Promise<Sample[]> {
  const samples: Sample[] = [];
  for (const encounterId of encounterIds) {
    const { encounterName, rankings } = await fetchRankings(
      query,
      encounterId,
      difficulty,
      metric,
      top,
    );
    console.log(`[${context}] ${encounterName} (${encounterId}): ${rankings.length} rankings`);
    for (const ranking of rankings) {
      const label = `${ranking.name} ${ranking.report.code}#${ranking.report.fightID}`;
      try {
        const metrics = await computeFightMetrics(query, ranking);
        if (metrics) {
          samples.push({ context, label, metrics });
        } else {
          console.warn(`  skipped ${label}: fight or player not found`);
        }
      } catch (error) {
        console.warn(`  skipped ${label}: ${(error as Error).message}`);
      }
    }
  }
  return samples;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.log(HELP);
    return;
  }

  const clientId = process.env.WCL_CLIENT_ID;
  const clientSecret = process.env.WCL_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error(
      [
        'Missing Warcraft Logs API credentials.',
        '',
        'Set WCL_CLIENT_ID and WCL_CLIENT_SECRET in the environment. Create a client at',
        'https://www.warcraftlogs.com/api/clients/ (any redirect URL works; only the',
        'client-credentials flow is used). Do not commit or paste these values anywhere.',
        '',
        'Example:',
        '  WCL_CLIENT_ID=... WCL_CLIENT_SECRET=... pnpm run benchmarks:prot-paladin -- --patch 12.1.7',
      ].join('\n'),
    );
    process.exitCode = 1;
    return;
  }

  if (!options.skipRaid && options.raidEncounters.length === 0) {
    throw new Error('No raid encounter ids found. Pass --raid-encounters or --skip-raid.');
  }
  if (!options.skipMplus && options.mplusEncounters.length === 0) {
    throw new Error('No M+ encounter ids found. Pass --mplus-encounters or --skip-mplus.');
  }

  const query = createClient(await getAccessToken(clientId, clientSecret));

  const samples: Sample[] = [];
  if (!options.skipRaid) {
    samples.push(
      ...(await collect(
        query,
        'raid',
        options.raidEncounters,
        DIFFICULTY_MYTHIC,
        options.raidMetric,
        options.top,
      )),
    );
  }
  if (!options.skipMplus) {
    samples.push(
      ...(await collect(
        query,
        'mplus',
        options.mplusEncounters,
        DIFFICULTY_MYTHIC_PLUS,
        options.mplusMetric,
        options.top,
      )),
    );
  }

  if (samples.length === 0) {
    throw new Error('No fights produced data; not writing an empty benchmark file.');
  }

  const benchmarks = buildBenchmarks(options.patch, samples);
  const outputPath = options.output ?? path.join(OUTPUT_DIR, `${options.patch}.json`);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(benchmarks, null, 2)}\n`);
  console.log(`\nwrote ${outputPath} (${samples.length} fights)`);
  console.log(
    'Register it in src/analysis/retail/paladin/protection/benchmarks/index.ts to use it.',
  );
}

main().catch((error: unknown) => {
  console.error(`error: ${(error as Error).message}`);
  process.exitCode = 1;
});
