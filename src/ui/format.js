const compactIntegerFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

const compactLargeFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * Format a numeric value into a compact integer or SI-style shorthand string.
 */
export function formatCompact(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '0';
  }

  const normalized = Object.is(value, -0) || Math.abs(value) < 0.5 ? 0 : Math.round(value);
  if (Math.abs(normalized) >= 1000) {
    return compactLargeFormatter.format(normalized);
  }
  return compactIntegerFormatter.format(normalized);
}

/**
 * Format a duration in seconds into a compact human-readable countdown string.
 */
export function formatDuration(seconds) {
  if (seconds === null || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }

  const totalSeconds = Math.ceil(seconds);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }

  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${minutes}m ${String(secs).padStart(2, '0')}s`;
  }

  if (totalSeconds < 86400) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
}

/**
 * Format elapsed simulation seconds (floored) into a compact human-readable duration string.
 */
export function formatElapsed(seconds) {
  if (seconds === null || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }

  const totalSeconds = Math.floor(seconds);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }

  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${minutes}m ${String(secs).padStart(2, '0')}s`;
  }

  if (totalSeconds < 86400) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }

  const totalDays = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  if (totalDays < 365) {
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${totalDays}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
  }

  const years = Math.floor(totalDays / 365);
  const days = totalDays % 365;
  return `${compactIntegerFormatter.format(years)}y ${days}d ${String(hours).padStart(2, '0')}h`;
}

/**
 * Format an in-game clock object as a full or compact calendar date.
 */
export function formatGameDate(clock, { compact = false } = {}) {
  if (!clock || typeof clock.year !== 'number' || !Number.isFinite(clock.year)) {
    return '—';
  }
  const yearText = compactIntegerFormatter.format(clock.year);
  if (compact) {
    return `Y${yearText} · ${clock.seasonShortName} ${clock.dayOfSeason}`;
  }
  return `Year ${yearText} · ${clock.seasonName} ${clock.dayOfSeason}`;
}
