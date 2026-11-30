import type { CompanionCard } from '../companionModel.js';

const titleLink = '/user/dashboard?tab=notifications';

/** Route simple requests about the current inbox directly, leaving settings,
 * other people's accounts, and multi-part questions to the usual scope rules. */
export function isCompanionNotificationQuestion(text: string): boolean {
  const question = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[?!.]+$/, '').trim();
  const inbox = /^(?:(?:my|the|any|new|unread|recent|latest|pinevela)\s+)*(?:notifications?|alerts?)(?:\s+(?:for me|today|right now|please))*$/;
  if (inbox.test(question)) return true;
  const lookup = /^(?:please\s+)?(?:(?:(?:can|could|would) you\s+)?(?:show(?: me)?|check|list|summari[sz]e|read|tell me about)|what(?:['’]?s| is| are)(?: (?:new )?(?:on|in|under|with))?|is there(?: anything(?: new)? (?:on|in|with))?|are there|do i have|have i got)\s+/;
  return lookup.test(question) && inbox.test(question.replace(lookup, ''));
}

export function companionNotificationResult(rows: readonly { title: string; created_at: string | Date; total: number }[]) {
  const count = rows[0]?.total ?? 0;
  const cards: CompanionCard[] = rows.map(row => ({
    kind: 'notification', title: row.title,
    detail: 'Unread · ' + new Date(row.created_at).toLocaleDateString('en-GB'), href: titleLink,
  }));
  const answer = count === 0 ? 'You have no unread notifications right now.'
    : `You have ${count} unread ${count === 1 ? 'notification' : 'notifications'}.${count > cards.length ? ` Here are the latest ${cards.length}.` : ''}`;
  return { answer, cards, summary: { unreadCount: count, shownInPrivateCards: cards.length, markedRead: false } };
}
