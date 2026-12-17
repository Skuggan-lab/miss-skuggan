// v8 push-only service worker: no cache or offline content interception.
self.addEventListener('push',event=>{
  let data={title:'Miss & Skuggan',body:'Något nytt väntar i rummet.',url:'./'};
  try{if(event.data)data={...data,...event.data.json()}}catch{}
  event.waitUntil(self.registration.showNotification(data.title,{
    body:data.body,tag:data.tag||'miss-skuggan',icon:'./sigill.png',badge:'./sigill.png',data:{url:data.url||'./'}
  }));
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
