# Wave 7 Design Spec — Chronology & Deep Time (`Endgame`)

> **Status:** Design specification for Wave 7 implementation.
> **Prerequisites:** `A10` (Per-timeline isolated Cross-Reset Carry-Over Snapshots inside `RESET_TIMELINE`).

---

## 1. Overview & Theme

Wave 7 completes `chronociv`'s progression arc (`Era VIII · Spacefaring Age` → `Era IX · Chronology Age`), introducing temporal energy storage, cross-reset asset carry-over, controlled `fastForward()`-backed Epoch Leaps, and endless late-game resource sinks—while preserving 100% 0-reset reachability and strict parallel timeline isolation:

1. **Zero Reset-Gated Content:** 100% of Wave 7 resources, technologies, upgrades, buildings, Epoch Leaps, and `Era IX` are reachable in a single 0-reset run.
2. **Per-Timeline Isolation (`A10`):** Chrono-Anchor carry-over snapshots apply strictly inside the timeline performing `RESET_TIMELINE`; timelines never read or affect one another.
3. **Manual-Only Epoch Leaps:** `Auto all` **never** triggers `EPOCH_LEAP`. `EPOCH_LEAP` invokes `fastForward()` deterministically under the hood, obeys `Ironman` (`isAutoplayDisabled`), and applies a cooldown.
4. **Carry-Over Scope:** `Chrono-Anchor` carry-over applies only to voluntary `RESET_TIMELINE`, never to `START_CHALLENGE` or `ABANDON_CHALLENGE`, and excludes volatile civic gauges (`Stamina`, `Faith`).

---

## 2. Registry Entries & Unlock Graph

### Resource (`37 → 38`)
| ID | Name | Base Cap | Decimals | Requires | Notes |
|---|---|---|---|---|---|
| `chronoCell` | Chrono Cell | `null` (uncapped) | `2` | `technologies: ['chronology']` | Stabilized temporal capacitors forged from Antimatter and Helion to power Epoch Leaps, Chrono-Anchors, and the Deep-Time Archive. |

### Buildings (`46 → 50`, `domain: 'chronology'`)
| ID | Name | Base Cost | Ratio | Effects / Upkeep | Power | Toggle Priority / CapFrac | Requires |
|---|---|---|---|---|---|---|---|
| `chronoForge` | Chrono-Forge | `alloy: 160, helion: 120, exoticIsotope: 75, antimatter: 35, starchart: 450` | `1.42` | `-0.015 Antimatter/s, -0.15 Helion/s → +0.01 Chrono Cell/s`; `+20 Antimatter, +12000 Science` caps | `-8 W` | `9` / `0.50` | `chronology` |
| `chronoAnchor` | Chrono-Anchor | `alloy: 180, concrete: 120, antimatter: 50, chronoCell: 12, exoticIsotope: 90` | `1.48` | `+2%` Reset carry-over (soft-capped at `25%`); `+5%` Global prod; `+10000 Science, +15 Antimatter, +60 Helion` caps | `-6 W` | `—` | `temporalAnchoring` |
| `deepTimeArchive` | Deep-Time Archive | `antimatter: 60, megalith: 40, compendium: 1000, chronoCell: 20` | `1.45` | `+15%` Global prod; `+15%` Craft output; `+8%` Global storage; `+25 Science/s, +5 Culture/s, +2 Faith/s`; `+40 Antimatter, +25000 Science` caps | `-8 W` | `—` | `deepTimeEngineering` |
| `chronicleVault` | Chronicle Vault | `megalith: 80, compendium: 4000, chronoCell: 25, exoticIsotope: 150` | `1.45` | `+10%` Global prod; `+5%` Science, Culture & Faith; `+2%` Morale | `—` | `—` | `deepTimeEngineering` |

### Technologies (`33 → 36`) & Era IX
| ID | Name | Cost | Effects | Requires |
|---|---|---|---|---|
| `chronology` | Chronology | `science: 140000, blueprint: 110, antimatter: 40, exoticIsotope: 80, starchart: 650` | `+25% Science`; Unlocks `Chrono Cell`, `Chrono-Forge`, `Temporal Calibration`, Era IX | `exoticPhysics`, `outerGiantsMission`, `deepSpaceBeacon: 1` |
| `temporalAnchoring` | Temporal Anchoring | `science: 210000, blueprint: 140, antimatter: 80, chronoCell: 15, helion: 180` | Unlocks `Chrono-Anchor`, `Seasonal Leap`, `Epochal Year`, `Resonance Coils` | `chronology`, `chronoForge: 1` |
| `deepTimeEngineering` | Deep-Time Engineering | `science: 320000, blueprint: 180, antimatter: 140, chronoCell: 40, megalith: 25` | Unlocks `Deep-Time Archive`, `Chronicle Vault`, `Decade Surge`, `Archive Indexing` | `temporalAnchoring`, `chronoAnchor: 1` |

- `era9`: `Era IX · Chronology Age` (`requires: { any: [{ technologies: ['chronology'] }, { buildings: { chronoForge: 1 } }] }`), `+160` Legacy Era bonus in `LEGACY_ERA_BONUSES`.

### Workshop Upgrades (`42 → 45`)
| ID | Name | Cost | Effect | Requires |
|---|---|---|---|---|
| `temporalCalibration` | Temporal Calibration | `chronoCell: 10, antimatter: 45, exoticIsotope: 90, science: 170000` | Chrono-Forges `+0.01 Chrono Cell/s` & `+50%` storage | `workshop: 1, chronoForge: 1`, `chronology` |
| `resonanceCoils` | Resonance Coils | `chronoCell: 25, antimatter: 75, alloy: 200, science: 250000` | `+50%` Chrono-Anchor effectiveness · `−20%` Epoch Leap cooldown | `workshop: 1, chronoAnchor: 1`, `temporalAnchoring` |
| `archiveIndexing` | Archive Indexing | `chronoCell: 45, antimatter: 120, megalith: 80, compendium: 5000, science: 360000` | `+40%` Deep-Time Archive effectiveness & storage · Deep-Space Beacons `+0.25 Star Chart/s` | `workshop: 1, deepTimeArchive: 1`, `deepTimeEngineering` |

### Epoch Leaps (`EPOCH_LEAPS`, 3)
| ID | Name | Leap Ticks | Base Cost | Cooldown Ticks | Requires |
|---|---|---|---|---|---|
| `seasonLeap` | Seasonal Leap | `TICKS_PER_SEASON` (`900`) | `chronoCell: 5` | `300` | `temporalAnchoring`, `chronoForge: 1` |
| `yearLeap` | Epochal Year | `TICKS_PER_YEAR` (`3600`) | `chronoCell: 18` | `900` | `temporalAnchoring`, `chronoAnchor: 1` |
| `decadeLeap` | Decade Surge | `TICKS_PER_YEAR * 10` (`36000`) | `chronoCell: 75` | `3600` | `deepTimeEngineering`, `deepTimeArchive: 1` |

### Achievements (`12 → 15`) & Cosmetics (`8` Crests, `6` Themes)
- **Achievements (3 new):**
  - `chronologyAge`: Advance into `Era IX · Chronology Age`.
  - `deepTimeArchivist`: Construct a `Deep-Time Archive` (`buildings: { deepTimeArchive: 1 }`).
  - `epochLeaper`: Perform at least 1 controlled Epoch Leap (`minEpochLeaps: 1`).
- **Crest (`chronoKeeper`):** `⌛ Chrono-Keeper` — unlocked upon reaching `Era IX · Chronology Age`.
- **Theme (`chronos`):** `Deep-Time Violet` — unlocked upon reaching `Era IX` or owning `Chronicle Atelier`.

---

## 3. Exact Formulas & Engine Integration

### Chrono-Anchor Cross-Reset Carry-Over (`A10`)
- `CHRONO_ANCHOR_CARRY_OVER_SOFT_CAP = 0.25`.
- `CARRY_OVER_EXCLUDED_RESOURCES = ['stamina', 'faith']`.
- `getChronoAnchorCarryOverFraction(state)`: sums `owned * def.resetCarryOverFraction * getBuildingEffectMultiplier(state, buildingId)` across `CARRY_OVER_BUILDINGS` (`Chrono-Anchor`), soft-capped via `applySoftCap(raw, CHRONO_ANCHOR_CARRY_OVER_SOFT_CAP)`.
- `computeChronoAnchorCarryOver(state)`: multiplies each non-excluded `state.resources[id]` by `fraction`, rounded via `roundResource`, returning `{ fraction, resources, resourceCount }`.
- `createResetRunState(meta, carryOver = null)` adds `carryOver.resources` after applying head-start Epoch Perks and clamps all finite resources to post-reset caps.
- `tryResetTimeline` captures `carryOver` before resetting and passes it into `createResetRunState`; `tryStartChallenge` and `tryAbandonChallenge` never pass carry-over.

### Epoch Leaps (`EPOCH_LEAP`)
- `EPOCH_LEAP_COST_RATIO = 1.15`, `EPOCH_LEAP_MAX_SCALING_STEPS = 40`.
- `getEpochLeapCost(state, leapId)`: scales `baseCost` by `Math.ceil(base * Math.pow(1.15, Math.min(leapsPerformed, 40)))`.
- `getEpochLeapCooldownTicks(state, leapId)`: applies `LEAP_COOLDOWN_UPGRADES` (`Resonance Coils`), `Math.max(1, Math.round(baseCooldown * Math.max(0.2, 1 - totalReduction)))`.
- `tryEpochLeap`: manual-only (`source === 'player'`), verifies unlock/cooldown/affordability, deducts cost, increments `state.chronology.leapsPerformed` & `state.meta.stats.totalEpochLeaps`, runs `fastForward(next, leap.leapTicks, isAutoplayDisabled(next) ? null : autoplay)`, copies the result back into `next`, sets `leapCooldownUntilTick = next.tick + 1 + cooldownTicks`, latches achievements, and emits `EPOCH_LEAPED`.

### Toggleable Priority & Cap Continuity
- `chronoForge` (`togglePriority: 9`, `autoplayInputCapFraction: 0.5`) sits below `antimatterContainment` (`11`) and `reactor` (`15`), ensuring base power, Uranium supply, and Antimatter generation take priority before Chrono Cell synthesis.
- `hasActiveToggleableConsumer` already tracks `antimatter` and `helion` consumers dynamically via `TOGGLEABLE_CONSUMERS_BY_RESOURCE`, keeping `Antimatter Containment` active when `Chrono-Forge` is running.

---

## 4. UI, Storage & PWA Maintenance

- `src/runtime/storage.js`: Adds `'chronology'` to `WORKSPACE_TAB_IDS` and `'chronoFacilities'`, `'epochLeaps'`, `'deepTimeArchive'` to `COLLAPSIBLE_SECTION_IDS`; sanitizes `state.chronology` (`leapsPerformed`, `leapCooldownUntilTick`) and `state.meta.stats.totalEpochLeaps`.
- `src/ui/views/chronology-view.js`: Renders `Temporal Infrastructure`, `Epoch Leaps`, and `Deep-Time Archive` sections in the single-page stack alongside `QUICK_NAV_ITEMS` entry `'chronology'`.
- `src/ui/views/legacy-view.js`: Adds `.legacy-carryover-note` reset carry-over preview and `Epoch Leaps` lifetime stat pill.
- `src/ui/dom.js`: Formats `resetCarryOverFraction` on building tooltips/cards.
- `src/ui/activity-log.js`: Formats `EPOCH_LEAPED` (non-coalescing) and carry-over suffix on `TIMELINE_RESET`.
- `src/styles/main.css`: Adds Chronology & Epoch Leap card styles and `[data-chronicle-theme="chronos"]` palette.
- `sw.js`: Precaches `./src/ui/views/chronology-view.js` and bumps `CACHE_VERSION = 'v13'`.
