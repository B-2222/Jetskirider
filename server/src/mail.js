// The password reset email, through Resend (secret: RESEND_KEY).
export async function sendReset(env, to, link) {
  // (local testing: no key, so the link goes to the log instead)
  if (!env.RESEND_KEY) return console.log(env.DEV ? 'RESET LINK ' + link : 'reset email: no RESEND_KEY yet');
  const text = `Somebody (hopefully you) asked for a new password for the Jetski Rider account with this email.

Set a new password here:
${link}

The link works once, for 1 hour. If you did not ask for this, ignore this email: your password stays the same.

Jetski Rider`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#eef4f7;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#12303d">
<div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<h1 style="margin:0 0 12px;font-size:22px">Set a new password</h1>
<p style="margin:0 0 20px;line-height:1.5">Somebody (hopefully you) asked for a new password for the Jetski Rider account with this email.</p>
<p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;background:#ffc531;color:#04121a;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:9px">Set a new password</a></p>
<p style="margin:0 0 12px;line-height:1.5;color:#4a6572;font-size:14px">The link works once, for 1 hour. If you did not ask for this, ignore this email: your password stays the same.</p>
<p style="margin:0;color:#4a6572;font-size:14px">Jetski Rider</p></div></body></html>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.RESEND_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: 'Set a new Jetski Rider password', text, html }),
  });
  if (!r.ok) throw new Error('Resend said ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
