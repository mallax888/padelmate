'use client'

import { useEffect, useState } from 'react'
import Sheet from '@/components/ui/Sheet'
import DetailRow from '@/components/players/DetailRow'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'

type PasskeyItem = { id: string; friendly_name?: string; created_at: string }

// PasskeyItem.created_at is a full ISO timestamp (unlike booking dates
// elsewhere in the app, which are bare yyyy-mm-dd) -- lib/utils' formatDate
// assumes the latter, so this formats the passkey list's own dates locally.
function formatPasskeyDate(isoStr: string): string {
  return new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(isoStr))
}

function deviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Passkey'
  const ua = navigator.userAgent
  if (/iphone/i.test(ua)) return 'iPhone'
  if (/ipad/i.test(ua)) return 'iPad'
  if (/android/i.test(ua)) return 'Android device'
  if (/macintosh/i.test(ua)) return 'Mac'
  if (/windows/i.test(ua)) return 'Windows PC'
  return 'Passkey'
}

export default function PasskeySetup() {
  const supabase = createClient()
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([])
  const [loading, setLoading] = useState(true)
  const [registering, setRegistering] = useState(false)
  const [open, setOpen] = useState(false)
  // Read after mount: the server has no window, so deciding this while rendering draws the card in the browser
  // but not in the server's HTML (a hydration mismatch).
  const [supported, setSupported] = useState(false)

  const refresh = async () => {
    const { data, error } = await supabase.auth.passkey.list()
    if (!error) setPasskeys(data ?? [])
    setLoading(false)
  }

  useEffect(() => {
    const ok = !!window.PublicKeyCredential
    setSupported(ok)
    if (ok) refresh()
    else setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!supported) return null

  const handleRegister = async () => {
    setRegistering(true)
    try {
      const { data, error } = await supabase.auth.registerPasskey()
      if (error) {
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
          toast.error(error.message || 'Could not set it up. Please try again.')
        }
        return
      }
      if (data?.id) {
        await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName: deviceLabel() })
      }
      try { localStorage.setItem('pt-passkey-here', '1') } catch { /* private window */ } // the log in page offers Face ID on this phone from now on
      toast.success('All set. Use it next time you log in.')
      refresh()
    } catch (e: any) {
      // registerPasskey() can throw instead of returning `error` for some
      // failures (no platform authenticator, blocked by browser policy,
      // etc.) -- without this the button would stay stuck on "Follow the
      // prompt..." forever instead of resetting.
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
        toast.error(e?.message || 'Could not set it up. Please try again.')
      }
    } finally {
      setRegistering(false)
    }
  }

  const handleDelete = async (passkeyId: string) => {
    const { error } = await supabase.auth.passkey.delete({ passkeyId })
    if (error) {
      toast.error('Could not remove it. Please try again.')
      return
    }
    toast.success('Removed')
    setPasskeys(prev => prev.filter(p => p.id !== passkeyId))
  }

  return (
    <>
      <DetailRow icon="lock" name="Face or fingerprint" value={loading ? '…' : passkeys.length ? 'On' : 'Off'} onClick={() => setOpen(true)} testId="edit-passkey" />
      {open && (
        <Sheet label="Your details" title="Face or fingerprint" sub="Log in with your face or fingerprint instead of a password. Set it up on each phone or computer you use." onClose={() => setOpen(false)} cancelText="Close"
          action={registering ? 'Follow the prompt…' : passkeys.length > 0 ? 'Add this device' : 'Set it up'} onAction={handleRegister} why={registering && 'Follow the prompt on your screen'} testId="passkey-sheet">
          {passkeys.length > 0 && (
            <div className="mt-4 rounded-[16px] px-4" style={{ background: 'var(--bg-raised)' }}>
              {passkeys.map((p, i) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-2.5" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
                  <div>
                    <div className="text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{p.friendly_name || 'This device'}</div>
                    <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Added {formatPasskeyDate(p.created_at)}</div>
                  </div>
                  <button type="button" onClick={() => handleDelete(p.id)} className="text-[13.5px] font-extrabold px-2" style={{ minHeight: 44, color: 'var(--brand-crimson)' }}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
