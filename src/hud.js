// hud.js — DOM overlay: title screen, crosshair, FPS readout, and empty
// placeholders for the contract-07 HUD parts (hotbar, shard/beacon counters,
// compass, win screen) and the contract-08 stats panel.

const CSS = `
#title {
  position: fixed; inset: 0; z-index: 10;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 18px; text-align: center;
  background: rgba(8, 10, 22, 0.45);
  pointer-events: none;   /* the canvas underneath stays clickable; buttons opt back in */
}
#title h1 {
  margin: 0; font-size: 64px; letter-spacing: 14px; color: #fff;
  text-shadow: 0 0 28px #7fd4ff, 0 2px 4px #000;
}
#title .tagline { margin: 0; color: #cdd6ea; font-size: 17px; max-width: 520px; }
#title button {
  pointer-events: auto; cursor: pointer;
  font: 600 16px system-ui, sans-serif; color: #eaf2ff;
  background: rgba(30, 42, 70, 0.85); border: 1px solid #6f86b8;
  border-radius: 8px; padding: 10px 26px;
}
#title button:hover { background: rgba(52, 70, 110, 0.95); }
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
#fps {
  position: absolute; top: 8px; left: 10px;
  font: 12px ui-monospace, monospace; color: #cfe0ff; opacity: 0.85;
}
#hotbar {
  position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%);
  display: flex; gap: 6px;
}
#hotbar .slot {
  width: 44px; height: 44px; border-radius: 6px;
  border: 2px solid rgba(255, 255, 255, 0.35); background: rgba(0, 0, 0, 0.35);
}
#hotbar .slot.selected { border-color: #fff; box-shadow: 0 0 8px rgba(255,255,255,0.6); }
#hud-shards, #hud-beacon {
  position: absolute; top: 8px; right: 10px;
  font: 600 14px system-ui, sans-serif; color: #e8e8f0;
  text-shadow: 0 1px 2px #000;
}
#hud-beacon { top: 30px; }
#compass {
  position: absolute; top: 46px; left: 50%; transform: translateX(-50%);
  width: 28px; height: 28px; display: none;
}
#win {
  position: fixed; inset: 0; z-index: 20; display: none;
  align-items: center; justify-content: center;
  background: rgba(6, 8, 18, 0.72); color: #fff; font-size: 40px;
  letter-spacing: 6px;
}
#win.show { display: flex; }
#stats {
  position: fixed; inset: 0; z-index: 30; display: none; overflow: auto;
  background: rgba(6, 8, 18, 0.92); padding: 32px;
}
#stats.show { display: block; }
#stats table { border-collapse: collapse; color: #dfe6f5; font: 13px system-ui, sans-serif; }
#stats th, #stats td { border: 1px solid #3a4664; padding: 4px 10px; text-align: left; }
`;

export function createHUD({ onPlay }) {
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
  const btnPlay = el('button', 'btn-play', null, title, 'Play');
  const btnStats = el('button', 'btn-stats', null, title, 'How this was built');

  // HUD ----------------------------------------------------------------------
  const hud = el('div', 'hud', null, document.body);
  el('div', 'crosshair', null, hud);
  const fpsEl = el('div', 'fps', null, hud, '0 fps');
  const hotbar = el('div', 'hotbar', null, hud);
  for (let i = 0; i < 5; i++) el('div', null, 'slot', hotbar);
  const hudShards = el('div', 'hud-shards', null, hud, 'Shards: 0 / 12');
  const hudBeacon = el('div', 'hud-beacon', null, hud, 'Beacon: 0 / 12');
  el('div', 'compass', null, hud);           // filled by contract 07
  const win = el('div', 'win', null, document.body);
  el('div', null, null, win, 'THE BEACON BURNS');

  // Stats panel (content comes from contract 08) ------------------------------
  const stats = el('div', 'stats', null, document.body);
  const table = el('table', 'stats-table', null, stats);
  el('tbody', null, null, table);

  let statsVisible = false;
  function toggleStats(force) {
    statsVisible = force != null ? force : !statsVisible;
    stats.classList.toggle('show', statsVisible);
  }

  btnPlay.addEventListener('click', () => {
    title.style.display = 'none';
    if (onPlay) onPlay();
  });
  btnStats.addEventListener('click', () => toggleStats());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyB') toggleStats();
  });

  let lastFpsText = '';
  return {
    titleEl: title,
    statsEl: stats,
    setFps(v) {
      const text = `${Math.round(v)} fps`;
      if (text !== lastFpsText) { fpsEl.textContent = text; lastFpsText = text; }
    },
    setCounts(collected, socketed) {
      hudShards.textContent = `Shards: ${collected} / 12`;
      hudBeacon.textContent = `Beacon: ${socketed} / 12`;
    },
    showWin() { win.classList.add('show'); },
    toggleStats,
  };
}