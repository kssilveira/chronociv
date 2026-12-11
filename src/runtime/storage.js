import {
  ACHIEVEMENTS,
  BUILDINGS,
  CHALLENGES,
  CIVIC_AUTOPLAY_KEYS,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  DOCTRINES,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  EXPEDITIONS,
  FESTIVAL_DURATION_TICKS,
  GAME_STATE_VERSION,
  JOBS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  UPGRADES,
} from '../engine/definitions.js';
import { roundResource } from '../engine/math.js';
import { ERA_IDS, ERA_INDEX_BY_ID } from '../engine/registries.js';
import {
  createDefaultAutoplay,
  createInitialMeta,
  createInitialState,
  getBuildingCapacityLimit,
  getPopulation,
  getResourceCaps,
  isBuildingUnlocked,
  isCosmeticUnlocked,
  isDoctrineUnlocked,
  isEpochPerkUnlocked,
  isJobUnlocked,
  isPolityUnlocked,
  isSpaceMissionUnlocked,
  isUpgradeUnlocked,
  latchAllAchievements,
} from '../engine/simulation.js';
import {
  DEFAULT_TIMELINE_SPEED,
  sanitizeTimelineName,
  sanitizeTimelineSpeed,
} from './manager.js';

export const STORAGE_KEY = 'chronociv:state';
export const AUTOPLAY_STORAGE_KEY = 'chronociv:autoplay';
export const TIMELINES_STORAGE_KEY = 'chronociv:timelines';
export const UI_PREFS_STORAGE_KEY = 'chronociv:ui';
export const BACKUP_FORMAT_VERSION = 1;
export const DEFAULT_JOB_QUANTITY = 1;
export const DEFAULT_CRAFT_QUANTITY = 1;
export const DEFAULT_COMPACT_MODE = false;
export const DEFAULT_TUTORIAL_VOICE_ENABLED = true;
export const DEFAULT_TUTORIAL_SPEECH_RATE = 1;
export const TUTORIAL_SPEECH_RATE_OPTIONS = Object.freeze([0.75, 1, 1.25, 1.5, 2]);
export const DEFAULT_WORKSPACE_TAB = 'settlement';
export const WORKSPACE_TAB_IDS = Object.freeze([
  'settlement',
  'industry',
  'research',
  'trade',
  'faith',
  'space',
  'chronology',
  'legacy',
]);
export const JOB_QUANTITY_OPTIONS = Object.freeze([1, 5, 'all']);
export const CRAFT_QUANTITY_OPTIONS = Object.freeze([1, 5, 25, 'all']);
export const COLLAPSIBLE_SECTION_IDS = Object.freeze([
  'timelines',
  'timelineControls',
  'resourcesPanel',
  'resources',
  'facilities',
  'crafting',
  'research',
  'upgrades',
  'settlementPanel',
  'structures',
  'workforce',
  'expeditions',
  'festivals',
  'maritime',
  'diplomacy',
  'faithDevotion',
  'doctrines',
  'sanctuaries',
  'spaceMissions',
  'spaceGround',
  'spaceLowOrbit',
  'spaceLunar',
  'spaceRedPlanet',
  'spaceDeepSpace',
  'chronoFacilities',
  'epochLeaps',
  'deepTimeArchive',
  'legacyReset',
  'epochPerks',
  'challenges',
  'cosmetics',
  'achievementsStats',
  'activityLog',
]);
export const DEFAULT_COLLAPSED_SECTION_IDS = Object.freeze([
  'legacyReset',
  'epochPerks',
  'challenges',
  'cosmetics',
  'achievementsStats',
  'activityLog',
]);

/**
 * Create a fresh default collapsed-sections map for unconfigured timelines.
 */
export function createDefaultCollapsedSections() {
  const result = {};
  for (const id of DEFAULT_COLLAPSED_SECTION_IDS) {
    result[id] = true;
  }
  return result;
}

/**
 * Return `value` if it is a supported workspace domain tab ID, otherwise `DEFAULT_WORKSPACE_TAB`.
 */
export function sanitizeWorkspaceTab(value) {
  return WORKSPACE_TAB_IDS.includes(value) ? value : DEFAULT_WORKSPACE_TAB;
}

/**
 * Return `value` if it is a supported job assignment quantity, otherwise `DEFAULT_JOB_QUANTITY`.
 */
export function sanitizeJobQuantity(value) {
  return JOB_QUANTITY_OPTIONS.includes(value) ? value : DEFAULT_JOB_QUANTITY;
}

/**
 * Return `value` if it is a supported craft quantity, otherwise `DEFAULT_CRAFT_QUANTITY`.
 */
export function sanitizeCraftQuantity(value) {
  return CRAFT_QUANTITY_OPTIONS.includes(value) ? value : DEFAULT_CRAFT_QUANTITY;
}

/**
 * Normalize a compact-mode preference flag to a strict boolean.
 */
export function sanitizeCompactMode(value) {
  return value === true;
}

function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson(storage, key) {
  if (!storage || typeof storage.getItem !== 'function') {
    return null;
  }
  try {
    const serialized = storage.getItem(key);
    if (!serialized) return null;
    return JSON.parse(serialized);
  } catch {
    return null;
  }
}

function writeJson(storage, key, value) {
  if (!storage || typeof storage.setItem !== 'function') {
    return false;
  }
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeKey(storage, key) {
  if (!storage || typeof storage.removeItem !== 'function') {
    return false;
  }
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function sanitizeMeta(rawMeta) {
  const meta = createInitialMeta();
  if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
    return meta;
  }

  meta.resets =
    Number.isInteger(rawMeta.resets) && rawMeta.resets >= 0 ? rawMeta.resets : 0;
  meta.legacy =
    typeof rawMeta.legacy === 'number' && Number.isFinite(rawMeta.legacy) && rawMeta.legacy >= 0
      ? roundResource(rawMeta.legacy)
      : 0;
  const rawTotalLegacy =
    typeof rawMeta.totalLegacyEarned === 'number' &&
    Number.isFinite(rawMeta.totalLegacyEarned) &&
    rawMeta.totalLegacyEarned >= 0
      ? roundResource(rawMeta.totalLegacyEarned)
      : 0;
  meta.totalLegacyEarned = Math.max(meta.legacy, rawTotalLegacy);

  for (const id of Object.keys(EPOCH_PERKS)) {
    meta.perks[id] = rawMeta.perks?.[id] === true;
  }
  const perkContext = { meta };
  let perkChanged = true;
  while (perkChanged) {
    perkChanged = false;
    for (const id of Object.keys(EPOCH_PERKS)) {
      if (meta.perks[id] === true && !isEpochPerkUnlocked(perkContext, id)) {
        meta.perks[id] = false;
        perkChanged = true;
      }
    }
  }

  meta.activeChallenge =
    typeof rawMeta.activeChallenge === 'string' && CHALLENGES[rawMeta.activeChallenge]
      ? rawMeta.activeChallenge
      : null;

  let completedCount = 0;
  for (const id of Object.keys(CHALLENGES)) {
    const done = rawMeta.completedChallenges?.[id] === true;
    meta.completedChallenges[id] = done;
    if (done) completedCount += 1;
  }

  for (const id of Object.keys(ACHIEVEMENTS)) {
    meta.achievements[id] = rawMeta.achievements?.[id] === true;
  }

  const rawStats = rawMeta.stats;
  meta.stats.priorTicks =
    Number.isInteger(rawStats?.priorTicks) && rawStats.priorTicks >= 0
      ? rawStats.priorTicks
      : 0;
  meta.stats.maxPopulation =
    Number.isInteger(rawStats?.maxPopulation) && rawStats.maxPopulation >= 0
      ? rawStats.maxPopulation
      : 0;
  meta.stats.highestEraId =
    typeof rawStats?.highestEraId === 'string' && ERA_INDEX_BY_ID[rawStats.highestEraId] !== undefined
      ? rawStats.highestEraId
      : 'era1';
  const highestIdx = ERA_INDEX_BY_ID[meta.stats.highestEraId] ?? 0;
  for (let i = 0; i < ERA_IDS.length; i += 1) {
    const eraId = ERA_IDS[i];
    meta.stats.erasReached[eraId] =
      eraId === 'era1' || i <= highestIdx || rawStats?.erasReached?.[eraId] === true;
  }
  meta.stats.bestResetLegacy =
    typeof rawStats?.bestResetLegacy === 'number' &&
    Number.isFinite(rawStats.bestResetLegacy) &&
    rawStats.bestResetLegacy >= 0
      ? roundResource(rawStats.bestResetLegacy)
      : 0;
  meta.stats.totalChallengesCompleted = Math.max(
    completedCount,
    Number.isInteger(rawStats?.totalChallengesCompleted) && rawStats.totalChallengesCompleted >= 0
      ? rawStats.totalChallengesCompleted
      : 0,
  );
  meta.stats.totalEpochLeaps =
    Number.isInteger(rawStats?.totalEpochLeaps) && rawStats.totalEpochLeaps >= 0
      ? rawStats.totalEpochLeaps
      : 0;

  const cosmeticContext = { meta };
  const rawCrest = rawMeta.cosmetics?.crestId;
  meta.cosmetics.crestId =
    typeof rawCrest === 'string' &&
    COSMETIC_CRESTS[rawCrest] &&
    isCosmeticUnlocked(cosmeticContext, 'crest', rawCrest)
      ? rawCrest
      : 'none';
  const rawTheme = rawMeta.cosmetics?.themeId;
  meta.cosmetics.themeId =
    typeof rawTheme === 'string' &&
    COSMETIC_THEMES[rawTheme] &&
    isCosmeticUnlocked(cosmeticContext, 'theme', rawTheme)
      ? rawTheme
      : 'obsidian';

  return meta;
}

/**
 * Validate and normalize a parsed save payload into a safe GameState,
 * or return null if the payload is structurally incompatible.
 */
export function sanitizeState(raw) {
  const base = createInitialState();
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    (raw.version !== 1 && raw.version !== GAME_STATE_VERSION)
  ) {
    return null;
  }

  const tick = Number.isInteger(raw.tick) && raw.tick >= 0 ? raw.tick : 0;
  const meta = sanitizeMeta(raw.meta);

  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = raw.technologies?.[id] === true;
  }

  const upgrades = {};
  for (const id of Object.keys(UPGRADES)) {
    upgrades[id] = raw.upgrades?.[id] === true;
  }

  const buildings = {};
  for (const id of Object.keys(BUILDINGS)) {
    const count = raw.buildings?.[id];
    buildings[id] = Number.isInteger(count) && count >= 0 ? count : 0;
  }

  const rawResources = { ...base.resources };
  for (const [id] of Object.entries(RESOURCES)) {
    const value = raw.resources?.[id];
    if (typeof value === 'number' && Number.isFinite(value)) {
      rawResources[id] = roundResource(Math.max(0, value));
    }
  }

  const faith = {
    devotion:
      technologies.theology === true &&
      typeof raw.faith?.devotion === 'number' &&
      Number.isFinite(raw.faith.devotion)
        ? roundResource(Math.max(0, raw.faith.devotion))
        : 0,
    tenets: {},
  };
  for (const id of Object.keys(DOCTRINES)) {
    faith.tenets[id] = technologies.theology === true && raw.faith?.tenets?.[id] === true;
  }

  const rawFestivalUntil = raw.buffs?.festivalUntilTick;
  const buffs = {
    festivalUntilTick:
      technologies.drama === true &&
      Number.isInteger(rawFestivalUntil) &&
      rawFestivalUntil > 0
        ? Math.min(rawFestivalUntil, tick + FESTIVAL_DURATION_TICKS)
        : 0,
  };

  const diplomacy = { polities: {} };
  for (const id of Object.keys(POLITIES)) {
    const rawPol = raw.diplomacy?.polities?.[id];
    const discovered = rawPol?.discovered === true;
    const embassies =
      discovered && Number.isInteger(rawPol?.embassies) && rawPol.embassies >= 0
        ? rawPol.embassies
        : 0;
    const trades =
      discovered && Number.isInteger(rawPol?.trades) && rawPol.trades >= 0 ? rawPol.trades : 0;
    diplomacy.polities[id] = { discovered, embassies, trades };
  }

  const space = { missions: {} };
  for (const id of Object.keys(SPACE_MISSIONS)) {
    space.missions[id] = raw.space?.missions?.[id] === true;
  }

  const maxLeapCooldown = Math.max(
    ...Object.values(EPOCH_LEAPS).map((leap) => leap.cooldownTicks ?? 0),
  );
  const rawLeapCooldown = raw.chronology?.leapCooldownUntilTick;
  const chronology =
    technologies.temporalAnchoring === true
      ? {
          leapsPerformed:
            Number.isInteger(raw.chronology?.leapsPerformed) && raw.chronology.leapsPerformed >= 0
              ? raw.chronology.leapsPerformed
              : 0,
          leapCooldownUntilTick:
            Number.isInteger(rawLeapCooldown) && rawLeapCooldown > 0
              ? Math.min(rawLeapCooldown, tick + maxLeapCooldown)
              : 0,
        }
      : {
          leapsPerformed: 0,
          leapCooldownUntilTick: 0,
        };

  const unlockedContext = {
    ...base,
    tick,
    resources: rawResources,
    buildings,
    technologies,
    upgrades,
    faith,
    buffs,
    diplomacy,
    space,
    chronology,
    meta,
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of Object.keys(SPACE_MISSIONS)) {
      if (space.missions[id] === true && !isSpaceMissionUnlocked(unlockedContext, id)) {
        space.missions[id] = false;
        changed = true;
      }
    }
    for (const id of Object.keys(BUILDINGS)) {
      if (buildings[id] > 0 && !isBuildingUnlocked(unlockedContext, id)) {
        buildings[id] = 0;
        changed = true;
      } else {
        const capLimit = getBuildingCapacityLimit(unlockedContext, id);
        if (capLimit !== null && buildings[id] > capLimit) {
          buildings[id] = capLimit;
          changed = true;
        }
      }
    }
    for (const id of Object.keys(UPGRADES)) {
      if (upgrades[id] === true && !isUpgradeUnlocked(unlockedContext, id)) {
        upgrades[id] = false;
        changed = true;
      }
    }
    for (const id of Object.keys(DOCTRINES)) {
      if (faith.tenets[id] === true && !isDoctrineUnlocked(unlockedContext, id)) {
        faith.tenets[id] = false;
        changed = true;
      }
    }
    for (const id of Object.keys(POLITIES)) {
      if (diplomacy.polities[id].discovered && !isPolityUnlocked(unlockedContext, id)) {
        diplomacy.polities[id] = { discovered: false, embassies: 0, trades: 0 };
        changed = true;
      }
    }
  }

  const activeBuildings = {};
  for (const [id, def] of Object.entries(BUILDINGS)) {
    if (def.toggleable !== true) continue;
    const count = raw.activeBuildings?.[id];
    const valid = Number.isInteger(count) && count >= 0 ? count : 0;
    activeBuildings[id] = Math.min(valid, buildings[id]);
  }

  const resources = {};
  for (const [id, def] of Object.entries(RESOURCES)) {
    if (def.baseCap !== null && def.baseCap !== undefined) continue;
    const value = raw.resources?.[id];
    if (typeof value === 'number' && Number.isFinite(value)) {
      resources[id] = roundResource(Math.max(0, value));
    } else {
      resources[id] = base.resources[id];
    }
  }

  const caps = getResourceCaps({ ...unlockedContext, resources });
  for (const [id, def] of Object.entries(RESOURCES)) {
    if (def.baseCap === null || def.baseCap === undefined) continue;
    const value = raw.resources?.[id];
    const cap = caps[id] ?? Infinity;
    if (typeof value === 'number' && Number.isFinite(value)) {
      const clamped = Math.min(cap, Math.max(0, value));
      resources[id] = roundResource(clamped);
    } else {
      resources[id] = base.resources[id];
    }
  }

  let remainingPopulation = getPopulation(unlockedContext);
  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    if (!isJobUnlocked(unlockedContext, id)) {
      jobs[id] = 0;
      continue;
    }
    const count = raw.jobs?.[id];
    const valid = Number.isInteger(count) && count >= 0 ? count : 0;
    const clamped = Math.min(valid, remainingPopulation);
    jobs[id] = clamped;
    remainingPopulation -= clamped;
  }

  const result = {
    version: GAME_STATE_VERSION,
    tick,
    resources,
    buildings,
    activeBuildings,
    jobs,
    technologies,
    upgrades,
    faith,
    buffs,
    diplomacy,
    space,
    chronology,
    meta,
  };
  latchAllAchievements(result);
  return result;
}

/**
 * Validate and normalize a parsed autoplay config, or return null if invalid.
 */
export function sanitizeAutoplayConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const base = createDefaultAutoplay();
  const buildings = {};
  const activeBuildings = {};
  for (const [id, def] of Object.entries(BUILDINGS)) {
    buildings[id] = Boolean(raw.buildings?.[id] ?? base.buildings[id]);
    if (def.toggleable === true) {
      activeBuildings[id] = Boolean(raw.activeBuildings?.[id] ?? base.activeBuildings[id]);
    }
  }

  const recipes = {};
  for (const id of Object.keys(RECIPES)) {
    recipes[id] = Boolean(raw.recipes?.[id] ?? base.recipes[id]);
  }

  const jobs = {};
  for (const id of Object.keys(JOBS)) {
    jobs[id] = Boolean(raw.jobs?.[id] ?? base.jobs[id]);
  }

  const technologies = {};
  for (const id of Object.keys(TECHNOLOGIES)) {
    technologies[id] = Boolean(raw.technologies?.[id] ?? base.technologies[id]);
  }

  const upgrades = {};
  for (const id of Object.keys(UPGRADES)) {
    upgrades[id] = Boolean(raw.upgrades?.[id] ?? base.upgrades[id]);
  }

  const expeditions = {};
  for (const id of Object.keys(EXPEDITIONS)) {
    expeditions[id] = Boolean(raw.expeditions?.[id] ?? base.expeditions[id]);
  }

  const doctrines = {};
  for (const id of Object.keys(DOCTRINES)) {
    doctrines[id] = Boolean(raw.doctrines?.[id] ?? base.doctrines[id]);
  }

  const civic = {};
  for (const id of CIVIC_AUTOPLAY_KEYS) {
    civic[id] = Boolean(raw.civic?.[id] ?? base.civic[id]);
  }

  const diplomacy = {};
  const embassies = {};
  const trades = {};
  for (const id of Object.keys(POLITIES)) {
    diplomacy[id] = Boolean(raw.diplomacy?.[id] ?? base.diplomacy[id]);
    embassies[id] = Boolean(raw.embassies?.[id] ?? base.embassies[id]);
    trades[id] = Boolean(raw.trades?.[id] ?? base.trades[id]);
  }

  const spaceMissions = {};
  for (const id of Object.keys(SPACE_MISSIONS)) {
    spaceMissions[id] = Boolean(raw.spaceMissions?.[id] ?? base.spaceMissions[id]);
  }

  return {
    buildings,
    activeBuildings,
    recipes,
    jobs,
    technologies,
    upgrades,
    expeditions,
    doctrines,
    civic,
    diplomacy,
    embassies,
    trades,
    spaceMissions,
  };
}

/**
 * Load and sanitize the persisted GameState from storage, or return null.
 */
export function loadSavedState(storage = getDefaultStorage()) {
  return sanitizeState(readJson(storage, STORAGE_KEY));
}

/**
 * Persist the current GameState to storage. Returns true on success.
 */
export function saveState(state, storage = getDefaultStorage()) {
  return writeJson(storage, STORAGE_KEY, state);
}

/**
 * Remove any persisted GameState from storage.
 */
export function clearSavedState(storage = getDefaultStorage()) {
  return removeKey(storage, STORAGE_KEY);
}

/**
 * Load and sanitize the persisted AutoplayConfig from storage, or return null.
 */
export function loadAutoplayConfig(storage = getDefaultStorage()) {
  return sanitizeAutoplayConfig(readJson(storage, AUTOPLAY_STORAGE_KEY));
}

/**
 * Persist the AutoplayConfig to storage. Returns true on success.
 */
export function saveAutoplayConfig(config, storage = getDefaultStorage()) {
  return writeJson(storage, AUTOPLAY_STORAGE_KEY, config);
}

/**
 * Remove any persisted AutoplayConfig from storage.
 */
export function clearAutoplayConfig(storage = getDefaultStorage()) {
  return removeKey(storage, AUTOPLAY_STORAGE_KEY);
}

/**
 * Validate and normalize a parsed multi-timeline workspace payload,
 * or return null if structurally incompatible or empty.
 */
export function sanitizeTimelinesWorkspace(raw) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    raw.version !== 1 ||
    !Array.isArray(raw.timelines)
  ) {
    return null;
  }

  const seenIds = new Set();
  const timelines = [];
  let maxSuffix = 0;

  for (const entry of raw.timelines) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }
    if (typeof entry.id !== 'string' || entry.id.trim() === '' || seenIds.has(entry.id)) {
      continue;
    }

    const state = sanitizeState(entry.state);
    if (!state) {
      continue;
    }

    const autoplay = sanitizeAutoplayConfig(entry.autoplay) ?? createDefaultAutoplay();
    const speed = sanitizeTimelineSpeed(entry.speed);
    const name = sanitizeTimelineName(entry.name) ?? `Timeline ${timelines.length + 1}`;

    seenIds.add(entry.id);
    timelines.push({
      id: entry.id,
      name,
      state,
      autoplay,
      speed,
    });

    const match = /^timeline-(\d+)$/.exec(entry.id);
    if (match) {
      const parsedNum = Number(match[1]);
      if (Number.isInteger(parsedNum) && parsedNum > maxSuffix) {
        maxSuffix = parsedNum;
      }
    }
  }

  if (timelines.length === 0) {
    return null;
  }

  const activeTimelineId = typeof raw.activeTimelineId === 'string' && seenIds.has(raw.activeTimelineId)
    ? raw.activeTimelineId
    : timelines[0].id;

  const minNextNumber = Math.max(timelines.length + 1, maxSuffix + 1);
  const nextNumber = Number.isInteger(raw.nextNumber) && raw.nextNumber >= minNextNumber
    ? raw.nextNumber
    : minNextNumber;

  const result = {
    version: 1,
    activeTimelineId,
    nextNumber,
    timelines,
  };

  if (typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) && raw.savedAt >= 0) {
    result.savedAt = Math.floor(raw.savedAt);
  }

  return result;
}

/**
 * Load and sanitize the persisted multi-timeline workspace from storage,
 * migrating legacy single-timeline saves when present, or return null.
 */
export function loadTimelinesWorkspace(storage = getDefaultStorage()) {
  const workspace = sanitizeTimelinesWorkspace(readJson(storage, TIMELINES_STORAGE_KEY));
  if (workspace) {
    return workspace;
  }

  const legacyState = loadSavedState(storage);
  const legacyAutoplay = loadAutoplayConfig(storage);
  if (legacyState || legacyAutoplay) {
    return {
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [
        {
          id: 'timeline-1',
          name: 'Timeline 1',
          state: legacyState ?? createInitialState(),
          autoplay: legacyAutoplay ?? createDefaultAutoplay(),
          speed: DEFAULT_TIMELINE_SPEED,
        },
      ],
    };
  }

  return null;
}

/**
 * Persist the multi-timeline workspace to storage. Returns true on success.
 */
export function saveTimelinesWorkspace(workspace, storage = getDefaultStorage(), savedAt = undefined) {
  const payload =
    typeof savedAt === 'number' && Number.isFinite(savedAt) && savedAt >= 0
      ? { ...workspace, savedAt: Math.floor(savedAt) }
      : workspace;
  return writeJson(storage, TIMELINES_STORAGE_KEY, payload);
}

/**
 * Remove any persisted multi-timeline workspace from storage.
 */
export function clearTimelinesWorkspace(storage = getDefaultStorage()) {
  return removeKey(storage, TIMELINES_STORAGE_KEY);
}

/**
 * Normalize a per-timeline "Hide locked/max" map, preserving valid boolean overrides.
 */
export function sanitizeHideLockedOrMaxByTimeline(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result = {};
  for (const [timelineId, enabled] of Object.entries(raw)) {
    if (typeof timelineId === 'string' && timelineId.trim() !== '' && typeof enabled === 'boolean') {
      result[timelineId] = enabled;
    }
  }
  return result;
}

/**
 * Normalize a collapsed-sections map, keeping only supported section IDs set to `true`.
 */
export function sanitizeCollapsedSections(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result = {};
  for (const id of COLLAPSIBLE_SECTION_IDS) {
    if (raw[id] === true) {
      result[id] = true;
    }
  }
  if (raw.crafting === undefined && raw.refining === true) {
    result.crafting = true;
  }
  return result;
}

/**
 * Normalize a per-timeline collapsed-sections map, dropping empty timelines and invalid entries.
 */
export function sanitizeCollapsedSectionsByTimeline(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result = {};
  for (const [timelineId, sections] of Object.entries(raw)) {
    if (typeof timelineId !== 'string' || timelineId.trim() === '') {
      continue;
    }
    const sanitized = sanitizeCollapsedSections(sections);
    if (Object.keys(sanitized).length > 0 || Object.keys(sections).length === 0) {
      result[timelineId] = sanitized;
    }
  }
  return result;
}

/**
 * Normalize the persisted tutorial voice toggle, defaulting to enabled.
 */
export function sanitizeTutorialVoiceEnabled(value) {
  return typeof value === 'boolean' ? value : DEFAULT_TUTORIAL_VOICE_ENABLED;
}

/**
 * Normalize the persisted tutorial reading speed multiplier.
 */
export function sanitizeTutorialSpeechRate(value) {
  return TUTORIAL_SPEECH_RATE_OPTIONS.includes(value) ? value : DEFAULT_TUTORIAL_SPEECH_RATE;
}

/**
 * Create the default persisted UI preferences.
 */
export function createDefaultUiPreferences() {
  return {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: DEFAULT_JOB_QUANTITY,
    craftQuantity: DEFAULT_CRAFT_QUANTITY,
    compactMode: DEFAULT_COMPACT_MODE,
    activeTab: DEFAULT_WORKSPACE_TAB,
    tutorialVoiceEnabled: DEFAULT_TUTORIAL_VOICE_ENABLED,
    tutorialSpeechRate: DEFAULT_TUTORIAL_SPEECH_RATE,
  };
}

/**
 * Validate and normalize parsed UI preferences, or return null if invalid.
 */
export function sanitizeUiPreferences(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  return {
    hideLockedOrMaxByTimeline: sanitizeHideLockedOrMaxByTimeline(raw.hideLockedOrMaxByTimeline),
    collapsedSectionsByTimeline: sanitizeCollapsedSectionsByTimeline(
      raw.collapsedSectionsByTimeline,
    ),
    jobQuantity: sanitizeJobQuantity(raw.jobQuantity),
    craftQuantity: sanitizeCraftQuantity(raw.craftQuantity),
    compactMode: sanitizeCompactMode(raw.compactMode),
    activeTab: sanitizeWorkspaceTab(raw.activeTab),
    tutorialVoiceEnabled: sanitizeTutorialVoiceEnabled(raw.tutorialVoiceEnabled),
    tutorialSpeechRate: sanitizeTutorialSpeechRate(raw.tutorialSpeechRate),
  };
}

/**
 * Load and sanitize persisted UI preferences from storage, or return null.
 */
export function loadUiPreferences(storage = getDefaultStorage()) {
  return sanitizeUiPreferences(readJson(storage, UI_PREFS_STORAGE_KEY));
}

/**
 * Persist UI preferences to storage. Returns true on success.
 */
export function saveUiPreferences(prefs, storage = getDefaultStorage()) {
  return writeJson(storage, UI_PREFS_STORAGE_KEY, prefs);
}

/**
 * Remove any persisted UI preferences from storage.
 */
export function clearUiPreferences(storage = getDefaultStorage()) {
  return removeKey(storage, UI_PREFS_STORAGE_KEY);
}

/**
 * Serialize a sanitized multi-timeline workspace and optional UI preferences
 * into a versioned JSON backup string, or return null if invalid.
 */
export function exportWorkspaceBackup(
  workspace,
  uiPreferences = null,
  exportedAt = Date.now(),
) {
  const sanitizedWorkspace = sanitizeTimelinesWorkspace(workspace);
  if (!sanitizedWorkspace) {
    return null;
  }
  const sanitizedPrefs = uiPreferences ? sanitizeUiPreferences(uiPreferences) : null;
  const payload = {
    app: 'chronociv',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt:
      typeof exportedAt === 'number' && Number.isFinite(exportedAt) && exportedAt >= 0
        ? Math.floor(exportedAt)
        : 0,
    workspace: sanitizedWorkspace,
  };
  if (sanitizedPrefs) {
    payload.uiPreferences = sanitizedPrefs;
  }
  return JSON.stringify(payload, null, 2);
}

/**
 * Parse and validate a JSON backup string (backup envelope, raw workspace,
 * or single-timeline GameState) into a sanitized workspace + optional UI preferences.
 */
export function parseWorkspaceBackup(rawText) {
  if (typeof rawText !== 'string' || rawText.trim() === '') {
    return { ok: false, error: 'Paste or select a ChronoCiv JSON save first.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax — check the backup text and try again.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup JSON must be an object.' };
  }

  if (parsed.app === 'chronociv' && parsed.workspace !== undefined) {
    const workspace = sanitizeTimelinesWorkspace(parsed.workspace);
    if (!workspace) {
      return { ok: false, error: 'Backup envelope contains an invalid or empty workspace.' };
    }
    const uiPreferences =
      parsed.uiPreferences !== undefined ? sanitizeUiPreferences(parsed.uiPreferences) : null;
    return { ok: true, workspace, uiPreferences };
  }

  if (parsed.version === 1 && Array.isArray(parsed.timelines)) {
    const workspace = sanitizeTimelinesWorkspace(parsed);
    if (!workspace) {
      return { ok: false, error: 'Workspace JSON contains no valid timelines.' };
    }
    return { ok: true, workspace, uiPreferences: null };
  }

  if (
    (parsed.version === 1 || parsed.version === GAME_STATE_VERSION) &&
    parsed.resources &&
    parsed.buildings
  ) {
    const state = sanitizeState(parsed);
    if (!state) {
      return { ok: false, error: 'Single-timeline state JSON is invalid.' };
    }
    return {
      ok: true,
      workspace: {
        version: 1,
        activeTimelineId: 'timeline-1',
        nextNumber: 2,
        timelines: [
          {
            id: 'timeline-1',
            name: 'Timeline 1',
            state,
            autoplay: createDefaultAutoplay(),
            speed: DEFAULT_TIMELINE_SPEED,
          },
        ],
      },
      uiPreferences: null,
    };
  }

  return { ok: false, error: 'Unrecognized ChronoCiv save format.' };
}
