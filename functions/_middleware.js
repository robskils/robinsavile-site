// Keeps the repo's housekeeping files (README, schema, mail service, config) off the public site.
const HIDDEN = /^\/(mailer\/|_build\/|\.wrangler\/|\.claude\/|\.git|README\.md$|CLAUDE\.md$|schema\.sql$|wrangler\.toml$)/;

export async function onRequest({ request, next }) {
  if (HIDDEN.test(new URL(request.url).pathname)) return new Response('Not found', { status: 404 });
  return next();
}
