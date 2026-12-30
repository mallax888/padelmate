'use client'
// The last thing on your own profile: Sign out, and Delete my account in red (it opens the page that explains it first).
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useAuth } from '@/components/ui/AuthProvider'
import Glyph from '@/components/ui/Glyph'
import DetailRow from '@/components/players/DetailRow'

export default function AccountRows() {
  const router = useRouter(), { signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  async function out() {
    if (busy) return
    setBusy(true)
    await signOut()
    router.push('/auth/login')
  }
  return (
    <>
      <DetailRow icon="signout" name="Sign out" value={busy ? 'Signing out…' : ''} onClick={() => void out()} testId="profile-sign-out" />
      <Link href="/delete-account" className="detail-row w-full flex items-center gap-3 py-3 text-left" style={{ color: 'var(--brand-crimson)' }} data-testid="delete-account-link">
        <span aria-hidden className="grid place-items-center rounded-[12px] shrink-0" style={{ width: 38, height: 38, background: 'color-mix(in srgb, var(--brand-crimson) 16%, transparent)' }}><Glyph name="bin" size={18} /></span>
        <span className="flex-1 min-w-0 text-[15px] font-extrabold leading-tight">Delete my account</span>
        <span aria-hidden className="text-[14px] font-bold">›</span>
      </Link>
    </>
  )
}
