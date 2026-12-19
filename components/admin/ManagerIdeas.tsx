// Ideas for a manager: the five starter ideas, each with "Suggest to owner". No prices, takings or price ideas.
import PageTitle from '@/components/ui/PageTitle'
import ClubPicker from '@/components/ui/ClubPicker'
import StarterIdeas from '@/components/admin/StarterIdeas'
import type { IdeaKind } from '@/lib/ideas'

export default function ManagerIdeas({ clubs, venueSlug, clubName, sign, runningKinds, waiting, ready }: {
  clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; sign: string
  runningKinds: IdeaKind[]; waiting: { kind: IdeaKind; by: string | null }[]; ready: boolean
}) {
  return (
    <div className="w-full max-w-[1100px]" data-testid="manager-ideas">
      <PageTitle sub={`Spot something that would help ${clubName}? Suggest it and the investor decides.`}>Ideas</PageTitle>
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venueSlug} hrefPrefix="/admin/suggestions?venue=" />}
      <StarterIdeas mode="manager" venueSlug={venueSlug} sign={sign} price={null} running={[]} runningKinds={runningKinds} waiting={waiting} ready={ready} />
      <p className="note-under ml-0.5">Prices and credit change only when the investor says yes.</p>
    </div>
  )
}
