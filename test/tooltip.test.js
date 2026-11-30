import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTooltipPosition, getTooltipContent } from '../src/ui/tooltip.js';

test('computeTooltipPosition centers above target when enough space exists', () => {
  const pos = computeTooltipPosition({
    targetRect: { left: 200, top: 200, width: 100, bottom: 260 },
    tooltipRect: { width: 160, height: 40 },
    viewportWidth: 1024,
    viewportHeight: 768,
  });

  assert.deepEqual(pos, {
    left: 170,
    top: 152,
    placement: 'top',
  });
});

test('computeTooltipPosition flips below target when near top of viewport', () => {
  const pos = computeTooltipPosition({
    targetRect: { left: 200, top: 20, width: 100, bottom: 80 },
    tooltipRect: { width: 160, height: 40 },
    viewportWidth: 1024,
    viewportHeight: 768,
  });

  assert.deepEqual(pos, {
    left: 170,
    top: 88,
    placement: 'bottom',
  });
});

test('computeTooltipPosition clamps horizontally at left and right viewport edges', () => {
  const leftEdge = computeTooltipPosition({
    targetRect: { left: 0, top: 200, width: 40, bottom: 250 },
    tooltipRect: { width: 200, height: 40 },
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(leftEdge, {
    left: 8,
    top: 152,
    placement: 'top',
  });

  const rightEdge = computeTooltipPosition({
    targetRect: { left: 760, top: 200, width: 40, bottom: 250 },
    tooltipRect: { width: 200, height: 40 },
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(rightEdge, {
    left: 592,
    top: 152,
    placement: 'top',
  });
});

test('computeTooltipPosition clamps vertically when viewport is short', () => {
  const pos = computeTooltipPosition({
    targetRect: { left: 100, top: 20, width: 120, bottom: 180 },
    tooltipRect: { width: 160, height: 50 },
    viewportWidth: 800,
    viewportHeight: 200,
  });

  assert.deepEqual(pos, {
    left: 80,
    top: 142,
    placement: 'bottom',
  });
});

test('getTooltipContent returns trimmed description, effect, cost, status, and maxStatus or null when empty', () => {
  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltip: '  Tended soil beds.  ',
        tooltipEffect: ' +0.8 Food/s ',
        tooltipCost: ' Cost: 12 Food ',
        tooltipStatus: ' Ready in 5s ',
        tooltipStatusTone: ' waiting ',
        tooltipMax: ' Max in 2m 10s ',
        tooltipMaxTone: ' waiting ',
      },
    }),
    {
      description: 'Tended soil beds.',
      effect: '+0.8 Food/s',
      cost: 'Cost: 12 Food',
      status: 'Ready in 5s',
      statusTone: 'waiting',
      maxStatus: 'Max in 2m 10s',
      maxStatusTone: 'waiting',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltip: 'Staple provisions.',
      },
    }),
    {
      description: 'Staple provisions.',
      effect: '',
      cost: '',
      status: '',
      statusTone: '',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipEffect: 'Unlocks Farmer',
      },
    }),
    {
      description: '',
      effect: 'Unlocks Farmer',
      cost: '',
      status: '',
      statusTone: '',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipCost: 'Cost: 100 Science',
      },
    }),
    {
      description: '',
      effect: '',
      cost: 'Cost: 100 Science',
      status: '',
      statusTone: '',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipStatus: 'All settlers assigned',
        tooltipStatusTone: 'waiting',
      },
    }),
    {
      description: '',
      effect: '',
      cost: '',
      status: 'All settlers assigned',
      statusTone: 'waiting',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipMax: 'Max',
        tooltipMaxTone: 'full',
      },
    }),
    {
      description: '',
      effect: '',
      cost: '',
      status: '',
      statusTone: '',
      maxStatus: 'Max',
      maxStatusTone: 'full',
    },
  );

  assert.equal(
    getTooltipContent({
      dataset: {
        tooltip: '   ',
        tooltipEffect: '',
        tooltipCost: '  ',
        tooltipStatus: ' ',
        tooltipStatusTone: 'ready',
        tooltipMax: '',
        tooltipMaxTone: 'full',
      },
    }),
    null,
  );
  assert.equal(getTooltipContent(null), null);
});
