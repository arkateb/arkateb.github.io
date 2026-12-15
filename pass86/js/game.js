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
const world = new T.Scene();
const cam = new T.PerspectiveCamera(59, 1, 0.2, 1500);
const gl = new T.WebGLRenderer({ antialias: !mobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
$('scene').append(gl.domElement);
let pr = Math.min(devicePixelRatio, mobile ? 1.5 : 1.75);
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
const SHADOW = mobile ? 1024 : 2048;
sun.shadow.mapSize.set(SHADOW, SHADOW);
sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 210 });
sun.shadow.camera.updateProjectionMatrix();
world.fog = new T.FogExp2(0xb0b8c0, 0.003);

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
function mesh(p, g, m, x, y, z, a = 1, b = 1, c = 1) { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.scale.set(a, b, c); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; }
const box = (p, m, x, y, z, a, b, c) => mesh(p, cube, m, x, y, z, a, b, c);
function group(p) { const g = new T.Group(); p.add(g); return g; }

/* ---------- sky: gradient + sun glow + clouds + stars; horizon == fog colour ---------- */
const skyU = {
  time: { value: 0 }, day: { value: 1 }, dir: { value: V(0, 1, 0) },
  fogC: { value: new T.Color() }, zenC: { value: new T.Color() }, glowC: { value: new T.Color() },
};
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: `varying vec3 D;void main(){D=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=vec4(p.xy,p.w*0.99999,p.w);}`,
  fragmentShader: `varying vec3 D;uniform float time,day;uniform vec3 dir,fogC,zenC,glowC;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.545);}
float n(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}
void main(){
  vec3 d=normalize(D);float y=d.y,yp=max(0.,y);vec3 sd=normalize(dir);
  float su=max(0.,dot(d,sd));
  vec3 c=mix(fogC,zenC,pow(yp,.5));
  c+=glowC*(pow(su,5.)*.42+pow(su,40.)*.7)*(1.-.55*pow(yp,.5));
  vec2 p=d.xz/(yp+.12)*1.6+vec2(time*.006,time*.002);
  float f=.5*n(p)+.27*n(p*2.07)+.15*n(p*4.3)+.08*n(p*8.6);
  float cov=smoothstep(.5,.8,f)*smoothstep(.0,.16,yp);
  vec3 cc=mix(mix(vec3(.02,.025,.04),fogC*1.1+glowC*.3,smoothstep(0.,.4,day)),vec3(.92,.93,.96),smoothstep(.55,1.,day));
  cc*=.82+.18*smoothstep(.45,.85,f);
  cc+=glowC*pow(su,4.)*.7;
  c=mix(c,cc,cov*.8);
  c+=vec3(1.,.86,.66)*smoothstep(.9993,.9997,su)*7.;
  float mo=max(0.,dot(d,-sd)),nt=1.-smoothstep(0.,.35,day);
  c+=vec3(.8,.85,.95)*(smoothstep(.99955,.9998,mo)*1.3+pow(mo,120.)*.06)*nt;
  vec2 uv=vec2(atan(d.x,d.z),asin(clamp(y,-1.,1.)))*300.;
  c+=step(.993,h(floor(uv)))*(1.-smoothstep(.05,.42,length(fract(uv)-.5)))*nt*smoothstep(0.,.2,yp)*(1.-cov)*.9;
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
let envRT = null, envDay = -1;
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
const car = coupe(world, paint), headlights = [];
for (const k of [-1, 1]) {
  const l = new T.SpotLight(0xffdfae, 0, 110, 0.36, 0.55, 1);
  car.root.add(l, l.target); l.position.set(k * 0.7, 0.77, -1.9); l.target.position.set(k * 2, -1.3, -50); headlights.push(l);
}

/* ================================================================== */
/*  Track                                                              */
/* ================================================================== */
const L = 64, N = 17, step = 4, POOL = 15;
let knots = [], first = 0, seed = Math.random() * 500;
function angle(s) { return .54 * S(s / 165 + seed) + .31 * S(s / 79) + .88 * Math.tanh(2.6 * S(s / 212 + seed * .7)); }
function curv(s) { // d(angle)/ds
  const u = s / 212 + seed * .7, th = Math.tanh(2.6 * S(u));
  return .54 / 165 * C(s / 165 + seed) + .31 / 79 * C(s / 79) + .88 * (1 - th * th) * 2.6 * C(u) / 212;
}
function height(s) { return 11 * S(s / 160 + seed) + 4 * S(s / 77); }
function resetPath() { first = -64; knots = [{ x: 0, z: 0 }]; lmaxCache = new Map(); kCache = new Map(); extend(1400); }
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

function newChunk() {
  const p = group(world);
  return {
    n: NaN, land: surface(limits.length, ground), road: surface(2, asphalt),
    tree: inst(p, cone, leaves, mobile ? 260 : 400, true), trunk: inst(p, cyl, wood, mobile ? 66 : 100), stone: inst(p, ball, rock, mobile ? 70 : 120, true),
    rail: inst(p, cube, steel, 64), line: inst(p, cube, lineMat, 56), log: inst(p, cube, wood, 16), cap: inst(p, cone, roof, 3), fall: inst(p, cube, water, 8),
  };
}
const pool = Array.from({ length: POOL }, newChunk);
const treeTint = new T.Color(), stoneTint = new T.Color();

function fill(o, n) {
  o.n = n; const start = n * L, rand = i => hash(n * 431 + i + seed), region = regionOf(n);
  o.bridge = bridgeChunk(n); o.tunnel = region === 18; o.barrier = o.bridge || o.tunnel || rand(124) > 0.38;
  o.obs = rand(126) > 0.57 && n > 0 ? { s: start + 34, d: rand(127) > 0.5 ? -4.5 : 4.7 } : null; o.hit = false;
  for (const k of ['tree', 'trunk', 'stone', 'rail', 'line', 'log', 'cap', 'fall']) o[k].count = 0;
  const W = limits.length, lg = o.land.geometry, lpos = lg.attributes.position, lnor = lg.attributes.normal, lcol = lg.attributes.color, luv = lg.attributes.uv;
  // Land positions for rows -1..N (one extra row each side), computed once; normals come from neighbours.
  const G = gridBuf, gi = (i, j) => ((i + 1) * W + j) * 3;
  for (let i = -1; i <= N; i++) for (let j = 0; j < W; j++) { landPoint(pA, start + i * 4, j, o.bridge); const q = gi(i, j); G[q] = pA.x; G[q + 1] = pA.y; G[q + 2] = pA.z; }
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
    if (o.tunnel && i % 2 === 0) { put(o.stone, point(s + 4, -6.9, 3), 2.3, 5.8, 7, a); put(o.stone, point(s + 4, 7, 3), 2.2, 5.8, 7, a); put(o.stone, point(s + 4, 0, 8.1), 11, 2.5, 8, a); }
  }
  luv.needsUpdate = true; lpos.needsUpdate = true; lnor.needsUpdate = true; lcol.needsUpdate = true; lg.computeBoundingSphere();
  const rg = o.road.geometry; rg.attributes.position.needsUpdate = true; rg.computeVertexNormals(); rg.computeBoundingSphere();

  // Trees: trunk base and every cone snapped to the lowest ground under the tree.
  for (let i = 0, nT = mobile ? 64 : 96; i < nT; i++) {
    const rj = rand(i * 7 + 1), s = start + rand(i * 7) * 64, j = rj < 0.36 ? 2 : rj < 0.7 ? 10 : rj < 0.85 ? 12 : 13, d = mix(limits[j], limits[j + 1], rand(i * 7 + 2));
    const tH = 3 + rand(i * 7 + 3) * 6, a = rand(i * 7 + 4) * 6, g = footMin(s, d, tH * 0.06 + 0.25) - 0.15;
    treeTint.setRGB(0.8 + rand(i * 7 + 5) * 0.4, 0.85 + rand(i * 7 + 6) * 0.3, 0.8 + rand(i * 7 + 5) * 0.25);
    put(o.trunk, point(s, d, g + tH * 0.25), tH * 0.035, tH * 0.5, tH * 0.035);
    for (let k = 0; k < 4; k++) put(o.tree, point(s, d, g + tH * (0.39 + k * 0.17)), tH * (0.25 - k * 0.05), tH * (0.42 - k * 0.05), tH * (0.25 - k * 0.05), a + k, 0, 0, treeTint);
  }
  // Boulders beside the road: sunk into the terrain at the lowest point of their footprint (no more floating rocks).
  for (let i = 0; i < (mobile ? 20 : 40); i++) {
    const s2 = start + rand(i * 11 + 500) * 64, side = rand(i * 11 + 501) < 0.5 ? -1 : 1, d2 = side * (6.9 + rand(i * 11 + 502) * 9);
    const sc = 0.25 + rand(i * 11 + 503) * 1.1, sx = sc * (1 + rand(i)), sz = sc * (1 + rand(i + 7)), sy = sc * 0.8;
    const g = footMin(s2, d2, Math.max(sx, sz) * 0.85);
    stoneTint.setScalar(0.8 + rand(i * 11 + 505) * 0.35);
    put(o.stone, point(s2, d2, g + sy * 0.3), sx, sy, sz, rand(i * 11 + 504) * 6, 0, 0, stoneTint);
  }
  for (let i = 0; i < N - 1; i += 3) for (const k of [-1, 1]) if (!(o.barrier && k > 0)) put(o.rail, point(start + i * 4, k * 6.25, 0.45), 0.09, 0.9, 0.09, -angle(start + i * 4));
  if (o.obs) put(o.stone, point(o.obs.s, o.obs.d, 0.47), 1.08, 0.96, 1.16, rand(13) * 6);
  if (region === 5) { // hut
    const sH = start + 22, g = footMin(sH, -11, 3.2), p = point(sH, -11, g + 1.4);
    put(o.log, p, 4.8, 3.2, 6, -angle(sH)); p.y += 2.45; put(o.cap, p, 4.9, 2.8, 4.9, PI / 4 - angle(sH));
  }
  if (region === 14) for (let j = 0; j < 6; j++) put(o.fall, point(start + 22 + j * 0.47, 22, -13), 0.56, 24 + rand(j) * 5, 0.6);
}

/* ---------- game state ---------- */
resetPath();
let phaseRate = 0.009, carWheels = [], carSteer = [], beta = 0, yawRate = 0, camYaw = 0, traffic = [], spawnT = 3, models = {}, honkT = 0, camMode = 0;
let cp = 0, lastCp = 0, crashes = 0, runTime = 0, best = +localStorage.getItem('pass86best') || 0, tiltOn = false, tiltX = 0;
let s = 0, d = 2.4, v = 0, lat = 0, heading = 0, steer = 0, steerMax = 0.6, roll = 0, pitch = 0, bob = 0, bv = 0, drop = 0, dropV = 0, falling = false, dist = 0;
let phase = 0.48, clock = 0, mode = 'menu', paused = false, muted = localStorage.getItem('pass86mute') === '1', gear = 1, rpm = 900, shift = 0, hit = 0, keys = {};
let audio, exhaust, whine, sub, motor, wind, skid, master, amb, impact;
let tod = ['day', 'evening', 'night'].includes(localStorage.getItem('pass86tod')) ? localStorage.getItem('pass86tod') : 'day';

function updateWorld() {
  extend(s + 1000);
  const back = Math.cos(heading) * (v < -0.2 ? -1 : 1) < 0;
  // menu: chunks on both sides (the showroom camera looks around); never generate terrain before the track starts
  const base = Math.max(-3, Math.floor(s / L) - (mode === 'menu' ? 7 : back ? 11 : 3));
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

/* ---------- audio (synthesised engine, wind, tyres, horn) ---------- */
function sound() {
  if (audio) { audio.resume(); return; }
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)(); master = audio.createGain(); master.gain.value = 0;
    const comp = audio.createDynamicsCompressor(); master.connect(comp).connect(audio.destination);
    const tone = type => { const o = audio.createOscillator(); o.type = type; o.start(); return o; };
    exhaust = tone('sawtooth'); whine = tone('square'); sub = tone('sine');
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 520; filter.Q.value = 2.2;
    sub.connect(filter); motor = audio.createGain(); motor.gain.value = 0.1; exhaust.connect(filter); whine.connect(filter); filter.connect(motor).connect(master);
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate), arr = buffer.getChannelData(0);
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1;
    const noise = (freq, q) => {
      const source = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
      source.buffer = buffer; source.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      source.connect(f).connect(g).connect(master); source.start(); return g;
    };
    wind = noise(620, 0.65); skid = noise(1750, 7); impact = noise(145, 0.8); amb = noise(280, 0.7); amb.gain.value = 0.04;
  } catch { audio = null; }
}
function gain(node, val) { if (audio && node) node.gain.setTargetAtTime(val, audio.currentTime, 0.07); }
function setMaster() { gain(master, mode === 'run' && !paused && !muted ? 0.33 : 0); }
function bump(keep) {
  if (hit > 0) return; hit = 0.85; if (!keep) v *= 0.51; bv = 1.35;
  if (audio && impact) { impact.gain.setValueAtTime(0.95, audio.currentTime); impact.gain.setTargetAtTime(0, audio.currentTime + 0.03, 0.07); }
}
function honk(srcDist, vol, truck) {
  if (!audio || muted || mode !== 'run') return;
  const t0 = audio.currentTime, g = audio.createGain(), f = audio.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = truck ? 1100 : 2400; g.gain.value = 0; f.connect(g).connect(master);
  const dur = truck ? 0.9 : 0.32, reps = truck ? 1 : (Math.random() < 0.5 ? 2 : 1);
  for (let r = 0; r < reps; r++) { const tt = t0 + r * 0.42; g.gain.setTargetAtTime(vol * 0.5 / (1 + srcDist * 0.06), tt, 0.01); g.gain.setTargetAtTime(0, tt + dur, 0.03); }
  for (const fr of truck ? [185, 233] : [392, 494]) { const o = audio.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr * (0.97 + Math.random() * 0.06); o.connect(f); o.start(t0); o.stop(t0 + reps * 0.42 + dur + 0.3); }
}

/* ---------- run lifecycle ---------- */
const TOD = { day: { phase: 1.45, rate: 0.0007 }, evening: { phase: 0.63, rate: 0.009 }, night: { phase: -1.1, rate: 0.009 } };
function resetRun() {
  cp = lastCp = crashes = runTime = 0; beta = yawRate = heading = 0; clearTraffic(); seed = Math.random() * 500; resetPath(); pool.forEach(o => o.n = NaN);
  s = dist = v = lat = heading = steer = roll = pitch = bob = bv = drop = dropV = clock = shift = hit = 0; d = 2.4; rpm = 900; gear = 1; falling = paused = false; camLift = 0;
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
  sound(); mode = 'run'; resetRun();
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
  if (mode !== 'run') return;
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
  const txt = mode !== 'run' || paused ? '' : falling ? t('falling') : hit > 0.48 ? t('crash') : toastT > 0 ? toastText : '';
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
}
$('tilt').onclick = async () => {
  if (!tiltOn && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
  }
  tiltOn = !tiltOn;
  if (tiltOn) addEventListener('deviceorientation', onTilt); else removeEventListener('deviceorientation', onTilt);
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
$('homeBtn').onclick = goMenu;
$('startBtn').onclick = () => { if (isTouch && !document.fullscreenElement) toggleFS(); start(); };

document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'run' && !paused) pause(true); });
document.addEventListener('touchmove', e => { if (!e.target.closest('#menu,#pausePanel')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());

addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyH'].includes(e.code) && mode === 'run') e.preventDefault();
  if (mode === 'menu') { if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && document.activeElement?.tagName !== 'SUMMARY') { e.preventDefault(); start(); } return; }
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
  fpsT += dt; fpsN++;
  if (fpsT > 2.5) {
    const fps = fpsN / fpsT; fpsT = fpsN = 0;
    if (fps < 44 && quality > 0) {
      quality--; pr = Math.max(0.75, pr * 0.78); gl.setPixelRatio(pr);
      if (quality === 0) { sun.shadow.mapSize.set(512, 512); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      resize();
    }
  }
}

/* ================================================================== */
/*  Car models                                                         */
/* ================================================================== */
let brakeMats = null;
const trafficLights = [], lampF = new T.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.2 }), lampR = new T.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.2 });
trafficLights.push(lampF, lampR);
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
function loadModel(name, len, yaw) {
  return new Promise(res => loader.load('m/' + name + '.glb', g => {
    const o = g.scene, wrap = new T.Group(); o.rotation.y = yaw; wrap.add(o);
    if (name === 'ferrari458') ferrariMaterials(o);
    o.traverse(m => {
      if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true;
      if (m.material && name !== 'ferrari458') m.material = Array.isArray(m.material) ? m.material.map(x => upgradeMaterial(x, m.name)) : upgradeMaterial(m.material, m.name);
    });
    const bx = new T.Box3().setFromObject(wrap), sz = bx.getSize(V()); o.scale.multiplyScalar(len / sz.z); bx.setFromObject(wrap);
    const c = bx.getCenter(V()); o.position.x -= c.x; o.position.z -= c.z; o.position.y -= bx.min.y; bx.setFromObject(wrap);
    res({ wrap, box: bx });
  }, undefined, () => res(null)));
}
function addLamps(wrap, bx) {
  const w = (bx.max.x - bx.min.x) / 2 - 0.25, yF = bx.min.y + (bx.max.y - bx.min.y) * 0.33, geo = new T.SphereGeometry(0.11, 10, 8);
  for (const k of [-1, 1]) {
    const a = new T.Mesh(geo, lampF); a.position.set(k * w, yF, bx.min.z + 0.02); a.scale.set(1.6, 1, 0.4); wrap.add(a);
    const b = new T.Mesh(geo, lampR); b.position.set(k * w, yF + 0.05, bx.max.z - 0.02); b.scale.set(1.4, 0.9, 0.4); wrap.add(b);
  }
}
const CARS = [
  { id: 'ferrari458', name: 'Ferrari 458', tag: '2009 · V8', yaw: 0, len: 4.53, pow: 10.2, drag: .0145, top: 86, grip: 8, steer: .6, roll: .7, pitch: .7, k: 115, c: 13, bump: .5, sound: 1.35 },
  { id: 'f40', name: 'Ferrari F40', tag: '1987 · V8T', len: 4.36, pow: 9.6, drag: .015, top: 76, grip: 7.5, steer: .6, roll: .8, pitch: .8, k: 110, c: 13, bump: .6, sound: 1.25 },
  { id: 'muscle', name: 'Fastback 69', tag: '1969 · V8', len: 4.85, pow: 8.6, drag: .017, top: 64, grip: 5, steer: .55, roll: 2.4, pitch: 2.1, k: 42, c: 4.2, bump: 1.6, sound: .75 },
  { id: 'classic-coupe', name: 'GT Coupe 74', tag: '1974 · I6', len: 4.65, pow: 7.8, drag: .018, top: 60, grip: 4.6, steer: .52, roll: 2.7, pitch: 2.3, k: 38, c: 3.8, bump: 1.7, sound: .7 },
  { id: 'police-car', name: 'Police Cruiser', tag: '1986 · V8', len: 5.2, pow: 8.2, drag: .017, top: 62, grip: 5.2, steer: .52, roll: 2.5, pitch: 2.2, k: 40, c: 4, bump: 1.6, sound: .72 },
  { id: 'yellow-taxi', name: 'NY Taxi', tag: '1985 · V8', len: 5.05, pow: 7, drag: .019, top: 56, grip: 4.4, steer: .5, roll: 2.9, pitch: 2.4, k: 36, c: 3.6, bump: 1.8, sound: .68 },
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
    b.innerHTML = `<span class="nm">${c.name}</span><span class="tag">${c.tag}</span><div class="bars">${bar(t('statPower'), c.pow / 10.2)}${bar(t('statGrip'), c.grip / 8)}${bar(t('statTop'), (c.top - 40) / 46)}</div>`;
    b.onclick = () => { CAR = c; localStorage.setItem('pass86car', c.id); drawPicker(); equip(); };
    host.append(b);
  });
}
async function equip() {
  const c = CAR; setStatus('loadingCar', { car: c.name });
  if (!(c.id in playerModels)) playerModels[c.id] = await loadModel(c.id, c.len, c.yaw ?? PI);
  const f = playerModels[c.id]; if (c !== CAR) return;
  if (!f) { setStatus('modelFail'); return; }
  car.body.children.forEach(x => x.visible = false); car.wheels.forEach(w => w.visible = false);
  if (playerWrap) car.body.remove(playerWrap);
  playerWrap = f.wrap; car.body.add(playerWrap); playerWrap.visible = true; playerWrap.position.y = -0.02;
  carWheels = []; carSteer = []; const st = {};
  playerWrap.traverse(m => {
    const n = m.name || '';
    if (/^steer_F[LR]$/i.test(n)) st[n.slice(-2).toUpperCase()] = m;
    if (/^wheel_(FL|FR|RL|RR)$/i.test(n)) carWheels.push(m);
  });
  carWheels.forEach(w => { const k = w.name.slice(-2).toUpperCase(); if ((k === 'FL' || k === 'FR') && !st[k]) { w.rotation.order = 'YXZ'; carSteer.push(w); } });
  for (const k in st) carSteer.push(st[k]);
  brakeMats = [];
  playerWrap.traverse(m => {
    if (m.isMesh && m.material && /tail|rear_lamp|taillamp|lights_red/i.test(m.material.name + ' ' + m.name)) {
      m.material = m.material.clone(); m.material.emissive = new T.Color(0xff1a0a); brakeMats.push(m.material);
    }
  });
  setStatus('carReady', { car: c.name });
}

/* ================================================================== */
/*  Physics                                                            */
/* ================================================================== */
const ratios = [0, 3.19, 2.09, 1.54, 1.19, 0.94, 0.78];
function wallHit(side) {
  const mv = heading + beta, into = v * Math.sin(mv) * side;
  if (into > 0) { if (into > 2.5) bump(true); v *= Math.max(0.3, 1 - into * 0.06); beta *= 0.3; const par = Math.round(heading / PI) * PI; heading = mix(heading, par, 0.45); yawRate *= 0.3; }
}
function physics(dt) {
  const gas = +(!!(keys.ArrowUp || keys.KeyW)), brake = +(!!(keys.ArrowDown || keys.KeyS)), hand = !!keys.Space;
  let cmd = +(!!(keys.KeyD || keys.ArrowRight)) - +(!!(keys.KeyA || keys.ArrowLeft));
  const curve = (angle(s + 1) - angle(s - 1)) / 2, slope = (height(s + 1) - height(s - 1)) / 2;
  if (tiltOn) { // dead-zone + progressive curve so small wrist movements stay precise
    const x = cl(tiltX / 24, -1, 1), ax = Math.abs(x);
    cmd = ax < 0.06 ? 0 : Math.sign(x) * Math.pow((ax - 0.06) / 0.94, 1.4);
  }
  let sp = Math.abs(v);
  // Speed-sensitive steering: input slews more slowly at speed and recentres faster than it turns in.
  const rateIn = 2.4 + 7 / (1 + sp * 0.07), recentre = Math.abs(cmd) < Math.abs(steer) || cmd * steer < 0;
  steer = mix(steer, cmd, 1 - Math.exp(-(recentre ? rateIn * 1.8 : rateIn) * dt));
  const old = v; shift = Math.max(0, shift - dt); hit = Math.max(0, hit - dt); honkT -= dt;
  if (keys.KeyH && honkT <= 0) { honk(0, 1.2, false); honkT = 0.45; }
  if (!falling) {
    let acc = 0;
    if (gas) { if (v >= -0.5) acc += (shift ? 0 : 1) * (CAR.pow / (1 + Math.max(v, 0) * CAR.drag)) * cl(1.2 - Math.abs(beta) * 0.8, 0.5, 1); else acc += 15; }
    if (brake) { if (v > 0.6) acc -= 13.5; else if (v > -9) acc -= 6; }
    if (hand) acc -= Math.sign(v) * 4;
    acc -= Math.sign(v) * (0.3 + 0.00125 * v * v); if (!gas && v > 1) acc -= rpm / 7000 * 0.9;
    acc -= 9.81 * slope * Math.cos(heading);
    v = cl(v + acc * dt, -10, CAR.top); if (!gas && !brake && Math.abs(v) < 0.35) v = 0; sp = Math.abs(v);
    // Max steering angle is limited by a lateral-acceleration budget, so full lock at 200 km/h is a lane change, not a spin.
    const aLat = (12 + CAR.grip * 1.1) * (hand ? 1.5 : 1);
    steerMax = Math.min(CAR.steer / (1 + sp * 0.02), Math.atan(aLat * 2.45 / Math.max(1, v * v)));
    let yawT = Math.tan(steer * steerMax) * v / 2.45; if (hand && sp > 5) yawT *= 1.7;
    yawRate = mix(yawRate, yawT, 1 - Math.exp(-(hand ? 3 : 8) * dt)); const dh = yawRate * dt; heading += dh; if (sp > 3) beta -= dh * (hand ? 0.95 : 0.55);
    const gripRate = (hand ? 1.1 : CAR.grip) * Math.sqrt(Math.max(0.2, 1 - Math.pow(cl(Math.abs(acc) / 15, 0, 1), 2)));
    beta *= Math.exp(-gripRate * dt * (0.4 + Math.min(1, sp / 8))); beta = cl(beta, -1.1, 1.1); if (sp < 1.5) beta *= Math.exp(-10 * dt);
    const mv = heading + beta, dsd = v * Math.cos(mv) / Math.max(0.77, 1 + d * curve); s += dsd * dt; d += v * Math.sin(mv) * dt; heading -= curve * dsd * dt;
    if (heading > PI) heading -= 2 * PI; if (heading < -PI) heading += 2 * PI; lat = v * Math.sin(beta); dist += sp * dt;
    const o = pool[((Math.floor(s / L) % POOL) + POOL) % POOL]; if (s < -200) { s = -200; v *= -0.25; bump(true); }
    if (d < -5.72) { d = -5.72; wallHit(-1); }
    if (d > 5.2 && o.barrier) { d = 5.2; wallHit(1); }
    if (d > 7.5 && !o.barrier) { falling = true; dropV = Math.abs(v) * slope; }
    if (o.obs && !o.hit && Math.abs(s - o.obs.s) < 2.65 && Math.abs(d - o.obs.d) < 1.65) { o.hit = true; bump(true); v *= 0.35; beta += d < o.obs.d ? -0.4 : 0.4; }
    roll = mix(roll, cl(yawRate * v * 0.011 * CAR.roll, -0.15 * CAR.roll, 0.15 * CAR.roll), 1 - Math.exp(-4 * dt));
    pitch = mix(pitch, cl((v - old) / dt * 0.009 * CAR.pitch, -0.1 * CAR.pitch, 0.075 * CAR.pitch), 1 - Math.exp(-5 * dt));
    bv += (-bob * CAR.k - bv * CAR.c + S(s * 2.6) * sp * 0.065 * CAR.bump) * dt; bob += bv * dt;
  } else {
    dropV -= 9.81 * dt; drop += dropV * dt; s += v * Math.cos(heading) * dt; d += Math.max(2, sp * 0.3) * dt; roll += dt * 0.64;
    if (drop < -17) {
      crashes++; falling = false; drop = dropV = 0; s = lastCp; d = 2.4; v = lat = heading = beta = yawRate = steer = roll = 0; hit = 0; bv = 0;
      clearTraffic(true); toast(t('fall'), 2.2); camSnap = true;
    }
  }
  if (!falling && s >= cp + 500) { cp += 500; lastCp = cp; toast(t('checkpoint', { n: cp / 500 }), 1.6); }
  if (dist > best) best = dist; runTime += dt;
  clock += dt; phase -= dt * phaseRate; updateWorld(); updTraffic(dt);
  if (v < -0.3) gear = 1;
  const target = Math.max(850, sp * ratios[gear] * 93 + gas * 300);
  if (!shift && target > 6550 && gear < 6) { gear++; shift = 0.19; } else if (!shift && target < 2350 && gear > 1) { gear--; shift = 0.14; }
  rpm = mix(rpm, Math.min(target, 7200), 1 - Math.exp(-10 * dt));
  const slip = (hand && sp > 7) || (Math.abs(beta) > 0.2 && sp > 6); effects(dt, slip);
  if (audio && mode === 'run') {
    const tt = audio.currentTime;
    exhaust.frequency.setTargetAtTime(rpm / 60 * 1.5 * CAR.sound, tt, 0.045); whine.frequency.setTargetAtTime(rpm / 60 * 3 * CAR.sound, tt, 0.05); sub.frequency.setTargetAtTime(rpm / 60 * 0.75 * CAR.sound, tt, 0.05);
    gain(motor, 0.085 + gas * 0.115); gain(wind, 0.008 + v * v * 0.00009); gain(skid, slip ? 0.64 : 0);
  }
}

/* ---------- traffic: real models, both directions, AI following, horns, solid collisions ---------- */
const TYPES = [
  { k: 'tesla', len: 4.7, w: 1.85, sp: [15, 22], wt: .17, mass: 1.6 }, { k: 'family-sedan', len: 4.9, w: 1.9, sp: [14, 20], wt: .17, mass: 1.6 },
  { k: 'pickup-truck', len: 5.3, w: 2, sp: [13, 19], wt: .14, mass: 2.2 }, { k: 'yellow-taxi', len: 5.05, w: 1.95, sp: [14, 20], wt: .1, mass: 1.7 },
  { k: 'peugeot', len: 4.3, w: 1.8, sp: [14, 20], wt: .12, mass: 1.4 }, { k: 'van', len: 4.3, w: 1.9, sp: [11, 16], wt: .1, mass: 2 },
  { k: 'truck', len: 20, w: 2.6, sp: [9, 13], wt: .2, mass: 14 }];
const PAINTS = [0xe8e8e6, 0x1d1f22, 0x8a8f94, 0x5b0f12, 0x1f3550, 0x2d3b2f, 0xb8b2a2];
function clearTraffic(near) { for (const c of traffic) world.remove(c.mesh); traffic = []; spawnT = near ? 4 : 3; }
function spawnTraffic() {
  if (traffic.length >= 4) return;
  const dirP = Math.cos(heading) * (v < -0.2 ? -1 : 1) >= 0 ? 1 : -1; let r = Math.random(), ty = TYPES[0];
  for (const q of TYPES) { if (r < q.wt) { ty = q; break; } r -= q.wt; }
  if (!models[ty.k]) return;
  const oncoming = Math.random() < 0.55, dir = oncoming ? -dirP : dirP, lane = dir > 0 ? 2.55 : -2.55, ss = s + dirP * (190 + Math.random() * 90);
  if (ss < -150) return; if (traffic.some(c => Math.abs(c.s - ss) < 45)) return;
  const m = models[ty.k].clone(true);
  if (ty.k === 'tesla') { const col = PAINTS[Math.random() * PAINTS.length | 0]; m.traverse(x => { if (x.isMesh && x.material && /paint/i.test(x.material.name + x.name)) { x.material = x.material.clone(); x.material.color.setHex(col); } }); }
  world.add(m);
  const spd = ty.sp[0] + Math.random() * (ty.sp[1] - ty.sp[0]);
  traffic.push({ t: ty, s: ss, lane, dir, speed: spd, target: spd, mesh: m, honk: Math.random() * 2, crashed: false });
}
function updTraffic(dt) {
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
    } else c.speed *= Math.exp(-2.5 * dt);
    c.s += c.dir * c.speed * dt;
    if (Math.abs(c.s - s) > 420 || c.s < -230) { world.remove(c.mesh); traffic.splice(k, 1); continue; }
    if (!falling) {
      const he = Math.abs(Math.cos(heading)), hs = Math.abs(Math.sin(heading)), pl = 2.2 * he + 0.98 * hs, pw = 2.2 * hs + 0.98 * he;
      const ox = pl + c.t.len / 2 - Math.abs(s - c.s), oy = pw + c.t.w / 2 - Math.abs(d - c.lane);
      if (ox > 0 && oy > 0) {
        const cvs = c.dir * c.speed, rel = pvs - cvs, mP = 1.25, mC = c.t.mass;
        if (ox < oy * 1.2) {
          const sg = Math.sign(s - c.s) || 1; s += sg * (ox + 0.02);
          const vf = (mP * pvs + mC * cvs) / (mP + mC), np = vf + sg * Math.abs(rel) * 0.18, cm = Math.cos(heading + beta);
          if (Math.abs(cm) > 0.25) v = np / cm; else v *= 0.3;
          const nc = vf - sg * Math.abs(rel) * 0.18 * mP / mC; c.speed = Math.max(0, nc * c.dir);
          if (Math.abs(rel) > 7) c.crashed = true; if (Math.abs(rel) > 2.5) bump(true); pvs = v * Math.cos(heading + beta);
        } else {
          const sg = Math.sign(d - c.lane) || 1; d += sg * (oy + 0.02); const into = v * Math.sin(heading + beta) * -sg;
          if (into > 0) v *= Math.max(0.5, 1 - into * 0.05);
          beta += sg * 0.25 * Math.sign(v || 1); yawRate += sg * 0.6; if (Math.abs(rel) > 3 || into > 2) bump(true); if (Math.abs(rel) > 9) c.crashed = true;
        }
      }
    }
    const p = point(c.s, c.lane, 0), a = angle(c.s), pt = Math.atan((height(c.s + 1) - height(c.s - 1)) / 2);
    c.mesh.position.copy(p); c.mesh.rotation.set(pt * c.dir, -a + (c.dir > 0 ? 0 : PI) + (c.crashed ? 0.25 : 0), 0, 'YXZ');
  }
}

/* ================================================================== */
/*  Camera + rendering                                                  */
/* ================================================================== */
const camAim = V(), wpos = V(), look = V(), camBase = V();
let camLift = 0, camSnap = false;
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
  carWheels.forEach(w => w.rotation.x += v * dt / 0.34); carSteer.forEach(w => w.rotation.y = -wheelSteer * 0.9);
  car.pods.forEach(q => { q.rotation.x = -night * 0.38; q.position.y = 0.68 + night * 0.14; });
  headlights.forEach(l => l.intensity = night * 260); white.emissiveIntensity = 0.2 + night * 4;
  const braking = keys.ArrowDown || keys.KeyS;
  tail.emissiveIntensity = braking ? 4.5 : 0.6 + night * 1.2;
  if (brakeMats) brakeMats.forEach(m => m.emissiveIntensity = braking ? 6 : 0.3 + night * 2);
  trafficLights.forEach(m => m.opacity = 0.15 + night * 0.85);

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
  if (falling) wpos.y = Math.max(wpos.y, height(s) + 1);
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
  }
  car.body.visible = !(camMode === 1 && mode === 'run');
  cam.up.set(roll * (camMode === 1 ? 0.6 : 0.19), 1, 0).normalize(); cam.lookAt(camAim);
  const f = mode === 'menu' ? 46 : (camMode === 1 ? 66 : camMode === 2 ? 42 : 56) + Math.abs(v) * 0.15;
  // in the menu, shift the picture so the car sits beside the panel instead of under it
  const vo = mode === 'menu' && innerWidth > 760 ? (lang === 'fa' ? 1 : -1) * Math.min(250, innerWidth * 0.19) : 0;
  if (vo !== viewOff) { viewOff = vo; if (vo) cam.setViewOffset(innerWidth, innerHeight, vo, 0, innerWidth, innerHeight); else cam.clearViewOffset(); }
  if (Math.abs(cam.fov - f) > 0.04) { cam.fov = f; cam.updateProjectionMatrix(); }

  // sky, sun and fog
  const w = skyColors(day), fogC = skyU.fogC.value;
  const dir = skyU.dir.value.set(-0.59, S(phase), -0.77).normalize();
  const sunUp = sstep(-0.02, 0.12, dir.y), moon = sstep(0.05, 0.25, -dir.y) * night;
  if (sunUp > 0.001 || moon < 0.001) { sun.position.copy(p).addScaledVector(dir, 90); sun.intensity = day * 3.4 * sunUp; sun.color.copy(SUN_LOW).lerp(SUN_HIGH, w); }
  else { sun.position.copy(p).addScaledVector(dir, -90); sun.intensity = 0.55 * moon; sun.color.copy(MOON_C); }
  sun.target.position.copy(p);
  hemi.intensity = 0.55 + day * 0.75; hemi.color.copy(skyU.zenC.value).lerp(fogC, 0.5).multiplyScalar(1.6).lerp(NIGHT_AMB, night);
  hemi.groundColor.setRGB(0.20, 0.18, 0.13).multiplyScalar(0.35 + day * 0.65);
  world.fog.color.copy(fogC); gl.setClearColor(fogC);
  skyU.day.value = day; skyU.time.value = clock;
  if (Math.abs(day - envDay) > 0.05) { envDay = day; refreshEnv(day); }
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

applyLang(); applyTod(); refreshToggles();
resetRun(); mode = 'menu'; phase = TOD[tod].phase;

/* ---------- loading ---------- */
(async () => {
  setStatus('loadingModels');
  await equip(); const f = playerModels[CAR.id];
  const defs = [['tesla', 4.7, PI], ['family-sedan', 4.9, PI], ['pickup-truck', 5.3, PI], ['yellow-taxi', 5.05, PI], ['peugeot', 4.3, PI], ['van', 4.3, -PI / 2], ['truck', 20, PI]];
  await Promise.all(defs.map(async ([k, len, yaw]) => {
    const r = await loadModel(k, len, yaw); if (!r) return;
    if (k === 'van') r.wrap.traverse(m => { if (m.isMesh && m.material && m.material.name === 'body') m.material.color.setHex(0xcfc6ae); });
    if (k === 'truck') r.wrap.traverse(m => { if (m.isMesh && m.material && m.material.name === 'tyre') m.material.color.setHex(0x151515); });
    addLamps(r.wrap, r.box); models[k] = r.wrap;
  }));
  setStatus(f ? 'modelsReady' : 'modelFallback');
  window.__pass86 = { ready: true };
})();

/* ---------- main loop ---------- */
let prev = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.07, (now - prev) / 1000); prev = now;
  if (!paused && mode === 'run') {
    acc += dt; while (acc >= 1 / 120 && mode === 'run') { physics(1 / 120); acc -= 1 / 120; }
    draw(dt); adapt(dt);
  } else if (mode === 'menu') { clock += dt; draw(dt); }
  else updateMsg(dt);
  gl.render(world, cam); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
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
window.__pass86dbg = { foldCheck, intrude, camClear, camInfo: () => ({ cam: cam.position.toArray().map(x => +x.toFixed(1)), aim: camAim.toArray().map(x => +x.toFixed(1)), car: point(s, d, 0).toArray().map(x => +x.toFixed(1)), lift: camLift, fov: cam.fov }), step: dt => { for (let i = 0; i < Math.round(dt * 120) && mode === 'run'; i++) physics(1 / 120); draw(dt); }, fillTime: n => { const t0 = performance.now(); for (let i = 0; i < 10; i++) fill(pool[0], n + i); const t1 = performance.now(); for (let i = 0; i < 10; i++) fill(pool[0], n + i); return [(t1 - t0) / 10, (performance.now() - t1) / 10]; }, get state() { return { s, d, v, mode, paused, camMode, steerMax }; }, keys: () => keys, start, goMenu, pause, setCam: m => { camMode = m; }, setPhase: ph => { phase = ph; }, warp: (ss, dd) => { s = ss; d = dd; camSnap = true; updateWorld(); }, sim: sec => { for (let i = 0; i < sec * 120 && mode === 'run'; i++) physics(1 / 120); camSnap = true; draw(1 / 30); }, cam };
} catch (e) {
  console.error(e); const st = $('status'); if (st) st.textContent = t('initFail');
}
})();
