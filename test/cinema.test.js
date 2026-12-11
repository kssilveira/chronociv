import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameLoop } from '../src/runtime/loop.js';
import {
  createCinemaTimelineRecorder,
  filterTutorialScriptByActs,
  formatSrtCaptions,
  formatSrtTimestamp,
  formatYouTubeChapters,
  formatYouTubeTimestamp,
  parseTutorialUrlOptions,
  wrapCaptionText,
} from '../src/tutorial/cinema.js';
import { createTutorialDirector } from '../src/tutorial/director.js';
import { createTutorialOverlay, interpolateCursorPoint } from '../src/tutorial/overlay.js';
import { action, chapter, createTutorialScript, explain, waitUntil } from '../src/tutorial/script.js';
import { mountUI } from '../src/ui/render.js';
import {
  buildAudioMuxArgs,
  buildAudioPremixArgs,
  buildConcatManifest,
  computeAudioStepHoldMs,
  parseCliArgs,
} from '../scripts/record-showcase.js';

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
    }

    get textContent() {
      if (this.children.length === 0) return this.#text;
      return this.#text + this.children.map((c) => c.textContent).join('');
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
        if (node.parentNode) node.remove();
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
      if (idx !== -1) this.parentNode.children.splice(idx, 1);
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
      let list = this.listeners.get(type);
      if (!list) {
        list = [];
        this.listeners.set(type, list);
      }
      list.push(fn);
    }

    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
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

    scrollIntoView() {}

    getBoundingClientRect() {
      if (this.dataset?.tutorial === 'building:gardenPlot') {
        return { left: 500, top: 240, right: 720, bottom: 300, width: 220, height: 60 };
      }
      return { left: 60, top: 140, right: 260, bottom: 190, width: 200, height: 50 };
    }
  }

  const root = new StubElement('div');
  root.id = 'app';
  const body = new StubElement('body');

  const documentStub = {
    body,
    createElement: (tag) => new StubElement(tag),
    createElementNS: (_ns, tag) => new StubElement(tag),
    addEventListener() {},
    removeEventListener() {},
  };

  const windowStub = {
    innerWidth: 1920,
    innerHeight: 1080,
    addEventListener() {},
    removeEventListener() {},
  };

  return { root, body, documentStub, windowStub };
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
    runForMs(ms, limit = 1000) {
      const targetMs = currentMs + ms;
      let ran = 0;
      while (timers.size > 0 && ran < limit) {
        let earliest = null;
        for (const entry of timers.values()) {
          if (
            !earliest ||
            entry.runAt < earliest.runAt ||
            (entry.runAt === earliest.runAt && entry.id < earliest.id)
          ) {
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
  };
}

test('parseTutorialUrlOptions parses cinema presets, act filters, holdScale, voice, and cursor flags', () => {
  assert.deepEqual(parseTutorialUrlOptions(''), {
    tutorial: null,
    acts: null,
    holdScale: 1,
    voice: null,
    autoStart: true,
    cursor: true,
  });

  assert.deepEqual(
    parseTutorialUrlOptions('?tutorial=cinema&acts=1-2&holdScale=0.5&autostart=0&voice=1&cursor=false'),
    {
      tutorial: 'cinema',
      acts: '1-2',
      holdScale: 0.5,
      voice: true,
      autoStart: false,
      cursor: false,
    },
  );

  // Clamps extreme holdScale and ignores unknown tutorial modes
  const clamped = parseTutorialUrlOptions('?tutorial=invalid&holdScale=99&stepHoldScale=99');
  assert.equal(clamped.tutorial, null);
  assert.equal(clamped.holdScale, 5);
});

test('filterTutorialScriptByActs filters by 1-based index, range, or chapter ID', () => {
  const full = createTutorialScript();
  const act1 = filterTutorialScriptByActs(full, '1');
  assert.equal(act1[0].kind, 'chapter');
  assert.equal(act1[0].id, 'act-1-first-steps');
  assert.equal(
    act1.filter((s) => s.kind === 'chapter').length,
    1,
  );

  const range = filterTutorialScriptByActs(full, '1-2');
  assert.deepEqual(
    range.filter((s) => s.kind === 'chapter').map((c) => c.id),
    ['act-1-first-steps', 'act-2-craft-seasons-ui'],
  );

  const byId = filterTutorialScriptByActs(full, 'act-8-chronology-endgame');
  assert.deepEqual(
    byId.filter((s) => s.kind === 'chapter').map((c) => c.id),
    ['act-8-chronology-endgame'],
  );

  assert.throws(() => filterTutorialScriptByActs(full, '99'), /No tutorial acts matched/);
});

test('YouTube chapter and SubRip SRT formatters produce valid monotonic timestamps and wrapped captions', () => {
  assert.equal(formatYouTubeTimestamp(0), '00:00');
  assert.equal(formatYouTubeTimestamp(75_400), '01:15');
  assert.equal(formatYouTubeTimestamp(3_665_000), '1:01:05');

  const chaptersText = formatYouTubeChapters([
    { id: 'c1', title: 'Act 1 — First Steps', startMs: 1200 },
    { id: 'c2', title: 'Act 2 — Seasons & UI', startMs: 125_900 },
  ]);
  assert.equal(chaptersText, '00:00 Act 1 — First Steps\n02:05 Act 2 — Seasons & UI\n');

  assert.equal(formatSrtTimestamp(0), '00:00:00,000');
  assert.equal(formatSrtTimestamp(3_723_456), '01:02:03,456');

  const wrapped = wrapCaptionText('Build a Garden Plot to gather steady Food every second.', 28);
  assert.ok(wrapped.split('\n').every((line) => line.length <= 28));

  const srt = formatSrtCaptions([
    {
      id: 's1',
      title: 'Food',
      text: 'Steady Food income.',
      startMs: 0,
      endMs: 2100,
    },
    {
      id: 's2',
      title: 'Garden Plot',
      text: 'Click to plant your first plot.',
      startMs: 2000,
      endMs: 2050,
    },
  ]);

  assert.match(srt, /^1\n00:00:00,000 --> 00:00:02,100\nFood\. Steady Food income\.\n\n2\n00:00:02,100 --> 00:00:02,350\n/);
});

test('interpolateCursorPoint follows an eased curved trajectory with exact endpoints', () => {
  const from = { x: 100, y: 100 };
  const to = { x: 500, y: 300 };

  assert.deepEqual(interpolateCursorPoint(from, to, 0), from);
  assert.deepEqual(interpolateCursorPoint(from, to, 1), to);

  const mid = interpolateCursorPoint(from, to, 0.5);
  assert.ok(mid.x > 250 && mid.x < 350);
  // Perpendicular Bezier offset curves away from the straight midpoint (300, 200)
  assert.ok(mid.y !== 200);
});

test('Cinema Mode activates lower-third overlay, animated cursor, audio-driven holds, and timeline recorder exports', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, body, documentStub, windowStub } = createDomStub();
  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const scheduler = createFakeScheduler(10_000);
  const recorder = createCinemaTimelineRecorder({ now: scheduler.now });
  const events = [];

  let ui = null;
  let director = null;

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
  });

  const overlay = createTutorialOverlay(ui.element, {
    onPrimary: () => director?.next(),
    onTogglePause: () => director?.togglePause(),
    onToggleMode: () => director?.toggleMode(),
    onSkipChapter: () => director?.skipChapter(),
    onStop: () => director?.stop(),
  });

  const steps = [
    chapter({ id: 'act-1', title: 'Act 1 — First Steps', summary: 'Intro' }),
    explain({
      id: 'intro-food',
      target: 'resource:food',
      title: 'Food Stockpile',
      text: 'Track Food production and storage caps.',
      holdMs: 800,
    }),
    action({
      id: 'buy-plot',
      target: 'building:gardenPlot',
      title: 'Buy Garden Plot',
      text: 'Plant your first Garden Plot.',
      perform: ({ dispatch }) => dispatch({ type: 'BUY_BUILDING', buildingId: 'gardenPlot' }),
      isDone: ({ state }) => (state.buildings?.gardenPlot ?? 0) >= 1,
      holdMs: 900,
    }),
    chapter({ id: 'act-2', title: 'Act 2 — Growing Food', summary: 'Growth' }),
    waitUntil({
      id: 'wait-food',
      target: 'resource:food',
      title: 'Gather Food',
      text: 'Watch Food increase every second.',
      predicate: ({ state }) => (state.resources?.food ?? 0) >= 1,
      holdMs: 600,
    }),
  ];

  director = createTutorialDirector({
    steps,
    runtime: loop,
    ui,
    overlay,
    now: scheduler.now,
    setTimer: scheduler.setTimer,
    clearTimer: scheduler.clearTimer,
    onEvent(ev) {
      events.push(ev);
      recorder.handleEvent(ev);
    },
  });

  loop.start();
  director.setStepMinHoldMs({ 'intro-food': 2200 });
  director.start({
    presentation: 'cinema',
    voiceEnabled: false,
    stepHoldScale: 1,
  });

  assert.equal(director.getState().presentation, 'cinema');
  assert.equal(ui.element.classList.contains('is-cinema-mode'), true);
  assert.equal(body.classList.contains('is-cinema-mode'), true);
  assert.equal(overlay.element.classList.contains('is-cinema-mode'), true);
  assert.equal(overlay.cardEl.dataset.placement, 'cinema-lower-third');
  assert.equal(overlay.cursorEl.hidden, false);
  // First target resource:food center = (160, 165)
  assert.equal(overlay.cursorEl.style.transform, 'translate3d(160px, 165px, 0)');

  // Audio-driven hold prevents intro-food from finishing before 2200ms
  scheduler.runForMs(1500);
  assert.equal(director.getState().stepId, 'intro-food');
  scheduler.runForMs(800);
  assert.equal(director.getState().stepId, 'buy-plot');

  // Cursor moves to Garden Plot center = (610, 270) and clicks after glide beat
  assert.equal(overlay.cursorEl.style.transform, 'translate3d(610px, 270px, 0)');
  scheduler.runForMs(450);
  assert.ok(events.some((e) => e.type === 'cursor_click' && e.stepId === 'buy-plot'));
  assert.equal(loop.getActiveTimeline().state.buildings.gardenPlot, 1);

  // Advance through wait-food and completion
  loop.fastForwardTimelineTicks(20, director.getState().timelineId);
  scheduler.runForMs(4000);
  assert.equal(director.isActive(), false);
  assert.equal(overlay.isVisible(), false);

  const rec = recorder.getRecording();
  assert.equal(rec.chapters.length, 2);
  assert.equal(rec.steps.length, 3);
  assert.ok(rec.steps[0].endMs - rec.steps[0].startMs >= 2200);

  const chaptersTxt = recorder.getChaptersText();
  assert.match(chaptersTxt, /^00:00 Act 1 — First Steps\n00:\d\d Act 2 — Growing Food\n$/);

  const srtTxt = recorder.getSrtText();
  assert.match(srtTxt, /Food Stockpile\. Track Food production and storage caps\./);
  assert.match(srtTxt, /Buy Garden Plot\. Plant your first Garden Plot\./);
  assert.match(srtTxt, /Gather Food\. Watch Food increase every second\./);

  overlay.destroy();
  loop.stop();
});

test('record-showcase helpers parse CLI args, compute audio holds, build ffconcat, and build ffmpeg mux args', () => {
  const parsed = parseCliArgs([
    '--acts',
    '1-2',
    '--fps',
    '60',
    '--width',
    '1920',
    '--height',
    '1080',
    '--music-volume',
    '0.2',
    '--driver',
    'cdp',
    '--hold-scale',
    '0.5',
  ]);
  assert.equal(parsed.acts, '1-2');
  assert.equal(parsed.fps, 60);
  assert.equal(parsed.driver, 'cdp');
  assert.equal(parsed.musicVolume, 0.2);
  assert.equal(parsed.holdScale, 0.5);

  assert.equal(computeAudioStepHoldMs(1.2, { audioPadMs: 500, minHoldMs: 1200 }), 1700);
  assert.equal(computeAudioStepHoldMs(0.3, { audioPadMs: 500, minHoldMs: 1200 }), 1200);

  const manifest = buildConcatManifest(
    [
      { filePath: '/tmp/f0.jpg', timestampMs: 0 },
      { filePath: '/tmp/f1.jpg', timestampMs: 500 },
    ],
    2000,
  );
  assert.match(manifest, /^ffconcat version 1\.0\n/);
  assert.match(manifest, /duration 0\.500000/);
  assert.match(manifest, /duration 1\.500000/);
  assert.ok(manifest.trim().endsWith("file '/tmp/f1.jpg'"));

  const videoOnlyArgs = buildAudioMuxArgs({
    videoInputPath: '/tmp/frames.ffconcat',
    isConcatManifest: true,
    outputPath: '/tmp/out.mp4',
  });
  assert.ok(videoOnlyArgs.includes('-an'));
  assert.ok(videoOnlyArgs.includes('libx264'));

  const muxArgs = buildAudioMuxArgs({
    videoInputPath: '/tmp/frames.ffconcat',
    isConcatManifest: true,
    audioClips: [{ filePath: '/tmp/step1.wav', startMs: 1500 }],
    musicPath: '/tmp/bgm.mp3',
    musicVolume: 0.15,
    totalDurationMs: 10_000,
    outputPath: '/tmp/out.mp4',
  });
  const filterIdx = muxArgs.indexOf('-filter_complex');
  assert.ok(filterIdx !== -1);
  const filterGraph = muxArgs[filterIdx + 1];
  assert.match(filterGraph, /adelay=1500\|1500/);
  assert.match(filterGraph, /volume=0\.15/);
  assert.match(filterGraph, /amix=inputs=2/);
  assert.ok(muxArgs.includes('aac'));

  const premixArgs = buildAudioPremixArgs({
    audioClips: [{ filePath: '/tmp/step1.wav', startMs: 1500 }],
    musicPath: '/tmp/bgm.mp3',
    musicVolume: 0.14,
    totalDurationMs: 10_000,
    outputPath: '/tmp/mixed.flac',
  });
  const premixFilterIdx = premixArgs.indexOf('-filter_complex');
  assert.ok(premixFilterIdx !== -1);
  const premixFilter = premixArgs[premixFilterIdx + 1];
  assert.match(premixFilter, /adelay=1500\|1500/);
  assert.match(premixFilter, /atrim=0:11\.000/);
  assert.match(premixFilter, /amix=inputs=2/);
  assert.ok(premixArgs.includes('flac'));

  const twoPassMuxArgs = buildAudioMuxArgs({
    videoInputPath: '/tmp/frames.ffconcat',
    isConcatManifest: true,
    preMixedAudioPath: '/tmp/mixed.flac',
    outputPath: '/tmp/out.mp4',
  });
  assert.equal(twoPassMuxArgs.includes('-filter_complex'), false);
  assert.ok(twoPassMuxArgs.includes('-vf'));
  assert.ok(twoPassMuxArgs.includes('0:v:0'));
  assert.ok(twoPassMuxArgs.includes('1:a:0'));
  assert.ok(twoPassMuxArgs.includes('-max_muxing_queue_size'));
  assert.ok(twoPassMuxArgs.includes('1024'));
});
