/** The native share hook reads the original URL; Router should not resolve dataUrl as a screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (path.includes('dataUrl=') && path.startsWith('spicestrong:')) return '/';
  // The root screen is protected for signed-in users, so a bare app launch
  // must enter the public auth router before it can resolve the right screen.
  if (path === '' || path === '/' || path === 'spicestrong://' || path === 'spicestrong:///') return '/auth';
  return path;
}
