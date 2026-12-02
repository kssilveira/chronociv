import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMELINES_STORAGE_KEY } from '../src/runtime/storage.js';
import { createTabGuard } from '../src/runtime/tab-guard.js';

function createMockBroadcastChannelBus() {
  const channels = new Map();

  return class MockBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.listeners = new Set();
      this.closed = false;
      if (!channels.has(name)) {
        channels.set(name, new Set());
      }
      channels.get(name).add(this);
    }

    addEventListener(type, fn) {
      if (type === 'message') this.listeners.add(fn);
    }

    removeEventListener(type, fn) {
      if (type === 'message') this.listeners.delete(fn);
    }

    postMessage(data) {
      if (this.closed) return;
      for (const peer of channels.get(this.name) ?? []) {
        if (peer === this || peer.closed) continue;
        const event = { data: structuredClone(data) };
        for (const fn of peer.listeners) {
          fn(event);
        }
      }
    }

    close() {
      this.closed = true;
      channels.get(this.name)?.delete(this);
    }
  };
}

function createMockWindow() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, event) {
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
  };
}

test('createTabGuard detects BroadcastChannel claims, storage events, and allows reclaiming ownership', () => {
  const MockBC = createMockBroadcastChannelBus();
  const win1 = createMockWindow();
  const win2 = createMockWindow();

  let conflicts1 = 0;
  let reclaims1 = 0;
  let conflicts2 = 0;

  const guard1 = createTabGuard({
    BroadcastChannelCtor: MockBC,
    targetWindow: win1,
    onConflict: () => {
      conflicts1 += 1;
    },
    onReclaim: () => {
      reclaims1 += 1;
    },
  });

  assert.equal(guard1.isSuperseded(), false);
  assert.equal(conflicts1, 0);

  // Opening a second tab broadcasts CLAIM and supersedes guard1
  const guard2 = createTabGuard({
    BroadcastChannelCtor: MockBC,
    targetWindow: win2,
    onConflict: () => {
      conflicts2 += 1;
    },
  });

  assert.equal(guard1.isSuperseded(), true);
  assert.equal(conflicts1, 1);
  assert.equal(guard2.isSuperseded(), false);
  assert.equal(conflicts2, 0);

  // Reclaiming on guard1 clears its flag and supersedes guard2
  guard1.claim();
  assert.equal(guard1.isSuperseded(), false);
  assert.equal(reclaims1, 1);
  assert.equal(guard2.isSuperseded(), true);
  assert.equal(conflicts2, 1);

  // Storage event on unrelated key does not trigger conflict
  win1.emit('storage', { key: 'other:key' });
  assert.equal(guard1.isSuperseded(), false);

  // Storage event on TIMELINES_STORAGE_KEY supersedes guard1
  win1.emit('storage', { key: TIMELINES_STORAGE_KEY });
  assert.equal(guard1.isSuperseded(), true);
  assert.equal(conflicts1, 2);

  guard1.destroy();
  guard2.destroy();
});

test('createTabGuard gracefully no-ops when BroadcastChannel and window are absent', () => {
  const guard = createTabGuard({ BroadcastChannelCtor: undefined, targetWindow: null });
  assert.equal(guard.isSuperseded(), false);
  guard.claim();
  assert.equal(guard.isSuperseded(), false);
  guard.destroy();
});
