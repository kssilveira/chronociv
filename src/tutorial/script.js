import { SPACE_MISSIONS } from '../engine/definitions.js';
import {
  canAfford,
  canResearchTech,
  canTriggerEpochLeap,
  getAutoplaySummary,
  getBuildingCost,
  getSettlementEra,
  isAchievementUnlocked,
  isActiveChallengeGoalMet,
  isBuildingUnlocked,
  isChallengeCompleted,
  isEpochPerkOwned,
  isSpaceMissionCompleted,
  isTechResearched,
} from '../engine/simulation.js';
import { chooseManualAssistAction } from './manual-assist.js';

export function chapter({ id, title, summary }) {
  return { kind: 'chapter', id, title, summary };
}

export function explain({ id = null, target, title, text, holdMs = 3500 }) {
  return { kind: 'explain', id, target, title, text, holdMs };
}

export function action({ id = null, target, title, text, perform, isDone, holdMs = 1500 }) {
  return { kind: 'action', id, target, title, text, perform, isDone, holdMs };
}

export function waitUntil({ id = null, target, title, text, predicate, holdMs = 1000 }) {
  return { kind: 'waitUntil', id, target, title, text, predicate, holdMs };
}

export function timeWarpUntil({
  id = null,
  target,
  title,
  text,
  predicate,
  livePreviewMs = 1200,
  chunkTicks = 3600,
  maxTicks = 600_000,
  holdMs = 1000,
}) {
  return {
    kind: 'timeWarpUntil',
    id,
    target,
    title,
    text,
    predicate,
    livePreviewMs,
    chunkTicks,
    maxTicks,
    holdMs,
  };
}

export function manualAssistUntil({
  id = null,
  target,
  title,
  text,
  predicate,
  chooseAction = chooseManualAssistAction,
  chunkTicks = 250,
  maxTicks = 400_000,
  holdMs = 1000,
}) {
  return {
    kind: 'manualAssistUntil',
    id,
    target,
    title,
    text,
    predicate,
    chooseAction,
    chunkTicks,
    maxTicks,
    holdMs,
  };
}

const ALL_SPACE_MISSION_IDS = Object.keys(SPACE_MISSIONS);

function makeBuyPerkStep({ id, perkId, title, text }) {
  return action({
    id,
    target: `perk:${perkId}`,
    title,
    text,
    perform: ({ dispatch }) => dispatch({ type: 'BUY_EPOCH_PERK', perkId }),
    isDone: ({ state }) => isEpochPerkOwned(state, perkId),
  });
}

function makeCompleteChallengeStep({ id, challengeId, title, text }) {
  return action({
    id,
    target: 'challenge:completeBtn',
    title,
    text,
    perform: ({ dispatch }) => dispatch({ type: 'COMPLETE_CHALLENGE' }),
    isDone: ({ state }) => isChallengeCompleted(state, challengeId),
  });
}

/**
 * Create the complete declarative 8-Act playthrough script covering Era I–IX,
 * Legacy, all 4 Challenges, all 8 Epoch Perks, Chronology Leaps, and 15/15 Achievements.
 */
export function createTutorialScript() {
  return [
    // =========================================================================
    // ACT 1 — First Steps (Era I)
    // =========================================================================
    chapter({
      id: 'act-1-first-steps',
      title: 'Act 1 — First Steps (Era I)',
      summary: 'Learn the Stockpile, build Garden Plots, accelerate the Chronometer, house Settlers, and unlock Research.',
    }),
    explain({
      id: 'intro-food',
      target: 'resource:food',
      title: 'Food & the Resource Stockpile',
      text: 'The Resources sidebar tracks every stockpile, net rate per second, storage cap bar, and time-to-full ETA. You begin with 12 Food — enough for your first plot.',
      holdMs: 4200,
    }),
    explain({
      id: 'explain-garden-plot',
      target: 'building:gardenPlot',
      title: 'Garden Plots',
      text: 'A Garden Plot costs 12 Food and produces +0.8 Food/s. Hover or focus any card for full production, cost, and max-count tooltips.',
      holdMs: 3600,
    }),
    action({
      id: 'buy-garden-plot',
      target: 'building:gardenPlot',
      title: 'Build Your First Garden Plot',
      text: 'Click Garden Plot to plant your first food source and start positive Food income.',
      perform: ({ dispatch }) => dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }),
      isDone: ({ state }) => (state.buildings?.gardenPlot ?? 0) >= 1,
    }),
    action({
      id: 'auto-garden-plot',
      target: 'auto:building:gardenPlot',
      title: 'Enable Auto on Garden Plot',
      text: 'Toggle Auto on Garden Plot so your settlement expands food production automatically whenever Food is affordable and safe.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('buildings', 'gardenPlot', true),
      isDone: ({ autoplay }) => autoplay?.buildings?.gardenPlot === true,
    }),
    action({
      id: 'set-speed-100',
      target: 'speed:100',
      title: 'Accelerate the Chronometer to 100×',
      text: 'Switch this timeline to 100× speed. Fixed simulation ticks keep 1× and 100× deterministic and bit-for-bit identical.',
      perform: ({ setSpeed }) => setSpeed(100),
      isDone: ({ speed }) => speed === 100,
    }),
    action({
      id: 'auto-refine-food',
      target: 'auto:recipe:refineFood',
      title: 'Automate Food Refining',
      text: 'Your first Garden Plot unlocked Refine Food (100 Food → 1 Wood). Enable Auto so surplus Food turns into starter timber.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('recipes', 'refineFood', true),
      isDone: ({ autoplay }) => autoplay?.recipes?.refineFood === true,
    }),
    waitUntil({
      id: 'wait-hut-affordable',
      target: 'resource:wood',
      title: 'Gathering Timber for Shelter',
      text: 'Watch Food climb and Refine Food convert surplus into Wood. Once you hold 5 Wood, your first Hut becomes affordable.',
      predicate: ({ state }) =>
        (state.buildings?.hut ?? 0) >= 1 ||
        (isBuildingUnlocked(state, 'hut') &&
          canAfford(state, getBuildingCost('hut', state.buildings?.hut ?? 0, state))),
    }),
    action({
      id: 'buy-hut',
      target: 'building:hut',
      title: 'Build a Hut',
      text: 'Click Hut to house 2 Settlers. Settlers consume Food upkeep, so always balance housing with steady Food production.',
      perform: ({ dispatch }) => dispatch({ type: 'BUY_BUILDING', buildingId: 'hut' }),
      isDone: ({ state }) => (state.buildings?.hut ?? 0) >= 1,
    }),
    action({
      id: 'auto-hut',
      target: 'auto:building:hut',
      title: 'Automate Hut Expansion',
      text: 'Enable Auto on Hut. Civic Auto-buy respects negative-rate safety, waiting until Food production can sustain new Settlers.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('buildings', 'hut', true),
      isDone: ({ autoplay }) => autoplay?.buildings?.hut === true,
    }),
    explain({
      id: 'explain-workforce',
      target: 'ui:workforceStats',
      title: 'Settlers, Upkeep & Morale',
      text: 'The Workforce bar shows total Settlers and unassigned workers. Base Morale scales job output and improves with Luxuries, Festivals, and civic buildings.',
      holdMs: 3600,
    }),
    action({
      id: 'assign-woodcutter',
      target: 'job-plus:woodcutter',
      title: 'Assign a Woodcutter',
      text: 'Click + on Woodcutter so a Settler begins felling timber directly instead of relying only on Food refining.',
      perform: ({ dispatch }) => dispatch({ type: 'ASSIGN_JOB', jobId: 'woodcutter', delta: 1 }),
      isDone: ({ state }) => (state.jobs?.woodcutter ?? 0) >= 1,
    }),
    action({
      id: 'auto-woodcutter',
      target: 'auto:job:woodcutter',
      title: 'Enable Job Automation for Woodcutter',
      text: 'Enable Auto on Woodcutter so new Settlers are assigned and rebalanced automatically as your needs grow.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('jobs', 'woodcutter', true),
      isDone: ({ autoplay }) => autoplay?.jobs?.woodcutter === true,
    }),
    waitUntil({
      id: 'wait-library',
      target: 'building:library',
      title: 'Preparing a Library',
      text: 'Wait until 25 Wood accumulates to build your first Library and unlock Scholars and Science.',
      predicate: ({ state }) =>
        (state.buildings?.library ?? 0) >= 1 ||
        (isBuildingUnlocked(state, 'library') &&
          canAfford(state, getBuildingCost('library', state.buildings?.library ?? 0, state))),
    }),
    action({
      id: 'buy-library',
      target: 'building:library',
      title: 'Build a Library',
      text: 'Click Library to raise your Science cap and unlock the Scholar job and early Technologies.',
      perform: ({ dispatch }) => dispatch({ type: 'BUY_BUILDING', buildingId: 'library' }),
      isDone: ({ state }) => (state.buildings?.library ?? 0) >= 1,
    }),
    action({
      id: 'auto-library',
      target: 'auto:building:library',
      title: 'Automate Library Construction',
      text: 'Enable Auto on Library to expand Science storage capacity as Wood grows.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('buildings', 'library', true),
      isDone: ({ autoplay }) => autoplay?.buildings?.library === true,
    }),
    action({
      id: 'auto-scholar',
      target: 'auto:job:scholar',
      title: 'Enable Auto on Scholar',
      text: 'Enable Auto on Scholar so idle Settlers generate Science toward Agriculture, Calendar, and Mining.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('jobs', 'scholar', true),
      isDone: ({ autoplay }) => autoplay?.jobs?.scholar === true,
    }),
    waitUntil({
      id: 'wait-agriculture',
      target: 'tech:agriculture',
      title: 'Accumulating Science for Agriculture',
      text: 'Scholars are generating Science. Once you reach 100 Science, Agriculture unlocks Farmers, Barns, and Workshops.',
      predicate: ({ state }) =>
        isTechResearched(state, 'agriculture') || canResearchTech(state, 'agriculture'),
    }),
    action({
      id: 'research-agriculture',
      target: 'tech:agriculture',
      title: 'Research Agriculture',
      text: 'Click Agriculture to enter Era II · Settled Craft and unlock Farmers, Barns, and Workshops.',
      perform: ({ dispatch }) => dispatch({ type: 'RESEARCH_TECH', techId: 'agriculture' }),
      isDone: ({ state }) => isTechResearched(state, 'agriculture'),
    }),
    action({
      id: 'auto-farmer',
      target: 'auto:job:farmer',
      title: 'Automate Farmers',
      text: 'Enable Auto on Farmer. Job automation assigns Farmers first whenever Food coverage is needed before splitting remaining Settlers.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('jobs', 'farmer', true),
      isDone: ({ autoplay }) => autoplay?.jobs?.farmer === true,
    }),
    action({
      id: 'auto-barn',
      target: 'auto:building:barn',
      title: 'Automate Barns',
      text: 'Enable Auto on Barn to expand storage caps for Food, Wood, Minerals, and later metals.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('buildings', 'barn', true),
      isDone: ({ autoplay }) => autoplay?.buildings?.barn === true,
    }),
    action({
      id: 'auto-calendar',
      target: 'auto:tech:calendar',
      title: 'Queue Calendar Research',
      text: 'Enable Auto on Calendar to activate the 4-season harvest and 12-season weather cycle.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('technologies', 'calendar', true),
      isDone: ({ autoplay }) => autoplay?.technologies?.calendar === true,
    }),
    action({
      id: 'auto-mining',
      target: 'auto:tech:mining',
      title: 'Queue Mining Research',
      text: 'Enable Auto on Mining to unlock Mines, Miners, and mineral stockpiles.',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('technologies', 'mining', true),
      isDone: ({ autoplay }) => autoplay?.technologies?.mining === true,
    }),
    timeWarpUntil({
      id: 'warp-calendar-mining',
      target: 'section:research',
      title: 'Advancing to Calendar & Mining',
      text: 'Letting the settlement run at 100× and fast-forwarding until Calendar and Mining complete.',
      predicate: ({ state }) =>
        isTechResearched(state, 'calendar') && isTechResearched(state, 'mining'),
      chunkTicks: 1200,
    }),

    // =========================================================================
    // ACT 2 — Craft, Seasons, Morale & UI Controls (Era II–IV)
    // =========================================================================
    chapter({
      id: 'act-2-craft-seasons-ui',
      title: 'Act 2 — Craft, Seasons, Morale & UI Controls (Era II–IV)',
      summary: 'Master seasons and weather, Workshops, Crafting, Upgrades, Expeditions, Festivals, and global UI controls.',
    }),
    explain({
      id: 'explain-seasons',
      target: 'ui:seasonWeather',
      title: 'Seasons & Weather Cycles',
      text: 'With Calendar active, the clock shows the current Season and deterministic 4-year Weather state (Warm, Normal, or Harsh), shifting Food output across Spring, Summer, Autumn, and Winter.',
      holdMs: 4000,
    }),
    action({
      id: 'enable-all-auto',
      target: 'ui:autoAll',
      title: 'Enable Auto All Civic Directives',
      text: 'Toggle Auto all to authorize civic policies across buildings, jobs, crafting, research, upgrades, expeditions, trade, and space.',
      perform: ({ setAllAutoplay }) => setAllAutoplay(true),
      isDone: ({ autoplay }) => getAutoplaySummary(autoplay).allEnabled,
    }),
    timeWarpUntil({
      id: 'warp-workshop-archery',
      target: 'section:research',
      title: 'Unlocking Workshop & Archery',
      text: 'Advancing until your settlement constructs a Workshop and researches Archery.',
      predicate: ({ state }) =>
        (state.buildings?.workshop ?? 0) >= 1 && isTechResearched(state, 'archery'),
      chunkTicks: 1800,
    }),
    explain({
      id: 'explain-crafting',
      target: 'section:crafting',
      title: 'Crafting & Consumer-Aware Reserves',
      text: 'Workshops boost Craft output and let you refine Beam, Slab, Plate, Steel, and scholarly goods. Auto-craft preserves input reserves for unlocked buildings, techs, and upgrades.',
      holdMs: 3800,
    }),
    explain({
      id: 'explain-upgrades',
      target: 'section:upgrades',
      title: 'Workshop Upgrades',
      text: 'Workshop Upgrades permanently sharpen tools, expand Barns and Warehouses, mitigate Winter penalties, and boost industrial converters.',
      holdMs: 3600,
    }),
    explain({
      id: 'explain-expeditions',
      target: 'section:expeditions',
      title: 'Hunters, Stamina & Luxuries',
      text: 'Hunters generate Stamina for Send Hunters expeditions, bringing back Furs, Ivory, and White Stags. Stocked luxuries boost settlement Morale.',
      holdMs: 3800,
    }),
    timeWarpUntil({
      id: 'warp-drama',
      target: 'civic:holdFestival',
      title: 'Unlocking Drama & Festivals',
      text: 'Advancing through Writing and Drama to unlock civic Festivals.',
      predicate: ({ state }) => isTechResearched(state, 'drama'),
      chunkTicks: 2400,
    }),
    explain({
      id: 'explain-festival',
      target: 'civic:holdFestival',
      title: 'Hold Festival',
      text: 'Hold Festival spends Food, Culture, and Parchment for a year-long +30% Morale boost, automatically renewed when Auto is enabled.',
      holdMs: 3600,
    }),
    explain({
      id: 'explain-quick-nav',
      target: 'ui:quickNav',
      title: 'Sticky Quick-Nav Bar',
      text: 'Jump directly to any domain section, spot ready dots for affordable actions, or return to the top in one click.',
      holdMs: 3200,
    }),
    explain({
      id: 'explain-hide-locked',
      target: 'ui:hideLocked',
      title: 'Hide Locked / Max Filter',
      text: 'Toggle Hide locked/max (Shortcut: H) per timeline to focus only on currently unlocked, non-maxed items — or turn it off to inspect the full tech tree.',
      holdMs: 3400,
    }),
    explain({
      id: 'explain-compact',
      target: 'ui:compactToggle',
      title: 'Compact Layout Mode',
      text: 'Compact mode (Shortcut: C) tightens card spacing so more resources and controls fit on screen at once.',
      holdMs: 3200,
    }),
    explain({
      id: 'explain-activity-log',
      target: 'section:activityLog',
      title: 'Live Activity Log',
      text: 'Every manual and automated milestone is coalesced in the Activity Log with All / Auto / Manual filters.',
      holdMs: 3200,
    }),
    explain({
      id: 'explain-timelines',
      target: 'ui:timelines',
      title: 'Parallel Timelines',
      text: 'Multiple timelines run concurrently in the background. You can create, rename, switch, or delete timelines — and this Guided Tour itself is a real parallel timeline!',
      holdMs: 3600,
    }),
    explain({
      id: 'explain-save',
      target: 'ui:saveToggle',
      title: 'JSON Save Export & Import',
      text: 'Use Save at any time to download, copy, or restore a versioned JSON backup of all your parallel timelines.',
      holdMs: 3200,
    }),

    // =========================================================================
    // ACT 3 — Faith & Maritime Trade (Era V)
    // =========================================================================
    chapter({
      id: 'act-3-faith-trade',
      title: 'Act 3 — Faith & Maritime Trade (Era V)',
      summary: 'Unlock Theology, Devotion consecration, Doctrinal Tenets, Harbors, Trade Ships, and Foreign Polities.',
    }),
    timeWarpUntil({
      id: 'warp-theology',
      target: 'section:faithDevotion',
      title: 'Advancing to Era V: Theology',
      text: 'Fast-forwarding through Philosophy and Theology to unlock Priests, Faith, Devotion, and Doctrines.',
      predicate: ({ state }) => isTechResearched(state, 'theology'),
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-faith-devotion',
      target: 'section:faithDevotion',
      title: 'Faith & Devotion Consecration',
      text: 'Priests and Sanctuaries generate Faith. Consecrate Faith converts Faith into permanent Devotion, scaling Devotion Tiers 0–10 for up to +100% global production.',
      holdMs: 3800,
    }),
    explain({
      id: 'explain-doctrines',
      target: 'section:doctrines',
      title: 'Doctrinal Tenets',
      text: 'As Devotion crosses thresholds, Doctrinal Tenets unlock permanent civic, food, morale, and sanctuary bonuses.',
      holdMs: 3400,
    }),
    timeWarpUntil({
      id: 'warp-navigation-trade',
      target: 'section:maritime',
      title: 'Unlocking Maritime Trade & Polities',
      text: 'Advancing to Navigation, Harbors, and envoy contact with neighboring Polities.',
      predicate: ({ state }) =>
        isTechResearched(state, 'navigation') &&
        (state.buildings?.harbor ?? 0) >= 1 &&
        Object.values(state.diplomacy?.polities ?? {}).some((entry) => entry?.discovered === true),
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-maritime',
      target: 'section:maritime',
      title: 'Harbors & Trade Ships',
      text: 'Harbors increase storage and provide ship berths. Trade Ships boost polity exchange yields and expand Harbor capacity.',
      holdMs: 3600,
    }),
    explain({
      id: 'explain-diplomacy',
      target: 'section:diplomacy',
      title: 'Polities, Embassies & Standing',
      text: 'Send envoys to discover 5 neighboring Polities, build Embassies to climb Standing tiers (Contact through Chartered), and trade for Spices, Silk, Titanium, and Blueprints.',
      holdMs: 3800,
    }),

    // =========================================================================
    // ACT 4 — Industry, Power Grid & Atomic Age (Era VI–VII)
    // =========================================================================
    chapter({
      id: 'act-4-industry-atomic',
      title: 'Act 4 — Industry, Power Grid & Atomic Age (Era VI–VII)',
      summary: 'Balance the Power Grid, run Sky Surveys for Star Charts, and split atoms with Nuclear Reactors.',
    }),
    timeWarpUntil({
      id: 'warp-electricity-industry',
      target: 'section:powerGrid',
      title: 'Advancing to Era VI: Electricity & Industry',
      text: 'Advancing through Chemistry, Electricity, Metallurgy, and Industrialization to establish the settlement Power Grid.',
      predicate: ({ state }) =>
        isTechResearched(state, 'electricity') && isTechResearched(state, 'industrialization'),
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-power-grid',
      target: 'section:powerGrid',
      title: 'The Settlement Power Grid',
      text: 'Generators (Steamworks, Magnetos, Nuclear Reactors, Solar Arrays) supply watts to powered facilities. Auto-run scales converters sustainably and protects against Power Brownouts.',
      holdMs: 4000,
    }),
    timeWarpUntil({
      id: 'warp-astronomy',
      target: 'expedition:skySurvey',
      title: 'Charting the Skies (Astronomy)',
      text: 'Advancing to Astronomy and Observatory construction for Sky Surveys.',
      predicate: ({ state }) =>
        isTechResearched(state, 'astronomy') && (state.buildings?.observatory ?? 0) >= 1,
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-sky-survey',
      target: 'expedition:skySurvey',
      title: 'Observatories & Sky Surveys',
      text: 'Observatories expand Science caps and feed Sky Surveys, generating Star Charts reserve-safely for Physics, Rocketry, and Space Missions.',
      holdMs: 3600,
    }),
    timeWarpUntil({
      id: 'warp-atomic-age',
      target: 'building:reactor',
      title: 'Advancing to Era VII: Nuclear Fission',
      text: 'Advancing through Physics and Nuclear Fission to build Accelerators and Nuclear Reactors.',
      predicate: ({ state }) =>
        isTechResearched(state, 'nuclearFission') &&
        (state.buildings?.accelerator ?? 0) >= 1 &&
        (state.buildings?.reactor ?? 0) >= 1,
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-reactor',
      target: 'building:reactor',
      title: 'Accelerators & Nuclear Reactors',
      text: 'Accelerators synthesize Uranium while Nuclear Reactors convert Uranium into high-output Power and Science.',
      holdMs: 3600,
    }),

    // =========================================================================
    // ACT 5 — Spacefaring Age (Era VIII)
    // =========================================================================
    chapter({
      id: 'act-5-spacefaring',
      title: 'Act 5 — Spacefaring Age (Era VIII)',
      summary: 'Launch Spaceports, cut off-world costs, complete all 4 Space Missions, and colonize 5 celestial zones.',
    }),
    timeWarpUntil({
      id: 'warp-rocketry',
      target: 'ui:spaceSummary',
      title: 'Advancing to Rocketry & Spaceports',
      text: 'Advancing through Particle Physics, Robotics, and Rocketry to build your first Spaceport.',
      predicate: ({ state }) =>
        isTechResearched(state, 'rocketry') && (state.buildings?.spaceport ?? 0) >= 1,
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-spaceports',
      target: 'ui:spaceSummary',
      title: 'Spaceports & Launch Discounts',
      text: 'Spaceports provide a soft-capped discount on off-world Kerosene and Star Chart launch costs for every mission and colony structure.',
      holdMs: 3600,
    }),
    timeWarpUntil({
      id: 'warp-all-space-missions',
      target: 'section:spaceMissions',
      title: 'Completing All 4 Space Missions',
      text: 'Advancing through Orbital Survey, Lunar Landing, Red Planet & Belt Expedition, and Outer Giants Survey to earn Deep Space Pioneer.',
      predicate: ({ state }) =>
        ALL_SPACE_MISSION_IDS.every((missionId) => isSpaceMissionCompleted(state, missionId)),
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-space-zones',
      target: 'section:spaceLunar',
      title: '5 Celestial Zones & Cryo-Storage',
      text: 'All 5 space zones are open: Ground, Low Orbit, Lunar Surface (Helion & Cryo-Storage global storage multipliers), Red Planet & Belt, and Outer Giants & Deep Space (Solar Arrays & Antimatter).',
      holdMs: 4200,
    }),

    // =========================================================================
    // ACT 6 — Legacy Reset, Epoch Perks & Cosmetics
    // =========================================================================
    chapter({
      id: 'act-6-legacy-perks',
      title: 'Act 6 — Legacy Reset, Epoch Perks & Cosmetics',
      summary: 'Bank your first Legacy prestige reset, purchase starter Epoch Perks, and equip Prestige Crests & Chronicle Themes.',
    }),
    explain({
      id: 'explain-legacy-card',
      target: 'legacy:resetCard',
      title: 'Pending Legacy Breakdown',
      text: 'Legacy combines Population, Era, Technologies, Devotion Tier, and Space Missions. Every earned Legacy grants permanent speed bonuses, while Prestige stays 100% optional.',
      holdMs: 4000,
    }),
    action({
      id: 'perform-first-reset',
      target: 'legacy:resetBtn',
      title: 'Perform Your First Timeline Reset',
      text: 'Reset this timeline to bank Legacy, earn Cycle of Renewal, and unlock the Epoch Wanderer crest and Astral Azure theme. (If clicking manually, click twice to confirm.)',
      perform: ({ dispatch }) => dispatch({ type: 'RESET_TIMELINE' }),
      isDone: ({ state, baseline }) =>
        (state.meta?.resets ?? 0) >= (baseline?.meta?.resets ?? 0) + 1,
    }),
    explain({
      id: 'explain-epoch-perks',
      target: 'section:epochPerks',
      title: 'Epoch Perks',
      text: 'Spend Legacy on permanent Head-Start, Speed, and Cosmetic perks that carry across every future run on this timeline.',
      holdMs: 3600,
    }),
    makeBuyPerkStep({
      id: 'buy-perk-head-start',
      perkId: 'headStartSupplies',
      title: 'Buy Head-Start Supplies',
      text: 'Start every reset with 150 Food, 60 Wood, 2 Garden Plots, and 1 Hut immediately.',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-pioneer',
      perkId: 'pioneerCharter',
      title: 'Buy Pioneer Charter',
      text: 'Start every reset with a Library, a Barn, and Agriculture already researched.',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-tempo',
      perkId: 'acceleratedTempo',
      title: 'Buy Accelerated Tempo',
      text: 'Gain a permanent +20% Global production multiplier.',
    }),
    action({
      id: 'equip-epoch-wanderer',
      target: 'crest:epochWanderer',
      title: 'Equip Epoch Wanderer Crest',
      text: 'Select the Epoch Wanderer crest to display your reset badge beside the Era badge in the header.',
      perform: ({ dispatch }) =>
        dispatch({ type: 'SELECT_COSMETIC', kind: 'crest', id: 'epochWanderer' }),
      isDone: ({ state }) => state.meta?.cosmetics?.crestId === 'epochWanderer',
    }),
    action({
      id: 'equip-astral-theme',
      target: 'theme:astral',
      title: 'Preview Astral Azure Theme',
      text: 'Switch the Chronicle Theme to Astral Azure. All SVG icons and UI accents update live.',
      perform: ({ dispatch }) =>
        dispatch({ type: 'SELECT_COSMETIC', kind: 'theme', id: 'astral' }),
      isDone: ({ state }) => state.meta?.cosmetics?.themeId === 'astral',
    }),

    // =========================================================================
    // ACT 7 — All 4 Challenge Directives & Remaining Perks
    // =========================================================================
    chapter({
      id: 'act-7-challenges',
      title: 'Act 7 — Challenge Directives & Full Perks',
      summary: 'Conquer Frugal Stores, Endless Winter, manual Ironman, and Autarky, then complete all 8 Epoch Perks.',
    }),
    explain({
      id: 'explain-challenges',
      target: 'challenge:frugalStores',
      title: 'Challenge Directives',
      text: 'Challenge Directives impose special run rules until a target technology is researched, granting permanent Legacy, production bonuses, and exclusive Crests.',
      holdMs: 3600,
    }),
    action({
      id: 'start-frugal-stores',
      target: 'challenge-start:frugalStores',
      title: 'Start Frugal Stores Challenge',
      text: 'Frugal Stores halves all finite storage caps (0.5×) until Engineering is researched. Start the challenge! (Click twice if confirming manually.)',
      perform: ({ dispatch }) =>
        dispatch({ type: 'START_CHALLENGE', challengeId: 'frugalStores' }),
      isDone: ({ state }) =>
        state.meta?.activeChallenge === 'frugalStores' ||
        isChallengeCompleted(state, 'frugalStores'),
    }),
    timeWarpUntil({
      id: 'warp-frugal-stores',
      target: 'challenge:activeBanner',
      title: 'Conquering Frugal Stores',
      text: 'Running under 0.5× storage caps until Engineering is researched.',
      predicate: ({ state }) =>
        isChallengeCompleted(state, 'frugalStores') ||
        (state.meta?.activeChallenge === 'frugalStores' && isActiveChallengeGoalMet(state)),
      chunkTicks: 2400,
    }),
    makeCompleteChallengeStep({
      id: 'complete-frugal-stores',
      challengeId: 'frugalStores',
      title: 'Claim Victory: Frugal Stores',
      text: 'Claim +40 Legacy, +10% Global production, the Tightship crest, Directive Master achievement, and Solaris Gold theme.',
    }),
    action({
      id: 'start-endless-winter',
      target: 'challenge-start:endlessWinter',
      title: 'Start Endless Winter Challenge',
      text: 'Endless Winter locks the world in permanent Harsh Winter (−60% Food multiplier) until Engineering is researched.',
      perform: ({ dispatch }) =>
        dispatch({ type: 'START_CHALLENGE', challengeId: 'endlessWinter' }),
      isDone: ({ state }) =>
        state.meta?.activeChallenge === 'endlessWinter' ||
        isChallengeCompleted(state, 'endlessWinter'),
    }),
    timeWarpUntil({
      id: 'warp-endless-winter',
      target: 'ui:seasonWeather',
      title: 'Surviving Endless Winter',
      text: 'Farmer rebalancing and Winter Granaries keep the settlement fed through unbroken frost until Engineering is researched.',
      predicate: ({ state }) =>
        isChallengeCompleted(state, 'endlessWinter') ||
        (state.meta?.activeChallenge === 'endlessWinter' && isActiveChallengeGoalMet(state)),
      chunkTicks: 2400,
    }),
    makeCompleteChallengeStep({
      id: 'complete-endless-winter',
      challengeId: 'endlessWinter',
      title: 'Claim Victory: Endless Winter',
      text: 'Claim +35 Legacy, +10% permanent Food production, and the Frostbearer crest.',
    }),
    explain({
      id: 'explain-ironman',
      target: 'challenge:ironman',
      title: 'Ironman Challenge (No Autoplay)',
      text: 'Ironman forbids all game autoplay directives until Philosophy is researched. Every building, job, craft, expedition, and tech must be triggered manually.',
      holdMs: 3600,
    }),
    action({
      id: 'start-ironman',
      target: 'challenge-start:ironman',
      title: 'Start Ironman Challenge',
      text: 'Begin the Ironman Directive!',
      perform: ({ dispatch }) => dispatch({ type: 'START_CHALLENGE', challengeId: 'ironman' }),
      isDone: ({ state }) =>
        state.meta?.activeChallenge === 'ironman' || isChallengeCompleted(state, 'ironman'),
    }),
    explain({
      id: 'explain-ironman-lock',
      target: 'ui:autoAll',
      title: 'Auto Directives Locked',
      text: 'Notice Auto all and every card Auto toggle are disabled under Ironman. Our manual-assist driver will now play valid manual clicks step-by-step to Philosophy!',
      holdMs: 3600,
    }),
    manualAssistUntil({
      id: 'play-ironman-manual',
      target: 'section:research',
      title: 'Manual Playthrough to Philosophy',
      text: 'Executing manual clicks — assigning workers, sending hunters for Furs, crafting Parchment & Manuscripts, and researching Philosophy.',
      predicate: ({ state }) =>
        isChallengeCompleted(state, 'ironman') ||
        (state.meta?.activeChallenge === 'ironman' && isActiveChallengeGoalMet(state)),
      chooseAction: chooseManualAssistAction,
      chunkTicks: 250,
    }),
    makeCompleteChallengeStep({
      id: 'complete-ironman',
      challengeId: 'ironman',
      title: 'Claim Victory: Ironman',
      text: 'Claim +50 Legacy, +15% Global production, and the Iron Sovereign crest.',
    }),
    action({
      id: 'start-autarky',
      target: 'challenge-start:autarky',
      title: 'Start Autarky Challenge',
      text: 'Autarky disables all Diplomacy, Embassies, and Polity Trade until Electricity (Era VI) is researched.',
      perform: ({ dispatch }) => dispatch({ type: 'START_CHALLENGE', challengeId: 'autarky' }),
      isDone: ({ state }) =>
        state.meta?.activeChallenge === 'autarky' || isChallengeCompleted(state, 'autarky'),
    }),
    timeWarpUntil({
      id: 'warp-autarky',
      target: 'section:diplomacy',
      title: 'Self-Sufficient Industry to Electricity',
      text: 'Auto directives are active again. Developing self-reliant domestic industry through Chemistry and Electricity without foreign trade.',
      predicate: ({ state }) =>
        isChallengeCompleted(state, 'autarky') ||
        (state.meta?.activeChallenge === 'autarky' && isActiveChallengeGoalMet(state)),
      chunkTicks: 3600,
    }),
    makeCompleteChallengeStep({
      id: 'complete-autarky',
      challengeId: 'autarky',
      title: 'Claim Victory: Autarky',
      text: 'Claim +45 Legacy, +10% Craft output, and the Self-Reliant crest — all 4/4 Challenges conquered!',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-scholarly',
      perkId: 'scholarlyLineage',
      title: 'Buy Scholarly Lineage',
      text: 'Gain +25% Science production and −10% Tech Science costs.',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-artisans',
      perkId: 'masterArtisans',
      title: 'Buy Master Artisans',
      text: 'Gain +25% Craft output across every workbench.',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-momentum',
      perkId: 'inheritedMomentum',
      title: 'Buy Inherited Momentum',
      text: 'Gain +50% Faith consecration and +10% Morale.',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-logistics',
      perkId: 'expeditedLogistics',
      title: 'Buy Expedited Logistics',
      text: 'Gain +25% Expedition and Trade yields.',
    }),
    makeBuyPerkStep({
      id: 'buy-perk-atelier',
      perkId: 'chronicleAtelier',
      title: 'Buy Chronicle Atelier',
      text: 'Unlock the Architect of Ages crest and all 6 Chronicle Themes — completing all 8/8 Epoch Perks!',
    }),
    explain({
      id: 'explain-cosmetics-unlocked',
      target: 'section:cosmetics',
      title: 'Full Crest & Theme Collection',
      text: 'With all 4 Challenges and Chronicle Atelier unlocked, every Crest and Chronicle Theme can now be customized freely.',
      holdMs: 3200,
    }),

    // =========================================================================
    // ACT 8 — Era IX Chronology Endgame & 100% Completion
    // =========================================================================
    chapter({
      id: 'act-8-chronology-endgame',
      title: 'Act 8 — Era IX Chronology Endgame & 100% Completion',
      summary: 'Reach Era IX, build Chrono-Forges & Deep-Time Archives, execute all 3 Epoch Leaps, and unlock 15/15 Achievements.',
    }),
    timeWarpUntil({
      id: 'warp-era9-endgame',
      target: 'section:chronoFacilities',
      title: 'Ascending to Era IX · Chronology Age',
      text: 'With all 8 Perks and 4 Challenge bonuses active, your empowered settlement surges past 50 Settlers, Devotion Tier 10, Space, and Era IX temporal infrastructure.',
      predicate: ({ state }) =>
        getSettlementEra(state).id === 'era9' &&
        (state.buildings?.chronoForge ?? 0) >= 1 &&
        (state.buildings?.chronoAnchor ?? 0) >= 1 &&
        (state.buildings?.deepTimeArchive ?? 0) >= 1 &&
        isAchievementUnlocked(state, 'grandMetropolis') &&
        isAchievementUnlocked(state, 'devotedOrder') &&
        isAchievementUnlocked(state, 'chronologyAge') &&
        isAchievementUnlocked(state, 'deepTimeArchivist'),
      chunkTicks: 3600,
    }),
    explain({
      id: 'explain-chrono-facilities',
      target: 'section:chronoFacilities',
      title: 'Chrono-Forge & Chrono-Anchor',
      text: 'Chrono-Forges refine Antimatter and Helion into Chrono Cells. Chrono-Anchors preserve a soft-capped fraction of resources across future Timeline Resets.',
      holdMs: 3800,
    }),
    explain({
      id: 'explain-deep-time-archive',
      target: 'section:deepTimeArchive',
      title: 'Deep-Time Archive & Chronicle Vaults',
      text: 'Deep-Time Archives and Chronicle Vaults scale global production, crafting, and global storage simultaneously as endgame resource sinks.',
      holdMs: 3600,
    }),
    timeWarpUntil({
      id: 'warp-season-leap-ready',
      target: 'epochLeap:seasonLeap',
      title: 'Charging Seasonal Leap',
      text: 'Accumulating Chrono Cells for your first deterministic Epoch Leap.',
      predicate: ({ state }) => canTriggerEpochLeap(state, 'seasonLeap'),
      chunkTicks: 600,
    }),
    action({
      id: 'trigger-season-leap',
      target: 'epochLeap:seasonLeap',
      title: 'Execute Seasonal Leap (90 Days)',
      text: 'Epoch Leaps are manual-only fast-forward jumps powered by Chrono Cells. Trigger Seasonal Leap to earn the Epoch Leaper achievement!',
      perform: ({ dispatch }) => dispatch({ type: 'EPOCH_LEAP', leapId: 'seasonLeap' }),
      isDone: ({ state, baseline }) =>
        (state.chronology?.leapsPerformed ?? 0) >=
        (baseline?.chronology?.leapsPerformed ?? 0) + 1,
    }),
    timeWarpUntil({
      id: 'warp-year-leap-ready',
      target: 'epochLeap:yearLeap',
      title: 'Cooling Down for Epochal Year',
      text: 'Clearing leap cooldown and charging Chrono Cells for a full 1-Year jump.',
      predicate: ({ state }) => canTriggerEpochLeap(state, 'yearLeap'),
      chunkTicks: 900,
    }),
    action({
      id: 'trigger-year-leap',
      target: 'epochLeap:yearLeap',
      title: 'Execute Epochal Year (360 Days)',
      text: 'Trigger Epochal Year to leap an entire 360-day calendar year in a single deterministic step.',
      perform: ({ dispatch }) => dispatch({ type: 'EPOCH_LEAP', leapId: 'yearLeap' }),
      isDone: ({ state, baseline }) =>
        (state.chronology?.leapsPerformed ?? 0) >=
        (baseline?.chronology?.leapsPerformed ?? 0) + 1,
    }),
    timeWarpUntil({
      id: 'warp-decade-leap-ready',
      target: 'epochLeap:decadeLeap',
      title: 'Charging Decade Surge',
      text: 'Clearing leap cooldown and charging 75 Chrono Cells for the 10-Year Decade Surge.',
      predicate: ({ state }) => canTriggerEpochLeap(state, 'decadeLeap'),
      chunkTicks: 1800,
    }),
    action({
      id: 'trigger-decade-leap',
      target: 'epochLeap:decadeLeap',
      title: 'Execute Decade Surge (10 Years)',
      text: 'Trigger Decade Surge to project your civilization 3,600 game days forward.',
      perform: ({ dispatch }) => dispatch({ type: 'EPOCH_LEAP', leapId: 'decadeLeap' }),
      isDone: ({ state, baseline }) =>
        (state.chronology?.leapsPerformed ?? 0) >=
        (baseline?.chronology?.leapsPerformed ?? 0) + 1,
    }),
    timeWarpUntil({
      id: 'warp-century-chronicle',
      target: 'ui:statsGrid',
      title: 'Confirming Century Chronicle (100 Years)',
      text: 'Verifying 100+ cumulative simulated years across this timeline.',
      predicate: ({ state }) => isAchievementUnlocked(state, 'centuryChronicle'),
      chunkTicks: 3600,
    }),
    action({
      id: 'equip-chrono-keeper',
      target: 'crest:chronoKeeper',
      title: 'Equip Chrono-Keeper Crest',
      text: 'Equip the Era IX Chrono-Keeper crest in the header.',
      perform: ({ dispatch }) =>
        dispatch({ type: 'SELECT_COSMETIC', kind: 'crest', id: 'chronoKeeper' }),
      isDone: ({ state }) => state.meta?.cosmetics?.crestId === 'chronoKeeper',
    }),
    action({
      id: 'equip-chronos-theme',
      target: 'theme:chronos',
      title: 'Equip Deep-Time Violet Theme',
      text: 'Switch to the Deep-Time Violet palette for the Era IX finale.',
      perform: ({ dispatch }) =>
        dispatch({ type: 'SELECT_COSMETIC', kind: 'theme', id: 'chronos' }),
      isDone: ({ state }) => state.meta?.cosmetics?.themeId === 'chronos',
    }),
    explain({
      id: 'finale-100-percent',
      target: 'section:achievementsStats',
      title: '100% Complete — Grand Chronicle Showcase',
      text: 'Tour complete: 15/15 Achievements, 8/8 Epoch Perks, 4/4 Challenge Directives, 8/8 Crests, 6/6 Chronicle Themes, and Era IX · Chronology Age mastered! Click Finish or Stop & Play From Here to keep commanding this timeline.',
      holdMs: 5500,
    }),
  ];
}
