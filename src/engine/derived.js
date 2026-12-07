import {
  ACHIEVEMENTS,
  BASE_MORALE,
  BROWNOUT_MIN_EFFICIENCY,
  BUILDINGS,
  CHALLENGES,
  CHRONO_ANCHOR_CARRY_OVER_SOFT_CAP,
  COMPENDIUM_SCIENCE_CAP_MAX_RATIO,
  COMPENDIUM_SCIENCE_CAP_PER_UNIT,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  DEVOTION_TIERS,
  DOCTRINES,
  EMBASSY_YIELD_BONUS_PER_LEVEL,
  EPOCH_LEAP_COST_RATIO,
  EPOCH_LEAP_MAX_SCALING_STEPS,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  ERAS,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_MORALE_BONUS,
  FOOD_UPKEEP_REDUCTION_SOFT_CAP,
  GAME_STATE_VERSION,
  JOBS,
  LAUNCH_COST_REDUCTION_SOFT_CAP,
  LEGACY_ERA_BONUSES,
  LEGACY_PER_DEVOTION_TIER,
  LEGACY_PER_SPACE_MISSION,
  LEGACY_POPULATION_THRESHOLD,
  LEGACY_PROD_ASYMPTOTIC_EXTRA,
  LEGACY_PROD_BONUS_PER_POINT,
  LEGACY_PROD_LINEAR_CAP,
  LEGACY_TECHS_PER_POINT,
  LUXURY_UPKEEP_REDUCTION_SOFT_CAP,
  MIN_MANUAL_CONSECRATE_FAITH,
  MIN_MORALE,
  MORALE_PENALTY_REDUCTION_SOFT_CAP,
  OVERPOPULATION_FREE_SETTLERS,
  OVERPOPULATION_MORALE_PENALTY_PER_SETTLER,
  POLITIES,
  RECIPES,
  RESOURCES,
  SEASONS,
  SECONDS_PER_GAME_DAY,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  SPACE_MISSIONS,
  STANDING_TIERS,
  TECH_COST_DISCOUNT_SOFT_CAP,
  TECHNOLOGIES,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
  TICKS_PER_YEAR,
  TRADE_SHIP_BASE_YIELD_BONUS,
  UPGRADES,
  WEATHER_CYCLE,
  WEATHER_STATES,
} from './definitions.js';
import { EPSILON, clamp, roundResource } from './math.js';
import {
  ACHIEVEMENT_ENTRIES,
  ACHIEVEMENT_IDS,
  BUILDING_BASE_COST_ENTRIES,
  BUILDING_CAPACITY_UPGRADES,
  BUILDING_CONSUMPTION_ENTRIES,
  BUILDING_COST_UPGRADES_BY_BUILDING,
  BUILDING_EFFECT_UPGRADES_BY_BUILDING,
  BUILDING_ENERGY_UPGRADES_BY_BUILDING,
  BUILDING_IDS,
  BUILDING_PRODUCTION_ENTRIES,
  BUILDING_PROD_UPGRADES_BY_BUILDING,
  BUILDING_TRADE_YIELD_UPGRADES,
  CAPACITY_LIMITED_BUILDING_SET,
  CAP_BONUS_RESOURCE_ID_SET,
  CAP_BONUS_RESOURCES,
  CARRY_OVER_BUILDINGS,
  CARRY_OVER_EXCLUDED_RESOURCE_SET,
  CHALLENGE_ENTRIES,
  CHALLENGE_IDS,
  COMPILED_BUILDING_REQUIRES,
  COMPILED_CHALLENGE_GOALS,
  COMPILED_DOCTRINE_REQUIRES,
  COMPILED_EPOCH_LEAP_REQUIRES,
  COMPILED_EXPEDITION_REQUIRES,
  COMPILED_JOB_REQUIRES,
  COMPILED_POLITY_REQUIRES,
  COMPILED_RECIPE_REQUIRES,
  COMPILED_SPACE_MISSION_REQUIRES,
  COMPILED_TECH_REQUIRES,
  COMPILED_UPGRADE_REQUIRES,
  CRAFT_BONUS_BUILDINGS,
  CRAFT_BONUS_JOBS,
  DEVOTION_CONVERSION_UPGRADES,
  DOCTRINE_CRAFT_BONUS,
  DOCTRINE_FOOD_UPKEEP,
  DOCTRINE_IDS,
  DOCTRINE_JOB_MULT,
  DOCTRINE_MORALE_BONUS,
  DOCTRINE_PROD_MULT_INDEXED,
  DOCTRINE_STORAGE_BONUS_BY_BUILDING,
  ENERGY_BUILDINGS,
  EPOCH_PERK_ENTRIES,
  EPOCH_PERK_IDS,
  ERA_IDS,
  ERA_INDEX_BY_ID,
  EXPEDITION_YIELD_ENTRIES,
  EXPEDITION_YIELD_UPGRADES,
  FOOD_UPKEEP_BUILDINGS,
  GLOBAL_PROD_BUILDINGS,
  GLOBAL_STORAGE_BUILDINGS,
  HOUSING_BUILDINGS,
  JOB_ENTRIES_INDEXED,
  JOB_IDS,
  JOB_MULT_UPGRADES,
  LAUNCH_DISCOUNT_BUILDINGS,
  LEAP_COOLDOWN_UPGRADES,
  LUXURY_RESOURCES,
  LUXURY_UPKEEP_BUILDINGS,
  MORALE_BONUS_BUILDINGS,
  MORALE_PENALTY_BUILDINGS,
  MULTIPLIER_BUILDINGS_INDEXED,
  POLITY_EMBASSY_BASE_COST_ENTRIES,
  POLITY_IDS,
  POLITY_TRADE_COST_ENTRIES,
  RATE_AFFECTING_BUILDING_SET,
  RECIPE_INPUT_ENTRIES,
  RECIPE_INPUT_UPGRADES,
  RECIPE_OUTPUT_ENTRIES,
  RESOURCE_BASE_CAPS,
  RESOURCE_COUNT,
  RESOURCE_ENTRIES,
  RESOURCE_IDS,
  RESOURCE_INDEX,
  SEASONAL_MITIGATION_UPGRADES,
  SHIP_HARBOR_STORAGE_UPGRADES,
  SPACE_MISSION_IDS,
  STATIC_PROD_BUILDINGS_INDEXED,
  STORAGE_BUILDINGS_BY_RESOURCE,
  STORAGE_BUILDINGS_INDEXED,
  STORAGE_BONUS_UPGRADES_BY_BUILDING,
  TECH_DISCOUNT_POLITIES,
  TECH_IDS,
  TECH_PROD_MULT_INDEXED,
  TOGGLEABLE_BUILDING_IDS,
  TOGGLEABLE_CONSUMERS_BY_RESOURCE,
  TRADE_YIELD_TECHS,
  compileRequires,
} from './registries.js';

const EMPTY_OBJECT = Object.freeze({});
const COMPILED_ERA_REQUIRES = ERAS.map((era) => compileRequires(era.requires));
const CAP_BONUS_RESOURCES_INDEXED = CAP_BONUS_RESOURCES.map((entry) => ({
  ...entry,
  targetIdx: RESOURCE_INDEX[entry.targetResource],
}));
const _capsBuf = new Float64Array(RESOURCE_COUNT);
const _multBuf = new Float64Array(RESOURCE_COUNT);
const _bProdBuf = new Float64Array(RESOURCE_COUNT);
const _jProdBuf = new Float64Array(RESOURCE_COUNT);

/**
 * Create a fresh, JSON-serializable per-timeline prestige & challenge meta state.
 */
export function createInitialMeta() {
  const perks = {};
  for (let i = 0; i < EPOCH_PERK_IDS.length; i += 1) {
    perks[EPOCH_PERK_IDS[i]] = false;
  }

  const completedChallenges = {};
  for (let i = 0; i < CHALLENGE_IDS.length; i += 1) {
    completedChallenges[CHALLENGE_IDS[i]] = false;
  }

  const achievements = {};
  for (let i = 0; i < ACHIEVEMENT_IDS.length; i += 1) {
    achievements[ACHIEVEMENT_IDS[i]] = false;
  }

  const erasReached = {};
  for (let i = 0; i < ERA_IDS.length; i += 1) {
    erasReached[ERA_IDS[i]] = ERA_IDS[i] === 'era1';
  }

  return {
    resets: 0,
    legacy: 0,
    totalLegacyEarned: 0,
    perks,
    activeChallenge: null,
    completedChallenges,
    achievements,
    cosmetics: {
      crestId: 'none',
      themeId: 'obsidian',
    },
    stats: {
      priorTicks: 0,
      maxPopulation: 0,
      highestEraId: 'era1',
      erasReached,
      bestResetLegacy: 0,
      totalChallengesCompleted: 0,
      totalEpochLeaps: 0,
    },
  };
}

/**
 * Clone a `GameState.meta` object cleanly.
 */
export function cloneMeta(meta) {
  const base = createInitialMeta();
  if (!meta || typeof meta !== 'object') {
    return base;
  }
  for (let i = 0; i < EPOCH_PERK_IDS.length; i += 1) {
    const id = EPOCH_PERK_IDS[i];
    base.perks[id] = meta.perks?.[id] === true;
  }
  for (let i = 0; i < CHALLENGE_IDS.length; i += 1) {
    const id = CHALLENGE_IDS[i];
    base.completedChallenges[id] = meta.completedChallenges?.[id] === true;
  }
  for (let i = 0; i < ACHIEVEMENT_IDS.length; i += 1) {
    const id = ACHIEVEMENT_IDS[i];
    base.achievements[id] = meta.achievements?.[id] === true;
  }
  for (let i = 0; i < ERA_IDS.length; i += 1) {
    const id = ERA_IDS[i];
    base.stats.erasReached[id] = id === 'era1' || meta.stats?.erasReached?.[id] === true;
  }
  base.resets = meta.resets ?? 0;
  base.legacy = meta.legacy ?? 0;
  base.totalLegacyEarned = meta.totalLegacyEarned ?? 0;
  base.activeChallenge =
    typeof meta.activeChallenge === 'string' && CHALLENGES[meta.activeChallenge]
      ? meta.activeChallenge
      : null;
  base.cosmetics.crestId =
    typeof meta.cosmetics?.crestId === 'string' && COSMETIC_CRESTS[meta.cosmetics.crestId]
      ? meta.cosmetics.crestId
      : 'none';
  base.cosmetics.themeId =
    typeof meta.cosmetics?.themeId === 'string' && COSMETIC_THEMES[meta.cosmetics.themeId]
      ? meta.cosmetics.themeId
      : 'obsidian';
  base.stats.priorTicks = meta.stats?.priorTicks ?? 0;
  base.stats.maxPopulation = meta.stats?.maxPopulation ?? 0;
  base.stats.highestEraId =
    typeof meta.stats?.highestEraId === 'string' && ERA_INDEX_BY_ID[meta.stats.highestEraId] !== undefined
      ? meta.stats.highestEraId
      : 'era1';
  base.stats.bestResetLegacy = meta.stats?.bestResetLegacy ?? 0;
  base.stats.totalChallengesCompleted = meta.stats?.totalChallengesCompleted ?? 0;
  base.stats.totalEpochLeaps = meta.stats?.totalEpochLeaps ?? 0;
  return base;
}

/**
 * Create a fresh, JSON-serializable initial GameState.
 */
export function createInitialState(meta = null) {
  const resources = {};
  for (let i = 0; i < RESOURCE_ENTRIES.length; i += 1) {
    const [id, def] = RESOURCE_ENTRIES[i];
    resources[id] = def.initialAmount ?? 0;
  }

  const buildings = {};
  const activeBuildings = {};
  for (let i = 0; i < BUILDING_IDS.length; i += 1) {
    const id = BUILDING_IDS[i];
    buildings[id] = 0;
    if (BUILDINGS[id].toggleable === true) {
      activeBuildings[id] = 0;
    }
  }

  const jobs = {};
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    jobs[JOB_IDS[i]] = 0;
  }

  const technologies = {};
  for (const id in TECHNOLOGIES) {
    technologies[id] = false;
  }

  const upgrades = {};
  for (const id in UPGRADES) {
    upgrades[id] = false;
  }

  const tenets = {};
  for (let i = 0; i < DOCTRINE_IDS.length; i += 1) {
    tenets[DOCTRINE_IDS[i]] = false;
  }

  const polities = {};
  for (let i = 0; i < POLITY_IDS.length; i += 1) {
    polities[POLITY_IDS[i]] = {
      discovered: false,
      embassies: 0,
      trades: 0,
    };
  }

  const missions = {};
  for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
    missions[SPACE_MISSION_IDS[i]] = false;
  }

  return {
    version: GAME_STATE_VERSION,
    tick: 0,
    resources,
    buildings,
    activeBuildings,
    jobs,
    technologies,
    upgrades,
    faith: {
      devotion: 0,
      tenets,
    },
    buffs: {
      festivalUntilTick: 0,
    },
    diplomacy: {
      polities,
    },
    space: {
      missions,
    },
    chronology: {
      leapsPerformed: 0,
      leapCooldownUntilTick: 0,
    },
    meta: meta ? cloneMeta(meta) : createInitialMeta(),
  };
}

/**
 * Create a fresh run state preserving `meta`, applying any owned head-start Epoch Perks
 * and optional Chrono-Anchor carry-over resources, clamped to active challenge/storage caps.
 */
export function createResetRunState(meta, carryOver = null) {
  const next = createInitialState(meta);
  for (let i = 0; i < EPOCH_PERK_ENTRIES.length; i += 1) {
    const [perkId, def] = EPOCH_PERK_ENTRIES[i];
    if (next.meta.perks[perkId] !== true || !def.headStart) continue;
    const hs = def.headStart;
    if (hs.resources) {
      for (const [resId, amount] of Object.entries(hs.resources)) {
        if (next.resources[resId] !== undefined) {
          next.resources[resId] = roundResource(next.resources[resId] + amount);
        }
      }
    }
    if (hs.buildings) {
      for (const [bId, count] of Object.entries(hs.buildings)) {
        if (next.buildings[bId] !== undefined) {
          next.buildings[bId] = Math.max(next.buildings[bId], count);
        }
      }
    }
    if (hs.technologies) {
      for (let j = 0; j < hs.technologies.length; j += 1) {
        const techId = hs.technologies[j];
        if (next.technologies[techId] !== undefined) {
          next.technologies[techId] = true;
        }
      }
    }
  }
  if (carryOver?.resources) {
    for (const [resId, amount] of Object.entries(carryOver.resources)) {
      if (next.resources[resId] !== undefined && typeof amount === 'number' && amount > 0) {
        next.resources[resId] = roundResource(next.resources[resId] + amount);
      }
    }
  }
  const caps = getResourceCaps(next);
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const rId = RESOURCE_IDS[i];
    const cap = caps[rId];
    if (Number.isFinite(cap)) {
      next.resources[rId] = roundResource(clamp(next.resources[rId] ?? 0, 0, cap));
    }
  }
  syncStructuralMeta(next);
  return next;
}

/**
 * Create a shallow-per-bucket clone of a GameState.
 */
export function cloneState(state) {
  const polities = {};
  for (let i = 0; i < POLITY_IDS.length; i += 1) {
    const id = POLITY_IDS[i];
    const entry = state.diplomacy?.polities?.[id];
    polities[id] = {
      discovered: entry?.discovered === true,
      embassies: entry?.embassies ?? 0,
      trades: entry?.trades ?? 0,
    };
  }
  const missions = {};
  for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
    const id = SPACE_MISSION_IDS[i];
    missions[id] = state.space?.missions?.[id] === true;
  }
  return {
    version: state.version,
    tick: state.tick,
    resources: { ...state.resources },
    buildings: { ...state.buildings },
    activeBuildings: { ...state.activeBuildings },
    jobs: { ...state.jobs },
    technologies: { ...state.technologies },
    upgrades: { ...state.upgrades },
    faith: {
      devotion: state.faith?.devotion ?? 0,
      tenets: { ...(state.faith?.tenets ?? {}) },
    },
    buffs: {
      festivalUntilTick: state.buffs?.festivalUntilTick ?? 0,
    },
    diplomacy: {
      polities,
    },
    space: {
      missions,
    },
    chronology: {
      leapsPerformed: state.chronology?.leapsPerformed ?? 0,
      leapCooldownUntilTick: state.chronology?.leapCooldownUntilTick ?? 0,
    },
    meta: cloneMeta(state.meta),
  };
}

/**
 * Derive deterministic elapsed simulation time and in-game calendar date from `state.tick`.
 */
export function getGameClock(state) {
  const rawTick = state?.tick;
  const tick =
    typeof rawTick === 'number' && Number.isFinite(rawTick) && rawTick >= 0
      ? Math.floor(rawTick)
      : 0;
  const elapsedSeconds = tick / TICKS_PER_SECOND;
  const totalDays = Math.floor(elapsedSeconds / SECONDS_PER_GAME_DAY);
  const year = Math.floor(totalDays / DAYS_PER_YEAR) + 1;
  const dayOfYear = totalDays % DAYS_PER_YEAR;
  const seasonIndex = Math.floor(dayOfYear / DAYS_PER_SEASON);
  const season = SEASONS[seasonIndex];
  const dayOfSeason = (dayOfYear % DAYS_PER_SEASON) + 1;

  return {
    tick,
    elapsedSeconds,
    totalDays,
    year,
    seasonId: season.id,
    seasonName: season.name,
    seasonShortName: season.shortName,
    dayOfSeason,
    dayOfYear: dayOfYear + 1,
  };
}

/**
 * Check whether all building, technology, upgrade, resource, and alternative requirements in `requires` are met.
 */
export function isRequirementMet(state, requires) {
  if (!requires) {
    return true;
  }

  if (requires.buildings) {
    for (const buildingId in requires.buildings) {
      if ((state.buildings?.[buildingId] ?? 0) < requires.buildings[buildingId]) {
        return false;
      }
    }
  }

  if (requires.technologies) {
    for (let i = 0; i < requires.technologies.length; i += 1) {
      if (state.technologies?.[requires.technologies[i]] !== true) {
        return false;
      }
    }
  }

  if (requires.upgrades) {
    for (let i = 0; i < requires.upgrades.length; i += 1) {
      if (state.upgrades?.[requires.upgrades[i]] !== true) {
        return false;
      }
    }
  }

  if (requires.missions) {
    for (let i = 0; i < requires.missions.length; i += 1) {
      if (state.space?.missions?.[requires.missions[i]] !== true) {
        return false;
      }
    }
  }

  if (requires.resources) {
    for (const resourceId in requires.resources) {
      if ((state.resources?.[resourceId] ?? 0) + EPSILON < requires.resources[resourceId]) {
        return false;
      }
    }
  }

  if (typeof requires.minDevotion === 'number') {
    if ((state.faith?.devotion ?? 0) + EPSILON < requires.minDevotion) {
      return false;
    }
  }

  if (Array.isArray(requires.any) && requires.any.length > 0) {
    let matched = false;
    for (let i = 0; i < requires.any.length; i += 1) {
      if (isRequirementMet(state, requires.any[i])) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      return false;
    }
  }

  return true;
}

function isCompiledRequirementMet(state, compiled) {
  if (!compiled) {
    return true;
  }

  if (compiled.buildings) {
    const bState = state.buildings;
    for (let i = 0; i < compiled.buildings.length; i += 1) {
      const entry = compiled.buildings[i];
      if ((bState?.[entry[0]] ?? 0) < entry[1]) {
        return false;
      }
    }
  }

  if (compiled.technologies) {
    const tState = state.technologies;
    for (let i = 0; i < compiled.technologies.length; i += 1) {
      if (tState?.[compiled.technologies[i]] !== true) {
        return false;
      }
    }
  }

  if (compiled.upgrades) {
    const uState = state.upgrades;
    for (let i = 0; i < compiled.upgrades.length; i += 1) {
      if (uState?.[compiled.upgrades[i]] !== true) {
        return false;
      }
    }
  }

  if (compiled.missions) {
    const mState = state.space?.missions;
    for (let i = 0; i < compiled.missions.length; i += 1) {
      if (mState?.[compiled.missions[i]] !== true) {
        return false;
      }
    }
  }

  if (compiled.resources) {
    const rState = state.resources;
    for (let i = 0; i < compiled.resources.length; i += 1) {
      const entry = compiled.resources[i];
      if ((rState?.[entry[0]] ?? 0) + EPSILON < entry[1]) {
        return false;
      }
    }
  }

  if (compiled.minDevotion !== null) {
    if ((state.faith?.devotion ?? 0) + EPSILON < compiled.minDevotion) {
      return false;
    }
  }

  if (compiled.any) {
    let matched = false;
    for (let i = 0; i < compiled.any.length; i += 1) {
      if (isCompiledRequirementMet(state, compiled.any[i])) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      return false;
    }
  }

  return true;
}

/**
 * Derive the highest unlocked settlement Era definition from `state`.
 */
export function getSettlementEra(state) {
  let current = ERAS[0];
  for (let i = 1; i < ERAS.length; i += 1) {
    if (isCompiledRequirementMet(state, COMPILED_ERA_REQUIRES[i])) {
      current = ERAS[i];
    }
  }
  return current;
}

/**
 * Compute fractional mitigation against negative seasonal and weather food penalties.
 */
export function getSeasonalPenaltyMitigation(state) {
  let raw = 0;
  for (let i = 0; i < SEASONAL_MITIGATION_UPGRADES.length; i += 1) {
    const [upgradeId, def] = SEASONAL_MITIGATION_UPGRADES[i];
    if (state.upgrades?.[upgradeId] === true) {
      raw += def.seasonalMitigation ?? 0;
    }
  }
  return clamp(roundResource(raw), 0, 0.9);
}

function computeSeasonalFoodMultiplier(seasonModifier, weatherModifier, mitigation) {
  const rawDelta = seasonModifier + weatherModifier;
  const effectiveDelta = rawDelta < 0 ? rawDelta * (1 - mitigation) : rawDelta;
  return roundResource(Math.max(0.1, 1 + effectiveDelta));
}

/**
 * Derive current season, deterministic weather state, and active food multiplier from `state`.
 */
export function getSeasonalFoodContext(state) {
  const mitigation = getSeasonalPenaltyMitigation(state);
  if (hasActiveChallengeRule(state, 'permanentHarshWinter')) {
    const season = SEASONS[3];
    const weather = WEATHER_STATES.harsh;
    const foodMultiplier = computeSeasonalFoodMultiplier(
      season.foodModifier,
      weather.foodModifier,
      mitigation,
    );
    return {
      active: true,
      forced: true,
      seasonId: season.id,
      seasonName: season.name,
      weatherId: weather.id,
      weatherName: weather.name,
      seasonModifier: season.foodModifier,
      weatherModifier: weather.foodModifier,
      mitigation,
      foodMultiplier,
      nextSeasonTick: Infinity,
      totalSeasonIndex: 3,
    };
  }

  const rawTick = state?.tick;
  const tick =
    typeof rawTick === 'number' && Number.isFinite(rawTick) && rawTick >= 0
      ? Math.floor(rawTick)
      : 0;
  const totalSeasonIndex = Math.floor(tick / TICKS_PER_SEASON);
  const season = SEASONS[totalSeasonIndex % SEASONS.length];
  const weatherId = WEATHER_CYCLE[totalSeasonIndex % WEATHER_CYCLE.length];
  const weather = WEATHER_STATES[weatherId];
  const active = state?.technologies?.calendar === true;
  const foodMultiplier = active
    ? computeSeasonalFoodMultiplier(season.foodModifier, weather.foodModifier, mitigation)
    : 1;

  return {
    active,
    forced: false,
    seasonId: season.id,
    seasonName: season.name,
    weatherId: weather.id,
    weatherName: weather.name,
    seasonModifier: season.foodModifier,
    weatherModifier: weather.foodModifier,
    mitigation,
    foodMultiplier,
    nextSeasonTick: (totalSeasonIndex + 1) * TICKS_PER_SEASON,
    totalSeasonIndex,
  };
}

/**
 * Return the minimum (worst-case Harsh Winter) food multiplier across the 12-season weather cycle.
 */
export function getMinSeasonalFoodMultiplier(state) {
  if (hasActiveChallengeRule(state, 'permanentHarshWinter')) {
    return computeSeasonalFoodMultiplier(
      SEASONS[3].foodModifier,
      WEATHER_STATES.harsh.foodModifier,
      getSeasonalPenaltyMitigation(state),
    );
  }
  if (state?.technologies?.calendar !== true) return 1;
  const mitigation = getSeasonalPenaltyMitigation(state);
  let minMult = Infinity;
  for (let i = 0; i < WEATHER_CYCLE.length; i += 1) {
    const season = SEASONS[i % SEASONS.length];
    const weather = WEATHER_STATES[WEATHER_CYCLE[i]];
    const mult = computeSeasonalFoodMultiplier(
      season.foodModifier,
      weather.foodModifier,
      mitigation,
    );
    if (mult < minMult) {
      minMult = mult;
    }
  }
  return minMult;
}

/**
 * Return the exact arithmetic mean food multiplier across the 12-season weather cycle.
 */
export function getMeanSeasonalFoodMultiplier(state) {
  if (hasActiveChallengeRule(state, 'permanentHarshWinter')) {
    return computeSeasonalFoodMultiplier(
      SEASONS[3].foodModifier,
      WEATHER_STATES.harsh.foodModifier,
      getSeasonalPenaltyMitigation(state),
    );
  }
  if (state?.technologies?.calendar !== true) return 1;
  const mitigation = getSeasonalPenaltyMitigation(state);
  let sum = 0;
  for (let i = 0; i < WEATHER_CYCLE.length; i += 1) {
    const season = SEASONS[i % SEASONS.length];
    const weather = WEATHER_STATES[WEATHER_CYCLE[i]];
    sum += computeSeasonalFoodMultiplier(
      season.foodModifier,
      weather.foodModifier,
      mitigation,
    );
  }
  return sum / WEATHER_CYCLE.length;
}

/**
 * Check whether Festivals are unlocked via Drama technology.
 */
export function isFestivalUnlocked(state) {
  return state?.technologies?.drama === true;
}

/**
 * Return true while a settlement Festival buff is currently active.
 */
export function isFestivalActive(state) {
  const until = state?.buffs?.festivalUntilTick ?? 0;
  const tick = state?.tick ?? 0;
  return until > tick;
}

/**
 * Derive current Festival status, remaining duration, and morale bonus.
 */
export function getFestivalContext(state) {
  const tick = state?.tick ?? 0;
  const untilTick = Math.max(0, Math.floor(state?.buffs?.festivalUntilTick ?? 0));
  const remainingTicks = Math.max(0, untilTick - tick);
  const active = remainingTicks > 0;
  return {
    active,
    untilTick,
    remainingTicks,
    remainingSeconds: remainingTicks / TICKS_PER_SECOND,
    moraleBonus: active ? FESTIVAL_MORALE_BONUS : 0,
  };
}

/**
 * Check whether the player can currently launch a settlement Festival.
 */
export function canHoldFestival(state) {
  return isFestivalUnlocked(state) && !isFestivalActive(state) && canAfford(state, FESTIVAL_COST);
}

/**
 * Check whether Civic Faith & Devotion are unlocked via Theology technology.
 */
export function isFaithUnlocked(state) {
  return state?.technologies?.theology === true;
}

/**
 * Derive current Devotion Tier and next tier threshold from `state.faith.devotion`.
 */
export function getDevotionTier(state) {
  const devotion = Math.max(0, state?.faith?.devotion ?? 0);
  let currentIdx = 0;
  for (let i = 1; i < DEVOTION_TIERS.length; i += 1) {
    if (devotion + EPSILON >= DEVOTION_TIERS[i].minDevotion) {
      currentIdx = i;
    } else {
      break;
    }
  }
  const current = DEVOTION_TIERS[currentIdx];
  const nextTier = DEVOTION_TIERS[currentIdx + 1] ?? null;
  return {
    tier: current.tier,
    name: current.name,
    minDevotion: current.minDevotion,
    productionBonus: current.productionBonus,
    nextTier,
  };
}

/**
 * Return global production bonus granted by current Devotion Tier.
 */
export function getDevotionProductionBonus(state) {
  return getDevotionTier(state).productionBonus;
}

/**
 * Return multiplier applied to Faith when consecrating into cumulative Devotion.
 */
export function getDevotionConversionMultiplier(state) {
  let mult = 1;
  for (let i = 0; i < DEVOTION_CONVERSION_UPGRADES.length; i += 1) {
    const [upgradeId, def] = DEVOTION_CONVERSION_UPGRADES[i];
    if (state?.upgrades?.[upgradeId] === true) {
      mult += def.devotionConversionBonus ?? 0;
    }
  }
  if (state?.meta?.perks?.inheritedMomentum === true) {
    mult += EPOCH_PERKS.inheritedMomentum.devotionConversionBonus ?? 0;
  }
  return roundResource(mult);
}

/**
 * Return true when Theology is unlocked and enough Faith is stockpiled for manual consecration.
 */
export function canConsecrateFaith(state) {
  return (
    isFaithUnlocked(state) &&
    (state?.resources?.faith ?? 0) + EPSILON >= MIN_MANUAL_CONSECRATE_FAITH
  );
}

/**
 * Check whether `doctrineId` has already been adopted.
 */
export function isDoctrineAdopted(state, doctrineId) {
  const doctrine = DOCTRINES[doctrineId];
  if (!doctrine) return false;
  return state?.faith?.tenets?.[doctrineId] === true;
}

/**
 * Check whether `doctrineId` has met its unlock prerequisites.
 */
export function isDoctrineUnlocked(state, doctrineId) {
  const doctrine = DOCTRINES[doctrineId];
  if (!doctrine) return false;
  return isCompiledRequirementMet(state, COMPILED_DOCTRINE_REQUIRES[doctrineId]);
}

/**
 * Check whether `doctrineId` is unlocked, not yet adopted, and affordable.
 */
export function canAdoptDoctrine(state, doctrineId) {
  const doctrine = DOCTRINES[doctrineId];
  if (!doctrine) return false;
  return (
    !isDoctrineAdopted(state, doctrineId) &&
    isDoctrineUnlocked(state, doctrineId) &&
    canAfford(state, doctrine.cost)
  );
}

/**
 * Compute flat morale bonus granted by adopted Doctrinal Tenets.
 */
export function getDoctrineMoraleBonus(state) {
  let bonus = 0;
  for (let i = 0; i < DOCTRINE_MORALE_BONUS.length; i += 1) {
    const [doctrineId, def] = DOCTRINE_MORALE_BONUS[i];
    if (state?.faith?.tenets?.[doctrineId] === true) {
      bonus += def.moraleBonus ?? 0;
    }
  }
  return roundResource(bonus);
}

/**
 * Check whether Spacefaring UI & missions are unlocked via Rocketry or existing space infrastructure.
 */
export function isSpaceUnlocked(state) {
  if (
    state?.technologies?.rocketry === true ||
    isTechUnlocked(state, 'rocketry') ||
    (state?.buildings?.spaceport ?? 0) > 0
  ) {
    return true;
  }
  for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
    const id = SPACE_MISSION_IDS[i];
    if (isSpaceMissionCompleted(state, id) || isSpaceMissionUnlocked(state, id)) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `missionId` has already been completed.
 */
export function isSpaceMissionCompleted(state, missionId) {
  const mission = SPACE_MISSIONS[missionId];
  if (!mission) return false;
  return state?.space?.missions?.[missionId] === true;
}

/**
 * Check whether `missionId` has met its unlock prerequisites.
 */
export function isSpaceMissionUnlocked(state, missionId) {
  const mission = SPACE_MISSIONS[missionId];
  if (!mission) return false;
  return isCompiledRequirementMet(state, COMPILED_SPACE_MISSION_REQUIRES[missionId]);
}

/**
 * Compute fractional launch discount on Kerosene and Star Chart costs from Spaceports,
 * soft-capped at LAUNCH_COST_REDUCTION_SOFT_CAP.
 */
export function getLaunchCostReduction(state) {
  let raw = 0;
  for (let i = 0; i < LAUNCH_DISCOUNT_BUILDINGS.length; i += 1) {
    const [buildingId, def] = LAUNCH_DISCOUNT_BUILDINGS[i];
    const count = Math.max(0, state?.buildings?.[buildingId] ?? 0);
    if (count > 0) {
      raw += count * (def.launchCostReduction ?? 0) * getBuildingEffectMultiplier(state, buildingId);
    }
  }
  return applySoftCap(raw, LAUNCH_COST_REDUCTION_SOFT_CAP);
}

/**
 * Compute effective resource cost for launching `missionId` after Spaceport launch discounts.
 */
export function getSpaceMissionCost(state, missionId) {
  const mission = SPACE_MISSIONS[missionId];
  if (!mission) return {};
  const reduction = getLaunchCostReduction(state);
  if (reduction <= 0) {
    return mission.cost;
  }
  const cost = {};
  for (const resourceId in mission.cost) {
    const baseAmount = mission.cost[resourceId];
    if (resourceId === 'kerosene' || resourceId === 'starchart') {
      cost[resourceId] = Math.max(1, Math.ceil(baseAmount * (1 - reduction)));
    } else {
      cost[resourceId] = baseAmount;
    }
  }
  return cost;
}

/**
 * Check whether `missionId` is unlocked, not yet completed, and affordable.
 */
export function canLaunchSpaceMission(state, missionId) {
  const mission = SPACE_MISSIONS[missionId];
  if (!mission) return false;
  return (
    !isSpaceMissionCompleted(state, missionId) &&
    isSpaceMissionUnlocked(state, missionId) &&
    canAfford(state, getSpaceMissionCost(state, missionId))
  );
}

/**
 * Compute global storage capacity multiplier from off-world storage structures such as Cryo Storage
 * and active Challenge modifiers such as Frugal Stores.
 */
export function getGlobalStorageMultiplier(state) {
  let mult = 1;
  for (let i = 0; i < GLOBAL_STORAGE_BUILDINGS.length; i += 1) {
    const [buildingId, def] = GLOBAL_STORAGE_BUILDINGS[i];
    const count = Math.max(0, state?.buildings?.[buildingId] ?? 0);
    if (count > 0) {
      mult += count * (def.globalStorageBonus ?? 0) * getBuildingEffectMultiplier(state, buildingId);
    }
  }
  const challengeMult = getChallengeStorageMultiplier(state);
  const combined = mult * challengeMult;
  return combined === 1 ? 1 : roundResource(combined);
}

/**
 * Check whether `buildingId` is unlocked in the given state.
 */
export function isBuildingUnlocked(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return false;
  return isCompiledRequirementMet(state, COMPILED_BUILDING_REQUIRES[buildingId]);
}

/**
 * Check whether `jobId` is unlocked in the given state.
 */
export function isJobUnlocked(state, jobId) {
  const job = JOBS[jobId];
  if (!job) return false;
  return isCompiledRequirementMet(state, COMPILED_JOB_REQUIRES[jobId]);
}

/**
 * Check whether `techId` has already been researched.
 */
export function isTechResearched(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return state.technologies?.[techId] === true;
}

/**
 * Check whether `techId` has met its unlock prerequisites.
 */
export function isTechUnlocked(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return isCompiledRequirementMet(state, COMPILED_TECH_REQUIRES[techId]);
}

/**
 * Compute fractional Science cost discount for technologies from diplomatic embassies,
 * capped at TECH_COST_DISCOUNT_SOFT_CAP.
 */
export function getTechCostDiscount(state) {
  let raw = 0;
  for (let i = 0; i < TECH_DISCOUNT_POLITIES.length; i += 1) {
    const [polityId, def] = TECH_DISCOUNT_POLITIES[i];
    const embassies = Math.max(0, state?.diplomacy?.polities?.[polityId]?.embassies ?? 0);
    if (embassies > 0) {
      raw += embassies * (def.embassyTechDiscount ?? 0);
    }
  }
  return Math.min(TECH_COST_DISCOUNT_SOFT_CAP, roundResource(raw));
}

/**
 * Compute effective research cost map for `techId` after embassy and Epoch Perk discounts.
 */
export function getTechCost(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return {};
  const discount = getTechCostDiscount(state);
  const perkDiscount =
    state?.meta?.perks?.scholarlyLineage === true
      ? (EPOCH_PERKS.scholarlyLineage.techScienceDiscount ?? 0)
      : 0;
  if ((discount <= 0 && perkDiscount <= 0) || !tech.cost?.science) {
    return tech.cost;
  }
  return {
    ...tech.cost,
    science: Math.max(1, Math.ceil(tech.cost.science * (1 - discount) * (1 - perkDiscount))),
  };
}

/**
 * Check whether `techId` is unlocked, not yet researched, and affordable.
 */
export function canResearchTech(state, techId) {
  const tech = TECHNOLOGIES[techId];
  if (!tech) return false;
  return (
    !isTechResearched(state, techId) &&
    isTechUnlocked(state, techId) &&
    canAfford(state, getTechCost(state, techId))
  );
}

/**
 * Check whether `upgradeId` has already been purchased.
 */
export function isUpgradePurchased(state, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return false;
  return state.upgrades?.[upgradeId] === true;
}

/**
 * Check whether `upgradeId` has met its unlock prerequisites.
 */
export function isUpgradeUnlocked(state, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return false;
  return isCompiledRequirementMet(state, COMPILED_UPGRADE_REQUIRES[upgradeId]);
}

/**
 * Check whether `upgradeId` is unlocked, not yet purchased, and affordable.
 */
export function canBuyUpgrade(state, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return false;
  return (
    !isUpgradePurchased(state, upgradeId) &&
    isUpgradeUnlocked(state, upgradeId) &&
    canAfford(state, upgrade.cost)
  );
}

/**
 * Compute total settlement population granted by housing buildings.
 */
export function getPopulation(state) {
  let total = 0;
  for (let i = 0; i < HOUSING_BUILDINGS.length; i += 1) {
    const [buildingId, def] = HOUSING_BUILDINGS[i];
    total += (state.buildings?.[buildingId] ?? 0) * def.housing;
  }
  return total;
}

/**
 * Compute total number of settlers currently assigned to jobs.
 */
export function getAssignedWorkers(state) {
  let assigned = 0;
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    assigned += state.jobs?.[JOB_IDS[i]] ?? 0;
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
 * Compute cost multiplier for `resourceId` when building `buildingId` from purchased upgrades
 * and Spaceport launch cost discounts.
 */
export function getBuildingCostMultiplier(state, buildingId, resourceId) {
  if (!state) return 1;
  let mult = 1;
  const list = state.upgrades ? BUILDING_COST_UPGRADES_BY_BUILDING[buildingId] : null;
  if (list) {
    for (let i = 0; i < list.length; i += 1) {
      const [upgradeId, resourceMap] = list[i];
      if (state.upgrades[upgradeId] !== true) continue;
      const factor = resourceMap?.[resourceId];
      if (typeof factor === 'number' && Number.isFinite(factor) && factor > 0) {
        mult *= factor;
      }
    }
  }
  const building = BUILDINGS[buildingId];
  if (
    building?.domain === 'space' &&
    building?.zone !== 'ground' &&
    (resourceId === 'kerosene' || resourceId === 'starchart')
  ) {
    const reduction = getLaunchCostReduction(state);
    if (reduction > 0) {
      mult *= 1 - reduction;
    }
  }
  return mult === 1 ? 1 : roundResource(mult);
}

/**
 * Compute the scaled resource cost for the next unit of a building.
 */
export function getBuildingCost(buildingId, count, state = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Invalid building count for ${buildingId}: ${count}`);
  }

  const cost = {};
  const multiplier = Math.pow(building.costRatio, count);
  const baseEntries = BUILDING_BASE_COST_ENTRIES[buildingId];
  for (let i = 0; i < baseEntries.length; i += 1) {
    const [resourceId, baseAmount] = baseEntries[i];
    const costMult = state ? getBuildingCostMultiplier(state, buildingId, resourceId) : 1;
    cost[resourceId] = Math.ceil(baseAmount * multiplier * costMult);
  }
  return cost;
}

function applySoftCap(raw, softCap) {
  if (raw <= 0) return 0;
  if (raw <= softCap) {
    return roundResource(raw);
  }
  const remaining = 1 - softCap;
  const excess = raw - softCap;
  return roundResource(softCap + (remaining * excess) / (remaining + excess));
}

/**
 * Compute ship berth capacity per Harbor including Cargo Holds upgrades.
 */
export function getHarborShipCapacityPerUnit(state) {
  let per = BUILDINGS.harbor?.shipCapacity ?? 0;
  for (let i = 0; i < BUILDING_CAPACITY_UPGRADES.length; i += 1) {
    const [upgradeId, def] = BUILDING_CAPACITY_UPGRADES[i];
    if (state?.upgrades?.[upgradeId] === true) {
      per += def.buildingCapacityBonus?.harbor ?? 0;
    }
  }
  return per;
}

/**
 * Compute Harbor storage bonus per Trade Ship including Cargo Holds upgrades.
 */
export function getShipHarborStorageBonus(state) {
  let bonus = BUILDINGS.tradeShip?.harborStorageBonus ?? 0;
  for (let i = 0; i < SHIP_HARBOR_STORAGE_UPGRADES.length; i += 1) {
    const [upgradeId, def] = SHIP_HARBOR_STORAGE_UPGRADES[i];
    if (state?.upgrades?.[upgradeId] === true) {
      bonus += def.shipHarborStorageBonus ?? 0;
    }
  }
  return roundResource(bonus);
}

/**
 * Return the building count limit imposed by provider capacity (e.g. Trade Ships per Harbor),
 * or null if the building is not capacity-bounded.
 */
export function getBuildingCapacityLimit(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building?.capacityFrom) return null;
  const providerId = building.capacityFrom.building;
  const providerCount = Math.max(0, state?.buildings?.[providerId] ?? 0);
  let perBuilding = building.capacityFrom.perBuilding ?? 0;
  for (let i = 0; i < BUILDING_CAPACITY_UPGRADES.length; i += 1) {
    const [upgradeId, def] = BUILDING_CAPACITY_UPGRADES[i];
    if (state?.upgrades?.[upgradeId] === true) {
      perBuilding += def.buildingCapacityBonus?.[providerId] ?? 0;
    }
  }
  return providerCount * perBuilding;
}

/**
 * Return true if `buildingId` is capacity-bounded and currently at or above its berth limit.
 */
export function isBuildingAtCapacity(state, buildingId) {
  if (!CAPACITY_LIMITED_BUILDING_SET.has(buildingId)) return false;
  const limit = getBuildingCapacityLimit(state, buildingId);
  if (limit === null) return false;
  return (state?.buildings?.[buildingId] ?? 0) >= limit;
}

/**
 * Compute storage multiplier for `buildingId` from purchased upgrades, adopted doctrines, and fleet bonuses.
 */
export function getBuildingStorageMultiplier(state, buildingId) {
  let mult = 1;
  const storageUpgrades = STORAGE_BONUS_UPGRADES_BY_BUILDING[buildingId];
  if (storageUpgrades) {
    for (let i = 0; i < storageUpgrades.length; i += 1) {
      const [upgradeId, bonus] = storageUpgrades[i];
      if (state.upgrades?.[upgradeId] === true) {
        mult += bonus;
      }
    }
  }
  const storageDoctrines = DOCTRINE_STORAGE_BONUS_BY_BUILDING[buildingId];
  if (storageDoctrines) {
    for (let i = 0; i < storageDoctrines.length; i += 1) {
      const [doctrineId, bonus] = storageDoctrines[i];
      if (state.faith?.tenets?.[doctrineId] === true) {
        mult += bonus;
      }
    }
  }
  if (buildingId === 'harbor') {
    const ships = Math.max(0, state.buildings?.tradeShip ?? 0);
    if (ships > 0) {
      mult += ships * getShipHarborStorageBonus(state);
    }
  }
  return mult === 1 ? 1 : roundResource(mult);
}

/**
 * Compute effect multiplier for `buildingId` from purchased upgrades.
 */
export function getBuildingEffectMultiplier(state, buildingId) {
  const entries = BUILDING_EFFECT_UPGRADES_BY_BUILDING[buildingId];
  if (!entries) return 1;
  let mult = 1;
  for (let i = 0; i < entries.length; i += 1) {
    const [upgradeId, bonus] = entries[i];
    if (state.upgrades?.[upgradeId] === true) {
      mult += bonus;
    }
  }
  return mult === 1 ? 1 : roundResource(mult);
}

/**
 * Compute effective per-second production map for `buildingId`, including upgrade bonuses.
 */
export function getBuildingProductionPerSecond(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return {};

  const upgrades = BUILDING_PROD_UPGRADES_BY_BUILDING[buildingId];
  if (!upgrades) {
    return building.productionPerSecond ?? EMPTY_OBJECT;
  }

  let hasPurchased = false;
  for (let i = 0; i < upgrades.length; i += 1) {
    if (state?.upgrades?.[upgrades[i][0]] === true) {
      hasPurchased = true;
      break;
    }
  }
  if (!hasPurchased) {
    return building.productionPerSecond ?? EMPTY_OBJECT;
  }

  const result = {};
  const prodEntries = BUILDING_PRODUCTION_ENTRIES[buildingId];
  for (let i = 0; i < prodEntries.length; i += 1) {
    result[prodEntries[i][0]] = prodEntries[i][1];
  }

  for (let i = 0; i < upgrades.length; i += 1) {
    const [upgradeId, extra] = upgrades[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    for (const resourceId in extra) {
      result[resourceId] = roundResource((result[resourceId] ?? 0) + extra[resourceId]);
    }
  }

  return result;
}

/**
 * Compute per-unit Power output (Watts) for `buildingId`, including purchased upgrades.
 */
export function getBuildingEnergyProduction(state, buildingId) {
  const building = BUILDINGS[buildingId];
  if (!building) return 0;
  const base = building.energyProduction ?? 0;
  const upgrades = BUILDING_ENERGY_UPGRADES_BY_BUILDING[buildingId];
  if (!upgrades) return base;
  let total = base;
  for (let i = 0; i < upgrades.length; i += 1) {
    const [upgradeId, bonus] = upgrades[i];
    if (state?.upgrades?.[upgradeId] === true) {
      total += bonus;
    }
  }
  return roundResource(total);
}

/**
 * Compute per-unit Power consumption (Watts) for `buildingId`.
 */
export function getBuildingEnergyConsumption(state, buildingId) {
  return BUILDINGS[buildingId]?.energyConsumption ?? 0;
}

/**
 * Derive Power Grid supply, demand, net surplus/deficit, brownout state, and efficiency.
 */
export function getEnergyContext(state) {
  let supply = 0;
  let demand = 0;
  for (let i = 0; i < ENERGY_BUILDINGS.length; i += 1) {
    const [buildingId, def] = ENERGY_BUILDINGS[i];
    const owned = Math.max(0, state?.buildings?.[buildingId] ?? 0);
    if (owned <= 0) continue;
    const units =
      def.toggleable === true ? clamp(state?.activeBuildings?.[buildingId] ?? 0, 0, owned) : owned;
    if (units <= 0) continue;
    if ((def.energyProduction ?? 0) > 0) {
      supply = roundResource(supply + units * getBuildingEnergyProduction(state, buildingId));
    }
    if ((def.energyConsumption ?? 0) > 0) {
      demand = roundResource(demand + units * (def.energyConsumption ?? 0));
    }
  }
  const net = roundResource(supply - demand);
  const brownout = demand > 0 && supply < demand - EPSILON;
  const ratio = demand <= 0 ? 1 : roundResource(supply / demand);
  const efficiency = brownout
    ? roundResource(clamp(supply / demand, BROWNOUT_MIN_EFFICIENCY, 1))
    : 1;
  const unlocked =
    state?.technologies?.electricity === true ||
    state?.technologies?.metallurgy === true ||
    supply > 0 ||
    demand > 0;
  return {
    supply,
    demand,
    net,
    brownout,
    ratio,
    efficiency,
    unlocked,
  };
}

/**
 * Compute global production bonus from active power/industrial buildings such as Steamworks and Magnetos.
 */
export function getGlobalBuildingProductionBonus(state) {
  let bonus = 0;
  for (let i = 0; i < GLOBAL_PROD_BUILDINGS.length; i += 1) {
    const [buildingId, def] = GLOBAL_PROD_BUILDINGS[i];
    const owned = Math.max(0, state?.buildings?.[buildingId] ?? 0);
    if (owned <= 0) continue;
    const units =
      def.toggleable === true ? clamp(state?.activeBuildings?.[buildingId] ?? 0, 0, owned) : owned;
    if (units <= 0) continue;
    bonus += units * (def.globalProductionBonus ?? 0) * getBuildingEffectMultiplier(state, buildingId);
  }
  return roundResource(bonus);
}

/**
 * Compute additive craft output multiplier from Workshops, Factories, Engineers, and adopted doctrines.
 */
export function getCraftMultiplier(state, derived = null) {
  const energy = derived?.energy ?? getEnergyContext(state);
  const jobMultipliers = derived?.jobMultipliers ?? getJobMultipliers(state);
  let mult = 1;
  for (let i = 0; i < CRAFT_BONUS_BUILDINGS.length; i += 1) {
    const [buildingId, def] = CRAFT_BONUS_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      const eff = (def.energyConsumption ?? 0) > 0 ? energy.efficiency : 1;
      const effectMult = getBuildingEffectMultiplier(state, buildingId);
      mult += count * def.craftBonus * effectMult * eff;
    }
  }
  for (let i = 0; i < CRAFT_BONUS_JOBS.length; i += 1) {
    const [jobId, def] = CRAFT_BONUS_JOBS[i];
    const count = state.jobs?.[jobId] ?? 0;
    if (count > 0) {
      mult += count * def.craftBonusPerWorker * (jobMultipliers[jobId] ?? 1);
    }
  }
  for (let i = 0; i < DOCTRINE_CRAFT_BONUS.length; i += 1) {
    const [doctrineId, def] = DOCTRINE_CRAFT_BONUS[i];
    if (state.faith?.tenets?.[doctrineId] === true) {
      mult += def.craftBonus ?? 0;
    }
  }
  if (state?.meta?.perks?.masterArtisans === true) {
    mult += EPOCH_PERKS.masterArtisans.craftBonus ?? 0;
  }
  if (state?.meta?.completedChallenges?.autarky === true) {
    mult += CHALLENGES.autarky.reward?.craftBonus ?? 0;
  }
  return roundResource(mult);
}

/**
 * Compute effective recipe input costs after purchased upgrade modifiers.
 */
export function getRecipeInputs(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return {};

  let factor = 1;
  for (let i = 0; i < RECIPE_INPUT_UPGRADES.length; i += 1) {
    const [upgradeId, def] = RECIPE_INPUT_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const mult = def.recipeInputMultiplier?.[recipeId];
    if (typeof mult === 'number' && Number.isFinite(mult) && mult > 0) {
      factor *= mult;
    }
  }

  const inputs = {};
  const entries = RECIPE_INPUT_ENTRIES[recipeId];
  for (let i = 0; i < entries.length; i += 1) {
    inputs[entries[i][0]] = roundResource(entries[i][1] * factor);
  }
  return inputs;
}

/**
 * Compute effective recipe outputs after craft effectiveness multipliers.
 */
export function getRecipeOutputs(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return {};

  const craftMultiplier = derived?.craftMultiplier ?? getCraftMultiplier(state);
  const outputs = {};
  const entries = RECIPE_OUTPUT_ENTRIES[recipeId];
  for (let i = 0; i < entries.length; i += 1) {
    outputs[entries[i][0]] = roundResource(entries[i][1] * craftMultiplier);
  }
  return outputs;
}

/**
 * Compute per-job output multipliers from purchased upgrades and adopted doctrines.
 */
export function getJobMultipliers(state) {
  const multipliers = {};
  for (let i = 0; i < JOB_IDS.length; i += 1) {
    multipliers[JOB_IDS[i]] = 1;
  }

  for (let i = 0; i < JOB_MULT_UPGRADES.length; i += 1) {
    const [upgradeId, def] = JOB_MULT_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const map = def.jobMultiplier;
    for (const jobId in map) {
      multipliers[jobId] = roundResource((multipliers[jobId] ?? 1) + map[jobId]);
    }
  }

  for (let i = 0; i < DOCTRINE_JOB_MULT.length; i += 1) {
    const [doctrineId, def] = DOCTRINE_JOB_MULT[i];
    if (state.faith?.tenets?.[doctrineId] !== true) continue;
    const map = def.jobMultiplier;
    for (const jobId in map) {
      multipliers[jobId] = roundResource((multipliers[jobId] ?? 1) + map[jobId]);
    }
  }

  return multipliers;
}

/**
 * Compute effective yields for `expeditionId` after purchased upgrade modifiers.
 */
export function getExpeditionYields(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return {};

  let mult = 1;
  for (let i = 0; i < EXPEDITION_YIELD_UPGRADES.length; i += 1) {
    const [upgradeId, def] = EXPEDITION_YIELD_UPGRADES[i];
    if (state.upgrades?.[upgradeId] !== true) continue;
    const bonus = def.expeditionYieldMultiplier?.[expeditionId] ?? 0;
    if (bonus !== 0) {
      mult += bonus;
    }
  }
  if (state?.meta?.perks?.expeditedLogistics === true) {
    mult += EPOCH_PERKS.expeditedLogistics.expeditionYieldBonus ?? 0;
  }
  mult = roundResource(mult);

  const yields = {};
  const entries = EXPEDITION_YIELD_ENTRIES[expeditionId];
  for (let i = 0; i < entries.length; i += 1) {
    yields[entries[i][0]] = roundResource(entries[i][1] * mult);
  }
  return yields;
}

/**
 * Compute passive cap bonus details for a cap-bonus resource (such as Compendiums -> Science).
 */
export function getResourceCapBonusDetails(state, sourceResourceId, baseTargetCap = null) {
  const def = RESOURCES[sourceResourceId];
  const targetResource = def?.capBonus?.resource ?? 'science';
  const perUnit = def?.capBonus?.perUnit ?? def?.scienceCapBonusPerUnit ?? COMPENDIUM_SCIENCE_CAP_PER_UNIT;
  const maxRatio = def?.capBonus?.maxRatio ?? COMPENDIUM_SCIENCE_CAP_MAX_RATIO;

  let resolvedTargetCap = baseTargetCap;
  if (resolvedTargetCap === null || resolvedTargetCap === undefined) {
    resolvedTargetCap = RESOURCES[targetResource]?.baseCap ?? 0;
    const entries = STORAGE_BUILDINGS_BY_RESOURCE[targetResource];
    if (entries) {
      for (let i = 0; i < entries.length; i += 1) {
        const [buildingId, bonus] = entries[i];
        const count = state.buildings?.[buildingId] ?? 0;
        if (count <= 0) continue;
        const storageMult = getBuildingStorageMultiplier(state, buildingId);
        resolvedTargetCap = roundResource(resolvedTargetCap + count * bonus * storageMult);
      }
    }
    const globalStorageMult = getGlobalStorageMultiplier(state);
    if (globalStorageMult !== 1) {
      resolvedTargetCap = roundResource(resolvedTargetCap * globalStorageMult);
    }
  }

  const wholeUnits = Math.floor(Math.max(0, state.resources?.[sourceResourceId] ?? 0) + EPSILON);
  const rawBonus = roundResource(wholeUnits * perUnit);
  const maxBonus = roundResource(Math.max(0, resolvedTargetCap) * maxRatio);
  const bonus = Math.min(rawBonus, maxBonus);
  return { count: wholeUnits, rawBonus, maxBonus, bonus, targetResource, perUnit, maxRatio };
}

/**
 * Compute Compendium passive Science storage cap details.
 * Grants +10 Max Science per whole Compendium, capped at +100% of building Science cap.
 */
export function getCompendiumScienceCapDetails(state, buildingScienceCap = null) {
  const { count, rawBonus, maxBonus, bonus } = getResourceCapBonusDetails(
    state,
    'compendium',
    buildingScienceCap,
  );
  return { count, rawBonus, maxBonus, bonus };
}

/**
 * Compute storage caps for all defined resources.
 */
export function getResourceCaps(state) {
  _capsBuf.set(RESOURCE_BASE_CAPS);

  for (let i = 0; i < STORAGE_BUILDINGS_INDEXED.length; i += 1) {
    const [buildingId, entries] = STORAGE_BUILDINGS_INDEXED[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;
    const storageMult = getBuildingStorageMultiplier(state, buildingId);

    for (let j = 0; j < entries.length; j += 1) {
      const entry = entries[j];
      const idx = entry[0];
      if (Number.isFinite(_capsBuf[idx])) {
        _capsBuf[idx] = roundResource(_capsBuf[idx] + count * entry[1] * storageMult);
      }
    }
  }

  const globalStorageMult = getGlobalStorageMultiplier(state);
  if (globalStorageMult !== 1) {
    for (let i = 0; i < RESOURCE_COUNT; i += 1) {
      if (Number.isFinite(_capsBuf[i])) {
        _capsBuf[i] = roundResource(_capsBuf[i] * globalStorageMult);
      }
    }
  }

  for (let i = 0; i < CAP_BONUS_RESOURCES_INDEXED.length; i += 1) {
    const entry = CAP_BONUS_RESOURCES_INDEXED[i];
    const baseTargetCap = _capsBuf[entry.targetIdx];
    if (!Number.isFinite(baseTargetCap)) continue;
    const bonus = getResourceCapBonusDetails(state, entry.id, baseTargetCap).bonus;
    if (bonus > 0) {
      _capsBuf[entry.targetIdx] = roundResource(_capsBuf[entry.targetIdx] + bonus);
    }
  }

  const caps = {};
  for (let i = 0; i < RESOURCE_COUNT; i += 1) {
    caps[RESOURCE_IDS[i]] = _capsBuf[i];
  }
  return caps;
}

/**
 * Return active luxury resource definitions currently stocked in `state`.
 */
export function getActiveLuxuries(state) {
  const active = [];
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const def = LUXURY_RESOURCES[i];
    if ((state.resources?.[def.id] ?? 0) > EPSILON) {
      active.push(def);
    }
  }
  return active;
}

/**
 * Return a compact bitmask identifying which luxury resources are currently active.
 */
export function getActiveLuxuryMask(state) {
  let mask = 0;
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    if ((state.resources?.[LUXURY_RESOURCES[i].id] ?? 0) > EPSILON) {
      mask |= 1 << i;
    }
  }
  return mask;
}

/**
 * Compute fractional reduction in overpopulation morale penalty from civic buildings,
 * soft-capped at MORALE_PENALTY_REDUCTION_SOFT_CAP.
 */
export function getMoralePenaltyReduction(state) {
  let raw = 0;
  for (let i = 0; i < MORALE_PENALTY_BUILDINGS.length; i += 1) {
    const [buildingId, def] = MORALE_PENALTY_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * def.moralePenaltyReduction;
    }
  }
  return applySoftCap(raw, MORALE_PENALTY_REDUCTION_SOFT_CAP);
}

/**
 * Compute overpopulation morale penalty above OVERPOPULATION_FREE_SETTLERS.
 */
export function getOverpopulationMoralePenalty(state, derived = null) {
  const population = derived?.population ?? getPopulation(state);
  const extra = Math.max(0, population - OVERPOPULATION_FREE_SETTLERS);
  if (extra <= 0) return 0;

  const reduction = derived?.moralePenaltyReduction ?? getMoralePenaltyReduction(state);
  return roundResource(extra * OVERPOPULATION_MORALE_PENALTY_PER_SETTLER * (1 - reduction));
}

/**
 * Compute flat morale bonus from civic buildings such as Temples.
 */
export function getBuildingMoraleBonus(state) {
  let bonus = 0;
  for (let i = 0; i < MORALE_BONUS_BUILDINGS.length; i += 1) {
    const [buildingId, def] = MORALE_BONUS_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      bonus += count * def.moraleBonus;
    }
  }
  return roundResource(bonus);
}

/**
 * Compute current settlement morale multiplier from base morale, stocked luxuries,
 * civic morale buildings, active festivals, adopted doctrines, and mitigated overpopulation penalty,
 * clamped at MIN_MORALE.
 */
export function getMorale(state, derived = null) {
  let morale = BASE_MORALE;
  for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
    const def = LUXURY_RESOURCES[i];
    if ((state.resources?.[def.id] ?? 0) > EPSILON) {
      morale += def.moraleBonus ?? 0;
    }
  }
  morale += derived?.buildingMoraleBonus ?? getBuildingMoraleBonus(state);
  morale += derived?.doctrineMoraleBonus ?? getDoctrineMoraleBonus(state);
  if (state?.meta?.perks?.inheritedMomentum === true) {
    morale += EPOCH_PERKS.inheritedMomentum.moraleBonus ?? 0;
  }
  const festivalActive =
    derived?.festivalActive !== undefined ? derived.festivalActive : isFestivalActive(state);
  if (festivalActive) {
    morale += FESTIVAL_MORALE_BONUS;
  }
  const penalty = getOverpopulationMoralePenalty(state, derived);
  return Math.max(MIN_MORALE, roundResource(morale - penalty));
}

/**
 * Compute additive production multipliers for all defined resources.
 */
export function getResourceMultipliers(state, derived = null) {
  const energy = derived?.energy ?? getEnergyContext(state);
  const metaBonuses = getMetaProductionBonuses(state);
  const baseMult = roundResource(
    1 +
      getDevotionProductionBonus(state) +
      getGlobalBuildingProductionBonus(state) +
      metaBonuses.globalBonus,
  );
  _multBuf.fill(baseMult);

  for (const resId in metaBonuses.byResource) {
    const idx = RESOURCE_INDEX[resId];
    if (idx !== undefined) {
      _multBuf[idx] = roundResource(_multBuf[idx] + metaBonuses.byResource[resId]);
    }
  }

  for (let i = 0; i < MULTIPLIER_BUILDINGS_INDEXED.length; i += 1) {
    const [buildingId, hasEnergyCons, entries] = MULTIPLIER_BUILDINGS_INDEXED[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;
    const effectMult = getBuildingEffectMultiplier(state, buildingId);
    const powerEff = hasEnergyCons ? energy.efficiency : 1;

    for (let j = 0; j < entries.length; j += 1) {
      const entry = entries[j];
      const idx = entry[0];
      _multBuf[idx] = roundResource(_multBuf[idx] + count * entry[1] * effectMult * powerEff);
    }
  }

  for (let i = 0; i < DOCTRINE_PROD_MULT_INDEXED.length; i += 1) {
    const [doctrineId, entries] = DOCTRINE_PROD_MULT_INDEXED[i];
    if (state.faith?.tenets?.[doctrineId] !== true) continue;
    for (let j = 0; j < entries.length; j += 1) {
      const entry = entries[j];
      const idx = entry[0];
      _multBuf[idx] = roundResource(_multBuf[idx] + entry[1]);
    }
  }

  for (let i = 0; i < TECH_PROD_MULT_INDEXED.length; i += 1) {
    const [techId, entries] = TECH_PROD_MULT_INDEXED[i];
    if (state.technologies?.[techId] !== true) continue;
    for (let j = 0; j < entries.length; j += 1) {
      const entry = entries[j];
      const idx = entry[0];
      _multBuf[idx] = roundResource(_multBuf[idx] + entry[1]);
    }
  }

  const multipliers = {};
  for (let i = 0; i < RESOURCE_COUNT; i += 1) {
    multipliers[RESOURCE_IDS[i]] = _multBuf[i];
  }
  return multipliers;
}

/**
 * Compute fractional reduction in settler food upkeep from grazing buildings and adopted doctrines,
 * scaling linearly up to FOOD_UPKEEP_REDUCTION_SOFT_CAP and asymptotically toward 1 beyond it.
 */
export function getFoodUpkeepReduction(state) {
  let raw = 0;
  for (let i = 0; i < FOOD_UPKEEP_BUILDINGS.length; i += 1) {
    const [buildingId, def] = FOOD_UPKEEP_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * def.foodUpkeepReduction;
    }
  }
  for (let i = 0; i < DOCTRINE_FOOD_UPKEEP.length; i += 1) {
    const [doctrineId, def] = DOCTRINE_FOOD_UPKEEP[i];
    if (state.faith?.tenets?.[doctrineId] === true) {
      raw += def.foodUpkeepReduction ?? 0;
    }
  }
  return applySoftCap(raw, FOOD_UPKEEP_REDUCTION_SOFT_CAP);
}

/**
 * Compute fractional reduction in settler luxury upkeep from trade buildings,
 * soft-capped at LUXURY_UPKEEP_REDUCTION_SOFT_CAP.
 */
export function getLuxuryUpkeepReduction(state) {
  let raw = 0;
  for (let i = 0; i < LUXURY_UPKEEP_BUILDINGS.length; i += 1) {
    const [buildingId, def] = LUXURY_UPKEEP_BUILDINGS[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count > 0) {
      raw += count * def.luxuryUpkeepReduction;
    }
  }
  return applySoftCap(raw, LUXURY_UPKEEP_REDUCTION_SOFT_CAP);
}

/**
 * Compute effective per-settler food upkeep per second after applying building reductions.
 */
export function getSettlerFoodUpkeepPerSecond(state, derived = null) {
  const reduction = derived?.foodUpkeepReduction ?? getFoodUpkeepReduction(state);
  return roundResource(SETTLER_FOOD_UPKEEP_PER_SECOND * (1 - reduction));
}

/**
 * Return true if `buildingId` supports toggling active units on/off.
 */
export function isToggleableBuilding(buildingId) {
  return BUILDINGS[buildingId]?.toggleable === true;
}

/**
 * Return true if any active toggleable building (excluding `excludeBuildingId`) consumes `resourceId`.
 */
export function hasActiveToggleableConsumer(state, resourceId, excludeBuildingId = null) {
  const consumers = TOGGLEABLE_CONSUMERS_BY_RESOURCE[resourceId];
  if (!consumers) return false;
  for (let i = 0; i < consumers.length; i += 1) {
    const id = consumers[i];
    if (id === excludeBuildingId) continue;
    const owned = Math.max(0, state?.buildings?.[id] ?? 0);
    if (owned > 0 && clamp(state?.activeBuildings?.[id] ?? 0, 0, owned) > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `buildingId` has room under resource caps (or negative base rate / active consumer)
 * for at least one of its positive outputs.
 */
export function hasBuildingOutputRoom(state, buildingId, derived = null) {
  const def = BUILDINGS[buildingId];
  if ((def?.energyProduction ?? 0) > 0 || (def?.globalProductionBonus ?? 0) > 0) {
    return true;
  }
  const production =
    derived?.buildingProd?.[buildingId] ?? getBuildingProductionPerSecond(state, buildingId);

  let hasPositive = false;
  const caps = derived?.caps ?? getResourceCaps(state);
  const baseRates = derived?.baseRates ?? null;
  for (const resourceId in production) {
    const gain = production[resourceId];
    if (gain <= 0) continue;
    hasPositive = true;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    const current = state.resources?.[resourceId] ?? 0;
    if (current < cap - EPSILON) {
      return true;
    }
    if (baseRates && (baseRates[resourceId] ?? 0) < -EPSILON) {
      return true;
    }
    if (hasActiveToggleableConsumer(state, resourceId, buildingId)) {
      return true;
    }
  }
  return hasPositive ? false : false;
}

export function getBaseResourceRates(state, derived = null) {
  const energy = derived?.energy ?? getEnergyContext(state);
  const jobMultipliers = derived?.jobMultipliers ?? getJobMultipliers(state);
  const population = derived?.population ?? getPopulation(state);
  const moraleDerived =
    derived && derived.population !== undefined ? derived : { ...(derived ?? {}), population };
  const morale = derived?.morale ?? getMorale(state, moraleDerived);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state, { energy });
  const seasonalFoodMultiplier =
    derived?.seasonalFoodMultiplier ?? getSeasonalFoodContext(state).foodMultiplier;

  _bProdBuf.fill(0);
  _jProdBuf.fill(0);

  const customBuildingProd = derived?.buildingProd;
  const customBuildingProdIndexed = derived?.buildingProdIndexed;
  for (let i = 0; i < STATIC_PROD_BUILDINGS_INDEXED.length; i += 1) {
    const [buildingId, hasEnergyCons, hasProdUpgrades, baseIdxEntries] =
      STATIC_PROD_BUILDINGS_INDEXED[i];
    const count = state.buildings?.[buildingId] ?? 0;
    if (count <= 0) continue;

    const powerEff = hasEnergyCons ? energy.efficiency : 1;
    if (!customBuildingProd && !customBuildingProdIndexed && !hasProdUpgrades) {
      for (let j = 0; j < baseIdxEntries.length; j += 1) {
        const entry = baseIdxEntries[j];
        const idx = entry[0];
        _bProdBuf[idx] = roundResource(_bProdBuf[idx] + count * entry[1] * powerEff);
      }
    } else if (customBuildingProdIndexed?.[buildingId]) {
      const idxEntries = customBuildingProdIndexed[buildingId];
      for (let j = 0; j < idxEntries.length; j += 1) {
        const entry = idxEntries[j];
        const idx = entry[0];
        _bProdBuf[idx] = roundResource(_bProdBuf[idx] + count * entry[1] * powerEff);
      }
    } else {
      const prodMap =
        customBuildingProd?.[buildingId] ?? getBuildingProductionPerSecond(state, buildingId);
      for (const resourceId in prodMap) {
        const idx = RESOURCE_INDEX[resourceId];
        if (idx !== undefined) {
          _bProdBuf[idx] = roundResource(_bProdBuf[idx] + count * prodMap[resourceId] * powerEff);
        }
      }
    }
  }

  for (let i = 0; i < JOB_ENTRIES_INDEXED.length; i += 1) {
    const [jobId, prodEntries] = JOB_ENTRIES_INDEXED[i];
    const count = state.jobs?.[jobId] ?? 0;
    if (count <= 0) continue;
    const jobMult = jobMultipliers[jobId] ?? 1;

    for (let j = 0; j < prodEntries.length; j += 1) {
      const entry = prodEntries[j];
      const idx = entry[0];
      _jProdBuf[idx] = roundResource(_jProdBuf[idx] + count * entry[1] * jobMult);
    }
  }

  const rates = {};
  for (let i = 0; i < RESOURCE_COUNT; i += 1) {
    const id = RESOURCE_IDS[i];
    const combined = _bProdBuf[i] + _jProdBuf[i] * morale;
    rates[id] = combined === 0 ? 0 : roundResource(combined * (multipliers[id] ?? 1));
  }
  if (seasonalFoodMultiplier !== 1) {
    rates.food = roundResource((rates.food ?? 0) * seasonalFoodMultiplier);
  }

  if (population > 0) {
    const foodUpkeepPerSettler = getSettlerFoodUpkeepPerSecond(state, derived);
    rates.food = roundResource((rates.food ?? 0) - population * foodUpkeepPerSettler);

    const luxuryReduction = derived?.luxuryUpkeepReduction ?? getLuxuryUpkeepReduction(state);
    for (let i = 0; i < LUXURY_RESOURCES.length; i += 1) {
      const def = LUXURY_RESOURCES[i];
      if (
        (def.upkeepPerSettlerPerSecond ?? 0) > 0 &&
        (state.resources?.[def.id] ?? 0) > EPSILON
      ) {
        rates[def.id] = roundResource(
          (rates[def.id] ?? 0) - population * def.upkeepPerSettlerPerSecond * (1 - luxuryReduction),
        );
      }
    }
  }

  return rates;
}

/**
 * Compute the maximum number of active units of `buildingId` sustainable
 * solely from pre-converter net input production rates.
 */
export function getMaxSustainableActiveBuildings(
  state,
  buildingId,
  baseRates = null,
  inputCapFraction = 1,
) {
  const building = BUILDINGS[buildingId];
  if (!building || building.toggleable !== true) return 0;

  const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
  if (owned <= 0) return 0;

  const rates = baseRates ?? getBaseResourceRates(state);
  let maxUnits = owned;
  const consEntries = BUILDING_CONSUMPTION_ENTRIES[buildingId];
  for (let i = 0; i < consEntries.length; i += 1) {
    const [resourceId, perUnit] = consEntries[i];
    if (perUnit <= 0) continue;
    const availRate = rates[resourceId] ?? 0;
    if (availRate < -EPSILON) {
      return 0;
    }
    const usableRate = availRate * inputCapFraction;
    maxUnits = Math.min(maxUnits, Math.floor((usableRate + EPSILON) / perUnit));
  }
  return Math.max(0, maxUnits);
}

export function isConverterStarving(state, def, active, rates) {
  const consEntries = BUILDING_CONSUMPTION_ENTRIES[def.id];
  for (let i = 0; i < consEntries.length; i += 1) {
    const [resourceId, perUnit] = consEntries[i];
    if (perUnit <= 0) continue;
    const netPerTick = ((rates[resourceId] ?? 0) - active * perUnit) / TICKS_PER_SECOND;
    if ((state.resources?.[resourceId] ?? 0) + netPerTick < -EPSILON) {
      return true;
    }
  }
  return false;
}

export function applyConverterRates(
  rates,
  def,
  units,
  multipliers,
  prodMap = null,
  energyEfficiency = 1,
) {
  const consEntries = BUILDING_CONSUMPTION_ENTRIES[def.id];
  for (let i = 0; i < consEntries.length; i += 1) {
    const [resourceId, perUnit] = consEntries[i];
    if (perUnit <= 0) continue;
    rates[resourceId] = roundResource((rates[resourceId] ?? 0) - units * perUnit);
  }
  const powerEff = (def.energyConsumption ?? 0) > 0 ? energyEfficiency : 1;
  if (!prodMap || prodMap === def.productionPerSecond) {
    const prodEntries = BUILDING_PRODUCTION_ENTRIES[def.id];
    for (let i = 0; i < prodEntries.length; i += 1) {
      const [resourceId, perSecond] = prodEntries[i];
      if (perSecond <= 0) continue;
      rates[resourceId] = roundResource(
        (rates[resourceId] ?? 0) + units * perSecond * powerEff * (multipliers[resourceId] ?? 1),
      );
    }
  } else {
    for (const resourceId in prodMap) {
      const perSecond = prodMap[resourceId];
      if (perSecond <= 0) continue;
      rates[resourceId] = roundResource(
        (rates[resourceId] ?? 0) + units * perSecond * powerEff * (multipliers[resourceId] ?? 1),
      );
    }
  }
}

/**
 * Compute net per-second production rates for all defined resources.
 */
export function getResourceRates(state, derived = null) {
  let anyActive = false;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const buildingId = TOGGLEABLE_BUILDING_IDS[i];
    const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
    if (owned > 0 && (state.activeBuildings?.[buildingId] ?? 0) > 0) {
      anyActive = true;
      break;
    }
  }
  if (!anyActive) {
    return derived?.baseRates ?? getBaseResourceRates(state, derived);
  }

  const energy = derived?.energy ?? getEnergyContext(state);
  const rates = derived?.baseRates
    ? { ...derived.baseRates }
    : getBaseResourceRates(state, { ...(derived ?? {}), energy });

  const caps = derived?.caps ?? getResourceCaps(state);
  const multipliers = derived?.multipliers ?? getResourceMultipliers(state, { energy });
  const buildingProdCache = derived?.buildingProd ?? null;

  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const buildingId = TOGGLEABLE_BUILDING_IDS[i];
    const def = BUILDINGS[buildingId];
    const owned = Math.max(0, state.buildings?.[buildingId] ?? 0);
    const active = clamp(state.activeBuildings?.[buildingId] ?? 0, 0, owned);
    if (active <= 0) continue;
    if (!hasBuildingOutputRoom(state, buildingId, { caps, baseRates: rates, buildingProd: buildingProdCache })) {
      continue;
    }

    const effectiveActive = isConverterStarving(state, def, active, rates)
      ? Math.min(active, getMaxSustainableActiveBuildings(state, buildingId, rates))
      : active;
    if (effectiveActive <= 0) continue;

    applyConverterRates(
      rates,
      def,
      effectiveActive,
      multipliers,
      buildingProdCache?.[buildingId] ?? getBuildingProductionPerSecond(state, buildingId),
      energy.efficiency,
    );
  }

  return rates;
}

/**
 * Compute seconds remaining until a resource reaches its storage cap,
 * returning 0 if full or null if the resource has no finite positive cap or positive rate.
 */
export function getTimeToCapSeconds(state, resourceId, derived = null) {
  const amount = state.resources?.[resourceId] ?? 0;
  const cap = (derived?.caps ?? getResourceCaps(state))[resourceId];
  const rate = (derived?.rates ?? getResourceRates(state))[resourceId] ?? 0;

  if (!Number.isFinite(cap) || cap <= 0) {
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
export function getTimeToEmptySeconds(state, resourceId, derived = null) {
  const amount = state.resources?.[resourceId] ?? 0;
  const rate = (derived?.rates ?? getResourceRates(state))[resourceId] ?? 0;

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
export function getTimeToAfford(state, cost, derived = null) {
  const caps = derived?.caps ?? getResourceCaps(state);
  const rates = derived?.rates ?? getResourceRates(state);

  let maxSeconds = 0;
  let capped = false;
  let stalled = false;

  for (const resourceId in cost) {
    const required = cost[resourceId];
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
 * Compute the maximum number of units of `buildingId` purchasable under current resource caps
 * and capacity limits, or null if unbounded.
 */
export function getBuildingMaxCount(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const capacityLimit = getBuildingCapacityLimit(state, buildingId);
  const currentCaps = derived?.caps ?? getResourceCaps(state);
  const baseEntries = BUILDING_BASE_COST_ENTRIES[buildingId];
  let hasBoundedCost = false;
  for (let i = 0; i < baseEntries.length; i += 1) {
    const [resourceId, baseAmount] = baseEntries[i];
    if (baseAmount > 0 && Number.isFinite(currentCaps[resourceId])) {
      hasBoundedCost = true;
      break;
    }
  }
  if (!hasBoundedCost) {
    return capacityLimit;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  const storageMult = getBuildingStorageMultiplier(state, buildingId);
  const challengeStorageMult = getChallengeStorageMultiplier(state);
  const globalStorageMult = getGlobalStorageMultiplier(state);
  const selfGlobalBonus =
    (building.globalStorageBonus ?? 0) > 0
      ? building.globalStorageBonus * getBuildingEffectMultiplier(state, buildingId) * challengeStorageMult
      : 0;
  const baseGlobalWithoutSelf = Math.max(
    challengeStorageMult,
    roundResource(globalStorageMult - owned * selfGlobalBonus),
  );
  const boundedEntries = [];
  for (let i = 0; i < baseEntries.length; i += 1) {
    const [resourceId, baseAmount] = baseEntries[i];
    const currentCap = currentCaps[resourceId];
    if (!Number.isFinite(currentCap)) continue;
    const unscaledSelfBonus = (building.storageBonus?.[resourceId] ?? 0) * storageMult;
    const unscaledBaseWithoutSelf = Math.max(
      0,
      roundResource(currentCap / globalStorageMult - owned * unscaledSelfBonus),
    );
    const costMult = getBuildingCostMultiplier(state, buildingId, resourceId);
    boundedEntries.push([baseAmount, costMult, unscaledBaseWithoutSelf, unscaledSelfBonus]);
  }

  for (let count = 0; ; count += 1) {
    if (capacityLimit !== null && count >= capacityLimit) {
      return capacityLimit;
    }
    const multiplier = Math.pow(building.costRatio, count);
    const globalMultAtCount =
      selfGlobalBonus > 0
        ? roundResource(baseGlobalWithoutSelf + count * selfGlobalBonus)
        : globalStorageMult;
    for (let i = 0; i < boundedEntries.length; i += 1) {
      const [baseAmount, costMult, unscaledBaseWithoutSelf, unscaledSelfBonus] = boundedEntries[i];
      const required = Math.ceil(baseAmount * multiplier * costMult);
      const capAtCount = Math.max(
        0,
        roundResource((unscaledBaseWithoutSelf + count * unscaledSelfBonus) * globalMultAtCount),
      );
      if (required > capAtCount + EPSILON) {
        return count;
      }
    }
    if (building.costRatio <= 1) {
      return capacityLimit;
    }
  }
}

/**
 * Compute total time remaining to reach the cap-limited maximum count of `buildingId`.
 * Returns { status: 'waiting' | 'maxed' | 'stalled' | 'unbounded', seconds: number | null, maxCount: number | null }.
 */
export function getTimeToMaxBuilding(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount =
    derived?.maxCount !== undefined
      ? derived.maxCount
      : getBuildingMaxCount(state, buildingId, derived);
  if (maxCount === null) {
    return { status: 'unbounded', seconds: null, maxCount: null };
  }

  const initialOwned = state.buildings?.[buildingId] ?? 0;
  if (initialOwned >= maxCount) {
    return { status: 'maxed', seconds: 0, maxCount };
  }

  const simState = cloneState(state);
  const baseEntries = BUILDING_BASE_COST_ENTRIES[buildingId];
  const capsImmutable =
    !(building.storageBonus && Object.keys(building.storageBonus).length > 0) &&
    !((building.globalStorageBonus ?? 0) > 0) &&
    !baseEntries.some(([resId]) => CAP_BONUS_RESOURCE_ID_SET.has(resId));
  const ratesStaticForBuilding = !RATE_AFFECTING_BUILDING_SET.has(buildingId);
  let anyActiveToggleable = false;
  for (let i = 0; i < TOGGLEABLE_BUILDING_IDS.length; i += 1) {
    const id = TOGGLEABLE_BUILDING_IDS[i];
    const ownedToggle = Math.max(0, simState.buildings?.[id] ?? 0);
    if (ownedToggle > 0 && (simState.activeBuildings?.[id] ?? 0) > 0) {
      anyActiveToggleable = true;
      break;
    }
  }

  let simCaps = null;
  let simRates = null;
  let simLuxuryMask = getActiveLuxuryMask(simState);
  let totalSeconds = 0;

  while ((simState.buildings[buildingId] ?? 0) < maxCount) {
    const owned = simState.buildings[buildingId] ?? 0;
    const cost = getBuildingCost(buildingId, owned, simState);
    const isFirstIteration = totalSeconds === 0 && owned === initialOwned;

    if (isFirstIteration) {
      simCaps = derived?.caps ?? getResourceCaps(simState);
      simRates = derived?.rates ?? getResourceRates(simState, { caps: simCaps });
    } else {
      if (!capsImmutable) {
        simCaps = getResourceCaps(simState);
      }
      const nextLuxuryMask = getActiveLuxuryMask(simState);
      if (!ratesStaticForBuilding || anyActiveToggleable || nextLuxuryMask !== simLuxuryMask) {
        simLuxuryMask = nextLuxuryMask;
        simRates = getResourceRates(simState, { caps: simCaps });
      }
    }

    const afford = getTimeToAfford(simState, cost, { caps: simCaps, rates: simRates });

    if (afford.status === 'capped') {
      break;
    }
    if (afford.status === 'stalled') {
      return { status: 'stalled', seconds: null, maxCount };
    }
    if (afford.status === 'waiting' && afford.seconds > 0) {
      for (const resourceId in simRates) {
        const rate = simRates[resourceId];
        const before = simState.resources[resourceId] ?? 0;
        const cap = simCaps[resourceId] ?? Infinity;
        simState.resources[resourceId] = clamp(before + rate * afford.seconds, 0, cap);
      }
      totalSeconds += afford.seconds;
    }

    for (const resourceId in cost) {
      const before = simState.resources[resourceId] ?? 0;
      simState.resources[resourceId] = Math.max(0, before - cost[resourceId]);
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
  for (const resourceId in cost) {
    const required = cost[resourceId];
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
export function getBuildingMaxProgress(state, buildingId, derived = null) {
  const building = BUILDINGS[buildingId];
  if (!building) {
    throw new Error(`Unknown building: ${buildingId}`);
  }

  const maxCount =
    derived?.maxCount !== undefined
      ? derived.maxCount
      : getBuildingMaxCount(state, buildingId, derived);
  if (maxCount === null) {
    return null;
  }

  const owned = state.buildings?.[buildingId] ?? 0;
  if (maxCount <= 0 || owned >= maxCount) {
    return 1;
  }

  const nextProgress =
    derived?.nextProgress !== undefined
      ? derived.nextProgress
      : getCostProgress(state, getBuildingCost(buildingId, owned, state));
  return clamp((owned + nextProgress) / maxCount, 0, 1);
}

/**
 * Check whether the current state has enough resources to pay `cost`.
 */
export function canAfford(state, cost) {
  for (const resourceId in cost) {
    const available = state.resources?.[resourceId] ?? 0;
    if (available + EPSILON < cost[resourceId]) {
      return false;
    }
  }
  return true;
}

/**
 * Check whether the current state has enough resources to pay pre-flattened `[resourceId, amount]` entries.
 */
export function canAffordEntries(state, entries) {
  const resources = state.resources;
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if ((resources?.[entry[0]] ?? 0) + EPSILON < entry[1]) {
      return false;
    }
  }
  return true;
}

/**
 * Check whether `recipeId` has room under resource caps for at least one output.
 */
export function hasRecipeOutputRoom(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  const outEntries = derived?.recipeOutputEntries?.[recipeId];
  if (outEntries) {
    const resources = state.resources;
    for (let i = 0; i < outEntries.length; i += 1) {
      const entry = outEntries[i];
      if (entry[1] <= 0) continue;
      const cap = caps[entry[0]] ?? Infinity;
      if ((resources?.[entry[0]] ?? 0) < cap - EPSILON) {
        return true;
      }
    }
    return false;
  }
  const outputs = derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, derived);
  for (const resourceId in outputs) {
    if (outputs[resourceId] <= 0) continue;
    const current = state.resources?.[resourceId] ?? 0;
    const cap = caps[resourceId] ?? Infinity;
    if (current < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `recipeId` is unlocked in the given state.
 */
export function isRecipeUnlocked(state, recipeId) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  return isCompiledRequirementMet(state, COMPILED_RECIPE_REQUIRES[recipeId]);
}

/**
 * Compute maximum number of times `recipeId` can currently be crafted in bulk.
 */
export function getMaxCraftCount(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return 0;
  if (derived?.preValidated !== true) {
    if (!isRecipeUnlocked(state, recipeId)) return 0;
    if (!hasRecipeOutputRoom(state, recipeId, derived)) return 0;
  }

  const caps = derived?.caps ?? getResourceCaps(state);
  const resources = state.resources;
  let maxByInputs = Infinity;
  const inputEntries = derived?.recipeInputEntries?.[recipeId];
  if (inputEntries) {
    for (let i = 0; i < inputEntries.length; i += 1) {
      const entry = inputEntries[i];
      const required = entry[1];
      if (required <= 0) continue;
      const available = resources?.[entry[0]] ?? 0;
      maxByInputs = Math.min(maxByInputs, Math.floor((available + EPSILON) / required));
    }
  } else {
    const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
    for (const resourceId in inputs) {
      const required = inputs[resourceId];
      if (required <= 0) continue;
      const available = resources?.[resourceId] ?? 0;
      maxByInputs = Math.min(maxByInputs, Math.floor((available + EPSILON) / required));
    }
  }
  if (!Number.isFinite(maxByInputs) || maxByInputs <= 0) {
    return 0;
  }

  let allOutputsCapped = true;
  let maxByRoom = 0;
  const outEntries = derived?.recipeOutputEntries?.[recipeId];
  if (outEntries) {
    for (let i = 0; i < outEntries.length; i += 1) {
      const entry = outEntries[i];
      const resourceId = entry[0];
      const gain = entry[1];
      if (gain <= 0) continue;
      const cap = caps[resourceId] ?? Infinity;
      if (!Number.isFinite(cap)) {
        allOutputsCapped = false;
        break;
      }
      const current = resources?.[resourceId] ?? 0;
      const room = Math.max(0, cap - current - EPSILON);
      if (room > 0) {
        maxByRoom = Math.max(maxByRoom, Math.ceil(room / gain));
      }
    }
  } else {
    const outputs = derived?.recipeOutputs?.[recipeId] ?? getRecipeOutputs(state, recipeId, derived);
    for (const resourceId in outputs) {
      const gain = outputs[resourceId];
      if (gain <= 0) continue;
      const cap = caps[resourceId] ?? Infinity;
      if (!Number.isFinite(cap)) {
        allOutputsCapped = false;
        break;
      }
      const current = resources?.[resourceId] ?? 0;
      const room = Math.max(0, cap - current - EPSILON);
      if (room > 0) {
        maxByRoom = Math.max(maxByRoom, Math.ceil(room / gain));
      }
    }
  }

  return allOutputsCapped ? Math.min(maxByInputs, maxByRoom) : maxByInputs;
}

/**
 * Check whether `recipeId` can be crafted with current unlock status, resources, and storage room.
 */
export function canCraftRecipe(state, recipeId, derived = null) {
  const recipe = RECIPES[recipeId];
  if (!recipe) return false;
  const inputs = derived?.recipeInputs?.[recipeId] ?? getRecipeInputs(state, recipeId);
  return (
    isRecipeUnlocked(state, recipeId) &&
    canAfford(state, inputs) &&
    hasRecipeOutputRoom(state, recipeId, derived)
  );
}

/**
 * Check whether `expeditionId` is unlocked in the given state.
 */
export function isExpeditionUnlocked(state, expeditionId) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;
  return isCompiledRequirementMet(state, COMPILED_EXPEDITION_REQUIRES[expeditionId]);
}

/**
 * Check whether `expeditionId` has room under resource caps for at least one yield.
 */
export function hasExpeditionOutputRoom(state, expeditionId, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;

  const caps = derived?.caps ?? getResourceCaps(state);
  const yields = EXPEDITION_YIELD_ENTRIES[expeditionId];
  for (let i = 0; i < yields.length; i += 1) {
    const [resourceId, gain] = yields[i];
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    const current = state.resources?.[resourceId] ?? 0;
    if (current < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether `expeditionId` is unlocked, affordable, and has storage room for yields.
 */
export function canLaunchExpedition(state, expeditionId, derived = null) {
  const expedition = EXPEDITIONS[expeditionId];
  if (!expedition) return false;
  return (
    isExpeditionUnlocked(state, expeditionId) &&
    canAfford(state, expedition.cost) &&
    hasExpeditionOutputRoom(state, expeditionId, derived)
  );
}

/**
 * Check whether `polityId` has met its unlock prerequisites.
 */
export function isPolityUnlocked(state, polityId) {
  const polity = POLITIES[polityId];
  if (!polity) return false;
  return isCompiledRequirementMet(state, COMPILED_POLITY_REQUIRES[polityId]);
}

/**
 * Check whether `polityId` has been discovered by an envoy.
 */
export function isPolityDiscovered(state, polityId) {
  const polity = POLITIES[polityId];
  if (!polity) return false;
  return state?.diplomacy?.polities?.[polityId]?.discovered === true;
}

/**
 * Check whether Diplomacy & Trade UI is unlocked (any polity unlocked/discovered or Harbor unlocked).
 */
export function isDiplomacyUnlocked(state) {
  if (isBuildingUnlocked(state, 'harbor') || (state?.buildings?.harbor ?? 0) > 0) {
    return true;
  }
  for (let i = 0; i < POLITY_IDS.length; i += 1) {
    const id = POLITY_IDS[i];
    if (isPolityDiscovered(state, id) || isPolityUnlocked(state, id)) {
      return true;
    }
  }
  return false;
}

/**
 * Check whether an envoy can currently be sent to discover `polityId`.
 */
export function canDiscoverPolity(state, polityId) {
  if (isDiplomacyDisabled(state)) return false;
  const polity = POLITIES[polityId];
  if (!polity) return false;
  return (
    !isPolityDiscovered(state, polityId) &&
    isPolityUnlocked(state, polityId) &&
    canAfford(state, polity.discoveryCost)
  );
}

/**
 * Derive current diplomatic standing tier for `polityId` from its embassy count.
 */
export function getPolityStanding(state, polityId) {
  const embassies = Math.max(0, state?.diplomacy?.polities?.[polityId]?.embassies ?? 0);
  let currentIdx = 0;
  for (let i = 1; i < STANDING_TIERS.length; i += 1) {
    if (embassies >= STANDING_TIERS[i].minEmbassies) {
      currentIdx = i;
    } else {
      break;
    }
  }
  const current = STANDING_TIERS[currentIdx];
  const nextTier = STANDING_TIERS[currentIdx + 1] ?? null;
  return {
    name: current.name,
    embassies,
    minEmbassies: current.minEmbassies,
    nextTier,
  };
}

/**
 * Compute the scaled resource cost for the next Embassy with `polityId`.
 */
export function getEmbassyCost(polityId, count = 0) {
  const polity = POLITIES[polityId];
  if (!polity) {
    throw new Error(`Unknown polity: ${polityId}`);
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Invalid embassy count for ${polityId}: ${count}`);
  }
  const cost = {};
  const mult = Math.pow(polity.embassyCostRatio, count);
  const baseEntries = POLITY_EMBASSY_BASE_COST_ENTRIES[polityId];
  for (let i = 0; i < baseEntries.length; i += 1) {
    const [resourceId, baseAmount] = baseEntries[i];
    cost[resourceId] = Math.ceil(baseAmount * mult);
  }
  return cost;
}

/**
 * Compute the cap-limited maximum number of Embassies buildable for `polityId`.
 */
export function getEmbassyMaxCount(state, polityId, derived = null) {
  const polity = POLITIES[polityId];
  if (!polity) {
    throw new Error(`Unknown polity: ${polityId}`);
  }
  const currentCaps = derived?.caps ?? getResourceCaps(state);
  const baseEntries = POLITY_EMBASSY_BASE_COST_ENTRIES[polityId];
  let hasBoundedCost = false;
  for (let i = 0; i < baseEntries.length; i += 1) {
    const [resourceId, baseAmount] = baseEntries[i];
    if (baseAmount > 0 && Number.isFinite(currentCaps[resourceId])) {
      hasBoundedCost = true;
      break;
    }
  }
  if (!hasBoundedCost) return null;

  for (let count = 0; ; count += 1) {
    const mult = Math.pow(polity.embassyCostRatio, count);
    for (let i = 0; i < baseEntries.length; i += 1) {
      const [resourceId, baseAmount] = baseEntries[i];
      const cap = currentCaps[resourceId];
      if (!Number.isFinite(cap)) continue;
      if (Math.ceil(baseAmount * mult) > cap + EPSILON) {
        return count;
      }
    }
    if (polity.embassyCostRatio <= 1) {
      return null;
    }
  }
}

/**
 * Check whether an Embassy can currently be built for `polityId`.
 */
export function canBuildEmbassy(state, polityId) {
  if (isDiplomacyDisabled(state)) return false;
  if (!isPolityDiscovered(state, polityId)) return false;
  const embassies = Math.max(0, state?.diplomacy?.polities?.[polityId]?.embassies ?? 0);
  return canAfford(state, getEmbassyCost(polityId, embassies));
}

/**
 * Compute trade yield multiplier for `polityId` from Embassies, Trade Ships, Cartography, and Merchant Guilds.
 */
export function getTradeYieldMultiplier(state, polityId) {
  const polity = POLITIES[polityId];
  if (!polity) return 1;
  const embassies = Math.max(0, state?.diplomacy?.polities?.[polityId]?.embassies ?? 0);
  const ships = Math.max(0, state?.buildings?.tradeShip ?? 0);
  const shipScale = polity.shipYieldScale ?? 1;
  let mult =
    1 +
    embassies * EMBASSY_YIELD_BONUS_PER_LEVEL +
    ships * TRADE_SHIP_BASE_YIELD_BONUS * shipScale;

  for (let i = 0; i < TRADE_YIELD_TECHS.length; i += 1) {
    const [techId, def] = TRADE_YIELD_TECHS[i];
    if (state?.technologies?.[techId] === true) {
      mult += def.tradeYieldBonus ?? 0;
    }
  }
  for (let i = 0; i < BUILDING_TRADE_YIELD_UPGRADES.length; i += 1) {
    const [upgradeId, def] = BUILDING_TRADE_YIELD_UPGRADES[i];
    if (state?.upgrades?.[upgradeId] !== true) continue;
    for (const [buildingId, perBuilding] of Object.entries(def.buildingTradeYieldBonus)) {
      mult += (state?.buildings?.[buildingId] ?? 0) * perBuilding;
    }
  }
  if (state?.meta?.perks?.expeditedLogistics === true) {
    mult += EPOCH_PERKS.expeditedLogistics.tradeYieldBonus ?? 0;
  }
  return roundResource(mult);
}

/**
 * Compute deterministic per-trade yields for `polityId` including Embassy bonuses and Trade multipliers.
 */
export function getPolityTradeYields(state, polityId) {
  const polity = POLITIES[polityId];
  if (!polity) return {};
  const embassies = Math.max(0, state?.diplomacy?.polities?.[polityId]?.embassies ?? 0);
  const mult = getTradeYieldMultiplier(state, polityId);
  const yields = {};
  for (const [resourceId, baseAmount] of Object.entries(polity.tradeYields ?? {})) {
    const embassyBonus = embassies >= 1 ? (polity.embassyBonusYields?.[resourceId] ?? 0) : 0;
    yields[resourceId] = roundResource((baseAmount + embassyBonus) * mult);
  }
  if (embassies >= 1 && polity.embassyBonusYields) {
    for (const [resourceId, bonusAmount] of Object.entries(polity.embassyBonusYields)) {
      if (yields[resourceId] === undefined) {
        yields[resourceId] = roundResource(bonusAmount * mult);
      }
    }
  }
  return yields;
}

/**
 * Check whether `polityId` has storage room for at least one trade yield.
 */
export function hasTradeOutputRoom(state, polityId, derived = null) {
  const polity = POLITIES[polityId];
  if (!polity) return false;
  const caps = derived?.caps ?? getResourceCaps(state);
  const yields = derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);
  for (const resourceId in yields) {
    if (yields[resourceId] <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      return true;
    }
    if ((state.resources?.[resourceId] ?? 0) < cap - EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Compute maximum number of bulk trades executable with `polityId`.
 */
export function getMaxTradeCount(state, polityId, derived = null) {
  if (isDiplomacyDisabled(state)) return 0;
  const polity = POLITIES[polityId];
  if (!polity || !isPolityDiscovered(state, polityId)) return 0;
  const caps = derived?.caps ?? getResourceCaps(state);
  const yields = derived?.polityTradeYields?.[polityId] ?? getPolityTradeYields(state, polityId);
  if (
    !hasTradeOutputRoom(
      state,
      polityId,
      derived?.polityTradeYields ? derived : { caps, polityTradeYields: { [polityId]: yields } },
    )
  ) {
    return 0;
  }

  const costEntries = POLITY_TRADE_COST_ENTRIES[polityId];
  let maxByInputs = Infinity;
  for (let i = 0; i < costEntries.length; i += 1) {
    const [resourceId, required] = costEntries[i];
    if (required <= 0) continue;
    const available = state.resources?.[resourceId] ?? 0;
    maxByInputs = Math.min(maxByInputs, Math.floor((available + EPSILON) / required));
  }
  if (!Number.isFinite(maxByInputs) || maxByInputs <= 0) {
    return 0;
  }

  let allOutputsCapped = true;
  let maxByRoom = 0;
  for (const resourceId in yields) {
    const gain = yields[resourceId];
    if (gain <= 0) continue;
    const cap = caps[resourceId] ?? Infinity;
    if (!Number.isFinite(cap)) {
      allOutputsCapped = false;
      break;
    }
    const current = state.resources?.[resourceId] ?? 0;
    const room = Math.max(0, cap - current - EPSILON);
    if (room > 0) {
      maxByRoom = Math.max(maxByRoom, Math.ceil(room / gain));
    }
  }

  return allOutputsCapped ? Math.min(maxByInputs, maxByRoom) : maxByInputs;
}

/**
 * Check whether `polityId` is discovered, affordable, and has storage room for trade yields.
 */
export function canTradePolity(state, polityId, derived = null) {
  return getMaxTradeCount(state, polityId, derived) > 0;
}

/**
 * Return the active Challenge definition for `state`, or null if none is active.
 */
export function getActiveChallenge(state) {
  const id = state?.meta?.activeChallenge;
  return typeof id === 'string' && CHALLENGES[id] ? CHALLENGES[id] : null;
}

/**
 * Check whether the active Challenge enables `ruleKey`.
 */
export function hasActiveChallengeRule(state, ruleKey) {
  return Boolean(getActiveChallenge(state)?.rules?.[ruleKey]);
}

/**
 * Check whether automated directives are disabled by the active Challenge (e.g. Ironman).
 */
export function isAutoplayDisabled(state) {
  return hasActiveChallengeRule(state, 'disableAutoplay');
}

/**
 * Check whether diplomacy, embassies, and trade are disabled by the active Challenge (e.g. Autarky).
 */
export function isDiplomacyDisabled(state) {
  return hasActiveChallengeRule(state, 'disableDiplomacy');
}

/**
 * Return global finite storage cap multiplier imposed by the active Challenge (1 normally, 0.5 under Frugal Stores).
 */
export function getChallengeStorageMultiplier(state) {
  return getActiveChallenge(state)?.rules?.storageCapMultiplier ?? 1;
}

/**
 * Check whether `challengeId` has already been completed on this timeline.
 */
export function isChallengeCompleted(state, challengeId) {
  return Boolean(CHALLENGES[challengeId]) && state?.meta?.completedChallenges?.[challengeId] === true;
}

/**
 * Check whether the current run meets the completion goal for its active Challenge.
 */
export function isActiveChallengeGoalMet(state) {
  const active = getActiveChallenge(state);
  if (!active) return false;
  return isCompiledRequirementMet(state, COMPILED_CHALLENGE_GOALS[active.id]);
}

/**
 * Check whether `challengeId` can currently be started (no challenge already active).
 */
export function canStartChallenge(state, challengeId) {
  return Boolean(CHALLENGES[challengeId]) && !getActiveChallenge(state);
}

/**
 * Check whether the active Challenge goal is met and ready to claim.
 */
export function canCompleteChallenge(state) {
  return isActiveChallengeGoalMet(state);
}

/**
 * Check whether an active Challenge can currently be abandoned.
 */
export function canAbandonChallenge(state) {
  return Boolean(getActiveChallenge(state));
}

/**
 * Check whether `perkId` has already been purchased on this timeline.
 */
export function isEpochPerkOwned(state, perkId) {
  return Boolean(EPOCH_PERKS[perkId]) && state?.meta?.perks?.[perkId] === true;
}

/**
 * Check whether `perkId` has met its prerequisite Epoch Perks.
 */
export function isEpochPerkUnlocked(state, perkId) {
  const def = EPOCH_PERKS[perkId];
  if (!def) return false;
  const reqPerks = def.requires?.perks;
  if (!reqPerks) return true;
  for (let i = 0; i < reqPerks.length; i += 1) {
    if (state?.meta?.perks?.[reqPerks[i]] !== true) {
      return false;
    }
  }
  return true;
}

/**
 * Check whether `perkId` is unlocked, unowned, and affordable with spendable Legacy.
 */
export function canBuyEpochPerk(state, perkId) {
  const def = EPOCH_PERKS[perkId];
  if (!def) return false;
  return (
    !isEpochPerkOwned(state, perkId) &&
    isEpochPerkUnlocked(state, perkId) &&
    (state?.meta?.legacy ?? 0) >= def.cost
  );
}

/**
 * Compute itemized Legacy earned on resetting the current run.
 */
export function getPendingLegacyBreakdown(state) {
  const pop = getPopulation(state);
  const population = Math.max(0, pop - LEGACY_POPULATION_THRESHOLD);
  const eraId = getSettlementEra(state).id;
  const era = LEGACY_ERA_BONUSES[eraId] ?? 0;
  let researchedTechs = 0;
  for (let i = 0; i < TECH_IDS.length; i += 1) {
    if (state?.technologies?.[TECH_IDS[i]] === true) {
      researchedTechs += 1;
    }
  }
  const technologies = Math.floor(researchedTechs / LEGACY_TECHS_PER_POINT);
  const devotion = getDevotionTier(state).tier * LEGACY_PER_DEVOTION_TIER;
  let completedMissions = 0;
  for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
    if (state?.space?.missions?.[SPACE_MISSION_IDS[i]] === true) {
      completedMissions += 1;
    }
  }
  const spaceMissions = completedMissions * LEGACY_PER_SPACE_MISSION;
  const runLegacy = population + era + technologies + devotion + spaceMissions;

  const activeChallenge = getActiveChallenge(state);
  const challengeBonus =
    activeChallenge &&
    isActiveChallengeGoalMet(state) &&
    !isChallengeCompleted(state, activeChallenge.id)
      ? (activeChallenge.legacyReward ?? 0)
      : 0;

  return {
    population,
    era,
    technologies,
    devotion,
    spaceMissions,
    runLegacy,
    challengeBonus,
    total: runLegacy + challengeBonus,
  };
}

/**
 * Return total Legacy that would be gained by resetting the current timeline run.
 */
export function getPendingLegacyGain(state) {
  return getPendingLegacyBreakdown(state).total;
}

/**
 * Check whether the current timeline run has earned at least 1 Legacy or met its active Challenge goal.
 */
export function canResetTimeline(state) {
  const bd = getPendingLegacyBreakdown(state);
  return bd.runLegacy >= 1 || isActiveChallengeGoalMet(state);
}

/**
 * Compute speed-only global production bonus from cumulative Legacy earned on this timeline.
 */
export function getLegacyProductionBonus(state) {
  const totalEarned = Math.max(0, state?.meta?.totalLegacyEarned ?? 0);
  const raw = totalEarned * LEGACY_PROD_BONUS_PER_POINT;
  if (raw <= 0) return 0;
  if (raw <= LEGACY_PROD_LINEAR_CAP) {
    return roundResource(raw);
  }
  const excess = raw - LEGACY_PROD_LINEAR_CAP;
  return roundResource(
    LEGACY_PROD_LINEAR_CAP +
      (LEGACY_PROD_ASYMPTOTIC_EXTRA * excess) / (LEGACY_PROD_ASYMPTOTIC_EXTRA + excess),
  );
}

/**
 * Compute aggregate speed-only global and per-resource production bonuses from Legacy, Epoch Perks,
 * and completed Challenges.
 */
export function getMetaProductionBonuses(state) {
  let globalBonus = getLegacyProductionBonus(state);
  const byResource = {};

  const perks = state?.meta?.perks;
  if (perks) {
    for (let i = 0; i < EPOCH_PERK_ENTRIES.length; i += 1) {
      const [perkId, def] = EPOCH_PERK_ENTRIES[i];
      if (perks[perkId] !== true) continue;
      if ((def.globalProductionBonus ?? 0) > 0) {
        globalBonus += def.globalProductionBonus;
      }
      if (def.productionMultiplier) {
        for (const [resId, bonus] of Object.entries(def.productionMultiplier)) {
          byResource[resId] = roundResource((byResource[resId] ?? 0) + bonus);
        }
      }
    }
  }

  const completed = state?.meta?.completedChallenges;
  if (completed) {
    for (let i = 0; i < CHALLENGE_ENTRIES.length; i += 1) {
      const [challengeId, def] = CHALLENGE_ENTRIES[i];
      if (completed[challengeId] !== true || !def.reward) continue;
      if ((def.reward.globalProductionBonus ?? 0) > 0) {
        globalBonus += def.reward.globalProductionBonus;
      }
      if (def.reward.productionMultiplier) {
        for (const [resId, bonus] of Object.entries(def.reward.productionMultiplier)) {
          byResource[resId] = roundResource((byResource[resId] ?? 0) + bonus);
        }
      }
    }
  }

  return {
    globalBonus: roundResource(globalBonus),
    byResource,
  };
}

/**
 * Return cumulative simulation ticks across all runs on this timeline.
 */
export function getLifetimeTicks(state) {
  const prior = Math.max(0, state?.meta?.stats?.priorTicks ?? 0);
  const cur = Math.max(0, state?.tick ?? 0);
  return prior + cur;
}

/**
 * Derive merged lifetime statistics across `state.meta.stats` and the current live run.
 */
export function getLifetimeStats(state) {
  const stats = state?.meta?.stats;
  const pop = getPopulation(state);
  const era = getSettlementEra(state);
  const storedHighestId =
    typeof stats?.highestEraId === 'string' && ERA_INDEX_BY_ID[stats.highestEraId] !== undefined
      ? stats.highestEraId
      : 'era1';
  const liveEraIdx = ERA_INDEX_BY_ID[era.id] ?? 0;
  const storedEraIdx = ERA_INDEX_BY_ID[storedHighestId] ?? 0;
  const highestEraId = liveEraIdx >= storedEraIdx ? era.id : storedHighestId;

  const erasReached = {};
  for (let i = 0; i < ERA_IDS.length; i += 1) {
    const id = ERA_IDS[i];
    erasReached[id] =
      id === 'era1' ||
      stats?.erasReached?.[id] === true ||
      i <= liveEraIdx;
  }

  let challengesCompleted = 0;
  for (let i = 0; i < CHALLENGE_IDS.length; i += 1) {
    if (state?.meta?.completedChallenges?.[CHALLENGE_IDS[i]] === true) {
      challengesCompleted += 1;
    }
  }

  return {
    totalTicks: getLifetimeTicks(state),
    resets: Math.max(0, state?.meta?.resets ?? 0),
    maxPopulation: Math.max(stats?.maxPopulation ?? 0, pop),
    highestEraId,
    erasReached,
    bestResetLegacy: Math.max(0, stats?.bestResetLegacy ?? 0),
    challengesCompleted: Math.max(stats?.totalChallengesCompleted ?? 0, challengesCompleted),
    totalEpochLeaps: Math.max(0, stats?.totalEpochLeaps ?? 0),
  };
}

function checkAchievementLive(state, achievementId, context = null) {
  const def = ACHIEVEMENTS[achievementId];
  if (!def?.criteria) return false;
  const c = def.criteria;
  if (typeof c.minPopulation === 'number') {
    const maxPop = context?.maxPopulation ?? Math.max(state?.meta?.stats?.maxPopulation ?? 0, getPopulation(state));
    if (maxPop < c.minPopulation) return false;
  }
  if (c.eraId) {
    const targetIdx = ERA_INDEX_BY_ID[c.eraId] ?? Infinity;
    const highestId = context?.highestEraId ?? getLifetimeStats(state).highestEraId;
    const highestIdx = ERA_INDEX_BY_ID[highestId] ?? 0;
    if (highestIdx < targetIdx) return false;
  }
  if (c.allSpaceMissions === true) {
    for (let i = 0; i < SPACE_MISSION_IDS.length; i += 1) {
      if (state?.space?.missions?.[SPACE_MISSION_IDS[i]] !== true) {
        return false;
      }
    }
  }
  if (typeof c.minDevotionTier === 'number') {
    if (getDevotionTier(state).tier < c.minDevotionTier) return false;
  }
  if (typeof c.minLifetimeYears === 'number') {
    if (getLifetimeTicks(state) < c.minLifetimeYears * TICKS_PER_YEAR) return false;
  }
  if (typeof c.minResets === 'number') {
    if ((state?.meta?.resets ?? 0) < c.minResets) return false;
  }
  if (typeof c.minChallengesCompleted === 'number') {
    const completedCount = context?.challengesCompleted ?? getLifetimeStats(state).challengesCompleted;
    if (completedCount < c.minChallengesCompleted) return false;
  }
  if (c.buildings) {
    for (const [bId, minCount] of Object.entries(c.buildings)) {
      if ((state?.buildings?.[bId] ?? 0) < minCount) return false;
    }
  }
  if (typeof c.minEpochLeaps === 'number') {
    if ((state?.meta?.stats?.totalEpochLeaps ?? 0) < c.minEpochLeaps) return false;
  }
  return true;
}

/**
 * Check whether `achievementId` is unlocked (either previously latched or met in the live run).
 */
export function isAchievementUnlocked(state, achievementId) {
  if (!ACHIEVEMENTS[achievementId]) return false;
  if (state?.meta?.achievements?.[achievementId] === true) return true;
  return checkAchievementLive(state, achievementId);
}

/**
 * Update `state.meta.stats` and latch structural achievements in place on structural changes.
 */
export function syncStructuralMeta(state) {
  if (!state || typeof state !== 'object') return;
  if (!state.meta || typeof state.meta !== 'object') {
    state.meta = createInitialMeta();
  }
  const meta = state.meta;
  const stats = meta.stats;
  const pop = getPopulation(state);
  if (pop > stats.maxPopulation) {
    stats.maxPopulation = pop;
  }

  const era = getSettlementEra(state);
  const liveEraIdx = ERA_INDEX_BY_ID[era.id] ?? 0;
  const storedEraIdx = ERA_INDEX_BY_ID[stats.highestEraId] ?? 0;
  if (liveEraIdx > storedEraIdx) {
    stats.highestEraId = era.id;
  }
  for (let i = 0; i <= liveEraIdx && i < ERA_IDS.length; i += 1) {
    stats.erasReached[ERA_IDS[i]] = true;
  }

  let challengesCompleted = 0;
  for (let i = 0; i < CHALLENGE_IDS.length; i += 1) {
    if (meta.completedChallenges?.[CHALLENGE_IDS[i]] === true) {
      challengesCompleted += 1;
    }
  }
  stats.totalChallengesCompleted = Math.max(stats.totalChallengesCompleted ?? 0, challengesCompleted);

  const highestEraId = stats.highestEraId;
  const context = {
    maxPopulation: stats.maxPopulation,
    highestEraId,
    challengesCompleted: stats.totalChallengesCompleted,
  };
  for (let i = 0; i < ACHIEVEMENT_ENTRIES.length; i += 1) {
    const [achId, def] = ACHIEVEMENT_ENTRIES[i];
    if (meta.achievements[achId] === true) continue;
    if (def.criteria?.minLifetimeYears !== undefined) continue;
    if (checkAchievementLive(state, achId, context)) {
      meta.achievements[achId] = true;
    }
  }
}

/**
 * Latch all achievements (including time-based lifetime milestones) prior to a reset or challenge transition.
 */
export function latchAllAchievements(state) {
  syncStructuralMeta(state);
  const meta = state.meta;
  for (let i = 0; i < ACHIEVEMENT_ENTRIES.length; i += 1) {
    const [achId] = ACHIEVEMENT_ENTRIES[i];
    if (meta.achievements[achId] === true) continue;
    if (checkAchievementLive(state, achId)) {
      meta.achievements[achId] = true;
    }
  }
}

function isCosmeticRequirementMet(state, req) {
  if (!req) return true;
  if (typeof req.minResets === 'number' && (state?.meta?.resets ?? 0) < req.minResets) {
    return false;
  }
  if (typeof req.minTotalLegacy === 'number' && (state?.meta?.totalLegacyEarned ?? 0) < req.minTotalLegacy) {
    return false;
  }
  if (typeof req.minChallengesCompleted === 'number') {
    if (getLifetimeStats(state).challengesCompleted < req.minChallengesCompleted) {
      return false;
    }
  }
  if (req.challengeId && !isChallengeCompleted(state, req.challengeId)) {
    return false;
  }
  if (req.perkId && !isEpochPerkOwned(state, req.perkId)) {
    return false;
  }
  if (req.eraId) {
    const targetIdx = ERA_INDEX_BY_ID[req.eraId] ?? Infinity;
    const highestId = getLifetimeStats(state).highestEraId;
    const highestIdx = ERA_INDEX_BY_ID[highestId] ?? 0;
    if (highestIdx < targetIdx) return false;
  }
  if (Array.isArray(req.any) && req.any.length > 0) {
    return req.any.some((branch) => isCosmeticRequirementMet(state, branch));
  }
  return true;
}

/**
 * Check whether a cosmetic `'crest'` or `'theme'` option is unlocked on this timeline.
 */
export function isCosmeticUnlocked(state, kind, id) {
  const def = kind === 'crest' ? COSMETIC_CRESTS[id] : kind === 'theme' ? COSMETIC_THEMES[id] : null;
  if (!def) return false;
  return isCosmeticRequirementMet(state, def.requires);
}

/**
 * Check whether Chronology & Deep Time UI and structures are unlocked.
 */
export function isChronologyUnlocked(state) {
  return (
    state?.technologies?.chronology === true ||
    isTechUnlocked(state, 'chronology') ||
    (state?.buildings?.chronoForge ?? 0) > 0
  );
}

/**
 * Compute fractional cross-reset resource carry-over from Chrono-Anchors,
 * soft-capped at CHRONO_ANCHOR_CARRY_OVER_SOFT_CAP.
 */
export function getChronoAnchorCarryOverFraction(state) {
  let raw = 0;
  for (let i = 0; i < CARRY_OVER_BUILDINGS.length; i += 1) {
    const [buildingId, def] = CARRY_OVER_BUILDINGS[i];
    const owned = Math.max(0, state?.buildings?.[buildingId] ?? 0);
    if (owned > 0) {
      raw +=
        owned *
        (def.resetCarryOverFraction ?? 0) *
        getBuildingEffectMultiplier(state, buildingId);
    }
  }
  return applySoftCap(raw, CHRONO_ANCHOR_CARRY_OVER_SOFT_CAP);
}

/**
 * Compute carry-over resource snapshot from Chrono-Anchors for voluntary Timeline Resets
 * (excluding volatile civic gauges such as Stamina and Faith).
 */
export function computeChronoAnchorCarryOver(state) {
  const fraction = getChronoAnchorCarryOverFraction(state);
  const resources = {};
  let resourceCount = 0;
  if (fraction <= 0) {
    return { fraction: 0, resources, resourceCount: 0 };
  }
  for (let i = 0; i < RESOURCE_IDS.length; i += 1) {
    const resId = RESOURCE_IDS[i];
    if (CARRY_OVER_EXCLUDED_RESOURCE_SET.has(resId)) continue;
    const current = Math.max(0, state?.resources?.[resId] ?? 0);
    if (current <= 0) continue;
    const carried = roundResource(current * fraction);
    if (carried > 0) {
      resources[resId] = carried;
      resourceCount += 1;
    }
  }
  return { fraction, resources, resourceCount };
}

/**
 * Preview carry-over resources clamped to fresh post-reset storage caps.
 */
export function getChronoAnchorCarryOverPreview(state) {
  const raw = computeChronoAnchorCarryOver(state);
  if (raw.fraction <= 0 || raw.resourceCount === 0) {
    return { fraction: raw.fraction, resources: {}, resourceCount: 0 };
  }
  const previewMeta = cloneMeta(state?.meta);
  previewMeta.activeChallenge = null;
  const freshCaps = getResourceCaps(createResetRunState(previewMeta));
  const resources = {};
  let resourceCount = 0;
  for (const [resId, amount] of Object.entries(raw.resources)) {
    const cap = freshCaps[resId] ?? Infinity;
    const clamped = Number.isFinite(cap) ? roundResource(Math.min(cap, amount)) : amount;
    if (clamped > 0) {
      resources[resId] = clamped;
      resourceCount += 1;
    }
  }
  return {
    fraction: raw.fraction,
    resources,
    resourceCount,
  };
}

/**
 * Check whether `leapId` has met its unlock prerequisites.
 */
export function isEpochLeapUnlocked(state, leapId) {
  const def = EPOCH_LEAPS[leapId];
  if (!def) return false;
  return isCompiledRequirementMet(state, COMPILED_EPOCH_LEAP_REQUIRES[leapId]);
}

/**
 * Compute scaled resource cost for triggering `leapId` based on leaps performed in this run.
 */
export function getEpochLeapCost(state, leapId) {
  const def = EPOCH_LEAPS[leapId];
  if (!def) return {};
  const leapsPerformed = Math.max(0, state?.chronology?.leapsPerformed ?? 0);
  const steps = Math.min(leapsPerformed, EPOCH_LEAP_MAX_SCALING_STEPS);
  const mult = Math.pow(EPOCH_LEAP_COST_RATIO, steps);
  const cost = {};
  for (const [resId, baseAmount] of Object.entries(def.baseCost ?? {})) {
    cost[resId] = Math.ceil(baseAmount * mult);
  }
  return cost;
}

/**
 * Compute effective cooldown in ticks for `leapId` after upgrade cooldown reductions.
 */
export function getEpochLeapCooldownTicks(state, leapId) {
  const def = EPOCH_LEAPS[leapId];
  if (!def) return 0;
  let totalReduction = 0;
  for (let i = 0; i < LEAP_COOLDOWN_UPGRADES.length; i += 1) {
    const [upgradeId, upDef] = LEAP_COOLDOWN_UPGRADES[i];
    if (state?.upgrades?.[upgradeId] === true) {
      totalReduction += upDef.leapCooldownReduction ?? 0;
    }
  }
  return Math.max(1, Math.round(def.cooldownTicks * Math.max(0.2, 1 - totalReduction)));
}

/**
 * Return remaining Epoch Leap cooldown ticks before the next leap can be triggered.
 */
export function getEpochLeapRemainingCooldownTicks(state) {
  const until = state?.chronology?.leapCooldownUntilTick ?? 0;
  const cur = state?.tick ?? 0;
  return Math.max(0, until - cur);
}

/**
 * Check whether `leapId` is unlocked, off cooldown, and affordable.
 */
export function canTriggerEpochLeap(state, leapId) {
  const def = EPOCH_LEAPS[leapId];
  if (!def) return false;
  return (
    isEpochLeapUnlocked(state, leapId) &&
    getEpochLeapRemainingCooldownTicks(state) === 0 &&
    canAfford(state, getEpochLeapCost(state, leapId))
  );
}

/**
 * Summarize Deep-Time Archive and Chronicle Vault aggregate endgame contributions.
 */
export function getDeepTimeArchiveStats(state) {
  const archiveCount = Math.max(0, state?.buildings?.deepTimeArchive ?? 0);
  const vaultCount = Math.max(0, state?.buildings?.chronicleVault ?? 0);
  const archiveMult = getBuildingEffectMultiplier(state, 'deepTimeArchive');
  const vaultMult = getBuildingEffectMultiplier(state, 'chronicleVault');
  const archiveDef = BUILDINGS.deepTimeArchive;
  const vaultDef = BUILDINGS.chronicleVault;
  const globalProductionBonus = roundResource(
    archiveCount * (archiveDef.globalProductionBonus ?? 0) * archiveMult +
      vaultCount * (vaultDef.globalProductionBonus ?? 0) * vaultMult,
  );
  const craftBonus = roundResource(
    archiveCount * (archiveDef.craftBonus ?? 0) * archiveMult,
  );
  const globalStorageBonus = roundResource(
    archiveCount * (archiveDef.globalStorageBonus ?? 0) * archiveMult,
  );
  return {
    archiveCount,
    vaultCount,
    totalDepth: archiveCount + vaultCount,
    globalProductionBonus,
    craftBonus,
    globalStorageBonus,
  };
}
