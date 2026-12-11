import { ACHIEVEMENTS, RESOURCES, TICK_DURATION_MS, TICKS_PER_SECOND } from '../engine/definitions.js';
import { roundResource } from '../engine/math.js';
import {
  createDefaultAutoplay,
  createInitialState,
  fastForward as fastForwardState,
  getSettlementEra,
  stepTicks,
} from '../engine/simulation.js';

export const DEFAULT_TIMELINE_SPEED = 1;
export const TIMELINE_SPEED_OPTIONS = Object.freeze([1, 2, 5, 10, 100]);
export const MAX_TIMELINE_NAME_LENGTH = 40;

/**
 * Normalize a candidate timeline name by collapsing whitespace, trimming,
 * and clamping to MAX_TIMELINE_NAME_LENGTH, or return null if empty/invalid.
 */
export function sanitizeTimelineName(name) {
  if (typeof name !== 'string') {
    return null;
  }
  const normalized = name.replace(/\s+/g, ' ').trim();
  if (normalized === '') {
    return null;
  }
  const clamped = normalized.slice(0, MAX_TIMELINE_NAME_LENGTH).trim();
  return clamped === '' ? null : clamped;
}

/**
 * Return true if `speed` is a supported timeline speed multiplier.
 */
export function isValidTimelineSpeed(speed) {
  return TIMELINE_SPEED_OPTIONS.includes(speed);
}

/**
 * Return `speed` if valid, otherwise `DEFAULT_TIMELINE_SPEED`.
 */
export function sanitizeTimelineSpeed(speed) {
  return isValidTimelineSpeed(speed) ? speed : DEFAULT_TIMELINE_SPEED;
}

/**
 * Create a fresh single-timeline workspace payload.
 */
export function createInitialWorkspace() {
  return {
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        state: createInitialState(),
        autoplay: createDefaultAutoplay(),
        speed: DEFAULT_TIMELINE_SPEED,
      },
    ],
  };
}

function cloneTimeline(timeline) {
  return {
    id: timeline.id,
    name: sanitizeTimelineName(timeline.name) ?? timeline.name,
    state: structuredClone(timeline.state),
    autoplay: structuredClone(timeline.autoplay),
    speed: sanitizeTimelineSpeed(timeline.speed),
  };
}

/**
 * Manage multiple concurrent parallel timelines, per-timeline action queues,
 * and simultaneous fixed-timestep simulation.
 */
export function createTimelineManager(initialWorkspace = createInitialWorkspace()) {
  const source = initialWorkspace ?? createInitialWorkspace();
  const timelines = Array.isArray(source.timelines) && source.timelines.length > 0
    ? source.timelines.map(cloneTimeline)
    : createInitialWorkspace().timelines;

  let activeTimelineId = timelines.some((t) => t.id === source.activeTimelineId)
    ? source.activeTimelineId
    : timelines[0].id;

  let maxSuffix = 0;
  for (const timeline of timelines) {
    const match = /^timeline-(\d+)$/.exec(timeline.id);
    if (match) {
      const parsedNum = Number(match[1]);
      if (Number.isInteger(parsedNum) && parsedNum > maxSuffix) {
        maxSuffix = parsedNum;
      }
    }
  }
  const minNextNumber = Math.max(timelines.length + 1, maxSuffix + 1);
  let nextNumber = Number.isInteger(source.nextNumber) && source.nextNumber >= minNextNumber
    ? source.nextNumber
    : minNextNumber;

  const pendingActionsByTimeline = new Map();

  function findTimeline(timelineId) {
    return timelines.find((t) => t.id === timelineId) ?? null;
  }

  function getSnapshot() {
    return {
      version: 1,
      activeTimelineId,
      nextNumber,
      timelines: timelines.map((t) => ({
        id: t.id,
        name: t.name,
        state: t.state,
        autoplay: t.autoplay,
        speed: t.speed,
      })),
    };
  }

  function getActiveTimeline() {
    return findTimeline(activeTimelineId) ?? timelines[0];
  }

  function createTimeline(name = null) {
    const num = nextNumber;
    nextNumber += 1;
    const resolvedName = sanitizeTimelineName(name) ?? `Timeline ${num}`;

    const timeline = {
      id: `timeline-${num}`,
      name: resolvedName,
      state: createInitialState(),
      autoplay: createDefaultAutoplay(),
      speed: DEFAULT_TIMELINE_SPEED,
    };
    timelines.push(timeline);
    activeTimelineId = timeline.id;
    return timeline;
  }

  function selectTimeline(timelineId) {
    if (!findTimeline(timelineId)) {
      return false;
    }
    activeTimelineId = timelineId;
    return true;
  }

  function deleteTimeline(timelineId) {
    if (timelines.length <= 1) {
      return false;
    }
    const index = timelines.findIndex((t) => t.id === timelineId);
    if (index === -1) {
      return false;
    }

    timelines.splice(index, 1);
    pendingActionsByTimeline.delete(timelineId);

    if (activeTimelineId === timelineId) {
      activeTimelineId = timelines[Math.min(index, timelines.length - 1)].id;
    }
    return true;
  }

  function renameTimeline(timelineId, name) {
    const timeline = findTimeline(timelineId);
    if (!timeline) {
      return false;
    }
    const sanitized = sanitizeTimelineName(name);
    if (!sanitized) {
      return false;
    }
    timeline.name = sanitized;
    return true;
  }

  function replaceWorkspace(nextWorkspace) {
    if (!nextWorkspace || !Array.isArray(nextWorkspace.timelines) || nextWorkspace.timelines.length === 0) {
      return false;
    }
    const clonedTimelines = nextWorkspace.timelines.map(cloneTimeline);
    timelines.splice(0, timelines.length, ...clonedTimelines);
    pendingActionsByTimeline.clear();

    activeTimelineId = timelines.some((t) => t.id === nextWorkspace.activeTimelineId)
      ? nextWorkspace.activeTimelineId
      : timelines[0].id;

    let maxNum = 0;
    for (const timeline of timelines) {
      const match = /^timeline-(\d+)$/.exec(timeline.id);
      if (match) {
        const parsedNum = Number(match[1]);
        if (Number.isInteger(parsedNum) && parsedNum > maxNum) {
          maxNum = parsedNum;
        }
      }
    }
    const minNext = Math.max(timelines.length + 1, maxNum + 1);
    nextNumber =
      Number.isInteger(nextWorkspace.nextNumber) && nextWorkspace.nextNumber >= minNext
        ? nextWorkspace.nextNumber
        : minNext;
    return true;
  }

  function dispatch(action, timelineId = activeTimelineId) {
    if (!findTimeline(timelineId)) {
      return;
    }
    let queue = pendingActionsByTimeline.get(timelineId);
    if (!queue) {
      queue = [];
      pendingActionsByTimeline.set(timelineId, queue);
    }
    queue.push(action);
  }

  function setAutoplay(nextAutoplay, timelineId = activeTimelineId) {
    const timeline = findTimeline(timelineId);
    if (!timeline) {
      return false;
    }
    timeline.autoplay = nextAutoplay;
    return true;
  }

  function setAutoplayFlag(section, key, enabled, timelineId = activeTimelineId) {
    const timeline = findTimeline(timelineId);
    if (!timeline) {
      return false;
    }
    timeline.autoplay = {
      ...timeline.autoplay,
      [section]: {
        ...timeline.autoplay?.[section],
        [key]: Boolean(enabled),
      },
    };
    return true;
  }

  function setAllAutoplay(enabled, timelineId = activeTimelineId) {
    const timeline = findTimeline(timelineId);
    if (!timeline) {
      return false;
    }
    timeline.autoplay = createDefaultAutoplay(Boolean(enabled));
    return true;
  }

  function setTimelineSpeed(speed, timelineId = activeTimelineId) {
    if (!isValidTimelineSpeed(speed)) {
      return false;
    }
    const timeline = findTimeline(timelineId);
    if (!timeline) {
      return false;
    }
    timeline.speed = speed;
    return true;
  }

  function stepTick() {
    const events = [];

    for (const timeline of timelines) {
      const queuedActions = pendingActionsByTimeline.get(timeline.id) ?? [];
      if (queuedActions.length > 0) {
        pendingActionsByTimeline.delete(timeline.id);
      }

      const result = stepTicks(timeline.state, timeline.speed, queuedActions, timeline.autoplay, {
        includeTick: true,
      });
      timeline.state = result.state;
      for (const event of result.events) {
        events.push({
          ...event,
          timelineId: timeline.id,
        });
      }
    }

    return {
      snapshot: getSnapshot(),
      events,
    };
  }

  function fastForward(elapsedMs) {
    if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
      return null;
    }

    const baseTicks = Math.floor(elapsedMs / TICK_DURATION_MS);
    if (baseTicks <= 0) {
      return null;
    }

    const timelineReports = [];
    for (const timeline of timelines) {
      const totalTicks = baseTicks * timeline.speed;
      const beforeResources = { ...timeline.state.resources };
      const eraBefore = getSettlementEra(timeline.state);
      const beforeAchievements = { ...(timeline.state.meta?.achievements ?? {}) };
      const result = fastForwardState(timeline.state, totalTicks, timeline.autoplay);
      timeline.state = result.state;
      const eraAfter = getSettlementEra(timeline.state);
      const achievementsUnlocked = Object.keys(ACHIEVEMENTS).filter(
        (id) => timeline.state.meta?.achievements?.[id] === true && beforeAchievements[id] !== true,
      );

      const resourceDeltas = {};
      for (const resourceId of Object.keys(RESOURCES)) {
        const before = beforeResources[resourceId] ?? 0;
        const after = timeline.state.resources?.[resourceId] ?? 0;
        const rawDelta = after - before;
        if (Math.abs(rawDelta) > 1e-6) {
          const rounded = roundResource(rawDelta);
          if (rounded !== 0) {
            resourceDeltas[resourceId] = rounded;
          }
        }
      }

      timelineReports.push({
        id: timeline.id,
        name: timeline.name,
        speed: timeline.speed,
        ticksSimulated: result.ticksSimulated,
        simulatedSeconds: result.ticksSimulated / TICKS_PER_SECOND,
        resourceDeltas,
        buildings: result.summary.buildings,
        technologies: result.summary.technologies,
        spaceMissions: result.summary.spaceMissions,
        upgrades: result.summary.upgrades,
        jobs: result.summary.jobs,
        recipes: result.summary.recipes,
        expeditions: result.summary.expeditions,
        doctrines: result.summary.doctrines,
        festivals: result.summary.festivals,
        consecrations: result.summary.consecrations,
        devotionGained: result.summary.devotionGained,
        polities: result.summary.polities,
        embassies: result.summary.embassies,
        trades: result.summary.trades,
        eraBefore,
        eraAfter,
        achievementsUnlocked,
      });
    }

    return {
      snapshot: getSnapshot(),
      report: {
        elapsedMs,
        elapsedSeconds: elapsedMs / 1000,
        activeTimelineId,
        timelines: timelineReports,
      },
    };
  }

  function fastForwardTimelineTicks(ticks, timelineId = activeTimelineId) {
    if (typeof ticks !== 'number' || !Number.isFinite(ticks)) {
      return null;
    }
    const safeTicks = Math.floor(ticks);
    if (safeTicks <= 0) {
      return null;
    }
    const timeline = findTimeline(timelineId);
    if (!timeline) {
      return null;
    }

    const events = [];
    let remaining = safeTicks;
    const queuedActions = pendingActionsByTimeline.get(timeline.id) ?? [];
    if (queuedActions.length > 0) {
      pendingActionsByTimeline.delete(timeline.id);
      const stepRes = stepTicks(timeline.state, 1, queuedActions, timeline.autoplay, {
        includeTick: true,
      });
      timeline.state = stepRes.state;
      for (const event of stepRes.events) {
        events.push({
          ...event,
          timelineId: timeline.id,
        });
      }
      remaining -= 1;
    }

    if (remaining > 0) {
      const ffRes = fastForwardState(timeline.state, remaining, timeline.autoplay);
      timeline.state = ffRes.state;
    }

    return {
      snapshot: getSnapshot(),
      events,
      ticksSimulated: safeTicks,
      timelineId: timeline.id,
    };
  }

  return {
    getSnapshot,
    getActiveTimeline,
    createTimeline,
    selectTimeline,
    deleteTimeline,
    renameTimeline,
    replaceWorkspace,
    dispatch,
    setAutoplay,
    setAutoplayFlag,
    setAllAutoplay,
    setTimelineSpeed,
    stepTick,
    fastForward,
    fastForwardTimelineTicks,
  };
}
