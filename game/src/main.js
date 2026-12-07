// STARFARER — main.js — loop + shot mode + interactive play.
// Shot mode (?shot=cover|action|choice|end&seed=1) renders one deterministic frame.
// Interactive mode: fixed-timestep world, canvas UI, keyboard + mouse.

import { GAME, ECONOMY, PLANETS, UPGRADES } from './config.js';
import { createState, planRoute, startTravel, stepFlightWorld, doScan, doLand,
  buyUpgrade, upgradeEntry, doRefuel, doWait, doBurnBiomass, doRepair, softlockGuard,
  planetById, planetIndex, simulate, departureState } from './world.js';
import { stageShot, routeCardsFor, fitCam } from './shots.js';
import { positionFromParams } from './random.js';
import { createInput, thrustVector, consumeClicks, pressedKey } from './input.js';
import * as R from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = R.W; canvas.height = R.H;
const statusEl = document.getElementById('status');
function announce(msg) { if (statusEl) statusEl.textContent = msg; }

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1);

// ---- shot mode: one deterministic frame ------------------------------------
if (shotName) {
  const staged = stageShot(shotName, seed);
  const s = staged.state;
  const t = 0;
  renderShot(ctx, staged, t);
  window.__starfarer = { shot: shotName, seed, state: s, staged };
  announce(`STARFARER shot ${shotName}: ${staged.caption}`);
} else {
  // ---- interactive mode ----------------------------------------------------
  const input = createInput(canvas);
  const s = createState(seed);
  let view = 'map'; // map | flight | choice | end | upgrades
  let cards = null; // route cards on screen
  let cardZones = [];
  let selectedPlanet = null;
  let flightPreview = null;
  let lastFrame = performance.now();
  let idleT = 0;

  function planetAtPoint(x, y) {
    // Hit-test planets in the current camera (map view).
    const cam = R.coverCam();
    for (let i = 0; i < PLANETS.length; i++) {
      const pos = positionFromParams(s.orbits[i], s.t);
      const p = R.w2s(cam, pos.x, pos.y);
      const r = Math.max(10, PLANETS[i].radius * cam.scale * 1.6);
      if (Math.hypot(x - p.x, y - p.y) < r + 6) return PLANETS[i].id;
    }
    return null;
  }

  function openRouteCards(destId) {
    cards = routeCardsFor(s, [destId]);
    selectedPlanet = destId;
    view = 'choice';
    // Preview the cheapest card's trajectory.
    if (cards.length) {
      const route = cards[0].route;
      flightPreview = route.sim.path;
    }
    announce(`Routes to ${planetById(destId).name}. ${cards.length} option(s).`);
  }

  function actionBar() {
    // Buttons: [id, label, enabled]
    const at = s.at;
    const canScan = at !== 'base' && !s.charted.includes(at);
    const canLand = at !== 'base' && planetById(at)?.landable;
    return [
      { id: 'scan', label: 'SCAN', enabled: canScan && !s.flight },
      { id: 'land', label: 'LAND', enabled: canLand && !s.flight },
      { id: 'upgrades', label: 'UPGRADES', enabled: !s.flight },
      { id: 'refuel', label: 'REFUEL', enabled: at === 'base' && !s.flight },
      { id: 'wait', label: 'WAIT +1 SOL', enabled: !s.flight },
      { id: 'burn', label: 'BURN BIOMASS', enabled: (s.res.biomass ?? 0) > 0 && !s.flight },
      { id: 'repair', label: 'REPAIR', enabled: (s.res.titanium ?? 0) > 0 && s.hull < s.hullMax && !s.flight },
    ];
  }

  function doAction(id) {
    if (id === 'scan' && s.at !== 'base') { if (doScan(s, s.at)) announce(`Scanned ${planetById(s.at).name}.`); }
    if (id === 'land' && s.at !== 'base') { if (doLand(s, s.at)) announce(`Landed on ${planetById(s.at).name}.`); }
    if (id === 'upgrades') { view = view === 'upgrades' ? 'map' : 'upgrades'; }
    if (id === 'refuel') doRefuel(s);
    if (id === 'wait') doWait(s);
    if (id === 'burn') doBurnBiomass(s);
    if (id === 'repair') doRepair(s);
    softlockGuard(s);
    if (s.status !== 'playing') view = 'end';
  }

  function frame(now) {
    const dtReal = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    // World stepping: flight runs at TIME_ACCEL; idle drifts the map slowly.
    if (s.flight) {
      stepFlightWorld(s, { thrust: thrustVector(input) });
      if (!s.flight) { // flight ended
        flightPreview = null;
        if (s.status === 'playing') announce(`ARRIVED at ${planetById(s.at)?.name ?? s.at} — open the action bar to SCAN it.`);
        view = s.status === 'playing' ? 'map' : 'end';
        softlockGuard(s);
      }
    } else if (view !== 'end') {
      idleT += dtReal * 2; // planets drift; SOL does not advance while idle
      s.t += dtReal * 2;
    }
    // Keys.
    if (pressedKey(input, 'u')) view = view === 'upgrades' ? 'map' : 'upgrades';
    if (pressedKey(input, 'escape')) { cards = null; view = 'map'; }
    // Clicks.
    for (const c of consumeClicks(input)) {
      if (view === 'end') continue;
      // Route card click?
      let handled = false;
      for (const z of cardZones) {
        if (c.x >= z.x && c.x <= z.x + z.w && c.y >= z.y && c.y <= z.y + z.h) {
          // Re-plan at click time: the card's route was simulated when the
          // planet was clicked, but the planets drift while the player reads
          // the cards (s.t advances 2x real time), so the sold route goes
          // stale. A stale direct route crashed live 5 Dec ~00:30 (HALCYON
          // card, NOCTURNE-06 in the way, hull -30, returned to base).
          // planRoute rejects crashed sims, so a fresh plan is safe to fly.
          // If no fresh route exists, refuse rather than fly a stale one.
          const fresh = planRoute(s, z.destId, z.route?.assistUsed ? { assistId: z.route.assistUsed } : {});
          if (!fresh) {
            announce(`Route to ${planetById(z.destId).name} went stale — click the planet again to replan.`);
          } else if (startTravel(s, z.destId, fresh)) {
            view = 'flight'; cards = null; cardZones = [];
            announce(`Flying to ${planetById(z.destId).name}.`);
          }
          handled = true; break;
        }
      }
      if (handled) continue;
      // Action bar click?
      const bar = actionBar();
      const bw = 96, bh = 24, gap = 6;
      const bx0 = 10;
      bar.forEach((b, i) => {
        const bx = bx0 + i * (bw + gap), by = R.H - 96;
        if (c.x >= bx && c.x <= bx + bw && c.y >= by && c.y <= by + bh && b.enabled) doAction(b.id);
      });
      if (view === 'upgrades') {
        // Buy next tier of a system (click its row).
        const systems = ['Scanner', 'Propulsion', 'Hull', 'Storage'];
        systems.forEach((sys, i) => {
          const y = 120 + i * 44;
          if (c.x >= 180 && c.x <= 588 && c.y >= y && c.y <= y + 36) {
            if (buyUpgrade(s, sys)) announce(`${sys} upgraded.`);
            else {
              const entry = upgradeEntry(sys, (s.upgrades[sys] ?? 0) + 1);
              announce(entry
                ? `Need ${Object.entries(entry.cost).map(([r, a]) => `${a} ${r} (have ${s.res[r] ?? 0})`).join(', ')}.`
                : `${sys} already at max tier.`);
            }
          }
        });
        continue;
      }
      // Planet click (map view)?
      if (view === 'map' || view === 'choice') {
        const pid = planetAtPoint(c.x, c.y);
        if (pid && pid !== s.at) openRouteCards(pid);
        else if (pid === s.at) { /* already here */ }
      }
    }
    renderInteractive(now / 1000);
    requestAnimationFrame(frame);
  }

  function renderInteractive(t) {
    ctx.clearRect(0, 0, R.W, R.H);
    const cam = view === 'flight' && s.ship
      ? fitCam([[s.ship.x, s.ship.y], ...s.trail.slice(-40)])
      : R.coverCam();
    R.drawBackground(ctx, cam, t);
    R.drawSystem(ctx, s, cam, t, {
      preview: view === 'choice' ? flightPreview : (s.flight ? s.flight.route.sim.path : null),
      thrust: !!s.flight,
      showLabels: view !== 'end',
    });
    R.drawHUD(ctx, s);
    if (!(cards && (view === 'choice' || view === 'map'))) R.drawResources(ctx, s, 10, 44);
    // SOL ledger (F2): last 4 lines, right side.
    ctx.fillStyle = 'rgba(5,10,24,0.78)';
    ctx.fillRect(R.W - 212, 44, 202, 92);
    ctx.strokeStyle = 'rgba(120,150,220,0.4)'; ctx.strokeRect(R.W - 211.5, 44.5, 202, 92);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('SOL LEDGER', R.W - 206, 49);
    ctx.font = '9px monospace'; ctx.fillStyle = '#b9c8e8';
    s.solLedger.slice(-4).forEach((l, i) => {
      // Compact form: the full "fuel 83 ... weak SIGNALS" line is 227px at 9px
      // monospace but the panel only fits ~196px — the weakest word clipped
      // off the canvas edge (found by the live click-through, 5 Dec ~00:20).
      // F/E tokens + a 4-char weakest abbreviation keep the worst case
      // ("SOL 13: F4 E82 12/12 7/7 weak SIGN", 34 chars ≈ 184px) inside.
      const wk = l.weakest !== '—' ? ' weak ' + l.weakest.slice(0, 4) : '';
      ctx.fillText(`SOL ${l.sol}: F${l.fuel} E${l.energy} ${l.charted}/12 ${l.signals}/7${wk}`, R.W - 206, 62 + i * 13);
    });
    if (s.solLedger.length === 0) ctx.fillText('No SOL completed yet.', R.W - 206, 62);
    // Route cards.
    cardZones = [];
    if ((view === 'choice' || view === 'map') && cards) {
      cardZones = R.drawRouteCards(ctx, s, cards).map((z, i) => ({ ...z, route: cards[i].route }));
    }
    // Upgrades panel.
    if (view === 'upgrades') drawUpgrades(ctx, s);
    // Action bar.
    const bar = actionBar();
    const bw = 96, bh = 24, gap = 6;
    bar.forEach((b, i) => {
      const bx = 10 + i * (bw + gap), by = R.H - 96;
      ctx.fillStyle = b.enabled ? 'rgba(20,32,64,0.95)' : 'rgba(20,20,30,0.6)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = b.enabled ? 'rgba(120,150,220,0.7)' : 'rgba(120,120,140,0.3)';
      ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
      ctx.fillStyle = b.enabled ? '#fff' : '#5a6a8a';
      ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(b.label, bx + bw / 2, by + bh / 2 + 0.5);
      ctx.textAlign = 'left';
    });
    // Hint line.
    ctx.fillStyle = '#9fc3ff'; ctx.font = '9px monospace'; ctx.textBaseline = 'top';
    ctx.fillText(s.flight ? 'Flying — steer with ARROWS/WASD (costs fuel).' : 'Click a planet for routes. Gold diamonds = signals. U = upgrades.',
      10, R.H - 70);
    R.drawLog(ctx, s);
    if (view === 'end') R.drawEndScreen(ctx, s);
    if (s.status === 'failed' && s.runReport) {
      ctx.fillStyle = '#ff9e7a'; ctx.font = 'bold 11px monospace';
      ctx.fillText(`FAILED — ${s.runReport.fix}`, 60, R.H - 62 - 24);
    }
  }

  function drawUpgrades(ctx, s) {
    ctx.fillStyle = 'rgba(3,6,18,0.92)';
    ctx.fillRect(170, 90, 428, 220);
    ctx.strokeStyle = 'rgba(120,150,220,0.7)'; ctx.strokeRect(170.5, 90.5, 428, 220);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('SHIP UPGRADES — click a row to buy the next tier', 186, 100);
    const systems = ['Scanner', 'Propulsion', 'Hull', 'Storage'];
    systems.forEach((sys, i) => {
      const tier = s.upgrades[sys] ?? 0;
      const next = UPGRADES.find((u) => u.system === sys && u.tier === tier + 1);
      const y = 126 + i * 44;
      ctx.fillStyle = 'rgba(20,32,64,0.9)';
      ctx.fillRect(186, y, 396, 36);
      ctx.strokeStyle = 'rgba(120,150,220,0.5)'; ctx.strokeRect(186.5, y + 0.5, 396, 36);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace';
      ctx.fillText(`${sys}  T${tier}/3`, 194, y + 6);
      ctx.fillStyle = '#dfe8ff'; ctx.font = '10px monospace';
      if (next) {
        const cost = Object.entries(next.cost).map(([r, a]) => `${r} x${a}`).join(' + ');
        ctx.fillText(`Next: ${next.effect}  —  cost ${cost}`, 194, y + 21);
      } else {
        ctx.fillText('MAXED', 194, y + 21);
      }
    });
    ctx.fillStyle = '#9fc3ff'; ctx.font = '10px monospace';
    ctx.fillText('U / ESC to close.', 186, 126 + 4 * 44 + 8);
  }

  announce('STARFARER — click a planet to plan a route. Find 7 signals before SOL 20.');
  requestAnimationFrame(frame);
}

// ---- shared shot renderer ---------------------------------------------------
function renderShot(ctx, staged, t) {
  const s = staged.state;
  ctx.clearRect(0, 0, R.W, R.H);
  if (staged.view === 'end') {
    R.drawBackground(ctx, staged.cam, t);
    R.drawSystem(ctx, s, staged.cam, t, { showLabels: false, showTrail: false });
    R.drawHUD(ctx, s);
    R.drawEndScreen(ctx, s);
    R.drawLog(ctx, s);
    R.drawCaption(ctx, staged.caption);
    return;
  }
  R.drawBackground(ctx, staged.cam, t);
  R.drawSystem(ctx, s, staged.cam, t, {
    scanRing: staged.scanRing,
    thrust: staged.thrust,
  });
  R.drawHUD(ctx, s);
  if (staged.view !== 'choice') R.drawResources(ctx, s, 10, 44);
  if (staged.view === 'choice' && staged.cards) {
    R.drawRouteCards(ctx, s, staged.cards);
  }
  R.drawLog(ctx, s);
  R.drawCaption(ctx, staged.caption);
}
