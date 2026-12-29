import Link from 'next/link'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { myJob } from '@/lib/ball-boy-server'
import JobStatus from '@/components/ballboy/JobStatus'

export const metadata = { title: 'Ball Boy' }
export const dynamic = 'force-dynamic'

export default async function JobPage({ params }: { params: { id: string } }) {
  const { data: { session } } = await createServerClient().auth.getSession()
  const job = await myJob(createAdminClient() as any, session!.user.id, params.id)
  if (!job) return (
    <div className="max-w-[640px] mx-auto text-center py-10" data-testid="bb-gone">
      <h1 className="text-[22px] font-black" style={{ border: 'none', padding: 0 }}>That can’t be found</h1>
      <Link href="/ball-boy" className="btn-main btn-main-lime mt-5 inline-flex" style={{ borderRadius: 16 }}>Back to Ball Boy</Link>
    </div>
  )
  return <JobStatus job={job} />
}
