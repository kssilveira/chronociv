import {
  BASE_MORALE,
  BUILDINGS,
  DAYS_PER_YEAR,
  EXPEDITIONS,
  JOBS,
  OVERPOPULATION_FREE_SETTLERS,
  OVERPOPULATION_MORALE_PENALTY_PER_SETTLER,
  RECIPES,
  RESOURCES,
  SETTLER_FOOD_UPKEEP_PER_SECOND,
  TECHNOLOGIES,
  UPGRADES,
} from '../engine/definitions.js';
import {
  canAfford,
  canBuyUpgrade,
  canResearchTech,
  getActiveLuxuries,
  getAutoplaySummary,
  getBuildingCost,
  getBuildingMaxProgress,
  getBuildingMoraleBonus,
  getCostProgress,
  getCraftMultiplier,
  getExpeditionYields,
  getFoodUpkeepReduction,
  getGameClock,
  getIdleSettlers,
  getJobMultipliers,
  getLuxuryUpkeepReduction,
  getMorale,
  getMoralePenaltyReduction,
  getOverpopulationMoralePenalty,
  getPopulation,
  getRecipeInputs,
  getRecipeOutputs,
  getResourceCapBonusDetails,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSettlerFoodUpkeepPerSecond,
  getSettlementEra,
  getTimeToAfford,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
  getTimeToMaxBuilding,
  hasBuildingOutputRoom,
  hasExpeditionOutputRoom,
  hasRecipeOutputRoom,
  isBuildingUnlocked,
  isExpeditionUnlocked,
  isJobUnlocked,
  isRecipeUnlocked,
  isTechResearched,
  isTechUnlocked,
  isUpgradePurchased,
  isUpgradeUnlocked,
} from '../engine/simulation.js';
import {
  DEFAULT_TIMELINE_SPEED,
  MAX_TIMELINE_NAME_LENGTH,
  TIMELINE_SPEED_OPTIONS,
  sanitizeTimelineName,
} from '../runtime/manager.js';
import {
  COLLAPSIBLE_SECTION_IDS,
  CRAFT_QUANTITY_OPTIONS,
  DEFAULT_COMPACT_MODE,
  DEFAULT_CRAFT_QUANTITY,
  DEFAULT_JOB_QUANTITY,
  JOB_QUANTITY_OPTIONS,
  sanitizeCollapsedSections,
  sanitizeCollapsedSectionsByTimeline,
  sanitizeCompactMode,
  sanitizeCraftQuantity,
  sanitizeHideLockedOrMaxByTimeline,
  sanitizeJobQuantity,
} from '../runtime/storage.js';
import { createActionCard, updateActionCard } from './action-card.js';
import { createActivityPanel } from './activity-panel.js';
import {
  createAutoToggle,
  decimalFormatter,
  el,
  formatAmount,
  formatBuildingEffect,
  formatRate,
  formatRateMap,
  formatRequirementText,
  formatResourceList,
  integerFormatter,
  isResourceVisible,
  preciseAmountFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  twoDecimalFormatter,
  upkeepFormatter,
} from './dom.js';
import { formatCompact, formatDuration, formatElapsed, formatGameDate } from './format.js';
import { createOfflineBanner } from './offline-banner.js';
import { createTooltipController } from './tooltip.js';

const JOB_QUANTITY_ALL_DELTA = Number.MAX_SAFE_INTEGER;

const CAP_BONUS_RESOURCES = Object.values(RESOURCES).filter(
  (def) => def.capBonus || (def.scienceCapBonusPerUnit ?? 0) > 0,
);

/**
 * Mount the ChronoCiv UI once into `root` and return an `update(snapshot)` handle
 * that mutates existing DOM nodes in place.
 */
export function mountUI(
  root,
  {
    initialHideLockedOrMaxByTimeline = {},
    initialCollapsedSectionsByTimeline = {},
    initialJobQuantity = DEFAULT_JOB_QUANTITY,
    initialCraftQuantity = DEFAULT_CRAFT_QUANTITY,
    initialCompactMode = DEFAULT_COMPACT_MODE,
    onBuyBuilding,
    onToggleAutoBuy,
    onSetBuildingActive,
    onToggleAutoActiveBuilding,
    onCraftRecipe,
    onToggleAutoRecipe,
    onChangeCraftQuantity,
    onAssignJob,
    onToggleAutoJob,
    onChangeJobQuantity,
    onResearchTech,
    onToggleAutoTech,
    onBuyUpgrade,
    onToggleAutoUpgrade,
    onLaunchExpedition,
    onToggleAutoExpedition,
    onToggleAllAuto,
    onToggleHideLockedOrMax,
    onSetCollapsedSections,
    onToggleCompactMode,
    onNewTimeline,
    onSelectTimeline,
    onDeleteTimeline,
    onRenameTimeline,
    onSetTimelineSpeed,
  },
) {
  const hideLockedOrMaxByTimeline = sanitizeHideLockedOrMaxByTimeline(
    initialHideLockedOrMaxByTimeline,
  );
  const collapsedSectionsByTimeline = sanitizeCollapsedSectionsByTimeline(
    initialCollapsedSectionsByTimeline,
  );
  const collapsibleSections = new Map();
  let activeTimelineId = null;
  let activeTimelineName = 'Timeline 1';
  let renamingTimelineId = null;
  let renamingOriginalName = '';
  let pendingRenameTimelineId = null;
  let jobQuantity = sanitizeJobQuantity(initialJobQuantity);
  let craftQuantity = sanitizeCraftQuantity(initialCraftQuantity);
  let compactMode = sanitizeCompactMode(initialCompactMode);
  let latestBuildingContext = null;
  let lastFormattedBuildingFilter = null;

  function isHideLockedOrMaxEnabled(timelineId = activeTimelineId) {
    if (!timelineId) return true;
    return hideLockedOrMaxByTimeline[timelineId] !== false;
  }

  function isSectionCollapsed(sectionId, timelineId = activeTimelineId) {
    return Boolean(timelineId && collapsedSectionsByTimeline[timelineId]?.[sectionId]);
  }

  function areAllVisibleSectionsCollapsed() {
    const visible = [];
    for (const section of collapsibleSections.values()) {
      if (!section.root.hidden && (!section.parentId || !isSectionCollapsed(section.parentId))) {
        visible.push(section);
      }
    }
    return visible.length > 0 && visible.every((section) => isSectionCollapsed(section.id));
  }

  function syncCollapseUI() {
    for (const section of collapsibleSections.values()) {
      const collapsed = isSectionCollapsed(section.id);
      section.root.classList.toggle('is-collapsed', collapsed);
      section.body.hidden = collapsed;
      section.button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }

    const allCollapsed = areAllVisibleSectionsCollapsed();
    collapseAllBtn.textContent = allCollapsed ? 'Expand all' : 'Collapse all';
    collapseAllBtn.setAttribute('aria-pressed', allCollapsed ? 'true' : 'false');
    collapseAllBtn.setAttribute(
      'aria-label',
      allCollapsed ? 'Expand all sections' : 'Collapse all sections',
    );
    collapseAllBtn.classList.toggle('is-collapsed', allCollapsed);
    collapseAllBtn.dataset.tooltip = allCollapsed
      ? 'Expand all sections in this timeline'
      : 'Collapse all sections in this timeline';
  }

  function setTimelineCollapsedSections(nextCollapsed, timelineId = activeTimelineId) {
    if (!timelineId) return;
    const sanitized = sanitizeCollapsedSections(nextCollapsed);
    if (Object.keys(sanitized).length > 0) {
      collapsedSectionsByTimeline[timelineId] = sanitized;
    } else {
      delete collapsedSectionsByTimeline[timelineId];
    }
    syncCollapseUI();
    tooltip.sync();
    onSetCollapsedSections?.(timelineId, { ...sanitized });
  }

  function toggleSectionCollapse(sectionId) {
    if (!activeTimelineId) return;
    const next = { ...(collapsedSectionsByTimeline[activeTimelineId] ?? {}) };
    if (next[sectionId]) {
      delete next[sectionId];
    } else {
      next[sectionId] = true;
    }
    setTimelineCollapsedSections(next);
  }

  function createCollapsibleHeader({
    id,
    headingTag,
    headingClass,
    headingId,
    titleClass,
    titleText,
    toggleClass = '',
  }) {
    const heading = el(headingTag, headingClass);
    if (headingId) {
      heading.id = headingId;
    }

    const buttonClass = toggleClass ? `collapse-toggle ${toggleClass}` : 'collapse-toggle';
    const button = el('button', buttonClass);
    button.type = 'button';
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', `section-body-${id}`);

    const chevron = el('span', 'collapse-chevron', '▾');
    chevron.setAttribute('aria-hidden', 'true');
    const titleEl = el('span', titleClass, titleText);

    button.append(chevron, titleEl);
    button.addEventListener('click', () => {
      toggleSectionCollapse(id);
    });

    heading.append(button);
    return { heading, button, titleEl };
  }

  function registerCollapsibleSection({ id, root: sectionRoot, button, body, parentId = null }) {
    sectionRoot.dataset.sectionId = id;
    body.id = `section-body-${id}`;
    body.classList.add('collapsible-body');
    collapsibleSections.set(id, { id, root: sectionRoot, button, body, parentId });
  }

  const shell = el('div', 'app-shell');

  // Header
  const header = el('header', 'top-bar');
  const titleGroup = el('div', 'title-group');
  const title = el('h1', 'brand-title', 'ChronoCiv');
  const eraBadge = el('span', 'era-badge', 'Era I · Dawn Camp');
  titleGroup.append(title, eraBadge);

  const topBarActions = el('div', 'top-bar-actions');
  const compactToggleBtn = el('button', 'compact-toggle-btn', 'Compact');
  compactToggleBtn.type = 'button';

  function syncCompactModeUI() {
    shell.classList.toggle('is-compact', compactMode);
    compactToggleBtn.classList.toggle('is-active', compactMode);
    compactToggleBtn.setAttribute('aria-pressed', compactMode ? 'true' : 'false');
    compactToggleBtn.setAttribute(
      'aria-label',
      compactMode ? 'Disable compact view' : 'Enable compact view',
    );
    compactToggleBtn.dataset.tooltip = compactMode
      ? 'Switch back to comfortable spacing'
      : 'Reduce spacing to fit more on screen';
  }

  compactToggleBtn.addEventListener('click', () => {
    compactMode = !compactMode;
    syncCompactModeUI();
    onToggleCompactMode?.(compactMode);
  });
  syncCompactModeUI();

  const collapseAllBtn = el('button', 'collapse-all-btn', 'Collapse all');
  collapseAllBtn.type = 'button';
  collapseAllBtn.setAttribute('aria-pressed', 'false');
  collapseAllBtn.setAttribute('aria-label', 'Collapse all sections');
  collapseAllBtn.dataset.tooltip = 'Collapse all sections in this timeline';
  collapseAllBtn.addEventListener('click', () => {
    if (!activeTimelineId) return;
    if (areAllVisibleSectionsCollapsed()) {
      setTimelineCollapsedSections({});
    } else {
      const allCollapsedMap = {};
      for (const id of COLLAPSIBLE_SECTION_IDS) {
        allCollapsedMap[id] = true;
      }
      setTimelineCollapsedSections(allCollapsedMap);
    }
  });

  const newTimelineBtn = el('button', 'new-timeline-btn', '+ New Parallel Game');
  newTimelineBtn.type = 'button';
  newTimelineBtn.addEventListener('click', () => {
    onNewTimeline?.();
  });

  topBarActions.append(compactToggleBtn, collapseAllBtn, newTimelineBtn);
  header.append(titleGroup, topBarActions);

  // Multi-tab conflict notice banner (hidden by default)
  const tabConflictBanner = el('section', 'tab-conflict-banner');
  tabConflictBanner.setAttribute('role', 'alert');
  tabConflictBanner.hidden = true;
  const tabConflictText = el(
    'span',
    'tab-conflict-text',
    'Another tab took over ChronoCiv. Auto-saving is paused in this tab to avoid overwriting newer progress.',
  );
  const tabConflictActions = el('div', 'tab-conflict-actions');
  const tabConflictTakeOverBtn = el('button', 'tab-conflict-btn is-primary', 'Use this tab');
  tabConflictTakeOverBtn.type = 'button';
  const tabConflictReloadBtn = el('button', 'tab-conflict-btn', 'Reload');
  tabConflictReloadBtn.type = 'button';
  let tabConflictHandlers = {};
  tabConflictTakeOverBtn.addEventListener('click', () => {
    tabConflictHandlers.onTakeOver?.();
  });
  tabConflictReloadBtn.addEventListener('click', () => {
    tabConflictHandlers.onReload?.();
  });
  tabConflictActions.append(tabConflictTakeOverBtn, tabConflictReloadBtn);
  tabConflictBanner.append(tabConflictText, tabConflictActions);

  function showTabConflictNotice(handlers = {}) {
    tabConflictHandlers = handlers;
    tabConflictBanner.hidden = false;
  }

  function hideTabConflictNotice() {
    tabConflictBanner.hidden = true;
  }

  // Offline progress summary banner
  const offlineBannerApi = createOfflineBanner();

  // Parallel timelines switcher bar
  const timelineSection = el('section', 'timeline-section');
  timelineSection.setAttribute('aria-labelledby', 'timelines-heading');
  const { heading: timelinesHeading, button: timelinesCollapseBtn } = createCollapsibleHeader({
    id: 'timelines',
    headingTag: 'h2',
    headingClass: 'bar-heading',
    headingId: 'timelines-heading',
    titleClass: 'panel-title',
    titleText: 'Timelines',
    toggleClass: 'bar-collapse-toggle',
  });
  const timelineBody = el('div', 'timeline-section-body');
  const timelineBar = el('nav', 'timeline-bar');
  timelineBar.setAttribute('aria-label', 'Parallel timelines');
  timelineBody.append(timelineBar);
  timelineSection.append(timelinesHeading, timelineBody);
  registerCollapsibleSection({
    id: 'timelines',
    root: timelineSection,
    button: timelinesCollapseBtn,
    body: timelineBody,
  });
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
    if (event.key === 'Escape') {
      if (pendingDeleteId !== null) {
        setPendingDelete(null);
      }
      if (offlineBannerApi.isOpen()) {
        offlineBannerApi.hideOfflineSummary();
      }
    }
  });

  function createTimelineTab(timeline) {
    const rootEl = el('div', 'timeline-tab');

    const selectBtn = el('button', 'timeline-tab-select');
    selectBtn.type = 'button';

    const tabHeader = el('div', 'timeline-tab-header');
    const nameEl = el('span', 'timeline-tab-name', timeline.name);
    const badgesEl = el('div', 'timeline-tab-badges');
    const deficitBadge = el('span', 'timeline-tab-deficit', 'Deficit');
    deficitBadge.hidden = true;
    const speedBadge = el('span', 'timeline-tab-speed', '1×');
    speedBadge.hidden = true;
    const autoBadge = el('span', 'timeline-tab-auto', 'Auto');
    autoBadge.hidden = true;
    badgesEl.append(deficitBadge, speedBadge, autoBadge);
    tabHeader.append(nameEl, badgesEl);

    const metaEl = el('div', 'timeline-tab-meta');
    const clockEl = el('div', 'timeline-tab-clock', 'Y1 · Spr 1 · 0s');
    selectBtn.append(tabHeader, metaEl, clockEl);

    selectBtn.addEventListener('click', () => {
      if (pendingDeleteId !== null) {
        setPendingDelete(null);
      }
      pendingRenameTimelineId = null;
      onSelectTimeline?.(timeline.id);
    });

    selectBtn.addEventListener('dblclick', () => {
      if (timeline.id === activeTimelineId) {
        startRename(timeline.id, tab.name);
      } else {
        pendingRenameTimelineId = timeline.id;
        onSelectTimeline?.(timeline.id);
      }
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

    const tab = {
      root: rootEl,
      selectBtn,
      deleteBtn,
      nameEl,
      deficitBadge,
      speedBadge,
      autoBadge,
      metaEl,
      clockEl,
      name: timeline.name,
    };
    return tab;
  }

  // Per-timeline speed and bulk autoplay controls bar
  const timelineControls = el('section', 'timeline-controls');
  timelineControls.setAttribute('aria-label', 'Timeline controls');
  const timelineControlsTitle = el('div', 'timeline-controls-title');
  const timelineControlsToggle = el('button', 'collapse-toggle timeline-controls-toggle');
  timelineControlsToggle.type = 'button';
  timelineControlsToggle.setAttribute('aria-expanded', 'true');
  timelineControlsToggle.setAttribute('aria-controls', 'section-body-timelineControls');
  const timelineControlsChevron = el('span', 'collapse-chevron', '▾');
  timelineControlsChevron.setAttribute('aria-hidden', 'true');
  const activeTimelineLabel = el('span', 'timeline-controls-name', 'Timeline 1');
  timelineControlsToggle.append(timelineControlsChevron, activeTimelineLabel);
  timelineControlsToggle.addEventListener('click', () => {
    toggleSectionCollapse('timelineControls');
  });

  const timelineRenameBtn = el('button', 'timeline-rename-btn', '✎');
  timelineRenameBtn.type = 'button';
  timelineRenameBtn.setAttribute('aria-label', 'Rename Timeline 1');
  timelineRenameBtn.dataset.tooltip = 'Rename timeline';

  const timelineRenameInput = document.createElement('input');
  timelineRenameInput.type = 'text';
  timelineRenameInput.className = 'timeline-rename-input';
  timelineRenameInput.value = '';
  timelineRenameInput.maxLength = MAX_TIMELINE_NAME_LENGTH;
  timelineRenameInput.setAttribute('maxlength', String(MAX_TIMELINE_NAME_LENGTH));
  timelineRenameInput.setAttribute('aria-label', 'Timeline name');
  timelineRenameInput.hidden = true;

  function startRename(timelineId, currentName) {
    if (!timelineId) {
      return;
    }
    pendingRenameTimelineId = null;
    renamingTimelineId = timelineId;
    renamingOriginalName = currentName ?? activeTimelineName;
    timelineRenameInput.value = renamingOriginalName;
    timelineControlsToggle.hidden = true;
    timelineRenameBtn.hidden = true;
    timelineRenameInput.hidden = false;
    timelineControls.classList.add('is-renaming');
    tooltip.hide();
    timelineRenameInput.focus?.();
    timelineRenameInput.select?.();
  }

  function stopRename({ commit = false, restoreFocus = false } = {}) {
    if (renamingTimelineId === null) {
      return;
    }
    const targetId = renamingTimelineId;
    const originalName = renamingOriginalName;
    renamingTimelineId = null;
    renamingOriginalName = '';

    timelineRenameInput.hidden = true;
    timelineControlsToggle.hidden = false;
    timelineRenameBtn.hidden = false;
    timelineControls.classList.remove('is-renaming');

    if (commit) {
      const sanitized = sanitizeTimelineName(timelineRenameInput.value);
      if (sanitized && sanitized !== originalName) {
        if (targetId === activeTimelineId) {
          activeTimelineName = sanitized;
          activeTimelineLabel.textContent = sanitized;
          timelineRenameBtn.setAttribute('aria-label', `Rename ${sanitized}`);
        }
        onRenameTimeline?.(targetId, sanitized);
      }
    }

    if (restoreFocus) {
      timelineRenameBtn.focus?.();
    }
  }

  timelineRenameBtn.addEventListener('click', () => {
    startRename(activeTimelineId, activeTimelineName);
  });

  timelineRenameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      stopRename({ commit: true, restoreFocus: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      stopRename({ commit: false, restoreFocus: true });
    }
  });

  timelineRenameInput.addEventListener('blur', () => {
    stopRename({ commit: true, restoreFocus: false });
  });

  const timelineClock = el('span', 'timeline-clock');
  timelineClock.tabIndex = 0;
  timelineClock.dataset.tooltip =
    'In-game calendar and elapsed simulation time for this timeline.';
  const timelineClockDate = el('span', 'timeline-clock-date', 'Y1 · Spr 1');
  const timelineClockSep = el('span', 'timeline-clock-sep', '·');
  timelineClockSep.setAttribute('aria-hidden', 'true');
  const timelineClockElapsed = el('span', 'timeline-clock-elapsed', '0s');
  timelineClock.append(timelineClockDate, timelineClockSep, timelineClockElapsed);

  timelineControlsTitle.append(
    timelineControlsToggle,
    timelineRenameBtn,
    timelineRenameInput,
    timelineClock,
  );

  const timelineControlsActions = el('div', 'timeline-controls-actions');
  registerCollapsibleSection({
    id: 'timelineControls',
    root: timelineControls,
    button: timelineControlsToggle,
    body: timelineControlsActions,
  });

  const allAutoToggle = el('label', 'section-toggle global-auto-toggle');
  allAutoToggle.dataset.tooltip = 'Enable or disable all automation for this timeline';
  setTooltipStatus(allAutoToggle, '0/0 enabled · Click to enable all', 'muted');
  const allAutoLabel = el('span', 'section-toggle-label', 'Auto all');
  const allAutoCheckbox = document.createElement('input');
  allAutoCheckbox.type = 'checkbox';
  allAutoCheckbox.className = 'auto-buy-checkbox';
  allAutoCheckbox.setAttribute('aria-label', 'Auto all');
  const allAutoSwitch = el('span', 'toggle-switch');
  allAutoSwitch.setAttribute('aria-hidden', 'true');
  allAutoCheckbox.addEventListener('change', () => {
    onToggleAllAuto?.(allAutoCheckbox.checked);
  });
  allAutoToggle.append(allAutoLabel, allAutoCheckbox, allAutoSwitch);

  const hideLockedOrMaxToggle = el('label', 'section-toggle hide-locked-max-toggle');
  hideLockedOrMaxToggle.dataset.tooltip =
    'Hide locked, researched, maxed, and full resources/items in this timeline';
  setTooltipStatus(hideLockedOrMaxToggle, 'Hiding locked and maxed items', 'ready');
  hideLockedOrMaxToggle.classList.add('is-active');
  const hideLockedOrMaxLabel = el('span', 'section-toggle-label', 'Hide locked/max');
  const hideLockedOrMaxCheckbox = document.createElement('input');
  hideLockedOrMaxCheckbox.type = 'checkbox';
  hideLockedOrMaxCheckbox.className = 'auto-buy-checkbox';
  hideLockedOrMaxCheckbox.checked = true;
  hideLockedOrMaxCheckbox.setAttribute('aria-label', 'Hide locked/max');
  const hideLockedOrMaxSwitch = el('span', 'toggle-switch');
  hideLockedOrMaxSwitch.setAttribute('aria-hidden', 'true');
  hideLockedOrMaxToggle.append(
    hideLockedOrMaxLabel,
    hideLockedOrMaxCheckbox,
    hideLockedOrMaxSwitch,
  );

  function syncHideLockedOrMaxToggleUI() {
    const enabled = isHideLockedOrMaxEnabled();
    hideLockedOrMaxCheckbox.checked = enabled;
    hideLockedOrMaxToggle.classList.toggle('is-active', enabled);
    if (enabled) {
      setTooltipStatus(hideLockedOrMaxToggle, 'Hiding locked and maxed items', 'ready');
    } else {
      setTooltipStatus(hideLockedOrMaxToggle, 'Showing all items', 'muted');
    }
  }

  hideLockedOrMaxCheckbox.addEventListener('change', () => {
    if (!activeTimelineId) {
      hideLockedOrMaxCheckbox.checked = true;
      return;
    }
    const enabled = hideLockedOrMaxCheckbox.checked;
    if (enabled) {
      delete hideLockedOrMaxByTimeline[activeTimelineId];
    } else {
      hideLockedOrMaxByTimeline[activeTimelineId] = false;
    }
    syncHideLockedOrMaxToggleUI();
    syncVisibility();
    onToggleHideLockedOrMax?.(activeTimelineId, enabled);
  });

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
  timelineControlsActions.append(allAutoToggle, hideLockedOrMaxToggle, speedControl);
  timelineControls.append(timelineControlsTitle, timelineControlsActions);

  // Main two-column grid
  const main = el('main', 'workspace');

  // Resources panel (stockpile + crafting + research + upgrades)
  const resourcesPanel = el('section', 'panel resources-panel');
  resourcesPanel.setAttribute('aria-labelledby', 'resources-heading');
  const { heading: resourcesHeading, button: resourcesPanelCollapseBtn } = createCollapsibleHeader({
    id: 'resourcesPanel',
    headingTag: 'h2',
    headingClass: 'panel-heading',
    headingId: 'resources-heading',
    titleClass: 'panel-title',
    titleText: 'Resources',
    toggleClass: 'panel-collapse-toggle',
  });
  const resourcesPanelBody = el('div', 'panel-body');
  registerCollapsibleSection({
    id: 'resourcesPanel',
    root: resourcesPanel,
    button: resourcesPanelCollapseBtn,
    body: resourcesPanelBody,
  });

  // Stockpile subsection
  const resourcesGroup = el('div', 'control-group');
  const { heading: resourcesSubHeading, button: resourcesCollapseBtn } = createCollapsibleHeader({
    id: 'resources',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Stockpile',
    toggleClass: 'section-collapse-toggle',
  });
  const resourcesBody = el('div', 'section-body');
  const resourceList = el('div', 'resource-list');
  const resourceCards = new Map();

  for (const def of Object.values(RESOURCES)) {
    const isUncappedDef = def.baseCap === null || def.baseCap === undefined;
    const card = el('div', 'resource-card');
    const row = el('div', 'resource-header');
    const nameGroup = el('div', 'resource-name-group');
    const nameEl = el('span', 'resource-name', def.name);
    const deficitBadge = el('span', 'status-pill status-deficit', 'Deficit');
    deficitBadge.hidden = true;
    nameGroup.append(nameEl, deficitBadge);

    const statsEl = el('div', 'resource-stats');
    const initialCapLabel = isUncappedDef ? '0' : `0 / ${integerFormatter.format(def.baseCap)}`;
    const amountEl = el('span', 'resource-amount', initialCapLabel);
    const rateEl = el('span', 'resource-rate', '+0.0/s');
    statsEl.append(amountEl, rateEl);

    row.append(nameGroup, statsEl);

    const progressTrack = el('div', 'progress-track');
    progressTrack.setAttribute('role', 'progressbar');
    progressTrack.setAttribute('aria-label', `${def.name} storage`);
    progressTrack.setAttribute('aria-valuemin', '0');
    progressTrack.setAttribute('aria-valuemax', String(isUncappedDef ? 0 : def.baseCap));
    progressTrack.setAttribute('aria-valuenow', '0');
    progressTrack.hidden = isUncappedDef;

    const progressFill = el('div', 'progress-fill');
    progressTrack.append(progressFill);

    card.dataset.tooltip = def.description;
    if (def.luxury === true) {
      const luxuryBonusPct = Math.round((def.moraleBonus ?? 0) * 100);
      card.dataset.tooltipEffect = `+${integerFormatter.format(luxuryBonusPct)}% Morale while in stock`;
    }
    setTooltipStatus(card, isUncappedDef ? 'Uncapped' : 'Full in —', 'muted');
    card.tabIndex = 0;

    card.append(row, progressTrack);
    resourceList.append(card);

    resourceCards.set(def.id, {
      def,
      card,
      deficitBadge,
      amountEl,
      rateEl,
      progressTrack,
      progressFill,
      hideWhenFiltered: false,
    });
  }

  resourcesBody.append(resourceList);
  resourcesGroup.append(resourcesSubHeading, resourcesBody);
  registerCollapsibleSection({
    id: 'resources',
    root: resourcesGroup,
    button: resourcesCollapseBtn,
    body: resourcesBody,
    parentId: 'resourcesPanel',
  });

  // Crafting subsection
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
    return craftQuantity === 'all' ? JOB_QUANTITY_ALL_DELTA : craftQuantity;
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
    parentId: 'resourcesPanel',
  });

  // Research subsection
  const researchGroup = el('div', 'control-group');
  const { heading: researchHeading, button: researchCollapseBtn } = createCollapsibleHeader({
    id: 'research',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Research',
    toggleClass: 'section-collapse-toggle',
  });
  const researchBody = el('div', 'section-body');

  const techList = el('div', 'tech-list');
  const techCards = new Map();

  for (const def of Object.values(TECHNOLOGIES)) {
    const card = createActionCard({
      def,
      cardClass: 'tech-card',
      effectText: def.effectLabel,
      costText: `Cost: ${formatResourceList(def.cost)}`,
      autoAriaLabel: `Auto-research ${def.name}`,
      statusBadgeText: 'Researched',
      completedClass: 'is-researched',
      onAction: onResearchTech,
      onToggleAuto: onToggleAutoTech,
    });
    techList.append(card.card);
    techCards.set(def.id, card);
  }

  researchBody.append(techList);
  researchGroup.append(researchHeading, researchBody);
  registerCollapsibleSection({
    id: 'research',
    root: researchGroup,
    button: researchCollapseBtn,
    body: researchBody,
    parentId: 'resourcesPanel',
  });

  // Upgrades subsection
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
    parentId: 'resourcesPanel',
  });

  resourcesPanelBody.append(resourcesGroup, craftingGroup, researchGroup, upgradesGroup);
  resourcesPanel.append(resourcesHeading, resourcesPanelBody);

  // Settlement panel (structures + workforce + expeditions)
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
    });
  const settlementPanelBody = el('div', 'panel-body');
  registerCollapsibleSection({
    id: 'settlementPanel',
    root: settlementPanel,
    button: settlementPanelCollapseBtn,
    body: settlementPanelBody,
  });

  // Structures section
  const buildingGroup = el('div', 'control-group');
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

  for (const def of Object.values(BUILDINGS)) {
    const card = el('div', 'building-card');
    card.dataset.tooltip = def.description;
    card.dataset.tooltipEffect = formatBuildingEffect(def);
    card.dataset.tooltipCost = `Cost: ${formatResourceList(def.baseCost)}`;
    setTooltipStatus(card, 'Ready', 'ready');
    setTooltipMaxStatus(card, 'Max in —', 'muted');

    const button = el('button', 'action-btn building-btn');
    button.type = 'button';

    const cardHeader = el('div', 'building-header');
    const cardTitle = el('span', 'btn-title', def.name);
    const countEl = el('span', 'building-count', '0');
    cardHeader.append(cardTitle, countEl);

    button.append(cardHeader);
    button.addEventListener('click', () => {
      onBuyBuilding?.(def.id);
    });

    const mainRow = el('div', 'card-main-row');

    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      `Auto-buy ${def.name}`,
      (checked) => onToggleAutoBuy?.(def.id, checked),
    );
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
      autoActiveCheckbox = autoRunControls.checkbox;

      const handleActiveStep = (delta) => {
        if (autoActiveCheckbox.checked) {
          onToggleAutoActiveBuilding?.(def.id, false);
        }
        onSetBuildingActive?.(def.id, delta);
      };

      offBtn.addEventListener('click', () => handleActiveStep(-JOB_QUANTITY_ALL_DELTA));
      minusBtn.addEventListener('click', () => handleActiveStep(-1));
      plusBtn.addEventListener('click', () => handleActiveStep(1));
      allBtn.addEventListener('click', () => handleActiveStep(JOB_QUANTITY_ALL_DELTA));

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
    buildingList.append(card);

    buildingCards.set(def.id, {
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
    });
  }

  buildingBody.append(buildingList);
  buildingGroup.append(buildingHeading, buildingBody);
  registerCollapsibleSection({
    id: 'structures',
    root: buildingGroup,
    button: buildingCollapseBtn,
    body: buildingBody,
    parentId: 'settlementPanel',
  });

  // Workforce section
  const workforceGroup = el('div', 'control-group');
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
  const initialFoodName = RESOURCES.food?.name ?? 'Food';
  const baseMoralePct = Math.round(BASE_MORALE * 100);
  workforceStats.dataset.tooltip = `Each settler consumes ${decimalFormatter.format(SETTLER_FOOD_UPKEEP_PER_SECOND)} ${initialFoodName}/s.\nBase ${integerFormatter.format(baseMoralePct)}% morale (-${integerFormatter.format(Math.round(OVERPOPULATION_MORALE_PENALTY_PER_SETTLER * 100))}% per settler over ${integerFormatter.format(OVERPOPULATION_FREE_SETTLERS)}). Stocked luxuries raise worker output.`;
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
    card.dataset.tooltip = def.description;
    card.dataset.tooltipEffect = `${formatRateMap(def.productionPerSecond)} each`;
    setTooltipStatus(card, 'Build a Hut for settlers', 'muted');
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

    const plusBtn = el('button', 'job-step-btn', '+');
    plusBtn.type = 'button';
    plusBtn.setAttribute('aria-label', `Assign ${def.name}`);

    const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
      `Auto-assign ${def.name}`,
      (checked) => onToggleAutoJob?.(def.id, checked),
    );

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
  });

  // Expeditions section
  const expeditionGroup = el('div', 'control-group');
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
  });

  settlementPanelBody.append(buildingGroup, workforceGroup, expeditionGroup);
  settlementPanel.append(settlementHeading, settlementPanelBody);

  main.append(resourcesPanel, settlementPanel);

  // Activity Log panel
  const activityPanel = createActivityPanel({
    createCollapsibleHeader,
    registerCollapsibleSection,
  });

  shell.append(
    header,
    tabConflictBanner,
    offlineBannerApi.element,
    timelineSection,
    timelineControls,
    main,
    activityPanel.element,
  );
  const tooltip = createTooltipController(shell);
  root.replaceChildren(shell);
  syncCollapseUI();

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
  }

  function syncResourceVisibility(filterEnabled) {
    let visibleCount = 0;
    for (const card of resourceCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleCount += 1;
      }
    }
    const isEmptyFiltered = filterEnabled && visibleCount === 0;
    resourceList.hidden = isEmptyFiltered;
    resourcesGroup.hidden = isEmptyFiltered;
  }

  function syncBuildingVisibility(filterEnabled) {
    const needsEffectRefresh =
      latestBuildingContext !== null && lastFormattedBuildingFilter !== filterEnabled;
    let visibleCount = 0;
    for (const card of buildingCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleCount += 1;
      }
      if (needsEffectRefresh) {
        const effectText = formatBuildingEffect(
          card.def,
          latestBuildingContext.state,
          latestBuildingContext.rates,
          latestBuildingContext.caps,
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
    if (needsEffectRefresh) {
      lastFormattedBuildingFilter = filterEnabled;
    }
    buildingGroup.hidden = filterEnabled && visibleCount === 0;
  }

  function syncVisibility() {
    const filterEnabled = isHideLockedOrMaxEnabled();
    syncResourceVisibility(filterEnabled);
    syncCardGroupVisibility(craftingGroup, recipeCards, filterEnabled);
    syncCardGroupVisibility(researchGroup, techCards, filterEnabled);
    syncCardGroupVisibility(upgradesGroup, upgradeCards, filterEnabled);
    syncBuildingVisibility(filterEnabled);
    syncCardGroupVisibility(workforceGroup, jobCards, filterEnabled);
    syncCardGroupVisibility(expeditionGroup, expeditionCards, filterEnabled);
    syncCollapseUI();
    tooltip.sync();
  }

  function updateTimelineTabs(snapshot) {
    const timelines = snapshot.timelines ?? [];
    const activeId = snapshot.activeTimelineId;
    const canDelete = timelines.length > 1;
    const activeIds = new Set();
    const derivedByTimelineId = new Map();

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

      const hasAuto = getAutoplaySummary(timeline.autoplay).anyEnabled;
      tab.autoBadge.hidden = !hasAuto;

      const timelineCaps = getResourceCaps(timeline.state);
      const timelineMorale = getMorale(timeline.state);
      const timelineMultipliers = getResourceMultipliers(timeline.state);
      const population = getPopulation(timeline.state);
      const idleSettlers = getIdleSettlers(timeline.state);
      const timelineRates = getResourceRates(timeline.state, {
        caps: timelineCaps,
        morale: timelineMorale,
        multipliers: timelineMultipliers,
        population,
      });
      derivedByTimelineId.set(timeline.id, {
        caps: timelineCaps,
        rates: timelineRates,
        multipliers: timelineMultipliers,
        morale: timelineMorale,
        population,
        idleSettlers,
      });
      const techIds = Object.keys(TECHNOLOGIES);
      const totalTechs = techIds.length;
      const researchedTechCount = techIds.filter((techId) =>
        isTechResearched(timeline.state, techId),
      ).length;
      const timelineFood = timeline.state.resources?.food ?? 0;
      const timelineWood = timeline.state.resources?.wood ?? 0;
      const timelineScience = timeline.state.resources?.science ?? 0;
      const timelineScienceRate = timelineRates.science ?? 0;
      const plots = timeline.state.buildings?.gardenPlot ?? 0;
      const plotLabel = plots === 1 ? 'Plot' : 'Plots';

      const deficitResources = [];
      const resourceLines = [];
      for (const def of Object.values(RESOURCES)) {
        const amount = timeline.state.resources?.[def.id] ?? 0;
        const cap = timelineCaps[def.id] ?? Infinity;
        const rate = timelineRates[def.id] ?? 0;
        if (def.luxury !== true && rate < 0) {
          deficitResources.push(def);
        }
        if (!isResourceVisible(timeline.state, def, amount, cap, rate)) {
          continue;
        }
        const formattedAmount =
          (def.displayDecimals ?? 0) >= 2 && Math.abs(amount) < 1000
            ? formatAmount(amount, rate, def.displayDecimals)
            : formatCompact(amount);
        const rateSuffix = rate !== 0 ? ` (${formatRate(rate)})` : '';
        resourceLines.push(`${def.name}: ${formattedAmount}${rateSuffix}`);
      }

      const hasDeficit = deficitResources.length > 0;
      tab.deficitBadge.hidden = !hasDeficit;
      tab.root.classList.toggle('is-deficit', hasDeficit);

      let metaText;
      if (population > 0) {
        if (researchedTechCount > 0) {
          metaText = `${integerFormatter.format(population)} Pop · ${integerFormatter.format(researchedTechCount)}/${integerFormatter.format(totalTechs)} Techs`;
        } else if (timelineScience > 0 || timelineScienceRate > 0) {
          metaText = `${integerFormatter.format(population)} Pop · ${formatCompact(timelineScience)} Sci`;
        } else {
          metaText = `${integerFormatter.format(population)} Pop · ${formatCompact(timelineWood)} Wood`;
        }
      } else if (timelineWood > 0 || (timelineRates.wood ?? 0) > 0) {
        metaText = `${formatCompact(timelineFood)} Food · ${formatCompact(timelineWood)} Wood`;
      } else {
        metaText = `${formatCompact(timelineFood)} Food · ${integerFormatter.format(plots)} ${plotLabel}`;
      }

      if (tab.metaEl.textContent !== metaText) {
        tab.metaEl.textContent = metaText;
      }

      const clock = getGameClock(timeline.state);
      const clockText = `${formatGameDate(clock, { compact: true })} · ${formatElapsed(clock.elapsedSeconds)}`;
      if (tab.clockEl.textContent !== clockText) {
        tab.clockEl.textContent = clockText;
      }

      const tooltipText = resourceLines.join('\n');
      if (tab.selectBtn.dataset.tooltip !== tooltipText) {
        tab.selectBtn.dataset.tooltip = tooltipText;
      }

      let effectText;
      if (population > 0) {
        const moralePct = Math.round(timelineMorale * 100);
        const settlerLabel = population === 1 ? 'Settler' : 'Settlers';
        const idleSegment =
          idleSettlers > 0 ? ` (${integerFormatter.format(idleSettlers)} idle)` : '';
        effectText = `${integerFormatter.format(population)} ${settlerLabel}${idleSegment} · Morale ${integerFormatter.format(moralePct)}%`;
      } else {
        const plotFullLabel = plots === 1 ? 'Garden Plot' : 'Garden Plots';
        effectText = `${integerFormatter.format(plots)} ${plotFullLabel}`;
      }
      if (tab.selectBtn.dataset.tooltipEffect !== effectText) {
        tab.selectBtn.dataset.tooltipEffect = effectText;
      }

      const techStatusText = `Techs: ${integerFormatter.format(researchedTechCount)}/${integerFormatter.format(totalTechs)}`;
      const techStatusTone =
        totalTechs > 0 && researchedTechCount >= totalTechs
          ? 'ready'
          : researchedTechCount > 0
            ? 'active'
            : 'muted';
      setTooltipStatus(tab.selectBtn, techStatusText, techStatusTone);

      if (hasDeficit) {
        const deficitList = deficitResources
          .map((def) => `${def.name} (${formatRate(timelineRates[def.id] ?? 0)})`)
          .join(', ');
        setTooltipMaxStatus(tab.selectBtn, `Deficit: ${deficitList}`, 'deficit');
      } else {
        setTooltipMaxStatus(tab.selectBtn, '', '');
      }
    }

    for (const [id, tab] of timelineTabs.entries()) {
      if (!activeIds.has(id)) {
        tab.root.remove();
        timelineTabs.delete(id);
        delete hideLockedOrMaxByTimeline[id];
        delete collapsedSectionsByTimeline[id];
        activityPanel.deleteTimeline(id);
      }
    }

    return derivedByTimelineId;
  }

  function update(snapshot, events = []) {
    if (Array.isArray(events) && events.length > 0) {
      activityPanel.recordEvents(events, snapshot);
    }
    const derivedByTimelineId = updateTimelineTabs(snapshot);

    const timelines = snapshot.timelines ?? [];
    const activeTimeline =
      timelines.find((timeline) => timeline.id === snapshot.activeTimelineId) ?? timelines[0];
    if (!activeTimeline) return;

    activeTimelineId = activeTimeline.id;
    activeTimelineName = activeTimeline.name;
    if (renamingTimelineId !== null && renamingTimelineId !== activeTimeline.id) {
      stopRename({ commit: false, restoreFocus: false });
    }
    syncHideLockedOrMaxToggleUI();

    const state = activeTimeline.state;
    const autoplay = activeTimeline.autoplay ?? null;
    const speed = activeTimeline.speed ?? DEFAULT_TIMELINE_SPEED;
    const filterEnabled = isHideLockedOrMaxEnabled();

    const era = getSettlementEra(state);
    if (eraBadge.textContent !== era.label) {
      eraBadge.textContent = era.label;
    }

    activeTimelineLabel.textContent = activeTimeline.name;
    timelineRenameBtn.setAttribute('aria-label', `Rename ${activeTimeline.name}`);

    const activeClock = getGameClock(state);
    const clockDateText = formatGameDate(activeClock, { compact: true });
    if (timelineClockDate.textContent !== clockDateText) {
      timelineClockDate.textContent = clockDateText;
    }
    const clockElapsedText = formatElapsed(activeClock.elapsedSeconds);
    if (timelineClockElapsed.textContent !== clockElapsedText) {
      timelineClockElapsed.textContent = clockElapsedText;
    }
    const clockEffectText = `Year ${integerFormatter.format(activeClock.year)} · ${activeClock.seasonName}, Day ${activeClock.dayOfSeason} (Day ${activeClock.dayOfYear}/${DAYS_PER_YEAR})`;
    if (timelineClock.dataset.tooltipEffect !== clockEffectText) {
      timelineClock.dataset.tooltipEffect = clockEffectText;
    }
    setTooltipStatus(
      timelineClock,
      `Elapsed: ${clockElapsedText} · Speed: ${speed}×`,
      speed > 1 ? 'active' : 'muted',
    );

    if (pendingRenameTimelineId !== null && pendingRenameTimelineId === activeTimeline.id) {
      startRename(activeTimeline.id, activeTimeline.name);
    }
    for (const [option, btn] of speedButtons.entries()) {
      const isSelected = option === speed;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }

    const autoSummary = getAutoplaySummary(autoplay);
    allAutoCheckbox.checked = autoSummary.allEnabled;
    allAutoCheckbox.indeterminate = autoSummary.partial;
    allAutoToggle.classList.toggle('is-active', autoSummary.allEnabled);
    allAutoToggle.classList.toggle('is-partial', autoSummary.partial);
    if (autoSummary.allEnabled) {
      setTooltipStatus(
        allAutoToggle,
        `All ${autoSummary.total} enabled · Click to disable all`,
        'ready',
      );
    } else if (autoSummary.partial) {
      setTooltipStatus(
        allAutoToggle,
        `${autoSummary.enabled}/${autoSummary.total} enabled · Click to enable all`,
        'capped',
      );
    } else {
      setTooltipStatus(
        allAutoToggle,
        `0/${autoSummary.total} enabled · Click to enable all`,
        'muted',
      );
    }

    const activeDerived = derivedByTimelineId.get(activeTimeline.id);
    const caps = activeDerived?.caps ?? getResourceCaps(state);
    const multipliers = activeDerived?.multipliers ?? getResourceMultipliers(state);
    const morale = activeDerived?.morale ?? getMorale(state);
    const population = activeDerived?.population ?? getPopulation(state);
    const idleSettlers = activeDerived?.idleSettlers ?? getIdleSettlers(state);
    const rates =
      activeDerived?.rates ?? getResourceRates(state, { morale, multipliers, population });
    const frameDerived = { caps, rates, multipliers };
    const activeLuxuries = getActiveLuxuries(state);
    const buildingMoraleBonus = getBuildingMoraleBonus(state);
    const craftMultiplier = getCraftMultiplier(state);
    const jobMultipliers = getJobMultipliers(state);
    const luxuryUpkeepReduction = getLuxuryUpkeepReduction(state);
    const moralePenaltyReduction = getMoralePenaltyReduction(state);
    const overpopulationPenalty = getOverpopulationMoralePenalty(state, {
      population,
      moralePenaltyReduction,
    });

    const capBonusBySource = new Map();
    const capBonusByTarget = new Map();
    for (const capDef of CAP_BONUS_RESOURCES) {
      const details = getResourceCapBonusDetails(state, capDef.id);
      capBonusBySource.set(capDef.id, details);
      if (details.bonus > 0) {
        const list = capBonusByTarget.get(details.targetResource) ?? [];
        list.push({ sourceDef: capDef, details });
        capBonusByTarget.set(details.targetResource, list);
      }
    }

    craftingBonusEl.textContent = `Craft output: ×${twoDecimalFormatter.format(craftMultiplier)}`;
    craftingBonusEl.classList.toggle('is-boosted', craftMultiplier > 1 + 1e-6);

    for (const [resourceId, card] of resourceCards.entries()) {
      const amount = state.resources?.[resourceId] ?? 0;
      const cap = caps[resourceId] ?? Infinity;
      const rate = rates[resourceId] ?? 0;
      const isRevealed = isResourceVisible(state, card.def, amount, cap, rate);

      const isUncapped = !Number.isFinite(cap);
      const isFull = !isUncapped && cap > 0 && amount >= cap - 1e-6;
      const isDeficit = rate < 0;
      const isLuxury = card.def.luxury === true;
      const isLuxuryActive = isLuxury && amount > 1e-6;
      const fillPct = !isUncapped && cap > 0 ? Math.min(100, Math.max(0, (amount / cap) * 100)) : 0;
      const decimals = card.def.displayDecimals ?? 1;

      card.hideWhenFiltered = !isRevealed || (isFull && !isDeficit);
      card.card.classList.toggle('is-locked', !isRevealed);

      card.amountEl.textContent = isUncapped
        ? formatAmount(amount, rate, decimals)
        : `${formatAmount(amount, rate, decimals)} / ${integerFormatter.format(cap)}`;
      card.rateEl.textContent = formatRate(rate);
      card.rateEl.classList.toggle('is-positive', rate > 0);
      card.rateEl.classList.toggle('is-negative', isDeficit);
      card.deficitBadge.hidden = isLuxury || !isDeficit;
      card.card.classList.toggle('is-full', isFull && !isDeficit);
      card.card.classList.toggle('is-deficit', !isLuxury && isDeficit);

      if (isLuxury) {
        const bonusPct = Math.round((card.def.moraleBonus ?? 0) * 100);
        const luxuryEffectText = isLuxuryActive
          ? `Active · +${integerFormatter.format(bonusPct)}% Morale`
          : `+${integerFormatter.format(bonusPct)}% Morale while in stock`;
        if (card.card.dataset.tooltipEffect !== luxuryEffectText) {
          card.card.dataset.tooltipEffect = luxuryEffectText;
        }
      } else if (capBonusBySource.has(resourceId)) {
        const details = capBonusBySource.get(resourceId);
        const targetName = RESOURCES[details.targetResource]?.name ?? details.targetResource;
        const capBonusEffectText =
          details.maxBonus > 0
            ? `+${integerFormatter.format(details.bonus)} / +${integerFormatter.format(details.maxBonus)} Max ${targetName} (+${integerFormatter.format(details.perUnit)} each)`
            : `+${integerFormatter.format(details.perUnit)} Max ${targetName} each (capped at +${integerFormatter.format(Math.round(details.maxRatio * 100))}% building cap)`;
        if (card.card.dataset.tooltipEffect !== capBonusEffectText) {
          card.card.dataset.tooltipEffect = capBonusEffectText;
        }
      } else if (capBonusByTarget.has(resourceId)) {
        const entries = capBonusByTarget.get(resourceId);
        const targetEffectText = entries
          .map(({ sourceDef, details }) => `Includes +${integerFormatter.format(details.bonus)} from ${sourceDef.name}s`)
          .join(' · ');
        if ((card.card.dataset.tooltipEffect ?? '') !== targetEffectText) {
          card.card.dataset.tooltipEffect = targetEffectText;
        }
      } else if (card.card.dataset.tooltipEffect && !card.def.luxury) {
        delete card.card.dataset.tooltipEffect;
      }

      card.progressTrack.hidden = isUncapped;
      card.progressFill.style.width = `${fillPct.toFixed(2)}%`;
      card.progressTrack.setAttribute('aria-valuemax', String(isUncapped ? 0 : cap));
      card.progressTrack.setAttribute('aria-valuenow', String(Math.round(amount * 100) / 100));

      if (!isRevealed && card.def.requires) {
        setTooltipStatus(card.card, formatRequirementText(card.def.requires), 'muted');
      } else if (isUncapped) {
        if (isDeficit) {
          const timeToEmpty = getTimeToEmptySeconds(state, resourceId, frameDerived);
          const tone = isLuxury && isLuxuryActive ? 'waiting' : 'deficit';
          if (timeToEmpty === 0) {
            setTooltipStatus(card.card, 'Depleted', 'deficit');
          } else {
            setTooltipStatus(card.card, `Empty in ${formatDuration(timeToEmpty / speed)}`, tone);
          }
        } else {
          setTooltipStatus(card.card, 'Uncapped', 'muted');
        }
      } else if (isDeficit) {
        const timeToEmpty = getTimeToEmptySeconds(state, resourceId, frameDerived);
        if (timeToEmpty === 0) {
          setTooltipStatus(card.card, 'Depleted', 'deficit');
        } else {
          setTooltipStatus(card.card, `Empty in ${formatDuration(timeToEmpty / speed)}`, 'deficit');
        }
      } else {
        const timeToCap = getTimeToCapSeconds(state, resourceId, frameDerived);
        if (timeToCap === 0) {
          setTooltipStatus(card.card, 'Full', 'full');
        } else if (timeToCap === null) {
          setTooltipStatus(card.card, 'Full in —', 'muted');
        } else {
          setTooltipStatus(card.card, `Full in ${formatDuration(timeToCap / speed)}`, 'active');
        }
      }
    }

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

    for (const [techId, card] of techCards.entries()) {
      const researched = isTechResearched(state, techId);
      const unlocked = isTechUnlocked(state, techId);
      const researchable = canResearchTech(state, techId);
      const autoEnabled = Boolean(autoplay?.technologies?.[techId]);
      const afford = !researched && unlocked ? getTimeToAfford(state, card.def.cost, frameDerived) : null;
      const progress = !researched && unlocked ? getCostProgress(state, card.def.cost) : 0;

      updateActionCard(card, {
        unlocked,
        completed: researched,
        actionable: researchable,
        hasRoom: true,
        afford,
        progress,
        speed,
        autoEnabled,
      });
    }

    for (const [upgradeId, card] of upgradeCards.entries()) {
      const purchased = isUpgradePurchased(state, upgradeId);
      const unlocked = isUpgradeUnlocked(state, upgradeId);
      const buyable = canBuyUpgrade(state, upgradeId);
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

    latestBuildingContext = { state, rates, caps };
    lastFormattedBuildingFilter = filterEnabled;

    for (const [buildingId, card] of buildingCards.entries()) {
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

      card.autoCheckbox.checked = autoEnabled;
      card.autoToggle.classList.toggle('is-auto', autoEnabled);
      if (card.autoActiveCheckbox) {
        card.autoActiveCheckbox.checked = autoActiveEnabled;
        card.autoActiveToggle.classList.toggle('is-auto', autoActiveEnabled);
      }
      card.card.classList.toggle('is-auto', autoEnabled || autoActiveEnabled);
    }

    const foodUpkeepReduction = getFoodUpkeepReduction(state);
    const totalUpkeep = population * getSettlerFoodUpkeepPerSecond(state, { foodUpkeepReduction });
    const foodName = RESOURCES.food?.name ?? 'Food';

    popStatEl.textContent = `Settlers: ${integerFormatter.format(population)}`;
    idleStatEl.textContent = `Idle: ${integerFormatter.format(idleSettlers)}`;
    idleStatEl.classList.toggle('has-idle', idleSettlers > 0);
    const upkeepText =
      totalUpkeep > 0
        ? foodUpkeepReduction > 1e-6
          ? `Upkeep: -${upkeepFormatter.format(totalUpkeep)} ${foodName}/s (-${preciseAmountFormatter.format(foodUpkeepReduction * 100)}%)`
          : `Upkeep: -${decimalFormatter.format(totalUpkeep)} ${foodName}/s`
        : `Upkeep: 0.0 ${foodName}/s`;
    setTooltipStatus(workforceStats, upkeepText, totalUpkeep > 0 ? 'deficit' : 'muted');

    const moralePct = Math.round(morale * 100);
    const moraleModifiers = [];
    if (buildingMoraleBonus > 1e-6) {
      moraleModifiers.push(`+${preciseAmountFormatter.format(buildingMoraleBonus * 100)}% buildings`);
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
      const effectText =
        assigned > 0
          ? `${formatRateMap(perWorkerRates)} each · Total: ${formatRateMap(totalRates)}`
          : `${formatRateMap(perWorkerRates)} each`;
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

    syncVisibility();
    activityPanel.render(activeTimeline.id);
  }

  return {
    update,
    recordEvents: activityPanel.recordEvents,
    showOfflineSummary: offlineBannerApi.showOfflineSummary,
    hideOfflineSummary: offlineBannerApi.hideOfflineSummary,
    showTabConflictNotice,
    hideTabConflictNotice,
  };
}
