// Unit checks for brand-new clubs (lib/new-club-rules.ts, the end of lib/venues.ts): the name, country and city made
// from a request, adding the club to the app's lists, and its city's time zone and money.
// Run: npx -y tsx@4.19.2 testing/unit/new-clubs.test.ts
import assert from 'node:assert/strict'
import { planNewClub, slugFor, matchCountry, tidyCity } from '@/lib/new-club-rules'
import { VENUES, COUNTRIES, addClubs, getVenue, countryOfRegion, isBuiltInClub } from '@/lib/venues'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { currencyForVenueSlug } from '@/lib/currency'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

check('Web address name: lowercase words with dashes, never one already used', () => {
  assert.equal(slugFor('Harbour Padel Club', []), 'harbour-padel-club')
  assert.equal(slugFor('  Côte & Padel!! ', []), 'cote-and-padel')
  assert.equal(slugFor('Harbour Padel Club', ['harbour-padel-club', 'harbour-padel-club-2']), 'harbour-padel-club-3')
  assert.equal(slugFor('P1', []), 'club-p1')
})
check('Country: as people type it, only where PadelTech is', () => {
  assert.equal(matchCountry('nz', COUNTRIES), 'New Zealand')
  assert.equal(matchCountry('  New  zealand ', COUNTRIES), 'New Zealand')
  assert.equal(matchCountry('S.A.', COUNTRIES), 'South Africa')
  assert.equal(matchCountry('Aus', COUNTRIES), 'Australia')
  assert.equal(matchCountry('Spain', COUNTRIES), null)
})
check('City: the app\'s spelling when it already has it, else Title Case', () => {
  assert.equal(tidyCity('christchurch', ['Auckland', 'Christchurch']), 'Christchurch')
  assert.equal(tidyCity('  palmerston   north ', ['Auckland']), 'Palmerston North')
})
check('A request becomes a club; a bad one says why', () => {
  const p = planNewClub({ name: 'Harbour Padel Club', country: 'NZ', city: 'hamilton', address: ' 5 Quay St ', courts: 3 }, COUNTRIES, VENUES.map(v => v.slug))
  assert.ok('club' in p && p.club.slug === 'harbour-padel-club' && p.club.region === 'Hamilton' && p.club.country === 'New Zealand' && p.club.courts === 3 && p.club.address === '5 Quay St')
  assert.ok('error' in planNewClub({ name: 'X Padel', country: 'Spain', city: 'Madrid' }, COUNTRIES, []))
  assert.ok('error' in planNewClub({ name: 'X Padel', country: 'NZ', city: '' }, COUNTRIES, []))
  const many = planNewClub({ name: 'Big Padel', country: 'NZ', city: 'Hamilton', courts: 500 }, COUNTRIES, [])
  assert.ok('club' in many && many.club.courts === 40)
})
check('Added to the app: its own page, its city under its country, its courts listed', () => {
  const before = VENUES.length
  addClubs([{ slug: 'harbour-padel-club', name: 'Harbour Padel Club', country: 'New Zealand', region: 'Hamilton', address: '5 Quay St', courts: 3 }])
  addClubs([{ slug: 'harbour-padel-club', name: 'Harbour Padel Club', country: 'New Zealand', region: 'Hamilton', address: '5 Quay St', courts: 3 }])
  assert.equal(VENUES.length, before + 1) // once, however often it's added
  const v = getVenue('harbour-padel-club')
  assert.equal(v.name, 'Harbour Padel Club'); assert.equal(v.courts.length, 3); assert.equal(v.courts[2].name, 'Court 3')
  assert.ok(COUNTRIES.find(c => c.name === 'New Zealand')!.regions.includes('Hamilton'))
  assert.equal(countryOfRegion('Hamilton'), 'New Zealand')
  assert.ok(!isBuiltInClub('harbour-padel-club') && isBuiltInClub('auckland-takapuna'))
})
check('A club PadelTech started with is never replaced; a country it isn\'t in is skipped', () => {
  addClubs([{ slug: 'auckland-takapuna', name: 'Impostor', country: 'New Zealand', region: 'Auckland', address: '', courts: 1 }])
  assert.equal(getVenue('auckland-takapuna').name, 'Pacific Padel Takapuna')
  addClubs([{ slug: 'madrid-padel', name: 'Madrid Padel', country: 'Spain', region: 'Madrid', address: '', courts: 2 }])
  assert.ok(!VENUES.some(v => v.slug === 'madrid-padel'))
})
check('A new city: its country\'s time zone and money', () => {
  addClubs([{ slug: 'gold-coast-padel', name: 'Gold Coast Padel', country: 'Australia', region: 'Gold Coast', address: '', courts: 2 }])
  assert.equal(timezoneForVenueSlug('gold-coast-padel'), 'Australia/Sydney')
  assert.equal(currencyForVenueSlug('gold-coast-padel'), 'aud')
  addClubs([{ slug: 'stellenbosch-padel', name: 'Stellenbosch Padel', country: 'South Africa', region: 'Stellenbosch', address: '', courts: 2 }])
  assert.equal(timezoneForVenueSlug('stellenbosch-padel'), 'Africa/Johannesburg')
  assert.equal(currencyForVenueSlug('stellenbosch-padel'), 'zar')
  assert.equal(currencyForVenueSlug('harbour-padel-club'), 'nzd')
})

console.log(`\n${pass} passed, 0 failed`)
