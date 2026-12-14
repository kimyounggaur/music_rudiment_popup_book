import { Color } from 'three';

const SWITCH_T = 0.41;
const TURN_END_T = 0.82;
const FOLD_SPAN_T = 0.49;
const BOUNCE_DURATION_MS = 720;
const FLASH_DURATION_MS = 1050;
const FLASH_EMISSIVE = new Color('#FFE484');

/**
 * Cubic ease-in-out curve for page turn animation.
 * @param {number} value Normalized progress in [0, 1].
 * @returns {number} Eased progress in [0, 1].
 */
export function easeInOut(value) {
  return value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

/**
 * Compute mutually exclusive spread visibility and fold amounts during a page turn.
 * Switching spreads at the vertical midpoint of the turning sheet prevents flat-plane Z-fighting.
 * @param {number} t Normalized transition progress in [0, 1].
 */
export function computeTransitionState(t) {
  const clamped = Math.min(1, Math.max(0, t));
  const fromVisible = clamped < SWITCH_T;
  const toVisible = clamped >= SWITCH_T;
  const oldFold = fromVisible ? 1 - clamped / SWITCH_T : 0;
  const newFold = toVisible ? Math.min(1, (clamped - SWITCH_T) / FOLD_SPAN_T) : 0;
  const turn = easeInOut(Math.min(1, clamped / TURN_END_T));
  const pivotVisible = clamped < TURN_END_T;
  const done = clamped >= 1;
  return { fromVisible, toVisible, oldFold, newFold, turn, pivotVisible, done };
}

/**
 * Apply resting base pose (scaled by fold) plus transient click-bounce offsets.
 * @param {import('three').Object3D} object
 * @param {number} fold
 */
export function applyClickableTransform(object, fold = 1) {
  const baseY = object.userData.baseY ?? 0;
  const baseRotationZ = object.userData.baseRotationZ ?? 0;
  const bounceY = object.userData.bounceY ?? 0;
  const bounceRotationZ = object.userData.bounceRotationZ ?? 0;
  object.position.y = baseY * fold + bounceY;
  object.rotation.z = baseRotationZ + bounceRotationZ;
}

function restoreBeamMaterial(target) {
  const material = target.userData.beamMaterial;
  if (!material) return;
  if (target.userData.baseEmissive) {
    material.emissive.copy(target.userData.baseEmissive);
  }
  material.emissiveIntensity = target.userData.baseEmissiveIntensity ?? 0.25;
  material.opacity = target.userData.baseOpacity ?? 0.28;
}

/**
 * Trigger click bounce (and lighthouse beam flash if present) without mutating rest coordinates.
 * @param {import('three').Object3D} target
 * @param {number} now Timestamp in ms.
 * @param {{ reducedMotion?: boolean, shotMode?: boolean }} [options]
 */
export function triggerObjectInteraction(target, now, { reducedMotion = false, shotMode = false } = {}) {
  if (!target) return;
  const animate = !(reducedMotion || shotMode);
  target.userData.bounceStart = animate ? now : 0;
  if (!animate) {
    target.userData.bounceY = 0;
    target.userData.bounceRotationZ = 0;
    applyClickableTransform(target, target.parent?.userData?.foldValue ?? 1);
  }
  if (target.userData.beamMaterial) {
    target.userData.flashStart = animate ? now : 0;
    if (!animate) restoreBeamMaterial(target);
  }
}

/**
 * Advance bounce and lighthouse 3-blink animations on the active spread.
 * @param {import('three').Object3D | null} spread
 * @param {number} now Timestamp in ms.
 * @returns {boolean} True while any animation remains active.
 */
export function stepSpreadAnimations(spread, now) {
  if (!spread || !spread.userData?.clickables) return false;
  const fold = spread.userData.foldValue ?? 1;
  let active = false;

  spread.userData.clickables.forEach((object) => {
    const bounceStart = object.userData.bounceStart || 0;
    if (bounceStart > 0) {
      const t = Math.min(1, Math.max(0, (now - bounceStart) / BOUNCE_DURATION_MS));
      if (t >= 1) {
        object.userData.bounceY = 0;
        object.userData.bounceRotationZ = 0;
        object.userData.bounceStart = 0;
      } else {
        object.userData.bounceY = Math.sin(t * Math.PI) * 0.34;
        object.userData.bounceRotationZ = Math.sin(t * Math.PI * 2) * 0.055;
        active = true;
      }
      applyClickableTransform(object, fold);
    }

    const beamMaterial = object.userData.beamMaterial;
    const flashStart = object.userData.flashStart || 0;
    if (beamMaterial && flashStart > 0) {
      const t = Math.min(1, Math.max(0, (now - flashStart) / FLASH_DURATION_MS));
      if (t >= 1) {
        restoreBeamMaterial(object);
        object.userData.flashStart = 0;
      } else {
        const pulse = Math.sin(t * Math.PI * 3) ** 2;
        const baseEmissive = object.userData.baseEmissive;
        const baseIntensity = object.userData.baseEmissiveIntensity ?? 0.25;
        const baseOpacity = object.userData.baseOpacity ?? 0.28;
        if (baseEmissive) {
          beamMaterial.emissive.copy(baseEmissive).lerp(FLASH_EMISSIVE, pulse);
        }
        beamMaterial.emissiveIntensity = baseIntensity + pulse * 0.9;
        beamMaterial.opacity = baseOpacity + pulse * 0.34;
        active = true;
      }
    }
  });

  return active;
}

/**
 * Reset all transient click animations on a spread back to resting pose.
 * @param {import('three').Object3D | null} spread
 */
export function resetSpreadAnimations(spread) {
  if (!spread || !spread.userData?.clickables) return;
  const fold = spread.userData.foldValue ?? 1;
  spread.userData.clickables.forEach((object) => {
    object.userData.bounceStart = 0;
    object.userData.bounceY = 0;
    object.userData.bounceRotationZ = 0;
    object.userData.flashStart = 0;
    restoreBeamMaterial(object);
    applyClickableTransform(object, fold);
  });
}

/**
 * Check whether any clickable object in the spread is currently animating.
 * @param {import('three').Object3D | null} spread
 * @returns {boolean}
 */
export function hasActiveSpreadAnimations(spread) {
  if (!spread || !spread.userData?.clickables) return false;
  return spread.userData.clickables.some(
    (object) => (object.userData.bounceStart || 0) > 0 || (object.userData.flashStart || 0) > 0,
  );
}

/**
 * Map a keyboard event to a viewer action, accounting for IME key mapping and focused controls.
 * @param {{ altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean, key?: string, code?: string }} event
 * @param {string} [activeTagName]
 * @returns {'prev' | 'next' | 'reset' | 'togglePull' | null}
 */
export function resolveKeyAction(event, activeTagName = '') {
  if (!event || event.altKey || event.ctrlKey || event.metaKey) return null;
  const tag = String(activeTagName || '').toUpperCase();
  const isEditable = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);
  if (event.key === 'ArrowLeft') return 'prev';
  if (event.key === 'ArrowRight') return 'next';
  if (!isEditable && (event.code === 'KeyR' || (event.key && event.key.toLowerCase() === 'r'))) {
    return 'reset';
  }
  if (event.code === 'Space' && !isEditable && !['BUTTON', 'A'].includes(tag)) {
    return 'togglePull';
  }
  return null;
}

/**
 * Accept touch/pen events and primary-button (left) mouse events only.
 * @param {{ pointerType?: string, button?: number }} event
 * @returns {boolean}
 */
export function isPrimaryPointerEvent(event) {
  if (!event) return false;
  if (event.pointerType && event.pointerType !== 'mouse') return true;
  return event.button === 0 || event.button === undefined;
}

/**
 * Compute weighted loading progress percentage across assets from byte counts.
 * @param {Array<{ loaded: number, total: number, done: boolean }>} entries
 * @returns {number} Integer percentage in [0, 100].
 */
export function computeByteProgress(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  if (entries.every((entry) => entry.done)) return 100;

  const allTotalsComputable = entries.every((entry) => entry.total > 0 || entry.done);
  let ratio = 0;

  if (allTotalsComputable) {
    let loadedBytes = 0;
    let totalBytes = 0;
    for (const entry of entries) {
      const entryTotal = entry.total > 0 ? entry.total : entry.loaded || 0;
      const entryLoaded = entry.done ? entryTotal : Math.min(entry.loaded || 0, entryTotal);
      loadedBytes += entryLoaded;
      totalBytes += entryTotal;
    }
    ratio = totalBytes > 0
      ? loadedBytes / totalBytes
      : entries.filter((entry) => entry.done).length / entries.length;
  } else {
    let progressSum = 0;
    for (const entry of entries) {
      if (entry.done) progressSum += 1;
      else if (entry.total > 0) progressSum += Math.min(1, (entry.loaded || 0) / entry.total);
    }
    ratio = progressSum / entries.length;
  }

  return Math.min(99, Math.max(0, Math.round(ratio * 100)));
}

/**
 * Track sustained frame timings while ignoring background/idle pauses above maxValidDeltaMs.
 * @param {{ minSamples?: number, thresholdMs?: number, maxValidDeltaMs?: number }} [options]
 */
export function createQualityMonitor({ minSamples = 150, thresholdMs = 30, maxValidDeltaMs = 120 } = {}) {
  let frameTimeEMA = 16;
  let sampledFrames = 0;
  let lastTime = 0;
  let qualityReduced = false;

  return {
    resetTiming() {
      lastTime = 0;
    },
    recordFrame(now) {
      if (lastTime > 0) {
        const delta = now - lastTime;
        if (delta > 0 && delta <= maxValidDeltaMs) {
          frameTimeEMA = frameTimeEMA * 0.96 + delta * 0.04;
          sampledFrames += 1;
        }
      }
      lastTime = now;
      if (!qualityReduced && sampledFrames > minSamples && frameTimeEMA > thresholdMs) {
        qualityReduced = true;
        return true;
      }
      return false;
    },
    getState() {
      return { frameTimeEMA, sampledFrames, qualityReduced };
    },
  };
}
