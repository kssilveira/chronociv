import { BUILDINGS, RESOURCES } from '../engine/definitions.js';
import {
  canAfford,
  getBuildingCost,
  getCostProgress,
  getResourceCaps,
  getResourceRates,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToMaxBuilding,
} from '../engine/simulation.js';
import { formatDuration } from './format.js';

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatAmount(value, rate) {
  const isWhole = Math.abs(value - Math.round(value)) < 1e-6;
  if (isWhole && rate === 0) {
    return integerFormatter.format(Math.round(value));
  }
  return decimalFormatter.format(value);
}

function formatRate(rate) {
  const sign = rate >= 0 ? '+' : '';
  return `${sign}${decimalFormatter.format(rate)}/s`;
}

function formatCost(cost) {
  return Object.entries(cost)
    .map(([resourceId, amount]) => {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      return `${integerFormatter.format(amount)} ${name}`;
    })
    .join(', ');
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Mount the ChronoCiv UI once into `root` and return an `update(state)` handle
 * that mutates existing DOM nodes in place.
 */
export function mountUI(root, { onBuyBuilding, onToggleAutoBuy }) {
  const foodDef = RESOURCES.food;
  const gardenDef = BUILDINGS.gardenPlot;

  const shell = el('div', 'app-shell');

  // Header
  const header = el('header', 'top-bar');
  const titleGroup = el('div', 'title-group');
  const title = el('h1', 'brand-title', 'ChronoCiv');
  const eraBadge = el('span', 'era-badge', 'Era I · Dawn Camp');
  titleGroup.append(title, eraBadge);
  header.append(titleGroup);

  // Main two-column grid
  const main = el('main', 'workspace');

  // Resources panel
  const resourcesPanel = el('section', 'panel resources-panel');
  resourcesPanel.setAttribute('aria-labelledby', 'resources-heading');
  const resourcesHeading = el('h2', 'panel-title', 'Resources');
  resourcesHeading.id = 'resources-heading';

  const resourceCard = el('div', 'resource-card');
  const resourceRow = el('div', 'resource-header');
  const resourceNameGroup = el('div', 'resource-name-group');
  const resourceName = el('span', 'resource-name', foodDef.name);
  const fullBadge = el('span', 'status-pill status-full', 'Full');
  fullBadge.hidden = true;
  resourceNameGroup.append(resourceName, fullBadge);

  const resourceStats = el('div', 'resource-stats');
  const resourceAmount = el('span', 'resource-amount', '0 / 1,000');
  const resourceRate = el('span', 'resource-rate', '+0.0/s');
  resourceStats.append(resourceAmount, resourceRate);

  resourceRow.append(resourceNameGroup, resourceStats);

  const progressTrack = el('div', 'progress-track');
  progressTrack.setAttribute('role', 'progressbar');
  progressTrack.setAttribute('aria-label', `${foodDef.name} storage`);
  progressTrack.setAttribute('aria-valuemin', '0');
  progressTrack.setAttribute('aria-valuemax', String(foodDef.baseCap));
  progressTrack.setAttribute('aria-valuenow', '0');

  const progressFill = el('div', 'progress-fill');
  progressTrack.append(progressFill);

  const resourceMeta = el('div', 'resource-meta');
  const resourceEta = el('span', 'resource-eta', 'Full in —');
  resourceMeta.append(resourceEta);

  const resourceDesc = el('p', 'resource-description', foodDef.description);

  resourceCard.append(resourceRow, progressTrack, resourceMeta, resourceDesc);
  resourcesPanel.append(resourcesHeading, resourceCard);

  // Settlement panel
  const settlementPanel = el('section', 'panel settlement-panel');
  settlementPanel.setAttribute('aria-labelledby', 'settlement-heading');
  const settlementHeading = el('h2', 'panel-title', 'Settlement');
  settlementHeading.id = 'settlement-heading';

  // Buildings section
  const buildingGroup = el('div', 'control-group');
  const buildingLabel = el('h3', 'section-subtitle', 'Structures');
  const buildingCard = el('div', 'building-card');

  const gardenButton = el('button', 'action-btn building-btn');
  gardenButton.type = 'button';

  const gardenHeader = el('div', 'building-header');
  const gardenTitle = el('span', 'btn-title', gardenDef.name);
  const gardenCount = el('span', 'building-count', '0');
  gardenHeader.append(gardenTitle, gardenCount);

  const gardenDesc = el('p', 'building-desc', gardenDef.description);

  const gardenFooter = el('div', 'building-footer');
  const gardenOutput = el(
    'span',
    'building-output',
    `+${decimalFormatter.format(gardenDef.productionPerSecond.food)} ${foodDef.name}/s`,
  );
  const gardenCost = el('span', 'building-cost', `Cost: ${formatCost(gardenDef.baseCost)}`);
  gardenFooter.append(gardenOutput, gardenCost);

  gardenButton.append(gardenHeader, gardenDesc, gardenFooter);
  gardenButton.addEventListener('click', () => {
    onBuyBuilding?.(gardenDef.id);
  });

  const buildingControls = el('div', 'building-controls');
  const buildingEtas = el('div', 'building-etas');
  const buildingEta = el('span', 'building-eta', 'Ready');
  const buildingMaxEta = el('span', 'building-max-eta', 'Max in —');
  buildingEtas.append(buildingEta, buildingMaxEta);
  const autoBuyToggle = el('label', 'auto-buy-toggle');
  const autoBuyCheckbox = document.createElement('input');
  autoBuyCheckbox.type = 'checkbox';
  autoBuyCheckbox.className = 'auto-buy-checkbox';
  autoBuyCheckbox.setAttribute('aria-label', `Auto-buy ${gardenDef.name}`);

  const toggleSwitch = el('span', 'toggle-switch');
  toggleSwitch.setAttribute('aria-hidden', 'true');
  const toggleText = el('span', 'toggle-text', 'Auto-buy');

  autoBuyCheckbox.addEventListener('change', () => {
    onToggleAutoBuy?.(gardenDef.id, autoBuyCheckbox.checked);
  });

  autoBuyToggle.append(autoBuyCheckbox, toggleSwitch, toggleText);
  buildingControls.append(buildingEtas, autoBuyToggle);

  const buildingProgressTrack = el('div', 'building-progress-track');
  buildingProgressTrack.setAttribute('aria-hidden', 'true');
  const buildingProgressFill = el('div', 'building-progress-fill');
  buildingProgressTrack.append(buildingProgressFill);

  buildingCard.append(gardenButton, buildingProgressTrack, buildingControls);
  buildingGroup.append(buildingLabel, buildingCard);
  settlementPanel.append(settlementHeading, buildingGroup);

  main.append(resourcesPanel, settlementPanel);
  shell.append(header, main);
  root.replaceChildren(shell);

  function update(state, autoplay = null) {
    const caps = getResourceCaps(state);
    const rates = getResourceRates(state);

    const foodAmount = state.resources[foodDef.id] ?? 0;
    const foodCap = caps[foodDef.id] ?? foodDef.baseCap;
    const foodRate = rates[foodDef.id] ?? 0;
    const isFull = foodAmount >= foodCap - 1e-6;
    const fillPct = foodCap > 0 ? Math.min(100, Math.max(0, (foodAmount / foodCap) * 100)) : 0;

    resourceAmount.textContent = `${formatAmount(foodAmount, foodRate)} / ${integerFormatter.format(foodCap)}`;
    resourceRate.textContent = formatRate(foodRate);
    resourceRate.classList.toggle('is-positive', foodRate > 0);
    fullBadge.hidden = !isFull;
    resourceCard.classList.toggle('is-full', isFull);

    progressFill.style.width = `${fillPct.toFixed(2)}%`;
    progressTrack.setAttribute('aria-valuemax', String(foodCap));
    progressTrack.setAttribute('aria-valuenow', String(Math.round(foodAmount * 10) / 10));

    const timeToCap = getTimeToCapSeconds(state, foodDef.id);
    if (timeToCap === 0) {
      resourceEta.textContent = 'Full';
    } else if (timeToCap === null) {
      resourceEta.textContent = 'Full in —';
    } else {
      resourceEta.textContent = `Full in ${formatDuration(timeToCap)}`;
    }
    resourceEta.classList.toggle('is-full', timeToCap === 0);
    resourceEta.classList.toggle('is-active', timeToCap !== null && timeToCap > 0);

    const ownedGardenPlots = state.buildings[gardenDef.id] ?? 0;
    const nextCost = getBuildingCost(gardenDef.id, ownedGardenPlots);
    const affordable = canAfford(state, nextCost);
    const afford = getTimeToAfford(state, nextCost);
    const progress = getCostProgress(state, nextCost);
    const autoEnabled = Boolean(autoplay?.buildings?.[gardenDef.id]);

    gardenCount.textContent = integerFormatter.format(ownedGardenPlots);
    gardenCost.textContent = `Cost: ${formatCost(nextCost)}`;
    gardenButton.disabled = !affordable;
    gardenButton.classList.toggle('is-affordable', affordable);

    buildingProgressFill.style.width = `${(progress * 100).toFixed(2)}%`;
    buildingProgressFill.classList.toggle('is-ready', afford.status === 'ready');
    buildingProgressFill.classList.toggle('is-waiting', afford.status === 'waiting');
    buildingProgressFill.classList.toggle('is-capped', afford.status === 'capped');

    if (afford.status === 'ready') {
      buildingEta.textContent = 'Ready';
    } else if (afford.status === 'waiting') {
      buildingEta.textContent = `Ready in ${formatDuration(afford.seconds)}`;
    } else if (afford.status === 'capped') {
      buildingEta.textContent = 'Exceeds cap';
    } else {
      buildingEta.textContent = 'Ready in —';
    }
    buildingEta.classList.toggle('is-ready', afford.status === 'ready');
    buildingEta.classList.toggle('is-waiting', afford.status === 'waiting');
    buildingEta.classList.toggle('is-capped', afford.status === 'capped');

    const maxTime = getTimeToMaxBuilding(state, gardenDef.id);
    if (maxTime.status === 'maxed') {
      buildingMaxEta.textContent = 'Max';
    } else if (maxTime.status === 'waiting') {
      buildingMaxEta.textContent = `Max in ${formatDuration(maxTime.seconds)}`;
    } else {
      buildingMaxEta.textContent = 'Max in —';
    }
    buildingMaxEta.classList.toggle('is-maxed', maxTime.status === 'maxed');
    buildingMaxEta.classList.toggle('is-waiting', maxTime.status === 'waiting');

    autoBuyCheckbox.checked = autoEnabled;
    autoBuyToggle.classList.toggle('is-auto', autoEnabled);
    buildingCard.classList.toggle('is-auto', autoEnabled);
  }

  return { update };
}
