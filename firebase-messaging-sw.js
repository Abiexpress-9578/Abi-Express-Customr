importScripts("https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDrSE6CH7GAXRi8q_pGYC75m91v4mbAikg",
  authDomain: "abi-express-fresh-delive-25a97.firebaseapp.com",
  projectId: "abi-express-fresh-delive-25a97",
  storageBucket: "abi-express-fresh-delive-25a97.firebasestorage.app",
  messagingSenderId: "519648865046",
  appId: "1:519648865046:web:c460e3ad68a26a5385fe37"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || payload.data?.title || "ABI Express — പുതിയ ഓർഡർ";
  const options = {
    body: payload.notification?.body || payload.data?.body || "പുതിയ ഓർഡർ ലഭിച്ചു. തുറന്ന് പരിശോധിക്കുക.",
    icon: "./admin-icon.svg",
    badge: "./admin-icon.svg",
    tag: payload.data?.orderId || "abi-express-new-order",
    renotify: true,
    vibrate: [],
    data: { url: "/Abi-Express-Customr/admin.html#ordersPage" }
  };
  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/Abi-Express-Customr/admin.html#ordersPage", self.location.origin).href;
  event.waitUntil((async () => {
    const clientsList = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientsList) {
      if (client.url.startsWith(self.location.origin + "/Abi-Express-Customr/")) {
        await client.focus();
        client.navigate(target);
        return;
      }
    }
    await clients.openWindow(target);
  })());
});
