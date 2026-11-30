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

function isInteractiveElement(startNode, boundary) {
  let node = startNode;
  while (node && node !== boundary) {
    const tagName = node.tagName?.toUpperCase?.() ?? '';
    if (
      (tagName === 'BUTTON' ||
        tagName === 'INPUT' ||
        tagName === 'SELECT' ||
        tagName === 'TEXTAREA') &&
      !node.disabled
    ) {
      return true;
    }
    if (tagName === 'A' && node.hasAttribute?.('href')) {
      return true;
    }
    if (tagName === 'LABEL') {
      return true;
    }
    node = node.parentNode;
  }
  return false;
}

/**
 * Mount a shared floating tooltip controller inside `container` for tooltip targets.
 */
export function createTooltipController(
  container,
  {
    id = 'chronociv-tooltip',
    longPressMs = 400,
    moveThresholdPx = 10,
    clickSuppressWindowMs = 400,
    setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimer = (timerId) => globalThis.clearTimeout(timerId),
  } = {},
) {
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
  let touchOpen = false;
  let suppressNextClick = false;
  let suppressClickTimerId = null;
  let touchGesture = null;
  let lastDescription = '';
  let lastEffect = '';
  let lastCost = '';
  let lastStatus = '';
  let lastStatusTone = '';
  let lastMaxStatus = '';
  let lastMaxStatusTone = '';

  function clearLongPressTimer(gesture = touchGesture) {
    if (gesture && gesture.timerId !== null) {
      clearTimer(gesture.timerId);
      gesture.timerId = null;
    }
  }

  function clearClickSuppression() {
    if (suppressClickTimerId !== null) {
      clearTimer(suppressClickTimerId);
      suppressClickTimerId = null;
    }
    suppressNextClick = false;
  }

  function armClickSuppression() {
    clearClickSuppression();
    suppressNextClick = true;
    suppressClickTimerId = setTimer(clearClickSuppression, clickSuppressWindowMs);
  }

  function clearDescribedBy(target) {
    if (target && target.getAttribute('aria-describedby') === id) {
      target.removeAttribute('aria-describedby');
    }
  }

  function hide() {
    touchOpen = false;
    clearLongPressTimer();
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
        touchOpen = false;
        show(target);
      }
    } else if (activeTarget) {
      hide();
    }
  });

  container.addEventListener('pointerout', (event) => {
    if (event.pointerType === 'touch' || !activeTarget) {
      return;
    }
    const nextTarget = event.relatedTarget?.closest?.(TOOLTIP_SELECTOR);
    if (nextTarget !== activeTarget) {
      hide();
    }
  });

  container.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') {
      return;
    }
    hide();
  });

  container.addEventListener('focusin', (event) => {
    const target = event.target?.closest?.(TOOLTIP_SELECTOR);
    if (target && isFocusVisible(event.target)) {
      touchOpen = false;
      show(target);
    }
  });

  container.addEventListener('focusout', (event) => {
    if (activeTarget && !activeTarget.contains(event.relatedTarget)) {
      hide();
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') {
      return;
    }
    if (touchGesture !== null) {
      clearLongPressTimer(touchGesture);
      touchGesture.cancelled = true;
      return;
    }

    const insideContainer = Boolean(event.target && container.contains?.(event.target));
    const target = insideContainer ? (event.target?.closest?.(TOOLTIP_SELECTOR) ?? null) : null;
    const wasActiveTarget = Boolean(touchOpen && target && target === activeTarget);

    if (touchOpen && !wasActiveTarget) {
      hide();
    }
    if (!insideContainer) {
      return;
    }

    const interactive = isInteractiveElement(event.target, container);
    const gesture = {
      pointerId: event.pointerId,
      startX: event.clientX ?? 0,
      startY: event.clientY ?? 0,
      target,
      interactive,
      wasActiveTarget,
      longPressed: false,
      moved: false,
      cancelled: false,
      timerId: null,
    };
    touchGesture = gesture;

    if (target && getTooltipContent(target)) {
      gesture.timerId = setTimer(() => {
        if (touchGesture !== gesture || gesture.moved || gesture.cancelled) {
          return;
        }
        gesture.timerId = null;
        gesture.longPressed = true;
        show(target);
        if (activeTarget === target) {
          touchOpen = true;
        }
      }, longPressMs);
    }
  });

  document.addEventListener('pointermove', (event) => {
    if (
      event.pointerType !== 'touch' ||
      !touchGesture ||
      event.pointerId !== touchGesture.pointerId
    ) {
      return;
    }
    const dx = (event.clientX ?? 0) - touchGesture.startX;
    const dy = (event.clientY ?? 0) - touchGesture.startY;
    if (Math.hypot(dx, dy) > moveThresholdPx) {
      touchGesture.moved = true;
      clearLongPressTimer(touchGesture);
    }
  });

  document.addEventListener('pointerup', (event) => {
    if (
      event.pointerType !== 'touch' ||
      !touchGesture ||
      event.pointerId !== touchGesture.pointerId
    ) {
      return;
    }
    const gesture = touchGesture;
    clearLongPressTimer(gesture);
    touchGesture = null;

    if (gesture.longPressed) {
      armClickSuppression();
    } else if (!gesture.moved && !gesture.cancelled) {
      if (gesture.interactive) {
        if (gesture.wasActiveTarget) {
          hide();
        }
      } else if (gesture.wasActiveTarget) {
        hide();
      } else if (gesture.target && getTooltipContent(gesture.target)) {
        show(gesture.target);
        if (activeTarget === gesture.target) {
          touchOpen = true;
        }
      }
    }
  });

  document.addEventListener('pointercancel', (event) => {
    if (
      event.pointerType !== 'touch' ||
      !touchGesture ||
      event.pointerId !== touchGesture.pointerId
    ) {
      return;
    }
    clearLongPressTimer(touchGesture);
    touchGesture = null;
  });

  container.addEventListener(
    'click',
    (event) => {
      if (suppressNextClick) {
        event.preventDefault();
        event.stopPropagation();
        clearClickSuppression();
      }
    },
    { capture: true },
  );

  container.addEventListener('contextmenu', (event) => {
    if ((touchGesture && touchGesture.target) || suppressNextClick) {
      event.preventDefault();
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
