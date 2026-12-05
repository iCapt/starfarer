// STARFARER — config.js
// ALL designer numbers live in this file only (F11). No tuning constants elsewhere.
// Data tables: PLANETS, RESOURCES, DISCOVERIES, SITES, UPGRADES, FEATS, HAZARDS.
// Counts (brief §2, amended): 12 planets / 6 resources / 12 discoveries / 24 sites /
// 12 upgrade entries / 12 feats / 2 hazards = 80 countable items.

export const GAME = {
  title: 'STARFARER',
  seed: 1,
  width: 768,
  height: 480,
  // Physics (world units, seconds). Star at (0,0); planets on circular orbits.
  GM_STAR: 300000,
  STAR_RADIUS: 46,
  DT: 0.5,            // fixed-step seconds per sim step
  MAX_FLIGHT_STEPS: 900,
  CAPTURE_RADIUS: 30, // arrive when within this of a destination centre
  CRASH_MARGIN: 3,
  FUEL_PER_DV: 0.42,  // fuel units per unit of burn (departure + correction + rendezvous)
  THRUST_ACCEL: 14,   // manual thrust acceleration (u/s^2)
  THRUST_FUEL_PER_S: 1.2,
  TIME_ACCEL: 30,     // real-time flight speed multiplier (time compression)
};

export const ECONOMY = {
  FUEL_START: 100, FUEL_MAX: 100,
  ENERGY_START: 100, ENERGY_MAX: 100,
  ENERGY_REGEN_PER_SOL: 5,
  ENERGY_PER_LANDING: 20,
  SCAN_COST: 10, SCAN_COST_VANTA: 20, FIRST_SCAN_FREE: true,
  HE3_FUEL: 10,          // 1 He-3 harvested = +10 fuel
  BIOMASS_SCORE: 50,     // +50 score per Biomass at end
  BIOMASS_BURN_FUEL: 15, // burn 1 Biomass = +15 fuel
  TITANIUM_REPAIR: 20,   // 1 Titanium = +20 hull
  HULL_MAX: 100,
  TOW_FUEL: 50, TOW_HULL: 50, TOW_SOL: 2, TOW_SCORE: 50, // emergency tow penalty
  SOL_LIMIT: 20,         // fail at SOL 20 without WIN
  SOLAR_MAXIMUM_SOL: 14, // escalation from SOL 14: +2 fuel per route, flare -20 hull
  SOLAR_MAXIMUM_FUEL: 2,
  FLARE_DAMAGE: 15, FLARE_DAMAGE_MAX: 20,
  ASTEROID_DAMAGE: 10,
  REFUEL_SOL_COST: 1,    // base refuel is a standalone action: +1 SOL
  BASE_REFUEL_TO: 100,
};

// Score weights — canonical run target 1,240 (brief §8; verified at build time).
// Canonical components: 7 signals x100 + 12 charted x10 + 9 landings x5
// + 10 feats x5 + 6 Biomass x50 + WIN_BONUS 25 = 1,240.
export const SCORE = {
  SIGNAL: 100, CHARTED: 10, LANDING: 5, FEAT: 5,
  HARVEST_UNIT: 0, BIOMASS_UNIT: 50, WIN_BONUS: 25,
};

export const RESOURCES = [
  { id: 'he3',        name: 'He-3',          color: '#7fe3ff', start: 0, cap: 99,
    use: 'Fuel: 1 He-3 harvested = +10 fuel' },
  { id: 'energy',     name: 'Energy',        color: '#ffe066', start: 100, cap: 100,
    use: 'Ship operations: scan 10 (VANTA 20), first scan free, +5/SOL, +20/landing' },
  { id: 'xenocrystal',name: 'Xenocrystal',   color: '#c77dff', start: 0, cap: 99,
    use: 'Scanner + Propulsion upgrades (tiers 2 / 4 / 6)' },
  { id: 'relic',      name: 'Ancient Relic', color: '#ffb703', start: 0, cap: 99,
    use: 'Unlocks upgrade tiers (T2 needs 1, T3 needs 2)' },
  { id: 'biomass',    name: 'Biomass',       color: '#80ed99', start: 0, cap: 99,
    use: 'Score +50 each at end, OR burn 1 = +15 fuel (printed trade-off)' },
  { id: 'titanium',   name: 'Titanium',      color: '#adb5bd', start: 0, cap: 99,
    use: 'Hull repair 1 = +20 hull; Hull + Storage upgrades' },
];

// Planets. orbit = orbital radius; angle0 = base angle (deg) at t=0, jittered by seed.
// gm = gravity strength; radius = visual/collision radius (world units).
export const PLANETS = [
  { id: 'pyrax',    name: 'PYRAX-01',    orbit: 210, angle0: 18,  radius: 15, gm: 1400,
    type: 'volcanic',     anomaly: 'Lava cracks + plasma storm', landable: true,  signal: 0,
    resource: 'xenocrystal', sites: 3,
    palette: ['#ff5d00', '#ffb703', '#3a0d00'], story: 'The Ember World — a crust split by fire.' },
  { id: 'nivara',   name: 'NIVARA-02',   orbit: 290, angle0: 96,  radius: 14, gm: 1200,
    type: 'ice',          anomaly: 'Crystal caves (subsurface signal)', landable: true, signal: 0,
    resource: 'relic', sites: 2,
    palette: ['#caf0f8', '#90e0ef', '#0b2537'], story: 'The Frozen Silence — caves that hum.' },
  { id: 'elyra',    name: 'ELYRA-03',    orbit: 470, angle0: 203, radius: 17, gm: 1700,
    type: 'living',       anomaly: 'Living biosphere', landable: true,  signal: 6,
    resource: 'biomass', sites: 2,
    palette: ['#52b788', '#b7e4c7', '#081c15'], story: 'The Living World — it breathes back.' },
  { id: 'vanta',    name: 'VANTA-04',    orbit: 560, angle0: 300, radius: 22, gm: 9000,
    type: 'black hole',   anomaly: 'Event horizon (scan 20 Energy)', landable: false, signal: 7, capture: 50,
    resource: null, sites: 0,
    palette: ['#000000', '#7b2cbf', '#10002b'], story: 'The Forbidden Singularity — the source.' },
  { id: 'threnody', name: 'THRENODY-05', orbit: 650, angle0: 42,  radius: 15, gm: 5000,
    type: 'rocky',        anomaly: 'Echo canyons (He-3 deposits)', landable: true,  signal: 4,
    resource: 'he3', sites: 2,
    palette: ['#e07a5f', '#f2cc8f', '#2b1d16'], story: 'The Silent Choir — canyons that answer.' },
  { id: 'nocturne', name: 'NOCTURNE-06', orbit: 730, angle0: 141, radius: 16, gm: 1600,
    type: 'ocean',        anomaly: 'Bioluminescent tides', landable: true,  signal: 5,
    resource: 'biomass', sites: 2,
    palette: ['#4361ee', '#4cc9f0', '#03071e'], story: 'The Dark Garden — tides that glow.' },
  { id: 'halcyon',  name: 'HALCYON-07',  orbit: 800, angle0: 238, radius: 16, gm: 1600,
    type: 'ocean',        anomaly: 'Kelp forests', landable: true,  signal: 1,
    resource: 'biomass', sites: 2,
    palette: ['#2ec4b6', '#cbf3f0', '#062b26'], story: 'The Tranquil Sea — kelp taller than cities.' },
  { id: 'kestrel',  name: 'KESTREL-08',  orbit: 870, angle0: 318, radius: 14, gm: 1300,
    type: 'rocky/metal',  anomaly: 'Magnetic storms (hazard)', landable: true,  signal: 0,
    resource: 'titanium', sites: 2,
    palette: ['#adb5bd', '#6c757d', '#1a1d23'], story: 'The Iron Wind — compasses spin here.' },
  { id: 'solenne',  name: 'SOLENNE-09',  orbit: 380, angle0: 72,  radius: 17, gm: 1700,
    type: 'desert/crystal', anomaly: 'Glass dunes', landable: true,  signal: 2,
    resource: 'xenocrystal', sites: 3,
    palette: ['#f4d35e', '#faf0ca', '#3d2c00'], story: 'The Glass Desert — dunes of frozen light.' },
  { id: 'vesper',   name: 'VESPER-10',   orbit: 950, angle0: 168, radius: 15, gm: 1500,
    type: 'twilight',     anomaly: 'Terminator line (Energy gradient)', landable: true, signal: 3,
    resource: 'energy', sites: 2,
    palette: ['#ff9e00', '#5a189a', '#1a0b2e'], story: 'The Dusk World — half day, half night, forever.' },
  { id: 'orpheus',  name: 'ORPHEUS-11',  orbit: 1030, angle0: 262, radius: 15, gm: 1500,
    type: 'ocean/ice',    anomaly: 'Sunken observatory', landable: true,  signal: 0,
    resource: 'relic', sites: 2,
    palette: ['#48cae4', '#023e8a', '#010b1a'], story: 'The Drowned Relic — a station under the ice.' },
  { id: 'zephyr',   name: 'ZEPHYR-12',   orbit: 1110, angle0: 350, radius: 20, gm: 2200,
    type: 'gas giant',    anomaly: 'Storm eye (slingshot corridor)', landable: true, signal: 0,
    resource: 'energy', sites: 2,
    palette: ['#e9c46a', '#f4a261', '#3d1c02'], story: 'The Storm Veil — an eye that never blinks.' },
];

// Landing harvest per planet (brief §8 ledger): what one landing yields.
// Sites (below) are the named locations visited; the harvest is the planet table.
export const HARVEST = {
  pyrax: { xenocrystal: 2, titanium: 1 },
  nivara: { titanium: 2, relic: 1 },
  elyra: { biomass: 2 },
  threnody: { he3: 3 },
  nocturne: { biomass: 2 },
  halcyon: { biomass: 2 },
  kestrel: { titanium: 2 },
  solenne: { xenocrystal: 2 },
  vesper: {},
  orpheus: { relic: 1 },
  zephyr: {},
  vanta: {},
};
for (const p of PLANETS) p.harvest = HARVEST[p.id] || {};
export const DISCOVERIES = [
  { planet: 'pyrax',    name: 'Lava cracks',        signal: 0, text: 'Plasma storm mapped. Xenocrystal veins confirmed.' },
  { planet: 'nivara',   name: 'Crystal caves',      signal: 0, text: 'Subsurface caves hum at 41 Hz. A relic sleeps below.' },
  { planet: 'elyra',    name: 'Living biosphere',   signal: 6, text: 'SIGNAL 6/7 FOUND — ELYRA. The biosphere is listening.' },
  { planet: 'vanta',    name: 'Event horizon',      signal: 7, text: 'SIGNAL 7/7 FOUND — THE SOURCE. It was VANTA all along.' },
  { planet: 'threnody', name: 'Echo canyons',       signal: 4, text: 'SIGNAL 4/7 FOUND — THRENODY. The canyons repeat our own call.' },
  { planet: 'nocturne', name: 'Bioluminescent tides', signal: 5, text: 'SIGNAL 5/7 FOUND — NOCTURNE. The tide spells a name.' },
  { planet: 'halcyon',  name: 'Kelp forests',       signal: 1, text: 'SIGNAL 1/7 FOUND — HALCYON. First voice of the lost expedition.' },
  { planet: 'kestrel',  name: 'Magnetic storms',    signal: 0, text: 'Storm cells mapped. Titanium hull plating advised.' },
  { planet: 'solenne',  name: 'Glass dunes',        signal: 2, text: 'SIGNAL 2/7 FOUND — SOLENNE. The dunes focus the signal like a lens.' },
  { planet: 'vesper',   name: 'Terminator line',    signal: 3, text: 'SIGNAL 3/7 FOUND — VESPER. The dusk line hides a beacon.' },
  { planet: 'orpheus',  name: 'Sunken observatory', signal: 0, text: 'An observatory under the ice. Its logs are intact.' },
  { planet: 'zephyr',   name: 'Storm eye',          signal: 0, text: 'The eye is a corridor — a slingshot, if you dare.' },
];

// Landing sites: 24 across the 11 landable planets (VANTA 0). Named locations;
// a landing visits the next unvisited site of that planet (flavour + log).
export const SITES = [
  { planet: 'pyrax', name: 'Caldera Rim' }, { planet: 'pyrax', name: 'Ash Flats' },
  { planet: 'pyrax', name: 'Plasma Vent' },
  { planet: 'nivara', name: 'Cave Mouth' }, { planet: 'nivara', name: 'Frozen Spire' },
  { planet: 'elyra', name: 'Canopy Floor' }, { planet: 'elyra', name: 'Spore Field' },
  { planet: 'threnody', name: 'Echo Shelf' }, { planet: 'threnody', name: 'Choir Floor' },
  { planet: 'nocturne', name: 'Glow Reef' }, { planet: 'nocturne', name: 'Tide Pool' },
  { planet: 'halcyon', name: 'Kelp Bed' }, { planet: 'halcyon', name: 'Still Water' },
  { planet: 'kestrel', name: 'Iron Ridge' }, { planet: 'kestrel', name: 'Storm Plain' },
  { planet: 'solenne', name: 'Glass Sea' }, { planet: 'solenne', name: 'Dune Crest' },
  { planet: 'solenne', name: 'Lens Field' },
  { planet: 'vesper', name: 'Dusk Line' }, { planet: 'vesper', name: 'Beacon Ruin' },
  { planet: 'orpheus', name: 'Ice Shelf' }, { planet: 'orpheus', name: 'Observatory Dome' },
  { planet: 'zephyr', name: 'Cloud Deck' }, { planet: 'zephyr', name: 'Eye Wall' },
];

// Upgrades: 4 systems x 3 tiers = 12 entries.
export const UPGRADES = [
  { system: 'Scanner', tier: 1, cost: { xenocrystal: 2 }, effect: 'Scan range +50%, scan cost -2 Energy' },
  { system: 'Scanner', tier: 2, cost: { xenocrystal: 4, relic: 1 }, effect: 'Scan reveals sites + hazards' },
  { system: 'Scanner', tier: 3, cost: { xenocrystal: 6, relic: 2 }, effect: 'Scan cost -5 Energy, VANTA scan 10' },
  { system: 'Propulsion', tier: 1, cost: { xenocrystal: 2 }, effect: 'Route fuel cost -2' },
  { system: 'Propulsion', tier: 2, cost: { xenocrystal: 4, relic: 1 }, effect: 'Route fuel cost -4, thrust +25%' },
  { system: 'Propulsion', tier: 3, cost: { xenocrystal: 6, relic: 2 }, effect: 'Route fuel cost -6, slingshot gain +10%' },
  { system: 'Hull', tier: 1, cost: { titanium: 2 }, effect: 'Hull max +20, repair +10' },
  { system: 'Hull', tier: 2, cost: { titanium: 4, relic: 1 }, effect: 'Hull max +40, hazard damage -5' },
  { system: 'Hull', tier: 3, cost: { titanium: 6, relic: 2 }, effect: 'Hull max +60, immune to asteroid field' },
  { system: 'Storage', tier: 1, cost: { titanium: 2 }, effect: 'Fuel tank +25, Energy cap +25' },
  { system: 'Storage', tier: 2, cost: { titanium: 4, relic: 1 }, effect: 'Fuel tank +50, He-3 yield +1' },
  { system: 'Storage', tier: 3, cost: { titanium: 6, relic: 2 }, effect: 'Fuel tank +75, resource caps 150' },
];

// Feats: 12. Toasts + end screen only.
export const FEATS = [
  { id: 'first-signal',   name: 'FIRST SIGNAL',     test: (s) => s.signalsFound >= 1 },
  { id: 'first-landing',  name: 'FIRST LANDING',    test: (s) => s.landings >= 1 },
  { id: 'signal-hunter',  name: 'SIGNAL HUNTER',    test: (s) => s.signalsFound >= 3 },
  { id: 'slingshot-master', name: 'SLINGSHOT MASTER', test: (s) => s.bestSlingshotGain >= 1.5 },
  { id: 'full-chart',     name: 'FULL CHART',       test: (s) => s.charted.length >= 12 },
  { id: 'relic-hunter',   name: 'RELIC HUNTER',     test: (s) => s.res.relic >= 2 || s.relicsFound >= 2 },
  { id: 'harvest-master', name: 'HARVEST MASTER',   test: (s) => s.harvestPlanets.length >= 5 },
  { id: 'storm-rider',    name: 'STORM RIDER',      test: (s) => s.slingshotPastZephyr },
  { id: 'tow-survivor',   name: 'TOW SURVIVOR',     test: (s) => s.tows >= 1 },
  { id: 'fuel-miser',     name: 'FUEL MISER',       test: (s) => s.status === 'won' && s.tows === 0 },
  { id: 'perfect-hull',   name: 'PERFECT HULL',     test: (s) => s.status === 'won' && s.hull >= s.hullMax },
  { id: 'the-source',     name: 'THE SOURCE',       test: (s) => s.signalsFound >= 7 },
];

// Hazards: 2 types.
export const HAZARDS = [
  { id: 'asteroid-field', name: 'Asteroid field', damage: 10,
    counter: 'Route around it (+fuel) or transit and repair with Titanium (1 = +20 hull)',
    zone: { x: -425, y: 736, r: 80 } }, // localised cluster (a ring cannot be routed around)
  { id: 'solar-flare', name: 'Solar flare', damage: 15,
    counter: 'Wait out the flare (1 SOL) or scan and repair with Titanium',
    zone: { rMin: 200, rMax: 400 }, // inner-system scans on a flare SOL take hull damage
    sols: [5, 9] }, // deterministic flare SOLs; the canonical route scans outer planets on both
];

// Canonical run (seed 1): 12 legs, finish SOL 13. Fuel/Energy filled from actual game state.
export const CANONICAL_ROUTE = [
  { dest: 'halcyon',  land: true,  scan: true },
  { dest: 'solenne',  land: true,  scan: true },
  { dest: 'vesper',   land: false, scan: true, assist: 'threnody' }, // money-shot leg
  { dest: 'threnody', land: true,  scan: true },
  { dest: 'nocturne', land: true,  scan: true },
  { dest: 'elyra',    land: true,  scan: true, buy: 'Scanner-1' },
  { dest: 'nivara',   land: true,  scan: true },
  { dest: 'orpheus',  land: true,  scan: true },
  { dest: 'kestrel',  land: true,  scan: true, repair: true },
  { dest: 'zephyr',   land: false, scan: true },
  { dest: 'pyrax',    land: true,  scan: true },
  { dest: 'vanta',    land: false, scan: true }, // final signal, scan from safe distance
];

export const SHOT_CAPTIONS = {
  cover: 'The last survey ship hunts 7 lost signals across 12 planets. Fuel and time are the budget. Find them before SOL 20.',
  action: 'Thrust, drift, slingshot — the trajectory bends past THRENODY, +132% speed, fuel saved. The scan answers: SIGNAL 3/7 FOUND — VESPER.',
  choice: 'Which signal next? THRENODY yields He-3 x3 for fuel -12 and time -1 SOL; NOCTURNE yields Biomass x2 for fuel -10 and time -1 SOL.',
  end: 'Survey complete: 12/12 charted, 7/7 signals found — the source was VANTA. Score 1,240 — best 1,240, attempt 1.',
};

export function countCheck() {
  const planets = PLANETS.length;
  const resources = RESOURCES.length;
  const discoveries = DISCOVERIES.length;
  const sites = SITES.length;
  const upgrades = UPGRADES.length;
  const feats = FEATS.length;
  const hazards = HAZARDS.length;
  const content = planets + resources + discoveries + sites + feats + hazards;
  const total = content + upgrades;
  return { planets, resources, discoveries, sites, upgrades, feats, hazards,
    content, total, tuple: [planets, resources, discoveries, sites, upgrades, feats, hazards] };
}
