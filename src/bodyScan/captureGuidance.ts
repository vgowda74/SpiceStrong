export type PoseJoint = { x: number; y: number; confidence: number };
/** Visible guide rectangle, normalized in the same space as previewJoints. */
export type CaptureFrame = { left: number; top: number; right: number; bottom: number };
export type PoseSnapshot = {
  detected: boolean;
  joints: Record<string, PoseJoint>;
  previewJoints?: Record<string, PoseJoint>;
  timestamp?: number;
  personCount?: number;
  imageWidth?: number;
  imageHeight?: number;
  motion?: { available: boolean; timestamp?: number; rollDegrees?: number; pitchDegrees?: number; level?: boolean };
  imageQuality?: { available: boolean; timestamp?: number; exposure?: 'dark' | 'bright' | 'ok'; sharpness?: 'lowDetail' | 'ok' };
};

const confident = (point?: PoseJoint) => !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.confidence) && point.confidence >= 0.24;
const point = (pose: PoseSnapshot, name: string) => confident(pose.joints[name]) ? pose.joints[name] : null;
const previewPoint = (pose: PoseSnapshot, name: string) => pose.previewJoints
  ? confident(pose.previewJoints[name]) ? pose.previewJoints[name] : null
  : point(pose, name) ? { ...pose.joints[name], y: 1 - pose.joints[name].y } : null;

/** Advisory only: low detail can also come from plain scenery or clothing. */
function liveClarityCue(pose: PoseSnapshot, now: number, includeDetail = false): string | null {
  const quality = pose.imageQuality;
  if (!quality?.available || !Number.isFinite(quality.timestamp)
    || now - quality.timestamp! > 1100 || quality.timestamp! - now > 1000) return null;
  if (quality.exposure === 'dark') return 'Try more even light so your body outline is clear.';
  if (quality.exposure === 'bright') return 'Avoid glare or a bright window behind you. Use even lighting.';
  if (includeDetail && quality.sharpness === 'lowDetail') return 'Keep the phone steady and check that the lens is clear.';
  return null;
}

export function hasFullBody(pose: PoseSnapshot | null): boolean {
  if (!pose?.detected) return false;
  return !!point(pose, 'nose') && ['Shoulder', 'Hip', 'Knee', 'Ankle'].every(part =>
    !!point(pose, `left${part}`) && !!point(pose, `right${part}`));
}

export function torsoWidth(pose: PoseSnapshot | null): number | null {
  if (!pose) return null;
  const points = ['leftShoulder', 'rightShoulder', 'leftHip', 'rightHip'].map(name => point(pose, name)).filter((value): value is PoseJoint => value !== null);
  if (points.length < 2) return null;
  const width = Math.max(...points.map(value => value.x)) - Math.min(...points.map(value => value.x));
  return width > 0.005 ? width : null;
}

export function poseQuality(pose: PoseSnapshot | null, now: number, turning = false, frame?: CaptureFrame | null): { ready: boolean; message: string; unsupported?: boolean } {
  if (!pose || !Number.isFinite(pose.timestamp)) return { ready: false, message: 'Waiting for live tracking…', unsupported: !!pose };
  if (now - pose.timestamp! > 1100 || pose.timestamp! - now > 1000) return { ready: false, message: 'Tracking paused. Stay in view while it reconnects.' };
  // A guided camera passes null until layout is measured. Only callers that
  // omit the argument retain the legacy whole-preview framing behavior.
  const bounds = frame ?? { left: 0, top: 0, right: 1, bottom: 1 };
  if (frame === null || ![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)
    || bounds.left < 0 || bounds.top < 0 || bounds.right > 1 || bounds.bottom > 1
    || bounds.left >= bounds.right || bounds.top >= bounds.bottom) return { ready: false, message: 'Preparing the camera frame…' };
  if (pose.personCount !== 1) return { ready: false, message: pose.personCount && pose.personCount > 1 ? 'Only one person should be in the frame.' : liveClarityCue(pose, now) ?? 'Step into view so we can find your body.' };
  if (!pose.detected) return { ready: false, message: liveClarityCue(pose, now) ?? 'Step back until your whole body is visible.' };
  if (pose.motion?.available && (!Number.isFinite(pose.motion.timestamp) || now - pose.motion.timestamp! > 1500 || pose.motion.timestamp! - now > 1000 || pose.motion.level !== true)) {
    return { ready: false, message: 'Keep the phone upright and level. Adjust its tilt on a stable support.' };
  }
  const head = previewPoint(pose, 'nose') ?? (turning ? previewPoint(pose, 'neck') : null);
  const names = ['Shoulder', 'Hip', 'Knee', 'Ankle'];
  const body = names.flatMap(part => {
    const left = previewPoint(pose, `left${part}`); const right = previewPoint(pose, `right${part}`);
    return turning ? [left ?? right].filter((value): value is PoseJoint => value !== null) : [left, right].filter((value): value is PoseJoint => value !== null);
  });
  if (!head || body.length < (turning ? 4 : 8)) return { ready: false, message: liveClarityCue(pose, now) ?? 'Keep your head, hips, knees and feet visible. Move back if needed.' };
  const ankles = [previewPoint(pose, 'leftAnkle'), previewPoint(pose, 'rightAnkle')].filter((value): value is PoseJoint => value !== null);
  const bottom = Math.max(...ankles.map(value => value.y));
  const armsInView = frame ? ['leftElbow', 'rightElbow', 'leftWrist', 'rightWrist']
    .map(name => previewPoint(pose, name)).filter((value): value is PoseJoint => value !== null) : [];
  const outline = [head, ...body, ...armsInView];
  const minX = Math.min(...outline.map(value => value.x));
  const maxX = Math.max(...outline.map(value => value.x));
  const top = Math.min(...outline.map(value => value.y));
  const frameWidth = bounds.right - bounds.left, frameHeight = bounds.bottom - bounds.top;
  if (top < bounds.top + frameHeight * (turning ? 0.035 : 0.065)
    || bottom > bounds.bottom - frameHeight * 0.06
    || minX < bounds.left + frameWidth * 0.035 || maxX > bounds.right - frameWidth * 0.035) {
    return { ready: false, message: frame ? 'Step back until your whole body fits inside the rectangle, with space above your head and below your feet.' : 'Move back a little. Leave space above your head and below your feet.' };
  }
  // Keep enough image coverage for the native still-photo quality check too.
  if (bottom - head.y < Math.max(0.42, frameHeight * 0.6)) return { ready: false, message: 'Move a little closer while keeping your whole body visible.' };
  const center = (minX + maxX) / 2;
  if (center < bounds.left + frameWidth * 0.28 || center > bounds.left + frameWidth * 0.72) return { ready: false, message: 'Move toward the middle of the frame.' };
  return { ready: true, message: 'Your body is in view.' };
}

function arms(pose: PoseSnapshot) {
  const left = point(pose, 'leftWrist'); const right = point(pose, 'rightWrist');
  const ls = point(pose, 'leftShoulder'); const rs = point(pose, 'rightShoulder');
  const lh = point(pose, 'leftHip'); const rh = point(pose, 'rightHip');
  return {
    raised: !!left && !!right && !!ls && !!rs && left.y > ls.y + 0.05 && right.y > rs.y + 0.05,
    lowered: !!left && !!right && !!ls && !!rs && left.y < ls.y - 0.07 && right.y < rs.y - 0.07,
    apart: !!left && !!right && !!lh && !!rh && Math.min(left.x, right.x) < Math.min(lh.x, rh.x) - 0.018 && Math.max(left.x, right.x) > Math.max(lh.x, rh.x) + 0.018,
  };
}

export function readyForTurn(pose: PoseSnapshot | null): boolean {
  if (!pose || !hasFullBody(pose)) return false;
  const arm = arms(pose);
  return arm.lowered && arm.apart;
}

const STABILITY_JOINTS = ['nose', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftAnkle', 'rightAnkle'];
export function staysStill(anchor: PoseSnapshot | null, pose: PoseSnapshot, tolerance = 0.025) {
  return !!anchor && STABILITY_JOINTS.every(name => {
    const a = point(anchor, name); const b = point(pose, name);
    return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;
  });
}

export type FrontGuideState = { phase: 'position' | 'raise' | 'lower' | 'hold' | 'countdown' | 'captured'; since: number; anchor: PoseSnapshot | null; lastTimestamp: number; lostSince: number };
export const newFrontGuide = (): FrontGuideState => ({ phase: 'position', since: 0, anchor: null, lastTimestamp: 0, lostSince: 0 });

export function advanceFrontGuide(previous: FrontGuideState, pose: PoseSnapshot | null, now: number, frame?: CaptureFrame | null) {
  const state = { ...previous };
  const quality = poseQuality(pose, now, false, frame);
  if (!quality.ready || !pose) {
    state.since = 0; state.anchor = null;
    if (!state.lostSince) state.lostSince = now;
    if (now - state.lostSince > 2300) state.phase = 'position';
    if (state.phase === 'countdown') state.phase = 'hold';
    return { state, message: quality.message, seconds: 0, capture: false };
  }
  state.lostSince = 0;
  // A held/stale observation must never count as a new movement sample.
  const newSample = pose.timestamp! > state.lastTimestamp;
  if (newSample) state.lastTimestamp = pose.timestamp!;
  const arm = arms(pose);
  if (state.phase === 'position') {
    if (!arm.lowered) { state.since = 0; state.anchor = null; return { state, message: 'Face forward and lower both arms so we can begin.', seconds: 0, capture: false }; }
    if (!staysStill(state.anchor, pose)) { state.anchor = pose; state.since = now; }
    if (newSample && now - state.since >= 1000) { state.phase = 'raise'; state.since = 0; state.anchor = null; }
    return { state, message: state.phase === 'raise' ? 'Raise both hands above your shoulders.' : 'Face forward. Keep the phone still while we check your position.', seconds: 0, capture: false };
  }
  if (state.phase === 'raise') {
    if (!arm.raised) state.since = 0;
    else if (!state.since) state.since = now;
    else if (newSample && now - state.since >= 600) { state.phase = 'lower'; state.since = 0; }
    return { state, message: state.phase === 'lower' ? 'Movement detected. Lower your arms, slightly away from your sides.' : 'Raise both hands above your shoulders so we can check movement.', seconds: 0, capture: false };
  }
  if (state.phase === 'lower') {
    if (!arm.lowered || !arm.apart) state.since = 0;
    else if (!state.since) state.since = now;
    else if (newSample && now - state.since >= 600) { state.phase = 'hold'; state.since = now; state.anchor = pose; }
    return { state, message: state.phase === 'hold' ? 'Great. Hold still with your arms slightly apart.' : 'Lower both arms and leave a small gap beside your body.', seconds: 0, capture: false };
  }
  if (state.phase === 'captured') return { state, message: 'Taking your front photo…', seconds: 0, capture: false };
  if (!arm.lowered || !arm.apart || !staysStill(state.anchor, pose, state.phase === 'countdown' ? 0.03 : 0.025)) {
    state.phase = 'hold'; state.since = now; state.anchor = pose;
    return { state, message: !arm.lowered || !arm.apart ? 'Relax your arms, slightly away from your body.' : 'Hold still. We’ll take the photo automatically.', seconds: 0, capture: false };
  }
  if (!state.since) { state.since = now; state.anchor = pose; }
  if (state.phase === 'hold' && newSample && now - state.since >= 1400) { state.phase = 'countdown'; state.since = now; }
  const seconds = state.phase === 'countdown' ? Math.max(0, Math.ceil((3000 - (now - state.since)) / 1000)) : 0;
  const capture = state.phase === 'countdown' && seconds === 0 && newSample;
  if (capture) state.phase = 'captured';
  const clarityCue = state.phase === 'hold' ? liveClarityCue(pose, now, true) : null;
  return { state, message: clarityCue ?? (state.phase === 'countdown' ? 'Hold still. Your front photo is about to be taken.' : 'Hold still with your arms slightly apart.'), seconds, capture };
}

export const TURN_CUES = [
  { title: 'Side view · about 90°', spoken: 'Turn slowly to one side, then pause briefly.', narrow: true },
  { title: 'Back view · about 180°', spoken: 'Keep turning the same way. Show your back and pause.', narrow: false },
  { title: 'Other side · about 270°', spoken: 'Keep turning the same way. Show your other side and pause.', narrow: true },
  { title: 'Face front again · about 360°', spoken: 'Finish the circle, face the camera, and hold still.', narrow: false },
] as const;
export type TurnGuideState = { stage: number; startedAt: number; stageStartedAt: number; matchedSince: number; lostSince: number; baselineWidth: number; anchor: PoseSnapshot | null; lastTimestamp: number };
export function newTurnGuide(pose: PoseSnapshot, now: number): TurnGuideState | null {
  const width = torsoWidth(pose);
  return width && width >= 0.055 ? { stage: 0, startedAt: now, stageStartedAt: now, matchedSince: 0, lostSince: 0, baselineWidth: width, anchor: null, lastTimestamp: 0 } : null;
}

export function advanceTurnGuide(previous: TurnGuideState, pose: PoseSnapshot | null, now: number, frame?: CaptureFrame | null) {
  const state = { ...previous };
  const quality = poseQuality(pose, now, true, frame);
  if (!quality.ready || !pose) {
    state.matchedSince = 0;
    if (!state.lostSince) state.lostSince = now;
    return { state, message: quality.message, complete: false, retry: now - state.lostSince > 2300 || now - state.startedAt > 45000 };
  }
  state.lostSince = 0;
  if (now - state.startedAt > 45000) return { state, message: 'We could not see every guided view. Let’s try the turn again.', complete: false, retry: true };
  const width = torsoWidth(pose);
  const cue = TURN_CUES[Math.min(state.stage, TURN_CUES.length - 1)];
  const newSample = pose.timestamp! > state.lastTimestamp;
  if (newSample) state.lastTimestamp = pose.timestamp!;
  // Width changes are movement evidence only. They cannot identify front/back,
  // measure rotation angle, or establish that a full 360-degree turn occurred.
  const matches = width !== null && (cue.narrow ? width < state.baselineWidth * 0.72 : width > state.baselineWidth * 0.86);
  const final = state.stage === TURN_CUES.length - 1;
  const finalPose = !final || (hasFullBody(pose) && arms(pose).lowered && arms(pose).apart);
  const stable = !final || staysStill(state.anchor, pose, 0.035);
  if (!matches || !finalPose || !stable || now - state.stageStartedAt < 2200) {
    state.matchedSince = 0;
    if (final) state.anchor = pose;
  } else if (!state.matchedSince) state.matchedSince = now;
  else if (newSample && now - state.matchedSince >= (final ? 1400 : 800)) {
    state.stage += 1; state.stageStartedAt = now; state.matchedSince = 0; state.anchor = null;
  }
  return { state, message: state.stage >= TURN_CUES.length ? 'Guided views collected. Check the photos before analysis.' : TURN_CUES[state.stage].spoken, complete: state.stage >= TURN_CUES.length, retry: false };
}
