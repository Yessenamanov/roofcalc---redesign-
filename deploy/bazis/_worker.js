/**
 * RoofCalc BAZIS: protect every Pages asset with one HTTP Basic password.
 * Deploy as `_worker.js` in the ROOT of the Cloudflare Pages output directory.
 * Set `BAZIS_PASSWORD` as a Cloudflare Pages encrypted Secret, not in source code.
 * Fails closed if the secret is missing. Never deploy this to commercial RoofCalc.
 */
export default {
  async fetch(request, env) {
    if (!env.BAZIS_PASSWORD || !env.ASSETS?.fetch) {
      return new Response('Доступ временно не настроен.', {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    let valid = false;
    const auth = request.headers.get('Authorization') || '';
    if (auth.slice(0, 6).toLowerCase() === 'basic ') {
      try {
        const credentials = atob(auth.slice(6).trim());
        const separator = credentials.indexOf(':');
        valid = separator !== -1 &&
          credentials.slice(0, separator) === 'bazis' &&
          credentials.slice(separator + 1) === env.BAZIS_PASSWORD;
      } catch {
        // Malformed credentials must be treated as unauthenticated.
      }
    }
    if (!valid) {
      return new Response('Для RoofCalc BAZIS требуется пароль.', {
        status: 401,
        headers: {
          'WWW-Authenticate': 'Basic realm="RoofCalc BAZIS", charset="UTF-8"',
          'Cache-Control': 'no-store',
        },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
