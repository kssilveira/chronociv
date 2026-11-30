import { BUILDINGS, RESOURCES, TICKS_PER_SECOND } from './definitions.js';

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

  return {
    version: 1,
    tick: 0,
    resources,
    buildings,
  };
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

    for (const [resourceId, perSecond] of Object.entries(def.productionPerSecond)) {
      rates[resourceId] = roundResource((rates[resourceId] ?? 0) + count * perSecond);
    }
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
 * Create a default, JSON-serializable AutoplayConfig.
 */
export function createDefaultAutoplay() {
  const buildings = {};
  for (const id of Object.keys(BUILDINGS)) {
    buildings[id] = false;
  }
  return { buildings };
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
  };
  const events = [];
  const caps = getResourceCaps(next);

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    if (action.type === 'BUY_BUILDING') {
      tryBuyBuilding(next, action.buildingId, 'player', events);
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    for (const buildingId of Object.keys(BUILDINGS)) {
      if (autoplay.buildings[buildingId] === true) {
        tryBuyBuilding(next, buildingId, 'autoplay', events);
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
