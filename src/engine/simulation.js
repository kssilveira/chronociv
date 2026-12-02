import {
  BASE_MORALE,
  BUILDINGS,
  COMPENDIUM_SCIENCE_CAP_MAX_RATIO,
  COMPENDIUM_SCIENCE_CAP_PER_UNIT,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  EXPEDITIONS,
  FOOD_UPKEEP_REDUCTION_SOFT_CAP,
  JOBS,
  LUXURY_UPKEEP_REDUCTION_SOFT_CAP,
  MIN_MORALE,
  MORALE_PENALTY_REDUCTION_SOFT_CAP,
  OVERPOPULATION_FREE_SETTLERS,
  OVERPOPULATION_MORALE_PENALTY_PER_SETTLER,
  RECIPES,
  RESOURCES,
  SEASONS,
  SECONDS_PER_GAME_DAY,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
  UPGRADES,
} from './definitions.js';

const RESOURCE_PRECISION = 1e6;
const LARGE_RESOURCE_PRECISION = 1e3;
const LARGE_RESOURCE_THRESHOLD = 1e9;
const EPSILON = 1e-9;
const MAX_FAST_FORWARD_ITERATIONS = 50_000;

const TOGGLEABLE_BUILDINGS = Object.fromEntries(
  Object.entries(BUILDINGS).filter(([, def]) => def.toggleable === true),
);
const TOGGLEABLE_BUILDING_IDS = Object.keys(TOGGLEABLE_BUILDINGS);

const RESOURCE_IDS = Object.keys(RESOURCES);
const RESOURCE_ENTRIES = Object.entries(RESOURCES);
const LUXURY_RESOURCES = Object.values(RESOURCES).filter((def) => def.luxury === true);

const BUILDING_IDS = Object.keys(BUILDINGS);
const BUILDING_ENTRIES = Object.entries(BUILDINGS);
const HOUSING_BUILDINGS = BUILDING_ENTRIES.filter(([, def]) => (def.housing ?? 0) > 0);
const STORAGE_BUILDINGS = BUILDING_ENTRIES
  .filter(([, def]) => def.storageBonus && Object.keys(def.storageBonus).length > 0)
  .map(([id, def]) => [id, Object.entries(def.storageBonus)]);
const MULTIPLIER_BUILDINGS = BUILDING_ENTRIES
  .filter(([, def]) => def.productionMultiplier && Object.keys(def.productionMultiplier).length > 0)
  .map(([id, def]) => [id, Object.entries(def.productionMultiplier)]);
const CRAFT_BONUS_BUILDINGS = BUILDING_ENTRIES.filter(([, def]) => (def.craftBonus ?? 0) > 0);
const FOOD_UPKEEP_BUILDINGS = BUILDING_ENTRIES.filter(([, def]) => (def.foodUpkeepReduction ?? 0) > 0);
const MORALE_PENALTY_BUILDINGS = BUILDING_ENTRIES.filter(
  ([, def]) => (def.moralePenaltyReduction ?? 0) > 0,
);
const MORALE_BONUS_BUILDINGS = BUILDING_ENTRIES.filter(([, def]) => (def.moraleBonus ?? 0) > 0);
const LUXURY_UPKEEP_BUILDINGS = BUILDING_ENTRIES.filter(
  ([, def]) => (def.luxuryUpkeepReduction ?? 0) > 0,
);

const JOB_IDS = Object.keys(JOBS);
const JOB_ENTRIES = Object.entries(JOBS).map(([id, def]) => [
  id,
  Object.entries(def.productionPerSecond ?? {}),
]);
const RECIPE_IDS = Object.keys(RECIPES);
const AUTOPLAY_RECIPE_IDS = (() => {
  const ids = [...RECIPE_IDS];
  const plateIdx = ids.indexOf('craftPlate');
  const steelIdx = ids.indexOf('craftSteel');
  if (plateIdx !== -1 && steelIdx > plateIdx) {
    ids.splice(steelIdx, 1);
    ids.splice(plateIdx, 0, 'craftSteel');
  }
  return Object.freeze(ids);
})();
const TECH_IDS = Object.keys(TECHNOLOGIES);
const TECH_ENTRIES = Object.entries(TECHNOLOGIES);
const UPGRADE_IDS = Object.keys(UPGRADES);
const UPGRADE_ENTRIES = Object.entries(UPGRADES);
const EXPEDITION_IDS = Object.keys(EXPEDITIONS);
const EXPEDITION_ENTRIES = Object.entries(EXPEDITIONS);

const STORAGE_BONUS_UPGRADES = UPGRADE_ENTRIES.filter(([, def]) => def.buildingStorageBonus);
const BUILDING_EFFECT_UPGRADES = UPGRADE_ENTRIES.filter(([, def]) => def.buildingEffectMultiplier);
const BUILDING_PROD_UPGRADES = UPGRADE_ENTRIES.filter(([, def]) => def.buildingProductionBonus);
const BUILDING_COST_UPGRADES = UPGRADE_ENTRIES.filter(([, def]) => def.buildingCostMultiplier);
const BUILDING_COST_UPGRADES_BY_BUILDING = (() => {
  const byBuilding = {};
  for (let i = 0; i < BUILDING_COST_UPGRADES.length; i += 1) {
    const [upgradeId, def] = BUILDING_COST_UPGRADES[i];
    for (const [buildingId, resourceMap] of Object.entries(def.buildingCostMultiplier)) {
      if (!byBuilding[buildingId]) {
        byBuilding[buildingId] = [];
      }
      byBuilding[buildingId].push([upgradeId, resourceMap]);
    }
  }
  return byBuilding;
})();
const HIGHER_PRIORITY_SHARED_INPUT_RECIPES = (() => {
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
})();
const RECIPE_INPUT_UPGRADES = UPGRADE_ENTRIES.filter(([, def]) => def.recipeInputMultiplier);
const JOB_MULT_UPGRADES = UPGRADE_ENTRIES.filter(([, def]) => def.jobMultiplier);
const EXPEDITION_YIELD_UPGRADES = UPGRADE_ENTRIES.filter(
  ([, def]) => def.expeditionYieldMultiplier,
);
const STATIC_PROD_BUILDINGS = BUILDING_ENTRIES.filter(
  ([id, def]) =>
    def.toggleable !== true &&
    (Boolean(def.productionPerSecond && Object.keys(def.productionPerSecond).length > 0) ||
      BUILDING_PROD_UPGRADES.some(([, upDef]) => Boolean(upDef.buildingProductionBonus?.[id]))),
);

function roundResource(value) {
  if (!Number.isFinite(value)) return value;
  if (Math.abs(value) >= LARGE_RESOURCE_THRESHOLD) {
    return Math.round(value * LARGE_RESOURCE_PRECISION) / LARGE_RESOURCE_PRECISION;
  }
  return Math.round(value * RESOURCE_PRECISION) / RESOURCE_PRECISION;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Create a fresh, JSON-serializable initial GameState.
 */
export function createInitialState() {
  const resources = {};
  for (const [id, def] of Object.entries(RESOURCES)) {
    resources[id] = def.initialAmount ?? 0;
  }

  const buildings = {};
  const activeBuildings = {};
  for (const [id, def] of Object.entries(BUILDINGS)) {
    buildings[id] = 0;
    if (def.toggleable === true) {
      activeBuildings[id] = 0;
    }
  }

  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = 0;
  }

  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = false;
  }

  const upgrades = {};
  for (const id of Object.keys(UPGRADES)) {
    upgrades[id] = false;
  }

  return {
    version: 1,
    tick: 0,
    resources,
    buildings,
    activeBuildings,
    jobs,
    technologies,
    upgrades,
  };
}

/**
 * Derive deterministic elapsed simulation time and in-game calendar date from `state.tick`.
 */
export function getGameClock(state) {
  const rawTick = state?.tick;
  const tick =
    typeof rawTick === 'number' && Number.isFinite(rawTick) && rawTick >= 0
      ? Math.floor(rawTick)
      : 0;
  const elapsedSeconds = tick / TICKS_PER_SECOND;
  const totalDays = Math.floor(elapsedSeconds / SECONDS_PER_GAME_DAY);
  const year = Math.floor(totalDays / DAYS_PER_YEAR) + 1;
  const dayOfYear = totalDays % DAYS_PER_YEAR;
  const seasonIndex = Math.floor(dayOfYear / DAYS_PER_SEASON);
  const season = SEASONS[seasonIndex];
  const dayOfSeason = (dayOfYear % DAYS_PER_SEASON) + 1;

  return {
    tick,
    elapsedSeconds,
    totalDays,
    year,
    seasonId: season.id,
    seasonName: season.name,
    seasonShortName: season.shortName,
    dayOfSeason,
    dayOfYear: dayOfYear + 1,
  };
}

/**
 * Check whether all building, technology, resource, and alternative requirements in `requires` are met.
 */
export function isRequirementMet(state, requires) {
  if (!requires) {
    return true;
  }

  if (requires.buildings) {
    for (const buildingId in requires.buildings) {
      if ((state.buildings?.[buildingId] ?? 0) < requires.buildings[buildingId]) {
        return false;
      }
    }
  }

  if (requires.technologies) {
    for (let i = 0; i < requires.technologies.length; i += 1) {
      if (state.technologies?.[requires.technologies[i]] !== true) {
        return false;
      }
    }
  }

  if (requires.upgrades) {
    for (let i = 0; i < requires.upgrades.length; i += 1) {
      if (state.upgrades?.[requires.upgrades[i]] !== true) {
        return false;
      }
    }
  }

  if (requires.resources) {
    for (const resourceId in requires.resources) {
      if ((state.resources?.[resourceId] ?? 0) + EPSILON < requires.resources[resourceId]) {
        return false;
      }
    }
  }

  if (Array.isArray(requires.any) && requires.any.length > 0) {
    let matched = false;
    for (let i = 0; i < requires.any.length; i += 1) {
      if (isRequirementMet(state, requires.any[i])) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      return false;
    }
  }

  return true;
}

/**
 * Check whether `buildingId` is unlocked in the given state.
 */
export function isBuildingUnlocked(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;
  return isRequirementMet(state, building.requires);
}

/**
 * Check whether `jobId` is unlocked in the given state.
 */
export function isJobUnlocked(state, jobId) {
  const job = JOBS[jobId];
  if (!job) return false;
  return isRequirementMet(state, job.requires);
}

/**
 * Check whether `techId` has already been researched.
 */
export function isTechResearched(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return state.technologies?.[techId] === true;
}

/**
 * Check whether `techId` has met its unlock prerequisites.
 */
export function isTechUnlocked(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return isRequirementMet(state, tech.requires);
}

/**
 * Check whether `techId` is unlocked, not yet researched, and affordable.
 */
export function canResearchTech(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return !isTechResearched(state, techId) && isTechUnlocked(state, techId) && canAfford(state, tech.cost);
}

/**
 * Check whether `upgradeId` has already been purchased.
 */
export function isUpgradePurchased(state, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return false;
  return state.upgrades?.[upgradeId] === true;
}

/**
 * Check whether `upgradeId` has met its unlock prerequisites.
 */
export function isUpgradeUnlocked(state, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return false;
  return isRequirementMet(state, upgrade.requires);
}

/**
 * Check whether `upgradeId` is unlocked, not yet purchased, and affordable.
 */
export function canBuyUpgrade(state, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return false;
  return (
    !isUpgradePurchased(state, upgradeId) &&
    isUpgradeUnlocked(state, upgradeId) &&
    canAfford(state, upgrade.cost)
  );
}

/**
 * Compute total settlement population granted by housing buildings.
 */
export function getPopulation(state) {
  let total = 0;
  for (let i = 0; i < HOUSING_BUILDINGS.length; i += 1) {
    const [buildingId, def] = HOUSING_BUILDINGS[i];
    total += (state.buildings?.[buildingId] ?? 0) * def.housing;
  }
  return total;
}

/**
 * Compute total number of settlers currently assigned to jobs.
 */
export function getAssignedWorkers(state) {
  let assigned = 0;
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    assigned += state.jobs?.[JOB_IDS[i]] ?? 0;
  }
  return assigned;
}

/**
 * Compute number of unassigned settlers available for job assignment.
 */
export function getIdleSettlers(state) {
  return Math.max(0, getPopulation(state) - getAssignedWorkers(state));
}

/**
 * Compute cost multiplier for `resourceId` when building `buildingId` from purchased upgrades.
 */
export function getBuildingCostMultiplier(state, buildingId, resourceId) {
  if (!state?.upgrades) return 1;
  const list = BUILDING_COST_UPGRADES_BY_BUILDING[buildingId];
  if (!list) return 1;
  let mult = 1;
  for (let i = 0; i < list.length; i += 1) {
    const [upgradeId, resourceMap] = list[i];
    if (state.upgrades[upgradeId] !== true) continue;
    const factor = resourceMap?.[resourceId];
    if (typeof factor === 'number' && Number.isFinite(factor) && factor > 0) {
      mult *= factor;
    }
  }
  return roundResource(mult);
}

/**
 * Compute the scaled resource cost for the next unit of a building.
 */
export function getBuildingCost(buildingId, count, state = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Invalid building count for ${buildingId}: ${count}`);
  }

  const cost = {};
  const multiplier = Math.pow(building.costRatio, count);
  for (const [resourceId, baseAmount] of Object.entries(building.baseCost)) {
    const costMult = state ? getBuildingCostMultiplier(state, buildingId, resourceId) : 1;
    cost[resourceId] = Math.ceil(baseAmount * multiplier * costMult);
  }
  return cost;
}

function applySoftCap(raw, softCap) {
  if (raw <= 0) return 0;
  if (raw <= softCap) {
    return roundResource(raw);
  }
  const remaining = 1 - softCap;
  const excess = raw - softCap;
  return roundResource(softCap + (remaining * excess) / (remaining + excess));
}

/**
 * Compute storage multiplier for `buildingId` from purchased upgrades.
 */
export function getBuildingStorageMultiplier(state, buildingId) {
  let mult = 1;
  for (let i = 0; i < STORAGE_BONUS_UPGRADES.length; i += 1) {
    const [upgradeId, def] = STORAGE_BONUS_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const bonus = def.buildingStorageBonus?.[buildingId] ?? 0;
    if (bonus !== 0) {
      mult += bonus;
    }
  }
  return roundResource(mult);
}

/**
 * Compute effect multiplier for `buildingId` from purchased upgrades.
 */
export function getBuildingEffectMultiplier(state, buildingId) {
  let mult = 1;
  for (let i = 0; i < BUILDING_EFFECT_UPGRADES.length; i += 1) {
    const [upgradeId, def] = BUILDING_EFFECT_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const bonus = def.buildingEffectMultiplier?.[buildingId] ?? 0;
    if (bonus !== 0) {
      mult += bonus;
    }
  }
  return roundResource(mult);
}

/**
 * Compute effective per-second production map for `buildingId`, including upgrade bonuses.
 */
export function getBuildingProductionPerSecond(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return {};

  const result = {};
  for (const [resourceId, perSecond] of Object.entries(building.productionPerSecond ?? {})) {
    result[resourceId] = perSecond;
  }

  for (let i = 0; i < BUILDING_PROD_UPGRADES.length; i += 1) {
    const [upgradeId, def] = BUILDING_PROD_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const extra = def.buildingProductionBonus?.[buildingId];
    if (!extra) continue;
    for (const [resourceId, perSecond] of Object.entries(extra)) {
      result[resourceId] = roundResource((result[resourceId] ?? 0) + perSecond);
    }
  }

  return result;
}

/**
 * Compute additive craft output multiplier from Workshops and similar buildings.
 */
export function getCraftMultiplier(state) {
  let mult = 1;
  for (let i = 0; i < CRAFT_BONUS_BUILDINGS.length; i += 1) {
    const [buildingId, def] = CRAFT_BONUS_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      mult += count * def.craftBonus;
    }
  }
  return roundResource(mult);
}

/**
 * Compute effective recipe input costs after purchased upgrade modifiers.
 */
export function getRecipeInputs(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return {};

  let factor = 1;
  for (let i = 0; i < RECIPE_INPUT_UPGRADES.length; i += 1) {
    const [upgradeId, def] = RECIPE_INPUT_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const mult = def.recipeInputMultiplier?.[recipeId];
    if (typeof mult === 'number' && Number.isFinite(mult) && mult > 0) {
      factor *= mult;
    }
  }

  const inputs = {};
  for (const [resourceId, amount] of Object.entries(recipe.inputs ?? {})) {
    inputs[resourceId] = roundResource(amount * factor);
  }
  return inputs;
}

/**
 * Compute effective recipe outputs after craft effectiveness multipliers.
 */
export function getRecipeOutputs(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return {};

  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const outputs = {};
  for (const [resourceId, gain] of Object.entries(recipe.outputs ?? {})) {
    outputs[resourceId] = roundResource(gain * craftMultiplier);
  }
  return outputs;
}

/**
 * Compute per-job output multipliers from purchased upgrades.
 */
export function getJobMultipliers(state) {
  const multipliers = {};
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    multipliers[JOB_IDS[i]] = 1;
  }

  for (let i = 0; i < JOB_MULT_UPGRADES.length; i += 1) {
    const [upgradeId, def] = JOB_MULT_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    for (const [jobId, bonus] of Object.entries(def.jobMultiplier ?? {})) {
      multipliers[jobId] = roundResource((multipliers[jobId] ?? 1) + bonus);
    }
  }

  return multipliers;
}

/**
 * Compute effective yields for `expeditionId` after purchased upgrade modifiers.
 */
export function getExpeditionYields(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return {};

  let mult = 1;
  for (let i = 0; i < EXPEDITION_YIELD_UPGRADES.length; i += 1) {
    const [upgradeId, def] = EXPEDITION_YIELD_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const bonus = def.expeditionYieldMultiplier?.[expeditionId] ?? 0;
    if (bonus !== 0) {
      mult += bonus;
    }
  }
  mult = roundResource(mult);

  const yields = {};
  for (const [resourceId, gain] of Object.entries(expedition.yields ?? {})) {
    yields[resourceId] = roundResource(gain * mult);
  }
  return yields;
}

/**
 * Compute Compendium passive Science storage cap details.
 * Grants +10 Max Science per whole Compendium, capped at +100% of building Science cap.
 */
export function getCompendiumScienceCapDetails(state, buildingScienceCap = null) {
  let resolvedBuildingCap = buildingScienceCap;
  if (resolvedBuildingCap === null || resolvedBuildingCap === undefined) {
    resolvedBuildingCap = RESOURCES.science?.baseCap ?? 0;
    for (let i = 0; i < STORAGE_BUILDINGS.length; i += 1) {
      const [buildingId, entries] = STORAGE_BUILDINGS[i];
      const count = state.buildings?.[buildingId] ?? 0;
      if (count <= 0) continue;
      const storageMult = getBuildingStorageMultiplier(state, buildingId);
      for (let j = 0; j < entries.length; j += 1) {
        if (entries[j][0] === 'science') {
          resolvedBuildingCap = roundResource(resolvedBuildingCap + count * entries[j][1] * storageMult);
        }
      }
    }
  }

  const wholeCompendiums = Math.floor(Math.max(0, state.resources?.compendium ?? 0) + EPSILON);
  const rawBonus = roundResource(wholeCompendiums * COMPENDIUM_SCIENCE_CAP_PER_UNIT);
  const maxBonus = roundResource(Math.max(0, resolvedBuildingCap) * COMPENDIUM_SCIENCE_CAP_MAX_RATIO);
  const bonus = Math.min(rawBonus, maxBonus);
  return { count: wholeCompendiums, rawBonus, maxBonus, bonus };
}

/**
 * Compute storage caps for all defined resources.
 */
export function getResourceCaps(state) {
  const caps = {};
  for (let i = 0; i < RESOURCE_ENTRIES.length; i += 1) {
    const [id, def] = RESOURCE_ENTRIES[i];
    caps[id] = def.baseCap === null || def.baseCap === undefined ? Infinity : def.baseCap;
  }

  for (let i = 0; i < STORAGE_BUILDINGS.length; i += 1) {
    const [buildingId, entries] = STORAGE_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;
    const storageMult = getBuildingStorageMultiplier(state, buildingId);

    for (let j = 0; j < entries.length; j += 1) {
      const [resourceId, bonus] = entries[j];
      if (Number.isFinite(caps[resourceId])) {
        caps[resourceId] = roundResource(caps[resourceId] + count * bonus * storageMult);
      }
    }
  }

  const compendiumBonus = getCompendiumScienceCapDetails(state, caps.science).bonus;
  if (compendiumBonus > 0 && Number.isFinite(caps.science)) {
    caps.science = roundResource(caps.science + compendiumBonus);
  }

  return caps;
}

/**
 * Return active luxury resource definitions currently stocked in `state`.
 */
export function getActiveLuxuries(state) {
  const active = [];
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const def = LUXURY_RESOURCES[i];
    if ((state.resources?.[def.id] ?? 0) > EPSILON) {
      active.push(def);
    }
  }
  return active;
}

/**
 * Compute fractional reduction in overpopulation morale penalty from civic buildings,
 * soft-capped at MORALE_PENALTY_REDUCTION_SOFT_CAP.
 */
export function getMoralePenaltyReduction(state) {
  let raw = 0;
  for (let i = 0; i < MORALE_PENALTY_BUILDINGS.length; i += 1) {
    const [buildingId, def] = MORALE_PENALTY_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * def.moralePenaltyReduction;
    }
  }
  return applySoftCap(raw, MORALE_PENALTY_REDUCTION_SOFT_CAP);
}

/**
 * Compute overpopulation morale penalty above OVERPOPULATION_FREE_SETTLERS.
 */
export function getOverpopulationMoralePenalty(state, derived = null) {
  const population = derived?.population ?? getPopulation(state);
  const extra = Math.max(0, population - OVERPOPULATION_FREE_SETTLERS);
  if (extra <= 0) return 0;

  const reduction = derived?.moralePenaltyReduction ?? getMoralePenaltyReduction(state);
  return roundResource(extra * OVERPOPULATION_MORALE_PENALTY_PER_SETTLER * (1 - reduction));
}

/**
 * Compute flat morale bonus from civic buildings such as Temples.
 */
export function getBuildingMoraleBonus(state) {
  let bonus = 0;
  for (let i = 0; i < MORALE_BONUS_BUILDINGS.length; i += 1) {
    const [buildingId, def] = MORALE_BONUS_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      bonus += count * def.moraleBonus;
    }
  }
  return roundResource(bonus);
}

/**
 * Compute current settlement morale multiplier from base morale, stocked luxuries,
 * civic morale buildings, and mitigated overpopulation penalty, clamped at MIN_MORALE.
 */
export function getMorale(state, derived = null) {
  let morale = BASE_MORALE;
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const def = LUXURY_RESOURCES[i];
    if ((state.resources?.[def.id] ?? 0) > EPSILON) {
      morale += def.moraleBonus ?? 0;
    }
  }
  morale += derived?.buildingMoraleBonus ?? getBuildingMoraleBonus(state);
  const penalty = getOverpopulationMoralePenalty(state, derived);
  return Math.max(MIN_MORALE, roundResource(morale - penalty));
}

/**
 * Compute additive production multipliers for all defined resources.
 */
export function getResourceMultipliers(state) {
  const multipliers = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    multipliers[RESOURCE_IDS[i]] = 1;
  }

  for (let i = 0; i < MULTIPLIER_BUILDINGS.length; i += 1) {
    const [buildingId, entries] = MULTIPLIER_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;
    const effectMult = getBuildingEffectMultiplier(state, buildingId);

    for (let j = 0; j < entries.length; j += 1) {
      const [resourceId, bonus] = entries[j];
      multipliers[resourceId] = roundResource(
        (multipliers[resourceId] ?? 1) + count * bonus * effectMult,
      );
    }
  }

  return multipliers;
}

/**
 * Compute fractional reduction in settler food upkeep from grazing buildings,
 * scaling linearly up to FOOD_UPKEEP_REDUCTION_SOFT_CAP and asymptotically toward 1 beyond it.
 */
export function getFoodUpkeepReduction(state) {
  let raw = 0;
  for (let i = 0; i < FOOD_UPKEEP_BUILDINGS.length; i += 1) {
    const [buildingId, def] = FOOD_UPKEEP_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * def.foodUpkeepReduction;
    }
  }
  return applySoftCap(raw, FOOD_UPKEEP_REDUCTION_SOFT_CAP);
}

/**
 * Compute fractional reduction in settler luxury upkeep from trade buildings,
 * soft-capped at LUXURY_UPKEEP_REDUCTION_SOFT_CAP.
 */
export function getLuxuryUpkeepReduction(state) {
  let raw = 0;
  for (let i = 0; i < LUXURY_UPKEEP_BUILDINGS.length; i += 1) {
    const [buildingId, def] = LUXURY_UPKEEP_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * def.luxuryUpkeepReduction;
    }
  }
  return applySoftCap(raw, LUXURY_UPKEEP_REDUCTION_SOFT_CAP);
}

/**
 * Compute effective per-settler food upkeep per second after applying building reductions.
 */
export function getSettlerFoodUpkeepPerSecond(state, derived = null) {
  const reduction = derived?.foodUpkeepReduction ?? getFoodUpkeepReduction(state);
  return roundResource(SETTLER_FOOD_UPKEEP_PER_SECOND * (1 - reduction));
}

/**
 * Return true if `buildingId` supports toggling active units on/off.
 */
export function isToggleableBuilding(buildingId) {
  return BUILDINGS[buildingId]?.toggleable === true;
}

/**
 * Check whether `buildingId` has room under resource caps (or negative base rate)
 * for at least one of its positive outputs.
 */
export function hasBuildingOutputRoom(state, buildingId, derived = null) {
  const production = derived?.buildingProd?.[buildingId] ?? getBuildingProductionPerSecond(state, buildingId);
  const entries = Object.entries(production);
  if (entries.length === 0) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  const baseRates = derived?.baseRates ?? null;
  for (const [resourceId, gain] of entries) {
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    const current = state.resources?.[resourceId] ?? 0;
    if (current < cap - EPSILON) {
      return true;
    }
    if (baseRates && (baseRates[resourceId] ?? 0) < -EPSILON) {
      return true;
    }
  }
  return false;
}

function getBaseResourceRates(state, derived = null) {
  const buildingProd = {};
  const jobProd = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    buildingProd[id] = 0;
    jobProd[id] = 0;
  }

  for (let i = 0; i < STATIC_PROD_BUILDINGS.length; i += 1) {
    const [buildingId] = STATIC_PROD_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, perSecond] of Object.entries(
      getBuildingProductionPerSecond(state, buildingId),
    )) {
      buildingProd[resourceId] = roundResource((buildingProd[resourceId] ?? 0) + count * perSecond);
    }
  }

  const jobMultipliers = derived?.jobMultipliers ?? getJobMultipliers(state);
  for (let i = 0; i < JOB_ENTRIES.length; i += 1) {
    const [jobId, prodEntries] = JOB_ENTRIES[i];
    const count = state.jobs?.[jobId] ?? 0;
    if (count <= 0) continue;
    const jobMult = jobMultipliers[jobId] ?? 1;

    for (let j = 0; j < prodEntries.length; j += 1) {
      const [resourceId, perSecond] = prodEntries[j];
      jobProd[resourceId] = roundResource(
        (jobProd[resourceId] ?? 0) + count * perSecond * jobMult,
      );
    }
  }

  const population = derived?.population ?? getPopulation(state);
  const morale = derived?.morale ?? getMorale(state, { population });
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const rates = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    const combined = (buildingProd[id] ?? 0) + (jobProd[id] ?? 0) * morale;
    rates[id] = roundResource(combined * (multipliers[id] ?? 1));
  }

  if (population > 0) {
    const foodUpkeepPerSettler = getSettlerFoodUpkeepPerSecond(state, derived);
    rates.food = roundResource((rates.food ?? 0) - population * foodUpkeepPerSettler);

    const luxuryReduction = derived?.luxuryUpkeepReduction ?? getLuxuryUpkeepReduction(state);
    for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
      const def = LUXURY_RESOURCES[i];
      if (
        (def.upkeepPerSettlerPerSecond ?? 0) > 0 &&
        (state.resources?.[def.id] ?? 0) > EPSILON
      ) {
        rates[def.id] = roundResource(
          (rates[def.id] ?? 0) - population * def.upkeepPerSettlerPerSecond * (1 - luxuryReduction),
        );
      }
    }
  }

  return rates;
}

/**
 * Compute the maximum number of active units of `buildingId` sustainable
 * solely from pre-converter net input production rates.
 */
export function getMaxSustainableActiveBuildings(state, buildingId, baseRates = null) {
  const building = BUILDINGS[buildingId];
  if (!building || building.toggleable !== true) return 0;

  const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
  if (owned <= 0) return 0;

  const rates = baseRates ?? getBaseResourceRates(state);
  let maxUnits = owned;
  for (const [resourceId, perUnit] of Object.entries(building.consumptionPerSecond ?? {})) {
    if (perUnit <= 0) continue;
    const availRate = rates[resourceId] ?? 0;
    if (availRate < -EPSILON) {
      return 0;
    }
    maxUnits = Math.min(maxUnits, Math.floor((availRate + EPSILON) / perUnit));
  }
  return Math.max(0, maxUnits);
}

function isConverterStarving(state, def, active, rates) {
  for (const [resourceId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
    if (perUnit <= 0) continue;
    const netPerTick = ((rates[resourceId] ?? 0) - active * perUnit) / TICKS_PER_SECOND;
    if ((state.resources?.[resourceId] ?? 0) + netPerTick < -EPSILON) {
      return true;
    }
  }
  return false;
}

function applyConverterRates(rates, def, units, multipliers, prodMap = null) {
  for (const [resourceId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
    if (perUnit <= 0) continue;
    rates[resourceId] = roundResource((rates[resourceId] ?? 0) - units * perUnit);
  }
  for (const [resourceId, perSecond] of Object.entries(prodMap ?? def.productionPerSecond ?? {})) {
    if (perSecond <= 0) continue;
    rates[resourceId] = roundResource(
      (rates[resourceId] ?? 0) + units * perSecond * (multipliers[resourceId] ?? 1),
    );
  }
}

/**
 * Compute net per-second production rates for all defined resources.
 */
export function getResourceRates(state, derived = null) {
  const rates = derived?.baseRates
    ? { ...derived.baseRates }
    : getBaseResourceRates(state, derived);
  if (TOGGLEABLE_BUILDING_IDS.length === 0) {
    return rates;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const buildingProdCache = derived?.buildingProd ?? null;

  for (const buildingId of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
    const active = clamp(state.activeBuildings?.[buildingId] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, buildingId, { caps, baseRates: rates, buildingProd: buildingProdCache })) {
      continue;
    }

    const effectiveActive = isConverterStarving(state, def, active, rates)
      ? Math.min(active, getMaxSustainableActiveBuildings(state, buildingId, rates))
      : active;
    if (effectiveActive <= 0) continue;

    applyConverterRates(
      rates,
      def,
      effectiveActive,
      multipliers,
      buildingProdCache?.[buildingId] ?? getBuildingProductionPerSecond(state, buildingId),
    );
  }

  return rates;
}

/**
 * Compute seconds remaining until a resource reaches its storage cap,
 * returning 0 if full or null if the resource has no finite positive cap or positive rate.
 */
export function getTimeToCapSeconds(state, resourceId, derived = null) {
  const amount = state.resources?.[resourceId] ?? 0;
  const cap = (derived?.caps ?? getResourceCaps(state))[resourceId];
  const rate = (derived?.rates ?? getResourceRates(state))[resourceId] ?? 0;

  if (!Number.isFinite(cap) || cap <= 0) {
    return null;
  }

  const remaining = cap - amount;
  if (remaining <= 1e-6) {
    return 0;
  }
  if (rate <= 0) {
    return null;
  }

  return remaining / rate;
}

/**
 * Compute seconds remaining until a resource is depleted under a negative rate,
 * returning 0 if already empty or null if the rate is non-negative.
 */
export function getTimeToEmptySeconds(state, resourceId, derived = null) {
  const amount = state.resources?.[resourceId] ?? 0;
  const rate = (derived?.rates ?? getResourceRates(state))[resourceId] ?? 0;

  if (rate >= 0) {
    return null;
  }
  if (amount <= 1e-6) {
    return 0;
  }

  return amount / -rate;
}

/**
 * Compute time remaining until `cost` is affordable given current caps and rates.
 * Returns { status: 'ready' | 'waiting' | 'stalled' | 'capped', seconds: number | null }.
 */
export function getTimeToAfford(state, cost, derived = null) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const rates = derived?.rates ?? getResourceRates(state);

  let maxSeconds = 0;
  let capped = false;
  let stalled = false;

  for (const [resourceId, required] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId];
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      capped = true;
      continue;
    }

    const rate = rates[resourceId] ?? 0;
    if (rate <= 0) {
      stalled = true;
      continue;
    }

    maxSeconds = Math.max(maxSeconds, deficit / rate);
  }

  if (capped) {
    return { status: 'capped', seconds: null };
  }
  if (stalled) {
    return { status: 'stalled', seconds: null };
  }
  if (maxSeconds === 0) {
    return { status: 'ready', seconds: 0 };
  }
  return { status: 'waiting', seconds: maxSeconds };
}

/**
 * Compute the maximum number of units of `buildingId` purchasable under current resource caps,
 * or null if the building cost is not bounded by any finite resource cap.
 */
export function getBuildingMaxCount(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const currentCaps = derived?.caps ?? getResourceCaps(state);
  const hasBoundedCost = Object.entries(building.baseCost).some(
    ([resourceId, baseAmount]) => baseAmount > 0 && Number.isFinite(currentCaps[resourceId]),
  );
  if (!hasBoundedCost) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  const storageMult = getBuildingStorageMultiplier(state, buildingId);
  const baseCapsWithoutSelf = {};
  for (const resourceId of Object.keys(building.baseCost)) {
    const currentCap = currentCaps[resourceId];
    if (!Number.isFinite(currentCap)) {
      baseCapsWithoutSelf[resourceId] = Infinity;
    } else {
      const selfBonus = (building.storageBonus?.[resourceId] ?? 0) * storageMult;
      baseCapsWithoutSelf[resourceId] = Math.max(0, roundResource(currentCap - owned * selfBonus));
    }
  }

  for (let count = 0; ; count += 1) {
    const cost = getBuildingCost(buildingId, count, state);
    for (const [resourceId, required] of Object.entries(cost)) {
      const baseCap = baseCapsWithoutSelf[resourceId];
      if (Number.isFinite(baseCap)) {
        const selfBonus = (building.storageBonus?.[resourceId] ?? 0) * storageMult;
        const capAtCount = Math.max(0, roundResource(baseCap + count * selfBonus));
        if (required > capAtCount + EPSILON) {
          return count;
        }
      }
    }
    if (building.costRatio <= 1) {
      return null;
    }
  }
}

/**
 * Compute total time remaining to reach the cap-limited maximum count of `buildingId`.
 * Returns { status: 'waiting' | 'maxed' | 'stalled' | 'unbounded', seconds: number | null, maxCount: number | null }.
 */
export function getTimeToMaxBuilding(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount =
    derived?.maxCount !== undefined
      ? derived.maxCount
      : getBuildingMaxCount(state, buildingId, derived);
  if (maxCount === null) {
    return { status: 'unbounded', seconds: null, maxCount: null };
  }

  const initialOwned = state.buildings?.[buildingId] ?? 0;
  const simState = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
  };
  let totalSeconds = 0;

  while ((simState.buildings[buildingId] ?? 0) < maxCount) {
    const owned = simState.buildings[buildingId] ?? 0;
    const cost = getBuildingCost(buildingId, owned, simState);
    const isInitial = totalSeconds === 0 && owned === initialOwned;
    const simCaps = isInitial && derived?.caps ? derived.caps : getResourceCaps(simState);
    const simRates = isInitial && derived?.rates ? derived.rates : getResourceRates(simState);
    const afford = getTimeToAfford(simState, cost, { caps: simCaps, rates: simRates });

    if (afford.status === 'capped') {
      break;
    }
    if (afford.status === 'stalled') {
      return { status: 'stalled', seconds: null, maxCount };
    }
    if (afford.status === 'waiting' && afford.seconds > 0) {
      for (const [resourceId, rate] of Object.entries(simRates)) {
        const before = simState.resources[resourceId] ?? 0;
        const cap = simCaps[resourceId] ?? Infinity;
        simState.resources[resourceId] = clamp(before + rate * afford.seconds, 0, cap);
      }
      totalSeconds += afford.seconds;
    }

    for (const [resourceId, amount] of Object.entries(cost)) {
      const before = simState.resources[resourceId] ?? 0;
      simState.resources[resourceId] = Math.max(0, before - amount);
    }
    simState.buildings[buildingId] = owned + 1;
  }

  if (totalSeconds <= EPSILON) {
    return { status: 'maxed', seconds: 0, maxCount };
  }
  return { status: 'waiting', seconds: totalSeconds, maxCount };
}

/**
 * Compute normalized bottleneck affordability progress in [0, 1] for `cost`.
 */
export function getCostProgress(state, cost) {
  let minRatio = 1;
  for (const [resourceId, required] of Object.entries(cost)) {
    if (required <= 0) continue;
    const available = state.resources?.[resourceId] ?? 0;
    minRatio = Math.min(minRatio, clamp(available / required, 0, 1));
  }
  return minRatio;
}

/**
 * Compute count-based progress in [0, 1] toward the cap-limited maximum of `buildingId`,
 * incorporating fractional affordability progress toward the next unit, or null if unbounded.
 */
export function getBuildingMaxProgress(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount =
    derived?.maxCount !== undefined
      ? derived.maxCount
      : getBuildingMaxCount(state, buildingId, derived);
  if (maxCount === null) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  if (maxCount <= 0 || owned >= maxCount) {
    return 1;
  }

  const nextProgress =
    derived?.nextProgress !== undefined
      ? derived.nextProgress
      : getCostProgress(state, getBuildingCost(buildingId, owned, state));
  return clamp((owned + nextProgress) / maxCount, 0, 1);
}

/**
 * Check whether the current state has enough resources to pay `cost`.
 */
export function canAfford(state, cost) {
  for (const [resourceId, amount] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    if (available + EPSILON < amount) {
      return false;
    }
  }
  return true;
}

/**
 * Check whether `recipeId` has room under resource caps for at least one output.
 */
export function hasRecipeOutputRoom(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  const outputs = derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, derived);
  for (const [resourceId, gain] of Object.entries(outputs)) {
    if (gain <= 0) continue;
    const current = state.resources?.[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    if (current < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `recipeId` is unlocked in the given state.
 */
export function isRecipeUnlocked(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  return isRequirementMet(state, recipe.requires);
}

/**
 * Compute maximum number of times `recipeId` can currently be crafted in bulk.
 */
export function getMaxCraftCount(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe || !isRecipeUnlocked(state, recipeId)) return 0;

  const caps = derived?.caps ?? getResourceCaps(state);
  if (!hasRecipeOutputRoom(state, recipeId, { caps, recipeOutputs: derived?.recipeOutputs, craftMultiplier: derived?.craftMultiplier })) {
    return 0;
  }

  const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  let maxByInputs = Infinity;
  for (const [resourceId, required] of Object.entries(inputs)) {
    if (required <= 0) continue;
    const available = state.resources?.[resourceId] ?? 0;
    maxByInputs = Math.min(maxByInputs, Math.floor((available + EPSILON) / required));
  }
  if (!Number.isFinite(maxByInputs) || maxByInputs <= 0) {
    return 0;
  }

  const outputs = derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, derived);
  let allOutputsCapped = true;
  let maxByRoom = 0;
  for (const [resourceId, gain] of Object.entries(outputs)) {
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      allOutputsCapped = false;
      break;
    }
    const current = state.resources?.[resourceId] ?? 0;
    const room = Math.max(0, cap - current - EPSILON);
    if (room > 0) {
      maxByRoom = Math.max(maxByRoom, Math.ceil(room / gain));
    }
  }

  return allOutputsCapped ? Math.min(maxByInputs, maxByRoom) : maxByInputs;
}

/**
 * Check whether `recipeId` can be crafted with current unlock status, resources, and storage room.
 */
export function canCraftRecipe(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  return (
    isRecipeUnlocked(state, recipeId) &&
    canAfford(state, inputs) &&
    hasRecipeOutputRoom(state, recipeId, derived)
  );
}

/**
 * Compute all autoplay input reserves in a single pass across unlocked buildings,
 * technologies, upgrades, and active luxuries so auto-crafting never starves consumers.
 */
export function getAutoplayRecipeInputReserves(state, caps = null) {
  const resolvedCaps = caps ?? getResourceCaps(state);
  const reserves = {};

  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const buildingId = BUILDING_IDS[i];
    if (!isBuildingUnlocked(state, buildingId)) continue;
    const owned = state.buildings?.[buildingId] ?? 0;
    const cost = getBuildingCost(buildingId, owned, state);
    for (const resourceId in cost) {
      const required = cost[resourceId];
      const cap = resolvedCaps[resourceId] ?? Infinity;
      if (
        required > (reserves[resourceId] ?? 0) &&
        (!Number.isFinite(cap) || required <= cap + EPSILON)
      ) {
        reserves[resourceId] = required;
      }
    }
  }

  for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
    const [techId, def] = TECH_ENTRIES[i];
    if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
    for (const resourceId in def.cost) {
      const required = def.cost[resourceId];
      const cap = resolvedCaps[resourceId] ?? Infinity;
      if (
        required > (reserves[resourceId] ?? 0) &&
        (!Number.isFinite(cap) || required <= cap + EPSILON)
      ) {
        reserves[resourceId] = required;
      }
    }
  }

  for (let i = 0; i < UPGRADE_ENTRIES.length; i += 1) {
    const [upgradeId, def] = UPGRADE_ENTRIES[i];
    if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
    for (const resourceId in def.cost) {
      const required = def.cost[resourceId];
      const cap = resolvedCaps[resourceId] ?? Infinity;
      if (
        required > (reserves[resourceId] ?? 0) &&
        (!Number.isFinite(cap) || required <= cap + EPSILON)
      ) {
        reserves[resourceId] = required;
      }
    }
  }

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    if ((reserves[id] ?? 0) < 1) {
      reserves[id] = 1;
    }
  }

  return reserves;
}

/**
 * Compute the autoplay reserve required for `resourceId` so auto-crafting does not starve
 * unlocked buildings, technologies, upgrades, or active luxury morale.
 */
export function getAutoplayRecipeInputReserve(state, resourceId, caps = null) {
  return getAutoplayRecipeInputReserves(state, caps)[resourceId] ?? 0;
}

/**
 * Compute the effective input thresholds required for autoplay to craft `recipeId`,
 * ensuring each input is either at storage cap or has enough surplus above consumer reserves.
 */
export function getAutoplayRecipeThresholdCost(state, recipeId, caps = null, reserves = null) {
  const resolvedCaps = caps ?? getResourceCaps(state);
  const resolvedReserves = reserves ?? getAutoplayRecipeInputReserves(state, resolvedCaps);
  const inputs = getRecipeInputs(state, recipeId);
  const thresholds = {};
  for (const [resourceId, inputCost] of Object.entries(inputs)) {
    const cap = resolvedCaps[resourceId] ?? Infinity;
    const reserve = resolvedReserves[resourceId] ?? 0;
    const rawThreshold = roundResource(inputCost + reserve);
    thresholds[resourceId] = Number.isFinite(cap) ? Math.min(cap, rawThreshold) : rawThreshold;
  }
  return thresholds;
}

/**
 * Return true if `recipeId` shares an input with a higher-priority enabled recipe whose
 * non-shared inputs are already at threshold and whose shared-input threshold is higher
 * (e.g. preventing auto-crafted `craftPlate` from starving `craftSteel` when Coal is ready).
 */
function isInputReservedForHigherPriorityRecipe(
  state,
  recipeId,
  autoplay,
  caps,
  reserves,
  craftMultiplier,
  derived = null,
) {
  if (!autoplay?.recipes || typeof autoplay.recipes !== 'object') {
    return false;
  }
  const higherIds = HIGHER_PRIORITY_SHARED_INPUT_RECIPES[recipeId];
  if (!higherIds || higherIds.length === 0) {
    return false;
  }

  const thisThreshold =
    derived?.recipeThresholds?.[recipeId] ??
    getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves);
  const thisInputs = Object.keys(thisThreshold);
  if (thisInputs.length === 0) {
    return false;
  }

  const recipeInputsCache = derived?.recipeInputs ?? null;
  const recipeOutputsCache = derived?.recipeOutputs ?? null;
  const recipeThresholdsCache = derived?.recipeThresholds ?? null;

  for (let i = 0; i < higherIds.length; i += 1) {
    const otherId = higherIds[i];
    if (autoplay.recipes[otherId] !== true || !isRecipeUnlocked(state, otherId)) continue;
    if (
      !hasRecipeOutputRoom(state, otherId, {
        caps,
        craftMultiplier,
        recipeOutputs: recipeOutputsCache,
      })
    ) {
      continue;
    }

    const otherRawInputs = recipeInputsCache?.[otherId] ?? getRecipeInputs(state, otherId);
    let fitsCap = true;
    for (const [r, amt] of Object.entries(otherRawInputs)) {
      const cap = caps[r] ?? Infinity;
      if (Number.isFinite(cap) && amt > cap + EPSILON) {
        fitsCap = false;
        break;
      }
    }
    if (!fitsCap) continue;

    const otherThreshold =
      recipeThresholdsCache?.[otherId] ??
      getAutoplayRecipeThresholdCost(state, otherId, caps, reserves);
    let hasHigherShared = false;
    let nonSharedReady = true;
    for (const [r, otherNeed] of Object.entries(otherThreshold)) {
      if (Object.hasOwn(thisThreshold, r)) {
        const cap = caps[r] ?? Infinity;
        if (
          otherNeed > thisThreshold[r] + EPSILON &&
          (!Number.isFinite(cap) || otherNeed <= cap + EPSILON)
        ) {
          hasHigherShared = true;
        }
      } else if ((state.resources?.[r] ?? 0) + EPSILON < otherNeed) {
        nonSharedReady = false;
        break;
      }
    }

    if (hasHigherShared && nonSharedReady) {
      return true;
    }
  }

  return false;
}

/**
 * Check whether `recipeId` is eligible to craft under autoplay's consumer-aware reserve policy.
 */
export function canAutoplayCraftRecipe(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe || !isRecipeUnlocked(state, recipeId)) return false;
  const caps = derived?.caps ?? getResourceCaps(state);
  if (!hasRecipeOutputRoom(state, recipeId, derived ?? { caps })) return false;
  const rawInputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  if (!canAfford(state, rawInputs)) return false;
  const threshold =
    derived?.recipeThresholds?.[recipeId] ??
    getAutoplayRecipeThresholdCost(state, recipeId, caps, derived?.reserves);
  if (!canAfford(state, threshold)) {
    return false;
  }
  if (
    derived?.autoplay &&
    isInputReservedForHigherPriorityRecipe(
      state,
      recipeId,
      derived.autoplay,
      caps,
      derived.reserves,
      derived.craftMultiplier,
      derived,
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Check whether `expeditionId` is unlocked in the given state.
 */
export function isExpeditionUnlocked(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;
  return isRequirementMet(state, expedition.requires);
}

/**
 * Check whether `expeditionId` has room under resource caps for at least one yield.
 */
export function hasExpeditionOutputRoom(state, expeditionId, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  for (const [resourceId, gain] of Object.entries(expedition.yields)) {
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    const current = state.resources?.[resourceId] ?? 0;
    if (current < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `expeditionId` is unlocked, affordable, and has storage room for yields.
 */
export function canLaunchExpedition(state, expeditionId, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;
  return (
    isExpeditionUnlocked(state, expeditionId) &&
    canAfford(state, expedition.cost) &&
    hasExpeditionOutputRoom(state, expeditionId, derived)
  );
}

/**
 * Create a default, JSON-serializable AutoplayConfig.
 */
export function createDefaultAutoplay(defaultEnabled = false) {
  const value = Boolean(defaultEnabled);
  const buildings = {};
  const activeBuildings = {};
  for (const [id, def] of Object.entries(BUILDINGS)) {
    buildings[id] = value;
    if (def.toggleable === true) {
      activeBuildings[id] = value;
    }
  }
  const recipes = {};
  for (const id of Object.keys(RECIPES)) {
    recipes[id] = value;
  }
  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = value;
  }
  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = value;
  }
  const upgrades = {};
  for (const id of Object.keys(UPGRADES)) {
    upgrades[id] = value;
  }
  const expeditions = {};
  for (const id of Object.keys(EXPEDITIONS)) {
    expeditions[id] = value;
  }
  return { buildings, activeBuildings, recipes, jobs, technologies, upgrades, expeditions };
}

/**
 * Summarize enabled autoplay flags across all buildings, active buildings,
 * recipes, jobs, technologies, upgrades, and expeditions.
 */
export function getAutoplaySummary(autoplay) {
  const sections = [
    [BUILDINGS, autoplay?.buildings],
    [TOGGLEABLE_BUILDINGS, autoplay?.activeBuildings],
    [RECIPES, autoplay?.recipes],
    [JOBS, autoplay?.jobs],
    [TECHNOLOGIES, autoplay?.technologies],
    [UPGRADES, autoplay?.upgrades],
    [EXPEDITIONS, autoplay?.expeditions],
  ];

  let total = 0;
  let enabled = 0;
  for (const [defs, flags] of sections) {
    for (const id of Object.keys(defs)) {
      total += 1;
      if (flags?.[id] === true) {
        enabled += 1;
      }
    }
  }

  return {
    total,
    enabled,
    anyEnabled: enabled > 0,
    allEnabled: total > 0 && enabled === total,
    partial: enabled > 0 && enabled < total,
  };
}

/**
 * Return true if buying one more `buildingId` would make any non-luxury resource's net rate
 * negative or worsen an already-negative net rate (accounting for auto-assigned
 * Farmers when enabled and unlocked).
 */
export function wouldBuildingMakeRateNegative(
  state,
  buildingId,
  autoplay = null,
  derived = null,
) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;
  if (!(building.housing > 0) && (building.toggleable === true || !building.consumptionPerSecond)) {
    return false;
  }

  const beforeRates = derived?.rates ?? getResourceRates(state);
  const afterState = {
    ...state,
    buildings: {
      ...state.buildings,
      [building.id]: (state.buildings?.[building.id] ?? 0) + 1,
    },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
  };

  const targetJobs = computeAutoplayJobTargets(afterState, autoplay);
  if (targetJobs) {
    afterState.jobs = targetJobs;
  }
  const targetActive = computeAutoplayActiveBuildingTargets(afterState, autoplay);
  if (targetActive) {
    afterState.activeBuildings = targetActive;
  }

  const afterRates = getResourceRates(afterState);

  for (let i = 0; i < RESOURCE_ENTRIES.length; i += 1) {
    const [resourceId, def] = RESOURCE_ENTRIES[i];
    if (def.luxury === true) continue;
    const before = beforeRates[resourceId] ?? 0;
    const after = afterRates[resourceId] ?? 0;
    if (after < -EPSILON && after < before - EPSILON) {
      return true;
    }
  }
  return false;
}

function tryBuyBuilding(next, buildingId, source, events) {
  const building = BUILDINGS[buildingId];
  if (!building || !isBuildingUnlocked(next, building.id)) return false;

  const currentCount = next.buildings[building.id] ?? 0;
  const cost = getBuildingCost(building.id, currentCount, next);
  if (!canAfford(next, cost)) return false;

  for (const [resourceId, amount] of Object.entries(cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }

  const newCount = currentCount + 1;
  next.buildings[building.id] = newCount;
  events.push({
    type: 'BUILDING_PURCHASED',
    buildingId: building.id,
    count: newCount,
    cost,
    source,
  });
  return true;
}

function trySetBuildingActive(next, buildingId, delta, source, events) {
  const building = BUILDINGS[buildingId];
  if (!building || building.toggleable !== true || !Number.isInteger(delta) || delta === 0) {
    return false;
  }

  const owned = Math.max(0, next.buildings?.[building.id] ?? 0);
  const current = clamp(next.activeBuildings?.[building.id] ?? 0, 0, owned);
  const target = clamp(current + delta, 0, owned);
  const actualDelta = target - current;
  if (actualDelta === 0) {
    return false;
  }

  next.activeBuildings[building.id] = target;
  events.push({
    type: 'BUILDING_TOGGLED',
    buildingId: building.id,
    delta: actualDelta,
    active: target,
    owned,
    source,
  });
  return true;
}

function tryCraftRecipe(next, recipeId, source, events, requestedCount = 1, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe || !Number.isInteger(requestedCount) || requestedCount <= 0) {
    return false;
  }

  const caps = derived?.caps ?? getResourceCaps(next);
  const craftDerived = derived ? { ...derived, caps } : { caps };
  if (!canCraftRecipe(next, recipe.id, craftDerived)) {
    return false;
  }

  const actualCount = Math.min(requestedCount, getMaxCraftCount(next, recipe.id, craftDerived));
  if (actualCount <= 0) {
    return false;
  }

  const unitInputs = derived?.recipeInputs?.[recipe.id] ?? getRecipeInputs(next, recipe.id);
  const unitOutputs =
    derived?.recipeOutputs?.[recipe.id] ?? getRecipeOutputs(next, recipe.id, craftDerived);
  const totalInputs = {};
  const totalOutputs = {};

  for (const [resourceId, amount] of Object.entries(unitInputs)) {
    const total = roundResource(amount * actualCount);
    totalInputs[resourceId] = total;
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - total));
  }
  for (const [resourceId, gain] of Object.entries(unitOutputs)) {
    const total = roundResource(gain * actualCount);
    totalOutputs[resourceId] = total;
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + total, 0, cap));
  }

  const event = {
    type: 'RECIPE_CRAFTED',
    recipeId: recipe.id,
    inputs: totalInputs,
    outputs: totalOutputs,
    source,
  };
  if (actualCount > 1) {
    event.count = actualCount;
  }
  events.push(event);
  return true;
}

function tryAssignJob(next, jobId, delta, source, events) {
  const job = JOBS[jobId];
  if (!job || !Number.isInteger(delta) || delta === 0) return false;
  if (delta > 0 && !isJobUnlocked(next, job.id)) return false;

  const currentAssigned = next.jobs[job.id] ?? 0;
  const actual =
    delta > 0 ? Math.min(delta, getIdleSettlers(next)) : -Math.min(-delta, currentAssigned);
  if (actual === 0) return false;

  const updatedAssigned = currentAssigned + actual;
  next.jobs[job.id] = updatedAssigned;
  events.push({
    type: 'JOB_ASSIGNED',
    jobId: job.id,
    delta: actual,
    assigned: updatedAssigned,
    source,
  });
  return true;
}

function tryResearchTech(next, techId, source, events) {
  const tech = TECHNOLOGIES[techId];
  if (!tech || !canResearchTech(next, tech.id)) return false;

  for (const [resourceId, amount] of Object.entries(tech.cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }

  next.technologies[tech.id] = true;
  events.push({
    type: 'TECH_RESEARCHED',
    techId: tech.id,
    cost: tech.cost,
    source,
  });
  return true;
}

function tryBuyUpgrade(next, upgradeId, source, events) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade || !canBuyUpgrade(next, upgrade.id)) return false;

  for (const [resourceId, amount] of Object.entries(upgrade.cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }

  next.upgrades[upgrade.id] = true;
  events.push({
    type: 'UPGRADE_PURCHASED',
    upgradeId: upgrade.id,
    cost: upgrade.cost,
    source,
  });
  return true;
}

function tryLaunchExpedition(next, expeditionId, source, events, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;

  const caps = derived?.caps ?? getResourceCaps(next);
  if (!canLaunchExpedition(next, expedition.id, { caps })) return false;

  const yields = getExpeditionYields(next, expedition.id);
  for (const [resourceId, amount] of Object.entries(expedition.cost)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }
  for (const [resourceId, gain] of Object.entries(yields)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + gain, 0, cap));
  }

  events.push({
    type: 'EXPEDITION_LAUNCHED',
    expeditionId: expedition.id,
    cost: expedition.cost,
    yields,
    source,
  });
  return true;
}

/**
 * Compute target job assignments when rebalancing idle settlers and workers
 * in enabled, unlocked jobs equally, prioritizing extra Farmers if needed to
 * avoid a net food deficit. Returns null if no enabled jobs are unlocked.
 */
export function computeAutoplayJobTargets(state, autoplay) {
  if (!autoplay?.jobs || typeof autoplay.jobs !== 'object') {
    return null;
  }

  const enabledJobs = Object.keys(JOBS).filter(
    (jobId) => autoplay.jobs[jobId] === true && isJobUnlocked(state, jobId),
  );
  if (enabledJobs.length === 0) {
    return null;
  }

  const targetJobs = {};
  for (const jobId of Object.keys(JOBS)) {
    targetJobs[jobId] = state.jobs?.[jobId] ?? 0;
  }

  let totalPool = getIdleSettlers(state);
  for (const jobId of enabledJobs) {
    totalPool += targetJobs[jobId];
    targetJobs[jobId] = 0;
  }

  if (totalPool <= 0) {
    return targetJobs;
  }

  const farmerIdx = enabledJobs.indexOf('farmer');
  const farmerEnabled = farmerIdx !== -1;
  let minFarmers = 0;

  if (farmerEnabled) {
    const draft = { ...state, jobs: targetJobs };
    const baseFoodRate = getResourceRates(draft).food ?? 0;
    if (baseFoodRate < -EPSILON) {
      const farmerMult = getJobMultipliers(draft).farmer ?? 1;
      const farmerOutput =
        (JOBS.farmer.productionPerSecond.food ?? 0) *
        farmerMult *
        getMorale(draft) *
        (getResourceMultipliers(draft).food ?? 1);
      if (farmerOutput > EPSILON) {
        minFarmers = Math.min(totalPool, Math.max(0, Math.ceil((-baseFoodRate - EPSILON) / farmerOutput)));
        targetJobs.farmer = minFarmers;
        while (minFarmers < totalPool && (getResourceRates(draft).food ?? 0) < -EPSILON) {
          minFarmers += 1;
          targetJobs.farmer = minFarmers;
        }
        while (minFarmers > 0) {
          targetJobs.farmer = minFarmers - 1;
          if ((getResourceRates(draft).food ?? 0) >= -EPSILON) {
            minFarmers -= 1;
          } else {
            targetJobs.farmer = minFarmers;
            break;
          }
        }
      }
    }
  }

  const count = enabledJobs.length;
  const baseShare = Math.floor(totalPool / count);
  const remainder = totalPool % count;
  const equalFarmerShare = farmerEnabled ? baseShare + (farmerIdx < remainder ? 1 : 0) : 0;

  if (!farmerEnabled || minFarmers <= equalFarmerShare) {
    for (let i = 0; i < count; i += 1) {
      targetJobs[enabledJobs[i]] = baseShare + (i < remainder ? 1 : 0);
    }
  } else {
    targetJobs.farmer = minFarmers;
    const otherJobs = enabledJobs.filter((jobId) => jobId !== 'farmer');
    const remainingPool = totalPool - minFarmers;
    if (otherJobs.length > 0 && remainingPool > 0) {
      const otherBase = Math.floor(remainingPool / otherJobs.length);
      const otherRem = remainingPool % otherJobs.length;
      for (let i = 0; i < otherJobs.length; i += 1) {
        targetJobs[otherJobs[i]] = otherBase + (i < otherRem ? 1 : 0);
      }
    }
  }

  return targetJobs;
}

function needsAutoplayJobRebalance(state, autoplay) {
  const targetJobs = computeAutoplayJobTargets(state, autoplay);
  if (!targetJobs) return false;

  for (const jobId of Object.keys(JOBS)) {
    if ((state.jobs?.[jobId] ?? 0) !== (targetJobs[jobId] ?? 0)) {
      return true;
    }
  }
  return false;
}

function runAutoplayJobs(next, autoplay, events) {
  const targetJobs = computeAutoplayJobTargets(next, autoplay);
  if (!targetJobs) {
    return false;
  }

  let changed = false;
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    const jobId = JOB_IDS[i];
    const before = next.jobs[jobId] ?? 0;
    const after = targetJobs[jobId] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      next.jobs[jobId] = after;
      changed = true;
      events.push({
        type: 'JOB_ASSIGNED',
        jobId,
        delta,
        assigned: after,
        source: 'autoplay',
      });
    }
  }
  return changed;
}

/**
 * Compute target active counts for toggleable buildings enabled in `autoplay.activeBuildings`,
 * preserving current active counts while output storage is full.
 */
export function computeAutoplayActiveBuildingTargets(state, autoplay, derived = null) {
  if (!autoplay?.activeBuildings || typeof autoplay.activeBuildings !== 'object') {
    return null;
  }

  const hasEnabled = TOGGLEABLE_BUILDING_IDS.some(
    (id) => autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id),
  );
  if (!hasEnabled) {
    return null;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRatesSource = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
  const buildingProdCache = derived?.buildingProd ?? null;
  const runningRates = { ...baseRatesSource };
  const targets = {};

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    let nextActive = current;

    if (autoplay.activeBuildings[id] === true && isBuildingUnlocked(state, id)) {
      if (hasBuildingOutputRoom(state, id, { caps, baseRates: runningRates, buildingProd: buildingProdCache })) {
        nextActive = getMaxSustainableActiveBuildings(state, id, runningRates);
      }
    }

    targets[id] = nextActive;
    if (
      nextActive > 0 &&
      hasBuildingOutputRoom(state, id, { caps, baseRates: runningRates, buildingProd: buildingProdCache })
    ) {
      const effectiveActive = isConverterStarving(state, def, nextActive, runningRates)
        ? Math.min(nextActive, getMaxSustainableActiveBuildings(state, id, runningRates))
        : nextActive;
      if (effectiveActive > 0) {
        applyConverterRates(
          runningRates,
          def,
          effectiveActive,
          multipliers,
          buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id),
        );
      }
    }
  }

  return targets;
}

function needsAutoplayActiveBuildingRebalance(state, autoplay, derived = null) {
  const targets = computeAutoplayActiveBuildingTargets(state, autoplay, derived);
  if (!targets) return false;

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const current = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (current !== (targets[id] ?? 0)) {
      return true;
    }
  }
  return false;
}

function runAutoplayActiveBuildings(next, autoplay, events, derived = null) {
  const targets = computeAutoplayActiveBuildingTargets(next, autoplay, derived);
  if (!targets) {
    return false;
  }

  let changed = false;
  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const owned = Math.max(0, next.buildings?.[id] ?? 0);
    const before = clamp(next.activeBuildings?.[id] ?? 0, 0, owned);
    const after = targets[id] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      next.activeBuildings[id] = after;
      changed = true;
      events.push({
        type: 'BUILDING_TOGGLED',
        buildingId: id,
        delta,
        active: after,
        owned,
        source: 'autoplay',
      });
    }
  }
  return changed;
}

function hasStarvingActiveBuilding(state, derived = null) {
  if (TOGGLEABLE_BUILDING_IDS.length === 0) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRatesSource = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
  const buildingProdCache = derived?.buildingProd ?? null;
  const runningRates = { ...baseRatesSource };

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates: runningRates, buildingProd: buildingProdCache })) {
      continue;
    }

    if (isConverterStarving(state, def, active, runningRates)) {
      return true;
    }
    applyConverterRates(
      runningRates,
      def,
      active,
      multipliers,
      buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id),
    );
  }

  return false;
}

function resolveStarvingBuildings(next, events, derived = null) {
  if (TOGGLEABLE_BUILDING_IDS.length === 0) return false;

  const caps = derived?.caps ?? getResourceCaps(next);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(next);
  const buildingProdCache = derived?.buildingProd ?? null;
  const runningRates = derived?.baseRates
    ? { ...derived.baseRates }
    : getBaseResourceRates(next, { multipliers });
  let starved = false;

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, next.buildings?.[id] ?? 0);
    const active = clamp(next.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(next, id, { caps, baseRates: runningRates, buildingProd: buildingProdCache })) {
      continue;
    }

    let nextActive = active;
    if (isConverterStarving(next, def, active, runningRates)) {
      nextActive = Math.min(active, getMaxSustainableActiveBuildings(next, id, runningRates));
      next.activeBuildings[id] = nextActive;
      starved = true;
      events.push({
        type: 'BUILDING_TOGGLED',
        buildingId: id,
        delta: nextActive - active,
        active: nextActive,
        owned,
        reason: 'starved',
        source: 'player',
      });
    }

    if (nextActive > 0) {
      applyConverterRates(
        runningRates,
        def,
        nextActive,
        multipliers,
        buildingProdCache?.[id] ?? getBuildingProductionPerSecond(next, id),
      );
    }
  }

  return starved;
}

function runTick(state, actions = [], autoplay = null, initialDerived = null) {
  const next = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
  };
  const events = [];
  let structureChanged = actions.length > 0;
  let ratesDirty = actions.length > 0;
  let resourcesChanged = actions.length > 0;
  const initialLuxuryMask = initialDerived ? getActiveLuxuryMask(next) : null;

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    if (action.type === 'BUY_BUILDING') {
      tryBuyBuilding(next, action.buildingId, 'player', events);
    } else if (action.type === 'SET_BUILDING_ACTIVE') {
      trySetBuildingActive(next, action.buildingId, action.delta, 'player', events);
    } else if (action.type === 'CRAFT_RECIPE') {
      tryCraftRecipe(next, action.recipeId, 'player', events, action.count ?? 1);
    } else if (action.type === 'ASSIGN_JOB') {
      tryAssignJob(next, action.jobId, action.delta, 'player', events);
    } else if (action.type === 'RESEARCH_TECH') {
      tryResearchTech(next, action.techId, 'player', events);
    } else if (action.type === 'BUY_UPGRADE') {
      tryBuyUpgrade(next, action.upgradeId, 'player', events);
    } else if (action.type === 'LAUNCH_EXPEDITION') {
      tryLaunchExpedition(next, action.expeditionId, 'player', events);
    }
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    for (let i = 0; i < TECH_IDS.length; i += 1) {
      const techId = TECH_IDS[i];
      if (autoplay.technologies[techId] === true && tryResearchTech(next, techId, 'autoplay', events)) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
      const upgradeId = UPGRADE_IDS[i];
      if (autoplay.upgrades[upgradeId] === true && tryBuyUpgrade(next, upgradeId, 'autoplay', events)) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (let i = 0; i < BUILDING_IDS.length; i += 1) {
      const buildingId = BUILDING_IDS[i];
      if (autoplay.buildings[buildingId] !== true || !isBuildingUnlocked(next, buildingId)) {
        continue;
      }
      const owned = next.buildings[buildingId] ?? 0;
      const buildingDerived = !structureChanged && !ratesDirty ? initialDerived : null;
      const cost =
        !structureChanged && initialDerived?.buildingCosts
          ? initialDerived.buildingCosts[buildingId]
          : getBuildingCost(buildingId, owned, next);
      if (
        canAfford(next, cost) &&
        !wouldBuildingMakeRateNegative(next, buildingId, autoplay, buildingDerived) &&
        tryBuyBuilding(next, buildingId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
      }
    }
  }

  if (
    autoplay?.jobs &&
    typeof autoplay.jobs === 'object' &&
    (structureChanged || initialDerived?.jobsBalanced !== true)
  ) {
    if (runAutoplayJobs(next, autoplay, events)) {
      ratesDirty = true;
    }
  }

  if (autoplay?.activeBuildings && typeof autoplay.activeBuildings === 'object') {
    const activeDerived = !structureChanged && !ratesDirty ? initialDerived : null;
    if (runAutoplayActiveBuildings(next, autoplay, events, activeDerived)) {
      ratesDirty = true;
    }
  }

  let capsDirty = structureChanged;
  const reusableCaps = !capsDirty && initialDerived ? initialDerived.caps : null;
  const reusableMultipliers =
    !structureChanged && initialDerived ? initialDerived.multipliers : null;

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const recipeCaps = reusableCaps ?? getResourceCaps(next);
    const recipeReserves =
      !structureChanged && initialDerived?.reserves
        ? initialDerived.reserves
        : getAutoplayRecipeInputReserves(next, recipeCaps);
    const craftMultiplier =
      !structureChanged && initialDerived?.craftMultiplier != null
        ? initialDerived.craftMultiplier
        : getCraftMultiplier(next);
    const reuseRecipeTables = !structureChanged && !capsDirty && initialDerived;
    const recipeDerived = {
      caps: recipeCaps,
      reserves: recipeReserves,
      craftMultiplier,
      autoplay,
      recipeInputs: reuseRecipeTables ? initialDerived.recipeInputs : null,
      recipeOutputs: reuseRecipeTables ? initialDerived.recipeOutputs : null,
      recipeThresholds: reuseRecipeTables ? initialDerived.recipeThresholds : null,
    };
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      if (
        autoplay.recipes[recipeId] === true &&
        canAutoplayCraftRecipe(next, recipeId, recipeDerived) &&
        tryCraftRecipe(next, recipeId, 'autoplay', events, 1, recipeDerived)
      ) {
        resourcesChanged = true;
        if (recipeId === 'craftCompendium') {
          capsDirty = true;
        }
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    const expCaps = !capsDirty && initialDerived ? initialDerived.caps : getResourceCaps(next);
    for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
      const expeditionId = EXPEDITION_IDS[i];
      if (
        autoplay.expeditions[expeditionId] === true &&
        tryLaunchExpedition(next, expeditionId, 'autoplay', events, { caps: expCaps })
      ) {
        resourcesChanged = true;
      }
    }
  }

  const caps = !capsDirty && initialDerived ? initialDerived.caps : getResourceCaps(next);
  const multipliers = reusableMultipliers ?? getResourceMultipliers(next);
  const luxuryChanged =
    initialLuxuryMask !== null && getActiveLuxuryMask(next) !== initialLuxuryMask;
  const baseRatesValid =
    !structureChanged && !ratesDirty && !luxuryChanged && initialDerived?.baseRates != null;
  const endBaseRates = baseRatesValid ? initialDerived.baseRates : null;

  const buildingProdCache = !structureChanged && initialDerived?.buildingProd ? initialDerived.buildingProd : null;
  const starved = resolveStarvingBuildings(next, events, {
    caps,
    multipliers,
    baseRates: endBaseRates,
    buildingProd: buildingProdCache,
  });

  const rates =
    baseRatesValid && !resourcesChanged && !starved && initialDerived?.rates != null
      ? initialDerived.rates
      : getResourceRates(next, { caps, multipliers, buildingProd: buildingProdCache });

  for (const [resourceId, perSecond] of Object.entries(rates)) {
    const before = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const perTick = perSecond / TICKS_PER_SECOND;
    next.resources[resourceId] = roundResource(clamp(before + perTick, 0, cap));
  }

  next.tick += 1;
  return { state: next, events };
}

/**
 * Advance the simulation by one fixed tick, applying queued player actions
 * followed by enabled autoplay rules.
 */
export function tick(state, actions = [], autoplay = null) {
  return runTick(state, actions, autoplay, null);
}

function cloneState(state) {
  return {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
  };
}

function createEmptyFastForwardSummary() {
  return {
    buildings: {},
    technologies: [],
    upgrades: [],
    jobs: {},
    recipes: {},
    expeditions: {},
  };
}

function recordEventsInSummary(events, summary) {
  for (const event of events) {
    if (event.type === 'BUILDING_PURCHASED') {
      summary.buildings[event.buildingId] = (summary.buildings[event.buildingId] ?? 0) + 1;
    } else if (event.type === 'TECH_RESEARCHED') {
      summary.technologies.push(event.techId);
    } else if (event.type === 'UPGRADE_PURCHASED') {
      summary.upgrades.push(event.upgradeId);
    } else if (event.type === 'JOB_ASSIGNED') {
      summary.jobs[event.jobId] = (summary.jobs[event.jobId] ?? 0) + event.delta;
    } else if (event.type === 'RECIPE_CRAFTED') {
      summary.recipes[event.recipeId] =
        (summary.recipes[event.recipeId] ?? 0) + (event.count ?? 1);
    } else if (event.type === 'EXPEDITION_LAUNCHED') {
      summary.expeditions[event.expeditionId] = (summary.expeditions[event.expeditionId] ?? 0) + 1;
    }
  }
}

function getActiveLuxuryMask(state) {
  let mask = '';
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    if ((state.resources?.[id] ?? 0) > EPSILON) {
      mask += `${id},`;
    }
  }
  return mask;
}

function getTicksUntilCostAffordable(state, cost, caps, rates) {
  let maxTicks = 0;
  for (const [resourceId, required] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId] ?? Infinity;
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      return Infinity;
    }

    const rate = rates[resourceId] ?? 0;
    if (rate <= EPSILON) {
      return Infinity;
    }

    const perTick = rate / TICKS_PER_SECOND;
    const ticks = Math.max(1, Math.ceil((deficit - EPSILON) / perTick));
    if (ticks > maxTicks) {
      maxTicks = ticks;
    }
  }
  return maxTicks;
}

function hasImmediateAutoplayAction(state, autoplay, derived = null) {
  if (hasStarvingActiveBuilding(state, derived)) {
    return true;
  }

  if (!autoplay || typeof autoplay !== 'object') {
    return false;
  }

  if (autoplay.technologies && typeof autoplay.technologies === 'object') {
    for (let i = 0; i < TECH_IDS.length; i += 1) {
      const techId = TECH_IDS[i];
      if (autoplay.technologies[techId] === true && canResearchTech(state, techId)) {
        return true;
      }
    }
  }

  if (autoplay.upgrades && typeof autoplay.upgrades === 'object') {
    for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
      const upgradeId = UPGRADE_IDS[i];
      if (autoplay.upgrades[upgradeId] === true && canBuyUpgrade(state, upgradeId)) {
        return true;
      }
    }
  }

  if (autoplay.buildings && typeof autoplay.buildings === 'object') {
    for (let i = 0; i < BUILDING_IDS.length; i += 1) {
      const buildingId = BUILDING_IDS[i];
      if (autoplay.buildings[buildingId] !== true || !isBuildingUnlocked(state, buildingId)) {
        continue;
      }
      const owned = state.buildings?.[buildingId] ?? 0;
      const cost = derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
      if (
        canAfford(state, cost) &&
        !wouldBuildingMakeRateNegative(state, buildingId, autoplay, derived)
      ) {
        return true;
      }
    }
  }

  if (derived?.jobsBalanced !== true && needsAutoplayJobRebalance(state, autoplay)) {
    return true;
  }

  if (needsAutoplayActiveBuildingRebalance(state, autoplay, derived)) {
    return true;
  }

  if (autoplay.recipes && typeof autoplay.recipes === 'object') {
    const recipeCaps = derived?.caps ?? getResourceCaps(state);
    const recipeReserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, recipeCaps);
    const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
    const recipeInputs = derived?.recipeInputs ?? null;
    const recipeOutputs = derived?.recipeOutputs ?? null;
    const recipeThresholds = derived?.recipeThresholds ?? null;
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      if (
        autoplay.recipes[recipeId] === true &&
        canAutoplayCraftRecipe(state, recipeId, {
          caps: recipeCaps,
          reserves: recipeReserves,
          craftMultiplier,
          autoplay,
          recipeInputs,
          recipeOutputs,
          recipeThresholds,
        })
      ) {
        return true;
      }
    }
  }

  if (autoplay.expeditions && typeof autoplay.expeditions === 'object') {
    const expCaps = derived?.caps ?? getResourceCaps(state);
    for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
      const expeditionId = EXPEDITION_IDS[i];
      if (
        autoplay.expeditions[expeditionId] === true &&
        isExpeditionUnlocked(state, expeditionId) &&
        canAfford(state, EXPEDITIONS[expeditionId].cost) &&
        hasExpeditionOutputRoom(state, expeditionId, { caps: expCaps })
      ) {
        return true;
      }
    }
  }

  return false;
}

function getTicksUntilNextEvent(state, autoplay, derived = null) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRates = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
  const buildingProdCache = derived?.buildingProd ?? null;
  const rates = derived?.rates ?? getResourceRates(state, { caps, multipliers, buildingProd: buildingProdCache });
  let minTicks = Infinity;

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    const amount = state.resources?.[id] ?? 0;
    const rate = rates[id] ?? 0;
    if (amount > EPSILON && rate < -EPSILON) {
      const drainPerTick = -rate / TICKS_PER_SECOND;
      const ticks = Math.max(1, Math.ceil((amount - EPSILON) / drainPerTick));
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates, buildingProd: buildingProdCache })) {
      continue;
    }

    for (const [resId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
      if (perUnit <= 0) continue;
      const rate = rates[resId] ?? 0;
      if (rate < -EPSILON) {
        const drainPerTick = -rate / TICKS_PER_SECOND;
        const amount = state.resources?.[resId] ?? 0;
        const ticks = Math.max(1, Math.floor((amount + EPSILON) / drainPerTick));
        if (ticks < minTicks) {
          minTicks = ticks;
        }
      }
    }

    const prodMap = buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id);
    const outputEntries = Object.entries(prodMap).filter(([, gain]) => gain > 0);
    if (outputEntries.length > 0 && outputEntries.every(([resId]) => Number.isFinite(caps[resId]))) {
      let maxFillTicks = 0;
      let anyRoom = false;
      for (const [resId] of outputEntries) {
        const cap = caps[resId];
        const amount = state.resources?.[resId] ?? 0;
        if (amount >= cap - EPSILON) continue;
        anyRoom = true;
        const rate = rates[resId] ?? 0;
        if (rate <= EPSILON) {
          maxFillTicks = Infinity;
          break;
        }
        const perTick = rate / TICKS_PER_SECOND;
        const fillTicks = Math.max(1, Math.ceil((cap - amount - EPSILON) / perTick));
        if (fillTicks > maxFillTicks) {
          maxFillTicks = fillTicks;
        }
      }
      if (anyRoom && Number.isFinite(maxFillTicks) && maxFillTicks > 0 && maxFillTicks < minTicks) {
        minTicks = maxFillTicks;
      }
    }
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
      const [techId, def] = TECH_ENTRIES[i];
      if (autoplay.technologies[techId] !== true) continue;
      if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
      const ticks = getTicksUntilCostAffordable(state, def.cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    for (let i = 0; i < UPGRADE_ENTRIES.length; i += 1) {
      const [upgradeId, def] = UPGRADE_ENTRIES[i];
      if (autoplay.upgrades[upgradeId] !== true) continue;
      if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
      const ticks = getTicksUntilCostAffordable(state, def.cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps);
    const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
    const recipeOutputsCache = derived?.recipeOutputs ?? null;
    const recipeThresholdsCache = derived?.recipeThresholds ?? null;
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      if (autoplay.recipes[recipeId] !== true) continue;
      if (!isRecipeUnlocked(state, recipeId)) continue;
      if (!hasRecipeOutputRoom(state, recipeId, { caps, craftMultiplier, recipeOutputs: recipeOutputsCache })) {
        for (const [resId, gain] of Object.entries(
          recipeOutputsCache?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier }),
        )) {
          if (gain > 0 && (rates[resId] ?? 0) < -EPSILON) {
            minTicks = Math.min(minTicks, 1);
          }
        }
        continue;
      }
      if (
        isInputReservedForHigherPriorityRecipe(
          state,
          recipeId,
          autoplay,
          caps,
          reserves,
          craftMultiplier,
          derived,
        )
      ) {
        continue;
      }
      const thresholdCost =
        recipeThresholdsCache?.[recipeId] ??
        getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves);
      const ticks = getTicksUntilCostAffordable(state, thresholdCost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    for (let i = 0; i < EXPEDITION_ENTRIES.length; i += 1) {
      const [expeditionId, def] = EXPEDITION_ENTRIES[i];
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (!isExpeditionUnlocked(state, expeditionId)) continue;
      if (!hasExpeditionOutputRoom(state, expeditionId, { caps })) {
        for (const [resId, gain] of Object.entries(def.yields)) {
          if (gain > 0 && (rates[resId] ?? 0) < -EPSILON) {
            minTicks = Math.min(minTicks, 1);
          }
        }
        continue;
      }
      const ticks = getTicksUntilCostAffordable(state, def.cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (let i = 0; i < BUILDING_IDS.length; i += 1) {
      const buildingId = BUILDING_IDS[i];
      if (autoplay.buildings[buildingId] !== true) continue;
      if (!isBuildingUnlocked(state, buildingId)) continue;
      const owned = state.buildings?.[buildingId] ?? 0;
      const cost = derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
      const ticks = getTicksUntilCostAffordable(state, cost, caps, rates);
      if (ticks < minTicks && !wouldBuildingMakeRateNegative(state, buildingId, autoplay, derived)) {
        minTicks = ticks;
      }
    }
  }

  return Number.isFinite(minTicks) ? Math.max(1, minTicks) : Infinity;
}

function advanceResourcesLinear(state, ticks, derived = null) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const rates = derived?.rates ?? getResourceRates(state, { caps });
  for (const [resourceId, perSecond] of Object.entries(rates)) {
    const before = state.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const totalDelta = (perSecond / TICKS_PER_SECOND) * ticks;
    state.resources[resourceId] = roundResource(clamp(before + totalDelta, 0, cap));
  }
  state.tick += ticks;
}

function getTicksUntilCostUnderRates(state, cost, caps, effPerTick) {
  let maxTicks = 0;
  for (const [resourceId, required] of Object.entries(cost)) {
    const available = state.resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId] ?? Infinity;
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      return Infinity;
    }

    const perTick = effPerTick[resourceId] ?? 0;
    if (perTick <= EPSILON) {
      return Infinity;
    }

    const ticks = deficit / perTick;
    if (ticks > maxTicks) {
      maxTicks = ticks;
    }
  }
  return maxTicks;
}

function getSafeTicksBeforeOtherAutoplay(
  state,
  autoplay,
  caps,
  effPerTick,
  excludedActions,
  safetyTicks,
  derived = null,
) {
  const isExcluded = (key) =>
    excludedActions instanceof Set ? excludedActions.has(key) : key === excludedActions;
  let limit = Infinity;

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    for (const [techId, def] of Object.entries(TECHNOLOGIES)) {
      if (autoplay.technologies[techId] !== true) continue;
      if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    for (const [upgradeId, def] of Object.entries(UPGRADES)) {
      if (autoplay.upgrades[upgradeId] !== true) continue;
      if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps);
    const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
    const recipeOutputsCache = derived?.recipeOutputs ?? null;
    const recipeThresholdsCache = derived?.recipeThresholds ?? null;
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      if (autoplay.recipes[recipeId] !== true) continue;
      if (isExcluded(`R:${recipeId}`)) continue;
      if (!isRecipeUnlocked(state, recipeId)) continue;
      if (!hasRecipeOutputRoom(state, recipeId, { caps, craftMultiplier, recipeOutputs: recipeOutputsCache })) {
        const roomOpening = Object.entries(
          recipeOutputsCache?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier }),
        ).some(([resId, gain]) => gain > 0 && (effPerTick[resId] ?? 0) < -EPSILON);
        if (!roomOpening) continue;
        return 0;
      }
      if (
        isInputReservedForHigherPriorityRecipe(
          state,
          recipeId,
          autoplay,
          caps,
          reserves,
          craftMultiplier,
          derived,
        )
      ) {
        continue;
      }
      const thresholdCost =
        recipeThresholdsCache?.[recipeId] ??
        getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves);
      const t = getTicksUntilCostUnderRates(state, thresholdCost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    for (const [expeditionId, def] of Object.entries(EXPEDITIONS)) {
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (isExcluded(`E:${expeditionId}`)) continue;
      if (!isExpeditionUnlocked(state, expeditionId)) continue;
      if (!hasExpeditionOutputRoom(state, expeditionId)) {
        const roomOpening = Object.entries(def.yields).some(
          ([resId, gain]) => gain > 0 && (effPerTick[resId] ?? 0) < -EPSILON,
        );
        if (!roomOpening) continue;
        return 0;
      }
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (autoplay.buildings[buildingId] !== true) continue;
      if (!isBuildingUnlocked(state, buildingId)) continue;
      const owned = state.buildings?.[buildingId] ?? 0;
      const cost = derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
      const t = getTicksUntilCostUnderRates(state, cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        const candidate = Math.floor(t) - safetyTicks;
        if (candidate < limit && !wouldBuildingMakeRateNegative(state, buildingId, autoplay, derived)) {
          limit = candidate;
        }
      }
    }
  }

  return limit;
}

function tryCaseOneJumpForAction(state, autoplay, actionKey, remainingTicks, summary, derived = null) {
  const isRecipe = actionKey.startsWith('R:');
  const actionId = actionKey.slice(2);
  const def = isRecipe ? RECIPES[actionId] : EXPEDITIONS[actionId];
  if (!def) return null;

  const inputs = isRecipe ? getRecipeInputs(state, actionId) : def.cost;
  const outputs = isRecipe ? getRecipeOutputs(state, actionId) : getExpeditionYields(state, actionId);
  const inputEntries = Object.entries(inputs);
  if (inputEntries.length !== 1) {
    return null;
  }

  const [rIn, costAmount] = inputEntries[0];
  if (!(costAmount > 0)) return null;

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const triggerCost = isRecipe
    ? getAutoplayRecipeThresholdCost(state, actionId, caps, derived?.reserves)
    : def.cost;
  const triggerAmount = triggerCost[rIn] ?? costAmount;
  const rates = getResourceRates(state, { caps, multipliers });
  const rateIn = rates[rIn] ?? 0;
  if (rateIn <= EPSILON) return null;

  const perTickIn = rateIn / TICKS_PER_SECOND;
  if (perTickIn >= costAmount) return null;
  if ((state.resources[rIn] ?? 0) >= triggerAmount - EPSILON) return null;
  if (Number.isFinite(caps[rIn]) && caps[rIn] < triggerAmount + perTickIn - EPSILON) return null;

  const periodTicks = Math.ceil(costAmount / perTickIn) + 1;
  if (remainingTicks < periodTicks * 2) {
    return null;
  }

  const avgLaunchesPerTick = perTickIn / costAmount;
  const effPerTick = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const basePerTick = (rates[r] ?? 0) / TICKS_PER_SECOND;
    const netPerLaunch = (outputs[r] ?? 0) - (inputs[r] ?? 0);
    effPerTick[r] = basePerTick + avgLaunchesPerTick * netPerLaunch;
  }

  let maxSafeTicks = remainingTicks;
  maxSafeTicks = Math.min(
    maxSafeTicks,
    getSafeTicksBeforeOtherAutoplay(
      state,
      autoplay,
      caps,
      effPerTick,
      actionKey,
      periodTicks,
      derived,
    ),
  );

  for (const [rOut, gain] of Object.entries(outputs)) {
    if (gain <= 0) continue;
    const cap = caps[rOut] ?? Infinity;
    if (!Number.isFinite(cap)) continue;
    const effRate = effPerTick[rOut] ?? 0;
    if (effRate > EPSILON) {
      const room = cap - (state.resources[rOut] ?? 0);
      if (room <= 0) return null;
      maxSafeTicks = Math.min(maxSafeTicks, Math.floor(room / effRate) - periodTicks);
    }
  }

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    const amount = state.resources[id] ?? 0;
    if (amount <= EPSILON) continue;
    const drainPerTick = -(rates[id] ?? 0) / TICKS_PER_SECOND;
    if (drainPerTick > EPSILON && amount <= periodTicks * drainPerTick + EPSILON) {
      return null;
    }
    const effRate = effPerTick[id] ?? 0;
    if (effRate < -EPSILON) {
      const threshold = 2 * periodTicks * Math.max(0, drainPerTick);
      const avail = amount - threshold;
      if (avail <= 0) return null;
      maxSafeTicks = Math.min(maxSafeTicks, Math.floor(avail / -effRate) - periodTicks);
    }
  }

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const def = BUILDINGS[id];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps })) continue;

    for (const [resId, perUnit] of Object.entries(def.consumptionPerSecond ?? {})) {
      if (perUnit <= 0) continue;
      const effRate = effPerTick[resId] ?? 0;
      if (effRate < -EPSILON) {
        const amount = state.resources?.[resId] ?? 0;
        const drainPerTick = -(rates[resId] ?? 0) / TICKS_PER_SECOND;
        const threshold = 2 * periodTicks * Math.max(0, drainPerTick);
        const avail = amount - threshold;
        if (avail <= 0) return null;
        maxSafeTicks = Math.min(maxSafeTicks, Math.floor(avail / -effRate) - periodTicks);
      }
    }

    const outputEntries = Object.entries(getBuildingProductionPerSecond(state, id)).filter(
      ([, gain]) => gain > 0,
    );
    if (outputEntries.length > 0 && outputEntries.every(([resId]) => Number.isFinite(caps[resId]))) {
      let maxFillTicks = 0;
      let anyRoom = false;
      for (const [resId] of outputEntries) {
        const cap = caps[resId];
        const room = cap - (state.resources[resId] ?? 0);
        if (room <= EPSILON) continue;
        anyRoom = true;
        const effRate = effPerTick[resId] ?? 0;
        if (effRate <= EPSILON) {
          maxFillTicks = Infinity;
          break;
        }
        maxFillTicks = Math.max(maxFillTicks, Math.floor(room / effRate));
      }
      if (anyRoom && Number.isFinite(maxFillTicks)) {
        maxSafeTicks = Math.min(maxSafeTicks, maxFillTicks - periodTicks);
      }
    }
  }

  const T = Math.floor(maxSafeTicks);
  if (T < periodTicks * 2) {
    return null;
  }

  const startAmount = state.resources[rIn] ?? 0;
  const K = Math.min(
    T,
    Math.floor((startAmount + perTickIn * (T - 1) - (triggerAmount - costAmount) + EPSILON) / costAmount),
  );
  if (K < 2) {
    return null;
  }

  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const basePerTick = (rates[r] ?? 0) / TICKS_PER_SECOND;
    const netPerLaunch = (outputs[r] ?? 0) - (inputs[r] ?? 0);
    const netDelta = basePerTick * T + K * netPerLaunch;
    const cap = caps[r] ?? Infinity;
    state.resources[r] = roundResource(clamp((state.resources[r] ?? 0) + netDelta, 0, cap));
  }

  state.tick += T;
  if (isRecipe) {
    summary.recipes[actionId] = (summary.recipes[actionId] ?? 0) + K;
  } else {
    summary.expeditions[actionId] = (summary.expeditions[actionId] ?? 0) + K;
  }

  return { ticks: T, count: K };
}

function tryCaseOneJump(state, autoplay, cp, remainingTicks, summary, derived = null) {
  if (cp.luxuryChanged || cp.actionsSeen.size !== 1) {
    return 0;
  }
  const [actionKey] = cp.actionsSeen;
  const res = tryCaseOneJumpForAction(state, autoplay, actionKey, remainingTicks, summary, derived);
  return res ? res.ticks : 0;
}

function tryCaseTwoJump(state, autoplay, cp, cycleTicks, remainingTicks, summary) {
  if (getActiveLuxuryMask(state) !== cp.luxuryMask) {
    return 0;
  }
  if ((cp.countsSinceCp.recipes.craftCompendium ?? 0) > 0) {
    const compDetails = getCompendiumScienceCapDetails(state);
    if (compDetails.bonus < compDetails.maxBonus - EPSILON) {
      return 0;
    }
  }

  const caps = getResourceCaps(state);
  const rates = getResourceRates(state, { caps });
  const effDelta = {};
  const inputJitterBounds = [];

  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const before = cp.resources[r] ?? 0;
    const after = state.resources[r] ?? 0;
    const delta = after - before;
    const perTick = Math.max(0, (rates[r] ?? 0) / TICKS_PER_SECOND);

    if (cp.inputIds.has(r)) {
      if (Math.abs(delta) <= EPSILON) {
        effDelta[r] = 0;
      } else if (
        before <= perTick + EPSILON &&
        after <= perTick + EPSILON &&
        Math.abs(delta) <= Math.max(EPSILON, perTick + EPSILON)
      ) {
        effDelta[r] = delta;
        if (delta > EPSILON) {
          inputJitterBounds.push(Math.floor((perTick - after + EPSILON) / delta));
        } else if (delta < -EPSILON) {
          inputJitterBounds.push(Math.floor((after + EPSILON) / -delta));
        }
      } else {
        return 0;
      }
    } else {
      effDelta[r] = delta;
    }
  }

  let maxCycles = Math.floor(remainingTicks / cycleTicks) - 1;
  for (let i = 0; i < inputJitterBounds.length; i += 1) {
    maxCycles = Math.min(maxCycles, inputJitterBounds[i]);
  }
  if (maxCycles < 1) {
    return 0;
  }

  for (const r of Object.keys(RESOURCES)) {
    const d = effDelta[r] ?? 0;
    const current = state.resources[r] ?? 0;
    const cap = caps[r] ?? Infinity;
    if (d > EPSILON && Number.isFinite(cap)) {
      maxCycles = Math.min(maxCycles, Math.floor((cap - current) / d) - 1);
    } else if (d < -EPSILON) {
      maxCycles = Math.min(maxCycles, Math.floor(current / -d) - 1);
    }
  }

  const cycleEffPerTick = {};
  for (const r of Object.keys(RESOURCES)) {
    cycleEffPerTick[r] = (effDelta[r] ?? 0) / cycleTicks;
  }
  const safeCycles = getSafeTicksBeforeOtherAutoplay(
    state,
    autoplay,
    caps,
    cycleEffPerTick,
    null,
    cycleTicks,
  );
  if (Number.isFinite(safeCycles)) {
    maxCycles = Math.min(maxCycles, Math.floor(safeCycles / cycleTicks));
  }

  if (maxCycles < 1) {
    return 0;
  }

  const T = maxCycles * cycleTicks;
  for (const r of Object.keys(RESOURCES)) {
    const cap = caps[r] ?? Infinity;
    const nextAmount = (state.resources[r] ?? 0) + maxCycles * (effDelta[r] ?? 0);
    state.resources[r] = roundResource(clamp(nextAmount, 0, cap));
  }
  state.tick += T;

  for (const [recipeId, count] of Object.entries(cp.countsSinceCp.recipes)) {
    summary.recipes[recipeId] = (summary.recipes[recipeId] ?? 0) + maxCycles * count;
  }
  for (const [expeditionId, count] of Object.entries(cp.countsSinceCp.expeditions)) {
    summary.expeditions[expeditionId] = (summary.expeditions[expeditionId] ?? 0) + maxCycles * count;
  }

  return T;
}

const REPEATABLE_TOPO_ORDER = (() => {
  const nodes = [
    ...AUTOPLAY_RECIPE_IDS.map((id) => `R:${id}`),
    ...EXPEDITION_IDS.map((id) => `E:${id}`),
  ];
  const getInputs = (key) =>
    key.startsWith('R:') ? RECIPES[key.slice(2)].inputs : EXPEDITIONS[key.slice(2)].cost;
  const getOutputs = (key) =>
    key.startsWith('R:') ? RECIPES[key.slice(2)].outputs : EXPEDITIONS[key.slice(2)].yields;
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
})();

function tryAnalyticalMultiJump(state, autoplay, remainingTicks, summary, derived = null) {
  if (remainingTicks < 60 || !autoplay) return 0;

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps);
  const buildingProdCache = derived?.buildingProd ?? null;
  const recipeInputsCache = derived?.recipeInputs ?? null;
  const recipeOutputsCache = derived?.recipeOutputs ?? null;
  const recipeThresholdsCache = derived?.recipeThresholds ?? null;
  const rates = derived?.rates ?? getResourceRates(state, { caps, multipliers, buildingProd: buildingProdCache });

  const netPerTick = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    netPerTick[r] = (rates[r] ?? 0) / TICKS_PER_SECOND;
  }

  const activeActions = [];
  const activeKeys = new Set();
  const peakResources = { ...state.resources };
  const sharedBandFloor = {};
  const drainFloorByResource = {};

  for (let i = 0; i < REPEATABLE_TOPO_ORDER.length; i += 1) {
    const key = REPEATABLE_TOPO_ORDER[i];
    const isRecipe = key.startsWith('R:');
    const actionId = key.slice(2);
    if (isRecipe) {
      if (autoplay.recipes?.[actionId] !== true || !isRecipeUnlocked(state, actionId)) continue;
      if (!hasRecipeOutputRoom(state, actionId, { caps, craftMultiplier, recipeOutputs: recipeOutputsCache })) {
        continue;
      }
      if (
        isInputReservedForHigherPriorityRecipe(
          state,
          actionId,
          autoplay,
          caps,
          reserves,
          craftMultiplier,
          derived,
        )
      ) {
        continue;
      }
    } else {
      if (autoplay.expeditions?.[actionId] !== true || !isExpeditionUnlocked(state, actionId)) {
        continue;
      }
      if (!hasExpeditionOutputRoom(state, actionId, { caps })) continue;
    }

    const inputs = isRecipe
      ? (recipeInputsCache?.[actionId] ?? getRecipeInputs(state, actionId))
      : EXPEDITIONS[actionId].cost;
    const outputs = isRecipe
      ? (recipeOutputsCache?.[actionId] ?? getRecipeOutputs(state, actionId, { craftMultiplier }))
      : getExpeditionYields(state, actionId);
    const triggerCost = isRecipe
      ? (recipeThresholdsCache?.[actionId] ?? getAutoplayRecipeThresholdCost(state, actionId, caps, reserves))
      : EXPEDITIONS[actionId].cost;

    let inBand = true;
    let lambda = 1;
    for (const [rIn, costAmt] of Object.entries(inputs)) {
      if (costAmt <= 0) continue;
      const trig = triggerCost[rIn] ?? costAmt;
      const floor = Math.max(0, trig - costAmt);
      const effectiveFloor =
        sharedBandFloor[rIn] !== undefined ? Math.min(floor, sharedBandFloor[rIn]) : floor;
      const curAmt = state.resources[rIn] ?? 0;
      if (curAmt + EPSILON < effectiveFloor) {
        inBand = false;
        break;
      }
      const hasSurplusStockpile = curAmt > trig + costAmt * 2 + EPSILON;
      const supply = netPerTick[rIn] ?? 0;
      if (!hasSurplusStockpile) {
        if (supply <= EPSILON) {
          lambda = 0;
          break;
        }
        lambda = Math.min(lambda, supply / costAmt);
      }
    }
    if (!inBand || lambda <= EPSILON) continue;

    activeActions.push({ key, isRecipe, actionId, inputs, outputs, triggerCost, lambda });
    activeKeys.add(key);
    for (const [rIn, costAmt] of Object.entries(inputs)) {
      if (costAmt <= 0) continue;
      const trig = triggerCost[rIn] ?? costAmt;
      const floor = Math.max(0, trig - costAmt);
      sharedBandFloor[rIn] =
        sharedBandFloor[rIn] !== undefined ? Math.min(sharedBandFloor[rIn], floor) : floor;
      const drainStop = trig + costAmt;
      if (drainStop > (drainFloorByResource[rIn] ?? 0)) {
        drainFloorByResource[rIn] = drainStop;
      }
      if (trig > (peakResources[rIn] ?? 0)) peakResources[rIn] = trig;
      netPerTick[rIn] = (netPerTick[rIn] ?? 0) - lambda * costAmt;
    }
    for (const [rOut, gain] of Object.entries(outputs)) {
      if (gain > 0) {
        netPerTick[rOut] = (netPerTick[rOut] ?? 0) + lambda * gain;
      }
    }
  }

  if (activeActions.length < 2) return 0;

  let safetyTicks = 12;
  for (let i = 0; i < activeActions.length; i += 1) {
    const p = Math.ceil(1 / activeActions[i].lambda) + 1;
    if (p <= 20 && p > safetyTicks) safetyTicks = p;
  }

  let maxSafeTicks = remainingTicks;
  const compAction = activeActions.find((a) => a.key === 'R:craftCompendium');
  if (compAction) {
    const compDetails = getCompendiumScienceCapDetails(state);
    if (compDetails.bonus < compDetails.maxBonus - EPSILON) {
      const compCapGrowthPerTick =
        compAction.lambda * (compAction.outputs.compendium ?? 1) * COMPENDIUM_SCIENCE_CAP_PER_UNIT;
      if (
        roundResource((compAction.inputs.science ?? 0) + (reserves.science ?? 0)) >
          caps.science + EPSILON &&
        (netPerTick.science ?? 0) <= compCapGrowthPerTick + EPSILON
      ) {
        return 0;
      }
      const maxReachableScience = caps.science + (compDetails.maxBonus - compDetails.bonus);
      let neededScience = Infinity;
      if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
        for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
          const [techId, def] = TECH_ENTRIES[i];
          if (autoplay.technologies[techId] !== true) continue;
          if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
          const sciCost = def.cost?.science ?? 0;
          if (sciCost > caps.science + EPSILON && sciCost <= maxReachableScience + EPSILON) {
            neededScience = Math.min(neededScience, sciCost);
          }
        }
      }
      if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
        for (let i = 0; i < UPGRADE_ENTRIES.length; i += 1) {
          const [upgradeId, def] = UPGRADE_ENTRIES[i];
          if (autoplay.upgrades[upgradeId] !== true) continue;
          if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
          const sciCost = def.cost?.science ?? 0;
          if (sciCost > caps.science + EPSILON && sciCost <= maxReachableScience + EPSILON) {
            neededScience = Math.min(neededScience, sciCost);
          }
        }
      }
      if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
        for (let i = 0; i < BUILDING_IDS.length; i += 1) {
          const buildingId = BUILDING_IDS[i];
          if (autoplay.buildings[buildingId] !== true || !isBuildingUnlocked(state, buildingId)) {
            continue;
          }
          const owned = state.buildings?.[buildingId] ?? 0;
          const cost = derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
          const sciCost = cost.science ?? 0;
          if (sciCost > caps.science + EPSILON && sciCost <= maxReachableScience + EPSILON) {
            neededScience = Math.min(neededScience, sciCost);
          }
        }
      }
      if (Number.isFinite(neededScience)) {
        const neededCompendiums = Math.ceil(
          (neededScience - caps.science) / COMPENDIUM_SCIENCE_CAP_PER_UNIT,
        );
        const compRate = compAction.lambda * (compAction.outputs.compendium ?? 1);
        if (compRate > EPSILON) {
          maxSafeTicks = Math.min(
            maxSafeTicks,
            Math.floor(neededCompendiums / compRate) - safetyTicks,
          );
        }
      }
    }
  }
  const peakState = { ...state, resources: peakResources };
  maxSafeTicks = Math.min(
    maxSafeTicks,
    getSafeTicksBeforeOtherAutoplay(
      peakState,
      autoplay,
      caps,
      netPerTick,
      activeKeys,
      safetyTicks,
      derived,
    ),
  );

  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const eff = netPerTick[r] ?? 0;
    const cur = state.resources[r] ?? 0;
    const cap = caps[r] ?? Infinity;
    if (eff > EPSILON && Number.isFinite(cap)) {
      if (cur < cap - EPSILON) {
        maxSafeTicks = Math.min(maxSafeTicks, Math.floor((cap - cur) / eff) - safetyTicks);
      }
    } else if (eff < -EPSILON) {
      const margin = RESOURCES[r]?.luxury === true ? safetyTicks * 2 : safetyTicks;
      const stopFloor = drainFloorByResource[r] ?? 0;
      maxSafeTicks = Math.min(
        maxSafeTicks,
        Math.floor(Math.max(0, cur - stopFloor) / -eff) - margin,
      );
    }
    if (RESOURCES[r]?.luxury === true && cur > EPSILON) {
      const drainPerTick = -(rates[r] ?? 0) / TICKS_PER_SECOND;
      if (drainPerTick > EPSILON && cur <= safetyTicks * drainPerTick + EPSILON) {
        return 0;
      }
    }
  }

  for (const id of TOGGLEABLE_BUILDING_IDS) {
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, buildingProd: buildingProdCache })) continue;
    const prodMap = buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id);
    const outputEntries = Object.entries(prodMap).filter(([, gain]) => gain > 0);
    if (outputEntries.length > 0 && outputEntries.every(([resId]) => Number.isFinite(caps[resId]))) {
      let maxFillTicks = 0;
      let anyRoom = false;
      for (const [resId] of outputEntries) {
        const cap = caps[resId];
        const room = cap - (state.resources[resId] ?? 0);
        if (room <= EPSILON) continue;
        anyRoom = true;
        const effRate = netPerTick[resId] ?? 0;
        if (effRate <= EPSILON) {
          maxFillTicks = Infinity;
          break;
        }
        maxFillTicks = Math.max(maxFillTicks, Math.floor(room / effRate));
      }
      if (anyRoom && Number.isFinite(maxFillTicks)) {
        maxSafeTicks = Math.min(maxSafeTicks, maxFillTicks - safetyTicks);
      }
    }
  }

  const T = Math.floor(maxSafeTicks);
  if (T < Math.max(25, safetyTicks)) return 0;

  const simRes = { ...state.resources };
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    simRes[r] = (simRes[r] ?? 0) + ((rates[r] ?? 0) / TICKS_PER_SECOND) * T;
  }

  let totalLaunches = 0;
  const launchCounts = [];
  for (let i = 0; i < activeActions.length; i += 1) {
    const a = activeActions[i];
    let k = Math.min(T, Math.floor(T * a.lambda));
    for (const [rIn, costAmt] of Object.entries(a.inputs)) {
      if (costAmt <= 0) continue;
      const trig = a.triggerCost[rIn] ?? costAmt;
      const floor = Math.max(0, trig - costAmt);
      const avail = Math.max(0, (simRes[rIn] ?? 0) - floor);
      k = Math.min(k, Math.floor((avail + EPSILON) / costAmt));
    }
    if (k <= 0) {
      launchCounts.push(0);
      continue;
    }
    launchCounts.push(k);
    totalLaunches += k;
    for (const [rIn, costAmt] of Object.entries(a.inputs)) {
      simRes[rIn] = Math.max(0, (simRes[rIn] ?? 0) - k * costAmt);
    }
    for (const [rOut, gain] of Object.entries(a.outputs)) {
      simRes[rOut] = (simRes[rOut] ?? 0) + k * gain;
    }
  }

  if (totalLaunches < 4) return 0;

  const postCaps = compAction ? getResourceCaps({ ...state, resources: simRes }) : caps;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const cap = postCaps[r] ?? Infinity;
    state.resources[r] = roundResource(clamp(simRes[r] ?? 0, 0, cap));
  }
  state.tick += T;
  for (let i = 0; i < activeActions.length; i += 1) {
    const k = launchCounts[i];
    if (k <= 0) continue;
    const a = activeActions[i];
    if (a.isRecipe) {
      summary.recipes[a.actionId] = (summary.recipes[a.actionId] ?? 0) + k;
    } else {
      summary.expeditions[a.actionId] = (summary.expeditions[a.actionId] ?? 0) + k;
    }
  }
  return T;
}

function buildRecipeThresholds(caps, reserves, recipeInputs) {
  const thresholds = {};
  for (let i = 0; i < RECIPE_IDS.length; i += 1) {
    const recipeId = RECIPE_IDS[i];
    const inputs = recipeInputs[recipeId];
    const map = {};
    for (const [resourceId, inputCost] of Object.entries(inputs)) {
      const cap = caps[resourceId] ?? Infinity;
      const reserve = reserves?.[resourceId] ?? 0;
      const rawThreshold = roundResource(inputCost + reserve);
      map[resourceId] = Number.isFinite(cap) ? Math.min(cap, rawThreshold) : rawThreshold;
    }
    thresholds[recipeId] = map;
  }
  return thresholds;
}

/**
 * Fast-forward `state` by `totalTicks` using event-jumping and cycle acceleration
 * while preserving deterministic autoplay semantics and without mutating `state`.
 */
export function fastForward(state, totalTicks, autoplay = null) {
  let next = cloneState(state);
  const summary = createEmptyFastForwardSummary();

  if (typeof totalTicks !== 'number' || !Number.isFinite(totalTicks) || totalTicks <= 0) {
    return { state: next, ticksSimulated: 0, summary };
  }

  const targetTicks = Math.floor(totalTicks);
  if (targetTicks <= 0) {
    return { state: next, ticksSimulated: 0, summary };
  }

  let remainingTicks = targetTicks;
  let cp = null;
  let singleStreak = null;
  let repeatableTicksSinceStructural = 0;
  let nextMultiJumpTick = 0;
  let iterations = 0;
  const hasEnabledRecipes = Boolean(
    autoplay?.recipes &&
      typeof autoplay.recipes === 'object' &&
      RECIPE_IDS.some((id) => autoplay.recipes[id] === true),
  );

  let structureDirty = true;
  let cachedCaps = null;
  let cachedCompendiumCapBonus = 0;
  let cachedMultipliers = null;
  let cachedReserves = null;
  let cachedCraftMultiplier = 1;
  let cachedBuildingCosts = null;
  let cachedBuildingProd = null;
  let cachedRecipeInputs = null;
  let cachedRecipeOutputs = null;
  let cachedRecipeThresholds = null;
  let cachedLuxuryMask = null;
  let cachedBaseRates = null;
  let cachedJobsBalanced = false;

  while (remainingTicks > 0 && iterations < MAX_FAST_FORWARD_ITERATIONS) {
    iterations += 1;

    if (structureDirty) {
      cachedCaps = getResourceCaps(next);
      cachedCompendiumCapBonus = getCompendiumScienceCapDetails(next).bonus;
      cachedMultipliers = getResourceMultipliers(next);
      cachedCraftMultiplier = hasEnabledRecipes ? getCraftMultiplier(next) : 1;
      cachedReserves = hasEnabledRecipes ? getAutoplayRecipeInputReserves(next, cachedCaps) : null;

      cachedBuildingCosts = {};
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const buildingId = BUILDING_IDS[i];
        cachedBuildingCosts[buildingId] = getBuildingCost(
          buildingId,
          next.buildings?.[buildingId] ?? 0,
          next,
        );
      }

      cachedBuildingProd = {};
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const buildingId = TOGGLEABLE_BUILDING_IDS[i];
        cachedBuildingProd[buildingId] = getBuildingProductionPerSecond(next, buildingId);
      }

      if (hasEnabledRecipes) {
        cachedRecipeInputs = {};
        cachedRecipeOutputs = {};
        const craftDerived = { craftMultiplier: cachedCraftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const recipeId = RECIPE_IDS[i];
          cachedRecipeInputs[recipeId] = getRecipeInputs(next, recipeId);
          cachedRecipeOutputs[recipeId] = getRecipeOutputs(next, recipeId, craftDerived);
        }
        cachedRecipeThresholds = buildRecipeThresholds(
          cachedCaps,
          cachedReserves,
          cachedRecipeInputs,
        );
      } else {
        cachedRecipeInputs = null;
        cachedRecipeOutputs = null;
        cachedRecipeThresholds = null;
      }

      cachedBaseRates = null;
      cachedJobsBalanced = false;
      structureDirty = false;
    } else if (hasEnabledRecipes && (next.buildings?.hut ?? 0) === 0) {
      cachedReserves = getAutoplayRecipeInputReserves(next, cachedCaps);
      cachedRecipeThresholds = buildRecipeThresholds(
        cachedCaps,
        cachedReserves,
        cachedRecipeInputs,
      );
    }

    const loopLuxuryMask = getActiveLuxuryMask(next);
    if (cachedBaseRates === null || loopLuxuryMask !== cachedLuxuryMask) {
      cachedLuxuryMask = loopLuxuryMask;
      cachedBaseRates = getBaseResourceRates(next, { multipliers: cachedMultipliers });
      cachedJobsBalanced = false;
    }

    const stepCaps = cachedCaps;
    const stepMultipliers = cachedMultipliers;
    const stepBaseRates = cachedBaseRates;
    const stepRates = getResourceRates(next, {
      caps: stepCaps,
      multipliers: stepMultipliers,
      baseRates: stepBaseRates,
      buildingProd: cachedBuildingProd,
    });
    const stepReserves = cachedReserves;
    const stepCraftMultiplier = cachedCraftMultiplier;
    const stepDerived = {
      caps: stepCaps,
      multipliers: stepMultipliers,
      baseRates: stepBaseRates,
      rates: stepRates,
      reserves: stepReserves,
      craftMultiplier: stepCraftMultiplier,
      buildingCosts: cachedBuildingCosts,
      buildingProd: cachedBuildingProd,
      recipeInputs: cachedRecipeInputs,
      recipeOutputs: cachedRecipeOutputs,
      recipeThresholds: cachedRecipeThresholds,
      jobsBalanced: cachedJobsBalanced,
    };

    if (hasImmediateAutoplayAction(next, autoplay, stepDerived)) {
      const result = runTick(next, [], autoplay, stepDerived);
      next = result.state;
      remainingTicks -= 1;
      recordEventsInSummary(result.events, summary);

      let hasStructural = false;
      const repeatableEvents = [];
      for (const event of result.events) {
        if (
          event.type === 'BUILDING_PURCHASED' ||
          event.type === 'BUILDING_TOGGLED' ||
          event.type === 'TECH_RESEARCHED' ||
          event.type === 'UPGRADE_PURCHASED' ||
          event.type === 'JOB_ASSIGNED'
        ) {
          hasStructural = true;
        } else if (event.type === 'RECIPE_CRAFTED' || event.type === 'EXPEDITION_LAUNCHED') {
          repeatableEvents.push(event);
        }
      }

      if (hasStructural) {
        structureDirty = true;
        cp = null;
        singleStreak = null;
        repeatableTicksSinceStructural = 0;
        nextMultiJumpTick = 0;
        continue;
      }

      if (repeatableEvents.length > 0) {
        const compCapChanged =
          repeatableEvents.some(
            (ev) => ev.type === 'RECIPE_CRAFTED' && ev.recipeId === 'craftCompendium',
          ) && getCompendiumScienceCapDetails(next).bonus !== cachedCompendiumCapBonus;
        if (compCapChanged) {
          structureDirty = true;
          cp = null;
          singleStreak = null;
          repeatableTicksSinceStructural = 0;
          nextMultiJumpTick = 0;
          continue;
        }
        repeatableTicksSinceStructural += 1;
        const currentLuxuryMask = getActiveLuxuryMask(next);
        const primaryEvent = repeatableEvents[0];
        const primaryKey =
          primaryEvent.type === 'RECIPE_CRAFTED'
            ? `R:${primaryEvent.recipeId}`
            : `E:${primaryEvent.expeditionId}`;

        if (singleStreak !== null && currentLuxuryMask !== singleStreak.luxuryMask) {
          singleStreak = null;
        }

        if (repeatableEvents.length === 1) {
          if (
            singleStreak !== null &&
            singleStreak.key === primaryKey &&
            next.tick > singleStreak.tick &&
            currentLuxuryMask === singleStreak.luxuryMask
          ) {
            const case1Res = tryCaseOneJumpForAction(
              next,
              autoplay,
              primaryKey,
              remainingTicks,
              summary,
              stepDerived,
            );
            if (case1Res && case1Res.ticks > 0) {
              remainingTicks -= case1Res.ticks;
              cp = null;
              singleStreak = null;
              continue;
            }
          }
          singleStreak = { key: primaryKey, tick: next.tick, luxuryMask: currentLuxuryMask };
        } else {
          singleStreak = null;
        }

        if (cp === null) {
          cp = {
            tick: next.tick,
            anchorKey: primaryKey,
            resources: { ...next.resources },
            luxuryMask: currentLuxuryMask,
            luxuryChanged: false,
            countsSinceCp: { recipes: {}, expeditions: {} },
            actionsSeen: new Set(),
            inputIds: new Set(),
          };
        } else {
          for (const ev of repeatableEvents) {
            if (ev.type === 'RECIPE_CRAFTED') {
              cp.countsSinceCp.recipes[ev.recipeId] =
                (cp.countsSinceCp.recipes[ev.recipeId] ?? 0) + 1;
              cp.actionsSeen.add(`R:${ev.recipeId}`);
              for (const rIn of Object.keys(RECIPES[ev.recipeId].inputs)) {
                cp.inputIds.add(rIn);
              }
            } else if (ev.type === 'EXPEDITION_LAUNCHED') {
              cp.countsSinceCp.expeditions[ev.expeditionId] =
                (cp.countsSinceCp.expeditions[ev.expeditionId] ?? 0) + 1;
              cp.actionsSeen.add(`E:${ev.expeditionId}`);
              for (const rIn of Object.keys(EXPEDITIONS[ev.expeditionId].cost)) {
                cp.inputIds.add(rIn);
              }
            }
          }

          if (currentLuxuryMask !== cp.luxuryMask) {
            cp.luxuryChanged = true;
          }

          const closedCycle = repeatableEvents.some((ev) => {
            const key =
              ev.type === 'RECIPE_CRAFTED' ? `R:${ev.recipeId}` : `E:${ev.expeditionId}`;
            return key === cp.anchorKey;
          });

          if (closedCycle && next.tick > cp.tick) {
            const cycleTicks = next.tick - cp.tick;
            if (remainingTicks >= cycleTicks * 2) {
              let jumped = tryCaseOneJump(next, autoplay, cp, remainingTicks, summary, stepDerived);
              if (jumped <= 0) {
                jumped = tryCaseTwoJump(next, autoplay, cp, cycleTicks, remainingTicks, summary);
              }
              if (jumped > 0) {
                remainingTicks -= jumped;
                cp = null;
                singleStreak = null;
                continue;
              }
            }

            cp = {
              tick: next.tick,
              anchorKey: primaryKey,
              resources: { ...next.resources },
              luxuryMask: currentLuxuryMask,
              luxuryChanged: false,
              countsSinceCp: { recipes: {}, expeditions: {} },
              actionsSeen: new Set(),
              inputIds: new Set(),
            };
          }
        }
      }
      continue;
    }

    cachedJobsBalanced = true;
    if (repeatableTicksSinceStructural >= 2 && next.tick >= nextMultiJumpTick) {
      const multiJumped = tryAnalyticalMultiJump(
        next,
        autoplay,
        remainingTicks,
        summary,
        stepDerived,
      );
      if (multiJumped > 0) {
        remainingTicks -= multiJumped;
        if (getCompendiumScienceCapDetails(next).bonus !== cachedCompendiumCapBonus) {
          structureDirty = true;
        }
        cp = null;
        singleStreak = null;
        repeatableTicksSinceStructural = 0;
        nextMultiJumpTick = 0;
        continue;
      }
      nextMultiJumpTick = next.tick + 40;
    }

    const nextEventTicks = getTicksUntilNextEvent(next, autoplay, stepDerived);
    const jumpTicks = Math.min(remainingTicks, nextEventTicks);
    advanceResourcesLinear(next, jumpTicks, stepDerived);
    remainingTicks -= jumpTicks;

    const currentLuxuryMask = getActiveLuxuryMask(next);
    if (cp !== null && currentLuxuryMask !== cp.luxuryMask) {
      cp.luxuryChanged = true;
    }
    if (singleStreak !== null && currentLuxuryMask !== singleStreak.luxuryMask) {
      singleStreak = null;
    }
  }

  if (remainingTicks > 0) {
    advanceResourcesLinear(next, remainingTicks);
    remainingTicks = 0;
  }

  return {
    state: next,
    ticksSimulated: targetTicks - remainingTicks,
    summary,
  };
}
