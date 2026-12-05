// render.js — three.js scene for Skyshard: chunk meshes, gradient sky with
// stars, sun/moon directional lights, hemisphere light, fog matching the
// horizon, an animated cloud sea below the islands, pulsing shard/beacon
// glows, and the day/night cycle (one full day = DAY_SECONDS).
//
// Colour pipeline note: built-in materials and fog work in the renderer's
// linear working space (three converts hex/sRGB colours for them), while the
// custom sky and cloud shaders write their uniform colours straight to the
// framebuffer, so those palettes are kept as plain sRGB-intent numbers.

import { WORLD } from './world.js';
import { meshChunk } from './mesher.js';

export const DAY_SECONDS = 240;   // one full day/night cycle

// --- small math helpers ------------------------------------------------------

function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function smoothstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }
function mix3(A, B, t) { return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]; }
function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

// Time-of-day palette, sRGB-intent values (0..1).
const PAL = {
  noonTop:  [0.24, 0.48, 0.87],
  noonHor:  [0.62, 0.78, 0.96],
  nightTop: [0.010, 0.018, 0.070],
  nightHor: [0.035, 0.055, 0.140],
  duskTop:  [0.30, 0.24, 0.46],
  duskHor:  [0.97, 0.52, 0.20],
};

// --- shaders -----------------------------------------------------------------

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform float uNight;
varying vec3 vDir;
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
void main() {
  float h = clamp(vDir.y, -1.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
  col = mix(col, uHorizon * 0.55, clamp(-h * 2.0, 0.0, 1.0));   // below horizon
  if (uNight > 0.02 && h > 0.02) {                               // stars at night
    vec3 sp = vDir * 260.0;
    vec3 cell = floor(sp);
    float r = hash13(cell);
    if (r > 0.9975) {
      float d = length(fract(sp) - 0.5);
      col += vec3(0.85, 0.88, 1.0) * uNight * smoothstep(0.30, 0.0, d);
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const CLOUD_VERT = `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const CLOUD_FRAG = `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uCam;
varying vec3 vWorld;
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p *= 2.07; a *= 0.5; }
  return v;
}
void main() {
  vec2 wp = vWorld.xz * 0.011 + vec2(uTime * 0.012, uTime * 0.005);
  float f = fbm(wp);
  float alpha = smoothstep(0.40, 0.78, f) * 0.75;
  alpha *= 1.0 - smoothstep(550.0, 1050.0, length(vWorld.xz - uCam.xz));  // fade the edge
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor, alpha);
}`;

// --- factory -----------------------------------------------------------------

export function createScene3D(THREE, world, container) {
  // Renderer + scene + camera ---------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(container.clientWidth || window.innerWidth,
                    container.clientHeight || window.innerHeight);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x9db8d6, 90, 420);
  const camera = new THREE.PerspectiveCamera(
    75,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.1, 3000);
  camera.rotation.order = 'YXZ';
  scene.add(camera);   // so camera-attached objects (glide wings) render

  // Glide wings (contract 10): two thin translucent quads hugging the left
  // and right screen edges, children of the camera so they stick to the
  // view. Positioned every frame by setGlideWings() from the live FOV and
  // aspect; invisible until the glide amount rises above ~0.
  const wingMat = new THREE.MeshBasicMaterial({
    color: 0xcfeef2, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });
  const wingGeo = new THREE.PlaneGeometry(0.11, 1);
  const wings = [];
  for (let i = 0; i < 2; i++) {
    const w = new THREE.Mesh(wingGeo, wingMat);
    w.visible = false;
    w.renderOrder = 6;
    camera.add(w);
    wings.push(w);
  }

  // amount in 0..1: fade the wings in and park them at the screen edges.
  function setGlideWings(amount) {
    const a = clamp01(amount);
    wingMat.opacity = 0.4 * a;
    const show = a > 0.02;
    for (const w of wings) w.visible = show;
    if (!show) return;
    const d = 0.9;                                    // distance in front
    const hh = Math.tan((camera.fov * Math.PI) / 360) * d;   // half-height
    const hw = hh * camera.aspect;                    // half-width
    wings[0].position.set(-(hw - 0.06), 0, -d);
    wings[1].position.set(hw - 0.06, 0, -d);
    const s = hh * 2.4;                               // taller than the view
    wings[0].scale.set(1, s, 1);
    wings[1].scale.set(1, s, 1);
  }

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);

  // Chunk meshes ------------------------------------------------------------
  const chunkMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chunkMeshes = new Map();   // "cx,cy,cz" -> THREE.Mesh

  function buildGeometry(data) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    // Mesher colours are sRGB-intent; convert to the linear working space
    // the Lambert shader expects.
    const cols = new Float32Array(data.colors.length);
    for (let i = 0; i < data.colors.length; i++) cols[i] = srgbToLinear(data.colors[i]);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setIndex(new THREE.BufferAttribute(data.indices, 1));
    return g;
  }

  function syncChunk(key) {
    const [cx, cy, cz] = key.split(',').map(Number);
    const data = meshChunk(world, cx, cy, cz);
    const existing = chunkMeshes.get(key);
    if (data.quads === 0) {
      if (existing) {
        scene.remove(existing);
        existing.geometry.dispose();
        chunkMeshes.delete(key);
      }
      return;
    }
    if (existing) {
      existing.geometry.dispose();
      existing.geometry = buildGeometry(data);
    } else {
      const m = new THREE.Mesh(buildGeometry(data), chunkMat);
      m.frustumCulled = true;
      scene.add(m);
      chunkMeshes.set(key, m);
    }
  }

  function chunkHasBlocks(cx, cy, cz) {
    const c = world.getChunk(cx, cy, cz);
    for (let i = 0; i < c.length; i++) if (c[i]) return true;
    return false;
  }

  // Mesh every non-empty chunk once at boot.
  function meshAllChunks() {
    for (let cx = WORLD.minCX; cx <= WORLD.maxCX; cx++)
      for (let cy = WORLD.minCY; cy <= WORLD.maxCY; cy++)
        for (let cz = WORLD.minCZ; cz <= WORLD.maxCZ; cz++)
          if (chunkHasBlocks(cx, cy, cz)) syncChunk(`${cx},${cy},${cz}`);
  }

  // Rebuild meshes of chunks changed since the last clearDirty().
  function rebuildDirty() {
    const keys = world.dirtyChunks();
    if (keys.length === 0) return;
    for (const key of keys) syncChunk(key);
    world.clearDirty();
  }

  // Sky dome ----------------------------------------------------------------
  const skyUniforms = {
    uTop:     { value: new THREE.Vector3(...PAL.noonTop) },
    uHorizon: { value: new THREE.Vector3(...PAL.noonHor) },
    uNight:   { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }));
  sky.renderOrder = -10;
  scene.add(sky);

  // Lights -------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a3a, 0.6);
  const sun = new THREE.DirectionalLight(0xffeedd, 1.0);
  const moon = new THREE.DirectionalLight(0x9db4ff, 0.0);
  scene.add(hemi, sun, moon);

  // Cloud sea -----------------------------------------------------------------
  const cloudUniforms = {
    uTime:  { value: 0 },
    uColor: { value: new THREE.Vector3(1, 1, 1) },
    uCam:   { value: new THREE.Vector3() },
  };
  const clouds = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }));
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.y = 14;
  clouds.renderOrder = 1;
  scene.add(clouds);

  // Shard + beacon glows (additive sprites, no extra lights) -----------------
  function glowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  const glowTex = glowTexture();
  const glows = [];
  function addGlow(x, y, z, color, baseScale) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z);
    s.scale.setScalar(baseScale);
    s.renderOrder = 2;
    scene.add(s);
    glows.push({ sprite: s, mat, baseScale });
  }
  for (const p of world.shards) addGlow(p.x + 0.5, p.y + 0.9, p.z + 0.5, 0xb07cff, 2.0);
  addGlow(world.beacon.x + 0.5, world.beacon.y + 1.4, world.beacon.z + 0.5, 0xffc94d, 3.5);

  // Beacon beam: a tall additive cylinder shot into the sky once the beacon
  // is lit (contract 07). Hidden until lightBeacon() is called.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd76a, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.95, 700, 16, 1, true), beamMat);
  beam.position.set(world.beacon.x + 0.5, world.beacon.y + 350, world.beacon.z + 0.5);
  beam.renderOrder = 3;
  beam.visible = false;
  scene.add(beam);
  function lightBeacon() { beam.visible = true; }

  // Day/night -----------------------------------------------------------------
  const sunDir = new THREE.Vector3();

  // t in [0,1); 0.5 = noon. Updates sky colours, stars, lights and fog.
  function setDayNight(t) {
    const a = (t - 0.25) * Math.PI * 2;
    sunDir.set(Math.cos(a), Math.sin(a), 0.35).normalize();
    const elev = sunDir.y;
    const daylight = smoothstep(-0.08, 0.25, elev);
    const night = 1 - daylight;
    const duskW = Math.max(0, 1 - Math.abs(elev) / 0.30);   // orange band near the horizon

    sun.position.copy(sunDir).multiplyScalar(400);
    sun.intensity = 2.4 * daylight;
    sun.visible = daylight > 0.01;
    moon.position.copy(sunDir).multiplyScalar(-400);
    moon.intensity = 0.35 * night;
    moon.visible = night > 0.01;
    hemi.intensity = 0.12 + 0.85 * daylight;

    let top = mix3(PAL.nightTop, PAL.noonTop, daylight);
    let hor = mix3(PAL.nightHor, PAL.noonHor, daylight);
    top = mix3(top, PAL.duskTop, duskW * 0.55);
    hor = mix3(hor, PAL.duskHor, duskW * 0.9);

    skyUniforms.uTop.value.set(top[0], top[1], top[2]);
    skyUniforms.uHorizon.value.set(hor[0], hor[1], hor[2]);
    skyUniforms.uNight.value = night;

    // Fog follows the horizon colour (converted to the linear working space).
    scene.fog.color.setRGB(hor[0], hor[1], hor[2], THREE.SRGBColorSpace);

    // Clouds: white by day, dim blue-grey at night.
    const cc = mix3([0.30, 0.36, 0.50], [1, 1, 1], daylight);
    cloudUniforms.uColor.value.set(cc[0], cc[1], cc[2]);
    cloudUniforms.uCam.value.copy(camera.position);
  }

  function updateEffects(elapsed) {
    cloudUniforms.uTime.value = elapsed;
    for (let i = 0; i < glows.length; i++) {
      const g = glows[i];
      const pulse = 0.75 + 0.25 * Math.sin(elapsed * 2.6 + i * 0.7);
      g.sprite.scale.setScalar(g.baseScale * pulse);
      g.mat.opacity = 0.55 + 0.40 * pulse;
    }
    if (beam.visible) {
      beamMat.opacity = 0.42 + 0.14 * Math.sin(elapsed * 3.1);
      beam.rotation.y = elapsed * 0.4;
    }
  }

  function setCamera(body, yaw, pitch, roll = 0) {
    camera.position.set(body.x, body.y + 1.6, body.z);
    camera.rotation.set(pitch, yaw, roll);   // YXZ order: roll is the view axis
  }

  function render() {
    sky.position.copy(camera.position);   // dome follows the camera
    renderer.render(scene, camera);
  }

  return {
    renderer, scene, camera,
    meshAllChunks, rebuildDirty,
    setDayNight, updateEffects, setCamera, setGlideWings, render, lightBeacon,
    get chunkCount() { return chunkMeshes.size; },
  };
}