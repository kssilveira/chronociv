# ChronoCiv

An incremental human civilization game built around parallel timelines, configurable autoplay, and time scaling.

**Live:** https://kssilveira.github.io/chronociv/

## Features (Era I · Dawn Camp)

- **Parallel Timelines:** Run multiple independent settlements concurrently, rename them inline, and switch or delete timelines on the fly.
- **Time Scale & Offline Catch-Up:** Run each timeline at `1×`–`100×` speed inside a Web Worker with deterministic fast-forward catch-up and an offline progress summary.
- **Configurable Autoplay & Activity Log:** Toggle automation per building, recipe, job, technology, or expedition (or via **Auto all**), and follow live `Auto` / `Manual` actions in the collapsible Activity Log.
- **In-Game Calendar Clock:** Track each timeline's year, season, day, and elapsed simulation time.
- **Desktop & Touch Friendly:** Responsive dark UI with hover/keyboard tooltips, touch tap-to-inspect and long-press support, and per-timeline collapsible sections.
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
- `src/engine/` — Pure, deterministic headless simulation (`definitions.js`, `simulation.js`)
- `src/runtime/` — Multi-timeline manager, `localStorage` persistence, and Web Worker loop
- `src/ui/` — In-place DOM renderer, ~10 Hz `requestAnimationFrame` scheduler, activity log, formatters, and desktop/touch tooltips
- `src/styles/` — Dark theme CSS
- `test/` — `node:test` unit and integration suites
