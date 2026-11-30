import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCompact, formatDuration } from '../src/ui/format.js';

test('formatDuration handles invalid, zero, fractional, and multi-unit durations', () => {
  assert.equal(formatDuration(null), '—');
  assert.equal(formatDuration(NaN), '—');
  assert.equal(formatDuration(Infinity), '—');
  assert.equal(formatDuration(-5), '—');

  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(0.1), '1s');
  assert.equal(formatDuration(45), '45s');
  assert.equal(formatDuration(1250), '20m 50s');
  assert.equal(formatDuration(3852), '1h 04m 12s');
  assert.equal(formatDuration(94500), '1d 02h 15m');
});

test('formatCompact handles invalid values, rounding, boundaries, large SI values, and negatives', () => {
  assert.equal(formatCompact(null), '0');
  assert.equal(formatCompact(NaN), '0');
  assert.equal(formatCompact(Infinity), '0');

  assert.equal(formatCompact(0), '0');
  assert.equal(formatCompact(-0), '0');
  assert.equal(formatCompact(0.4), '0');
  assert.equal(formatCompact(-0.4), '0');
  assert.equal(formatCompact(12.4), '12');
  assert.equal(formatCompact(12.6), '13');

  assert.equal(formatCompact(999.4), '999');
  assert.equal(formatCompact(999.6), '1K');
  assert.equal(formatCompact(1250), '1.3K');
  assert.equal(formatCompact(1_500_000), '1.5M');
  assert.equal(formatCompact(-1250), '-1.3K');
});
