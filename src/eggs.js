import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { V, k, canvasTex, smoothstep } from './util.js';
import { G, S, input } from './state.js';
import { mk, pose } from './rig.js';
import { signSprite } from './signs.js';
import { placesNear } from './places.js';

/*
 * EGG RESCUE: five eggs are hidden around the world, each under a tall beam of light. Walk or fly close to pick one up
 * (you can carry three), bring them to the nest, and they hatch into baby dragons that follow you. No countdown:
 * the clock counts up, and the quickest time is your best.
 */

/* EGGS: tune the game here (world units, seconds) */
export const EGGS = {
  total: 5,
  carry: 3,                    // eggs you can hold at once
  near: 80, far: 250,          // how far from the nest eggs are hidden
  grab: 7, grabHeight: 14,     // how close (sideways / up and down) counts as picking up
  home: 9, homeHeight: 16,     // how close to the nest counts as delivering
  hatchEvery: 0.9,             // seconds between hatching one egg and the next
  babySize: 0.3,               // baby dragons compared with yours
  // where each baby flies: [how far ahead, how far to the side (+ = right), how high]. Beside and ahead of you, so the
  // close camera can see them
  spots: [[4, -7.5, 2.5], [4, 7.5, 2.5], [10, -10, 4.5], [10, 10, 4.5], [14, -4, 6.5]],
  beamFade: [14, 45],          // a beam is invisible closer than the first distance and full beyond the second (so it never blinds you)
};

let scene = null, hooks = {}, ready = false;
let nest = null, eggs = [], babies = [];
let state = 'off';             // off > play > done
let clock = 0, hatchT = 0, doneT = 0, warned = false;
let beamTex = null, eggGeo = null, beamGeo = null;
const _P = new V(), _t = new V();

/** call once. hooks: { start(), eggs(home, total, carried), time(sec), pick(n), full(), hatch(n), end(sec), arrow(deg, show) } */
export function initEggs(sc, h) {
  scene = sc; hooks = h;
  beamTex = canvasTex(4, 128, c => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,.95)');
    c.fillStyle = g; c.fillRect(0, 0, 4, 128);
  });
  eggGeo = new THREE.SphereGeometry(1.5, 20, 16);
  beamGeo = new THREE.CylinderGeometry(0.8, 0.8, 100, 12, 1, true).translate(0, 50, 0);
  ready = true;
}

// on the white snow added light just turns white, so there the beams are painted in solid colour
const beamMat = color => new THREE.MeshBasicMaterial({ color, map: beamTex, transparent: true, opacity: 0, blending: G.dragon.world === 'frost' ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const beamNear = (x, z) => smoothstep(EGGS.beamFade[0], EGGS.beamFade[1], Math.hypot(x - S.pos.x, z - S.pos.z));

/** a nest of twisted twigs with a golden beam, so it is easy to find your way home */
function buildNest(x, z) {
  const g = new THREE.Group();
  const twig = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 1, emissive: 0x3a2008, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.4 - i * 0.55, 0.55 - i * 0.08, 6, 18), twig);
    ring.rotation.set(Math.PI / 2 + (i - 1) * 0.07, 0, i * 1.7); ring.position.y = 0.45 + i * 0.4; ring.castShadow = true;
    g.add(ring);
  }
  const beam = new THREE.Mesh(beamGeo, beamMat(0xffa820)); g.add(beam); g.userData.beam = beam;
  const sign = signSprite('\u{1F3E0} Nest', '#ffe08a', 11); sign.position.y = 11; g.add(sign);
  g.position.set(x, G.heightAt(x, z), z);
  scene.add(g);
  return g;
}

function buildEgg(x, z, color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(eggGeo, new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: color, emissiveIntensity: 0.55, roughness: 0.35 }));
  body.scale.set(1, 1.35, 1); body.castShadow = true;
  const beam = new THREE.Mesh(beamGeo, beamMat(color));
  g.add(body, beam);
  const y = G.heightAt(x, z) + 2.4;
  g.position.set(x, y, z);
  scene.add(g);
  return { g, body, beam, y, where: 'ground', t: Math.random() * 6 };
}

function remove(o) {
  scene.remove(o);
  o.traverse(c => {
    if (c.isMesh && c.geometry !== eggGeo && c.geometry !== beamGeo) c.geometry.dispose();
    if (c.material) { if (c.isSprite && c.material.map) c.material.map.dispose(); c.material.dispose(); }
  });
}

/** start a round: the nest at `at` (or just ahead of the dragon), eggs scattered in a ring around it */
export function startEggs(at) {
  if (!ready) return;
  hideEggs(false);
  const nx = at ? at.x : S.pos.x + Math.sin(S.heading) * 22, nz = at ? at.z : S.pos.z + Math.cos(S.heading) * 22;
  nest = buildNest(nx, nz);
  const color = G.dragon.breath.colors[1], turn = Math.random() * 6.283;
  for (let i = 0; i < EGGS.total; i++) {
    const a = turn + (i + (Math.random() - 0.5) * 0.6) * 6.283 / EGGS.total;      // spread all round, so no two sit together
    const d = i === 0 ? EGGS.near : EGGS.near + Math.random() * (EGGS.far - EGGS.near);   // one is always fairly close
    let x = nx + Math.sin(a) * d, z = nz + Math.cos(a) * d;
    for (const m of placesNear(G.dragon.world, x, z)) {              // never inside a landmark: slide it just outside
      const dx = x - m.x, dz = z - m.z, md = Math.hypot(dx, dz) || 1;
      if (md < m.r + 4) { x = m.x + dx / md * (m.r + 4); z = m.z + dz / md * (m.r + 4); }
    }
    eggs.push(buildEgg(x, z, color));
  }
  state = 'play'; clock = 0; hatchT = 0; doneT = 0; warned = false;
  hooks.start && hooks.start();
  report();
  hooks.time && hooks.time(0);
}

/** clear the round (keepBabies: the hatched babies go on following you) */
export function hideEggs(keepBabies) {
  if (nest) remove(nest);
  eggs.forEach(e => { if (e.g.parent) remove(e.g); });
  nest = null; eggs = []; state = 'off';
  if (!keepBabies) { babies.forEach(b => { scene.remove(b.root); b.skins.forEach(s => s.skeleton.dispose()); }); babies = []; }
}

const count = where => eggs.filter(e => e.where === where).length;
function report() { hooks.eggs && hooks.eggs(count('home'), EGGS.total, count('carried')); }

/* ---------- baby dragons: small copies of your dragon (they share its model data, so they are cheap to make) ---------- */
function hatchBaby(pos) {
  if (!G.template) return;
  const copy = cloneSkinned(G.template);
  const skins = [], by = {};
  copy.traverse(o => { if (o.isBone) by[o.name] = o; if (o.isSkinnedMesh) { skins.push(o); o.castShadow = false; o.frustumCulled = false; } });
  copy.updateMatrixWorld(true);
  const B = G.dragon.bones;
  const bones = { wr: B.wr.slice(0, 2).map(n => mk(by, n)), wl: B.wl.slice(0, 2).map(n => mk(by, n)), tail: B.tail.map(n => mk(by, n)), head: mk(by, B.head) };
  const root = new THREE.Group();
  root.add(copy);
  root.position.copy(pos);
  root.scale.setScalar(0.01);
  scene.add(root);
  babies.push({ root, skins, bones, age: 0, heading: S.heading, phase: Math.random() * 6 });
}

export function updateBabies(dt) {
  const t = G.t, full = G.model ? G.model.scale.x * EGGS.babySize : 1;
  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  babies.forEach((b, i) => {
    b.age += dt;
    const [ahead, side, high] = EGGS.spots[i % EGGS.spots.length];
    _t.set(S.pos.x + fx * ahead - fz * side, 0, S.pos.z + fz * ahead + fx * side);      // (-fz, fx) is the dragon's right
    _t.y = Math.max(G.heightAt(_t.x, _t.z) + 1.2, G.model.position.y + high) + Math.sin(t * 3 + b.phase) * 0.45;
    const px = b.root.position.x, pz = b.root.position.z;
    if (b.age > 0.6) b.root.position.lerp(_t, k(dt, 2.5 + S.speed * 0.12));                  // keeps up even when you boost
    const mx = b.root.position.x - px, mz = b.root.position.z - pz;
    const want = Math.hypot(mx, mz) > 0.03 ? Math.atan2(mx, mz) : S.heading;
    b.heading += Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading)) * k(dt, 4);
    b.root.rotation.y = b.heading;
    b.root.scale.setScalar(full * Math.min(1, 0.15 + b.age * 1.4));           // pops out of the egg and grows
    // flap, wag and look about
    const W = G.dragon.wing, a = W.offset + 0.55 * Math.sin(t * 11 + b.phase);
    pose(b.bones.wr[0], 0, 0, a); pose(b.bones.wl[0], 0, 0, -a);
    pose(b.bones.wr[1], 0, 0, a * 0.35); pose(b.bones.wl[1], 0, 0, -a * 0.35);
    b.bones.tail.forEach((e, n) => pose(e, 0, 0.12 * Math.sin(t * 4 - n * 0.6 + b.phase)));
    pose(b.bones.head, 0.08 * Math.sin(t * 2 + b.phase), 0.18 * Math.sin(t * 1.3 + b.phase));
  });
}

/* ---------- the round ---------- */
export function updateEggs(dt) {
  if (state === 'off' || !nest) return;
  const t = G.t;
  _P.set(S.pos.x, G.model.position.y + 1.6, S.pos.z);

  if (state === 'play') { clock += dt; hooks.time && hooks.time(clock); }

  let slot = 0;
  for (const e of eggs) {
    if (e.where === 'ground') {
      e.t += dt;
      e.body.position.y = Math.sin(e.t * 2.4) * 0.35; e.body.rotation.y = e.t;
      e.beam.material.opacity = (0.65 + 0.2 * Math.sin(e.t * 3)) * beamNear(e.g.position.x, e.g.position.z);
      const flat = Math.hypot(_P.x - e.g.position.x, _P.z - e.g.position.z);
      if (flat < EGGS.grab && Math.abs(_P.y - e.g.position.y) < EGGS.grabHeight) {
        if (count('carried') < EGGS.carry) { e.where = 'carried'; e.beam.visible = false; hooks.pick && hooks.pick(count('carried')); report(); }
        else if (!warned) { warned = true; hooks.full && hooks.full(); }
      }
    } else if (e.where === 'carried') {
      // carried eggs circle round you, so you can see what you have
      const a = t * 1.8 + slot++ * 6.283 / EGGS.carry;
      _t.set(_P.x + Math.sin(a) * 4.6, _P.y + 2.4 + Math.sin(t * 3 + slot) * 0.3, _P.z + Math.cos(a) * 4.6);
      e.g.position.lerp(_t, k(dt, 14)); e.body.position.y = 0; e.g.scale.setScalar(0.55);
    } else if (e.where === 'nest') {
      // settling in the nest, shaking harder until it hatches
      const spot = e.spot;
      e.g.position.lerp(spot, k(dt, 5)); e.g.scale.setScalar(0.8);
      e.body.rotation.z = Math.sin(t * 28) * 0.18 * Math.min(1, e.wait / EGGS.hatchEvery);
    }
  }

  nest.userData.beam.material.opacity = 0.7 * beamNear(nest.position.x, nest.position.z);

  // arriving home: everything you carry goes into the nest
  const carried = eggs.filter(e => e.where === 'carried');
  const flatHome = Math.hypot(_P.x - nest.position.x, _P.z - nest.position.z);
  if (carried.length && flatHome < EGGS.home && Math.abs(_P.y - nest.position.y) < EGGS.homeHeight) {
    carried.forEach(e => {
      const i = count('nest') + count('home'), a = i * 6.283 / EGGS.total;
      e.where = 'nest'; e.wait = 0;
      e.spot = new V(nest.position.x + Math.sin(a) * 1.9, nest.position.y + 2.2, nest.position.z + Math.cos(a) * 1.9);
    });
    warned = false; report();
  }

  // hatch one at a time
  const waiting = eggs.find(e => e.where === 'nest');
  if (waiting) {
    hatchT += dt; waiting.wait = hatchT;
    if (hatchT >= EGGS.hatchEvery) {
      hatchT = 0; waiting.where = 'home';
      hatchBaby(waiting.g.position);
      remove(waiting.g);
      hooks.hatch && hooks.hatch(count('home')); report();
    }
  }

  // all home: a moment to enjoy the babies, then the score screen
  if (state === 'play' && count('home') === EGGS.total) { state = 'done'; doneT = 0; }
  if (state === 'done') {
    doneT += dt;
    if (doneT > 1.8) { state = 'off'; hooks.arrow && hooks.arrow(0, false); hooks.end && hooks.end(clock); return; }
  }

  // the arrow: to the nearest egg, or home when your claws are full (or nothing is left to find)
  const ground = eggs.filter(e => e.where === 'ground');
  const goHome = count('carried') >= EGGS.carry || (!ground.length && count('carried') > 0);
  let target = goHome ? nest.position : null;
  if (!target && ground.length) target = ground.reduce((best, e) => (e.g.position.distanceToSquared(_P) < best.g.position.distanceToSquared(_P) ? e : best)).g.position;
  if (target && state === 'play') {
    const a = Math.atan2(target.x - _P.x, target.z - _P.z), rel = Math.atan2(Math.sin(a - input.camYaw), Math.cos(a - input.camYaw));
    hooks.arrow && hooks.arrow(-rel * 57.2958, Math.abs(rel) > 0.35);
  } else hooks.arrow && hooks.arrow(0, false);
}

/** for tests in the browser */
export const eggInfo = () => ({
  state, clock, babies: babies.length,
  nest: nest ? nest.position.clone() : null,
  eggs: eggs.map(e => ({ where: e.where, pos: e.g.position.clone() })),
});
