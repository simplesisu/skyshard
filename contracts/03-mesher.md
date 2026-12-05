# Contract 03: greedy mesher with ambient occlusion

Read `SPEC.md` section `src/mesher.js` and `tests/unit/03-mesher.test.js`.

Do this, in this order:
1. Create `src/mesher.js` exporting `meshChunk(world, cx, cy, cz)`. It may only call `world.getBlock(x, y, z)`
   (the tests pass a stub with just that method). Cache the chunk plus a 1-block border into a local
   (CHUNK+2)^3 Uint8Array first, so neighbour lookups are fast.
2. For each of the 6 face directions, sweep the slices. A face exists where the block is solid and the neighbour in
   that direction is AIR. Build a 2D mask per slice holding (blockId, ao0..ao3); merge rectangles greedily only when
   the whole mask entry is equal (same id AND same 4 AO values).
3. AO per vertex: classic 3-neighbour rule (side1, side2, corner) -> level 0..3 -> factor [0.5, 0.7, 0.85, 1.0].
   Flip the quad diagonal when ao0+ao2 < ao1+ao3 to avoid the anisotropy artefact.
4. Output world-space positions, the face normal per vertex, colour = block colour (0..1 RGB) * AO, indices
   (two triangles, counter-clockwise seen from outside), and `quads`. Return typed arrays.
5. `./verify.sh 03` until `GATE PASS (03)`; earlier gates still pass. Commit `03: greedy mesher with AO`. Report.
