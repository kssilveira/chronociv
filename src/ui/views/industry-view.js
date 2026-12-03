import { RECIPES, RESOURCES, UPGRADES } from '../../engine/definitions.js';
import {
  canAfford,
  canBuyUpgrade,
  getCostProgress,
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
import { el, formatResourceList, twoDecimalFormatter } from '../dom.js';

const CRAFT_QUANTITY_ALL = Number.MAX_SAFE_INTEGER;

/**
 * Create the Industry & Craft domain tab view (Crafting and Workshop Upgrades).
 */
export function createIndustryView({
  initialCraftQuantity = DEFAULT_CRAFT_QUANTITY,
  createCollapsibleHeader,
  registerCollapsibleSection,
  onCraftRecipe,
  onToggleAutoRecipe,
  onChangeCraftQuantity,
  onBuyUpgrade,
  onToggleAutoUpgrade,
}) {
  let craftQuantity = sanitizeCraftQuantity(initialCraftQuantity);

  const root = el('div', 'domain-view industry-view');

  // Crafting section
  const craftingGroup = el('div', 'control-group');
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
    const card = createActionCard({
      def,
      cardClass: 'recipe-card',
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

  root.append(craftingGroup, upgradesGroup);

  let lastTabStatus = { unlocked: false, hasActionable: false };

  function update({ state, autoplay, speed, caps, craftMultiplier, frameDerived }) {
    craftingBonusEl.textContent = `Craft output: ×${twoDecimalFormatter.format(craftMultiplier)}`;
    craftingBonusEl.classList.toggle('is-boosted', craftMultiplier > 1 + 1e-6);

    let anyRecipeUnlocked = false;
    let anyActionable = false;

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
      unlocked: anyRecipeUnlocked || anyUpgradeUnlocked,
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
    const cVis = syncCardGroupVisibility(craftingGroup, recipeCards, filterEnabled);
    const uVis = syncCardGroupVisibility(upgradesGroup, upgradeCards, filterEnabled);
    return cVis || uVis;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
