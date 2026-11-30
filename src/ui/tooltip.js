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

function isFocusVisible(element) {
  try {
    return element?.matches?.(':focus-visible') ?? true;
  } catch {
    return true;
  }
}

/**
 * Mount a shared floating tooltip controller inside `container` for `[data-tooltip]` targets.
 */
export function createTooltipController(container, { id = 'chronociv-tooltip' } = {}) {
  const tooltipEl = document.createElement('div');
  tooltipEl.id = id;
  tooltipEl.className = 'ui-tooltip';
  tooltipEl.setAttribute('role', 'tooltip');
  tooltipEl.setAttribute('aria-hidden', 'true');
  container.append(tooltipEl);

  let activeTarget = null;

  function clearDescribedBy(target) {
    if (target && target.getAttribute('aria-describedby') === id) {
      target.removeAttribute('aria-describedby');
    }
  }

  function hide() {
    clearDescribedBy(activeTarget);
    activeTarget = null;
    tooltipEl.classList.remove('is-visible');
    tooltipEl.setAttribute('aria-hidden', 'true');
  }

  function show(target) {
    const text = target?.dataset?.tooltip?.trim();
    if (!text || target.hidden) {
      hide();
      return;
    }

    if (activeTarget && activeTarget !== target) {
      clearDescribedBy(activeTarget);
    }

    activeTarget = target;
    tooltipEl.textContent = text;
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
    if (activeTarget && (activeTarget.hidden || !activeTarget.isConnected)) {
      hide();
    }
  }

  container.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') {
      return;
    }
    const target = event.target?.closest?.('[data-tooltip]');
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
    const nextTarget = event.relatedTarget?.closest?.('[data-tooltip]');
    if (nextTarget !== activeTarget) {
      hide();
    }
  });

  container.addEventListener('pointerleave', () => {
    hide();
  });

  container.addEventListener('focusin', (event) => {
    const target = event.target?.closest?.('[data-tooltip]');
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
