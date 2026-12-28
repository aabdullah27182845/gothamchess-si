import * as THREE from 'three';

// An original cartoon chess streamer built from deformed spheres.
// Same mesh for both moods; `evil` 0..1 drives eyes, brows, mouth and light.
const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

const SCALE = new THREE.Vector3(0.98, 1.42, 1.04);
const bump = (v, c, w, soft = 0.03) => 1 - ss(Math.abs(v - c), w, w + soft);

const headR = (d) => {
  const down = Math.max(0, -d.y);
  let r = 1 - 0.17 * ss(down, 0.25, 0.95) * Math.min(1, Math.abs(d.x) * 1.7); // narrow jaw
  r *= 1 + 0.05 * ss(down, 0.55, 0.95) * Math.max(0, d.z);                      // chin
  r *= 1 - 0.035 * bump(d.y, 0.1, 0.1, 0.16) * Math.max(0, d.z);                // eye line
  return r;
};
const surf = (x, y) => {
  const d = new THREE.Vector3(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
  return d.clone().multiplyScalar(headR(d)).multiply(SCALE);
};

function shell(radius, seg = 128, alpha) {
  const g = new THREE.SphereGeometry(1, seg, seg);
  const p = g.attributes.position, d = new THREE.Vector3();
  const col = alpha && new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    if (alpha) col.set([1, 1, 1, alpha(d)], i * 4);
    d.multiplyScalar(radius(d.clone())).multiply(SCALE);
    p.setXYZ(i, d.x, d.y, d.z);
  }
  if (alpha) g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.computeVertexNormals();
  return g;
}

const SKIN = [new THREE.Color('#eab793'), new THREE.Color('#d9b9ad')];

export function makeVillain() {
  const root = new THREE.Group();
  const head = new THREE.Group();
  root.add(head);

  const skin = new THREE.MeshStandardMaterial({ color: SKIN[0].clone(), roughness: 0.6 });
  const hairM = new THREE.MeshStandardMaterial({ color: '#14100f', roughness: 0.78, emissive: '#0f0c0b', emissiveIntensity: 0 });
  const cloth = new THREE.MeshStandardMaterial({ color: '#a80f14', roughness: 0.9 });
  const lip = new THREE.MeshStandardMaterial({ color: '#b9776a', roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({ color: '#e9e4dc', roughness: 0.3, metalness: 0.2 });
  const add = (geo, mat, parent = head) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const tube = (pts, r, mat, parent, closed = false) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), closed ? 80 : 28, r, 10, closed), mat, parent);

  add(shell(headR, 160), skin);

  // Goatee: moustache, soul patch, chin, and the two thin sides that join them.
  add(shell((d) => {
    const ax = Math.abs(d.x);
    let m = 0;
    if (d.z > 0) {
      const mo = bump(d.y, -0.375 - 0.75 * ax * ax, 0.032 + 0.02 * (1 - ax / 0.3)) * (1 - ss(ax, 0.25, 0.3));
      const side = bump(ax, 0.275, 0.022) * bump(d.y, -0.55, 0.12, 0.05);
      const soul = (1 - ss(ax, 0.035, 0.07)) * bump(d.y, -0.6, 0.075);
      const chin = 1 - ss(Math.hypot(d.x / 0.31, (d.y + 0.79) / 0.15), 0.82, 1.08);
      m = Math.max(mo, side, soul, chin);
    }
    return headR(d) + lerp(-0.07, 0.035, m) + 0.01 * m * Math.sin(d.x * 90) * Math.sin(d.y * 70);
  }, 260), hairM);

  // Short dark hair, corners receding.
  add(shell((d) => {
    const front = Math.atan2(Math.abs(d.x), d.z);
    const corner = 0.1 * bump(front, 0.62, 0.05, 0.3);
    const line = lerp(0.6, -0.02, ss(front, 0.85, 1.3)) + corner;
    const m = ss(d.y - line, -0.02, 0.035);
    const top = ss(d.y, 0.55, 0.95);
    return headR(d) + lerp(-0.08, 0.055 + 0.05 * top, m) + 0.012 * m * Math.sin(d.x * 46 + d.z * 12);
  }, 200), hairM);

  // Tired rings that only show up in the dark.
  const ringM = new THREE.MeshStandardMaterial({ color: '#4a2a2c', roughness: 1, transparent: true, opacity: 0, vertexColors: true, depthWrite: false });
  add(shell((d) => headR(d) + 0.006, 160, (d) => {
    if (d.z < 0) return 0;
    const eye = 1 - ss(Math.hypot((Math.abs(d.x) - 0.36) / 0.3, (d.y - 0.1) / 0.21), 0.55, 1.05);
    const cheek = 0.5 * bump(Math.abs(d.x), 0.56 - 0.35 * Math.max(0, -d.y), 0.03, 0.17) * bump(d.y, -0.38, 0.16, 0.2);
    return Math.max(eye, cheek);
  }), ringM).castShadow = false;

  for (const s of [-1, 1]) {
    const ear = add(new THREE.SphereGeometry(0.22, 24, 18), skin);
    ear.scale.set(0.42, 1.25, 0.75); ear.position.set(s * 0.98, 0.02, -0.02);
  }
  const nose = add(new THREE.SphereGeometry(0.112, 28, 20), skin);
  nose.scale.set(1, 0.85, 1.05); nose.position.set(0, -0.3, 1.08);
  const bridge = add(new THREE.CapsuleGeometry(0.062, 0.42, 8, 16), skin);
  bridge.position.set(0, -0.06, 1.045); bridge.rotation.x = -0.1;

  // Eyes
  const whiteM = new THREE.MeshStandardMaterial({ color: '#fffaf4', roughness: 0.55, emissive: '#fff2ea', emissiveIntensity: 0 });
  const irisM = new THREE.MeshStandardMaterial({ color: '#46302a', roughness: 0.6, emissive: '#ff0d06', emissiveIntensity: 0 });
  const pupilM = new THREE.MeshBasicMaterial({ color: '#050303' });
  const glintM = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyes = [], brows = [], lids = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.copy(surf(s * 0.35, 0.1)).z -= 0.12;
    head.add(eye);
    add(new THREE.SphereGeometry(0.19, 40, 30), whiteM, eye).castShadow = false;
    const gaze = new THREE.Group(); eye.add(gaze);
    const cap = (r, a, mat) => { const g = new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, a); g.rotateX(Math.PI / 2); const m = add(g, mat, gaze); m.castShadow = false; return m; };
    cap(0.1935, 0.5, irisM);
    const pupil = cap(0.196, 0.26, pupilM);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), glintM);
    glint.position.set(0.05, 0.07, 0.182); eye.add(glint);
    const lid = add(new THREE.SphereGeometry(0.206, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), skin, eye); lid.castShadow = false;
    const low = add(new THREE.SphereGeometry(0.203, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin, eye); low.castShadow = false;
    eyes.push({ eye, gaze, pupil, glint }); lids.push([lid, low]);

    const b = (x, y) => surf(s * x, y).add(new THREE.Vector3(0, 0, 0.015));
    const brow = new THREE.Group(); head.add(brow);
    tube([b(0.15, 0.275), b(0.33, 0.315), b(0.54, 0.265)], 0.042, hairM, brow);
    brows.push({ brow, s });
  }

  // Thin glasses
  const specs = new THREE.Group(); head.add(specs);
  const lensM = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false });
  for (const s of [-1, 1]) {
    const pts = [];
    for (let a = 0; a < 24; a++) {
      const t = (a / 24) * Math.PI * 2, c = Math.cos(t), n = Math.sin(t), pw = (v) => Math.sign(v) * Math.abs(v) ** 0.55;
      const x = s * 0.375 + pw(c) * 0.27, y = 0.1 + pw(n) * 0.2;
      pts.push(new THREE.Vector3(x, y, 1.3 - 0.34 * x * x));
    }
    tube(pts, 0.0135, metal, specs, true).castShadow = false;
    const lens = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.y)))), lensM);
    { const p = lens.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 1.3 - 0.34 * p.getX(i) ** 2); }
    specs.add(lens);
    tube([new THREE.Vector3(s * 0.64, 0.2, 1.16), new THREE.Vector3(s * 0.93, 0.18, 0.8), new THREE.Vector3(s * 1.02, 0.14, 0.05)], 0.0135, metal, specs).castShadow = false;
  }
  tube([new THREE.Vector3(-0.115, 0.17, 1.295), new THREE.Vector3(0, 0.2, 1.31), new THREE.Vector3(0.115, 0.17, 1.295)], 0.0135, metal, specs).castShadow = false;

  // Mouths: a small smile, or nothing at all.
  const nice = new THREE.Group(), flat = new THREE.Group();
  head.add(nice, flat);
  const dark = new THREE.MeshBasicMaterial({ color: '#2c0d0c' });
  const m = (x, y) => surf(x, y);
  tube([m(-0.19, -0.47), m(-0.1, -0.51), m(0, -0.525), m(0.1, -0.51), m(0.19, -0.47)], 0.022, dark, nice);
  tube([m(-0.13, -0.53), m(0, -0.555), m(0.13, -0.53)], 0.024, lip, nice);
  tube([m(-0.2, -0.488), m(0, -0.482), m(0.2, -0.488)], 0.024, lip, flat);
  tube([m(-0.2, -0.505), m(0, -0.507), m(0.2, -0.505)], 0.013, dark, flat);
  tube([m(-0.16, -0.525), m(0, -0.535), m(0.16, -0.525)], 0.026, lip, flat);

  // Red hoodie
  const neck = add(new THREE.CylinderGeometry(0.47, 0.56, 1.7, 40), skin, root); neck.position.set(0, -1.65, -0.08);
  const torso = add(new THREE.SphereGeometry(1, 64, 40), cloth, root);
  torso.scale.set(2.2, 1.85, 1.1); torso.position.set(0, -3.72, -0.2);
  const hood = tube([[0.0, -2.28, 0.86], [0.5, -2.0, 0.58], [0.86, -1.66, -0.1], [0.5, -1.5, -0.72], [0, -1.46, -0.86], [-0.5, -1.5, -0.72], [-0.86, -1.66, -0.1], [-0.5, -2.0, 0.58]].map((p) => new THREE.Vector3(...p)), 0.24, cloth, root, true);
  hood.receiveShadow = true;

  const look = new THREE.Vector3(0, 0, 4);
  const tmp = new THREE.Vector3();
  const api = {
    root, head, evil: 0, look, charge: 0,
    eyeWorld: (i) => eyes[i].eye.localToWorld(new THREE.Vector3(0, 0, 0.19)),
    update(t, dt) {
      const e = api.evil, c = api.charge;
      // In the dark it moves on twelves, like a bad tape.
      const st = e > 0.5 ? Math.floor(t * 12) / 12 : t;
      head.position.y = 0.42 * e;
      head.scale.set(1 - 0.05 * e, 1 + 0.13 * e, 1);
      root.updateWorldMatrix(true, false);
      tmp.copy(look); root.worldToLocal(tmp).sub(head.position);
      const yaw = THREE.MathUtils.clamp(Math.atan2(tmp.x, tmp.z), -0.7, 0.7);
      const pitch = THREE.MathUtils.clamp(-Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)), -0.3, 0.5);
      const k = 1 - Math.exp(-dt * (6 + e * 6)), follow = lerp(0.6, 0.45, e);
      head.rotation.y += (yaw * follow - head.rotation.y) * k;
      head.rotation.x += (pitch * follow - head.rotation.x) * k;
      head.rotation.z = lerp(Math.sin(t * 0.9) * 0.035, 0.1 * Math.sin(st * 0.31) + 0.012 * Math.sin(st * 41), e);
      const blink = (1 - e) * Math.max(0, 1 - Math.abs(((t * 0.27) % 1) - 0.5) * 60);
      skin.color.copy(SKIN[0]).lerp(SKIN[1], e);
      ringM.opacity = 0.72 * e;
      lensM.opacity = 0.1 * (1 - e); hairM.emissiveIntensity = e;
      eyes.forEach((o, i) => {
        o.gaze.rotation.set(pitch * 0.5, yaw * 0.5, 0);
        o.eye.scale.setScalar(1 + 0.32 * e);
        o.gaze.scale.set(1 - 0.2 * e, 1 - 0.2 * e, 1.004);
        o.pupil.visible = c < 0.25;
        o.glint.visible = c < 0.25;
        lids[i][0].rotation.x = lerp(lerp(-0.86, 0.5, blink), -1.25, e);
        lids[i][1].rotation.x = lerp(0.5, 1.05, e);
      });
      irisM.emissiveIntensity = c * 3;
      whiteM.emissive.set('#fff2ea').lerp(tint, c); whiteM.emissiveIntensity = e * 0.12 + c * 0.9;
      brows.forEach(({ brow }) => { brow.position.y = lerp(Math.sin(t * 0.7) * 0.012, 0.07, e); });
      nice.visible = e < 0.5; flat.visible = e >= 0.5;
    },
  };
  return api;
}
const tint = new THREE.Color('#ff1a0c');
