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

const confident = (point?: PoseJoint) => !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.confidence) && point.confidence >= 0.22;
const point = (pose: PoseSnapshot, name: string) => confident(pose.joints[name]) ? pose.joints[name] : null;
const previewPoint = (pose: PoseSnapshot, name: string) => pose.previewJoints
  ? confident(pose.previewJoints[name]) ? pose.previewJoints[name] : null
  : point(pose, name) ? { ...pose.joints[name], y: 1 - pose.joints[name].y } : null;

function clearPairPoints(pose: PoseSnapshot, names: string[]): PoseJoint[] {
  const pair = names.map(name => point(pose, name)).filter((value): value is PoseJoint => value !== null);
  const best = Math.max(...pair.map(value => value.confidence));
  return pair.filter(value => value.confidence >= Math.max(0.22, best * 0.65));
}

export type PhoneLevelReadiness = { fresh: boolean; level: boolean; message: string };
export const PHONE_LEVEL_ROLL_TOLERANCE_DEGREES = 6;
export const PHONE_LEVEL_PITCH_TOLERANCE_DEGREES = 10;
export type PhoneLevelCorrection = 'toward' | 'away' | 'left' | 'right' | 'hold' | 'waiting';
export type PhoneLevelPresentation = PhoneLevelReadiness & {
  ready: boolean; normalizedPitch: number | null; rotationDegrees: number | null; correction: PhoneLevelCorrection;
};
export type PhoneLevelGuideState = { since: number; lastTimestamp: number; lastSampleAt: number; samples: number; ready: boolean };
export const newPhoneLevelGuide = (): PhoneLevelGuideState => ({ since: 0, lastTimestamp: 0, lastSampleAt: 0, samples: 0, ready: false });

/** The marker, correction and capture gate share native portrait gravity signs. */
export function getPhoneLevelPresentation(pose: PoseSnapshot | null, now: number, verification: boolean | PhoneLevelGuideState = false): PhoneLevelPresentation {
  const motion = pose?.motion;
  const fresh = Number.isFinite(now) && !!motion?.available && Number.isFinite(pose?.timestamp)
    && Math.abs(now - pose!.timestamp!) <= 1100 && Number.isFinite(motion.timestamp)
    && Math.abs(now - motion.timestamp!) <= 750 && Number.isFinite(motion.rollDegrees)
    && Number.isFinite(motion.pitchDegrees) && Math.abs(motion.rollDegrees!) <= 180 && Math.abs(motion.pitchDegrees!) <= 90;
  // Check the actual native limits as well as its flag; an inconsistent flag
  // must never approve a visibly tilted phone. These are not tighter limits.
  const level = fresh && motion?.level === true && Math.abs(motion.rollDegrees!) <= PHONE_LEVEL_ROLL_TOLERANCE_DEGREES
    && Math.abs(motion.pitchDegrees!) <= PHONE_LEVEL_PITCH_TOLERANCE_DEGREES;
  const verified = typeof verification === 'boolean' ? verification : verification.ready
    && Number.isFinite(verification.lastSampleAt) && Math.abs(now - verification.lastSampleAt) <= 750;
  let correction: PhoneLevelCorrection = 'waiting';
  let message = 'Waiting for a fresh phone-level reading. Keep the phone upright on a stable support.';
  if (fresh) {
    const roll = motion!.rollDegrees!, pitch = motion!.pitchDegrees!;
    if (Math.abs(roll) > PHONE_LEVEL_ROLL_TOLERANCE_DEGREES
      && Math.abs(roll) / PHONE_LEVEL_ROLL_TOLERANCE_DEGREES >= Math.abs(pitch) / PHONE_LEVEL_PITCH_TOLERANCE_DEGREES) {
      correction = roll > 0 ? 'left' : 'right';
      message = `Tilt the top of the phone slightly ${correction}. Move the phone marker into the green zone.`;
    } else if (Math.abs(pitch) > PHONE_LEVEL_PITCH_TOLERANCE_DEGREES) {
      correction = pitch < 0 ? 'toward' : 'away';
      message = `Tilt the top of the phone slightly ${correction === 'toward' ? 'toward you' : 'away from you'}. Move the phone marker into the green zone.`;
    } else {
      correction = 'hold';
      message = level ? verified ? 'Phone level. Keep it still on its support.' : 'Phone level. Hold it steady for a moment.'
        : 'Keep the phone still while the level reading settles.';
    }
  }
  return { fresh, level, ready: level && verified, correction, message,
    // Positive pitch means the top leans toward the user; positive roll means
    // the top leans right. The PHONE marker shows that signed device tilt.
    normalizedPitch: fresh ? Math.max(-1, Math.min(1, motion!.pitchDegrees! / 30)) : null,
    rotationDegrees: fresh ? Math.max(-30, Math.min(30, motion!.rollDegrees!)) : null };
}

export function getPhoneLevelReadiness(pose: PoseSnapshot | null, now: number): PhoneLevelReadiness {
  const { fresh, level, message } = getPhoneLevelPresentation(pose, now, true);
  return { fresh, level, message };
}

/** Repeated snapshots and stale/unavailable motion cannot finish this gate. */
export function advancePhoneLevelGuide(previous: PhoneLevelGuideState, pose: PoseSnapshot | null, now: number) {
  const reading = getPhoneLevelReadiness(pose, now);
  if (!reading.level) return { state: newPhoneLevelGuide(), ready: false, message: reading.message };
  const timestamp = pose!.motion!.timestamp!;
  const state = { ...previous };
  if (timestamp <= state.lastTimestamp) return { state, ready: state.ready, message: state.ready ? reading.message : 'Keep the phone marker in the green zone for a moment.' };
  if (!state.samples || now < state.lastSampleAt || now - state.lastSampleAt > 750) {
    state.since = timestamp; state.samples = 0; state.ready = false;
  }
  state.lastTimestamp = timestamp; state.lastSampleAt = now; state.samples += 1;
  state.ready = state.samples >= 3 && timestamp - state.since >= 1000;
  return { state, ready: state.ready, message: state.ready ? reading.message : 'Keep the phone marker in the green zone for a moment.' };
}

export type CaptureQuality = { ready: boolean; message: string; unsupported?: boolean;
  issue?: 'tracking' | 'level' | 'frame' | 'people' | 'body' | 'clipped' | 'distance' | 'center' | 'confidence' };
export type CaptureFramingGuideState = { issue: CaptureQuality['issue'] | null; since: number; lastTimestamp: number; samples: number; announced: boolean };
export const newCaptureFramingGuide = (): CaptureFramingGuideState => ({ issue: null, since: 0, lastTimestamp: 0, samples: 0, announced: false });

/** Debounce distance instructions only; invalid framing never becomes capture-ready. */
export function advanceCaptureFraming(previous: CaptureFramingGuideState, quality: CaptureQuality, pose: PoseSnapshot | null, now: number) {
  if (quality.ready || !['clipped', 'distance', 'center'].includes(quality.issue ?? '')) return { state: newCaptureFramingGuide(), message: quality.message };
  const state = previous.issue === quality.issue ? { ...previous }
    : { ...newCaptureFramingGuide(), issue: quality.issue!, since: now };
  const timestamp = pose?.timestamp;
  if (typeof timestamp === 'number' && timestamp > state.lastTimestamp) {
    state.lastTimestamp = timestamp; state.samples += 1;
    if (state.samples >= 2 && now - state.since >= 250) state.announced = true;
  }
  return { state, message: state.announced ? quality.message : 'Checking your full-body framing…' };
}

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
  // An occluded far-side joint can be a weak horizontal outlier. Keep both
  // sides when comparably clear, but do not let a weak partner dominate this
  // movement hint. It still cannot establish right/left or front/back identity.
  const points = ['Shoulder', 'Hip'].flatMap(part => clearPairPoints(pose, [`left${part}`, `right${part}`]));
  if (points.length < 2) return null;
  const width = Math.max(...points.map(value => value.x)) - Math.min(...points.map(value => value.x));
  // Coincident visible shoulder/hip x positions are a valid narrow-view hint.
  // Front-baseline callers still require a positive, usable baseline width.
  return Number.isFinite(width) && width >= 0 ? width : null;
}

export type CapturePoseEvidence = {
  selectedNames: string[]; sourceOutline: PoseJoint[]; previewOutline: PoseJoint[];
  previewJoints: Record<string, PoseJoint>; complete: boolean; averageConfidence: number; sourceHeight: number;
};

/** Native required groups, selected in source space and reused by the overlay. */
export function getCapturePoseEvidence(pose: PoseSnapshot | null, turning = false): CapturePoseEvidence {
  const groups = turning ? [['nose', 'neck'], ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
    ['leftKnee', 'rightKnee'], ['leftAnkle', 'rightAnkle']]
    : [['nose'], ['leftShoulder'], ['rightShoulder'], ['leftHip'], ['rightHip'],
      ['leftKnee'], ['rightKnee'], ['leftAnkle'], ['rightAnkle']];
  const selectedNames = pose ? groups.map(group => group.reduce<string | null>((best, name) => {
    const candidate = point(pose, name);
    return candidate && (!best || candidate.confidence > pose.joints[best].confidence) ? name : best;
  }, null)).filter((name): name is string => name !== null) : [];
  const sourceOutline = pose ? selectedNames.map(name => point(pose, name)!) : [];
  const previewJoints: Record<string, PoseJoint> = {};
  if (pose) for (const name of selectedNames) {
    const value = previewPoint(pose, name);
    if (value) previewJoints[name] = value;
  }
  const previewOutline = selectedNames.flatMap(name => previewJoints[name] ? [previewJoints[name]] : []);
  return { selectedNames, sourceOutline, previewOutline, previewJoints,
    complete: selectedNames.length === groups.length && previewOutline.length === groups.length,
    averageConfidence: sourceOutline.length ? sourceOutline.reduce((sum, value) => sum + value.confidence, 0) / sourceOutline.length : 0,
    sourceHeight: sourceOutline.length ? Math.max(...sourceOutline.map(value => value.y)) - Math.min(...sourceOutline.map(value => value.y)) : 0 };
}

export function poseQuality(pose: PoseSnapshot | null, now: number, turning = false, frame?: CaptureFrame | null, raisingHands = false): CaptureQuality {
  if (!pose || !Number.isFinite(pose.timestamp)) return { ready: false, issue: 'tracking', message: 'Waiting for live tracking…', unsupported: !!pose };
  if (!Number.isFinite(now) || Math.abs(now - pose.timestamp!) > 1100) return { ready: false, issue: 'tracking', message: 'Tracking paused. Stay in view while it reconnects.' };
  const level = getPhoneLevelReadiness(pose, now);
  if (!level.level) return { ready: false, issue: 'level', message: level.message };
  // A guided camera passes null until layout is measured. Only callers that
  // omit the argument retain the legacy whole-preview framing behavior.
  const bounds = frame ?? { left: 0, top: 0, right: 1, bottom: 1 };
  if (frame === null || ![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)
    || bounds.left < 0 || bounds.top < 0 || bounds.right > 1 || bounds.bottom > 1
    || bounds.left >= bounds.right || bounds.top >= bounds.bottom) return { ready: false, issue: 'frame', message: 'Preparing the camera frame…' };
  if (pose.personCount !== 1) return { ready: false, issue: 'people', message: pose.personCount && pose.personCount > 1 ? 'Only one person should be in the frame.' : liveClarityCue(pose, now) ?? 'Stand with both feet on the guide so we can find your body.' };
  if (!pose.detected) return { ready: false, issue: 'body', message: liveClarityCue(pose, now) ?? 'Stand on the foot guide with your head and feet in view.' };
  // Native usableFrameScore chooses the highest-confidence SOURCE landmark
  // in each group, then checks clipping. Reuse those exact names in preview
  // space so a weaker occluded partner cannot veto an otherwise clear view.
  const evidence = getCapturePoseEvidence(pose, turning);
  if (!evidence.complete) return { ready: false, issue: 'body', message: liveClarityCue(pose, now) ?? 'Keep your head, hips, knees and feet visible inside the rectangle.' };
  const { sourceOutline, previewOutline } = evidence;
  // Match the native still check in SOURCE space. Preview aspect-fill scaling
  // must not demand an additional 60% guide occupancy or hidden 6% inset.
  if (sourceOutline.some(value => value.x < 0.025 || value.x > 0.975 || value.y < 0.025 || value.y > 0.975)) {
    return { ready: false, issue: 'clipped', message: 'Step back slightly until your head and feet are inside the rectangle.' };
  }
  if (evidence.averageConfidence < 0.3) {
    return { ready: false, issue: 'confidence', message: liveClarityCue(pose, now) ?? 'Hold still in even light so your body outline is clear.' };
  }
  // The hands-up liveness action may extend above the photo guide. Final
  // capture uses the default strict outline after both arms are lowered.
  const armsInView = frame && !raisingHands ? ['leftElbow', 'rightElbow', 'leftWrist', 'rightWrist']
    .map(name => previewPoint(pose, name)).filter((value): value is PoseJoint => value !== null && (!turning || value.confidence >= 0.3)) : [];
  // Arms are additional live evidence, not native required groups. In an
  // occluded side/back view only clear arm points add clipping evidence.
  const outline = [...previewOutline, ...armsInView];
  const minX = Math.min(...outline.map(value => value.x));
  const maxX = Math.max(...outline.map(value => value.x));
  const top = Math.min(...outline.map(value => value.y));
  const bottom = Math.max(...outline.map(value => value.y));
  if (top < bounds.top || bottom > bounds.bottom || minX < bounds.left || maxX > bounds.right) {
    return { ready: false, issue: 'clipped', message: 'Step back slightly until your whole body fits inside the rectangle.' };
  }
  if (evidence.sourceHeight < 0.42) return { ready: false, issue: 'distance', message: 'Take one small step closer, keeping your head and feet in the rectangle.' };
  // Full accepted evidence already fits the visible rectangle. The foot marks
  // are advisory; do not add an invisible, narrower centering requirement.
  return { ready: true, message: 'Your body is in view.' };
}

/** Gross upright-posture guidance only, using actual source-image dimensions. */
export function uprightPostureCue(pose: PoseSnapshot): string | null {
  const center = (names: string[]) => {
    const points = clearPairPoints(pose, names);
    return points.length ? { x: points.reduce((sum, value) => sum + value.x, 0) / points.length,
      y: points.reduce((sum, value) => sum + value.y, 0) / points.length } : null;
  };
  const shoulders = center(['leftShoulder', 'rightShoulder']), hips = center(['leftHip', 'rightHip']);
  if (!shoulders || !hips) return 'Stand tall with your shoulders and hips visible.';
  const { imageWidth, imageHeight } = pose;
  if (typeof imageWidth !== 'number' || typeof imageHeight !== 'number' || !Number.isFinite(imageWidth)
    || !Number.isFinite(imageHeight) || imageWidth <= 0 || imageHeight <= 0) return null;
  const aspect = imageWidth / imageHeight;
  if (!Number.isFinite(aspect) || aspect <= 0) return null;
  const torsoY = shoulders.y - hips.y;
  if (torsoY <= 0.04 || Math.atan2(Math.abs(shoulders.x - hips.x) * aspect, torsoY) * 180 / Math.PI > 25) {
    return 'Stand tall with your shoulders above your hips. Look straight ahead.';
  }
  let visibleLegs = 0;
  for (const side of ['left', 'right']) {
    const hip = point(pose, `${side}Hip`), knee = point(pose, `${side}Knee`), ankle = point(pose, `${side}Ankle`);
    if (!hip || !knee || !ankle) continue;
    // An occluded far leg must not manufacture a bent-knee warning. At least
    // one full, comparably clear leg still has to pass the posture check.
    const other = side === 'left' ? 'right' : 'left';
    if (['Hip', 'Knee', 'Ankle'].some(part => {
      const value = point(pose, `${side}${part}`)!, partner = point(pose, `${other}${part}`);
      return partner && value.confidence < partner.confidence * 0.65;
    })) continue;
    visibleLegs += 1;
    const up = { x: (hip.x - knee.x) * aspect, y: hip.y - knee.y };
    const down = { x: (ankle.x - knee.x) * aspect, y: ankle.y - knee.y };
    const magnitude = Math.hypot(up.x, up.y) * Math.hypot(down.x, down.y);
    if (magnitude < 0.0001 || up.y <= 0.025 || down.y >= -0.025) return 'Stand tall with your knees and feet below your hips.';
    const kneeAngle = Math.acos(Math.max(-1, Math.min(1, (up.x * down.x + up.y * down.y) / magnitude))) * 180 / Math.PI;
    if (kneeAngle < 150) return 'Keep your legs straight and relaxed. Avoid bending your knees for the photo.';
  }
  return visibleLegs ? null : 'Keep one full leg visible from hip to knee to ankle, and stand tall.';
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

export type FrontGuideState = { phase: 'level' | 'position' | 'raise' | 'lower' | 'hold' | 'countdown' | 'captured';
  since: number; anchor: PoseSnapshot | null; lastTimestamp: number; lostSince: number;
  level: PhoneLevelGuideState; framing: CaptureFramingGuideState };
export const newFrontGuide = (): FrontGuideState => ({ phase: 'level', since: 0, anchor: null, lastTimestamp: 0, lostSince: 0,
  level: newPhoneLevelGuide(), framing: newCaptureFramingGuide() });

export function advanceFrontGuide(previous: FrontGuideState, pose: PoseSnapshot | null, now: number, frame?: CaptureFrame | null) {
  const state = { ...previous };
  const level = advancePhoneLevelGuide(state.level, pose, now);
  state.level = level.state;
  if (!level.ready) {
    state.phase = 'level'; state.since = 0; state.anchor = null; state.lostSince = 0;
    state.framing = newCaptureFramingGuide();
    return { state, message: level.message, seconds: 0, capture: false };
  }
  if (state.phase === 'level') { state.phase = 'position'; state.since = 0; state.anchor = null; }
  const quality = poseQuality(pose, now, false, frame, state.phase === 'raise' || state.phase === 'lower');
  const framing = advanceCaptureFraming(state.framing, quality, pose, now);
  state.framing = framing.state;
  if (!quality.ready || !pose) {
    state.since = 0; state.anchor = null;
    if (!state.lostSince) state.lostSince = now;
    if (now - state.lostSince > 2300) state.phase = 'position';
    if (state.phase === 'countdown') state.phase = 'hold';
    return { state, message: framing.message, seconds: 0, capture: false };
  }
  state.lostSince = 0;
  const posture = uprightPostureCue(pose);
  if (posture) {
    state.since = 0; state.anchor = null;
    if (state.phase === 'countdown') state.phase = 'hold';
    return { state, message: posture, seconds: 0, capture: false };
  }
  // A held/stale observation must never count as a new movement sample.
  const newSample = pose.timestamp! > state.lastTimestamp;
  if (newSample) state.lastTimestamp = pose.timestamp!;
  const arm = arms(pose);
  if (state.phase === 'position') {
    if (!arm.lowered) { state.since = 0; state.anchor = null; return { state, message: 'Face the camera. Stand tall and lower both arms.', seconds: 0, capture: false }; }
    if (!staysStill(state.anchor, pose)) { state.anchor = pose; state.since = now; }
    if (newSample && now - state.since >= 1000) { state.phase = 'raise'; state.since = 0; state.anchor = null; }
    return { state, message: state.phase === 'raise' ? 'Raise both hands above your shoulders.' : 'Face the camera with both feet on the guide. Stand tall and hold still.', seconds: 0, capture: false };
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
  return { state, message: clarityCue ?? (state.phase === 'countdown' ? 'Ready to take your front picture. Hold still for automatic capture.' : 'Hold still with your arms slightly apart.'), seconds, capture };
}

export const TURN_CUES = [
  { title: 'Right side · about 90°', spoken: 'Make a quarter turn with your right arm toward the camera. Stand tall and look ahead.', narrow: true },
  { title: 'Back view · about 180°', spoken: 'Keep turning the same way for another quarter turn. Face away, stand tall and leave a small gap beside your arms.', narrow: false },
  { title: 'Left side · about 270°', spoken: 'Keep turning the same way for one more quarter turn with your left arm toward the camera. Stand tall and look ahead.', narrow: true },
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
