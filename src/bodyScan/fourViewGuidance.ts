import { poseQuality, torsoWidth, type CaptureFrame, type PoseJoint, type PoseSnapshot } from './captureGuidance';

export type FourViewPose = 'sideOne' | 'back' | 'sideTwo';

export const FOUR_VIEW_POSES: readonly { id: FourViewPose; title: string; instruction: string }[] = [
  { id: 'sideOne', title: 'First side', instruction: 'Turn one quarter turn to one side. Stand straight, look ahead and hold still.' },
  { id: 'back', title: 'Back', instruction: 'Keep turning in the same direction for another quarter turn, with your back toward the camera. Stand straight and look ahead.' },
  { id: 'sideTwo', title: 'Other side', instruction: 'Keep turning in the same direction for one more quarter turn. Stand straight, look ahead and hold still.' },
];

export type FourViewGuideState = {
  viewIndex: number;
  baselineWidth: number;
  phase: 'position' | 'hold' | 'countdown' | 'captured' | 'complete';
  since: number;
  anchor: PoseSnapshot | null;
  lastTimestamp: number;
  lastSampleAt: number;
  stableSamples: number;
};

export function newFourViewGuide(baselineWidth: number, viewIndex = 0): FourViewGuideState {
  const index = Number.isFinite(viewIndex) ? Math.min(FOUR_VIEW_POSES.length, Math.max(0, Math.floor(viewIndex))) : 0;
  return {
    viewIndex: index, baselineWidth: Number.isFinite(baselineWidth) && baselineWidth > 0 ? baselineWidth : 0,
    phase: index >= FOUR_VIEW_POSES.length ? 'complete' : 'position', since: 0, anchor: null,
    lastTimestamp: 0, lastSampleAt: 0, stableSamples: 0,
  };
}

const CORE_GROUPS = [
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ['leftKnee', 'rightKnee'], ['leftAnkle', 'rightAnkle'],
] as const;

function point(pose: PoseSnapshot, name: string): PoseJoint | null {
  const value = pose.joints[name];
  return value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.confidence)
    && value.confidence >= 0.24 && value.x >= 0 && value.x <= 1 && value.y >= 0 && value.y <= 1 ? value : null;
}

function center(pose: PoseSnapshot, names: readonly string[]): { x: number; y: number } | null {
  const points = names.map(name => point(pose, name)).filter((value): value is PoseJoint => value !== null);
  return points.length ? {
    x: points.reduce((sum, value) => sum + value.x, 0) / points.length,
    y: points.reduce((sum, value) => sum + value.y, 0) / points.length,
  } : null;
}

/** A profile may expose only one limb; compare the same visible joints. */
function stableCore(anchor: PoseSnapshot | null, pose: PoseSnapshot, tolerance: number): boolean {
  if (!anchor) return false;
  return CORE_GROUPS.every(names => {
    const shared = names.filter(name => point(anchor, name) && point(pose, name));
    return shared.length > 0 && shared.every(name => {
      const before = point(anchor, name)!; const after = point(pose, name)!;
      return Math.hypot(after.x - before.x, after.y - before.y) <= tolerance;
    });
  }) && (!point(anchor, 'neck') || !point(pose, 'neck')
    || Math.hypot(point(anchor, 'neck')!.x - point(pose, 'neck')!.x, point(anchor, 'neck')!.y - point(pose, 'neck')!.y) <= tolerance);
}

function standingCue(pose: PoseSnapshot): string | null {
  const shoulders = center(pose, CORE_GROUPS[0]); const hips = center(pose, CORE_GROUPS[1]);
  if (!shoulders || !hips || !center(pose, CORE_GROUPS[2]) || !center(pose, CORE_GROUPS[3])) {
    return 'Keep your shoulders, hips, knees and feet visible inside the rectangle.';
  }
  // Only actual image dimensions establish the pixel aspect. Preview layout
  // or a guessed square image must not manufacture calibrated joint angles.
  const { imageWidth, imageHeight } = pose;
  if (typeof imageWidth !== 'number' || typeof imageHeight !== 'number' || !Number.isFinite(imageWidth)
    || !Number.isFinite(imageHeight) || imageWidth <= 0 || imageHeight <= 0) return null;
  const aspect = imageWidth / imageHeight;
  if (!Number.isFinite(aspect) || aspect <= 0) return null;
  const torsoY = shoulders.y - hips.y;
  if (torsoY <= 0.04 || Math.atan2(Math.abs(shoulders.x - hips.x) * aspect, torsoY) * 180 / Math.PI > 25) {
    return 'Stand straight with your shoulders above your hips. Look ahead and keep still.';
  }
  let visibleLegs = 0;
  for (const side of ['left', 'right']) {
    const hip = point(pose, `${side}Hip`), knee = point(pose, `${side}Knee`), ankle = point(pose, `${side}Ankle`);
    if (!hip || !knee || !ankle) continue;
    visibleLegs += 1;
    const up = { x: (hip.x - knee.x) * aspect, y: hip.y - knee.y };
    const down = { x: (ankle.x - knee.x) * aspect, y: ankle.y - knee.y };
    const magnitude = Math.hypot(up.x, up.y) * Math.hypot(down.x, down.y);
    if (magnitude < 0.0001 || up.y <= 0.025 || down.y >= -0.025) return 'Stand tall with your knees and feet below your hips.';
    const kneeAngle = Math.acos(Math.max(-1, Math.min(1, (up.x * down.x + up.y * down.y) / magnitude))) * 180 / Math.PI;
    if (kneeAngle < 150) return 'Stand with your legs straight and relaxed. Avoid bending your knees for the photo.';
  }
  return visibleLegs ? null : 'Keep one full leg visible from hip to knee to ankle, and stand straight.';
}

function backArmCue(pose: PoseSnapshot): string | null {
  const shoulders = center(pose, CORE_GROUPS[0]); const hips = CORE_GROUPS[1].map(name => point(pose, name)).filter((value): value is PoseJoint => value !== null);
  const wrists = ['leftWrist', 'rightWrist'].map(name => point(pose, name)).filter((value): value is PoseJoint => value !== null);
  if (!shoulders || !wrists.length) return null;
  if (wrists.some(wrist => wrist.y >= shoulders.y - 0.04)) return 'Lower your arms and leave a small gap beside your body.';
  if (wrists.length === 2 && hips.length && (Math.min(...wrists.map(value => value.x)) >= Math.min(...hips.map(value => value.x)) - 0.012
    || Math.max(...wrists.map(value => value.x)) <= Math.max(...hips.map(value => value.x)) + 0.012)) {
    return 'Relax your arms slightly away from your sides, then hold still.';
  }
  return null;
}

type FourViewGuideUpdate = { state: FourViewGuideState; message: string; seconds: number; capture: boolean; complete: boolean };

/** Does not advance the view: create the next guide only after its photo is accepted. */
export function advanceFourViewGuide(previous: FourViewGuideState, pose: PoseSnapshot | null, now: number, frame: CaptureFrame | null): FourViewGuideUpdate {
  const state = { ...previous };
  const result = (message: string, seconds = 0, capture = false, complete = false): FourViewGuideUpdate => ({ state, message, seconds, capture, complete });
  if (state.viewIndex >= FOUR_VIEW_POSES.length || state.phase === 'complete') {
    state.phase = 'complete'; return result('All four photos are ready to review.', 0, false, true);
  }
  if (state.phase === 'captured') return result('Photo captured. Preparing the next view…');
  const reset = (message: string): FourViewGuideUpdate => {
    state.phase = 'position'; state.since = 0; state.anchor = null; state.stableSamples = 0;
    return result(message);
  };
  if (!Number.isFinite(now)) return reset('Waiting for fresh tracking…');
  if (!Number.isFinite(state.baselineWidth) || state.baselineWidth <= 0) return reset('Restart the front photo so we can prepare the remaining views.');
  const quality = poseQuality(pose, now, true, frame);
  if (!quality.ready || !pose) return reset(quality.message);
  const instruction = FOUR_VIEW_POSES[state.viewIndex].instruction;
  const width = torsoWidth(pose);
  // Narrow/broad torso changes are movement hints, never verified orientation,
  // gaze, opposite-side identity or rotation angles. Analysis checks the photos.
  const viewMatches = width !== null && (state.viewIndex === 1 ? width > state.baselineWidth * 0.86 : width < state.baselineWidth * 0.75);
  if (!viewMatches) return reset(instruction);
  const posture = standingCue(pose) ?? (state.viewIndex === 1 ? backArmCue(pose) : null);
  if (posture) return reset(posture);
  const newSample = pose.timestamp! > state.lastTimestamp;
  if (!newSample) {
    if (now - state.lastSampleAt > 750) return reset('Hold still while fresh tracking reconnects.');
    const count = state.phase === 'countdown' ? Math.min(3, Math.floor(Math.max(0, now - state.since) / 1000) + 1) : 0;
    return result('Stand straight, look ahead and hold still.', count);
  }
  const continuous = state.lastSampleAt > 0 && now - state.lastSampleAt <= 750;
  state.lastTimestamp = pose.timestamp!; state.lastSampleAt = now;
  if (!continuous || !stableCore(state.anchor, pose, state.phase === 'countdown' ? 0.03 : 0.025)) {
    state.phase = 'hold'; state.since = now; state.anchor = pose; state.stableSamples = 1;
    return result('Stand straight and look ahead. Hold still for your photo.');
  }
  state.stableSamples += 1;
  if (state.phase === 'position') { state.phase = 'hold'; state.since = now; }
  if (state.phase === 'hold' && state.stableSamples >= 4 && now - state.since >= 1000) {
    state.phase = 'countdown'; state.since = now;
  }
  if (state.phase !== 'countdown') return result('Stand straight, look ahead and hold still.');
  if (now - state.since >= 3000) {
    state.phase = 'captured'; return result('Taking your photo…', 0, true);
  }
  // Spoken count-up: 1, 2, 3, then one automatic photo.
  return result('Hold still. Your photo will be taken automatically.', Math.floor((now - state.since) / 1000) + 1);
}
