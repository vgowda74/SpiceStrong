/** The native share hook reads the original URL; Router should not resolve dataUrl as a screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return path.includes('dataUrl=') && path.startsWith('spicestrong:') ? '/' : path;
}
