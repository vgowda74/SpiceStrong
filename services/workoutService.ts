import { supabase } from './supabase';
export interface WorkoutVideo { id: string; title: string; description: string; creator: string; thumbnail: string; seconds: number; views: number }
export async function findWorkoutVideos(query: string, pageToken?: string): Promise<{ videos: WorkoutVideo[]; nextPageToken?: string }> {
  const { data, error } = await supabase.functions.invoke('search-workouts', { body: { query, pageToken } });
  if (error || data?.error) throw new Error('Video search is unavailable right now. You can still search on YouTube.');
  if (!Array.isArray(data?.videos)) throw new Error('Could not load videos. Please try again.');
  return data;
}
