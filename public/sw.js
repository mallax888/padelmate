self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'PadelTech', body: event.data ? event.data.text() : '' }
  }

  const title = data.title || 'PadelTech'
  const options = {
    body: data.body || '',
    icon: '/icons/icon-v7-192.png',
    badge: '/icons/icon-v7-192.png',
    data: { url: data.url || '/' },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  // The exact page it's about. Already open: show it again, fresh. Otherwise open it; never just whichever page is open.
  const to = new URL(event.notification.data?.url || '/', self.location.origin).href
  const openIt = () => (clients.openWindow ? clients.openWindow(to) : undefined)

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async windowClients => {
      const same = windowClients.find(c => c.url === to)
      if (!same) return openIt()
      try { return await ((await same.navigate(to)) || same).focus() } catch { return openIt() }
    })
  )
})
