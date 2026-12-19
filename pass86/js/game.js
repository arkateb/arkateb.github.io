// Pass 86 / گردنه ۸۶ — a 1986 alpine-film driving game (Three.js r160, no build step).
import * as THREE from 'three';
import { GLTFLoader } from '../lib/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/jsm/libs/meshopt_decoder.module.js';
import { KTX2Loader } from '../lib/jsm/loaders/KTX2Loader.js';
import { STR, ICONS, KEYS } from './ui-data.js';

const $ = id => document.getElementById(id);
const T = THREE, PI = Math.PI, S = Math.sin, C = Math.cos;
const cl = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = n => { const f = S(n * 78.233 + 1.731) * 43758.5453; return f - Math.floor(f); };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

/* ================================================================== */
/*  Language                                                           */
/* ================================================================== */
let lang = localStorage.getItem('pass86lang') === 'fa' ? 'fa' : 'en';
let statusKey = ['loadingEngine', null];
function t(key, vars) {
  let s = STR[lang][key] ?? STR.en[key] ?? key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
  return s;
}
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true" class="ico">${ICONS[name] || ''}</svg>`;
function setIcon(el, name) {
  const old = el.querySelector('svg.ico');
  if (old) old.outerHTML = svg(name); else el.insertAdjacentHTML('afterbegin', svg(name));
}
document.querySelectorAll('[data-icon]').forEach(el => setIcon(el, el.dataset.icon));
function setStatus(key, vars) { statusKey = [key, vars]; $('status').textContent = t(key, vars); }

/* ================================================================== */
/*  Touch detection: on-screen controls only on touch devices          */
/* ================================================================== */
const coarse = matchMedia('(pointer:coarse)').matches;
let isTouch = coarse || (navigator.maxTouchPoints > 0 && matchMedia('(hover:none)').matches);
function setTouch(on) { isTouch = on; document.body.classList.toggle('touch', on); }
setTouch(isTouch);
addEventListener('touchstart', () => { if (!isTouch) setTouch(true); }, { passive: true });
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !isTouch) setTouch(true); });

/* ================================================================== */
/*  Main                                                               */
/* ================================================================== */
(async () => {
try {
const mobile = coarse;
/* ---------- graphics quality: auto (adaptive) / low / medium / high, saved in localStorage ---------- */
const QUALS = ['auto', 'low', 'medium', 'high'];
let qSet = QUALS.includes(localStorage.getItem('pass86quality')) ? localStorage.getItem('pass86quality') : 'auto';
// pr = max pixel ratio, sh = shadow map size (0 = off), chunks = terrain chunks kept (draw distance 64 m each),
// dens = tree/rock density, env = how much the time of day must change before reflections are re-rendered
const QP = {
  low: { pr: mobile ? 0.8 : 0.9, sh: 0, chunks: 9, dens: 0.45, env: 0.34, fog: 0.0043 },
  medium: { pr: mobile ? 1.1 : 1.25, sh: 1024, chunks: 12, dens: 0.72, env: 0.12, fog: 0.0035 },
  high: { pr: mobile ? 1.5 : 1.75, sh: mobile ? 1536 : 2048, chunks: 15, dens: 1, env: 0.05, fog: 0.003 },
};
const qLevel = () => qSet === 'auto' ? (mobile ? 'medium' : 'high') : qSet;
let QL = QP[qLevel()];
const world = new T.Scene();
const cam = new T.PerspectiveCamera(59, 1, 0.2, 1500);
// antialias can only be chosen when the renderer is created: a changed setting applies on the next load
const gl = new T.WebGLRenderer({ antialias: qSet !== 'low' && (!mobile || devicePixelRatio < 2), powerPreference: 'high-performance' });
$('scene').append(gl.domElement);
let pr = Math.min(devicePixelRatio, QL.pr);
gl.setPixelRatio(pr);
gl.outputColorSpace = T.SRGBColorSpace;
gl.toneMapping = T.ACESFilmicToneMapping;
gl.toneMappingExposure = 1.0;
gl.shadowMap.enabled = true;
gl.shadowMap.type = T.PCFSoftShadowMap;
let viewOff = 0;
function resize() { gl.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; if (cam.view) cam.clearViewOffset(); viewOff = 0; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const hemi = new T.HemisphereLight(0xdfe8ff, 0x4a4436, 1.2);
const sun = new T.DirectionalLight(0xfff0dc, 3);
world.add(hemi, sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(QL.sh || 512, QL.sh || 512); sun.castShadow = gl.shadowMap.enabled = QL.sh > 0;
sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 210 });
sun.shadow.camera.updateProjectionMatrix();
world.fog = new T.FogExp2(0xb0b8c0, QL.fog);

const mat = (c, m = 0, r = 0.8) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r });

/* ---------- procedural textures (canvas, generated at load) ---------- */
function vnoise(w, h, oct, sc) {
  const a = new Float32Array(w * h), g = (x, y, p) => hash((((x % p) + p) % p) * 157 + (((y % p) + p) % p) * 311 + sc * 13.7);
  for (let o = 0; o < oct; o++) {
    const p = 4 << o, amp = 1 / (1 << o);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = x / w * p, fy = y / h * p, ix = Math.floor(fx), iy = Math.floor(fy);
      let ux = fx - ix, uy = fy - iy; ux = ux * ux * (3 - 2 * ux); uy = uy * uy * (3 - 2 * uy);
      a[y * w + x] += amp * mix(mix(g(ix, iy, p), g(ix + 1, iy, p), ux), mix(g(ix, iy + 1, p), g(ix + 1, iy + 1, p), ux), uy);
    }
  }
  let mx = -1e9, mn = 1e9; for (const v of a) { mx = Math.max(mx, v); mn = Math.min(mn, v); }
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - mn) / (mx - mn);
  return a;
}
function canvasTex(w, h, fn, srgb = true, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h); fn(im.data, w, h, x); x.putImageData(im, 0, 0);
  const tx = new T.CanvasTexture(c); if (srgb) tx.colorSpace = T.SRGBColorSpace;
  tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.repeat.set(...rep); tx.anisotropy = mobile ? 4 : 8;
  return { t: tx, c, x };
}
function normalFrom(hgt, w, h, str, rep) {
  return canvasTex(w, h, d => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = hgt[y * w + (x - 1 + w) % w], r = hgt[y * w + (x + 1) % w], u = hgt[((y - 1 + h) % h) * w + x], dn = hgt[((y + 1) % h) * w + x];
      const nx = (l - r) * str, ny = (u - dn) * str, nz = 1, len = Math.hypot(nx, ny, nz), i = (y * w + x) * 4;
      d[i] = (nx / len * 0.5 + 0.5) * 255; d[i + 1] = (ny / len * 0.5 + 0.5) * 255; d[i + 2] = (nz / len * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }, false, rep).t;
}
const TS = mobile ? 256 : 512;
const rockH = vnoise(256, 256, 6, 3);
const rockMap = canvasTex(256, 256, (d, w) => { for (let i = 0; i < w * w; i++) { const v = rockH[i], c = 88 + v * 90; d.set([c * 1.02, c * 0.98, c * 0.93, 255], i * 4); } }).t;
const rockN = normalFrom(rockH, 256, 256, 9, [1, 1]);

const steel = mat(0xb4b9be, 0.85, 0.32), black = mat(0x0b0d10, 0.2, 0.6);
const paint = new T.MeshPhysicalMaterial({ color: 0x8c0d0a, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.04 });
const glass = new T.MeshPhysicalMaterial({ color: 0x0b1116, metalness: 0.2, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.86 });
const rubber = mat(0x121212, 0, 0.92), alloy = mat(0xbfc3c7, 0.95, 0.28);
const rock = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, map: rockMap, normalMap: rockN });
const wood = mat(0x5a3b2a, 0, 0.95), roof = mat(0x3b2a28, 0, 0.9);
const white = new T.MeshPhysicalMaterial({ color: 0xf3eee2, roughness: 0.1, emissive: 0xfff1d6, emissiveIntensity: 0.25 });
const tail = mat(0x5e0a07, 0.1, 0.3), chrome = mat(0xdfe3e6, 1, 0.12);
tail.emissive.set(0xff1a0a); tail.emissiveIntensity = 0.9;

const cube = new T.BoxGeometry(), cyl = new T.CylinderGeometry(1, 1, 1, 24);
const ball = (() => {
  const g = new T.IcosahedronGeometry(1, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.28 * (hash(Math.round(x * 7) * 3.1 + Math.round(y * 7) * 7.7 + Math.round(z * 7) * 13.3) - 0.5) + 0.12 * S(x * 5 + z * 3);
    p.setXYZ(i, x * k, y * k * 0.82, z * k);
  }
  g.computeVertexNormals(); return g;
})();
const cone = (() => {
  const g = new T.ConeGeometry(1, 1, 12, 3, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.18 * (hash(i * 0.37) - 0.5);
    if (y < 0.49) p.setXYZ(i, x * k, y - 0.05 * Math.abs(S(Math.atan2(z, x) * 6)), z * k);
  }
  g.computeVertexNormals(); return g;
})();
// Convex hull of 2D points [[s, d], ...] (monotone chain), returned as a flat [s0, d0, s1, d1, ...] counter-clockwise list.
function hull2(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop(); up.push(q); }
  up.pop(); lo.pop(); const h = lo.concat(up), out = new Float32Array(h.length * 2); h.forEach((q, i) => { out[i * 2] = q[0]; out[i * 2 + 1] = q[1]; }); return out;
}
function mesh(p, g, m, x, y, z, a = 1, b = 1, c = 1) { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.scale.set(a, b, c); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; }
const box = (p, m, x, y, z, a, b, c) => mesh(p, cube, m, x, y, z, a, b, c);
function group(p) { const g = new T.Group(); p.add(g); return g; }

/* ---------- sky: gradient + sun glow + clouds + stars; horizon == fog colour ---------- */
const skyU = {
  time: { value: 0 }, day: { value: 1 }, dir: { value: V(0, 1, 0) },
  fogC: { value: new T.Color() }, zenC: { value: new T.Color() }, glowC: { value: new T.Color() }, ovc: { value: 0 },
};
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: `varying vec3 D;void main(){D=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=vec4(p.xy,p.w*0.99999,p.w);}`,
  fragmentShader: `varying vec3 D;uniform float time,day,ovc;uniform vec3 dir,fogC,zenC,glowC;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.545);}
float n(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}
void main(){
  vec3 d=normalize(D);float y=d.y,yp=max(0.,y);vec3 sd=normalize(dir);
  float su=max(0.,dot(d,sd));
  vec3 c=mix(fogC,zenC,pow(yp,.5));
  c+=glowC*(pow(su,5.)*.42+pow(su,40.)*.7)*(1.-.55*pow(yp,.5));
  vec2 p=d.xz/(yp+.12)*1.6+vec2(time*.006,time*.002);
  float f=.5*n(p)+.27*n(p*2.07)+.15*n(p*4.3)+.08*n(p*8.6);
  float cov=mix(smoothstep(.5,.8,f),.75+.25*smoothstep(.3,.7,f),ovc)*smoothstep(.0,.16,yp);
  vec3 cc=mix(mix(vec3(.02,.025,.04),fogC*1.1+glowC*.3,smoothstep(0.,.4,day)),vec3(.92,.93,.96),smoothstep(.55,1.,day));
  cc*=.82+.18*smoothstep(.45,.85,f);
  cc+=glowC*pow(su,4.)*.7;
  cc=mix(cc,fogC*(.9+.2*smoothstep(.4,.8,f)),ovc);
  c=mix(c,cc,cov*.8);
  c+=vec3(1.,.86,.66)*smoothstep(.9993,.9997,su)*7.*(1.-ovc);
  float mo=max(0.,dot(d,-sd)),nt=1.-smoothstep(0.,.35,day);
  c+=vec3(.8,.85,.95)*(smoothstep(.99955,.9998,mo)*1.3+pow(mo,120.)*.06)*nt;
  vec2 uv=vec2(atan(d.x,d.z),asin(clamp(y,-1.,1.)))*300.;
  c+=step(.993,h(floor(uv)))*(1.-smoothstep(.05,.42,length(fract(uv)-.5)))*nt*smoothstep(0.,.2,yp)*(1.-cov)*.9*(1.-ovc);
  c=mix(c,fogC,smoothstep(.035,-.015,y));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`,
});
const dome = new T.Mesh(new T.SphereGeometry(1100, 48, 24), skyMat);
dome.renderOrder = -10; dome.frustumCulled = false; world.add(dome);

// Sky colours (linear). Fog, sky horizon and distant ridges all use fogC so they meet seamlessly.
const FOG_NIGHT = new T.Color(0.022, 0.03, 0.055), FOG_DUSK = new T.Color(0.80, 0.50, 0.33), FOG_DAY = new T.Color(0.56, 0.64, 0.74);
const ZEN_NIGHT = new T.Color(0.002, 0.004, 0.014), ZEN_DUSK = new T.Color(0.10, 0.14, 0.32), ZEN_DAY = new T.Color(0.07, 0.22, 0.52);
const GLOW_DUSK = new T.Color(1.0, 0.42, 0.15), GLOW_DAY = new T.Color(0.5, 0.42, 0.3);
const SUN_LOW = new T.Color(1.0, 0.62, 0.36), SUN_HIGH = new T.Color(1.0, 0.95, 0.88), MOON_C = new T.Color(0.55, 0.65, 1.0), NIGHT_AMB = new T.Color(0.16, 0.2, 0.32);
const tmpA = new T.Color(), tmpB = new T.Color();
function skyColors(day) {
  const w = sstep(0.55, 1, day), k = sstep(0, 0.38, day);
  tmpA.copy(FOG_DUSK).lerp(FOG_DAY, w); skyU.fogC.value.copy(FOG_NIGHT).lerp(tmpA, k);
  tmpA.copy(ZEN_DUSK).lerp(ZEN_DAY, w); skyU.zenC.value.copy(ZEN_NIGHT).lerp(tmpA, k);
  tmpA.copy(GLOW_DUSK).lerp(GLOW_DAY, w); skyU.glowC.value.copy(tmpA).multiplyScalar(k);
  return w;
}

// Reflections: PMREM from the sky plus a dark ground disc, so car paint reflects sky above and earth below.
const pmrem = new T.PMREMGenerator(gl);
const envScene = new T.Scene();
envScene.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), skyMat));
const envGroundMat = new T.MeshBasicMaterial({ color: 0x15140f, side: T.DoubleSide });
const envGround = new T.Mesh(new T.CircleGeometry(400, 32), envGroundMat);
envGround.rotation.x = -PI / 2; envGround.position.y = -6; envScene.add(envGround);
let envRT = null, envDay = -1, envOvc = 0;
function refreshEnv(day) {
  envGroundMat.color.setRGB(0.035, 0.034, 0.026).multiplyScalar(0.15 + day);
  const rt = pmrem.fromScene(envScene, 0, 0.1, 500);
  if (envRT) envRT.dispose(); envRT = rt; world.environment = rt.texture;
}

/* ---------- fallback procedural coupe (used until / unless a GLB loads) ---------- */
function shell(p, m, rows) {
  const v = [], idx = [];
  for (const [z, w, lo, hi] of rows) v.push(-w * 0.83, lo, z, -w, hi - 0.095, z, -w * 0.84, hi, z, w * 0.84, hi, z, w, hi - 0.095, z, w * 0.83, lo, z);
  for (let i = 1; i < rows.length; i++) for (let j = 0; j < 6; j++) { const a = (i - 1) * 6 + j, b = (i - 1) * 6 + (j + 1) % 6; idx.push(a, b, a + 6, b, b + 6, a + 6); }
  for (let j = 1; j < 5; j++) { idx.push(0, j, j + 1); const a = v.length / 3 - 6; idx.push(a, a + j + 1, a + j); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
  m.side = T.DoubleSide; return mesh(p, g, m, 0, 0, 0);
}
function coupe(p, m) {
  const root = group(p), body = group(root), wheels = [], pods = [];
  shell(body, m, [[-2.27, .88, .38, .56], [-1.64, 1.02, .32, .76], [-.73, 1.03, .31, .85], [.81, 1.06, .31, .84], [1.62, 1.08, .33, .86], [2.13, 1, .41, .80]]);
  shell(body, glass, [[-.88, .81, .78, .82], [-.31, .74, .82, 1.29], [.46, .72, .82, 1.32], [1.2, .88, .80, .87]]);
  box(body, m, 0, 1.30, .10, 1.29, .055, .79); box(body, black, 0, .57, 2.12, 1.89, .24, .09);
  for (const k of [-1, 1]) {
    box(body, tail, k * .66, .65, 2.175, .53, .13, .04); box(body, m, k * 1.05, .94, -.58, .26, .13, .21);
    const pod = group(body); pod.position.set(k * .68, .68, -1.7); box(pod, m, 0, 0, 0, .44, .13, .32); box(pod, white, 0, -.006, -.166, .36, .085, .018); pods.push(pod);
    for (const z of [-1.38, 1.36]) {
      const w = group(root); w.position.set(k * .96, .38, z);
      const tyre = mesh(w, cyl, rubber, 0, 0, 0, .365, .26, .365); tyre.rotation.z = PI / 2;
      const hub = mesh(w, cyl, alloy, k * .14, 0, 0, .25, .023, .25); hub.rotation.z = PI / 2;
      wheels.push(w);
    }
  }
  box(body, m, 0, 1.04, 1.79, 2.16, .095, .38); box(body, chrome, 0, .36, -2.28, 1.7, .07, .08); box(body, black, 0, .29, 0, 1.76, .08, 4.2);
  return { root, body, wheels, pods };
}
const car = coupe(world, paint), headlights = [], BODY_Y = 0.6;
car.body.position.y = BODY_Y; car.body.children.forEach(c => c.position.y -= BODY_Y);
for (const k of [-1, 1]) {
  const l = new T.SpotLight(0xffdfae, 0, 110, 0.36, 0.55, 1);
  car.root.add(l, l.target); l.position.set(k * 0.7, 0.77, -1.9); l.target.position.set(k * 2, -1.3, -50); headlights.push(l);
}

/* ================================================================== */
/*  Track                                                              */
/* ================================================================== */
const L = 64, N = 17, step = 4;
let POOL = QL.chunks;
let pruneAt = 0, knots = [], first = 0, seed = Math.random() * 500;
function angle(s) { return .54 * S(s / 165 + seed) + .31 * S(s / 79) + .88 * Math.tanh(2.6 * S(s / 212 + seed * .7)); }
function curv(s) { // d(angle)/ds
  const u = s / 212 + seed * .7, th = Math.tanh(2.6 * S(u));
  return .54 / 165 * C(s / 165 + seed) + .31 / 79 * C(s / 79) + .88 * (1 - th * th) * 2.6 * C(u) / 212;
}
function height(s) { return 11 * S(s / 160 + seed) + 4 * S(s / 77); }
function resetPath() { pruneAt = 0; first = -64; knots = [{ x: 0, z: 0 }]; lmaxCache = new Map(); kCache = new Map(); extend(1400); }
function extend(s) {
  while ((first + knots.length - 1) * step < s + 8) {
    const a = angle((first + knots.length - 0.5) * step), q = knots[knots.length - 1];
    knots.push({ x: q.x + step * S(a), z: q.z - step * C(a) });
  }
}
// Far from the road, lateral offsets are compressed on the inside of tight bends so terrain rows never fold over
// each other, and every row's far terrain is kept clear of other stretches of the winding road. (In the old version
// the 240 m ridge of one stretch could hang 40-60 m above the road of another — the "floating ground" bug.)
const D0 = 8;
let kCache = new Map();
function kRow(row, sg) { // max same-side curvature in a ±32 m window around grid row `row` (cached per row)
  const key = row * 2 + (sg > 0 ? 1 : 0); let k = kCache.get(key); if (k !== undefined) return k;
  k = 0; const s = row * step; for (let w = -32; w <= 32; w += 8) k = Math.max(k, sg * curv(s + w));
  kCache.set(key, k); return k;
}
function compressAbs(s, ad, sg) {
  const r0 = Math.floor(s / step), k = mix(kRow(r0, sg), kRow(r0 + 1, sg), s / step - r0);
  if (k < 1e-5) return ad;
  const e = ad - D0, m = Math.max(0.2, 0.85 - D0 * k);
  return D0 + e / (1 + e * k / m);
}
let lmaxCache = new Map();
// Is world point (x,z), lateral distance r from road position s, safely away from every *other* part of the road?
function roadClear(x, z, s, r) {
  const i0 = s / step - first, excl = (r * 1.3 + 20) / step, margin = 0.5 * r + 12, m2 = margin * margin;
  const lo = Math.max(0, Math.floor(i0 - 900 / step)), hi = Math.min(knots.length - 1, Math.ceil(i0 + 900 / step));
  for (let i = lo; i <= hi; i++) {
    if (Math.abs(i - i0) < excl) continue;
    const q = knots[i], dx = q.x - x, dz = q.z - z; if (dx * dx + dz * dz < m2) return false;
  }
  return true;
}
function clearAt(s, sg, ad) {
  const dd = compressAbs(s, ad, sg), c = point(s, 0, 0), a = angle(s);
  return roadClear(c.x + sg * dd * C(a), c.z + sg * dd * S(a), s, dd);
}
const LFREE = 1e4, RAYS = [24, 36, 52, 75, 105, 150, 200, 250];
// Largest allowed (world) lateral offset for terrain on one side of grid row `row`.
function lgrid(row, sg) {
  const key = row * 2 + (sg > 0 ? 1 : 0); let v = lmaxCache.get(key); if (v !== undefined) return v;
  const s = row * step; extend(s + 950);
  let okR = 20, failR = 0;
  for (const r of RAYS) { if (clearAt(s, sg, r)) okR = r; else { failR = r; break; } }
  if (failR) { let a = okR, b = failR; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (clearAt(s, sg, m)) a = m; else b = m; } v = compressAbs(s, a, sg); }
  else v = LFREE;
  lmaxCache.set(key, v); return v;
}
function lateral(s, d) {
  const ad = Math.abs(d); if (ad <= D0) return d;
  const sg = Math.sign(d); let dd = compressAbs(s, ad, sg);
  const r0 = Math.floor(s / step), w = s / step - r0, Lm = mix(lgrid(r0, sg), lgrid(r0 + 1, sg), w);
  if (Lm < LFREE) { const a0 = Math.max(D0, 0.6 * Lm); if (dd > a0 && Lm > a0) dd = a0 + (Lm - a0) * (1 - Math.exp(-(dd - a0) / (Lm - a0))); }
  return sg * dd;
}
function point(s, d = 0, y = 0) {
  const tt = s / step - first, i = cl(Math.floor(tt), 0, knots.length - 2), f = cl(tt - i, 0, 1), a = angle(s), q = knots[i], b = knots[i + 1], dd = lateral(s, d);
  return V(mix(q.x, b.x, f) + dd * C(a), height(s) + y, mix(q.z, b.z, f) + dd * S(a));
}

const limits = [-160, -68, -34, -17, -8, -6.2, -5.55, 5.55, 6.2, 8, 22, 65, 100, 135, 185, 240];
function elevation(s, j) { // terrain height (relative to the road) of column j
  switch (j) {
    case 0: return 77 + 19 * S(s / 68); case 1: return 47 + 12 * S(s / 41); case 2: return 23 + 9 * S(s / 25);
    case 3: return 10 + 4 * S(s / 18); case 4: return 1.3 + .9 * S(s / 12); case 9: return -1;
    case 10: return -20 + 5 * S(s / 32); case 11: return -59 + 12 * S(s / 69); case 12: return -50 + 10 * S(s / 53);
    case 13: return -34 + 18 * S(s / 87); case 14: return 4 + 22 * S(s / 71) + 8 * S(s / 23); case 15: return 28 + 24 * S(s / 96);
    default: return 0;
  }
}
const regionOf = n => ((n % 23) + 23) % 23;
const bridgeChunk = n => { const r = regionOf(n); return r === 10 || r === 11; };
function landY(s, j, bridge) { let h = elevation(s, j); if (bridge && j >= 4 && j <= 9) h -= 13; return height(s) + h - 0.11; }
// World height of the actual rendered surface (road or terrain triangles) at track coordinates (s, d).
function groundAt(s, d) {
  if (Math.abs(d) <= 5.55) return height(s);
  const i0 = Math.floor(s / step), s0 = i0 * step, s1 = s0 + step, w = (s - s0) / step, br = bridgeChunk(Math.floor(s0 / L));
  let j = 0; while (j < limits.length - 2 && d > limits[j + 1]) j++;
  const u = cl((d - limits[j]) / (limits[j + 1] - limits[j]), 0, 1);
  const y00 = landY(s0, j, br), y01 = landY(s0, j + 1, br), y10 = landY(s1, j, br), y11 = landY(s1, j + 1, br);
  return u + w <= 1 ? y00 + u * (y01 - y00) + w * (y10 - y00) : y11 + (1 - u) * (y10 - y11) + (1 - w) * (y01 - y11);
}
const groundRel = (s, d) => groundAt(s, d) - height(s);
// Lowest terrain point under a footprint of radius r (relative to the road height at s) — props sit on this.
function footMin(s, d, r) { return Math.min(groundAt(s, d), groundAt(s + r, d), groundAt(s - r, d), groundAt(s, d + r), groundAt(s, d - r)) - height(s); }

/* ---------- terrain / road materials ---------- */
const aN = vnoise(TS, TS, 7, 11), aH = new Float32Array(TS * TS);
for (let i = 0; i < aH.length; i++) aH[i] = aN[i] * 0.5 + hash(i * 0.71) * 0.5;
const aTex = canvasTex(TS, TS, (d, w, h) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, g = hash(i * 1.37); let v = 52 + aN[i] * 28 + g * 24; if (g > 0.985) v += 40;
    const worn = Math.exp(-Math.pow((x / w - 0.28) * 9, 2)) + Math.exp(-Math.pow((x / w - 0.72) * 9, 2)); v -= worn * 7;
    d.set([v, v, v * 1.03, 255], i * 4);
  }
}, true, [1, 6]);
{
  const x = aTex.x; x.globalAlpha = 0.55; x.strokeStyle = '#1c1c1d';
  for (let k = 0; k < 14; k++) {
    x.lineWidth = 0.6 + hash(k) * 1.2; x.beginPath(); let px = hash(k * 3.1) * TS, py = hash(k * 5.3) * TS; x.moveTo(px, py);
    for (let j = 0; j < 9; j++) { px += (hash(k * 9 + j) - 0.5) * 28; py += hash(k * 7 + j) * 18; x.lineTo(px, py); } x.stroke();
  }
  x.globalAlpha = 0.22; x.fillStyle = '#202022';
  for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(hash(k * 2.2) * TS, hash(k * 4.4) * TS, 10 + hash(k) * 30, 20 + hash(k * 1.5) * 50, hash(k * 8) * 3, 0, 7); x.fill(); }
  aTex.t.needsUpdate = true;
}
const asphalt = new T.MeshStandardMaterial({
  color: 0xd2d2d2, roughness: 1, metalness: 0, map: aTex.t, normalMap: normalFrom(aH, TS, TS, 3.5, [1, 6]),
  roughnessMap: canvasTex(TS, TS, (d, w, h) => { for (let i = 0; i < w * h; i++) { const v = 190 + aN[i] * 60 - hash(i * 1.37) * 45; d.set([v, v, v, 255], i * 4); } }, false, [1, 6]).t,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
});
asphalt.normalScale.set(0.5, 0.5);
const gN = vnoise(256, 256, 6, 21);
const groundTex = canvasTex(256, 256, (d, w) => { for (let i = 0; i < w * w; i++) { const v = 170 + gN[i] * 70 + hash(i * 0.9) * 22; d.set([v, v, v * 0.97, 255], i * 4); } }).t;
const groundN = normalFrom(gN, 256, 256, 6, [1, 1]);
const ground = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, map: groundTex, normalMap: groundN, vertexColors: true, side: T.DoubleSide });
asphalt.side = T.DoubleSide;

const dummy = new T.Object3D();
function inst(p, g, m, n, colors = false) {
  const o = new T.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.frustumCulled = false; o.count = 0;
  o.castShadow = true; o.receiveShadow = true;
  if (colors) { o.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); o.instanceColor.setUsage(T.DynamicDrawUsage); }
  p.add(o); return o;
}
function put(o, pos, sx, sy, sz, ry = 0, rz = 0, rx = 0, col = null) {
  if (o.count >= o.instanceMatrix.count) return;
  dummy.position.copy(pos); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
  if (col && o.instanceColor) { o.instanceColor.setXYZ(o.count, col.r, col.g, col.b); o.instanceColor.needsUpdate = true; }
  o.setMatrixAt(o.count++, dummy.matrix); o.instanceMatrix.needsUpdate = true;
}
function surface(width, material) {
  const g = new T.BufferGeometry(), n = N * width;
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3));
  const idx = [], uv = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < width; j++) {
    uv.push(j / (width - 1), i / (N - 1)); const a = i * width + j;
    if (i < N - 1 && j < width - 1) idx.push(a, a + 1, a + width, a + 1, a + width + 1, a + width);
  }
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new T.Mesh(g, material); m.receiveShadow = true; m.frustumCulled = true; world.add(m); return m;
}
const leaves = new T.MeshStandardMaterial({
  color: 0xffffff, roughness: 0.9, side: T.DoubleSide,
  map: canvasTex(128, 128, (d, w) => { for (let i = 0; i < w * w; i++) { const x = i % w, y = i / w | 0, v = 0.55 + 0.45 * hash(i * 0.31) * (0.6 + 0.4 * S(y * 0.5 + x * 0.2)); d.set([40 * v, 62 * v, 42 * v, 255], i * 4); } }).t,
});
const lineMat = new T.MeshStandardMaterial({ color: 0xd9d3c4, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
const water = new T.MeshPhysicalMaterial({ color: 0xcfe4e8, roughness: 0.15, transparent: true, opacity: 0.7 });

// Terrain colours: grass / dry meadow, rock on steep slopes, gravel shoulders, snow on high flat ground.
const CG = [new T.Color(0x56683a), new T.Color(0x6c7344), new T.Color(0x44562e)], CROCK = new T.Color(0x7d776f), CROCK2 = new T.Color(0x5e5953);
const CGRAV = new T.Color(0x86817a), CSNOW = new T.Color(0xeef1f5), CFOREST = new T.Color(0x2b3a24), CDRY = new T.Color(0x8a8452), cTmp = new T.Color();
const pA = V(), pB = V(), pC = V(), pD = V(), nTmp = V(), eA = V(), eB = V();
const gridBuf = new Float32Array((N + 2) * limits.length * 3);
function landPoint(out, s, j, br) { const p = point(s, limits[j], landY(s, j, br) - height(s)); return out.copy(p); }

const treeN = () => Math.round((mobile ? 64 : 96) * QL.dens), rockCount = () => Math.round((mobile ? 20 : 40) * QL.dens);
// Exact point on the rendered terrain at track coords (s, d): interpolates this chunk's own grid triangles, so props
// land exactly on the visible surface (point(s, d) is not linear in d between grid columns far from the road).
let gStart = 0; // start of the chunk whose grid is in gridBuf
const gi = (i, j) => ((i + 1) * limits.length + j) * 3;
const surf = (out, ss, dd) => {
  const G = gridBuf, W = limits.length, start = gStart;
  const fi = (ss - start) / step, i0 = cl(Math.floor(fi), -1, N - 1), w = cl(fi - i0, 0, 1);
  let j = 0; while (j < W - 2 && dd > limits[j + 1]) j++;
  const u = cl((dd - limits[j]) / (limits[j + 1] - limits[j]), 0, 1), q00 = gi(i0, j), q01 = gi(i0, j + 1), q10 = gi(i0 + 1, j), q11 = gi(i0 + 1, j + 1);
  for (let k = 0; k < 3; k++) out.setComponent(k, u + w <= 1 ? G[q00 + k] + u * (G[q01 + k] - G[q00 + k]) + w * (G[q10 + k] - G[q00 + k]) : G[q11 + k] + (1 - u) * (G[q10 + k] - G[q11 + k]) + (1 - w) * (G[q01 + k] - G[q11 + k]));
  return out;
};
// Lowest / highest terrain under a footprint of world radius r around (ss, dd) (9 samples).
const foot = (ss, dd, r) => {
  surf(pB, ss, dd + 0.5); surf(pC, ss, dd - 0.5); const kd = Math.max(0.05, Math.hypot(pB.x - pC.x, pB.z - pC.z));
  surf(pB, ss + 0.5, dd); surf(pC, ss - 0.5, dd); const ks = Math.max(0.05, Math.hypot(pB.x - pC.x, pB.z - pC.z));
  let lo = 1e9, hi = -1e9;
  for (let k = 0; k <= 8; k++) { const an = k * PI / 4, rr = k === 8 ? 0 : r; surf(pD, ss + rr / ks * Math.cos(an), dd + rr / kd * Math.sin(an)); lo = Math.min(lo, pD.y); hi = Math.max(hi, pD.y); }
  return [lo, hi];
};

// Collider of a rock / tunnel-wall instance, sized to its visible mesh: the exact cross-section of the rock's triangles
// between y0 and y1 above the road (the height band a car body occupies), as a convex polygon in road coordinates.
const CB = { y0: 0.06, y1: 1.55 }, hullPts = [];
function stoneHull(pos, sx, sy, sz, ry, s0) {
  const a = angle(s0), fx = S(a), fz = -C(a), rx = C(a), rz = S(a), c = point(s0, 0, 0), sl = (height(s0 + 1) - height(s0 - 1)) / 2;
  const cr = Math.cos(ry), sr = Math.sin(ry), P = ball.attributes.position.array, n = P.length / 3, T3 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3] * sx, y = P[i * 3 + 1] * sy, z = P[i * 3 + 2] * sz, qx = pos.x + x * cr + z * sr - c.x, qz = pos.z - x * sr + z * cr - c.z;
    const ss = qx * fx + qz * fz; T3[i * 3] = s0 + ss; T3[i * 3 + 1] = qx * rx + qz * rz; T3[i * 3 + 2] = pos.y + y - c.y - ss * sl;
  }
  hullPts.length = 0; const { y0, y1 } = CB;
  const add = (i) => { const h = T3[i * 3 + 2]; if (h >= y0 && h <= y1) hullPts.push([T3[i * 3], T3[i * 3 + 1]]); };
  const cut = (i, j, yc) => { const hi = T3[i * 3 + 2], hj = T3[j * 3 + 2]; if ((hi - yc) * (hj - yc) < 0) { const f = (yc - hi) / (hj - hi); hullPts.push([T3[i * 3] + (T3[j * 3] - T3[i * 3]) * f, T3[i * 3 + 1] + (T3[j * 3 + 1] - T3[i * 3 + 1]) * f]); } };
  for (let t0 = 0; t0 < n; t0 += 3) for (let e = 0; e < 3; e++) { const i = t0 + e, j = t0 + (e + 1) % 3; add(i); cut(i, j, y0); cut(i, j, y1); }
  if (hullPts.length < 3) return null;
  const H = hull2(hullPts); let s0m = 1e9, s1m = -1e9, d0m = 1e9, d1m = -1e9;
  for (let i = 0; i < H.length; i += 2) { s0m = Math.min(s0m, H[i]); s1m = Math.max(s1m, H[i]); d0m = Math.min(d0m, H[i + 1]); d1m = Math.max(d1m, H[i + 1]); }
  return { P: H, s0: s0m, s1: s1m, d0: d0m, d1: d1m };
}
// axis-aligned box in road coordinates (guard rail run) as a polygon; dc = centre line, for the "which side is the road" rule
function railRect(sa, sb, da, db) { return { P: new Float32Array([sa, da, sb, da, sb, db, sa, db]), s0: sa, s1: sb, d0: da, d1: db, dc: (da + db) / 2 }; }

function newChunk() {
  const p = group(world);
  return {
    n: NaN, grp: p, land: surface(limits.length, ground), road: surface(2, asphalt),
    tree: inst(p, cone, leaves, treeN() * 4 + 4, true), trunk: inst(p, cyl, wood, treeN() + 4), stone: inst(p, ball, rock, rockCount() + 70, true),
    rail: inst(p, cube, steel, 64), line: inst(p, cube, lineMat, 56), log: inst(p, cube, wood, 16), cap: inst(p, cone, roof, 3), fall: inst(p, cube, water, 8),
  };
}
let pool = Array.from({ length: POOL }, newChunk);
// Rebuilds the terrain chunk pool (new draw distance / density): frees every old buffer first.
function disposeChunk(o) {
  for (const m of [o.land, o.road]) { world.remove(m); m.geometry.dispose(); }
  for (const k of ['tree', 'trunk', 'stone', 'rail', 'line', 'log', 'cap', 'fall']) o[k].dispose();
  world.remove(o.grp);
}
function rebuildPool() { pool.forEach(disposeChunk); POOL = QL.chunks; pool = Array.from({ length: POOL }, newChunk); }
// Chunk lookup by index (the pool slot may hold another chunk while it is being refilled)
function chunkOf(n) { const o = pool[((n % POOL) + POOL) % POOL]; if (o.n !== n) fill(o, n); return o; }
const treeTint = new T.Color(), stoneTint = new T.Color();

function fill(o, n) {
  o.n = n; const start = n * L, rand = i => hash(n * 431 + i + seed), region = regionOf(n);
  o.bridge = bridgeChunk(n); o.tunnel = region === 18; o.barrier = o.bridge || o.tunnel || rand(124) > 0.38;
  o.obs = rand(126) > 0.57 && n > 0 ? { s: start + 34, d: rand(127) > 0.5 ? -4.5 : 4.7 } : null; o.hit = false; o.roof = new Set();
  o.cols = []; o.rects = []; o.posts = []; // solid props (rocks, tunnel walls), guard rails, knock-over marker posts
  for (const k of ['tree', 'trunk', 'stone', 'rail', 'line', 'log', 'cap', 'fall']) o[k].count = 0;
  const W = limits.length, lg = o.land.geometry, lpos = lg.attributes.position, lnor = lg.attributes.normal, lcol = lg.attributes.color, luv = lg.attributes.uv;
  // Land positions for rows -1..N (one extra row each side), computed once; normals come from neighbours.
  const G = gridBuf, gi = (i, j) => ((i + 1) * W + j) * 3;
  for (let i = -1; i <= N; i++) for (let j = 0; j < W; j++) { landPoint(pA, start + i * 4, j, o.bridge); const q = gi(i, j); G[q] = pA.x; G[q + 1] = pA.y; G[q + 2] = pA.z; }
  gStart = start;
  for (let i = 0; i < N; i++) {
    const s = start + i * 4;
    for (let j = 0; j < W; j++) {
      const k = i * W + j, q = gi(i, j); pA.set(G[q], G[q + 1], G[q + 2]);
      lpos.setXYZ(k, pA.x, pA.y, pA.z); luv.setXY(k, pA.x * 0.09, pA.z * 0.09 + pA.y * 0.05);
      // Analytic normal from neighbouring rows/columns: identical on both sides of a chunk seam (no lighting seams).
      const qa = gi(i + 1, j), qb = gi(i - 1, j), qc = gi(i, Math.min(W - 1, j + 1)), qd = gi(i, Math.max(0, j - 1));
      eA.set(G[qc] - G[qd], G[qc + 1] - G[qd + 1], G[qc + 2] - G[qd + 2]); eB.set(G[qa] - G[qb], G[qa + 1] - G[qb + 1], G[qa + 2] - G[qb + 2]);
      nTmp.crossVectors(eA, eB).normalize();
      lnor.setXYZ(k, nTmp.x, nTmp.y, nTmp.z);
      const ny = Math.abs(nTmp.y), h = elevation(s, j);
      cTmp.copy(CG[(hash(s * 0.13 + j * 1.7) * 3) | 0]);
      if (j >= 5 && j <= 8) cTmp.copy(CGRAV);
      if (j < 5 || j > 8) { // large-scale patches: dark forest and dry meadow, so big slopes are not one flat green
        const nz = 0.5 + 0.5 * S(s * 0.031 + j * 2.1) * S(s * 0.017 + j * 0.7 + 1.3), nd = 0.5 + 0.5 * S(s * 0.023 - j * 1.7);
        cTmp.lerp(CFOREST, sstep(0.58, 0.85, nz) * 0.85); cTmp.lerp(CDRY, sstep(0.7, 0.95, nd) * 0.6);
      }
      cTmp.lerp(hash(s * 0.21 + j) > 0.5 ? CROCK : CROCK2, sstep(0.82, 0.58, ny));
      cTmp.lerp(CSNOW, sstep(50, 74, h) * sstep(0.45, 0.72, ny));
      cTmp.multiplyScalar(0.86 + 0.22 * hash(s * 0.5 + j));
      lcol.setXYZ(k, cTmp.r, cTmp.g, cTmp.b);
    }
    for (let j = 0; j < 2; j++) { const p = point(s, j ? 5.55 : -5.55); o.road.geometry.attributes.position.setXYZ(i * 2 + j, p.x, p.y, p.z); }
    if (i === 16) break;
    const a = -angle(s + 2), pitch = Math.atan((height(s + 4) - height(s)) / 4);
    for (const k of [-1, 1]) put(o.line, point(s + 2, k * 5.27, 0.018), 0.09, 0.025, 4.06, a, 0, pitch);
    if (i % 2 === 0) put(o.line, point(s + 1.25, 0, 0.023), 0.12, 0.025, 2.55, a, 0, pitch);
    if (o.barrier) { put(o.rail, point(s + 2, 5.96, 0.82), 0.14, 0.19, 4.14, a, 0, pitch); if (i % 2 === 0) put(o.rail, point(s, 5.96, 0.44), 0.13, 0.9, 0.17, a); }
    if (o.bridge) { put(o.rail, point(s + 2, -5.9, 0.82), 0.13, 0.18, 4.15, a, 0, pitch); if (i % 4 === 0) put(o.log, point(s, 0, -9), 1.8, 18, 1.8, a); }
    if (o.tunnel && i % 2 === 0) { // tunnel: side walls reach down into the ground (no gap under them), roof rests on them
      for (const [dw, sxw] of [[-6.9, 2.3], [7, 2.2]]) {
        const top = height(s + 4) + 3 + 0.82 * 5.8, lo = foot(s + 4, dw, 2.6)[0] - 0.4, sy = (top - lo) / 1.64, pw = point(s + 4, dw, 0); pw.y = (top + lo) / 2;
        put(o.stone, pw, sxw, sy, 7, a); const h = stoneHull(pw, sxw, sy, 7, a, s + 4); if (h) o.cols.push(h);
      }
      o.roof.add(o.stone.count); put(o.stone, point(s + 4, 0, 8.1), 11, 2.5, 8, a);
    }
  }
  luv.needsUpdate = true; lpos.needsUpdate = true; lnor.needsUpdate = true; lcol.needsUpdate = true; lg.computeBoundingSphere();
  const rg = o.road.geometry; rg.attributes.position.needsUpdate = true; rg.computeVertexNormals(); rg.computeBoundingSphere();

  // guard rails: beam 0.14 m thick centred at d = 5.96 (right) / -5.9 (bridge, left), running the whole chunk (+ beam overhang)
  if (o.barrier) o.rects.push(railRect(start - 0.07, start + L + 0.07, 5.96 - 0.07, 5.96 + 0.07));
  if (o.bridge) o.rects.push(railRect(start - 0.075, start + L + 0.075, -5.9 - 0.065, -5.9 + 0.065));
  // Trees: trunk base on the lowest rendered ground under the trunk, sunk a little; cones stacked on the trunk.
  for (let i = 0, nT = treeN(); i < nT; i++) {
    const rj = rand(i * 7 + 1), s = start + rand(i * 7) * 64, j = rj < 0.36 ? 2 : rj < 0.7 ? 10 : rj < 0.85 ? 12 : 13, d = mix(limits[j], limits[j + 1], rand(i * 7 + 2));
    const tH = 3 + rand(i * 7 + 3) * 6, a = rand(i * 7 + 4) * 6, g = foot(s, d, tH * 0.05 + 0.3)[0] - 0.2, c0 = surf(pA, s, d);
    treeTint.setRGB(0.8 + rand(i * 7 + 5) * 0.4, 0.85 + rand(i * 7 + 6) * 0.3, 0.8 + rand(i * 7 + 5) * 0.25);
    c0.y = g + tH * 0.25; put(o.trunk, c0, tH * 0.035, tH * 0.5, tH * 0.035);
    for (let k = 0; k < 4; k++) { c0.y = g + tH * (0.39 + k * 0.17); put(o.tree, c0, tH * (0.25 - k * 0.05), tH * (0.42 - k * 0.05), tH * (0.25 - k * 0.05), a + k, 0, 0, treeTint); }
  }
  // Boulders beside the road (valley side included): centred on the exact surface, resting on the lowest ground under
  // their whole footprint; boulders that would hang off a slope steeper than they are tall are skipped.
  for (let i = 0, nR = rockCount(); i < nR; i++) {
    const s2 = start + rand(i * 11 + 500) * 64, side = rand(i * 11 + 501) < 0.5 ? -1 : 1;
    const sc = 0.25 + rand(i * 11 + 503) * 1.1, sx = sc * (1 + rand(i)), sz = sc * (1 + rand(i + 7)), sy = sc * 0.8;
    const d2 = side * Math.max(6.9 + rand(i * 11 + 502) * 9, 6.25 + Math.max(sx, sz) * 1.3); // never poking out onto the asphalt
    const [lo, hi] = foot(s2, d2, Math.max(sx, sz) * 1.05);
    if (hi - lo > sy * 6) continue; // would be an invisible sliver in a cliff
    stoneTint.setScalar(0.8 + rand(i * 11 + 505) * 0.35);
    const c0 = surf(pA, s2, d2); c0.y = lo + sy * 0.08;
    put(o.stone, c0, sx, sy, sz, rand(i * 11 + 504) * 6, 0, 0, stoneTint);
    if (Math.abs(d2) - Math.max(sx, sz) * 1.3 < 9.5) { const h = stoneHull(c0, sx, sy, sz, rand(i * 11 + 504) * 6, s2); if (h && Math.min(Math.abs(h.d0), Math.abs(h.d1)) < 9.5) o.cols.push(h); }
  }
  for (let i = 0; i < N - 1; i += 3) for (const k of [-1, 1]) if (!(o.barrier && k > 0)) {
    const ps = start + i * 4, pd = k > 0 ? 6.25 : -6.45; o.posts.push({ s: ps, d: pd, i: o.rail.count, up: true });
    put(o.rail, point(ps, pd, 0.45), 0.09, 0.9, 0.09, -angle(ps));
  }
  if (o.obs) {
    const po = point(o.obs.s, o.obs.d, 0.47), ry = rand(13) * 6; put(o.stone, po, 1.08, 0.96, 1.16, ry);
    o.obs.h = stoneHull(po, 1.08, 0.96, 1.16, ry, o.obs.s); if (o.obs.h) o.cols.push(o.obs.h);
    o.obs.inner = o.obs.h ? (o.obs.d > 0 ? o.obs.h.d0 : -o.obs.h.d1) : Math.abs(o.obs.d) - 1.5; // closest the rock gets to the centre line
  }
  if (region === 5) { // hut
    const sH = start + 22, g = foot(sH, -11, 3.8)[0] - height(sH), p = point(sH, -11, g + 1.4);
    put(o.log, p, 4.8, 3.2, 6, -angle(sH)); p.y += 2.45; put(o.cap, p, 4.9, 2.8, 4.9, PI / 4 - angle(sH));
  }
  if (region === 14) { // a mountain stream cascading down the valley slope, lying on the terrain (was a free-standing column)
    const sW = start + 24, ds = [8.6, 12, 16, 20, 25, 31, 38, 46, 56];
    for (let k = 0; k + 1 < ds.length && o.fall.count < 8; k++) {
      surf(pB, sW, ds[k]); surf(pC, sW, ds[k + 1]); pB.y += 0.1; pC.y += 0.1;
      dummy.position.copy(pB).add(pC).multiplyScalar(0.5); dummy.scale.set(2.6 - k * 0.12, 0.12, pB.distanceTo(pC) + 0.6); dummy.lookAt(pC); dummy.updateMatrix();
      o.fall.setMatrixAt(o.fall.count++, dummy.matrix); o.fall.instanceMatrix.needsUpdate = true;
    }
  }
}

/* ---------- weather: clear / rain / snow / fog (+ auto = random per run) ----------
   Rain streaks and snow flakes are one GPU-animated buffer each (positions wrap in a box that follows the camera, nothing
   is updated on the CPU), built only while needed and disposed when the weather changes; their count follows the
   graphics setting. Wet road = darker, glossier asphalt; snow = white on up-facing ground; both cut tyre grip. */
const WX_KINDS = ['auto', 'clear', 'rain', 'snow', 'fog'];
let wxSet = WX_KINDS.includes(localStorage.getItem('pass86weather')) ? localStorage.getItem('pass86weather') : 'clear';
let wxNow = wxSet === 'auto' ? 'clear' : wxSet; // the weather actually shown
const WX = { rain: 0, snow: 0, fog: 0 }; // smoothed amounts 0..1
const wxU = { uT: { value: 0 }, uCam: { value: V() }, uBox: { value: V(36, 20, 36) }, uCol: { value: new T.Color() }, uOp: { value: 0 }, uPx: { value: 1 } };
let wxObj = null, wxKind = '', wxCount = 0;
function wxBuild(kind) {
  if (wxObj) { world.remove(wxObj); wxObj.geometry.dispose(); wxObj.material.dispose(); wxObj = null; }
  wxKind = kind; if (kind !== 'rain' && kind !== 'snow') return;
  const q = qLevel(), n = Math.round((kind === 'rain' ? { low: 700, medium: 1400, high: 2400 } : { low: 900, medium: 1800, high: 3000 })[q] * (mobile ? 0.7 : 1));
  wxCount = n; const g = new T.BufferGeometry();
  if (kind === 'rain') { // a streak = 2 vertices (top / bottom) sharing one random seed
    const P = new Float32Array(n * 6), E = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); P.set([x, y, z, x, y, z], i * 6); E[i * 2 + 1] = 1; }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('aEnd', new T.BufferAttribute(E, 1));
  } else { const P = new Float32Array(n * 3); for (let i = 0; i < P.length; i++) P[i] = Math.random(); g.setAttribute('position', new T.BufferAttribute(P, 3)); }
  const head = `uniform float uT,uOp,uPx;uniform vec3 uCam,uBox;varying float vA;
    vec3 place(vec3 s,float fall,float sway){vec3 p=s*uBox;float t=uT;
      p.x+=sin(t*1.1+s.y*40.)*sway; p.z+=cos(t*.9+s.x*40.)*sway*.7;
      vec3 w;w.y=uCam.y-uBox.y*.45+mod(p.y-fall*t-uCam.y,uBox.y);
      w.xz=uCam.xz-uBox.xz*.5+mod(p.xz+vec2(1.2,.6)*t*(fall>5.?1.:.4)-uCam.xz+uBox.xz*.5,uBox.xz);return w;}`;
  const frag = kind === 'rain'
    ? `uniform vec3 uCol;uniform float uOp;varying float vA;void main(){gl_FragColor=vec4(uCol,uOp*vA);}`
    : `uniform vec3 uCol;uniform float uOp;varying float vA;void main(){vec2 c=gl_PointCoord-.5;float a=smoothstep(.5,.15,length(c));gl_FragColor=vec4(uCol,uOp*vA*a);}`;
  const vert = kind === 'rain'
    ? head + `attribute float aEnd;void main(){vec3 w=place(position,13.,0.);w+=vec3(-.05,.55,-.03)*aEnd;
        vec4 mv=viewMatrix*vec4(w,1.);float d=-mv.z;vA=smoothstep(.6,2.5,d)*(1.-smoothstep(11.,17.,d));gl_Position=projectionMatrix*mv;}`
    : head + `void main(){vec3 w=place(position,1.25,.45);vec4 mv=viewMatrix*vec4(w,1.);float d=-mv.z;
        vA=smoothstep(.4,1.8,d)*(1.-smoothstep(12.,18.,d));gl_PointSize=clamp(uPx*.075/max(d,.1),1.,14.);gl_Position=projectionMatrix*mv;}`;
  const m = new T.ShaderMaterial({ uniforms: wxU, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, fog: false });
  wxObj = kind === 'rain' ? new T.LineSegments(g, m) : new T.Points(g, m); wxObj.frustumCulled = false; wxObj.renderOrder = 5; world.add(wxObj);
}
function wxSnap() { WX.rain = +(wxNow === 'rain'); WX.snow = +(wxNow === 'snow'); WX.fog = +(wxNow === 'fog'); }
function wxPick() { // auto: a new random weather for each run
  if (wxSet !== 'auto') { wxNow = wxSet; return; }
  const r = Math.random(); wxNow = r < 0.42 ? 'clear' : r < 0.67 ? 'rain' : r < 0.86 ? 'snow' : 'fog';
}
function applyWeather() {
  document.querySelectorAll('[data-wx]').forEach(b => b.classList.toggle('on', b.dataset.wx === wxSet));
  if (wxSet !== 'auto') wxNow = wxSet;
}
document.querySelectorAll('[data-wx]').forEach(b => b.onclick = () => {
  wxSet = b.dataset.wx; localStorage.setItem('pass86weather', wxSet); if (wxSet === 'auto') wxPick(); applyWeather();
  if (mode === 'run') toast(t('weatherNow', { w: t('w_' + wxNow) }), 1.4);
});
// snow on up-facing terrain: a small shader patch on the shared ground material
const snowU = { value: 0 };
ground.onBeforeCompile = sh => {
  sh.uniforms.uSnow = snowU;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUp=normal.y;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;varying float vUp;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.89,.93),uSnow*smoothstep(.45,.8,vUp));');
};
const ASPH_DRY = new T.Color(0xd2d2d2), ASPH_WET = new T.Color(0x7a7d82), ASPH_SNOW = new T.Color(0xe4e6ea), LEAF_C = new T.Color(0xffffff), LEAF_SNOW = new T.Color(0xdfe6ee), ROCK_SNOW = new T.Color(0xf2f4f8);
const OVC_GREY = new T.Color(), WX_FOGC = new T.Color();
// called every frame from draw(): eases the weather in and out, then adjusts sky, fog, light, road and particles
function weatherUpdate(dt, day) {
  const tr = wxNow === 'rain' ? 1 : 0, ts = wxNow === 'snow' ? 1 : 0, tf = wxNow === 'fog' ? 1 : 0, k = 1 - Math.exp(-dt * 0.8);
  WX.rain += (tr - WX.rain) * k; WX.snow += (ts - WX.snow) * k; WX.fog += (tf - WX.fog) * k;
  const want = WX.rain > 0.02 && tr ? 'rain' : WX.snow > 0.02 && ts ? 'snow' : (WX.rain > 0.02 ? 'rain' : WX.snow > 0.02 ? 'snow' : '');
  if (want !== wxKind) wxBuild(want);
  const ovc = Math.max(WX.rain, WX.snow * 0.85, WX.fog * 0.7);
  // sky / fog colours: overcast grey (whiter with snow and fog), at night just a little lighter than clear
  const lum = 0.08 + 0.55 * day; OVC_GREY.setRGB(lum * 0.92, lum * 0.95, lum);
  WX_FOGC.copy(OVC_GREY).multiplyScalar(1 + 0.35 * (WX.snow + WX.fog) * day);
  skyU.fogC.value.lerp(WX_FOGC, ovc * 0.85); skyU.zenC.value.lerp(OVC_GREY.multiplyScalar(0.7), ovc * 0.8); skyU.glowC.value.multiplyScalar(1 - 0.85 * ovc);
  skyU.ovc.value = ovc;
  world.fog.density = QL.fog * (1 + 1.3 * WX.rain + 1.6 * WX.snow + 5.5 * WX.fog);
  // road: dark and glossy when wet, pale with snow
  asphalt.color.copy(ASPH_DRY).lerp(ASPH_WET, WX.rain).lerp(ASPH_SNOW, WX.snow * 0.55);
  asphalt.roughness = 1 - 0.55 * WX.rain - 0.1 * WX.snow; asphalt.envMapIntensity = 1 + 1.4 * WX.rain;
  snowU.value = WX.snow; leaves.color.copy(LEAF_C).lerp(LEAF_SNOW, WX.snow * 0.55); rock.color.copy(LEAF_C).lerp(ROCK_SNOW, WX.snow * 0.3);
  if (wxObj) {
    wxU.uT.value = clock; wxU.uCam.value.copy(cam.position); wxU.uPx.value = innerHeight * gl.getPixelRatio();
    if (wxKind === 'rain') { wxU.uCol.value.setRGB(0.55, 0.6, 0.68).multiplyScalar(0.25 + 0.75 * day); wxU.uOp.value = 0.42 * WX.rain; }
    else { wxU.uCol.value.setRGB(0.95, 0.97, 1).multiplyScalar(0.35 + 0.65 * day); wxU.uOp.value = 0.9 * WX.snow; }
  }
  return ovc;
}
// tyre grip / traction / braking multipliers for the physics
const wxGrip = () => 1 - 0.16 * WX.rain - 0.38 * WX.snow, wxTrac = () => 1 - 0.06 * WX.rain - 0.3 * WX.snow, wxBrake = () => 1 - 0.18 * WX.rain - 0.42 * WX.snow;

/* ---------- game state ---------- */
resetPath();
let phaseRate = 0.009, carWheels = [], carSteer = [], beta = 0, yawRate = 0, camYaw = 0, traffic = [], spawnT = 3, models = {}, honkT = 0, camMode = 0;
let cp = 0, lastCp = 0, crashes = 0, runTime = 0, best = +localStorage.getItem('pass86best') || 0, tiltOn = false, tiltX = 0, tiltZero = 0;
let s = 0, d = 2.4, v = 0, lat = 0, heading = 0, steer = 0, steerMax = 0.6, roll = 0, pitch = 0, bob = 0, bv = 0, drop = 0, dropV = 0, falling = false, dist = 0, wreck = false;
const FV = { vs: 0, vd: 0, vy: 0, wr: 0, wp: 0, t: 0, still: 0 }; // tumbling-fall state
let phase = 0.48, clock = 0, mode = 'menu', paused = false, muted = localStorage.getItem('pass86mute') === '1', gear = 1, rpm = 900, shift = 0, hit = 0, keys = {};
let audio, master, A = null, aThr = 0, aSlip = 0, audioT = 0, suspendT = 0;
let tod = ['day', 'evening', 'night'].includes(localStorage.getItem('pass86tod')) ? localStorage.getItem('pass86tod') : 'day';

function updateWorld() {
  extend(s + 1000);
  if (s > pruneAt + 512) { // long runs: drop path knots and terrain caches far behind the car (keeps RAM flat)
    pruneAt = s; const r0 = Math.floor((s - 1600) / step);
    for (const mp of [kCache, lmaxCache]) for (const k of mp.keys()) if (Math.floor(k / 2) < r0) mp.delete(k);
    const cut = Math.floor((s - 2400) / step) - first; if (cut > 500) { knots.splice(0, cut); first += cut; }
  }
  const back = Math.cos(heading) * (v < -0.2 ? -1 : 1) < 0;
  // menu: chunks on both sides (the showroom camera looks around); never generate terrain before the track starts
  const base = Math.max(-3, Math.floor(s / L) - (mode === 'menu' ? Math.floor(POOL / 2) : back ? POOL - 4 : Math.max(2, Math.round(POOL / 5))));
  for (let j = base; j < base + POOL; j++) { const o = pool[(j % POOL + POOL) % POOL]; if (o.n !== j) fill(o, j); }
}

// Distant ridgelines travel with the camera; coloured with aerial perspective toward the fog colour.
const ranges = [];
for (let band = 0; band < 3; band++) {
  const positions = [], idx = [];
  for (let j = 0; j <= 160; j++) {
    const a = j / 160 * PI * 2, h = 38 + band * 24 + 44 * Math.abs(S(a * 7 + band)) + 24 * S(a * 17 + band) + 11 * S(a * 31), rad = 640 + band * 110;
    positions.push(rad * S(a), -140, rad * C(a), rad * S(a), h, rad * C(a));
    if (j) { const k = j * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(positions, 3)); g.setIndex(idx);
  const o = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0x647481, side: T.DoubleSide, fog: false, toneMapped: false }));
  o.frustumCulled = false; o.renderOrder = -5; world.add(o); ranges.push(o);
}
const RANGE_DAY = new T.Color(0.10, 0.13, 0.17), RANGE_NIGHT = new T.Color(0.006, 0.008, 0.014);
// Backdrop valley floor far below all terrain: wherever the terrain strip ends (track start, far edges, gaps kept
// between two stretches of road) you look down into a hazy valley instead of into empty sky.
const floorMat = new T.MeshStandardMaterial({ color: 0x3a4630, roughness: 1, map: groundTex });
const backdrop = new T.Mesh(new T.CircleGeometry(1450, 48), floorMat);
backdrop.rotation.x = -PI / 2; backdrop.frustumCulled = false; backdrop.receiveShadow = false; world.add(backdrop);
{ const tx = groundTex.clone(); tx.repeat.set(160, 160); tx.needsUpdate = true; floorMat.map = tx; }

const fogCv = document.createElement('canvas'); fogCv.width = fogCv.height = 64;
{ const fc = fogCv.getContext('2d'), fg = fc.createRadialGradient(32, 32, 0, 32, 32, 32); fg.addColorStop(0, '#ffffffc9'); fg.addColorStop(1, '#ffffff00'); fc.fillStyle = fg; fc.fillRect(0, 0, 64, 64); }
const soft = new T.CanvasTexture(fogCv);
const puffs = Array.from({ length: 36 }, () => { const o = new T.Sprite(new T.SpriteMaterial({ map: soft, transparent: true, depthWrite: false })); world.add(o); o.visible = false; return { o, life: 0 }; });
const mist = Array.from({ length: 9 }, () => { const o = new T.Sprite(new T.SpriteMaterial({ map: soft, color: 0xcab5a6, transparent: true, opacity: 0.13, depthWrite: false })); world.add(o); o.scale.set(100, 13, 1); return o; });

const marks = inst(world, cube, new T.MeshStandardMaterial({ color: 0x29282a, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 160);
let markAt = 0, trailTime = 0; marks.count = 160; marks.castShadow = false;
const ZERO = new T.Matrix4().makeScale(0, 0, 0);
function clearMarks() { for (let i = 0; i < 160; i++) marks.setMatrixAt(i, ZERO); marks.instanceMatrix.needsUpdate = true; }
clearMarks();
function effects(dt, slip) {
  trailTime -= dt;
  if (trailTime <= 0 && !falling && Math.abs(v) > 5 && (slip || Math.abs(d) > 5.4)) {
    trailTime = 0.045;
    for (const k of [-1, 1]) {
      const p = point(s - 1.4, d + k * 0.9, 0.039); dummy.position.copy(p); dummy.rotation.set(0, -angle(s) - heading, 0);
      dummy.scale.set(0.23, 0.018, Math.abs(v) * 0.052 + 0.1); dummy.updateMatrix(); marks.setMatrixAt(markAt++ % 160, dummy.matrix); marks.instanceMatrix.needsUpdate = true;
    }
    const q = puffs.find(q => q.life <= 0);
    if (q) { q.life = 1; q.o.visible = true; q.o.position.copy(point(s - 1.8, d, 0.4)); q.o.material.color.setHex(Math.abs(d) > 5.4 ? 0xbc9f80 : 0xc4c4bd); }
  }
  for (const q of puffs) if (q.life > 0) {
    q.life -= dt * 0.85; q.o.position.y += dt * 1.2; q.o.position.x += dt * 0.8; q.o.scale.setScalar(2.8 - 2 * q.life);
    q.o.material.opacity = 0.34 * Math.max(0, q.life); q.o.visible = q.life > 0;
  }
}

/* ---------- audio (synthesised engine, wind, tyres, horn) ----------
   One fixed node graph is built once; afterwards only parameters move, smoothly (setTargetAtTime), ~30 times a
   second from the render loop (not per physics step). A limiter on the output stops clipping; the context is
   suspended while hidden / paused / in the menu and resumed on return. */
function sound() {
  if (audio) { if (audio.state !== 'running') audio.resume().catch(() => {}); return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    try { audio = new AC({ latencyHint: mobile ? 'playback' : 'balanced' }); } catch { audio = new AC(); }
    master = audio.createGain(); master.gain.value = 0;
    const lim = audio.createDynamicsCompressor();
    lim.threshold.value = -9; lim.knee.value = 4; lim.ratio.value = 14; lim.attack.value = 0.004; lim.release.value = 0.22;
    const out = audio.createGain(); out.gain.value = 0.85;
    master.connect(lim).connect(out).connect(audio.destination);
    const osc = (type, f) => { const o = audio.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const gn = v0 => { const g = audio.createGain(); g.gain.value = v0; return g; };
    const flt = (type, f, q) => { const x = audio.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    // engine: two slightly detuned saws (fixed detune — no jumps) + sine sub + a quiet triangle whine
    const e1 = osc('sawtooth', 30), e2 = osc('sawtooth', 30), sub = osc('sine', 15), wh = osc('triangle', 90); e2.detune.value = 8;
    const lp = flt('lowpass', 500, 0.8), eng = gn(0), gSub = gn(0.55), gWh = gn(0.035), g1 = gn(0.5), g2 = gn(0.32);
    e1.connect(g1).connect(lp); e2.connect(g2).connect(lp); lp.connect(eng); sub.connect(gSub).connect(eng); wh.connect(gWh).connect(eng); eng.connect(master);
    // one looping noise source feeds wind, tyre squeal, impacts and the valley ambience
    const len = audio.sampleRate * 2, buf = audio.createBuffer(1, len, audio.sampleRate), arr = buf.getChannelData(0);
    let b0 = 0; for (let i = 0; i < len; i++) { b0 = 0.6 * b0 + 0.4 * (Math.random() * 2 - 1); arr[i] = b0 * 1.6; }
    for (let i = 0; i < 256; i++) { const w = i / 256; arr[i] *= w; arr[len - 1 - i] *= w; } // no click at the loop point
    const src = audio.createBufferSource(); src.buffer = buf; src.loop = true; src.start();
    const branch = (type, f, q) => { const x = flt(type, f, q), g = gn(0); src.connect(x).connect(g).connect(master); return g; };
    A = { e1, e2, sub, wh, lp, eng, wind: branch('lowpass', 700, 0.5), skid: branch('bandpass', 1300, 2.2), impact: branch('lowpass', 260, 0.7), amb: branch('lowpass', 380, 0.5) };
    A.amb.gain.value = 0.02; A.rain = branch('highpass', 2600, 0.5); A.rainLo = branch('bandpass', 700, 0.7);
  } catch { audio = null; A = null; }
}
function gain(node, val, tc = 0.07) { if (audio && node) node.gain.setTargetAtTime(val, audio.currentTime, tc); }
function soundOn() { return mode === 'run' && !paused && !wreck && !muted && !document.hidden; }
function setMaster() {
  if (!audio) return; const on = soundOn();
  gain(master, on ? 0.55 : 0, 0.06); clearTimeout(suspendT);
  if (on) { if (audio.state !== 'running') audio.resume().catch(() => {}); }
  else suspendT = setTimeout(() => { if (!soundOn() && audio.state === 'running') audio.suspend().catch(() => {}); }, 450);
}
function burst(node, peak, decay) { // click-free one-shot envelope on a gain node
  if (!audio || !node) return; const t0 = audio.currentTime, g = node.gain;
  g.cancelScheduledValues(t0); g.setValueAtTime(g.value, t0); g.setTargetAtTime(peak, t0, 0.006); g.setTargetAtTime(0, t0 + 0.06, decay);
}
// Engine/wind/tyre parameters: called from the render loop, throttled to ~30 Hz, all changes smoothed.
function audioUpdate(dt) {
  if (!A || mode !== 'run' || paused) return;
  audioT -= dt; if (audioT > 0) return; audioT = 1 / 30;
  const t0 = audio.currentTime, gas = +(!!(keys.ArrowUp || keys.KeyW)) * (falling ? 0 : 1), f = cl(rpm, 700, 7400) / 60 * CAR.sound;
  aThr = mix(aThr, gas, 0.25);
  A.e1.frequency.setTargetAtTime(f * 1.5, t0, 0.05); A.e2.frequency.setTargetAtTime(f * 1.5, t0, 0.05);
  A.sub.frequency.setTargetAtTime(f * 0.75, t0, 0.05); A.wh.frequency.setTargetAtTime(f * 3, t0, 0.06);
  A.lp.frequency.setTargetAtTime(cl(260 + 1400 * aThr + rpm * 0.14, 200, 2600), t0, 0.08);
  gain(A.eng, falling ? 0.04 : 0.09 + 0.1 * aThr + rpm / 7200 * 0.04, 0.08);
  gain(A.wind, Math.min(0.1, 0.004 + v * v * 0.000016), 0.2);
  gain(A.skid, aSlip > 0 ? Math.min(0.13, 0.05 + aSlip * 0.08) : 0, aSlip > 0 ? 0.05 : 0.09);
  gain(A.rain, 0.07 * WX.rain, 0.4); gain(A.rainLo, 0.05 * WX.rain + 0.012 * WX.snow, 0.4); // rain on the car + muffled snowy hush
}
function bump(keep, strength = 1) {
  if (hit > 0) return; hit = 0.85; if (!keep) v *= 0.51; bv = 1.35;
  if (A) burst(A.impact, Math.min(1.1, 0.45 + 0.35 * strength), 0.09);
}
function honk(srcDist, vol, truck) {
  if (!audio || !soundOn()) return;
  const t0 = audio.currentTime, g = audio.createGain(), f = audio.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = truck ? 1100 : 2400; g.gain.value = 0; f.connect(g).connect(master);
  const dur = truck ? 0.9 : 0.32, reps = truck ? 1 : (Math.random() < 0.5 ? 2 : 1);
  for (let r = 0; r < reps; r++) { const tt = t0 + r * 0.42; g.gain.setTargetAtTime(vol * 0.5 / (1 + srcDist * 0.06), tt, 0.01); g.gain.setTargetAtTime(0, tt + dur, 0.03); }
  let last; for (const fr of truck ? [185, 233] : [392, 494]) { const o = audio.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr * (0.97 + Math.random() * 0.06); o.connect(f); o.start(t0); o.stop(t0 + reps * 0.42 + dur + 0.3); last = o; }
  last.onended = () => { try { f.disconnect(); g.disconnect(); } catch {} }; // free the horn's nodes
}

/* ---------- run lifecycle ---------- */
const TOD = { day: { phase: 1.45, rate: 0.0007 }, evening: { phase: 0.63, rate: 0.009 }, night: { phase: -1.1, rate: 0.009 } };
function resetRun() {
  cp = lastCp = crashes = runTime = 0; beta = yawRate = heading = 0; clearTraffic(); seed = Math.random() * 500; resetPath(); pool.forEach(o => o.n = NaN);
  s = dist = v = lat = heading = steer = roll = pitch = bob = bv = drop = dropV = clock = shift = hit = 0; d = 2.4; rpm = 900; gear = 1; falling = paused = wreck = false; camLift = 0; $('crashPanel').hidden = true; resetDents();
  phase = TOD[tod].phase; phaseRate = TOD[tod].rate; keys = {}; toastT = 0;
  if (mode === 'menu') { s = menuSpot(); d = -2.6; } // showroom spot: open, gently curving stretch away from the track start
  puffs.forEach(q => { q.life = 0; q.o.visible = false; }); clearMarks(); updateWorld(); draw(1, true);
}
function menuSpot() {
  let best = 480, bestScore = -1e9;
  for (let c = 320; c <= 1100; c += 16) {
    let open = 1e9; for (let r = -10; r <= 10; r += 2) open = Math.min(open, lgrid(Math.floor(c / step) + r, 1));
    const score = Math.min(open, 400) - 4000 * Math.abs(curv(c)) - (bridgeChunk(Math.floor(c / L)) || regionOf(Math.floor(c / L)) === 18 ? 500 : 0);
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}
function start() {
  wxPick(); wxSnap(); sound(); mode = 'run'; resetRun(); if (wxSet === 'auto') toast(t('weatherNow', { w: t('w_' + wxNow) }), 2);
  document.body.classList.remove('menu'); $('menu').hidden = true; $('pausePanel').hidden = true; setIcon($('pause'), 'pause');
  setMaster(); draw(1, true); wake();
}
function goMenu() {
  saveBest(); mode = 'menu'; paused = false; keys = {}; clearTouchKeys(); setMaster();
  resetRun(); mode = 'menu';
  document.body.classList.add('menu'); document.body.classList.remove('idle'); $('menu').hidden = false; $('pausePanel').hidden = true;
  updateBestLine(); $('startBtn').focus({ preventScroll: true });
}
function pause(force) {
  if (mode !== 'run' || wreck) return;
  paused = typeof force === 'boolean' ? force : !paused; keys = {}; clearTouchKeys();
  $('pausePanel').hidden = !paused; setIcon($('pause'), paused ? 'play' : 'pause'); setMaster();
  if (paused) { saveBest(); document.body.classList.remove('idle'); $('resumeBtn').focus({ preventScroll: true }); } else wake();
}
function saveBest() { localStorage.setItem('pass86best', best); }
function updateBestLine() { $('bestLine').textContent = best > 0 ? t('bestRecord', { km: (best / 1000).toFixed(2) }) : ''; }

/* ---------- messages ---------- */
let toastText = '', toastT = 0;
function toast(text, sec = 1.4) { toastText = text; toastT = sec; }
function updateMsg(dt) {
  toastT = Math.max(0, toastT - dt);
  const txt = mode !== 'run' || paused || wreck ? '' : falling ? t('falling') : hit > 0.48 ? t('crash') : toastT > 0 ? toastText : '';
  const el = $('msg'); if (txt) { if (el.textContent !== txt) el.textContent = txt; el.classList.add('show'); } else el.classList.remove('show');
}

/* ---------- controls & buttons ---------- */
const CAMS = ['camChase', 'camHood', 'camCine'];
function camCycle() { camMode = (camMode + 1) % 3; toast(t(CAMS[camMode]), 1.2); }
$('camb').onclick = camCycle;
function toggleMute() {
  muted = !muted; localStorage.setItem('pass86mute', muted ? '1' : '0'); setMaster(); refreshToggles();
  if (mode === 'run' && !paused) toast(t(muted ? 'soundOff' : 'soundOn'), 1);
}
$('mute').onclick = toggleMute; $('pSound').onclick = toggleMute;
function refreshToggles() {
  setIcon($('mute'), muted ? 'mute' : 'vol'); setIcon($('pSound'), muted ? 'mute' : 'vol');
  $('pSound').classList.toggle('on', !muted); $('tilt').classList.toggle('on', tiltOn);
  const fsOn = !!(document.fullscreenElement || document.webkitFullscreenElement); setIcon($('fs'), fsOn ? 'shrink' : 'expand');
}
function onTilt(e) {
  const o = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  tiltX = (o === 90 ? e.beta : o === -90 || o === 270 ? -e.beta : e.gamma) || 0;
  if (Number.isNaN(tiltZero)) tiltZero = cl(tiltX, -20, 20); // the way the phone is held when tilt is switched on = straight ahead
}
$('tilt').onclick = async () => {
  if (!tiltOn && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
  }
  tiltOn = !tiltOn;
  if (tiltOn) { addEventListener('deviceorientation', onTilt); tiltZero = NaN; } else removeEventListener('deviceorientation', onTilt);
  refreshToggles(); toast(t(tiltOn ? 'tiltOn' : 'tiltOff'), 1.4);
};
function toggleFS() {
  const dd = document, el = dd.documentElement;
  if (!(dd.fullscreenElement || dd.webkitFullscreenElement)) {
    const r = el.requestFullscreen || el.webkitRequestFullscreen;
    r && Promise.resolve(r.call(el, { navigationUI: 'hide' })).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch {} }).catch(() => {});
  } else (dd.exitFullscreen || dd.webkitExitFullscreen).call(dd);
}
$('fs').onclick = toggleFS;
document.addEventListener('fullscreenchange', () => { refreshToggles(); setTimeout(resize, 100); });
document.addEventListener('webkitfullscreenchange', () => { refreshToggles(); setTimeout(resize, 100); });
$('pause').onclick = () => pause();
$('resumeBtn').onclick = () => pause(false);
$('restartBtn').onclick = () => start();
$('menuBtn').onclick = goMenu;
$('cpBtn').onclick = () => respawn(); $('wRestartBtn').onclick = () => start(); $('wMenuBtn').onclick = goMenu;
$('homeBtn').onclick = goMenu;
$('startBtn').onclick = () => { if (isTouch && !document.fullscreenElement) toggleFS(); start(); };

document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'run' && !paused) pause(true); setMaster(); });
document.addEventListener('touchmove', e => { if (!e.target.closest('#menu,#pausePanel')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());

addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyH'].includes(e.code) && mode === 'run') e.preventDefault();
  if (mode === 'menu') { if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && document.activeElement?.tagName !== 'SUMMARY') { e.preventDefault(); start(); } return; }
  if (wreck) { // crash screen
    if (e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); respawn(); }
    else if (e.code === 'KeyR') start(); else if (e.code === 'Escape') goMenu();
    return;
  }
  if (!paused) keys[e.code] = true;
  if (e.repeat) return;
  if (e.code === 'KeyP' || e.code === 'Escape') pause();
  else if (e.code === 'KeyC') camCycle();
  else if (e.code === 'KeyF') toggleFS();
  else if (e.code === 'KeyM') toggleMute();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { if (mode === 'run' && !paused) pause(true); });
const touchBtns = document.querySelectorAll('[data-key]');
function clearTouchKeys() { touchBtns.forEach(b => b.classList.remove('on')); }
touchBtns.forEach(b => {
  b.onpointerdown = e => { e.preventDefault(); sound(); setMaster(); try { b.setPointerCapture(e.pointerId); } catch {} keys[b.dataset.key] = true; b.classList.add('on'); navigator.vibrate && navigator.vibrate(8); };
  b.onlostpointercapture = b.onpointerup = b.onpointercancel = () => { keys[b.dataset.key] = false; b.classList.remove('on'); };
});
let idleT;
function wake() {
  document.body.classList.remove('idle'); clearTimeout(idleT);
  if (!isTouch) idleT = setTimeout(() => { if (mode === 'run' && !paused) document.body.classList.add('idle'); }, 2500);
}
['mousemove', 'mousedown'].forEach(ev => addEventListener(ev, wake));

/* ---------- adaptive quality (keeps phones smooth) ---------- */
let fpsT = 0, fpsN = 0, quality = 2;
function adapt(dt) {
  if (qSet !== 'auto') return;
  fpsT += dt; fpsN++;
  if (fpsT > 2.5) {
    const fps = fpsN / fpsT; fpsT = fpsN = 0;
    if (fps < 44 && quality > 0) {
      quality--; pr = Math.max(0.75, pr * 0.78); gl.setPixelRatio(pr);
      if (quality === 0) setShadow(512);
      resize();
    }
  }
}

function setShadow(size) {
  const on = size > 0; sun.castShadow = gl.shadowMap.enabled = on;
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  sun.shadow.mapSize.set(on ? size : 512, on ? size : 512);
}
function applyQuality(q) {
  qSet = q; localStorage.setItem('pass86quality', q); const old = QL; QL = QP[qLevel()];
  quality = 2; fpsT = fpsN = 0; pr = Math.min(devicePixelRatio, QL.pr); gl.setPixelRatio(pr); resize();
  setShadow(QL.sh); world.fog.density = QL.fog; envDay = -1; if (wxKind) wxBuild(wxKind);
  if (old.chunks !== QL.chunks || old.dens !== QL.dens) { rebuildPool(); updateWorld(); }
  document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('on', b.dataset.q === qSet));
}
document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { applyQuality(b.dataset.q); if (mode === 'run' && !paused) toast(t('graphics') + ': ' + t('q_' + qSet), 1.2); });

/* ================================================================== */
/*  Car models                                                         */
/* ================================================================== */
let brakeMats = null;
// Lamps: an emissive lens plus an additive glow sprite at each corner. Traffic shares one set of materials;
// the player has its own so its brake lights can flare without lighting up every car on the road.
const glowCv = document.createElement('canvas'); glowCv.width = glowCv.height = 64;
{ const gc = glowCv.getContext('2d'), gg = gc.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(0.18, 'rgba(255,255,255,0.85)'); gg.addColorStop(0.45, 'rgba(255,255,255,0.22)'); gg.addColorStop(1, 'rgba(255,255,255,0)'); gc.fillStyle = gg; gc.fillRect(0, 0, 64, 64); }
const glowTex = new T.CanvasTexture(glowCv); glowTex.colorSpace = T.SRGBColorSpace; glowTex.userData.shared = true;
const lampGeo = new T.SphereGeometry(0.1, 12, 8); lampGeo.userData.shared = true;
function lampSet(front) {
  const lens = new T.MeshBasicMaterial({ color: front ? 0xfff4dc : 0xff2410, transparent: true, opacity: 0.35, toneMapped: false });
  const glow = new T.SpriteMaterial({ map: glowTex, color: front ? 0xffe6bf : 0xff1e0c, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, fog: true });
  lens.userData.shared = glow.userData.shared = true; return { lens, glow };
}
const LAMP_TR = lampSet(false), LAMP_TF = lampSet(true), LAMP_PR = lampSet(false), LAMP_PF = lampSet(true);
// cfg = [rear lamp height (fraction of body height), lamp x (fraction of half width), front lamp height fraction]
function addLamps(wrap, bx, cfg, rearSet, frontSet) {
  const [fy, fx, ffy] = cfg || [0.6, 0.78], h = bx.max.y - bx.min.y, hw = (bx.max.x - bx.min.x) / 2, sprites = [];
  for (const k of [-1, 1]) {
    for (const [front, set] of [[false, rearSet], [true, frontSet]]) {
      const y = bx.min.y + h * (front ? (ffy ?? fy * 0.82) : fy), z = front ? bx.min.z : bx.max.z, out = front ? -1 : 1, x = k * hw * (front ? Math.min(fx, 0.74) : fx);
      const lens = new T.Mesh(lampGeo, set.lens); lens.position.set(x, y, z - out * 0.05); lens.scale.set(1.5, 0.55, 0.5); lens.castShadow = false; wrap.add(lens);
      const sp = new T.Sprite(set.glow); sp.position.set(x, y, z + out * 0.12); sp.scale.setScalar(front ? 0.95 : 0.85); sp.userData.front = front; sp.castShadow = false; wrap.add(sp); sprites.push(sp);
    }
  }
  return sprites;
}
function lampLevels(night, braking) { // lenses only show at night (by day the model's own lamps do the job)
  LAMP_TR.glow.opacity = night * 0.95; LAMP_TR.lens.opacity = night * 0.8;
  LAMP_TF.glow.opacity = night * 0.9; LAMP_TF.lens.opacity = night * 0.8;
  LAMP_PR.glow.opacity = Math.max(night * 0.95, braking ? 0.8 : 0); LAMP_PR.lens.opacity = Math.max(night * 0.8, braking ? 0.6 : 0);
  LAMP_PF.glow.opacity = night * 0.9; LAMP_PF.lens.opacity = night * 0.8;
}
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
loader.setKTX2Loader(new KTX2Loader().setTranscoderPath('./lib/jsm/libs/basis/').detectSupport(gl));

// Physically based upgrade for the GLB materials: clear-coated paint, real glass, chrome, rubber.
function upgradeMaterial(mt, meshName) {
  const nm = ((mt.name || '') + ' ' + (meshName || '')).toLowerCase();
  mt.envMapIntensity = 1;
  const isLamp = /lamp|lens|light|led|projector|signal/.test(nm);
  if ((mt.transmission > 0 || /glass|window|windshield/.test(nm) || (mt.transparent && mt.opacity < 0.9)) && !/tail|red/.test(nm)) {
    mt.transmission = 0; mt.transparent = true; mt.depthWrite = false; mt.metalness = 0; mt.roughness = 0.04;
    if (isLamp) { mt.opacity = 0.28; }
    else {
      mt.map = null; mt.color.setRGB(0.035, 0.045, 0.055); mt.opacity = 0.62; mt.envMapIntensity = 1.6;
      if (mt.isMeshPhysicalMaterial) { mt.clearcoat = 1; mt.clearcoatRoughness = 0.02; mt.ior = 1.5; mt.specularIntensity = 1; }
    }
    mt.needsUpdate = true; return mt;
  }
  if (mt.isMeshPhysicalMaterial && mt.clearcoat > 0 || /paint|body_color/.test(nm)) {
    if (mt.isMeshPhysicalMaterial) { mt.clearcoat = 1; mt.clearcoatRoughness = 0.035; }
    if (!mt.roughnessMap) mt.roughness = Math.min(mt.roughness, 0.4);
    mt.envMapIntensity = 1.25; return mt;
  }
  if (mt.metalness > 0.85 || /chrome/.test(nm)) { if (!mt.roughnessMap) mt.roughness = Math.min(mt.roughness, 0.18); mt.envMapIntensity = 1.35; return mt; }
  if (/tyre|tire|rubber|void/.test(nm)) { mt.roughness = 0.9; mt.metalness = 0; mt.envMapIntensity = 0.5; return mt; }
  return mt;
}
// Hand-tuned materials for the Ferrari 458 (its source materials are all plain grey PBR defaults).
function ferrariMaterials(root) {
  const bodyM = new T.MeshPhysicalMaterial({ color: 0xa8070a, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 });
  const rimM = new T.MeshStandardMaterial({ color: 0xd8dadc, metalness: 1, roughness: 0.22, envMapIntensity: 1.3 });
  const glassM = new T.MeshPhysicalMaterial({ color: 0x0a0e12, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.6, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false });
  root.traverse(m => {
    if (!m.isMesh) return; const nm = m.name || '', mn = m.material?.name || '';
    if (nm === 'body') m.material = bodyM;
    else if (/^rim_/.test(nm) || nm === 'trim') m.material = rimM;
    else if (nm === 'glass') m.material = glassM;
    else {
      const mt = m.material.clone(); m.material = mt;
      if (mn === 'Tires') { mt.roughness = 0.92; mt.metalness = 0; mt.envMapIntensity = 0.4; }
      else if (mn === 'metal_chrome') { mt.metalness = 1; mt.roughness = 0.12; mt.envMapIntensity = 1.4; }
      else if (mn === 'metal_gray') { mt.metalness = 0.85; mt.roughness = 0.35; }
      else if (mn === 'Carbon_Fiber') { mt.color.setHex(0x1c1d20); mt.metalness = 0.3; mt.roughness = 0.35; }
      else if (/Glass/.test(mn)) { mt.transparent = true; mt.opacity = mn === 'Taillight_Glass' ? 0.85 : 0.35; mt.roughness = 0.05; mt.metalness = 0; mt.depthWrite = false; }
      else if (mn === 'Body_Color') { m.material = bodyM; }
      else { mt.roughness = Math.min(mt.roughness, 0.7); mt.metalness = Math.min(mt.metalness, 0.1); }
    }
  });
}
// Loads a car GLB, scales it to `len` metres, centres it and puts its wheels on y = 0.
// freeCPU: drop the CPU copy of vertex data after GPU upload (traffic models are never edited) — saves RAM on phones.
function loadModel(name, len, yaw, freeCPU = false) {
  return new Promise(res => loader.load('m/' + name + '.glb', g => {
    const o = g.scene, wrap = new T.Group(); o.rotation.y = yaw; wrap.add(o);
    if (name === 'ferrari458') ferrariMaterials(o);
    o.traverse(m => {
      if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true;
      if (m.material && name !== 'ferrari458') m.material = Array.isArray(m.material) ? m.material.map(x => upgradeMaterial(x, m.name)) : upgradeMaterial(m.material, m.name);
      for (const mt of Array.isArray(m.material) ? m.material : [m.material]) for (const k in mt) { const tx = mt[k]; if (tx && tx.isTexture) tx.anisotropy = Math.min(tx.anisotropy || 1, 4); }
    });
    // some models are authored at an angle (the Huracán sat 45° across the road in v4): find the yaw with the smallest
    // footprint rectangle and turn the model so its length runs along z
    const fix = alignYaw(wrap); if (fix) o.rotation.y += fix;
    // precise boxes: some models carry rotated nodes, whose loose boxes are far too big
    wrap.updateMatrixWorld(true);
    const bx = new T.Box3().setFromObject(wrap, true), sz = bx.getSize(V()); o.scale.multiplyScalar(len / sz.z); wrap.updateMatrixWorld(true); bx.setFromObject(wrap, true);
    const c = bx.getCenter(V()); o.position.x -= c.x; o.position.z -= c.z; o.position.y -= bx.min.y; wrap.updateMatrixWorld(true); bx.setFromObject(wrap, true);
    o.traverse(m => {
      if (!m.isMesh) return; const gm = m.geometry; gm.computeBoundingBox(); gm.computeBoundingSphere();
      if (freeCPU) for (const k in gm.attributes) { const at = gm.attributes[k]; if (!at.isInterleavedBufferAttribute) at.onUpload(function () { this.array = new this.array.constructor(0); }); }
    });
    res({ wrap, box: bx, name, foot: footprint(wrap) });
  }, undefined, () => res(null)));
}
function alignYaw(wrap) {
  wrap.updateMatrixWorld(true); const xs = [], zs = [], q = V(); let total = 0;
  wrap.traverse(m => { if (m.isMesh && m.geometry.attributes.position) total += m.geometry.attributes.position.count; });
  const stride = Math.max(1, Math.floor(total / 30000));
  wrap.traverse(m => {
    if (!m.isMesh || !m.geometry.attributes.position) return; const pa = m.geometry.attributes.position;
    for (let i = 0; i < pa.count; i += stride) { q.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); xs.push(q.x); zs.push(q.z); }
  });
  const area = b => { const c = Math.cos(b), s0 = Math.sin(b); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < xs.length; i++) { const x = xs[i] * c + zs[i] * s0, z = -xs[i] * s0 + zs[i] * c; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    return [(x1 - x0) * (z1 - z0), x1 - x0, z1 - z0]; };
  let best = 0, ba = area(0)[0];
  for (let k = -44; k <= 45; k++) { const b = k * PI / 180, a = area(b)[0]; if (a < ba - 1e-9) { ba = a; best = b; } }
  for (let k = -10; k <= 10; k++) { const b = best + k * PI / 1800, a = area(b)[0]; if (a < ba - 1e-9) { ba = a; best = b; } }
  const [, w, l] = area(best); if (w > l) best += best > 0 ? -PI / 2 : PI / 2; // length along z
  // Ry(b) maps (x, z) -> (x cos b + z sin b, -x sin b + z cos b), the same rotation area() tested
  return Math.abs(best) > 0.6 * PI / 180 ? best : 0;
}
// Real collision footprint of a car model: half length / half width of every vertex between 6 cm and 1.55 m above the
// ground (body, bumpers, mirrors), so the collision box matches what is drawn.
function footprint(wrap) {
  wrap.updateMatrixWorld(true); let hl = 0, hw = 0, hwLow = 0; const q = V();
  wrap.traverse(m => {
    if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return; const pa = m.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      q.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); if (q.y < 0.06 || q.y > 1.55) continue;
      hw = Math.max(hw, Math.abs(q.x)); hl = Math.max(hl, Math.abs(q.z)); if (q.y < 0.98) hwLow = Math.max(hwLow, Math.abs(q.x));
    }
  });
  return { hl, hw, hwLow }; // hwLow: width below the mirrors (up to 0.98 m) — what can touch a guard rail (top at 0.92 m)
}
// Frees GPU/CPU memory of a model tree (geometries, materials, textures). Shared lamp materials are kept.
function disposeTree(root) {
  root.traverse(m => {
    if (!m.isMesh && !m.isSprite) return;
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    for (const mt of Array.isArray(m.material) ? m.material : [m.material]) {
      if (!mt || mt.userData.shared) continue;
      for (const k in mt) { const tx = mt[k]; if (tx && tx.isTexture && !tx.userData.shared) tx.dispose(); }
      mt.dispose();
    }
  });
}
// Player cars. len = model length (m), w = body width for collisions, pow/drag/top = engine, grip/steer = handling,
// roll/pitch/k/c/bump = suspension feel, sound = engine pitch factor, lamp = optional tail-lamp height/width fractions.
const CARS = [
  { id: 'ferrari458', name: '458 Italia', tag: 'Ferrari · 2009', yaw: 0, len: 4.53, w: 1.94, pow: 10.2, drag: .0145, top: 86, grip: 8, steer: .62, roll: .7, pitch: .7, k: 115, c: 13, bump: .5, sound: 1.35, lamp: [0.62, 0.78] },
  { id: 'f40', name: 'F40', tag: 'Ferrari · 1987', yaw: 0, len: 4.36, w: 1.97, pow: 9.6, drag: .015, top: 76, grip: 7.5, steer: .62, roll: .8, pitch: .8, k: 110, c: 13, bump: .6, sound: 1.25, lamp: [0.55, 0.72] },
  { id: 'huracan', name: 'Huracán GT3', tag: 'Lamborghini · 2019', yaw: 0, len: 4.55, w: 2.04, pow: 10.4, drag: .0142, top: 85, grip: 8.6, steer: .62, roll: .55, pitch: .6, k: 125, c: 14, bump: .45, sound: 1.5, lamp: [0.5, 0.72] },
  { id: 'urus', name: 'Urus', tag: 'Lamborghini · 2018', yaw: 0, len: 5.11, w: 2.02, pow: 9.4, drag: .016, top: 84, grip: 7.6, steer: .6, roll: 1.1, pitch: 1.0, k: 80, c: 9, bump: .8, sound: 1.1, lamp: [0.62, 0.74] },
  { id: 'porsche911', name: '911 Carrera 4S', tag: 'Porsche · 2013', yaw: 0, len: 4.49, w: 1.85, pow: 9.3, drag: .0148, top: 82, grip: 8.1, steer: .62, roll: .8, pitch: .8, k: 105, c: 12, bump: .6, sound: 1.3, lamp: [0.6, 0.74] },
  { id: 'porsche930', name: '911 Turbo', tag: 'Porsche 930 · 1975', yaw: 0, len: 4.29, w: 1.78, pow: 8.6, drag: .0155, top: 72, grip: 6.8, steer: .6, roll: 1.0, pitch: 1.0, k: 90, c: 10, bump: .8, sound: 1.15, lamp: [0.55, 0.74], paint: 0xe9e6dc },
];
function savedCar() {
  const v0 = localStorage.getItem('pass86car');
  return CARS.find(c => c.id === v0) || CARS[0];
}
let CAR = savedCar(), playerModels = {}, playerWrap = null;
function drawPicker() {
  const host = $('cars'); host.innerHTML = '';
  CARS.forEach(c => {
    const b = document.createElement('button'); b.className = 'car' + (c === CAR ? ' sel' : ''); b.setAttribute('aria-pressed', c === CAR);
    const bar = (lbl, f) => `<div class="bar" title="${lbl}"><i style="width:${Math.round(cl(f, 0.08, 1) * 100)}%"></i></div>`;
    const mp = Math.max(...CARS.map(q => q.pow)), mg = Math.max(...CARS.map(q => q.grip)), mt = Math.max(...CARS.map(q => q.top));
    b.innerHTML = `<span class="nm">${c.name}</span><span class="tag">${c.tag}</span><div class="bars">${bar(t('statPower'), c.pow / mp)}${bar(t('statGrip'), c.grip / mg)}${bar(t('statTop'), (c.top - 40) / (mt - 40))}</div>`;
    b.onclick = () => { CAR = c; localStorage.setItem('pass86car', c.id); drawPicker(); equip(); };
    host.append(b);
  });
}
// Wheels: '<wheel_FL>' style nodes (Ferrari models) or 'WheelFrontL' style (Concept GT). The latter are re-pivoted
// on their own centre so they spin without wobbling.
function findWheels(root) {
  const wheels = [], steerers = [], st = {}, alt = [];
  root.traverse(m => {
    const n = m.name || '';
    if (/^steer_F[LR]$/i.test(n)) st[n.slice(-2).toUpperCase()] = m;
    const q = /^wheel_(FL|FR|RL|RR)\d*$/i.exec(n); if (q) { m.userData.wk = q[1].toUpperCase(); wheels.push(m); } // (+n: extra axles, prep.mjs)
    const a = /^Wheel(Front|Rear)(L|R)$/.exec(n); if (a) { m.userData.wk = a[1][0] + a[2]; alt.push(m); }
  });
  root.updateMatrixWorld(true);
  for (const m of alt) { // re-pivot on the bounding-box centre
    const par = m.parent, b = new T.Box3().setFromObject(m, true), c = par.worldToLocal(b.getCenter(V())), pv = new T.Group();
    pv.name = 'pivot_' + m.name; pv.userData.wk = m.userData.wk; pv.position.copy(c); par.add(pv); m.position.sub(c); pv.add(m); wheels.push(pv);
  }
  wheels.forEach(w => { const k = w.userData.wk; if ((k === 'FL' || k === 'FR') && !st[k]) { w.rotation.order = 'YXZ'; steerers.push(w); } });
  for (const k in st) steerers.push(st[k]);
  // spin rate per metre travelled: rolling forward (-z) turns a wheel about -x at v / r. Each wheel spins about its
  // parent's x axis, so the sign comes from where that axis points; r = height of the hub above the ground (y = 0).
  root.updateMatrixWorld(true); const hub = V(), ax = V();
  wheels.forEach(w => { w.getWorldPosition(hub); ax.setFromMatrixColumn(w.parent.matrixWorld, 0).normalize(); w.userData.k = -Math.sign(ax.x || 1) / cl(hub.y, 0.22, 0.6); });
  return { wheels, steerers };
}

/* ---------- visible body damage: dents pushed into the player's mesh near each impact ---------- */
let dentList = [], dentT = 0, dentTotal = 0;
function prepDents(root) {
  const list = [], skip = new Set();
  root.traverse(m => { if (/^(pivot_|wheel_)/i.test(m.name || '')) m.traverse(x => skip.add(x)); });
  root.traverse(m => { if (m.isMesh && !skip.has(m) && !m.geometry.userData.shared && m.geometry.attributes.position) list.push({ m, orig: null }); });
  return list;
}
const dP = V(), dD = V(), dInv = new T.Matrix4(), dS = V();
// (x,y,z): impact point in car-body space (front is -z); (nx,nz): direction the panel is pushed; amt: metres
function dent(x, y, z, nx, nz, amt) {
  if (!dentList.length || dentT > 0 || dentTotal > 3.5) return; dentT = 0.22; amt = Math.min(amt, 0.2); dentTotal += amt;
  car.root.updateMatrixWorld(true); // root and every mesh below it, from the current pose
  const wp = car.body.localToWorld(V(x, y, z)), wd = V(nx, -0.15, nz).normalize().transformDirection(car.body.matrixWorld), R = 0.85;
  for (const e of dentList) {
    const m = e.m, g = m.geometry; m.updateMatrixWorld();
    dInv.copy(m.matrixWorld).invert(); dP.copy(wp).applyMatrix4(dInv); dS.setFromMatrixScale(m.matrixWorld); const sc = Math.max(dS.x, dS.y, dS.z) || 1, r = R / sc;
    if (g.boundingSphere && g.boundingSphere.center.distanceTo(dP) > g.boundingSphere.radius + r) continue;
    if (!e.orig) { // own, editable float copy of the positions (models may be quantised or shared)
      const pa = g.attributes.position, arr = new Float32Array(pa.count * 3);
      for (let i = 0; i < pa.count; i++) { arr[i * 3] = pa.getX(i); arr[i * 3 + 1] = pa.getY(i); arr[i * 3 + 2] = pa.getZ(i); }
      e.orig = arr.slice(); e.old = g; m.geometry = g.clone(); m.geometry.setAttribute('position', new T.BufferAttribute(arr, 3));
      const na = g.attributes.normal; // float normals too (quantised ones can't be re-accumulated)
      if (na) { const nr = new Float32Array(na.count * 3); for (let i = 0; i < na.count; i++) { nr[i * 3] = na.getX(i); nr[i * 3 + 1] = na.getY(i); nr[i * 3 + 2] = na.getZ(i); } e.onorm = nr.slice(); m.geometry.setAttribute('normal', new T.BufferAttribute(nr, 3)); }
    }
    const pa = m.geometry.attributes.position, a = pa.array, r2 = r * r; dD.copy(wd).transformDirection(dInv);
    const k0 = amt / sc; let hit = false; e.hits = (e.hits || 0);
    for (let i = 0; i < a.length; i += 3) {
      const ex = a[i] - dP.x, ey = a[i + 1] - dP.y, ez = a[i + 2] - dP.z, q = ex * ex + ey * ey + ez * ez; if (q > r2) continue;
      const w = 1 - Math.sqrt(q) / r, k = k0 * w * w * (0.75 + 0.5 * hash(i * 0.37));
      a[i] += dD.x * k; a[i + 1] += dD.y * k; a[i + 2] += dD.z * k; hit = true;
    }
    if (hit) { pa.needsUpdate = true; e.hits++; if (m.geometry.index && e.onorm) m.geometry.computeVertexNormals(); } // creases catch the light
  }
}
function resetDents() {
  dentTotal = 0;
  for (const e of dentList) if (e.orig && e.hits) { const pa = e.m.geometry.attributes.position; pa.array.set(e.orig); pa.needsUpdate = true; const na = e.m.geometry.attributes.normal; if (e.onorm && na) { na.array.set(e.onorm); na.needsUpdate = true; } e.hits = 0; }
}

async function equip() {
  const c = CAR; setStatus('loadingCar', { car: c.name });
  if (!(c.id in playerModels)) playerModels[c.id] = await loadModel(c.id, c.len, c.yaw ?? PI);
  const f = playerModels[c.id]; if (c !== CAR) return;
  if (!f) { delete playerModels[c.id]; setStatus('modelFail'); return; }
  car.body.children.forEach(x => x.visible = false); car.wheels.forEach(w => w.visible = false);
  if (playerWrap && playerWrap !== f.wrap) car.body.remove(playerWrap);
  // free the cars we are no longer showing (keeps RAM down on phones)
  for (const k in playerModels) if (k !== c.id && playerModels[k]) { const q = playerModels[k]; (q.dents || []).forEach(e => e.old && e.old.dispose()); disposeTree(q.wrap); delete playerModels[k]; }
  if (!f.ready) {
    const w = findWheels(f.wrap); f.wheels = w.wheels; f.steer = w.steerers;
    f.dents = prepDents(f.wrap);
    if (c.paint) f.wrap.traverse(m => { if (m.isMesh && m.material && /^paint$/i.test(m.material.name)) m.material.color.setHex(c.paint); });
    addLamps(f.wrap, f.box, c.lamp, LAMP_PR, LAMP_PF);
    f.brake = [];
    f.wrap.traverse(m => {
      if (m.isMesh && m.material && !m.material.userData.shared && /tail|rear_lamp|taillamp|lights_red|brakelight/i.test(m.material.name + ' ' + m.name)) {
        m.material = m.material.clone(); m.material.emissive = new T.Color(0xff1a0a); f.brake.push(m.material);
      }
    });
    f.ready = true;
  }
  playerWrap = f.wrap; car.body.add(playerWrap); playerWrap.visible = true; playerWrap.position.y = -0.02 - BODY_Y;
  if (f.foot && f.foot.hl > 1) carF = f.foot;
  carWheels = f.wheels; carSteer = f.steer; brakeMats = f.brake; dentList = f.dents; resetDents();
  setStatus('carReady', { car: c.name });
}

/* ================================================================== */
/*  Physics                                                            */
/* ================================================================== */
const ratios = [0, 3.19, 2.09, 1.54, 1.19, 0.94, 0.78];
/* ---------- collisions (road coordinates: s along the road, d to the right) ----------
   The player is an oriented box (half length HL, half width HW, yaw `heading` relative to the road). Contacts push the
   box out along the contact normal and only remove the velocity going *into* the obstacle (plus some friction), so the
   car slides along rails and other cars instead of sticking, and can always drive away. */
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
let wallT = 1; // time since the car last touched a wall / rail
// carF = the real footprint of the current model (see footprint()); body roll adds a little width at rail height.
let colHits = 0; // contacts resolved (test hook)
let carF = { hl: 2.27, hw: 1.0, hwLow: 1.0 }, LEGACY = false, lowBand = false; // lowBand: testing against a rail/post (below the mirrors) // LEGACY: v4 collision model (kept only for the before/after test)
const carHL = () => LEGACY ? CAR.len / 2 - 0.08 : carF.hl, carHW = () => LEGACY ? (CAR.w || 1.95) / 2 - 0.04 : (lowBand ? carF.hwLow : carF.hw) + Math.min(0.06, Math.abs(roll) * 0.3);
const tHL = c => c.t.fl || c.t.len / 2, tHW = c => c.t.fw || c.t.w / 2;
/* Separating-axis test: box (cs, cd, yaw, half length hl, half width hw) against a convex polygon P = [s0, d0, s1, d1, ...].
   Returns the overlap depth (0 = apart) and leaves in SAT the shortest direction (ns, nd) to push the box out.
   veto(ns, nd) can forbid a direction (a rail only ever pushes the car back to the side it came from). */
const SAT = { pen: 0, ns: 0, nd: 0 };
function satBox(cs, cd, yaw, hl, hw, P, veto) {
  const ch = Math.cos(yaw), sh = Math.sin(yaw), n = P.length; let best = 1e9, bs = 0, bd = 0;
  for (let ax = 0, na = 2 + n / 2; ax < na; ax++) {
    let as, ad;
    if (ax === 0) { as = ch; ad = sh; } else if (ax === 1) { as = -sh; ad = ch; } else {
      const k = (ax - 2) * 2, j = (k + 2) % n, es = P[j] - P[k], ed = P[j + 1] - P[k + 1], l = Math.hypot(es, ed); if (l < 1e-6) continue; as = -ed / l; ad = es / l;
    }
    const c = cs * as + cd * ad, r = hl * Math.abs(ch * as + sh * ad) + hw * Math.abs(-sh * as + ch * ad);
    let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i += 2) { const q = P[i] * as + P[i + 1] * ad; if (q < lo) lo = q; if (q > hi) hi = q; }
    const up = hi - (c - r), dn = (c + r) - lo; if (up <= 0 || dn <= 0) return 0;
    if (up < best && !(veto && veto(as, ad))) { best = up; bs = as; bd = ad; }
    if (dn < best && !(veto && veto(-as, -ad))) { best = dn; bs = -as; bd = -ad; }
  }
  if (best > 1e8) return 0; SAT.pen = best; SAT.ns = bs; SAT.nd = bd; return best;
}
function velSD() { const mv = heading + beta; return [v * Math.cos(mv), v * Math.sin(mv)]; }
function setVelSD(vs, vd) { // back to the (speed, slip angle) model
  const sp = Math.hypot(vs, vd); if (sp < 0.05) { v = 0; beta = 0; return; }
  const rel = wrapA(Math.atan2(vd, vs) - heading);
  if (Math.abs(rel) <= PI / 2) { v = sp; beta = cl(rel, -1.25, 1.25); } else { v = -sp; beta = cl(wrapA(rel - PI), -1.25, 1.25); }
  v = cl(v, -10, CAR.top);
}
// road-frame offset (rs, rd) from the car centre -> car-body coordinates (x right, z back)
function toBody(rs, rd) { const ch = Math.cos(heading), sh = Math.sin(heading); return [-rs * sh + rd * ch, -(rs * ch + rd * sh)]; }
// impulse response against something with inverse mass `invM` along s (0 = immovable); returns normal impact speed
function contact(ns, nd, rs, rd, otherVs, invMs, e = 0.18, mu = 0.22) {
  let [vs, vd] = velSD(); const rvs = vs - otherVs, rvd = vd, vn = rvs * ns + rvd * nd;
  if (vn >= 0) return 0;
  const k = 1 + invMs * ns * ns * 1.25, j = -(1 + e) * vn / k; vs += j * ns; vd += j * nd;
  const ts = -nd, td = ns, vt = (vs - otherVs) * ts + vd * td, jt = cl(-vt / (1 + invMs * ts * ts * 1.25), -mu * j, mu * j); vs += jt * ts; vd += jt * td;
  setVelSD(vs, vd);
  // spin from the off-centre hit (torque = r × J), gently
  yawRate += cl((rs * (j * nd + jt * td) - rd * (j * ns + jt * ts)) * 0.09, -1.1, 1.1);
  const imp = -vn;
  if (imp > 2.5) bump(true, imp / 9);
  if (imp > 2) { const [bx, bz] = toBody(rs, rd), [dx, dz] = toBody(ns, nd); dent(bx, 0.5 - BODY_Y, bz, dx, dz, 0.025 * imp); }
  return imp;
}
// a straight wall at d = face; side = +1 (wall on the right) / -1 (left). Never traps: position is pushed out by the box
// extent, which shrinks as the car turns away from the wall.
function wallContact(face, side) {
  const ext = carHL() * Math.abs(Math.sin(heading)) + carHW() * Math.abs(Math.cos(heading)), pen = (d + side * ext - face) * side;
  if (pen <= 0) return false;
  d -= side * pen; wallT = 0; colHits++;
  const rs = carHL() * Math.cos(heading) * Math.sign(Math.sin(heading) * side || 1) * (Math.abs(Math.sin(heading)) > 0.05 ? 1 : 0);
  contact(0, -side, rs, side * ext, 0, 0, 0.12, 0.16);
  v *= 1 - 0.012; // scraping
  return true;
}
// static round obstacle (boulder) at (cs, cd) with radius R
function rockContact(cs, cd, R) {
  const ch = Math.cos(heading), sh = Math.sin(heading), rs = cs - s, rd = cd - d;
  const fx = cl(rs * ch + rd * sh, -carHL(), carHL()), fy = cl(-rs * sh + rd * ch, -carHW(), carHW());
  const ps = fx * ch - fy * sh, pd = fx * sh + fy * ch, ds = rs - ps, dd = rd - pd, dist = Math.hypot(ds, dd);
  if (dist >= R) return false;
  let ns, nd; if (dist > 1e-4) { ns = -ds / dist; nd = -dd / dist; } else { ns = -Math.sign(rs) || -1; nd = 0; }
  s += ns * (R - dist); d += nd * (R - dist);
  contact(ns, nd, ps, pd, 0, 0, 0.15, 0.3); return true;
}
// v4: player box vs a road-aligned traffic box (kept for LEGACY comparison runs only)
function carContactV4(c) {
  const ch = Math.cos(heading), sh = Math.sin(heading), hl = carHL(), hw = carHW(), tl = c.t.len / 2, tw = c.t.w / 2;
  const cs = c.s - s, cd = c.lane - d; if (Math.abs(cs) > hl + tl + 1 || Math.abs(cd) > hl + tw + 1) return false;
  let best = 1e9, bn = null;
  for (const [as, ad] of [[1, 0], [0, 1], [ch, sh], [-sh, ch]]) {
    const rP = hl * Math.abs(ch * as + sh * ad) + hw * Math.abs(-sh * as + ch * ad), rT = tl * Math.abs(as) + tw * Math.abs(ad), dist = cs * as + cd * ad;
    const ov = rP + rT - Math.abs(dist); if (ov <= 0) return false;
    if (ov < best) { best = ov; bn = dist > 0 ? [-as, -ad] : [as, ad]; } // normal points from the traffic car to the player
  }
  const [ns, nd] = bn, mP = 1.3, mC = c.t.mass, share = mC / (mP + mC);
  s += ns * (best + 0.01) * share; d += nd * (best + 0.01) * share; c.s -= ns * (best + 0.01) * (1 - share); // traffic only moves along its lane
  // contact point ≈ the traffic box point closest to the player centre
  const ps = cl(-cs, -tl, tl) + cs, pd = cl(-cd, -tw, tw) + cd;
  const cvs = c.dir * c.speed, [vs0] = velSD(), imp = contact(ns, nd, ps, pd, cvs, 1 / mC * mP, 0.2, 0.2);
  if (imp > 0) {
    const [vs1] = velSD(), dvs = (vs1 - vs0) * mP / mC; c.speed = Math.max(0, (cvs - dvs) * c.dir);
    if (imp > 6.5 && !c.crashed) { c.crashed = true; c.yawOff = (Math.random() < 0.5 ? -1 : 1) * (c.t.len > 8 ? 0.03 : 0.15 + Math.min(0.3, imp * 0.02)); c.hit = 1; }
  }
  return true;
}

// ---- v5 solid world: rails, rocks, tunnel walls, marker posts, traffic — all against the car's real footprint ----
const vetoUp = (as, ad) => ad > 0.5, vetoDn = (as, ad) => ad < -0.5;
// the car corner(s) deepest along -n (contact point for the impulse / dent), relative to the car centre
function carSupport(ns, nd) {
  const ch = Math.cos(heading), sh = Math.sin(heading), hl = carHL(), hw = carHW(); let m = 1e9, ss = 0, sd = 0, c = 0;
  for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) m = Math.min(m, (a * hl * ch - b * hw * sh) * ns + (a * hl * sh + b * hw * ch) * nd);
  for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) {
    const rs = a * hl * ch - b * hw * sh, rd = a * hl * sh + b * hw * ch; if (rs * ns + rd * nd < m + 0.04) { ss += rs; sd += rd; c++; }
  }
  return [ss / c, sd / c];
}
function solid(P, veto, e, mu) {
  const pen = satBox(s, d, heading, carHL(), carHW(), P, veto); if (!pen) return 0;
  const ns = SAT.ns, nd = SAT.nd; s += ns * (pen + 0.002); d += nd * (pen + 0.002); wallT = 0; colHits++;
  const [rs, rd] = carSupport(ns, nd); contact(ns, nd, rs, rd, 0, 0, e, mu); return pen;
}
const near = (q, r) => q.s0 < s + r && q.s1 > s - r && q.d0 < d + r && q.d1 > d - r;
function collideWorld() {
  const r = Math.hypot(carF.hl, carF.hw) + 0.2; lowBand = true; let hit = wallContact(-6.3, -1); lowBand = false; // foot of the mountain (terrain starts rising here)
  for (let n = Math.floor((s - r) / L), n1 = Math.floor((s + r) / L); n <= n1; n++) {
    const o = chunkOf(n);
    lowBand = true;
    for (const q of o.rects) if (near(q, r) && solid(q.P, d < q.dc ? vetoUp : vetoDn, 0.12, 0.16)) { v *= 1 - 0.012; hit = true; }
    lowBand = false;
    for (const q of o.cols) if (near(q, r) && solid(q.P, null, 0.15, 0.3)) hit = true;
    lowBand = true; for (const p of o.posts) if (p.up && Math.abs(p.s - s) < r && Math.abs(p.d - d) < r) knockPost(o, p); lowBand = false;
  }
  return hit;
}
// marker posts are flexible: the car knocks them flat instead of driving through them
function knockPost(o, p) {
  const ch = Math.cos(heading), sh = Math.sin(heading), rs = p.s - s, rd = p.d - d;
  if (Math.abs(rs * ch + rd * sh) > carHL() + 0.05 || Math.abs(-rs * sh + rd * ch) > carHW() + 0.05) return;
  p.up = false; const [vs, vd] = velSD(), sp = Math.hypot(vs, vd) || 1;
  dummy.position.copy(point(p.s + vs / sp * 0.5, p.d + vd / sp * 0.5, 0.05)); dummy.rotation.set(PI / 2, -angle(p.s) - Math.atan2(vd, vs), 0, 'YXZ');
  dummy.scale.set(0.09, 0.9, 0.09); dummy.updateMatrix(); o.rail.setMatrixAt(p.i, dummy.matrix); o.rail.instanceMatrix.needsUpdate = true;
  v *= 0.985; if (A) burst(A.impact, 0.25, 0.08);
}
// polygon of a traffic car's box (it may be twisted by yawOff after a crash)
const tPoly = new Float32Array(8), tPoly2 = new Float32Array(8);
function trafficPoly(c, out = tPoly) {
  const y = -c.yawOff, ch = Math.cos(y), sh = Math.sin(y), hl = tHL(c), hw = tHW(c); let k = 0;
  for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { out[k++] = c.s + a * hl * ch - b * hw * sh; out[k++] = c.lane + a * hl * sh + b * hw * ch; }
  return out;
}
// player vs traffic car: push apart by mass share (the traffic car can be shoved along and across its lane), impulse with
// restitution + friction (slides past instead of sticking), torque from the off-centre hit.
function carContact(c) {
  if (LEGACY) return carContactV4(c);
  const hl = carHL(), hw = carHW(); if (Math.abs(c.s - s) > hl + tHL(c) + 1 || Math.abs(c.lane - d) > hl + tHW(c) + 1) return false;
  const pen = satBox(s, d, heading, hl, hw, trafficPoly(c)); if (!pen) return false;
  const ns = SAT.ns, nd = SAT.nd, mP = 1.3, mC = c.t.mass, share = mC / (mP + mC), q = pen + 0.005; colHits++;
  s += ns * q * share; d += nd * q * share; c.s -= ns * q * (1 - share); c.lane -= nd * q * (1 - share);
  const [rs, rd] = carSupport(ns, nd), cvs = c.dir * c.speed, [vs0] = velSD(), imp = contact(ns, nd, rs, rd, cvs, 1 / mC * mP, 0.2, 0.2);
  if (imp > 0) {
    const [vs1] = velSD(), dvs = (vs1 - vs0) * mP / mC; c.speed = Math.max(0, (cvs - dvs) * c.dir);
    if (imp > 6.5 && !c.crashed) { c.crashed = true; c.yawOff = (Math.random() < 0.5 ? -1 : 1) * (c.t.len > 8 ? 0.03 : 0.15 + Math.min(0.3, imp * 0.02)); c.hit = 1; }
  }
  return true;
}
// traffic against rails / rocks / walls and each other: pushed out, slowed (crashed cars stop)
function trafficWorld(c) {
  const n = Math.floor(c.s / L), r = Math.hypot(tHL(c), tHW(c)) + 0.3;
  for (let m = n - 1; m <= n + 1; m++) {
    const o = pool[((m % POOL) + POOL) % POOL]; if (o.n !== m) continue;
    for (const q of o.rects.concat(o.cols)) {
      if (!(q.s0 < c.s + r && q.s1 > c.s - r && q.d0 < c.lane + r && q.d1 > c.lane - r)) continue;
      const pen = satBox(c.s, c.lane, -c.yawOff, tHL(c), tHW(c), q.P, q.dc !== undefined ? (c.lane < q.dc ? vetoUp : vetoDn) : null); if (!pen) continue;
      c.s += SAT.ns * (pen + 0.003); c.lane += SAT.nd * (pen + 0.003); c.speed *= c.crashed ? 0 : 0.9;
    }
  }
  c.lane = cl(c.lane, -6.3 + tHW(c), 5.85 - tHW(c));
}
function trafficPair(a, b) {
  if (Math.abs(a.s - b.s) > tHL(a) + tHL(b) + 0.5 || Math.abs(a.lane - b.lane) > tHL(a) + tHW(b) + 0.5) return;
  const pen = satBox(a.s, a.lane, -a.yawOff, tHL(a), tHW(a), trafficPoly(b, tPoly2)); if (!pen) return;
  const k = b.t.mass / (a.t.mass + b.t.mass), q = pen + 0.003;
  a.s += SAT.ns * q * k; a.lane += SAT.nd * q * k; b.s -= SAT.ns * q * (1 - k); b.lane -= SAT.nd * q * (1 - k);
  const vm = Math.min(a.speed, b.speed); a.speed = b.speed = vm * 0.8;
}
// test hook: deepest overlap of the car's real footprint (no margins) with any solid right now
function penNow() {
  const hl = carF.hl, hw = carF.hw, r = Math.hypot(hl, hw) + 0.2, ext = hl * Math.abs(Math.sin(heading)) + carF.hwLow * Math.abs(Math.cos(heading));
  let m = Math.max(0, -6.3 - (d - ext)), what = m > 0 ? 'mountain' : '';
  if (falling) return { pen: 0, what: 'falling' };
  for (let n = Math.floor((s - r) / L), n1 = Math.floor((s + r) / L); n <= n1; n++) {
    const o = chunkOf(n);
    for (const q of o.rects) { const p = satBox(s, d, heading, hl, carF.hwLow, q.P); if (p > m) { m = p; what = 'rail'; } }
    for (const q of o.cols) if (near(q, r)) { const p = satBox(s, d, heading, hl, hw, q.P); if (p > m) { m = p; what = q === (o.obs && o.obs.h) ? 'roadRock' : 'rock/wall'; } }
  }
  for (const c of traffic) { const p = satBox(s, d, heading, hl, hw, trafficPoly(c)); if (p > m) { m = p; what = 'traffic'; } }
  return { pen: m, what };
}

function physics(dt) {
  const gas = +(!!(keys.ArrowUp || keys.KeyW)), brake = +(!!(keys.ArrowDown || keys.KeyS)), hand = !!keys.Space;
  let cmd = +(!!(keys.KeyD || keys.ArrowRight)) - +(!!(keys.KeyA || keys.ArrowLeft));
  const curve = (angle(s + 1) - angle(s - 1)) / 2, slope = (height(s + 1) - height(s - 1)) / 2;
  if (tiltOn) { // calibrated centre, dead-zone + progressive curve so small wrist movements stay precise
    const x = cl((tiltX - (tiltZero || 0)) / 22, -1, 1), ax = Math.abs(x);
    cmd = ax < 0.05 ? 0 : Math.sign(x) * Math.pow((ax - 0.05) / 0.95, 1.35);
  }
  let sp = Math.abs(v);
  // Speed-sensitive steering: quick at parking speeds, calmer at speed; recentres faster than it turns in.
  const rateIn = 2.4 + 10 / (1 + sp * 0.1), recentre = Math.abs(cmd) < Math.abs(steer) || cmd * steer < 0;
  steer = mix(steer, cmd, 1 - Math.exp(-(recentre ? rateIn * 1.8 : rateIn) * dt));
  const old = v; shift = Math.max(0, shift - dt); hit = Math.max(0, hit - dt); honkT -= dt; dentT -= dt;
  if (keys.KeyH && honkT <= 0) { honk(0, 1.2, false); honkT = 0.45; }
  if (!falling) {
    let acc = 0;
    if (gas) { if (v >= -0.5) acc += (shift ? 0 : 1) * (CAR.pow * wxTrac() / (1 + Math.max(v, 0) * CAR.drag)) * cl(1.2 - Math.abs(beta) * 0.8, 0.5, 1); else acc += 15; }
    if (brake) { if (v > 0.6) acc -= 13.5 * wxBrake(); else if (v > -9) acc -= 6 * wxTrac(); }
    if (hand) acc -= Math.sign(v) * 4;
    acc -= Math.sign(v) * (0.3 + 0.00125 * v * v); if (!gas && v > 1) acc -= rpm / 7000 * 0.9;
    acc -= 9.81 * slope * Math.cos(heading);
    v = cl(v + acc * dt, -10, CAR.top); if (!gas && !brake && Math.abs(v) < 0.35) v = 0; sp = Math.abs(v);
    // Max steering angle is limited by a lateral-acceleration budget, so full lock at 200 km/h is a lane change, not a
    // spin; at low speed the budget is a little larger and the lock wider, for tight hairpins and parking.
    const aLat = (12 + CAR.grip * 1.1) * (hand ? 1.5 : 1) * (1 + 0.75 * Math.exp(-sp / 9)) * wxGrip(); // wet / snowy road: less grip
    steerMax = Math.min(CAR.steer * (1 + 0.25 * Math.exp(-sp / 7)) / (1 + sp * 0.012), Math.atan(aLat * 2.45 / Math.max(1, v * v)));
    // against a wall the tyres scrub: steering still turns the car (and the tail can slide along the rail)
    const vEff = wallT < 0.1 && (gas || brake) && sp < 3 ? (v >= 0 && !(brake && v < 0.6) ? 3 : -3) : v;
    let yawT = Math.tan(steer * steerMax) * vEff / 2.45; if (hand && sp > 5) yawT *= 1.7;
    yawRate = mix(yawRate, yawT, 1 - Math.exp(-(hand ? 3 : 8 + 6 * Math.exp(-sp / 12)) * dt)); const dh = yawRate * dt; heading += dh; if (sp > 3) beta -= dh * (hand ? 0.95 : 0.55 * Math.min(1, sp / 14));
    const gripRate = (hand ? 1.1 : CAR.grip) * wxGrip() * wxGrip() * Math.sqrt(Math.max(0.2, 1 - Math.pow(cl(Math.abs(acc) / 15, 0, 1), 2)));
    beta *= Math.exp(-gripRate * dt * (0.4 + Math.min(1, sp / 8)) * (wallT < 0.1 ? 0.2 : 1)); wallT += dt; beta = cl(beta, -1.25, 1.25); if (sp < 1.5) beta *= Math.exp(-10 * dt);
    // substeps of <= 8 cm, each resolved against every solid: no tunnelling through a 14 cm rail even at 300 km/h
    let dsd = 0; const subs = LEGACY ? 1 : Math.max(1, Math.ceil(Math.abs(v) * dt / 0.08));
    for (let k = 0; k < subs; k++) {
      const h = dt / subs, mv = heading + beta; dsd = v * Math.cos(mv) / Math.max(0.77, 1 + d * curve); s += dsd * h; d += v * Math.sin(mv) * h; heading -= curve * dsd * h;
      if (!LEGACY && collideWorld()) collideWorld();
    }
    heading = wrapA(heading); lat = v * Math.sin(beta); dist += sp * dt;
    const n0 = Math.floor(s / L), o = chunkOf(n0); if (s < -200) { s = -200; v *= -0.25; bump(true); }
    if (!LEGACY) { // wholly beyond the rail line (came round its end on the shoulder): over the edge
      if (o.barrier && d - (carHL() * Math.abs(Math.sin(heading)) + carHW() * Math.abs(Math.cos(heading))) > 6.04) startFall(slope);
    } else wallContact(-6.62, -1); // mountain side
    if (LEGACY && o.barrier) {
      const ext = carHL() * Math.abs(Math.sin(heading)) + carHW() * Math.abs(Math.cos(heading));
      if (d - ext > 5.6) { // we are outside the rail where it starts: hit its end instead of being teleported through it
        const sb = (dsd >= 0 ? n0 * L - carHL() - 0.3 : (n0 + 1) * L + carHL() + 0.3); s = sb;
        const [vs, vd] = velSD(); setVelSD(-vs * 0.15, vd * 0.5); bump(true, 1); dent(0, 0.5 - BODY_Y, dsd >= 0 ? -2 : 2, 0, dsd >= 0 ? 1 : -1, 0.12);
      } else wallContact(5.86, 1); // guard rail
    }
    if (d > 7.5 && !o.barrier && !falling) startFall(slope);
    if (LEGACY && o.obs) rockContact(o.obs.s, o.obs.d, 1.15);
    roll = mix(roll, cl(yawRate * v * 0.011 * CAR.roll, -0.15 * CAR.roll, 0.15 * CAR.roll), 1 - Math.exp(-4 * dt));
    pitch = mix(pitch, cl((v - old) / dt * 0.009 * CAR.pitch, -0.1 * CAR.pitch, 0.075 * CAR.pitch), 1 - Math.exp(-5 * dt));
    bv += (-bob * CAR.k - bv * CAR.c + S(s * 2.6) * sp * 0.065 * CAR.bump) * dt; bob += bv * dt;
  } else fallStep(dt * 0.72); // a little slow-motion while tumbling into the valley
  if (!falling && s >= cp + 500) { cp += 500; lastCp = cp; toast(t('checkpoint', { n: cp / 500 }), 1.6); }
  if (dist > best) best = dist; runTime += dt;
  clock += dt; phase -= dt * phaseRate; updateWorld(); updTraffic(dt);
  if (v < -0.3) gear = 1;
  const target = Math.max(850, sp * ratios[gear] * 93 + gas * 300);
  if (!shift && target > 6550 && gear < 6) { gear++; shift = 0.19; } else if (!shift && target < 2350 && gear > 1) { gear--; shift = 0.14; }
  rpm = mix(rpm, Math.min(falling ? 1500 + gas * 4000 : target, 7200), 1 - Math.exp(-10 * dt));
  const slip = !falling && ((hand && sp > 7) || (Math.abs(beta) > 0.2 && sp > 6)); effects(dt, slip);
  aSlip = slip ? Math.min(1, Math.abs(beta) * 2 + (hand ? 0.4 : 0)) : 0;
}

/* ---------- over the edge: the car keeps flying, hits the slope, tumbles down to the valley floor ---------- */
function startFall(slope) {
  const [vs, vd] = velSD(); falling = true; FV.t = 0; FV.still = 0;
  FV.vs = vs; FV.vd = Math.max(2.5, vd); FV.vy = Math.abs(v) * slope * 0.5 + 0.6; dropV = 0;
  FV.wr = cl(vd * 0.18, 0.4, 2.2) ; FV.wp = (Math.random() - 0.5) * 0.6;
}
function fallStep(dt) {
  FV.t += dt; FV.vy -= 9.81 * dt;
  s += FV.vs * dt; d += FV.vd * dt; drop += FV.vy * dt;
  if (drop > -1.6) for (let n = Math.floor(s / L) - 1; n <= Math.floor(s / L) + 1; n++) for (const q of chunkOf(n).rects) { // a rail beyond the gap
    if (q.dc < 0 || !near(q, Math.hypot(carF.hl, carF.hw) + 0.2)) continue; const pen = satBox(s, d, heading, carHL(), carHW(), q.P, vetoDn);
    if (pen) { s += SAT.ns * pen; d += SAT.nd * pen; if (SAT.ns * FV.vs < 0) FV.vs *= -0.2; FV.vd = Math.max(FV.vd, 0); }
  }
  roll += FV.wr * dt; pitch += FV.wp * dt;
  const g = groundRel(s, d) + 0.45; let onGround = false;
  if (drop < g) {
    onGround = true; drop = g;
    const e0 = 0.6, gd = (groundRel(s, d + e0) - groundRel(s, d - e0)) / (2 * e0), gs = (groundRel(s + e0, d) - groundRel(s - e0, d)) / (2 * e0);
    const nl = Math.hypot(gs, gd, 1), ns = -gs / nl, nd = -gd / nl, ny = 1 / nl, vn = FV.vs * ns + FV.vd * nd + FV.vy * ny;
    if (vn < 0) {
      const e = vn < -6 ? 0.3 : 0.05; FV.vs -= (1 + e) * vn * ns; FV.vd -= (1 + e) * vn * nd; FV.vy -= (1 + e) * vn * ny;
      if (vn < -3) { // a hard landing: crumple, spin, crunch
        if (A) burst(A.impact, Math.min(1.1, 0.4 - vn * 0.06), 0.12); FV.vs *= 0.75; FV.vd *= 0.75;
        FV.wr += (Math.random() < 0.6 ? 1 : -1) * Math.min(3, -vn * 0.25); FV.wp += (Math.random() - 0.5) * Math.min(2, -vn * 0.15);
        dent((Math.random() - 0.5) * 1.6, 1.0 - BODY_Y, (Math.random() - 0.5) * 3, 0, 0, 0.06 - vn * 0.012); dentT = 0;
      }
    }
    const fr = Math.exp(-2.3 * dt); FV.vs *= fr; FV.vd *= fr; FV.wr *= Math.exp(-0.25 * dt); FV.wp *= Math.exp(-0.6 * dt);
  }
  v = Math.hypot(FV.vs, FV.vd); hit = Math.max(hit, 0.3);
  const spd = Math.hypot(FV.vs, FV.vd, FV.vy);
  FV.still = onGround && spd < 1.6 ? FV.still + dt : 0;
  if (FV.t > 7.5 || FV.still > 0.6 || drop < -95) endFall();
}
function endFall() {
  if (wreck) return; wreck = true; FV.wr = FV.wp = 0; crashes++; saveBest();
  $('crashPanel').hidden = false; setMaster(); document.body.classList.remove('idle'); $('cpBtn').focus({ preventScroll: true });
}
function respawn() { // back to the last checkpoint with a fresh car
  $('crashPanel').hidden = true; wreck = false; falling = false; drop = dropV = 0; s = lastCp; d = 2.4;
  v = lat = heading = beta = yawRate = steer = roll = pitch = 0; hit = 0; bv = 0; keys = {}; clearTouchKeys(); resetDents();
  clearTraffic(true); toast(t('fall'), 2.2); camSnap = true; updateWorld(); setMaster(); wake();
}

/* ---------- traffic: real models, both directions, AI following, horns, solid collisions ---------- */
// Traffic: everyday cars, a van and a semi; ordinary cars get random paint. lamp = see addLamps.
const TYPES = [
  { k: 'tesla', len: 4.7, w: 1.85, sp: [15, 22], wt: .24, mass: 1.6, yaw: 0, paint: true, lamp: [0.6, 0.78] },
  { k: 'peugeot', len: 4.3, w: 1.8, sp: [14, 20], wt: .22, mass: 1.4, yaw: 0, paint: true, lamp: [0.62, 0.8] },
  { k: 'concept', len: 4.6, w: 2.0, sp: [16, 23], wt: .12, mass: 1.7, yaw: PI, paint: true, lamp: [0.66, 0.6] },
  { k: 'van', len: 4.3, w: 1.9, sp: [11, 16], wt: .14, mass: 2, yaw: 0, lamp: [0.3, 0.85, 0.36] },
  { k: 'truck', len: 20, w: 2.6, sp: [9, 13], wt: .28, mass: 14, yaw: 0, lamp: [0.1, 0.92, 0.22] }];
const PAINTS = [0xe8e8e6, 0x1d1f22, 0x8a8f94, 0x5b0f12, 0x1f3550, 0x2d3b2f, 0xb8b2a2];
// clones share geometry with the loaded model: only the per-car paint materials and dented geometry copies are freed
function dropCar(c) { world.remove(c.mesh); for (const r of c.own) r.dispose(); c.own = []; }
function clearTraffic(near) { for (const c of traffic) dropCar(c); traffic = []; spawnT = near ? 4 : 3; }
function spawnTraffic() {
  if (traffic.length >= 4) return;
  const dirP = Math.cos(heading) * (v < -0.2 ? -1 : 1) >= 0 ? 1 : -1; let r = Math.random(), ty = TYPES[0];
  for (const q of TYPES) { if (r < q.wt) { ty = q; break; } r -= q.wt; }
  if (!models[ty.k]) return;
  const oncoming = Math.random() < 0.55, dir = oncoming ? -dirP : dirP, lane = dir > 0 ? 2.55 : -2.55, ss = s + dirP * (190 + Math.random() * 90);
  if (ss < -150) return; if (traffic.some(c => Math.abs(c.s - ss) < 45)) return;
  addTraffic(ty, ss, dir, lane);
}
function addTraffic(ty, ss, dir, lane, spd0) {
  const m = models[ty.k].clone(true), own = [];
  if (ty.paint) { // one cloned paint material per car (disposed with the car)
    const col = PAINTS[Math.random() * PAINTS.length | 0], done = new Map();
    m.traverse(x => {
      if (!x.isMesh || !x.material || x.material.userData.shared) return; const mt = x.material, c0 = mt.color;
      const isPaint = /paint|body_color/i.test(mt.name + ' ' + x.name) || (ty.k === 'peugeot' && c0 && c0.b > 0.12 && c0.b > c0.r * 2.2);
      if (!isPaint) return; if (!done.has(mt)) { const q = mt.clone(); q.color.setHex(col); if (q.map && ty.k === 'peugeot') q.map = null; done.set(mt, q); } x.material = done.get(mt);
    });
    own.push(...done.values());
  }
  world.add(m); const wheels = []; m.traverse(x => { if (x.userData.wk && x.userData.k) wheels.push(x); });
  const spd = spd0 ?? ty.sp[0] + Math.random() * (ty.sp[1] - ty.sp[0]);
  traffic.push({ t: ty, s: ss, lane, lane0: lane, dir, speed: spd, target: spd, mesh: m, own, wheels, honk: Math.random() * 2, crashed: false, yawOff: 0, dmg: 0 });
}
// Visible damage on a crashed traffic car: squashed nose, a sagging corner (above), hazard lights and smoke.
const LAMP_HZ = new T.SpriteMaterial({ map: glowTex, color: 0xff9a1a, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
LAMP_HZ.userData.shared = true;
function wreckFx(c, dt) {
  if (!c.hz) {
    c.hz = true; const hl = c.t.len / 2, hw = c.t.w / 2;
    for (const [x, z] of [[-hw * 0.8, -hl], [hw * 0.8, -hl], [-hw * 0.8, hl], [hw * 0.8, hl]]) { const sp = new T.Sprite(LAMP_HZ); sp.position.set(x, 0.75, z + Math.sign(z) * 0.1); sp.scale.setScalar(0.7); c.mesh.add(sp); }
    if (c.t.len < 8) c.mesh.scale.set(1, 0.97, 0.95); c.smoke = 4;
  }
  c.smoke -= dt; c.puffT = (c.puffT || 0) - dt;
  if (c.smoke > 0 && c.puffT <= 0) {
    c.puffT = 0.25; const q = puffs.find(q => q.life <= 0);
    if (q) { q.life = 1; q.o.visible = true; q.o.position.copy(point(c.s + c.dir * c.t.len * 0.4, c.lane, 1.0)); q.o.material.color.setHex(0x8a8a88); }
  }
}
function updTraffic(dt) {
  if (!LEGACY) for (let i = 0; i < traffic.length; i++) for (let j = i + 1; j < traffic.length; j++) trafficPair(traffic[i], traffic[j]);
  LAMP_HZ.opacity = (clock * 1.6) % 1 < 0.5 ? 0.95 : 0;
  spawnT -= dt; if (spawnT <= 0) { spawnTraffic(); spawnT = 5 + Math.random() * 15; }
  let pvs = v * Math.cos(heading + beta);
  for (let k = traffic.length - 1; k >= 0; k--) {
    const c = traffic[k]; c.honk -= dt;
    if (!c.crashed) {
      let ahead = 1e9;
      for (const o of traffic) if (o !== c && Math.abs(o.lane - c.lane) < 1.5) { const g = (o.s - c.s) * c.dir - (c.t.len + o.t.len) / 2; if (g > -1) ahead = Math.min(ahead, g); }
      if (!falling && Math.abs(d - c.lane) < 2.4) {
        const g = (s - c.s) * c.dir - (c.t.len / 2 + 2.4);
        if (g > -1) { ahead = Math.min(ahead, g); const closing = c.speed - pvs * c.dir; if (g < 45 && c.honk <= 0 && (closing > 2 || Math.abs(v) < 2)) { honk(Math.abs(s - c.s), 1, c.t.k === 'truck'); c.honk = 2.2 + Math.random() * 2.5; } }
      }
      let want = c.target; if (ahead < 55) want = Math.min(want, Math.max(0, (ahead - 7) * 0.45)); c.speed += cl(want - c.speed, -8 * dt, 2.6 * dt);
      if (!LEGACY) { // steer around a boulder on the road edge (and drift back into the lane after a shove)
        let want = c.lane0; const n = Math.floor(c.s / L);
        for (let m = n - 1; m <= n + 1; m++) {
          const o = pool[((m % POOL) + POOL) % POOL]; if (o.n !== m || !o.obs || Math.sign(o.obs.d) !== Math.sign(c.lane0)) continue;
          const ds = (o.obs.s - c.s) * c.dir; if (ds < -tHL(c) - 3 || ds > 30) continue;
          const lim = o.obs.inner - tHW(c) - 0.35; if (Math.abs(want) > lim) want = Math.sign(c.lane0) * Math.max(0.4, lim);
        }
        c.lane += cl(want - c.lane, -1.8 * dt, 1.8 * dt);
      }
    } else c.speed *= Math.exp(-2.5 * dt);
    c.s += c.dir * c.speed * dt;
    if (!LEGACY) trafficWorld(c);
    if (Math.abs(c.s - s) > 420 || c.s < -230) { dropCar(c); traffic.splice(k, 1); continue; }
    if (!falling && !wreck && carContact(c) && !LEGACY) { trafficWorld(c); collideWorld(); }
    if (c.crashed) wreckFx(c, dt);
    const p = point(c.s, c.lane, 0), a = angle(c.s), pt = Math.atan((height(c.s + 1) - height(c.s - 1)) / 2);
    // wheels roll with the car's speed; front ones steer into lane changes (dodging a boulder, drifting back)
    const lr = (c.lane - (c.lastLane ?? c.lane)) / Math.max(dt, 1e-3); c.lastLane = c.lane;
    c.steerA = mix(c.steerA || 0, cl(Math.atan2(lr * c.dir, Math.max(2, c.speed)) * 2.5, -0.45, 0.45), 1 - Math.exp(-6 * dt));
    for (const w of c.wheels) { w.rotation.x += c.speed * dt * w.userData.k; if (w.userData.wk[0] === 'F') w.rotation.y = -c.steerA; }
    c.mesh.position.copy(p); c.mesh.rotation.set(pt * c.dir, -a + (c.dir > 0 ? 0 : PI) + c.yawOff, c.crashed ? 0.035 * Math.sign(c.yawOff) : 0, 'YXZ');
  }
}

/* ================================================================== */
/*  Camera + rendering                                                  */
/* ================================================================== */
const camAim = V(), wpos = V(), look = V(), camBase = V();
let camLift = 0, camSnap = false, camOv = null; // camOv: test-only camera [ds, dd, h, lookDs, lookDd, lookH] relative to the car
// Keeps the camera (and the sight line to the car) above the terrain, so it never ends up inside a mountain.
function terrainClearance(pos, tgt, carP) {
  const a = angle(s), tx = S(a), tz = -C(a), nx = C(a), nz = S(a); let need = 0;
  for (const f of [0.3, 0.55, 0.8, 1]) {
    const px = tgt.x + (pos.x - tgt.x) * f, pz = tgt.z + (pos.z - tgt.z) * f, py = tgt.y + (pos.y - tgt.y) * f;
    const rx = px - carP.x, rz = pz - carP.z, ss = s + rx * tx + rz * tz, dd = d + rx * nx + rz * nz;
    const g = groundAt(ss, dd) + (f === 1 ? 0.9 : 0.45);
    if (g > py) need = Math.max(need, (g - py) / f);
  }
  return need;
}
const HUD = { vel: $('vel'), gear: $('gear'), dist: $('dist'), rev: $('rev'), arc: $('arcRpm'), time: $('time'), cp: $('cpinfo'), best: $('best') };
const hudLast = {};
function setText(key, val) { if (hudLast[key] !== val) { hudLast[key] = val; HUD[key].textContent = val; } }
{ // speedometer ticks
  let html = '';
  for (let i = 0; i <= 36; i++) {
    const f = i / 36, ang = (135 + 270 * f) * PI / 180, major = i % 4 === 0, r1 = 72, r2 = major ? 64 : 68;
    html += `<line class="${major ? 'major' : ''}${f > 0.86 ? ' red' : ''}" x1="${(100 + r1 * C(ang)).toFixed(1)}" y1="${(100 + r1 * S(ang)).toFixed(1)}" x2="${(100 + r2 * C(ang)).toFixed(1)}" y2="${(100 + r2 * S(ang)).toFixed(1)}"/>`;
  }
  $('ticks').innerHTML = html;
}
function draw(dt, snap = false) {
  if (camSnap) { snap = true; camSnap = false; }
  const day = cl((S(phase) + 0.17) * 1.5, 0, 1), night = 1 - day, ang = angle(s), p = point(s, d, bob + drop);
  let a = snap ? 1 : 1 - Math.exp(-6 * dt);
  car.root.position.copy(p); car.root.rotation.set(Math.atan((height(s + 1) - height(s - 1)) / 2) * Math.cos(heading), -ang - heading, 0, 'YXZ');
  car.body.rotation.z = roll; car.body.rotation.x = pitch;
  const wheelSteer = steer * steerMax;
  car.wheels.forEach((w, j) => { w.rotation.x -= v * dt / 0.365; if (j % 2 === 0) w.rotation.y = -wheelSteer * 0.6; });
  carWheels.forEach(w => w.rotation.x += v * dt * w.userData.k); carSteer.forEach(w => w.rotation.y = -wheelSteer * 0.9);
  car.pods.forEach(q => { q.rotation.x = -night * 0.38; q.position.y = 0.68 + night * 0.14; });
  headlights.forEach(l => l.intensity = night * 260); white.emissiveIntensity = 0.2 + night * 4;
  const braking = keys.ArrowDown || keys.KeyS;
  tail.emissiveIntensity = braking ? 4.5 : 0.6 + night * 1.2;
  if (brakeMats) brakeMats.forEach(m => m.emissiveIntensity = braking ? 6 : 0.4 + night * 2.6);
  lampLevels(night, !!braking && mode === 'run');

  // camera
  const tgtYaw = ang + heading + beta * 0.35; let dy = tgtYaw - camYaw; dy = Math.atan2(S(dy), C(dy)); camYaw += snap ? dy : dy * (1 - Math.exp(-4.5 * dt));
  const behind = 7 + Math.abs(v) * 0.03, ca = camYaw, hd = ang + heading;
  if (mode === 'menu') {
    // slow showroom sweep on the open (valley) side of the car, from front quarter to rear quarter
    const th = 0.35 + S(clock * 0.09) * 1.05, nx = C(ang), nz = S(ang), fx = S(hd), fz = -C(hd), R = 6.3;
    wpos.set(p.x + R * (C(th) * nx + S(th) * fx), p.y + 1.5, p.z + R * (C(th) * nz + S(th) * fz)); look.set(p.x, p.y + 0.55, p.z); a = snap ? 1 : 1 - Math.exp(-3 * dt);
  } else if (camMode === 0) { wpos.set(p.x - behind * S(ca), p.y + 2.6 + v * 0.006, p.z + behind * C(ca)); look.set(p.x + 7 * S(ca), p.y + 1 + drop * 0.3, p.z - 7 * C(ca)); }
  else if (camMode === 1) { wpos.set(p.x + 0.35 * S(hd), p.y + 1.12 + bob, p.z - 0.35 * C(hd)); look.set(p.x + 30 * S(hd), p.y + 1.0, p.z - 30 * C(hd)); a = 1; }
  else { const o = clock * 0.25; wpos.set(p.x + 9 * S(ca + 2.2 + S(o) * 0.8), p.y + 1.4 + S(o * 0.7), p.z - 9 * C(ca + 2.2 + S(o) * 0.8)); look.set(p.x, p.y + 0.7, p.z); }
  if (falling && mode === 'run') { // watch the car tumble down from the road edge, drifting after it slowly
    const ah = angle(s), fx = S(ah), fz = -C(ah), nx = C(ah), nz = S(ah), back = 6 + Math.min(4, FV.t * 0.8), side = 6 + Math.min(5, FV.t * 1.1);
    wpos.set(p.x - fx * back - nx * side, p.y + 4 + Math.min(4, FV.t * 0.8), p.z - fz * back - nz * side);
    look.set(p.x, p.y + 0.4, p.z); a = snap ? 1 : 1 - Math.exp(-(wreck ? 0.8 : 2.2) * dt);
  }
  const shake = mode === 'run' ? hit * 0.08 + v * 0.00014 : 0; wpos.y += S(clock * 37) * shake;
  camBase.lerp(wpos, a); camAim.lerp(look, a); cam.position.copy(camBase);
  if (camMode !== 1 || mode === 'menu') {
    const pivot = V(p.x, p.y + 1.2, p.z);
    let need = terrainClearance(cam.position, pivot, p);
    if (need > 3.5) { // a big wall in the way: also pull the camera in toward the car
      const k = Math.min(0.65, (need - 3.5) * 0.12); cam.position.x = mix(cam.position.x, pivot.x, k); cam.position.z = mix(cam.position.z, pivot.z, k);
      need = terrainClearance(cam.position, pivot, p);
    }
    camLift = snap ? need : Math.max(need, camLift - dt * 3);
    cam.position.y += Math.max(need, Math.min(camLift, need + 0.5));
    // v5: never inside a tunnel wall, and above rails / roadside rocks when the camera swings off the road
    const ca2 = angle(s), rx = cam.position.x - p.x, rz = cam.position.z - p.z, cs2 = s + rx * S(ca2) - rz * C(ca2), cd2 = d + rx * C(ca2) + rz * S(ca2);
    const oc = pool[((Math.floor(cs2 / L) % POOL) + POOL) % POOL];
    if (oc.n === Math.floor(cs2 / L) && oc.tunnel && Math.abs(cd2) > 3.9 && !falling) { const k = (Math.sign(cd2) * 3.9 - cd2); cam.position.x += k * C(ca2); cam.position.z += k * S(ca2); }
    if (Math.abs(cd2) > 5.3 && !falling) cam.position.y = Math.max(cam.position.y, height(cs2) + drop + 1.9);
  }
  car.body.visible = !(camMode === 1 && mode === 'run' && !falling);
  cam.up.set(falling ? 0 : roll * (camMode === 1 ? 0.6 : 0.19), 1, 0).normalize(); cam.lookAt(camAim);
  if (camOv) { cam.position.copy(point(s + camOv[0], d + camOv[1], camOv[2])); cam.up.set(0, 1, 0); cam.lookAt(point(s + camOv[3], d + camOv[4], camOv[5])); car.body.visible = true; } // test hook
  const f = mode === 'menu' ? 46 : (camMode === 1 ? 66 : camMode === 2 ? 42 : 56) + Math.abs(v) * 0.15;
  // in the menu, shift the picture so the car sits beside the panel instead of under it
  const vo = mode === 'menu' && innerWidth > 760 ? (lang === 'fa' ? 1 : -1) * Math.min(250, innerWidth * 0.19) : 0;
  if (vo !== viewOff) { viewOff = vo; if (vo) cam.setViewOffset(innerWidth, innerHeight, vo, 0, innerWidth, innerHeight); else cam.clearViewOffset(); }
  if (Math.abs(cam.fov - f) > 0.04) { cam.fov = f; cam.updateProjectionMatrix(); }

  // sky, sun and fog
  const w = skyColors(day), fogC = skyU.fogC.value, ovc = weatherUpdate(dt, day);
  const dir = skyU.dir.value.set(-0.59, S(phase), -0.77).normalize();
  const sunUp = sstep(-0.02, 0.12, dir.y), moon = sstep(0.05, 0.25, -dir.y) * night;
  if (sunUp > 0.001 || moon < 0.001) { sun.position.copy(p).addScaledVector(dir, 90); sun.intensity = day * 3.4 * sunUp * (1 - 0.72 * ovc); sun.color.copy(SUN_LOW).lerp(SUN_HIGH, w); }
  else { sun.position.copy(p).addScaledVector(dir, -90); sun.intensity = 0.55 * moon; sun.color.copy(MOON_C); }
  sun.target.position.copy(p);
  hemi.intensity = 0.55 + day * 0.75; hemi.color.copy(skyU.zenC.value).lerp(fogC, 0.5).multiplyScalar(1.6).lerp(NIGHT_AMB, night);
  hemi.groundColor.setRGB(0.20, 0.18, 0.13).multiplyScalar(0.35 + day * 0.65);
  world.fog.color.copy(fogC); gl.setClearColor(fogC);
  skyU.day.value = day; skyU.time.value = clock;
  if (Math.abs(day - envDay) > QL.env || envDay < 0 || Math.abs(ovc - envOvc) > 0.12) { envDay = day; envOvc = ovc; refreshEnv(day); }
  dome.position.copy(cam.position); backdrop.position.set(cam.position.x, -93, cam.position.z);
  const rangeBase = tmpB.copy(RANGE_NIGHT).lerp(RANGE_DAY, day);
  ranges.forEach((o, j) => { o.position.set(cam.position.x, 0, cam.position.z); o.material.color.copy(rangeBase).lerp(fogC, 0.42 + j * 0.17); });
  mist.forEach((o, j) => { const tt = Math.floor(s / 64) * 64 + j * 64; o.position.copy(point(tt, 56 + S(clock * 0.07 + j) * 7, -32 + S(j) * 4)); o.material.opacity = 0.05 + day * 0.06; o.material.color.copy(fogC).multiplyScalar(1.15); });

  // HUD
  if (mode === 'run') {
    setText('vel', String(Math.round(Math.abs(v) * 3.6)));
    setText('gear', v < -0.3 ? 'R' : Math.abs(v) < 0.35 ? 'N' : String(gear));
    setText('dist', (dist / 1000).toFixed(2) + ' km'); setText('rev', Math.round(rpm / 100) * 100 + ' rpm');
    const rf = (rpm / 7200 * 100).toFixed(1); if (hudLast.rpm !== rf) { hudLast.rpm = rf; HUD.arc.style.strokeDasharray = rf + ' 100'; }
    const m = Math.floor(runTime / 60); setText('time', String(m).padStart(2, '0') + ':' + (runTime % 60).toFixed(1).padStart(4, '0'));
    setText('cp', cp / 500 + (crashes ? '  ·  ✕' + crashes : '')); setText('best', (best / 1000).toFixed(2) + ' km');
  }
  updateMsg(dt);
}

/* ---------- language UI ---------- */
function renderKeys() {
  $('keys').innerHTML = KEYS.map(([ks, lbl]) => `<div class="k">${ks.map(k => k.startsWith('{') ? `<kbd class="tr">${t(k.slice(1, -1))}</kbd>` : `<kbd>${k}</kbd>`).join('')}<span>${t(lbl)}</span></div>`).join('');
}
function applyLang() {
  const html = document.documentElement; html.lang = lang; html.dir = lang === 'fa' ? 'rtl' : 'ltr'; document.title = t('docTitle');
  document.querySelectorAll('[data-i18n]').forEach(el => { if (el.id !== 'status') el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { const s0 = t(el.dataset.i18nTitle); el.title = s0; el.setAttribute('aria-label', s0); });
  document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
  $('status').textContent = t(statusKey[0], statusKey[1]);
  renderKeys(); drawPicker(); updateBestLine();
}
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { lang = b.dataset.lang; localStorage.setItem('pass86lang', lang); applyLang(); });
function applyTod() {
  document.querySelectorAll('[data-tod]').forEach(b => b.classList.toggle('on', b.dataset.tod === tod));
  if (mode === 'menu') { phase = TOD[tod].phase; }
}
document.querySelectorAll('[data-tod]').forEach(b => b.onclick = () => { tod = b.dataset.tod; localStorage.setItem('pass86tod', tod); applyTod(); });

applyLang(); applyTod(); refreshToggles(); applyWeather(); wxSnap();
document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('on', b.dataset.q === qSet));
resetRun(); mode = 'menu'; phase = TOD[tod].phase;

/* ---------- loading ---------- */
(async () => {
  setStatus('loadingModels');
  await equip(); const f = playerModels[CAR.id];
  await Promise.all(TYPES.map(async ty => {
    const k = ty.k, r = await loadModel(k, ty.len, ty.yaw, true); if (!r) return;
    if (k === 'van') r.wrap.traverse(m => { if (m.isMesh && m.material && m.material.name === 'body') m.material.color.setHex(0xcfc6ae); });
    if (k === 'truck') r.wrap.traverse(m => { if (m.isMesh && m.material && m.material.name === 'tyre') m.material.color.setHex(0x151515); });
    findWheels(r.wrap); // pivots + spin rates, copied into every clone
    addLamps(r.wrap, r.box, ty.lamp, LAMP_TR, LAMP_TF); models[k] = r.wrap;
    if (r.foot && r.foot.hl > 1) { ty.fl = r.foot.hl; ty.fw = r.foot.hw; }
  }));
  setStatus(f ? 'modelsReady' : 'modelFallback');
  window.__pass86 = { ready: true };
})();

/* ---------- main loop ---------- */
let prev = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.07, (now - prev) / 1000); prev = now;
  if (!paused && mode === 'run') {
    if (!wreck) { acc += dt; while (acc >= 1 / 120 && mode === 'run' && !wreck) { physics(1 / 120); acc -= 1 / 120; } } else { acc = 0; clock += dt; }
    draw(dt); adapt(dt); audioUpdate(dt);
  } else if (mode === 'menu') { clock += dt; draw(dt); }
  else updateMsg(dt);
  gl.render(world, cam); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// Automated prop check: every rock / tree trunk / hut must touch the rendered terrain. For each instance, every vertex
// is compared with the terrain right beneath it; a prop "floats" if even its closest vertex is above the ground.
const propCheck = (tol = 0.04, pts = null) => {
  const cell = 2, grid = new Map(), key = (i, j) => i * 100003 + j, A = V(), B = V(), Cc = V();
  for (const o of pool) for (const m of [o.land, o.road]) {
    const pos = m.geometry.attributes.position, idx = m.geometry.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      A.fromBufferAttribute(pos, idx[t]); B.fromBufferAttribute(pos, idx[t + 1]); Cc.fromBufferAttribute(pos, idx[t + 2]);
      const tri = [A.x, A.y, A.z, B.x, B.y, B.z, Cc.x, Cc.y, Cc.z];
      for (let i = Math.floor(Math.min(A.x, B.x, Cc.x) / cell); i <= Math.floor(Math.max(A.x, B.x, Cc.x) / cell); i++)
        for (let j = Math.floor(Math.min(A.z, B.z, Cc.z) / cell); j <= Math.floor(Math.max(A.z, B.z, Cc.z) / cell); j++) { const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(tri); }
    }
  }
  // highest terrain surface at (x, z) that is not above yRef (overlapping terrain of another stretch of road above a
  // prop hides it, so the surface that matters is the one right under it)
  const groundY = (x, z, yRef) => { let best = -1e9; const l = grid.get(key(Math.floor(x / cell), Math.floor(z / cell))); if (!l) return null;
    for (const q of l) { // barycentric coordinates in the xz plane; q = [x1,y1,z1, x2,y2,z2, x3,y3,z3]
      const d0 = (q[5] - q[8]) * (q[0] - q[6]) + (q[6] - q[3]) * (q[2] - q[8]); if (Math.abs(d0) < 1e-9) continue;
      const w0 = ((q[5] - q[8]) * (x - q[6]) + (q[6] - q[3]) * (z - q[8])) / d0, w1 = ((q[8] - q[2]) * (x - q[6]) + (q[0] - q[6]) * (z - q[8])) / d0, w2 = 1 - w0 - w1;
      if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) { const y = w0 * q[1] + w1 * q[4] + w2 * q[7]; if (yRef === undefined) { (best = best === -1e9 ? [] : best).push(+y.toFixed(2)); continue; } if (y <= yRef + 0.3) best = Math.max(best, y); } }
    if (yRef === undefined) return best;
    return best > -1e9 ? best : null; };
  if (pts) return pts.map(q => groundY(q[0], q[1]));
  const M = new T.Matrix4(), P = V(), out = [], stats = {};
  for (const o of pool) for (const kind of ['stone', 'trunk', 'log']) {
    const im = o[kind], gp = im.geometry.attributes.position;
    for (let n = 0; n < im.count; n++) {
      if (kind === 'stone' && o.roof.has(n)) continue; // tunnel roof rests on the tunnel walls
      im.getMatrixAt(n, M); let gapMin = 1e9, top = -1e9, cnt = 0;
      for (let i = 0; i < gp.count; i++) { P.fromBufferAttribute(gp, i).applyMatrix4(M); top = Math.max(top, P.y); }
      for (let i = 0; i < gp.count; i++) { P.fromBufferAttribute(gp, i).applyMatrix4(M); const g = groundY(P.x, P.z, top); if (g === null) continue; cnt++; gapMin = Math.min(gapMin, P.y - g); }
      stats[kind] = (stats[kind] || 0) + 1;
      if (cnt && gapMin > tol) { M.decompose(P, new T.Quaternion(), A); out.push({ kind, chunk: o.n, gap: +gapMin.toFixed(2), at: P.toArray().map(x => +x.toFixed(1)), scale: A.toArray().map(x => +x.toFixed(2)) }); }
    }
  }
  const w = out.sort((a, b) => b.gap - a.gap).slice(0, 12); w.forEach(q => q.surfaces = groundY(q.at[0], q.at[2]));
  return { checked: stats, floating: out.length, worst: w };
};
// Debug / test hook (harmless in production).
const foldCheck = () => { const out = []; const W = limits.length, A = V(), B = V(), Cc = V(), e1 = V(), e2 = V();
  for (const o of pool) { const pos = o.land.geometry.attributes.position, idx = o.land.geometry.index.array; let bad = {};
    for (let t = 0; t < idx.length; t += 3) { A.fromBufferAttribute(pos, idx[t]); B.fromBufferAttribute(pos, idx[t + 1]); Cc.fromBufferAttribute(pos, idx[t + 2]);
      e1.subVectors(B, A); e2.subVectors(Cc, A); const ny = e1.cross(e2).y; if (ny < 0) { const j = idx[t] % W; bad[j] = (bad[j] || 0) + 1; } }
    if (Object.keys(bad).length) out.push({ n: o.n, bad }); }
  return out; };
const intrude = () => { let res = []; const P = V();
  for (const o of pool) { const pos = o.land.geometry.attributes.position, W = limits.length;
    for (let k = 0; k < pos.count; k++) { const j = k % W; if (j >= 4 && j <= 9) continue; P.fromBufferAttribute(pos, k);
      let best = 1e9, bs = 0; for (let ss = o.n * L - 900; ss < o.n * L + 900; ss += 4) { const q = point(ss, 0, 0); const dd = Math.hypot(q.x - P.x, q.z - P.z); if (dd < best) { best = dd; bs = ss; } }
      if (best < 14 && P.y - height(bs) > 2) res.push({ n: o.n, j, dist: +best.toFixed(1), dy: +(P.y - height(bs)).toFixed(1), s: bs }); } }
  return res.slice(0, 30).concat([{ total: res.length }]); };
const camClear = () => { const a = angle(s), p = point(s, d, 0), rx = cam.position.x - p.x, rz = cam.position.z - p.z;
  const ss = s + rx * S(a) - rz * C(a), dd = d + rx * C(a) + rz * S(a); return cam.position.y - groundAt(ss, dd); };
window.__pass86dbg = { weather: k => { wxSet = k; wxNow = k === 'auto' ? 'clear' : k; wxSnap(); applyWeather(); draw(0.05); return { wxNow, kind: wxKind, n: wxCount, WX }; }, get grip() { return [wxGrip(), wxTrac(), wxBrake()]; }, wheelInfo: () => ({ spin: carWheels.map(w => [w.userData.wk, +w.rotation.x.toFixed(2), +(w.userData.k || 0).toFixed(2)]), steer: carSteer.map(w => +w.rotation.y.toFixed(2)), traffic: traffic.map(c => [c.t.k, c.wheels.length, c.wheels.map(w => +w.rotation.x.toFixed(1)).join('/')]) }), meshes: () => { const f = playerModels[CAR.id], out = []; f.wrap.updateMatrixWorld(true); const pv = f.wrap.parent; const inv = new T.Matrix4().copy(f.wrap.matrixWorld).invert(); f.wrap.traverse(m => { if (!m.isMesh) return; const b = new T.Box3(), q = V(), pa = m.geometry.attributes.position; if (!pa) return; for (let i = 0; i < pa.count; i++) { q.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); b.expandByPoint(q); } out.push([m.name, m.material && m.material.name, pa.count, ...b.min.toArray().map(x => +x.toFixed(2)), ...b.max.toArray().map(x => +x.toFixed(2))]); }); return out; }, set camOv(a) { camOv = a; }, resetCar: () => { falling = wreck = false; drop = dropV = 0; beta = yawRate = steer = roll = pitch = lat = 0; bv = bob = 0; $('crashPanel').hidden = true; FV.wr = FV.wp = 0; resetDents(); clearTraffic(true); spawnT = 999; },
  set legacy(b) { LEGACY = !!b; }, get legacy() { return LEGACY; }, pen: penNow, foot: () => ({ ...carF, id: CAR.id }),
  run: (n, f) => { colHits = 0; let mx = 0, what = '', at = null; for (let i = 0; i < n && mode === 'run'; i++) { if (f) f(i); physics(1 / 120); const q = penNow(); if (q.pen > mx) { mx = q.pen; what = q.what; at = { s, d, heading, v }; } } return { max: mx, what, at, s, d, v, heading, falling, hits: colHits }; },
  findObs: (from = s) => { for (let n = Math.floor(from / L) + 1; n < Math.floor(from / L) + 80; n++) { const o = chunkOf(n); if (o.obs && o.obs.h && !o.tunnel) return { s: o.obs.s, d: o.obs.d, inner: o.obs.inner, h: Array.from(o.obs.h.P) }; } return null; },
  findTunnel: (from = s) => { for (let n = Math.floor(from / L) + 1; n < Math.floor(from / L) + 60; n++) { const o = chunkOf(n); if (o.tunnel) return n * L; } return -1; },
  findBridge: (from = s) => { for (let n = Math.floor(from / L) + 1; n < Math.floor(from / L) + 60; n++) { const o = chunkOf(n); if (o.bridge) return n * L; } return -1; },
  chunk: n => { const o = chunkOf(n); return { barrier: o.barrier, bridge: o.bridge, tunnel: o.tunnel, rects: o.rects.length, cols: o.cols.map(q => [q.s0, q.s1, q.d0, q.d1].map(x => +x.toFixed(2))), posts: o.posts.length }; },
  setCar: async id => { CAR = CARS.find(c => c.id === id) || CAR; await equip(); return { ...carF }; }, get roll() { return roll; },
  dentInfo: () => ({ total: dentTotal, meshes: dentList.length, edited: dentList.filter(e => e.orig).length }), propCheck, edge: (from = s, want = false) => { for (let n = Math.floor(from / L) + 1; n < Math.floor(from / L) + 40; n++) { const o = chunkOf(n); if (o.barrier === want && !o.bridge && !o.tunnel) return n * L; } return -1; }, get wreck() { return wreck; }, respawn: () => respawn(), audio: () => audio ? { state: audio.state, master: master.gain.value, eng: A.eng.gain.value, f: A.e1.frequency.value, lp: A.lp.frequency.value, wind: A.wind.gain.value, skid: A.skid.gain.value, base: audio.baseLatency } : null, info: () => ({ ...gl.info.memory, calls: gl.info.render.calls, tris: gl.info.render.triangles, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0, pool: POOL, q: qSet }), quality: applyQuality, foldCheck, intrude, camClear, camInfo: () => ({ cam: cam.position.toArray().map(x => +x.toFixed(1)), aim: camAim.toArray().map(x => +x.toFixed(1)), car: point(s, d, 0).toArray().map(x => +x.toFixed(1)), lift: camLift, fov: cam.fov }), step: dt => { for (let i = 0; i < Math.round(dt * 120) && mode === 'run'; i++) physics(1 / 120); draw(dt); }, fillTime: n => { const t0 = performance.now(); for (let i = 0; i < 10; i++) fill(pool[0], n + i); const t1 = performance.now(); for (let i = 0; i < 10; i++) fill(pool[0], n + i); return [(t1 - t0) / 10, (performance.now() - t1) / 10]; }, get state() { return { s, d, v, mode, paused, camMode, steerMax }; }, keys: () => keys, start, spawn: (k, ds, dir = 1, spd) => { const ty = TYPES.find(q => q.k === k); if (ty && models[k]) addTraffic(ty, s + ds, dir, dir > 0 ? 2.55 : -2.55, spd); return traffic.length; }, traffic: () => traffic.map(c => ({ k: c.t.k, s: c.s, lane: c.lane, speed: c.speed, crashed: c.crashed })), get car() { return { s, d, v, heading, beta, yawRate, falling, drop }; }, set car(o) { ({ s = s, d = d, v = v, heading = heading } = o); }, start, goMenu, pause, setCam: m => { camMode = m; }, setPhase: ph => { phase = ph; }, warp: (ss, dd) => { s = ss; d = dd; camSnap = true; updateWorld(); }, sim: sec => { for (let i = 0; i < sec * 120 && mode === 'run'; i++) physics(1 / 120); camSnap = true; draw(1 / 30); }, cam };
} catch (e) {
  console.error(e); const st = $('status'); if (st) st.textContent = t('initFail');
}
})();
