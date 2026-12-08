'use client'
// Hands the phone the clubs approved since this copy of the app was built (see the end of lib/venues.ts), before
// anything on the page reads the club list. Renders nothing.
import { setNewClubs, type NewClub } from '@/lib/venues'

export default function ClubsRegistry({ clubs }: { clubs: NewClub[] | null }) {
  if (clubs) setNewClubs(clubs) // null: the server couldn't read them, so keep what this copy of the app has
  return null
}
