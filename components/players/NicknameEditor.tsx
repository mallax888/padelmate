'use client'

import Sheet from '@/components/ui/Sheet'
import DetailRow from '@/components/players/DetailRow'
import { useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

export default function NicknameEditor({
  userId,
  currentNickname,
}: {
  userId: string
  currentNickname: string | null
}) {
  const supabase = createClient()
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [nickname, setNickname] = useState(currentNickname ?? '')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    if (nickname.length > 20) {
      toast.error('Nickname must be 20 characters or less')
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from('profiles')
      .update({ nickname: nickname.trim() || null })
      .eq('id', userId)

    if (error) {
      toast.error('Could not save nickname')
    } else {
      toast.success('Nickname updated!')
      setEditing(false)
      router.refresh()
    }
    setSaving(false)
  }

  return (
    <>
      <DetailRow icon="chat" name="Nickname" value={currentNickname ?? 'Add one'} onClick={() => setEditing(true)} testId="edit-nickname" />
      {editing && (
        <Sheet label="Your details" title="Nickname" sub="What other players see. Leave it empty to use your name." onClose={() => { setEditing(false); setNickname(currentNickname ?? '') }} action="Save" onAction={handleSave} busy={saving} testId="nickname-sheet">
          <input type="text" className="input mt-4" placeholder="Your nickname" aria-label="Nickname" value={nickname} onChange={e => setNickname(e.target.value)} maxLength={20} autoFocus data-testid="nickname-input" />
        </Sheet>
      )}
    </>
  )
}
