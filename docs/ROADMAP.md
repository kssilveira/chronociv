# ChronoCiv Expansion Roadmap (`Era IV+` → Endgame)

> **Status:** Living master roadmap for expanding `chronociv` beyond v0.1 (`Era I–IV`). **All planned waves (Waves 1–7, `Era IV–IX` + `Meta Layer` + `Endgame`) are completed.**
> **Workflow:**
> 1. This document defines the **clean-room rules**, **upfront architectural prerequisites**, and **ordered playable waves**.
> 2. Immediately before implementing each wave, write a focused **per-wave design spec** (exact formulas, registry entries, balance targets, UI layout, and autoplay rules) informed by how the previous wave actually plays.
> 3. Implement and verify waves sequentially so `main` stays playable, deterministic, and offline-fast-forward safe after every milestone.

---

## 1. Current Baseline (`v0.1` — Era I–IV)

As defined in [`src/engine/definitions.js`](../src/engine/definitions.js), `chronociv` currently provides:

- **Eras (4):** `era1` (`Dawn Camp`), `era2` (`Settled Craft`), `era3` (`Civic & Masonry`), `era4` (`Mechanized Age`).
- **Calendar:** 4 seasons (`Spring`, `Summer`, `Autumn`, `Winter`), `DAYS_PER_SEASON = 90` (`DAYS_PER_YEAR = 360`) at `SECONDS_PER_GAME_DAY = 2` and `TICKS_PER_SECOND = 5` (`TICK_DURATION_MS = 200`).
- **Resources (22):**
  - Core & extracted: `food`, `wood`, `minerals`, `iron`, `gold`, `coal`, `science`, `culture`, `stamina`
  - Luxuries & rare: `furs`, `ivory`, `whiteStags`
  - Crafted: `beam`, `slab`, `plate`, `steel`, `gear`, `scaffold`, `parchment`, `manuscript`, `compendium`, `megalith`
- **Buildings (17):** `gardenPlot`, `hut`, `library`, `barn`, `workshop`, `pasture`, `stagPasture`, `mine`, `smelter` (toggleable), `academy`, `logHouse`, `lumberMill`, `aqueduct`, `warehouse`, `amphitheatre`, `tradepost`, `temple`.
- **Jobs (5):** `woodcutter`, `scholar`, `farmer`, `hunter`, `miner`.
- **Crafting Recipes (11):** `refineFood`, `craftBeam`, `craftSlab`, `craftPlate`, `craftSteel`, `craftGear`, `craftScaffold`, `craftParchment`, `craftManuscript`, `craftCompendium`, `craftMegalith`.
- **Technologies (12):** `agriculture`, `archery`, `animalHusbandry`, `mining`, `metalWorking`, `mathematics`, `construction`, `engineering`, `machinery`, `writing`, `currency`, `philosophy`.
- **Workshop Upgrades (19):** `foodEnrichment`, `mineralHoes`, `ironHoes`, `mineralAxe`, `ironAxe`, `expandedBarns`, `reinforcedBarns`, `compositeBow`, `bolas`, `huntingArmor`, `reinforcedSaw`, `goldOre`, `deepMining`, `coalFurnace`, `steelAxe`, `crossbow`, `steelArmor`, `reinforcedWarehouses`, `ironwoodHuts`.
- **Expeditions (1):** `sendHunters`.
- **Simulation, Runtime & UI:**
  - Pure headless kernel (`src/engine/`): `tick()`, `stepTicks()`, `step-cache.js`, `autoplay.js`, and event-driven + flow-through macro-step `fastForward()` (`src/engine/fast-forward.js`).
  - Multi-timeline runtime (`src/runtime/`): concurrent timelines (`manager.js`), `1×`–`100×` speed multipliers, Web Worker loop (`worker.js`, `worker-client.js`, `loop.js`), `localStorage` persistence (`storage.js`), and multi-tab guard (`tab-guard.js`).
  - Custom UI (`src/ui/`): in-place DOM updates (`render.js`, `action-card.js`, `dom.js`), ~10 Hz `requestAnimationFrame` gating (`frame-scheduler.js`), per-timeline coalesced `Activity Log` (`activity-log.js`, `activity-panel.js`), desktop/keyboard/touch tooltips (`tooltip.js`), offline catch-up banner (`offline-banner.js`), and PWA precaching (`sw.js`).

---

## 2. Clean-Room & Differentiation Guidelines

Per [`AGENTS.md`](../AGENTS.md), `chronociv` is a **strict clean-room implementation** inspired by the incremental civilization genre depth of *Kittens Game*, not a port or 1-for-1 clone:

1. **Never copy** source code, prose/flavor text, localization files, CSS/art assets, or 1-for-1 balance tables and dependency graphs.
2. **Reuse common English, historical, scientific, and genre terms** where appropriate (`Coal`, `Titanium`, `Oil`, `Uranium`, `Faith`, `Quarry`, `Harbor`, `Magneto`, `Reactor`, `Factory`, `Astronomy`, `Rocketry`, `Spring`–`Winter`, etc.).
3. **Avoid all *Kittens Game* brand terms, fictional lore, and distinctive cast:**
   - No cat-themed terminology.
   - No `Unicorns` / `Alicorns` / `Necrocorns` / `Tears` / `Blackcoin` / `Sorrow` / `Elders` / `Leviathans`.
   - No distinctive animal trade-race lineup (`Zebras`, `Griffins`, `Lizards`, `Sharks`, `Nagas`, `Spiders`, `Dragons`).
   - No signature late-game prestige lore (`Paragon`, `Burned Paragon`, `Karma`, `Time Crystals`, `Relics`, `Blazars`, `Chronosphere` / `Void` lore).
4. **Build `chronociv`'s own identity & automation-first design:**
   - Lean into the **human civilization & Parallel Timelines** theme.
   - Because `chronociv` has first-class **Autoplay**, **`100×` Chronometer**, and **offline `fastForward()`**, replace tedious manual-click mechanics (such as fleeting sky popups or repetitive manual praising/trading) with deterministic, automation-friendly systems.

### Clean-Room Concept Mapping

| Genre System | Avoided *Kittens Game* Lore / Pattern | `chronociv` Original Direction |
|---|---|---|
| **Diplomacy & Trade Partners** | Animal race cast (`Zebras`, `Lizards`, `Sharks`, etc.) | Neighboring human polities & guilds (e.g., *Maritime League*, *Mountain Clans*, *Caravan Confederacy*, *Scholar-Republic*, *Forge Syndicate*) |
| **Rare / Sanctuary Branch** | `Unicorns`, `Alicorns`, `Ziggurats`, `Tears`, `Sorrow` | Expand the existing **`White Stags` / `Stag Pasture`** sanctuary line into **Civic Heritage & Archaeological Wonders** (`Relic` avoided → use *Artifacts* / *Antiquities* / *Sanctuary Shrines*) |
| **Faith & Devotion** | Praise the Sun / Apocrypha / Cryptotheology | **Civic Faith, Devotion Pool & Doctrinal Tiers** (`Faith` → **Devotion** pool, Order tiers, civic tenets) |
| **Sky / Astronomy Events** | Clickable random sky event banner | Deterministic **Observatory cadence** & automated **Star Chart** logging |
| **Villager Leaders / Ranks** | Individual kitten objects with traits/ranks | **Skipped (Settled)** — `state.jobs` stays as integer worker counts per job with no individual settler entities or leadership layer |
| **Prestige & Meta Perks** | `Paragon`, `Karma`, `Metaphysics` | **Timeline Legacy**, **Epoch Perks**, and **Challenge Directives** (per-timeline) |
| **Endgame Time / Carry-Over** | `Time Crystals`, `Chronosphere`, `Blazars` | **Chrono-Anchors**, **Epoch Leaps**, and **Deep-Time Archive** (fully per-timeline, isolated across timelines) |

---

## 3. Architectural Prerequisites & Engine Invariants

### Settled Architecture Decisions

The 7 cross-wave architectural choices below are locked so all waves can proceed autonomously. All routine content, clean-room naming, balance numbers, autoplay thresholds, and internal file organization use recommended defaults automatically without pausing for questions unless an unexpected architectural blocker arises.

| # | Area | Locked Decision |
|---|---|---|
| **1** | **UI Navigation (`A1`)** | **Single scrollable page per timeline** (sticky `Resources` sidebar + stacked modular views: *Settlement*, *Industry & Craft*, *Research*, *Trade*, *Faith & Heritage*, *Space*, *Legacy*, *Activity Log* + sticky quick-navigation jump bar with ready dots and `↑ Top`), retaining modular `src/ui/views/*.js` files. |
| **2** | **Randomness (`A3`)** | **Pure deterministic cadence & expected yields** for repeatable actions and seasonal cycles (no per-tick/per-action RNG or seeded PRNG). |
| **3** | **Settler Leadership (`A7`)** | **Skipped (Settled)** — keep `state.jobs` as flat integer worker counts with no individual settler entities, traits, or leadership layers. |
| **4** | **Prestige Scope (`A9`)** | **Per-timeline prestige** (`GameState` v2 `meta` lives independently inside each timeline). |
| **5** | **Parallel Timeline Isolation (`A10`)** | **100% isolated timelines forever** (no cross-timeline bonuses, shared vaults, or Timeline Convergence). |
| **6** | **`Auto all` Full-Game Reachability** | From `createInitialState()` with `createDefaultAutoplay(true)` (0 resets), `Auto all` must reach 100% of implemented game content without manual clicks, blocking choices, or soft-locks. Irreversible meta actions (Timeline Reset, starting Challenges, spending `Legacy` on Epoch Perks) stay manual-only. |
| **7** | **Zero Reset-Gated Content** | The entire game (all Eras, techs, buildings, polities, space missions/colonies, and Wave 7 endgame) must be 100% reachable in a single uninterrupted 0-reset run. Timeline Reset, `Legacy`, Epoch Perks, and Challenge rewards grant **only speed/QoL acceleration and cosmetics**, never gated content or mandatory caps. |

### Target Play Loop & Pacing
- **Daily Check-In Cadence (`100×` + `Auto all`):** The target idle experience is a player running `Auto all` at `100×` speed (plus offline `fastForward()` catch-up) and checking in roughly once per day to inspect progress at a glance (offline catch-up summary, Era badge, Activity Log, and Wave 6+ Legacy/Epoch Perk preview) and decide whether to keep pushing their 0-reset run, trigger an optional Timeline Reset for speed/QoL/cosmetic benefits, or run an optional Challenge on another isolated timeline.
- **Pacing Ruler:** Balance Waves 1–7 against this daily `100×` + `Auto all` check-in cadence so progression feels meaningful across check-ins—neither finishing in minutes nor stalling for months without a reset.

Every system below changes core engine, runtime, or UI assumptions. Designing them upfront prevents late-stage rewrites and preserves `chronociv`'s non-negotiable invariants:
- **Zero `Date.now()` / `Math.random()`** inside `src/engine/`.
- **Deterministic bounded-tolerance parity** between `stepTicks()` and the unified event-driven + flow-through macro-step `fastForward()` (exact on linear segments, tight bounded tolerance on macro-steps).
- **Long-horizon speed** (`365` game days at `100×` well under `5000ms` in `test/engine-fast-forward.test.js`).
- **Piecewise-constant rates** between discrete state/threshold transitions (or smooth duty-cycle averaging in macro-steps).
- **`Auto all` 0-reset reachability** across 100% of implemented in-run content from `createInitialState()`.
- **Zero reset-gated content or caps** (Reset grants only speed/QoL acceleration and cosmetics).

### A1. UI Modularization, Sticky Quick-Nav & Single-Page Stack *(Prerequisite in Wave 1)*
- **Problem:** [`src/ui/render.js`](../src/ui/render.js) grew large as new domain systems were added, while players wanted all unlocked domain sections on a single scrollable timeline page rather than hidden behind domain tabs.
- **Change:** Split `src/ui/` into per-domain view modules (`src/ui/views/*.js`) rendered as a single scrollable page per timeline: sticky `Resources` sidebar on the left, stacked domain sections + `Activity Log` on the right, and a sticky `.quick-nav-bar` pinned at the top with jump pills, actionable ready dots, section auto-expand, and `↑ Top`, while keeping `10 Hz` `frame-scheduler.js`, `action-card.js`, and `tooltip.js`.
- **Invariants:**
  - Keep `chronociv:ui` storage (`src/runtime/storage.js`) backward-compatible with legacy preferences.
  - Register every new collapsible section ID in `COLLAPSIBLE_SECTION_IDS` (`src/runtime/storage.js`).
  - Add every new `src/**/*.js` file to `PRECACHE_ASSETS` in `sw.js` (and bump `CACHE_VERSION`).

### A2. Active Seasons, Weather & Timed Buffs *(Prerequisite in Wave 1)*
- **Problem:** `SEASONS` is currently cosmetic in `definitions.js`. Making seasons affect food production—and adding timed buffs like Festivals—changes resource rates over time.
- **Change:**
  - Store timed buff expiry ticks (e.g., `state.buffs.festivalUntilTick`) and optional seasonal weather state in `GameState`.
  - Apply seasonal, weather, and active buff multipliers in `derived.js`.
- **Fast-Forward Constraint:** Add **next season boundary** and **next buff expiry tick** to `getTicksUntilNextEvent()` in `src/engine/fast-forward.js`. Because multipliers stay constant within each season/buff window, `advanceResourcesLinear()` stays $O(1)$ per segment.

### A3. Pure Deterministic Cadence Policy *(Settled — Waves 1–4)*
- **Problem:** `src/engine/` forbids `Math.random()`. Naive PRNG calls on ticks, crafts, or trades would break deterministic macro-step flow assumptions in `fastForward()`.
- **Locked Policy:**
  - **All repeatable actions (trades, hunts, sky observations):** Use **pure deterministic expected yields, fixed-cadence intervals, or deterministic pity counters** so `fastForward()` macro-step flow propagation remains accurate and deterministic.
  - **Seasonal cycles & weather:** Use deterministic cycles/modifiers (no seeded PRNG needed anywhere in `src/engine/`).

### A4. Cumulative Devotion / Tier Pools *(Prerequisite in Wave 1)*
- **Problem:** Faith-style systems accumulate a resource (`faith`), convert it into a cumulative pool (`devotion`), and unlock global production tiers. If autoplay converted `faith` every tick, `fastForward()` jump horizons would collapse to 1 tick.
- **Change:**
  - Store cumulative pool and unlocked tier/doctrine flags in `GameState`.
  - Gate automated conversion behind a **cap or high-water threshold** (e.g., convert only when `faith` reaches cap or a configured threshold), and expose that threshold horizon in `getTicksUntilNextEvent()`.

### A5. Diplomacy & Trade State Slice *(Prerequisite in Wave 2)*
- **Problem:** Trade partners introduce partner discovery, embassies, standing/trust, multi-resource exchanges, and ship-scaled yields.
- **Change:**
  - Add `diplomacy` to `GameState` (discovered polities, standing, embassy counts, unlocked trade deals).
  - Add `TRADE`, `BUILD_EMBASSY`, and `GRANT_CONCESSION` (or envoy) actions in `src/engine/actions.js`.
- **Fast-Forward Constraint:** Register automated repeatable trades in `REPEATABLE_TOPO_ORDER` (`src/engine/registries.js`) with acyclic input/output ordering and reserve rules in `autoplay.js` so `fastForward()` macro-step flow propagation accelerates trade loops automatically.

### A6. Energy / Power Grid Flow Resource *(Prerequisite in Wave 3)*
- **Problem:** Buildings like `Steamworks`, `Magneto`, `Factory`, `Reactor`, and `Orbital Array` produce or consume **Power (Watts)** continuously without stockpiling it.
- **Change:**
  - Compute instantaneous `energySupply`, `energyDemand`, and `energyRatio` / brownout penalty in `derived.js` + `step-cache.js` (recomputed only when building counts, active toggles, or power upgrades change).
  - Apply brownout penalties piecewise-constantly across ticks.
- **Autoplay Constraint:** Teach `autoplay.js` a brownout guard (`wouldBuildingCauseBrownout`) alongside `wouldBuildingMakeRateNegative` so `Auto all` never toggles or buys consumers into a deficit.

### A7. Settler Leadership / Ranks *(Skipped — Settled)*
- **Decision:** Do **not** implement settler leadership, individual villager entities, traits, or job-mastery council layers.
- **Invariant:** Keep `state.jobs` as flat integer worker counts so saves, Worker cloning, and per-tick production stay minimal and fast.

### A8. Multi-Zone / Space Registry *(Prerequisite in Wave 5)*
- **Problem:** Orbital and planetary outposts differ from terrestrial structures: they are gated by one-time Space Missions, grouped by celestial zone, and often scale energy, fuel upkeep, and global storage caps.
- **Change:**
  - Add `SPACE_MISSIONS` (one-time projects) and `SPACE_BUILDINGS` (or a `zone` descriptor on `BUILDINGS`), keeping declarative cost/production/cap/power definitions compatible with `step-cache.js`.
  - Keep space structures additive to the same derived pipeline (`caps`, `rates`, `energy`) so `fastForward()` requires no separate simulation loop.

### A9. Prestige, Persistent Meta-State & Challenges (`GameState` v2) *(Prerequisite in Wave 6)*
- **Problem:** Currently `GameState` (`version: 1`) represents a single run inside a timeline. Prestige resets, permanent perks, challenge modes, and lifetime statistics must survive a run reset.
- **Change:**
  - Upgrade `GameState` to `version: 2` (separating `run` state or preserving a `meta` block across `RESET_TIMELINE` actions: `resets`, `legacy`, `perks`, `completedChallenges`, `activeChallenge`, `achievements`, `stats`), with lossless `v1 -> v2` migration in `src/runtime/storage.js`.
  - **Locked Scope:** Prestige is **per-timeline** — each parallel timeline owns its own independent `meta` (Legacy, Epoch Perks, Challenges, Stats), preserving full timeline isolation.
  - Challenge modifiers (e.g., disabled trade, harsher winter, capped storage) hook cleanly into `derived.js` and `actions.js` via declarative challenge rule flags.

### A10. Cross-Reset Carry-Over (`Chrono-Anchors`) *(Prerequisite in Wave 7)*
- **Problem:** Endgame Chrono-Anchors carry partial resources across a Timeline Reset without breaking parallel timeline independence.
- **Change:**
  - Model carry-over as an explicit deterministic snapshot transform inside `RESET_TIMELINE`.
  - **Locked Isolation:** Parallel timelines stay **100% isolated forever** — never read or aggregate state from other timelines inside `src/engine/` or `src/runtime/manager.js`.

---

## 4. Wave-by-Wave Expansion Roadmap

### Wave 1 — Seasons, Festivals, Civic Faith & UI Tabs (`Era IV–V`) — **Completed**
*Completes the early-to-mid civic experience and establishes the UI/engine foundation for all later waves. Spec: [`docs/waves/wave-1-seasons-faith-tabs.md`](./waves/wave-1-seasons-faith-tabs.md).*

- **Architecture Prerequisites:** **A1** (UI Tab Split), **A2** (Active Seasons & Timed Buff Horizons), **A3** (Deterministic Cadence Policy), **A4** (Cumulative Devotion Pool) — *all implemented.*
- **Features:**
  - **Modular Single-Page UI Architecture:** Split `src/ui/render.js` into modular views (`src/ui/views/*.js`) stacked in a single scrollable page per timeline (*Settlement*, *Industry & Craft*, *Research*, *Faith & Heritage*, and *Activity Log* alongside a sticky `Resources` sidebar and sticky quick-navigation jump bar with `↑ Top` and ready dots).
  - **Active Seasons & Weather:** `Calendar` technology activates seasonal `food` production modifiers (lush `Spring`, steady `Summer`, modest `Autumn`, harsh `Winter`) and deterministic 4-year weather states (`Warm` / `Normal` / `Harsh`).
  - **Festivals:** `Festival` civic action (unlocked via `Drama` tech) spending `food`, `culture`, and `parchment` to activate a timed settlement morale & production boost (`buffs.festivalUntilTick`), with optional autoplay renewal on expiry.
  - **Civic Faith & Devotion:**
    - New job: `Priest` (generates `faith`).
    - New resource: `faith` (capped; auto-consecrated into cumulative `devotion` pool when storage cap is reached).
    - New buildings/upgrades/systems: `Chapel` tier, `Theology` technology, Devotion Tiers (`Tier 0`–`Tier 10`), and **Doctrinal Tenets** (6 progressive, all-unlockable passive bonuses to production, caps, and morale — zero mutually exclusive gates that stall `Auto all`).
  - **Heritage Sanctuary Expansion:** Deepens `White Stags` / `Stag Pasture` with a non-unicorn **Sanctuary / Antiquities** branch (`Sanctuary Grove`, `Monument`, and `Reliquary`/`Sanctuary` upgrades) linking hunt/sanctuary yields to Culture and Faith.
- **Autoplay & Fast-Forward:**
  - `getTicksUntilNextEvent()` handles season/weather boundaries, festival expiry, and faith consecration cap events.
  - Autoplay converts `faith -> devotion` only at cap (no 1-tick oscillation) and maintains Festivals reserve-safely without starving Food/Culture reserves.
- **Exit Criteria:** **Verified** — all pre-existing and Wave 1 mechanics pass `node --test`, UI tabs/sidebar are responsive on desktop & mobile, `fastForward()` vs. `stepTicks()` parity holds across multi-year seasonal/festival/faith runs, and `Auto all` reaches 100% of Wave 1 content from tick 0 with 0 resets well under the `5000ms` 365-day `100×` benchmark.

---

### Wave 2 — Diplomacy, Trade & Maritime Age (`Era V`) — **Completed**
*Adds external interaction, maritime scaling, `Titanium` acquisition, and blueprint-driven tech progression. Spec: [wave-2-diplomacy-trade-maritime.md](docs/waves/wave-2-diplomacy-trade-maritime.md).*

- **Architecture Prerequisites:** **A5** (Diplomacy & Trade State Slice — implemented in `state.diplomacy.polities`).
- **Features:**
  - **Resources:** `titanium` (initially imported via trade, later expanded domestically), `blueprint` (crafted or trade-acquired tech/upgrade currency), and new trade-exclusive luxuries (`spices`, `silk`) expanding the morale luxury pool.
  - **Buildings & Ships:** `Harbor` (coastal storage + ship capacity), `Trade Ship` (craftable/buildable fleet unit boosting harbor storage and trade yields), `Embassy` (per-polity standing & bonus unlock).
  - **Technologies & Upgrades:** `Navigation`, `Civil Service`, `Cartography`, `Merchant Guilds`, `Cargo Holds`, `Titanium Tools`, `Alloyed Axes`.
  - **Original Neighboring Polities (5):**
    - *Riverland Agrarians* (`gold`/`food` → `wood`/`spices`)
    - *Mountain Clans* (`gold`/`wood` → `minerals`/`iron`/`coal` & early `titanium`)
    - *Maritime League* (`gold`/`iron`/`coal` → high-volume `titanium` & `blueprint` trade, `2×` ship yield scaling)
    - *Caravan Confederacy* (`ivory` → `gold`/`spices`/`silk`)
    - *Scholar-Republic* (`gold`/`culture`/`manuscript` → `science`/`blueprint` & `-2%` tech science discount per embassy up to `-25%`)
- **Autoplay & Fast-Forward:**
  - Automated trading uses deterministic expected yields (no per-trade RNG) and respects `REPEATABLE_TOPO_ORDER` + input reserves in `autoplay.js` and `fast-forward.js`.
- **Exit Criteria:** **Verified** — Trade, embassies, and ship scaling work seamlessly under `Auto all`, `100×` speed, and `fastForward()` multi-jump.

---

### Wave 3 — Geology, Industrialization & Power Grid (`Era V–VI`) — **Completed**
*Introduces fossil fuels, heavy materials, machine automation, and the electrical power grid. Spec: [`docs/waves/wave-3-geology-industrialization-power.md`](./waves/wave-3-geology-industrialization-power.md).*

- **Architecture Prerequisites:** **A6** (Energy Supply/Demand Flow System + Brownout-Safe Autoplay — implemented in `derived.js`, `step-cache.js`, `autoplay.js`, and `fast-forward.js`).
- **Features:**
  - **Era V–VI Resources (4):** `oil` (initially capped at `150` base + `+150` per `Oil Well`, boosted `+50%` by `Concrete Foundations`), `concrete`, `alloy` (`demandDriven: true`), and `kerosene`.
  - **Buildings & Toggleable Converters (8, `domain: 'industry'`):** `Quarry`, `Mint` (toggleable `gold`/`stamina` → `furs`/`ivory`), `Oil Well`, `Steamworks` (toggleable `coal` → `+2W` + global prod), `Calciner` (toggleable `minerals + oil -1W` → `iron + titanium`), `Magneto` (toggleable `oil` → `+5W` + global prod), `Factory` (`-2W` grid-powered craft bonus & science mult), and `Biolab` (`-1W` biofuel + food/science synergy).
  - **Job (1):** `Geologist` (unlocked by `Chemistry`, produces `coal` and traces of `gold`, boosted `+50%` by `Pneumatic Drills`).
  - **Technologies (5) & Upgrades (5):** `Chemistry`, `Electricity`, `Metallurgy`, `Industrialization`, `Combustion`; `Pneumatic Drills`, `Rotary Kilns`, `Bessemer Process`, `Concrete Foundations`, `Pumpjack`.
  - **Power Grid & UI:** `getEnergyContext` computes net power and brownout efficiency (`BROWNOUT_MIN_EFFICIENCY = 0.25`); `Industry & Craft` includes a collapsible `Industrial Facilities` (`'facilities'`) section with Power Grid summary bar and `.power-grid-pill` in timeline headers.
- **Autoplay & Fast-Forward:**
  - `step-cache.js` caches structural `energy` and `brownoutBlocked`; `autoplay.js` enforces `wouldBuildingCauseBrownout`, toggleable `togglePriority` ordering, `autoplayInputCapFraction` fuel margins, and unbuilt-consumer energy headroom.
  - `fast-forward.js` integrates smooth Mint luxury flow propagation and demand-capped pre-`craftSteel` `craftPlate` satisfaction.
- **Exit Criteria:** **Verified** — `Mint` luxury stabilization, `Steamworks`/`Magneto`/`Calciner` toggle scaling, Power Grid brownout/recovery, `fastForward()` parity, and 0-reset `Auto all` full-game reachability (`Era I–VI`, all 30 buildings, 23 techs, 32 upgrades) pass `node --test` well under the `< 5000ms` 365-day `100×` benchmark.

---

### Wave 4 — Atomic Age, Astronomy & Deep Engineering (`Era VI–VII`) — **Completed**
*Bridges late terrestrial industry to orbital capability through astronomy, nuclear energy, and precision automation. Spec: [`docs/waves/wave-4-atomic-astronomy-engineering.md`](./waves/wave-4-atomic-astronomy-engineering.md).*

- **Architecture Prerequisites:** **A3** (Deterministic Astronomical Cadence).
- **Features:**
  - **Era VI–VII Resources (2):** `Star Chart` (`starchart`) for deterministic astronomical telemetry and `Uranium` (`uranium`, base cap `50`) as fissile reactor fuel.
  - **Buildings (4):** `Observatory` (`+0.05 Star Chart/s`, `+25% Science`, `+1000 Science` cap), `Vault` (bulk late storage for `Wood`, `Minerals`, `Iron`, `Coal`, `Gold`, `Titanium`, `Oil`, and `Uranium`), `Accelerator` (`domain: 'industry'`, toggleable `-2W` `Titanium` → `Uranium` + `Science`/`Uranium` caps, `togglePriority: 18`), and `Nuclear Reactor` (`reactor`, `domain: 'industry'`, toggleable `Uranium`-fueled `+12W` power + `+10% Global production`, `togglePriority: 15`).
  - **Job (1):** `Engineer` (unlocked by `Robotics`, granting `craftBonusPerWorker: 0.04` `+4%` Craft output per worker alongside linear `Science`, `Gear`, and `Alloy` assembly).
  - **Technologies (6) & Upgrades (5):** `Astronomy`, `Acoustics`, `Physics`, `Nuclear Fission`, `Particle Physics`, and `Robotics` (`Era VII · Atomic Age`); `Lunar Telemetry`, `Thorium Enrichment`, `Automated Assembly`, `Synchrotron Coils`, and `Reinforced Vaults`.
  - **Expedition (1):** `Sky Survey` (`skySurvey`, `reserveSafe: true`) converting surplus `Science` above unlocked research/upgrade reserves into `Star Chart`s.
- **Autoplay & Fast-Forward:**
  - `derived.js` adds `hasActiveToggleableConsumer` uranium-cap continuity so `Accelerator` keeps output room when `Nuclear Reactor` is active, plus `TECH_PROD_MULT` (`Acoustics`, `Particle Physics`) and `CRAFT_BONUS_JOBS` (`Engineer`).
  - `autoplay.js` implements 2-pass power-credit convergence in `computeAutoplayActiveBuildingTargets` so lower-priority `Nuclear Reactor` power unlocks `Accelerator`/`Calciner` expansion without brownout stalls, plus `getAutoplayExpeditionThresholdCost` for reserve-safe `Sky Survey`.
  - `fast-forward.js` integrates `hasActiveToggleableConsumer` wakeups and Phase 5 / post-Phase-5 reserve-safe expedition macro-steps cleanly under `fastForward()`.
- **Exit Criteria:** **Verified** — `fastForward()` parity, 2-pass `Reactor` power budgeting, `Sky Survey` Science reserve protection, and 0-reset `Auto all` reachability (`Era I–VII`, all 34 resources, 34 buildings, 8 jobs, 29 techs, 37 upgrades, 2 expeditions) pass `node --test` (238/238) under the `< 5000ms` 365-day `100×` benchmark.

---

### Wave 5 — Spacefaring & Off-World Colonies (`Era VII–VIII`) — **Completed**
*Expands the civilization off-world with mission gates, orbital infrastructure, and megastructure storage. Spec: [`docs/waves/wave-5-spacefaring-colonies.md`](./waves/wave-5-spacefaring-colonies.md).*

- **Architecture Prerequisites:** **A8** (Multi-Zone `SPACE_MISSIONS` + `domain: 'space'` / `SPACE_ZONES` `BUILDINGS` Registry + Single-Page Space View — *implemented*).
- **Features:**
  - **Resources (3):** `Helion` (`helion`, lunar harvest/refinery isotope), `Exotic Isotope` (`exoticIsotope`), and `Antimatter` (`antimatter`, base cap `25` scaled by `Antimatter Containment` & `Cryo Storage`).
  - **Technologies (4) & Space Upgrades (5):** `Rocketry`, `Orbital Engineering`, `Deep-Space Propulsion`, and `Exotic Physics` (`Era VIII · Spacefaring Age` triggered by `Orbital Survey` or `Orbital Engineering`); `Orbital Assembly`, `Cryo Insulation`, `Fusion Thrusters`, `Orbital Photovoltaics`, and `Magnetic Bottles`.
  - **Ground Gate:** `Spaceport` (`spaceport`, `spaceGround`), granting `-5%` additive launch cost reduction on Kerosene & Star Charts for off-world missions and off-world buildings with diminishing returns soft cap at `50%` (`LAUNCH_COST_REDUCTION_SOFT_CAP = 0.5`).
  - **Space Missions (4) & Off-World Structures (12 across 5 `SPACE_ZONES`):**
    1. *Ground Launch Infrastructure:* `Spaceport`.
    2. *Low Orbit (`Orbital Survey`):* `Satellite`, `Orbital Station`.
    3. *Lunar Surface (`Lunar Landing`):* `Lunar Outpost` (`helion` production & cap), `Cryo Storage` (`+5%` global resource cap multiplier + direct `helion`/`titanium`/`oil`/`uranium` storage).
    4. *Red Planet & Belt (`Red Planet & Belt Expedition`):* `Dust Extractor`, `Belt Harvester`, and toggleable `Orbital Refinery` (`togglePriority: 12`, `-2 W`, cracks `Oil + Titanium` → `Helion + Alloy + Kerosene`).
    5. *Outer Giants & Deep Space (`Outer Giants Survey`):* `Gas Skimmer`, `Solar Array` (`+18 W` orbital power + `+6%` global production), toggleable `Antimatter Containment` (`togglePriority: 11`, `-5 W`, `Uranium` → `Antimatter`), and `Deep-Space Beacon` (`-4 W`, `+8%` Global production + Star Charts/Science).
  - **UI & Persistence:** Stacked `Space` domain view (`src/ui/views/space-view.js`) with Space Missions strip, Spaceport launch discount & Cryo storage multiplier pills, 5 collapsible zone sections (`'space'`, `'spaceMissions'`, `'spaceGround'`, `'spaceLowOrbit'`, `'spaceLunar'`, `'spaceRedPlanet'`, `'spaceDeepSpace'` in `COLLAPSIBLE_SECTION_IDS`), `SPACE_MISSION_COMPLETED` Activity Log + Offline Banner chips, and precached in `sw.js` (`CACHE_VERSION = 'v11'`).
- **Autoplay & Fast-Forward:**
  - `autoplay.spaceMissions` reserves Kerosene, Star Charts, Alloy, Helion, and Exotic Isotopes, launches missions sequentially without stalling terrestrial/power economies, invalidates cached Spaceport launch costs incrementally via `step-cache.js`, enforces brownout safety & priority targets across `Orbital Refinery` and `Antimatter Containment`, and optimizes multi-season/macro-step jumps cleanly in `fast-forward.js`.
- **Exit Criteria:** **Verified** — Space view, soft-capped launch discounts, Cryo Storage global cap multipliers, brownout-safe toggleable converters, `fastForward()` parity, and 0-reset `Auto all` full-game reachability (`Era I–VIII`, 37 resources, 46 buildings, 8 jobs, 33 techs, 42 upgrades, 4 Space Missions) pass `node --test` (**244/244**) with the 365-day `100×` benchmark completing in ~`3.1s` (`< 5000ms`).

---

### Wave 6 — Timeline Reset, Legacy Perks & Challenges (`Meta Layer`) — **Completed**
*Introduces `chronociv`'s optional prestige loop, speed/QoL/cosmetic progression, and replayable challenge rulesets—while keeping 100% of game content reachable in a 0-reset run. Spec: [`docs/waves/wave-6-prestige-legacy-challenges.md`](./waves/wave-6-prestige-legacy-challenges.md).*

- **Architecture Prerequisites:** **A9** (`GameState` v2 migration in `src/runtime/storage.js`, per-timeline `meta` state, declarative challenge rule hooks — *implemented*).
- **Features:**
  - **Timeline Reset (Optional Prestige — Speed & Cosmetics Only):**
    - `RESET_TIMELINE` resets the current run (`createResetRunState`) while preserving `meta` (100% of Era I–VIII content remains reachable with 0 resets).
    - Awards **`Legacy`** based on population above `5`, Era reached (`Era I–VIII`), researched technologies, Devotion Tier, Space Missions, and optional active Challenge completion bonus (`getPendingLegacyBreakdown`).
    - `Legacy` grants a **speed-only** global production multiplier (`+0.5%` per Legacy linear up to `+50%`, asymptotic ceiling `+200%` via `getLegacyProductionBonus`).
  - **Epoch Perks (`EPOCH_PERKS`, 8):** `Head-Start Supplies`, `Pioneer Charter`, `Accelerated Tempo`, `Scholarly Lineage`, `Master Artisans`, `Inherited Momentum`, `Expedited Logistics`, and `Chronicle Atelier` — speed, head-start QoL, and cosmetic unlocks with zero content/cap gates.
  - **Challenge Directives (`CHALLENGES`, 4):**
    - *Endless Winter* (`endlessWinter`, permanent Harsh Winter food penalty; goal: `Engineering`)
    - *Autarky* (`autarky`, diplomacy/embassies/trade disabled; goal: `Electricity`)
    - *Frugal Stores* (`frugalStores`, `0.5×` global finite storage caps; goal: `Engineering`)
    - *Ironman* (`ironman`, autoplay disabled for the run; goal: `Philosophy`)
  - **Cosmetics, Achievements & Lifetime Chronicle:** 7 `COSMETIC_CRESTS`, 5 `COSMETIC_THEMES`, 12 `ACHIEVEMENTS` (`firstSettlement`–`challengeVictor`), and live-merged `getLifetimeStats` (`priorTicks`, peak population, highest Era, best reset, challenges cleared).
  - **UI & Persistence:** `Legacy` domain view (`src/ui/views/legacy-view.js`) with 5 collapsible sections (`legacyReset`, `epochPerks`, `challenges`, `cosmetics`, `achievementsStats`), two-click confirmation for Reset / Start Challenge / Abandon Challenge, top-bar `.crest-badge`, `data-chronicle-theme` accent palettes, `.challenge-pill`, Ironman `Auto all` lock, Autarky banner in `trade-view.js`, Activity Log formatting for the 5 meta events, and precached in `sw.js` (`CACHE_VERSION = 'v12'`).
- **Autoplay & Fast-Forward:**
  - Challenge modifiers (`permanentHarshWinter` sentinel, `isDiplomacyDisabled`, `0.5×` storage, `isAutoplayDisabled`) integrate via `derived.js`, `step-cache.js`, `autoplay.js`, and `fast-forward.js` cleanly.
  - `Auto all` **never** auto-triggers irreversible meta actions (`RESET_TIMELINE`, Challenges, or `BUY_EPOCH_PERK`).
- **Exit Criteria:** **Verified** — seamless `v1 -> v2` save migration backfilling stats & achievements, per-timeline `meta` isolation, `fastForward()` vs. `stepTicks()` parity across Epoch Perks and all 4 Challenges, and 0-reset `Auto all` reachability pass `node --test` (**251/251**) with the 365-day `100×` benchmark completing in ~`2.9s` (`< 5000ms`).

---

### Wave 7 — Chronology & Deep Time (`Endgame`) — **Completed**
*Unlocks `chronociv`'s late-game temporal engineering inside each isolated timeline: manipulating time and carrying optional head-start assets across Timeline Resets, 100% reachable in a 0-reset run. Spec: [`docs/waves/wave-7-chronology-deep-time.md`](./waves/wave-7-chronology-deep-time.md).*

- **Architecture Prerequisites:** **A10** (Per-timeline isolated Cross-Reset Carry-Over Snapshots inside `RESET_TIMELINE` — *implemented*).
- **Features:**
  - **Resource (`37 → 38`), Technologies (`33 → 36`), Upgrades (`42 → 45`) & Era IX:**
    - `Chrono Cell` (`chronoCell`), unlocked by `Chronology` (`Era IX · Chronology Age`, `+160` Legacy bonus), followed by `Temporal Anchoring` and `Deep-Time Engineering`; Workshop upgrades `Temporal Calibration`, `Resonance Coils`, and `Archive Indexing`.
  - **Chrono-Forge & Chrono-Anchors (`domain: 'chronology'`):**
    - `Chrono-Forge` (`togglePriority: 9`, `-8 W`, `Antimatter + Helion` → `Chrono Cell`).
    - `Chrono-Anchor` (`-6 W`, `+2%` soft-capped up to `25%` cross-reset carry-over for non-excluded resources across voluntary `RESET_TIMELINE`, never on Challenges, excluding `Stamina` and `Faith`).
  - **Epoch Leaps (`EPOCH_LEAPS`, 3):** Manual-only `fastForward()`-backed time skips (`Seasonal Leap` 90d, `Epochal Year` 360d, `Decade Surge` 3,600d) with `1.15^n` scaling cost and `Resonance Coils`-reducible cooldowns (`Auto all` never leaps; obeys `Ironman`).
  - **Deep-Time Archive & Chronicle Vault:** Late-game sinks (`Deep-Time Archive` & unpowered unbounded `Chronicle Vault`) converting `Antimatter`, `Megalith`, `Compendium`, and `Chrono Cell` into enduring global production, craft, storage, morale, and Science/Culture/Faith bonuses.
  - **UI, Cosmetics, Achievements & PWA:** `Chronology` domain view (`src/ui/views/chronology-view.js`) with `Temporal Infrastructure`, `Epoch Leaps`, and `Deep-Time Archive` (`chronoFacilities`, `epochLeaps`, `deepTimeArchive` in `COLLAPSIBLE_SECTION_IDS`), `Legacy` carry-over preview & `Epoch Leaps` lifetime stat, `3` Achievements (`chronologyAge`, `deepTimeArchivist`, `epochLeaper` — 15 total), `⌛ Chrono-Keeper` crest (8 total), `Deep-Time Violet` (`chronos`) theme (6 total), `EPOCH_LEAPED` Activity Log formatting, and `sw.js` (`CACHE_VERSION = 'v13'`).
- **Autoplay & Fast-Forward:**
  - `Chrono-Forge` (`togglePriority: 9`) respects `Antimatter Containment` (`11`) and `Nuclear Reactor` (`15`) fuel/power priority and cap continuity; `EPOCH_LEAP` runs `fastForward()` deterministically; `Auto all` reaches `Era IX` and all 50 buildings in a single 0-reset run.
- **Exit Criteria:** **Verified** — Cross-reset carry-over isolation, `EPOCH_LEAP` determinism/cooldowns/`Ironman`, `fastForward()` vs. `stepTicks()` parity, storage sanitization, Chronology UI rendering, and 0-reset `Auto all` full-game reachability (`Era I–IX`, 38 resources, 50 buildings, 36 techs, 45 upgrades) pass `node --test` (**256/256**) with the 365-day `100×` benchmark completing in ~`2.7s` (`< 5000ms`).

---

## 5. Per-Wave Engineering & Verification Checklist

Every wave **must** satisfy all of the following before moving to the next wave:

1. **Wave Spec First:** Write a short per-wave design note (`docs/waves/wave-N-*.md` or section update) detailing exact IDs, formulas, unlock graph, and UI placement before coding.
2. **Pure Determinism:** Zero `Date.now()` or `Math.random()` in `src/engine/`.
3. **Fast-Forward Parity, Budget & `Auto all` 0-Reset Reachability:**
   - Add `fastForward()` vs. `stepTicks()` deterministic parity / tolerance tests covering every new mechanic.
   - Extend the end-to-end `fastForward(createInitialState(), ..., createDefaultAutoplay(true))` test in [`test/engine-fast-forward.test.js`](../test/engine-fast-forward.test.js) to prove `Auto all` reaches every newly added Era, tech, upgrade, building, polity, space mission/colony, and endgame milestone from tick 0 with **0 resets**, while keeping the 365-day `100×` benchmark well under `5000ms`.
4. **Autoplay Safety:** Verify negative-rate protection, consumer reserves, brownout safety (Wave 3+), zero tick-to-tick oscillation when `Auto all` is enabled, and that `Auto all` never triggers irreversible meta actions.
5. **Save Migration & Runtime Compatibility:**
   - Update [`src/runtime/storage.js`](../src/runtime/storage.js) sanitization and tests in [`test/storage.test.js`](../test/storage.test.js) so older saves load cleanly without data loss.
   - Register any new collapsible sections in `COLLAPSIBLE_SECTION_IDS`.
6. **PWA & Asset Invariants:**
   - Add every new `src/**/*.js` or `.css` file to `PRECACHE_ASSETS` in [`sw.js`](../sw.js) and bump `CACHE_VERSION` when shipping UI/runtime changes (verified by [`test/pwa.test.js`](../test/pwa.test.js)).
7. **Documentation Sync:** Update [`AGENTS.md`](../AGENTS.md) and [`README.md`](../README.md) with new counts, architecture notes, and supported features once the wave ships.
