import { formatStepNarration } from './speech.js';

const VALID_TUTORIAL_MODES = new Set(['cinema', 'autoplay', 'interactive']);

function parseBooleanFlag(raw, defaultValue) {
  if (raw === null || raw === undefined || raw === '') {
    return defaultValue;
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') {
    return false;
  }
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') {
    return true;
  }
  return defaultValue;
}

/**
 * Parse `?tutorial=...` URL query parameters into normalized tutorial & cinema options.
 */
export function parseTutorialUrlOptions(search = '') {
  const query = typeof search === 'string' ? search.replace(/^\?/, '') : '';
  const params = new URLSearchParams(query);

  const rawTutorial = params.get('tutorial')?.trim().toLowerCase() ?? '';
  const tutorial = VALID_TUTORIAL_MODES.has(rawTutorial) ? rawTutorial : null;

  const rawActs = params.get('acts')?.trim() ?? '';
  const acts = rawActs.length > 0 ? rawActs : null;

  const rawHoldScale = params.get('holdScale') ?? params.get('stepHoldScale');
  let holdScale = 1;
  if (rawHoldScale !== null && rawHoldScale !== '') {
    const parsed = Number(rawHoldScale);
    if (Number.isFinite(parsed) && parsed > 0) {
      holdScale = Math.min(5, Math.max(0.05, parsed));
    }
  }

  const rawVoice = params.get('voice');
  const voice = rawVoice === null ? null : parseBooleanFlag(rawVoice, false);

  const autoStart = parseBooleanFlag(params.get('autostart') ?? params.get('autoStart'), true);
  const cursor = parseBooleanFlag(params.get('cursor'), true);

  return {
    tutorial,
    acts,
    holdScale,
    voice,
    autoStart,
    cursor,
  };
}

/**
 * Filter a tutorial script down to specific 1-based Act numbers, ranges (e.g. `1-2`),
 * or chapter IDs (e.g. `act-1-first-steps`).
 */
export function filterTutorialScriptByActs(steps, actsSpec) {
  if (!Array.isArray(steps)) {
    return [];
  }
  if (!actsSpec || typeof actsSpec !== 'string' || actsSpec.trim() === '') {
    return steps;
  }

  const chapterGroups = [];
  let currentGroup = null;

  for (const step of steps) {
    if (step?.kind === 'chapter') {
      currentGroup = {
        index: chapterGroups.length + 1,
        chapter: step,
        items: [step],
      };
      chapterGroups.push(currentGroup);
    } else if (currentGroup) {
      currentGroup.items.push(step);
    }
  }

  if (chapterGroups.length === 0) {
    return steps;
  }

  const selectedIndices = new Set();
  const tokens = actsSpec
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      const low = Math.min(start, end);
      const high = Math.max(start, end);
      for (const group of chapterGroups) {
        if (group.index >= low && group.index <= high) {
          selectedIndices.add(group.index);
        }
      }
      continue;
    }

    if (/^\d+$/.test(token)) {
      const idx = Number(token);
      if (idx >= 1 && idx <= chapterGroups.length) {
        selectedIndices.add(idx);
      }
      continue;
    }

    const lowered = token.toLowerCase();
    for (const group of chapterGroups) {
      if (String(group.chapter?.id ?? '').toLowerCase() === lowered) {
        selectedIndices.add(group.index);
      }
    }
  }

  if (selectedIndices.size === 0) {
    const available = chapterGroups.map((g) => `${g.index}:${g.chapter?.id ?? ''}`).join(', ');
    throw new Error(`No tutorial acts matched "${actsSpec}". Available acts: ${available}`);
  }

  const filtered = [];
  for (const group of chapterGroups) {
    if (selectedIndices.has(group.index)) {
      filtered.push(...group.items);
    }
  }
  return filtered;
}

/**
 * Format milliseconds into a YouTube chapter timestamp (`MM:SS` or `H:MM:SS`).
 */
export function formatYouTubeTimestamp(ms) {
  const totalSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Format recorded chapters into YouTube chapter marker lines (`00:00 Title`).
 */
export function formatYouTubeChapters(chapters) {
  if (!Array.isArray(chapters) || chapters.length === 0) {
    return '';
  }

  let prevSeconds = 0;
  const lines = [];

  for (let i = 0; i < chapters.length; i += 1) {
    const chapter = chapters[i];
    const title = String(chapter?.title ?? `Chapter ${i + 1}`).trim();
    const rawSeconds = i === 0 ? 0 : Math.max(0, Math.floor((Number(chapter?.startMs) || 0) / 1000));
    const clampedSeconds = i === 0 ? 0 : Math.max(prevSeconds, rawSeconds);
    prevSeconds = clampedSeconds;
    lines.push(`${formatYouTubeTimestamp(clampedSeconds * 1000)} ${title}`);
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Format milliseconds into a SubRip timestamp (`HH:MM:SS,mmm`).
 */
export function formatSrtTimestamp(ms) {
  const clamped = Math.max(0, Math.round(Number(ms) || 0));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1000);
  const millis = clamped % 1000;

  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(seconds).padStart(2, '0')},` +
    `${String(millis).padStart(3, '0')}`
  );
}

/**
 * Wrap caption text cleanly at word boundaries to keep subtitles readable.
 */
export function wrapCaptionText(text, maxLineChars = 64) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (maxLineChars <= 0 || normalized.length <= maxLineChars) {
    return normalized;
  }

  const words = normalized.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if (current.length + 1 + word.length <= maxLineChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.join('\n');
}

/**
 * Format recorded tutorial step entries into a SubRip (`.srt`) subtitle file string.
 */
export function formatSrtCaptions(steps, { maxLineChars = 64, minCueDurationMs = 250 } = {}) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return '';
  }

  const cues = [];
  let prevEndMs = 0;

  for (const entry of steps) {
    const narration = String(entry?.narration || formatStepNarration(entry)).trim();
    if (!narration) continue;

    const rawStart = Math.max(0, Math.round(Number(entry?.startMs) || 0));
    const startMs = Math.max(prevEndMs, rawStart);
    const rawEnd = Math.round(Number(entry?.endMs) || startMs + minCueDurationMs);
    const endMs = Math.max(startMs + minCueDurationMs, rawEnd);
    prevEndMs = endMs;

    const wrapped = wrapCaptionText(narration, maxLineChars);
    const index = cues.length + 1;
    cues.push(
      `${index}\n${formatSrtTimestamp(startMs)} --> ${formatSrtTimestamp(endMs)}\n${wrapped}`,
    );
  }

  return cues.length > 0 ? `${cues.join('\n\n')}\n` : '';
}

/**
 * Record chapter and step elapsed timestamps from `createTutorialDirector` events
 * so Cinema Mode and recording scripts can export `chapters.txt` and `captions.srt`.
 */
export function createCinemaTimelineRecorder({ now = () => Date.now() } = {}) {
  let startedAtMs = null;
  let endedAtMs = null;
  let chapters = [];
  let steps = [];
  let activeChapter = null;
  let activeStep = null;

  function resolveTimestamp(event) {
    return typeof event?.timestampMs === 'number' && Number.isFinite(event.timestampMs)
      ? event.timestampMs
      : now();
  }

  function toElapsed(ts) {
    if (startedAtMs === null) {
      startedAtMs = ts;
    }
    return Math.max(0, Math.round(ts - startedAtMs));
  }

  function closeActiveStep(relMs) {
    if (!activeStep) return;
    activeStep.endMs = Math.max(activeStep.startMs, relMs);
    activeStep = null;
  }

  function closeActiveChapter(relMs) {
    if (!activeChapter) return;
    activeChapter.endMs = Math.max(activeChapter.startMs, relMs);
    activeChapter = null;
  }

  function reset() {
    startedAtMs = null;
    endedAtMs = null;
    chapters = [];
    steps = [];
    activeChapter = null;
    activeStep = null;
  }

  function handleEvent(event) {
    if (!event || typeof event !== 'object') return;
    const ts = resolveTimestamp(event);

    if (event.type === 'tutorial_start') {
      reset();
      startedAtMs = ts;
      return;
    }

    const relMs = toElapsed(ts);

    if (event.type === 'chapter_start') {
      closeActiveChapter(relMs);
      const entry = {
        id: event.chapterId ?? `chapter-${chapters.length + 1}`,
        title: event.title ?? '',
        startMs: chapters.length === 0 ? 0 : relMs,
        endMs: null,
      };
      chapters.push(entry);
      activeChapter = entry;
      return;
    }

    if (event.type === 'step_start') {
      closeActiveStep(relMs);
      const entry = {
        id: event.stepId ?? `step-${steps.length + 1}`,
        kind: event.kind ?? 'explain',
        target: event.target ?? null,
        chapterId: event.chapterId ?? activeChapter?.id ?? null,
        title: event.title ?? '',
        text: event.text ?? '',
        narration: formatStepNarration({ title: event.title ?? '', text: event.text ?? '' }),
        startMs: relMs,
        endMs: null,
      };
      steps.push(entry);
      activeStep = entry;
      return;
    }

    if (event.type === 'step_end') {
      closeActiveStep(relMs);
      return;
    }

    if (event.type === 'tutorial_complete' || event.type === 'tutorial_stop') {
      closeActiveStep(relMs);
      closeActiveChapter(relMs);
      endedAtMs = ts;
    }
  }

  function getRecording() {
    const currentElapsed =
      startedAtMs === null
        ? 0
        : endedAtMs !== null
          ? Math.max(0, Math.round(endedAtMs - startedAtMs))
          : Math.max(0, Math.round(now() - startedAtMs));

    const chapterSnapshots = chapters.map((ch) => ({
      ...ch,
      endMs: ch.endMs !== null ? ch.endMs : Math.max(ch.startMs, currentElapsed),
    }));

    const stepSnapshots = steps.map((st) => ({
      ...st,
      endMs: st.endMs !== null ? st.endMs : Math.max(st.startMs, currentElapsed),
    }));

    return {
      startedAtMs,
      endedAtMs,
      durationMs: currentElapsed,
      chapters: chapterSnapshots,
      steps: stepSnapshots,
    };
  }

  return {
    reset,
    handleEvent,
    getRecording,
    getChaptersText: () => formatYouTubeChapters(getRecording().chapters),
    getSrtText: (options) => formatSrtCaptions(getRecording().steps, options),
  };
}
