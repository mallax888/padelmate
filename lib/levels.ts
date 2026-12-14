// Player levels from games played (Players list): Bronze at 5 games, Silver at 15, Gold at 50, Platinum at 100.
export type Level = { name: 'Bronze' | 'Silver' | 'Gold' | 'Platinum'; from: number; dot: string; text: string; textDark: string }
export const LEVELS: Level[] = [
  { name: 'Bronze', from: 5, dot: '#b87a45', text: '#8a4b14', textDark: '#e3a774' },
  { name: 'Silver', from: 15, dot: '#98a3af', text: '#4a5663', textDark: '#c3ccd6' },
  { name: 'Gold', from: 50, dot: '#d9a514', text: '#8a6400', textDark: '#f2c94c' },
  { name: 'Platinum', from: 100, dot: '#5b86e8', text: '#2f5fb8', textDark: '#9cc2ff' },
]
export const levelFor = (games: number): Level | null => [...LEVELS].reverse().find(l => games >= l.from) ?? null
export const nextLevel = (games: number): Level | null => LEVELS.find(l => games < l.from) ?? null
