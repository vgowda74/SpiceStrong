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

const UNAVAILABLE = 'The body-scan service could not complete this request. Please try again. Nothing has been saved.';
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const metadata = (value: unknown): value is string => typeof value === 'string' && value.length <= 120
  && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value.trim());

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
  else throw new Error(UNAVAILABLE);
  let data: unknown;
  try {
    const response = await supabase.functions.invoke('body-scan-openai', { body });
    if (response.error) throw new Error(UNAVAILABLE);
    data = response.data;
  } catch { throw new Error(UNAVAILABLE); }
  if (!object(data) || typeof data.text !== 'string' || data.text.length > 24000
    || data.status !== 'completed' && data.status !== 'incomplete' || typeof data.refused !== 'boolean'
    || !metadata(data.model) || !metadata(data.promptVersion)) throw new Error(UNAVAILABLE);
  return { text: data.text.trim(), status: data.status, refused: data.refused,
    model: data.model.trim(), promptVersion: data.promptVersion.trim() };
}
