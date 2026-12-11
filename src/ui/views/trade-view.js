import { BUILDINGS, POLITIES } from '../../engine/definitions.js';
import { TRADE_BUILDING_IDS } from '../../engine/registries.js';
import {
  canAfford,
  canBuildEmbassy,
  canDiscoverPolity,
  canTradePolity,
  getBuildingCapacityLimit,
  getCostProgress,
  getEmbassyCost,
  getEmbassyMaxCount,
  getPolityStanding,
  getPolityTradeYields,
  getTechCostDiscount,
  getTimeToAfford,
  getTradeYieldMultiplier,
  hasTradeOutputRoom,
  isBuildingUnlocked,
  isDiplomacyDisabled,
  isDiplomacyUnlocked,
  isPolityDiscovered,
  isPolityUnlocked,
} from '../../engine/simulation.js';
import { CRAFT_QUANTITY_OPTIONS } from '../../runtime/storage.js';
import { createBuildingCard, syncBuildingCardVisibility, updateBuildingCard } from '../building-card.js';
import {
  createAutoToggle,
  createIconElement,
  el,
  formatRequirementText,
  formatResourceList,
  integerFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
} from '../dom.js';
import { formatDuration } from '../format.js';

const TRADE_QUANTITY_ALL = Number.MAX_SAFE_INTEGER;

/**
 * Create the Trade & Maritime domain view (Harbors & Fleet, Diplomacy & Trade).
 */
export function createTradeView({
  createCollapsibleHeader,
  registerCollapsibleSection,
  onBuyBuilding,
  onToggleAutoBuy,
  onDiscoverPolity,
  onToggleAutoPolity,
  onBuildEmbassy,
  onToggleAutoEmbassy,
  onTradePolity,
  onToggleAutoTrade,
}) {
  let tradeQuantity = 1;

  const root = el('div', 'domain-view trade-view');

  // Harbors & Fleet section
  const maritimeGroup = el('div', 'control-group');
  setTutorialTarget(maritimeGroup, 'section:maritime');
  const { heading: maritimeHeading, button: maritimeCollapseBtn } = createCollapsibleHeader({
    id: 'maritime',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Harbors & Fleet',
    toggleClass: 'section-collapse-toggle',
    iconId: 'nav:trade',
  });
  const maritimeBody = el('div', 'section-body');

  const maritimeSummary = el('div', 'maritime-summary');
  const fleetStatsEl = el('span', 'maritime-fleet-stats', 'Ships: 0 / 0 · Trade bonus: +0%');
  const techDiscountPill = el('span', 'status-pill maritime-discount-pill', '');
  techDiscountPill.hidden = true;
  maritimeSummary.append(fleetStatsEl, techDiscountPill);

  const maritimeList = el('div', 'building-list');
  const maritimeCards = new Map();

  for (const buildingId of TRADE_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const card = createBuildingCard({
      def,
      onBuyBuilding,
      onToggleAutoBuy,
    });
    maritimeList.append(card.card);
    maritimeCards.set(def.id, card);
  }

  maritimeBody.append(maritimeSummary, maritimeList);
  maritimeGroup.append(maritimeHeading, maritimeBody);
  registerCollapsibleSection({
    id: 'maritime',
    root: maritimeGroup,
    button: maritimeCollapseBtn,
    body: maritimeBody,
    tabId: 'trade',
  });

  // Diplomacy & Trade section
  const diplomacyGroup = el('div', 'control-group');
  setTutorialTarget(diplomacyGroup, 'section:diplomacy');
  const { heading: diplomacyHeading, button: diplomacyCollapseBtn } = createCollapsibleHeader({
    id: 'diplomacy',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Diplomacy & Trade',
    toggleClass: 'section-collapse-toggle',
  });
  const diplomacyBody = el('div', 'section-body');

  const diplomacySummary = el('div', 'crafting-summary diplomacy-summary');
  const autarkyBanner = el(
    'div',
    'challenge-disabled-banner',
    'Autarky Challenge active — Diplomacy, Embassies, and Polity Trade are disabled for this run.',
  );
  autarkyBanner.hidden = true;
  const diplomacyCountEl = el('span', 'crafting-bonus', 'Polities discovered: 0 / 5');
  const tradeQtyGroup = el('div', 'crafting-qty trade-qty');
  tradeQtyGroup.setAttribute('role', 'group');
  tradeQtyGroup.setAttribute('aria-label', 'Trade quantity');

  const tradeQtyButtons = new Map();
  for (const option of CRAFT_QUANTITY_OPTIONS) {
    const label = option === 'all' ? 'All' : String(option);
    const btn = el('button', 'qty-btn', label);
    btn.type = 'button';
    btn.setAttribute(
      'aria-label',
      option === 'all' ? 'Trade max available' : `Trade ${option} per click`,
    );
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      tradeQuantity = option;
      syncTradeQuantityUI();
    });
    tradeQtyButtons.set(option, btn);
    tradeQtyGroup.append(btn);
  }

  function getTradeStepCount() {
    return tradeQuantity === 'all' ? TRADE_QUANTITY_ALL : tradeQuantity;
  }

  function syncTradeQuantityUI() {
    for (const [option, btn] of tradeQtyButtons.entries()) {
      const isSelected = option === tradeQuantity;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }
  }
  syncTradeQuantityUI();

  diplomacySummary.append(diplomacyCountEl, tradeQtyGroup);

  const polityList = el('div', 'polity-list');
  const polityCards = new Map();

  for (const def of Object.values(POLITIES)) {
    const card = el('div', 'polity-card');
    setTutorialTarget(card, `polity:${def.id}`);

    const header = el('div', 'polity-header');
    const titleGroup = el('div', 'card-title-group');
    const nameEl = el('span', 'polity-name', def.name);
    titleGroup.append(createIconElement('nav:trade', 'card-icon'), nameEl);
    const standingBadge = el('span', 'polity-standing-badge', 'Undiscovered');
    header.append(titleGroup, standingBadge);

    // Discovery row (shown before envoy discovers polity)
    const discoverRow = el('div', 'card-main-row polity-discover-row');
    discoverRow.dataset.tooltip = def.description;
    discoverRow.dataset.tooltipEffect = `Unlocks ${def.name} trade & Embassies`;
    discoverRow.dataset.tooltipCost = `Cost: ${formatResourceList(def.discoveryCost)}`;
    setTooltipStatus(discoverRow, formatRequirementText(def.requires), 'muted');

    const discoverBtn = el('button', 'action-btn building-btn polity-discover-btn');
    discoverBtn.type = 'button';
    setTutorialTarget(discoverBtn, `polity-discover:${def.id}`);
    const discoverHeader = el('div', 'building-header');
    const discoverTitle = el('span', 'btn-title', 'Send Envoy');
    const discoverCostEl = el('span', 'building-count', formatResourceList(def.discoveryCost));
    discoverHeader.append(discoverTitle, discoverCostEl);
    discoverBtn.append(discoverHeader);
    discoverBtn.addEventListener('click', () => {
      onDiscoverPolity?.(def.id);
    });

    const { label: autoDiscoverToggle, checkbox: autoDiscoverCheckbox } = createAutoToggle(
      `Auto-discover ${def.name}`,
      (checked) => onToggleAutoPolity?.(def.id, checked),
    );
    setTutorialTarget(autoDiscoverToggle, `auto:polity-discover:${def.id}`);
    discoverRow.append(discoverBtn, autoDiscoverToggle);

    // Discovered actions container
    const actionsWrap = el('div', 'polity-actions');
    actionsWrap.hidden = true;

    const tradeRow = el('div', 'card-main-row polity-trade-row');
    tradeRow.dataset.tooltip = def.description;
    tradeRow.dataset.tooltipEffect = `${formatResourceList(def.tradeCost)} → ${formatResourceList(def.tradeYields)}`;
    tradeRow.dataset.tooltipCost = `Cost: ${formatResourceList(def.tradeCost)}`;
    setTooltipStatus(tradeRow, 'Ready', 'ready');

    const tradeBtn = el('button', 'action-btn building-btn polity-trade-btn');
    tradeBtn.type = 'button';
    setTutorialTarget(tradeBtn, `polity-trade:${def.id}`);
    const tradeHeader = el('div', 'building-header');
    const tradeTitle = el('span', 'btn-title', 'Trade');
    const tradeYieldEl = el('span', 'building-count', formatResourceList(def.tradeYields));
    tradeHeader.append(tradeTitle, tradeYieldEl);
    tradeBtn.append(tradeHeader);
    tradeBtn.addEventListener('click', () => {
      onTradePolity?.(def.id, getTradeStepCount());
    });

    const { label: autoTradeToggle, checkbox: autoTradeCheckbox } = createAutoToggle(
      `Auto-trade ${def.name}`,
      (checked) => onToggleAutoTrade?.(def.id, checked),
    );
    setTutorialTarget(autoTradeToggle, `auto:polity-trade:${def.id}`);
    tradeRow.append(tradeBtn, autoTradeToggle);

    const embassyRow = el('div', 'card-main-row polity-embassy-row');
    embassyRow.dataset.tooltip = `Establish an Embassy in ${def.name}.`;
    embassyRow.dataset.tooltipEffect = def.embassyEffectLabel;
    embassyRow.dataset.tooltipCost = `Cost: ${formatResourceList(def.embassyBaseCost)}`;
    setTooltipStatus(embassyRow, 'Ready', 'ready');

    const embassyBtn = el('button', 'action-btn building-btn polity-embassy-btn');
    embassyBtn.type = 'button';
    setTutorialTarget(embassyBtn, `polity-embassy:${def.id}`);
    const embassyHeader = el('div', 'building-header');
    const embassyTitle = el('span', 'btn-title', 'Build Embassy');
    const embassyCountEl = el('span', 'building-count', '0');
    embassyHeader.append(embassyTitle, embassyCountEl);
    embassyBtn.append(embassyHeader);
    embassyBtn.addEventListener('click', () => {
      onBuildEmbassy?.(def.id);
    });

    const { label: autoEmbassyToggle, checkbox: autoEmbassyCheckbox } = createAutoToggle(
      `Auto-build Embassy with ${def.name}`,
      (checked) => onToggleAutoEmbassy?.(def.id, checked),
    );
    setTutorialTarget(autoEmbassyToggle, `auto:polity-embassy:${def.id}`);
    embassyRow.append(embassyBtn, autoEmbassyToggle);

    actionsWrap.append(tradeRow, embassyRow);
    card.append(header, discoverRow, actionsWrap);
    polityList.append(card);

    polityCards.set(def.id, {
      def,
      card,
      standingBadge,
      discoverRow,
      discoverBtn,
      autoDiscoverToggle,
      autoDiscoverCheckbox,
      actionsWrap,
      tradeRow,
      tradeBtn,
      tradeTitle,
      tradeYieldEl,
      autoTradeToggle,
      autoTradeCheckbox,
      embassyRow,
      embassyBtn,
      embassyCountEl,
      autoEmbassyToggle,
      autoEmbassyCheckbox,
      hideWhenFiltered: false,
    });
  }

  diplomacyBody.append(autarkyBanner, diplomacySummary, polityList);
  diplomacyGroup.append(diplomacyHeading, diplomacyBody);
  registerCollapsibleSection({
    id: 'diplomacy',
    root: diplomacyGroup,
    button: diplomacyCollapseBtn,
    body: diplomacyBody,
    tabId: 'trade',
  });

  root.append(maritimeGroup, diplomacyGroup);

  let lastTabStatus = { unlocked: false, hasActionable: false };
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;
  let diplomacyRevealed = false;

  function update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled }) {
    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;

    const shipsOwned = state.buildings?.tradeShip ?? 0;
    const shipLimit = getBuildingCapacityLimit(state, 'tradeShip') ?? 0;
    const harborUnlocked = isBuildingUnlocked(state, 'harbor') || (state.buildings?.harbor ?? 0) > 0;
    const baseShipBonusPct = Math.round((getTradeYieldMultiplier(state, 'riverlandAgrarians') - 1) * 100);
    maritimeSummary.classList.toggle('is-locked', !harborUnlocked);
    fleetStatsEl.textContent = `Ships: ${integerFormatter.format(shipsOwned)} / ${integerFormatter.format(shipLimit)} · Trade bonus: +${integerFormatter.format(baseShipBonusPct)}%`;

    const techDiscount = getTechCostDiscount(state);
    if (techDiscount > 0) {
      techDiscountPill.textContent = `-${integerFormatter.format(Math.round(techDiscount * 100))}% Tech Science`;
      techDiscountPill.hidden = false;
    } else {
      techDiscountPill.hidden = true;
    }

    let anyActionable = false;
    let anyBuildingUnlocked = false;
    for (const card of maritimeCards.values()) {
      const res = updateBuildingCard(card, {
        state,
        autoplay,
        speed,
        caps,
        rates,
        frameDerived,
        filterEnabled,
      });
      if (res.unlocked) anyBuildingUnlocked = true;
      if (res.actionable) anyActionable = true;
    }

    const totalPolities = polityCards.size;
    let discoveredCount = 0;
    let anyPolityUnlocked = false;

    for (const [polityId, card] of polityCards.entries()) {
      const def = card.def;
      const unlocked = isPolityUnlocked(state, polityId);
      const discovered = isPolityDiscovered(state, polityId);
      if (unlocked || discovered) anyPolityUnlocked = true;
      if (discovered) discoveredCount += 1;

      card.hideWhenFiltered = !unlocked && !discovered;
      card.card.classList.toggle('is-locked', !unlocked && !discovered);
      card.card.classList.toggle('is-discovered', discovered);

      if (!discovered) {
        card.discoverRow.hidden = false;
        card.actionsWrap.hidden = true;
        const canDiscover = canDiscoverPolity(state, polityId);
        if (canDiscover) anyActionable = true;
        card.discoverBtn.disabled = !canDiscover;
        card.discoverBtn.classList.toggle('is-affordable', canDiscover);

        const autoDiscover = Boolean(autoplay?.diplomacy?.[polityId]);
        card.autoDiscoverCheckbox.checked = autoDiscover;
        card.autoDiscoverToggle.classList.toggle('is-auto', autoDiscover);
        card.card.classList.toggle('is-auto', autoDiscover);

        card.standingBadge.textContent = unlocked ? 'Undiscovered' : 'Locked';
        if (!unlocked) {
          setTooltipStatus(card.discoverRow, formatRequirementText(def.requires), 'muted');
        } else {
          const afford = getTimeToAfford(state, def.discoveryCost, frameDerived);
          if (afford.status === 'ready') {
            setTooltipStatus(card.discoverRow, 'Ready', 'ready');
          } else if (afford.status === 'waiting') {
            setTooltipStatus(
              card.discoverRow,
              `Ready in ${formatDuration(afford.seconds / speed)}`,
              'waiting',
            );
          } else if (afford.status === 'capped') {
            setTooltipStatus(card.discoverRow, 'Exceeds cap', 'capped');
          } else {
            setTooltipStatus(card.discoverRow, 'Ready in —', 'muted');
          }
        }
      } else {
        card.discoverRow.hidden = true;
        card.actionsWrap.hidden = false;

        const standing = getPolityStanding(state, polityId);
        const tradeCount = state.diplomacy?.polities?.[polityId]?.trades ?? 0;
        const embLabel = standing.embassies === 1 ? 'Embassy' : 'Embassies';
        const tradeLabel = tradeCount === 1 ? 'Trade' : 'Trades';
        card.standingBadge.textContent = `${standing.name} · ${integerFormatter.format(standing.embassies)} ${embLabel} · ${integerFormatter.format(tradeCount)} ${tradeLabel}`;

        const yields = getPolityTradeYields(state, polityId);
        const hasRoom = hasTradeOutputRoom(state, polityId, {
          caps,
          polityTradeYields: { [polityId]: yields },
        });
        const tradeable = canTradePolity(state, polityId, {
          caps,
          polityTradeYields: { [polityId]: yields },
        });
        if (tradeable) anyActionable = true;

        card.tradeBtn.disabled = !tradeable;
        card.tradeBtn.classList.toggle('is-affordable', tradeable);
        const qtySuffix = tradeQuantity === 'all' ? ' (All)' : tradeQuantity > 1 ? ` ×${tradeQuantity}` : '';
        card.tradeTitle.textContent = `Trade${qtySuffix}`;
        card.tradeYieldEl.textContent = formatResourceList(yields);
        const tradeEffect = `${formatResourceList(def.tradeCost)} → ${formatResourceList(yields)}`;
        if (card.tradeRow.dataset.tooltipEffect !== tradeEffect) {
          card.tradeRow.dataset.tooltipEffect = tradeEffect;
        }
        if (!hasRoom) {
          setTooltipStatus(card.tradeRow, 'Storage full', 'full');
        } else {
          const afford = getTimeToAfford(state, def.tradeCost, frameDerived);
          if (afford.status === 'ready') {
            setTooltipStatus(card.tradeRow, 'Ready', 'ready');
          } else if (afford.status === 'waiting') {
            setTooltipStatus(
              card.tradeRow,
              `Ready in ${formatDuration(afford.seconds / speed)}`,
              'waiting',
            );
          } else if (afford.status === 'capped') {
            setTooltipStatus(card.tradeRow, 'Exceeds cap', 'capped');
          } else {
            setTooltipStatus(card.tradeRow, 'Ready in —', 'muted');
          }
        }

        const autoTrade = Boolean(autoplay?.trades?.[polityId]);
        card.autoTradeCheckbox.checked = autoTrade;
        card.autoTradeToggle.classList.toggle('is-auto', autoTrade);

        const embassyCost = getEmbassyCost(polityId, standing.embassies);
        const embassyMax = getEmbassyMaxCount(state, polityId, frameDerived);
        const embassyReady = canBuildEmbassy(state, polityId);
        if (embassyReady) anyActionable = true;
        card.embassyBtn.disabled = !embassyReady;
        card.embassyBtn.classList.toggle('is-affordable', embassyReady);
        card.embassyCountEl.textContent =
          embassyMax !== null
            ? `${integerFormatter.format(standing.embassies)} / ${integerFormatter.format(embassyMax)}`
            : integerFormatter.format(standing.embassies);
        const embassyCostText = `Cost: ${formatResourceList(embassyCost)}`;
        if (card.embassyRow.dataset.tooltipCost !== embassyCostText) {
          card.embassyRow.dataset.tooltipCost = embassyCostText;
        }
        const embAfford = getTimeToAfford(state, embassyCost, frameDerived);
        if (embAfford.status === 'ready') {
          setTooltipStatus(card.embassyRow, 'Ready', 'ready');
        } else if (embAfford.status === 'waiting') {
          setTooltipStatus(
            card.embassyRow,
            `Ready in ${formatDuration(embAfford.seconds / speed)}`,
            'waiting',
          );
        } else if (embAfford.status === 'capped') {
          setTooltipStatus(card.embassyRow, 'Exceeds cap', 'capped');
        } else {
          setTooltipStatus(card.embassyRow, 'Ready in —', 'muted');
        }
        setTooltipMaxStatus(
          card.embassyRow,
          standing.nextTier
            ? `Next standing: ${standing.nextTier.name} (${standing.nextTier.minEmbassies} Embassies)`
            : 'Highest standing reached',
          standing.nextTier ? 'muted' : 'full',
        );

        const autoEmbassy = Boolean(autoplay?.embassies?.[polityId]);
        card.autoEmbassyCheckbox.checked = autoEmbassy;
        card.autoEmbassyToggle.classList.toggle('is-auto', autoEmbassy);

        card.card.classList.toggle('is-auto', autoTrade || autoEmbassy);
      }
    }

    diplomacyRevealed = isDiplomacyUnlocked(state);
    const diplomacyDisabled = isDiplomacyDisabled(state);
    autarkyBanner.hidden = !diplomacyDisabled;
    diplomacySummary.classList.toggle('is-locked', !diplomacyRevealed || diplomacyDisabled);
    diplomacyCountEl.textContent = `Polities discovered: ${integerFormatter.format(discoveredCount)} / ${integerFormatter.format(totalPolities)}`;

    lastTabStatus = {
      unlocked: anyBuildingUnlocked || (!diplomacyDisabled && (anyPolityUnlocked || diplomacyRevealed)),
      hasActionable: anyActionable,
    };
  }

  function syncVisibility(filterEnabled) {
    const needsEffectRefresh =
      latestBuildingContext !== null && lastFormattedBuildingFilter !== filterEnabled;
    const mVis = syncBuildingCardVisibility(
      maritimeCards,
      maritimeGroup,
      filterEnabled,
      latestBuildingContext,
      needsEffectRefresh,
    );
    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }

    let visiblePolities = 0;
    for (const card of polityCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visiblePolities += 1;
      }
    }
    diplomacyGroup.hidden = filterEnabled && visiblePolities === 0;

    return mVis || !diplomacyGroup.hidden;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
