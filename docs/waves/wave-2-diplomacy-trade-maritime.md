# Wave 2 Design Spec — Diplomacy, Trade & Maritime Age (`Era V`)

> **Status:** Design specification for Wave 2 implementation.
> **Prerequisites:** `A5` (Diplomacy & Trade State Slice).

---

## 1. Overview & Theme

Wave 2 expands `chronociv` beyond a self-contained settlement (`Era V`) into external diplomacy, maritime commerce, `Titanium` acquisition, and `Blueprint`-driven engineering:

1. **Resources (`24 → 28`):** Adds `Titanium` (`titanium`), `Blueprint` (`blueprint`), and two trade-exclusive luxury goods (`Spices`, `Silk`) expanding the morale luxury pool.
2. **Maritime Fleet (`20 → 22` Buildings):** Introduces `Harbor` (coastal storage + ship berth capacity) and `Trade Ship` (capacity-bounded fleet unit boosting Harbor storage and scaling trade yields).
3. **Technologies (`15 → 18`) & Era V Gate:** Adds `Civil Service`, `Navigation`, and `Cartography`, and allows `Era V · Civic Enlightenment` to unlock via either `Theology` or `Navigation`.
4. **Workshop Upgrades (`23 → 27`) & Recipe (`11 → 12`):** Adds `Merchant Guilds`, `Cargo Holds`, `Titanium Tools`, `Alloyed Axes`, and `Blueprint` drafting (`craftBlueprint`).
5. **Original Neighboring Polities (`5` Polities):** *Riverland Agrarians*, *Mountain Clans*, *Caravan Confederacy*, *Scholar-Republic*, and *Maritime League*, each with deterministic envoy discovery, standing tiers, Embassies, and ship-scaled deterministic trade yields.
6. **Trade & Maritime UI Domain:** Adds a `Trade` domain section (`Harbors & Fleet` and `Diplomacy & Trade`) to the single-page workspace and sticky quick-nav bar, plus activity log and offline summary integration.

---

## 2. Registry Entries & Unlock Graph

### Constants
- `TRADE_LUXURY_AUTO_TARGET = 50`
- `TECH_COST_DISCOUNT_SOFT_CAP = 0.25`
- `EMBASSY_YIELD_BONUS_PER_LEVEL = 0.1`
- `TRADE_SHIP_BASE_YIELD_BONUS = 0.05`
- `STANDING_TIERS`: `0: Contact`, `1: Cordial`, `3: Partner`, `6: Allied`, `10: Chartered`.

### Resources (`24 → 28`)
| ID | Name | Base Cap | Decimals | Requires | Notes |
|---|---|---|---|---|---|
| `titanium` | Titanium | `25` | `2` | `technologies: ['navigation']` | Imported via Mountain Clans & Maritime League; expanded by Harbors. |
| `blueprint` | Blueprint | `null` | `2` | `—` | `hiddenWhenEmpty: true`, `crafted: true`; drafted or traded. |
| `spices` | Spices | `null` | `2` | `—` | `luxury: true`, `+10% Morale`, `0.008/settler/s` upkeep, `hiddenWhenEmpty: true`. |
| `silk` | Silk | `null` | `2` | `—` | `luxury: true`, `+10% Morale`, `0.006/settler/s` upkeep, `hiddenWhenEmpty: true`. |

### Buildings (`20 → 22`)
| ID | Name | Domain | Base Cost | Ratio | Effects | Requires |
|---|---|---|---|---|---|---|
| `harbor` | Harbor | `trade` | `wood: 400, minerals: 400, scaffold: 5, plate: 15` | `1.15` | `+350 Wood, +400 Minerals, +80 Iron, +60 Coal, +50 Titanium` caps; `3` Ship capacity | `technologies: ['navigation']` |
| `tradeShip` | Trade Ship | `trade` | `scaffold: 8, plate: 20, gold: 10` | `1.12` | `capacityFrom: { building: 'harbor', perBuilding: 3 }`; `+5%` Harbor storage & `+5%` Trade yields | `technologies: ['navigation']`, `buildings: { harbor: 1 }` |

### Crafting Recipes (`11 → 12`)
| ID | Name | Inputs | Outputs | Requires |
|---|---|---|---|---|
| `craftBlueprint` | Blueprint | `compendium: 10, science: 2500` | `blueprint: 1` | `buildings: { workshop: 1 }`, `technologies: ['navigation']` |

### Technologies (`15 → 18`)
| ID | Name | Cost | Requires | Unlocks / Effects |
|---|---|---|---|---|
| `civilService` | Civil Service | `science: 2000, culture: 300, parchment: 20` | `currency`, `philosophy` | Unlocks `Merchant Guilds`, `Caravan Confederacy`, `Scholar-Republic` |
| `navigation` | Navigation | `science: 3000, culture: 350, manuscript: 20` | `engineering`, `currency` | Unlocks `Harbor`, `Trade Ship`, `Titanium`, `Blueprint`, `Maritime League`, Era V |
| `cartography` | Cartography | `science: 4500, blueprint: 5, gold: 40` | `navigation`, `civilService` | `+20%` Trade yields; unlocks `Cargo Holds`, `Titanium Tools`, `Alloyed Axes` |

### Workshop Upgrades (`23 → 27`)
| ID | Name | Cost | Effect | Requires |
|---|---|---|---|---|
| `merchantGuilds` | Merchant Guilds | `gold: 40, manuscript: 15, science: 2200` | Tradeposts grant `+4%` Trade yields each | `workshop: 1, tradepost: 1`, `civilService` |
| `cargoHolds` | Cargo Holds | `beam: 60, plate: 40, blueprint: 3, science: 3600` | `+2` Ship capacity per Harbor · `+3%` Harbor storage per Trade Ship | `workshop: 1, harbor: 1`, `cartography` |
| `titaniumTools` | Titanium Tools | `titanium: 25, steel: 30, blueprint: 5, science: 4200` | `+50%` Miner output · Smelters `+0.02 Iron/s` | `workshop: 1`, `cartography` |
| `alloyedAxes` | Alloyed Axes | `titanium: 40, gear: 10, blueprint: 8, science: 4800` | `+60%` Woodcutter output · `+25%` Lumber Mill effectiveness | `workshop: 1`, `cartography`, `steelAxe` |

### Neighboring Polities (`POLITIES`, 5)
| ID | Name | Priority | Requires | Discovery Cost | Embassy Base (×Ratio) | Trade Cost | Base Trade Yields (+1st Embassy Bonus) | Ship Scale |
|---|---|---|---|---|---|---|---|---|
| `riverlandAgrarians` | Riverland Agrarians | `1` | `currency`, `tradepost: 1` | `gold: 10, food: 500` | `culture: 100, gold: 15, wood: 250` (`1.3×`) | `gold: 10, food: 600` | `wood: 200, spices: 15` (`+6 Spices`) | `1×` |
| `mountainClans` | Mountain Clans | `2` | `currency`, `tradepost: 1` | `gold: 15, wood: 300` | `culture: 120, gold: 20, minerals: 300` (`1.3×`) | `gold: 15, wood: 350` | `minerals: 450, iron: 40, coal: 15, titanium: 0.5` (`+1 Titanium`) | `1×` |
| `caravanConfederacy` | Caravan Confederacy | `5` | `civilService`, `tradepost: 1` | `gold: 25, ivory: 60` | `culture: 180, gold: 30, parchment: 10` (`1.35×`) | `ivory: 100` | `gold: 12, spices: 18, silk: 10` (`+4 Gold, +6 Silk`) | `1×` |
| `scholarRepublic` | Scholar-Republic | `3` | `civilService`, `tradepost: 1, academy: 1` | `gold: 30, science: 1200, manuscript: 5` | `culture: 250, gold: 35, manuscript: 8` (`1.35×`) | `gold: 20, culture: 250, manuscript: 5` | `science: 500, blueprint: 0.75` (`+0.75 Blueprint`; `-2%` Tech Science/Embassy) | `1×` |
| `maritimeLeague` | Maritime League | `4` | `navigation`, `harbor: 1` | `gold: 40, scaffold: 5, plate: 10` | `culture: 300, gold: 45, iron: 120` (`1.35×`) | `gold: 25, iron: 40, coal: 20` | `titanium: 6, blueprint: 0.5` (`+3 Titanium, +0.5 Blueprint`) | `2×` |

---

## 3. Exact Formulas & Mechanics

### Diplomacy State Slice (`state.diplomacy`)
```js
diplomacy: {
  polities: {
    [polityId]: { discovered: false, embassies: 0, trades: 0 },
  },
}
```
- `DISCOVER_POLITY`: requires `!discovered`, `isPolityUnlocked`, and `discoveryCost` affordable.
- `BUILD_EMBASSY`: requires `discovered` and `getEmbassyCost(polityId, embassies)` affordable (`Math.ceil(base * Math.pow(ratio, embassies))`).
- `TRADE_POLITY`: requires `discovered`, `hasTradeOutputRoom`, and `tradeCost` affordable; supports bulk `count`.

### Trade Yield & Tech Discount Scaling
- `tradeYieldMultiplier(state, polityId)`:
  `1 + embassies * 0.10 + tradeShips * 0.05 * shipYieldScale + (cartography ? 0.20 : 0) + (merchantGuilds ? tradepost * 0.04 : 0)`
- `getPolityTradeYields(state, polityId)`:
  `(baseYield + (embassies >= 1 ? embassyBonusYield : 0)) * tradeYieldMultiplier`
- `getTechCostDiscount(state)`:
  `min(0.25, sum(polity.embassies * polity.embassyTechDiscount))` applied to `science` cost (`Math.ceil(cost.science * (1 - discount))`).

### Harbor & Trade Ship Capacity
- `harborShipCapacityPerUnit = 3 + (cargoHolds ? 2 : 0)`
- `tradeShipLimit = buildings.harbor * harborShipCapacityPerUnit`
- `harborStorageMultiplier = 1 + upgrades + doctrines + buildings.tradeShip * (0.05 + (cargoHolds ? 0.03 : 0))`

---

## 4. Autoplay & Fast-Forward Integration

1. **Reserves & Capacity Safety:**
   - `getAutoplayRecipeInputReserves` and `getAutoplayUnlockReserves` reserve unlocked polity discovery costs, discovered polity next-embassy costs, and discounted tech costs, while skipping capacity-full `Trade Ship`s.
2. **Reserve-Safe, Demand-Gated Bulk Auto-Trading:**
   - Polities execute in descending `autoplayPriority` (`caravanConfederacy` → `maritimeLeague` → `scholarRepublic` → `mountainClans` → `riverlandAgrarians`) before `recipes`.
   - `hasAutoplayTradeNeed` trades only when at least one positive output is needed: finite-capped resource below cap, luxury (`spices`/`silk`) below `TRADE_LUXURY_AUTO_TARGET = 50`, or uncapped non-luxury below consumer `reserves`.
   - Shared-input priority guard (`HIGHER_PRIORITY_SHARED_INPUT_TRADES`) prevents lower-priority `gold`-consuming trades from starving higher-priority needed trades.
3. **Acyclic `REPEATABLE_TOPO_ORDER` & Fast-Forward Macro-Steps:**
   - `T:${polityId}` nodes are ordered alongside `E:` and `R:` in `REPEATABLE_TOPO_ORDER`.
   - `getTicksUntilNextEvent` wakes for `POLITIES` discovery/embassies, `TRADE` demand/luxury decay below `50`, and `RESOURCE_GATED_POLITY_SET`.
   - `computeMacroFlowContext` and `applyMacroStep` propagate `T:` trade flows and 4-luxury (`furs`, `ivory`, `spices`, `silk`) duty-cycle averaging smoothly.

---

## 5. UI Layout & Runtime/PWA Maintenance

- New view module: `src/ui/views/trade-view.js` (`maritime`, `diplomacy` sections).
- `WORKSPACE_TAB_IDS` adds `'trade'`; `COLLAPSIBLE_SECTION_IDS` adds `'maritime'` and `'diplomacy'`.
- `QUICK_NAV_ITEMS` inserts `{ id: 'trade', label: 'Trade', targetId: 'section-trade', collapsibleIds: ['maritime', 'diplomacy'], isDomain: true, lockedByDefault: true }` between `research` and `faith`.
- `PRECACHE_ASSETS` in `sw.js` adds `'./src/ui/views/trade-view.js'` and bumps `CACHE_VERSION = 'v8'`.
