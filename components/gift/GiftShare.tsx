'use client'
import toast from 'react-hot-toast'
import Glyph from '@/components/ui/Glyph'
import { copyText } from '@/lib/copy-text'

// Hand a gift card over yourself: WhatsApp with the message already written, or copy the link to paste anywhere.
// Works whether or not the email arrives, and some people just like giving it in person.
export default function GiftShare({ code, toName, amount, club }: { code: string; toName: string; amount: string; club: string }) {
  const link = () => `${window.location.origin}/gift/redeem?code=${encodeURIComponent(code)}`
  const message = () => `🎾 Happy padel, ${toName.split(' ')[0]}! Here's ${amount} to play at ${club}.\n\nOpen it here: ${link()}\n\n(Your code: ${code})`
  const copy = async () => {
    if (await copyText(link())) toast.success('Link copied. Paste it anywhere.')
    else window.prompt('Copy this link:', link())
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3" data-testid="gift-share">
      <a href="#" onClick={e => { e.preventDefault(); window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, '_blank', 'noopener') }}
        className="btn-main btn-main-lime inline-flex items-center justify-center gap-2" style={{ minHeight: 46 }} data-testid="gift-whatsapp"><Glyph name="chat" /> Send on WhatsApp</a>
      <button type="button" onClick={copy} className="rounded-[14px] text-[14.5px] font-extrabold" data-testid="gift-copy-link"
        style={{ minHeight: 46, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}><Glyph name="link" /> Copy link</button>
    </div>
  )
}
