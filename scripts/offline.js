const cacheName = 'social-hub-shell-SHELL_VERSION';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const url = new URL('./', self.registration.scope);
    const response = await fetch(url, {cache:'reload'});
    if (!response.ok) throw new Error('Unable to cache the app shell');
    const assets = SHELL_ASSETS.map(path=>new URL(path,url));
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
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=event.notification.data?.url;
  const scope=new URL(self.registration.scope);
  if(typeof target!=='string')return;
  const url=new URL(target,scope);
  if(url.origin!==scope.origin||url.pathname!==scope.pathname)return;
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window'});
    const matching=clients.find(client=>client.url===url.href);
    if(matching)await matching.focus();
    else await self.clients.openWindow(url.href);
  })());
});
