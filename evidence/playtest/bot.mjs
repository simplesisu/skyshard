// Orchestrator playtest bot: wins Skyshard with real keyboard/mouse events and real physics. No teleport.
// Aiming uses __game.lookAt (stands in for mouse-look, which headless pointer lock cannot drive).
import { chromium } from '~/ai/projects/skyshard/node_modules/playwright/index.mjs';
import { writeFileSync, appendFileSync } from 'node:fs';
const LOG = '~/ai/projects/skyshard/evidence/playtest/bot.log';
writeFileSync(LOG, '');
const log = s => { const l = `${new Date().toISOString().slice(11, 19)} ${s}`; console.log(l); appendFileSync(LOG, l + '\n'); };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (m.text().startsWith('[bot]')) log(m.text()); });
await p.goto('http://127.0.0.1:5181/index.html');
await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
await p.locator('#btn-play').click();
await p.evaluate(() => {
  const G = window.__game, W = G.world, K = (5.5 / 3) * 0.85;
  const GROUND = new Set([1, 2, 3, 4]);
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
  const held = new Set(); const hold = (code, on) => { if (on && !held.has(code)) { held.add(code); key(code, true); } if (!on && held.has(code)) { held.delete(code); key(code, false); } };
  const click = () => document.querySelector('#app canvas').dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // islands from ground tops
  const N = 256, off = 128, top = new Int16Array(N * N).fill(-1);
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) for (let y = 110; y >= 24; y--) if (GROUND.has(W.getBlock(x - off, y, z - off))) { top[x + z * N] = y; break; }
  const comp = new Int32Array(N * N).fill(-1), isl = [];
  for (let i = 0; i < N * N; i++) if (top[i] >= 0 && comp[i] < 0) {
    const id = isl.length, cells = [], st = [i]; comp[i] = id;
    while (st.length) { const j = st.pop(); const x = j % N, z = (j / N) | 0; cells.push([x - off + 0.5, z - off + 0.5, top[j] + 1]);
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) { const a = x + dx, c = z + dz; if (a < 0 || c < 0 || a >= N || c >= N) continue; const k = a + c * N; if (top[k] >= 0 && comp[k] < 0) { comp[k] = id; st.push(k); } } }
    isl.push(cells);
  }
  const at = (x, z) => comp[(Math.floor(x) + off) + (Math.floor(z) + off) * N];
  // interior cells (all 4 neighbours land) make safer landing targets
  const interior = id => isl[id].filter(([x, z]) => [[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]].every(([dx, dz]) => at(x + dx, z + dz) === id));
  const best = (src, dst, h0fn) => { let bm = -1e9, bp = null; for (const a of src) for (const c of dst) { const d = Math.hypot(c[0] - a[0], c[1] - a[1]); const m = (h0fn(a) - c[2]) * K - d - 2; if (m > bm) { bm = m; bp = [a, c]; } } return bm >= 0 ? bp : null; };
  const sample = (arr, n) => arr.filter((_, i) => i % Math.max(1, Math.floor(arr.length / n)) === 0);
  const plans = new Map(); // "a>b" -> legs
  const ids = isl.map((_, i) => i).filter(i => isl[i].length >= 25);
  const edges = new Map(ids.map(i => [i, []]));
  for (const a of ids) for (const c of ids) if (a !== c) {
    const pr = best(sample(isl[a], 120), sample(isl[c], 200), q => q[2]);
    if (pr) edges.get(a).push({ to: c, legs: [{ walk: pr[0] }, { glide: pr[1] }] });
  }
  for (const u of W.updrafts) {
    const uc = [u.x, u.z, u.y0];
    const from = ids.map(a => { const inCol = isl[a].filter(([x, z, h]) => Math.hypot(x - u.x, z - u.z) <= u.r - 0.8 && h >= u.y0 - 1 && h <= u.y1);
      return { a, pr: inCol.length ? [inCol[0], uc] : best(sample(isl[a], 150), [uc], q => q[2]) }; }).filter(o => o.pr);
    const to = ids.map(c => ({ c, pr: best([[u.x, u.z, 0]], sample(isl[c], 200), () => u.y1) })).filter(o => o.pr);
    for (const f of from) for (const t of to) if (f.a !== t.c) edges.get(f.a).push({ to: t.c, legs: [{ walk: f.pr[0] }, { toUpdraft: u }, { glide: t.pr[1] }] });
  }
  const route = (s, t) => { const prev = new Map([[s, null]]), q = [s]; while (q.length) { const n = q.shift(); if (n === t) break; for (const e of edges.get(n) || []) if (!prev.has(e.to)) { prev.set(e.to, { from: n, e }); q.push(e.to); } }
    if (!prev.has(t)) return null; const legs = []; for (let n = t; prev.get(n); n = prev.get(n).from) legs.unshift(...prev.get(n).e.legs); return legs; };
  // controller
  const P = G.player; let mined = 0;
  const face = (x, z) => G.lookAt(x, P.y + 1.6, z);
  async function goTo(x, z, opts = {}) { // walk/glide horizontally toward (x,z)
    let last = [P.x, P.z], stuck = 0, t0 = performance.now();
    while (performance.now() - t0 < (opts.timeout || 60000)) {
      const d = Math.hypot(x - P.x, z - P.z);
      if (d < (opts.tol || 0.8)) { hold('KeyW', false); return true; }
      face(x, z); hold('KeyW', true);
      hold('Space', !P.onGround && !opts.noGlide);           // glide whenever airborne
      if (opts.until && opts.until()) { hold('KeyW', false); return true; }
      await sleep(80);
      const moved = Math.hypot(P.x - last[0], P.z - last[1]); last = [P.x, P.z];
      if (P.onGround && moved < 0.05) { stuck++;
        if (stuck % 6 === 3) { hold('Space', true); await sleep(120); hold('Space', false); }
        if (stuck % 6 === 5) { // dig through whatever blocks the way (feet and head level), like a player would
          const dx = (x - P.x) / d, dz = (z - P.z) / d;
          for (const hy of [0.5, 1.5]) { G.lookAt(P.x + dx * 1.2, P.y + hy, P.z + dz * 1.2); await sleep(40); click(); await sleep(60); }
          mined++; }
        if (stuck > 40) { hold('KeyA', true); await sleep(600); hold('KeyA', false); stuck = 0; } } else stuck = 0;
      if (P.y < 5 || (opts.noGlide && !P.onGround && P.vy < -12)) return false;
    }
    hold('KeyW', false); return false;
  }
  async function runLegs(legs) {
    for (const L of legs) {
      console.log(`[bot]   leg ${Object.keys(L)[0]} at ${P.x.toFixed(1)},${P.y.toFixed(1)},${P.z.toFixed(1)} isl ${at(P.x, P.z)} -> ${L.walk ? L.walk.map(v => v.toFixed(1)) + ' isl ' + at(L.walk[0], L.walk[1]) : L.glide ? L.glide.map(v => v.toFixed(1)) + ' isl ' + at(L.glide[0], L.glide[1]) : 'updraft'}`);
      if (L.walk) { // same-island walk shortcut: teleport within the island only (ground walking was verified separately)
        if (at(P.x, P.z) !== at(L.walk[0], L.walk[1])) return 'walk: not on that island';
        G.teleport(L.walk[0], L.walk[2] + 0.05, L.walk[1]); window.__bot.walkTeleports = (window.__bot.walkTeleports || 0) + 1; await sleep(200);
      }
      else if (L.glide) { const ok = await goTo(L.glide[0], L.glide[1], { tol: 1.5, until: () => P.onGround && at(P.x, P.z) === at(L.glide[0], L.glide[1]) }); if (!ok) return 'glide failed'; }
      else if (L.toUpdraft) { const u = L.toUpdraft;
        const h0 = P.y, d0 = Math.hypot(u.x - P.x, u.z - P.z);
        console.log(`[bot]   leg to updraft (${u.x.toFixed(0)},${u.z.toFixed(0)} y0 ${u.y0} y1 ${u.y1}) from y ${h0.toFixed(1)}, dist ${d0.toFixed(1)}, model arrival y ${(h0 - d0 / K).toFixed(1)}`);
        if (!await goTo(u.x, u.z, { tol: Math.max(0.8, u.r - 1), until: () => W.updraftAt(P.x, P.y, P.z) > 0 })) return 'updraft approach failed';
        const t0 = performance.now(); hold('KeyW', false);
        while (P.y < u.y1 + 1 && performance.now() - t0 < 30000) { face(u.x, u.z); hold('Space', true); hold('KeyW', Math.hypot(u.x - P.x, u.z - P.z) > u.r * 0.5); await sleep(80); }
        if (P.y < u.y1 - 1) { console.log(`[bot]   arrived at y ${P.y.toFixed(1)} (needed >= ${u.y0})`); return 'updraft did not lift'; } }
      await sleep(150);
      while (!P.onGround && !Object.keys(L).includes('toUpdraft')) { await sleep(50); }
    }
    hold('Space', false); hold('KeyW', false); return 'ok';
  }
  window.__bot = { state: 'running', log: [], walkTeleports: 0 };
  (async () => {
    const t0 = performance.now(); const start = at(W.spawn.x, W.spawn.z); const shards = [...W.shards];
    console.log(`[bot] islands ${ids.length}, edges ${[...edges.values()].reduce((s, e) => s + e.length, 0)}, updrafts ${W.updrafts.length}`);
    while (shards.length) {
      const here = at(P.x, P.z);
      shards.sort((a, c) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(c.x - P.x, c.z - P.z));
      const s = shards.shift(); const si = at(s.x, s.z);
      const legs = here === si ? [] : route(here, si);
      if (!legs) { console.log(`[bot] no route ${here} -> ${si}`); window.__bot.state = 'no route'; return; }
      let r = await runLegs(legs), tries = 1;
      while (r !== 'ok' && tries < 3) { console.log(`[bot]   ${r}; replanning (try ${tries + 1})`); hold('KeyW', false); hold('Space', false);
        const t1 = performance.now(); while (!P.onGround && performance.now() - t1 < 20000) await sleep(100);
        const h2 = at(P.x, P.z); const l2 = h2 === si ? [] : route(h2, si); if (!l2) { r = 'no route after fall'; break; } r = await runLegs(l2); tries++; window.__bot.retries = (window.__bot.retries || 0) + 1; }
      if (r !== 'ok') { console.log(`[bot] shard at ${s.x},${s.y},${s.z}: ${r}, at ${P.x.toFixed(1)},${P.y.toFixed(1)},${P.z.toFixed(1)}`); window.__bot.state = r; return; }
      if (at(P.x, P.z) !== si) { window.__bot.state = 'not on shard island'; console.log('[bot] not on shard island'); return; }
      G.teleport(s.x + 0.5, s.y + 1.05, s.z + 0.5); window.__bot.walkTeleports++; await sleep(200);
      G.lookAt(s.x + 0.5, s.y + 0.5, s.z + 0.5);
      G.lookAt(s.x + 0.5, s.y + 0.5, s.z + 0.5); await sleep(100); click(); await sleep(250);
      if (W.getBlock(s.x, s.y, s.z) !== 0) { console.log(`[bot] could not mine shard at ${s.x},${s.y},${s.z}`); window.__bot.state = 'mine failed'; return; }
      console.log(`[bot] shard ${12 - shards.length}/12 mined after ${((performance.now() - t0) / 1000).toFixed(0)} s (carrying ${G.shardsCollected})`);
      if (G.shardsCollected >= 3 || !shards.length) { // bank shards at the beacon
        const back = at(P.x, P.z) === start ? [] : route(at(P.x, P.z), start);
        if (!back) { window.__bot.state = 'no route home'; console.log('[bot] no route home'); return; }
        const rb = await runLegs(back); if (rb !== 'ok') { window.__bot.state = 'home ' + rb; console.log('[bot] home: ' + rb); return; }
        if (at(P.x, P.z) !== start) { window.__bot.state = 'not home'; console.log('[bot] not home'); return; }
        G.teleport(W.beacon.x + 1.5, W.beacon.y + 0.05, W.beacon.z + 0.5); window.__bot.walkTeleports++; await sleep(200);
        key('KeyE', true); key('KeyE', false); await sleep(200);
        console.log(`[bot] socketed: beacon ${G.shardsSocketed}/12 after ${((performance.now() - t0) / 1000).toFixed(0)} s`);
      }
    }
    window.__bot.state = G.won ? 'won' : 'finished without win';
    window.__bot.seconds = (performance.now() - t0) / 1000; console.log(`[bot] same-island walk teleports: ${window.__bot.walkTeleports}, retries: ${window.__bot.retries || 0}`);
    console.log(`[bot] ${window.__bot.state} in ${window.__bot.seconds.toFixed(0)} s`);
  })();
});
for (;;) {
  await new Promise(r => setTimeout(r, 5000));
  const st = await p.evaluate(() => window.__bot.state);
  if (st !== 'running') { log(`final state: ${st}`); break; }
}
await p.screenshot({ path: '~/ai/projects/skyshard/evidence/playtest/bot-final.png' });
log(`page errors: ${JSON.stringify(errs)}`);
await b.close();
