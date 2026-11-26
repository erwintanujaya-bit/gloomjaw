import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* Helpers for scenery built from simple shapes (landmarks and creatures). Many coloured parts are merged into ONE mesh,
 * so a whole castle or penguin costs the phone a single draw call. */

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** one coloured shape: part(geometry, colour, { at: [x,y,z], rot: [x,y,z], size: [x,y,z] }) */
export function part(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], size = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  _m.compose(_p.set(...at), _q.setFromEuler(_e.set(...rot)), _s.set(...size));
  g.applyMatrix4(_m);
  _c.set(color);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.dispose();
  return g;
}

/** glue coloured parts into one mesh */
export function glue(parts, material) {
  const geo = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
export const ball = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
export const tube = (r1, r2, h, n = 10) => new THREE.CylinderGeometry(r1, r2, h, n);
export const cone = (r, h, n = 10) => new THREE.ConeGeometry(r, h, n);

/** fog starts and ends further away for this material, so a landmark can be spotted from a long way off */
export function farFog(material) {
  material.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>',
      '#ifdef USE_FOG\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear * 2.2, fogFar * 2.0, vFogDepth));\n#endif');
  };
  return material;
}

/** remove a scenery object and free its memory */
export function trash(scene, obj) {
  scene.remove(obj);
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
  });
}
