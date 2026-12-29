// Badges on a player's profile: milestones earned just by playing. Pure rules; the games come from
// lib/games-played-server.ts (playerGameList). Each badge is either earned (with the date) or shows how far to go.
export type PlayedGame = { date: string; start: string; venue: string; others: string[] }
export type Badge = { key: string; icon: 'ball' | 'grid' | 'trophy' | 'sun' | 'people' | 'compass' | 'repeat' | 'medal' | 'crown'; name: string; earnedOn: string | null; progress: string; /** How far along, 0 to 1. */ at: number }

const isoWeek = (d: string) => { // Monday-based week number since 1970, for "weeks in a row"
  const t = Date.parse(d + 'T12:00:00Z') / 86400000
  return Math.floor((t + 3) / 7)
}
const left = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} to go`

export function badgesFor(games: PlayedGame[], firstWinOn: string | null): Badge[] {
  const g = [...games].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const nth = (n: number) => (g.length >= n ? g[n - 1].date : null)
  const count = (n: number, key: string, icon: Badge['icon'], name: string): Badge =>
    ({ key, icon, name, earnedOn: nth(n), progress: left(n - g.length, 'game'), at: Math.min(1, g.length / n) })

  // Early bird: the 5th game that started before 8am.
  const early = g.filter(x => x.start < '08:00')
  // Social: the game where they reached 10 different people played with.
  const met = new Set<string>(); let socialOn: string | null = null
  for (const x of g) { x.others.forEach(o => met.add(o)); if (!socialOn && met.size >= 10) socialOn = x.date }
  // Explorer: the game at their 3rd different club.
  const clubs = new Set<string>(); let explorerOn: string | null = null
  for (const x of g) { clubs.add(x.venue); if (!explorerOn && clubs.size >= 3) explorerOn = x.date }
  // Regular: a game in 4 weeks in a row.
  let run = 0, best = 0, prev: number | null = null, regularOn: string | null = null
  for (const x of g) {
    const w = isoWeek(x.date)
    if (w === prev) continue
    run = prev !== null && w === prev + 1 ? run + 1 : 1
    prev = w; best = Math.max(best, run)
    if (!regularOn && run >= 4) regularOn = x.date
  }

  return [
    count(1, 'first', 'ball', 'First game'),
    count(10, 'ten', 'grid', '10 games'),
    { key: 'win', icon: 'trophy', name: 'First win', earnedOn: firstWinOn, progress: 'Win a match', at: firstWinOn ? 1 : 0 },
    { key: 'early', icon: 'sun', name: 'Early bird', earnedOn: early.length >= 5 ? early[4].date : null, progress: `${Math.min(5, early.length)} of 5 before 8 am`, at: Math.min(1, early.length / 5) },
    { key: 'social', icon: 'people', name: 'Social', earnedOn: socialOn, progress: `${Math.min(10, met.size)} of 10 people`, at: Math.min(1, met.size / 10) },
    { key: 'explorer', icon: 'compass', name: 'Explorer', earnedOn: explorerOn, progress: `${Math.min(3, clubs.size)} of 3 clubs`, at: Math.min(1, clubs.size / 3) },
    { key: 'regular', icon: 'repeat', name: 'Regular', earnedOn: regularOn, progress: `${Math.min(4, best)} of 4 weeks in a row`, at: Math.min(1, best / 4) },
    count(50, 'fifty', 'medal', '50 games'),
    count(100, 'hundred', 'crown', '100 games'),
  ]
}
