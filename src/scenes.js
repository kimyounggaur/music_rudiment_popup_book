import * as THREE from 'three';
import {
  PAPER_EDGE, circleShape, ellipseShape, roundedRectShape, starShape, polygonShape,
  paper, paperMaterial, place, makeCloud, hillShape, scallopPanelShape,
  storyPlane, tabPlane, markClickable, seededRandom,
} from './paper.js';
import { applyClickableTransform } from './book-logic.js';

export const PAGES = [
  {
    title: '별빛 속 출발', tab: '별 궤도', hint: '당김 탭을 움직여 별이 궤도를 따라 날게 해 보세요',
    story: ['밤이 첫 번째 언덕에 내려앉으면,', '어린 왕자가 빛나는 지도를 접어요.', '여우가 말해요. 별을 따라가면 길을 잃지 않아요.'],
    toast: '여우가 꼬리를 흔들자, 별 하나가 반짝이며 대답해요.', build: buildNight,
  },
  {
    title: '장미 정원', tab: '꽃피우기', hint: '당김 탭을 움직여 정원의 꽃을 천천히 피워 보세요',
    story: ['정원은 시간을 꽃봉오리에 숨겨 두었어요.', '한 번 활짝 핀 순간은 다시 오지 않지요.', '어린 왕자는 가장 작은 꽃을 가슴에 달았어요.'],
    toast: '어린 왕자가 종이 장미 한 송이를 건네요.', build: buildGarden,
  },
  {
    title: '구름 위의 고래', tab: '구름 여행', hint: '당김 탭을 움직여 날아다니는 고래와 구름 바다를 건너 보세요',
    story: ['구름이 저 멀리 작은 섬처럼 늘어서 있어요.', '바람을 등에 얹은 고래가 유영하듯 지나가요.', '두 친구는 오랜 벗을 만난 듯 손을 흔들어요.'],
    toast: '고래가 꼬리 지느러미를 살짝 흔들자 구름도 포근해져요.', build: buildClouds,
  },
  {
    title: '사막의 노을', tab: '해 지기', hint: '당김 탭으로 해를 지게 하고, 어린 왕자와 여우도 눌러 보세요',
    story: ['모래 언덕이 마지막 햇살을 곱게 접어', '여행자의 주머니에 넣어 주었어요.', '노을은 작별이 아니라 별이 시작되는 순간이에요.'],
    toast: '여우가 눈을 가늘게 뜨고 노을이 저물 때까지 곁을 지켜요.', build: buildDesert,
  },
  {
    title: '별바다 귀환', tab: '집으로', hint: '당김 탭을 움직여 작은 배가 등대로 돌아오게 해 보세요',
    story: ['바다는 먼 여행의 이야기를 모두 품고,', '등대는 돌아오는 이를 위해 불을 밝혀요.', '다음 페이지에도 새로운 여정이 기다려요.'],
    toast: '등대가 세 번 반짝여요. 어서 오세요, 집에 잘 돌아왔어요.', build: buildSea,
  },
];

function addFoldable(spread, object, x = 0, y = 0, z = 0) {
  object.position.set(x, y, z);
  object.userData.finalRotationX = object.rotation.x;
  object.userData.finalY = y;
  spread.userData.foldables.push(object);
  spread.add(object);
  return object;
}

function addClickable(spread, object, kind, label, hitTarget = object) {
  markClickable(object, kind, label);
  object.userData.baseY = object.position.y;
  object.userData.baseRotationZ = object.rotation.z;
  object.userData.bounceY = 0;
  object.userData.bounceRotationZ = 0;
  object.userData.bounceStart = 0;
  spread.userData.clickables.push(object);
  if (hitTarget !== object) hitTarget.userData.clickRoot = object;
  spread.userData.clickableHitTargets.push(hitTarget);
  return object;
}

function baseSpread(index, leftColor, rightColor, duskLeft, duskRight) {
  const meta = PAGES[index];
  const spread = new THREE.Group();
  spread.name = `spread_${index + 1}_${meta.title}`;
  spread.userData.foldables = [];
  spread.userData.clickables = [];
  spread.userData.clickableHitTargets = [];
  spread.userData.foldValue = 1;
  spread.userData.pullValue = 0;
  spread.userData.skyMaterials = [];

  const panelWidth = 5.24;
  for (let side = 0; side < 2; side += 1) {
    const day = side === 0 ? leftColor : rightColor;
    const dusk = side === 0 ? duskLeft : duskRight;
    const material = paperMaterial(day, { unique: true });
    const panel = paper(scallopPanelShape(panelWidth, 4.48, 4, 0.16), day, { material });
    addFoldable(spread, panel, side === 0 ? -panelWidth : 0, 0, -2.74);
    spread.userData.skyMaterials.push({ material, day: new THREE.Color(day), dusk: new THREE.Color(dusk || day) });
  }

  const story = storyPlane(meta.story, index + 1);
  story.position.set(-2.69, 0.016, 2.34);
  spread.add(story);

  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 4.15), paperMaterial('#B7A47D'));
  strip.position.set(3.65, 0.018, 0.50);
  strip.receiveShadow = true;
  spread.add(strip);
  const tab = new THREE.Group();
  const tabBacking = new THREE.Mesh(new THREE.BoxGeometry(1.13, 0.035, 0.62), paperMaterial(PAPER_EDGE));
  tabBacking.position.y = -0.018;
  tabBacking.castShadow = true;
  tab.add(tabBacking, tabPlane(meta.tab));
  tab.position.set(3.65, 0.065, 2.45);
  tab.rotation.y = -0.07;
  tab.traverse((child) => { if (child.isMesh) child.userData.tabSpread = spread; });
  spread.add(tab);
  spread.userData.tab = tab;
  spread.userData.tabBaseZ = tab.position.z;
  spread.userData.onPull = null;
  return spread;
}

let travelerTemplate = null;
let travelerMetrics = null;
let travelerHitGeometry = null;
const travelerHitMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

export function setTravelerModel(model) {
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    if (object.material) {
      object.material.metalness = 0;
      object.material.roughness = 0.90;
      object.material.needsUpdate = true;
    }
  });
  const sample = model.clone(true);
  sample.rotation.y = -0.45;
  sample.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(sample);
  const empty = box.isEmpty();
  const rawSize = empty ? new THREE.Vector3(0.5, 1.0, 0.5) : box.getSize(new THREE.Vector3());
  const center = empty ? new THREE.Vector3(0, 0, 0) : box.getCenter(new THREE.Vector3());
  const minY = empty ? 0 : box.min.y;
  const height = Number.isFinite(rawSize.y) && rawSize.y > 1e-5 ? rawSize.y : 0;
  const scale = height > 0 ? 1.78 / height : 1;
  const hitSize = new THREE.Vector3(
    Math.max(0.25, Number.isFinite(rawSize.x) ? rawSize.x : 0.5),
    Math.max(0.25, Number.isFinite(rawSize.y) ? rawSize.y : 1.0),
    Math.max(0.25, Number.isFinite(rawSize.z) ? rawSize.z : 0.5),
  );
  if (travelerHitGeometry) travelerHitGeometry.dispose();
  travelerHitGeometry = new THREE.BoxGeometry(hitSize.x, hitSize.y, hitSize.z);
  travelerMetrics = { center, minY, scale, hitHeight: hitSize.y };
  travelerTemplate = model;
}

function createTraveler() {
  const traveler = new THREE.Group();
  if (!travelerTemplate || !travelerMetrics) return traveler;
  const { center, minY, scale, hitHeight } = travelerMetrics;
  const model = travelerTemplate.clone(true);
  model.rotation.y = -0.45;
  model.position.set(-center.x, -minY, -center.z);
  traveler.add(model);

  const hitProxy = new THREE.Mesh(travelerHitGeometry, travelerHitMaterial);
  hitProxy.position.set(0, hitHeight / 2, 0);
  hitProxy.layers.set(1);
  hitProxy.castShadow = false;
  hitProxy.receiveShadow = false;
  hitProxy.name = 'traveler_hit_proxy';
  hitProxy.userData.clickRoot = traveler;
  traveler.add(hitProxy);
  traveler.userData.hitProxy = hitProxy;

  traveler.scale.setScalar(scale);
  traveler.name = 'confirmed_little_prince_and_fox';
  return traveler;
}

function createCactus(scale = 1) {
  const cactus = new THREE.Group();
  cactus.add(place(paper(roundedRectShape(0.25, 1.12, 0.12, false), '#4F7951'), 0, 0, 0));
  cactus.add(place(paper(roundedRectShape(0.20, 0.54, 0.09, false), '#4F7951'), -0.28, 0.38, 0.01));
  cactus.add(place(paper(roundedRectShape(0.38, 0.19, 0.09), '#4F7951'), -0.16, 0.42, 0.01));
  cactus.add(place(paper(roundedRectShape(0.19, 0.43, 0.09, false), '#4F7951'), 0.26, 0.58, 0.01));
  cactus.add(place(paper(roundedRectShape(0.34, 0.18, 0.09), '#4F7951'), 0.15, 0.61, 0.01));
  cactus.scale.setScalar(scale);
  return cactus;
}

let roseGeometries = null;

function getRoseGeometries() {
  if (roseGeometries) return roseGeometries;
  const flowerShape = new THREE.Shape();
  const petalSteps = 48;
  for (let i = 0; i < petalSteps; i += 1) {
    const angle = (i / petalSteps) * Math.PI * 2;
    const radius = 0.205 + 0.052 * Math.cos(angle * 6);
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) flowerShape.moveTo(x, y); else flowerShape.lineTo(x, y);
  }
  flowerShape.closePath();
  const makeExtrude = (shape) => {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false, curveSegments: 12, steps: 1 });
    geometry.computeBoundingBox();
    return geometry;
  };
  roseGeometries = {
    stem: makeExtrude(roundedRectShape(0.055, 0.68, 0.02, false)),
    leaf: makeExtrude(ellipseShape(0.16, 0.07)),
    flower: makeExtrude(flowerShape),
    center: makeExtrude(circleShape(0.085)),
  };
  return roseGeometries;
}

function createRose(color = '#B95654') {
  const geo = getRoseGeometries();
  const rose = new THREE.Group();
  rose.add(place(paper(null, '#59704D', { geometry: geo.stem, outline: false }), 0, 0, 0));
  const leaf = paper(null, '#6F875A', { geometry: geo.leaf });
  leaf.position.set(0.10, 0.27, 0.02);
  leaf.rotation.z = 0.45;
  rose.add(leaf);
  const blossom = new THREE.Group();
  blossom.add(paper(null, color, { geometry: geo.flower }));
  blossom.add(place(paper(null, '#D9856D', { geometry: geo.center, outline: false }), 0, 0, 0.06));
  blossom.position.y = 0.73;
  rose.add(blossom);
  rose.userData.blossom = blossom;
  return rose;
}

function createWhale() {
  const whale = new THREE.Group();
  const body = new THREE.Shape();
  body.moveTo(-1.30, 0.05);
  body.bezierCurveTo(-1.15, 0.62, -0.15, 0.73, 0.70, 0.30);
  body.lineTo(1.10, 0.58);
  body.lineTo(1.43, 0.88);
  body.lineTo(1.37, 0.39);
  body.lineTo(1.70, 0.20);
  body.lineTo(1.12, -0.04);
  body.bezierCurveTo(0.40, -0.54, -0.75, -0.48, -1.30, 0.05);
  body.closePath();
  whale.add(paper(body, '#638FA5'));
  whale.add(place(paper(ellipseShape(0.85, 0.23), '#A8C6CF'), -0.20, -0.13, 0.05));
  const fin = polygonShape([[-0.18, 0.18], [0.42, 0.05], [0.10, -0.40]]);
  whale.add(place(paper(fin, '#527C93'), -0.05, -0.05, 0.09));
  whale.add(place(paper(circleShape(0.045), '#2F3C43', { outline: false }), -0.89, 0.20, 0.12));
  const spout = makeCloud('#E9F0E7', 0.27);
  spout.position.set(-0.45, 0.88, 0.02);
  whale.add(spout);
  return whale;
}

function createBoat() {
  const boat = new THREE.Group();
  const hull = new THREE.Shape();
  hull.moveTo(-0.95, 0.28);
  hull.lineTo(0.95, 0.28);
  hull.quadraticCurveTo(0.66, -0.20, 0.10, -0.25);
  hull.quadraticCurveTo(-0.56, -0.22, -0.95, 0.28);
  boat.add(paper(hull, '#9C5E4B'));
  boat.add(place(paper(roundedRectShape(0.055, 1.65, 0.02, false), '#6B513D'), 0, 0.25, 0.02));
  const sail = polygonShape([[0, 0], [0, 1.35], [0.90, 0.10]]);
  boat.add(place(paper(sail, '#F1D89B'), 0.08, 0.45, 0.04));
  const smallSail = polygonShape([[0, 0.10], [0, 1.10], [-0.65, 0.18]]);
  boat.add(place(paper(smallSail, '#D98667'), -0.08, 0.48, 0.04));
  return boat;
}

function createLighthouse() {
  const lighthouse = new THREE.Group();
  const tower = polygonShape([[-0.37, 0], [0.37, 0], [0.25, 2.25], [-0.25, 2.25]]);
  lighthouse.add(paper(tower, '#E9D9B6'));
  for (let i = 0; i < 3; i += 1) {
    const width = 0.64 - i * 0.058;
    lighthouse.add(place(
      paper(roundedRectShape(width, 0.29, 0.015, true), '#B75F52', { outline: false }),
      0,
      0.525 + i * 0.61,
      0.045,
    ));
  }
  lighthouse.add(place(paper(roundedRectShape(0.70, 0.16, 0.03), '#4E6170'), 0, 2.28, 0.05));
  lighthouse.add(place(paper(roundedRectShape(0.48, 0.47, 0.04), '#F3C96C'), 0, 2.58, 0.04));
  const roof = polygonShape([[-0.42, 0], [0.42, 0], [0, 0.37]]);
  lighthouse.add(place(paper(roof, '#4E6170'), 0, 2.83, 0.05));
  const beamShape = polygonShape([[0, -0.12], [-3.25, -0.55], [-3.25, 0.55], [0, 0.12]]);
  const beamMaterial = paperMaterial('#F6D77D', {
    unique: true, transparent: true, opacity: 0.28, emissive: '#F6C75F', emissiveIntensity: 0.25,
  });
  const beam = paper(beamShape, '#F6D77D', {
    outline: false, castShadow: false, material: beamMaterial,
  });
  beam.position.set(-0.20, 2.58, -0.03);
  lighthouse.add(beam);
  lighthouse.userData.beam = beam;
  lighthouse.userData.beamMaterial = beamMaterial;
  lighthouse.userData.baseEmissive = new THREE.Color('#F6C75F');
  lighthouse.userData.baseEmissiveIntensity = 0.25;
  lighthouse.userData.baseOpacity = 0.28;
  lighthouse.userData.flashStart = 0;
  return lighthouse;
}

function buildNight() {
  const spread = baseSpread(0, '#465A7E', '#53678C', '#293650', '#303D58');
  const random = seededRandom(41);
  const stars = new THREE.Group();
  for (let i = 0; i < 18; i += 1) {
    const size = 0.07 + random() * 0.11;
    const star = paper(starShape(size, size * 0.42), i % 4 === 0 ? '#F4C977' : '#F4E7BD', { outline: false, castShadow: false });
    star.position.set(-4.4 + random() * 8.8, 2.25 + random() * 1.75, 0.02 + i * 0.001);
    star.rotation.z = random() * Math.PI;
    stars.add(star);
  }
  addFoldable(spread, stars, 0, 0, -2.40);

  const crescentShape = new THREE.Shape();
  crescentShape.moveTo(0.18, 0.46);
  crescentShape.bezierCurveTo(-0.65, 0.42, -0.65, -0.42, 0.18, -0.46);
  crescentShape.bezierCurveTo(-0.20, -0.28, -0.20, 0.28, 0.18, 0.46);
  crescentShape.closePath();
  const moon = paper(crescentShape, '#F5D98B');
  addFoldable(spread, moon, 2.95, 3.18, -2.30);

  addFoldable(spread, paper(hillShape(9.8, 2.25, 0.20, 1.2), '#6E7690'), -4.9, 0.02, -2.02);
  addFoldable(spread, paper(hillShape(9.2, 1.60, 0.22, 2.7), '#4C6172'), -4.6, 0.02, -1.30);
  addFoldable(spread, paper(hillShape(8.7, 1.03, 0.18, 4.1), '#344F55'), -4.35, 0.02, -0.67);
  const traveler = addFoldable(spread, createTraveler(), -0.10, 0.05, -0.30);
  traveler.scale.multiplyScalar(1.04);
  addClickable(spread, traveler, 'traveler', PAGES[0].toast, traveler.userData.hitProxy || traveler);

  spread.userData.onPull = (value) => {
    stars.rotation.z = (value - 0.5) * 0.20;
    moon.rotation.z = value * 0.55;
    moon.userData.finalY = 3.18 + Math.sin(value * Math.PI) * 0.18;
    moon.position.y = moon.userData.finalY * (spread.userData.foldValue ?? 1);
    spread.userData.skyMaterials.forEach(({ material, day, dusk }) => material.color.copy(day).lerp(dusk, value * 0.55));
  };
  return spread;
}

function buildGarden() {
  const spread = baseSpread(1, '#D68F88', '#E2A098', '#A56570', '#B67478');
  addFoldable(spread, makeCloud('#F2D7C2', 0.65), -3.25, 3.20, -2.34);
  addFoldable(spread, makeCloud('#F2D7C2', 0.48), 3.15, 3.46, -2.32);

  const archShape = new THREE.Shape();
  archShape.moveTo(-1.47, 0);
  archShape.lineTo(-1.47, 1.76);
  archShape.bezierCurveTo(-1.47, 3.62, 1.47, 3.62, 1.47, 1.76);
  archShape.lineTo(1.47, 0);
  archShape.closePath();
  const archHole = new THREE.Path();
  archHole.moveTo(-0.99, 0);
  archHole.lineTo(0.99, 0);
  archHole.lineTo(0.99, 1.76);
  archHole.bezierCurveTo(0.99, 2.96, -0.99, 2.96, -0.99, 1.76);
  archHole.closePath();
  archShape.holes.push(archHole);
  const arch = addFoldable(spread, paper(archShape, '#728069'), 0, 0.02, -1.78);

  addFoldable(spread, paper(hillShape(9.7, 1.54, 0.12, 1.5), '#9A9B70'), -4.85, 0.01, -1.28);
  addFoldable(spread, paper(hillShape(9.2, 0.92, 0.12, 3.7), '#6F825C'), -4.6, 0.01, -0.70);

  const roses = [];
  const random = seededRandom(84);
  for (let i = 0; i < 13; i += 1) {
    const color = i % 3 === 0 ? '#D98B79' : i % 3 === 1 ? '#B95556' : '#E3B094';
    const rose = createRose(color);
    const baseScale = 0.70 + random() * 0.36;
    rose.userData.baseScale = baseScale;
    rose.scale.setScalar(baseScale);
    const x = -4.05 + i * 0.67;
    const z = -0.38 + (i % 2) * 0.28;
    addFoldable(spread, rose, x, 0.02, z);
    roses.push(rose);
  }
  const archFlowers = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = Math.PI * (0.08 + i / 9.2);
    const flower = createRose(i % 2 ? '#C76562' : '#E1A087');
    flower.userData.baseScale = 0.44;
    flower.scale.setScalar(0.44);
    flower.position.set(Math.cos(angle) * 1.28, 1.58 + Math.sin(angle) * 1.42, 0.13);
    flower.rotation.z = angle - Math.PI / 2;
    archFlowers.push(flower);
    arch.add(flower);
  }
  const traveler = addFoldable(spread, createTraveler(), 0, 0.03, -0.12);
  traveler.scale.multiplyScalar(0.91);
  addClickable(spread, traveler, 'traveler', PAGES[1].toast, traveler.userData.hitProxy || traveler);

  const allRoses = [...roses, ...archFlowers];
  spread.userData.onPull = (value) => {
    allRoses.forEach((rose, i) => {
      const stagger = THREE.MathUtils.clamp(value * 1.35 - (i % 5) * 0.07, 0, 1);
      const scale = rose.userData.baseScale * (0.62 + stagger * 0.38);
      rose.scale.setScalar(scale);
      rose.userData.blossom.rotation.z = stagger * 0.35;
    });
    spread.userData.skyMaterials.forEach(({ material, day, dusk }) => material.color.copy(day).lerp(dusk, value * 0.28));
  };
  return spread;
}

function buildClouds() {
  const spread = baseSpread(2, '#83B8C3', '#9BC8CD', '#658BA8', '#779EB3');
  const clouds = [];
  const cloudSpecs = [
    [-3.55, 3.36, -2.34, 0.64], [3.30, 3.42, -2.33, 0.55],
    [-3.65, 1.90, -1.90, 0.82], [3.72, 1.62, -1.82, 0.78],
    [-1.55, 0.48, -0.78, 1.02], [2.70, 0.40, -0.64, 0.85],
  ];
  cloudSpecs.forEach(([x, y, z, scale]) => {
    const cloud = makeCloud('#EDF0DF', scale);
    cloud.userData.baseX = x;
    addFoldable(spread, cloud, x, y, z);
    clouds.push(cloud);
  });
  const whale = addFoldable(spread, createWhale(), -1.25, 2.03, -1.27);
  whale.scale.setScalar(1.12);
  addClickable(spread, whale, 'whale', PAGES[2].toast);
  const traveler = addFoldable(spread, createTraveler(), -0.25, 0.42, -0.35);
  traveler.scale.multiplyScalar(0.70);
  addClickable(spread, traveler, 'traveler', PAGES[2].toast, traveler.userData.hitProxy || traveler);
  for (let i = 0; i < 7; i += 1) {
    const star = paper(starShape(0.08 + (i % 3) * 0.025), '#F4E4B5', { outline: false, castShadow: false });
    addFoldable(spread, star, -3.7 + i * 1.18, 2.55 + (i % 2) * 0.34, -2.16);
  }
  spread.userData.onPull = (value) => {
    whale.position.x = -1.25 + value * 2.50;
    whale.userData.baseY = 2.03 + Math.sin(value * Math.PI) * 0.34;
    whale.userData.baseRotationZ = (value - 0.5) * 0.13;
    applyClickableTransform(whale, spread.userData.foldValue ?? 1);
    clouds.forEach((cloud, i) => { cloud.position.x = cloud.userData.baseX + (i % 2 ? -1 : 1) * value * 0.34; });
    spread.userData.skyMaterials.forEach(({ material, day, dusk }) => material.color.copy(day).lerp(dusk, value * 0.32));
  };
  return spread;
}

function buildDesert() {
  const spread = baseSpread(3, '#E99A78', '#F0A27B', '#79546A', '#8C5C68');
  addFoldable(spread, makeCloud('#F4DFC0', 0.36), -3.25, 3.48, -2.35);
  addFoldable(spread, makeCloud('#F4DFC0', 0.29), 3.68, 3.17, -2.34);

  const sun = new THREE.Group();
  const rayShape = polygonShape([[0, 0.62], [-0.09, 0.41], [0.09, 0.41]]);
  const sunRayGeometry = new THREE.ExtrudeGeometry(rayShape, { depth: 0.035, bevelEnabled: false, curveSegments: 12, steps: 1 });
  sunRayGeometry.computeBoundingBox();
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2;
    const mesh = paper(null, i % 2 ? '#F6C45C' : '#F8D878', {
      geometry: sunRayGeometry, outlineScale: 1.02, castShadow: false,
    });
    mesh.rotation.z = angle;
    sun.add(mesh);
  }
  sun.add(place(paper(circleShape(0.46), '#F7D76D'), 0, 0, 0.06));
  sun.add(place(paper(circleShape(0.30), '#F9E596', { outline: false }), 0, 0, 0.10));
  addFoldable(spread, sun, 2.50, 3.05, -2.23);

  addFoldable(spread, paper(hillShape(9.9, 2.42, 0.30, 0.8), '#C56E4F'), -4.95, 0.02, -1.95);
  addFoldable(spread, paper(hillShape(9.5, 1.84, 0.28, 2.8), '#E39755'), -4.75, 0.02, -1.32);
  addFoldable(spread, paper(hillShape(9.2, 1.22, 0.20, 4.5), '#EDB26E'), -4.60, 0.02, -0.72);
  const cactusLeft = addFoldable(spread, createCactus(0.86), -3.30, 0.05, -0.50);
  cactusLeft.rotation.z = -0.03;
  const cactusRight = addFoldable(spread, createCactus(0.72), 3.50, 0.04, -0.46);
  cactusRight.rotation.z = 0.04;
  const traveler = addFoldable(spread, createTraveler(), 0.10, 0.05, -0.16);
  traveler.scale.multiplyScalar(1.04);
  addClickable(spread, traveler, 'traveler', PAGES[3].toast, traveler.userData.hitProxy || traveler);
  const rockColors = ['#B47758', '#C98D63', '#D5A778'];
  for (let i = 0; i < 6; i += 1) {
    const rock = paper(ellipseShape(0.14 + (i % 3) * 0.04, 0.08 + (i % 2) * 0.025), rockColors[i % 3]);
    addFoldable(spread, rock, -3.6 + i * 1.35, 0.05, -0.20 + (i % 2) * 0.16);
  }
  spread.userData.onPull = (value) => {
    sun.userData.finalY = 3.05 - value * 2.05;
    sun.position.y = sun.userData.finalY * (spread.userData.foldValue ?? 1);
    sun.position.x = 2.50 + value * 0.28;
    sun.rotation.z = value * 0.20;
    spread.userData.skyMaterials.forEach(({ material, day, dusk }) => material.color.copy(day).lerp(dusk, value * 0.88));
  };
  return spread;
}

function buildSea() {
  const spread = baseSpread(4, '#31556A', '#3C6879', '#213C54', '#29495D');
  const random = seededRandom(122);
  const stars = new THREE.Group();
  for (let i = 0; i < 13; i += 1) {
    const star = paper(starShape(0.07 + random() * 0.07), '#F2D99B', { outline: false, castShadow: false });
    star.position.set(-4.3 + random() * 8.6, 2.65 + random() * 1.25, 0);
    stars.add(star);
  }
  addFoldable(spread, stars, 0, 0, -2.38);
  addFoldable(spread, makeCloud('#B8CCD0', 0.43), -3.30, 3.30, -2.30);
  addFoldable(spread, paper(hillShape(9.9, 1.90, 0.14, 1.4), '#4D7C86'), -4.95, 0.01, -1.94);
  addFoldable(spread, paper(hillShape(9.6, 1.34, 0.16, 3.0), '#326675'), -4.80, 0.01, -1.30);
  addFoldable(spread, paper(hillShape(9.3, 0.90, 0.13, 4.3), '#245365'), -4.65, 0.01, -0.72);

  const lighthouse = addFoldable(spread, createLighthouse(), 2.95, 0.09, -0.95);
  lighthouse.scale.setScalar(1.08);
  addClickable(spread, lighthouse, 'lighthouse', '등대가 세 번 반짝여요. 어서 오세요, 집에 잘 돌아왔어요.');
  const boat = addFoldable(spread, createBoat(), -1.95, 0.38, -0.32);
  boat.scale.setScalar(0.92);
  addClickable(spread, boat, 'boat', '작은 배가 살짝 뛰어오르며 반갑게 돛을 흔들어요.');

  spread.userData.onPull = (value) => {
    boat.position.x = -1.95 + value * 3.35;
    boat.userData.baseY = 0.38 + Math.sin(value * Math.PI * 2) * 0.10;
    boat.userData.baseRotationZ = Math.sin(value * Math.PI * 2) * 0.035;
    applyClickableTransform(boat, spread.userData.foldValue ?? 1);
    lighthouse.userData.beam.rotation.z = 0.12 - value * 0.34;
    stars.rotation.z = value * 0.06;
    spread.userData.skyMaterials.forEach(({ material, day, dusk }) => material.color.copy(day).lerp(dusk, value * 0.46));
  };
  return spread;
}

export function createSpread(index) {
  const spread = PAGES[index].build();
  spread.userData.pageIndex = index;
  return spread;
}

export function setSpreadFold(spread, value) {
  const fold = THREE.MathUtils.clamp(value, 0, 1);
  spread.userData.foldValue = fold;
  spread.userData.foldables.forEach((object) => {
    object.visible = fold > 0.012;
    object.rotation.x = (object.userData.finalRotationX || 0) - (1 - fold) * Math.PI / 2;
    if (object.userData.clickable) {
      applyClickableTransform(object, fold);
    } else {
      object.position.y = (object.userData.finalY ?? 0) * fold;
    }
  });
}

export function applySpreadPull(spread, value) {
  const pull = THREE.MathUtils.clamp(value, 0, 1);
  spread.userData.pullValue = pull;
  spread.userData.tab.position.z = spread.userData.tabBaseZ + pull * 0.78;
  if (spread.userData.onPull) spread.userData.onPull(pull);
}
