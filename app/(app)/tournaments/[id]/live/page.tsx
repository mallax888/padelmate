import LiveBoard from '@/components/live/LiveBoard'

export const metadata = { title: 'Live leaderboard' }

// Everyone follows an Americano or Mexicano here: leaderboard with who moved, courts with live scores, past rounds.
export default function LivePage({ params }: { params: { id: string } }) {
  return <LiveBoard tournamentId={params.id} />
}
