// STARFARER — world.js — state + step + physics + economy + state machine.
// Fixed timestep (DT from config). Rendering never mutates state; input is commands only.
// All designer numbers live in config.js.

import { GAME, ECONOMY, SCORE, PLANETS, RESOURCES, DISCOVERIES, SITES, UPGRADES, FEATS, HAZARDS, CANONICAL_ROUTE } from './config.js';
import { planetPosition, planetVelocity, orbitParams, positionFromParams, velocityFromParams } from './random.js';

export const planetById = (id) => PLANETS.find((p) => p.id === id);
export const planetIndex = (id) => PLANETS.findIndex((p) => p.id === id);
export const discoveryByPlanet = (id) => DISCOVERIES.find((d) => d.planet === id);
export const sitesOf = (id) => SITES.filter((s) => s.planet === id);
export const upgradeEntry = (system, tier) => UPGRADES.find((u) => u.system === system && u.tier === tier);

// ---- state ---------------------------------------------------------------

export function createState(seed) {
  const s = {
    seed, t: 0, sol: 1,
    fuel: ECONOMY.FUEL_START, fuelMax: ECONOMY.FUEL_START,
    energy: ECONOMY.ENERGY_START, energyMax: ECONOMY.ENERGY_START,
    hull: ECONOMY.HULL_MAX, hullMax: ECONOMY.HULL_MAX,
    res: { he3: 0, xenocrystal: 0, relic: 0, biomass: 0, titanium: 0 },
    at: 'base', // planet id, or 'base' (base orbits with HALCYON's orbit radius, angle 0)
    ship: { x: 0, y: 0, vx: 0, vy: 0 },
    charted: [], discoveries: [], signalsFound: 0,
    log: [], solLedger: [],
    upgrades: { Scanner: 0, Propulsion: 0, Hull: 0, Storage: 0 },
    feats: [], score: 0,
    landings: 0, harvestPlanets: [], relicsFound: 0, tows: 0,
    bestSlingshotGain: 1, slingshotPastZephyr: false,
    scansDone: 0, firstScanFreeUsed: false,
    status: 'playing', failReason: '',
    attempt: 1, best: 0,
    flight: null, // { destId, burn, t0, steps, path, trail, replan }
    trail: [], // recent flown positions (for the money-shot arc)
    lastFlight: null, // completed flight record (for EV-0023 + captions)
    flareSols: HAZARDS.find((h) => h.id === 'solar-flare').sols,
    runReport: null,
    routeCards: null, // current priced options for the selected destination
    selected: null,   // planet id selected on the map
    message: '',
    orbits: PLANETS.map((pl, i) => orbitParams(pl, i, seed)),
  };
  // Base sits at HALCYON's orbit, angle 0 — the expedition starts there.
  const base = { orbit: 760, angle0: 0 };
  const p = { x: Math.cos(0) * base.orbit, y: Math.sin(0) * base.orbit };
  s.ship = { x: p.x, y: p.y, vx: 0, vy: -Math.sqrt(GAME.GM_STAR / base.orbit) };
  logLine(s, 'EXPEDITION START — 7 lost signals. Find them before SOL 20.');
  return s;
}

export function logLine(s, text) {
  s.log.push({ sol: s.sol, text });
  if (s.log.length > 40) s.log.shift();
}

// ---- physics -------------------------------------------------------------
// Gravity from the star + all 12 planets (planets orbit; the star is fixed).

const _bodies = [{ id: 'star', x: 0, y: 0, gm: 0, radius: 0 }];
for (let i = 0; i < PLANETS.length; i++) _bodies.push({ id: '', x: 0, y: 0, gm: 0, radius: 0 });

// Reused scratch array (single-threaded use only; do not hold across calls).
export function bodyPositions(s, t) {
  _bodies[0].gm = GAME.GM_STAR; _bodies[0].radius = GAME.STAR_RADIUS;
  for (let i = 0; i < PLANETS.length; i++) {
    const pl = PLANETS[i];
    const o = s.orbits[i];
    const a = o.a0 + o.omega * t;
    const b = _bodies[i + 1];
    b.id = pl.id; b.x = Math.cos(a) * o.orbit; b.y = Math.sin(a) * o.orbit;
    b.gm = pl.gm; b.radius = pl.radius;
  }
  return _bodies;
}

function accelAt(s, x, y, t) {
  let ax = 0, ay = 0;
  const bodies = bodyPositions(s, t);
  for (const b of bodies) {
    const dx = b.x - x, dy = b.y - y;
    const r2 = dx * dx + dy * dy;
    const r = Math.sqrt(r2);
    if (r < 1) continue;
    const a = b.gm / r2;
    ax += (a * dx) / r; ay += (a * dy) / r;
  }
  return { ax, ay };
}

// One fixed step of the flight integrator (semi-implicit Euler).
function stepFlight(s, ship, t, dt, thrust) {
  const { ax, ay } = accelAt(s, ship.x, ship.y, t);
  let ax2 = ax, ay2 = ay;
  if (thrust) { ax2 += thrust.x; ay2 += thrust.y; }
  ship.vx += ax2 * dt; ship.vy += ay2 * dt;
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  return t + dt;
}

// Simulate a coast from (x,y,vx,vy) at t0. Returns the flown path + outcome.
// opts: destId (capture), forbidCrash (default true), maxSteps.
export function simulate(s, x0, y0, vx0, vy0, t0, opts = {}) {
  const maxSteps = opts.maxSteps ?? GAME.MAX_FLIGHT_STEPS;
  const dt = GAME.DT;
  const corrections = opts.corrections ?? [];
  const ship = { x: x0, y: y0, vx: vx0, vy: vy0 };
  const path = [[x0, y0]];
  const minDist = {};
  let t = t0, crashed = false, crashBody = null, arrived = false, steps = 0;
  let speedStart = Math.hypot(vx0, vy0);
  for (let i = 0; i < maxSteps; i++) {
    // Mid-course correction burn (e.g. right after a flyby): same integrator,
    // one extra impulse at a fixed step. The live flight applies it identically.
    for (const c of corrections) {
      if (c.step === i) { ship.vx += c.dvx; ship.vy += c.dvy; }
    }
    t = stepFlight(s, ship, t, dt, null);
    steps++;
    path.push([ship.x, ship.y]);
    const bodies = bodyPositions(s, t);
    for (const b of bodies) {
      const d = Math.hypot(b.x - ship.x, b.y - ship.y);
      if (minDist[b.id] === undefined || d < minDist[b.id]) minDist[b.id] = d;
      if (b.id === 'star' && d < b.radius + GAME.CRASH_MARGIN) { crashed = true; crashBody = 'star'; }
      if (b.id !== 'star' && d < b.radius + GAME.CRASH_MARGIN) {
        if (opts.destId === b.id && d < GAME.CAPTURE_RADIUS) { /* capture checked below */ }
        else { crashed = true; crashBody = b.id; }
      }
    }
    if (crashed) break;
    if (opts.destId) {
      const dest = bodies.find((b) => b.id === opts.destId);
      const cap = planetById(opts.destId).capture ?? GAME.CAPTURE_RADIUS;
      if (dest && Math.hypot(dest.x - ship.x, dest.y - ship.y) < cap) { arrived = true; break; }
    }
  }
  const speedEnd = Math.hypot(ship.vx, ship.vy);
  return { path, arrived, crashed, crashBody, steps, minDist, tEnd: t, t0,
    speedStart, speedEnd, endX: ship.x, endY: ship.y, endVx: ship.vx, endVy: ship.vy };
}

// Departure state: docked at a planet — position just off its surface, velocity = planet's.
// 'base' is its own point: orbit 760, angle 0 (NOT the planet HALCYON, which orbits).
export const BASE_ORBIT = 760;
export function departureState(s, planetId, t0) {
  if (planetId === 'base') {
    const x = BASE_ORBIT, y = 0;
    return { x, y, vx: 0, vy: -Math.sqrt(GAME.GM_STAR / BASE_ORBIT),
      planetPos: { x, y }, planetVel: { vx: 0, vy: -Math.sqrt(GAME.GM_STAR / BASE_ORBIT) } };
  }
  const idx = planetIndex(planetId);
  const pl = PLANETS[idx];
  const pos = positionFromParams(s.orbits[idx], t0);
  const vel = velocityFromParams(s.orbits[idx], t0);
  // Start off the surface on the anti-star side.
  const rx = pos.x / pl.orbit, ry = pos.y / pl.orbit;
  const x = pos.x + rx * (pl.radius + 6);
  const y = pos.y + ry * (pl.radius + 6);
  return { x, y, vx: vel.vx, vy: vel.vy, planetPos: pos, planetVel: vel };
}
export const placeName = (id) => (id === 'base' ? 'BASE' : planetById(id).name);

// Shooting-method assist planner: aim at the assist planet's future position,
// simulate, re-aim from the MEASURED closest-approach time (the planet moves
// ~22 u/s, so a stale aim misses by hundreds of units). Returns the best
// (delay, angle, mag) whose trajectory passes the assist planet and arrives.
// Two-phase assist planner.
// Phase A: find departure burns whose trajectory passes the assist planet
// (20-45 units, no crash) — the aim is refined from the measured closest
// approach, because the planet moves ~22 u/s and a stale aim misses by hundreds.
// Phase B: for each flyby, search ONE mid-course correction burn applied at the
// flyby step, steering onto the destination. Real missions do exactly this.
// Returns the cheapest (departure + correction + rendezvous) route, or null.
function planAssist(s, from, destId, assistId, evaluate, deadline) {
  const dl = deadline ?? (tNow() + PLAN_ASSIST_BUDGET_MS);
  const aIdx = planetIndex(assistId);
  const flybys = [];
  for (let delay = 0; delay <= 150; delay += 15) {
    if (tNow() > dl - 250) break; // keep time for the correction phase
    const t0 = s.t + delay;
    const dep = departureState(s, from, t0);
    for (const side of [1, -1]) {
      for (const peri0 of [25, 35, 50]) {
        if (tNow() > dl - 250) break;
        for (let mag = 12; mag <= 22; mag += 2) {
          for (const tf0 of [40, 70, 100, 130]) {
            let curTf = tf0, curPeri = peri0;
            for (let iter = 0; iter < 2; iter++) {
              const apos = positionFromParams(s.orbits[aIdx], t0 + curTf);
              const dx = apos.x - dep.x, dy = apos.y - dep.y;
              const dl = Math.hypot(dx, dy) || 1;
              const px = -dy / dl, py = dx / dl;
              const tx = apos.x + px * side * curPeri, ty = apos.y + py * side * curPeri;
              const ang = (Math.atan2(ty - dep.y, tx - dep.x) * 180) / Math.PI;
              const rad = (ang * Math.PI) / 180;
              const sim = simulate(s, dep.x, dep.y,
                dep.vx + Math.cos(rad) * mag, dep.vy + Math.sin(rad) * mag, t0, { maxSteps: 1200 });
              if (sim.crashed && sim.crashBody === assistId) { curPeri += 18; continue; }
              let dMin = 1e9, stepMin = 0;
              for (let i = 0; i < sim.path.length; i++) {
                const pp = positionFromParams(s.orbits[aIdx], t0 + i * GAME.DT);
                const d = Math.hypot(pp.x - sim.path[i][0], pp.y - sim.path[i][1]);
                if (d < dMin) { dMin = d; stepMin = i; }
              }
              if (dMin >= 20 && dMin <= 45 && !sim.crashed) {
                flybys.push({ delay, angleDeg: ang, mag, flybyStep: stepMin, dMin });
                break;
              }
              if (dMin > 150) break;
              curTf = stepMin * GAME.DT;
            }
          }
        }
      }
    }
  }
  // Cheapest flybys first (departure burn dominates the cost).
  flybys.sort((a, b) => a.mag - b.mag || a.delay - b.delay);
  const shortlist = flybys.slice(0, 10);
  let best = null;
  const considerBest = (c, correction) => {
    if (c && (!best || c.score < best.score || (c.score === best.score && c.sim.steps < best.sim.steps))) {
      best = { ...c, correction };
    }
  };
  for (const f of shortlist) {
    if (tNow() > dl) break; // anytime: keep best-so-far
    // Two correction windows: right at the flyby, and 60 steps later.
    for (const stepOff of [0, 60]) {
      for (let cAng = 0; cAng < 360; cAng += 15) {
        if (tNow() > dl) break;
        for (let cMag = 1; cMag <= 8; cMag += 1) {
          const ca = (cAng * Math.PI) / 180;
          const correction = { step: f.flybyStep + stepOff, dvx: Math.cos(ca) * cMag, dvy: Math.sin(ca) * cMag,
            angleDeg: cAng, mag: cMag };
          considerBest(evaluate(f.delay, f.angleDeg, f.mag, correction), correction);
        }
      }
    }
  }
  // Refine the best correction (finer angle + magnitude) on its flyby.
  if (best && best.correction && tNow() < dl) {
    const f = shortlist.find((x) => x.delay === best.delay && Math.abs(x.angleDeg - best.angleDeg) < 0.01 && x.mag === best.mag)
      ?? shortlist[0];
    const base = best.correction;
    for (let cAng = base.angleDeg - 15; cAng <= base.angleDeg + 15; cAng += 5) {
      for (let cMag = Math.max(0.5, base.mag - 2); cMag <= base.mag + 2; cMag += 0.5) {
        const ca = (cAng * Math.PI) / 180;
        const correction = { step: f.flybyStep, dvx: Math.cos(ca) * cMag, dvy: Math.sin(ca) * cMag,
          angleDeg: ((cAng % 360) + 360) % 360, mag: cMag };
        considerBest(evaluate(f.delay, f.angleDeg, f.mag, correction), correction);
      }
    }
  }
  return best;
}

const tNow = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
export const PLAN_DIRECT_BUDGET_MS = 900;  // anytime cap for a direct route search
export const PLAN_ASSIST_BUDGET_MS = 600;  // anytime cap per assist (slingshot) search

// ---- route planner -------------------------------------------------------
// Grid search over (departure delay, burn angle, burn magnitude), simulated with
// the SAME integrator the game steps. Minimises fuel (burn magnitude).
// opts.assistId: require a close pass (< 45) of that planet.
// opts.forbidCloseTo: require staying > 70 from that planet (the "normal" route).

export function planRoute(s, destId, opts = {}) {
  const from = s.at;
  // Anytime budget: return the best route found within the wall-clock cap
  // instead of freezing the main thread for minutes on slow destinations.
  const budgetMs = opts.budgetMs ?? (opts.assistId ? PLAN_ASSIST_BUDGET_MS : PLAN_DIRECT_BUDGET_MS);
  const deadline = tNow() + budgetMs;
  const hz = HAZARDS.find((h) => h.id === 'asteroid-field');
  const crossesAsteroids = (sim) => s.upgrades.Hull < 3 && sim.path.some(([x, y]) =>
    Math.hypot(x - hz.zone.x, y - hz.zone.y) < hz.zone.r);
  const solarMax = s.sol >= ECONOMY.SOLAR_MAXIMUM_SOL;
  const propTier = s.upgrades.Propulsion;
  const fuelDiscount = [0, 2, 4, 6][propTier] ?? 0;

  function evaluate(delay, angleDeg, mag, correction = null) {
    const t0 = s.t + delay;
    const dep = departureState(s, from, t0);
    const a = (angleDeg * Math.PI) / 180;
    const vx = dep.vx + Math.cos(a) * mag;
    const vy = dep.vy + Math.sin(a) * mag;
    const sim = simulate(s, dep.x, dep.y, vx, vy, t0, { destId,
      corrections: correction ? [correction] : [] });
    if (!sim.arrived || sim.crashed) return null;
    if (opts.assistId && (sim.minDist[opts.assistId] ?? 1e9) > 45) return null;
    if (opts.forbidCloseTo && (sim.minDist[opts.forbidCloseTo] ?? 1e9) < 70) return null;
    // Rendezvous burn: on arrival the ship must match the destination planet's
    // velocity. A deep-dive direct route arrives with a big mismatch; a slingshot
    // bent by the assist planet arrives gently — that is where the saving lives.
    const destIdx = planetIndex(destId);
    const pv = velocityFromParams(s.orbits[destIdx], sim.tEnd);
    const mismatch = Math.hypot(sim.endVx - pv.vx, sim.endVy - pv.vy);
    const corrMag = correction ? correction.mag : 0;
    const fuel = Math.max(0, Math.round((mag + corrMag + mismatch) * GAME.FUEL_PER_DV) - fuelDiscount + (solarMax ? ECONOMY.SOLAR_MAXIMUM_FUEL : 0));
    // Prefer routes that avoid the asteroid field: +8 fuel-equivalent penalty.
    const score = fuel + (crossesAsteroids(sim) ? 8 : 0);
    return { delay, angleDeg, mag, fuel, score, mismatch: +mismatch.toFixed(1), crossed: crossesAsteroids(sim), sim, t0, dep };
  }

  // Coarse pass, then refine around the best.
  let best = null;
  const consider = (c) => {
    if (c && (!best || c.score < best.score || (c.score === best.score && c.sim.steps < best.sim.steps))) best = c;
  };
  if (opts.assistId) {
    const a = planAssist(s, from, destId, opts.assistId, evaluate, deadline);
    if (a) consider(a);
  }
  for (let delay = 0; delay <= 90; delay += 30) {
    for (let angle = 0; angle < 360; angle += 15) {
      if (tNow() > deadline) break;
      for (let mag = 4; mag <= 28; mag += 4) {
        consider(evaluate(delay, angle, mag));
      }
    }
  }
  if (best) {
    if (tNow() < deadline) for (let delay = Math.max(0, best.delay - 30); delay <= best.delay + 30; delay += 10) {
      for (let angle = best.angleDeg - 15; angle <= best.angleDeg + 15; angle += 5) {
        for (let mag = Math.max(2, best.mag - 4); mag <= best.mag + 4; mag += 1) {
          consider(evaluate(delay, ((angle % 360) + 360) % 360, mag));
        }
      }
    }
  }
  if (!best && opts.assistId) {
    // Widen once for the assist case: finer angle, longer delay window.
    for (let delay = 0; delay <= 180; delay += 15) {
      if (tNow() > deadline) break;
      for (let angle = 0; angle < 360; angle += 10) {
        for (let mag = 4; mag <= 28; mag += 2) consider(evaluate(delay, angle, mag));
      }
    }
    if (best) {
      for (let delay = Math.max(0, best.delay - 15); tNow() < deadline && delay <= best.delay + 15; delay += 5) {
        for (let angle = best.angleDeg - 10; angle <= best.angleDeg + 10; angle += 2) {
          for (let mag = Math.max(2, best.mag - 2); mag <= best.mag + 2; mag += 1) {
            consider(evaluate(delay, ((angle % 360) + 360) % 360, mag));
          }
        }
      }
    }
  }
  if (!best) return null;
  // Slingshot gain: speed before vs after the assist encounter (if any).
  let gain = 1;
  let assistUsed = null;
  if (opts.assistId) {
    gain = encounterGain(best.sim, opts.assistId, s);
    assistUsed = opts.assistId;
  } else {
    // Best close pass of any planet while en route (for the STORM RIDER / gain log).
    for (const pl of PLANETS) {
      if (pl.id === from || pl.id === destId) continue;
      if ((best.sim.minDist[pl.id] ?? 1e9) < 45) {
        const g = encounterGain(best.sim, pl.id, s);
        if (g > gain) { gain = g; assistUsed = pl.id; }
      }
    }
  }
  return { ...best, gain, assistUsed, from, destId, solarMax };
}

// Speed gain across one close encounter with a planet: speed entering the
// 80-unit sphere vs speed leaving it.
export function encounterGain(sim, planetId, s) {
  const path = sim.path;
  const dt = GAME.DT;
  const t0 = sim.t0 ?? 0;
  let vIn = null, vOut = null, inside = false;
  for (let i = 0; i < path.length; i++) {
    const tt = t0 + i * dt;
    const idx = planetIndex(planetId);
    const pos = positionFromParams(s.orbits[idx], tt);
    const d = Math.hypot(pos.x - path[i][0], pos.y - path[i][1]);
    const speed = i === 0 ? sim.speedStart : (() => {
      const dx = path[i][0] - path[i - 1][0], dy = path[i][1] - path[i - 1][1];
      return Math.hypot(dx, dy) / dt;
    })();
    if (!inside && d < 80) { inside = true; vIn = speed; }
    if (inside && d >= 80) { vOut = speed; break; }
  }
  if (vIn && vOut && vIn > 0) return vOut / vIn;
  return 1;
}

// ---- actions ---------------------------------------------------------------

// Start a flight to destId with a planned route. The flight is stepped live by
// stepWorld; the ship follows the same integrator the preview used.
export function startTravel(s, destId, route) {
  if (s.status !== 'playing' || s.flight) return false;
  if (s.fuel < route.fuel) return false;
  const from = s.at;
  const dep = departureState(s, from, s.t + route.delay);
  // Wait out the departure delay (dock time — SOL does not advance while idle).
  s.t = dep ? s.t + route.delay : s.t;
  const a = (route.angleDeg * Math.PI) / 180;
  s.ship = { x: dep.x, y: dep.y, vx: dep.vx + Math.cos(a) * route.mag, vy: dep.vy + Math.sin(a) * route.mag };
  s.fuel -= route.fuel;
  s.flight = { destId, from, route, steps: 0, replan: 0,
    path: [[s.ship.x, s.ship.y]], minDist: {}, gain: route.gain ?? 1, assistUsed: route.assistUsed ?? null,
    correction: route.correction ?? null };
  s.trail = [[s.ship.x, s.ship.y]];
  logLine(s, `DEPART ${placeName(from)} → ${planetById(destId).name} (fuel -${route.fuel})${route.assistUsed ? ` via slingshot past ${planetById(route.assistUsed).name}` : ''}.`);
  return true;
}

// One fixed world step (DT sim-seconds) during flight; cmds.thrust = {x,y} unit vec.
export function stepFlightWorld(s, cmds) {
  const f = s.flight;
  if (!f) return;
  const thrust = cmds && cmds.thrust ? { x: cmds.thrust.x * GAME.THRUST_ACCEL, y: cmds.thrust.y * GAME.THRUST_ACCEL } : null;
  if (thrust) s.fuel = Math.max(0, s.fuel - GAME.THRUST_FUEL_PER_S * GAME.DT);
  if (f.correction && f.steps === f.correction.step) {
    s.ship.vx += f.correction.dvx; s.ship.vy += f.correction.dvy;
    logLine(s, `CORRECTION BURN +${f.correction.mag} past ${planetById(f.route.assistUsed ?? f.destId).name} — on course for ${planetById(f.destId).name}.`);
  }
  s.t = stepFlight(s, s.ship, s.t, GAME.DT, thrust);
  f.steps++;
  f.path.push([s.ship.x, s.ship.y]);
  s.trail.push([s.ship.x, s.ship.y]);
  if (s.trail.length > 400) s.trail.shift();
  const bodies = bodyPositions(s, s.t);
  for (const b of bodies) {
    const d = Math.hypot(b.x - s.ship.x, b.y - s.ship.y);
    if (f.minDist[b.id] === undefined || d < f.minDist[b.id]) f.minDist[b.id] = d;
    if (b.id === 'star' && d < b.radius + GAME.CRASH_MARGIN) return endFlight(s, 'crash', 'star');
    if (b.id !== 'star' && d < b.radius + GAME.CRASH_MARGIN && b.id !== f.destId) return endFlight(s, 'crash', b.id);
  }
  const dest = bodies.find((b) => b.id === f.destId);
  const cap = planetById(f.destId).capture ?? GAME.CAPTURE_RADIUS;
  if (dest && Math.hypot(dest.x - s.ship.x, dest.y - s.ship.y) < cap) return endFlight(s, 'arrived');
  if (f.steps > GAME.MAX_FLIGHT_STEPS) {
    if (f.replan < 1) { // one honest re-plan from the current state, then tow if it fails
      f.replan++;
      const r = replanFromCurrent(s);
      if (r) {
        s.fuel = Math.max(0, s.fuel - 2);
        const a = (r.angleDeg * Math.PI) / 180;
        s.ship.vx += Math.cos(a) * r.mag; s.ship.vy += Math.sin(a) * r.mag;
        logLine(s, `COURSE CORRECTION — re-plotted from current position (fuel -2).`);
        f.steps = 0; f.path = [[s.ship.x, s.ship.y]];
        return;
      }
    }
    return endFlight(s, 'lost');
  }
}

// Re-plan a direct transfer from the ship's CURRENT position/velocity.
function replanFromCurrent(s) {
  const f = s.flight;
  let best = null;
  for (let angle = 0; angle < 360; angle += 10) {
    for (let mag = 2; mag <= 20; mag += 2) {
      const a = (angle * Math.PI) / 180;
      const sim = simulate(s, s.ship.x, s.ship.y, s.ship.vx + Math.cos(a) * mag, s.ship.vy + Math.sin(a) * mag, s.t, { destId: f.destId, maxSteps: 600 });
      if (sim.arrived && !sim.crashed && (!best || mag < best.mag)) best = { angleDeg: angle, mag };
    }
  }
  return best;
}

function endFlight(s, outcome, crashBody) {
  const f = s.flight;
  s.flight = null;
  const dest = planetById(f.destId);
  if (outcome === 'arrived') {
    s.at = f.destId;
    const idx = planetIndex(f.destId);
    const pos = positionFromParams(s.orbits[idx], s.t);
    const vel = velocityFromParams(s.orbits[idx], s.t);
    s.ship = { x: pos.x, y: pos.y, vx: vel.vx, vy: vel.vy };
    // Asteroid field transit check (annulus 420–480): did the path cross it?
    const hz = HAZARDS.find((h) => h.id === 'asteroid-field');
    const crossed = f.path.some(([x, y]) => Math.hypot(x - hz.zone.x, y - hz.zone.y) < hz.zone.r);
    if (crossed && s.upgrades.Hull < 3) {
      s.hull = Math.max(0, s.hull - hz.damage);
      logLine(s, `ASTEROID FIELD — hull -${hz.damage}. Counter: route around it or repair with Titanium.`);
    }
    if (f.gain > s.bestSlingshotGain) s.bestSlingshotGain = f.gain;
    if (f.assistUsed === 'zephyr') s.slingshotPastZephyr = true;
    s.lastFlight = { destId: f.destId, from: f.from, steps: f.steps, gain: f.gain,
      assistUsed: f.assistUsed, fuelCost: f.route.fuel, path: f.path };
    logLine(s, `ARRIVED ${dest.name} — ${f.assistUsed ? `slingshot gain x${f.gain.toFixed(2)}` : 'direct route'}.`);
    endTurn(s, `arrived ${dest.name}`);
  } else if (outcome === 'crash') {
    s.hull = Math.max(0, s.hull - 30);
    logLine(s, `CRASH into ${crashBody === 'star' ? 'the star' : planetById(crashBody).name} — hull -30.`);
    s.at = f.from;
    if (f.from === 'base') {
      s.ship = { x: BASE_ORBIT, y: 0, vx: 0, vy: -Math.sqrt(GAME.GM_STAR / BASE_ORBIT) };
      endTurn(s, 'crash — returned to base');
      return;
    }
    const idx = planetIndex(f.from);
    const pos = positionFromParams(s.orbits[idx], s.t);
    const vel = velocityFromParams(s.orbits[idx], s.t);
    s.ship = { x: pos.x, y: pos.y, vx: vel.vx, vy: vel.vy };
    endTurn(s, 'crash — returned to departure');
  } else { // lost — tow home
    logLine(s, 'LOST TRAJECTORY — emergency tow engaged.');
    emergencyTow(s, 'lost trajectory');
    endTurn(s, 'lost — towed');
  }
  checkEnd(s);
}

// End of a turn: SOL +1, Energy regen, SOL ledger line, escalation notice.
export function endTurn(s, why) {
  s.sol += 1;
  s.energy = Math.min(s.energyMax, s.energy + ECONOMY.ENERGY_REGEN_PER_SOL);
  const weakest = weakestLink(s);
  s.solLedger.push({ sol: s.sol - 1, fuel: Math.round(s.fuel), energy: Math.round(s.energy),
    charted: s.charted.length, signals: s.signalsFound, weakest, why });
  if (s.sol === ECONOMY.SOLAR_MAXIMUM_SOL) {
    logLine(s, 'SOLAR MAXIMUM — route fuel +2, flare damage -20 from now on.');
  }
  checkFeats(s);
  checkEnd(s);
}

function weakestLink(s) {
  if (s.fuel < 20) return 'FUEL';
  if (s.energy < 20) return 'ENERGY';
  if (s.hull < 40) return 'HULL';
  if (s.signalsFound < (s.sol - 1) / 2) return 'SIGNALS';
  return '—';
}

export function emergencyTow(s, why) {
  s.tows += 1;
  s.at = 'base';
  s.fuel = ECONOMY.TOW_FUEL;
  s.hull = Math.max(s.hull, ECONOMY.TOW_HULL);
  s.sol += ECONOMY.TOW_SOL;
  s.score = Math.max(0, s.score - ECONOMY.TOW_SCORE);
  const base = { orbit: 760 };
  s.ship = { x: Math.cos(0) * base.orbit, y: Math.sin(0) * base.orbit, vx: 0, vy: -Math.sqrt(GAME.GM_STAR / base.orbit) };
  logLine(s, `EMERGENCY TOW (${why}) — fuel ${ECONOMY.TOW_FUEL}, hull ${ECONOMY.TOW_HULL}, +${ECONOMY.TOW_SOL} SOL, -${ECONOMY.TOW_SCORE} score.`);
  checkFeats(s);
}

export function checkEnd(s) {
  if (s.status !== 'playing') return;
  if (s.signalsFound >= 7 && s.charted.length >= 12) {
    s.status = 'won';
    s.score += SCORE.WIN_BONUS;
    // Biomass scores at end game only (+50 each, kept — not burned).
    const bio = s.res.biomass ?? 0;
    if (bio > 0) {
      s.score += SCORE.BIOMASS_UNIT * bio;
      logLine(s, `BIOMASS x${bio} → +${SCORE.BIOMASS_UNIT * bio} score (kept for the survey, not burned).`);
    }
    logLine(s, `SURVEY COMPLETE — 7/7 signals, 12/12 charted, SOL ${s.sol}. Score ${s.score}.`);
    checkFeats(s);
    s.best = Math.max(s.best, s.score);
    return;
  }
  if (s.sol >= ECONOMY.SOL_LIMIT) {
    s.status = 'failed';
    s.failReason = 'SOL 20 reached without completing the survey.';
    s.runReport = buildRunReport(s);
    logLine(s, 'EXPEDITION FAILED — SOL 20 reached. See the run report.');
  }
}

function buildRunReport(s) {
  const missing = [];
  if (s.signalsFound < 7) missing.push(`${7 - s.signalsFound} signal(s) unfound`);
  if (s.charted.length < 12) missing.push(`${12 - s.charted.length} planet(s) uncharted`);
  const weakest = weakestLink(s);
  const fix = weakest === 'FUEL' ? 'Take cheaper routes and slingshot past planets to save fuel — or burn Biomass (+15 fuel each).'
    : weakest === 'ENERGY' ? 'Land more often (+20 Energy per landing) and let SOLs advance (+5 each).'
    : weakest === 'HULL' ? 'Repair with Titanium (1 = +20 hull) before crossing hazard zones.'
    : 'Chart the nearest unscanned planet first — every scan points at the next signal.';
  return { missing, weakest, fix, perSol: s.solLedger.slice(), score: s.score };
}

// ---- scan / land / upgrades / standalone actions ---------------------------

export function scanCost(s, planetId) {
  let cost = planetId === 'vanta' ? ECONOMY.SCAN_COST_VANTA : ECONOMY.SCAN_COST;
  if (s.upgrades.Scanner >= 1) cost -= 2;
  if (s.upgrades.Scanner >= 3) cost -= 3;
  if (planetId === 'vanta' && s.upgrades.Scanner >= 3) cost = 10;
  return Math.max(0, cost);
}

export function doScan(s, planetId) {
  if (s.status !== 'playing' || s.at !== planetId || s.charted.includes(planetId)) return false;
  const free = ECONOMY.FIRST_SCAN_FREE && !s.firstScanFreeUsed;
  const cost = free ? 0 : scanCost(s, planetId);
  if (s.energy < cost) return false;
  if (free) s.firstScanFreeUsed = true;
  s.energy -= cost;
  s.scansDone++;
  s.charted.push(planetId);
  const disc = discoveryByPlanet(planetId);
  s.discoveries.push(disc);
  if (disc.signal > 0) {
    s.signalsFound++;
    s.score += SCORE.SIGNAL;
  }
  s.score += SCORE.CHARTED;
  // Solar flare: scanning a planet inside the flare zone (r 200–400) on a flare SOL.
  const pl = planetById(planetId);
  const flare = HAZARDS.find((h) => h.id === 'solar-flare');
  const flareActive = s.flareSols.includes(s.sol);
  const inZone = pl.orbit >= 200 && pl.orbit <= 400;
  if (flareActive && inZone) {
    const dmg = s.sol >= ECONOMY.SOLAR_MAXIMUM_SOL ? ECONOMY.FLARE_DAMAGE_MAX : ECONOMY.FLARE_DAMAGE;
    s.hull = Math.max(0, s.hull - dmg);
    logLine(s, `SOLAR FLARE while scanning ${pl.name} — hull -${dmg}. Counter: wait it out (1 SOL) or repair.`);
  }
  logLine(s, `${disc.signal > 0 ? `SIGNAL ${disc.signal}/7 FOUND — ${pl.name}. ` : ''}${disc.text}`);
  checkFeats(s);
  checkEnd(s);
  return true;
}

export function doLand(s, planetId) {
  if (s.status !== 'playing' || s.at !== planetId) return false;
  const pl = planetById(planetId);
  if (!pl.landable) return false;
  const sites = sitesOf(planetId);
  const site = sites[s.landings % sites.length] || sites[0];
  const harvest = pl.harvest || {};
  for (const [res, amt] of Object.entries(harvest)) {
    s.res[res] = Math.min(99, (s.res[res] ?? 0) + amt);
    if (res === 'relic') s.relicsFound += amt;
    s.score += SCORE.HARVEST_UNIT * amt;
    // He-3 IS fuel: harvesting converts straight into the tank (+10 each).
    if (res === 'he3') s.fuel = Math.min(s.fuelMax, s.fuel + ECONOMY.HE3_FUEL * amt);
  }
  s.landings++;
  s.energy = Math.min(s.energyMax, s.energy + ECONOMY.ENERGY_PER_LANDING);
  if (!s.harvestPlanets.includes(planetId)) s.harvestPlanets.push(planetId);
  s.score += SCORE.LANDING;
  logLine(s, `LANDED ${pl.name} — ${site.name}. Harvest: ${Object.entries(harvest).map(([r, a]) => `${r} x${a}`).join(', ') || 'none'}. Energy +${ECONOMY.ENERGY_PER_LANDING}.`);
  checkFeats(s);
  return true;
}

export function buyUpgrade(s, system) {
  const tier = (s.upgrades[system] ?? 0) + 1;
  const entry = upgradeEntry(system, tier);
  if (!entry) return false;
  for (const [res, amt] of Object.entries(entry.cost)) {
    if ((s.res[res] ?? 0) < amt) return false;
  }
  for (const [res, amt] of Object.entries(entry.cost)) s.res[res] -= amt;
  s.upgrades[system] = tier;
  if (system === 'Hull') s.hullMax += tier === 1 ? 20 : tier === 2 ? 40 : 60;
  if (system === 'Storage') { s.fuelMax += tier === 1 ? 25 : tier === 2 ? 50 : 75; s.energyMax += 25; }
  logLine(s, `UPGRADE ${system} T${tier} — ${entry.effect}.`);
  return true;
}

// Standalone strategic actions while not travelling: each costs 1 SOL.
export function doRefuel(s) {
  if (s.status !== 'playing' || s.at !== 'base' || s.flight) return false;
  s.fuel = s.fuelMax;
  logLine(s, `REFUEL at base — fuel ${s.fuelMax}. (+1 SOL)`);
  endTurn(s, 'refuel at base');
  return true;
}
export function doWait(s) {
  if (s.status !== 'playing' || s.flight) return false;
  logLine(s, 'WAIT — holding position. (+1 SOL)');
  endTurn(s, 'wait');
  return true;
}
export function doBurnBiomass(s) {
  if (s.status !== 'playing' || (s.res.biomass ?? 0) < 1) return false;
  s.res.biomass -= 1;
  s.fuel = Math.min(s.fuelMax, s.fuel + ECONOMY.BIOMASS_BURN_FUEL);
  logLine(s, `BURNED 1 Biomass → +${ECONOMY.BIOMASS_BURN_FUEL} fuel (score -${ECONOMY.BIOMASS_SCORE} at end).`);
  return true;
}
export function doRepair(s) {
  if (s.status !== 'playing' || (s.res.titanium ?? 0) < 1 || s.hull >= s.hullMax) return false;
  s.res.titanium -= 1;
  s.hull = Math.min(s.hullMax, s.hull + ECONOMY.TITANIUM_REPAIR);
  logLine(s, `REPAIR — 1 Titanium → hull +${ECONOMY.TITANIUM_REPAIR}.`);
  return true;
}

// Anti-softlock guard, checked after every action.
export function softlockGuard(s) {
  if (s.status !== 'playing') return;
  if (s.hull <= 0) { emergencyTow(s, 'hull 0'); return; }
  if (s.fuel <= 0) {
    // No route is affordable at fuel 0 (every departure burn costs fuel), so
    // the recoveries are: burn Biomass (+15 fuel) or refuel at base. Tow when
    // neither exists — otherwise the player would be stranded with no action.
    const canBurn = (s.res.biomass ?? 0) > 0;
    const atBase = s.at === 'base';
    if (!canBurn && !atBase) emergencyTow(s, 'fuel 0, no route reachable');
  }
}

export function checkFeats(s) {
  for (const f of FEATS) {
    if (!s.feats.includes(f.id) && f.test(s)) {
      s.feats.push(f.id);
      s.score += SCORE.FEAT;
      logLine(s, `FEAT — ${f.name}.`);
    }
  }
}

// ---- autopilot: the canonical run (seed 1) ---------------------------------

export function runCanonical(seed = 1, maxLegs = CANONICAL_ROUTE.length) {
  const s = createState(seed);
  const ledger = [];
  ledger.push({ step: 0, route: 'Expedition start (base)', fuel: s.fuel, sol: s.sol, discovery: '—', gain: '—', chart: '0/12' });
  for (let i = 0; i < Math.min(maxLegs, CANONICAL_ROUTE.length); i++) {
    const leg = CANONICAL_ROUTE[i];
    const from = s.at;
    const opts = {};
    if (leg.assist) opts.assistId = leg.assist;
    let route = planRoute(s, leg.dest, opts);
    if (!route) route = planRoute(s, leg.dest); // fallback: best direct
    if (!route) throw new Error(`autopilot: no route to ${leg.dest} at leg ${i + 1}`);
    const fuelBefore = Math.round(s.fuel);
    const solBefore = s.sol;
    // Fly the whole leg instantly (same integrator, stepped to completion).
    if (!startTravel(s, leg.dest, route)) {
      throw new Error(`autopilot: cannot start leg ${i + 1} to ${leg.dest} (fuel ${Math.round(s.fuel)} < cost ${route.fuel})`);
    }
    let guard = 0;
    while (s.flight && guard++ < 5000) stepFlightWorld(s, null);
    if (s.flight) throw new Error(`autopilot: flight to ${leg.dest} did not finish`);
    const disc = discoveryByPlanet(leg.dest);
    if (leg.scan) doScan(s, leg.dest);
    if (leg.land) doLand(s, leg.dest);
    if (leg.buy) {
      const [sys, tier] = leg.buy.split('-');
      buyUpgrade(s, sys);
    }
    if (leg.repair) doRepair(s);
    softlockGuard(s);
    ledger.push({
      step: i + 1, route: `${placeName(from)} → ${planetById(leg.dest).name}${route.assistUsed ? ` via ${planetById(route.assistUsed).name}` : ''}`,
      fuelBefore, fuel: Math.round(s.fuel), sol: s.sol, solBefore,
      discovery: disc ? disc.name : '—', signal: disc.signal,
      gain: route.gain ? Number(route.gain.toFixed(2)) : 1,
      chart: `${s.charted.length}/12`, signals: `${s.signalsFound}/7`,
      score: s.score, status: s.status,
    });
    if (typeof console !== 'undefined') console.log('LEG', JSON.stringify(ledger[ledger.length - 1]));
  }
  return { state: s, ledger };
}

// ---- EV-0023: route comparison (Gate 2) -------------------------------------
// Same destination, same initial conditions: direct vs gravity-assist.

export function ev0023(seed = 1) {
  // Rebuild the state at the start of leg 3 (after HALCYON + SOLENNE, SOL 4).
  const s = createState(seed);
  const pre = CANONICAL_ROUTE.slice(0, 2);
  for (const leg of pre) {
    const route = planRoute(s, leg.dest);
    startTravel(s, leg.dest, route);
    let guard = 0;
    while (s.flight && guard++ < 5000) stepFlightWorld(s, null);
    doScan(s, leg.dest);
    doLand(s, leg.dest);
  }
  const initial = { at: s.at, sol: s.sol, fuel: Math.round(s.fuel), energy: Math.round(s.energy),
    x: s.ship.x, y: s.ship.y, vx: s.ship.vx, vy: s.ship.vy, t: s.t };
  const direct = planRoute(s, 'vesper', { forbidCloseTo: 'threnody' });
  const assist = planRoute(s, 'vesper', { assistId: 'threnody' });
  function fly(route) {
    if (!route) return null;
    const s2 = createState(seed);
    // Replay the same two legs to reach the same initial conditions, then fly.
    for (const leg of pre) {
      const r = planRoute(s2, leg.dest);
      startTravel(s2, leg.dest, r);
      let g = 0; while (s2.flight && g++ < 5000) stepFlightWorld(s2, null);
      doScan(s2, leg.dest); doLand(s2, leg.dest);
    }
    const fuel0 = Math.round(s2.fuel);
    startTravel(s2, 'vesper', route);
    let g = 0; while (s2.flight && g++ < 5000) stepFlightWorld(s2, null);
    const arrived = s2.at === 'vesper';
    // Preview accuracy: re-simulate the planned burn and compare path length.
    const dep = departureState(s2, 'solenne', s2.t);
    return { fuelUsed: fuel0 - Math.round(s2.fuel), steps: route.sim.steps,
      timeS: +(route.sim.steps * GAME.DT).toFixed(1), arrived,
      gain: route.gain ? +route.gain.toFixed(2) : 1,
      burn: route.mag, fuel: route.fuel, endX: +route.sim.endX.toFixed(1), endY: +route.sim.endY.toFixed(1) };
  }
  const d = fly(direct);
  const a = fly(assist);
  // Falsification: head-on approach at THRENODY (aim straight at its centre).
  let headOnGain = null;
  if (assist) {
    const s3 = createState(seed);
    for (const leg of pre) {
      const r = planRoute(s3, leg.dest);
      startTravel(s3, leg.dest, r);
      let g = 0; while (s3.flight && g++ < 5000) stepFlightWorld(s3, null);
      doScan(s3, leg.dest); doLand(s3, leg.dest);
    }
    const dep = departureState(s3, 'solenne', s3.t);
    const th = positionFromParams(s3.orbits[planetIndex('threnody')], s3.t);
    const ang = Math.atan2(th.y - dep.y, th.x - dep.x);
    const sim = simulate(s3, dep.x, dep.y, dep.vx + Math.cos(ang) * assist.mag, dep.vy + Math.sin(ang) * assist.mag, s3.t, { destId: 'vesper' });
    headOnGain = +encounterGain(sim, 'threnody', s3).toFixed(2);
  }
  const pass = !!(d && a && a.arrived && d.arrived && a.fuelUsed < d.fuelUsed && a.timeS <= d.timeS);
  return { initial, direct: d, assist: a, headOnGain,
    pass, note: 'Same destination (VESPER), same initial conditions; fuel rule = (departure + correction + rendezvous) x FUEL_PER_DV; time = sim steps x DT.' };
}
