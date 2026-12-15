import GameChat from '@/components/chat/GameChat'

export const metadata = { title: 'Game chat' }

// The chat for one game (lib/chat-server.ts decides who may open it).
export default function ChatPage({ params }: { params: { id: string } }) {
  return <GameChat bookingId={params.id} />
}
