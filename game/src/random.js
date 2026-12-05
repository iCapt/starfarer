// STARFARER — random.js — seeded RNG (mulberry32). Deterministic per seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRange(rng, min, max) {
  return min + rng() * (max - min);
}

// Deterministic per-planet orbit params (computed once, cached in state).
// angle at t: a0 + omega*t. omega = sqrt(GM_STAR / r^3).
export function orbitParams(planet, index, seed) {
  const rng = mulberry32((seed * 7919 + index * 104729) >>> 0);
  const jitter = (rng() - 0.5) * 24; // +/-12 degrees
  const omega = Math.sqrt(300000 / Math.pow(planet.orbit, 3)); // GM_STAR / r^3
  const a0 = ((planet.angle0 + jitter) * Math.PI) / 180;
  return { a0, omega, orbit: planet.orbit };
}

export function positionFromParams(params, t) {
  const a = params.a0 + params.omega * t;
  return { x: Math.cos(a) * params.orbit, y: Math.sin(a) * params.orbit, angle: a,
    omega: params.omega };
}

export function velocityFromParams(params, t) {
  const p = positionFromParams(params, t);
  const speed = p.omega * params.orbit;
  return { vx: -Math.sin(p.angle) * speed, vy: Math.cos(p.angle) * speed };
}

export function planetAngleAt(planet, index, seed, t) {
  const { a0, omega } = orbitParams(planet, index, seed);
  return a0 + omega * t;
}

export function planetPosition(planet, index, seed, t) {
  return positionFromParams(orbitParams(planet, index, seed), t);
}

export function planetVelocity(planet, index, seed, t) {
  return velocityFromParams(orbitParams(planet, index, seed), t);
}
