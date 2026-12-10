import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDINGS,
  CHALLENGES,
  COSMETIC_CRESTS,
  ERAS,
  JOBS,
  RECIPES,
  RESOURCES,
  SEASONS,
  WEATHER_STATES,
} from '../src/engine/definitions.js';
import {
  ICON_IDS,
  ICONS,
  SVG_NS,
  createIconElement,
  createIconSlot,
  getIconMarkup,
  hasIcon,
  setIconSlot,
} from '../src/ui/icons.js';

function createSvgStubDoc() {
  class MiniList {
    #set = new Set();
    add(...tokens) {
      for (const token of tokens) {
        if (token) this.#set.add(token);
      }
    }
    contains(token) {
      return this.#set.has(token);
    }
    toString() {
      return [...this.#set].join(' ');
    }
  }

  class MiniElement {
    constructor(tagName, namespaceURI = null) {
      this.tagName = tagName;
      this.namespaceURI = namespaceURI;
      this.attributes = new Map();
      this.children = [];
      this.dataset = {};
      this.hidden = false;
      this.classList = new MiniList();
      if (namespaceURI === SVG_NS) {
        Object.defineProperty(this, 'className', {
          get() {
            return { baseVal: this.classList.toString() };
          },
          set() {
            throw new TypeError('Cannot assign to read only property className of SVGElement');
          },
        });
      }
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }
    append(...nodes) {
      this.children.push(...nodes);
    }
    replaceChildren(...nodes) {
      this.children = [...nodes];
    }
  }

  return {
    createElement(tag) {
      return new MiniElement(tag, null);
    },
    createElementNS(ns, tag) {
      return new MiniElement(tag, ns);
    },
  };
}

test('Tier 1 icon registry covers every resource, nav item, era, job, season, weather, challenge, crest, and UI control', () => {
  const expectedIds = [
    ...Object.keys(RESOURCES).map((id) => `resource:${id}`),
    ...[
      'resources',
      'settlement',
      'industry',
      'research',
      'trade',
      'faith',
      'space',
      'chronology',
      'legacy',
      'activity',
    ].map((id) => `nav:${id}`),
    ...ERAS.map((era) => `era:${era.id}`),
    ...Object.keys(JOBS).map((id) => `job:${id}`),
    ...SEASONS.map((season) => `season:${season.id}`),
    ...Object.keys(WEATHER_STATES).map((id) => `weather:${id}`),
    ...Object.keys(CHALLENGES).map((id) => `challenge:${id}`),
    ...Object.keys(COSMETIC_CRESTS).map((id) => `crest:${id}`),
    ...Object.keys(BUILDINGS).map((id) => `building:${id}`),
    'ui:auto',
    'ui:speed',
    'ui:power',
    'ui:brownout',
    'ui:festival',
    'ui:trophy',
    'ui:legacy',
    'ui:reset',
    'ui:epochLeap',
    'ui:save',
    'ui:compact',
    'ui:hideLocked',
    'ui:collapse',
    'ui:tutorial',
    'ui:timeline',
    'ui:rename',
  ];

  for (const iconId of expectedIds) {
    assert.equal(hasIcon(iconId), true, `Missing Tier 1 icon: ${iconId}`);
    assert.ok(Array.isArray(ICONS[iconId]) && ICONS[iconId].length > 0, `Empty geometry: ${iconId}`);
    const markup = getIconMarkup(iconId, 'test-icon');
    assert.match(markup, /^<svg\b/);
    assert.match(markup, /viewBox="0 0 24 24"/);
    assert.match(markup, /aria-hidden="true"/);
    assert.match(markup, new RegExp(`data-icon="${iconId}"`));
  }

  assert.equal(ICON_IDS.length, expectedIds.length);
  assert.equal(hasIcon('resource:missing'), false);
  assert.equal(getIconMarkup('resource:missing'), '');

  for (const recipe of Object.values(RECIPES)) {
    const outResId = Object.keys(recipe.outputs ?? {})[0];
    assert.ok(outResId, `Recipe ${recipe.id} should declare an output resource`);
    assert.equal(hasIcon(`resource:${outResId}`), true, `Missing recipe output icon for ${recipe.id}`);
  }
});

test('createIconElement uses createElementNS safely without touching SVGAnimatedString className', (t) => {
  const prevDoc = globalThis.document;
  globalThis.document = createSvgStubDoc();
  t.after(() => {
    globalThis.document = prevDoc;
  });

  const svg = createIconElement('resource:food', 'resource-icon');
  assert.ok(svg);
  assert.equal(svg.namespaceURI, SVG_NS);
  assert.equal(svg.getAttribute('viewBox'), '0 0 24 24');
  assert.equal(svg.getAttribute('aria-hidden'), 'true');
  assert.equal(svg.getAttribute('data-icon'), 'resource:food');
  assert.equal(svg.classList.contains('ui-icon'), true);
  assert.equal(svg.classList.contains('resource-icon'), true);
  assert.ok(svg.children.length > 0);
  assert.equal(svg.children[0].namespaceURI, SVG_NS);
  assert.equal(createIconElement('unknown:id'), null);
});

test('createIconSlot and setIconSlot short-circuit unchanged icons and hide when cleared', (t) => {
  const prevDoc = globalThis.document;
  globalThis.document = createSvgStubDoc();
  t.after(() => {
    globalThis.document = prevDoc;
  });

  const slot = createIconSlot('era:era1', 'badge-icon');
  assert.equal(slot.hidden, false);
  assert.equal(slot.dataset.iconId, 'era:era1');
  const firstSvg = slot.children[0];
  assert.equal(firstSvg.getAttribute('data-icon'), 'era:era1');

  // Same icon ID must not replace the SVG node
  setIconSlot(slot, 'era:era1');
  assert.equal(slot.children[0], firstSvg);

  // Changing icon ID replaces the SVG node
  setIconSlot(slot, 'era:era9');
  assert.notEqual(slot.children[0], firstSvg);
  assert.equal(slot.children[0].getAttribute('data-icon'), 'era:era9');
  assert.equal(slot.hidden, false);

  // Clearing hides the slot
  setIconSlot(slot, '');
  assert.equal(slot.children.length, 0);
  assert.equal(slot.hidden, true);
});
