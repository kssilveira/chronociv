import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS,
  CHALLENGES,
  COSMETIC_CRESTS,
  COSMETIC_THEMES,
  EPOCH_PERKS,
  SPACE_MISSIONS,
} from '../src/engine/definitions.js';
import {
  createInitialState,
  fastForward,
  getSettlementEra,
  isAchievementUnlocked,
  isActiveChallengeGoalMet,
  isChallengeCompleted,
  isCosmeticUnlocked,
  isEpochPerkOwned,
  isSpaceMissionCompleted,
  tick,
} from '../src/engine/simulation.js';
import { runTutorialHeadless } from '../src/tutorial/director.js';
import { chooseManualAssistAction } from '../src/tutorial/manual-assist.js';
import { createTutorialScript } from '../src/tutorial/script.js';

test('chooseManualAssistAction completes Ironman challenge deterministically from both cold and perked starts', () => {
  for (const mode of ['cold', 'perked']) {
    let state = createInitialState();
    if (mode === 'perked') {
      state.meta.perks = {
        headStartSupplies: true,
        pioneerCharter: true,
        acceleratedTempo: true,
      };
      state.meta.totalLegacyEarned = 259;
      state.meta.completedChallenges = { frugalStores: true, endlessWinter: true };
    }
    state = tick(state, [{ type: 'START_CHALLENGE', challengeId: 'ironman' }]).state;

    let steps = 0;
    while (!isActiveChallengeGoalMet(state) && steps < 5000) {
      const choice = chooseManualAssistAction(state);
      if (choice?.action) {
        state = tick(state, [choice.action]).state;
      } else {
        state = fastForward(state, 50, null).state;
      }
      steps += 1;
    }

    assert.equal(
      isActiveChallengeGoalMet(state),
      true,
      `Ironman should reach Philosophy in ${mode} mode`,
    );
    assert.equal(state.technologies.philosophy, true);
  }
});

test('runTutorialHeadless executes full 8-Act script through real player handlers to 100% completion without touching Timeline 1', () => {
  const steps = createTutorialScript();
  const result = runTutorialHeadless(steps);

  assert.equal(result.completedChapters.length, 8);
  assert.equal(result.timeline.name, 'Guided Tour');
  assert.equal(result.timeline.id, 'timeline-2');

  // Original Timeline 1 remained completely untouched at tick 0
  const snapshot = result.manager.getSnapshot();
  const timeline1 = snapshot.timelines.find((t) => t.id === 'timeline-1');
  assert.ok(timeline1);
  assert.equal(timeline1.state.tick, 0);
  assert.equal(timeline1.state.buildings.gardenPlot, 0);

  // Era IX & Chronology Endgame
  const finalState = result.state;
  assert.equal(getSettlementEra(finalState).id, 'era9');
  assert.ok((finalState.buildings.chronoForge ?? 0) >= 1);
  assert.ok((finalState.buildings.chronoAnchor ?? 0) >= 1);
  assert.ok((finalState.buildings.deepTimeArchive ?? 0) >= 1);
  assert.ok((finalState.chronology.leapsPerformed ?? 0) >= 3);
  assert.ok((finalState.meta.resets ?? 0) >= 1);

  // All 4 Space Missions
  for (const missionId of Object.keys(SPACE_MISSIONS)) {
    assert.equal(isSpaceMissionCompleted(finalState, missionId), true, `Missing mission ${missionId}`);
  }

  // All 4 Challenges
  for (const challengeId of Object.keys(CHALLENGES)) {
    assert.equal(isChallengeCompleted(finalState, challengeId), true, `Missing challenge ${challengeId}`);
  }

  // All 8 Epoch Perks
  for (const perkId of Object.keys(EPOCH_PERKS)) {
    assert.equal(isEpochPerkOwned(finalState, perkId), true, `Missing perk ${perkId}`);
  }

  // All 15 Achievements
  for (const achievementId of Object.keys(ACHIEVEMENTS)) {
    assert.equal(
      isAchievementUnlocked(finalState, achievementId),
      true,
      `Missing achievement ${achievementId}`,
    );
  }

  // All 8 Cosmetic Crests & 6 Cosmetic Themes
  for (const crestId of Object.keys(COSMETIC_CRESTS)) {
    assert.equal(
      isCosmeticUnlocked(finalState, 'crest', crestId),
      true,
      `Locked crest ${crestId}`,
    );
  }
  for (const themeId of Object.keys(COSMETIC_THEMES)) {
    assert.equal(
      isCosmeticUnlocked(finalState, 'theme', themeId),
      true,
      `Locked theme ${themeId}`,
    );
  }
});
