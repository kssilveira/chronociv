import { BUILDINGS, RESOURCES } from '../engine/definitions.js';
import { createInitialState, getResourceCaps } from '../engine/simulation.js';

export const STORAGE_KEY = 'chronociv:state';

const RESOURCE_PRECISION = 1e6;

function roundResource(value) {
  return Math.round(value * RESOURCE_PRECISION) / RESOURCE_PRECISION;
}

function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Validate and normalize a parsed save payload into a safe GameState,
 * or return null if the payload is structurally incompatible.
 */
export function sanitizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== base.version) {
    return null;
  }

  const tick = Number.isInteger(raw.tick) && raw.tick >= 0 ? raw.tick : 0;

  const buildings = {};
  for (const id of Object.keys(BUILDINGS)) {
    const count = raw.buildings?.[id];
    buildings[id] = Number.isInteger(count) && count >= 0 ? count : 0;
  }

  const caps = getResourceCaps({ ...base, buildings });
  const resources = {};
  for (const id of Object.keys(RESOURCES)) {
    const value = raw.resources?.[id];
    const cap = caps[id] ?? Infinity;
    if (typeof value === 'number' && Number.isFinite(value)) {
      const clamped = Math.min(cap, Math.max(0, value));
      resources[id] = roundResource(clamped);
    } else {
      resources[id] = base.resources[id];
    }
  }

  return {
    version: base.version,
    tick,
    resources,
    buildings,
  };
}

/**
 * Load and sanitize the persisted GameState from storage, or return null.
 */
export function loadSavedState(storage = getDefaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') {
    return null;
  }

  try {
    const serialized = storage.getItem(STORAGE_KEY);
    if (!serialized) return null;
    const parsed = JSON.parse(serialized);
    return sanitizeState(parsed);
  } catch {
    return null;
  }
}

/**
 * Persist the current GameState to storage. Returns true on success.
 */
export function saveState(state, storage = getDefaultStorage()) {
  if (!storage || typeof storage.setItem !== 'function') {
    return false;
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove any persisted GameState from storage.
 */
export function clearSavedState(storage = getDefaultStorage()) {
  if (!storage || typeof storage.removeItem !== 'function') {
    return false;
  }

  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
