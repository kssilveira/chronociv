import {
  BUILDINGS,
  EXPEDITIONS,
  JOBS,
  RECIPES,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
  UPGRADES,
} from './definitions.js';
import {
  buildRecipeThresholds,
  canAutoplayCraftRecipe,
  getAutoplayRecipeInputReserves,
  resolveStarvingBuildings,
  runAutoplayActiveBuildings,
  runAutoplayJobs,
  wouldBuildingMakeRateNegative,
} from './autoplay.js';
import {
  canAfford,
  canBuyUpgrade,
  canLaunchExpedition,
  canResearchTech,
  cloneState,
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getExpeditionYields,
  getIdleSettlers,
  getMaxCraftCount,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  isBuildingUnlocked,
  isJobUnlocked,
} from './derived.js';
import { EPSILON, clamp, roundResource } from './math.js';
import {
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  CAP_BONUS_RECIPE_IDS,
  EXPEDITION_IDS,
  RECIPE_IDS,
  RESOURCE_GATED_BUILDINGS,
  RESOURCE_IDS,
  STATIC_PROD_BUILDINGS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_IDS,
} from './registries.js';

function ratesMatch(a, b) {
  if (!a || !b) return false;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    if ((a[id] ?? 0) !== (b[id] ?? 0)) return false;
  }
  return true;
}

function tryBuyBuilding(next, buildingId, source, events) {
  const building = BUILDINGS[buildingId];
  if (!building || !isBuildingUnlocked(next, building.id)) return false;

  const currentCount = next.buildings[building.id] ?? 0;
  const cost = getBuildingCost(building.id, currentCount, next);
  if (!canAfford(next, cost)) return false;

  for (const resourceId in cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - cost[resourceId]));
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
  if (!derived && !canCraftRecipeFallback(next, recipe.id, craftDerived)) {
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

  for (const resourceId in unitInputs) {
    const total = roundResource(unitInputs[resourceId] * actualCount);
    totalInputs[resourceId] = total;
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - total));
  }
  for (const resourceId in unitOutputs) {
    const total = roundResource(unitOutputs[resourceId] * actualCount);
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

function canCraftRecipeFallback(state, recipeId, derived) {
  return getMaxCraftCount(state, recipeId, derived) > 0;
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

  for (const resourceId in tech.cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - tech.cost[resourceId]));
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

  for (const resourceId in upgrade.cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - upgrade.cost[resourceId]));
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
  for (const resourceId in expedition.cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - expedition.cost[resourceId]));
  }
  for (const resourceId in yields) {
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + yields[resourceId], 0, cap));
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

export function runTick(state, actions = [], autoplay = null, initialDerived = null) {
  const next = cloneState(state);
  const events = [];
  let structureChanged = actions.length > 0;
  let ratesDirty = actions.length > 0;
  let resourcesChanged = actions.length > 0;
  const initialLuxuryMask = initialDerived ? getActiveLuxuryMask(next) : null;

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i];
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
        if (CAP_BONUS_RECIPE_IDS.has(recipeId)) {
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

  const buildingProdCache =
    !structureChanged && initialDerived?.buildingProd ? initialDerived.buildingProd : null;
  const starved = resolveStarvingBuildings(next, events, {
    caps,
    multipliers,
    baseRates: endBaseRates,
    buildingProd: buildingProdCache,
  });

  const rates =
    baseRatesValid && !resourcesChanged && !starved && initialDerived?.rates != null
      ? initialDerived.rates
      : getResourceRates(next, {
          caps,
          multipliers,
          baseRates: endBaseRates,
          buildingProd: buildingProdCache,
        });

  for (const resourceId in rates) {
    const perSecond = rates[resourceId];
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

/**
 * Advance `state` by `count` fixed ticks (`actions` applied on tick 0),
 * reusing derived tables across non-structural ticks for high-speed execution
 * while staying bit-for-bit identical to calling `tick()` `count` times.
 */
export function stepTicks(state, count, actions = [], autoplay = null, { includeTick = false } = {}) {
  if (!Number.isInteger(count) || count <= 0) {
    return { state, events: [] };
  }
  if (count === 1) {
    const result = runTick(state, actions, autoplay, null);
    if (!includeTick || result.events.length === 0) {
      return result;
    }
    return {
      state: result.state,
      events: result.events.map((ev) => ({ ...ev, tick: result.state.tick })),
    };
  }

  let cur = state;
  const allEvents = [];
  const hasEnabledRecipes = Boolean(
    autoplay?.recipes &&
      typeof autoplay.recipes === 'object' &&
      RECIPE_IDS.some((id) => autoplay.recipes[id] === true),
  );

  let structureDirty = true;
  let cachedCaps = null;
  let cachedMultipliers = null;
  let cachedCraftMultiplier = 1;
  let cachedReserves = null;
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

  for (let step = 0; step < count; step += 1) {
    const stepActions = step === 0 ? actions : [];
    if (stepActions.length > 0) {
      structureDirty = true;
    }

    if (structureDirty) {
      cachedCaps = getResourceCaps(cur);
      cachedMultipliers = getResourceMultipliers(cur);
      cachedCraftMultiplier = hasEnabledRecipes ? getCraftMultiplier(cur) : 1;

      cachedBuildingCosts = {};
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const bId = BUILDING_IDS[i];
        cachedBuildingCosts[bId] = getBuildingCost(bId, cur.buildings?.[bId] ?? 0, cur);
      }

      cachedBuildingProd = {};
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const bId = TOGGLEABLE_BUILDING_IDS[i];
        cachedBuildingProd[bId] = getBuildingProductionPerSecond(cur, bId);
      }
      for (let i = 0; i < STATIC_PROD_BUILDINGS.length; i += 1) {
        const [bId] = STATIC_PROD_BUILDINGS[i];
        cachedBuildingProd[bId] = getBuildingProductionPerSecond(cur, bId);
      }

      if (hasEnabledRecipes) {
        cachedReserves = getAutoplayRecipeInputReserves(cur, cachedCaps, {
          buildingCosts: cachedBuildingCosts,
        });
        cachedRecipeInputs = {};
        cachedRecipeOutputs = {};
        const craftDerived = { craftMultiplier: cachedCraftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          cachedRecipeInputs[rId] = getRecipeInputs(cur, rId);
          cachedRecipeOutputs[rId] = getRecipeOutputs(cur, rId, craftDerived);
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
        if ((cur.buildings?.[RESOURCE_GATED_BUILDINGS[i]] ?? 0) === 0) {
          needsReserveRefresh = true;
          break;
        }
      }
      if (needsReserveRefresh) {
        cachedReserves = getAutoplayRecipeInputReserves(cur, cachedCaps, {
          buildingCosts: cachedBuildingCosts,
        });
        cachedRecipeThresholds = buildRecipeThresholds(
          cachedCaps,
          cachedReserves,
          cachedRecipeInputs,
        );
      }
    }

    const loopLuxuryMask = getActiveLuxuryMask(cur);
    if (cachedBaseRates === null || loopLuxuryMask !== cachedLuxuryMask) {
      cachedLuxuryMask = loopLuxuryMask;
      cachedBaseRates = getBaseResourceRates(cur, {
        multipliers: cachedMultipliers,
        buildingProd: cachedBuildingProd,
      });
      cachedJobsBalanced = false;
      cachedNegativeRateBlocked = {};
      prevStepRates = null;
    }

    let anyActiveToggleable = false;
    for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
      if ((cur.activeBuildings?.[TOGGLEABLE_BUILDING_IDS[i]] ?? 0) > 0) {
        anyActiveToggleable = true;
        break;
      }
    }
    const stepRates = anyActiveToggleable
      ? getResourceRates(cur, {
          caps: cachedCaps,
          multipliers: cachedMultipliers,
          baseRates: cachedBaseRates,
          buildingProd: cachedBuildingProd,
        })
      : cachedBaseRates;
    if (prevStepRates !== null && !ratesMatch(prevStepRates, stepRates)) {
      cachedNegativeRateBlocked = {};
    }
    prevStepRates = stepRates;

    const stepDerived = {
      caps: cachedCaps,
      multipliers: cachedMultipliers,
      baseRates: cachedBaseRates,
      rates: stepRates,
      reserves: cachedReserves,
      craftMultiplier: cachedCraftMultiplier,
      buildingCosts: cachedBuildingCosts,
      buildingProd: cachedBuildingProd,
      recipeInputs: cachedRecipeInputs,
      recipeOutputs: cachedRecipeOutputs,
      recipeThresholds: cachedRecipeThresholds,
      jobsBalanced: cachedJobsBalanced,
      negativeRateBlocked: cachedNegativeRateBlocked,
    };

    const result = runTick(cur, stepActions, autoplay, stepDerived);
    cur = result.state;
    cachedJobsBalanced = true;

    let anyStructural = stepActions.length > 0;
    let capBonusCrafted = false;
    for (let i = 0; i < result.events.length; i += 1) {
      const ev = result.events[i];
      if (
        ev.type === 'BUILDING_PURCHASED' ||
        ev.type === 'BUILDING_TOGGLED' ||
        ev.type === 'TECH_RESEARCHED' ||
        ev.type === 'UPGRADE_PURCHASED' ||
        ev.type === 'JOB_ASSIGNED'
      ) {
        anyStructural = true;
      } else if (ev.type === 'RECIPE_CRAFTED' && CAP_BONUS_RECIPE_IDS.has(ev.recipeId)) {
        capBonusCrafted = true;
      }
      if (includeTick) {
        allEvents.push({ ...ev, tick: cur.tick });
      } else {
        allEvents.push(ev);
      }
    }

    if (anyStructural) {
      structureDirty = true;
    } else if (capBonusCrafted) {
      cachedCaps = getResourceCaps(cur);
      if (hasEnabledRecipes) {
        cachedRecipeThresholds = buildRecipeThresholds(
          cachedCaps,
          cachedReserves,
          cachedRecipeInputs,
        );
      }
    }
  }

  return { state: cur, events: allEvents };
}
