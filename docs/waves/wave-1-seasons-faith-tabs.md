# Wave 1 Design Spec — Seasons, Festivals, Civic Faith & UI Tabs (`Era IV–V`)

> **Status:** Design specification for Wave 1 implementation.
> **Prerequisites:** `A1` (UI Tab Split), `A2` (Active Seasons & Timed Buff Horizons), `A3` (Deterministic Cadence Policy), `A4` (Cumulative Devotion Pool).

---

## 1. Overview & Theme

Wave 1 completes the early-to-mid civic experience (`Era IV → Era V · Civic Enlightenment`) and establishes the modular UI tab architecture and deterministic simulation horizons needed by all later waves:

1. **Active Seasons & Deterministic Weather Cycle (`Calendar`):** Seasons (`Spring`, `Summer`, `Autumn`, `Winter`) paired with a deterministic 12-season weather cycle (`Warm`, `Normal`, `Harsh`) govern gross Food production once `Calendar` is researched.
2. **Festivals (`Drama`):** A repeatable civic celebration spending `food`, `culture`, and `parchment` to grant a 1-year (`14,400` tick) `+30%` Morale boost, with reserve-safe autoplay renewal.
3. **Civic Faith, Devotion & Doctrinal Tenets (`Theology`):** Introduces `Faith`, the `Priest` job, `Chapel` building, cumulative `faith.devotion` pool with 11 discrete `DEVOTION_TIERS` (`0–10`), cap-gated `CONSECRATE_FAITH` automation, and 6 progressive, all-unlockable `DOCTRINES`.
4. **Heritage Sanctuary Expansion:** Expands `White Stags` / `Stag Pasture` into `Sanctuary Grove`, `Monument`, and `Antiquities`, plus Workshop upgrades (`Winter Granaries`, `Civic Liturgy`, `Antiquary Archives`, `Sacred Reliquary`).
5. **UI Domain Tabs (`A1`):** Splits the workspace into 4 domain tabs (*Settlement*, *Industry & Craft*, *Research*, *Faith & Heritage*) alongside the persistent *Resources* sidebar and *Activity Log*.

---

## 2. Registry Entries & Unlock Graph

### Constants
- `TICKS_PER_GAME_DAY = TICKS_PER_SECOND * SECONDS_PER_GAME_DAY` (`40`)
- `TICKS_PER_SEASON = DAYS_PER_SEASON * TICKS_PER_GAME_DAY` (`3600`)
- `TICKS_PER_YEAR = DAYS_PER_YEAR * TICKS_PER_GAME_DAY` (`14400`)
- `WEATHER_CYCLE_TICKS = WEATHER_CYCLE.length * TICKS_PER_SEASON` (`43200`, 3 game years)
- `FESTIVAL_DURATION_TICKS = TICKS_PER_YEAR` (`14400`)
- `FESTIVAL_MORALE_BONUS = 0.3` (`+30%`)
- `FESTIVAL_COST = { food: 1500, culture: 200, parchment: 10 }`
- `FESTIVAL_FOOD_SAFETY_RESERVE = 200`
- `MIN_MANUAL_CONSECRATE_FAITH = 1`
- `CIVIC_AUTOPLAY_KEYS = ['holdFestival', 'consecrateFaith']`

### Eras (`4 → 5`)
- `era5`: `Era V · Civic Enlightenment` — unlocked via `{ any: [{ technologies: ['theology'] }] }`.

### Resources (`22 → 24`)
| ID | Name | Base Cap | Decimals | Requires | Notes |
|---|---|---|---|---|---|
| `faith` | Faith | `100` | `2` | `technologies: ['theology']` | Consecrated into cumulative `faith.devotion`. |
| `antiquities` | Antiquities | `null` (uncapped) | `2` | `buildings: { sanctuaryGrove: 1 }` | `hiddenWhenEmpty: true`; curated in Sanctuary Groves. |

### Technologies (`12 → 15`)
| ID | Name | Cost | Requires | Unlocks |
|---|---|---|---|---|
| `calendar` | Calendar | `science: 350` | `technologies: ['agriculture']` | Activates seasonal Food cycles & weather |
| `drama` | Drama | `science: 1500, culture: 150, parchment: 15` | `technologies: ['writing', 'calendar']` | Unlocks `Hold Festival` |
| `theology` | Theology | `science: 2200, culture: 400, manuscript: 15` | `technologies: ['philosophy']` | Unlocks `Priest`, `Faith`, `Chapel`, Devotion & Tenets, Era V |

### Buildings (`17 → 20`)
| ID | Name | Domain | Base Cost | Ratio | Effects | Requires |
|---|---|---|---|---|---|---|
| `chapel` | Chapel | `faith` | `minerals: 600, culture: 150, parchment: 15, gold: 15` | `1.15` | `+0.25 Faith/s, +0.08 Culture/s`; `+250 Max Faith, +150 Max Culture` | `technologies: ['theology']` |
| `sanctuaryGrove` | Sanctuary Grove | `faith` | `whiteStags: 8, slab: 25, megalith: 2, gold: 20` | `1.35` | `+0.2 Culture/s, +0.12 Faith/s, +0.002 Antiquities/s`; `+250 Max Culture, +150 Max Faith`; `+3% Morale` | `technologies: ['theology']`, `buildings: { stagPasture: 1 }` |
| `monument` | Monument | `faith` | `megalith: 5, slab: 40, scaffold: 10, antiquities: 1` | `1.4` | `+15% Culture, +15% Faith`; `+400 Max Culture, +300 Max Faith`; `+4% Morale` | `technologies: ['theology']`, `buildings: { sanctuaryGrove: 1 }` |

### Jobs (`5 → 6`)
| ID | Name | Production | Requires |
|---|---|---|---|
| `priest` | Priest | `+0.15 Faith/s` | `technologies: ['theology']` |

### Workshop Upgrades (`19 → 23`)
| ID | Name | Cost | Effect | Requires |
|---|---|---|---|---|
| `winterGranaries` | Winter Granaries | `food: 1200, wood: 300, beam: 10, science: 500` | `seasonalMitigation: 0.3` (`-30%` Winter & Harsh weather Food penalty) | `buildings: { workshop: 1 }`, `technologies: ['calendar']` |
| `civicLiturgy` | Civic Liturgy | `gold: 30, parchment: 15, science: 2000` | `buildingProductionBonus: { temple: { faith: 0.1 } }` | `buildings: { workshop: 1 }`, `technologies: ['theology']` |
| `antiquaryArchives` | Antiquary Archives | `antiquities: 1, manuscript: 20, science: 2400` | `buildingProductionBonus: { sanctuaryGrove: { antiquities: 0.002 } }`, `buildingEffectMultiplier: { monument: 0.25 }` | `buildings: { workshop: 1, sanctuaryGrove: 1 }`, `technologies: ['theology']` |
| `sacredReliquary` | Sacred Reliquary | `antiquities: 2, megalith: 5, gold: 50, science: 2800` | `devotionConversionBonus: 0.25` (`+25%` Devotion from consecrating Faith) | `buildings: { workshop: 1, monument: 1 }`, `technologies: ['theology']` |

### Devotion Tiers (`DEVOTION_TIERS`, 0–10)
| Tier | Name | Min Devotion | Global Production Bonus |
|---|---|---|---|
| 0 | Unkindled | `0` | `+0%` |
| 1 | First Vigil | `100` | `+5%` |
| 2 | Hearth Choir | `500` | `+10%` |
| 3 | Civic Accord | `1,500` | `+15%` |
| 4 | Steadfast Order | `5,000` | `+22%` |
| 5 | Luminous Convocation | `15,000` | `+30%` |
| 6 | Solar Basilica | `50,000` | `+40%` |
| 7 | Gilded Synod | `150,000` | `+52%` |
| 8 | Grand Sanctuary | `500,000` | `+65%` |
| 9 | Eternal Mandate | `1,500,000` | `+80%` |
| 10 | Epochal Light | `5,000,000` | `+100%` |

### Doctrinal Tenets (`DOCTRINES`, 6 progressive all-unlockable tenets)
| ID | Name | Cost | Requires | Effects |
|---|---|---|---|---|
| `solarChant` | Solar Chant | `faith: 150, gold: 15` | `theology`, `minDevotion: 100` | `+15%` Priest output, `+10%` Faith |
| `harvestBlessing` | Harvest Blessing | `faith: 300, gold: 25` | `theology`, `minDevotion: 500` | `+15%` Food, `-10%` Food upkeep |
| `civicHarmony` | Civic Harmony | `faith: 500, culture: 300, gold: 40` | `theology`, `minDevotion: 1500` | `+10%` Morale, `+15%` Culture |
| `artisanGuilds` | Artisan Guilds | `faith: 800, gold: 60, manuscript: 15` | `theology`, `minDevotion: 5000` | `+15%` Craft output, `+10%` Wood, Minerals & Iron |
| `scholarlyVows` | Scholarly Vows | `faith: 1200, gold: 80, compendium: 10` | `theology`, `minDevotion: 15000` | `+20%` Science, `+25%` Library & Academy storage |
| `sanctuaryAccord` | Sanctuary Accord | `faith: 2000, gold: 120, antiquities: 2` | `theology`, `minDevotion: 50000` | `+25%` Faith & Culture, `+25%` Chapel/Sanctuary Grove/Monument storage, `+5%` Morale |

---

## 3. Exact Formulas & Mechanics

### Active Seasons & Weather (`Calendar`)
- `SEASONS` food modifiers: `spring: +0.50`, `summer: +0.20`, `autumn: 0.00`, `winter: -0.45`.
- `WEATHER_STATES`: `warm: +0.15`, `normal: 0.00`, `harsh: -0.15`.
- `WEATHER_CYCLE` (12 seasons = 3 years): `['normal', 'warm', 'normal', 'normal', 'warm', 'normal', 'harsh', 'normal', 'normal', 'warm', 'normal', 'harsh']`.
- For any `tick`:
  - `totalSeasonIndex = Math.floor(tick / TICKS_PER_SEASON)`
  - `seasonIndex = totalSeasonIndex % 4`, `weatherId = WEATHER_CYCLE[totalSeasonIndex % 12]`
  - If `technologies.calendar !== true`: `foodMultiplier = 1`.
  - Else let `rawDelta = season.foodModifier + weather.foodModifier`:
    - `mitigation = clamp(sum(upgrade.seasonalMitigation), 0, 0.9)` (from `winterGranaries = 0.30`).
    - If `rawDelta < 0`, `effectiveDelta = rawDelta * (1 - mitigation)`, else `effectiveDelta = rawDelta`.
    - `foodMultiplier = roundResource(Math.max(0.1, 1 + effectiveDelta))`.
- Applied in `getBaseResourceRates` to gross `rates.food` **before** subtracting settler food upkeep.
- Mean multiplier over the 12-season `WEATHER_CYCLE` with `mitigation = 0`: `1.075` (`1.075 - 1` = `+7.5%`); with `winterGranaries` (`0.3`): `1.12375`. Worst-case Harsh Winter (`-0.60` raw): `0.40` unmitigated, `0.58` mitigated.

### Festivals (`Drama`)
- State: `state.buffs = { festivalUntilTick: 0 }`.
- Active while `state.buffs.festivalUntilTick > state.tick` (`+0.30` Morale).
- `HOLD_FESTIVAL` requires `drama` researched, `!isFestivalActive(state)`, and `FESTIVAL_COST` affordable. Sets `festivalUntilTick = state.tick + FESTIVAL_DURATION_TICKS`.
- Autoplay (`autoplay.civic.holdFestival`): renews only when inactive and all `FESTIVAL_COST` inputs meet `cost + consumerReserve + (food ? 200 : 0)` (clamped to cap).

### Civic Faith, Devotion & Doctrines (`Theology`)
- State: `state.faith = { devotion: 0, tenets: { ...false } }`.
- `CONSECRATE_FAITH`:
  - Manual requires `theology` and `resources.faith >= 1`.
  - Autoplay (`autoplay.civic.consecrateFaith`) triggers **only when `resources.faith >= caps.faith - EPSILON`** (`caps.faith > 0`) to prevent 1-tick oscillation.
  - Converts all current `resources.faith` into `gainedDevotion = roundResource(faithAmount * devotionConversionMultiplier)` (`1 + sum(upgrade.devotionConversionBonus)`), resets `resources.faith = 0`, adds `gainedDevotion` to `state.faith.devotion`.
- `DEVOTION_TIERS` grants an additive base production multiplier (`1 + productionBonus`) in `getResourceMultipliers(state)`.
- `ADOPT_DOCTRINE` requires `theology`, `minDevotion`, and resource cost. Autoplay reserves unlocked unadopted Doctrine costs in `getAutoplayRecipeInputReserves`.

---

## 4. Fast-Forward Horizons & Super-Cycle Jump

1. `getTicksUntilNextEvent` includes:
   - Next season boundary (`TICKS_PER_SEASON - (tick % TICKS_PER_SEASON)`) when `calendar` is active.
   - Festival expiry (`festivalUntilTick - tick`) when a festival is active.
   - Enabled unlocked unadopted `DOCTRINES`, `civic.holdFestival`, and cap-gated `civic.consecrateFaith`.
2. `tryCaseOneJumpForAction`, `tryCaseTwoJump`, and `tryAnalyticalMultiJump` bound `maxSafeTicks` by season boundaries and festival expiry; `tryAnalyticalMultiJump` accelerates `C:consecrateFaith` flows bounded below the next `DEVOTION_TIERS` and `DOCTRINES.minDevotion` thresholds.
3. `trySeasonalSuperCycleJump` accelerates full `WEATHER_CYCLE_TICKS` (`43,200` ticks = 3 years) blocks when `calendar` is active, jobs are stable across worst-case winter (`getMinSeasonalFoodMultiplier`), and festival automation state is steady, using exact 12-season arithmetic mean food rates (`getMeanSeasonalFoodMultiplier`) and amortized festival costs (`FESTIVAL_COST / FESTIVAL_DURATION_TICKS`).

---

## 5. UI Modularization & Domain Tabs (`A1`)

- Left persistent sidebar: `src/ui/views/resources-sidebar.js` (`resourcesPanel`, `resources`).
- Right tabbed workspace (`role="tablist"` / `role="tabpanel"`), persisted via `activeTab` in `chronociv:ui`:
  - `settlement` (`src/ui/views/settlement-view.js`): `settlementPanel` → `structures`, `workforce`, `expeditions`, `festivals`
  - `industry` (`src/ui/views/industry-view.js`): `crafting`, `upgrades`
  - `research` (`src/ui/views/research-view.js`): `research`
  - `faith` (`src/ui/views/faith-view.js`): `faithDevotion`, `doctrines`, `sanctuaries`
- Shared building card component: `src/ui/building-card.js`.
- All new collapsible section IDs (`festivals`, `faithDevotion`, `doctrines`, `sanctuaries`) are registered in `COLLAPSIBLE_SECTION_IDS` (`src/runtime/storage.js`).
- All new `src/ui/**/*.js` files are added to `PRECACHE_ASSETS` in `sw.js` with `CACHE_VERSION = 'v4'`.
