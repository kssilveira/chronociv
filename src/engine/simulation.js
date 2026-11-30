import {
  BUILDINGS,
  JOBS,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TICKS_PER_SECOND,
} from './definitions.js';

const RESOURCE_PRECISION = 1e6;
const EPSILON = 1e-9;

function roundResource(value) {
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
  for (const id of Object.keys(BUILDINGS)) {
    buildings[id] = 0;
  }

  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = 0;
  }

  return {
    version: 1,
    tick: 0,
    resources,
    buildings,
    jobs,
  };
}

/**
 * Compute total settlement population granted by housing buildings.
 */
export function getPopulation(state) {
  let total = 0;
  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    const housing = def.housing ?? 0;
    if (housing > 0) {
      total += (state.buildings?.[buildingId] ?? 0) * housing;
    }
  }
  return total;
}

/**
 * Compute total number of settlers currently assigned to jobs.
 */
export function getAssignedWorkers(state) {
  let assigned = 0;
  for (const jobId of Object.keys(JOBS)) {
    assigned += state.jobs?.[jobId] ?? 0;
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
 * Compute the scaled resource cost for the next unit of a building.
 */
export function getBuildingCost(buildingId, count) {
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
    cost[resourceId] = Math.ceil(baseAmount * multiplier);
  }
  return cost;
}

/**
 * Compute storage caps for all defined resources.
 */
export function getResourceCaps(_state) {
  const caps = {};
  for (const [id, def] of Object.entries(RESOURCES)) {
    caps[id] = def.baseCap;
  }
  return caps;
}

/**
 * Compute net per-second production rates for all defined resources.
 */
export function getResourceRates(state) {
  const rates = {};
  for (const id of Object.keys(RESOURCES)) {
    rates[id] = 0;
  }

  for (const [buildingId, def] of Object.entries(BUILDINGS)) {
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, perSecond] of Object.entries(def.productionPerSecond ?? {})) {
      rates[resourceId] = roundResource((rates[resourceId] ?? 0) + count * perSecond);
    }
  }

  for (const [jobId, def] of Object.entries(JOBS)) {
    const count = state.jobs?.[jobId] ?? 0;
    if (count <= 0) continue;

    for (const [resourceId, perSecond] of Object.entries(def.productionPerSecond ?? {})) {
      rates[resourceId] = roundResource((rates[resourceId] ?? 0) + count * perSecond);
    }
  }

  const population = getPopulation(state);
  if (population > 0) {
    rates.food = roundResource((rates.food ?? 0) - population * SETTLER_FOOD_UPKEEP_PER_SECOND);
  }

  return rates;
}

/**
 * Compute seconds remaining until a resource reaches its storage cap,
 * returning 0 if full or null if the resource has no finite cap or positive rate.
 */
export function getTimeToCapSeconds(state, resourceId) {
  const amount = state.resources?.[resourceId] ?? 0;
  const cap = getResourceCaps(state)[resourceId];
  const rate = getResourceRates(state)[resourceId] ?? 0;

  if (!Number.isFinite(cap)) {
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
export function getTimeToEmptySeconds(state, resourceId) {
  const amount = state.resources?.[resourceId] ?? 0;
  const rate = getResourceRates(state)[resourceId] ?? 0;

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
export function getTimeToAfford(state, cost) {
  const caps = getResourceCaps(state);
  const rates = getResourceRates(state);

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
export function getBuildingMaxCount(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const caps = getResourceCaps(state);
  const hasBoundedCost = Object.entries(building.baseCost).some(
    ([resourceId, baseAmount]) => baseAmount > 0 && Number.isFinite(caps[resourceId]),
  );
  if (!hasBoundedCost) {
    return null;
  }

  for (let count = 0; ; count += 1) {
    const cost = getBuildingCost(buildingId, count);
    for (const [resourceId, required] of Object.entries(cost)) {
      const cap = caps[resourceId];
      if (Number.isFinite(cap) && required > cap + EPSILON) {
        return count;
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
export function getTimeToMaxBuilding(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount = getBuildingMaxCount(state, buildingId);
  if (maxCount === null) {
    return { status: 'unbounded', seconds: null, maxCount: null };
  }

  const simState = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    jobs: { ...state.jobs },
  };
  let totalSeconds = 0;

  while ((simState.buildings[buildingId] ?? 0) < maxCount) {
    const owned = simState.buildings[buildingId] ?? 0;
    const cost = getBuildingCost(buildingId, owned);
    const afford = getTimeToAfford(simState, cost);

    if (afford.status === 'capped') {
      break;
    }
    if (afford.status === 'stalled') {
      return { status: 'stalled', seconds: null, maxCount };
    }
    if (afford.status === 'waiting' && afford.seconds > 0) {
      const caps = getResourceCaps(simState);
      const rates = getResourceRates(simState);
      for (const [resourceId, rate] of Object.entries(rates)) {
        const before = simState.resources[resourceId] ?? 0;
        const cap = caps[resourceId] ?? Infinity;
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
export function getBuildingMaxProgress(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount = getBuildingMaxCount(state, buildingId);
  if (maxCount === null) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  if (maxCount <= 0 || owned >= maxCount) {
    return 1;
  }

  const nextProgress = getCostProgress(state, getBuildingCost(buildingId, owned));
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
export function hasRecipeOutputRoom(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;

  const caps = getResourceCaps(state);
  for (const [resourceId, gain] of Object.entries(recipe.outputs)) {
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
 * Check whether `recipeId` can be crafted with current resources and storage room.
 */
export function canCraftRecipe(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  return canAfford(state, recipe.inputs) && hasRecipeOutputRoom(state, recipeId);
}

/**
 * Create a default, JSON-serializable AutoplayConfig.
 */
export function createDefaultAutoplay() {
  const buildings = {};
  for (const id of Object.keys(BUILDINGS)) {
    buildings[id] = false;
  }
  const recipes = {};
  for (const id of Object.keys(RECIPES)) {
    recipes[id] = false;
  }
  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = false;
  }
  return { buildings, recipes, jobs };
}

/**
 * Return true if buying one more `buildingId` would make any resource's net rate
 * negative or worsen an already-negative net rate.
 */
export function wouldBuildingMakeRateNegative(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;

  const beforeRates = getResourceRates(state);
  const afterState = {
    ...state,
    buildings: {
      ...state.buildings,
      [building.id]: (state.buildings?.[building.id] ?? 0) + 1,
    },
  };
  const afterRates = getResourceRates(afterState);

  for (const resourceId of Object.keys(RESOURCES)) {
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
  if (!building) return false;

  const currentCount = next.buildings[building.id] ?? 0;
  const cost = getBuildingCost(building.id, currentCount);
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

function tryCraftRecipe(next, recipeId, source, events) {
  const recipe = RECIPES[recipeId];
  if (!recipe || !canCraftRecipe(next, recipe.id)) return false;

  const caps = getResourceCaps(next);
  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - amount));
  }
  for (const [resourceId, gain] of Object.entries(recipe.outputs)) {
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + gain, 0, cap));
  }

  events.push({
    type: 'RECIPE_CRAFTED',
    recipeId: recipe.id,
    inputs: recipe.inputs,
    outputs: recipe.outputs,
    source,
  });
  return true;
}

function tryAssignJob(next, jobId, delta, source, events) {
  const job = JOBS[jobId];
  if (!job || !Number.isInteger(delta) || delta === 0) return false;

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

/**
 * Advance the simulation by one fixed tick, applying queued player actions
 * followed by enabled autoplay rules.
 */
export function tick(state, actions = [], autoplay = null) {
  const next = {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    jobs: { ...state.jobs },
  };
  const events = [];
  const caps = getResourceCaps(next);

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    if (action.type === 'BUY_BUILDING') {
      tryBuyBuilding(next, action.buildingId, 'player', events);
    } else if (action.type === 'CRAFT_RECIPE') {
      tryCraftRecipe(next, action.recipeId, 'player', events);
    } else if (action.type === 'ASSIGN_JOB') {
      tryAssignJob(next, action.jobId, action.delta, 'player', events);
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (
        autoplay.buildings[buildingId] === true &&
        !wouldBuildingMakeRateNegative(next, buildingId)
      ) {
        tryBuyBuilding(next, buildingId, 'autoplay', events);
      }
    }
  }

  if (autoplay?.jobs && typeof autoplay.jobs === 'object') {
    for (const jobId of Object.keys(JOBS)) {
      if (autoplay.jobs[jobId] === true) {
        const idle = getIdleSettlers(next);
        if (idle > 0) {
          tryAssignJob(next, jobId, idle, 'autoplay', events);
        }
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    for (const recipeId of Object.keys(RECIPES)) {
      if (autoplay.recipes[recipeId] === true) {
        tryCraftRecipe(next, recipeId, 'autoplay', events);
      }
    }
  }

  const rates = getResourceRates(next);
  for (const [resourceId, perSecond] of Object.entries(rates)) {
    const before = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const perTick = perSecond / TICKS_PER_SECOND;
    next.resources[resourceId] = roundResource(clamp(before + perTick, 0, cap));
  }

  next.tick += 1;
  return { state: next, events };
}
