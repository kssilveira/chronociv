import { formatDuration } from './format.js';
import {
  createAutoToggle,
  createIconElement,
  el,
  formatRequirementText,
  setTooltipStatus,
  setTutorialTarget,
} from './dom.js';

/**
 * Create a standardized action card (recipe, technology, upgrade, or expedition)
 * with tooltip metadata, progress bar, optional completion badge, and autoplay toggle.
 */
export function createActionCard({
  def,
  cardClass,
  tutorialPrefix = null,
  iconId = null,
  effectText,
  costText,
  autoAriaLabel,
  statusBadgeText = null,
  completedStatusText = null,
  completedClass = null,
  onAction,
  onToggleAuto,
}) {
  const card = el('div', cardClass);
  if (tutorialPrefix) {
    setTutorialTarget(card, `${tutorialPrefix}-card:${def.id}`);
  }
  card.dataset.tooltip = def.description;
  card.dataset.tooltipEffect = effectText;
  card.dataset.tooltipCost = costText;
  setTooltipStatus(card, 'Ready in —', 'muted');

  const button = el('button', 'action-btn building-btn');
  button.type = 'button';
  if (tutorialPrefix) {
    setTutorialTarget(button, `${tutorialPrefix}:${def.id}`);
  }

  const cardHeader = el('div', 'building-header');
  const cardTitle = el('span', 'btn-title', def.name);
  const cardIcon = iconId ? createIconElement(iconId, 'card-icon') : null;
  let titleSlot = cardTitle;
  if (cardIcon) {
    const titleGroup = el('div', 'card-title-group');
    titleGroup.append(cardIcon, cardTitle);
    titleSlot = titleGroup;
  }
  let statusBadge = null;
  if (statusBadgeText) {
    statusBadge = el('span', 'status-pill status-complete', statusBadgeText);
    statusBadge.hidden = true;
    cardHeader.append(titleSlot, statusBadge);
  } else {
    cardHeader.append(titleSlot);
  }

  button.append(cardHeader);
  button.addEventListener('click', () => {
    onAction?.(def.id);
  });

  const progressTrack = el('div', 'building-progress-track');
  progressTrack.setAttribute('aria-hidden', 'true');
  const progressFill = el('div', 'building-progress-fill');
  progressTrack.append(progressFill);

  const mainRow = el('div', 'card-main-row');
  const { label: autoToggle, checkbox: autoCheckbox } = createAutoToggle(
    autoAriaLabel,
    (checked) => onToggleAuto?.(def.id, checked),
  );
  if (tutorialPrefix) {
    setTutorialTarget(autoToggle, `auto:${tutorialPrefix}:${def.id}`);
  }
  mainRow.append(button, autoToggle);

  card.append(mainRow, progressTrack);

  return {
    def,
    card,
    button,
    statusBadge,
    completedClass,
    completedLabel: completedStatusText ?? statusBadgeText,
    progressFill,
    autoToggle,
    autoCheckbox,
    hideWhenFiltered: false,
  };
}

/**
 * Update an action card's disabled state, progress bar, visibility flag, tooltip status,
 * and autoplay toggle in place.
 */
export function updateActionCard(
  card,
  {
    unlocked,
    completed = false,
    actionable = false,
    hasRoom = true,
    fullLabel = 'Storage full',
    afford = null,
    progress = 0,
    speed = 1,
    autoEnabled = false,
  },
) {
  if (card.statusBadge) {
    card.statusBadge.hidden = !completed;
  }
  if (card.completedClass) {
    card.card.classList.toggle(card.completedClass, completed);
  }
  card.card.classList.toggle('is-locked', !completed && !unlocked);

  if (completed) {
    card.hideWhenFiltered = true;
    card.button.disabled = true;
    card.button.classList.remove('is-affordable');
    card.progressFill.style.width = '0%';
    card.progressFill.classList.remove('is-ready', 'is-waiting', 'is-capped');
    setTooltipStatus(card.card, card.completedLabel ?? 'Complete', 'ready');
  } else if (!unlocked) {
    card.hideWhenFiltered = true;
    card.button.disabled = true;
    card.button.classList.remove('is-affordable');
    card.progressFill.style.width = '0%';
    card.progressFill.classList.remove('is-ready', 'is-waiting', 'is-capped');
    setTooltipStatus(card.card, formatRequirementText(card.def.requires), 'muted');
  } else {
    card.hideWhenFiltered = !hasRoom;
    card.button.disabled = !actionable;
    card.button.classList.toggle('is-affordable', actionable);

    card.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
    card.progressFill.classList.toggle('is-ready', actionable);
    card.progressFill.classList.toggle('is-waiting', !actionable && afford?.status === 'waiting');
    card.progressFill.classList.toggle('is-capped', !hasRoom || afford?.status === 'capped');

    if (!hasRoom) {
      setTooltipStatus(card.card, fullLabel, 'capped');
    } else if (afford?.status === 'ready') {
      setTooltipStatus(card.card, 'Ready', 'ready');
    } else if (afford?.status === 'waiting') {
      setTooltipStatus(card.card, `Ready in ${formatDuration(afford.seconds / speed)}`, 'waiting');
    } else if (afford?.status === 'capped') {
      setTooltipStatus(card.card, 'Exceeds cap', 'capped');
    } else {
      setTooltipStatus(card.card, 'Ready in —', 'muted');
    }
  }

  card.autoCheckbox.checked = autoEnabled;
  card.autoToggle.classList.toggle('is-auto', autoEnabled);
  card.card.classList.toggle('is-auto', autoEnabled);
}
