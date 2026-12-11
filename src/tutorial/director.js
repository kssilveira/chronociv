import { createTimelineManager } from '../runtime/manager.js';
import { createTutorialScript } from './script.js';
import {
  DEFAULT_SPEECH_RATE,
  SPEECH_RATE_OPTIONS,
  formatStepNarration,
} from './speech.js';

function getStepChapterMap(steps) {
  const chapterByIndex = [];
  const chapters = [];
  let current = null;
  let actionableCount = 0;

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (step.kind === 'chapter') {
      current = step;
      chapters.push({ index: i, step });
    } else {
      actionableCount += 1;
    }
    chapterByIndex.push({
      chapter: current,
      stepNumber: step.kind === 'chapter' ? actionableCount : actionableCount,
    });
  }

  return { chapterByIndex, chapters, totalSteps: actionableCount };
}

function makeHeadlessContext(manager, timelineId, baseline) {
  const getTimeline = () =>
    manager.getSnapshot().timelines.find((t) => t.id === timelineId) ??
    manager.getActiveTimeline();
  return {
    get state() {
      return getTimeline().state;
    },
    get autoplay() {
      return getTimeline().autoplay;
    },
    get speed() {
      return getTimeline().speed;
    },
    baseline,
    dispatch(action) {
      manager.dispatch(action, timelineId);
    },
    setAutoplayFlag(section, key, enabled) {
      return manager.setAutoplayFlag(section, key, enabled, timelineId);
    },
    setAllAutoplay(enabled) {
      return manager.setAllAutoplay(enabled, timelineId);
    },
    setSpeed(speed) {
      return manager.setTimelineSpeed(speed, timelineId);
    },
  };
}

/**
 * Run a tutorial script headlessly against a real `createTimelineManager`
 * instance using only player handlers (no state injection).
 */
export function runTutorialHeadless(
  steps = createTutorialScript(),
  { maxTicksPerStep = 600_000 } = {},
) {
  const manager = createTimelineManager();
  const tourTimeline = manager.createTimeline('Guided Tour');
  const timelineId = tourTimeline.id;

  const completedChapters = [];
  const completedSteps = [];
  let totalTicks = 0;

  const getTimeline = () =>
    manager.getSnapshot().timelines.find((t) => t.id === timelineId);

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (step.kind === 'chapter') {
      completedChapters.push(step.id);
      continue;
    }

    const baseline = structuredClone(getTimeline().state);
    const ctx = makeHeadlessContext(manager, timelineId, baseline);

    if (step.kind === 'explain') {
      completedSteps.push(step.id ?? `step-${i}`);
      continue;
    }

    if (step.kind === 'action') {
      if (!step.isDone?.(ctx)) {
        step.perform?.(ctx);
        const beforeTick = ctx.state.tick;
        manager.fastForwardTimelineTicks(1, timelineId);
        totalTicks += Math.max(0, ctx.state.tick - beforeTick);
        let guard = 0;
        while (!step.isDone?.(ctx) && guard < 200) {
          const prev = ctx.state.tick;
          manager.stepTick();
          totalTicks += Math.max(0, ctx.state.tick - prev);
          guard += 1;
        }
      }
      if (!step.isDone?.(ctx)) {
        throw new Error(`Tutorial action step "${step.id ?? i}" did not complete`);
      }
      completedSteps.push(step.id ?? `step-${i}`);
      continue;
    }

    if (step.kind === 'waitUntil' || step.kind === 'timeWarpUntil') {
      let stepTicks = 0;
      const limit = step.maxTicks ?? maxTicksPerStep;
      const chunk = step.kind === 'waitUntil' ? 50 : (step.chunkTicks ?? 3600);
      while (!step.predicate(ctx)) {
        if (stepTicks >= limit) {
          throw new Error(
            `Tutorial ${step.kind} step "${step.id ?? i}" timed out after ${stepTicks} ticks`,
          );
        }
        const beforeTick = ctx.state.tick;
        manager.fastForwardTimelineTicks(chunk, timelineId);
        const delta = Math.max(chunk, ctx.state.tick - beforeTick);
        stepTicks += delta;
        totalTicks += delta;
      }
      completedSteps.push(step.id ?? `step-${i}`);
      continue;
    }

    if (step.kind === 'manualAssistUntil') {
      let stepTicks = 0;
      const limit = step.maxTicks ?? maxTicksPerStep;
      const chunk = step.chunkTicks ?? 250;
      while (!step.predicate(ctx)) {
        if (stepTicks >= limit) {
          throw new Error(
            `Tutorial manualAssistUntil step "${step.id ?? i}" timed out after ${stepTicks} ticks`,
          );
        }
        const choice = step.chooseAction?.(ctx.state) ?? null;
        if (choice?.action) {
          manager.dispatch(choice.action, timelineId);
          const beforeTick = ctx.state.tick;
          manager.fastForwardTimelineTicks(1, timelineId);
          const delta = Math.max(1, ctx.state.tick - beforeTick);
          stepTicks += delta;
          totalTicks += delta;
        } else {
          const beforeTick = ctx.state.tick;
          manager.fastForwardTimelineTicks(chunk, timelineId);
          const delta = Math.max(chunk, ctx.state.tick - beforeTick);
          stepTicks += delta;
          totalTicks += delta;
        }
      }
      completedSteps.push(step.id ?? `step-${i}`);
      continue;
    }

    throw new Error(`Unknown tutorial step kind: ${step.kind}`);
  }

  const finalTimeline = getTimeline();
  return {
    manager,
    timeline: finalTimeline,
    state: finalTimeline.state,
    autoplay: finalTimeline.autoplay,
    completedSteps,
    completedChapters,
    totalTicks,
  };
}

/**
 * Create a live snapshot-driven tutorial director supporting Interactive mode,
 * Auto-Play mode, Pause/Resume, Skip Act, and "Stop & Play From Here".
 */
export function createTutorialDirector({
  steps = createTutorialScript(),
  runtime,
  ui = null,
  overlay = null,
  speech = null,
  initialVoiceEnabled = true,
  initialSpeechRate = DEFAULT_SPEECH_RATE,
  onVoiceChange = null,
  onSpeechRateChange = null,
  onEvent = null,
  now = () => Date.now(),
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
  stepHoldScale = 1,
} = {}) {
  const { chapterByIndex, chapters, totalSteps } = getStepChapterMap(steps);

  let active = false;
  let mode = 'autoplay';
  let presentation = 'standard';
  let showCursor = false;
  let activeStepHoldScale = stepHoldScale;
  let stepMinHoldMs = {};
  let paused = false;
  let voiceEnabled = initialVoiceEnabled !== false;
  let speechRate = SPEECH_RATE_OPTIONS.includes(initialSpeechRate)
    ? initialSpeechRate
    : DEFAULT_SPEECH_RATE;
  let speechPending = false;
  let stepConditionMet = false;
  let tutorialTimelineId = null;
  let pendingTimelineDiscovery = false;
  let knownTimelineIds = new Set();
  let stepIndex = -1;
  let currentChapter = null;
  let stepBaseline = null;
  let stepStage = 'idle';
  let stepTicksElapsed = 0;
  let lastActionLabel = '';
  let lastRevealedTargetKey = '';
  let lastTargetEl = null;
  let timerId = null;
  let stepPerformDispatched = false;
  let stepDoneAtMs = null;
  let stepEnteredAtMs = 0;

  function clearPendingTimer() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function cancelSpeech() {
    speechPending = false;
    speech?.cancel?.();
  }

  function getRequiredStepHoldMs(step) {
    if (!step) return 0;
    if (step.id && Number.isFinite(stepMinHoldMs?.[step.id]) && stepMinHoldMs[step.id] > 0) {
      return Math.round(stepMinHoldMs[step.id]);
    }
    if (presentation === 'cinema') {
      const base = step.holdMs ?? (step.kind === 'explain' ? 3500 : 1400);
      return Math.max(0, Math.round(base * activeStepHoldScale));
    }
    return 0;
  }

  function getRemainingStepHoldMs(step) {
    const required = getRequiredStepHoldMs(step);
    if (required <= 0) return 0;
    const elapsed = Math.max(0, now() - stepEnteredAtMs);
    return Math.max(0, required - elapsed);
  }

  function canAutoAdvanceNow() {
    return active && !paused && mode === 'autoplay' && stepConditionMet && !speechPending;
  }

  function schedulePostCompletionAdvance(
    delayMs = Math.max(0, Math.round(350 * activeStepHoldScale)),
  ) {
    clearPendingTimer();
    if (!canAutoAdvanceNow()) return;
    const waitMs = Math.max(delayMs, getRemainingStepHoldMs(getActiveStep()));
    timerId = setTimer(() => {
      timerId = null;
      if (!canAutoAdvanceNow()) return;
      advanceToNextStep();
    }, waitMs);
  }

  function markPredicateStepMet(timeline) {
    stepConditionMet = true;
    stepStage = 'completed';
    clearPendingTimer();
    if (timeline) {
      syncTargetAndOverlay(timeline);
    }
    if (mode === 'autoplay') {
      if (!speechPending) {
        schedulePostCompletionAdvance();
      }
    } else {
      advanceToNextStep();
    }
  }

  function handleSpeechEnded() {
    speechPending = false;
    if (canAutoAdvanceNow()) {
      schedulePostCompletionAdvance();
    }
  }

  function speakCurrentStep() {
    cancelSpeech();
    if (!active || paused || !voiceEnabled || !speech?.isSupported?.()) {
      return;
    }
    const step = getActiveStep();
    const narration = formatStepNarration(step);
    if (!narration) return;

    speechPending = true;
    const started = speech.speak(narration, {
      rate: speechRate,
      onEnd: handleSpeechEnded,
    });
    if (!started) {
      speechPending = false;
    }
  }

  function emit(event) {
    onEvent?.({
      timestampMs: now(),
      timelineId: tutorialTimelineId,
      stepIndex,
      ...event,
    });
  }

  function getTutorialTimeline(snapshot = runtime?.getSnapshot?.()) {
    if (!snapshot?.timelines) return null;
    if (tutorialTimelineId) {
      return snapshot.timelines.find((t) => t.id === tutorialTimelineId) ?? null;
    }
    return null;
  }

  function buildContext(timeline) {
    return {
      state: timeline.state,
      autoplay: timeline.autoplay,
      speed: timeline.speed,
      baseline: stepBaseline,
      dispatch(action) {
        runtime.dispatch(action, tutorialTimelineId);
      },
      setAutoplayFlag(section, key, enabled) {
        return runtime.setAutoplayFlag(section, key, enabled, tutorialTimelineId);
      },
      setAllAutoplay(enabled) {
        return runtime.setAllAutoplay(enabled, tutorialTimelineId);
      },
      setSpeed(speed) {
        return runtime.setTimelineSpeed(speed, tutorialTimelineId);
      },
      fastForwardTicks(ticks) {
        return runtime.fastForwardTimelineTicks?.(ticks, tutorialTimelineId);
      },
    };
  }

  function getActiveStep() {
    return stepIndex >= 0 && stepIndex < steps.length ? steps[stepIndex] : null;
  }

  function hasNextChapter() {
    return chapters.some((entry) => entry.index > stepIndex);
  }

  function resolveEffectiveTarget(step, timeline) {
    if (!step) return null;
    if (step.kind === 'manualAssistUntil' && timeline) {
      const choice = step.chooseAction?.(timeline.state);
      if (choice?.target) {
        return choice.target;
      }
    }
    return step.target ?? null;
  }

  function syncTargetAndOverlay(timeline) {
    const step = getActiveStep();
    if (!active || !step || !timeline) return;

    const effectiveTarget = resolveEffectiveTarget(step, timeline);
    if (effectiveTarget && effectiveTarget !== lastRevealedTargetKey) {
      lastRevealedTargetKey = effectiveTarget;
      lastTargetEl = ui?.revealTutorialTarget?.(effectiveTarget) ?? null;
    } else if (effectiveTarget && !lastTargetEl) {
      lastTargetEl = ui?.getTutorialTarget?.(effectiveTarget) ?? null;
    }

    const meta = chapterByIndex[stepIndex] ?? { chapter: currentChapter, stepNumber: 1 };
    const ctx = buildContext(timeline);
    const done =
      step.kind === 'action'
        ? Boolean(step.isDone?.(ctx))
        : step.kind === 'waitUntil' || step.kind === 'timeWarpUntil' || step.kind === 'manualAssistUntil'
          ? Boolean(step.predicate?.(ctx))
          : false;

    let status = '';
    let primaryLabel = 'Next';
    let showPrimary = true;
    let disablePrimary = false;

    if (step.kind === 'explain') {
      const isFinalStep = stepIndex >= steps.length - 1;
      primaryLabel = isFinalStep ? 'Finish' : 'Next';
      status = paused
        ? 'Paused'
        : mode === 'autoplay'
          ? stepConditionMet && speechPending
            ? 'Finishing narration…'
            : 'Auto-Play advancing…'
          : '';
    } else if (step.kind === 'action') {
      if (done) {
        primaryLabel = 'Next';
        status =
          mode === 'autoplay' && speechPending ? 'Completed! Finishing narration…' : 'Completed!';
      } else if (mode === 'autoplay') {
        primaryLabel = 'Do it for me';
        showPrimary = false;
        status = paused ? 'Paused' : 'Executing action…';
      } else {
        primaryLabel = 'Do it for me';
        status = paused ? 'Paused' : 'Perform the highlighted action (or click Do it for me)';
      }
    } else if (step.kind === 'waitUntil') {
      primaryLabel = 'Next';
      showPrimary = false;
      status = paused
        ? 'Paused'
        : stepConditionMet && mode === 'autoplay' && speechPending
          ? 'Milestone reached! Finishing narration…'
          : 'Waiting for simulation…';
    } else if (step.kind === 'timeWarpUntil') {
      primaryLabel = 'Next';
      showPrimary = false;
      if (paused) {
        status = 'Paused';
      } else if (stepConditionMet && mode === 'autoplay' && speechPending) {
        status = 'Milestone reached! Finishing narration…';
      } else if (stepStage === 'preview') {
        status = 'Running live at 100×…';
      } else {
        status = 'Fast-forwarding deterministically…';
      }
    } else if (step.kind === 'manualAssistUntil') {
      primaryLabel = 'Next';
      showPrimary = false;
      if (paused) {
        status = 'Paused';
      } else if (stepConditionMet && mode === 'autoplay' && speechPending) {
        status = 'Milestone reached! Finishing narration…';
      } else {
        status = lastActionLabel
          ? `Manual action: ${lastActionLabel}`
          : 'Waiting for resources to act manually…';
      }
    }

    overlay?.show?.({
      chapterTitle: meta.chapter?.title ?? 'Guided Tour',
      stepNumber: meta.stepNumber,
      totalSteps,
      mode,
      presentation,
      showCursor,
      paused,
      speechSupported: Boolean(speech?.isSupported?.()),
      voiceEnabled,
      speechRate,
      title: step.title ?? '',
      text: step.text ?? '',
      status,
      primaryLabel,
      showPrimary,
      disablePrimary,
      hasNextChapter: hasNextChapter(),
      targetEl: lastTargetEl,
    });
  }

  function finishTutorial() {
    clearPendingTimer();
    cancelSpeech();
    const completedStep = getActiveStep();
    if (completedStep && completedStep.kind !== 'chapter') {
      emit({ type: 'step_end', stepId: completedStep.id ?? `step-${stepIndex}` });
    }
    active = false;
    paused = false;
    stepStage = 'idle';
    overlay?.hide?.();
    ui?.setTutorialActive?.(false);
    ui?.setCinemaMode?.(false);
    emit({ type: 'tutorial_complete' });
  }

  function scheduleCurrentStepWork() {
    clearPendingTimer();
    if (!active || paused) return;
    const step = getActiveStep();
    const timeline = getTutorialTimeline();
    if (!step || !timeline) return;

    const ctx = buildContext(timeline);

    if (step.kind === 'explain') {
      if (mode === 'autoplay') {
        if (stepConditionMet) {
          schedulePostCompletionAdvance(0);
        } else if (speechPending) {
          const minHoldMs = Math.max(0, Math.round(450 * activeStepHoldScale));
          timerId = setTimer(() => {
            timerId = null;
            stepConditionMet = true;
            if (!active || paused) return;
            syncTargetAndOverlay(getTutorialTimeline() ?? timeline);
            if (!speechPending) {
              schedulePostCompletionAdvance(0);
            }
          }, minHoldMs);
        } else {
          const hasExplicitHold =
            presentation === 'cinema' ||
            (step.id && Number.isFinite(stepMinHoldMs?.[step.id]) && stepMinHoldMs[step.id] > 0);
          const delayMs = hasExplicitHold
            ? getRemainingStepHoldMs(step)
            : Math.max(0, Math.round((step.holdMs ?? 3500) * activeStepHoldScale));
          timerId = setTimer(() => {
            timerId = null;
            stepConditionMet = true;
            if (!active || paused) return;
            advanceToNextStep();
          }, delayMs);
        }
      }
      return;
    }

    if (step.kind === 'action') {
      if (step.isDone?.(ctx)) {
        stepConditionMet = true;
        if (stepDoneAtMs === null) {
          stepDoneAtMs = now();
        }
        syncTargetAndOverlay(timeline);
        if (mode === 'autoplay') {
          schedulePostCompletionAdvance();
        } else {
          timerId = setTimer(() => {
            timerId = null;
            if (!active || paused) return;
            advanceToNextStep();
          }, 0);
        }
        return;
      }

      if (mode === 'autoplay' && !stepPerformDispatched) {
        stepPerformDispatched = true;
        const scheduleActionRetry = () => {
          const retryDelayMs = Math.max(80, Math.round(250 * activeStepHoldScale));
          timerId = setTimer(() => {
            timerId = null;
            if (!active || paused) return;
            const latest = getTutorialTimeline();
            if (!latest) return;
            const latestCtx = buildContext(latest);
            if (step.isDone?.(latestCtx)) {
              markPredicateStepMet(latest);
              return;
            }
            if (showCursor) {
              overlay?.pulseCursorClick?.(lastTargetEl);
            }
            step.perform?.(latestCtx);
            runtime.fastForwardTimelineTicks?.(1, tutorialTimelineId);
            const after = getTutorialTimeline();
            if (after && step.isDone?.(buildContext(after))) {
              markPredicateStepMet(after);
              return;
            }
            scheduleActionRetry();
          }, retryDelayMs);
        };

        const dispatchAction = () => {
          if (!active || paused) return;
          const currentTimeline = getTutorialTimeline() ?? timeline;
          const actionCtx = buildContext(currentTimeline);
          if (showCursor) {
            overlay?.pulseCursorClick?.(lastTargetEl);
            emit({
              type: 'cursor_click',
              stepId: step.id ?? `step-${stepIndex}`,
              target: step.target ?? null,
            });
          }
          step.perform?.(actionCtx);
          // Kick a 1-tick deterministic step if the loop hasn't run yet.
          const kickDelayMs = Math.max(0, Math.round(120 * activeStepHoldScale));
          timerId = setTimer(() => {
            timerId = null;
            if (!active || paused) return;
            const latest = getTutorialTimeline();
            if (latest && !step.isDone?.(buildContext(latest))) {
              runtime.fastForwardTimelineTicks?.(1, tutorialTimelineId);
              const afterKick = getTutorialTimeline();
              if (afterKick && !step.isDone?.(buildContext(afterKick))) {
                scheduleActionRetry();
              }
            }
          }, kickDelayMs);
        };

        if (presentation === 'cinema') {
          const glideMs = Math.max(0, Math.round(420 * activeStepHoldScale));
          timerId = setTimer(() => {
            timerId = null;
            dispatchAction();
          }, glideMs);
        } else {
          dispatchAction();
        }
      }
      return;
    }

    if (step.kind === 'waitUntil') {
      if (stepConditionMet || step.predicate?.(ctx)) {
        markPredicateStepMet(timeline);
      }
      return;
    }

    if (step.kind === 'timeWarpUntil') {
      if (stepConditionMet || step.predicate?.(ctx)) {
        markPredicateStepMet(timeline);
        return;
      }

      if (stepStage === 'preview') {
        const previewMs = Math.max(0, Math.round((step.livePreviewMs ?? 1200) * activeStepHoldScale));
        timerId = setTimer(() => {
          timerId = null;
          if (!active || paused) return;
          stepStage = 'warping';
          scheduleCurrentStepWork();
        }, previewMs);
        return;
      }

      if (stepStage === 'warping') {
        const limit = step.maxTicks ?? 600_000;
        if (stepTicksElapsed >= limit) {
          paused = true;
          syncTargetAndOverlay(timeline);
          return;
        }
        const tickIntervalMs = Math.max(0, Math.round(50 * activeStepHoldScale));
        timerId = setTimer(() => {
          timerId = null;
          if (!active || paused) return;
          const latest = getTutorialTimeline();
          if (!latest) return;
          if (step.predicate?.(buildContext(latest))) {
            markPredicateStepMet(latest);
            return;
          }
          const chunk = step.chunkTicks ?? 3600;
          stepTicksElapsed += chunk;
          runtime.fastForwardTimelineTicks?.(chunk, tutorialTimelineId);
          const refreshed = getTutorialTimeline() ?? latest;
          if (step.predicate?.(buildContext(refreshed))) {
            markPredicateStepMet(refreshed);
            return;
          }
          syncTargetAndOverlay(refreshed);
          scheduleCurrentStepWork();
        }, tickIntervalMs);
      }
      return;
    }

    if (step.kind === 'manualAssistUntil') {
      if (stepConditionMet || step.predicate?.(ctx)) {
        markPredicateStepMet(timeline);
        return;
      }
      const limit = step.maxTicks ?? 400_000;
      if (stepTicksElapsed >= limit) {
        paused = true;
        syncTargetAndOverlay(timeline);
        return;
      }
      const assistDelayMs = Math.max(0, Math.round(70 * activeStepHoldScale));
      timerId = setTimer(() => {
        timerId = null;
        if (!active || paused) return;
        const latest = getTutorialTimeline();
        if (!latest) return;
        const latestCtx = buildContext(latest);
        if (step.predicate?.(latestCtx)) {
          markPredicateStepMet(latest);
          return;
        }
        const choice = step.chooseAction?.(latest.state) ?? null;
        if (choice?.action) {
          lastActionLabel = choice.label ?? choice.action.type;
          if (showCursor) {
            overlay?.pulseCursorClick?.(lastTargetEl);
          }
          runtime.dispatch(choice.action, tutorialTimelineId);
          runtime.fastForwardTimelineTicks?.(1, tutorialTimelineId);
          stepTicksElapsed += 1;
        } else {
          lastActionLabel = '';
          const chunk = step.chunkTicks ?? 250;
          runtime.fastForwardTimelineTicks?.(chunk, tutorialTimelineId);
          stepTicksElapsed += chunk;
        }
        const refreshed = getTutorialTimeline() ?? latest;
        if (step.predicate?.(buildContext(refreshed))) {
          markPredicateStepMet(refreshed);
          return;
        }
        syncTargetAndOverlay(refreshed);
        scheduleCurrentStepWork();
      }, assistDelayMs);
    }
  }

  function enterStep(targetIdx) {
    clearPendingTimer();
    const prevStep = getActiveStep();
    if (prevStep && prevStep.kind !== 'chapter') {
      emit({ type: 'step_end', stepId: prevStep.id ?? `step-${stepIndex}` });
    }

    let idx = targetIdx;
    while (idx < steps.length && steps[idx].kind === 'chapter') {
      currentChapter = steps[idx];
      emit({
        type: 'chapter_start',
        chapterId: currentChapter.id,
        title: currentChapter.title,
      });
      idx += 1;
    }

    if (idx >= steps.length) {
      finishTutorial();
      return;
    }

    const timeline = getTutorialTimeline();
    if (!timeline) return;

    stepIndex = idx;
    const step = steps[stepIndex];
    stepBaseline = structuredClone(timeline.state);
    stepTicksElapsed = 0;
    lastActionLabel = '';
    lastRevealedTargetKey = '';
    lastTargetEl = null;
    stepPerformDispatched = false;
    stepDoneAtMs = null;
    stepConditionMet = false;
    stepEnteredAtMs = now();

    if (step.kind === 'explain') {
      stepStage = 'holding';
    } else if (step.kind === 'action') {
      stepStage = 'waiting';
    } else if (step.kind === 'waitUntil') {
      stepStage = 'waiting';
    } else if (step.kind === 'timeWarpUntil') {
      stepStage = 'preview';
    } else if (step.kind === 'manualAssistUntil') {
      stepStage = 'assisting';
    }

    emit({
      type: 'step_start',
      stepId: step.id ?? `step-${stepIndex}`,
      chapterId: currentChapter?.id ?? null,
      kind: step.kind,
      target: step.target ?? null,
      title: step.title ?? '',
      text: step.text ?? '',
    });

    syncTargetAndOverlay(timeline);
    speakCurrentStep();
    scheduleCurrentStepWork();
  }

  function advanceToNextStep() {
    if (!active) return;
    enterStep(stepIndex + 1);
  }

  function start({
    mode: nextMode = 'autoplay',
    timelineName = 'Guided Tour',
    presentation: nextPresentation = 'standard',
    showCursor: nextShowCursor = null,
    voiceEnabled: nextVoiceEnabled = null,
    stepHoldScale: nextHoldScale = null,
    stepMinHoldMs: nextMinHoldMs = null,
  } = {}) {
    if (active) {
      stop();
    }

    presentation = nextPresentation === 'cinema' ? 'cinema' : 'standard';
    showCursor = nextShowCursor === null ? presentation === 'cinema' : Boolean(nextShowCursor);
    mode = presentation === 'cinema' ? 'autoplay' : nextMode === 'interactive' ? 'interactive' : 'autoplay';
    activeStepHoldScale =
      typeof nextHoldScale === 'number' && Number.isFinite(nextHoldScale) && nextHoldScale >= 0
        ? nextHoldScale
        : stepHoldScale;
    if (nextMinHoldMs && typeof nextMinHoldMs === 'object') {
      stepMinHoldMs = { ...nextMinHoldMs };
    }
    if (typeof nextVoiceEnabled === 'boolean') {
      voiceEnabled = nextVoiceEnabled;
    }
    paused = false;
    stepIndex = -1;
    currentChapter = null;
    stepBaseline = null;
    stepStage = 'idle';
    lastRevealedTargetKey = '';
    lastTargetEl = null;

    const beforeSnapshot = runtime?.getSnapshot?.();
    knownTimelineIds = new Set((beforeSnapshot?.timelines ?? []).map((t) => t.id));

    const created = runtime?.createTimeline?.(timelineName);
    active = true;
    ui?.setTutorialActive?.(true);
    ui?.setCinemaMode?.(presentation === 'cinema');

    if (created && typeof created === 'object' && created.id) {
      tutorialTimelineId = created.id;
      pendingTimelineDiscovery = false;
      emit({ type: 'tutorial_start', mode, presentation, timelineName });
      advanceToNextStep();
    } else {
      tutorialTimelineId = null;
      pendingTimelineDiscovery = true;
      emit({ type: 'tutorial_start', mode, presentation, timelineName });
    }
  }

  function stop() {
    if (!active) return;
    clearPendingTimer();
    cancelSpeech();
    const prevStep = getActiveStep();
    if (prevStep && prevStep.kind !== 'chapter') {
      emit({ type: 'step_end', stepId: prevStep.id ?? `step-${stepIndex}` });
    }
    active = false;
    paused = false;
    stepStage = 'idle';
    pendingTimelineDiscovery = false;
    overlay?.hide?.();
    ui?.setTutorialActive?.(false);
    ui?.setCinemaMode?.(false);
    emit({ type: 'tutorial_stop' });
  }

  function pause() {
    if (!active || paused) return;
    paused = true;
    clearPendingTimer();
    cancelSpeech();
    const timeline = getTutorialTimeline();
    if (timeline) {
      syncTargetAndOverlay(timeline);
    }
    emit({ type: 'tutorial_pause' });
  }

  function resume() {
    if (!active || !paused) return;
    paused = false;
    const timeline = getTutorialTimeline();
    if (timeline) {
      syncTargetAndOverlay(timeline);
    }
    speakCurrentStep();
    scheduleCurrentStepWork();
    emit({ type: 'tutorial_resume' });
  }

  function togglePause() {
    if (paused) {
      resume();
    } else {
      pause();
    }
  }

  function setMode(nextMode) {
    const normalized = nextMode === 'autoplay' ? 'autoplay' : 'interactive';
    if (mode === normalized) return;
    mode = normalized;
    if (!active) return;
    const timeline = getTutorialTimeline();
    if (timeline) {
      syncTargetAndOverlay(timeline);
    }
    if (!paused) {
      scheduleCurrentStepWork();
    }
    emit({ type: 'tutorial_mode', mode });
  }

  function toggleMode() {
    setMode(mode === 'interactive' ? 'autoplay' : 'interactive');
  }

  function setVoiceEnabled(enabled) {
    const next = Boolean(enabled);
    if (voiceEnabled === next) return;
    voiceEnabled = next;
    onVoiceChange?.(voiceEnabled);
    if (!active) return;
    if (!paused) {
      if (voiceEnabled) {
        speakCurrentStep();
      } else {
        cancelSpeech();
        if (canAutoAdvanceNow()) {
          schedulePostCompletionAdvance(0);
        } else {
          scheduleCurrentStepWork();
        }
      }
    }
    const timeline = getTutorialTimeline();
    if (timeline) {
      syncTargetAndOverlay(timeline);
    }
    emit({ type: 'tutorial_voice', voiceEnabled });
  }

  function toggleVoice() {
    setVoiceEnabled(!voiceEnabled);
  }

  function setSpeechRate(rate) {
    const safeRate = SPEECH_RATE_OPTIONS.includes(rate) ? rate : DEFAULT_SPEECH_RATE;
    if (speechRate === safeRate) return;
    speechRate = safeRate;
    onSpeechRateChange?.(speechRate);
    if (!active) return;
    if (!paused && voiceEnabled) {
      speakCurrentStep();
    }
    const timeline = getTutorialTimeline();
    if (timeline) {
      syncTargetAndOverlay(timeline);
    }
    emit({ type: 'tutorial_speech_rate', speechRate });
  }

  function doActionForMe() {
    if (!active) return;
    const step = getActiveStep();
    const timeline = getTutorialTimeline();
    if (!step || !timeline) return;

    if (step.kind === 'explain') {
      advanceToNextStep();
      return;
    }

    if (step.kind === 'action') {
      const ctx = buildContext(timeline);
      if (step.isDone?.(ctx)) {
        advanceToNextStep();
        return;
      }
      stepPerformDispatched = true;
      step.perform?.(ctx);
      runtime.fastForwardTimelineTicks?.(1, tutorialTimelineId);
      const updated = getTutorialTimeline();
      if (updated && step.isDone?.(buildContext(updated))) {
        advanceToNextStep();
      }
    }
  }

  function next() {
    doActionForMe();
  }

  function skipChapter() {
    if (!active) return;
    cancelSpeech();
    const nextChapterEntry = chapters.find((entry) => entry.index > stepIndex);
    if (!nextChapterEntry) {
      finishTutorial();
      return;
    }

    const timeline = getTutorialTimeline();
    if (timeline) {
      if (timeline.state?.meta?.activeChallenge && nextChapterEntry.step.id !== 'act-7-challenges') {
        runtime.dispatch({ type: 'ABANDON_CHALLENGE' }, tutorialTimelineId);
      }
      if ((timeline.speed ?? 1) < 100) {
        runtime.setTimelineSpeed(100, tutorialTimelineId);
      }
      if (nextChapterEntry.step.id !== 'act-1-first-steps') {
        runtime.setAllAutoplay(true, tutorialTimelineId);
      }
    }

    enterStep(nextChapterEntry.index);
  }

  function onSnapshot(snapshot) {
    if (!active) return;

    if (pendingTimelineDiscovery && Array.isArray(snapshot?.timelines)) {
      const discovered = snapshot.timelines.find((t) => !knownTimelineIds.has(t.id)) ?? null;
      if (discovered) {
        tutorialTimelineId = discovered.id;
        pendingTimelineDiscovery = false;
        if (snapshot.activeTimelineId !== tutorialTimelineId) {
          runtime?.selectTimeline?.(tutorialTimelineId);
        }
        advanceToNextStep();
      }
      return;
    }

    const timeline = getTutorialTimeline(snapshot);
    if (!timeline) {
      stop();
      return;
    }

    const step = getActiveStep();
    if (!step) return;

    const ctx = buildContext(timeline);
    if (step.kind === 'action' && step.isDone?.(ctx)) {
      stepConditionMet = true;
      syncTargetAndOverlay(timeline);
      if (!paused && timerId === null) {
        if (mode === 'autoplay') {
          schedulePostCompletionAdvance();
        } else {
          timerId = setTimer(() => {
            timerId = null;
            if (!active || paused) return;
            advanceToNextStep();
          }, 0);
        }
      }
      return;
    }

    if (
      (step.kind === 'waitUntil' || step.kind === 'timeWarpUntil' || step.kind === 'manualAssistUntil') &&
      (stepConditionMet || step.predicate?.(ctx))
    ) {
      if (!stepConditionMet) {
        markPredicateStepMet(timeline);
      } else {
        syncTargetAndOverlay(timeline);
        if (canAutoAdvanceNow() && timerId === null) {
          schedulePostCompletionAdvance();
        }
      }
      return;
    }

    syncTargetAndOverlay(timeline);
  }

  function onRendered(snapshot) {
    if (!active || !overlay?.isVisible?.()) return;
    const timeline = getTutorialTimeline(snapshot);
    const step = getActiveStep();
    if (!timeline || !step) return;

    const effectiveTarget = resolveEffectiveTarget(step, timeline);
    if (effectiveTarget) {
      const targetEl = ui?.getTutorialTarget?.(effectiveTarget) ?? null;
      if (targetEl) {
        lastTargetEl = targetEl;
      }
      overlay?.syncPosition?.(lastTargetEl);
    }
  }

  function setStepMinHoldMs(map) {
    stepMinHoldMs = map && typeof map === 'object' ? { ...map } : {};
  }

  return {
    start,
    stop,
    pause,
    resume,
    togglePause,
    setMode,
    toggleMode,
    setVoiceEnabled,
    toggleVoice,
    setSpeechRate,
    setStepMinHoldMs,
    next,
    doActionForMe,
    skipChapter,
    onSnapshot,
    onRendered,
    isActive: () => active,
    getState: () => ({
      active,
      mode,
      presentation,
      showCursor,
      paused,
      voiceEnabled,
      speechRate,
      timelineId: tutorialTimelineId,
      stepIndex,
      stepId: getActiveStep()?.id ?? null,
      chapterId: currentChapter?.id ?? null,
      stepStage,
    }),
  };
}
