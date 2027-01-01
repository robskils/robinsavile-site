// POST /api/contact - messages from the contact form at /contact/.
//
// Everything stays on Cloudflare:
//   - every message is saved in D1 first (binding DB, see schema.sql), so nothing is lost
//     even if email is down
//   - then the studio is emailed by the robinsavile-mailer Worker (service binding MAILER,
//     see mailer/), since Pages Functions cannot use send_email
// Accepts JSON (the page's script) or an ordinary form post (no JavaScript); the form post is
// sent on to /thank-you/.
import { isBot } from '../_form-check.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const TOPICS = {
  original: 'Original painting',
  commission: 'Commission',
  print: 'Print enquiry',
  exhibition: 'Exhibition or gallery',
  workshop: 'Workshop or studio day',
  other: 'Other',
};

export async function onRequestPost({ request, env }) {
  const isJson = (request.headers.get('Content-Type') || '').includes('application/json');
  let d;
  try { d = isJson ? await request.json() : Object.fromEntries(await request.formData()); }
  catch { return json({ error: 'bad_request' }, 400); }
  const done = () => (isJson ? json({ ok: true }) : Response.redirect(new URL('/thank-you/', request.url).toString(), 303));
  if (d.website) return done(); // honeypot
  if (await isBot(request, env, d)) return isJson ? json({ error: 'check' }, 403) : Response.redirect(new URL('/contact/?error=1', request.url).toString(), 303);

  const r = {
    name: clip(d.name, 120),
    email: clip(d.email, 254).toLowerCase(),
    topic: TOPICS[d.subject] ? d.subject : '',
    message: clip(d.message, 5000),
  };
  if (!r.name || !isEmail(r.email) || !r.message) {
    return isJson ? json({ error: 'missing_fields' }, 400)
      : Response.redirect(new URL('/contact/?error=1', request.url).toString(), 303);
  }

  let id = null;
  if (env.DB) {
    const row = await env.DB.prepare(
      'INSERT INTO messages (name, email, topic, message) VALUES (?1, ?2, ?3, ?4) RETURNING id'
    ).bind(r.name, r.email, r.topic || null, r.message).first();
    id = row?.id ?? null;
  }

  if (env.MAILER) {
    const subject = `Website message from ${r.name}${r.topic ? `: ${TOPICS[r.topic]}` : ''}`;
    try {
      const res = await env.MAILER.fetch('https://mailer/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, html: html(r), text: text(r), replyTo: { email: r.email, name: r.name } }),
      });
      if (res.ok && id && env.DB) await env.DB.prepare('UPDATE messages SET emailed = 1 WHERE id = ?1').bind(id).run();
    } catch { /* saved in D1 regardless */ }
  }
  return done();
}

function text(r) {
  return [`Message from ${r.name} <${r.email}>`, '', ...(r.topic ? [`About: ${TOPICS[r.topic]}`, ''] : []), r.message, '',
    'Reply to this email to write straight back.'].join('\n');
}

function html(r) {
  const ink = '#1c1a17', mute = '#5b5850', rule = '#d9d4cb';
  const td = `padding:10px 0;border-top:1px solid ${rule}`;
  return `<div style="background:#f7f5f1;padding:32px 16px">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-top:1px solid ${ink};padding:32px">
    <p style="margin:0 0 6px;font:16px/1.4 Helvetica,Arial,sans-serif;color:${mute}">New message, robinsavile.com</p>
    <h1 style="margin:0 0 22px;font:400 30px/1.2 Georgia,serif;color:${ink}">${esc(r.name)}</h1>
    <table role="presentation" style="width:100%;border-collapse:collapse;font:16px/1.5 Georgia,serif;color:${ink}">
      <tr><td style="${td};font-family:Helvetica,Arial,sans-serif;color:${mute};width:120px">Email</td><td style="${td}"><a href="mailto:${esc(r.email)}" style="color:${ink}">${esc(r.email)}</a></td></tr>
      ${r.topic ? `<tr><td style="${td};font-family:Helvetica,Arial,sans-serif;color:${mute}">About</td><td style="${td}">${esc(TOPICS[r.topic])}</td></tr>` : ''}
    </table>
    <p style="margin:24px 0 0;padding:18px 0;border-top:1px solid ${ink};white-space:pre-wrap;font:17px/1.7 Georgia,serif;color:${ink}">${esc(r.message)}</p>
    <p style="margin:20px 0 0;font:15px/1.6 Helvetica,Arial,sans-serif;color:${mute}">Reply to this email to write straight back to ${esc(r.name)}.</p>
  </div>
</div>`;
}
