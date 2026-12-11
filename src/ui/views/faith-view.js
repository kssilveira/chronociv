import {
  BUILDINGS,
  DOCTRINES,
  MIN_MANUAL_CONSECRATE_FAITH,
  RESOURCES,
} from '../../engine/definitions.js';
import { FAITH_BUILDING_IDS } from '../../engine/registries.js';
import {
  canAdoptDoctrine,
  canConsecrateFaith,
  getCostProgress,
  getDevotionConversionMultiplier,
  getDevotionTier,
  getTimeToAfford,
  isDoctrineAdopted,
  isDoctrineUnlocked,
  isFaithUnlocked,
} from '../../engine/simulation.js';
import { createActionCard, updateActionCard } from '../action-card.js';
import { createBuildingCard, syncBuildingCardVisibility, updateBuildingCard } from '../building-card.js';
import {
  createAutoToggle,
  createIconElement,
  el,
  formatResourceList,
  integerFormatter,
  preciseAmountFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
} from '../dom.js';
import { formatCompact } from '../format.js';

/**
 * Create the Faith & Heritage domain tab view (Devotion, Doctrinal Tenets, Sanctuaries & Heritage).
 */
export function createFaithView({
  createCollapsibleHeader,
  registerCollapsibleSection,
  onConsecrateFaith,
  onToggleAutoConsecrateFaith,
  onAdoptDoctrine,
  onToggleAutoDoctrine,
  onBuyBuilding,
  onToggleAutoBuy,
}) {
  const root = el('div', 'domain-view faith-view');

  // Civic Faith & Devotion section
  const devotionGroup = el('div', 'control-group');
  setTutorialTarget(devotionGroup, 'section:faithDevotion');
  const { heading: devotionHeading, button: devotionCollapseBtn } = createCollapsibleHeader({
    id: 'faithDevotion',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Civic Faith & Devotion',
    toggleClass: 'section-collapse-toggle',
    iconId: 'nav:faith',
  });
  const devotionBody = el('div', 'section-body');

  const devotionSummary = el('div', 'devotion-summary');
  const devotionHeaderRow = el('div', 'devotion-header-row');
  const devotionTitleGroup = el('div', 'devotion-title-group');
  const devotionAmountEl = el('span', 'devotion-amount', 'Devotion: 0');
  const devotionTierBadge = el('span', 'devotion-tier-badge', 'Tier 0 · Unkindled (+0% prod)');
  devotionTitleGroup.append(devotionAmountEl, devotionTierBadge);
  devotionHeaderRow.append(devotionTitleGroup);

  const devotionProgressMeta = el('div', 'devotion-progress-meta', 'Requires Theology');
  const devotionTierTrack = el('div', 'devotion-tier-track');
  devotionTierTrack.setAttribute('role', 'progressbar');
  devotionTierTrack.setAttribute('aria-label', 'Devotion tier progress');
  devotionTierTrack.setAttribute('aria-valuemin', '0');
  devotionTierTrack.setAttribute('aria-valuemax', '100');
  devotionTierTrack.setAttribute('aria-valuenow', '0');
  const devotionTierFill = el('div', 'devotion-tier-fill');
  devotionTierTrack.append(devotionTierFill);

  const consecrateCard = el('div', 'consecrate-card');
  consecrateCard.dataset.tooltip =
    'Consecrate stockpiled Faith into permanent Devotion, unlocking global production tiers and Doctrinal Tenets.';
  consecrateCard.dataset.tooltipEffect = '+0 Devotion';
  consecrateCard.dataset.tooltipCost = `Min ${MIN_MANUAL_CONSECRATE_FAITH} ${RESOURCES.faith?.name ?? 'Faith'}`;
  setTooltipStatus(consecrateCard, 'Requires Theology', 'muted');

  const consecrateBtn = el('button', 'action-btn building-btn consecrate-btn');
  consecrateBtn.type = 'button';
  setTutorialTarget(consecrateBtn, 'civic:consecrateFaith');
  const consecrateHeader = el('div', 'building-header');
  const consecrateTitleGroup = el('div', 'card-title-group');
  const consecrateTitle = el('span', 'btn-title', 'Consecrate Faith');
  consecrateTitleGroup.append(createIconElement('resource:faith', 'card-icon'), consecrateTitle);
  const consecrateYieldBadge = el('span', 'building-count', '+0 Devotion');
  consecrateHeader.append(consecrateTitleGroup, consecrateYieldBadge);
  consecrateBtn.append(consecrateHeader);
  consecrateBtn.addEventListener('click', () => {
    onConsecrateFaith?.();
  });

  const { label: autoConsecrateToggle, checkbox: autoConsecrateCheckbox } = createAutoToggle(
    'Auto-consecrate Faith at cap',
    (checked) => onToggleAutoConsecrateFaith?.(checked),
  );
  setTutorialTarget(autoConsecrateToggle, 'auto:civic:consecrateFaith');
  const consecrateMainRow = el('div', 'card-main-row');
  consecrateMainRow.append(consecrateBtn, autoConsecrateToggle);
  consecrateCard.append(consecrateMainRow);

  devotionSummary.append(
    devotionHeaderRow,
    devotionProgressMeta,
    devotionTierTrack,
    consecrateCard,
  );
  devotionBody.append(devotionSummary);
  devotionGroup.append(devotionHeading, devotionBody);
  registerCollapsibleSection({
    id: 'faithDevotion',
    root: devotionGroup,
    button: devotionCollapseBtn,
    body: devotionBody,
    tabId: 'faith',
  });

  // Doctrinal Tenets section
  const doctrinesGroup = el('div', 'control-group');
  setTutorialTarget(doctrinesGroup, 'section:doctrines');
  const { heading: doctrinesHeading, button: doctrinesCollapseBtn } = createCollapsibleHeader({
    id: 'doctrines',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Doctrinal Tenets',
    toggleClass: 'section-collapse-toggle',
  });
  const doctrinesBody = el('div', 'section-body');
  const doctrineList = el('div', 'doctrine-list');
  const doctrineCards = new Map();

  for (const def of Object.values(DOCTRINES)) {
    const card = createActionCard({
      def,
      cardClass: 'doctrine-card',
      tutorialPrefix: 'doctrine',
      iconId: 'nav:faith',
      effectText: def.effectLabel,
      costText: `Cost: ${formatResourceList(def.cost)}`,
      autoAriaLabel: `Auto-adopt ${def.name}`,
      statusBadgeText: 'Adopted',
      completedStatusText: 'Adopted',
      completedClass: 'is-adopted',
      onAction: onAdoptDoctrine,
      onToggleAuto: onToggleAutoDoctrine,
    });
    doctrineList.append(card.card);
    doctrineCards.set(def.id, card);
  }

  doctrinesBody.append(doctrineList);
  doctrinesGroup.append(doctrinesHeading, doctrinesBody);
  registerCollapsibleSection({
    id: 'doctrines',
    root: doctrinesGroup,
    button: doctrinesCollapseBtn,
    body: doctrinesBody,
    tabId: 'faith',
  });

  // Sanctuaries & Heritage buildings section
  const sanctuariesGroup = el('div', 'control-group');
  setTutorialTarget(sanctuariesGroup, 'section:sanctuaries');
  const { heading: sanctuariesHeading, button: sanctuariesCollapseBtn } = createCollapsibleHeader({
    id: 'sanctuaries',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Sanctuaries & Heritage',
    toggleClass: 'section-collapse-toggle',
  });
  const sanctuariesBody = el('div', 'section-body');
  const sanctuaryList = el('div', 'building-list');
  const sanctuaryCards = new Map();

  for (const buildingId of FAITH_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const card = createBuildingCard({
      def,
      onBuyBuilding,
      onToggleAutoBuy,
    });
    sanctuaryList.append(card.card);
    sanctuaryCards.set(def.id, card);
  }

  sanctuariesBody.append(sanctuaryList);
  sanctuariesGroup.append(sanctuariesHeading, sanctuariesBody);
  registerCollapsibleSection({
    id: 'sanctuaries',
    root: sanctuariesGroup,
    button: sanctuariesCollapseBtn,
    body: sanctuariesBody,
    tabId: 'faith',
  });

  root.append(devotionGroup, doctrinesGroup, sanctuariesGroup);

  let devotionUnlocked = false;
  let lastTabStatus = { unlocked: false, hasActionable: false };
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;

  function update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled }) {
    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;
    const unlocked = isFaithUnlocked(state);
    devotionUnlocked = unlocked;
    const devotion = Math.max(0, state.faith?.devotion ?? 0);
    const tierInfo = getDevotionTier(state);
    const conversionMult = getDevotionConversionMultiplier(state);
    const faithAmount = Math.max(0, state.resources?.faith ?? 0);
    const projectedGain = faithAmount * conversionMult;
    const canConsecrate = canConsecrateFaith(state);
    const autoConsecrate = Boolean(autoplay?.civic?.consecrateFaith);

    devotionSummary.classList.toggle('is-locked', !unlocked);
    consecrateCard.classList.toggle('is-locked', !unlocked);
    devotionAmountEl.textContent = `Devotion: ${formatCompact(devotion)}`;
    const bonusPct = Math.round(tierInfo.productionBonus * 100);
    devotionTierBadge.textContent = `Tier ${tierInfo.tier} · ${tierInfo.name} (+${integerFormatter.format(bonusPct)}% prod)`;

    let tierProgress = 1;
    if (!unlocked) {
      devotionProgressMeta.textContent = 'Requires Theology';
      tierProgress = 0;
    } else if (tierInfo.nextTier) {
      const span = Math.max(1, tierInfo.nextTier.minDevotion - tierInfo.minDevotion);
      tierProgress = Math.min(1, Math.max(0, (devotion - tierInfo.minDevotion) / span));
      const nextBonusPct = Math.round(tierInfo.nextTier.productionBonus * 100);
      devotionProgressMeta.textContent = `Next: Tier ${tierInfo.nextTier.tier} ${tierInfo.nextTier.name} (+${integerFormatter.format(nextBonusPct)}%) at ${formatCompact(tierInfo.nextTier.minDevotion)} Devotion`;
    } else {
      devotionProgressMeta.textContent = 'Maximum Devotion Tier reached';
      tierProgress = 1;
    }
    devotionTierFill.style.width = `${(tierProgress * 100).toFixed(2)}%`;
    devotionTierTrack.setAttribute('aria-valuenow', String(Math.round(tierProgress * 100)));

    consecrateBtn.disabled = !canConsecrate;
    consecrateBtn.classList.toggle('is-affordable', canConsecrate);
    consecrateYieldBadge.textContent = `+${formatCompact(projectedGain)} Devotion`;
    consecrateCard.dataset.tooltipEffect = `Consecrate ${preciseAmountFormatter.format(faithAmount)} Faith → +${preciseAmountFormatter.format(projectedGain)} Devotion (×${preciseAmountFormatter.format(conversionMult)})`;
    if (!unlocked) {
      setTooltipStatus(consecrateCard, 'Requires Theology', 'muted');
      setTooltipMaxStatus(consecrateCard, '', '');
    } else if (canConsecrate) {
      setTooltipStatus(consecrateCard, 'Ready to consecrate', 'ready');
      setTooltipMaxStatus(
        consecrateCard,
        autoConsecrate ? 'Auto-consecrates at Faith cap' : '',
        autoConsecrate ? 'active' : '',
      );
    } else {
      setTooltipStatus(
        consecrateCard,
        `Need ${MIN_MANUAL_CONSECRATE_FAITH} Faith to consecrate manually`,
        'waiting',
      );
      setTooltipMaxStatus(consecrateCard, '', '');
    }
    autoConsecrateCheckbox.checked = autoConsecrate;
    autoConsecrateToggle.classList.toggle('is-auto', autoConsecrate);
    consecrateCard.classList.toggle('is-auto', autoConsecrate);

    let anyActionable = canConsecrate;
    let anySanctuaryUnlocked = false;

    for (const [doctrineId, card] of doctrineCards.entries()) {
      const adopted = isDoctrineAdopted(state, doctrineId);
      const docUnlocked = isDoctrineUnlocked(state, doctrineId);
      const adoptable = canAdoptDoctrine(state, doctrineId);
      if (adoptable) anyActionable = true;
      const autoEnabled = Boolean(autoplay?.doctrines?.[doctrineId]);
      const afford =
        !adopted && docUnlocked ? getTimeToAfford(state, card.def.cost, frameDerived) : null;
      const progress = !adopted && docUnlocked ? getCostProgress(state, card.def.cost) : 0;

      updateActionCard(card, {
        unlocked: docUnlocked,
        completed: adopted,
        actionable: adoptable,
        hasRoom: true,
        afford,
        progress,
        speed,
        autoEnabled,
      });
    }

    for (const card of sanctuaryCards.values()) {
      const res = updateBuildingCard(card, {
        state,
        autoplay,
        speed,
        caps,
        rates,
        frameDerived,
        filterEnabled,
      });
      if (res.unlocked) anySanctuaryUnlocked = true;
      if (res.actionable) anyActionable = true;
    }

    lastTabStatus = {
      unlocked: unlocked || anySanctuaryUnlocked,
      hasActionable: anyActionable,
    };
  }

  function syncVisibility(filterEnabled) {
    devotionGroup.hidden = filterEnabled && !devotionUnlocked;

    let visibleDoctrines = 0;
    for (const card of doctrineCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleDoctrines += 1;
      }
    }
    doctrinesGroup.hidden = filterEnabled && visibleDoctrines === 0;

    const needsEffectRefresh =
      latestBuildingContext !== null && lastFormattedBuildingFilter !== filterEnabled;
    const sVis = syncBuildingCardVisibility(
      sanctuaryCards,
      sanctuariesGroup,
      filterEnabled,
      latestBuildingContext,
      needsEffectRefresh,
    );
    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }

    return !devotionGroup.hidden || !doctrinesGroup.hidden || sVis;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
