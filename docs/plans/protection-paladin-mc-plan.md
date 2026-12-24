# Protection Paladin: full Midnight support and survivability coach

## Goal
Make the Protection Paladin analyzer fully correct for patch 12.1.7, then add a survivability coach to the Guide. The coach should teach a tank how to stay alive in raid and M+:
- which defensive to press (Ardent Defender or Guardian of Ancient Kings)
- Shield of the Righteous and Word of Glory discipline
- whether each death was avoidable
- when to trade damage for survival
- how they compare with the top players

## Repo and remotes (read first)
- We work on **our own fork**: `origin` = `https://github.com/budmc29/WoWAnalyzer` (default branch `midnight`).
- `upstream` = `WoWAnalyzer/WoWAnalyzer` is **fetch-only** (push URL disabled). Ignore upstream review and process.
- **Never** push, comment, or open issues or PRs on `WoWAnalyzer/WoWAnalyzer`. `gh repo set-default` already points at the fork.
- Base every branch on `origin/midnight`. One checklist item = one branch = one small commit set. The host's merge and PR buttons target the fork.
- The repo's `AGENTS.md` says "never create a PR" and "don't generate tests unless asked". Follow it: don't open PRs yourself; commit, then push your branch to `origin`. Don't write new tests unless Theo asks.
- PR #8127 from upstream is already copied into the fork as the branch `import/upstream-pr-8127`. It has 31 commits, merges cleanly onto `midnight`, and changes 30 files (+1776/-868).
- Full research write-up: branch `theo-chirica/protection-paladin-tank-plan-04b9149e`, file `docs/plans/protection-paladin-midnight-plan.md`.

## Local setup gotchas
- The shell exports `NODE_ENV=production`, which skips devDependencies. Always run `NODE_ENV=development pnpm install --prod=false`.
- Checks:
  - `NODE_ENV=development pnpm run typecheck`
  - `NODE_ENV=development pnpm exec vitest run src/analysis/retail/paladin`
  - `pnpm run lint`
- `oxlint` inside a `.worktrees/` checkout picks up the parent repo's `.oxlintrc.json` and errors on `options.typeAware`. Run lint as `pnpm exec oxlint -c <worktree>/.oxlintrc.json <paths>`, or from the main checkout.
- Run the app with `NODE_ENV=development pnpm start`. Example report is in `src/analysis/retail/paladin/protection/CONFIG.tsx`.

## Key paths
- Spec: `src/analysis/retail/paladin/protection/` (`CONFIG.tsx`, `CombatLogParser.ts`, `Guide.tsx`, `CHANGELOG.tsx`, `modules/`, `normalizers/`)
- Spell and talent data: `src/common/SPELLS/paladin.ts`, `src/common/TALENTS/paladin.ts`
- Shared defensives UI: `src/interface/guide/components/MajorDefensives/` (`MajorDefensiveAnalyzer.tsx`: `MajorDefensiveBuff`, `absoluteMitigation`, `mitigationSegments`, `explainPerformance`)
- Templates to copy:

| For | Copy from |
|---|---|
| SotR section | Guardian `src/analysis/retail/druid/guardian/modules/spells/IronfurGuideSection.tsx` with `src/interface/guide/components/DamageTakenPointChart.tsx`, `src/parser/retail/modules/isArmorMitigated.ts` |
| Active mitigation as a major defensive | Vengeance `src/analysis/retail/demonhunter/vengeance/**/MajorDefensives/config.ts` |
| Self-heal grading | Blood `src/analysis/retail/deathknight/blood/modules/spells/DeathStrike/UsageSection.tsx` |
| Divine Shield | Holy `src/analysis/retail/paladin/holy/modules/spells/DivineShield.tsx` |
| Overall guide layout | Brewmaster `src/analysis/retail/monk/brewmaster/Guide.tsx` (the only `MaintainedFull` tank, on 12.1.0) |

- Raid or M+ check: `src/common/isMythicPlus.ts`. Patches: `src/parser/Config.ts`, `src/game/VERSIONS.ts`, `src/interface/report/PATCHES.ts`. Raids: `src/game/raids/` (`venomous_abyss/` exists; Kith'ix does not).

## Confirmed findings (24 Dec 2026)
- `CONFIG.tsx`: `SupportLevel.Unmaintained`, `patchCompatibility: '12.0.7'`. The live game is 12.1.7; the repo knows only up to 12.1.0.
- The spec is excluded in `tsconfig.json:44` and `.oxlintrc.json:32`. Typecheck with the spec included already gives **0 errors** (46 files).
- Bugs:
  1. `modules/core/Defensives/ArdentDefender.tsx:31` and `GuardianOfAncientKings.tsx:47` use `!this.defensiveActive` without calling it, so the guard never fires.
  2. The Guardian of Ancient Queens detection (`GuardianOfAncientKings.tsx:18-21`) runs after the normalizer has renamed Queen casts to Kings, so that branch probably never runs.
  3. The Hammer of Light rule in `AplCheck.tsx:14-23` checks the Light's Deliverance buff, but its text says "Blessing of Dawn".
  4. `ConsecrationDefensives.tsx` was copied from the SotR module. It says Consecration "nearly doubles armor", credits **all** armor mitigation to Consecration, and still has a field called `sotrDurationPerCast`.
- `MitigationCheck` does nothing because no Midnight boss defines `softMitigationChecks`.
- The Guide grades only AD and GoAK. These spells exist as cast efficiency only and are never graded: SotR (statistics only), WoG (thresholds but no UI), Sentinel, Divine Shield, Lay on Hands, Spellwarding, Sacrifice, Holy Bulwark.
- Lightsmith has no APL (the Guide shows a "not implemented" warning), yet about 93% of top players run Lightsmith.
- Open review points on upstream #8127 that we resolve ourselves:
  - **AplCheck:** use `hasResource` with `getResourceBeforeCast`, split the Consecration rule, drop `always`, extend `buffStacks` instead of a custom check, and return `() => null` for empty describes.
  - **GrandCrusader:** simplify `GetRelatedEvent`.
  - **Hammer of Wrath:** consider `ExecuteHelper`.
  - **CONFIG:** `MaintainedPartial`.
  - **AD 30% DR in #8127:** this contradicts the guides (20%) and the 12.1.7 changes (+20% max HP, and AD no longer ends when it saves you). Verify before grading on it.
- Top-player data (sources murlok.io, u.gg, seemeta, mythicstats; Dec 2026):
  - **Hero tree:** Lightsmith in 93-98% of M+ logs and about 89-96% of Mythic raid logs.
  - **M+ top 50 all take:** AD, GoAK, Sentinel, Empyrean Authority, Gift of the Golden Val'kyr, Righteous Protector, Bulwark of Righteous Fury, Sanctified Plates, Unbreakable Spirit, Sacrifice, Lay on Hands.
  - **Near-universal:** Final Stand 49/50, Sanctuary 48, Strength in Adversity 48, Spellwarding 46, Faith's Armor 47. **Skipped:** Blessed Word 2/50, Tyr's Enforcer 2/50.
  - **Stats:** Crit, Haste and Mastery roughly equal; Versatility about 4%; Leech 250-290 in M+.

## Orchestration map
Lanes run in parallel. Items inside a lane are **chained**: each branches off the previous one after it merges.

| Lane | Directories | Items |
|---|---|---|
| **Spec** (keystone A1 first) | `src/analysis/retail/paladin/protection/**`, `src/common/SPELLS/paladin.ts`, `tsconfig.json`, `.oxlintrc.json` | A1 → A2 → A3 → A6 → B1 → B2 → B4 → A4 → B3 → B5 → B6 → B7 → C2 |
| **Game data** | `src/game/**`, `src/parser/Config.ts`, `src/interface/report/PATCHES.ts` | A5 → B8 |
| **Benchmarks** | `scripts/benchmarks/**`, `src/analysis/retail/paladin/protection/benchmarks/*.json` | C1 (needs WCL API credentials) |

- Every spec item touches `CHANGELOG.tsx`, `CombatLogParser.ts` and `Guide.tsx`, which is why that lane is chained.
- C2 depends on C1.
- A6's `patchCompatibility: '12.1.7'` depends on A5.

## Checklist

### Workstream A: compatibility
- [ ] **A1 Land PR #8127 in the fork (keystone).** Merge `import/upstream-pr-8127` into a branch off `origin/midnight`. Resolve all the open review points listed above. Add a changelog entry. Check AD's DR value against a log or the Wowhead tooltip and use the correct one. Done when typecheck and paladin tests are green and the APL renders on the example report.
- [ ] **A2 Lint and typecheck coverage.** Remove the spec from the `tsconfig.json` exclude and the `.oxlintrc.json` ignore list, if #8127 didn't. Fix any lint findings. Done when `pnpm run typecheck` and `pnpm run lint` pass with the spec included.
- [ ] **A3 Bug fixes 1-4.** Call `this.defensiveActive(event)`. Fix the Queens detection, by detecting the talent or reading pre-normalized events. Fix the Hammer of Light text. Rewrite Consecration so it credits only the extra armor it adds, with correct wording. Done when each fix has a written hand-check on one log.
- [ ] **A4 Lightsmith APL.** Remove the "not implemented" warning. Model Holy Armaments (Holy Bulwark/Sacred Weapon alternation), Blessing of the Forge, and the Lightsmith rotation from the current Icy Veins, Maxroll and Method guides. Done when a Lightsmith log shows real APL feedback and there's no warning.
- [ ] **A5 Patch and zone data.** Add patches 12.1.5 and 12.1.7 (follow `docs/Patches-and-raids.md`). Add the **Unbinding of Kith'ix** raid zone (one boss, WCL encounter id from WCL). Model the 12.1.7 AD changes in the spec if A1 didn't. Done when a Kith'ix log maps to the right boss.
- [ ] **A6 Config.** Set `SupportLevel.MaintainedPartial` and `patchCompatibility: '12.1.7'`. Update contributors (add Theo to `CONTRIBUTORS`). Rewrite the description. Add a 12.1 example report. Done when the spec page shows as maintained.

### Workstream B: survivability coach (a new "Survive" area at the top of the Guide)
- [ ] **B1 Shield of the Righteous coverage.**
  - Show an uptime bar, % of physical hits taken without SotR, the biggest unmitigated hits on a `DamageTakenPointChart`, and overcap seconds.
  - Fold in the existing SotR statistics modules.
  - Grade: ≥90% physical-hit coverage is good in raid, ≥95% in M+.
- [ ] **B2 All major defensives.**
  - New `MajorDefensiveBuff` classes for Sentinel, Divine Shield (with Final Stand), Lay on Hands (self and others), Blessing of Spellwarding, Blessing of Sacrifice, Holy Bulwark and Light of the Titans.
  - Add them to `Defensives/config.tsx`.
  - Show casts used vs possible per fight or pull.
- [ ] **B3 "Ardent Defender or Kings?" check.**
  - For each big hit (top 5% by damage), show what was active and what was ready (`SpellUsable`).
  - Flag: GoAK ready but unused during your biggest hits; AD held more than 30s past its cooldown; AD and GoAK stacked on a small hit while the next big hit came with neither up.
  - Plain-language verdict per hit.
- [ ] **B4 Word of Glory grading.**
  - Free Shining Light casts used vs wasted.
  - WoG casts above 70% HP (wasted).
  - Times below 35% HP with WoG available.
  - Show the existing `wogTiming` graph inline.
- [ ] **B5 Death review.**
  - For each death: damage taken in the last 5s, what was active, what was ready.
  - Verdict: avoidable / unlucky / mechanic. Build on the core `DeathRecapTracker`.
- [ ] **B6 Raid vs M+ mode.**
  - Choose thresholds and tip text with `isMythicPlus(fight)`.
  - M+: defensives per pull, more weight on Leech and WoG.
  - Raid: planned defensives on the known tank hits.
- [ ] **B7 Survival talent check.**
  - Compare the player's talents with the top-player build (findings above).
  - For each survival talent they skipped, show what they lose, how much damage it gains, and how often top players take it.
  - Data lives in a patch-gated static file inside the spec.
- [ ] **B8 Soft mitigation checks.**
  - Add `softMitigationChecks` for the Venomous Abyss and Kith'ix tank hits (from the Wowhead or Icy Veins boss guides) so `MitigationCheck` works again.
  - Every tank spec benefits.

### Workstream C: benchmarks against the top players
- [ ] **C1 WCL benchmark pull.**
  - A script in `scripts/benchmarks/` that uses the Warcraft Logs v2 API with OAuth client credentials.
  - **Get the credentials with the `mcp__mc__request_secret` tool, label "Warcraft Logs API client (id + secret)"**. Never print, commit or store them.
  - Pull the top 10 Prot Paladin rankings per Venomous Abyss boss (Mythic) and Kith'ix, plus the top 10 M+ runs.
  - Compute the same metrics as B1-B5: SotR coverage, AD and GoAK casts per minute, WoG usage, damage taken per second, deaths.
  - Write `benchmarks/<patch>.json`. Run once per patch, not live.
- [ ] **C2 "You vs top 10" in the Guide.** Next to each B grade, show the top-10 median from C1's JSON, for example "SotR coverage 81% (top 10 median 93%)".

### Finish
- [ ] **D1 Tank playbook page.** Add a "How to survive" section to the spec description or a Guide intro that teaches the same rules the coach grades:
  - AD on cooldown for steady damage; GoAK for hits that would kill you.
  - SotR first, always.
  - WoG on free procs at 30-50% HP.
  - Only trade survival talents for damage on farm content.
  - How raid and M+ differ.
- [ ] **D2 Full verification pass.**
  - Typecheck, lint and tests.
  - Load one Mythic Venomous Abyss log and one +15 or higher M+ log locally.
  - Screenshot each Guide section and attach the screenshots to the run summary.

## Definition of done (every item)
- Branch off `origin/midnight`. Touch only your item's files.
- Add one changelog entry in `src/analysis/retail/paladin/protection/CHANGELOG.tsx`, credited to Theo once he's in `CONTRIBUTORS` (until then use the existing contributor list).
- Must pass: `NODE_ENV=development pnpm run typecheck`, paladin vitest, and lint on the touched paths.
- Hand-check one number per new section against a real log, and write the check in the commit body.
- Commit with a conventional-commit message, push the branch to `origin` (the fork) and tick the box here.
