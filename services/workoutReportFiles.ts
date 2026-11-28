import { Directory, File, Paths } from 'expo-file-system';

// Sharing can still be reading a file when an account change starts. Serialize
// private export cleanup with generation and the native share sheet.
let fileOperations: Promise<unknown> = Promise.resolve();
export function withWorkoutReportFiles<T>(operation: () => Promise<T>): Promise<T> {
  const next = fileOperations.catch(() => {}).then(operation);
  fileOperations = next.catch(() => {});
  return next;
}
export function workoutReportDirectory() {
  const directory = new Directory(Paths.cache, 'completed-workout-pdfs');
  directory.create({ idempotent: true, intermediates: true });
  return directory;
}
export function pruneWorkoutReportFiles(directory: Directory) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const files = directory.list().filter((item): item is File => item instanceof File && item.name.endsWith('.pdf'))
    .sort((a, b) => (b.modificationTime ?? 0) - (a.modificationTime ?? 0));
  files.forEach((file, index) => {
    if (index >= 4 || (file.modificationTime ?? 0) < cutoff) {
      try { file.delete(); } catch { /* OS cache eviction may have removed it. */ }
    }
  });
}
export function clearWorkoutReportFiles(): Promise<void> {
  return withWorkoutReportFiles(async () => {
    const directory = new Directory(Paths.cache, 'completed-workout-pdfs');
    if (directory.exists) directory.delete();
  });
}
