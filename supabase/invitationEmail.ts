import { createHash } from 'node:crypto';
import { PINEVELA_EMAIL_LOGO } from './emailBranding.js';
import { sendPineVelaEmail, supportMailConfiguration } from './supportEmail.js';

type InvitationRecipient = {
  invitationId: string;
  invitationToken: string;
  name: string;
  email: string;
};

type InvitationCopy = {
  kind: 'staff' | 'admin';
  subject: string;
  heading: string;
  intro: string;
  instructions: string;
  action: string;
};

const invitationOrigin = 'https://pinevela.app';
const mailHtml = (value: string) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]!);

export function isInvitationEmail(email: string) {
  return /^[^\s@<>,;\x00-\x1f\x7f]+@[^\s@<>,;\x00-\x1f\x7f]+\.[^\s@<>,;\x00-\x1f\x7f]+$/.test(email);
}

/** Send after the invitation commits so a mail failure leaves a usable link. */
async function sendInvitationEmail(invitation: InvitationRecipient, copy: InvitationCopy) {
  try {
    const config = supportMailConfiguration();
    if (!config || !isInvitationEmail(invitation.email)) return false;
    const { kind, subject, heading, intro, instructions, action } = copy;
    const link = `${invitationOrigin}/#/${kind}-invitation?token=${encodeURIComponent(invitation.invitationToken)}`;
    const expiry = 'This private link expires 24 hours after it was issued. If you weren’t expecting this invitation, you can ignore this email.';
    const help = 'For help, contact pinevela@pinevela.app.';
    const text = [`Hi ${invitation.name},`, intro, instructions, link, expiry, help].join('\n\n');
    const html = `<div style="background:#f0f5fa;padding:24px 12px;font-family:Arial,sans-serif;color:#173958;line-height:1.6">
      <div style="max-width:520px;margin:auto;background:#fff;border:1px solid #d5e1ef;border-top:5px solid #ffd60a;border-radius:16px;padding:24px">
        <img src="${PINEVELA_EMAIL_LOGO}" alt="PineVela" width="48" height="48" style="display:block">
        <h1 style="font-size:24px;line-height:1.25;color:#001d3d;margin:18px 0">${mailHtml(heading)}</h1>
        <p>Hi ${mailHtml(invitation.name)},</p>
        <p>${mailHtml(intro)}</p><p>${mailHtml(instructions)}</p>
        <p style="margin:24px 0"><a href="${mailHtml(link)}" style="display:inline-block;background:#003566;color:#fff;border-radius:9px;padding:12px 18px;font-weight:bold;text-decoration:none">${mailHtml(action)}</a></p>
        <p style="font-size:14px">${expiry}</p>
        <p style="font-size:14px">For help, contact <a href="mailto:pinevela@pinevela.app" style="color:#003566">pinevela@pinevela.app</a>.</p>
      </div>
    </div>`;
    const tokenDigest = createHash('sha256').update(invitation.invitationToken).digest('hex');
    await sendPineVelaEmail(config, { fromName: 'PineVela', to: invitation.email, subject, text, html,
      idempotencyKey: `${kind}-invite/${invitation.invitationId}/${tokenDigest}` });
    return true;
  } catch {
    return false;
  }
}

export function sendStaffInvitationEmail(invitation: InvitationRecipient & { residenceName: string }) {
  return sendInvitationEmail(invitation, {
    kind: 'staff',
    subject: 'Your PineVela staff invitation',
    heading: 'Join your residence staff on PineVela',
    intro: `Your residence manager has invited you to join the staff team at ${invitation.residenceName} on PineVela.`,
    instructions: 'Open your invitation to choose a password. Verify this email address to activate your staff account, then sign in to the staff dashboard.',
    action: 'Open staff invitation',
  });
}

export function sendAdministratorInvitationEmail(invitation: InvitationRecipient) {
  return sendInvitationEmail(invitation, {
    kind: 'admin',
    subject: 'Your PineVela administrator invitation',
    heading: 'You’re invited to become a PineVela administrator',
    intro: 'PineVela’s main administrator has invited you to join the administrator team.',
    instructions: 'Open the invitation and sign in with a verified PineVela primary account using this email address. You can create and verify an account from the invitation page. After accepting, sign in as an administrator and set up your separate approval and settings keys.',
    action: 'Open administrator invitation',
  });
}
