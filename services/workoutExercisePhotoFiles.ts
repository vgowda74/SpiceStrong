import { Directory, File, Paths } from 'expo-file-system';

const directory = () => new Directory(Paths.document, 'workout-exercise-photos');

/** Keep machine photos in app documents so picker cache cleanup won't remove them. */
export function keepWorkoutExercisePhoto(uri: string) {
  const folder = directory();
  folder.create({ idempotent: true, intermediates: true });
  const source = new File(uri);
  const extension = source.extension || '.jpg';
  const target = new File(folder, `${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`);
  source.copy(target);
  return target.uri;
}
