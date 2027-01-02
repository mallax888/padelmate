import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { listChats } from '@/lib/chat-server'
import PageTitle from '@/components/ui/PageTitle'
import ChatList from '@/components/chat/ChatList'

export const metadata = { title: 'Chats' }
export const dynamic = 'force-dynamic'

// Every game's chat in one list. Opened from the Chats button: the side menu on a computer, My bookings on a phone.
// The service client, because a chat's access rule is lib/chat-server.ts: it only ever lists the signed-in player's games.
export default async function ChatsPage() {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/chat')
  const { data: { session } } = await supabase.auth.getSession()
  const chats = await listChats(createAdminClient() as any, session!.user.id)
  return (
    <div>
      <PageTitle>Chats</PageTitle>
      <ChatList chats={chats} />
    </div>
  )
}
