# ChronoCiv Visual Icons, Full-Playthrough Tutorial & YouTube Showcase Plan

> **Phase Status:**
> - [x] **Phase 1:** Clean-Room SVG Icon System (`src/ui/icons.js`)
> - [x] **Phase 2:** Interactive Full-Playthrough Tutorial Engine (`src/tutorial/`)
> - [x] **Phase 3:** Cinema Mode & YouTube Video Pipeline (`scripts/record-showcase.js`)

---

## Overview & Goals

This plan breaks down three tightly coupled upgrades so each phase can be designed, implemented, and verified cleanly in its own focused conversation:

1. **Cohesive Clean-Room SVG Iconography (Phase 1):** Add crisp, theme-aware inline SVG icons across resources, navigation, eras, jobs, seasons, weather, challenges, crests, and core UI controls for instant readability at 1080p and clearer tutorial callouts.
2. **Interactive Full-Playthrough Tutorial (Phase 2):** Build a guided tour that runs on a real parallel timeline — starting from `Food` → `Garden Plot` (explain → buy 1 → enable Auto) → `100×` speed — and walks through every system, button, automation toggle, Legacy reset, Epoch Perk, Challenge Directive, Space Mission, Epoch Leap, Achievement, and Cosmetic through Era IX, while letting the player click **"Stop & Play From Here"** at any moment to take over seamlessly from that exact live tick.
3. **Cinema Mode & YouTube Video Pipeline (Phase 3):** Reuse the exact same tutorial script with a `?tutorial=cinema` presentation preset, animated cursor, timestamp/SRT exporter, and Playwright + `ffmpeg` capture script to produce a synced 1080p60 showcase video with chapter markers and subtitles.

### Repository & Clean-Room Guardrails

Per [`AGENTS.md`](../AGENTS.md):
- **Clean-room rule:** All SVG paths, tutorial narration, and UI copy must be original to `chronociv` (no copied *Kittens Game* art, text, or lore).
- **Zero-build vanilla ES modules:** No bundler, no external runtime npm dependencies, and modern browser APIs only.
- **Pure deterministic `src/engine/`:** Keep `src/engine/` free of DOM, timers, `Date.now()`, `Math.random()`, and tutorial state. All tutorial orchestration lives outside the engine in `src/tutorial/`.
- **PWA precache invariant:** Every new `.js` or `.css` file under `src/` must be added to `PRECACHE_ASSETS` in [`sw.js`](../sw.js) with a `CACHE_VERSION` bump (currently `v16`), enforced by `test/pwa.test.js`.
- **Collapsible section invariant:** Any new collapsible UI section must be registered in `COLLAPSIBLE_SECTION_IDS` in [`src/runtime/storage.js`](../src/runtime/storage.js).

---

## Phase 1 — Clean-Room SVG Icon System

### Why Do Icons First?
- **YouTube 1080p & mobile readability:** A dark text-heavy dashboard blurs together in video compression. Consistent icons provide instant visual landmarks.
- **Clearer tutorial spotlights:** Prompts like *"Enable Auto on Garden Plot"* or *"Inspect the Power Grid"* scan immediately when the icon matches the highlighted control.
- **Zero rework:** Implementing icons before Phase 2 and Phase 3 avoids re-checking layout geometry or re-recording showcase footage.

### Architecture
- **Single inline SVG module (`src/ui/icons.js`):** Rather than adding 200+ standalone `.svg` files (which would bloat `PRECACHE_ASSETS` in `sw.js` and HTTP requests on GitHub Pages), export clean `24×24` inline SVG templates (`viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.75"`, `aria-hidden="true"`).
- **Theme adaptation:** Using `currentColor` plus subtle semantic accent classes ensures icons adapt automatically to all 6 `COSMETIC_THEMES` (`obsidian`, `astral`, `verdant`, `solaris`, `crimson`, `chronos`).
- **DOM helper:** Add a small helper in [`src/ui/dom.js`](../src/ui/dom.js) (e.g., `createIcon(iconId, className)`) that constructs or clones the SVG element safely without `innerHTML` injection from untrusted strings.

### Scope Implemented (147 Clean-Room Icons + Semantic Card Reuse)
1. **All 38 `RESOURCES`:** `food`, `wood`, `minerals`, `iron`, `gold`, `coal`, `science`, `culture`, `stamina`, `furs`, `ivory`, `whiteStags`, `beam`, `slab`, `plate`, `steel`, `gear`, `scaffold`, `parchment`, `manuscript`, `compendium`, `megalith`, `faith`, `antiquities`, `titanium`, `blueprint`, `spices`, `silk`, `oil`, `concrete`, `alloy`, `kerosene`, `starchart`, `uranium`, `helion`, `exoticIsotope`, `antimatter`, `chronoCell`.
2. **All 50 `BUILDINGS` (`building:*`):** Bespoke `24×24` SVG icons wired into [`src/ui/building-card.js`](../src/ui/building-card.js).
3. **Quick-Nav / Domain Sections (10):** `resources`, `settlement`, `industry`, `research`, `trade`, `faith`, `space`, `chronology`, `legacy`, and `activity`.
4. **All 9 `ERAS`:** `era1` (`Dawn Camp`) through `era9` (`Chronology Age`).
5. **All 8 `JOBS`:** `woodcutter`, `farmer`, `scholar`, `hunter`, `miner`, `priest`, `geologist`, `engineer`.
6. **Seasons & Weather (7):** `spring`, `summer`, `autumn`, `winter` + `warm`, `normal`, `harsh`.
7. **All 4 `CHALLENGES`:** `endlessWinter`, `autarky`, `frugalStores`, `ironman`.
8. **All 8 `COSMETIC_CRESTS`:** `none`, `epochWanderer`, `frostbearer`, `selfReliant`, `tightship`, `ironSovereign`, `architectOfAges`, `chronoKeeper`.
9. **Core UI Controls & Semantic Card Reuse:** Auto toggle, Chronometer/Speed, Power Grid supply/brownout, Festival, Trophy/Achievement, Legacy/Reset, Epoch Leap, Save/Export, Compact mode, Hide Locked, Tutorial/Play — plus zero-cost semantic icon reuse across all 15 Recipes (`resource:*`), Technologies (`nav:research`), Upgrades (`job:engineer`), Expeditions (`job:hunter` / `resource:starchart`), `Hold Festival` (`ui:festival`), `Consecrate Faith` (`resource:faith`), Doctrines (`nav:faith`), Polities (`nav:trade`), Space Missions (`nav:space`), Epoch Leaps (`ui:epochLeap`), and Epoch Perks (`ui:legacy` / `ui:speed` / `crest:architectOfAges`).

### Optional Future Polish
- Bespoke individual icons for the 15 `ACHIEVEMENTS`, 4 `SPACE_MISSIONS`, 8 `EPOCH_PERKS`, 36 `TECHNOLOGIES`, 45 `UPGRADES`, 6 `DOCTRINES`, and 5 `POLITIES` (skipped in Phase 1 to keep the dashboard crisp and scannable).

### Files to Create & Update
- **Create:** `src/ui/icons.js` — Icon registry, SVG path definitions, and lookup helper.
- **Create:** `test/icons.test.js` — Asserts every Tier 1 registry ID (`RESOURCES`, `ERAS`, `JOBS`, `SEASONS`, `WEATHER_STATES`, `CHALLENGES`, `COSMETIC_CRESTS`, Quick-Nav items) resolves to a valid `<svg viewBox="0 0 24 24">` markup string with `aria-hidden="true"`.
- **Update:** [`src/ui/dom.js`](../src/ui/dom.js), [`src/ui/render.js`](../src/ui/render.js), and [`src/ui/views/`](../src/ui/views/) (`resources-sidebar.js`, `settlement-view.js`, `industry-view.js`, `research-view.js`, `trade-view.js`, `faith-view.js`, `space-view.js`, `chronology-view.js`, `legacy-view.js`).
- **Update:** [`src/styles/main.css`](../src/styles/main.css) — Icon sizing, alignment, compact-mode scaling, and theme-aware semantic tinting.
- **Update:** [`sw.js`](../sw.js) — Add `'./src/ui/icons.js'` to `PRECACHE_ASSETS` and bump `CACHE_VERSION`.

### Phase 1 Verification
- Run `npm test` (confirming `test/icons.test.js`, `test/pwa.test.js`, and `test/render.test.js` all pass).
- Run `./run.sh` and inspect the UI in normal and compact modes across all 6 Chronicle Themes.

---

## Phase 2 — Interactive Full-Playthrough Tutorial Engine

### Core Architecture
1. **Runs on a real parallel timeline:** Launching the tutorial creates a dedicated timeline (e.g., `"Guided Tour"`) via `loop.createTimeline()` so the player's existing saves are untouched.
2. **Real player handlers only:** Every tutorial step dispatches through the exact same callbacks as a player (`dispatch`, `setAutoplayFlag`, `setTimelineSpeed`, etc.) — no debug cheats or state-injection shortcuts.
3. **Stop & Play From Here at any point:** Clicking **"Stop & Play From Here"** (or pressing `Esc`) stops the director and unmounts the tutorial overlay while leaving the live timeline running from that exact tick.
4. **Module layout (`src/tutorial/`, outside `src/engine/`):**
   - `src/tutorial/script.js` — Declarative ordered list of chapters and steps.
   - `src/tutorial/director.js` — Snapshot-driven controller supporting **Interactive mode** (waits for the player to click the highlighted control, or click *"Do it for me"*) and **Auto-Play mode** (advances automatically after a readable beat).
   - `src/tutorial/overlay.js` — Spotlight cutout mask, pulse ring around target, viewport-clamped narration card (following [`src/ui/tooltip.js`](../src/ui/tooltip.js) positioning patterns), chapter progress indicator, Pause/Resume, Next/Skip Chapter, and **"Stop & Play From Here"**.
   - `src/tutorial/manual-assist.js` — Deterministic manual-action driver used during the `ironman` challenge (where `rules.disableAutoplay: true` forbids game autoplay).

### Runtime & UI Prerequisites
- **Explicit tick fast-forward API:** Expose `fastForwardTimelineTicks(ticks, timelineId)` across [`src/runtime/manager.js`](../src/runtime/manager.js) → [`src/runtime/loop.js`](../src/runtime/loop.js) → [`src/runtime/worker.js`](../src/runtime/worker.js) → [`src/runtime/worker-client.js`](../src/runtime/worker-client.js) without triggering the offline catch-up banner. This lets long milestones (`Era VIII–IX`, `Devotion Tier 10`, `50 Settlers`, `100 Years`) run live at `100×` briefly and then advance smoothly in visible macro-chunks.
- **Stable DOM hooks (`data-tutorial="..."`):** Annotate spotlight targets in [`src/ui/render.js`](../src/ui/render.js), [`src/ui/building-card.js`](../src/ui/building-card.js), [`src/ui/action-card.js`](../src/ui/action-card.js), and [`src/ui/views/`](../src/ui/views/) (for example: `resource:food`, `building:gardenPlot`, `auto:building:gardenPlot`, `speed:100`, `section:powerGrid`, `challenge:ironman`, `perk:headStartSupplies`).
- **Auto-reveal helper:** Add `revealTutorialTarget(targetId)` in [`src/ui/render.js`](../src/ui/render.js) to auto-expand any collapsed parent section (`collapsibleSections`), switch/jump if needed, and smooth-scroll the target element into view before spotlighting.
- **Launch entry point:** Add a `Tutorial` launch button in the top bar (and keep tutorial UI non-intrusive when inactive).

### Declarative Step Primitives
1. `chapter({ id, title, summary })` — Marks a named section boundary for progress display and YouTube chapters.
2. `explain({ target, title, text, holdMs })` — Spotlights a DOM element and explains what it does.
3. `action({ target, title, text, perform, isDone })` — Highlights an interactive button/toggle; waits for player input in Interactive mode (with *"Do it for me"* fallback) or executes automatically in Auto-Play mode.
4. `waitUntil({ target, title, text, predicate })` — Lets live `100×` simulation run until a condition holds (e.g., `Hut` unlocked, `Mining` researched).
5. `timeWarpUntil({ target, title, text, predicate, livePreviewMs, chunkTicks })` — Shows live `100×` motion for `livePreviewMs`, then advances via `fastForwardTimelineTicks` in small visual chunks until `predicate(state)` is true.
6. `manualAssistUntil({ target, title, text, predicate, chooseAction })` — Used during `ironman` so the director visibly executes valid manual player actions (while Auto toggles are locked out) until the goal is met.

### Full 8-Act Playthrough Script Outline
1. **Act 1 — First Steps (Era I):**
   - Highlight `Food` in Resources sidebar (rates, caps, ETA).
   - Highlight `Garden Plot` → explain cost/production → buy 1 → enable `Auto` on `Garden Plot`.
   - Highlight `Chronometer` → switch speed to `100×`.
   - Wait for `Hut` unlock → buy `Hut` + enable `Auto` → explain Settlers & Jobs (`Farmer`, `Woodcutter`, `Scholar`) → assign manually + enable Job `Auto`.
   - Cover `Wood`, `Barn`, `Library`, and `Research` (`Agriculture`, `Calendar`, `Mining`).
2. **Act 2 — Craft, Seasons, Morale & UI Controls (Era II–IV):**
   - Explain `Calendar`, 4 Seasons, and 12-season Weather cycle (`Warm` / `Normal` / `Harsh`).
   - Unlock `Workshop`, explain Crafting Recipes (`Beam`, `Slab`, `Plate`, `Steel`, etc.) and Upgrades + `Auto`.
   - Unlock `Archery` → `Hunters`, `Stamina`, Expeditions (`Send Hunters`), Luxuries (`Furs`, `Ivory`, `Spices`, `Silk`), and Morale.
   - Unlock `Drama` → `Hold Festival` + `Auto`.
   - Tour global UI controls: `Quick-Nav` jump bar, `Auto All`, `Hide Locked/Max`, `Compact`, `Activity Log`, `Parallel Timelines` (create/rename/switch), and `Save` JSON export/import.
3. **Act 3 — Faith & Maritime Trade (Era V):**
   - Research `Theology` → explain `Faith`, Sanctuaries (`Temple`, `Chapel`, `Shrine`), `Consecrate Faith` (`Devotion` pool & Tier 0–10 scaling), and `Doctrines` + `Auto`.
   - Research `Navigation` → explain `Harbor`, `Trade Ships`, neighboring `Polities`, `Embassies` (Standing tiers `Contact`–`Chartered`), and `Trade` + `Auto`.
4. **Act 4 — Industry, Power Grid & Atomic Age (Era VI–VII):**
   - Research `Electricity` & `Industrialization` → explain `Power Grid` pill/summary (supply vs. demand, toggleable converters like `Smelter`, `Magneto`, `Factory`, and brownout protection).
   - Research `Astronomy` → `Observatory` / `Sky Survey` / `Star Charts`.
   - Research `Nuclear Fission` → `Accelerator` & `Nuclear Reactor` (`Uranium`, `Helion`, `Exotic Isotope`).
5. **Act 5 — Spacefaring Age (Era VIII):**
   - Unlock `Spaceport` & launch cost discount mechanics.
   - Complete all 4 `SPACE_MISSIONS` (`Low Orbit` → `Lunar` → `Red Planet` → `Outer Giants`), unlocking `Deep Space Pioneer`.
   - Tour all 5 Celestial Zones (`Ground`, `Low Orbit`, `Lunar`, `Red Planet`, `Deep Space`) and `Cryo-Storage` global storage multiplier.
6. **Act 6 — Legacy Reset, Epoch Perks & Cosmetics:**
   - Open `Legacy` → inspect Pending Legacy breakdown (Population + Techs + Devotion + Space Missions + Era bonus).
   - Trigger `Timeline Reset` → earn `Cycle of Renewal` achievement, `Epoch Wanderer` crest, and `Astral Azure` theme.
   - Purchase starter `EPOCH_PERKS` (`Head-Start Supplies`, `Pioneer Charter`, `Accelerated Tempo`) and preview live Crest & Theme switching.
7. **Act 7 — All 4 Challenge Directives & Remaining Perks:**
   - **Frugal Stores** (0.5× finite storage caps → `Engineering`): complete for `+40 Legacy`, `+10% Global production`, `Tightship` crest, `Directive Master` achievement, and `Solaris Gold` theme.
   - **Endless Winter** (permanent Harsh Winter → `Engineering`): complete for `+35 Legacy`, `+10% Food production`, and `Frostbearer` crest.
   - **Ironman** (autoplay disabled → `Philosophy`): demonstrate manual clicks via `manualAssistUntil` while Auto toggles show disabled, completing for `+50 Legacy`, `+15% Global production`, and `Iron Sovereign` crest.
   - **Autarky** (diplomacy/trade disabled → `Electricity`): complete for `+45 Legacy`, `+10% Craft output`, and `Self-Reliant` crest.
   - Purchase all remaining `EPOCH_PERKS` (`Scholarly Lineage`, `Master Artisans`, `Inherited Momentum`, `Expedited Logistics`, `Chronicle Atelier` → `Architect of Ages` crest + all 6 Chronicle Themes).
8. **Act 8 — Era IX Chronology Endgame & 100% Completion:**
   - Empowered final run hitting `Grand Metropolis` (50 settlers) and `Devoted Order` (Devotion Tier 10).
   - Reach `Era IX · Chronology Age` (`chronologyAge` achievement, `Chrono-Keeper` crest, `Deep-Time Violet` theme).
   - Build `Chrono-Forge`, `Chrono-Anchor` (inspect carry-over preview), and `Deep-Time Archive` (`Deep-Time Archivist` achievement).
   - Execute `Seasonal Leap`, `Epochal Year`, and `Decade Surge` (`Epoch Leaper` achievement + advance to 100 cumulative years for `Century Chronicle`).
   - Finale showcase confirming **15/15 Achievements**, **8/8 Epoch Perks**, **4/4 Challenges**, **8/8 Crests**, and **6/6 Themes**.

### Phase 2 Verification
- **Create `test/tutorial-playthrough.test.js`:** Runs `src/tutorial/script.js` headlessly against `src/engine/` in Node, asserting zero deadlocks and verifying all 4 Challenges, 8 Epoch Perks, 15 Achievements, 8 Crests, and 6 Themes are achieved.
- **Create `test/tutorial-ui.test.js`:** Verifies `director.js` and `overlay.js` step transitions, Interactive vs. Auto-Play mode, and **"Stop & Play From Here"** handoff.
- **Update [`sw.js`](../sw.js):** Add all new `src/tutorial/*.js` files to `PRECACHE_ASSETS` and bump `CACHE_VERSION`.
- Run `npm test`.

---

## Phase 3 — Cinema Mode & YouTube Video Pipeline

### Cinema Mode (`?tutorial=cinema`)
- **Clean presentation layout:** Locks a crisp `1920×1080` presentation framing, hides the interactive *"Stop & Play From Here"* / *"Skip"* controls, and moves narration from the floating popover to a clean, high-contrast lower-third subtitle/caption bar.
- **Animated cursor:** Renders a smooth synthetic pointer that glides along an eased curve to each target element and pulses on click so viewers can visually follow every interaction.

### Timestamp & Subtitle Export
- During playback, record exact elapsed start and end timestamps (`ms`) for every `chapter` and `step`.
- Generate directly from `src/tutorial/script.js` metadata:
  - `chapters.txt` — YouTube-formatted chapter timestamps (`00:00 Act 1 — First Steps`, etc.).
  - `captions.srt` — Frame-accurate SubRip subtitles matching each step's narration text.

### Automated Capture & Audio Sync (`scripts/record-showcase.js`)
- Local dev-only Playwright + `ffmpeg` orchestrator (never imported by browser code or added to `package.json` runtime dependencies).
- **Audio-driven pacing:** Supports optional pre-generated TTS clips or recorded voiceover files per step. Measure each clip's duration `D` via `ffprobe` and instruct the Cinema director to hold that step for `max(D + 0.5s, minHoldMs)` so voiceover and on-screen actions stay locked in sync.
- **Muxing:** Combine Playwright's 1080p60 video capture, concatenated narration audio, and optional low-volume background music into a final YouTube-ready `.mp4` alongside `chapters.txt` and `captions.srt`.

### Phase 3 Verification
- Run a fast smoke capture (e.g., Act 1 only) to verify 1080p framing, cursor alignment, SRT timestamp accuracy, and audio/video muxing before running a full Act 1–8 render.

---

## Cross-Phase Maintenance Invariants

Every phase must keep these repository checks green:
1. Run `npm test` after every phase — all suites including `test/pwa.test.js`, `test/storage.test.js`, `test/render.test.js`, and `test/engine-fast-forward.test.js` must pass.
2. Any new file in `src/` must be added to `PRECACHE_ASSETS` in [`sw.js`](../sw.js) and `CACHE_VERSION` must be incremented.
3. Any new collapsible section ID must be added to `COLLAPSIBLE_SECTION_IDS` in [`src/runtime/storage.js`](../src/runtime/storage.js).
4. `src/engine/` must remain 100% pure, deterministic, and unaware of icons, tutorials, or DOM APIs.

---

## Starting a New Conversation for Each Phase

Copy one of the prompts below when starting a fresh conversation:

- **Phase 1 starter prompt:**
  > Read `docs/TUTORIAL_AND_SHOWCASE_PLAN.md` and implement **Phase 1 (Clean-Room SVG Icon System)** (`src/ui/icons.js`, Tier 1 icons, CSS, `sw.js`, and `test/icons.test.js`), then verify with `npm test`.
- **Phase 2 starter prompt:**
  > Read `docs/TUTORIAL_AND_SHOWCASE_PLAN.md` and implement **Phase 2 (Interactive Full-Playthrough Tutorial Engine)** (`src/tutorial/`, `data-tutorial` hooks, `fastForwardTimelineTicks` runtime support, `sw.js`, and `test/tutorial-playthrough.test.js`), then verify with `npm test`.
- **Phase 3 starter prompt:**
  > Read `docs/TUTORIAL_AND_SHOWCASE_PLAN.md` and implement **Phase 3 (Cinema Mode & YouTube Video Pipeline)** (`?tutorial=cinema` preset, animated cursor, `chapters.txt`/`captions.srt` export, and `scripts/record-showcase.js`), then run an Act 1 smoke capture.
