import { DEFAULT_SPEECH_RATE, SPEECH_RATE_OPTIONS } from './speech.js';

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Interpolate a synthetic pointer position along an eased quadratic Bezier arc
 * between `from` and `to` (`t` in `[0, 1]`).
 */
export function interpolateCursorPoint(from, to, t) {
  const clamped = clamp(Number(t) || 0, 0, 1);
  const ease =
    clamped < 0.5
      ? 4 * clamped * clamped * clamped
      : 1 - Math.pow(-2 * clamped + 2, 3) / 2;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return {
      x: from.x + dx * ease,
      y: from.y + dy * ease,
    };
  }

  const arcOffset = Math.min(48, dist * 0.16);
  const perpX = (-dy / dist) * arcOffset;
  const perpY = (dx / dist) * arcOffset;
  const ctrlX = (from.x + to.x) / 2 + perpX;
  const ctrlY = (from.y + to.y) / 2 + perpY;

  const inv = 1 - ease;
  return {
    x: inv * inv * from.x + 2 * inv * ease * ctrlX + ease * ease * to.x,
    y: inv * inv * from.y + 2 * inv * ease * ctrlY + ease * ease * to.y,
  };
}

function createCursorElement() {
  const cursorEl = makeEl('div', 'tutorial-cursor');
  cursorEl.hidden = true;
  cursorEl.setAttribute('aria-hidden', 'true');

  const rippleEl = makeEl('div', 'tutorial-cursor-ripple');
  const svgNs = 'http://www.w3.org/2000/svg';
  const pointerSvg = document.createElementNS(svgNs, 'svg');
  pointerSvg.setAttribute('viewBox', '0 0 28 28');
  pointerSvg.setAttribute('class', 'tutorial-cursor-pointer');
  pointerSvg.setAttribute('aria-hidden', 'true');

  const arrowPath = document.createElementNS(svgNs, 'path');
  arrowPath.setAttribute('d', 'M4 3 L4 22 L9.5 16.8 L13.4 24.5 L16.2 23.1 L12.3 15.4 L19.5 15.4 Z');
  arrowPath.setAttribute('fill', '#f5f7fa');
  arrowPath.setAttribute('stroke', '#141619');
  arrowPath.setAttribute('stroke-width', '1.8');
  arrowPath.setAttribute('stroke-linejoin', 'round');
  pointerSvg.append(arrowPath);

  cursorEl.append(rippleEl, pointerSvg);
  return cursorEl;
}

/**
 * Compute viewport-clamped fixed coordinates for the floating tutorial narration card
 * relative to the spotlighted target bounding box.
 */
export function computeTutorialCardPosition({
  targetRect,
  cardRect,
  viewportWidth,
  viewportHeight,
  gap = 14,
  padding = 12,
}) {
  const safeWidth = Math.max(240, cardRect?.width || 360);
  const safeHeight = Math.max(140, cardRect?.height || 210);
  const maxLeft = Math.max(padding, viewportWidth - safeWidth - padding);
  const maxTop = Math.max(padding, viewportHeight - safeHeight - padding);

  if (!targetRect || (targetRect.width <= 0 && targetRect.height <= 0)) {
    return {
      left: Math.round(clamp((viewportWidth - safeWidth) / 2, padding, maxLeft)),
      top: Math.round(clamp(viewportHeight - safeHeight - padding * 2, padding, maxTop)),
      placement: 'center',
    };
  }

  const centeredLeft = clamp(
    targetRect.left + (targetRect.width - safeWidth) / 2,
    padding,
    maxLeft,
  );
  const belowTop = targetRect.bottom + gap;
  if (belowTop + safeHeight <= viewportHeight - padding) {
    return {
      left: Math.round(centeredLeft),
      top: Math.round(clamp(belowTop, padding, maxTop)),
      placement: 'bottom',
    };
  }

  const aboveTop = targetRect.top - safeHeight - gap;
  if (aboveTop >= padding) {
    return {
      left: Math.round(centeredLeft),
      top: Math.round(clamp(aboveTop, padding, maxTop)),
      placement: 'top',
    };
  }

  const rightLeft = targetRect.right + gap;
  if (rightLeft + safeWidth <= viewportWidth - padding) {
    const alignedTop = clamp(
      targetRect.top + (targetRect.height - safeHeight) / 2,
      padding,
      maxTop,
    );
    return {
      left: Math.round(clamp(rightLeft, padding, maxLeft)),
      top: Math.round(alignedTop),
      placement: 'right',
    };
  }

  const leftEdge = targetRect.left - safeWidth - gap;
  if (leftEdge >= padding) {
    const alignedTop = clamp(
      targetRect.top + (targetRect.height - safeHeight) / 2,
      padding,
      maxTop,
    );
    return {
      left: Math.round(clamp(leftEdge, padding, maxLeft)),
      top: Math.round(alignedTop),
      placement: 'left',
    };
  }

  const preferBottom = viewportHeight - targetRect.bottom >= targetRect.top;
  return {
    left: Math.round(centeredLeft),
    top: Math.round(preferBottom ? maxTop : padding),
    placement: preferBottom ? 'bottom' : 'top',
  };
}

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Create and mount the tutorial spotlight & narration overlay inside `container`.
 */
export function createTutorialOverlay(
  container,
  {
    onPrimary,
    onTogglePause,
    onToggleMode,
    onToggleVoice,
    onChangeSpeechRate,
    onSkipChapter,
    onStop,
  } = {},
) {
  const overlayEl = makeEl('div', 'tutorial-overlay');
  overlayEl.hidden = true;
  overlayEl.setAttribute('aria-hidden', 'true');

  const spotlightEl = makeEl('div', 'tutorial-spotlight-ring');
  spotlightEl.setAttribute('aria-hidden', 'true');
  spotlightEl.hidden = true;

  const cardEl = makeEl('section', 'tutorial-card');
  cardEl.setAttribute('role', 'dialog');
  cardEl.setAttribute('aria-modal', 'false');
  cardEl.setAttribute('aria-labelledby', 'tutorial-card-title');
  cardEl.setAttribute('aria-describedby', 'tutorial-card-text');

  const headerEl = makeEl('div', 'tutorial-card-header');
  const headerMeta = makeEl('div', 'tutorial-card-meta');
  const chapterEl = makeEl('span', 'tutorial-chapter-pill', 'Act 1');
  const stepCounterEl = makeEl('span', 'tutorial-step-counter', '1 / 1');
  headerMeta.append(chapterEl, stepCounterEl);

  const controlsEl = makeEl('div', 'tutorial-card-controls');

  const voiceControlsEl = makeEl('div', 'tutorial-voice-controls');
  voiceControlsEl.hidden = true;

  const voiceBtn = makeEl('button', 'tutorial-voice-btn is-active', 'Voice: On');
  voiceBtn.type = 'button';
  voiceBtn.setAttribute('aria-pressed', 'true');
  voiceBtn.setAttribute('aria-label', 'Toggle tutorial voice narration');
  voiceBtn.addEventListener('click', () => {
    onToggleVoice?.();
  });

  const speedSelect = makeEl('select', 'tutorial-speed-select');
  speedSelect.setAttribute('aria-label', 'Reading speed');
  for (const rateOption of SPEECH_RATE_OPTIONS) {
    const opt = makeEl('option', '', `${rateOption}×`);
    opt.value = String(rateOption);
    speedSelect.append(opt);
  }
  speedSelect.value = String(DEFAULT_SPEECH_RATE);
  speedSelect.addEventListener('change', () => {
    const parsed = Number(speedSelect.value);
    if (Number.isFinite(parsed)) {
      onChangeSpeechRate?.(parsed);
    }
  });

  voiceControlsEl.append(voiceBtn, speedSelect);

  const modeBtn = makeEl('button', 'tutorial-mode-btn is-autoplay', 'Mode: Auto-Play');
  modeBtn.type = 'button';
  modeBtn.addEventListener('click', () => {
    onToggleMode?.();
  });
  controlsEl.append(voiceControlsEl, modeBtn);
  headerEl.append(headerMeta, controlsEl);

  const titleEl = makeEl('h2', 'tutorial-card-title', '');
  titleEl.id = 'tutorial-card-title';
  const textEl = makeEl('p', 'tutorial-card-text', '');
  textEl.id = 'tutorial-card-text';
  const statusEl = makeEl('div', 'tutorial-card-status', '');
  statusEl.hidden = true;

  const progressTrack = makeEl('div', 'tutorial-progress-track');
  progressTrack.setAttribute('aria-hidden', 'true');
  const progressFill = makeEl('div', 'tutorial-progress-fill');
  progressTrack.append(progressFill);

  const actionsEl = makeEl('div', 'tutorial-card-actions');
  const primaryBtn = makeEl('button', 'tutorial-btn tutorial-btn-primary', 'Next');
  primaryBtn.type = 'button';
  primaryBtn.addEventListener('click', () => {
    onPrimary?.();
  });

  const pauseBtn = makeEl('button', 'tutorial-btn tutorial-btn-pause', 'Pause');
  pauseBtn.type = 'button';
  pauseBtn.addEventListener('click', () => {
    onTogglePause?.();
  });

  const skipBtn = makeEl('button', 'tutorial-btn tutorial-btn-skip', 'Skip Act');
  skipBtn.type = 'button';
  skipBtn.addEventListener('click', () => {
    onSkipChapter?.();
  });

  const stopBtn = makeEl('button', 'tutorial-btn tutorial-btn-stop', 'Stop & Play From Here');
  stopBtn.type = 'button';
  stopBtn.addEventListener('click', () => {
    onStop?.();
  });

  const cursorEl = createCursorElement();

  actionsEl.append(primaryBtn, pauseBtn, skipBtn, stopBtn);
  cardEl.append(headerEl, titleEl, textEl, statusEl, progressTrack, actionsEl);
  overlayEl.append(spotlightEl, cardEl, cursorEl);
  container.append(overlayEl);

  let visible = false;
  let currentTargetEl = null;
  let cinemaMode = false;
  let cursorEnabled = false;
  let cursorVisible = false;
  let cursorPos = { x: 0, y: 0 };
  let cursorRafId = null;
  let clickTimerId = null;
  let lastTargetForCursor = null;

  function cancelCursorAnimation() {
    if (cursorRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(cursorRafId);
    }
    cursorRafId = null;
  }

  function clearClickPulse() {
    if (clickTimerId !== null) {
      globalThis.clearTimeout(clickTimerId);
      clickTimerId = null;
    }
    cursorEl.classList.remove('is-clicking');
  }

  function setCursorPosition(x, y) {
    cursorPos = { x, y };
    cursorEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    cursorEl.hidden = false;
  }

  function getTargetCenter(targetEl) {
    if (!targetEl || targetEl.hidden || typeof targetEl.getBoundingClientRect !== 'function') {
      return null;
    }
    const rect = targetEl.getBoundingClientRect();
    if (!rect || (rect.width <= 0 && rect.height <= 0)) {
      return null;
    }
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  function moveCursorToTarget(targetEl, { instant = false, durationMs = 360 } = {}) {
    if (!cursorEnabled) {
      return false;
    }
    const to = getTargetCenter(targetEl);
    if (!to) {
      return false;
    }

    if (
      !cursorVisible ||
      instant ||
      durationMs <= 0 ||
      typeof globalThis.requestAnimationFrame !== 'function'
    ) {
      cancelCursorAnimation();
      cursorVisible = true;
      setCursorPosition(to.x, to.y);
      return true;
    }

    cancelCursorAnimation();
    const from = { ...cursorPos };
    const startMs =
      typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now();

    const stepFrame = (frameNow) => {
      if (!visible || !cursorEnabled) {
        cursorRafId = null;
        return;
      }
      const nowMs =
        typeof frameNow === 'number' && Number.isFinite(frameNow)
          ? frameNow
          : typeof globalThis.performance?.now === 'function'
            ? globalThis.performance.now()
            : Date.now();
      const progress = clamp((nowMs - startMs) / durationMs, 0, 1);
      const liveTarget = getTargetCenter(targetEl) ?? to;
      const pt = interpolateCursorPoint(from, liveTarget, progress);
      setCursorPosition(pt.x, pt.y);
      if (progress < 1) {
        cursorRafId = globalThis.requestAnimationFrame(stepFrame);
      } else {
        cursorRafId = null;
      }
    };

    cursorRafId = globalThis.requestAnimationFrame(stepFrame);
    return true;
  }

  function pulseCursorClick(targetEl = currentTargetEl) {
    if (!cursorEnabled) return;
    if (targetEl) {
      moveCursorToTarget(targetEl, { instant: true });
    }
    clearClickPulse();
    cursorEl.classList.add('is-clicking');
    clickTimerId = globalThis.setTimeout(() => {
      clickTimerId = null;
      cursorEl.classList.remove('is-clicking');
    }, 420);
  }

  function syncPosition(targetEl = currentTargetEl) {
    if (!visible) return;
    currentTargetEl = targetEl ?? null;
    const viewportWidth = window.innerWidth || 1024;
    const viewportHeight = window.innerHeight || 768;

    let targetRect = null;
    if (currentTargetEl && !currentTargetEl.hidden && typeof currentTargetEl.getBoundingClientRect === 'function') {
      const rect = currentTargetEl.getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        targetRect = rect;
      }
    }

    if (targetRect) {
      const pad = 5;
      spotlightEl.hidden = false;
      spotlightEl.style.left = `${Math.round(targetRect.left - pad)}px`;
      spotlightEl.style.top = `${Math.round(targetRect.top - pad)}px`;
      spotlightEl.style.width = `${Math.round(targetRect.width + pad * 2)}px`;
      spotlightEl.style.height = `${Math.round(targetRect.height + pad * 2)}px`;
    } else {
      spotlightEl.hidden = true;
    }

    if (cinemaMode) {
      cardEl.style.left = '';
      cardEl.style.top = '';
      cardEl.dataset.placement = 'cinema-lower-third';
    } else {
      const cardRect =
        typeof cardEl.getBoundingClientRect === 'function'
          ? cardEl.getBoundingClientRect()
          : { width: 360, height: 220 };
      const pos = computeTutorialCardPosition({
        targetRect,
        cardRect,
        viewportWidth,
        viewportHeight,
      });
      cardEl.style.left = `${pos.left}px`;
      cardEl.style.top = `${pos.top}px`;
      cardEl.dataset.placement = pos.placement;
    }

    if (cursorEnabled && targetRect) {
      if (currentTargetEl !== lastTargetForCursor) {
        lastTargetForCursor = currentTargetEl;
        moveCursorToTarget(currentTargetEl, { instant: !cursorVisible });
      } else if (cursorRafId === null) {
        moveCursorToTarget(currentTargetEl, { instant: true });
      }
    }
  }

  function show({
    chapterTitle = '',
    stepNumber = 1,
    totalSteps = 1,
    mode = 'autoplay',
    presentation = 'standard',
    showCursor = presentation === 'cinema',
    paused = false,
    speechSupported = false,
    voiceEnabled = true,
    speechRate = DEFAULT_SPEECH_RATE,
    title = '',
    text = '',
    status = '',
    primaryLabel = 'Next',
    showPrimary = true,
    disablePrimary = false,
    hasNextChapter = true,
    targetEl = null,
  }) {
    visible = true;
    cinemaMode = presentation === 'cinema';
    cursorEnabled = Boolean(showCursor);

    overlayEl.hidden = false;
    overlayEl.setAttribute('aria-hidden', 'false');
    overlayEl.classList.toggle('is-cinema-mode', cinemaMode);
    cardEl.classList.toggle('is-cinema-mode', cinemaMode);

    if (!cursorEnabled) {
      cancelCursorAnimation();
      clearClickPulse();
      cursorVisible = false;
      cursorEl.hidden = true;
    }

    chapterEl.textContent = chapterTitle || 'Guided Tour';
    stepCounterEl.textContent = `${stepNumber} / ${totalSteps}`;
    modeBtn.textContent = mode === 'autoplay' ? 'Mode: Auto-Play' : 'Mode: Interactive';
    modeBtn.classList.toggle('is-autoplay', mode === 'autoplay');

    voiceControlsEl.hidden = !speechSupported;
    voiceBtn.textContent = voiceEnabled ? 'Voice: On' : 'Voice: Off';
    voiceBtn.classList.toggle('is-active', Boolean(voiceEnabled));
    voiceBtn.setAttribute('aria-pressed', voiceEnabled ? 'true' : 'false');
    speedSelect.value = String(speechRate);
    speedSelect.disabled = !voiceEnabled;

    titleEl.textContent = title;
    textEl.textContent = text;
    if (status) {
      statusEl.textContent = status;
      statusEl.hidden = false;
    } else {
      statusEl.textContent = '';
      statusEl.hidden = true;
    }

    const pct = totalSteps > 0 ? Math.min(100, Math.max(0, (stepNumber / totalSteps) * 100)) : 0;
    progressFill.style.width = `${pct.toFixed(1)}%`;

    primaryBtn.textContent = primaryLabel;
    primaryBtn.hidden = !showPrimary;
    primaryBtn.disabled = Boolean(disablePrimary);

    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    pauseBtn.classList.toggle('is-paused', paused);

    skipBtn.hidden = !hasNextChapter;

    syncPosition(targetEl);
  }

  function hide() {
    visible = false;
    cinemaMode = false;
    cursorEnabled = false;
    cursorVisible = false;
    currentTargetEl = null;
    lastTargetForCursor = null;
    cancelCursorAnimation();
    clearClickPulse();
    cursorEl.hidden = true;
    overlayEl.hidden = true;
    overlayEl.setAttribute('aria-hidden', 'true');
    overlayEl.classList.remove('is-cinema-mode');
    cardEl.classList.remove('is-cinema-mode');
    spotlightEl.hidden = true;
  }

  function handleKeyDown(event) {
    if (visible && event.key === 'Escape') {
      event.preventDefault?.();
      onStop?.();
    }
  }

  function handleViewportChange() {
    if (visible) {
      syncPosition();
    }
  }

  document.addEventListener('keydown', handleKeyDown);
  window.addEventListener('scroll', handleViewportChange, { capture: true, passive: true });
  window.addEventListener('resize', handleViewportChange, { passive: true });

  function destroy() {
    hide();
    document.removeEventListener?.('keydown', handleKeyDown);
    window.removeEventListener?.('scroll', handleViewportChange, { capture: true });
    window.removeEventListener?.('resize', handleViewportChange);
    overlayEl.remove?.();
  }

  return {
    element: overlayEl,
    cardEl,
    spotlightEl,
    cursorEl,
    primaryBtn,
    pauseBtn,
    modeBtn,
    voiceBtn,
    speedSelect,
    skipBtn,
    stopBtn,
    show,
    hide,
    syncPosition,
    moveCursorToTarget,
    pulseCursorClick,
    isVisible: () => visible,
    destroy,
  };
}
