'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'
import { SKILL_LEVELS, type SkillLevel } from '@/lib/skill-levels'
import { VENUES } from '@/lib/venues'
import { returnTarget } from '@/lib/return-to'
import { readClubCookie } from '@/lib/club-link'
import { countryForSlug, mobileExample, normalizeMobile } from '@/lib/phone'

type Step = 'nickname' | 'skill' | 'venue' | 'mobile'
const STEPS: Step[] = ['nickname', 'skill', 'venue', 'mobile']

export default function OnboardingFlow({
  userId,
  defaultName,
  liveSlugs,
}: {
  userId: string
  defaultName: string
  liveSlugs?: string[]
}) {
  const supabase = createClient()
  const router = useRouter()
  const [step, setStep] = useState<Step>('nickname')
  const [nickname, setNickname] = useState(defaultName.split(' ')[0] ?? '')
  const [skillLevel, setSkillLevel] = useState<SkillLevel | null>(null)
  const [homeVenueSlug, setHomeVenueSlug] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [mobile, setMobile] = useState('')
  const [offers, setOffers] = useState(false)
  const country = countryForSlug(homeVenueSlug)
  const mobileOk = normalizeMobile(mobile, country) !== null
  // Came in through a club's booking link: that club is the suggested home club.
  useEffect(() => { const c = readClubCookie(); if (c && (!liveSlugs || liveSlugs.includes(c))) setHomeVenueSlug(cur => cur ?? c) }, [liveSlugs])

  // Live venues only. A new member picking a home club they can never book at
  // would land on a booking flow that doesn't offer it, and their home venue
  // is what the flow skips three steps to reach.
  const venuesByRegion = useMemo(() => {
    const byRegion: Record<string, typeof VENUES> = {}
    VENUES.filter(v => (liveSlugs ? liveSlugs.includes(v.slug) : v.isLive)).forEach(v => {
      byRegion[v.region] = byRegion[v.region] ?? []
      byRegion[v.region].push(v)
    })
    return byRegion
  }, [liveSlugs])

  const stepIndex = STEPS.indexOf(step)

  const finish = async (venueOverride: string | null = homeVenueSlug, skipMobile = false) => {
    setSaving(true)
    // The mobile first: it is the one thing that can be turned away (not a mobile number). "Skip for now" leaves it
    // out; Home then shows a small card to add it later.
    const res = skipMobile ? ({ ok: true } as Response) : await fetch('/api/profile/mobile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile, offers, venueSlug: venueOverride }) }).catch(() => null)
    if (!res?.ok) {
      const d = res ? await res.json().catch(() => ({})) : {}
      toast.error(d.error ?? 'Could not save your number. Please try again.')
      setSaving(false)
      return
    }
    const level = skillLevel ? SKILL_LEVELS.find(l => l.value === skillLevel) : null
    const { error } = await supabase
      .from('profiles')
      .update({
        nickname: nickname.trim() || null,
        skill_level: skillLevel,
        skill_rating: level?.rating ?? null,
        home_venue_slug: venueOverride,
        onboarding_completed: true,
      })
      .eq('id', userId)

    if (error) {
      toast.error('Could not save — please try again.')
      setSaving(false)
      return
    }
    // Work out where they are going first: telling the club (below) uses up the link's cookie.
    const target = returnTarget()
    // Tell the server they are done: it tags the club whose link they used, and links any club that had them as a contact.
    try { await fetch('/api/club-link/claim', { method: 'POST' }) } catch { /* never blocks sign-up */ }
    // An invited friend finishes setting up and goes straight back to the game
    // they were asked to join, not to the booking page.
    router.push(target)
    router.refresh()
  }

  const goNext = () => {
    const idx = STEPS.indexOf(step)
    if (idx < STEPS.length - 1) {
      setStep(STEPS[idx + 1])
    } else {
      finish()
    }
  }

  const goBack = () => {
    const idx = STEPS.indexOf(step)
    if (idx > 0) setStep(STEPS[idx - 1])
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg-base)' }}>
      <div className="w-full max-w-md">
        <div className="flex gap-1.5 mb-6">
          {STEPS.map((s, i) => (
            <div key={s} className="h-1.5 flex-1 rounded-full" style={{ background: i <= stepIndex ? 'var(--brand-primary)' : 'var(--border)' }} />
          ))}
        </div>

        <div className="rounded-2xl p-6" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
          {step === 'nickname' && (
            <>
              <div className="text-2xl mb-2">🎾</div>
              <h1 className="text-xl font-extrabold mb-1" style={{ color: 'var(--text-primary)' }}>Welcome to PadelTech</h1>
              <p className="text-sm mb-5" style={{ color: 'var(--text-muted)' }}>What should other players call you?</p>
              <input
                type="text"
                value={nickname}
                onChange={e => setNickname(e.target.value)}
                placeholder="Nickname"
                autoFocus
                className="input w-full"
              />
            </>
          )}

          {step === 'skill' && (
            <>
              <h1 className="text-xl font-extrabold mb-1" style={{ color: 'var(--text-primary)' }}>What's your skill level?</h1>
              <p className="text-sm mb-5" style={{ color: 'var(--text-muted)' }}>Helps us match you with the right players. You can change this anytime.</p>
              <div className="space-y-1.5">
                {SKILL_LEVELS.map(level => (
                  <button
                    key={level.value}
                    type="button"
                    onClick={() => setSkillLevel(level.value)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-all"
                    style={{
                      background: skillLevel === level.value ? 'var(--brand-primary-muted)' : 'var(--bg-raised)',
                      border: `1px solid ${skillLevel === level.value ? 'var(--brand-primary)' : 'var(--border)'}`,
                    }}
                  >
                    <div>
                      <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{level.label}</div>
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{level.desc}</div>
                    </div>
                    {skillLevel === level.value && <span style={{ color: 'var(--brand-primary-text)' }}>✓</span>}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 'venue' && (
            <>
              <h1 className="text-xl font-extrabold mb-1" style={{ color: 'var(--text-primary)' }}>Pick your home venue</h1>
              <p className="text-sm mb-5" style={{ color: 'var(--text-muted)' }}>We'll use this as your starting point when booking. Optional — skip if you play at different courts.</p>
              <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
                {Object.entries(venuesByRegion).map(([region, venues]) => (
                  <div key={region}>
                    <div className="text-xs font-bold uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-muted)' }}>{region}</div>
                    <div className="space-y-1.5">
                      {venues.map(v => (
                        <button
                          key={v.slug}
                          type="button"
                          onClick={() => setHomeVenueSlug(homeVenueSlug === v.slug ? null : v.slug)}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-all"
                          style={{
                            background: homeVenueSlug === v.slug ? 'var(--brand-primary-muted)' : 'var(--bg-raised)',
                            border: `1px solid ${homeVenueSlug === v.slug ? 'var(--brand-primary)' : 'var(--border)'}`,
                          }}
                        >
                          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{v.name}</span>
                          {homeVenueSlug === v.slug && <span style={{ color: 'var(--brand-primary-text)' }}>✓</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 'mobile' && (
            <>
              <h1 className="text-xl font-extrabold mb-1" style={{ color: 'var(--text-primary)' }}>Your mobile number</h1>
              <p className="text-sm mb-5" style={{ color: 'var(--text-muted)' }}>We text you if you still owe your share of a game. Only your club sees your number, never other players.</p>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={mobile}
                onChange={e => setMobile(e.target.value)}
                placeholder={mobileExample(country)}
                autoFocus
                className="input w-full"
                data-testid="onboarding-mobile"
              />
              {mobile.trim().length >= 6 && !mobileOk && (
                <p className="text-xs mt-2 font-semibold" style={{ color: '#ef6b6b' }}>That doesn&apos;t look like a mobile number. Try it like {mobileExample(country)}.</p>
              )}
              <label className="flex items-start gap-3 mt-4 cursor-pointer text-sm" style={{ color: 'var(--text-primary)' }}>
                <input type="checkbox" checked={offers} onChange={e => setOffers(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0" style={{ accentColor: '#22b06c' }} data-testid="onboarding-offers" />
                <span><b>Text me specials and offers</b> from my club, like cheaper courts at quiet times. <span style={{ color: 'var(--text-muted)' }}>Reply STOP any time.</span></span>
              </label>
            </>
          )}

          <div className="flex gap-2 mt-6">
            {stepIndex > 0 && (
              <button type="button" onClick={goBack} className="btn btn-sm" disabled={saving}>Back</button>
            )}
            <button type="button" onClick={goNext} className="btn btn-primary flex-1 justify-center disabled:opacity-50" disabled={saving || (step === 'mobile' && !mobileOk)} data-testid="onboarding-next">
              {saving ? 'Saving…' : stepIndex === STEPS.length - 1 ? "Let's play" : 'Continue'}
            </button>
          </div>
          {step === 'mobile' && (
            <button type="button" onClick={() => { void finish(homeVenueSlug, true) }} disabled={saving} data-testid="onboarding-skip-mobile"
              className="w-full text-center text-xs font-semibold mt-3" style={{ color: 'var(--text-muted)' }}>
              Skip for now — I&apos;ll add it later
            </button>
          )}
          {step === 'venue' && (
            <button
              type="button"
              onClick={() => { setHomeVenueSlug(null); setStep('mobile') }}
              disabled={saving}
              className="w-full text-center text-xs font-semibold mt-3"
              style={{ color: 'var(--text-muted)' }}
            >
              Skip — I play at different courts
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
