import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const v = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
const lathe = (pts) => new THREE.LatheGeometry(v(pts), 40);

const base = (r) => [[0, 0], [r, 0], [r, 0.07], [r * 0.94, 0.13], [r * 0.82, 0.16], [r * 0.84, 0.2], [r * 0.72, 0.26]];

const box = (w, h, d, x, y, z, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  if (ry) g.rotateY(ry);
  return g;
};
const ball = (r, y) => new THREE.SphereGeometry(r, 28, 20).translate(0, y, 0);
const merge = (list) => mergeGeometries(list.map((g) => {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  return n;
}));

function knight() {
  const s = new THREE.Shape();
  s.moveTo(-0.27, 0);
  s.bezierCurveTo(-0.34, 0.3, -0.33, 0.62, -0.14, 0.82);
  s.lineTo(-0.12, 0.99);
  s.lineTo(0.0, 0.86);
  s.bezierCurveTo(0.14, 0.82, 0.24, 0.68, 0.4, 0.55);
  s.bezierCurveTo(0.46, 0.49, 0.42, 0.38, 0.33, 0.37);
  s.bezierCurveTo(0.24, 0.37, 0.18, 0.44, 0.07, 0.43);
  s.bezierCurveTo(0.13, 0.32, 0.27, 0.2, 0.27, 0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.055, bevelThickness: 0.07, bevelSegments: 5, curveSegments: 16 });
  g.translate(0, 0.24, -0.08);
  return merge([lathe([...base(0.36), [0.3, 0.3], [0, 0.3]]), g]);
}

export const GEO = {
  p: merge([lathe([...base(0.3), [0.13, 0.4], [0.1, 0.55], [0.19, 0.6], [0.19, 0.64], [0, 0.66]]), ball(0.17, 0.77)]),
  r: merge([
    lathe([...base(0.35), [0.21, 0.4], [0.19, 0.74], [0.28, 0.82], [0.29, 0.98], [0.2, 0.98], [0.2, 0.92], [0, 0.92]]),
    ...[0, 1, 2, 3, 4, 5].map((i) => box(0.09, 0.13, 0.15, 0.245, 1.03, 0, (i * Math.PI) / 3)),
  ]),
  n: knight(),
  b: merge([lathe([...base(0.34), [0.15, 0.44], [0.11, 0.8], [0.22, 0.86], [0.12, 0.92], [0.19, 1.04], [0.17, 1.17], [0.08, 1.31], [0, 1.36]]), ball(0.055, 1.39)]),
  q: merge([
    lathe([...base(0.38), [0.18, 0.46], [0.13, 0.98], [0.25, 1.05], [0.15, 1.11], [0.2, 1.28], [0.29, 1.45], [0.2, 1.42], [0, 1.46]]),
    ball(0.085, 1.53),
    ...[...Array(8)].map((_, i) => new THREE.SphereGeometry(0.052, 12, 10).translate(0.265, 1.46, 0).rotateY((i * Math.PI) / 4)),
  ]),
  k: merge([
    lathe([...base(0.39), [0.2, 0.48], [0.15, 1.06], [0.27, 1.13], [0.17, 1.19], [0.21, 1.36], [0.27, 1.53], [0.12, 1.6], [0, 1.62]]),
    box(0.09, 0.32, 0.09, 0, 1.74, 0), box(0.25, 0.09, 0.09, 0, 1.76, 0),
  ]),
};

// Standard material that can burn away: noise eats the mesh, the edge glows.
export function pieceMaterial(color, roughness = 0.5) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.25, clearcoatRoughness: 0.45 });
  m.userData.burn = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBurn = m.userData.burn;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal; uniform float uBurn;
        float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
        float n31(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float burnField(){ return n31(vLocal*7.+3.)*.55 + n31(vLocal*19.)*.2 + (1.-vLocal.y/1.9)*.25; }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float bf = burnField(); if (uBurn > 0. && bf < uBurn) discard;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uBurn > 0.) {
          float e = 1. - smoothstep(0., .13, bf - uBurn);
          totalEmissiveRadiance += vec3(5.,.7,.16)*e*e + vec3(.9,.05,.02)*uBurn;
          diffuseColor.rgb *= 1. - .85*smoothstep(0.,.3,uBurn);
        }`);
  };
  return m;
}
