/* Same-origin notification display only. No push subscription, background polling,
   fetch interception, caching, or stored recovery credentials. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const value=event.notification.data?.url;
 let u;try{u=new URL(value,self.location.origin)}catch{return}
 if(u.origin!==self.location.origin||u.pathname!=="/"||!/^\?join=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(u.search)||u.hash)return;
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  const existing=windows.find(c=>c.url===u.href);
  if(existing){await existing.focus();return}
  await self.clients.openWindow(u.href);
 })());
});
