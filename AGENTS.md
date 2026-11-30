# AGENTS.md — Project Context for `chronociv`

## 1. Current Repository State & Tooling
- **Repository:** `/home/kaue/perso/chronociv` (`origin`: `git@github.com:kssilveira/chronociv.git`, branch `main`).
- **Target Deployment URL:** `https://kssilveira.github.io/chronociv/` (GitHub Pages, served directly from `main` root with `.nojekyll`).
- **Codebase Status:** Live v0.1 (`Era I · Dawn Camp`), built with zero-build vanilla ES modules (`"type": "module"` in `package.json`, zero external npm dependencies).
- **Commands:**
  - Local dev server: `./run.sh` or `npm run dev` (`node scripts/serve.js`, defaults to `http://127.0.0.1:8080/`)
  - Test suite: `node --test` or `npm test` (uses Node's built-in `node:test` runner)
- **Project Layout:**
  - `index.html`, `manifest.webmanifest`, `sw.js`, `.nojekyll`, `icons/` — Static entry point, PWA assets, and Open Graph banner (`1200×630` `icons/og-image.png`)
  - `src/engine/` — Pure headless deterministic simulation (`definitions.js`, `simulation.js`)
  - `src/runtime/` — Multi-timeline manager (`manager.js`), fixed-timestep loop (`loop.js`), Web Worker wrapper/client (`worker.js`, `worker-client.js`), and `localStorage` persistence (`storage.js`)
  - `src/ui/` — In-place DOM UI (`render.js`), ~10 Hz `requestAnimationFrame` render scheduler (`frame-scheduler.js`), per-timeline activity log (`activity-log.js`), desktop/keyboard/touch tooltip controller (`tooltip.js`), and formatters (`format.js`)
  - `src/styles/main.css` — Dark theme responsive stylesheet
  - `test/` — `node:test` unit and integration suites (`activity-log`, `engine`, `format`, `frame-scheduler`, `loop`, `manager`, `pwa`, `render`, `storage`, `tooltip`)

---

## 2. Vision, Theme & Core Requirements
- **Concept:** A clean-room browser incremental civilization game inspired by the genre depth of *Kittens Game*, built incrementally feature-by-feature.
- **Theme — Parallel Timelines / Human Civilization (`chronociv`):**
  Guide settlements from campfire and foraging through industry to spaceflight across multiple branching timelines:
  - **Multiple simultaneous games** = **Parallel Timelines** (run concurrently; clone/branch a save to compare strategies side-by-side).
  - **Game speed-up** = **Chronometer / Time Scale** (`1×`, `2×`, `5×`, `10×`, `100×` implemented; pause `0×` / `max` planned).
  - **Configurable autoplay** = **Civic Policies / Directives** (per-timeline automation toggles with a live activity log so the player can watch the game play itself).
  - **Chronological milestones & forecasting** = **Era Timeline & Projections** (recorded past milestones plus predicted future in-game dates and real-world ETAs for both **Manual** and **Autoplay** paths).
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
   - Entire run state lives in a single plain, JSON-serializable `GameState` object (`version: 1`, `tick`, `resources`, `buildings`, `jobs`, `technologies`).
   - Fixed-timestep simulation (`TICKS_PER_SECOND = 20`, `TICK_DURATION_MS = 50`):
     ```js
     tick(state, actions = [], autoplay = null) // -> { state, events }
     ```
     Using fixed simulation ticks keeps `1×`, `100×`, and `fastForward()` offline catch-up bit-for-bit identical.
   - `fastForward(state, totalTicks, autoplay)` accelerates long idle/offline spans via event-jumping plus Case I (constant-rate) and Case II (oscillating-luxury cycle) acceleration.
   - Declarative registries in `definitions.js`: `RESOURCES` (`food`, `wood`, `science`, `stamina`, `furs`, `ivory`, `whiteStags`), `BUILDINGS` (`gardenPlot`, `hut`, `library`, `barn`), `RECIPES` (`refineFood`), `JOBS` (`woodcutter`, `scholar`, `farmer`, `hunter`), `TECHNOLOGIES` (`agriculture`, `archery`), `EXPEDITIONS` (`sendHunters`), and `SEASONS` (`Spring`, `Summer`, `Autumn`, `Winter`; 90 days/season, 360 days/year at `SECONDS_PER_GAME_DAY = 2`).
   - `getGameClock(state)` derives elapsed seconds and calendar date purely from `state.tick`.
   - Read helpers (`getResourceRates`, `getTimeToCapSeconds`, `getTimeToEmptySeconds`, `getTimeToAfford`, `getBuildingMaxCount`, `getTimeToMaxBuilding`, `getBuildingMaxProgress`, `hasRecipeOutputRoom`, `hasExpeditionOutputRoom`) accept an optional trailing `derived` bundle so UI frames reuse precomputed `caps`/`rates`/`morale`/`multipliers`/`population`.

2. **Multi-Timeline Runtime (`src/runtime/`)**
   - `createTimelineManager` (`manager.js`) manages concurrent timelines (`{ id, name, state, autoplay, speed }`) with `createTimeline`, `selectTimeline`, `deleteTimeline`, `renameTimeline` (`MAX_TIMELINE_NAME_LENGTH = 40`, `sanitizeTimelineName`), `setTimelineSpeed` (`[1, 2, 5, 10, 100]`), `setAutoplay` / `setAutoplayFlag` / `setAllAutoplay`, `dispatch`, `stepTick`, and `fastForward`.
   - `createGameLoop` (`loop.js`) + `worker.js` + `worker-client.js` run active timeline loops inside a module **Web Worker** (with automatic in-thread fallback), batching backgrounded ticks and fast-forwarding wake-from-sleep gaps `>= 60s`.
   - `storage.js` handles namespaced `localStorage` persistence (`chronociv:timelines`, `chronociv:ui`, and legacy `chronociv:state`/`chronociv:autoplay` migration), payload sanitization, and `COLLAPSIBLE_SECTION_IDS`. *(Planned: IndexedDB migration if save payloads/milestone histories outgrow `localStorage`.)*

3. **Autoplay Policy Engine (inside `src/engine/simulation.js`)**
   - Executes inside `tick()` from per-timeline `AutoplayConfig` (`buildings`, `recipes`, `jobs`, `technologies`, `expeditions`) with negative-rate safety (`wouldBuildingMakeRateNegative`) and food-first job rebalancing (`computeAutoplayJobTargets`).
   - Emits structured events (`BUILDING_PURCHASED`, `TECH_RESEARCHED`, `JOB_ASSIGNED`, `RECIPE_CRAFTED`, `EXPEDITION_LAUNCHED`) tagged with `source: 'player' | 'autoplay'`. *(Note: keep `manager.js` event object shapes backward-compatible with `test/manager.test.js`.)*

4. **Custom UI (`src/ui/`, `src/styles/main.css`, `src/main.js`)**
   - `mountUI` (`render.js`) builds DOM nodes once and mutates them in place, reusing per-frame derived values computed in `updateTimelineTabs`.
   - `createRenderScheduler` (`frame-scheduler.js`) gates routine snapshot renders to `requestAnimationFrame` at ~10 Hz (`DEFAULT_UI_FRAME_INTERVAL_MS = 100`), flushes interactive/event updates on the next animation frame, and suppresses work while backgrounded.
   - `activity-log.js` maintains an in-memory, coalesced, per-timeline feed (`MAX_ACTIVITY_LOG_ENTRIES = 15`) with `All` / `Auto` / `Manual` filters and clear support.
   - `tooltip.js` provides a shared viewport-clamped floating tooltip supporting mouse hover, keyboard `:focus-visible`, and touch devices (tap-to-toggle on non-interactive/disabled targets; `400ms` long-press with `contextmenu`/click suppression on enabled interactive controls).
   - `format.js` provides `Intl.NumberFormat`-backed compact numbers, ETA durations (`formatDuration`), elapsed clock readouts (`formatElapsed`), and calendar dates (`formatGameDate`).

5. **Planned Extensions (Phase 5)**
   - **Chronological Milestones & Forecast Worker:** Deterministic milestone predicates over `GameState` plus a dedicated Forecast Web Worker cloning state (`structuredClone`) to compare **Manual** vs. **Autoplay** in-game dates and real-world ETAs.

---

## 5. GitHub Pages & Shared-Origin PWA Conventions (`kssilveira.github.io`)
Because `kssilveira.github.io` hosts multiple sibling projects on the same origin (e.g., `retro-idle`, `math-leaderboard`):
- **Subpath hosting (`/chronociv/`):** PWA `id`, `start_url`, and `scope` in `manifest.webmanifest`, asset links in `index.html`, and `PRECACHE_ASSETS` in `sw.js` are all strictly `./`-relative.
- **Strict namespacing:**
  - `localStorage` keys: `'chronociv:*'` (`chronociv:timelines`, `chronociv:ui`, legacy `chronociv:state`, `chronociv:autoplay`)
  - IndexedDB database name (when introduced): `'chronociv'`
  - Service Worker cache prefix: `'chronociv-'` (`CACHE_NAME = 'chronociv-v1'`; `activate` only deletes caches starting with `'chronociv-'`, and `fetch` only intercepts same-origin `GET` requests under `self.registration.scope`, using network-first with cache/`./index.html` fallback).
- **Unload persistence:** Uses `pagehide` and `visibilitychange` (`hidden`) for urgent flushes (avoiding deprecated `unload` listeners).
- **Maintenance Invariants (enforced by tests):**
  - Any new `.js` or `.css` file added under `src/` **must** be added to `PRECACHE_ASSETS` in `sw.js` (verified by `test/pwa.test.js`).
  - Any new collapsible UI section **must** be added to `COLLAPSIBLE_SECTION_IDS` in `src/runtime/storage.js` (verified by `test/storage.test.js` and `test/render.test.js`).

---

## 6. Incremental Feature-by-Feature Roadmap
1. **Phase 1 — Foundation & Deploy Pipeline** `[x]`
   - Zero-build ES module scaffold, deterministic `tick()`, `localStorage` save/load, offline fast-forward catch-up, PWA manifest + icons + `og-image.png` + service worker + `.nojekyll`, GitHub Pages ready UI.
2. **Phase 2 — Multi-Timeline Runtime** `[~]`
   - `[x]` Web Worker simulation loop with fallback, multi-timeline creation/switching/deletion, inline timeline rename, `1×`–`100×` speed multipliers, and tab status/clock overview.
   - `[ ]` Clone/branch existing timeline, pause (`0×`) / `max` speed, save export/import UI, and multi-tab `storage` / `BroadcastChannel` guard.
3. **Phase 3 — Core Civilization Systems** `[~]`
   - `[x]` Era I (`Dawn Camp`) resources (`Food`, `Wood`, `Science`, `Stamina`, `Furs`, `Ivory`, `White Stags`), storage caps, net rates, ETAs, progressive unlocks, `Hide locked/max`, collapsible sections, exponential building scaling, housing/workforce/morale, early technologies (`Agriculture`, `Archery`), `Refine Food`, `Send Hunters`, and `Year / Season / Day` calendar clock.
   - `[ ]` Seasonal production modifiers / winter scarcity, bulk refining (`×1 / ×10 / Max`), mobile inline card summaries, Era I completion milestone, and Era II+ buildings/jobs/techs/crafting chains.
4. **Phase 4 — Configurable Autoplay** `[~]`
   - `[x]` Per-item & bulk (`Auto all`) autoplay flags, negative-rate safety, food-first job rebalancing, and coalesced per-timeline `Activity Log` (`All` / `Auto` / `Manual`).
   - `[ ]` Priority/threshold policy rules and custom research/build ordering.
5. **Phase 5 — Chronological Milestones & Forecaster** `[ ]`
   - Chronological milestone history + Forecast Web Worker comparing **Manual** vs. **Autoplay** ETAs and flagging blocked/unreachable milestones.
6. **Phase 6 — Mid/Late-Game Systems** `[ ]`
   - Random events, trade/diplomacy, power/industry, astronomy/space, prestige resets, and IndexedDB storage migration if needed.

---

## 7. Settled Decisions & Testing Notes
- **Stack:** Zero-build modern ES modules (`type: "module"`), Node `node:test` + `node:assert/strict` (with lightweight DOM stubs in `test/render.test.js` and `test/tooltip.test.js`), custom dark slate/amber/sage UI (`#141619` canvas, `#d4a259` amber, `#6fb98f` sage, `tabular-nums`), and ~10 Hz rAF render gating.
- **Benchmark Sensitivity:** `test/engine.test.js` includes a wall-clock `< 500ms` `fastForward` performance assertion (`fastForward simulates 365 days at 100x speed...`) that can exceed `500ms` depending on host CPU speed or parallel test execution.
