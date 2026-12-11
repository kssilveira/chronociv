import {
  BASE_MORALE,
  BUILDINGS,
  EXPEDITIONS,
  FESTIVAL_COST,
  FESTIVAL_DURATION_TICKS,
  FESTIVAL_MORALE_BONUS,
  JOBS,
  OVERPOPULATION_FREE_SETTLERS,
  OVERPOPULATION_MORALE_PENALTY_PER_SETTLER,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TICKS_PER_SECOND,
} from '../../engine/definitions.js';
import { SETTLEMENT_BUILDING_IDS } from '../../engine/registries.js';
import {
  canAfford,
  canHoldFestival,
  getActiveLuxuries,
  getBuildingMoraleBonus,
  getCostProgress,
  getDoctrineMoraleBonus,
  getExpeditionYields,
  getFestivalContext,
  getFoodUpkeepReduction,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMoralePenaltyReduction,
  getOverpopulationMoralePenalty,
  getSettlerFoodUpkeepPerSecond,
  getTimeToAfford,
  hasExpeditionOutputRoom,
  isExpeditionUnlocked,
  isFestivalUnlocked,
  isJobUnlocked,
} from '../../engine/simulation.js';
import {
  DEFAULT_JOB_QUANTITY,
  JOB_QUANTITY_OPTIONS,
  sanitizeJobQuantity,
} from '../../runtime/storage.js';
import { createActionCard, updateActionCard } from '../action-card.js';
import { createBuildingCard, syncBuildingCardVisibility, updateBuildingCard } from '../building-card.js';
import {
  createAutoToggle,
  createIconElement,
  decimalFormatter,
  el,
  formatRateMap,
  formatRequirementText,
  formatResourceList,
  integerFormatter,
  preciseAmountFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
  twoDecimalFormatter,
} from '../dom.js';
import { formatDuration } from '../format.js';

const JOB_QUANTITY_ALL_DELTA = Number.MAX_SAFE_INTEGER;

/**
 * Create the Settlement domain tab view (Structures, Workforce, Expeditions, Festivals).
 */
export function createSettlementView({
  initialJobQuantity = DEFAULT_JOB_QUANTITY,
  createCollapsibleHeader,
  registerCollapsibleSection,
  onBuyBuilding,
  onToggleAutoBuy,
  onSetBuildingActive,
  onToggleAutoActiveBuilding,
  onAssignJob,
  onToggleAutoJob,
  onChangeJobQuantity,
  onLaunchExpedition,
  onToggleAutoExpedition,
  onHoldFestival,
  onToggleAutoFestival,
}) {
  let jobQuantity = sanitizeJobQuantity(initialJobQuantity);

  const settlementPanel = el('section', 'panel settlement-panel');
  settlementPanel.setAttribute('aria-labelledby', 'settlement-heading');
  const { heading: settlementHeading, button: settlementPanelCollapseBtn } =
    createCollapsibleHeader({
      id: 'settlementPanel',
      headingTag: 'h2',
      headingClass: 'panel-heading',
      headingId: 'settlement-heading',
      titleClass: 'panel-title',
      titleText: 'Settlement',
      toggleClass: 'panel-collapse-toggle',
      iconId: 'nav:settlement',
    });
  const settlementPanelBody = el('div', 'panel-body');
  registerCollapsibleSection({
    id: 'settlementPanel',
    root: settlementPanel,
    button: settlementPanelCollapseBtn,
    body: settlementPanelBody,
    tabId: 'settlement',
  });

  // Structures section
  const buildingGroup = el('div', 'control-group');
  setTutorialTarget(buildingGroup, 'section:structures');
  const { heading: buildingHeading, button: buildingCollapseBtn } = createCollapsibleHeader({
    id: 'structures',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Structures',
    toggleClass: 'section-collapse-toggle',
  });
  const buildingBody = el('div', 'section-body');
  const buildingList = el('div', 'building-list');
  const buildingCards = new Map();

  for (const buildingId of SETTLEMENT_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const card = createBuildingCard({
      def,
      onBuyBuilding,
      onToggleAutoBuy,
      onSetBuildingActive,
      onToggleAutoActiveBuilding,
    });
    buildingList.append(card.card);
    buildingCards.set(def.id, card);
  }

  buildingBody.append(buildingList);
  buildingGroup.append(buildingHeading, buildingBody);
  registerCollapsibleSection({
    id: 'structures',
    root: buildingGroup,
    button: buildingCollapseBtn,
    body: buildingBody,
    parentId: 'settlementPanel',
    tabId: 'settlement',
  });

  // Workforce section
  const workforceGroup = el('div', 'control-group');
  setTutorialTarget(workforceGroup, 'section:workforce');
  const { heading: workforceHeading, button: workforceCollapseBtn } = createCollapsibleHeader({
    id: 'workforce',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Workforce',
    toggleClass: 'section-collapse-toggle',
  });
  const workforceBody = el('div', 'section-body');

  const workforceSummary = el('div', 'workforce-summary');
  const workforceStats = el('div', 'workforce-stats');
  workforceStats.tabIndex = 0;
  setTutorialTarget(workforceStats, 'ui:workforceStats');
  const initialFoodName = RESOURCES.food?.name ?? 'Food';
  const baseMoralePct = Math.round(BASE_MORALE * 100);
  workforceStats.dataset.tooltip = `Each settler consumes ${decimalFormatter.format(SETTLER_FOOD_UPKEEP_PER_SECOND)} ${initialFoodName}/s.\nBase ${integerFormatter.format(baseMoralePct)}% morale (-${integerFormatter.format(Math.round(OVERPOPULATION_MORALE_PENALTY_PER_SETTLER * 100))}% per settler over ${integerFormatter.format(OVERPOPULATION_FREE_SETTLERS)}). Stocked luxuries and Festivals raise worker output.`;
  workforceStats.dataset.tooltipEffect = `Morale: ${integerFormatter.format(baseMoralePct)}% · Job output ×${twoDecimalFormatter.format(BASE_MORALE)}`;
  setTooltipStatus(workforceStats, `Upkeep: 0.0 ${initialFoodName}/s`, 'muted');
  setTooltipMaxStatus(workforceStats, 'No active luxuries', 'muted');

  const popStatEl = el('span', 'workforce-stat', 'Settlers: 0');
  const idleStatEl = el('span', 'workforce-stat', 'Idle: 0');
  workforceStats.append(popStatEl, idleStatEl);

  const workforceQtyGroup = el('div', 'workforce-qty');
  workforceQtyGroup.setAttribute('role', 'group');
  workforceQtyGroup.setAttribute('aria-label', 'Job assignment quantity');

  const qtyButtons = new Map();
  for (const option of JOB_QUANTITY_OPTIONS) {
    const label = option === 'all' ? 'All' : String(option);
    const btn = el('button', 'qty-btn', label);
    btn.type = 'button';
    btn.setAttribute(
      'aria-label',
      option === 'all'
        ? 'Assign or remove all settlers'
        : `Assign or remove ${option} ${option === 1 ? 'settler' : 'settlers'}`,
    );
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      jobQuantity = option;
      syncJobQuantityUI();
      onChangeJobQuantity?.(option);
    });
    qtyButtons.set(option, btn);
    workforceQtyGroup.append(btn);
  }

  workforceSummary.append(workforceStats, workforceQtyGroup);

  const jobList = el('div', 'job-list');
  const jobCards = new Map();

  function getJobStepDelta() {
    return jobQuantity === 'all' ? JOB_QUANTITY_ALL_DELTA : jobQuantity;
  }

  function syncJobQuantityUI() {
    for (const [option, btn] of qtyButtons.entries()) {
      const isSelected = option === jobQuantity;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }
    for (const card of jobCards.values()) {
      const removeLabel =
        jobQuantity === 'all'
          ? `Remove all ${card.def.name}`
          : jobQuantity === 1
            ? `Remove ${card.def.name}`
            : `Remove ${jobQuantity} ${card.def.name}`;
      const assignLabel =
        jobQuantity === 'all'
          ? `Assign all ${card.def.name}`
          : jobQuantity === 1
            ? `Assign ${card.def.name}`
            : `Assign ${jobQuantity} ${card.def.name}`;
      card.minusBtn.setAttribute('aria-label', removeLabel);
      card.plusBtn.setAttribute('aria-label', assignLabel);
    }
  }

  for (const def of Object.values(JOBS)) {
    const card = el('div', 'job-card');
    setTutorialTarget(card, `job:${def.id}`);
    card.dataset.tooltip = def.description;
    const baseEffectParts = [`${formatRateMap(def.productionPerSecond)} each`];
    if ((def.craftBonusPerWorker ?? 0) > 0) {
      baseEffectParts.push(`+${preciseAmountFormatter.format(def.craftBonusPerWorker * 100)}% Craft output each`);
    }
    card.dataset.tooltipEffect = baseEffectParts.join(' · ');
    setTooltipStatus(card, 'Build a Hut for settlers', 'muted');
    const mainEl = el('div', 'job-main');

    const jobHeader = el('div', 'job-header');
    const jobTitleGroup = el('div', 'job-title-group');
    const jobIcon = createIconElement(`job:${def.id}`, 'job-icon');
    const jobTitle = el('span', 'btn-title', def.name);
    const jobCount = el('span', 'building-count', '0');
    jobTitleGroup.append(jobIcon, jobTitle, jobCount);

    const stepper = el('div', 'job-stepper');
    const minusBtn = el('button', 'job-step-btn', '−');
    minusBtn.type = 'button';
    minusBtn.setAttribute('aria-label', `Remove ${def.name}`);

    const plusBtn = el('button', 'job-step-btn', '+');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', `Assign ${def.name}`);
    setTutorialTarget(plusBtn, `job-plus:${def.id}`);

    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      `Auto-assign ${def.name}`,
      (checked) => onToggleAutoJob?.(def.id, checked),
    );
    setTutorialTarget(autoToggle, `auto:job:${def.id}`);

    minusBtn.addEventListener('click', () => {
      if (autoCheckbox.checked) {
        onToggleAutoJob?.(def.id, false);
      }
      onAssignJob?.(def.id, -getJobStepDelta());
    });

    plusBtn.addEventListener('click', () => {
      onAssignJob?.(def.id, getJobStepDelta());
    });

    stepper.append(minusBtn, plusBtn);
    jobHeader.append(jobTitleGroup, stepper);
    mainEl.append(jobHeader);

    const mainRow = el('div', 'card-main-row');
    mainRow.append(mainEl, autoToggle);

    card.append(mainRow);
    jobList.append(card);

    jobCards.set(def.id, {
      def,
      card,
      countEl: jobCount,
      minusBtn,
      plusBtn,
      autoToggle,
      autoCheckbox,
      hideWhenFiltered: false,
    });
  }

  syncJobQuantityUI();

  workforceBody.append(workforceSummary, jobList);
  workforceGroup.append(workforceHeading, workforceBody);
  registerCollapsibleSection({
    id: 'workforce',
    root: workforceGroup,
    button: workforceCollapseBtn,
    body: workforceBody,
    parentId: 'settlementPanel',
    tabId: 'settlement',
  });

  // Expeditions section
  const expeditionGroup = el('div', 'control-group');
  setTutorialTarget(expeditionGroup, 'section:expeditions');
  const { heading: expeditionHeading, button: expeditionCollapseBtn } = createCollapsibleHeader({
    id: 'expeditions',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Expeditions',
    toggleClass: 'section-collapse-toggle',
  });
  const expeditionBody = el('div', 'section-body');
  const expeditionList = el('div', 'expedition-list');
  const expeditionCards = new Map();

  for (const def of Object.values(EXPEDITIONS)) {
    const card = createActionCard({
      def,
      cardClass: 'expedition-card',
      tutorialPrefix: 'expedition',
      iconId: def.id === 'skySurvey' ? 'resource:starchart' : 'job:hunter',
      effectText: `Yields ${formatResourceList(def.yields)}`,
      costText: `Cost: ${formatResourceList(def.cost)}`,
      autoAriaLabel: `Auto-send ${def.name}`,
      onAction: onLaunchExpedition,
      onToggleAuto: onToggleAutoExpedition,
    });
    expeditionList.append(card.card);
    expeditionCards.set(def.id, card);
  }

  expeditionBody.append(expeditionList);
  expeditionGroup.append(expeditionHeading, expeditionBody);
  registerCollapsibleSection({
    id: 'expeditions',
    root: expeditionGroup,
    button: expeditionCollapseBtn,
    body: expeditionBody,
    parentId: 'settlementPanel',
    tabId: 'settlement',
  });

  // Festivals section
  const festivalGroup = el('div', 'control-group');
  setTutorialTarget(festivalGroup, 'section:festivals');
  const { heading: festivalHeading, button: festivalCollapseBtn } = createCollapsibleHeader({
    id: 'festivals',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Festivals',
    toggleClass: 'section-collapse-toggle',
    iconId: 'ui:festival',
  });
  const festivalBody = el('div', 'section-body');
  const festivalList = el('div', 'festival-list');

  const festivalCardEl = el('div', 'festival-card');
  const festivalBonusPct = Math.round(FESTIVAL_MORALE_BONUS * 100);
  const festivalDurationSec = Math.round(FESTIVAL_DURATION_TICKS / TICKS_PER_SECOND);
  festivalCardEl.dataset.tooltip =
    'Host a year-long civic celebration that lifts settlement morale and worker productivity.';
  festivalCardEl.dataset.tooltipEffect = `+${integerFormatter.format(festivalBonusPct)}% Morale for ${formatDuration(festivalDurationSec)}`;
  festivalCardEl.dataset.tooltipCost = `Cost: ${formatResourceList(FESTIVAL_COST)}`;
  setTooltipStatus(festivalCardEl, 'Requires Drama', 'muted');

  const festivalBtn = el('button', 'action-btn building-btn festival-btn');
  festivalBtn.type = 'button';
  setTutorialTarget(festivalBtn, 'civic:holdFestival');
  const festivalHeader = el('div', 'building-header');
  const festivalTitleGroup = el('div', 'card-title-group');
  const festivalTitle = el('span', 'btn-title', 'Hold Festival');
  festivalTitleGroup.append(createIconElement('ui:festival', 'card-icon'), festivalTitle);
  const festivalStatusBadge = el('span', 'status-pill status-active', 'Active');
  festivalStatusBadge.hidden = true;
  festivalHeader.append(festivalTitleGroup, festivalStatusBadge);
  festivalBtn.append(festivalHeader);
  festivalBtn.addEventListener('click', () => {
    onHoldFestival?.();
  });

  const festivalProgressTrack = el('div', 'building-progress-track');
  festivalProgressTrack.setAttribute('aria-hidden', 'true');
  const festivalProgressFill = el('div', 'building-progress-fill');
  festivalProgressTrack.append(festivalProgressFill);

  const { label: autoFestivalToggle, checkbox: autoFestivalCheckbox } = createAutoToggle(
    'Auto-hold Festival',
    (checked) => onToggleAutoFestival?.(checked),
  );
  setTutorialTarget(autoFestivalToggle, 'auto:civic:holdFestival');
  const festivalMainRow = el('div', 'card-main-row');
  festivalMainRow.append(festivalBtn, autoFestivalToggle);
  festivalCardEl.append(festivalMainRow, festivalProgressTrack);
  festivalList.append(festivalCardEl);

  festivalBody.append(festivalList);
  festivalGroup.append(festivalHeading, festivalBody);
  registerCollapsibleSection({
    id: 'festivals',
    root: festivalGroup,
    button: festivalCollapseBtn,
    body: festivalBody,
    parentId: 'settlementPanel',
    tabId: 'settlement',
  });

  settlementPanelBody.append(buildingGroup, workforceGroup, expeditionGroup, festivalGroup);
  settlementPanel.append(settlementHeading, settlementPanelBody);

  let festivalUnlocked = false;
  let lastTabStatus = { unlocked: true, hasActionable: false };
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;

  function update({ state, autoplay, speed, caps, rates, morale, population, idleSettlers, multipliers, frameDerived, filterEnabled }) {
    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;

    let anyBuildingActionable = false;
    for (const card of buildingCards.values()) {
      const res = updateBuildingCard(card, {
        state,
        autoplay,
        speed,
        caps,
        rates,
        frameDerived,
        filterEnabled,
      });
      if (res.actionable) anyBuildingActionable = true;
    }

    const activeLuxuries = getActiveLuxuries(state);
    const buildingMoraleBonus = getBuildingMoraleBonus(state);
    const doctrineMoraleBonus = getDoctrineMoraleBonus(state);
    const festivalCtx = getFestivalContext(state);
    const jobMultipliers = getJobMultipliers(state);
    const luxuryUpkeepReduction = getLuxuryUpkeepReduction(state);
    const moralePenaltyReduction = getMoralePenaltyReduction(state);
    const overpopulationPenalty = getOverpopulationMoralePenalty(state, {
      population,
      moralePenaltyReduction,
    });
    const foodUpkeepReduction = getFoodUpkeepReduction(state);
    const totalUpkeep = population * getSettlerFoodUpkeepPerSecond(state, { foodUpkeepReduction });
    const foodName = RESOURCES.food?.name ?? 'Food';

    popStatEl.textContent = `Settlers: ${integerFormatter.format(population)}`;
    idleStatEl.textContent = `Idle: ${integerFormatter.format(idleSettlers)}`;
    idleStatEl.classList.toggle('has-idle', idleSettlers > 0);
    const upkeepText =
      totalUpkeep > 0
        ? foodUpkeepReduction > 1e-6
          ? `Upkeep: -${preciseAmountFormatter.format(totalUpkeep)} ${foodName}/s (-${preciseAmountFormatter.format(foodUpkeepReduction * 100)}%)`
          : `Upkeep: -${decimalFormatter.format(totalUpkeep)} ${foodName}/s`
        : `Upkeep: 0.0 ${foodName}/s`;
    setTooltipStatus(workforceStats, upkeepText, totalUpkeep > 0 ? 'deficit' : 'muted');

    const moralePct = Math.round(morale * 100);
    const moraleModifiers = [];
    if (buildingMoraleBonus > 1e-6) {
      moraleModifiers.push(`+${preciseAmountFormatter.format(buildingMoraleBonus * 100)}% buildings`);
    }
    if (doctrineMoraleBonus > 1e-6) {
      moraleModifiers.push(`+${preciseAmountFormatter.format(doctrineMoraleBonus * 100)}% tenets`);
    }
    if (festivalCtx.active) {
      moraleModifiers.push(`+${integerFormatter.format(Math.round(festivalCtx.moraleBonus * 100))}% festival`);
    }
    if (overpopulationPenalty > 1e-6) {
      moraleModifiers.push(`−${preciseAmountFormatter.format(overpopulationPenalty * 100)}% crowding`);
    }
    const moraleModStr = moraleModifiers.length > 0 ? ` (${moraleModifiers.join(', ')})` : '';
    const moraleEffectText = `Morale: ${integerFormatter.format(moralePct)}%${moraleModStr} · Job output ×${twoDecimalFormatter.format(morale)}`;
    if (workforceStats.dataset.tooltipEffect !== moraleEffectText) {
      workforceStats.dataset.tooltipEffect = moraleEffectText;
    }
    if (activeLuxuries.length > 0) {
      const luxuryBreakdown = activeLuxuries
        .map((def) => `${def.name} +${integerFormatter.format(Math.round((def.moraleBonus ?? 0) * 100))}%`)
        .join(' · ');
      const luxuryReductionSuffix =
        luxuryUpkeepReduction > 1e-6
          ? ` (−${preciseAmountFormatter.format(luxuryUpkeepReduction * 100)}% upkeep)`
          : '';
      setTooltipMaxStatus(
        workforceStats,
        `Luxuries: ${luxuryBreakdown}${luxuryReductionSuffix}`,
        'ready',
      );
    } else {
      setTooltipMaxStatus(workforceStats, 'No active luxuries', 'muted');
    }

    let anyJobUnlocked = false;
    for (const [jobId, card] of jobCards.entries()) {
      const assigned = state.jobs?.[jobId] ?? 0;
      const unlocked = isJobUnlocked(state, jobId);
      if (unlocked) anyJobUnlocked = true;
      const autoEnabled = Boolean(autoplay?.jobs?.[jobId]);

      card.hideWhenFiltered = !unlocked;
      card.card.classList.toggle('is-locked', !unlocked);
      card.countEl.textContent = integerFormatter.format(assigned);
      card.minusBtn.disabled = !unlocked || assigned <= 0;
      card.plusBtn.disabled = !unlocked || idleSettlers <= 0;

      const perWorkerRates = {};
      const totalRates = {};
      const jobMult = jobMultipliers[jobId] ?? 1;
      for (const [resourceId, perSecond] of Object.entries(card.def.productionPerSecond)) {
        const effectivePerSecond = perSecond * jobMult * morale * (multipliers[resourceId] ?? 1);
        perWorkerRates[resourceId] = effectivePerSecond;
        totalRates[resourceId] = assigned * effectivePerSecond;
      }
      const craftPerWorkerPct = (card.def.craftBonusPerWorker ?? 0) * jobMult * 100;
      let effectText;
      if (craftPerWorkerPct > 0) {
        const perWorkerStr = `${formatRateMap(perWorkerRates)}, +${preciseAmountFormatter.format(craftPerWorkerPct)}% Craft output each`;
        effectText =
          assigned > 0
            ? `${perWorkerStr} · Total: ${formatRateMap(totalRates)}, +${preciseAmountFormatter.format(assigned * craftPerWorkerPct)}% Craft output`
            : perWorkerStr;
      } else {
        effectText =
          assigned > 0
            ? `${formatRateMap(perWorkerRates)} each · Total: ${formatRateMap(totalRates)}`
            : `${formatRateMap(perWorkerRates)} each`;
      }
      if (card.card.dataset.tooltipEffect !== effectText) {
        card.card.dataset.tooltipEffect = effectText;
      }

      if (!unlocked) {
        setTooltipStatus(card.card, formatRequirementText(card.def.requires), 'muted');
      } else if (population === 0) {
        setTooltipStatus(card.card, 'Build a Hut for settlers', 'muted');
      } else if (idleSettlers > 0) {
        setTooltipStatus(card.card, `${integerFormatter.format(idleSettlers)} idle available`, 'ready');
      } else {
        setTooltipStatus(card.card, 'All settlers assigned', 'waiting');
      }

      card.autoCheckbox.checked = autoEnabled;
      card.autoToggle.classList.toggle('is-auto', autoEnabled);
      card.card.classList.toggle('is-auto', autoEnabled);
    }
    workforceSummary.classList.toggle('is-locked', !anyJobUnlocked && population <= 0);

    let anyExpeditionActionable = false;
    for (const [expeditionId, card] of expeditionCards.entries()) {
      const unlocked = isExpeditionUnlocked(state, expeditionId);
      const autoEnabled = Boolean(autoplay?.expeditions?.[expeditionId]);
      const yields = getExpeditionYields(state, expeditionId);
      const yieldText = `Yields ${formatResourceList(yields)}`;
      if (card.card.dataset.tooltipEffect !== yieldText) {
        card.card.dataset.tooltipEffect = yieldText;
      }

      if (!unlocked) {
        updateActionCard(card, { unlocked: false, autoEnabled });
      } else {
        const hasRoom = hasExpeditionOutputRoom(state, expeditionId, frameDerived);
        const launchable = hasRoom && canAfford(state, card.def.cost);
        if (launchable) anyExpeditionActionable = true;
        const afford = getTimeToAfford(state, card.def.cost, frameDerived);
        const progress = getCostProgress(state, card.def.cost);
        updateActionCard(card, {
          unlocked: true,
          actionable: launchable,
          hasRoom,
          fullLabel: 'Storage full',
          afford,
          progress,
          speed,
          autoEnabled,
        });
      }
    }

    // Update Festival card
    festivalUnlocked = isFestivalUnlocked(state);
    const festivalAuto = Boolean(autoplay?.civic?.holdFestival);
    const festivalLaunchable = canHoldFestival(state);
    festivalCardEl.classList.toggle('is-locked', !festivalUnlocked);
    festivalCardEl.classList.toggle('is-active', festivalCtx.active);
    festivalCardEl.classList.toggle('is-auto', festivalAuto);
    festivalStatusBadge.hidden = !festivalCtx.active;

    if (!festivalUnlocked) {
      festivalBtn.disabled = true;
      festivalBtn.classList.remove('is-affordable');
      festivalProgressFill.style.width = '0%';
      festivalProgressFill.classList.remove('is-ready', 'is-waiting', 'is-capped');
      setTooltipStatus(festivalCardEl, 'Requires Drama', 'muted');
    } else if (festivalCtx.active) {
      festivalBtn.disabled = true;
      festivalBtn.classList.remove('is-affordable');
      const pct = Math.min(100, Math.max(0, (festivalCtx.remainingTicks / FESTIVAL_DURATION_TICKS) * 100));
      festivalProgressFill.style.width = `${pct.toFixed(2)}%`;
      festivalProgressFill.classList.add('is-ready');
      festivalProgressFill.classList.remove('is-waiting', 'is-capped');
      const remLabel = formatDuration(festivalCtx.remainingSeconds / speed);
      festivalStatusBadge.textContent = `Active · ${remLabel}`;
      setTooltipStatus(festivalCardEl, `Active (${remLabel} remaining)`, 'ready');
    } else {
      const afford = getTimeToAfford(state, FESTIVAL_COST, frameDerived);
      const progress = getCostProgress(state, FESTIVAL_COST);
      festivalBtn.disabled = !festivalLaunchable;
      festivalBtn.classList.toggle('is-affordable', festivalLaunchable);
      festivalProgressFill.style.width = `${(progress * 100).toFixed(2)}%`;
      festivalProgressFill.classList.toggle('is-ready', festivalLaunchable);
      festivalProgressFill.classList.toggle('is-waiting', !festivalLaunchable && afford.status === 'waiting');
      festivalProgressFill.classList.toggle('is-capped', afford.status === 'capped');
      if (festivalLaunchable) {
        setTooltipStatus(festivalCardEl, 'Ready', 'ready');
      } else if (afford.status === 'waiting') {
        setTooltipStatus(festivalCardEl, `Ready in ${formatDuration(afford.seconds / speed)}`, 'waiting');
      } else if (afford.status === 'capped') {
        setTooltipStatus(festivalCardEl, 'Exceeds cap', 'capped');
      } else {
        setTooltipStatus(festivalCardEl, 'Ready in —', 'muted');
      }
    }

    autoFestivalCheckbox.checked = festivalAuto;
    autoFestivalToggle.classList.toggle('is-auto', festivalAuto);

    lastTabStatus = {
      unlocked: true,
      hasActionable: anyBuildingActionable || anyExpeditionActionable || festivalLaunchable || idleSettlers > 0,
    };
  }

  function syncCardGroupVisibility(groupEl, cardsMap, filterEnabled) {
    let visibleCount = 0;
    for (const card of cardsMap.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleCount += 1;
      }
    }
    groupEl.hidden = filterEnabled && visibleCount === 0;
    return !groupEl.hidden;
  }

  function syncVisibility(filterEnabled) {
    const needsEffectRefresh =
      latestBuildingContext !== null && lastFormattedBuildingFilter !== filterEnabled;
    const bVis = syncBuildingCardVisibility(
      buildingCards,
      buildingGroup,
      filterEnabled,
      latestBuildingContext,
      needsEffectRefresh,
    );
    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }

    const wVis = syncCardGroupVisibility(workforceGroup, jobCards, filterEnabled);
    const eVis = syncCardGroupVisibility(expeditionGroup, expeditionCards, filterEnabled);
    festivalCardEl.hidden = filterEnabled && !festivalUnlocked;
    festivalGroup.hidden = filterEnabled && !festivalUnlocked;

    return bVis || wVis || eVis || !festivalGroup.hidden;
  }

  return {
    element: settlementPanel,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
