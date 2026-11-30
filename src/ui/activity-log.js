import {
  BUILDINGS,
  EXPEDITIONS,
  JOBS,
  RECIPES,
  TECHNOLOGIES,
} from '../engine/definitions.js';
import { getGameClock } from '../engine/simulation.js';
import { formatGameDate } from './format.js';

export const MAX_ACTIVITY_LOG_ENTRIES = 15;
export const ACTIVITY_FILTER_OPTIONS = Object.freeze(['all', 'autoplay', 'player']);

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

/**
 * Return the domain entity ID targeted by a simulation event, or null if unsupported.
 */
export function getEventTargetId(event) {
  if (!event || typeof event !== 'object') {
    return null;
  }
  switch (event.type) {
    case 'BUILDING_PURCHASED':
      return typeof event.buildingId === 'string' ? event.buildingId : null;
    case 'TECH_RESEARCHED':
      return typeof event.techId === 'string' ? event.techId : null;
    case 'JOB_ASSIGNED':
      return typeof event.jobId === 'string' ? event.jobId : null;
    case 'RECIPE_CRAFTED':
      return typeof event.recipeId === 'string' ? event.recipeId : null;
    case 'EXPEDITION_LAUNCHED':
      return typeof event.expeditionId === 'string' ? event.expeditionId : null;
    default:
      return null;
  }
}

function canCoalesceEntry(latest, event, source, targetId) {
  if (!latest) {
    return false;
  }
  if (latest.type !== event.type || latest.source !== source || latest.targetId !== targetId) {
    return false;
  }
  if (event.type === 'TECH_RESEARCHED') {
    return false;
  }
  if (event.type === 'JOB_ASSIGNED') {
    return Math.sign(latest.delta ?? 0) === Math.sign(event.delta ?? 0);
  }
  return true;
}

/**
 * Append simulation events to per-timeline activity logs (newest first),
 * coalescing consecutive identical actions and capping each log to `maxEntries`.
 * Returns a Set of modified timeline IDs.
 */
export function appendActivityEvents(
  logsByTimeline,
  events,
  snapshot,
  { maxEntries = MAX_ACTIVITY_LOG_ENTRIES } = {},
) {
  const changedTimelineIds = new Set();
  if (!logsByTimeline || !Array.isArray(events) || events.length === 0) {
    return changedTimelineIds;
  }

  const tickByTimelineId = new Map();
  for (const timeline of snapshot?.timelines ?? []) {
    if (timeline?.id) {
      tickByTimelineId.set(timeline.id, timeline.state?.tick ?? 0);
    }
  }

  for (const event of events) {
    const targetId = getEventTargetId(event);
    if (!targetId) {
      continue;
    }

    const timelineId = event.timelineId ?? snapshot?.activeTimelineId;
    if (!timelineId) {
      continue;
    }

    const source = event.source === 'autoplay' ? 'autoplay' : 'player';
    const tick =
      typeof event.tick === 'number' && Number.isFinite(event.tick)
        ? event.tick
        : (tickByTimelineId.get(timelineId) ?? 0);

    let entries = logsByTimeline.get(timelineId);
    if (!entries) {
      entries = [];
      logsByTimeline.set(timelineId, entries);
    }

    const latest = entries[0];
    if (canCoalesceEntry(latest, event, source, targetId)) {
      latest.repeatCount += 1;
      latest.tick = tick;
      if (event.type === 'BUILDING_PURCHASED') {
        latest.count = event.count;
      } else if (event.type === 'JOB_ASSIGNED') {
        latest.delta = (latest.delta ?? 0) + (event.delta ?? 0);
        latest.assigned = event.assigned;
      }
    } else {
      entries.unshift({
        type: event.type,
        source,
        targetId,
        tick,
        repeatCount: 1,
        count: event.count ?? null,
        delta: event.delta ?? null,
        assigned: event.assigned ?? null,
      });
      if (entries.length > maxEntries) {
        entries.length = maxEntries;
      }
    }

    changedTimelineIds.add(timelineId);
  }

  return changedTimelineIds;
}

/**
 * Filter activity log entries by source ('all', 'autoplay', or 'player').
 */
export function filterActivityEntries(entries, filter = 'all') {
  if (!Array.isArray(entries)) {
    return [];
  }
  if (filter === 'autoplay' || filter === 'player') {
    return entries.filter((entry) => entry?.source === filter);
  }
  return entries;
}

/**
 * Format an activity log entry for display with compact game date, source label, and message.
 */
export function formatActivityEntry(entry) {
  const dateText = formatGameDate(getGameClock({ tick: entry?.tick ?? 0 }), { compact: true });
  const source = entry?.source === 'autoplay' ? 'autoplay' : 'player';
  const sourceLabel = source === 'autoplay' ? 'Auto' : 'Manual';
  const repeatCount = entry?.repeatCount ?? 1;

  let message = '';
  switch (entry?.type) {
    case 'BUILDING_PURCHASED': {
      const name = BUILDINGS[entry.targetId]?.name ?? entry.targetId;
      const countText = integerFormatter.format(entry.count ?? 0);
      message =
        repeatCount > 1
          ? `Built ${name} ×${integerFormatter.format(repeatCount)} (#${countText})`
          : `Built ${name} (#${countText})`;
      break;
    }
    case 'TECH_RESEARCHED': {
      const name = TECHNOLOGIES[entry.targetId]?.name ?? entry.targetId;
      message = `Researched ${name}`;
      break;
    }
    case 'JOB_ASSIGNED': {
      const name = JOBS[entry.targetId]?.name ?? entry.targetId;
      const delta = entry.delta ?? 0;
      const sign = delta >= 0 ? '+' : '−';
      const assignedText = integerFormatter.format(entry.assigned ?? 0);
      message = `${name} ${sign}${integerFormatter.format(Math.abs(delta))} (${assignedText})`;
      break;
    }
    case 'RECIPE_CRAFTED': {
      const name = RECIPES[entry.targetId]?.name ?? entry.targetId;
      message = repeatCount > 1 ? `${name} ×${integerFormatter.format(repeatCount)}` : name;
      break;
    }
    case 'EXPEDITION_LAUNCHED': {
      const name = EXPEDITIONS[entry.targetId]?.name ?? entry.targetId;
      message = repeatCount > 1 ? `${name} ×${integerFormatter.format(repeatCount)}` : name;
      break;
    }
    default:
      message = '';
      break;
  }

  return {
    dateText,
    sourceLabel,
    source,
    message,
  };
}
