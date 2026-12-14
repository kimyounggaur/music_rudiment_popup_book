import * as THREE from 'three';

export const PAPER_EDGE = '#F7E9C8';
export const INK = '#3E352C';
const materialCache = new Map();

export function seededRandom(seed = 1) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function paperMaterial(color, options = {}) {
  const transparent = Boolean(options.transparent);
  const opacity = options.opacity ?? 1;
  const emissive = options.emissive || '';
  const emissiveIntensity = options.emissiveIntensity ?? 0;
  const key = `${color}|${emissive}|${emissiveIntensity}|${transparent ? 1 : 0}|${opacity}`;
  if (!options.unique && materialCache.has(key)) return materialCache.get(key);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.91,
    metalness: 0,
    side: THREE.DoubleSide,
    transparent,
    opacity,
    emissive: emissive || '#000000',
    emissiveIntensity,
  });
  if (!options.unique) materialCache.set(key, material);
  return material;
}

export function circleShape(radius, x = 0, y = 0) {
  const shape = new THREE.Shape();
  shape.absarc(x, y, radius, 0, Math.PI * 2, false);
  return shape;
}

export function ellipseShape(rx, ry, x = 0, y = 0) {
  const shape = new THREE.Shape();
  shape.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0);
  return shape;
}

export function roundedRectShape(width, height, radius = 0.08, centered = true) {
  const x = centered ? -width / 2 : 0;
  const y = centered ? -height / 2 : 0;
  const r = Math.min(radius, width / 2, height / 2);
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function starShape(outer = 0.2, inner = outer * 0.43, points = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i * Math.PI) / points;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function polygonShape(points) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  });
  shape.closePath();
  return shape;
}

export function paper(shape, color, options = {}) {
  const geometry = options.geometry || new THREE.ExtrudeGeometry(shape, {
    depth: options.depth ?? 0.035,
    bevelEnabled: false,
    curveSegments: options.curveSegments ?? 12,
    steps: 1,
  });
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const depth = options.depth ?? (geometry.boundingBox.max.z - geometry.boundingBox.min.z || 0.035);
  const group = new THREE.Group();
  const front = new THREE.Mesh(geometry, options.material || paperMaterial(color));
  front.castShadow = options.castShadow !== false;
  front.receiveShadow = true;
  front.name = options.name || 'paper_front';
  group.add(front);

  if (options.outline !== false) {
    const outline = new THREE.Mesh(geometry, paperMaterial(options.edgeColor || PAPER_EDGE));
    const scale = options.outlineScale ?? 1.035;
    const box = geometry.boundingBox;
    const cx = (box.min.x + box.max.x) / 2;
    const cy = (box.min.y + box.max.y) / 2;
    outline.scale.set(scale, scale, 1);
    outline.position.set(-cx * (scale - 1), -cy * (scale - 1), -depth * 0.72);
    outline.castShadow = options.castShadow !== false;
    outline.receiveShadow = true;
    outline.name = 'cream_paper_edge';
    group.add(outline);
  }
  return group;
}

export function place(object, x, y, z, scale = 1) {
  object.position.set(x, y, z);
  object.scale.setScalar(scale);
  return object;
}

export function makeCloud(color = '#F6E9D2', scale = 1) {
  const cloud = new THREE.Group();
  const parts = [
    [-0.48, 0.03, 0.42], [-0.10, 0.22, 0.52], [0.34, 0.10, 0.43], [0.65, -0.02, 0.28],
  ];
  parts.forEach(([x, y, r]) => cloud.add(place(paper(circleShape(r), color), x, y, 0)));
  cloud.add(place(paper(roundedRectShape(1.5, 0.38, 0.18), color), 0.08, -0.12, 0.01));
  cloud.scale.setScalar(scale);
  return cloud;
}

export function hillShape(width, height, amplitude = 0.3, phase = 0, samples = 28) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i <= samples; i += 1) {
    const u = i / samples;
    const ridge = 0.58 + 0.22 * Math.sin(u * Math.PI * 2 + phase) + 0.13 * Math.sin(u * Math.PI * 4.2 + phase * 1.7);
    const y = Math.max(0.12, height * ridge + amplitude * Math.sin(u * Math.PI));
    shape.lineTo(u * width, y);
  }
  shape.lineTo(width, 0);
  shape.closePath();
  return shape;
}

export function scallopPanelShape(width, height, scallops = 4, amplitude = 0.18) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(width, 0);
  shape.lineTo(width, height - amplitude);
  const step = width / scallops;
  for (let i = scallops - 1; i >= 0; i -= 1) {
    const x0 = i * step;
    shape.quadraticCurveTo(x0 + step * 0.5, height + amplitude, x0, height - amplitude);
  }
  shape.lineTo(0, 0);
  shape.closePath();
  return shape;
}

export function makeTextTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function storyPlane(story, pageNumber) {
  const texture = makeTextTexture(1200, 420, (ctx, w, h) => {
    ctx.fillStyle = '#FFF9E8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E6D9B9';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 47px "Noto Serif CJK KR", "Nanum Myeongjo", serif';
    story.forEach((line, index) => ctx.fillText(line, 68, 92 + index * 102, w - 136));
    ctx.fillStyle = '#A5977D';
    ctx.font = '28px "Noto Serif CJK KR", serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(pageNumber).padStart(2, '0'), w - 56, h - 42);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.25, 1.49),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export function tabPlane(label) {
  const texture = makeTextTexture(640, 340, (ctx, w, h) => {
    ctx.fillStyle = '#F8EBCB';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#D78165';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.strokeStyle = '#C8B792';
    ctx.lineWidth = 5;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 66px "Noto Serif CJK KR", "Nanum Myeongjo", serif';
    ctx.fillText(label, w / 2, h * 0.40);
    ctx.font = '44px sans-serif';
    ctx.fillText('↕', w / 2, h * 0.85);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 0.57),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92, side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = true;
  return mesh;
}

export function markClickable(group, kind, label) {
  group.userData.clickable = kind;
  group.userData.clickLabel = label;
  group.traverse((child) => {
    if (child.isMesh) child.userData.clickRoot = group;
  });
  return group;
}
