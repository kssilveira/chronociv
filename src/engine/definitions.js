/**
 * Fixed simulation tick rate and declarative game registries.
 * Pure data definitions with zero browser or runtime dependencies.
 */

export const TICKS_PER_SECOND = 20;
export const TICK_DURATION_MS = 1000 / TICKS_PER_SECOND;
export const SECONDS_PER_GAME_DAY = 2;
export const DAYS_PER_SEASON = 90;
export const SETTLER_FOOD_UPKEEP_PER_SECOND = 0.6;
export const FOOD_UPKEEP_REDUCTION_SOFT_CAP = 0.75;
export const BASE_MORALE = 1;

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }
  return Object.freeze(obj);
}

export const SEASONS = deepFreeze([
  { id: 'spring', name: 'Spring', shortName: 'Spr' },
  { id: 'summer', name: 'Summer', shortName: 'Sum' },
  { id: 'autumn', name: 'Autumn', shortName: 'Aut' },
  { id: 'winter', name: 'Winter', shortName: 'Win' },
]);
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length;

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
    requires: {
      any: [
        { buildings: { hut: 1 } },
        { buildings: { library: 1 } },
        { buildings: { barn: 1 } },
      ],
    },
  },
  minerals: {
    id: 'minerals',
    name: 'Minerals',
    description: 'Quarried stone and rough ore extracted from hillsides for durable construction and smithing.',
    baseCap: 250,
    initialAmount: 0,
    requires: {
      technologies: ['mining'],
    },
  },
  iron: {
    id: 'iron',
    name: 'Iron',
    description: 'Smelted metal ingots forged from timber fuel and mineral ore for advanced tools and structures.',
    baseCap: 50,
    initialAmount: 0,
    requires: {
      technologies: ['metalWorking'],
    },
  },
  science: {
    id: 'science',
    name: 'Science',
    description: 'Recorded observations and methods used to unlock new technologies.',
    baseCap: 0,
    initialAmount: 0,
  },
  stamina: {
    id: 'stamina',
    name: 'Stamina',
    description: 'Field readiness built by hunters and spent to send hunting expeditions.',
    baseCap: 100,
    initialAmount: 0,
    requires: {
      technologies: ['archery'],
    },
  },
  furs: {
    id: 'furs',
    name: 'Furs',
    description: 'Warm pelts brought back by hunters. Boosts settlement morale while in stock.',
    baseCap: null,
    initialAmount: 0,
    luxury: true,
    moraleBonus: 0.1,
    upkeepPerSettlerPerSecond: 0.02,
    hiddenWhenEmpty: true,
  },
  ivory: {
    id: 'ivory',
    name: 'Ivory',
    description: 'Carved tusks and horn gathered on hunts. Boosts settlement morale while in stock.',
    baseCap: null,
    initialAmount: 0,
    luxury: true,
    moraleBonus: 0.1,
    upkeepPerSettlerPerSecond: 0.01,
    hiddenWhenEmpty: true,
  },
  whiteStags: {
    id: 'whiteStags',
    name: 'White Stags',
    description: 'Rare white stags tracked on distant hunts and bred in stag pastures.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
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
    storageBonus: {
      stamina: 50,
    },
    requires: {
      any: [
        { resources: { wood: 1 } },
        { buildings: { hut: 1 } },
      ],
    },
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
    requires: {
      buildings: {
        hut: 1,
      },
    },
  },
  barn: {
    id: 'barn',
    name: 'Barn',
    description: 'A timber storehouse that expands settlement storage capacity for core resources.',
    baseCost: {
      wood: 50,
    },
    costRatio: 1.75,
    storageBonus: {
      food: 2500,
      wood: 200,
      minerals: 250,
      iron: 50,
    },
    requires: {
      technologies: ['agriculture'],
    },
  },
  pasture: {
    id: 'pasture',
    name: 'Pasture',
    description: 'Fenced grazing meadows that reduce settler food consumption.',
    baseCost: {
      food: 100,
      wood: 10,
    },
    costRatio: 1.15,
    foodUpkeepReduction: 0.005,
    requires: {
      technologies: ['animalHusbandry'],
    },
  },
  stagPasture: {
    id: 'stagPasture',
    name: 'Stag Pasture',
    description: 'Secluded woodland paddock that breeds white stags and eases settlement food upkeep.',
    baseCost: {
      whiteStags: 2,
    },
    costRatio: 1.75,
    productionPerSecond: {
      whiteStags: 0.005,
    },
    foodUpkeepReduction: 0.0015,
    requires: {
      technologies: ['animalHusbandry', 'archery'],
    },
  },
  mine: {
    id: 'mine',
    name: 'Mine',
    description: 'Timber-braced shafts sunk into rocky ground to boost mineral extraction.',
    baseCost: {
      wood: 100,
    },
    costRatio: 1.15,
    productionMultiplier: {
      minerals: 0.2,
    },
    requires: {
      technologies: ['mining'],
    },
  },
  smelter: {
    id: 'smelter',
    name: 'Smelter',
    description: 'A stone furnace that burns wood and mineral ore to produce iron ingots.',
    baseCost: {
      minerals: 200,
    },
    costRatio: 1.15,
    toggleable: true,
    consumptionPerSecond: {
      wood: 0.1,
      minerals: 0.2,
    },
    productionPerSecond: {
      iron: 0.05,
    },
    requires: {
      technologies: ['metalWorking'],
    },
  },
  academy: {
    id: 'academy',
    name: 'Academy',
    description: 'A stone hall of higher study that greatly expands science storage and accelerates scholarly research.',
    baseCost: {
      wood: 50,
      minerals: 70,
      science: 100,
    },
    costRatio: 1.15,
    storageBonus: {
      science: 500,
    },
    productionMultiplier: {
      science: 0.2,
    },
    requires: {
      technologies: ['mathematics'],
    },
  },
  logHouse: {
    id: 'logHouse',
    name: 'Log House',
    description: 'A hewn-timber home built on stone foundations that steadily expands settlement population.',
    baseCost: {
      wood: 200,
      minerals: 250,
    },
    costRatio: 1.15,
    housing: 1,
    storageBonus: {
      stamina: 50,
    },
    requires: {
      technologies: ['construction'],
    },
  },
  lumberMill: {
    id: 'lumberMill',
    name: 'Lumber Mill',
    description: 'An iron-bladed sawmill that processes felled timber more efficiently, boosting wood output.',
    baseCost: {
      wood: 100,
      minerals: 250,
      iron: 50,
    },
    costRatio: 1.15,
    productionMultiplier: {
      wood: 0.1,
    },
    requires: {
      technologies: ['construction'],
    },
  },
  aqueduct: {
    id: 'aqueduct',
    name: 'Aqueduct',
    description: 'Elevated stone channels that carry fresh water to fields, boosting food production.',
    baseCost: {
      minerals: 75,
    },
    costRatio: 1.12,
    productionMultiplier: {
      food: 0.03,
    },
    requires: {
      technologies: ['engineering'],
    },
  },
});

export const RECIPES = deepFreeze({
  refineFood: {
    id: 'refineFood',
    name: 'Refine Food',
    description: 'Bundle surplus provisions and fibrous stalks into usable wood.',
    requires: {
      buildings: {
        gardenPlot: 1,
      },
    },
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
    requires: {
      buildings: {
        hut: 1,
      },
    },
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
  hunter: {
    id: 'hunter',
    name: 'Hunter',
    description: 'Tracks game across the wilds, building stamina for hunting expeditions.',
    requires: {
      technologies: ['archery'],
    },
    productionPerSecond: {
      stamina: 0.5,
    },
  },
  miner: {
    id: 'miner',
    name: 'Miner',
    description: 'Excavates stone and mineral veins from active mine shafts.',
    requires: {
      buildings: {
        mine: 1,
      },
    },
    productionPerSecond: {
      minerals: 0.5,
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
  archery: {
    id: 'archery',
    name: 'Archery',
    description: 'Bowcraft and tracking techniques that unlock the Hunter job and hunting expeditions.',
    effectLabel: 'Unlocks Hunter, Send Hunters',
    cost: {
      science: 200,
    },
    requires: {
      buildings: {
        library: 1,
      },
    },
  },
  animalHusbandry: {
    id: 'animalHusbandry',
    name: 'Animal Husbandry',
    description: 'Domestication and grazing practices that unlock pastures to reduce food upkeep and breed white stags.',
    effectLabel: 'Unlocks Pasture, Stag Pasture',
    cost: {
      science: 300,
    },
    requires: {
      technologies: ['agriculture'],
    },
  },
  mining: {
    id: 'mining',
    name: 'Mining',
    description: 'Shaft timbering and rock-breaking methods that open mineral veins and unlock the Mine.',
    effectLabel: 'Unlocks Mine, Minerals',
    cost: {
      science: 400,
    },
    requires: {
      technologies: ['agriculture'],
    },
  },
  metalWorking: {
    id: 'metalWorking',
    name: 'Metal Working',
    description: 'Furnace masonry and ore-smelting techniques that unlock the Smelter and Iron production.',
    effectLabel: 'Unlocks Smelter, Iron',
    cost: {
      science: 800,
    },
    requires: {
      technologies: ['mining'],
    },
  },
  mathematics: {
    id: 'mathematics',
    name: 'Mathematics',
    description: 'Formal geometry, accounting, and measurement methods that unlock the Academy for deeper research.',
    effectLabel: 'Unlocks Academy',
    cost: {
      science: 1000,
    },
    requires: {
      technologies: ['mining'],
    },
  },
  construction: {
    id: 'construction',
    name: 'Construction',
    description: 'Joinery, framing, and timber-milling techniques that unlock the Log House and Lumber Mill.',
    effectLabel: 'Unlocks Log House, Lumber Mill',
    cost: {
      science: 1300,
    },
    requires: {
      technologies: ['mathematics', 'metalWorking'],
    },
  },
  engineering: {
    id: 'engineering',
    name: 'Engineering',
    description: 'Hydraulics, stone masonry, and channel-building methods that unlock the Aqueduct.',
    effectLabel: 'Unlocks Aqueduct',
    cost: {
      science: 1500,
    },
    requires: {
      technologies: ['construction'],
    },
  },
});

export const EXPEDITIONS = deepFreeze({
  sendHunters: {
    id: 'sendHunters',
    name: 'Send Hunters',
    description: 'Dispatch a hunting party into the wilds to bring back furs, ivory, and rare sightings of white stags.',
    requires: {
      technologies: ['archery'],
    },
    cost: {
      stamina: 100,
    },
    yields: {
      furs: 30,
      ivory: 10,
      whiteStags: 0.05,
    },
  },
});
