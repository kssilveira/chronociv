import { CHALLENGES, COSMETIC_CRESTS, DAYS_PER_YEAR, RESOURCES, TECHNOLOGIES } from '../engine/definitions.js';
import {
  getActiveChallenge,
  getAutoplaySummary,
  getCraftMultiplier,
  getEnergyContext,
  getFestivalContext,
  getGameClock,
  getIdleSettlers,
  getMorale,
  getPopulation,
  getResourceCaps,
  getResourceMultipliers,
  getResourceRates,
  getSeasonalFoodContext,
  getSettlementEra,
  isActiveChallengeGoalMet,
  isAutoplayDisabled,
  isTechResearched,
} from '../engine/simulation.js';
import {
  DEFAULT_TIMELINE_SPEED,
  MAX_TIMELINE_NAME_LENGTH,
  TIMELINE_SPEED_OPTIONS,
  sanitizeTimelineName,
} from '../runtime/manager.js';
import {
  COLLAPSIBLE_SECTION_IDS,
  DEFAULT_COLLAPSED_SECTION_IDS,
  DEFAULT_COMPACT_MODE,
  DEFAULT_CRAFT_QUANTITY,
  DEFAULT_JOB_QUANTITY,
  createDefaultCollapsedSections,
  sanitizeCollapsedSections,
  sanitizeCollapsedSectionsByTimeline,
  sanitizeCompactMode,
  sanitizeHideLockedOrMaxByTimeline,
} from '../runtime/storage.js';
import { createActivityPanel } from './activity-panel.js';
import {
  createIconElement,
  createIconSlot,
  el,
  findTutorialTarget,
  formatAmount,
  formatRate,
  integerFormatter,
  isResourceVisible,
  preciseAmountFormatter,
  setIconSlot,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
} from './dom.js';
import { formatCompact, formatDuration, formatElapsed, formatGameDate } from './format.js';
import { createOfflineBanner } from './offline-banner.js';
import { createTooltipController } from './tooltip.js';
import { createChronologyView } from './views/chronology-view.js';
import { createFaithView } from './views/faith-view.js';
import { createIndustryView } from './views/industry-view.js';
import { createLegacyView } from './views/legacy-view.js';
import { createResearchView } from './views/research-view.js';
import { createResourcesSidebar } from './views/resources-sidebar.js';
import { createSettlementView } from './views/settlement-view.js';
import { createSpaceView } from './views/space-view.js';
import { createTradeView } from './views/trade-view.js';

const TECH_IDS = Object.keys(TECHNOLOGIES);
const RESOURCE_LIST = Object.values(RESOURCES);
const DEFAULT_COLLAPSED_SECTION_SET = new Set(DEFAULT_COLLAPSED_SECTION_IDS);

const QUICK_NAV_ITEMS = [
  {
    id: 'resources',
    label: 'Resources',
    targetId: 'section-resources',
    collapsibleIds: ['resourcesPanel', 'resources'],
    isDomain: false,
  },
  {
    id: 'settlement',
    label: 'Settlement',
    targetId: 'section-settlement',
    collapsibleIds: ['settlementPanel'],
    isDomain: true,
    lockedByDefault: false,
  },
  {
    id: 'industry',
    label: 'Industry & Craft',
    targetId: 'section-industry',
    collapsibleIds: ['facilities', 'crafting', 'upgrades'],
    isDomain: true,
    lockedByDefault: false,
  },
  {
    id: 'research',
    label: 'Research',
    targetId: 'section-research',
    collapsibleIds: ['research'],
    isDomain: true,
    lockedByDefault: false,
  },
  {
    id: 'trade',
    label: 'Trade',
    targetId: 'section-trade',
    collapsibleIds: ['maritime', 'diplomacy'],
    isDomain: true,
    lockedByDefault: true,
  },
  {
    id: 'faith',
    label: 'Faith & Heritage',
    targetId: 'section-faith',
    collapsibleIds: ['faithDevotion', 'doctrines', 'sanctuaries'],
    isDomain: true,
    lockedByDefault: true,
  },
  {
    id: 'space',
    label: 'Space',
    targetId: 'section-space',
    collapsibleIds: [
      'spaceMissions',
      'spaceGround',
      'spaceLowOrbit',
      'spaceLunar',
      'spaceRedPlanet',
      'spaceDeepSpace',
    ],
    isDomain: true,
    lockedByDefault: true,
  },
  {
    id: 'chronology',
    label: 'Chronology',
    targetId: 'section-chronology',
    collapsibleIds: ['chronoFacilities', 'epochLeaps', 'deepTimeArchive'],
    isDomain: true,
    lockedByDefault: true,
  },
  {
    id: 'legacy',
    label: 'Legacy',
    targetId: 'section-legacy',
    collapsibleIds: [
      'legacyReset',
      'epochPerks',
      'challenges',
      'cosmetics',
      'achievementsStats',
    ],
    isDomain: true,
    lockedByDefault: false,
  },
  {
    id: 'activity',
    label: 'Activity',
    targetId: 'section-activity',
    collapsibleIds: ['activityLog'],
    isDomain: false,
  },
];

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
    onHoldFestival,
    onToggleAutoFestival,
    onConsecrateFaith,
    onToggleAutoConsecrateFaith,
    onAdoptDoctrine,
    onToggleAutoDoctrine,
    onDiscoverPolity,
    onToggleAutoPolity,
    onBuildEmbassy,
    onToggleAutoEmbassy,
    onTradePolity,
    onToggleAutoTrade,
    onLaunchSpaceMission,
    onToggleAutoSpaceMission,
    onTriggerEpochLeap,
    onResetTimeline,
    onBuyEpochPerk,
    onStartChallenge,
    onCompleteChallenge,
    onAbandonChallenge,
    onSelectCosmetic,
    onToggleAllAuto,
    onToggleHideLockedOrMax,
    onSetCollapsedSections,
    onToggleCompactMode,
    onNewTimeline,
    onSelectTimeline,
    onDeleteTimeline,
    onRenameTimeline,
    onSetTimelineSpeed,
    onExportWorkspace,
    onImportWorkspace,
    onStartTutorial,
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
  let compactMode = sanitizeCompactMode(initialCompactMode);

  function isHideLockedOrMaxEnabled(timelineId = activeTimelineId) {
    if (!timelineId) return true;
    return hideLockedOrMaxByTimeline[timelineId] !== false;
  }

  function getCollapsedSectionsForTimeline(timelineId = activeTimelineId) {
    if (timelineId && Object.hasOwn(collapsedSectionsByTimeline, timelineId)) {
      return collapsedSectionsByTimeline[timelineId];
    }
    return createDefaultCollapsedSections();
  }

  function isSectionCollapsed(sectionId, timelineId = activeTimelineId) {
    if (timelineId && Object.hasOwn(collapsedSectionsByTimeline, timelineId)) {
      return Boolean(collapsedSectionsByTimeline[timelineId]?.[sectionId]);
    }
    return DEFAULT_COLLAPSED_SECTION_SET.has(sectionId);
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
    collapseAllLabel.textContent = allCollapsed ? 'Expand all' : 'Collapse all';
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
    collapsedSectionsByTimeline[timelineId] = sanitized;
    syncCollapseUI();
    tooltip.sync();
    onSetCollapsedSections?.(timelineId, { ...sanitized });
  }

  function toggleSectionCollapse(sectionId) {
    if (!activeTimelineId) return;
    const next = { ...getCollapsedSectionsForTimeline(activeTimelineId) };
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
    iconId = null,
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
    const sectionIcon = iconId ? createIconElement(iconId, 'section-icon') : null;

    if (sectionIcon) {
      button.append(chevron, sectionIcon, titleEl);
    } else {
      button.append(chevron, titleEl);
    }
    button.addEventListener('click', () => {
      toggleSectionCollapse(id);
    });

    heading.append(button);
    return { heading, button, titleEl };
  }

  function registerCollapsibleSection({
    id,
    root: sectionRoot,
    button,
    body,
    parentId = null,
    tabId = null,
  }) {
    sectionRoot.dataset.sectionId = id;
    body.id = `section-body-${id}`;
    body.classList.add('collapsible-body');
    collapsibleSections.set(id, { id, root: sectionRoot, button, body, parentId, tabId });
  }

  const shell = el('div', 'app-shell');

  // Header
  const header = el('header', 'top-bar');
  const titleGroup = el('div', 'title-group');
  const title = el('h1', 'brand-title', 'ChronoCiv');
  const eraBadge = el('span', 'era-badge');
  setTutorialTarget(eraBadge, 'ui:eraBadge');
  const eraIconSlot = createIconSlot('era:era1', 'badge-icon');
  const eraBadgeLabel = el('span', 'badge-label', 'Era I · Dawn Camp');
  eraBadge.append(eraIconSlot, eraBadgeLabel);

  const crestBadge = el('span', 'crest-badge');
  setTutorialTarget(crestBadge, 'ui:crestBadge');
  const crestIconSlot = createIconSlot('', 'badge-icon');
  const crestBadgeLabel = el('span', 'badge-label', '');
  crestBadge.append(crestIconSlot, crestBadgeLabel);
  crestBadge.hidden = true;
  titleGroup.append(title, eraBadge, crestBadge);

  const topBarActions = el('div', 'top-bar-actions');
  const tutorialBtn = el('button', 'tutorial-launch-btn');
  tutorialBtn.type = 'button';
  tutorialBtn.setAttribute('aria-pressed', 'false');
  tutorialBtn.setAttribute('aria-label', 'Start guided tour');
  tutorialBtn.dataset.tooltip =
    'Launch a full-playthrough guided tour on a dedicated parallel timeline';
  setTutorialTarget(tutorialBtn, 'ui:tutorialBtn');
  tutorialBtn.append(
    createIconElement('ui:tutorial', 'btn-icon'),
    el('span', 'btn-label', 'Tutorial'),
  );
  tutorialBtn.addEventListener('click', () => {
    onStartTutorial?.();
  });

  const saveToggleBtn = el('button', 'save-toggle-btn');
  saveToggleBtn.type = 'button';
  saveToggleBtn.setAttribute('aria-expanded', 'false');
  saveToggleBtn.setAttribute('aria-label', 'Save backup and import');
  saveToggleBtn.dataset.tooltip = 'Export or import a JSON backup of all timelines';
  setTutorialTarget(saveToggleBtn, 'ui:saveToggle');
  saveToggleBtn.append(createIconElement('ui:save', 'btn-icon'), el('span', 'btn-label', 'Save'));

  const compactToggleBtn = el('button', 'compact-toggle-btn');
  compactToggleBtn.type = 'button';
  compactToggleBtn.dataset.tooltipEffect = 'Shortcut: C';
  setTutorialTarget(compactToggleBtn, 'ui:compactToggle');
  compactToggleBtn.append(
    createIconElement('ui:compact', 'btn-icon'),
    el('span', 'btn-label', 'Compact'),
  );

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

  function toggleCompactMode() {
    compactMode = !compactMode;
    syncCompactModeUI();
    onToggleCompactMode?.(compactMode);
  }

  compactToggleBtn.addEventListener('click', toggleCompactMode);
  syncCompactModeUI();

  const collapseAllBtn = el('button', 'collapse-all-btn');
  collapseAllBtn.type = 'button';
  setTutorialTarget(collapseAllBtn, 'ui:collapseAll');
  const collapseAllLabel = el('span', 'btn-label', 'Collapse all');
  collapseAllBtn.append(createIconElement('ui:collapse', 'btn-icon'), collapseAllLabel);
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

  const newTimelineBtn = el('button', 'new-timeline-btn');
  newTimelineBtn.type = 'button';
  setTutorialTarget(newTimelineBtn, 'ui:newTimeline');
  newTimelineBtn.append(
    createIconElement('ui:timeline', 'btn-icon'),
    el('span', 'btn-label', '+ New Parallel Game'),
  );
  newTimelineBtn.addEventListener('click', () => {
    onNewTimeline?.();
  });

  topBarActions.append(tutorialBtn, saveToggleBtn, compactToggleBtn, collapseAllBtn, newTimelineBtn);
  header.append(titleGroup, topBarActions);

  // Save backup & import panel (hidden by default)
  const savePanel = el('section', 'save-panel');
  savePanel.setAttribute('aria-label', 'Save backup and import');
  savePanel.hidden = true;
  setTutorialTarget(savePanel, 'ui:savePanel');

  const savePanelHeader = el('div', 'save-panel-header');
  const savePanelTitle = el('h2', 'save-panel-title', 'Save Backup & Import');
  const saveCloseBtn = el('button', 'save-panel-close', 'Close');
  saveCloseBtn.type = 'button';
  saveCloseBtn.setAttribute('aria-label', 'Close save backup panel');
  savePanelHeader.append(savePanelTitle, saveCloseBtn);

  const saveActionsRow = el('div', 'save-panel-actions');
  const saveDownloadBtn = el('button', 'save-action-btn', 'Download .json');
  saveDownloadBtn.type = 'button';
  const saveCopyBtn = el('button', 'save-action-btn', 'Copy JSON');
  saveCopyBtn.type = 'button';
  const saveLoadFileBtn = el('button', 'save-action-btn', 'Load .json File');
  saveLoadFileBtn.type = 'button';
  const saveFileInput = document.createElement('input');
  saveFileInput.type = 'file';
  saveFileInput.accept = '.json,application/json';
  saveFileInput.className = 'save-file-input';
  saveFileInput.hidden = true;
  saveFileInput.setAttribute('aria-label', 'Load backup JSON file');
  saveActionsRow.append(saveDownloadBtn, saveCopyBtn, saveLoadFileBtn, saveFileInput);

  const saveTextarea = document.createElement('textarea');
  saveTextarea.className = 'save-json-input';
  saveTextarea.rows = 5;
  saveTextarea.spellcheck = false;
  saveTextarea.placeholder = 'Exported JSON appears here, or paste a ChronoCiv save JSON to import…';
  saveTextarea.setAttribute('aria-label', 'Save backup JSON');

  const saveFooter = el('div', 'save-panel-footer');
  const saveImportBtn = el('button', 'save-action-btn is-primary save-import-btn', 'Import Save');
  saveImportBtn.type = 'button';
  const saveStatusEl = el('span', 'save-panel-status', '');
  saveStatusEl.setAttribute('role', 'status');
  saveStatusEl.setAttribute('aria-live', 'polite');
  saveFooter.append(saveImportBtn, saveStatusEl);

  savePanel.append(savePanelHeader, saveActionsRow, saveTextarea, saveFooter);

  let pendingImportConfirm = false;

  function setSaveStatus(message, tone = 'muted') {
    saveStatusEl.textContent = message;
    saveStatusEl.classList.toggle('is-error', tone === 'error');
    saveStatusEl.classList.toggle('is-ready', tone === 'ready');
  }

  function resetImportConfirm() {
    pendingImportConfirm = false;
    saveImportBtn.textContent = 'Import Save';
    saveImportBtn.classList.remove('is-confirming');
  }

  function openSavePanel() {
    resetImportConfirm();
    const exported = onExportWorkspace?.();
    if (typeof exported === 'string') {
      saveTextarea.value = exported;
      setSaveStatus('Current workspace backup ready to copy or download.', 'muted');
    } else {
      saveTextarea.value = '';
      setSaveStatus('Paste a ChronoCiv JSON save to import.', 'muted');
    }
    savePanel.hidden = false;
    saveToggleBtn.classList.add('is-active');
    saveToggleBtn.setAttribute('aria-expanded', 'true');
  }

  function closeSavePanel() {
    savePanel.hidden = true;
    resetImportConfirm();
    saveToggleBtn.classList.remove('is-active');
    saveToggleBtn.setAttribute('aria-expanded', 'false');
  }

  saveToggleBtn.addEventListener('click', () => {
    if (savePanel.hidden) {
      openSavePanel();
    } else {
      closeSavePanel();
    }
  });
  saveCloseBtn.addEventListener('click', closeSavePanel);

  saveTextarea.addEventListener('input', () => {
    if (pendingImportConfirm) {
      resetImportConfirm();
    }
  });

  saveDownloadBtn.addEventListener('click', () => {
    const exported = onExportWorkspace?.() ?? saveTextarea.value;
    if (!exported) {
      setSaveStatus('Nothing to export yet.', 'error');
      return;
    }
    saveTextarea.value = exported;
    if (typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') {
      setSaveStatus('File download unavailable here — use Copy JSON instead.', 'muted');
      return;
    }
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const blob = new Blob([exported], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `chronociv-save-${dateStamp}.json`;
      anchor.click?.();
      setTimeout(() => URL.revokeObjectURL?.(url), 1000);
      setSaveStatus(`Downloaded chronociv-save-${dateStamp}.json.`, 'ready');
    } catch {
      setSaveStatus('Download failed — copy the JSON from the box instead.', 'error');
    }
  });

  saveCopyBtn.addEventListener('click', async () => {
    const exported = onExportWorkspace?.() ?? saveTextarea.value;
    if (!exported) {
      setSaveStatus('Nothing to copy yet.', 'error');
      return;
    }
    saveTextarea.value = exported;
    try {
      if (typeof navigator?.clipboard?.writeText === 'function') {
        await navigator.clipboard.writeText(exported);
        setSaveStatus('Copied save JSON to clipboard.', 'ready');
        return;
      }
    } catch {
      // Fall through to selection fallback.
    }
    saveTextarea.focus?.();
    saveTextarea.select?.();
    setSaveStatus('JSON selected — press Ctrl+C / Cmd+C to copy.', 'muted');
  });

  saveLoadFileBtn.addEventListener('click', () => {
    saveFileInput.value = '';
    saveFileInput.click?.();
  });

  saveFileInput.addEventListener('change', async () => {
    const file = saveFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      saveTextarea.value = text;
      resetImportConfirm();
      setSaveStatus(`Loaded ${file.name} — click Import Save to replace current timelines.`, 'muted');
    } catch {
      setSaveStatus('Could not read the selected file.', 'error');
    }
  });

  saveImportBtn.addEventListener('click', (event) => {
    event.stopPropagation?.();
    const raw = saveTextarea.value ?? '';
    if (!pendingImportConfirm) {
      if (!raw.trim()) {
        setSaveStatus('Paste or load a ChronoCiv JSON save first.', 'error');
        return;
      }
      pendingImportConfirm = true;
      saveImportBtn.textContent = 'Confirm Replace';
      saveImportBtn.classList.add('is-confirming');
      setSaveStatus('Click Confirm Replace to overwrite current timelines.', 'muted');
      return;
    }
    resetImportConfirm();
    const result = onImportWorkspace?.(raw);
    if (result?.ok) {
      const count = result.timelineCount ?? 1;
      const label = count === 1 ? '1 timeline' : `${count} timelines`;
      setSaveStatus(`Imported ${label} successfully.`, 'ready');
    } else {
      setSaveStatus(result?.error ?? 'Could not import save JSON.', 'error');
    }
  });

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
  setTutorialTarget(timelineSection, 'ui:timelines');
  const { heading: timelinesHeading, button: timelinesCollapseBtn } = createCollapsibleHeader({
    id: 'timelines',
    headingTag: 'h2',
    headingClass: 'bar-heading',
    headingId: 'timelines-heading',
    titleClass: 'panel-title',
    titleText: 'Timelines',
    toggleClass: 'bar-collapse-toggle',
    iconId: 'ui:timeline',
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
    if (pendingImportConfirm && event.target !== saveImportBtn) {
      resetImportConfirm();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (pendingDeleteId !== null) {
        setPendingDelete(null);
      }
      if (!savePanel.hidden) {
        closeSavePanel();
      }
      if (offlineBannerApi.isOpen()) {
        offlineBannerApi.hideOfflineSummary();
      }
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey || renamingTimelineId !== null) {
      return;
    }
    const targetTag = event.target?.tagName?.toUpperCase?.() ?? '';
    if (
      targetTag === 'INPUT' ||
      targetTag === 'TEXTAREA' ||
      targetTag === 'SELECT' ||
      event.target?.isContentEditable
    ) {
      return;
    }

    if (event.key >= '1' && event.key <= '5') {
      const idx = Number(event.key) - 1;
      const speedOption = TIMELINE_SPEED_OPTIONS[idx];
      if (speedOption !== undefined) {
        onSetTimelineSpeed?.(speedOption);
      }
    } else if (event.key === 'a' || event.key === 'A') {
      if (!allAutoCheckbox.disabled) {
        onToggleAllAuto?.(!allAutoCheckbox.checked);
      }
    } else if (event.key === 'h' || event.key === 'H') {
      toggleHideLockedOrMax();
    } else if (event.key === 'c' || event.key === 'C') {
      toggleCompactMode();
    }
  });

  function createTimelineTab(timeline) {
    const rootEl = el('div', 'timeline-tab');

    const selectBtn = el('button', 'timeline-tab-select');
    selectBtn.type = 'button';

    const tabHeader = el('div', 'timeline-tab-header');
    const nameEl = el('span', 'timeline-tab-name', timeline.name);
    const badgesEl = el('div', 'timeline-tab-badges');
    const challengeBadge = el('span', 'timeline-tab-challenge', '');
    challengeBadge.hidden = true;
    const deficitBadge = el('span', 'timeline-tab-deficit', 'Deficit');
    deficitBadge.hidden = true;
    const speedBadge = el('span', 'timeline-tab-speed', '1×');
    speedBadge.hidden = true;
    const autoBadge = el('span', 'timeline-tab-auto', 'Auto');
    autoBadge.hidden = true;
    badgesEl.append(challengeBadge, deficitBadge, speedBadge, autoBadge);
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
      challengeBadge,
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

  const timelineRenameBtn = el('button', 'timeline-rename-btn');
  timelineRenameBtn.type = 'button';
  setTutorialTarget(timelineRenameBtn, 'ui:timelineRename');
  timelineRenameBtn.append(createIconElement('ui:rename', 'rename-icon'));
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
  setTutorialTarget(timelineClock, 'ui:timelineClock');
  timelineClock.dataset.tooltip =
    'In-game calendar and elapsed simulation time for this timeline.';
  const timelineClockDate = el('span', 'timeline-clock-date', 'Y1 · Spr 1');
  const seasonWeatherPill = el('span', 'season-weather-pill');
  setTutorialTarget(seasonWeatherPill, 'ui:seasonWeather');
  const seasonIconSlot = createIconSlot('', 'pill-icon');
  const weatherIconSlot = createIconSlot('', 'pill-icon');
  const seasonWeatherLabel = el('span', 'pill-label', '');
  seasonWeatherPill.append(seasonIconSlot, weatherIconSlot, seasonWeatherLabel);
  seasonWeatherPill.hidden = true;

  const festivalPill = el('span', 'festival-pill');
  setTutorialTarget(festivalPill, 'ui:festivalPill');
  const festivalPillLabel = el('span', 'pill-label', '');
  festivalPill.append(createIconElement('ui:festival', 'pill-icon'), festivalPillLabel);
  festivalPill.hidden = true;

  const powerGridPill = el('span', 'power-grid-pill');
  setTutorialTarget(powerGridPill, 'ui:powerGridPill');
  const powerIconSlot = createIconSlot('ui:power', 'pill-icon');
  const powerGridLabel = el('span', 'pill-label', '');
  powerGridPill.append(powerIconSlot, powerGridLabel);
  powerGridPill.hidden = true;

  const challengePill = el('span', 'challenge-pill');
  setTutorialTarget(challengePill, 'ui:challengePill');
  const challengeIconSlot = createIconSlot('', 'pill-icon');
  const challengePillLabel = el('span', 'pill-label', '');
  challengePill.append(challengeIconSlot, challengePillLabel);
  challengePill.hidden = true;
  const timelineClockSep = el('span', 'timeline-clock-sep', '·');
  timelineClockSep.setAttribute('aria-hidden', 'true');
  const timelineClockElapsed = el('span', 'timeline-clock-elapsed', '0s');
  timelineClock.append(
    timelineClockDate,
    seasonWeatherPill,
    festivalPill,
    powerGridPill,
    challengePill,
    timelineClockSep,
    timelineClockElapsed,
  );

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
  setTutorialTarget(allAutoToggle, 'ui:autoAll');
  allAutoToggle.dataset.tooltip = 'Enable or disable all automation for this timeline (Shortcut: A)';
  setTooltipStatus(allAutoToggle, '0/0 enabled · Click to enable all', 'muted');
  const allAutoLabel = el('span', 'section-toggle-label', 'Auto all');
  const allAutoIcon = createIconElement('ui:auto', 'toggle-icon');
  const allAutoCheckbox = document.createElement('input');
  allAutoCheckbox.type = 'checkbox';
  allAutoCheckbox.className = 'auto-buy-checkbox';
  allAutoCheckbox.setAttribute('aria-label', 'Auto all');
  const allAutoSwitch = el('span', 'toggle-switch');
  allAutoSwitch.setAttribute('aria-hidden', 'true');
  allAutoCheckbox.addEventListener('change', () => {
    onToggleAllAuto?.(allAutoCheckbox.checked);
  });
  allAutoToggle.append(allAutoIcon, allAutoLabel, allAutoCheckbox, allAutoSwitch);

  const hideLockedOrMaxToggle = el('label', 'section-toggle hide-locked-max-toggle');
  setTutorialTarget(hideLockedOrMaxToggle, 'ui:hideLocked');
  hideLockedOrMaxToggle.dataset.tooltip =
    'Hide locked, researched, maxed, and full resources/items in this timeline (Shortcut: H)';
  setTooltipStatus(hideLockedOrMaxToggle, 'Hiding locked and maxed items', 'ready');
  hideLockedOrMaxToggle.classList.add('is-active');
  const hideLockedOrMaxIcon = createIconElement('ui:hideLocked', 'toggle-icon');
  const hideLockedOrMaxLabel = el('span', 'section-toggle-label', 'Hide locked/max');
  const hideLockedOrMaxCheckbox = document.createElement('input');
  hideLockedOrMaxCheckbox.type = 'checkbox';
  hideLockedOrMaxCheckbox.className = 'auto-buy-checkbox';
  hideLockedOrMaxCheckbox.checked = true;
  hideLockedOrMaxCheckbox.setAttribute('aria-label', 'Hide locked/max');
  const hideLockedOrMaxSwitch = el('span', 'toggle-switch');
  hideLockedOrMaxSwitch.setAttribute('aria-hidden', 'true');
  hideLockedOrMaxToggle.append(
    hideLockedOrMaxIcon,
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

  function setHideLockedOrMax(enabled, timelineId = activeTimelineId) {
    if (!timelineId) {
      hideLockedOrMaxCheckbox.checked = true;
      return;
    }
    const normalized = enabled !== false;
    if (normalized) {
      delete hideLockedOrMaxByTimeline[timelineId];
    } else {
      hideLockedOrMaxByTimeline[timelineId] = false;
    }
    if (timelineId === activeTimelineId) {
      syncHideLockedOrMaxToggleUI();
      syncVisibility();
    }
    onToggleHideLockedOrMax?.(timelineId, normalized);
  }

  function toggleHideLockedOrMax() {
    if (!activeTimelineId) {
      hideLockedOrMaxCheckbox.checked = true;
      return;
    }
    setHideLockedOrMax(!isHideLockedOrMaxEnabled());
  }

  hideLockedOrMaxCheckbox.addEventListener('change', () => {
    setHideLockedOrMax(hideLockedOrMaxCheckbox.checked);
  });

  const speedControl = el('div', 'speed-control');
  setTutorialTarget(speedControl, 'ui:speedControl');
  const speedLabel = el('span', 'speed-label');
  speedLabel.append(createIconElement('ui:speed', 'speed-icon'), el('span', 'speed-label-text', 'Speed'));
  const speedButtonsGroup = el('div', 'speed-buttons');
  speedButtonsGroup.setAttribute('role', 'group');
  speedButtonsGroup.setAttribute('aria-label', 'Timeline speed');

  const speedButtons = new Map();
  TIMELINE_SPEED_OPTIONS.forEach((speedOption, idx) => {
    const btn = el('button', 'speed-btn', `${speedOption}×`);
    btn.type = 'button';
    btn.setAttribute('aria-label', `Set timeline speed to ${speedOption}x`);
    btn.setAttribute('aria-pressed', 'false');
    btn.dataset.tooltip = `Set simulation speed to ${speedOption}× (Shortcut: ${idx + 1})`;
    setTutorialTarget(btn, `speed:${speedOption}`);
    btn.addEventListener('click', () => {
      onSetTimelineSpeed?.(speedOption);
    });
    speedButtons.set(speedOption, btn);
    speedButtonsGroup.append(btn);
  });
  speedControl.append(speedLabel, speedButtonsGroup);
  timelineControlsActions.append(allAutoToggle, hideLockedOrMaxToggle, speedControl);
  timelineControls.append(timelineControlsTitle, timelineControlsActions);

  // Main two-column workspace (sticky Resources sidebar + stacked domain sections & Activity Log)
  const main = el('main', 'workspace');

  const resourcesSidebar = createResourcesSidebar({
    createCollapsibleHeader,
    registerCollapsibleSection,
  });
  resourcesSidebar.element.id = 'section-resources';

  const settlementView = createSettlementView({
    initialJobQuantity,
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
  });

  const industryView = createIndustryView({
    initialCraftQuantity,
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
  });

  const researchView = createResearchView({
    createCollapsibleHeader,
    registerCollapsibleSection,
    onResearchTech,
    onToggleAutoTech,
  });

  const tradeView = createTradeView({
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
  });

  const faithView = createFaithView({
    createCollapsibleHeader,
    registerCollapsibleSection,
    onConsecrateFaith,
    onToggleAutoConsecrateFaith,
    onAdoptDoctrine,
    onToggleAutoDoctrine,
    onBuyBuilding,
    onToggleAutoBuy,
  });

  const spaceView = createSpaceView({
    createCollapsibleHeader,
    registerCollapsibleSection,
    onLaunchSpaceMission,
    onToggleAutoSpaceMission,
    onBuyBuilding,
    onToggleAutoBuy,
    onSetBuildingActive,
    onToggleAutoActiveBuilding,
  });

  const chronologyView = createChronologyView({
    createCollapsibleHeader,
    registerCollapsibleSection,
    onBuyBuilding,
    onToggleAutoBuy,
    onSetBuildingActive,
    onToggleAutoActiveBuilding,
    onTriggerEpochLeap,
  });

  const legacyView = createLegacyView({
    createCollapsibleHeader,
    registerCollapsibleSection,
    onResetTimeline,
    onBuyEpochPerk,
    onStartChallenge,
    onCompleteChallenge,
    onAbandonChallenge,
    onSelectCosmetic,
  });

  // Activity Log panel (stacked at bottom of right column so Resources stays sticky)
  const activityPanel = createActivityPanel({
    createCollapsibleHeader,
    registerCollapsibleSection,
  });
  activityPanel.element.id = 'section-activity';

  const domainViews = {
    settlement: settlementView,
    industry: industryView,
    research: researchView,
    trade: tradeView,
    faith: faithView,
    space: spaceView,
    chronology: chronologyView,
    legacy: legacyView,
  };

  const domainStack = el('div', 'domain-stack');
  const domainEntries = new Map();
  const navTargets = {
    resources: resourcesSidebar.element,
    activity: activityPanel.element,
  };

  for (const item of QUICK_NAV_ITEMS) {
    if (!item.isDomain) continue;
    const view = domainViews[item.id];
    const sectionEl = el('div', 'domain-section');
    sectionEl.id = item.targetId;
    sectionEl.dataset.domainId = item.id;
    sectionEl.append(view.element);
    domainStack.append(sectionEl);
    navTargets[item.id] = sectionEl;
    domainEntries.set(item.id, {
      id: item.id,
      sectionEl,
      view,
      lockedByDefault: item.lockedByDefault,
      navButton: null,
      readyDot: null,
    });
  }

  domainStack.append(activityPanel.element);
  main.append(resourcesSidebar.element, domainStack);

  const domainAutoToggles = [];
  function collectAutoToggles(node) {
    if (!node) return;
    if (node.classList?.contains('auto-buy-toggle')) {
      let checkbox = null;
      for (const child of node.children ?? []) {
        if (child.classList?.contains('auto-buy-checkbox')) {
          checkbox = child;
          break;
        }
      }
      if (checkbox) {
        domainAutoToggles.push({ label: node, checkbox });
      }
      return;
    }
    for (const child of node.children ?? []) {
      collectAutoToggles(child);
    }
  }
  collectAutoToggles(domainStack);
  let lastAutoplayDisabled = null;

  const quickNavBar = el('nav', 'quick-nav-bar');
  quickNavBar.setAttribute('aria-label', 'Quick section navigation');
  setTutorialTarget(quickNavBar, 'ui:quickNav');
  const quickNavLinks = el('div', 'quick-nav-links');

  function jumpToNavItem(item, targetEl) {
    if (activeTimelineId) {
      const toExpand = item.collapsibleIds.filter((secId) => {
        if (!isSectionCollapsed(secId)) return false;
        const sec = collapsibleSections.get(secId);
        return !sec || !sec.root.hidden;
      });
      if (toExpand.length > 0) {
        const next = { ...getCollapsedSectionsForTimeline(activeTimelineId) };
        for (const secId of toExpand) {
          delete next[secId];
        }
        setTimelineCollapsedSections(next);
      }
    }
    targetEl?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }

  for (const item of QUICK_NAV_ITEMS) {
    const button = el('button', 'quick-nav-btn');
    button.type = 'button';
    button.id = `quick-nav-${item.id}`;
    button.dataset.navTarget = item.id;
    button.setAttribute('aria-controls', item.targetId);
    setTutorialTarget(button, `nav:${item.id}`);

    const navIcon = createIconElement(`nav:${item.id}`, 'nav-icon');
    const labelEl = el('span', 'quick-nav-label', item.label);
    if (item.isDomain) {
      const readyDot = el('span', 'nav-ready-dot');
      readyDot.setAttribute('aria-hidden', 'true');
      readyDot.hidden = true;
      button.append(navIcon, labelEl, readyDot);
      const entry = domainEntries.get(item.id);
      entry.navButton = button;
      entry.readyDot = readyDot;
    } else {
      button.append(navIcon, labelEl);
    }

    const targetEl = navTargets[item.id];
    button.addEventListener('click', () => {
      jumpToNavItem(item, targetEl);
    });
    quickNavLinks.append(button);
  }

  const quickNavItemById = new Map(QUICK_NAV_ITEMS.map((item) => [item.id, item]));
  const quickNavSelectWrap = el('div', 'quick-nav-select-wrap');
  const quickNavSelect = el('select', 'quick-nav-select');
  quickNavSelect.id = 'quick-nav-select';
  quickNavSelect.setAttribute('aria-label', 'Jump to section');
  quickNavSelectWrap.append(quickNavSelect);

  quickNavSelect.addEventListener('change', () => {
    const targetId = quickNavSelect.value;
    if (!targetId) return;
    const item = quickNavItemById.get(targetId);
    quickNavSelect.value = '';
    if (item) {
      jumpToNavItem(item, navTargets[item.id]);
    }
  });

  const backToTopBtn = el('button', 'quick-nav-top-btn', '↑ Top');
  backToTopBtn.type = 'button';
  backToTopBtn.setAttribute('aria-label', 'Scroll back to top');
  backToTopBtn.dataset.tooltip = 'Scroll back to the top of the page';
  backToTopBtn.addEventListener('click', () => {
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  });

  quickNavBar.append(quickNavLinks, quickNavSelectWrap, backToTopBtn);

  shell.append(
    header,
    savePanel,
    tabConflictBanner,
    offlineBannerApi.element,
    timelineSection,
    timelineControls,
    quickNavBar,
    main,
  );
  const tooltip = createTooltipController(shell);
  root.replaceChildren(shell);

  let lastQuickNavSelectSignature = '';

  function syncQuickNavSelect() {
    const options = [];
    for (const item of QUICK_NAV_ITEMS) {
      if (item.isDomain) {
        const entry = domainEntries.get(item.id);
        if (entry.navButton.hidden) continue;
        let label = item.label;
        if (entry.navButton.classList.contains('is-locked')) {
          label += ' (Locked)';
        } else if (!entry.readyDot.hidden) {
          label += ' •';
        }
        options.push({ value: item.id, label });
      } else {
        options.push({ value: item.id, label: item.label });
      }
    }

    const signature = options.map((o) => `${o.value}:${o.label}`).join('|');
    if (signature === lastQuickNavSelectSignature) {
      return;
    }
    lastQuickNavSelectSignature = signature;

    const placeholder = el('option', '', 'Jump to section…');
    placeholder.value = '';
    const optionNodes = [
      placeholder,
      ...options.map((opt) => {
        const optionEl = el('option', '', opt.label);
        optionEl.value = opt.value;
        return optionEl;
      }),
    ];
    quickNavSelect.replaceChildren(...optionNodes);
    quickNavSelect.value = '';
  }

  function syncVisibility() {
    const filterEnabled = isHideLockedOrMaxEnabled();
    resourcesSidebar.syncVisibility(filterEnabled);
    for (const entry of domainEntries.values()) {
      const hasVisibleContent = entry.view.syncVisibility(filterEnabled);
      const status = entry.view.getTabStatus?.() ?? {
        unlocked: !entry.lockedByDefault,
        hasActionable: false,
      };
      const hideSection = filterEnabled && !hasVisibleContent;
      entry.sectionEl.hidden = hideSection;
      entry.navButton.hidden = hideSection;
      entry.navButton.classList.toggle('is-locked', !status.unlocked);
      entry.readyDot.hidden = !status.hasActionable;
    }
    syncQuickNavSelect();
    syncCollapseUI();
    tooltip.sync();
  }

  syncCollapseUI();
  syncQuickNavSelect();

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

      const hasAuto = !isAutoplayDisabled(timeline.state) && getAutoplaySummary(timeline.autoplay).anyEnabled;
      tab.autoBadge.hidden = !hasAuto;
      const tabChallenge = timeline.state?.meta?.activeChallenge
        ? CHALLENGES[timeline.state.meta.activeChallenge]
        : null;
      tab.challengeBadge.hidden = !tabChallenge;
      if (tabChallenge) {
        tab.challengeBadge.textContent = tabChallenge.name;
      }

      const timelineCaps = getResourceCaps(timeline.state);
      const timelineEnergy = getEnergyContext(timeline.state);
      const timelineMorale = getMorale(timeline.state);
      const timelineMultipliers = getResourceMultipliers(timeline.state, { energy: timelineEnergy });
      const population = getPopulation(timeline.state);
      const idleSettlers = getIdleSettlers(timeline.state);
      const timelineRates = getResourceRates(timeline.state, {
        caps: timelineCaps,
        energy: timelineEnergy,
        morale: timelineMorale,
        multipliers: timelineMultipliers,
        population,
      });
      derivedByTimelineId.set(timeline.id, {
        caps: timelineCaps,
        rates: timelineRates,
        multipliers: timelineMultipliers,
        energy: timelineEnergy,
        morale: timelineMorale,
        population,
        idleSettlers,
      });
      const totalTechs = TECH_IDS.length;
      const researchedTechCount = TECH_IDS.filter((techId) =>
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
      for (const def of RESOURCE_LIST) {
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
        const brownoutSuffix = timelineEnergy.brownout
          ? ` · Power Brownout (${integerFormatter.format(Math.round(timelineEnergy.efficiency * 100))}%)`
          : '';
        setTooltipMaxStatus(tab.selectBtn, `Deficit: ${deficitList}${brownoutSuffix}`, 'deficit');
      } else if (timelineEnergy.brownout) {
        setTooltipMaxStatus(
          tab.selectBtn,
          `Power Brownout (${integerFormatter.format(Math.round(timelineEnergy.efficiency * 100))}% eff.)`,
          'capped',
        );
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
    setIconSlot(eraIconSlot, `era:${era.id}`);
    if (eraBadgeLabel.textContent !== era.label) {
      eraBadgeLabel.textContent = era.label;
    }

    const crestId = state.meta?.cosmetics?.crestId ?? 'none';
    const crestDef = COSMETIC_CRESTS[crestId];
    if (crestDef && crestId !== 'none' && crestDef.name) {
      setIconSlot(crestIconSlot, `crest:${crestId}`);
      if (crestBadgeLabel.textContent !== crestDef.name) {
        crestBadgeLabel.textContent = crestDef.name;
      }
      crestBadge.hidden = false;
    } else {
      setIconSlot(crestIconSlot, '');
      crestBadge.hidden = true;
    }

    const themeId = state.meta?.cosmetics?.themeId ?? 'obsidian';
    if (themeId && themeId !== 'obsidian') {
      shell.dataset.chronicleTheme = themeId;
    } else {
      delete shell.dataset.chronicleTheme;
    }

    activeTimelineLabel.textContent = activeTimeline.name;
    timelineRenameBtn.setAttribute('aria-label', `Rename ${activeTimeline.name}`);

    const activeClock = getGameClock(state);
    const seasonCtx = getSeasonalFoodContext(state);
    const festivalCtx = getFestivalContext(state);
    const clockDateText = formatGameDate(activeClock, { compact: true });
    if (timelineClockDate.textContent !== clockDateText) {
      timelineClockDate.textContent = clockDateText;
    }
    if (seasonCtx.active) {
      const foodDeltaPct = Math.round((seasonCtx.foodMultiplier - 1) * 100);
      const sign = foodDeltaPct >= 0 ? '+' : '';
      const shortSeason = seasonCtx.seasonName.slice(0, 3);
      const pillText = `${shortSeason} · ${seasonCtx.weatherName} (${sign}${integerFormatter.format(foodDeltaPct)}% Food)`;
      setIconSlot(seasonIconSlot, `season:${seasonCtx.seasonId}`);
      setIconSlot(weatherIconSlot, `weather:${seasonCtx.weatherId}`);
      if (seasonWeatherLabel.textContent !== pillText) {
        seasonWeatherLabel.textContent = pillText;
      }
      seasonWeatherPill.hidden = false;
      seasonWeatherPill.classList.toggle('is-harsh', foodDeltaPct < 0);
      seasonWeatherPill.classList.toggle('is-boon', foodDeltaPct > 0);
    } else {
      setIconSlot(seasonIconSlot, '');
      setIconSlot(weatherIconSlot, '');
      seasonWeatherPill.hidden = true;
      seasonWeatherPill.classList.remove('is-harsh', 'is-boon');
    }
    if (festivalCtx.active) {
      const remText = formatDuration(festivalCtx.remainingSeconds / speed);
      const festText = `Festival · ${remText}`;
      if (festivalPillLabel.textContent !== festText) {
        festivalPillLabel.textContent = festText;
      }
      festivalPill.hidden = false;
    } else {
      festivalPill.hidden = true;
    }

    const clockElapsedText = formatElapsed(activeClock.elapsedSeconds);
    if (timelineClockElapsed.textContent !== clockElapsedText) {
      timelineClockElapsed.textContent = clockElapsedText;
    }
    const weatherTooltipPart = seasonCtx.active
      ? ` · ${seasonCtx.weatherName} (Food ×${seasonCtx.foodMultiplier.toFixed(2)})`
      : '';
    const festivalTooltipPart = festivalCtx.active
      ? ` · Festival (+${Math.round(festivalCtx.moraleBonus * 100)}% Morale)`
      : '';
    const clockEffectText = `Year ${integerFormatter.format(activeClock.year)} · ${activeClock.seasonName}, Day ${activeClock.dayOfSeason} (Day ${activeClock.dayOfYear}/${DAYS_PER_YEAR})${weatherTooltipPart}${festivalTooltipPart}`;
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

    const autoplayDisabled = isAutoplayDisabled(state);
    if (autoplayDisabled !== lastAutoplayDisabled) {
      lastAutoplayDisabled = autoplayDisabled;
      shell.classList.toggle('is-ironman', autoplayDisabled);
      for (const toggle of domainAutoToggles) {
        toggle.checkbox.disabled = autoplayDisabled;
        toggle.label.classList.toggle('is-disabled', autoplayDisabled);
      }
    }
    const autoSummary = getAutoplaySummary(autoplay);
    allAutoCheckbox.disabled = autoplayDisabled;
    allAutoCheckbox.checked = !autoplayDisabled && autoSummary.allEnabled;
    allAutoCheckbox.indeterminate = !autoplayDisabled && autoSummary.partial;
    allAutoToggle.classList.toggle('is-active', !autoplayDisabled && autoSummary.allEnabled);
    allAutoToggle.classList.toggle('is-partial', !autoplayDisabled && autoSummary.partial);
    allAutoToggle.classList.toggle('is-disabled', autoplayDisabled);
    if (autoplayDisabled) {
      setTooltipStatus(
        allAutoToggle,
        'Disabled by Ironman challenge',
        'capped',
      );
    } else if (autoSummary.allEnabled) {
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
    const energy = activeDerived?.energy ?? getEnergyContext(state);
    const multipliers = activeDerived?.multipliers ?? getResourceMultipliers(state, { energy });
    const morale = activeDerived?.morale ?? getMorale(state);
    const population = activeDerived?.population ?? getPopulation(state);
    const idleSettlers = activeDerived?.idleSettlers ?? getIdleSettlers(state);
    const rates =
      activeDerived?.rates ?? getResourceRates(state, { caps, energy, morale, multipliers, population });
    const frameDerived = { caps, rates, multipliers, energy };
    const craftMultiplier = getCraftMultiplier(state, { energy });

    if (energy.unlocked && (energy.supply > 0 || energy.demand > 0)) {
      const netSign = energy.net >= 0 ? '+' : '−';
      const effSuffix = energy.brownout
        ? ` (${integerFormatter.format(Math.round(energy.efficiency * 100))}%)`
        : '';
      const powerText = `${netSign}${preciseAmountFormatter.format(Math.abs(energy.net))} W${effSuffix}`;
      setIconSlot(powerIconSlot, energy.brownout ? 'ui:brownout' : 'ui:power');
      if (powerGridLabel.textContent !== powerText) {
        powerGridLabel.textContent = powerText;
      }
      powerGridPill.hidden = false;
      powerGridPill.classList.toggle('is-brownout', energy.brownout);
    } else {
      powerGridPill.hidden = true;
      powerGridPill.classList.remove('is-brownout');
    }

    const activeChallenge = getActiveChallenge(state);
    if (activeChallenge) {
      const goalMet = isActiveChallengeGoalMet(state);
      const pillText = goalMet
        ? `${activeChallenge.name} · Goal Met`
        : activeChallenge.name;
      setIconSlot(challengeIconSlot, `challenge:${activeChallenge.id}`);
      if (challengePillLabel.textContent !== pillText) {
        challengePillLabel.textContent = pillText;
      }
      challengePill.hidden = false;
      challengePill.classList.toggle('is-ready', goalMet);
    } else {
      setIconSlot(challengeIconSlot, '');
      challengePill.hidden = true;
      challengePill.classList.remove('is-ready');
    }

    resourcesSidebar.update({ state, speed, caps, rates, frameDerived });
    settlementView.update({
      state,
      autoplay,
      speed,
      caps,
      rates,
      morale,
      population,
      idleSettlers,
      multipliers,
      frameDerived,
      filterEnabled,
    });
    industryView.update({
      state,
      autoplay,
      speed,
      caps,
      rates,
      craftMultiplier,
      frameDerived,
      filterEnabled,
    });
    researchView.update({ state, autoplay, speed, frameDerived });
    tradeView.update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled });
    faithView.update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled });
    spaceView.update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled });
    chronologyView.update({ state, autoplay, speed, caps, rates, frameDerived, filterEnabled });
    legacyView.update({ state, timelineId: activeTimeline.id });

    syncVisibility();
    activityPanel.render(activeTimeline.id);
  }

  function getTutorialTarget(targetId) {
    return findTutorialTarget(shell, targetId);
  }

  function hasHiddenAncestorOrSelf(node) {
    let cur = node;
    while (cur && cur !== shell) {
      if (cur.hidden) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  function revealTutorialTarget(targetId) {
    const target = getTutorialTarget(targetId);
    if (!target) {
      return null;
    }
    if (targetId === 'ui:savePanel' && savePanel.hidden) {
      openSavePanel();
    }

    if (activeTimelineId) {
      const toExpand = new Set();
      let cur = target;
      while (cur && cur !== shell) {
        const secId = cur.dataset?.sectionId;
        if (secId) {
          let chainId = secId;
          while (chainId) {
            if (isSectionCollapsed(chainId)) {
              toExpand.add(chainId);
            }
            chainId = collapsibleSections.get(chainId)?.parentId ?? null;
          }
        }
        cur = cur.parentNode;
      }
      if (toExpand.size > 0) {
        const next = { ...getCollapsedSectionsForTimeline(activeTimelineId) };
        for (const secId of toExpand) {
          delete next[secId];
        }
        setTimelineCollapsedSections(next);
      }
    }

    if (hasHiddenAncestorOrSelf(target) && isHideLockedOrMaxEnabled()) {
      setHideLockedOrMax(false);
    }

    if (shell.classList.contains('is-cinema-mode')) {
      const rect = target.getBoundingClientRect?.();
      const viewportHeight = globalThis.window?.innerHeight || 1080;
      const block = rect && rect.height > viewportHeight * 0.55 ? 'start' : 'center';
      target.scrollIntoView?.({ behavior: 'auto', block, inline: 'nearest' });
    } else {
      target.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }
    return target;
  }

  function setTutorialActive(active) {
    const isActive = Boolean(active);
    shell.classList.toggle('is-tutorial-active', isActive);
    tutorialBtn.classList.toggle('is-active', isActive);
    tutorialBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  function setCinemaMode(enabled) {
    const isCinema = Boolean(enabled);
    shell.classList.toggle('is-cinema-mode', isCinema);
    globalThis.document?.body?.classList?.toggle?.('is-cinema-mode', isCinema);
  }

  return {
    element: shell,
    update,
    recordEvents: activityPanel.recordEvents,
    clearAllActivityLogs: activityPanel.clearAll,
    showOfflineSummary: offlineBannerApi.showOfflineSummary,
    hideOfflineSummary: offlineBannerApi.hideOfflineSummary,
    showTabConflictNotice,
    hideTabConflictNotice,
    getTutorialTarget,
    revealTutorialTarget,
    setTutorialActive,
    setCinemaMode,
    openSavePanel,
    closeSavePanel,
    setHideLockedOrMax,
  };
}
