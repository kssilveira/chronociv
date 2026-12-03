import { buildRecipeThresholds, getAutoplayRecipeInputReserves } from './autoplay.js';
import {
  getActiveLuxuryMask,
  getBaseResourceRates,
  getBuildingCost,
  getBuildingProductionPerSecond,
  getCraftMultiplier,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  isBuildingUnlocked,
  isExpeditionUnlocked,
  isJobUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from './derived.js';
import {
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  EXPEDITION_IDS,
  JOB_IDS,
  RECIPE_IDS,
  RESOURCE_GATED_BUILDINGS,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_EXPEDITION_SET,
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

  let structureDirty = true;
  let caps = null;
  let multipliers = null;
  let craftMultiplier = 1;
  let reserves = null;
  let buildingCosts = null;
  let buildingProd = null;
  let recipeInputs = null;
  let recipeOutputs = null;
  let recipeThresholds = null;
  let anyActiveToggleable = false;
  let resourceGatedUnlockMask = 0;

  let pendingAutoTechs = [];
  let pendingAutoUpgrades = [];
  let enabledAutoBuildings = [];
  let enabledAutoRecipes = [];
  let enabledAutoExpeditions = [];
  let hasAutoJobs = false;
  let hasAutoActiveBuildings = false;

  let luxuryMask = null;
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

    enabledAutoBuildings = [];
    if (autoplay?.buildings && typeof autoplay.buildings === 'object') {
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const id = BUILDING_IDS[i];
        if (
          autoplay.buildings[id] === true &&
          (RESOURCE_GATED_BUILDING_SET.has(id) || isBuildingUnlocked(state, id))
        ) {
          enabledAutoBuildings.push(id);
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
  }

  function prepare(state) {
    if (structureDirty) {
      caps = getResourceCaps(state);
      multipliers = getResourceMultipliers(state);
      craftMultiplier = hasEnabledRecipes ? getCraftMultiplier(state) : 1;

      buildingCosts = {};
      for (let i = 0; i < BUILDING_IDS.length; i += 1) {
        const bId = BUILDING_IDS[i];
        buildingCosts[bId] = getBuildingCost(bId, state.buildings?.[bId] ?? 0, state);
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

      if (hasEnabledRecipes) {
        reserves = getAutoplayRecipeInputReserves(state, caps, { buildingCosts });
        recipeInputs = {};
        recipeOutputs = {};
        const craftDerived = { craftMultiplier };
        for (let i = 0; i < RECIPE_IDS.length; i += 1) {
          const rId = RECIPE_IDS[i];
          recipeInputs[rId] = getRecipeInputs(state, rId);
          recipeOutputs[rId] = getRecipeOutputs(state, rId, craftDerived);
        }
        recipeThresholds = buildRecipeThresholds(caps, reserves, recipeInputs);
      } else {
        reserves = null;
        recipeInputs = null;
        recipeOutputs = null;
        recipeThresholds = null;
      }

      rebuildAutoplayLists(state);

      baseRates = null;
      jobsBalanced = false;
      negativeRateBlocked = {};
      prevStepRates = null;
      structureDirty = false;
    } else if (hasEnabledRecipes) {
      const nextMask = computeResourceGatedUnlockMask(state);
      if (nextMask !== resourceGatedUnlockMask) {
        resourceGatedUnlockMask = nextMask;
        reserves = getAutoplayRecipeInputReserves(state, caps, { buildingCosts });
        recipeThresholds = buildRecipeThresholds(caps, reserves, recipeInputs);
      }
    }

    const loopLuxuryMask = getActiveLuxuryMask(state);
    if (baseRates === null || loopLuxuryMask !== luxuryMask) {
      luxuryMask = loopLuxuryMask;
      baseRates = getBaseResourceRates(state, {
        multipliers,
        buildingProd,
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
      craftMultiplier,
      buildingCosts,
      buildingProd,
      recipeInputs,
      recipeOutputs,
      recipeThresholds,
      jobsBalanced,
      negativeRateBlocked,
      anyActiveToggleable,
      pendingAutoTechs,
      pendingAutoUpgrades,
      enabledAutoBuildings,
      enabledAutoRecipes,
      enabledAutoExpeditions,
      hasAutoJobs,
      hasAutoActiveBuildings,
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
    if (hasEnabledRecipes) {
      recipeThresholds = buildRecipeThresholds(caps, reserves, recipeInputs);
    }
  }

  return {
    prepare,
    markStructural,
    markJobsBalanced,
    refreshCaps,
  };
}
