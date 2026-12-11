import {
  canAfford,
  getBuildingCost,
  getBuildingMaxProgress,
  getCostProgress,
  getTimeToAfford,
  getTimeToMaxBuilding,
  hasBuildingOutputRoom,
  isBuildingUnlocked,
} from '../engine/simulation.js';
import {
  createAutoToggle,
  createIconElement,
  el,
  formatBuildingEffect,
  formatRequirementText,
  formatResourceList,
  integerFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
} from './dom.js';
import { formatDuration } from './format.js';

const ACTIVE_ALL_DELTA = Number.MAX_SAFE_INTEGER;

/**
 * Create a standardized building card (supporting optional toggleable active controls)
 * with tooltip metadata, affordability/max progress bars, and autoplay toggles.
 */
export function createBuildingCard({
  def,
  onBuyBuilding,
  onToggleAutoBuy,
  onSetBuildingActive,
  onToggleAutoActiveBuilding,
}) {
  const card = el('div', 'building-card');
  setTutorialTarget(card, `building-card:${def.id}`);
  card.dataset.tooltip = def.description;
  card.dataset.tooltipEffect = formatBuildingEffect(def);
  card.dataset.tooltipCost = `Cost: ${formatResourceList(def.baseCost)}`;
  setTooltipStatus(card, 'Ready', 'ready');
  setTooltipMaxStatus(card, 'Max in —', 'muted');

  const button = el('button', 'action-btn building-btn');
  button.type = 'button';
  setTutorialTarget(button, `building:${def.id}`);

  const cardHeader = el('div', 'building-header');
  const cardTitleGroup = el('div', 'card-title-group');
  const cardIcon = createIconElement(`building:${def.id}`, 'card-icon');
  const cardTitle = el('span', 'btn-title', def.name);
  if (cardIcon) {
    cardTitleGroup.append(cardIcon, cardTitle);
  } else {
    cardTitleGroup.append(cardTitle);
  }
  const countEl = el('span', 'building-count', '0');
  cardHeader.append(cardTitleGroup, countEl);

  button.append(cardHeader);
  button.addEventListener('click', () => {
    onBuyBuilding?.(def.id);
  });

  const mainRow = el('div', 'card-main-row');
  const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
    `Auto-buy ${def.name}`,
    (checked) => onToggleAutoBuy?.(def.id, checked),
  );
  setTutorialTarget(autoToggle, `auto:building:${def.id}`);
  mainRow.append(button, autoToggle);

  let activeRow = null;
  let activeCountEl = null;
  let pausedBadge = null;
  let offBtn = null;
  let minusBtn = null;
  let plusBtn = null;
  let allBtn = null;
  let autoActiveToggle = null;
  let autoActiveCheckbox = null;

  if (def.toggleable === true) {
    activeRow = el('div', 'building-active-row');
    activeRow.hidden = true;
    setTutorialTarget(activeRow, `active:building:${def.id}`);

    const activeControls = el('div', 'building-active-controls');
    const activeInfo = el('div', 'building-active-info');
    const activeLabel = el('span', 'building-active-label', 'Active');
    activeCountEl = el('span', 'building-active-count', '0 / 0');
    pausedBadge = el('span', 'status-pill status-paused', 'Paused');
    pausedBadge.hidden = true;
    activeInfo.append(activeLabel, activeCountEl, pausedBadge);

    const activeStepper = el('div', 'job-stepper building-active-stepper');
    offBtn = el('button', 'building-active-btn', 'Off');
    offBtn.type = 'button';
    offBtn.setAttribute('aria-label', `Turn off all ${def.name}s`);

    minusBtn = el('button', 'job-step-btn', '−');
    minusBtn.type = 'button';
    minusBtn.setAttribute('aria-label', `Turn off ${def.name}`);

    plusBtn = el('button', 'job-step-btn', '+');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', `Turn on ${def.name}`);

    allBtn = el('button', 'building-active-btn', 'All');
    allBtn.type = 'button';
    allBtn.setAttribute('aria-label', `Turn on all ${def.name}s`);

    const autoRunControls = createAutoToggle(
      `Auto-run ${def.name}`,
      (checked) => onToggleAutoActiveBuilding?.(def.id, checked),
    );
    autoActiveToggle = autoRunControls.label;
    setTutorialTarget(autoActiveToggle, `auto:activeBuilding:${def.id}`);
    autoActiveCheckbox = autoRunControls.checkbox;

    const handleActiveStep = (delta) => {
      if (autoActiveCheckbox.checked) {
        onToggleAutoActiveBuilding?.(def.id, false);
      }
      onSetBuildingActive?.(def.id, delta);
    };

    offBtn.addEventListener('click', () => handleActiveStep(-ACTIVE_ALL_DELTA));
    minusBtn.addEventListener('click', () => handleActiveStep(-1));
    plusBtn.addEventListener('click', () => handleActiveStep(1));
    allBtn.addEventListener('click', () => handleActiveStep(ACTIVE_ALL_DELTA));

    activeStepper.append(offBtn, minusBtn, plusBtn, allBtn);
    activeControls.append(activeInfo, activeStepper);
    activeRow.append(activeControls, autoActiveToggle);
  }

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

  if (activeRow) {
    card.append(mainRow, activeRow, progressTrack, maxProgressTrack);
  } else {
    card.append(mainRow, progressTrack, maxProgressTrack);
  }

  return {
    def,
    card,
    button,
    countEl,
    progressFill,
    maxProgressTrack,
    maxProgressFill,
    autoToggle,
    autoCheckbox,
    activeRow,
    activeCountEl,
    pausedBadge,
    offBtn,
    minusBtn,
    plusBtn,
    allBtn,
    autoActiveToggle,
    autoActiveCheckbox,
    hideActiveRowWhenFiltered: def.toggleable === true,
    hideWhenFiltered: false,
  };
}

/**
 * Update a building card's affordability, max progress, toggleable controls, and tooltips in place.
 * Returns `{ unlocked, actionable }` for tab readiness indicators.
 */
export function updateBuildingCard(
  card,
  { state, autoplay, speed, caps, rates, frameDerived, filterEnabled },
) {
  const buildingId = card.def.id;
  const owned = state.buildings?.[buildingId] ?? 0;
  const unlocked = isBuildingUnlocked(state, buildingId);
  const nextCost = getBuildingCost(buildingId, owned, state);
  const autoEnabled = Boolean(autoplay?.buildings?.[buildingId]);
  const autoActiveEnabled = card.def.toggleable
    ? Boolean(autoplay?.activeBuildings?.[buildingId])
    : false;

  card.card.classList.toggle('is-locked', !unlocked);
  const effectText = formatBuildingEffect(card.def, state, rates, caps, filterEnabled);
  if (card.card.dataset.tooltipEffect !== effectText) {
    card.card.dataset.tooltipEffect = effectText;
  }
  const costText = `Cost: ${formatResourceList(nextCost)}`;
  if (card.card.dataset.tooltipCost !== costText) {
    card.card.dataset.tooltipCost = costText;
  }

  let actionable = false;
  if (!unlocked) {
    card.hideWhenFiltered = true;
    card.countEl.textContent = integerFormatter.format(owned);
    card.button.disabled = true;
    card.button.classList.remove('is-affordable');
    card.progressFill.style.width = '0%';
    card.progressFill.classList.remove('is-ready', 'is-waiting', 'is-capped');
    setTooltipStatus(card.card, formatRequirementText(card.def.requires, buildingId), 'muted');
    setTooltipMaxStatus(card.card, '', '');
    card.maxProgressTrack.hidden = true;
  } else {
    const affordable = canAfford(state, nextCost);
    actionable = affordable;
    const afford = getTimeToAfford(state, nextCost, frameDerived);
    const progress = getCostProgress(state, nextCost);
    const maxTime = getTimeToMaxBuilding(state, buildingId, frameDerived);
    const maxProgress = getBuildingMaxProgress(state, buildingId, {
      caps,
      maxCount: maxTime.maxCount,
      nextProgress: progress,
    });

    card.hideWhenFiltered = maxTime.status === 'maxed' && !(card.def.toggleable && owned > 0);

    card.countEl.textContent =
      maxTime.maxCount !== null
        ? `${integerFormatter.format(owned)} / ${integerFormatter.format(maxTime.maxCount)}`
        : integerFormatter.format(owned);
    card.button.disabled = !affordable;
    card.button.classList.toggle('is-affordable', affordable);

    card.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
    card.progressFill.classList.toggle('is-ready', afford.status === 'ready');
    card.progressFill.classList.toggle('is-waiting', afford.status === 'waiting');
    card.progressFill.classList.toggle('is-capped', afford.status === 'capped');

    if (afford.status === 'ready') {
      setTooltipStatus(card.card, 'Ready', 'ready');
    } else if (afford.status === 'waiting') {
      setTooltipStatus(card.card, `Ready in ${formatDuration(afford.seconds / speed)}`, 'waiting');
    } else if (afford.status === 'capped') {
      setTooltipStatus(card.card, 'Exceeds cap', 'capped');
    } else {
      setTooltipStatus(card.card, 'Ready in —', 'muted');
    }

    if (maxTime.status === 'maxed') {
      setTooltipMaxStatus(card.card, 'Max', 'full');
    } else if (maxTime.status === 'waiting') {
      setTooltipMaxStatus(card.card, `Max in ${formatDuration(maxTime.seconds / speed)}`, 'waiting');
    } else {
      setTooltipMaxStatus(card.card, 'Max in —', 'muted');
    }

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
  }

  if (card.activeRow) {
    const hasOwned = unlocked && owned > 0;
    card.hideActiveRowWhenFiltered = !hasOwned;
    if (!hasOwned) {
      card.activeCountEl.textContent = '0 / 0';
      card.pausedBadge.hidden = true;
      card.card.classList.remove('is-paused');
      card.offBtn.disabled = true;
      card.minusBtn.disabled = true;
      card.plusBtn.disabled = true;
      card.allBtn.disabled = true;
    } else {
      const active = Math.min(owned, state.activeBuildings?.[buildingId] ?? 0);
      const isPaused = active > 0 && !hasBuildingOutputRoom(state, buildingId, frameDerived);
      card.activeCountEl.textContent = `${integerFormatter.format(active)} / ${integerFormatter.format(owned)}`;
      card.pausedBadge.hidden = !isPaused;
      card.card.classList.toggle('is-paused', isPaused);
      card.offBtn.disabled = active <= 0;
      card.minusBtn.disabled = active <= 0;
      card.plusBtn.disabled = active >= owned;
      card.allBtn.disabled = active >= owned;
    }
  }

  const isBrownout =
    (card.def.energyConsumption ?? 0) > 0 && owned > 0 && frameDerived?.energy?.brownout === true;
  card.card.classList.toggle('is-brownout', isBrownout);

  card.autoCheckbox.checked = autoEnabled;
  card.autoToggle.classList.toggle('is-auto', autoEnabled);
  if (card.autoActiveCheckbox) {
    card.autoActiveCheckbox.checked = autoActiveEnabled;
    card.autoActiveToggle.classList.toggle('is-auto', autoActiveEnabled);
  }
  card.card.classList.toggle('is-auto', autoEnabled || autoActiveEnabled);

  return { unlocked, actionable };
}

/**
 * Sync building card visibility under `filterEnabled` and refresh tooltip effect
 * text in place when the filter toggle changes between updates.
 */
export function syncBuildingCardVisibility(
  cardsMap,
  groupEl,
  filterEnabled,
  latestContext = null,
  refreshTooltipEffect = false,
) {
  let visibleCount = 0;
  for (const card of cardsMap.values()) {
    const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
    card.card.hidden = isHidden;
    if (!isHidden) {
      visibleCount += 1;
    }
    if (refreshTooltipEffect && latestContext) {
      const effectText = formatBuildingEffect(
        card.def,
        latestContext.state,
        latestContext.rates,
        latestContext.caps,
        filterEnabled,
      );
      if (card.card.dataset.tooltipEffect !== effectText) {
        card.card.dataset.tooltipEffect = effectText;
      }
    }
    if (card.activeRow) {
      card.activeRow.hidden = filterEnabled && Boolean(card.hideActiveRowWhenFiltered);
    }
  }
  groupEl.hidden = filterEnabled && visibleCount === 0;
  return !groupEl.hidden;
}
