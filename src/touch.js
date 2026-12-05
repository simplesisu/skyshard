// touch.js — touch controls for phones and tablets (contract 12).
//
// Built only in touch mode. Everything uses Pointer Events and tracks each
// gesture by pointerId, so moving (joystick), looking (right-half drag) and
// tapping buttons all work at the same time. Controls sit inside the safe
// area (env(safe-area-inset-*)), use touch-action: none, and prevent default
// on their pointer events so the page never scrolls or zooms.
//
// The joystick outputs a -1..1 vector that main.js feeds into the same
// movement code as WASD; the look zone accumulates pixel deltas that
// main.js turns into yaw/pitch; buttons call game actions directly.

const JOY_RADIUS = 48;        // px of stick travel before full deflection
const JUMP_EDGE_MS = 300;     // a tap still counts as a jump for this long

const CSS = `
#touch-controls {
  position: fixed; inset: 0; z-index: 4;   /* under #hud (z 5) so hotbar slots stay tappable */
  pointer-events: none;
  touch-action: none;
  user-select: none; -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
#look-zone {
  position: absolute; top: 0; right: 0; bottom: 0; width: 50%;
  pointer-events: auto; touch-action: none;
}
/* Joystick: base ring bottom-left, knob follows the finger. */
#joystick {
  position: absolute;
  left: calc(16px + env(safe-area-inset-left));
  bottom: calc(16px + env(safe-area-inset-bottom));
  width: 112px; height: 112px; border-radius: 50%;
  border: 2px solid rgba(94, 232, 224, 0.4);
  background: rgba(8, 12, 24, 0.38);
  box-shadow: inset 0 0 18px rgba(94, 232, 224, 0.12);
  pointer-events: auto; touch-action: none;
}
#joystick .knob {
  position: absolute; left: 50%; top: 50%;
  width: 48px; height: 48px; margin: -24px 0 0 -24px;
  border-radius: 50%;
  background: rgba(94, 232, 224, 0.45);
  border: 2px solid rgba(255, 255, 255, 0.55);
  box-shadow: 0 0 10px rgba(94, 232, 224, 0.4);
  pointer-events: none;
}
#joystick.active { border-color: rgba(94, 232, 224, 0.75); }
/* Buttons: bottom-right in a thumb arc. */
#btn-cluster {
  position: absolute;
  right: calc(12px + env(safe-area-inset-right));
  bottom: calc(14px + env(safe-area-inset-bottom));
  width: 212px; height: 190px;
  pointer-events: none;
}
#touch-controls button {
  position: absolute; min-width: 44px; min-height: 44px;
  padding: 0; border-radius: 50%;
  border: 2px solid rgba(94, 232, 224, 0.45);
  background: rgba(10, 16, 32, 0.62);
  color: #dfe8fa; font: 700 11px system-ui, sans-serif;
  letter-spacing: 0.5px;
  pointer-events: auto; touch-action: none;
}
#touch-controls button.pressed {
  background: rgba(94, 232, 224, 0.42);
  border-color: var(--skyshard-accent, #5ee8e0);
}
#btn-jump   { right: 0;    bottom: 0;    width: 76px; height: 76px; }
#btn-mine   { right: 92px; bottom: 44px; width: 56px; height: 56px; }
#btn-place  { right: 36px; bottom: 96px; width: 56px; height: 56px; }
#btn-socket { right: 128px; bottom: 120px; width: 52px; height: 52px; }
/* The SOCKET label is the longest one; shrink it so it always fits inside
   the round button (contract 13, B4). The selector needs two IDs to outrank
   the shared touch-controls button rule. */
#touch-controls #btn-socket { font-size: 9px; letter-spacing: 0; white-space: nowrap; }
#btn-socket.ready {
  border-color: #ffc94d;
  box-shadow: 0 0 12px rgba(255, 201, 77, 0.65);
  color: #ffd98a;
}
/* Short screens: keep the arc clear of a shrinking hotbar. */
@media (max-height: 420px) {
  #joystick { width: 96px; height: 96px; }
  #joystick .knob { width: 42px; height: 42px; margin: -21px 0 0 -21px; }
  #btn-cluster { width: 196px; height: 172px; }
  #btn-jump { width: 68px; height: 68px; }
  #btn-mine, #btn-place { width: 52px; height: 52px; }
  #btn-mine { right: 82px; bottom: 40px; }
  #btn-place { right: 32px; bottom: 86px; }
  #btn-socket { right: 116px; bottom: 108px; width: 48px; height: 48px; }
}
`;

// True when the primary input is touch: coarse pointer or any touch points.
export function isTouchDevice() {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch { /* matchMedia unavailable: fall through */ }
  return (navigator.maxTouchPoints || 0) > 0;
}

export function createTouchControls({ onSelectSlot, onMine, onPlace, onSocket, onLook }) {
  document.body.classList.add('touch');

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const state = {
    move: { x: 0, y: 0 },   // -1..1 joystick vector (x right, y forward)
    jumpHeld: false,        // jump button currently held (drives glide)
  };
  let jumpEdgeAt = -Infinity;          // timestamp of a pending jump tap

  function el(tag, id, cls, parent, text) {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // Hold-style button: fires `down` on pointerdown, `up` on release of the
  // same pointerId. preventDefault stops the synthetic mouse/click follow-up.
  function bindButton(button, down, up) {
    let activeId = null;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (activeId !== null) return;
      activeId = e.pointerId;
      button.classList.add('pressed');
      down();
    });
    const end = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      button.classList.remove('pressed');
      if (up) up();
    };
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    // Never let a long-press open a context menu or text selection.
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // --- look zone (right half) ----------------------------------------------
  const controls = el('div', 'touch-controls', null, document.body);
  const lookZone = el('div', 'look-zone', null, controls);
  let lookId = null, lastX = 0, lastY = 0;
  lookZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (lookId !== null) return;             // one look finger at a time
    lookId = e.pointerId;
    lastX = e.clientX; lastY = e.clientY;
    lookZone.classList.add('active');
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    e.preventDefault();
    // Applied synchronously in the event, not deferred to the next frame:
    // a drag that starts and ends between two frames must still turn the
    // camera by the time the gesture is over.
    if (onLook) onLook(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX; lastY = e.clientY;
  });
  const endLook = (e) => {
    if (e.pointerId !== lookId) return;
    lookId = null;
    lookZone.classList.remove('active');
  };
  lookZone.addEventListener('pointerup', endLook);
  lookZone.addEventListener('pointercancel', endLook);

  // --- joystick (bottom-left) -----------------------------------------------
  const joystick = el('div', 'joystick', null, controls);
  const knob = el('div', 'knob', null, joystick);
  let joyId = null, joyOx = 0, joyOy = 0;
  joystick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (joyId !== null) return;              // one move finger at a time
    joyId = e.pointerId;
    joyOx = e.clientX; joyOy = e.clientY;    // stick origin follows the finger
    joystick.classList.add('active');
  });
  joystick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    e.preventDefault();
    let mx = (e.clientX - joyOx) / JOY_RADIUS;
    let my = (joyOy - e.clientY) / JOY_RADIUS;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    state.move.x = mx; state.move.y = my;
    knob.style.transform = `translate(${(mx * 30).toFixed(1)}px, ${(-my * 30).toFixed(1)}px)`;
  });
  const endJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    state.move.x = 0; state.move.y = 0;
    knob.style.transform = '';
    joystick.classList.remove('active');
  };
  joystick.addEventListener('pointerup', endJoy);
  joystick.addEventListener('pointercancel', endJoy);
  joystick.addEventListener('contextmenu', (e) => e.preventDefault());

  // --- buttons (bottom-right thumb arc) -------------------------------------
  const cluster = el('div', 'btn-cluster', null, controls);
  const btnJump = el('button', 'btn-jump', null, cluster, 'JUMP');
  const btnMine = el('button', 'btn-mine', null, cluster, 'MINE');
  const btnPlace = el('button', 'btn-place', null, cluster, 'PLACE');
  const btnSocket = el('button', 'btn-socket', null, cluster, 'SOCKET');

  bindButton(btnJump, () => {
    state.jumpHeld = true;
    jumpEdgeAt = performance.now();
  }, () => { state.jumpHeld = false; });
  bindButton(btnMine, () => { if (onMine) onMine(); });
  bindButton(btnPlace, () => { if (onPlace) onPlace(); });
  bindButton(btnSocket, () => { if (onSocket) onSocket(); });

  // Socket button lights up while the player carries shards near the beacon.
  let socketReady = false;
  function setSocketEnabled(on) {
    if (on !== socketReady) {
      socketReady = on;
      btnSocket.classList.toggle('ready', on);
    }
  }

  return {
    state,
    el: controls,
    // True once per jump tap, within JUMP_EDGE_MS of the press — survives
    // a fast tap that starts and ends between two frames, and is dropped
    // when the player is airborne so landing never triggers a phantom jump.
    consumeJumpEdge() {
      if (performance.now() - jumpEdgeAt <= JUMP_EDGE_MS) {
        jumpEdgeAt = -Infinity;
        return true;
      }
      return false;
    },
    setSocketEnabled,
  };
}