import * as THREE from 'three';

const canvas = document.getElementById('rings');
if (!canvas) throw new Error('Missing rings canvas');

const compact = matchMedia('(max-width: 760px)').matches;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: compact ? 'low-power' : 'high-performance',
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.5));
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.38;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
camera.position.set(0, 0.55, 7.2);
camera.lookAt(0, 0.05, 0);

scene.environment = studioEnv(renderer);

const gold = new THREE.MeshPhysicalMaterial({
  color: 0xffe08a,
  metalness: 1,
  roughness: 0.1,
  envMapIntensity: 1.25,
  clearcoat: 0.25,
  clearcoatRoughness: 0.1,
});

const pair = new THREE.Group();
const big = new THREE.Mesh(bandGeometry(1.12, 0.36, 0.26, 96), gold);
big.rotation.set(-0.68, 0.2, 0.06);
big.position.set(-0.38, -0.04, 0.2);
const small = new THREE.Mesh(bandGeometry(0.94, 0.28, 0.21, 96), gold);
small.rotation.set(-1.12, -0.38, 0.28);
small.position.set(0.4, 0.06, -0.12);
pair.scale.setScalar(1.35);
pair.add(big, small);
scene.add(pair);

const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(4.4, 2.2),
  new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, depthWrite: false })
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.set(0, -0.55, 0.05);
scene.add(shadow);

const idleSpin = 0.0035;
const maxSpin = 0.066;
const dragGain = 0.012;
const inertiaGain = 0.0086;
const trailMs = 130;
let idle = true;
let dragging = false;
let activePointer = null;
let lastX = 0;
let lastY = 0;
let lastMoveAt = 0;
let spinY = 0;
const trail = [];

function clampSpin(value) {
  return Math.max(-maxSpin, Math.min(maxSpin, value));
}

function rememberMove(now, dx) {
  trail.push({ t: now, dx });
  while (trail.length && now - trail[0].t > trailMs) trail.shift();
}

function releaseSpin(now) {
  while (trail.length && now - trail[0].t > trailMs) trail.shift();
  if (!trail.length || now - lastMoveAt > 180) return 0;
  const dt = Math.max(16, now - trail[0].t);
  let dx = 0;
  for (const sample of trail) dx += sample.dx;
  return clampSpin((dx * inertiaGain) / (dt / 16.67));
}

function stopDrag() {
  if (!dragging) return;
  dragging = false;
  activePointer = null;
  spinY = releaseSpin(performance.now());
  trail.length = 0;
  idle = Math.abs(spinY) < idleSpin;
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  dragging = true;
  idle = false;
  spinY = 0;
  trail.length = 0;
  activePointer = event.pointerId;
  lastX = event.clientX;
  lastY = event.clientY;
  lastMoveAt = performance.now();
  canvas.setPointerCapture(event.pointerId);
  event.preventDefault();
});

canvas.addEventListener('pointermove', (event) => {
  if (!dragging || event.pointerId !== activePointer) return;
  const now = performance.now();
  const dx = event.clientX - lastX;
  pair.rotation.y += dx * dragGain;
  pair.rotation.x += (event.clientY - lastY) * 0.01;
  pair.rotation.x = Math.max(-0.55, Math.min(0.55, pair.rotation.x));
  rememberMove(now, dx);
  lastX = event.clientX;
  lastY = event.clientY;
  lastMoveAt = now;
  event.preventDefault();
});

canvas.addEventListener('pointerup', (event) => {
  if (dragging && event.pointerId === activePointer) {
    const now = performance.now();
    const dx = event.clientX - lastX;
    if (dx) rememberMove(now, dx);
    lastX = event.clientX;
    lastY = event.clientY;
    lastMoveAt = now;
  }
  stopDrag();
});
canvas.addEventListener('pointercancel', stopDrag);
canvas.addEventListener('lostpointercapture', stopDrag);

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const aspect = width / height;
  camera.aspect = aspect;
  const compactView = aspect < 1.4;
  camera.position.z = compactView ? 10.4 : 7.65;
  let scale = compactView ? 1.16 : 1.22;
  if (height < 250) scale *= Math.max(0.9, height / 250);
  pair.scale.setScalar(scale);
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

resize();
const observer = new ResizeObserver(resize);
observer.observe(canvas);

function canvasOnScreen() {
  const rect = canvas.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

renderer.setAnimationLoop(() => {
  if (document.hidden || !canvasOnScreen()) return;
  if (dragging) {
    renderer.render(scene, camera);
    return;
  }
  if (Math.abs(spinY) >= idleSpin) {
    pair.rotation.y += spinY;
    spinY *= 0.982;
    if (Math.abs(spinY) < idleSpin) {
      spinY = 0;
      idle = true;
    }
  } else if (idle) {
    pair.rotation.y += idleSpin;
  }
  renderer.render(scene, camera);
});

function bandGeometry(centerRadius, width, thickness, around) {
  const hw = width / 2;
  const ht = thickness / 2;
  const pts = [];
  const n = 24;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(new THREE.Vector2(centerRadius + Math.cos(a) * ht, Math.sin(a) * hw));
  }
  pts.push(pts[0].clone());
  return new THREE.LatheGeometry(pts, around);
}

function studioEnv(gl) {
  const room = new THREE.Scene();
  const panel = (w, h, color, x, y, z) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel(10, 2.2, 0xfff8ee, 0.2, 3.8, 0.6);
  panel(3.2, 5, 0xffffff, -3.8, 1.2, 0.2);
  panel(2.4, 4.5, 0xfff3d4, 3.4, 1.4, 1.6);
  panel(4, 1.2, 0xe7eef6, -0.4, 2.4, -3.6);
  panel(8, 4, 0x8a7352, 0, -2.8, 0.2);
  const pmrem = new THREE.PMREMGenerator(gl);
  const map = pmrem.fromScene(room, 0.07).texture;
  pmrem.dispose();
  return map;
}

function softShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 60);
  grd.addColorStop(0, 'rgba(70,52,24,0.28)');
  grd.addColorStop(0.5, 'rgba(70,52,24,0.1)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
