import { BodyScanOpenAIError, invokeBodyScanOpenAI, type BodyScanOpenAIResponse } from './bodyScanOpenAIService';

export interface BodyScanFrontPhotoRequest {
  /** Raw JPEG base64, prepared only after the user accepts scan processing. */
  imageBase64: string;
  /** Caller-owned account, route, consent and request-generation guard. */
  isCurrent: () => Promise<boolean>;
}

export interface BodyScanFrontPhotoResult {
  clear: boolean;
  message: string;
}

type FrontPhotoIssue = 'none' | 'clothing' | 'framing' | 'posture' | 'visibility' | 'uncertain';

const INVALID_PHOTO = 'Your front photo could not be prepared for checking. Please retake it.';
const MAX_JPEG_BYTES = 4 * 1024 * 1024;
const MAX_BASE64_LENGTH = Math.ceil(MAX_JPEG_BYTES / 3) * 4;
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const MESSAGES: Readonly<Record<FrontPhotoIssue, string>> = {
  none: 'Your front photo looks clear. Get ready for the next view.',
  clothing: 'Retake your front photo in a fitted top with shorts or leggings so your outline is visible. Covered activewear is fine.',
  framing: 'Retake your front photo with one person centered and your whole body, head to feet, inside the frame.',
  posture: 'Face the camera and stand upright, with feet apart and arms slightly away from your sides. Then retake your front photo.',
  visibility: 'Retake your front photo in brighter, even light. Keep the phone steady so your outline is clear.',
  uncertain: 'We could not confirm a clear outline. Retake your front photo with your whole body visible in even light.',
};


function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function preparedJpeg(value: string): string {
  if (typeof value !== 'string' || !value.length || value.length > MAX_BASE64_LENGTH) throw new Error(INVALID_PHOTO);
  const image = value.trim();
  if (image.length < 16 || image.length % 4 !== 0 || !image.startsWith('/9j/')
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Error(INVALID_PHOTO);
  const padding = image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0;
  const bytes = image.length / 4 * 3 - padding;
  // Reject noncanonical padding without decoding/copying the full photo.
  if (bytes > MAX_JPEG_BYTES
    || padding === 2 && (BASE64_ALPHABET.indexOf(image[image.length - 3]) & 15) !== 0
    || padding === 1 && (BASE64_ALPHABET.indexOf(image[image.length - 2]) & 3) !== 0) throw new Error(INVALID_PHOTO);
  return image;
}

function readResult(response: unknown): BodyScanFrontPhotoResult {
  if (!record(response) || response.status !== 'completed' || response.refused !== false || typeof response.text !== 'string') throw new BodyScanOpenAIError('photo-check-unavailable');
  const text = response.text.trim();
  if (!text || text.length > 1024) throw new BodyScanOpenAIError('photo-check-unavailable');
  let parsed: unknown;
  try {
    const json = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    parsed = JSON.parse(json);
  } catch { throw new BodyScanOpenAIError('photo-check-unavailable'); }
  if (!record(parsed) || Object.keys(parsed).length !== 1 || typeof parsed.issue !== 'string'
    || !Object.prototype.hasOwnProperty.call(MESSAGES, parsed.issue)) throw new BodyScanOpenAIError('photo-check-unavailable');
  const issue = parsed.issue as FrontPhotoIssue;
  // Model text never becomes an instruction shown or spoken by the app.
  return { clear: issue === 'none', message: MESSAGES[issue] };
}

/** Single-photo quality feedback only; no estimate, allowance usage or persistence.
 * The shared transport has no timeout/abort option. The caller bounds waiting
 * and invalidates isCurrent on timeout/cancellation so late replies are ignored.
 */
export async function checkBodyScanFrontPhoto({ imageBase64, isCurrent }: BodyScanFrontPhotoRequest): Promise<BodyScanFrontPhotoResult | null> {
  if (!await isCurrent()) return null;
  const image = preparedJpeg(imageBase64);
  if (!await isCurrent()) return null;
  let response: BodyScanOpenAIResponse;
  try {
    response = await invokeBodyScanOpenAI({ task: 'front-photo-check', images: [image] });
  } catch (failure) {
    if (!await isCurrent()) return null;
    if (failure instanceof BodyScanOpenAIError && failure.code !== 'invalid-response') throw failure;
    throw new BodyScanOpenAIError('photo-check-unavailable');
  }
  if (!await isCurrent()) return null;
  return readResult(response);
}
