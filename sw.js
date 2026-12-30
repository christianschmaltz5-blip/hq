// HQ service worker: instant repeat loads. Pages, CSS and small scripts = network first (so edits show up); big data files and CDN libs = cached copy now, refreshed in the background.
const CACHE = 'hq-v6';
const CDN = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const SHELL = ['phx-land-leads.html', 'index.html', 'assets/css/shell.css', 'assets/js/shell.js', 'phx-land-leads/slim.js', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const ok = r => r && (r.ok || r.type === 'opaque');
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const sameOrigin = url.origin === location.origin;
  if (!sameOrigin && !CDN.includes(url.hostname)) return;      // map tiles, county GIS, USGS: always live
  if (sameOrigin && /contacts|\.enc\.json|\.bak|sw\.js$/.test(url.pathname)) return;
  const heavy = !sameOrigin || /\/data\.js$|\/(site|slope)\//.test(url.pathname);   // big data and libraries: cached copy first (the land-leads page asks for data.js?v=<stamp>, so new data is a new address)
  if (req.mode === 'navigate' || !heavy) {                                // pages: network first, cached copy if offline or slow
    e.respondWith(Promise.race([fetch(req, { cache: 'no-cache' }).then(r => { if (ok(r)) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; }),
      new Promise((_, rej) => setTimeout(rej, 4000))]).catch(() => caches.match(req).then(r => r || fetch(req))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async cache => {        // everything else: cached now, refreshed behind the scenes
    const hit = await cache.match(req);
    if (hit && sameOrigin && url.searchParams.get('v')) return hit;   // this exact version is already saved: no re-download
    const fresh = fetch(req, sameOrigin ? { cache: 'no-cache' } : undefined).then(r => { if (ok(r)) { cache.put(req, r.clone()); if (sameOrigin && url.searchParams.get('v')) cache.keys().then(ks => ks.forEach(k => { const u = new URL(k.url); if (u.pathname === url.pathname && u.search && u.search !== url.search) cache.delete(k); })); } return r; }).catch(() => hit);
    return hit || fresh;
  }));
});
