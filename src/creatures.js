import * as THREE from 'three';
import { k, canvasTex } from './util.js';
import { G, S, act, FIRE_DUR } from './state.js';
import { placesNear } from './places.js';
import { part, glue, box, ball, cone, tube, trash } from './shapes.js';
import { sfxSqueak, sfxPoof } from './audio.js';

/*
 * CREATURES: little animals that live in a world. Where they are comes from a repeatable pattern; only the ones near the
 * dragon exist. They wander, and react in different ways:
 *   come close -> penguins belly-slide away, foxes dash off and look back
 *   roar       -> they jump and spin
 *   breath     -> they puff into sparkles, and come back a little later (nobody gets hurt)
 * A new animal = a builder, an entry in KINDS and its name in LIVES.
 */

export const CRITTER = {
  cell: 46, chance: 0.5,       // a group may live in each square this wide
  showAt: 80, dropAt: 100,     // distance at which they appear / disappear (the fog hides the change)
  scare: 13, scareHeight: 9,   // "come close": sideways and height distance
  hear: 42,                    // a roar this close makes them jump
  breath: 24,                  // reach of the breath
  back: 9,                     // seconds before a puffed creature returns
};

const KINDS = {
  penguin: { group: [2, 4], speed: 1.1, flee: 9, build: penguin },
  fox: { group: [1, 2], speed: 2.2, flee: 14, build: fox },
};
const LIVES = { frost: ['penguin', 'penguin', 'fox'] };     // which animals each world has (penguins twice as common)

const skin = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

function penguin() {
  const black = '#1b2236', white = '#f6f9ff', orange = '#ff9a1e';
  return glue([
    part(ball(0.8), black, { at: [0, 1.15, 0], size: [1, 1.38, 0.92] }),
    part(ball(0.68), white, { at: [0, 1.05, 0.24], size: [0.92, 1.32, 0.85] }),
    part(ball(0.55), black, { at: [0, 2.35, 0.05] }),
    part(ball(0.2, 8, 6), white, { at: [-0.22, 2.45, 0.44] }), part(ball(0.2, 8, 6), white, { at: [0.22, 2.45, 0.44] }),
    part(ball(0.09, 6, 5), '#000000', { at: [-0.22, 2.46, 0.62] }), part(ball(0.09, 6, 5), '#000000', { at: [0.22, 2.46, 0.62] }),
    part(cone(0.2, 0.55, 6), orange, { at: [0, 2.22, 0.74], rot: [Math.PI / 2, 0, 0] }),
    part(box(0.24, 1.15, 0.5), black, { at: [-0.85, 1.25, 0], rot: [0, 0, -0.35] }), part(box(0.24, 1.15, 0.5), black, { at: [0.85, 1.25, 0], rot: [0, 0, 0.35] }),
    part(box(0.45, 0.18, 0.75), orange, { at: [-0.38, 0.1, 0.35] }), part(box(0.45, 0.18, 0.75), orange, { at: [0.38, 0.1, 0.35] }),
  ], skin());
}

function fox() {
  const fur = '#eef4ff', shade = '#a9bcd8', dark = '#26304a';
  const legs = [[-0.42, 0.75], [0.42, 0.75], [-0.42, -0.75], [0.42, -0.75]].map(([x, z]) => part(tube(0.17, 0.13, 0.95, 6), shade, { at: [x, 0.47, z] }));
  return glue([
    ...legs,
    part(ball(0.75), fur, { at: [0, 1.2, 0], size: [0.9, 0.85, 1.65] }),
    part(ball(0.58), fur, { at: [0, 1.85, 1.15] }),
    part(cone(0.28, 0.75, 6), fur, { at: [0, 1.7, 1.78], rot: [Math.PI / 2, 0, 0] }),
    part(ball(0.12, 6, 5), dark, { at: [0, 1.7, 2.16] }),
    part(ball(0.1, 6, 5), dark, { at: [-0.25, 2.02, 1.63] }), part(ball(0.1, 6, 5), dark, { at: [0.25, 2.02, 1.63] }),
    part(cone(0.24, 0.65, 4), shade, { at: [-0.32, 2.5, 1.05], rot: [0, 0, 0.2] }), part(cone(0.24, 0.65, 4), shade, { at: [0.32, 2.5, 1.05], rot: [0, 0, -0.2] }),
    part(ball(0.5), fur, { at: [0, 1.5, -1.65], size: [0.85, 0.85, 1.8], rot: [0.45, 0, 0] }),
    part(ball(0.3), shade, { at: [0, 1.9, -2.35], size: [0.85, 0.85, 1.3], rot: [0.45, 0, 0] }),
  ], skin());
}

/* ---------- repeatable pattern ---------- */
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const rnd = (cx, cz, salt) => hash(cx * 5 + salt * 6151, cz * 3 - salt * 92821);

/** the group living in square (cx, cz), or null */
function groupOf(world, cx, cz) {
  const lives = LIVES[world];
  if (!lives) return null;
  const home = cx === 0 && cz === 0;                          // one group by the start, so you meet them at once
  if (!home && rnd(cx, cz, 1) > CRITTER.chance) return null;
  const x = home ? 14 : (cx + 0.2 + 0.6 * rnd(cx, cz, 2)) * CRITTER.cell, z = home ? 27 : (cz + 0.2 + 0.6 * rnd(cx, cz, 3)) * CRITTER.cell;
  if (placesNear(world, x, z).some(p => Math.hypot(p.x - x, p.z - z) < p.r + 4)) return null;
  const kind = home ? 'penguin' : lives[Math.floor(rnd(cx, cz, 4) * lives.length)];
  const [lo, hi] = KINDS[kind].group;
  return { key: `${cx},${cz}`, x, z, kind, n: home ? 3 : lo + Math.floor(rnd(cx, cz, 5) * (hi - lo + 1)) };
}

/* ---------- the live ones ---------- */
const groups = new Map();            // key -> { x, z, list: [creature] }
let builtWorld = null, wasRoaring = false, sparkle = null, parts = [], quiet = 0;

function spawn(g) {
  const list = [];
  for (let i = 0; i < g.n; i++) {
    const K = KINDS[g.kind], mesh = K.build();
    const x = g.x + Math.sin(i * 2.4) * (1.5 + i), z = g.z + Math.cos(i * 2.4) * (1.5 + i);
    mesh.position.set(x, G.heightAt(x, z), z);
    mesh.rotation.order = 'YXZ';
    G.scene.add(mesh);
    list.push({ kind: g.kind, K, mesh, x, z, home: { x, z }, h: Math.random() * 6.283, state: 'wander', t: 0, wait: Math.random() * 3, phase: Math.random() * 6, speed: 0 });
  }
  groups.set(g.key, { x: g.x, z: g.z, list });
}
function drop(key) { groups.get(key).list.forEach(c => trash(G.scene, c.mesh)); groups.delete(key); }

/* sparkles for the puffs */
const SPARKS = 160;
function makeSparkle() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const tex = canvasTex(32, 32, c => {
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(16, 0); c.quadraticCurveTo(18, 14, 32, 16); c.quadraticCurveTo(18, 18, 16, 32); c.quadraticCurveTo(14, 18, 0, 16); c.quadraticCurveTo(14, 14, 16, 0); c.fill();
  });
  sparkle = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 1.1, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparkle.frustumCulled = false;
  G.scene.add(sparkle);
  parts = Array.from({ length: SPARKS }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color() }));
}
let nextPart = 0;
function burst(x, y, z) {
  for (let i = 0; i < 28; i++) {
    const s = parts[nextPart]; nextPart = (nextPart + 1) % SPARKS;
    s.life = 0.7 + Math.random() * 0.6; s.p.set(x, y + 1.2, z);
    s.v.set((Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8);
    s.c.set(['#ffffff', '#ffe58a', '#9fe8ff', '#ffb0e0'][i % 4]);
  }
}
function updateSparkle(dt) {
  const pos = sparkle.geometry.attributes.position.array, col = sparkle.geometry.attributes.color.array;
  parts.forEach((s, i) => {
    if (s.life > 0) { s.life -= dt; s.v.y -= 6 * dt; s.p.addScaledVector(s.v, dt); }
    const a = Math.max(0, Math.min(1, s.life));
    pos.set([s.p.x, s.p.y, s.p.z], i * 3); col.set([s.c.r * a, s.c.g * a, s.c.b * a], i * 3);
  });
  sparkle.geometry.attributes.position.needsUpdate = true; sparkle.geometry.attributes.color.needsUpdate = true;
}

const set = (c, state) => { c.state = state; c.t = 0; };

function updateOne(c, dt, roared, breathing) {
  const t = G.t, dx = c.x - S.pos.x, dz = c.z - S.pos.z, d = Math.hypot(dx, dz);
  const high = G.model.position.y - c.mesh.position.y;
  c.t += dt;

  if (c.state === 'gone') {                                     // puffed away: come back later, at home
    if (c.t > CRITTER.back && d > CRITTER.scare) { c.x = c.home.x; c.z = c.home.z; c.mesh.visible = true; burst(c.x, G.heightAt(c.x, c.z), c.z); set(c, 'wander'); }
    return;
  }
  // the breath: anything in front of the dragon and not far below
  const ahead = Math.atan2(dx, dz) - S.heading;
  if (breathing && d < CRITTER.breath && high < 10 && Math.abs(Math.atan2(Math.sin(ahead), Math.cos(ahead))) < 0.5) {
    burst(c.x, c.mesh.position.y, c.z); sfxPoof(); c.mesh.visible = false; set(c, 'gone'); return;
  }
  if (roared && d < CRITTER.hear && c.state !== 'jump') { set(c, 'jump'); c.wait = Math.random() * 0.25; }
  else if (c.state !== 'jump' && c.state !== 'flee' && d < CRITTER.scare && high < CRITTER.scareHeight) {
    set(c, 'flee');
    if (quiet <= 0) { sfxSqueak(c.kind === 'fox' ? 0.75 : 1); quiet = 0.5; }
  }

  let lift = 0, tilt = 0, roll = 0, spin = 0, want = c.h, speed = 0;
  if (c.state === 'wander') {
    c.wait -= dt;
    if (c.wait < -2.5) { c.wait = 1 + Math.random() * 3; c.aim = Math.random() * 6.283; }
    if (c.wait < 0) {                                           // a short stroll, never far from home
      speed = c.K.speed;
      const away = Math.hypot(c.x - c.home.x, c.z - c.home.z);
      want = away > 9 ? Math.atan2(c.home.x - c.x, c.home.z - c.z) : c.aim ?? c.h;
    }
    if (c.kind === 'penguin') roll = speed ? Math.sin(t * 9 + c.phase) * 0.22 : Math.sin(t * 1.5 + c.phase) * 0.03;   // waddle
    else lift = speed ? Math.abs(Math.sin(t * 9 + c.phase)) * 0.35 : 0;                                              // trot
  } else if (c.state === 'flee') {
    want = Math.atan2(dx, dz);
    const run = c.kind === 'fox' ? 1.5 : 2.2;
    if (c.t < run) {
      speed = c.K.flee * (1 - 0.45 * c.t / run);
      if (c.kind === 'penguin') { tilt = 1.45 * Math.min(1, c.t * 5); lift = 0.1; }      // flop on its belly and slide
      else lift = Math.abs(Math.sin(c.t * 13)) * 0.9;                                    // bounding leaps
    } else if (c.kind === 'fox' && c.t < run + 1.8) want = Math.atan2(-dx, -dz);        // stops and looks back at you
    else set(c, 'wander');
    if (c.state === 'wander') { c.home.x = c.x; c.home.z = c.z; c.wait = 1.5; }
  } else if (c.state === 'jump') {
    const u = (c.t - c.wait) / (c.kind === 'fox' ? 1.1 : 0.9);
    if (u > 0 && u < 1) { lift = Math.sin(u * Math.PI) * (c.kind === 'fox' ? 4.5 : 3); spin = u * Math.PI * 2; }
    want = Math.atan2(-dx, -dz);
    if (u >= 1) { set(c, 'wander'); c.wait = 1; }
  }

  const turn = Math.atan2(Math.sin(want - c.h), Math.cos(want - c.h));
  c.h += turn * k(dt, c.state === 'wander' ? 2 : 8);
  c.x += Math.sin(c.h) * speed * dt; c.z += Math.cos(c.h) * speed * dt;
  c.mesh.position.set(c.x, G.heightAt(c.x, c.z) + lift, c.z);
  c.mesh.rotation.set(tilt, c.h + spin, roll);
}

export function updateCreatures(dt) {
  const world = G.dragon ? G.dragon.world : null;
  if (!sparkle) makeSparkle();
  if (world !== builtWorld) { for (const key of [...groups.keys()]) drop(key); builtWorld = world; }
  const cx = Math.floor(S.pos.x / CRITTER.cell), cz = Math.floor(S.pos.z / CRITTER.cell), reach = Math.ceil(CRITTER.showAt / CRITTER.cell);
  if (LIVES[world]) for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
    if (groups.has(`${cx + i},${cz + j}`)) continue;
    const g = groupOf(world, cx + i, cz + j);
    if (g && Math.hypot(g.x - S.pos.x, g.z - S.pos.z) < CRITTER.showAt) spawn(g);
  }
  const roaring = act.roar >= 0, roared = roaring && !wasRoaring;
  wasRoaring = roaring;
  if (roared) sfxSqueak(1.3);
  const breathing = act.fire > 0.35 && act.fire < FIRE_DUR - 0.4;
  quiet -= dt;
  for (const [key, g] of groups) {
    if (Math.hypot(g.x - S.pos.x, g.z - S.pos.z) > CRITTER.dropAt) { drop(key); continue; }
    g.list.forEach(c => updateOne(c, dt, roared, breathing));
  }
  updateSparkle(dt);
}

/** for tests in the browser */
export const creatureInfo = () => [...groups.values()].flatMap(g => g.list.map(c => ({ kind: c.kind, state: c.state, x: c.x, z: c.z, y: c.mesh.position.y })));
