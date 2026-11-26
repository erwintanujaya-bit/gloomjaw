import * as THREE from 'three';
import { V, canvasTex } from './util.js';
import { G, S } from './state.js';
import { initRings, updateRings, resetRings, beginRace, hideRings } from './rings.js';
import { initEggs, startEggs, updateEggs, hideEggs, updateBabies } from './eggs.js';
import { signSprite } from './signs.js';
import { placesNear } from './places.js';

/*
 * GAMES: which mini game is running, and the entry rings that pick one.
 *   'lobby'  free flying; one ring per game floats ahead of the dragon. Walk or fly through one to choose.
 *   'race'   the 60 second fire ring challenge (rings.js)
 *   'eggs'   Egg Rescue (eggs.js)
 * A new game = one more entry in PORTALS, a start() for it, and its update in updateGames().
 */

export const PORTAL = {
  radius: 8,             // size of an entry ring
  distance: 55,          // how far ahead they appear
  gap: 26,               // sideways space between them
  height: 5.5,           // ring centre above the ground: low enough to walk through
  camera: 17,            // while choosing, the camera stays this far back so spread wings do not hide the rings
};

const PORTALS = [
  { id: 'race', name: 'Ring Race', icon: '\u{1F525}', color: 0xffa21c },
  { id: 'eggs', name: 'Egg Rescue', icon: '\u{1F95A}', color: 0x4dff9a },
  { id: 'monster', name: 'Coming soon', icon: '\u{1F47E}', color: 0x8d8d9c, soon: true },
];

export const games = { mode: 'lobby' };

let hooks = {}, portals = [], visible = false;
const _P = new V(), _d = new V();

/** call once. h = { mode(name), soon(), arrow(deg, show), race: {...rings.js hooks}, eggs: {...eggs.js hooks} } */
export function initGames(scene, h) {
  hooks = h;
  initRings(scene, { ...h.race, arrow: h.arrow });
  initEggs(scene, { ...h.eggs, arrow: h.arrow });
  const core = new THREE.TorusGeometry(PORTAL.radius, 0.8, 8, 40), halo = new THREE.TorusGeometry(PORTAL.radius, 1.8, 6, 40);
  const disc = new THREE.CircleGeometry(PORTAL.radius - 0.6, 32);
  const soft = canvasTex(128, 128, c => {
    const g = c.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.75, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  portals = PORTALS.map(def => {
    const group = new THREE.Group();
    const m = o => new THREE.MeshBasicMaterial({ color: def.color, fog: false, ...o });
    group.add(new THREE.Mesh(core, m({ transparent: !!def.soon, opacity: def.soon ? 0.6 : 1 })));
    group.add(new THREE.Mesh(halo, m({ transparent: true, opacity: def.soon ? 0.08 : 0.2, blending: THREE.AdditiveBlending, depthWrite: false })));
    const face = new THREE.Mesh(disc, m({ map: soft, transparent: true, opacity: def.soon ? 0.25 : 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    group.add(face);
    const sign = signSprite(`${def.icon} ${def.name}`, def.soon ? '#d6d6e2' : '#ffffff', 15);
    sign.position.y = 2.5;                               // inside the ring, where it is on screen
    group.add(sign);
    group.visible = false;
    scene.add(group);
    return { def, group, pos: new V(), n: new V(), prevS: null };
  });
}

/** put the entry rings side by side ahead of the dragon */
function layPortals() {
  // straight ahead if there is room; otherwise turn the row until no ring stands inside a landmark
  const clear = h => portals.every((p, i) => {
    const side = (i - (portals.length - 1) / 2) * PORTAL.gap, x = S.pos.x + Math.sin(h) * PORTAL.distance - Math.cos(h) * side, z = S.pos.z + Math.cos(h) * PORTAL.distance + Math.sin(h) * side;
    return !placesNear(G.dragon.world, x, z).some(m => Math.hypot(m.x - x, m.z - z) < m.r + PORTAL.radius);
  });
  const turn = [0, 0.6, -0.6, 1.2, -1.2, 2.2, -2.2, Math.PI].find(a => clear(S.heading + a)) || 0;
  const fx = Math.sin(S.heading + turn), fz = Math.cos(S.heading + turn);
  portals.forEach((p, i) => {
    const side = (i - (portals.length - 1) / 2) * PORTAL.gap;           // negative = the dragon's left
    const x = S.pos.x + fx * PORTAL.distance - fz * side, z = S.pos.z + fz * PORTAL.distance + fx * side;   // (-fz, fx) is the dragon's right
    p.pos.set(x, G.heightAt(x, z) + PORTAL.height, z);
    p.n.set(fx, 0, fz);
    p.group.position.copy(p.pos); p.group.lookAt(p.pos.x + fx, p.pos.y, p.pos.z + fz);
    p.group.visible = true; p.prevS = null;
  });
  visible = true;
}
function hidePortals() { visible = false; portals.forEach(p => { p.group.visible = false; }); }

function setMode(mode) { games.mode = mode; S.assistAlt = null; S.camBack = mode === 'lobby' ? PORTAL.camera : 0; hooks.mode && hooks.mode(mode); }

/** back to choosing a game (Play, Start over, Quit game, Back to rings). keepBabies: the hatched babies stay with you */
export function resetGames(keepBabies = false) {
  hideRings(); hideEggs(keepBabies); setMode('lobby'); layPortals();
}
/** nothing at all (title screen, changing dragon) */
export function hideGames() { hideRings(); hideEggs(false); hidePortals(); games.mode = 'lobby'; S.assistAlt = null; S.camBack = 0; }

/** Play again on a score screen */
export function playAgain() {
  const mode = games.mode;
  hidePortals();
  if (mode === 'race') { setMode('race'); resetRings(); }              // one ring ahead; the clock starts when you reach it
  else if (mode === 'eggs') { hideEggs(false); setMode('eggs'); startEggs(); }
  else resetGames();
}

function choose(p) {
  if (p.def.soon) { hooks.soon && hooks.soon(); return; }
  hidePortals(); hideEggs(false);
  setMode(p.def.id);
  if (p.def.id === 'race') beginRace(p.pos, p.n);                      // the entry ring counts as the first ring
  else startEggs(p.pos);                                               // the nest appears where you came in
}

export function updateGames(dt) {
  updateBabies(dt);
  if (games.mode === 'race') updateRings(dt);
  else if (games.mode === 'eggs') updateEggs(dt);
  else if (visible) {
    _P.set(S.pos.x, G.model.position.y + 1.6, S.pos.z);
    hooks.arrow && hooks.arrow(0, false);
    for (const p of portals) {
      _d.subVectors(_P, p.pos);
      const s = _d.dot(p.n);
      if (p.prevS !== null && p.prevS * s < 0) {
        _d.addScaledVector(p.n, -s);
        if (_d.length() < PORTAL.radius * 1.05) { choose(p); if (games.mode !== 'lobby') return; }
      }
      p.prevS = s;
      p.group.scale.setScalar(p.def.soon ? 1 : 1 + 0.03 * Math.sin(G.t * 4 + p.pos.x));
    }
    if (portals.every(p => p.pos.distanceTo(_P) > 160)) layPortals();   // wandered off: bring them back in front
  }
}

/** for tests in the browser */
export const portalList = () => portals.map(p => ({ id: p.def.id, pos: p.pos.clone(), n: p.n.clone(), visible: p.group.visible }));
