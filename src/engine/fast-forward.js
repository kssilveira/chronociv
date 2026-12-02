import {
  BUILDINGS,
  EXPEDITIONS,
  RECIPES,
  RESOURCES,
  TICKS_PER_SECOND,
} from './definitions.js';
import { runTick } from './actions.js';
import {
  buildRecipeThresholds,
  getAutoplayRecipeInputReserves,
  getAutoplayRecipeThresholdCost,
  hasImmediateAutoplayAction,
  isInputReservedForHigherPriorityRecipe,
  wouldBuildingMakeRateNegative,
} from './autoplay.js';
import {
  cloneState,
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCompendiumScienceCapDetails,
  getCraftMultiplier,
  getExpeditionYields,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCapBonusDetails,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isBuildingUnlocked,
  isExpeditionUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from './derived.js';
import { EPSILON, clamp, roundResource } from './math.js';
import {
  AUTOPLAY_RECIPE_IDS,
  BUILDING_CONSUMPTION_ENTRIES,
  BUILDING_IDS,
  CAP_BONUS_RECIPE_IDS,
  CAP_BONUS_RESOURCES,
  EXPEDITION_COST_ENTRIES,
  EXPEDITION_ENTRIES,
  EXPEDITION_IDS,
  LUXURY_RESOURCES,
  RECIPE_IDS,
  REPEATABLE_TOPO_ORDER,
  RESOURCE_GATED_BUILDINGS,
  RESOURCE_IDS,
  STATIC_PROD_BUILDINGS,
  TECH_COST_ENTRIES,
  TECH_ENTRIES,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_COST_ENTRIES,
  UPGRADE_ENTRIES,
} from './registries.js';

const MAX_FAST_FORWARD_ITERATIONS = 50_000;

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
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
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

function ratesMatch(a, b) {
  if (!a || !b) return false;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    if ((a[id] ?? 0) !== (b[id] ?? 0)) return false;
  }
  return true;
}

function getTicksUntilCostAffordable(state, cost, caps, rates) {
  let maxTicks = 0;
  for (const resourceId in cost) {
    const required = cost[resourceId];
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

function getTicksUntilNextEvent(state, autoplay, derived = null) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRates = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
  const buildingProdCache = derived?.buildingProd ?? null;
  const rates =
    derived?.rates ?? getResourceRates(state, { caps, multipliers, baseRates, buildingProd: buildingProdCache });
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

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates, buildingProd: buildingProdCache })) {
      continue;
    }

    const consEntries = BUILDING_CONSUMPTION_ENTRIES[id];
    for (let j = 0; j < consEntries.length; j += 1) {
      const [resId, perUnit] = consEntries[j];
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
    let hasPositive = false;
    let allFinite = true;
    let maxFillTicks = 0;
    let anyRoom = false;
    for (const resId in prodMap) {
      const gain = prodMap[resId];
      if (gain <= 0) continue;
      hasPositive = true;
      const cap = caps[resId];
      if (!Number.isFinite(cap)) {
        allFinite = false;
        break;
      }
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
    if (
      hasPositive &&
      allFinite &&
      anyRoom &&
      Number.isFinite(maxFillTicks) &&
      maxFillTicks > 0 &&
      maxFillTicks < minTicks
    ) {
      minTicks = maxFillTicks;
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
    const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
    const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
    const recipeOutputsCache = derived?.recipeOutputs ?? null;
    const recipeThresholdsCache = derived?.recipeThresholds ?? null;
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      if (autoplay.recipes[recipeId] !== true) continue;
      if (!isRecipeUnlocked(state, recipeId)) continue;
      if (!hasRecipeOutputRoom(state, recipeId, { caps, craftMultiplier, recipeOutputs: recipeOutputsCache })) {
        const outputs =
          recipeOutputsCache?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier });
        for (const resId in outputs) {
          if (outputs[resId] > 0 && (rates[resId] ?? 0) < -EPSILON) {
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
        getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves, derived);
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
        for (const resId in def.yields) {
          if (def.yields[resId] > 0 && (rates[resId] ?? 0) < -EPSILON) {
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
  for (const resourceId in rates) {
    const perSecond = rates[resourceId];
    const before = state.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const totalDelta = (perSecond / TICKS_PER_SECOND) * ticks;
    state.resources[resourceId] = roundResource(clamp(before + totalDelta, 0, cap));
  }
  state.tick += ticks;
}

function getTicksUntilCostUnderRates(state, cost, caps, effPerTick) {
  let maxTicks = 0;
  for (const resourceId in cost) {
    const required = cost[resourceId];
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
    for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
      const [techId, def] = TECH_ENTRIES[i];
      if (autoplay.technologies[techId] !== true) continue;
      if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    for (let i = 0; i < UPGRADE_ENTRIES.length; i += 1) {
      const [upgradeId, def] = UPGRADE_ENTRIES[i];
      if (autoplay.upgrades[upgradeId] !== true) continue;
      if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
      const t = getTicksUntilCostUnderRates(state, def.cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
    const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
    const recipeOutputsCache = derived?.recipeOutputs ?? null;
    const recipeThresholdsCache = derived?.recipeThresholds ?? null;
    for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
      const recipeId = AUTOPLAY_RECIPE_IDS[i];
      if (autoplay.recipes[recipeId] !== true) continue;
      if (isExcluded(`R:${recipeId}`)) continue;
      if (!isRecipeUnlocked(state, recipeId)) continue;
      if (!hasRecipeOutputRoom(state, recipeId, { caps, craftMultiplier, recipeOutputs: recipeOutputsCache })) {
        const outputs =
          recipeOutputsCache?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier });
        let roomOpening = false;
        for (const resId in outputs) {
          if (outputs[resId] > 0 && (effPerTick[resId] ?? 0) < -EPSILON) {
            roomOpening = true;
            break;
          }
        }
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
        getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves, derived);
      const t = getTicksUntilCostUnderRates(state, thresholdCost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    for (let i = 0; i < EXPEDITION_ENTRIES.length; i += 1) {
      const [expeditionId, def] = EXPEDITION_ENTRIES[i];
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (isExcluded(`E:${expeditionId}`)) continue;
      if (!isExpeditionUnlocked(state, expeditionId)) continue;
      if (!hasExpeditionOutputRoom(state, expeditionId, { caps })) {
        let roomOpening = false;
        for (const resId in def.yields) {
          if (def.yields[resId] > 0 && (effPerTick[resId] ?? 0) < -EPSILON) {
            roomOpening = true;
            break;
          }
        }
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
    for (let i = 0; i < BUILDING_IDS.length; i += 1) {
      const buildingId = BUILDING_IDS[i];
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

  const inputs = isRecipe
    ? (derived?.recipeInputs?.[actionId] ?? getRecipeInputs(state, actionId))
    : def.cost;
  const outputs = isRecipe
    ? (derived?.recipeOutputs?.[actionId] ?? getRecipeOutputs(state, actionId, derived))
    : getExpeditionYields(state, actionId);
  const inputEntries = Object.entries(inputs);
  if (inputEntries.length !== 1) {
    return null;
  }

  const [rIn, costAmount] = inputEntries[0];
  if (!(costAmount > 0)) return null;

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const triggerCost = isRecipe
    ? (derived?.recipeThresholds?.[actionId] ??
        getAutoplayRecipeThresholdCost(state, actionId, caps, derived?.reserves, derived))
    : def.cost;
  const triggerAmount = triggerCost[rIn] ?? costAmount;
  const rates = derived?.rates ?? getResourceRates(state, { caps, multipliers });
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

  for (const rOut in outputs) {
    const gain = outputs[rOut];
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

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, buildingProd: derived?.buildingProd })) continue;

    const consEntries = BUILDING_CONSUMPTION_ENTRIES[id];
    for (let j = 0; j < consEntries.length; j += 1) {
      const [resId, perUnit] = consEntries[j];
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

    const prodMap = derived?.buildingProd?.[id] ?? getBuildingProductionPerSecond(state, id);
    let hasPositive = false;
    let allFinite = true;
    let maxFillTicks = 0;
    let anyRoom = false;
    for (const resId in prodMap) {
      if (prodMap[resId] <= 0) continue;
      hasPositive = true;
      const cap = caps[resId];
      if (!Number.isFinite(cap)) {
        allFinite = false;
        break;
      }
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
    if (hasPositive && allFinite && anyRoom && Number.isFinite(maxFillTicks)) {
      maxSafeTicks = Math.min(maxSafeTicks, maxFillTicks - periodTicks);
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

function tryCaseTwoJump(state, autoplay, cp, cycleTicks, remainingTicks, summary, derived = null) {
  if (getActiveLuxuryMask(state) !== cp.luxuryMask) {
    return 0;
  }
  for (const recipeId of CAP_BONUS_RECIPE_IDS) {
    if ((cp.countsSinceCp.recipes[recipeId] ?? 0) > 0) {
      for (const rOut in RECIPES[recipeId].outputs) {
        if (RESOURCES[rOut]?.capBonus || (RESOURCES[rOut]?.scienceCapBonusPerUnit ?? 0) > 0) {
          const details = getResourceCapBonusDetails(state, rOut);
          if (details.bonus < details.maxBonus - EPSILON) {
            return 0;
          }
        }
      }
    }
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const rates = derived?.rates ?? getResourceRates(state, { caps });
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

  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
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
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    cycleEffPerTick[r] = (effDelta[r] ?? 0) / cycleTicks;
  }
  const safeCycles = getSafeTicksBeforeOtherAutoplay(
    state,
    autoplay,
    caps,
    cycleEffPerTick,
    null,
    cycleTicks,
    derived,
  );
  if (Number.isFinite(safeCycles)) {
    maxCycles = Math.min(maxCycles, Math.floor(safeCycles / cycleTicks));
  }

  if (maxCycles < 1) {
    return 0;
  }

  const T = maxCycles * cycleTicks;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const cap = caps[r] ?? Infinity;
    const nextAmount = (state.resources[r] ?? 0) + maxCycles * (effDelta[r] ?? 0);
    state.resources[r] = roundResource(clamp(nextAmount, 0, cap));
  }
  state.tick += T;

  for (const recipeId in cp.countsSinceCp.recipes) {
    summary.recipes[recipeId] =
      (summary.recipes[recipeId] ?? 0) + maxCycles * cp.countsSinceCp.recipes[recipeId];
  }
  for (const expeditionId in cp.countsSinceCp.expeditions) {
    summary.expeditions[expeditionId] =
      (summary.expeditions[expeditionId] ?? 0) +
      maxCycles * cp.countsSinceCp.expeditions[expeditionId];
  }

  return T;
}

function getCapBonusOutputDescriptor(outputs) {
  for (let i = 0; i < CAP_BONUS_RESOURCES.length; i += 1) {
    const entry = CAP_BONUS_RESOURCES[i];
    if ((outputs[entry.id] ?? 0) > 0) {
      return {
        sourceResource: entry.id,
        targetResource: entry.targetResource,
        perCraft: (outputs[entry.id] ?? 0) * entry.perUnit,
      };
    }
  }
  return null;
}

function tryAnalyticalMultiJump(state, autoplay, remainingTicks, summary, derived = null) {
  if (remainingTicks < 60 || !autoplay) return 0;

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
  const buildingProdCache = derived?.buildingProd ?? null;
  const recipeInputsCache = derived?.recipeInputs ?? null;
  const recipeOutputsCache = derived?.recipeOutputs ?? null;
  const recipeThresholdsCache = derived?.recipeThresholds ?? null;
  const rates =
    derived?.rates ?? getResourceRates(state, { caps, multipliers, buildingProd: buildingProdCache });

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
  const capBonusActive = [];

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
      ? (recipeThresholdsCache?.[actionId] ??
          getAutoplayRecipeThresholdCost(state, actionId, caps, reserves, derived))
      : EXPEDITIONS[actionId].cost;

    const capBonusDesc = isRecipe && CAP_BONUS_RECIPE_IDS.has(actionId)
      ? getCapBonusOutputDescriptor(outputs)
      : null;
    let capGrowthTarget = null;
    let capGrowthPerCraft = 0;
    if (capBonusDesc) {
      const capDetails = getResourceCapBonusDetails(state, capBonusDesc.sourceResource);
      const targetRes = capBonusDesc.targetResource;
      const rawThreshold = roundResource((inputs[targetRes] ?? 0) + (reserves[targetRes] ?? 0));
      if (
        capDetails.bonus < capDetails.maxBonus - EPSILON &&
        rawThreshold > (caps[targetRes] ?? Infinity) + EPSILON
      ) {
        capGrowthTarget = targetRes;
        capGrowthPerCraft = capBonusDesc.perCraft;
      }
    }

    let inBand = true;
    let lambda = 1;
    for (const rIn in inputs) {
      const costAmt = inputs[rIn];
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
      const effectiveCostPerCraft =
        rIn === capGrowthTarget ? costAmt + capGrowthPerCraft : costAmt;
      if (!hasSurplusStockpile) {
        if (supply <= EPSILON) {
          lambda = 0;
          break;
        }
        lambda = Math.min(lambda, supply / effectiveCostPerCraft);
      }
    }
    if (!inBand || lambda <= EPSILON) continue;

    const actionEntry = { key, isRecipe, actionId, inputs, outputs, triggerCost, lambda, capBonusDesc };
    activeActions.push(actionEntry);
    activeKeys.add(key);
    if (capBonusDesc) {
      capBonusActive.push(actionEntry);
    }

    for (const rIn in inputs) {
      const costAmt = inputs[rIn];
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
    for (const rOut in outputs) {
      const gain = outputs[rOut];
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
  const capGrowingTargetResources = new Set();
  for (let c = 0; c < capBonusActive.length; c += 1) {
    const capAction = capBonusActive[c];
    const desc = capAction.capBonusDesc;
    const capDetails = getResourceCapBonusDetails(state, desc.sourceResource);
    if (capDetails.bonus < capDetails.maxBonus - EPSILON) {
      const targetRes = desc.targetResource;
      const targetCap = caps[targetRes] ?? Infinity;
      const capGrowthPerTick = capAction.lambda * desc.perCraft;
      const rawThreshold = roundResource(
        (capAction.inputs[targetRes] ?? 0) + (reserves[targetRes] ?? 0),
      );
      if (rawThreshold > targetCap + EPSILON) {
        if ((netPerTick[targetRes] ?? 0) + EPSILON < capGrowthPerTick) {
          return 0;
        }
        capGrowingTargetResources.add(targetRes);
      }

      const maxReachableTarget = targetCap + (capDetails.maxBonus - capDetails.bonus);
      let neededTarget = Infinity;
      if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
        for (let i = 0; i < TECH_ENTRIES.length; i += 1) {
          const [techId, def] = TECH_ENTRIES[i];
          if (autoplay.technologies[techId] !== true) continue;
          if (isTechResearched(state, techId) || !isTechUnlocked(state, techId)) continue;
          const costAmt = def.cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }
      if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
        for (let i = 0; i < UPGRADE_ENTRIES.length; i += 1) {
          const [upgradeId, def] = UPGRADE_ENTRIES[i];
          if (autoplay.upgrades[upgradeId] !== true) continue;
          if (isUpgradePurchased(state, upgradeId) || !isUpgradeUnlocked(state, upgradeId)) continue;
          const costAmt = def.cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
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
          const cost =
            derived?.buildingCosts?.[buildingId] ?? getBuildingCost(buildingId, owned, state);
          const costAmt = cost[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }

      const unitPerCraft = RESOURCES[desc.sourceResource]?.capBonus?.perUnit ?? desc.perCraft;
      const rateOfCap = capAction.lambda * desc.perCraft;
      if (rateOfCap > EPSILON) {
        if (Number.isFinite(neededTarget)) {
          const neededBonus = Math.ceil((neededTarget - targetCap) / unitPerCraft) * unitPerCraft;
          maxSafeTicks = Math.min(
            maxSafeTicks,
            Math.floor(neededBonus / rateOfCap) - safetyTicks,
          );
        }
        // Stop before hitting maxBonus (or rawThreshold) so threshold regime transition stays exact
        const bonusHeadroom = capDetails.maxBonus - capDetails.bonus;
        if (rawThreshold > targetCap + EPSILON) {
          const ceilingBonus = Math.min(bonusHeadroom, rawThreshold - targetCap);
          maxSafeTicks = Math.min(
            maxSafeTicks,
            Math.floor(ceilingBonus / rateOfCap) - safetyTicks,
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
    if (eff > EPSILON && Number.isFinite(cap) && !capGrowingTargetResources.has(r)) {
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

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, buildingProd: buildingProdCache })) continue;
    const prodMap = buildingProdCache?.[id] ?? getBuildingProductionPerSecond(state, id);
    let hasPositive = false;
    let allFinite = true;
    let maxFillTicks = 0;
    let anyRoom = false;
    for (const resId in prodMap) {
      if (prodMap[resId] <= 0) continue;
      hasPositive = true;
      const cap = caps[resId];
      if (!Number.isFinite(cap)) {
        allFinite = false;
        break;
      }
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
    if (hasPositive && allFinite && anyRoom && Number.isFinite(maxFillTicks)) {
      maxSafeTicks = Math.min(maxSafeTicks, maxFillTicks - safetyTicks);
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
    for (const rIn in a.inputs) {
      const costAmt = a.inputs[rIn];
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
    for (const rIn in a.inputs) {
      simRes[rIn] = Math.max(0, (simRes[rIn] ?? 0) - k * a.inputs[rIn]);
    }
    for (const rOut in a.outputs) {
      simRes[rOut] = (simRes[rOut] ?? 0) + k * a.outputs[rOut];
    }
  }

  if (totalLaunches < 4) return 0;

  const postCaps = capBonusActive.length > 0 ? getResourceCaps({ ...state, resources: simRes }) : caps;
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

function getCapBonusSignature(state) {
  let sig = '';
  for (let i = 0; i < CAP_BONUS_RESOURCES.length; i += 1) {
    const entry = CAP_BONUS_RESOURCES[i];
    sig += `${getResourceCapBonusDetails(state, entry.id).bonus},`;
  }
  return sig;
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
  let cachedCapBonusSig = '';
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
  let cachedNegativeRateBlocked = {};
  let prevStepRates = null;

  while (remainingTicks > 0 && iterations < MAX_FAST_FORWARD_ITERATIONS) {
    iterations += 1;

    if (structureDirty) {
      cachedCaps = getResourceCaps(next);
      cachedCapBonusSig = getCapBonusSignature(next);
      cachedMultipliers = getResourceMultipliers(next);
      cachedCraftMultiplier = hasEnabledRecipes ? getCraftMultiplier(next) : 1;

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
      for (let i = 0; i < STATIC_PROD_BUILDINGS.length; i += 1) {
        const [buildingId] = STATIC_PROD_BUILDINGS[i];
        cachedBuildingProd[buildingId] = getBuildingProductionPerSecond(next, buildingId);
      }

      if (hasEnabledRecipes) {
        cachedReserves = getAutoplayRecipeInputReserves(next, cachedCaps, {
          buildingCosts: cachedBuildingCosts,
        });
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
        cachedReserves = null;
        cachedRecipeInputs = null;
        cachedRecipeOutputs = null;
        cachedRecipeThresholds = null;
      }

      cachedBaseRates = null;
      cachedJobsBalanced = false;
      cachedNegativeRateBlocked = {};
      prevStepRates = null;
      structureDirty = false;
    } else if (hasEnabledRecipes) {
      let needsReserveRefresh = false;
      for (let i = 0; i < RESOURCE_GATED_BUILDINGS.length; i += 1) {
        if ((next.buildings?.[RESOURCE_GATED_BUILDINGS[i]] ?? 0) === 0) {
          needsReserveRefresh = true;
          break;
        }
      }
      if (needsReserveRefresh) {
        cachedReserves = getAutoplayRecipeInputReserves(next, cachedCaps, {
          buildingCosts: cachedBuildingCosts,
        });
        cachedRecipeThresholds = buildRecipeThresholds(
          cachedCaps,
          cachedReserves,
          cachedRecipeInputs,
        );
      }
    }

    const loopLuxuryMask = getActiveLuxuryMask(next);
    if (cachedBaseRates === null || loopLuxuryMask !== cachedLuxuryMask) {
      cachedLuxuryMask = loopLuxuryMask;
      cachedBaseRates = getBaseResourceRates(next, {
        multipliers: cachedMultipliers,
        buildingProd: cachedBuildingProd,
      });
      cachedJobsBalanced = false;
      cachedNegativeRateBlocked = {};
      prevStepRates = null;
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
    if (prevStepRates !== null && !ratesMatch(prevStepRates, stepRates)) {
      cachedNegativeRateBlocked = {};
    }
    prevStepRates = stepRates;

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
      negativeRateBlocked: cachedNegativeRateBlocked,
    };

    if (hasImmediateAutoplayAction(next, autoplay, stepDerived)) {
      const result = runTick(next, [], autoplay, stepDerived);
      next = result.state;
      remainingTicks -= 1;
      recordEventsInSummary(result.events, summary);

      let hasStructural = false;
      const repeatableEvents = [];
      for (let i = 0; i < result.events.length; i += 1) {
        const event = result.events[i];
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
        let capBonusChanged = false;
        for (let i = 0; i < repeatableEvents.length; i += 1) {
          const ev = repeatableEvents[i];
          if (ev.type === 'RECIPE_CRAFTED' && CAP_BONUS_RECIPE_IDS.has(ev.recipeId)) {
            const newSig = getCapBonusSignature(next);
            if (newSig !== cachedCapBonusSig) {
              capBonusChanged = true;
              cachedCapBonusSig = newSig;
            }
            break;
          }
        }
        if (capBonusChanged) {
          cachedCaps = getResourceCaps(next);
          if (hasEnabledRecipes) {
            cachedRecipeThresholds = buildRecipeThresholds(
              cachedCaps,
              cachedReserves,
              cachedRecipeInputs,
            );
          }
          cp = null;
          singleStreak = null;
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
              {
                caps: cachedCaps,
                multipliers: cachedMultipliers,
                rates: stepRates,
                reserves: cachedReserves,
                craftMultiplier: cachedCraftMultiplier,
                buildingCosts: cachedBuildingCosts,
                buildingProd: cachedBuildingProd,
                recipeInputs: cachedRecipeInputs,
                recipeOutputs: cachedRecipeOutputs,
                recipeThresholds: cachedRecipeThresholds,
                negativeRateBlocked: cachedNegativeRateBlocked,
              },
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
          for (let i = 0; i < repeatableEvents.length; i += 1) {
            const ev = repeatableEvents[i];
            if (ev.type === 'RECIPE_CRAFTED') {
              cp.countsSinceCp.recipes[ev.recipeId] =
                (cp.countsSinceCp.recipes[ev.recipeId] ?? 0) + 1;
              cp.actionsSeen.add(`R:${ev.recipeId}`);
              for (const rIn in RECIPES[ev.recipeId].inputs) {
                cp.inputIds.add(rIn);
              }
            } else if (ev.type === 'EXPEDITION_LAUNCHED') {
              cp.countsSinceCp.expeditions[ev.expeditionId] =
                (cp.countsSinceCp.expeditions[ev.expeditionId] ?? 0) + 1;
              cp.actionsSeen.add(`E:${ev.expeditionId}`);
              for (const rIn in EXPEDITIONS[ev.expeditionId].cost) {
                cp.inputIds.add(rIn);
              }
            }
          }

          if (currentLuxuryMask !== cp.luxuryMask) {
            cp.luxuryChanged = true;
          }

          let closedCycle = false;
          for (let i = 0; i < repeatableEvents.length; i += 1) {
            const ev = repeatableEvents[i];
            const key =
              ev.type === 'RECIPE_CRAFTED' ? `R:${ev.recipeId}` : `E:${ev.expeditionId}`;
            if (key === cp.anchorKey) {
              closedCycle = true;
              break;
            }
          }

          if (closedCycle && next.tick > cp.tick) {
            const cycleTicks = next.tick - cp.tick;
            if (remainingTicks >= cycleTicks * 2) {
              let jumped = tryCaseOneJump(next, autoplay, cp, remainingTicks, summary, stepDerived);
              if (jumped <= 0) {
                jumped = tryCaseTwoJump(
                  next,
                  autoplay,
                  cp,
                  cycleTicks,
                  remainingTicks,
                  summary,
                  stepDerived,
                );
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
        const newSig = getCapBonusSignature(next);
        if (newSig !== cachedCapBonusSig) {
          cachedCapBonusSig = newSig;
          cachedCaps = getResourceCaps(next);
          if (hasEnabledRecipes) {
            cachedRecipeThresholds = buildRecipeThresholds(
              cachedCaps,
              cachedReserves,
              cachedRecipeInputs,
            );
          }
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
