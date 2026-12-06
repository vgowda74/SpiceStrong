export function observeAuthRefresh(
  appState: { currentState: string | null; addEventListener(event: 'change', callback: (state: string) => void): { remove(): void } },
  auth: { startAutoRefresh(): Promise<void>; stopAutoRefresh(): Promise<void> },
  onError?: () => void,
): () => void;
