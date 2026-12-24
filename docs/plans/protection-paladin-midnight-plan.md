# Protection Paladin: Midnight support and survivability coach

Plan date: 24 Dec 2026. Branch base: `midnight` @ `50bf95e436`. Live game patch: 12.1.7 (repo knows up to 12.1.0).

## TL;DR

- **Where we are:** Prot is switched on but marked `Unmaintained` at patch 12.0.7. It's left out of typecheck and lint. The one open PR that brings it up to 12.1 (#8127) has had no activity for 10 weeks.
- **Workstream A, compatibility:** land #8127 (or take it over), fix four confirmed bugs, then raise the support level to `MaintainedPartial`. That's about 6 small PRs.
- **Workstream B, survivability coach:** new Guide sections that grade how well you stay alive, not just your damage. They cover SotR coverage, every major defensive, Word of Glory timing, spike damage you took with nothing up, and deaths you could have avoided. Raid and M+ get separate advice.
- **Workstream C, benchmarks:** compare your log with the top players through the Warcraft Logs API, because their website blocks scraping. The current top-10 data is in section 6.
- **Section 7** is a tank playbook. It covers Ardent Defender vs Guardian of Ancient Kings, which talents to take and when to give up damage to survive. The coach in B teaches the same rules.

---

## 1. Local setup (done)

| Step | Result |
|---|---|
| `pnpm install` | OK. Your shell exports `NODE_ENV=production`, which **skips dev dependencies**. Use `NODE_ENV=development pnpm install --prod=false`. |
| `pnpm run typecheck` | Clean |
| `pnpm exec vitest run src/analysis/retail/paladin` | 15/15 pass (Holy only; Prot has no tests) |
| Typecheck with Prot included (temporary tsconfig) | **0 errors across 46 Prot files**, so the exclude can go |
| `oxlint` inside the worktree | Fails because it picks up the parent checkout's `.oxlintrc.json`. Run lint from the main checkout or in CI. |
| Run the app | `NODE_ENV=development pnpm start`, then open the example report from `CONFIG.tsx` |

## 2. What exists today

**Config** (`src/analysis/retail/paladin/protection/CONFIG.tsx`)
- `SupportLevel.Unmaintained`, `patchCompatibility: '12.0.7'`.
- Contributors list emallson, who no longer plays Prot.
- Left out of `tsconfig.json:44` and `.oxlintrc.json:32`.

**What the Guide covers today** (`Guide.tsx`)

| Section | What it grades | Gap |
|---|---|---|
| Core Skills | Downtime, plus cooldowns in the `COOLDOWNS` category (Armaments, Wings/Sentinel, Divine Toll) | No defensives |
| Resource Use | Time at Holy Power cap, builder chart | Fine |
| Rotation | APL | Templar only, with a "not implemented" warning for Lightsmith, which **93% of top players run** |
| Defensive Cooldowns | AD and GoAK timeline | No Sentinel, Divine Shield, Lay on Hands, Spellwarding, Sacrifice or Holy Bulwark |
| Active Mitigation | Labelled "WIP!", shows only a Consecration timeline | No SotR grading at all |

**Survivability work that exists but doesn't reach the Guide:**
- SotR physical-hit coverage, SotR overcap and SotR casts that hit nothing are statistics only.
- Word of Glory overheal and wasted Shining Light procs have thresholds but no UI.
- The Word of Glory timing tab is standalone.
- `MitigationCheck` is a statistic but **does nothing**, because no Midnight boss defines `softMitigationChecks`.

**Confirmed bugs (I read the code myself):**
1. `ArdentDefender.tsx:31` and `GuardianOfAncientKings.tsx:47`: `!this.defensiveActive` is never called, so the guard is always false. It's harmless today only because `recordMitigation` filters the hits anyway.
2. `GuardianOfAncientKings.tsx:18-21`: the Guardian of Ancient Queens check looks for Queen casts after a normalizer has already renamed them to Kings, so the Queen branch probably never runs.
3. `AplCheck.tsx:14-23`: the Hammer of Light rule checks the Light's Deliverance buff, but its text says "you have Blessing of Dawn".
4. `ConsecrationDefensives.tsx`: copied from the SotR module.
   - Its text says Consecration "nearly doubles armor".
   - It credits **all** armor mitigation to Consecration instead of the part Consecration adds.
   - It still has a field called `sotrDurationPerCast`.
5. Ardent Defender's cheat-death heal isn't tracked. The 12.1.7 changes (+20% max HP, AD no longer ends when it saves you) aren't modelled. #8127 sets AD to 30% DR, which **contradicts** the guides (20%). Check this in a log before merging.

**Shared tank code we can reuse instead of building:**

| Need | Reuse | Example |
|---|---|---|
| SotR uptime plus "hits taken without SotR" chart | `DamageTakenPointChart`, `TrackedHit`, `isArmorMitigated` | Guardian `IronfurGuideSection.tsx` |
| SotR graded like a defensive | `MajorDefensive` with custom `explainPerformance` | Vengeance Demon Spikes in `MajorDefensives/config.ts` |
| Word of Glory self-heal grading | `MitigationSegments` | Blood `DeathStrike/UsageSection.tsx` |
| Divine Shield | `MajorDefensiveBuff` | Holy Paladin `modules/spells/DivineShield.tsx` |
| Raid vs M+ switch | `isMythicPlus(fight)` in `src/common/isMythicPlus.ts` | Vengeance `FuryTracker`, Blood `RuneForgeChecker` |

## 3. Issues and PRs

| # | Type | State | Action |
|---|---|---|---|
| [#8127](https://github.com/WoWAnalyzer/WoWAnalyzer/pull/8127) | PR | Open, changes requested, idle since 17 Oct | **Top priority.** Adds 12.1 APL, Sentinel, Holy Bulwark, Glory of the Vanguard, cast efficiency for Hammer of Wrath and Judgment, and re-enables lint and typecheck. It has an unanswered review from emallson. |
| [#8005](https://github.com/WoWAnalyzer/WoWAnalyzer/pull/8005) | PR | Closed, too big | Use it as a list of ideas to bring over in small PRs: SotR hit coverage, Holy Armaments charge pool, Divine Toll attribution, HP waste by cooldown window, the inverted SotR overcap fix |
| [#8078](https://github.com/WoWAnalyzer/WoWAnalyzer/pull/8078) | PR | Merged | Starting point. Midnight spell data, Hammer of Light at 3 HP |
| [#7994](https://github.com/WoWAnalyzer/WoWAnalyzer/pull/7994) | PR | Merged | Re-enabled the spec. emallson's points ("APL almost certainly wrong", Hammer of Light) still apply |
| [#8065](https://github.com/WoWAnalyzer/WoWAnalyzer/pull/8065) | PR | Open (Holy) | Adds `HAMMER_OF_WRATH_CAST` to `SPELLS/paladin.ts` again. Conflicts with #8127 |
| [#7981](https://github.com/WoWAnalyzer/WoWAnalyzer/issues/7981) | Issue | Open | Cooldowns drift with flat CDR plus a haste change. Affects Prot's many resets |
| [#7894](https://github.com/WoWAnalyzer/WoWAnalyzer/issues/7894) | Issue | Open | M+ boss DPS is divided by the whole key duration |
| [#6752](https://github.com/WoWAnalyzer/WoWAnalyzer/issues/6752) | Issue | Open | Buff-style cooldowns (Wings, GoAK) have no cast timeline. Nice to have |
| [#7567](https://github.com/WoWAnalyzer/WoWAnalyzer/issues/7567) | Issue | Open (Holy) | Checklist pattern to copy. There is **no Prot tracking issue**; the repo rules say agents don't create issues, so that's yours to open |

Not in the repo yet, and it blocks some logs: **patches 12.1.5 and 12.1.7** and the **Unbinding of Kith'ix** raid zone (`src/game/raids/`, `PATCHES.ts`, `Config.ts`). Without them, Kith'ix logs won't map to a raid.

## 4. Workstream A: make it compatible

Each line is one small PR. Maintainers rejected #8005 for being too big, so keep each PR to one thing.

| PR | Scope | Done when |
|---|---|---|
| A1 | **Finish #8127.** Rebase it onto `midnight` and resolve the `paladin.ts` conflict with #8065. Answer the 17 Oct review: `hasResource` with `getResourceBeforeCast`, split the Consecration rule, drop `always`, extend `buffStacks`, empty describes return `() => null`. Add a changelog entry. Check AD at 20% vs 30% in a log. If the author doesn't reply, ask in the PR before taking it over. | CI green, approved by emallson |
| A2 | **Remove Prot from the `tsconfig` and `.oxlintrc` excludes**, if #8127 doesn't already. Typecheck is already clean. | `pnpm typecheck` and `pnpm lint` pass with Prot included |
| A3 | **Bug fixes 1-4 above.** Call `defensiveActive(event)`, fix the Queens detection, fix the APL text, rework Consecration so it credits only the armor it adds. | Numbers match a hand check on one log |
| A4 | **Lightsmith APL.** Remove the "not implemented" warning and model Holy Armaments (Bulwark/Weapon), Blessing of the Forge and Shake the Heavens timing. | Lightsmith log shows real APL feedback |
| A5 | **Patch data.** Add 12.1.5/12.1.7 and the Kith'ix zone (shared, small). Model the 12.1.7 AD changes. | Kith'ix log loads with the right boss |
| A6 | **Config.** `MaintainedPartial`, `patchCompatibility: '12.1.7'`, current contributors, updated description, a 12.1 example report. | Spec page shows as maintained |

## 5. Workstream B: survivability coach

The idea: a new **"Survive"** area at the top of the Guide that answers three questions.
- Did I mitigate the damage I could have?
- Did I use my cooldowns on the right hits?
- Did I die to something I had an answer for?

Each section grades you and says why, in plain words.

| # | Feature | How | Reuse |
|---|---|---|---|
| B1 | **SotR coverage.** Uptime bar, % of physical hits taken without SotR, the biggest unmitigated hits on a chart, overcap seconds. Grade targets: about 90%+ coverage of physical damage in raid, 95%+ during big pulls in M+. | Move the existing SotR, overcap and no-damage stats into one section | Guardian Ironfur section, `DamageTakenPointChart` |
| B2 | **Major defensives, all of them.** Add Sentinel, Divine Shield, Lay on Hands (self and others), Blessing of Spellwarding and Sacrifice, Holy Bulwark and Light of the Titans to the existing Defensive Cooldowns. Show casts per pull vs possible casts. | New `MajorDefensiveBuff` classes, then extend `Defensives/config.tsx` | Holy `DivineShield.tsx`, MajorDefensives timeline |
| B3 | **"AD or GoAK?" check.** For each big hit (top 5% by damage), show what you had up and what was off cooldown. Flag: GoAK sitting ready during your biggest hits, AD held for more than 30s past its cooldown, both stacked on a small hit while the next big hit came unprotected. | New analyzer over damage events plus cooldown state from `SpellUsable` | `MitigationSegments` |
| B4 | **Word of Glory grading.** Free Shining Light casts used vs wasted, WoG casts above 70% HP (wasted), and times you dropped below 35% HP with WoG available. Show the existing timing graph inline. | Bring the `WordOfGlory.tsx` thresholds into the Guide | Blood Death Strike `UsageSection` |
| B5 | **Death review.** For each death: damage taken in the last 5s, what was up, what was available. Verdict: avoidable, unlucky or mechanic. | Use the core `DeathRecapTracker` with cooldown state | Death recap |
| B6 | **Raid vs M+ mode.** Choose thresholds and tips with `isMythicPlus(fight)`. In M+, weight defensives per pull and look at Leech and WoG more. In raid, weight planned use for the known tank hits. | One config object per mode | `isMythicPlus` |
| B7 | **Survival talent check.** Compare your talents with the build most top players run (section 6). Flag survival talents you skipped and the damage you gain for it, for example "No Final Stand: you lose Divine Shield taunt and DR; 49/50 top M+ players take it." | Static list kept in the spec folder; patch-gated | `info.combatant.hasTalent` |
| B8 | **Soft mitigation checks.** Add `softMitigationChecks` for the Venomous Abyss and Kith'ix tank hits so `MitigationCheck` works again. Every tank spec benefits. | Shared boss config | `parser/shared/modules/MitigationCheck` |

Order: B1, B2, B4, then B3 and B5, then B6 to B8. B1, B2 and B4 reuse existing pieces, so they come first.

## 6. Workstream C: benchmarks from top players

**Data I could get on 24 Dec 2026:**
- Warcraft Logs and Archon both put up a "confirm you are human" page, and Raider.IO timed out.
- So the numbers below come from sites built on Warcraft Logs data: murlok.io, u.gg, seemeta and mythicstats.

**M+ Season 2, top 10 Prot Paladins by rating** ([murlok.io](https://murlok.io/paladin/protection/m+)):

| # | Player | Region | Rating |
|---|---|---|---|
| 1 | Executionèr (Hyjal) | US | 4344 |
| 2 | Selectx (Azshara) | KR | 4265 |
| 3 | Noobadin (Sargeras) | US | 4258 |
| 4 | Lagbugdc (Frostmourne) | US | 4255 |
| 5 | Danaey (Tarren Mill) | EU | 4255 |
| 6 | Pinkzilla (Silvermoon) | EU | 4221 |
| 7 | Saltycheeks (Tarren Mill) | EU | 4198 |
| 8 | Yodafotm (Illidan) | US | 4197 |
| 9 | 위풍댕댕 (Azshara) | KR | 4194 |
| 10 | Forrestpal (Zuljin) | US | 4167 |

**What the top players run:**

| | Raid (Mythic Venomous Abyss, about 1,300 parses on u.gg) | M+ (murlok top 50 by rating; mythicstats top 800 logs) |
|---|---|---|
| Hero tree | Lightsmith about 89-96% | Lightsmith 93-98% |
| Talents all of the top 50 take | No per-talent data found | AD, GoAK, Sentinel, Empyrean Authority, Gift of the Golden Val'kyr, Righteous Protector, Bulwark of Righteous Fury, Sanctified Plates, Unbreakable Spirit, Sacrifice, Lay on Hands |
| Near-universal | n/a | Final Stand 49/50, Sanctuary 48, Strength in Adversity 48, Spellwarding 46, Faith's Armor 47 |
| Skipped | n/a | Blessed Word 2/50, Tyr's Enforcer 2/50, Seal of Charity 0 |
| Secondary stats | Crit ≈ Haste > Mastery, very little Vers | Crit 31%, Haste 29%, Mastery 29%, **Vers about 4%**, Leech 250-290 |
| Trinkets | Voracious Heart of Ula'tek 52%, Zul'jin's Guillotine Technique 35% | Twisted Horror's Tendril, Guillotine, Voracious Heart |
| Embellishment | Arcanoweave Lining 72% | Arcanoweave Lining |

Note: these are the **top 50** (murlok) and **top 800 logs** (mythicstats), not just the 10 players in the table above. No source gave builds for those 10 on their own, so the top-10 numbers come from C1.

Takeaway: the best M+ tanks take **every** major defensive and almost no pure-damage talents. They make up the damage with good play, not with talent points.

**Still missing:**
- The top-10 Mythic raid player list.
- Per-log behaviour: SotR uptime, casts per minute of AD and GoAK, WoG count, damage taken per second, deaths.

**Next step to get it:**
- C1: script against the **Warcraft Logs v2 API** (OAuth client credentials, free to register). It pulls the top 10 rankings per Venomous Abyss boss and Kith'ix, and the top 10 M+ runs.
- For each log, compute the same metrics as B1-B5.
- Save the result as a static JSON file per patch in the spec folder.
- C2: show "you vs top 10 median" next to each Guide grade, for example "SotR coverage 81% (top 10 median 93%)".
- Needs: a WCL API client id and secret. I'll ask for them through the secret tool when C1 starts. I haven't fetched or stored anything yet.

## 7. Tank playbook (what the coach teaches)

> **Provisional numbers.** The cooldowns and % values below come from Icy Veins and Maxroll (Nov-Dec 2026). They aren't checked against a log yet: PR #8127 uses 30% DR for AD, and the 12.1.7 AD changes come from one guide. A1/A5 confirm them before the coach grades anyone on them. The usage rules hold either way.

**Ardent Defender or Guardian of Ancient Kings?**
- **AD (provisional):** 90s cooldown, 8s, 20% DR (#8127 says 30%), and it heals you to about 12% HP when you'd otherwise die. Per Maxroll, since 12.1.7 it also gives +20% max HP and doesn't end when it saves you.
  - Use it **freely, on cooldown**, for steady damage, trash packs and medium tank hits.
  - Using it twice per fight beats holding it once.
- **GoAK (provisional):** 50% DR, 8s, 3 min, two charges with Empyrean Authority.
  - Save it for the **known biggest hit or burst window**: the boss's tank mechanic, a Fortified big pull, a Tyrannical buster.
  - Never on a hit AD could handle.
- **Rule of thumb:** AD for "this is getting heavy", GoAK for "this will kill me". Don't stack them unless the hit kills through either alone. Stagger them so something is always ready.
- **Sentinel:** treat it as a third defensive, not just a damage cooldown.
- **Lay on Hands:** an emergency heal, usually on someone else.
- **Divine Shield:** with Final Stand it's a group taunt and DR (check the 12.1.7 tooltip). It doesn't count as a personal tank defensive while you need to hold aggro.

**SotR first, always.**
- Keep Shield of the Righteous up nearly all the time against physical damage.
- About 20% haste is enough for that. At 25-30% haste you can also fit Word of Glory in without gaps.
- Use Word of Glory on free Shining Light procs, around 30-50% HP, never topped up.

**When to give up damage to survive.** This is the honest version, where survival and damage pull in different directions.

| Situation | Survive | Damage | Call |
|---|---|---|---|
| Progression raid boss, or any key where you're dying | Final Stand, Sanctuary, Light of the Titans, Leech enchant | Instrument of the Divine, Blessed Word | **Survive.** A dead tank does 0 DPS and wipes the pull. |
| Farm boss and healers are bored | Drop Final Stand / Light of the Titans | Take Instrument of the Divine | Damage. That's the only time it's free. |
| High M+ key (top players) | Every major defensive and Spellwarding | Almost no damage talents | Survive. 49/50 top players do this. |
| Stats | A little Leech in M+ | Crit/Haste/Mastery evenly, very little Vers | Follow the top players; skip the "Vers for safety" advice for now |

**Raid vs M+ differences**
- **Raid:** plan your defensives per tank hit and tank swap, and use soft mitigation checks. Defensives should **line up** with the boss timeline, so holding GoAK for the buster is right.
- **M+:** damage comes per pull. Use AD early in big pulls and GoAK on the dangerous casters/frontals or the second wave. Use WoG and Leech more, and expect Spellwarding and Sacrifice to save runs.

## 8. Order and milestones

1. **Week 1:** A1 (land #8127), A2, A3. The spec type-checks, lint passes and the bugs are fixed.
2. **Week 2:** A5, A6, B1. Kith'ix loads, the spec is `MaintainedPartial`, SotR coverage is in the Guide.
3. **Week 3:** B2, B4, A4. Full defensive coverage, WoG grading, Lightsmith APL.
4. **Week 4:** B3, B5, B6. The "AD or GoAK" check, death review, raid/M+ mode.
5. **After that:** B7, B8, C1, C2. Talent check, soft mitigation checks, benchmarks.

How we verify each PR:
- Typecheck, lint and paladin tests pass.
- Load one Mythic Venomous Abyss log and one +15 or higher M+ log locally and hand-check one number per new section.
- Add a changelog entry.

## 9. Risks and open questions

- **#8127 ownership:** it's someone else's PR. Ask in the PR before taking it over; don't just open a duplicate.
- **Unverified numbers:** AD at 20% vs 30% DR, and the 12.1.7 changes. Confirm against a real log before grading anyone on them.
- **Benchmark data:** needs a WCL API key, and its rate limits mean the job runs once per patch, not live.
- **Grading thresholds** (90% SotR coverage, the 35% HP WoG cut-off) are starting points. Tune them against the top-10 benchmark from C1.
- **Maintainers:** a new survivability area is a design change in the Guide. Share a screenshot with emallson early.
