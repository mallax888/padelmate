'use client'
import { useEffect } from 'react'
import toast from 'react-hot-toast'

// After a link switched someone to Player view (app/view/route.ts): say so once, and how to go back.
export default function ViewSwitchedNote() {
  useEffect(() => {
    if (!/(?:^|;\s*)pc_switched=player/.test(document.cookie)) return
    document.cookie = 'pc_switched=; Max-Age=0; Path=/'
    toast('Switched to Player view to open this. Switch back any time: tap your initials at the top.', { id: 'view-switched', icon: '🔁', duration: 6000 })
  }, [])
  return null
}
