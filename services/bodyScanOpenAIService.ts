import { supabase } from './supabase';

export type BodyScanOpenAIProfile = { gender?: string; age?: number; weightKg?: number; heightCm?: number } | null;
export type BodyScanOpenAIRequest =
  | { task: 'front-photo-check'; images: string[] }
  | { task: 'estimate'; images: string[]; viewSet: 'four-poses' | 'front-and-turn'; guided: boolean; profile: BodyScanOpenAIProfile };

export interface BodyScanOpenAIResponse {
  text: string;
  status: 'completed' | 'incomplete';
  refused: boolean;
  model: string;
  promptVersion: string;
}

export type BodyScanOpenAIErrorCode = 'auth' | 'unavailable' | 'busy' | 'network' | 'request-invalid'
  | 'service' | 'invalid-response' | 'photo-check-unavailable';

const ERROR_MESSAGES: Readonly<Record<BodyScanOpenAIErrorCode, string>> = {
  auth: 'Your sign-in session needs attention. Please sign in again to continue the body scan.',
  unavailable: 'The body-scan service is unavailable right now. Please try again later.',
  busy: 'The body-scan service is busy. Please wait a moment, then try again.',
  network: 'We could not connect to the body-scan service. Check your connection, then try again.',
  'request-invalid': 'We could not process this scan request. Please try again, or retake the photo.',
  service: 'The body-scan service could not finish. Please try again.',
  'invalid-response': 'The body-scan service returned an incomplete result. Please try again.',
  'photo-check-unavailable': 'We could not complete the front-photo check. Please retry the check or retake the photo.',
};

/** Only fixed app-owned copy is exposed; provider bodies/messages stay private. */
export class BodyScanOpenAIError extends Error {
  readonly code: BodyScanOpenAIErrorCode;

  constructor(code: BodyScanOpenAIErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = 'BodyScanOpenAIError';
    this.code = code;
  }
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const metadata = (value: unknown): value is string => typeof value === 'string' && value.length <= 120
  && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value.trim());

function transportError(failure: unknown): BodyScanOpenAIError {
  if (failure instanceof BodyScanOpenAIError) return failure;
  // Supabase FunctionsHttpError/FunctionsRelayError carry the Response here.
  // Read status metadata only: never parse its body or display error.message.
  const context = object(failure) && object(failure.context) ? failure.context : null;
  const status = context?.status;
  if (typeof status === 'number' && Number.isInteger(status)) {
    if (status === 401 || status === 403) return new BodyScanOpenAIError('auth');
    if (status === 404 || status === 503) return new BodyScanOpenAIError('unavailable');
    if (status === 429) return new BodyScanOpenAIError('busy');
    if (status === 400 || status === 413) return new BodyScanOpenAIError('request-invalid');
    if (status >= 400 && status <= 599) return new BodyScanOpenAIError('service');
  }
  if (object(failure) && (failure.name === 'FunctionsFetchError' || failure.name === 'TypeError')) {
    return new BodyScanOpenAIError('network');
  }
  return new BodyScanOpenAIError('service');
}

/** Authenticated transport only. Prompts, model selection and retries belong to the server. */
export async function invokeBodyScanOpenAI(request: BodyScanOpenAIRequest): Promise<BodyScanOpenAIResponse> {
  // Explicit fields prevent accidental client prompt/model/token overrides.
  let body: BodyScanOpenAIRequest;
  if (request.task === 'front-photo-check') body = { task: request.task, images: request.images };
  else if (request.task === 'estimate') body = {
    task: request.task, images: request.images, viewSet: request.viewSet, guided: request.guided,
    profile: request.profile ? {
      gender: request.profile.gender, age: request.profile.age,
      weightKg: request.profile.weightKg, heightCm: request.profile.heightCm,
    } : null,
  };
  else throw new BodyScanOpenAIError('request-invalid');
  let data: unknown;
  try {
    const response = await supabase.functions.invoke('body-scan-openai', { body });
    if (response.error) throw transportError(response.error);
    data = response.data;
  } catch (failure) { throw transportError(failure); }
  if (!object(data) || typeof data.text !== 'string' || data.text.length > 24000
    || data.status !== 'completed' && data.status !== 'incomplete' || typeof data.refused !== 'boolean'
    || !metadata(data.model) || !metadata(data.promptVersion)) throw new BodyScanOpenAIError('invalid-response');
  return { text: data.text.trim(), status: data.status, refused: data.refused,
    model: data.model.trim(), promptVersion: data.promptVersion.trim() };
}
