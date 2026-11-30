import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOPLAY_STORAGE_KEY,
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
    resources: { food: 18.44, wood: 3, science: 25 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 0 },
    technologies: { agriculture: false },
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
      resources: { food: 1000, wood: 0, science: 0 },
      buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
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
      resources: { food: 0, wood: 0, science: 0 },
      buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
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
      resources: { food: 12, wood: 0, science: 0 },
      buildings: { gardenPlot: 3, hut: 0, library: 0, barn: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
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
      resources: { food: 12, wood: 0, science: 0 },
      buildings: { gardenPlot: 3, hut: 0, library: 0, barn: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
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
      resources: { food: 20, wood: 10, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
      jobs: { woodcutter: 2, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
    },
  );

  // Science clamps to dynamic Library cap (200 * libraries) and locked jobs clamp to 0 without consuming population
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 75,
      resources: { food: 20, wood: 10, science: 999 },
      buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
      jobs: { woodcutter: 2, scholar: 2, farmer: 2 },
      technologies: { agriculture: false },
    }),
    {
      version: 1,
      tick: 75,
      resources: { food: 20, wood: 10, science: 200 },
      buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
      jobs: { woodcutter: 2, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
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
      resources: { food: 20, wood: 10, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 1 },
      technologies: { agriculture: true },
    },
  );

  // Locked Barn (agriculture: false) resets to 0 and clamps food/wood to base caps (1000/200)
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 90,
      resources: { food: 3500, wood: 400, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 2 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
    }),
    {
      version: 1,
      tick: 90,
      resources: { food: 1000, wood: 200, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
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
      resources: { food: 3200, wood: 350, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 1 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 1 },
      technologies: { agriculture: true },
    },
  );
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
    buildings: { gardenPlot: true, hut: false, library: false, barn: false },
    recipes: { refineFood: true },
    jobs: { woodcutter: false, scholar: false, farmer: false },
    technologies: { agriculture: false },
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
    sanitizeAutoplayConfig({ buildings: { gardenPlot: 'yes', extra: true } }),
    {
      buildings: { gardenPlot: true, hut: false, library: false, barn: false },
      recipes: { refineFood: false },
      jobs: { woodcutter: false, scholar: false, farmer: false },
      technologies: { agriculture: false },
    },
  );
  assert.deepEqual(
    sanitizeAutoplayConfig({ buildings: { gardenPlot: 0 } }),
    {
      buildings: { gardenPlot: false, hut: false, library: false, barn: false },
      recipes: { refineFood: false },
      jobs: { woodcutter: false, scholar: false, farmer: false },
      technologies: { agriculture: false },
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
          resources: { food: 42.5, wood: 7, science: 0 },
          buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
          jobs: { woodcutter: 2, scholar: 0, farmer: 0 },
          technologies: { agriculture: false },
        },
        autoplay: {
          buildings: { gardenPlot: true, hut: true, library: false, barn: false },
          recipes: { refineFood: true },
          jobs: { woodcutter: true, scholar: false, farmer: false },
          technologies: { agriculture: false },
        },
        speed: 10,
      },
      {
        id: 'timeline-2',
        name: 'Timeline 2',
        state: {
          version: 1,
          tick: 15,
          resources: { food: 12, wood: 0, science: 0 },
          buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
          technologies: { agriculture: false },
        },
        autoplay: {
          buildings: { gardenPlot: false, hut: false, library: false, barn: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false },
          technologies: { agriculture: false },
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
          resources: { food: 55.2, wood: 0, science: 0 },
          buildings: { gardenPlot: 3, hut: 0, library: 0, barn: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
          technologies: { agriculture: false },
        },
        autoplay: {
          buildings: { gardenPlot: true, hut: false, library: false, barn: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false },
          technologies: { agriculture: false },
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
          resources: { food: 25, wood: 0, science: 0 },
          buildings: { gardenPlot: 1, hut: 0, library: 0, barn: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
          technologies: { agriculture: false },
        },
        autoplay: {
          buildings: { gardenPlot: true, hut: false, library: false, barn: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false },
          technologies: { agriculture: false },
        },
        speed: 1,
      },
      {
        id: 'timeline-4',
        name: 'Missing Speed',
        state: {
          version: 1,
          tick: 0,
          resources: { food: 12, wood: 0, science: 0 },
          buildings: { gardenPlot: 0, hut: 0, library: 0, barn: 0 },
          jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
          technologies: { agriculture: false },
        },
        autoplay: {
          buildings: { gardenPlot: false, hut: false, library: false, barn: false },
          recipes: { refineFood: false },
          jobs: { woodcutter: false, scholar: false, farmer: false },
          technologies: { agriculture: false },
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
  assert.deepEqual(createDefaultUiPreferences(), { hideResearched: false, jobQuantity: 1 });

  assert.equal(saveUiPreferences({ hideResearched: true, jobQuantity: 5 }, storage), true);
  assert.ok(storage.raw.has(UI_PREFS_STORAGE_KEY));
  assert.deepEqual(loadUiPreferences(storage), { hideResearched: true, jobQuantity: 5 });

  assert.equal(saveUiPreferences({ hideResearched: false, jobQuantity: 'all' }, storage), true);
  assert.deepEqual(loadUiPreferences(storage), { hideResearched: false, jobQuantity: 'all' });

  assert.equal(saveUiPreferences({ hideResearched: false, jobQuantity: 1 }, storage), true);
  assert.deepEqual(loadUiPreferences(storage), { hideResearched: false, jobQuantity: 1 });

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

  assert.equal(sanitizeUiPreferences(null), null);
  assert.equal(sanitizeUiPreferences([]), null);
  assert.deepEqual(sanitizeUiPreferences({}), { hideResearched: false, jobQuantity: 1 });
  assert.deepEqual(sanitizeUiPreferences({ hideResearched: 'true', jobQuantity: 99 }), {
    hideResearched: false,
    jobQuantity: 1,
  });
  assert.deepEqual(sanitizeUiPreferences({ hideResearched: 1, jobQuantity: 'all' }), {
    hideResearched: false,
    jobQuantity: 'all',
  });
  assert.deepEqual(sanitizeUiPreferences({ hideResearched: true, jobQuantity: 5, extra: 'ignored' }), {
    hideResearched: true,
    jobQuantity: 5,
  });
  assert.deepEqual(sanitizeUiPreferences({ hideResearched: true }), {
    hideResearched: true,
    jobQuantity: 1,
  });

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
  assert.equal(saveUiPreferences({ hideResearched: true }, brokenStorage), false);
  assert.equal(loadUiPreferences(brokenStorage), null);
  assert.equal(clearUiPreferences(brokenStorage), false);
  assert.equal(saveUiPreferences({ hideResearched: true }, null), false);
  assert.equal(loadUiPreferences(null), null);
  assert.equal(clearUiPreferences(null), false);
});
