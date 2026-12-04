# AGENTS.md — Project Context for `chronociv`

## 1. Current Repository State & Tooling
- **Repository:** `/home/kaue/perso/chronociv` (`origin`: `git@github.com:kssilveira/chronociv.git`, branch `main`).
- **Target Deployment URL:** `https://kssilveira.github.io/chronociv/` (GitHub Pages, served directly from `main` root with `.nojekyll`).
- **Codebase Status:** Live Wave 4 (`Era I–VII`, Dawn Camp through Atomic Age + Astronomy & Deep Engineering), built with zero-build vanilla ES modules (`"type": "module"` in `package.json`, zero external npm dependencies).
- **Commands:**
  - Local dev server: `./run.sh` or `npm run dev` (`node scripts/serve.js`, defaults to `http://127.0.0.1:8080/`)
  - Test suite: `node --test` or `npm test` (uses Node's built-in `node:test` runner)
- **Project Layout:**
  - `index.html`, `manifest.webmanifest`, `sw.js`, `.nojekyll`, `icons/` — Static entry point, PWA assets, and Open Graph banner (`1200×630` `icons/og-image.png`)
  - `src/engine/` — Pure headless deterministic simulation (`definitions.js`, `math.js`, `registries.js`, `derived.js`, `step-cache.js`, `autoplay.js`, `actions.js`, `fast-forward.js`, `simulation.js` facade)
  - `src/runtime/` — Multi-timeline manager (`manager.js`), fixed-timestep loop (`loop.js`), Web Worker wrapper/client (`worker.js`, `worker-client.js`), `localStorage` persistence (`storage.js`), and multi-tab conflict guard (`tab-guard.js`)
  - `src/ui/` — Modular single-page DOM UI (`render.js`, `dom.js`, `action-card.js`, `building-card.js`, `offline-banner.js`, `activity-panel.js`, `views/{resources-sidebar,settlement-view,industry-view,research-view,trade-view,faith-view}.js`) with sticky `Resources` sidebar and sticky quick-navigation jump bar, ~10 Hz `requestAnimationFrame` render scheduler (`frame-scheduler.js`), per-timeline activity log (`activity-log.js`), desktop/keyboard/touch tooltip controller (`tooltip.js`), and formatters (`format.js`)
  - `src/styles/main.css` — Dark theme responsive stylesheet with compact mode
  - `docs/` — Master expansion roadmap (`docs/ROADMAP.md`) and per-wave specs (`docs/waves/wave-1-seasons-faith-tabs.md`, `docs/waves/wave-2-diplomacy-trade-maritime.md`, `docs/waves/wave-3-geology-industrialization-power.md`, `docs/waves/wave-4-atomic-astronomy-engineering.md`)
  - `test/` — `node:test` unit and integration suites (`activity-log`, `definitions`, `engine-autoplay`, `engine-core`, `engine-fast-forward`, `engine-progression`, `format`, `frame-scheduler`, `loop`, `manager`, `pwa`, `render`, `storage`, `tab-guard`, `tooltip`)

---

## 2. Vision, Theme & Core Requirements
- **Concept:** A clean-room browser incremental civilization game inspired by the genre depth of *Kittens Game*, built incrementally feature-by-feature.
- **Theme — Parallel Timelines / Human Civilization (`chronociv`):**
  Guide settlements across Era I–VII (`Dawn Camp` through `Atomic Age`) across multiple concurrent timelines:
  - **Multiple simultaneous games** = **Parallel Timelines** (create, switch, rename, and delete independent settlements running concurrently).
  - **Game speed-up** = **Chronometer / Time Scale** (`1×`, `2×`, `5×`, `10×`, `100×` speed multipliers plus deterministic offline fast-forward catch-up).
  - **Configurable autoplay** = **Civic Policies / Directives** (per-timeline automation toggles with a live activity log so the player can watch the game play itself).
- **Platform & Delivery:**
  - Custom UI designed specifically for `chronociv`.
  - Served statically on GitHub Pages.
  - Installable, offline-capable **PWA** (`manifest.webmanifest` + `sw.js`).
  - **Modern browsers only** (`esnext`, native Web Workers, `structuredClone`, `Intl.NumberFormat`, CSS `:has()` / `tabular-nums`, `pagehide`/`visibilitychange` — zero legacy polyfills).

---

## 3. Clean-Room & IP Guardrails
- `nuclear-unicorn/kittensgame` is source-available without an OSI open-source license and has paid mobile apps.
- **Strict clean-room rule (code, writing, art, balance):** Do **not** copy, port, or adapt source code, flavor text, descriptions, localization strings/`i18n` files, art/CSS themes, or 1-for-1 balance tables from *Kittens Game*. All engine code, UI, descriptions, milestones, and balance numbers must be original to `chronociv`.
- **Naming Policy — Reusing *Kittens Game* Names Where Legally Safe** *(practical engineering guardrail, not formal legal advice)*:
  - **Allowed (and preferred for player familiarity):** Reuse the same names as *Kittens Game* for common English, historical, scientific, and standard civilization-genre terms. Individual short words and generic terms are not copyrightable and carry no trademark risk when used for their ordinary meaning:
    - *Resources & crafted goods:* `Wood`, `Minerals`, `Coal`, `Iron`, `Titanium`, `Gold`, `Oil`, `Uranium`, `Science`, `Culture`, `Faith`, `Beam`, `Slab`, `Plate`, `Steel`, `Concrete`, `Gear`, `Alloy`, `Scaffold`, `Manuscript`, `Compendium`, `Blueprint`.
    - *Buildings:* `Hut`, `Log House`, `Mansion`, `Barn`, `Warehouse`, `Harbor`, `Library`, `Academy`, `Observatory`, `Mine`, `Quarry`, `Smelter`, `Workshop`, `Lumber Mill`, `Aqueduct`, `Pasture`, `Temple`, `Chapel`, `Amphitheatre`, `Mint`, `Factory`, `Reactor`, `Magneto`, `Steamworks`.
    - *Jobs:* `Woodcutter`, `Farmer`, `Scholar`, `Hunter`, `Miner`, `Priest`, `Geologist`, `Engineer`.
    - *Technologies & calendar:* `Agriculture`, `Calendar`, `Mining`, `Archery`, `Animal Husbandry`, `Metal Working`, `Civil Service`, `Mathematics`, `Construction`, `Engineering`, `Currency`, `Writing`, `Philosophy`, `Machinery`, `Theology`, `Astronomy`, `Navigation`, `Physics`, `Chemistry`, `Electricity`, `Industrialization`, `Rocketry`; `Spring`, `Summer`, `Autumn`, `Winter`.
  - **Not allowed (carries copyright, trademark, or unfair-competition/passing-off risk):** Do **not** reuse *Kittens Game*'s brand identifiers, cat-themed terminology, coined/fictional lore terms, or distinctive setting cast — use original `chronociv` names instead:
    - *Brand & cat-themed terms:* `Kittens Game`, `Bloodrizer`, `Kittens` (use `Settlers`), `Catnip` / `Catnip Field` (use `Food` / `Garden Plot`), `Catpower` (use e.g. `Labor` / `Stamina`), `Kitten Scientists`.
    - *Distinctive fictional lore & trade-race cast:* `Unicorns`, `Alicorns`, `Necrocorns`, `Tears`, `Blackcoin`, `Sorrow`, `Elders` / `Leviathans`, the distinctive trade-race lineup (`Zebras`, `Griffins`, `Lizards`, `Sharks`, `Nagas`, `Spiders`, `Dragons`), and *Kittens Game*'s signature late-game metaphysics/prestige lore suite (`Paragon`, `Burned Paragon`, `Karma`, `Time Crystals`, `Relics`, `Blazars`, `Chronosphere`/`Void` lore).
  - **Avoid wholesale compilation copying:** Even when using generic names, design `chronociv`'s progression tree, unlock graph, recipes, and descriptions independently rather than mirroring *Kittens Game*'s full taxonomy and ordering 1-for-1 (to avoid selection-and-arrangement copyright or trade-dress/passing-off issues).

---

## 4. Core Architecture
All core requirements lock together around a **pure, headless, deterministic simulation kernel** decoupled from the browser runtime and UI:

1. **Pure Headless Simulation Kernel (`src/engine/`)**
   - Zero DOM/browser APIs, zero global singletons, zero `Date.now()` or `Math.random()`.
   - Entire run state lives in a single plain, JSON-serializable `GameState` object (`version: 1`, `tick`, `resources`, `buildings`, `activeBuildings`, `jobs`, `technologies`, `upgrades`, `buffs`, `faith`, `diplomacy`).
   - Fixed-timestep simulation (`TICKS_PER_SECOND = 5`, `TICK_DURATION_MS = 200`):
     ```js
     tick(state, actions = [], autoplay = null) // -> { state, events }
     stepTicks(state, count, actions = [], autoplay = null, options) // -> { state, events }
     ```
     Using fixed simulation ticks keeps `1×` and `100×` bit-for-bit identical, while `fastForward()` matches exact discrete events/linear runs and accelerates long horizons within tight bounded tolerance.
   - `fastForward(state, totalTicks, autoplay)` accelerates long idle/offline spans via a unified event-driven + flow-through macro-step integrator (`getTicksUntilNextEvent`, smooth luxury duty-cycle averaging, topological expedition/recipe flow propagation, and seasonal/festival/faith batching).
   - Declarative registries in `definitions.js`: 34 `RESOURCES` (including `titanium`, `blueprint`, `spices`, `silk`, `oil`, `concrete`, `alloy`, `kerosene`, `starchart`, `uranium`), 34 `BUILDINGS` (including toggleable `smelter`, `mint`, `steamworks`, `calciner`, `magneto`, `accelerator`, `reactor`, Sanctuary structures, `harbor`, capacity-bounded `tradeShip`, `observatory`, `vault`, and `domain: 'industry'` structures `quarry`, `oilWell`, `factory`, `biolab`, `accelerator`, `reactor`), 15 `RECIPES` (including `craftBlueprint`, `craftAlloy`, `craftConcrete`, `craftKerosene`), 8 `JOBS` (including `priest`, `geologist`, `engineer` with `craftBonusPerWorker`), 29 `TECHNOLOGIES` (including `calendar`, `drama`, `theology`, `civilService`, `navigation`, `cartography`, `chemistry`, `electricity`, `metallurgy`, `industrialization`, `combustion`, `astronomy`, `acoustics`, `physics`, `nuclearFission`, `particlePhysics`, `robotics`), 37 `UPGRADES`, 6 `DOCTRINES`, 11 `DEVOTION_TIERS` (Tier 0–10), 5 `POLITIES` with `STANDING_TIERS` (`Contact`–`Chartered`), 2 `EXPEDITIONS` (`sendHunters`, reserve-safe `skySurvey`), 7 `ERAS` (`Era I`–`Era VII`), and 4 active `SEASONS` (`Spring`, `Summer`, `Autumn`, `Winter` with deterministic 4-year `Warm` / `Normal` / `Harsh` weather cycles; 90 days/season, 360 days/year at `SECONDS_PER_GAME_DAY = 2`; `BROWNOUT_MIN_EFFICIENCY = 0.25`).
   - `getGameClock(state)` and `getSeasonalWeatherContext(state)` derive elapsed seconds, calendar date, weather state, and food/festival modifiers purely from `state.tick` and `state.buffs`; `getSettlementEra(state)` derives the current Era badge; `getEnergyContext(state)` and `getGlobalBuildingProductionBonus(state)` compute Power Grid supply/demand/brownout efficiency and global production scaling; `hasActiveToggleableConsumer(state, resId)` tracks live downstream consumption for cap continuity (e.g. `Accelerator` → `Nuclear Reactor`).
   - Read helpers (`getResourceRates`, `getTimeToCapSeconds`, `getTimeToEmptySeconds`, `getTimeToAfford`, `getBuildingMaxCount`, `getTimeToMaxBuilding`, `getBuildingMaxProgress`, `hasRecipeOutputRoom`, `hasExpeditionOutputRoom`) accept an optional trailing `derived` bundle so UI frames and `stepTicks` reuse precomputed `caps`/`rates`/`energy`/`morale`/`multipliers`/`population`/`devotionTier`/`festival`.

2. **Multi-Timeline Runtime (`src/runtime/`)**
   - `createTimelineManager` (`manager.js`) manages concurrent timelines (`{ id, name, state, autoplay, speed }`) with `createTimeline`, `selectTimeline`, `deleteTimeline`, `renameTimeline` (`MAX_TIMELINE_NAME_LENGTH = 40`, `sanitizeTimelineName`), `setTimelineSpeed` (`[1, 2, 5, 10, 100]`), `setAutoplay` / `setAutoplayFlag` / `setAllAutoplay`, `dispatch`, `stepTick` (using `stepTicks` with per-event `tick` stamps), and `fastForward`.
   - `createGameLoop` (`loop.js`) + `worker.js` + `worker-client.js` run active timeline loops inside a module **Web Worker** (with automatic in-thread fallback), batching backgrounded ticks and fast-forwarding wake-from-sleep gaps `>= 60s`.
   - `storage.js` handles namespaced `localStorage` persistence (`chronociv:timelines`, `chronociv:ui` including `activeTab` across `WORKSPACE_TAB_IDS`, and legacy `chronociv:state`/`chronociv:autoplay` migration), payload sanitization (using shared `roundResource`), and `COLLAPSIBLE_SECTION_IDS`.
   - `tab-guard.js` uses `BroadcastChannel` + `storage` events to detect competing tabs and prevent stale tabs from overwriting newer saves.

3. **Autoplay Policy Engine (`src/engine/autoplay.js`)**
   - Executes inside `tick()` / `stepTicks()` from per-timeline `AutoplayConfig` (`buildings`, `activeBuildings`, `recipes`, `jobs`, `technologies`, `upgrades`, `doctrines`, `diplomacy`, `embassies`, `trades`, `expeditions`, `civic: { holdFestival, consecrateFaith }`) with negative-rate safety (`wouldBuildingMakeRateNegative`, weather-aware for food upkeep), Power Grid brownout safety (`wouldBuildingCauseBrownout` reserving headroom for unbuilt consumers), near-cap & surplus batch gating (`AUTOPLAY_CAP_TRIGGER_RATIO = 0.95` on finite-capped repeatable recipes, polity trades, and expeditions via `hasNearCapInput`; `AUTOPLAY_UNCAPPED_BATCH_MULTIPLIER = 10` on purely uncapped repeatables, falling back to `1×` while an unlocked building/tech/upgrade/policy reserve demands their outputs), consumer-aware bulk crafting (`getAutoplayRecipeCraftCount`) & Festival/diplomacy/unbuilt-building reserves, demand- and priority-safe bulk polity trading (`getAutoplayTradeCount`, yielding shared recipe inputs cleanly), bulk expeditions (`getAutoplayExpeditionLaunchCount`, including reserve-safe `getAutoplayExpeditionThresholdCost`), sustainable priority-ordered converter scaling with 2-pass power-credit convergence (`computeAutoplayActiveBuildingTargets` with `togglePriority` and `autoplayInputCapFraction`), food-first job rebalancing (`computeAutoplayJobTargets`), cap-gated `Faith -> Devotion` consecration, and Festival renewal.
   - Emits structured events (`BUILDING_PURCHASED`, `BUILDING_TOGGLED`, `TECH_RESEARCHED`, `UPGRADE_PURCHASED`, `DOCTRINE_ADOPTED`, `POLITY_DISCOVERED`, `EMBASSY_BUILT`, `TRADE_EXECUTED`, `JOB_ASSIGNED`, `RECIPE_CRAFTED`, `EXPEDITION_LAUNCHED`, `FESTIVAL_STARTED`, `FAITH_CONSECRATED`) tagged with `source: 'player' | 'autoplay'`. *(Note: keep `tick()` event shapes backward-compatible; `stepTick()` in `manager.js` includes exact per-event `tick`.)*

4. **Custom UI (`src/ui/`, `src/styles/main.css`, `src/main.js`)**
   - `mountUI` (`render.js`) + `dom.js` + `action-card.js` + `building-card.js` + `offline-banner.js` + `activity-panel.js` + `views/{resources-sidebar,settlement-view,industry-view,research-view,trade-view,faith-view}.js` build DOM nodes once and mutate them in place in a single scrollable page per timeline (sticky `Resources` sidebar + stacked domain views including `Industrial Facilities` with `.power-grid-summary` and `Activity Log` in `.domain-stack` + sticky `.quick-nav-bar` with desktop jump pills / mobile `Jump to section…` dropdown, ready dots, section auto-expand, and `↑ Top`), reusing per-frame derived values computed in `updateTimelineTabs`, supporting compact view, bulk job/craft selectors, season/weather, festival & Power Grid `.power-grid-pill` clock pills, `.is-brownout` card badges, and dynamic Era badge updates.
   - `createRenderScheduler` (`frame-scheduler.js`) gates routine snapshot renders to `requestAnimationFrame` at ~10 Hz (`DEFAULT_UI_FRAME_INTERVAL_MS = 100`), flushes interactive/event updates on the next animation frame, and suppresses work while backgrounded.
   - `activity-log.js` maintains an in-memory, coalesced, per-timeline feed (`MAX_ACTIVITY_LOG_ENTRIES = 15`) with `All` / `Auto` / `Manual` filters and clear support.
   - `tooltip.js` provides a shared viewport-clamped floating tooltip supporting mouse hover, keyboard `:focus-visible`, and touch devices (tap-to-toggle on non-interactive/disabled targets; `400ms` long-press with `contextmenu`/click suppression on enabled interactive controls).
   - `format.js` provides `Intl.NumberFormat`-backed compact numbers, ETA durations (`formatDuration`), elapsed clock readouts (`formatElapsed`), and calendar dates (`formatGameDate`).

### Simulation Performance & Fast-Forward Constraints
All gameplay mechanics **must** keep `tick()`, `Auto all`, `100×` speed, and long-horizon `fastForward()` offline catch-up fast and deterministic:
- **Piecewise-constant rates between discrete boundaries:** Net resource rates must remain constant between structural state changes or discrete threshold crossings (resource caps, empty/starving converters, luxury presence mask) so `advanceResourcesLinear()` in `src/engine/fast-forward.js` can jump linearly in $O(1)$. Avoid continuous nonlinear per-tick feedback (e.g., smooth decay curves or rates scaling continuously with current stockpiles); prefer discrete thresholds or mechanics that compose cleanly with flow-through macro-steps.
- **Event horizons & bounded-tolerance parity:** Time- and threshold-triggered transitions (season/weather shifts, festival expiry, faith consecration cap, resource-gated unlocks, converter starvation) should expose next-event horizons in `getTicksUntilNextEvent()` (`src/engine/fast-forward.js`), keeping exact linear parity on step jumps and tight bounded tolerance across macro-steps (`test/engine-fast-forward.test.js`).
- **Fast-forwardable, non-oscillating `Auto all` loops:** Repeatable automated actions (recipes, expeditions) use bulk execution per tick and maintain an acyclic dependency order (`REPEATABLE_TOPO_ORDER` in `src/engine/registries.js`) compatible with flow-through macro-steps and smooth luxury duty-cycle averaging in `src/engine/fast-forward.js`. Avoid autoplay rules that oscillate back and forth between structural states every tick.
- **Structural vs. per-tick cache separation (`100×` hot path):** At `100×` speed (`TICKS_PER_SECOND = 5`) a single timeline executes 500 ticks/sec across concurrent timelines. Keep expensive derivations (`caps`, `multipliers`, `buildingCosts`, `reserves`, filtered autoplay lists in `src/engine/step-cache.js`) keyed only to slow-changing structural state or compact discrete masks (e.g., `luxuryMask`, `resourceGatedUnlockMask`), keeping per-tick work in `src/engine/actions.js` allocation-light and $O(\text{active items})$.
- **Pure determinism:** Never read wall-clock time or `Math.random()` inside `src/engine/`. Any stochastic or scheduled mechanics must be driven by explicit deterministic state in `GameState` so `1×`, `100×`, and `fastForward()` never depend on RNG or wall-clock time.
- **Declarative definitions for reserve-safe autoplay:** Express new buildings, converters, recipes, and jobs declaratively in `src/engine/definitions.js` / `src/engine/registries.js` so `src/engine/autoplay.js` can enforce negative-rate safety, consumer reserves, and sustainable converter scaling without bespoke per-item special cases.
- **Test verification:** Any new mechanic must preserve deterministic `fastForward()` vs. `stepTicks()` parity (exact on linear spans, tight tolerance on macro-steps) and the long-horizon performance budget enforced in `test/engine-fast-forward.test.js`.

---

## 5. GitHub Pages & Shared-Origin PWA Conventions (`kssilveira.github.io`)
Because `kssilveira.github.io` hosts multiple sibling projects on the same origin (e.g., `retro-idle`, `math-leaderboard`):
- **Subpath hosting (`/chronociv/`):** PWA `id`, `start_url`, and `scope` in `manifest.webmanifest`, asset links in `index.html`, and `PRECACHE_ASSETS` in `sw.js` are all strictly `./`-relative.
- **Strict namespacing:**
  - `localStorage` keys: `'chronociv:*'` (`chronociv:timelines`, `chronociv:ui`, legacy `chronociv:state`, `chronociv:autoplay`)
  - Service Worker cache prefix: `'chronociv-'` (`CACHE_VERSION = 'v10'`, `CACHE_NAME = 'chronociv-v10'`; `activate` only deletes caches starting with `'chronociv-'`, and `fetch` only intercepts same-origin `GET` requests under `self.registration.scope`, using network-first with cache/`./index.html` fallback).
- **Unload persistence:** Uses `pagehide` and `visibilitychange` (`hidden`) for urgent flushes (avoiding deprecated `unload` listeners).
- **Maintenance Invariants (enforced by tests):**
  - Any new `.js` or `.css` file added under `src/` **must** be added to `PRECACHE_ASSETS` in `sw.js` (verified by `test/pwa.test.js`).
  - Any new collapsible UI section **must** be added to `COLLAPSIBLE_SECTION_IDS` in `src/runtime/storage.js` (verified by `test/storage.test.js` and `test/render.test.js`).

---

## 6. Supported Features
- **Foundation & PWA Deployment:** Zero-build ES module scaffold, deterministic `tick()`/`stepTicks()`, `localStorage` save/load, offline fast-forward catch-up with summary banner, PWA manifest + icons + `og-image.png` + service worker + `.nojekyll`, GitHub Pages subpath hosting (`./`).
- **Multi-Timeline Runtime & Time Scale:** Web Worker simulation loop with in-thread fallback, concurrent timeline creation/switching/deletion, inline timeline rename, `1×`–`100×` speed multipliers, tab status/clock overview, and multi-tab `storage` / `BroadcastChannel` guard (`tab-guard.js`).
- **Core Civilization Systems (Era I–VII):** `Dawn Camp` through `Atomic Age` progression across 34 resources (`Food`, `Wood`, `Minerals`, `Iron`, `Gold`, `Coal`, `Titanium`, `Oil`, `Uranium`, `Science`, `Star Chart`, `Culture`, `Faith`, `Stamina`, luxuries including `Spices` & `Silk`, `Antiquities`, crafted goods including `Blueprint`, `Concrete`, `Alloy`, `Kerosene`), 34 buildings (including toggleable `Smelter`, `Mint`, `Steamworks`, `Calciner`, `Magneto`, `Accelerator`, `Nuclear Reactor`, Sanctuary structures, `Harbor`, capacity-bounded `Trade Ship`, `Observatory`, `Vault`, `Quarry`, `Oil Well`, `Factory`, `Biolab`), 15 crafting recipes with bulk crafting (`1 / 5 / 25 / All`), 8 jobs (including `Priest`, `Geologist`, `Engineer`) with bulk assignment, 29 technologies (including `Calendar`, `Drama`, `Theology`, `Civil Service`, `Navigation`, `Cartography`, `Chemistry`, `Electricity`, `Metallurgy`, `Industrialization`, `Combustion`, `Astronomy`, `Acoustics`, `Physics`, `Nuclear Fission`, `Particle Physics`, `Robotics`), 37 Workshop upgrades, 5 neighboring polities (`Riverland Agrarians`, `Mountain Clans`, `Caravan Confederacy`, `Scholar-Republic`, `Maritime League`) with scaling `Embassies` & 5 Standing Tiers, 6 Doctrinal Tenets, 11 Devotion Tiers (`Tier 0`–`Tier 10`), 2 expeditions (`Send Hunters`, reserve-safe `Sky Survey`), Power Grid supply/demand/brownout mechanics, storage caps, net rates, ETAs, progressive unlocks, single-page stacked domain sections (`Settlement`, `Industry & Craft`, `Research`, `Trade & Diplomacy`, `Faith & Heritage`, `Activity Log`) + sticky `Resources` sidebar + sticky quick-navigation jump bar (`↑ Top` and ready dots), `Hide locked/max`, collapsible sections (`COLLAPSIBLE_SECTION_IDS` including `'facilities'`), compact mode, desktop/keyboard/touch tooltips, `Year / Season / Day`, weather, Festival & Power Grid clock pills.
- **Configurable Autoplay & Activity Log:** Per-item and bulk (`Auto all`) autoplay flags (including Envoy discovery, Embassies, demand- and priority-safe bulk Polity Trades, Festivities, Faith consecration at cap, and Doctrines), negative-rate safety, brownout-safe consumer & generator balancing (`togglePriority` + `autoplayInputCapFraction`), near-cap (`95%`) & `10×` uncapped surplus batching (`1×` under unlock demand) with consumer-aware bulk crafting & festival/diplomacy/unlock reserves, bulk expeditions, food-first weather-aware job rebalancing, and coalesced per-timeline `Activity Log` (`All` / `Auto` / `Manual` filters and clear action).

---

## 7. Settled Decisions & Testing Notes
- **Stack:** Zero-build modern ES modules (`type: "module"`), Node `node:test` + `node:assert/strict` (with lightweight DOM stubs in `test/render.test.js` and `test/tooltip.test.js`), custom dark slate/amber/sage UI (`#141619` canvas, `#d4a259` amber, `#6fb98f` sage, `tabular-nums`), and ~10 Hz rAF render gating.
- **Expansion Roadmap (`docs/ROADMAP.md`, Waves 1–7) — Settled Architecture & Workflow Decisions:**
  1. **UI Navigation (`A1`):** Single scrollable page per timeline (sticky `Resources` sidebar + stacked modular domain views + sticky quick-navigation jump bar with ready dots and `↑ Top`), retaining modular `src/ui/views/*.js` files.
  2. **Randomness (`A3`):** Pure deterministic cadence and expected yields for all repeatable actions and seasonal cycles (no per-tick/per-action RNG or seeded PRNG).
  3. **Settler Leadership (`A7`):** Skipped — keep `state.jobs` as flat integer worker counts with no individual settler entities, traits, or leadership layers.
  4. **Prestige Scope (`A9`):** Per-timeline prestige (`GameState` v2 `meta` lives inside each timeline independently).
  5. **Parallel Timeline Isolation (`A10`):** Parallel timelines remain 100% isolated forever (no cross-timeline bonuses or convergence).
  6. **`Auto all` Full-Game Reachability:** From `createInitialState()` with `createDefaultAutoplay(true)` (0 resets), `Auto all` must reach all implemented game content without manual intervention, blocking mutually exclusive choices, or soft-locks (enforced in `test/engine-fast-forward.test.js`); irreversible meta actions (Reset, Challenges, Epoch Perk spending) remain manual-only.
  7. **Zero Reset-Gated Content (Speed & Cosmetics Only):** The entire game must be 100% reachable in a single 0-reset run; Timeline Reset, `Legacy`, Epoch Perks, and Challenge rewards grant only speed/QoL acceleration and cosmetics (badges, titles, themes), never gated content or mandatory caps.
  - **Target Play Loop & Pacing:** Design and balance Waves 1–7 around a **daily check-in at `100×` speed with `Auto all`** (including offline `fastForward()` catch-up), where the player reviews progress at a glance (offline summary, Era badge, Activity Log, and Wave 6+ Legacy/Epoch Perk preview) and decides whether to continue their 0-reset run, trigger an optional Timeline Reset for speed/QoL/cosmetic benefits, or run a Challenge on another isolated timeline—feeling meaningful across daily check-ins without finishing in minutes or stalling for months.
  - **Default Autonomy:** Automatically apply recommended defaults for all routine content, clean-room naming, balance formulas, autoplay thresholds, and internal file organization without pausing for approval unless an unexpected architectural blocker arises.
- **Benchmark Sensitivity:** `test/engine-fast-forward.test.js` includes a wall-clock `< 5000ms` `fastForward` performance assertion (`fastForward simulates 365 days at 100x speed...`) that can vary depending on host CPU speed or parallel test load.
