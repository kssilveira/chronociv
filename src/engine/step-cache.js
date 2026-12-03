import {
  applyPendingFestivalReserve,
  buildRecipeThresholds,
  buildTradeThresholds,
  getAutoplayFestivalThresholdCost,
  getAutoplayRecipeInputReserves,
  getAutoplayUnlockReserves,
  isCraftedRecipeInConsumerDemand,
} from './autoplay.js';
import { TICKS_PER_SEASON } from './definitions.js';
import {
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getDevotionTier,
  getEmbassyCost,
  getPolityTradeYields,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalFoodContext,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isExpeditionUnlocked,
  isFaithUnlocked,
  isFestivalActive,
  isFestivalUnlocked,
  isJobUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from './derived.js';
import {
  AUTOPLAY_POLITY_IDS,
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  CRAFTED_INPUT_RECIPE_IDS,
  DOCTRINE_IDS,
  EXPEDITION_IDS,
  JOB_IDS,
  POLITY_IDS,
  RECIPE_IDS,
  RESOURCE_GATED_BUILDINGS,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_POLITY_SET,
  RESOURCE_GATED_RECIPE_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  RESOURCE_IDS,
  STATIC_PROD_BUILDINGS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_IDS,
} from './registries.js';

/**
 * Return true when two resource rate maps match identically across all resources.
 */
export function ratesMatch(a, b) {
  if (!a || !b) return false;
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const id = RESOURCE_IDS[i];
    if ((a[id] ?? 0) !== (b[id] ?? 0)) return false;
  }
  return true;
}

function computeResourceGatedUnlockMask(state) {
  let mask = 0;
  for (let i = 0; i < RESOURCE_GATED_BUILDINGS.length; i += 1) {
    if (isBuildingUnlocked(state, RESOURCE_GATED_BUILDINGS[i])) {
      mask |= 1 << i;
    }
  }
  return mask;
}

function computeCraftedDemandMask(state, reserves) {
  if (!reserves) return 0;
  let mask = 0;
  for (let i = 0; i < CRAFTED_INPUT_RECIPE_IDS.length; i += 1) {
    if (isCraftedRecipeInConsumerDemand(state, CRAFTED_INPUT_RECIPE_IDS[i], reserves)) {
      mask |= 1 << i;
    }
  }
  return mask;
}

/**
 * Create a per-run derived-table and pre-filtered autoplay cache shared by
 * `stepTicks` and `fastForward`.
 */
export function createStepCache(autoplay) {
  const hasEnabledRecipes = Boolean(
    autoplay?.recipes &&
      typeof autoplay.recipes === 'object' &&
      RECIPE_IDS.some((id) => autoplay.recipes[id] === true),
  );
  const hasEnabledTrades = Boolean(
    autoplay?.trades &&
      typeof autoplay.trades === 'object' &&
      POLITY_IDS.some((id) => autoplay.trades[id] === true),
  );
  const hasTradeOrRecipe = hasEnabledRecipes || hasEnabledTrades;
  const hasAutoFestivalConfig = autoplay?.civic?.holdFestival === true;

  let structureDirty = true;
  let caps = null;
  let multipliers = null;
  let craftMultiplier = 1;
  let reserves = null;
  let unlockReserves = null;
  let recipeReserves = null;
  let festivalThreshold = null;
  let buildingCosts = null;
  let embassyCosts = null;
  let polityTradeYields = null;
  let tradeThresholds = null;
  let buildingProd = null;
  let recipeInputs = null;
  let recipeOutputs = null;
  let recipeThresholds = null;
  let anyActiveToggleable = false;
  let resourceGatedUnlockMask = 0;
  let craftedDemandMask = 0;

  let pendingAutoTechs = [];
  let pendingAutoUpgrades = [];
  let pendingAutoDoctrines = [];
  let pendingAutoPolities = [];
  let enabledAutoBuildings = [];
  let enabledAutoEmbassies = [];
  let enabledAutoTrades = [];
  let enabledAutoRecipes = [];
  let enabledAutoExpeditions = [];
  let hasAutoJobs = false;
  let hasAutoActiveBuildings = false;
  let hasAutoFestival = false;
  let hasAutoConsecrateFaith = false;

  let luxuryMask = null;
  let seasonKey = null;
  let seasonalFoodMultiplier = 1;
  let festivalActive = false;
  let devotionTier = 0;
  let baseRates = null;
  let jobsBalanced = false;
  let negativeRateBlocked = {};
  let prevStepRates = null;

  function rebuildAutoplayLists(state) {
    pendingAutoTechs = [];
    if (autoplay?.technologies && typeof autoplay.technologies === 'object') {
      for (let i = 0; i < TECH_IDS.length; i += 1) {
        const id = TECH_IDS[i];
        if (
          autoplay.technologies[id] === true &&
          !isTechResearched(state, id) &&
          (RESOURCE_GATED_TECH_SET.has(id) || isTechUnlocked(state, id))
        ) {
          pendingAutoTechs.push(id);
        }
      }
    }

    pendingAutoUpgrades = [];
    if (autoplay?.upgrades && typeof autoplay.upgrades === 'object') {
      for (let i = 0; i < UPGRADE_IDS.length; i += 1) {
        const id = UPGRADE_IDS[i];
        if (
          autoplay.upgrades[id] === true &&
          !isUpgradePurchased(state, id) &&
          (RESOURCE_GATED_UPGRADE_SET.has(id) || isUpgradeUnlocked(state, id))
        ) {
          pendingAutoUpgrades.push(id);
        }
      }
    }

    pendingAutoDoctrines = [];
    if (autoplay?.doctrines && typeof autoplay.doctrines === 'object') {
      for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
        const id = DOCTRINE_IDS[i];
        if (
          autoplay.doctrines[id] === true &&
          !isDoctrineAdopted(state, id) &&
          (RESOURCE_GATED_DOCTRINE_SET.has(id) || isDoctrineUnlocked(state, id))
        ) {
          pendingAutoDoctrines.push(id);
        }
      }
    }

    pendingAutoPolities = [];
    if (autoplay?.diplomacy && typeof autoplay.diplomacy === 'object') {
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const id = POLITY_IDS[i];
        if (
          autoplay.diplomacy[id] === true &&
          !isPolityDiscovered(state, id) &&
          (RESOURCE_GATED_POLITY_SET.has(id) || isPolityUnlocked(state, id))
        ) {
          pendingAutoPolities.push(id);
        }
      }
    }

    enabledAutoBuildings = [];
    if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const id = BUILDING_IDS[i];
        if (
          autoplay.buildings[id] === true &&
          !isBuildingAtCapacity(state, id) &&
          (RESOURCE_GATED_BUILDING_SET.has(id) || isBuildingUnlocked(state, id))
        ) {
          enabledAutoBuildings.push(id);
        }
      }
    }

    enabledAutoEmbassies = [];
    if (autoplay?.embassies && typeof autoplay.embassies === 'object') {
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const id = POLITY_IDS[i];
        if (autoplay.embassies[id] === true && isPolityDiscovered(state, id)) {
          enabledAutoEmbassies.push(id);
        }
      }
    }

    enabledAutoTrades = [];
    if (autoplay?.trades && typeof autoplay.trades === 'object') {
      for (let i = 0; i < AUTOPLAY_POLITY_IDS.length; i += 1) {
        const id = AUTOPLAY_POLITY_IDS[i];
        if (autoplay.trades[id] === true && isPolityDiscovered(state, id)) {
          enabledAutoTrades.push(id);
        }
      }
    }

    enabledAutoRecipes = [];
    if (autoplay?.recipes && typeof autoplay.recipes === 'object') {
      for (let i = 0; i < AUTOPLAY_RECIPE_IDS.length; i += 1) {
        const id = AUTOPLAY_RECIPE_IDS[i];
        if (
          autoplay.recipes[id] === true &&
          (RESOURCE_GATED_RECIPE_SET.has(id) || isRecipeUnlocked(state, id))
        ) {
          enabledAutoRecipes.push(id);
        }
      }
    }

    enabledAutoExpeditions = [];
    if (autoplay?.expeditions && typeof autoplay.expeditions === 'object') {
      for (let i = 0; i < EXPEDITION_IDS.length; i += 1) {
        const id = EXPEDITION_IDS[i];
        if (
          autoplay.expeditions[id] === true &&
          (RESOURCE_GATED_EXPEDITION_SET.has(id) || isExpeditionUnlocked(state, id))
        ) {
          enabledAutoExpeditions.push(id);
        }
      }
    }

    hasAutoJobs = false;
    if (autoplay?.jobs && typeof autoplay.jobs === 'object') {
      for (let i = 0; i < JOB_IDS.length; i += 1) {
        const id = JOB_IDS[i];
        if (autoplay.jobs[id] === true && isJobUnlocked(state, id)) {
          hasAutoJobs = true;
          break;
        }
      }
    }

    hasAutoActiveBuildings = false;
    if (autoplay?.activeBuildings && typeof autoplay.activeBuildings === 'object') {
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const id = TOGGLEABLE_BUILDING_IDS[i];
        if (
          autoplay.activeBuildings[id] === true &&
          (RESOURCE_GATED_BUILDING_SET.has(id) || isBuildingUnlocked(state, id))
        ) {
          hasAutoActiveBuildings = true;
          break;
        }
      }
    }

    hasAutoFestival = hasAutoFestivalConfig && isFestivalUnlocked(state) && !isFestivalActive(state);
    hasAutoConsecrateFaith =
      autoplay?.civic?.consecrateFaith === true && isFaithUnlocked(state);
  }

  function prepare(state) {
    const loopFestivalActive = isFestivalActive(state);
    const loopDevotionTier = getDevotionTier(state).tier;
    if (!structureDirty && (loopFestivalActive !== festivalActive || loopDevotionTier !== devotionTier)) {
      structureDirty = true;
    }

    if (structureDirty) {
      caps = getResourceCaps(state);
      multipliers = getResourceMultipliers(state);
      craftMultiplier = hasEnabledRecipes ? getCraftMultiplier(state) : 1;
      festivalActive = loopFestivalActive;
      devotionTier = loopDevotionTier;

      buildingCosts = {};
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const bId = BUILDING_IDS[i];
        buildingCosts[bId] = getBuildingCost(bId, state.buildings?.[bId] ?? 0, state);
      }

      embassyCosts = {};
      polityTradeYields = {};
      for (let i = 0; i < POLITY_IDS.length; i += 1) {
        const pId = POLITY_IDS[i];
        const embassies = Math.max(0, state.diplomacy?.polities?.[pId]?.embassies ?? 0);
        embassyCosts[pId] = getEmbassyCost(pId, embassies);
        polityTradeYields[pId] = getPolityTradeYields(state, pId);
      }

      buildingProd = {};
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const bId = TOGGLEABLE_BUILDING_IDS[i];
        buildingProd[bId] = getBuildingProductionPerSecond(state, bId);
      }
      for (let i = 0; i < STATIC_PROD_BUILDINGS.length; i += 1) {
        const [bId] = STATIC_PROD_BUILDINGS[i];
        buildingProd[bId] = getBuildingProductionPerSecond(state, bId);
      }

      anyActiveToggleable = false;
      for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
        const bId = TOGGLEABLE_BUILDING_IDS[i];
        const owned = Math.max(0, state.buildings?.[bId] ?? 0);
        if (owned > 0 && (state.activeBuildings?.[bId] ?? 0) > 0) {
          anyActiveToggleable = true;
          break;
        }
      }

      resourceGatedUnlockMask = computeResourceGatedUnlockMask(state);

      if (hasTradeOrRecipe || (hasAutoFestivalConfig && isFestivalUnlocked(state))) {
        unlockReserves = getAutoplayUnlockReserves(state, caps);
      } else {
        unlockReserves = null;
      }

      if (hasTradeOrRecipe) {
        reserves = getAutoplayRecipeInputReserves(state, caps, { buildingCosts, embassyCosts });
      } else {
        reserves = null;
      }

      if (hasAutoFestivalConfig && isFestivalUnlocked(state)) {
        festivalThreshold = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
          buildingCosts,
        });
      } else {
        festivalThreshold = null;
      }

      if (hasTradeOrRecipe) {
        recipeReserves = applyPendingFestivalReserve(
          state,
          autoplay,
          caps,
          reserves,
          festivalThreshold,
        );
      } else {
        recipeReserves = null;
      }

      if (hasEnabledTrades) {
        tradeThresholds = buildTradeThresholds(state, caps, recipeReserves);
      } else {
        tradeThresholds = null;
      }

      if (hasEnabledRecipes) {
        recipeInputs = {};
        recipeOutputs = {};
        const craftDerived = { craftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          recipeInputs[rId] = getRecipeInputs(state, rId);
          recipeOutputs[rId] = getRecipeOutputs(state, rId, craftDerived);
        }
        craftedDemandMask = computeCraftedDemandMask(state, reserves);
        recipeThresholds = buildRecipeThresholds(
          state,
          caps,
          recipeReserves,
          unlockReserves,
          recipeInputs,
          reserves,
        );
      } else {
        craftedDemandMask = 0;
        recipeInputs = null;
        recipeOutputs = null;
        recipeThresholds = null;
      }

      rebuildAutoplayLists(state);

      baseRates = null;
      seasonKey = null;
      jobsBalanced = false;
      negativeRateBlocked = {};
      prevStepRates = null;
      structureDirty = false;
    } else if (hasTradeOrRecipe || hasAutoFestival) {
      const nextMask = computeResourceGatedUnlockMask(state);
      const nextDemandMask = hasEnabledRecipes ? computeCraftedDemandMask(state, reserves) : 0;
      if (nextMask !== resourceGatedUnlockMask) {
        resourceGatedUnlockMask = nextMask;
        unlockReserves = getAutoplayUnlockReserves(state, caps);
        if (hasTradeOrRecipe) {
          reserves = getAutoplayRecipeInputReserves(state, caps, { buildingCosts, embassyCosts });
        }
        if (hasAutoFestivalConfig && isFestivalUnlocked(state)) {
          festivalThreshold = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
            buildingCosts,
          });
        }
        if (hasTradeOrRecipe) {
          recipeReserves = applyPendingFestivalReserve(
            state,
            autoplay,
            caps,
            reserves,
            festivalThreshold,
          );
        }
        if (hasEnabledTrades) {
          tradeThresholds = buildTradeThresholds(state, caps, recipeReserves);
        }
        if (hasEnabledRecipes) {
          craftedDemandMask = computeCraftedDemandMask(state, reserves);
          recipeThresholds = buildRecipeThresholds(
            state,
            caps,
            recipeReserves,
            unlockReserves,
            recipeInputs,
            reserves,
          );
        }
      } else if (hasEnabledRecipes && nextDemandMask !== craftedDemandMask) {
        craftedDemandMask = nextDemandMask;
        recipeThresholds = buildRecipeThresholds(
          state,
          caps,
          recipeReserves,
          unlockReserves,
          recipeInputs,
          reserves,
        );
      }
    }

    const loopLuxuryMask = getActiveLuxuryMask(state);
    const loopSeasonKey =
      state.technologies?.calendar === true ? Math.floor(state.tick / TICKS_PER_SEASON) : -1;
    if (baseRates === null || loopLuxuryMask !== luxuryMask || loopSeasonKey !== seasonKey) {
      luxuryMask = loopLuxuryMask;
      seasonKey = loopSeasonKey;
      seasonalFoodMultiplier =
        loopSeasonKey >= 0 ? getSeasonalFoodContext(state).foodMultiplier : 1;
      baseRates = getBaseResourceRates(state, {
        multipliers,
        buildingProd,
        seasonalFoodMultiplier,
      });
      jobsBalanced = false;
      negativeRateBlocked = {};
      prevStepRates = null;
    }

    const stepRates = anyActiveToggleable
      ? getResourceRates(state, {
          caps,
          multipliers,
          baseRates,
          buildingProd,
          seasonalFoodMultiplier,
        })
      : baseRates;
    if (prevStepRates !== null && !ratesMatch(prevStepRates, stepRates)) {
      negativeRateBlocked = {};
    }
    prevStepRates = stepRates;

    return {
      caps,
      multipliers,
      baseRates,
      rates: stepRates,
      reserves,
      unlockReserves,
      recipeReserves,
      festivalThreshold,
      craftMultiplier,
      seasonalFoodMultiplier,
      festivalActive,
      devotionTier,
      buildingCosts,
      embassyCosts,
      polityTradeYields,
      tradeThresholds,
      buildingProd,
      recipeInputs,
      recipeOutputs,
      recipeThresholds,
      jobsBalanced,
      negativeRateBlocked,
      anyActiveToggleable,
      pendingAutoTechs,
      pendingAutoUpgrades,
      pendingAutoDoctrines,
      pendingAutoPolities,
      enabledAutoBuildings,
      enabledAutoEmbassies,
      enabledAutoTrades,
      enabledAutoRecipes,
      enabledAutoExpeditions,
      hasAutoJobs,
      hasAutoActiveBuildings,
      hasAutoFestival,
      hasAutoConsecrateFaith,
    };
  }

  function markStructural() {
    structureDirty = true;
  }

  function markJobsBalanced() {
    jobsBalanced = true;
  }

  function refreshCaps(state) {
    caps = getResourceCaps(state);
    if (hasTradeOrRecipe || (hasAutoFestivalConfig && isFestivalUnlocked(state))) {
      unlockReserves = getAutoplayUnlockReserves(state, caps);
    }
    if (hasAutoFestivalConfig && isFestivalUnlocked(state)) {
      festivalThreshold = getAutoplayFestivalThresholdCost(state, caps, unlockReserves, {
        buildingCosts,
      });
    }
    if (hasTradeOrRecipe) {
      reserves = getAutoplayRecipeInputReserves(state, caps, { buildingCosts, embassyCosts });
      recipeReserves = applyPendingFestivalReserve(
        state,
        autoplay,
        caps,
        reserves,
        festivalThreshold,
      );
    }
    if (hasEnabledTrades) {
      tradeThresholds = buildTradeThresholds(state, caps, recipeReserves);
    }
    if (hasEnabledRecipes) {
      craftedDemandMask = computeCraftedDemandMask(state, reserves);
      recipeThresholds = buildRecipeThresholds(
        state,
        caps,
        recipeReserves,
        unlockReserves,
        recipeInputs,
        reserves,
      );
    }
  }

  return {
    prepare,
    markStructural,
    markJobsBalanced,
    refreshCaps,
  };
}
