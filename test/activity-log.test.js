import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TICKS_PER_GAME_DAY,
  TICKS_PER_SEASON,
} from '../src/engine/definitions.js';
import {
  ACTIVITY_FILTER_OPTIONS,
  MAX_ACTIVITY_LOG_ENTRIES,
  appendActivityEvents,
  filterActivityEntries,
  formatActivityEntry,
  getEventTargetId,
} from '../src/ui/activity-log.js';

test('getEventTargetId resolves entity IDs for all supported event types and ignores unknown events', () => {
  assert.equal(getEventTargetId({ type: 'BUILDING_PURCHASED', buildingId: 'gardenPlot' }), 'gardenPlot');
  assert.equal(getEventTargetId({ type: 'BUILDING_TOGGLED', buildingId: 'smelter' }), 'smelter');
  assert.equal(getEventTargetId({ type: 'TECH_RESEARCHED', techId: 'agriculture' }), 'agriculture');
  assert.equal(getEventTargetId({ type: 'UPGRADE_PURCHASED', upgradeId: 'mineralHoes' }), 'mineralHoes');
  assert.equal(getEventTargetId({ type: 'JOB_ASSIGNED', jobId: 'woodcutter' }), 'woodcutter');
  assert.equal(getEventTargetId({ type: 'RECIPE_CRAFTED', recipeId: 'refineFood' }), 'refineFood');
  assert.equal(getEventTargetId({ type: 'EXPEDITION_LAUNCHED', expeditionId: 'sendHunters' }), 'sendHunters');
  assert.equal(getEventTargetId({ type: 'SPACE_MISSION_COMPLETED', missionId: 'lowOrbitMission' }), 'lowOrbitMission');
  assert.equal(getEventTargetId({ type: 'UNKNOWN' }), null);
  assert.equal(getEventTargetId(null), null);
});

test('appendActivityEvents formats all 5 event types with compact game dates and newest-first order', () => {
  const logs = new Map();
  const snapshot = {
    activeTimelineId: 'timeline-1',
    timelines: [{ id: 'timeline-1', state: { tick: TICKS_PER_GAME_DAY } }],
  };

  const changed = appendActivityEvents(
    logs,
    [
      { type: 'BUILDING_PURCHASED', buildingId: 'gardenPlot', count: 1, source: 'player', timelineId: 'timeline-1' },
      { type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 'timeline-1' },
      { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: 2, assigned: 2, source: 'player', timelineId: 'timeline-1' },
      { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: -1, assigned: 1, source: 'player', timelineId: 'timeline-1' },
      { type: 'TECH_RESEARCHED', techId: 'agriculture', source: 'autoplay', timelineId: 'timeline-1' },
      { type: 'EXPEDITION_LAUNCHED', expeditionId: 'sendHunters', source: 'autoplay', timelineId: 'timeline-1' },
    ],
    snapshot,
  );

  assert.deepEqual([...changed], ['timeline-1']);
  const entries = logs.get('timeline-1');
  assert.equal(entries.length, 6);

  const formatted = entries.map(formatActivityEntry);
  assert.deepEqual(formatted[0], {
    dateText: 'Y1 · Spr 2',
    sourceLabel: 'Auto',
    source: 'autoplay',
    message: 'Send Hunters',
  });
  assert.deepEqual(formatted[1], {
    dateText: 'Y1 · Spr 2',
    sourceLabel: 'Auto',
    source: 'autoplay',
    message: 'Researched Agriculture',
  });
  assert.deepEqual(formatted[2], {
    dateText: 'Y1 · Spr 2',
    sourceLabel: 'Manual',
    source: 'player',
    message: 'Woodcutter −1 (1)',
  });
  assert.deepEqual(formatted[3], {
    dateText: 'Y1 · Spr 2',
    sourceLabel: 'Manual',
    source: 'player',
    message: 'Woodcutter +2 (2)',
  });
  assert.deepEqual(formatted[4], {
    dateText: 'Y1 · Spr 2',
    sourceLabel: 'Auto',
    source: 'autoplay',
    message: 'Refine Food',
  });
  assert.deepEqual(formatted[5], {
    dateText: 'Y1 · Spr 2',
    sourceLabel: 'Manual',
    source: 'player',
    message: 'Built Garden Plot (#1)',
  });
});

test('appendActivityEvents coalesces consecutive matching events and respects non-coalescing boundaries', () => {
  const logs = new Map();

  // Consecutive autoplay Refine Food coalesces into ×3
  appendActivityEvents(
    logs,
    [
      { type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 't1' },
      { type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 't1' },
    ],
    { timelines: [{ id: 't1', state: { tick: 2 * TICKS_PER_GAME_DAY } }] },
  );
  appendActivityEvents(
    logs,
    [{ type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 't1' }],
    { timelines: [{ id: 't1', state: { tick: 3 * TICKS_PER_GAME_DAY } }] },
  );

  assert.equal(logs.get('t1').length, 1);
  assert.equal(formatActivityEntry(logs.get('t1')[0]).message, 'Refine Food ×3');
  assert.equal(formatActivityEntry(logs.get('t1')[0]).dateText, 'Y1 · Spr 4');

  // Different source does NOT coalesce
  appendActivityEvents(
    logs,
    [{ type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'player', timelineId: 't1' }],
    { timelines: [{ id: 't1', state: { tick: 3 * TICKS_PER_GAME_DAY + 2 } }] },
  );
  assert.equal(logs.get('t1').length, 2);

  // Consecutive BUILDING_PURCHASED coalesces with latest count
  appendActivityEvents(
    logs,
    [
      { type: 'BUILDING_PURCHASED', buildingId: 'gardenPlot', count: 1, source: 'autoplay', timelineId: 't1' },
      { type: 'BUILDING_PURCHASED', buildingId: 'gardenPlot', count: 2, source: 'autoplay', timelineId: 't1' },
    ],
    { timelines: [{ id: 't1', state: { tick: 3 * TICKS_PER_GAME_DAY + 5 } }] },
  );
  assert.equal(formatActivityEntry(logs.get('t1')[0]).message, 'Built Garden Plot ×2 (#2)');

  // Same-sign JOB_ASSIGNED coalesces while opposite-sign splits
  appendActivityEvents(
    logs,
    [
      { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: 1, assigned: 1, source: 'player', timelineId: 't1' },
      { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: 2, assigned: 3, source: 'player', timelineId: 't1' },
      { type: 'JOB_ASSIGNED', jobId: 'woodcutter', delta: -1, assigned: 2, source: 'player', timelineId: 't1' },
    ],
    { timelines: [{ id: 't1', state: { tick: 4 * TICKS_PER_GAME_DAY } }] },
  );
  assert.equal(formatActivityEntry(logs.get('t1')[0]).message, 'Woodcutter −1 (2)');
  assert.equal(formatActivityEntry(logs.get('t1')[1]).message, 'Woodcutter +3 (3)');

  // Interleaved event breaks coalescing for subsequent identical events; bulk expeditions accumulate count
  appendActivityEvents(
    logs,
    [
      { type: 'RECIPE_CRAFTED', recipeId: 'refineFood', source: 'autoplay', timelineId: 't1' },
      { type: 'EXPEDITION_LAUNCHED', expeditionId: 'sendHunters', count: 4, source: 'autoplay', timelineId: 't1' },
      { type: 'EXPEDITION_LAUNCHED', expeditionId: 'sendHunters', count: 2, source: 'autoplay', timelineId: 't1' },
    ],
    { timelines: [{ id: 't1', state: { tick: 4 * TICKS_PER_GAME_DAY + 5 } }] },
  );
  assert.equal(formatActivityEntry(logs.get('t1')[0]).message, 'Send Hunters ×6');
  assert.equal(formatActivityEntry(logs.get('t1')[1]).message, 'Refine Food');
});

test('appendActivityEvents caps logs at MAX_ACTIVITY_LOG_ENTRIES, isolates timelines, and filters by source', () => {
  assert.deepEqual(ACTIVITY_FILTER_OPTIONS, ['all', 'autoplay', 'player']);

  const logs = new Map();
  const events = [];
  for (let i = 1; i <= MAX_ACTIVITY_LOG_ENTRIES + 5; i += 1) {
    // Alternate building IDs so entries do not coalesce
    const buildingId = i % 2 === 0 ? 'gardenPlot' : 'hut';
    events.push({
      type: 'BUILDING_PURCHASED',
      buildingId,
      count: i,
      source: i % 3 === 0 ? 'autoplay' : 'player',
      timelineId: 't1',
    });
  }
  events.push({
    type: 'TECH_RESEARCHED',
    techId: 'archery',
    source: 'autoplay',
    timelineId: 't2',
  });

  const changed = appendActivityEvents(logs, events, {
    timelines: [
      { id: 't1', state: { tick: 200 } },
      { id: 't2', state: { tick: TICKS_PER_SEASON } },
    ],
  });

  assert.deepEqual([...changed].sort(), ['t1', 't2']);
  assert.equal(logs.get('t1').length, MAX_ACTIVITY_LOG_ENTRIES);
  assert.equal(logs.get('t1')[0].count, MAX_ACTIVITY_LOG_ENTRIES + 5);
  assert.equal(logs.get('t2').length, 1);
  assert.equal(formatActivityEntry(logs.get('t2')[0]).dateText, 'Y1 · Sum 1');

  const t1Entries = logs.get('t1');
  assert.equal(filterActivityEntries(t1Entries, 'all').length, MAX_ACTIVITY_LOG_ENTRIES);
  assert.ok(filterActivityEntries(t1Entries, 'autoplay').every((e) => e.source === 'autoplay'));
  assert.ok(filterActivityEntries(t1Entries, 'player').every((e) => e.source === 'player'));
});

test('appendActivityEvents formats and coalesces BUILDING_TOGGLED across normal and starved events', () => {
  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 200 } }] };

  appendActivityEvents(
    logs,
    [
      { type: 'BUILDING_TOGGLED', buildingId: 'smelter', delta: 1, active: 1, owned: 3, source: 'player', timelineId: 't1' },
      { type: 'BUILDING_TOGGLED', buildingId: 'smelter', delta: 2, active: 3, owned: 3, source: 'player', timelineId: 't1' },
      { type: 'BUILDING_TOGGLED', buildingId: 'smelter', delta: -1, active: 2, owned: 3, reason: 'starved', source: 'player', timelineId: 't1' },
      { type: 'BUILDING_TOGGLED', buildingId: 'smelter', delta: -1, active: 1, owned: 3, source: 'autoplay', timelineId: 't1' },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 3);
  assert.equal(formatted[0].sourceLabel, 'Auto');
  assert.equal(formatted[0].message, 'Smelter −1 (1/3 on)');
  assert.equal(formatted[1].sourceLabel, 'Manual');
  assert.equal(formatted[1].message, 'Smelter starved −1 (2/3 on)');
  assert.equal(formatted[2].sourceLabel, 'Manual');
  assert.equal(formatted[2].message, 'Smelter +3 (3/3 on)');
});

test('appendActivityEvents formats UPGRADE_PURCHASED without coalescing and accumulates bulk RECIPE_CRAFTED counts', () => {
  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 8 * TICKS_PER_GAME_DAY } }] };

  appendActivityEvents(
    logs,
    [
      { type: 'RECIPE_CRAFTED', recipeId: 'craftBeam', count: 5, source: 'player', timelineId: 't1' },
      { type: 'RECIPE_CRAFTED', recipeId: 'craftBeam', count: 25, source: 'player', timelineId: 't1' },
      { type: 'UPGRADE_PURCHASED', upgradeId: 'mineralHoes', source: 'player', timelineId: 't1' },
      { type: 'UPGRADE_PURCHASED', upgradeId: 'mineralHoes', source: 'player', timelineId: 't1' },
      { type: 'UPGRADE_PURCHASED', upgradeId: 'foodEnrichment', source: 'autoplay', timelineId: 't1' },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 4);
  assert.deepEqual(formatted[0], {
    dateText: 'Y1 · Spr 9',
    sourceLabel: 'Auto',
    source: 'autoplay',
    message: 'Upgraded Food Enrichment',
  });
  assert.deepEqual(formatted[1], {
    dateText: 'Y1 · Spr 9',
    sourceLabel: 'Manual',
    source: 'player',
    message: 'Upgraded Mineral Hoes',
  });
  assert.deepEqual(formatted[2], {
    dateText: 'Y1 · Spr 9',
    sourceLabel: 'Manual',
    source: 'player',
    message: 'Upgraded Mineral Hoes',
  });
  assert.deepEqual(formatted[3], {
    dateText: 'Y1 · Spr 9',
    sourceLabel: 'Manual',
    source: 'player',
    message: 'Wooden Beam ×30',
  });
});

test('getEventTargetId and appendActivityEvents support Wave 1 Doctrine, Festival, and Faith Consecration events', () => {
  assert.equal(getEventTargetId({ type: 'DOCTRINE_ADOPTED', doctrineId: 'solarChant' }), 'solarChant');
  assert.equal(getEventTargetId({ type: 'FESTIVAL_STARTED' }), 'holdFestival');
  assert.equal(getEventTargetId({ type: 'FAITH_CONSECRATED' }), 'consecrateFaith');

  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 400 } }] };
  appendActivityEvents(
    logs,
    [
      { type: 'FESTIVAL_STARTED', source: 'player', timelineId: 't1' },
      {
        type: 'FAITH_CONSECRATED',
        faithSpent: 100,
        devotionGained: 150,
        tierUp: { tier: 1, name: 'Kindled Altar' },
        source: 'autoplay',
        timelineId: 't1',
      },
      { type: 'DOCTRINE_ADOPTED', doctrineId: 'solarChant', source: 'autoplay', timelineId: 't1' },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 3);
  assert.equal(formatted[0].message, 'Adopted Solar Chant');
  assert.equal(formatted[0].sourceLabel, 'Auto');
  assert.ok(formatted[1].message.includes('Consecrated Faith'));
  assert.ok(formatted[1].message.includes('+150'));
  assert.equal(formatted[2].message, 'Held Festival');
});

test('getEventTargetId and appendActivityEvents support Wave 2 Diplomacy, Embassy, and Trade events', () => {
  assert.equal(
    getEventTargetId({ type: 'POLITY_DISCOVERED', polityId: 'mountainClans' }),
    'mountainClans',
  );
  assert.equal(
    getEventTargetId({ type: 'EMBASSY_BUILT', polityId: 'mountainClans' }),
    'mountainClans',
  );
  assert.equal(
    getEventTargetId({ type: 'TRADE_EXECUTED', polityId: 'maritimeLeague' }),
    'maritimeLeague',
  );

  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 800 } }] };
  appendActivityEvents(
    logs,
    [
      { type: 'POLITY_DISCOVERED', polityId: 'maritimeLeague', source: 'player', timelineId: 't1' },
      { type: 'EMBASSY_BUILT', polityId: 'maritimeLeague', count: 1, source: 'autoplay', timelineId: 't1' },
      { type: 'EMBASSY_BUILT', polityId: 'maritimeLeague', count: 2, source: 'autoplay', timelineId: 't1' },
      { type: 'TRADE_EXECUTED', polityId: 'maritimeLeague', count: 5, source: 'player', timelineId: 't1' },
      { type: 'TRADE_EXECUTED', polityId: 'maritimeLeague', count: 3, source: 'player', timelineId: 't1' },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 3);
  assert.equal(formatted[0].message, 'Traded with Maritime League ×8');
  assert.equal(formatted[0].sourceLabel, 'Manual');
  assert.equal(formatted[1].message, 'Built Maritime League Embassy ×2 (#2)');
  assert.equal(formatted[1].sourceLabel, 'Auto');
  assert.equal(formatted[2].message, 'Discovered Maritime League');
});

test('getEventTargetId and appendActivityEvents support Wave 5 SPACE_MISSION_COMPLETED events without coalescing', () => {
  assert.equal(
    getEventTargetId({ type: 'SPACE_MISSION_COMPLETED', missionId: 'lunarMission' }),
    'lunarMission',
  );

  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 1000 } }] };
  appendActivityEvents(
    logs,
    [
      { type: 'SPACE_MISSION_COMPLETED', missionId: 'lowOrbitMission', source: 'player', timelineId: 't1' },
      { type: 'SPACE_MISSION_COMPLETED', missionId: 'lowOrbitMission', source: 'player', timelineId: 't1' },
      { type: 'SPACE_MISSION_COMPLETED', missionId: 'lunarMission', source: 'autoplay', timelineId: 't1' },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 3);
  assert.equal(formatted[0].sourceLabel, 'Auto');
  assert.equal(formatted[0].message, 'Completed Lunar Landing');
  assert.equal(formatted[1].sourceLabel, 'Manual');
  assert.equal(formatted[1].message, 'Completed Orbital Survey');
  assert.equal(formatted[2].sourceLabel, 'Manual');
  assert.equal(formatted[2].message, 'Completed Orbital Survey');
});

test('getEventTargetId and appendActivityEvents support Wave 6 meta events without coalescing', () => {
  assert.equal(getEventTargetId({ type: 'TIMELINE_RESET', legacyGained: 40, resets: 1 }), 'timelineReset');
  assert.equal(getEventTargetId({ type: 'EPOCH_PERK_PURCHASED', perkId: 'acceleratedTempo' }), 'acceleratedTempo');
  assert.equal(getEventTargetId({ type: 'CHALLENGE_STARTED', challengeId: 'ironman' }), 'ironman');
  assert.equal(getEventTargetId({ type: 'CHALLENGE_COMPLETED', challengeId: 'ironman', legacyGained: 50 }), 'ironman');
  assert.equal(getEventTargetId({ type: 'CHALLENGE_ABANDONED', challengeId: 'autarky' }), 'autarky');

  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 1200 } }] };
  appendActivityEvents(
    logs,
    [
      { type: 'TIMELINE_RESET', legacyGained: 42, resets: 1, source: 'player', timelineId: 't1' },
      { type: 'EPOCH_PERK_PURCHASED', perkId: 'acceleratedTempo', source: 'player', timelineId: 't1' },
      { type: 'CHALLENGE_STARTED', challengeId: 'ironman', source: 'player', timelineId: 't1' },
      { type: 'CHALLENGE_COMPLETED', challengeId: 'ironman', legacyGained: 50, source: 'player', timelineId: 't1' },
      { type: 'CHALLENGE_ABANDONED', challengeId: 'autarky', source: 'player', timelineId: 't1' },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 5);
  assert.equal(formatted[0].message, 'Abandoned Challenge: Autarky');
  assert.equal(formatted[1].message, 'Completed Challenge: Ironman (+50 Legacy)');
  assert.equal(formatted[2].message, 'Started Challenge: Ironman');
  assert.equal(formatted[3].message, 'Unlocked Epoch Perk: Accelerated Tempo');
  assert.equal(formatted[4].message, 'Timeline Reset #1 (+42 Legacy)');
});

test('getEventTargetId and appendActivityEvents support Wave 7 EPOCH_LEAPED and carry-over TIMELINE_RESET', () => {
  assert.equal(getEventTargetId({ type: 'EPOCH_LEAPED', leapId: 'seasonLeap' }), 'seasonLeap');

  const logs = new Map();
  const snapshot = { timelines: [{ id: 't1', state: { tick: 1500 } }] };
  appendActivityEvents(
    logs,
    [
      { type: 'EPOCH_LEAPED', leapId: 'seasonLeap', ticksLeaped: 900, source: 'player', timelineId: 't1' },
      { type: 'EPOCH_LEAPED', leapId: 'seasonLeap', ticksLeaped: 900, source: 'player', timelineId: 't1' },
      {
        type: 'TIMELINE_RESET',
        legacyGained: 180,
        resets: 2,
        carryOverFraction: 0.04,
        carriedResourceCount: 10,
        source: 'player',
        timelineId: 't1',
      },
    ],
    snapshot,
  );

  const formatted = logs.get('t1').map(formatActivityEntry);
  assert.equal(formatted.length, 3);
  assert.equal(formatted[0].message, 'Timeline Reset #2 (+180 Legacy) · Carry-over 4%');
  assert.equal(formatted[1].message, 'Epoch Leap: Seasonal Leap (+1 Season (90 days))');
  assert.equal(formatted[2].message, 'Epoch Leap: Seasonal Leap (+1 Season (90 days))');
});
