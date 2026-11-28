import { invokeBodyScanOpenAI, type BodyScanOpenAIResponse } from './bodyScanOpenAIService';
import { validateBodyScanEstimate, type BodyScanEstimate } from '@/src/bodyScan/resultValidation';

export type BodyScanViewSet = 'four-poses' | 'front-and-turn';

export interface BodyScanAnalysisRequest {
  /** Raw JPEG base64: four assigned poses, or a front plus selected turn views. */
  images: string[];
  guided: boolean;
  viewSet?: BodyScanViewSet;
  profile: { gender?: string; age?: number; weightKg?: number; heightCm?: number } | null;
  /** Caller-owned account, route, consent and request-generation guard. */
  isCurrent: () => Promise<boolean>;
}

export type BodyScanAnalysisOutcome =
  // In four-poses mode, turn means retake the three remaining assigned views.
  | { imageUsable: false; unusableReason: string; retake: 'turn' | 'all' }
  | { imageUsable: true; estimate: BodyScanEstimate };

const INCOMPLETE = 'The analysis did not return a complete visual estimate. Please try again or retake clearer photos. Nothing has been saved.';
type ViewKey = 'front' | 'side' | 'back' | 'otherSide';
const viewKeys = (viewSet: BodyScanViewSet): readonly ViewKey[] => viewSet === 'four-poses' ? ['front', 'side', 'back', 'otherSide'] : ['front', 'side'];

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function outlineVisibility(value: unknown): value is 'clear' | 'obscured' | 'uncertain' {
  return value === 'clear' || value === 'obscured' || value === 'uncertain';
}

function profileContext(profile: BodyScanAnalysisRequest['profile']) {
  if (!profile) return null;
  const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
  return {
    gender: typeof profile.gender === 'string' && profile.gender.trim() ? profile.gender.trim().slice(0, 40) : undefined,
    age: positive(profile.age), weightKg: positive(profile.weightKg), heightCm: positive(profile.heightCm),
  };
}

function readOutcome(text: string, viewSet: BodyScanViewSet): BodyScanAnalysisOutcome {
  let parsed: unknown;
  try {
    // Tolerate a surrounding code fence, while still requiring one complete
    // JSON object. No repair or substitute estimate values are inserted.
    const json = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    parsed = JSON.parse(json);
  } catch { throw new Error(INCOMPLETE); }
  if (!record(parsed) || typeof parsed.imageUsable !== 'boolean' || !record(parsed.viewCoverage)
    || !record(parsed.outlineVisibility)) throw new Error(INCOMPLETE);
  const coverage = parsed.viewCoverage, outlines = parsed.outlineVisibility;
  const keys = viewKeys(viewSet);
  if (keys.some(key => typeof coverage[key] !== 'boolean' || !outlineVisibility(outlines[key]))) throw new Error(INCOMPLETE);
  // These model-reported labels gate acceptance; they are not an independent
  // live clothing detector and do not establish body-composition accuracy.
  const frontUsable = coverage.front === true && outlines.front === 'clear';
  const remainingUsable = keys.filter(key => key !== 'front').every(key => coverage[key] === true && outlines[key] === 'clear');
  const reason = typeof parsed.unusableReason === 'string' ? parsed.unusableReason.trim() : '';
  const validReason = reason.length > 0 && reason.length <= 500;
  if (!frontUsable || !remainingUsable) {
    const fallbackReason = viewSet === 'four-poses'
      ? frontUsable
        ? 'Keep your clear front photo. Retake the first side, back and opposite side in good light, with your whole body, torso, waist and hips clearly visible. Covered, fitted activewear is fine.'
        : 'Retake all four views: front, first side, back and opposite side. Show your whole body in good light, wearing covered, fitted activewear that leaves your outline visible.'
      : frontUsable
        ? 'Keep your clear front photo. Retake the turn in good light so a distinct full-body side view clearly shows your torso, waist and hips. Fitted, covered activewear is fine.'
        : 'Retake front and side views in good light, with your full-body outline, torso, waist and hips visible. Wear fitted, covered activewear; avoid loose clothing that hides your outline.';
    return { imageUsable: false, unusableReason: validReason ? reason : fallbackReason, retake: frontUsable && !remainingUsable ? 'turn' : 'all' };
  }
  if (!parsed.imageUsable) {
    if (!validReason) throw new Error(INCOMPLETE);
    return { imageUsable: false, unusableReason: reason, retake: 'all' };
  }
  return { imageUsable: true, estimate: validateBodyScanEstimate(parsed) };
}

/** Analyze only; usage, persistence and result presentation belong to the caller. */
export async function analyzeBodyScanPhotos({ images, guided, profile, isCurrent, viewSet = 'front-and-turn' }: BodyScanAnalysisRequest): Promise<BodyScanAnalysisOutcome | null> {
  if (!await isCurrent()) return null;
  if (viewSet !== 'four-poses' && viewSet !== 'front-and-turn') throw new Error('Choose a supported body-scan view set.');
  const fourPoses = viewSet === 'four-poses';
  if (!Array.isArray(images) || !images.length || images.length > 13 || (fourPoses && images.length !== 4)
    || images.some(image => typeof image !== 'string' || !image.trim())) {
    throw new Error(fourPoses ? 'Capture exactly four views: front, first side, back and opposite side.' : 'Prepare one front photo and up to twelve selected views before analyzing.');
  }
  if (fourPoses && new Set(images.map(image => image.trim())).size !== 4) throw new Error('Capture four separate photos for the front, first side, back and opposite side. Do not reuse a photo for another pose.');
  if (!await isCurrent()) return null;
  let response: BodyScanOpenAIResponse;
  try {
    response = await invokeBodyScanOpenAI({ task: 'estimate', images, viewSet, guided, profile: profileContext(profile) });
  } catch (failure) {
    if (!await isCurrent()) return null;
    throw failure;
  }
  if (!await isCurrent()) return null;
  if (response.refused) {
    throw new Error(`The image service could not analyze these photos. Retake clear ${fourPoses ? 'front, back and both side views' : 'front and side views'} or try again later. Nothing has been saved.`);
  }
  if (response.status !== 'completed' || !response.text) throw new Error(INCOMPLETE);
  // Only a completed, non-refused reply reaches the existing quality/bounds
  // validation. Provenance comes from the server envelope, not the model JSON.
  const outcome = readOutcome(response.text, viewSet);
  return outcome.imageUsable ? { ...outcome, estimate: { ...outcome.estimate,
    analysisProvider: 'openai', analysisModel: response.model, analysisVersion: response.promptVersion,
  } } : outcome;
}
