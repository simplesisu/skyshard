// input.js — keyboard and mouse state. The game loop polls it; pointer lock
// is requested on user gesture. Keyboard works with or without pointer lock.

export function createInput(canvas) {
  const state = {
    keys: new Set(),
    locked: false,
    dx: 0, dy: 0,               // accumulated mouse movement, consumed per frame
    clicks: [],                 // mouse button indices pressed since last consume
    mouseDown: [false, false, false],
  };

  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5']);

  window.addEventListener('keydown', (e) => {
    state.keys.add(e.code);
    if (GAME_KEYS.has(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => state.keys.delete(e.code));
  window.addEventListener('blur', () => { state.keys.clear(); });

  document.addEventListener('pointerlockchange', () => {
    state.locked = document.pointerLockElement === canvas;
  });
  document.addEventListener('mousemove', (e) => {
    if (state.locked) { state.dx += e.movementX; state.dy += e.movementY; }
  });

  canvas.addEventListener('mousedown', (e) => {
    state.mouseDown[e.button] = true;
    state.clicks.push(e.button);
  });
  window.addEventListener('mouseup', (e) => { state.mouseDown[e.button] = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    state,
    isDown(code) { return state.keys.has(code); },
    lockPointer() {
      try {
        const p = canvas.requestPointerLock && canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch { /* headless or unsupported: pointer lock is optional */ }
    },
    consumeMouse() {
      const d = { dx: state.dx, dy: state.dy };
      state.dx = 0; state.dy = 0;
      return d;
    },
    consumeClicks() {
      const c = state.clicks.slice();
      state.clicks.length = 0;
      return c;
    },
  };
}