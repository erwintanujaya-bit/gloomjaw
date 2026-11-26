import * as THREE from 'three';
import { clamp, canvasTex } from './util.js';
import { G, S, act } from './state.js';
import { placesNear } from './places.js';
import { part, glue, box, ball, tube, cone, farFog, trash } from './shapes.js';
import { sfxBoom, sfxRush, sfxBoing } from './audio.js';

/*
 * LANDMARKS: big things to fly to. Each kind is a function that builds it and returns
 *   { group, roar(), update(dt) }     roar() starts its show, update() plays it.
 * A new landmark = one more builder in BUILD, and its name in KINDS (places.js).
 */

export const LANDMARK = {
  showAt: 270,           // built when this close...
  dropAt: 330,           // ...and thrown away when this far
  hear: 85,              // a roar this close starts its show
};

const solid = () => farFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
const glow = (color, o = {}) => farFog(new THREE.MeshBasicMaterial({ color, ...o }));
const env = (t, dur, a = 0.3, b = 1) => (t < 0 || t > dur ? 0 : Math.max(0, Math.min(1, t / a, (dur - t) / b)));

/** a puff of bright dots we can throw about (fireworks, spray, snow) */
function sparks(n, size) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const tex = canvasTex(32, 32, c => {
    const r = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = r; c.fillRect(0, 0, 32, 32);
  });
  const mesh = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  mesh.frustumCulled = false; mesh.visible = false;
  const base = new Float32Array(n * 3), _c = new THREE.Color();
  let next = 0;
  return {
    mesh,
    add(x, y, z, vx, vy, vz, color, secs) {
      const i = next; next = (next + 1) % n;
      pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); life[i] = secs;
      _c.set(color); base.set([_c.r, _c.g, _c.b], i * 3); mesh.visible = true;
    },
    update(dt, gravity) {
      if (!mesh.visible) return;
      let any = false;
      for (let i = 0; i < n; i++) {
        if (life[i] <= 0) { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
        any = true; life[i] -= dt; vel[i * 3 + 1] -= gravity * dt;
        for (let k = 0; k < 3; k++) { pos[i * 3 + k] += vel[i * 3 + k] * dt; col[i * 3 + k] = base[i * 3 + k] * clamp(life[i], 0, 1); }
      }
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
      mesh.visible = any;
    },
  };
}

/* ---------------- ice castle: windows light up and fireworks burst ---------------- */
function castle() {
  const group = new THREE.Group(), p = [], win = [];
  const wall = '#cfe6fa', trim = '#9cc4ea', roof = '#2f6fc4';
  p.push(part(box(20, 9, 13), wall, { at: [0, 4.5, 0] }));
  for (let x = -9; x <= 9; x += 3) p.push(part(box(1.6, 1.4, 1), trim, { at: [x, 9.7, 6.2] }), part(box(1.6, 1.4, 1), trim, { at: [x, 9.7, -6.2] }));
  const tower = (x, z, r, h, rh) => {
    p.push(part(tube(r, r * 1.12, h), wall, { at: [x, h / 2, z] }));
    p.push(part(tube(r * 1.25, r * 1.05, 1.2), trim, { at: [x, h, z] }));
    p.push(part(cone(r * 1.45, rh), roof, { at: [x, h + rh / 2 + 0.5, z] }));
    p.push(part(ball(0.45, 6, 5), '#ffe08a', { at: [x, h + rh + 0.8, z] }));
    for (let k = 0; k < 4; k++) {                      // windows all round
      const a = k * Math.PI / 2 + Math.PI / 4;
      for (const wy of [h * 0.5, h * 0.76]) win.push(part(box(0.7, 1.5, 0.3), '#ffffff', { at: [x + Math.sin(a) * r * 1.04, wy, z + Math.cos(a) * r * 1.04], rot: [0, a, 0] }));
    }
  };
  for (const x of [-11, 11]) for (const z of [-7, 7]) tower(x, z, 2.6, 15, 7);
  tower(0, -1, 4.2, 23, 11);
  p.push(part(box(5, 6.4, 0.8), '#1d3a63', { at: [0, 3.2, 6.7] }), part(tube(2.5, 2.5, 0.8, 16), '#1d3a63', { at: [0, 6.4, 6.7], rot: [Math.PI / 2, 0, 0] }));
  for (const x of [-6.5, 6.5]) win.push(part(box(1.4, 2.4, 0.3), '#ffffff', { at: [x, 5.5, 6.65] }));
  group.add(glue(p, solid()));
  const windows = glue(win, glow('#27507f')); windows.castShadow = false; group.add(windows);
  const flags = [[0, 36.4, -1], [-11, 24.2, 7], [11, 24.2, 7]].map(([x, y, z]) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.6).translate(1.7, 0, 0), glow('#ff5a7a', { side: THREE.DoubleSide }));
    f.position.set(x, y, z); group.add(f); return f;
  });
  const fw = sparks(360, 1.6); group.add(fw.mesh);
  const dim = new THREE.Color('#27507f'), lit = new THREE.Color('#ffd45a');
  const COLORS = ['#ff6a8a', '#ffd45a', '#6affc0', '#7ac8ff', '#d68aff'];
  let show = -1, next = 0;
  return {
    group,
    roar() { show = 0; next = 0; },
    update(dt) {
      flags.forEach((f, i) => { f.rotation.y = Math.sin(G.t * 2.4 + i * 2) * 0.45; });
      if (show >= 0) {
        show += dt;
        if (show < 4.5 && show >= next) {            // a new rocket bursts
          next += 0.45;
          const x = (Math.random() - 0.5) * 30, y = 38 + Math.random() * 12, z = (Math.random() - 0.5) * 12, c = COLORS[Math.floor(Math.random() * COLORS.length)];
          for (let i = 0; i < 44; i++) {
            const a = Math.random() * 6.283, e = Math.acos(Math.random() * 2 - 1), v = 7 + Math.random() * 3;
            fw.add(x, y, z, Math.sin(e) * Math.cos(a) * v, Math.cos(e) * v, Math.sin(e) * Math.sin(a) * v, c, 1.4);
          }
          sfxBoom();
        }
        if (show > 7) show = -1;
      }
      windows.material.color.copy(dim).lerp(lit, env(show, 7, 0.5, 2));
      fw.update(dt, 4);
    },
  };
}

/* ---------------- frozen waterfall: it breaks loose, pours, and freezes again ---------------- */
function waterfall() {
  const group = new THREE.Group(), p = [];
  const ice = ['#b8dcf6', '#9ccaec', '#d8eefd', '#7fb4e0'];
  const rock = (x, y, z, sx, sy, sz, i) => p.push(part(new THREE.DodecahedronGeometry(1, 0), ice[i % 4], { at: [x, y, z], size: [sx, sy, sz], rot: [i * 0.7, i * 1.3, i * 0.4] }));
  for (let i = 0; i < 22; i++) {                       // a cliff with a notch in the middle for the water
    const side = i % 2 ? 1 : -1, col = Math.floor(i / 2) % 4, row = Math.floor(i / 8);
    rock(side * (8.4 + col * 2.4), 2.5 + row * 7.5 - col * 1.2, -2 - col * 0.8, 3.6, 5.8 - col * 0.7, 3.4, i);
  }
  for (let i = 0; i < 5; i++) rock((i - 2) * 3.2, 10 + (i % 2) * 2, -6.5, 3.5, 12, 3, i + 3);
  rock(0, 22.5, -3.5, 6.5, 2.2, 4, 2);
  group.add(glue(p, solid()));
  const tex = canvasTex(128, 256, c => {
    c.fillStyle = '#2f8fd8'; c.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 90; i++) {                     // streaks of white water
      const x = Math.random() * 128, y = Math.random() * 256, h = 30 + Math.random() * 90;
      c.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.55})`;
      c.fillRect(x, y, 2 + Math.random() * 5, h); c.fillRect(x, y - 256, 2 + Math.random() * 5, h);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const fallMat = glow('#a8d8ff', { map: tex });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(11, 23, 1, 1), fallMat);
  fall.position.set(0, 11.4, 0.9); fall.rotation.x = -0.1; group.add(fall);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(9.5, 28), glow('#7cc4ee', { transparent: true, opacity: 0.9 }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.25, 5); group.add(pool);
  const spray = sparks(260, 1.5); group.add(spray.mesh);
  const frozen = new THREE.Color('#a8d8ff'), running = new THREE.Color('#ffffff');
  let show = -1;
  return {
    group,
    roar() { show = 0; sfxRush(); },
    update(dt) {
      if (show >= 0) { show += dt; if (show > 7.5) show = -1; }
      const flow = env(show, 7.5, 0.4, 2);
      tex.offset.y += dt * 1.5 * flow;                  // positive offset scrolls the streaks downward
      fallMat.color.copy(frozen).lerp(running, flow);
      fall.position.x = show >= 0 && show < 0.5 ? Math.sin(show * 70) * 0.35 : 0;   // the ice cracks loose
      if (flow > 0.2) for (let i = 0; i < 5; i++) spray.add((Math.random() - 0.5) * 11, 0.6, 2, (Math.random() - 0.5) * 7, 3 + Math.random() * 7, 1 + Math.random() * 6, '#cfeeff', 1);
      spray.update(dt, 12);
    },
  };
}

/* ---------------- giant snowman: waves, hops and flips its hat ---------------- */
function snowman() {
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const p = [], white = '#f2f8ff', coal = '#14121c';
  p.push(part(ball(8, 18, 14), white, { at: [0, 6.6, 0] }), part(ball(5.8, 18, 14), white, { at: [0, 17, 0] }), part(ball(4.2, 18, 14), white, { at: [0, 25.4, 0] }));
  for (const x of [-1.5, 1.5]) p.push(part(ball(0.65, 8, 6), coal, { at: [x, 26.6, 3.75] }));
  p.push(part(cone(0.85, 4.4, 8), '#ff8a1e', { at: [0, 25.2, 6], rot: [Math.PI / 2, 0, 0] }));
  for (let i = -3; i <= 3; i++) p.push(part(ball(0.4, 6, 5), coal, { at: [i * 0.65, 23.5 + i * i * 0.13, 3.65 - Math.abs(i) * 0.18] }));
  for (const y of [14.6, 17.4, 20]) p.push(part(ball(0.7, 8, 6), coal, { at: [0, y, 5.65 - Math.abs(y - 17) * 0.22] }));
  p.push(part(new THREE.TorusGeometry(3.9, 1, 8, 24), '#e0303c', { at: [0, 21.7, 0], rot: [Math.PI / 2, 0, 0] }), part(box(1.9, 6, 0.8), '#e0303c', { at: [2.8, 18.8, 5.1], rot: [-0.15, 0, 0.18] }));
  body.add(glue(p, solid()));
  const hat = new THREE.Group(); hat.position.set(0, 29.2, 0);
  hat.add(glue([part(tube(4.6, 4.6, 0.7, 18), coal), part(tube(2.9, 3.1, 4.6, 18), coal, { at: [0, 2.4, 0] }), part(tube(3.18, 3.18, 1, 18), '#e0303c', { at: [0, 1, 0] })], solid()));
  body.add(hat);
  const arms = [1, -1].map(s => {
    const arm = new THREE.Group(); arm.position.set(5 * s, 18, 0);
    arm.add(glue([part(tube(0.45, 0.6, 9, 6), '#6b4226', { at: [4.5 * s, 0, 0], rot: [0, 0, Math.PI / 2] }),
      part(tube(0.25, 0.35, 3.4, 5), '#6b4226', { at: [8.4 * s, 1.2, 0], rot: [0, 0, -0.75 * s] }),
      part(tube(0.25, 0.35, 3, 5), '#6b4226', { at: [8.6 * s, -0.9, 0.4], rot: [0, 0, -2.2 * s] })], solid()));
    arm.rotation.z = 0.35 * s; body.add(arm); return arm;
  });
  let show = -1;
  return {
    group,
    roar() { show = 0; sfxBoing(); },
    update(dt) {
      if (show >= 0) { show += dt; if (show > 4) show = -1; }
      const on = env(show, 4, 0.25, 0.7);
      body.position.y = show >= 0 && show < 2.4 ? Math.abs(Math.sin(show * Math.PI / 0.8)) * 4.5 : 0;     // three big hops
      body.scale.y = 1 + (show >= 0 && show < 2.4 ? 0.06 * Math.cos(show * Math.PI / 0.4) : 0);
      arms.forEach((a, i) => { const s = i ? -1 : 1; a.rotation.z = s * (0.35 + 0.08 * Math.sin(G.t * 1.3 + i) + on * (0.25 + 0.5 * Math.sin(G.t * 11 + i * 1.5))); });
      const f = clamp((show - 0.3) / 1.4, 0, 1);       // the hat flies up, turns over once and lands
      hat.position.y = 29.2 + (show >= 0 ? Math.sin(f * Math.PI) * 9 : 0);
      hat.rotation.x = show >= 0 ? f * Math.PI * 2 : 0;
    },
  };
}

const BUILD = { castle, waterfall, snowman };

/* ---------------- keeping the nearby ones in the scene ---------------- */
const built = new Map();             // place key -> { place, thing }
let builtWorld = null, wasRoaring = false;

function drop(key) { trash(G.scene, built.get(key).thing.group); built.delete(key); }

export function updateLandmarks(dt) {
  const world = G.dragon ? G.dragon.world : null;
  if (world !== builtWorld) { for (const key of [...built.keys()]) drop(key); builtWorld = world; }
  for (const place of placesNear(world, S.pos.x, S.pos.z, 2)) {
    if (built.has(place.key) || Math.hypot(place.x - S.pos.x, place.z - S.pos.z) > LANDMARK.showAt) continue;
    const thing = BUILD[place.kind]();
    thing.group.position.set(place.x, G.heightAt(place.x, place.z) - 0.3, place.z);
    thing.group.rotation.y = Math.atan2(-place.x, -place.z);      // its front faces back toward the start
    G.scene.add(thing.group);
    built.set(place.key, { place, thing });
  }
  const roaring = act.roar >= 0, started = roaring && !wasRoaring;
  wasRoaring = roaring;
  for (const [key, { place, thing }] of built) {
    const d = Math.hypot(place.x - S.pos.x, place.z - S.pos.z);
    if (d > LANDMARK.dropAt) { drop(key); continue; }
    if (started && d < LANDMARK.hear) thing.roar();
    thing.update(dt);
  }
}

/** for tests in the browser */
export const landmarkInfo = () => [...built.values()].map(({ place }) => ({ kind: place.kind, x: place.x, z: place.z }));
