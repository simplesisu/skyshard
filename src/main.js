// main.js — entry point: boots the world, wires renderer/HUD/input, runs the
// game loop, and exposes the window.__game test hook.

import * as THREE from 'three';
import { World } from './world.js';
import { AIR, DIRT, STONE, PLANK, SAND, LEAF, SHARD, BEACON, BLOCKS, isSolid } from './blocks.js';
import { PLAYER, step } from './physics.js';
import { raycast } from './raycast.js';
import { createScene3D, DAY_SECONDS } from './render.js';
import { createHUD } from './hud.js';
import { initStats } from './stats.js';
import { createInput } from './input.js';
import { isTouchDevice, createTouchControls } from './touch.js';
import { createParticles } from './fx.js';
import { createSfx } from './sfx.js';
import { createUpdraftVisuals } from './updrafts.js';

const SEED = 20261205;
const HOTBAR = [DIRT, STONE, PLANK, SAND, LEAF];   // slots 1-5
const EYE = 1.6;
const WALK_SPEED = 5.5;
const JUMP_SPEED = 9;
const REACH = 6;
const PITCH_LIMIT = (89 * Math.PI) / 180;   // +-89 deg clamp
const BASE_FOV = 75;
const GLIDE_FOV = 88;      // FOV eases up while gliding (contract 10)
const ROLL_MAX = 0.035;    // rad of camera roll at full strafe
const TOUCH_LOOK_SENS = 0.005;   // rad per px of look-zone drag (contract 12)

// Touch mode (contract 12): coarse pointer or any touch points. Drives the
// on-screen controls, the tappable hotbar, and the mobile performance caps.
const touchMode = isTouchDevice();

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

// --- feel state (contract 10) -------------------------------------------------
let glideW = 0;                     // eased 0..1 glide amount (FOV, wings)
let roll = 0;                       // eased camera roll from strafe
let strafeInput = 0;                // last raw strafe input (-1..1)
let lastAutoGlide = false;          // our own glide signal from last frame
let jumpHeldNow = false;            // last frame's jump input (Space / button)
let wasInUpdraft = false;           // inside an updraft column last frame (contract 14)

// --- boot ---------------------------------------------------------------------

const view = createScene3D(THREE, world, document.getElementById('app'));
// Mouse actions (mine/place/pointer lock) only happen while playing: never
// while an overlay (#title, #stats, #win) is open (contract 13, B2). The
// predicate is only invoked from event handlers, long after `hud` exists.
const input = createInput(view.renderer.domElement, () => !overlayOpen());
// Mobile performance (contract 12): cap the pixel ratio at 1.5 and pull the
// fog in so fewer blocks are shaded at phone resolution.
if (touchMode) {
  view.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  view.scene.fog.near = 50;
  view.scene.fog.far = 240;
}
const fx = createParticles(THREE, view.scene, { density: touchMode ? 0.5 : 1 });
const sfx = createSfx();
// Updraft visuals (contract 14): one swirling particle column per updraft.
const updraftVis = createUpdraftVisuals(THREE, view.scene, world.updrafts);

// --- hotbar selection ---------------------------------------------------------

function selectSlot(i) {
  const n = HOTBAR.length;
  game.selected = HOTBAR[((i % n) + n) % n];
  hud.setSelected(game.selected);
}

const hud = createHUD({
  hotbar: HOTBAR,
  // In touch mode the Play button just hides the title: pointer lock is a
  // desktop-mouse concept, and tapping the canvas must not request it.
  onPlay: () => { if (!touchMode) input.lockPointer(); sfx.unlock(); },
  onSelect: selectSlot,   // tappable hotbar slots in touch mode (contract 12)
});

// Any first user gesture may start the audio context (the Play button is
// the usual one; this covers clicks and keys that happen before it).
window.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
window.addEventListener('keydown', () => sfx.unlock(), { once: true });

// "How this was built" panel: loads evidence/stats.json at boot so the
// content is ready before the player opens it (contract 08).
initStats(hud.statsEl, () => hud.toggleStats(false));

// Esc returns to the title screen when the pointer is not locked (the browser
// releases the lock on Esc, which fires pointerlockchange below). The stats
// panel swallows its own Escape first, so it never triggers this.
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !overlayOpen()) hud.showTitle();
});

let minedCount = 0, placedCount = 0;

const game = {
  ready: false,
  fps: 0,
  world,
  player: body,
  camera: view.camera,
  inventory: { [PLANK]: 16 },   // the player starts with 16 planks
  selected: DIRT,
  shardsCollected: 0,
  shardsSocketed: 0,
  won: false,
  chunkMeshes: 0,
  touch: touchMode,          // true when the primary input is touch
  get yaw() { return yaw; },     // camera angles (contract 12 test hook)
  get pitch() { return pitch; },

  // Live particle count (mining bursts) and effects played so far.
  get particles() { return fx.count; },
  get sfx() { return sfx.count; },
  // Number of updraft visuals (contract 14): one per updraft.
  get updraftVisuals() { return updraftVis.count; },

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
    // The beacon is the win landmark: mining it would make the game
    // unwinnable, so the pick simply refuses (contract 13, B1).
    if (id === BEACON) return null;
    world.setBlock(hit.x, hit.y, hit.z, AIR);
    fx.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCKS[id].color);
    sfx.play(id === SHARD ? 'shard' : 'mine');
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
    sfx.play('place');
    hud.setInventory(game.inventory);
    return { x: px, y: py, z: pz };
  },

  socket() {
    const b = world.beacon;
    const d = Math.hypot(body.x - (b.x + 0.5), body.y - b.y, body.z - (b.z + 0.5));
    if (d > 4 || game.shardsCollected <= 0) return false;
    game.shardsSocketed += game.shardsCollected;
    game.shardsCollected = 0;
    sfx.play('socket');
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

// True while any overlay covers the game: title, stats panel or win screen.
function overlayOpen() {
  return hud.titleOpen || hud.statsOpen || hud.winOpen;
}

// Click on the canvas requests pointer lock (desktop only, and only while no
// overlay is open); left button mines, right button places (context menu
// suppressed in input.js); E sockets carried shards; 1-5 select hotbar slots;
// Esc goes back to the title when not locked.
view.renderer.domElement.addEventListener('click', () => {
  if (!touchMode && !overlayOpen()) input.lockPointer();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyE') game.socket();
  const m = /^Digit([1-5])$/.exec(e.code);
  if (m) selectSlot(Number(m[1]) - 1);
  if (e.code === 'Escape' && !input.state.locked && !overlayOpen()) hud.showTitle();
});

// --- touch controls (contract 12) -------------------------------------------

// On-screen joystick / look zone / buttons, built only in touch mode. The
// joystick vector joins the WASD inputs in applyMovement below; look deltas
// are consumed per frame; the buttons call the game actions directly.
let touchCtl = null;
if (touchMode) {
  touchCtl = createTouchControls({
    onSelectSlot: selectSlot,
    // Touch look: drag deltas from the look zone (~0.005 rad/px), applied
    // synchronously as the finger moves.
    onLook: (dx, dy) => {
      yaw -= dx * TOUCH_LOOK_SENS;
      pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch - dy * TOUCH_LOOK_SENS));
    },
    onMine: () => game.mine(),
    onPlace: () => game.place(),
    onSocket: () => game.socket(),
  });
}

// --- per-frame ---------------------------------------------------------------

function applyMovement() {
  let f = 0, r = 0;
  if (input.isDown('KeyW')) f += 1;
  if (input.isDown('KeyS')) f -= 1;
  if (input.isDown('KeyD')) r += 1;
  if (input.isDown('KeyA')) r -= 1;
  // The joystick feeds the same movement code as WASD.
  if (touchCtl) { f += touchCtl.state.move.y; r += touchCtl.state.move.x; }
  strafeInput = Math.max(-1, Math.min(1, r));   // drives the slight camera roll while strafing
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  let dx = -sin * f + cos * r;
  let dz = -cos * f - sin * r;
  const len = Math.hypot(dx, dz);
  if (len > 1) { dx /= len; dz /= len; }
  body.vx = dx * WALK_SPEED;
  body.vz = dz * WALK_SPEED;
  // Jump: Space on the keyboard or the jump button. A fast tap queues an
  // edge (consumeJumpEdge) so it survives down+up between two frames.
  jumpHeldNow = input.isDown('Space') || (touchCtl !== null && touchCtl.state.jumpHeld);
  if (body.onGround && (jumpHeldNow || (touchCtl !== null && touchCtl.consumeJumpEdge()))) {
    body.vy = JUMP_SPEED;
    sfx.play('jump');
  }
  // Holding Space (or the jump button) while falling glides (physics caps
  // the fall speed). The glide signal is only written when it changes on our
  // side, so external code (tests) that forces body.gliding directly is not
  // clobbered.
  const autoGlide = !body.onGround && jumpHeldNow && body.vy < 0;
  if (autoGlide || lastAutoGlide) body.gliding = autoGlide;
  lastAutoGlide = autoGlide;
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

  // Touch: light up the socket button while shards are carried near the
  // beacon. (Look itself is applied synchronously in the touch handlers.)
  if (touchCtl) {
    const b = world.beacon;
    const sd = Math.hypot(body.x - (b.x + 0.5), body.y - b.y, body.z - (b.z + 0.5));
    touchCtl.setSocketEnabled(sd <= 4.5 && game.shardsCollected > 0);
  }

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

  // Updraft lift (contract 14): gliding — or holding jump while falling —
  // inside a column gets a steady +8 rise, capped at three blocks above
  // the column top. Entering one plays a soft whoosh, once.
  let liftCol = null;
  if (world.updraftAt(body.x, body.y, body.z) > 0) {
    if (!wasInUpdraft) sfx.play('whoosh');
    wasInUpdraft = true;
    if ((body.gliding || (jumpHeldNow && body.vy < 0)) &&
        (!body.onGround || body.vy <= 0)) {
      for (const u of world.updrafts) {
        const dx = body.x - u.x, dz = body.z - u.z;
        if (dx * dx + dz * dz <= u.r * u.r &&
            body.y >= u.y0 && body.y <= u.y1 + 2) { liftCol = u; break; }
      }
    }
  } else {
    wasInUpdraft = false;
  }
  if (liftCol) body.vy = 8;

  step(body, dt, isSolidAt);
  if (liftCol && body.y > liftCol.y1 + 3) {   // cap the height at y1 + 3
    body.y = liftCol.y1 + 3;
    if (body.vy > 0) body.vy = 0;
  }
  if (body.y < 0) game.teleport(world.spawn.x, world.spawn.y, world.spawn.z);  // fell off

  // Glide wind: filtered noise, volume by speed (contract 10).
  sfx.windLevel(body.gliding
    ? Math.min(1, Math.hypot(body.vx, body.vy, body.vz) / 9)
    : 0);

  // Highlight the block under the crosshair; it pulses softly, and the
  // crosshair turns cyan when the aim is on a shard.
  const target = raycast(eyePos(), viewDir(), REACH, isSolidAt);
  if (target) {
    highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    highlight.visible = true;
    highlight.material.opacity = 0.5 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 4.5));
  } else {
    highlight.visible = false;
  }
  hud.setShardAim(!!target && world.getBlock(target.x, target.y, target.z) === SHARD);

  // Particle bursts advance with gravity and expire.
  fx.update(dt);

  // Compass: point at the nearest shard still in the world; when none are
  // left, point at the beacon instead.
  updateCompass();

  // Day/night clock: one full day = DAY_SECONDS.
  gameTime = (gameTime + dt / DAY_SECONDS) % 1;

  // Rebuild meshes of chunks changed since the last clear.
  view.rebuildDirty();

  // Glide feel: FOV eases 75 -> 88 while gliding and back when not; a
  // slight camera roll leans into strafe; wing quads fade in at the edges.
  glideW += ((body.gliding ? 1 : 0) - glideW) * Math.min(1, dt * 5);
  const fovTarget = BASE_FOV + (GLIDE_FOV - BASE_FOV) * glideW;
  if (Math.abs(view.camera.fov - fovTarget) > 0.005) {
    view.camera.fov = fovTarget;
    view.camera.updateProjectionMatrix();
  }
  const rollTarget = strafeInput * ROLL_MAX;
  roll += (rollTarget - roll) * Math.min(1, dt * 7);
  view.setCamera(body, yaw, pitch, roll);
  view.setGlideWings(glideW);
  view.setDayNight(gameTime);
  updraftVis.update(elapsed);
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
  const fcX = -Math.sin(yaw), fcZ = -Math.cos(yaw);      // camera forward
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);         // camera right
  const tX = dx / len, tZ = dz / len;
  return Math.atan2(tX * rx + tZ * rz, tX * fcX + tZ * fcZ) * 180 / Math.PI;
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

// --- PWA ---------------------------------------------------------------------

// Register the service worker after the page has loaded, so the first
// navigation is never blocked by the install. Skipped silently where
// service workers are unavailable (file://, old browsers, private modes).
if ('serviceWorker' in navigator) {
  const registerSW = () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* PWA unavailable: ignore */ });
  };
  if (document.readyState === 'complete') registerSW();
  else window.addEventListener('load', registerSW);
}