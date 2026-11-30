import { BUILDINGS, RESOURCES } from '../engine/definitions.js';
import {
  canAfford,
  getBuildingCost,
  getBuildingMaxProgress,
  getCostProgress,
  getResourceCaps,
  getResourceRates,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToMaxBuilding,
} from '../engine/simulation.js';
import { DEFAULT_TIMELINE_SPEED, TIMELINE_SPEED_OPTIONS } from '../runtime/manager.js';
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
 * Mount the ChronoCiv UI once into `root` and return an `update(snapshot)` handle
 * that mutates existing DOM nodes in place.
 */
export function mountUI(
  root,
  {
    onBuyBuilding,
    onToggleAutoBuy,
    onNewTimeline,
    onSelectTimeline,
    onDeleteTimeline,
    onSetTimelineSpeed,
  },
) {
  const foodDef = RESOURCES.food;
  const gardenDef = BUILDINGS.gardenPlot;

  const shell = el('div', 'app-shell');

  // Header
  const header = el('header', 'top-bar');
  const titleGroup = el('div', 'title-group');
  const title = el('h1', 'brand-title', 'ChronoCiv');
  const eraBadge = el('span', 'era-badge', 'Era I · Dawn Camp');
  titleGroup.append(title, eraBadge);

  const newTimelineBtn = el('button', 'new-timeline-btn', '+ New Parallel Game');
  newTimelineBtn.type = 'button';
  newTimelineBtn.addEventListener('click', () => {
    onNewTimeline?.();
  });

  header.append(titleGroup, newTimelineBtn);

  // Parallel timelines switcher bar
  const timelineBar = el('nav', 'timeline-bar');
  timelineBar.setAttribute('aria-label', 'Parallel timelines');
  const timelineTabs = new Map();
  let pendingDeleteId = null;

  function applyDeleteButtonState(tab, timelineId, canDelete) {
    tab.deleteBtn.hidden = !canDelete;
    const isConfirming = canDelete && pendingDeleteId === timelineId;
    tab.deleteBtn.classList.toggle('is-confirming', isConfirming);
    tab.deleteBtn.textContent = isConfirming ? 'Delete?' : '×';
    const label = isConfirming ? `Confirm delete ${tab.name}` : `Delete ${tab.name}`;
    tab.deleteBtn.setAttribute('aria-label', label);
    tab.deleteBtn.title = label;
  }

  function setPendingDelete(nextId) {
    pendingDeleteId = nextId;
    const canDelete = timelineTabs.size > 1;
    for (const [id, tab] of timelineTabs.entries()) {
      applyDeleteButtonState(tab, id, canDelete);
    }
  }

  document.addEventListener('click', (event) => {
    if (pendingDeleteId !== null && !event.target?.closest?.('.timeline-tab-delete')) {
      setPendingDelete(null);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pendingDeleteId !== null) {
      setPendingDelete(null);
    }
  });

  function createTimelineTab(timeline) {
    const rootEl = el('div', 'timeline-tab');

    const selectBtn = el('button', 'timeline-tab-select');
    selectBtn.type = 'button';

    const tabHeader = el('div', 'timeline-tab-header');
    const nameEl = el('span', 'timeline-tab-name', timeline.name);
    const badgesEl = el('div', 'timeline-tab-badges');
    const speedBadge = el('span', 'timeline-tab-speed', '1×');
    speedBadge.hidden = true;
    const autoBadge = el('span', 'timeline-tab-auto', 'Auto');
    autoBadge.hidden = true;
    badgesEl.append(speedBadge, autoBadge);
    tabHeader.append(nameEl, badgesEl);

    const metaEl = el('div', 'timeline-tab-meta');
    selectBtn.append(tabHeader, metaEl);

    selectBtn.addEventListener('click', () => {
      if (pendingDeleteId !== null) {
        setPendingDelete(null);
      }
      onSelectTimeline?.(timeline.id);
    });

    const deleteBtn = el('button', 'timeline-tab-delete', '×');
    deleteBtn.type = 'button';
    deleteBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (pendingDeleteId === timeline.id) {
        setPendingDelete(null);
        onDeleteTimeline?.(timeline.id);
      } else {
        setPendingDelete(timeline.id);
      }
    });

    rootEl.append(selectBtn, deleteBtn);

    return {
      root: rootEl,
      selectBtn,
      deleteBtn,
      nameEl,
      speedBadge,
      autoBadge,
      metaEl,
      name: timeline.name,
    };
  }

  // Per-timeline speed controls bar
  const timelineControls = el('section', 'timeline-controls');
  timelineControls.setAttribute('aria-label', 'Timeline controls');
  const activeTimelineLabel = el('span', 'timeline-controls-name', 'Timeline 1');

  const speedControl = el('div', 'speed-control');
  const speedLabel = el('span', 'speed-label', 'Speed');
  const speedButtonsGroup = el('div', 'speed-buttons');
  speedButtonsGroup.setAttribute('role', 'group');
  speedButtonsGroup.setAttribute('aria-label', 'Timeline speed');

  const speedButtons = new Map();
  for (const speedOption of TIMELINE_SPEED_OPTIONS) {
    const btn = el('button', 'speed-btn', `${speedOption}×`);
    btn.type = 'button';
    btn.setAttribute('aria-label', `Set timeline speed to ${speedOption}x`);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      onSetTimelineSpeed?.(speedOption);
    });
    speedButtons.set(speedOption, btn);
    speedButtonsGroup.append(btn);
  }
  speedControl.append(speedLabel, speedButtonsGroup);
  timelineControls.append(activeTimelineLabel, speedControl);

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

  const buildingMaxProgressTrack = el('div', 'building-max-progress-track');
  buildingMaxProgressTrack.setAttribute('role', 'progressbar');
  buildingMaxProgressTrack.setAttribute('aria-label', `${gardenDef.name} max count progress`);
  buildingMaxProgressTrack.setAttribute('aria-valuemin', '0');
  buildingMaxProgressTrack.setAttribute('aria-valuemax', '0');
  buildingMaxProgressTrack.setAttribute('aria-valuenow', '0');
  const buildingMaxProgressFill = el('div', 'building-max-progress-fill');
  buildingMaxProgressTrack.append(buildingMaxProgressFill);

  buildingCard.append(
    gardenButton,
    buildingProgressTrack,
    buildingControls,
    buildingMaxProgressTrack,
  );
  buildingGroup.append(buildingLabel, buildingCard);
  settlementPanel.append(settlementHeading, buildingGroup);

  main.append(resourcesPanel, settlementPanel);
  shell.append(header, timelineBar, timelineControls, main);
  root.replaceChildren(shell);

  function updateTimelineTabs(snapshot) {
    const timelines = snapshot.timelines ?? [];
    const activeId = snapshot.activeTimelineId;
    const canDelete = timelines.length > 1;
    const activeIds = new Set();

    if (
      pendingDeleteId !== null &&
      (!canDelete || !timelines.some((timeline) => timeline.id === pendingDeleteId))
    ) {
      pendingDeleteId = null;
    }

    for (const timeline of timelines) {
      activeIds.add(timeline.id);
      let tab = timelineTabs.get(timeline.id);
      if (!tab) {
        tab = createTimelineTab(timeline);
        timelineTabs.set(timeline.id, tab);
        timelineBar.append(tab.root);
      }

      const isActive = timeline.id === activeId;
      tab.root.classList.toggle('is-active', isActive);
      if (isActive) {
        tab.selectBtn.setAttribute('aria-current', 'true');
      } else {
        tab.selectBtn.removeAttribute('aria-current');
      }

      if (tab.nameEl.textContent !== timeline.name) {
        tab.nameEl.textContent = timeline.name;
      }
      tab.name = timeline.name;

      applyDeleteButtonState(tab, timeline.id, canDelete);

      const speed = timeline.speed ?? DEFAULT_TIMELINE_SPEED;
      tab.speedBadge.hidden = speed <= 1;
      tab.speedBadge.textContent = `${speed}×`;

      const hasAuto = Object.values(timeline.autoplay?.buildings ?? {}).some(Boolean);
      tab.autoBadge.hidden = !hasAuto;

      const timelineFood = timeline.state.resources[foodDef.id] ?? 0;
      const timelineRates = getResourceRates(timeline.state);
      const timelineFoodRate = timelineRates[foodDef.id] ?? 0;
      const plots = timeline.state.buildings[gardenDef.id] ?? 0;
      const plotLabel = plots === 1 ? 'Plot' : 'Plots';
      tab.metaEl.textContent = `${formatAmount(timelineFood, timelineFoodRate)} ${foodDef.name} · ${formatRate(timelineFoodRate)} · ${integerFormatter.format(plots)} ${plotLabel}`;
    }

    for (const [id, tab] of timelineTabs.entries()) {
      if (!activeIds.has(id)) {
        tab.root.remove();
        timelineTabs.delete(id);
      }
    }
  }

  function update(snapshot) {
    updateTimelineTabs(snapshot);

    const timelines = snapshot.timelines ?? [];
    const activeTimeline =
      timelines.find((timeline) => timeline.id === snapshot.activeTimelineId) ?? timelines[0];
    if (!activeTimeline) return;

    const state = activeTimeline.state;
    const autoplay = activeTimeline.autoplay ?? null;
    const speed = activeTimeline.speed ?? DEFAULT_TIMELINE_SPEED;

    activeTimelineLabel.textContent = activeTimeline.name;
    for (const [option, btn] of speedButtons.entries()) {
      const isSelected = option === speed;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }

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
      resourceEta.textContent = `Full in ${formatDuration(timeToCap / speed)}`;
    }
    resourceEta.classList.toggle('is-full', timeToCap === 0);
    resourceEta.classList.toggle('is-active', timeToCap !== null && timeToCap > 0);

    const ownedGardenPlots = state.buildings[gardenDef.id] ?? 0;
    const nextCost = getBuildingCost(gardenDef.id, ownedGardenPlots);
    const affordable = canAfford(state, nextCost);
    const afford = getTimeToAfford(state, nextCost);
    const progress = getCostProgress(state, nextCost);
    const autoEnabled = Boolean(autoplay?.buildings?.[gardenDef.id]);
    const maxTime = getTimeToMaxBuilding(state, gardenDef.id);
    const maxProgress = getBuildingMaxProgress(state, gardenDef.id);

    gardenCount.textContent =
      maxTime.maxCount !== null
        ? `${integerFormatter.format(ownedGardenPlots)} / ${integerFormatter.format(maxTime.maxCount)}`
        : integerFormatter.format(ownedGardenPlots);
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
      buildingEta.textContent = `Ready in ${formatDuration(afford.seconds / speed)}`;
    } else if (afford.status === 'capped') {
      buildingEta.textContent = 'Exceeds cap';
    } else {
      buildingEta.textContent = 'Ready in —';
    }
    buildingEta.classList.toggle('is-ready', afford.status === 'ready');
    buildingEta.classList.toggle('is-waiting', afford.status === 'waiting');
    buildingEta.classList.toggle('is-capped', afford.status === 'capped');

    if (maxTime.status === 'maxed') {
      buildingMaxEta.textContent = 'Max';
    } else if (maxTime.status === 'waiting') {
      buildingMaxEta.textContent = `Max in ${formatDuration(maxTime.seconds / speed)}`;
    } else {
      buildingMaxEta.textContent = 'Max in —';
    }
    buildingMaxEta.classList.toggle('is-maxed', maxTime.status === 'maxed');
    buildingMaxEta.classList.toggle('is-waiting', maxTime.status === 'waiting');

    if (maxProgress === null || maxTime.maxCount === null) {
      buildingMaxProgressTrack.hidden = true;
    } else {
      buildingMaxProgressTrack.hidden = false;
      buildingMaxProgressFill.style.width = `${(maxProgress * 100).toFixed(2)}%`;
      buildingMaxProgressFill.classList.toggle('is-maxed', maxTime.status === 'maxed');
      buildingMaxProgressFill.classList.toggle('is-waiting', maxTime.status === 'waiting');
      buildingMaxProgressTrack.setAttribute('aria-valuemax', String(maxTime.maxCount));
      buildingMaxProgressTrack.setAttribute('aria-valuenow', String(ownedGardenPlots));
    }

    autoBuyCheckbox.checked = autoEnabled;
    autoBuyToggle.classList.toggle('is-auto', autoEnabled);
    buildingCard.classList.toggle('is-auto', autoEnabled);
  }

  return { update };
}
