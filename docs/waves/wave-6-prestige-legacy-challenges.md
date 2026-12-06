# Wave 6 Design Spec — Timeline Reset, Legacy Perks & Challenges (`Meta Layer`)

> **Status:** Design specification for Wave 6 implementation.
> **Prerequisites:** `A9` (`GameState` v2 migration, per-timeline `meta` state, declarative challenge rule hooks).

---

## 1. Overview & Theme

Wave 6 adds `chronociv`'s optional **Meta Layer** (`Timeline Reset`, `Legacy`, `Epoch Perks`, `Challenge Directives`, `Prestige Crests`, `Chronicle Themes`, `Achievements`, and `Lifetime Chronicle`), built strictly per-timeline (`A9`/`A10`) and **without any reset-gated content**:

1. **Zero Reset-Gated Content:** 100% of Eras (`I–VIII`), buildings, technologies, upgrades, polities, space missions, and achievements (except reset/challenge meta milestones) remain reachable in a single 0-reset run.
2. **Speed, QoL & Cosmetics Only:** `Legacy`, `Epoch Perks`, and `Challenge` rewards accelerate production, research, crafting, diplomacy, expeditions, and head-starts or unlock cosmetic crests/themes—never mandatory caps or gated eras.
3. **Manual-Only Irreversible Meta Actions:** `Auto all` **never** resets a timeline, starts/abandons/completes a challenge, or buys Epoch Perks.
4. **Pure Per-Timeline Isolation:** Each timeline owns its independent `state.meta` block (`GameState` `version: 2`); timelines never read or boost one another.

---

## 2. `GameState` v2 Schema & `v1 -> v2` Migration

- `GAME_STATE_VERSION = 2` (while `TimelinesWorkspace.version` remains `1`).
- Every `GameState` includes:
  ```js
  meta: {
    resets: 0,
    legacy: 0,
    totalLegacyEarned: 0,
    perks: {
      headStartSupplies: false,
      pioneerCharter: false,
      acceleratedTempo: false,
      scholarlyLineage: false,
      masterArtisans: false,
      inheritedMomentum: false,
      expeditedLogistics: false,
      chronicleAtelier: false,
    },
    activeChallenge: null,
    completedChallenges: {
      endlessWinter: false,
      autarky: false,
      frugalStores: false,
      ironman: false,
    },
    achievements: {
      firstSettlement: false,
      mechanizedAge: false,
      civicEnlightenment: false,
      industrialPower: false,
      atomicAge: false,
      spacefaringAge: false,
      deepSpacePioneer: false,
      grandMetropolis: false,
      devotedOrder: false,
      centuryChronicle: false,
      firstReset: false,
      challengeVictor: false,
    },
    cosmetics: {
      crestId: 'none',
      themeId: 'obsidian',
    },
    stats: {
      priorTicks: 0,
      maxPopulation: 0,
      highestEraId: 'era1',
      erasReached: {
        era1: true,
        era2: false,
        era3: false,
        era4: false,
        era5: false,
        era6: false,
        era7: false,
        era8: false,
      },
      bestResetLegacy: 0,
      totalChallengesCompleted: 0,
    },
  }
  ```
- **Migration (`src/runtime/storage.js`):** `sanitizeState(raw)` accepts `raw.version === 1 || raw.version === 2`, initializes/sanitizes `meta`, backfills `stats` & structural achievements from the loaded run, strips invalid perks/cosmetics, clamps resources under any active challenge cap multiplier (`frugalStores`), and upgrades the returned state to `version: 2`.

---

## 3. Formulas & Registries

### Legacy Calculation & Speed Curve
- **Constants:**
  - `LEGACY_ERA_BONUSES`: `{ era1: 0, era2: 2, era3: 5, era4: 10, era5: 20, era6: 35, era7: 60, era8: 100 }`
  - `LEGACY_POPULATION_THRESHOLD = 5`
  - `LEGACY_TECHS_PER_POINT = 3`
  - `LEGACY_PER_DEVOTION_TIER = 2`
  - `LEGACY_PER_SPACE_MISSION = 15`
  - `LEGACY_PROD_BONUS_PER_POINT = 0.005` (`+0.5%` per Legacy earned)
  - `LEGACY_PROD_LINEAR_CAP = 0.5` (`+50%` linear up to `100` Legacy)
  - `LEGACY_PROD_ASYMPTOTIC_EXTRA = 1.5` (asymptotic ceiling `+200%`)
- **Pending Legacy Breakdown (`getPendingLegacyBreakdown(state)`):**
  - `population = Math.max(0, getPopulation(state) - 5)`
  - `era = LEGACY_ERA_BONUSES[getSettlementEra(state).id] ?? 0`
  - `technologies = Math.floor(researchedTechCount / 3)`
  - `devotion = getDevotionTier(state).tier * 2`
  - `spaceMissions = completedSpaceMissionCount * 15`
  - `runLegacy = population + era + technologies + devotion + spaceMissions`
  - `challengeBonus`: `CHALLENGES[activeChallenge].legacyReward` if `isActiveChallengeGoalMet(state)` and not yet completed, else `0`.
  - `total = runLegacy + challengeBonus` (`canResetTimeline(state)` requires `runLegacy >= 1 || isActiveChallengeGoalMet(state)`).
- **Legacy Production Bonus (`getLegacyProductionBonus(state)`):**
  - `raw = (state.meta?.totalLegacyEarned ?? 0) * 0.005`
  - If `raw <= 0.5`: `roundResource(raw)`
  - Else: `roundResource(0.5 + (1.5 * (raw - 0.5)) / (1.5 + (raw - 0.5)))`

### Epoch Perks (`EPOCH_PERKS`, 8)
| ID | Name | Cost | Category | Effect | Requires |
|---|---|---|---|---|---|
| `headStartSupplies` | Head-Start Supplies | `10` | `qol` | Start resets with `150 Food, 60 Wood, 2 Garden Plots, 1 Hut` | `—` |
| `pioneerCharter` | Pioneer Charter | `15` | `qol` | Start resets with `1 Library, 1 Barn, Agriculture` | `headStartSupplies` |
| `acceleratedTempo` | Accelerated Tempo | `20` | `speed` | `+20%` Global production | `—` |
| `scholarlyLineage` | Scholarly Lineage | `25` | `speed` | `+25%` Science production · `-10%` Tech Science cost | `—` |
| `masterArtisans` | Master Artisans | `30` | `speed` | `+25%` Craft output | `—` |
| `inheritedMomentum` | Inherited Momentum | `45` | `speed` | `+50%` Faith consecration · `+10%` Morale | `acceleratedTempo` |
| `expeditedLogistics` | Expedited Logistics | `50` | `speed` | `+25%` Expedition & Trade yields | `masterArtisans` |
| `chronicleAtelier` | Chronicle Atelier | `25` | `cosmetic` | Unlocks all Chronicle Themes & `Architect of Ages` crest | `—` |

### Challenge Directives (`CHALLENGES`, 4)
| ID | Name | Rule | Goal | First-Clear Reward |
|---|---|---|---|---|
| `endlessWinter` | Endless Winter | Permanent Harsh Winter (`-60%` base Food mult, mitigable by Winter Granaries) | Research `Engineering` (`Era IV`) | `+35 Legacy` · `+10%` Food prod · `Frostbearer` crest |
| `autarky` | Autarky | Diplomacy, Embassies & Trade disabled | Research `Electricity` (`Era VI`) | `+45 Legacy` · `+10%` Craft output · `Self-Reliant` crest |
| `frugalStores` | Frugal Stores | `0.5×` global finite storage caps | Research `Engineering` (`Era IV`) | `+40 Legacy` · `+10%` Global prod · `Tightship` crest |
| `ironman` | Ironman | Autoplay disabled for the run | Research `Philosophy` (`Era IV`) | `+50 Legacy` · `+15%` Global prod · `Iron Sovereign` crest |

### Achievements (`ACHIEVEMENTS`, 12) & Cosmetics
- **12 Achievements:** `firstSettlement` (`10` Pop), `mechanizedAge` (`Era IV`), `civicEnlightenment` (`Era V`), `industrialPower` (`Era VI`), `atomicAge` (`Era VII`), `spacefaringAge` (`Era VIII`), `deepSpacePioneer` (all 4 Space Missions), `grandMetropolis` (`50` Pop), `devotedOrder` (`Devotion Tier 10`), `centuryChronicle` (`100` lifetime years), `firstReset` (`1` reset), `challengeVictor` (`1` challenge completed).
- **7 Crests (`COSMETIC_CRESTS`):** `none`, `epochWanderer` (unlocked at `1+` reset), `frostbearer`, `selfReliant`, `tightship`, `ironSovereign`, `architectOfAges`.
- **5 Themes (`COSMETIC_THEMES`):** `obsidian` (default), `astral` (`1+` reset or `chronicleAtelier`), `verdant` (`50+` total Legacy or `chronicleAtelier`), `solaris` (`1+` challenge cleared or `chronicleAtelier`), `crimson` (`chronicleAtelier`).

---

## 4. Engine Actions, Step Cache & Fast-Forward Integration

- **Actions (`src/engine/actions.js`):** `RESET_TIMELINE`, `BUY_EPOCH_PERK`, `START_CHALLENGE`, `COMPLETE_CHALLENGE`, `ABANDON_CHALLENGE`, `SELECT_COSMETIC`.
  - Emits `TIMELINE_RESET`, `EPOCH_PERK_PURCHASED`, `CHALLENGE_STARTED`, `CHALLENGE_COMPLETED`, `CHALLENGE_ABANDONED`.
  - Resolves `effectiveAutoplay = isAutoplayDisabled(next) ? null : autoplay` immediately after player actions.
  - Calls `syncStructuralMeta(next)` only when `structureChanged` is true.
- **`step-cache.js` & `fast-forward.js`:**
  - Tracks `prevActiveChallenge`, `prevTotalLegacyEarned`, `prevPerks`, and `prevCompletedChallenges` to invalidate structural caches cleanly.
  - `Endless Winter` uses a constant season sentinel (`-2`) in `step-cache.js` and disables seasonal boundary wakeups (`hasCyclingSeasons`) in `fast-forward.js`.
  - `Autarky` skips diplomacy/trade reserves in `autoplay.js`, diplomacy lists in `step-cache.js`, and macro-step trades in `fast-forward.js`.
  - `Frugal Stores` scales `getGlobalStorageMultiplier` by `0.5` and adjusts `getBuildingMaxCount` base global storage cleanly.
  - `Ironman` disables `autoplay` across `tick()`, `stepTicks()`, and `fastForward()`.

---

## 5. UI, Storage & PWA Maintenance

- `src/runtime/storage.js`: Adds `'legacy'` to `WORKSPACE_TAB_IDS` and `'legacyReset'`, `'epochPerks'`, `'challenges'`, `'cosmetics'`, `'achievementsStats'` to `COLLAPSIBLE_SECTION_IDS`.
- `src/ui/views/legacy-view.js`: Renders Timeline Reset & Preview, Epoch Perks, Challenge Directives, Crests & Chronicle Themes, and Achievements & Lifetime Chronicle.
- `src/ui/render.js`: Adds `'legacy'` to `QUICK_NAV_ITEMS`, top-bar `.crest-badge`, `data-chronicle-theme` attribute on `.app-shell`, `.challenge-pill` in timeline controls, and Ironman `Auto all` disabled state.
- `src/ui/views/trade-view.js`: Renders `.challenge-disabled-banner` during `Autarky`.
- `src/ui/activity-log.js`: Formats the 5 new meta events without coalescing.
- `sw.js`: Precaches `./src/ui/views/legacy-view.js` and bumps `CACHE_VERSION = 'v12'`.
