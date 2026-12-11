import { createGameLoop } from './loop.js';

/**
 * Create a message dispatcher that runs a fixed-timestep game loop inside a
 * Web Worker and forwards snapshots back to the main thread.
 */
export function createWorkerMessageHandler({
  postMessage,
  loopFactory = createGameLoop,
  loopOptions = {},
} = {}) {
  let loop = null;

  function handleMessage(message) {
    if (!message || typeof message !== 'object') {
      return;
    }

    switch (message.type) {
      case 'INIT':
        loop?.stop();
        loop = loopFactory({
          ...loopOptions,
          initialWorkspace: message.workspace,
          initialOfflineMs: message.initialOfflineMs ?? 0,
          onSnapshot(snapshot, events, meta) {
            postMessage({
              type: 'SNAPSHOT',
              snapshot,
              events,
              ticksRun: meta.ticksRun,
              immediate: meta.immediate,
              offlineReport: meta.offlineReport ?? null,
            });
          },
        });
        if (message.backgrounded) {
          loop.setBackground(true);
        }
        loop.start();
        break;
      case 'STOP':
        loop?.stop();
        loop = null;
        break;
      case 'DISPATCH':
        loop?.dispatch(message.action, message.timelineId);
        break;
      case 'SET_AUTOPLAY':
        loop?.setAutoplay(message.autoplay, message.timelineId);
        break;
      case 'SET_AUTOPLAY_FLAG':
        loop?.setAutoplayFlag(message.section, message.key, message.enabled, message.timelineId);
        break;
      case 'SET_ALL_AUTOPLAY':
        loop?.setAllAutoplay(message.enabled, message.timelineId);
        break;
      case 'SET_SPEED':
        loop?.setTimelineSpeed(message.speed, message.timelineId);
        break;
      case 'CREATE_TIMELINE':
        loop?.createTimeline(message.name);
        break;
      case 'FAST_FORWARD_TICKS':
        loop?.fastForwardTimelineTicks(message.ticks, message.timelineId);
        break;
      case 'SELECT_TIMELINE':
        loop?.selectTimeline(message.timelineId);
        break;
      case 'DELETE_TIMELINE':
        loop?.deleteTimeline(message.timelineId);
        break;
      case 'RENAME_TIMELINE':
        loop?.renameTimeline(message.timelineId, message.name);
        break;
      case 'REPLACE_WORKSPACE':
        loop?.replaceWorkspace(message.workspace);
        break;
      case 'SET_BACKGROUND':
        loop?.setBackground(message.backgrounded);
        break;
      case 'WAKE':
        loop?.wake();
        break;
      default:
        break;
    }
  }

  return { handleMessage };
}

if (
  typeof self !== 'undefined' &&
  typeof WorkerGlobalScope !== 'undefined' &&
  self instanceof WorkerGlobalScope
) {
  const handler = createWorkerMessageHandler({
    postMessage: (message) => self.postMessage(message),
  });
  self.addEventListener('message', (event) => {
    handler.handleMessage(event.data);
  });
}
