import ScoreMatch from '@/components/live/ScoreMatch'

export const metadata = { title: 'Score the court' }

// The court's scoring phone for one match (tap or voice). Who may score is checked by the live score API.
export default function ScorePage({ params }: { params: { id: string; matchId: string } }) {
  return <ScoreMatch tournamentId={params.id} matchId={params.matchId} />
}
