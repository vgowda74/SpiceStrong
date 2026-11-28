import { advanceCaptureFraming, advancePhoneLevelGuide, newCaptureFramingGuide, newPhoneLevelGuide, poseQuality, torsoWidth, uprightPostureCue,
  type CaptureFrame, type CaptureFramingGuideState, type PhoneLevelGuideState, type PoseJoint, type PoseSnapshot } from './captureGuidance';

export type FourViewPose = 'sideOne' | 'back' | 'sideTwo';

export const FOUR_VIEW_POSES: readonly { id: FourViewPose; title: string; instruction: string }[] = [
  { id: 'sideOne', title: 'Right side', instruction: 'Now the side view, with your right hand facing the camera. Turn your whole body a quarter turn so your right side faces the camera. Look straight ahead and hold still.' },
  { id: 'back', title: 'Back', instruction: 'Now the back view. Turn another quarter turn in the same direction so your complete back is facing the camera. Keep your arms slightly apart and hold still.' },
  { id: 'sideTwo', title: 'Left side', instruction: 'Now the side view, with your left hand facing the camera. Turn your whole body another quarter turn in the same direction so your left side faces the camera. Look straight ahead and hold still.' },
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
  framing: CaptureFramingGuideState;
  level: PhoneLevelGuideState;
};

export function newFourViewGuide(baselineWidth: number, viewIndex = 0): FourViewGuideState {
  const index = Number.isFinite(viewIndex) ? Math.min(FOUR_VIEW_POSES.length, Math.max(0, Math.floor(viewIndex))) : 0;
  return {
    viewIndex: index, baselineWidth: Number.isFinite(baselineWidth) && baselineWidth > 0 ? baselineWidth : 0,
    phase: index >= FOUR_VIEW_POSES.length ? 'complete' : 'position', since: 0, anchor: null,
    lastTimestamp: 0, lastSampleAt: 0, stableSamples: 0, framing: newCaptureFramingGuide(), level: newPhoneLevelGuide(),
  };
}

const CORE_GROUPS = [
  ['nose', 'neck'],
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ['leftKnee', 'rightKnee'], ['leftAnkle', 'rightAnkle'],
] as const;

function point(pose: PoseSnapshot, name: string): PoseJoint | null {
  const value = pose.joints[name];
  return value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.confidence)
    && value.confidence >= 0.22 && value.x >= 0 && value.x <= 1 && value.y >= 0 && value.y <= 1 ? value : null;
}

function reliablePoints(pose: PoseSnapshot, names: readonly string[], minimumConfidence = 0.22): PoseJoint[] {
  const points = names.map(name => point(pose, name)).filter((value): value is PoseJoint => value !== null && value.confidence >= minimumConfidence);
  const best = Math.max(...points.map(value => value.confidence));
  return points.filter(value => value.confidence >= Math.max(minimumConfidence, best * 0.65));
}

function center(pose: PoseSnapshot, names: readonly string[]): { x: number; y: number } | null {
  const points = reliablePoints(pose, names);
  return points.length ? {
    x: points.reduce((sum, value) => sum + value.x, 0) / points.length,
    y: points.reduce((sum, value) => sum + value.y, 0) / points.length,
  } : null;
}

/** A profile may expose only one limb; compare the same visible joints. */
function stableCore(anchor: PoseSnapshot | null, pose: PoseSnapshot, tolerance: number): boolean {
  if (!anchor) return false;
  return CORE_GROUPS.every(names => {
    const bestBefore = Math.max(...names.map(name => point(anchor, name)?.confidence ?? 0));
    const bestAfter = Math.max(...names.map(name => point(pose, name)?.confidence ?? 0));
    // Compare the SAME reliable names. A weak, occluded far-side estimate must
    // not restart a steady profile; a change in the visible core still resets.
    const shared = names.filter(name => {
      const before = point(anchor, name), after = point(pose, name);
      return before && after && before.confidence >= bestBefore * 0.65 && after.confidence >= bestAfter * 0.65;
    });
    return shared.length > 0 && shared.every(name => {
      const before = point(anchor, name)!; const after = point(pose, name)!;
      return Math.hypot(after.x - before.x, after.y - before.y) <= tolerance;
    });
  });
}

function backArmCue(pose: PoseSnapshot): string | null {
  const shoulders = center(pose, ['leftShoulder', 'rightShoulder']); const hips = reliablePoints(pose, ['leftHip', 'rightHip']);
  // Optional back-view arm advice must use clear evidence, just like its live
  // clipping check. A weak hidden wrist cannot veto a usable full-body pose.
  const wrists = reliablePoints(pose, ['leftWrist', 'rightWrist'], 0.3);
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
  const level = advancePhoneLevelGuide(state.level, pose, now);
  state.level = level.state;
  if (!level.ready) {
    state.framing = newCaptureFramingGuide();
    return reset(level.message);
  }
  const quality = poseQuality(pose, now, true, frame);
  const framing = advanceCaptureFraming(state.framing, quality, pose, now);
  state.framing = framing.state;
  if (!quality.ready || !pose) return reset(framing.message);
  const instruction = FOUR_VIEW_POSES[state.viewIndex].instruction;
  const width = torsoWidth(pose);
  // Narrow/broad torso changes are movement hints, never verified orientation,
  // gaze, opposite-side identity or rotation angles. Analysis checks the photos.
  // Once a hold begins, a small width buffer avoids restarting it for brief
  // joint jitter. This remains a shape hint, not proof of which side is shown.
  const holding = state.phase === 'hold' || state.phase === 'countdown';
  const viewMatches = width !== null && (state.viewIndex === 1
    ? width > state.baselineWidth * (holding ? 0.80 : 0.86)
    : width < state.baselineWidth * (holding ? 0.82 : 0.75));
  if (!viewMatches) return reset(instruction);
  const posture = uprightPostureCue(pose) ?? (state.viewIndex === 1 ? backArmCue(pose) : null);
  if (posture) return reset(posture);
  const newSample = pose.timestamp! > state.lastTimestamp;
  if (!newSample) {
    if (now - state.lastSampleAt > 750) return reset('Hold still while fresh tracking reconnects.');
    const count = state.phase === 'countdown' ? Math.min(3, Math.max(1, Math.ceil((3000 - (now - state.since)) / 1000))) : 0;
    return result(state.phase === 'countdown' ? 'Ready to take your picture. Hold still for automatic capture.' : 'Stand straight, look ahead and hold still.', count);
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
  // Use the same 3, 2, 1 countdown as the front photo.
  return result('Ready to take your picture. Hold still for automatic capture.', Math.ceil((3000 - (now - state.since)) / 1000));
}
