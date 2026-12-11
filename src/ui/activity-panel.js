import {
  ACTIVITY_FILTER_OPTIONS,
  appendActivityEvents,
  filterActivityEntries,
  formatActivityEntry,
} from './activity-log.js';
import { el, setTutorialTarget } from './dom.js';

const ACTIVITY_FILTER_LABELS = {
  all: 'All',
  autoplay: 'Auto',
  player: 'Manual',
};

/**
 * Create the collapsible per-timeline Activity Log panel with source filters and clear control.
 */
export function createActivityPanel({ createCollapsibleHeader, registerCollapsibleSection }) {
  const logsByTimeline = new Map();
  const versionByTimeline = new Map();
  let currentTimelineId = null;
  let activityFilter = 'all';
  let renderedTimelineId = null;
  let renderedVersion = -1;
  let renderedFilter = null;

  const section = el('section', 'panel activity-panel');
  section.setAttribute('aria-labelledby', 'activity-heading');
  setTutorialTarget(section, 'section:activityLog');
  const { heading, button: collapseBtn } = createCollapsibleHeader({
    id: 'activityLog',
    headingTag: 'h2',
    headingClass: 'panel-heading',
    headingId: 'activity-heading',
    titleClass: 'panel-title',
    titleText: 'Activity Log',
    toggleClass: 'panel-collapse-toggle',
    iconId: 'nav:activity',
  });
  const body = el('div', 'panel-body activity-body');
  registerCollapsibleSection({
    id: 'activityLog',
    root: section,
    button: collapseBtn,
    body,
  });

  const toolbar = el('div', 'activity-toolbar');
  const filtersGroup = el('div', 'activity-filters');
  filtersGroup.setAttribute('role', 'group');
  filtersGroup.setAttribute('aria-label', 'Filter activity log');

  const filterButtons = new Map();
  for (const option of ACTIVITY_FILTER_OPTIONS) {
    const btn = el('button', 'activity-filter-btn', ACTIVITY_FILTER_LABELS[option] ?? option);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', option === activityFilter ? 'true' : 'false');
    if (option === activityFilter) {
      btn.classList.add('is-active');
    }
    btn.addEventListener('click', () => {
      if (activityFilter === option) return;
      activityFilter = option;
      render(currentTimelineId, true);
    });
    filterButtons.set(option, btn);
    filtersGroup.append(btn);
  }

  const clearBtn = el('button', 'activity-clear-btn', 'Clear');
  clearBtn.type = 'button';
  clearBtn.setAttribute('aria-label', 'Clear activity log');
  clearBtn.disabled = true;
  clearBtn.addEventListener('click', () => {
    if (!currentTimelineId) return;
    logsByTimeline.delete(currentTimelineId);
    versionByTimeline.set(currentTimelineId, (versionByTimeline.get(currentTimelineId) ?? 0) + 1);
    render(currentTimelineId, true);
  });

  toolbar.append(filtersGroup, clearBtn);

  const list = el('ul', 'activity-list');
  list.setAttribute('role', 'log');
  list.setAttribute('aria-live', 'off');
  list.setAttribute('aria-label', 'Recent timeline events');
  list.hidden = true;

  const emptyEl = el(
    'p',
    'activity-empty',
    'No activity yet — take an action or enable Auto to see events here.',
  );

  body.append(toolbar, list, emptyEl);
  section.append(heading, body);

  function recordEvents(events, snapshot) {
    if (!Array.isArray(events) || events.length === 0) {
      return;
    }
    const changedIds = appendActivityEvents(logsByTimeline, events, snapshot);
    for (const id of changedIds) {
      versionByTimeline.set(id, (versionByTimeline.get(id) ?? 0) + 1);
    }
  }

  function render(timelineId, force = false) {
    currentTimelineId = timelineId;
    const currentVersion = versionByTimeline.get(timelineId) ?? 0;
    if (
      !force &&
      renderedTimelineId === timelineId &&
      renderedVersion === currentVersion &&
      renderedFilter === activityFilter
    ) {
      return;
    }

    renderedTimelineId = timelineId;
    renderedVersion = currentVersion;
    renderedFilter = activityFilter;

    for (const [option, btn] of filterButtons.entries()) {
      const isSelected = option === activityFilter;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }

    const allEntries = logsByTimeline.get(timelineId) ?? [];
    clearBtn.disabled = allEntries.length === 0;

    const visibleEntries = filterActivityEntries(allEntries, activityFilter);
    if (visibleEntries.length === 0) {
      list.replaceChildren();
      list.hidden = true;
      emptyEl.hidden = false;
      if (activityFilter === 'autoplay') {
        emptyEl.textContent = 'No autoplay activity yet.';
      } else if (activityFilter === 'player') {
        emptyEl.textContent = 'No manual activity yet.';
      } else {
        emptyEl.textContent =
          'No activity yet — take an action or enable Auto to see events here.';
      }
      return;
    }

    const items = [];
    for (const entry of visibleEntries) {
      const formatted = formatActivityEntry(entry);
      const item = el('li', 'activity-item');
      const timeEl = el('span', 'activity-time', formatted.dateText);
      const sourceEl = el(
        'span',
        `activity-source is-${formatted.source}`,
        formatted.sourceLabel,
      );
      const textEl = el('span', 'activity-text', formatted.message);
      item.append(timeEl, sourceEl, textEl);
      items.push(item);
    }

    list.replaceChildren(...items);
    list.hidden = false;
    emptyEl.hidden = true;
  }

  function deleteTimeline(timelineId) {
    logsByTimeline.delete(timelineId);
    versionByTimeline.delete(timelineId);
  }

  function clearAll() {
    logsByTimeline.clear();
    versionByTimeline.clear();
    if (currentTimelineId) {
      render(currentTimelineId, true);
    }
  }

  return {
    element: section,
    recordEvents,
    render,
    deleteTimeline,
    clearAll,
  };
}
