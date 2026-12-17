// v8 push-only service worker: no cache or offline content interception.
self.addEventListener('push',event=>{
  let data={title:'Miss & Skuggan',body:'Något nytt väntar i rummet.',url:'./'};
  try{if(event.data)data={...data,...event.data.json()}}catch{}
  event.waitUntil(Promise.all([self.registration.showNotification(data.title,{
    body:data.body,tag:data.tag||'miss-skuggan',icon:'./sigill.png',badge:'./sigill.png',data:{url:data.url||'./'}
  }),incrementBadgeFromPush()]));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const url=new URL(event.notification.data?.url||'./',self.registration.scope).href;
    const windows=await clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows){if(client.url.startsWith(self.registration.scope)){await client.focus();return}}
    await clients.openWindow(url);
  })());
});

// Badge count is a local hint while the app is closed. The decrypted app reconciles the exact count on open.
const BADGE_DB='miss-skuggan-badge-v9';
function badgeDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(BADGE_DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('values');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function badgeStore(mode,value){const db=await badgeDb();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('values',mode==='get'?'readonly':'readwrite');const q=mode==='get'?tx.objectStore('values').get('count'):tx.objectStore('values').put(value,'count');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}finally{db.close()}}
async function setBadgeCount(count){const n=Math.max(0,Math.min(999,Number(count)||0));await badgeStore('put',n);if(n&&self.navigator.setAppBadge)await self.navigator.setAppBadge(n);else if(!n&&self.navigator.clearAppBadge)await self.navigator.clearAppBadge()}
async function incrementBadgeFromPush(){try{const old=Number(await badgeStore('get'))||0;await setBadgeCount(old+1)}catch(e){console.warn('Badge update failed',e)}}
self.addEventListener('message',event=>{if(event.data?.type==='BADGE_SYNC')event.waitUntil(setBadgeCount(event.data.count).catch(()=>{}))});
