// Keep the native auth timer tied to foreground visibility. Calls are serialized
// so a slow start cannot complete after a background stop or provider cleanup.
function observeAuthRefresh(appState, auth, onError) {
  let pending = Promise.resolve();
  let disposed = false;
  const schedule = active => {
    pending = pending.then(() => active ? auth.startAutoRefresh() : auth.stopAutoRefresh())
      .catch(() => onError?.());
  };
  const listener = appState.addEventListener('change', state => {
    if (!disposed) schedule(state === 'active');
  });
  schedule(appState.currentState === 'active');
  return () => {
    if (disposed) return;
    disposed = true;
    listener.remove();
    schedule(false);
  };
}
module.exports = { observeAuthRefresh };
