function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Compute viewport-clamped fixed coordinates for a floating tooltip relative to a target rect.
 */
export function computeTooltipPosition({
  targetRect,
  tooltipRect,
  viewportWidth,
  viewportHeight,
  gap = 8,
  padding = 8,
}) {
  const maxLeft = Math.max(padding, viewportWidth - tooltipRect.width - padding);
  const rawLeft = targetRect.left + (targetRect.width - tooltipRect.width) / 2;
  const left = clamp(rawLeft, padding, maxLeft);

  const topAbove = targetRect.top - tooltipRect.height - gap;
  let top;
  let placement;

  if (topAbove >= padding) {
    top = topAbove;
    placement = 'top';
  } else {
    const maxTop = Math.max(padding, viewportHeight - tooltipRect.height - padding);
    const topBelow = targetRect.bottom + gap;
    top = clamp(topBelow, padding, maxTop);
    placement = 'bottom';
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
  };
}

const TOOLTIP_SELECTOR =
  '[data-tooltip], [data-tooltip-effect], [data-tooltip-cost], [data-tooltip-status], [data-tooltip-max]';

/**
 * Extract trimmed description, effect, cost, status, and max-status fields from a tooltip target element.
 */
export function getTooltipContent(target) {
  const description = target?.dataset?.tooltip?.trim() ?? '';
  const effect = target?.dataset?.tooltipEffect?.trim() ?? '';
  const cost = target?.dataset?.tooltipCost?.trim() ?? '';
  const status = target?.dataset?.tooltipStatus?.trim() ?? '';
  const statusTone = target?.dataset?.tooltipStatusTone?.trim() ?? '';
  const maxStatus = target?.dataset?.tooltipMax?.trim() ?? '';
  const maxStatusTone = target?.dataset?.tooltipMaxTone?.trim() ?? '';
  if (!description && !effect && !cost && !status && !maxStatus) {
    return null;
  }
  return { description, effect, cost, status, statusTone, maxStatus, maxStatusTone };
}

function isFocusVisible(element) {
  try {
    return element?.matches?.(':focus-visible') ?? true;
  } catch {
    return true;
  }
}

/**
 * Mount a shared floating tooltip controller inside `container` for tooltip targets.
 */
export function createTooltipController(container, { id = 'chronociv-tooltip' } = {}) {
  const tooltipEl = document.createElement('div');
  tooltipEl.id = id;
  tooltipEl.className = 'ui-tooltip';
  tooltipEl.setAttribute('role', 'tooltip');
  tooltipEl.setAttribute('aria-hidden', 'true');

  const descEl = document.createElement('div');
  descEl.className = 'ui-tooltip-desc';
  descEl.hidden = true;

  const metaEl = document.createElement('div');
  metaEl.className = 'ui-tooltip-meta';
  metaEl.hidden = true;

  const effectEl = document.createElement('div');
  effectEl.className = 'ui-tooltip-effect';
  effectEl.hidden = true;

  const costEl = document.createElement('div');
  costEl.className = 'ui-tooltip-cost';
  costEl.hidden = true;

  const statusEl = document.createElement('div');
  statusEl.className = 'ui-tooltip-status';
  statusEl.hidden = true;

  const maxStatusEl = document.createElement('div');
  maxStatusEl.className = 'ui-tooltip-status';
  maxStatusEl.hidden = true;

  metaEl.append(effectEl, costEl, statusEl, maxStatusEl);
  tooltipEl.append(descEl, metaEl);
  container.append(tooltipEl);

  let activeTarget = null;
  let lastDescription = '';
  let lastEffect = '';
  let lastCost = '';
  let lastStatus = '';
  let lastStatusTone = '';
  let lastMaxStatus = '';
  let lastMaxStatusTone = '';

  function clearDescribedBy(target) {
    if (target && target.getAttribute('aria-describedby') === id) {
      target.removeAttribute('aria-describedby');
    }
  }

  function hide() {
    clearDescribedBy(activeTarget);
    activeTarget = null;
    lastDescription = '';
    lastEffect = '';
    lastCost = '';
    lastStatus = '';
    lastStatusTone = '';
    lastMaxStatus = '';
    lastMaxStatusTone = '';
    tooltipEl.classList.remove('is-visible');
    tooltipEl.setAttribute('aria-hidden', 'true');
  }

  function applyStatusField(el, text, tone) {
    el.textContent = text;
    el.hidden = !text;
    if (tone) {
      el.dataset.tone = tone;
    } else {
      delete el.dataset.tone;
    }
  }

  function show(target) {
    const content = getTooltipContent(target);
    if (!content || target.hidden || target.closest?.('[hidden]')) {
      hide();
      return;
    }

    if (activeTarget && activeTarget !== target) {
      clearDescribedBy(activeTarget);
    }

    activeTarget = target;
    lastDescription = content.description;
    lastEffect = content.effect;
    lastCost = content.cost;
    lastStatus = content.status;
    lastStatusTone = content.statusTone;
    lastMaxStatus = content.maxStatus;
    lastMaxStatusTone = content.maxStatusTone;
    descEl.textContent = content.description;
    descEl.hidden = !content.description;
    effectEl.textContent = content.effect;
    effectEl.hidden = !content.effect;
    costEl.textContent = content.cost;
    costEl.hidden = !content.cost;
    applyStatusField(statusEl, content.status, content.statusTone);
    applyStatusField(maxStatusEl, content.maxStatus, content.maxStatusTone);
    metaEl.hidden = !content.effect && !content.cost && !content.status && !content.maxStatus;
    tooltipEl.setAttribute('aria-hidden', 'false');

    const targetRect = target.getBoundingClientRect();
    const tooltipRect = tooltipEl.getBoundingClientRect();
    const { left, top, placement } = computeTooltipPosition({
      targetRect,
      tooltipRect,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
    tooltipEl.classList.toggle('is-below', placement === 'bottom');
    tooltipEl.classList.add('is-visible');

    if (!target.hasAttribute('aria-describedby')) {
      target.setAttribute('aria-describedby', id);
    }
  }

  function sync() {
    if (!activeTarget) {
      return;
    }
    if (activeTarget.hidden || !activeTarget.isConnected || activeTarget.closest?.('[hidden]')) {
      hide();
      return;
    }
    const content = getTooltipContent(activeTarget);
    if (!content) {
      hide();
      return;
    }
    if (
      content.description !== lastDescription ||
      content.effect !== lastEffect ||
      content.cost !== lastCost ||
      content.status !== lastStatus ||
      content.statusTone !== lastStatusTone ||
      content.maxStatus !== lastMaxStatus ||
      content.maxStatusTone !== lastMaxStatusTone
    ) {
      show(activeTarget);
    }
  }

  container.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') {
      return;
    }
    const target = event.target?.closest?.(TOOLTIP_SELECTOR);
    if (target) {
      if (target !== activeTarget) {
        show(target);
      }
    } else if (activeTarget) {
      hide();
    }
  });

  container.addEventListener('pointerout', (event) => {
    if (!activeTarget) {
      return;
    }
    const nextTarget = event.relatedTarget?.closest?.(TOOLTIP_SELECTOR);
    if (nextTarget !== activeTarget) {
      hide();
    }
  });

  container.addEventListener('pointerleave', () => {
    hide();
  });

  container.addEventListener('focusin', (event) => {
    const target = event.target?.closest?.(TOOLTIP_SELECTOR);
    if (target && isFocusVisible(event.target)) {
      show(target);
    }
  });

  container.addEventListener('focusout', (event) => {
    if (activeTarget && !activeTarget.contains(event.relatedTarget)) {
      hide();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && activeTarget) {
      hide();
    }
  });

  const handleViewportChange = () => {
    if (activeTarget) {
      hide();
    }
  };
  window.addEventListener('scroll', handleViewportChange, { capture: true, passive: true });
  window.addEventListener('resize', handleViewportChange, { passive: true });

  return { tooltipEl, show, hide, sync };
}
