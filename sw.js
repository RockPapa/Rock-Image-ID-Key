const CACHE='mini-rock-test-v3';
const FILES=['./rocktest.html','./manifest.webmanifest','./testimages/granite.webp','./testimages/dacite.webp','./testimages/diorite.webp','./testimages/basalt.webp','./testimages/sandstone.webp'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(FILES);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;event.respondWith((async()=>{const cache=await caches.open(CACHE);const hit=await cache.match(event.request,{ignoreSearch:true});if(hit)return hit;try{return await fetch(event.request)}catch(error){if(event.request.mode==='navigate')return await cache.match('./rocktest.html');throw error}})())});
