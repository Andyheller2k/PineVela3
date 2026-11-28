import { NATIVE_APP } from '../native/environment';
import { ROOM_ACTIVATION_PATH } from '../../publicContinuation';

/** Invitation links must reach PineVela, never the app's local asset origin. */
export function publicAppBase(): string {
  return NATIVE_APP ? 'https://pinevela.app/' : window.location.origin + window.location.pathname;
}

export function roomActivationUrl(): string {
  return `${publicAppBase()}#${ROOM_ACTIVATION_PATH}`;
}
