import {
  BUILDINGS,
  DOCTRINES,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_DURATION_TICKS,
  RECIPES,
  RESOURCES,
  SEASONS,
  TECHNOLOGIES,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
  UPGRADES,
  WEATHER_CYCLE,
  WEATHER_CYCLE_TICKS,
  WEATHER_STATES,
} from './definitions.js';
import { runTick } from './actions.js';
import {
  applyPendingFestivalReserve,
  computeAutoplayJobTargets,
  getAutoplayFestivalThresholdCost,
  getAutoplayRecipeInputReserves,
  getAutoplayRecipeThresholdCost,
  getAutoplayUnlockReserves,
  hasImmediateAutoplayAction,
  hasStarvingActiveBuilding,
  isCraftedRecipeInConsumerDemand,
  isInputReservedForHigherPriorityRecipe,
  needsAutoplayActiveBuildingRebalance,
  wouldBuildingMakeRateNegative,
} from './autoplay.js';
import {
  cloneState,
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getDevotionConversionMultiplier,
  getDevotionTier,
  getExpeditionYields,
  getMeanSeasonalFoodMultiplier,
  getMinSeasonalFoodMultiplier,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCapBonusDetails,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalPenaltyMitigation,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isBuildingUnlocked,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isExpeditionUnlocked,
  isFaithUnlocked,
  isFestivalActive,
  isFestivalUnlocked,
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
  DOCTRINE_ENTRIES,
  DOCTRINE_IDS,
  EXPEDITION_IDS,
  LUXURY_RESOURCES,
  REPEATABLE_TOPO_ORDER,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_RECIPE_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  RESOURCE_IDS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_IDS,
} from './registries.js';
import { createStepCache } from './step-cache.js';

const MAX_FAST_FORWARD_ITERATIONS = 50_000;

const RECIPE_INPUT_RESOURCE_SET = new Set(
  Object.values(RECIPES).flatMap((def) => Object.keys(def.inputs ?? {})),
);
const TERMINAL_REPEATABLE_KEY_SET = new Set(
  REPEATABLE_TOPO_ORDER.filter((key) => {
    if (!key.startsWith('R:')) return false;
    const outs = RECIPES[key.slice(2)].outputs ?? {};
    return !Object.keys(outs).some((rOut) => RECIPE_INPUT_RESOURCE_SET.has(rOut));
  }),
);

const TOGGLEABLE_OUTPUT_RESOURCE_SET = new Set(
  TOGGLEABLE_BUILDING_IDS.flatMap((id) =>
    Object.entries(BUILDINGS[id]?.productionPerSecond ?? {})
      .filter(([, perSec]) => perSec > 0)
      .map(([resId]) => resId),
  ),
);

const CAP_BONUS_TARGET_RESOURCE_SET = new Set(
  CAP_BONUS_RESOURCES.map((entry) => entry.capBonus?.targetResource).filter(Boolean),
);

const RESOURCE_GATE_WAITERS = (() => {
  const waiters = {};
  const addWaiter = (reqResources, isUnlockedFn) => {
    if (!reqResources) return;
    for (const [resId, minAmount] of Object.entries(reqResources)) {
      if (minAmount <= 0) continue;
      if (!waiters[resId]) waiters[resId] = [];
      waiters[resId].push({ minAmount, isUnlockedFn });
    }
  };
  for (const id of RESOURCE_GATED_BUILDING_SET) {
    addWaiter(BUILDINGS[id]?.requires?.resources, (s) => isBuildingUnlocked(s, id));
  }
  for (const id of RESOURCE_GATED_TECH_SET) {
    addWaiter(TECHNOLOGIES[id]?.requires?.resources, (s) => isTechUnlocked(s, id));
  }
  for (const id of RESOURCE_GATED_UPGRADE_SET) {
    addWaiter(UPGRADES[id]?.requires?.resources, (s) => isUpgradeUnlocked(s, id));
  }
  for (const id of RESOURCE_GATED_DOCTRINE_SET) {
    addWaiter(DOCTRINES[id]?.requires?.resources, (s) => isDoctrineUnlocked(s, id));
  }
  for (const id of RESOURCE_GATED_RECIPE_SET) {
    addWaiter(RECIPES[id]?.requires?.resources, (s) => isRecipeUnlocked(s, id));
  }
  for (const id of RESOURCE_GATED_EXPEDITION_SET) {
    addWaiter(EXPEDITIONS[id]?.requires?.resources, (s) => isExpeditionUnlocked(s, id));
  }
  return waiters;
})();

function hasPendingResourceGate(state, resourceId, curAmount) {
  const list = RESOURCE_GATE_WAITERS[resourceId];
  if (!list) return false;
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (curAmount + EPSILON < entry.minAmount && !entry.isUnlockedFn(state)) {
      return true;
    }
  }
  return false;
}

function getMultiJumpActionOrder(state, reserves) {
  const head = [];
  const demandedTail = [];
  const otherTail = [];
  for (let i = 0; i < REPEATABLE_TOPO_ORDER.length; i += 1) {
    const key = REPEATABLE_TOPO_ORDER[i];
    if (!TERMINAL_REPEATABLE_KEY_SET.has(key)) {
      head.push(key);
    } else if (isCraftedRecipeInConsumerDemand(state, key.slice(2), reserves)) {
      demandedTail.push(key);
    } else {
      otherTail.push(key);
    }
  }
  return [...head, ...demandedTail, ...otherTail];
}

function createEmptyFastForwardSummary() {
  return {
    buildings: {},
    technologies: [],
    upgrades: [],
    jobs: {},
    recipes: {},
    expeditions: {},
    doctrines: [],
    festivals: 0,
    consecrations: 0,
    devotionGained: 0,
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
    } else if (event.type === 'DOCTRINE_ADOPTED') {
      summary.doctrines.push(event.doctrineId);
    } else if (event.type === 'FESTIVAL_STARTED') {
      summary.festivals += 1;
    } else if (event.type === 'FAITH_CONSECRATED') {
      summary.consecrations += 1;
      summary.devotionGained = roundResource(
        (summary.devotionGained ?? 0) + (event.devotionGained ?? 0),
      );
    }
  }
}

function getTicksUntilNextSeasonOrFestival(state) {
  let minTicks = Infinity;
  if (state.technologies?.calendar === true) {
    const remSeason = TICKS_PER_SEASON - (state.tick % TICKS_PER_SEASON);
    if (remSeason < minTicks) {
      minTicks = remSeason;
    }
  }
  if (isFestivalActive(state)) {
    const remFest = (state.buffs?.festivalUntilTick ?? 0) - state.tick;
    if (remFest < minTicks) {
      minTicks = remFest;
    }
  }
  return minTicks;
}

function getNextDevotionMilestone(state) {
  const curDevotion = Math.max(0, state.faith?.devotion ?? 0);
  let nextMilestone = getDevotionTier(state).nextTier?.minDevotion ?? Infinity;
  for (let i = 0; i < DOCTRINE_ENTRIES.length; i += 1) {
    const [doctrineId, def] = DOCTRINE_ENTRIES[i];
    if (isDoctrineAdopted(state, doctrineId)) continue;
    const minDev = def.requires?.minDevotion ?? 0;
    if (minDev > curDevotion + EPSILON && minDev < nextMilestone) {
      nextMilestone = minDev;
    }
  }
  return nextMilestone;
}

function getToggleableHorizonTicks(
  state,
  {
    caps,
    rates,
    effPerTick,
    baseRates = null,
    buildingProd = null,
    safetyTicks = 0,
    exactFloor = false,
    checkConsumption = true,
  },
) {
  let minTicks = Infinity;

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates, buildingProd })) {
      continue;
    }

    if (checkConsumption) {
      const consEntries = BUILDING_CONSUMPTION_ENTRIES[id];
      for (let j = 0; j < consEntries.length; j += 1) {
        const [resId, perUnit] = consEntries[j];
        if (perUnit <= 0) continue;
        if (exactFloor) {
          const rate = rates[resId] ?? 0;
          if (rate < -EPSILON) {
            const drainPerTick = -rate / TICKS_PER_SECOND;
            const amount = state.resources?.[resId] ?? 0;
            const ticks = Math.max(1, Math.floor((amount + EPSILON) / drainPerTick));
            if (ticks < minTicks) {
              minTicks = ticks;
            }
          }
        } else {
          const effRate = effPerTick[resId] ?? 0;
          if (effRate < -EPSILON) {
            const amount = state.resources?.[resId] ?? 0;
            const drainPerTick = -(rates[resId] ?? 0) / TICKS_PER_SECOND;
            const threshold = 2 * safetyTicks * Math.max(0, drainPerTick);
            const avail = amount - threshold;
            if (avail <= 0) return -Infinity;
            minTicks = Math.min(minTicks, Math.floor(avail / -effRate) - safetyTicks);
          }
        }
      }
    }

    const prodMap = buildingProd?.[id] ?? getBuildingProductionPerSecond(state, id);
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
      const amount = state.resources?.[resId] ?? 0;
      const room = cap - amount;
      if (exactFloor ? amount >= cap - EPSILON : room <= EPSILON) continue;
      anyRoom = true;
      if (exactFloor) {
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
      } else {
        const effRate = effPerTick[resId] ?? 0;
        if (effRate <= EPSILON) {
          maxFillTicks = Infinity;
          break;
        }
        maxFillTicks = Math.max(maxFillTicks, Math.floor(room / effRate));
      }
    }
    if (hasPositive && allFinite && anyRoom && Number.isFinite(maxFillTicks)) {
      if (exactFloor) {
        if (maxFillTicks > 0 && maxFillTicks < minTicks) {
          minTicks = maxFillTicks;
        }
      } else {
        minTicks = Math.min(minTicks, maxFillTicks - safetyTicks);
      }
    }
  }

  return minTicks;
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
  let minTicks = getTicksUntilNextSeasonOrFestival(state);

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

  if (derived?.anyActiveToggleable !== false) {
    const toggleableTicks = getToggleableHorizonTicks(state, {
      caps,
      rates,
      baseRates,
      buildingProd: buildingProdCache,
      exactFloor: true,
      checkConsumption: true,
    });
    if (toggleableTicks < minTicks) {
      minTicks = toggleableTicks;
    }
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    const techList = derived?.pendingAutoTechs ?? TECH_IDS;
    const prefilteredTechs = derived?.pendingAutoTechs != null;
    for (let i = 0; i < techList.length; i += 1) {
      const techId = techList[i];
      if (autoplay.technologies[techId] !== true) continue;
      if (
        isTechResearched(state, techId) ||
        ((!prefilteredTechs || RESOURCE_GATED_TECH_SET.has(techId)) && !isTechUnlocked(state, techId))
      ) {
        continue;
      }
      const ticks = getTicksUntilCostAffordable(state, TECHNOLOGIES[techId].cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
    const prefilteredUpgrades = derived?.pendingAutoUpgrades != null;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const upgradeId = upgradeList[i];
      if (autoplay.upgrades[upgradeId] !== true) continue;
      if (
        isUpgradePurchased(state, upgradeId) ||
        ((!prefilteredUpgrades || RESOURCE_GATED_UPGRADE_SET.has(upgradeId)) &&
          !isUpgradeUnlocked(state, upgradeId))
      ) {
        continue;
      }
      const ticks = getTicksUntilCostAffordable(state, UPGRADES[upgradeId].cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
    const doctrineList = derived?.pendingAutoDoctrines ?? DOCTRINE_IDS;
    const prefilteredDoctrines = derived?.pendingAutoDoctrines != null;
    for (let i = 0; i < doctrineList.length; i += 1) {
      const doctrineId = doctrineList[i];
      if (autoplay.doctrines[doctrineId] !== true) continue;
      if (
        isDoctrineAdopted(state, doctrineId) ||
        ((!prefilteredDoctrines || RESOURCE_GATED_DOCTRINE_SET.has(doctrineId)) &&
          !isDoctrineUnlocked(state, doctrineId))
      ) {
        continue;
      }
      const ticks = getTicksUntilCostAffordable(state, DOCTRINES[doctrineId].cost, caps, rates);
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (
    autoplay?.civic?.holdFestival === true &&
    derived?.hasAutoFestival !== false &&
    isFestivalUnlocked(state) &&
    !isFestivalActive(state)
  ) {
    const festivalThreshold =
      derived?.festivalThreshold ??
      getAutoplayFestivalThresholdCost(state, caps, derived?.unlockReserves, derived);
    const ticks = getTicksUntilCostAffordable(state, festivalThreshold, caps, rates);
    if (ticks < minTicks) {
      minTicks = ticks;
    }
  }

  if (
    autoplay?.civic?.consecrateFaith === true &&
    derived?.hasAutoConsecrateFaith !== false &&
    isFaithUnlocked(state)
  ) {
    const faithCap = caps.faith ?? 0;
    const faithRate = rates.faith ?? 0;
    if (Number.isFinite(faithCap) && faithCap > 0 && faithRate > EPSILON) {
      const deficit = faithCap - (state.resources?.faith ?? 0);
      const ticks =
        deficit <= EPSILON
          ? 1
          : Math.max(1, Math.ceil((deficit - EPSILON) / (faithRate / TICKS_PER_SECOND)));
      if (ticks < minTicks) {
        minTicks = ticks;
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const recipeList = derived?.enabledAutoRecipes ?? AUTOPLAY_RECIPE_IDS;
    if (recipeList.length > 0) {
      const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
      const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
      const recipeOutputsCache = derived?.recipeOutputs ?? null;
      const recipeThresholdsCache = derived?.recipeThresholds ?? null;
      for (let i = 0; i < recipeList.length; i += 1) {
        const recipeId = recipeList[i];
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
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    const expList = derived?.enabledAutoExpeditions ?? EXPEDITION_IDS;
    const prefilteredExps = derived?.enabledAutoExpeditions != null;
    for (let i = 0; i < expList.length; i += 1) {
      const expeditionId = expList[i];
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (
        (!prefilteredExps || RESOURCE_GATED_EXPEDITION_SET.has(expeditionId)) &&
        !isExpeditionUnlocked(state, expeditionId)
      ) {
        continue;
      }
      const def = EXPEDITIONS[expeditionId];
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
    const buildingList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
    const prefilteredBuildings = derived?.enabledAutoBuildings != null;
    for (let i = 0; i < buildingList.length; i += 1) {
      const buildingId = buildingList[i];
      if (autoplay.buildings[buildingId] !== true) continue;
      if (
        (!prefilteredBuildings || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
        !isBuildingUnlocked(state, buildingId)
      ) {
        continue;
      }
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
    const techList = derived?.pendingAutoTechs ?? TECH_IDS;
    const prefilteredTechs = derived?.pendingAutoTechs != null;
    for (let i = 0; i < techList.length; i += 1) {
      const techId = techList[i];
      if (autoplay.technologies[techId] !== true) continue;
      if (
        isTechResearched(state, techId) ||
        ((!prefilteredTechs || RESOURCE_GATED_TECH_SET.has(techId)) && !isTechUnlocked(state, techId))
      ) {
        continue;
      }
      const t = getTicksUntilCostUnderRates(state, TECHNOLOGIES[techId].cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
    const prefilteredUpgrades = derived?.pendingAutoUpgrades != null;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const upgradeId = upgradeList[i];
      if (autoplay.upgrades[upgradeId] !== true) continue;
      if (
        isUpgradePurchased(state, upgradeId) ||
        ((!prefilteredUpgrades || RESOURCE_GATED_UPGRADE_SET.has(upgradeId)) &&
          !isUpgradeUnlocked(state, upgradeId))
      ) {
        continue;
      }
      const t = getTicksUntilCostUnderRates(state, UPGRADES[upgradeId].cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
    const doctrineList = derived?.pendingAutoDoctrines ?? DOCTRINE_IDS;
    const prefilteredDoctrines = derived?.pendingAutoDoctrines != null;
    for (let i = 0; i < doctrineList.length; i += 1) {
      const doctrineId = doctrineList[i];
      if (autoplay.doctrines[doctrineId] !== true) continue;
      if (
        isDoctrineAdopted(state, doctrineId) ||
        ((!prefilteredDoctrines || RESOURCE_GATED_DOCTRINE_SET.has(doctrineId)) &&
          !isDoctrineUnlocked(state, doctrineId))
      ) {
        continue;
      }
      const t = getTicksUntilCostUnderRates(state, DOCTRINES[doctrineId].cost, caps, effPerTick);
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (
    autoplay?.civic?.holdFestival === true &&
    !isExcluded('C:holdFestival') &&
    derived?.hasAutoFestival !== false &&
    isFestivalUnlocked(state) &&
    !isFestivalActive(state)
  ) {
    const festivalThreshold =
      derived?.festivalThreshold ??
      getAutoplayFestivalThresholdCost(state, caps, derived?.unlockReserves, derived);
    const t = getTicksUntilCostUnderRates(state, festivalThreshold, caps, effPerTick);
    if (Number.isFinite(t)) {
      limit = Math.min(limit, Math.floor(t) - safetyTicks);
    }
  }

  if (
    autoplay?.civic?.consecrateFaith === true &&
    !isExcluded('C:consecrateFaith') &&
    derived?.hasAutoConsecrateFaith !== false &&
    isFaithUnlocked(state)
  ) {
    const faithCap = caps.faith ?? 0;
    const faithPerTick = effPerTick.faith ?? 0;
    if (Number.isFinite(faithCap) && faithCap > 0 && faithPerTick > EPSILON) {
      const deficit = Math.max(0, faithCap - (state.resources?.faith ?? 0));
      const t = deficit / faithPerTick;
      if (Number.isFinite(t)) {
        limit = Math.min(limit, Math.floor(t) - safetyTicks);
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const recipeList = derived?.enabledAutoRecipes ?? AUTOPLAY_RECIPE_IDS;
    if (recipeList.length > 0) {
      const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
      const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
      const recipeOutputsCache = derived?.recipeOutputs ?? null;
      const recipeThresholdsCache = derived?.recipeThresholds ?? null;
      for (let i = 0; i < recipeList.length; i += 1) {
        const recipeId = recipeList[i];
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
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    const expList = derived?.enabledAutoExpeditions ?? EXPEDITION_IDS;
    const prefilteredExps = derived?.enabledAutoExpeditions != null;
    for (let i = 0; i < expList.length; i += 1) {
      const expeditionId = expList[i];
      if (autoplay.expeditions[expeditionId] !== true) continue;
      if (isExcluded(`E:${expeditionId}`)) continue;
      if (
        (!prefilteredExps || RESOURCE_GATED_EXPEDITION_SET.has(expeditionId)) &&
        !isExpeditionUnlocked(state, expeditionId)
      ) {
        continue;
      }
      const def = EXPEDITIONS[expeditionId];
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
    const buildingList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
    const prefilteredBuildings = derived?.enabledAutoBuildings != null;
    for (let i = 0; i < buildingList.length; i += 1) {
      const buildingId = buildingList[i];
      if (autoplay.buildings[buildingId] !== true) continue;
      if (
        (!prefilteredBuildings || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
        !isBuildingUnlocked(state, buildingId)
      ) {
        continue;
      }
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

  if (derived?.anyActiveToggleable !== false) {
    const toggleableHorizon = getToggleableHorizonTicks(state, {
      caps,
      rates,
      effPerTick,
      buildingProd: derived?.buildingProd,
      safetyTicks: periodTicks,
      exactFloor: false,
      checkConsumption: true,
    });
    if (toggleableHorizon === -Infinity) return null;
    maxSafeTicks = Math.min(maxSafeTicks, toggleableHorizon);
  }

  const seasonOrFestTicks = getTicksUntilNextSeasonOrFestival(state);
  if (Number.isFinite(seasonOrFestTicks)) {
    maxSafeTicks = Math.min(maxSafeTicks, seasonOrFestTicks - periodTicks);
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
  const currentSeasonKey =
    state.technologies?.calendar === true ? Math.floor(state.tick / TICKS_PER_SEASON) : -1;
  if (
    getActiveLuxuryMask(state) !== cp.luxuryMask ||
    cp.seasonKey !== currentSeasonKey ||
    cp.festivalActive !== isFestivalActive(state) ||
    cp.devotionTier !== getDevotionTier(state).tier ||
    (cp.countsSinceCp.consecrations ?? 0) > 0
  ) {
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
  const seasonOrFestTicks = getTicksUntilNextSeasonOrFestival(state);
  if (Number.isFinite(seasonOrFestTicks)) {
    maxCycles = Math.min(maxCycles, Math.floor((seasonOrFestTicks - 1) / cycleTicks));
  }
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
  const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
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
  const activeOutputResources = new Set();
  const maxActiveInputCost = {};
  const peakResources = { ...state.resources };
  const sharedBandFloor = {};
  const drainFloorByResource = {};
  const capBonusActive = [];

  const actionOrder = getMultiJumpActionOrder(state, reserves);
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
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
          getAutoplayRecipeThresholdCost(state, actionId, caps, derived?.recipeReserves ?? reserves, {
            ...derived,
            baseReserves: reserves,
            unlockReserves,
          }))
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
      if (costAmt > (maxActiveInputCost[rIn] ?? 0)) {
        maxActiveInputCost[rIn] = costAmt;
      }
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
        activeOutputResources.add(rOut);
        netPerTick[rOut] = (netPerTick[rOut] ?? 0) + lambda * gain;
      }
    }
  }

  const faithCap = caps.faith ?? 0;
  const faithPerTick = netPerTick.faith ?? 0;
  const hasFaithAction =
    autoplay?.civic?.consecrateFaith === true &&
    isFaithUnlocked(state) &&
    Number.isFinite(faithCap) &&
    faithCap > 0 &&
    faithPerTick > EPSILON;
  if (hasFaithAction) {
    activeKeys.add('C:consecrateFaith');
  }

  if (activeActions.length + (hasFaithAction ? 1 : 0) < 2 && !hasFaithAction) return 0;

  let safetyTicks = 12;
  for (let i = 0; i < activeActions.length; i += 1) {
    const p = Math.ceil(1 / activeActions[i].lambda) + 1;
    if (p <= 20 && p > safetyTicks) safetyTicks = p;
  }

  let maxSafeTicks = remainingTicks;

  for (let i = 0; i < activeActions.length; i += 1) {
    const a = activeActions[i];
    if (!a.isRecipe || !isCraftedRecipeInConsumerDemand(state, a.actionId, reserves)) continue;
    for (const rOut in a.outputs) {
      const gain = a.outputs[rOut];
      const targetOut = reserves[rOut] ?? 0;
      const curOut = state.resources?.[rOut] ?? 0;
      if (gain > 0 && targetOut > curOut + EPSILON) {
        const outRate = a.lambda * gain;
        if (outRate > EPSILON) {
          maxSafeTicks = Math.min(
            maxSafeTicks,
            Math.floor((targetOut - curOut) / outRate) - safetyTicks,
          );
        }
      }
    }
  }
  const seasonOrFestTicks = getTicksUntilNextSeasonOrFestival(state);
  if (Number.isFinite(seasonOrFestTicks)) {
    maxSafeTicks = Math.min(maxSafeTicks, seasonOrFestTicks - 1);
  }

  let faithCycleTicks = 0;
  let firstConsecrateTicks = 0;
  let faithConversionMult = 1;
  if (hasFaithAction) {
    faithCycleTicks = Math.max(1, Math.ceil((faithCap - EPSILON) / faithPerTick));
    const curFaith = state.resources?.faith ?? 0;
    firstConsecrateTicks =
      curFaith >= faithCap - EPSILON
        ? 0
        : Math.max(1, Math.ceil((faithCap - curFaith - EPSILON) / faithPerTick));
    faithConversionMult = getDevotionConversionMultiplier(state);
    const nextMilestone = getNextDevotionMilestone(state);
    const maxGainPerCycle = roundResource(faithCap * faithConversionMult);
    if (Number.isFinite(nextMilestone) && maxGainPerCycle > EPSILON) {
      const headroom = Math.max(0, nextMilestone - Math.max(0, state.faith?.devotion ?? 0));
      const maxBeforeMilestone = Math.max(0, Math.ceil((headroom - EPSILON) / maxGainPerCycle) - 1);
      if (maxBeforeMilestone === 0) {
        maxSafeTicks = Math.min(maxSafeTicks, firstConsecrateTicks);
      } else {
        maxSafeTicks = Math.min(
          maxSafeTicks,
          firstConsecrateTicks + maxBeforeMilestone * faithCycleTicks - 1,
        );
      }
    }
  }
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
        const techList = derived?.pendingAutoTechs ?? TECH_IDS;
        const prefilteredTechs = derived?.pendingAutoTechs != null;
        for (let i = 0; i < techList.length; i += 1) {
          const techId = techList[i];
          if (autoplay.technologies[techId] !== true) continue;
          if (
            isTechResearched(state, techId) ||
            ((!prefilteredTechs || RESOURCE_GATED_TECH_SET.has(techId)) &&
              !isTechUnlocked(state, techId))
          ) {
            continue;
          }
          const costAmt = TECHNOLOGIES[techId].cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }
      if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
        const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
        const prefilteredUpgrades = derived?.pendingAutoUpgrades != null;
        for (let i = 0; i < upgradeList.length; i += 1) {
          const upgradeId = upgradeList[i];
          if (autoplay.upgrades[upgradeId] !== true) continue;
          if (
            isUpgradePurchased(state, upgradeId) ||
            ((!prefilteredUpgrades || RESOURCE_GATED_UPGRADE_SET.has(upgradeId)) &&
              !isUpgradeUnlocked(state, upgradeId))
          ) {
            continue;
          }
          const costAmt = UPGRADES[upgradeId].cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }
      const buildingList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
      const prefilteredBuildings = derived?.enabledAutoBuildings != null;
      if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
        for (let i = 0; i < buildingList.length; i += 1) {
          const buildingId = buildingList[i];
          if (autoplay.buildings[buildingId] !== true) continue;
          if (
            (!prefilteredBuildings || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
            !isBuildingUnlocked(state, buildingId)
          ) {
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
    if (r === 'faith' && hasFaithAction) continue;
    const eff = netPerTick[r] ?? 0;
    const cur = state.resources[r] ?? 0;
    const cap = caps[r] ?? Infinity;
    if (eff > EPSILON && Number.isFinite(cap) && !capGrowingTargetResources.has(r)) {
      const isPassiveCapHit =
        !activeOutputResources.has(r) &&
        !TOGGLEABLE_OUTPUT_RESOURCE_SET.has(r) &&
        !hasPendingResourceGate(state, r, cur);
      const inDipAtCap =
        (maxActiveInputCost[r] ?? 0) === 0 ||
        (cur >= cap - maxActiveInputCost[r] - EPSILON && !CAP_BONUS_TARGET_RESOURCE_SET.has(r));
      if (cur < cap - EPSILON && !(isPassiveCapHit && inDipAtCap)) {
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

  if (derived?.anyActiveToggleable !== false) {
    maxSafeTicks = Math.min(
      maxSafeTicks,
      getToggleableHorizonTicks(state, {
        caps,
        rates,
        effPerTick: netPerTick,
        buildingProd: buildingProdCache,
        safetyTicks,
        exactFloor: false,
        checkConsumption: false,
      }),
    );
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

  let kFaith = 0;
  let faithDevotionGain = 0;
  if (hasFaithAction) {
    const curFaith = state.resources?.faith ?? 0;
    kFaith =
      T > firstConsecrateTicks
        ? 1 + Math.floor((T - 1 - firstConsecrateTicks) / faithCycleTicks)
        : 0;
    if (kFaith > 0) {
      const firstSpent = roundResource(clamp(curFaith + firstConsecrateTicks * faithPerTick, 0, faithCap));
      const cycleSpent = roundResource(clamp(faithCycleTicks * faithPerTick, 0, faithCap));
      const firstGain = roundResource(firstSpent * faithConversionMult);
      const cycleGain = roundResource(cycleSpent * faithConversionMult);
      faithDevotionGain = roundResource(firstGain + (kFaith - 1) * cycleGain);
      const lastOffset = firstConsecrateTicks + (kFaith - 1) * faithCycleTicks;
      simRes.faith = clamp((T - lastOffset) * faithPerTick, 0, faithCap);
    }
  }

  if (totalLaunches < 4 && kFaith < 2) return 0;

  const postCaps = capBonusActive.length > 0 ? getResourceCaps({ ...state, resources: simRes }) : caps;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const cap = postCaps[r] ?? Infinity;
    state.resources[r] = roundResource(clamp(simRes[r] ?? 0, 0, cap));
  }
  if (kFaith > 0) {
    state.faith = {
      devotion: roundResource((state.faith?.devotion ?? 0) + faithDevotionGain),
      tenets: { ...(state.faith?.tenets ?? {}) },
    };
    summary.consecrations += kFaith;
    summary.devotionGained = roundResource((summary.devotionGained ?? 0) + faithDevotionGain);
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

function trySeasonalSuperCycleJump(state, autoplay, remainingTicks, summary, derived = null) {
  const MIN_SUPER_CYCLE_JUMP = 2 * TICKS_PER_SEASON;
  if (
    state.technologies?.calendar !== true ||
    remainingTicks < 2 * WEATHER_CYCLE_TICKS ||
    !autoplay
  ) {
    return 0;
  }

  if (
    derived?.jobsBalanced !== true ||
    hasStarvingActiveBuilding(state, derived) ||
    needsAutoplayActiveBuildingRebalance(state, autoplay, derived)
  ) {
    return 0;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
  const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
  const buildingProdCache = derived?.buildingProd ?? null;
  const recipeInputsCache = derived?.recipeInputs ?? null;
  const recipeOutputsCache = derived?.recipeOutputs ?? null;
  const recipeThresholdsCache = derived?.recipeThresholds ?? null;

  const minFoodMult = getMinSeasonalFoodMultiplier(state);
  const worstRates = getResourceRates(state, {
    caps,
    multipliers,
    buildingProd: buildingProdCache,
    seasonalFoodMultiplier: minFoodMult,
  });
  if ((worstRates.food ?? 0) < -EPSILON) {
    return 0;
  }

  const festActive = isFestivalActive(state);
  const autoFest = autoplay.civic?.holdFestival === true && isFestivalUnlocked(state);
  if (festActive !== autoFest) {
    return 0;
  }

  let festivalThreshold = null;
  if (festActive) {
    festivalThreshold =
      derived?.festivalThreshold ??
      getAutoplayFestivalThresholdCost(state, caps, unlockReserves, derived);
    const festRem = (state.buffs?.festivalUntilTick ?? 0) - state.tick;
    if (festRem <= 0) return 0;
  }

  const meanFoodMult = getMeanSeasonalFoodMultiplier(state);
  const meanRates = getResourceRates(state, {
    caps,
    multipliers,
    buildingProd: buildingProdCache,
    seasonalFoodMultiplier: meanFoodMult,
  });

  const netPerTick = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    netPerTick[r] = (meanRates[r] ?? 0) / TICKS_PER_SECOND;
  }

  const pendingFestCrafted = new Set();
  const festCraftProducerKey = {};
  if (festActive) {
    for (const r in FESTIVAL_COST) {
      if (RESOURCES[r]?.crafted === true) {
        pendingFestCrafted.add(r);
      } else {
        netPerTick[r] = (netPerTick[r] ?? 0) - FESTIVAL_COST[r] / FESTIVAL_DURATION_TICKS;
        if ((netPerTick[r] ?? 0) < -EPSILON) {
          return 0;
        }
      }
    }
  }

  const activeActions = [];
  const activeKeys = new Set();
  const activeOutputResources = new Set();
  const maxActiveInputCost = {};
  if (festActive) {
    activeKeys.add('C:holdFestival');
  }
  const peakResources = { ...state.resources };
  const sharedBandFloor = {};
  const drainFloorByResource = {};
  const capBonusActive = [];

  const actionOrder = getMultiJumpActionOrder(state, reserves);
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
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
          getAutoplayRecipeThresholdCost(state, actionId, caps, derived?.recipeReserves ?? reserves, {
            ...derived,
            baseReserves: reserves,
            unlockReserves,
          }))
      : EXPEDITIONS[actionId].cost;

    const capBonusDesc =
      isRecipe && CAP_BONUS_RECIPE_IDS.has(actionId) ? getCapBonusOutputDescriptor(outputs) : null;
    let capGrowthTarget = null;
    let capGrowthPerCraft = 0;
    if (capBonusDesc) {
      const capDetails = getResourceCapBonusDetails(state, capBonusDesc.sourceResource);
      const targetRes = capBonusDesc.targetResource;
      const rawThreshold = roundResource(
        (inputs[targetRes] ?? 0) + ((derived?.recipeReserves ?? reserves)[targetRes] ?? 0),
      );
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
      if (costAmt > (maxActiveInputCost[rIn] ?? 0)) {
        maxActiveInputCost[rIn] = costAmt;
      }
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
        activeOutputResources.add(rOut);
        netPerTick[rOut] = (netPerTick[rOut] ?? 0) + lambda * gain;
        if (festActive && pendingFestCrafted.has(rOut) && (netPerTick[rOut] ?? 0) > EPSILON) {
          const festDrain = FESTIVAL_COST[rOut] / FESTIVAL_DURATION_TICKS;
          netPerTick[rOut] -= festDrain;
          pendingFestCrafted.delete(rOut);
          festCraftProducerKey[rOut] = key;
        }
      }
    }
  }

  if (festActive) {
    for (const r of pendingFestCrafted) {
      const costAmt = FESTIVAL_COST[r];
      netPerTick[r] = (netPerTick[r] ?? 0) - costAmt / FESTIVAL_DURATION_TICKS;
      const stopFloor = (festivalThreshold?.[r] ?? costAmt) + costAmt;
      if (stopFloor > (drainFloorByResource[r] ?? 0)) {
        drainFloorByResource[r] = stopFloor;
      }
    }
    const festRem = (state.buffs?.festivalUntilTick ?? 0) - state.tick;
    for (const r in FESTIVAL_COST) {
      if ((state.resources?.[r] ?? 0) + EPSILON < (festivalThreshold?.[r] ?? FESTIVAL_COST[r])) {
        const rateBeforeRenewal =
          r === 'food'
            ? (worstRates.food ?? 0) / TICKS_PER_SECOND
            : (netPerTick[r] ?? 0) + FESTIVAL_COST[r] / FESTIVAL_DURATION_TICKS;
        if (rateBeforeRenewal <= EPSILON) return 0;
        if (
          (state.resources?.[r] ?? 0) + rateBeforeRenewal * festRem + EPSILON <
          (festivalThreshold?.[r] ?? FESTIVAL_COST[r])
        ) {
          return 0;
        }
      }
    }
  }

  const faithCap = caps.faith ?? 0;
  const faithPerTick = netPerTick.faith ?? 0;
  const hasFaithAction =
    autoplay?.civic?.consecrateFaith === true &&
    isFaithUnlocked(state) &&
    Number.isFinite(faithCap) &&
    faithCap > 0 &&
    faithPerTick > EPSILON;
  if (hasFaithAction) {
    activeKeys.add('C:consecrateFaith');
  }

  let safetyTicks = 12;
  for (let i = 0; i < activeActions.length; i += 1) {
    const p = Math.ceil(1 / activeActions[i].lambda) + 1;
    if (p <= 20 && p > safetyTicks) safetyTicks = p;
  }

  let maxSafeTicks = remainingTicks;

  for (let i = 0; i < activeActions.length; i += 1) {
    const a = activeActions[i];
    if (!a.isRecipe || !isCraftedRecipeInConsumerDemand(state, a.actionId, reserves)) continue;
    for (const rOut in a.outputs) {
      const gain = a.outputs[rOut];
      const targetOut = reserves[rOut] ?? 0;
      const curOut = state.resources?.[rOut] ?? 0;
      if (gain > 0 && targetOut > curOut + EPSILON) {
        const outRate = a.lambda * gain;
        if (outRate > EPSILON) {
          maxSafeTicks = Math.min(
            maxSafeTicks,
            Math.floor((targetOut - curOut) / outRate) - safetyTicks,
          );
        }
      }
    }
  }

  let faithCycleTicks = 0;
  let firstConsecrateTicks = 0;
  let faithConversionMult = 1;
  if (hasFaithAction) {
    faithCycleTicks = Math.max(1, Math.ceil((faithCap - EPSILON) / faithPerTick));
    const curFaith = state.resources?.faith ?? 0;
    firstConsecrateTicks =
      curFaith >= faithCap - EPSILON
        ? 0
        : Math.max(1, Math.ceil((faithCap - curFaith - EPSILON) / faithPerTick));
    faithConversionMult = getDevotionConversionMultiplier(state);
    const nextMilestone = getNextDevotionMilestone(state);
    const maxGainPerCycle = roundResource(faithCap * faithConversionMult);
    if (Number.isFinite(nextMilestone) && maxGainPerCycle > EPSILON) {
      const headroom = Math.max(0, nextMilestone - Math.max(0, state.faith?.devotion ?? 0));
      const maxBeforeMilestone = Math.max(0, Math.ceil((headroom - EPSILON) / maxGainPerCycle) - 1);
      if (maxBeforeMilestone === 0) {
        return 0;
      }
      maxSafeTicks = Math.min(
        maxSafeTicks,
        firstConsecrateTicks + maxBeforeMilestone * faithCycleTicks - 1,
      );
    }
  }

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
        (capAction.inputs[targetRes] ?? 0) + ((derived?.recipeReserves ?? reserves)[targetRes] ?? 0),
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
        const techList = derived?.pendingAutoTechs ?? TECH_IDS;
        const prefilteredTechs = derived?.pendingAutoTechs != null;
        for (let i = 0; i < techList.length; i += 1) {
          const techId = techList[i];
          if (autoplay.technologies[techId] !== true) continue;
          if (
            isTechResearched(state, techId) ||
            ((!prefilteredTechs || RESOURCE_GATED_TECH_SET.has(techId)) && !isTechUnlocked(state, techId))
          ) {
            continue;
          }
          const costAmt = TECHNOLOGIES[techId].cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }
      if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
        const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
        const prefilteredUpgrades = derived?.pendingAutoUpgrades != null;
        for (let i = 0; i < upgradeList.length; i += 1) {
          const upgradeId = upgradeList[i];
          if (autoplay.upgrades[upgradeId] !== true) continue;
          if (
            isUpgradePurchased(state, upgradeId) ||
            ((!prefilteredUpgrades || RESOURCE_GATED_UPGRADE_SET.has(upgradeId)) &&
              !isUpgradeUnlocked(state, upgradeId))
          ) {
            continue;
          }
          const costAmt = UPGRADES[upgradeId].cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }
      if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
        const doctrineList = derived?.pendingAutoDoctrines ?? DOCTRINE_IDS;
        const prefilteredDoctrines = derived?.pendingAutoDoctrines != null;
        for (let i = 0; i < doctrineList.length; i += 1) {
          const doctrineId = doctrineList[i];
          if (autoplay.doctrines[doctrineId] !== true) continue;
          if (
            isDoctrineAdopted(state, doctrineId) ||
            ((!prefilteredDoctrines || RESOURCE_GATED_DOCTRINE_SET.has(doctrineId)) &&
              !isDoctrineUnlocked(state, doctrineId))
          ) {
            continue;
          }
          const costAmt = DOCTRINES[doctrineId].cost?.[targetRes] ?? 0;
          if (costAmt > targetCap + EPSILON && costAmt <= maxReachableTarget + EPSILON) {
            neededTarget = Math.min(neededTarget, costAmt);
          }
        }
      }
      if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
        const buildingList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
        const prefilteredBuildings = derived?.enabledAutoBuildings != null;
        for (let i = 0; i < buildingList.length; i += 1) {
          const buildingId = buildingList[i];
          if (autoplay.buildings[buildingId] !== true) continue;
          if (
            (!prefilteredBuildings || RESOURCE_GATED_BUILDING_SET.has(buildingId)) &&
            !isBuildingUnlocked(state, buildingId)
          ) {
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
  if (maxSafeTicks < MIN_SUPER_CYCLE_JUMP) return 0;

  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    if (r === 'faith' && hasFaithAction) continue;
    if (r === 'food') continue;
    const eff = netPerTick[r] ?? 0;
    const cur = state.resources[r] ?? 0;
    const cap = caps[r] ?? Infinity;
    if (eff > EPSILON && Number.isFinite(cap) && !capGrowingTargetResources.has(r)) {
      const isPassiveCapHit =
        !activeOutputResources.has(r) &&
        !TOGGLEABLE_OUTPUT_RESOURCE_SET.has(r) &&
        !hasPendingResourceGate(state, r, cur);
      if (cur < cap - EPSILON && !isPassiveCapHit) {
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
      const drainPerTick = -(meanRates[r] ?? 0) / TICKS_PER_SECOND;
      if (drainPerTick > EPSILON && cur <= safetyTicks * drainPerTick + EPSILON) {
        return 0;
      }
    }
  }
  if (maxSafeTicks < MIN_SUPER_CYCLE_JUMP) return 0;

  if (derived?.anyActiveToggleable !== false) {
    maxSafeTicks = Math.min(
      maxSafeTicks,
      getToggleableHorizonTicks(state, {
        caps,
        rates: meanRates,
        effPerTick: netPerTick,
        buildingProd: buildingProdCache,
        safetyTicks,
        exactFloor: false,
        checkConsumption: false,
      }),
    );
    if (maxSafeTicks < MIN_SUPER_CYCLE_JUMP) return 0;
  }

  if (autoplay.jobs && typeof autoplay.jobs === 'object' && derived?.hasAutoJobs !== false) {
    const harshWinterState = { ...state, tick: 6 * TICKS_PER_SEASON };
    const harshJobs = computeAutoplayJobTargets(harshWinterState, autoplay);
    if (harshJobs) {
      for (const jobId in harshJobs) {
        if ((state.jobs?.[jobId] ?? 0) !== (harshJobs[jobId] ?? 0)) {
          return 0;
        }
      }
    }
  }

  const foodCap = caps.food ?? Infinity;
  const curFood = state.resources?.food ?? 0;
  const foodPinnedAtCap =
    Number.isFinite(foodCap) &&
    curFood >= foodCap - EPSILON &&
    (worstRates.food ?? 0) >= 0 &&
    !activeKeys.has('R:refineFood');
  const refineAbsorbsFood =
    activeKeys.has('R:refineFood') &&
    Math.abs(netPerTick.food ?? 0) <= EPSILON &&
    (!Number.isFinite(foodCap) || curFood + 200 <= foodCap);

  const mitigation = getSeasonalPenaltyMitigation(state);
  if (Number.isFinite(foodCap) && !foodPinnedAtCap && !refineAbsorbsFood) {
    const startSeason = Math.floor(state.tick / TICKS_PER_SEASON);
    const firstSeasonRem = TICKS_PER_SEASON - (state.tick % TICKS_PER_SEASON);
    const meanFoodRate = meanRates.food ?? 0;
    let cumDev = 0;
    let maxFoodDev = 0;
    const totalSeasonsInCycle = WEATHER_CYCLE.length;
    for (let offset = 0; offset <= totalSeasonsInCycle; offset += 1) {
      const segTicks =
        offset === 0
          ? firstSeasonRem
          : offset === totalSeasonsInCycle
            ? TICKS_PER_SEASON - firstSeasonRem
            : TICKS_PER_SEASON;
      if (segTicks <= 0) continue;
      const idx = (startSeason + offset) % totalSeasonsInCycle;
      const season = SEASONS[idx % SEASONS.length];
      const weather = WEATHER_STATES[WEATHER_CYCLE[idx]];
      const rawDelta = season.foodModifier + weather.foodModifier;
      const effDelta = rawDelta < 0 ? rawDelta * (1 - mitigation) : rawDelta;
      const seasonMult = roundResource(Math.max(0.1, 1 + effDelta));
      const seasonFoodRate =
        getResourceRates(state, {
          caps,
          multipliers,
          buildingProd: buildingProdCache,
          seasonalFoodMultiplier: seasonMult,
        }).food ?? 0;
      cumDev += ((seasonFoodRate - meanFoodRate) / TICKS_PER_SECOND) * segTicks;
      if (cumDev > maxFoodDev) maxFoodDev = cumDev;
    }
    const effFood = netPerTick.food ?? 0;
    if (curFood + maxFoodDev >= foodCap - EPSILON) {
      return 0;
    }
    if (effFood > EPSILON) {
      maxSafeTicks = Math.min(
        maxSafeTicks,
        Math.floor((foodCap - curFood - maxFoodDev) / effFood) - safetyTicks,
      );
    }
  }

  const T = Math.floor(maxSafeTicks);
  if (T < MIN_SUPER_CYCLE_JUMP) return 0;

  const fullCycles = Math.floor(T / WEATHER_CYCLE_TICKS);
  let remTicks = T - fullCycles * WEATHER_CYCLE_TICKS;
  let totalFoodGain = fullCycles * WEATHER_CYCLE_TICKS * ((meanRates.food ?? 0) / TICKS_PER_SECOND);
  if (remTicks > 0) {
    let seasonIdx = Math.floor(state.tick / TICKS_PER_SEASON);
    let remInSeason = TICKS_PER_SEASON - (state.tick % TICKS_PER_SEASON);
    while (remTicks > 0) {
      const segTicks = Math.min(remTicks, remInSeason);
      const cycleIdx = seasonIdx % WEATHER_CYCLE.length;
      const season = SEASONS[cycleIdx % SEASONS.length];
      const weather = WEATHER_STATES[WEATHER_CYCLE[cycleIdx]];
      const rawDelta = season.foodModifier + weather.foodModifier;
      const effDelta = rawDelta < 0 ? rawDelta * (1 - mitigation) : rawDelta;
      const seasonMult = roundResource(Math.max(0.1, 1 + effDelta));
      const seasonFoodRate =
        getResourceRates(state, {
          caps,
          multipliers,
          buildingProd: buildingProdCache,
          seasonalFoodMultiplier: seasonMult,
        }).food ?? 0;
      totalFoodGain += (seasonFoodRate / TICKS_PER_SECOND) * segTicks;
      remTicks -= segTicks;
      seasonIdx += 1;
      remInSeason = TICKS_PER_SEASON;
    }
  }

  const simRes = { ...state.resources };
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    if (r === 'food') {
      simRes.food = (simRes.food ?? 0) + totalFoodGain;
    } else {
      simRes[r] = (simRes[r] ?? 0) + ((meanRates[r] ?? 0) / TICKS_PER_SECOND) * T;
    }
  }

  const festRem = (state.buffs?.festivalUntilTick ?? 0) - state.tick;
  const festRenewals =
    festActive && T > festRem ? 1 + Math.floor((T - 1 - festRem) / FESTIVAL_DURATION_TICKS) : 0;
  if (festRenewals > 0) {
    for (const r in FESTIVAL_COST) {
      if (!festCraftProducerKey[r] && RESOURCES[r]?.crafted !== true) {
        simRes[r] = Math.max(0, (simRes[r] ?? 0) - festRenewals * FESTIVAL_COST[r]);
      }
    }
  }

  const launchCounts = [];
  for (let i = 0; i < activeActions.length; i += 1) {
    const a = activeActions[i];
    let k = a.isRecipe && a.actionId === 'refineFood' ? T : Math.min(T, Math.floor(T * a.lambda));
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
    for (const rIn in a.inputs) {
      simRes[rIn] = Math.max(0, (simRes[rIn] ?? 0) - k * a.inputs[rIn]);
    }
    for (const rOut in a.outputs) {
      simRes[rOut] = (simRes[rOut] ?? 0) + k * a.outputs[rOut];
      if (festRenewals > 0 && festCraftProducerKey[rOut] === a.key) {
        simRes[rOut] = Math.max(0, simRes[rOut] - festRenewals * FESTIVAL_COST[rOut]);
      }
    }
  }
  if (festRenewals > 0) {
    for (const r in FESTIVAL_COST) {
      if (!festCraftProducerKey[r] && RESOURCES[r]?.crafted === true) {
        simRes[r] = Math.max(0, (simRes[r] ?? 0) - festRenewals * FESTIVAL_COST[r]);
      }
    }
  }

  let kFaith = 0;
  let faithDevotionGain = 0;
  if (hasFaithAction) {
    const curFaith = state.resources?.faith ?? 0;
    kFaith =
      T > firstConsecrateTicks
        ? 1 + Math.floor((T - 1 - firstConsecrateTicks) / faithCycleTicks)
        : 0;
    if (kFaith > 0) {
      const firstSpent = roundResource(clamp(curFaith + firstConsecrateTicks * faithPerTick, 0, faithCap));
      const cycleSpent = roundResource(clamp(faithCycleTicks * faithPerTick, 0, faithCap));
      const firstGain = roundResource(firstSpent * faithConversionMult);
      const cycleGain = roundResource(cycleSpent * faithConversionMult);
      faithDevotionGain = roundResource(firstGain + (kFaith - 1) * cycleGain);
      const lastOffset = firstConsecrateTicks + (kFaith - 1) * faithCycleTicks;
      simRes.faith = clamp((T - lastOffset) * faithPerTick, 0, faithCap);
    }
  }

  const postCaps = capBonusActive.length > 0 ? getResourceCaps({ ...state, resources: simRes }) : caps;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const cap = postCaps[r] ?? Infinity;
    state.resources[r] = roundResource(clamp(simRes[r] ?? 0, 0, cap));
  }
  if (festRenewals > 0) {
    state.buffs = {
      ...(state.buffs ?? {}),
      festivalUntilTick:
        (state.buffs?.festivalUntilTick ?? state.tick) + festRenewals * FESTIVAL_DURATION_TICKS,
    };
    summary.festivals += festRenewals;
  }
  if (kFaith > 0) {
    state.faith = {
      devotion: roundResource((state.faith?.devotion ?? 0) + faithDevotionGain),
      tenets: { ...(state.faith?.tenets ?? {}) },
    };
    summary.consecrations += kFaith;
    summary.devotionGained = roundResource((summary.devotionGained ?? 0) + faithDevotionGain);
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
  let lastSeasonKey = -1;
  let nextMultiJumpTick = 0;
  let nextSuperCycleTick = 0;
  let iterations = 0;
  const stepCache = createStepCache(autoplay);
  let cachedCapBonusSig = null;

  while (remainingTicks > 0 && iterations < MAX_FAST_FORWARD_ITERATIONS) {
    iterations += 1;

    const loopSeasonKey =
      next.technologies?.calendar === true ? Math.floor(next.tick / TICKS_PER_SEASON) : -1;
    if (loopSeasonKey !== lastSeasonKey) {
      lastSeasonKey = loopSeasonKey;
      nextMultiJumpTick = 0;
    }

    const stepDerived = stepCache.prepare(next);
    if (cachedCapBonusSig === null) {
      cachedCapBonusSig = getCapBonusSignature(next);
    }

    if (hasImmediateAutoplayAction(next, autoplay, stepDerived)) {
      const result = runTick(next, [], autoplay, stepDerived, { mutate: true });
      next = result.state;
      stepCache.markJobsBalanced();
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
          event.type === 'JOB_ASSIGNED' ||
          event.type === 'DOCTRINE_ADOPTED' ||
          event.type === 'FESTIVAL_STARTED' ||
          (event.type === 'FAITH_CONSECRATED' && (event.tierUp || event.unlockedDoctrine))
        ) {
          hasStructural = true;
        } else if (
          event.type === 'RECIPE_CRAFTED' ||
          event.type === 'EXPEDITION_LAUNCHED' ||
          event.type === 'FAITH_CONSECRATED'
        ) {
          repeatableEvents.push(event);
        }
      }

      if (hasStructural) {
        stepCache.markStructural();
        cachedCapBonusSig = null;
        cp = null;
        singleStreak = null;
        repeatableTicksSinceStructural = 0;
        nextMultiJumpTick = 0;
        nextSuperCycleTick = 0;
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
          stepCache.refreshCaps(next);
          cp = null;
          singleStreak = null;
        }
        repeatableTicksSinceStructural += 1;
        const currentLuxuryMask = getActiveLuxuryMask(next);
        const primaryEvent = repeatableEvents[0];
        const primaryKey =
          primaryEvent.type === 'RECIPE_CRAFTED'
            ? `R:${primaryEvent.recipeId}`
            : primaryEvent.type === 'EXPEDITION_LAUNCHED'
              ? `E:${primaryEvent.expeditionId}`
              : 'C:consecrateFaith';

        if (singleStreak !== null && currentLuxuryMask !== singleStreak.luxuryMask) {
          singleStreak = null;
        }

        if (repeatableEvents.length === 1 && primaryEvent.type !== 'FAITH_CONSECRATED') {
          if (
            singleStreak !== null &&
            singleStreak.key === primaryKey &&
            next.tick > singleStreak.tick &&
            currentLuxuryMask === singleStreak.luxuryMask
          ) {
            const postCase1Derived = stepCache.prepare(next);
            const case1Res = tryCaseOneJumpForAction(
              next,
              autoplay,
              primaryKey,
              remainingTicks,
              summary,
              postCase1Derived,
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

        const currentSeasonKey =
          next.technologies?.calendar === true ? Math.floor(next.tick / TICKS_PER_SEASON) : -1;
        const currentFestivalActive = isFestivalActive(next);
        const currentDevotionTier = getDevotionTier(next).tier;

        if (cp === null) {
          cp = {
            tick: next.tick,
            anchorKey: primaryKey,
            resources: { ...next.resources },
            luxuryMask: currentLuxuryMask,
            luxuryChanged: false,
            seasonKey: currentSeasonKey,
            festivalActive: currentFestivalActive,
            devotionTier: currentDevotionTier,
            countsSinceCp: { recipes: {}, expeditions: {}, consecrations: 0 },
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
            } else if (ev.type === 'FAITH_CONSECRATED') {
              cp.countsSinceCp.consecrations = (cp.countsSinceCp.consecrations ?? 0) + 1;
              cp.actionsSeen.add('C:consecrateFaith');
            }
          }

          if (currentLuxuryMask !== cp.luxuryMask) {
            cp.luxuryChanged = true;
          }

          let closedCycle = false;
          for (let i = 0; i < repeatableEvents.length; i += 1) {
            const ev = repeatableEvents[i];
            const key =
              ev.type === 'RECIPE_CRAFTED'
                ? `R:${ev.recipeId}`
                : ev.type === 'EXPEDITION_LAUNCHED'
                  ? `E:${ev.expeditionId}`
                  : 'C:consecrateFaith';
            if (key === cp.anchorKey) {
              closedCycle = true;
              break;
            }
          }

          if (closedCycle && next.tick > cp.tick) {
            const cycleTicks = next.tick - cp.tick;
            if (remainingTicks >= cycleTicks * 2) {
              const postCycleDerived = stepCache.prepare(next);
              let jumped = tryCaseOneJump(
                next,
                autoplay,
                cp,
                remainingTicks,
                summary,
                postCycleDerived,
              );
              if (jumped <= 0) {
                jumped = tryCaseTwoJump(
                  next,
                  autoplay,
                  cp,
                  cycleTicks,
                  remainingTicks,
                  summary,
                  postCycleDerived,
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
              seasonKey: currentSeasonKey,
              festivalActive: currentFestivalActive,
              devotionTier: currentDevotionTier,
              countsSinceCp: { recipes: {}, expeditions: {}, consecrations: 0 },
              actionsSeen: new Set(),
              inputIds: new Set(),
            };
          }
        }

        if (
          remainingTicks >= 60 &&
          repeatableTicksSinceStructural >= 2 &&
          (next.tick >= nextMultiJumpTick ||
            (next.technologies?.calendar === true &&
              remainingTicks >= 2 * WEATHER_CYCLE_TICKS &&
              next.tick >= nextSuperCycleTick))
        ) {
          const postDerived = stepCache.prepare(next);
          if (
            postDerived.jobsBalanced === true &&
            !hasStarvingActiveBuilding(next, postDerived) &&
            !needsAutoplayActiveBuildingRebalance(next, autoplay, postDerived)
          ) {
            let multiJumped = 0;
            if (
              next.technologies?.calendar === true &&
              remainingTicks >= 2 * WEATHER_CYCLE_TICKS &&
              next.tick >= nextSuperCycleTick
            ) {
              multiJumped = trySeasonalSuperCycleJump(
                next,
                autoplay,
                remainingTicks,
                summary,
                postDerived,
              );
              if (multiJumped <= 0) {
                nextSuperCycleTick = next.tick + TICKS_PER_SEASON;
              }
            }
            if (multiJumped <= 0 && next.tick >= nextMultiJumpTick) {
              multiJumped = tryAnalyticalMultiJump(
                next,
                autoplay,
                remainingTicks,
                summary,
                postDerived,
              );
              if (multiJumped <= 0) {
                nextMultiJumpTick = next.tick + 40;
              }
            }
            if (multiJumped > 0) {
              remainingTicks -= multiJumped;
              const newSig = getCapBonusSignature(next);
              if (newSig !== cachedCapBonusSig) {
                cachedCapBonusSig = newSig;
                stepCache.refreshCaps(next);
              }
              cp = null;
              singleStreak = null;
              repeatableTicksSinceStructural = 0;
              nextMultiJumpTick = 0;
              nextSuperCycleTick = 0;
              continue;
            }
          }
        }
      }
      continue;
    }

    stepCache.markJobsBalanced();
    if (
      next.technologies?.calendar === true &&
      remainingTicks >= 2 * WEATHER_CYCLE_TICKS &&
      next.tick >= nextSuperCycleTick
    ) {
      const superJumped = trySeasonalSuperCycleJump(
        next,
        autoplay,
        remainingTicks,
        summary,
        stepDerived,
      );
      if (superJumped > 0) {
        remainingTicks -= superJumped;
        const newSig = getCapBonusSignature(next);
        if (newSig !== cachedCapBonusSig) {
          cachedCapBonusSig = newSig;
          stepCache.refreshCaps(next);
        }
        cp = null;
        singleStreak = null;
        repeatableTicksSinceStructural = 0;
        nextMultiJumpTick = 0;
        nextSuperCycleTick = 0;
        continue;
      }
      nextSuperCycleTick = next.tick + TICKS_PER_SEASON;
    }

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
          stepCache.refreshCaps(next);
        }
        cp = null;
        singleStreak = null;
        repeatableTicksSinceStructural = 0;
        nextMultiJumpTick = 0;
        nextSuperCycleTick = 0;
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
