import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS,
  BUILDINGS,
  CARRY_OVER_EXCLUDED_RESOURCES,
  CHALLENGES,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  DEVOTION_TIERS,
  DOCTRINES,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  ERAS,
  EXPEDITIONS,
  FESTIVAL_COST,
  JOBS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SPACE_MISSIONS,
  SPACE_ZONES,
  STANDING_TIERS,
  TECHNOLOGIES,
  UPGRADES,
  WEATHER_CYCLE,
  WEATHER_STATES,
} from '../src/engine/definitions.js';
import { REPEATABLE_TOPO_ORDER } from '../src/engine/registries.js';

function assertResourceMapValid(map, context) {
  if (!map) return;
  for (const [resourceId, value] of Object.entries(map)) {
    assert.ok(RESOURCES[resourceId], `${context}: unknown resource "${resourceId}"`);
    assert.equal(typeof value, 'number', `${context}: non-numeric value for "${resourceId}"`);
    assert.ok(Number.isFinite(value), `${context}: non-finite value for "${resourceId}"`);
  }
}

function assertRequiresValid(requires, context) {
  if (!requires) return;
  if (requires.buildings) {
    for (const [buildingId, count] of Object.entries(requires.buildings)) {
      assert.ok(BUILDINGS[buildingId], `${context}: unknown required building "${buildingId}"`);
      assert.ok(Number.isInteger(count) && count >= 1, `${context}: invalid building count for "${buildingId}"`);
    }
  }
  if (requires.technologies) {
    for (const techId of requires.technologies) {
      assert.ok(TECHNOLOGIES[techId], `${context}: unknown required technology "${techId}"`);
    }
  }
  if (requires.upgrades) {
    for (const upgradeId of requires.upgrades) {
      assert.ok(UPGRADES[upgradeId], `${context}: unknown required upgrade "${upgradeId}"`);
    }
  }
  if (requires.missions) {
    for (const missionId of requires.missions) {
      assert.ok(SPACE_MISSIONS[missionId], `${context}: unknown required mission "${missionId}"`);
    }
  }
  if (requires.resources) {
    assertResourceMapValid(requires.resources, `${context}.requires.resources`);
  }
  if (requires.minDevotion !== undefined) {
    assert.equal(typeof requires.minDevotion, 'number', `${context}: invalid minDevotion`);
    assert.ok(requires.minDevotion >= 0, `${context}: negative minDevotion`);
  }
  if (requires.any) {
    assert.ok(Array.isArray(requires.any), `${context}: requires.any must be an array`);
    for (const branch of requires.any) {
      assertRequiresValid(branch, `${context}.requires.any`);
    }
  }
}

function collectMandatoryEdges(requires, edges) {
  if (!requires) return;
  if (requires.buildings) {
    for (const buildingId of Object.keys(requires.buildings)) {
      edges.push(`building:${buildingId}`);
    }
  }
  if (requires.technologies) {
    for (const techId of requires.technologies) {
      edges.push(`tech:${techId}`);
    }
  }
  if (requires.upgrades) {
    for (const upgradeId of requires.upgrades) {
      edges.push(`upgrade:${upgradeId}`);
    }
  }
  if (requires.missions) {
    for (const missionId of requires.missions) {
      edges.push(`mission:${missionId}`);
    }
  }
  if (requires.resources) {
    for (const resourceId of Object.keys(requires.resources)) {
      edges.push(`resource:${resourceId}`);
    }
  }
  if (typeof requires.minDevotion === 'number' && requires.minDevotion > 0) {
    edges.push('devotion');
  }
}

function isUnlockSatisfied(requires, unlocked) {
  if (!requires) return true;
  if (requires.buildings) {
    for (const id of Object.keys(requires.buildings)) {
      if (!unlocked.has(`building:${id}`)) return false;
    }
  }
  if (requires.technologies) {
    for (const id of requires.technologies) {
      if (!unlocked.has(`tech:${id}`)) return false;
    }
  }
  if (requires.upgrades) {
    for (const id of requires.upgrades) {
      if (!unlocked.has(`upgrade:${id}`)) return false;
    }
  }
  if (requires.missions) {
    for (const id of requires.missions) {
      if (!unlocked.has(`mission:${id}`)) return false;
    }
  }
  if (requires.resources) {
    for (const id of Object.keys(requires.resources)) {
      if (!unlocked.has(`resource:${id}`)) return false;
    }
  }
  if (typeof requires.minDevotion === 'number' && requires.minDevotion > 0) {
    if (!unlocked.has('devotion')) return false;
  }
  if (Array.isArray(requires.any) && requires.any.length > 0) {
    if (!requires.any.some((branch) => isUnlockSatisfied(branch, unlocked))) {
      return false;
    }
  }
  return true;
}

test('definitions cross-references in costs, yields, modifiers, and requires are valid', () => {
  for (const [id, def] of Object.entries(RESOURCES)) {
    assert.equal(def.id, id);
    assertRequiresValid(def.requires, `RESOURCES.${id}`);
    if (def.capBonus) {
      assert.ok(RESOURCES[def.capBonus.resource], `RESOURCES.${id}.capBonus: unknown resource "${def.capBonus.resource}"`);
      assert.ok(def.capBonus.perUnit > 0, `RESOURCES.${id}.capBonus.perUnit must be positive`);
      assert.ok(def.capBonus.maxRatio > 0, `RESOURCES.${id}.capBonus.maxRatio must be positive`);
    }
  }

  const zoneIds = new Set(SPACE_ZONES.map((z) => z.id));
  assert.ok(SPACE_ZONES.length >= 1);
  assert.equal(zoneIds.size, SPACE_ZONES.length, 'SPACE_ZONES IDs must be unique');
  for (const zone of SPACE_ZONES) {
    assert.ok(typeof zone.name === 'string' && zone.name.length > 0);
    assert.ok(typeof zone.sectionId === 'string' && zone.sectionId.length > 0);
  }

  for (const [id, def] of Object.entries(BUILDINGS)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.baseCost, `BUILDINGS.${id}.baseCost`);
    assertResourceMapValid(def.storageBonus, `BUILDINGS.${id}.storageBonus`);
    assertResourceMapValid(def.productionPerSecond, `BUILDINGS.${id}.productionPerSecond`);
    assertResourceMapValid(def.consumptionPerSecond, `BUILDINGS.${id}.consumptionPerSecond`);
    assertResourceMapValid(def.productionMultiplier, `BUILDINGS.${id}.productionMultiplier`);
    assertRequiresValid(def.requires, `BUILDINGS.${id}`);
    if (def.domain === 'space') {
      assert.ok(zoneIds.has(def.zone), `BUILDINGS.${id}.zone "${def.zone}" must exist in SPACE_ZONES`);
    }
    if (def.capacityFrom) {
      assert.ok(BUILDINGS[def.capacityFrom.building], `BUILDINGS.${id}.capacityFrom: unknown building "${def.capacityFrom.building}"`);
      assert.ok(def.capacityFrom.perBuilding > 0);
    }
  }

  for (const [id, def] of Object.entries(RECIPES)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.inputs, `RECIPES.${id}.inputs`);
    assertResourceMapValid(def.outputs, `RECIPES.${id}.outputs`);
    assertRequiresValid(def.requires, `RECIPES.${id}`);
  }

  for (const [id, def] of Object.entries(JOBS)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.productionPerSecond, `JOBS.${id}.productionPerSecond`);
    assertRequiresValid(def.requires, `JOBS.${id}`);
  }

  for (const [id, def] of Object.entries(TECHNOLOGIES)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.cost, `TECHNOLOGIES.${id}.cost`);
    assertRequiresValid(def.requires, `TECHNOLOGIES.${id}`);
  }

  for (const [id, def] of Object.entries(UPGRADES)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.cost, `UPGRADES.${id}.cost`);
    assertRequiresValid(def.requires, `UPGRADES.${id}`);

    if (def.buildingStorageBonus) {
      for (const buildingId of Object.keys(def.buildingStorageBonus)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingStorageBonus: unknown building "${buildingId}"`);
      }
    }
    if (def.buildingEffectMultiplier) {
      for (const buildingId of Object.keys(def.buildingEffectMultiplier)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingEffectMultiplier: unknown building "${buildingId}"`);
      }
    }
    if (def.buildingProductionBonus) {
      for (const [buildingId, resMap] of Object.entries(def.buildingProductionBonus)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingProductionBonus: unknown building "${buildingId}"`);
        assertResourceMapValid(resMap, `UPGRADES.${id}.buildingProductionBonus.${buildingId}`);
      }
    }
    if (def.buildingCostMultiplier) {
      for (const [buildingId, resMap] of Object.entries(def.buildingCostMultiplier)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingCostMultiplier: unknown building "${buildingId}"`);
        assertResourceMapValid(resMap, `UPGRADES.${id}.buildingCostMultiplier.${buildingId}`);
      }
    }
    if (def.recipeInputMultiplier) {
      for (const recipeId of Object.keys(def.recipeInputMultiplier)) {
        assert.ok(RECIPES[recipeId], `UPGRADES.${id}.recipeInputMultiplier: unknown recipe "${recipeId}"`);
      }
    }
    if (def.jobMultiplier) {
      for (const jobId of Object.keys(def.jobMultiplier)) {
        assert.ok(JOBS[jobId], `UPGRADES.${id}.jobMultiplier: unknown job "${jobId}"`);
      }
    }
    if (def.expeditionYieldMultiplier) {
      for (const expId of Object.keys(def.expeditionYieldMultiplier)) {
        assert.ok(EXPEDITIONS[expId], `UPGRADES.${id}.expeditionYieldMultiplier: unknown expedition "${expId}"`);
      }
    }
    if (def.buildingTradeYieldBonus) {
      for (const buildingId of Object.keys(def.buildingTradeYieldBonus)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingTradeYieldBonus: unknown building "${buildingId}"`);
      }
    }
    if (def.buildingCapacityBonus) {
      for (const buildingId of Object.keys(def.buildingCapacityBonus)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingCapacityBonus: unknown building "${buildingId}"`);
      }
    }
    if (def.buildingEnergyBonus) {
      for (const [buildingId, watts] of Object.entries(def.buildingEnergyBonus)) {
        assert.ok(BUILDINGS[buildingId], `UPGRADES.${id}.buildingEnergyBonus: unknown building "${buildingId}"`);
        assert.equal(typeof watts, 'number');
        assert.ok(Number.isFinite(watts) && watts > 0, `UPGRADES.${id}.buildingEnergyBonus.${buildingId} must be positive`);
      }
    }
  }

  for (const [id, def] of Object.entries(EXPEDITIONS)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.cost, `EXPEDITIONS.${id}.cost`);
    assertResourceMapValid(def.yields, `EXPEDITIONS.${id}.yields`);
    assertRequiresValid(def.requires, `EXPEDITIONS.${id}`);
  }

  assert.ok(Array.isArray(ERAS) && ERAS.length >= 1);
  for (const era of ERAS) {
    assertRequiresValid(era.requires, `ERAS.${era.id}`);
  }

  // Wave 1: Weather, Festivals, Devotion Tiers, and Doctrinal Tenets
  assert.ok(WEATHER_CYCLE.length === 12);
  for (const weatherId of WEATHER_CYCLE) {
    assert.ok(WEATHER_STATES[weatherId], `Unknown weather "${weatherId}" in WEATHER_CYCLE`);
  }
  assertResourceMapValid(FESTIVAL_COST, 'FESTIVAL_COST');
  assert.equal(DEVOTION_TIERS[0].minDevotion, 0);
  for (let i = 1; i < DEVOTION_TIERS.length; i += 1) {
    assert.ok(DEVOTION_TIERS[i].minDevotion > DEVOTION_TIERS[i - 1].minDevotion);
    assert.ok(DEVOTION_TIERS[i].productionBonus > DEVOTION_TIERS[i - 1].productionBonus);
  }
  for (const [id, def] of Object.entries(DOCTRINES)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.cost, `DOCTRINES.${id}.cost`);
    assertRequiresValid(def.requires, `DOCTRINES.${id}`);
  }

  // Wave 2: Polities & Standing Tiers
  assert.equal(STANDING_TIERS[0].minEmbassies, 0);
  for (let i = 1; i < STANDING_TIERS.length; i += 1) {
    assert.ok(STANDING_TIERS[i].minEmbassies > STANDING_TIERS[i - 1].minEmbassies);
  }
  for (const [id, def] of Object.entries(POLITIES)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.discoveryCost, `POLITIES.${id}.discoveryCost`);
    assertResourceMapValid(def.embassyBaseCost, `POLITIES.${id}.embassyBaseCost`);
    assertResourceMapValid(def.tradeCost, `POLITIES.${id}.tradeCost`);
    assertResourceMapValid(def.tradeYields, `POLITIES.${id}.tradeYields`);
    assertResourceMapValid(def.embassyBonusYields, `POLITIES.${id}.embassyBonusYields`);
    assertRequiresValid(def.requires, `POLITIES.${id}`);
    assert.ok(def.embassyCostRatio > 1);
  }

  // Wave 5: Space Missions
  for (const [id, def] of Object.entries(SPACE_MISSIONS)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.cost, `SPACE_MISSIONS.${id}.cost`);
    assertRequiresValid(def.requires, `SPACE_MISSIONS.${id}`);
    assert.ok(zoneIds.has(def.zone), `SPACE_MISSIONS.${id}.zone "${def.zone}" must exist in SPACE_ZONES`);
  }

  // Wave 7: Epoch Leaps & Carry-Over exclusions
  for (const [id, def] of Object.entries(EPOCH_LEAPS)) {
    assert.equal(def.id, id);
    assertResourceMapValid(def.baseCost, `EPOCH_LEAPS.${id}.baseCost`);
    assertRequiresValid(def.requires, `EPOCH_LEAPS.${id}`);
    assert.ok(Number.isInteger(def.leapTicks) && def.leapTicks > 0);
    assert.ok(Number.isInteger(def.cooldownTicks) && def.cooldownTicks > 0);
  }
  for (const resId of CARRY_OVER_EXCLUDED_RESOURCES) {
    assert.ok(RESOURCES[resId], `Unknown excluded carry-over resource "${resId}"`);
  }
});

test('definitions mandatory requires graph is acyclic and every entity is reachable from start', () => {
  const graph = new Map();
  const addNodes = (prefix, map) => {
    for (const [id, def] of Object.entries(map)) {
      const key = `${prefix}:${id}`;
      const deps = [];
      collectMandatoryEdges(def.requires, deps);
      graph.set(key, deps);
    }
  };

  addNodes('resource', RESOURCES);
  addNodes('building', BUILDINGS);
  addNodes('recipe', RECIPES);
  addNodes('job', JOBS);
  addNodes('tech', TECHNOLOGIES);
  addNodes('upgrade', UPGRADES);
  addNodes('expedition', EXPEDITIONS);
  addNodes('doctrine', DOCTRINES);
  addNodes('polity', POLITIES);
  addNodes('mission', SPACE_MISSIONS);
  addNodes('leap', EPOCH_LEAPS);
  graph.set('devotion', ['tech:theology', 'resource:faith']);

  const visiting = new Set();
  const visited = new Set();

  function dfs(node, stack) {
    if (visited.has(node)) return;
    if (visiting.has(node)) {
      assert.fail(`Cycle detected in mandatory requires graph: ${[...stack, node].join(' -> ')}`);
    }
    visiting.add(node);
    stack.push(node);
    for (const dep of graph.get(node) ?? []) {
      dfs(dep, stack);
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }

  for (const node of graph.keys()) {
    dfs(node, []);
  }

  // Fixed-point reachability from initial state + unlocked producers
  const unlocked = new Set();
  for (const [id, def] of Object.entries(RESOURCES)) {
    if ((def.initialAmount ?? 0) > 0) unlocked.add(`resource:${id}`);
  }

  let changed = true;
  while (changed) {
    changed = false;
    const tryUnlock = (key, requires, onUnlock) => {
      if (!unlocked.has(key) && isUnlockSatisfied(requires, unlocked)) {
        unlocked.add(key);
        changed = true;
      }
      if (unlocked.has(key) && onUnlock) {
        onUnlock();
      }
    };

    for (const [id, def] of Object.entries(BUILDINGS)) {
      tryUnlock(`building:${id}`, def.requires, () => {
        for (const resId of Object.keys(def.productionPerSecond ?? {})) {
          if (!unlocked.has(`resource:${resId}`)) {
            unlocked.add(`resource:${resId}`);
            changed = true;
          }
        }
      });
    }
    for (const [id, def] of Object.entries(RECIPES)) {
      tryUnlock(`recipe:${id}`, def.requires, () => {
        for (const resId of Object.keys(def.outputs ?? {})) {
          if (!unlocked.has(`resource:${resId}`)) {
            unlocked.add(`resource:${resId}`);
            changed = true;
          }
        }
      });
    }
    for (const [id, def] of Object.entries(JOBS)) {
      tryUnlock(`job:${id}`, def.requires, () => {
        for (const resId of Object.keys(def.productionPerSecond ?? {})) {
          if (!unlocked.has(`resource:${resId}`)) {
            unlocked.add(`resource:${resId}`);
            changed = true;
          }
        }
      });
    }
    for (const [id, def] of Object.entries(TECHNOLOGIES)) {
      tryUnlock(`tech:${id}`, def.requires);
    }
    for (const [id, def] of Object.entries(UPGRADES)) {
      tryUnlock(`upgrade:${id}`, def.requires, () => {
        for (const resMap of Object.values(def.buildingProductionBonus ?? {})) {
          for (const resId of Object.keys(resMap ?? {})) {
            if (!unlocked.has(`resource:${resId}`)) {
              unlocked.add(`resource:${resId}`);
              changed = true;
            }
          }
        }
      });
    }
    for (const [id, def] of Object.entries(EXPEDITIONS)) {
      tryUnlock(`expedition:${id}`, def.requires, () => {
        for (const resId of Object.keys(def.yields ?? {})) {
          if (!unlocked.has(`resource:${resId}`)) {
            unlocked.add(`resource:${resId}`);
            changed = true;
          }
        }
      });
    }
    for (const [id, def] of Object.entries(RESOURCES)) {
      tryUnlock(`resource:${id}`, def.requires);
    }
    tryUnlock('devotion', { technologies: ['theology'], resources: { faith: 1 } });
    for (const [id, def] of Object.entries(DOCTRINES)) {
      tryUnlock(`doctrine:${id}`, def.requires);
    }
    for (const [id, def] of Object.entries(POLITIES)) {
      tryUnlock(`polity:${id}`, def.requires, () => {
        for (const resId of Object.keys(def.tradeYields ?? {})) {
          if (!unlocked.has(`resource:${resId}`)) {
            unlocked.add(`resource:${resId}`);
            changed = true;
          }
        }
        for (const resId of Object.keys(def.embassyBonusYields ?? {})) {
          if (!unlocked.has(`resource:${resId}`)) {
            unlocked.add(`resource:${resId}`);
            changed = true;
          }
        }
      });
    }
    for (const [id, def] of Object.entries(SPACE_MISSIONS)) {
      tryUnlock(`mission:${id}`, def.requires);
    }
    for (const [id, def] of Object.entries(EPOCH_LEAPS)) {
      tryUnlock(`leap:${id}`, def.requires);
    }
  }

  for (const node of graph.keys()) {
    assert.ok(unlocked.has(node), `Entity ${node} is unreachable from initial state`);
  }
});

test('REPEATABLE_TOPO_ORDER is strictly acyclic across recipes, expeditions, and polity trades', () => {
  const indexByKey = new Map(REPEATABLE_TOPO_ORDER.map((k, idx) => [k, idx]));
  assert.equal(
    REPEATABLE_TOPO_ORDER.length,
    Object.keys(RECIPES).length + Object.keys(EXPEDITIONS).length + Object.keys(POLITIES).length,
  );
  const getInputs = (key) => {
    if (key.startsWith('R:')) return RECIPES[key.slice(2)].inputs ?? {};
    if (key.startsWith('E:')) return EXPEDITIONS[key.slice(2)].cost ?? {};
    return POLITIES[key.slice(2)].tradeCost ?? {};
  };
  const getOutputs = (key) => {
    if (key.startsWith('R:')) return RECIPES[key.slice(2)].outputs ?? {};
    if (key.startsWith('E:')) return EXPEDITIONS[key.slice(2)].yields ?? {};
    const p = POLITIES[key.slice(2)];
    return { ...(p.tradeYields ?? {}), ...(p.embassyBonusYields ?? {}) };
  };
  for (const u of REPEATABLE_TOPO_ORDER) {
    const outs = Object.keys(getOutputs(u));
    for (const v of REPEATABLE_TOPO_ORDER) {
      if (u === v) continue;
      const ins = getInputs(v);
      if (outs.some((r) => (ins[r] ?? 0) > 0)) {
        assert.ok(
          indexByKey.get(u) < indexByKey.get(v),
          `Expected ${u} before ${v} in REPEATABLE_TOPO_ORDER`,
        );
      }
    }
  }
});

test('Wave 6 EPOCH_PERKS, CHALLENGES, ACHIEVEMENTS, and COSMETICS cross-references are valid and acyclic', () => {
  const eraIdSet = new Set(ERAS.map((e) => e.id));

  for (const [id, def] of Object.entries(EPOCH_PERKS)) {
    assert.equal(def.id, id);
    assert.ok(def.cost > 0);
    if (def.requires?.perks) {
      for (const reqId of def.requires.perks) {
        assert.ok(EPOCH_PERKS[reqId], `Unknown required perk ${reqId} on ${id}`);
        assert.notEqual(reqId, id);
      }
    }
    if (def.headStart?.resources) {
      assertResourceMapValid(def.headStart.resources, `EPOCH_PERKS.${id}.headStart.resources`);
    }
    if (def.headStart?.buildings) {
      for (const bId of Object.keys(def.headStart.buildings)) {
        assert.ok(BUILDINGS[bId], `Unknown headStart building ${bId} on ${id}`);
      }
    }
    if (def.headStart?.technologies) {
      for (const tId of def.headStart.technologies) {
        assert.ok(TECHNOLOGIES[tId], `Unknown headStart tech ${tId} on ${id}`);
      }
    }
    if (def.unlocksCrest) {
      assert.ok(COSMETIC_CRESTS[def.unlocksCrest], `Unknown crest ${def.unlocksCrest} on ${id}`);
    }
  }

  for (const [id, def] of Object.entries(CHALLENGES)) {
    assert.equal(def.id, id);
    assertRequiresValid(def.goal, `CHALLENGES.${id}.goal`);
    assert.ok(def.legacyReward > 0);
    assert.ok(COSMETIC_CRESTS[def.crestId], `Unknown crest ${def.crestId} on challenge ${id}`);
  }

  for (const [id, def] of Object.entries(ACHIEVEMENTS)) {
    assert.equal(def.id, id);
    if (def.criteria?.eraId) {
      assert.ok(eraIdSet.has(def.criteria.eraId), `Unknown eraId ${def.criteria.eraId} on achievement ${id}`);
    }
    if (def.criteria?.buildings) {
      for (const bId of Object.keys(def.criteria.buildings)) {
        assert.ok(BUILDINGS[bId], `Unknown building ${bId} on achievement ${id}`);
      }
    }
  }

  assert.ok(COSMETIC_CRESTS.none);
  assert.ok(COSMETIC_CRESTS.chronoKeeper);
  assert.ok(COSMETIC_THEMES.obsidian);
  assert.ok(COSMETIC_THEMES.chronos);
  assert.ok(eraIdSet.has('era9'));
  assert.ok(RESOURCES.chronoCell);
});
