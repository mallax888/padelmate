import NEW_CLUBS_AT_BUILD from './new-clubs.json'

export type VenueCourt = {
  id: string
  name: string
  type: string
  isIndoor: boolean
  x: number
  y: number
}

export type VenueAmenity = {
  label: string
  icon: string
}

export type Venue = {
  slug: string
  name: string
  region: string
  address: string
  isLive: boolean
  // Where the club is, for "clubs near me". Looked up from the street address, or only to the
  // city where the address is just a city (approx,
  // shown to players as "in your city" with no distance). See lib/nearby.ts.
  lat?: number
  lng?: number
  approx?: boolean
  courts: VenueCourt[]
  amenities: VenueAmenity[]
}

export type Country = {
  name: string
  flag: string
  // Two-letter country code (as phones' connections report it, for "clubs in your country first") and the money
  // every club in this country charges in. A new country needs both.
  code: string
  currency: 'nzd' | 'aud' | 'zar'
  regions: string[]
}

// Shared between the public booking flow's Country -> City -> Venue steps
// and Admin's venue picker, so the two never drift out of sync with each
// other or with the regions actually used below.
export const COUNTRIES: Country[] = [
  { name: 'New Zealand', flag: '/flags/nz.svg', code: 'NZ', currency: 'nzd', regions: ['Auckland', 'Wellington', 'Christchurch'] },
  { name: 'South Africa', flag: '/flags/za.svg', code: 'ZA', currency: 'zar', regions: ['Nelspruit', 'Johannesburg', 'Cape Town', 'Durban', 'Pretoria'] },
  { name: 'Australia', flag: '/flags/au.svg', code: 'AU', currency: 'aud', regions: ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide'] },
]

export const VENUES: Venue[] = [
  // ── NEW ZEALAND ─────────────────────────────────────────
  {
    slug: 'auckland-albany',
    name: 'Pacific Padel Albany',
    region: 'Auckland',
    address: 'Albany Tennis Park, 325 Oteha Valley Road, Albany',
    isLive: true,
    lat: -36.72355, lng: 174.69998,
    courts: [
      { id: 'alb-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'alb-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'alb-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'alb-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
      { label: 'Changing rooms', icon: 'ti-shirt' },
      { label: 'Floodlit courts', icon: 'ti-bulb' },
      { label: 'Social events', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'auckland-merton',
    name: 'Pacific Padel Merton Road',
    region: 'Auckland',
    address: '69 Merton Road, St Johns, Auckland',
    isLive: true,
    lat: -36.8798, lng: 174.8424,
    courts: [
      { id: 'mrt-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'mrt-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'mrt-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'mrt-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Changing rooms', icon: 'ti-shirt' },
      { label: 'Floodlit courts', icon: 'ti-bulb' },
    ],
  },
  {
    slug: 'auckland-takapuna',
    name: 'Pacific Padel Takapuna',
    region: 'Auckland',
    address: '40 Anzac Street, Takapuna, Auckland 0622',
    isLive: true,
    lat: -36.78582, lng: 174.77284,
    courts: [
      { id: 'tak-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'tak-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'tak-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Beachfront location', icon: 'ti-bulb' },
      { label: 'Pro coaching', icon: 'ti-shirt' },
      { label: 'Social leagues', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'auckland-brownsbay',
    name: 'Indoor Padel Browns Bay',
    region: 'Auckland',
    address: '50 Anzac Road, Browns Bay, Auckland 0630',
    isLive: true,
    lat: -36.71759, lng: 174.7447,
    courts: [
      { id: 'bb-1', name: 'Court 1', type: 'Indoor (24/7)', isIndoor: true, x: 0, y: 0 },
    ],
    amenities: [
      { label: '24/7 access', icon: 'ti-bulb' },
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Equipment rental', icon: 'ti-tools' },
    ],
  },
  {
    slug: 'wellington',
    name: 'Padel House NZ',
    region: 'Wellington',
    address: '48a Kemp Street, Kilbirnie, Wellington',
    isLive: true,
    lat: -41.31748, lng: 174.7994,
    courts: [
      { id: 'wlg-1', name: 'Court 1', type: 'Glass-backed (Doubles)', isIndoor: true, x: 0, y: 0 },
      { id: 'wlg-2', name: 'Court 2', type: 'Glass-backed (Doubles)', isIndoor: true, x: 1, y: 0 },
      { id: 'wlg-3', name: 'Court 3', type: 'Glass-backed (Doubles)', isIndoor: true, x: 2, y: 0 },
      { id: 'wlg-4', name: 'Court 4', type: 'Glass-backed (Singles)', isIndoor: true, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Indoor — all weather', icon: 'ti-bulb' },
      { label: 'Clubhouse cafe', icon: 'ti-coffee' },
      { label: 'Changing rooms', icon: 'ti-shirt' },
      { label: 'Equipment hire', icon: 'ti-tools' },
    ],
  },
  {
    slug: 'christchurch',
    name: 'Pacific Padel Wilding Park',
    region: 'Christchurch',
    address: '111 Woodham Road, Linwood, Christchurch 8062',
    isLive: true,
    lat: -43.52406, lng: 172.66812,
    courts: [
      { id: 'chc-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'chc-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'chc-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'chc-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
      { label: 'Showers', icon: 'ti-shirt' },
    ],
  },

  // ── SOUTH AFRICA ────────────────────────────────────────
  // isLive is what the booking flow filters on, and its Country step only
  // appears while more than one country has a live venue -- so these sixteen
  // being live is also what puts South Africa in front of a player at all.
  // Turning them back off (isLive: false) collapses the flow to New Zealand
  // and takes the Country step away again on its own; nothing else to change.
  //
  // A venue with no courts rows in the database isn't a dead end here: the
  // venue step reads "Courts coming soon" and refuses the tap rather than
  // dropping the player into an empty calendar.

  // ── SOUTH AFRICA — NELSPRUIT ────────────────────────────
  {
    slug: 'nelspruit-play360',
    name: 'Play 360 Nelspruit',
    region: 'Nelspruit',
    address: '1692 Hermansburg Rd, Stonehenge, Mbombela 1211',
    isLive: true,
    lat: -25.45, lng: 30.96,
    courts: [
      { id: 'p360-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'p360-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
    ],
    amenities: [
      { label: 'Riverside setting', icon: 'ti-bulb' },
      { label: 'Friend Cafe nearby', icon: 'ti-coffee' },
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },
  {
    slug: 'nelspruit-padel24',
    name: 'Padel 24 Nelspruit',
    region: 'Nelspruit',
    address: 'LVCC, 1 Aurora Drive, Mbombela',
    isLive: true,
    lat: -25.49739, lng: 31.0073,
    courts: [
      { id: 'p24-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'p24-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'p24-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
      { label: 'Changing rooms', icon: 'ti-shirt' },
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },

  // ── SOUTH AFRICA — JOHANNESBURG ─────────────────────────
  {
    slug: 'jhb-africa-sandton',
    name: 'Africa Padel Sandton',
    region: 'Johannesburg',
    address: '181 Empire Place, Wierda Rd W, Sandhurst, Sandton',
    isLive: true,
    lat: -26.101, lng: 28.064,
    courts: [
      { id: 'aps-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'aps-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'aps-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'aps-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'aps-5', name: 'Court 5', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
      { id: 'aps-6', name: 'Court 6', type: 'Glass-backed', isIndoor: false, x: 2, y: 1 },
    ],
    amenities: [
      { label: 'Largest venue in Africa', icon: 'ti-bulb' },
      { label: 'Naked Coffee on site', icon: 'ti-coffee' },
      { label: 'No membership required', icon: 'ti-calendar' },
      { label: 'Pro coaching', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'jhb-rb-club',
    name: 'RB Club Johannesburg',
    region: 'Johannesburg',
    address: '5 Sunnyside Road, Birnam, Melrose Arch, Johannesburg',
    isLive: true,
    lat: -26.135, lng: 28.069,
    courts: [
      { id: 'rb-1', name: 'Court 1', type: 'Outdoor', isIndoor: false, x: 0, y: 0 },
      { id: 'rb-2', name: 'Court 2', type: 'Outdoor', isIndoor: false, x: 1, y: 0 },
      { id: 'rb-3', name: 'Court 3', type: 'Outdoor', isIndoor: false, x: 2, y: 0 },
      { id: 'rb-4', name: 'Court 4', type: 'Outdoor', isIndoor: false, x: 0, y: 1 },
      { id: 'rb-5', name: 'Court 5', type: 'Outdoor', isIndoor: false, x: 1, y: 1 },
      { id: 'rb-6', name: 'Court 6', type: 'Outdoor', isIndoor: false, x: 2, y: 1 },
      { id: 'rb-7', name: 'Court 7', type: 'Outdoor', isIndoor: false, x: 0, y: 2 },
      { id: 'rb-8', name: 'Court 8', type: 'Outdoor', isIndoor: false, x: 1, y: 2 },
    ],
    amenities: [
      { label: 'Restaurant on site', icon: 'ti-coffee' },
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
      { label: 'Outdoor gym', icon: 'ti-bulb' },
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Open 6am–10pm', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'jhb-clubpadel-pirates',
    name: 'ClubPadel Pirates',
    region: 'Johannesburg',
    address: '4 Cruden Bay Road, Greenside, Johannesburg',
    isLive: true,
    lat: -26.14573, lng: 28.01352,
    courts: [
      { id: 'cp-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'cp-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'cp-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'cp-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'cp-5', name: 'Court 5', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Historic sports club (1888)', icon: 'ti-bulb' },
      { label: 'Social leagues', icon: 'ti-calendar' },
      { label: 'Coaching available', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'jhb-africa-dunkeld',
    name: 'Africa Padel Dunkeld',
    region: 'Johannesburg',
    address: 'Dunkeld, Johannesburg',
    isLive: true,
    lat: -26.134, lng: 28.05,
    courts: [
      { id: 'apd-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'apd-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'apd-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'apd-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'apd-5', name: 'Court 5', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Restaurant on site', icon: 'ti-coffee' },
      { label: 'Sports viewing screen', icon: 'ti-bulb' },
      { label: 'Family friendly', icon: 'ti-calendar' },
    ],
  },

  // ── SOUTH AFRICA — CAPE TOWN ─────────────────────────────
  {
    slug: 'cpt-africa-campsbay',
    name: 'Africa Padel Camps Bay',
    region: 'Cape Town',
    address: 'The Rotunda, AF Keen Drive, Camps Bay, Cape Town',
    isLive: true,
    lat: -33.951, lng: 18.378,
    courts: [
      { id: 'apcb-1', name: 'Court 1', type: 'Indoor (Victorian dome)', isIndoor: true, x: 0, y: 0 },
      { id: 'apcb-2', name: 'Court 2', type: 'Outdoor (ocean view)', isIndoor: false, x: 1, y: 0 },
      { id: 'apcb-3', name: 'Court 3', type: 'Outdoor (ocean view)', isIndoor: false, x: 2, y: 0 },
      { id: 'apcb-4', name: 'Court 4', type: 'Outdoor (ocean view)', isIndoor: false, x: 0, y: 1 },
      { id: 'apcb-5', name: 'Court 5', type: 'Outdoor (ocean view)', isIndoor: false, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Ocean & mountain views', icon: 'ti-bulb' },
      { label: 'Restaurant on site', icon: 'ti-coffee' },
      { label: 'Kids playground', icon: 'ti-calendar' },
      { label: 'Indoor + outdoor courts', icon: 'ti-shirt' },
    ],
  },
  {
    slug: 'cpt-africa-claremont',
    name: 'Africa Padel Claremont',
    region: 'Cape Town',
    address: 'Herschel Close, Claremont, Cape Town',
    isLive: true,
    lat: -33.98504, lng: 18.46341,
    courts: [
      { id: 'apcl-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'apcl-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'apcl-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'apcl-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'apcl-5', name: 'Court 5', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
      { id: 'apcl-6', name: 'Court 6', type: 'Glass-backed', isIndoor: false, x: 2, y: 1 },
      { id: 'apcl-7', name: 'Court 7', type: 'Glass-backed', isIndoor: false, x: 0, y: 2 },
      { id: 'apcl-8', name: 'Court 8', type: 'Glass-backed', isIndoor: false, x: 1, y: 2 },
      { id: 'apcl-9', name: 'Court 9', type: 'Glass-backed', isIndoor: false, x: 2, y: 2 },
    ],
    amenities: [
      { label: 'Mountain views', icon: 'ti-bulb' },
      { label: 'Private lessons', icon: 'ti-shopping-bag' },
      { label: 'Near Cavendish Square', icon: 'ti-parking' },
    ],
  },
  {
    slug: 'cpt-atlantic-padel',
    name: 'Atlantic Padel',
    region: 'Cape Town',
    address: '1 Donkin Avenue, Table View, Cape Town',
    isLive: true,
    lat: -33.82793, lng: 18.49135,
    courts: [
      { id: 'ap-1', name: 'Court 1', type: 'Crystal (panoramic)', isIndoor: false, x: 0, y: 0 },
      { id: 'ap-2', name: 'Court 2', type: 'Crystal (panoramic)', isIndoor: false, x: 1, y: 0 },
      { id: 'ap-3', name: 'Court 3', type: 'Crystal (panoramic)', isIndoor: false, x: 2, y: 0 },
      { id: 'ap-4', name: 'Court 4', type: 'Crystal (panoramic)', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Table Mountain views', icon: 'ti-bulb' },
      { label: 'Coffee shop + pizza', icon: 'ti-coffee' },
      { label: 'Tournaments + leagues', icon: 'ti-calendar' },
      { label: 'Spanish crystal courts', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'cpt-rb-club',
    name: 'RB Club Cape Town',
    region: 'Cape Town',
    address: 'Cape Town',
    isLive: true,
    lat: -33.9249, lng: 18.4241, approx: true,
    courts: [
      { id: 'rbct-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'rbct-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'rbct-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'rbct-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-bulb' },
      { label: 'Restaurant on site', icon: 'ti-coffee' },
      { label: 'Open 6am–10pm', icon: 'ti-calendar' },
    ],
  },

  // ── SOUTH AFRICA — DURBAN ────────────────────────────────
  {
    slug: 'dbn-africa-ballito',
    name: 'Africa Padel Ballito',
    region: 'Durban',
    address: 'Ballito, KwaZulu-Natal',
    isLive: true,
    lat: -29.539, lng: 31.214,
    courts: [
      { id: 'apb-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'apb-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'apb-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Cafe on site', icon: 'ti-coffee' },
      { label: 'Coaching available', icon: 'ti-shopping-bag' },
      { label: 'Social leagues', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'dbn-padel-nation',
    name: 'Padel Nation Umhlanga',
    region: 'Durban',
    address: 'Umhlanga, Durban, KwaZulu-Natal',
    isLive: true,
    lat: -29.726, lng: 31.082,
    courts: [
      { id: 'pn-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'pn-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'pn-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Beachside location', icon: 'ti-bulb' },
      { label: 'Pro coaching', icon: 'ti-shopping-bag' },
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },
  {
    slug: 'dbn-gayle-hillcrest',
    name: 'Gayle Padel Hillcrest',
    region: 'Durban',
    address: 'Hillcrest, Durban, KwaZulu-Natal',
    isLive: true,
    lat: -29.781, lng: 30.764,
    courts: [
      { id: 'gph-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'gph-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'gph-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'gph-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Coaching available', icon: 'ti-shopping-bag' },
      { label: 'Social leagues', icon: 'ti-calendar' },
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },

  // ── SOUTH AFRICA — PRETORIA ──────────────────────────────
  {
    slug: 'pta-africa-olympus',
    name: 'Africa Padel Olympus',
    region: 'Pretoria',
    address: 'Olympus, Pretoria, Gauteng',
    isLive: true,
    lat: -25.79, lng: 28.37,
    courts: [
      { id: 'apo-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'apo-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'apo-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'apo-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'apo-5', name: 'Court 5', type: 'Covered (Campotek roof)', isIndoor: true, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
      { label: 'Restaurant on site', icon: 'ti-coffee' },
      { label: 'Next to Planet Fitness', icon: 'ti-bulb' },
      { label: 'Covered court', icon: 'ti-shirt' },
    ],
  },
  {
    slug: 'pta-africa-brooklyn',
    name: 'Africa Padel Brooklyn',
    region: 'Pretoria',
    address: 'Brooklyn, Pretoria, Gauteng',
    isLive: true,
    lat: -25.76, lng: 28.24,
    courts: [
      { id: 'apbk-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'apbk-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'apbk-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'apbk-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
      { id: 'apbk-5', name: 'Court 5', type: 'Glass-backed', isIndoor: false, x: 1, y: 1 },
      { id: 'apbk-6', name: 'Court 6', type: 'Glass-backed', isIndoor: false, x: 2, y: 1 },
    ],
    amenities: [
      { label: 'Brand new courts', icon: 'ti-bulb' },
      { label: 'Coaching available', icon: 'ti-shopping-bag' },
      { label: 'Social leagues', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'pta-balwin-waterfall',
    name: 'Balwin Padel Waterfall City',
    region: 'Pretoria',
    address: 'Munyaka Drive, Munyaka Waterfall City, Johannesburg 3610',
    isLive: true,
    lat: -26.021, lng: 28.103,
    courts: [
      { id: 'bpw-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'bpw-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'bpw-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'bpw-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'bpw-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'FIP tournament venue', icon: 'ti-bulb' },
      { label: '10 total courts', icon: 'ti-calendar' },
      { label: 'Indoor facility', icon: 'ti-shirt' },
    ],
  },

  // ── AUSTRALIA ────────────────────────────────────────────
  // Live for the same reason South Africa is: isLive is what puts a country in
  // front of a player, and the Country step needs more than one. These are
  // real clubs, listed with a street address and a court count that each have a
  // source -- where sources disagreed on a count or on indoor/outdoor, the venue
  // is left out rather than guessed at. None of them is bookable until its
  // courts exist in the Courts tab; until then the venue step says "Courts
  // coming soon" and refuses the tap.

  // ── AUSTRALIA — SYDNEY ──────────────────────────────────
  {
    slug: 'syd-racquet-club',
    name: 'Sydney Racquet Club',
    region: 'Sydney',
    address: '17 Park Road North, Moore Park, Sydney NSW 2021',
    isLive: true,
    lat: -33.89316, lng: 151.22528,
    courts: [
      { id: 'src-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'src-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'src-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Bar on site', icon: 'ti-coffee' },
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
      { label: 'Floodlit courts', icon: 'ti-bulb' },
    ],
  },
  {
    slug: 'syd-tribe-padel',
    name: 'Tribe Padel & Wellness',
    region: 'Sydney',
    address: '16/18 Epping Road, North Ryde, Sydney NSW 2113',
    isLive: true,
    lat: -33.79463, lng: 151.13367,
    courts: [
      { id: 'tpw-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'tpw-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'tpw-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'tpw-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Wellness hub', icon: 'ti-bulb' },
      { label: 'Ice baths & sauna', icon: 'ti-shirt' },
    ],
  },
  {
    slug: 'syd-indoor-padel-alexandria',
    name: 'Indoor Padel Australia Alexandria',
    region: 'Sydney',
    address: "85 O'Riordan Street, Alexandria, Sydney NSW 2015",
    isLive: true,
    lat: -33.91865, lng: 151.19151,
    courts: [
      { id: 'ipa-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'ipa-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'ipa-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'ipa-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'ipa-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
      { id: 'ipa-6', name: 'Court 6', type: 'Indoor', isIndoor: true, x: 2, y: 1 },
      { id: 'ipa-7', name: 'Court 7', type: 'Indoor', isIndoor: true, x: 0, y: 2 },
      { id: 'ipa-8', name: 'Court 8', type: 'Indoor', isIndoor: true, x: 1, y: 2 },
      { id: 'ipa-9', name: 'Court 9', type: 'Outdoor', isIndoor: false, x: 2, y: 2 },
      { id: 'ipa-10', name: 'Court 10', type: 'Outdoor', isIndoor: false, x: 0, y: 3 },
    ],
    amenities: [
      { label: '8 indoor + 2 outdoor', icon: 'ti-shirt' },
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
    ],
  },

  {
    slug: 'syd-indoor-padel-cromer',
    name: 'Indoor Padel Cromer',
    region: 'Sydney',
    address: 'Warehouse 2, 4 Inman Rd, Cromer NSW',
    isLive: true,
    lat: -33.73807, lng: 151.28611,
    courts: [
      { id: 'crm-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'crm-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'crm-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'crm-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'syd-padel-club-aus',
    name: 'Padel Club Aus North Rocks',
    region: 'Sydney',
    address: 'Unit D, 21 Loyalty Road, North Rocks NSW 2151',
    isLive: true,
    lat: -33.77495, lng: 151.00942,
    courts: [
      { id: 'nrk-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'nrk-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'nrk-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'nrk-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'nrk-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
      { id: 'nrk-6', name: 'Court 6', type: 'Indoor', isIndoor: true, x: 2, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'syd-play-nation',
    name: 'Play Nation Smeaton Grange',
    region: 'Sydney',
    address: '72 Topham Road, Smeaton Grange NSW 2567',
    isLive: true,
    lat: -34.03599, lng: 150.75512,
    courts: [
      { id: 'smg-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'smg-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'smg-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'smg-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'smg-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
      { id: 'smg-6', name: 'Court 6', type: 'Indoor', isIndoor: true, x: 2, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'syd-racqueteer',
    name: 'Racqueteer Lidcombe',
    region: 'Sydney',
    address: '10 Carter Street, Lidcombe NSW 2141',
    isLive: true,
    lat: -33.8525, lng: 151.06034,
    courts: [
      { id: 'lid-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'lid-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'lid-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'lid-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'lid-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
      { id: 'lid-6', name: 'Court 6', type: 'Indoor', isIndoor: true, x: 2, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'syd-padel-spot-minto',
    name: 'Padel Spot Minto',
    region: 'Sydney',
    address: '5 Saggart Field Road, Minto NSW 2566',
    isLive: true,
    lat: -34.0242, lng: 150.837,
    courts: [
      { id: 'mnt-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'mnt-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'mnt-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'mnt-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'mnt-5', name: 'Court 5', type: 'Indoor singles', isIndoor: true, x: 1, y: 1 },
      { id: 'mnt-6', name: 'Court 6', type: 'Indoor singles', isIndoor: true, x: 2, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
      { label: '4 doubles and 2 singles courts', icon: 'ti-bulb' },
    ],
  },
  {
    slug: 'syd-sidewall-social',
    name: 'Sidewall Social',
    region: 'Sydney',
    address: 'Unit B2, 20-28 Carrington Road, Marrickville NSW 2204',
    isLive: true,
    lat: -33.91798, lng: 151.15673,
    courts: [
      { id: 'swm-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'swm-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'swm-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'swm-4', name: 'Court 4', type: 'Indoor singles', isIndoor: true, x: 0, y: 1 },
      { id: 'swm-5', name: 'Court 5', type: 'Indoor singles', isIndoor: true, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
      { label: '3 doubles and 2 singles courts', icon: 'ti-bulb' },
      { label: 'Coaching, competitions and social play', icon: 'ti-bulb' },
    ],
  },
  {
    slug: 'syd-padel-point-bankstown',
    name: 'Padel Point Bankstown',
    region: 'Sydney',
    address: 'Starkie Drive, Bankstown Aerodrome NSW 2200',
    isLive: true,
    lat: -33.92755, lng: 150.98104,
    courts: [
      { id: 'bnk-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'bnk-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'bnk-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'bnk-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
    ],
  },

  // ── AUSTRALIA — MELBOURNE ────────────────────────────────
  {
    slug: 'mel-recess-padel',
    name: 'Recess Padel Club',
    region: 'Melbourne',
    address: '17 Rocklea Drive, Port Melbourne, VIC 3207',
    isLive: true,
    lat: -37.83011, lng: 144.92102,
    courts: [
      { id: 'rpc-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'rpc-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'rpc-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'rpc-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'rpc-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
      { id: 'rpc-6', name: 'Court 6', type: 'Indoor', isIndoor: true, x: 2, y: 1 },
      { id: 'rpc-7', name: 'Court 7', type: 'Indoor', isIndoor: true, x: 0, y: 2 },
    ],
    amenities: [
      { label: '7 indoor courts', icon: 'ti-shirt' },
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'mel-g4p-docklands',
    name: 'G4P Docklands',
    region: 'Melbourne',
    address: '194-206 Lorimer Street, Docklands, VIC 3008',
    isLive: true,
    lat: -37.82402, lng: 144.94181,
    courts: [
      { id: 'g4d-1', name: 'Court 1', type: 'Covered outdoor', isIndoor: false, x: 0, y: 0 },
      { id: 'g4d-2', name: 'Court 2', type: 'Covered outdoor', isIndoor: false, x: 1, y: 0 },
      { id: 'g4d-3', name: 'Court 3', type: 'Covered outdoor', isIndoor: false, x: 2, y: 0 },
      { id: 'g4d-4', name: 'Court 4', type: 'Covered outdoor', isIndoor: false, x: 0, y: 1 },
      { id: 'g4d-5', name: 'Court 5', type: 'Covered outdoor', isIndoor: false, x: 1, y: 1 },
      { id: 'g4d-6', name: 'Court 6', type: 'Covered outdoor', isIndoor: false, x: 2, y: 1 },
      { id: 'g4d-7', name: 'Court 7', type: 'Covered outdoor', isIndoor: false, x: 0, y: 2 },
    ],
    amenities: [
      { label: '7 covered courts', icon: 'ti-shirt' },
      { label: 'City skyline views', icon: 'ti-bulb' },
    ],
  },
  {
    slug: 'mel-crown-racquet-club',
    name: 'Crown Racquet Club',
    region: 'Melbourne',
    address: '8 Whiteman Street, Southbank, VIC 3006',
    isLive: true,
    lat: -37.82333, lng: 144.95829,
    courts: [
      { id: 'crc-1', name: 'Court 1', type: 'Panoramic outdoor', isIndoor: false, x: 0, y: 0 },
      { id: 'crc-2', name: 'Court 2', type: 'Panoramic outdoor', isIndoor: false, x: 1, y: 0 },
    ],
    amenities: [
      { label: 'Grey Goose bar', icon: 'ti-coffee' },
      { label: 'Yarra riverfront', icon: 'ti-bulb' },
    ],
  },
  {
    slug: 'mel-ipadel',
    name: 'iPadel Melbourne',
    region: 'Melbourne',
    address: '38 Newlands Road, Reservoir, VIC 3073',
    isLive: true,
    lat: -37.71958, lng: 144.97983,
    courts: [
      { id: 'ipm-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'ipm-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'ipm-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'ipm-4', name: 'Court 4', type: 'Outdoor', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Indoor + outdoor', icon: 'ti-shirt' },
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },

  {
    slug: 'mel-g4p-port-melbourne',
    name: 'G4P Port Melbourne',
    region: 'Melbourne',
    address: '437 Plummer Street, Port Melbourne VIC 3207',
    isLive: true,
    lat: -37.83204, lng: 144.92612,
    courts: [
      { id: 'g4pp-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'g4pp-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'g4pp-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'g4pp-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'g4pp-5', name: 'Court 5', type: 'Indoor', isIndoor: true, x: 1, y: 1 },
      { id: 'g4pp-6', name: 'Court 6', type: 'Indoor', isIndoor: true, x: 2, y: 1 },
      { id: 'g4pp-7', name: 'Court 7', type: 'Indoor', isIndoor: true, x: 0, y: 2 },
      { id: 'g4pp-8', name: 'Court 8', type: 'Indoor', isIndoor: true, x: 1, y: 2 },
      { id: 'g4pp-9', name: 'Court 9', type: 'Indoor', isIndoor: true, x: 2, y: 2 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
    ],
  },
  {
    slug: 'mel-nordic-padel',
    name: 'Nordic Padel Tullamarine',
    region: 'Melbourne',
    address: '2/10-12 Carrick Drive, Tullamarine VIC 3043',
    isLive: true,
    lat: -37.69948, lng: 144.88697,
    courts: [
      { id: 'ndc-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'ndc-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'ndc-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'ndc-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
      { id: 'ndc-5', name: 'Court 5', type: 'Indoor singles', isIndoor: true, x: 1, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
      { label: '4 doubles and 1 singles court', icon: 'ti-bulb' },
    ],
  },

  // ── AUSTRALIA — BRISBANE ─────────────────────────────────
  {
    slug: 'bri-padel-the-gap',
    name: 'Padel Brisbane The Gap',
    region: 'Brisbane',
    address: '200 Settlement Road, The Gap, QLD 4061',
    isLive: true,
    lat: -27.43084, lng: 152.94272,
    courts: [
      { id: 'pbg-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'pbg-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'pbg-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'pbg-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
      { label: 'Floodlit courts', icon: 'ti-bulb' },
    ],
  },

  // ── AUSTRALIA — PERTH ────────────────────────────────────
  {
    slug: 'per-padel-perth-reabold',
    name: 'Padel Perth Reabold',
    region: 'Perth',
    address: 'Reabold, Perth WA',
    isLive: true,
    lat: -31.938, lng: 115.787,
    courts: [
      { id: 'ppr-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'ppr-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'ppr-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },
  {
    slug: 'per-padelwest',
    name: 'Padelwest',
    region: 'Perth',
    address: 'Canning Highway & Stock Road, Perth WA',
    isLive: true,
    lat: -32.028, lng: 115.787,
    courts: [
      { id: 'pwt-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'pwt-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
    ],
    amenities: [
      { label: 'Free parking', icon: 'ti-parking' },
    ],
  },
  {
    slug: 'per-west-coast-padel',
    name: 'West Coast Padel',
    region: 'Perth',
    address: 'Perth WA',
    isLive: true,
    lat: -31.9523, lng: 115.8613, approx: true,
    courts: [
      { id: 'wcp-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'wcp-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'wcp-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
    ],
    amenities: [
      { label: 'Coaching available', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'per-padel-crush',
    name: 'Padel Crush',
    region: 'Perth',
    address: 'Perth WA',
    isLive: true,
    lat: -31.9523, lng: 115.8613, approx: true,
    courts: [
      { id: 'pcu-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'pcu-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'pcu-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'pcu-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Pro shop', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'per-padel360',
    name: 'Padel360',
    region: 'Perth',
    address: 'Perth WA',
    isLive: true,
    lat: -31.9523, lng: 115.8613, approx: true,
    courts: [
      { id: 'p360p-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'p360p-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'p360p-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'p360p-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Coaching available', icon: 'ti-shopping-bag' },
    ],
  },
  {
    slug: 'per-padel-kennedy-bay',
    name: 'Padel Kennedy Bay',
    region: 'Perth',
    address: 'Kennedy Bay, Perth WA',
    isLive: true,
    lat: -32.384, lng: 115.74,
    courts: [
      { id: 'pkb-1', name: 'Court 1', type: 'Glass-backed', isIndoor: false, x: 0, y: 0 },
      { id: 'pkb-2', name: 'Court 2', type: 'Glass-backed', isIndoor: false, x: 1, y: 0 },
      { id: 'pkb-3', name: 'Court 3', type: 'Glass-backed', isIndoor: false, x: 2, y: 0 },
      { id: 'pkb-4', name: 'Court 4', type: 'Glass-backed', isIndoor: false, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Waterfront location', icon: 'ti-bulb' },
    ],
  },

  // ── AUSTRALIA — ADELAIDE ─────────────────────────────────
  {
    slug: 'adl-padel-fit',
    name: 'Padel Fit Thebarton',
    region: 'Adelaide',
    address: '8 Light Terrace, Thebarton SA 5031',
    isLive: true,
    lat: -34.91742, lng: 138.57466,
    courts: [
      { id: 'pft-1', name: 'Court 1', type: 'Indoor', isIndoor: true, x: 0, y: 0 },
      { id: 'pft-2', name: 'Court 2', type: 'Indoor', isIndoor: true, x: 1, y: 0 },
      { id: 'pft-3', name: 'Court 3', type: 'Indoor', isIndoor: true, x: 2, y: 0 },
      { id: 'pft-4', name: 'Court 4', type: 'Indoor', isIndoor: true, x: 0, y: 1 },
    ],
    amenities: [
      { label: 'Indoor courts', icon: 'ti-calendar' },
      { label: 'Coaching', icon: 'ti-bulb' },
      { label: 'Pro shop and demo rackets', icon: 'ti-shopping-bag' },
    ],
  },
]

// A club's name where there isn't room for all of it: "Pacific Padel Browns Bay" is "Browns Bay". A name that is only
// itself ("Padel House NZ", "Recess Padel Club") stays whole.
export const shortClub = (name: string): string => name.replace(/^\S+ Padel (?=[A-Z])(?!Club\b)/, '')

export function getVenue(slug: string): Venue {
  return VENUES.find(v => v.slug === slug) ?? VENUES[0]
}

// ── New clubs ─────────────────────────────────────────────
// Clubs approved from "Start a club" requests are saved in the database (new_clubs, database update 063), not typed
// in above. Each app update copies them into new-clubs.json (scripts/new-clubs.mjs runs before the build) and they
// are added to the lists here, so the whole app knows them. Between updates, the server tops up from the database
// (lib/clubs-sync.ts) and passes them to phones (components/ClubsRegistry.tsx), so a club approved a minute ago works.

export type NewClub = { slug: string; name: string; country: string; region: string; address: string; courts: number }
const BUILT_IN = new Set(VENUES.map(v => v.slug))

// Add (or update) new clubs in VENUES, and their city in COUNTRIES. A built-in club is never replaced, and a club in a
// country PadelTech isn't in is skipped. Safe to call again with the same clubs.
export function addClubs(rows: NewClub[] | null | undefined): void {
  for (const r of rows ?? []) {
    if (!r?.slug || !r.name || BUILT_IN.has(r.slug)) continue
    const country = COUNTRIES.find(c => c.name === r.country)
    if (!country || !r.region) continue
    if (!country.regions.includes(r.region)) country.regions.push(r.region)
    const n = Math.max(0, Math.min(40, Math.floor(Number(r.courts) || 0)))
    const venue: Venue = {
      slug: r.slug, name: r.name, region: r.region, address: r.address || r.region, isLive: false,
      courts: Array.from({ length: n }, (_, i) => ({ id: `${r.slug}-${i + 1}`, name: `Court ${i + 1}`, type: 'Doubles', isIndoor: true, x: i % 3, y: Math.floor(i / 3) })),
      amenities: [],
    }
    const at = VENUES.findIndex(v => v.slug === r.slug)
    if (at >= 0) VENUES[at] = venue
    else VENUES.push(venue)
  }
}
export const isBuiltInClub = (slug: string): boolean => BUILT_IN.has(slug)

// The full, current list of new clubs (from the database): adds them, and drops any new club no longer there.
export function setNewClubs(rows: NewClub[] | null | undefined): void {
  const keep = new Set((rows ?? []).map(r => r?.slug))
  for (let i = VENUES.length - 1; i >= 0; i--) if (!BUILT_IN.has(VENUES[i].slug) && !keep.has(VENUES[i].slug)) VENUES.splice(i, 1)
  addClubs(rows)
}

// The country a city is in (a new club's city is added to its country above).
export const countryOfRegion = (region: string | null | undefined): string | null =>
  (region && COUNTRIES.find(c => c.regions.includes(region))?.name) || null

addClubs(NEW_CLUBS_AT_BUILD as NewClub[])
