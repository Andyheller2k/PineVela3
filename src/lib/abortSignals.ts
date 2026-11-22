/** AbortSignal.any is absent in Android WebView 111–115 and older Safari.
 * Keep cancellation/deadlines working across the supported clients without
 * modifying browser globals or leaving listeners on the other source signals. */
export function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const sources = [...new Set(signals)];
  const controller = new AbortController();
  const listeners = new Map<AbortSignal, () => void>();
  const abort = (source: AbortSignal) => {
    for (const [signal, listener] of listeners) signal.removeEventListener('abort', listener);
    listeners.clear();
    controller.abort(source.reason);
  };
  // Inspect every source before registering listeners; already-aborted requests
  // must fail immediately, with the first source's original abort reason.
  for (const signal of sources) if (signal.aborted) { abort(signal); return controller.signal; }
  for (const signal of sources) {
    const listener = () => abort(signal);
    listeners.set(signal, listener);
    signal.addEventListener('abort', listener, { once: true });
  }
  return controller.signal;
}

export function timeoutSignal(milliseconds: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(milliseconds);
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0 || milliseconds > 2_147_483_647)
    throw new RangeError('Invalid request timeout.');
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException('The request timed out.', 'TimeoutError')), milliseconds);
  return controller.signal;
}
