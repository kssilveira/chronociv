/**
 * Clean-room 24x24 inline SVG icon system for ChronoCiv.
 * Pure declarative vector primitives rendered without innerHTML so icons adapt
 * automatically to every Chronicle Theme via currentColor and work in Node stubs.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

function freezeIconMap(map) {
  for (const primitives of Object.values(map)) {
    for (const entry of primitives) {
      Object.freeze(entry[1]);
      Object.freeze(entry);
    }
    Object.freeze(primitives);
  }
  return Object.freeze(map);
}

export const ICONS = freezeIconMap({
  // ---------------------------------------------------------------------------
  // Resources (all 38 RESOURCES)
  // ---------------------------------------------------------------------------
  'resource:food': [
    ['path', { d: 'M12 21V7' }],
    ['path', { d: 'M12 15c-3 0-5-2-5-4 2.5 0 4.5 1.2 5 4Z' }],
    ['path', { d: 'M12 12c3 0 5-2 5-4-2.5 0-4.5 1.2-5 4Z' }],
    ['path', { d: 'M12 8c-2.2 0-3.8-1.5-3.8-3.5 2 0 3.4 1.1 3.8 3.5Z' }],
    ['path', { d: 'M12 5c2.2 0 3.8-1.5 3.8-3.5-2 0-3.4 1.1-3.8 3.5Z' }],
  ],
  'resource:wood': [
    ['ellipse', { cx: 7, cy: 12, rx: 3, ry: 5 }],
    ['path', { d: 'M7 7h10c1.7 0 3 2.2 3 5s-1.3 5-3 5H7' }],
    ['path', { d: 'M11 10.5h5' }],
    ['path', { d: 'M12.5 14h4.5' }],
  ],
  'resource:minerals': [
    ['polygon', { points: '12 3 19 8 20 17 13 21 5 18 4 9 12 3' }],
    ['path', { d: 'M12 3v8l7 6' }],
    ['path', { d: 'M12 11l-7 7' }],
  ],
  'resource:iron': [
    ['polygon', { points: '5 16 7 8 17 8 19 16 5 16' }],
    ['path', { d: 'M7.5 11.5h9' }],
    ['path', { d: 'M4 19h16' }],
  ],
  'resource:gold': [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['circle', { cx: 12, cy: 12, r: 4.5 }],
    ['path', { d: 'M12 9.5v5' }],
  ],
  'resource:coal': [
    ['polygon', { points: '8 4 16 5 20 11 18 19 9 20 4 14 8 4' }],
    ['path', { d: 'M9 9l4 2 3-3' }],
    ['path', { d: 'M13 11l-1 6' }],
  ],
  'resource:science': [
    ['path', { d: 'M9 3h6' }],
    ['path', { d: 'M10 3v5l-5.5 9.5A2 2 0 0 0 6.2 20.5h11.6a2 2 0 0 0 1.7-3L14 8V3' }],
    ['path', { d: 'M7.5 15h9' }],
  ],
  'resource:culture': [
    ['path', { d: 'M7 4c0 4 2 6 2 10s-2 6-2 6' }],
    ['path', { d: 'M17 4c0 4-2 6-2 10s2 6 2 6' }],
    ['path', { d: 'M7 6h10' }],
    ['path', { d: 'M8 19h8' }],
    ['path', { d: 'M12 6v13' }],
  ],
  'resource:stamina': [
    ['path', { d: 'M4 13h7l-1.5 7 9.5-10h-6.5L14 4 4 13Z' }],
  ],
  'resource:furs': [
    ['path', { d: 'M7 4l5 2 5-2 2 5-2 11H7L5 9l2-5Z' }],
    ['path', { d: 'M9 9l3 3 3-3' }],
    ['path', { d: 'M12 12v6' }],
  ],
  'resource:ivory': [
    ['path', { d: 'M6 19c6 0 12-5 13-14-3 5-7 8-13 9v5Z' }],
    ['path', { d: 'M6 14.5v4.5' }],
  ],
  'resource:whiteStags': [
    ['path', { d: 'M12 20v-7' }],
    ['path', { d: 'M12 13c-3-1-5-4-6-8' }],
    ['path', { d: 'M12 13c3-1 5-4 6-8' }],
    ['path', { d: 'M8.5 9.5L6 7' }],
    ['path', { d: 'M15.5 9.5L18 7' }],
    ['circle', { cx: 12, cy: 15, r: 2 }],
  ],
  'resource:beam': [
    ['polygon', { points: '3 10 15 4 21 7 9 13 3 10' }],
    ['path', { d: 'M3 10v5l6 3 12-6V7' }],
    ['path', { d: 'M9 13v5' }],
  ],
  'resource:slab': [
    ['rect', { x: 4, y: 6, width: 16, height: 12, rx: 1.5 }],
    ['path', { d: 'M4 12h16' }],
    ['path', { d: 'M12 6v6' }],
  ],
  'resource:plate': [
    ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }],
    ['circle', { cx: 8, cy: 8, r: 1 }],
    ['circle', { cx: 16, cy: 8, r: 1 }],
    ['circle', { cx: 8, cy: 16, r: 1 }],
    ['circle', { cx: 16, cy: 16, r: 1 }],
  ],
  'resource:steel': [
    ['path', { d: 'M5 5h14' }],
    ['path', { d: 'M5 19h14' }],
    ['path', { d: 'M9 5v14' }],
    ['path', { d: 'M15 5v14' }],
  ],
  'resource:gear': [
    ['circle', { cx: 12, cy: 12, r: 3.5 }],
    ['circle', { cx: 12, cy: 12, r: 7 }],
    ['path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1' }],
  ],
  'resource:scaffold': [
    ['rect', { x: 5, y: 4, width: 14, height: 16 }],
    ['path', { d: 'M5 12h14' }],
    ['path', { d: 'M5 4l14 8M19 4L5 12M5 12l14 8M19 12L5 20' }],
  ],
  'resource:parchment': [
    ['path', { d: 'M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z' }],
    ['path', { d: 'M8 9h7M8 13h7M8 17h4' }],
  ],
  'resource:manuscript': [
    ['path', { d: 'M12 6c-2.5-1.5-5.5-1.5-8 0v12c2.5-1.5 5.5-1.5 8 0' }],
    ['path', { d: 'M12 6c2.5-1.5 5.5-1.5 8 0v12c-2.5-1.5-5.5-1.5-8 0' }],
    ['path', { d: 'M12 6v12' }],
  ],
  'resource:compendium': [
    ['path', { d: 'M5 4.5A2.5 2.5 0 0 1 7.5 2H19v20H7.5A2.5 2.5 0 0 1 5 19.5v-15Z' }],
    ['path', { d: 'M5 18h14' }],
    ['path', { d: 'M9 7h6M9 11h6' }],
  ],
  'resource:megalith': [
    ['polygon', { points: '12 2 16 7 17 21 7 21 8 7 12 2' }],
    ['path', { d: 'M10 12h4M10 16h4' }],
  ],
  'resource:faith': [
    ['circle', { cx: 12, cy: 12, r: 4 }],
    ['path', { d: 'M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3' }],
  ],
  'resource:antiquities': [
    ['path', { d: 'M9 4h6l-1 3c2.5 1.5 4 4 4 7 0 3.5-2.5 6-6 6s-6-2.5-6-6c0-3 1.5-5.5 4-7L9 4Z' }],
    ['path', { d: 'M8 8c-2 0-3 1.5-3 3s1 2.5 2.5 2.5' }],
    ['path', { d: 'M16 8c2 0 3 1.5 3 3s-1 2.5-2.5 2.5' }],
  ],
  'resource:titanium': [
    ['polygon', { points: '12 2 20 7 20 17 12 22 4 17 4 7 12 2' }],
    ['polygon', { points: '12 7 16 9.5 16 14.5 12 17 8 14.5 8 9.5 12 7' }],
  ],
  'resource:blueprint': [
    ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 1.5 }],
    ['path', { d: 'M7 9h6v6H7z' }],
    ['path', { d: 'M15 9h3M15 12h3M15 15h2' }],
  ],
  'resource:spices': [
    ['path', { d: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4' }],
    ['circle', { cx: 12, cy: 12, r: 3 }],
  ],
  'resource:silk': [
    ['path', { d: 'M6 4h12M6 20h12' }],
    ['path', { d: 'M8 4c3 3-3 5 0 8s3 5 0 8' }],
    ['path', { d: 'M16 4c-3 3 3 5 0 8s-3 5 0 8' }],
    ['path', { d: 'M12 4v16' }],
  ],
  'resource:oil': [
    ['path', { d: 'M12 3c4 5.5 6 8.5 6 11.5a6 6 0 0 1-12 0C6 11.5 8 8.5 12 3Z' }],
    ['path', { d: 'M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5' }],
  ],
  'resource:concrete': [
    ['rect', { x: 4, y: 12, width: 16, height: 7, rx: 1 }],
    ['rect', { x: 7, y: 5, width: 10, height: 7, rx: 1 }],
    ['path', { d: 'M10 15.5h4' }],
  ],
  'resource:alloy': [
    ['polygon', { points: '4 11 10 5 14 9 8 15 4 11' }],
    ['polygon', { points: '10 15 16 9 20 13 14 19 10 15' }],
  ],
  'resource:kerosene': [
    ['path', { d: 'M7 7h8l3 3v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z' }],
    ['path', { d: 'M9 4h4v3H9z' }],
    ['path', { d: 'M9 12l6 6M15 12l-6 6' }],
  ],
  'resource:starchart': [
    ['circle', { cx: 6, cy: 17, r: 1.5 }],
    ['circle', { cx: 11, cy: 9, r: 1.5 }],
    ['circle', { cx: 18, cy: 14, r: 1.5 }],
    ['circle', { cx: 17, cy: 5, r: 1.5 }],
    ['path', { d: 'M7.2 15.7l3-5.2M12.5 9.8l4.2 3.3M12.2 8l3.6-2.2' }],
  ],
  'resource:uranium': [
    ['circle', { cx: 12, cy: 12, r: 2 }],
    ['path', { d: 'M12 7a5 5 0 0 0-4.3 2.5L5.5 5.7A9 9 0 0 1 12 3v4Z' }],
    ['path', { d: 'M16.3 9.5A5 5 0 0 0 12 7V3a9 9 0 0 1 7.8 4.5l-3.5 2Z' }],
    ['path', { d: 'M9.5 16.3a5 5 0 0 0 5 0l2.2 3.8a9 9 0 0 1-9.4 0l2.2-3.8Z' }],
  ],
  'resource:helion': [
    ['circle', { cx: 12, cy: 12, r: 4 }],
    ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 4 }],
    ['circle', { cx: 19, cy: 12, r: 1.5 }],
  ],
  'resource:exoticIsotope': [
    ['polygon', { points: '12 2 21 12 12 22 3 12 12 2' }],
    ['circle', { cx: 12, cy: 12, r: 3.5 }],
    ['path', { d: 'M12 2v6.5M12 15.5V22M3 12h5.5M15.5 12H21' }],
  ],
  'resource:antimatter': [
    ['circle', { cx: 12, cy: 12, r: 2.5 }],
    ['ellipse', { cx: 12, cy: 12, rx: 9, ry: 4, transform: 'rotate(45 12 12)' }],
    ['ellipse', { cx: 12, cy: 12, rx: 9, ry: 4, transform: 'rotate(-45 12 12)' }],
  ],
  'resource:chronoCell': [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M8.5 7h7l-3.5 5 3.5 5h-7l3.5-5-3.5-5Z' }],
  ],

  // ---------------------------------------------------------------------------
  // Quick-Nav & Domain Sections (10)
  // ---------------------------------------------------------------------------
  'nav:resources': [
    ['path', { d: 'M3 7l9-4 9 4-9 4-9-4Z' }],
    ['path', { d: 'M3 12l9 4 9-4' }],
    ['path', { d: 'M3 17l9 4 9-4' }],
  ],
  'nav:settlement': [
    ['path', { d: 'M3 11l9-7 9 7' }],
    ['path', { d: 'M5 10v10h14V10' }],
    ['path', { d: 'M10 20v-5h4v5' }],
  ],
  'nav:industry': [
    ['path', { d: 'M3 20V9l6 4V9l6 4V4h6v16H3Z' }],
    ['path', { d: 'M17 8h2M17 12h2' }],
  ],
  'nav:research': [
    ['path', { d: 'M6 19h12' }],
    ['path', { d: 'M9 19l3-10 3 4-2 6' }],
    ['path', { d: 'M10 4l7 5-2.5 3.5-7-5L10 4Z' }],
  ],
  'nav:trade': [
    ['path', { d: 'M4 17h16l-2 4H6l-2-4Z' }],
    ['path', { d: 'M12 3v14' }],
    ['path', { d: 'M12 4l6 9H12' }],
    ['path', { d: 'M12 7L7 13h5' }],
  ],
  'nav:faith': [
    ['path', { d: 'M5 20V11a7 7 0 0 1 14 0v9' }],
    ['path', { d: 'M3 20h18' }],
    ['path', { d: 'M12 2v3' }],
    ['path', { d: 'M10 20v-5a2 2 0 0 1 4 0v5' }],
  ],
  'nav:space': [
    ['path', { d: 'M12 2c3.5 2.5 5 6.5 5 11l-5 4-5-4c0-4.5 1.5-8.5 5-11Z' }],
    ['circle', { cx: 12, cy: 10, r: 1.8 }],
    ['path', { d: 'M7 13l-3 3 3 1M17 13l3 3-3 1M10 18l2 4 2-4' }],
  ],
  'nav:chronology': [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 7v5l3.5 2.5' }],
    ['path', { d: 'M5 4l2 2M19 4l-2 2' }],
  ],
  'nav:legacy': [
    ['polygon', { points: '12 3 14.8 8.8 21 9.7 16.5 14.1 17.6 20.3 12 17.4 6.4 20.3 7.5 14.1 3 9.7 9.2 8.8 12 3' }],
  ],
  'nav:activity': [
    ['path', { d: 'M3 12h4l2.5-6 4 12 2.5-6H21' }],
  ],

  // ---------------------------------------------------------------------------
  // Eras (all 9 ERAS)
  // ---------------------------------------------------------------------------
  'era:era1': [
    ['path', { d: 'M4 19h16' }],
    ['path', { d: 'M12 4c2.5 3 4 5.5 4 8a4 4 0 0 1-8 0c0-2.5 1.5-5 4-8Z' }],
    ['path', { d: 'M12 12v4' }],
  ],
  'era:era2': [
    ['path', { d: 'M5 17h14l-2-5H7l-2 5Z' }],
    ['path', { d: 'M9 12V6h6v6' }],
    ['path', { d: 'M5 20h14' }],
  ],
  'era:era3': [
    ['path', { d: 'M3 9l9-5 9 5H3Z' }],
    ['path', { d: 'M6 9v9M10 9v9M14 9v9M18 9v9' }],
    ['path', { d: 'M4 20h16' }],
  ],
  'era:era4': [
    ['circle', { cx: 9, cy: 14, r: 3 }],
    ['circle', { cx: 16, cy: 8, r: 2.5 }],
    ['path', { d: 'M9 8v2M9 18v2M3 14h2M13 14h2' }],
    ['path', { d: 'M16 3v1.5M16 11.5V13M11.5 8H13M19 8h1.5' }],
  ],
  'era:era5': [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['polygon', { points: '12 7 14 11 18 12 14 13 12 17 10 13 6 12 10 11 12 7' }],
  ],
  'era:era6': [
    ['path', { d: 'M12 3L6 20M12 3l6 17' }],
    ['path', { d: 'M5 9h14M7 14h10' }],
  ],
  'era:era7': [
    ['circle', { cx: 12, cy: 12, r: 2 }],
    ['ellipse', { cx: 12, cy: 12, rx: 9, ry: 3.5 }],
    ['ellipse', { cx: 12, cy: 12, rx: 9, ry: 3.5, transform: 'rotate(60 12 12)' }],
    ['ellipse', { cx: 12, cy: 12, rx: 9, ry: 3.5, transform: 'rotate(-60 12 12)' }],
  ],
  'era:era8': [
    ['path', { d: 'M5 17c4-6 10-9 15-10-1 5-4 11-10 15l-5-5Z' }],
    ['circle', { cx: 14, cy: 10, r: 1.5 }],
    ['path', { d: 'M4 20l3-3' }],
  ],
  'era:era9': [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['path', { d: 'M9 8.5h6l-3 3.5 3 3.5H9l3-3.5-3-3.5Z' }],
    ['path', { d: 'M12 2v2M12 20v2' }],
  ],

  // ---------------------------------------------------------------------------
  // Jobs (all 8 JOBS)
  // ---------------------------------------------------------------------------
  'job:woodcutter': [
    ['path', { d: 'M5 19L16 8' }],
    ['path', { d: 'M14 4l6 6-4 2-4-4 2-4Z' }],
  ],
  'job:farmer': [
    ['path', { d: 'M6 19L16 9' }],
    ['path', { d: 'M18 5c-4 0-7 2-8 6 2.5-1 5.5-1 8-6Z' }],
  ],
  'job:scholar': [
    ['polygon', { points: '12 4 21 9 12 14 3 9 12 4' }],
    ['path', { d: 'M7 11.5V17c0 1.5 2.2 3 5 3s5-1.5 5-3v-5.5' }],
    ['path', { d: 'M21 9v6' }],
  ],
  'job:hunter': [
    ['path', { d: 'M5 19c2-7 7-12 14-14' }],
    ['path', { d: 'M5 19L19 5' }],
    ['path', { d: 'M14 5h5v5' }],
  ],
  'job:miner': [
    ['path', { d: 'M5 19L15 9' }],
    ['path', { d: 'M10 4c4 0 8 4 8 8' }],
    ['path', { d: 'M15 9l4-4' }],
  ],
  'job:priest': [
    ['path', { d: 'M7 5h10v3a5 5 0 0 1-10 0V5Z' }],
    ['path', { d: 'M12 13v6M8 19h8' }],
  ],
  'job:geologist': [
    ['polygon', { points: '12 3 19 9 16 19 8 19 5 9 12 3' }],
    ['path', { d: 'M7 13h10M9 8l3 5 3-5' }],
  ],
  'job:engineer': [
    ['path', { d: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5 2-3Z' }],
  ],

  // ---------------------------------------------------------------------------
  // Seasons (4) & Weather States (3)
  // ---------------------------------------------------------------------------
  'season:spring': [
    ['path', { d: 'M12 20V10' }],
    ['path', { d: 'M12 13c-4 0-6-3-6-6 3.5 0 6 2 6 6Z' }],
    ['path', { d: 'M12 10c4 0 6-3 6-6-3.5 0-6 2-6 6Z' }],
  ],
  'season:summer': [
    ['circle', { cx: 12, cy: 12, r: 4.5 }],
    ['path', { d: 'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8' }],
  ],
  'season:autumn': [
    ['path', { d: 'M12 3l3 4 4-1-2 4 3 3-5 1 1 4-4-2-4 2 1-4-5-1 3-3-2-4 4 1 3-4Z' }],
    ['path', { d: 'M12 15v6' }],
  ],
  'season:winter': [
    ['path', { d: 'M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17' }],
    ['path', { d: 'M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5' }],
  ],
  'weather:warm': [
    ['circle', { cx: 12, cy: 10, r: 4 }],
    ['path', { d: 'M12 3v1.5M5 10H3.5M20.5 10H19M7 5l1 1M17 5l-1 1' }],
    ['path', { d: 'M6 18c2-1.5 4 1.5 6 0s4 1.5 6 0' }],
  ],
  'weather:normal': [
    ['path', { d: 'M7 17h10a4 4 0 0 0 .5-8 5 5 0 0 0-9.7-1A3.5 3.5 0 0 0 7 17Z' }],
  ],
  'weather:harsh': [
    ['path', { d: 'M6 14h11a3.5 3.5 0 0 0 .4-7 4.5 4.5 0 0 0-8.8-.8A3 3 0 0 0 6 14Z' }],
    ['path', { d: 'M8 17l-1.5 3M13 17l-1.5 3M17 17l-1.5 3' }],
  ],

  // ---------------------------------------------------------------------------
  // Challenges (all 4 CHALLENGES)
  // ---------------------------------------------------------------------------
  'challenge:endlessWinter': [
    ['path', { d: 'M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3Z' }],
    ['path', { d: 'M12 8v8M8.5 10l7 4M15.5 10l-7 4' }],
  ],
  'challenge:autarky': [
    ['path', { d: 'M4 20V8l3-3v3h3V5l4 0v3h3V5l3 3v12H4Z' }],
    ['path', { d: 'M10 20v-5a2 2 0 0 1 4 0v5' }],
  ],
  'challenge:frugalStores': [
    ['rect', { x: 4, y: 8, width: 16, height: 12, rx: 1.5 }],
    ['path', { d: 'M4 13h16' }],
    ['path', { d: 'M9 8V6a3 3 0 0 1 6 0v2' }],
  ],
  'challenge:ironman': [
    ['path', { d: 'M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3Z' }],
    ['path', { d: 'M9 10h6l-1 5h-4l-1-5Z' }],
  ],

  // ---------------------------------------------------------------------------
  // Cosmetic Crests (all 8 COSMETIC_CRESTS)
  // ---------------------------------------------------------------------------
  'crest:none': [
    ['circle', { cx: 12, cy: 12, r: 7 }],
    ['path', { d: 'M8 12h8' }],
  ],
  'crest:epochWanderer': [
    ['polygon', { points: '12 2 14.4 9.6 22 12 14.4 14.4 12 22 9.6 14.4 2 12 9.6 9.6 12 2' }],
  ],
  'crest:frostbearer': [
    ['path', { d: 'M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1' }],
    ['circle', { cx: 12, cy: 12, r: 3 }],
  ],
  'crest:selfReliant': [
    ['path', { d: 'M5 19L17 7' }],
    ['path', { d: 'M14 4l6 6-2 2-6-6 2-2Z' }],
    ['path', { d: 'M19 19L7 7' }],
  ],
  'crest:tightship': [
    ['polygon', { points: '12 3 20 12 12 21 4 12 12 3' }],
    ['polygon', { points: '12 8 15 12 12 16 9 12 12 8' }],
  ],
  'crest:ironSovereign': [
    ['path', { d: 'M4 17l2-9 6 4 6-4 2 9H4Z' }],
    ['path', { d: 'M4 20h16' }],
  ],
  'crest:architectOfAges': [
    ['path', { d: 'M12 3l6 17M12 3L6 20' }],
    ['path', { d: 'M7 14h10' }],
    ['circle', { cx: 12, cy: 4, r: 1.5 }],
  ],
  'crest:chronoKeeper': [
    ['path', { d: 'M7 4h10l-5 8 5 8H7l5-8-5-8Z' }],
    ['path', { d: 'M3 10h3M18 10h3M4 14h2M18 14h2' }],
  ],

  // ---------------------------------------------------------------------------
  // Core UI Controls & Indicators
  // ---------------------------------------------------------------------------
  'ui:auto': [
    ['path', { d: 'M20 12a8 8 0 0 1-14.3 4.9' }],
    ['path', { d: 'M4 12a8 8 0 0 1 14.3-4.9' }],
    ['polyline', { points: '18 4 19 8 15 8' }],
    ['polyline', { points: '6 20 5 16 9 16' }],
  ],
  'ui:speed': [
    ['polygon', { points: '4 6 12 12 4 18 4 6' }],
    ['polygon', { points: '13 6 21 12 13 18 13 6' }],
  ],
  'ui:power': [
    ['polygon', { points: '13 2 5 13 11 13 10 22 19 11 13 11 13 2' }],
  ],
  'ui:brownout': [
    ['polygon', { points: '13 2 5 13 11 13 10 22 19 11 13 11 13 2' }],
    ['path', { d: 'M4 4l16 16' }],
  ],
  'ui:festival': [
    ['path', { d: 'M4 6c2.5 2 5.5 2 8 0 2.5 2 5.5 2 8 0' }],
    ['polygon', { points: '6 7 8 13 10 7' }],
    ['polygon', { points: '14 7 16 13 18 7' }],
    ['path', { d: 'M12 15v5M9 18h6' }],
  ],
  'ui:trophy': [
    ['path', { d: 'M8 4h8v6a4 4 0 0 1-8 0V4Z' }],
    ['path', { d: 'M8 6H5a2 2 0 0 0 0 4h3M16 6h3a2 2 0 0 1 0 4h-3' }],
    ['path', { d: 'M12 14v5M8 19h8' }],
  ],
  'ui:legacy': [
    ['path', { d: 'M12 3v12' }],
    ['polyline', { points: '7 8 12 3 17 8' }],
    ['path', { d: 'M5 18h14M7 21h10' }],
  ],
  'ui:reset': [
    ['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }],
    ['polyline', { points: '3 3 3 8 8 8' }],
  ],
  'ui:epochLeap': [
    ['path', { d: 'M4 16c2-6 10-10 16-6' }],
    ['polyline', { points: '16 6 20 10 15 12' }],
    ['circle', { cx: 6, cy: 17, r: 2 }],
  ],
  'ui:save': [
    ['path', { d: 'M5 4h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z' }],
    ['path', { d: 'M8 4v5h7V4' }],
    ['rect', { x: 8, y: 13, width: 8, height: 7 }],
  ],
  'ui:compact': [
    ['polyline', { points: '4 9 9 9 9 4' }],
    ['polyline', { points: '20 15 15 15 15 20' }],
    ['path', { d: 'M9 9L3 3M15 15l6 6' }],
  ],
  'ui:hideLocked': [
    ['path', { d: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z' }],
    ['circle', { cx: 12, cy: 12, r: 2.5 }],
    ['path', { d: 'M4 4l16 16' }],
  ],
  'ui:collapse': [
    ['polyline', { points: '7 11 12 6 17 11' }],
    ['polyline', { points: '7 18 12 13 17 18' }],
  ],
  'ui:tutorial': [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['polygon', { points: '10 8 16 12 10 16 10 8' }],
  ],
  'ui:timeline': [
    ['circle', { cx: 6, cy: 12, r: 2.5 }],
    ['circle', { cx: 18, cy: 6, r: 2.5 }],
    ['circle', { cx: 18, cy: 18, r: 2.5 }],
    ['path', { d: 'M8.5 12h4l3.5-4.5M12.5 12l3.5 4.5' }],
  ],
  'ui:rename': [
    ['path', { d: 'M4 20h4l11-11-4-4L4 16v4Z' }],
    ['path', { d: 'M13 7l4 4' }],
  ],

  // ---------------------------------------------------------------------------
  // Buildings (all 50 BUILDINGS)
  // ---------------------------------------------------------------------------
  'building:gardenPlot': [
    ['path', { d: 'M4 19h16' }],
    ['path', { d: 'M6 15h12' }],
    ['path', { d: 'M12 15V7' }],
    ['path', { d: 'M12 11c-3 0-4.5-2-4.5-4 2.5 0 4.2 1.2 4.5 4Z' }],
    ['path', { d: 'M12 9c3 0 4.5-2 4.5-4-2.5 0-4.2 1.2-4.5 4Z' }],
  ],
  'building:hut': [
    ['path', { d: 'M3 19L12 5l9 14H3Z' }],
    ['path', { d: 'M10 19v-5h4v5' }],
    ['path', { d: 'M10 5l2-2 2 2' }],
  ],
  'building:library': [
    ['path', { d: 'M4 19h16' }],
    ['path', { d: 'M6 7h4v12H6zM10 5h4v14h-4zM14 8h4v11h-4z' }],
  ],
  'building:barn': [
    ['path', { d: 'M4 20V11l3-5 5-3 5 3 3 5v9H4Z' }],
    ['path', { d: 'M9 20v-6h6v6' }],
    ['path', { d: 'M9 14l6 6M15 14l-6 6' }],
  ],
  'building:workshop': [
    ['path', { d: 'M4 13h16' }],
    ['path', { d: 'M6 13v7M18 13v7' }],
    ['path', { d: 'M10 10V5h6v3h-4v2' }],
  ],
  'building:pasture': [
    ['path', { d: 'M4 18h16M4 13h16' }],
    ['path', { d: 'M6 9v11M12 9v11M18 9v11' }],
    ['path', { d: 'M9 7c0-2 1.5-3 3-3s3 1 3 3' }],
  ],
  'building:stagPasture': [
    ['path', { d: 'M4 19h16M5 14h14' }],
    ['path', { d: 'M6 11v8M18 11v8' }],
    ['path', { d: 'M12 14V8M12 8c-2.5-.8-4-2.5-4.5-4.5M12 8c2.5-.8 4-2.5 4.5-4.5' }],
  ],
  'building:mine': [
    ['path', { d: 'M4 20V12a8 8 0 0 1 16 0v8' }],
    ['path', { d: 'M8 20v-7a4 4 0 0 1 8 0v7' }],
    ['path', { d: 'M10 17h4M9 20l1.5-4M15 20l-1.5-4' }],
  ],
  'building:smelter': [
    ['path', { d: 'M7 4h6l1 7H6l1-7Z' }],
    ['path', { d: 'M5 11h14v9H5z' }],
    ['path', { d: 'M9 15h6v5H9z' }],
  ],
  'building:academy': [
    ['path', { d: 'M3 9l9-5 9 5H3Z' }],
    ['path', { d: 'M5 9v11h14V9' }],
    ['circle', { cx: 12, cy: 13, r: 2 }],
    ['path', { d: 'M9 20v-3h6v3' }],
  ],
  'building:logHouse': [
    ['path', { d: 'M3 11l9-6 9 6' }],
    ['path', { d: 'M5 11v9h14v-9' }],
    ['path', { d: 'M5 14h14M5 17h14' }],
    ['path', { d: 'M15 7V4h2v4.5' }],
  ],
  'building:lumberMill': [
    ['circle', { cx: 12, cy: 12, r: 6 }],
    ['circle', { cx: 12, cy: 12, r: 2 }],
    ['path', { d: 'M12 3v3M12 18v3M3 12h3M18 12h3' }],
    ['path', { d: 'M4 20h16' }],
  ],
  'building:aqueduct': [
    ['path', { d: 'M3 6h18v3H3z' }],
    ['path', { d: 'M4 9v11M12 9v11M20 9v11' }],
    ['path', { d: 'M4 15a4 4 0 0 1 8 0M12 15a4 4 0 0 1 8 0' }],
  ],
  'building:warehouse': [
    ['path', { d: 'M3 10l9-5 9 5v10H3V10Z' }],
    ['path', { d: 'M7 20v-7h10v7' }],
    ['path', { d: 'M7 16h10' }],
  ],
  'building:amphitheatre': [
    ['path', { d: 'M4 10a8 8 0 0 0 16 0' }],
    ['path', { d: 'M7 10a5 5 0 0 0 10 0' }],
    ['path', { d: 'M3 10h18M5 19h14' }],
  ],
  'building:tradepost': [
    ['path', { d: 'M4 9l2-4h12l2 4H4Z' }],
    ['path', { d: 'M5 9v11h14V9' }],
    ['path', { d: 'M4 13h16' }],
    ['circle', { cx: 12, cy: 16.5, r: 1.5 }],
  ],
  'building:temple': [
    ['path', { d: 'M4 9l8-5 8 5H4Z' }],
    ['path', { d: 'M6 9v8M10 9v8M14 9v8M18 9v8' }],
    ['path', { d: 'M3 20h18M5 17h14' }],
  ],
  'building:chapel': [
    ['path', { d: 'M12 2v5' }],
    ['path', { d: 'M6 12l6-5 6 5v8H6v-8Z' }],
    ['path', { d: 'M10 20v-4a2 2 0 0 1 4 0v4' }],
  ],
  'building:sanctuaryGrove': [
    ['path', { d: 'M7 20v-7M17 20v-7' }],
    ['circle', { cx: 7, cy: 9, r: 4 }],
    ['circle', { cx: 17, cy: 9, r: 4 }],
    ['path', { d: 'M10 20h4v-3h-4v3Z' }],
  ],
  'building:monument': [
    ['polygon', { points: '12 2 15 7 15 17 9 17 9 7 12 2' }],
    ['path', { d: 'M6 20h12M8 17h8' }],
  ],
  'building:harbor': [
    ['path', { d: 'M3 14h15' }],
    ['path', { d: 'M6 10v7M12 10v7' }],
    ['path', { d: 'M4 19c2-1.5 4 1.5 6 0s4 1.5 6 0 4 1.5 5 0' }],
    ['circle', { cx: 17, cy: 10, r: 1.5 }],
  ],
  'building:tradeShip': [
    ['path', { d: 'M4 16h16l-2 4H6l-2-4Z' }],
    ['path', { d: 'M12 4v12' }],
    ['path', { d: 'M7 7h10l-1 6H8L7 7Z' }],
  ],
  'building:quarry': [
    ['path', { d: 'M3 8h6v4h6v4h6v4H3V8Z' }],
    ['path', { d: 'M15 4l3 3-3 3' }],
  ],
  'building:mint': [
    ['rect', { x: 4, y: 5, width: 16, height: 14, rx: 2 }],
    ['circle', { cx: 12, cy: 12, r: 4 }],
    ['path', { d: 'M12 10v4' }],
  ],
  'building:oilWell': [
    ['path', { d: 'M6 20L11 4h2l5 16' }],
    ['path', { d: 'M8 14h8M9 9h6' }],
    ['path', { d: 'M4 20h16' }],
  ],
  'building:steamworks': [
    ['rect', { x: 4, y: 10, width: 11, height: 9, rx: 1.5 }],
    ['path', { d: 'M14 10V5h3v5' }],
    ['circle', { cx: 18, cy: 15, r: 3 }],
  ],
  'building:calciner': [
    ['rect', { x: 3, y: 9, width: 18, height: 6, rx: 2 }],
    ['path', { d: 'M7 15v5M17 15v5' }],
    ['path', { d: 'M8 9c1-2 2-2 3 0s2 2 3 0 2-2 3 0' }],
  ],
  'building:magneto': [
    ['path', { d: 'M7 6v7a5 5 0 0 0 10 0V6' }],
    ['path', { d: 'M5 6h4M15 6h4' }],
    ['path', { d: 'M12 2v3' }],
  ],
  'building:factory': [
    ['path', { d: 'M3 20V11l5 3v-3l5 3V5h4v9h4v6H3Z' }],
    ['path', { d: 'M7 17h2M12 17h2M17 17h2' }],
  ],
  'building:biolab': [
    ['path', { d: 'M5 20v-7a7 7 0 0 1 14 0v7H5Z' }],
    ['path', { d: 'M12 9v8M9 13h6' }],
  ],
  'building:observatory': [
    ['path', { d: 'M5 17a7 7 0 0 1 14 0' }],
    ['path', { d: 'M4 17h16v3H4z' }],
    ['path', { d: 'M14 11l5-5' }],
    ['circle', { cx: 19, cy: 6, r: 1.2 }],
  ],
  'building:vault': [
    ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }],
    ['circle', { cx: 12, cy: 12, r: 4.5 }],
    ['path', { d: 'M12 9.5v5M9.5 12h5' }],
  ],
  'building:accelerator': [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['circle', { cx: 12, cy: 12, r: 4 }],
    ['path', { d: 'M12 2v4M12 18v4M2 12h4M18 12h4' }],
  ],
  'building:reactor': [
    ['path', { d: 'M7 4h10c-1 5-1 11 2 16H5c3-5 3-11 2-16Z' }],
    ['circle', { cx: 12, cy: 13, r: 2.5 }],
  ],
  'building:spaceport': [
    ['path', { d: 'M5 20V5h4' }],
    ['path', { d: 'M14 4c2.5 2 3.5 5 3.5 9l-3.5 3-3.5-3c0-4 1-7 3.5-9Z' }],
    ['path', { d: 'M4 20h16' }],
  ],
  'building:satellite': [
    ['rect', { x: 9.5, y: 9.5, width: 5, height: 5, rx: 1 }],
    ['rect', { x: 2.5, y: 10, width: 5, height: 4 }],
    ['rect', { x: 16.5, y: 10, width: 5, height: 4 }],
    ['path', { d: 'M12 7V4M9 17c1.5 1.5 4.5 1.5 6 0' }],
  ],
  'building:orbitalStation': [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['circle', { cx: 12, cy: 12, r: 3 }],
    ['path', { d: 'M12 4v5M12 15v5M4 12h5M15 12h5' }],
  ],
  'building:lunarOutpost': [
    ['path', { d: 'M4 18a8 8 0 0 1 16 0' }],
    ['path', { d: 'M3 18h18' }],
    ['path', { d: 'M10 18v-4h4v4' }],
    ['path', { d: 'M12 10V7' }],
  ],
  'building:cryoStorage': [
    ['rect', { x: 6, y: 4, width: 12, height: 16, rx: 3 }],
    ['path', { d: 'M12 8v8M9 10l6 4M15 10l-6 4' }],
  ],
  'building:dustExtractor': [
    ['path', { d: 'M5 6h14l-3 5H8L5 6Z' }],
    ['path', { d: 'M12 11v9' }],
    ['path', { d: 'M9 14l6 2M9 17l6 2' }],
  ],
  'building:beltHarvester': [
    ['polygon', { points: '12 4 17 7 18 13 13 17 7 14 7 8 12 4' }],
    ['path', { d: 'M4 20l4-4M20 20l-4-4' }],
  ],
  'building:orbitalRefinery': [
    ['circle', { cx: 8, cy: 9, r: 3.5 }],
    ['circle', { cx: 16, cy: 9, r: 3.5 }],
    ['path', { d: 'M5 17h14M12 12v5M8 17v3M16 17v3' }],
  ],
  'building:gasSkimmer': [
    ['path', { d: 'M3 12l8-4 10 4-10 4-8-4Z' }],
    ['path', { d: 'M5 18h14' }],
    ['path', { d: 'M8 21h8' }],
  ],
  'building:solarArray': [
    ['polygon', { points: '4 7 18 5 20 15 6 17 4 7' }],
    ['path', { d: 'M11 6l2 10M5 12l14-2M12 16v5M9 21h6' }],
  ],
  'building:antimatterContainment': [
    ['circle', { cx: 12, cy: 12, r: 2.5 }],
    ['path', { d: 'M5 6a9 9 0 0 0 0 12M19 6a9 9 0 0 1 0 12' }],
    ['path', { d: 'M4 12h3M17 12h3' }],
  ],
  'building:deepSpaceBeacon': [
    ['path', { d: 'M7 15a6 6 0 0 1 0-9l6 6-6 3Z' }],
    ['path', { d: 'M5 20h10M10 15v5' }],
    ['path', { d: 'M15 6a6 6 0 0 1 0 8M18 4a9 9 0 0 1 0 12' }],
  ],
  'building:chronoForge': [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M7 10h10l-1.5 3h-7L7 10Z' }],
    ['path', { d: 'M10 13v4M14 13v4M8 17h8' }],
  ],
  'building:chronoAnchor': [
    ['circle', { cx: 12, cy: 6, r: 2.5 }],
    ['path', { d: 'M12 8.5V20M8 12h8' }],
    ['path', { d: 'M6 15a6 6 0 0 0 12 0' }],
  ],
  'building:deepTimeArchive': [
    ['path', { d: 'M5 20V9l7-5 7 5v11H5Z' }],
    ['path', { d: 'M9 20v-7h6v7' }],
    ['path', { d: 'M12 9v4' }],
  ],
  'building:chronicleVault': [
    ['rect', { x: 4, y: 6, width: 16, height: 14, rx: 2 }],
    ['path', { d: 'M9.5 13c0-1.4 1.5-2.2 2.5-.8 1-1.4 2.5-.6 2.5.8s-1.5 2.2-2.5.8c-1 1.4-2.5.6-2.5-.8Z' }],
    ['path', { d: 'M4 10h16' }],
  ],
});

export const ICON_IDS = Object.freeze(Object.keys(ICONS));

export function hasIcon(iconId) {
  return typeof iconId === 'string' && Object.hasOwn(ICONS, iconId);
}

function escapeXmlAttr(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function buildClassList(className) {
  const tokens = ['ui-icon'];
  if (typeof className === 'string' && className.trim()) {
    for (const token of className.trim().split(/\s+/)) {
      if (token && !tokens.includes(token)) {
        tokens.push(token);
      }
    }
  }
  return tokens;
}

export function getIconMarkup(iconId, className = '') {
  if (!hasIcon(iconId)) return '';
  const classes = buildClassList(className).join(' ');
  const children = ICONS[iconId]
    .map(([tag, attrs]) => {
      const attrString = Object.entries(attrs)
        .map(([k, v]) => `${k}="${escapeXmlAttr(v)}"`)
        .join(' ');
      return `<${tag} ${attrString} />`;
    })
    .join('');

  return `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-icon="${escapeXmlAttr(iconId)}" class="${escapeXmlAttr(classes)}">${children}</svg>`;
}

function createSvgNode(tag) {
  if (typeof document.createElementNS === 'function') {
    return document.createElementNS(SVG_NS, tag);
  }
  return document.createElement(tag);
}

export function createIconElement(iconId, className = '') {
  if (!hasIcon(iconId)) return null;
  const svg = createSvgNode('svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('data-icon', iconId);
  svg.classList.add(...buildClassList(className));

  for (const [tag, attrs] of ICONS[iconId]) {
    const child = createSvgNode(tag);
    for (const [key, value] of Object.entries(attrs)) {
      child.setAttribute(key, String(value));
    }
    svg.append(child);
  }
  return svg;
}

export function setIconSlot(slot, iconId, className = slot.dataset.iconClass ?? '') {
  const nextId = iconId && hasIcon(iconId) ? iconId : '';
  if ((slot.dataset.iconId ?? '') === nextId) {
    return;
  }
  slot.dataset.iconId = nextId;
  if (nextId) {
    const svg = createIconElement(nextId, className);
    slot.replaceChildren(svg);
    slot.hidden = false;
  } else {
    slot.replaceChildren();
    slot.hidden = true;
  }
}

export function createIconSlot(iconId = '', className = '') {
  const slot = document.createElement('span');
  slot.className = 'ui-icon-slot';
  slot.setAttribute('aria-hidden', 'true');
  if (className) {
    slot.dataset.iconClass = className;
  }
  slot.hidden = true;
  setIconSlot(slot, iconId, className);
  return slot;
}
