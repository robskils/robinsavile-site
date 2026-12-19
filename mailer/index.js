// robinsavile-mailer - sends robinsavile.com contact form email via Cloudflare Email Service.
// Reachable only through the service binding from the robinsavile Pages project (no public URL).
//
//   POST /notify { subject, html, text, replyTo }  -> NOTIFY_TO

export default {
  async fetch(request, env) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/notify') return new Response('Not found', { status: 404 });
    const m = await request.json();
    try {
      const res = await env.EMAIL.send({
        to: env.NOTIFY_TO,
        from: { email: env.FROM_EMAIL, name: 'Robin Savile website' },
        replyTo: m.replyTo,
        subject: m.subject,
        html: m.html,
        text: m.text,
      });
      return Response.json({ ok: true, id: res.messageId });
    } catch (err) {
      return Response.json({ ok: false, error: err.code || err.message }, { status: 502 });
    }
  },
};
