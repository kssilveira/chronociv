import {
  BUILDINGS,
  JOBS,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
} from '../engine/definitions.js';
import {
  canAfford,
  canCraftRecipe,
  canResearchTech,
  getBuildingCost,
  getBuildingMaxProgress,
  getCostProgress,
  getIdleSettlers,
  getPopulation,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  hasRecipeOutputRoom,
  isJobUnlocked,
  isTechResearched,
  isTechUnlocked,
} from '../engine/simulation.js';
import { DEFAULT_TIMELINE_SPEED, TIMELINE_SPEED_OPTIONS } from '../runtime/manager.js';
import { formatDuration } from './format.js';
import { createTooltipController } from './tooltip.js';

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const rateFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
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
  return `${sign}${rateFormatter.format(rate)}/s`;
}

function formatResourceList(amounts) {
  return Object.entries(amounts)
    .map(([resourceId, amount]) => {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      return `${integerFormatter.format(amount)} ${name}`;
    })
    .join(', ');
}

function formatRateMap(rates) {
  return Object.entries(rates)
    .map(([resourceId, perSecond]) => {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      const sign = perSecond >= 0 ? '+' : '';
      return `${sign}${rateFormatter.format(perSecond)} ${name}/s`;
    })
    .join(', ');
}

function formatBuildingEffect(def) {
  const parts = [];
  if (def.productionPerSecond) {
    const prod = formatRateMap(def.productionPerSecond);
    if (prod) parts.push(prod);
  }
  if (def.storageBonus) {
    for (const [resourceId, bonus] of Object.entries(def.storageBonus)) {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      parts.push(`+${integerFormatter.format(bonus)} Max ${name}`);
    }
  }
  if (def.productionMultiplier) {
    for (const [resourceId, bonus] of Object.entries(def.productionMultiplier)) {
      const name = RESOURCES[resourceId]?.name ?? resourceId;
      parts.push(`+${integerFormatter.format(Math.round(bonus * 100))}% ${name}`);
    }
  }
  if (def.housing) {
    const label = def.housing === 1 ? 'Settler' : 'Settlers';
    const upkeep = def.housing * SETTLER_FOOD_UPKEEP_PER_SECOND;
    const foodName = RESOURCES.food?.name ?? 'Food';
    parts.push(`+${integerFormatter.format(def.housing)} ${label} (-${decimalFormatter.format(upkeep)} ${foodName}/s)`);
  }
  return parts.join(' · ');
}

function formatRequirementText(requires) {
  const parts = [];
  for (const [buildingId, minCount] of Object.entries(requires?.buildings ?? {})) {
    const name = BUILDINGS[buildingId]?.name ?? buildingId;
    parts.push(`${integerFormatter.format(minCount)} ${name}`);
  }
  for (const techId of requires?.technologies ?? []) {
    const name = TECHNOLOGIES[techId]?.name ?? techId;
    parts.push(name);
  }
  return parts.length > 0 ? `Requires ${parts.join(', ')}` : '';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createAutoToggle(labelText, ariaLabel, onChange) {
  const label = el('label', 'auto-buy-toggle');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'auto-buy-checkbox';
  checkbox.setAttribute('aria-label', ariaLabel);

  const toggleSwitch = el('span', 'toggle-switch');
  toggleSwitch.setAttribute('aria-hidden', 'true');
  const toggleText = el('span', 'toggle-text', labelText);

  checkbox.addEventListener('change', () => {
    onChange?.(checkbox.checked);
  });

  label.append(checkbox, toggleSwitch, toggleText);
  return { label, checkbox };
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
    onCraftRecipe,
    onToggleAutoRecipe,
    onAssignJob,
    onToggleAutoJob,
    onResearchTech,
    onToggleAutoTech,
    onNewTimeline,
    onSelectTimeline,
    onDeleteTimeline,
    onSetTimelineSpeed,
  },
) {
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

  // Resources panel (resources + refining recipes)
  const resourcesPanel = el('section', 'panel resources-panel');
  resourcesPanel.setAttribute('aria-labelledby', 'resources-heading');
  const resourcesHeading = el('h2', 'panel-title', 'Resources');
  resourcesHeading.id = 'resources-heading';

  const resourceList = el('div', 'resource-list');
  const resourceCards = new Map();

  for (const def of Object.values(RESOURCES)) {
    const card = el('div', 'resource-card');
    const row = el('div', 'resource-header');
    const nameGroup = el('div', 'resource-name-group');
    const nameEl = el('span', 'resource-name', def.name);
    const fullBadge = el('span', 'status-pill status-full', 'Full');
    fullBadge.hidden = true;
    const deficitBadge = el('span', 'status-pill status-deficit', 'Deficit');
    deficitBadge.hidden = true;
    nameGroup.append(nameEl, fullBadge, deficitBadge);

    const statsEl = el('div', 'resource-stats');
    const amountEl = el('span', 'resource-amount', `0 / ${integerFormatter.format(def.baseCap)}`);
    const rateEl = el('span', 'resource-rate', '+0.0/s');
    statsEl.append(amountEl, rateEl);

    row.append(nameGroup, statsEl);

    const progressTrack = el('div', 'progress-track');
    progressTrack.setAttribute('role', 'progressbar');
    progressTrack.setAttribute('aria-label', `${def.name} storage`);
    progressTrack.setAttribute('aria-valuemin', '0');
    progressTrack.setAttribute('aria-valuemax', String(def.baseCap));
    progressTrack.setAttribute('aria-valuenow', '0');

    const progressFill = el('div', 'progress-fill');
    progressTrack.append(progressFill);

    const metaEl = el('div', 'resource-meta');
    const etaEl = el('span', 'resource-eta', 'Full in —');
    metaEl.append(etaEl);

    card.dataset.tooltip = def.description;
    card.tabIndex = 0;

    card.append(row, progressTrack, metaEl);
    resourceList.append(card);

    resourceCards.set(def.id, {
      def,
      card,
      fullBadge,
      deficitBadge,
      amountEl,
      rateEl,
      progressTrack,
      progressFill,
      etaEl,
    });
  }

  // Refining subsection
  const refiningGroup = el('div', 'control-group');
  const refiningLabel = el('h3', 'section-subtitle', 'Refining');
  const recipeList = el('div', 'recipe-list');
  const recipeCards = new Map();

  for (const def of Object.values(RECIPES)) {
    const card = el('div', 'recipe-card');
    card.dataset.tooltip = def.description;
    const button = el('button', 'action-btn building-btn');
    button.type = 'button';

    const cardHeader = el('div', 'building-header');
    const cardTitle = el('span', 'btn-title', def.name);
    const outputBadge = el('span', 'recipe-output-badge', `+${formatResourceList(def.outputs)}`);
    cardHeader.append(cardTitle, outputBadge);

    const footerEl = el('div', 'building-footer');
    const outputEl = el('span', 'building-output', `Yields ${formatResourceList(def.outputs)}`);
    const costEl = el('span', 'building-cost', `Cost: ${formatResourceList(def.inputs)}`);
    footerEl.append(outputEl, costEl);

    button.append(cardHeader, footerEl);
    button.addEventListener('click', () => {
      onCraftRecipe?.(def.id);
    });

    const progressTrack = el('div', 'building-progress-track');
    progressTrack.setAttribute('aria-hidden', 'true');
    const progressFill = el('div', 'building-progress-fill');
    progressTrack.append(progressFill);

    const controlsEl = el('div', 'building-controls');
    const etaEl = el('span', 'building-eta', 'Ready in —');
    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      'Auto-refine',
      `Auto-refine ${def.name}`,
      (checked) => onToggleAutoRecipe?.(def.id, checked),
    );
    controlsEl.append(etaEl, autoToggle);

    card.append(button, progressTrack, controlsEl);
    recipeList.append(card);

    recipeCards.set(def.id, {
      def,
      card,
      button,
      progressFill,
      etaEl,
      autoToggle,
      autoCheckbox,
    });
  }

  refiningGroup.append(refiningLabel, recipeList);

  // Research subsection
  const researchGroup = el('div', 'control-group');
  const researchLabel = el('h3', 'section-subtitle', 'Research');
  const techList = el('div', 'tech-list');
  const techCards = new Map();

  for (const def of Object.values(TECHNOLOGIES)) {
    const card = el('div', 'tech-card');
    card.dataset.tooltip = def.description;
    const button = el('button', 'action-btn building-btn');
    button.type = 'button';

    const cardHeader = el('div', 'building-header');
    const cardTitle = el('span', 'btn-title', def.name);
    const statusBadge = el('span', 'tech-status-badge', 'Researched');
    statusBadge.hidden = true;
    cardHeader.append(cardTitle, statusBadge);

    const footerEl = el('div', 'building-footer');
    const effectEl = el('span', 'building-output', def.effectLabel);
    const costEl = el('span', 'building-cost', `Cost: ${formatResourceList(def.cost)}`);
    footerEl.append(effectEl, costEl);

    button.append(cardHeader, footerEl);
    button.addEventListener('click', () => {
      onResearchTech?.(def.id);
    });

    const progressTrack = el('div', 'building-progress-track');
    progressTrack.setAttribute('aria-hidden', 'true');
    const progressFill = el('div', 'building-progress-fill');
    progressTrack.append(progressFill);

    const controlsEl = el('div', 'building-controls');
    const etaEl = el('span', 'building-eta', 'Ready in —');
    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      'Auto-research',
      `Auto-research ${def.name}`,
      (checked) => onToggleAutoTech?.(def.id, checked),
    );
    controlsEl.append(etaEl, autoToggle);

    card.append(button, progressTrack, controlsEl);
    techList.append(card);

    techCards.set(def.id, {
      def,
      card,
      button,
      statusBadge,
      progressFill,
      etaEl,
      autoToggle,
      autoCheckbox,
    });
  }

  researchGroup.append(researchLabel, techList);
  resourcesPanel.append(resourcesHeading, resourceList, refiningGroup, researchGroup);

  // Settlement panel (structures + workforce)
  const settlementPanel = el('section', 'panel settlement-panel');
  settlementPanel.setAttribute('aria-labelledby', 'settlement-heading');
  const settlementHeading = el('h2', 'panel-title', 'Settlement');
  settlementHeading.id = 'settlement-heading';

  // Structures section
  const buildingGroup = el('div', 'control-group');
  const buildingLabel = el('h3', 'section-subtitle', 'Structures');
  const buildingList = el('div', 'building-list');
  const buildingCards = new Map();

  for (const def of Object.values(BUILDINGS)) {
    const card = el('div', 'building-card');
    card.dataset.tooltip = def.description;

    const button = el('button', 'action-btn building-btn');
    button.type = 'button';

    const cardHeader = el('div', 'building-header');
    const cardTitle = el('span', 'btn-title', def.name);
    const countEl = el('span', 'building-count', '0');
    cardHeader.append(cardTitle, countEl);

    const footerEl = el('div', 'building-footer');
    const outputEl = el('span', 'building-output', formatBuildingEffect(def));
    const costEl = el('span', 'building-cost', `Cost: ${formatResourceList(def.baseCost)}`);
    footerEl.append(outputEl, costEl);

    button.append(cardHeader, footerEl);
    button.addEventListener('click', () => {
      onBuyBuilding?.(def.id);
    });

    const controlsEl = el('div', 'building-controls');
    const etasEl = el('div', 'building-etas');
    const etaEl = el('span', 'building-eta', 'Ready');
    const maxEtaEl = el('span', 'building-max-eta', 'Max in —');
    etasEl.append(etaEl, maxEtaEl);

    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      'Auto-buy',
      `Auto-buy ${def.name}`,
      (checked) => onToggleAutoBuy?.(def.id, checked),
    );
    controlsEl.append(etasEl, autoToggle);

    const progressTrack = el('div', 'building-progress-track');
    progressTrack.setAttribute('aria-hidden', 'true');
    const progressFill = el('div', 'building-progress-fill');
    progressTrack.append(progressFill);

    const maxProgressTrack = el('div', 'building-max-progress-track');
    maxProgressTrack.setAttribute('role', 'progressbar');
    maxProgressTrack.setAttribute('aria-label', `${def.name} max count progress`);
    maxProgressTrack.setAttribute('aria-valuemin', '0');
    maxProgressTrack.setAttribute('aria-valuemax', '0');
    maxProgressTrack.setAttribute('aria-valuenow', '0');
    const maxProgressFill = el('div', 'building-max-progress-fill');
    maxProgressTrack.append(maxProgressFill);

    card.append(button, progressTrack, controlsEl, maxProgressTrack);
    buildingList.append(card);

    buildingCards.set(def.id, {
      def,
      card,
      button,
      countEl,
      costEl,
      progressFill,
      etaEl,
      maxEtaEl,
      maxProgressTrack,
      maxProgressFill,
      autoToggle,
      autoCheckbox,
    });
  }

  buildingGroup.append(buildingLabel, buildingList);

  // Workforce section
  const workforceGroup = el('div', 'control-group');
  const workforceLabel = el('h3', 'section-subtitle', 'Workforce');

  const workforceSummary = el('div', 'workforce-summary');
  const popStatEl = el('span', 'workforce-stat', 'Settlers: 0');
  const idleStatEl = el('span', 'workforce-stat', 'Idle: 0');
  const upkeepStatEl = el('span', 'workforce-upkeep', 'Upkeep: 0.0 Food/s');
  workforceSummary.append(popStatEl, idleStatEl, upkeepStatEl);

  const jobList = el('div', 'job-list');
  const jobCards = new Map();

  for (const def of Object.values(JOBS)) {
    const card = el('div', 'job-card');
    card.dataset.tooltip = def.description;
    const mainEl = el('div', 'job-main');

    const jobHeader = el('div', 'job-header');
    const jobTitleGroup = el('div', 'job-title-group');
    const jobTitle = el('span', 'btn-title', def.name);
    const jobCount = el('span', 'building-count', '0');
    jobTitleGroup.append(jobTitle, jobCount);

    const stepper = el('div', 'job-stepper');
    const minusBtn = el('button', 'job-step-btn', '−');
    minusBtn.type = 'button';
    minusBtn.setAttribute('aria-label', `Remove ${def.name}`);
    minusBtn.addEventListener('click', () => {
      onAssignJob?.(def.id, -1);
    });

    const plusBtn = el('button', 'job-step-btn', '+');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', `Assign ${def.name}`);
    plusBtn.addEventListener('click', () => {
      onAssignJob?.(def.id, 1);
    });

    stepper.append(minusBtn, plusBtn);
    jobHeader.append(jobTitleGroup, stepper);

    const footerEl = el('div', 'building-footer');
    const zeroRates = {};
    for (const resourceId of Object.keys(def.productionPerSecond)) {
      zeroRates[resourceId] = 0;
    }
    const perWorkerEl = el('span', 'job-per-worker', `${formatRateMap(def.productionPerSecond)} each`);
    const totalOutputEl = el('span', 'building-output', formatRateMap(zeroRates));
    footerEl.append(perWorkerEl, totalOutputEl);

    mainEl.append(jobHeader, footerEl);

    const controlsEl = el('div', 'building-controls');
    const statusEl = el('span', 'building-eta', 'Build a Hut for settlers');
    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      'Auto-assign',
      `Auto-assign ${def.name}`,
      (checked) => onToggleAutoJob?.(def.id, checked),
    );
    controlsEl.append(statusEl, autoToggle);

    card.append(mainEl, controlsEl);
    jobList.append(card);

    jobCards.set(def.id, {
      def,
      card,
      countEl: jobCount,
      minusBtn,
      plusBtn,
      perWorkerEl,
      totalOutputEl,
      statusEl,
      autoToggle,
      autoCheckbox,
    });
  }

  workforceGroup.append(workforceLabel, workforceSummary, jobList);
  settlementPanel.append(settlementHeading, buildingGroup, workforceGroup);

  main.append(resourcesPanel, settlementPanel);
  shell.append(header, timelineBar, timelineControls, main);
  const tooltip = createTooltipController(shell);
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

      const hasAuto = [
        ...Object.values(timeline.autoplay?.buildings ?? {}),
        ...Object.values(timeline.autoplay?.recipes ?? {}),
        ...Object.values(timeline.autoplay?.jobs ?? {}),
        ...Object.values(timeline.autoplay?.technologies ?? {}),
      ].some(Boolean);
      tab.autoBadge.hidden = !hasAuto;

      const timelineFood = timeline.state.resources?.food ?? 0;
      const timelineWood = timeline.state.resources?.wood ?? 0;
      const timelineScience = timeline.state.resources?.science ?? 0;
      const timelineRates = getResourceRates(timeline.state);
      const timelineFoodRate = timelineRates.food ?? 0;
      const timelineWoodRate = timelineRates.wood ?? 0;
      const timelineScienceRate = timelineRates.science ?? 0;
      const population = getPopulation(timeline.state);

      if (timelineWood > 0 || timelineWoodRate > 0 || population > 0 || timelineScience > 0 || timelineScienceRate > 0) {
        const scienceSegment =
          timelineScience > 0 || timelineScienceRate > 0
            ? ` · ${formatAmount(timelineScience, timelineScienceRate)} Sci`
            : '';
        tab.metaEl.textContent = `${formatAmount(timelineFood, timelineFoodRate)} Food (${formatRate(timelineFoodRate)}) · ${formatAmount(timelineWood, timelineWoodRate)} Wood · ${integerFormatter.format(population)} Pop${scienceSegment}`;
      } else {
        const plots = timeline.state.buildings?.gardenPlot ?? 0;
        const plotLabel = plots === 1 ? 'Plot' : 'Plots';
        tab.metaEl.textContent = `${formatAmount(timelineFood, timelineFoodRate)} Food · ${formatRate(timelineFoodRate)} · ${integerFormatter.format(plots)} ${plotLabel}`;
      }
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
    const multipliers = getResourceMultipliers(state);

    for (const [resourceId, card] of resourceCards.entries()) {
      const amount = state.resources?.[resourceId] ?? 0;
      const cap = caps[resourceId] ?? card.def.baseCap;
      const rate = rates[resourceId] ?? 0;
      const isHidden = card.def.baseCap <= 0 && cap <= 0 && amount <= 0;
      card.card.hidden = isHidden;
      if (isHidden) {
        continue;
      }

      const isFull = cap > 0 && amount >= cap - 1e-6;
      const isDeficit = rate < 0;
      const fillPct = cap > 0 ? Math.min(100, Math.max(0, (amount / cap) * 100)) : 0;

      card.amountEl.textContent = `${formatAmount(amount, rate)} / ${integerFormatter.format(cap)}`;
      card.rateEl.textContent = formatRate(rate);
      card.rateEl.classList.toggle('is-positive', rate > 0);
      card.rateEl.classList.toggle('is-negative', isDeficit);
      card.fullBadge.hidden = !isFull || isDeficit;
      card.deficitBadge.hidden = !isDeficit;
      card.card.classList.toggle('is-full', isFull && !isDeficit);
      card.card.classList.toggle('is-deficit', isDeficit);

      card.progressFill.style.width = `${fillPct.toFixed(2)}%`;
      card.progressTrack.setAttribute('aria-valuemax', String(cap));
      card.progressTrack.setAttribute('aria-valuenow', String(Math.round(amount * 10) / 10));

      if (isDeficit) {
        const timeToEmpty = getTimeToEmptySeconds(state, resourceId);
        if (timeToEmpty === 0) {
          card.etaEl.textContent = 'Depleted';
        } else {
          card.etaEl.textContent = `Empty in ${formatDuration(timeToEmpty / speed)}`;
        }
        card.etaEl.classList.remove('is-full', 'is-active');
        card.etaEl.classList.add('is-deficit');
      } else {
        const timeToCap = getTimeToCapSeconds(state, resourceId);
        if (timeToCap === 0) {
          card.etaEl.textContent = 'Full';
        } else if (timeToCap === null) {
          card.etaEl.textContent = 'Full in —';
        } else {
          card.etaEl.textContent = `Full in ${formatDuration(timeToCap / speed)}`;
        }
        card.etaEl.classList.toggle('is-full', timeToCap === 0);
        card.etaEl.classList.toggle('is-active', timeToCap !== null && timeToCap > 0);
        card.etaEl.classList.remove('is-deficit');
      }
    }

    for (const [recipeId, card] of recipeCards.entries()) {
      const hasRoom = hasRecipeOutputRoom(state, recipeId);
      const craftable = canCraftRecipe(state, recipeId);
      const afford = getTimeToAfford(state, card.def.inputs);
      const progress = getCostProgress(state, card.def.inputs);
      const autoEnabled = Boolean(autoplay?.recipes?.[recipeId]);

      card.button.disabled = !craftable;
      card.button.classList.toggle('is-affordable', craftable);

      card.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
      card.progressFill.classList.toggle('is-ready', craftable);
      card.progressFill.classList.toggle('is-waiting', !craftable && afford.status === 'waiting');
      card.progressFill.classList.toggle('is-capped', !hasRoom || afford.status === 'capped');

      if (!hasRoom) {
        const outputNames = Object.keys(card.def.outputs)
          .map((resId) => RESOURCES[resId]?.name ?? resId)
          .join(', ');
        card.etaEl.textContent = `${outputNames} full`;
      } else if (afford.status === 'ready') {
        card.etaEl.textContent = 'Ready';
      } else if (afford.status === 'waiting') {
        card.etaEl.textContent = `Ready in ${formatDuration(afford.seconds / speed)}`;
      } else if (afford.status === 'capped') {
        card.etaEl.textContent = 'Exceeds cap';
      } else {
        card.etaEl.textContent = 'Ready in —';
      }

      card.etaEl.classList.toggle('is-ready', hasRoom && afford.status === 'ready');
      card.etaEl.classList.toggle('is-waiting', hasRoom && afford.status === 'waiting');
      card.etaEl.classList.toggle('is-capped', !hasRoom || afford.status === 'capped');

      card.autoCheckbox.checked = autoEnabled;
      card.autoToggle.classList.toggle('is-auto', autoEnabled);
      card.card.classList.toggle('is-auto', autoEnabled);
    }

    for (const [techId, card] of techCards.entries()) {
      const researched = isTechResearched(state, techId);
      const unlocked = isTechUnlocked(state, techId);
      const researchable = canResearchTech(state, techId);
      const autoEnabled = Boolean(autoplay?.technologies?.[techId]);

      card.statusBadge.hidden = !researched;
      card.card.classList.toggle('is-researched', researched);
      card.card.classList.toggle('is-locked', !researched && !unlocked);

      if (researched) {
        card.button.disabled = true;
        card.button.classList.remove('is-affordable');
        card.progressFill.style.width = '100%';
        card.progressFill.classList.add('is-ready');
        card.progressFill.classList.remove('is-waiting', 'is-capped');
        card.etaEl.textContent = 'Researched';
        card.etaEl.classList.add('is-ready');
        card.etaEl.classList.remove('is-waiting', 'is-capped');
      } else if (!unlocked) {
        card.button.disabled = true;
        card.button.classList.remove('is-affordable');
        card.progressFill.style.width = '0%';
        card.progressFill.classList.remove('is-ready', 'is-waiting', 'is-capped');
        card.etaEl.textContent = formatRequirementText(card.def.requires);
        card.etaEl.classList.remove('is-ready', 'is-waiting', 'is-capped');
      } else {
        const afford = getTimeToAfford(state, card.def.cost);
        const progress = getCostProgress(state, card.def.cost);

        card.button.disabled = !researchable;
        card.button.classList.toggle('is-affordable', researchable);
        card.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
        card.progressFill.classList.toggle('is-ready', researchable);
        card.progressFill.classList.toggle('is-waiting', !researchable && afford.status === 'waiting');
        card.progressFill.classList.toggle('is-capped', afford.status === 'capped');

        if (afford.status === 'ready') {
          card.etaEl.textContent = 'Ready';
        } else if (afford.status === 'waiting') {
          card.etaEl.textContent = `Ready in ${formatDuration(afford.seconds / speed)}`;
        } else if (afford.status === 'capped') {
          card.etaEl.textContent = 'Exceeds cap';
        } else {
          card.etaEl.textContent = 'Ready in —';
        }

        card.etaEl.classList.toggle('is-ready', afford.status === 'ready');
        card.etaEl.classList.toggle('is-waiting', afford.status === 'waiting');
        card.etaEl.classList.toggle('is-capped', afford.status === 'capped');
      }

      card.autoCheckbox.checked = autoEnabled;
      card.autoToggle.classList.toggle('is-auto', autoEnabled);
      card.card.classList.toggle('is-auto', autoEnabled);
    }

    for (const [buildingId, card] of buildingCards.entries()) {
      const owned = state.buildings?.[buildingId] ?? 0;
      const nextCost = getBuildingCost(buildingId, owned);
      const affordable = canAfford(state, nextCost);
      const afford = getTimeToAfford(state, nextCost);
      const progress = getCostProgress(state, nextCost);
      const autoEnabled = Boolean(autoplay?.buildings?.[buildingId]);
      const maxTime = getTimeToMaxBuilding(state, buildingId);
      const maxProgress = getBuildingMaxProgress(state, buildingId);

      card.countEl.textContent =
        maxTime.maxCount !== null
          ? `${integerFormatter.format(owned)} / ${integerFormatter.format(maxTime.maxCount)}`
          : integerFormatter.format(owned);
      card.costEl.textContent = `Cost: ${formatResourceList(nextCost)}`;
      card.button.disabled = !affordable;
      card.button.classList.toggle('is-affordable', affordable);

      card.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
      card.progressFill.classList.toggle('is-ready', afford.status === 'ready');
      card.progressFill.classList.toggle('is-waiting', afford.status === 'waiting');
      card.progressFill.classList.toggle('is-capped', afford.status === 'capped');

      if (afford.status === 'ready') {
        card.etaEl.textContent = 'Ready';
      } else if (afford.status === 'waiting') {
        card.etaEl.textContent = `Ready in ${formatDuration(afford.seconds / speed)}`;
      } else if (afford.status === 'capped') {
        card.etaEl.textContent = 'Exceeds cap';
      } else {
        card.etaEl.textContent = 'Ready in —';
      }
      card.etaEl.classList.toggle('is-ready', afford.status === 'ready');
      card.etaEl.classList.toggle('is-waiting', afford.status === 'waiting');
      card.etaEl.classList.toggle('is-capped', afford.status === 'capped');

      if (maxTime.status === 'maxed') {
        card.maxEtaEl.textContent = 'Max';
      } else if (maxTime.status === 'waiting') {
        card.maxEtaEl.textContent = `Max in ${formatDuration(maxTime.seconds / speed)}`;
      } else {
        card.maxEtaEl.textContent = 'Max in —';
      }
      card.maxEtaEl.classList.toggle('is-maxed', maxTime.status === 'maxed');
      card.maxEtaEl.classList.toggle('is-waiting', maxTime.status === 'waiting');

      if (maxProgress === null || maxTime.maxCount === null) {
        card.maxProgressTrack.hidden = true;
      } else {
        card.maxProgressTrack.hidden = false;
        card.maxProgressFill.style.width = `${(maxProgress * 100).toFixed(2)}%`;
        card.maxProgressFill.classList.toggle('is-maxed', maxTime.status === 'maxed');
        card.maxProgressFill.classList.toggle('is-waiting', maxTime.status === 'waiting');
        card.maxProgressTrack.setAttribute('aria-valuemax', String(maxTime.maxCount));
        card.maxProgressTrack.setAttribute('aria-valuenow', String(owned));
      }

      card.autoCheckbox.checked = autoEnabled;
      card.autoToggle.classList.toggle('is-auto', autoEnabled);
      card.card.classList.toggle('is-auto', autoEnabled);
    }

    const population = getPopulation(state);
    const idleSettlers = getIdleSettlers(state);
    const totalUpkeep = population * SETTLER_FOOD_UPKEEP_PER_SECOND;
    const foodName = RESOURCES.food?.name ?? 'Food';

    popStatEl.textContent = `Settlers: ${integerFormatter.format(population)}`;
    idleStatEl.textContent = `Idle: ${integerFormatter.format(idleSettlers)}`;
    idleStatEl.classList.toggle('has-idle', idleSettlers > 0);
    upkeepStatEl.textContent =
      totalUpkeep > 0
        ? `Upkeep: -${decimalFormatter.format(totalUpkeep)} ${foodName}/s`
        : `Upkeep: 0.0 ${foodName}/s`;
    upkeepStatEl.classList.toggle('is-active', totalUpkeep > 0);

    for (const [jobId, card] of jobCards.entries()) {
      const assigned = state.jobs?.[jobId] ?? 0;
      const unlocked = isJobUnlocked(state, jobId);
      const autoEnabled = Boolean(autoplay?.jobs?.[jobId]);

      card.card.classList.toggle('is-locked', !unlocked);
      card.countEl.textContent = integerFormatter.format(assigned);
      card.minusBtn.disabled = !unlocked || assigned <= 0;
      card.plusBtn.disabled = !unlocked || idleSettlers <= 0;

      const perWorkerRates = {};
      const totalRates = {};
      for (const [resourceId, perSecond] of Object.entries(card.def.productionPerSecond)) {
        const effectivePerSecond = perSecond * (multipliers[resourceId] ?? 1);
        perWorkerRates[resourceId] = effectivePerSecond;
        totalRates[resourceId] = assigned * effectivePerSecond;
      }
      card.perWorkerEl.textContent = `${formatRateMap(perWorkerRates)} each`;
      card.totalOutputEl.textContent = formatRateMap(totalRates);

      if (!unlocked) {
        card.statusEl.textContent = formatRequirementText(card.def.requires);
      } else if (population === 0) {
        card.statusEl.textContent = 'Build a Hut for settlers';
      } else if (idleSettlers > 0) {
        card.statusEl.textContent = `${integerFormatter.format(idleSettlers)} idle available`;
      } else {
        card.statusEl.textContent = 'All settlers assigned';
      }
      card.statusEl.classList.toggle('is-ready', unlocked && idleSettlers > 0);
      card.statusEl.classList.toggle('is-waiting', unlocked && population > 0 && idleSettlers === 0);

      card.autoCheckbox.checked = autoEnabled;
      card.autoToggle.classList.toggle('is-auto', autoEnabled);
      card.card.classList.toggle('is-auto', autoEnabled);
    }

    tooltip.sync();
  }

  return { update };
}
