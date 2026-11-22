type StorageCache = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type NoticeIdentity = {id: string; read?: boolean};
const SEEN_IDS = 'pinevela_seen_toast_ids_v2';
const READ_IDS = 'pinevela_read_notification_ids';
function browserStorage(): StorageCache | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

/** UI preferences only. Notification text can contain room keys and must never
 * become a persistent deduplication key. Account separation remains explicit. */
export class NotificationDeduplicatorService {
  private static instance: NotificationDeduplicatorService;
  private seenKeys = new Set<string>();
  private readNotificationIds = new Set<string>();

  constructor(private storage: StorageCache | undefined = browserStorage()) {
    try { this.storage?.removeItem('pinevela_seen_toast_keys'); } catch { /* Remove the retired text cache when storage is accessible. */ }
    this.load(SEEN_IDS, this.seenKeys, 500);
    this.load(READ_IDS, this.readNotificationIds, 1000);
  }

  private load(name: string, target: Set<string>, limit: number) {
    try {
      const entries = JSON.parse(this.storage?.getItem(name) || '[]');
      if (!Array.isArray(entries)) return;
      for (const key of entries.slice(-limit)) {
        if (typeof key !== 'string' || key.length > 512) continue;
        try {
          const tuple = JSON.parse(key);
          if (Array.isArray(tuple) && tuple.length === 2 && tuple.every(value => typeof value === 'string' && value.length > 0 && value.length <= 256)) target.add(JSON.stringify(tuple));
        } catch { /* Retired unscoped entries do not affect current accounts. */ }
      }
    } catch { /* A broken UI cache never changes authorization or blocks the inbox. */ }
  }

  private save() {
    try {
      this.storage?.setItem(SEEN_IDS, JSON.stringify([...this.seenKeys].slice(-500)));
      this.storage?.setItem(READ_IDS, JSON.stringify([...this.readNotificationIds].slice(-1000)));
    } catch { /* UI cache persistence is optional. */ }
  }

  static getInstance() {
    return this.instance ||= new NotificationDeduplicatorService();
  }

  isNotificationRead(id: string, accountKey: string) {
    return Boolean(id && this.readNotificationIds.has(JSON.stringify([accountKey, id])));
  }

  markNotificationRead(id: string, accountKey: string) {
    this.markNotificationsRead([id], accountKey);
  }

  markNotificationsRead(ids: Iterable<string>, accountKey: string) {
    let changed = false;
    for (const id of ids) {
      if (!id) continue;
      const key = JSON.stringify([accountKey, id]);
      if (!this.readNotificationIds.has(key)) { this.readNotificationIds.add(key); changed = true; }
    }
    if (changed) this.save();
  }

  shouldFireNotification(notice: NoticeIdentity, isPrimaryAccount: boolean, accountKey: string) {
    if (!notice?.id || !isPrimaryAccount || notice.read || this.isNotificationRead(notice.id, accountKey)) return false;
    const key = JSON.stringify([accountKey, notice.id]);
    if (this.seenKeys.has(key)) return false;
    this.seenKeys.add(key);this.save();return true;
  }

  resetSeen() { /* Keep seen/read preferences across sessions. */ }
}
