import NotFoundCard from '@/components/ui/NotFoundCard'
import FixTypedAddress from '@/components/ui/FixTypedAddress'

export const metadata = { title: 'Page not found | PadelTech' }

// Any link that leads nowhere.
export default function NotFound() {
  return (
    <>
    <FixTypedAddress />
    <NotFoundCard icon="compass" kicker="Page not found" title="We couldn't find that page"
      text="The link may be old or mistyped. Let's get you back on court." action={{ label: 'Find a club', href: '/book' }} />
    </>
  )
}
