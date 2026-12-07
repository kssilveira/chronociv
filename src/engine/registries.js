import {
  ACHIEVEMENTS,
  BUILDINGS,
  CARRY_OVER_EXCLUDED_RESOURCES,
  CHALLENGES,
  CIVIC_AUTOPLAY_KEYS,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  DOCTRINES,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  ERAS,
  EXPEDITIONS,
  JOBS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SPACE_MISSIONS,
  SPACE_ZONES,
  TECHNOLOGIES,
  UPGRADES,
} from './definitions.js';

export function hasResourceRequirement(requires) {
  if (!requires) return false;
  if (requires.resources && Object.keys(requires.resources).length > 0) {
    return true;
  }
  if (Array.isArray(requires.any)) {
    return requires.any.some((branch) => hasResourceRequirement(branch));
  }
  return false;
}

export const RESOURCE_IDS = Object.freeze(Object.keys(RESOURCES));
export const RESOURCE_ENTRIES = Object.freeze(Object.entries(RESOURCES));
export const RESOURCE_COUNT = RESOURCE_IDS.length;
export const RESOURCE_INDEX = Object.freeze(
  Object.fromEntries(RESOURCE_IDS.map((id, idx) => [id, idx])),
);
export const RESOURCE_BASE_CAPS = new Float64Array(
  RESOURCE_ENTRIES.map(([, def]) =>
    def.baseCap === null || def.baseCap === undefined ? Infinity : def.baseCap,
  ),
);
export function compileRequires(requires) {
  if (!requires) return null;
  return {
    buildings: requires.buildings ? Object.entries(requires.buildings) : null,
    technologies: requires.technologies ?? null,
    upgrades: requires.upgrades ?? null,
    missions: requires.missions ?? null,
    resources: requires.resources ? Object.entries(requires.resources) : null,
    minDevotion: typeof requires.minDevotion === 'number' ? requires.minDevotion : null,
    any:
      Array.isArray(requires.any) && requires.any.length > 0
        ? requires.any.map((branch) => compileRequires(branch))
        : null,
  };
}
function compileRequiresMap(entries) {
  const map = {};
  for (let i = 0; i < entries.length; i += 1) {
    const [id, def] = entries[i];
    map[id] = compileRequires(def?.requires);
  }
  return Object.freeze(map);
}
export const LUXURY_RESOURCES = Object.freeze(
  Object.values(RESOURCES).filter((def) => def.luxury === true),
);
export const CAP_BONUS_RESOURCES = Object.freeze(
  Object.values(RESOURCES)
    .filter((def) => def.capBonus || (def.scienceCapBonusPerUnit ?? 0) > 0)
    .map((def) => ({
      id: def.id,
      def,
      targetResource: def.capBonus?.resource ?? 'science',
      perUnit: def.capBonus?.perUnit ?? def.scienceCapBonusPerUnit,
      maxRatio: def.capBonus?.maxRatio ?? 1,
    })),
);
export const CAP_BONUS_RESOURCE_ID_SET = new Set(CAP_BONUS_RESOURCES.map((entry) => entry.id));

export const BUILDING_IDS = Object.freeze(Object.keys(BUILDINGS));
export const BUILDING_ENTRIES = Object.freeze(Object.entries(BUILDINGS));
export const TOGGLEABLE_BUILDINGS = Object.freeze(
  Object.fromEntries(BUILDING_ENTRIES.filter(([, def]) => def.toggleable === true)),
);
export const TOGGLEABLE_BUILDING_IDS = Object.freeze(
  Object.keys(TOGGLEABLE_BUILDINGS).sort(
    (a, b) => (BUILDINGS[b].togglePriority ?? 0) - (BUILDINGS[a].togglePriority ?? 0),
  ),
);
export const ENERGY_OR_GLOBAL_TOGGLEABLE_SET = new Set(
  TOGGLEABLE_BUILDING_IDS.filter(
    (id) =>
      (BUILDINGS[id].energyProduction ?? 0) > 0 ||
      (BUILDINGS[id].energyConsumption ?? 0) > 0 ||
      (BUILDINGS[id].globalProductionBonus ?? 0) > 0,
  ),
);
export const ENERGY_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(
    ([, def]) => (def.energyProduction ?? 0) > 0 || (def.energyConsumption ?? 0) > 0,
  ),
);
export const ENERGY_BUILDING_SET = new Set(ENERGY_BUILDINGS.map(([id]) => id));
export const GLOBAL_PROD_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.globalProductionBonus ?? 0) > 0),
);
export const GLOBAL_STORAGE_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.globalStorageBonus ?? 0) > 0),
);
export const LAUNCH_DISCOUNT_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.launchCostReduction ?? 0) > 0),
);
export const CARRY_OVER_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.resetCarryOverFraction ?? 0) > 0),
);
export const CARRY_OVER_EXCLUDED_RESOURCE_SET = new Set(CARRY_OVER_EXCLUDED_RESOURCES);
export const CAPACITY_LIMITED_BUILDING_SET = new Set(
  BUILDING_ENTRIES.filter(([, def]) => Boolean(def.capacityFrom)).map(([id]) => id),
);

export const HOUSING_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.housing ?? 0) > 0),
);
export const HOUSING_BUILDING_SET = new Set(HOUSING_BUILDINGS.map(([id]) => id));
export const STORAGE_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES
    .filter(([, def]) => def.storageBonus && Object.keys(def.storageBonus).length > 0)
    .map(([id, def]) => [id, Object.entries(def.storageBonus)]),
);
export const STORAGE_BUILDINGS_BY_RESOURCE = Object.freeze(
  (() => {
    const byRes = {};
    for (let i = 0; i < STORAGE_BUILDINGS.length; i += 1) {
      const [buildingId, entries] = STORAGE_BUILDINGS[i];
      for (let j = 0; j < entries.length; j += 1) {
        const [resId, bonus] = entries[j];
        if (!byRes[resId]) byRes[resId] = [];
        byRes[resId].push([buildingId, bonus]);
      }
    }
    for (const resId in byRes) {
      Object.freeze(byRes[resId]);
    }
    return byRes;
  })(),
);
export const MULTIPLIER_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES
    .filter(([, def]) => def.productionMultiplier && Object.keys(def.productionMultiplier).length > 0)
    .map(([id, def]) => [id, Object.entries(def.productionMultiplier)]),
);
export const MULT_AFFECTING_BUILDING_SET = new Set([
  ...MULTIPLIER_BUILDINGS.map(([id]) => id),
  ...GLOBAL_PROD_BUILDINGS.map(([id]) => id),
]);
export const CRAFT_BONUS_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.craftBonus ?? 0) > 0),
);
export const CRAFT_BONUS_BUILDING_SET = new Set(CRAFT_BONUS_BUILDINGS.map(([id]) => id));
export const FOOD_UPKEEP_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.foodUpkeepReduction ?? 0) > 0),
);
export const FOOD_UPKEEP_BUILDING_SET = new Set(FOOD_UPKEEP_BUILDINGS.map(([id]) => id));
export const MORALE_PENALTY_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.moralePenaltyReduction ?? 0) > 0),
);
export const MORALE_PENALTY_BUILDING_SET = new Set(MORALE_PENALTY_BUILDINGS.map(([id]) => id));
export const MORALE_BONUS_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.moraleBonus ?? 0) > 0),
);
export const MORALE_BONUS_BUILDING_SET = new Set(MORALE_BONUS_BUILDINGS.map(([id]) => id));
export const LUXURY_UPKEEP_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => (def.luxuryUpkeepReduction ?? 0) > 0),
);
export const LUXURY_UPKEEP_BUILDING_SET = new Set(LUXURY_UPKEEP_BUILDINGS.map(([id]) => id));
export const RESOURCE_GATED_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);

export const BUILDING_BASE_COST_ENTRIES = Object.freeze(
  Object.fromEntries(BUILDING_ENTRIES.map(([id, def]) => [id, Object.entries(def.baseCost ?? {})])),
);
export const BUILDING_CONSUMPTION_ENTRIES = Object.freeze(
  Object.fromEntries(
    BUILDING_ENTRIES.map(([id, def]) => [id, Object.entries(def.consumptionPerSecond ?? {})]),
  ),
);
export const BUILDING_PRODUCTION_ENTRIES = Object.freeze(
  Object.fromEntries(
    BUILDING_ENTRIES.map(([id, def]) => [id, Object.entries(def.productionPerSecond ?? {})]),
  ),
);
export const BUILDING_PRODUCTION_INDEXED = Object.freeze(
  Object.fromEntries(
    BUILDING_ENTRIES.map(([id, def]) => [
      id,
      Object.entries(def.productionPerSecond ?? {}).map(([resId, val]) => [
        RESOURCE_INDEX[resId],
        val,
      ]),
    ]),
  ),
);
export const STORAGE_BUILDINGS_INDEXED = Object.freeze(
  STORAGE_BUILDINGS.map(([id, entries]) => [
    id,
    entries.map(([resId, bonus]) => [RESOURCE_INDEX[resId], bonus]),
  ]),
);
export const MULTIPLIER_BUILDINGS_INDEXED = Object.freeze(
  MULTIPLIER_BUILDINGS.map(([id, entries]) => [
    id,
    (BUILDINGS[id]?.energyConsumption ?? 0) > 0,
    entries.map(([resId, bonus]) => [RESOURCE_INDEX[resId], bonus]),
  ]),
);

export const JOB_IDS = Object.freeze(Object.keys(JOBS));
export const JOB_ENTRIES = Object.freeze(
  Object.entries(JOBS).map(([id, def]) => [id, Object.entries(def.productionPerSecond ?? {})]),
);
export const JOB_ENTRIES_INDEXED = Object.freeze(
  JOB_ENTRIES.map(([id, entries]) => [
    id,
    entries.map(([resId, val]) => [RESOURCE_INDEX[resId], val]),
  ]),
);
export const CRAFT_BONUS_JOBS = Object.freeze(
  Object.entries(JOBS).filter(([, def]) => (def.craftBonusPerWorker ?? 0) > 0),
);
export const TOGGLEABLE_CONSUMERS_BY_RESOURCE = Object.freeze(
  (() => {
    const byRes = {};
    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      const id = TOGGLEABLE_BUILDING_IDS[i];
      const cons = BUILDINGS[id].consumptionPerSecond ?? {};
      for (const resId in cons) {
        if ((cons[resId] ?? 0) > 0) {
          if (!byRes[resId]) byRes[resId] = [];
          byRes[resId].push(id);
        }
      }
    }
    for (const resId in byRes) {
      Object.freeze(byRes[resId]);
    }
    return byRes;
  })(),
);

export const RECIPE_IDS = Object.freeze(Object.keys(RECIPES));
export const AUTOPLAY_RECIPE_IDS = Object.freeze(
  [...RECIPE_IDS].sort((a, b) => (RECIPES[b].autoplayPriority ?? 0) - (RECIPES[a].autoplayPriority ?? 0)),
);
export const CAP_BONUS_RECIPE_IDS = new Set(
  RECIPE_IDS.filter((id) =>
    Object.keys(RECIPES[id].outputs ?? {}).some((resId) => CAP_BONUS_RESOURCE_ID_SET.has(resId)),
  ),
);
export const RECIPE_INPUT_ENTRIES = Object.freeze(
  Object.fromEntries(RECIPE_IDS.map((id) => [id, Object.entries(RECIPES[id].inputs ?? {})])),
);
export const RECIPE_OUTPUT_ENTRIES = Object.freeze(
  Object.fromEntries(RECIPE_IDS.map((id) => [id, Object.entries(RECIPES[id].outputs ?? {})])),
);
export const CRAFTED_INPUT_RECIPE_IDS = Object.freeze(
  RECIPE_IDS.filter((id) => {
    if (RECIPES[id].demandDriven === true) return true;
    const inputs = Object.keys(RECIPES[id].inputs ?? {});
    return inputs.length > 0 && inputs.every((r) => RESOURCES[r]?.crafted === true);
  }),
);
export const CRAFTED_INPUT_RECIPE_SET = new Set(CRAFTED_INPUT_RECIPE_IDS);

export const TECH_IDS = Object.freeze(Object.keys(TECHNOLOGIES));
export const TECH_ENTRIES = Object.freeze(Object.entries(TECHNOLOGIES));
export const TECH_COST_ENTRIES = Object.freeze(
  Object.fromEntries(TECH_ENTRIES.map(([id, def]) => [id, Object.entries(def.cost ?? {})])),
);
export const TECH_PROD_MULT = Object.freeze(
  TECH_ENTRIES.filter(([, def]) => def.productionMultiplier && Object.keys(def.productionMultiplier).length > 0),
);
export const TECH_PROD_MULT_INDEXED = Object.freeze(
  TECH_PROD_MULT.map(([id, def]) => [
    id,
    Object.entries(def.productionMultiplier)
      .filter(([, bonus]) => bonus !== 0)
      .map(([resId, bonus]) => [RESOURCE_INDEX[resId], bonus]),
  ]),
);

export const UPGRADE_IDS = Object.freeze(Object.keys(UPGRADES));
export const UPGRADE_ENTRIES = Object.freeze(Object.entries(UPGRADES));
export const UPGRADE_COST_ENTRIES = Object.freeze(
  Object.fromEntries(UPGRADE_ENTRIES.map(([id, def]) => [id, Object.entries(def.cost ?? {})])),
);

export const EXPEDITION_IDS = Object.freeze(Object.keys(EXPEDITIONS));
export const EXPEDITION_ENTRIES = Object.freeze(Object.entries(EXPEDITIONS));
export const EXPEDITION_COST_ENTRIES = Object.freeze(
  Object.fromEntries(EXPEDITION_ENTRIES.map(([id, def]) => [id, Object.entries(def.cost ?? {})])),
);
export const EXPEDITION_YIELD_ENTRIES = Object.freeze(
  Object.fromEntries(EXPEDITION_ENTRIES.map(([id, def]) => [id, Object.entries(def.yields ?? {})])),
);

export const STORAGE_BONUS_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingStorageBonus),
);
export const BUILDING_EFFECT_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingEffectMultiplier),
);
export const BUILDING_PROD_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingProductionBonus),
);
export const BUILDING_ENERGY_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingEnergyBonus),
);
export const BUILDING_COST_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingCostMultiplier),
);
export const LEAP_COOLDOWN_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => (def.leapCooldownReduction ?? 0) > 0),
);

function buildByBuildingIndex(entries, getMap, includeZero = false) {
  const byBuilding = {};
  for (let i = 0; i < entries.length; i += 1) {
    const [entryId, def] = entries[i];
    const map = getMap(def);
    if (!map) continue;
    for (const [buildingId, value] of Object.entries(map)) {
      if (!includeZero && value === 0) continue;
      if (!byBuilding[buildingId]) {
        byBuilding[buildingId] = [];
      }
      byBuilding[buildingId].push([entryId, value]);
    }
  }
  for (const buildingId in byBuilding) {
    Object.freeze(byBuilding[buildingId]);
  }
  return Object.freeze(byBuilding);
}

export const BUILDING_COST_UPGRADES_BY_BUILDING = buildByBuildingIndex(
  BUILDING_COST_UPGRADES,
  (def) => def.buildingCostMultiplier,
  true,
);
export const STORAGE_BONUS_UPGRADES_BY_BUILDING = buildByBuildingIndex(
  STORAGE_BONUS_UPGRADES,
  (def) => def.buildingStorageBonus,
);
export const BUILDING_EFFECT_UPGRADES_BY_BUILDING = buildByBuildingIndex(
  BUILDING_EFFECT_UPGRADES,
  (def) => def.buildingEffectMultiplier,
);
export const BUILDING_PROD_UPGRADES_BY_BUILDING = buildByBuildingIndex(
  BUILDING_PROD_UPGRADES,
  (def) => def.buildingProductionBonus,
  true,
);
export const BUILDING_ENERGY_UPGRADES_BY_BUILDING = buildByBuildingIndex(
  BUILDING_ENERGY_UPGRADES,
  (def) => def.buildingEnergyBonus,
);

export const HIGHER_PRIORITY_SHARED_INPUT_RECIPES = Object.freeze(
  (() => {
    const byRecipe = {};
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      const inputKeys = Object.keys(RECIPES[recipeId].inputs ?? {});
      if (inputKeys.length === 0) continue;
      const shared = [];
      for (let j = 0; j < i; j += 1) {
        const otherId = AUTOPLAY_RECIPE_IDS[j];
        const otherInputs = RECIPES[otherId].inputs ?? {};
        if (inputKeys.some((r) => (otherInputs[r] ?? 0) > 0)) {
          shared.push(otherId);
        }
      }
      if (shared.length > 0) {
        byRecipe[recipeId] = shared;
      }
    }
    return byRecipe;
  })(),
);

export const RECIPE_INPUT_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.recipeInputMultiplier),
);
export const JOB_MULT_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.jobMultiplier),
);
export const EXPEDITION_YIELD_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.expeditionYieldMultiplier),
);
export const STATIC_PROD_BUILDINGS = Object.freeze(
  BUILDING_ENTRIES.filter(
    ([id, def]) =>
      def.toggleable !== true &&
      (Boolean(def.productionPerSecond && Object.keys(def.productionPerSecond).length > 0) ||
        BUILDING_PROD_UPGRADES.some(([, upDef]) => Boolean(upDef.buildingProductionBonus?.[id]))),
  ),
);
export const STATIC_PROD_BUILDINGS_INDEXED = Object.freeze(
  STATIC_PROD_BUILDINGS.map(([id, def]) => [
    id,
    (def.energyConsumption ?? 0) > 0,
    Boolean(BUILDING_PROD_UPGRADES_BY_BUILDING[id]),
    BUILDING_PRODUCTION_INDEXED[id],
  ]),
);
export const STATIC_FOOD_PROD_BUILDINGS = Object.freeze(
  STATIC_PROD_BUILDINGS.filter(
    ([id, def]) =>
      (def.productionPerSecond?.food ?? 0) > 0 ||
      BUILDING_PROD_UPGRADES.some(([, upDef]) => (upDef.buildingProductionBonus?.[id]?.food ?? 0) > 0),
  ),
);
export const TOGGLEABLE_AFFECTS_FOOD = TOGGLEABLE_BUILDING_IDS.some(
  (id) =>
    (BUILDINGS[id].productionPerSecond?.food ?? 0) > 0 ||
    (BUILDINGS[id].consumptionPerSecond?.food ?? 0) > 0,
);

export const REPEATABLE_TOPO_ORDER = Object.freeze(
  (() => {
    const nodes = [
      ...AUTOPLAY_RECIPE_IDS.map((id) => `R:${id}`),
      ...EXPEDITION_IDS.map((id) => `E:${id}`),
      ...Object.keys(POLITIES)
        .sort((a, b) => (POLITIES[b].autoplayPriority ?? 0) - (POLITIES[a].autoplayPriority ?? 0))
        .map((id) => `T:${id}`),
    ];
    const getInputs = (key) => {
      if (key.startsWith('R:')) return RECIPES[key.slice(2)].inputs ?? {};
      if (key.startsWith('E:')) return EXPEDITIONS[key.slice(2)].cost ?? {};
      return POLITIES[key.slice(2)].tradeCost ?? {};
    };
    const getOutputs = (key) => {
      if (key.startsWith('R:')) return RECIPES[key.slice(2)].outputs ?? {};
      if (key.startsWith('E:')) return EXPEDITIONS[key.slice(2)].yields ?? {};
      const polity = POLITIES[key.slice(2)];
      return {
        ...(polity.tradeYields ?? {}),
        ...(polity.embassyBonusYields ?? {}),
      };
    };
    const inDegree = new Map(nodes.map((n) => [n, 0]));
    const adj = new Map(nodes.map((n) => [n, []]));
    for (const u of nodes) {
      const outs = Object.keys(getOutputs(u));
      for (const v of nodes) {
        if (u === v) continue;
        const ins = getInputs(v);
        if (outs.some((r) => (ins[r] ?? 0) > 0)) {
          adj.get(u).push(v);
          inDegree.set(v, inDegree.get(v) + 1);
        }
      }
    }
    const order = [];
    const queue = nodes.filter((n) => inDegree.get(n) === 0);
    while (queue.length > 0) {
      const u = queue.shift();
      order.push(u);
      for (const v of adj.get(u)) {
        inDegree.set(v, inDegree.get(v) - 1);
        if (inDegree.get(v) === 0) queue.push(v);
      }
    }
    for (const n of nodes) {
      if (!order.includes(n)) order.push(n);
    }
    return order;
  })(),
);

export const RESOURCE_GATED_BUILDING_SET = new Set(RESOURCE_GATED_BUILDINGS);

export const CAP_AFFECTING_BUILDING_SET = new Set(
  BUILDING_ENTRIES.filter(
    ([id, def]) =>
      (def.storageBonus && Object.keys(def.storageBonus).length > 0) ||
      (def.globalStorageBonus ?? 0) > 0 ||
      id === 'tradeShip',
  ).map(([id]) => id),
);

export const BUILDING_MAX_REQUIRED_COUNT = Object.freeze(
  (() => {
    const maxReq = {};
    const scanRequires = (req) => {
      if (!req) return;
      if (req.buildings) {
        for (const [bId, n] of Object.entries(req.buildings)) {
          if (n > (maxReq[bId] ?? 0)) {
            maxReq[bId] = n;
          }
        }
      }
      if (Array.isArray(req.any)) {
        for (let i = 0; i < req.any.length; i += 1) {
          scanRequires(req.any[i]);
        }
      }
    };
    const maps = [
      BUILDINGS,
      TECHNOLOGIES,
      UPGRADES,
      DOCTRINES,
      POLITIES,
      RECIPES,
      JOBS,
      EXPEDITIONS,
      SPACE_MISSIONS,
      EPOCH_LEAPS,
      RESOURCES,
    ];
    for (let i = 0; i < maps.length; i += 1) {
      const entries = Object.values(maps[i]);
      for (let j = 0; j < entries.length; j += 1) {
        scanRequires(entries[j]?.requires);
      }
    }
    return maxReq;
  })(),
);

const STATIC_PROD_BUILDING_SET = new Set(STATIC_PROD_BUILDINGS.map(([id]) => id));
export const RATE_AFFECTING_BUILDING_SET = new Set(
  BUILDING_ENTRIES.filter(
    ([id, def]) =>
      (def.housing ?? 0) > 0 ||
      def.toggleable === true ||
      STATIC_PROD_BUILDING_SET.has(id) ||
      Boolean(def.productionMultiplier && Object.keys(def.productionMultiplier).length > 0) ||
      (def.foodUpkeepReduction ?? 0) > 0 ||
      (def.luxuryUpkeepReduction ?? 0) > 0 ||
      (def.moraleBonus ?? 0) > 0 ||
      (def.moralePenaltyReduction ?? 0) > 0 ||
      (def.energyProduction ?? 0) > 0 ||
      (def.energyConsumption ?? 0) > 0 ||
      (def.globalProductionBonus ?? 0) > 0,
  ).map(([id]) => id),
);

export const RESOURCE_GATED_TECH_SET = new Set(
  TECH_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);
export const RESOURCE_GATED_UPGRADE_SET = new Set(
  UPGRADE_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);
export const RESOURCE_GATED_RECIPE_SET = new Set(
  RECIPE_IDS.filter((id) => hasResourceRequirement(RECIPES[id].requires)),
);
export const RESOURCE_GATED_EXPEDITION_SET = new Set(
  EXPEDITION_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);

export const SETTLEMENT_BUILDING_IDS = Object.freeze(
  BUILDING_ENTRIES.filter(
    ([, def]) =>
      def.domain !== 'faith' &&
      def.domain !== 'trade' &&
      def.domain !== 'industry' &&
      def.domain !== 'space' &&
      def.domain !== 'chronology',
  ).map(([id]) => id),
);
export const INDUSTRY_BUILDING_IDS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => def.domain === 'industry').map(([id]) => id),
);
export const FAITH_BUILDING_IDS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => def.domain === 'faith').map(([id]) => id),
);
export const TRADE_BUILDING_IDS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => def.domain === 'trade').map(([id]) => id),
);
export const SPACE_BUILDING_IDS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => def.domain === 'space').map(([id]) => id),
);
export const CHRONOLOGY_BUILDING_IDS = Object.freeze(
  BUILDING_ENTRIES.filter(([, def]) => def.domain === 'chronology').map(([id]) => id),
);

export const SPACE_ZONE_IDS = Object.freeze(SPACE_ZONES.map((zone) => zone.id));
export const SPACE_MISSION_IDS = Object.freeze(Object.keys(SPACE_MISSIONS));
export const SPACE_MISSION_ENTRIES = Object.freeze(Object.entries(SPACE_MISSIONS));
export const SPACE_MISSION_COST_ENTRIES = Object.freeze(
  Object.fromEntries(SPACE_MISSION_ENTRIES.map(([id, def]) => [id, Object.entries(def.cost ?? {})])),
);
export const RESOURCE_GATED_SPACE_MISSION_SET = new Set(
  SPACE_MISSION_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);

export const POLITY_IDS = Object.freeze(Object.keys(POLITIES));
export const POLITY_ENTRIES = Object.freeze(Object.entries(POLITIES));
export const AUTOPLAY_POLITY_IDS = Object.freeze(
  [...POLITY_IDS].sort(
    (a, b) => (POLITIES[b].autoplayPriority ?? 0) - (POLITIES[a].autoplayPriority ?? 0),
  ),
);
export const POLITY_DISCOVERY_COST_ENTRIES = Object.freeze(
  Object.fromEntries(POLITY_ENTRIES.map(([id, def]) => [id, Object.entries(def.discoveryCost ?? {})])),
);
export const POLITY_EMBASSY_BASE_COST_ENTRIES = Object.freeze(
  Object.fromEntries(
    POLITY_ENTRIES.map(([id, def]) => [id, Object.entries(def.embassyBaseCost ?? {})]),
  ),
);
export const POLITY_TRADE_COST_ENTRIES = Object.freeze(
  Object.fromEntries(POLITY_ENTRIES.map(([id, def]) => [id, Object.entries(def.tradeCost ?? {})])),
);
export const RESOURCE_GATED_POLITY_SET = new Set(
  POLITY_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);
export const TECH_DISCOUNT_POLITIES = Object.freeze(
  POLITY_ENTRIES.filter(([, def]) => (def.embassyTechDiscount ?? 0) > 0),
);

export const HIGHER_PRIORITY_SHARED_INPUT_TRADES = Object.freeze(
  (() => {
    const byPolity = {};
    for (let i = 0; i < AUTOPLAY_POLITY_IDS.length; i += 1) {
      const polityId = AUTOPLAY_POLITY_IDS[i];
      const inputKeys = Object.keys(POLITIES[polityId].tradeCost ?? {});
      if (inputKeys.length === 0) continue;
      const shared = [];
      for (let j = 0; j < i; j += 1) {
        const otherId = AUTOPLAY_POLITY_IDS[j];
        const otherInputs = POLITIES[otherId].tradeCost ?? {};
        if (inputKeys.some((r) => (otherInputs[r] ?? 0) > 0)) {
          shared.push(otherId);
        }
      }
      if (shared.length > 0) {
        byPolity[polityId] = shared;
      }
    }
    return byPolity;
  })(),
);

export const SHARED_INPUT_POLITIES_BY_RECIPE = Object.freeze(
  (() => {
    const byRecipe = {};
    for (let i = 0; i < RECIPE_IDS.length; i += 1) {
      const recipeId = RECIPE_IDS[i];
      const inputs = RECIPES[recipeId].inputs ?? {};
      const inputKeys = Object.keys(inputs).filter((r) => (inputs[r] ?? 0) > 0);
      if (inputKeys.length === 0) continue;
      const shared = [];
      for (let j = 0; j < AUTOPLAY_POLITY_IDS.length; j += 1) {
        const polityId = AUTOPLAY_POLITY_IDS[j];
        const tradeCost = POLITIES[polityId].tradeCost ?? {};
        if (inputKeys.some((r) => (tradeCost[r] ?? 0) > 0)) {
          shared.push(polityId);
        }
      }
      if (shared.length > 0) {
        byRecipe[recipeId] = shared;
      }
    }
    return byRecipe;
  })(),
);

export const TRADE_YIELD_TECHS = Object.freeze(
  TECH_ENTRIES.filter(([, def]) => (def.tradeYieldBonus ?? 0) > 0),
);
export const BUILDING_TRADE_YIELD_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingTradeYieldBonus),
);
export const BUILDING_CAPACITY_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => def.buildingCapacityBonus),
);
export const SHIP_HARBOR_STORAGE_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => (def.shipHarborStorageBonus ?? 0) > 0),
);

export const DOCTRINE_IDS = Object.freeze(Object.keys(DOCTRINES));
export const DOCTRINE_ENTRIES = Object.freeze(Object.entries(DOCTRINES));
export const DOCTRINE_COST_ENTRIES = Object.freeze(
  Object.fromEntries(DOCTRINE_ENTRIES.map(([id, def]) => [id, Object.entries(def.cost ?? {})])),
);
export const RESOURCE_GATED_DOCTRINE_SET = new Set(
  DOCTRINE_ENTRIES.filter(([, def]) => hasResourceRequirement(def.requires)).map(([id]) => id),
);
export const DOCTRINE_STORAGE_BONUS = Object.freeze(
  DOCTRINE_ENTRIES.filter(([, def]) => def.buildingStorageBonus),
);
export const DOCTRINE_STORAGE_BONUS_BY_BUILDING = buildByBuildingIndex(
  DOCTRINE_STORAGE_BONUS,
  (def) => def.buildingStorageBonus,
);
export const DOCTRINE_CRAFT_BONUS = Object.freeze(
  DOCTRINE_ENTRIES.filter(([, def]) => (def.craftBonus ?? 0) > 0),
);
export const DOCTRINE_JOB_MULT = Object.freeze(
  DOCTRINE_ENTRIES.filter(([, def]) => def.jobMultiplier),
);
export const DOCTRINE_PROD_MULT = Object.freeze(
  DOCTRINE_ENTRIES.filter(([, def]) => def.productionMultiplier),
);
export const DOCTRINE_PROD_MULT_INDEXED = Object.freeze(
  DOCTRINE_PROD_MULT.map(([id, def]) => [
    id,
    Object.entries(def.productionMultiplier)
      .filter(([, bonus]) => bonus !== 0)
      .map(([resId, bonus]) => [RESOURCE_INDEX[resId], bonus]),
  ]),
);
export const DOCTRINE_FOOD_UPKEEP = Object.freeze(
  DOCTRINE_ENTRIES.filter(([, def]) => (def.foodUpkeepReduction ?? 0) > 0),
);
export const DOCTRINE_MORALE_BONUS = Object.freeze(
  DOCTRINE_ENTRIES.filter(([, def]) => (def.moraleBonus ?? 0) > 0),
);

export const SEASONAL_MITIGATION_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => (def.seasonalMitigation ?? 0) > 0),
);
export const DEVOTION_CONVERSION_UPGRADES = Object.freeze(
  UPGRADE_ENTRIES.filter(([, def]) => (def.devotionConversionBonus ?? 0) > 0),
);
export const CIVIC_AUTOPLAY_IDS = CIVIC_AUTOPLAY_KEYS;

export const COMPILED_BUILDING_REQUIRES = compileRequiresMap(BUILDING_ENTRIES);
export const COMPILED_TECH_REQUIRES = compileRequiresMap(TECH_ENTRIES);
export const COMPILED_UPGRADE_REQUIRES = compileRequiresMap(UPGRADE_ENTRIES);
export const COMPILED_RECIPE_REQUIRES = compileRequiresMap(Object.entries(RECIPES));
export const COMPILED_JOB_REQUIRES = compileRequiresMap(Object.entries(JOBS));
export const COMPILED_EXPEDITION_REQUIRES = compileRequiresMap(EXPEDITION_ENTRIES);
export const COMPILED_DOCTRINE_REQUIRES = compileRequiresMap(DOCTRINE_ENTRIES);
export const COMPILED_POLITY_REQUIRES = compileRequiresMap(POLITY_ENTRIES);
export const COMPILED_SPACE_MISSION_REQUIRES = compileRequiresMap(SPACE_MISSION_ENTRIES);

export const ERA_IDS = Object.freeze(ERAS.map((era) => era.id));
export const ERA_INDEX_BY_ID = Object.freeze(
  Object.fromEntries(ERAS.map((era, idx) => [era.id, idx])),
);
export const EPOCH_PERK_IDS = Object.freeze(Object.keys(EPOCH_PERKS));
export const EPOCH_PERK_ENTRIES = Object.freeze(Object.entries(EPOCH_PERKS));
export const CHALLENGE_IDS = Object.freeze(Object.keys(CHALLENGES));
export const CHALLENGE_ENTRIES = Object.freeze(Object.entries(CHALLENGES));
export const COMPILED_CHALLENGE_GOALS = Object.freeze(
  Object.fromEntries(
    CHALLENGE_ENTRIES.map(([id, def]) => [id, compileRequires(def.goal)]),
  ),
);
export const ACHIEVEMENT_IDS = Object.freeze(Object.keys(ACHIEVEMENTS));
export const ACHIEVEMENT_ENTRIES = Object.freeze(Object.entries(ACHIEVEMENTS));
export const COSMETIC_CREST_IDS = Object.freeze(Object.keys(COSMETIC_CRESTS));
export const COSMETIC_THEME_IDS = Object.freeze(Object.keys(COSMETIC_THEMES));
export const EPOCH_LEAP_IDS = Object.freeze(Object.keys(EPOCH_LEAPS));
export const EPOCH_LEAP_ENTRIES = Object.freeze(Object.entries(EPOCH_LEAPS));
export const COMPILED_EPOCH_LEAP_REQUIRES = compileRequiresMap(EPOCH_LEAP_ENTRIES);
