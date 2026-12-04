# Wave 5 Design Spec — Spacefaring & Off-World Colonies (`Era VII–VIII`)

> **Status:** Design specification for Wave 5 implementation.
> **Prerequisites:** `A8` (Multi-Zone / Space Missions & Space Buildings Registry + Space UI View).

---

## 1. Overview & Theme

Wave 5 expands the civilization beyond Earth's atmosphere (`Era VII · Atomic Age` → `Era VIII · Spacefaring Age`), introducing orbital rocketry, celestial mission gates, multi-zone off-world colonies, global cryogenic storage scaling, and antimatter synthesis:

1. **Resources (`34 → 37`):** Adds `Helion` (`helion`, lunar fusion isotope), `Exotic Isotope` (`exoticIsotope`, asteroid-belt/outer-giant heavy isotope), and `Antimatter` (`antimatter`, synthesized in Deep Space containment).
2. **Space Zones (`5`) & Space Missions (`4`):** Introduces `SPACE_ZONES` (`Launch Complex`, `Low Orbit`, `Lunar Surface`, `Red Planet & Belt`, `Outer Giants & Deep Space`) and 4 one-time `SPACE_MISSIONS` (`Orbital Survey`, `Lunar Landing`, `Red Planet & Belt Expedition`, `Outer Giants Survey`).
3. **Buildings (`34 → 46`):** Adds 12 `domain: 'space'` structures across the 5 zones (`Spaceport`, `Satellite`, `Orbital Station`, `Lunar Outpost`, `Cryo Storage`, `Dust Extractor`, `Belt Harvester`, `Orbital Refinery`, `Gas Skimmer`, `Solar Array`, `Antimatter Containment`, `Deep-Space Beacon`), including 2 toggleable grid-powered converters (`Orbital Refinery`, `Antimatter Containment`).
4. **Technologies (`29 → 33`) & Era VIII Gate:** Adds `Rocketry`, `Orbital Engineering`, `Deep-Space Propulsion`, and `Exotic Physics`, unlocking `Era VIII · Spacefaring Age` via `Orbital Survey` (`lowOrbitMission`) or `Orbital Engineering`.
5. **Workshop Upgrades (`37 → 42`):** Adds `Orbital Assembly`, `Cryo Insulation`, `Fusion Thrusters`, `Orbital Photovoltaics`, and `Magnetic Bottles`.

---

## 2. Registry Entries & Unlock Graph

### Resources (`34 → 37`)
| ID | Name | Base Cap | Decimals | Requires | Notes |
|---|---|---|---|---|---|
| `helion` | Helion | `50` | `2` | `missions: ['lunarMission']` | Light fusion fuel mined on the Lunar Surface and refined off-world. |
| `exoticIsotope` | Exotic Isotope | `null` | `2` | `missions: ['redPlanetMission']` | Dense heavy isotope extracted from Belt Harvesters and Gas Skimmers. |
| `antimatter` | Antimatter | `25` | `2` | `technologies: ['exoticPhysics'], missions: ['outerGiantsMission']` | Contained high-energy matter synthesized from Uranium in Deep Space. |

### Space Zones (`SPACE_ZONES`)
| ID | Name | Section ID | Requires |
|---|---|---|---|
| `ground` | Launch Complex | `spaceGround` | `technologies: ['rocketry']` |
| `lowOrbit` | Low Orbit | `spaceLowOrbit` | `missions: ['lowOrbitMission']` |
| `lunarSurface` | Lunar Surface | `spaceLunar` | `missions: ['lunarMission']` |
| `redPlanetBelt` | Red Planet & Belt | `spaceRedPlanet` | `missions: ['redPlanetMission']` |
| `deepSpace` | Outer Giants & Deep Space | `spaceDeepSpace` | `missions: ['outerGiantsMission']` |

### Space Missions (`SPACE_MISSIONS`)
| ID | Name | Zone | Base Cost | Effect | Requires |
|---|---|---|---|---|---|
| `lowOrbitMission` | Orbital Survey | `lowOrbit` | `kerosene: 20, starchart: 100, alloy: 25, science: 36000` | Unlocks Low Orbit (`Satellite`, `Orbital Station`) & Era VIII | `rocketry`, `spaceport: 1` |
| `lunarMission` | Lunar Landing | `lunarSurface` | `kerosene: 40, starchart: 180, alloy: 40, concrete: 35, science: 50000` | Unlocks Lunar Surface (`Helion`, `Lunar Outpost`, `Cryo Storage`) | `orbitalEngineering`, `lowOrbitMission` |
| `redPlanetMission` | Red Planet & Belt Expedition | `redPlanetBelt` | `kerosene: 75, starchart: 300, alloy: 60, helion: 40, science: 72000` | Unlocks Red Planet & Belt (`Exotic Isotope`, `Dust Extractor`, `Belt Harvester`, `Orbital Refinery`) | `deepSpacePropulsion`, `lunarMission` |
| `outerGiantsMission` | Outer Giants Survey | `deepSpace` | `kerosene: 110, starchart: 450, alloy: 85, helion: 75, exoticIsotope: 25, science: 88000` | Unlocks Outer Giants & Deep Space (`Gas Skimmer`, `Solar Array`, `Exotic Physics`) | `deepSpacePropulsion`, `redPlanetMission` |

### Space Buildings (`34 → 46`, `domain: 'space'`)
| ID | Name | Zone | Base Cost | Ratio | Effects / Upkeep | Power | Toggle Priority / CapFrac | Requires |
|---|---|---|---|---|---|---|---|---|
| `spaceport` | Spaceport | `ground` | `concrete: 40, alloy: 25, kerosene: 15, titanium: 120` | `1.35` | `-5%` Launch Kerosene & Star Chart costs (soft-capped at `50%`); `+250 Oil, +4000 Science, +100 Titanium` caps | `—` | `—` | `rocketry` |
| `satellite` | Satellite | `lowOrbit` | `alloy: 15, kerosene: 8, starchart: 40, titanium: 80` | `1.28` | `+0.12 Star Chart/s, +2.5 Science/s`; `+8% Science`; `+1500 Science` cap | `-1 W` | `—` | `lowOrbitMission` |
| `orbitalStation` | Orbital Station | `lowOrbit` | `alloy: 35, concrete: 30, kerosene: 20, starchart: 90, titanium: 140` | `1.35` | `+2 Settlers`; `+12% Science`; `+3500 Science, +100 Stamina` caps | `-2 W` | `—` | `lowOrbitMission` |
| `lunarOutpost` | Lunar Outpost | `lunarSurface` | `alloy: 45, concrete: 40, kerosene: 30, starchart: 120, uranium: 35` | `1.32` | `+0.05 Helion/s`; `+25 Helion` cap | `-2 W` | `—` | `lunarMission` |
| `cryoStorage` | Cryo Storage | `lunarSurface` | `alloy: 40, concrete: 50, kerosene: 25, helion: 20, titanium: 150` | `1.55` | `+5%` Global finite storage; `+50 Helion, +200 Titanium, +300 Oil, +50 Uranium` caps | `—` | `—` | `lunarMission` |
| `dustExtractor` | Dust Extractor | `redPlanetBelt` | `alloy: 50, concrete: 45, kerosene: 35, helion: 25, iron: 500` | `1.32` | `+1.5 Minerals/s, +0.4 Iron/s, +0.06 Titanium/s`; `+1500 Minerals, +400 Iron, +250 Titanium` caps | `-2 W` | `—` | `redPlanetMission` |
| `beltHarvester` | Belt Harvester | `redPlanetBelt` | `alloy: 65, kerosene: 45, starchart: 160, helion: 35, titanium: 220` | `1.35` | `+0.03 Exotic Isotope/s, +0.08 Titanium/s, +0.25 Coal/s`; `+300 Titanium, +300 Coal` caps | `-3 W` | `—` | `redPlanetMission` |
| `orbitalRefinery` | Orbital Refinery | `redPlanetBelt` | `alloy: 75, concrete: 50, kerosene: 50, helion: 40, oil: 400` | `1.35` | `-0.10 Oil/s, -0.03 Titanium/s → +0.06 Helion/s, +0.02 Alloy/s, +0.015 Kerosene/s`; `+40 Helion, +250 Oil` caps | `-2 W` | `12` / `0.55` | `redPlanetMission` |
| `gasSkimmer` | Gas Skimmer | `deepSpace` | `alloy: 80, kerosene: 60, starchart: 220, helion: 45, exoticIsotope: 15, oil: 500` | `1.35` | `+0.45 Oil/s, +0.08 Helion/s, +0.025 Exotic Isotope/s`; `+600 Oil, +50 Helion` caps | `-3 W` | `—` | `outerGiantsMission` |
| `solarArray` | Solar Array | `deepSpace` | `alloy: 70, concrete: 40, kerosene: 45, starchart: 180, titanium: 260` | `1.35` | `+18 W Power`; `+6% Global production` | `+18 W` | `—` | `outerGiantsMission` |
| `antimatterContainment` | Antimatter Containment | `deepSpace` | `alloy: 110, concrete: 80, helion: 70, exoticIsotope: 35, uranium: 90` | `1.40` | `-0.01 Uranium/s → +0.015 Antimatter/s`; `+25 Antimatter, +4000 Science` caps | `-5 W` | `11` / `0.50` | `exoticPhysics`, `outerGiantsMission` |
| `deepSpaceBeacon` | Deep-Space Beacon | `deepSpace` | `alloy: 140, helion: 90, exoticIsotope: 50, antimatter: 20, starchart: 350` | `1.45` | `+0.35 Star Chart/s, +8 Science/s`; `+12% Global production`; `+8000 Science, +15 Antimatter` caps | `-6 W` | `—` | `exoticPhysics`, `outerGiantsMission` |

### Technologies (`29 → 33`) & Era VIII
| ID | Name | Cost | Effects | Requires |
|---|---|---|---|---|
| `rocketry` | Rocketry | `science: 34000, blueprint: 35, alloy: 30, kerosene: 25, starchart: 90` | Unlocks `Spaceport` & `Orbital Survey` | `robotics`, `particlePhysics` |
| `orbitalEngineering` | Orbital Engineering | `science: 46000, blueprint: 45, alloy: 45, kerosene: 40, starchart: 160` | `+15% Science`; Unlocks `Lunar Landing`, `Orbital Assembly`, Era VIII | `rocketry`, `lowOrbitMission` |
| `deepSpacePropulsion` | Deep-Space Propulsion | `science: 65000, blueprint: 60, alloy: 60, kerosene: 60, helion: 45, starchart: 260` | Unlocks `Red Planet & Belt Expedition`, `Outer Giants Survey` | `orbitalEngineering`, `lunarMission` |
| `exoticPhysics` | Exotic Physics | `science: 95000, blueprint: 80, helion: 90, exoticIsotope: 40, uranium: 80, starchart: 400` | `+25% Science`; Unlocks `Antimatter`, `Antimatter Containment`, `Deep-Space Beacon`, `Magnetic Bottles` | `deepSpacePropulsion`, `outerGiantsMission` |

- `era8`: `Era VIII · Spacefaring Age` (`requires: { any: [{ missions: ['lowOrbitMission'] }, { technologies: ['orbitalEngineering'] }] }`).

### Workshop Upgrades (`37 → 42`)
| ID | Name | Cost | Effect | Requires |
|---|---|---|---|---|
| `orbitalAssembly` | Orbital Assembly | `alloy: 40, kerosene: 30, starchart: 140, science: 48000` | `+30%` Satellite & Orbital Station effectiveness · Satellites `+0.08 Star Chart/s` | `workshop: 1, satellite: 1`, `orbitalEngineering` |
| `cryoInsulation` | Cryo Insulation | `helion: 30, alloy: 50, concrete: 50, science: 58000` | `+50%` Cryo Storage global & direct storage · Lunar Outposts `+0.04 Helion/s` | `workshop: 1, cryoStorage: 1`, `orbitalEngineering`, `lunarMission` |
| `fusionThrusters` | Fusion Thrusters | `helion: 55, kerosene: 60, alloy: 70, science: 76000` | `+60%` Spaceport launch discount · Dust Extractors `+0.06 Titanium/s` · Belt Harvesters `+0.02 Exotic Isotope/s` | `workshop: 1, beltHarvester: 1`, `deepSpacePropulsion`, `redPlanetMission` |
| `orbitalPhotovoltaics` | Orbital Photovoltaics | `exoticIsotope: 30, helion: 60, alloy: 85, science: 90000` | Solar Arrays `+6 W` Power & `+25%` production bonus · Gas Skimmers `+0.25 Oil/s` | `workshop: 1, solarArray: 1`, `deepSpacePropulsion`, `outerGiantsMission` |
| `magneticBottles` | Magnetic Bottles | `antimatter: 15, exoticIsotope: 45, helion: 80, science: 110000` | Antimatter Containments `+0.015 Antimatter/s` & `+50%` storage · `+25%` Deep-Space Beacon effectiveness | `workshop: 1, antimatterContainment: 1`, `exoticPhysics`, `outerGiantsMission` |

---

## 3. Exact Formulas & Engine Integration

### Launch Cost Reduction (`getLaunchCostReduction`, `getSpaceMissionCost`, `getBuildingCostMultiplier`)
- `LAUNCH_COST_REDUCTION_SOFT_CAP = 0.5`.
- `getLaunchCostReduction(state)` sums `owned * def.launchCostReduction * getBuildingEffectMultiplier(state, buildingId)` over `LAUNCH_DISCOUNT_BUILDINGS` (`Spaceport`), soft-capped via `applySoftCap(raw, LAUNCH_COST_REDUCTION_SOFT_CAP)`.
- `getSpaceMissionCost(state, missionId)` scales `kerosene` and `starchart` entries by `(1 - reduction)` using `Math.max(1, Math.ceil(amount * (1 - reduction)))`.
- `getBuildingCostMultiplier(state, buildingId, resourceId)` multiplies by `(1 - reduction)` when `def.domain === 'space' && def.zone !== 'ground'` and `(resourceId === 'kerosene' || resourceId === 'starchart')`.

### Global Storage Multiplier (`getGlobalStorageMultiplier`, `getResourceCaps`, `getBuildingMaxCount`)
- `getGlobalStorageMultiplier(state)` computes `1 + sum(owned * def.globalStorageBonus * getBuildingEffectMultiplier(state, buildingId))` over `GLOBAL_STORAGE_BUILDINGS` (`Cryo Storage`).
- `getResourceCaps(state)` and `getResourceCapBonusDetails(state, sourceResourceId, baseTargetCap)` apply `globalStorageMult` to all finite base + building storage caps prior to adding `CAP_BONUS_RESOURCES` (`Compendium`).
- `getBuildingMaxCount(state, buildingId, derived)` scales `selfBonus` by `globalStorageMult` and models `globalStorageBonus` growth per count when `(building.globalStorageBonus ?? 0) > 0` (`Cryo Storage`).

### Toggleable Priority & Uranium Protection (`step-cache.js` & `autoplay.js`)
- Toggleable priority order: `smelter (40) → steamworks (30) → magneto (25) → calciner (20) → accelerator (18) → reactor (15) → orbitalRefinery (12) → antimatterContainment (11) → mint (10)`.
- Keeping `orbitalRefinery` (`12`) and `antimatterContainment` (`11`) below `reactor` (`15`) protects Nuclear Reactor Uranium supply and base power generation.
- `step-cache.js` tracks `prevLaunchCostReduction` so Spaceport or `Fusion Thrusters` changes refresh off-world `buildingCosts` / `buildingCostEntries` immediately.

---

## 4. Fast-Forward Integration

- `RESOURCE_GATE_WAITERS` registers `RESOURCE_GATED_SPACE_MISSION_SET` (`outerGiantsMission` gated by `exoticIsotope`).
- `getTicksUntilNextEvent` and `getMacroStepLimitTicks` include pending unlocked `autoplay.spaceMissions` (`'structural'`).
- `createEmptyFastForwardSummary` includes `spaceMissions: []`, and `recordEventsInSummary` / `stepTicks` handle `SPACE_MISSION_COMPLETED` as structural events.

---

## 5. UI, Storage & PWA Maintenance

- `src/runtime/storage.js`: Adds `'space'` to `WORKSPACE_TAB_IDS` and `'spaceMissions'`, `'spaceGround'`, `'spaceLowOrbit'`, `'spaceLunar'`, `'spaceRedPlanet'`, `'spaceDeepSpace'` to `COLLAPSIBLE_SECTION_IDS`; sanitizes `state.space.missions` and `autoplay.spaceMissions`.
- `src/ui/views/space-view.js`: Renders `Space Missions` and 5 zone building groups in the single-page stack alongside `QUICK_NAV_ITEMS` entry `'space'`.
- `src/ui/dom.js`: Formats `launchCostReduction`, `globalStorageBonus`, and `requires.missions`.
- `src/ui/activity-log.js` & `src/ui/offline-banner.js`: Supports `SPACE_MISSION_COMPLETED` entries and `spaceMissions` offline chips.
- `sw.js`: Adds `'./src/ui/views/space-view.js'` to `PRECACHE_ASSETS` and bumps `CACHE_VERSION = 'v11'`.
