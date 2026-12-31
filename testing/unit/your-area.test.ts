import assert from 'node:assert/strict'
import { areaFor, citiesFirst, cityKm, gameCountries, inCountries, inYourCountry, NO_AREA } from '../../lib/your-area'
import { currencyForRegion, currencyForVenueSlug } from '../../lib/currency'
import { COUNTRIES, VENUES } from '../../lib/venues'

// Your area: the home club decides it; otherwise the city and country the phone connects from.
const home = areaFor({ homeSlug: 'wellington', ipCountry: 'ZA', ipCity: 'Durban' })
assert.deepEqual([home.country, home.city, home.from], ['New Zealand', 'Wellington', 'home'], 'the home club wins over the connection')
const byName = areaFor({ ipCountry: 'nz', ipCity: 'Auckland' })
assert.deepEqual([byName.country, byName.city, byName.from], ['New Zealand', 'Auckland', 'connection'])
const suburb = areaFor({ ipCountry: 'NZ', ipCity: 'Lower Hutt', ipLat: -41.21, ipLng: 174.9 })
assert.equal(suburb.city, 'Wellington', 'a town that is not one of our cities: the city of the nearest club')
const sa = areaFor({ ipCountry: 'ZA', ipCity: 'Sandton', ipLat: -26.1, ipLng: 28.05 })
assert.deepEqual([sa.country, sa.city], ['South Africa', 'Johannesburg'])
assert.deepEqual(areaFor({ ipCountry: 'GB', ipCity: 'London' }), NO_AREA, 'a country with no clubs: no area, so nothing is hidden')
assert.deepEqual(areaFor({}), NO_AREA)

// Cities: yours first, then by distance
assert.deepEqual(citiesFirst(['Auckland', 'Wellington', 'Christchurch'], suburb), ['Wellington', 'Christchurch', 'Auckland'].sort((a, b) => a === 'Wellington' ? -1 : b === 'Wellington' ? 1 : (cityKm(a, suburb)! - cityKm(b, suburb)!)))
assert.equal(citiesFirst(['Auckland', 'Wellington', 'Christchurch'], byName)[0], 'Auckland')
const km = cityKm('Christchurch', byName)
assert.ok(km! > 600 && km! < 900, `Auckland to Christchurch is about 760 km (got ${km})`)
assert.equal(cityKm('Auckland', NO_AREA), null)
assert.equal(inYourCountry('Cape Town', byName), false); assert.equal(inYourCountry('Wellington', byName), true); assert.equal(inYourCountry('Cape Town', NO_AREA), true)

// Each country carries its money
assert.equal(currencyForRegion('Auckland'), 'nzd'); assert.equal(currencyForRegion('Johannesburg'), 'zar'); assert.equal(currencyForRegion('Sydney'), 'aud')
assert.equal(currencyForVenueSlug('cpt-africa-campsbay'), 'zar')
for (const c of COUNTRIES) assert.ok(/^[A-Z]{2}$/.test(c.code) && ['nzd', 'aud', 'zar'].includes(c.currency), `${c.name} has a code and a currency`)
// Open games: your country, plus the one you're in; nothing hidden when neither is known
assert.deepEqual(gameCountries('wellington', 'ZA'), ['New Zealand', 'South Africa'], 'a New Zealander travelling sees both')
assert.deepEqual(gameCountries('wellington', 'NZ'), ['New Zealand'])
assert.deepEqual(gameCountries(null, 'GB'), [])
const saClub = VENUES.find(v => COUNTRIES.find(c => c.name === 'South Africa')!.regions.includes(v.region))!.slug
assert.equal(inCountries(saClub, ['New Zealand']), false)
assert.equal(inCountries('auckland-takapuna', ['New Zealand']), true)
assert.equal(inCountries(saClub, []), true, 'not known: nothing hidden')

console.log('your area: all good')
