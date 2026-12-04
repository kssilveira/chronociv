# Wave 3 Design Spec — Geology, Industrialization & Power Grid (`Era V–VI`)

> **Status:** Design specification for Wave 3 implementation.
> **Prerequisites:** `A6` (Energy Supply/Demand Flow System + Brownout-Safe Autoplay).

---

## 1. Overview & Theme

Wave 3 expands `chronociv` into fossil-fuel geology, heavy industrial materials, luxury stabilization, machine automation, and an electrical Power Grid (`Era VI · Industrial Power`):

1. **Resources (`28 → 32`):** Adds `Oil` (`oil`), `Concrete` (`concrete`), `Alloy` (`alloy`), and `Kerosene` (`kerosene`).
2. **Industrial Facilities (`22 → 30` Buildings):** Introduces 8 `domain: 'industry'` buildings — `Quarry`, `Mint` (toggleable luxury stabilizer), `Oil Well`, `Steamworks` (toggleable coal power + global production boost), `Calciner` (toggleable power-consuming oil+mineral smelter for Iron & Titanium), `Magneto` (toggleable oil power + global production boost), `Factory` (power-consuming craft & research hub), and `Biolab` (power-consuming food/oil synergy).
3. **Crafting Recipes (`12 → 15`):** Adds `Alloy` (`craftAlloy`), `Concrete` (`craftConcrete`), and `Kerosene` (`craftKerosene`).
4. **Job (`6 → 7`):** Adds `Geologist` (`geologist`) excavating `Coal` and `Gold`.
5. **Technologies (`18 → 23`) & Era VI Gate:** Adds `Chemistry`, `Electricity`, `Metallurgy`, `Industrialization`, and `Combustion`, unlocking `Era VI · Industrial Power` via `Electricity` or `Industrialization`.
6. **Workshop Upgrades (`27 → 32`):** Adds `Pneumatic Drills`, `Rotary Kilns`, `Bessemer Process`, `Concrete Foundations`, and `Pumpjack`.
7. **Power Grid (`A6`):** Piecewise-constant `supply`, `demand`, `net`, and `efficiency` (`BROWNOUT_MIN_EFFICIENCY = 0.25`) scaling power-consuming facilities, with brownout-safe `wouldBuildingCauseBrownout` and fuel-preserving toggleable management in `autoplay.js`.

---

## 2. Registry Entries & Unlock Graph

### Constants
- `BROWNOUT_MIN_EFFICIENCY = 0.25`
- `smelter.togglePriority = 40`

### Resources (`28 → 32`)
| ID | Name | Base Cap | Decimals | Requires | Notes |
|---|---|---|---|---|---|
| `oil` | Oil | `150` | `2` | `technologies: ['chemistry']` | Extracted by Oil Wells & Biolabs; expanded by Oil Wells. |
| `concrete` | Concrete | `null` | `2` | `—` | `hiddenWhenEmpty: true`, `crafted: true`. |
| `alloy` | Alloy | `null` | `2` | `—` | `hiddenWhenEmpty: true`, `crafted: true`. |
| `kerosene` | Kerosene | `null` | `2` | `—` | `hiddenWhenEmpty: true`, `crafted: true`. |

### Buildings (`22 → 30`, `domain: 'industry'`)
| ID | Name | Base Cost | Ratio | Effects / Upkeep | Power | Toggle Priority / CapFrac | Requires |
|---|---|---|---|---|---|---|---|
| `quarry` | Quarry | `slab: 40, scaffold: 15, steel: 15` | `1.15` | `+0.35 Minerals/s, +0.06 Coal/s`; `+15% Minerals`; `+300 Minerals, +80 Coal` caps | `—` | `—` | `chemistry` |
| `mint` | Mint | `minerals: 1200, plate: 40, gold: 25` | `1.18` | `-0.004 Gold/s, -0.3 Stamina/s → +0.35 Furs/s, +0.12 Ivory/s` | `—` | `10` / `0.50` | `chemistry`, `tradepost: 1` |
| `oilWell` | Oil Well | `steel: 25, gear: 8, scaffold: 10` | `1.15` | `+0.08 Oil/s`; `+150 Oil` cap | `—` | `—` | `chemistry` |
| `steamworks` | Steamworks | `steel: 35, gear: 12, blueprint: 3` | `1.20` | `-0.08 Coal/s`; `+2% Global production` | `+2 W` | `30` / `0.75` | `electricity` |
| `calciner` | Calciner | `steel: 45, titanium: 15, blueprint: 5, oil: 50` | `1.18` | `-0.8 Minerals/s, -0.04 Oil/s → +0.15 Iron/s, +0.015 Titanium/s` | `-1 W` | `20` / `0.60` | `metallurgy`, `oilWell: 1` |
| `magneto` | Magneto | `alloy: 10, gear: 20, blueprint: 8` | `1.20` | `-0.05 Oil/s`; `+5% Global production` | `+5 W` | `25` / `0.65` | `electricity`, `metallurgy`, `oilWell: 1` |
| `factory` | Factory | `concrete: 20, alloy: 12, blueprint: 10` | `1.20` | `+15% Craft output`; `+5% Science` | `-2 W` | `—` | `industrialization` |
| `biolab` | Biolab | `concrete: 15, slab: 50, blueprint: 8, science: 3000` | `1.18` | `+0.04 Oil/s`; `+10% Food`; `+300 Science` cap | `-1 W` | `—` | `combustion` |

### Crafting Recipes (`12 → 15`)
| ID | Name | Inputs | Outputs | Priority | Requires |
|---|---|---|---|---|---|
| `craftAlloy` | Alloy | `steel: 15, titanium: 10` | `alloy: 1` | `1` | `workshop: 1`, `metallurgy` |
| `craftConcrete` | Concrete | `slab: 20, steel: 5` | `concrete: 1` | `0` | `workshop: 1`, `industrialization` |
| `craftKerosene` | Kerosene | `oil: 150` | `kerosene: 1` | `0` | `workshop: 1`, `combustion` |

### Job (`6 → 7`)
| ID | Name | Production/s | Requires |
|---|---|---|---|
| `geologist` | Geologist | `coal: 0.15, gold: 0.015` | `chemistry` |

### Technologies (`18 → 23`) & Era VI
| ID | Name | Cost | Requires | Unlocks / Effects |
|---|---|---|---|---|
| `chemistry` | Chemistry | `science: 5000, blueprint: 5, coal: 60` | `cartography`, `machinery` | Unlocks `Oil`, `Geologist`, `Quarry`, `Mint`, `Oil Well` |
| `electricity` | Electricity | `science: 6500, blueprint: 8, steel: 30, gear: 10` | `chemistry` | Unlocks Power Grid, `Steamworks`, Era VI |
| `metallurgy` | Metallurgy | `science: 7500, blueprint: 10, titanium: 30, coal: 80` | `chemistry` | Unlocks `Calciner`, `Alloy`, `Magneto`, `Rotary Kilns`, `Bessemer Process`, `Pneumatic Drills` |
| `industrialization` | Industrialization | `science: 9000, blueprint: 12, alloy: 5, oil: 100` | `electricity`, `metallurgy` | Unlocks `Concrete`, `Factory`, `Concrete Foundations`, Era VI |
| `combustion` | Combustion | `science: 11000, blueprint: 15, concrete: 8, oil: 200` | `industrialization` | Unlocks `Kerosene`, `Biolab`, `Pumpjack` |

- `era6`: `Era VI · Industrial Power` (`requires: { any: [{ technologies: ['electricity'] }, { technologies: ['industrialization'] }] }`).

### Workshop Upgrades (`27 → 32`)
| ID | Name | Cost | Effect | Requires |
|---|---|---|---|---|
| `pneumaticDrills` | Pneumatic Drills | `alloy: 6, gear: 15, blueprint: 6, science: 6000` | `+50%` Geologist & `+40%` Miner output · Quarries `+0.04 Coal/s` | `workshop: 1, quarry: 1`, `metallurgy` |
| `rotaryKilns` | Rotary Kilns | `alloy: 8, titanium: 40, oil: 150, science: 7000` | Calciners `+0.10 Iron/s` & `+0.015 Titanium/s` | `workshop: 1, calciner: 1`, `metallurgy` |
| `bessemerProcess` | Bessemer Process | `alloy: 10, steel: 50, blueprint: 8, science: 8000` | `Steel` costs `25%` less · `Steamworks` `+1 W` Power | `workshop: 1`, `metallurgy`, `electricity` |
| `concreteFoundations` | Concrete Foundations | `concrete: 10, slab: 60, blueprint: 8, science: 8500` | `+50%` Barn, Warehouse, Harbor & Oil Well storage | `workshop: 1`, `industrialization` |
| `pumpjack` | Pumpjack | `kerosene: 5, alloy: 12, gear: 20, science: 10000` | Oil Wells `+0.08 Oil/s` · `Magnetos` `+2 W` Power | `workshop: 1, oilWell: 1`, `combustion` |

---

## 3. Exact Formulas & Power Grid (`A6`)

### Power Grid (`getEnergyContext(state)`)
- `supply = sum(units * getBuildingEnergyProduction(state, id))` over `ENERGY_BUILDINGS`.
- `demand = sum(units * getBuildingEnergyConsumption(state, id))` over `ENERGY_BUILDINGS` (using active count for toggleables, owned count for passive facilities).
- `net = roundResource(supply - demand)`
- `brownout = demand > 0 && supply < demand - EPSILON`
- `ratio = demand <= 0 ? 1 : roundResource(supply / demand)`
- `efficiency = brownout ? roundResource(clamp(supply / demand, BROWNOUT_MIN_EFFICIENCY, 1)) : 1`
- `unlocked = state.technologies.electricity || state.technologies.metallurgy || supply > 0 || demand > 0`

### Global Production Bonus & Brownout Scaling
- `getGlobalBuildingProductionBonus(state)` sums `units * def.globalProductionBonus * getBuildingEffectMultiplier(state, id)` across `GLOBAL_PROD_BUILDINGS` (`Steamworks`, `Magneto`) and adds into `getResourceMultipliers` `baseMult`.
- Any building with `(energyConsumption ?? 0) > 0` scales its outputs/multipliers (`Factory` craft bonus & science multiplier, `Biolab` oil/s & food multiplier, `Calciner` iron & titanium outputs) by `energy.efficiency` while keeping converter input consumption unscaled.
- Power generators and global-bonus toggleables (`Steamworks`, `Magneto`) always pass `hasBuildingOutputRoom() -> true` so they never stall on full resource storage.

### Autoplay Safety & Priority Order
- `TOGGLEABLE_BUILDING_IDS` sorts descending by `togglePriority`: `smelter (40) → steamworks (30) → magneto (25) → calciner (20) → mint (10)`.
- `computeAutoplayActiveBuildingTargets` reserves fuel margins via `autoplayInputCapFraction` (`0.75` Steamworks, `0.65` Magneto, `0.60` Calciner, `0.50` Mint), allows power generators to ramp up to cover non-toggleable demand deficit if fuel supports it, and caps power-consuming toggleables (`Calciner`) to available `runningEnergyNet`.
- `wouldBuildingCauseBrownout(state, buildingId, autoplay, derived)` prevents auto-buying non-toggleable `energyConsumption > 0` buildings (`Factory`, `Biolab`) if post-rebalance `afterEnergy.net < -EPSILON && afterEnergy.net < beforeEnergy.net - EPSILON`.

---

## 4. Fast-Forward Integration

- `step-cache.js` caches `energy` and `brownoutBlocked` structurally.
- `actions.js` recomputes `energy` and `multipliers` immediately on any tick where `resolveStarvingBuildings` starves an active building, and ignores zero-output toggleables (`Steamworks`, `Magneto`) in `canReuseToggleableRates`.
- `fast-forward.js` includes `wouldBuildingCauseBrownout` in event/macro limits and propagates `Mint` continuous luxury production (`luxuryGrossProdByLux`) in `computeMacroFlowContext` and `applyMacroStep` so luxury duty-cycle averaging remains accurate.

---

## 5. UI Layout & Runtime/PWA Maintenance

- `src/ui/views/industry-view.js`: Adds collapsible `'facilities'` section (`Industrial Facilities`) above `Crafting` and `Upgrades`, including `.power-grid-summary` and cards for `INDUSTRY_BUILDING_IDS`.
- `src/ui/render.js`: Updates `QUICK_NAV_ITEMS` `industry.collapsibleIds` to `['facilities', 'crafting', 'upgrades']`, adds `.power-grid-pill` inside `timelineClock`, and passes `energy` inside `frameDerived`.
- `src/runtime/storage.js`: Adds `'facilities'` to `COLLAPSIBLE_SECTION_IDS`.
- `sw.js`: Bumps `CACHE_VERSION = 'v9'`.
