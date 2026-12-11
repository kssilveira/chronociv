import {
  DEFAULT_TUTORIAL_SPEECH_RATE,
  TUTORIAL_SPEECH_RATE_OPTIONS,
} from '../runtime/storage.js';

export const DEFAULT_SPEECH_RATE = DEFAULT_TUTORIAL_SPEECH_RATE;
export const SPEECH_RATE_OPTIONS = TUTORIAL_SPEECH_RATE_OPTIONS;

/**
 * Format a tutorial step's title and body copy into a natural spoken narration string.
 */
export function formatStepNarration(step) {
  if (!step || typeof step !== 'object') return '';
  const title = typeof step.title === 'string' ? step.title.trim() : '';
  const text = typeof step.text === 'string' ? step.text.trim() : '';
  if (title && text) {
    const separator = /[.!?]$/.test(title) ? ' ' : '. ';
    return `${title}${separator}${text}`;
  }
  return title || text;
}

/**
 * Wrap the browser Web Speech API (`speechSynthesis`) for tutorial narration
 * with rate control, cancellation safety, and fallback timers.
 */
export function createTutorialSpeech({
  synth = globalThis.window?.speechSynthesis ?? globalThis.speechSynthesis ?? null,
  Utterance = globalThis.SpeechSynthesisUtterance ??
    globalThis.window?.SpeechSynthesisUtterance ??
    null,
  navigatorRef = globalThis.navigator ?? null,
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id),
} = {}) {
  let speakToken = 0;
  let fallbackTimerId = null;
  let preferredVoice = null;

  function isSupported() {
    return Boolean(
      synth &&
        typeof synth.speak === 'function' &&
        typeof synth.cancel === 'function' &&
        typeof Utterance === 'function',
    );
  }

  function pickVoice() {
    if (!synth || typeof synth.getVoices !== 'function') {
      preferredVoice = null;
      return null;
    }
    let voices = [];
    try {
      voices = synth.getVoices() ?? [];
    } catch {
      voices = [];
    }
    if (!Array.isArray(voices) || voices.length === 0) {
      preferredVoice = null;
      return null;
    }

    const navLang = typeof navigatorRef?.language === 'string' ? navigatorRef.language.toLowerCase() : 'en';
    const langPrefix = navLang.split('-')[0] || 'en';
    const match =
      voices.find((v) => v?.localService === true && v?.lang?.toLowerCase?.().startsWith(navLang)) ??
      voices.find((v) => v?.localService === true && v?.lang?.toLowerCase?.().startsWith(langPrefix)) ??
      voices.find((v) => v?.lang?.toLowerCase?.().startsWith(langPrefix)) ??
      voices.find((v) => v?.localService === true && v?.lang?.toLowerCase?.().startsWith('en')) ??
      voices.find((v) => v?.lang?.toLowerCase?.().startsWith('en')) ??
      null;
    preferredVoice = match;
    return match;
  }

  function refreshVoice() {
    pickVoice();
  }

  if (isSupported()) {
    pickVoice();
    synth.addEventListener?.('voiceschanged', refreshVoice);
  }

  function clearFallbackTimer() {
    if (fallbackTimerId !== null) {
      clearTimer(fallbackTimerId);
      fallbackTimerId = null;
    }
  }

  function cancel() {
    speakToken += 1;
    clearFallbackTimer();
    if (synth && typeof synth.cancel === 'function') {
      try {
        synth.cancel();
      } catch {
        // Ignore browser speech synthesis cancellation failures.
      }
    }
  }

  function speak(text, { rate = DEFAULT_SPEECH_RATE, onEnd = null } = {}) {
    cancel();
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!isSupported() || !trimmed) {
      return false;
    }

    const safeRate = SPEECH_RATE_OPTIONS.includes(rate) ? rate : DEFAULT_SPEECH_RATE;
    const token = speakToken;
    let finished = false;

    const finish = () => {
      if (finished || token !== speakToken) return;
      finished = true;
      clearFallbackTimer();
      onEnd?.();
    };

    const utterance = new Utterance(trimmed);
    utterance.rate = safeRate;
    const voice = preferredVoice ?? pickVoice();
    if (voice) {
      utterance.voice = voice;
    }
    utterance.onend = finish;
    utterance.onerror = finish;

    const fallbackDelayMs = Math.max(4000, Math.ceil((trimmed.length / 8 / safeRate) * 1000) + 4000);
    fallbackTimerId = setTimer(finish, fallbackDelayMs);

    try {
      synth.speak(utterance);
    } catch {
      finish();
      return false;
    }
    return true;
  }

  function destroy() {
    cancel();
    synth?.removeEventListener?.('voiceschanged', refreshVoice);
  }

  return {
    isSupported,
    speak,
    cancel,
    destroy,
  };
}
