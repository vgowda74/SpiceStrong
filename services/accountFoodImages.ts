import { File } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { supabase, SUPABASE_URL } from './supabase';

const bucket = 'account-food-images';
const marker = 'food-image:';
const signedPrefix = SUPABASE_URL + '/storage/v1/object/sign/' + bucket + '/';
const signed = new Map<string, { uri: string; until: number }>();
const signing = new Map<string, Promise<string | null>>();

async function foodImage(owner: string, uri: string, saving: boolean): Promise<string> {
  let path: string;
  if (uri.startsWith(marker)) path = uri.slice(marker.length);
  else if (uri.startsWith(signedPrefix)) path = decodeURIComponent(uri.slice(signedPrefix.length).split('?')[0]);
  else if (saving && /^(file|content):\/\//.test(uri)) {
    const file = new File(uri.split('?')[0]);
    const photoBuffer = await file.arrayBuffer();
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(photoBuffer));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const ext = file.extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
    path = owner + '/' + hash + '.' + ext;
    const { error } = await supabase.storage.from(bucket).upload(path, photoBuffer, {
      contentType: file.type || 'image/jpeg', upsert: false,
    });
    if (error && !/duplicate|already exists/i.test(error.message)) throw error;
  } else return uri;
  if (!path.startsWith(owner + '/')) throw new Error('This food photo belongs to another account.');
  if (saving) return marker + path;
  const hit = signed.get(path);
  if (hit && hit.until > Date.now()) return hit.uri;
  let pending = signing.get(path);
  if (!pending) {
    const request = (async () => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 86400);
      if (error || !data?.signedUrl) return null;
      if (signed.size >= 1000) signed.delete(signed.keys().next().value!);
      signed.set(path, { uri: data.signedUrl, until: Date.now() + 23 * 3600000 });
      return data.signedUrl;
    })();
    signing.set(path, request);
    const release = () => { if (signing.get(path) === request) signing.delete(path); };
    void request.then(release, release);
    pending = request;
  }
  return await pending ?? (uri.startsWith(marker) ? '' : uri);
}

// Only call this on food-photo fields. Free-form recipe text and body-scan images never enter this path.
export async function mealPhotos(owner: string, nutrition: Record<string, unknown>, saving: boolean) {
  const photoUris = Array.isArray(nutrition.photoUris) ? nutrition.photoUris.filter((v): v is string => typeof v === 'string') : [];
  const uris = [...new Set([typeof nutrition.photoUri === 'string' ? nutrition.photoUri : '', ...photoUris])];
  const resolved = new Map(await Promise.all(uris.map(async uri => [uri, await foodImage(owner, uri, saving)] as const)));
  return { ...nutrition, photoUri: resolved.get(String(nutrition.photoUri ?? '')) ?? '', photoUris: photoUris.map(uri => resolved.get(uri) || '').filter(Boolean) };
}

export async function recipePhotos<T extends { steps: { photoUri?: string }[] }>(owner: string, recipe: T, saving: boolean): Promise<T> {
  return { ...recipe, steps: await Promise.all(recipe.steps.map(async step =>
    step.photoUri ? { ...step, photoUri: await foodImage(owner, step.photoUri, saving) } : step)) };
}

type Images = import('./imageGenerationService').RecipeImageResults;
export async function recipeImageSet(owner: string, images: Images, saving: boolean): Promise<Images> {
  const convert = async (uri: string | null) => uri ? foodImage(owner, uri, saving) : null;
  const group = async (values: Record<string, string | null>) => Object.fromEntries(await Promise.all(
    Object.entries(values ?? {}).map(async ([key, uri]) => [key, await convert(uri)]),
  ));
  const [dishImage, stepImages, ingredientImages] = await Promise.all([
    convert(images.dishImage), group(images.stepImages), group(images.ingredientImages),
  ]);
  return { dishImage, stepImages, ingredientImages };
}
