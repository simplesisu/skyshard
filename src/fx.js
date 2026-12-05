// fx.js — visual effects (contract 10): mining particle bursts.
//
// One InstancedMesh pool of small cubes. Each burst spawns 8-14 cubes in
// the mined block's colour with random outward velocities, gravity, and a
// shrink-and-darken fade; every particle expires in well under 1.5 s.
// Dead particles are swap-removed, so the live count stays dense and the
// InstancedMesh renders exactly `count` instances.

export const PARTICLE_MAX = 384;      // pool size; bursts never come close
const GRAVITY = 26;                    // blocks/s^2 on particles
const MIN_LIFE = 0.85, MAX_LIFE = 1.3; // seconds; contract: expire < 1.5 s

export function createParticles(THREE, scene, opts = {}) {
  // density < 1 spawns fewer cubes per burst (mobile performance, contract 12).
  const density = opts.density > 0 ? opts.density : 1;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, PARTICLE_MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;   // instances move; the bounding sphere is stale
  mesh.count = 0;
  mesh.renderOrder = 1;
  scene.add(mesh);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const live = [];              // dense array of live particles

  // Spawn a burst of 8-14 cubes around (x, y, z) in the given hex colour.
  function burst(x, y, z, hexColor) {
    tmpColor.setHex(hexColor);   // sRGB-intent hex -> linear working space
    const n = Math.max(3, Math.round((8 + Math.floor(Math.random() * 7)) * density));   // 8..14 at full density
    for (let i = 0; i < n; i++) {
      if (live.length >= PARTICLE_MAX) break;      // pool full: drop extras
      const a = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 2.2;        // horizontal speed
      live.push({
        x: x + (Math.random() - 0.5) * 0.7,
        y: y + (Math.random() - 0.5) * 0.7,
        z: z + (Math.random() - 0.5) * 0.7,
        vx: Math.cos(a) * sp,
        vy: 2.0 + Math.random() * 2.8,             // upward bias
        vz: Math.sin(a) * sp,
        size: 0.08 + Math.random() * 0.07,
        age: 0,
        life: MIN_LIFE + Math.random() * (MAX_LIFE - MIN_LIFE),
        r: tmpColor.r, g: tmpColor.g, b: tmpColor.b,
      });
    }
    return n;
  }

  // Advance every live particle; returns the live count.
  function update(dt) {
    let w = 0;
    for (let i = 0; i < live.length; i++) {
      const p = live[i];
      p.age += dt;
      if (p.age >= p.life) continue;               // expired: drop it
      p.vy -= GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const f = 1 - p.age / p.life;                // 1 -> 0 over the life
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(Math.max(p.size * f, 1e-4));
      dummy.updateMatrix();
      mesh.setMatrixAt(w, dummy.matrix);
      const b = 0.45 + 0.55 * f;                   // darken as it fades
      tmpColor.setRGB(p.r * b, p.g * b, p.b * b);
      mesh.setColorAt(w, tmpColor);
      live[w++] = p;
    }
    live.length = w;
    mesh.count = w;
    if (w > 0) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return w;
  }

  return {
    mesh,
    burst,
    update,
    get count() { return live.length; },
  };
}