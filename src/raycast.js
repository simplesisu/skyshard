// raycast: Amanatides-Woo voxel traversal.
// raycast(origin, dir, maxDist, isSolidAt) -> null, or
// { x, y, z, nx, ny, nz, dist }: first solid cell, the face normal it was
// entered through, and the distance along the (normalised) ray to that face.
// If the origin cell is solid, that cell is returned with normal 0,0,0 and dist 0.

export function raycast(origin, dir, maxDist, isSolidAt) {
  let dx = dir.x, dy = dir.y, dz = dir.z;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 0)) return null; // zero direction: no ray
  dx /= len; dy /= len; dz /= len;

  const ox = origin.x, oy = origin.y, oz = origin.z;
  let cx = Math.floor(ox), cy = Math.floor(oy), cz = Math.floor(oz);

  // Origin inside a solid cell: immediate hit, no normal, zero distance.
  if (isSolidAt(cx, cy, cz)) {
    return { x: cx, y: cy, z: cz, nx: 0, ny: 0, nz: 0, dist: 0 };
  }

  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;

  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;

  // Distance (along the unit ray) from the origin to the next cell boundary
  // crossed on each axis.
  let tMaxX = dx !== 0 ? (stepX > 0 ? cx + 1 - ox : ox - cx) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (stepY > 0 ? cy + 1 - oy : oy - cy) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (stepZ > 0 ? cz + 1 - oz : oz - cz) * tDeltaZ : Infinity;

  // Face normal of the cell last entered (0,0,0 until the first step).
  let nx = 0, ny = 0, nz = 0;

  for (;;) {
    let t; // crossing time of the face we are about to enter
    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      t = tMaxX;
      if (t > maxDist) return null; // all further crossings are farther out
      cx += stepX;
      nx = -stepX; ny = 0; nz = 0;
      tMaxX += tDeltaX;
    } else if (tMaxY <= tMaxZ) {
      t = tMaxY;
      if (t > maxDist) return null;
      cy += stepY;
      nx = 0; ny = -stepY; nz = 0;
      tMaxY += tDeltaY;
    } else {
      t = tMaxZ;
      if (t > maxDist) return null;
      cz += stepZ;
      nx = 0; ny = 0; nz = -stepZ;
      tMaxZ += tDeltaZ;
    }
    if (isSolidAt(cx, cy, cz)) {
      return { x: cx, y: cy, z: cz, nx, ny, nz, dist: t };
    }
  }
}