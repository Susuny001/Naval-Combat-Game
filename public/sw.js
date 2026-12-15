const CACHE="tideline-__BUILD_ID__";
const STATIC=["/","/app.js","/styles.css","/manifest.webmanifest","/game/rules.js","/game/nav.js","/game/engine.js","/game/atlas.js","/game/ui.js","/game/helm.js","/game/effects.js","/game/miniatures.js","/game/sea3d.js","/game/sound.js",
  "/assets/icons.svg","/assets/cover.svg","/assets/deepwater.svg","/assets/mark.svg","/assets/icon-192.png","/assets/icon-512.png"];
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(STATIC)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("tideline-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=="GET"||u.origin!==self.location.origin||u.pathname.startsWith("/api/"))return;
  if(event.request.mode==="navigate"){
    event.respondWith(fetch(event.request).catch(()=>caches.open(CACHE).then(c=>c.match("/"))));return;
  }
  if(STATIC.includes(u.pathname)){
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(u.pathname)).then(r=>r||fetch(event.request)));
  }
});
