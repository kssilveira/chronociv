import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  computeTooltipPosition,
  createTooltipController,
  getTooltipContent,
} from '../src/ui/tooltip.js';

test('computeTooltipPosition centers above target when enough space exists', () => {
  const pos = computeTooltipPosition({
    targetRect: { left: 200, top: 200, width: 100, bottom: 260 },
    tooltipRect: { width: 160, height: 40 },
    viewportWidth: 1024,
    viewportHeight: 768,
  });

  assert.deepEqual(pos, {
    left: 170,
    top: 152,
    placement: 'top',
  });
});

test('computeTooltipPosition flips below target when near top of viewport', () => {
  const pos = computeTooltipPosition({
    targetRect: { left: 200, top: 20, width: 100, bottom: 80 },
    tooltipRect: { width: 160, height: 40 },
    viewportWidth: 1024,
    viewportHeight: 768,
  });

  assert.deepEqual(pos, {
    left: 170,
    top: 88,
    placement: 'bottom',
  });
});

test('computeTooltipPosition clamps horizontally at left and right viewport edges', () => {
  const leftEdge = computeTooltipPosition({
    targetRect: { left: 0, top: 200, width: 40, bottom: 250 },
    tooltipRect: { width: 200, height: 40 },
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(leftEdge, {
    left: 8,
    top: 152,
    placement: 'top',
  });

  const rightEdge = computeTooltipPosition({
    targetRect: { left: 760, top: 200, width: 40, bottom: 250 },
    tooltipRect: { width: 200, height: 40 },
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.deepEqual(rightEdge, {
    left: 592,
    top: 152,
    placement: 'top',
  });
});

test('computeTooltipPosition clamps vertically when viewport is short', () => {
  const pos = computeTooltipPosition({
    targetRect: { left: 100, top: 20, width: 120, bottom: 180 },
    tooltipRect: { width: 160, height: 50 },
    viewportWidth: 800,
    viewportHeight: 200,
  });

  assert.deepEqual(pos, {
    left: 80,
    top: 142,
    placement: 'bottom',
  });
});

test('getTooltipContent returns trimmed description, effect, cost, status, and maxStatus or null when empty', () => {
  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltip: '  Tended soil beds.  ',
        tooltipEffect: ' +0.8 Food/s ',
        tooltipCost: ' Cost: 12 Food ',
        tooltipStatus: ' Ready in 5s ',
        tooltipStatusTone: ' waiting ',
        tooltipMax: ' Max in 2m 10s ',
        tooltipMaxTone: ' waiting ',
      },
    }),
    {
      description: 'Tended soil beds.',
      effect: '+0.8 Food/s',
      cost: 'Cost: 12 Food',
      status: 'Ready in 5s',
      statusTone: 'waiting',
      maxStatus: 'Max in 2m 10s',
      maxStatusTone: 'waiting',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltip: 'Staple provisions.',
      },
    }),
    {
      description: 'Staple provisions.',
      effect: '',
      cost: '',
      status: '',
      statusTone: '',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipEffect: 'Unlocks Farmer',
      },
    }),
    {
      description: '',
      effect: 'Unlocks Farmer',
      cost: '',
      status: '',
      statusTone: '',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipCost: 'Cost: 100 Science',
      },
    }),
    {
      description: '',
      effect: '',
      cost: 'Cost: 100 Science',
      status: '',
      statusTone: '',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipStatus: 'All settlers assigned',
        tooltipStatusTone: 'waiting',
      },
    }),
    {
      description: '',
      effect: '',
      cost: '',
      status: 'All settlers assigned',
      statusTone: 'waiting',
      maxStatus: '',
      maxStatusTone: '',
    },
  );

  assert.deepEqual(
    getTooltipContent({
      dataset: {
        tooltipMax: 'Max',
        tooltipMaxTone: 'full',
      },
    }),
    {
      description: '',
      effect: '',
      cost: '',
      status: '',
      statusTone: '',
      maxStatus: 'Max',
      maxStatusTone: 'full',
    },
  );

  assert.equal(
    getTooltipContent({
      dataset: {
        tooltip: '   ',
        tooltipEffect: '',
        tooltipCost: '  ',
        tooltipStatus: ' ',
        tooltipStatusTone: 'ready',
        tooltipMax: '',
        tooltipMaxTone: 'full',
      },
    }),
    null,
  );
  assert.equal(getTooltipContent(null), null);
});

function createTooltipTestEnv(t) {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;

  class StubClassList {
    #tokens = new Set();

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

  function matchesSelector(node, selector) {
    if (!node || !selector) return false;
    const parts = selector.split(',').map((part) => part.trim());
    for (const part of parts) {
      if (part === '[data-tooltip]' && node.dataset?.tooltip !== undefined) return true;
      if (part === '[data-tooltip-effect]' && node.dataset?.tooltipEffect !== undefined) return true;
      if (part === '[data-tooltip-cost]' && node.dataset?.tooltipCost !== undefined) return true;
      if (part === '[data-tooltip-status]' && node.dataset?.tooltipStatus !== undefined) return true;
      if (part === '[data-tooltip-max]' && node.dataset?.tooltipMax !== undefined) return true;
      if (part === '[hidden]' && node.hidden === true) return true;
    }
    return false;
  }

  class StubElement {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.id = '';
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.dataset = {};
      this.style = {};
      this.classList = new StubClassList();
      this.hidden = false;
      this.disabled = false;
      this.textContent = '';
      this.listeners = { capture: new Map(), bubble: new Map() };
      this.rect = { left: 100, top: 200, width: 120, height: 40, bottom: 240 };
    }

    set className(value) {
      this.classList = new StubClassList();
      for (const token of String(value || '').split(/\s+/).filter(Boolean)) {
        this.classList.add(token);
      }
    }

    get className() {
      return this.classList.toString();
    }

    get isConnected() {
      let node = this;
      while (node) {
        if (node === container || node === outsideEl) return true;
        node = node.parentNode;
      }
      return false;
    }

    append(...nodes) {
      for (const node of nodes) {
        if (!node) continue;
        if (node.parentNode) {
          const idx = node.parentNode.children.indexOf(node);
          if (idx !== -1) node.parentNode.children.splice(idx, 1);
        }
        node.parentNode = this;
        this.children.push(node);
      }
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

    addEventListener(type, fn, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const bucket = capture ? this.listeners.capture : this.listeners.bubble;
      let list = bucket.get(type);
      if (!list) {
        list = [];
        bucket.set(type, list);
      }
      list.push(fn);
    }

    contains(other) {
      let node = other;
      while (node) {
        if (node === this) return true;
        node = node.parentNode;
      }
      return false;
    }

    closest(selector) {
      let node = this;
      while (node) {
        if (matchesSelector(node, selector)) return node;
        node = node.parentNode;
      }
      return null;
    }

    matches() {
      return true;
    }

    getBoundingClientRect() {
      return this.rect;
    }
  }

  const docListeners = new Map();
  const winListeners = new Map();

  const documentStub = {
    createElement(tag) {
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
  };

  const windowStub = {
    innerWidth: 800,
    innerHeight: 600,
    addEventListener(type, fn) {
      let list = winListeners.get(type);
      if (!list) {
        list = [];
        winListeners.set(type, list);
      }
      list.push(fn);
    },
  };

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const container = new StubElement('div');
  const outsideEl = new StubElement('div');

  let nowMs = 0;
  let nextTimerId = 1;
  const timers = new Map();

  function setTimer(fn, ms) {
    const id = nextTimerId;
    nextTimerId += 1;
    timers.set(id, { id, fn, runAt: nowMs + ms });
    return id;
  }

  function clearTimer(id) {
    timers.delete(id);
  }

  function advanceTime(ms) {
    const targetTime = nowMs + ms;
    while (true) {
      let earliest = null;
      for (const timer of timers.values()) {
        if (timer.runAt <= targetTime && (!earliest || timer.runAt < earliest.runAt)) {
          earliest = timer;
        }
      }
      if (!earliest) break;
      nowMs = earliest.runAt;
      timers.delete(earliest.id);
      earliest.fn();
    }
    nowMs = targetTime;
  }

  function dispatchEvent(target, type, props = {}) {
    let defaultPrevented = false;
    let propagationStopped = false;
    const event = {
      type,
      target,
      currentTarget: target,
      pointerType: 'mouse',
      pointerId: 1,
      clientX: 120,
      clientY: 220,
      relatedTarget: null,
      key: '',
      ...props,
      get defaultPrevented() {
        return defaultPrevented;
      },
      get propagationStopped() {
        return propagationStopped;
      },
      preventDefault() {
        defaultPrevented = true;
      },
      stopPropagation() {
        propagationStopped = true;
      },
    };

    const path = [];
    let node = target;
    while (node) {
      path.unshift(node);
      node = node.parentNode;
    }

    for (const el of path) {
      event.currentTarget = el;
      for (const fn of el.listeners?.capture.get(type) ?? []) {
        fn(event);
      }
      if (propagationStopped) return event;
    }

    for (let i = path.length - 1; i >= 0; i -= 1) {
      const el = path[i];
      event.currentTarget = el;
      for (const fn of el.listeners?.bubble.get(type) ?? []) {
        fn(event);
      }
      if (propagationStopped) return event;
    }

    for (const fn of docListeners.get(type) ?? []) {
      event.currentTarget = documentStub;
      fn(event);
    }

    return event;
  }

  const controller = createTooltipController(container, {
    longPressMs: 400,
    moveThresholdPx: 10,
    clickSuppressWindowMs: 400,
    setTimer,
    clearTimer,
  });

  function isVisible() {
    return (
      controller.tooltipEl.classList.contains('is-visible') &&
      controller.tooltipEl.getAttribute('aria-hidden') === 'false'
    );
  }

  return {
    StubElement,
    container,
    outsideEl,
    controller,
    advanceTime,
    dispatchEvent,
    isVisible,
  };
}

test('touch tap toggles non-interactive tooltip target open and closed without pointerout dismissal', (t) => {
  const { StubElement, container, controller, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Staple provisions.';
  card.dataset.tooltipStatus = 'Full in 12s';
  container.append(card);

  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 110, clientY: 210 });
  assert.equal(isVisible(), false);

  dispatchEvent(card, 'pointerup', { pointerType: 'touch', pointerId: 1, clientX: 110, clientY: 210 });
  assert.equal(isVisible(), true);
  assert.equal(card.getAttribute('aria-describedby'), 'chronociv-tooltip');
  assert.equal(controller.tooltipEl.children[0].textContent, 'Staple provisions.');

  // Touch browsers emit pointerout/pointerleave after pointerup; tooltip must remain open.
  dispatchEvent(card, 'pointerout', { pointerType: 'touch', pointerId: 1, relatedTarget: null });
  dispatchEvent(container, 'pointerleave', { pointerType: 'touch', pointerId: 1 });
  assert.equal(isVisible(), true);

  // Tapping the same target again closes it.
  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 110, clientY: 210 });
  dispatchEvent(card, 'pointerup', { pointerType: 'touch', pointerId: 2, clientX: 110, clientY: 210 });
  assert.equal(isVisible(), false);
  assert.equal(card.getAttribute('aria-describedby'), null);
});

test('tapping outside or on document dismisses an open touch tooltip immediately', (t) => {
  const { StubElement, container, outsideEl, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Timber.';
  const other = new StubElement('div');
  container.append(card, other);

  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  dispatchEvent(card, 'pointerup', { pointerType: 'touch', pointerId: 1 });
  assert.equal(isVisible(), true);

  // Tapping another non-tooltip area inside container closes it on pointerdown.
  dispatchEvent(other, 'pointerdown', { pointerType: 'touch', pointerId: 2 });
  assert.equal(isVisible(), false);
  dispatchEvent(other, 'pointerup', { pointerType: 'touch', pointerId: 2 });
  assert.equal(isVisible(), false);

  // Re-open, then tap outside container (on document body / outsideEl).
  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 3 });
  dispatchEvent(card, 'pointerup', { pointerType: 'touch', pointerId: 3 });
  assert.equal(isVisible(), true);

  dispatchEvent(outsideEl, 'pointerdown', { pointerType: 'touch', pointerId: 4 });
  assert.equal(isVisible(), false);
});

test('short tap on enabled interactive button or label executes click without opening tooltip', (t) => {
  const { StubElement, container, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Tended soil beds.';
  const button = new StubElement('button');
  const toggleLabel = new StubElement('label');
  card.append(button, toggleLabel);
  container.append(card);

  let buttonClicks = 0;
  button.addEventListener('click', () => {
    buttonClicks += 1;
  });

  dispatchEvent(button, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  dispatchEvent(button, 'pointerup', { pointerType: 'touch', pointerId: 1 });
  const btnClick = dispatchEvent(button, 'click');
  assert.equal(isVisible(), false);
  assert.equal(btnClick.defaultPrevented, false);
  assert.equal(buttonClicks, 1);

  let labelClicks = 0;
  toggleLabel.addEventListener('click', () => {
    labelClicks += 1;
  });

  dispatchEvent(toggleLabel, 'pointerdown', { pointerType: 'touch', pointerId: 2 });
  dispatchEvent(toggleLabel, 'pointerup', { pointerType: 'touch', pointerId: 2 });
  const lblClick = dispatchEvent(toggleLabel, 'click');
  assert.equal(isVisible(), false);
  assert.equal(lblClick.defaultPrevented, false);
  assert.equal(labelClicks, 1);
});

test('tap on disabled button inside tooltip card opens tooltip', (t) => {
  const { StubElement, container, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Requires 1 Hut';
  const button = new StubElement('button');
  button.disabled = true;
  card.append(button);
  container.append(card);

  dispatchEvent(button, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  dispatchEvent(button, 'pointerup', { pointerType: 'touch', pointerId: 1 });
  assert.equal(isVisible(), true);
});

test('long-press on enabled interactive target opens tooltip, blocks contextmenu, and suppresses click', (t) => {
  const { StubElement, container, advanceTime, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Sturdy timber dwelling.';
  card.dataset.tooltipCost = 'Cost: 5 Wood';
  const button = new StubElement('button');
  const titleSpan = new StubElement('span');
  button.append(titleSpan);
  card.append(button);
  container.append(card);

  let clickCount = 0;
  button.addEventListener('click', () => {
    clickCount += 1;
  });

  dispatchEvent(titleSpan, 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 200 });
  const ctxEvent = dispatchEvent(titleSpan, 'contextmenu');
  assert.equal(ctxEvent.defaultPrevented, true);
  assert.equal(isVisible(), false);

  advanceTime(400);
  assert.equal(isVisible(), true);

  // Holding longer than clickSuppressWindowMs before releasing must still suppress the release click.
  advanceTime(500);
  dispatchEvent(titleSpan, 'pointerup', { pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 200 });
  assert.equal(isVisible(), true);

  const clickEvent = dispatchEvent(titleSpan, 'click');
  assert.equal(clickEvent.defaultPrevented, true);
  assert.equal(clickEvent.propagationStopped, true);
  assert.equal(clickCount, 0);

  // Tooltip remains visible after release.
  assert.equal(isVisible(), true);
});

test('moving beyond threshold cancels long-press and prevents tap-to-open', (t) => {
  const { StubElement, container, advanceTime, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Field readiness.';
  container.append(card);

  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 200 });
  dispatchEvent(card, 'pointermove', { pointerType: 'touch', pointerId: 1, clientX: 120, clientY: 200 });
  advanceTime(500);
  dispatchEvent(card, 'pointerup', { pointerType: 'touch', pointerId: 1, clientX: 120, clientY: 200 });

  assert.equal(isVisible(), false);
});

test('pointercancel and multi-touch cancel pending long-press', (t) => {
  const { StubElement, container, advanceTime, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Field readiness.';
  container.append(card);

  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  dispatchEvent(card, 'pointercancel', { pointerType: 'touch', pointerId: 1 });
  advanceTime(500);
  assert.equal(isVisible(), false);

  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 2 });
  dispatchEvent(card, 'pointerdown', { pointerType: 'touch', pointerId: 3 });
  advanceTime(500);
  dispatchEvent(card, 'pointerup', { pointerType: 'touch', pointerId: 2 });
  assert.equal(isVisible(), false);
});

test('live sync keeps touch tooltip visible and subsequent tap on interactive target dismisses and clicks', (t) => {
  const { StubElement, container, controller, advanceTime, dispatchEvent, isVisible } =
    createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Garden Plot';
  card.dataset.tooltipStatus = 'Ready in 5s';
  const button = new StubElement('button');
  card.append(button);
  container.append(card);

  let clicks = 0;
  button.addEventListener('click', () => {
    clicks += 1;
  });

  // Open via long-press.
  dispatchEvent(button, 'pointerdown', { pointerType: 'touch', pointerId: 1 });
  advanceTime(400);
  dispatchEvent(button, 'pointerup', { pointerType: 'touch', pointerId: 1 });
  dispatchEvent(button, 'click'); // suppressed
  assert.equal(isVisible(), true);
  assert.equal(clicks, 0);

  // Live sync updates status while keeping tooltip open.
  card.dataset.tooltipStatus = 'Ready';
  controller.sync();
  assert.equal(isVisible(), true);
  assert.equal(controller.tooltipEl.children[1].children[2].textContent, 'Ready');

  // Short tap on the same enabled button dismisses the tooltip and performs the click.
  dispatchEvent(button, 'pointerdown', { pointerType: 'touch', pointerId: 2 });
  dispatchEvent(button, 'pointerup', { pointerType: 'touch', pointerId: 2 });
  const clickEvent = dispatchEvent(button, 'click');
  assert.equal(isVisible(), false);
  assert.equal(clickEvent.defaultPrevented, false);
  assert.equal(clicks, 1);
});

test('mouse hover continues to show on pointerover and hide on pointerout and pointerleave', (t) => {
  const { StubElement, container, dispatchEvent, isVisible } = createTooltipTestEnv(t);

  const card = new StubElement('div');
  card.dataset.tooltip = 'Library';
  container.append(card);

  dispatchEvent(card, 'pointerover', { pointerType: 'mouse' });
  assert.equal(isVisible(), true);

  dispatchEvent(card, 'pointerout', { pointerType: 'mouse', relatedTarget: null });
  assert.equal(isVisible(), false);

  dispatchEvent(card, 'pointerover', { pointerType: 'mouse' });
  assert.equal(isVisible(), true);

  dispatchEvent(container, 'pointerleave', { pointerType: 'mouse' });
  assert.equal(isVisible(), false);
});

test('main.css disables touch callout and text selection on tooltip targets for coarse pointers', async () => {
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /@media\s*\(hover:\s*none\),\s*\(pointer:\s*coarse\)/);
  assert.match(css, /-webkit-touch-callout:\s*none;/);
  assert.match(css, /user-select:\s*none;/);
});
