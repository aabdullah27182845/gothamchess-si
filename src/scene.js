import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GEO, pieceMaterial } from './pieces.js';
import { makeVillain } from './villain.js';

const lerp = THREE.MathUtils.lerp;
const GREY = ['#b9b6ae', '#2b2a29', '#4a4846', '#62656c'].map((c) => new THREE.Color(c));
const easeOut = (x) => 1 - Math.pow(1 - x, 4);
const easeIn = (x) => x * x * x;
const NICE = { bg: new THREE.Color('#8fd0a2'), ground: new THREE.Color('#8fd0a2') };
const EVIL = { bg: new THREE.Color('#000000'), ground: new THREE.Color('#050404') };

// Tape damage: smeared columns, tearing, grain, crushed blacks. Colour drains, red survives.
const TAPE = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uE: { value: 0 }, uG: { value: 0 }, uBlow: { value: 0 }, uAsp: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uT,uE,uG,uBlow,uAsp;
    float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    void main(){
      vec2 uv=vUv; float t=floor(uT*12.);
      float cells=430.*uAsp;
      float col=h(vec2(floor(uv.x*cells),floor(t/3.)));
      float patchy=smoothstep(.5,.8,n(vec2(uv.x*5.,uv.y*4.+t*.13)));
      uv.y+=(col-.5)*(.011*patchy+.024*uG)*uE;
      float band=smoothstep(.985,1.,sin(uv.y*2.6+uT*.55)*.5+.5);
      uv.x+=(band*.012*(h(vec2(floor(uv.y*220.),t))-.3)+(h(vec2(floor(uv.y*26.),t))-.5)*.05*uG*step(.55,h(vec2(t,floor(uv.y*9.)))))*uE;
      float ca=(.0011+.005*uG)*uE;
      vec3 c=vec3(texture2D(tDiffuse,uv+vec2(ca,0)).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-vec2(ca,0)).b);
      float l=dot(c,vec3(.299,.587,.114));
      float red=smoothstep(.1,.34,c.r-max(c.g,c.b));
      c=mix(c,mix(vec3(l)*vec3(1.,.985,.95),c,max(red,.16)),uE);
      c=mix(c,smoothstep(vec3(.035),vec3(.9),c),uE);
      c+=(h(vUv*vec2(913.,717.)+fract(uT)*vec2(3.1,7.7))-.5)*.13*uE;
      c*=1.-uE*.13*(.5+.5*sin(vUv.y*900.));
      vec2 q=vUv-.5; c*=1.-uE*smoothstep(.25,.95,length(q)*1.25)*.8;
      vec3 b=clamp((c-.34)*3.6+.3,0.,1.); b=mix(b,pow(b,vec3(.6,1.2,1.5)),.6);
      gl_FragColor=vec4(mix(c,b,uBlow),1.);
    }`,
};

export const sq2pos = (sq) => new THREE.Vector3(sq.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (Number(sq[1]) - 1));
const pos2sq = (p) => {
  const f = Math.floor(p.x + 4), r = 7 - Math.floor(p.z + 4);
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : 'abcdefgh'[f] + (r + 1);
};

export function createScene(canvas, { reduced, reel }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = NICE.bg.clone();
  scene.fog = new THREE.Fog(NICE.bg.clone(), 22, 46);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.5);
  sun.position.set(-7, 13, 8); sun.target.position.set(0, 0, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 12, bottom: -10, near: 1, far: 40 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  const rimL = new THREE.PointLight('#dfe4ff', 0, 40, 1.4); rimL.position.set(-9, 9, -15);
  const rimR = new THREE.PointLight('#ffd9d0', 0, 40, 1.4); rimR.position.set(9, 6, -15);
  const under = new THREE.PointLight('#ff2010', 0, 26, 1.3); under.position.set(0, 2.2, -5.6);
  const hit = new THREE.PointLight('#ff3a18', 0, 12, 1.6);
  const flash = new THREE.SpotLight('#fff3ea', 0, 34, 0.42, 0.75, 1.5);
  scene.add(rimL, rimR, under, hit, flash, flash.target);

  // Board
  const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: NICE.ground.clone(), roughness: 0.85, envMapIntensity: 0.5 }));
  ground.position.y = -0.75; ground.receiveShadow = true;
  scene.add(ground);
  const board = new THREE.Group(); scene.add(board);
  const lightM = new THREE.MeshStandardMaterial({ color: '#ead5a6', roughness: 0.62 });
  const darkM = new THREE.MeshStandardMaterial({ color: '#a8481f', roughness: 0.62 });
  const tiles = {};
  const tileG = new THREE.BoxGeometry(0.995, 0.3, 0.995);
  for (let f = 0; f < 8; f++) for (let r = 1; r <= 8; r++) {
    const sq = 'abcdefgh'[f] + r;
    const m = new THREE.Mesh(tileG, (f + r) % 2 ? darkM : lightM);
    m.position.copy(sq2pos(sq)); m.position.y = -0.15;
    m.receiveShadow = true;
    board.add(m); tiles[sq] = m;
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(9, 0.42, 9), new THREE.MeshPhysicalMaterial({ color: '#5a2415', roughness: 0.6 }));
  frame.position.y = -0.27; frame.castShadow = frame.receiveShadow = true;
  board.add(frame);

  // Markers
  const markG = new THREE.CircleGeometry(0.15, 28).rotateX(-Math.PI / 2);
  const ringG = new THREE.RingGeometry(0.38, 0.47, 40).rotateX(-Math.PI / 2);
  const markM = new THREE.MeshBasicMaterial({ color: '#14532d', transparent: true, opacity: 0.6, depthWrite: false });
  const marks = new THREE.Group(); scene.add(marks);

  // Scorch decals
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  { const c = sc.getContext('2d'); const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(10,2,1,.95)'); g.addColorStop(0.55, 'rgba(14,4,2,.7)'); g.addColorStop(1, 'rgba(14,4,2,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
  const scorchM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const scorchG = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
  const scorches = new THREE.Group(); board.add(scorches);

  // Pieces
  const MAT = { w: '#f3dfb4', b: '#2c2f3a' };
  const pieces = new Map();
  const shared = { w: pieceMaterial(MAT.w), b: pieceMaterial(MAT.b, 0.32) };
  function makePiece(type, color, sq) {
    const m = new THREE.Mesh(GEO[type], shared[color]);
    m.castShadow = m.receiveShadow = true;
    m.position.copy(sq2pos(sq));
    m.rotation.y = type === 'n' ? (color === 'w' ? 0.72 : Math.PI + 0.72) : 0;
    if (type === 'b' || type === 'k') m.rotation.y = 0;
    m.userData = { type, color };
    scene.add(m);
    return m;
  }

  // Embers
  const MAX = 2600;
  const eg = new THREE.BufferGeometry();
  const ep = new Float32Array(MAX * 3).fill(-99), el = new Float32Array(MAX), ev = new Float32Array(MAX * 3);
  eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  eg.setAttribute('life', new THREE.BufferAttribute(el, 1));
  const em = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: 300 } },
    vertexShader: 'attribute float life; varying float vL; uniform float uS; void main(){ vL=life; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=life>0. ? uS*(.035+.06*life)/-mv.z : 0.; }',
    fragmentShader: 'varying float vL; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vL<=0.) discard; gl_FragColor=vec4(mix(vec3(1.6,.12,.03),vec3(3.,1.1,.4),vL*vL),smoothstep(.5,.1,d)*min(1.,vL*2.)); }',
  });
  const embers = new THREE.Points(eg, em); embers.frustumCulled = false; scene.add(embers);
  let ei = 0;
  const burst = (p, n, h = 1, power = 1) => {
    for (let k = 0; k < n; k++) {
      const i = ei++ % MAX, a = Math.random() * 6.283, s = Math.random() * 1.5 * power;
      ep.set([p.x + Math.cos(a) * 0.2, p.y + Math.random() * h, p.z + Math.sin(a) * 0.2], i * 3);
      ev.set([Math.cos(a) * s, 0.7 + Math.random() * 2.8 * power, Math.sin(a) * s], i * 3);
      el[i] = 0.5 + Math.random() * 0.5;
    }
  };

  // Beams
  const beamG = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
  const mk = (color, k, o) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const beams = [0, 1].map(() => {
    const g = new THREE.Group();
    const core = new THREE.Mesh(beamG, mk('#ffb29a', 2.6, 1)), halo = new THREE.Mesh(beamG, mk('#ff0a04', 1.3, 0.6));
    g.add(halo, core); g.visible = false; scene.add(g);
    return { g, core, halo };
  });
  const target = new THREE.Vector3(); let firing = 0;
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();

  const villain = makeVillain(); scene.add(villain.root);

  // Tweens
  const tweens = new Set();
  const tween = (ms, fn, ease = easeOut) => new Promise((res) => tweens.add({ t: 0, d: ms / 1000, fn, ease, res }));
  const wait = (ms) => tween(ms, () => {});

  let near = 0, glitch = 0, blow = 0, evil = 0, shake = 0, dim = 1, W = 1, H = 1, push = 0, gone = false;
  const pointer = new THREE.Vector3(0, 6, 14), nicePos = new THREE.Vector3(), tgt = new THREE.Vector3();
  let glance = null, lifted = null;

  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    const pr = Math.min(devicePixelRatio || 1, W < 700 ? 2 : 1.75);
    renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
    composer.setPixelRatio(pr); composer.setSize(W, H);
    camera.aspect = W / H; tape.uniforms.uAsp.value = Math.min(1.6, W / H); em.uniforms.uS.value = H * pr * 1.2;
  }
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.5, 1.05);
  composer.addPass(bloom); composer.addPass(new OutputPass());
  const tape = new ShaderPass(TAPE); composer.addPass(tape);

  function frameCamera(t) {
    const a = camera.aspect;
    const tall = a < 0.8;
    camera.fov = tall ? 44 : 34;
    // Distance that keeps the full board width in view.
    const need = 5.1 / Math.tan(Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * a));
    const d = Math.max(need, tall ? 13 : 19.5) - push * 1.5;
    const el = lerp(tall ? 0.8 : 0.58, tall ? 0.52 : 0.4, evil);
    tgt.set(0, lerp(tall ? 0.7 : 0.95, tall ? 3.1 : 2.35, evil), lerp(-1.1, -2.4, evil));
    nicePos.set(Math.sin(t * 0.17) * 0.35, Math.sin(el) * d, Math.cos(el) * d).add(new THREE.Vector3(0, 0, 0));
    camera.position.copy(nicePos);
    scene.fog.near = d + lerp(8, 3, evil); scene.fog.far = d + lerp(32, 24, evil);
    if (shake > 0.001 && !reduced) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0));
    camera.lookAt(tgt);
    // Shift the scene right-of-centre space on wide screens for the headline.
    if (!tall && W > 1000) camera.setViewOffset(W, H, W * 0.02, 0, W, H); else if (tall) camera.setViewOffset(W, H, 0, lerp(-H * (reel ? 0.1 : 0.045), -H * (reel ? 0.07 : 0.012), evil), W, H); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const clock = new THREE.Timer();
  function tick() {
    clock.update();
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.getElapsed();
    for (const w of [...tweens]) {
      w.t = Math.min(1, w.t + dt / w.d); w.fn(w.ease(w.t), w.t);
      if (w.t >= 1) { tweens.delete(w); w.res(); }
    }
    shake *= Math.exp(-dt * 5);

    const l = evil;
    scene.background.copy(NICE.bg).lerp(EVIL.bg, l).multiplyScalar(dim);
    scene.fog.color.copy(scene.background);
    ground.material.color.copy(NICE.ground).lerp(EVIL.ground, l);
    scene.environmentIntensity = lerp(0.45, 0.05, l) * dim;
    sun.intensity = lerp(2.05, 0.85, l) * dim;
    sun.color.set('#fff3dc').lerp(new THREE.Color('#ffffff'), l);
    rimL.intensity = 90 * l * dim; rimR.intensity = 70 * l * dim; shared.b.color.set(MAT.b).lerp(GREY[3], l);
    const face = l * dim * (reduced ? 1 : 0.86 + 0.14 * Math.sin(Math.floor(t * 12) * 1.7));
    flash.intensity = 62 * face * (1 - 0.6 * villain.charge);
    lightM.color.set('#ead5a6').lerp(GREY[0], l); darkM.color.set('#a8481f').lerp(GREY[1], l); frame.material.color.set('#5a2415').lerp(GREY[2], l);
    under.intensity = l * 3;
    bloom.strength = l * (0.08 + 0.34 * villain.charge);
    glitch *= Math.exp(-dt * 3.2);
    Object.assign(tape.uniforms.uT, { value: reduced ? 1 : t }); tape.uniforms.uE.value = l; tape.uniforms.uBlow.value = blow;
    tape.uniforms.uG.value = reduced ? 0 : Math.min(1, glitch + (l > 0.5 && Math.sin(t * 0.83) > 0.985 ? 0.5 : 0));
    bloom.enabled = l > 0.01;

    const tall = camera.aspect < 0.8;
    const s = lerp(tall ? 1.2 : 1.5, (tall ? 1.6 : 2.2) + near * 0.1, l);
    villain.root.scale.setScalar(s);
    villain.root.position.set(0, lerp(tall ? 3.0 : 3.2, tall ? 4.7 : 4.7, l) + Math.sin(t * 1.3) * 0.05 * (1 - l), lerp(-6.6, -10 + near * 0.75, l));
    villain.evil = l;
    villain.look.lerp(firing > 0 ? target : l > 0.5 ? camera.position : glance || pointer, 1 - Math.exp(-dt * (firing > 0 ? 18 : 5)));
    villain.charge = Math.max(firing, villain.charge * Math.exp(-dt * 6));
    villain.update(t, dt);
    frameCamera(t);
    flash.position.set(1.2, 6.5, 6); flash.target.position.copy(villain.root.position);

    beams.forEach(({ g, core, halo }, i) => {
      g.visible = firing > 0.01;
      if (!g.visible) return;
      const o = villain.eyeWorld(i);
      dir.copy(target).sub(o); const len = dir.length();
      g.position.copy(o); g.quaternion.setFromUnitVectors(up, dir.normalize());
      const f = firing * (0.85 + Math.random() * 0.3);
      core.scale.set(0.026 * f, len, 0.026 * f); halo.scale.set(0.085 * f, len, 0.085 * f);
    });
    hit.position.copy(target).y += 0.5; hit.intensity = firing * 20;

    for (let i = 0; i < MAX; i++) if (el[i] > 0) {
      const j = i * 3; el[i] -= dt * 0.75;
      ev[j + 1] += dt * 0.5; ev[j] *= 0.985; ev[j + 2] *= 0.985;
      ep[j] += ev[j] * dt; ep[j + 1] += ev[j + 1] * dt; ep[j + 2] += ev[j + 2] * dt;
    }
    eg.attributes.position.needsUpdate = eg.attributes.life.needsUpdate = true;
    composer.render(dt);
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(up, 0), hp = new THREE.Vector3();
  const aim = (e) => {
    const b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };

  const burnAway = (sq, ms = 850) => {
    const m = pieces.get(sq); if (!m) return Promise.resolve();
    pieces.delete(sq);
    m.material = pieceMaterial(MAT[m.userData.color]);
    const h = GEO[m.userData.type].boundingBox?.max.y ?? 1.2;
    burst(m.position, 60, h);
    const s = new THREE.Mesh(scorchG, scorchM); s.position.copy(sq2pos(sq)); s.position.y = 0.006 + Math.random() * 0.004; s.rotation.y = Math.random() * 6; scorches.add(s);
    let last = 0;
    return tween(ms, (x, raw) => {
      m.material.userData.burn.value = 0.05 + raw * 1.0;
      if (raw - last > 0.12) { last = raw; burst(m.position, 12, h * (1 - raw * 0.5), 0.7); }
    }, (x) => x).then(() => { scene.remove(m); m.material.dispose(); });
  };

  const api = {
    wait, resize,
    start: () => { resize(); addEventListener('resize', resize); renderer.setAnimationLoop(tick); },
    get gone() { return gone; },
    reset(boardArr) {
      for (const m of pieces.values()) scene.remove(m);
      pieces.clear(); lifted = null; scorches.clear(); gone = false; evil = 0; firing = 0; push = 0; dim = 1; near = glitch = blow = 0;
      board.position.set(0, 0, 0); board.rotation.set(0, 0, 0);
      for (const [sq, m] of Object.entries(tiles)) { m.position.copy(sq2pos(sq)); m.position.y = -0.15; m.rotation.set(0, 0, 0); }
      frame.visible = true; frame.scale.setScalar(1);
      for (const row of boardArr) for (const p of row) if (p) pieces.set(p.square, makePiece(p.type, p.color, p.square));
    },
    // Every square under the pointer, nearest first: pieces, then the board itself.
    pick(e) {
      aim(e);
      const byMesh = new Map([...pieces].map(([sq, m]) => [m, sq]));
      const hits = ray.intersectObjects([...byMesh.keys()], false).map((h) => ({ sq: byMesh.get(h.object), d: h.distance }));
      if (ray.ray.intersectPlane(plane, hp)) { const sq = pos2sq(hp); if (sq) hits.push({ sq, d: hp.distanceTo(ray.ray.origin) }); }
      return [...new Set(hits.sort((a, b) => a.d - b.d).map((h) => h.sq))];
    },
    lift(sq) {
      if (lifted) { const m = lifted, y = m.position.y; lifted = null; tween(140, (x) => { if (lifted !== m) m.position.y = y * (1 - x); }); }
      const m = sq && pieces.get(sq); if (m) { lifted = m; tween(180, (x) => { if (lifted === m) m.position.y = 0.28 * x; }); }
    },
    lookAt(e) { aim(e); if (ray.ray.intersectPlane(plane, hp)) pointer.copy(hp).clampLength(0, 14).setY(2.4); },
    glance(sq) { glance = sq ? sq2pos(sq) : null; },
    mark(from, tos) {
      marks.clear();
      const c = evil > 0.5 ? '#ff5a3c' : '#14532d'; markM.color.set(c);
      if (from) { const m = new THREE.Mesh(ringG, markM); m.position.copy(sq2pos(from)).y = 0.012; marks.add(m); }
      for (const sq of tos) { const m = new THREE.Mesh(pieces.has(sq) ? ringG : markG, markM); m.position.copy(sq2pos(sq)).y = 0.012; marks.add(m); }
    },
    async move(from, to, { captured, promo } = {}) {
      const m = pieces.get(from); if (!m) return;
      pieces.delete(from); lifted = null;
      const a = m.position.clone(), b = sq2pos(to);
      const victim = captured && pieces.get(captured);
      if (captured) pieces.delete(captured);
      pieces.set(to, m);
      const hop = m.userData.type === 'n' ? 1.1 : 0.35;
      await tween(360, (x, r) => { m.position.lerpVectors(a, b, x); m.position.y = Math.sin(r * Math.PI) * hop; if (victim) victim.scale.setScalar(Math.max(0.001, 1 - r * 1.2)); });
      if (victim) scene.remove(victim);
      m.position.copy(b);
      if (promo) { m.geometry = GEO[promo]; m.userData.type = promo; }
    },
    // Rake the beam through a list of squares, burning each as it passes.
    async laser(squares, { each = 420, onHit } = {}) {
      if (!squares.length) return;
      const p = (sq) => sq2pos(sq).setY(0.45);
      target.copy(p(squares[0])); push = 0;
      glitch = 0.7;
      await tween(300, (x) => { villain.charge = x * 0.6; villain.look.copy(target); });
      tween(90, (x) => { firing = x; });
      const jobs = [];
      for (let i = 0; i < squares.length; i++) {
        const a = target.clone(), b = p(squares[i]);
        if (i) await tween(each * 0.45, (x) => target.lerpVectors(a, b, x), (x) => x);
        shake = Math.min(0.5, shake + 0.16); glitch = Math.min(0.6, glitch + 0.25);
        onHit?.(squares[i], i);
        jobs.push(burnAway(squares[i]));
        await wait(i === squares.length - 1 ? 420 : each * 0.55);
      }
      await tween(160, (x) => { firing = 1 - x; }); firing = 0;
      await Promise.all(jobs);
    },
    async drop(sq, delay, onLand) {
      const m = makePiece('r', 'b', sq); pieces.set(sq, m);
      m.position.y = 16; m.visible = false;
      await wait(delay + 10); m.visible = true;
      await tween(430, (x) => { m.position.y = 16 * (1 - x); }, easeIn);
      shake = 0.32; glitch = Math.min(0.8, glitch + 0.35); burst(m.position, 24, 0.2, 0.8); onLand?.();
      await tween(260, (x, r) => { m.position.y = Math.sin(r * Math.PI) * 0.16; m.scale.set(1 + 0.12 * (1 - r), 1 - 0.14 * (1 - r), 1 + 0.12 * (1 - r)); });
      m.scale.setScalar(1);
    },
    async transform() {
      marks.clear();
      // Exposure blows out, hard cut to nothing, the board comes back grey, then the face.
      if (!reduced) { await tween(900, (x) => { blow = x; }, easeIn); await wait(260); }
      dim = 0; blow = 0; evil = 1; api.dark = true;
      await wait(1300);
      glitch = 1;
      await tween(2600, (x) => { dim = x; }, (x) => x * x);
      api.dark = false;
    },
    async finale() {
      gone = true; marks.clear();
      shake = 0.9;
      for (const [sq, m] of pieces) { const v0 = 2 + Math.random() * 5, r = Math.random() * 5; const a = m.position.clone(); tween(2200, (x) => { const s = x * 2.2; m.position.y = v0 * s - 4.9 * s * s; m.position.x = a.x * (1 + s * 0.4); m.rotation.z = r * s; m.rotation.x = r * 0.7 * s; }, (x) => x); }
      scorches.clear();
      for (const m of Object.values(tiles)) {
        const a = m.position.clone(), d = Math.hypot(a.x, a.z), v0 = 6.5 - d * 0.6 + Math.random() * 2, r1 = Math.random() * 4 - 2, r2 = Math.random() * 4 - 2;
        tween(2400, (x) => { const s = x * 2.4; m.position.set(a.x * (1 + s * 0.45), a.y + v0 * s - 4.9 * s * s, a.z * (1 + s * 0.45)); m.rotation.set(r1 * s, r2 * s, 0); }, (x) => x);
      }
      for (let i = 0; i < 8; i++) burst(new THREE.Vector3(Math.random() * 6 - 3, 0, Math.random() * 6 - 3), 120, 0.5, 2.2);
      tween(500, (x) => frame.scale.setScalar(Math.max(0.001, 1 - x)));
      await wait(1500);
    },
    closer() { const a = near; return tween(1800, (x) => { near = a + x; }); },
    // Fast-forward to the evil state without the show.
    setEvil(x) { evil = x; },
  };
  return api;
}
