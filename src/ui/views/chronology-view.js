import { BUILDINGS, EPOCH_LEAPS, TICKS_PER_SECOND } from '../../engine/definitions.js';
import {
  canTriggerEpochLeap,
  getChronoAnchorCarryOverFraction,
  getCostProgress,
  getDeepTimeArchiveStats,
  getEpochLeapCooldownTicks,
  getEpochLeapCost,
  getEpochLeapRemainingCooldownTicks,
  getTimeToAfford,
  isChronologyUnlocked,
  isEpochLeapUnlocked,
} from '../../engine/simulation.js';
import { createBuildingCard, syncBuildingCardVisibility, updateBuildingCard } from '../building-card.js';
import {
  createIconElement,
  el,
  formatRate,
  formatResourceList,
  integerFormatter,
  preciseAmountFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
} from '../dom.js';
import { formatCompact, formatDuration } from '../format.js';

const INFRASTRUCTURE_BUILDING_IDS = ['chronoForge', 'chronoAnchor'];
const ARCHIVE_BUILDING_IDS = ['deepTimeArchive', 'chronicleVault'];

/**
 * Create the Chronology & Deep Time endgame domain view
 * (Temporal Infrastructure, Epoch Leaps, and Deep-Time Archive).
 */
export function createChronologyView({
  createCollapsibleHeader,
  registerCollapsibleSection,
  onBuyBuilding,
  onToggleAutoBuy,
  onSetBuildingActive,
  onToggleAutoActiveBuilding,
  onTriggerEpochLeap,
}) {
  const root = el('div', 'domain-view chronology-view');

  // 1. Temporal Infrastructure section (Chrono-Forge & Chrono-Anchor)
  const infraGroup = el('div', 'control-group');
  setTutorialTarget(infraGroup, 'section:chronoFacilities');
  const { heading: infraHeading, button: infraCollapseBtn } = createCollapsibleHeader({
    id: 'chronoFacilities',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Temporal Infrastructure',
    toggleClass: 'section-collapse-toggle',
    iconId: 'nav:chronology',
  });
  const infraBody = el('div', 'section-body');

  const infraSummary = el('div', 'chrono-summary');
  const chronoCellPill = el('span', 'status-pill chrono-cell-pill', 'Chrono Cells: 0');
  const carryOverPill = el('span', 'status-pill chrono-carryover-pill', 'Reset carry-over: 0%');
  const leapsCountPill = el('span', 'status-pill chrono-leaps-pill', 'Epoch Leaps: 0');
  infraSummary.append(chronoCellPill, carryOverPill, leapsCountPill);

  const infraList = el('div', 'building-list');
  const infraCards = new Map();
  for (const buildingId of INFRASTRUCTURE_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const card = createBuildingCard({
      def,
      onBuyBuilding,
      onToggleAutoBuy,
      onSetBuildingActive,
      onToggleAutoActiveBuilding,
    });
    infraList.append(card.card);
    infraCards.set(buildingId, card);
  }

  infraBody.append(infraSummary, infraList);
  infraGroup.append(infraHeading, infraBody);
  registerCollapsibleSection({
    id: 'chronoFacilities',
    root: infraGroup,
    button: infraCollapseBtn,
    body: infraBody,
    tabId: 'chronology',
  });

  // 2. Epoch Leaps section (Manual-only fast-forward jumps)
  const leapsGroup = el('div', 'control-group');
  setTutorialTarget(leapsGroup, 'section:epochLeaps');
  const { heading: leapsHeading, button: leapsCollapseBtn } = createCollapsibleHeader({
    id: 'epochLeaps',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Epoch Leaps',
    toggleClass: 'section-collapse-toggle',
    iconId: 'ui:epochLeap',
  });
  const leapsBody = el('div', 'section-body');

  const leapsTopRow = el('div', 'chrono-leap-toolbar');
  const leapsPolicyNote = el(
    'span',
    'chrono-policy-note',
    'Manual-only deterministic time skip — never auto-triggered.',
  );
  const cooldownPill = el('span', 'status-pill epoch-leap-cooldown', 'Ready');
  leapsTopRow.append(leapsPolicyNote, cooldownPill);

  const leapList = el('div', 'epoch-leap-list');
  const leapCards = new Map();
  for (const def of Object.values(EPOCH_LEAPS)) {
    const card = el('div', 'epoch-leap-card');
    card.dataset.tooltip = def.description;
    card.dataset.tooltipEffect = `Advances ${def.durationLabel}`;
    card.dataset.tooltipCost = `Cost: ${formatResourceList(def.baseCost)}`;
    setTooltipStatus(card, 'Locked', 'muted');

    const btn = el('button', 'action-btn building-btn epoch-leap-btn');
    btn.type = 'button';
    setTutorialTarget(btn, `epochLeap:${def.id}`);

    const header = el('div', 'epoch-leap-header');
    const titleGroup = el('div', 'card-title-group');
    const title = el('span', 'btn-title', def.name);
    titleGroup.append(createIconElement('ui:epochLeap', 'card-icon'), title);
    const badge = el('span', 'building-count', def.durationLabel);
    header.append(titleGroup, badge);

    const meta = el('div', 'epoch-leap-meta', `Cost: ${formatResourceList(def.baseCost)}`);
    btn.append(header, meta);
    btn.addEventListener('click', () => {
      onTriggerEpochLeap?.(def.id);
    });

    const progressTrack = el('div', 'building-progress-track');
    progressTrack.setAttribute('aria-hidden', 'true');
    const progressFill = el('div', 'building-progress-fill');
    progressTrack.append(progressFill);

    card.append(btn, progressTrack);
    leapList.append(card);
    leapCards.set(def.id, {
      def,
      card,
      btn,
      meta,
      progressFill,
      hideWhenFiltered: true,
    });
  }

  leapsBody.append(leapsTopRow, leapList);
  leapsGroup.append(leapsHeading, leapsBody);
  registerCollapsibleSection({
    id: 'epochLeaps',
    root: leapsGroup,
    button: leapsCollapseBtn,
    body: leapsBody,
    tabId: 'chronology',
  });

  // 3. Deep-Time Archive section
  const archiveGroup = el('div', 'control-group');
  setTutorialTarget(archiveGroup, 'section:deepTimeArchive');
  const { heading: archiveHeading, button: archiveCollapseBtn } = createCollapsibleHeader({
    id: 'deepTimeArchive',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Deep-Time Archive',
    toggleClass: 'section-collapse-toggle',
  });
  const archiveBody = el('div', 'section-body');

  const archiveSummary = el('div', 'chrono-summary');
  const archiveDepthPill = el('span', 'status-pill chrono-archive-pill', 'Archive Depth: 0');
  const archiveBonusPill = el(
    'span',
    'status-pill chrono-archive-bonus-pill',
    '+0% Global · +0% Craft · +0% Storage',
  );
  archiveSummary.append(archiveDepthPill, archiveBonusPill);

  const archiveList = el('div', 'building-list');
  const archiveCards = new Map();
  for (const buildingId of ARCHIVE_BUILDING_IDS) {
    const def = BUILDINGS[buildingId];
    const card = createBuildingCard({
      def,
      onBuyBuilding,
      onToggleAutoBuy,
      onSetBuildingActive,
      onToggleAutoActiveBuilding,
    });
    archiveList.append(card.card);
    archiveCards.set(buildingId, card);
  }

  archiveBody.append(archiveSummary, archiveList);
  archiveGroup.append(archiveHeading, archiveBody);
  registerCollapsibleSection({
    id: 'deepTimeArchive',
    root: archiveGroup,
    button: archiveCollapseBtn,
    body: archiveBody,
    tabId: 'chronology',
  });

  root.append(infraGroup, leapsGroup, archiveGroup);

  let lastTabStatus = { unlocked: false, hasActionable: false };
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;

  function update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled }) {
    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;

    const unlocked = isChronologyUnlocked(state);
    const chronoAmount = state.resources?.chronoCell ?? 0;
    const chronoRate = rates?.chronoCell ?? 0;
    const rateSuffix = chronoRate !== 0 ? ` (${formatRate(chronoRate)})` : '';
    chronoCellPill.textContent = `Chrono Cells: ${formatCompact(chronoAmount)}${rateSuffix}`;

    const carryPct = Math.round(getChronoAnchorCarryOverFraction(state) * 1000) / 10;
    carryOverPill.textContent = `Reset carry-over: ${preciseAmountFormatter.format(carryPct)}%`;

    const leapsPerformed = state.chronology?.leapsPerformed ?? 0;
    leapsCountPill.textContent = `Epoch Leaps: ${integerFormatter.format(leapsPerformed)}`;

    const remainingCooldownTicks = getEpochLeapRemainingCooldownTicks(state);
    if (remainingCooldownTicks > 0) {
      const realSeconds = remainingCooldownTicks / (TICKS_PER_SECOND * (speed || 1));
      cooldownPill.textContent = `Cooldown: ${formatDuration(realSeconds)}`;
      cooldownPill.classList.add('is-cooling');
    } else {
      cooldownPill.textContent = 'Ready';
      cooldownPill.classList.remove('is-cooling');
    }

    let anyActionable = false;
    let anyBuildingUnlocked = false;

    for (const card of infraCards.values()) {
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

    let anyLeapUnlocked = false;
    for (const [leapId, entry] of leapCards.entries()) {
      const leapUnlocked = isEpochLeapUnlocked(state, leapId);
      if (leapUnlocked) anyLeapUnlocked = true;
      const triggerable = canTriggerEpochLeap(state, leapId);
      if (triggerable) anyActionable = true;

      const cost = getEpochLeapCost(state, leapId);
      const cooldownTicks = getEpochLeapCooldownTicks(state, leapId);
      const cooldownRealSec = cooldownTicks / (TICKS_PER_SECOND * (speed || 1));
      const costText = `Cost: ${formatResourceList(cost)}`;
      const metaText = `${costText} · Cooldown ${formatDuration(cooldownRealSec)}`;
      if (entry.meta.textContent !== metaText) {
        entry.meta.textContent = metaText;
      }
      if (entry.card.dataset.tooltipCost !== costText) {
        entry.card.dataset.tooltipCost = costText;
      }

      entry.hideWhenFiltered = !leapUnlocked;
      entry.card.classList.toggle('is-locked', !leapUnlocked);
      entry.btn.disabled = !triggerable;
      entry.btn.classList.toggle('is-affordable', triggerable);
      const progress = leapUnlocked ? getCostProgress(state, cost) : 0;
      entry.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
      entry.progressFill.classList.toggle('is-ready', triggerable);
      entry.progressFill.classList.toggle('is-waiting', leapUnlocked && !triggerable);

      if (!leapUnlocked) {
        setTooltipStatus(entry.card, 'Locked', 'muted');
        setTooltipMaxStatus(entry.card, '', '');
      } else if (remainingCooldownTicks > 0) {
        const realSec = remainingCooldownTicks / (TICKS_PER_SECOND * (speed || 1));
        setTooltipStatus(entry.card, `Cooldown: ${formatDuration(realSec)}`, 'waiting');
        setTooltipMaxStatus(entry.card, '', '');
      } else if (triggerable) {
        setTooltipStatus(entry.card, 'Ready to leap', 'ready');
        setTooltipMaxStatus(entry.card, '', '');
      } else {
        const afford = getTimeToAfford(state, cost, frameDerived);
        if (afford.status === 'waiting' && afford.seconds !== null) {
          setTooltipStatus(
            entry.card,
            `Ready in ${formatDuration(afford.seconds / (speed || 1))}`,
            'waiting',
          );
        } else {
          setTooltipStatus(entry.card, 'Need Chrono Cells', 'waiting');
        }
        setTooltipMaxStatus(entry.card, '', '');
      }
    }

    const archiveStats = getDeepTimeArchiveStats(state);
    archiveDepthPill.textContent = `Archive Depth: ${integerFormatter.format(archiveStats.totalDepth)}`;
    const globalPct = Math.round(archiveStats.globalProductionBonus * 100);
    const craftPct = Math.round(archiveStats.craftBonus * 100);
    const storagePct = Math.round(archiveStats.globalStorageBonus * 100);
    archiveBonusPill.textContent = `+${integerFormatter.format(globalPct)}% Global · +${integerFormatter.format(craftPct)}% Craft · +${integerFormatter.format(storagePct)}% Storage`;

    for (const card of archiveCards.values()) {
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

    lastTabStatus = {
      unlocked: unlocked || anyBuildingUnlocked || anyLeapUnlocked,
      hasActionable: anyActionable,
    };
  }

  function syncVisibility(filterEnabled) {
    const needsEffectRefresh =
      latestBuildingContext !== null && lastFormattedBuildingFilter !== filterEnabled;

    const infraVis = syncBuildingCardVisibility(
      infraCards,
      infraGroup,
      filterEnabled,
      latestBuildingContext,
      needsEffectRefresh,
    );

    let visibleLeaps = 0;
    for (const entry of leapCards.values()) {
      const isHidden = filterEnabled && Boolean(entry.hideWhenFiltered);
      entry.card.hidden = isHidden;
      if (!isHidden) visibleLeaps += 1;
    }
    leapsGroup.hidden = filterEnabled && visibleLeaps === 0;

    const archiveVis = syncBuildingCardVisibility(
      archiveCards,
      archiveGroup,
      filterEnabled,
      latestBuildingContext,
      needsEffectRefresh,
    );

    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }

    return infraVis || !leapsGroup.hidden || archiveVis;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
