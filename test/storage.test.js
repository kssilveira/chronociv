import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TIMELINE_NAME_LENGTH } from '../src/runtime/manager.js';
import {
  AUTOPLAY_STORAGE_KEY,
  BACKUP_FORMAT_VERSION,
  COLLAPSIBLE_SECTION_IDS,
  CRAFT_QUANTITY_OPTIONS,
  DEFAULT_COLLAPSED_SECTION_IDS,
  DEFAULT_CRAFT_QUANTITY,
  DEFAULT_JOB_QUANTITY,
  DEFAULT_WORKSPACE_TAB,
  JOB_QUANTITY_OPTIONS,
  STORAGE_KEY,
  TIMELINES_STORAGE_KEY,
  UI_PREFS_STORAGE_KEY,
  WORKSPACE_TAB_IDS,
  clearAutoplayConfig,
  clearSavedState,
  clearTimelinesWorkspace,
  clearUiPreferences,
  createDefaultCollapsedSections,
  createDefaultUiPreferences,
  exportWorkspaceBackup,
  loadAutoplayConfig,
  loadSavedState,
  loadTimelinesWorkspace,
  loadUiPreferences,
  parseWorkspaceBackup,
  sanitizeAutoplayConfig,
  sanitizeCollapsedSections,
  sanitizeCollapsedSectionsByTimeline,
  sanitizeCompactMode,
  sanitizeCraftQuantity,
  sanitizeHideLockedOrMaxByTimeline,
  sanitizeJobQuantity,
  sanitizeState,
  sanitizeTimelinesWorkspace,
  sanitizeTutorialSpeechRate,
  sanitizeTutorialVoiceEnabled,
  sanitizeUiPreferences,
  sanitizeWorkspaceTab,
  saveAutoplayConfig,
  saveState,
  saveTimelinesWorkspace,
  saveUiPreferences,
} from '../src/runtime/storage.js';

function makeResources(overrides = {}) {
  return {
    food: 0,
    wood: 0,
    minerals: 0,
    iron: 0,
    gold: 0,
    coal: 0,
    science: 0,
    culture: 0,
    faith: 0,
    stamina: 0,
    furs: 0,
    ivory: 0,
    whiteStags: 0,
    beam: 0,
    slab: 0,
    plate: 0,
    steel: 0,
    gear: 0,
    scaffold: 0,
    parchment: 0,
    manuscript: 0,
    compendium: 0,
    megalith: 0,
    antiquities: 0,
    titanium: 0,
    blueprint: 0,
    spices: 0,
    silk: 0,
    oil: 0,
    concrete: 0,
    alloy: 0,
    kerosene: 0,
    starchart: 0,
    uranium: 0,
    helion: 0,
    exoticIsotope: 0,
    antimatter: 0,
    chronoCell: 0,
    ...overrides,
  };
}

function makeBuildings(overrides = {}) {
  return {
    gardenPlot: 0,
    hut: 0,
    library: 0,
    barn: 0,
    workshop: 0,
    pasture: 0,
    stagPasture: 0,
    mine: 0,
    smelter: 0,
    academy: 0,
    logHouse: 0,
    lumberMill: 0,
    aqueduct: 0,
    warehouse: 0,
    amphitheatre: 0,
    tradepost: 0,
    temple: 0,
    chapel: 0,
    sanctuaryGrove: 0,
    monument: 0,
    harbor: 0,
    tradeShip: 0,
    quarry: 0,
    mint: 0,
    oilWell: 0,
    steamworks: 0,
    calciner: 0,
    magneto: 0,
    factory: 0,
    biolab: 0,
    observatory: 0,
    vault: 0,
    accelerator: 0,
    reactor: 0,
    spaceport: 0,
    satellite: 0,
    orbitalStation: 0,
    lunarOutpost: 0,
    cryoStorage: 0,
    dustExtractor: 0,
    beltHarvester: 0,
    orbitalRefinery: 0,
    gasSkimmer: 0,
    solarArray: 0,
    antimatterContainment: 0,
    deepSpaceBeacon: 0,
    chronoForge: 0,
    chronoAnchor: 0,
    deepTimeArchive: 0,
    chronicleVault: 0,
    ...overrides,
  };
}

function makeActiveBuildings(overrides = {}) {
  return {
    smelter: 0,
    mint: 0,
    steamworks: 0,
    calciner: 0,
    magneto: 0,
    accelerator: 0,
    reactor: 0,
    orbitalRefinery: 0,
    antimatterContainment: 0,
    chronoForge: 0,
    ...overrides,
  };
}

function makeJobs(overrides = {}) {
  return {
    woodcutter: 0,
    scholar: 0,
    farmer: 0,
    hunter: 0,
    miner: 0,
    priest: 0,
    geologist: 0,
    engineer: 0,
    ...overrides,
  };
}

function makeTechnologies(overrides = {}) {
  return {
    agriculture: false,
    archery: false,
    animalHusbandry: false,
    calendar: false,
    mining: false,
    metalWorking: false,
    mathematics: false,
    construction: false,
    engineering: false,
    machinery: false,
    writing: false,
    drama: false,
    currency: false,
    philosophy: false,
    theology: false,
    civilService: false,
    navigation: false,
    cartography: false,
    chemistry: false,
    electricity: false,
    metallurgy: false,
    industrialization: false,
    combustion: false,
    astronomy: false,
    acoustics: false,
    physics: false,
    nuclearFission: false,
    particlePhysics: false,
    robotics: false,
    rocketry: false,
    orbitalEngineering: false,
    deepSpacePropulsion: false,
    exoticPhysics: false,
    chronology: false,
    temporalAnchoring: false,
    deepTimeEngineering: false,
    ...overrides,
  };
}

function makeUpgrades(overrides = {}) {
  return {
    foodEnrichment: false,
    mineralHoes: false,
    ironHoes: false,
    mineralAxe: false,
    ironAxe: false,
    expandedBarns: false,
    reinforcedBarns: false,
    compositeBow: false,
    bolas: false,
    huntingArmor: false,
    reinforcedSaw: false,
    goldOre: false,
    deepMining: false,
    coalFurnace: false,
    steelAxe: false,
    crossbow: false,
    steelArmor: false,
    reinforcedWarehouses: false,
    ironwoodHuts: false,
    winterGranaries: false,
    civicLiturgy: false,
    antiquaryArchives: false,
    sacredReliquary: false,
    merchantGuilds: false,
    cargoHolds: false,
    titaniumTools: false,
    alloyedAxes: false,
    pneumaticDrills: false,
    rotaryKilns: false,
    bessemerProcess: false,
    concreteFoundations: false,
    pumpjack: false,
    lunarTelemetry: false,
    thoriumEnrichment: false,
    automatedAssembly: false,
    synchrotronCoils: false,
    reinforcedVaults: false,
    orbitalAssembly: false,
    cryoInsulation: false,
    fusionThrusters: false,
    orbitalPhotovoltaics: false,
    magneticBottles: false,
    temporalCalibration: false,
    resonanceCoils: false,
    archiveIndexing: false,
    ...overrides,
  };
}

function makeFaith(overrides = {}) {
  return {
    devotion: overrides.devotion ?? 0,
    tenets: {
      solarChant: false,
      harvestBlessing: false,
      civicHarmony: false,
      artisanGuilds: false,
      scholarlyVows: false,
      sanctuaryAccord: false,
      ...overrides.tenets,
    },
  };
}

function makeBuffs(overrides = {}) {
  return {
    festivalUntilTick: 0,
    ...overrides,
  };
}

function makeDiplomacy(overrides = {}) {
  return {
    polities: {
      riverlandAgrarians: { discovered: false, embassies: 0, trades: 0, ...overrides.riverlandAgrarians },
      mountainClans: { discovered: false, embassies: 0, trades: 0, ...overrides.mountainClans },
      caravanConfederacy: { discovered: false, embassies: 0, trades: 0, ...overrides.caravanConfederacy },
      scholarRepublic: { discovered: false, embassies: 0, trades: 0, ...overrides.scholarRepublic },
      maritimeLeague: { discovered: false, embassies: 0, trades: 0, ...overrides.maritimeLeague },
    },
  };
}

function makeSpace(overrides = {}) {
  return {
    missions: {
      lowOrbitMission: false,
      lunarMission: false,
      redPlanetMission: false,
      outerGiantsMission: false,
      ...overrides.missions,
    },
  };
}

function makeChronology(overrides = {}) {
  return {
    leapsPerformed: 0,
    leapCooldownUntilTick: 0,
    ...overrides,
  };
}

function makeMeta(overrides = {}) {
  return {
    resets: overrides.resets ?? 0,
    legacy: overrides.legacy ?? 0,
    totalLegacyEarned: overrides.totalLegacyEarned ?? 0,
    perks: {
      headStartSupplies: false,
      pioneerCharter: false,
      acceleratedTempo: false,
      scholarlyLineage: false,
      masterArtisans: false,
      inheritedMomentum: false,
      expeditedLogistics: false,
      chronicleAtelier: false,
      ...overrides.perks,
    },
    activeChallenge: overrides.activeChallenge ?? null,
    completedChallenges: {
      endlessWinter: false,
      autarky: false,
      frugalStores: false,
      ironman: false,
      ...overrides.completedChallenges,
    },
    achievements: {
      firstSettlement: false,
      mechanizedAge: false,
      civicEnlightenment: false,
      industrialPower: false,
      atomicAge: false,
      spacefaringAge: false,
      deepSpacePioneer: false,
      grandMetropolis: false,
      devotedOrder: false,
      centuryChronicle: false,
      firstReset: false,
      challengeVictor: false,
      chronologyAge: false,
      deepTimeArchivist: false,
      epochLeaper: false,
      ...overrides.achievements,
    },
    cosmetics: {
      crestId: 'none',
      themeId: 'obsidian',
      ...overrides.cosmetics,
    },
    stats: {
      priorTicks: 0,
      maxPopulation: 0,
      highestEraId: 'era1',
      erasReached: {
        era1: true,
        era2: false,
        era3: false,
        era4: false,
        era5: false,
        era6: false,
        era7: false,
        era8: false,
        era9: false,
        ...overrides.stats?.erasReached,
      },
      bestResetLegacy: 0,
      totalChallengesCompleted: 0,
      totalEpochLeaps: 0,
      ...overrides.stats,
      ...(overrides.stats?.erasReached
        ? {
            erasReached: {
              era1: true,
              era2: false,
              era3: false,
              era4: false,
              era5: false,
              era6: false,
              era7: false,
              era8: false,
              era9: false,
              ...overrides.stats.erasReached,
            },
          }
        : {}),
    },
  };
}

function makeAutoplayConfig(overrides = {}) {
  return {
    buildings: {
      gardenPlot: false,
      hut: false,
      library: false,
      barn: false,
      workshop: false,
      pasture: false,
      stagPasture: false,
      mine: false,
      smelter: false,
      academy: false,
      logHouse: false,
      lumberMill: false,
      aqueduct: false,
      warehouse: false,
      amphitheatre: false,
      tradepost: false,
      temple: false,
      chapel: false,
      sanctuaryGrove: false,
      monument: false,
      harbor: false,
      tradeShip: false,
      quarry: false,
      mint: false,
      oilWell: false,
      steamworks: false,
      calciner: false,
      magneto: false,
      factory: false,
      biolab: false,
      observatory: false,
      vault: false,
      accelerator: false,
      reactor: false,
      spaceport: false,
      satellite: false,
      orbitalStation: false,
      lunarOutpost: false,
      cryoStorage: false,
      dustExtractor: false,
      beltHarvester: false,
      orbitalRefinery: false,
      gasSkimmer: false,
      solarArray: false,
      antimatterContainment: false,
      deepSpaceBeacon: false,
      chronoForge: false,
      chronoAnchor: false,
      deepTimeArchive: false,
      chronicleVault: false,
      ...overrides.buildings,
    },
    activeBuildings: {
      smelter: false,
      mint: false,
      steamworks: false,
      calciner: false,
      magneto: false,
      accelerator: false,
      reactor: false,
      orbitalRefinery: false,
      antimatterContainment: false,
      chronoForge: false,
      ...overrides.activeBuildings,
    },
    recipes: {
      refineFood: false,
      craftBeam: false,
      craftSlab: false,
      craftPlate: false,
      craftSteel: false,
      craftGear: false,
      craftScaffold: false,
      craftParchment: false,
      craftManuscript: false,
      craftCompendium: false,
      craftMegalith: false,
      craftBlueprint: false,
      craftAlloy: false,
      craftConcrete: false,
      craftKerosene: false,
      ...overrides.recipes,
    },
    jobs: {
      woodcutter: false,
      scholar: false,
      farmer: false,
      hunter: false,
      miner: false,
      priest: false,
      geologist: false,
      engineer: false,
      ...overrides.jobs,
    },
    technologies: {
      ...makeTechnologies(),
      ...overrides.technologies,
    },
    upgrades: {
      ...makeUpgrades(),
      ...overrides.upgrades,
    },
    expeditions: {
      sendHunters: false,
      skySurvey: false,
      ...overrides.expeditions,
    },
    doctrines: {
      solarChant: false,
      harvestBlessing: false,
      civicHarmony: false,
      artisanGuilds: false,
      scholarlyVows: false,
      sanctuaryAccord: false,
      ...overrides.doctrines,
    },
    civic: {
      holdFestival: false,
      consecrateFaith: false,
      ...overrides.civic,
    },
    diplomacy: {
      riverlandAgrarians: false,
      mountainClans: false,
      caravanConfederacy: false,
      scholarRepublic: false,
      maritimeLeague: false,
      ...overrides.diplomacy,
    },
    embassies: {
      riverlandAgrarians: false,
      mountainClans: false,
      caravanConfederacy: false,
      scholarRepublic: false,
      maritimeLeague: false,
      ...overrides.embassies,
    },
    trades: {
      riverlandAgrarians: false,
      mountainClans: false,
      caravanConfederacy: false,
      scholarRepublic: false,
      maritimeLeague: false,
      ...overrides.trades,
    },
    spaceMissions: {
      lowOrbitMission: false,
      lunarMission: false,
      redPlanetMission: false,
      outerGiantsMission: false,
      ...overrides.spaceMissions,
    },
  };
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    raw: map,
  };
}

test('saveState writes under chronociv:state and loadSavedState round-trips exact state', () => {
  const storage = createMemoryStorage();
  const state = {
    version: 2,
    tick: 420,
    resources: makeResources({ food: 18.44, wood: 3, science: 25, stamina: 40, furs: 30, ivory: 10, whiteStags: 0.05 }),
    buildings: makeBuildings({ gardenPlot: 2, hut: 1, library: 1 }),
    activeBuildings: makeActiveBuildings(),
    jobs: makeJobs({ woodcutter: 1, scholar: 1 }),
    technologies: makeTechnologies(),
    upgrades: makeUpgrades(),
    faith: makeFaith(),
    buffs: makeBuffs(),
    diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
    meta: makeMeta({ stats: { maxPopulation: 2 } }),
  };

  assert.equal(saveState(state, storage), true);
  assert.ok(storage.raw.has(STORAGE_KEY));
  assert.equal(STORAGE_KEY, 'chronociv:state');

  const loaded = loadSavedState(storage);
  assert.deepEqual(loaded, state);

  assert.equal(clearSavedState(storage), true);
  assert.equal(loadSavedState(storage), null);
});

test('loadSavedState returns null when storage is empty, invalid JSON, or incompatible version', () => {
  const storage = createMemoryStorage();
  assert.equal(loadSavedState(storage), null);

  storage.setItem(STORAGE_KEY, '{not-json');
  assert.equal(loadSavedState(storage), null);

  storage.setItem(STORAGE_KEY, JSON.stringify({ version: 999, tick: 10 }));
  assert.equal(loadSavedState(storage), null);

  storage.setItem(STORAGE_KEY, JSON.stringify([1, 2, 3]));
  assert.equal(loadSavedState(storage), null);
});

test('sanitizeState clamps out-of-range resources and resets invalid counts and ticks', () => {
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: -5,
      resources: { food: 99999 },
      buildings: { gardenPlot: 2.5 },
    }),
    {
      version: 2,
      tick: 0,
      resources: makeResources({ food: 1000 }),
      buildings: makeBuildings(),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs(),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta(),
    },
  );

  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 'bad',
      resources: { food: -10 },
      buildings: { gardenPlot: -3 },
    }),
    {
      version: 2,
      tick: 0,
      resources: makeResources(),
      buildings: makeBuildings(),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs(),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta(),
    },
  );

  // NaN / Infinity serialize to null in JSON or may be passed directly to sanitizeState
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 10,
      resources: { food: Infinity },
      buildings: { gardenPlot: 3 },
    }),
    {
      version: 2,
      tick: 10,
      resources: makeResources({ food: 12 }),
      buildings: makeBuildings({ gardenPlot: 3 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs(),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta(),
    },
  );

  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 10,
      resources: { food: NaN },
      buildings: { gardenPlot: 3 },
    }),
    {
      version: 2,
      tick: 10,
      resources: makeResources({ food: 12 }),
      buildings: makeBuildings({ gardenPlot: 3 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs(),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta(),
    },
  );

  // Assigned jobs are clamped to available housing population (1 hut = 2 settlers)
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 50,
      resources: { food: 20, wood: 10 },
      buildings: { gardenPlot: 2, hut: 1 },
      jobs: { woodcutter: 99 },
    }),
    {
      version: 2,
      tick: 50,
      resources: makeResources({ food: 20, wood: 10 }),
      buildings: makeBuildings({ gardenPlot: 2, hut: 1 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs({ woodcutter: 2 }),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta({ stats: { maxPopulation: 2 } }),
    },
  );

  // Science clamps to dynamic Library cap (200 * libraries) and locked jobs clamp to 0 without consuming population
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 75,
      resources: { food: 20, wood: 10, science: 999 },
      buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0 },
      jobs: { woodcutter: 2, scholar: 2, farmer: 2, hunter: 2 },
      technologies: { agriculture: false, archery: false },
    }),
    {
      version: 2,
      tick: 75,
      resources: makeResources({ food: 20, wood: 10, science: 200 }),
      buildings: makeBuildings({ gardenPlot: 2, hut: 1, library: 1 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs({ woodcutter: 2 }),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta({ stats: { maxPopulation: 2 } }),
    },
  );

  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 80,
      resources: { food: 20, wood: 10, science: 50 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 0 },
      jobs: { woodcutter: 1, scholar: 2, farmer: 5 },
      technologies: { agriculture: true },
    }),
    {
      version: 2,
      tick: 80,
      resources: makeResources({ food: 20, wood: 10 }),
      buildings: makeBuildings({ gardenPlot: 2, hut: 1 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs({ woodcutter: 1, farmer: 1 }),
      technologies: makeTechnologies({ agriculture: true }),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta({
        stats: {
          maxPopulation: 2,
          highestEraId: 'era2',
          erasReached: { era2: true },
        },
      }),
    },
  );

  // Locked Barn (agriculture: false) resets to 0 and clamps food/wood to base caps (1000/200)
  // Monotonic Hut (hut: 1 with wood: 0) stays preserved
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 90,
      resources: { food: 3500, wood: 0, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 2 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
    }),
    {
      version: 2,
      tick: 90,
      resources: makeResources({ food: 1000 }),
      buildings: makeBuildings({ gardenPlot: 2, hut: 1 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs({ woodcutter: 1 }),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta({ stats: { maxPopulation: 2 } }),
    },
  );

  // Locked Library (hut: 0) resets to 0 and clamps science to 0
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 92,
      resources: { food: 50, wood: 25, science: 150 },
      buildings: { gardenPlot: 2, hut: 0, library: 1, barn: 0 },
      jobs: { woodcutter: 0, scholar: 0, farmer: 0 },
      technologies: { agriculture: false },
    }),
    {
      version: 2,
      tick: 92,
      resources: makeResources({ food: 50, wood: 25 }),
      buildings: makeBuildings({ gardenPlot: 2 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs(),
      technologies: makeTechnologies(),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta(),
    },
  );

  // Unlocked Barn (agriculture: true) preserves Barn count and allows expanded food/wood caps
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 95,
      resources: { food: 3200, wood: 350, science: 0 },
      buildings: { gardenPlot: 2, hut: 1, library: 0, barn: 1 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 1 },
      technologies: { agriculture: true },
    }),
    {
      version: 2,
      tick: 95,
      resources: makeResources({ food: 3200, wood: 350 }),
      buildings: makeBuildings({ gardenPlot: 2, hut: 1, barn: 1 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs({ woodcutter: 1, farmer: 1 }),
      technologies: makeTechnologies({ agriculture: true }),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta({
        stats: {
          maxPopulation: 2,
          highestEraId: 'era2',
          erasReached: { era2: true },
        },
      }),
    },
  );

  // Uncapped resources preserve arbitrarily large & fractional values, stamina clamps to 100 + 50*huts,
  // and unlocked hunter jobs are preserved within population
  assert.deepEqual(
    sanitizeState({
      version: 1,
      tick: 120,
      resources: {
        food: 50,
        wood: 20,
        science: 100,
        stamina: 999,
        furs: 50000,
        ivory: 1234.5,
        whiteStags: 0.15,
      },
      buildings: { gardenPlot: 2, hut: 2, library: 1, barn: 0 },
      jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 2 },
      technologies: { agriculture: false, archery: true },
    }),
    {
      version: 2,
      tick: 120,
      resources: makeResources({
        food: 50,
        wood: 20,
        science: 100,
        stamina: 200,
        furs: 50000,
        ivory: 1234.5,
        whiteStags: 0.15,
      }),
      buildings: makeBuildings({ gardenPlot: 2, hut: 2, library: 1 }),
      activeBuildings: makeActiveBuildings(),
      jobs: makeJobs({ woodcutter: 1, hunter: 2 }),
      technologies: makeTechnologies({ archery: true }),
      upgrades: makeUpgrades(),
      faith: makeFaith(),
      buffs: makeBuffs(),
      diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
      meta: makeMeta({ stats: { maxPopulation: 4 } }),
    },
  );

  // NaN / Infinity on uncapped resources reset to 0
  const invalidUncapped = sanitizeState({
    version: 1,
    tick: 10,
    resources: { furs: Infinity, ivory: NaN, whiteStags: -2 },
  });
  assert.equal(invalidUncapped.resources.furs, 0);
  assert.equal(invalidUncapped.resources.ivory, 0);
  assert.equal(invalidUncapped.resources.whiteStags, 0);
});

test('storage helpers fail safely without throwing when underlying storage throws', () => {
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };

  assert.equal(saveState({ version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } }, brokenStorage), false);
  assert.equal(loadSavedState(brokenStorage), null);
  assert.equal(clearSavedState(brokenStorage), false);

  assert.equal(saveState({ version: 1 }, null), false);
  assert.equal(loadSavedState(null), null);
  assert.equal(clearSavedState(null), false);
});

test('saveAutoplayConfig writes under chronociv:autoplay and round-trips safely', () => {
  const storage = createMemoryStorage();
  const config = makeAutoplayConfig({
    buildings: { gardenPlot: true },
    recipes: { refineFood: true },
    jobs: { hunter: true },
    technologies: { archery: true },
    expeditions: { sendHunters: true },
  });

  assert.equal(AUTOPLAY_STORAGE_KEY, 'chronociv:autoplay');
  assert.equal(saveAutoplayConfig(config, storage), true);
  assert.ok(storage.raw.has(AUTOPLAY_STORAGE_KEY));
  assert.deepEqual(loadAutoplayConfig(storage), config);

  assert.equal(clearAutoplayConfig(storage), true);
  assert.equal(loadAutoplayConfig(storage), null);
});

test('sanitizeAutoplayConfig and loadAutoplayConfig handle corrupt, empty, and non-boolean inputs', () => {
  const storage = createMemoryStorage();
  assert.equal(loadAutoplayConfig(storage), null);

  storage.setItem(AUTOPLAY_STORAGE_KEY, '{corrupt');
  assert.equal(loadAutoplayConfig(storage), null);

  assert.equal(sanitizeAutoplayConfig(null), null);
  assert.equal(sanitizeAutoplayConfig([true]), null);
  assert.deepEqual(
    sanitizeAutoplayConfig({
      buildings: { gardenPlot: 'yes', extra: true },
      expeditions: { sendHunters: 'yes' },
    }),
    makeAutoplayConfig({
      buildings: { gardenPlot: true },
      expeditions: { sendHunters: true },
    }),
  );
  assert.deepEqual(
    sanitizeAutoplayConfig({ buildings: { gardenPlot: 0 } }),
    makeAutoplayConfig(),
  );

  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  assert.equal(saveAutoplayConfig({ buildings: { gardenPlot: true } }, brokenStorage), false);
  assert.equal(loadAutoplayConfig(brokenStorage), null);
  assert.equal(clearAutoplayConfig(brokenStorage), false);
});

test('saveTimelinesWorkspace, loadTimelinesWorkspace, and clearTimelinesWorkspace round-trip under chronociv:timelines', () => {
  const storage = createMemoryStorage();
  const workspace = {
    version: 1,
    activeTimelineId: 'timeline-2',
    nextNumber: 3,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 2,
          tick: 200,
          resources: makeResources({ food: 42.5, wood: 7 }),
          buildings: makeBuildings({ gardenPlot: 2, hut: 1 }),
          activeBuildings: makeActiveBuildings(),
          jobs: makeJobs({ woodcutter: 2 }),
          technologies: makeTechnologies(),
          upgrades: makeUpgrades(),
          faith: makeFaith(),
          buffs: makeBuffs(),
          diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
          meta: makeMeta({ stats: { maxPopulation: 2 } }),
        },
        autoplay: makeAutoplayConfig({
          buildings: { gardenPlot: true, hut: true },
          recipes: { refineFood: true },
          jobs: { woodcutter: true },
        }),
        speed: 10,
      },
      {
        id: 'timeline-2',
        name: 'Timeline 2',
        state: {
          version: 2,
          tick: 15,
          resources: makeResources({ food: 12 }),
          buildings: makeBuildings(),
          activeBuildings: makeActiveBuildings(),
          jobs: makeJobs(),
          technologies: makeTechnologies(),
          upgrades: makeUpgrades(),
          faith: makeFaith(),
          buffs: makeBuffs(),
          diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
          meta: makeMeta(),
        },
        autoplay: makeAutoplayConfig(),
        speed: 100,
      },
    ],
  };

  assert.equal(TIMELINES_STORAGE_KEY, 'chronociv:timelines');
  assert.equal(saveTimelinesWorkspace(workspace, storage), true);
  assert.ok(storage.raw.has(TIMELINES_STORAGE_KEY));
  assert.deepEqual(loadTimelinesWorkspace(storage), workspace);

  assert.equal(clearTimelinesWorkspace(storage), true);
  assert.equal(loadTimelinesWorkspace(storage), null);
});

test('loadTimelinesWorkspace migrates legacy chronociv:state and chronociv:autoplay when chronociv:timelines is absent', () => {
  const storage = createMemoryStorage();
  saveState(
    {
      version: 1,
      tick: 120,
      resources: { food: 55.2 },
      buildings: { gardenPlot: 3 },
    },
    storage,
  );
  saveAutoplayConfig({ buildings: { gardenPlot: true } }, storage);

  assert.deepEqual(loadTimelinesWorkspace(storage), {
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 2,
          tick: 120,
          resources: makeResources({ food: 55.2 }),
          buildings: makeBuildings({ gardenPlot: 3 }),
          activeBuildings: makeActiveBuildings(),
          jobs: makeJobs(),
          technologies: makeTechnologies(),
          upgrades: makeUpgrades(),
          faith: makeFaith(),
          buffs: makeBuffs(),
          diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
          meta: makeMeta(),
        },
        autoplay: makeAutoplayConfig({ buildings: { gardenPlot: true } }),
        speed: 1,
      },
    ],
  });
});

test('sanitizeTimelinesWorkspace rejects corrupt payloads, deduplicates IDs, and normalizes activeTimelineId, nextNumber, and speed', () => {
  assert.equal(sanitizeTimelinesWorkspace(null), null);
  assert.equal(sanitizeTimelinesWorkspace([]), null);
  assert.equal(sanitizeTimelinesWorkspace({ version: 2, timelines: [] }), null);
  assert.equal(sanitizeTimelinesWorkspace({ version: 1, timelines: [] }), null);

  const sanitized = sanitizeTimelinesWorkspace({
    version: 1,
    activeTimelineId: 'nonexistent',
    nextNumber: 1,
    timelines: [
      {
        id: 'timeline-3',
        name: '  ',
        state: {
          version: 1,
          tick: 10,
          resources: { food: 25 },
          buildings: { gardenPlot: 1 },
        },
        autoplay: { buildings: { gardenPlot: 'yes' } },
        speed: 999,
      },
      {
        id: 'timeline-4',
        name: 'Missing Speed',
        state: {
          version: 1,
          tick: 0,
          resources: { food: 12 },
          buildings: { gardenPlot: 0 },
        },
        autoplay: { buildings: { gardenPlot: false } },
      },
      {
        id: 'timeline-3',
        name: 'Duplicate',
        state: {
          version: 1,
          tick: 99,
          resources: { food: 99 },
          buildings: { gardenPlot: 5 },
        },
      },
      {
        id: 'timeline-bad',
        name: 'Bad State',
        state: { version: 999 },
      },
    ],
  });

  assert.deepEqual(sanitized, {
    version: 1,
    activeTimelineId: 'timeline-3',
    nextNumber: 5,
    timelines: [
      {
        id: 'timeline-3',
        name: 'Timeline 1',
        state: {
          version: 2,
          tick: 10,
          resources: makeResources({ food: 25 }),
          buildings: makeBuildings({ gardenPlot: 1 }),
          activeBuildings: makeActiveBuildings(),
          jobs: makeJobs(),
          technologies: makeTechnologies(),
          upgrades: makeUpgrades(),
          faith: makeFaith(),
          buffs: makeBuffs(),
          diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
          meta: makeMeta(),
        },
        autoplay: makeAutoplayConfig({ buildings: { gardenPlot: true } }),
        speed: 1,
      },
      {
        id: 'timeline-4',
        name: 'Missing Speed',
        state: {
          version: 2,
          tick: 0,
          resources: makeResources({ food: 12 }),
          buildings: makeBuildings(),
          activeBuildings: makeActiveBuildings(),
          jobs: makeJobs(),
          technologies: makeTechnologies(),
          upgrades: makeUpgrades(),
          faith: makeFaith(),
          buffs: makeBuffs(),
          diplomacy: makeDiplomacy(),
    space: makeSpace(),
    chronology: makeChronology(),
          meta: makeMeta(),
        },
        autoplay: makeAutoplayConfig(),
        speed: 1,
      },
    ],
  });
});

test('saveUiPreferences writes under chronociv:ui and round-trips safely', () => {
  const storage = createMemoryStorage();
  assert.equal(UI_PREFS_STORAGE_KEY, 'chronociv:ui');
  assert.equal(DEFAULT_JOB_QUANTITY, 1);
  assert.deepEqual(JOB_QUANTITY_OPTIONS, [1, 5, 'all']);
  assert.equal(DEFAULT_CRAFT_QUANTITY, 1);
  assert.deepEqual(CRAFT_QUANTITY_OPTIONS, [1, 5, 25, 'all']);
  assert.equal(DEFAULT_WORKSPACE_TAB, 'settlement');
  assert.deepEqual(WORKSPACE_TAB_IDS, ['settlement', 'industry', 'research', 'trade', 'faith', 'space', 'chronology', 'legacy']);
  assert.deepEqual(COLLAPSIBLE_SECTION_IDS, [
    'timelines',
    'timelineControls',
    'resourcesPanel',
    'resources',
    'facilities',
    'crafting',
    'research',
    'upgrades',
    'settlementPanel',
    'structures',
    'workforce',
    'expeditions',
    'festivals',
    'maritime',
    'diplomacy',
    'faithDevotion',
    'doctrines',
    'sanctuaries',
    'spaceMissions',
    'spaceGround',
    'spaceLowOrbit',
    'spaceLunar',
    'spaceRedPlanet',
    'spaceDeepSpace',
    'chronoFacilities',
    'epochLeaps',
    'deepTimeArchive',
    'legacyReset',
    'epochPerks',
    'challenges',
    'cosmetics',
    'achievementsStats',
    'activityLog',
  ]);
  assert.deepEqual(DEFAULT_COLLAPSED_SECTION_IDS, [
    'legacyReset',
    'epochPerks',
    'challenges',
    'cosmetics',
    'achievementsStats',
    'activityLog',
  ]);
  assert.deepEqual(createDefaultCollapsedSections(), {
    legacyReset: true,
    epochPerks: true,
    challenges: true,
    cosmetics: true,
    achievementsStats: true,
    activityLog: true,
  });
  assert.deepEqual(createDefaultUiPreferences(), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 1,
    craftQuantity: 1,
    compactMode: false,
    activeTab: 'settlement',
    tutorialVoiceEnabled: true,
    tutorialSpeechRate: 1,
  });

  assert.equal(
    saveUiPreferences(
      {
        hideLockedOrMaxByTimeline: { 'timeline-1': false, 'timeline-2': true },
        collapsedSectionsByTimeline: {
          'timeline-1': { resources: true, research: true },
          'timeline-2': { timelines: true },
        },
        jobQuantity: 5,
        craftQuantity: 25,
        compactMode: true,
        activeTab: 'faith',
        tutorialVoiceEnabled: false,
        tutorialSpeechRate: 1.5,
      },
      storage,
    ),
    true,
  );
  assert.ok(storage.raw.has(UI_PREFS_STORAGE_KEY));
  assert.deepEqual(loadUiPreferences(storage), {
    hideLockedOrMaxByTimeline: { 'timeline-1': false, 'timeline-2': true },
    collapsedSectionsByTimeline: {
      'timeline-1': { resources: true, research: true },
      'timeline-2': { timelines: true },
    },
    jobQuantity: 5,
    craftQuantity: 25,
    compactMode: true,
    activeTab: 'faith',
    tutorialVoiceEnabled: false,
    tutorialSpeechRate: 1.5,
  });

  assert.equal(
    saveUiPreferences(
      { hideLockedOrMaxByTimeline: {}, jobQuantity: 'all', craftQuantity: 'all' },
      storage,
    ),
    true,
  );
  assert.deepEqual(loadUiPreferences(storage), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 'all',
    craftQuantity: 'all',
    compactMode: false,
    activeTab: 'settlement',
    tutorialVoiceEnabled: true,
    tutorialSpeechRate: 1,
  });

  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: {}, jobQuantity: 1, craftQuantity: 5 }, storage),
    true,
  );
  assert.deepEqual(loadUiPreferences(storage), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 1,
    craftQuantity: 5,
    compactMode: false,
    activeTab: 'settlement',
    tutorialVoiceEnabled: true,
    tutorialSpeechRate: 1,
  });

  assert.equal(clearUiPreferences(storage), true);
  assert.equal(loadUiPreferences(storage), null);
});

test('sanitizeUiPreferences and loadUiPreferences normalize invalid inputs and fail safely on storage errors', () => {
  const storage = createMemoryStorage();
  assert.equal(loadUiPreferences(storage), null);

  storage.setItem(UI_PREFS_STORAGE_KEY, '{corrupt');
  assert.equal(loadUiPreferences(storage), null);

  assert.equal(sanitizeJobQuantity(1), 1);
  assert.equal(sanitizeJobQuantity(5), 5);
  assert.equal(sanitizeJobQuantity('all'), 'all');
  assert.equal(sanitizeJobQuantity(10), 1);
  assert.equal(sanitizeJobQuantity('5'), 1);
  assert.equal(sanitizeJobQuantity(null), 1);

  assert.equal(sanitizeCraftQuantity(1), 1);
  assert.equal(sanitizeCraftQuantity(5), 5);
  assert.equal(sanitizeCraftQuantity(25), 25);
  assert.equal(sanitizeCraftQuantity('all'), 'all');
  assert.equal(sanitizeCraftQuantity(10), 1);
  assert.equal(sanitizeCraftQuantity('25'), 1);
  assert.equal(sanitizeCraftQuantity(null), 1);

  assert.equal(sanitizeCompactMode(true), true);
  assert.equal(sanitizeCompactMode(false), false);
  for (const invalidCompact of ['true', 1, 0, null, undefined]) {
    assert.equal(sanitizeCompactMode(invalidCompact), false);
  }

  assert.equal(sanitizeTutorialVoiceEnabled(true), true);
  assert.equal(sanitizeTutorialVoiceEnabled(false), false);
  for (const invalidVoice of ['false', 0, 1, null, undefined]) {
    assert.equal(sanitizeTutorialVoiceEnabled(invalidVoice), true);
  }

  for (const validRate of [0.75, 1, 1.25, 1.5, 2]) {
    assert.equal(sanitizeTutorialSpeechRate(validRate), validRate);
  }
  for (const invalidRate of ['1.5', 0, 3, NaN, null, undefined]) {
    assert.equal(sanitizeTutorialSpeechRate(invalidRate), 1);
  }

  assert.deepEqual(sanitizeHideLockedOrMaxByTimeline(null), {});
  assert.deepEqual(sanitizeHideLockedOrMaxByTimeline([]), {});
  assert.deepEqual(
    sanitizeHideLockedOrMaxByTimeline({
      'timeline-1': true,
      'timeline-2': false,
      'timeline-3': 'true',
      'timeline-4': 'false',
      'timeline-5': 0,
      'timeline-6': 1,
      '': true,
      '   ': false,
      'timeline-7': true,
    }),
    { 'timeline-1': true, 'timeline-2': false, 'timeline-7': true },
  );

  assert.deepEqual(sanitizeCollapsedSections(null), {});
  assert.deepEqual(sanitizeCollapsedSections(['resources']), {});
  assert.deepEqual(
    sanitizeCollapsedSections({
      resources: true,
      refining: false,
      research: 'true',
      structures: 1,
      unknownSection: true,
      expeditions: true,
    }),
    { resources: true, expeditions: true },
  );
  // Migrates legacy collapsed 'refining' flag to 'crafting' unless 'crafting' is explicitly set
  assert.deepEqual(sanitizeCollapsedSections({ refining: true }), { crafting: true });
  assert.deepEqual(sanitizeCollapsedSections({ refining: true, crafting: false }), {});

  assert.deepEqual(sanitizeCollapsedSectionsByTimeline(null), {});
  assert.deepEqual(sanitizeCollapsedSectionsByTimeline(['timeline-1']), {});
  assert.deepEqual(
    sanitizeCollapsedSectionsByTimeline({
      '': { resources: true },
      '   ': { resources: true },
      'timeline-1': { resources: false, unknown: true },
      'timeline-2': 'invalid',
      'timeline-3': { timelines: true, workforce: true, bogus: true, research: false },
      'timeline-4': {},
    }),
    { 'timeline-3': { timelines: true, workforce: true }, 'timeline-4': {} },
  );

  // Explicit empty {} (all expanded) round-trips through saveUiPreferences/loadUiPreferences
  assert.equal(
    saveUiPreferences(
      { collapsedSectionsByTimeline: { 'timeline-1': {} } },
      storage,
    ),
    true,
  );
  assert.deepEqual(loadUiPreferences(storage)?.collapsedSectionsByTimeline, {
    'timeline-1': {},
  });

  assert.equal(sanitizeUiPreferences(null), null);
  assert.equal(sanitizeUiPreferences([]), null);
  assert.deepEqual(sanitizeUiPreferences({}), {
    hideLockedOrMaxByTimeline: {},
    collapsedSectionsByTimeline: {},
    jobQuantity: 1,
    craftQuantity: 1,
    compactMode: false,
    activeTab: 'settlement',
    tutorialVoiceEnabled: true,
    tutorialSpeechRate: 1,
  });
  assert.deepEqual(
    sanitizeUiPreferences({
      hideResearched: true,
      hideLockedOrMaxByTimeline: { 'timeline-1': 'true', 'timeline-2': false, 'timeline-3': 1 },
      collapsedSectionsByTimeline: {
        'timeline-1': { resources: false, unknown: true },
        'timeline-2': { settlementPanel: true, bogus: true },
      },
      jobQuantity: 99,
      craftQuantity: 99,
      compactMode: 'true',
      activeTab: 'invalid-tab',
      tutorialVoiceEnabled: 'false',
      tutorialSpeechRate: 4,
    }),
    {
      hideLockedOrMaxByTimeline: { 'timeline-2': false },
      collapsedSectionsByTimeline: { 'timeline-2': { settlementPanel: true } },
      jobQuantity: 1,
      craftQuantity: 1,
      compactMode: false,
      activeTab: 'settlement',
      tutorialVoiceEnabled: true,
      tutorialSpeechRate: 1,
    },
  );
  assert.deepEqual(
    sanitizeUiPreferences({
      hideLockedOrMaxByTimeline: ['timeline-1'],
      collapsedSectionsByTimeline: ['timeline-1'],
      jobQuantity: 'all',
      craftQuantity: 'all',
      compactMode: true,
      activeTab: 'research',
      tutorialVoiceEnabled: false,
      tutorialSpeechRate: 2,
    }),
    {
      hideLockedOrMaxByTimeline: {},
      collapsedSectionsByTimeline: {},
      jobQuantity: 'all',
      craftQuantity: 'all',
      compactMode: true,
      activeTab: 'research',
      tutorialVoiceEnabled: false,
      tutorialSpeechRate: 2,
    },
  );
  assert.deepEqual(
    sanitizeUiPreferences({
      hideLockedOrMaxByTimeline: { 'timeline-1': true, 'timeline-2': false, '': true },
      collapsedSectionsByTimeline: { 'timeline-1': { timelines: true } },
      jobQuantity: 5,
      craftQuantity: 25,
      compactMode: 1,
      activeTab: 'industry',
      extra: 'ignored',
    }),
    {
      hideLockedOrMaxByTimeline: { 'timeline-1': true, 'timeline-2': false },
      collapsedSectionsByTimeline: { 'timeline-1': { timelines: true } },
      jobQuantity: 5,
      craftQuantity: 25,
      compactMode: false,
      activeTab: 'industry',
      tutorialVoiceEnabled: true,
      tutorialSpeechRate: 1,
    },
  );
  assert.deepEqual(
    sanitizeUiPreferences({ hideLockedOrMaxByTimeline: { 'timeline-2': false } }),
    {
      hideLockedOrMaxByTimeline: { 'timeline-2': false },
      collapsedSectionsByTimeline: {},
      jobQuantity: 1,
      craftQuantity: 1,
      compactMode: false,
      activeTab: 'settlement',
      tutorialVoiceEnabled: true,
      tutorialSpeechRate: 1,
    },
  );

  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };
  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: { 'timeline-1': true } }, brokenStorage),
    false,
  );
  assert.equal(loadUiPreferences(brokenStorage), null);
  assert.equal(clearUiPreferences(brokenStorage), false);
  assert.equal(
    saveUiPreferences({ hideLockedOrMaxByTimeline: { 'timeline-1': true } }, null),
    false,
  );
  assert.equal(loadUiPreferences(null), null);
  assert.equal(clearUiPreferences(null), false);
});

test('saveTimelinesWorkspace and sanitizeTimelinesWorkspace preserve valid savedAt and strip invalid values', () => {
  const storage = createMemoryStorage();
  const baseWorkspace = {
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: {
          version: 1,
          tick: 10,
          resources: { food: 12 },
          buildings: { gardenPlot: 0 },
        },
      },
    ],
  };

  assert.equal(saveTimelinesWorkspace(baseWorkspace, storage, 1_700_000_123_456.7), true);
  const loaded = loadTimelinesWorkspace(storage);
  assert.equal(loaded.savedAt, 1_700_000_123_456);

  for (const invalidSavedAt of [-1, NaN, Infinity, '1234', null, undefined]) {
    const sanitized = sanitizeTimelinesWorkspace({ ...baseWorkspace, savedAt: invalidSavedAt });
    assert.equal('savedAt' in sanitized, false);
  }
});

test('sanitizeTimelinesWorkspace normalizes timeline names, clamps length, and falls back when blank', () => {
  const longName = `  ${'X'.repeat(MAX_TIMELINE_NAME_LENGTH + 10)}  `;
  const sanitized = sanitizeTimelinesWorkspace({
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 4,
    timelines: [
      {
        id: 'timeline-1',
        name: '  Space   Race\tRun ',
        state: { version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } },
      },
      {
        id: 'timeline-2',
        name: longName,
        state: { version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } },
      },
      {
        id: 'timeline-3',
        name: '   ',
        state: { version: 1, tick: 0, resources: { food: 12 }, buildings: { gardenPlot: 0 } },
      },
    ],
  });

  assert.equal(sanitized.timelines[0].name, 'Space Race Run');
  assert.equal(sanitized.timelines[1].name, 'X'.repeat(MAX_TIMELINE_NAME_LENGTH));
  assert.equal(sanitized.timelines[2].name, 'Timeline 3');
});

test('sanitizeState migrates pre-mining v1 saves, strips locked mine/miner, and clamps minerals to Barn cap', () => {
  const preMiningSave = {
    version: 1,
    tick: 300,
    resources: { food: 150, wood: 80, science: 120, stamina: 50, furs: 0, ivory: 0, whiteStags: 0 },
    buildings: { gardenPlot: 4, hut: 1, library: 1, barn: 1 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 0, hunter: 0 },
    technologies: { agriculture: true, archery: false },
  };
  const migrated = sanitizeState(preMiningSave);
  assert.equal(migrated.resources.minerals, 0);
  assert.equal(migrated.buildings.mine, 0);
  assert.equal(migrated.jobs.miner, 0);
  assert.equal(migrated.technologies.mining, false);

  const lockedMineReset = sanitizeState({
    version: 1,
    tick: 150,
    resources: { food: 100, wood: 50, minerals: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 0, mine: 3 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 2 },
    technologies: { agriculture: true, archery: false, mining: false },
  });
  assert.equal(lockedMineReset.buildings.mine, 0);
  assert.equal(lockedMineReset.jobs.miner, 0);
  assert.equal(lockedMineReset.resources.minerals, 250);

  const unlockedWithBarn = sanitizeState({
    version: 1,
    tick: 250,
    resources: { food: 100, wood: 50, minerals: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 1, barn: 1, mine: 2 },
    jobs: { woodcutter: 0, scholar: 0, farmer: 0, hunter: 0, miner: 2 },
    technologies: { agriculture: true, archery: false, mining: true },
  });
  assert.equal(unlockedWithBarn.buildings.mine, 2);
  assert.equal(unlockedWithBarn.jobs.miner, 2);
  assert.equal(unlockedWithBarn.resources.minerals, 500);
});

test('sanitizeState migrates pre-metalWorking saves, strips locked smelter/activeBuildings, and clamps activeBuildings to owned', () => {
  const preMetalSave = {
    version: 1,
    tick: 400,
    resources: { food: 150, wood: 80, minerals: 100, science: 200, stamina: 50, furs: 0, ivory: 0, whiteStags: 0 },
    buildings: { gardenPlot: 4, hut: 1, library: 2, barn: 1, mine: 1 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: false, mining: true },
  };
  const migrated = sanitizeState(preMetalSave);
  assert.equal(migrated.resources.iron, 0);
  assert.equal(migrated.buildings.smelter, 0);
  assert.deepEqual(migrated.activeBuildings, {
    smelter: 0,
    mint: 0,
    steamworks: 0,
    calciner: 0,
    magneto: 0,
    accelerator: 0,
    reactor: 0,
    orbitalRefinery: 0,
    antimatterContainment: 0,
    chronoForge: 0,
  });
  assert.equal(migrated.technologies.metalWorking, false);

  const lockedSmelterReset = sanitizeState({
    version: 1,
    tick: 500,
    resources: { food: 100, wood: 50, minerals: 100, iron: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 0, mine: 1, smelter: 3 },
    activeBuildings: { smelter: 2 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: false },
  });
  assert.equal(lockedSmelterReset.buildings.smelter, 0);
  assert.deepEqual(lockedSmelterReset.activeBuildings, {
    smelter: 0,
    mint: 0,
    steamworks: 0,
    calciner: 0,
    magneto: 0,
    accelerator: 0,
    reactor: 0,
    orbitalRefinery: 0,
    antimatterContainment: 0,
    chronoForge: 0,
  });
  assert.equal(lockedSmelterReset.resources.iron, 50);

  const clampedActive = sanitizeState({
    version: 1,
    tick: 600,
    resources: { food: 100, wood: 50, minerals: 100, iron: 999 },
    buildings: { gardenPlot: 2, hut: 1, library: 2, barn: 1, mine: 1, smelter: 2 },
    activeBuildings: { smelter: 9 },
    technologies: { agriculture: true, archery: false, mining: true, metalWorking: true },
  });
  assert.equal(clampedActive.buildings.smelter, 2);
  assert.deepEqual(clampedActive.activeBuildings, {
    smelter: 2,
    mint: 0,
    steamworks: 0,
    calciner: 0,
    magneto: 0,
    accelerator: 0,
    reactor: 0,
    orbitalRefinery: 0,
    antimatterContainment: 0,
    chronoForge: 0,
  });
  assert.equal(clampedActive.resources.iron, 100);
});

test('sanitizeState migrates pre-animalHusbandry saves, strips locked pastures, and preserves unlocked pasture counts', () => {
  const preAnimalHusbandrySave = {
    version: 1,
    tick: 450,
    resources: { food: 150, wood: 80, minerals: 100, iron: 10, science: 200, stamina: 50, furs: 0, ivory: 0, whiteStags: 1.2 },
    buildings: { gardenPlot: 4, hut: 1, library: 2, barn: 1, mine: 1, smelter: 0 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: true, mining: true, metalWorking: false },
  };
  const migrated = sanitizeState(preAnimalHusbandrySave);
  assert.equal(migrated.technologies.animalHusbandry, false);
  assert.equal(migrated.buildings.pasture, 0);
  assert.equal(migrated.buildings.stagPasture, 0);
  assert.equal(migrated.resources.whiteStags, 1.2);

  // Locked pasture and stagPasture reset to 0 when prerequisites are unmet
  const lockedPastures = sanitizeState({
    ...preAnimalHusbandrySave,
    buildings: { ...preAnimalHusbandrySave.buildings, pasture: 3, stagPasture: 2 },
    technologies: { agriculture: true, archery: false, animalHusbandry: false, mining: true, metalWorking: false },
  });
  assert.equal(lockedPastures.buildings.pasture, 0);
  assert.equal(lockedPastures.buildings.stagPasture, 0);

  // stagPasture stays locked if animalHusbandry is true but archery is false
  const onlyAnimalHusbandry = sanitizeState({
    ...preAnimalHusbandrySave,
    buildings: { ...preAnimalHusbandrySave.buildings, pasture: 3, stagPasture: 2 },
    technologies: { agriculture: true, archery: false, animalHusbandry: true, mining: true, metalWorking: false },
  });
  assert.equal(onlyAnimalHusbandry.buildings.pasture, 3);
  assert.equal(onlyAnimalHusbandry.buildings.stagPasture, 0);

  // Unlocked pasture and stagPasture counts are preserved on round-trip
  const unlockedBoth = sanitizeState({
    ...preAnimalHusbandrySave,
    buildings: { ...preAnimalHusbandrySave.buildings, pasture: 4, stagPasture: 2 },
    technologies: { agriculture: true, archery: true, animalHusbandry: true, mining: true, metalWorking: false },
  });
  assert.equal(unlockedBoth.buildings.pasture, 4);
  assert.equal(unlockedBoth.buildings.stagPasture, 2);
});

test('sanitizeState migrates pre-mathematics saves, strips locked academies, and preserves unlocked academy counts', () => {
  const preMathematicsSave = {
    version: 1,
    tick: 500,
    resources: {
      food: 150,
      wood: 80,
      minerals: 100,
      iron: 10,
      science: 900,
      stamina: 50,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
    },
    buildings: { gardenPlot: 4, hut: 1, library: 2, barn: 1, pasture: 0, stagPasture: 0, mine: 1, smelter: 0 },
    activeBuildings: { smelter: 0 },
    jobs: { woodcutter: 1, scholar: 0, farmer: 0, hunter: 0, miner: 1 },
    technologies: { agriculture: true, archery: true, animalHusbandry: true, mining: true, metalWorking: false },
  };
  const migrated = sanitizeState(preMathematicsSave);
  assert.equal(migrated.technologies.mathematics, false);
  assert.equal(migrated.buildings.academy, 0);
  assert.equal(migrated.resources.science, 400); // clamped to 2 libraries (400)

  // Locked academy resets to 0 when mathematics is false and does not inflate science cap
  const lockedAcademy = sanitizeState({
    ...preMathematicsSave,
    resources: { ...preMathematicsSave.resources, science: 900 },
    buildings: { ...preMathematicsSave.buildings, academy: 2 },
    technologies: { ...preMathematicsSave.technologies, mathematics: false, construction: false, engineering: false },
  });
  assert.equal(lockedAcademy.buildings.academy, 0);
  assert.equal(lockedAcademy.resources.science, 400);

  // Unlocked academy count is preserved and its +500 science cap bonus is respected
  const unlockedAcademy = sanitizeState({
    ...preMathematicsSave,
    resources: { ...preMathematicsSave.resources, science: 1200 },
    buildings: { ...preMathematicsSave.buildings, academy: 2 },
    technologies: { ...preMathematicsSave.technologies, mathematics: true },
  });
  assert.equal(unlockedAcademy.buildings.academy, 2);
  assert.equal(unlockedAcademy.resources.science, 1200); // 2 libraries (400) + 2 academies (1000) = 1400 cap
});

test('sanitizeState migrates pre-construction saves, strips locked log houses and lumber mills, and preserves unlocked counts', () => {
  const preConstructionSave = {
    version: 1,
    tick: 800,
    resources: {
      food: 300,
      wood: 250,
      minerals: 300,
      iron: 50,
      science: 1000,
      stamina: 230,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
    },
    buildings: {
      gardenPlot: 6,
      hut: 1, // 2 settlers, +50 stamina cap -> 150 stamina cap
      library: 2,
      barn: 1,
      pasture: 0,
      stagPasture: 0,
      mine: 2,
      smelter: 1,
      academy: 2,
    },
    activeBuildings: { smelter: 1 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 1, hunter: 0, miner: 1 },
    technologies: {
      agriculture: true,
      archery: true,
      animalHusbandry: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
    },
  };

  const migrated = sanitizeState(preConstructionSave);
  assert.equal(migrated.technologies.construction, false);
  assert.equal(migrated.buildings.logHouse, 0);
  assert.equal(migrated.buildings.lumberMill, 0);
  assert.equal(migrated.resources.stamina, 150); // clamped to 100 base + 1 hut (50)
  assert.deepEqual(migrated.jobs, {
    woodcutter: 1,
    scholar: 1,
    farmer: 0, // clamped to 2 settlers from 1 hut
    hunter: 0,
    miner: 0,
    priest: 0,
    geologist: 0,
    engineer: 0,
  });

  // Locked logHouse and lumberMill reset to 0 when construction is false and do not grant housing or stamina cap
  const lockedConstruction = sanitizeState({
    ...preConstructionSave,
    buildings: { ...preConstructionSave.buildings, logHouse: 2, lumberMill: 2 },
    technologies: { ...preConstructionSave.technologies, construction: false },
  });
  assert.equal(lockedConstruction.buildings.logHouse, 0);
  assert.equal(lockedConstruction.buildings.lumberMill, 0);
  assert.equal(lockedConstruction.resources.stamina, 150);
  assert.equal(lockedConstruction.jobs.farmer, 0);

  // Unlocked logHouse and lumberMill counts are preserved, and logHouse grants +1 settler and +50 stamina cap
  const unlockedConstruction = sanitizeState({
    ...preConstructionSave,
    buildings: { ...preConstructionSave.buildings, logHouse: 2, lumberMill: 2 },
    technologies: { ...preConstructionSave.technologies, construction: true },
  });
  assert.equal(unlockedConstruction.buildings.logHouse, 2);
  assert.equal(unlockedConstruction.buildings.lumberMill, 2);
  assert.equal(unlockedConstruction.resources.stamina, 230); // cap = 100 + 50 (1 hut) + 100 (2 logHouses) = 250
  assert.deepEqual(unlockedConstruction.jobs, {
    woodcutter: 1,
    scholar: 1,
    farmer: 1, // 4 total settlers (2 hut + 2 logHouse)
    hunter: 0,
    miner: 1,
    priest: 0,
    geologist: 0,
    engineer: 0,
  });
});

test('sanitizeState migrates pre-engineering saves, strips locked aqueducts, and preserves unlocked counts', () => {
  const preEngineeringSave = {
    version: 1,
    tick: 1200,
    resources: {
      food: 400,
      wood: 300,
      minerals: 350,
      iron: 60,
      science: 1200,
      stamina: 150,
      furs: 0,
      ivory: 0,
      whiteStags: 0,
    },
    buildings: {
      gardenPlot: 6,
      hut: 1,
      library: 2,
      barn: 1,
      pasture: 0,
      stagPasture: 0,
      mine: 2,
      smelter: 1,
      academy: 2,
      logHouse: 1,
      lumberMill: 1,
    },
    activeBuildings: { smelter: 1 },
    jobs: { woodcutter: 1, scholar: 1, farmer: 1, hunter: 0, miner: 0 },
    technologies: {
      agriculture: true,
      archery: true,
      animalHusbandry: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
    },
  };

  const migrated = sanitizeState(preEngineeringSave);
  assert.equal(migrated.technologies.engineering, false);
  assert.equal(migrated.buildings.aqueduct, 0);

  // Locked aqueduct resets to 0 when engineering is false
  const lockedEngineering = sanitizeState({
    ...preEngineeringSave,
    buildings: { ...preEngineeringSave.buildings, aqueduct: 3 },
    technologies: { ...preEngineeringSave.technologies, engineering: false },
  });
  assert.equal(lockedEngineering.buildings.aqueduct, 0);

  // Unlocked aqueduct count is preserved when engineering is true
  const unlockedEngineering = sanitizeState({
    ...preEngineeringSave,
    buildings: { ...preEngineeringSave.buildings, aqueduct: 3 },
    technologies: { ...preEngineeringSave.technologies, engineering: true },
  });
  assert.equal(unlockedEngineering.buildings.aqueduct, 3);
});

test('sanitizeState and sanitizeAutoplayConfig migrate saves missing upgrades, warehouse, writing, and currency', () => {
  const legacySave = {
    version: 1,
    tick: 1500,
    resources: { food: 400, wood: 300, minerals: 300, iron: 50, science: 1000, gold: 99, culture: 99, beam: 12.5 },
    buildings: {
      gardenPlot: 6,
      hut: 2,
      library: 2,
      barn: 1,
      workshop: 2,
      warehouse: 2,
      amphitheatre: 2,
      tradepost: 2,
    },
    technologies: {
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: false,
      writing: false,
      currency: false,
    },
    upgrades: {
      foodEnrichment: true,
      mineralHoes: true,
      ironHoes: false,
      expandedBarns: true,
      reinforcedBarns: true,
    },
  };

  const migrated = sanitizeState(legacySave);
  assert.equal(migrated.buildings.workshop, 2);
  assert.equal(migrated.buildings.warehouse, 0);
  assert.equal(migrated.buildings.amphitheatre, 0);
  assert.equal(migrated.buildings.tradepost, 0);
  assert.equal(migrated.upgrades.foodEnrichment, true);
  assert.equal(migrated.upgrades.mineralHoes, true);
  assert.equal(migrated.upgrades.expandedBarns, true);
  // reinforcedBarns requires construction: true, so it is stripped
  assert.equal(migrated.upgrades.reinforcedBarns, false);
  // Gold cap without Tradepost: base 10 + Barn 1 * 10 * 1.75 (expandedBarns) = 27.5
  assert.equal(migrated.resources.gold, 27.5);
  assert.equal(migrated.resources.culture, 0);
  assert.equal(migrated.resources.beam, 12.5);

  // Without workshop: 1, even agriculture-unlocked upgrades are stripped
  const noWorkshop = sanitizeState({
    ...legacySave,
    buildings: { ...legacySave.buildings, workshop: 0 },
  });
  assert.equal(noWorkshop.upgrades.foodEnrichment, false);
  assert.equal(noWorkshop.upgrades.mineralHoes, false);
  assert.equal(noWorkshop.upgrades.expandedBarns, false);

  // Valid unlocked warehouse + writing + currency + goldOre + expanded/reinforcedBarns preserve counts and caps
  const advanced = sanitizeState({
    ...legacySave,
    technologies: {
      ...legacySave.technologies,
      construction: true,
      writing: true,
      currency: true,
    },
    upgrades: {
      ...legacySave.upgrades,
      goldOre: true,
      reinforcedBarns: true,
    },
  });
  assert.equal(advanced.buildings.warehouse, 2);
  assert.equal(advanced.buildings.amphitheatre, 2);
  assert.equal(advanced.buildings.tradepost, 2);
  assert.equal(advanced.upgrades.reinforcedBarns, true);
  assert.equal(advanced.resources.gold, 99);
  assert.equal(advanced.resources.culture, 99);

  // Legacy autoplay without upgrades section initializes all upgrades to false safely
  const legacyAuto = sanitizeAutoplayConfig({
    buildings: { workshop: true },
    upgrades: { mineralHoes: true, unknownUpgrade: true },
  });
  assert.equal(legacyAuto.buildings.workshop, true);
  assert.equal(legacyAuto.upgrades.mineralHoes, true);
  assert.equal(legacyAuto.upgrades.ironHoes, false);
  assert.equal('unknownUpgrade' in legacyAuto.upgrades, false);
});

test('sanitizeState preserves Philosophy, Temple, Compendium, and Compendium-boosted Science cap across save/load', () => {
  const prePhilosophySave = {
    version: 1,
    tick: 2400,
    resources: { food: 300, science: 500, compendium: 10 },
    buildings: { hut: 1, library: 2, workshop: 1, temple: 3 },
    technologies: { agriculture: true, mining: true, metalWorking: true, mathematics: true, writing: true },
    upgrades: { goldOre: true },
  };

  // Missing philosophy tech -> philosophy defaults to false and locked temple is stripped
  const lockedTemple = sanitizeState(prePhilosophySave);
  assert.equal(lockedTemple.technologies.philosophy, false);
  assert.equal(lockedTemple.buildings.temple, 0);
  // 2 Libraries = 400 Science cap; 10 Compendiums = +100 -> total 500 Science preserved
  assert.equal(lockedTemple.resources.science, 500);
  assert.equal(lockedTemple.resources.compendium, 10);

  // Missing goldOre upgrade -> locked temple is still stripped even with philosophy: true
  const missingGoldOre = sanitizeState({
    ...prePhilosophySave,
    technologies: { ...prePhilosophySave.technologies, philosophy: true },
    upgrades: { goldOre: false },
  });
  assert.equal(missingGoldOre.technologies.philosophy, true);
  assert.equal(missingGoldOre.buildings.temple, 0);

  // Both philosophy and goldOre present -> temple count preserved; science clamped at buildingCap + compendiumBonus
  // 2 Libraries = 400 building Science cap; 100 Compendiums raw = +1000, capped at +100% (+400) -> max 800
  const boostedSave = sanitizeState({
    ...prePhilosophySave,
    resources: { ...prePhilosophySave.resources, science: 950, compendium: 100 },
    technologies: { ...prePhilosophySave.technologies, philosophy: true },
  });
  assert.equal(boostedSave.buildings.temple, 3);
  assert.equal(boostedSave.resources.compendium, 100);
  assert.equal(boostedSave.resources.science, 800);
});

test('sanitizeState and sanitizeAutoplayConfig migrate pre-Machinery saves, strip locked Machinery upgrades, and clamp Coal', () => {
  const preMachinerySave = {
    version: 1,
    tick: 3000,
    resources: { food: 400, coal: 500, steel: 12, gear: 4 },
    buildings: { hut: 2, workshop: 1, barn: 1, warehouse: 1 },
    technologies: {
      agriculture: true,
      mining: true,
      metalWorking: true,
      mathematics: true,
      construction: true,
      engineering: true,
    },
    upgrades: {
      deepMining: true,
      ironwoodHuts: true, // locked without machinery: true
      reinforcedWarehouses: true, // locked without machinery + reinforcedBarns
    },
  };

  // Missing machinery -> defaults to false, locked Machinery upgrades stripped, Coal clamped to 60 + 50 + 30 = 140
  const migrated = sanitizeState(preMachinerySave);
  assert.equal(migrated.technologies.machinery, false);
  assert.equal(migrated.upgrades.deepMining, true);
  assert.equal(migrated.upgrades.coalFurnace, false);
  assert.equal(migrated.upgrades.ironwoodHuts, false);
  assert.equal(migrated.upgrades.reinforcedWarehouses, false);
  assert.equal(migrated.resources.coal, 140);
  assert.equal(migrated.resources.steel, 12);
  assert.equal(migrated.resources.gear, 4);

  // With machinery + reinforcedBarns + expandedBarns present: reinforcedWarehouses preserved,
  // Coal cap = 60 + 50*2.55 (Barn) + 30*3.55 (Warehouse) = 294
  const advanced = sanitizeState({
    ...preMachinerySave,
    technologies: { ...preMachinerySave.technologies, machinery: true },
    upgrades: {
      ...preMachinerySave.upgrades,
      expandedBarns: true,
      reinforcedBarns: true,
    },
  });
  assert.equal(advanced.technologies.machinery, true);
  assert.equal(advanced.upgrades.ironwoodHuts, true);
  assert.equal(advanced.upgrades.reinforcedWarehouses, true);
  assert.equal(advanced.resources.coal, 294);

  // Legacy autoplay without new recipe/tech/upgrade flags initializes them cleanly to false
  const auto = sanitizeAutoplayConfig({
    recipes: { craftPlate: true },
    technologies: { engineering: true },
    upgrades: { deepMining: true },
  });
  assert.equal(auto.recipes.craftSteel, false);
  assert.equal(auto.recipes.craftGear, false);
  assert.equal(auto.technologies.machinery, false);
  assert.equal(auto.upgrades.deepMining, true);
  assert.equal(auto.upgrades.ironwoodHuts, false);
});

test('sanitizeState preserves precision safely for large resources (> 1e9) and preserves resource-gated unlocks', () => {
  const large = sanitizeState({
    version: 1,
    tick: 100,
    resources: { furs: 12345678901.123456, wood: 10 },
    buildings: { hut: 1 },
  });
  assert.equal(large.resources.furs, 12345678901.123);
  assert.equal(large.buildings.hut, 1);

  // Resource-gated hut when wood >= 1 is preserved on load
  const gatedHut = sanitizeState({
    version: 1,
    tick: 5,
    resources: { wood: 1 },
    buildings: { hut: 1 },
  });
  assert.equal(gatedHut.buildings.hut, 1);
});

test('Wave 1 storage migration initializes faith, buffs, doctrines, civic, and activeTab cleanly', () => {
  const preWave1Save = {
    version: 1,
    tick: 500,
    resources: { food: 200, faith: 999 },
    buildings: { gardenPlot: 4, chapel: 2 },
    technologies: { theology: false },
  };
  const migrated = sanitizeState(preWave1Save);
  assert.deepEqual(migrated.faith, makeFaith());
  assert.deepEqual(migrated.buffs, makeBuffs());
  // Locked chapel stripped and faith clamped to base 100
  assert.equal(migrated.buildings.chapel, 0);
  assert.equal(migrated.resources.faith, 100);

  const unlockedWave1 = sanitizeState({
    version: 1,
    tick: 500,
    resources: { food: 200, faith: 220 },
    buildings: { gardenPlot: 4, library: 2, temple: 2, chapel: 2 },
    technologies: { writing: true, drama: true, philosophy: true, theology: true },
    faith: { devotion: 1500, tenets: { solarChant: true, bogus: true } },
    buffs: { festivalUntilTick: 12000 },
  });
  assert.equal(unlockedWave1.buildings.chapel, 2);
  assert.equal(unlockedWave1.resources.faith, 220);
  assert.equal(unlockedWave1.faith.devotion, 1500);
  assert.equal(unlockedWave1.faith.tenets.solarChant, true);
  assert.equal(unlockedWave1.faith.tenets.bogus, undefined);
  assert.equal(unlockedWave1.buffs.festivalUntilTick, 500 + 3600);

  assert.equal(sanitizeWorkspaceTab('faith'), 'faith');
  assert.equal(sanitizeWorkspaceTab('bogus'), 'settlement');
  const autoMigrated = sanitizeAutoplayConfig({ civic: { holdFestival: true }, doctrines: { solarChant: true } });
  assert.equal(autoMigrated.civic.holdFestival, true);
  assert.equal(autoMigrated.civic.consecrateFaith, false);
  assert.equal(autoMigrated.doctrines.solarChant, true);
  assert.equal(autoMigrated.doctrines.harvestBlessing, false);
});

test('Wave 2 storage migration initializes diplomacy, strips locked polities, and clamps over-capacity tradeShips', () => {
  const preWave2Save = {
    version: 1,
    tick: 900,
    resources: { food: 300, titanium: 90 },
    buildings: { gardenPlot: 4, harbor: 1, tradeShip: 5 }, // 1 harbor only holds 3 tradeShips without cargoHolds
    technologies: { engineering: true, currency: true, navigation: true },
    diplomacy: {
      polities: {
        mountainClans: { discovered: true, embassies: 2, trades: 5 }, // locked without tradepost
        maritimeLeague: { discovered: true, embassies: 1, trades: 3 }, // unlocked by navigation + harbor=1
      },
    },
  };
  const migrated = sanitizeState(preWave2Save);
  assert.equal(migrated.buildings.harbor, 1);
  assert.equal(migrated.buildings.tradeShip, 3);
  assert.equal(migrated.resources.titanium, 82.5);
  assert.deepEqual(migrated.diplomacy.polities.mountainClans, {
    discovered: false,
    embassies: 0,
    trades: 0,
  });
  assert.deepEqual(migrated.diplomacy.polities.maritimeLeague, {
    discovered: true,
    embassies: 1,
    trades: 3,
  });

  assert.equal(sanitizeWorkspaceTab('trade'), 'trade');
  const auto = sanitizeAutoplayConfig({
    diplomacy: { maritimeLeague: true },
    trades: { caravanConfederacy: true },
  });
  assert.equal(auto.diplomacy.maritimeLeague, true);
  assert.equal(auto.diplomacy.mountainClans, false);
  assert.equal(auto.embassies.maritimeLeague, false);
  assert.equal(auto.trades.caravanConfederacy, true);
});

test('Wave 3 storage migration initializes oil, industrial goods, geologist, strips locked Wave 3 items, and clamps activeBuildings and oil', () => {
  const preWave3Save = {
    version: 1,
    tick: 1200,
    resources: { food: 400, oil: 500, alloy: 4 },
    buildings: {
      gardenPlot: 6,
      tradepost: 1,
      quarry: 2,
      mint: 3,
      oilWell: 1,
      steamworks: 2,
      calciner: 1,
      factory: 2, // locked without industrialization
    },
    activeBuildings: {
      smelter: 0,
      mint: 5, // clamped to 3
      steamworks: 4, // stripped (electricity false)
      calciner: 1, // stripped (metallurgy false)
    },
    jobs: {
      woodcutter: 0,
      geologist: 2, // stripped (chemistry false)
    },
    technologies: {
      agriculture: true,
      currency: true,
      chemistry: false,
    },
    upgrades: {
      pneumaticDrills: true, // stripped
    },
  };
  const lockedMigrated = sanitizeState(preWave3Save);
  assert.equal(lockedMigrated.buildings.quarry, 0);
  assert.equal(lockedMigrated.buildings.mint, 0);
  assert.equal(lockedMigrated.buildings.oilWell, 0);
  assert.equal(lockedMigrated.buildings.steamworks, 0);
  assert.equal(lockedMigrated.buildings.factory, 0);
  assert.equal(lockedMigrated.activeBuildings.mint, 0);
  assert.equal(lockedMigrated.activeBuildings.steamworks, 0);
  assert.equal(lockedMigrated.jobs.geologist, 0);
  assert.equal(lockedMigrated.upgrades.pneumaticDrills, false);
  assert.equal(lockedMigrated.resources.oil, 150); // clamped to base cap 150
  assert.equal(lockedMigrated.resources.alloy, 4);
  assert.equal(lockedMigrated.resources.concrete, 0);
  assert.equal(lockedMigrated.resources.kerosene, 0);

  const unlockedWave3 = sanitizeState({
    ...preWave3Save,
    buildings: {
      ...preWave3Save.buildings,
      hut: 2, // 4 settlers
      workshop: 1,
    },
    technologies: {
      agriculture: true,
      currency: true,
      chemistry: true,
      electricity: true,
      metallurgy: true,
    },
    upgrades: {
      pneumaticDrills: true,
    },
  });
  assert.equal(unlockedWave3.buildings.quarry, 2);
  assert.equal(unlockedWave3.buildings.mint, 3);
  assert.equal(unlockedWave3.buildings.oilWell, 1);
  assert.equal(unlockedWave3.buildings.steamworks, 2);
  assert.equal(unlockedWave3.buildings.calciner, 1);
  assert.equal(unlockedWave3.buildings.factory, 0);
  assert.equal(unlockedWave3.activeBuildings.mint, 3);
  assert.equal(unlockedWave3.activeBuildings.steamworks, 2);
  assert.equal(unlockedWave3.activeBuildings.calciner, 1);
  assert.equal(unlockedWave3.jobs.geologist, 2);
  assert.equal(unlockedWave3.upgrades.pneumaticDrills, true);
  assert.equal(unlockedWave3.resources.oil, 300); // 150 base + 150 oilWell

  const auto = sanitizeAutoplayConfig({
    buildings: { quarry: true, factory: true },
    activeBuildings: { steamworks: true, magneto: true },
    recipes: { craftAlloy: true },
    jobs: { geologist: true },
  });
  assert.equal(auto.buildings.quarry, true);
  assert.equal(auto.buildings.factory, true);
  assert.equal(auto.buildings.mint, false);
  assert.equal(auto.activeBuildings.steamworks, true);
  assert.equal(auto.activeBuildings.magneto, true);
  assert.equal(auto.activeBuildings.calciner, false);
  assert.equal(auto.recipes.craftAlloy, true);
  assert.equal(auto.recipes.craftKerosene, false);
  assert.equal(auto.jobs.geologist, true);
});

test('Wave 4 storage migration initializes starchart, uranium, engineer, strips locked Wave 4 items, and clamps uranium & activeBuildings', () => {
  const preWave4Save = {
    version: 1,
    tick: 2400,
    resources: { food: 400, starchart: 12.5, uranium: 120 },
    buildings: {
      gardenPlot: 6,
      hut: 2,
      workshop: 1,
      oilWell: 1,
      calciner: 1,
      observatory: 2,
      vault: 1,
      accelerator: 2,
      reactor: 2,
    },
    activeBuildings: {
      accelerator: 5, // clamped to 2 when unlocked, 0 when locked
      reactor: 4,
    },
    jobs: {
      woodcutter: 0,
      engineer: 2,
    },
    technologies: {
      agriculture: true,
      chemistry: true,
      electricity: true,
      metallurgy: true,
      theology: true,
      industrialization: true,
      combustion: true,
      astronomy: false,
      acoustics: false,
      physics: false,
      nuclearFission: false,
      robotics: false,
    },
    upgrades: {
      lunarTelemetry: true,
      thoriumEnrichment: true,
    },
  };

  const lockedMigrated = sanitizeState(preWave4Save);
  assert.equal(lockedMigrated.buildings.observatory, 0);
  assert.equal(lockedMigrated.buildings.vault, 0);
  assert.equal(lockedMigrated.buildings.accelerator, 0);
  assert.equal(lockedMigrated.buildings.reactor, 0);
  assert.equal(lockedMigrated.activeBuildings.accelerator, 0);
  assert.equal(lockedMigrated.activeBuildings.reactor, 0);
  assert.equal(lockedMigrated.jobs.engineer, 0);
  assert.equal(lockedMigrated.upgrades.lunarTelemetry, false);
  assert.equal(lockedMigrated.upgrades.thoriumEnrichment, false);
  assert.equal(lockedMigrated.resources.starchart, 12.5);
  assert.equal(lockedMigrated.resources.uranium, 50); // clamped to base cap 50

  const unlockedWave4 = sanitizeState({
    ...preWave4Save,
    technologies: {
      ...preWave4Save.technologies,
      astronomy: true,
      acoustics: true,
      physics: true,
      nuclearFission: true,
      robotics: true,
    },
  });
  assert.equal(unlockedWave4.buildings.observatory, 2);
  assert.equal(unlockedWave4.buildings.vault, 1);
  assert.equal(unlockedWave4.buildings.accelerator, 2);
  assert.equal(unlockedWave4.buildings.reactor, 2);
  assert.equal(unlockedWave4.activeBuildings.accelerator, 2);
  assert.equal(unlockedWave4.activeBuildings.reactor, 2);
  assert.equal(unlockedWave4.jobs.engineer, 2);
  assert.equal(unlockedWave4.upgrades.lunarTelemetry, true);
  assert.equal(unlockedWave4.upgrades.thoriumEnrichment, true);
  // Uranium cap = 50 base + 50 (1 vault) + 50 (2 accelerators) + 100 (2 reactors) = 250 -> 120 preserved
  assert.equal(unlockedWave4.resources.uranium, 120);

  const auto = sanitizeAutoplayConfig({
    buildings: { observatory: true, reactor: true },
    activeBuildings: { accelerator: true, reactor: true },
    jobs: { engineer: true },
    expeditions: { skySurvey: true },
  });
  assert.equal(auto.buildings.observatory, true);
  assert.equal(auto.buildings.reactor, true);
  assert.equal(auto.buildings.vault, false);
  assert.equal(auto.activeBuildings.accelerator, true);
  assert.equal(auto.activeBuildings.reactor, true);
  assert.equal(auto.jobs.engineer, true);
  assert.equal(auto.expeditions.skySurvey, true);
});

test('Wave 5 storage migration initializes space slice, strips locked space entities, clamps resources/activeBuildings, and sanitizes autoplay.spaceMissions', () => {
  const preWave5Save = {
    version: 1,
    tick: 5000,
    resources: { food: 400, helion: 350, exoticIsotope: 42, antimatter: 80 },
    buildings: {
      gardenPlot: 6,
      hut: 2,
      workshop: 1,
      observatory: 1,
      factory: 1,
      spaceport: 1,
      satellite: 2,
      lunarOutpost: 2,
      cryoStorage: 1,
      orbitalRefinery: 2,
      antimatterContainment: 2,
    },
    activeBuildings: {
      orbitalRefinery: 5,
      antimatterContainment: 4,
    },
    technologies: {
      agriculture: true,
      chemistry: true,
      astronomy: true,
      industrialization: true,
      combustion: true,
      physics: true,
      nuclearFission: true,
      particlePhysics: true,
      rocketry: false,
      orbitalEngineering: false,
      deepSpacePropulsion: false,
      exoticPhysics: false,
    },
    upgrades: {
      orbitalAssembly: true,
      cryoInsulation: true,
    },
    space: {
      missions: {
        lowOrbitMission: true,
        lunarMission: true,
        redPlanetMission: true,
        outerGiantsMission: false,
      },
    },
  };

  // Without Rocketry, all Space missions, buildings, and upgrades are stripped and resources clamp to base caps
  const lockedMigrated = sanitizeState(preWave5Save);
  assert.deepEqual(lockedMigrated.space, makeSpace());
  assert.equal(lockedMigrated.buildings.spaceport, 0);
  assert.equal(lockedMigrated.buildings.satellite, 0);
  assert.equal(lockedMigrated.buildings.lunarOutpost, 0);
  assert.equal(lockedMigrated.buildings.orbitalRefinery, 0);
  assert.equal(lockedMigrated.activeBuildings.orbitalRefinery, 0);
  assert.equal(lockedMigrated.upgrades.orbitalAssembly, false);
  assert.equal(lockedMigrated.upgrades.cryoInsulation, false);
  assert.equal(lockedMigrated.resources.helion, 50);
  assert.equal(lockedMigrated.resources.exoticIsotope, 42);
  assert.equal(lockedMigrated.resources.antimatter, 25);

  // When prerequisites are met, valid space progression survives with activeBuildings clamped and Cryo cap applied
  const unlockedWave5 = sanitizeState({
    ...preWave5Save,
    technologies: {
      ...preWave5Save.technologies,
      rocketry: true,
      orbitalEngineering: true,
      deepSpacePropulsion: true,
      exoticPhysics: true,
    },
  });
  assert.deepEqual(unlockedWave5.space, {
    missions: {
      lowOrbitMission: true,
      lunarMission: true,
      redPlanetMission: true,
      outerGiantsMission: false,
    },
  });
  assert.equal(unlockedWave5.buildings.spaceport, 1);
  assert.equal(unlockedWave5.buildings.satellite, 2);
  assert.equal(unlockedWave5.buildings.lunarOutpost, 2);
  assert.equal(unlockedWave5.buildings.cryoStorage, 1);
  assert.equal(unlockedWave5.buildings.orbitalRefinery, 2);
  // outerGiantsMission is false, so deep-space antimatterContainment stays stripped
  assert.equal(unlockedWave5.buildings.antimatterContainment, 0);
  assert.equal(unlockedWave5.activeBuildings.orbitalRefinery, 2);
  assert.equal(unlockedWave5.activeBuildings.antimatterContainment, 0);
  assert.equal(unlockedWave5.upgrades.orbitalAssembly, true);
  assert.equal(unlockedWave5.upgrades.cryoInsulation, true);
  // lunarOutpost: 2 + cryoStorage: 1 with orbitalAssembly + cryoInsulation boosts -> helion cap 274.125;
  // antimatter base 25 * 1.075 = 26.875
  assert.equal(unlockedWave5.resources.helion, 274.125);
  assert.equal(unlockedWave5.resources.antimatter, 26.875);

  const auto = sanitizeAutoplayConfig({
    buildings: { spaceport: true, cryoStorage: true },
    activeBuildings: { orbitalRefinery: true, antimatterContainment: true },
    spaceMissions: { lowOrbitMission: true, outerGiantsMission: true },
  });
  assert.equal(auto.buildings.spaceport, true);
  assert.equal(auto.buildings.cryoStorage, true);
  assert.equal(auto.buildings.solarArray, false);
  assert.equal(auto.activeBuildings.orbitalRefinery, true);
  assert.equal(auto.activeBuildings.antimatterContainment, true);
  assert.equal(auto.spaceMissions.lowOrbitMission, true);
  assert.equal(auto.spaceMissions.lunarMission, false);
  assert.equal(auto.spaceMissions.outerGiantsMission, true);
});

test('Wave 6 v1 -> v2 storage migration backfills meta stats/achievements, strips locked perks/cosmetics, and clamps Frugal Stores', () => {
  // 1. v1 save without meta upgrades cleanly to v2 and backfills population/era achievements
  const v1Save = {
    version: 1,
    tick: 12_000,
    resources: { food: 500 },
    buildings: { gardenPlot: 4, hut: 5 }, // 10 pop -> firstSettlement
    technologies: { agriculture: true, construction: true, engineering: true }, // Era IV -> mechanizedAge
  };
  const migrated = sanitizeState(v1Save);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.meta.resets, 0);
  assert.equal(migrated.meta.stats.maxPopulation, 10);
  assert.equal(migrated.meta.stats.highestEraId, 'era4');
  assert.equal(migrated.meta.stats.erasReached.era4, true);
  assert.equal(migrated.meta.achievements.firstSettlement, true);
  assert.equal(migrated.meta.achievements.mechanizedAge, true);

  // 2. v2 save strips un-met parent perks/cosmetics and enforces Frugal Stores 0.5x resource clamp
  const frugalV2 = sanitizeState({
    version: 2,
    tick: 500,
    resources: { food: 900, wood: 180 },
    buildings: { gardenPlot: 2, hut: 1 },
    meta: {
      resets: 0,
      legacy: 20,
      totalLegacyEarned: 10, // normalized to >= legacy (20)
      perks: {
        headStartSupplies: false,
        pioneerCharter: true, // stripped because parent headStartSupplies is false
        chronicleAtelier: false,
      },
      activeChallenge: 'frugalStores',
      completedChallenges: { endlessWinter: true },
      cosmetics: {
        crestId: 'architectOfAges', // stripped because chronicleAtelier is false
        themeId: 'solaris', // kept because endlessWinter completed (minChallengesCompleted: 1)
      },
    },
  });
  assert.equal(frugalV2.version, 2);
  assert.equal(frugalV2.meta.totalLegacyEarned, 20);
  assert.equal(frugalV2.meta.perks.pioneerCharter, false);
  assert.equal(frugalV2.meta.activeChallenge, 'frugalStores');
  assert.equal(frugalV2.meta.cosmetics.crestId, 'none');
  assert.equal(frugalV2.meta.cosmetics.themeId, 'solaris');
  assert.equal(frugalV2.meta.achievements.challengeVictor, true);
  assert.equal(frugalV2.resources.food, 500); // 1000 * 0.5
  assert.equal(frugalV2.resources.wood, 100); // 200 * 0.5
});

test('Wave 7 storage migration initializes chronology slice, strips locked Wave 7 entities, clamps cooldowns, and preserves Era IX cosmetics & achievements', () => {
  const lockedWave7 = sanitizeState({
    version: 2,
    tick: 5000,
    resources: { food: 400, chronoCell: 42.5 },
    buildings: {
      gardenPlot: 6,
      hut: 2,
      workshop: 1,
      chronoForge: 2,
      chronoAnchor: 1,
      deepTimeArchive: 1,
      chronicleVault: 2,
    },
    activeBuildings: {
      chronoForge: 3,
    },
    technologies: {
      exoticPhysics: false,
      chronology: false,
      temporalAnchoring: false,
      deepTimeEngineering: false,
    },
    upgrades: {
      temporalCalibration: true,
      resonanceCoils: true,
      archiveIndexing: true,
    },
    chronology: {
      leapsPerformed: 4,
      leapCooldownUntilTick: 9000,
    },
  });
  assert.deepEqual(lockedWave7.chronology, { leapsPerformed: 0, leapCooldownUntilTick: 0 });
  assert.equal(lockedWave7.buildings.chronoForge, 0);
  assert.equal(lockedWave7.buildings.chronoAnchor, 0);
  assert.equal(lockedWave7.buildings.deepTimeArchive, 0);
  assert.equal(lockedWave7.buildings.chronicleVault, 0);
  assert.equal(lockedWave7.activeBuildings.chronoForge, 0);
  assert.equal(lockedWave7.upgrades.temporalCalibration, false);
  assert.equal(lockedWave7.upgrades.resonanceCoils, false);
  assert.equal(lockedWave7.upgrades.archiveIndexing, false);
  assert.equal(lockedWave7.resources.chronoCell, 42.5);

  const unlockedWave7 = sanitizeState({
    version: 2,
    tick: 5000,
    resources: { food: 400, chronoCell: 120.75 },
    buildings: {
      gardenPlot: 6,
      hut: 2,
      workshop: 1,
      spaceport: 1,
      deepSpaceBeacon: 1,
      chronoForge: 2,
      chronoAnchor: 1,
      deepTimeArchive: 1,
      chronicleVault: 2,
    },
    activeBuildings: {
      chronoForge: 5, // clamped to 2
    },
    technologies: {
      agriculture: true,
      rocketry: true,
      orbitalEngineering: true,
      deepSpacePropulsion: true,
      exoticPhysics: true,
      chronology: true,
      temporalAnchoring: true,
      deepTimeEngineering: true,
    },
    upgrades: {
      temporalCalibration: true,
      resonanceCoils: true,
      archiveIndexing: true,
    },
    space: {
      missions: {
        lowOrbitMission: true,
        lunarMission: true,
        redPlanetMission: true,
        outerGiantsMission: true,
      },
    },
    chronology: {
      leapsPerformed: 3,
      leapCooldownUntilTick: 999_999, // clamped to tick + 36000
    },
    meta: {
      stats: {
        highestEraId: 'era9',
        totalEpochLeaps: 5,
      },
      cosmetics: {
        crestId: 'chronoKeeper',
        themeId: 'chronos',
      },
    },
  });
  assert.equal(unlockedWave7.buildings.chronoForge, 2);
  assert.equal(unlockedWave7.activeBuildings.chronoForge, 2);
  assert.equal(unlockedWave7.buildings.chronoAnchor, 1);
  assert.equal(unlockedWave7.buildings.deepTimeArchive, 1);
  assert.equal(unlockedWave7.buildings.chronicleVault, 2);
  assert.equal(unlockedWave7.upgrades.temporalCalibration, true);
  assert.equal(unlockedWave7.upgrades.resonanceCoils, true);
  assert.equal(unlockedWave7.upgrades.archiveIndexing, true);
  assert.equal(unlockedWave7.chronology.leapsPerformed, 3);
  assert.equal(unlockedWave7.chronology.leapCooldownUntilTick, 5000 + 3600);
  assert.equal(unlockedWave7.meta.stats.totalEpochLeaps, 5);
  assert.equal(unlockedWave7.meta.cosmetics.crestId, 'chronoKeeper');
  assert.equal(unlockedWave7.meta.cosmetics.themeId, 'chronos');
  assert.equal(unlockedWave7.meta.achievements.chronologyAge, true);
  assert.equal(unlockedWave7.meta.achievements.deepTimeArchivist, true);
  assert.equal(unlockedWave7.meta.achievements.epochLeaper, true);
});

test('exportWorkspaceBackup and parseWorkspaceBackup round-trip envelopes, raw workspaces, single states, and reject corrupt JSON', () => {
  const workspace = {
    version: 1,
    activeTimelineId: 'timeline-2',
    nextNumber: 3,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Alpha',
        state: { version: 2, tick: 150, resources: { food: 40 }, buildings: { gardenPlot: 2 } },
        autoplay: makeAutoplayConfig({ buildings: { gardenPlot: true } }),
        speed: 5,
      },
      {
        id: 'timeline-2',
        name: 'Beta',
        state: { version: 2, tick: 300, resources: { food: 80 }, buildings: { gardenPlot: 3 } },
        autoplay: makeAutoplayConfig(),
        speed: 100,
      },
    ],
  };
  const prefs = {
    ...createDefaultUiPreferences(),
    collapsedSectionsByTimeline: { 'timeline-1': {}, 'timeline-2': { activityLog: true } },
    compactMode: true,
    craftQuantity: 25,
  };

  const json = exportWorkspaceBackup(workspace, prefs, 1_700_000_000_000);
  assert.equal(typeof json, 'string');
  const envelope = JSON.parse(json);
  assert.equal(envelope.app, 'chronociv');
  assert.equal(envelope.formatVersion, BACKUP_FORMAT_VERSION);
  assert.equal(envelope.exportedAt, 1_700_000_000_000);

  const parsedEnvelope = parseWorkspaceBackup(json);
  assert.equal(parsedEnvelope.ok, true);
  assert.equal(parsedEnvelope.workspace.activeTimelineId, 'timeline-2');
  assert.equal(parsedEnvelope.workspace.timelines.length, 2);
  assert.equal(parsedEnvelope.workspace.timelines[0].speed, 5);
  assert.equal(parsedEnvelope.workspace.timelines[1].speed, 100);
  assert.equal(parsedEnvelope.uiPreferences.compactMode, true);
  assert.equal(parsedEnvelope.uiPreferences.craftQuantity, 25);
  assert.deepEqual(parsedEnvelope.uiPreferences.collapsedSectionsByTimeline, {
    'timeline-1': {},
    'timeline-2': { activityLog: true },
  });

  // Raw multi-timeline workspace JSON
  const parsedRawWorkspace = parseWorkspaceBackup(JSON.stringify(workspace));
  assert.equal(parsedRawWorkspace.ok, true);
  assert.equal(parsedRawWorkspace.workspace.timelines.length, 2);
  assert.equal(parsedRawWorkspace.uiPreferences, null);

  // Raw single-timeline GameState JSON wraps cleanly into Timeline 1
  const singleState = { version: 2, tick: 250, resources: { food: 90 }, buildings: { gardenPlot: 3 } };
  const parsedSingle = parseWorkspaceBackup(JSON.stringify(singleState));
  assert.equal(parsedSingle.ok, true);
  assert.equal(parsedSingle.workspace.timelines.length, 1);
  assert.equal(parsedSingle.workspace.timelines[0].state.tick, 250);
  assert.equal(parsedSingle.workspace.timelines[0].state.buildings.gardenPlot, 3);

  // Invalid / malformed payloads return ok: false with clear errors
  assert.equal(parseWorkspaceBackup('').ok, false);
  assert.equal(parseWorkspaceBackup('{not json').ok, false);
  assert.equal(parseWorkspaceBackup('[]').ok, false);
  assert.equal(parseWorkspaceBackup('{"hello":"world"}').ok, false);
  assert.equal(exportWorkspaceBackup({ invalid: true }), null);
});
