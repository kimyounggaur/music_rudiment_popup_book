import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const fillTextCalls = [];

globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') return {};
    return {
      width: 0,
      height: 0,
      getContext() {
        return {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          textAlign: 'left',
          textBaseline: 'alphabetic',
          font: '',
          fillRect() {},
          strokeRect() {},
          fillText(text, x, y, maxWidth) {
            fillTextCalls.push({ text, x, y, maxWidth });
          },
        };
      },
    };
  },
};

const { paperMaterial, storyPlane } = await import('../src/paper.js');
const { createSpread, setSpreadFold, applySpreadPull, setTravelerModel } = await import('../src/scenes.js');
const {
  computeTransitionState,
  triggerObjectInteraction,
  stepSpreadAnimations,
  resolveKeyAction,
  isPrimaryPointerEvent,
  computeByteProgress,
  createQualityMonitor,
} = await import('../src/book-logic.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMockTraveler(width = 1.2, height = 2.4, depth = 1.0) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color: '#d8b17c' }),
  );
  mesh.position.y = height / 2;
  group.add(mesh);
  return group;
}

test('lighthouse stripes stay centered and inside tapered tower', () => {
  const spread = createSpread(4);
  const lighthouse = spread.userData.clickables.find((c) => c.userData.clickable === 'lighthouse');
  assert.ok(lighthouse, 'lighthouse clickable should exist on spread 5');

  lighthouse.position.set(0, 0, 0);
  lighthouse.rotation.set(0, 0, 0);
  lighthouse.scale.set(1, 1, 1);
  lighthouse.updateMatrixWorld(true);

  const stripes = [];
  lighthouse.traverse((child) => {
    if (child.isMesh && child.material?.color?.getHexString() === 'b75f52') {
      stripes.push(child);
    }
  });
  assert.equal(stripes.length, 3);

  for (const stripe of stripes) {
    const box = new THREE.Box3().setFromObject(stripe);
    assert.ok(Math.abs(box.min.x + box.max.x) < 1e-4, `stripe should be centered at x=0, got [${box.min.x}, ${box.max.x}]`);
    assert.ok(box.min.x >= -0.37 && box.max.x <= 0.37, `stripe [${box.min.x}, ${box.max.x}] exceeds tower width`);
  }
});

test('lighthouse beam points left across sea, has unique material, and blinks 3 times cleanly', () => {
  const spread = createSpread(4);
  const lighthouse = spread.userData.clickables.find((c) => c.userData.clickable === 'lighthouse');
  assert.ok(lighthouse?.userData.beam, 'lighthouse should have beam group');
  assert.ok(lighthouse?.userData.beamMaterial, 'lighthouse should store unique beamMaterial');

  const beamBox = new THREE.Box3().setFromObject(lighthouse.userData.beam);
  assert.ok(beamBox.min.x < lighthouse.position.x - 2.5, 'beam should extend leftward toward boat');
  assert.ok(beamBox.min.x >= -5.24 && beamBox.max.x <= 5.24, 'beam should stay within book bounds');

  const cached = paperMaterial('#F6D77D', {
    transparent: true,
    opacity: 0.28,
    emissive: '#F6C75F',
    emissiveIntensity: 0.25,
  });
  assert.notEqual(lighthouse.userData.beamMaterial, cached);

  const baseIntensity = lighthouse.userData.baseEmissiveIntensity;
  const baseOpacity = lighthouse.userData.baseOpacity;
  const baseHex = lighthouse.userData.baseEmissive.getHex();

  triggerObjectInteraction(lighthouse, 1000);

  const sampleAt = (fraction) => {
    stepSpreadAnimations(spread, 1000 + fraction * 1050);
    return {
      intensity: lighthouse.userData.beamMaterial.emissiveIntensity,
      opacity: lighthouse.userData.beamMaterial.opacity,
    };
  };

  const peak1 = sampleAt(1 / 6);
  const trough1 = sampleAt(2 / 6);
  const peak2 = sampleAt(3 / 6);
  const trough2 = sampleAt(4 / 6);
  const peak3 = sampleAt(5 / 6);

  assert.ok(peak1.intensity > baseIntensity + 0.8 && peak1.opacity > baseOpacity + 0.3);
  assert.ok(trough1.intensity < baseIntensity + 0.05 && trough1.opacity < baseOpacity + 0.05);
  assert.ok(peak2.intensity > baseIntensity + 0.8 && peak2.opacity > baseOpacity + 0.3);
  assert.ok(trough2.intensity < baseIntensity + 0.05 && trough2.opacity < baseOpacity + 0.05);
  assert.ok(peak3.intensity > baseIntensity + 0.8 && peak3.opacity > baseOpacity + 0.3);

  const stillActive = stepSpreadAnimations(spread, 1000 + 1050);
  assert.equal(stillActive, false);
  assert.equal(lighthouse.userData.flashStart, 0);
  assert.equal(lighthouse.userData.beamMaterial.emissive.getHex(), baseHex);
  assert.ok(Math.abs(lighthouse.userData.beamMaterial.emissiveIntensity - baseIntensity) < 1e-6);
  assert.ok(Math.abs(lighthouse.userData.beamMaterial.opacity - baseOpacity) < 1e-6);
});

test('rapid clicks and interleaved pull do not cause Y/rotation drift', () => {
  setTravelerModel(makeMockTraveler());

  const cases = [
    { spread: createSpread(0), kind: 'traveler' },
    { spread: createSpread(2), kind: 'whale' },
    { spread: createSpread(4), kind: 'boat' },
  ];

  for (const { spread, kind } of cases) {
    const cleanSpread = createSpread(spread.userData.pageIndex);
    applySpreadPull(cleanSpread, 0.4);
    const cleanTarget = cleanSpread.userData.clickables.find((c) => c.userData.clickable === kind);
    const expectedY = cleanTarget.position.y;
    const expectedRotZ = cleanTarget.rotation.z;

    const target = spread.userData.clickables.find((c) => c.userData.clickable === kind);
    triggerObjectInteraction(target, 1000);
    stepSpreadAnimations(spread, 1180);
    triggerObjectInteraction(target, 1180);
    stepSpreadAnimations(spread, 1360);
    applySpreadPull(spread, 0.65);
    stepSpreadAnimations(spread, 1600);
    triggerObjectInteraction(target, 1600);
    applySpreadPull(spread, 0.4);
    stepSpreadAnimations(spread, 2500);

    assert.ok(Math.abs(target.position.y - expectedY) < 1e-6, `${kind} Y drifted: ${target.position.y} vs ${expectedY}`);
    assert.ok(Math.abs(target.rotation.z - expectedRotZ) < 1e-6, `${kind} rotZ drifted: ${target.rotation.z} vs ${expectedRotZ}`);
  }
});

test('paperMaterial cache key distinguishes emissiveIntensity', () => {
  const m1 = paperMaterial('#F6D77D', { emissive: '#F6C75F', emissiveIntensity: 0.2 });
  const m2 = paperMaterial('#F6D77D', { emissive: '#F6C75F', emissiveIntensity: 0.8 });
  const m1Again = paperMaterial('#F6D77D', { emissive: '#F6C75F', emissiveIntensity: 0.2 });

  assert.notEqual(m1, m2);
  assert.equal(m1.emissiveIntensity, 0.2);
  assert.equal(m2.emissiveIntensity, 0.8);
  assert.equal(m1Again, m1);
});

test('storyPlane passes maxWidth to fillText and omits receiveShadow on MeshBasicMaterial', () => {
  fillTextCalls.length = 0;
  const mesh = storyPlane(['첫째 줄', '둘째 줄', '셋째 줄'], 1);
  assert.equal(mesh.receiveShadow, false);
  const storyCalls = fillTextCalls.slice(0, 3);
  assert.equal(storyCalls.length, 3);
  for (const call of storyCalls) {
    assert.equal(typeof call.maxWidth, 'number');
    assert.ok(call.maxWidth > 0 && call.maxWidth < 1200);
  }
});

test('traveler uses layer-1 12-triangle hitProxy and handles degenerate 0-height model safely', () => {
  setTravelerModel(makeMockTraveler(1.5, 3.0, 1.2));
  const spread = createSpread(0);
  spread.updateMatrixWorld(true);

  const traveler = spread.userData.clickables.find((c) => c.userData.clickable === 'traveler');
  assert.ok(traveler?.userData.hitProxy, 'traveler should expose hitProxy');
  const proxy = traveler.userData.hitProxy;
  assert.equal(proxy.layers.isEnabled(1), true);
  assert.equal(proxy.layers.isEnabled(0), false);
  assert.equal(proxy.geometry.index.count / 3, 12);
  assert.ok(spread.userData.clickableHitTargets.includes(proxy));
  assert.ok(!spread.userData.clickableHitTargets.includes(traveler));

  const proxyCenter = new THREE.Box3().setFromObject(proxy).getCenter(new THREE.Vector3());
  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(proxyCenter.x, proxyCenter.y, proxyCenter.z + 5),
    new THREE.Vector3(0, 0, -1),
  );
  raycaster.layers.enable(1);
  const hits = raycaster.intersectObjects(spread.userData.clickableHitTargets, true);
  assert.equal(hits.length > 0, true);
  assert.equal(hits[0].object.userData.clickRoot, traveler);

  setTravelerModel(new THREE.Group());
  const degSpread = createSpread(0);
  const degTraveler = degSpread.userData.clickables.find((c) => c.userData.clickable === 'traveler');
  assert.ok(Number.isFinite(degTraveler.scale.x) && degTraveler.scale.x > 0);
  assert.ok(Number.isFinite(degTraveler.userData.hitProxy.position.y));
});

test('setSpreadFold lowers elevated objects at fold=0 and restores them at fold=1', () => {
  setTravelerModel(makeMockTraveler());
  for (const pageIndex of [0, 2, 3]) {
    const spread = createSpread(pageIndex);
    applySpreadPull(spread, 0.5);
    const initialYs = spread.userData.foldables.map((obj) => obj.position.y);
    assert.ok(initialYs.some((y) => y > 1.5), `spread ${pageIndex} should have elevated foldables`);

    setSpreadFold(spread, 0);
    for (const obj of spread.userData.foldables) {
      assert.equal(obj.visible, false);
      assert.ok(Math.abs(obj.position.y) < 1e-6, `fold=0 left object at y=${obj.position.y}`);
    }

    setSpreadFold(spread, 1);
    spread.userData.foldables.forEach((obj, idx) => {
      assert.equal(obj.visible, true);
      assert.ok(Math.abs(obj.position.y - initialYs[idx]) < 1e-6);
    });
  }
});

test('computeTransitionState keeps from and to spreads mutually exclusive', () => {
  for (let i = 0; i <= 100; i += 1) {
    const t = i / 100;
    const state = computeTransitionState(t);
    assert.equal(state.fromVisible && state.toVisible, false, `overlap at t=${t}`);
  }
  const start = computeTransitionState(0);
  assert.equal(start.fromVisible, true);
  assert.equal(start.toVisible, false);
  assert.equal(start.done, false);

  const end = computeTransitionState(1);
  assert.equal(end.fromVisible, false);
  assert.equal(end.toVisible, true);
  assert.equal(end.newFold, 1);
  assert.equal(end.pivotVisible, false);
  assert.equal(end.done, true);
});

test('keyboard IME handling and primary pointer filtering', () => {
  assert.equal(resolveKeyAction({ code: 'KeyR', key: 'ㄱ' }), 'reset');
  assert.equal(resolveKeyAction({ code: 'KeyR', key: 'r' }, 'INPUT'), null);
  assert.equal(resolveKeyAction({ code: 'Space', key: ' ' }, 'BUTTON'), null);
  assert.equal(resolveKeyAction({ code: 'Space', key: ' ' }, 'INPUT'), null);
  assert.equal(resolveKeyAction({ code: 'Space', key: ' ' }, 'BODY'), 'togglePull');
  assert.equal(resolveKeyAction({ code: 'KeyR', key: 'r', ctrlKey: true }), null);

  assert.equal(isPrimaryPointerEvent({ pointerType: 'mouse', button: 2 }), false);
  assert.equal(isPrimaryPointerEvent({ pointerType: 'mouse', button: 0 }), true);
  assert.equal(isPrimaryPointerEvent({ pointerType: 'touch', button: 0 }), true);
});

test('byte progress weights asset sizes and quality monitor ignores background gaps', () => {
  const pct = computeByteProgress([
    { loaded: 6940, total: 6940, done: true },
    { loaded: 0, total: 5311212, done: false },
  ]);
  assert.ok(pct < 5, `expected weighted progress < 5%, got ${pct}%`);
  assert.equal(
    computeByteProgress([
      { loaded: 6940, total: 6940, done: true },
      { loaded: 5311212, total: 5311212, done: true },
    ]),
    100,
  );

  const monitor = createQualityMonitor();
  let t = 1000;
  for (let i = 0; i < 60; i += 1) {
    t += i % 20 === 10 ? 5000 : 16;
    assert.equal(monitor.recordFrame(t), false);
  }
  assert.equal(monitor.getState().qualityReduced, false);

  let downgraded = false;
  for (let i = 0; i < 200; i += 1) {
    t += 35;
    if (monitor.recordFrame(t)) downgraded = true;
  }
  assert.equal(downgraded, true);
  assert.equal(monitor.getState().qualityReduced, true);
});

test('static regression checks on build script, error guard, CSS, dead code, and credits', () => {
  const buildModel = fs.readFileSync(path.join(ROOT, 'src/build_model.py'), 'utf8');
  assert.match(buildModel, /ROOT\s*\/\s*"public"\s*\/\s*"model\.glb"/);

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /window\.__SCENE_READY__/);
  assert.match(indexHtml, /box\.textContent\s*&&\s*!force/);

  const css = fs.readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
  assert.match(css, /@media\s*\(pointer:\s*coarse\)/);
  assert.doesNotMatch(css, /@media\s*\(max-width:\s*560px\)[\s\S]*?\.toast\s*\{[^}]*white-space:\s*nowrap/);

  const scenesSource = fs.readFileSync(path.join(ROOT, 'src/scenes.js'), 'utf8');
  assert.doesNotMatch(scenesSource, /function\s+createFox\b/);

  const credits = fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8');
  assert.doesNotMatch(credits, /사용 허가은/);
});
