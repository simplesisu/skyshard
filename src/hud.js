// hud.js — DOM overlay for Skyshard: title screen, crosshair, FPS, hotbar
// with inventory counts, shard/beacon counters, a compass arrow pointing at
// the nearest remaining shard (or the beacon when none are left), the win
// screen, and the stats panel placeholder for contract 08.
//
// Style: semi-transparent dark panels, one accent colour (shard cyan),
// system fonts only — no external resources.

import { BLOCKS } from './blocks.js';

const ACCENT = '#5ee8e0';   // shard cyan

const CSS = `
:root { --skyshard-accent: ${ACCENT}; }
#title {
  position: fixed; inset: 0; z-index: 10;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 16px; text-align: center;
  background: rgba(8, 10, 22, 0.5);
  pointer-events: none;   /* the canvas underneath stays clickable; buttons opt back in */
}
#title h1 {
  margin: 0; font-size: clamp(28px, 11vw, 60px); letter-spacing: clamp(3px, 2.2vw, 14px);
  color: #fff; text-shadow: 0 0 28px ${ACCENT}, 0 2px 4px #000;
}
#title .tagline { margin: 0; color: #cdd6ea; font-size: 17px; max-width: min(560px, calc(100vw - 32px)); line-height: 1.5; }
#title .controls {
  margin: 4px 0 0; padding: 12px 18px; max-width: min(520px, calc(100vw - 32px));
  background: rgba(10, 14, 28, 0.72); border: 1px solid rgba(94, 232, 224, 0.25);
  border-radius: 10px; color: #b9c4dd; font-size: 13px; line-height: 1.8; text-align: left;
}
#title .controls b { color: #eaf2ff; font-weight: 600; }
#title .controls kbd {
  display: inline-block; min-width: 16px; padding: 1px 6px; margin-right: 2px;
  border: 1px solid #46536f; border-bottom-width: 2px; border-radius: 4px;
  background: rgba(30, 40, 64, 0.9); color: #dfe8fa;
  font: 11px ui-monospace, monospace; text-align: center;
}
#title button, #win button {
  pointer-events: auto; cursor: pointer;
  font: 600 16px system-ui, sans-serif; color: #eaf2ff;
  background: rgba(22, 32, 56, 0.88); border: 1px solid rgba(94, 232, 224, 0.5);
  border-radius: 8px; padding: 10px 26px;
}
#title button:hover, #win button:hover {
  background: rgba(36, 52, 84, 0.95); border-color: ${ACCENT};
  box-shadow: 0 0 10px rgba(94, 232, 224, 0.35);
}
#hud { position: fixed; inset: 0; z-index: 5; pointer-events: none; }
#crosshair {
  position: absolute; left: 50%; top: 50%; width: 18px; height: 18px;
  transform: translate(-50%, -50%);
}
#crosshair::before, #crosshair::after {
  content: ''; position: absolute; background: rgba(255, 255, 255, 0.85);
}
#crosshair::before { left: 8px; top: 0; width: 2px; height: 18px; }
#crosshair::after { left: 0; top: 8px; width: 18px; height: 2px; }
/* Aiming at a shard: the crosshair turns shard cyan (contract 10). */
#crosshair.shard::before, #crosshair.shard::after {
  background: ${ACCENT};
  box-shadow: 0 0 7px rgba(94, 232, 224, 0.9);
}
#fps {
  position: absolute; top: 8px; left: 10px;
  font: 12px ui-monospace, monospace; color: #cfe0ff; opacity: 0.85;
}
/* Hotbar ---------------------------------------------------------------- */
#hotbar {
  position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%);
  display: flex; gap: 6px;
}
#hotbar .slot {
  position: relative; width: 48px; height: 48px; border-radius: 7px;
  border: 2px solid rgba(255, 255, 255, 0.28);
  background: rgba(8, 12, 24, 0.66);
  box-sizing: border-box;
}
#hotbar .slot .swatch {
  position: absolute; inset: 7px 7px 13px 7px; border-radius: 4px;
  box-shadow: inset 0 -6px 8px rgba(0, 0, 0, 0.3), inset 0 4px 6px rgba(255, 255, 255, 0.18);
}
#hotbar .slot .key {
  position: absolute; top: 1px; left: 4px;
  font: 600 10px ui-monospace, monospace; color: #cfd8ec; opacity: 0.9;
}
#hotbar .slot .count {
  position: absolute; bottom: 0; right: 4px;
  font: 700 11px ui-monospace, monospace; color: #fff;
  text-shadow: 0 1px 2px #000;
}
#hotbar .slot.selected {
  border-color: ${ACCENT};
  box-shadow: 0 0 10px rgba(94, 232, 224, 0.55);
  transform: translateY(-3px);
}
/* Counters -------------------------------------------------------------- */
#hud-shards, #hud-beacon {
  position: absolute; top: 8px; right: 10px;
  padding: 2px 8px; border-radius: 6px;
  background: rgba(8, 12, 24, 0.55);
  font: 600 14px system-ui, sans-serif; color: #e8e8f0;
}
#hud-shards { color: #d9c2ff; }
#hud-beacon { top: 34px; color: #ffd98a; }
/* Compass --------------------------------------------------------------- */
#compass {
  position: absolute; top: 40px; left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 6px 10px; border-radius: 10px;
  background: rgba(8, 12, 24, 0.55); border: 1px solid rgba(94, 232, 224, 0.25);
}
#compass .arrow {
  width: 0; height: 0;
  border-left: 7px solid transparent; border-right: 7px solid transparent;
  border-bottom: 14px solid ${ACCENT};
  filter: drop-shadow(0 0 4px rgba(94, 232, 224, 0.7));
  transition: transform 80ms linear;
}
#compass.beacon .arrow {
  border-bottom-color: #ffc94d;
  filter: drop-shadow(0 0 4px rgba(255, 201, 77, 0.7));
}
#compass .clabel {
  font: 600 11px ui-monospace, monospace; color: #cfe0ff; white-space: nowrap;
}
#compass.beacon .clabel { color: #ffd98a; }
/* Win screen ------------------------------------------------------------ */
#win {
  position: fixed; inset: 0; z-index: 20; display: none;
  align-items: center; justify-content: center;
  background: rgba(6, 8, 18, 0.72);
}
#win.show { display: flex; }
#win .panel {
  text-align: center; padding: 34px 48px; max-width: calc(100vw - 24px); box-sizing: border-box;
  background: rgba(10, 14, 30, 0.88); border: 1px solid rgba(94, 232, 224, 0.4);
  border-radius: 14px; box-shadow: 0 0 40px rgba(94, 232, 224, 0.18);
}
#win h2 {
  margin: 0 0 14px; font-size: 34px; letter-spacing: 4px; color: #fff;
  text-shadow: 0 0 22px ${ACCENT};
}
#win .winstats { margin: 0 0 20px; color: #c6d2ea; font-size: 15px; line-height: 1.9; }
#win .winstats b { color: var(--skyshard-accent); font-weight: 600; }
/* Stats panel (content comes from contract 08). It is its own centred box:
   capped at calc(100vh - 32px) tall, at most min(900px, 100vw - 24px) wide,
   and it scrolls inside itself so the page never does (contract 10). */
#stats {
  position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
  z-index: 30; display: none;
  width: min(900px, calc(100vw - 24px));
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  background: rgba(10, 14, 30, 0.92);
  border: 1px solid rgba(94, 232, 224, 0.4);
  border-radius: 14px;
  box-shadow: 0 0 40px rgba(94, 232, 224, 0.18);
}
#stats.show { display: block; }
#stats table { border-collapse: collapse; color: #dfe6f5; font: 13px system-ui, sans-serif; }
#stats th, #stats td { border: 1px solid #3a4664; padding: 4px 10px; text-align: left; }
/* Touch mode (contract 12): hotbar slots become tappable. They sit inside
   #hud (z 5), above the #touch-controls overlay (z 4), so a slot tap is
   never swallowed by the look zone underneath. */
body.touch #hotbar .slot { pointer-events: auto; cursor: pointer; }
/* Rotate hint: only touch devices in portrait ever show it. */
#rotate-hint {
  position: fixed; inset: 0; z-index: 40; display: none;
  flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  background: rgba(8, 10, 22, 0.94); color: #eaf2ff; text-align: center;
  pointer-events: none;   /* never blocks a tap, even in portrait */
}
#rotate-hint .rh-icon {
  font-size: 56px; color: var(--skyshard-accent);
  text-shadow: 0 0 24px rgba(94, 232, 224, 0.7);
}
#rotate-hint h2 { margin: 0; font-size: 26px; letter-spacing: 2px; }
#rotate-hint p { margin: 0; color: #b9c4dd; font-size: 14px; max-width: min(420px, calc(100vw - 32px)); }
@media (orientation: portrait) {
  body.touch #rotate-hint { display: flex; }
}
/* Short screens (landscape phones): shrink the HUD so nothing overlaps the
   touch controls and everything stays inside the viewport. */
@media (max-height: 500px) {
  #hotbar { bottom: calc(8px + env(safe-area-inset-bottom)); gap: 4px; }
  #hotbar .slot { width: 40px; height: 40px; border-radius: 6px; }
  #hotbar .slot .swatch { inset: 6px 6px 11px 6px; }
  #hotbar .slot.selected { transform: translateY(-2px); }
  #fps { font-size: 10px; top: 6px; }
  #hud-shards, #hud-beacon { font-size: 11px; padding: 1px 6px; top: 6px; }
  #hud-beacon { top: 26px; }
  #compass { top: 28px; padding: 3px 8px; }
  #compass .clabel { font-size: 10px; }
  #title h1 { font-size: clamp(24px, 7vh, 36px); }
  #title .tagline { font-size: 13px; }
  #title .controls { display: none; }
  #title { gap: 10px; }
  #win .panel { padding: 18px 26px; }
  #win h2 { font-size: 24px; margin-bottom: 8px; }
  #win .winstats { font-size: 13px; line-height: 1.7; margin-bottom: 12px; }
}
`;

function cssColor(hex) { return `#${hex.toString(16).padStart(6, '0')}`; }

export function createHUD({ hotbar = [], onPlay, onSelect }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  function el(tag, id, cls, parent, text) {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // Title screen -------------------------------------------------------------
  const title = el('div', 'title', null, document.body);
  el('h1', null, null, title, 'SKYSHARD');
  el('p', null, 'tagline', title,
    'Twelve shards fell from the sky onto islands above the clouds. ' +
    'Mine them, socket them in the beacon, and light your way home.');
  const controls = el('div', null, 'controls', title);
  const keys = [
    ['WASD', 'move'], ['Space', 'jump — hold in the air to glide'],
    ['Mouse', 'look'], ['L/R click', 'mine / place'],
    ['1–5, wheel', 'select block'], ['E', 'socket shards at the beacon'],
    ['B', 'how this was built'], ['Esc', 'back to this screen'],
  ];
  for (const [k, what] of keys) {
    const line = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = k;
    line.appendChild(b);
    line.appendChild(document.createTextNode(`  ${what}`));
    controls.appendChild(line);
  }
  const btnPlay = el('button', 'btn-play', null, title, 'Play');
  const btnStats = el('button', 'btn-stats', null, title, 'How this was built');

  // HUD ----------------------------------------------------------------------
  const hud = el('div', 'hud', null, document.body);
  const crosshairEl = el('div', 'crosshair', null, hud);
  const fpsEl = el('div', 'fps', null, hud, '0 fps');

  // Hotbar: exactly five slots, one per hotbar block id. In touch mode the
  // slots are tappable (CSS above enables pointer events); the click feeds
  // onSelect so the phone hotbar works like the 1-5 keys.
  const hotbarEl = el('div', 'hotbar', null, hud);
  const slots = hotbar.map((id, i) => {
    const slot = el('div', null, 'slot', hotbarEl);
    const swatch = el('div', null, 'swatch', slot);
    swatch.style.background = cssColor(BLOCKS[id].color);
    el('span', null, 'key', slot, String(i + 1));
    const count = el('span', null, 'count', slot, '0');
    slot.addEventListener('click', () => {
      if (document.body.classList.contains('touch') && onSelect) onSelect(i);
    });
    return { slot, count, id, lastCount: -1 };
  });

  const hudShards = el('div', 'hud-shards', null, hud, 'Shards: 0 / 12');
  const hudBeacon = el('div', 'hud-beacon', null, hud, 'Beacon: 0 / 12');

  // Compass: arrow rotated toward the target, distance label underneath.
  const compass = el('div', 'compass', null, hud);
  const arrow = el('div', null, 'arrow', compass);
  const compassLabel = el('div', null, 'clabel', compass, '');

  // Win screen ---------------------------------------------------------------
  const win = el('div', 'win', null, document.body);
  const winPanel = el('div', null, 'panel', win);
  el('h2', null, null, winPanel, 'The beacon is lit');
  const winStats = el('p', null, 'winstats', winPanel);
  const btnContinue = el('button', 'btn-continue', null, winPanel, 'Keep exploring');
  btnContinue.addEventListener('click', () => win.classList.remove('show'));

  // Stats panel (content comes from contract 08) ------------------------------
  const stats = el('div', 'stats', null, document.body);
  const table = el('table', 'stats-table', null, stats);
  el('tbody', null, null, table);

  // Rotate hint (contract 12): visible only via CSS on touch + portrait.
  const rotateHint = el('div', 'rotate-hint', null, document.body);
  el('div', null, 'rh-icon', rotateHint, '⟳');
  el('h2', null, null, rotateHint, 'Rotate your phone');
  el('p', null, null, rotateHint,
    'Skyshard is played in landscape. Turn your device sideways to continue.');

  let statsVisible = false;
  function toggleStats(force) {
    statsVisible = force != null ? force : !statsVisible;
    stats.classList.toggle('show', statsVisible);
  }

  let titleOpen = true;
  btnPlay.addEventListener('click', () => {
    titleOpen = false;
    title.style.display = 'none';
    if (onPlay) onPlay();
  });
  btnStats.addEventListener('click', () => toggleStats());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyB') toggleStats();
    else if (e.code === 'Escape' && statsVisible) toggleStats(false);
  });

  let lastFpsText = '';
  let lastAngle = null;
  let shardAim = false;

  return {
    titleEl: title,
    statsEl: stats,
    get titleOpen() { return titleOpen; },
    get statsOpen() { return statsVisible; },
    // The win screen counts as an open overlay: canvas clicks must not act
    // (and Esc/pointer-lock release must not yank the title back) while it
    // is showing (contract 13, B2).
    get winOpen() { return win.classList.contains('show'); },
    showTitle() { titleOpen = true; title.style.display = ''; },
    hideTitle() { titleOpen = false; title.style.display = 'none'; },
    setFps(v) {
      const text = `${Math.round(v)} fps`;
      if (text !== lastFpsText) { fpsEl.textContent = text; lastFpsText = text; }
    },
    setCounts(collected, socketed) {
      hudShards.textContent = `Shards: ${collected} / 12`;
      hudBeacon.textContent = `Beacon: ${socketed} / 12`;
    },
    setInventory(inv) {
      for (const s of slots) {
        const n = inv[s.id] || 0;
        if (n !== s.lastCount) { s.count.textContent = String(n); s.lastCount = n; }
      }
    },
    setSelected(id) {
      for (const s of slots) s.slot.classList.toggle('selected', s.id === id);
    },
    // The crosshair turns cyan while the player aims at a shard block.
    setShardAim(on) {
      if (on !== shardAim) {
        shardAim = on;
        crosshairEl.classList.toggle('shard', on);
      }
    },
    // angleDeg: clockwise rotation of the arrow (0 = straight ahead).
    // mode: 'shard' or 'beacon'.
    setCompass({ angleDeg, dist, mode }) {
      if (lastAngle == null || Math.abs(lastAngle - angleDeg) > 0.5) {
        arrow.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
        lastAngle = angleDeg;
      }
      compass.classList.toggle('beacon', mode === 'beacon');
      compassLabel.textContent =
        mode === 'beacon' ? `beacon ${Math.round(dist)}m` : `${Math.round(dist)}m`;
    },
    showWin({ timeText, mined, placed }) {
      winStats.textContent = '';
      const line1 = document.createElement('div');
      line1.innerHTML = `Time taken: <b></b>`;
      line1.querySelector('b').textContent = timeText;
      const line2 = document.createElement('div');
      line2.innerHTML = `Blocks mined: <b></b> · placed: <b></b>`;
      const bs = line2.querySelectorAll('b');
      bs[0].textContent = String(mined);
      bs[1].textContent = String(placed);
      winStats.appendChild(line1);
      winStats.appendChild(line2);
      win.classList.add('show');
    },
    toggleStats,
  };
}