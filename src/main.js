import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PAGES, createSpread, setSpreadFold, applySpreadPull, setTravelerModel } from './scenes.js';
import { paperMaterial, seededRandom } from './paper.js';
import {
  computeTransitionState, triggerObjectInteraction, stepSpreadAnimations,
  resetSpreadAnimations, hasActiveSpreadAnimations, resolveKeyAction,
  isPrimaryPointerEvent, computeByteProgress, createQualityMonitor,
} from './book-logic.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const loading = $('loading');
const barFill = $('barFill');
const pct = $('pct');
const prevBtn = $('prevBtn');
const nextBtn = $('nextBtn');
const mechanismBtn = $('mechanismBtn');
const soundBtn = $('soundBtn');
const pageDots = $('pageDots');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot') === '1';
const requestedPage = Number.parseInt(params.get('page') || '1', 10);
const initialPage = Number.isFinite(requestedPage) ? THREE.MathUtils.clamp(requestedPage - 1, 0, PAGES.length - 1) : 0;

window.__SCENE_READY__ = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2D1B14');
scene.fog = new THREE.Fog('#2D1B14', 34, 78);

const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.1, 180);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: shotMode });
} catch (error) {
  window.showError(`현재 브라우저에서 웹 그래픽을 시작할 수 없습니다: ${error.message || error}`, { force: true });
  throw error;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
stage.appendChild(renderer.domElement);
renderer.domElement.setAttribute('aria-label', '3D 팝업북 화면: 드래그로 회전하고 휠로 확대하며, 캐릭터를 누르거나 당김 탭을 움직여 보세요');
renderer.domElement.setAttribute('role', 'img');

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !shotMode && !reducedMotion;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.78;
controls.panSpeed = 0.55;
controls.minDistance = 8;
controls.maxDistance = 42;
controls.minPolarAngle = 0.30;
controls.maxPolarAngle = 1.43;
controls.minAzimuthAngle = -1.28;
controls.maxAzimuthAngle = 1.28;
controls.target.set(0, 1.65, 0);

let needsRender = true;
let contextLost = false;
const qualityMonitor = createQualityMonitor();
let qualityReduced = false;

function requestRender() {
  needsRender = true;
  if (shotMode && !contextLost) {
    renderer.render(scene, camera);
    needsRender = false;
  }
}

controls.addEventListener('change', requestRender);

renderer.domElement.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  contextLost = true;
  if (!shotMode) renderer.setAnimationLoop(null);
  qualityMonitor.resetTiming();
  showToast('그래픽 장치를 복구하는 중입니다...');
});

renderer.domElement.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  requestRender();
  if (!shotMode && !document.hidden) renderer.setAnimationLoop(animate);
  showToast('화면을 복구했습니다');
});

scene.add(new THREE.HemisphereLight('#FFF0D6', '#3B2B30', 1.75));
const keyLight = new THREE.DirectionalLight('#FFE0B5', 2.65);
keyLight.position.set(-7.5, 12, 7);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -10;
keyLight.shadow.camera.right = 10;
keyLight.shadow.camera.top = 10;
keyLight.shadow.camera.bottom = -10;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 35;
keyLight.shadow.normalBias = 0.035;
keyLight.shadow.bias = -0.00015;
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight('#C9D8EE', 0.85);
fillLight.position.set(8, 6, -5);
scene.add(fillLight);
const bounceLight = new THREE.DirectionalLight('#D9A574', 0.32);
bounceLight.position.set(0, 2, 8);
scene.add(bounceLight);

function createWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(20261029);
  const gradient = ctx.createLinearGradient(0, 0, 0, 1024);
  gradient.addColorStop(0, '#70472E');
  gradient.addColorStop(0.48, '#5C3624');
  gradient.addColorStop(1, '#4B2B1E');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 185; i += 1) {
    const y = random() * 1024;
    const amplitude = 2 + random() * 12;
    const frequency = 0.004 + random() * 0.009;
    ctx.beginPath();
    for (let x = -20; x <= 1044; x += 18) {
      const yy = y + Math.sin(x * frequency + i) * amplitude + Math.sin(x * 0.018 + i * 2.1) * 1.6;
      if (x === -20) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    const light = random() > 0.52;
    ctx.strokeStyle = light ? `rgba(232,171,112,${0.018 + random() * 0.05})` : `rgba(39,17,12,${0.025 + random() * 0.07})`;
    ctx.lineWidth = 0.7 + random() * 2.2;
    ctx.stroke();
  }
  for (let i = 0; i < 11; i += 1) {
    const x = random() * 1024;
    const y = random() * 1024;
    ctx.strokeStyle = 'rgba(45,20,13,.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 22 + random() * 50, 5 + random() * 9, random() * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 5);
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

const table = new THREE.Mesh(
  new THREE.PlaneGeometry(180, 180),
  new THREE.MeshStandardMaterial({ map: createWoodTexture(), color: '#B58B71', roughness: 0.79, metalness: 0 }),
);
table.rotation.x = -Math.PI / 2;
table.position.y = -0.095;
table.receiveShadow = true;
scene.add(table);

const bookRoot = new THREE.Group();
bookRoot.rotation.y = -0.055;
scene.add(bookRoot);

function turningPage(direction) {
  const pivot = new THREE.Group();
  pivot.position.y = 0.295;
  const page = new THREE.Mesh(new THREE.BoxGeometry(5.42, 0.025, 6.98), paperMaterial('#F4E7C6'));
  page.position.x = direction > 0 ? 2.71 : -2.71;
  page.castShadow = true;
  page.receiveShadow = true;
  pivot.add(page);
  pivot.visible = false;
  bookRoot.add(pivot);
  return pivot;
}
const nextTurningPage = turningPage(1);
const prevTurningPage = turningPage(-1);

const spreadCache = new Map();
let currentSpread = null;
let currentIndex = initialPage;
let transition = null;
let pullTween = null;

function getSpread(index) {
  if (!spreadCache.has(index)) {
    const spread = createSpread(index);
    spread.position.y = 0.285;
    spreadCache.set(index, spread);
    bookRoot.add(spread);
    applySpreadPull(spread, 0);
  }
  return spreadCache.get(index);
}

function updateUI() {
  const meta = PAGES[currentIndex];
  $('sceneTitle').textContent = meta.title;
  $('pageText').textContent = `${currentIndex + 1} / ${PAGES.length}페이지`;
  mechanismBtn.textContent = meta.hint;
  mechanismBtn.setAttribute('aria-label', `${meta.hint}. 눌러서도 움직일 수 있습니다`);
  prevBtn.disabled = currentIndex === 0 || Boolean(transition);
  nextBtn.disabled = currentIndex === PAGES.length - 1 || Boolean(transition);
  [...pageDots.children].forEach((dot, index) => {
    dot.classList.toggle('active', index === currentIndex);
    dot.disabled = Boolean(transition);
    dot.setAttribute('aria-current', index === currentIndex ? 'page' : 'false');
  });
}

PAGES.forEach((page, index) => {
  const dot = document.createElement('button');
  dot.type = 'button';
  dot.className = 'page-dot';
  dot.setAttribute('aria-label', `${index + 1}페이지로 이동: ${page.title}`);
  dot.title = page.title;
  dot.addEventListener('click', () => goTo(index));
  pageDots.appendChild(dot);
});

function goTo(index) {
  if (transition || index === currentIndex || index < 0 || index >= PAGES.length || !currentSpread) return;
  cancelTabDrag();
  pointerStart = null;
  const direction = index > currentIndex ? 1 : -1;
  const from = currentSpread;
  resetSpreadAnimations(from);
  const to = getSpread(index);
  setSpreadFold(to, 0);
  applySpreadPull(to, 0);
  pullTween = null;
  currentIndex = index;
  currentSpread = to;
  const pivot = direction > 0 ? nextTurningPage : prevTurningPage;
  pivot.visible = true;
  pivot.rotation.z = 0;
  const duration = reducedMotion || shotMode ? 0 : 1380;
  to.visible = duration === 0;
  transition = {
    from, to, pivot, direction,
    start: performance.now(),
    duration,
  };
  updateUI();
  playPaperSound();
  if (duration === 0) updateTransition(transition.start);
  requestRender();
}

function updateTransition(now) {
  if (!transition) return;
  const t = transition.duration === 0 ? 1 : Math.min(1, (now - transition.start) / transition.duration);
  const state = computeTransitionState(t);
  setSpreadFold(transition.from, state.oldFold);
  setSpreadFold(transition.to, state.newFold);
  transition.from.visible = state.fromVisible;
  transition.to.visible = state.toVisible;
  transition.pivot.rotation.z = transition.direction * state.turn * Math.PI;
  transition.pivot.visible = state.pivotVisible;
  if (state.done) {
    transition.from.visible = false;
    transition.to.visible = true;
    setSpreadFold(transition.to, 1);
    transition.pivot.visible = false;
    transition.pivot.rotation.z = 0;
    transition = null;
    updateUI();
    $('live').textContent = `${PAGES[currentIndex].title}, ${currentIndex + 1}페이지를 펼쳤습니다`;
  }
}

function setPull(value) {
  if (!currentSpread || transition) return;
  pullTween = null;
  applySpreadPull(currentSpread, value);
  requestRender();
}

function tweenPull(target) {
  if (!currentSpread || transition) return;
  const from = currentSpread.userData.pullValue;
  if (reducedMotion || shotMode) {
    applySpreadPull(currentSpread, target);
    requestRender();
    return;
  }
  pullTween = { from, to: target, start: performance.now(), duration: 520 };
  requestRender();
}

function updatePullTween(now) {
  if (!pullTween || !currentSpread) return;
  const t = Math.min(1, (now - pullTween.start) / pullTween.duration);
  const eased = 1 - Math.pow(1 - t, 3);
  applySpreadPull(currentSpread, THREE.MathUtils.lerp(pullTween.from, pullTween.to, eased));
  if (t >= 1) pullTween = null;
}

let toastTimer;
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

function updateCameraProjection() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.aspect = aspect;
  camera.fov = aspect < 0.78 ? 43 : aspect < 1.15 ? 39 : 35;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  controls.update();
  requestRender();
  return aspect;
}

function resetCamera() {
  const aspect = updateCameraProjection();
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const fitHeight = 7.5 / (2 * Math.tan(verticalFov / 2));
  const fitWidth = 12.5 / (2 * Math.tan(horizontalFov / 2));
  const distance = Math.max(fitHeight, fitWidth) * (aspect < 0.78 ? 1.10 : 1.38);
  const direction = new THREE.Vector3(0.70, 0.60, 1.16).normalize();
  controls.target.set(0, 1.00, 0);
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  controls.update();
  controls.saveState();
  requestRender();
}

prevBtn.addEventListener('click', () => goTo(currentIndex - 1));
nextBtn.addEventListener('click', () => goTo(currentIndex + 1));
mechanismBtn.addEventListener('click', () => {
  if (!currentSpread) return;
  tweenPull(currentSpread.userData.pullValue > 0.5 ? 0 : 1);
});
$('resetBtn').addEventListener('click', () => {
  resetCamera();
  showToast('시점을 처음 위치로 되돌렸습니다');
});

const raycaster = new THREE.Raycaster();
raycaster.layers.enable(1);
const pointer = new THREE.Vector2();
let tabDrag = null;
let pointerStart = null;

function setRayFromEvent(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / (rect.width || 1)) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / (rect.height || 1)) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
}

function isObjectBranchVisible(object) {
  let current = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function isRayOverTab() {
  if (!currentSpread || transition || !currentSpread.visible) return false;
  return raycaster.intersectObject(currentSpread.userData.tab, true).length > 0;
}

function findClickableFromRay() {
  if (!currentSpread || transition || !currentSpread.visible) return null;
  const targets = currentSpread.userData.clickableHitTargets.filter(isObjectBranchVisible);
  if (!targets.length) return null;
  const hits = raycaster.intersectObjects(targets, true);
  if (!hits.length) return null;
  let object = hits[0].object;
  while (object) {
    if (object.userData.clickable) return object;
    if (object.userData.clickRoot) return object.userData.clickRoot;
    object = object.parent;
  }
  return null;
}

function cancelTabDrag() {
  if (!tabDrag) return;
  const { pointerId } = tabDrag;
  tabDrag = null;
  controls.enabled = true;
  if (renderer.domElement.hasPointerCapture(pointerId)) {
    renderer.domElement.releasePointerCapture(pointerId);
  }
  renderer.domElement.style.cursor = 'grab';
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (!isPrimaryPointerEvent(event)) return;
  setRayFromEvent(event);
  if (isRayOverTab()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    pullTween = null;
    pointerStart = null;
    tabDrag = {
      pointerId: event.pointerId,
      y: event.clientY,
      pull: currentSpread.userData.pullValue,
      moved: false,
    };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.style.cursor = 'ns-resize';
    return;
  }
  pointerStart = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
}, { capture: true });

renderer.domElement.addEventListener('pointermove', (event) => {
  if (tabDrag) {
    if (event.pointerId !== tabDrag.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const delta = event.clientY - tabDrag.y;
    tabDrag.moved ||= Math.abs(delta) > 4;
    applySpreadPull(currentSpread, tabDrag.pull + delta / 170);
    requestRender();
    return;
  }
  if (event.pointerType === 'mouse' && currentSpread && !transition) {
    setRayFromEvent(event);
    renderer.domElement.style.cursor = isRayOverTab()
      ? 'ns-resize'
      : findClickableFromRay()
        ? 'pointer'
        : 'grab';
  }
}, { capture: true });

renderer.domElement.addEventListener('pointerup', (event) => {
  if (tabDrag) {
    if (event.pointerId !== tabDrag.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const moved = tabDrag.moved;
    cancelTabDrag();
    if (!moved && currentSpread) tweenPull(currentSpread.userData.pullValue > 0.5 ? 0 : 1);
    return;
  }
  if (!isPrimaryPointerEvent(event)) return;
  if (
    pointerStart
    && pointerStart.pointerId === event.pointerId
    && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < 6
  ) {
    setRayFromEvent(event);
    const target = findClickableFromRay();
    if (target) triggerClickable(target);
  }
  if (pointerStart && pointerStart.pointerId === event.pointerId) {
    pointerStart = null;
  }
}, { capture: true });

renderer.domElement.addEventListener('pointercancel', (event) => {
  if (tabDrag && event.pointerId === tabDrag.pointerId) {
    cancelTabDrag();
  }
  if (pointerStart && pointerStart.pointerId === event.pointerId) {
    pointerStart = null;
  }
}, { capture: true });

function triggerClickable(target) {
  triggerObjectInteraction(target, performance.now(), { reducedMotion, shotMode });
  showToast(target.userData.clickLabel || PAGES[currentIndex].toast);
  playChime();
  requestRender();
}

window.addEventListener('keydown', (event) => {
  const action = resolveKeyAction(event, document.activeElement?.tagName);
  if (!action) return;
  if (action === 'prev') { event.preventDefault(); goTo(currentIndex - 1); }
  if (action === 'next') { event.preventDefault(); goTo(currentIndex + 1); }
  if (action === 'reset') {
    resetCamera();
    showToast('시점을 처음 위치로 되돌렸습니다');
  }
  if (action === 'togglePull') {
    event.preventDefault();
    if (currentSpread) tweenPull(currentSpread.userData.pullValue > 0.5 ? 0 : 1);
  }
});

let audioContext = null;
let masterGain = null;
let soundEnabled = false;
let soundToggling = false;
let suspendTimer = null;
let paperNoiseBuffer = null;
const ambientNodes = [];

function ensureAudio() {
  if (audioContext) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  audioContext = new AudioContext();
  masterGain = audioContext.createGain();
  masterGain.gain.value = 0;
  masterGain.connect(audioContext.destination);
  [174.61, 261.63, 349.23].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.value = 0.013 / (index + 1);
    oscillator.connect(gain).connect(masterGain);
    oscillator.start();
    ambientNodes.push(oscillator, gain);
  });
}

soundBtn.addEventListener('click', async () => {
  if (soundToggling) return;
  soundToggling = true;
  try {
    ensureAudio();
    if (!audioContext) {
      showToast('현재 브라우저는 배경 소리를 지원하지 않습니다');
      return;
    }
    clearTimeout(suspendTimer);
    if (audioContext.state === 'suspended') {
      await audioContext.resume();
    }
    soundEnabled = !soundEnabled;
    masterGain.gain.setTargetAtTime(soundEnabled ? 0.65 : 0, audioContext.currentTime, 0.08);
    if (!soundEnabled) {
      suspendTimer = setTimeout(() => {
        if (!soundEnabled && audioContext && audioContext.state === 'running') {
          audioContext.suspend().catch(() => {});
        }
      }, 250);
    }
    soundBtn.setAttribute('aria-pressed', String(soundEnabled));
    soundBtn.setAttribute('aria-label', soundEnabled ? '배경 소리 끄기' : '배경 소리 켜기');
    soundBtn.title = soundEnabled ? '배경 소리 끄기' : '배경 소리 켜기';
  } catch {
    soundEnabled = false;
    soundBtn.setAttribute('aria-pressed', 'false');
    soundBtn.setAttribute('aria-label', '배경 소리 켜기');
    soundBtn.title = '배경 소리 켜기';
    showToast('현재 환경에서는 배경 소리를 재생할 수 없습니다');
  } finally {
    soundToggling = false;
  }
});

function getPaperNoiseBuffer() {
  if (paperNoiseBuffer || !audioContext) return paperNoiseBuffer;
  const length = Math.floor(audioContext.sampleRate * 0.20);
  const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  const random = seededRandom(20261214);
  for (let i = 0; i < length; i += 1) data[i] = (random() * 2 - 1) * Math.pow(1 - i / length, 1.8);
  paperNoiseBuffer = buffer;
  return paperNoiseBuffer;
}

function playPaperSound() {
  if (!soundEnabled || !audioContext) return;
  const buffer = getPaperNoiseBuffer();
  if (!buffer) return;
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  filter.type = 'bandpass';
  filter.frequency.value = 1350;
  filter.Q.value = 0.65;
  gain.gain.value = 0.12;
  source.buffer = buffer;
  source.connect(filter).connect(gain).connect(masterGain);
  source.start();
}

function playChime() {
  if (!soundEnabled || !audioContext) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(660, audioContext.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(990, audioContext.currentTime + 0.16);
  gain.gain.setValueAtTime(0.06, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.35);
  oscillator.connect(gain).connect(masterGain);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.36);
}

window.addEventListener('resize', () => {
  updateCameraProjection();
});

const loader = new GLTFLoader();
const loadProgress = [
  { loaded: 0, total: 6940, done: false },
  { loaded: 0, total: 5311212, done: false },
];

function updateLoadProgress() {
  const progress = computeByteProgress(loadProgress);
  barFill.style.width = `${progress}%`;
  pct.textContent = `${progress}%`;
}

function loadTracked(url, index) {
  return loader.loadAsync(url, (event) => {
    loadProgress[index].loaded = event.loaded;
    if (event.lengthComputable && event.total > 0) {
      loadProgress[index].total = event.total;
    }
    updateLoadProgress();
  }).then((gltf) => {
    loadProgress[index].done = true;
    if (loadProgress[index].total > 0) {
      loadProgress[index].loaded = loadProgress[index].total;
    }
    updateLoadProgress();
    return gltf;
  });
}

Promise.all([
  loadTracked('./model.glb', 0),
  loadTracked('./little-prince-fox.glb', 1),
]).then(([book, characters]) => {
  book.scene.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  bookRoot.add(book.scene);
  setTravelerModel(characters.scene);
  currentSpread = getSpread(initialPage);
  currentSpread.visible = true;
  setSpreadFold(currentSpread, 1);
  resetCamera();
  updateUI();
  barFill.style.width = '100%';
  pct.textContent = '100%';
  renderer.render(scene, camera);
  needsRender = false;
  requestAnimationFrame(() => {
    loading.classList.add('done');
    loading.setAttribute('aria-hidden', 'true');
    setTimeout(() => {
      if (loading.classList.contains('done')) loading.hidden = true;
    }, 450);
  });
  window.__SCENE_READY__ = true;
}).catch((error) => {
  window.showError(`모형을 불러오지 못했습니다: ${error.message || error}`, { force: true });
});

function animate(now) {
  if (contextLost || document.hidden) return;
  let didRender = false;
  if (transition) {
    updateTransition(now);
    needsRender = true;
  }
  if (pullTween) {
    updatePullTween(now);
    needsRender = true;
  }
  if (currentSpread && hasActiveSpreadAnimations(currentSpread)) {
    stepSpreadAnimations(currentSpread, now);
    needsRender = true;
  }
  if (controls.update()) {
    needsRender = true;
  }
  if (needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
    didRender = true;
  }
  if (didRender) {
    if (!qualityReduced && qualityMonitor.recordFrame(now)) {
      qualityReduced = true;
      renderer.setPixelRatio(1);
      renderer.setSize(window.innerWidth, window.innerHeight);
      keyLight.shadow.mapSize.set(1024, 1024);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      needsRender = true;
    }
  } else {
    qualityMonitor.resetTiming();
  }
}

document.addEventListener('visibilitychange', () => {
  qualityMonitor.resetTiming();
  if (shotMode || contextLost) return;
  if (document.hidden) {
    renderer.setAnimationLoop(null);
  } else {
    needsRender = true;
    renderer.setAnimationLoop(animate);
  }
});

if (!shotMode && !document.hidden) renderer.setAnimationLoop(animate);

window.__seek = (value) => {
  if (currentSpread) applySpreadPull(currentSpread, THREE.MathUtils.clamp(Number(value) || 0, 0, 1));
  controls.update();
  renderer.render(scene, camera);
  needsRender = false;
};
window.__BOOK__ = {
  goTo: (page) => goTo(THREE.MathUtils.clamp(Math.floor(page) - 1, 0, PAGES.length - 1)),
  setPull: (value) => setPull(value),
  resetCamera,
  render: () => renderer.render(scene, camera),
  getInteractionPoints: () => {
    if (!currentSpread) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    const project = (object, useBounds = false) => {
      const point = useBounds
        ? new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3())
        : object.getWorldPosition(new THREE.Vector3());
      point.project(camera);
      return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2 };
    };
    return {
      tab: project(currentSpread.userData.tab),
      clickables: currentSpread.userData.clickables.map((object) => ({ kind: object.userData.clickable, ...project(object, true) })),
    };
  },
  getState: () => ({
    page: currentIndex + 1,
    title: PAGES[currentIndex].title,
    pull: currentSpread?.userData.pullValue ?? 0,
    transitioning: Boolean(transition),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    pixelRatio: renderer.getPixelRatio(),
    qualityReduced,
    cameraPosition: camera.position.toArray(),
    cameraTarget: controls.target.toArray(),
    cameraDistance: controls.getDistance(),
  }),
};
