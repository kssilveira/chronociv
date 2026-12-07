import {
  BASE_MORALE,
  BUILDINGS,
  DOCTRINES,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_DURATION_TICKS,
  FESTIVAL_FOOD_SAFETY_RESERVE,
  FESTIVAL_MORALE_BONUS,
  MIN_MORALE,
  POLITIES,
  RECIPES,
  RESOURCES,
  SEASONS,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
  TRADE_LUXURY_AUTO_TARGET,
  UPGRADES,
  WEATHER_CYCLE,
  WEATHER_CYCLE_TICKS,
  WEATHER_STATES,
} from './definitions.js';
import { runTick } from './actions.js';
import {
  applyPendingFestivalReserve,
  canAutoplayCraftRecipe,
  computeAutoplayJobTargets,
  computeEffectiveReserve,
  getAutoplayExpeditionThresholdCost,
  getAutoplayFestivalThresholdCost,
  getAutoplayRecipeInputReserves,
  getAutoplayRecipeThresholdCost,
  getAutoplayTradeThresholdCost,
  getAutoplayUnlockReserves,
  getPreSteelPlateCraftNeed,
  hasAutoplayTradeNeed,
  hasImmediateAutoplayAction,
  isCraftedRecipeInConsumerDemand,
  isInputReservedForHigherPriorityRecipe,
  isInputReservedForHigherPriorityTrade,
  isRecipeInUnlockDemand,
  wouldBuildingCauseBrownout,
  wouldBuildingMakeRateNegative,
} from './autoplay.js';
import {
  cloneState,
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingMoraleBonus,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getDevotionConversionMultiplier,
  getDevotionTier,
  getDoctrineMoraleBonus,
  getEmbassyCost,
  getEnergyContext,
  getExpeditionYields,
  getFestivalContext,
  getFoodUpkeepReduction,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMeanSeasonalFoodMultiplier,
  getMinSeasonalFoodMultiplier,
  getMorale,
  getMoralePenaltyReduction,
  getOverpopulationMoralePenalty,
  getPolityTradeYields,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCapBonusDetails,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalFoodContext,
  getSeasonalPenaltyMitigation,
  getSettlerFoodUpkeepPerSecond,
  getSpaceMissionCost,
  getTechCost,
  hasActiveChallengeRule,
  hasActiveToggleableConsumer,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  hasTradeOutputRoom,
  isAutoplayDisabled,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isDiplomacyDisabled,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isExpeditionUnlocked,
  isFaithUnlocked,
  isFestivalActive,
  isFestivalUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
  isRecipeUnlocked,
  isSpaceMissionCompleted,
  isSpaceMissionUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
  syncStructuralMeta,
} from './derived.js';
import { EPSILON, LARGE_RESOURCE_THRESHOLD, clamp, roundResource } from './math.js';
import {
  AUTOPLAY_POLITY_IDS,
  AUTOPLAY_RECIPE_IDS,
  BUILDING_CONSUMPTION_ENTRIES,
  BUILDING_IDS,
  CAP_BONUS_RECIPE_IDS,
  CAP_BONUS_RESOURCES,
  DOCTRINE_COST_ENTRIES,
  DOCTRINE_ENTRIES,
  DOCTRINE_IDS,
  EXPEDITION_IDS,
  LUXURY_RESOURCES,
  POLITY_DISCOVERY_COST_ENTRIES,
  POLITY_IDS,
  REPEATABLE_TOPO_ORDER,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_POLITY_SET,
  RESOURCE_GATED_RECIPE_SET,
  RESOURCE_GATED_SPACE_MISSION_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  RESOURCE_IDS,
  SPACE_MISSION_IDS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_COST_ENTRIES,
  UPGRADE_IDS,
} from './registries.js';
import { createStepCache } from './step-cache.js';

const MAX_FAST_FORWARD_ITERATIONS = 50_000;

const RECIPE_INPUT_RESOURCE_SET = new Set([
  ...Object.values(RECIPES).flatMap((def) => Object.keys(def.inputs ?? {})),
  ...Object.values(POLITIES).flatMap((def) => Object.keys(def.tradeCost ?? {})),
]);
const TERMINAL_REPEATABLE_KEY_SET = new Set(
  REPEATABLE_TOPO_ORDER.filter((key) => {
    if (!key.startsWith('R:')) return false;
    const outs = RECIPES[key.slice(2)].outputs ?? {};
    return !Object.keys(outs).some((rOut) => RECIPE_INPUT_RESOURCE_SET.has(rOut));
  }),
);
const CAP_BONUS_TARGET_RESOURCE_SET = new Set(
  CAP_BONUS_RESOURCES.map((entry) => entry.targetResource).filter(Boolean),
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
  for (const id of RESOURCE_GATED_POLITY_SET) {
    addWaiter(POLITIES[id]?.requires?.resources, (s) => isPolityUnlocked(s, id));
  }
  for (const id of RESOURCE_GATED_SPACE_MISSION_SET) {
    addWaiter(SPACE_MISSIONS[id]?.requires?.resources, (s) => isSpaceMissionUnlocked(s, id));
  }
  return waiters;
})();

function createEmptyFastForwardSummary() {
  return {
    buildings: {},
    technologies: [],
    spaceMissions: [],
    upgrades: [],
    jobs: {},
    recipes: {},
    expeditions: {},
    doctrines: [],
    festivals: 0,
    consecrations: 0,
    devotionGained: 0,
    polities: [],
    embassies: {},
    trades: {},
  };
}

function recordEventsInSummary(events, summary) {
  let hasStructural = false;
  let capBonusCrafted = false;
  let hasRepeatable = false;
  let hasFestival = false;
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event.type === 'BUILDING_PURCHASED') {
      summary.buildings[event.buildingId] = (summary.buildings[event.buildingId] ?? 0) + 1;
      hasStructural = true;
    } else if (event.type === 'BUILDING_TOGGLED') {
      hasStructural = true;
    } else if (event.type === 'TECH_RESEARCHED') {
      summary.technologies.push(event.techId);
      hasStructural = true;
    } else if (event.type === 'SPACE_MISSION_COMPLETED') {
      summary.spaceMissions.push(event.missionId);
      hasStructural = true;
    } else if (event.type === 'UPGRADE_PURCHASED') {
      summary.upgrades.push(event.upgradeId);
      hasStructural = true;
    } else if (event.type === 'JOB_ASSIGNED') {
      summary.jobs[event.jobId] = (summary.jobs[event.jobId] ?? 0) + event.delta;
      hasStructural = true;
    } else if (event.type === 'DOCTRINE_ADOPTED') {
      summary.doctrines.push(event.doctrineId);
      hasStructural = true;
    } else if (event.type === 'POLITY_DISCOVERED') {
      summary.polities.push(event.polityId);
      hasStructural = true;
    } else if (event.type === 'EMBASSY_BUILT') {
      summary.embassies[event.polityId] = (summary.embassies[event.polityId] ?? 0) + 1;
      hasStructural = true;
    } else if (event.type === 'TRADE_EXECUTED') {
      summary.trades[event.polityId] =
        (summary.trades[event.polityId] ?? 0) + (event.count ?? 1);
      hasRepeatable = true;
    } else if (event.type === 'RECIPE_CRAFTED') {
      summary.recipes[event.recipeId] =
        (summary.recipes[event.recipeId] ?? 0) + (event.count ?? 1);
      hasRepeatable = true;
      if (CAP_BONUS_RECIPE_IDS.has(event.recipeId)) {
        capBonusCrafted = true;
      }
    } else if (event.type === 'EXPEDITION_LAUNCHED') {
      summary.expeditions[event.expeditionId] =
        (summary.expeditions[event.expeditionId] ?? 0) + (event.count ?? 1);
      hasRepeatable = true;
    } else if (event.type === 'FESTIVAL_STARTED') {
      summary.festivals += 1;
      hasFestival = true;
    } else if (event.type === 'FAITH_CONSECRATED') {
      summary.consecrations += 1;
      summary.devotionGained = roundResource(
        (summary.devotionGained ?? 0) + (event.devotionGained ?? 0),
      );
      if (event.tierUp || event.unlockedDoctrine) {
        hasStructural = true;
      } else {
        hasRepeatable = true;
      }
    }
  }
  return { hasStructural, capBonusCrafted, hasRepeatable, hasFestival };
}

function getOrderedRepeatableKeys(state, reserves) {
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

function getTicksUntilCostUnderRateMap(
  state,
  cost,
  caps,
  ratesPerSecond,
  effRatesPerSecond = null,
  firstBurstInfo = null,
  limit = Infinity,
) {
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

    const directRate = ratesPerSecond?.[resourceId] ?? 0;
    const effRate = effRatesPerSecond ? (effRatesPerSecond[resourceId] ?? directRate) : directRate;
    const rate = effRatesPerSecond ? Math.max(directRate, effRate) : directRate;
    if (rate <= EPSILON) {
      return Infinity;
    }

    let ticks;
    if (
      directRate <= EPSILON &&
      firstBurstInfo?.ticks &&
      firstBurstInfo.ticks[resourceId] !== undefined
    ) {
      const startup = firstBurstInfo.ticks[resourceId];
      const firstYield = firstBurstInfo.yields[resourceId] ?? 0;
      const remDeficit = Math.max(0, deficit - firstYield);
      ticks =
        remDeficit <= EPSILON
          ? Math.max(1, startup)
          : startup + Math.max(1, Math.ceil((remDeficit - EPSILON) / (rate / TICKS_PER_SECOND)));
    } else {
      ticks = Math.max(1, Math.ceil((deficit - EPSILON) / (rate / TICKS_PER_SECOND)));
    }
    if (ticks >= limit) {
      return Infinity;
    }
    if (ticks > maxTicks) {
      maxTicks = ticks;
    }
  }
  return maxTicks;
}

function getTicksUntilCostEntriesUnderRateMap(
  state,
  costEntries,
  caps,
  ratesPerSecond,
  effRatesPerSecond = null,
  firstBurstInfo = null,
  limit = Infinity,
) {
  let maxTicks = 0;
  const resources = state.resources;
  for (let i = 0; i < costEntries.length; i += 1) {
    const entry = costEntries[i];
    const resourceId = entry[0];
    const required = entry[1];
    const available = resources?.[resourceId] ?? 0;
    const deficit = required - available;
    if (deficit <= EPSILON) continue;

    const cap = caps[resourceId] ?? Infinity;
    if (Number.isFinite(cap) && required > cap + EPSILON) {
      return Infinity;
    }

    const directRate = ratesPerSecond?.[resourceId] ?? 0;
    const effRate = effRatesPerSecond ? (effRatesPerSecond[resourceId] ?? directRate) : directRate;
    const rate = effRatesPerSecond ? Math.max(directRate, effRate) : directRate;
    if (rate <= EPSILON) {
      return Infinity;
    }

    let ticks;
    if (
      directRate <= EPSILON &&
      firstBurstInfo?.ticks &&
      firstBurstInfo.ticks[resourceId] !== undefined
    ) {
      const startup = firstBurstInfo.ticks[resourceId];
      const firstYield = firstBurstInfo.yields[resourceId] ?? 0;
      const remDeficit = Math.max(0, deficit - firstYield);
      ticks =
        remDeficit <= EPSILON
          ? Math.max(1, startup)
          : startup + Math.max(1, Math.ceil((remDeficit - EPSILON) / (rate / TICKS_PER_SECOND)));
    } else {
      ticks = Math.max(1, Math.ceil((deficit - EPSILON) / (rate / TICKS_PER_SECOND)));
    }
    if (ticks >= limit) {
      return Infinity;
    }
    if (ticks > maxTicks) {
      maxTicks = ticks;
    }
  }
  return maxTicks;
}

function computeFirstBurstInfo(state, macroFlow) {
  const { burstProducers, caps, rawFlowRates, effRates } = macroFlow;
  if (!burstProducers || burstProducers.length === 0) return null;
  const ticks = {};
  const yields = {};
  const info = { ticks, yields };
  for (let i = 0; i < burstProducers.length; i += 1) {
    const { costMap, outputs } = burstProducers[i];
    const delay = getTicksUntilCostUnderRateMap(state, costMap, caps, rawFlowRates, effRates, info);
    if (!Number.isFinite(delay)) continue;
    for (const rOut in outputs) {
      if ((rawFlowRates[rOut] ?? 0) <= EPSILON && delay < (ticks[rOut] ?? Infinity)) {
        ticks[rOut] = delay;
        yields[rOut] = outputs[rOut];
      }
    }
  }
  return info;
}

function getResourceGateWakeTicks(state, caps, rates, effRates = null) {
  let minTicks = Infinity;
  for (const resourceId in RESOURCE_GATE_WAITERS) {
    const list = RESOURCE_GATE_WAITERS[resourceId];
    const cur = state.resources?.[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    const r1 = rates?.[resourceId] ?? 0;
    const r2 = effRates ? (effRates[resourceId] ?? r1) : r1;
    const rate = effRates ? Math.max(r1, r2) : r1;
    if (rate <= EPSILON) continue;
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      if (cur + EPSILON >= entry.minAmount || entry.isUnlockedFn(state)) continue;
      if (Number.isFinite(cap) && entry.minAmount > cap + EPSILON) continue;
      const ticks = Math.max(
        1,
        Math.ceil((entry.minAmount - cur - EPSILON) / (rate / TICKS_PER_SECOND)),
      );
      if (ticks < minTicks) minTicks = ticks;
    }
  }
  return minTicks;
}

function getToggleableWakeTicks(state, caps, rates, baseRates, buildingProd, checkCapWake = false) {
  let minTicks = Infinity;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[id] ?? 0);
    const active = clamp(state.activeBuildings?.[id] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, id, { caps, baseRates, buildingProd })) continue;

    const consEntries = BUILDING_CONSUMPTION_ENTRIES[id];
    for (let j = 0; j < consEntries.length; j += 1) {
      const [resId, perUnit] = consEntries[j];
      if (perUnit <= 0) continue;
      const rate = rates[resId] ?? 0;
      if (rate < -EPSILON) {
        const ticks = Math.max(
          1,
          Math.floor(((state.resources?.[resId] ?? 0) + EPSILON) / (-rate / TICKS_PER_SECOND)),
        );
        if (ticks < minTicks) minTicks = ticks;
      }
    }

    if (checkCapWake) {
      const prodMap = buildingProd?.[id] ?? getBuildingProductionPerSecond(state, id);
      let hasPositive = false;
      let allFinite = true;
      let maxFill = 0;
      let anyRoom = false;
      for (const resId in prodMap) {
        if (prodMap[resId] <= 0) continue;
        hasPositive = true;
        if (hasActiveToggleableConsumer(state, resId, id)) {
          allFinite = false;
          break;
        }
        const cap = caps[resId];
        if (!Number.isFinite(cap)) {
          allFinite = false;
          break;
        }
        const cur = state.resources?.[resId] ?? 0;
        if (cur >= cap - EPSILON) continue;
        anyRoom = true;
        const rate = rates[resId] ?? 0;
        if (rate <= EPSILON) {
          maxFill = Infinity;
          break;
        }
        maxFill = Math.max(
          maxFill,
          Math.max(1, Math.ceil((cap - cur - EPSILON) / (rate / TICKS_PER_SECOND))),
        );
      }
      if (hasPositive && allFinite && anyRoom && Number.isFinite(maxFill) && maxFill < minTicks) {
        minTicks = maxFill;
      }
    }
  }
  return minTicks;
}

function getTicksUntilNextEvent(state, autoplay, derived) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state);
  const baseRates = derived?.baseRates ?? getBaseResourceRates(state, { multipliers });
  const buildingProd = derived?.buildingProd ?? null;
  const rates =
    derived?.rates ?? getResourceRates(state, { caps, multipliers, baseRates, buildingProd });

  let minTicks = Infinity;
  let wakeKind = 'none';
  const consider = (ticks, kind) => {
    if (ticks < minTicks) {
      minTicks = ticks;
      wakeKind = kind;
    }
  };

  if (state.technologies?.calendar === true && !hasActiveChallengeRule(state, 'permanentHarshWinter')) {
    consider(TICKS_PER_SEASON - (state.tick % TICKS_PER_SEASON), 'season');
  }
  if (isFestivalActive(state)) {
    consider((state.buffs?.festivalUntilTick ?? 0) - state.tick, 'festivalExpiry');
  }

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    const amount = state.resources?.[id] ?? 0;
    const rate = rates[id] ?? 0;
    if (amount > EPSILON && rate < -EPSILON) {
      consider(
        Math.max(1, Math.ceil((amount - EPSILON) / (-rate / TICKS_PER_SECOND))),
        'luxury',
      );
    }
  }

  if (derived?.allResourceGatesUnlocked !== true) {
    consider(getResourceGateWakeTicks(state, caps, rates), 'structural');
  }

  if (derived?.anyActiveToggleable !== false) {
    consider(
      getToggleableWakeTicks(state, caps, rates, baseRates, buildingProd, true),
      'structural',
    );
  }

  if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
    const techList = derived?.pendingAutoTechs ?? TECH_IDS;
    const prefiltered = derived?.pendingAutoTechs != null;
    for (let i = 0; i < techList.length; i += 1) {
      const id = techList[i];
      if (autoplay.technologies[id] !== true) continue;
      if (isTechResearched(state, id)) continue;
      if ((!prefiltered || RESOURCE_GATED_TECH_SET.has(id)) && !isTechUnlocked(state, id)) continue;
      consider(getTicksUntilCostUnderRateMap(state, getTechCost(state, id), caps, rates), 'structural');
    }
  }

  if (autoplay?.spaceMissions && typeof autoplay.spaceMissions === 'object') {
    const missionList = derived?.pendingAutoSpaceMissions ?? SPACE_MISSION_IDS;
    const prefiltered = derived?.pendingAutoSpaceMissions != null;
    for (let i = 0; i < missionList.length; i += 1) {
      const id = missionList[i];
      if (autoplay.spaceMissions[id] !== true) continue;
      if (isSpaceMissionCompleted(state, id)) continue;
      if (
        (!prefiltered || RESOURCE_GATED_SPACE_MISSION_SET.has(id)) &&
        !isSpaceMissionUnlocked(state, id)
      ) {
        continue;
      }
      consider(
        getTicksUntilCostUnderRateMap(state, getSpaceMissionCost(state, id), caps, rates),
        'structural',
      );
    }
  }

  if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
    const upgradeList = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
    const prefiltered = derived?.pendingAutoUpgrades != null;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const id = upgradeList[i];
      if (!prefiltered && autoplay.upgrades[id] !== true) continue;
      if (!prefiltered && isUpgradePurchased(state, id)) continue;
      if ((!prefiltered || RESOURCE_GATED_UPGRADE_SET.has(id)) && !isUpgradeUnlocked(state, id)) {
        continue;
      }
      consider(
        getTicksUntilCostEntriesUnderRateMap(
          state,
          UPGRADE_COST_ENTRIES[id],
          caps,
          rates,
          null,
          null,
          minTicks,
        ),
        'structural',
      );
    }
  }

  if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
    const docList = derived?.pendingAutoDoctrines ?? DOCTRINE_IDS;
    const prefiltered = derived?.pendingAutoDoctrines != null;
    for (let i = 0; i < docList.length; i += 1) {
      const id = docList[i];
      if (!prefiltered && autoplay.doctrines[id] !== true) continue;
      if (!prefiltered && isDoctrineAdopted(state, id)) continue;
      if ((!prefiltered || RESOURCE_GATED_DOCTRINE_SET.has(id)) && !isDoctrineUnlocked(state, id)) {
        continue;
      }
      consider(
        getTicksUntilCostEntriesUnderRateMap(
          state,
          DOCTRINE_COST_ENTRIES[id],
          caps,
          rates,
          null,
          null,
          minTicks,
        ),
        'structural',
      );
    }
  }

  if (autoplay?.diplomacy && typeof autoplay.diplomacy === 'object' && !isDiplomacyDisabled(state)) {
    const polList = derived?.pendingAutoPolities ?? POLITY_IDS;
    const prefiltered = derived?.pendingAutoPolities != null;
    for (let i = 0; i < polList.length; i += 1) {
      const id = polList[i];
      if (!prefiltered && autoplay.diplomacy[id] !== true) continue;
      if (!prefiltered && isPolityDiscovered(state, id)) continue;
      if ((!prefiltered || RESOURCE_GATED_POLITY_SET.has(id)) && !isPolityUnlocked(state, id)) {
        continue;
      }
      consider(
        getTicksUntilCostEntriesUnderRateMap(
          state,
          POLITY_DISCOVERY_COST_ENTRIES[id],
          caps,
          rates,
          null,
          null,
          minTicks,
        ),
        'structural',
      );
    }
  }

  if (
    autoplay?.buildings &&
    typeof autoplay.buildings === 'object'
  ) {
    const bList = derived?.enabledAutoBuildings ?? BUILDING_IDS;
    const prefiltered = derived?.enabledAutoBuildings != null;
    const costEntriesMap = derived?.buildingCostEntries ?? null;
    for (let i = 0; i < bList.length; i += 1) {
      const id = bList[i];
      if (!prefiltered && autoplay.buildings[id] !== true) continue;
      if (!prefiltered && isBuildingAtCapacity(state, id)) continue;
      if ((!prefiltered || RESOURCE_GATED_BUILDING_SET.has(id)) && !isBuildingUnlocked(state, id)) {
        continue;
      }
      const t = costEntriesMap?.[id]
        ? getTicksUntilCostEntriesUnderRateMap(
            state,
            costEntriesMap[id],
            caps,
            rates,
            null,
            null,
            minTicks,
          )
        : getTicksUntilCostUnderRateMap(
            state,
            derived?.buildingCosts?.[id] ?? getBuildingCost(id, state.buildings?.[id] ?? 0, state),
            caps,
            rates,
            null,
            null,
            minTicks,
          );
      if (
        t < minTicks &&
        !wouldBuildingMakeRateNegative(state, id, autoplay, derived) &&
        !wouldBuildingCauseBrownout(state, id, autoplay, derived)
      ) {
        consider(t, 'structural');
      }
    }
  }

  if (autoplay?.embassies && typeof autoplay.embassies === 'object' && !isDiplomacyDisabled(state)) {
    const embList = derived?.enabledAutoEmbassies ?? POLITY_IDS;
    const prefiltered = derived?.enabledAutoEmbassies != null;
    const embEntriesMap = derived?.embassyCostEntries ?? null;
    for (let i = 0; i < embList.length; i += 1) {
      const id = embList[i];
      if (!prefiltered && (autoplay.embassies[id] !== true || !isPolityDiscovered(state, id))) continue;
      const t = embEntriesMap?.[id]
        ? getTicksUntilCostEntriesUnderRateMap(
            state,
            embEntriesMap[id],
            caps,
            rates,
            null,
            null,
            minTicks,
          )
        : getTicksUntilCostUnderRateMap(
            state,
            derived?.embassyCosts?.[id] ??
              getEmbassyCost(id, Math.max(0, state.diplomacy?.polities?.[id]?.embassies ?? 0)),
            caps,
            rates,
            null,
            null,
            minTicks,
          );
      consider(t, 'structural');
    }
  }

  if (
    autoplay?.civic?.holdFestival === true &&
    derived?.hasAutoFestival !== false &&
    isFestivalUnlocked(state) &&
    !isFestivalActive(state)
  ) {
    const threshold =
      derived?.festivalThreshold ??
      getAutoplayFestivalThresholdCost(state, caps, derived?.unlockReserves, derived);
    consider(getTicksUntilCostUnderRateMap(state, threshold, caps, rates), 'repeatable');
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
      consider(
        deficit <= EPSILON ? 1 : Math.max(1, Math.ceil((deficit - EPSILON) / (faithRate / TICKS_PER_SECOND))),
        'repeatable',
      );
    }
  }

  if (autoplay?.trades && typeof autoplay.trades === 'object' && !isDiplomacyDisabled(state)) {
    const tList = derived?.enabledAutoTrades ?? AUTOPLAY_POLITY_IDS;
    if (tList.length > 0) {
      const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
      const tradeReserves = derived?.recipeReserves ?? reserves;
      const tradeYieldsCache = derived?.polityTradeYields ?? null;
      const tradeThresholdsCache = derived?.tradeThresholds ?? null;
      for (let i = 0; i < tList.length; i += 1) {
        const polityId = tList[i];
        if (autoplay.trades[polityId] !== true || !isPolityDiscovered(state, polityId)) continue;
        const yields = tradeYieldsCache?.[polityId] ?? getPolityTradeYields(state, polityId);
        if (!hasAutoplayTradeNeed(state, polityId, caps, reserves, yields)) {
          for (const resId in yields) {
            if (yields[resId] <= 0) continue;
            const resRate = rates[resId] ?? 0;
            if (resRate >= -EPSILON) continue;
            const cap = caps[resId] ?? Infinity;
            if (Number.isFinite(cap)) {
              consider(1, 'repeatable');
            } else if (RESOURCES[resId]?.luxury === true) {
              const cur = state.resources?.[resId] ?? 0;
              if (cur >= TRADE_LUXURY_AUTO_TARGET - EPSILON) {
                const decayTicks = Math.max(
                  1,
                  Math.ceil((cur - TRADE_LUXURY_AUTO_TARGET + EPSILON) / (-resRate / TICKS_PER_SECOND)),
                );
                consider(decayTicks, 'repeatable');
              }
            }
          }
          continue;
        }
        if (
          isInputReservedForHigherPriorityTrade(
            state,
            polityId,
            autoplay,
            caps,
            tradeReserves,
            derived,
          )
        ) {
          continue;
        }
        const threshold =
          tradeThresholdsCache?.[polityId] ??
          getAutoplayTradeThresholdCost(state, polityId, caps, tradeReserves, derived);
        consider(getTicksUntilCostUnderRateMap(state, threshold, caps, rates), 'repeatable');
      }
    }
  }

  if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
    const rList = derived?.enabledAutoRecipes ?? AUTOPLAY_RECIPE_IDS;
    if (rList.length > 0) {
      const reserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
      const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
      const recipeOutputsCache = derived?.recipeOutputs ?? null;
      const recipeThresholdsCache = derived?.recipeThresholds ?? null;
      for (let i = 0; i < rList.length; i += 1) {
        const recipeId = rList[i];
        if (autoplay.recipes[recipeId] !== true || !isRecipeUnlocked(state, recipeId)) continue;
        if (!hasRecipeOutputRoom(state, recipeId, { caps, craftMultiplier, recipeOutputs: recipeOutputsCache })) {
          const outputs =
            recipeOutputsCache?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier });
          for (const resId in outputs) {
            if (outputs[resId] > 0 && (rates[resId] ?? 0) < -EPSILON) {
              consider(1, 'repeatable');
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
        const threshold =
          recipeThresholdsCache?.[recipeId] ??
          getAutoplayRecipeThresholdCost(state, recipeId, caps, reserves, derived);
        consider(getTicksUntilCostUnderRateMap(state, threshold, caps, rates), 'repeatable');
      }
    }
  }

  if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
    const expList = derived?.enabledAutoExpeditions ?? EXPEDITION_IDS;
    const prefiltered = derived?.enabledAutoExpeditions != null;
    let expReserves = null;
    for (let i = 0; i < expList.length; i += 1) {
      const expId = expList[i];
      if (autoplay.expeditions[expId] !== true) continue;
      if ((!prefiltered || RESOURCE_GATED_EXPEDITION_SET.has(expId)) && !isExpeditionUnlocked(state, expId)) {
        continue;
      }
      const def = EXPEDITIONS[expId];
      if (!hasExpeditionOutputRoom(state, expId, { caps })) {
        for (const resId in def.yields) {
          if (def.yields[resId] > 0 && (rates[resId] ?? 0) < -EPSILON) {
            consider(1, 'repeatable');
          }
        }
        continue;
      }
      let costMap = def.cost;
      if (def.reserveSafe === true) {
        if (!expReserves) {
          const baseExpReserves =
            derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
          expReserves = derived?.recipeReserves ?? baseExpReserves;
        }
        costMap = getAutoplayExpeditionThresholdCost(state, expId, caps, expReserves, derived);
      }
      consider(getTicksUntilCostUnderRateMap(state, costMap, caps, rates), 'repeatable');
    }
  }

  return {
    ticks: Number.isFinite(minTicks) ? Math.max(1, minTicks) : Infinity,
    wakeKind,
  };
}

function advanceResourcesLinear(state, ticks, derived = null) {
  const resources = state.resources;
  if (derived?.activeRateEntries) {
    const entries = derived.activeRateEntries;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const resourceId = entry[0];
      const perTick = entry[1];
      const cap = entry[2];
      const before = resources[resourceId] ?? 0;
      if (
        (perTick > 0 && before === cap) ||
        (perTick < 0 && before === 0) ||
        (perTick === 0 && before >= 0 && before <= cap)
      ) {
        continue;
      }
      resources[resourceId] = roundResource(clamp(before + perTick * ticks, 0, cap));
    }
  } else {
    const caps = derived?.caps ?? getResourceCaps(state);
    const rates = derived?.rates ?? getResourceRates(state, { caps });
    for (const resourceId in rates) {
      const perSecond = rates[resourceId];
      const before = resources[resourceId] ?? 0;
      const cap = caps[resourceId] ?? Infinity;
      if (
        (perSecond > 0 && before === cap) ||
        (perSecond < 0 && before === 0) ||
        (perSecond === 0 && before >= 0 && before <= cap)
      ) {
        continue;
      }
      const perTick = perSecond / TICKS_PER_SECOND;
      resources[resourceId] = roundResource(clamp(before + perTick * ticks, 0, cap));
    }
  }
  state.tick += ticks;
}

/**
 * Compute smooth steady-state production/flow rates for macro-stepping,
 * replacing oscillating luxury zero-crossings with continuous duty-cycle averaging.
 */
function computeMacroFlowContext(
  state,
  autoplay,
  derived,
  { useMeanSeason = false, festivalActive = null, macroControl = null } = {},
) {
  const curFestActive = festivalActive ?? isFestivalActive(state);
  const curLuxuryMask = getActiveLuxuryMask(state);
  const seasonKey =
    !useMeanSeason &&
    state.technologies?.calendar === true &&
    !hasActiveChallengeRule(state, 'permanentHarshWinter')
      ? Math.floor(state.tick / TICKS_PER_SEASON)
      : -1;

  const slot = useMeanSeason ? 1 : 0;
  const cachedEntry = macroControl?.flowCache?.[slot] ?? null;
  if (
    cachedEntry &&
    cachedEntry.structureGen === macroControl.structureGen &&
    cachedEntry.festivalActive === curFestActive &&
    cachedEntry.seasonKey === seasonKey &&
    cachedEntry.luxuryMask === curLuxuryMask
  ) {
    return cachedEntry.bundle;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const energy = derived?.energy ?? getEnergyContext(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state, { energy });
  const population = derived?.population ?? getPopulation(state);
  const buildingProd = derived?.buildingProd ?? null;
  const jobMultipliers = derived?.jobMultipliers ?? getJobMultipliers(state);
  const buildingMoraleBonus = derived?.buildingMoraleBonus ?? getBuildingMoraleBonus(state);
  const doctrineMoraleBonus = derived?.doctrineMoraleBonus ?? getDoctrineMoraleBonus(state);
  const moralePenaltyReduction = derived?.moralePenaltyReduction ?? getMoralePenaltyReduction(state);
  const foodUpkeepReduction = derived?.foodUpkeepReduction ?? getFoodUpkeepReduction(state);
  const luxuryUpkeepReduction = derived?.luxuryUpkeepReduction ?? getLuxuryUpkeepReduction(state);

  // Seasonal & festival override for macro food / morale rates
  const foodSeasonalCur = derived?.seasonalFoodMultiplier ?? getSeasonalFoodContext(state).foodMultiplier;
  const foodSeasonalTarget = useMeanSeason ? getMeanSeasonalFoodMultiplier(state) : foodSeasonalCur;

  const enabledExpeditions = [];
  for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
    const id = EXPEDITION_IDS[i];
    if (
      autoplay?.expeditions?.[id] === true &&
      isExpeditionUnlocked(state, id) &&
      hasExpeditionOutputRoom(state, id, { caps })
    ) {
      enabledExpeditions.push(id);
    }
  }

  let macroState = state;
  const festChanged = curFestActive !== isFestivalActive(state);
  if (festChanged) {
    macroState = {
      ...state,
      buffs: { ...(state.buffs ?? {}), festivalUntilTick: curFestActive ? state.tick + 1000 : 0 },
    };
  }

  const luxuryReduction = population > 0 ? luxuryUpkeepReduction : 0;
  const luxuryUpkeepByLux = {};
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const def = LUXURY_RESOURCES[i];
    luxuryUpkeepByLux[def.id] =
      population > 0 && (def.upkeepPerSettlerPerSecond ?? 0) > 0
        ? roundResource(population * def.upkeepPerSettlerPerSecond * (1 - luxuryReduction))
        : 0;
  }

  const structDerived = {
    caps,
    energy,
    multipliers,
    population,
    buildingProd,
    seasonalFoodMultiplier: foodSeasonalCur,
    jobMultipliers,
    buildingMoraleBonus,
    doctrineMoraleBonus,
    moralePenaltyReduction,
    foodUpkeepReduction,
    luxuryUpkeepReduction,
    festivalActive: curFestActive,
  };

  const totalSettlerFoodUpkeep =
    population > 0 ? roundResource(population * getSettlerFoodUpkeepPerSecond(macroState, structDerived)) : 0;
  const adjustMeanSeasonalFood = (ratesObj) => {
    if (
      useMeanSeason &&
      Math.abs(foodSeasonalTarget - foodSeasonalCur) > EPSILON &&
      foodSeasonalCur > EPSILON
    ) {
      const grossFoodCur = (ratesObj.food ?? 0) + totalSettlerFoodUpkeep;
      const grossFoodMean = grossFoodCur * (foodSeasonalTarget / foodSeasonalCur);
      ratesObj.food = roundResource(grossFoodMean - totalSettlerFoodUpkeep);
    }
  };

  const baseCurrentRates =
    !festChanged && derived?.rates
      ? derived.rates
      : getResourceRates(macroState, structDerived);

  const luxuryGrossProdByLux = {};
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    const wasActive = (curLuxuryMask & (1 << i)) !== 0;
    const upkeep = wasActive ? (luxuryUpkeepByLux[id] ?? 0) : 0;
    luxuryGrossProdByLux[id] = Math.max(0, roundResource((baseCurrentRates[id] ?? 0) + upkeep));
  }

  const computeDutiesFromRates = (flowRates) => {
    const luxSupply = {};
    for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
      const id = LUXURY_RESOURCES[i].id;
      if ((luxuryGrossProdByLux[id] ?? 0) > EPSILON) {
        luxSupply[id] = luxuryGrossProdByLux[id];
      }
    }
    for (let i = 0; i < enabledExpeditions.length; i += 1) {
      const expId = enabledExpeditions[i];
      const def = EXPEDITIONS[expId];
      const yields = derived?.expeditionYields?.[expId] ?? getExpeditionYields(state, expId);
      let cadence = Infinity;
      for (const r in def.cost) {
        const c = def.cost[r];
        if (c <= 0) continue;
        const availRate = flowRates[r] ?? 0;
        if (availRate <= EPSILON) {
          cadence = 0;
          break;
        }
        cadence = Math.min(cadence, availRate / c);
      }
      if (cadence > EPSILON && Number.isFinite(cadence)) {
        for (const rOut in yields) {
          luxSupply[rOut] = (luxSupply[rOut] ?? 0) + yields[rOut] * cadence;
        }
      }
    }
    if (
      !isDiplomacyDisabled(state) &&
      autoplay?.trades?.riverlandAgrarians === true &&
      isPolityDiscovered(state, 'riverlandAgrarians')
    ) {
      const rDef = POLITIES.riverlandAgrarians;
      let cadence = Infinity;
      for (const r in rDef.tradeCost) {
        const c = rDef.tradeCost[r];
        if (c <= 0) continue;
        const availRate = flowRates[r] ?? 0;
        if (availRate <= EPSILON) {
          cadence = 0;
          break;
        }
        cadence = Math.min(cadence, availRate / c);
      }
      if (cadence > EPSILON && Number.isFinite(cadence)) {
        const yields = derived?.polityTradeYields?.riverlandAgrarians ?? getPolityTradeYields(state, 'riverlandAgrarians');
        if ((yields.spices ?? 0) > 0) {
          luxSupply.spices = (luxSupply.spices ?? 0) + yields.spices * cadence;
        }
      }
    }
    if (
      !isDiplomacyDisabled(state) &&
      autoplay?.trades?.caravanConfederacy === true &&
      isPolityDiscovered(state, 'caravanConfederacy')
    ) {
      const availIvory = Math.max(0, (luxSupply.ivory ?? 0) - (luxuryUpkeepByLux.ivory ?? 0));
      const ivoryCost = POLITIES.caravanConfederacy.tradeCost.ivory ?? 100;
      const cadence = ivoryCost > 0 ? availIvory / ivoryCost : 0;
      if (cadence > EPSILON) {
        const yields = derived?.polityTradeYields?.caravanConfederacy ?? getPolityTradeYields(state, 'caravanConfederacy');
        if ((yields.spices ?? 0) > 0) {
          luxSupply.spices = (luxSupply.spices ?? 0) + yields.spices * cadence;
        }
        if ((yields.silk ?? 0) > 0) {
          luxSupply.silk = (luxSupply.silk ?? 0) + yields.silk * cadence;
        }
      }
    }
    const nextDuties = {};
    for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
      const id = LUXURY_RESOURCES[i].id;
      const supply = luxSupply[id] ?? 0;
      const upkeep = luxuryUpkeepByLux[id] ?? 0;
      if (supply > EPSILON) {
        nextDuties[id] = upkeep > EPSILON ? clamp(supply / upkeep, 0, 1) : 1;
      } else {
        nextDuties[id] = (curLuxuryMask & (1 << i)) !== 0 ? 1 : 0;
      }
    }
    return nextDuties;
  };

  let dutyByLux = computeDutiesFromRates(baseCurrentRates);
  let dutiesMatchCurrent = true;
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    const curDuty = (curLuxuryMask & (1 << i)) !== 0 ? 1 : 0;
    if (Math.abs((dutyByLux[id] ?? 0) - curDuty) > EPSILON) {
      dutiesMatchCurrent = false;
      break;
    }
  }

  let rawFlowRates;
  if (dutiesMatchCurrent) {
    rawFlowRates = { ...baseCurrentRates };
    adjustMeanSeasonalFood(rawFlowRates);
  } else {
    const overpopPenalty = getOverpopulationMoralePenalty(macroState, structDerived);
    const baseMoraleNoLux =
      BASE_MORALE +
      buildingMoraleBonus +
      doctrineMoraleBonus +
      (curFestActive ? FESTIVAL_MORALE_BONUS : 0) -
      overpopPenalty;

    const computeRatesForDuties = (duties) => {
      let luxMoraleBonus = 0;
      for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
        const def = LUXURY_RESOURCES[i];
        luxMoraleBonus += (duties[def.id] ?? 0) * (def.moraleBonus ?? 0);
      }
      const effMorale = Math.max(MIN_MORALE, roundResource(baseMoraleNoLux + luxMoraleBonus));
      const out = getResourceRates(macroState, { ...structDerived, morale: effMorale });
      for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
        const id = LUXURY_RESOURCES[i].id;
        out[id] = roundResource(
          (luxuryGrossProdByLux[id] ?? 0) - (duties[id] ?? 0) * (luxuryUpkeepByLux[id] ?? 0),
        );
      }
      adjustMeanSeasonalFood(out);
      return out;
    };

    rawFlowRates = computeRatesForDuties(dutyByLux);
    if (enabledExpeditions.length > 0) {
      const nextDuties = computeDutiesFromRates(rawFlowRates);
      let dutiesChanged = false;
      for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
        const id = LUXURY_RESOURCES[i].id;
        if (Math.abs((nextDuties[id] ?? 0) - (dutyByLux[id] ?? 0)) > EPSILON) {
          dutiesChanged = true;
          break;
        }
      }
      if (dutiesChanged) {
        dutyByLux = nextDuties;
        rawFlowRates = computeRatesForDuties(dutyByLux);
      }
    }
  }

  // Flow rates for resource pool propagation (without luxury upkeep; luxury upkeep is settled after yields)
  const macroLinearRates = { ...rawFlowRates };
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    macroLinearRates[id] = luxuryGrossProdByLux[id] ?? 0;
  }

  // Propagate effective rates across enabled repeatable actions in topological order
  const effRates = { ...rawFlowRates };
  const baseReserves = derived?.reserves ?? getAutoplayRecipeInputReserves(state, caps, derived);
  const unlockReserves = derived?.unlockReserves ?? getAutoplayUnlockReserves(state, caps);
  const actionOrder = getOrderedRepeatableKeys(state, baseReserves);

  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const burstProducers = [];
  const recordBurstProducer = (outputs, getCostMap) => {
    for (const rOut in outputs) {
      if ((rawFlowRates[rOut] ?? 0) <= EPSILON) {
        burstProducers.push({ costMap: getCostMap(), outputs });
        return;
      }
    }
  };
  const propagateRecipeFlow = (recipeId) => {
    if (autoplay?.recipes?.[recipeId] !== true || !isRecipeUnlocked(state, recipeId)) return;
    const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
    const outputs =
      derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier });
    if (
      !hasRecipeOutputRoom(state, recipeId, {
        caps,
        craftMultiplier,
        recipeOutputs: derived?.recipeOutputs,
      })
    ) {
      return;
    }
    let craftsPerSec = Infinity;
    for (const rIn in inputs) {
      const c = inputs[rIn];
      if (c <= 0) continue;
      const rate = effRates[rIn] ?? 0;
      if (rate <= EPSILON) {
        craftsPerSec = 0;
        break;
      }
      craftsPerSec = Math.min(craftsPerSec, rate / c);
    }
    if (craftsPerSec > EPSILON && Number.isFinite(craftsPerSec)) {
      let allFiniteCapFull = true;
      for (const rOut in outputs) {
        const cap = caps[rOut] ?? Infinity;
        if (!Number.isFinite(cap)) {
          allFiniteCapFull = false;
          break;
        }
        if ((state.resources?.[rOut] ?? 0) < cap - EPSILON) {
          allFiniteCapFull = false;
          break;
        }
      }
      if (allFiniteCapFull) {
        return;
      }
      for (const rIn in inputs) {
        effRates[rIn] = (effRates[rIn] ?? 0) - inputs[rIn] * craftsPerSec;
      }
      for (const rOut in outputs) {
        effRates[rOut] = (effRates[rOut] ?? 0) + outputs[rOut] * craftsPerSec;
      }
      recordBurstProducer(
        outputs,
        () =>
          derived?.recipeThresholds?.[recipeId] ??
          getAutoplayRecipeThresholdCost(state, recipeId, caps, baseReserves, derived),
      );
    }
  };

  // Phase 1: Non-reserveSafe Expeditions (e.g. Send Hunters)
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
    if (!key.startsWith('E:')) continue;
    const expId = key.slice(2);
    const def = EXPEDITIONS[expId];
    if (def.reserveSafe === true) continue;
    if (autoplay?.expeditions?.[expId] !== true || !isExpeditionUnlocked(state, expId)) continue;
    if (!hasExpeditionOutputRoom(state, expId, { caps })) continue;
    const yields = derived?.expeditionYields?.[expId] ?? getExpeditionYields(state, expId);
    let launchesPerSec = Infinity;
    for (const rIn in def.cost) {
      const c = def.cost[rIn];
      if (c <= 0) continue;
      const rate = effRates[rIn] ?? 0;
      if (rate <= EPSILON) {
        launchesPerSec = 0;
        break;
      }
      launchesPerSec = Math.min(launchesPerSec, rate / c);
    }
    if (launchesPerSec > EPSILON && Number.isFinite(launchesPerSec)) {
      for (const rIn in def.cost) {
        effRates[rIn] = (effRates[rIn] ?? 0) - def.cost[rIn] * launchesPerSec;
      }
      for (const rOut in yields) {
        effRates[rOut] = (effRates[rOut] ?? 0) + yields[rOut] * launchesPerSec;
      }
      recordBurstProducer(yields, () => def.cost);
    }
  }

  // Phase 2: craftParchment (produces parchment without touching refineFood's food)
  propagateRecipeFlow('craftParchment');

  // Phase 3: Festivals (before refineFood drains food or craftManuscript drains parchment)
  if (autoplay?.civic?.holdFestival === true && isFestivalUnlocked(state)) {
    const festDurationSec = FESTIVAL_DURATION_TICKS / TICKS_PER_SECOND;
    const canSustainFestival = Object.entries(FESTIVAL_COST).every(
      ([r, c]) => (effRates[r] ?? 0) * festDurationSec >= c - EPSILON,
    );
    if (canSustainFestival) {
      for (const r in FESTIVAL_COST) {
        effRates[r] = (effRates[r] ?? 0) - FESTIVAL_COST[r] / festDurationSec;
      }
    }
  }

  // Phase 4: Remaining Trades & Recipes in topological order
  const preSteelPlateNeed =
    getPreSteelPlateCraftNeed(state, autoplay, {
      ...(derived ?? {}),
      caps,
      baseReserves,
      unlockReserves,
      craftMultiplier,
    }) > 0;
  if (preSteelPlateNeed) {
    propagateRecipeFlow('craftPlate');
  }
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
    if (key.startsWith('E:') || key === 'R:craftParchment') continue;
    if (preSteelPlateNeed && key === 'R:craftPlate') continue;

    if (key.startsWith('T:')) {
      if (isDiplomacyDisabled(state)) continue;
      const polityId = key.slice(2);
      if (autoplay?.trades?.[polityId] !== true || !isPolityDiscovered(state, polityId)) continue;
      const def = POLITIES[polityId];
      const yields = derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);
      if (!hasTradeOutputRoom(state, polityId, { caps, polityTradeYields: { [polityId]: yields } })) {
        continue;
      }
      if (!hasAutoplayTradeNeed(state, polityId, caps, baseReserves, yields)) {
        continue;
      }
      let tradesPerSec = Infinity;
      for (const rIn in def.tradeCost) {
        const c = def.tradeCost[rIn];
        if (c <= 0) continue;
        const rate = effRates[rIn] ?? 0;
        if (rate <= EPSILON) {
          tradesPerSec = 0;
          break;
        }
        tradesPerSec = Math.min(tradesPerSec, rate / c);
      }
      if (tradesPerSec > EPSILON && Number.isFinite(tradesPerSec)) {
        for (const rIn in def.tradeCost) {
          effRates[rIn] = (effRates[rIn] ?? 0) - def.tradeCost[rIn] * tradesPerSec;
        }
        for (const rOut in yields) {
          effRates[rOut] = (effRates[rOut] ?? 0) + yields[rOut] * tradesPerSec;
        }
        recordBurstProducer(
          yields,
          () =>
            derived?.tradeThresholds?.[polityId] ??
            getAutoplayTradeThresholdCost(state, polityId, caps, baseReserves, derived),
        );
      }
    } else {
      propagateRecipeFlow(key.slice(2));
    }
  }

  // Phase 5: Reserve-safe Expeditions (e.g. Sky Survey) from remaining surplus rates
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
    if (!key.startsWith('E:')) continue;
    const expId = key.slice(2);
    const def = EXPEDITIONS[expId];
    if (def.reserveSafe !== true) continue;
    if (autoplay?.expeditions?.[expId] !== true || !isExpeditionUnlocked(state, expId)) continue;
    if (!hasExpeditionOutputRoom(state, expId, { caps })) continue;
    const yields = derived?.expeditionYields?.[expId] ?? getExpeditionYields(state, expId);
    let launchesPerSec = Infinity;
    for (const rIn in def.cost) {
      const c = def.cost[rIn];
      if (c <= 0) continue;
      const rate = effRates[rIn] ?? 0;
      if (rate <= EPSILON) {
        launchesPerSec = 0;
        break;
      }
      launchesPerSec = Math.min(launchesPerSec, rate / c);
    }
    if (launchesPerSec > EPSILON && Number.isFinite(launchesPerSec)) {
      for (const rIn in def.cost) {
        effRates[rIn] = (effRates[rIn] ?? 0) - def.cost[rIn] * launchesPerSec;
      }
      for (const rOut in yields) {
        effRates[rOut] = (effRates[rOut] ?? 0) + yields[rOut] * launchesPerSec;
      }
      recordBurstProducer(
        yields,
        () =>
          derived?.expeditionThresholds?.[expId] ??
          getAutoplayExpeditionThresholdCost(state, expId, caps, baseReserves, derived),
      );
    }
  }

  const bundle = {
    caps,
    rawFlowRates,
    macroLinearRates,
    effRates,
    luxuryUpkeepByLux,
    dutyByLux,
    baseReserves,
    unlockReserves,
    actionOrder,
    burstProducers,
    useMeanSeason,
    festivalActive: curFestActive,
    meanSeasonalFoodMult: foodSeasonalTarget,
    totalSettlerFoodUpkeep,
  };
  if (macroControl) {
    if (!macroControl.flowCache) {
      macroControl.flowCache = [null, null];
    }
    macroControl.flowCache[slot] = {
      structureGen: macroControl.structureGen,
      festivalActive: curFestActive,
      seasonKey,
      luxuryMask: curLuxuryMask,
      bundle,
    };
  }

  return bundle;
}

function getMacroStepLimitTicks(state, autoplay, derived, macroFlow, maxTicks) {
  const { caps, rawFlowRates, effRates } = macroFlow;
  const firstBurstInfo = computeFirstBurstInfo(state, macroFlow);
  let limit = maxTicks;
  const capTicks = (t) => {
    if (t > 0 && t < limit) {
      limit = t;
    }
  };
  const checkCost = (cost) =>
    capTicks(
      getTicksUntilCostUnderRateMap(
        state,
        cost,
        caps,
        rawFlowRates,
        effRates,
        firstBurstInfo,
        limit,
      ),
    );
  const checkCostEntries = (entries) =>
    capTicks(
      getTicksUntilCostEntriesUnderRateMap(
        state,
        entries,
        caps,
        rawFlowRates,
        effRates,
        firstBurstInfo,
        limit,
      ),
    );

  // Festival expiry (if Festival won't be kept continuously active by macro step)
  if (isFestivalActive(state) && !macroFlow.festivalActive) {
    capTicks((state.buffs?.festivalUntilTick ?? 0) - state.tick);
  } else if (
    autoplay?.civic?.holdFestival === true &&
    isFestivalUnlocked(state) &&
    !isFestivalActive(state)
  ) {
    const festThresh =
      derived?.festivalThreshold ??
      getAutoplayFestivalThresholdCost(state, caps, macroFlow.unlockReserves, derived);
    checkCost(festThresh);
  }

  // Compendium / cap-bonus growth step so cap-locked techs/upgrades unlock cleanly
  const growingCapBonuses = [];
  if (!derived?.capBonusMaxed) {
    for (let i = 0; i < CAP_BONUS_RESOURCES.length; i += 1) {
      const entry = CAP_BONUS_RESOURCES[i];
      const rate = effRates[entry.id] ?? 0;
      if (rate <= EPSILON) continue;
      const targetCap = caps[entry.targetResource] ?? Infinity;
      const details = getResourceCapBonusDetails(state, entry.id);
      if (details.bonus < details.maxBonus - EPSILON) {
        growingCapBonuses.push({
          id: entry.id,
          targetResource: entry.targetResource,
          rate,
          curUnits: state.resources?.[entry.id] ?? 0,
          baseCapWithoutBonus: targetCap - details.bonus,
          maxBonus: details.maxBonus,
          perUnit: details.perUnit,
        });
      }
    }
  }
  const hasCapGrowth = growingCapBonuses.length > 0;
  const checkCapBlockedCost = (cost) => {
    for (const resId in cost) {
      if (!CAP_BONUS_TARGET_RESOURCE_SET.has(resId)) continue;
      const required = cost[resId];
      const curCap = caps[resId] ?? Infinity;
      if (Number.isFinite(curCap) && required > curCap + EPSILON) {
        for (let i = 0; i < growingCapBonuses.length; i += 1) {
          const g = growingCapBonuses[i];
          if (g.targetResource !== resId) continue;
          const neededBonus = required - g.baseCapWithoutBonus;
          if (neededBonus <= g.maxBonus + EPSILON) {
            const neededUnits = Math.ceil(neededBonus / g.perUnit);
            if (neededUnits > g.curUnits) {
              capTicks(Math.ceil((neededUnits - g.curUnits) / (g.rate / TICKS_PER_SECOND)));
            }
          }
        }
      }
    }
  };

  // Devotion tier & doctrine minDevotion milestones
  if (
    autoplay?.civic?.consecrateFaith === true &&
    isFaithUnlocked(state) &&
    (effRates.faith ?? 0) > EPSILON
  ) {
    const curDev = Math.max(0, state.faith?.devotion ?? 0);
    let nextMilestone = getDevotionTier(state).nextTier?.minDevotion ?? Infinity;
    for (let i = 0; i < DOCTRINE_ENTRIES.length; i += 1) {
      const [id, def] = DOCTRINE_ENTRIES[i];
      if (isDoctrineAdopted(state, id)) continue;
      const minDev = def.requires?.minDevotion ?? 0;
      if (minDev > curDev + EPSILON && minDev < nextMilestone) {
        nextMilestone = minDev;
      }
    }
    if (Number.isFinite(nextMilestone)) {
      const devMult = getDevotionConversionMultiplier(state);
      const faithCap = caps.faith ?? 0;
      const faithNeeded = Math.max(0, nextMilestone - curDev) / devMult;
      const netFaithDeficit = Math.max(faithCap, faithNeeded) - (state.resources?.faith ?? 0);
      if (netFaithDeficit > EPSILON) {
        capTicks(Math.ceil(netFaithDeficit / ((effRates.faith ?? 0) / TICKS_PER_SECOND)));
      }
    }
  }

  // Upcoming structural unlocks, techs, upgrades, doctrines, buildings
  if (derived?.allResourceGatesUnlocked !== true) {
    capTicks(getResourceGateWakeTicks(state, caps, rawFlowRates, effRates));
  }

  const prefilteredTechs = derived?.pendingAutoTechs != null;
  const prefilteredSpaceMissions = derived?.pendingAutoSpaceMissions != null;
  const prefilteredUpgrades = derived?.pendingAutoUpgrades != null;
  const prefilteredDoctrines = derived?.pendingAutoDoctrines != null;
  const prefilteredPolities = derived?.pendingAutoPolities != null;
  const prefilteredBuildings = derived?.enabledAutoBuildings != null;
  const prefilteredEmbassies = derived?.enabledAutoEmbassies != null;

  if (autoplay?.technologies) {
    const list = derived?.pendingAutoTechs ?? TECH_IDS;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        prefilteredTechs
          ? !RESOURCE_GATED_TECH_SET.has(id) || isTechUnlocked(state, id)
          : autoplay.technologies[id] === true && !isTechResearched(state, id) && isTechUnlocked(state, id)
      ) {
        const cost = getTechCost(state, id);
        if (hasCapGrowth) checkCapBlockedCost(cost);
        checkCost(cost);
      }
    }
  }
  if (autoplay?.spaceMissions) {
    const list = derived?.pendingAutoSpaceMissions ?? SPACE_MISSION_IDS;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        prefilteredSpaceMissions
          ? !RESOURCE_GATED_SPACE_MISSION_SET.has(id) || isSpaceMissionUnlocked(state, id)
          : autoplay.spaceMissions[id] === true &&
            !isSpaceMissionCompleted(state, id) &&
            isSpaceMissionUnlocked(state, id)
      ) {
        const cost = getSpaceMissionCost(state, id);
        if (hasCapGrowth) checkCapBlockedCost(cost);
        checkCost(cost);
      }
    }
  }
  if (autoplay?.upgrades) {
    const list = derived?.pendingAutoUpgrades ?? UPGRADE_IDS;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        prefilteredUpgrades
          ? !RESOURCE_GATED_UPGRADE_SET.has(id) || isUpgradeUnlocked(state, id)
          : autoplay.upgrades[id] === true && !isUpgradePurchased(state, id) && isUpgradeUnlocked(state, id)
      ) {
        if (hasCapGrowth) checkCapBlockedCost(UPGRADES[id].cost);
        checkCostEntries(UPGRADE_COST_ENTRIES[id]);
      }
    }
  }
  if (autoplay?.doctrines) {
    const list = derived?.pendingAutoDoctrines ?? DOCTRINE_IDS;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        prefilteredDoctrines
          ? isDoctrineUnlocked(state, id)
          : autoplay.doctrines[id] === true && !isDoctrineAdopted(state, id) && isDoctrineUnlocked(state, id)
      ) {
        checkCostEntries(DOCTRINE_COST_ENTRIES[id]);
      }
    }
  }
  if (autoplay?.diplomacy && !isDiplomacyDisabled(state)) {
    const list = derived?.pendingAutoPolities ?? POLITY_IDS;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        prefilteredPolities
          ? !RESOURCE_GATED_POLITY_SET.has(id) || isPolityUnlocked(state, id)
          : autoplay.diplomacy[id] === true && !isPolityDiscovered(state, id) && isPolityUnlocked(state, id)
      ) {
        if (hasCapGrowth) checkCapBlockedCost(POLITIES[id].discoveryCost);
        checkCostEntries(POLITY_DISCOVERY_COST_ENTRIES[id]);
      }
    }
  }
  if (autoplay?.buildings) {
    const list = derived?.enabledAutoBuildings ?? BUILDING_IDS;
    const costEntriesMap = derived?.buildingCostEntries ?? null;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        prefilteredBuildings
          ? RESOURCE_GATED_BUILDING_SET.has(id) && !isBuildingUnlocked(state, id)
          : autoplay.buildings[id] !== true || isBuildingAtCapacity(state, id) || !isBuildingUnlocked(state, id)
      ) {
        continue;
      }
      const cost =
        derived?.buildingCosts?.[id] ?? getBuildingCost(id, state.buildings?.[id] ?? 0, state);
      if (hasCapGrowth) checkCapBlockedCost(cost);
      const t = costEntriesMap?.[id]
        ? getTicksUntilCostEntriesUnderRateMap(
            state,
            costEntriesMap[id],
            caps,
            rawFlowRates,
            effRates,
            firstBurstInfo,
            limit,
          )
        : getTicksUntilCostUnderRateMap(
            state,
            cost,
            caps,
            rawFlowRates,
            effRates,
            firstBurstInfo,
            limit,
          );
      if (
        t > 0 &&
        t < limit &&
        !wouldBuildingMakeRateNegative(state, id, autoplay, derived) &&
        !wouldBuildingCauseBrownout(state, id, autoplay, derived)
      ) {
        limit = t;
      }
    }
  }
  if (autoplay?.embassies && !isDiplomacyDisabled(state)) {
    const list = derived?.enabledAutoEmbassies ?? POLITY_IDS;
    const embEntriesMap = derived?.embassyCostEntries ?? null;
    for (let i = 0; i < list.length; i += 1) {
      const id = list[i];
      if (
        !prefilteredEmbassies &&
        (autoplay.embassies[id] !== true || !isPolityDiscovered(state, id))
      ) {
        continue;
      }
      const embassies = Math.max(0, state.diplomacy?.polities?.[id]?.embassies ?? 0);
      const cost = derived?.embassyCosts?.[id] ?? getEmbassyCost(id, embassies);
      if (hasCapGrowth) checkCapBlockedCost(cost);
      if (embEntriesMap?.[id]) {
        checkCostEntries(embEntriesMap[id]);
      } else {
        checkCost(cost);
      }
    }
  }

  return limit;
}

function applyMacroStep(state, dt, macroFlow, summary, autoplay, derived) {
  if (dt <= 0) return false;
  const dtSec = dt / TICKS_PER_SECOND;
  const { caps, macroLinearRates, luxuryUpkeepByLux, actionOrder } = macroFlow;

  // Build unclamped flow pool over dtSec
  const pool = {};
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    pool[r] = Math.max(0, (state.resources?.[r] ?? 0) + (macroLinearRates[r] ?? 0) * dtSec);
  }

  // Build recipe drain check so refineFood only overflows wood if craftBeam can actually consume it
  const isWoodDrainedByBeam =
    autoplay?.recipes?.craftBeam === true && isRecipeUnlocked(state, 'craftBeam');
  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const festivalThreshold =
    derived?.festivalThreshold ??
    getAutoplayFestivalThresholdCost(state, caps, macroFlow.unlockReserves, derived);
  const recipeReserves =
    derived?.reserves ??
    applyPendingFestivalReserve(state, autoplay, caps, macroFlow.baseReserves, festivalThreshold);

  let capBonusCrafted = false;
  let devotionStructural = false;

  // 2. Non-reserveSafe Expeditions first, then hunt luxury upkeep, then Trades & Recipes in topological order, then trade luxury upkeep, then reserveSafe Expeditions
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
    if (!key.startsWith('E:')) continue;
    const expId = key.slice(2);
    const def = EXPEDITIONS[expId];
    if (def.reserveSafe === true) continue;
    if (autoplay?.expeditions?.[expId] !== true || !isExpeditionUnlocked(state, expId)) continue;
    if (!hasExpeditionOutputRoom(state, expId, { caps })) continue;
    let k = Infinity;
    for (const rIn in def.cost) {
      const c = def.cost[rIn];
      if (c > 0) k = Math.min(k, Math.floor((pool[rIn] + EPSILON) / c));
    }
    if (k > 0 && Number.isFinite(k)) {
      const yields = derived?.expeditionYields?.[expId] ?? getExpeditionYields(state, expId);
      for (const rIn in def.cost) {
        pool[rIn] = Math.max(0, pool[rIn] - k * def.cost[rIn]);
      }
      for (const rOut in yields) {
        pool[rOut] += k * yields[rOut];
      }
      summary.expeditions[expId] = (summary.expeditions[expId] ?? 0) + k;
    }
  }

  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const id = LUXURY_RESOURCES[i].id;
    if (id === 'spices' || id === 'silk') continue;
    const upkeep = luxuryUpkeepByLux[id] ?? 0;
    if (upkeep > EPSILON) {
      pool[id] = Math.max(0, pool[id] - upkeep * dtSec);
    }
  }

  // Helper to apply a single recipe batch safely within macro step
  const applyMacroRecipe = (recipeId) => {
    if (autoplay?.recipes?.[recipeId] !== true || !isRecipeUnlocked(state, recipeId)) return;
    const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
    const outputs =
      derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, { craftMultiplier });

    const inCraftedDemand = isCraftedRecipeInConsumerDemand(
      state,
      recipeId,
      macroFlow.baseReserves,
    );
    const inUnlockDemand = isRecipeInUnlockDemand(state, recipeId, macroFlow.unlockReserves);
    const maxForReserves = (resMap, luxuryFloor = false) => {
      let count = Infinity;
      for (const rIn in inputs) {
        const unitCost = inputs[rIn];
        if (unitCost <= 0) continue;
        const cap = caps[rIn] ?? Infinity;
        const rawReserve = resMap?.[rIn] ?? 0;
        const reserve =
          luxuryFloor && RESOURCES[rIn]?.luxury === true ? Math.max(1, rawReserve) : rawReserve;
        const effReserve = computeEffectiveReserve(cap, reserve, unitCost);
        count = Math.min(count, Math.floor((pool[rIn] - effReserve + EPSILON) / unitCost));
      }
      return Number.isFinite(count) ? Math.max(0, count) : 0;
    };

    let k = 0;
    if (inCraftedDemand || inUnlockDemand) {
      let demandNeeded = 0;
      for (const rOut in outputs) {
        const needed = Math.max(
          inCraftedDemand ? (macroFlow.baseReserves[rOut] ?? 0) : 0,
          inUnlockDemand ? (macroFlow.unlockReserves[rOut] ?? 0) : 0,
        );
        const unitOut = outputs[rOut] ?? 0;
        if (needed > pool[rOut] + EPSILON && unitOut > EPSILON) {
          demandNeeded = Math.max(
            demandNeeded,
            Math.ceil((needed - pool[rOut] - EPSILON) / unitOut),
          );
        }
      }
      const kDemand = Math.min(maxForReserves(macroFlow.unlockReserves, inUnlockDemand), demandNeeded);
      if (kDemand > 0) {
        for (const rIn in inputs) pool[rIn] = Math.max(0, pool[rIn] - kDemand * inputs[rIn]);
        for (const rOut in outputs) pool[rOut] += kDemand * outputs[rOut];
        k += kDemand;
      }
    }

    let kSurplus = maxForReserves(recipeReserves);
    if (kSurplus > 0) {
      let allFinite = true;
      let maxRoomCrafts = 0;
      for (const rOut in outputs) {
        const unitOut = outputs[rOut] ?? 0;
        if (unitOut <= 0) continue;
        const cap = caps[rOut] ?? Infinity;
        if (!Number.isFinite(cap) || (rOut === 'wood' && isWoodDrainedByBeam)) {
          allFinite = false;
          break;
        }
        maxRoomCrafts = Math.max(
          maxRoomCrafts,
          Math.max(0, Math.ceil((cap - pool[rOut] - EPSILON) / unitOut)),
        );
      }
      if (allFinite) {
        kSurplus = Math.min(kSurplus, maxRoomCrafts);
      }
      if (kSurplus > 0) {
        for (const rIn in inputs) pool[rIn] = Math.max(0, pool[rIn] - kSurplus * inputs[rIn]);
        for (const rOut in outputs) pool[rOut] += kSurplus * outputs[rOut];
        k += kSurplus;
      }
    }

    if (k > 0) {
      summary.recipes[recipeId] = (summary.recipes[recipeId] ?? 0) + k;
      if (CAP_BONUS_RECIPE_IDS.has(recipeId) && !derived?.capBonusMaxed) {
        capBonusCrafted = true;
      }
    }
  };

  // Phase 3: craftParchment before Festivals & refineFood
  applyMacroRecipe('craftParchment');

  // Phase 4: Festivals before refineFood drains food or craftManuscript drains parchment
  if (autoplay?.civic?.holdFestival === true && isFestivalUnlocked(state)) {
    const nextStartTick = Math.max(state.tick, state.buffs?.festivalUntilTick ?? 0);
    if (nextStartTick < state.tick + dt) {
      const possibleByTime =
        1 + Math.floor((state.tick + dt - 1 - nextStartTick) / FESTIVAL_DURATION_TICKS);
      let affordable = possibleByTime;
      for (const r in FESTIVAL_COST) {
        const reserve =
          (macroFlow.unlockReserves[r] ?? 0) + (r === 'food' ? FESTIVAL_FOOD_SAFETY_RESERVE : 0);
        const cap = caps[r] ?? Infinity;
        const unitCost = FESTIVAL_COST[r];
        const effectiveAvail =
          unitCost + reserve <= cap + EPSILON
            ? pool[r] - reserve
            : Math.max(0, pool[r] - Math.max(0, cap - unitCost));
        affordable = Math.min(affordable, Math.floor((effectiveAvail + EPSILON) / unitCost));
      }
      if (affordable > 0) {
        for (const r in FESTIVAL_COST) {
          pool[r] = Math.max(0, pool[r] - affordable * FESTIVAL_COST[r]);
        }
        const lastStart = nextStartTick + (affordable - 1) * FESTIVAL_DURATION_TICKS;
        state.buffs = {
          ...(state.buffs ?? {}),
          festivalUntilTick: lastStart + FESTIVAL_DURATION_TICKS,
        };
        summary.festivals += affordable;
      }
    }
  }

  // Phase 5: Remaining Trades & Recipes in topological order
  // Satisfy craftPlate unlock demand before craftSteel drains iron when steel unlock reserves are met
  if (
    autoplay?.recipes?.craftPlate === true &&
    isRecipeUnlocked(state, 'craftPlate') &&
    (pool.steel ?? 0) + EPSILON >= (macroFlow.unlockReserves?.steel ?? 0)
  ) {
    let plateTarget = macroFlow.unlockReserves?.plate ?? 0;
    if (autoplay?.recipes?.craftMegalith === true && isRecipeUnlocked(state, 'craftMegalith')) {
      const megaUnlockNeed = macroFlow.unlockReserves?.megalith ?? 0;
      const curMega = pool.megalith ?? 0;
      if (megaUnlockNeed > curMega + EPSILON) {
        const megaInputs =
          derived?.recipeInputs?.craftMegalith ?? getRecipeInputs(state, 'craftMegalith');
        const megaOutputs =
          derived?.recipeOutputs?.craftMegalith ??
          getRecipeOutputs(state, 'craftMegalith', { craftMultiplier });
        const unitMegaOut = megaOutputs.megalith ?? 1;
        const megaCraftsNeeded = Math.ceil((megaUnlockNeed - curMega - EPSILON) / unitMegaOut);
        plateTarget = Math.max(
          plateTarget,
          (macroFlow.unlockReserves?.plate ?? 0) + megaCraftsNeeded * (megaInputs.plate ?? 0),
        );
      }
    }
    if (plateTarget > (pool.plate ?? 0) + EPSILON) {
      const plateInputs = derived?.recipeInputs?.craftPlate ?? getRecipeInputs(state, 'craftPlate');
      const plateOutputs =
        derived?.recipeOutputs?.craftPlate ??
        getRecipeOutputs(state, 'craftPlate', { craftMultiplier });
      const unitPlateOut = plateOutputs.plate ?? 1;
      const neededPlates = Math.ceil((plateTarget - (pool.plate ?? 0) - EPSILON) / unitPlateOut);
      let maxSafePlate = neededPlates;
      for (const rIn in plateInputs) {
        const unitCost = plateInputs[rIn];
        if (unitCost <= 0) continue;
        const cap = caps[rIn] ?? Infinity;
        const rawReserve = macroFlow.unlockReserves?.[rIn] ?? 0;
        const reserve = RESOURCES[rIn]?.luxury === true ? Math.max(1, rawReserve) : rawReserve;
        const effReserve = computeEffectiveReserve(cap, reserve, unitCost);
        maxSafePlate = Math.min(
          maxSafePlate,
          Math.floor((pool[rIn] - effReserve + EPSILON) / unitCost),
        );
      }
      if (maxSafePlate > 0 && Number.isFinite(maxSafePlate)) {
        for (const rIn in plateInputs) {
          pool[rIn] = Math.max(0, pool[rIn] - maxSafePlate * plateInputs[rIn]);
        }
        for (const rOut in plateOutputs) {
          pool[rOut] += maxSafePlate * plateOutputs[rOut];
        }
        summary.recipes.craftPlate = (summary.recipes.craftPlate ?? 0) + maxSafePlate;
      }
    }
  }

  const applyMacroTrade = (polityId) => {
    if (
      isDiplomacyDisabled(state) ||
      autoplay?.trades?.[polityId] !== true ||
      !isPolityDiscovered(state, polityId)
    ) {
      return;
    }
    const def = POLITIES[polityId];
    const yields =
      derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);

    let maxForTradeReserves = Infinity;
    for (const rIn in def.tradeCost) {
      const unitCost = def.tradeCost[rIn];
      if (unitCost <= 0) continue;
      const cap = caps[rIn] ?? Infinity;
      const extraSafety = rIn === 'food' ? FESTIVAL_FOOD_SAFETY_RESERVE : 0;
      const reserve = (recipeReserves?.[rIn] ?? 0) + extraSafety;
      const effReserve = computeEffectiveReserve(cap, reserve, unitCost);
      maxForTradeReserves = Math.min(
        maxForTradeReserves,
        Math.floor((pool[rIn] - effReserve + EPSILON) / unitCost),
      );
    }
    let k = Number.isFinite(maxForTradeReserves) ? Math.max(0, maxForTradeReserves) : 0;
    if (k <= 0) return;

    let maxNeed = 0;
    for (const rOut in yields) {
      const unitOut = yields[rOut] ?? 0;
      if (unitOut <= 0) continue;
      const cap = caps[rOut] ?? Infinity;
      if (Number.isFinite(cap)) {
        if (pool[rOut] < cap - EPSILON) {
          maxNeed = Math.max(maxNeed, Math.ceil((cap - pool[rOut] - EPSILON) / unitOut));
        }
      } else if (RESOURCES[rOut]?.luxury === true) {
        const target = TRADE_LUXURY_AUTO_TARGET + (luxuryUpkeepByLux[rOut] ?? 0) * dtSec;
        if (pool[rOut] < target - EPSILON) {
          maxNeed = Math.max(maxNeed, Math.ceil((target - pool[rOut] - EPSILON) / unitOut));
        }
      } else if ((macroFlow.baseReserves?.[rOut] ?? 0) > pool[rOut] + EPSILON) {
        maxNeed = Math.max(
          maxNeed,
          Math.ceil(((macroFlow.baseReserves?.[rOut] ?? 0) - pool[rOut] - EPSILON) / unitOut),
        );
      }
    }
    k = Math.min(k, maxNeed);
    if (k > 0) {
      for (const rIn in def.tradeCost) {
        pool[rIn] = Math.max(0, pool[rIn] - k * def.tradeCost[rIn]);
      }
      for (const rOut in yields) {
        pool[rOut] += k * yields[rOut];
      }
      if (!state.diplomacy) state.diplomacy = { polities: {} };
      if (!state.diplomacy.polities) state.diplomacy.polities = {};
      if (!state.diplomacy.polities[polityId]) {
        state.diplomacy.polities[polityId] = { discovered: true, embassies: 0, trades: 0 };
      }
      state.diplomacy.polities[polityId].trades =
        (state.diplomacy.polities[polityId].trades ?? 0) + k;
      summary.trades[polityId] = (summary.trades[polityId] ?? 0) + k;
    }
  };

  for (let i = 0; i < AUTOPLAY_POLITY_IDS.length; i += 1) {
    applyMacroTrade(AUTOPLAY_POLITY_IDS[i]);
  }

  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
    if (key.startsWith('E:') || key === 'R:craftParchment') continue;

    if (key.startsWith('T:')) {
      applyMacroTrade(key.slice(2));
      continue;
    }

    applyMacroRecipe(key.slice(2));
  }

  // Reserve-safe Expeditions (e.g. Sky Survey) after Trades & Recipes so Science reserves are honored
  for (let i = 0; i < actionOrder.length; i += 1) {
    const key = actionOrder[i];
    if (!key.startsWith('E:')) continue;
    const expId = key.slice(2);
    const def = EXPEDITIONS[expId];
    if (def.reserveSafe !== true) continue;
    if (autoplay?.expeditions?.[expId] !== true || !isExpeditionUnlocked(state, expId)) continue;
    if (!hasExpeditionOutputRoom(state, expId, { caps })) continue;
    let k = Infinity;
    for (const rIn in def.cost) {
      const unitCost = def.cost[rIn];
      if (unitCost <= 0) continue;
      const cap = caps[rIn] ?? Infinity;
      const reserve = recipeReserves?.[rIn] ?? 0;
      const effReserve = computeEffectiveReserve(cap, reserve, unitCost);
      k = Math.min(k, Math.floor((pool[rIn] - effReserve + EPSILON) / unitCost));
    }
    if (k > 0 && Number.isFinite(k)) {
      const yields = derived?.expeditionYields?.[expId] ?? getExpeditionYields(state, expId);
      for (const rIn in def.cost) {
        pool[rIn] = Math.max(0, pool[rIn] - k * def.cost[rIn]);
      }
      for (const rOut in yields) {
        pool[rOut] += k * yields[rOut];
      }
      summary.expeditions[expId] = (summary.expeditions[expId] ?? 0) + k;
    }
  }

  for (const id of ['spices', 'silk']) {
    const upkeep = luxuryUpkeepByLux[id] ?? 0;
    if (upkeep > EPSILON) {
      const startup = macroFlow.startupInfo?.startupTicksByResource?.[id];
      const activeSec =
        (state.resources?.[id] ?? 0) <= EPSILON &&
        Number.isFinite(startup) &&
        startup > 0 &&
        startup < dt
          ? (dt - startup) / TICKS_PER_SECOND
          : dtSec;
      pool[id] = Math.max(0, pool[id] - upkeep * activeSec);
    }
  }

  // 3. Faith Consecration into Devotion in batches of full Faith cap
  if (autoplay?.civic?.consecrateFaith === true && isFaithUnlocked(state)) {
    const faithCap = caps.faith ?? 0;
    if (Number.isFinite(faithCap) && faithCap > 0 && pool.faith >= faithCap - EPSILON) {
      const k = Math.floor((pool.faith + EPSILON) / faithCap);
      if (k > 0) {
        const prevDevotion = state.faith?.devotion ?? 0;
        const prevTier = getDevotionTier(state).tier;
        const spent = roundResource(k * faithCap);
        const mult = getDevotionConversionMultiplier(state);
        const gained = roundResource(spent * mult);
        const nextDevotion = roundResource(prevDevotion + gained);
        pool.faith = roundResource(Math.max(0, pool.faith - spent));
        state.faith = {
          devotion: nextDevotion,
          tenets: state.faith?.tenets ?? {},
        };
        summary.consecrations += k;
        summary.devotionGained = roundResource((summary.devotionGained ?? 0) + gained);
        if (getDevotionTier(state).tier > prevTier) {
          devotionStructural = true;
        } else {
          for (let i = 0; i < DOCTRINE_ENTRIES.length; i += 1) {
            const minDev = DOCTRINE_ENTRIES[i][1].requires?.minDevotion ?? 0;
            if (prevDevotion + EPSILON < minDev && nextDevotion + EPSILON >= minDev) {
              devotionStructural = true;
              break;
            }
          }
        }
      }
    }
  }

  // Clamp resources into state (refresh compendium caps if crafted)
  let finalCaps = caps;
  if (capBonusCrafted) {
    for (let i = 0; i < CAP_BONUS_RESOURCES.length; i += 1) {
      const id = CAP_BONUS_RESOURCES[i].id;
      state.resources[id] = roundResource(Math.max(0, pool[id]));
    }
    finalCaps = getResourceCaps(state);
  }
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const r = RESOURCE_IDS[i];
    const cap = finalCaps[r] ?? Infinity;
    state.resources[r] = roundResource(clamp(pool[r], 0, cap));
  }
  state.tick += dt;
  if (devotionStructural) {
    syncStructuralMeta(state);
  }
  return { capBonusCrafted, devotionStructural };
}

function getSpanMeanSeasonalFoodMultiplier(state, startTick, dt) {
  if (state?.technologies?.calendar !== true || dt <= 0) return 1;
  const mitigation = getSeasonalPenaltyMitigation(state);
  const fullCycles = Math.floor(dt / WEATHER_CYCLE_TICKS);
  let weightedSum =
    fullCycles > 0 ? fullCycles * WEATHER_CYCLE_TICKS * getMeanSeasonalFoodMultiplier(state) : 0;
  let cursor = startTick + fullCycles * WEATHER_CYCLE_TICKS;
  const endTick = startTick + dt;
  while (cursor < endTick) {
    const seasonIdx = Math.floor(cursor / TICKS_PER_SEASON);
    const nextBoundary = Math.min(endTick, (seasonIdx + 1) * TICKS_PER_SEASON);
    const span = nextBoundary - cursor;
    const season = SEASONS[seasonIdx % SEASONS.length];
    const weather = WEATHER_STATES[WEATHER_CYCLE[seasonIdx % WEATHER_CYCLE.length]];
    const rawDelta = season.foodModifier + weather.foodModifier;
    const effectiveDelta = rawDelta < 0 ? rawDelta * (1 - mitigation) : rawDelta;
    const mult = roundResource(Math.max(0.1, 1 + effectiveDelta));
    weightedSum += span * mult;
    cursor = nextBoundary;
  }
  return weightedSum / dt;
}

function canSpanSeasonsSafely(state, derived, autoplay) {
  if (state?.technologies?.calendar !== true) return false;
  if (isFestivalActive(state) && autoplay?.civic?.holdFestival !== true) return false;
  const minMult = getMinSeasonalFoodMultiplier(state);
  const curMult = derived?.seasonalFoodMultiplier ?? getSeasonalFoodContext(state).foodMultiplier;
  if (curMult <= EPSILON) return false;
  const totalFoodUpkeep =
    (derived?.population ?? getPopulation(state)) * getSettlerFoodUpkeepPerSecond(state, derived);
  const grossFoodCur = (derived?.baseRates?.food ?? 0) + totalFoodUpkeep;
  const minFoodRate = grossFoodCur * (minMult / curMult) - totalFoodUpkeep;
  return minFoodRate >= EPSILON;
}

function tryMacroJump(next, autoplay, derived, remainingTicks, summary, stepCache, macroControl) {
  const calendarOn =
    next.technologies?.calendar === true && !hasActiveChallengeRule(next, 'permanentHarshWinter');
  const remSeason = calendarOn ? TICKS_PER_SEASON - (next.tick % TICKS_PER_SEASON) : remainingTicks;
  const capBound = calendarOn
    ? isFestivalActive(next)
      ? Math.min(remSeason, Math.max(1, (next.buffs?.festivalUntilTick ?? 0) - next.tick))
      : remSeason
    : remainingTicks;
  const minStep =
    macroControl.macroBackoff > 0
      ? Math.min(remainingTicks, Math.floor(16 * 4 ** Math.min(13, macroControl.macroBackoff - 1)))
      : 2;

  const adjustFlowForSpan = (flow, dt) => {
    if (dt % WEATHER_CYCLE_TICKS === 0 || (flow.meanSeasonalFoodMult ?? 1) <= EPSILON) {
      return flow;
    }
    const spanMult = getSpanMeanSeasonalFoodMultiplier(next, next.tick, dt);
    if (Math.abs(spanMult - flow.meanSeasonalFoodMult) <= EPSILON) {
      return flow;
    }
    const totalUpkeep = flow.totalSettlerFoodUpkeep ?? 0;
    const grossMean = (flow.macroLinearRates?.food ?? 0) + totalUpkeep;
    return {
      ...flow,
      macroLinearRates: {
        ...flow.macroLinearRates,
        food: roundResource(grossMean * (spanMult / flow.meanSeasonalFoodMult) - totalUpkeep),
      },
    };
  };

  let activeFlow;
  let dt;
  const safeMultiSeason = calendarOn && canSpanSeasonsSafely(next, derived, autoplay);

  if (safeMultiSeason) {
    const superFlow = computeMacroFlowContext(next, autoplay, derived, {
      useMeanSeason: true,
      festivalActive: isFestivalActive(next) || autoplay?.civic?.holdFestival === true,
      macroControl,
    });
    const rawSuperDt = getMacroStepLimitTicks(next, autoplay, derived, superFlow, remainingTicks);
    const superDt = Math.max(rawSuperDt, minStep);
    if (superDt >= WEATHER_CYCLE_TICKS) {
      macroControl.sawSuperJump = true;
    }
    macroControl.preferMeanSeason = true;
    dt = Math.min(remainingTicks, superDt);
    activeFlow = adjustFlowForSpan(superFlow, dt);
  } else if (calendarOn && remainingTicks >= WEATHER_CYCLE_TICKS && macroControl.preferMeanSeason) {
    const superFlow = computeMacroFlowContext(next, autoplay, derived, {
      useMeanSeason: true,
      festivalActive: isFestivalActive(next) || autoplay?.civic?.holdFestival === true,
      macroControl,
    });
    const rawSuperDt = getMacroStepLimitTicks(next, autoplay, derived, superFlow, remainingTicks);
    const superDt = macroControl.macroBackoff >= 3 ? Math.max(rawSuperDt, minStep) : rawSuperDt;
    if (superDt >= WEATHER_CYCLE_TICKS) {
      macroControl.sawSuperJump = true;
      activeFlow = superFlow;
      dt = Math.min(
        remainingTicks,
        Math.floor(superDt / WEATHER_CYCLE_TICKS) * WEATHER_CYCLE_TICKS,
      );
    } else {
      macroControl.preferMeanSeason = false;
      activeFlow = computeMacroFlowContext(next, autoplay, derived, {
        useMeanSeason: false,
        macroControl,
      });
      const singleDt = getMacroStepLimitTicks(
        next,
        autoplay,
        derived,
        activeFlow,
        Math.min(remainingTicks, capBound),
      );
      dt = Math.min(capBound, remainingTicks, Math.max(singleDt, minStep));
    }
  } else {
    activeFlow = computeMacroFlowContext(next, autoplay, derived, {
      useMeanSeason: false,
      macroControl,
    });
    const limit = calendarOn ? Math.min(remainingTicks, capBound) : remainingTicks;
    const rawDt = getMacroStepLimitTicks(next, autoplay, derived, activeFlow, limit);
    const candidateDt = Math.max(rawDt, minStep);
    if (
      calendarOn &&
      remainingTicks >= WEATHER_CYCLE_TICKS &&
      ((rawDt >= capBound && macroControl.macroBackoff >= 2) ||
        candidateDt >= WEATHER_CYCLE_TICKS)
    ) {
      const superFlow = computeMacroFlowContext(next, autoplay, derived, {
        useMeanSeason: true,
        festivalActive: isFestivalActive(next) || autoplay?.civic?.holdFestival === true,
        macroControl,
      });
      const rawSuperDt = getMacroStepLimitTicks(next, autoplay, derived, superFlow, remainingTicks);
      const superDt = Math.max(rawSuperDt, minStep);
      if (superDt >= WEATHER_CYCLE_TICKS) {
        macroControl.preferMeanSeason = true;
        macroControl.sawSuperJump = true;
        activeFlow = superFlow;
        dt = Math.min(
          remainingTicks,
          Math.floor(superDt / WEATHER_CYCLE_TICKS) * WEATHER_CYCLE_TICKS,
        );
      } else {
        dt = Math.min(capBound, remainingTicks, candidateDt);
      }
    } else {
      dt = Math.min(capBound, remainingTicks, candidateDt);
    }
  }

  if (dt <= 1) {
    return 0;
  }
  const res = applyMacroStep(next, dt, activeFlow, summary, autoplay, derived);
  macroControl.macroBackoff += 1;
  if (res.devotionStructural) {
    stepCache.markStructural();
    macroControl.structureGen += 1;
    macroControl.flowCache = null;
  } else if (res.capBonusCrafted && !derived?.capBonusMaxed) {
    stepCache.refreshCaps(next);
    macroControl.structureGen += 1;
    macroControl.flowCache = null;
  }
  return dt;
}

/**
 * Fast-forward `state` by `totalTicks` deterministically with automated actions,
 * combining exact single-tick/linear event jumping with smooth flow-through macro-steps.
 */
export function fastForward(state, totalTicks, autoplay = null) {
  const summary = createEmptyFastForwardSummary();
  if (!Number.isInteger(totalTicks) || totalTicks <= 0) {
    return { state, ticksSimulated: 0, summary };
  }

  const next = cloneState(state);
  const effAutoplay = isAutoplayDisabled(next) ? null : autoplay;
  const stepCache = createStepCache(effAutoplay);
  let remainingTicks = totalTicks;
  let repeatableStreak = 0;
  const macroControl = {
    macroBackoff: 0,
    structureGen: 0,
    flowCache: null,
    preferMeanSeason:
      next.technologies?.calendar === true &&
      !hasActiveChallengeRule(next, 'permanentHarshWinter') &&
      remainingTicks >= WEATHER_CYCLE_TICKS,
    sawSuperJump: false,
  };
  let iterations = 0;

  while (remainingTicks > 0 && iterations < MAX_FAST_FORWARD_ITERATIONS) {
    iterations += 1;
    const stepDerived = stepCache.prepare(next);

    if (hasImmediateAutoplayAction(next, effAutoplay, stepDerived)) {
      const result = runTick(next, [], effAutoplay, stepDerived, { mutate: true, stepCache });
      const flags = recordEventsInSummary(result.events, summary);
      remainingTicks -= 1;

      if (flags.hasStructural) {
        macroControl.structureGen += 1;
        macroControl.flowCache = null;
        repeatableStreak = flags.hasRepeatable ? 1 : 0;
        macroControl.macroBackoff = 0;
        if (
          macroControl.sawSuperJump &&
          next.technologies?.calendar === true &&
          !hasActiveChallengeRule(next, 'permanentHarshWinter') &&
          remainingTicks >= WEATHER_CYCLE_TICKS
        ) {
          macroControl.preferMeanSeason = true;
        }
        continue;
      }
      if (flags.capBonusCrafted && !stepDerived.capBonusMaxed) {
        macroControl.structureGen += 1;
        macroControl.flowCache = null;
      }
      repeatableStreak = flags.hasRepeatable ? repeatableStreak + 1 : 0;

      if (repeatableStreak >= 2 && remainingTicks > 1) {
        const postDerived = stepCache.prepare(next);
        const jumped = tryMacroJump(
          next,
          effAutoplay,
          postDerived,
          remainingTicks,
          summary,
          stepCache,
          macroControl,
        );
        remainingTicks -= jumped;
      }
      continue;
    }

    stepCache.markJobsBalanced();
    stepCache.markActiveBuildingsBalanced();
    const { ticks: nextEventTicks, wakeKind } = getTicksUntilNextEvent(next, effAutoplay, stepDerived);
    const jumpTicks = Math.min(remainingTicks, nextEventTicks);

    const calendarOn =
      next.technologies?.calendar === true && !hasActiveChallengeRule(next, 'permanentHarshWinter');
    if (
      remainingTicks > 20 &&
      ((calendarOn &&
        (wakeKind === 'season' ||
          wakeKind === 'festivalExpiry' ||
          nextEventTicks >= WEATHER_CYCLE_TICKS) &&
        (remainingTicks >= WEATHER_CYCLE_TICKS || canSpanSeasonsSafely(next, stepDerived, effAutoplay))) ||
        (wakeKind === 'repeatable' && repeatableStreak >= 1))
    ) {
      const jumped = tryMacroJump(
        next,
        effAutoplay,
        stepDerived,
        remainingTicks,
        summary,
        stepCache,
        macroControl,
      );
      if (jumped > 0) {
        remainingTicks -= jumped;
        continue;
      }
    }

    advanceResourcesLinear(next, jumpTicks, stepDerived);
    remainingTicks -= jumpTicks;
    if (wakeKind === 'structural' || wakeKind === 'festivalExpiry') {
      repeatableStreak = 0;
      macroControl.macroBackoff = 0;
    } else if (wakeKind === 'repeatable' || wakeKind === 'luxury') {
      repeatableStreak += 1;
    }
  }

  if (remainingTicks > 0) {
    const finalDerived = stepCache.prepare(next);
    const calendarOn =
      next.technologies?.calendar === true && !hasActiveChallengeRule(next, 'permanentHarshWinter');
    const macroFlow = computeMacroFlowContext(next, effAutoplay, finalDerived, {
      useMeanSeason: calendarOn && remainingTicks >= WEATHER_CYCLE_TICKS,
    });
    applyMacroStep(next, remainingTicks, macroFlow, summary, effAutoplay, finalDerived);
    remainingTicks = 0;
  }

  syncStructuralMeta(next);
  return {
    state: next,
    ticksSimulated: totalTicks - remainingTicks,
    summary,
  };
}

function advanceResourcesLinearExact(state, ticks, derived) {
  const resources = state.resources;
  if (derived.activeRateEntries) {
    const entries = derived.activeRateEntries;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const resourceId = entry[0];
      const perTick = entry[1];
      const cap = entry[2];
      let val = resources[resourceId] ?? 0;
      if (
        (perTick > 0 && val === cap) ||
        (perTick < 0 && val === 0) ||
        (perTick === 0 && val >= 0 && val <= cap)
      ) {
        continue;
      }
      if (
        roundResource(perTick) === perTick &&
        roundResource(val) === val &&
        Math.abs(val) < LARGE_RESOURCE_THRESHOLD &&
        Math.abs(val + perTick * ticks) < LARGE_RESOURCE_THRESHOLD
      ) {
        val = roundResource(clamp(val + perTick * ticks, 0, cap));
      } else {
        for (let j = 0; j < ticks; j += 1) {
          val = roundResource(clamp(val + perTick, 0, cap));
        }
      }
      resources[resourceId] = val;
    }
  } else {
    const caps = derived.caps;
    const rates = derived.rates;
    for (const resourceId in rates) {
      const perSecond = rates[resourceId];
      let val = resources[resourceId] ?? 0;
      const cap = caps[resourceId] ?? Infinity;
      if (
        (perSecond > 0 && val === cap) ||
        (perSecond < 0 && val === 0) ||
        (perSecond === 0 && val >= 0 && val <= cap)
      ) {
        continue;
      }
      const perTick = perSecond / TICKS_PER_SECOND;
      if (
        roundResource(perTick) === perTick &&
        roundResource(val) === val &&
        Math.abs(val) < LARGE_RESOURCE_THRESHOLD &&
        Math.abs(val + perTick * ticks) < LARGE_RESOURCE_THRESHOLD
      ) {
        val = roundResource(clamp(val + perTick * ticks, 0, cap));
      } else {
        for (let j = 0; j < ticks; j += 1) {
          val = roundResource(clamp(val + perTick, 0, cap));
        }
      }
      resources[resourceId] = val;
    }
  }
  state.tick += ticks;
}

/**
 * Advance `state` by `count` fixed ticks (`actions` applied on tick 0),
 * reusing derived tables across non-structural ticks and skipping purely linear idle spans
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
  let remaining = count;
  let isFirstTick = true;
  let idleStreak = 0;

  while (remaining > 0) {
    const effAutoplay = isAutoplayDisabled(cur) ? null : autoplay;
    if (!isFirstTick && idleStreak >= 1 && remaining >= 2) {
      const stepDerived = stepCache.prepare(cur);
      if (!hasImmediateAutoplayAction(cur, effAutoplay, stepDerived)) {
        const { ticks: nextEventTicks } = getTicksUntilNextEvent(cur, effAutoplay, stepDerived);
        const skip = Math.min(remaining, nextEventTicks);
        if (skip >= 2) {
          advanceResourcesLinearExact(cur, skip, stepDerived);
          stepCache.markJobsBalanced();
          stepCache.markActiveBuildingsBalanced();
          remaining -= skip;
          idleStreak = 0;
          continue;
        }
      }
    }

    const stepActions = isFirstTick ? actions : [];
    isFirstTick = false;
    const stepDerived = stepActions.length > 0 ? null : stepCache.prepare(cur);
    const result = runTick(cur, stepActions, autoplay, stepDerived, { mutate: true, stepCache });
    cur = result.state;

    for (let i = 0; i < result.events.length; i += 1) {
      const ev = result.events[i];
      if (includeTick) {
        allEvents.push({ ...ev, tick: cur.tick });
      } else {
        allEvents.push(ev);
      }
    }

    if (stepActions.length === 0 && result.events.length === 0) {
      idleStreak += 1;
    } else {
      idleStreak = 0;
    }
    remaining -= 1;
  }

  return { state: cur, events: allEvents };
}
