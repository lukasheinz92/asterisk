// Asterisk service worker - keeps the app usable without a connection.
//
// - Page, code, styles, config: network first (so updates show up at once),
//   falling back to the stored copy when the server can't be reached or
//   doesn't answer within a few seconds.
// - Icons: from the stored copy first (they rarely change).
// - Bookmark data (/api/bookmarks) is not handled here: the page keeps its
//   own copy and syncs it (app/utils/FileStorageManager.js).
const CACHE = 'asterisk-v1';
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) {
            if (key !== CACHE) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});

// The page asks us to store everything its instance needs to start offline.
self.addEventListener('message', event => {
    if (event.data?.type === 'precache') {
        event.waitUntil(precache(event.data.basePath || ''));
    }
});

async function precache(basePath) {
    const cache = await caches.open(CACHE);
    try {
        const assets = await (await fetch('/api/assets', { cache: 'no-store' })).json();
        const icons = await (await fetch(`${basePath}/api/icons`, { cache: 'no-store' })).json();

        const fresh = ['/', `${basePath}/`, `${basePath}/api/config`, `${basePath}/api/icons`,
            ...assets.map(asset => `${basePath}/${asset}`)];
        const iconUrls = icons.map(icon => `${basePath}/data/icons/${encodeURIComponent(icon)}`);

        await Promise.all([
            ...fresh.map(url => store(cache, url)),
            // Icons: only fetch the ones not stored yet
            ...iconUrls.map(async url => (await cache.match(url)) || store(cache, url))
        ]);
    } catch (error) {
        console.warn('Asterisk precache incomplete:', error);
    }
}

async function store(cache, url) {
    try {
        const response = await fetch(url, { cache: 'no-store' });
        if (response.ok) await cache.put(url, response);
    } catch {
        // offline or gone - keep whatever is stored
    }
}

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    if (url.pathname.includes('/api/bookmarks')) return;

    if (url.pathname.includes('/data/icons/')) {
        event.respondWith(cacheFirst(request));
    } else {
        event.respondWith(networkFirst(request));
    }
});

async function cacheFirst(request) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
    } catch {
        return new Response('', { status: 504, statusText: 'Offline' });
    }
}

async function networkFirst(request) {
    const cache = await caches.open(CACHE);
    const network = fetch(request).then(response => {
        if (response.ok) cache.put(request, response.clone());
        return response;
    });
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS));

    try {
        const response = await Promise.race([network, timeout]);
        if (response) return response;
    } catch {
        // network failed - fall through to the stored copy
    }

    const cached = await cache.match(request);
    if (cached) return cached;
    try {
        return await network; // slow connection and nothing stored: keep waiting
    } catch {
        return new Response('Asterisk is offline and this page has not been stored yet.',
            { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
}
