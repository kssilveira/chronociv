import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TIMELINE_NAME_LENGTH } from '../src/runtime/manager.js';
import {
  AUTOPLAY_STORAGE_KEY,
  COLLAPSIBLE_SECTION_IDS,
  DEFAULT_JOB_QUANTITY,
  JOB_QUANTITY_OPTIONS,
  STORAGE_KEY,
  TIMELINES_STORAGE_KEY,
  UI_PREFS_STORAGE_KEY,
  clearAutoplayConfig,
  clearSavedState,
  clearTimelinesWorkspace,
  clearUiPreferences,
  createDefaultUiPreferences,
  loadAutoplayConfig,
  loadSavedState,
  loadTimelinesWorkspace,
  loadUiPreferences,
  sanitizeAutoplayConfig,
  sanitizeCollapsedSections,
  sanitizeCollapsedSectionsByTimeline,
  sanitizeCompactMode,
  sanitizeHideLockedOrMaxByTimeline,
  sanitizeJobQuantity,
  sanitizeState,
  sanitizeTimelinesWorkspace,
  sanitizeUiPreferences,
  saveAutoplayConfig,
  saveState,
  saveTimelinesWorkspace,
  saveUiPreferences,
} from '../src/runtime/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    raw: map,
  };
}

test('saveState writes under chronociv:state and loadSavedState round-trips exact state', () => {
  const storage = createMemoryStorage();
  const state = {
    version: 1,
    tick: 420,
    resources: { food: 18.44, wood: 3, minerals: 0, iron: 0, science: 25, stamina: 40, furs: 30, ivory: 10, whiteStags: 0.05 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 0, hunter: 0, miner: 0 },
    technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
  };

  assert.equal(saveState(state, storage), true);
  assert.ok(storage.raw.has(STORAGE_KEY));
  assert.equal(STORAGE_KEY, 'chronociv:state');

  const loaded = loadSavedState(storage);
  assert.deepEqual(loaded, state);

  assert.equal(clearSavedState(storage), true);
  assert.equal(loadSavedState(storage), null);
});

test('loadSavedState returns null when storage is empty, invalid JSON, or incompatible version', () => {
  const storage = createMemoryStorage();
  assert.equal(loadSavedState(storage), null);

  storage.setItem(STORAGE_KEY, '{not-json');
  assert.equal(loadSavedState(storage), null);

  storage.setItem(STORAGE_KEY, JSON.stringify({ version: 999, tick: 10 }));
  assert.equal(loadSavedState(storage), null);

  storage.setItem(STORAGE_KEY, JSON.stringify([1, 2, 3]));
  assert.equal(loadSavedState(storage), null);
});

test('sanitizeState clamps out-of-range resources and resets invalid counts and ticks', () => {
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: -5,
      resources: { food: 99999 },
      buildings: { gardenPlot: 2.5 },
    }),
    {
      version: 1,
      tick: 0,
      resources: { food: 1000, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 'bad',
      resources: { food: -10 },
      buildings: { gardenPlot: -3 },
    }),
    {
      version: 1,
      tick: 0,
      resources: { food: 0, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // NaN / Infinity serialize to null in JSON or may be passed directly to sanitizeState
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 10,
      resources: { food: Infinity },
      buildings: { gardenPlot: 3 },
    }),
    {
      version: 1,
      tick: 10,
      resources: { food: 12, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 3, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 10,
      resources: { food: NaN },
      buildings: { gardenPlot: 3 },
    }),
    {
      version: 1,
      tick: 10,
      resources: { food: 12, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 3, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // Assigned jobs are clamped to available housing population (1 hut = 2 settlers)
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 50,
      resources: { food: 20, wood: 10 },
      buildings: { gardenPlot: 2, hut: 1 },
      jobs: { woodcutter: 99 },
    }),
    {
      version: 1,
      tick: 50,
      resources: { food: 20, wood: 10, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 2, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // Science clamps to dynamic Library cap (200 * libraries) and locked jobs clamp to 0 without consuming population
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 75,
      resources: { food: 20, wood: 10, science: 999 },
      buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
      jobs: { woodcutter: 2, scholar: 2, farmer: 2, hunter: 2 },
      technologies: { agriculture: false, archery: false },
    }),
    {
      version: 1,
      tick: 75,
      resources: { food: 20, wood: 10, minerals: 0, iron: 0, science: 200, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 2, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 80,
      resources: { food: 20, wood: 10, science: 50 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
      jobs: { woodcutter: 1, scholar: 2, farmer: 5 },
      technologies: { agriculture: true },
    }),
    {
      version: 1,
      tick: 80,
      resources: { food: 20, wood: 10, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 1, hunter: 0, miner: 0 },
      technologies: { agriculture: true, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // Locked Barn (agriculture: false) resets to 0 and clamps food/wood to base caps (1000/200)
  // Monotonic Hut (hut: 1 with wood: 0) stays preserved
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 90,
      resources: { food: 3500, wood: 0, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 2 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
    }),
    {
      version: 1,
      tick: 90,
      resources: { food: 1000, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // Locked Library (hut: 0) resets to 0 and clamps science to 0
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 92,
      resources: { food: 50, wood: 25, science: 150 },
      buildings: { gardenPlot: 2, hut: 0, library: 1, barn: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
    }),
    {
      version: 1,
      tick: 92,
      resources: { food: 50, wood: 25, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 2, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // Unlocked Barn (agriculture: true) preserves Barn count and allows expanded food/wood caps
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 95,
      resources: { food: 3200, wood: 350, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 1 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 1 },
      technologies: { agriculture: true },
    }),
    {
      version: 1,
      tick: 95,
      resources: { food: 3200, wood: 350, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 1, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 1, hunter: 0, miner: 0 },
      technologies: { agriculture: true, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // Uncapped resources preserve arbitrarily large & fractional values, stamina clamps to 100 + 50*huts,
  // and unlocked hunter jobs are preserved within population
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 120,
      resources: {
        food: 50,
        wood: 20,
        science: 100,
        stamina: 999,
        furs: 50000,
        ivory: 1234.5,
        whiteStags: 0.15,
      },
      buildings: { gardenPlot: 2, hut: 2, library: 1, barn: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 2 },
      technologies: { agriculture: false, archery: true },
    }),
    {
      version: 1,
      tick: 120,
      resources: {
        food: 50,
        wood: 20,
        minerals: 0,
        iron: 0,
        science: 100,
        stamina: 200,
        furs: 50000,
        ivory: 1234.5,
        whiteStags: 0.15,
      },
      buildings: { gardenPlot: 2, hut: 2, library: 1, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
      activeBuildings: { smelter: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 2, miner: 0 },
      technologies: { agriculture: false, archery: true, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    },
  );

  // NaN / Infinity on uncapped resources reset to 0
  const invalidUncapped = sanitizeState({
    version: 1,
    tick: 10,
    resources: { furs: Infinity, ivory: NaN, whiteStags: -2 },
  });
  assert.equal(invalidUncapped.resources.furs, 0);
  assert.equal(invalidUncapped.resources.ivory, 0);
  assert.equal(invalidUncapped.resources.whiteStags, 0);
});

test('storage helpers fail safely without throwing when underlying storage throws', () => {
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };

  assert.equal(saveState({ version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } }, brokenStorage), false);
  assert.equal(loadSavedState(brokenStorage), null);
  assert.equal(clearSavedState(brokenStorage), false);

  assert.equal(saveState({ version: 1 }, null), false);
  assert.equal(loadSavedState(null), null);
  assert.equal(clearSavedState(null), false);
});

test('saveAutoplayConfig writes under chronociv:autoplay and round-trips safely', () => {
  const storage = createMemoryStorage();
  const config = {
    buildings: { gardenPlot: true, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
    activeBuildings: { smelter: false },
    recipes: { refineFood: true },
    jobs: { woodcutter: false, scholar: false, farmer: false, hunter: true, miner: false },
    technologies: { agriculture: false, archery: true, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
    expeditions: { sendHunters: true },
  };

  assert.equal(AUTOPLAY_STORAGE_KEY, 'chronociv:autoplay');
  assert.equal(saveAutoplayConfig(config, storage), true);
  assert.ok(storage.raw.has(AUTOPLAY_STORAGE_KEY));
  assert.deepEqual(loadAutoplayConfig(storage), config);

  assert.equal(clearAutoplayConfig(storage), true);
  assert.equal(loadAutoplayConfig(storage), null);
});

test('sanitizeAutoplayConfig and loadAutoplayConfig handle corrupt, empty, and non-boolean inputs', () => {
  const storage = createMemoryStorage();
  assert.equal(loadAutoplayConfig(storage), null);

  storage.setItem(AUTOPLAY_STORAGE_KEY, '{corrupt');
  assert.equal(loadAutoplayConfig(storage), null);

  assert.equal(sanitizeAutoplayConfig(null), null);
  assert.equal(sanitizeAutoplayConfig([true]), null);
  assert.deepEqual(
    sanitizeAutoplayConfig({
      buildings: { gardenPlot: 'yes', extra: true },
      expeditions: { sendHunters: 'yes' },
    }),
    {
      buildings: { gardenPlot: true, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
      activeBuildings: { smelter: false },
      recipes: { refineFood: false },
      jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
      expeditions: { sendHunters: true },
    },
  );
  assert.deepEqual(
    sanitizeAutoplayConfig({ buildings: { gardenPlot: 0 } }),
    {
      buildings: { gardenPlot: false, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
      activeBuildings: { smelter: false },
      recipes: { refineFood: false },
      jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
      technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
      expeditions: { sendHunters: false },
    },
  );

  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  assert.equal(saveAutoplayConfig({ buildings: { gardenPlot: true } }, brokenStorage), false);
  assert.equal(loadAutoplayConfig(brokenStorage), null);
  assert.equal(clearAutoplayConfig(brokenStorage), false);
});

test('saveTimelinesWorkspace, loadTimelinesWorkspace, and clearTimelinesWorkspace round-trip under chronociv:timelines', () => {
  const storage = createMemoryStorage();
  const workspace = {
    version: 1,
    activeTimelineId: 'timeline-2',
    nextNumber: 3,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 1,
          tick: 200,
          resources: { food: 42.5, wood: 7, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
          buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
          activeBuildings: { smelter: 0 },
          jobs: { woodcutter: 2, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
        },
        autoplay: {
          buildings: { gardenPlot: true, hut: true, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
          activeBuildings: { smelter: false },
          recipes: { refineFood: true },
          jobs: { woodcutter: true, scholar: false, farmer: false, hunter: false, miner: false },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
          expeditions: { sendHunters: false },
        },
        speed: 10,
      },
      {
        id: 'timeline-2',
        name: 'Timeline 2',
        state: {
          version: 1,
          tick: 15,
          resources: { food: 12, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
          buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
          activeBuildings: { smelter: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
        },
        autoplay: {
          buildings: { gardenPlot: false, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
          activeBuildings: { smelter: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
          expeditions: { sendHunters: false },
        },
        speed: 100,
      },
    ],
  };

  assert.equal(TIMELINES_STORAGE_KEY, 'chronociv:timelines');
  assert.equal(saveTimelinesWorkspace(workspace, storage), true);
  assert.ok(storage.raw.has(TIMELINES_STORAGE_KEY));
  assert.deepEqual(loadTimelinesWorkspace(storage), workspace);

  assert.equal(clearTimelinesWorkspace(storage), true);
  assert.equal(loadTimelinesWorkspace(storage), null);
});

test('loadTimelinesWorkspace migrates legacy chronociv:state and chronociv:autoplay when chronociv:timelines is absent', () => {
  const storage = createMemoryStorage();
  saveState(
    {
      version: 1,
      tick: 120,
      resources: { food: 55.2 },
      buildings: { gardenPlot: 3 },
    },
    storage,
  );
  saveAutoplayConfig({ buildings: { gardenPlot: true } }, storage);

  assert.deepEqual(loadTimelinesWorkspace(storage), {
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 1,
          tick: 120,
          resources: { food: 55.2, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
          buildings: { gardenPlot: 3, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
          activeBuildings: { smelter: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
        },
        autoplay: {
          buildings: { gardenPlot: true, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
          activeBuildings: { smelter: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
          expeditions: { sendHunters: false },
        },
        speed: 1,
      },
    ],
  });
});

test('sanitizeTimelinesWorkspace rejects corrupt payloads, deduplicates IDs, and normalizes activeTimelineId, nextNumber, and speed', () => {
  assert.equal(sanitizeTimelinesWorkspace(null), null);
  assert.equal(sanitizeTimelinesWorkspace([]), null);
  assert.equal(sanitizeTimelinesWorkspace({ version: 2, timelines: [] }), null);
  assert.equal(sanitizeTimelinesWorkspace({ version: 1, timelines: [] }), null);

  const sanitized = sanitizeTimelinesWorkspace({
    version: 1,
    activeTimelineId: 'nonexistent',
    nextNumber: 1,
    timelines: [
      {
        id: 'timeline-3',
        name: '  ',
        state: {
          version: 1,
          tick: 10,
          resources: { food: 25 },
          buildings: { gardenPlot: 1 },
        },
        autoplay: { buildings: { gardenPlot: 'yes' } },
        speed: 999,
      },
      {
        id: 'timeline-4',
        name: 'Missing Speed',
        state: {
          version: 1,
          tick: 0,
          resources: { food: 12 },
          buildings: { gardenPlot: 0 },
        },
        autoplay: { buildings: { gardenPlot: false } },
      },
      {
        id: 'timeline-3',
        name: 'Duplicate',
        state: {
          version: 1,
          tick: 99,
          resources: { food: 99 },
          buildings: { gardenPlot: 5 },
        },
      },
      {
        id: 'timeline-bad',
        name: 'Bad State',
        state: { version: 999 },
      },
    ],
  });

  assert.deepEqual(sanitized, {
    version: 1,
    activeTimelineId: 'timeline-3',
    nextNumber: 5,
    timelines: [
      {
        id: 'timeline-3',
        name: 'Timeline 1',
        state: {
          version: 1,
          tick: 10,
          resources: { food: 25, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
          buildings: { gardenPlot: 1, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
          activeBuildings: { smelter: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
        },
        autoplay: {
          buildings: { gardenPlot: true, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
          activeBuildings: { smelter: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
          expeditions: { sendHunters: false },
        },
        speed: 1,
      },
      {
        id: 'timeline-4',
        name: 'Missing Speed',
        state: {
          version: 1,
          tick: 0,
          resources: { food: 12, wood: 0, minerals: 0, iron: 0, science: 0, stamina: 0, furs: 0, ivory: 0, whiteStags: 0 },
          buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0, pasture: 0, stagPasture: 0, mine: 0, smelter: 0, academy: 0, logHouse: 0, lumberMill: 0, aqueduct: 0 },
          activeBuildings: { smelter: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 0 },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
        },
        autoplay: {
          buildings: { gardenPlot: false, hut: false, library: false, barn: false, pasture: false, stagPasture: false, mine: false, smelter: false, academy: false, logHouse: false, lumberMill: false, aqueduct: false },
          activeBuildings: { smelter: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false, hunter: false, miner: false },
          technologies: { agriculture: false, archery: false, animalHusbandry: false, mining: false, metalWorking: false, mathematics: false, construction: false, engineering: false },
          expeditions: { sendHunters: false },
        },
        speed: 1,
      },
    ],
  });
});

test('saveUiPreferences writes under chronociv:ui and round-trips safely', () => {
  const storage = createMemoryStorage();
  assert.equal(UI_PREFS_STORAGE_KEY, 'chronociv:ui');
  assert.equal(DEFAULT_JOB_QUANTITY, 1);
  assert.deepEqual(JOB_QUANTITY_OPTIONS, [1, 5, 'all']);
  assert.deepEqual(COLLAPSIBLE_SECTION_IDS, [
    'timelines',
    'timelineControls',
    'resourcesPanel',
    'resources',
    'refining',
    'research',
    'settlementPanel',
    'structures',
    'workforce',
    'expeditions',
    'activityLog',
  ]);
  assert.deepEqual(createDefaultUiPreferences(), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 1,
    compactMode: false,
  });

  assert.equal(
    saveUiPreferences(
      {
        hideLockedOrMaxByTimeline: { 'timeline-1': false, 'timeline-2': true },
        collapsedSectionsByTimeline: {
          'timeline-1': { resources: true, research: true },
          'timeline-2': { timelines: true },
        },
        jobQuantity: 5,
        compactMode: true,
      },
      storage,
    ),
    true,
  );
  assert.ok(storage.raw.has(UI_PREFS_STORAGE_KEY));
  assert.deepEqual(loadUiPreferences(storage), {
    hideLockedOrMaxByTimeline: { 'timeline-1': false, 'timeline-2': true },
    collapsedSectionsByTimeline: {
      'timeline-1': { resources: true, research: true },
      'timeline-2': { timelines: true },
    },
    jobQuantity: 5,
    compactMode: true,
  });

  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: {}, jobQuantity: 'all' }, storage),
    true,
  );
  assert.deepEqual(loadUiPreferences(storage), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 'all',
    compactMode: false,
  });

  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: {}, jobQuantity: 1 }, storage),
    true,
  );
  assert.deepEqual(loadUiPreferences(storage), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 1,
    compactMode: false,
  });

  assert.equal(clearUiPreferences(storage), true);
  assert.equal(loadUiPreferences(storage), null);
});

test('sanitizeUiPreferences and loadUiPreferences normalize invalid inputs and fail safely on storage errors', () => {
  const storage = createMemoryStorage();
  assert.equal(loadUiPreferences(storage), null);

  storage.setItem(UI_PREFS_STORAGE_KEY, '{corrupt');
  assert.equal(loadUiPreferences(storage), null);

  assert.equal(sanitizeJobQuantity(1), 1);
  assert.equal(sanitizeJobQuantity(5), 5);
  assert.equal(sanitizeJobQuantity('all'), 'all');
  assert.equal(sanitizeJobQuantity(10), 1);
  assert.equal(sanitizeJobQuantity('5'), 1);
  assert.equal(sanitizeJobQuantity(null), 1);

  assert.equal(sanitizeCompactMode(true), true);
  assert.equal(sanitizeCompactMode(false), false);
  for (const invalidCompact of ['true', 1, 0, null, undefined]) {
    assert.equal(sanitizeCompactMode(invalidCompact), false);
  }

  assert.deepEqual(sanitizeHideLockedOrMaxByTimeline(null), {});
  assert.deepEqual(sanitizeHideLockedOrMaxByTimeline([]), {});
  assert.deepEqual(
    sanitizeHideLockedOrMaxByTimeline({
      'timeline-1': true,
      'timeline-2': false,
      'timeline-3': 'true',
      'timeline-4': 'false',
      'timeline-5': 0,
      'timeline-6': 1,
      '': true,
      '   ': false,
      'timeline-7': true,
    }),
    { 'timeline-1': true, 'timeline-2': false, 'timeline-7': true },
  );

  assert.deepEqual(sanitizeCollapsedSections(null), {});
  assert.deepEqual(sanitizeCollapsedSections(['resources']), {});
  assert.deepEqual(
    sanitizeCollapsedSections({
      resources: true,
      refining: false,
      research: 'true',
      structures: 1,
      unknownSection: true,
      expeditions: true,
    }),
    { resources: true, expeditions: true },
  );

  assert.deepEqual(sanitizeCollapsedSectionsByTimeline(null), {});
  assert.deepEqual(sanitizeCollapsedSectionsByTimeline(['timeline-1']), {});
  assert.deepEqual(
    sanitizeCollapsedSectionsByTimeline({
      '': { resources: true },
      '   ': { resources: true },
      'timeline-1': { resources: false, unknown: true },
      'timeline-2': 'invalid',
      'timeline-3': { timelines: true, workforce: true, bogus: true, research: false },
    }),
    { 'timeline-3': { timelines: true, workforce: true } },
  );

  assert.equal(sanitizeUiPreferences(null), null);
  assert.equal(sanitizeUiPreferences([]), null);
  assert.deepEqual(sanitizeUiPreferences({}), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 1,
    compactMode: false,
  });
  assert.deepEqual(
    sanitizeUiPreferences({
      hideResearched: true,
      hideLockedOrMaxByTimeline: { 'timeline-1': 'true', 'timeline-2': false, 'timeline-3': 1 },
      collapsedSectionsByTimeline: {
        'timeline-1': { resources: false, unknown: true },
        'timeline-2': { settlementPanel: true, bogus: true },
      },
      jobQuantity: 99,
      compactMode: 'true',
    }),
    {
      hideLockedOrMaxByTimeline: { 'timeline-2': false },
      collapsedSectionsByTimeline: { 'timeline-2': { settlementPanel: true } },
      jobQuantity: 1,
      compactMode: false,
    },
  );
  assert.deepEqual(
    sanitizeUiPreferences({
      hideLockedOrMaxByTimeline: ['timeline-1'],
      collapsedSectionsByTimeline: ['timeline-1'],
      jobQuantity: 'all',
      compactMode: true,
    }),
    {
      hideLockedOrMaxByTimeline: {},
      collapsedSectionsByTimeline: {},
      jobQuantity: 'all',
      compactMode: true,
    },
  );
  assert.deepEqual(
    sanitizeUiPreferences({
      hideLockedOrMaxByTimeline: { 'timeline-1': true, 'timeline-2': false, '': true },
      collapsedSectionsByTimeline: { 'timeline-1': { timelines: true } },
      jobQuantity: 5,
      compactMode: 1,
      extra: 'ignored',
    }),
    {
      hideLockedOrMaxByTimeline: { 'timeline-1': true, 'timeline-2': false },
      collapsedSectionsByTimeline: { 'timeline-1': { timelines: true } },
      jobQuantity: 5,
      compactMode: false,
    },
  );
  assert.deepEqual(
    sanitizeUiPreferences({ hideLockedOrMaxByTimeline: { 'timeline-2': false } }),
    {
      hideLockedOrMaxByTimeline: { 'timeline-2': false },
      collapsedSectionsByTimeline: {},
      jobQuantity: 1,
      compactMode: false,
    },
  );

  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: { 'timeline-1': true } }, brokenStorage),
    false,
  );
  assert.equal(loadUiPreferences(brokenStorage), null);
  assert.equal(clearUiPreferences(brokenStorage), false);
  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: { 'timeline-1': true } }, null),
    false,
  );
  assert.equal(loadUiPreferences(null), null);
  assert.equal(clearUiPreferences(null), false);
});

test('saveTimelinesWorkspace and sanitizeTimelinesWorkspace preserve valid savedAt and strip invalid values', () => {
  const storage = createMemoryStorage();
  const baseWorkspace = {
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 1,
          tick: 10,
          resources: { food: 12 },
          buildings: { gardenPlot: 0 },
        },
      },
    ],
  };

  assert.equal(saveTimelinesWorkspace(baseWorkspace, storage, 1_700_000_123_456.7), true);
  const loaded = loadTimelinesWorkspace(storage);
  assert.equal(loaded.savedAt, 1_700_000_123_456);

  for (const invalidSavedAt of [-1, NaN, Infinity, '1234', null, undefined]) {
    const sanitized = sanitizeTimelinesWorkspace({ ...baseWorkspace, savedAt: invalidSavedAt });
    assert.equal('savedAt' in sanitized, false);
  }
});

test('sanitizeTimelinesWorkspace normalizes timeline names, clamps length, and falls back when blank', () => {
  const longName = `  ${'X'.repeat(MAX_TIMELINE_NAME_LENGTH + 10)}  `;
  const sanitized = sanitizeTimelinesWorkspace({
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 4,
    timelines: [
      {
        id: 'timeline-1',
        name: '  Space   Race\tRun ',
        state: { version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } },
      },
      {
        id: 'timeline-2',
        name: longName,
        state: { version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } },
      },
      {
        id: 'timeline-3',
        name: '   ',
        state: { version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } },
      },
    ],
  });

  assert.equal(sanitized.timelines[0].name, 'Space Race Run');
  assert.equal(sanitized.timelines[1].name, 'X'.repeat(MAX_TIMELINE_NAME_LENGTH));
  assert.equal(sanitized.timelines[2].name, 'Timeline 3');
});

test('sanitizeState migrates pre-mining v1 saves, strips locked mine/miner, and clamps minerals to Barn cap', () => {
  const preMiningSave = {
    version: 1,
    tick: 300,
    resources: { food: 150, wood: 80, science: 120, stamina: 50, furs: 0, ivory: 0, whiteStags: 0 },
    buildings: { gardenPlot: 4, hut: 1, library: 1, barn: 1 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 0, hunter: 0 },
    technologies: { agriculture: true, archery: false },
  };
  const migrated = sanitizeState(preMiningSave);
  assert.equal(migrated.resources.minerals, 0);
  assert.equal(migrated.buildings.mine, 0);
  assert.equal(migrated.jobs.miner, 0);
  assert.equal(migrated.technologies.mining, false);

  const lockedMineReset = sanitizeState({
    version: 1,
    tick: 150,
    resources: { food: 100, wood: 50, minerals: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0, mine: 3 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 2 },
    technologies: { agriculture: true, archery: false, mining: false },
  });
  assert.equal(lockedMineReset.buildings.mine, 0);
  assert.equal(lockedMineReset.jobs.miner, 0);
  assert.equal(lockedMineReset.resources.minerals, 250);

  const unlockedWithBarn = sanitizeState({
    version: 1,
    tick: 250,
    resources: { food: 100, wood: 50, minerals: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 1, mine: 2 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 2 },
    technologies: { agriculture: true, archery: false, mining: true },
  });
  assert.equal(unlockedWithBarn.buildings.mine, 2);
  assert.equal(unlockedWithBarn.jobs.miner, 2);
  assert.equal(unlockedWithBarn.resources.minerals, 500);
});

test('sanitizeState migrates pre-metalWorking saves, strips locked smelter/activeBuildings, and clamps activeBuildings to owned', () => {
  const preMetalSave = {
    version: 1,
    tick: 400,
    resources: { food: 150, wood: 80, minerals: 100, science: 200, stamina: 50, furs: 0, ivory: 0, whiteStags: 0 },
    buildings: { gardenPlot: 4, hut: 1, library: 2, barn: 1, mine: 1 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: false, mining: true },
  };
  const migrated = sanitizeState(preMetalSave);
  assert.equal(migrated.resources.iron, 0);
  assert.equal(migrated.buildings.smelter, 0);
  assert.deepEqual(migrated.activeBuildings, { smelter: 0 });
  assert.equal(migrated.technologies.metalWorking, false);

  const lockedSmelterReset = sanitizeState({
    version: 1,
    tick: 500,
    resources: { food: 100, wood: 50, minerals: 100, iron: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 0, mine: 1, smelter: 3 },
    activeBuildings: { smelter: 2 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: false },
  });
  assert.equal(lockedSmelterReset.buildings.smelter, 0);
  assert.deepEqual(lockedSmelterReset.activeBuildings, { smelter: 0 });
  assert.equal(lockedSmelterReset.resources.iron, 50);

  const clampedActive = sanitizeState({
    version: 1,
    tick: 600,
    resources: { food: 100, wood: 50, minerals: 100, iron: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 1, mine: 1, smelter: 2 },
    activeBuildings: { smelter: 9 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  });
  assert.equal(clampedActive.buildings.smelter, 2);
  assert.deepEqual(clampedActive.activeBuildings, { smelter: 2 });
  assert.equal(clampedActive.resources.iron, 100);
});

test('sanitizeState migrates pre-animalHusbandry saves, strips locked pastures, and preserves unlocked pasture counts', () => {
  const preAnimalHusbandrySave = {
    version: 1,
    tick: 450,
    resources: { food: 150, wood: 80, minerals: 100, iron: 10, science: 200, stamina: 50, furs: 0, ivory: 0, whiteStags: 1.2 },
    buildings: { gardenPlot: 4, hut: 1, library: 2, barn: 1, mine: 1, smelter: 0 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: true, mining: true, metalWorking: false },
  };
  const migrated = sanitizeState(preAnimalHusbandrySave);
  assert.equal(migrated.technologies.animalHusbandry, false);
  assert.equal(migrated.buildings.pasture, 0);
  assert.equal(migrated.buildings.stagPasture, 0);
  assert.equal(migrated.resources.whiteStags, 1.2);

  // Locked pasture and stagPasture reset to 0 when prerequisites are unmet
  const lockedPastures = sanitizeState({
    ...preAnimalHusbandrySave,
    buildings: { ...preAnimalHusbandrySave.buildings, pasture: 3, stagPasture: 2 },
    technologies: { agriculture: true, archery: false, animalHusbandry: false, mining: true, metalWorking: false },
  });
  assert.equal(lockedPastures.buildings.pasture, 0);
  assert.equal(lockedPastures.buildings.stagPasture, 0);

  // stagPasture stays locked if animalHusbandry is true but archery is false
  const onlyAnimalHusbandry = sanitizeState({
    ...preAnimalHusbandrySave,
    buildings: { ...preAnimalHusbandrySave.buildings, pasture: 3, stagPasture: 2 },
    technologies: { agriculture: true, archery: false, animalHusbandry: true, mining: true, metalWorking: false },
  });
  assert.equal(onlyAnimalHusbandry.buildings.pasture, 3);
  assert.equal(onlyAnimalHusbandry.buildings.stagPasture, 0);

  // Unlocked pasture and stagPasture counts are preserved on round-trip
  const unlockedBoth = sanitizeState({
    ...preAnimalHusbandrySave,
    buildings: { ...preAnimalHusbandrySave.buildings, pasture: 4, stagPasture: 2 },
    technologies: { agriculture: true, archery: true, animalHusbandry: true, mining: true, metalWorking: false },
  });
  assert.equal(unlockedBoth.buildings.pasture, 4);
  assert.equal(unlockedBoth.buildings.stagPasture, 2);
});

test('sanitizeState migrates pre-mathematics saves, strips locked academies, and preserves unlocked academy counts', () => {
  const preMathematicsSave = {
    version: 1,
    tick: 500,
    resources: {
      food: 150,
      wood: 80,
      minerals: 100,
      iron: 10,
      science: 900,
      stamina: 50,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
    },
    buildings: { gardenPlot: 4, hut: 1, library: 2, barn: 1, pasture: 0, stagPasture: 0, mine: 1, smelter: 0 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: true, animalHusbandry: true, mining: true, metalWorking: false },
  };
  const migrated = sanitizeState(preMathematicsSave);
  assert.equal(migrated.technologies.mathematics, false);
  assert.equal(migrated.buildings.academy, 0);
  assert.equal(migrated.resources.science, 400); // clamped to 2 libraries (400)

  // Locked academy resets to 0 when mathematics is false and does not inflate science cap
  const lockedAcademy = sanitizeState({
    ...preMathematicsSave,
    resources: { ...preMathematicsSave.resources, science: 900 },
    buildings: { ...preMathematicsSave.buildings, academy: 2 },
    technologies: { ...preMathematicsSave.technologies, mathematics: false, construction: false, engineering: false },
  });
  assert.equal(lockedAcademy.buildings.academy, 0);
  assert.equal(lockedAcademy.resources.science, 400);

  // Unlocked academy count is preserved and its +500 science cap bonus is respected
  const unlockedAcademy = sanitizeState({
    ...preMathematicsSave,
    resources: { ...preMathematicsSave.resources, science: 1200 },
    buildings: { ...preMathematicsSave.buildings, academy: 2 },
    technologies: { ...preMathematicsSave.technologies, mathematics: true },
  });
  assert.equal(unlockedAcademy.buildings.academy, 2);
  assert.equal(unlockedAcademy.resources.science, 1200); // 2 libraries (400) + 2 academies (1000) = 1400 cap
});

test('sanitizeState migrates pre-construction saves, strips locked log houses and lumber mills, and preserves unlocked counts', () => {
  const preConstructionSave = {
    version: 1,
    tick: 800,
    resources: {
      food: 300,
      wood: 250,
      minerals: 300,
      iron: 50,
      science: 1000,
      stamina: 230,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
    },
    buildings: {
      gardenPlot: 6,
      hut: 1, // 2 settlers, +50 stamina cap -> 150 stamina cap
      library: 2,
      barn: 1,
      pasture: 0,
      stagPasture: 0,
      mine: 2,
      smelter: 1,
      academy: 2,
    },
    activeBuildings: { smelter: 1 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 1, hunter: 0, miner: 1 },
    technologies: {
      agriculture: true,
      archery: true,
      animalHusbandry: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
    },
  };

  const migrated = sanitizeState(preConstructionSave);
  assert.equal(migrated.technologies.construction, false);
  assert.equal(migrated.buildings.logHouse, 0);
  assert.equal(migrated.buildings.lumberMill, 0);
  assert.equal(migrated.resources.stamina, 150); // clamped to 100 base + 1 hut (50)
  assert.deepEqual(migrated.jobs, {
    woodcutter: 1,
    scholar: 1,
    farmer: 0, // clamped to 2 settlers from 1 hut
    hunter: 0,
    miner: 0,
  });

  // Locked logHouse and lumberMill reset to 0 when construction is false and do not grant housing or stamina cap
  const lockedConstruction = sanitizeState({
    ...preConstructionSave,
    buildings: { ...preConstructionSave.buildings, logHouse: 2, lumberMill: 2 },
    technologies: { ...preConstructionSave.technologies, construction: false },
  });
  assert.equal(lockedConstruction.buildings.logHouse, 0);
  assert.equal(lockedConstruction.buildings.lumberMill, 0);
  assert.equal(lockedConstruction.resources.stamina, 150);
  assert.equal(lockedConstruction.jobs.farmer, 0);

  // Unlocked logHouse and lumberMill counts are preserved, and logHouse grants +1 settler and +50 stamina cap
  const unlockedConstruction = sanitizeState({
    ...preConstructionSave,
    buildings: { ...preConstructionSave.buildings, logHouse: 2, lumberMill: 2 },
    technologies: { ...preConstructionSave.technologies, construction: true },
  });
  assert.equal(unlockedConstruction.buildings.logHouse, 2);
  assert.equal(unlockedConstruction.buildings.lumberMill, 2);
  assert.equal(unlockedConstruction.resources.stamina, 230); // cap = 100 + 50 (1 hut) + 100 (2 logHouses) = 250
  assert.deepEqual(unlockedConstruction.jobs, {
    woodcutter: 1,
    scholar: 1,
    farmer: 1, // 4 total settlers (2 hut + 2 logHouse)
    hunter: 0,
    miner: 1,
  });
});

test('sanitizeState migrates pre-engineering saves, strips locked aqueducts, and preserves unlocked counts', () => {
  const preEngineeringSave = {
    version: 1,
    tick: 1200,
    resources: {
      food: 400,
      wood: 300,
      minerals: 350,
      iron: 60,
      science: 1200,
      stamina: 150,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
    },
    buildings: {
      gardenPlot: 6,
      hut: 1,
      library: 2,
      barn: 1,
      pasture: 0,
      stagPasture: 0,
      mine: 2,
      smelter: 1,
      academy: 2,
      logHouse: 1,
      lumberMill: 1,
    },
    activeBuildings: { smelter: 1 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 1, hunter: 0, miner: 0 },
    technologies: {
      agriculture: true,
      archery: true,
      animalHusbandry: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
    },
  };

  const migrated = sanitizeState(preEngineeringSave);
  assert.equal(migrated.technologies.engineering, false);
  assert.equal(migrated.buildings.aqueduct, 0);

  // Locked aqueduct resets to 0 when engineering is false
  const lockedEngineering = sanitizeState({
    ...preEngineeringSave,
    buildings: { ...preEngineeringSave.buildings, aqueduct: 3 },
    technologies: { ...preEngineeringSave.technologies, engineering: false },
  });
  assert.equal(lockedEngineering.buildings.aqueduct, 0);

  // Unlocked aqueduct count is preserved when engineering is true
  const unlockedEngineering = sanitizeState({
    ...preEngineeringSave,
    buildings: { ...preEngineeringSave.buildings, aqueduct: 3 },
    technologies: { ...preEngineeringSave.technologies, engineering: true },
  });
  assert.equal(unlockedEngineering.buildings.aqueduct, 3);
});
