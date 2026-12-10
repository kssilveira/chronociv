import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  FESTIVAL_DURATION_TICKS,
  TICKS_PER_GAME_DAY,
  TICKS_PER_SEASON,
  TICKS_PER_SECOND,
} from '../src/engine/definitions.js';
import { createDefaultAutoplay, createInitialState } from '../src/engine/simulation.js';
import {
  DEFAULT_COLLAPSED_SECTION_IDS,
  createDefaultCollapsedSections,
} from '../src/runtime/storage.js';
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

    getBoundingClientRect() {
      return { left: 0, top: 0, width: 100, height: 40, bottom: 40 };
    }
  }

  const root = new StubElement('div');
  root.id = 'app';

  const documentStub = {
    createElement(tag) {
      return new StubElement(tag);
    },
    createElementNS(_ns, tag) {
      return new StubElement(tag);
    },
    addEventListener() {},
  };

  const windowStub = {
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener() {},
  };

  return { root, documentStub, windowStub };
}

function findOne(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = findOne(child, predicate);
    if (match) return match;
  }
  return null;
}

function findAll(node, predicate, results = []) {
  if (predicate(node)) results.push(node);
  for (const child of node.children ?? []) {
    findAll(child, predicate, results);
  }
  return results;
}

test('switching tabs redraws and hides Science resource card when new timeline has no Science', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false },
  });

  const scienceState = createInitialState();
  scienceState.buildings.library = 1;
  scienceState.jobs.scholar = 1;
  scienceState.resources.science = 200;

  const freshState = createInitialState();

  const timelines = [
    {
      id: 'timeline-1',
      name: 'Timeline 1',
      state: scienceState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
    {
      id: 'timeline-2',
      name: 'Timeline 2',
      state: freshState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
  ];

  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 3, timelines });

  const resourceCards = findAll(root, (el) => el.classList?.contains('resource-card'));
  const scienceCard = resourceCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === 'Science'),
  );
  assert.ok(scienceCard, 'Science resource card should be mounted');

  const amountEl = findOne(scienceCard, (el) => el.classList?.contains('resource-amount'));
  const rateEl = findOne(scienceCard, (el) => el.classList?.contains('resource-rate'));
  const deficitBadge = findOne(scienceCard, (el) => el.classList?.contains('status-deficit'));
  const progressFill = findOne(scienceCard, (el) => el.classList?.contains('progress-fill'));

  assert.equal(findOne(scienceCard, (el) => el.classList?.contains('status-full')), null);
  assert.equal(scienceCard.hidden, false);
  assert.equal(amountEl.textContent, '200.0 / 200');
  assert.equal(rateEl.textContent, '+0.44/s');
  assert.equal(rateEl.classList.contains('is-positive'), true);
  assert.equal(scienceCard.classList.contains('is-full'), true);
  assert.equal(scienceCard.dataset.tooltipStatus, 'Full');
  assert.equal(progressFill.style.width, '100.00%');

  // Switch to Timeline 2 (no Library, 0 Science)
  ui.update({ version: 1, activeTimelineId: 'timeline-2', nextNumber: 3, timelines });

  assert.equal(scienceCard.hidden, true);
  assert.equal(amountEl.textContent, '0 / 0');
  assert.equal(rateEl.textContent, '+0.0/s');
  assert.equal(rateEl.classList.contains('is-positive'), false);
  assert.equal(rateEl.classList.contains('is-negative'), false);
  assert.equal(scienceCard.classList.contains('is-full'), false);
  assert.equal(scienceCard.classList.contains('is-deficit'), false);
  assert.equal(deficitBadge.hidden, true);
  assert.equal(progressFill.style.width, '0.00%');
  assert.equal(scienceCard.dataset.tooltipStatus, 'Full in —');

  // Switch back to Timeline 1
  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 3, timelines });

  assert.equal(scienceCard.hidden, false);
  assert.equal(amountEl.textContent, '200.0 / 200');
  assert.equal(rateEl.textContent, '+0.44/s');
  assert.equal(scienceCard.classList.contains('is-full'), true);
});

test('main.css explicitly hides .resource-card[hidden] with display: none', async () => {
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.resource-list\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.resource-card\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.progress-track\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.building-max-progress-track\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
  assert.equal(css.includes('.status-full'), false);
});

test('Barn card renders locked until Agriculture is researched, unlocks with max count 6, and restores locked state on tab switch', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false },
  });

  const lockedState = createInitialState();
  lockedState.resources.wood = 50;

  const unlockedState = createInitialState();
  unlockedState.technologies.agriculture = true;
  unlockedState.resources.wood = 50;

  const timelines = [
    {
      id: 'timeline-1',
      name: 'Timeline 1',
      state: lockedState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
    {
      id: 'timeline-2',
      name: 'Timeline 2',
      state: unlockedState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
  ];

  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 3, timelines });

  const buildingCards = findAll(root, (el) => el.classList?.contains('building-card'));
  const barnCard = buildingCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Barn'),
  );
  assert.ok(barnCard, 'Barn building card should be mounted');

  const button = findOne(barnCard, (el) => el.classList?.contains('building-btn'));
  const countEl = findOne(barnCard, (el) => el.classList?.contains('building-count'));
  const maxTrack = findOne(barnCard, (el) => el.classList?.contains('building-max-progress-track'));

  // Locked state (timeline-1 has Hide locked/max = false, so all storage effects are visible)
  assert.equal(barnCard.classList.contains('is-locked'), true);
  assert.equal(button.disabled, true);
  assert.equal(button.classList.contains('is-affordable'), false);
  assert.equal(countEl.textContent, '0');
  assert.equal(maxTrack.hidden, true);
  assert.equal(barnCard.dataset.tooltipStatus, 'Requires Agriculture');
  assert.equal(barnCard.dataset.tooltipMax, '');
  assert.equal(
    barnCard.dataset.tooltipEffect,
    '+2,500 Max Food · +200 Max Wood · +250 Max Minerals · +50 Max Iron · +10 Max Gold · +50 Max Coal',
  );

  // Switch to unlocked timeline (timeline-2 has default Hide locked/max = true, filtering locked resources)
  ui.update({ version: 1, activeTimelineId: 'timeline-2', nextNumber: 3, timelines });

  assert.equal(barnCard.classList.contains('is-locked'), false);
  assert.equal(button.disabled, false);
  assert.equal(button.classList.contains('is-affordable'), true);
  assert.equal(countEl.textContent, '0 / 6');
  assert.equal(maxTrack.hidden, false);
  assert.equal(barnCard.dataset.tooltipStatus, 'Ready');
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood');
  assert.ok(barnCard.dataset.tooltipMax.length > 0);

  // Switch back to locked timeline
  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 3, timelines });

  assert.equal(barnCard.classList.contains('is-locked'), true);
  assert.equal(button.disabled, true);
  assert.equal(button.classList.contains('is-affordable'), false);
  assert.equal(countEl.textContent, '0');
  assert.equal(maxTrack.hidden, true);
  assert.equal(barnCard.dataset.tooltipStatus, 'Requires Agriculture');
  assert.equal(barnCard.dataset.tooltipMax, '');
});

test('workforce moves upkeep to tooltip, toggles 1/5/All quantity, and disables auto on minus click', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const callOrder = [];
  const quantityChanges = [];

  const ui = mountUI(root, {
    initialJobQuantity: 5,
    onAssignJob(jobId, delta) {
      callOrder.push({ kind: 'assign', jobId, delta });
    },
    onToggleAutoJob(jobId, enabled) {
      callOrder.push({ kind: 'auto', jobId, enabled });
    },
    onChangeJobQuantity(quantity) {
      quantityChanges.push(quantity);
    },
  });

  const summary = findOne(root, (el) => el.classList?.contains('workforce-summary'));
  assert.ok(summary, 'Workforce summary should be mounted');
  assert.equal(
    findOne(summary, (el) => el.classList?.contains('workforce-upkeep')),
    null,
    'Visible .workforce-upkeep element should be removed',
  );
  assert.equal(
    findOne(summary, (el) => el.classList?.contains('morale-stat')),
    null,
    'Visible .morale-stat element should be removed',
  );

  const statsEl = findOne(summary, (el) => el.classList?.contains('workforce-stats'));
  assert.ok(statsEl, 'Workforce stats wrapper should be mounted');
  assert.equal(
    statsEl.dataset.tooltip,
    'Each settler consumes 0.6 Food/s.\nBase 100% morale (-2% per settler over 5). Stocked luxuries and Festivals raise worker output.',
  );
  assert.equal(statsEl.dataset.tooltipEffect, 'Morale: 100% · Job output ×1.00');
  assert.equal(statsEl.dataset.tooltipStatus, 'Upkeep: 0.0 Food/s');
  assert.equal(statsEl.dataset.tooltipStatusTone, 'muted');
  assert.equal(statsEl.dataset.tooltipMax, 'No active luxuries');
  assert.equal(statsEl.dataset.tooltipMaxTone, 'muted');

  const qtyButtons = findAll(summary, (el) => el.classList?.contains('qty-btn'));
  assert.deepEqual(
    qtyButtons.map((btn) => btn.textContent),
    ['1', '5', 'All'],
  );
  const [btn1, btn5, btnAll] = qtyButtons;

  // Initial quantity from initialJobQuantity: 5
  assert.equal(btn1.classList.contains('is-active'), false);
  assert.equal(btn1.getAttribute('aria-pressed'), 'false');
  assert.equal(btn5.classList.contains('is-active'), true);
  assert.equal(btn5.getAttribute('aria-pressed'), 'true');
  assert.equal(btnAll.classList.contains('is-active'), false);

  const jobCards = findAll(root, (el) => el.classList?.contains('job-card'));
  const woodcutterCard = jobCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Woodcutter'),
  );
  assert.ok(woodcutterCard);
  const minusBtn = findOne(woodcutterCard, (el) => el.textContent === '−');
  const plusBtn = findOne(woodcutterCard, (el) => el.textContent === '+');

  assert.equal(minusBtn.getAttribute('aria-label'), 'Remove 5 Woodcutter');
  assert.equal(plusBtn.getAttribute('aria-label'), 'Assign 5 Woodcutter');

  // Update with 1 Hut (2 settlers, 1 woodcutter, 1 idle) and auto ON for woodcutter
  const state = createInitialState();
  state.buildings.hut = 1;
  state.jobs.woodcutter = 1;
  const autoplay = createDefaultAutoplay();
  autoplay.jobs.woodcutter = true;

  ui.update({
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
  });

  assert.equal(statsEl.dataset.tooltipStatus, 'Upkeep: -1.2 Food/s');
  assert.equal(statsEl.dataset.tooltipStatusTone, 'deficit');

  // Clicking + with quantity=5 and auto=ON does NOT disable auto
  plusBtn.click();
  assert.deepEqual(callOrder, [{ kind: 'assign', jobId: 'woodcutter', delta: 5 }]);

  // Clicking - with quantity=5 and auto=ON disables auto BEFORE dispatching negative delta
  callOrder.length = 0;
  minusBtn.click();
  assert.deepEqual(callOrder, [
    { kind: 'auto', jobId: 'woodcutter', enabled: false },
    { kind: 'assign', jobId: 'woodcutter', delta: -5 },
  ]);

  // Simulate auto turned OFF in snapshot; clicking - again does NOT re-emit onToggleAutoJob
  autoplay.jobs.woodcutter = false;
  ui.update({
    version: 1,
    activeTimelineId: 'timeline-1',
    nextNumber: 2,
    timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
  });
  callOrder.length = 0;
  minusBtn.click();
  assert.deepEqual(callOrder, [{ kind: 'assign', jobId: 'woodcutter', delta: -5 }]);

  // Switch quantity to All
  btnAll.click();
  assert.equal(btn5.classList.contains('is-active'), false);
  assert.equal(btnAll.classList.contains('is-active'), true);
  assert.equal(btnAll.getAttribute('aria-pressed'), 'true');
  assert.equal(minusBtn.getAttribute('aria-label'), 'Remove all Woodcutter');
  assert.equal(plusBtn.getAttribute('aria-label'), 'Assign all Woodcutter');

  callOrder.length = 0;
  plusBtn.click();
  minusBtn.click();
  assert.deepEqual(callOrder, [
    { kind: 'assign', jobId: 'woodcutter', delta: Number.MAX_SAFE_INTEGER },
    { kind: 'assign', jobId: 'woodcutter', delta: -Number.MAX_SAFE_INTEGER },
  ]);

  // Switch quantity to 1
  btn1.click();
  assert.equal(btn1.classList.contains('is-active'), true);
  assert.equal(minusBtn.getAttribute('aria-label'), 'Remove Woodcutter');
  assert.equal(plusBtn.getAttribute('aria-label'), 'Assign Woodcutter');

  callOrder.length = 0;
  plusBtn.click();
  minusBtn.click();
  assert.deepEqual(callOrder, [
    { kind: 'assign', jobId: 'woodcutter', delta: 1 },
    { kind: 'assign', jobId: 'woodcutter', delta: -1 },
  ]);
  assert.deepEqual(quantityChanges, ['all', 1]);
});

test('Stamina, Furs, Ivory, White Stags, Send Hunters, and Morale render, update, and reset cleanly across timelines', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const launches = [];
  const autoExpeditions = [];
  const ui = mountUI(root, {
    onLaunchExpedition(expeditionId) {
      launches.push(expeditionId);
    },
    onToggleAutoExpedition(expeditionId, enabled) {
      autoExpeditions.push({ expeditionId, enabled });
    },
  });

  const freshState = createInitialState();

  const huntingState = createInitialState();
  huntingState.technologies.archery = true;
  huntingState.buildings.hut = 1; // 2 settlers, Stamina cap = 150
  huntingState.jobs.woodcutter = 1;
  huntingState.jobs.hunter = 1;
  huntingState.resources.stamina = 100;
  huntingState.resources.furs = 30;
  huntingState.resources.ivory = 10;
  huntingState.resources.whiteStags = 0.05;

  const oneLuxuryState = createInitialState();
  oneLuxuryState.technologies.archery = true;
  oneLuxuryState.buildings.hut = 1;
  oneLuxuryState.resources.furs = 5;

  const timelines = [
    {
      id: 'timeline-1',
      name: 'Timeline 1',
      state: freshState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
    {
      id: 'timeline-2',
      name: 'Timeline 2',
      state: huntingState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
    {
      id: 'timeline-3',
      name: 'Timeline 3',
      state: oneLuxuryState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
  ];

  const findResourceCard = (label) =>
    findAll(root, (el) => el.classList?.contains('resource-card')).find((card) =>
      findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === label),
    );

  const staminaCard = findResourceCard('Stamina');
  const fursCard = findResourceCard('Furs');
  const ivoryCard = findResourceCard('Ivory');
  const stagsCard = findResourceCard('White Stags');
  assert.ok(staminaCard && fursCard && ivoryCard && stagsCard);

  const sendHuntersCard = findAll(root, (el) => el.classList?.contains('expedition-card')).find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Send Hunters'),
  );
  assert.ok(sendHuntersCard, 'Send Hunters expedition card should be mounted');
  const sendHuntersBtn = findOne(sendHuntersCard, (el) => el.classList?.contains('building-btn'));
  const sendHuntersAuto = findOne(sendHuntersCard, (el) => el.classList?.contains('auto-buy-checkbox'));
  assert.equal(sendHuntersCard.dataset.tooltipEffect, 'Yields 30 Furs, 10 Ivory, 0.05 White Stags');
  assert.equal(sendHuntersCard.dataset.tooltipCost, 'Cost: 100 Stamina');

  assert.equal(
    findOne(root, (el) => el.classList?.contains('morale-stat')),
    null,
    'Visible .morale-stat element should be removed',
  );
  assert.equal(
    findOne(fursCard, (el) => el.classList?.contains('status-luxury')),
    null,
    'Visible .status-luxury pill should be removed from Furs',
  );
  assert.equal(
    findOne(ivoryCard, (el) => el.classList?.contains('status-luxury')),
    null,
    'Visible .status-luxury pill should be removed from Ivory',
  );

  const statsEl = findOne(root, (el) => el.classList?.contains('workforce-stats'));
  assert.ok(statsEl, 'Workforce stats wrapper should be mounted');

  const woodcutterCard = findAll(root, (el) => el.classList?.contains('job-card')).find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Woodcutter'),
  );
  assert.ok(woodcutterCard);

  // Timeline 1: Archery locked, no hunting resources, 100% morale in tooltip
  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 4, timelines });

  assert.equal(staminaCard.hidden, true);
  assert.equal(fursCard.hidden, true);
  assert.equal(ivoryCard.hidden, true);
  assert.equal(stagsCard.hidden, true);
  assert.equal(fursCard.dataset.tooltipEffect, '+10% Morale while in stock');
  assert.equal(ivoryCard.dataset.tooltipEffect, '+10% Morale while in stock');
  assert.equal(sendHuntersCard.classList.contains('is-locked'), true);
  assert.equal(sendHuntersBtn.disabled, true);
  assert.equal(sendHuntersCard.dataset.tooltipStatus, 'Requires Archery');
  assert.equal(statsEl.dataset.tooltipEffect, 'Morale: 100% · Job output ×1.00');
  assert.equal(statsEl.dataset.tooltipMax, 'No active luxuries');
  assert.equal(statsEl.dataset.tooltipMaxTone, 'muted');

  // Timeline 3: 1 luxury active -> 110% morale in tooltip
  ui.update({ version: 1, activeTimelineId: 'timeline-3', nextNumber: 4, timelines });
  assert.equal(statsEl.dataset.tooltipEffect, 'Morale: 110% · Job output ×1.10');
  assert.equal(statsEl.dataset.tooltipMax, 'Luxuries: Furs +10%');
  assert.equal(statsEl.dataset.tooltipMaxTone, 'ready');
  assert.equal(fursCard.dataset.tooltipEffect, 'Active · +10% Morale');
  assert.equal(ivoryCard.dataset.tooltipEffect, '+10% Morale while in stock');

  // Timeline 2: Archery unlocked, 100/150 Stamina, both luxuries stocked, 0.05 White Stags
  ui.update({ version: 1, activeTimelineId: 'timeline-2', nextNumber: 4, timelines });

  assert.equal(staminaCard.hidden, false);
  assert.equal(
    findOne(staminaCard, (el) => el.classList?.contains('resource-amount')).textContent,
    '100.0 / 150',
  );
  assert.equal(
    findOne(staminaCard, (el) => el.classList?.contains('progress-track')).hidden,
    false,
  );

  assert.equal(fursCard.hidden, false);
  assert.equal(
    findOne(fursCard, (el) => el.classList?.contains('resource-amount')).textContent,
    '30.0',
  );
  assert.equal(
    findOne(fursCard, (el) => el.classList?.contains('progress-track')).hidden,
    true,
  );
  assert.equal(fursCard.dataset.tooltipEffect, 'Active · +10% Morale');
  assert.match(fursCard.dataset.tooltipStatus, /^Empty in /);
  assert.equal(fursCard.dataset.tooltipStatusTone, 'waiting');
  assert.equal(
    findOne(fursCard, (el) => el.classList?.contains('status-deficit')).hidden,
    true,
  );
  assert.equal(fursCard.classList.contains('is-deficit'), false);

  assert.equal(ivoryCard.hidden, false);
  assert.equal(
    findOne(ivoryCard, (el) => el.classList?.contains('resource-amount')).textContent,
    '10.0',
  );
  assert.equal(ivoryCard.dataset.tooltipEffect, 'Active · +10% Morale');
  assert.match(ivoryCard.dataset.tooltipStatus, /^Empty in /);
  assert.equal(ivoryCard.dataset.tooltipStatusTone, 'waiting');

  assert.equal(stagsCard.hidden, false);
  assert.equal(
    findOne(stagsCard, (el) => el.classList?.contains('resource-amount')).textContent,
    '0.05',
  );
  assert.equal(
    findOne(stagsCard, (el) => el.classList?.contains('progress-track')).hidden,
    true,
  );

  assert.equal(statsEl.dataset.tooltipEffect, 'Morale: 120% · Job output ×1.20');
  assert.equal(statsEl.dataset.tooltipMax, 'Luxuries: Furs +10% · Ivory +10%');
  assert.equal(statsEl.dataset.tooltipMaxTone, 'ready');
  assert.equal(
    woodcutterCard.dataset.tooltipEffect,
    '+0.24 Wood/s each · Total: +0.24 Wood/s',
  );

  assert.equal(sendHuntersCard.classList.contains('is-locked'), false);
  assert.equal(sendHuntersBtn.disabled, false);
  assert.equal(sendHuntersBtn.classList.contains('is-affordable'), true);
  assert.equal(sendHuntersCard.dataset.tooltipStatus, 'Ready');

  sendHuntersBtn.click();
  assert.deepEqual(launches, ['sendHunters']);

  sendHuntersAuto.checked = true;
  for (const fn of sendHuntersAuto.listeners.get('change') ?? []) {
    fn({ target: sendHuntersAuto });
  }
  assert.deepEqual(autoExpeditions, [{ expeditionId: 'sendHunters', enabled: true }]);

  // Switch back to fresh Timeline 1: hunting resources hide, Send Hunters relocks, morale resets in tooltip
  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 4, timelines });

  assert.equal(staminaCard.hidden, true);
  assert.equal(fursCard.hidden, true);
  assert.equal(ivoryCard.hidden, true);
  assert.equal(stagsCard.hidden, true);
  assert.equal(fursCard.dataset.tooltipEffect, '+10% Morale while in stock');
  assert.equal(ivoryCard.dataset.tooltipEffect, '+10% Morale while in stock');
  assert.equal(sendHuntersCard.classList.contains('is-locked'), true);
  assert.equal(sendHuntersBtn.disabled, true);
  assert.equal(statsEl.dataset.tooltipEffect, 'Morale: 100% · Job output ×1.00');
  assert.equal(statsEl.dataset.tooltipMax, 'No active luxuries');
  assert.equal(statsEl.dataset.tooltipMaxTone, 'muted');
});

test('offline summary banner renders multi-timeline gains and autoplay actions, dismisses on click, and hides via CSS', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false },
  });
  const banner = findOne(root, (el) => el.classList?.contains('offline-banner'));
  assert.ok(banner);
  assert.equal(banner.hidden, true);

  ui.showOfflineSummary({
    elapsedMs: 3_600_000,
    elapsedSeconds: 3600,
    activeTimelineId: 'timeline-2',
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        speed: 1,
        ticksSimulated: 72_000,
        simulatedSeconds: 3600,
        resourceDeltas: { food: 120, furs: -5.5 },
        buildings: { gardenPlot: 2 },
        technologies: ['agriculture'],
        jobs: { woodcutter: -1, farmer: 1 },
        recipes: { refineFood: 3 },
        expeditions: { sendHunters: 4 },
      },
      {
        id: 'timeline-2',
        name: 'Timeline 2',
        speed: 10,
        ticksSimulated: 720_000,
        simulatedSeconds: 36_000,
        resourceDeltas: {},
        buildings: {},
        technologies: [],
        jobs: {},
        recipes: {},
        expeditions: {},
      },
    ],
  });

  assert.equal(banner.hidden, false);
  const durationEl = findOne(banner, (el) => el.classList?.contains('offline-banner-duration'));
  assert.equal(durationEl.textContent, 'Away for 1h 00m 00s');

  const items = findAll(banner, (el) => el.classList?.contains('offline-timeline-item'));
  assert.equal(items.length, 2);
  assert.equal(items[0].classList.contains('is-active'), false);
  assert.equal(items[1].classList.contains('is-active'), true);

  const chips = findAll(items[0], (el) => el.classList?.contains('offline-chip')).map((c) => c.textContent);
  assert.deepEqual(chips, [
    '+120 Food',
    '−5.5 Furs',
    '+2 Garden Plot',
    'Researched Agriculture',
    '−1 Woodcutter',
    '+1 Farmer',
    'Refine Food ×3',
    'Send Hunters ×4',
  ]);

  const emptyMsg = findOne(items[1], (el) => el.classList?.contains('offline-empty'));
  assert.equal(emptyMsg.textContent, 'No changes while away');

  const dismissBtn = findOne(banner, (el) => el.classList?.contains('offline-banner-dismiss'));
  dismissBtn.click();
  assert.equal(banner.hidden, true);

  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.offline-banner\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
});

test('timeline tabs render compact 2-item summaries, full hover tooltips, and non-luxury deficit badges', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false },
  });

  // 1. Fresh start: Food + Plots
  const freshState = createInitialState();

  // 2. Wood refined with 0 population: Food + Wood
  const woodZeroPopState = createInitialState();
  woodZeroPopState.resources.food = 250;
  woodZeroPopState.resources.wood = 5;

  // 3. Early settlement (2 Pop, no Science): Pop + Wood
  const earlySettlementState = createInitialState();
  earlySettlementState.buildings.gardenPlot = 3; // 2.4 Food/s >= 1.2 Food/s upkeep
  earlySettlementState.buildings.hut = 1; // 2 settlers
  earlySettlementState.jobs.woodcutter = 2; // +0.4 Wood/s
  earlySettlementState.resources.food = 120;
  earlySettlementState.resources.wood = 18;

  // 4. Science active before first tech: Pop + compact Sci
  const scienceState = createInitialState();
  scienceState.buildings.gardenPlot = 3;
  scienceState.buildings.hut = 1; // 2 settlers
  scienceState.buildings.library = 8; // Science cap 1,600
  scienceState.jobs.scholar = 1;
  scienceState.resources.food = 400;
  scienceState.resources.wood = 40;
  scienceState.resources.science = 1500;

  // 5. 1/4 Techs researched + food deficit
  const oneTechDeficitState = createInitialState();
  oneTechDeficitState.buildings.hut = 2; // 4 settlers -> -2.4 Food/s upkeep
  oneTechDeficitState.buildings.library = 1;
  oneTechDeficitState.technologies.agriculture = true;
  oneTechDeficitState.resources.food = 150;
  oneTechDeficitState.resources.wood = 50;
  oneTechDeficitState.resources.science = 20;

  // 6. 11/11 Techs researched + luxury decay only (no non-luxury deficit)
  const allTechsLuxuryDecayState = createInitialState();
  allTechsLuxuryDecayState.buildings.gardenPlot = 5; // +4.0 Food/s > 2.4 Food/s upkeep
  allTechsLuxuryDecayState.buildings.hut = 2; // 4 settlers
  allTechsLuxuryDecayState.buildings.library = 1;
  allTechsLuxuryDecayState.technologies.agriculture = true;
  allTechsLuxuryDecayState.technologies.archery = true;
  allTechsLuxuryDecayState.technologies.animalHusbandry = true;
  allTechsLuxuryDecayState.technologies.mining = true;
  allTechsLuxuryDecayState.technologies.metalWorking = true;
  allTechsLuxuryDecayState.technologies.mathematics = true;
  allTechsLuxuryDecayState.technologies.construction = true;
  allTechsLuxuryDecayState.technologies.engineering = true;
  allTechsLuxuryDecayState.technologies.machinery = true;
  allTechsLuxuryDecayState.technologies.writing = true;
  allTechsLuxuryDecayState.technologies.drama = true;
  allTechsLuxuryDecayState.technologies.currency = true;
  allTechsLuxuryDecayState.technologies.philosophy = true;
  allTechsLuxuryDecayState.technologies.calendar = true;
  allTechsLuxuryDecayState.technologies.theology = true;
  allTechsLuxuryDecayState.technologies.civilService = true;
  allTechsLuxuryDecayState.technologies.navigation = true;
  allTechsLuxuryDecayState.technologies.cartography = true;
  allTechsLuxuryDecayState.technologies.chemistry = true;
  allTechsLuxuryDecayState.technologies.electricity = true;
  allTechsLuxuryDecayState.technologies.metallurgy = true;
  allTechsLuxuryDecayState.technologies.industrialization = true;
  allTechsLuxuryDecayState.technologies.combustion = true;
  allTechsLuxuryDecayState.technologies.astronomy = true;
  allTechsLuxuryDecayState.technologies.acoustics = true;
  allTechsLuxuryDecayState.technologies.physics = true;
  allTechsLuxuryDecayState.technologies.nuclearFission = true;
  allTechsLuxuryDecayState.technologies.particlePhysics = true;
  allTechsLuxuryDecayState.technologies.robotics = true;
  allTechsLuxuryDecayState.technologies.rocketry = true;
  allTechsLuxuryDecayState.technologies.orbitalEngineering = true;
  allTechsLuxuryDecayState.technologies.deepSpacePropulsion = true;
  allTechsLuxuryDecayState.technologies.exoticPhysics = true;
  allTechsLuxuryDecayState.technologies.chronology = true;
  allTechsLuxuryDecayState.technologies.temporalAnchoring = true;
  allTechsLuxuryDecayState.technologies.deepTimeEngineering = true;
  allTechsLuxuryDecayState.resources.food = 600;
  allTechsLuxuryDecayState.resources.wood = 80;
  allTechsLuxuryDecayState.resources.furs = 25; // decays at -0.08/s, luxury only!

  const timelines = [
    { id: 't1', name: 'Fresh', state: freshState, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't2', name: 'Refined', state: woodZeroPopState, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't3', name: 'Camp', state: earlySettlementState, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't4', name: 'Scholars', state: scienceState, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't5', name: 'Starving', state: oneTechDeficitState, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't6', name: 'Luxury', state: allTechsLuxuryDecayState, autoplay: createDefaultAutoplay(), speed: 1 },
  ];

  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 7, timelines });

  const tabs = findAll(root, (el) => el.classList?.contains('timeline-tab'));
  assert.equal(tabs.length, 6);

  const getTabParts = (tab) => ({
    tab,
    selectBtn: findOne(tab, (el) => el.classList?.contains('timeline-tab-select')),
    metaEl: findOne(tab, (el) => el.classList?.contains('timeline-tab-meta')),
    deficitBadge: findOne(tab, (el) => el.classList?.contains('timeline-tab-deficit')),
  });

  const [t1, t2, t3, t4, t5, t6] = tabs.map(getTabParts);

  // Progression stage compact 2-item summaries
  assert.equal(t1.metaEl.textContent, '12 Food · 0 Plots');
  assert.equal(t2.metaEl.textContent, '250 Food · 5 Wood');
  assert.equal(t3.metaEl.textContent, '2 Pop · 18 Wood');
  assert.equal(t4.metaEl.textContent, '2 Pop · 1.5K Sci');
  assert.equal(t5.metaEl.textContent, '4 Pop · 1/36 Techs');
  assert.equal(t6.metaEl.textContent, '4 Pop · 36/36 Techs');

  // Tooltip datasets live on selectBtn (never tab root)
  assert.equal(t1.tab.dataset.tooltip, undefined);
  assert.equal(t1.selectBtn.dataset.tooltip, 'Food: 12');
  assert.equal(t1.selectBtn.dataset.tooltipEffect, '0 Garden Plots');
  assert.equal(t1.selectBtn.dataset.tooltipStatus, 'Techs: 0/36');
  assert.equal(t1.selectBtn.dataset.tooltipStatusTone, 'muted');
  assert.equal(t1.selectBtn.dataset.tooltipMax, '');

  assert.equal(t4.selectBtn.dataset.tooltipStatus, 'Techs: 0/36');
  assert.match(t4.selectBtn.dataset.tooltip, /Science: 1\.5K \(\+0\.72\/s\)/);
  assert.equal(t4.selectBtn.dataset.tooltipEffect, '2 Settlers (1 idle) · Morale 100%');

  // Non-luxury Food deficit triggers badge, .is-deficit, and tooltipMax alert
  assert.equal(t5.deficitBadge.hidden, false);
  assert.equal(t5.tab.classList.contains('is-deficit'), true);
  assert.equal(t5.selectBtn.dataset.tooltipStatus, 'Techs: 1/36');
  assert.equal(t5.selectBtn.dataset.tooltipStatusTone, 'active');
  assert.equal(t5.selectBtn.dataset.tooltipMax, 'Deficit: Food (-2.4/s)');
  assert.equal(t5.selectBtn.dataset.tooltipMaxTone, 'deficit');

  // Luxury-only decay (Furs) does NOT trigger deficit badge or .is-deficit, and 36/36 techs has ready tone
  assert.equal(t6.deficitBadge.hidden, true);
  assert.equal(t6.tab.classList.contains('is-deficit'), false);
  assert.equal(t6.selectBtn.dataset.tooltipStatus, 'Techs: 36/36');
  assert.equal(t6.selectBtn.dataset.tooltipStatusTone, 'ready');
  assert.equal(t6.selectBtn.dataset.tooltipEffect, '4 Settlers (4 idle) · Morale 110%');
  assert.equal(t6.selectBtn.dataset.tooltipMax, '');
  assert.match(t6.selectBtn.dataset.tooltip, /Furs: 25 \(-0\.08\/s\)/);

  // CSS rules verification
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.timeline-tab-deficit\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.ui-tooltip-desc\s*\{[^}]*white-space:\s*pre-line\s*;/);
});

test('researched tech cards and purchased upgrade cards show grey Researched/Upgraded badges and empty progress bars', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false, 'timeline-2': false },
  });
  const completedState = createInitialState();
  completedState.buildings.library = 1;
  completedState.buildings.workshop = 1;
  completedState.technologies.agriculture = true;
  completedState.upgrades.foodEnrichment = true;

  const freshState = createInitialState();

  const timelines = [
    {
      id: 'timeline-1',
      name: 'Timeline 1',
      state: completedState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
    {
      id: 'timeline-2',
      name: 'Timeline 2',
      state: freshState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
  ];

  ui.update({ version: 1, activeTimelineId: 'timeline-1', nextNumber: 3, timelines });

  const techCards = findAll(root, (el) => el.classList?.contains('tech-card'));
  const agricultureCard = techCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Agriculture'),
  );
  const archeryCard = techCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Archery'),
  );
  assert.ok(agricultureCard && archeryCard, 'Tech cards should be mounted');

  const techHeader = findOne(agricultureCard, (el) => el.classList?.contains('building-header'));
  const techBadge = findOne(agricultureCard, (el) => el.classList?.contains('status-pill'));
  const techBtn = findOne(agricultureCard, (el) => el.classList?.contains('building-btn'));
  const techFill = findOne(agricultureCard, (el) => el.classList?.contains('building-progress-fill'));

  assert.equal(techHeader.children.length, 2);
  assert.equal(techHeader.children[0].textContent, 'Agriculture');
  assert.ok(techBadge);
  assert.equal(techBadge.classList.contains('status-complete'), true);
  assert.equal(techBadge.textContent, 'Researched');
  assert.equal(techBadge.hidden, false);
  assert.equal(agricultureCard.classList.contains('is-researched'), true);
  assert.equal(techBtn.disabled, true);
  assert.equal(techBtn.classList.contains('is-affordable'), false);
  assert.equal(techFill.style.width, '0%');
  assert.equal(techFill.classList.contains('is-ready'), false);
  assert.equal(techFill.classList.contains('is-waiting'), false);
  assert.equal(techFill.classList.contains('is-capped'), false);
  assert.equal(agricultureCard.dataset.tooltipStatus, 'Researched');

  const archeryBadge = findOne(archeryCard, (el) => el.classList?.contains('status-pill'));
  assert.ok(archeryBadge);
  assert.equal(archeryBadge.hidden, true);

  const upgradeCards = findAll(root, (el) => el.classList?.contains('upgrade-card'));
  const foodEnrichCard = upgradeCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Food Enrichment'),
  );
  const mineralHoesCard = upgradeCards.find((card) =>
    findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Mineral Hoes'),
  );
  assert.ok(foodEnrichCard && mineralHoesCard, 'Upgrade cards should be mounted');

  const upgradeHeader = findOne(foodEnrichCard, (el) => el.classList?.contains('building-header'));
  const upgradeBadge = findOne(foodEnrichCard, (el) => el.classList?.contains('status-pill'));
  const upgradeBtn = findOne(foodEnrichCard, (el) => el.classList?.contains('building-btn'));
  const upgradeFill = findOne(foodEnrichCard, (el) => el.classList?.contains('building-progress-fill'));

  assert.equal(upgradeHeader.children.length, 2);
  assert.equal(upgradeHeader.children[0].textContent, 'Food Enrichment');
  assert.ok(upgradeBadge);
  assert.equal(upgradeBadge.classList.contains('status-complete'), true);
  assert.equal(upgradeBadge.textContent, 'Upgraded');
  assert.equal(upgradeBadge.hidden, false);
  assert.equal(foodEnrichCard.classList.contains('is-purchased'), true);
  assert.equal(upgradeBtn.disabled, true);
  assert.equal(upgradeBtn.classList.contains('is-affordable'), false);
  assert.equal(upgradeFill.style.width, '0%');
  assert.equal(upgradeFill.classList.contains('is-ready'), false);
  assert.equal(upgradeFill.classList.contains('is-waiting'), false);
  assert.equal(upgradeFill.classList.contains('is-capped'), false);
  assert.equal(foodEnrichCard.dataset.tooltipStatus, 'Purchased');

  const mineralHoesBadge = findOne(mineralHoesCard, (el) => el.classList?.contains('status-pill'));
  assert.ok(mineralHoesBadge);
  assert.equal(mineralHoesBadge.hidden, true);

  // Switch to fresh timeline: badges hide again
  ui.update({ version: 1, activeTimelineId: 'timeline-2', nextNumber: 3, timelines });
  assert.equal(techBadge.hidden, true);
  assert.equal(agricultureCard.classList.contains('is-researched'), false);
  assert.equal(upgradeBadge.hidden, true);
  assert.equal(foodEnrichCard.classList.contains('is-purchased'), false);

  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.equal(css.includes('.tech-status-badge'), false);
  assert.match(
    css,
    /\.status-complete\s*\{[^}]*color:\s*var\(--text-secondary\)\s*;[^}]*background:\s*var\(--bg-canvas\)\s*;[^}]*border:\s*1px solid var\(--border-subtle\)\s*;/,
  );
  assert.match(
    css,
    /\.tech-card\.is-researched,\s*\.upgrade-card\.is-locked,\s*\.upgrade-card\.is-purchased,[^}]*opacity:\s*0\.78\s*;/,
  );
  assert.doesNotMatch(
    css,
    /\.tech-card\.is-researched,\s*\.upgrade-card\.is-purchased\s*\{\s*border-color:\s*rgba\(111,\s*185,\s*143/,
  );
});

test('Auto all toggle reflects off, partial, and all-on states per timeline and emits onToggleAllAuto', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const toggleCalls = [];
  const ui = mountUI(root, {
    onToggleAllAuto(enabled) {
      toggleCalls.push(enabled);
    },
  });

  const allOff = createDefaultAutoplay(false);
  const partial = createDefaultAutoplay(false);
  partial.buildings.gardenPlot = true;
  const allOn = createDefaultAutoplay(true);

  const timelines = [
    { id: 't1', name: 'Off', state: createInitialState(), autoplay: allOff, speed: 1 },
    { id: 't2', name: 'Partial', state: createInitialState(), autoplay: partial, speed: 1 },
    { id: 't3', name: 'AllOn', state: createInitialState(), autoplay: allOn, speed: 1 },
  ];

  const allAutoToggle = findOne(root, (el) => el.classList?.contains('global-auto-toggle'));
  assert.ok(allAutoToggle, 'Global auto toggle should be mounted');
  const allAutoCheckbox = findOne(allAutoToggle, (el) => el.type === 'checkbox');
  assert.ok(allAutoCheckbox, 'Global auto checkbox should be mounted');
  assert.equal(allAutoCheckbox.getAttribute('aria-label'), 'Auto all');

  // All off
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 4, timelines });
  assert.equal(allAutoCheckbox.checked, false);
  assert.equal(allAutoCheckbox.indeterminate, false);
  assert.equal(allAutoToggle.classList.contains('is-active'), false);
  assert.equal(allAutoToggle.classList.contains('is-partial'), false);
  assert.equal(allAutoToggle.dataset.tooltipStatusTone, 'muted');
  assert.match(allAutoToggle.dataset.tooltipStatus, /^0\/\d+ enabled · Click to enable all$/);

  allAutoCheckbox.checked = true;
  for (const fn of allAutoCheckbox.listeners.get('change') ?? []) {
    fn({ target: allAutoCheckbox });
  }
  assert.deepEqual(toggleCalls, [true]);

  // Partial
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 4, timelines });
  assert.equal(allAutoCheckbox.checked, false);
  assert.equal(allAutoCheckbox.indeterminate, true);
  assert.equal(allAutoToggle.classList.contains('is-active'), false);
  assert.equal(allAutoToggle.classList.contains('is-partial'), true);
  assert.equal(allAutoToggle.dataset.tooltipStatusTone, 'capped');
  assert.match(allAutoToggle.dataset.tooltipStatus, /^1\/\d+ enabled · Click to enable all$/);

  // Clicking from indeterminate enables all (checkbox.checked becomes true)
  allAutoCheckbox.checked = true;
  for (const fn of allAutoCheckbox.listeners.get('change') ?? []) {
    fn({ target: allAutoCheckbox });
  }
  assert.deepEqual(toggleCalls, [true, true]);

  // All on
  ui.update({ version: 1, activeTimelineId: 't3', nextNumber: 4, timelines });
  assert.equal(allAutoCheckbox.checked, true);
  assert.equal(allAutoCheckbox.indeterminate, false);
  assert.equal(allAutoToggle.classList.contains('is-active'), true);
  assert.equal(allAutoToggle.classList.contains('is-partial'), false);
  assert.equal(allAutoToggle.dataset.tooltipStatusTone, 'ready');
  assert.match(allAutoToggle.dataset.tooltipStatus, /^All \d+ enabled · Click to disable all$/);

  allAutoCheckbox.checked = false;
  for (const fn of allAutoCheckbox.listeners.get('change') ?? []) {
    fn({ target: allAutoCheckbox });
  }
  assert.deepEqual(toggleCalls, [true, true, false]);
});

test('Hide locked/max timeline toggle replaces Hide researched, filters per timeline, treats full recipes as max, and hides empty sections', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const toggleCalls = [];
  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
    onToggleHideLockedOrMax(timelineId, enabled) {
      toggleCalls.push({ timelineId, enabled });
    },
  });

  const controlsActions = findOne(root, (el) => el.classList?.contains('timeline-controls-actions'));
  assert.ok(controlsActions);
  const hideToggle = findOne(controlsActions, (el) =>
    el.classList?.contains('hide-locked-max-toggle'),
  );
  assert.ok(hideToggle, 'Hide locked/max toggle should mount in .timeline-controls-actions');
  const hideCheckbox = findOne(hideToggle, (el) => el.type === 'checkbox');
  assert.ok(hideCheckbox);
  assert.equal(hideCheckbox.getAttribute('aria-label'), 'Hide locked/max');
  // Defaults to checked/active before first update
  assert.equal(hideCheckbox.checked, true);
  assert.equal(hideToggle.classList.contains('is-active'), true);
  assert.equal(hideToggle.dataset.tooltipStatus, 'Hiding locked and maxed items');
  assert.equal(hideToggle.dataset.tooltipStatusTone, 'ready');

  assert.equal(
    findOne(root, (el) => el.classList?.contains('status-full')),
    null,
    'Full status badge should be removed from resource cards',
  );
  assert.equal(
    findOne(root, (el) => el.textContent === 'Hide researched'),
    null,
    'Legacy Hide researched toggle should be removed',
  );
  assert.equal(
    findOne(root, (el) => el.classList?.contains('tech-empty-state')),
    null,
    'Legacy .tech-empty-state should be removed',
  );

  // t1: explicitly initialized with toggle OFF (false)
  const freshState = createInitialState();

  // t2: omitted from initialHideLockedOrMaxByTimeline -> defaults to ON (true);
  // Garden Plot=1 (Refine Food unlocked), Wood is full (200/200), Library=1, Agriculture researched,
  // 2 settlers assigned to Woodcutter (0 idle)
  const midState = createInitialState();
  midState.buildings.gardenPlot = 1;
  midState.buildings.hut = 1;
  midState.buildings.library = 1;
  midState.jobs.woodcutter = 2;
  midState.technologies.agriculture = true;
  midState.resources.food = 1000; // Full food
  midState.resources.wood = 200; // Full wood -> Refine Food has no room!

  // t3: omitted from initialHideLockedOrMaxByTimeline -> defaults to ON (true);
  // all buildings maxed (including Barn 6 and Smelter 16), all techs researched, wood full;
  // toggleable Smelter with owned > 0 stays visible for on/off control while non-toggleable maxed buildings hide
  const maxedState = createInitialState();
  maxedState.technologies.agriculture = true;
  maxedState.technologies.archery = true;
  maxedState.technologies.animalHusbandry = true;
  maxedState.technologies.mining = true;
  maxedState.technologies.metalWorking = true;
  maxedState.technologies.mathematics = true;
  maxedState.technologies.construction = true;
  maxedState.technologies.engineering = true;
  maxedState.technologies.machinery = true;
  maxedState.technologies.writing = true;
  maxedState.technologies.drama = true;
  maxedState.technologies.currency = true;
  maxedState.technologies.philosophy = true;
  maxedState.technologies.calendar = true;
  maxedState.technologies.theology = true;
  maxedState.technologies.civilService = true;
  maxedState.technologies.navigation = true;
  maxedState.technologies.cartography = true;
  maxedState.technologies.chemistry = true;
  maxedState.technologies.electricity = true;
  maxedState.technologies.metallurgy = true;
  maxedState.technologies.industrialization = true;
  maxedState.technologies.combustion = true;
  maxedState.technologies.astronomy = true;
  maxedState.technologies.acoustics = true;
  maxedState.technologies.physics = true;
  maxedState.technologies.nuclearFission = true;
  maxedState.technologies.particlePhysics = true;
  maxedState.technologies.robotics = true;
  maxedState.technologies.rocketry = true;
  maxedState.technologies.orbitalEngineering = true;
  maxedState.technologies.deepSpacePropulsion = true;
  maxedState.technologies.exoticPhysics = true;
  maxedState.buildings.barn = 6; // maxed at 1400 wood cap (7th costs 1437)
  maxedState.buildings.workshop = 20; // maxed at 1400 wood cap (21st costs 1637)
  maxedState.buildings.gardenPlot = 52; // maxed at 16000 food cap (53rd costs 17245)
  maxedState.buildings.hut = 9; // maxed at 1400 wood cap (10th costs 2560)
  maxedState.buildings.library = 29; // maxed at 1400 wood cap (30th costs 1438)
  maxedState.buildings.pasture = 36; // maxed at 1400 wood cap (37th costs 1532)
  maxedState.buildings.mine = 19; // maxed at 1400 wood cap (20th costs 1424)
  maxedState.buildings.smelter = 16; // maxed at 1750 minerals cap (17th costs 1872)
  maxedState.buildings.academy = 24; // maxed at 1400 wood / 1750 minerals cap (25th costs 1432 / 2004)
  maxedState.buildings.logHouse = 14; // maxed at 1400 wood / 1750 minerals cap (15th costs 1416 / 1769)
  maxedState.buildings.lumberMill = 14; // maxed at 1750 minerals / 350 iron cap (15th costs 1769 / 354)
  maxedState.buildings.aqueduct = 28; // maxed at 1750 minerals cap (29th costs 1792)
  maxedState.buildings.amphitheatre = 16; // maxed at 1750 minerals cap (17th costs 2340)
  maxedState.buildings.tradepost = 13; // maxed at 1750 minerals cap (14th costs 1846)
  maxedState.resources.wood = 1400; // Full wood -> Refine Food has no room

  const timelines = [
    { id: 't1', name: 'T1', state: freshState, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't2', name: 'T2', state: midState, autoplay: createDefaultAutoplay(), speed: 1 },
    {
      id: 't3',
      name: 'T3',
      state: maxedState,
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
  ];

  const findControlGroup = (subtitle) =>
    findAll(root, (el) => el.classList?.contains('control-group')).find((group) =>
      findOne(group, (el) => el.classList?.contains('section-subtitle') && el.textContent === subtitle),
    );

  const craftingGroup = findControlGroup('Crafting');
  const researchGroup = findControlGroup('Research');
  const structuresGroup = findControlGroup('Structures');
  const workforceGroup = findControlGroup('Workforce');
  const expeditionsGroup = findControlGroup('Expeditions');
  assert.ok(craftingGroup && researchGroup && structuresGroup && workforceGroup && expeditionsGroup);

  const findCardByTitle = (group, title) =>
    findAll(group, (el) => el.dataset?.tooltip !== undefined).find((card) =>
      findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === title),
    );

  const refineFoodCard = findCardByTitle(craftingGroup, 'Refine Food');
  const agricultureCard = findCardByTitle(researchGroup, 'Agriculture');
  const archeryCard = findCardByTitle(researchGroup, 'Archery');
  const gardenPlotCard = findCardByTitle(structuresGroup, 'Garden Plot');
  const barnCard = findCardByTitle(structuresGroup, 'Barn');
  const pastureCard = findCardByTitle(structuresGroup, 'Pasture');
  const stagPastureCard = findCardByTitle(structuresGroup, 'Stag Pasture');
  const smelterCard = findCardByTitle(structuresGroup, 'Smelter');
  const academyCard = findCardByTitle(structuresGroup, 'Academy');
  const logHouseCard = findCardByTitle(structuresGroup, 'Log House');
  const lumberMillCard = findCardByTitle(structuresGroup, 'Lumber Mill');
  const aqueductCard = findCardByTitle(structuresGroup, 'Aqueduct');
  const woodcutterCard = findCardByTitle(workforceGroup, 'Woodcutter');
  const farmerCard = findCardByTitle(workforceGroup, 'Farmer');
  const hunterCard = findCardByTitle(workforceGroup, 'Hunter');
  const sendHuntersCard = findCardByTitle(expeditionsGroup, 'Send Hunters');

  const foodResourceCard = findAll(root, (el) => el.classList?.contains('resource-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === 'Food'),
  );
  const woodResourceCard = findAll(root, (el) => el.classList?.contains('resource-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === 'Wood'),
  );

  // 1. t1 starts with toggle OFF (explicit false): locked cards and sections remain visible
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 4, timelines });
  assert.equal(hideCheckbox.checked, false);
  assert.equal(hideToggle.classList.contains('is-active'), false);
  assert.equal(hideToggle.dataset.tooltipStatus, 'Showing all items');
  assert.equal(barnCard.hidden, false);
  assert.equal(agricultureCard.hidden, false);
  assert.equal(researchGroup.hidden, false);
  assert.equal(farmerCard.hidden, false);
  assert.equal(sendHuntersCard.hidden, false);
  assert.equal(expeditionsGroup.hidden, false);

  // 2. Switch to t2 (omitted -> defaults to ON)
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 4, timelines });
  assert.equal(hideCheckbox.checked, true);
  assert.equal(hideToggle.classList.contains('is-active'), true);
  assert.equal(hideToggle.dataset.tooltipStatus, 'Hiding locked and maxed items');
  assert.equal(hideToggle.dataset.tooltipStatusTone, 'ready');

  // Full resources stay visible when in deficit (Food 1000/1000 at -0.4/s),
  // while full non-deficit resources (Wood 200/200 at +0.4/s) are hidden
  assert.equal(foodResourceCard.hidden, false);
  assert.equal(woodResourceCard.hidden, true);

  // Full-output recipe (Wood 200/200) is hidden and Crafting section hides when empty
  assert.equal(refineFoodCard.hidden, true);
  assert.equal(craftingGroup.hidden, true);

  // Agriculture is researched -> hidden; Archery is unlocked & unresearched -> visible
  assert.equal(agricultureCard.hidden, true);
  assert.equal(archeryCard.hidden, false);
  assert.equal(researchGroup.hidden, false);

  // Barn is unlocked and not maxed -> visible; Garden Plot not maxed -> visible
  assert.equal(gardenPlotCard.hidden, false);
  assert.equal(barnCard.hidden, false);
  assert.equal(structuresGroup.hidden, false);

  // Unlocked jobs remain visible even with 0 idle settlers; locked Hunter hides
  assert.equal(woodcutterCard.hidden, false);
  assert.equal(farmerCard.hidden, false);
  assert.equal(hunterCard.hidden, true);
  assert.equal(workforceGroup.hidden, false);

  // Send Hunters is locked -> hidden, so Expeditions section hides
  assert.equal(sendHuntersCard.hidden, true);
  assert.equal(expeditionsGroup.hidden, true);

  // Dropping Wood below cap on t2 makes Wood, Refine Food, and Crafting section visible again
  midState.resources.wood = 199;
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 4, timelines });
  assert.equal(woodResourceCard.hidden, false);
  assert.equal(refineFoodCard.hidden, false);
  assert.equal(craftingGroup.hidden, false);

  // 3. Switch back to t1: toggle state stays OFF for t1 (per-timeline isolation)
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 4, timelines });
  assert.equal(hideCheckbox.checked, false);
  assert.equal(barnCard.hidden, false);
  assert.equal(expeditionsGroup.hidden, false);

  // Toggle ON for t1: locked items & empty sections hide immediately and callback emits
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.deepEqual(toggleCalls, [{ timelineId: 't1', enabled: true }]);
  assert.equal(hideToggle.classList.contains('is-active'), true);
  assert.equal(barnCard.hidden, true);
  assert.equal(researchGroup.hidden, true); // Both Agriculture & Archery require Library=1
  assert.equal(expeditionsGroup.hidden, true); // Send Hunters requires Archery
  assert.equal(woodcutterCard.hidden, true); // Woodcutter requires Hut=1
  assert.equal(farmerCard.hidden, true);
  assert.equal(workforceGroup.hidden, true);

  // 4. Switch to t3 (omitted -> defaults to ON): all buildings maxed, techs researched, wood full
  ui.update({ version: 1, activeTimelineId: 't3', nextNumber: 4, timelines });
  assert.equal(hideCheckbox.checked, true);
  assert.equal(woodResourceCard.hidden, true);
  assert.equal(gardenPlotCard.hidden, true);
  assert.equal(barnCard.hidden, true);
  assert.equal(pastureCard.hidden, true);
  assert.equal(stagPastureCard.hidden, false); // unbounded building remains visible when unlocked
  assert.equal(smelterCard.hidden, false); // toggleable owned building remains visible when maxed
  assert.equal(academyCard.hidden, true);
  assert.equal(logHouseCard.hidden, true);
  assert.equal(lumberMillCard.hidden, true);
  assert.equal(aqueductCard.hidden, true);
  assert.equal(structuresGroup.hidden, false);
  assert.equal(refineFoodCard.hidden, true);
  assert.equal(craftingGroup.hidden, false); // workshop recipes produce uncapped goods
  assert.equal(researchGroup.hidden, true);
  assert.equal(expeditionsGroup.hidden, false);
  assert.equal(workforceGroup.hidden, false);

  // Toggle OFF on t3: everything returns immediately and emits enabled: false
  hideCheckbox.checked = false;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.deepEqual(toggleCalls, [
    { timelineId: 't1', enabled: true },
    { timelineId: 't3', enabled: false },
  ]);
  assert.equal(woodResourceCard.hidden, false);
  assert.equal(structuresGroup.hidden, false);
  assert.equal(craftingGroup.hidden, false);
  assert.equal(researchGroup.hidden, false);
  assert.equal(expeditionsGroup.hidden, false);
  assert.equal(gardenPlotCard.hidden, false);
  assert.equal(barnCard.hidden, false);

  // Toggle back ON on t3: hides maxed/full items & empty sections again and emits enabled: true
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.deepEqual(toggleCalls, [
    { timelineId: 't1', enabled: true },
    { timelineId: 't3', enabled: false },
    { timelineId: 't3', enabled: true },
  ]);
  assert.equal(woodResourceCard.hidden, true);
  assert.equal(structuresGroup.hidden, false);
  assert.equal(refineFoodCard.hidden, true);
  assert.equal(craftingGroup.hidden, false); // workshop recipes produce uncapped goods
  assert.equal(researchGroup.hidden, true);

  // When Smelter, Stag Pasture, and Construction-gated Warehouse are locked (owned 0) and all other buildings are maxed, Structures group hides
  maxedState.buildings.smelter = 0;
  maxedState.technologies.metalWorking = false;
  maxedState.technologies.animalHusbandry = false;
  maxedState.technologies.construction = false;
  maxedState.technologies.astronomy = false;
  maxedState.technologies.acoustics = false;
  ui.update({ version: 1, activeTimelineId: 't3', nextNumber: 4, timelines });
  assert.equal(smelterCard.hidden, true);
  assert.equal(stagPastureCard.hidden, true);
  assert.equal(academyCard.hidden, true);
  assert.equal(logHouseCard.hidden, true);
  assert.equal(lumberMillCard.hidden, true);
  assert.equal(aqueductCard.hidden, true);
  assert.equal(structuresGroup.hidden, true);
  assert.equal(researchGroup.hidden, false);

  // Switching back to t2 keeps t2 ON while t3 was toggled back ON
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 4, timelines });
  assert.equal(hideCheckbox.checked, true);
  assert.equal(expeditionsGroup.hidden, true);

  // 5. CSS rules verification
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.control-group\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.building-card\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.recipe-card\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.tech-card\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.job-card\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.expedition-card\[hidden\][^{]*\{[^}]*display:\s*none\s*;/);
  assert.equal(css.includes('.tech-empty-state'), false);
});

test('early-game unlock ladder reveals only Food and Garden Plot at tick 0 and unfolds step-by-step', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false },
  });
  const state = createInitialState();
  const timeline = {
    id: 't1',
    name: 'T1',
    state,
    autoplay: createDefaultAutoplay(),
    speed: 1,
  };
  const snapshot = { version: 1, activeTimelineId: 't1', nextNumber: 2, timelines: [timeline] };

  const findControlGroup = (subtitle) =>
    findAll(root, (el) => el.classList?.contains('control-group')).find((group) =>
      findOne(group, (el) => el.classList?.contains('section-subtitle') && el.textContent === subtitle),
    );
  const findResourceCard = (label) =>
    findAll(root, (el) => el.classList?.contains('resource-card')).find((card) =>
      findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === label),
    );
  const findCardByTitle = (group, title) =>
    findAll(group, (el) => el.dataset?.tooltip !== undefined).find((card) =>
      findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === title),
    );

  const foodCard = findResourceCard('Food');
  const woodCard = findResourceCard('Wood');
  const craftingGroup = findControlGroup('Crafting');
  const researchGroup = findControlGroup('Research');
  const structuresGroup = findControlGroup('Structures');
  const workforceGroup = findControlGroup('Workforce');
  const expeditionsGroup = findControlGroup('Expeditions');

  const refineFoodCard = findCardByTitle(craftingGroup, 'Refine Food');
  const gardenPlotCard = findCardByTitle(structuresGroup, 'Garden Plot');
  const hutCard = findCardByTitle(structuresGroup, 'Hut');
  const libraryCard = findCardByTitle(structuresGroup, 'Library');
  const barnCard = findCardByTitle(structuresGroup, 'Barn');
  const woodcutterCard = findCardByTitle(workforceGroup, 'Woodcutter');
  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );

  // 1. tick = 0 with default Hide locked/max ON: only Food and Garden Plot are visible
  ui.update(snapshot);
  assert.equal(foodCard.hidden, false);
  assert.equal(woodCard.hidden, true);
  assert.equal(structuresGroup.hidden, false);
  assert.equal(gardenPlotCard.hidden, false);
  assert.equal(hutCard.hidden, true);
  assert.equal(libraryCard.hidden, true);
  assert.equal(barnCard.hidden, true);
  assert.equal(craftingGroup.hidden, true);
  assert.equal(researchGroup.hidden, true);
  assert.equal(workforceGroup.hidden, true);
  assert.equal(expeditionsGroup.hidden, true);

  // Toggling Hide locked/max OFF lets players peek at locked tooltips
  hideCheckbox.checked = false;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(craftingGroup.hidden, false);
  assert.equal(refineFoodCard.classList.contains('is-locked'), true);
  assert.equal(refineFoodCard.dataset.tooltipStatus, 'Requires 1 Garden Plot');
  assert.equal(hutCard.hidden, false);
  assert.equal(hutCard.dataset.tooltipStatus, 'Requires 1 Wood');
  assert.equal(libraryCard.dataset.tooltipStatus, 'Requires 1 Hut');
  assert.equal(woodcutterCard.dataset.tooltipStatus, 'Requires 1 Hut');

  // Toggle back ON for step-by-step progression checks
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }

  // 2. gardenPlot = 1 -> Crafting -> Refine Food appears; Wood/Hut/Library/Workforce stay hidden
  state.buildings.gardenPlot = 1;
  ui.update(snapshot);
  assert.equal(craftingGroup.hidden, false);
  assert.equal(refineFoodCard.hidden, false);
  assert.equal(refineFoodCard.classList.contains('is-locked'), false);
  assert.equal(woodCard.hidden, true);
  assert.equal(hutCard.hidden, true);
  assert.equal(libraryCard.hidden, true);
  assert.equal(workforceGroup.hidden, true);

  // 3. wood = 1 -> Wood and Hut appear; Library and Workforce stay hidden
  state.resources.wood = 1;
  ui.update(snapshot);
  assert.equal(woodCard.hidden, false);
  assert.equal(hutCard.hidden, false);
  assert.equal(libraryCard.hidden, true);
  assert.equal(workforceGroup.hidden, true);

  // 4. hut = 1, wood = 0 -> Wood and Hut stay visible (no flicker), Workforce -> Woodcutter + Library appear
  state.buildings.hut = 1;
  state.resources.wood = 0;
  ui.update(snapshot);
  assert.equal(woodCard.hidden, false);
  assert.equal(hutCard.hidden, false);
  assert.equal(libraryCard.hidden, false);
  assert.equal(workforceGroup.hidden, false);
  assert.equal(woodcutterCard.hidden, false);
  assert.equal(researchGroup.hidden, true);
  assert.equal(expeditionsGroup.hidden, true);
});

test('Hide locked/max collapses empty resource-list when all revealed resources are full, and shows all resources when disabled', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {});
  const state = createInitialState();
  state.resources.food = 1000; // Full Food at 0/s

  ui.update({
    version: 1,
    activeTimelineId: 't1',
    nextNumber: 2,
    timelines: [
      { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
    ],
  });

  const resourceList = findOne(root, (el) => el.classList?.contains('resource-list'));
  const findResourceCard = (label) =>
    findAll(root, (el) => el.classList?.contains('resource-card')).find((card) =>
      findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === label),
    );

  const foodCard = findResourceCard('Food');
  const woodCard = findResourceCard('Wood');
  const scienceCard = findResourceCard('Science');
  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );

  // All revealed resources are full & non-deficit -> resourceList hides while unrevealed stay hidden
  assert.equal(foodCard.hidden, true);
  assert.equal(woodCard.hidden, true);
  assert.equal(scienceCard.hidden, true);
  assert.equal(resourceList.hidden, true);

  // Toggling OFF reveals full Food and all unrevealed resources (with locked styling on unrevealed)
  hideCheckbox.checked = false;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(resourceList.hidden, false);
  assert.equal(foodCard.hidden, false);
  assert.equal(woodCard.hidden, false);
  assert.equal(woodCard.classList.contains('is-locked'), true);
  assert.equal(scienceCard.hidden, false);
  assert.equal(scienceCard.classList.contains('is-locked'), true);

  // Toggling back ON hides full Food and unrevealed resources and collapses resourceList again
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(foodCard.hidden, true);
  assert.equal(woodCard.hidden, true);
  assert.equal(scienceCard.hidden, true);
  assert.equal(resourceList.hidden, true);
});

test('all 12 sections collapse per timeline, support Expand/Collapse all, and stay independent of Hide locked/max', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const collapseCalls = [];
  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false, t2: true },
    initialCollapsedSectionsByTimeline: {
      t2: { timelines: true, research: true },
    },
    onSetCollapsedSections(timelineId, collapsedSections) {
      collapseCalls.push({ timelineId, collapsedSections });
    },
  });

  const state1 = createInitialState();
  const state2 = createInitialState();
  state2.buildings.gardenPlot = 1;
  state2.buildings.hut = 1;
  state2.buildings.library = 1;
  const state3 = createInitialState();

  const timelines = [
    { id: 't1', name: 'T1', state: state1, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't2', name: 'T2', state: state2, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't3', name: 'T3', state: state3, autoplay: createDefaultAutoplay(), speed: 1 },
  ];

  const expectedSectionIds = [
    'timelines',
    'timelineControls',
    'resourcesPanel',
    'resources',
    'facilities',
    'crafting',
    'research',
    'upgrades',
    'settlementPanel',
    'structures',
    'workforce',
    'expeditions',
    'festivals',
    'maritime',
    'diplomacy',
    'faithDevotion',
    'doctrines',
    'sanctuaries',
    'spaceMissions',
    'spaceGround',
    'spaceLowOrbit',
    'spaceLunar',
    'spaceRedPlanet',
    'spaceDeepSpace',
    'chronoFacilities',
    'epochLeaps',
    'deepTimeArchive',
    'legacyReset',
    'epochPerks',
    'challenges',
    'cosmetics',
    'achievementsStats',
    'activityLog',
  ];

  const getSection = (id) => {
    const sectionRoot = findOne(root, (el) => el.dataset?.sectionId === id);
    assert.ok(sectionRoot, `Expected section root for "${id}"`);
    const body = findOne(sectionRoot, (el) => el.id === `section-body-${id}`);
    assert.ok(body, `Expected collapsible body for "${id}"`);
    const button = findOne(
      sectionRoot,
      (el) => el.classList?.contains('collapse-toggle') && el.getAttribute?.('aria-controls') === `section-body-${id}`,
    );
    assert.ok(button, `Expected collapse toggle button for "${id}"`);
    return { root: sectionRoot, body, button };
  };

  const collapseAllBtn = findOne(root, (el) => el.classList?.contains('collapse-all-btn'));
  assert.ok(collapseAllBtn, 'Collapse all button should mount in top bar');

  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );
  assert.ok(hideCheckbox);

  // 1. Unconfigured timeline t1 starts with DEFAULT_COLLAPSED_SECTION_IDS collapsed and others expanded
  const defaultCollapsedSet = new Set(DEFAULT_COLLAPSED_SECTION_IDS);
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 4, timelines });
  assert.equal(collapseAllBtn.textContent, 'Collapse all');
  assert.equal(collapseAllBtn.getAttribute('aria-pressed'), 'false');

  for (const id of expectedSectionIds) {
    const sec = getSection(id);
    const shouldBeCollapsed = defaultCollapsedSet.has(id);
    assert.equal(
      sec.button.getAttribute('aria-expanded'),
      shouldBeCollapsed ? 'false' : 'true',
      `${id} initial aria-expanded mismatch`,
    );
    assert.equal(sec.body.hidden, shouldBeCollapsed, `${id} initial body.hidden mismatch`);
    assert.equal(sec.root.classList.contains('is-collapsed'), shouldBeCollapsed);
  }

  // 2. Clicking a section toggle collapses only that section while preserving default-collapsed sections
  const craftingSec = getSection('crafting');
  craftingSec.button.click();
  assert.equal(craftingSec.button.getAttribute('aria-expanded'), 'false');
  assert.equal(craftingSec.body.hidden, true);
  assert.equal(craftingSec.root.classList.contains('is-collapsed'), true);
  assert.equal(getSection('resources').body.hidden, false);
  assert.deepEqual(collapseCalls.at(-1), {
    timelineId: 't1',
    collapsedSections: { ...createDefaultCollapsedSections(), crafting: true },
  });
  assert.equal(collapseAllBtn.textContent, 'Collapse all');

  // 3. Switching to t2 hydrates initialCollapsedSectionsByTimeline independently
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 4, timelines });
  assert.equal(getSection('crafting').body.hidden, false);
  assert.equal(getSection('timelines').body.hidden, true);
  assert.equal(getSection('timelines').button.getAttribute('aria-expanded'), 'false');
  assert.equal(getSection('research').body.hidden, true);
  assert.equal(getSection('research').root.classList.contains('is-collapsed'), true);
  assert.equal(getSection('legacyReset').body.hidden, false);
  assert.equal(getSection('activityLog').body.hidden, false);

  // 4. Toggling Hide locked/max preserves user collapse state and keeps empty-group hiding independent
  assert.equal(hideCheckbox.checked, true);
  assert.equal(getSection('expeditions').root.hidden, true); // empty-hidden on t2
  assert.equal(getSection('expeditions').body.hidden, false); // not user-collapsed
  hideCheckbox.checked = false;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(getSection('expeditions').root.hidden, false);
  assert.equal(getSection('research').body.hidden, true); // still user-collapsed

  // Turn Hide locked/max back ON for t2 and collapse remaining visible top-level sections manually
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  // epochPerks & cosmetics are hidden under Hide locked/max on t2; collapse visible ones
  for (const id of [
    'resources',
    'crafting',
    'structures',
    'workforce',
    'timelineControls',
    'legacyReset',
    'challenges',
    'achievementsStats',
    'activityLog',
  ]) {
    getSection(id).button.click();
  }
  // Collapsing parent panels hides remaining visible top-level sections while expeditions is hidden by filter
  getSection('resourcesPanel').button.click();
  getSection('settlementPanel').button.click();
  assert.equal(collapseAllBtn.textContent, 'Expand all');
  assert.equal(collapseAllBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(collapseAllBtn.classList.contains('is-collapsed'), true);

  // Clicking Expand all expands all sections for t2, emits explicit {}, and stays expanded across updates/switches
  collapseAllBtn.click();
  assert.equal(collapseAllBtn.textContent, 'Collapse all');
  assert.equal(collapseAllBtn.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(collapseCalls.at(-1), { timelineId: 't2', collapsedSections: {} });
  for (const id of expectedSectionIds) {
    assert.equal(getSection(id).body.hidden, false);
    assert.equal(getSection(id).button.getAttribute('aria-expanded'), 'true');
  }

  // 5. Switch to unconfigured t3: starts with DEFAULT_COLLAPSED_SECTION_IDS collapsed independently
  ui.update({ version: 1, activeTimelineId: 't3', nextNumber: 4, timelines });
  for (const id of expectedSectionIds) {
    const shouldBeCollapsed = defaultCollapsedSet.has(id);
    assert.equal(getSection(id).body.hidden, shouldBeCollapsed, `t3 ${id} hidden mismatch`);
  }

  // Clicking Quick Nav Activity on unconfigured t3 expands only activityLog while leaving Legacy collapsed
  const activityNavBtn = findOne(root, (el) => el.id === 'quick-nav-activity');
  activityNavBtn.click();
  assert.equal(getSection('activityLog').body.hidden, false);
  for (const id of ['legacyReset', 'epochPerks', 'challenges', 'cosmetics', 'achievementsStats']) {
    assert.equal(getSection(id).body.hidden, true, `${id} should remain collapsed when jumping to Activity`);
  }

  // 6. Switch back to t2 (explicit {} all-expanded stays expanded) and then t1 (still has crafting + defaults collapsed)
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 4, timelines });
  for (const id of expectedSectionIds) {
    assert.equal(getSection(id).body.hidden, false, `t2 ${id} should remain expanded`);
  }

  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 4, timelines });
  assert.equal(getSection('crafting').body.hidden, true);
  assert.equal(getSection('timelines').body.hidden, false);
  assert.equal(getSection('activityLog').body.hidden, true);

  collapseAllBtn.click();
  assert.equal(collapseAllBtn.textContent, 'Expand all');
  assert.equal(collapseAllBtn.getAttribute('aria-pressed'), 'true');
  const allCollapsedExpected = Object.fromEntries(expectedSectionIds.map((id) => [id, true]));
  assert.deepEqual(collapseCalls.at(-1), {
    timelineId: 't1',
    collapsedSections: allCollapsedExpected,
  });
  for (const id of expectedSectionIds) {
    assert.equal(getSection(id).body.hidden, true);
    assert.equal(getSection(id).button.getAttribute('aria-expanded'), 'false');
    assert.equal(getSection(id).root.classList.contains('is-collapsed'), true);
  }

  // Verify CSS hides .collapsible-body[hidden] and .timeline-controls-actions[hidden]
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.collapsible-body\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.timeline-controls-actions\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
});

test('inline timeline rename supports rename button, tab dblclick, Enter/blur commit, Escape cancel, live ticks, and tab switching', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const renameCalls = [];
  const selectCalls = [];

  const timelines = [
    {
      id: 't1',
      name: 'Timeline 1',
      state: createInitialState(),
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
    {
      id: 't2',
      name: 'Timeline 2',
      state: createInitialState(),
      autoplay: createDefaultAutoplay(),
      speed: 1,
    },
  ];

  let activeTimelineId = 't1';
  const ui = mountUI(root, {
    onSelectTimeline(timelineId) {
      selectCalls.push(timelineId);
      activeTimelineId = timelineId;
    },
    onRenameTimeline(timelineId, name) {
      renameCalls.push({ timelineId, name });
      const target = timelines.find((entry) => entry.id === timelineId);
      if (target) {
        target.name = name;
      }
    },
  });

  function render() {
    ui.update({ version: 1, activeTimelineId, nextNumber: 3, timelines });
  }

  function emit(node, type, props = {}) {
    let defaultPrevented = false;
    let propagationStopped = false;
    const event = {
      type,
      target: node,
      currentTarget: node,
      preventDefault() {
        defaultPrevented = true;
      },
      stopPropagation() {
        propagationStopped = true;
      },
      ...props,
    };
    for (const fn of node.listeners.get(type) ?? []) {
      fn(event);
    }
    return { defaultPrevented, propagationStopped };
  }

  render();

  const controls = findOne(root, (el) => el.classList?.contains('timeline-controls'));
  const controlsToggle = findOne(root, (el) => el.classList?.contains('timeline-controls-toggle'));
  const controlsLabel = findOne(root, (el) => el.classList?.contains('timeline-controls-name'));
  const renameBtn = findOne(root, (el) => el.classList?.contains('timeline-rename-btn'));
  const renameInput = findOne(root, (el) => el.classList?.contains('timeline-rename-input'));

  let focusCalls = 0;
  let selectTextCalls = 0;
  renameInput.focus = () => {
    focusCalls += 1;
  };
  renameInput.select = () => {
    selectTextCalls += 1;
  };
  let btnFocusCalls = 0;
  renameBtn.focus = () => {
    btnFocusCalls += 1;
  };

  assert.ok(renameBtn, 'Rename button should mount in timeline controls');
  assert.ok(renameInput, 'Rename input should mount in timeline controls');
  assert.equal(renameInput.hidden, true);
  assert.equal(controlsToggle.hidden, false);
  assert.equal(renameBtn.hidden, false);

  // 1. Clicking rename button enters edit mode, focuses/selects input, and preserves input across live ticks
  renameBtn.click();
  assert.equal(renameInput.hidden, false);
  assert.equal(controlsToggle.hidden, true);
  assert.equal(renameBtn.hidden, true);
  assert.equal(controls.classList.contains('is-renaming'), true);
  assert.equal(renameInput.value, 'Timeline 1');
  assert.equal(focusCalls, 1);
  assert.equal(selectTextCalls, 1);

  renameInput.value = '  Early   Boom  ';
  timelines[0].state.tick += 1;
  render();
  assert.equal(renameInput.value, '  Early   Boom  ');

  // 2. Pressing Enter commits sanitized name, restores focus to rename button, and updates UI
  const enterEvent = emit(renameInput, 'keydown', { key: 'Enter' });
  assert.equal(enterEvent.defaultPrevented, true);
  assert.equal(renameInput.hidden, true);
  assert.equal(controlsToggle.hidden, false);
  assert.equal(renameBtn.hidden, false);
  assert.equal(controls.classList.contains('is-renaming'), false);
  assert.equal(btnFocusCalls, 1);
  assert.deepEqual(renameCalls, [{ timelineId: 't1', name: 'Early Boom' }]);
  assert.equal(controlsLabel.textContent, 'Early Boom');

  // Re-entrant blur after Enter should not emit a second rename
  emit(renameInput, 'blur');
  assert.equal(renameCalls.length, 1);

  render();
  const tabNames = findAll(root, (el) => el.classList?.contains('timeline-tab-name'));
  assert.equal(tabNames[0].textContent, 'Early Boom');

  // 3. Escape cancels without emitting and stops propagation
  renameBtn.click();
  renameInput.value = 'Discarded';
  const escEvent = emit(renameInput, 'keydown', { key: 'Escape' });
  assert.equal(escEvent.defaultPrevented, true);
  assert.equal(escEvent.propagationStopped, true);
  assert.equal(renameInput.hidden, true);
  assert.equal(renameCalls.length, 1);
  assert.equal(controlsLabel.textContent, 'Early Boom');

  // 4. Blank input on blur reverts without emitting
  renameBtn.click();
  renameInput.value = '   ';
  emit(renameInput, 'blur');
  assert.equal(renameInput.hidden, true);
  assert.equal(renameCalls.length, 1);
  assert.equal(controlsLabel.textContent, 'Early Boom');

  // 5. Double-clicking active tab opens rename and blur commits
  const tabSelectBtns = findAll(root, (el) => el.classList?.contains('timeline-tab-select'));
  emit(tabSelectBtns[0], 'dblclick');
  assert.equal(renameInput.hidden, false);
  assert.equal(renameInput.value, 'Early Boom');
  renameInput.value = 'Primary Run';
  emit(renameInput, 'blur');
  assert.deepEqual(renameCalls.at(-1), { timelineId: 't1', name: 'Primary Run' });

  // 6. Double-clicking inactive tab selects it and opens rename once update runs
  emit(tabSelectBtns[1], 'dblclick');
  assert.deepEqual(selectCalls, ['t2']);
  render();
  assert.equal(renameInput.hidden, false);
  assert.equal(renameInput.value, 'Timeline 2');

  // 7. Switching timelines externally while editing cancels edit mode without committing
  renameInput.value = 'Aborted Switch';
  activeTimelineId = 't1';
  render();
  assert.equal(renameInput.hidden, true);
  assert.equal(controls.classList.contains('is-renaming'), false);
  assert.equal(renameCalls.length, 2);
  assert.equal(timelines[1].name, 'Timeline 2');

  // 8. Verify CSS hides hidden controls cleanly
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.timeline-controls-toggle\[hidden\][\s\S]*\.timeline-rename-input\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
});

test('timeline clock and tab clock readouts track game date, elapsed time, and speed across parallel timelines', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const s1 = createInitialState();
  const s2 = createInitialState();
  s2.tick = TICKS_PER_SEASON; // 180s = 3m 00s -> Year 1 · Summer 1

  const timelines = [
    { id: 't1', name: 'Slow 1x', state: s1, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't2', name: 'Fast 100x', state: s2, autoplay: createDefaultAutoplay(), speed: 100 },
  ];

  const ui = mountUI(root, {});
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 3, timelines });

  const clockEl = findOne(root, (el) => el.classList?.contains('timeline-clock'));
  const clockDateEl = findOne(root, (el) => el.classList?.contains('timeline-clock-date'));
  const clockElapsedEl = findOne(root, (el) => el.classList?.contains('timeline-clock-elapsed'));
  const tabClocks = findAll(root, (el) => el.classList?.contains('timeline-tab-clock'));

  assert.equal(clockDateEl.textContent, 'Y1 · Spr 1');
  assert.equal(clockElapsedEl.textContent, '0s');
  assert.equal(clockEl.dataset.tooltipEffect, 'Year 1 · Spring, Day 1 (Day 1/360)');
  assert.equal(clockEl.dataset.tooltipStatus, 'Elapsed: 0s · Speed: 1×');
  assert.equal(clockEl.dataset.tooltipStatusTone, 'muted');

  assert.equal(tabClocks.length, 2);
  assert.equal(tabClocks[0].textContent, 'Y1 · Spr 1 · 0s');
  assert.equal(tabClocks[1].textContent, 'Y1 · Sum 1 · 3m 00s');

  // Advance t1 by 185s (92.5 days -> Year 1 · Summer 3) and switch to t2
  s1.tick = TICKS_PER_SEASON + 2 * TICKS_PER_GAME_DAY + Math.round(TICKS_PER_SECOND);
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 3, timelines });

  assert.equal(clockDateEl.textContent, 'Y1 · Sum 1');
  assert.equal(clockElapsedEl.textContent, '3m 00s');
  assert.equal(clockEl.dataset.tooltipEffect, 'Year 1 · Summer, Day 1 (Day 91/360)');
  assert.equal(clockEl.dataset.tooltipStatus, 'Elapsed: 3m 00s · Speed: 100×');
  assert.equal(clockEl.dataset.tooltipStatusTone, 'active');
  assert.equal(tabClocks[0].textContent, 'Y1 · Sum 3 · 3m 05s');
  assert.equal(tabClocks[1].textContent, 'Y1 · Sum 1 · 3m 00s');
});

test('activity log panel records coalesced per-timeline events, filters All/Auto/Manual, clears, and prunes deleted timelines', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const s1 = createInitialState();
  s1.tick = TICKS_PER_GAME_DAY; // Y1 · Spr 2
  const s2 = createInitialState();
  s2.tick = TICKS_PER_SEASON; // Y1 · Sum 1

  const timelines = [
    { id: 't1', name: 'T1', state: s1, autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't2', name: 'T2', state: s2, autoplay: createDefaultAutoplay(), speed: 10 },
  ];

  const ui = mountUI(root, {});
  const activityList = findOne(root, (el) => el.classList?.contains('activity-list'));
  const activityEmpty = findOne(root, (el) => el.classList?.contains('activity-empty'));
  const clearBtn = findOne(root, (el) => el.classList?.contains('activity-clear-btn'));
  const filterBtns = findAll(root, (el) => el.classList?.contains('activity-filter-btn'));
  const [allBtn, autoBtn, manualBtn] = filterBtns;

  const getItemsText = () =>
    activityList.children.map((li) => ({
      time: findOne(li, (el) => el.classList?.contains('activity-time')).textContent,
      source: findOne(li, (el) => el.classList?.contains('activity-source')).textContent,
      text: findOne(li, (el) => el.classList?.contains('activity-text')).textContent,
    }));

  // 1. Initial empty state
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 3, timelines });
  assert.equal(activityList.hidden, true);
  assert.equal(activityEmpty.hidden, false);
  assert.equal(clearBtn.disabled, true);

  // 2. Record mixed player + autoplay events across t1 and t2 (even while backgrounded via recordEvents)
  const snapshot1 = { version: 1, activeTimelineId: 't1', nextNumber: 3, timelines };
  ui.recordEvents(
    [
      { type: 'BUILDING_PURCHASED', buildingId: 'gardenPlot', count: 1, source: 'player', timelineId: 't1' },
      { type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 't1' },
      { type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 't1' },
      { type: 'TECH_RESEARCHED', techId: 'agriculture', source: 'autoplay', timelineId: 't2' },
    ],
    snapshot1,
  );
  ui.update(snapshot1);

  assert.equal(activityList.hidden, false);
  assert.equal(activityEmpty.hidden, true);
  assert.equal(clearBtn.disabled, false);
  assert.deepEqual(getItemsText(), [
    { time: 'Y1 · Spr 2', source: 'Auto', text: 'Refine Food ×2' },
    { time: 'Y1 · Spr 2', source: 'Manual', text: 'Built Garden Plot (#1)' },
  ]);

  // 3. Filter Auto / Manual / All
  autoBtn.click();
  assert.equal(autoBtn.classList.contains('is-active'), true);
  assert.equal(autoBtn.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(getItemsText(), [
    { time: 'Y1 · Spr 2', source: 'Auto', text: 'Refine Food ×2' },
  ]);

  manualBtn.click();
  assert.deepEqual(getItemsText(), [
    { time: 'Y1 · Spr 2', source: 'Manual', text: 'Built Garden Plot (#1)' },
  ]);

  allBtn.click();
  assert.equal(getItemsText().length, 2);

  // 4. Switching to t2 isolates logs cleanly
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 3, timelines });
  assert.deepEqual(getItemsText(), [
    { time: 'Y1 · Sum 1', source: 'Auto', text: 'Researched Agriculture' },
  ]);

  // 5. Clear t2 without affecting t1
  clearBtn.click();
  assert.equal(activityList.hidden, true);
  assert.equal(activityEmpty.hidden, false);
  assert.equal(clearBtn.disabled, true);

  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 3, timelines });
  assert.equal(activityList.hidden, false);
  assert.equal(getItemsText().length, 2);

  // 6. Deleting t1 prunes its log even if a timeline with the same ID appears later
  ui.update({ version: 1, activeTimelineId: 't2', nextNumber: 3, timelines: [timelines[1]] });
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 3, timelines });
  assert.equal(activityList.hidden, true);
  assert.equal(activityEmpty.hidden, false);

  // 7. Verify CSS rules hide .activity-list[hidden] and .activity-empty[hidden]
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.activity-list\[hidden\][\s\S]*\.activity-empty\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
});

test('Mining, Mine, Miner, Minerals, and locked-resource building effect filtering render accurately', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
  });

  const findCard = (cardClass, titleClass, name) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === name),
    );

  // Stage 1: Before Agriculture/Archery/Mining
  const stage1 = createInitialState();
  stage1.buildings.hut = 1;
  stage1.buildings.library = 1;
  const timelines = [{ id: 't1', name: 'Mining Test', state: stage1, autoplay: createDefaultAutoplay(), speed: 1 }];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const mineralsCard = findCard('resource-card', 'resource-name', 'Minerals');
  const hutCard = findCard('building-card', 'btn-title', 'Hut');
  const barnCard = findCard('building-card', 'btn-title', 'Barn');
  const mineCard = findCard('building-card', 'btn-title', 'Mine');
  const miningTechCard = findCard('tech-card', 'btn-title', 'Mining');
  const minerCard = findCard('job-card', 'btn-title', 'Miner');
  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );

  const toggleHideLocked = (enabled) => {
    hideCheckbox.checked = enabled;
    for (const fn of hideCheckbox.listeners.get('change') ?? []) {
      fn({ target: hideCheckbox });
    }
  };

  assert.ok(mineralsCard && hutCard && barnCard && mineCard && miningTechCard && minerCard && hideCheckbox);
  // With Hide locked/max = false, Minerals is visible (marked locked) and building tooltips show full effects
  assert.equal(mineralsCard.hidden, false);
  assert.equal(mineralsCard.classList.contains('is-locked'), true);
  assert.equal(mineralsCard.dataset.tooltipStatus, 'Requires Mining');
  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.2 Food/s)');
  assert.equal(
    barnCard.dataset.tooltipEffect,
    '+2,500 Max Food · +200 Max Wood · +250 Max Minerals · +50 Max Iron · +10 Max Gold · +50 Max Coal',
  );
  assert.equal(mineCard.dataset.tooltipEffect, '+20% Minerals');
  assert.equal(mineCard.classList.contains('is-locked'), true);
  assert.equal(miningTechCard.classList.contains('is-locked'), true);
  assert.equal(miningTechCard.dataset.tooltipStatus, 'Requires Agriculture');
  assert.equal(minerCard.classList.contains('is-locked'), true);
  assert.equal(minerCard.dataset.tooltipStatus, 'Requires 1 Mine');

  // With Hide locked/max = true, Minerals and locked-resource effects filter out until unlocked
  toggleHideLocked(true);
  assert.equal(mineralsCard.hidden, true);
  assert.equal(hutCard.dataset.tooltipEffect, '+2 Settlers (-1.2 Food/s)');
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood');
  assert.equal(mineCard.dataset.tooltipEffect, '');
  toggleHideLocked(false);

  // Stage 2: Archery + Agriculture unlocked (Mining unlocked to research, Stamina shown on Hut, Minerals still locked)
  stage1.technologies.archery = true;
  stage1.technologies.agriculture = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(mineralsCard.hidden, false);
  assert.equal(mineralsCard.classList.contains('is-locked'), true);
  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.2 Food/s)');
  assert.equal(miningTechCard.classList.contains('is-locked'), false);
  assert.equal(mineCard.classList.contains('is-locked'), true);

  toggleHideLocked(true);
  assert.equal(mineralsCard.hidden, true);
  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.2 Food/s)');
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood');
  toggleHideLocked(false);

  // Stage 3: Mining researched (Minerals unlocked, Barn shows +250 Max Minerals under Hide locked/max, Mine unlocked, Miner still locked)
  stage1.technologies.mining = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(mineralsCard.hidden, false);
  assert.equal(mineralsCard.classList.contains('is-locked'), false);
  assert.equal(mineCard.classList.contains('is-locked'), false);
  assert.equal(mineCard.dataset.tooltipEffect, '+20% Minerals');
  assert.equal(minerCard.classList.contains('is-locked'), true);
  assert.equal(minerCard.dataset.tooltipStatus, 'Requires 1 Mine');

  toggleHideLocked(true);
  assert.equal(mineralsCard.hidden, false);
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood · +250 Max Minerals');
  assert.equal(mineCard.dataset.tooltipEffect, '+20% Minerals');
  toggleHideLocked(false);

  // Stage 4: 1 Mine built + 1 Miner assigned (Miner unlocked and shows +0.6 Minerals/s each)
  stage1.buildings.mine = 1;
  stage1.jobs.miner = 1;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(minerCard.classList.contains('is-locked'), false);
  assert.equal(minerCard.dataset.tooltipEffect, '+0.6 Minerals/s each · Total: +0.6 Minerals/s');
});

test('Metal Working, Smelter active controls, two Auto toggles, Paused badge, and Iron visibility render accurately', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const activeStepCalls = [];
  const autoActiveCalls = [];
  const autoBuyCalls = [];

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
    onToggleAutoBuy(buildingId, enabled) {
      autoBuyCalls.push({ buildingId, enabled });
    },
    onSetBuildingActive(buildingId, delta) {
      activeStepCalls.push({ buildingId, delta });
    },
    onToggleAutoActiveBuilding(buildingId, enabled) {
      autoActiveCalls.push({ buildingId, enabled });
    },
  });

  const findCard = (cardClass, titleClass, name) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === name),
    );

  const state = createInitialState();
  state.buildings.hut = 1;
  state.buildings.library = 4;
  state.buildings.barn = 1;
  state.buildings.mine = 1;
  state.technologies.agriculture = true;
  state.technologies.mining = true;

  const autoplay = createDefaultAutoplay(false);
  const timelines = [{ id: 't1', name: 'Smelting', state, autoplay, speed: 1 }];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const ironCard = findCard('resource-card', 'resource-name', 'Iron');
  const barnCard = findCard('building-card', 'btn-title', 'Barn');
  const smelterCard = findCard('building-card', 'btn-title', 'Smelter');
  const metalTechCard = findCard('tech-card', 'btn-title', 'Metal Working');
  assert.ok(ironCard && barnCard && smelterCard && metalTechCard);

  const activeRow = findOne(smelterCard, (el) => el.classList?.contains('building-active-row'));
  const activeCountEl = findOne(smelterCard, (el) => el.classList?.contains('building-active-count'));
  const pausedBadge = findOne(smelterCard, (el) => el.classList?.contains('status-paused'));
  const offBtn = findOne(smelterCard, (el) => el.getAttribute?.('aria-label') === 'Turn off all Smelters');
  const minusBtn = findOne(smelterCard, (el) => el.getAttribute?.('aria-label') === 'Turn off Smelter');
  const plusBtn = findOne(smelterCard, (el) => el.getAttribute?.('aria-label') === 'Turn on Smelter');
  const allBtn = findOne(smelterCard, (el) => el.getAttribute?.('aria-label') === 'Turn on all Smelters');
  const autoBuyCheckbox = findOne(smelterCard, (el) => el.getAttribute?.('aria-label') === 'Auto-buy Smelter');
  const autoRunCheckbox = findOne(smelterCard, (el) => el.getAttribute?.('aria-label') === 'Auto-run Smelter');
  const hideCheckbox = findOne(root, (el) => el.getAttribute?.('aria-label') === 'Hide locked/max');
  assert.ok(activeRow && activeCountEl && pausedBadge && offBtn && minusBtn && plusBtn && allBtn && autoBuyCheckbox && autoRunCheckbox && hideCheckbox);

  const toggleHideLocked = (enabled) => {
    hideCheckbox.checked = enabled;
    for (const fn of hideCheckbox.listeners.get('change') ?? []) {
      fn({ target: hideCheckbox });
    }
  };

  // Before Metal Working with Hide locked/max = false: Iron visible (locked), Barn shows all caps, Smelter shows full effect & 0/0 activeRow
  assert.equal(ironCard.hidden, false);
  assert.equal(ironCard.classList.contains('is-locked'), true);
  assert.equal(ironCard.dataset.tooltipStatus, 'Requires Metal Working');
  assert.equal(
    barnCard.dataset.tooltipEffect,
    '+2,500 Max Food · +200 Max Wood · +250 Max Minerals · +50 Max Iron · +10 Max Gold · +50 Max Coal',
  );
  assert.equal(metalTechCard.classList.contains('is-locked'), false);
  assert.equal(smelterCard.classList.contains('is-locked'), true);
  assert.equal(smelterCard.dataset.tooltipEffect, '-0.1 Wood/s, -0.2 Minerals/s → +0.05 Iron/s');
  assert.equal(activeRow.hidden, false);
  assert.equal(activeCountEl.textContent, '0 / 0');
  assert.equal(offBtn.disabled, true);
  assert.equal(minusBtn.disabled, true);
  assert.equal(plusBtn.disabled, true);
  assert.equal(allBtn.disabled, true);

  // With Hide locked/max = true before Metal Working: Iron hidden, Barn hides locked caps, activeRow hidden
  toggleHideLocked(true);
  assert.equal(ironCard.hidden, true);
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood · +250 Max Minerals');
  assert.equal(activeRow.hidden, true);
  toggleHideLocked(false);

  // Research Metal Working (0 Smelters owned): Iron unlocked, Smelter unlocked, activeRow visible under false and hidden under true
  state.technologies.metalWorking = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  assert.equal(ironCard.hidden, false);
  assert.equal(ironCard.classList.contains('is-locked'), false);
  assert.equal(smelterCard.classList.contains('is-locked'), false);
  assert.equal(smelterCard.dataset.tooltipEffect, '-0.1 Wood/s, -0.2 Minerals/s → +0.05 Iron/s');
  assert.equal(activeRow.hidden, false);
  assert.equal(activeCountEl.textContent, '0 / 0');

  toggleHideLocked(true);
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood · +250 Max Minerals · +50 Max Iron');
  assert.equal(activeRow.hidden, true);
  toggleHideLocked(false);

  // Build 3 Smelters, 2 active, Auto-run enabled, Iron has room
  state.buildings.smelter = 3;
  state.activeBuildings.smelter = 2;
  autoplay.activeBuildings.smelter = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(activeRow.hidden, false);
  assert.equal(activeCountEl.textContent, '2 / 3');
  assert.equal(pausedBadge.hidden, true);
  assert.equal(smelterCard.classList.contains('is-paused'), false);
  assert.equal(smelterCard.classList.contains('is-auto'), true);
  assert.equal(autoBuyCheckbox.checked, false);
  assert.equal(autoRunCheckbox.checked, true);
  assert.equal(offBtn.disabled, false);
  assert.equal(minusBtn.disabled, false);
  assert.equal(plusBtn.disabled, false);
  assert.equal(allBtn.disabled, false);
  assert.match(smelterCard.dataset.tooltipEffect, /Active \(2\/3\): -0\.2 Wood\/s, -0\.4 Minerals\/s → \+0\.1 Iron\/s/);

  // Clicking manual + disables Auto-run (not Auto-buy) and emits +1
  plusBtn.click();
  assert.deepEqual(autoActiveCalls, [{ buildingId: 'smelter', enabled: false }]);
  assert.deepEqual(activeStepCalls, [{ buildingId: 'smelter', delta: 1 }]);
  assert.deepEqual(autoBuyCalls, []);

  // Fill Iron to Barn-expanded cap (100): Paused badge shows and tooltip notes paused
  state.resources.iron = 100;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  assert.equal(pausedBadge.hidden, false);
  assert.equal(smelterCard.classList.contains('is-paused'), true);
  assert.match(smelterCard.dataset.tooltipEffect, /Paused \(Iron full\)/);

  // Opening Iron room clears Paused badge
  state.resources.iron = 90;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  assert.equal(pausedBadge.hidden, true);
  assert.equal(smelterCard.classList.contains('is-paused'), false);

  // CSS rule hides .building-active-row[hidden]
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.building-active-row\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
});

test('Compact toggle mounts in top bar, toggles .app-shell.is-compact, hydrates, and persists across timelines', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const toggleCalls = [];
  const ui = mountUI(root, {
    onToggleCompactMode(enabled) {
      toggleCalls.push(enabled);
    },
  });

  const shell = findOne(root, (el) => el.classList?.contains('app-shell'));
  const topBarActions = findOne(root, (el) => el.classList?.contains('top-bar-actions'));
  const compactBtn = findOne(root, (el) => el.classList?.contains('compact-toggle-btn'));
  assert.ok(shell && topBarActions && compactBtn);
  assert.equal(compactBtn.parentNode, topBarActions);
  assert.equal(compactBtn.textContent, 'Compact');
  assert.equal(shell.classList.contains('is-compact'), false);
  assert.equal(compactBtn.classList.contains('is-active'), false);
  assert.equal(compactBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(compactBtn.getAttribute('aria-label'), 'Enable compact view');
  assert.equal(compactBtn.dataset.tooltip, 'Reduce spacing to fit more on screen');

  compactBtn.click();
  assert.equal(shell.classList.contains('is-compact'), true);
  assert.equal(compactBtn.classList.contains('is-active'), true);
  assert.equal(compactBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(compactBtn.getAttribute('aria-label'), 'Disable compact view');
  assert.equal(compactBtn.dataset.tooltip, 'Switch back to comfortable spacing');

  compactBtn.click();
  assert.equal(shell.classList.contains('is-compact'), false);
  assert.equal(compactBtn.classList.contains('is-active'), false);
  assert.equal(compactBtn.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(toggleCalls, [true, false]);

  // Hydrated compact mode starts active and stays active across timeline switches
  const { root: hydratedRoot, documentStub: doc2, windowStub: win2 } = createDomStub();
  globalThis.document = doc2;
  globalThis.window = win2;
  const hydratedUi = mountUI(hydratedRoot, { initialCompactMode: true });
  const hydratedShell = findOne(hydratedRoot, (el) => el.classList?.contains('app-shell'));
  const hydratedBtn = findOne(hydratedRoot, (el) => el.classList?.contains('compact-toggle-btn'));
  assert.equal(hydratedShell.classList.contains('is-compact'), true);
  assert.equal(hydratedBtn.classList.contains('is-active'), true);
  assert.equal(hydratedBtn.getAttribute('aria-pressed'), 'true');

  const timelines = [
    { id: 't1', name: 'Timeline 1', state: createInitialState(), autoplay: createDefaultAutoplay(), speed: 1 },
    { id: 't2', name: 'Timeline 2', state: createInitialState(), autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  hydratedUi.update({ version: 1, activeTimelineId: 't1', nextNumber: 3, timelines });
  hydratedUi.update({ version: 1, activeTimelineId: 't2', nextNumber: 3, timelines });
  assert.equal(hydratedShell.classList.contains('is-compact'), true);
  assert.equal(hydratedBtn.getAttribute('aria-pressed'), 'true');

  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.app-shell\.is-compact\s*\{/);
  assert.match(css, /\.app-shell\.is-compact\s+\.panel\.is-collapsed\s*\{[^}]*gap:\s*0\s*;/);
  assert.match(css, /\.app-shell\.is-compact\s+\.timeline-section\.is-collapsed\s*\{[^}]*gap:\s*0\s*;/);
  assert.match(css, /\.app-shell\.is-compact\s+\.timeline-controls\.is-collapsed\s*\{[^}]*gap:\s*0\s*;/);
  assert.match(css, /@media\s*\(max-width:\s*720px\)[\s\S]*\.app-shell\.is-compact\s+\.timeline-bar\s*\{[^}]*flex-wrap:\s*nowrap\s*;/);
});

test('Animal Husbandry, Pasture, and Stag Pasture render effects, reduced upkeep tooltips, and whiteStags rate', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
  });

  const state = createInitialState();
  state.buildings.hut = 1; // 2 settlers -> base upkeep 1.2 Food/s
  state.buildings.library = 1;
  state.technologies.agriculture = true;
  state.technologies.archery = true;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  const animalTechCard = findCard('tech-card', 'btn-title', 'Animal Husbandry');
  const pastureCard = findCard('building-card', 'btn-title', 'Pasture');
  const stagPastureCard = findCard('building-card', 'btn-title', 'Stag Pasture');
  const hutCard = findCard('building-card', 'btn-title', 'Hut');
  const whiteStagsCard = findCard('resource-card', 'resource-name', 'White Stags');
  const workforceStats = findOne(root, (el) => el.classList?.contains('workforce-stats'));
  assert.ok(animalTechCard && pastureCard && stagPastureCard && hutCard && whiteStagsCard && workforceStats);

  assert.equal(animalTechCard.dataset.tooltipEffect, 'Unlocks Pasture, Stag Pasture');
  assert.equal(animalTechCard.dataset.tooltipCost, 'Cost: 300 Science');
  assert.equal(pastureCard.classList.contains('is-locked'), true);
  assert.equal(stagPastureCard.classList.contains('is-locked'), true);
  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.2 Food/s)');
  assert.equal(workforceStats.dataset.tooltipStatus, 'Upkeep: -1.2 Food/s');

  // Research Animal Husbandry and build 20 Pastures (10% upkeep reduction)
  state.technologies.animalHusbandry = true;
  state.buildings.pasture = 20;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(pastureCard.classList.contains('is-locked'), false);
  assert.equal(stagPastureCard.classList.contains('is-locked'), false);
  assert.equal(pastureCard.dataset.tooltipEffect, '-0.5% Food upkeep');
  assert.equal(stagPastureCard.dataset.tooltipEffect, '+0.005 White Stags/s · -0.15% Food upkeep');
  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.08 Food/s)');
  assert.equal(workforceStats.dataset.tooltipStatus, 'Upkeep: -1.08 Food/s (-10%)');

  // Building 1 Stag Pasture shows White Stags card with +0.005/s rate
  state.buildings.stagPasture = 1;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  const whiteStagsRateEl = findOne(whiteStagsCard, (el) => el.classList?.contains('resource-rate'));
  assert.equal(whiteStagsCard.hidden, false);
  assert.equal(whiteStagsRateEl.textContent, '+0.005/s');
});

test('render displays Mathematics tech and Academy building cards, effects, costs, and science cap updates', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
  });

  const state = createInitialState();
  state.buildings.hut = 1;
  state.buildings.library = 1; // 200 science cap, +10% science
  state.jobs.scholar = 1; // 0.44 science/s
  state.technologies.agriculture = true;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  const mathTechCard = findCard('tech-card', 'btn-title', 'Mathematics');
  const academyCard = findCard('building-card', 'btn-title', 'Academy');
  const scienceCard = findCard('resource-card', 'resource-name', 'Science');
  assert.ok(mathTechCard && academyCard && scienceCard);

  assert.equal(mathTechCard.classList.contains('is-locked'), true);
  assert.equal(mathTechCard.dataset.tooltipStatus, 'Requires Mining');
  assert.equal(mathTechCard.dataset.tooltipEffect, 'Unlocks Academy');
  assert.equal(mathTechCard.dataset.tooltipCost, 'Cost: 1,000 Science');

  assert.equal(academyCard.classList.contains('is-locked'), true);
  assert.equal(academyCard.dataset.tooltipStatus, 'Requires Mathematics');
  assert.equal(academyCard.dataset.tooltipEffect, '+500 Max Science · +20% Science');
  assert.equal(academyCard.dataset.tooltipCost, 'Cost: 50 Wood, 70 Minerals, 100 Science');

  // Unlock Mining -> Mathematics unlocks (capped until science cap >= 1000)
  state.technologies.mining = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  assert.equal(mathTechCard.classList.contains('is-locked'), false);
  assert.equal(mathTechCard.dataset.tooltipStatus, 'Exceeds cap');

  // Research Mathematics and build 1 Academy -> Academy unlocks and raises Science cap & rate
  state.technologies.mathematics = true;
  state.buildings.academy = 1;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(mathTechCard.classList.contains('is-researched'), true);
  assert.equal(academyCard.classList.contains('is-locked'), false);
  const scienceAmountEl = findOne(scienceCard, (el) => el.classList?.contains('resource-amount'));
  const scienceRateEl = findOne(scienceCard, (el) => el.classList?.contains('resource-rate'));
  assert.equal(scienceAmountEl.textContent, '0.0 / 700');
  assert.equal(scienceRateEl.textContent, '+0.52/s');
});

test('render displays Construction tech, Log House, and Lumber Mill cards, effects, costs, and live updates', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
  });

  const state = createInitialState();
  state.buildings.hut = 1; // 2 settlers, +50 stamina cap
  state.buildings.library = 2; // 400 science cap
  state.buildings.academy = 1; // +500 science cap (900 total)
  state.jobs.woodcutter = 1; // 0.2 wood/s
  state.technologies.agriculture = true;
  state.technologies.archery = true;
  state.technologies.mining = true;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  const constructionCard = findCard('tech-card', 'btn-title', 'Construction');
  const logHouseCard = findCard('building-card', 'btn-title', 'Log House');
  const lumberMillCard = findCard('building-card', 'btn-title', 'Lumber Mill');
  const staminaCard = findCard('resource-card', 'resource-name', 'Stamina');
  const woodCard = findCard('resource-card', 'resource-name', 'Wood');
  const workforceStats = findOne(root, (el) => el.classList?.contains('workforce-stats'));
  assert.ok(
    constructionCard && logHouseCard && lumberMillCard && staminaCard && woodCard && workforceStats,
  );

  assert.equal(constructionCard.classList.contains('is-locked'), true);
  assert.equal(constructionCard.dataset.tooltipStatus, 'Requires Mathematics, Metal Working');
  assert.equal(constructionCard.dataset.tooltipEffect, 'Unlocks Log House, Lumber Mill, Warehouse');
  assert.equal(constructionCard.dataset.tooltipCost, 'Cost: 1,300 Science');

  assert.equal(logHouseCard.classList.contains('is-locked'), true);
  assert.equal(logHouseCard.dataset.tooltipStatus, 'Requires Construction');
  assert.equal(logHouseCard.dataset.tooltipEffect, '+50 Max Stamina · +1 Settler (-0.6 Food/s)');
  assert.equal(logHouseCard.dataset.tooltipCost, 'Cost: 200 Wood, 250 Minerals');

  assert.equal(lumberMillCard.classList.contains('is-locked'), true);
  assert.equal(lumberMillCard.dataset.tooltipStatus, 'Requires Construction');
  assert.equal(lumberMillCard.dataset.tooltipEffect, '+10% Wood');
  assert.equal(lumberMillCard.dataset.tooltipCost, 'Cost: 100 Wood, 250 Minerals, 50 Iron');

  // Unlock Mathematics + Metal Working -> Construction unlocks (capped at 900 < 1300 science)
  state.technologies.mathematics = true;
  state.technologies.metalWorking = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  assert.equal(constructionCard.classList.contains('is-locked'), false);
  assert.equal(constructionCard.dataset.tooltipStatus, 'Exceeds cap');

  // Research Construction and build 1 Log House + 1 Lumber Mill
  state.technologies.construction = true;
  state.buildings.logHouse = 1;
  state.buildings.lumberMill = 1;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(constructionCard.classList.contains('is-researched'), true);
  assert.equal(logHouseCard.classList.contains('is-locked'), false);
  assert.equal(lumberMillCard.classList.contains('is-locked'), false);

  const staminaAmountEl = findOne(staminaCard, (el) => el.classList?.contains('resource-amount'));
  const woodRateEl = findOne(woodCard, (el) => el.classList?.contains('resource-rate'));
  const statTexts = findAll(workforceStats, (el) => el.classList?.contains('workforce-stat')).map(
    (el) => el.textContent,
  );
  assert.equal(staminaAmountEl.textContent, '0 / 200'); // 100 base + 50 hut + 50 logHouse
  assert.equal(woodRateEl.textContent, '+0.22/s'); // 0.2 * 1.1
  assert.deepEqual(statTexts, ['Settlers: 3', 'Idle: 2']);
});

test('render displays Engineering tech and Aqueduct building cards, effects, costs, and live updates', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
  });

  const state = createInitialState();
  state.buildings.gardenPlot = 1; // +0.8 food/s
  state.buildings.hut = 1; // 2 settlers (-1.2 food/s upkeep)
  state.buildings.library = 2; // 400 science cap
  state.buildings.academy = 1; // +500 science cap (900 total)
  state.jobs.farmer = 1; // +1.5 food/s
  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  const engineeringCard = findCard('tech-card', 'btn-title', 'Engineering');
  const aqueductCard = findCard('building-card', 'btn-title', 'Aqueduct');
  const foodCard = findCard('resource-card', 'resource-name', 'Food');
  assert.ok(engineeringCard && aqueductCard && foodCard);

  assert.equal(engineeringCard.classList.contains('is-locked'), true);
  assert.equal(engineeringCard.dataset.tooltipStatus, 'Requires Construction');
  assert.equal(
    engineeringCard.dataset.tooltipEffect,
    'Unlocks Aqueduct, Deep Mining, Coal Furnace, Steel',
  );
  assert.equal(engineeringCard.dataset.tooltipCost, 'Cost: 1,500 Science');

  assert.equal(aqueductCard.classList.contains('is-locked'), true);
  assert.equal(aqueductCard.dataset.tooltipStatus, 'Requires Engineering');
  assert.equal(aqueductCard.dataset.tooltipEffect, '+3% Food');
  assert.equal(aqueductCard.dataset.tooltipCost, 'Cost: 75 Minerals');

  // Unlock Construction -> Engineering unlocks (capped at 900 < 1500 science)
  state.technologies.construction = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });
  assert.equal(engineeringCard.classList.contains('is-locked'), false);
  assert.equal(engineeringCard.dataset.tooltipStatus, 'Exceeds cap');

  // Research Engineering and build 2 Aqueducts (+6% Food)
  state.technologies.engineering = true;
  state.buildings.aqueduct = 2;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(engineeringCard.classList.contains('is-researched'), true);
  assert.equal(aqueductCard.classList.contains('is-locked'), false);

  const foodRateEl = findOne(foodCard, (el) => el.classList?.contains('resource-rate'));
  // (0.8 + 1.5) * 1.06 - 1.2 = 2.438 - 1.2 = +1.238/s
  assert.equal(foodRateEl.textContent, '+1.238/s');
});

test('render Crafting bulk selector, Upgrades section, crafted Stockpile visibility, dynamic upgrade tooltips, and offline upgrade chips', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const craftCalls = [];
  const craftQtyCalls = [];
  const buyUpgradeCalls = [];
  const autoUpgradeCalls = [];

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
    initialCraftQuantity: 5,
    onCraftRecipe(recipeId, count) {
      craftCalls.push({ recipeId, count });
    },
    onChangeCraftQuantity(qty) {
      craftQtyCalls.push(qty);
    },
    onBuyUpgrade(upgradeId) {
      buyUpgradeCalls.push(upgradeId);
    },
    onToggleAutoUpgrade(upgradeId, enabled) {
      autoUpgradeCalls.push({ upgradeId, enabled });
    },
  });

  const state = createInitialState();
  state.technologies.agriculture = true;
  state.technologies.archery = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.construction = true;
  state.technologies.writing = true;
  state.buildings.gardenPlot = 2;
  state.buildings.hut = 4; // 8 settlers (-6% crowding)
  state.buildings.barn = 2;
  state.buildings.warehouse = 1;
  state.buildings.workshop = 2; // 1.12x craft output
  state.buildings.lumberMill = 1;
  state.buildings.smelter = 1;
  state.buildings.amphitheatre = 2; // -10% crowding mitigation -> 0.06 * 0.90 = 0.054 penalty -> 0.946 (rounds 95%)
  state.activeBuildings.smelter = 1;
  state.jobs.woodcutter = 2;
  state.jobs.hunter = 1;
  state.resources.wood = 400;
  state.resources.minerals = 500;
  state.resources.iron = 100;
  state.resources.science = 500;
  state.resources.furs = 100;
  state.resources.beam = 0;
  state.resources.slab = 3.5;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  // 1. Crafting bonus readout & 1 / 5 / 25 / All quantity selector
  const craftingBonus = findOne(root, (el) => el.classList?.contains('crafting-bonus'));
  assert.equal(craftingBonus.textContent, 'Craft output: ×1.12');
  assert.equal(craftingBonus.classList.contains('is-boosted'), true);

  const craftQtyGroup = findOne(root, (el) => el.classList?.contains('crafting-qty'));
  const qtyBtns = findAll(craftQtyGroup, (el) => el.classList?.contains('qty-btn'));
  assert.deepEqual(
    qtyBtns.map((b) => b.textContent),
    ['1', '5', '25', 'All'],
  );
  assert.equal(qtyBtns[1].classList.contains('is-active'), true); // hydrated initialCraftQuantity: 5

  const beamCard = findCard('recipe-card', 'btn-title', 'Wooden Beam');
  const beamBtn = findOne(beamCard, (el) => el.classList?.contains('building-btn'));
  beamBtn.click();
  qtyBtns[2].click(); // 25
  beamBtn.click();
  qtyBtns[3].click(); // All
  beamBtn.click();

  assert.deepEqual(craftQtyCalls, [25, 'all']);
  assert.deepEqual(craftCalls, [
    { recipeId: 'craftBeam', count: 5 },
    { recipeId: 'craftBeam', count: 25 },
    { recipeId: 'craftBeam', count: Number.MAX_SAFE_INTEGER },
  ]);

  // 2. Crafted Stockpile visibility: with Hide locked/max = false, Beam = 0 is visible (locked), Slab = 3.5 is unlocked
  const beamResourceCard = findCard('resource-card', 'resource-name', 'Beam');
  const slabResourceCard = findCard('resource-card', 'resource-name', 'Slab');
  assert.equal(beamResourceCard.hidden, false);
  assert.equal(beamResourceCard.classList.contains('is-locked'), true);
  assert.equal(slabResourceCard.hidden, false);
  assert.equal(slabResourceCard.classList.contains('is-locked'), false);

  // 3. Upgrades section rendered below Research, supports Buy, Auto-buy, Purchased, and Hide locked/max
  const mineralHoesCard = findCard('upgrade-card', 'btn-title', 'Mineral Hoes');
  const ironHoesCard = findCard('upgrade-card', 'btn-title', 'Iron Hoes');
  assert.ok(mineralHoesCard && ironHoesCard);
  assert.equal(mineralHoesCard.classList.contains('is-locked'), false);
  assert.equal(ironHoesCard.classList.contains('is-locked'), true);
  assert.equal(ironHoesCard.dataset.tooltipStatus, 'Requires 1 Workshop, Metal Working, Mineral Hoes');

  const hoesBuyBtn = findOne(mineralHoesCard, (el) => el.classList?.contains('building-btn'));
  const hoesAuto = findOne(mineralHoesCard, (el) => el.classList?.contains('auto-buy-checkbox'));
  hoesBuyBtn.click();
  hoesAuto.checked = true;
  for (const fn of hoesAuto.listeners.get('change') ?? []) {
    fn({ target: hoesAuto });
  }
  assert.deepEqual(buyUpgradeCalls, ['mineralHoes']);
  assert.deepEqual(autoUpgradeCalls, [{ upgradeId: 'mineralHoes', enabled: true }]);

  // 4. Dynamic upgrade tooltips on Smelter (goldOre), Barn & Warehouse (expandedBarns),
  //    Lumber Mill (reinforcedSaw), Send Hunters (bolas), and Workforce crowding
  state.upgrades.goldOre = true;
  state.upgrades.expandedBarns = true;
  state.upgrades.reinforcedSaw = true;
  state.upgrades.bolas = true;
  state.upgrades.foodEnrichment = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const smelterCard = findCard('building-card', 'btn-title', 'Smelter');
  const barnCard = findCard('building-card', 'btn-title', 'Barn');
  const warehouseCard = findCard('building-card', 'btn-title', 'Warehouse');
  const lumberMillCard = findCard('building-card', 'btn-title', 'Lumber Mill');
  const sendHuntersCard = findCard('expedition-card', 'btn-title', 'Send Hunters');
  const foodEnrichCard = findCard('upgrade-card', 'btn-title', 'Food Enrichment');
  const workforceStats = findOne(root, (el) => el.classList?.contains('workforce-stats'));

  assert.equal(foodEnrichCard.classList.contains('is-purchased'), true);
  assert.equal(foodEnrichCard.dataset.tooltipStatus, 'Purchased');
  assert.match(smelterCard.dataset.tooltipEffect, /\+0\.005 Gold\/s/);
  assert.match(barnCard.dataset.tooltipEffect, /\+4,375 Max Food/); // 2500 * 1.75
  assert.match(warehouseCard.dataset.tooltipEffect, /\+263 Max Wood/); // 150 * 1.75 = 262.5 -> 263
  assert.equal(lumberMillCard.dataset.tooltipEffect, '+12% Wood');
  assert.equal(sendHuntersCard.dataset.tooltipEffect, 'Yields 60 Furs, 20 Ivory, 0.1 White Stags');
  assert.match(workforceStats.dataset.tooltipEffect, /−5\.4% crowding/);

  // Hide locked/max ON hides purchased Upgrades and empty crafted resources
  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(foodEnrichCard.hidden, true);
  assert.equal(mineralHoesCard.hidden, false);
  assert.equal(beamResourceCard.hidden, true);
  assert.equal(slabResourceCard.hidden, false);

  // 5. Offline summary displays Upgraded chips
  ui.showOfflineSummary({
    elapsedSeconds: 120,
    activeTimelineId: 't1',
    timelines: [
      {
        id: 't1',
        name: 'T1',
        speed: 1,
        simulatedSeconds: 120,
        resourceDeltas: { gold: 0.6 },
        buildings: {},
        technologies: [],
        upgrades: ['goldOre', 'expandedBarns'],
        jobs: {},
        recipes: {},
        expeditions: {},
      },
    ],
  });
  const banner = findOne(root, (el) => el.classList?.contains('offline-banner'));
  assert.equal(banner.hidden, false);
  const chipTexts = findAll(banner, (el) => el.classList?.contains('offline-chip')).map(
    (c) => c.textContent,
  );
  assert.ok(chipTexts.includes('Upgraded Gold Ore'));
  assert.ok(chipTexts.includes('Upgraded Expanded Barns'));
});

test('render mounts Philosophy, Compendium crafting & tooltips, and Temple morale/culture UI cleanly', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const researchCalls = [];
  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
    initialCraftQuantity: 1,
    onResearchTech(techId) {
      researchCalls.push(techId);
    },
  });

  const state = createInitialState();
  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.writing = true;
  state.buildings.hut = 3; // 6 settlers -> -2% crowding
  state.buildings.library = 2; // 400 base science cap
  state.buildings.workshop = 1; // 1.06x craft output
  state.resources.science = 1600;
  state.resources.manuscript = 10;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  // Philosophy unlocked by Writing, craftCompendium & Temple still locked
  const philosophyCard = findCard('tech-card', 'btn-title', 'Philosophy');
  const compendiumRecipeCard = findCard('recipe-card', 'btn-title', 'Compendium');
  const compendiumResourceCard = findCard('resource-card', 'resource-name', 'Compendium');
  const scienceResourceCard = findCard('resource-card', 'resource-name', 'Science');
  const templeCard = findCard('building-card', 'btn-title', 'Temple');
  const workforceStats = findOne(root, (el) => el.classList?.contains('workforce-stats'));

  assert.ok(philosophyCard && compendiumRecipeCard && compendiumResourceCard && scienceResourceCard && templeCard);
  assert.equal(philosophyCard.classList.contains('is-locked'), false);
  assert.equal(philosophyCard.dataset.tooltipCost, 'Cost: 1,600 Science, 10 Manuscript');
  assert.equal(compendiumRecipeCard.classList.contains('is-locked'), true);
  assert.equal(compendiumResourceCard.hidden, false);
  assert.equal(compendiumResourceCard.classList.contains('is-locked'), true);
  assert.equal(templeCard.classList.contains('is-locked'), true);
  assert.equal(templeCard.dataset.tooltipStatus, 'Requires Philosophy, Gold Ore');

  const philoBtn = findOne(philosophyCard, (el) => el.classList?.contains('building-btn'));
  assert.equal(philoBtn.disabled, false);
  philoBtn.click();
  assert.deepEqual(researchCalls, ['philosophy']);

  // With Philosophy, Gold Ore, 3.5 Compendiums (+30 / +400 Max Science), and 2 Temples (+4% Morale)
  state.technologies.philosophy = true;
  state.upgrades.goldOre = true;
  state.resources.compendium = 3.5;
  state.buildings.temple = 2;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(compendiumRecipeCard.classList.contains('is-locked'), false);
  assert.equal(compendiumRecipeCard.dataset.tooltipCost, 'Cost: 10 Manuscript, 1,000 Science');
  assert.equal(compendiumRecipeCard.dataset.tooltipEffect, 'Yields 1.06 Compendium');
  assert.equal(compendiumResourceCard.hidden, false);
  assert.equal(compendiumResourceCard.classList.contains('is-locked'), false);
  assert.equal(
    compendiumResourceCard.dataset.tooltipEffect,
    '+30 / +400 Max Science (+10 each)',
  );
  assert.equal(scienceResourceCard.dataset.tooltipEffect, 'Includes +30 from Compendiums');

  assert.equal(templeCard.classList.contains('is-locked'), false);
  assert.equal(templeCard.dataset.tooltipEffect, '+0.1 Culture/s · +200 Max Culture · +2% Morale');
  // 100% base + 4% Temples - 2% crowding = 102% morale
  assert.equal(
    workforceStats.dataset.tooltipEffect,
    'Morale: 102% (+4% buildings, −2% crowding) · Job output ×1.02',
  );
});

test('render mounts Coal, Steel, Gear, Machinery, Coal upgrades, Reinforced Warehouses, and Ironwood Huts UI cleanly', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const researchCalls = [];
  const ui = mountUI(root, {
    onResearchTech: (techId) => researchCalls.push(techId),
  });

  const state = createInitialState();
  state.buildings.gardenPlot = 4;
  state.buildings.hut = 2; // 4 settlers -> Hut #2 normally costs 20 Wood, max 6 at 200 cap
  state.buildings.library = 1;
  state.buildings.barn = 1;
  state.buildings.warehouse = 1;
  state.buildings.mine = 2;
  state.buildings.smelter = 1;
  state.activeBuildings.smelter = 1;
  state.jobs.woodcutter = 1;
  state.resources.wood = 200;
  state.resources.science = 2000;
  state.resources.steel = 10;

  const timelines = [
    { id: 't1', name: 'T1', state, autoplay: createDefaultAutoplay(), speed: 1 },
  ];
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  const coalResourceCard = findCard('resource-card', 'resource-name', 'Coal');
  const steelResourceCard = findCard('resource-card', 'resource-name', 'Steel');
  const gearResourceCard = findCard('resource-card', 'resource-name', 'Gear');
  const steelRecipeCard = findCard('recipe-card', 'btn-title', 'Steel');
  const gearRecipeCard = findCard('recipe-card', 'btn-title', 'Gear');
  const machineryCard = findCard('tech-card', 'btn-title', 'Machinery');
  const mineCard = findCard('building-card', 'btn-title', 'Mine');
  const smelterCard = findCard('building-card', 'btn-title', 'Smelter');
  const barnCard = findCard('building-card', 'btn-title', 'Barn');
  const warehouseCard = findCard('building-card', 'btn-title', 'Warehouse');
  const hutCard = findCard('building-card', 'btn-title', 'Hut');

  assert.ok(
    coalResourceCard &&
      steelResourceCard &&
      gearResourceCard &&
      steelRecipeCard &&
      gearRecipeCard &&
      machineryCard &&
      mineCard &&
      smelterCard &&
      barnCard &&
      warehouseCard &&
      hutCard,
  );

  // Before Coal upgrades & Engineering: Coal hidden, craftSteel shows compound requirement with 'or'
  assert.equal(coalResourceCard.hidden, true);
  assert.equal(steelRecipeCard.classList.contains('is-locked'), true);
  assert.equal(
    steelRecipeCard.dataset.tooltipStatus,
    'Requires 1 Workshop, Engineering, Deep Mining or Coal Furnace',
  );
  assert.equal(machineryCard.classList.contains('is-locked'), true);
  assert.equal(machineryCard.dataset.tooltipStatus, 'Requires Engineering');
  assert.equal(machineryCard.dataset.tooltipCost, 'Cost: 2,000 Science, 5 Steel');
  assert.doesNotMatch(barnCard.dataset.tooltipEffect, /Max Coal/);
  assert.doesNotMatch(warehouseCard.dataset.tooltipEffect, /Max Coal/);
  assert.equal(hutCard.dataset.tooltipCost, 'Cost: 20 Wood');

  // Unlock Engineering + Deep Mining + Coal Furnace -> Coal visible, Mine & Smelter & Barn & Warehouse tooltips update
  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.construction = true;
  state.technologies.engineering = true;
  state.buildings.workshop = 1;
  state.upgrades.deepMining = true;
  state.upgrades.coalFurnace = true;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(coalResourceCard.hidden, false);
  assert.equal(steelRecipeCard.classList.contains('is-locked'), false);
  assert.equal(steelRecipeCard.dataset.tooltipCost, 'Cost: 60 Iron, 60 Coal');
  assert.equal(steelRecipeCard.dataset.tooltipEffect, 'Yields 1.06 Steel');
  assert.equal(steelResourceCard.hidden, false);
  assert.equal(mineCard.dataset.tooltipEffect, '+0.005 Coal/s · +20% Minerals');
  assert.match(smelterCard.dataset.tooltipEffect, /\+0\.01 Coal\/s/);
  assert.match(barnCard.dataset.tooltipEffect, /\+50 Max Coal/);
  assert.match(warehouseCard.dataset.tooltipEffect, /\+30 Max Coal/);

  // Machinery tech ready and clickable
  assert.equal(machineryCard.classList.contains('is-locked'), false);
  const machineryBtn = findOne(machineryCard, (el) => el.classList?.contains('building-btn'));
  assert.equal(machineryBtn.disabled, false);
  machineryBtn.click();
  assert.deepEqual(researchCalls, ['machinery']);

  // Research Machinery + Reinforced Warehouses + Ironwood Huts
  state.technologies.machinery = true;
  state.upgrades.expandedBarns = true;
  state.upgrades.reinforcedBarns = true;
  state.upgrades.reinforcedWarehouses = true;
  state.upgrades.ironwoodHuts = true;
  state.resources.gear = 1;
  ui.update({ version: 1, activeTimelineId: 't1', nextNumber: 2, timelines });

  assert.equal(machineryCard.classList.contains('is-researched'), true);
  assert.equal(gearRecipeCard.classList.contains('is-locked'), false);
  assert.equal(gearRecipeCard.dataset.tooltipCost, 'Cost: 10 Steel');
  assert.equal(gearRecipeCard.dataset.tooltipEffect, 'Yields 1.06 Gear');
  assert.equal(gearResourceCard.hidden, false);

  // Warehouse storage boosted by 3.55x (150 * 3.55 = 532.5 -> 533 Max Wood, 30 * 3.55 = 106.5 -> 107 Max Coal)
  assert.match(warehouseCard.dataset.tooltipEffect, /\+533 Max Wood/);
  assert.match(warehouseCard.dataset.tooltipEffect, /\+107 Max Coal/);
  // Barn remains at 2.55x (Math.round(50 * 2.55) = 127 in IEEE-754 float)
  assert.match(barnCard.dataset.tooltipEffect, /\+127 Max Coal/);

  // Hut #2 cost halved from 20 Wood to 10 Wood, and max count increased
  assert.equal(hutCard.dataset.tooltipCost, 'Cost: 10 Wood');
  const hutCountEl = findOne(hutCard, (el) => el.classList?.contains('building-count'));
  // At 1*200*2.55 (Barn) + 1*150*3.55 (Warehouse) + 200 (base) = 1242.5 Wood cap -> 5*2^8*0.5 = 640 <= 1242.5, #9 = 1280 > 1242.5 -> max 9
  assert.equal(hutCountEl.textContent, '2 / 9');
});

test('when Hide locked/max is false at tick 0, every existing feature, resource, card, active row, and building effect is visible', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { t1: false },
  });

  const freshState = createInitialState();
  ui.update({
    version: 1,
    activeTimelineId: 't1',
    nextNumber: 2,
    timelines: [
      { id: 't1', name: 'T1', state: freshState, autoplay: createDefaultAutoplay(), speed: 1 },
    ],
  });

  const findControlGroup = (subtitle) =>
    findAll(root, (el) => el.classList?.contains('control-group')).find((group) =>
      findOne(group, (el) => el.classList?.contains('section-subtitle') && el.textContent === subtitle),
    );
  const findCard = (cardClass, titleClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find((card) =>
      findOne(card, (el) => el.classList?.contains(titleClass) && el.textContent === title),
    );

  const resourceList = findOne(root, (el) => el.classList?.contains('resource-list'));
  assert.equal(resourceList.hidden, false);

  for (const subtitle of [
    'Stockpile',
    'Crafting',
    'Research',
    'Upgrades',
    'Structures',
    'Workforce',
    'Expeditions',
  ]) {
    const group = findControlGroup(subtitle);
    assert.ok(group, `Expected ${subtitle} section`);
    assert.equal(group.hidden, false, `${subtitle} section should be visible`);
  }

  for (const cardClass of [
    'resource-card',
    'recipe-card',
    'tech-card',
    'upgrade-card',
    'building-card',
    'job-card',
    'expedition-card',
  ]) {
    const cards = findAll(root, (el) => el.classList?.contains(cardClass));
    assert.ok(cards.length > 0, `Expected cards for .${cardClass}`);
    for (const card of cards) {
      assert.equal(card.hidden, false, `Expected .${cardClass} to be visible when Hide locked/max is false`);
    }
  }

  const activeRows = findAll(root, (el) => el.classList?.contains('building-active-row'));
  assert.ok(activeRows.length > 0, 'Expected toggleable building active rows');
  for (const activeRow of activeRows) {
    assert.equal(activeRow.hidden, false, 'Toggleable building active row should be visible when Hide locked/max is false');
  }

  const hutCard = findCard('building-card', 'btn-title', 'Hut');
  const barnCard = findCard('building-card', 'btn-title', 'Barn');
  const mineCard = findCard('building-card', 'btn-title', 'Mine');
  const smelterCard = findCard('building-card', 'btn-title', 'Smelter');
  const amphitheatreCard = findCard('building-card', 'btn-title', 'Amphitheatre');
  const tradepostCard = findCard('building-card', 'btn-title', 'Tradepost');
  const templeCard = findCard('building-card', 'btn-title', 'Temple');
  const warehouseCard = findCard('building-card', 'btn-title', 'Warehouse');

  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.2 Food/s)');
  assert.equal(
    barnCard.dataset.tooltipEffect,
    '+2,500 Max Food · +200 Max Wood · +250 Max Minerals · +50 Max Iron · +10 Max Gold · +50 Max Coal',
  );
  assert.equal(mineCard.dataset.tooltipEffect, '+20% Minerals');
  assert.equal(smelterCard.dataset.tooltipEffect, '-0.1 Wood/s, -0.2 Minerals/s → +0.05 Iron/s');
  assert.equal(amphitheatreCard.dataset.tooltipEffect, '+0.05 Culture/s · +100 Max Culture · -5% Overpopulation penalty');
  assert.equal(tradepostCard.dataset.tooltipEffect, '+25 Max Gold · -4% Luxury upkeep');
  assert.equal(templeCard.dataset.tooltipEffect, '+0.1 Culture/s · +200 Max Culture · +2% Morale');
  assert.equal(
    warehouseCard.dataset.tooltipEffect,
    '+150 Max Wood · +200 Max Minerals · +25 Max Iron · +10 Max Gold · +30 Max Coal',
  );

  // Toggling Hide locked/max ON immediately filters back to tick-0 defaults
  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );
  const toggleHideLocked = (enabled) => {
    hideCheckbox.checked = enabled;
    for (const fn of hideCheckbox.listeners.get('change') ?? []) {
      fn({ target: hideCheckbox });
    }
  };

  toggleHideLocked(true);
  assert.equal(findCard('resource-card', 'resource-name', 'Food').hidden, false);
  assert.equal(findCard('resource-card', 'resource-name', 'Wood').hidden, true);
  assert.equal(findCard('resource-card', 'resource-name', 'Minerals').hidden, true);
  assert.equal(findControlGroup('Crafting').hidden, true);
  assert.equal(findControlGroup('Research').hidden, true);
  assert.equal(findControlGroup('Upgrades').hidden, true);
  assert.equal(findControlGroup('Workforce').hidden, true);
  assert.equal(findControlGroup('Expeditions').hidden, true);
  assert.equal(hutCard.hidden, true);
  assert.equal(hutCard.dataset.tooltipEffect, '+2 Settlers (-1.2 Food/s)');
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food');
  assert.equal(smelterCard.dataset.tooltipEffect, '');
  for (const activeRow of activeRows) {
    assert.equal(activeRow.hidden, true);
  }

  // Toggling Hide locked/max OFF immediately restores everything
  toggleHideLocked(false);
  for (const subtitle of [
    'Stockpile',
    'Crafting',
    'Research',
    'Upgrades',
    'Structures',
    'Workforce',
    'Expeditions',
  ]) {
    assert.equal(findControlGroup(subtitle).hidden, false);
  }
  for (const cardClass of [
    'resource-card',
    'recipe-card',
    'tech-card',
    'upgrade-card',
    'building-card',
    'job-card',
    'expedition-card',
  ]) {
    for (const card of findAll(root, (el) => el.classList?.contains(cardClass))) {
      assert.equal(card.hidden, false);
    }
  }
  for (const activeRow of activeRows) {
    assert.equal(activeRow.hidden, false);
  }
  assert.equal(hutCard.dataset.tooltipEffect, '+50 Max Stamina · +2 Settlers (-1.2 Food/s)');
  assert.equal(smelterCard.dataset.tooltipEffect, '-0.1 Wood/s, -0.2 Minerals/s → +0.05 Iron/s');
});

test('workforce job cards align with .card-main-row Auto-toggle layout and locked/disabled dimming styles', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {});

  const jobCards = findAll(root, (el) => el.classList?.contains('job-card'));
  assert.ok(jobCards.length > 0, 'Expected job cards to be mounted');

  for (const card of jobCards) {
    assert.equal(
      findOne(card, (el) => el.classList?.contains('job-actions')),
      null,
      'Job card should not use .job-actions wrapper',
    );
    const mainRow = card.children.find((child) => child.classList?.contains('card-main-row'));
    assert.ok(mainRow, 'Job card should contain a .card-main-row child');
    assert.ok(
      mainRow.children.some((child) => child.classList?.contains('job-main')),
      '.card-main-row should contain .job-main',
    );
    assert.ok(
      mainRow.children.some((child) => child.classList?.contains('auto-buy-toggle')),
      '.card-main-row should contain .auto-buy-toggle',
    );
  }

  const craftingSummary = findOne(root, (el) => el.classList?.contains('crafting-summary'));
  const workforceSummary = findOne(root, (el) => el.classList?.contains('workforce-summary'));
  assert.ok(craftingSummary && workforceSummary);

  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const renderState = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  renderState();
  assert.equal(craftingSummary.classList.contains('is-locked'), true);
  assert.equal(workforceSummary.classList.contains('is-locked'), true);

  state.buildings.gardenPlot = 1;
  renderState();
  assert.equal(craftingSummary.classList.contains('is-locked'), false);
  assert.equal(workforceSummary.classList.contains('is-locked'), true);

  state.buildings.hut = 1;
  renderState();
  assert.equal(craftingSummary.classList.contains('is-locked'), false);
  assert.equal(workforceSummary.classList.contains('is-locked'), false);

  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(
    css,
    /\.card-main-row\s*>\s*\.building-btn,\s*\.card-main-row\s*>\s*\.job-main\s*\{[^}]*flex:\s*1\s*;/,
  );
  assert.match(
    css,
    /\.job-card\.is-locked\s+\.job-title-group,\s*\.job-header:not\(:has\(\.job-step-btn:not\(:disabled\)\)\)\s+\.job-title-group\s*\{[^}]*opacity:\s*0\.52\s*;/,
  );
  assert.match(
    css,
    /\.crafting-summary\.is-locked,\s*\.workforce-summary\.is-locked\s*\{[^}]*opacity:\s*0\.78\s*;/,
  );
  assert.match(
    css,
    /\.resource-card\.is-locked\s+\.resource-header,\s*\.resource-card\.is-locked\s+\.progress-track,\s*\.crafting-summary\.is-locked\s+\.crafting-bonus,\s*\.workforce-summary\.is-locked\s+\.workforce-stats,\s*\.building-card\.is-locked\s+\.building-active-info,\s*\.building-active-controls:not\(:has\(button:not\(:disabled\)\)\)\s+\.building-active-info\s*\{[^}]*opacity:\s*0\.52\s*;/,
  );
});

test('era badge progresses dynamically with researched technologies and tab conflict banner toggles cleanly', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {});
  const eraBadge = findOne(root, (el) => el.classList?.contains('era-badge'));
  const conflictBanner = findOne(root, (el) => el.classList?.contains('tab-conflict-banner'));
  assert.ok(eraBadge && conflictBanner);
  assert.equal(eraBadge.textContent, 'Era I · Dawn Camp');
  assert.equal(conflictBanner.hidden, true);

  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const renderState = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  renderState();
  assert.equal(eraBadge.textContent, 'Era I · Dawn Camp');

  state.technologies.agriculture = true;
  renderState();
  assert.equal(eraBadge.textContent, 'Era II · Settled Craft');

  state.technologies.writing = true;
  renderState();
  assert.equal(eraBadge.textContent, 'Era III · Civic & Masonry');

  state.technologies.engineering = true;
  renderState();
  assert.equal(eraBadge.textContent, 'Era IV · Mechanized Age');

  let tookOver = 0;
  let reloaded = 0;
  ui.showTabConflictNotice({
    onTakeOver: () => {
      tookOver += 1;
    },
    onReload: () => {
      reloaded += 1;
    },
  });
  assert.equal(conflictBanner.hidden, false);
  const takeOverBtn = findOne(conflictBanner, (el) => el.textContent === 'Use this tab');
  const reloadBtn = findOne(conflictBanner, (el) => el.textContent === 'Reload');
  takeOverBtn.click();
  reloadBtn.click();
  assert.equal(tookOver, 1);
  assert.equal(reloaded, 1);

  ui.hideTabConflictNotice();
  assert.equal(conflictBanner.hidden, true);
});

test('Wave 1 single-page stacked layout, sticky quick-nav bar, persistent Resources sidebar, season/weather/festival clock pills, and Faith & Heritage view work accurately', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  const scrollToCalls = [];
  windowStub.scrollTo = (options) => scrollToCalls.push(options);

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const calls = {
    festivals: 0,
    autoFestival: [],
    consecrate: 0,
    autoConsecrate: [],
    doctrines: [],
    autoDoctrine: [],
  };

  const ui = mountUI(root, {
    onHoldFestival: () => { calls.festivals += 1; },
    onToggleAutoFestival: (enabled) => calls.autoFestival.push(enabled),
    onConsecrateFaith: () => { calls.consecrate += 1; },
    onToggleAutoConsecrateFaith: (enabled) => calls.autoConsecrate.push(enabled),
    onAdoptDoctrine: (doctrineId) => calls.doctrines.push(doctrineId),
    onToggleAutoDoctrine: (doctrineId, enabled) => calls.autoDoctrine.push({ doctrineId, enabled }),
  });

  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 't1',
      nextNumber: 2,
      timelines: [{ id: 't1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  renderNow();

  const quickNavBar = findOne(root, (el) => el.classList?.contains('quick-nav-bar'));
  assert.ok(quickNavBar);
  const navBtns = new Map(
    findAll(quickNavBar, (el) => el.classList?.contains('quick-nav-btn')).map((btn) => [
      btn.dataset.navTarget,
      btn,
    ]),
  );
  assert.deepEqual([...navBtns.keys()], ['resources', 'settlement', 'industry', 'research', 'trade', 'faith', 'space', 'chronology', 'legacy', 'activity']);
  const quickNavSelect = findOne(quickNavBar, (el) => el.classList?.contains('quick-nav-select'));
  assert.ok(quickNavSelect);
  assert.equal(quickNavSelect.children[0].value, '');
  assert.equal(quickNavSelect.children[0].textContent, 'Jump to section…');
  const backToTopBtn = findOne(quickNavBar, (el) => el.classList?.contains('quick-nav-top-btn'));
  assert.ok(backToTopBtn);

  const domainSections = new Map(
    findAll(root, (el) => el.classList?.contains('domain-section')).map((sec) => [
      sec.dataset.domainId,
      sec,
    ]),
  );
  assert.deepEqual([...domainSections.keys()], ['settlement', 'industry', 'research', 'trade', 'faith', 'space', 'chronology', 'legacy']);

  const resourcesPanel = findOne(root, (el) => el.classList?.contains('resources-panel'));
  const activityPanel = findOne(root, (el) => el.classList?.contains('activity-panel'));
  assert.equal(resourcesPanel.id, 'section-resources');
  assert.equal(activityPanel.id, 'section-activity');
  assert.equal(resourcesPanel.hidden, false);
  assert.equal(domainSections.get('settlement').hidden, false);

  // Before unlocking Theology: with Hide locked/max ON, section-faith & quick-nav-faith are hidden;
  // toggling Hide locked/max OFF reveals both with .is-locked
  assert.equal(domainSections.get('faith').hidden, true);
  assert.equal(navBtns.get('faith').hidden, true);
  assert.equal(
    quickNavSelect.children.some((opt) => opt.value === 'faith'),
    false,
  );
  const hideCheckbox = findOne(root, (el) => el.getAttribute?.('aria-label') === 'Hide locked/max');
  hideCheckbox.checked = false;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(domainSections.get('faith').hidden, false);
  assert.equal(navBtns.get('faith').hidden, false);
  assert.equal(navBtns.get('faith').classList.contains('is-locked'), true);
  assert.equal(
    quickNavSelect.children.find((opt) => opt.value === 'faith')?.textContent,
    'Faith & Heritage (Locked)',
  );
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }

  // Pre-Calendar season/weather pill and Festival pill hidden
  const weatherPill = findOne(root, (el) => el.classList?.contains('season-weather-pill'));
  const festivalPill = findOne(root, (el) => el.classList?.contains('festival-pill'));
  assert.equal(weatherPill.hidden, true);
  assert.equal(festivalPill.hidden, true);

  // Unlock Wave 1 features: Calendar, Drama, Theology, resources (before Festival active)
  state.technologies.agriculture = true;
  state.technologies.writing = true;
  state.technologies.calendar = true;
  state.technologies.drama = true;
  state.technologies.philosophy = true;
  state.technologies.theology = true;
  state.buildings.hut = 2;
  state.buildings.barn = 2;
  state.buildings.library = 3;
  state.buildings.workshop = 1;
  state.buildings.amphitheatre = 4;
  state.buildings.temple = 3;
  state.buildings.chapel = 1;
  state.resources.food = 2500;
  state.resources.wood = 200;
  state.resources.culture = 500;
  state.resources.parchment = 25;
  state.resources.faith = 200;
  state.resources.gold = 25;
  state.faith.devotion = 250;
  state.buffs.festivalUntilTick = 0;
  renderNow();

  assert.equal(weatherPill.hidden, false);
  assert.ok(weatherPill.textContent.includes('Spr'));
  assert.equal(festivalPill.hidden, true);
  assert.equal(findOne(root, (el) => el.classList?.contains('era-badge')).textContent, 'Era V · Civic Enlightenment');

  // All unlocked domains, Resources, and Activity Log are simultaneously visible on the single page
  for (const domainId of ['settlement', 'industry', 'research', 'faith']) {
    assert.equal(domainSections.get(domainId).hidden, false, `${domainId} should be visible`);
    assert.equal(navBtns.get(domainId).hidden, false, `quick-nav-${domainId} should be visible`);
  }
  assert.equal(resourcesPanel.hidden, false);
  assert.equal(activityPanel.hidden, false);
  assert.equal(navBtns.get('faith').classList.contains('is-locked'), false);
  const faithReadyDot = findOne(navBtns.get('faith'), (el) => el.classList?.contains('nav-ready-dot'));
  assert.equal(faithReadyDot.hidden, false);
  assert.equal(
    quickNavSelect.children.find((opt) => opt.value === 'faith')?.textContent,
    'Faith & Heritage •',
  );

  // Trigger Hold Festival action + Auto-hold Festival toggle directly on the page
  const festBtn = findOne(root, (el) => el.classList?.contains('festival-btn'));
  const festAuto = findOne(root, (el) => el.getAttribute?.('aria-label') === 'Auto-hold Festival');
  assert.equal(festBtn.disabled, false);
  festBtn.click();
  festAuto.checked = true;
  for (const fn of festAuto.listeners.get('change') ?? []) {
    fn({ target: festAuto });
  }
  assert.equal(calls.festivals, 1);
  assert.deepEqual(calls.autoFestival, [true]);

  // Activate Festival and confirm clock pill shows and button disables
  state.buffs.festivalUntilTick = Math.floor(FESTIVAL_DURATION_TICKS / 2);
  renderNow();
  assert.equal(festivalPill.hidden, false);
  assert.ok(festivalPill.textContent.startsWith('Festival ·'));
  assert.equal(festBtn.disabled, true);

  // Verify Faith & Heritage controls work directly without switching tabs
  const faithSection = domainSections.get('faith');
  const devotionAmount = findOne(faithSection, (el) => el.classList?.contains('devotion-amount'));
  assert.equal(devotionAmount.textContent, 'Devotion: 250');
  const consecrateBtn = findOne(faithSection, (el) => el.classList?.contains('consecrate-btn'));
  consecrateBtn.disabled = false;
  consecrateBtn.click();
  assert.equal(calls.consecrate, 1);

  const solarChantCard = findOne(
    faithSection,
    (el) =>
      el.classList?.contains('doctrine-card') &&
      Boolean(findOne(el, (c) => c.classList?.contains('btn-title') && c.textContent === 'Solar Chant')),
  );
  assert.ok(solarChantCard);
  findOne(solarChantCard, (el) => el.classList?.contains('building-btn')).click();
  assert.deepEqual(calls.doctrines, ['solarChant']);

  const chapelCard = findOne(
    faithSection,
    (el) =>
      el.classList?.contains('building-card') &&
      Boolean(findOne(el, (c) => c.classList?.contains('btn-title') && c.textContent === 'Chapel')),
  );
  assert.ok(chapelCard);

  // Clicking a quick-nav button expands a collapsed target section and calls scrollIntoView
  const researchSec = findOne(root, (el) => el.dataset?.sectionId === 'research');
  const researchToggle = findOne(researchSec, (el) => el.classList?.contains('collapse-toggle'));
  const researchBody = findOne(researchSec, (el) => el.classList?.contains('collapsible-body'));
  researchToggle.click();
  assert.equal(researchBody.hidden, true);

  const scrollIntoViewCalls = [];
  domainSections.get('research').scrollIntoView = (opts) => scrollIntoViewCalls.push(opts);
  navBtns.get('research').click();
  assert.equal(researchBody.hidden, false);
  assert.deepEqual(scrollIntoViewCalls, [{ behavior: 'smooth', block: 'start' }]);

  // Selecting via mobile quick-nav dropdown also expands a collapsed target section, calls scrollIntoView, and resets value
  researchToggle.click();
  assert.equal(researchBody.hidden, true);
  scrollIntoViewCalls.length = 0;
  quickNavSelect.value = 'research';
  for (const fn of quickNavSelect.listeners.get('change') ?? []) {
    fn({ target: quickNavSelect });
  }
  assert.equal(researchBody.hidden, false);
  assert.deepEqual(scrollIntoViewCalls, [{ behavior: 'smooth', block: 'start' }]);
  assert.equal(quickNavSelect.value, '');

  // Mobile media query swaps desktop pill links for dropdown without horizontal scrolling
  const mainCss = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  const mobileBlock = mainCss.slice(mainCss.indexOf('@media (max-width: 720px)'));
  assert.match(mobileBlock, /\.quick-nav-links\s*\{\s*display:\s*none;/);
  assert.match(mobileBlock, /\.quick-nav-select-wrap\s*\{\s*display:\s*flex;/);

  // Clicking Back to Top calls window.scrollTo
  backToTopBtn.click();
  assert.deepEqual(scrollToCalls, [{ top: 0, behavior: 'smooth' }]);
});

test('Wave 2 Trade & Maritime UI renders Harbors, Trade Ships, Polities, Embassies, bulk trade, and tech discount cleanly', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const calls = {
    discovered: [],
    autoPolity: [],
    embassies: [],
    autoEmbassy: [],
    trades: [],
    autoTrade: [],
  };
  const ui = mountUI(root, {
    onDiscoverPolity: (id) => calls.discovered.push(id),
    onToggleAutoPolity: (id, enabled) => calls.autoPolity.push({ id, enabled }),
    onBuildEmbassy: (id) => calls.embassies.push(id),
    onToggleAutoEmbassy: (id, enabled) => calls.autoEmbassy.push({ id, enabled }),
    onTradePolity: (id, count) => calls.trades.push({ id, count }),
    onToggleAutoTrade: (id, enabled) => calls.autoTrade.push({ id, enabled }),
  });

  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 't1',
      nextNumber: 2,
      timelines: [{ id: 't1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  renderNow();
  const tradeNavBtn = findOne(root, (el) => el.id === 'quick-nav-trade');
  const tradeSection = findOne(root, (el) => el.id === 'section-trade');
  assert.ok(tradeNavBtn && tradeSection);
  assert.equal(tradeSection.hidden, true);
  assert.equal(tradeNavBtn.hidden, true);

  // Unlock Tradepost + Navigation + Harbor + Scholar-Republic
  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.construction = true;
  state.technologies.engineering = true;
  state.technologies.writing = true;
  state.technologies.currency = true;
  state.technologies.philosophy = true;
  state.technologies.civilService = true;
  state.technologies.navigation = true;
  state.buildings.barn = 4;
  state.buildings.academy = 2;
  state.buildings.tradepost = 1;
  state.buildings.harbor = 1;
  state.buildings.tradeShip = 2;
  state.resources.food = 2000;
  state.resources.wood = 800;
  state.resources.minerals = 800;
  state.resources.gold = 100;
  state.resources.culture = 500;
  state.resources.science = 2000;
  state.resources.manuscript = 20;
  state.diplomacy.polities.scholarRepublic = { discovered: true, embassies: 2, trades: 4 };
  renderNow();

  assert.equal(tradeSection.hidden, false);
  assert.equal(tradeNavBtn.hidden, false);
  const fleetStats = findOne(tradeSection, (el) => el.classList?.contains('maritime-fleet-stats'));
  assert.equal(fleetStats.textContent, 'Ships: 2 / 3 · Trade bonus: +10%');
  const discountPill = findOne(tradeSection, (el) => el.classList?.contains('maritime-discount-pill'));
  assert.equal(discountPill.hidden, false);
  assert.equal(discountPill.textContent, '-4% Tech Science');

  // Discover Riverland Agrarians via Send Envoy button
  const riverlandCard = findAll(tradeSection, (el) => el.classList?.contains('polity-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('polity-name') && el.textContent === 'Riverland Agrarians'),
  );
  assert.ok(riverlandCard);
  findOne(riverlandCard, (el) => el.classList?.contains('polity-discover-btn')).click();
  assert.deepEqual(calls.discovered, ['riverlandAgrarians']);

  // Select x5 Trade quantity and click Scholar-Republic Trade + Build Embassy
  const qty5Btn = findAll(tradeSection, (el) => el.classList?.contains('qty-btn')).find(
    (btn) => btn.textContent === '5',
  );
  qty5Btn.click();
  const scholarCard = findAll(tradeSection, (el) => el.classList?.contains('polity-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('polity-name') && el.textContent === 'Scholar-Republic'),
  );
  findOne(scholarCard, (el) => el.classList?.contains('polity-trade-btn')).click();
  findOne(scholarCard, (el) => el.classList?.contains('polity-embassy-btn')).click();
  assert.deepEqual(calls.trades, [{ id: 'scholarRepublic', count: 5 }]);
  assert.deepEqual(calls.embassies, ['scholarRepublic']);
});

test('Wave 3 Industrial Facilities, Power Grid summary, clock power pill, brownout cards, and Geologist tooltips render cleanly', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const calls = { buys: [], toggles: [] };
  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const ui = mountUI(root, {
    onBuyBuilding: (id) => calls.buys.push(id),
    onSetBuildingActive: (id, delta) => calls.toggles.push({ id, delta }),
  });

  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  renderNow();
  const powerPill = findOne(root, (el) => el.classList?.contains('power-grid-pill'));
  const powerSummary = findOne(root, (el) => el.classList?.contains('power-grid-summary'));
  const industrySection = findOne(root, (el) => el.id === 'section-industry');
  assert.ok(powerPill && powerSummary && industrySection);
  assert.equal(powerPill.hidden, true);
  assert.equal(powerSummary.hidden, true);

  // Unlock Wave 3 facilities and trigger a Power Grid brownout (Factory -2 W, Steamworks 0 active)
  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.construction = true;
  state.technologies.engineering = true;
  state.technologies.machinery = true;
  state.technologies.writing = true;
  state.technologies.currency = true;
  state.technologies.philosophy = true;
  state.technologies.civilService = true;
  state.technologies.navigation = true;
  state.technologies.cartography = true;
  state.technologies.chemistry = true;
  state.technologies.electricity = true;
  state.technologies.metallurgy = true;
  state.technologies.industrialization = true;
  state.buildings.hut = 2;
  state.buildings.workshop = 1;
  state.buildings.tradepost = 1;
  state.buildings.quarry = 1;
  state.buildings.oilWell = 1;
  state.buildings.steamworks = 2;
  state.buildings.factory = 1;
  state.activeBuildings.steamworks = 0;

  renderNow();

  assert.equal(powerSummary.hidden, false);
  assert.equal(powerSummary.classList.contains('is-brownout'), true);
  assert.equal(powerPill.hidden, false);
  assert.equal(powerPill.classList.contains('is-brownout'), true);
  assert.equal(powerPill.textContent, '−2 W (25%)');
  assert.equal(
    findOne(powerPill, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'ui:brownout',
  );

  const factoryCard = findAll(industrySection, (el) => el.classList?.contains('building-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Factory'),
  );
  const steamworksCard = findAll(industrySection, (el) => el.classList?.contains('building-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Steamworks'),
  );
  const geoCard = findAll(root, (el) => el.classList?.contains('job-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Geologist'),
  );
  assert.ok(factoryCard && steamworksCard && geoCard);
  assert.equal(factoryCard.classList.contains('is-brownout'), true);
  assert.match(factoryCard.dataset.tooltipEffect, /Brownout \(25% eff\.\)/);
  assert.match(geoCard.dataset.tooltipEffect, /\+0\.15 Coal\/s/);

  // Activate 2 Steamworks (+4 W supply vs 2 W demand -> +2 W healthy grid)
  state.activeBuildings.steamworks = 2;
  renderNow();
  assert.equal(powerSummary.classList.contains('is-brownout'), false);
  assert.equal(powerPill.classList.contains('is-brownout'), false);
  assert.equal(powerPill.textContent, '+2 W');
  assert.equal(
    findOne(powerPill, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'ui:power',
  );
  assert.equal(factoryCard.classList.contains('is-brownout'), false);
  assert.match(steamworksCard.dataset.tooltipEffect, /Active \(2\/2\):.*\+4 W Power/);
});

test('Wave 4 Era VII, Observatory, Vault, Accelerator, Nuclear Reactor, Engineer, Sky Survey, and Power Grid tooltip render cleanly', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const ui = mountUI(root, {});

  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.construction = true;
  state.technologies.engineering = true;
  state.technologies.machinery = true;
  state.technologies.writing = true;
  state.technologies.currency = true;
  state.technologies.philosophy = true;
  state.technologies.theology = true;
  state.technologies.civilService = true;
  state.technologies.navigation = true;
  state.technologies.cartography = true;
  state.technologies.chemistry = true;
  state.technologies.electricity = true;
  state.technologies.metallurgy = true;
  state.technologies.industrialization = true;
  state.technologies.combustion = true;
  state.technologies.astronomy = true;
  state.technologies.acoustics = true;
  state.technologies.physics = true;
  state.technologies.nuclearFission = true;
  state.technologies.particlePhysics = true;
  state.technologies.robotics = true;
  state.buildings.hut = 3; // 6 settlers
  state.buildings.workshop = 1;
  state.buildings.calciner = 1;
  state.buildings.observatory = 1;
  state.buildings.vault = 1;
  state.buildings.accelerator = 1;
  state.buildings.reactor = 1;
  state.activeBuildings.accelerator = 1;
  state.activeBuildings.reactor = 1;
  state.jobs.engineer = 2;
  state.resources.uranium = 30;
  state.resources.starchart = 15;

  renderNow();

  const eraBadge = findOne(root, (el) => el.classList?.contains('era-badge'));
  assert.equal(eraBadge.textContent, 'Era VII · Atomic Age');

  const powerSummary = findOne(root, (el) => el.classList?.contains('power-grid-summary'));
  assert.match(powerSummary.dataset.tooltip, /Nuclear Reactors/);
  assert.match(powerSummary.dataset.tooltip, /Accelerators/);

  const powerPill = findOne(root, (el) => el.classList?.contains('power-grid-pill'));
  assert.equal(powerPill.hidden, false);
  assert.equal(powerPill.textContent, '+10 W');
  assert.equal(
    findOne(powerPill, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'ui:power',
  );

  const engineerCard = findAll(root, (el) => el.classList?.contains('job-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Engineer'),
  );
  assert.ok(engineerCard);
  assert.match(engineerCard.dataset.tooltipEffect, /\+4% Craft output each/);
  assert.match(engineerCard.dataset.tooltipEffect, /Total:.*\+8% Craft output/);

  const skySurveyCard = findAll(root, (el) => el.classList?.contains('expedition-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Sky Survey'),
  );
  assert.ok(skySurveyCard);
  assert.equal(skySurveyCard.classList.contains('is-locked'), false);

  const observatoryCard = findAll(root, (el) => el.classList?.contains('building-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Observatory'),
  );
  const reactorCard = findAll(root, (el) => el.classList?.contains('building-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Nuclear Reactor'),
  );
  assert.ok(observatoryCard && reactorCard);
  assert.match(reactorCard.dataset.tooltipEffect, /\+12 W Power/);
});

test('Wave 5 Space domain view, Space Missions, Era VIII, Spaceport discount, Cryo Storage pill, zone cards, and offline banner render cleanly', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const launchedMissions = [];
  const autoMissionToggles = [];
  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const ui = mountUI(root, {
    onLaunchSpaceMission: (missionId) => launchedMissions.push(missionId),
    onToggleAutoSpaceMission: (missionId, enabled) =>
      autoMissionToggles.push([missionId, enabled]),
  });

  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  // 1. Before unlocking Rocketry: Space section and quick-nav pill are hidden with Hide locked/max ON
  renderNow();
  const spaceDomain = findOne(root, (el) => el.id === 'section-space');
  const spaceNavBtn = findOne(
    root,
    (el) => el.classList?.contains('quick-nav-btn') && el.dataset?.navTarget === 'space',
  );
  assert.ok(spaceDomain && spaceNavBtn);
  assert.equal(spaceDomain.hidden, true);
  assert.equal(spaceNavBtn.hidden, true);

  // 2. Unlock Physics + Nuclear Fission + Particle Physics -> Rocketry becomes unlockable -> Space unlocks
  state.technologies.agriculture = true;
  state.technologies.mining = true;
  state.technologies.metalWorking = true;
  state.technologies.mathematics = true;
  state.technologies.construction = true;
  state.technologies.engineering = true;
  state.technologies.machinery = true;
  state.technologies.writing = true;
  state.technologies.currency = true;
  state.technologies.philosophy = true;
  state.technologies.theology = true;
  state.technologies.civilService = true;
  state.technologies.navigation = true;
  state.technologies.cartography = true;
  state.technologies.chemistry = true;
  state.technologies.electricity = true;
  state.technologies.metallurgy = true;
  state.technologies.industrialization = true;
  state.technologies.combustion = true;
  state.technologies.astronomy = true;
  state.technologies.acoustics = true;
  state.technologies.physics = true;
  state.technologies.nuclearFission = true;
  state.technologies.particlePhysics = true;
  state.technologies.robotics = true;
  state.technologies.rocketry = true;
  state.buildings.workshop = 1;
  state.buildings.observatory = 1;
  state.buildings.factory = 1;
  state.buildings.reactor = 2;
  state.activeBuildings.reactor = 2;
  state.buildings.spaceport = 2;
  state.resources.alloy = 200;
  state.resources.kerosene = 200;
  state.resources.starchart = 200;

  renderNow();
  assert.equal(spaceDomain.hidden, false);
  assert.equal(spaceNavBtn.hidden, false);

  const spaceStats = findOne(spaceDomain, (el) => el.classList?.contains('space-stats'));
  assert.equal(spaceStats.textContent, 'Missions: 0 / 4 · Launch discount: −10%');

  const eraBadge = findOne(root, (el) => el.classList?.contains('era-badge'));
  assert.equal(eraBadge.textContent, 'Era VII · Atomic Age');

  // 3. Spaceport discount updates Orbital Survey tooltip cost & click dispatches LAUNCH_SPACE_MISSION
  const lowOrbitCard = findAll(spaceDomain, (el) => el.classList?.contains('space-mission-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Orbital Survey'),
  );
  assert.ok(lowOrbitCard);
  // Base cost 20 Kerosene, 100 Star Chart -> 10% Spaceport discount: 18 Kerosene, 90 Star Chart
  assert.match(lowOrbitCard.dataset.tooltipCost, /18 Kerosene/);
  assert.match(lowOrbitCard.dataset.tooltipCost, /90 Star Chart/);

  const lowOrbitBtn = findOne(lowOrbitCard, (el) => el.classList?.contains('action-btn'));
  for (const fn of lowOrbitBtn.listeners.get('click') ?? []) {
    fn();
  }
  assert.deepEqual(launchedMissions, ['lowOrbitMission']);

  const lowOrbitAutoCheckbox = findOne(lowOrbitCard, (el) => el.getAttribute?.('aria-label') === 'Auto-launch Orbital Survey');
  lowOrbitAutoCheckbox.checked = true;
  for (const fn of lowOrbitAutoCheckbox.listeners.get('change') ?? []) {
    fn();
  }
  assert.deepEqual(autoMissionToggles, [['lowOrbitMission', true]]);

  // 4. Complete all 4 missions and verify Era VIII, Cryo Storage pill, all 5 zone sections, and toggleable space converters
  state.technologies.orbitalEngineering = true;
  state.technologies.deepSpacePropulsion = true;
  state.technologies.exoticPhysics = true;
  state.space.missions.lowOrbitMission = true;
  state.space.missions.lunarMission = true;
  state.space.missions.redPlanetMission = true;
  state.space.missions.outerGiantsMission = true;
  state.buildings.satellite = 1;
  state.buildings.lunarOutpost = 1;
  state.buildings.cryoStorage = 2;
  state.buildings.beltHarvester = 1;
  state.buildings.orbitalRefinery = 2;
  state.activeBuildings.orbitalRefinery = 1;
  state.buildings.solarArray = 1;
  state.buildings.antimatterContainment = 1;
  state.activeBuildings.antimatterContainment = 1;
  renderNow();

  assert.equal(eraBadge.textContent, 'Era VIII · Spacefaring Age');
  assert.equal(spaceStats.textContent, 'Missions: 4 / 4 · Launch discount: −10%');

  const cryoPill = findOne(spaceDomain, (el) => el.classList?.contains('space-storage-pill'));
  assert.equal(cryoPill.hidden, false);
  assert.equal(cryoPill.textContent, 'Cryo storage: +10%');

  for (const zoneSectionId of ['spaceGround', 'spaceLowOrbit', 'spaceLunar', 'spaceRedPlanet', 'spaceDeepSpace']) {
    const sec = findOne(spaceDomain, (el) => el.dataset?.sectionId === zoneSectionId);
    assert.ok(sec, `Expected zone section ${zoneSectionId}`);
    assert.equal(sec.hidden, false);
  }

  const orbRefineryCard = findAll(spaceDomain, (el) => el.classList?.contains('building-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Orbital Refinery'),
  );
  const amCard = findAll(spaceDomain, (el) => el.classList?.contains('building-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Antimatter Containment'),
  );
  assert.ok(orbRefineryCard && amCard);
  const orbActiveRow = findOne(orbRefineryCard, (el) => el.classList?.contains('building-active-row'));
  const amActiveRow = findOne(amCard, (el) => el.classList?.contains('building-active-row'));
  assert.ok(orbActiveRow && orbActiveRow.hidden === false);
  assert.ok(amActiveRow && amActiveRow.hidden === false);
  assert.ok(findOne(orbRefineryCard, (el) => el.classList?.contains('building-active-btn')));
  assert.ok(findOne(amCard, (el) => el.classList?.contains('building-active-btn')));

  // 5. Offline banner renders spaceMissions completion chips
  ui.showOfflineSummary({
    elapsedSeconds: 120,
    activeTimelineId: 'timeline-1',
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        speed: 100,
        simulatedSeconds: 12000,
        resourceDeltas: {},
        buildings: {},
        technologies: [],
        spaceMissions: ['lowOrbitMission', 'lunarMission'],
        upgrades: [],
        jobs: {},
        recipes: {},
        expeditions: {},
        doctrines: [],
        polities: [],
        embassies: {},
        trades: {},
        festivals: 0,
        consecrations: 0,
        devotionGained: 0,
      },
    ],
  });
  const offlineChips = findAll(root, (el) => el.classList?.contains('offline-chip'));
  assert.ok(offlineChips.some((chip) => chip.textContent === 'Completed Orbital Survey'));
  assert.ok(offlineChips.some((chip) => chip.textContent === 'Completed Lunar Landing'));
});

test('Wave 6 Legacy view renders reset preview, two-click confirmations, perks, challenges, cosmetics, and Ironman/Autarky indicators', (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const calls = {
    reset: 0,
    perks: [],
    startChallenge: [],
    completeChallenge: 0,
    abandonChallenge: 0,
    cosmetics: [],
  };

  const ui = mountUI(root, {
    initialHideLockedOrMaxByTimeline: { 'timeline-1': false },
    onResetTimeline: () => { calls.reset += 1; },
    onBuyEpochPerk: (perkId) => calls.perks.push(perkId),
    onStartChallenge: (challengeId) => calls.startChallenge.push(challengeId),
    onCompleteChallenge: () => { calls.completeChallenge += 1; },
    onAbandonChallenge: () => { calls.abandonChallenge += 1; },
    onSelectCosmetic: (kind, id) => calls.cosmetics.push({ kind, id }),
  });

  const state = createInitialState();
  state.buildings.hut = 6; // 12 pop -> +7 pop legacy
  state.technologies.agriculture = true;
  state.technologies.construction = true;
  state.technologies.engineering = true; // Era IV -> +10 era legacy + 1 tech = 18 total
  state.meta.legacy = 15;
  state.meta.totalLegacyEarned = 15;
  state.meta.resets = 1;
  state.meta.cosmetics.crestId = 'epochWanderer';
  state.meta.cosmetics.themeId = 'astral';

  const autoplay = createDefaultAutoplay(true);
  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 10 }],
    });

  renderNow();

  const shell = findOne(root, (el) => el.classList?.contains('app-shell'));
  assert.equal(shell.dataset.chronicleTheme, 'astral');
  const crestBadge = findOne(root, (el) => el.classList?.contains('crest-badge'));
  assert.equal(crestBadge.hidden, false);
  assert.equal(crestBadge.textContent, 'Epoch Wanderer');
  assert.equal(
    findOne(crestBadge, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'crest:epochWanderer',
  );

  const legacyDomain = findOne(root, (el) => el.dataset?.domainId === 'legacy');
  assert.ok(legacyDomain);

  // Two-click confirmation on Reset Timeline
  const resetBtn = findOne(legacyDomain, (el) => el.classList?.contains('legacy-reset-btn'));
  assert.equal(resetBtn.disabled, false);
  assert.equal(resetBtn.textContent, 'Reset Timeline (+18 Legacy)');
  resetBtn.click();
  assert.equal(calls.reset, 0);
  assert.equal(resetBtn.classList.contains('is-confirming'), true);
  resetBtn.click();
  assert.equal(calls.reset, 1);

  // Buy unlocked Epoch Perk (headStartSupplies costs 10 <= 15)
  const perkBtns = findAll(legacyDomain, (el) => el.classList?.contains('perk-btn'));
  assert.equal(perkBtns.length, 8);
  perkBtns[0].click();
  assert.deepEqual(calls.perks, ['headStartSupplies']);

  // Select unlocked theme
  const themeBtns = findAll(legacyDomain, (el) => el.classList?.contains('cosmetic-btn'));
  const obsidianBtn = themeBtns.find((b) => b.textContent === 'Obsidian Amber');
  assert.ok(obsidianBtn && !obsidianBtn.disabled);
  obsidianBtn.click();
  assert.deepEqual(calls.cosmetics, [{ kind: 'theme', id: 'obsidian' }]);

  // Two-click confirmation on Start Challenge (Ironman)
  const startBtns = findAll(legacyDomain, (el) => el.classList?.contains('challenge-start-btn'));
  assert.equal(startBtns.length, 4);
  const ironmanBtn = startBtns[3];
  ironmanBtn.click();
  assert.deepEqual(calls.startChallenge, []);
  ironmanBtn.click();
  assert.deepEqual(calls.startChallenge, ['ironman']);

  // Render while Ironman active & goal met -> Auto all disabled, challenge pill visible, Claim Victory ready
  state.meta.activeChallenge = 'ironman';
  state.technologies.philosophy = true;
  renderNow();

  const allAutoCheckbox = findOne(root, (el) => el.getAttribute?.('aria-label') === 'Auto all');
  assert.equal(allAutoCheckbox.disabled, true);
  const challengePill = findOne(root, (el) => el.classList?.contains('challenge-pill'));
  assert.equal(challengePill.hidden, false);
  assert.equal(challengePill.textContent, 'Ironman · Goal Met');

  const completeBtn = findOne(legacyDomain, (el) => el.classList?.contains('challenge-complete-btn'));
  assert.equal(completeBtn.disabled, false);
  completeBtn.click();
  assert.equal(calls.completeChallenge, 1);

  // Render while Autarky active -> Autarky banner shown in Trade view
  state.meta.activeChallenge = 'autarky';
  renderNow();
  const autarkyBanner = findOne(root, (el) => el.classList?.contains('challenge-disabled-banner'));
  assert.equal(autarkyBanner.hidden, false);
});

test('Wave 7 Chronology view, Era IX, Epoch Leaps, Legacy carry-over preview, Chrono-Keeper crest, and Deep-Time Violet theme render cleanly', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const leaps = [];
  const ui = mountUI(root, {
    onTriggerEpochLeap(leapId) {
      leaps.push(leapId);
    },
  });

  const state = createInitialState();
  state.tick = 1000;
  state.technologies.agriculture = true;
  state.technologies.rocketry = true;
  state.technologies.orbitalEngineering = true;
  state.technologies.deepSpacePropulsion = true;
  state.technologies.exoticPhysics = true;
  state.technologies.chronology = true;
  state.technologies.temporalAnchoring = true;
  state.technologies.deepTimeEngineering = true;
  state.space.missions.lowOrbitMission = true;
  state.space.missions.lunarMission = true;
  state.space.missions.redPlanetMission = true;
  state.space.missions.outerGiantsMission = true;
  state.buildings.hut = 6;
  state.buildings.deepSpaceBeacon = 1;
  state.buildings.chronoForge = 1;
  state.buildings.chronoAnchor = 2;
  state.buildings.deepTimeArchive = 1;
  state.buildings.chronicleVault = 1;
  state.activeBuildings.chronoForge = 1;
  state.resources.chronoCell = 80;
  state.resources.food = 500;
  state.resources.alloy = 100;
  state.chronology.leapsPerformed = 1;
  state.meta.stats.highestEraId = 'era9';
  state.meta.stats.totalEpochLeaps = 2;
  state.meta.cosmetics.crestId = 'chronoKeeper';
  state.meta.cosmetics.themeId = 'chronos';

  const autoplay = createDefaultAutoplay(true);
  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 10 }],
    });

  renderNow();

  const shell = findOne(root, (el) => el.classList?.contains('app-shell'));
  assert.equal(shell.dataset.chronicleTheme, 'chronos');
  const eraBadge = findOne(root, (el) => el.classList?.contains('era-badge'));
  assert.equal(eraBadge.textContent, 'Era IX · Chronology Age');
  const crestBadge = findOne(root, (el) => el.classList?.contains('crest-badge'));
  assert.equal(crestBadge.hidden, false);
  assert.equal(crestBadge.textContent, 'Chrono-Keeper');
  assert.equal(
    findOne(crestBadge, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'crest:chronoKeeper',
  );

  const chronoDomain = findOne(root, (el) => el.dataset?.domainId === 'chronology');
  assert.ok(chronoDomain);
  assert.equal(chronoDomain.hidden, false);

  const carryPill = findOne(chronoDomain, (el) => el.classList?.contains('chrono-carryover-pill'));
  assert.match(carryPill.textContent, /Reset carry-over:/);
  const archivePill = findOne(chronoDomain, (el) => el.classList?.contains('chrono-archive-pill'));
  assert.equal(archivePill.textContent, 'Archive Depth: 2');

  const leapBtns = findAll(chronoDomain, (el) => el.classList?.contains('epoch-leap-btn'));
  assert.equal(leapBtns.length, 3);
  assert.equal(leapBtns[0].disabled, false); // seasonLeap cost ceil(5*1.15) = 6 <= 80
  leapBtns[0].click();
  assert.deepEqual(leaps, ['seasonLeap']);

  // Cooldown state disables leap buttons and updates cooldown pill
  state.chronology.leapCooldownUntilTick = 1250;
  renderNow();
  const cooldownPill = findOne(chronoDomain, (el) => el.classList?.contains('epoch-leap-cooldown'));
  assert.equal(cooldownPill.classList.contains('is-cooling'), true);
  assert.match(cooldownPill.textContent, /Cooldown:/);
  assert.equal(leapBtns[0].disabled, true);

  // Legacy view displays Chrono-Anchor carry-over preview & Epoch Leaps lifetime pill
  const legacyDomain = findOne(root, (el) => el.dataset?.domainId === 'legacy');
  const carryNote = findOne(legacyDomain, (el) => el.classList?.contains('legacy-carryover-note'));
  assert.equal(carryNote.hidden, false);
  assert.match(carryNote.textContent, /Chrono-Anchor carry-over:/);
});

test('Save Backup panel, desktop keyboard shortcuts, Ironman toggle lock, Chronology speed-adjusted cooldown, and offline milestone chips work cleanly', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  const docListeners = new Map();
  const dispatchDocKey = (key, extra = {}) => {
    const ev = {
      key,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: { tagName: 'BODY', isContentEditable: false },
      preventDefault() {},
      stopPropagation() {},
      ...extra,
    };
    for (const fn of docListeners.get('keydown') ?? []) {
      fn(ev);
    }
  };
  documentStub.addEventListener = (type, fn) => {
    const list = docListeners.get(type) ?? [];
    list.push(fn);
    docListeners.set(type, list);
  };

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const speeds = [];
  const allAutos = [];
  const hideToggles = [];
  const compactToggles = [];
  const importedPayloads = [];

  const ui = mountUI(root, {
    onSetTimelineSpeed(speed) {
      speeds.push(speed);
    },
    onToggleAllAuto(enabled) {
      allAutos.push(enabled);
    },
    onToggleHideLockedOrMax(id, enabled) {
      hideToggles.push([id, enabled]);
    },
    onToggleCompactMode(enabled) {
      compactToggles.push(enabled);
    },
    onExportWorkspace() {
      return '{"app":"chronociv","formatVersion":1}';
    },
    onImportWorkspace(raw) {
      importedPayloads.push(raw);
      return raw.includes('chronociv')
        ? { ok: true, timelineCount: 2 }
        : { ok: false, error: 'Bad save' };
    },
  });

  const state = createInitialState();
  state.technologies.temporalAnchoring = true;
  const autoplay = createDefaultAutoplay(false);

  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 10 }],
    });

  renderNow();

  // 1. Chronology leap card shows speed-adjusted real-time cooldown (300 ticks / (5 * 10x) = 6s)
  const chronoDomain = findOne(root, (el) => el.dataset?.domainId === 'chronology');
  const firstLeapMeta = findOne(chronoDomain, (el) => el.classList?.contains('epoch-leap-meta'));
  assert.match(firstLeapMeta.textContent, /Cooldown 6s/);

  // 2. Save Backup & Import panel open, export population, two-click import, Escape close
  const saveToggleBtn = findOne(root, (el) => el.classList?.contains('save-toggle-btn'));
  const savePanel = findOne(root, (el) => el.classList?.contains('save-panel'));
  const saveTextarea = findOne(root, (el) => el.classList?.contains('save-json-input'));
  const saveImportBtn = findOne(root, (el) => el.classList?.contains('save-import-btn'));
  const saveStatusEl = findOne(root, (el) => el.classList?.contains('save-panel-status'));

  assert.equal(savePanel.hidden, true);
  saveToggleBtn.click();
  assert.equal(savePanel.hidden, false);
  assert.equal(saveTextarea.value, '{"app":"chronociv","formatVersion":1}');

  saveImportBtn.click();
  assert.equal(saveImportBtn.textContent, 'Confirm Replace');
  assert.equal(importedPayloads.length, 0);

  saveImportBtn.click();
  assert.equal(importedPayloads.length, 1);
  assert.match(saveStatusEl.textContent, /Imported 2 timelines/);

  // 3. Keyboard shortcuts: Escape closes save panel; 1-5/a/h/c work outside inputs and ignore inside TEXTAREA
  dispatchDocKey('Escape');
  assert.equal(savePanel.hidden, true);

  dispatchDocKey('a', { target: { tagName: 'TEXTAREA', isContentEditable: false } });
  assert.equal(allAutos.length, 0);

  dispatchDocKey('5');
  dispatchDocKey('a');
  dispatchDocKey('h');
  dispatchDocKey('c');
  assert.deepEqual(speeds, [100]);
  assert.deepEqual(allAutos, [true]);
  assert.deepEqual(hideToggles, [['timeline-1', false]]);
  assert.deepEqual(compactToggles, [true]);

  // 4. Ironman disables per-item domain auto-buy toggles and adds .is-ironman on shell
  state.meta.activeChallenge = 'ironman';
  renderNow();
  const shell = findOne(root, (el) => el.classList?.contains('app-shell'));
  assert.equal(shell.classList.contains('is-ironman'), true);
  const domainStack = findOne(root, (el) => el.classList?.contains('domain-stack'));
  const perItemCheckboxes = findAll(domainStack, (el) => el.classList?.contains('auto-buy-checkbox'));
  assert.ok(perItemCheckboxes.length > 0);
  assert.ok(perItemCheckboxes.every((cb) => cb.disabled === true));

  // Shortcut 'a' must not fire while Ironman disables Auto all
  dispatchDocKey('a');
  assert.equal(allAutos.length, 1);

  state.meta.activeChallenge = null;
  renderNow();
  assert.equal(shell.classList.contains('is-ironman'), false);
  assert.ok(perItemCheckboxes.every((cb) => cb.disabled === false));

  // 5. Offline Banner renders Era advancement & newly unlocked Achievement milestone chips
  ui.showOfflineSummary({
    elapsedMs: 60_000,
    elapsedSeconds: 60,
    activeTimelineId: 'timeline-1',
    timelines: [
      {
        id: 'timeline-1',
        name: 'Timeline 1',
        speed: 100,
        simulatedSeconds: 6000,
        resourceDeltas: { food: 120 },
        eraBefore: { id: 'era1', label: 'Era I · Dawn Camp', name: 'Dawn Camp' },
        eraAfter: { id: 'era2', label: 'Era II · Settled Craft', name: 'Settled Craft' },
        achievementsUnlocked: ['firstSettlement'],
      },
    ],
  });
  const milestoneChips = findAll(root, (el) => el.classList?.contains('offline-chip') && el.classList?.contains('is-milestone'));
  assert.equal(milestoneChips.length, 2);
  assert.equal(milestoneChips[0].textContent, 'Era I → Era II · Settled Craft');
  assert.equal(milestoneChips[1].textContent, 'Achievement: Growing Community');

  // 6. mountUI handles non-Array HTMLCollection-like children (no .find method) cleanly
  const prevCreateElement = documentStub.createElement.bind(documentStub);
  documentStub.createElement = (tag) => {
    const el = prevCreateElement(tag);
    const backing = el.children;
    Object.defineProperty(el, 'children', {
      get() {
        return {
          length: backing.length,
          [Symbol.iterator]: () => backing[Symbol.iterator](),
          push: (...args) => backing.push(...args),
          splice: (...args) => backing.splice(...args),
          indexOf: (...args) => backing.indexOf(...args),
        };
      },
      set(next) {
        backing.length = 0;
        backing.push(...next);
      },
    });
    return el;
  };
  const rootHtmlCollection = prevCreateElement('div');
  const ui2 = mountUI(rootHtmlCollection, {});
  assert.doesNotThrow(() =>
    ui2.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    }),
  );
});

test('new game defaults keep Resources & Settlement open, collapse Legacy & Activity Log, and filter locked Legacy items under Hide locked/max', async (t) => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const { root, documentStub, windowStub } = createDomStub();

  globalThis.document = documentStub;
  globalThis.window = windowStub;
  t.after(() => {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  });

  const ui = mountUI(root, {});
  const state = createInitialState();
  const autoplay = createDefaultAutoplay();
  const renderNow = () =>
    ui.update({
      version: 1,
      activeTimelineId: 'timeline-1',
      nextNumber: 2,
      timelines: [{ id: 'timeline-1', name: 'Timeline 1', state, autoplay, speed: 1 }],
    });

  renderNow();

  const getSection = (id) => {
    const sectionRoot = findOne(root, (el) => el.dataset?.sectionId === id);
    const body = findOne(sectionRoot, (el) => el.id === `section-body-${id}`);
    return { root: sectionRoot, body };
  };

  // Resources & Settlement are open and show only Food and Garden Plot
  assert.equal(getSection('resourcesPanel').body.hidden, false);
  assert.equal(getSection('resources').body.hidden, false);
  assert.equal(getSection('settlementPanel').body.hidden, false);
  assert.equal(getSection('structures').body.hidden, false);

  const visibleResources = findAll(root, (el) => el.classList?.contains('resource-card') && !el.hidden);
  assert.equal(visibleResources.length, 1);
  assert.equal(
    findOne(visibleResources[0], (el) => el.classList?.contains('resource-name')).textContent,
    'Food',
  );
  const visibleBuildings = findAll(root, (el) => el.classList?.contains('building-card') && !el.hidden);
  assert.equal(visibleBuildings.length, 1);
  assert.equal(
    findOne(visibleBuildings[0], (el) => el.classList?.contains('btn-title')).textContent,
    'Garden Plot',
  );

  // Legacy subsections and Activity Log start collapsed on a fresh timeline
  for (const id of DEFAULT_COLLAPSED_SECTION_IDS) {
    assert.equal(getSection(id).body.hidden, true, `${id} should start collapsed`);
  }

  // Under Hide locked/max ON at tick 0: epochPerks and cosmetics sections are hidden,
  // and achievementGrid + all locked achievement badges are hidden
  assert.equal(getSection('epochPerks').root.hidden, true);
  assert.equal(getSection('cosmetics').root.hidden, true);
  assert.equal(getSection('legacyReset').root.hidden, false);
  assert.equal(getSection('challenges').root.hidden, false);
  assert.equal(getSection('achievementsStats').root.hidden, false);

  const achievementGrid = findOne(root, (el) => el.classList?.contains('achievement-grid'));
  const achievementBadges = findAll(root, (el) => el.classList?.contains('achievement-badge'));
  const challengeCards = findAll(root, (el) => el.classList?.contains('challenge-card'));
  const cosmeticBtns = findAll(root, (el) => el.classList?.contains('cosmetic-btn'));
  assert.equal(achievementGrid.hidden, true);
  assert.ok(achievementBadges.every((b) => b.hidden === true));
  assert.ok(challengeCards.every((c) => c.hidden === false));

  // Toggling Hide locked/max OFF reveals all 8 perks, all 8+6 cosmetics, all 15 achievements
  const hideCheckbox = findOne(root, (el) =>
    el.getAttribute?.('aria-label') === 'Hide locked/max',
  );
  hideCheckbox.checked = false;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  assert.equal(getSection('epochPerks').root.hidden, false);
  assert.equal(getSection('cosmetics').root.hidden, false);
  assert.equal(achievementGrid.hidden, false);
  assert.ok(achievementBadges.every((b) => b.hidden === false));
  assert.ok(cosmeticBtns.every((b) => b.hidden === false));

  // Toggle Hide locked/max back ON, then earn Legacy, complete a challenge, and unlock an achievement
  hideCheckbox.checked = true;
  for (const fn of hideCheckbox.listeners.get('change') ?? []) {
    fn({ target: hideCheckbox });
  }
  state.meta.resets = 1;
  state.meta.legacy = 10;
  state.meta.totalLegacyEarned = 10;
  state.meta.completedChallenges.autarky = true;
  state.meta.achievements.firstSettlement = true;
  renderNow();

  // Epoch Perks reveals unlocked unowned perks; Cosmetics reveals unlocked crest + theme choices;
  // Completed challenge hides unless active; unlocked achievement reveals grid + that badge only
  assert.equal(getSection('epochPerks').root.hidden, false);
  const visiblePerks = findAll(root, (el) => el.classList?.contains('perk-card') && !el.hidden);
  assert.equal(visiblePerks.length, 5);
  assert.equal(getSection('cosmetics').root.hidden, false);
  const visibleCosmetics = cosmeticBtns.filter((b) => !b.hidden).map((b) => b.textContent);
  assert.ok(visibleCosmetics.includes('Epoch Wanderer'));
  assert.ok(visibleCosmetics.includes('Astral Azure'));

  // Verify Phase 1 SVG icons mount across key UI landmarks
  assert.equal(
    findOne(findOne(root, (el) => el.classList?.contains('era-badge')), (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'era:era1',
  );
  const foodCard = findAll(root, (el) => el.classList?.contains('resource-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('resource-name') && el.textContent === 'Food'),
  );
  assert.equal(
    findOne(foodCard, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'resource:food',
  );
  const woodcutterCard = findAll(root, (el) => el.classList?.contains('job-card')).find(
    (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === 'Woodcutter'),
  );
  assert.equal(
    findOne(woodcutterCard, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'job:woodcutter',
  );
  const navSettlement = findOne(
    root,
    (el) => el.classList?.contains('quick-nav-btn') && el.dataset?.navTarget === 'settlement',
  );
  assert.equal(
    findOne(navSettlement, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'nav:settlement',
  );

  const autarkyCard = challengeCards.find(
    (c) => findOne(c, (el) => el.classList?.contains('challenge-card-title'))?.textContent === 'Autarky',
  );
  assert.equal(autarkyCard.hidden, true);
  assert.equal(
    findOne(autarkyCard, (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'challenge:autarky',
  );
  assert.equal(
    findOne(achievementBadges[0], (el) => el.tagName === 'SVG')?.getAttribute('data-icon'),
    'ui:trophy',
  );

  // Verify Phase 1B building & semantic reused card icons
  const findCardByTitle = (cardClass, title) =>
    findAll(root, (el) => el.classList?.contains(cardClass)).find(
      (card) => findOne(card, (el) => el.classList?.contains('btn-title') && el.textContent === title),
    );
  const iconOf = (node) => findOne(node, (el) => el.tagName === 'SVG')?.getAttribute('data-icon');

  assert.equal(iconOf(findCardByTitle('building-card', 'Garden Plot')), 'building:gardenPlot');
  assert.equal(iconOf(findCardByTitle('building-card', 'Chrono-Forge')), 'building:chronoForge');
  assert.equal(iconOf(findCardByTitle('recipe-card', 'Wooden Beam')), 'resource:beam');
  assert.equal(iconOf(findCardByTitle('tech-card', 'Agriculture')), 'nav:research');
  assert.equal(iconOf(findCardByTitle('upgrade-card', 'Food Enrichment')), 'job:engineer');
  assert.equal(iconOf(findCardByTitle('expedition-card', 'Send Hunters')), 'job:hunter');
  assert.equal(iconOf(findCardByTitle('expedition-card', 'Sky Survey')), 'resource:starchart');
  assert.equal(iconOf(findCardByTitle('festival-card', 'Hold Festival')), 'ui:festival');
  assert.equal(iconOf(findCardByTitle('consecrate-card', 'Consecrate Faith')), 'resource:faith');
  assert.equal(iconOf(findCardByTitle('space-mission-card', 'Orbital Survey')), 'nav:space');
  assert.equal(iconOf(findCardByTitle('epoch-leap-card', 'Seasonal Leap')), 'ui:epochLeap');
  assert.equal(iconOf(findOne(root, (el) => el.classList?.contains('polity-card'))), 'nav:trade');
  assert.equal(iconOf(findCardByTitle('perk-card', 'Head-Start Supplies')), 'ui:legacy');
  assert.equal(iconOf(findCardByTitle('perk-card', 'Accelerated Tempo')), 'ui:speed');
  assert.equal(iconOf(findCardByTitle('perk-card', 'Chronicle Atelier')), 'crest:architectOfAges');
  assert.equal(achievementGrid.hidden, false);
  const visibleAchievements = achievementBadges.filter((b) => !b.hidden);
  assert.equal(visibleAchievements.length, 3);
  assert.ok(visibleAchievements.every((b) => b.classList.contains('is-unlocked')));

  // Verify CSS explicitly hides Legacy hidden elements even when display: flex / grid is set
  const css = await readFile(new URL('../src/styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.cosmetic-btn\[hidden\][^}]*display:\s*none\s*;/);
  assert.match(css, /\.achievement-grid\[hidden\][^}]*display:\s*none\s*;/);
  assert.match(css, /\.achievement-badge\[hidden\][^}]*display:\s*none\s*;/);
});
