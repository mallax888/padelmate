'use client'
import { useEffect, useState } from 'react'

// The site's own address (https://…), for links people send to each other. While the page is first drawn on the
// server there's no window, so it starts from NEXT_PUBLIC_APP_URL and switches to the real address once the page
// is open. A link built from '' alone ("/c/…") can't be opened from WhatsApp or a text.
export function useOrigin(): string {
  const [origin, setOrigin] = useState((process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, ''))
  useEffect(() => { setOrigin(window.location.origin) }, [])
  return origin
}
