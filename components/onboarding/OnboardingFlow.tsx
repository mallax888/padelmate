'use client'

import { whyNot } from '@/lib/why'
import { RacketIcon } from '@/components/ui/Icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { squareJpeg } from '@/components/players/PhotoEditor'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'
import { SKILL_LEVELS, type SkillLevel } from '@/lib/skill-levels'
import { VENUES } from '@/lib/venues'
import { returnTarget } from '@/lib/return-to'
import { readClubCookie } from '@/lib/club-link'
import { countryForSlug, mobileExample, normalizeMobile } from '@/lib/phone'

type Step = 'nickname' | 'photo' | 'skill' | 'venue' | 'mobile'
const STEPS: Step[] = ['nickname', 'photo', 'skill', 'venue', 'mobile']

export default function OnboardingFlow({
  userId,
  defaultName, signupMobile = null, hasPhoto = false,
  liveSlugs,
}: {
  userId: string
  defaultName: string
  signupMobile?: string | null // given on the sign-up form: no mobile step here
  hasPhoto?: boolean // already has a photo (Google sign-in): no photo step
  liveSlugs?: string[]
}) {
  const supabase = createClient()
  const router = useRouter()
  // The name they typed when signing up is their name here too (changeable in their profile), so it isn't asked again.
  const firstName = (defaultName.trim().split(/\s+/)[0] ?? '').slice(0, 30)
  const [nickname, setNickname] = useState(firstName)
  const [skillLevel, setSkillLevel] = useState<SkillLevel | null>(null)
  const [homeVenueSlug, setHomeVenueSlug] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [mobile, setMobile] = useState(signupMobile ?? '')
  // The mobile was given when they signed up: the welcome steps stop at the home club.
  const steps: Step[] = STEPS.filter(x => !(x === 'mobile' && signupMobile) && !(x === 'photo' && hasPhoto) && !(x === 'nickname' && firstName))
  const [step, setStep] = useState<Step>(steps[0] ?? 'skill')
  // The optional photo: saved as soon as it's picked, shown in the circle.
  const [photo, setPhoto] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  async function pickPhoto(file: File | undefined) {
    if (!file || !file.type.startsWith('image/')) return
    setPhotoBusy(true)
    try {
      const data = await squareJpeg(file)
      const res = await fetch('/api/profile/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
      if (res.ok) setPhoto(data); else toast.error((await res.json().catch(() => ({}))).error ?? 'Could not save your photo.')
    } catch { toast.error("That photo couldn't be read. Try another one.") }
    setPhotoBusy(false)
  }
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

  const stepIndex = steps.indexOf(step)

  const finish = async (venueOverride: string | null = homeVenueSlug) => {
    setSaving(true)
    // The mobile first: every player gives one (it is how the club reaches them about a game), and it is the one thing
    // that can be turned away (not a mobile number).
    const res = await fetch('/api/profile/mobile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile, offers, venueSlug: venueOverride }) }).catch(() => null)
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
    router.replace(target)
    router.refresh()
  }

  const goNext = () => {
    const idx = steps.indexOf(step)
    if (idx < steps.length - 1) {
      setStep(steps[idx + 1])
    } else {
      finish()
    }
  }

  const goBack = () => {
    const idx = steps.indexOf(step)
    if (idx > 0) setStep(steps[idx - 1])
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg-base)' }}>
      <div className="w-full max-w-md">
        <div className="flex gap-1.5 mb-6">
          {steps.map((s, i) => (
            <div key={s} className="h-1.5 flex-1 rounded-full" style={{ background: i <= stepIndex ? 'var(--brand-primary)' : 'var(--border)' }} />
          ))}
        </div>

        <div className="rounded-2xl p-6" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
          {step === 'nickname' && (
            <>
              <div className="mb-2" style={{ color: 'var(--lime-text)' }}><RacketIcon size={28} /></div>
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

          {step === 'photo' && (
            <div className="flex flex-col items-center text-center" data-testid="onboarding-photo">
              <div className="mb-2" style={{ color: 'var(--lime-text)' }}><RacketIcon size={28} /></div>
              <h1 className="text-xl font-extrabold mb-1" style={{ color: 'var(--text-primary)' }}>{nickname ? `Hi ${nickname}, add a photo?` : 'Add a photo'}</h1>
              <p className="text-sm mb-5" style={{ color: 'var(--text-muted)' }}>So other players can spot you at the court. You can change it any time.</p>
              <button type="button" onClick={() => photoInput.current?.click()} disabled={photoBusy} aria-label="Pick a photo" className="rounded-full overflow-hidden flex items-center justify-center disabled:opacity-60"
                style={{ width: 120, height: 120, background: 'var(--bg-raised)', border: '2px dashed var(--border)' }} data-testid="onboarding-photo-pick">
                {/* eslint-disable-next-line @next/next/no-img-element -- the photo they just picked */}
                {photo ? <img src={photo} alt="" width={120} height={120} className="w-full h-full object-cover" /> : <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ color: 'var(--text-muted)' }}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>}
              </button>
              <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={e => pickPhoto(e.target.files?.[0])} data-testid="onboarding-photo-input" />
              <span className="text-[13.5px] font-extrabold mt-3" style={{ color: 'var(--label-blue)' }}>{photoBusy ? 'Saving…' : photo ? 'Looks good! Tap to change' : 'Tap to choose a photo'}</span>
            </div>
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
            <button type="button" {...whyNot(!saving && step === 'mobile' && !mobileOk && 'Enter your mobile number first', goNext)} className="btn btn-primary flex-1 justify-center disabled:opacity-50" disabled={saving} data-testid="onboarding-next">
              {saving ? 'Saving…' : stepIndex === steps.length - 1 ? "Let's play" : 'Continue'}
            </button>
          </div>
          {step === 'photo' && !photo && (
            <button type="button" onClick={goNext} className="w-full text-[13.5px] font-bold mt-3 min-h-[40px]" style={{ color: 'var(--text-subtle)' }} data-testid="onboarding-photo-skip">Skip for now</button>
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
