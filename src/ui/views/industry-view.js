import { BUILDINGS, RECIPES, RESOURCES, UPGRADES } from '../../engine/definitions.js';
import { INDUSTRY_BUILDING_IDS } from '../../engine/registries.js';
import {
  canAfford,
  canBuyUpgrade,
  getCostProgress,
  getEnergyContext,
  getRecipeInputs,
  getRecipeOutputs,
  getTimeToAfford,
  hasRecipeOutputRoom,
  isRecipeUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from '../../engine/simulation.js';
import {
  CRAFT_QUANTITY_OPTIONS,
  DEFAULT_CRAFT_QUANTITY,
  sanitizeCraftQuantity,
} from '../../runtime/storage.js';
import { createActionCard, updateActionCard } from '../action-card.js';
import { createBuildingCard, syncBuildingCardVisibility, updateBuildingCard } from '../building-card.js';
import {
  createIconElement,
  el,
  formatResourceList,
  integerFormatter,
  preciseAmountFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
  twoDecimalFormatter,
} from '../dom.js';

const CRAFT_QUANTITY_ALL = Number.MAX_SAFE_INTEGER;

/**
 * Create the Industry & Craft domain tab view (Industrial Facilities, Crafting, and Workshop Upgrades).
 */
export function createIndustryView({
  initialCraftQuantity = DEFAULT_CRAFT_QUANTITY,
  createCollapsibleHeader,
  registerCollapsibleSection,
  onBuyBuilding,
  onToggleAutoBuy,
  onSetBuildingActive,
  onToggleAutoActiveBuilding,
  onCraftRecipe,
  onToggleAutoRecipe,
  onChangeCraftQuantity,
  onBuyUpgrade,
  onToggleAutoUpgrade,
}) {
  let craftQuantity = sanitizeCraftQuantity(initialCraftQuantity);

  const root = el('div', 'domain-view industry-view');

  // Industrial Facilities & Power Grid section
  const facilitiesGroup = el('div', 'control-group');
  setTutorialTarget(facilitiesGroup, 'section:facilities');
  const { heading: facilitiesHeading, button: facilitiesCollapseBtn } = createCollapsibleHeader({
    id: 'facilities',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Industrial Facilities',
    toggleClass: 'section-collapse-toggle',
    iconId: 'nav:industry',
  });
  const facilitiesBody = el('div', 'section-body');

  const powerGridSummary = el('div', 'power-grid-summary');
  powerGridSummary.tabIndex = 0;
  setTutorialTarget(powerGridSummary, 'section:powerGrid');
  powerGridSummary.dataset.tooltip =
    'Settlement Power Grid balances active generators (Steamworks, Magnetos, Nuclear Reactors, Solar Arrays) against powered facilities (Calciners, Factories, Biolabs, Accelerators, and off-world space rigs).';
  powerGridSummary.dataset.tooltipEffect = 'Grid efficiency: 100%';
  setTooltipStatus(powerGridSummary, 'Requires Electricity', 'muted');

  const powerGridStats = el('div', 'power-grid-stats');
  const powerSummaryIcon = createIconElement('ui:power', 'power-summary-icon');
  const powerSupplyEl = el('span', 'power-grid-stat', 'Power: +0 W');
  const powerDemandEl = el('span', 'power-grid-stat', 'Demand: 0 W');
  const powerNetEl = el('span', 'power-grid-stat', 'Net: +0 W');
  powerGridStats.append(powerSummaryIcon, powerSupplyEl, powerDemandEl, powerNetEl);

  const powerBadgeEl = el('span', 'power-grid-badge', '100% eff.');
  powerBadgeEl.hidden = true;
  powerGridSummary.append(powerGridStats, powerBadgeEl);

  const facilityList = el('div', 'building-list');
  const facilityCards = new Map();
  for (const buildingId of INDUSTRY_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const card = createBuildingCard({
      def,
      onBuyBuilding,
      onToggleAutoBuy,
      onSetBuildingActive,
      onToggleAutoActiveBuilding,
    });
    facilityList.append(card.card);
    facilityCards.set(def.id, card);
  }

  facilitiesBody.append(powerGridSummary, facilityList);
  facilitiesGroup.append(facilitiesHeading, facilitiesBody);
  registerCollapsibleSection({
    id: 'facilities',
    root: facilitiesGroup,
    button: facilitiesCollapseBtn,
    body: facilitiesBody,
    tabId: 'industry',
  });

  // Crafting section
  const craftingGroup = el('div', 'control-group');
  setTutorialTarget(craftingGroup, 'section:crafting');
  const { heading: craftingHeading, button: craftingCollapseBtn } = createCollapsibleHeader({
    id: 'crafting',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Crafting',
    toggleClass: 'section-collapse-toggle',
  });
  const craftingBody = el('div', 'section-body');

  const craftingSummary = el('div', 'crafting-summary');
  const craftingBonusEl = el('span', 'crafting-bonus', 'Craft output: ×1.00');
  const craftingQtyGroup = el('div', 'crafting-qty');
  craftingQtyGroup.setAttribute('role', 'group');
  craftingQtyGroup.setAttribute('aria-label', 'Craft quantity');

  const craftQtyButtons = new Map();
  for (const option of CRAFT_QUANTITY_OPTIONS) {
    const label = option === 'all' ? 'All' : String(option);
    const btn = el('button', 'qty-btn', label);
    btn.type = 'button';
    btn.setAttribute(
      'aria-label',
      option === 'all' ? 'Craft max available' : `Craft ${option} per click`,
    );
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      craftQuantity = option;
      syncCraftQuantityUI();
      onChangeCraftQuantity?.(option);
    });
    craftQtyButtons.set(option, btn);
    craftingQtyGroup.append(btn);
  }

  function getCraftStepCount() {
    return craftQuantity === 'all' ? CRAFT_QUANTITY_ALL : craftQuantity;
  }

  function syncCraftQuantityUI() {
    for (const [option, btn] of craftQtyButtons.entries()) {
      const isSelected = option === craftQuantity;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }
  }
  syncCraftQuantityUI();

  craftingSummary.append(craftingBonusEl, craftingQtyGroup);

  const recipeList = el('div', 'recipe-list');
  const recipeCards = new Map();

  for (const def of Object.values(RECIPES)) {
    const outputResId = Object.keys(def.outputs ?? {})[0];
    const card = createActionCard({
      def,
      cardClass: 'recipe-card',
      tutorialPrefix: 'recipe',
      iconId: outputResId ? `resource:${outputResId}` : null,
      effectText: `Yields ${formatResourceList(def.outputs)}`,
      costText: `Cost: ${formatResourceList(def.inputs)}`,
      autoAriaLabel: `Auto-craft ${def.name}`,
      onAction: (id) => onCraftRecipe?.(id, getCraftStepCount()),
      onToggleAuto: onToggleAutoRecipe,
    });
    recipeList.append(card.card);
    recipeCards.set(def.id, card);
  }

  craftingBody.append(craftingSummary, recipeList);
  craftingGroup.append(craftingHeading, craftingBody);
  registerCollapsibleSection({
    id: 'crafting',
    root: craftingGroup,
    button: craftingCollapseBtn,
    body: craftingBody,
    tabId: 'industry',
  });

  // Upgrades section
  const upgradesGroup = el('div', 'control-group');
  setTutorialTarget(upgradesGroup, 'section:upgrades');
  const { heading: upgradesHeading, button: upgradesCollapseBtn } = createCollapsibleHeader({
    id: 'upgrades',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Upgrades',
    toggleClass: 'section-collapse-toggle',
  });
  const upgradesBody = el('div', 'section-body');

  const upgradeList = el('div', 'upgrade-list');
  const upgradeCards = new Map();

  for (const def of Object.values(UPGRADES)) {
    const card = createActionCard({
      def,
      cardClass: 'upgrade-card',
      tutorialPrefix: 'upgrade',
      iconId: 'job:engineer',
      effectText: def.effectLabel,
      costText: `Cost: ${formatResourceList(def.cost)}`,
      autoAriaLabel: `Auto-buy ${def.name}`,
      statusBadgeText: 'Upgraded',
      completedStatusText: 'Purchased',
      completedClass: 'is-purchased',
      onAction: onBuyUpgrade,
      onToggleAuto: onToggleAutoUpgrade,
    });
    upgradeList.append(card.card);
    upgradeCards.set(def.id, card);
  }

  upgradesBody.append(upgradeList);
  upgradesGroup.append(upgradesHeading, upgradesBody);
  registerCollapsibleSection({
    id: 'upgrades',
    root: upgradesGroup,
    button: upgradesCollapseBtn,
    body: upgradesBody,
    tabId: 'industry',
  });

  root.append(facilitiesGroup, craftingGroup, upgradesGroup);

  let powerGridUnlocked = false;
  let lastTabStatus = { unlocked: false, hasActionable: false };
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;

  function update({
    state,
    autoplay,
    speed,
    caps,
    rates = null,
    craftMultiplier,
    frameDerived,
    filterEnabled = true,
  }) {
    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;

    let anyFacilityUnlocked = false;
    let anyActionable = false;

    for (const card of facilityCards.values()) {
      const res = updateBuildingCard(card, {
        state,
        autoplay,
        speed,
        caps,
        rates,
        frameDerived,
        filterEnabled,
      });
      if (res.unlocked) anyFacilityUnlocked = true;
      if (res.actionable) anyActionable = true;
    }

    const energy = frameDerived?.energy ?? getEnergyContext(state);
    powerGridUnlocked = energy.unlocked;
    powerGridSummary.classList.toggle('is-locked', !powerGridUnlocked);
    powerGridSummary.classList.toggle('is-brownout', energy.brownout);
    powerSupplyEl.textContent = `Power: +${preciseAmountFormatter.format(energy.supply)} W`;
    powerDemandEl.textContent = `Demand: ${preciseAmountFormatter.format(energy.demand)} W`;
    const netSign = energy.net >= 0 ? '+' : '−';
    powerNetEl.textContent = `Net: ${netSign}${preciseAmountFormatter.format(Math.abs(energy.net))} W`;
    powerNetEl.classList.toggle('is-positive', energy.net > 0);
    powerNetEl.classList.toggle('is-negative', energy.net < 0);

    const effPct = Math.round(energy.efficiency * 100);
    if (energy.brownout) {
      powerBadgeEl.textContent = `Brownout · ${integerFormatter.format(effPct)}% eff.`;
      powerBadgeEl.classList.add('is-brownout');
      powerBadgeEl.hidden = false;
    } else if (energy.demand > 0) {
      powerBadgeEl.textContent = '100% eff.';
      powerBadgeEl.classList.remove('is-brownout');
      powerBadgeEl.hidden = false;
    } else {
      powerBadgeEl.hidden = true;
      powerBadgeEl.classList.remove('is-brownout');
    }

    powerGridSummary.dataset.tooltipEffect = `Grid efficiency: ${integerFormatter.format(effPct)}%`;
    if (!powerGridUnlocked) {
      setTooltipStatus(powerGridSummary, 'Requires Electricity', 'muted');
      setTooltipMaxStatus(powerGridSummary, '', '');
    } else if (energy.brownout) {
      setTooltipStatus(
        powerGridSummary,
        `Brownout: ${netSign}${preciseAmountFormatter.format(Math.abs(energy.net))} W deficit`,
        'deficit',
      );
      setTooltipMaxStatus(
        powerGridSummary,
        `Powered facilities run at ${integerFormatter.format(effPct)}% output`,
        'capped',
      );
    } else {
      setTooltipStatus(
        powerGridSummary,
        `Surplus: +${preciseAmountFormatter.format(Math.max(0, energy.net))} W`,
        energy.supply > 0 ? 'ready' : 'muted',
      );
      setTooltipMaxStatus(powerGridSummary, '', '');
    }

    craftingBonusEl.textContent = `Craft output: ×${twoDecimalFormatter.format(craftMultiplier)}`;
    craftingBonusEl.classList.toggle('is-boosted', craftMultiplier > 1 + 1e-6);

    let anyRecipeUnlocked = false;

    for (const [recipeId, card] of recipeCards.entries()) {
      const unlocked = isRecipeUnlocked(state, recipeId);
      if (unlocked) anyRecipeUnlocked = true;
      const autoEnabled = Boolean(autoplay?.recipes?.[recipeId]);
      const unitInputs = getRecipeInputs(state, recipeId);
      const unitOutputs = getRecipeOutputs(state, recipeId, { craftMultiplier });
      const effectText = `Yields ${formatResourceList(unitOutputs)}`;
      if (card.card.dataset.tooltipEffect !== effectText) {
        card.card.dataset.tooltipEffect = effectText;
      }
      const costText = `Cost: ${formatResourceList(unitInputs)}`;
      if (card.card.dataset.tooltipCost !== costText) {
        card.card.dataset.tooltipCost = costText;
      }

      if (!unlocked) {
        updateActionCard(card, { unlocked: false, autoEnabled });
      } else {
        const hasRoom = hasRecipeOutputRoom(state, recipeId, { caps, craftMultiplier });
        const craftable = hasRoom && canAfford(state, unitInputs);
        if (craftable) anyActionable = true;
        const afford = getTimeToAfford(state, unitInputs, frameDerived);
        const progress = getCostProgress(state, unitInputs);
        const outputNames = !hasRoom
          ? Object.keys(unitOutputs)
              .map((resId) => RESOURCES[resId]?.name ?? resId)
              .join(', ')
          : '';
        updateActionCard(card, {
          unlocked: true,
          actionable: craftable,
          hasRoom,
          fullLabel: `${outputNames} full`,
          afford,
          progress,
          speed,
          autoEnabled,
        });
      }
    }
    craftingSummary.classList.toggle('is-locked', !anyRecipeUnlocked);

    let anyUpgradeUnlocked = false;
    for (const [upgradeId, card] of upgradeCards.entries()) {
      const purchased = isUpgradePurchased(state, upgradeId);
      const unlocked = isUpgradeUnlocked(state, upgradeId);
      if (unlocked || purchased) anyUpgradeUnlocked = true;
      const buyable = canBuyUpgrade(state, upgradeId);
      if (buyable) anyActionable = true;
      const autoEnabled = Boolean(autoplay?.upgrades?.[upgradeId]);
      const afford = !purchased && unlocked ? getTimeToAfford(state, card.def.cost, frameDerived) : null;
      const progress = !purchased && unlocked ? getCostProgress(state, card.def.cost) : 0;

      updateActionCard(card, {
        unlocked,
        completed: purchased,
        actionable: buyable,
        hasRoom: true,
        afford,
        progress,
        speed,
        autoEnabled,
      });
    }

    lastTabStatus = {
      unlocked: anyFacilityUnlocked || anyRecipeUnlocked || anyUpgradeUnlocked,
      hasActionable: anyActionable,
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
    const fVis = syncBuildingCardVisibility(
      facilityCards,
      facilitiesGroup,
      filterEnabled,
      latestBuildingContext,
      needsEffectRefresh,
    );
    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }
    powerGridSummary.hidden = filterEnabled && !powerGridUnlocked;
    const cVis = syncCardGroupVisibility(craftingGroup, recipeCards, filterEnabled);
    const uVis = syncCardGroupVisibility(upgradesGroup, upgradeCards, filterEnabled);
    return fVis || cVis || uVis;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
