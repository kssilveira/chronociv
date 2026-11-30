import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCompact, formatDuration, formatElapsed, formatGameDate } from '../src/ui/format.js';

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

test('formatElapsed handles invalid, zero, floored fractional, and multi-unit durations including years', () => {
  assert.equal(formatElapsed(null), '—');
  assert.equal(formatElapsed(NaN), '—');
  assert.equal(formatElapsed(Infinity), '—');
  assert.equal(formatElapsed(-1), '—');

  assert.equal(formatElapsed(0), '0s');
  assert.equal(formatElapsed(0.95), '0s');
  assert.equal(formatElapsed(45), '45s');
  assert.equal(formatElapsed(125), '2m 05s');
  assert.equal(formatElapsed(3852), '1h 04m 12s');
  assert.equal(formatElapsed(94500), '1d 02h 15m');
  assert.equal(formatElapsed(365 * 86400), '1y 0d 00h');
  assert.equal(formatElapsed((2 * 365 + 15) * 86400 + 4 * 3600 + 59), '2y 15d 04h');
});

test('formatGameDate formats full and compact calendar dates with comma-grouped years', () => {
  assert.equal(formatGameDate(null), '—');
  assert.equal(
    formatGameDate({ year: 1, seasonName: 'Spring', seasonShortName: 'Spr', dayOfSeason: 1 }),
    'Year 1 · Spring 1',
  );
  assert.equal(
    formatGameDate(
      { year: 1, seasonName: 'Spring', seasonShortName: 'Spr', dayOfSeason: 1 },
      { compact: true },
    ),
    'Y1 · Spr 1',
  );
  assert.equal(
    formatGameDate({ year: 1250, seasonName: 'Winter', seasonShortName: 'Win', dayOfSeason: 42 }),
    'Year 1,250 · Winter 42',
  );
  assert.equal(
    formatGameDate(
      { year: 1250, seasonName: 'Winter', seasonShortName: 'Win', dayOfSeason: 42 },
      { compact: true },
    ),
    'Y1,250 · Win 42',
  );
});
