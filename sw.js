const cache_name = "cache-iyan-v2"; // Biasain naikkin versinya (v2, v3, dst) kalau ubah daftar file penting!
const file_penting = [
  "./",
  "./index.html",
  "./menu.js",
  "./script.js",
  "./theme.js",
  "./manifest.json",
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css",
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js",
];

// 1. Install & simpan file versi baru
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cache_name).then((cache) => cache.addAll(file_penting)));
  self.skipWaiting(); // Paksa SW baru langsung siap ambil alih tanpa nunggu lama
});

// 2. Bersihin cache versi lama & langsung ambil alih halaman yang lagi kebuka
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cache) => {
            if (cache !== cache_name) {
              return caches.delete(cache);
            }
          }),
        );
      })
      .then(() => self.clients.claim()), // Wajib! Biar tab/PWA di HP langsung dipegang SW baru
  );
});

// 3. Cegat request dengan strategi pinter (Lokal = Network-First, CDN = Cache-First)
self.addEventListener("fetch", (event) => {
  // Abaikan request selain GET atau selain http/https
  if (event.request.method !== "GET" || !event.request.url.startsWith("http")) {
    return;
  }

  // Biar aman kalau ada request mode aneh dari browser
  if (event.request.cache === "only-if-cached" && event.request.mode !== "same-origin") {
    return;
  }

  const requestUrl = new URL(event.request.url);
  const isLocalFile = requestUrl.origin === self.location.origin;

  if (isLocalFile) {
    // NETWORK-FIRST buat file project sendiri biar HP langsung dapet update pas online!
    const networkRequest = event.request.mode === "navigate" ? event.request : new Request(event.request, { cache: "no-cache" });

    event.respondWith(
      fetch(networkRequest)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const responseClone = networkResponse.clone();
            caches.open(cache_name).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request)),
    );
  } else {
    // CACHE-FIRST buat CDN eksternal (Bootstrap, dll) biar ngebut
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }

        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const responseClone = networkResponse.clone();
            caches.open(cache_name).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        });
      }),
    );
  }
});
