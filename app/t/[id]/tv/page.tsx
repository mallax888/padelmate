import LiveBoard from '@/components/live/LiveBoard'

export const metadata = { title: 'Live · PadelTech' }
export const dynamic = 'force-dynamic'

// The club TV: open this link on the screen by the courts. Public like the share link (first names, scores only).
export default function TvPage({ params }: { params: { id: string } }) {
  return <LiveBoard tournamentId={params.id} tv />
}
