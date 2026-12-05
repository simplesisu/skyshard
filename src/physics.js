// physics: player AABB physics against solid voxel cells.
// body: { x, y, z, vx, vy, vz, onGround, gliding } with x/z the horizontal
// centre, y the feet. AABB is PLAYER.w x PLAYER.h x PLAYER.w.
// step(body, dt, isSolidAt) mutates and returns body: gravity (gliding caps
// fall speed at 3 blocks/s), then X, then Y, then Z movement with collision
// snapping to the contact face, zeroing the blocked velocity component, and
// setting onGround on landing. dt is clamped to 0.05.

export const GRAVITY = 28;
export const PLAYER = { w: 0.6, h: 1.8 };

const EPS = 1e-4;
const GLIDE_FALL = 3;

// Move along one axis by delta and resolve solid-cell overlaps. On contact,
// snap the body to the contact face and call onHit(). Returns whether a hit
// happened.
function resolveAxis(body, axis, delta, isSolidAt, onHit) {
  if (!delta) return false;
  const half = PLAYER.w / 2;
  body[axis] += delta;

  const xMin = body.x - half, xMax = body.x + half;
  const yMin = body.y, yMax = body.y + PLAYER.h;
  const zMin = body.z - half, zMax = body.z + half;

  // Cells the AABB overlaps. The epsilon keeps an AABB that merely rests
  // against a face (exact contact) from reporting a phantom overlap.
  let best = null;
  for (let cx = Math.floor(xMin + EPS); cx <= Math.floor(xMax - EPS); cx++) {
    for (let cy = Math.floor(yMin + EPS); cy <= Math.floor(yMax - EPS); cy++) {
      for (let cz = Math.floor(zMin + EPS); cz <= Math.floor(zMax - EPS); cz++) {
        if (!isSolidAt(cx, cy, cz)) continue;
        let cand;
        if (axis === 'x') cand = delta > 0 ? cx - half : cx + 1 + half;
        else if (axis === 'z') cand = delta > 0 ? cz - half : cz + 1 + half;
        else cand = delta > 0 ? cy - PLAYER.h : cy + 1; // head bump / feet land
        if (best === null || (delta > 0 ? cand < best : cand > best)) best = cand;
      }
    }
  }

  if (best === null) return false;
  body[axis] = best;
  onHit();
  return true;
}

export function step(body, dt, isSolidAt) {
  dt = Math.min(dt, 0.05);

  body.vy -= GRAVITY * dt;
  if (body.gliding && body.vy < -GLIDE_FALL) body.vy = -GLIDE_FALL;

  let landed = false;

  resolveAxis(body, 'x', body.vx * dt, isSolidAt, () => { body.vx = 0; });
  resolveAxis(body, 'y', body.vy * dt, isSolidAt, () => {
    if (body.vy < 0) landed = true;
    body.vy = 0;
  });
  resolveAxis(body, 'z', body.vz * dt, isSolidAt, () => { body.vz = 0; });

  // Any frame without a downward landing (airborne, moving up, or resting on
  // nothing) is not grounded.
  body.onGround = landed;
  return body;
}