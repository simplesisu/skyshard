// main.js — entry point: boots the world, wires renderer/HUD/input, runs the
// game loop, and exposes the window.__game test hook.

import * as THREE from 'three';
import { World } from './world.js';
import { AIR, DIRT, STONE, PLANK, SAND, LEAF, SHARD, isSolid } from './blocks.js';
import { PLAYER, step } from './physics.js';
import { raycast } from './raycast.js';
import { createScene3D, DAY_SECONDS } from './render.js';
import { createHUD } from './hud.js';
import { initStats } from './stats.js';
import { createInput } from './input.js';

const SEED = 20261205;
const HOTBAR = [DIRT, STONE, PLANK, SAND, LEAF];   // slots 1-5
const EYE = 1.6;
const WALK_SPEED = 5.5;
const JUMP_SPEED = 9;
const REACH = 6;
const PITCH_LIMIT = (89 * Math.PI) / 180;   // +-89 deg clamp

// --- world + player ---------------------------------------------------------

const world = new World(SEED);
const body = {
  x: world.spawn.x, y: world.spawn.y, z: world.spawn.z,
  vx: 0, vy: 0, vz: 0, onGround: false, gliding: false,
};
const isSolidAt = (x, y, z) => isSolid(world.getBlock(x, y, z));

let yaw = 0, pitch = 0;
let gameTime = 0.3;                 // 0..1, starts in the morning
let elapsed = 0;

// --- boot ---------------------------------------------------------------------

const view = createScene3D(THREE, world, document.getElementById('app'));
const input = createInput(view.renderer.domElement);

// --- hotbar selection ---------------------------------------------------------

function selectSlot(i) {
  const n = HOTBAR.length;
  game.selected = HOTBAR[((i % n) + n) % n];
  hud.setSelected(game.selected);
}

const hud = createHUD({
  hotbar: HOTBAR,
  onPlay: () => input.lockPointer(),
});

// "How this was built" panel: loads evidence/stats.json at boot so the
// content is ready before the player opens it (contract 08).
initStats(hud.statsEl, () => hud.toggleStats(false));

// Esc returns to the title screen when the pointer is not locked (the browser
// releases the lock on Esc, which fires pointerlockchange below). The stats
// panel swallows its own Escape first, so it never triggers this.
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !hud.titleOpen && !hud.statsOpen) hud.showTitle();
});

let minedCount = 0, placedCount = 0;

const game = {
  ready: false,
  fps: 0,
  world,
  player: body,
  inventory: { [PLANK]: 16 },   // the player starts with 16 planks
  selected: DIRT,
  shardsCollected: 0,
  shardsSocketed: 0,
  won: false,
  chunkMeshes: 0,

  teleport(x, y, z) {
    body.x = x; body.y = y; body.z = z;
    body.vx = 0; body.vy = 0; body.vz = 0;
  },

  lookAt(x, y, z) {
    const dx = x - body.x, dy = y - (body.y + EYE), dz = z - body.z;
    yaw = Math.atan2(-dx, -dz);
    pitch = Math.atan2(dy, Math.hypot(dx, dz));
    pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
  },

  mine() {
    const hit = raycast(eyePos(), viewDir(), REACH, isSolidAt);
    if (!hit) return null;
    const id = world.getBlock(hit.x, hit.y, hit.z);
    world.setBlock(hit.x, hit.y, hit.z, AIR);
    if (id === SHARD) game.shardsCollected++;
    else game.inventory[id] = (game.inventory[id] || 0) + 1;
    minedCount++;
    hud.setCounts(game.shardsCollected, game.shardsSocketed);
    hud.setInventory(game.inventory);
    return hit;
  },

  place() {
    const id = game.selected;
    if (!id || !(game.inventory[id] > 0)) return null;
    const hit = raycast(eyePos(), viewDir(), REACH, isSolidAt);
    if (!hit) return null;
    const px = hit.x + hit.nx, py = hit.y + hit.ny, pz = hit.z + hit.nz;
    if (world.getBlock(px, py, pz) !== AIR) return null;
    // Refuse if the new block would overlap the player AABB.
    const half = PLAYER.w / 2;
    if (px + 1 > body.x - half && px < body.x + half &&
        py + 1 > body.y && py < body.y + PLAYER.h &&
        pz + 1 > body.z - half && pz < body.z + half) return null;
    world.setBlock(px, py, pz, id);
    game.inventory[id]--;
    placedCount++;
    hud.setInventory(game.inventory);
    return { x: px, y: py, z: pz };
  },

  socket() {
    const b = world.beacon;
    const d = Math.hypot(body.x - (b.x + 0.5), body.y - b.y, body.z - (b.z + 0.5));
    if (d > 4 || game.shardsCollected <= 0) return false;
    game.shardsSocketed += game.shardsCollected;
    game.shardsCollected = 0;
    hud.setCounts(game.shardsCollected, game.shardsSocketed);
    if (game.shardsSocketed >= 12 && !game.won) {
      game.won = true;
      view.lightBeacon();
      const mins = Math.floor(elapsed / 60);
      const secs = Math.floor(elapsed % 60);
      hud.showWin({
        timeText: `${mins}:${String(secs).padStart(2, '0')}`,
        mined: minedCount,
        placed: placedCount,
      });
    }
    return true;
  },

  setTime(t) {
    gameTime = ((t % 1) + 1) % 1;
    view.setDayNight(gameTime);
  },
};
window.__game = game;
hud.setInventory(game.inventory);
hud.setSelected(game.selected);

function eyePos() { return { x: body.x, y: body.y + EYE, z: body.z }; }
function viewDir() {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  return { x: -Math.sin(yaw) * cp, y: sp, z: -Math.cos(yaw) * cp };
}

// Mesh every non-empty chunk once; this is the slow part of boot.
view.meshAllChunks();
game.chunkMeshes = view.chunkCount;
view.setDayNight(gameTime);
game.ready = true;

// Targeted-block highlight: a thin wireframe box drawn around the cell under
// the crosshair.
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x101418, transparent: true, opacity: 0.85 })
);
highlight.visible = false;
view.scene.add(highlight);

// Click on the canvas requests pointer lock; left button mines, right button
// places (context menu suppressed in input.js); E sockets carried shards;
// 1-5 select hotbar slots; Esc goes back to the title when not locked.
view.renderer.domElement.addEventListener('click', () => input.lockPointer());
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyE') game.socket();
  const m = /^Digit([1-5])$/.exec(e.code);
  if (m) selectSlot(Number(m[1]) - 1);
  if (e.code === 'Escape' && !input.state.locked && !hud.titleOpen && !hud.statsOpen) hud.showTitle();
});

// --- per-frame ---------------------------------------------------------------

function applyMovement() {
  let f = 0, r = 0;
  if (input.isDown('KeyW')) f += 1;
  if (input.isDown('KeyS')) f -= 1;
  if (input.isDown('KeyD')) r += 1;
  if (input.isDown('KeyA')) r -= 1;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  let dx = -sin * f + cos * r;
  let dz = -cos * f - sin * r;
  const len = Math.hypot(dx, dz);
  if (len > 1) { dx /= len; dz /= len; }
  body.vx = dx * WALK_SPEED;
  body.vz = dz * WALK_SPEED;
  if (input.isDown('Space') && body.onGround) body.vy = JUMP_SPEED;
  // Holding Space while falling glides (physics caps the fall speed).
  body.gliding = !body.onGround && input.isDown('Space') && body.vy < 0;
}

let last = performance.now();
let hudClock = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (!(dt > 0)) dt = 1e-4;
  dt = Math.min(dt, 0.1);
  elapsed += dt;

  // Smoothed FPS.
  const inst = 1 / Math.max(dt, 1e-4);
  game.fps = game.fps > 0 ? game.fps + (inst - game.fps) * 0.08 : inst;
  hudClock += dt;
  if (hudClock >= 0.25) { hudClock = 0; hud.setFps(game.fps); }

  // Mouse look (pointer lock delivers movement deltas).
  const m = input.consumeMouse();   // deltas only accumulate while locked
  yaw -= m.dx * 0.0022;
  pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch - m.dy * 0.0022));

  // Mouse wheel cycles the hotbar.
  const wheel = input.consumeWheel();
  if (wheel !== 0) {
    selectSlot(HOTBAR.indexOf(game.selected) + (wheel > 0 ? 1 : -1));
  }

  // Mouse buttons: left mines, right places.
  for (const btn of input.consumeClicks()) {
    if (btn === 0) game.mine();
    else if (btn === 2) game.place();
  }

  // Movement + physics.
  applyMovement();
  step(body, dt, isSolidAt);
  if (body.y < 0) game.teleport(world.spawn.x, world.spawn.y, world.spawn.z);  // fell off

  // Highlight the block under the crosshair.
  const target = raycast(eyePos(), viewDir(), REACH, isSolidAt);
  if (target) {
    highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    highlight.visible = true;
  } else {
    highlight.visible = false;
  }

  // Compass: point at the nearest shard still in the world; when none are
  // left, point at the beacon instead.
  updateCompass();

  // Day/night clock: one full day = DAY_SECONDS.
  gameTime = (gameTime + dt / DAY_SECONDS) % 1;

  // Rebuild meshes of chunks changed since the last clear.
  view.rebuildDirty();

  view.setCamera(body, yaw, pitch);
  view.setDayNight(gameTime);
  view.updateEffects(elapsed);
  view.render();
}
requestAnimationFrame(frame);

// --- compass -----------------------------------------------------------------

// Signed angle (degrees, clockwise = right) from the camera's forward
// direction to the target, in the XZ plane.
function bearingDeg(tx, tz) {
  const dx = tx - body.x, dz = tz - body.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return 0;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);        // camera forward
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);         // camera right
  const tX = dx / len, tZ = dz / len;
  return Math.atan2(tX * rx + tZ * rz, tX * fx + tZ * fz) * 180 / Math.PI;
}

function updateCompass() {
  let best = null, bestD = Infinity;
  for (const p of world.shards) {
    if (world.getBlock(p.x, p.y, p.z) !== SHARD) continue;   // already mined
    const d = Math.hypot(p.x + 0.5 - body.x, p.z + 0.5 - body.z);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) {
    hud.setCompass({
      angleDeg: bearingDeg(best.x + 0.5, best.z + 0.5),
      dist: Math.hypot(bestD, best.y + 0.5 - (body.y + EYE)),
      mode: 'shard',
    });
  } else {
    const b = world.beacon;
    const dx = b.x + 0.5 - body.x, dz = b.z + 0.5 - body.z;
    hud.setCompass({
      angleDeg: bearingDeg(b.x + 0.5, b.z + 0.5),
      dist: Math.hypot(dx, dz, b.y + 1 - (body.y + EYE)),
      mode: 'beacon',
    });
  }
}