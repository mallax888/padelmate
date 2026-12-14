'use client'
// Bring a friend (Ideas): while the player's club runs it, a card on Home with a link to share. When a friend signs
// up with it and plays their first game at the club, both get the credit (lib/ideas-jobs.ts).
import toast from 'react-hot-toast'

export default function BringFriendCard({ userId, slug, club, credit }: { userId: string; slug: string; club: string; credit: string }) {
  async function share() {
    const url = `${window.location.origin}/auth/signup?ref=${userId}&club=${slug}`
    const text = `Come and play padel with me at ${club}. Sign up with this link and we both get ${credit} credit after your first game.`
    try {
      if (navigator.share) { await navigator.share({ title: 'Play padel with me', text, url }); return }
    } catch { return } // they closed the share sheet
    try { await navigator.clipboard.writeText(`${text} ${url}`); toast.success('Link copied. Paste it to a friend.') }
    catch { toast.error('Could not copy the link.') }
  }
  return (
    <div className="rounded-[20px] p-4 flex items-center justify-between gap-4" data-testid="bring-friend"
      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <span className="min-w-0">
        <span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--lime-tag)' }}>Bring a friend</span>
        <span className="block text-[18px] font-black leading-tight mt-1" style={{ color: 'var(--text-primary)' }}>You both get {credit}</span>
        <span className="block text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>Credit at {club} once they&apos;ve played their first game.</span>
      </span>
      <button type="button" onClick={share} className="shrink-0 rounded-full px-4 text-[13px] font-black whitespace-nowrap" style={{ minHeight: 44, background: 'var(--lime)', color: '#14181d' }} data-testid="bring-friend-share">Share link</button>
    </div>
  )
}
