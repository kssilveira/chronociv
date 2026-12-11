import {
  ACHIEVEMENTS,
  CHALLENGES,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  EPOCH_PERKS,
  ERAS,
  TICKS_PER_SECOND,
} from '../../engine/definitions.js';
import {
  canAbandonChallenge,
  canBuyEpochPerk,
  canCompleteChallenge,
  canResetTimeline,
  canStartChallenge,
  getChronoAnchorCarryOverPreview,
  getLegacyProductionBonus,
  getLifetimeStats,
  getPendingLegacyBreakdown,
  isAchievementUnlocked,
  isActiveChallengeGoalMet,
  isChallengeCompleted,
  isCosmeticUnlocked,
  isEpochPerkOwned,
  isEpochPerkUnlocked,
} from '../../engine/simulation.js';
import {
  createIconElement,
  el,
  integerFormatter,
  setTooltipMaxStatus,
  setTooltipStatus,
  setTutorialTarget,
} from '../dom.js';
import { formatCompact, formatElapsed } from '../format.js';

const ERA_LABEL_BY_ID = Object.fromEntries(ERAS.map((era) => [era.id, era.label]));
const PERK_CATEGORY_LABELS = Object.freeze({
  qol: 'Head Start',
  speed: 'Speed',
  cosmetic: 'Cosmetic',
});

/**
 * Create the Legacy, Epoch Perks, Challenges, Cosmetics & Achievements domain view.
 */
export function createLegacyView({
  createCollapsibleHeader,
  registerCollapsibleSection,
  onResetTimeline,
  onBuyEpochPerk,
  onStartChallenge,
  onCompleteChallenge,
  onAbandonChallenge,
  onSelectCosmetic,
}) {
  const root = el('div', 'domain-view legacy-view');

  let pendingConfirm = null; // null | { kind: 'reset' } | { kind: 'startChallenge', challengeId } | { kind: 'abandonChallenge' }
  let pendingConfirmBtn = null;

  function clearConfirmations() {
    pendingConfirm = null;
    pendingConfirmBtn = null;
  }

  document.addEventListener('click', (event) => {
    if (
      pendingConfirm &&
      pendingConfirmBtn &&
      event.target !== pendingConfirmBtn &&
      !pendingConfirmBtn.contains?.(event.target)
    ) {
      clearConfirmations();
      syncConfirmButtonStates();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pendingConfirm) {
      clearConfirmations();
      syncConfirmButtonStates();
    }
  });

  // 1. Timeline Reset & Legacy section
  const resetGroup = el('div', 'control-group');
  setTutorialTarget(resetGroup, 'section:legacyReset');
  const { heading: resetHeading, button: resetCollapseBtn } = createCollapsibleHeader({
    id: 'legacyReset',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Timeline Reset & Legacy',
    toggleClass: 'section-collapse-toggle',
    iconId: 'ui:legacy',
  });
  const resetBody = el('div', 'section-body');

  const summaryGrid = el('div', 'legacy-summary-grid');
  function createStatPill(labelText, initialValue) {
    const pill = el('div', 'legacy-stat-pill');
    const label = el('span', 'legacy-stat-label', labelText);
    const value = el('span', 'legacy-stat-value', initialValue);
    pill.append(label, value);
    return { pill, value };
  }
  const spendableStat = createStatPill('Spendable Legacy', '0');
  const totalEarnedStat = createStatPill('Total Legacy', '0');
  const speedBonusStat = createStatPill('Legacy Speed', '+0%');
  const resetsStat = createStatPill('Resets', '0');
  summaryGrid.append(
    spendableStat.pill,
    totalEarnedStat.pill,
    speedBonusStat.pill,
    resetsStat.pill,
  );

  const policyNote = el(
    'p',
    'legacy-policy-note',
    'Optional speed & cosmetic prestige — 100% of game content is reachable in a single 0-reset run.',
  );

  const resetCard = el('div', 'legacy-reset-card');
  setTutorialTarget(resetCard, 'legacy:resetCard');
  resetCard.dataset.tooltip =
    'Reset this timeline run back to Year 1 to bank pending Legacy, unlock Epoch Perks, and carry permanent speed bonuses.';
  resetCard.dataset.tooltipEffect =
    'Preserves Legacy, Epoch Perks, Completed Challenges, Cosmetics, Achievements & Lifetime Chronicle.';
  resetCard.dataset.tooltipCost = 'Requires at least +1 pending Legacy or a met Challenge goal';
  setTooltipStatus(resetCard, 'Earn Legacy by growing population, Eras, techs, Devotion, and Space Missions', 'muted');

  const resetPreviewEl = el('div', 'legacy-reset-preview', 'Pending: +0 Legacy');
  const resetBreakdownEl = el(
    'div',
    'legacy-reset-breakdown',
    'Pop +0 · Era +0 · Techs +0 · Devotion +0 · Missions +0',
  );
  const carryOverNoteEl = el('div', 'legacy-carryover-note', '');
  carryOverNoteEl.hidden = true;
  const resetBtn = el('button', 'action-btn legacy-reset-btn');
  resetBtn.type = 'button';
  setTutorialTarget(resetBtn, 'legacy:resetBtn');
  const resetBtnLabel = el('span', 'btn-label', 'Reset Timeline (+0 Legacy)');
  resetBtn.append(createIconElement('ui:reset', 'btn-icon'), resetBtnLabel);

  let lastPendingResetLegacy = 0;
  let lastCanReset = false;

  resetBtn.addEventListener('click', (event) => {
    event.stopPropagation?.();
    if (!lastCanReset) return;
    if (pendingConfirm?.kind === 'reset') {
      clearConfirmations();
      syncConfirmButtonStates();
      onResetTimeline?.();
    } else {
      pendingConfirm = { kind: 'reset' };
      pendingConfirmBtn = resetBtn;
      syncConfirmButtonStates();
    }
  });

  resetCard.append(resetPreviewEl, resetBreakdownEl, carryOverNoteEl, resetBtn);
  resetBody.append(summaryGrid, policyNote, resetCard);
  resetGroup.append(resetHeading, resetBody);
  registerCollapsibleSection({
    id: 'legacyReset',
    root: resetGroup,
    button: resetCollapseBtn,
    body: resetBody,
    tabId: 'legacy',
  });

  // 2. Epoch Perks section
  const perksGroup = el('div', 'control-group');
  setTutorialTarget(perksGroup, 'section:epochPerks');
  const { heading: perksHeading, button: perksCollapseBtn } = createCollapsibleHeader({
    id: 'epochPerks',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Epoch Perks',
    toggleClass: 'section-collapse-toggle',
  });
  const perksBody = el('div', 'section-body');
  const perkList = el('div', 'perk-list');
  const perkCards = new Map();

  for (const def of Object.values(EPOCH_PERKS)) {
    const card = el('div', 'perk-card');
    card.dataset.tooltip = def.description;
    card.dataset.tooltipEffect = def.effectLabel;
    card.dataset.tooltipCost = `Cost: ${integerFormatter.format(def.cost)} Legacy`;
    setTooltipStatus(card, 'Locked', 'muted');

    const btn = el('button', 'action-btn building-btn perk-btn');
    btn.type = 'button';
    setTutorialTarget(btn, `perk:${def.id}`);
    const header = el('div', 'building-header');
    const titleGroup = el('div', 'perk-title-group');
    const perkIconId =
      def.category === 'speed'
        ? 'ui:speed'
        : def.category === 'cosmetic'
          ? 'crest:architectOfAges'
          : 'ui:legacy';
    const perkIcon = createIconElement(perkIconId, 'card-icon');
    const title = el('span', 'btn-title', def.name);
    const catBadge = el(
      'span',
      `status-pill perk-category-pill is-${def.category}`,
      PERK_CATEGORY_LABELS[def.category] ?? def.category,
    );
    titleGroup.append(perkIcon, title, catBadge);
    const costBadge = el('span', 'building-count', `${integerFormatter.format(def.cost)} Legacy`);
    header.append(titleGroup, costBadge);

    const effectLine = el('div', 'perk-effect-line', def.effectLabel);
    btn.append(header, effectLine);
    btn.addEventListener('click', () => {
      onBuyEpochPerk?.(def.id);
    });

    card.append(btn);
    perkList.append(card);
    perkCards.set(def.id, {
      def,
      card,
      btn,
      costBadge,
      hideWhenFiltered: false,
    });
  }

  perksBody.append(perkList);
  perksGroup.append(perksHeading, perksBody);
  registerCollapsibleSection({
    id: 'epochPerks',
    root: perksGroup,
    button: perksCollapseBtn,
    body: perksBody,
    tabId: 'legacy',
  });

  // 3. Challenge Directives section
  const challengesGroup = el('div', 'control-group');
  setTutorialTarget(challengesGroup, 'section:challenges');
  const { heading: challengesHeading, button: challengesCollapseBtn } = createCollapsibleHeader({
    id: 'challenges',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Challenge Directives',
    toggleClass: 'section-collapse-toggle',
    iconId: 'challenge:ironman',
  });
  const challengesBody = el('div', 'section-body');

  const activeChallengeBanner = el('div', 'challenge-banner');
  activeChallengeBanner.hidden = true;
  setTutorialTarget(activeChallengeBanner, 'challenge:activeBanner');
  const activeChallengeInfo = el('div', 'challenge-banner-info');
  const activeChallengeTitle = el('div', 'challenge-banner-title', 'Active Challenge');
  const activeChallengeMeta = el('div', 'challenge-banner-meta', '');
  activeChallengeInfo.append(activeChallengeTitle, activeChallengeMeta);

  const activeChallengeActions = el('div', 'challenge-banner-actions');
  const completeChallengeBtn = el('button', 'action-btn challenge-complete-btn', 'Claim Victory');
  completeChallengeBtn.type = 'button';
  setTutorialTarget(completeChallengeBtn, 'challenge:completeBtn');
  completeChallengeBtn.addEventListener('click', () => {
    onCompleteChallenge?.();
  });

  const abandonChallengeBtn = el('button', 'action-btn challenge-abandon-btn', 'Abandon');
  abandonChallengeBtn.type = 'button';
  let lastCanAbandon = false;
  abandonChallengeBtn.addEventListener('click', (event) => {
    event.stopPropagation?.();
    if (!lastCanAbandon) return;
    if (pendingConfirm?.kind === 'abandonChallenge') {
      clearConfirmations();
      syncConfirmButtonStates();
      onAbandonChallenge?.();
    } else {
      pendingConfirm = { kind: 'abandonChallenge' };
      pendingConfirmBtn = abandonChallengeBtn;
      syncConfirmButtonStates();
    }
  });
  activeChallengeActions.append(completeChallengeBtn, abandonChallengeBtn);
  activeChallengeBanner.append(activeChallengeInfo, activeChallengeActions);

  const challengeList = el('div', 'challenge-list');
  const challengeCards = new Map();

  for (const def of Object.values(CHALLENGES)) {
    const card = el('div', 'challenge-card');
    setTutorialTarget(card, `challenge:${def.id}`);
    card.dataset.tooltip = def.description;
    card.dataset.tooltipEffect = `Reward: ${def.rewardLabel}`;
    card.dataset.tooltipCost = `Goal: ${def.goalLabel}`;
    setTooltipStatus(card, def.ruleLabel, 'muted');

    const header = el('div', 'challenge-card-header');
    const titleGroup = el('div', 'challenge-title-group');
    const challengeIcon = createIconElement(`challenge:${def.id}`, 'challenge-icon');
    const title = el('span', 'challenge-card-title', def.name);
    titleGroup.append(challengeIcon, title);
    const statusBadge = el('span', 'status-pill status-complete', 'Completed');
    statusBadge.hidden = true;
    header.append(titleGroup, statusBadge);

    const ruleLine = el('div', 'challenge-card-line', `Rule: ${def.ruleLabel}`);
    const goalLine = el('div', 'challenge-card-line', `Goal: ${def.goalLabel}`);
    const rewardLine = el('div', 'challenge-card-reward', `Reward: ${def.rewardLabel}`);

    const startBtn = el('button', 'action-btn challenge-start-btn', 'Start Challenge');
    startBtn.type = 'button';
    setTutorialTarget(startBtn, `challenge-start:${def.id}`);
    startBtn.addEventListener('click', (event) => {
      event.stopPropagation?.();
      if (startBtn.disabled) return;
      if (
        pendingConfirm?.kind === 'startChallenge' &&
        pendingConfirm.challengeId === def.id
      ) {
        clearConfirmations();
        syncConfirmButtonStates();
        onStartChallenge?.(def.id);
      } else {
        pendingConfirm = { kind: 'startChallenge', challengeId: def.id };
        pendingConfirmBtn = startBtn;
        syncConfirmButtonStates();
      }
    });

    card.append(header, ruleLine, goalLine, rewardLine, startBtn);
    challengeList.append(card);
    challengeCards.set(def.id, {
      def,
      card,
      statusBadge,
      startBtn,
      hideWhenFiltered: false,
    });
  }

  challengesBody.append(activeChallengeBanner, challengeList);
  challengesGroup.append(challengesHeading, challengesBody);
  registerCollapsibleSection({
    id: 'challenges',
    root: challengesGroup,
    button: challengesCollapseBtn,
    body: challengesBody,
    tabId: 'legacy',
  });

  // 4. Cosmetics (Crests & Themes) section
  const cosmeticsGroup = el('div', 'control-group');
  setTutorialTarget(cosmeticsGroup, 'section:cosmetics');
  const { heading: cosmeticsHeading, button: cosmeticsCollapseBtn } = createCollapsibleHeader({
    id: 'cosmetics',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Crests & Chronicle Themes',
    toggleClass: 'section-collapse-toggle',
    iconId: 'crest:architectOfAges',
  });
  const cosmeticsBody = el('div', 'section-body');

  const crestsSubheading = el('div', 'cosmetic-group-label', 'Prestige Crest');
  const crestGrid = el('div', 'cosmetic-grid');
  const crestButtons = new Map();
  for (const def of Object.values(COSMETIC_CRESTS)) {
    const btn = el('button', 'cosmetic-btn');
    btn.type = 'button';
    setTutorialTarget(btn, `crest:${def.id}`);
    btn.append(
      createIconElement(`crest:${def.id}`, 'crest-btn-icon'),
      el('span', 'cosmetic-btn-label', def.name),
    );
    btn.dataset.tooltip = def.description;
    btn.dataset.tooltipEffect = def.unlockLabel;
    btn.addEventListener('click', () => {
      onSelectCosmetic?.('crest', def.id);
    });
    crestGrid.append(btn);
    crestButtons.set(def.id, { def, btn, hideWhenFiltered: false });
  }

  const themesSubheading = el('div', 'cosmetic-group-label', 'Chronicle Theme');
  const themeGrid = el('div', 'cosmetic-grid');
  const themeButtons = new Map();
  for (const def of Object.values(COSMETIC_THEMES)) {
    const btn = el('button', 'cosmetic-btn', def.name);
    btn.type = 'button';
    setTutorialTarget(btn, `theme:${def.id}`);
    btn.dataset.tooltip = def.description;
    btn.dataset.tooltipEffect = def.unlockLabel;
    btn.addEventListener('click', () => {
      onSelectCosmetic?.('theme', def.id);
    });
    themeGrid.append(btn);
    themeButtons.set(def.id, { def, btn, hideWhenFiltered: false });
  }

  cosmeticsBody.append(crestsSubheading, crestGrid, themesSubheading, themeGrid);
  cosmeticsGroup.append(cosmeticsHeading, cosmeticsBody);
  registerCollapsibleSection({
    id: 'cosmetics',
    root: cosmeticsGroup,
    button: cosmeticsCollapseBtn,
    body: cosmeticsBody,
    tabId: 'legacy',
  });

  // 5. Achievements & Lifetime Chronicle section
  const statsGroup = el('div', 'control-group');
  setTutorialTarget(statsGroup, 'section:achievementsStats');
  const { heading: statsHeading, button: statsCollapseBtn } = createCollapsibleHeader({
    id: 'achievementsStats',
    headingTag: 'h3',
    headingClass: 'section-heading',
    titleClass: 'section-subtitle',
    titleText: 'Achievements & Lifetime Chronicle',
    toggleClass: 'section-collapse-toggle',
    iconId: 'ui:trophy',
  });
  const statsBody = el('div', 'section-body');

  const statsGrid = el('div', 'stats-grid');
  setTutorialTarget(statsGrid, 'ui:statsGrid');
  const statTime = createStatPill('Lifetime Time', '0s');
  const statPeakPop = createStatPill('Peak Population', '0');
  const statHighestEra = createStatPill('Highest Era', 'Era I · Dawn Camp');
  const statBestReset = createStatPill('Best Reset', '0 Legacy');
  const statChallenges = createStatPill('Challenges Cleared', '0 / 4');
  const statEpochLeaps = createStatPill('Epoch Leaps', '0');
  const statAchievements = createStatPill('Achievements', '0 / 15');
  statsGrid.append(
    statTime.pill,
    statPeakPop.pill,
    statHighestEra.pill,
    statBestReset.pill,
    statChallenges.pill,
    statEpochLeaps.pill,
    statAchievements.pill,
  );

  const achievementGrid = el('div', 'achievement-grid');
  setTutorialTarget(achievementGrid, 'ui:achievementGrid');
  const achievementBadges = new Map();
  for (const def of Object.values(ACHIEVEMENTS)) {
    const badge = el('div', 'achievement-badge');
    badge.tabIndex = 0;
    badge.dataset.tooltip = def.description;
    setTooltipStatus(badge, 'Locked', 'muted');

    const titleGroup = el('div', 'achievement-title-group');
    const trophyIcon = createIconElement('ui:trophy', 'achievement-icon');
    const nameEl = el('span', 'achievement-name', def.name);
    titleGroup.append(trophyIcon, nameEl);
    const stateEl = el('span', 'achievement-state', 'Locked');
    badge.append(titleGroup, stateEl);
    achievementGrid.append(badge);
    achievementBadges.set(def.id, { def, badge, stateEl, hideWhenFiltered: false });
  }

  statsBody.append(statsGrid, achievementGrid);
  statsGroup.append(statsHeading, statsBody);
  registerCollapsibleSection({
    id: 'achievementsStats',
    root: statsGroup,
    button: statsCollapseBtn,
    body: statsBody,
    tabId: 'legacy',
  });

  root.append(resetGroup, perksGroup, challengesGroup, cosmeticsGroup, statsGroup);

  function syncConfirmButtonStates() {
    const resetConfirming = pendingConfirm?.kind === 'reset';
    resetBtn.classList.toggle('is-confirming', resetConfirming);
    if (!lastCanReset) {
      resetBtnLabel.textContent = 'Reset Timeline (+0 Legacy)';
    } else if (resetConfirming) {
      resetBtnLabel.textContent = `Confirm Reset (+${integerFormatter.format(lastPendingResetLegacy)} Legacy)?`;
    } else {
      resetBtnLabel.textContent = `Reset Timeline (+${integerFormatter.format(lastPendingResetLegacy)} Legacy)`;
    }

    const abandonConfirming = pendingConfirm?.kind === 'abandonChallenge';
    abandonChallengeBtn.classList.toggle('is-confirming', abandonConfirming);
    abandonChallengeBtn.textContent = abandonConfirming ? 'Confirm Abandon?' : 'Abandon';

    for (const [challengeId, entry] of challengeCards.entries()) {
      const startConfirming =
        pendingConfirm?.kind === 'startChallenge' &&
        pendingConfirm.challengeId === challengeId;
      entry.startBtn.classList.toggle('is-confirming', startConfirming);
      entry.startBtn.textContent = startConfirming
        ? `Confirm Start ${entry.def.name}?`
        : 'Start Challenge';
    }
  }

  let lastTabStatus = { unlocked: true, hasActionable: false };
  let lastTimelineId = null;
  let hasActiveChallenge = false;

  function update({ state, timelineId = null }) {
    if (timelineId && lastTimelineId && timelineId !== lastTimelineId && pendingConfirm) {
      clearConfirmations();
    }
    if (timelineId) {
      lastTimelineId = timelineId;
    }

    const meta = state.meta ?? {};
    const spendableLegacy = meta.legacy ?? 0;
    const totalLegacyEarned = meta.totalLegacyEarned ?? 0;
    const resets = meta.resets ?? 0;
    const legacySpeedPct = Math.round(getLegacyProductionBonus(state) * 1000) / 10;

    spendableStat.value.textContent = formatCompact(spendableLegacy);
    totalEarnedStat.value.textContent = formatCompact(totalLegacyEarned);
    speedBonusStat.value.textContent = `+${legacySpeedPct}%`;
    resetsStat.value.textContent = integerFormatter.format(resets);

    const breakdown = getPendingLegacyBreakdown(state);
    const resettable = canResetTimeline(state);
    lastPendingResetLegacy = breakdown.total;
    lastCanReset = resettable;

    resetPreviewEl.textContent = `Pending: +${integerFormatter.format(breakdown.total)} Legacy`;
    const challengeSuffix =
      breakdown.challengeBonus > 0
        ? ` · Challenge +${integerFormatter.format(breakdown.challengeBonus)}`
        : '';
    resetBreakdownEl.textContent = `Pop +${integerFormatter.format(breakdown.population)} · Era +${integerFormatter.format(breakdown.era)} · Techs +${integerFormatter.format(breakdown.technologies)} · Devotion +${integerFormatter.format(breakdown.devotion)} · Missions +${integerFormatter.format(breakdown.spaceMissions)}${challengeSuffix}`;

    const carryPreview = getChronoAnchorCarryOverPreview(state);
    if (carryPreview.fraction > 0) {
      const pctText = (Math.round(carryPreview.fraction * 1000) / 10).toString();
      const resLabel = carryPreview.resourceCount === 1 ? 'resource' : 'resources';
      carryOverNoteEl.textContent = `Chrono-Anchor carry-over: ${pctText}% (${integerFormatter.format(carryPreview.resourceCount)} ${resLabel} preserved on Reset)`;
      carryOverNoteEl.hidden = false;
    } else {
      carryOverNoteEl.hidden = true;
    }

    resetBtn.disabled = !resettable;
    resetBtn.classList.toggle('is-affordable', resettable);
    setTooltipStatus(
      resetCard,
      resettable
        ? `Ready to reset for +${integerFormatter.format(breakdown.total)} Legacy`
        : 'Need +1 pending Legacy or met Challenge goal',
      resettable ? 'ready' : 'muted',
    );
    if (!resettable && pendingConfirm?.kind === 'reset') {
      clearConfirmations();
    }

    const hasLegacyEconomy = spendableLegacy > 0 || totalLegacyEarned > 0 || resets > 0;
    let anyPerkBuyable = false;
    for (const [perkId, entry] of perkCards.entries()) {
      const owned = isEpochPerkOwned(state, perkId);
      const unlocked = isEpochPerkUnlocked(state, perkId);
      const buyable = canBuyEpochPerk(state, perkId);
      if (buyable) anyPerkBuyable = true;

      entry.hideWhenFiltered = owned || !unlocked || !hasLegacyEconomy;
      entry.card.classList.toggle('is-completed', owned);
      entry.card.classList.toggle('is-locked', !owned && !unlocked);
      entry.btn.disabled = !buyable;
      entry.btn.classList.toggle('is-affordable', buyable);
      entry.costBadge.textContent = owned
        ? 'Owned'
        : `${integerFormatter.format(entry.def.cost)} Legacy`;

      if (owned) {
        setTooltipStatus(entry.card, 'Owned', 'ready');
      } else if (!unlocked) {
        const reqNames = (entry.def.requires?.perks ?? [])
          .map((id) => EPOCH_PERKS[id]?.name ?? id)
          .join(', ');
        setTooltipStatus(entry.card, `Requires ${reqNames}`, 'muted');
      } else if (buyable) {
        setTooltipStatus(entry.card, 'Ready to unlock', 'ready');
      } else {
        setTooltipStatus(
          entry.card,
          `Need ${integerFormatter.format(entry.def.cost)} Legacy`,
          'waiting',
        );
      }
    }

    const activeChallengeId = meta.activeChallenge ?? null;
    const activeChallengeDef = activeChallengeId ? CHALLENGES[activeChallengeId] : null;
    hasActiveChallenge = Boolean(activeChallengeDef);
    const goalMet = isActiveChallengeGoalMet(state);
    const canComplete = canCompleteChallenge(state);
    lastCanAbandon = canAbandonChallenge(state);

    if (activeChallengeDef) {
      activeChallengeBanner.hidden = false;
      activeChallengeBanner.classList.toggle('is-ready', goalMet);
      activeChallengeTitle.textContent = `Active Challenge: ${activeChallengeDef.name}`;
      activeChallengeMeta.textContent = goalMet
        ? `Goal met! (${activeChallengeDef.goalLabel}) — Claim Victory or Reset Timeline.`
        : `${activeChallengeDef.ruleLabel} · Goal: ${activeChallengeDef.goalLabel}`;
      completeChallengeBtn.disabled = !canComplete;
      completeChallengeBtn.classList.toggle('is-affordable', canComplete);
      abandonChallengeBtn.disabled = !lastCanAbandon;
    } else {
      activeChallengeBanner.hidden = true;
      if (pendingConfirm?.kind === 'abandonChallenge') {
        clearConfirmations();
      }
    }

    for (const [challengeId, entry] of challengeCards.entries()) {
      const completed = isChallengeCompleted(state, challengeId);
      const isActive = activeChallengeId === challengeId;
      const startable = canStartChallenge(state, challengeId);
      entry.hideWhenFiltered = completed && !isActive;
      entry.card.classList.toggle('is-completed', completed);
      entry.card.classList.toggle('is-active-challenge', isActive);
      entry.statusBadge.hidden = !completed;
      entry.startBtn.disabled = !startable;
      entry.startBtn.hidden = isActive;
      setTooltipMaxStatus(
        entry.card,
        isActive ? 'Currently active' : completed ? 'Completed' : '',
        isActive ? 'active' : completed ? 'ready' : '',
      );
      if (!startable && pendingConfirm?.kind === 'startChallenge' && pendingConfirm.challengeId === challengeId) {
        clearConfirmations();
      }
    }

    const selectedCrest = meta.cosmetics?.crestId ?? 'none';
    for (const [crestId, entry] of crestButtons.entries()) {
      const unlocked = isCosmeticUnlocked(state, 'crest', crestId);
      const selected = selectedCrest === crestId;
      entry.hideWhenFiltered = !unlocked;
      entry.btn.disabled = !unlocked;
      entry.btn.classList.toggle('is-active', selected);
      entry.btn.classList.toggle('is-locked', !unlocked);
      entry.btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      setTooltipStatus(
        entry.btn,
        selected ? 'Selected' : unlocked ? 'Unlocked' : entry.def.unlockLabel,
        selected ? 'ready' : unlocked ? 'active' : 'muted',
      );
    }

    const selectedTheme = meta.cosmetics?.themeId ?? 'obsidian';
    for (const [themeId, entry] of themeButtons.entries()) {
      const unlocked = isCosmeticUnlocked(state, 'theme', themeId);
      const selected = selectedTheme === themeId;
      entry.hideWhenFiltered = !unlocked;
      entry.btn.disabled = !unlocked;
      entry.btn.classList.toggle('is-active', selected);
      entry.btn.classList.toggle('is-locked', !unlocked);
      entry.btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      setTooltipStatus(
        entry.btn,
        selected ? 'Active theme' : unlocked ? 'Unlocked' : entry.def.unlockLabel,
        selected ? 'ready' : unlocked ? 'active' : 'muted',
      );
    }

    const stats = getLifetimeStats(state);
    statTime.value.textContent = formatElapsed(stats.totalTicks / TICKS_PER_SECOND);
    statPeakPop.value.textContent = integerFormatter.format(stats.maxPopulation);
    statHighestEra.value.textContent = ERA_LABEL_BY_ID[stats.highestEraId] ?? stats.highestEraId;
    statBestReset.value.textContent = `${integerFormatter.format(stats.bestResetLegacy)} Legacy`;
    statChallenges.value.textContent = `${integerFormatter.format(stats.challengesCompleted)} / ${integerFormatter.format(challengeCards.size)}`;
    statEpochLeaps.value.textContent = integerFormatter.format(stats.totalEpochLeaps ?? 0);

    let unlockedAchievements = 0;
    for (const [achId, entry] of achievementBadges.entries()) {
      const unlocked = isAchievementUnlocked(state, achId);
      if (unlocked) unlockedAchievements += 1;
      entry.hideWhenFiltered = !unlocked;
      entry.badge.classList.toggle('is-unlocked', unlocked);
      entry.stateEl.textContent = unlocked ? 'Unlocked' : 'Locked';
      setTooltipStatus(entry.badge, unlocked ? 'Unlocked' : 'Locked', unlocked ? 'ready' : 'muted');
    }
    statAchievements.value.textContent = `${integerFormatter.format(unlockedAchievements)} / ${integerFormatter.format(achievementBadges.size)}`;

    syncConfirmButtonStates();

    lastTabStatus = {
      unlocked: true,
      hasActionable: canComplete || anyPerkBuyable || resettable,
    };
  }

  function syncVisibility(filterEnabled) {
    let visiblePerks = 0;
    for (const entry of perkCards.values()) {
      const isHidden = filterEnabled && Boolean(entry.hideWhenFiltered);
      entry.card.hidden = isHidden;
      if (!isHidden) visiblePerks += 1;
    }
    perksGroup.hidden = filterEnabled && visiblePerks === 0;

    let visibleChallenges = 0;
    for (const entry of challengeCards.values()) {
      const isHidden = filterEnabled && Boolean(entry.hideWhenFiltered);
      entry.card.hidden = isHidden;
      if (!isHidden) visibleChallenges += 1;
    }
    challengesGroup.hidden = filterEnabled && visibleChallenges === 0 && !hasActiveChallenge;

    let visibleCrests = 0;
    for (const entry of crestButtons.values()) {
      const isHidden = filterEnabled && Boolean(entry.hideWhenFiltered);
      entry.btn.hidden = isHidden;
      if (!isHidden) visibleCrests += 1;
    }
    const hideCrests = filterEnabled && visibleCrests <= 1;
    crestsSubheading.hidden = hideCrests;
    crestGrid.hidden = hideCrests;

    let visibleThemes = 0;
    for (const entry of themeButtons.values()) {
      const isHidden = filterEnabled && Boolean(entry.hideWhenFiltered);
      entry.btn.hidden = isHidden;
      if (!isHidden) visibleThemes += 1;
    }
    const hideThemes = filterEnabled && visibleThemes <= 1;
    themesSubheading.hidden = hideThemes;
    themeGrid.hidden = hideThemes;

    cosmeticsGroup.hidden = hideCrests && hideThemes;

    let visibleAchievements = 0;
    for (const entry of achievementBadges.values()) {
      const isHidden = filterEnabled && Boolean(entry.hideWhenFiltered);
      entry.badge.hidden = isHidden;
      if (!isHidden) visibleAchievements += 1;
    }
    achievementGrid.hidden = filterEnabled && visibleAchievements === 0;

    return true;
  }

  return {
    element: root,
    update,
    syncVisibility,
    clearConfirmations,
    getTabStatus: () => lastTabStatus,
  };
}
