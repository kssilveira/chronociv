import { createDefaultAutoplay, createInitialState, tick } from '../engine/simulation.js';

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

  function stepTick() {
    const events = [];

    for (const timeline of timelines) {
      const queuedActions = pendingActionsByTimeline.get(timeline.id) ?? [];
      if (queuedActions.length > 0) {
        pendingActionsByTimeline.delete(timeline.id);
      }

      const result = tick(timeline.state, queuedActions, timeline.autoplay);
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

  return {
    getSnapshot,
    getActiveTimeline,
    createTimeline,
    selectTimeline,
    deleteTimeline,
    dispatch,
    setAutoplay,
    stepTick,
  };
}
