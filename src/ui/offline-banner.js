import {
  ACHIEVEMENTS,
  BUILDINGS,
  DOCTRINES,
  EXPEDITIONS,
  JOBS,
  POLITIES,
  RECIPES,
  RESOURCES,
  SPACE_MISSIONS,
  TECHNOLOGIES,
  UPGRADES,
} from '../engine/definitions.js';
import { DEFAULT_TIMELINE_SPEED } from '../runtime/manager.js';
import { el, formatSignedDelta, integerFormatter, preciseAmountFormatter } from './dom.js';
import { formatDuration } from './format.js';

/**
 * Create the collapsible/dismissible offline progress summary banner.
 */
export function createOfflineBanner() {
  const banner = el('section', 'offline-banner');
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.setAttribute('aria-label', 'Offline progress summary');
  banner.hidden = true;

  const header = el('div', 'offline-banner-header');
  const titleGroup = el('div', 'offline-banner-title-group');
  const title = el('h2', 'offline-banner-title', 'Welcome back');
  const durationEl = el('span', 'offline-banner-duration', '');
  titleGroup.append(title, durationEl);

  const dismissBtn = el('button', 'offline-banner-dismiss', 'Dismiss');
  dismissBtn.type = 'button';
  dismissBtn.setAttribute('aria-label', 'Dismiss offline summary');

  header.append(titleGroup, dismissBtn);

  const timelineList = el('div', 'offline-timeline-list');
  banner.append(header, timelineList);

  function hideOfflineSummary() {
    banner.hidden = true;
  }

  dismissBtn.addEventListener('click', hideOfflineSummary);

  function showOfflineSummary(report) {
    if (!report || !Array.isArray(report.timelines) || report.timelines.length === 0) {
      return;
    }

    durationEl.textContent = `Away for ${formatDuration(report.elapsedSeconds)}`;

    const items = [];
    for (const entry of report.timelines) {
      const item = el('div', 'offline-timeline-item');
      if (entry.id === report.activeTimelineId) {
        item.classList.add('is-active');
      }

      const itemHeader = el('div', 'offline-timeline-header');
      const itemName = el('span', 'offline-timeline-name', entry.name);
      const speed = entry.speed ?? DEFAULT_TIMELINE_SPEED;
      const simText =
        speed > 1
          ? `${speed}× · ${formatDuration(entry.simulatedSeconds)} simulated`
          : `${formatDuration(entry.simulatedSeconds)} simulated`;
      const itemMeta = el('span', 'offline-timeline-meta', simText);
      itemHeader.append(itemName, itemMeta);
      item.append(itemHeader);

      const resourceChips = [];
      for (const resourceId of Object.keys(RESOURCES)) {
        const delta = entry.resourceDeltas?.[resourceId] ?? 0;
        if (Math.abs(delta) <= 1e-6) continue;
        const def = RESOURCES[resourceId];
        const chip = el(
          'span',
          `offline-chip ${delta >= 0 ? 'is-positive' : 'is-negative'}`,
          formatSignedDelta(delta, def),
        );
        resourceChips.push(chip);
      }

      if (resourceChips.length > 0) {
        const resRow = el('div', 'offline-chip-row');
        resRow.append(...resourceChips);
        item.append(resRow);
      }

      const actionChips = [];
      if (entry.eraBefore && entry.eraAfter && entry.eraBefore.id !== entry.eraAfter.id) {
        const beforeShort = entry.eraBefore.label?.split(' · ')[0] ?? entry.eraBefore.name;
        actionChips.push(
          el('span', 'offline-chip is-milestone', `${beforeShort} → ${entry.eraAfter.label}`),
        );
      }
      for (const achId of entry.achievementsUnlocked ?? []) {
        const name = ACHIEVEMENTS[achId]?.name ?? achId;
        actionChips.push(el('span', 'offline-chip is-milestone', `Achievement: ${name}`));
      }
      for (const [buildingId, count] of Object.entries(entry.buildings ?? {})) {
        if (count > 0) {
          const name = BUILDINGS[buildingId]?.name ?? buildingId;
          actionChips.push(el('span', 'offline-chip is-action', `+${integerFormatter.format(count)} ${name}`));
        }
      }
      for (const techId of entry.technologies ?? []) {
        const name = TECHNOLOGIES[techId]?.name ?? techId;
        actionChips.push(el('span', 'offline-chip is-action', `Researched ${name}`));
      }
      for (const missionId of entry.spaceMissions ?? []) {
        const name = SPACE_MISSIONS[missionId]?.name ?? missionId;
        actionChips.push(el('span', 'offline-chip is-action', `Completed ${name}`));
      }
      for (const upgradeId of entry.upgrades ?? []) {
        const name = UPGRADES[upgradeId]?.name ?? upgradeId;
        actionChips.push(el('span', 'offline-chip is-action', `Upgraded ${name}`));
      }
      for (const [jobId, delta] of Object.entries(entry.jobs ?? {})) {
        if (delta !== 0) {
          const name = JOBS[jobId]?.name ?? jobId;
          const sign = delta > 0 ? '+' : '−';
          actionChips.push(
            el('span', 'offline-chip is-action', `${sign}${integerFormatter.format(Math.abs(delta))} ${name}`),
          );
        }
      }
      for (const [recipeId, count] of Object.entries(entry.recipes ?? {})) {
        if (count > 0) {
          const name = RECIPES[recipeId]?.name ?? recipeId;
          actionChips.push(
            el('span', 'offline-chip is-action', `${name} ×${integerFormatter.format(count)}`),
          );
        }
      }
      for (const [expeditionId, count] of Object.entries(entry.expeditions ?? {})) {
        if (count > 0) {
          const name = EXPEDITIONS[expeditionId]?.name ?? expeditionId;
          actionChips.push(
            el('span', 'offline-chip is-action', `${name} ×${integerFormatter.format(count)}`),
          );
        }
      }
      for (const doctrineId of entry.doctrines ?? []) {
        const name = DOCTRINES[doctrineId]?.name ?? doctrineId;
        actionChips.push(el('span', 'offline-chip is-action', `Adopted ${name}`));
      }
      for (const polityId of entry.polities ?? []) {
        const name = POLITIES[polityId]?.name ?? polityId;
        actionChips.push(el('span', 'offline-chip is-action', `Discovered ${name}`));
      }
      for (const [polityId, count] of Object.entries(entry.embassies ?? {})) {
        if (count > 0) {
          const name = POLITIES[polityId]?.name ?? polityId;
          actionChips.push(
            el('span', 'offline-chip is-action', `+${integerFormatter.format(count)} ${name} Embassy`),
          );
        }
      }
      for (const [polityId, count] of Object.entries(entry.trades ?? {})) {
        if (count > 0) {
          const name = POLITIES[polityId]?.name ?? polityId;
          actionChips.push(
            el('span', 'offline-chip is-action', `Traded ${name} ×${integerFormatter.format(count)}`),
          );
        }
      }
      if ((entry.festivals ?? 0) > 0) {
        actionChips.push(
          el(
            'span',
            'offline-chip is-action',
            `Festivals ×${integerFormatter.format(entry.festivals)}`,
          ),
        );
      }
      if ((entry.devotionGained ?? 0) > 1e-6) {
        actionChips.push(
          el(
            'span',
            'offline-chip is-positive',
            `+${preciseAmountFormatter.format(entry.devotionGained)} Devotion`,
          ),
        );
      }

      if (actionChips.length > 0) {
        const actionRow = el('div', 'offline-chip-row offline-actions-row');
        actionRow.append(...actionChips);
        item.append(actionRow);
      }

      if (resourceChips.length === 0 && actionChips.length === 0) {
        item.append(el('p', 'offline-empty', 'No changes while away'));
      }

      items.push(item);
    }

    timelineList.replaceChildren(...items);
    banner.hidden = false;
  }

  return {
    element: banner,
    showOfflineSummary,
    hideOfflineSummary,
    isOpen: () => !banner.hidden,
  };
}
