/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { clientsClaim } from 'workbox-core'

declare let self: ServiceWorkerGlobalScope

self.skipWaiting()
clientsClaim()
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

const base = (self.registration.scope.replace(self.location.origin, '') || '/')
registerRoute(new NavigationRoute(createHandlerBoundToURL(base + 'index.html')))

// Notificación push recibida (la app puede estar cerrada)
self.addEventListener('push', (event) => {
  let payload: { title?: string; body?: string; data?: { to?: string } } = {}
  try { payload = event.data?.json() ?? {} } catch { payload = { body: event.data?.text() } }
  event.waitUntil(
    self.registration.showNotification(payload.title ?? 'Mis Finanzas', {
      body: payload.body ?? '',
      icon: base + 'pwa-192.png',
      badge: base + 'pwa-192.png',
      data: payload.data ?? {},
      tag: payload.title ?? 'mis-finanzas',
    }),
  )
})

// Al tocar la notificación: abrir o enfocar la app en la pantalla indicada
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const to = (event.notification.data as { to?: string })?.to ?? '/'
  const url = base.replace(/\/$/, '') + to
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus() } }
      return self.clients.openWindow(url)
    }),
  )
})
