'use client'

import { whyNot } from '@/lib/why'
import { useEffect, useMemo, useRef, useState } from 'react'
import { squareJpeg } from '@/components/players/PhotoEditor'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'
import { SKILL_LEVELS, type SkillLevel } from '@/lib/skill-levels'
import { COUNTRIES, VENUES } from '@/lib/venues'
import { returnTarget } from '@/lib/return-to'
import { readClubCookie } from '@/lib/club-link'
import { countryForSlug, mobileExample, normalizeMobile } from '@/lib/phone'

type Step = 'nickname' | 'photo' | 'skill' | 'venue' | 'mobile'
const STEPS: Step[] = ['nickname', 'photo', 'skill', 'venue', 'mobile']

export default function OnboardingFlow({
  userId,
  defaultName, signupMobile = null, hasPhoto = false,
  liveSlugs, area = null,
}: {
  userId: string
  defaultName: string
  signupMobile?: string | null // given on the sign-up form: no mobile step here
  hasPhoto?: boolean // already has a photo (Google sign-in): no photo step
  liveSlugs?: string[]
  // Where they're connecting from (city and country), so the club list starts there
  area?: { country: string | null; city: string | null } | null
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
  // Your city's clubs first; the rest of your country folds away; other countries behind "Change".
  const countryRegions = area?.country ? COUNTRIES.find(c => c.name === area.country)?.regions ?? null : null
  const [moreOpen, setMoreOpen] = useState(false)
  const [allCountries, setEverywhere] = useState(false)
  const regionEntries = Object.entries(venuesByRegion)
  // No clubs in your country yet (or we don't know it): show them all.
  const everywhere = allCountries || !countryRegions || !regionEntries.some(([r]) => countryRegions.includes(r))
  const mineRegions = countryRegions && !everywhere ? regionEntries.filter(([r]) => countryRegions.includes(r)) : regionEntries
  const cityFirst = area?.city && mineRegions.some(([r]) => r === area.city) && !everywhere
  const shownRegions = cityFirst ? mineRegions.filter(([r]) => r === area!.city) : mineRegions
  const moreRegions = cityFirst ? mineRegions.filter(([r]) => r !== area!.city) : []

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

  // Look A: the same blue gradient and big white words as the Play screen, a lime progress bar and a round lime button,
  // so joining feels like the app from the first second. White writing on the gradient in light and dark mode alike.
  const kicker = (t: string) => <div className="text-[11px] font-black" style={{ letterSpacing: '0.16em', color: '#cfe0ff' }}>{t}</div>
  const big = (lines: string[], end = '.') => (
    <h1 className="font-black mt-2" style={{ fontSize: 'clamp(30px, 10vw, 40px)', lineHeight: 0.92, letterSpacing: '-0.03em', color: '#ffffff', border: 'none', padding: 0 }}>
      {lines.map((l, k) => <span key={k} className="block">{l}{k === lines.length - 1 && <span style={{ color: '#d4f53c' }}>{end}</span>}</span>)}
    </h1>
  )
  const lead = (t: string) => <p className="text-[14px] mt-2.5" style={{ color: '#d6e4ff' }}>{t}</p>
  const choice = (on: boolean) => ({ background: on ? 'rgba(212,245,60,.13)' : 'rgba(255,255,255,.07)', border: `1.5px solid ${on ? '#d4f53c' : 'rgba(255,255,255,.14)'}` })
  const radio = (on: boolean) => <span aria-hidden className="shrink-0 rounded-full ml-auto" style={{ width: 20, height: 20, border: `2px solid ${on ? '#d4f53c' : 'rgba(255,255,255,.4)'}`, background: on ? 'radial-gradient(#d4f53c 45%, transparent 50%)' : 'transparent' }} />
  const LEVEL_COLOURS = ['#7cc4ff', '#5fd3a5', '#d4f53c', '#f0a36b', '#c4a8ff']
  const afterVenue = () => { if (steps.includes('mobile')) setStep('mobile'); else void finish(null) }

  return (
    <div className="min-h-screen flex justify-center px-5 pt-6 pb-8" style={{ background: 'linear-gradient(170deg, #2f6fd6 0%, #1d3f8d 42%, #141a22 78%)', color: '#ffffff' }} data-testid="onboarding-look">
      <div className="w-full max-w-md flex flex-col">
        <div className="flex gap-1.5">
          {steps.map((s, k) => (
            <div key={s} className="h-[5px] flex-1 rounded-full" style={{ background: k <= stepIndex ? '#d4f53c' : 'rgba(255,255,255,.2)' }} />
          ))}
        </div>

        <div className="mt-8 flex-1 flex flex-col">
          {step === 'nickname' && (
            <>
              {kicker('WELCOME TO PADELTECH')}
              {big(['WHAT DO', 'WE CALL', 'YOU'], '?')}
              {lead('Your name as other players will see it.')}
              <input type="text" value={nickname} onChange={e => setNickname(e.target.value)} placeholder="Nickname" autoFocus
                className="w-full mt-6 rounded-2xl px-4 text-[16px] font-bold outline-none" style={{ minHeight: 54, background: 'rgba(255,255,255,.1)', border: '1.5px solid rgba(255,255,255,.2)', color: '#fff' }} />
            </>
          )}

          {step === 'photo' && (
            <div className="flex flex-col flex-1" data-testid="onboarding-photo">
              {kicker(nickname ? `HI ${nickname.toUpperCase()}` : 'WELCOME')}
              {big(['SHOW', 'YOUR', 'FACE'])}
              <p className="sr-only">{nickname ? `Hi ${nickname}, add a photo?` : 'Add a photo'}</p>
              {lead('So players can spot you at the court. You can change it any time.')}
              <div className="flex-1 flex flex-col items-center justify-center py-6">
                <button type="button" onClick={() => photoInput.current?.click()} disabled={photoBusy} aria-label="Pick a photo" className="rounded-full overflow-hidden flex items-center justify-center disabled:opacity-60"
                  style={{ width: 136, height: 136, background: 'rgba(255,255,255,.06)', border: photo ? '3px solid #d4f53c' : '2.5px dashed rgba(212,245,60,.6)', color: '#d4f53c' }} data-testid="onboarding-photo-pick">
                  {/* eslint-disable-next-line @next/next/no-img-element -- the photo they just picked */}
                  {photo ? <img src={photo} alt="" width={136} height={136} className="w-full h-full object-cover" /> : <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>}
                </button>
                <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={e => pickPhoto(e.target.files?.[0])} data-testid="onboarding-photo-input" />
                <span className="text-[13.5px] font-extrabold mt-3" style={{ color: '#d4f53c' }}>{photoBusy ? 'Saving…' : photo ? 'Looks good! Tap to change' : 'Tap to choose a photo'}</span>
              </div>
            </div>
          )}

          {step === 'skill' && (
            <>
              {kicker(`STEP ${stepIndex + 1} OF ${steps.length}`)}
              {big(['HOW DO', 'YOU PLAY'], '?')}
              <p className="sr-only">What&apos;s your skill level?</p>
              <div className="flex flex-col gap-2 mt-5">
                {SKILL_LEVELS.map((level, k) => {
                  const on = skillLevel === level.value
                  return (
                    <button key={level.value} type="button" onClick={() => setSkillLevel(level.value)} aria-pressed={on}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all" style={choice(on)}>
                      <span aria-hidden className="inline-flex items-center justify-center rounded-[12px] font-black shrink-0" style={{ width: 36, height: 36, background: LEVEL_COLOURS[k] ?? '#7cc4ff', color: '#0b1220' }}>{k + 1}</span>
                      <span className="min-w-0">
                        <span className="block text-[14.5px] font-extrabold">{level.label}</span>
                        <span className="block text-[12px]" style={{ color: '#c3d2ea' }}>{level.desc}</span>
                      </span>
                      {radio(on)}
                    </button>
                  )
                })}
              </div>
            </>
          )}

          {step === 'venue' && (
            <>
              {kicker(stepIndex === steps.length - 1 ? 'LAST ONE' : `STEP ${stepIndex + 1} OF ${steps.length}`)}
              {big(['WHERE DO', 'YOU PLAY'], '?')}
              <p className="sr-only">Pick your home venue</p>
              {lead(cityFirst ? `Clubs in ${area!.city} first. Optional if you play at different courts.` : 'We\u2019ll open bookings here first. Optional if you play at different courts.')}
              <div className="flex flex-col gap-4 mt-5 max-h-[46vh] overflow-y-auto pr-1">
                {[...shownRegions, ...(moreOpen ? moreRegions : [])].map(([region, venues]) => (
                  <div key={region}>
                    <div className="text-[11px] font-black mb-2" style={{ letterSpacing: '0.16em', color: '#9fb3d6' }}>{region.toUpperCase()}</div>
                    <div className="flex flex-col gap-2">
                      {venues.map(v => {
                        const on = homeVenueSlug === v.slug
                        return (
                          <button key={v.slug} type="button" onClick={() => setHomeVenueSlug(on ? null : v.slug)} aria-pressed={on}
                            className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left transition-all" style={choice(on)}>
                            <span className="text-[14.5px] font-extrabold">{v.name}</span>
                            {radio(on)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
                {moreRegions.length > 0 && !moreOpen && (
                  <button type="button" onClick={() => setMoreOpen(true)} data-testid="onboarding-more-clubs" className="text-left text-[11px] font-black" style={{ letterSpacing: '0.16em', color: '#9fb3d6' }}>MORE IN {area!.country!.toUpperCase()} ▾</button>
                )}
                {countryRegions && !everywhere && regionEntries.some(([r]) => !countryRegions.includes(r)) && (
                  <button type="button" onClick={() => { setEverywhere(true); setMoreOpen(true) }} data-testid="onboarding-other-country" className="text-center text-[13.5px] font-extrabold min-h-[36px]" style={{ color: '#7cc4ff' }}>Live in another country? Change</button>
                )}
              </div>
            </>
          )}

          {step === 'mobile' && (
            <>
              {kicker('LAST ONE')}
              {big(['YOUR', 'MOBILE'])}
              <p className="sr-only">Your mobile number</p>
              {lead('We text you if you still owe your share of a game. Only your club sees your number, never other players.')}
              <input type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={e => setMobile(e.target.value)} placeholder={mobileExample(country)} autoFocus
                className="w-full mt-6 rounded-2xl px-4 text-[16px] font-bold outline-none" style={{ minHeight: 54, background: 'rgba(255,255,255,.1)', border: '1.5px solid rgba(255,255,255,.2)', color: '#fff' }} data-testid="onboarding-mobile" />
              {mobile.trim().length >= 6 && !mobileOk && (
                <p className="text-xs mt-2 font-semibold" style={{ color: '#ffb4b4' }}>That doesn&apos;t look like a mobile number. Try it like {mobileExample(country)}.</p>
              )}
              <label className="flex items-start gap-3 mt-4 cursor-pointer text-sm">
                <input type="checkbox" checked={offers} onChange={e => setOffers(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0" style={{ accentColor: '#d4f53c' }} data-testid="onboarding-offers" />
                <span><b>Text me specials and offers</b> from my club, like cheaper courts at quiet times. <span style={{ color: '#c3d2ea' }}>Reply STOP any time.</span></span>
              </label>
            </>
          )}

          <div className="flex-1 min-h-[24px]" />
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <button type="button" onClick={goBack} disabled={saving} className="rounded-full px-5 text-[14px] font-extrabold disabled:opacity-50" style={{ minHeight: 52, border: '1.5px solid rgba(255,255,255,.3)', color: '#fff' }}>Back</button>
            )}
            <button type="button" {...whyNot(!saving && step === 'mobile' && !mobileOk && 'Enter your mobile number first', () => { if (step === 'photo' && !photo) photoInput.current?.click(); else goNext() })} disabled={saving} data-testid="onboarding-next"
              className="flex-1 rounded-full text-[15.5px] font-black disabled:opacity-60" style={{ minHeight: 52, background: '#d4f53c', color: '#14181d' }}>
              {saving ? 'Saving…' : step === 'photo' && !photo ? 'Choose a photo' : stepIndex === steps.length - 1 ? "Let's play" : 'Continue'}
            </button>
          </div>
          {step === 'photo' && !photo && (
            <button type="button" onClick={goNext} className="w-full text-[13.5px] font-extrabold mt-3 min-h-[40px]" style={{ color: '#9fb3d6' }} data-testid="onboarding-photo-skip">Skip for now</button>
          )}
          {step === 'venue' && (
            <button type="button" onClick={() => { setHomeVenueSlug(null); afterVenue() }} disabled={saving} className="w-full text-center text-[13.5px] font-extrabold mt-3 min-h-[40px]" style={{ color: '#9fb3d6' }}>
              I play at different courts
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
