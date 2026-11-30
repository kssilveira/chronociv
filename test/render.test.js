import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDefaultAutoplay, createInitialState } from '../src/engine/simulation.js';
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
      this.textContent = '';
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

    addEventListener() {}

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

  const ui = mountUI(root, {});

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
  const fullBadge = findOne(scienceCard, (el) => el.classList?.contains('status-full'));
  const deficitBadge = findOne(scienceCard, (el) => el.classList?.contains('status-deficit'));
  const progressFill = findOne(scienceCard, (el) => el.classList?.contains('progress-fill'));

  assert.equal(scienceCard.hidden, false);
  assert.equal(amountEl.textContent, '200.0 / 200');
  assert.equal(rateEl.textContent, '+0.44/s');
  assert.equal(rateEl.classList.contains('is-positive'), true);
  assert.equal(scienceCard.classList.contains('is-full'), true);
  assert.equal(fullBadge.hidden, false);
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
  assert.equal(fullBadge.hidden, true);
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
  assert.match(css, /\.resource-card\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
  assert.match(css, /\.building-max-progress-track\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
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

  const ui = mountUI(root, {});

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

  // Locked state
  assert.equal(barnCard.classList.contains('is-locked'), true);
  assert.equal(button.disabled, true);
  assert.equal(button.classList.contains('is-affordable'), false);
  assert.equal(countEl.textContent, '0');
  assert.equal(maxTrack.hidden, true);
  assert.equal(barnCard.dataset.tooltipStatus, 'Requires Agriculture');
  assert.equal(barnCard.dataset.tooltipMax, '');
  assert.equal(barnCard.dataset.tooltipEffect, '+2,500 Max Food · +200 Max Wood');

  // Switch to unlocked timeline
  ui.update({ version: 1, activeTimelineId: 'timeline-2', nextNumber: 3, timelines });

  assert.equal(barnCard.classList.contains('is-locked'), false);
  assert.equal(button.disabled, false);
  assert.equal(button.classList.contains('is-affordable'), true);
  assert.equal(countEl.textContent, '0 / 6');
  assert.equal(maxTrack.hidden, false);
  assert.equal(barnCard.dataset.tooltipStatus, 'Ready');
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
