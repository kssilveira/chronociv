# AGENTS.md — Project Context for `chronociv`

## 1. Current Repository State
- **Repository:** `/home/kaue/perso/chronociv` (`origin`: `git@github.com:kssilveira/chronociv.git`, branch `main`, initial commit `2c409e5` with stub [README.md](README.md)).
- **Target Deployment URL:** `https://kssilveira.github.io/chronociv/` (GitHub Pages).
- **Codebase Status:** No application code scaffolded yet. This document captures the agreed design, guardrails, architecture, and roadmap prior to Phase 1.

---

## 2. Vision, Theme & Core Requirements
- **Concept:** A clean-room browser incremental civilization game inspired by the genre depth of *Kittens Game*, built incrementally feature-by-feature.
- **Theme — Parallel Timelines / Human Civilization (`chronociv`):**
  Guide settlements from campfire and foraging through industry to spaceflight across multiple branching timelines:
  - **Multiple simultaneous games** = **Parallel Timelines** (run concurrently; clone/branch a save to compare strategies side-by-side).
  - **Game speed-up** = **Chronometer / Time Scale** (`1x`, `10x`, `100x`, `max`).
  - **Configurable autoplay** = **Civic Policies / Directives** (per-timeline automation rules with a live decision log so the player can watch the game play itself).
  - **Chronological milestones & forecasting** = **Era Timeline & Projections** (recorded past milestones plus predicted future in-game dates and real-world ETAs for both **Manual** and **Autoplay** paths).
- **Platform & Delivery:**
  - Custom UI designed specifically for `chronociv`.
  - Served statically on GitHub Pages.
  - Installable, offline-capable **PWA** (manifest + service worker).
  - **Modern browsers only** (`esnext`, native Web Workers, `structuredClone`, IndexedDB, CSS Nesting / Container Queries / `:has()`, `Intl.NumberFormat`, View Transitions — zero legacy polyfills).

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

1. **Pure Headless Simulation Kernel (`engine/`)**
   - Zero DOM/browser APIs, zero global singletons, zero `Date.now()` or `Math.random()` (use a seeded PRNG stored inside `GameState`).
   - Entire run state lives in a single plain, JSON-serializable `GameState` object.
   - Fixed-timestep simulation:
     ```ts
     tick(state: GameState, actions: PlayerAction[], autoplay: AutoplayConfig): TickResult
     ```
     Using fixed simulation ticks keeps `1x`, `100x`, offline catch-up, and shadow forecasts bit-for-bit identical.
   - Declarative data registries for resources, buildings, jobs, technologies, upgrades, crafting recipes, seasons, and milestones, backed by a unified modifier/effect pipeline (flat, additive `%`, multiplicative `%`).

2. **Multi-Timeline Runtime (`runtime/`)**
   - Runs active timeline loops inside a **Web Worker** off the main thread to avoid UI jank and background-tab throttling.
   - `GameManager` manages independent timelines (`{ id, name, state, speed, autoplayConfig, milestoneHistory }`) with create, rename, pause/resume, clone/branch, delete, and JSON export/import.
   - Persistence via **IndexedDB** (async, Worker-friendly, handles multiple concurrent saves, logs, and milestone histories cleanly).

3. **Autoplay Policy Engine (inside `engine/`)**
   - Declarative, deterministic rule evaluator executed inside `tick()` from a serializable `AutoplayConfig` (auto-gather, building priority rules, crafting caps/thresholds, job ratio targets, tech research queue).
   - Emits structured action events on every automated decision to power a live "watch it play itself" feed in the UI.

4. **Chronological Milestones & Forecast Worker**
   - Milestones are defined as deterministic predicates over `GameState`. Achieved milestones record `(id, tick, gameDate, realTimestamp)`.
   - A dedicated **Forecast Web Worker** clones the current state (`structuredClone`) and fast-forwards the exact same `tick()` function at full CPU speed (debounced, bounded by a tick/time horizon budget) in two modes:
     - **Manual baseline:** `autoplay` disabled (reflects pure current trajectory without automated purchases).
     - **Autoplay projection:** current `AutoplayConfig` enabled.
   - Converts `deltaTicks` at the current speed setting into predicted **in-game dates** and **real-world ETAs**, and flags milestones that are unreachable without manual intervention or rule changes.

5. **Custom UI (`ui/`)**
   - Subscribes to throttled state snapshots (~10–30 FPS regardless of simulation tick rate) and dispatches typed `PlayerAction`s back to the active timeline.

---

## 5. GitHub Pages & Shared-Origin PWA Conventions (`kssilveira.github.io`)
Because `kssilveira.github.io` hosts multiple sibling projects on the same origin (e.g., `retro-idle`, `math-leaderboard`):
- **Subpath hosting (`/chronociv/`):** Keep PWA `id`, `start_url`, and `scope` relative (`./`), and configure Vite `base: '/chronociv/'` (or relative `./` asset paths).
- **Strict namespacing:**
  - IndexedDB database name: `'chronociv'`
  - `localStorage` keys (if used for synchronous unload snapshots): `'chronociv:*'`
  - Service Worker cache prefix: `'chronociv-'` (cache cleanup must only prune caches starting with `'chronociv-'`).
- **Unload persistence:** Avoid deprecated `unload` listeners (blocked by Chrome Permissions Policy); use `pagehide` and `visibilitychange` (`hidden`) for urgent flushes.

---

## 6. Incremental Feature-by-Feature Roadmap
Build vertically so `chronociv` is playable and deployable from Phase 1:

1. **Phase 1 — Foundation & Deploy Pipeline**
   - Project scaffold, deterministic `tick()`, speed multiplier (`1x`–`100x`), IndexedDB save/load, PWA manifest + service worker, GitHub Pages deploy, minimal custom UI shell, first gatherable resource + first generator building.
2. **Phase 2 — Multi-Timeline Runtime**
   - Move simulation loop into a Web Worker; `GameManager` with multi-timeline switching, cloning/branching, pausing, and an overview dashboard.
3. **Phase 3 — Core Civilization Systems (one module at a time)**
   - **3a.** Resources, storage caps, and production/consumption rate breakdowns.
   - **3b.** Calendar & Seasons (seasonal production modifiers and winter scarcity).
   - **3c.** Buildings, exponential cost scaling, and unlock conditions.
   - **3d.** Population, housing, worker jobs, and morale/happiness.
   - **3e.** Science, tech tree, and upgrades (unified modifier pipeline).
   - **3f.** Crafting chains (converting capped raw materials into refined goods).
4. **Phase 4 — Configurable Autoplay**
   - Declarative policy rule schema per timeline, live toggle, rule editor UI, and live action log.
5. **Phase 5 — Chronological Milestones & Forecaster**
   - Chronological milestone timeline + Forecast Web Worker comparing **Manual** vs. **Autoplay** ETAs and highlighting blocked/unreachable milestones.
6. **Phase 6 — Mid/Late-Game Systems**
   - Random events, trade/diplomacy, power/industry, astronomy/space, prestige resets, and save export/import.

---

## 7. Open Decisions Before Phase 1 Scaffolding
1. **UI Framework & Build Tooling:** Choose between Vite + TypeScript + `vite-plugin-pwa` + Vitest with **Svelte 5**, **Solid**, **React 19**, or **vanilla TypeScript** (or zero-build ES modules + `.nojekyll` like sibling repos).
2. **Custom UI Visual Direction:** Layout, aesthetic/palette, and desktop/mobile PWA ergonomics for monitoring multiple timelines, autoplay feeds, and the chronological milestone view.
