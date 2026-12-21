const cacheName = 'social-hub-shell-SHELL_VERSION';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const url = new URL('./', self.registration.scope);
    const response = await fetch(url, {cache:'reload'});
    if (!response.ok) throw new Error('Unable to cache the app shell');
    const html = await response.clone().text();
    const assets = Array.from(html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g), match => new URL(match[1], url));
    await cache.addAll([...assets, new URL('./manifest.webmanifest',url),new URL('./icon.svg',url),new URL('./icon-192.png',url),new URL('./icon-512.png',url)]);
    await cache.put(url,response);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for (const key of await caches.keys()) if (key.startsWith('social-hub-shell-') && key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!request.url.startsWith(self.registration.scope)) return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(()=>caches.open(cacheName).then(cache=>cache.match(self.registration.scope))));
    return;
  }
  event.respondWith(caches.open(cacheName).then(async cache=>await cache.match(request.url,{ignoreVary:true})||fetch(request)));
});
