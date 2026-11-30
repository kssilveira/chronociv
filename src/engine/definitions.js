/**
 * Fixed simulation tick rate and declarative game registries.
 * Pure data definitions with zero browser or runtime dependencies.
 */

export const TICKS_PER_SECOND = 20;
export const TICK_DURATION_MS = 1000 / TICKS_PER_SECOND;

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }
  return Object.freeze(obj);
}

export const RESOURCES = deepFreeze({
  food: {
    id: 'food',
    name: 'Food',
    description: 'Staple provisions gathered from wild growth and cultivated plots.',
    baseCap: 1000,
    initialAmount: 12,
  },
});

export const BUILDINGS = deepFreeze({
  gardenPlot: {
    id: 'gardenPlot',
    name: 'Garden Plot',
    description: 'Tended soil beds that yield a steady harvest each season.',
    baseCost: {
      food: 12,
    },
    costRatio: 1.15,
    productionPerSecond: {
      food: 0.8,
    },
  },
});
