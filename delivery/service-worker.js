/* The builder replaces this single configuration token with a hashed allowlist. */
const BUILD = __ROOF_BUILD__;
const BASE = new URL('./', self.location.href);
const INDEX = new URL('index.html', BASE);
const PREFIX = 'roof-static-' + encodeURIComponent(BASE.pathname) + '-';
const CACHE = PREFIX + BUILD.version;
const MARKER = new URL('./.offline-complete', BASE).href;
const RESOURCES = new Map(BUILD.resources.map(r => [new URL(r.path, BASE).href, r]));

async function verifiedFetch(url, entry) {
  const response = await fetch(new Request(url, {cache:'no-store', credentials:'omit', redirect:'error'}));
  if (!response.ok || response.type === 'opaque') throw new Error('RESOURCE_UNAVAILABLE');
  const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!entry.types.includes(mime)) throw new Error('RESOURCE_MIME');
  const bytes = await response.clone().arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2,'0')).join('');
  if (hash !== entry.sha256) throw new Error('RESOURCE_VERSION');
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Sequential writes bound peak memory. A failed set never becomes ready.
      for (const [url, entry] of RESOURCES) await cache.put(url, await verifiedFetch(url, entry));
      await cache.put(MARKER, new Response(BUILD.version));
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
  })());
  // Never skipWaiting: every open calculation keeps its own application version.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = (await caches.keys()).filter(n => n.startsWith(PREFIX));
    // Keep the preceding working set for inspection/recovery; remove only older sets.
    const previous = names.filter(n => n !== CACHE).at(-1);
    for (const name of names) if (name !== CACHE && name !== previous) await caches.delete(name);
  })());
  // No clients.claim: do not take over a page loaded by another version or by network.
});

function resourceURL(request) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== BASE.origin) return null;
  if (request.mode === 'navigate' && (url.pathname === BASE.pathname || url.pathname === INDEX.pathname)) {
    url.search = '';
  }
  if (url.search) return null;
  if (url.href === BASE.href) return INDEX.href;
  return RESOURCES.has(url.href) ? url.href : null;
}

self.addEventListener('fetch', event => {
  const url = resourceURL(event.request);
  // Even at /, account, payment, API and unrelated paths are never intercepted.
  if (!url) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(url);
    if (cached) return cached;
    try {
      const response = await verifiedFetch(url, RESOURCES.get(url));
      await cache.put(url, response.clone());
      return response;
    } catch {
      // Refuse a resource from another version. Never silently mix releases.
      return new Response('Ресурс этой версии недоступен. Подключитесь к сети и закройте все окна калькулятора перед повторным запуском.', {
        status:503, headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}
      });
    }
  })());
});

let repair;
async function readiness(restore) {
  const cache = await caches.open(CACHE);
  let missing = [];
  for (const [url, entry] of RESOURCES) {
    if (await cache.match(url)) continue;
    if (restore) {
      try { await cache.put(url, await verifiedFetch(url, entry)); continue; } catch { /* Report missing below. */ }
    }
    missing.push(entry.path);
  }
  if (!missing.length) await cache.put(MARKER, new Response(BUILD.version));
  else await cache.delete(MARKER);
  return {version:BUILD.version, ready:missing.length === 0, missing:missing.length};
}
self.addEventListener('message', event => {
  if (event.data?.type !== 'ROOF_OFFLINE_STATUS' || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      if (!repair) repair = readiness(event.data.restore === true).finally(() => { repair = null; });
      event.ports[0].postMessage(await repair);
    } catch { event.ports[0].postMessage({version:BUILD.version, ready:false, missing:null}); }
  })());
});
