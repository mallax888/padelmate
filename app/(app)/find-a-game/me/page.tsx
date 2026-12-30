import { redirect } from 'next/navigation'

// Tapping the times you're free is gone: Play lists the open games instead. Old links and alerts land there.
export default function FindMePage() {
  redirect('/find-a-game')
}
