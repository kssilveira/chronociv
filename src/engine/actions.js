import {
  BUILDINGS,
  DOCTRINES,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_DURATION_TICKS,
  JOBS,
  MIN_MANUAL_CONSECRATE_FAITH,
  POLITIES,
  RECIPES,
  TECHNOLOGIES,
  TICKS_PER_SECOND,
  UPGRADES,
} from './definitions.js';
import {
  applyPendingFestivalReserve,
  buildRecipeThresholds,
  buildTradeThresholds,
  canAutoplayConsecrateFaith,
  canAutoplayCraftRecipe,
  canAutoplayHoldFestival,
  getAutoplayExpeditionLaunchCount,
  getAutoplayFestivalThresholdCost,
  getAutoplayRecipeCraftCount,
  getAutoplayRecipeInputReserves,
  getAutoplayTradeCount,
  getAutoplayUnlockReserves,
  resolveStarvingBuildings,
  runAutoplayActiveBuildings,
  runAutoplayJobs,
  wouldBuildingCauseBrownout,
  wouldBuildingMakeRateNegative,
} from './autoplay.js';
import {
  canAdoptDoctrine,
  canAfford,
  canAffordEntries,
  canBuildEmbassy,
  canBuyUpgrade,
  canConsecrateFaith,
  canDiscoverPolity,
  canHoldFestival,
  canLaunchExpedition,
  canResearchTech,
  cloneState,
  getActiveLuxuryMask,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getDevotionConversionMultiplier,
  getDevotionTier,
  getEmbassyCost,
  getEnergyContext,
  getExpeditionYields,
  getIdleSettlers,
  getMaxCraftCount,
  getMaxTradeCount,
  getPolityTradeYields,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getTechCost,
  hasBuildingOutputRoom,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isExpeditionUnlocked,
  isFaithUnlocked,
  isJobUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
  isTechUnlocked,
  isUpgradeUnlocked,
} from './derived.js';
import { EPSILON, clamp, roundResource } from './math.js';
import {
  AUTOPLAY_POLITY_IDS,
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  CAP_BONUS_RECIPE_IDS,
  DOCTRINE_ENTRIES,
  DOCTRINE_IDS,
  EXPEDITION_IDS,
  POLITY_IDS,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_POLITY_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_IDS,
} from './registries.js';
import { createStepCache } from './step-cache.js';

function tryBuyBuilding(next, buildingId, source, events) {
  const building = BUILDINGS[buildingId];
  if (!building || !isBuildingUnlocked(next, building.id) || isBuildingAtCapacity(next, building.id)) {
    return false;
  }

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
  const preValidated = derived?.preValidated === true;
  let actualCount;
  if (preValidated) {
    actualCount = requestedCount;
  } else {
    const craftDerived = derived ? { ...derived, caps } : { caps };
    if (!derived && !canCraftRecipeFallback(next, recipe.id, craftDerived)) {
      return false;
    }
    actualCount = Math.min(requestedCount, getMaxCraftCount(next, recipe.id, craftDerived));
    if (actualCount <= 0) {
      return false;
    }
  }

  const unitInputs = derived?.recipeInputs?.[recipe.id] ?? getRecipeInputs(next, recipe.id);
  const unitOutputs =
    derived?.recipeOutputs?.[recipe.id] ?? getRecipeOutputs(next, recipe.id, derived ?? { caps });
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

  const cost = getTechCost(next, tech.id);
  for (const resourceId in cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - cost[resourceId]));
  }

  next.technologies[tech.id] = true;
  events.push({
    type: 'TECH_RESEARCHED',
    techId: tech.id,
    cost,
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

function tryLaunchExpedition(
  next,
  expeditionId,
  source,
  events,
  derived = null,
  requestedCount = 1,
) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;

  const caps = derived?.caps ?? getResourceCaps(next);
  if (!canLaunchExpedition(next, expedition.id, { caps })) return false;

  const countLimit = Number.isInteger(requestedCount) && requestedCount > 0 ? requestedCount : 1;
  let actualCount = countLimit;
  for (const resourceId in expedition.cost) {
    const unitCost = expedition.cost[resourceId];
    if (unitCost <= 0) continue;
    actualCount = Math.min(
      actualCount,
      Math.floor(((next.resources[resourceId] ?? 0) + EPSILON) / unitCost),
    );
  }
  if (actualCount <= 0) return false;

  const unitYields = getExpeditionYields(next, expedition.id);
  const totalCost = actualCount === 1 ? expedition.cost : {};
  const totalYields = actualCount === 1 ? unitYields : {};

  for (const resourceId in expedition.cost) {
    const spent = roundResource(expedition.cost[resourceId] * actualCount);
    if (actualCount > 1) {
      totalCost[resourceId] = spent;
    }
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - spent));
  }
  for (const resourceId in unitYields) {
    const gained = roundResource(unitYields[resourceId] * actualCount);
    if (actualCount > 1) {
      totalYields[resourceId] = gained;
    }
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + gained, 0, cap));
  }

  const event = {
    type: 'EXPEDITION_LAUNCHED',
    expeditionId: expedition.id,
    cost: totalCost,
    yields: totalYields,
    source,
  };
  if (actualCount > 1) {
    event.count = actualCount;
  }
  events.push(event);
  return true;
}

function tryHoldFestival(next, source, events) {
  if (!canHoldFestival(next)) return false;

  for (const resourceId in FESTIVAL_COST) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - FESTIVAL_COST[resourceId]));
  }

  const untilTick = next.tick + FESTIVAL_DURATION_TICKS;
  next.buffs = {
    ...(next.buffs ?? {}),
    festivalUntilTick: untilTick,
  };

  events.push({
    type: 'FESTIVAL_STARTED',
    untilTick,
    durationTicks: FESTIVAL_DURATION_TICKS,
    cost: FESTIVAL_COST,
    source,
  });
  return true;
}

function tryAdoptDoctrine(next, doctrineId, source, events) {
  const doctrine = DOCTRINES[doctrineId];
  if (!doctrine || !canAdoptDoctrine(next, doctrine.id)) return false;

  for (const resourceId in doctrine.cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - doctrine.cost[resourceId]));
  }

  next.faith = {
    devotion: next.faith?.devotion ?? 0,
    tenets: {
      ...(next.faith?.tenets ?? {}),
      [doctrine.id]: true,
    },
  };

  events.push({
    type: 'DOCTRINE_ADOPTED',
    doctrineId: doctrine.id,
    cost: doctrine.cost,
    source,
  });
  return true;
}

function tryConsecrateFaith(next, source, events, { minFaith = MIN_MANUAL_CONSECRATE_FAITH } = {}) {
  if (!isFaithUnlocked(next)) return false;
  const faithAmount = Math.max(0, next.resources?.faith ?? 0);
  if (faithAmount + EPSILON < minFaith || faithAmount <= EPSILON) {
    return false;
  }

  const beforeTier = getDevotionTier(next).tier;
  const beforeDevotion = Math.max(0, next.faith?.devotion ?? 0);
  const conversionMult = getDevotionConversionMultiplier(next);
  const devotionGained = roundResource(faithAmount * conversionMult);
  const afterDevotion = roundResource(beforeDevotion + devotionGained);

  next.resources.faith = 0;
  next.faith = {
    devotion: afterDevotion,
    tenets: { ...(next.faith?.tenets ?? {}) },
  };

  const afterTier = getDevotionTier(next).tier;
  const tierUp = afterTier > beforeTier;
  let unlockedDoctrine = false;
  for (let i = 0; i < DOCTRINE_ENTRIES.length; i += 1) {
    const [doctrineId, def] = DOCTRINE_ENTRIES[i];
    if (isDoctrineAdopted(next, doctrineId)) continue;
    const minDevotion = def.requires?.minDevotion ?? 0;
    if (beforeDevotion + EPSILON < minDevotion && afterDevotion + EPSILON >= minDevotion) {
      unlockedDoctrine = true;
      break;
    }
  }

  events.push({
    type: 'FAITH_CONSECRATED',
    faithSpent: roundResource(faithAmount),
    devotionGained,
    devotion: afterDevotion,
    tier: afterTier,
    tierUp,
    unlockedDoctrine,
    source,
  });
  return true;
}

function ensurePolityState(next, polityId) {
  if (!next.diplomacy || typeof next.diplomacy !== 'object') {
    next.diplomacy = { polities: {} };
  }
  if (!next.diplomacy.polities || typeof next.diplomacy.polities !== 'object') {
    next.diplomacy.polities = {};
  }
  const existing = next.diplomacy.polities[polityId];
  if (!existing || typeof existing !== 'object') {
    next.diplomacy.polities[polityId] = { discovered: false, embassies: 0, trades: 0 };
  }
  return next.diplomacy.polities[polityId];
}

function tryDiscoverPolity(next, polityId, source, events) {
  const polity = POLITIES[polityId];
  if (!polity || !canDiscoverPolity(next, polity.id)) return false;

  for (const resourceId in polity.discoveryCost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(
      Math.max(0, currentAmount - polity.discoveryCost[resourceId]),
    );
  }

  const entry = ensurePolityState(next, polity.id);
  entry.discovered = true;
  events.push({
    type: 'POLITY_DISCOVERED',
    polityId: polity.id,
    cost: polity.discoveryCost,
    source,
  });
  return true;
}

function tryBuildEmbassy(next, polityId, source, events) {
  const polity = POLITIES[polityId];
  if (!polity || !canBuildEmbassy(next, polity.id)) return false;

  const entry = ensurePolityState(next, polity.id);
  const currentEmbassies = Math.max(0, entry.embassies ?? 0);
  const cost = getEmbassyCost(polity.id, currentEmbassies);

  for (const resourceId in cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - cost[resourceId]));
  }

  const newCount = currentEmbassies + 1;
  entry.embassies = newCount;
  events.push({
    type: 'EMBASSY_BUILT',
    polityId: polity.id,
    count: newCount,
    cost,
    source,
  });
  return true;
}

function tryTradePolity(
  next,
  polityId,
  source,
  events,
  requestedCount = 1,
  derived = null,
) {
  const polity = POLITIES[polityId];
  if (!polity || !Number.isInteger(requestedCount) || requestedCount <= 0) {
    return false;
  }

  const caps = derived?.caps ?? getResourceCaps(next);
  const yields = derived?.polityTradeYields?.[polity.id] ?? getPolityTradeYields(next, polity.id);
  const actualCount =
    derived?.preValidated === true
      ? requestedCount
      : Math.min(
          requestedCount,
          getMaxTradeCount(next, polity.id, { caps, polityTradeYields: { [polity.id]: yields } }),
        );
  if (actualCount <= 0) {
    return false;
  }

  const totalCost = actualCount === 1 ? polity.tradeCost : {};
  const totalYields = actualCount === 1 ? yields : {};

  for (const resourceId in polity.tradeCost) {
    const spent = roundResource(polity.tradeCost[resourceId] * actualCount);
    if (actualCount > 1) {
      totalCost[resourceId] = spent;
    }
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - spent));
  }
  for (const resourceId in yields) {
    const gained = roundResource(yields[resourceId] * actualCount);
    if (actualCount > 1) {
      totalYields[resourceId] = gained;
    }
    const currentAmount = next.resources[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    next.resources[resourceId] = roundResource(clamp(currentAmount + gained, 0, cap));
  }

  const entry = ensurePolityState(next, polity.id);
  entry.trades = (entry.trades ?? 0) + actualCount;

  const event = {
    type: 'TRADE_EXECUTED',
    polityId: polity.id,
    cost: totalCost,
    yields: totalYields,
    source,
  };
  if (actualCount > 1) {
    event.count = actualCount;
  }
  events.push(event);
  return true;
}

export function runTick(
  state,
  actions = [],
  autoplay = null,
  initialDerived = null,
  { mutate = false } = {},
) {
  const next = mutate ? state : cloneState(state);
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
    } else if (action.type === 'HOLD_FESTIVAL') {
      tryHoldFestival(next, 'player', events);
    } else if (action.type === 'ADOPT_DOCTRINE') {
      tryAdoptDoctrine(next, action.doctrineId, 'player', events);
    } else if (action.type === 'CONSECRATE_FAITH') {
      if (canConsecrateFaith(next)) {
        tryConsecrateFaith(next, 'player', events);
      }
    } else if (action.type === 'DISCOVER_POLITY') {
      tryDiscoverPolity(next, action.polityId, 'player', events);
    } else if (action.type === 'BUILD_EMBASSY') {
      tryBuildEmbassy(next, action.polityId, 'player', events);
    } else if (action.type === 'TRADE_POLITY') {
      tryTradePolity(next, action.polityId, 'player', events, action.count ?? 1);
    }
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoTechs != null;
    const techList = usePrefiltered ? initialDerived.pendingAutoTechs : TECH_IDS;
    for (let i = 0; i < techList.length; i += 1) {
      const techId = techList[i];
      if (
        autoplay.technologies[techId] === true &&
        (!usePrefiltered || !RESOURCE_GATED_TECH_SET.has(techId) || isTechUnlocked(next, techId)) &&
        tryResearchTech(next, techId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = TECH_IDS.indexOf(techId) + 1; j < TECH_IDS.length; j += 1) {
            const extraTechId = TECH_IDS[j];
            if (autoplay.technologies[extraTechId] === true) {
              tryResearchTech(next, extraTechId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoUpgrades != null;
    const upgradeList = usePrefiltered ? initialDerived.pendingAutoUpgrades : UPGRADE_IDS;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const upgradeId = upgradeList[i];
      if (
        autoplay.upgrades[upgradeId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_UPGRADE_SET.has(upgradeId) ||
          isUpgradeUnlocked(next, upgradeId)) &&
        tryBuyUpgrade(next, upgradeId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = UPGRADE_IDS.indexOf(upgradeId) + 1; j < UPGRADE_IDS.length; j += 1) {
            const extraUpgradeId = UPGRADE_IDS[j];
            if (autoplay.upgrades[extraUpgradeId] === true) {
              tryBuyUpgrade(next, extraUpgradeId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoDoctrines != null;
    const doctrineList = usePrefiltered ? initialDerived.pendingAutoDoctrines : DOCTRINE_IDS;
    for (let i = 0; i < doctrineList.length; i += 1) {
      const doctrineId = doctrineList[i];
      if (
        autoplay.doctrines[doctrineId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_DOCTRINE_SET.has(doctrineId) ||
          isDoctrineUnlocked(next, doctrineId)) &&
        tryAdoptDoctrine(next, doctrineId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = DOCTRINE_IDS.indexOf(doctrineId) + 1; j < DOCTRINE_IDS.length; j += 1) {
            const extraDoctrineId = DOCTRINE_IDS[j];
            if (autoplay.doctrines[extraDoctrineId] === true) {
              tryAdoptDoctrine(next, extraDoctrineId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (autoplay?.diplomacy && typeof autoplay.diplomacy === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoPolities != null;
    const polityList = usePrefiltered ? initialDerived.pendingAutoPolities : POLITY_IDS;
    for (let i = 0; i < polityList.length; i += 1) {
      const polityId = polityList[i];
      if (
        autoplay.diplomacy[polityId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_POLITY_SET.has(polityId) ||
          isPolityUnlocked(next, polityId)) &&
        tryDiscoverPolity(next, polityId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = POLITY_IDS.indexOf(polityId) + 1; j < POLITY_IDS.length; j += 1) {
            const extraPolityId = POLITY_IDS[j];
            if (autoplay.diplomacy[extraPolityId] === true) {
              tryDiscoverPolity(next, extraPolityId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.enabledAutoBuildings != null;
    const buildingList = usePrefiltered ? initialDerived.enabledAutoBuildings : BUILDING_IDS;
    for (let i = 0; i < buildingList.length; i += 1) {
      const buildingId = buildingList[i];
      if (autoplay.buildings[buildingId] !== true) continue;
      if (isBuildingAtCapacity(next, buildingId)) continue;
      if (
        (!usePrefiltered || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
        !isBuildingUnlocked(next, buildingId)
      ) {
        continue;
      }
      const owned = next.buildings[buildingId] ?? 0;
      const buildingDerived = !structureChanged && !ratesDirty ? initialDerived : null;
      const costEntries =
        !structureChanged && initialDerived?.buildingCostEntries
          ? initialDerived.buildingCostEntries[buildingId]
          : null;
      const affordable = costEntries
        ? canAffordEntries(next, costEntries)
        : canAfford(
            next,
            !structureChanged && initialDerived?.buildingCosts
              ? initialDerived.buildingCosts[buildingId]
              : getBuildingCost(buildingId, owned, next),
          );
      if (
        affordable &&
        !wouldBuildingMakeRateNegative(next, buildingId, autoplay, buildingDerived) &&
        !wouldBuildingCauseBrownout(next, buildingId, autoplay, buildingDerived) &&
        tryBuyBuilding(next, buildingId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = BUILDING_IDS.indexOf(buildingId) + 1; j < BUILDING_IDS.length; j += 1) {
            const extraId = BUILDING_IDS[j];
            if (
              autoplay.buildings[extraId] !== true ||
              isBuildingAtCapacity(next, extraId) ||
              !isBuildingUnlocked(next, extraId)
            ) {
              continue;
            }
            const extraOwned = next.buildings[extraId] ?? 0;
            const extraCost = getBuildingCost(extraId, extraOwned, next);
            if (
              canAfford(next, extraCost) &&
              !wouldBuildingMakeRateNegative(next, extraId, autoplay, null) &&
              !wouldBuildingCauseBrownout(next, extraId, autoplay, null)
            ) {
              tryBuyBuilding(next, extraId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (autoplay?.embassies && typeof autoplay.embassies === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.enabledAutoEmbassies != null;
    const embassyList = usePrefiltered ? initialDerived.enabledAutoEmbassies : POLITY_IDS;
    for (let i = 0; i < embassyList.length; i += 1) {
      const polityId = embassyList[i];
      if (autoplay.embassies[polityId] !== true || !isPolityDiscovered(next, polityId)) continue;
      const embassies = Math.max(0, next.diplomacy?.polities?.[polityId]?.embassies ?? 0);
      const embassyCostEntries =
        !structureChanged && initialDerived?.embassyCostEntries
          ? initialDerived.embassyCostEntries[polityId]
          : null;
      const affordable = embassyCostEntries
        ? canAffordEntries(next, embassyCostEntries)
        : canAfford(
            next,
            !structureChanged && initialDerived?.embassyCosts
              ? initialDerived.embassyCosts[polityId]
              : getEmbassyCost(polityId, embassies),
          );
      if (affordable && tryBuildEmbassy(next, polityId, 'autoplay', events)) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = POLITY_IDS.indexOf(polityId) + 1; j < POLITY_IDS.length; j += 1) {
            const extraId = POLITY_IDS[j];
            if (autoplay.embassies[extraId] === true) {
              tryBuildEmbassy(next, extraId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (
    autoplay?.civic?.holdFestival === true &&
    (structureChanged || initialDerived?.hasAutoFestival !== false) &&
    canAutoplayHoldFestival(next, !structureChanged && initialDerived ? initialDerived : null) &&
    tryHoldFestival(next, 'autoplay', events)
  ) {
    structureChanged = true;
    ratesDirty = true;
    resourcesChanged = true;
  }

  if (
    autoplay?.jobs &&
    typeof autoplay.jobs === 'object' &&
    (structureChanged ||
      (initialDerived?.hasAutoJobs !== false && initialDerived?.jobsBalanced !== true))
  ) {
    const jobDerived = !structureChanged && !ratesDirty ? initialDerived : null;
    if (runAutoplayJobs(next, autoplay, events, jobDerived)) {
      ratesDirty = true;
    }
  }

  if (
    autoplay?.activeBuildings &&
    typeof autoplay.activeBuildings === 'object' &&
    (structureChanged ||
      ratesDirty ||
      (initialDerived?.hasAutoActiveBuildings !== false &&
        initialDerived?.activeBuildingsBalanced !== true))
  ) {
    const activeDerived = !structureChanged && !ratesDirty ? initialDerived : null;
    if (runAutoplayActiveBuildings(next, autoplay, events, activeDerived)) {
      ratesDirty = true;
    }
  }

  let capsDirty = structureChanged;
  let cachedCaps = !capsDirty && initialDerived ? initialDerived.caps : null;
  const getCurrentCaps = () => {
    if (capsDirty || !cachedCaps) {
      cachedCaps = getResourceCaps(next);
      capsDirty = false;
    }
    return cachedCaps;
  };
  const reusableMultipliers =
    !structureChanged && initialDerived ? initialDerived.multipliers : null;

  const hasAutoTradeConfig = Boolean(
    autoplay?.trades &&
      typeof autoplay.trades === 'object' &&
      AUTOPLAY_POLITY_IDS.some((id) => autoplay.trades[id] === true),
  );
  const tradeList =
    !structureChanged && initialDerived?.enabledAutoTrades != null
      ? initialDerived.enabledAutoTrades
      : hasAutoTradeConfig
        ? AUTOPLAY_POLITY_IDS
        : [];
  const recipeList =
    !structureChanged && initialDerived?.enabledAutoRecipes != null
      ? initialDerived.enabledAutoRecipes
      : autoplay?.recipes && typeof autoplay.recipes === 'object'
        ? AUTOPLAY_RECIPE_IDS
        : [];
  const hasAutoExpConfig = Boolean(
    autoplay?.expeditions &&
      typeof autoplay.expeditions === 'object' &&
      EXPEDITION_IDS.some((id) => autoplay.expeditions[id] === true),
  );
  const expList =
    !structureChanged && initialDerived?.enabledAutoExpeditions != null
      ? initialDerived.enabledAutoExpeditions
      : hasAutoExpConfig
        ? EXPEDITION_IDS
        : [];
  let hasReserveSafeAutoExpedition = false;
  for (let i = 0; i < expList.length; i += 1) {
    const expId = expList[i];
    if (autoplay?.expeditions?.[expId] === true && EXPEDITIONS[expId]?.reserveSafe === true) {
      hasReserveSafeAutoExpedition = true;
      break;
    }
  }

  let flowBaseReserves = null;
  let flowUnlockReserves = null;
  let flowFestivalThreshold = null;
  let flowRecipeReserves = null;

  if (tradeList.length > 0 || recipeList.length > 0 || hasReserveSafeAutoExpedition) {
    const flowCaps = getCurrentCaps();
    const baseReserves =
      !structureChanged && initialDerived?.reserves
        ? initialDerived.reserves
        : getAutoplayRecipeInputReserves(next, flowCaps);
    const unlockReserves =
      !structureChanged && initialDerived?.unlockReserves
        ? initialDerived.unlockReserves
        : getAutoplayUnlockReserves(next, flowCaps);
    const festivalThreshold =
      !structureChanged && initialDerived?.festivalThreshold
        ? initialDerived.festivalThreshold
        : getAutoplayFestivalThresholdCost(next, flowCaps, unlockReserves);
    const recipeReserves =
      !structureChanged && initialDerived?.recipeReserves
        ? initialDerived.recipeReserves
        : applyPendingFestivalReserve(next, autoplay, flowCaps, baseReserves, festivalThreshold);
    flowBaseReserves = baseReserves;
    flowUnlockReserves = unlockReserves;
    flowFestivalThreshold = festivalThreshold;
    flowRecipeReserves = recipeReserves;

    let activeTradeYields =
      !structureChanged && !capsDirty ? (initialDerived?.polityTradeYields ?? null) : null;
    let activeTradeThresholds =
      !structureChanged && !capsDirty ? (initialDerived?.tradeThresholds ?? null) : null;

    if (tradeList.length > 0) {
      const reuseTradeTables = !structureChanged && !capsDirty && initialDerived;
      if (!activeTradeYields) {
        activeTradeYields = Object.fromEntries(
          AUTOPLAY_POLITY_IDS.map((id) => [id, getPolityTradeYields(next, id)]),
        );
      }
      if (!activeTradeThresholds) {
        activeTradeThresholds = buildTradeThresholds(next, flowCaps, recipeReserves);
      }
      const tradeDerived = {
        caps: flowCaps,
        reserves: recipeReserves,
        baseReserves,
        unlockReserves,
        autoplay,
        polityTradeYields: activeTradeYields,
        tradeThresholds: activeTradeThresholds,
        tradeThresholdEntries: reuseTradeTables ? initialDerived.tradeThresholdEntries : null,
        prefilteredTrades: !structureChanged && initialDerived?.enabledAutoTrades != null,
        preValidated: true,
      };
      for (let i = 0; i < tradeList.length; i += 1) {
        const polityId = tradeList[i];
        if (autoplay.trades[polityId] !== true) continue;
        const tradeCount = getAutoplayTradeCount(next, polityId, tradeDerived);
        if (
          tradeCount > 0 &&
          tryTradePolity(next, polityId, 'autoplay', events, tradeCount, tradeDerived)
        ) {
          resourcesChanged = true;
        }
      }
    }

    if (recipeList.length > 0) {
      const craftMultiplier =
        !structureChanged && initialDerived?.craftMultiplier != null
          ? initialDerived.craftMultiplier
          : getCraftMultiplier(next);
      const reuseRecipeTables = !structureChanged && !capsDirty && initialDerived;
      const recipeDerived = {
        caps: flowCaps,
        reserves: recipeReserves,
        baseReserves,
        unlockReserves,
        festivalThreshold,
        craftMultiplier,
        autoplay,
        polityTradeYields: activeTradeYields,
        tradeThresholds: activeTradeThresholds,
        recipeInputs: reuseRecipeTables ? initialDerived.recipeInputs : null,
        recipeInputEntries: reuseRecipeTables ? initialDerived.recipeInputEntries : null,
        recipeOutputs: reuseRecipeTables ? initialDerived.recipeOutputs : null,
        recipeOutputEntries: reuseRecipeTables ? initialDerived.recipeOutputEntries : null,
        recipeThresholds: reuseRecipeTables ? initialDerived.recipeThresholds : null,
        recipeThresholdEntries: reuseRecipeTables ? initialDerived.recipeThresholdEntries : null,
        prefilteredRecipes: !structureChanged && initialDerived?.enabledAutoRecipes != null,
        preValidated: true,
      };
      for (let i = 0; i < recipeList.length; i += 1) {
        const recipeId = recipeList[i];
        if (autoplay.recipes[recipeId] !== true) continue;
        const craftCount = getAutoplayRecipeCraftCount(next, recipeId, recipeDerived);
        if (
          craftCount > 0 &&
          tryCraftRecipe(next, recipeId, 'autoplay', events, craftCount, recipeDerived)
        ) {
          resourcesChanged = true;
          if (CAP_BONUS_RECIPE_IDS.has(recipeId) && !initialDerived?.capBonusMaxed) {
            capsDirty = true;
          }
        }
      }
    }
  }

  if (expList.length > 0) {
    const usePrefiltered = !structureChanged && initialDerived?.enabledAutoExpeditions != null;
    const expCaps = getCurrentCaps();
    const expDerived = hasReserveSafeAutoExpedition
      ? {
          caps: expCaps,
          reserves: flowRecipeReserves,
          baseReserves: flowBaseReserves,
          unlockReserves: flowUnlockReserves,
          festivalThreshold: flowFestivalThreshold,
          autoplay,
        }
      : { caps: expCaps };
    for (let i = 0; i < expList.length; i += 1) {
      const expeditionId = expList[i];
      if (
        autoplay.expeditions[expeditionId] !== true ||
        (usePrefiltered &&
          RESOURCE_GATED_EXPEDITION_SET.has(expeditionId) &&
          !isExpeditionUnlocked(next, expeditionId))
      ) {
        continue;
      }
      const launchCount = getAutoplayExpeditionLaunchCount(next, expeditionId, expDerived);
      if (
        launchCount > 0 &&
        tryLaunchExpedition(next, expeditionId, 'autoplay', events, { caps: expCaps }, launchCount)
      ) {
        resourcesChanged = true;
      }
    }
  }

  if (
    autoplay?.civic?.consecrateFaith === true &&
    (structureChanged || initialDerived?.hasAutoConsecrateFaith !== false)
  ) {
    const faithCaps = getCurrentCaps();
    if (
      canAutoplayConsecrateFaith(next, { caps: faithCaps }) &&
      tryConsecrateFaith(next, 'autoplay', events, { minFaith: 0 })
    ) {
      resourcesChanged = true;
      const ev = events[events.length - 1];
      if (ev?.type === 'FAITH_CONSECRATED' && (ev.tierUp || ev.unlockedDoctrine)) {
        structureChanged = true;
        ratesDirty = true;
      }
    }
  }

  const caps = getCurrentCaps();
  let energy =
    !structureChanged && initialDerived?.energy ? initialDerived.energy : getEnergyContext(next);
  let multipliers = reusableMultipliers ?? getResourceMultipliers(next, { energy });
  const luxuryChanged =
    initialLuxuryMask !== null && getActiveLuxuryMask(next) !== initialLuxuryMask;
  const baseRatesValid =
    !structureChanged && !ratesDirty && !luxuryChanged && initialDerived?.baseRates != null;
  let endBaseRates = baseRatesValid ? initialDerived.baseRates : null;

  const buildingProdCache =
    !structureChanged && initialDerived?.buildingProd ? initialDerived.buildingProd : null;
  const sameOutputMask =
    !structureChanged &&
    !ratesDirty &&
    !luxuryChanged &&
    initialDerived != null &&
    (!resourcesChanged || initialDerived.hasSameToggleableOutputFullMask?.(next) === true);
  const starved =
    sameOutputMask &&
    (initialDerived.anyActiveToggleable === false || initialDerived.toggleableCanStarve === false)
      ? false
      : resolveStarvingBuildings(next, events, {
          caps,
          energy,
          multipliers,
          baseRates: endBaseRates,
          buildingProd: buildingProdCache,
        });
  if (starved) {
    energy = getEnergyContext(next);
    multipliers = getResourceMultipliers(next, { energy });
    endBaseRates = null;
  }

  let canReuseToggleableRates = false;
  if (baseRatesValid && !starved && initialDerived?.rates != null) {
    if (sameOutputMask || !resourcesChanged || (!structureChanged && !ratesDirty && initialDerived?.anyActiveToggleable === false)) {
      canReuseToggleableRates = true;
    } else if (!structureChanged && !ratesDirty) {
      canReuseToggleableRates = true;
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const bId = TOGGLEABLE_BUILDING_IDS[i];
        const owned = Math.max(0, next.buildings?.[bId] ?? 0);
        const active = clamp(next.activeBuildings?.[bId] ?? 0, 0, owned);
        if (active <= 0) continue;
        const prod = buildingProdCache?.[bId] ?? getBuildingProductionPerSecond(next, bId);
        let hasPositiveOutput = false;
        for (const resId in prod) {
          if (prod[resId] > 0) {
            hasPositiveOutput = true;
            break;
          }
        }
        if (!hasPositiveOutput) continue;
        let wasContributing = false;
        for (const resId in prod) {
          if (prod[resId] > 0 && (initialDerived.rates[resId] ?? 0) !== (endBaseRates[resId] ?? 0)) {
            wasContributing = true;
            break;
          }
        }
        const hasRoomNow = hasBuildingOutputRoom(next, bId, {
          caps,
          baseRates: endBaseRates,
          buildingProd: buildingProdCache,
        });
        if (wasContributing !== hasRoomNow) {
          canReuseToggleableRates = false;
          break;
        }
      }
    }
  }

  const rates = canReuseToggleableRates
    ? initialDerived.rates
    : getResourceRates(next, {
        caps,
        energy,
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

  let cur = cloneState(state);
  const allEvents = [];
  const stepCache = createStepCache(autoplay);

  for (let step = 0; step < count; step += 1) {
    const stepActions = step === 0 ? actions : [];
    if (stepActions.length > 0) {
      stepCache.markStructural();
    }

    const stepDerived = stepCache.prepare(cur);
    const result = runTick(cur, stepActions, autoplay, stepDerived, { mutate: true });
    cur = result.state;
    stepCache.markJobsBalanced();
    stepCache.markActiveBuildingsBalanced();

    let anyStructural = stepActions.length > 0;
    let capBonusCrafted = false;
    for (let i = 0; i < result.events.length; i += 1) {
      const ev = result.events[i];
      if (
        ev.type === 'BUILDING_PURCHASED' ||
        ev.type === 'BUILDING_TOGGLED' ||
        ev.type === 'TECH_RESEARCHED' ||
        ev.type === 'UPGRADE_PURCHASED' ||
        ev.type === 'JOB_ASSIGNED' ||
        ev.type === 'DOCTRINE_ADOPTED' ||
        ev.type === 'FESTIVAL_STARTED' ||
        ev.type === 'POLITY_DISCOVERED' ||
        ev.type === 'EMBASSY_BUILT' ||
        (ev.type === 'FAITH_CONSECRATED' && (ev.tierUp || ev.unlockedDoctrine))
      ) {
        anyStructural = true;
      } else if (
        ev.type === 'RECIPE_CRAFTED' &&
        CAP_BONUS_RECIPE_IDS.has(ev.recipeId) &&
        !stepDerived.capBonusMaxed
      ) {
        capBonusCrafted = true;
      }
      if (includeTick) {
        allEvents.push({ ...ev, tick: cur.tick });
      } else {
        allEvents.push(ev);
      }
    }

    if (anyStructural) {
      stepCache.markStructural();
    } else if (capBonusCrafted) {
      stepCache.refreshCaps(cur);
    }
  }

  return { state: cur, events: allEvents };
}
