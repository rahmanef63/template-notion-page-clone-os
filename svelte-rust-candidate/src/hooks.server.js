import { origin } from './lib/server/api.js';
export async function handle({ event, resolve }) {
  const url = new URL(origin());
  if (event.request.headers.get('host') !== url.host)
    return new Response('Loopback only', { status: 403 });
  const response = await resolve(event);
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('x-frame-options', 'DENY');
  response.headers.set('referrer-policy', 'no-referrer');
  response.headers.set('cache-control', 'no-store');
  if (/^\/(api|setup|admin|dashboard)(\/|$)/.test(event.url.pathname) || response.status !== 200)
    response.headers.set('x-robots-tag', 'noindex, nofollow');
  return response;
}
