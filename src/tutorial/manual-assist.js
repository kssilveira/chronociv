import { BUILDINGS, TECHNOLOGIES, UPGRADES } from '../engine/definitions.js';
import {
  canAfford,
  canBuyUpgrade,
  canCraftRecipe,
  canLaunchExpedition,
  canResearchTech,
  computeAutoplayJobTargets,
  getBuildingCost,
  getIdleSettlers,
  getMaxCraftCount,
  getResourceCaps,
  hasExpeditionOutputRoom,
  isBuildingUnlocked,
  isExpeditionUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  wouldBuildingMakeRateNegative,
} from '../engine/simulation.js';

export const IRONMAN_JOB_AUTOPLAY = Object.freeze({
  jobs: Object.freeze({
    farmer: true,
    woodcutter: true,
    scholar: true,
    hunter: true,
    miner: true,
  }),
});

const IRONMAN_TECH_ORDER = Object.freeze([
  'agriculture',
  'archery',
  'mining',
  'mathematics',
  'writing',
  'philosophy',
]);

const IRONMAN_UPGRADE_ORDER = Object.freeze([
  'bolas',
  'mineralHoes',
  'mineralAxe',
  'expandedBarns',
]);

/**
 * Deterministically choose the next valid manual player action during an Ironman
 * run (where game autoplay is forbidden) toward researching Philosophy.
 * Returns `{ action, target, label }` or `null` when waiting on resource accrual.
 */
export function chooseManualAssistAction(state) {
  if (!state) return null;

  // 1. Research Philosophy-path technologies as soon as affordable.
  for (const techId of IRONMAN_TECH_ORDER) {
    if (!isTechResearched(state, techId) && canResearchTech(state, techId)) {
      const name = TECHNOLOGIES[techId]?.name ?? techId;
      return {
        action: { type: 'RESEARCH_TECH', techId },
        target: `tech:${techId}`,
        label: `Research ${name}`,
      };
    }
  }

  // 2. Balance and assign settlers across food-first jobs.
  const jobTargets = computeAutoplayJobTargets(state, IRONMAN_JOB_AUTOPLAY);
  if (jobTargets) {
    for (const [jobId, targetCount] of Object.entries(jobTargets)) {
      const current = state.jobs?.[jobId] ?? 0;
      if (current > targetCount) {
        return {
          action: { type: 'ASSIGN_JOB', jobId, delta: targetCount - current },
          target: `job:${jobId}`,
          label: `Rebalance ${jobId}`,
        };
      }
    }
    const idle = getIdleSettlers(state);
    if (idle > 0) {
      for (const [jobId, targetCount] of Object.entries(jobTargets)) {
        const current = state.jobs?.[jobId] ?? 0;
        if (current < targetCount) {
          return {
            action: {
              type: 'ASSIGN_JOB',
              jobId,
              delta: Math.min(idle, targetCount - current),
            },
            target: `job-plus:${jobId}`,
            label: `Assign ${jobId}`,
          };
        }
      }
    }
  }

  // 3. Send hunters for Furs (Parchment & Morale).
  if (
    isExpeditionUnlocked(state, 'sendHunters') &&
    canLaunchExpedition(state, 'sendHunters') &&
    hasExpeditionOutputRoom(state, 'sendHunters')
  ) {
    return {
      action: { type: 'LAUNCH_EXPEDITION', expeditionId: 'sendHunters' },
      target: 'expedition:sendHunters',
      label: 'Send Hunters',
    };
  }

  // 4. Purchase key early-game upgrades.
  for (const upgradeId of IRONMAN_UPGRADE_ORDER) {
    if (canBuyUpgrade(state, upgradeId)) {
      const name = UPGRADES[upgradeId]?.name ?? upgradeId;
      return {
        action: { type: 'BUY_UPGRADE', upgradeId },
        target: `upgrade:${upgradeId}`,
        label: `Buy ${name}`,
      };
    }
  }

  // 5. Build Amphitheatres for Culture cap & production before crafting Manuscripts.
  const amphOwned = state.buildings?.amphitheatre ?? 0;
  if (isBuildingUnlocked(state, 'amphitheatre') && amphOwned < 3) {
    const amphCost = getBuildingCost('amphitheatre', amphOwned, state);
    if (canAfford(state, amphCost)) {
      return {
        action: { type: 'BUY_BUILDING', buildingId: 'amphitheatre' },
        target: 'building:amphitheatre',
        label: 'Build Amphitheatre',
      };
    }
  }

  // 6. Craft Manuscripts and Parchment toward Philosophy (10 Manuscripts).
  const manuscripts = state.resources?.manuscript ?? 0;
  if (isRecipeUnlocked(state, 'craftManuscript') && amphOwned >= 1 && manuscripts < 10) {
    const maxCount = getMaxCraftCount(state, 'craftManuscript');
    if (maxCount >= 1 && (amphOwned >= 3 || (state.resources?.parchment ?? 0) >= 15)) {
      return {
        action: {
          type: 'CRAFT_RECIPE',
          recipeId: 'craftManuscript',
          count: Math.min(maxCount, 10 - Math.floor(manuscripts)),
        },
        target: 'recipe:craftManuscript',
        label: 'Craft Manuscript',
      };
    }
  }

  if (isRecipeUnlocked(state, 'craftParchment') && manuscripts < 10) {
    const fursReserve = 1;
    const craftable = Math.floor(((state.resources?.furs ?? 0) - fursReserve) / 100);
    if (craftable >= 1) {
      return {
        action: { type: 'CRAFT_RECIPE', recipeId: 'craftParchment', count: craftable },
        target: 'recipe:craftParchment',
        label: 'Craft Parchment',
      };
    }
  }

  if (
    (state.buildings?.hut ?? 0) === 0 &&
    (state.resources?.wood ?? 0) < 5 &&
    isRecipeUnlocked(state, 'refineFood') &&
    canCraftRecipe(state, 'refineFood')
  ) {
    return {
      action: { type: 'CRAFT_RECIPE', recipeId: 'refineFood', count: 1 },
      target: 'recipe:refineFood',
      label: 'Refine Food into Wood',
    };
  }

  // 7. Expand settlement buildings safely up to Ironman targets.
  const caps = getResourceCaps(state);
  const needSciCap = (caps.science ?? 0) < 1650;
  const buildingTargets = [
    ['gardenPlot', 10],
    ['hut', 6],
    ['workshop', 4],
    ['mine', 4],
    ['barn', 4],
    ['library', needSciCap ? 8 : 5],
    ['academy', needSciCap ? 2 : 1],
    ['amphitheatre', 4],
  ];

  for (const [buildingId, maxOwned] of buildingTargets) {
    const owned = state.buildings?.[buildingId] ?? 0;
    if (owned >= maxOwned || !isBuildingUnlocked(state, buildingId)) {
      continue;
    }
    const cost = getBuildingCost(buildingId, owned, state);
    if (canAfford(state, cost) && !wouldBuildingMakeRateNegative(state, buildingId, IRONMAN_JOB_AUTOPLAY)) {
      const name = BUILDINGS[buildingId]?.name ?? buildingId;
      return {
        action: { type: 'BUY_BUILDING', buildingId },
        target: `building:${buildingId}`,
        label: `Build ${name}`,
      };
    }
  }

  return null;
}
