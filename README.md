# ChronoCiv

An incremental human civilization game built around parallel timelines, configurable autoplay, and time scaling.

**Live:** https://kssilveira.github.io/chronociv/

## Features

- **Parallel Timelines:** Run multiple independent settlements concurrently, rename them inline, and switch or delete timelines on the fly with multi-tab save protection.
- **Time Scale & Offline Catch-Up:** Run each timeline at `1×`–`100×` speed inside a Web Worker with deterministic fast-forward catch-up and an offline progress summary.
- **Era I–IV Progression:** Advance from Dawn Camp through Settled Craft, Civic & Masonry, and the Mechanized Age across 22 resources, 17 buildings, 11 crafting recipes, 5 jobs, 12 technologies, and 19 Workshop upgrades.
- **Configurable Autoplay & Activity Log:** Toggle automation per building, active converter, recipe, job, technology, upgrade, or expedition (or via **Auto all**), and follow live `Auto` / `Manual` actions in the collapsible Activity Log.
- **In-Game Calendar Clock:** Track each timeline's year, season, day, and elapsed simulation time.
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
- `src/engine/` — Pure, deterministic headless simulation (`definitions.js`, `math.js`, `registries.js`, `derived.js`, `autoplay.js`, `actions.js`, `fast-forward.js`, `simulation.js`)
- `src/runtime/` — Multi-timeline manager, `localStorage` persistence, multi-tab conflict guard, and Web Worker loop
- `src/ui/` — In-place DOM renderer, shared action cards/banners, ~10 Hz `requestAnimationFrame` scheduler, activity log, formatters, and desktop/touch tooltips
- `src/styles/` — Dark theme CSS
- `test/` — `node:test` unit and integration suites
