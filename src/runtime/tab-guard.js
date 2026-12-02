import { TIMELINES_STORAGE_KEY } from './storage.js';

function createTabId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Guard multi-tab localStorage saves by detecting when another browser tab claims
 * ownership or writes to `storageKey`, preventing older tabs from silently clobbering saves.
 */
export function createTabGuard({
  channelName = 'chronociv:tabs',
  storageKey = TIMELINES_STORAGE_KEY,
  onConflict,
  onReclaim,
  BroadcastChannelCtor = globalThis.BroadcastChannel,
  targetWindow = typeof window !== 'undefined' ? window : null,
} = {}) {
  const tabId = createTabId();
  let superseded = false;
  let channel = null;

  function markSuperseded() {
    if (superseded) return;
    superseded = true;
    onConflict?.();
  }

  function handleChannelMessage(event) {
    const data = event?.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'CLAIM' && data.tabId && data.tabId !== tabId) {
      markSuperseded();
    }
  }

  function handleStorageEvent(event) {
    if (!event || event.key !== storageKey || superseded) return;
    markSuperseded();
  }

  if (typeof BroadcastChannelCtor === 'function') {
    try {
      channel = new BroadcastChannelCtor(channelName);
      if (typeof channel.addEventListener === 'function') {
        channel.addEventListener('message', handleChannelMessage);
      } else {
        channel.onmessage = handleChannelMessage;
      }
    } catch {
      channel = null;
    }
  }

  if (targetWindow && typeof targetWindow.addEventListener === 'function') {
    targetWindow.addEventListener('storage', handleStorageEvent);
  }

  function claim() {
    const wasSuperseded = superseded;
    superseded = false;
    try {
      channel?.postMessage({ type: 'CLAIM', tabId });
    } catch {
      // Ignore closed/unsupported BroadcastChannel failures.
    }
    if (wasSuperseded) {
      onReclaim?.();
    }
  }

  function isSuperseded() {
    return superseded;
  }

  function destroy() {
    if (channel) {
      try {
        if (typeof channel.removeEventListener === 'function') {
          channel.removeEventListener('message', handleChannelMessage);
        } else {
          channel.onmessage = null;
        }
        channel.close?.();
      } catch {
        // Ignore teardown errors.
      }
      channel = null;
    }
    if (targetWindow && typeof targetWindow.removeEventListener === 'function') {
      targetWindow.removeEventListener('storage', handleStorageEvent);
    }
  }

  claim();

  return {
    tabId,
    isSuperseded,
    claim,
    destroy,
  };
}
