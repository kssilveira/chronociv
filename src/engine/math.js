/**
 * Pure numeric precision and clamping helpers shared across engine and runtime.
 */

export const RESOURCE_PRECISION = 1e6;
export const LARGE_RESOURCE_PRECISION = 1e3;
export const LARGE_RESOURCE_THRESHOLD = 1e9;
export const EPSILON = 1e-9;

export function roundResource(value) {
  if (!Number.isFinite(value)) return value;
  if (Math.abs(value) >= LARGE_RESOURCE_THRESHOLD) {
    return Math.round(value * LARGE_RESOURCE_PRECISION) / LARGE_RESOURCE_PRECISION;
  }
  return Math.round(value * RESOURCE_PRECISION) / RESOURCE_PRECISION;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
