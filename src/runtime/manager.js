import { createDefaultAutoplay, createInitialState, tick } from '../engine/simulation.js';

export const DEFAULT_TIMELINE_SPEED = 1;
export const TIMELINE_SPEED_OPTIONS = Object.freeze([1, 2, 5, 10, 100]);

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
    name: timeline.name,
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

  function createTimeline() {
    const num = nextNumber;
    nextNumber += 1;

    const timeline = {
      id: `timeline-${num}`,
      name: `Timeline ${num}`,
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

      for (let step = 0; step < timeline.speed; step += 1) {
        const stepActions = step === 0 ? queuedActions : [];
        const result = tick(timeline.state, stepActions, timeline.autoplay);
        timeline.state = result.state;
        for (const event of result.events) {
          events.push({
            ...event,
            timelineId: timeline.id,
          });
        }
      }
    }

    return {
      snapshot: getSnapshot(),
      events,
    };
  }

  return {
    getSnapshot,
    getActiveTimeline,
    createTimeline,
    selectTimeline,
    deleteTimeline,
    dispatch,
    setAutoplay,
    setAutoplayFlag,
    setTimelineSpeed,
    stepTick,
  };
}
