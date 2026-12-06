/**
 * Fixed simulation tick rate and declarative game registries.
 * Pure data definitions with zero browser or runtime dependencies.
 */

export const GAME_STATE_VERSION = 2;
export const TICKS_PER_SECOND = 5;
export const TICK_DURATION_MS = 1000 / TICKS_PER_SECOND;
export const SECONDS_PER_GAME_DAY = 2;
export const DAYS_PER_SEASON = 90;
export const TICKS_PER_GAME_DAY = TICKS_PER_SECOND * SECONDS_PER_GAME_DAY;
export const TICKS_PER_SEASON = DAYS_PER_SEASON * TICKS_PER_GAME_DAY;
export const SETTLER_FOOD_UPKEEP_PER_SECOND = 0.6;
export const FOOD_UPKEEP_REDUCTION_SOFT_CAP = 0.75;
export const BASE_MORALE = 1;
export const OVERPOPULATION_FREE_SETTLERS = 5;
export const OVERPOPULATION_MORALE_PENALTY_PER_SETTLER = 0.02;
export const MIN_MORALE = 0.25;
export const MORALE_PENALTY_REDUCTION_SOFT_CAP = 0.75;
export const LUXURY_UPKEEP_REDUCTION_SOFT_CAP = 0.75;
export const COMPENDIUM_SCIENCE_CAP_PER_UNIT = 10;
export const COMPENDIUM_SCIENCE_CAP_MAX_RATIO = 1;
export const BROWNOUT_MIN_EFFICIENCY = 0.25;
export const LAUNCH_COST_REDUCTION_SOFT_CAP = 0.5;
export const LEGACY_POPULATION_THRESHOLD = 5;
export const LEGACY_TECHS_PER_POINT = 3;
export const LEGACY_PER_DEVOTION_TIER = 2;
export const LEGACY_PER_SPACE_MISSION = 15;
export const LEGACY_PROD_BONUS_PER_POINT = 0.005;
export const LEGACY_PROD_LINEAR_CAP = 0.5;
export const LEGACY_PROD_ASYMPTOTIC_EXTRA = 1.5;
export const CHRONO_ANCHOR_CARRY_OVER_SOFT_CAP = 0.25;
export const EPOCH_LEAP_COST_RATIO = 1.15;
export const EPOCH_LEAP_MAX_SCALING_STEPS = 40;

function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }
  return Object.freeze(obj);
}

export const SEASONS = deepFreeze([
  { id: 'spring', name: 'Spring', shortName: 'Spr', foodModifier: 0.5 },
  { id: 'summer', name: 'Summer', shortName: 'Sum', foodModifier: 0.2 },
  { id: 'autumn', name: 'Autumn', shortName: 'Aut', foodModifier: 0 },
  { id: 'winter', name: 'Winter', shortName: 'Win', foodModifier: -0.45 },
]);
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length;
export const TICKS_PER_YEAR = DAYS_PER_YEAR * TICKS_PER_GAME_DAY;

export const WEATHER_STATES = deepFreeze({
  warm: { id: 'warm', name: 'Warm', foodModifier: 0.15 },
  normal: { id: 'normal', name: 'Normal', foodModifier: 0 },
  harsh: { id: 'harsh', name: 'Harsh', foodModifier: -0.15 },
});
export const WEATHER_CYCLE = deepFreeze([
  'normal',
  'warm',
  'normal',
  'normal',
  'warm',
  'normal',
  'harsh',
  'normal',
  'normal',
  'warm',
  'normal',
  'harsh',
]);
export const WEATHER_CYCLE_TICKS = WEATHER_CYCLE.length * TICKS_PER_SEASON;

export const FESTIVAL_DURATION_TICKS = TICKS_PER_YEAR;
export const FESTIVAL_MORALE_BONUS = 0.3;
export const FESTIVAL_COST = deepFreeze({
  food: 1500,
  culture: 200,
  parchment: 10,
});
export const FESTIVAL_FOOD_SAFETY_RESERVE = 200;
export const MIN_MANUAL_CONSECRATE_FAITH = 1;
export const CIVIC_AUTOPLAY_KEYS = deepFreeze(['holdFestival', 'consecrateFaith']);

export const TRADE_LUXURY_AUTO_TARGET = 50;
export const TECH_COST_DISCOUNT_SOFT_CAP = 0.25;
export const EMBASSY_YIELD_BONUS_PER_LEVEL = 0.1;
export const TRADE_SHIP_BASE_YIELD_BONUS = 0.05;
export const STANDING_TIERS = deepFreeze([
  { minEmbassies: 0, name: 'Contact' },
  { minEmbassies: 1, name: 'Cordial' },
  { minEmbassies: 3, name: 'Partner' },
  { minEmbassies: 6, name: 'Allied' },
  { minEmbassies: 10, name: 'Chartered' },
]);

export const CARRY_OVER_EXCLUDED_RESOURCES = deepFreeze(['stamina', 'faith']);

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
  gold: {
    id: 'gold',
    name: 'Gold',
    description: 'Refined precious metal separated from smelted ore for trade posts and high-value works.',
    baseCap: 10,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      upgrades: ['goldOre'],
    },
  },
  coal: {
    id: 'coal',
    name: 'Coal',
    description: 'Dense mineral fuel excavated from deep shafts and coking hearths for steelmaking.',
    baseCap: 60,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      any: [{ upgrades: ['deepMining'] }, { upgrades: ['coalFurnace'] }],
    },
  },
  science: {
    id: 'science',
    name: 'Science',
    description: 'Recorded observations and methods used to unlock new technologies.',
    baseCap: 0,
    initialAmount: 0,
  },
  culture: {
    id: 'culture',
    name: 'Culture',
    description: 'Civic arts, rhetoric, and recorded traditions cultivated in amphitheatres.',
    baseCap: 0,
    initialAmount: 0,
    requires: {
      technologies: ['writing'],
    },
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
  beam: {
    id: 'beam',
    name: 'Beam',
    description: 'Squared structural timbers shaped at a workshop for heavy framing.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  slab: {
    id: 'slab',
    name: 'Slab',
    description: 'Dressed blocks of cut stone prepared for foundations and monuments.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  plate: {
    id: 'plate',
    name: 'Plate',
    description: 'Hammered iron sheets forged for reinforced framing and heavy gear.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  steel: {
    id: 'steel',
    name: 'Steel',
    description: 'Carbon-hardened metal forged from iron and coal for precision tools and heavy frames.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  gear: {
    id: 'gear',
    name: 'Gear',
    description: 'Toothed steel wheels machined for mechanical drives, winches, and reinforced mechanisms.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  scaffold: {
    id: 'scaffold',
    name: 'Scaffold',
    description: 'Interlocking timber trestles assembled from beams for tall construction.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  parchment: {
    id: 'parchment',
    name: 'Parchment',
    description: 'Scraped and cured pelts prepared for durable writing and records.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  manuscript: {
    id: 'manuscript',
    name: 'Manuscript',
    description: 'Bound parchment volumes preserving civic culture and scholarship.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  compendium: {
    id: 'compendium',
    name: 'Compendium',
    description: 'Compiled treatises of natural philosophy that expand settlement science storage.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
    scienceCapBonusPerUnit: COMPENDIUM_SCIENCE_CAP_PER_UNIT,
    capBonus: {
      resource: 'science',
      perUnit: COMPENDIUM_SCIENCE_CAP_PER_UNIT,
      maxRatio: COMPENDIUM_SCIENCE_CAP_MAX_RATIO,
    },
  },
  megalith: {
    id: 'megalith',
    name: 'Megalith',
    description: 'Immense stone blocks bound with timber and iron for monumental works.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  faith: {
    id: 'faith',
    name: 'Faith',
    description: 'Civic conviction gathered by priests and chapels, consecrated into lasting Devotion.',
    baseCap: 100,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['theology'],
    },
  },
  antiquities: {
    id: 'antiquities',
    name: 'Antiquities',
    description: 'Preserved carvings, inscriptions, and ceremonial relics curated in Sanctuary Groves.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    requires: {
      buildings: {
        sanctuaryGrove: 1,
      },
    },
  },
  titanium: {
    id: 'titanium',
    name: 'Titanium',
    description: 'Lightweight, corrosion-resistant metal initially imported by sea and caravan for reinforced hulls and precision tools.',
    baseCap: 25,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['navigation'],
    },
  },
  blueprint: {
    id: 'blueprint',
    name: 'Blueprint',
    description: 'Drafted technical schematics compiled from compendiums or acquired through scholarly and maritime trade.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  spices: {
    id: 'spices',
    name: 'Spices',
    description: 'Aromatic traded spices that enrich settlement fare and lift morale while in stock.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    luxury: true,
    moraleBonus: 0.1,
    upkeepPerSettlerPerSecond: 0.008,
    hiddenWhenEmpty: true,
  },
  silk: {
    id: 'silk',
    name: 'Silk',
    description: 'Fine woven textiles imported along overland caravan routes. Boosts settlement morale while in stock.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    luxury: true,
    moraleBonus: 0.1,
    upkeepPerSettlerPerSecond: 0.006,
    hiddenWhenEmpty: true,
  },
  oil: {
    id: 'oil',
    name: 'Oil',
    description: 'Crude mineral oil pumped from subterranean reservoirs for refining, engines, and industrial calciners.',
    baseCap: 150,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['chemistry'],
    },
  },
  concrete: {
    id: 'concrete',
    name: 'Concrete',
    description: 'Reinforced stone-and-steel aggregate poured for heavy industrial foundations and factories.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  alloy: {
    id: 'alloy',
    name: 'Alloy',
    description: 'High-strength titanium-steel alloy forged for precision machinery, magnetos, and pressurized vessels.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  kerosene: {
    id: 'kerosene',
    name: 'Kerosene',
    description: 'Distilled high-energy hydrocarbon fuel refined from crude oil for combustion drives and deep pumps.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    hiddenWhenEmpty: true,
    crafted: true,
  },
  starchart: {
    id: 'starchart',
    name: 'Star Chart',
    description: 'Recorded celestial bearings and orbital telemetry logged by Observatories and Sky Surveys.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['astronomy'],
    },
  },
  uranium: {
    id: 'uranium',
    name: 'Uranium',
    description: 'Refined fissile heavy metal synthesized in particle Accelerators to fuel Nuclear Reactors.',
    baseCap: 50,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['physics'],
    },
  },
  helion: {
    id: 'helion',
    name: 'Helion',
    description: 'Light fusion-grade helium isotope excavated on the Lunar Surface and refined off-world for deep-space drives.',
    baseCap: 50,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      missions: ['lunarMission'],
    },
  },
  exoticIsotope: {
    id: 'exoticIsotope',
    name: 'Exotic Isotope',
    description: 'Dense superheavy isotope recovered from asteroid belt harvesters and outer-giant skimmers.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      missions: ['redPlanetMission'],
    },
  },
  antimatter: {
    id: 'antimatter',
    name: 'Antimatter',
    description: 'Magnetically suspended antiparticles synthesized from Uranium in Deep Space containment rings.',
    baseCap: 25,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['exoticPhysics'],
      missions: ['outerGiantsMission'],
    },
  },
  chronoCell: {
    id: 'chronoCell',
    name: 'Chrono Cell',
    description: 'Stabilized temporal capacitors forged from Antimatter and Helion to power Epoch Leaps, Chrono-Anchors, and the Deep-Time Archive.',
    baseCap: null,
    initialAmount: 0,
    displayDecimals: 2,
    requires: {
      technologies: ['chronology'],
    },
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
      gold: 10,
      coal: 50,
    },
    requires: {
      technologies: ['agriculture'],
    },
  },
  workshop: {
    id: 'workshop',
    name: 'Workshop',
    description: 'An outfitted craft hall that unlocks tool upgrades, material crafting, and boosts recipe yields.',
    baseCost: {
      wood: 100,
    },
    costRatio: 1.15,
    craftBonus: 0.06,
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
    togglePriority: 40,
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
  warehouse: {
    id: 'warehouse',
    name: 'Warehouse',
    description: 'A beam-and-stone depot that expands industrial storage capacity for raw and smelted goods.',
    baseCost: {
      beam: 15,
      slab: 20,
    },
    costRatio: 1.15,
    storageBonus: {
      wood: 150,
      minerals: 200,
      iron: 25,
      gold: 10,
      coal: 30,
    },
    requires: {
      technologies: ['construction'],
    },
  },
  amphitheatre: {
    id: 'amphitheatre',
    name: 'Amphitheatre',
    description: 'A terraced civic venue that nurtures culture and eases crowding strain in growing settlements.',
    baseCost: {
      wood: 150,
      minerals: 250,
      parchment: 3,
    },
    costRatio: 1.15,
    productionPerSecond: {
      culture: 0.05,
    },
    storageBonus: {
      culture: 100,
    },
    moralePenaltyReduction: 0.05,
    requires: {
      technologies: ['writing'],
    },
  },
  tradepost: {
    id: 'tradepost',
    name: 'Tradepost',
    description: 'A staffed exchange hub that conserves luxury goods and expands settlement gold reserves.',
    baseCost: {
      wood: 250,
      minerals: 300,
      gold: 5,
    },
    costRatio: 1.15,
    storageBonus: {
      gold: 25,
    },
    luxuryUpkeepReduction: 0.04,
    requires: {
      technologies: ['currency'],
    },
  },
  temple: {
    id: 'temple',
    name: 'Temple',
    description: 'A monumental sanctuary that inspires settlement morale and expands civic culture.',
    baseCost: {
      slab: 15,
      plate: 8,
      gold: 10,
      manuscript: 5,
    },
    costRatio: 1.15,
    productionPerSecond: {
      culture: 0.1,
    },
    storageBonus: {
      culture: 200,
    },
    moraleBonus: 0.02,
    requires: {
      technologies: ['philosophy'],
      upgrades: ['goldOre'],
    },
  },
  chapel: {
    id: 'chapel',
    name: 'Chapel',
    domain: 'faith',
    description: 'A quiet stone sanctuary where civic rites cultivate Faith and Culture.',
    baseCost: {
      minerals: 600,
      culture: 150,
      parchment: 15,
      gold: 15,
    },
    costRatio: 1.15,
    productionPerSecond: {
      faith: 0.25,
      culture: 0.08,
    },
    storageBonus: {
      faith: 250,
      culture: 150,
    },
    requires: {
      technologies: ['theology'],
    },
  },
  sanctuaryGrove: {
    id: 'sanctuaryGrove',
    name: 'Sanctuary Grove',
    domain: 'faith',
    description: 'A protected heritage reserve tended around white stags, inspiring civic Culture, Faith, and rare Antiquities.',
    baseCost: {
      whiteStags: 8,
      slab: 25,
      megalith: 2,
      gold: 20,
    },
    costRatio: 1.35,
    productionPerSecond: {
      culture: 0.2,
      faith: 0.12,
      antiquities: 0.002,
    },
    storageBonus: {
      culture: 250,
      faith: 150,
    },
    moraleBonus: 0.03,
    requires: {
      technologies: ['theology'],
      buildings: {
        stagPasture: 1,
      },
    },
  },
  monument: {
    id: 'monument',
    name: 'Monument',
    domain: 'faith',
    description: 'An inscribed megalithic monument housing settlement antiquities and expanding civic inspiration.',
    baseCost: {
      megalith: 5,
      slab: 40,
      scaffold: 10,
      antiquities: 1,
    },
    costRatio: 1.4,
    productionMultiplier: {
      culture: 0.15,
      faith: 0.15,
    },
    storageBonus: {
      culture: 400,
      faith: 300,
    },
    moraleBonus: 0.04,
    requires: {
      technologies: ['theology'],
      buildings: {
        sanctuaryGrove: 1,
      },
    },
  },
  harbor: {
    id: 'harbor',
    name: 'Harbor',
    domain: 'trade',
    description: 'A stone quay and drydock that expands bulk coastal storage, houses Titanium reserves, and berths Trade Ships.',
    baseCost: {
      wood: 400,
      minerals: 400,
      scaffold: 5,
      plate: 15,
    },
    costRatio: 1.15,
    storageBonus: {
      wood: 350,
      minerals: 400,
      iron: 80,
      coal: 60,
      titanium: 50,
    },
    shipCapacity: 3,
    requires: {
      technologies: ['navigation'],
    },
  },
  tradeShip: {
    id: 'tradeShip',
    name: 'Trade Ship',
    domain: 'trade',
    description: 'An ocean-going merchant vessel berthed at your Harbors that expands Harbor cargo capacity and boosts all trade yields.',
    baseCost: {
      scaffold: 8,
      plate: 20,
      gold: 10,
    },
    costRatio: 1.12,
    capacityFrom: {
      building: 'harbor',
      perBuilding: 3,
    },
    harborStorageBonus: 0.05,
    tradeYieldBonus: TRADE_SHIP_BASE_YIELD_BONUS,
    requires: {
      technologies: ['navigation'],
      buildings: {
        harbor: 1,
      },
    },
  },
  quarry: {
    id: 'quarry',
    name: 'Quarry',
    domain: 'industry',
    description: 'Deep-cut open stoneworks that excavate minerals and coal seams while expanding bulk mineral storage.',
    baseCost: {
      slab: 40,
      scaffold: 15,
      steel: 15,
    },
    costRatio: 1.15,
    productionPerSecond: {
      minerals: 0.35,
      coal: 0.06,
    },
    productionMultiplier: {
      minerals: 0.15,
    },
    storageBonus: {
      minerals: 300,
      coal: 80,
    },
    requires: {
      technologies: ['chemistry'],
    },
  },
  mint: {
    id: 'mint',
    name: 'Mint',
    domain: 'industry',
    description: 'A regulated civic mint and exchange workshop that stabilizes luxury Furs and Ivory supplies using Gold and Stamina.',
    baseCost: {
      minerals: 1200,
      plate: 40,
      gold: 25,
    },
    costRatio: 1.18,
    toggleable: true,
    togglePriority: 10,
    autoplayInputCapFraction: 0.5,
    consumptionPerSecond: {
      gold: 0.004,
      stamina: 0.3,
    },
    productionPerSecond: {
      furs: 0.35,
      ivory: 0.12,
    },
    requires: {
      technologies: ['chemistry'],
      buildings: {
        tradepost: 1,
      },
    },
  },
  oilWell: {
    id: 'oilWell',
    name: 'Oil Well',
    domain: 'industry',
    description: 'A timber-and-steel drilling derrick that pumps crude Oil and expands reservoir storage.',
    baseCost: {
      steel: 25,
      gear: 8,
      scaffold: 10,
    },
    costRatio: 1.15,
    productionPerSecond: {
      oil: 0.08,
    },
    storageBonus: {
      oil: 150,
    },
    requires: {
      technologies: ['chemistry'],
    },
  },
  steamworks: {
    id: 'steamworks',
    name: 'Steamworks',
    domain: 'industry',
    description: 'Coal-fired steam boilers and line-shafts that supply grid power and lift settlement-wide production.',
    baseCost: {
      steel: 35,
      gear: 12,
      blueprint: 3,
    },
    costRatio: 1.2,
    toggleable: true,
    togglePriority: 30,
    autoplayInputCapFraction: 0.75,
    consumptionPerSecond: {
      coal: 0.08,
    },
    energyProduction: 2,
    globalProductionBonus: 0.02,
    requires: {
      technologies: ['electricity'],
    },
  },
  calciner: {
    id: 'calciner',
    name: 'Calciner',
    domain: 'industry',
    description: 'An oil-fired rotary furnace on the power grid that continuously refines Minerals into Iron and Titanium.',
    baseCost: {
      steel: 45,
      titanium: 15,
      blueprint: 5,
      oil: 50,
    },
    costRatio: 1.18,
    toggleable: true,
    togglePriority: 20,
    autoplayInputCapFraction: 0.6,
    energyConsumption: 1,
    consumptionPerSecond: {
      minerals: 0.8,
      oil: 0.04,
    },
    productionPerSecond: {
      iron: 0.15,
      titanium: 0.015,
    },
    requires: {
      technologies: ['metallurgy'],
      buildings: {
        oilWell: 1,
      },
    },
  },
  magneto: {
    id: 'magneto',
    name: 'Magneto',
    domain: 'industry',
    description: 'An oil-driven electromagnetic dynamo generating high grid power and amplifying settlement production.',
    baseCost: {
      alloy: 10,
      gear: 20,
      blueprint: 8,
    },
    costRatio: 1.2,
    toggleable: true,
    togglePriority: 25,
    autoplayInputCapFraction: 0.65,
    consumptionPerSecond: {
      oil: 0.05,
    },
    energyProduction: 5,
    globalProductionBonus: 0.05,
    requires: {
      technologies: ['electricity', 'metallurgy'],
      buildings: {
        oilWell: 1,
      },
    },
  },
  factory: {
    id: 'factory',
    name: 'Factory',
    domain: 'industry',
    description: 'A mechanized, grid-powered manufacturing plant that greatly boosts crafting output and applied research.',
    baseCost: {
      concrete: 20,
      alloy: 12,
      blueprint: 10,
    },
    costRatio: 1.2,
    energyConsumption: 2,
    craftBonus: 0.15,
    productionMultiplier: {
      science: 0.05,
    },
    requires: {
      technologies: ['industrialization'],
    },
  },
  biolab: {
    id: 'biolab',
    name: 'Biolab',
    domain: 'industry',
    description: 'A powered agricultural and chemical laboratory synthesizing biofuels, boosting crop yields, and expanding science storage.',
    baseCost: {
      concrete: 15,
      slab: 50,
      blueprint: 8,
      science: 3000,
    },
    costRatio: 1.18,
    energyConsumption: 1,
    productionPerSecond: {
      oil: 0.04,
    },
    productionMultiplier: {
      food: 0.1,
    },
    storageBonus: {
      science: 300,
    },
    requires: {
      technologies: ['combustion'],
    },
  },
  observatory: {
    id: 'observatory',
    name: 'Observatory',
    description: 'A domed astronomical tower that maps stellar bearings into Star Charts and greatly expands scientific capacity.',
    baseCost: {
      scaffold: 30,
      slab: 40,
      iron: 250,
      blueprint: 6,
    },
    costRatio: 1.18,
    productionPerSecond: {
      starchart: 0.05,
    },
    storageBonus: {
      science: 1000,
    },
    productionMultiplier: {
      science: 0.25,
    },
    requires: {
      technologies: ['astronomy'],
    },
  },
  vault: {
    id: 'vault',
    name: 'Vault',
    description: 'A reinforced alloy-and-stone treasury vault expanding bulk capacity for Gold, Titanium, Oil, Uranium, and industrial reserves.',
    baseCost: {
      slab: 60,
      steel: 35,
      gold: 50,
      blueprint: 6,
    },
    costRatio: 1.2,
    storageBonus: {
      wood: 600,
      minerals: 800,
      iron: 200,
      coal: 150,
      gold: 100,
      titanium: 150,
      oil: 250,
      uranium: 50,
    },
    requires: {
      technologies: ['acoustics'],
    },
  },
  accelerator: {
    id: 'accelerator',
    name: 'Accelerator',
    domain: 'industry',
    description: 'A high-energy electromagnetic particle ring drawing grid power to synthesize Uranium from Titanium and expand scientific storage.',
    baseCost: {
      titanium: 60,
      concrete: 25,
      alloy: 15,
      blueprint: 12,
    },
    costRatio: 1.2,
    toggleable: true,
    togglePriority: 18,
    autoplayInputCapFraction: 0.65,
    energyConsumption: 2,
    consumptionPerSecond: {
      titanium: 0.02,
    },
    productionPerSecond: {
      uranium: 0.015,
    },
    storageBonus: {
      science: 2500,
      uranium: 25,
    },
    requires: {
      technologies: ['physics'],
      buildings: {
        calciner: 1,
      },
    },
  },
  reactor: {
    id: 'reactor',
    name: 'Nuclear Reactor',
    domain: 'industry',
    description: 'A pressurized nuclear fission plant burning Uranium for high-output grid power, fissile containment, and settlement-wide production amplification.',
    baseCost: {
      titanium: 100,
      concrete: 35,
      alloy: 25,
      blueprint: 15,
    },
    costRatio: 1.22,
    toggleable: true,
    togglePriority: 15,
    autoplayInputCapFraction: 0.75,
    consumptionPerSecond: {
      uranium: 0.008,
    },
    energyProduction: 12,
    globalProductionBonus: 0.1,
    storageBonus: {
      uranium: 50,
    },
    requires: {
      technologies: ['nuclearFission'],
    },
  },
  spaceport: {
    id: 'spaceport',
    name: 'Spaceport',
    domain: 'space',
    zone: 'ground',
    description: 'A reinforced orbital launchpad and fuel gantry that reduces Kerosene and Star Chart launch costs across missions and off-world construction.',
    baseCost: {
      concrete: 40,
      alloy: 25,
      kerosene: 15,
      titanium: 120,
    },
    costRatio: 1.35,
    launchCostReduction: 0.05,
    storageBonus: {
      oil: 250,
      science: 4000,
      titanium: 100,
    },
    requires: {
      technologies: ['rocketry'],
    },
  },
  satellite: {
    id: 'satellite',
    name: 'Satellite',
    domain: 'space',
    zone: 'lowOrbit',
    description: 'An automated orbital telemetry platform logging Star Charts and scientific observations from Low Orbit.',
    baseCost: {
      alloy: 15,
      kerosene: 8,
      starchart: 40,
      titanium: 80,
    },
    costRatio: 1.28,
    energyConsumption: 1,
    productionPerSecond: {
      starchart: 0.12,
      science: 2.5,
    },
    productionMultiplier: {
      science: 0.08,
    },
    storageBonus: {
      science: 1500,
    },
    requires: {
      missions: ['lowOrbitMission'],
    },
  },
  orbitalStation: {
    id: 'orbitalStation',
    name: 'Orbital Station',
    domain: 'space',
    zone: 'lowOrbit',
    description: 'A pressurized zero-gravity research habitat housing additional settlers and expanding scientific capacity.',
    baseCost: {
      alloy: 35,
      concrete: 30,
      kerosene: 20,
      starchart: 90,
      titanium: 140,
    },
    costRatio: 1.35,
    housing: 2,
    energyConsumption: 2,
    productionMultiplier: {
      science: 0.12,
    },
    storageBonus: {
      science: 3500,
      stamina: 100,
    },
    requires: {
      missions: ['lowOrbitMission'],
    },
  },
  lunarOutpost: {
    id: 'lunarOutpost',
    name: 'Lunar Outpost',
    domain: 'space',
    zone: 'lunarSurface',
    description: 'A regolith mining base on the Lunar Surface extracting Helion fusion fuel.',
    baseCost: {
      alloy: 45,
      concrete: 40,
      kerosene: 30,
      starchart: 120,
      uranium: 35,
    },
    costRatio: 1.32,
    energyConsumption: 2,
    productionPerSecond: {
      helion: 0.05,
    },
    storageBonus: {
      helion: 25,
    },
    requires: {
      missions: ['lunarMission'],
    },
  },
  cryoStorage: {
    id: 'cryoStorage',
    name: 'Cryo Storage',
    domain: 'space',
    zone: 'lunarSurface',
    description: 'Deep-freeze lunar containment vaults that globally amplify all finite storage capacities across the civilization.',
    baseCost: {
      alloy: 40,
      concrete: 50,
      kerosene: 25,
      helion: 20,
      titanium: 150,
    },
    costRatio: 1.55,
    globalStorageBonus: 0.05,
    storageBonus: {
      helion: 50,
      titanium: 200,
      oil: 300,
      uranium: 50,
    },
    requires: {
      missions: ['lunarMission'],
    },
  },
  dustExtractor: {
    id: 'dustExtractor',
    name: 'Dust Extractor',
    domain: 'space',
    zone: 'redPlanetBelt',
    description: 'Autonomous surface dredges harvesting iron-rich regolith, minerals, and titanium on the Red Planet.',
    baseCost: {
      alloy: 50,
      concrete: 45,
      kerosene: 35,
      helion: 25,
      iron: 500,
    },
    costRatio: 1.32,
    energyConsumption: 2,
    productionPerSecond: {
      minerals: 1.5,
      iron: 0.4,
      titanium: 0.06,
    },
    storageBonus: {
      minerals: 1500,
      iron: 400,
      titanium: 250,
    },
    requires: {
      missions: ['redPlanetMission'],
    },
  },
  beltHarvester: {
    id: 'beltHarvester',
    name: 'Belt Harvester',
    domain: 'space',
    zone: 'redPlanetBelt',
    description: 'Tethered asteroid-mining rigs extracting Exotic Isotopes, Titanium, and carbonaceous Coal from the Belt.',
    baseCost: {
      alloy: 65,
      kerosene: 45,
      starchart: 160,
      helion: 35,
      titanium: 220,
    },
    costRatio: 1.35,
    energyConsumption: 3,
    productionPerSecond: {
      exoticIsotope: 0.03,
      titanium: 0.08,
      coal: 0.25,
    },
    storageBonus: {
      titanium: 300,
      coal: 300,
    },
    requires: {
      missions: ['redPlanetMission'],
    },
  },
  orbitalRefinery: {
    id: 'orbitalRefinery',
    name: 'Orbital Refinery',
    domain: 'space',
    zone: 'redPlanetBelt',
    description: 'A toggleable microgravity processing plant cracking Oil and Titanium into Helion, Alloy, and Kerosene.',
    baseCost: {
      alloy: 75,
      concrete: 50,
      kerosene: 50,
      helion: 40,
      oil: 400,
    },
    costRatio: 1.35,
    toggleable: true,
    togglePriority: 12,
    autoplayInputCapFraction: 0.55,
    energyConsumption: 2,
    consumptionPerSecond: {
      oil: 0.1,
      titanium: 0.03,
    },
    productionPerSecond: {
      helion: 0.06,
      alloy: 0.02,
      kerosene: 0.015,
    },
    storageBonus: {
      helion: 40,
      oil: 250,
    },
    requires: {
      missions: ['redPlanetMission'],
    },
  },
  gasSkimmer: {
    id: 'gasSkimmer',
    name: 'Gas Skimmer',
    domain: 'space',
    zone: 'deepSpace',
    description: 'High-atmosphere scoops diving into outer gas giants for hydrocarbons, Helion, and Exotic Isotopes.',
    baseCost: {
      alloy: 80,
      kerosene: 60,
      starchart: 220,
      helion: 45,
      exoticIsotope: 15,
      oil: 500,
    },
    costRatio: 1.35,
    energyConsumption: 3,
    productionPerSecond: {
      oil: 0.45,
      helion: 0.08,
      exoticIsotope: 0.025,
    },
    storageBonus: {
      oil: 600,
      helion: 50,
    },
    requires: {
      missions: ['outerGiantsMission'],
    },
  },
  solarArray: {
    id: 'solarArray',
    name: 'Solar Array',
    domain: 'space',
    zone: 'deepSpace',
    description: 'Beamed microwave collectors beaming continuous clean orbital wattage and lifting settlement-wide output.',
    baseCost: {
      alloy: 70,
      concrete: 40,
      kerosene: 45,
      starchart: 180,
      titanium: 260,
    },
    costRatio: 1.35,
    energyProduction: 18,
    globalProductionBonus: 0.06,
    requires: {
      missions: ['outerGiantsMission'],
    },
  },
  antimatterContainment: {
    id: 'antimatterContainment',
    name: 'Antimatter Containment',
    domain: 'space',
    zone: 'deepSpace',
    description: 'A toggleable deep-space magnetic trap synthesizing Antimatter from Uranium and expanding scientific storage.',
    baseCost: {
      alloy: 110,
      concrete: 80,
      helion: 70,
      exoticIsotope: 35,
      uranium: 90,
    },
    costRatio: 1.4,
    toggleable: true,
    togglePriority: 11,
    autoplayInputCapFraction: 0.5,
    energyConsumption: 5,
    consumptionPerSecond: {
      uranium: 0.01,
    },
    productionPerSecond: {
      antimatter: 0.015,
    },
    storageBonus: {
      antimatter: 25,
      science: 4000,
    },
    requires: {
      technologies: ['exoticPhysics'],
      missions: ['outerGiantsMission'],
    },
  },
  deepSpaceBeacon: {
    id: 'deepSpaceBeacon',
    name: 'Deep-Space Beacon',
    domain: 'space',
    zone: 'deepSpace',
    description: 'An antimatter-calibrated long-baseline interferometer generating Star Charts, Science, and global coordination bonuses.',
    baseCost: {
      alloy: 140,
      helion: 90,
      exoticIsotope: 50,
      antimatter: 20,
      starchart: 350,
    },
    costRatio: 1.45,
    energyConsumption: 6,
    productionPerSecond: {
      starchart: 0.35,
      science: 8,
    },
    globalProductionBonus: 0.12,
    storageBonus: {
      science: 8000,
      antimatter: 15,
    },
    requires: {
      technologies: ['exoticPhysics'],
      missions: ['outerGiantsMission'],
    },
  },
  chronoForge: {
    id: 'chronoForge',
    name: 'Chrono-Forge',
    domain: 'chronology',
    description: 'A toggleable temporal accelerator forging Chrono Cells from Antimatter and Helion while expanding scientific and containment caps.',
    baseCost: {
      alloy: 160,
      helion: 120,
      exoticIsotope: 75,
      antimatter: 35,
      starchart: 450,
    },
    costRatio: 1.42,
    toggleable: true,
    togglePriority: 9,
    autoplayInputCapFraction: 0.5,
    energyConsumption: 8,
    consumptionPerSecond: {
      antimatter: 0.015,
      helion: 0.15,
    },
    productionPerSecond: {
      chronoCell: 0.01,
    },
    storageBonus: {
      antimatter: 20,
      science: 12000,
    },
    requires: {
      technologies: ['chronology'],
    },
  },
  chronoAnchor: {
    id: 'chronoAnchor',
    name: 'Chrono-Anchor',
    domain: 'chronology',
    description: 'Temporal stabilizer preserving a soft-capped fraction of stockpiled and crafted resources across Timeline Resets while boosting global output.',
    baseCost: {
      alloy: 180,
      concrete: 120,
      antimatter: 50,
      chronoCell: 12,
      exoticIsotope: 90,
    },
    costRatio: 1.48,
    energyConsumption: 6,
    resetCarryOverFraction: 0.02,
    globalProductionBonus: 0.05,
    storageBonus: {
      science: 10000,
      antimatter: 15,
      helion: 60,
    },
    requires: {
      technologies: ['temporalAnchoring'],
    },
  },
  deepTimeArchive: {
    id: 'deepTimeArchive',
    name: 'Deep-Time Archive',
    domain: 'chronology',
    description: 'A monumental cryogenic repository converting Megaliths, Compendiums, Antimatter, and Chrono Cells into enduring production, craft, and global storage multipliers.',
    baseCost: {
      antimatter: 60,
      megalith: 40,
      compendium: 1000,
      chronoCell: 20,
    },
    costRatio: 1.45,
    energyConsumption: 8,
    globalProductionBonus: 0.15,
    craftBonus: 0.15,
    globalStorageBonus: 0.08,
    storageBonus: {
      antimatter: 40,
      science: 25000,
    },
    productionPerSecond: {
      science: 25,
      culture: 5,
      faith: 2,
    },
    requires: {
      technologies: ['deepTimeEngineering'],
    },
  },
  chronicleVault: {
    id: 'chronicleVault',
    name: 'Chronicle Vault',
    domain: 'chronology',
    description: 'An unpowered deep-time granite sanctum storing civilization records for compounding global output, scholarship, culture, faith, and morale.',
    baseCost: {
      megalith: 80,
      compendium: 4000,
      chronoCell: 25,
      exoticIsotope: 150,
    },
    costRatio: 1.45,
    globalProductionBonus: 0.1,
    productionMultiplier: {
      science: 0.05,
      culture: 0.05,
      faith: 0.05,
    },
    moraleBonus: 0.02,
    requires: {
      technologies: ['deepTimeEngineering'],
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
  craftBeam: {
    id: 'craftBeam',
    name: 'Wooden Beam',
    description: 'Saw and square bulk timber into structural beams.',
    requires: {
      buildings: {
        workshop: 1,
      },
    },
    inputs: {
      wood: 100,
    },
    outputs: {
      beam: 1,
    },
  },
  craftSlab: {
    id: 'craftSlab',
    name: 'Stone Slab',
    description: 'Dress quarried minerals into flat masonry slabs.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['mining'],
    },
    inputs: {
      minerals: 150,
    },
    outputs: {
      slab: 1,
    },
  },
  craftPlate: {
    id: 'craftPlate',
    name: 'Metal Plate',
    description: 'Forge smelted iron ingots into heavy metal plates.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metalWorking'],
    },
    inputs: {
      iron: 50,
    },
    outputs: {
      plate: 1,
    },
  },
  craftSteel: {
    id: 'craftSteel',
    name: 'Steel',
    description: 'Smelt iron ingots with coal to forge hardened steel bars.',
    autoplayPriority: 1,
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['engineering'],
      any: [{ upgrades: ['deepMining'] }, { upgrades: ['coalFurnace'] }],
    },
    inputs: {
      iron: 60,
      coal: 60,
    },
    outputs: {
      steel: 1,
    },
  },
  craftGear: {
    id: 'craftGear',
    name: 'Gear',
    description: 'Cut and file steel stock into interlocking mechanical gears.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['machinery'],
    },
    inputs: {
      steel: 10,
    },
    outputs: {
      gear: 1,
    },
  },
  craftScaffold: {
    id: 'craftScaffold',
    name: 'Scaffold',
    description: 'Join wooden beams into sturdy modular scaffolding.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['construction'],
    },
    inputs: {
      beam: 25,
    },
    outputs: {
      scaffold: 1,
    },
  },
  craftParchment: {
    id: 'craftParchment',
    name: 'Parchment',
    description: 'Treat and stretch cured furs into smooth writing parchment.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['writing'],
    },
    inputs: {
      furs: 100,
    },
    outputs: {
      parchment: 1,
    },
  },
  craftManuscript: {
    id: 'craftManuscript',
    name: 'Manuscript',
    description: 'Inscribe cultural works onto bound parchment sheets.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['writing'],
    },
    inputs: {
      parchment: 10,
      culture: 100,
    },
    outputs: {
      manuscript: 1,
    },
  },
  craftCompendium: {
    id: 'craftCompendium',
    name: 'Compendium',
    description: 'Compile bound manuscripts and recorded research into an authoritative compendium.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['philosophy'],
    },
    inputs: {
      manuscript: 10,
      science: 1000,
    },
    outputs: {
      compendium: 1,
    },
  },
  craftMegalith: {
    id: 'craftMegalith',
    name: 'Megalith',
    description: 'Bind massive stone slabs with beams and iron plates for grand monuments.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['engineering'],
    },
    inputs: {
      slab: 25,
      beam: 15,
      plate: 5,
    },
    outputs: {
      megalith: 1,
    },
  },
  craftBlueprint: {
    id: 'craftBlueprint',
    name: 'Blueprint',
    description: 'Draft detailed engineering schematics from compiled compendiums and science.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['navigation'],
    },
    inputs: {
      compendium: 10,
      science: 2500,
    },
    outputs: {
      blueprint: 1,
    },
  },
  craftAlloy: {
    id: 'craftAlloy',
    name: 'Alloy',
    description: 'Smelt steel with titanium into resilient, lightweight industrial alloy.',
    autoplayPriority: 1,
    demandDriven: true,
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metallurgy'],
    },
    inputs: {
      steel: 15,
      titanium: 10,
    },
    outputs: {
      alloy: 1,
    },
  },
  craftConcrete: {
    id: 'craftConcrete',
    name: 'Concrete',
    description: 'Mix dressed stone slabs with steel reinforcement into cast industrial concrete.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['industrialization'],
    },
    inputs: {
      slab: 20,
      steel: 5,
    },
    outputs: {
      concrete: 1,
    },
  },
  craftKerosene: {
    id: 'craftKerosene',
    name: 'Kerosene',
    description: 'Fractionally distill crude oil into high-energy kerosene fuel.',
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['combustion'],
    },
    inputs: {
      oil: 150,
    },
    outputs: {
      kerosene: 1,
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
  priest: {
    id: 'priest',
    name: 'Priest',
    description: 'Leads civic ceremonies and counsels settlers to generate Faith.',
    requires: {
      technologies: ['theology'],
    },
    productionPerSecond: {
      faith: 0.15,
    },
  },
  geologist: {
    id: 'geologist',
    name: 'Geologist',
    description: 'Surveys deep strata to extract rich coal seams and trace gold.',
    requires: {
      technologies: ['chemistry'],
    },
    productionPerSecond: {
      coal: 0.15,
      gold: 0.015,
    },
  },
  engineer: {
    id: 'engineer',
    name: 'Engineer',
    description: 'Precision machinist and systems specialist accelerating crafting yields while assembling gears, alloys, and applied research.',
    requires: {
      technologies: ['robotics'],
    },
    craftBonusPerWorker: 0.04,
    productionPerSecond: {
      science: 0.5,
      gear: 0.01,
      alloy: 0.004,
    },
  },
});

export const TECHNOLOGIES = deepFreeze({
  agriculture: {
    id: 'agriculture',
    name: 'Agriculture',
    description: 'Systematic planting, irrigation, and bulk storage techniques that unlock the Farmer job, Barn, and Workshop.',
    effectLabel: 'Unlocks Farmer, Barn, Workshop',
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
    description: 'Joinery, framing, and timber-milling techniques that unlock the Log House, Lumber Mill, and Warehouse.',
    effectLabel: 'Unlocks Log House, Lumber Mill, Warehouse',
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
    description: 'Hydraulics, deep shafting, and masonry methods that unlock the Aqueduct, Coal upgrades, and Steel crafting.',
    effectLabel: 'Unlocks Aqueduct, Deep Mining, Coal Furnace, Steel',
    cost: {
      science: 1500,
    },
    requires: {
      technologies: ['construction'],
    },
  },
  machinery: {
    id: 'machinery',
    name: 'Machinery',
    description: 'Geared mechanisms, steelworking, and mechanical assemblies that unlock Gear crafting and advanced steel upgrades.',
    effectLabel: 'Unlocks Gear, Crossbow, Steel Axe, Steel Armor, Reinforced Warehouses, Ironwood Huts',
    cost: {
      science: 2000,
      steel: 5,
    },
    requires: {
      technologies: ['engineering'],
    },
  },
  writing: {
    id: 'writing',
    name: 'Writing',
    description: 'Standardized script and record-keeping that unlock Culture, Amphitheatre, Parchment, and Manuscript crafting.',
    effectLabel: 'Unlocks Amphitheatre, Culture, Parchment, Manuscript',
    cost: {
      science: 1200,
    },
    requires: {
      technologies: ['mathematics'],
    },
  },
  currency: {
    id: 'currency',
    name: 'Currency',
    description: 'Assayed coinage and exchange ledgers that unlock the Tradepost.',
    effectLabel: 'Unlocks Tradepost',
    cost: {
      science: 1400,
      manuscript: 2,
    },
    requires: {
      technologies: ['writing'],
      upgrades: ['goldOre'],
    },
  },
  philosophy: {
    id: 'philosophy',
    name: 'Philosophy',
    description: 'Structured inquiry and civic ethics that unlock Compendium crafting and grand Temples.',
    effectLabel: 'Unlocks Compendium, Temple',
    cost: {
      science: 1600,
      manuscript: 10,
    },
    requires: {
      technologies: ['writing'],
    },
  },
  calendar: {
    id: 'calendar',
    name: 'Calendar',
    description: 'Solar and lunar almanacs that track active seasonal harvests and recurring weather cycles.',
    effectLabel: 'Activates seasonal Food cycles & weather',
    cost: {
      science: 350,
    },
    requires: {
      technologies: ['agriculture'],
    },
  },
  drama: {
    id: 'drama',
    name: 'Drama',
    description: 'Staged civic performances and public recitals that unlock settlement Festivals.',
    effectLabel: 'Unlocks Hold Festival',
    cost: {
      science: 1500,
      culture: 150,
      parchment: 15,
    },
    requires: {
      technologies: ['writing', 'calendar'],
    },
  },
  theology: {
    id: 'theology',
    name: 'Theology',
    description: 'Formal civic rites and moral philosophy that unlock the Priest job, Faith, Devotion, and Doctrinal Tenets.',
    effectLabel: 'Unlocks Priest, Faith, Chapel, Devotion & Tenets',
    cost: {
      science: 2200,
      culture: 400,
      manuscript: 15,
    },
    requires: {
      technologies: ['philosophy'],
    },
  },
  civilService: {
    id: 'civilService',
    name: 'Civil Service',
    description: 'Standardized ministries, diplomatic envoys, and trade charters that organize civic administration and expand diplomacy.',
    effectLabel: 'Unlocks Merchant Guilds, Caravan Confederacy & Scholar-Republic envoys',
    cost: {
      science: 2000,
      culture: 300,
      parchment: 20,
    },
    requires: {
      technologies: ['currency', 'philosophy'],
    },
  },
  navigation: {
    id: 'navigation',
    name: 'Navigation',
    description: 'Compass bearings, sternpost rudders, and open-water seamanship that unlock Harbors, Trade Ships, Titanium, Blueprints, and the Maritime League.',
    effectLabel: 'Unlocks Harbor, Trade Ship, Titanium, Blueprint, Maritime League',
    cost: {
      science: 3000,
      culture: 350,
      manuscript: 20,
    },
    requires: {
      technologies: ['engineering', 'currency'],
    },
  },
  cartography: {
    id: 'cartography',
    name: 'Cartography',
    description: 'Accurate sea charts and overland route surveys that boost all trade yields and unlock maritime and titanium upgrades.',
    effectLabel: '+20% Trade yields · Unlocks Cargo Holds, Titanium Tools, Alloyed Axes',
    cost: {
      science: 4500,
      blueprint: 5,
      gold: 40,
    },
    tradeYieldBonus: 0.2,
    requires: {
      technologies: ['navigation', 'civilService'],
    },
  },
  chemistry: {
    id: 'chemistry',
    name: 'Chemistry',
    description: 'Quantitative assaying, distillation, and geological prospecting that unlock Oil, Geologists, Quarries, Mints, and Oil Wells.',
    effectLabel: 'Unlocks Oil, Geologist, Quarry, Mint, Oil Well',
    cost: {
      science: 5000,
      blueprint: 5,
      coal: 60,
    },
    requires: {
      technologies: ['cartography', 'machinery'],
    },
  },
  electricity: {
    id: 'electricity',
    name: 'Electricity',
    description: 'Controlled current, copper windings, and steam generation that establish the settlement Power Grid and unlock Steamworks.',
    effectLabel: 'Unlocks Power Grid, Steamworks',
    cost: {
      science: 6500,
      blueprint: 8,
      steel: 30,
      gear: 10,
    },
    requires: {
      technologies: ['chemistry'],
    },
  },
  metallurgy: {
    id: 'metallurgy',
    name: 'Metallurgy',
    description: 'High-temperature smelting, alloy chemistry, and rotary furnaces that unlock Calciners, Alloy crafting, Magnetos, and heavy metallurgical upgrades.',
    effectLabel: 'Unlocks Calciner, Alloy, Magneto, Rotary Kilns, Bessemer Process, Pneumatic Drills',
    cost: {
      science: 7500,
      blueprint: 10,
      titanium: 30,
      coal: 80,
    },
    requires: {
      technologies: ['chemistry'],
    },
  },
  industrialization: {
    id: 'industrialization',
    name: 'Industrialization',
    description: 'Standardized machine tooling, reinforced concrete, and grid-powered assembly lines that unlock Concrete, Factories, and Concrete Foundations.',
    effectLabel: 'Unlocks Concrete, Factory, Concrete Foundations',
    cost: {
      science: 9000,
      blueprint: 12,
      alloy: 5,
      oil: 100,
    },
    requires: {
      technologies: ['electricity', 'metallurgy'],
    },
  },
  combustion: {
    id: 'combustion',
    name: 'Combustion',
    description: 'Refined hydrocarbon fuels and internal-combustion engines that unlock Kerosene, Biolabs, and Pumpjacks.',
    effectLabel: 'Unlocks Kerosene, Biolab, Pumpjack',
    cost: {
      science: 11000,
      blueprint: 15,
      concrete: 8,
      oil: 200,
    },
    requires: {
      technologies: ['industrialization'],
    },
  },
  astronomy: {
    id: 'astronomy',
    name: 'Astronomy',
    description: 'Telescopic optics and celestial navigation charts that unlock Observatories, Star Charts, and Sky Surveys.',
    effectLabel: 'Unlocks Star Chart, Observatory, Sky Survey',
    cost: {
      science: 7000,
      blueprint: 10,
      titanium: 35,
    },
    requires: {
      technologies: ['electricity'],
    },
  },
  acoustics: {
    id: 'acoustics',
    name: 'Acoustics',
    description: 'Resonant civic architecture and harmonic masonry that amplify Culture and Faith while unlocking reinforced Vaults.',
    effectLabel: '+15% Culture & Faith · Unlocks Vault',
    cost: {
      science: 8500,
      culture: 1000,
      blueprint: 10,
      alloy: 6,
    },
    productionMultiplier: {
      culture: 0.15,
      faith: 0.15,
    },
    requires: {
      technologies: ['electricity', 'theology'],
    },
  },
  physics: {
    id: 'physics',
    name: 'Physics',
    description: 'Electromagnetism, mechanics, and atomic theory that unlock Uranium synthesis, Accelerators, and Lunar Telemetry.',
    effectLabel: 'Unlocks Uranium, Accelerator, Lunar Telemetry',
    cost: {
      science: 14000,
      blueprint: 18,
      starchart: 25,
      alloy: 12,
    },
    requires: {
      technologies: ['astronomy', 'acoustics', 'industrialization'],
    },
  },
  nuclearFission: {
    id: 'nuclearFission',
    name: 'Nuclear Fission',
    description: 'Controlled fissile chain reactions that unlock high-output Nuclear Reactors and Thorium Enrichment.',
    effectLabel: 'Unlocks Nuclear Reactor, Thorium Enrichment',
    cost: {
      science: 20000,
      blueprint: 24,
      titanium: 100,
      uranium: 25,
    },
    requires: {
      technologies: ['physics', 'combustion'],
    },
  },
  particlePhysics: {
    id: 'particlePhysics',
    name: 'Particle Physics',
    description: 'High-energy beam collisions and synchrotron containment that expand scientific output and unlock Synchrotron Coils.',
    effectLabel: '+20% Science · Unlocks Synchrotron Coils',
    cost: {
      science: 28000,
      blueprint: 32,
      starchart: 60,
      uranium: 45,
    },
    productionMultiplier: {
      science: 0.2,
    },
    requires: {
      technologies: ['nuclearFission'],
    },
  },
  robotics: {
    id: 'robotics',
    name: 'Robotics',
    description: 'Precision actuators and automated assembly lines that unlock Engineers, Automated Assembly, and Reinforced Vaults.',
    effectLabel: 'Unlocks Engineer, Automated Assembly, Reinforced Vaults',
    cost: {
      science: 24000,
      blueprint: 28,
      alloy: 20,
      kerosene: 10,
    },
    requires: {
      technologies: ['nuclearFission', 'combustion'],
    },
  },
  rocketry: {
    id: 'rocketry',
    name: 'Rocketry',
    description: 'Multi-stage liquid-propellant boosters and guidance telemetry that unlock Spaceports and Orbital Survey.',
    effectLabel: 'Unlocks Spaceport, Orbital Survey',
    cost: {
      science: 34000,
      blueprint: 35,
      alloy: 30,
      kerosene: 25,
      starchart: 90,
    },
    requires: {
      technologies: ['robotics', 'particlePhysics'],
    },
  },
  orbitalEngineering: {
    id: 'orbitalEngineering',
    name: 'Orbital Engineering',
    description: 'Zero-gravity structural fabrication and life-support loops that boost Science and unlock Lunar Landing.',
    effectLabel: '+15% Science · Unlocks Lunar Landing, Orbital Assembly',
    cost: {
      science: 46000,
      blueprint: 45,
      alloy: 45,
      kerosene: 40,
      starchart: 160,
    },
    productionMultiplier: {
      science: 0.15,
    },
    requires: {
      technologies: ['rocketry'],
      missions: ['lowOrbitMission'],
    },
  },
  deepSpacePropulsion: {
    id: 'deepSpacePropulsion',
    name: 'Deep-Space Propulsion',
    description: 'Helion-fueled plasma drives for sustained interplanetary transit to the Red Planet, Belt, and Outer Giants.',
    effectLabel: 'Unlocks Red Planet & Belt Expedition, Outer Giants Survey',
    cost: {
      science: 65000,
      blueprint: 60,
      alloy: 60,
      kerosene: 60,
      helion: 45,
      starchart: 260,
    },
    requires: {
      technologies: ['orbitalEngineering'],
      missions: ['lunarMission'],
    },
  },
  exoticPhysics: {
    id: 'exoticPhysics',
    name: 'Exotic Physics',
    description: 'High-energy field synthesis and relativistic containment unlocking Antimatter and Deep-Space Beacons.',
    effectLabel: '+25% Science · Unlocks Antimatter, Antimatter Containment, Deep-Space Beacon, Magnetic Bottles',
    cost: {
      science: 95000,
      blueprint: 80,
      helion: 90,
      exoticIsotope: 40,
      uranium: 80,
      starchart: 400,
    },
    productionMultiplier: {
      science: 0.25,
    },
    requires: {
      technologies: ['deepSpacePropulsion'],
      missions: ['outerGiantsMission'],
    },
  },
  chronology: {
    id: 'chronology',
    name: 'Chronology',
    description: 'Relativistic temporal engineering and phase stabilization that unlock Chrono Cells, Chrono-Forges, and Era IX.',
    effectLabel: '+25% Science · Unlocks Chrono Cell, Chrono-Forge, Temporal Calibration',
    cost: {
      science: 140000,
      blueprint: 110,
      antimatter: 40,
      exoticIsotope: 80,
      starchart: 650,
    },
    productionMultiplier: {
      science: 0.25,
    },
    requires: {
      technologies: ['exoticPhysics'],
      missions: ['outerGiantsMission'],
      buildings: {
        deepSpaceBeacon: 1,
      },
    },
  },
  temporalAnchoring: {
    id: 'temporalAnchoring',
    name: 'Temporal Anchoring',
    description: 'Phase-locked boundary fields that enable Chrono-Anchors and controlled Epoch Leaps across time.',
    effectLabel: 'Unlocks Chrono-Anchor, Seasonal Leap, Epochal Year, Resonance Coils',
    cost: {
      science: 210000,
      blueprint: 140,
      antimatter: 80,
      chronoCell: 15,
      helion: 180,
    },
    requires: {
      technologies: ['chronology'],
      buildings: {
        chronoForge: 1,
      },
    },
  },
  deepTimeEngineering: {
    id: 'deepTimeEngineering',
    name: 'Deep-Time Engineering',
    description: 'Multi-millennia structural preservation unlocking the Deep-Time Archive, Chronicle Vaults, and Decade Surge leaps.',
    effectLabel: 'Unlocks Deep-Time Archive, Chronicle Vault, Decade Surge, Archive Indexing',
    cost: {
      science: 320000,
      blueprint: 180,
      antimatter: 140,
      chronoCell: 40,
      megalith: 25,
    },
    requires: {
      technologies: ['temporalAnchoring'],
      buildings: {
        chronoAnchor: 1,
      },
    },
  },
});

export const UPGRADES = deepFreeze({
  foodEnrichment: {
    id: 'foodEnrichment',
    name: 'Food Enrichment',
    description: 'Thresher sieves and pressing frames that halve the food required to refine wood.',
    effectLabel: 'Refine Food costs 50% less Food',
    cost: {
      food: 600,
      wood: 120,
    },
    recipeInputMultiplier: {
      refineFood: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['agriculture'],
    },
  },
  mineralHoes: {
    id: 'mineralHoes',
    name: 'Mineral Hoes',
    description: 'Chipped stone blades fitted to sturdy handles that speed up field tillage.',
    effectLabel: '+50% Farmer output',
    cost: {
      minerals: 200,
      science: 150,
    },
    jobMultiplier: {
      farmer: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['mining'],
    },
  },
  ironHoes: {
    id: 'ironHoes',
    name: 'Iron Hoes',
    description: 'Forged iron hoe heads that hold a clean edge through heavy soil.',
    effectLabel: '+30% Farmer output',
    cost: {
      iron: 30,
      science: 300,
    },
    jobMultiplier: {
      farmer: 0.3,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metalWorking'],
      upgrades: ['mineralHoes'],
    },
  },
  mineralAxe: {
    id: 'mineralAxe',
    name: 'Mineral Axe',
    description: 'Heavy ground-stone felling axes that improve timber harvesting.',
    effectLabel: '+70% Woodcutter output',
    cost: {
      minerals: 200,
      science: 150,
    },
    jobMultiplier: {
      woodcutter: 0.7,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['mining'],
    },
  },
  ironAxe: {
    id: 'ironAxe',
    name: 'Iron Axe',
    description: 'Tempered iron axe blades that bite deep into mature trunks.',
    effectLabel: '+50% Woodcutter output',
    cost: {
      iron: 35,
      science: 300,
    },
    jobMultiplier: {
      woodcutter: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metalWorking'],
      upgrades: ['mineralAxe'],
    },
  },
  expandedBarns: {
    id: 'expandedBarns',
    name: 'Expanded Barns',
    description: 'Raised timber lofts and braced bays that enlarge storage across Barns and Warehouses.',
    effectLabel: '+75% Barn & Warehouse storage',
    cost: {
      wood: 250,
      minerals: 300,
      beam: 5,
      science: 300,
    },
    buildingStorageBonus: {
      barn: 0.75,
      warehouse: 0.75,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['agriculture', 'mining'],
    },
  },
  reinforcedBarns: {
    id: 'reinforcedBarns',
    name: 'Reinforced Barns',
    description: 'Stone-buttressed walls and iron tie-plates that support deeper bulk stockpiles.',
    effectLabel: '+80% Barn & Warehouse storage',
    cost: {
      iron: 60,
      slab: 15,
      plate: 5,
      science: 600,
    },
    buildingStorageBonus: {
      barn: 0.8,
      warehouse: 0.8,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['construction'],
      upgrades: ['expandedBarns'],
    },
  },
  compositeBow: {
    id: 'compositeBow',
    name: 'Composite Bow',
    description: 'Laminated horn-and-wood bows that let hunters cover ground with less fatigue.',
    effectLabel: '+50% Hunter stamina output',
    cost: {
      wood: 200,
      iron: 40,
      science: 400,
    },
    jobMultiplier: {
      hunter: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['archery', 'construction'],
    },
  },
  bolas: {
    id: 'bolas',
    name: 'Bolas',
    description: 'Weighted throwing cords that double the pelts, ivory, and rare game brought back by hunters.',
    effectLabel: '+100% Send Hunters yields',
    cost: {
      minerals: 250,
      furs: 60,
      science: 250,
    },
    expeditionYieldMultiplier: {
      sendHunters: 1.0,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['archery', 'mining'],
    },
  },
  huntingArmor: {
    id: 'huntingArmor',
    name: 'Hunting Armor',
    description: 'Iron-plated leather brigandines that let hunting parties range deeper into wild territory.',
    effectLabel: '+200% Send Hunters yields',
    cost: {
      iron: 60,
      plate: 4,
      furs: 120,
      science: 500,
    },
    expeditionYieldMultiplier: {
      sendHunters: 2.0,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metalWorking'],
      upgrades: ['bolas'],
    },
  },
  reinforcedSaw: {
    id: 'reinforcedSaw',
    name: 'Reinforced Saw',
    description: 'Hardened iron saw blades that boost each Lumber Mill’s timber bonus.',
    effectLabel: '+20% Lumber Mill effectiveness',
    cost: {
      iron: 50,
      plate: 3,
      science: 500,
    },
    buildingEffectMultiplier: {
      lumberMill: 0.2,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['construction'],
    },
  },
  goldOre: {
    id: 'goldOre',
    name: 'Gold Ore',
    description: 'Cupellation hearths that recover gold trace alongside smelted iron ingots.',
    effectLabel: 'Smelters also produce +0.005 Gold/s',
    cost: {
      minerals: 400,
      iron: 60,
      science: 500,
    },
    buildingProductionBonus: {
      smelter: {
        gold: 0.005,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metalWorking'],
    },
  },
  deepMining: {
    id: 'deepMining',
    name: 'Deep Mining',
    description: 'Reinforced pit props and deeper galleries that uncover coal seams beneath active mines.',
    effectLabel: 'Mines also produce +0.005 Coal/s',
    cost: {
      iron: 80,
      plate: 10,
      science: 800,
    },
    buildingProductionBonus: {
      mine: {
        coal: 0.005,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['engineering'],
    },
  },
  coalFurnace: {
    id: 'coalFurnace',
    name: 'Coal Furnace',
    description: 'Sealed coking chambers fitted to smelters that recover steady coal alongside smelted iron.',
    effectLabel: 'Smelters also produce +0.01 Coal/s',
    cost: {
      minerals: 600,
      iron: 80,
      plate: 10,
      science: 800,
    },
    buildingProductionBonus: {
      smelter: {
        coal: 0.01,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['engineering'],
    },
  },
  steelAxe: {
    id: 'steelAxe',
    name: 'Steel Axe',
    description: 'Hardened steel felling blades that stay keen through dense old-growth timber.',
    effectLabel: '+50% Woodcutter output',
    cost: {
      steel: 15,
      science: 1200,
    },
    jobMultiplier: {
      woodcutter: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['machinery'],
      upgrades: ['ironAxe'],
    },
  },
  crossbow: {
    id: 'crossbow',
    name: 'Crossbow',
    description: 'Geared spanning windlasses and steel prods that boost hunter stamina output.',
    effectLabel: '+75% Hunter stamina output',
    cost: {
      wood: 400,
      steel: 10,
      gear: 2,
      science: 1400,
    },
    jobMultiplier: {
      hunter: 0.75,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['machinery'],
      upgrades: ['compositeBow'],
    },
  },
  steelArmor: {
    id: 'steelArmor',
    name: 'Steel Armor',
    description: 'Articulated steel plates that protect hunting parties on far-ranging expeditions.',
    effectLabel: '+300% Send Hunters yields',
    cost: {
      steel: 20,
      furs: 200,
      science: 1500,
    },
    expeditionYieldMultiplier: {
      sendHunters: 3.0,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['machinery'],
      upgrades: ['huntingArmor'],
    },
  },
  reinforcedWarehouses: {
    id: 'reinforcedWarehouses',
    name: 'Reinforced Warehouses',
    description: 'Steel roof trusses and geared hoists that expand Warehouse storage capacity.',
    effectLabel: '+100% Warehouse storage',
    cost: {
      plate: 25,
      steel: 15,
      gear: 3,
      science: 1600,
    },
    buildingStorageBonus: {
      warehouse: 1.0,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['machinery'],
      upgrades: ['reinforcedBarns'],
    },
  },
  ironwoodHuts: {
    id: 'ironwoodHuts',
    name: 'Ironwood Huts',
    description: 'Steel-joined framing techniques that halve the Wood required to build Huts.',
    effectLabel: '-50% Hut Wood cost',
    cost: {
      wood: 800,
      steel: 15,
      gear: 2,
      science: 1600,
    },
    buildingCostMultiplier: {
      hut: {
        wood: 0.5,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['machinery'],
    },
  },
  winterGranaries: {
    id: 'winterGranaries',
    name: 'Winter Granaries',
    description: 'Insulated stone cellars and seed reserves that blunt winter and harsh weather harvest losses.',
    effectLabel: '-30% Winter & Harsh weather Food penalty',
    cost: {
      food: 1200,
      wood: 300,
      beam: 10,
      science: 500,
    },
    seasonalMitigation: 0.3,
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['calendar'],
    },
  },
  civicLiturgy: {
    id: 'civicLiturgy',
    name: 'Civic Liturgy',
    description: 'Codified choral rites allowing Temples to cultivate Faith alongside Culture.',
    effectLabel: 'Temples also produce +0.1 Faith/s',
    cost: {
      gold: 30,
      parchment: 15,
      science: 2000,
    },
    buildingProductionBonus: {
      temple: {
        faith: 0.1,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['theology'],
    },
  },
  antiquaryArchives: {
    id: 'antiquaryArchives',
    name: 'Antiquary Archives',
    description: 'Catalogued stonework and field surveys that double Sanctuary Grove antiquity finds and amplify Monuments.',
    effectLabel: 'Sanctuary Groves +0.002 Antiquities/s · +25% Monument bonus',
    cost: {
      antiquities: 1,
      manuscript: 20,
      science: 2400,
    },
    buildingProductionBonus: {
      sanctuaryGrove: {
        antiquities: 0.002,
      },
    },
    buildingEffectMultiplier: {
      monument: 0.25,
    },
    requires: {
      buildings: {
        workshop: 1,
        sanctuaryGrove: 1,
      },
      technologies: ['theology'],
    },
  },
  sacredReliquary: {
    id: 'sacredReliquary',
    name: 'Sacred Reliquary',
    description: 'Venerated civic reliquaries that deepen the Devotion earned each time Faith is consecrated.',
    effectLabel: '+25% Devotion gained from consecrating Faith',
    cost: {
      antiquities: 2,
      megalith: 5,
      gold: 50,
      science: 2800,
    },
    devotionConversionBonus: 0.25,
    requires: {
      buildings: {
        workshop: 1,
        monument: 1,
      },
      technologies: ['theology'],
    },
  },
  merchantGuilds: {
    id: 'merchantGuilds',
    name: 'Merchant Guilds',
    description: 'Chartered trading houses stationed in Tradeposts that negotiate better exchange rates with every polity.',
    effectLabel: 'Tradeposts grant +4% Trade yields each',
    cost: {
      gold: 40,
      manuscript: 15,
      science: 2200,
    },
    buildingTradeYieldBonus: {
      tradepost: 0.04,
    },
    requires: {
      buildings: {
        workshop: 1,
        tradepost: 1,
      },
      technologies: ['civilService'],
    },
  },
  cargoHolds: {
    id: 'cargoHolds',
    name: 'Cargo Holds',
    description: 'Deepened keels and modular rigging that increase Harbor ship berths and expand Trade Ship storage bonuses.',
    effectLabel: '+2 Ship capacity per Harbor · +3% Harbor storage per Trade Ship',
    cost: {
      beam: 60,
      plate: 40,
      blueprint: 3,
      science: 3600,
    },
    buildingCapacityBonus: {
      harbor: 2,
    },
    shipHarborStorageBonus: 0.03,
    requires: {
      buildings: {
        workshop: 1,
        harbor: 1,
      },
      technologies: ['cartography'],
    },
  },
  titaniumTools: {
    id: 'titaniumTools',
    name: 'Titanium Tools',
    description: 'Lightweight titanium-tipped picks and furnace linings that boost Miners and Smelters.',
    effectLabel: '+50% Miner output · Smelters +0.02 Iron/s',
    cost: {
      titanium: 25,
      steel: 30,
      blueprint: 5,
      science: 4200,
    },
    jobMultiplier: {
      miner: 0.5,
    },
    buildingProductionBonus: {
      smelter: {
        iron: 0.02,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['cartography'],
    },
  },
  alloyedAxes: {
    id: 'alloyedAxes',
    name: 'Alloyed Axes',
    description: 'Titanium-alloyed felling blades and reinforced sawmill guides that accelerate timber production.',
    effectLabel: '+60% Woodcutter output · +25% Lumber Mill effectiveness',
    cost: {
      titanium: 40,
      gear: 10,
      blueprint: 8,
      science: 4800,
    },
    jobMultiplier: {
      woodcutter: 0.6,
    },
    buildingEffectMultiplier: {
      lumberMill: 0.25,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['cartography'],
      upgrades: ['steelAxe'],
    },
  },
  pneumaticDrills: {
    id: 'pneumaticDrills',
    name: 'Pneumatic Drills',
    description: 'Compressed-air rock drills that accelerate deep excavation for Geologists, Miners, and Quarries.',
    effectLabel: '+50% Geologist & +40% Miner output · Quarries +0.04 Coal/s',
    cost: {
      alloy: 6,
      gear: 15,
      blueprint: 6,
      science: 6000,
    },
    jobMultiplier: {
      geologist: 0.5,
      miner: 0.4,
    },
    buildingProductionBonus: {
      quarry: {
        coal: 0.04,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        quarry: 1,
      },
      technologies: ['metallurgy'],
    },
  },
  rotaryKilns: {
    id: 'rotaryKilns',
    name: 'Rotary Kilns',
    description: 'Alloy-lined combustion chambers that increase Iron and Titanium recovery inside active Calciners.',
    effectLabel: 'Calciners +0.10 Iron/s & +0.015 Titanium/s',
    cost: {
      alloy: 8,
      titanium: 40,
      oil: 150,
      science: 7000,
    },
    buildingProductionBonus: {
      calciner: {
        iron: 0.1,
        titanium: 0.015,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        calciner: 1,
      },
      technologies: ['metallurgy'],
    },
  },
  bessemerProcess: {
    id: 'bessemerProcess',
    name: 'Bessemer Process',
    description: 'Pressurized air-blast converters that lower Steel crafting inputs and boost Steamworks power output.',
    effectLabel: 'Steel costs 25% less · Steamworks +1 W Power',
    cost: {
      alloy: 10,
      steel: 50,
      blueprint: 8,
      science: 8000,
    },
    recipeInputMultiplier: {
      craftSteel: 0.75,
    },
    buildingEnergyBonus: {
      steamworks: 1,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['metallurgy', 'electricity'],
    },
  },
  concreteFoundations: {
    id: 'concreteFoundations',
    name: 'Concrete Foundations',
    description: 'Steel-reinforced concrete footings that expand bulk capacity across Barns, Warehouses, Harbors, and Oil Wells.',
    effectLabel: '+50% Barn, Warehouse, Harbor & Oil Well storage',
    cost: {
      concrete: 10,
      slab: 60,
      blueprint: 8,
      science: 8500,
    },
    buildingStorageBonus: {
      barn: 0.5,
      warehouse: 0.5,
      harbor: 0.5,
      oilWell: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
      },
      technologies: ['industrialization'],
    },
  },
  pumpjack: {
    id: 'pumpjack',
    name: 'Pumpjack',
    description: 'Reciprocating kerosene-powered beam pumps that double Oil Well extraction and boost Magneto output.',
    effectLabel: 'Oil Wells +0.08 Oil/s · Magnetos +2 W Power',
    cost: {
      kerosene: 5,
      alloy: 12,
      gear: 20,
      science: 10000,
    },
    buildingProductionBonus: {
      oilWell: {
        oil: 0.08,
      },
    },
    buildingEnergyBonus: {
      magneto: 2,
    },
    requires: {
      buildings: {
        workshop: 1,
        oilWell: 1,
      },
      technologies: ['combustion'],
    },
  },
  lunarTelemetry: {
    id: 'lunarTelemetry',
    name: 'Lunar Telemetry',
    description: 'Precision vernier optics and timed transit tables that double Observatory Star Chart tracking and Sky Survey yields.',
    effectLabel: 'Observatories +0.05 Star Chart/s · +100% Sky Survey yields',
    cost: {
      starchart: 35,
      alloy: 10,
      blueprint: 10,
      science: 15000,
    },
    buildingProductionBonus: {
      observatory: {
        starchart: 0.05,
      },
    },
    expeditionYieldMultiplier: {
      skySurvey: 1.0,
    },
    requires: {
      buildings: {
        workshop: 1,
        observatory: 1,
      },
      technologies: ['physics'],
    },
  },
  thoriumEnrichment: {
    id: 'thoriumEnrichment',
    name: 'Thorium Enrichment',
    description: 'Breeder fuel blankets and high-pressure coolant loops that expand Nuclear Reactor wattage and global output.',
    effectLabel: 'Nuclear Reactors +4 W Power · +25% Nuclear Reactor production bonus',
    cost: {
      uranium: 30,
      alloy: 15,
      blueprint: 12,
      science: 22000,
    },
    buildingEnergyBonus: {
      reactor: 4,
    },
    buildingEffectMultiplier: {
      reactor: 0.25,
    },
    requires: {
      buildings: {
        workshop: 1,
        reactor: 1,
      },
      technologies: ['nuclearFission'],
    },
  },
  automatedAssembly: {
    id: 'automatedAssembly',
    name: 'Automated Assembly',
    description: 'Servo-guided tooling jigs and standardized subassemblies that boost Engineers and Factory throughput.',
    effectLabel: '+50% Engineer output & craft bonus · +25% Factory effectiveness',
    cost: {
      alloy: 20,
      gear: 40,
      blueprint: 15,
      science: 26000,
    },
    jobMultiplier: {
      engineer: 0.5,
    },
    buildingEffectMultiplier: {
      factory: 0.25,
    },
    requires: {
      buildings: {
        workshop: 1,
        factory: 1,
      },
      technologies: ['robotics'],
    },
  },
  synchrotronCoils: {
    id: 'synchrotronCoils',
    name: 'Synchrotron Coils',
    description: 'Cryo-cooled focusing magnets that double Accelerator Uranium synthesis and expand Accelerator storage.',
    effectLabel: 'Accelerators +0.015 Uranium/s · +50% Accelerator storage',
    cost: {
      uranium: 40,
      starchart: 80,
      alloy: 25,
      science: 30000,
    },
    buildingProductionBonus: {
      accelerator: {
        uranium: 0.015,
      },
    },
    buildingStorageBonus: {
      accelerator: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
        accelerator: 1,
      },
      technologies: ['particlePhysics'],
    },
  },
  reinforcedVaults: {
    id: 'reinforcedVaults',
    name: 'Reinforced Vaults',
    description: 'Alloy-lined concrete bulkheads that expand Vault capacity alongside Barns, Warehouses, and Harbors.',
    effectLabel: '+50% Vault storage · +25% Barn, Warehouse & Harbor storage',
    cost: {
      concrete: 35,
      alloy: 20,
      blueprint: 16,
      science: 24000,
    },
    buildingStorageBonus: {
      vault: 0.5,
      barn: 0.25,
      warehouse: 0.25,
      harbor: 0.25,
    },
    requires: {
      buildings: {
        workshop: 1,
        vault: 1,
      },
      technologies: ['robotics'],
    },
  },
  orbitalAssembly: {
    id: 'orbitalAssembly',
    name: 'Orbital Assembly',
    description: 'Automated docking trusses and wide-field optics that boost Satellites and Orbital Stations.',
    effectLabel: '+30% Satellite & Orbital Station effectiveness · Satellites +0.08 Star Chart/s',
    cost: {
      alloy: 40,
      kerosene: 30,
      starchart: 140,
      science: 48000,
    },
    buildingEffectMultiplier: {
      satellite: 0.3,
      orbitalStation: 0.3,
    },
    buildingProductionBonus: {
      satellite: {
        starchart: 0.08,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        satellite: 1,
      },
      technologies: ['orbitalEngineering'],
    },
  },
  cryoInsulation: {
    id: 'cryoInsulation',
    name: 'Cryo Insulation',
    description: 'Multi-layer lunar aerogel shields that expand Cryo Storage multipliers and Lunar Outpost output.',
    effectLabel: '+50% Cryo Storage global & direct storage · Lunar Outposts +0.04 Helion/s',
    cost: {
      helion: 30,
      alloy: 50,
      concrete: 50,
      science: 58000,
    },
    buildingEffectMultiplier: {
      cryoStorage: 0.5,
    },
    buildingStorageBonus: {
      cryoStorage: 0.5,
    },
    buildingProductionBonus: {
      lunarOutpost: {
        helion: 0.04,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        cryoStorage: 1,
      },
      technologies: ['orbitalEngineering'],
      missions: ['lunarMission'],
    },
  },
  fusionThrusters: {
    id: 'fusionThrusters',
    name: 'Fusion Thrusters',
    description: 'High-specific-impulse magnetic nozzles that raise Spaceport launch savings and off-world extraction.',
    effectLabel: '+60% Spaceport launch discount · Dust Extractors +0.06 Titanium/s · Belt Harvesters +0.02 Exotic Isotope/s',
    cost: {
      helion: 55,
      kerosene: 60,
      alloy: 70,
      science: 76000,
    },
    buildingEffectMultiplier: {
      spaceport: 0.6,
    },
    buildingProductionBonus: {
      dustExtractor: {
        titanium: 0.06,
      },
      beltHarvester: {
        exoticIsotope: 0.02,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        beltHarvester: 1,
      },
      technologies: ['deepSpacePropulsion'],
      missions: ['redPlanetMission'],
    },
  },
  orbitalPhotovoltaics: {
    id: 'orbitalPhotovoltaics',
    name: 'Orbital Photovoltaics',
    description: 'Concentrated high-efficiency orbital arrays boosting Solar Array power and Gas Skimmer harvesting.',
    effectLabel: 'Solar Arrays +6 W Power & +25% production bonus · Gas Skimmers +0.25 Oil/s',
    cost: {
      exoticIsotope: 30,
      helion: 60,
      alloy: 85,
      science: 90000,
    },
    buildingEnergyBonus: {
      solarArray: 6,
    },
    buildingEffectMultiplier: {
      solarArray: 0.25,
    },
    buildingProductionBonus: {
      gasSkimmer: {
        oil: 0.25,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        solarArray: 1,
      },
      technologies: ['deepSpacePropulsion'],
      missions: ['outerGiantsMission'],
    },
  },
  magneticBottles: {
    id: 'magneticBottles',
    name: 'Magnetic Bottles',
    description: 'Superconducting Penning traps doubling Antimatter Containment synthesis and boosting Deep-Space Beacons.',
    effectLabel: 'Antimatter Containments +0.015 Antimatter/s & +50% storage · +25% Deep-Space Beacon effectiveness',
    cost: {
      antimatter: 15,
      exoticIsotope: 45,
      helion: 80,
      science: 110000,
    },
    buildingProductionBonus: {
      antimatterContainment: {
        antimatter: 0.015,
      },
    },
    buildingStorageBonus: {
      antimatterContainment: 0.5,
    },
    buildingEffectMultiplier: {
      deepSpaceBeacon: 0.25,
    },
    requires: {
      buildings: {
        workshop: 1,
        antimatterContainment: 1,
      },
      technologies: ['exoticPhysics'],
      missions: ['outerGiantsMission'],
    },
  },
  temporalCalibration: {
    id: 'temporalCalibration',
    name: 'Temporal Calibration',
    description: 'Precision phase resonators doubling Chrono-Forge output and expanding containment storage.',
    effectLabel: 'Chrono-Forges +0.01 Chrono Cell/s & +50% storage',
    cost: {
      chronoCell: 10,
      antimatter: 45,
      exoticIsotope: 90,
      science: 170000,
    },
    buildingProductionBonus: {
      chronoForge: {
        chronoCell: 0.01,
      },
    },
    buildingStorageBonus: {
      chronoForge: 0.5,
    },
    requires: {
      buildings: {
        workshop: 1,
        chronoForge: 1,
      },
      technologies: ['chronology'],
    },
  },
  resonanceCoils: {
    id: 'resonanceCoils',
    name: 'Resonance Coils',
    description: 'Harmonic anchor windings strengthening Chrono-Anchor carry-over and shortening Epoch Leap cooldowns.',
    effectLabel: '+50% Chrono-Anchor effectiveness · −20% Epoch Leap cooldown',
    cost: {
      chronoCell: 25,
      antimatter: 75,
      alloy: 200,
      science: 250000,
    },
    buildingEffectMultiplier: {
      chronoAnchor: 0.5,
    },
    leapCooldownReduction: 0.2,
    requires: {
      buildings: {
        workshop: 1,
        chronoAnchor: 1,
      },
      technologies: ['temporalAnchoring'],
    },
  },
  archiveIndexing: {
    id: 'archiveIndexing',
    name: 'Archive Indexing',
    description: 'Holographic catalog matrices magnifying Deep-Time Archive bonuses and Deep-Space Beacon telemetry.',
    effectLabel: '+40% Deep-Time Archive effectiveness & storage · Deep-Space Beacons +0.25 Star Chart/s',
    cost: {
      chronoCell: 45,
      antimatter: 120,
      megalith: 80,
      compendium: 5000,
      science: 360000,
    },
    buildingEffectMultiplier: {
      deepTimeArchive: 0.4,
    },
    buildingStorageBonus: {
      deepTimeArchive: 0.4,
    },
    buildingProductionBonus: {
      deepSpaceBeacon: {
        starchart: 0.25,
      },
    },
    requires: {
      buildings: {
        workshop: 1,
        deepTimeArchive: 1,
      },
      technologies: ['deepTimeEngineering'],
    },
  },
});

export const DEVOTION_TIERS = deepFreeze([
  { tier: 0, name: 'Unkindled', minDevotion: 0, productionBonus: 0 },
  { tier: 1, name: 'First Vigil', minDevotion: 100, productionBonus: 0.05 },
  { tier: 2, name: 'Hearth Choir', minDevotion: 500, productionBonus: 0.1 },
  { tier: 3, name: 'Civic Accord', minDevotion: 1500, productionBonus: 0.15 },
  { tier: 4, name: 'Steadfast Order', minDevotion: 5000, productionBonus: 0.22 },
  { tier: 5, name: 'Luminous Convocation', minDevotion: 15000, productionBonus: 0.3 },
  { tier: 6, name: 'Solar Basilica', minDevotion: 50000, productionBonus: 0.4 },
  { tier: 7, name: 'Gilded Synod', minDevotion: 150000, productionBonus: 0.52 },
  { tier: 8, name: 'Grand Sanctuary', minDevotion: 500000, productionBonus: 0.65 },
  { tier: 9, name: 'Eternal Mandate', minDevotion: 1500000, productionBonus: 0.8 },
  { tier: 10, name: 'Epochal Light', minDevotion: 5000000, productionBonus: 1.0 },
]);

export const DOCTRINES = deepFreeze({
  solarChant: {
    id: 'solarChant',
    name: 'Solar Chant',
    description: 'Synchronized morning hymns that focus priestly counsel and steady Faith.',
    effectLabel: '+15% Priest output · +10% Faith',
    minDevotion: 100,
    cost: {
      faith: 150,
      gold: 15,
    },
    jobMultiplier: {
      priest: 0.15,
    },
    productionMultiplier: {
      faith: 0.1,
    },
    requires: {
      technologies: ['theology'],
      minDevotion: 100,
    },
  },
  harvestBlessing: {
    id: 'harvestBlessing',
    name: 'Harvest Blessing',
    description: 'Seasonal planting and storage blessings that bolster harvests and trim waste.',
    effectLabel: '+15% Food · -10% Food upkeep',
    minDevotion: 500,
    cost: {
      faith: 300,
      gold: 25,
    },
    productionMultiplier: {
      food: 0.15,
    },
    foodUpkeepReduction: 0.1,
    requires: {
      technologies: ['theology'],
      minDevotion: 500,
    },
  },
  civicHarmony: {
    id: 'civicHarmony',
    name: 'Civic Harmony',
    description: 'Shared civic festivals and choral assemblies that lift morale and Culture.',
    effectLabel: '+10% Morale · +15% Culture',
    minDevotion: 1500,
    cost: {
      faith: 500,
      culture: 300,
      gold: 40,
    },
    moraleBonus: 0.1,
    productionMultiplier: {
      culture: 0.15,
    },
    requires: {
      technologies: ['theology'],
      minDevotion: 1500,
    },
  },
  artisanGuilds: {
    id: 'artisanGuilds',
    name: 'Artisan Guilds',
    description: 'Consecrated craft standards that sharpen workshop yields and raw extraction.',
    effectLabel: '+15% Craft output · +10% Wood, Minerals & Iron',
    minDevotion: 5000,
    cost: {
      faith: 800,
      gold: 60,
      manuscript: 15,
    },
    craftBonus: 0.15,
    productionMultiplier: {
      wood: 0.1,
      minerals: 0.1,
      iron: 0.1,
    },
    requires: {
      technologies: ['theology'],
      minDevotion: 5000,
    },
  },
  scholarlyVows: {
    id: 'scholarlyVows',
    name: 'Scholarly Vows',
    description: 'Dedicated archival vows that expand research archives and scientific inquiry.',
    effectLabel: '+20% Science · +25% Library & Academy storage',
    minDevotion: 15000,
    cost: {
      faith: 1200,
      gold: 80,
      compendium: 10,
    },
    productionMultiplier: {
      science: 0.2,
    },
    buildingStorageBonus: {
      library: 0.25,
      academy: 0.25,
    },
    requires: {
      technologies: ['theology'],
      minDevotion: 15000,
    },
  },
  sanctuaryAccord: {
    id: 'sanctuaryAccord',
    name: 'Sanctuary Accord',
    description: 'Enduring patronage of heritage groves and monuments across the settlement.',
    effectLabel: '+25% Faith & Culture · +25% Faith & Heritage storage · +5% Morale',
    minDevotion: 50000,
    cost: {
      faith: 2000,
      gold: 120,
      antiquities: 2,
    },
    productionMultiplier: {
      faith: 0.25,
      culture: 0.25,
    },
    buildingStorageBonus: {
      chapel: 0.25,
      sanctuaryGrove: 0.25,
      monument: 0.25,
    },
    moraleBonus: 0.05,
    requires: {
      technologies: ['theology'],
      minDevotion: 50000,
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
  skySurvey: {
    id: 'skySurvey',
    name: 'Sky Survey',
    description: 'Coordinate Observatory optical arrays and research teams to chart deep-sky bearings into Star Charts.',
    reserveSafe: true,
    requires: {
      technologies: ['astronomy'],
      buildings: {
        observatory: 1,
      },
    },
    cost: {
      science: 2000,
    },
    yields: {
      starchart: 2,
    },
  },
});

export const POLITIES = deepFreeze({
  riverlandAgrarians: {
    id: 'riverlandAgrarians',
    name: 'Riverland Agrarians',
    description: 'Fertile river-valley towns trading cut timber and aromatic spices for grain and coin.',
    autoplayPriority: 1,
    requires: {
      technologies: ['currency'],
      buildings: {
        tradepost: 1,
      },
    },
    discoveryCost: {
      gold: 10,
      food: 500,
    },
    embassyBaseCost: {
      culture: 100,
      gold: 15,
      wood: 250,
    },
    embassyCostRatio: 1.3,
    tradeCost: {
      gold: 10,
      food: 600,
    },
    tradeYields: {
      wood: 200,
      spices: 15,
    },
    embassyBonusYields: {
      spices: 6,
    },
    shipYieldScale: 1,
    embassyEffectLabel: '+10% trade yields per Embassy · Unlocks +6 Spices/trade at 1 Embassy',
  },
  mountainClans: {
    id: 'mountainClans',
    name: 'Mountain Clans',
    description: 'Highland smelters and miners trading stone, iron, coal, and early titanium ore for timber and coin.',
    autoplayPriority: 2,
    requires: {
      technologies: ['currency'],
      buildings: {
        tradepost: 1,
      },
    },
    discoveryCost: {
      gold: 15,
      wood: 300,
    },
    embassyBaseCost: {
      culture: 120,
      gold: 20,
      minerals: 300,
    },
    embassyCostRatio: 1.3,
    tradeCost: {
      gold: 15,
      wood: 350,
    },
    tradeYields: {
      minerals: 450,
      iron: 40,
      coal: 15,
      titanium: 0.5,
    },
    embassyBonusYields: {
      titanium: 1,
    },
    shipYieldScale: 1,
    embassyEffectLabel: '+10% trade yields per Embassy · Unlocks +1 Titanium/trade at 1 Embassy',
  },
  caravanConfederacy: {
    id: 'caravanConfederacy',
    name: 'Caravan Confederacy',
    description: 'Overland merchant leagues exchanging gold, spices, and fine silk for carved ivory.',
    autoplayPriority: 5,
    requires: {
      technologies: ['civilService'],
      buildings: {
        tradepost: 1,
      },
    },
    discoveryCost: {
      gold: 25,
      ivory: 60,
    },
    embassyBaseCost: {
      culture: 180,
      gold: 30,
      parchment: 10,
    },
    embassyCostRatio: 1.35,
    tradeCost: {
      ivory: 100,
    },
    tradeYields: {
      gold: 12,
      spices: 18,
      silk: 10,
    },
    embassyBonusYields: {
      gold: 4,
      silk: 6,
    },
    shipYieldScale: 1,
    embassyEffectLabel: '+10% trade yields per Embassy · Unlocks +4 Gold & +6 Silk/trade at 1 Embassy',
  },
  scholarRepublic: {
    id: 'scholarRepublic',
    name: 'Scholar-Republic',
    description: 'A cosmopolitan city-state of academies and guilds trading research, blueprints, and scientific cooperation.',
    autoplayPriority: 3,
    requires: {
      technologies: ['civilService'],
      buildings: {
        tradepost: 1,
        academy: 1,
      },
    },
    discoveryCost: {
      gold: 30,
      science: 1200,
      manuscript: 5,
    },
    embassyBaseCost: {
      culture: 250,
      gold: 35,
      manuscript: 8,
    },
    embassyCostRatio: 1.35,
    tradeCost: {
      gold: 20,
      culture: 250,
      manuscript: 5,
    },
    tradeYields: {
      science: 500,
      blueprint: 0.75,
    },
    embassyBonusYields: {
      blueprint: 0.75,
    },
    embassyTechDiscount: 0.02,
    shipYieldScale: 1,
    embassyEffectLabel: '+10% trade yields & -2% Tech Science cost per Embassy · Unlocks +0.75 Blueprint/trade at 1 Embassy',
  },
  maritimeLeague: {
    id: 'maritimeLeague',
    name: 'Maritime League',
    description: 'Deep-water shipwrights and ocean traders importing high-volume titanium and naval blueprints.',
    autoplayPriority: 4,
    requires: {
      technologies: ['navigation'],
      buildings: {
        harbor: 1,
      },
    },
    discoveryCost: {
      gold: 40,
      scaffold: 5,
      plate: 10,
    },
    embassyBaseCost: {
      culture: 300,
      gold: 45,
      iron: 120,
    },
    embassyCostRatio: 1.35,
    tradeCost: {
      gold: 25,
      iron: 40,
      coal: 20,
    },
    tradeYields: {
      titanium: 6,
      blueprint: 0.5,
    },
    embassyBonusYields: {
      titanium: 3,
      blueprint: 0.5,
    },
    shipYieldScale: 2,
    embassyEffectLabel: '+10% trade yields per Embassy · Unlocks +3 Titanium & +0.5 Blueprint/trade at 1 Embassy',
  },
});

export const SPACE_ZONES = deepFreeze([
  {
    id: 'ground',
    name: 'Launch Complex',
    sectionId: 'spaceGround',
    requires: { technologies: ['rocketry'] },
  },
  {
    id: 'lowOrbit',
    name: 'Low Orbit',
    sectionId: 'spaceLowOrbit',
    requires: { missions: ['lowOrbitMission'] },
  },
  {
    id: 'lunarSurface',
    name: 'Lunar Surface',
    sectionId: 'spaceLunar',
    requires: { missions: ['lunarMission'] },
  },
  {
    id: 'redPlanetBelt',
    name: 'Red Planet & Belt',
    sectionId: 'spaceRedPlanet',
    requires: { missions: ['redPlanetMission'] },
  },
  {
    id: 'deepSpace',
    name: 'Outer Giants & Deep Space',
    sectionId: 'spaceDeepSpace',
    requires: { missions: ['outerGiantsMission'] },
  },
]);

export const SPACE_MISSIONS = deepFreeze({
  lowOrbitMission: {
    id: 'lowOrbitMission',
    name: 'Orbital Survey',
    zone: 'lowOrbit',
    description: 'Launch an instrumented orbital flight to establish sustained Low Orbit infrastructure.',
    effectLabel: 'Unlocks Low Orbit (Satellite, Orbital Station) & Era VIII',
    cost: {
      kerosene: 20,
      starchart: 100,
      alloy: 25,
      science: 36000,
    },
    requires: {
      technologies: ['rocketry'],
      buildings: {
        spaceport: 1,
      },
    },
  },
  lunarMission: {
    id: 'lunarMission',
    name: 'Lunar Landing',
    zone: 'lunarSurface',
    description: 'Touch down automated landers and habitat modules on the Lunar Surface to harvest Helion and build Cryo Storage.',
    effectLabel: 'Unlocks Lunar Surface (Helion, Lunar Outpost, Cryo Storage)',
    cost: {
      kerosene: 40,
      starchart: 180,
      alloy: 40,
      concrete: 35,
      science: 50000,
    },
    requires: {
      technologies: ['orbitalEngineering'],
      missions: ['lowOrbitMission'],
    },
  },
  redPlanetMission: {
    id: 'redPlanetMission',
    name: 'Red Planet & Belt Expedition',
    zone: 'redPlanetBelt',
    description: 'Dispatch fusion-assisted surveyors across the Red Planet and Asteroid Belt for heavy metals and Exotic Isotopes.',
    effectLabel: 'Unlocks Red Planet & Belt (Exotic Isotope, Dust Extractor, Belt Harvester, Orbital Refinery)',
    cost: {
      kerosene: 75,
      starchart: 300,
      alloy: 60,
      helion: 40,
      science: 72000,
    },
    requires: {
      technologies: ['deepSpacePropulsion'],
      missions: ['lunarMission'],
    },
  },
  outerGiantsMission: {
    id: 'outerGiantsMission',
    name: 'Outer Giants Survey',
    zone: 'deepSpace',
    description: 'Send long-range probes to the outer gas giants to unlock Orbital Solar Arrays, Gas Skimmers, and Exotic Physics.',
    effectLabel: 'Unlocks Outer Giants & Deep Space (Gas Skimmer, Solar Array, Exotic Physics)',
    cost: {
      kerosene: 110,
      starchart: 450,
      alloy: 85,
      helion: 75,
      exoticIsotope: 25,
      science: 88000,
    },
    requires: {
      technologies: ['deepSpacePropulsion'],
      missions: ['redPlanetMission'],
    },
  },
});

export const ERAS = deepFreeze([
  {
    id: 'era1',
    roman: 'I',
    name: 'Dawn Camp',
    label: 'Era I · Dawn Camp',
    requires: null,
  },
  {
    id: 'era2',
    roman: 'II',
    name: 'Settled Craft',
    label: 'Era II · Settled Craft',
    requires: {
      any: [
        { technologies: ['agriculture'] },
        { technologies: ['mining'] },
        { technologies: ['metalWorking'] },
      ],
    },
  },
  {
    id: 'era3',
    roman: 'III',
    name: 'Civic & Masonry',
    label: 'Era III · Civic & Masonry',
    requires: {
      any: [
        { technologies: ['construction'] },
        { technologies: ['writing'] },
        { technologies: ['currency'] },
      ],
    },
  },
  {
    id: 'era4',
    roman: 'IV',
    name: 'Mechanized Age',
    label: 'Era IV · Mechanized Age',
    requires: {
      any: [
        { technologies: ['engineering'] },
        { technologies: ['philosophy'] },
        { technologies: ['machinery'] },
      ],
    },
  },
  {
    id: 'era5',
    roman: 'V',
    name: 'Civic Enlightenment',
    label: 'Era V · Civic Enlightenment',
    requires: {
      any: [
        { technologies: ['theology'] },
        { technologies: ['navigation'] },
      ],
    },
  },
  {
    id: 'era6',
    roman: 'VI',
    name: 'Industrial Power',
    label: 'Era VI · Industrial Power',
    requires: {
      any: [
        { technologies: ['electricity'] },
        { technologies: ['industrialization'] },
      ],
    },
  },
  {
    id: 'era7',
    roman: 'VII',
    name: 'Atomic Age',
    label: 'Era VII · Atomic Age',
    requires: {
      any: [
        { technologies: ['nuclearFission'] },
        { technologies: ['robotics'] },
      ],
    },
  },
  {
    id: 'era8',
    roman: 'VIII',
    name: 'Spacefaring Age',
    label: 'Era VIII · Spacefaring Age',
    requires: {
      any: [
        { missions: ['lowOrbitMission'] },
        { technologies: ['orbitalEngineering'] },
      ],
    },
  },
  {
    id: 'era9',
    roman: 'IX',
    name: 'Chronology Age',
    label: 'Era IX · Chronology Age',
    requires: {
      any: [
        { technologies: ['chronology'] },
        { buildings: { chronoForge: 1 } },
      ],
    },
  },
]);

export const EPOCH_LEAPS = deepFreeze({
  seasonLeap: {
    id: 'seasonLeap',
    name: 'Seasonal Leap',
    description: 'Project the settlement forward by one full 90-day season using deterministic fast-forward simulation.',
    durationLabel: '1 Season (90 days)',
    leapTicks: TICKS_PER_SEASON,
    baseCost: {
      chronoCell: 5,
    },
    cooldownTicks: 300,
    requires: {
      technologies: ['temporalAnchoring'],
      buildings: {
        chronoForge: 1,
      },
    },
  },
  yearLeap: {
    id: 'yearLeap',
    name: 'Epochal Year',
    description: 'Project the settlement forward by one full 360-day calendar year using deterministic fast-forward simulation.',
    durationLabel: '1 Year (360 days)',
    leapTicks: TICKS_PER_YEAR,
    baseCost: {
      chronoCell: 18,
    },
    cooldownTicks: 900,
    requires: {
      technologies: ['temporalAnchoring'],
      buildings: {
        chronoAnchor: 1,
      },
    },
  },
  decadeLeap: {
    id: 'decadeLeap',
    name: 'Decade Surge',
    description: 'Execute a ten-year temporal surge across 3,600 game days backed by Deep-Time Archive telemetry.',
    durationLabel: '10 Years (3,600 days)',
    leapTicks: TICKS_PER_YEAR * 10,
    baseCost: {
      chronoCell: 75,
    },
    cooldownTicks: 3600,
    requires: {
      technologies: ['deepTimeEngineering'],
      buildings: {
        deepTimeArchive: 1,
      },
    },
  },
});

export const LEGACY_ERA_BONUSES = deepFreeze({
  era1: 0,
  era2: 2,
  era3: 5,
  era4: 10,
  era5: 20,
  era6: 35,
  era7: 60,
  era8: 100,
  era9: 160,
});

export const EPOCH_PERKS = deepFreeze({
  headStartSupplies: {
    id: 'headStartSupplies',
    name: 'Head-Start Supplies',
    category: 'qol',
    description: 'Begin future resets with prepared rations, cut timber, starter plots, and a shelter.',
    effectLabel: 'Start resets with 150 Food, 60 Wood, 2 Garden Plots & 1 Hut',
    cost: 10,
    headStart: {
      resources: { food: 150, wood: 60 },
      buildings: { gardenPlot: 2, hut: 1 },
    },
  },
  pioneerCharter: {
    id: 'pioneerCharter',
    name: 'Pioneer Charter',
    category: 'qol',
    description: 'Preserve foundational civic charters and agricultural records across timeline resets.',
    effectLabel: 'Start resets with 1 Library, 1 Barn & Agriculture researched',
    cost: 15,
    requires: { perks: ['headStartSupplies'] },
    headStart: {
      buildings: { library: 1, barn: 1 },
      technologies: ['agriculture'],
    },
  },
  acceleratedTempo: {
    id: 'acceleratedTempo',
    name: 'Accelerated Tempo',
    category: 'speed',
    description: 'Streamline settlement routines with lessons retained from prior timelines.',
    effectLabel: '+20% Global production',
    cost: 20,
    globalProductionBonus: 0.2,
  },
  scholarlyLineage: {
    id: 'scholarlyLineage',
    name: 'Scholarly Lineage',
    category: 'speed',
    description: 'Carry forward concise research methodology to accelerate scholarly inquiry.',
    effectLabel: '+25% Science production · −10% Tech Science cost',
    cost: 25,
    productionMultiplier: { science: 0.25 },
    techScienceDiscount: 0.1,
  },
  masterArtisans: {
    id: 'masterArtisans',
    name: 'Master Artisans',
    category: 'speed',
    description: 'Guild manuals endure across eras, improving material yields at every workbench.',
    effectLabel: '+25% Craft output',
    cost: 30,
    craftBonus: 0.25,
  },
  inheritedMomentum: {
    id: 'inheritedMomentum',
    name: 'Inherited Momentum',
    category: 'speed',
    description: 'Enduring civic conviction strengthens communal morale and liturgical consecration.',
    effectLabel: '+50% Faith consecration · +10% Morale',
    cost: 45,
    requires: { perks: ['acceleratedTempo'] },
    devotionConversionBonus: 0.5,
    moraleBonus: 0.1,
  },
  expeditedLogistics: {
    id: 'expeditedLogistics',
    name: 'Expedited Logistics',
    category: 'speed',
    description: 'Establish pre-mapped caravan routes and survey protocols for faster returns.',
    effectLabel: '+25% Expedition & Trade yields',
    cost: 50,
    requires: { perks: ['masterArtisans'] },
    expeditionYieldBonus: 0.25,
    tradeYieldBonus: 0.25,
  },
  chronicleAtelier: {
    id: 'chronicleAtelier',
    name: 'Chronicle Atelier',
    category: 'cosmetic',
    description: 'Curate ceremonial banners and chronicle palettes for this timeline.',
    effectLabel: 'Unlocks all Chronicle Themes & Architect of Ages crest',
    cost: 25,
    unlocksAllThemes: true,
    unlocksCrest: 'architectOfAges',
  },
});

export const CHALLENGES = deepFreeze({
  endlessWinter: {
    id: 'endlessWinter',
    name: 'Endless Winter',
    description: 'Endure an unbroken glacial front where every season carries Harsh Winter penalties.',
    ruleLabel: 'Permanent Harsh Winter (−60% base Food multiplier; Winter Granaries mitigates)',
    goalLabel: 'Research Engineering (Era IV)',
    rewardLabel: '+35 Legacy · Permanent +10% Food production · Frostbearer crest',
    rules: { permanentHarshWinter: true },
    goal: { technologies: ['engineering'] },
    legacyReward: 35,
    reward: { productionMultiplier: { food: 0.1 } },
    crestId: 'frostbearer',
  },
  autarky: {
    id: 'autarky',
    name: 'Autarky',
    description: 'Develop self-sufficient industry without external envoys, embassies, or foreign trade.',
    ruleLabel: 'Diplomacy, Embassies & Polity Trade disabled',
    goalLabel: 'Research Electricity (Era VI)',
    rewardLabel: '+45 Legacy · Permanent +10% Craft output · Self-Reliant crest',
    rules: { disableDiplomacy: true },
    goal: { technologies: ['electricity'] },
    legacyReward: 45,
    reward: { craftBonus: 0.1 },
    crestId: 'selfReliant',
  },
  frugalStores: {
    id: 'frugalStores',
    name: 'Frugal Stores',
    description: 'Operate under austere granaries and depots with halved finite resource storage caps.',
    ruleLabel: '0.5× global finite storage caps',
    goalLabel: 'Research Engineering (Era IV)',
    rewardLabel: '+40 Legacy · Permanent +10% Global production · Tightship crest',
    rules: { storageCapMultiplier: 0.5 },
    goal: { technologies: ['engineering'] },
    legacyReward: 40,
    reward: { globalProductionBonus: 0.1 },
    crestId: 'tightship',
  },
  ironman: {
    id: 'ironman',
    name: 'Ironman',
    description: 'Guide your settlement entirely by hand with automated civic directives disabled.',
    ruleLabel: 'Autoplay directives disabled for the run',
    goalLabel: 'Research Philosophy (Era IV)',
    rewardLabel: '+50 Legacy · Permanent +15% Global production · Iron Sovereign crest',
    rules: { disableAutoplay: true },
    goal: { technologies: ['philosophy'] },
    legacyReward: 50,
    reward: { globalProductionBonus: 0.15 },
    crestId: 'ironSovereign',
  },
});

export const ACHIEVEMENTS = deepFreeze({
  firstSettlement: {
    id: 'firstSettlement',
    name: 'Growing Community',
    description: 'House 10 or more settlers simultaneously in a settlement.',
    criteria: { minPopulation: 10 },
  },
  mechanizedAge: {
    id: 'mechanizedAge',
    name: 'Mechanized Age',
    description: 'Advance a settlement into Era IV · Mechanized Age.',
    criteria: { eraId: 'era4' },
  },
  civicEnlightenment: {
    id: 'civicEnlightenment',
    name: 'Civic Enlightenment',
    description: 'Advance a settlement into Era V · Civic Enlightenment.',
    criteria: { eraId: 'era5' },
  },
  industrialPower: {
    id: 'industrialPower',
    name: 'Industrial Power',
    description: 'Advance a settlement into Era VI · Industrial Power.',
    criteria: { eraId: 'era6' },
  },
  atomicAge: {
    id: 'atomicAge',
    name: 'Atomic Age',
    description: 'Advance a settlement into Era VII · Atomic Age.',
    criteria: { eraId: 'era7' },
  },
  spacefaringAge: {
    id: 'spacefaringAge',
    name: 'Spacefaring Age',
    description: 'Advance a settlement into Era VIII · Spacefaring Age.',
    criteria: { eraId: 'era8' },
  },
  deepSpacePioneer: {
    id: 'deepSpacePioneer',
    name: 'Deep Space Pioneer',
    description: 'Complete all 4 Space Missions in a single run.',
    criteria: { allSpaceMissions: true },
  },
  grandMetropolis: {
    id: 'grandMetropolis',
    name: 'Grand Metropolis',
    description: 'Reach a population of 50 settlers in a settlement.',
    criteria: { minPopulation: 50 },
  },
  devotedOrder: {
    id: 'devotedOrder',
    name: 'Devoted Order',
    description: 'Attain Devotion Tier 10 through consecrated Faith.',
    criteria: { minDevotionTier: 10 },
  },
  centuryChronicle: {
    id: 'centuryChronicle',
    name: 'Century Chronicle',
    description: 'Simulate 100 cumulative in-game years across this timeline.',
    criteria: { minLifetimeYears: 100 },
  },
  firstReset: {
    id: 'firstReset',
    name: 'Cycle of Renewal',
    description: 'Complete your first optional Timeline Reset.',
    criteria: { minResets: 1 },
  },
  challengeVictor: {
    id: 'challengeVictor',
    name: 'Directive Master',
    description: 'Complete at least 1 optional Challenge Directive.',
    criteria: { minChallengesCompleted: 1 },
  },
  chronologyAge: {
    id: 'chronologyAge',
    name: 'Chronology Age',
    description: 'Advance a settlement into Era IX · Chronology Age.',
    criteria: { eraId: 'era9' },
  },
  deepTimeArchivist: {
    id: 'deepTimeArchivist',
    name: 'Deep-Time Archivist',
    description: 'Construct a Deep-Time Archive to preserve civilization across eons.',
    criteria: { buildings: { deepTimeArchive: 1 } },
  },
  epochLeaper: {
    id: 'epochLeaper',
    name: 'Epoch Leaper',
    description: 'Perform your first controlled Epoch Leap using Chrono Cells.',
    criteria: { minEpochLeaps: 1 },
  },
});

export const COSMETIC_CRESTS = deepFreeze({
  none: {
    id: 'none',
    name: 'No Crest',
    badgeLabel: '',
    description: 'Display only the current Era badge in the header.',
    unlockLabel: 'Always available',
  },
  epochWanderer: {
    id: 'epochWanderer',
    name: 'Epoch Wanderer',
    badgeLabel: '✦ Epoch Wanderer',
    description: 'Awarded to timelines that have completed at least 1 Timeline Reset.',
    unlockLabel: 'Complete 1 Timeline Reset',
    requires: { minResets: 1 },
  },
  frostbearer: {
    id: 'frostbearer',
    name: 'Frostbearer',
    badgeLabel: '❄ Frostbearer',
    description: 'Earned by conquering the Endless Winter challenge.',
    unlockLabel: 'Complete Endless Winter',
    requires: { challengeId: 'endlessWinter' },
  },
  selfReliant: {
    id: 'selfReliant',
    name: 'Self-Reliant',
    badgeLabel: '⚒ Self-Reliant',
    description: 'Earned by conquering the Autarky challenge.',
    unlockLabel: 'Complete Autarky',
    requires: { challengeId: 'autarky' },
  },
  tightship: {
    id: 'tightship',
    name: 'Tightship',
    badgeLabel: '◈ Tightship',
    description: 'Earned by conquering the Frugal Stores challenge.',
    unlockLabel: 'Complete Frugal Stores',
    requires: { challengeId: 'frugalStores' },
  },
  ironSovereign: {
    id: 'ironSovereign',
    name: 'Iron Sovereign',
    badgeLabel: '⚑ Iron Sovereign',
    description: 'Earned by conquering the Ironman challenge.',
    unlockLabel: 'Complete Ironman',
    requires: { challengeId: 'ironman' },
  },
  architectOfAges: {
    id: 'architectOfAges',
    name: 'Architect of Ages',
    badgeLabel: '✧ Architect of Ages',
    description: 'Curated emblem unlocked via the Chronicle Atelier perk.',
    unlockLabel: 'Own Chronicle Atelier perk',
    requires: { perkId: 'chronicleAtelier' },
  },
  chronoKeeper: {
    id: 'chronoKeeper',
    name: 'Chrono-Keeper',
    badgeLabel: '⌛ Chrono-Keeper',
    description: 'Awarded to settlements that reach Era IX · Chronology Age.',
    unlockLabel: 'Reach Era IX · Chronology Age',
    requires: { eraId: 'era9' },
  },
});

export const COSMETIC_THEMES = deepFreeze({
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Amber',
    description: 'Classic dark slate canvas with warm amber and sage highlights.',
    unlockLabel: 'Default theme',
  },
  astral: {
    id: 'astral',
    name: 'Astral Azure',
    description: 'Cool deep-orbit cyan-blue accent palette.',
    unlockLabel: '1+ Reset or Chronicle Atelier',
    requires: { any: [{ minResets: 1 }, { perkId: 'chronicleAtelier' }] },
  },
  verdant: {
    id: 'verdant',
    name: 'Verdant Canopy',
    description: 'Botanical emerald accent palette for thriving settlements.',
    unlockLabel: '50+ Total Legacy or Chronicle Atelier',
    requires: { any: [{ minTotalLegacy: 50 }, { perkId: 'chronicleAtelier' }] },
  },
  solaris: {
    id: 'solaris',
    name: 'Solaris Gold',
    description: 'Radiant sunlit gold highlights earned through Challenge mastery.',
    unlockLabel: '1+ Challenge cleared or Chronicle Atelier',
    requires: { any: [{ minChallengesCompleted: 1 }, { perkId: 'chronicleAtelier' }] },
  },
  crimson: {
    id: 'crimson',
    name: 'Chronicle Crimson',
    description: 'Royal carmine accent palette reserved for Chronicle Atelier patrons.',
    unlockLabel: 'Own Chronicle Atelier perk',
    requires: { perkId: 'chronicleAtelier' },
  },
  chronos: {
    id: 'chronos',
    name: 'Deep-Time Violet',
    description: 'Luminous twilight violet-gold palette inspired by temporal archives.',
    unlockLabel: 'Reach Era IX or own Chronicle Atelier',
    requires: { any: [{ eraId: 'era9' }, { perkId: 'chronicleAtelier' }] },
  },
});
