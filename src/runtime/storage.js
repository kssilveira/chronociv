import { BUILDINGS, RESOURCES } from '../engine/definitions.js';
import {
  createDefaultAutoplay,
  createInitialState,
  getResourceCaps,
} from '../engine/simulation.js';

export const STORAGE_KEY = 'chronociv:state';
export const AUTOPLAY_STORAGE_KEY = 'chronociv:autoplay';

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
 * Validate and normalize a parsed autoplay config, or return null if invalid.
 */
export function sanitizeAutoplayConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const base = createDefaultAutoplay();
  const buildings = {};
  for (const id of Object.keys(BUILDINGS)) {
    buildings[id] = Boolean(raw.buildings?.[id] ?? base.buildings[id]);
  }

  return { buildings };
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
