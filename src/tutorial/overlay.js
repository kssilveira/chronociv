import { DEFAULT_SPEECH_RATE, SPEECH_RATE_OPTIONS } from './speech.js';

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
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

  actionsEl.append(primaryBtn, pauseBtn, skipBtn, stopBtn);
  cardEl.append(headerEl, titleEl, textEl, statusEl, progressTrack, actionsEl);
  overlayEl.append(spotlightEl, cardEl);
  container.append(overlayEl);

  let visible = false;
  let currentTargetEl = null;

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

  function show({
    chapterTitle = '',
    stepNumber = 1,
    totalSteps = 1,
    mode = 'autoplay',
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
    overlayEl.hidden = false;
    overlayEl.setAttribute('aria-hidden', 'false');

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
    currentTargetEl = null;
    overlayEl.hidden = true;
    overlayEl.setAttribute('aria-hidden', 'true');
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
    isVisible: () => visible,
    destroy,
  };
}
