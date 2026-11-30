/**
 * Fixed simulation tick rate and declarative game registries.
 * Pure data definitions with zero browser or runtime dependencies.
 */

export const TICKS_PER_SECOND = 20;
export const TICK_DURATION_MS = 1000 / TICKS_PER_SECOND;
export const SETTLER_FOOD_UPKEEP_PER_SECOND = 0.6;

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
  wood: {
    id: 'wood',
    name: 'Wood',
    description: 'Cut timber and bundled brushwood used for shelters and tools.',
    baseCap: 200,
    initialAmount: 0,
  },
  science: {
    id: 'science',
    name: 'Science',
    description: 'Recorded observations and methods used to unlock new technologies.',
    baseCap: 0,
    initialAmount: 0,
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
  hut: {
    id: 'hut',
    name: 'Hut',
    description: 'A sturdy timber dwelling that immediately brings settlers to your camp.',
    baseCost: {
      wood: 5,
    },
    costRatio: 2,
    housing: 2,
  },
  library: {
    id: 'library',
    name: 'Library',
    description: 'Stores accumulated knowledge and improves scholarly output.',
    baseCost: {
      wood: 25,
    },
    costRatio: 1.15,
    storageBonus: {
      science: 200,
    },
    productionMultiplier: {
      science: 0.1,
    },
  },
  barn: {
    id: 'barn',
    name: 'Barn',
    description: 'A timber storehouse that expands settlement storage for food and wood.',
    baseCost: {
      wood: 50,
    },
    costRatio: 1.75,
    storageBonus: {
      food: 2500,
      wood: 200,
    },
    requires: {
      technologies: ['agriculture'],
    },
  },
});

export const RECIPES = deepFreeze({
  refineFood: {
    id: 'refineFood',
    name: 'Refine Food',
    description: 'Bundle surplus provisions and fibrous stalks into usable wood.',
    inputs: {
      food: 100,
    },
    outputs: {
      wood: 1,
    },
  },
});

export const JOBS = deepFreeze({
  woodcutter: {
    id: 'woodcutter',
    name: 'Woodcutter',
    description: 'Fells timber from nearby groves for a steady supply of wood.',
    productionPerSecond: {
      wood: 0.2,
    },
  },
  scholar: {
    id: 'scholar',
    name: 'Scholar',
    description: 'Studies records and experiments to generate science.',
    requires: {
      buildings: {
        library: 1,
      },
    },
    productionPerSecond: {
      science: 0.4,
    },
  },
  farmer: {
    id: 'farmer',
    name: 'Farmer',
    description: 'Cultivates fields to produce reliable food surpluses for the settlement.',
    requires: {
      technologies: ['agriculture'],
    },
    productionPerSecond: {
      food: 1.5,
    },
  },
});

export const TECHNOLOGIES = deepFreeze({
  agriculture: {
    id: 'agriculture',
    name: 'Agriculture',
    description: 'Systematic planting, irrigation, and bulk storage techniques that unlock the Farmer job and Barn.',
    effectLabel: 'Unlocks Farmer, Barn',
    cost: {
      science: 100,
    },
    requires: {
      buildings: {
        library: 1,
      },
    },
  },
});
