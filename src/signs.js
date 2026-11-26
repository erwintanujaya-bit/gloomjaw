import * as THREE from 'three';
import { canvasTex } from './util.js';

/** a floating name sign that always faces the camera (used over the entry rings and the nest) */
export function signSprite(text, color = '#ffffff', width = 17) {
  const tex = canvasTex(512, 112, c => {
    c.font = '60px "Lilita One", "Arial Rounded MT Bold", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = Math.min(500, c.measureText(text).width + 56);
    c.fillStyle = 'rgba(15,10,24,.78)';
    c.beginPath(); c.roundRect(256 - w / 2, 8, w, 96, 48); c.fill();
    c.fillStyle = color; c.fillText(text, 256, 60, 460);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
  s.renderOrder = 20;                      // always readable, even behind a tree
  s.scale.set(width, width * 112 / 512, 1);
  return s;
}
