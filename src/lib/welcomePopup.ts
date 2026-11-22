import { Capacitor, registerPlugin } from '@capacitor/core';

interface WelcomePreferences {
  getWelcomeSeen(options: { accountId: string }): Promise<{ seen: boolean }>;
  setWelcomeSeen(options: { accountId: string }): Promise<void>;
}
const preferences = registerPlugin<WelcomePreferences>('PineVelaAppearance');
const shownInDocument = new Set<string>();
const localKey = (accountId: string) => `pinevela_welcome_shown_${accountId}`;

function localSeen(accountId: string): boolean {
  try { return localStorage.getItem(localKey(accountId)) === 'true'; }
  catch { return false; }
}

/** The callback belongs to one mounted account. Cleanup prevents late native
 * replies from opening or marking a welcome for a different signed-in account.
 * This presentation preference is never an authentication/authorization signal. */
export function watchWelcomePopup(accountId: string, show: (visible: boolean) => void): () => void {
  let active = true;
  const ios = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  const cached = shownInDocument.has(accountId) || localSeen(accountId);
  const remember = () => {
    shownInDocument.add(accountId);
    try { localStorage.setItem(localKey(accountId), 'true'); } catch { /* Nonessential UI state. */ }
    if (ios) void preferences.setWelcomeSeen({ accountId }).catch(() => {});
  };
  const resolve = (seen: boolean) => {
    if (!active) return;
    show(!seen);
    if (!seen) remember();
  };
  if (cached) {
    // Migrate an existing WebView flag without reopening the welcome card.
    if (ios) void preferences.setWelcomeSeen({ accountId }).catch(() => {});
    show(false);
  } else if (ios) {
    void preferences.getWelcomeSeen({ accountId }).then(result => resolve(result.seen === true), () => resolve(false));
  } else {
    resolve(false);
  }
  return () => { active = false; };
}
