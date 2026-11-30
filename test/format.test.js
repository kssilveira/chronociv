import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration } from '../src/ui/format.js';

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
