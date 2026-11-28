import type { PoolClient } from 'pg';
import type { PendingAccountReview } from '../accountReviewLabels.js';
import type { SupabaseDatabase } from './db.js';
import { PINEVELA_EMAIL_LOGO } from './emailBranding.js';
import { sendPineVelaEmail, supportMailConfiguration } from './supportEmail.js';

type Recipient = { email: string; kinds: string[] };
type Decision = { reference: string; action: PendingAccountReview; reason: string; banUntil?: Date };
type Delivery = {
  id: string; reference: string; action: PendingAccountReview; reason: string;
  recipient_email: string; kinds: string[]; ban_until: Date | null; attempts: number;
};

export async function verifiedAccountActionRecipients(c: PoolClient, contextIds: string[]) {
  const { rows } = await c.query<Recipient>(`
    select lower(btrim(u.email)) as email,array_agg(distinct x.kind order by x.kind) as kinds
    from public.account_contexts x join auth.users u on u.id=x.auth_user_id
    where x.id=any($1::uuid[]) and u.email_confirmed_at is not null and not u.is_anonymous
      and length(btrim(u.email))<=254 and u.email ~ '^[^[:space:]@<>,;]+@[^[:space:]@<>,;]+[.][^[:space:]@<>,;]+$'
    group by 1`, [contextIds]);
  return rows;
}

export async function queueAccountActionEmail(c: PoolClient, decision: Decision, recipients: Recipient[]) {
  if (!recipients.length) return;
  await c.query(`insert into private.account_action_email_outbox(reference,recipient_email,kinds,action,reason,ban_until)
    select $1,r.email,r.kinds,$2,$3,$4 from jsonb_to_recordset($5::jsonb) as r(email text,kinds text[])
    on conflict(reference,recipient_email) do nothing`,
  [decision.reference, decision.action, decision.reason, decision.banUntil ?? null, JSON.stringify(recipients)]);
}

const kindLabels: Record<string, string> = { primary:'user', resident:'resident', manager:'manager', seller:'seller', staff:'staff', officer:'verification officer', admin:'administrator' };
const actionDescriptions: Record<PendingAccountReview, string> = {
  delete: 'Account deleted', ban: 'Account banned', restrict: 'Account features restricted', restore: 'Account access restored',
  'close-manager': 'Manager account closed', 'block-email': 'New account registrations blocked', 'allow-email': 'New account registrations restored',
};
const support = 'pinevela@pinevela.app';
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, value => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[value]!);

function composeMessage(job: Delivery) {
  const heading = actionDescriptions[job.action];
  const types = job.kinds.map(kind => kindLabels[kind] ?? 'user').join(', ');
  const expiry = job.ban_until ? `Ban ends ${job.ban_until.toISOString().slice(0, 16).replace('T',' ')} UTC.` : '';
  const guidance = job.action === 'delete' ? 'You can use this email to create a fresh account if it is eligible for registration.'
    : job.action === 'block-email' ? 'This email is blocked from creating new PineVela accounts until the block is lifted.' : '';
  const appeal = `If you think this decision was a mistake, contact PineVela customer service at ${support} and share the case reference.`;
  const paragraphs = [`Account type: ${types}`, `Reason: ${job.reason}`, expiry, guidance, `Case reference: ${job.reference}`, appeal].filter(Boolean);
  return {
    subject: `PineVela · ${heading}`,
    text: [heading,...paragraphs].join('\n\n'),
    html: `<div style="background:#f0f5fa;padding:20px;font:16px/1.5 Arial,sans-serif;color:#001d3d"><div style="max-width:560px;margin:auto;background:#fff;border:1px solid #d5e1ef;border-top:5px solid #ffd60a;border-radius:14px;padding:24px">
      <img src="${PINEVELA_EMAIL_LOGO}" alt="PineVela" width="48" height="48" style="display:block">
      <h1 style="font-size:24px">${escapeHtml(heading)}</h1>
      ${paragraphs.slice(0,-1).map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('')}
      <p>If you think this decision was a mistake, <a href="mailto:${support}">contact PineVela customer service</a> and share the case reference.</p>
    </div></div>`,
  };
}

export async function deliverAccountActionEmails(db: SupabaseDatabase, limit = 3) {
  // Limit how long a deleted account's address can remain in delivery storage.
  await db.statement('delete from private.account_action_email_outbox where expires_at<=clock_timestamp()');
  const config = supportMailConfiguration();
  if (!config) return { configured: false, sent: 0 };
  let sent = 0;
  for (let index = 0; index < limit; index++) {
    const { rows: [job] } = await db.statement<Delivery>(`
      update private.account_action_email_outbox set attempts=attempts+1,available_at=clock_timestamp()+interval '2 minutes'
      where id=(select id from private.account_action_email_outbox where attempts<6 and available_at<=clock_timestamp()
        and expires_at>clock_timestamp()+interval '20 seconds' order by available_at,id limit 1 for update skip locked)
      returning *`);
    if (!job) break;
    try {
      await sendPineVelaEmail(config, { fromName: 'PineVela', to: job.recipient_email, ...composeMessage(job), idempotencyKey: `account-action/${job.id}` });
    } catch {
      await db.statement(`update private.account_action_email_outbox
        set available_at=clock_timestamp()+make_interval(secs=>60*power(2,attempts)::int)
        where id=$1 and attempts=$2`, [job.id,job.attempts]);
      continue;
    }
    await db.statement('delete from private.account_action_email_outbox where id=$1 and attempts=$2', [job.id,job.attempts]);
    sent++;
  }
  return { configured: true, sent };
}

export function startAccountActionEmailWorker(db: SupabaseDatabase) {
  let sending: Promise<unknown> | undefined;
  const flush = () => {
    if (!sending) sending = deliverAccountActionEmails(db)
      .catch(() => console.error('[Account decision email] Delivery will retry.'))
      .finally(() => { sending = undefined; });
  };
  const timer = setInterval(flush, 30_000);
  timer.unref();
  return async () => { clearInterval(timer); await sending; };
}
