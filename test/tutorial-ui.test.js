import test from 'node:test';
import assert from 'node:assert/strict';
import { TICKS_PER_SECOND } from '../src/engine/definitions.js';
import { createGameLoop } from '../src/runtime/loop.js';
import { createTimelineManager } from '../src/runtime/manager.js';
import { createWorkerMessageHandler } from '../src/runtime/worker.js';
import { createWorkerGameLoop } from '../src/runtime/worker-client.js';
import { createTutorialDirector } from '../src/tutorial/director.js';
import { computeTutorialCardPosition, createTutorialOverlay } from '../src/tutorial/overlay.js';
import { action, chapter, createTutorialScript, explain, waitUntil } from '../src/tutorial/script.js';
import {
  createTutorialSpeech,
  formatStepNarration,
  resolveEngineSpeechRate,
} from '../src/tutorial/speech.js';
import { mountUI } from '../src/ui/render.js';

function createDomStub() {
  class StubClassList {
    #tokens = new Set();

    setFromString(value) {
      this.#tokens = new Set(String(value || '').split(/\s+/).filter(Boolean));
    }

    toString() {
      return [...this.#tokens].join(' ');
    }

    add(...names) {
      for (const name of names) {
        if (name) this.#tokens.add(name);
      }
    }

    remove(...names) {
      for (const name of names) {
        this.#tokens.delete(name);
      }
    }

    toggle(name, force) {
      if (force === undefined) {
        if (this.#tokens.has(name)) {
          this.#tokens.delete(name);
          return false;
        }
        this.#tokens.add(name);
        return true;
      }
      if (force) {
        this.#tokens.add(name);
        return true;
      }
      this.#tokens.delete(name);
      return false;
    }

    contains(name) {
      return this.#tokens.has(name);
    }
  }

  class StubElement {
    #text = '';

    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.dataset = {};
      this.style = {};
      this.classList = new StubClassList();
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.indeterminate = false;
      this.listeners = new Map();
      this.scrollCalls = 0;
    }

    get textContent() {
      if (this.children.length === 0) {
        return this.#text;
      }
      return this.#text + this.children.map((child) => child.textContent).join('');
    }

    set textContent(value) {
      for (const child of this.children) {
        child.parentNode = null;
      }
      this.children = [];
      this.#text = value === null || value === undefined ? '' : String(value);
    }

    get className() {
      return this.classList.toString();
    }

    set className(value) {
      this.classList.setFromString(value);
    }

    get isConnected() {
      let node = this;
      while (node) {
        if (node === root || node.tagName === 'BODY') return true;
        node = node.parentNode;
      }
      return false;
    }

    append(...nodes) {
      for (const node of nodes) {
        if (!node) continue;
        if (node.parentNode) {
          node.remove();
        }
        node.parentNode = this;
        this.children.push(node);
      }
    }

    replaceChildren(...nodes) {
      for (const child of this.children) {
        child.parentNode = null;
      }
      this.children = [];
      this.append(...nodes);
    }

    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx !== -1) {
        this.parentNode.children.splice(idx, 1);
      }
      this.parentNode = null;
    }

    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }

    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }

    hasAttribute(name) {
      return this.attributes.has(name);
    }

    removeAttribute(name) {
      this.attributes.delete(name);
    }

    addEventListener(type, fn) {
      let handlers = this.listeners.get(type);
      if (!handlers) {
        handlers = [];
        this.listeners.set(type, handlers);
      }
      handlers.push(fn);
    }

    removeEventListener(type, fn) {
      const handlers = this.listeners.get(type);
      if (!handlers) return;
      const idx = handlers.indexOf(fn);
      if (idx !== -1) handlers.splice(idx, 1);
    }

    click() {
      if (this.disabled) return;
      const event = {
        target: this,
        currentTarget: this,
        stopPropagation() {},
        preventDefault() {},
      };
      for (const fn of this.listeners.get('click') ?? []) {
        fn(event);
      }
    }

    contains(other) {
      let node = other;
      while (node) {
        if (node === this) return true;
        node = node.parentNode;
      }
      return false;
    }

    closest() {
      return null;
    }

    scrollIntoView() {
      this.scrollCalls += 1;
    }

    getBoundingClientRect() {
      return { left: 40, top: 120, right: 240, bottom: 170, width: 200, height: 50 };
    }
  }

  const root = new StubElement('div');
  root.id = 'app';
  const docListeners = new Map();

  const documentStub = {
    createElement(tag) {
      return new StubElement(tag);
    },
    createElementNS(_ns, tag) {
      return new StubElement(tag);
    },
    addEventListener(type, fn) {
      let list = docListeners.get(type);
      if (!list) {
        list = [];
        docListeners.set(type, list);
      }
      list.push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchEvent(type, event) {
      for (const fn of docListeners.get(type) ?? []) {
        fn(event);
      }
    },
  };

  const windowStub = {
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener() {},
    removeEventListener() {},
  };

  return { root, documentStub, windowStub };
}

function createFakeScheduler(startMs = 0) {
  let currentMs = startMs;
  let nextId = 1;
  const timers = new Map();

  return {
    now: () => currentMs,
    setTimer(fn, delayMs) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { id, fn, runAt: currentMs + delayMs });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    runForMs(ms, limit = 500) {
      const targetMs = currentMs + ms;
      let ran = 0;
      while (timers.size > 0 && ran < limit) {
        let earliest = null;
        for (const entry of timers.values()) {
          if (!earliest || entry.runAt < earliest.runAt || (entry.runAt === earliest.runAt && entry.id < earliest.id)) {
            earliest = entry;
          }
        }
        if (!earliest || earliest.runAt > targetMs) break;
        timers.delete(earliest.id);
        if (earliest.runAt > currentMs) currentMs = earliest.runAt;
        earliest.fn();
        ran += 1;
      }
      if (targetMs > currentMs) currentMs = targetMs;
      return ran;
    },
    runNext() {
      let earliest = null;
      for (const entry of timers.values()) {
        if (!earliest || entry.runAt < earliest.runAt || (entry.runAt === earliest.runAt && entry.id < earliest.id)) {
          earliest = entry;
        }
      }
      if (!earliest) return false;
      timers.delete(earliest.id);
      if (earliest.runAt > currentMs) currentMs = earliest.runAt;
      earliest.fn();
      return true;
    },
  };
}

test('fastForwardTimelineTicks works across manager, loop (without offlineReport), worker handler, and worker-client', () => {
  const manager = createTimelineManager();
  const tour = manager.createTimeline('Guided Tour');
  assert.equal(tour.name, 'Guided Tour');
  const defTimeline = manager.createTimeline();
  assert.equal(defTimeline.name, 'Timeline 3');

  manager.dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }, tour.id);
  const ffRes = manager.fastForwardTimelineTicks(100, tour.id);
  assert.ok(ffRes);
  assert.equal(ffRes.ticksSimulated, 100);
  assert.equal(ffRes.events.length, 1);
  assert.equal(ffRes.events[0].type, 'BUILDING_PURCHASED');
  const updatedTour = manager.getSnapshot().timelines.find((t) => t.id === tour.id);
  assert.equal(updatedTour.state.tick, 100);
  assert.equal(updatedTour.state.buildings.gardenPlot, 1);

  // Loop emits snapshot with offlineReport: null
  const scheduler = createFakeScheduler();
  const loopSnapshots = [];
  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot, events, meta) {
      loopSnapshots.push({ snapshot, events, meta });
    },
  });
  loop.start();
  const created = loop.createTimeline('Tour Loop');
  assert.equal(created.name, 'Tour Loop');
  loop.fastForwardTimelineTicks(50, created.id);
  const lastSnap = loopSnapshots.at(-1);
  assert.equal(lastSnap.meta.offlineReport, null);
  assert.equal(
    lastSnap.snapshot.timelines.find((t) => t.id === created.id).state.tick,
    50,
  );
  loop.stop();

  // Worker handler + worker-client message forwarding
  const workerMessages = [];
  const handler = createWorkerMessageHandler({
    postMessage: (msg) => workerMessages.push(msg),
    loopOptions: {
      now: scheduler.now,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
    },
  });
  handler.handleMessage({ type: 'INIT', workspace: manager.getSnapshot(), initialOfflineMs: 0 });
  handler.handleMessage({ type: 'CREATE_TIMELINE', name: 'Worker Tour' });
  handler.handleMessage({ type: 'FAST_FORWARD_TICKS', ticks: 25, timelineId: 'timeline-4' });
  const latestWorkerSnap = workerMessages.at(-1);
  assert.equal(latestWorkerSnap.offlineReport, null);
  const workerTour = latestWorkerSnap.snapshot.timelines.find((t) => t.id === 'timeline-4');
  assert.equal(workerTour.name, 'Worker Tour');
  assert.equal(workerTour.state.tick, 25);
  handler.handleMessage({ type: 'STOP' });

  // Worker client fallback path
  const client = createWorkerGameLoop({
    createWorker: () => null,
    fallbackLoopFactory: (opts) =>
      createGameLoop({
        ...opts,
        now: scheduler.now,
        setTimer: scheduler.setTimer,
        clearTimer: scheduler.clearTimer,
      }),
  });
  client.start();
  const fallbackCreated = client.createTimeline('Fallback Tour');
  assert.equal(fallbackCreated.name, 'Fallback Tour');
  client.fastForwardTimelineTicks(40, fallbackCreated.id);
  assert.equal(client.getActiveTimeline().state.tick, 40);
  client.stop();
});

test('every step target in createTutorialScript resolves in mounted UI and revealTutorialTarget uncollapses & unfilters hidden targets', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();
  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const manager = createTimelineManager();
  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': true },
  });
  ui.update(manager.getSnapshot());

  const steps = createTutorialScript();
  const checkedTargets = new Set();
  for (const step of steps) {
    if (!step.target || checkedTargets.has(step.target)) continue;
    checkedTargets.add(step.target);
    const el = ui.getTutorialTarget(step.target);
    assert.ok(el, `Missing DOM hook [data-tutorial="${step.target}"] for step "${step.id}"`);
  }

  // Reveal a collapsed + filtered target (e.g. legacy:resetBtn starts inside collapsed legacyReset)
  const resetBtn = ui.revealTutorialTarget('legacy:resetBtn');
  assert.ok(resetBtn);
  assert.ok(resetBtn.scrollCalls >= 1);
  const legacySection = ui.getTutorialTarget('section:legacyReset');
  assert.equal(legacySection.classList.contains('is-collapsed'), false);

  // Reveal a locked/filtered item -> automatically disables Hide locked/max so target is unhidden
  const reactorBtn = ui.revealTutorialTarget('building:reactor');
  assert.ok(reactorBtn);
  assert.equal(reactorBtn.hidden, false);
  assert.equal(ui.getTutorialTarget('section:facilities').hidden, false);
});

test('computeTutorialCardPosition clamps tutorial card within viewport bounds', () => {
  const below = computeTutorialCardPosition({
    targetRect: { left: 100, top: 80, right: 300, bottom: 130, width: 200, height: 50 },
    cardRect: { width: 360, height: 200 },
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.equal(below.placement, 'bottom');
  assert.ok(below.top >= 130);

  const above = computeTutorialCardPosition({
    targetRect: { left: 100, top: 620, right: 300, bottom: 760, width: 200, height: 140 },
    cardRect: { width: 360, height: 200 },
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.equal(above.placement, 'top');
  assert.ok(above.top + 200 <= 620);

  const clampedEdge = computeTutorialCardPosition({
    targetRect: { left: 1180, top: 10, right: 1270, bottom: 60, width: 90, height: 50 },
    cardRect: { width: 360, height: 200 },
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.ok(clampedEdge.left >= 12);
  assert.ok(clampedEdge.left + 360 <= 1280 - 12);
});

test('createTutorialDirector handles Interactive clicks, Auto-Play, Pause/Resume, Skip Act, and Stop & Play From Here', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();
  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const scheduler = createFakeScheduler(1000);
  let ui = null;
  let director = null;
  const emittedEvents = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot) {
      ui?.update(snapshot);
      director?.onSnapshot(snapshot);
      director?.onRendered(snapshot);
    },
  });

  ui = mountUI(root, {
    onBuyBuilding: (id) => loop.dispatch({ type: 'BUY_BUILDING', buildingId: id }),
    onToggleAutoBuy: (id, enabled) => loop.setAutoplayFlag('buildings', id, enabled),
    onSetTimelineSpeed: (speed) => loop.setTimelineSpeed(speed),
    onStartTutorial: () => director?.start({ mode: 'interactive' }),
  });

  const overlay = createTutorialOverlay(ui.element, {
    onPrimary: () => director?.next(),
    onTogglePause: () => director?.togglePause(),
    onToggleMode: () => director?.toggleMode(),
    onSkipChapter: () => director?.skipChapter(),
    onStop: () => director?.stop(),
  });

  const miniSteps = [
    chapter({ id: 'ch-1', title: 'Chapter 1', summary: 'First' }),
    explain({ id: 's-explain', target: 'resource:food', title: 'Food', text: 'Food info', holdMs: 500 }),
    action({
      id: 's-buy-plot',
      target: 'building:gardenPlot',
      title: 'Buy Plot',
      text: 'Click Plot',
      perform: ({ dispatch }) => dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }),
      isDone: ({ state }) => (state.buildings?.gardenPlot ?? 0) >= 1,
    }),
    action({
      id: 's-auto-plot',
      target: 'auto:building:gardenPlot',
      title: 'Auto Plot',
      text: 'Enable Auto',
      perform: ({ setAutoplayFlag }) => setAutoplayFlag('buildings', 'gardenPlot', true),
      isDone: ({ autoplay }) => autoplay?.buildings?.gardenPlot === true,
    }),
    chapter({ id: 'ch-2', title: 'Chapter 2', summary: 'Second' }),
    waitUntil({
      id: 's-wait-food',
      target: 'resource:food',
      title: 'Wait Food',
      text: 'Accrue food',
      predicate: ({ state }) => (state.resources?.food ?? 0) >= 5,
    }),
    explain({ id: 's-done', target: 'resource:food', title: 'Done', text: 'All done', holdMs: 500 }),
  ];

  director = createTutorialDirector({
    steps: miniSteps,
    runtime: loop,
    ui,
    overlay,
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    stepHoldScale: 1,
    onEvent: (ev) => emittedEvents.push(ev),
  });

  loop.start();
  assert.equal(director.isActive(), false);
  assert.equal(overlay.isVisible(), false);

  // 1. Launch via top-bar Tutorial button -> creates Guided Tour timeline in Interactive mode
  ui.getTutorialTarget('ui:tutorialBtn').click();
  assert.equal(director.isActive(), true);
  assert.equal(overlay.isVisible(), true);
  assert.equal(director.getState().stepId, 's-explain');
  assert.equal(loop.getActiveTimeline().name, 'Guided Tour');

  // 2. Click Next on explain step -> moves to Buy Garden Plot action step
  overlay.primaryBtn.click();
  assert.equal(director.getState().stepId, 's-buy-plot');

  // 3. Player clicks the REAL Garden Plot button -> advances automatically on snapshot!
  ui.getTutorialTarget('building:gardenPlot').click();
  loop.fastForwardTimelineTicks(1, director.getState().timelineId);
  scheduler.runForMs(100);
  assert.equal(loop.getActiveTimeline().state.buildings.gardenPlot, 1);
  assert.equal(director.getState().stepId, 's-auto-plot');

  // 4. Pause/Resume prevents advancement until resumed, and "Do it for me" completes action
  overlay.pauseBtn.click();
  assert.equal(director.getState().paused, true);
  overlay.pauseBtn.click();
  assert.equal(director.getState().paused, false);

  overlay.primaryBtn.click(); // "Do it for me"
  scheduler.runForMs(100);
  assert.equal(loop.getActiveTimeline().autoplay.buildings.gardenPlot, true);
  assert.equal(director.getState().stepId, 's-wait-food');

  // 5. Switch to Auto-Play mode and test "Stop & Play From Here"
  overlay.modeBtn.click();
  assert.equal(director.getState().mode, 'autoplay');
  const tickBeforeStop = loop.getActiveTimeline().state.tick;

  overlay.stopBtn.click();
  assert.equal(director.isActive(), false);
  assert.equal(overlay.isVisible(), false);
  assert.equal(loop.getActiveTimeline().name, 'Guided Tour');
  assert.equal(loop.getActiveTimeline().state.buildings.gardenPlot, 1);
  assert.equal(loop.getActiveTimeline().state.tick, tickBeforeStop);

  // Timeline continues ticking normally after handoff
  loop.fastForwardTimelineTicks(TICKS_PER_SECOND * 5, loop.getActiveTimeline().id);
  assert.ok(loop.getActiveTimeline().state.tick > tickBeforeStop);
  assert.ok(loop.getActiveTimeline().state.resources.food > 1);

  // 6. Test Skip Act + Escape stop + Auto-Play completion
  director.start({ mode: 'autoplay', timelineName: 'Auto Tour' });
  assert.equal(director.isActive(), true);
  assert.equal(director.getState().stepId, 's-explain');
  overlay.skipBtn.click();
  assert.equal(director.getState().chapterId, 'ch-2');

  documentStub.dispatchEvent('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(director.isActive(), false);
  assert.equal(overlay.isVisible(), false);
  assert.ok(emittedEvents.some((e) => e.type === 'tutorial_start'));
  assert.ok(emittedEvents.some((e) => e.type === 'tutorial_stop'));

  overlay.destroy();
  loop.stop();
});

function createSpeechStub() {
  const spoken = [];
  let cancelCount = 0;

  class StubUtterance {
    constructor(text) {
      this.text = text;
      this.rate = 1;
      this.voice = null;
      this.onend = null;
      this.onerror = null;
    }
  }

  const synth = {
    getVoices() {
      return [{ name: 'Local English', lang: 'en-US', localService: true }];
    },
    speak(utterance) {
      spoken.push(utterance);
    },
    cancel() {
      cancelCount += 1;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  return {
    synth,
    Utterance: StubUtterance,
    spoken,
    getCancelCount: () => cancelCount,
    finishLatest() {
      const latest = spoken.at(-1);
      latest?.onend?.();
    },
  };
}

test('createTutorialSpeech formats narration, sets rate & local voice, ignores stale callbacks, and fires fallback timer', () => {
  const unsupported = createTutorialSpeech({ synth: null, Utterance: null });
  assert.equal(unsupported.isSupported(), false);
  assert.equal(unsupported.speak('Hello world'), false);

  assert.equal(formatStepNarration({ title: 'Food', text: 'Gain food.' }), 'Food. Gain food.');
  assert.equal(formatStepNarration({ title: 'Ready?', text: 'Go!' }), 'Ready? Go!');

  assert.equal(resolveEngineSpeechRate(2, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 1.55);
  assert.equal(resolveEngineSpeechRate(1.5, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 1.3);
  assert.equal(resolveEngineSpeechRate(1.25, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 1.15);
  assert.equal(resolveEngineSpeechRate(1, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 1);
  assert.equal(resolveEngineSpeechRate(0.75, { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 0.8);
  assert.equal(resolveEngineSpeechRate(2, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' }), 1.75);
  assert.equal(resolveEngineSpeechRate(1.5, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' }), 1.5);

  const scheduler = createFakeScheduler(0);
  const stub = createSpeechStub();
  const speech = createTutorialSpeech({
    synth: stub.synth,
    Utterance: stub.Utterance,
    navigatorRef: { language: 'en-US', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' },
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
  });
  assert.equal(speech.isSupported(), true);

  let endedCount = 0;
  assert.equal(
    speech.speak('First line', { rate: 1.5, onEnd: () => { endedCount += 1; } }),
    true,
  );
  assert.equal(stub.spoken.length, 1);
  assert.equal(stub.spoken[0].rate, 1.5);
  assert.equal(stub.spoken[0].voice.name, 'Local English');

  // Re-speaking cancels the previous utterance and invalidates stale onend callbacks
  const firstUtterance = stub.spoken[0];
  let secondEnded = 0;
  assert.equal(
    speech.speak('Second line', { rate: 2, onEnd: () => { secondEnded += 1; } }),
    true,
  );
  firstUtterance.onend();
  assert.equal(endedCount, 0);
  assert.equal(stub.spoken[1].rate, 1.75);

  // Fallback timer fires if browser drops onend
  scheduler.runForMs(20_000);
  assert.equal(secondEnded, 1);

  speech.destroy();
});

test('tutorial overlay & director default to Auto-Play with Voice On, wait for narration across all step kinds, and cancel on pause/stop', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();
  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const scheduler = createFakeScheduler(1000);
  const stub = createSpeechStub();
  const speech = createTutorialSpeech({
    synth: stub.synth,
    Utterance: stub.Utterance,
    navigatorRef: { language: 'en-US', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' },
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
  });

  let ui = null;
  let director = null;
  const voicePrefs = [];
  const ratePrefs = [];

  const loop = createGameLoop({
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onSnapshot(snapshot) {
      ui?.update(snapshot);
      director?.onSnapshot(snapshot);
    },
  });

  ui = mountUI(root, {});
  const overlay = createTutorialOverlay(ui.element, {
    onPrimary: () => director?.next(),
    onTogglePause: () => director?.togglePause(),
    onToggleMode: () => director?.toggleMode(),
    onToggleVoice: () => director?.toggleVoice(),
    onChangeSpeechRate: (rate) => director?.setSpeechRate(rate),
    onSkipChapter: () => director?.skipChapter(),
    onStop: () => director?.stop(),
  });

  const steps = [
    chapter({ id: 'c1', title: 'Chapter 1', summary: 'One' }),
    explain({ id: 'e1', target: 'resource:food', title: 'Food Step', text: 'First step text.', holdMs: 500 }),
    action({
      id: 'a1',
      target: 'building:gardenPlot',
      title: 'Action Step',
      text: 'Auto buys a plot.',
      perform: ({ dispatch }) => dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }),
      isDone: ({ state }) => (state.buildings?.gardenPlot ?? 0) >= 1,
    }),
    waitUntil({
      id: 'w1',
      target: 'resource:food',
      title: 'Wait Step',
      text: 'Predicate already satisfied.',
      predicate: ({ state }) => (state.buildings?.gardenPlot ?? 0) >= 1,
    }),
    explain({ id: 'e2', target: 'building:gardenPlot', title: 'Plot Step', text: 'Final step text.', holdMs: 500 }),
  ];

  director = createTutorialDirector({
    steps,
    runtime: loop,
    ui,
    overlay,
    speech,
    onVoiceChange: (v) => voicePrefs.push(v),
    onSpeechRateChange: (r) => ratePrefs.push(r),
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
  });

  loop.start();
  director.start({ timelineName: 'Voice Tour' });

  // Defaults to Auto-Play mode with Voice On at 1x and speaks immediately on step entry
  assert.equal(director.getState().mode, 'autoplay');
  assert.equal(director.getState().voiceEnabled, true);
  assert.equal(director.getState().speechRate, 1);
  assert.equal(overlay.modeBtn.textContent, 'Mode: Auto-Play');
  assert.equal(overlay.voiceBtn.textContent, 'Voice: On');
  assert.equal(overlay.speedSelect.value, '1');
  assert.equal(overlay.speedSelect.disabled, false);
  assert.equal(stub.spoken.length, 1);
  assert.equal(stub.spoken[0].text, 'Food Step. First step text.');

  // Changing speed dropdown updates rate, persists preference, and re-speaks current step
  overlay.speedSelect.value = '1.5';
  for (const fn of overlay.speedSelect.listeners.get('change') ?? []) {
    fn({ target: overlay.speedSelect });
  }
  assert.deepEqual(ratePrefs, [1.5]);
  assert.equal(director.getState().speechRate, 1.5);
  assert.equal(stub.spoken.length, 2);
  assert.equal(stub.spoken[1].rate, 1.5);

  // In Auto-Play mode, explain step waits for speech completion instead of cutting off at holdMs (500ms)
  scheduler.runForMs(1000);
  assert.equal(director.getState().stepId, 'e1');

  // Finishing speech advances after post-speech breath to action step a1 and speaks a1
  stub.finishLatest();
  scheduler.runForMs(400);
  assert.equal(director.getState().stepId, 'a1');
  assert.equal(stub.spoken.length, 3);
  assert.equal(stub.spoken[2].text, 'Action Step. Auto buys a plot.');

  // Action completes, yet director stays on a1 until narration finishes
  scheduler.runForMs(1000);
  assert.equal(loop.getActiveTimeline().state.buildings.gardenPlot, 1);
  assert.equal(director.getState().stepId, 'a1');

  stub.finishLatest();
  scheduler.runForMs(400);
  assert.equal(director.getState().stepId, 'w1');
  assert.equal(stub.spoken.length, 4);

  // waitUntil predicate is already true, yet director stays on w1 until narration finishes
  scheduler.runForMs(1000);
  assert.equal(director.getState().stepId, 'w1');

  stub.finishLatest();
  scheduler.runForMs(400);
  assert.equal(director.getState().stepId, 'e2');
  assert.equal(stub.spoken.length, 5);

  // Pause cancels speech; resume re-speaks current step
  const cancelsBeforePause = stub.getCancelCount();
  overlay.pauseBtn.click();
  assert.ok(stub.getCancelCount() > cancelsBeforePause);
  overlay.pauseBtn.click();
  assert.equal(stub.spoken.length, 6);

  // Toggling Voice off cancels speech, disables dropdown, persists, and lets Auto-Play finish e2 via timer
  overlay.voiceBtn.click();
  assert.deepEqual(voicePrefs, [false]);
  assert.equal(director.getState().voiceEnabled, false);
  assert.equal(overlay.voiceBtn.textContent, 'Voice: Off');
  assert.equal(overlay.speedSelect.disabled, true);

  scheduler.runForMs(600);
  assert.equal(director.isActive(), false);

  overlay.destroy();
  speech.destroy();
  loop.stop();
});
