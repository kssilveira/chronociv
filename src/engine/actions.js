import {
  BUILDINGS,
  CHALLENGES,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  DOCTRINES,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_DURATION_TICKS,
  JOBS,
  MIN_MANUAL_CONSECRATE_FAITH,
  POLITIES,
  RECIPES,
  SPACE_MISSIONS,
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
  getPreSteelPlateCraftNeed,
  resolveStarvingBuildings,
  runAutoplayActiveBuildings,
  runAutoplayJobs,
  wouldBuildingCauseBrownout,
  wouldBuildingMakeRateNegative,
} from './autoplay.js';
import {
  canAbandonChallenge,
  canAdoptDoctrine,
  canAfford,
  canAffordEntries,
  canBuildEmbassy,
  canBuyEpochPerk,
  canBuyUpgrade,
  canCompleteChallenge,
  canConsecrateFaith,
  canDiscoverPolity,
  canHoldFestival,
  canLaunchExpedition,
  canLaunchSpaceMission,
  canResearchTech,
  canResetTimeline,
  canStartChallenge,
  canTriggerEpochLeap,
  cloneState,
  computeChronoAnchorCarryOver,
  createInitialMeta,
  createResetRunState,
  getActiveChallenge,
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
  getEpochLeapCooldownTicks,
  getEpochLeapCost,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getIdleSettlers,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMaxCraftCount,
  getMaxTradeCount,
  getMoralePenaltyReduction,
  getPendingLegacyBreakdown,
  getPolityTradeYields,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalFoodContext,
  getSpaceMissionCost,
  getTechCost,
  hasBuildingOutputRoom,
  isActiveChallengeGoalMet,
  isAutoplayDisabled,
  isBuildingAtCapacity,
  isBuildingUnlocked,
  isChallengeCompleted,
  isCosmeticUnlocked,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isExpeditionUnlocked,
  isFaithUnlocked,
  isFestivalActive,
  isJobUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
  isSpaceMissionUnlocked,
  isTechUnlocked,
  isUpgradeUnlocked,
  latchAllAchievements,
  syncStructuralMeta,
} from './derived.js';
import { EPSILON, clamp, roundResource } from './math.js';
import { fastForward } from './fast-forward.js';
import {
  AUTOPLAY_POLITY_IDS,
  AUTOPLAY_RECIPE_IDS,
  BUILDING_IDS,
  BUILDING_MAX_REQUIRED_COUNT,
  CAP_AFFECTING_BUILDING_SET,
  CAP_BONUS_RECIPE_IDS,
  DOCTRINE_ENTRIES,
  DOCTRINE_IDS,
  ENERGY_OR_GLOBAL_TOGGLEABLE_SET,
  EXPEDITION_IDS,
  POLITY_IDS,
  RECIPE_IDS,
  RESOURCE_GATED_BUILDING_SET,
  RESOURCE_GATED_DOCTRINE_SET,
  RESOURCE_GATED_EXPEDITION_SET,
  RESOURCE_GATED_POLITY_SET,
  RESOURCE_GATED_SPACE_MISSION_SET,
  RESOURCE_GATED_TECH_SET,
  RESOURCE_GATED_UPGRADE_SET,
  SPACE_MISSION_IDS,
  TECH_IDS,
  TOGGLEABLE_BUILDING_IDS,
  UPGRADE_IDS,
} from './registries.js';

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

function tryLaunchSpaceMission(next, missionId, source, events) {
  const mission = SPACE_MISSIONS[missionId];
  if (!mission || !canLaunchSpaceMission(next, mission.id)) return false;

  const cost = getSpaceMissionCost(next, mission.id);
  for (const resourceId in cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - cost[resourceId]));
  }

  next.space = {
    ...(next.space ?? {}),
    missions: {
      ...(next.space?.missions ?? {}),
      [mission.id]: true,
    },
  };
  events.push({
    type: 'SPACE_MISSION_COMPLETED',
    missionId: mission.id,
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

  const unitYields =
    derived?.expeditionYields?.[expedition.id] ?? getExpeditionYields(next, expedition.id);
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

function applyFreshRunToState(target, freshRun) {
  target.version = freshRun.version;
  target.tick = freshRun.tick;
  target.resources = freshRun.resources;
  target.buildings = freshRun.buildings;
  target.activeBuildings = freshRun.activeBuildings;
  target.jobs = freshRun.jobs;
  target.technologies = freshRun.technologies;
  target.upgrades = freshRun.upgrades;
  target.faith = freshRun.faith;
  target.buffs = freshRun.buffs;
  target.diplomacy = freshRun.diplomacy;
  target.space = freshRun.space;
  target.chronology = freshRun.chronology;
  target.meta = freshRun.meta;
}

function tryResetTimeline(next, source, events) {
  if (source !== 'player' || !canResetTimeline(next)) return false;

  latchAllAchievements(next);
  const breakdown = getPendingLegacyBreakdown(next);
  const carryOver = computeChronoAnchorCarryOver(next);
  const activeChallenge = getActiveChallenge(next);
  const goalMet = Boolean(activeChallenge && isActiveChallengeGoalMet(next));
  const completedChallengeId = goalMet ? activeChallenge.id : null;
  if (completedChallengeId) {
    next.meta.completedChallenges[completedChallengeId] = true;
  }

  next.meta.resets += 1;
  next.meta.legacy += breakdown.total;
  next.meta.totalLegacyEarned += breakdown.total;
  next.meta.activeChallenge = null;
  next.meta.stats.priorTicks += Math.max(0, next.tick ?? 0);
  next.meta.stats.bestResetLegacy = Math.max(next.meta.stats.bestResetLegacy ?? 0, breakdown.total);

  const fresh = createResetRunState(next.meta, carryOver);
  latchAllAchievements(fresh);
  applyFreshRunToState(next, fresh);

  events.push({
    type: 'TIMELINE_RESET',
    legacyGained: breakdown.total,
    resets: next.meta.resets,
    completedChallengeId,
    carryOverFraction: carryOver.fraction,
    carriedResourceCount: carryOver.resourceCount,
    source,
  });
  return true;
}

function tryEpochLeap(next, leapId, autoplay, source, events) {
  const leap = EPOCH_LEAPS[leapId];
  if (source !== 'player' || !leap || !canTriggerEpochLeap(next, leap.id)) return false;

  const cost = getEpochLeapCost(next, leap.id);
  const cooldownTicks = getEpochLeapCooldownTicks(next, leap.id);

  for (const resourceId in cost) {
    const currentAmount = next.resources[resourceId] ?? 0;
    next.resources[resourceId] = roundResource(Math.max(0, currentAmount - cost[resourceId]));
  }

  if (!next.chronology || typeof next.chronology !== 'object') {
    next.chronology = { leapsPerformed: 0, leapCooldownUntilTick: 0 };
  }
  if (!next.meta || typeof next.meta !== 'object') {
    next.meta = createInitialMeta();
  }
  next.chronology.leapsPerformed = (next.chronology.leapsPerformed ?? 0) + 1;
  next.meta.stats.totalEpochLeaps = (next.meta.stats.totalEpochLeaps ?? 0) + 1;

  const effectiveAutoplay = isAutoplayDisabled(next) ? null : autoplay;
  const jumped = fastForward(next, leap.leapTicks, effectiveAutoplay);
  applyFreshRunToState(next, jumped.state);
  next.chronology.leapCooldownUntilTick = next.tick + 1 + cooldownTicks;
  latchAllAchievements(next);

  events.push({
    type: 'EPOCH_LEAPED',
    leapId: leap.id,
    ticksLeaped: leap.leapTicks,
    cost,
    leapsPerformed: next.chronology.leapsPerformed,
    source,
  });
  return true;
}

function tryBuyEpochPerk(next, perkId, source, events) {
  const perk = EPOCH_PERKS[perkId];
  if (source !== 'player' || !perk || !canBuyEpochPerk(next, perk.id)) return false;

  next.meta.legacy = Math.max(0, (next.meta.legacy ?? 0) - perk.cost);
  next.meta.perks[perk.id] = true;
  latchAllAchievements(next);

  events.push({
    type: 'EPOCH_PERK_PURCHASED',
    perkId: perk.id,
    cost: perk.cost,
    source,
  });
  return true;
}

function tryStartChallenge(next, challengeId, source, events) {
  const challenge = CHALLENGES[challengeId];
  if (source !== 'player' || !challenge || !canStartChallenge(next, challenge.id)) return false;

  latchAllAchievements(next);
  next.meta.stats.priorTicks += Math.max(0, next.tick ?? 0);
  next.meta.activeChallenge = challenge.id;

  const fresh = createResetRunState(next.meta);
  latchAllAchievements(fresh);
  applyFreshRunToState(next, fresh);

  events.push({
    type: 'CHALLENGE_STARTED',
    challengeId: challenge.id,
    source,
  });
  return true;
}

function tryCompleteChallenge(next, source, events) {
  if (source !== 'player' || !canCompleteChallenge(next)) return false;
  const challenge = getActiveChallenge(next);
  if (!challenge) return false;

  const firstClear = !isChallengeCompleted(next, challenge.id);
  const legacyGained = firstClear ? (challenge.legacyReward ?? 0) : 0;
  next.meta.completedChallenges[challenge.id] = true;
  next.meta.activeChallenge = null;
  if (legacyGained > 0) {
    next.meta.legacy += legacyGained;
    next.meta.totalLegacyEarned += legacyGained;
  }
  latchAllAchievements(next);

  events.push({
    type: 'CHALLENGE_COMPLETED',
    challengeId: challenge.id,
    legacyGained,
    firstClear,
    source,
  });
  return true;
}

function tryAbandonChallenge(next, source, events) {
  if (source !== 'player' || !canAbandonChallenge(next)) return false;
  const challengeId = next.meta.activeChallenge;

  latchAllAchievements(next);
  next.meta.stats.priorTicks += Math.max(0, next.tick ?? 0);
  next.meta.activeChallenge = null;

  const fresh = createResetRunState(next.meta);
  latchAllAchievements(fresh);
  applyFreshRunToState(next, fresh);

  events.push({
    type: 'CHALLENGE_ABANDONED',
    challengeId,
    source,
  });
  return true;
}

function trySelectCosmetic(next, kind, id, source) {
  if (source !== 'player' || !isCosmeticUnlocked(next, kind, id)) return false;
  if (kind === 'crest' && COSMETIC_CRESTS[id]) {
    if (next.meta.cosmetics.crestId === id) return false;
    next.meta.cosmetics.crestId = id;
    return true;
  }
  if (kind === 'theme' && COSMETIC_THEMES[id]) {
    if (next.meta.cosmetics.themeId === id) return false;
    next.meta.cosmetics.themeId = id;
    return true;
  }
  return false;
}

export function runTick(
  state,
  actions = [],
  autoplay = null,
  initialDerived = null,
  { mutate = false, stepCache = null } = {},
) {
  const next = mutate ? state : cloneState(state);
  const events = [];
  let structureChanged = actions.length > 0;
  let upgradesOrDoctrinesChanged = actions.length > 0;
  let anyCapsChanged = actions.length > 0;
  let anyUnlockOrZeroBuildingChanged = actions.length > 0;
  let anyPolityYieldChanged = actions.length > 0;
  let spaceportBought = actions.length > 0;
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
    } else if (action.type === 'LAUNCH_SPACE_MISSION') {
      tryLaunchSpaceMission(next, action.missionId, 'player', events);
    } else if (action.type === 'RESET_TIMELINE') {
      tryResetTimeline(next, 'player', events);
    } else if (action.type === 'BUY_EPOCH_PERK') {
      tryBuyEpochPerk(next, action.perkId, 'player', events);
    } else if (action.type === 'START_CHALLENGE') {
      tryStartChallenge(next, action.challengeId, 'player', events);
    } else if (action.type === 'COMPLETE_CHALLENGE') {
      tryCompleteChallenge(next, 'player', events);
    } else if (action.type === 'ABANDON_CHALLENGE') {
      tryAbandonChallenge(next, 'player', events);
    } else if (action.type === 'SELECT_COSMETIC') {
      trySelectCosmetic(next, action.kind, action.id, 'player');
    } else if (action.type === 'EPOCH_LEAP') {
      tryEpochLeap(next, action.leapId, autoplay, 'player', events);
    }
  }

  const effectiveAutoplay = isAutoplayDisabled(next) ? null : autoplay;

  if (effectiveAutoplay?.technologies && typeof effectiveAutoplay.technologies === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoTechs != null;
    const techList = usePrefiltered ? initialDerived.pendingAutoTechs : TECH_IDS;
    for (let i = 0; i < techList.length; i += 1) {
      const techId = techList[i];
      if (
        effectiveAutoplay.technologies[techId] === true &&
        (!usePrefiltered || !RESOURCE_GATED_TECH_SET.has(techId) || isTechUnlocked(next, techId)) &&
        tryResearchTech(next, techId, 'autoplay', events)
      ) {
        structureChanged = true;
        anyUnlockOrZeroBuildingChanged = true;
        anyPolityYieldChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = TECH_IDS.indexOf(techId) + 1; j < TECH_IDS.length; j += 1) {
            const extraTechId = TECH_IDS[j];
            if (effectiveAutoplay.technologies[extraTechId] === true) {
              tryResearchTech(next, extraTechId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (effectiveAutoplay?.spaceMissions && typeof effectiveAutoplay.spaceMissions === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoSpaceMissions != null;
    const missionList = usePrefiltered ? initialDerived.pendingAutoSpaceMissions : SPACE_MISSION_IDS;
    for (let i = 0; i < missionList.length; i += 1) {
      const missionId = missionList[i];
      if (
        effectiveAutoplay.spaceMissions[missionId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_SPACE_MISSION_SET.has(missionId) ||
          isSpaceMissionUnlocked(next, missionId)) &&
        tryLaunchSpaceMission(next, missionId, 'autoplay', events)
      ) {
        structureChanged = true;
        anyUnlockOrZeroBuildingChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (
            let j = SPACE_MISSION_IDS.indexOf(missionId) + 1;
            j < SPACE_MISSION_IDS.length;
            j += 1
          ) {
            const extraMissionId = SPACE_MISSION_IDS[j];
            if (effectiveAutoplay.spaceMissions[extraMissionId] === true) {
              tryLaunchSpaceMission(next, extraMissionId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (effectiveAutoplay?.upgrades && typeof effectiveAutoplay.upgrades === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoUpgrades != null;
    const upgradeList = usePrefiltered ? initialDerived.pendingAutoUpgrades : UPGRADE_IDS;
    for (let i = 0; i < upgradeList.length; i += 1) {
      const upgradeId = upgradeList[i];
      if (
        effectiveAutoplay.upgrades[upgradeId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_UPGRADE_SET.has(upgradeId) ||
          isUpgradeUnlocked(next, upgradeId)) &&
        tryBuyUpgrade(next, upgradeId, 'autoplay', events)
      ) {
        structureChanged = true;
        upgradesOrDoctrinesChanged = true;
        anyCapsChanged = true;
        anyUnlockOrZeroBuildingChanged = true;
        anyPolityYieldChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = UPGRADE_IDS.indexOf(upgradeId) + 1; j < UPGRADE_IDS.length; j += 1) {
            const extraUpgradeId = UPGRADE_IDS[j];
            if (effectiveAutoplay.upgrades[extraUpgradeId] === true) {
              tryBuyUpgrade(next, extraUpgradeId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (effectiveAutoplay?.doctrines && typeof effectiveAutoplay.doctrines === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoDoctrines != null;
    const doctrineList = usePrefiltered ? initialDerived.pendingAutoDoctrines : DOCTRINE_IDS;
    for (let i = 0; i < doctrineList.length; i += 1) {
      const doctrineId = doctrineList[i];
      if (
        effectiveAutoplay.doctrines[doctrineId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_DOCTRINE_SET.has(doctrineId) ||
          isDoctrineUnlocked(next, doctrineId)) &&
        tryAdoptDoctrine(next, doctrineId, 'autoplay', events)
      ) {
        structureChanged = true;
        upgradesOrDoctrinesChanged = true;
        anyCapsChanged = true;
        anyUnlockOrZeroBuildingChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = DOCTRINE_IDS.indexOf(doctrineId) + 1; j < DOCTRINE_IDS.length; j += 1) {
            const extraDoctrineId = DOCTRINE_IDS[j];
            if (effectiveAutoplay.doctrines[extraDoctrineId] === true) {
              tryAdoptDoctrine(next, extraDoctrineId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  if (effectiveAutoplay?.diplomacy && typeof effectiveAutoplay.diplomacy === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.pendingAutoPolities != null;
    const polityList = usePrefiltered ? initialDerived.pendingAutoPolities : POLITY_IDS;
    for (let i = 0; i < polityList.length; i += 1) {
      const polityId = polityList[i];
      if (
        effectiveAutoplay.diplomacy[polityId] === true &&
        (!usePrefiltered ||
          !RESOURCE_GATED_POLITY_SET.has(polityId) ||
          isPolityUnlocked(next, polityId)) &&
        tryDiscoverPolity(next, polityId, 'autoplay', events)
      ) {
        structureChanged = true;
        anyUnlockOrZeroBuildingChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (usePrefiltered) {
          for (let j = POLITY_IDS.indexOf(polityId) + 1; j < POLITY_IDS.length; j += 1) {
            const extraPolityId = POLITY_IDS[j];
            if (effectiveAutoplay.diplomacy[extraPolityId] === true) {
              tryDiscoverPolity(next, extraPolityId, 'autoplay', events);
            }
          }
          break;
        }
      }
    }
  }

  let postBuildingCosts = null;
  let postEmbassyCosts = null;
  let postBuildingCostEntries = null;
  let postEmbassyCostEntries = null;
  const notePurchasedBuilding = (bId, prevOwned) => {
    if (CAP_AFFECTING_BUILDING_SET.has(bId)) anyCapsChanged = true;
    if (bId === 'tradeShip') anyPolityYieldChanged = true;
    if (bId === 'spaceport') spaceportBought = true;
    if (prevOwned <= 0 || prevOwned < (BUILDING_MAX_REQUIRED_COUNT[bId] ?? 0)) {
      anyUnlockOrZeroBuildingChanged = true;
    }
    if (upgradesOrDoctrinesChanged || !initialDerived?.buildingCosts) return;
    if (!postBuildingCosts) {
      postBuildingCosts = { ...initialDerived.buildingCosts };
      postBuildingCostEntries = initialDerived.buildingCostEntries
        ? { ...initialDerived.buildingCostEntries }
        : null;
    }
    const nextCost = getBuildingCost(bId, next.buildings[bId] ?? 0, next);
    postBuildingCosts[bId] = nextCost;
    if (postBuildingCostEntries) postBuildingCostEntries[bId] = Object.entries(nextCost);
    if (bId === 'spaceport') {
      for (let k = 0; k < BUILDING_IDS.length; k += 1) {
        const spaceId = BUILDING_IDS[k];
        if (BUILDINGS[spaceId].domain === 'space' && BUILDINGS[spaceId].zone !== 'ground') {
          const sCost = getBuildingCost(spaceId, next.buildings[spaceId] ?? 0, next);
          postBuildingCosts[spaceId] = sCost;
          if (postBuildingCostEntries) postBuildingCostEntries[spaceId] = Object.entries(sCost);
        }
      }
    }
  };

  if (effectiveAutoplay?.buildings && typeof effectiveAutoplay.buildings === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.enabledAutoBuildings != null;
    const buildingList = usePrefiltered ? initialDerived.enabledAutoBuildings : BUILDING_IDS;
    for (let i = 0; i < buildingList.length; i += 1) {
      const buildingId = buildingList[i];
      if (effectiveAutoplay.buildings[buildingId] !== true) continue;
      if (!usePrefiltered && isBuildingAtCapacity(next, buildingId)) continue;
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
            !upgradesOrDoctrinesChanged && (postBuildingCosts || initialDerived?.buildingCosts)
              ? (postBuildingCosts ?? initialDerived.buildingCosts)[buildingId]
              : getBuildingCost(buildingId, owned, next),
          );
      if (
        affordable &&
        !wouldBuildingMakeRateNegative(next, buildingId, effectiveAutoplay, buildingDerived) &&
        !wouldBuildingCauseBrownout(next, buildingId, effectiveAutoplay, buildingDerived) &&
        tryBuyBuilding(next, buildingId, 'autoplay', events)
      ) {
        structureChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        notePurchasedBuilding(buildingId, owned);
        if (usePrefiltered) {
          let fallbackStartIdx = BUILDING_IDS.indexOf(buildingId) + 1;
          if (!anyUnlockOrZeroBuildingChanged && !anyCapsChanged && !spaceportBought) {
            for (let j = i + 1; j < buildingList.length; j += 1) {
              const extraId = buildingList[j];
              if (
                effectiveAutoplay.buildings[extraId] !== true ||
                (RESOURCE_GATED_BUILDING_SET.has(extraId) && !isBuildingUnlocked(next, extraId))
              ) {
                continue;
              }
              const extraOwned = next.buildings[extraId] ?? 0;
              const extraCost =
                postBuildingCosts?.[extraId] ?? getBuildingCost(extraId, extraOwned, next);
              if (
                canAfford(next, extraCost) &&
                !wouldBuildingMakeRateNegative(next, extraId, effectiveAutoplay, null) &&
                !wouldBuildingCauseBrownout(next, extraId, effectiveAutoplay, null) &&
                tryBuyBuilding(next, extraId, 'autoplay', events)
              ) {
                notePurchasedBuilding(extraId, extraOwned);
                if (anyUnlockOrZeroBuildingChanged || anyCapsChanged || spaceportBought) {
                  fallbackStartIdx = BUILDING_IDS.indexOf(extraId) + 1;
                  break;
                }
              }
            }
          }
          if (anyUnlockOrZeroBuildingChanged || anyCapsChanged || spaceportBought) {
            for (let j = fallbackStartIdx; j < BUILDING_IDS.length; j += 1) {
              const extraId = BUILDING_IDS[j];
              if (
                effectiveAutoplay.buildings[extraId] !== true ||
                isBuildingAtCapacity(next, extraId) ||
                !isBuildingUnlocked(next, extraId)
              ) {
                continue;
              }
              const extraOwned = next.buildings[extraId] ?? 0;
              const extraCost =
                postBuildingCosts?.[extraId] ?? getBuildingCost(extraId, extraOwned, next);
              if (
                canAfford(next, extraCost) &&
                !wouldBuildingMakeRateNegative(next, extraId, effectiveAutoplay, null) &&
                !wouldBuildingCauseBrownout(next, extraId, effectiveAutoplay, null) &&
                tryBuyBuilding(next, extraId, 'autoplay', events)
              ) {
                notePurchasedBuilding(extraId, extraOwned);
              }
            }
          }
          break;
        }
      }
    }
  }

  if (effectiveAutoplay?.embassies && typeof effectiveAutoplay.embassies === 'object') {
    const usePrefiltered = !structureChanged && initialDerived?.enabledAutoEmbassies != null;
    const embassyList = usePrefiltered ? initialDerived.enabledAutoEmbassies : POLITY_IDS;
    for (let i = 0; i < embassyList.length; i += 1) {
      const polityId = embassyList[i];
      if (
        effectiveAutoplay.embassies[polityId] !== true ||
        (!usePrefiltered && !isPolityDiscovered(next, polityId))
      ) {
        continue;
      }
      const embassies = Math.max(0, next.diplomacy?.polities?.[polityId]?.embassies ?? 0);
      const embassyCostEntries =
        !structureChanged && initialDerived?.embassyCostEntries
          ? initialDerived.embassyCostEntries[polityId]
          : null;
      const affordable = embassyCostEntries
        ? canAffordEntries(next, embassyCostEntries)
        : canAfford(
            next,
            !upgradesOrDoctrinesChanged && (postEmbassyCosts || initialDerived?.embassyCosts)
              ? (postEmbassyCosts ?? initialDerived.embassyCosts)[polityId]
              : getEmbassyCost(polityId, embassies),
          );
      if (affordable && tryBuildEmbassy(next, polityId, 'autoplay', events)) {
        structureChanged = true;
        anyPolityYieldChanged = true;
        ratesDirty = true;
        resourcesChanged = true;
        if (!upgradesOrDoctrinesChanged && initialDerived?.embassyCosts) {
          postEmbassyCosts ??= { ...initialDerived.embassyCosts };
          postEmbassyCostEntries ??= initialDerived.embassyCostEntries
            ? { ...initialDerived.embassyCostEntries }
            : null;
          const nextEmbCost = getEmbassyCost(polityId, next.diplomacy.polities[polityId].embassies);
          postEmbassyCosts[polityId] = nextEmbCost;
          if (postEmbassyCostEntries) postEmbassyCostEntries[polityId] = Object.entries(nextEmbCost);
        }
        if (usePrefiltered) {
          for (let j = POLITY_IDS.indexOf(polityId) + 1; j < POLITY_IDS.length; j += 1) {
            const extraId = POLITY_IDS[j];
            if (
              effectiveAutoplay.embassies[extraId] === true &&
              tryBuildEmbassy(next, extraId, 'autoplay', events) &&
              postEmbassyCosts
            ) {
              const extraEmbCost = getEmbassyCost(extraId, next.diplomacy.polities[extraId].embassies);
              postEmbassyCosts[extraId] = extraEmbCost;
              if (postEmbassyCostEntries) postEmbassyCostEntries[extraId] = Object.entries(extraEmbCost);
            }
          }
          break;
        }
      }
    }
  }

  if (
    effectiveAutoplay?.civic?.holdFestival === true &&
    (structureChanged || initialDerived?.hasAutoFestival !== false) &&
    canAutoplayHoldFestival(next, !structureChanged && initialDerived ? initialDerived : null) &&
    tryHoldFestival(next, 'autoplay', events)
  ) {
    structureChanged = true;
    ratesDirty = true;
    resourcesChanged = true;
  }

  if (structureChanged) {
    syncStructuralMeta(next);
  }

  if (stepCache && structureChanged) {
    initialDerived = stepCache.syncStructural(next);
    structureChanged = false;
    upgradesOrDoctrinesChanged = false;
    anyCapsChanged = false;
    anyUnlockOrZeroBuildingChanged = false;
    anyPolityYieldChanged = false;
    spaceportBought = false;
    ratesDirty = false;
    postBuildingCosts = null;
    postEmbassyCosts = null;
    postBuildingCostEntries = null;
    postEmbassyCostEntries = null;
  }

  let capsDirty = anyCapsChanged;
  let cachedCaps = !capsDirty && initialDerived ? initialDerived.caps : null;
  const getCurrentCaps = () => {
    if (capsDirty || !cachedCaps) {
      cachedCaps = getResourceCaps(next);
      capsDirty = false;
    }
    return cachedCaps;
  };

  let tickCaps = null;
  let tickEnergy = null;
  let tickMultipliers = null;
  let tickBuildingProd = null;
  let tickBaseRates = null;
  let tickBaseRatesLuxuryMask = null;
  let tickJobMultipliers = null;
  let tickPopulation = null;
  let tickDoctrineMoraleBonus = null;
  let tickBuildingMoraleBonus = null;
  let tickMoralePenaltyReduction = null;
  let tickFoodUpkeepReduction = null;
  let tickLuxuryUpkeepReduction = null;
  let tickSeasonalFoodMultiplier = null;
  let tickFestivalActive = null;

  if (!stepCache && (structureChanged || ratesDirty)) {
    tickCaps = getCurrentCaps();
    tickEnergy = getEnergyContext(next);
    tickMultipliers = getResourceMultipliers(next, { energy: tickEnergy });
    tickPopulation = getPopulation(next);
    tickJobMultipliers =
      !upgradesOrDoctrinesChanged && initialDerived?.jobMultipliers
        ? initialDerived.jobMultipliers
        : getJobMultipliers(next);
    tickBuildingProd =
      !upgradesOrDoctrinesChanged && initialDerived?.buildingProd
        ? initialDerived.buildingProd
        : null;
    tickDoctrineMoraleBonus =
      !upgradesOrDoctrinesChanged && initialDerived
        ? initialDerived.doctrineMoraleBonus
        : getDoctrineMoraleBonus(next);
    tickSeasonalFoodMultiplier = getSeasonalFoodContext(next).foodMultiplier;
    tickBuildingMoraleBonus = getBuildingMoraleBonus(next);
    tickMoralePenaltyReduction = getMoralePenaltyReduction(next);
    tickFoodUpkeepReduction = getFoodUpkeepReduction(next);
    tickLuxuryUpkeepReduction = getLuxuryUpkeepReduction(next);
    tickFestivalActive = isFestivalActive(next);
  }

  if (
    effectiveAutoplay?.jobs &&
    typeof effectiveAutoplay.jobs === 'object' &&
    (structureChanged ||
      (initialDerived?.hasAutoJobs !== false && initialDerived?.jobsBalanced !== true))
  ) {
    const jobDerived =
      stepCache || (!structureChanged && !ratesDirty)
        ? initialDerived?.jobDerived ?? initialDerived
        : {
            caps: tickCaps,
            energy: tickEnergy,
            multipliers: tickMultipliers,
            buildingProd: tickBuildingProd,
            jobMultipliers: tickJobMultipliers,
            population: tickPopulation,
            doctrineMoraleBonus: tickDoctrineMoraleBonus,
            buildingMoraleBonus: tickBuildingMoraleBonus,
            moralePenaltyReduction: tickMoralePenaltyReduction,
            foodUpkeepReduction: tickFoodUpkeepReduction,
            luxuryUpkeepReduction: tickLuxuryUpkeepReduction,
            seasonalFoodMultiplier: tickSeasonalFoodMultiplier,
            festivalActive: tickFestivalActive,
          };
    if (runAutoplayJobs(next, effectiveAutoplay, events, jobDerived)) {
      if (stepCache) {
        initialDerived = stepCache.syncJobsChanged(next);
      } else {
        ratesDirty = true;
      }
    } else if (stepCache) {
      stepCache.markJobsBalanced();
    }
  }

  if (!stepCache && (structureChanged || ratesDirty)) {
    tickBaseRates = getBaseResourceRates(next, {
      energy: tickEnergy,
      multipliers: tickMultipliers,
      buildingProd: tickBuildingProd,
      jobMultipliers: tickJobMultipliers,
      population: tickPopulation,
      doctrineMoraleBonus: tickDoctrineMoraleBonus,
      buildingMoraleBonus: tickBuildingMoraleBonus,
      moralePenaltyReduction: tickMoralePenaltyReduction,
      foodUpkeepReduction: tickFoodUpkeepReduction,
      luxuryUpkeepReduction: tickLuxuryUpkeepReduction,
      seasonalFoodMultiplier: tickSeasonalFoodMultiplier,
      festivalActive: tickFestivalActive,
    });
    tickBaseRatesLuxuryMask = getActiveLuxuryMask(next);
  }

  if (
    effectiveAutoplay?.activeBuildings &&
    typeof effectiveAutoplay.activeBuildings === 'object' &&
    (structureChanged ||
      ratesDirty ||
      (initialDerived?.hasAutoActiveBuildings !== false &&
        initialDerived?.activeBuildingsBalanced !== true))
  ) {
    const activeDerived =
      stepCache || (!structureChanged && !ratesDirty)
        ? initialDerived?.activeDerived ?? initialDerived
        : {
            caps: tickCaps,
            energy: tickEnergy,
            multipliers: tickMultipliers,
            buildingProd: tickBuildingProd,
            baseRates: tickBaseRates,
          };
    const preActiveEventsLen = events.length;
    if (runAutoplayActiveBuildings(next, effectiveAutoplay, events, activeDerived)) {
      let energyOrGlobalToggled = false;
      for (let i = preActiveEventsLen; i < events.length; i += 1) {
        if (ENERGY_OR_GLOBAL_TOGGLEABLE_SET.has(events[i].buildingId)) {
          energyOrGlobalToggled = true;
          break;
        }
      }
      if (stepCache) {
        initialDerived = stepCache.syncActiveBuildingsChanged(next, energyOrGlobalToggled);
      } else {
        ratesDirty = true;
        if (energyOrGlobalToggled) {
          tickEnergy = null;
          tickMultipliers = null;
          tickBaseRates = null;
        }
      }
    } else if (stepCache) {
      stepCache.markActiveBuildingsBalanced();
    }
  }

  const reusableMultipliers =
    !structureChanged && initialDerived ? initialDerived.multipliers : null;

  const tradeList =
    !structureChanged && initialDerived?.enabledAutoTrades != null
      ? initialDerived.enabledAutoTrades
      : effectiveAutoplay?.trades &&
          typeof effectiveAutoplay.trades === 'object' &&
          AUTOPLAY_POLITY_IDS.some((id) => effectiveAutoplay.trades[id] === true)
        ? AUTOPLAY_POLITY_IDS
        : [];
  const recipeList =
    !structureChanged && initialDerived?.enabledAutoRecipes != null
      ? initialDerived.enabledAutoRecipes
      : effectiveAutoplay?.recipes && typeof effectiveAutoplay.recipes === 'object'
        ? AUTOPLAY_RECIPE_IDS
        : [];
  const expList =
    !structureChanged && initialDerived?.enabledAutoExpeditions != null
      ? initialDerived.enabledAutoExpeditions
      : effectiveAutoplay?.expeditions &&
          typeof effectiveAutoplay.expeditions === 'object' &&
          EXPEDITION_IDS.some((id) => effectiveAutoplay.expeditions[id] === true)
        ? EXPEDITION_IDS
        : [];
  let hasReserveSafeAutoExpedition = false;
  if (!structureChanged && initialDerived?.hasReserveSafeAutoExpedition !== undefined) {
    hasReserveSafeAutoExpedition = initialDerived.hasReserveSafeAutoExpedition;
  } else {
    for (let i = 0; i < expList.length; i += 1) {
      const expId = expList[i];
      if (effectiveAutoplay?.expeditions?.[expId] === true && EXPEDITIONS[expId]?.reserveSafe === true) {
        hasReserveSafeAutoExpedition = true;
        break;
      }
    }
  }

  let flowBaseReserves = null;
  let flowUnlockReserves = null;
  let flowFestivalThreshold = null;
  let flowRecipeReserves = null;

  if (tradeList.length > 0 || recipeList.length > 0 || hasReserveSafeAutoExpedition) {
    const canReuseFlowSubcontexts =
      !structureChanged && !capsDirty && !anyPolityYieldChanged && initialDerived != null;
    const flowCaps = getCurrentCaps();
    const activeBuildingCosts = !upgradesOrDoctrinesChanged
      ? (postBuildingCosts ?? initialDerived?.buildingCosts ?? null)
      : null;
    const activeBuildingCostEntries = !upgradesOrDoctrinesChanged
      ? (postBuildingCostEntries ?? initialDerived?.buildingCostEntries ?? null)
      : null;
    const activeEmbassyCosts = !upgradesOrDoctrinesChanged
      ? (postEmbassyCosts ?? initialDerived?.embassyCosts ?? null)
      : null;
    const activeEmbassyCostEntries = !upgradesOrDoctrinesChanged
      ? (postEmbassyCostEntries ?? initialDerived?.embassyCostEntries ?? null)
      : null;
    const activeUnlockedBuildings =
      !anyUnlockOrZeroBuildingChanged && initialDerived?.unlockedBuildings
        ? initialDerived.unlockedBuildings
        : null;
    const canReuseUnlockReserves =
      !anyUnlockOrZeroBuildingChanged && !anyCapsChanged && !spaceportBought && initialDerived;

    const unlockReserves = canReuseFlowSubcontexts && initialDerived.unlockReserves
      ? initialDerived.unlockReserves
      : canReuseUnlockReserves && initialDerived.unlockReserves
        ? initialDerived.unlockReserves
        : getAutoplayUnlockReserves(next, flowCaps, {
            buildingCosts: activeBuildingCosts,
            unlockedBuildings: activeUnlockedBuildings,
          });
    const baseReserves = canReuseFlowSubcontexts && initialDerived.reserves
      ? initialDerived.reserves
      : !structureChanged && initialDerived?.reserves
        ? initialDerived.reserves
        : getAutoplayRecipeInputReserves(next, flowCaps, {
            buildingCosts: activeBuildingCosts,
            buildingCostEntries: activeBuildingCostEntries,
            embassyCosts: activeEmbassyCosts,
            embassyCostEntries: activeEmbassyCostEntries,
            unlockReserves,
            unlockedBuildings: activeUnlockedBuildings,
          });
    const festivalThreshold = canReuseFlowSubcontexts && initialDerived.festivalThreshold
      ? initialDerived.festivalThreshold
      : canReuseUnlockReserves && initialDerived.festivalThreshold
        ? initialDerived.festivalThreshold
        : getAutoplayFestivalThresholdCost(next, flowCaps, unlockReserves, {
            buildingCosts: activeBuildingCosts,
          });
    const recipeReserves = canReuseFlowSubcontexts && initialDerived.recipeReserves
      ? initialDerived.recipeReserves
      : !structureChanged && initialDerived?.recipeReserves
        ? initialDerived.recipeReserves
        : applyPendingFestivalReserve(next, effectiveAutoplay, flowCaps, baseReserves, festivalThreshold);
    flowBaseReserves = baseReserves;
    flowUnlockReserves = unlockReserves;
    flowFestivalThreshold = festivalThreshold;
    flowRecipeReserves = recipeReserves;

    let activeTradeYields =
      !anyPolityYieldChanged && initialDerived?.polityTradeYields
        ? initialDerived.polityTradeYields
        : null;
    let activeTradeThresholds =
      !structureChanged && !capsDirty ? (initialDerived?.tradeThresholds ?? null) : null;

    if (tradeList.length > 0) {
      const tradeDerived =
        canReuseFlowSubcontexts && initialDerived.tradeDerived
          ? initialDerived.tradeDerived
          : (() => {
              const reuseTradeTables = !structureChanged && !capsDirty && initialDerived;
              if (!activeTradeYields) {
                activeTradeYields = Object.fromEntries(
                  AUTOPLAY_POLITY_IDS.map((id) => [id, getPolityTradeYields(next, id)]),
                );
              }
              if (!activeTradeThresholds) {
                activeTradeThresholds = buildTradeThresholds(next, flowCaps, recipeReserves);
              }
              return {
                caps: flowCaps,
                reserves: recipeReserves,
                baseReserves,
                unlockReserves,
                autoplay: effectiveAutoplay,
                polityTradeYields: activeTradeYields,
                tradeThresholds: activeTradeThresholds,
                tradeThresholdEntries: reuseTradeTables ? initialDerived.tradeThresholdEntries : null,
                prefilteredTrades: !structureChanged && initialDerived?.enabledAutoTrades != null,
                preValidated: true,
              };
            })();
      for (let i = 0; i < tradeList.length; i += 1) {
        const polityId = tradeList[i];
        if (tradeDerived.prefilteredTrades !== true && effectiveAutoplay.trades[polityId] !== true) continue;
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
      let recipeDerived =
        canReuseFlowSubcontexts && initialDerived.recipeDerived
          ? initialDerived.recipeDerived
          : (() => {
              const craftMultiplier =
                !structureChanged && initialDerived?.craftMultiplier != null
                  ? initialDerived.craftMultiplier
                  : getCraftMultiplier(
                      next,
                      tickEnergy || tickJobMultipliers
                        ? {
                            energy: tickEnergy ?? undefined,
                            jobMultipliers: tickJobMultipliers ?? undefined,
                          }
                        : null,
                    );
              const reuseRecipeTables = !structureChanged && !capsDirty && initialDerived;
              let activeRecipeInputs = reuseRecipeTables ? initialDerived.recipeInputs : null;
              if (!activeRecipeInputs) {
                if (!upgradesOrDoctrinesChanged && initialDerived?.recipeInputs) {
                  activeRecipeInputs = initialDerived.recipeInputs;
                } else {
                  activeRecipeInputs = {};
                  for (let i = 0; i < RECIPE_IDS.length; i += 1) {
                    const rId = RECIPE_IDS[i];
                    activeRecipeInputs[rId] = getRecipeInputs(next, rId);
                  }
                }
              }
              let activeRecipeOutputs = reuseRecipeTables ? initialDerived.recipeOutputs : null;
              let canReuseOutputEntries = reuseRecipeTables;
              if (!activeRecipeOutputs) {
                if (
                  !capsDirty &&
                  initialDerived?.recipeOutputs &&
                  craftMultiplier === initialDerived.craftMultiplier
                ) {
                  activeRecipeOutputs = initialDerived.recipeOutputs;
                  canReuseOutputEntries = true;
                } else {
                  activeRecipeOutputs = {};
                  const craftDerived = { craftMultiplier };
                  for (let i = 0; i < RECIPE_IDS.length; i += 1) {
                    const rId = RECIPE_IDS[i];
                    activeRecipeOutputs[rId] = getRecipeOutputs(next, rId, craftDerived);
                  }
                }
              }
              const activeRecipeThresholds = reuseRecipeTables
                ? initialDerived.recipeThresholds
                : buildRecipeThresholds(
                    next,
                    flowCaps,
                    recipeReserves,
                    unlockReserves,
                    activeRecipeInputs,
                    baseReserves,
                  );
              return {
                caps: flowCaps,
                reserves: recipeReserves,
                baseReserves,
                unlockReserves,
                festivalThreshold,
                craftMultiplier,
                autoplay: effectiveAutoplay,
                polityTradeYields: activeTradeYields,
                tradeThresholds: activeTradeThresholds,
                recipeInputs: activeRecipeInputs,
                recipeInputEntries:
                  !upgradesOrDoctrinesChanged && initialDerived?.recipeInputEntries
                    ? initialDerived.recipeInputEntries
                    : null,
                recipeOutputs: activeRecipeOutputs,
                recipeOutputEntries: canReuseOutputEntries
                  ? initialDerived?.recipeOutputEntries
                  : null,
                recipeThresholds: activeRecipeThresholds,
                recipeThresholdEntries: reuseRecipeTables
                  ? initialDerived.recipeThresholdEntries
                  : null,
                prefilteredRecipes: !structureChanged && initialDerived?.enabledAutoRecipes != null,
                preValidated: true,
              };
            })();
      const preSteelPlateNeed = getPreSteelPlateCraftNeed(next, effectiveAutoplay, recipeDerived);
      if (preSteelPlateNeed > 0) {
        const safePlateCount = Math.min(
          preSteelPlateNeed,
          getAutoplayRecipeCraftCount(next, 'craftPlate', recipeDerived),
        );
        if (
          safePlateCount > 0 &&
          tryCraftRecipe(next, 'craftPlate', 'autoplay', events, safePlateCount, recipeDerived)
        ) {
          resourcesChanged = true;
        }
      }
      for (let i = 0; i < recipeList.length; i += 1) {
        const recipeId = recipeList[i];
        if (recipeDerived.prefilteredRecipes !== true && effectiveAutoplay.recipes[recipeId] !== true) {
          continue;
        }
        const craftCount = getAutoplayRecipeCraftCount(next, recipeId, recipeDerived);
        if (
          craftCount > 0 &&
          tryCraftRecipe(next, recipeId, 'autoplay', events, craftCount, recipeDerived)
        ) {
          resourcesChanged = true;
          if (CAP_BONUS_RECIPE_IDS.has(recipeId) && !initialDerived?.capBonusMaxed) {
            if (stepCache) {
              stepCache.refreshCaps(next);
              initialDerived = stepCache.prepare(next);
              cachedCaps = initialDerived.caps;
              capsDirty = false;
              recipeDerived = initialDerived.recipeDerived;
            } else {
              capsDirty = true;
            }
          }
        }
      }
    }
  }

  if (expList.length > 0) {
    const usePrefiltered = !structureChanged && initialDerived?.enabledAutoExpeditions != null;
    const expCaps = getCurrentCaps();
    const expDerived =
      !structureChanged && !capsDirty && initialDerived?.expDerived
        ? initialDerived.expDerived
        : hasReserveSafeAutoExpedition
          ? {
              caps: expCaps,
              reserves: flowRecipeReserves,
              baseReserves: flowBaseReserves,
              unlockReserves: flowUnlockReserves,
              festivalThreshold: flowFestivalThreshold,
              expeditionThresholds:
                !structureChanged && !capsDirty ? initialDerived?.expeditionThresholds : null,
              autoplay: effectiveAutoplay,
            }
          : { caps: expCaps };
    const launchDerived =
      !structureChanged && !capsDirty && initialDerived?.launchDerived
        ? initialDerived.launchDerived
        : {
            caps: expCaps,
            expeditionYields: !structureChanged ? initialDerived?.expeditionYields : null,
          };
    for (let i = 0; i < expList.length; i += 1) {
      const expeditionId = expList[i];
      if (
        (!usePrefiltered && effectiveAutoplay.expeditions[expeditionId] !== true) ||
        (usePrefiltered &&
          RESOURCE_GATED_EXPEDITION_SET.has(expeditionId) &&
          !isExpeditionUnlocked(next, expeditionId))
      ) {
        continue;
      }
      const launchCount = getAutoplayExpeditionLaunchCount(next, expeditionId, expDerived);
      if (
        launchCount > 0 &&
        tryLaunchExpedition(next, expeditionId, 'autoplay', events, launchDerived, launchCount)
      ) {
        resourcesChanged = true;
      }
    }
  }

  let faithTierOrDoctrineChanged = false;
  if (
    effectiveAutoplay?.civic?.consecrateFaith === true &&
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
        faithTierOrDoctrineChanged = true;
        syncStructuralMeta(next);
        if (stepCache) {
          initialDerived = stepCache.syncStructural(next);
          cachedCaps = initialDerived.caps;
          capsDirty = false;
        } else {
          structureChanged = true;
          ratesDirty = true;
        }
      }
    }
  }

  let starved = false;
  let activeEntriesToAdvance = null;
  let finalCaps = null;
  let finalRates = null;
  const luxuryChanged =
    initialLuxuryMask !== null && getActiveLuxuryMask(next) !== initialLuxuryMask;

  if (stepCache && !structureChanged && !ratesDirty && initialDerived) {
    if (
      luxuryChanged ||
      (resourcesChanged &&
        initialDerived.anyActiveToggleable &&
        initialDerived.hasSameToggleableOutputFullMask?.(next) === false)
    ) {
      initialDerived = stepCache.prepare(next);
    }
    starved =
      initialDerived.anyActiveToggleable === false || initialDerived.toggleableCanStarve === false
        ? false
        : resolveStarvingBuildings(next, events, {
            caps: initialDerived.caps,
            energy: initialDerived.energy,
            multipliers: initialDerived.multipliers,
            baseRates: initialDerived.baseRates,
            buildingProd: initialDerived.buildingProd,
          });
    if (starved) {
      stepCache.markStructural();
      const postStarveDerived = stepCache.syncStructural(next);
      finalCaps = postStarveDerived.caps;
      activeEntriesToAdvance = postStarveDerived.activeRateEntries;
    } else {
      activeEntriesToAdvance = initialDerived.activeRateEntries;
    }
  } else {
    const caps = getCurrentCaps();
    let energy =
      !structureChanged && initialDerived?.energy
        ? initialDerived.energy
        : (tickEnergy ?? getEnergyContext(next));
    let multipliers =
      reusableMultipliers ?? tickMultipliers ?? getResourceMultipliers(next, { energy });
    const baseRatesValid =
      !structureChanged && !ratesDirty && !luxuryChanged && initialDerived?.baseRates != null;
    const tickBaseValid =
      !baseRatesValid &&
      tickBaseRates !== null &&
      !faithTierOrDoctrineChanged &&
      getActiveLuxuryMask(next) === tickBaseRatesLuxuryMask;
    let endBaseRates = baseRatesValid
      ? initialDerived.baseRates
      : (tickBaseValid ? tickBaseRates : null);

    const buildingProdCache =
      (!structureChanged || !upgradesOrDoctrinesChanged) && initialDerived?.buildingProd
        ? initialDerived.buildingProd
        : null;
    const sameOutputMask =
      !structureChanged &&
      !ratesDirty &&
      !luxuryChanged &&
      initialDerived != null &&
      (!resourcesChanged || initialDerived.hasSameToggleableOutputFullMask?.(next) === true);
    if (endBaseRates === null) {
      endBaseRates = getBaseResourceRates(next, {
        energy,
        multipliers,
        buildingProd: buildingProdCache,
      });
    }
    starved =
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
      if (
        sameOutputMask ||
        !resourcesChanged ||
        (!structureChanged && !ratesDirty && initialDerived?.anyActiveToggleable === false)
      ) {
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

    finalCaps = caps;
    if (canReuseToggleableRates && initialDerived?.activeRateEntries) {
      activeEntriesToAdvance = initialDerived.activeRateEntries;
    } else {
      finalRates = canReuseToggleableRates
        ? initialDerived.rates
        : getResourceRates(next, {
            caps,
            energy,
            multipliers,
            baseRates: endBaseRates,
            buildingProd: buildingProdCache,
          });
    }
  }

  const nextResources = next.resources;
  if (activeEntriesToAdvance) {
    for (let i = 0; i < activeEntriesToAdvance.length; i += 1) {
      const entry = activeEntriesToAdvance[i];
      const resourceId = entry[0];
      const perTick = entry[1];
      const cap = entry[2];
      const before = nextResources[resourceId] ?? 0;
      if (
        (perTick > 0 && before === cap) ||
        (perTick < 0 && before === 0) ||
        (perTick === 0 && before >= 0 && before <= cap)
      ) {
        continue;
      }
      nextResources[resourceId] = roundResource(clamp(before + perTick, 0, cap));
    }
  } else {
    for (const resourceId in finalRates) {
      const perSecond = finalRates[resourceId];
      const before = nextResources[resourceId] ?? 0;
      const cap = finalCaps[resourceId] ?? Infinity;
      if (
        (perSecond > 0 && before === cap) ||
        (perSecond < 0 && before === 0) ||
        (perSecond === 0 && before >= 0 && before <= cap)
      ) {
        continue;
      }
      const perTick = perSecond / TICKS_PER_SECOND;
      nextResources[resourceId] = roundResource(clamp(before + perTick, 0, cap));
    }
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
