import {Capacitor} from '@capacitor/core';
import {NATIVE_APP} from '../native/environment';

export const ANDROID_SELLER_BILLING_MESSAGE = 'Seller plan purchases and store activation are not available in the Android app. Your existing plan and verified access stay in sync with your account.';
/** A storefront presentation policy, never an entitlement/authorization check. */
export function androidSellerAccountOnly(nativeApp = NATIVE_APP, platform = Capacitor.getPlatform()) {
  return nativeApp && platform === 'android';
}
