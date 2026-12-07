# ChronoCiv

![ChronoCiv](./icons/og-image.png)

An incremental human civilization game built around parallel timelines, configurable autoplay, and time scaling.

**Live:** https://kssilveira.github.io/chronociv/

## Features

- **Parallel Timelines:** Run multiple independent settlements concurrently, rename them inline, and switch or delete timelines on the fly with multi-tab save protection.
- **Time Scale & Offline Catch-Up:** Run each timeline at `1×`–`100×` speed (`5 Hz` fixed-timestep simulation inside a Web Worker) with deterministic flow-through fast-forward catch-up and an offline progress summary featuring Era advancement and Achievement milestone chips.
- **Era I–IX Progression:** Advance from Dawn Camp through Settled Craft, Civic & Masonry, Mechanized Age, Civic Enlightenment, Industrial Power, Atomic Age, Spacefaring Age, and Chronology Age across 38 resources (`Titanium`, `Blueprint`, `Spices`, `Silk`, `Oil`, `Concrete`, `Alloy`, `Kerosene`, `Star Chart`, `Uranium`, `Helion`, `Exotic Isotope`, `Antimatter`, `Chrono Cell`, and more), 50 buildings (`Harbor`, capacity-bounded `Trade Ship`, `Quarry`, `Mint`, `Oil Well`, `Steamworks`, `Calciner`, `Magneto`, `Factory`, `Biolab`, `Observatory`, `Vault`, `Accelerator`, `Nuclear Reactor`, 12 `Space` structures across 5 Space Zones, and 4 `Chronology` structures: `Chrono-Forge`, `Chrono-Anchor`, `Deep-Time Archive`, `Chronicle Vault`), 15 crafting recipes, 8 jobs (`Priest`, `Geologist`, `Engineer`), 36 technologies (`Civil Service`, `Navigation`, `Cartography`, `Chemistry`, `Electricity`, `Metallurgy`, `Industrialization`, `Combustion`, `Astronomy`, `Acoustics`, `Physics`, `Nuclear Fission`, `Particle Physics`, `Robotics`, `Rocketry`, `Orbital Engineering`, `Deep-Space Propulsion`, `Exotic Physics`, `Chronology`, `Temporal Anchoring`, `Deep-Time Engineering`), 45 Workshop upgrades, 4 Space Missions, 3 manual Epoch Leaps, 5 neighboring polities, 6 Doctrinal Tenets, 2 expeditions (`Send Hunters`, `Sky Survey`), and Devotion Tiers 0–10.
- **Chronology & Deep Time (Endgame):** Synthesize `Chrono Cell`s in toggleable `Chrono-Forge`s, construct `Chrono-Anchor`s to preserve a soft-capped fraction (up to `25%`) of stockpiled and crafted resources across voluntary Timeline Resets, trigger manual deterministic `Epoch Leaps` (*Seasonal Leap*, *Epochal Year*, *Decade Surge*), and invest in `Deep-Time Archive` and `Chronicle Vault` endgame sinks—100% reachable in a 0-reset run.
- **Timeline Reset, Legacy Perks & Challenges (Per-Timeline Meta Layer):** Optionally reset any timeline to bank `Legacy` for permanent speed bonuses (while 100% of Era I–IX content stays reachable with 0 resets), unlock 8 `Epoch Perks` (speed, head-start supplies, and cosmetics), attempt 4 replayable `Challenge Directives` (*Endless Winter*, *Autarky*, *Frugal Stores*, *Ironman*) for permanent bonuses and crests, customize 8 Prestige Crests and 6 Chronicle accent themes, and track 15 Achievements and Lifetime Chronicle stats across runs.
- **Spacefaring & Off-World Colonies:** Research `Rocketry` through `Exotic Physics`, build `Spaceport`s for soft-capped launch cost discounts on Kerosene and Star Charts, launch 4 sequential `Space Missions`, deploy 12 structures across 5 celestial zones (`Ground Gate`, `Low Orbit`, `Lunar Surface`, `Red Planet & Belt`, `Outer Giants & Deep Space`), scale global storage caps with `Cryo Storage`, beam orbital power with `Solar Array`s, and manage toggleable `Orbital Refinery` and `Antimatter Containment` converters.
- **Atomic Age, Astronomy, Geology & Power Grid:** Map `Star Chart`s with `Observatory` arrays and reserve-safe `Sky Survey`s, synthesize `Uranium` in grid-powered `Accelerator`s to fuel `+12W` `Nuclear Reactor`s, deploy `Engineer`s for linear assembly and craft multipliers, extract `Oil` and deep `Coal` (`Quarry` + `Geologist`), stabilize luxuries via toggleable `Mint`, smelt continuous `Iron`/`Titanium` in `Calciner`s, and monitor Power Grid supply/demand health in the UI.
- **Diplomacy, Trade, Seasons, Festivals & Civic Faith:** Send envoys to 5 neighboring polities, build scaling `Embassies` across 5 Standing Tiers (`Contact` → `Chartered`) for trade bonuses & tech discounts, import `Titanium` / `Blueprint` / trade luxuries (`Spices`, `Silk`), track seasonal food & weather cycles (`Calendar`), launch settlement `Festivals`, consecrate `Faith` into `Devotion`, and build Heritage Sanctuaries.
- **Configurable Autoplay & Activity Log:** Toggle automation per building, active converter (with priority order, fuel margins, and brownout safety), recipe (with reserve-safe bulk crafting), job, technology, upgrade, Space Mission, envoy discovery, Embassy, polity trade (demand- and priority-safe), expedition (with bulk launches), Festival, Faith consecration, or Doctrine (or via **Auto all**), and follow live `Auto` / `Manual` actions in the collapsible Activity Log.
- **Single-Page Workspace, Quick Navigation & Calendar Clock:** Single scrollable page per timeline with a sticky `Resources` sidebar, stacked domain sections (*Settlement*, *Industry & Craft* including *Industrial Facilities* & Power Grid summary, *Research*, *Trade & Diplomacy*, *Faith & Heritage*, *Space*, *Chronology*, *Legacy*, and *Activity Log*), a sticky quick-navigation jump bar (`↑ Top` + ready dots), live `Year / Season / Day` + weather pill, Power Grid status pill, Challenge status pill, and active Festival countdown.
- **Save Backups & Desktop Shortcuts:** Export and import versioned `.json` backups (multi-timeline workspaces, UI preferences, or single-timeline states) directly from the top bar, and control speed (`1`–`5`), `Auto all` (`A`), `Hide locked/max` (`H`), `Compact` (`C`), and overlays (`Esc`) with desktop keyboard shortcuts.
- **Desktop & Touch Friendly:** Responsive dark UI with compact spacing mode, hover/keyboard tooltips, touch tap-to-inspect and long-press support, and per-timeline collapsible sections.
- **Installable Offline PWA:** Pre-cached static assets and relative GitHub Pages subpath hosting (`./`).

## Local Development & Tests

Requires Node.js (zero external npm dependencies):

```bash
# Start local static dev server (default: http://127.0.0.1:8080/)
./run.sh
# or
npm run dev

# Run test suite
npm test
# or
node --test
```

## Project Structure

- `index.html`, `manifest.webmanifest`, `sw.js`, `icons/` — Static entry point and PWA assets
- `src/engine/` — Pure, deterministic headless simulation (`definitions.js`, `math.js`, `registries.js`, `derived.js`, `step-cache.js`, `autoplay.js`, `actions.js`, `fast-forward.js`, `simulation.js`)
- `src/runtime/` — Multi-timeline manager, `localStorage` persistence, multi-tab conflict guard, and Web Worker loop
- `src/ui/` — Modular single-page DOM renderer (`render.js`, `building-card.js`, `action-card.js`, `views/`) with sticky quick navigation & Resources sidebar, ~10 Hz `requestAnimationFrame` scheduler, activity log, formatters, and desktop/touch tooltips
- `src/styles/` — Dark theme CSS
- `docs/` — Master expansion roadmap (`docs/ROADMAP.md`) and per-wave design specs (`docs/waves/`)
- `test/` — `node:test` unit and integration suites
