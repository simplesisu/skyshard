// updrafts.js — contract 14 visuals: one tall, translucent, swirling column
// of rising cyan-white particles per updraft, plus a faint additive shell so
// the column reads from far away. All animation lives in the vertex shader
// (a single uTime uniform per frame); each column is one InstancedMesh, so
// __game.updraftVisuals counts exactly one visual per updraft.

const PER = 22;                 // particles per column

const VERT = `
attribute vec4 aData;           // x: y0, y: span, z: radius, w: seed
uniform float uTime;
varying vec2 vUv;
varying float vFade;
varying float vMix;
void main() {
  vUv = uv;
  float seed = aData.w;
  float speed = 0.05 + 0.05 * fract(seed * 7.31);
  float t = fract(uTime * speed + seed);          // 0..1 lifecycle
  float y = aData.x + t * aData.y;                // rise from y0 up the span
  float ang = seed * 43.7 + t * 5.5;              // swirl as it rises
  float rad = aData.z * (0.25 + 0.75 * fract(seed * 13.77)) * (1.0 - 0.3 * t);
  vec3 c = vec3(cos(ang) * rad, y, sin(ang) * rad);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(c, 1.0);
  // Grow with distance so the column stays visible from far away.
  float sz = (0.7 + 0.9 * (1.0 - t)) * clamp(-mv.z * 0.10, 1.0, 14.0);
  mv.xy += position.xy * sz;                      // billboard in view space
  vFade = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.7, 1.0, t));
  vMix = fract(seed * 5.77);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
varying vec2 vUv;
varying float vFade;
varying float vMix;
void main() {
  float d = length(vUv - 0.5);
  float a = smoothstep(0.5, 0.05, d) * vFade * 0.95;
  if (a < 0.01) discard;
  vec3 col = mix(vec3(0.45, 0.78, 1.0), vec3(0.95, 1.0, 1.0), vMix * 0.8);
  gl_FragColor = vec4(col, a);
}`;

const frac = (v) => v - Math.floor(v);

export function createUpdraftVisuals(THREE, scene, updrafts) {
  // One shared material: the whole field animates from a single uniform.
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  // Faint shell: a barely-there additive tube marking the column at distance.
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0x8fd8ff, transparent: true, opacity: 0.12,
    blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });

  const identity = new THREE.Matrix4();
  const meshes = [];
  for (const u of updrafts) {
    // Per-instance column data (shared geometry would not work: the data is
    // per column), plus a deterministic seed per particle.
    const geo = new THREE.PlaneGeometry(1, 1);
    const data = new Float32Array(PER * 4);
    for (let i = 0; i < PER; i++) {
      const seed = frac(Math.sin(u.x * 12.9898 + u.z * 78.233 + i * 37.719) * 43758.5453);
      data[i * 4 + 0] = u.y0;
      data[i * 4 + 1] = u.y1 - u.y0;
      data[i * 4 + 2] = u.r;
      data[i * 4 + 3] = seed;
    }
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
    const inst = new THREE.InstancedMesh(geo, mat, PER);
    for (let i = 0; i < PER; i++) inst.setMatrixAt(i, identity);   // instanceMatrix defaults to zero
    inst.instanceMatrix.needsUpdate = true;
    inst.position.set(u.x, 0, u.z);       // column axis at (x, z); y is absolute
    inst.frustumCulled = false;            // particles are placed in the shader
    inst.renderOrder = 4;
    scene.add(inst);
    meshes.push(inst);

    // The shell: open cylinder from y0 to y1, slightly flaring downwards.
    const span = u.y1 - u.y0;
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(u.r * 0.8, u.r * 1.05, span, 12, 1, true),
      shellMat);
    shell.position.set(u.x, u.y0 + span / 2, u.z);
    shell.renderOrder = 4;
    scene.add(shell);
  }

  function update(elapsed) {
    mat.uniforms.uTime.value = elapsed;
  }

  return {
    update,
    get count() { return meshes.length; },   // one visual per updraft
  };
}