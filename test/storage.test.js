import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOPLAY_STORAGE_KEY,
  STORAGE_KEY,
  clearAutoplayConfig,
  clearSavedState,
  loadAutoplayConfig,
  loadSavedState,
  sanitizeAutoplayConfig,
  sanitizeState,
  saveAutoplayConfig,
  saveState,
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
    resources: { food: 18.44 },
    buildings: { gardenPlot: 2 },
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
      resources: { food: 1000 },
      buildings: { gardenPlot: 0 },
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
      resources: { food: 0 },
      buildings: { gardenPlot: 0 },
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
      resources: { food: 12 },
      buildings: { gardenPlot: 3 },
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
      resources: { food: 12 },
      buildings: { gardenPlot: 3 },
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
  const config = { buildings: { gardenPlot: true } };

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
    { buildings: { gardenPlot: true } },
  );
  assert.deepEqual(
    sanitizeAutoplayConfig({ buildings: { gardenPlot: 0 } }),
    { buildings: { gardenPlot: false } },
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
