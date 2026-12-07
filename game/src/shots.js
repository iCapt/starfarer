// STARFARER — shots.js — shot staging (start/play/choice/end) + autopilot.
// Each shot is a checkpoint in the §8 run ledger (seed 1, one consistent run).
// The shots are rendered from real game state, never hand-drawn.

import { SHOT_CAPTIONS, PLANETS } from './config.js';
import { runCanonical, createState, planRoute, planetById, planetIndex, startTravel, stepFlightWorld, doScan, doWait } from './world.js';
import { positionFromParams } from './random.js';
import { coverCam, makeCam, W, H } from './render.js';

// Fit a camera to a set of world points (with margins for HUD + log).
export function fitCam(points) {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const [x, y] of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const spanX = Math.max(200, maxX - minX + 120);
  const spanY = Math.max(200, maxY - minY + 120);
  const scale = Math.min(700 / spanX, 330 / spanY, 1.1);
  return makeCam(cx, cy, scale);
}

// Route cards for the choice shot: priced options from the decision-point state.
export function routeCardsFor(s, destIds, bestDestId = null) {
  const cards = [];
  for (const destId of destIds) {
    const pl = planetById(destId);
    const direct = planRoute(s, destId, {});
    const assistPlanet = PLANETS.find((p) => p.id !== destId && p.id !== s.at);
    let assist = null;
    // An assist card only when a flyby planet lies roughly between the two.
    const between = PLANETS.filter((p) => {
      const r = p.orbit;
      const a = Math.min(planetById(s.at === 'base' ? 'halcyon' : s.at).orbit, pl.orbit);
      const b = Math.max(planetById(s.at === 'base' ? 'halcyon' : s.at).orbit, pl.orbit);
      return r > a + 40 && r < b - 40 && p.id !== 'vanta';
    });
    // Shared anytime budget for all assist searches of one destination:
    // a route-card click stays ~1.5 s worst case instead of freezing minutes.
    const tNow = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();
    const assistDeadline = tNow() + 650;
    for (const bp of between) {
      const budget = assistDeadline - tNow();
      if (budget < 150) break;
      const r = planRoute(s, destId, { assistId: bp.id, budgetMs: budget });
      if (r && (!assist || r.fuel < assist.fuel)) assist = { ...r, assistPlanet: bp.id };
    }
    const pick = (route, isAssist) => {
      const fuelAfter = Math.max(0, Math.round(s.fuel) - route.fuel);
      const energyAfter = Math.min(s.energyMax, Math.round(s.energy) + 5 + 20);
      const hazard = route.crossed ? 'Asteroid field on this route (-10 hull)' : null;
      const harvest = pl.harvest || {};
      const yieldText = Object.entries(harvest).map(([r, a]) => `${r === 'he3' ? 'He-3' : r} x${a}`).join(', ') || 'scan only';
      cards.push({ destId, destName: pl.name, label: isAssist ? 'SLINGSHOT' : 'DIRECT',
        fuel: route.fuel, yield: yieldText, forecastFuel: fuelAfter, forecastEnergy: energyAfter,
        hazard, assist: isAssist ? planetById(assist.assistPlanet).name : null,
        route });
    };
    if (direct) pick(direct, false);
    if (assist && assist.fuel <= (direct ? direct.fuel + 4 : 1e9)) pick(assist, true);
  }
  // Best card: cheapest for the chosen destination, else cheapest overall.
  if (cards.length) {
    const pool = bestDestId ? cards.filter((c) => c.destId === bestDestId) : cards;
    let bestCard = null;
    for (const c of pool) if (!bestCard || c.fuel < bestCard.fuel) bestCard = c;
    if (bestCard) bestCard.best = true;
  }
  return cards;
}

export function stageShot(name, seed = 1) {
  if (name === 'cover') {
    const s = createState(seed);
    return { state: s, cam: coverCam(), caption: SHOT_CAPTIONS.cover, view: 'cover',
      scanRing: null, thrust: false, cards: null };
  }
  if (name === 'action') {
    // Step 3 checkpoint: slingshot past THRENODY, arrived at VESPER, scan answered.
    const { state: s } = runCanonical(seed, 3);
    const t = s.t;
    const th = positionFromParams(s.orbits[planetIndex('threnody')], t);
    const ve = positionFromParams(s.orbits[planetIndex('vesper')], t);
    // The bend lives near THRENODY: frame it + the ship + VESPER, not the whole leg.
    const nearTh = s.trail.filter(([x, y]) => Math.hypot(x - th.x, y - th.y) < 300)
      .filter((_, i) => i % 4 === 0);
    const pts = [[s.ship.x, s.ship.y], [th.x, th.y], [ve.x, ve.y], ...nearTh];
    const cam = fitCam(pts);
    return { state: s, cam, caption: SHOT_CAPTIONS.action, view: 'action',
      scanRing: { x: ve.x, y: ve.y, progress: 0.6 }, thrust: true, cards: null };
  }
  if (name === 'choice') {
    // Decision point after step 3: which signal next?
    const { state: s } = runCanonical(seed, 3);
    const cards = routeCardsFor(s, ['threnody', 'nocturne'], 'threnody');
    return { state: s, cam: coverCam(), caption: SHOT_CAPTIONS.choice, view: 'choice',
      scanRing: null, thrust: false, cards };
  }
  if (name === 'fail') {
    // Verification-only shot (not submitted): a failed run — one signal found,
    // then the clock runs out at SOL 20. Exercises the run-report screen.
    const s = createState(seed);
    const route = planRoute(s, 'halcyon', {});
    if (route && startTravel(s, 'halcyon', route)) {
      let g = 0; while (s.flight && g++ < 10000) stepFlightWorld(s, {});
    }
    doScan(s, 'halcyon');
    while (s.status === 'playing' && s.sol < 25) doWait(s);
    return { state: s, cam: coverCam(),
      caption: 'EXPEDITION FAILED — the clock ran out at SOL 20 with 6 signals unfound. The run report says what would have saved it: chart the nearest unscanned planet first.',
      view: 'end', scanRing: null, thrust: false, cards: null };
  }
  if (name === 'end') {
    const { state: s, ledger } = runCanonical(seed, 12);
    return { state: s, cam: coverCam(), caption: SHOT_CAPTIONS.end, view: 'end',
      scanRing: null, thrust: false, cards: null, ledger };
  }
  return stageShot('cover', seed);
}

export const SHOT_NAMES = ['cover', 'action', 'choice', 'end'];
export const SHOT_QUERIES = [
  { name: '1-cover.jpg', query: '?shot=cover&seed=1' },
  { name: '2-action.jpg', query: '?shot=action&seed=1' },
  { name: '3-choice.jpg', query: '?shot=choice&seed=1' },
  { name: '4-end.jpg', query: '?shot=end&seed=1' },
];
