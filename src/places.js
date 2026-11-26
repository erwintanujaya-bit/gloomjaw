/*
 * WHERE the landmarks stand. The world is endless, so places come from a repeatable pattern: one landmark in every big
 * square, always at the same spot. This file only does the arithmetic (world.js flattens the ground there, landmarks.js
 * builds them), so it imports nothing.
 */
export const PLACES = {
  cell: 165,             // one landmark in every square this wide (so there is always one in sight)
  jitter: 36,            // how far from the middle of its square it may stand
  radius: 18,            // flat, clear ground around it
  first: { x: -46, z: 108 },     // the one by the start, in view when you press Play
};
/** which worlds have landmarks so far, and in what order they take turns */
export const KINDS = { frost: ['castle', 'waterfall', 'snowman'] };

function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** the landmark in square (cx, cz) of a world, or null */
export function placeOf(world, cx, cz) {
  const kinds = KINDS[world];
  if (!kinds) return null;
  const home = cx === 0 && cz === 0;
  const x = home ? PLACES.first.x : (cx + 0.5) * PLACES.cell + (hash(cx * 31 + 7, cz) - 0.5) * 2 * PLACES.jitter;
  const z = home ? PLACES.first.z : (cz + 0.5) * PLACES.cell + (hash(cx, cz * 17 + 3) - 0.5) * 2 * PLACES.jitter;
  // keep the start meadow empty
  if (!home && Math.hypot(x, z) < 90) return null;
  const kind = kinds[(((cx + 2 * cz) % kinds.length) + kinds.length) % kinds.length];
  return { key: `${cx},${cz}`, x, z, r: PLACES.radius, kind };
}

/** the landmarks in the squares around a point (`reach` squares each way) */
export function placesNear(world, x, z, reach = 1) {
  const cx = Math.floor(x / PLACES.cell), cz = Math.floor(z / PLACES.cell), out = [];
  for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const p = placeOf(world, cx + i, cz + j); if (p) out.push(p); }
  return out;
}
