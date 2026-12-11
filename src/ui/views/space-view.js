import { BUILDINGS, SPACE_MISSIONS, SPACE_ZONES } from '../../engine/definitions.js';
import { SPACE_BUILDING_IDS } from '../../engine/registries.js';
import {
  canLaunchSpaceMission,
  getCostProgress,
  getGlobalStorageMultiplier,
  getLaunchCostReduction,
  getSpaceMissionCost,
  getTimeToAfford,
  isSpaceMissionCompleted,
  isSpaceMissionUnlocked,
  isSpaceUnlocked,
} from '../../engine/simulation.js';
import { createActionCard, updateActionCard } from '../action-card.js';
import { createBuildingCard, syncBuildingCardVisibility, updateBuildingCard } from '../building-card.js';
import { el, formatResourceList, integerFormatter, setTutorialTarget } from '../dom.js';

/**
 * Create the Spacefaring & Off-World Colonies domain view (Space Missions & Celestial Zones).
 */
export function createSpaceView({
  createCollapsibleHeader,
  registerCollapsibleSection,
  onLaunchSpaceMission,
  onToggleAutoSpaceMission,
  onBuyBuilding,
  onToggleAutoBuy,
  onSetBuildingActive,
  onToggleAutoActiveBuilding,
}) {
  const root = el('div', 'domain-view space-view');

  // Space Missions section
  const missionsGroup = el('div', 'control-group');
  setTutorialTarget(missionsGroup, 'section:spaceMissions');
  const { heading: missionsHeading, button: missionsCollapseBtn } = createCollapsibleHeader({
    id: 'spaceMissions',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Space Missions',
    toggleClass: 'section-collapse-toggle',
    iconId: 'nav:space',
  });
  const missionsBody = el('div', 'section-body');

  const spaceSummary = el('div', 'space-summary');
  setTutorialTarget(spaceSummary, 'ui:spaceSummary');
  const spaceStatsEl = el('span', 'space-stats', 'Missions: 0 / 4 · Launch discount: −0%');
  const cryoStoragePill = el('span', 'status-pill space-storage-pill', '');
  cryoStoragePill.hidden = true;
  spaceSummary.append(spaceStatsEl, cryoStoragePill);

  const missionList = el('div', 'space-mission-list');
  const missionCards = new Map();

  for (const def of Object.values(SPACE_MISSIONS)) {
    const card = createActionCard({
      def,
      cardClass: 'space-mission-card',
      tutorialPrefix: 'spaceMission',
      iconId: 'nav:space',
      effectText: def.effectLabel,
      costText: `Cost: ${formatResourceList(def.cost)}`,
      autoAriaLabel: `Auto-launch ${def.name}`,
      statusBadgeText: 'Completed',
      completedStatusText: 'Completed',
      completedClass: 'is-completed',
      onAction: onLaunchSpaceMission,
      onToggleAuto: onToggleAutoSpaceMission,
    });
    missionList.append(card.card);
    missionCards.set(def.id, card);
  }

  missionsBody.append(spaceSummary, missionList);
  missionsGroup.append(missionsHeading, missionsBody);
  registerCollapsibleSection({
    id: 'spaceMissions',
    root: missionsGroup,
    button: missionsCollapseBtn,
    body: missionsBody,
    tabId: 'space',
  });
  root.append(missionsGroup);

  // Per-Zone Space Buildings sections
  const zoneSections = [];
  for (const zone of SPACE_ZONES) {
    const group = el('div', 'control-group');
    setTutorialTarget(group, `section:${zone.sectionId}`);
    const { heading, button } = createCollapsibleHeader({
      id: zone.sectionId,
      headingTag: 'h3',
      headingClass: 'section-heading',
      titleClass: 'section-subtitle',
      titleText: zone.name,
      toggleClass: 'section-collapse-toggle',
    });
    const body = el('div', 'section-body');
    const list = el('div', 'building-list');
    const cards = new Map();

    for (const buildingId of SPACE_BUILDING_IDS) {
      const def = BUILDINGS[buildingId];
      if (def.zone !== zone.id) continue;
      const card = createBuildingCard({
        def,
        onBuyBuilding,
        onToggleAutoBuy,
        onSetBuildingActive,
        onToggleAutoActiveBuilding,
      });
      list.append(card.card);
      cards.set(def.id, card);
    }

    body.append(list);
    group.append(heading, body);
    registerCollapsibleSection({
      id: zone.sectionId,
      root: group,
      button,
      body,
      tabId: 'space',
    });
    root.append(group);
    zoneSections.push({ zone, group, cards });
  }

  let lastTabStatus = { unlocked: false, hasActionable: false };
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;

  function update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled }) {
    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;

    const totalMissions = missionCards.size;
    let completedCount = 0;
    let anyMissionUnlocked = false;
    let anyActionable = false;

    for (const [missionId, card] of missionCards.entries()) {
      const completed = isSpaceMissionCompleted(state, missionId);
      const unlocked = isSpaceMissionUnlocked(state, missionId);
      if (completed) completedCount += 1;
      if (unlocked || completed) anyMissionUnlocked = true;
      const launchable = canLaunchSpaceMission(state, missionId);
      if (launchable) anyActionable = true;
      const autoEnabled = Boolean(autoplay?.spaceMissions?.[missionId]);
      const missionCost = getSpaceMissionCost(state, missionId);
      const costText = `Cost: ${formatResourceList(missionCost)}`;
      if (card.card.dataset.tooltipCost !== costText) {
        card.card.dataset.tooltipCost = costText;
      }
      const afford = !completed && unlocked ? getTimeToAfford(state, missionCost, frameDerived) : null;
      const progress = !completed && unlocked ? getCostProgress(state, missionCost) : 0;

      updateActionCard(card, {
        unlocked,
        completed,
        actionable: launchable,
        hasRoom: true,
        afford,
        progress,
        speed,
        autoEnabled,
      });
    }

    const spaceUnlocked = isSpaceUnlocked(state);
    const launchDiscountPct = Math.round(getLaunchCostReduction(state) * 100);
    spaceSummary.classList.toggle('is-locked', !spaceUnlocked);
    spaceStatsEl.textContent = `Missions: ${integerFormatter.format(completedCount)} / ${integerFormatter.format(totalMissions)} · Launch discount: −${integerFormatter.format(launchDiscountPct)}%`;

    const globalStorageMult = getGlobalStorageMultiplier(state);
    const cryoPct = Math.round((globalStorageMult - 1) * 100);
    if (cryoPct > 0) {
      cryoStoragePill.textContent = `Cryo storage: +${integerFormatter.format(cryoPct)}%`;
      cryoStoragePill.hidden = false;
    } else {
      cryoStoragePill.hidden = true;
    }

    let anyBuildingUnlocked = false;
    for (const section of zoneSections) {
      for (const card of section.cards.values()) {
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
    }

    lastTabStatus = {
      unlocked: spaceUnlocked || anyMissionUnlocked || anyBuildingUnlocked,
      hasActionable: anyActionable,
    };
  }

  function syncVisibility(filterEnabled) {
    const needsEffectRefresh =
      latestBuildingContext !== null && lastFormattedBuildingFilter !== filterEnabled;

    let visibleMissions = 0;
    for (const card of missionCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleMissions += 1;
      }
    }
    missionsGroup.hidden = filterEnabled && visibleMissions === 0;

    let anyVisible = !missionsGroup.hidden;
    for (const section of zoneSections) {
      const zoneVis = syncBuildingCardVisibility(
        section.cards,
        section.group,
        filterEnabled,
        latestBuildingContext,
        needsEffectRefresh,
      );
      if (zoneVis) anyVisible = true;
    }

    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }

    return anyVisible;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
