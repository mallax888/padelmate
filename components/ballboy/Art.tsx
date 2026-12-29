// Ball Boy himself and the six tiles, as files in public/ball-boy.
import type { Kind, Status } from '@/lib/ball-boy'

export type Mood = 'hi' | 'on' | 'ok'
export const moodFor = (s: Status): Mood => (s === 'sorted' ? 'ok' : s === 'on_it' ? 'on' : 'hi')
/* eslint-disable @next/next/no-img-element */
// All of him where there's room (with his racket once something is sorted), and just his head where he's small.
export const Boy = ({ mood = 'hi', size }: { mood?: Mood; size: number }) => <img src={`/ball-boy/${size < 60 ? 'head' : mood === 'ok' ? 'boy-racket' : 'boy'}.webp`} alt="" width={size} height={size} className="shrink-0" style={{ maxWidth: 'none' }} data-testid="boy" data-mood={mood} />
// The drawing has a small margin for its shadow; pull it back so the square lines up with the words.
export const Tile = ({ kind, size }: { kind: Kind; size: number }) => <img src={`/ball-boy/tile-${kind}.svg`} alt="" width={size} height={size} className="shrink-0" style={{ marginLeft: -size / 12 }} draggable={false} />
