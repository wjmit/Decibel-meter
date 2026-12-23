// Keeps a copy of the app on the device, so it opens without internet. Online, the newest version always comes first.
const APP = 'spectrum-app', FONTS = 'spectrum-fonts', WAIT = 3000, HOME = new URL('./', self.location).href, EXTRAS = ['manifest.json', 'icon-192.png', 'icon-512.png'].map((f) => HOME + f);
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(APP), r = await fetch(HOME, { cache: 'reload' }); if (!r.ok) throw new Error('no app'); await c.put(HOME, r);
  await Promise.allSettled(EXTRAS.map((u) => c.add(u))); await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The page asks for this once it is up. Fonts are a nicety: without them the app uses the device's own.
self.addEventListener('message', (e) => { if (e.data && e.data.fonts) e.waitUntil(saveFonts(String(e.data.fonts)).catch(() => {})); });
async function saveFonts(url) {
  if (!FONT_HOSTS.includes(new URL(url).hostname)) return; const c = await caches.open(FONTS); if (await c.match(url)) return;
  const r = await fetch(url); if (!r.ok) return; const css = await r.clone().text(), files = [...new Set([...css.matchAll(/\/\* latin \*\/[^}]*?url\((https:[^)]+)\)/g)].map((m) => m[1]))];
  await Promise.all(files.map(async (u) => { if (!(await c.match(u))) await c.add(u); })); await c.put(url, r);
}

self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return;
  if (q.mode === 'navigate' && (u.origin + u.pathname === HOME || u.origin + u.pathname === HOME + 'index.html')) return e.respondWith(openApp(e));
  if (EXTRAS.includes(u.origin + u.pathname)) return e.respondWith(fetch(q).then((r) => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(APP).then((c) => c.put(u.origin + u.pathname, k))); } return r; }).catch(async () => (await caches.match(u.origin + u.pathname)) || Response.error()));
  if (FONT_HOSTS.includes(u.hostname)) e.respondWith(font(q));
});
async function openApp(e) {        // newest version, unless the internet takes longer than 3 s
  const c = await caches.open(APP), saved = await c.match(HOME); let late = false;
  const net = fetch(e.request).then(async (r) => {
    if (!r.ok) return null; const copy = r.clone(); if (!late) { e.waitUntil(c.put(HOME, copy)); return r; }
    const text = await copy.text(), was = saved ? await saved.clone().text() : ''; await c.put(HOME, new Response(text, { headers: r.headers }));
    if (text !== was) for (const w of await self.clients.matchAll({ type: 'window' })) w.postMessage({ update: true }); return r;
  }).catch(() => null);
  e.waitUntil(net); if (!saved) return (await net) || Response.error();
  const r = await Promise.race([net, new Promise((ok) => setTimeout(ok, WAIT, null))]); if (r) return r; late = true; return saved.clone();
}
async function font(q) {
  const c = await caches.open(FONTS), hit = await c.match(q.url); if (hit) return hit;
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), WAIT);
  try { const r = await fetch(q, { signal: stop.signal }); if (r.ok) c.put(q.url, r.clone()).catch(() => {}); return r; } catch (x) { return Response.error(); } finally { clearTimeout(t); }
}
