# Protection Paladin benchmarks

`prot-paladin.ts` pulls the top Protection Paladin logs from the Warcraft Logs v2 API and writes median survivability numbers to `src/analysis/retail/paladin/protection/benchmarks/<patch>.json`. The Guide compares a player's grades against these medians.

Run it **once per patch**, commit the JSON, and register it. It is not called at runtime.

## What it pulls

- Top 10 Protection Paladin `characterRankings` per boss on Mythic for Venomous Abyss (encounter ids read from `src/game/raids/venomous_abyss/`) and the Unbinding of Kith'ix (read from any `src/game/raids/*kith*` folder, or passed with `--kithix-encounters`).
- Top 10 per dungeon for Mythic+ (encounter ids read from `src/game/raids/mythicplusseasontwo/`, override with `--mplus-encounters`).

For each ranked fight it computes:

| Field           | Meaning                                                                                                                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sotrCoverage`  | % of direct physical hits taken while Shield of the Righteous (132403) was up. Only hits from the fight's enemy NPCs count; friendly, environmental and ignored abilities are left out, as in the Guide                                                         |
| `adCpm`         | Ardent Defender (31850) casts per minute                                                                                                                                                                                                                        |
| `goakCpm`       | Guardian of Ancient Kings (86659) casts per minute                                                                                                                                                                                                              |
| `wogCpm`        | Word of Glory (85673) casts per minute                                                                                                                                                                                                                          |
| `wogAbove70Pct` | % of self-cast Word of Glory heals where your health before the heal (`hitPoints - amount` on the heal event) was 70% or more. Each cast pairs with at most one self-heal within 100 ms, in either order. Heals on allies and procs without a cast are left out |
| `dtps`          | Damage taken per second (amount + absorbed)                                                                                                                                                                                                                     |
| `deaths`        | Deaths per fight (per key for M+)                                                                                                                                                                                                                               |

It writes the median of each metric for `raid`, `mplus` and `overall`, plus the sample size per context. The type lives in `src/analysis/retail/paladin/protection/benchmarks/types.ts`.

## Running it

1. Create an API client at https://www.warcraftlogs.com/api/clients/ (any redirect URL; only the client-credentials flow is used).
2. Run:

   ```bash
   WCL_CLIENT_ID=... WCL_CLIENT_SECRET=... pnpm run benchmarks:prot-paladin -- --patch 12.1.7
   ```

   Never commit, log or paste the client id or secret.

3. Import the generated file in `src/analysis/retail/paladin/protection/benchmarks/index.ts` and add it to `REGISTRY` (the comment there shows how).

Options (`--help` lists them all):

- `--patch <x.y.z>` patch label for the output file (default `12.1.7`)
- `--top <n>` rankings per encounter (default 10)
- `--kithix-encounters <ids>` add Kith'ix encounter ids if the raid is not in `src/game/raids/` yet
- `--raid-encounters <ids>` / `--mplus-encounters <ids>` replace the default encounter lists
- `--raid-metric <metric>` / `--mplus-metric <metric>` WCL ranking metric (defaults `dps` and `playerscore`)
- `--skip-raid` / `--skip-mplus` pull only one context

A full run makes several requests per fight, so it uses a fair share of the hourly WCL API points. On HTTP 429 it waits and retries.
