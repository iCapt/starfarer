// STARFARER — render.js — drawing only. Reads state, never mutates it.
// One parametric planet renderer (data-table palettes + anomaly features).
// Label collision avoidance (F10): labels never overlap a planet name/resource label.

import { PLANETS, RESOURCES, DISCOVERIES, HAZARDS, ECONOMY, SHOT_CAPTIONS } from './config.js';
import { mulberry32 } from './random.js';
import { planetById, bodyPositions } from './world.js';

export const W = 768, H = 480;

// World -> screen transform. The map area is the strip between the HUD (34) and
// the caption/log (H-102); its centre is MAP_CY, so a centred camera puts the
// system in the map area, never behind the HUD, caption or log.
export const MAP_CY = (34 + (H - 102)) / 2;
export function makeCam(cx, cy, scale) { return { cx, cy, scale }; }
export function w2s(cam, x, y) {
  return { x: W / 2 + (x - cam.cx) * cam.scale, y: MAP_CY + (y - cam.cy) * cam.scale };
}
export function coverCam() {
  // Whole system (outer orbit 1110) fits the map area: 768 wide, 480-34-62-36 tall.
  return makeCam(0, 0, 0.15);
}

// ---- background ------------------------------------------------------------
export function drawBackground(ctx, cam, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#070714'); g.addColorStop(0.6, '#0a0a22'); g.addColorStop(1, '#05050f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Nebula: 3 soft parallax layers (drift with camera + time).
  const neb = [
    { x: 120, y: 90, r: 220, c: 'rgba(123,44,191,0.20)', p: 0.02 },
    { x: 620, y: 360, r: 260, c: 'rgba(67,97,238,0.16)', p: 0.03 },
    { x: 420, y: 60, r: 180, c: 'rgba(255,94,0,0.10)', p: 0.015 },
  ];
  for (const n of neb) {
    const x = n.x - cam.cx * cam.scale * n.p + Math.sin(t * 0.05) * 4;
    const y = n.y - cam.cy * cam.scale * n.p;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, n.r);
    rg.addColorStop(0, n.c); rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg; ctx.fillRect(x - n.r, y - n.r, n.r * 2, n.r * 2);
  }
  // Starfield: 2 layers, deterministic positions.
  const rng = mulberry32(99);
  for (let layer = 0; layer < 2; layer++) {
    const n = layer === 0 ? 90 : 50;
    for (let i = 0; i < n; i++) {
      const x = rng() * W, y = rng() * H;
      const s = layer === 0 ? 1 : 1.8;
      const a = layer === 0 ? 0.35 : 0.8;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(x, y, s, s);
    }
  }
}

// ---- planets ---------------------------------------------------------------
function anomalyRng(planetIdx) { return mulberry32(planetIdx * 1000 + 7); }

export function drawPlanet(ctx, pl, idx, x, y, r, t) {
  const [c0, c1, c2] = pl.palette;
  // Atmosphere glow (additive).
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.1);
  glow.addColorStop(0, c0 + '55'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // Body.
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, c0); g.addColorStop(0.55, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  // Anomaly features (deterministic per planet).
  const rng = anomalyRng(idx);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  if (pl.type === 'volcanic') {
    ctx.strokeStyle = 'rgba(255,93,0,0.9)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      let px = x - r + rng() * r * 2, py = y - r + rng() * r * 2;
      ctx.moveTo(px, py);
      for (let k = 0; k < 3; k++) { px += (rng() - 0.5) * r; py += (rng() - 0.5) * r; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  } else if (pl.type === 'ice' || pl.type === 'ocean/ice') {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (rng() - 0.5) * r * 1.6, y + (rng() - 0.5) * r * 1.6);
      ctx.lineTo(x + (rng() - 0.5) * r * 1.6, y + (rng() - 0.5) * r * 1.6);
      ctx.lineTo(x + (rng() - 0.5) * r * 1.6, y + (rng() - 0.5) * r * 1.6);
      ctx.fill();
    }
    if (pl.type === 'ocean/ice') {
      ctx.fillStyle = 'rgba(72,202,228,0.7)';
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.55, r * 0.8, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pl.type === 'living') {
    ctx.fillStyle = 'rgba(128,237,153,0.75)';
    for (let i = 0; i < 8; i++) {
      ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * r * 1.5, y + (rng() - 0.5) * r * 1.5, r * (0.12 + rng() * 0.2), 0, Math.PI * 2); ctx.fill();
    }
  } else if (pl.type === 'black hole') {
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,158,0,0.85)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.5, r * 0.45, 0.3 + Math.sin(t * 0.4) * 0.05, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(123,44,191,0.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, y, r * 1.8, r * 0.6, 0.3, Math.PI * 0.4, Math.PI * 1.5); ctx.stroke();
    ctx.restore();
  } else if (pl.type === 'rocky' || pl.type === 'rocky/metal') {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * r * 1.5, y + (rng() - 0.5) * r * 1.5, r * (0.1 + rng() * 0.18), 0, Math.PI * 2); ctx.fill();
    }
    if (pl.type === 'rocky/metal') {
      ctx.strokeStyle = 'rgba(173,181,189,0.8)'; ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(x, y, r * (0.4 + i * 0.25), rng() * 3, rng() * 3 + 1.5); ctx.stroke();
      }
    }
  } else if (pl.type === 'ocean') {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.35, r * 0.4, r * 0.2, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(76,201,240,0.8)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.arc(x + (rng() - 0.5) * r * 1.6, y + (rng() - 0.5) * r * 1.6, 1.5 + rng() * 2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pl.type === 'desert/crystal') {
    ctx.strokeStyle = 'rgba(250,240,202,0.65)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const yy = y - r + (i + 0.5) * (r * 2 / 4);
      ctx.beginPath(); ctx.moveTo(x - r, yy); ctx.lineTo(x + r, yy - r * 0.3); ctx.stroke();
    }
  } else if (pl.type === 'twilight') {
    ctx.fillStyle = 'rgba(5,5,20,0.55)';
    ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 0.5, Math.PI * 1.5); ctx.fill();
    ctx.fillStyle = 'rgba(255,158,0,0.35)';
    ctx.fillRect(x - 1.5, y - r, 3, r * 2);
  } else if (pl.type === 'gas giant') {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(244,162,97,0.5)' : 'rgba(233,196,106,0.45)';
      ctx.fillRect(x - r, y - r + i * (r * 2 / 5), r * 2, r * 2 / 5);
    }
    ctx.fillStyle = 'rgba(255,93,0,0.8)';
    ctx.beginPath(); ctx.ellipse(x + r * 0.3, y + r * 0.25, r * 0.3, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Rim.
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  // Landing-site markers (brief §12): one dot per site on the lower rim.
  // VANTA has 0 sites and gets none. Dots are min 1.5px so they read at cover scale.
  const nSites = pl.sites ?? 0;
  if (nSites > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < nSites; i++) {
      const a = Math.PI * (0.25 + (0.5 * (nSites === 1 ? 0.5 : i / (nSites - 1))));
      const mx = x + Math.cos(a) * r * 0.85, my = y + Math.sin(a) * r * 0.85;
      ctx.beginPath(); ctx.arc(mx, my, Math.max(1.5, r * 0.14), 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Label placement with collision avoidance (F10): labels are nudged vertically
// until no two overlap; labels never sit on top of a planet name/resource label.
export function placeLabels(labels) {
  // labels: [{x, y, w, side, lines}] — side 'r' (text runs right) or 'l' (left).
  // A label's box is lines.length*11+6 tall (drawLabel) starting at y-4. Two
  // labels collide only when their x-ranges AND y-ranges both intersect; the
  // lower one is pushed below the other. Clamped into the map area.
  const hOf = (l) => l.lines.length * 11 + 6;
  const xRange = (l) => (l.side === 'r' ? [l.x, l.x + l.w] : [l.x - l.w, l.x]);
  const sorted = [...labels].sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (let i = 0; i < sorted.length; i++) {
      for (let j = 0; j < sorted.length; j++) {
        if (i === j) continue;
        const a = sorted[i], b = sorted[j];
        const [ax0, ax1] = xRange(a), [bx0, bx1] = xRange(b);
        const xOverlap = Math.min(ax1, bx1) - Math.max(ax0, bx0);
        const yOverlap = Math.min(a.y + hOf(a), b.y + hOf(b)) - Math.max(a.y, b.y);
        if (xOverlap > 4 && yOverlap > 0) {
          if (a.y >= b.y) { a.y = b.y + hOf(b) + 4; } else { b.y = a.y + hOf(a) + 4; }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  for (const l of sorted) l.y = Math.max(40, Math.min(H - 136, l.y));
  return sorted;
}

export function drawLabel(ctx, x, y, lines, align = 'left') {
  ctx.font = 'bold 10px monospace';
  const widths = lines.map((l) => ctx.measureText(l).width);
  const w = Math.max(...widths) + 8;
  const h = lines.length * 11 + 6;
  const bx = align === 'left' ? x : x - w;
  ctx.fillStyle = 'rgba(5,10,24,0.78)';
  ctx.fillRect(bx, y - 4, w, h);
  ctx.strokeStyle = 'rgba(120,150,220,0.5)'; ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, y - 3.5, w, h);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => {
    ctx.fillStyle = i === 0 ? '#ffffff' : '#9fc3ff';
    ctx.fillText(l, bx + 4, y + i * 11);
  });
  return { w, h };
}

// ---- ship ------------------------------------------------------------------
export function drawShip(ctx, cam, x, y, angle, thrust, t) {
  const p = w2s(cam, x, y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  if (thrust) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fl = 10 + Math.sin(t * 30) * 3;
    const fg = ctx.createLinearGradient(-8, 0, -8 - fl, 0);
    fg.addColorStop(0, 'rgba(255,200,60,0.95)'); fg.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(-8, -3.5); ctx.lineTo(-8 - fl, 0); ctx.lineTo(-8, 3.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#e8f0ff';
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, -7); ctx.lineTo(-4, 0); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4361ee';
  ctx.beginPath(); ctx.arc(2, 0, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---- system view -----------------------------------------------------------
export function drawSystem(ctx, s, cam, t, opts = {}) {
  const bodies = bodyPositions(s, t);
  // Star.
  const star = w2s(cam, 0, 0);
  const sr = Math.max(10, 46 * cam.scale);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const sg = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, sr * 3);
  sg.addColorStop(0, 'rgba(255,220,120,0.9)'); sg.addColorStop(0.4, 'rgba(255,140,40,0.35)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.arc(star.x, star.y, sr * 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(star.x, star.y, sr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
  ctx.fillText('HELIOS', star.x, star.y + sr + 10);
  // Asteroid field (localised cluster).
  const hz = HAZARDS.find((h) => h.id === 'asteroid-field');
  const zc = w2s(cam, hz.zone.x, hz.zone.y);
  const zr = hz.zone.r * cam.scale;
  ctx.save();
  ctx.fillStyle = 'rgba(160,160,170,0.10)';
  ctx.beginPath(); ctx.arc(zc.x, zc.y, zr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(200,120,60,0.7)'; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.arc(zc.x, zc.y, zr, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  const rng = mulberry32(41);
  ctx.fillStyle = 'rgba(190,190,200,0.8)';
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * zr;
    ctx.beginPath(); ctx.arc(zc.x + Math.cos(a) * rr, zc.y + Math.sin(a) * rr, 1.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#d8a060'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
  if (zc.x > -40 && zc.x < W + 40 && zc.y > 20 && zc.y < H - 100) {
    ctx.fillText('ASTEROID FIELD', zc.x, Math.max(40, Math.min(H - 136, zc.y - zr - 4)));
  }
  // Orbit rings (faint).
  ctx.strokeStyle = 'rgba(140,170,255,0.10)'; ctx.lineWidth = 1;
  for (const pl of PLANETS) {
    ctx.beginPath(); ctx.arc(W / 2 - cam.cx * cam.scale, MAP_CY - cam.cy * cam.scale, pl.orbit * cam.scale, 0, Math.PI * 2); ctx.stroke();
  }
  // Flown trail (actual path — the money-shot arc).
  if (s.trail && s.trail.length > 1 && opts.showTrail !== false) {
    ctx.save();
    ctx.strokeStyle = 'rgba(127,227,255,0.85)'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 5]);
    ctx.beginPath();
    s.trail.forEach(([x, y], i) => {
      const p = w2s(cam, x, y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  // Trajectory preview (forward integration of the same sim the game steps).
  if (opts.preview && opts.preview.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,224,102,0.9)'; ctx.lineWidth = 1.5; ctx.setLineDash([2, 6]);
    ctx.beginPath();
    opts.preview.forEach(([x, y], i) => {
      const p = w2s(cam, x, y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  // Planets + labels (collision-avoided).
  const labels = [];
  for (let i = 0; i < PLANETS.length; i++) {
    const pl = PLANETS[i];
    const b = bodies[i + 1];
    const p = w2s(cam, b.x, b.y);
    const r = Math.max(9, pl.radius * cam.scale * (cam.scale < 0.5 ? 2.4 : 1));
    drawPlanet(ctx, pl, i, p.x, p.y, r, t);
    const charted = s.charted.includes(pl.id);
    const disc = DISCOVERIES.find((d) => d.planet === pl.id);
    // A planet off screen gets no label and no signal tag: its label would
    // otherwise be clamped to the top edge, where the off-screen labels pile.
    const onScreen = p.x > -20 && p.x < W + 20 && p.y > 20 && p.y < H - 100;
    // Signal marker.
    if (disc.signal > 0) {
      const found = s.signalsFound >= disc.signal && charted;
      ctx.save();
      ctx.translate(p.x, p.y - r - 12);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = found ? '#80ed99' : 'rgba(255,224,102,0.9)';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();
      if (found && onScreen) {
        ctx.fillStyle = '#80ed99'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
        ctx.fillText(`SIGNAL ${disc.signal}/7`, p.x, Math.max(40, p.y - r - 18));
      }
    }
    // Charted tick.
    if (charted) {
      ctx.fillStyle = '#80ed99'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left';
      ctx.fillText('✓', p.x + r + 2, p.y - r + 4);
    }
    if (opts.showLabels !== false && onScreen) {
      const side = p.x > W - 130 ? 'l' : 'r';
      const lx = side === 'r' ? p.x + r + 4 : p.x - r - 4;
      const lines = [pl.name];
      if (pl.resource) lines.push(pl.resource.toUpperCase());
      labels.push({ x: lx, y: p.y - r, w: 0, h: 0, side, lines });
    }
  }
  // First-action affordance: ring the nearest signal planet not yet found.
  if (!s.flight && s.status === 'playing') {
    const here = s.ship ? { x: s.ship.x, y: s.ship.y } : { x: 760, y: 0 };
    let tgt = null, bestD = 1e9;
    for (let i = 0; i < PLANETS.length; i++) {
      const disc = DISCOVERIES.find((d) => d.planet === PLANETS[i].id);
      if (!disc || disc.signal <= 0) continue;
      const found = s.signalsFound >= disc.signal && s.charted.includes(PLANETS[i].id);
      if (found) continue;
      const b = bodies[i + 1];
      const d = Math.hypot(b.x - here.x, b.y - here.y);
      if (d < bestD) { bestD = d; tgt = { pl: PLANETS[i], b }; }
    }
    if (tgt) {
      const p = w2s(cam, tgt.b.x, tgt.b.y);
      if (p.x > 30 && p.x < W - 30 && p.y > 60 && p.y < H - 90) {
        const rr = Math.max(9, tgt.pl.radius * cam.scale * (cam.scale < 0.5 ? 2.4 : 1)) + 8;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,224,102,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffe066'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
        ctx.fillText(`NEXT SIGNAL → ${tgt.pl.name}`, p.x, p.y - rr - 8);
        ctx.restore();
      }
    }
  }
  // Place + draw labels.
  if (labels.length) {
    ctx.font = 'bold 10px monospace';
    for (const l of labels) l.w = Math.max(...l.lines.map((x) => ctx.measureText(x).width)) + 8;
    const placed = placeLabels(labels);
    for (const l of placed) drawLabel(ctx, l.x, l.y, l.lines, l.side === 'r' ? 'left' : 'right');
  }
  // Ship.
  if (s.ship) {
    const ang = Math.atan2(s.ship.vy, s.ship.vx);
    drawShip(ctx, cam, s.ship.x, s.ship.y, ang, opts.thrust || !!s.flight, t);
  }
  // Scan ring (expanding, at the scanned planet).
  if (opts.scanRing) {
    const { x, y, progress } = opts.scanRing;
    const p = w2s(cam, x, y);
    const rr = 10 + progress * 70;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(127,227,255,${1 - progress})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

// ---- HUD -------------------------------------------------------------------
function bar(ctx, x, y, w, h, frac, color, label, value) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`${label} ${value}`, x + 4, y + h / 2 + 0.5);
}

export function drawHUD(ctx, s) {
  ctx.fillStyle = 'rgba(5,10,24,0.88)';
  ctx.fillRect(0, 0, W, 34);
  ctx.strokeStyle = 'rgba(120,150,220,0.4)';
  ctx.beginPath(); ctx.moveTo(0, 34.5); ctx.lineTo(W, 34.5); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('STARFARER', 10, 17);
  const maxIn = s.sol >= ECONOMY.SOLAR_MAXIMUM_SOL ? 'SOLAR MAXIMUM!' : `MAX IN ${ECONOMY.SOLAR_MAXIMUM_SOL - s.sol} SOL`;
  ctx.fillStyle = s.sol >= ECONOMY.SOLAR_MAXIMUM_SOL ? '#ff6b6b' : '#ffd166';
  ctx.font = 'bold 9px monospace';
  ctx.fillText(`SOL ${s.sol}/20 · ${maxIn}`, 104, 17);
  bar(ctx, 268, 11, 84, 12, s.fuel / s.fuelMax, '#7fe3ff', 'FUEL', `${Math.round(s.fuel)}/${s.fuelMax}`);
  bar(ctx, 358, 11, 80, 12, s.energy / s.energyMax, '#ffe066', 'ENRG', `${Math.round(s.energy)}/${s.energyMax}`);
  bar(ctx, 444, 11, 76, 12, s.hull / s.hullMax, '#80ed99', 'HULL', `${Math.round(s.hull)}/${s.hullMax}`);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'right';
  ctx.fillText(`SURVEY CHART ${s.charted.length}/12  SIG ${s.signalsFound}/7  SCORE ${s.score}`, W - 10, 17);
  ctx.textAlign = 'left';
}

// Resource figure (left panel).
export function drawResources(ctx, s, x, y) {
  ctx.fillStyle = 'rgba(5,10,24,0.78)';
  ctx.fillRect(x, y, 132, 108);
  ctx.strokeStyle = 'rgba(120,150,220,0.4)'; ctx.strokeRect(x + 0.5, y + 0.5, 132, 108);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('RESOURCES', x + 6, y + 5);
  RESOURCES.forEach((r, i) => {
    const yy = y + 20 + i * 14;
    const val = r.id === 'energy' ? Math.round(s.energy) : r.id === 'he3' ? Math.round(s.fuel) : (s.res[r.id] ?? 0);
    const label = r.id === 'he3' ? 'FUEL (He-3)' : r.name.toUpperCase();
    ctx.fillStyle = r.color;
    ctx.fillRect(x + 6, yy + 2, 8, 8);
    ctx.fillStyle = '#dfe8ff'; ctx.font = '10px monospace';
    ctx.fillText(`${label}  ${val}`, x + 18, yy);
  });
}

// Discovery log strip (footer).
export function drawLog(ctx, s, y = H - 62) {
  ctx.fillStyle = 'rgba(5,10,24,0.88)';
  ctx.fillRect(0, y, W, 62);
  ctx.strokeStyle = 'rgba(120,150,220,0.4)';
  ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
  ctx.fillStyle = '#9fc3ff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText('DISCOVERY LOG', 10, y + 5);
  const lines = s.log.slice(-3);
  ctx.font = '10px monospace';
  lines.forEach((l, i) => {
    ctx.fillStyle = i === lines.length - 1 ? '#ffffff' : '#b9c8e8';
    ctx.fillText(`SOL ${l.sol}  ${l.text}`, 10, y + 19 + i * 13);
  });
}

// Caption bar (shot captions, written before coding). Word-wrapped, never cut off.
export function drawCaption(ctx, text) {
  ctx.font = '10px monospace';
  const maxW = W - 40;
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const wd of words) {
    const next = cur ? cur + ' ' + wd : wd;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = wd; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  const lh = 13, pad = 6;
  const h = lines.length * lh + pad * 2;
  const w = Math.min(W - 20, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 20);
  const x = (W - w) / 2, y = H - 62 - h - 4;
  ctx.fillStyle = 'rgba(5,10,24,0.92)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,224,102,0.7)';
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = '#ffe066'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + pad + i * lh + lh / 2));
  ctx.textAlign = 'left';
}

// ---- route cards (choice shot + interactive) --------------------------------
export function drawRouteCards(ctx, s, cards) {
  // cards: [{destId, label, fuel, yield, forecast, hazard, assist}]
  const cw = 210, ch = 118, gap = 14;
  const totalW = cards.length * cw + (cards.length - 1) * gap;
  let x = (W - totalW) / 2;
  const y = 96;
  ctx.fillStyle = 'rgba(5,10,24,0.9)';
  ctx.fillRect(x - 10, y - 30, totalW + 20, 30);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('WHICH SIGNAL NEXT?', W / 2, y - 15);
  ctx.textAlign = 'left';
  cards.forEach((c, i) => {
    const cx = x + i * (cw + gap);
    ctx.fillStyle = 'rgba(8,14,34,0.94)';
    ctx.fillRect(cx, y, cw, ch);
    ctx.strokeStyle = c.best ? '#80ed99' : 'rgba(120,150,220,0.6)'; ctx.lineWidth = c.best ? 2 : 1;
    ctx.strokeRect(cx + 0.5, y + 0.5, cw, ch);
    ctx.fillStyle = c.assist ? '#80ed99' : '#9fc3ff'; ctx.font = 'bold 10px monospace'; ctx.textBaseline = 'top';
    ctx.fillText(c.assist ? `SLINGSHOT via ${c.assist}` : 'DIRECT ROUTE', cx + 8, y + 8);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px monospace';
    ctx.fillText(c.destName, cx + 8, y + 24);
    ctx.fillStyle = '#dfe8ff'; ctx.font = '11px monospace';
    ctx.fillText(`Yields ${c.yield}`, cx + 8, y + 44);
    ctx.fillText(`Fuel -${c.fuel}   Time -1 SOL`, cx + 8, y + 60);
    ctx.fillStyle = '#ffd166'; ctx.font = '10px monospace';
    ctx.fillText(`After trip: fuel ${c.forecastFuel}  energy ${c.forecastEnergy}`, cx + 8, y + 78);
    if (c.hazard) { ctx.fillStyle = '#ff9e7a'; ctx.fillText(`! ${c.hazard}`, cx + 8, y + 94); }
    ctx.fillStyle = '#9fc3ff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center';
    ctx.fillText('[ CLICK TO FLY ]', cx + cw / 2, y + ch - 12);
    ctx.textAlign = 'left';
  });
  return cards.map((c, i) => ({ x: x + i * (cw + gap), y, w: cw, h: ch, destId: c.destId, assist: !!c.assist }));
}

// ---- end screen --------------------------------------------------------------
export function drawEndScreen(ctx, s) {
  ctx.fillStyle = 'rgba(3,6,18,0.92)';
  ctx.fillRect(0, 34, W, H - 34 - 62);
  // Header: the Signal 7 moment.
  ctx.fillStyle = '#80ed99'; ctx.font = 'bold 18px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(s.status === 'won' ? 'SURVEY COMPLETE' : 'EXPEDITION FAILED', W / 2, 46);
  const won = s.status === 'won';
  ctx.fillStyle = won ? '#ffe066' : '#ff9e7a'; ctx.font = 'bold 12px monospace';
  ctx.fillText(won ? 'SIGNAL 7/7 FOUND — THE SOURCE WAS VANTA'
    : (s.runReport ? `SOL 20 — ${s.runReport.missing.join(' · ').toUpperCase()}` : 'SOL 20 — THE EXPEDITION RAN OUT OF TIME'), W / 2, 72);
  ctx.textAlign = 'left';
  // Score receipt.
  const rx = 60, ry = 100, rw = 300, rh = 190;
  ctx.fillStyle = 'rgba(8,14,34,0.95)';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = 'rgba(120,150,220,0.6)'; ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; ctx.textBaseline = 'top';
  ctx.fillText('SCORE RECEIPT', rx + 10, ry + 8);
  const rows = [
    [`Signals found  ${s.signalsFound}/7`, s.signalsFound * 100],
    [`Planets charted  ${s.charted.length}/12`, s.charted.length * 10],
    [`Landings  ${s.landings}`, s.landings * 5],
    [`Feats  ${s.feats.length}`, s.feats.length * 5],
    [`Biomass x${s.res.biomass} → +${s.res.biomass * 50}`, s.res.biomass * 50],
    ['Win bonus', s.status === 'won' ? 25 : 0],
  ];
  let yy = ry + 28;
  ctx.font = '11px monospace';
  for (const [label, val] of rows) {
    ctx.fillStyle = '#dfe8ff'; ctx.fillText(label, rx + 10, yy);
    ctx.fillStyle = '#ffe066'; ctx.textAlign = 'right'; ctx.fillText(`+${val}`, rx + rw - 10, yy);
    ctx.textAlign = 'left'; yy += 18;
  }
  ctx.strokeStyle = 'rgba(255,224,102,0.6)';
  ctx.beginPath(); ctx.moveTo(rx + 10, yy + 2); ctx.lineTo(rx + rw - 10, yy + 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px monospace';
  ctx.fillText(`SCORE ${s.score}  BEST ${s.best}  ATTEMPT ${s.attempt}`, rx + 10, yy + 10);
  ctx.fillStyle = '#9fc3ff'; ctx.font = '10px monospace';
  ctx.fillText(`SOL ${s.sol} · FUEL ${Math.round(s.fuel)} · ENERGY ${Math.round(s.energy)} · HULL ${Math.round(s.hull)}`, rx + 10, yy + 32);
  // Right column: chart + signals + feats.
  const fx = 380, fy = 100;
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace';
  ctx.fillText(`SURVEY CHART  ${s.charted.length}/12`, fx, fy);
  ctx.font = '10px monospace'; ctx.fillStyle = '#dfe8ff';
  PLANETS.forEach((pl, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    ctx.fillStyle = s.charted.includes(pl.id) ? '#80ed99' : '#5a6a8a';
    ctx.fillText(`${s.charted.includes(pl.id) ? '✓' : '·'} ${pl.name}`, fx + col * 150, fy + 18 + row * 14);
  });
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace';
  ctx.fillText('FEATS', fx, fy + 100);
  ctx.font = '10px monospace';
  s.feats.forEach((f, i) => {
    ctx.fillStyle = '#80ed99';
    ctx.fillText(`★ ${f.replace(/-/g, ' ').toUpperCase()}`, fx, fy + 118 + i * 13);
  });
  // SOL ledger strip (F2): last 5 SOLs, compact lines that end before the feats.
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace';
  ctx.fillText('SOL LEDGER', 60, 302);
  ctx.font = '10px monospace'; ctx.fillStyle = '#b9c8e8';
  // Ledger lines wrap inside the left column (~300 px) instead of running off the panel edge.
  const led = s.solLedger.slice(-5);
  let ly = 320;
  led.forEach((l) => {
    const text = `SOL ${l.sol}: F${l.fuel} E${l.energy} ${l.charted}/12 ${l.signals}/7${l.weakest !== '—' ? ' weak ' + l.weakest : ''} → ${l.why}`;
    const words = text.split(' ');
    const lines = []; let cur = '';
    for (const wd of words) {
      const next = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(next).width > 300 && cur) { lines.push(cur); cur = wd; } else cur = next;
    }
    if (cur) lines.push(cur);
    lines.forEach((ln) => { ctx.fillText(ln, 60, ly); ly += 11; });
  });
  // Run report (fail screen): right column, below the feats — free space on
  // a failed run, where the teaching belongs. Header + missing list + fix.
  if (s.status === 'failed' && s.runReport) {
    let ry2 = fy + 118 + s.feats.length * 13 + 16;
    ctx.fillStyle = '#ff9e7a'; ctx.font = 'bold 11px monospace';
    ctx.fillText('WHAT WOULD HAVE SAVED YOU', fx, ry2);
    ctx.font = '10px monospace'; ctx.fillStyle = '#ffd9c9';
    ctx.fillText(`Missing: ${s.runReport.missing.join(' · ')}`, fx, ry2 + 16);
    // Wrap the fix to the column width (348px).
    ctx.fillStyle = '#fff';
    const words = s.runReport.fix.split(' ');
    const lines = []; let cur = '';
    for (const wd of words) {
      const next = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(next).width > 340 && cur) { lines.push(cur); cur = wd; } else cur = next;
    }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => ctx.fillText(l, fx, ry2 + 32 + i * 13));
  }
}

export { SHOT_CAPTIONS };
