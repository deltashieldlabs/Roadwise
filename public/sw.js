const APP_CACHE = 'roadwise-app-v1'
const MODEL_CACHE = 'roadwise-models-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.add(new URL('./', self.registration.scope))),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('roadwise-') && ![APP_CACHE, MODEL_CACHE].includes(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  const appRoot = new URL('./', self.registration.scope)
  if (!url.href.startsWith(appRoot.href)) return

  if (url.pathname.endsWith('.onnx')) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached

        const response = await fetch(request)
        if (response.ok) {
          try {
            await cache.put(request, response.clone())
          } catch {
            const clients = await self.clients.matchAll({ type: 'window' })
            clients.forEach((client) => {
              client.postMessage({ type: 'model-cache-error', message: 'A model could not be cached for offline use.' })
            })
          }
        }
        return response
      }),
    )
    return
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          void caches.open(APP_CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
      .catch(async () => {
        const cached = await caches.match(request)
        if (cached) return cached
        if (request.mode === 'navigate') {
          const appShell = await caches.match(appRoot.href)
          if (appShell) return appShell
        }
        return Response.error()
      }),
  )
})
