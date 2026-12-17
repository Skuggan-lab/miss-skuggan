// Miss & Skuggan v9.1: push and background app-icon badges.
// The app sends BADGE_SYNC with the exact count after decrypting room events.
// While closed, each incoming push provisionally increments the local count.
const BADGE_DB = 'miss-skuggan-badge-v9';
const BADGE_STORE = 'values';

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function openBadgeDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(BADGE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(BADGE_STORE)) {
        req.result.createObjectStore(BADGE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readBadge() {
  const db = await openBadgeDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(BADGE_STORE, 'readonly')
        .objectStore(BADGE_STORE).get('count');
      req.onsuccess = () => resolve(Number(req.result) || 0);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

async function writeBadge(count) {
  const db = await openBadgeDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BADGE_STORE, 'readwrite');
      tx.objectStore(BADGE_STORE).put(count, 'count');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Badge transaction aborted'));
    });
  } finally { db.close(); }
}

async function displayBadge(count) {
  // WorkerNavigator exposes the Badging API on supported installed web apps.
  if (count > 0 && typeof self.navigator.setAppBadge === 'function') {
    await self.navigator.setAppBadge(count);
  } else if (count === 0 && typeof self.navigator.clearAppBadge === 'function') {
    await self.navigator.clearAppBadge();
  } else {
    console.warn('Badging API unavailable in service worker');
  }
}

async function setBadge(count) {
  const n = Math.max(0, Math.min(999, Math.trunc(Number(count) || 0)));
  await writeBadge(n);
  await displayBadge(n);
}

async function handlePush(event) {
  let data = {title: 'Miss & Skuggan', body: 'Något nytt väntar i rummet.', url: './'};
  try {
    if (event.data) data = {...data, ...event.data.json()};
  } catch (error) { console.warn('Could not read push payload', error); }

  // Show the notification first. Safari requires user-visible push messages.
  await self.registration.showNotification(data.title, {
    body: data.body,
    tag: data.tag || 'miss-skuggan',
    icon: './sigill.png',
    badge: './sigill.png',
    data: {url: data.url || './'}
  });

  // Update the app icon without waiting for the app to be opened.
  try {
    const previous = await readBadge();
    await setBadge(previous + 1);
  } catch (error) {
    console.error('Background badge update failed', error);
  }
}

self.addEventListener('push', event => {
  event.waitUntil(handlePush(event));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'BADGE_SYNC') {
    event.waitUntil(setBadge(event.data.count).catch(error => {
      console.error('Badge reconciliation failed', error);
    }));
  }
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data?.url || './', self.registration.scope).href;
    const windows = await clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        await client.focus();
        return;
      }
    }
    await clients.openWindow(url);
  })());
});
