import {
  BUILDINGS,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  UPGRADES,
} from '../engine/definitions.js';
import {
  getBuildingEffectMultiplier,
  getBuildingEnergyProduction,
  getBuildingProductionPerSecond,
  getBuildingStorageMultiplier,
  getEnergyContext,
  getHarborShipCapacityPerUnit,
  getSettlerFoodUpkeepPerSecond,
  getShipHarborStorageBonus,
  hasBuildingOutputRoom,
  isRequirementMet,
} from '../engine/simulation.js';
import { createIconElement, createIconSlot, hasIcon, setIconSlot } from './icons.js';

export { createIconElement, createIconSlot, hasIcon, setIconSlot };

export const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

export const decimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const twoDecimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const preciseAmountFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});

export const rateFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 3,
});

export const upkeepFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function setTutorialTarget(element, targetId) {
  if (!element || !targetId) return element;
  element.dataset.tutorial = targetId;
  return element;
}

export function findTutorialTarget(root, targetId) {
  if (!root || !targetId) return null;
  if (typeof root.querySelector === 'function') {
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(targetId)
        : String(targetId).replace(/["\\]/g, '\\$&');
    const found = root.querySelector(`[data-tutorial="${escaped}"]`);
    if (found) return found;
  }
  if (root.dataset?.tutorial === targetId) {
    return root;
  }
  for (const child of root.children ?? []) {
    const match = findTutorialTarget(child, targetId);
    if (match) return match;
  }
  return null;
}

export function setTooltipField(target, textKey, toneKey, text, tone = '') {
  if (target.dataset[textKey] !== text) {
    target.dataset[textKey] = text;
  }
  if ((target.dataset[toneKey] ?? '') !== tone) {
    if (tone) {
      target.dataset[toneKey] = tone;
    } else {
      delete target.dataset[toneKey];
    }
  }
}

export function setTooltipStatus(target, text, tone = '') {
  setTooltipField(target, 'tooltipStatus', 'tooltipStatusTone', text, tone);
}

export function setTooltipMaxStatus(target, text, tone = '') {
  setTooltipField(target, 'tooltipMax', 'tooltipMaxTone', text, tone);
}

export function createAutoToggle(ariaLabel, onChange) {
  const label = el('label', 'auto-buy-toggle');
  label.title = ariaLabel;
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'auto-buy-checkbox';
  checkbox.setAttribute('aria-label', ariaLabel);

  const toggleSwitch = el('span', 'toggle-switch');
  toggleSwitch.setAttribute('aria-hidden', 'true');

  checkbox.addEventListener('change', () => {
    onChange?.(checkbox.checked);
  });

  label.append(checkbox, toggleSwitch);
  return { label, checkbox };
}

export function formatAmount(value, rate, decimals = 1) {
  const isWhole = Math.abs(value - Math.round(value)) < 1e-6;
  if (isWhole && rate === 0) {
    return integerFormatter.format(Math.round(value));
  }
  if (decimals >= 2) {
    return twoDecimalFormatter.format(value);
  }
  return decimalFormatter.format(value);
}

export function formatRate(rate) {
  const sign = rate >= 0 ? '+' : '';
  return `${sign}${rateFormatter.format(rate)}/s`;
}

export function formatResourceList(amounts) {
  return Object.entries(amounts)
    .map(([resourceId, amount]) => {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      return `${preciseAmountFormatter.format(amount)} ${name}`;
    })
    .join(', ');
}

export function formatRateMap(rates) {
  return Object.entries(rates)
    .map(([resourceId, perSecond]) => {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      const sign = perSecond >= 0 ? '+' : '';
      return `${sign}${rateFormatter.format(perSecond)} ${name}/s`;
    })
    .join(', ');
}

export function formatSignedDelta(delta, def) {
  const sign = delta >= 0 ? '+' : '−';
  const abs = Math.abs(delta);
  const formatter = (def?.displayDecimals ?? 0) >= 2 ? twoDecimalFormatter : preciseAmountFormatter;
  return `${sign}${formatter.format(abs)} ${def?.name ?? ''}`.trim();
}

export function isEffectResourceVisible(state, resourceId, rates = null, hideLocked = true) {
  if (!state || !hideLocked) return true;
  const resDef = RESOURCES[resourceId];
  if (!resDef?.requires) return true;
  return (
    isRequirementMet(state, resDef.requires) ||
    (state.resources?.[resourceId] ?? 0) > 1e-6 ||
    (rates?.[resourceId] ?? 0) !== 0
  );
}

export function isResourceVisible(state, def, amount, cap, rate) {
  if (def.hiddenWhenEmpty) {
    return !(amount <= 1e-6 && rate === 0);
  }
  if (def.requires) {
    return isRequirementMet(state, def.requires) || amount > 1e-6 || rate !== 0;
  }
  return !((def.baseCap ?? 0) <= 0 && cap <= 0 && amount <= 1e-6);
}

export function formatBuildingEffect(def, state = null, rates = null, caps = null, hideLocked = true) {
  const parts = [];
  const prodPerSecond = state
    ? getBuildingProductionPerSecond(state, def.id)
    : (def.productionPerSecond ?? {});
  if (def.consumptionPerSecond) {
    const visibleConsumption = {};
    for (const [resourceId, perSecond] of Object.entries(def.consumptionPerSecond)) {
      if (perSecond > 0 && isEffectResourceVisible(state, resourceId, rates, hideLocked)) {
        visibleConsumption[resourceId] = -perSecond;
      }
    }
    const visibleProd = {};
    for (const [resourceId, perSecond] of Object.entries(prodPerSecond)) {
      if (isEffectResourceVisible(state, resourceId, rates, hideLocked)) {
        visibleProd[resourceId] = perSecond;
      }
    }
    const consStr = formatRateMap(visibleConsumption);
    const prodStr = formatRateMap(visibleProd);
    if (consStr && prodStr) {
      parts.push(`${consStr} → ${prodStr}`);
    } else if (consStr) {
      parts.push(consStr);
    } else if (prodStr) {
      parts.push(prodStr);
    }
  } else if (Object.keys(prodPerSecond).length > 0) {
    const visibleRates = {};
    for (const [resourceId, perSecond] of Object.entries(prodPerSecond)) {
      if (isEffectResourceVisible(state, resourceId, rates, hideLocked)) {
        visibleRates[resourceId] = perSecond;
      }
    }
    const prod = formatRateMap(visibleRates);
    if (prod) parts.push(prod);
  }
  if (def.storageBonus) {
    const storageMult = state ? getBuildingStorageMultiplier(state, def.id) : 1;
    for (const [resourceId, bonus] of Object.entries(def.storageBonus)) {
      if (!isEffectResourceVisible(state, resourceId, rates, hideLocked)) continue;
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      parts.push(`+${integerFormatter.format(Math.round(bonus * storageMult))} Max ${name}`);
    }
  }
  if (def.productionMultiplier) {
    const effectMult = state ? getBuildingEffectMultiplier(state, def.id) : 1;
    for (const [resourceId, bonus] of Object.entries(def.productionMultiplier)) {
      if (!isEffectResourceVisible(state, resourceId, rates, hideLocked)) continue;
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      parts.push(`+${integerFormatter.format(Math.round(bonus * effectMult * 100))}% ${name}`);
    }
  }
  if (def.craftBonus) {
    const effectMult = state ? getBuildingEffectMultiplier(state, def.id) : 1;
    parts.push(`+${integerFormatter.format(Math.round(def.craftBonus * effectMult * 100))}% Craft output`);
  }
  if (def.foodUpkeepReduction) {
    const foodName = RESOURCES.food?.name ?? 'Food';
    parts.push(`-${preciseAmountFormatter.format(def.foodUpkeepReduction * 100)}% ${foodName} upkeep`);
  }
  if (def.moralePenaltyReduction) {
    parts.push(
      `-${preciseAmountFormatter.format(def.moralePenaltyReduction * 100)}% Overpopulation penalty`,
    );
  }
  if (def.luxuryUpkeepReduction) {
    parts.push(
      `-${preciseAmountFormatter.format(def.luxuryUpkeepReduction * 100)}% Luxury upkeep`,
    );
  }
  if (def.moraleBonus) {
    parts.push(`+${preciseAmountFormatter.format(def.moraleBonus * 100)}% Morale`);
  }
  const energyProd = state ? getBuildingEnergyProduction(state, def.id) : (def.energyProduction ?? 0);
  if (energyProd > 0) {
    parts.push(`+${preciseAmountFormatter.format(energyProd)} W Power`);
  }
  if ((def.energyConsumption ?? 0) > 0) {
    parts.push(`-${preciseAmountFormatter.format(def.energyConsumption)} W Power`);
  }
  if ((def.globalProductionBonus ?? 0) > 0) {
    const effectMult = state ? getBuildingEffectMultiplier(state, def.id) : 1;
    parts.push(
      `+${preciseAmountFormatter.format(def.globalProductionBonus * effectMult * 100)}% Global production`,
    );
  }
  if ((def.launchCostReduction ?? 0) > 0) {
    const effectMult = state ? getBuildingEffectMultiplier(state, def.id) : 1;
    parts.push(
      `-${preciseAmountFormatter.format(def.launchCostReduction * effectMult * 100)}% Launch costs`,
    );
  }
  if ((def.globalStorageBonus ?? 0) > 0) {
    const effectMult = state ? getBuildingEffectMultiplier(state, def.id) : 1;
    parts.push(
      `+${preciseAmountFormatter.format(def.globalStorageBonus * effectMult * 100)}% Global storage`,
    );
  }
  if ((def.resetCarryOverFraction ?? 0) > 0) {
    const effectMult = state ? getBuildingEffectMultiplier(state, def.id) : 1;
    parts.push(
      `+${preciseAmountFormatter.format(def.resetCarryOverFraction * effectMult * 100)}% Reset carry-over`,
    );
  }
  if (state && (def.energyConsumption ?? 0) > 0 && (state.buildings?.[def.id] ?? 0) > 0) {
    const energy = getEnergyContext(state);
    if (energy.brownout) {
      parts.push(`Brownout (${integerFormatter.format(Math.round(energy.efficiency * 100))}% eff.)`);
    }
  }
  if (def.shipCapacity) {
    const shipCap = state ? getHarborShipCapacityPerUnit(state) : def.shipCapacity;
    parts.push(`+${integerFormatter.format(shipCap)} Ship capacity`);
  }
  if (def.harborStorageBonus) {
    const harborBonus = state ? getShipHarborStorageBonus(state) : def.harborStorageBonus;
    parts.push(`+${preciseAmountFormatter.format(harborBonus * 100)}% Harbor storage`);
  }
  if (def.tradeYieldBonus) {
    parts.push(`+${preciseAmountFormatter.format(def.tradeYieldBonus * 100)}% Trade yields`);
  }
  if (def.id === 'tradepost' && state?.upgrades?.merchantGuilds === true) {
    const bonus = UPGRADES.merchantGuilds?.buildingTradeYieldBonus?.tradepost ?? 0;
    if (bonus > 0) {
      parts.push(`+${preciseAmountFormatter.format(bonus * 100)}% Trade yields`);
    }
  }
  if (def.housing) {
    const label = def.housing === 1 ? 'Settler' : 'Settlers';
    const perSettler = state ? getSettlerFoodUpkeepPerSecond(state) : SETTLER_FOOD_UPKEEP_PER_SECOND;
    const upkeep = def.housing * perSettler;
    const foodName = RESOURCES.food?.name ?? 'Food';
    parts.push(`+${integerFormatter.format(def.housing)} ${label} (-${upkeepFormatter.format(upkeep)} ${foodName}/s)`);
  }
  if (def.toggleable && state) {
    const owned = Math.max(0, state.buildings?.[def.id] ?? 0);
    const active = Math.min(owned, state.activeBuildings?.[def.id] ?? 0);
    if (owned > 0 && active > 0) {
      if (!hasBuildingOutputRoom(state, def.id, caps ? { caps } : null)) {
        const outputNames = Object.keys(prodPerSecond)
          .map((resId) => RESOURCES[resId]?.name ?? resId)
          .join(', ');
        parts.push(outputNames ? `Paused (${outputNames} full)` : 'Paused (storage full)');
      } else {
        const activeCons = {};
        for (const [resourceId, perSecond] of Object.entries(def.consumptionPerSecond ?? {})) {
          if (perSecond > 0 && isEffectResourceVisible(state, resourceId, rates, hideLocked)) {
            activeCons[resourceId] = -active * perSecond;
          }
        }
        const activeProd = {};
        for (const [resourceId, perSecond] of Object.entries(prodPerSecond)) {
          if (isEffectResourceVisible(state, resourceId, rates, hideLocked)) {
            activeProd[resourceId] = active * perSecond;
          }
        }
        const consStr = formatRateMap(activeCons);
        const prodStr = formatRateMap(activeProd);
        const totalStr = consStr && prodStr ? `${consStr} → ${prodStr}` : consStr || prodStr;
        const activeExtras = [];
        if (totalStr) {
          activeExtras.push(totalStr);
        }
        if (energyProd > 0) {
          activeExtras.push(`+${preciseAmountFormatter.format(active * energyProd)} W Power`);
        }
        if ((def.energyConsumption ?? 0) > 0) {
          activeExtras.push(
            `-${preciseAmountFormatter.format(active * def.energyConsumption)} W Power`,
          );
        }
        if ((def.globalProductionBonus ?? 0) > 0) {
          const effectMult = getBuildingEffectMultiplier(state, def.id);
          activeExtras.push(
            `+${preciseAmountFormatter.format(active * def.globalProductionBonus * effectMult * 100)}% Global production`,
          );
        }
        if (activeExtras.length > 0) {
          parts.push(
            `Active (${integerFormatter.format(active)}/${integerFormatter.format(owned)}): ${activeExtras.join(' · ')}`,
          );
        }
      }
    }
  }
  return parts.join(' · ');
}

function isSelfBuildingBranch(branch, selfBuildingId) {
  if (!selfBuildingId || !branch || typeof branch !== 'object') return false;
  const keys = Object.keys(branch);
  if (keys.length !== 1 || keys[0] !== 'buildings') return false;
  const bKeys = Object.keys(branch.buildings ?? {});
  return bKeys.length === 1 && bKeys[0] === selfBuildingId;
}

export function formatRequirementParts(requires, parts = [], selfBuildingId = null) {
  if (!requires) return parts;
  for (const [buildingId, minCount] of Object.entries(requires.buildings ?? {})) {
    const name = BUILDINGS[buildingId]?.name ?? buildingId;
    parts.push(`${integerFormatter.format(minCount)} ${name}`);
  }
  for (const techId of requires.technologies ?? []) {
    const name = TECHNOLOGIES[techId]?.name ?? techId;
    parts.push(name);
  }
  for (const upgradeId of requires.upgrades ?? []) {
    const name = UPGRADES[upgradeId]?.name ?? upgradeId;
    parts.push(name);
  }
  for (const missionId of requires.missions ?? []) {
    const name = SPACE_MISSIONS[missionId]?.name ?? missionId;
    parts.push(name);
  }
  for (const [resourceId, minAmount] of Object.entries(requires.resources ?? {})) {
    const name = RESOURCES[resourceId]?.name ?? resourceId;
    parts.push(`${integerFormatter.format(minAmount)} ${name}`);
  }
  if (typeof requires.minDevotion === 'number' && requires.minDevotion > 0) {
    parts.push(`${integerFormatter.format(requires.minDevotion)} Devotion`);
  }
  if (Array.isArray(requires.any) && requires.any.length > 0) {
    const branches = requires.any
      .filter((branch) => !isSelfBuildingBranch(branch, selfBuildingId))
      .map((branch) => formatRequirementParts(branch, [], selfBuildingId).join(', '))
      .filter(Boolean);
    if (branches.length > 0) {
      parts.push(branches.join(' or '));
    }
  }
  return parts;
}

export function formatRequirementText(requires, selfBuildingId = null) {
  const parts = formatRequirementParts(requires, [], selfBuildingId);
  return parts.length > 0 ? `Requires ${parts.join(', ')}` : '';
}
