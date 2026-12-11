import { RESOURCES } from '../../engine/definitions.js';
import {
  getResourceCapBonusDetails,
  getTimeToCapSeconds,
  getTimeToEmptySeconds,
} from '../../engine/simulation.js';
import {
  createIconElement,
  el,
  formatAmount,
  formatRate,
  formatRequirementText,
  integerFormatter,
  isResourceVisible,
  setTooltipStatus,
  setTutorialTarget,
} from '../dom.js';
import { formatDuration } from '../format.js';

const CAP_BONUS_RESOURCES = Object.values(RESOURCES).filter(
  (def) => def.capBonus || (def.scienceCapBonusPerUnit ?? 0) > 0,
);

/**
 * Create the persistent Resources sidebar containing the Stockpile cards.
 */
export function createResourcesSidebar({ createCollapsibleHeader, registerCollapsibleSection }) {
  const resourcesPanel = el('section', 'panel resources-panel');
  resourcesPanel.setAttribute('aria-labelledby', 'resources-heading');
  setTutorialTarget(resourcesPanel, 'section:resources');
  const { heading: resourcesHeading, button: resourcesPanelCollapseBtn } = createCollapsibleHeader({
    id: 'resourcesPanel',
    headingTag: 'h2',
    headingClass: 'panel-heading',
    headingId: 'resources-heading',
    titleClass: 'panel-title',
    titleText: 'Resources',
    toggleClass: 'panel-collapse-toggle',
    iconId: 'nav:resources',
  });
  const resourcesPanelBody = el('div', 'panel-body');
  registerCollapsibleSection({
    id: 'resourcesPanel',
    root: resourcesPanel,
    button: resourcesPanelCollapseBtn,
    body: resourcesPanelBody,
  });

  const resourcesGroup = el('div', 'control-group');
  const { heading: resourcesSubHeading, button: resourcesCollapseBtn } = createCollapsibleHeader({
    id: 'resources',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Stockpile',
    toggleClass: 'section-collapse-toggle',
  });
  const resourcesBody = el('div', 'section-body');
  const resourceList = el('div', 'resource-list');
  const resourceCards = new Map();

  for (const def of Object.values(RESOURCES)) {
    const isUncappedDef = def.baseCap === null || def.baseCap === undefined;
    const card = el('div', 'resource-card');
    setTutorialTarget(card, `resource:${def.id}`);
    const row = el('div', 'resource-header');
    const nameGroup = el('div', 'resource-name-group');
    const resourceIcon = createIconElement(`resource:${def.id}`, 'resource-icon');
    const nameEl = el('span', 'resource-name', def.name);
    const deficitBadge = el('span', 'status-pill status-deficit', 'Deficit');
    deficitBadge.hidden = true;
    nameGroup.append(resourceIcon, nameEl, deficitBadge);

    const statsEl = el('div', 'resource-stats');
    const initialCapLabel = isUncappedDef ? '0' : `0 / ${integerFormatter.format(def.baseCap)}`;
    const amountEl = el('span', 'resource-amount', initialCapLabel);
    const rateEl = el('span', 'resource-rate', '+0.0/s');
    statsEl.append(amountEl, rateEl);

    row.append(nameGroup, statsEl);

    const progressTrack = el('div', 'progress-track');
    progressTrack.setAttribute('role', 'progressbar');
    progressTrack.setAttribute('aria-label', `${def.name} storage`);
    progressTrack.setAttribute('aria-valuemin', '0');
    progressTrack.setAttribute('aria-valuemax', String(isUncappedDef ? 0 : def.baseCap));
    progressTrack.setAttribute('aria-valuenow', '0');
    progressTrack.hidden = isUncappedDef;

    const progressFill = el('div', 'progress-fill');
    progressTrack.append(progressFill);

    card.dataset.tooltip = def.description;
    if (def.luxury === true) {
      const luxuryBonusPct = Math.round((def.moraleBonus ?? 0) * 100);
      card.dataset.tooltipEffect = `+${integerFormatter.format(luxuryBonusPct)}% Morale while in stock`;
    }
    setTooltipStatus(card, isUncappedDef ? 'Uncapped' : 'Full in —', 'muted');
    card.tabIndex = 0;

    card.append(row, progressTrack);
    resourceList.append(card);

    resourceCards.set(def.id, {
      def,
      card,
      deficitBadge,
      amountEl,
      rateEl,
      progressTrack,
      progressFill,
      hideWhenFiltered: false,
    });
  }

  resourcesBody.append(resourceList);
  resourcesGroup.append(resourcesSubHeading, resourcesBody);
  registerCollapsibleSection({
    id: 'resources',
    root: resourcesGroup,
    button: resourcesCollapseBtn,
    body: resourcesBody,
    parentId: 'resourcesPanel',
  });

  resourcesPanelBody.append(resourcesGroup);
  resourcesPanel.append(resourcesHeading, resourcesPanelBody);

  function update({ state, speed, caps, rates, frameDerived }) {
    const capBonusBySource = new Map();
    const capBonusByTarget = new Map();
    for (const capDef of CAP_BONUS_RESOURCES) {
      const details = getResourceCapBonusDetails(state, capDef.id);
      capBonusBySource.set(capDef.id, details);
      if (details.bonus > 0) {
        const list = capBonusByTarget.get(details.targetResource) ?? [];
        list.push({ sourceDef: capDef, details });
        capBonusByTarget.set(details.targetResource, list);
      }
    }

    for (const [resourceId, card] of resourceCards.entries()) {
      const amount = state.resources?.[resourceId] ?? 0;
      const cap = caps[resourceId] ?? Infinity;
      const rate = rates[resourceId] ?? 0;
      const isRevealed = isResourceVisible(state, card.def, amount, cap, rate);

      const isUncapped = !Number.isFinite(cap);
      const isFull = !isUncapped && cap > 0 && amount >= cap - 1e-6;
      const isDeficit = rate < 0;
      const isLuxury = card.def.luxury === true;
      const isLuxuryActive = isLuxury && amount > 1e-6;
      const fillPct = !isUncapped && cap > 0 ? Math.min(100, Math.max(0, (amount / cap) * 100)) : 0;
      const decimals = card.def.displayDecimals ?? 1;

      card.hideWhenFiltered = !isRevealed || (isFull && !isDeficit);
      card.card.classList.toggle('is-locked', !isRevealed);

      card.amountEl.textContent = isUncapped
        ? formatAmount(amount, rate, decimals)
        : `${formatAmount(amount, rate, decimals)} / ${integerFormatter.format(cap)}`;
      card.rateEl.textContent = formatRate(rate);
      card.rateEl.classList.toggle('is-positive', rate > 0);
      card.rateEl.classList.toggle('is-negative', isDeficit);
      card.deficitBadge.hidden = isLuxury || !isDeficit;
      card.card.classList.toggle('is-full', isFull && !isDeficit);
      card.card.classList.toggle('is-deficit', !isLuxury && isDeficit);

      if (isLuxury) {
        const bonusPct = Math.round((card.def.moraleBonus ?? 0) * 100);
        const luxuryEffectText = isLuxuryActive
          ? `Active · +${integerFormatter.format(bonusPct)}% Morale`
          : `+${integerFormatter.format(bonusPct)}% Morale while in stock`;
        if (card.card.dataset.tooltipEffect !== luxuryEffectText) {
          card.card.dataset.tooltipEffect = luxuryEffectText;
        }
      } else if (capBonusBySource.has(resourceId)) {
        const details = capBonusBySource.get(resourceId);
        const targetName = RESOURCES[details.targetResource]?.name ?? details.targetResource;
        const capBonusEffectText =
          details.maxBonus > 0
            ? `+${integerFormatter.format(details.bonus)} / +${integerFormatter.format(details.maxBonus)} Max ${targetName} (+${integerFormatter.format(details.perUnit)} each)`
            : `+${integerFormatter.format(details.perUnit)} Max ${targetName} each (capped at +${integerFormatter.format(Math.round(details.maxRatio * 100))}% building cap)`;
        if (card.card.dataset.tooltipEffect !== capBonusEffectText) {
          card.card.dataset.tooltipEffect = capBonusEffectText;
        }
      } else if (capBonusByTarget.has(resourceId)) {
        const entries = capBonusByTarget.get(resourceId);
        const targetEffectText = entries
          .map(({ sourceDef, details }) => `Includes +${integerFormatter.format(details.bonus)} from ${sourceDef.name}s`)
          .join(' · ');
        if ((card.card.dataset.tooltipEffect ?? '') !== targetEffectText) {
          card.card.dataset.tooltipEffect = targetEffectText;
        }
      } else if (card.card.dataset.tooltipEffect && !card.def.luxury) {
        delete card.card.dataset.tooltipEffect;
      }

      card.progressTrack.hidden = isUncapped;
      card.progressFill.style.width = `${fillPct.toFixed(2)}%`;
      card.progressTrack.setAttribute('aria-valuemax', String(isUncapped ? 0 : cap));
      card.progressTrack.setAttribute('aria-valuenow', String(Math.round(amount * 100) / 100));

      if (!isRevealed && card.def.requires) {
        setTooltipStatus(card.card, formatRequirementText(card.def.requires), 'muted');
      } else if (isUncapped) {
        if (isDeficit) {
          const timeToEmpty = getTimeToEmptySeconds(state, resourceId, frameDerived);
          const tone = isLuxury && isLuxuryActive ? 'waiting' : 'deficit';
          if (timeToEmpty === 0) {
            setTooltipStatus(card.card, 'Depleted', 'deficit');
          } else {
            setTooltipStatus(card.card, `Empty in ${formatDuration(timeToEmpty / speed)}`, tone);
          }
        } else {
          setTooltipStatus(card.card, 'Uncapped', 'muted');
        }
      } else if (isDeficit) {
        const timeToEmpty = getTimeToEmptySeconds(state, resourceId, frameDerived);
        if (timeToEmpty === 0) {
          setTooltipStatus(card.card, 'Depleted', 'deficit');
        } else {
          setTooltipStatus(card.card, `Empty in ${formatDuration(timeToEmpty / speed)}`, 'deficit');
        }
      } else {
        const timeToCap = getTimeToCapSeconds(state, resourceId, frameDerived);
        if (timeToCap === 0) {
          setTooltipStatus(card.card, 'Full', 'full');
        } else if (timeToCap === null) {
          setTooltipStatus(card.card, 'Full in —', 'muted');
        } else {
          setTooltipStatus(card.card, `Full in ${formatDuration(timeToCap / speed)}`, 'active');
        }
      }
    }
  }

  function syncVisibility(filterEnabled) {
    let visibleCount = 0;
    for (const card of resourceCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleCount += 1;
      }
    }
    const isEmptyFiltered = filterEnabled && visibleCount === 0;
    resourceList.hidden = isEmptyFiltered;
    resourcesGroup.hidden = isEmptyFiltered;
  }

  return {
    element: resourcesPanel,
    update,
    syncVisibility,
  };
}
