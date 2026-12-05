// STARFARER — input.js — keyboard/mouse → commands. UI never mutates world state;
// it only produces commands the world step consumes.

export function createInput(canvas) {
  const input = { keys: new Set(), clicks: [], mouse: { x: 0, y: 0 } };
  const toLocal = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width),
      y: (e.clientY - r.top) * (canvas.height / r.height) };
  };
  canvas.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    input.keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));
  canvas.addEventListener('click', (e) => input.clicks.push(toLocal(e)));
  canvas.addEventListener('mousemove', (e) => { input.mouse = toLocal(e); });
  canvas.tabIndex = 0;
  return input;
}

// Thrust vector from held keys (screen-space unit vector, or null).
export function thrustVector(input) {
  let x = 0, y = 0;
  if (input.keys.has('arrowup') || input.keys.has('w')) y -= 1;
  if (input.keys.has('arrowdown') || input.keys.has('s')) y += 1;
  if (input.keys.has('arrowleft') || input.keys.has('a')) x -= 1;
  if (input.keys.has('arrowright') || input.keys.has('d')) x += 1;
  if (x === 0 && y === 0) return null;
  const l = Math.hypot(x, y);
  return { x: x / l, y: y / l };
}

export function consumeClicks(input) {
  const out = input.clicks.splice(0, input.clicks.length);
  return out;
}

export function pressedKey(input, key) {
  if (input.keys.has(key)) { input.keys.delete(key); return true; }
  return false;
}
