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

test('getTooltipContent returns trimmed description, effect, and cost or null when empty', () => {
  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltip: '  Tended soil beds.  ',
        tooltipEffect: ' +0.8 Food/s ',
        tooltipCost: ' Cost: 12 Food ',
      },
    }),
    {
      description: 'Tended soil beds.',
      effect: '+0.8 Food/s',
      cost: 'Cost: 12 Food',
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
    },
  );

  assert.equal(
    getTooltipContent({ dataset: { tooltip: '   ', tooltipEffect: '', tooltipCost: '  ' } }),
    null,
  );
  assert.equal(getTooltipContent(null), null);
});
