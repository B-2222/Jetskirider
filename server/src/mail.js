// The emails, through Resend (secret: RESEND_KEY).
const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function send(env, to, subject, { title, why, button, link, small }) {
  // (local testing: no key, so the link goes to the log instead)
  if (!env.RESEND_KEY) return console.log(env.DEV ? 'EMAIL "' + title + '" to ' + to + ': ' + link : 'email: no RESEND_KEY yet');
  const text = `${why}

${button}:
${link}

${small}

Jetski Rider`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#eef4f7;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#12303d">
<div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<h1 style="margin:0 0 12px;font-size:22px">${title}</h1>
<p style="margin:0 0 20px;line-height:1.5">${safe(why)}</p>
<p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#ffc531;color:#04121a;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:9px">${button}</a></p>
<p style="margin:0 0 12px;line-height:1.5;color:#4a6572;font-size:14px">${safe(small)}</p>
<p style="margin:0;color:#4a6572;font-size:14px">Jetski Rider</p></div></body></html>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.RESEND_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html }),
  });
  if (!r.ok) throw new Error('Resend said ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

// backupOf: this is the backup address of that account, else ''
export const sendReset = (env, to, link, backupOf) =>
  send(env, to, 'Set a new Jetski Rider password', {
    title: 'Set a new password',
    why: backupOf ? 'Somebody (hopefully you) asked for a new password for the Jetski Rider account ' + backupOf + '. This is its backup email.' : 'Somebody (hopefully you) asked for a new password for the Jetski Rider account with this email.',
    button: 'Set a new password',
    link,
    small: 'The link works once, for 1 hour. If you did not ask for this, ignore this email: your password stays the same.',
  });

export const sendBackup = (env, to, link, account) =>
  send(env, to, 'Confirm your Jetski Rider backup email', {
    title: 'Is this your backup email?',
    why: 'The Jetski Rider account ' + account + ' wants to use this address as its backup email. If they forget their password, the link to set a new one comes here too. We use it for nothing else.',
    button: 'Yes, use this email',
    link,
    small: 'The link works for 3 days. If this was not you, ignore this email and nothing happens.',
  });
