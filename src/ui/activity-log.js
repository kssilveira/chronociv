import {
  BUILDINGS,
  CHALLENGES,
  DOCTRINES,
  EPOCH_LEAPS,
  EPOCH_PERKS,
  EXPEDITIONS,
  JOBS,
  POLITIES,
  RECIPES,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  TICKS_PER_SEASON,
  TICKS_PER_YEAR,
  UPGRADES,
} from '../engine/definitions.js';
import { getGameClock } from '../engine/simulation.js';
import { formatGameDate } from './format.js';

export const MAX_ACTIVITY_LOG_ENTRIES = 15;
export const ACTIVITY_FILTER_OPTIONS = Object.freeze(['all', 'autoplay', 'player']);

const integerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});
const decimalFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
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
    case 'BUILDING_TOGGLED':
      return typeof event.buildingId === 'string' ? event.buildingId : null;
    case 'TECH_RESEARCHED':
      return typeof event.techId === 'string' ? event.techId : null;
    case 'SPACE_MISSION_COMPLETED':
      return typeof event.missionId === 'string' ? event.missionId : null;
    case 'UPGRADE_PURCHASED':
      return typeof event.upgradeId === 'string' ? event.upgradeId : null;
    case 'JOB_ASSIGNED':
      return typeof event.jobId === 'string' ? event.jobId : null;
    case 'RECIPE_CRAFTED':
      return typeof event.recipeId === 'string' ? event.recipeId : null;
    case 'EXPEDITION_LAUNCHED':
      return typeof event.expeditionId === 'string' ? event.expeditionId : null;
    case 'DOCTRINE_ADOPTED':
      return typeof event.doctrineId === 'string' ? event.doctrineId : null;
    case 'FESTIVAL_STARTED':
      return 'holdFestival';
    case 'FAITH_CONSECRATED':
      return 'consecrateFaith';
    case 'POLITY_DISCOVERED':
    case 'EMBASSY_BUILT':
    case 'TRADE_EXECUTED':
      return typeof event.polityId === 'string' ? event.polityId : null;
    case 'TIMELINE_RESET':
      return 'timelineReset';
    case 'EPOCH_PERK_PURCHASED':
      return typeof event.perkId === 'string' ? event.perkId : null;
    case 'CHALLENGE_STARTED':
    case 'CHALLENGE_COMPLETED':
    case 'CHALLENGE_ABANDONED':
      return typeof event.challengeId === 'string' ? event.challengeId : null;
    case 'EPOCH_LEAPED':
      return typeof event.leapId === 'string' ? event.leapId : null;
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
  if (
    event.type === 'TECH_RESEARCHED' ||
    event.type === 'SPACE_MISSION_COMPLETED' ||
    event.type === 'UPGRADE_PURCHASED' ||
    event.type === 'DOCTRINE_ADOPTED' ||
    event.type === 'POLITY_DISCOVERED' ||
    event.type === 'TIMELINE_RESET' ||
    event.type === 'EPOCH_PERK_PURCHASED' ||
    event.type === 'CHALLENGE_STARTED' ||
    event.type === 'CHALLENGE_COMPLETED' ||
    event.type === 'CHALLENGE_ABANDONED' ||
    event.type === 'EPOCH_LEAPED'
  ) {
    return false;
  }
  if (event.type === 'JOB_ASSIGNED') {
    return Math.sign(latest.delta ?? 0) === Math.sign(event.delta ?? 0);
  }
  if (event.type === 'BUILDING_TOGGLED') {
    return (
      (latest.reason ?? null) === (event.reason ?? null) &&
      Math.sign(latest.delta ?? 0) === Math.sign(event.delta ?? 0)
    );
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
      latest.repeatCount +=
        event.type === 'RECIPE_CRAFTED' ||
        event.type === 'EXPEDITION_LAUNCHED' ||
        event.type === 'TRADE_EXECUTED'
          ? (event.count ?? 1)
          : 1;
      latest.tick = tick;
      if (event.type === 'BUILDING_PURCHASED' || event.type === 'EMBASSY_BUILT') {
        latest.count = event.count;
      } else if (event.type === 'JOB_ASSIGNED') {
        latest.delta = (latest.delta ?? 0) + (event.delta ?? 0);
        latest.assigned = event.assigned;
      } else if (event.type === 'BUILDING_TOGGLED') {
        latest.delta = (latest.delta ?? 0) + (event.delta ?? 0);
        latest.active = event.active;
        latest.owned = event.owned;
      } else if (event.type === 'FAITH_CONSECRATED') {
        latest.devotionGained = (latest.devotionGained ?? 0) + (event.devotionGained ?? 0);
        latest.devotion = event.devotion;
      }
    } else {
      entries.unshift({
        type: event.type,
        source,
        targetId,
        tick,
        repeatCount:
          event.type === 'RECIPE_CRAFTED' ||
          event.type === 'EXPEDITION_LAUNCHED' ||
          event.type === 'TRADE_EXECUTED'
            ? (event.count ?? 1)
            : 1,
        count: event.count ?? null,
        delta: event.delta ?? null,
        assigned: event.assigned ?? null,
        active: event.active ?? null,
        owned: event.owned ?? null,
        reason: event.reason ?? null,
        devotionGained: event.devotionGained ?? null,
        devotion: event.devotion ?? null,
        legacyGained: event.legacyGained ?? null,
        resets: event.resets ?? null,
        carryOverFraction: event.carryOverFraction ?? null,
        carriedResourceCount: event.carriedResourceCount ?? null,
        ticksLeaped: event.ticksLeaped ?? null,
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
    case 'BUILDING_TOGGLED': {
      const name = BUILDINGS[entry.targetId]?.name ?? entry.targetId;
      const delta = entry.delta ?? 0;
      const sign = delta >= 0 ? '+' : '−';
      const activeText = integerFormatter.format(entry.active ?? 0);
      const ownedText = integerFormatter.format(entry.owned ?? 0);
      if (entry.reason === 'starved') {
        message = `${name} starved ${sign}${integerFormatter.format(Math.abs(delta))} (${activeText}/${ownedText} on)`;
      } else {
        message = `${name} ${sign}${integerFormatter.format(Math.abs(delta))} (${activeText}/${ownedText} on)`;
      }
      break;
    }
    case 'TECH_RESEARCHED': {
      const name = TECHNOLOGIES[entry.targetId]?.name ?? entry.targetId;
      message = `Researched ${name}`;
      break;
    }
    case 'SPACE_MISSION_COMPLETED': {
      const name = SPACE_MISSIONS[entry.targetId]?.name ?? entry.targetId;
      message = `Completed ${name}`;
      break;
    }
    case 'UPGRADE_PURCHASED': {
      const name = UPGRADES[entry.targetId]?.name ?? entry.targetId;
      message = `Upgraded ${name}`;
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
    case 'DOCTRINE_ADOPTED': {
      const name = DOCTRINES[entry.targetId]?.name ?? entry.targetId;
      message = `Adopted ${name}`;
      break;
    }
    case 'FESTIVAL_STARTED': {
      message = repeatCount > 1 ? `Held Festival ×${integerFormatter.format(repeatCount)}` : 'Held Festival';
      break;
    }
    case 'FAITH_CONSECRATED': {
      const gained = decimalFormatter.format(entry.devotionGained ?? 0);
      message =
        repeatCount > 1
          ? `Consecrated Faith ×${integerFormatter.format(repeatCount)} (+${gained} Devotion)`
          : `Consecrated Faith (+${gained} Devotion)`;
      break;
    }
    case 'POLITY_DISCOVERED': {
      const name = POLITIES[entry.targetId]?.name ?? entry.targetId;
      message = `Discovered ${name}`;
      break;
    }
    case 'EMBASSY_BUILT': {
      const name = POLITIES[entry.targetId]?.name ?? entry.targetId;
      const countText = integerFormatter.format(entry.count ?? 0);
      message =
        repeatCount > 1
          ? `Built ${name} Embassy ×${integerFormatter.format(repeatCount)} (#${countText})`
          : `Built ${name} Embassy (#${countText})`;
      break;
    }
    case 'TRADE_EXECUTED': {
      const name = POLITIES[entry.targetId]?.name ?? entry.targetId;
      message =
        repeatCount > 1
          ? `Traded with ${name} ×${integerFormatter.format(repeatCount)}`
          : `Traded with ${name}`;
      break;
    }
    case 'TIMELINE_RESET': {
      const gained = integerFormatter.format(entry.legacyGained ?? 0);
      const resetNum = integerFormatter.format(entry.resets ?? 0);
      const carryPct = Math.round((entry.carryOverFraction ?? 0) * 1000) / 10;
      const carrySuffix = carryPct > 0 ? ` · Carry-over ${decimalFormatter.format(carryPct)}%` : '';
      message = `Timeline Reset #${resetNum} (+${gained} Legacy)${carrySuffix}`;
      break;
    }
    case 'EPOCH_LEAPED': {
      const def = EPOCH_LEAPS[entry.targetId];
      const name = def?.name ?? entry.targetId;
      const ticks = entry.ticksLeaped ?? def?.leapTicks ?? 0;
      let durationText = def?.durationLabel ?? '';
      if (!durationText && ticks > 0) {
        if (ticks >= TICKS_PER_YEAR) {
          const years = Math.round((ticks / TICKS_PER_YEAR) * 10) / 10;
          durationText = `${years}y`;
        } else if (ticks >= TICKS_PER_SEASON) {
          const seasons = Math.round((ticks / TICKS_PER_SEASON) * 10) / 10;
          durationText = `${seasons}s`;
        } else {
          durationText = `${integerFormatter.format(ticks)} ticks`;
        }
      }
      message = durationText ? `Epoch Leap: ${name} (+${durationText})` : `Epoch Leap: ${name}`;
      break;
    }
    case 'EPOCH_PERK_PURCHASED': {
      const name = EPOCH_PERKS[entry.targetId]?.name ?? entry.targetId;
      message = `Unlocked Epoch Perk: ${name}`;
      break;
    }
    case 'CHALLENGE_STARTED': {
      const name = CHALLENGES[entry.targetId]?.name ?? entry.targetId;
      message = `Started Challenge: ${name}`;
      break;
    }
    case 'CHALLENGE_COMPLETED': {
      const name = CHALLENGES[entry.targetId]?.name ?? entry.targetId;
      const gained = entry.legacyGained ?? 0;
      message =
        gained > 0
          ? `Completed Challenge: ${name} (+${integerFormatter.format(gained)} Legacy)`
          : `Completed Challenge: ${name}`;
      break;
    }
    case 'CHALLENGE_ABANDONED': {
      const name = CHALLENGES[entry.targetId]?.name ?? entry.targetId;
      message = `Abandoned Challenge: ${name}`;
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
