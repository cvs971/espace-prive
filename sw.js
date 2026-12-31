const BASE = new URL('./', self.location).pathname, CACHE = 'files', OPEN = ['manifest.json', 'icon-180.png', 'icon-512.png', 'sw.js'];
let list = null;
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASE, ...OPEN.slice(0, 3).map((f) => BASE + f)]))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const key = () => new Promise((ok) => { const r = indexedDB.open('lock', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => ok(null); r.onsuccess = () => { const q = r.result.transaction('k').objectStore('k').get('key'); q.onsuccess = () => { r.result.close(); ok(q.result ?? null); }; q.onerror = () => { r.result.close(); ok(null); }; }; });
const plain = async (k, raw) => { const b = new Uint8Array(raw); return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, k, b.subarray(12)); };
const read = async (k, response) => JSON.parse(new TextDecoder().decode(await plain(k, await response.arrayBuffer())));
const blob = async (name) => { const c = await caches.open(CACHE), u = `${BASE}d/${name}`, hit = await c.match(u); if (hit) return hit; const r = await fetch(u); if (!r.ok) throw new Error('réseau'); await c.put(u, r.clone()); return r; };

async function refresh(k) {
  const c = await caches.open(CACHE), at = `${BASE}d/index.bin`, r = await fetch(at, { cache: 'no-store' });
  if (!r.ok) return;
  const fresh = await read(k, r.clone()), now = await c.match(at), old = now ? await read(k, now) : null;
  if (old?.v === fresh.v) return;
  for (const f of Object.values(fresh.files)) await blob(f.n);
  await c.put(BASE, await fetch(BASE, { cache: 'no-store' }));
  await c.put(at, r);
  const keep = new Set([...Object.values(fresh.files), ...Object.values(old?.files ?? {})].map((f) => f.n));
  for (const q of await c.keys()) { const n = new URL(q.url).pathname.split('/d/')[1]; if (n && n !== 'index.bin' && !keep.has(n)) await c.delete(q); }
}
async function answer(e, path) {
  const k = await key(), page = e.request.mode === 'navigate', c = await caches.open(CACHE);
  const shell = async () => (await fetch(BASE, { cache: 'no-store' }).catch(() => null)) ?? (await c.match(BASE)) ?? Response.error();
  if (!k) return page ? shell() : fetch(e.request);
  try {
    if (page || !list) { const r = await c.match(`${BASE}d/index.bin`); if (!r) return page ? shell() : fetch(e.request); list = await read(k, r); }
    const f = list.files[page ? 'index.html' : path];
    if (page) e.waitUntil(refresh(k).catch(() => {}));
    if (!f) return new Response('', { status: 404 });
    return new Response(await plain(k, await (await blob(f.n)).arrayBuffer()), { headers: { 'content-type': f.t, 'cache-control': 'no-store' } });
  } catch { return page ? shell() : Response.error(); }
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(BASE)) return;
  const path = decodeURIComponent(u.pathname.slice(BASE.length));
  if (path.startsWith('d/')) return;
  if (OPEN.includes(path)) { e.respondWith(caches.match(BASE + path).then((r) => r ?? fetch(e.request))); return; }
  e.respondWith(answer(e, path));
});
