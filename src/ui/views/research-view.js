import { TECHNOLOGIES } from '../../engine/definitions.js';
import {
  canResearchTech,
  getCostProgress,
  getTechCost,
  getTimeToAfford,
  isTechResearched,
  isTechUnlocked,
} from '../../engine/simulation.js';
import { createActionCard, updateActionCard } from '../action-card.js';
import { el, formatResourceList, setTutorialTarget } from '../dom.js';

/**
 * Create the Research domain tab view (Technologies).
 */
export function createResearchView({
  createCollapsibleHeader,
  registerCollapsibleSection,
  onResearchTech,
  onToggleAutoTech,
}) {
  const root = el('div', 'domain-view research-view');

  const researchGroup = el('div', 'control-group');
  setTutorialTarget(researchGroup, 'section:research');
  const { heading: researchHeading, button: researchCollapseBtn } = createCollapsibleHeader({
    id: 'research',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Research',
    toggleClass: 'section-collapse-toggle',
    iconId: 'nav:research',
  });
  const researchBody = el('div', 'section-body');

  const techList = el('div', 'tech-list');
  const techCards = new Map();

  for (const def of Object.values(TECHNOLOGIES)) {
    const card = createActionCard({
      def,
      cardClass: 'tech-card',
      tutorialPrefix: 'tech',
      iconId: 'nav:research',
      effectText: def.effectLabel,
      costText: `Cost: ${formatResourceList(def.cost)}`,
      autoAriaLabel: `Auto-research ${def.name}`,
      statusBadgeText: 'Researched',
      completedClass: 'is-researched',
      onAction: onResearchTech,
      onToggleAuto: onToggleAutoTech,
    });
    techList.append(card.card);
    techCards.set(def.id, card);
  }

  researchBody.append(techList);
  researchGroup.append(researchHeading, researchBody);
  registerCollapsibleSection({
    id: 'research',
    root: researchGroup,
    button: researchCollapseBtn,
    body: researchBody,
    tabId: 'research',
  });

  root.append(researchGroup);

  let lastTabStatus = { unlocked: false, hasActionable: false };

  function update({ state, autoplay, speed, frameDerived }) {
    let anyUnlocked = false;
    let anyActionable = false;

    for (const [techId, card] of techCards.entries()) {
      const researched = isTechResearched(state, techId);
      const unlocked = isTechUnlocked(state, techId);
      if (unlocked || researched) anyUnlocked = true;
      const researchable = canResearchTech(state, techId);
      if (researchable) anyActionable = true;
      const autoEnabled = Boolean(autoplay?.technologies?.[techId]);
      const techCost = getTechCost(state, techId);
      const costText = `Cost: ${formatResourceList(techCost)}`;
      if (card.card.dataset.tooltipCost !== costText) {
        card.card.dataset.tooltipCost = costText;
      }
      const afford = !researched && unlocked ? getTimeToAfford(state, techCost, frameDerived) : null;
      const progress = !researched && unlocked ? getCostProgress(state, techCost) : 0;

      updateActionCard(card, {
        unlocked,
        completed: researched,
        actionable: researchable,
        hasRoom: true,
        afford,
        progress,
        speed,
        autoEnabled,
      });
    }

    lastTabStatus = { unlocked: anyUnlocked, hasActionable: anyActionable };
  }

  function syncVisibility(filterEnabled) {
    let visibleCount = 0;
    for (const card of techCards.values()) {
      const isHidden = filterEnabled && Boolean(card.hideWhenFiltered);
      card.card.hidden = isHidden;
      if (!isHidden) {
        visibleCount += 1;
      }
    }
    researchGroup.hidden = filterEnabled && visibleCount === 0;
    return !researchGroup.hidden;
  }

  return {
    element: root,
    update,
    syncVisibility,
    getTabStatus: () => lastTabStatus,
  };
}
