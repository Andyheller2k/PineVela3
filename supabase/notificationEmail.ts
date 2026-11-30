import type { PoolClient } from 'pg';
import type { SupabaseDatabase } from './db.js';
import { PINEVELA_EMAIL_LOGO } from './emailBranding.js';
import { sendPineVelaEmail, supportMailConfiguration } from './supportEmail.js';

const sender = 'PineVela Team';
const origin = 'https://pinevela.app';
const maintenancePortals: Record<string, string> = {
  manager: '/manager/dashboard', resident: '/resident/dashboard', staff: '/staff/dashboard', admin: '/admin/dashboard',
};
type EmailJob = {
  id: string;
  attempts: number;
  email: string;
  kind: string;
  title: string;
  message: string;
  maintenance_summary: string | null;
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]!);

export async function queueNotificationEmail(client: PoolClient, notificationId: string, maintenanceSummary?: string) {
  await client.query(`insert into private.notification_email_jobs(notification_id, context_id, address_digest, maintenance_summary)
    select distinct on (c.address_digest) r.notification_id, r.context_id, c.address_digest, $2
    from public.notification_recipients r join private.notification_email_contacts c on c.context_id = r.context_id
    where r.notification_id = $1 order by c.address_digest, r.context_id
    on conflict (notification_id, address_digest) do nothing`,
  [notificationId, maintenanceSummary ?? null]);
}

function composeNotificationEmail(job: EmailJob) {
  const maintenance = job.maintenance_summary !== null;
  const title = maintenance ? 'Maintenance update' : job.title.replace(/\s+/g, ' ').trim();
  const message = job.maintenance_summary ?? job.message;
  const target = maintenance ? maintenancePortals[job.kind] ?? '/login' : '/login';
  const action = maintenance ? 'View maintenance details' : 'Open PineVela';
  const link = origin + '/#' + target;
  return {
    fromName: sender,
    to: job.email,
    subject: title,
    text: [title, message, `${action}: ${link}`, sender].join('\n\n'),
    html: `<div style="background:#f0f5fa;padding:24px 12px;font:16px/1.6 Arial,sans-serif;color:#173958">
      <div style="max-width:560px;margin:auto;padding:24px;background:#fff;border:1px solid #d5e1ef;border-top:5px solid #ffd60a;border-radius:16px">
        <img src="${PINEVELA_EMAIL_LOGO}" alt="PineVela" width="48" height="48" style="display:block">
        <p style="font-size:14px;margin:16px 0 4px">${sender}</p>
        <h1 style="font-size:24px;line-height:1.3;color:#001d3d;margin:0 0 16px">${escapeHtml(title)}</h1>
        <p style="overflow-wrap:anywhere">${escapeHtml(message).replace(/\r\n?|\n/g, '<br>')}</p>
        <p style="margin:24px 0 0"><a href="${link}" style="display:inline-block;background:#003566;color:#fff;border-radius:9px;padding:12px 18px;font-weight:bold;text-decoration:none">${action}</a></p>
      </div>
    </div>`,
    idempotencyKey: `account-notice/${job.id}`,
  };
}

export async function deliverNotificationEmails(db: SupabaseDatabase, limit = 3) {
  await db.statement('delete from private.notification_email_jobs where expires_at <= clock_timestamp()');
  const config = supportMailConfiguration();
  if (!config) return { configured: false, sent: 0 };
  let sent = 0;
  for (let index = 0; index < limit; index++) {
    // Recheck the selected portal, verified mailbox, and address at send time.
    // Claim in a committed statement before contacting the provider.
    const { rows: [job] } = await db.statement<EmailJob>(`
      with next_email as (
        select j.id, r.email, r.kind, coalesce(n.title, 'PineVela service restored') as title,
          coalesce(n.message, m.message) as message
        from private.notification_email_jobs j
        join private.notification_email_contacts r using (context_id, address_digest)
        left join public.notifications n on n.id = j.notification_id
        left join private.maintenance_recovery_notices m on m.id = j.recovery_notice_id
        where j.attempts < 6 and j.available_at <= clock_timestamp()
          and j.expires_at > clock_timestamp() + interval '20 seconds'
          and ((n.category = 'admin_message' and j.maintenance_summary is null)
            or (n.category = 'issue_report' and j.maintenance_summary is not null and r.kind <> 'admin')
            or (m.id = private.latest_maintenance_notice() and private.platform_available()))
        order by j.available_at, j.id
        limit 1 for update of j skip locked
      )
      update private.notification_email_jobs j
      set attempts = j.attempts + 1, available_at = clock_timestamp() + interval '2 minutes'
      from next_email e where j.id = e.id
      returning j.id, j.attempts, j.maintenance_summary, e.email, e.kind, e.title, e.message`);
    if (!job) break;
    try {
      await sendPineVelaEmail(config, composeNotificationEmail(job));
    } catch {
      await db.statement(`update private.notification_email_jobs
        set available_at = clock_timestamp() + make_interval(secs => 60 * power(2, attempts)::int)
        where id = $1 and attempts = $2`, [job.id, job.attempts]);
      continue;
    }
    await db.statement('delete from private.notification_email_jobs where id = $1 and attempts = $2', [job.id, job.attempts]);
    sent++;
  }
  return { configured: true, sent };
}

export function startNotificationEmailWorker(db: SupabaseDatabase) {
  let sending: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (!sending) sending = deliverNotificationEmails(db)
      .catch(() => console.error('[PineVela Team email] Delivery could not complete.'))
      .finally(() => { sending = undefined; });
  }, 10_000);
  timer.unref();
  return async () => { clearInterval(timer); await sending; };
}
