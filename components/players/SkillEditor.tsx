'use client'

import Sheet, { LIME_PICKED } from '@/components/ui/Sheet'
import DetailRow from '@/components/players/DetailRow'
import { useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { SKILL_LEVELS } from '@/lib/skill-levels'

export default function SkillEditor({
  userId,
  currentSkillLevel,
  hasPlayed,
  level,
}: {
  userId: string
  currentSkillLevel: string | null
  hasPlayed: boolean
  /** Their level now, in words. */
  level: string
}) {
  const supabase = createClient()
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState(currentSkillLevel ?? 'beginner')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    const picked = SKILL_LEVELS.find(l => l.value === selected)
    const { error } = await supabase
      .from('profiles')
      .update({
        skill_level: selected,
        skill_rating: picked?.rating ?? 1.0,
      })
      .eq('id', userId)

    if (error) {
      toast.error('Could not save skill level')
    } else {
      toast.success('Skill level updated!')
      setEditing(false)
      router.refresh()
    }
    setSaving(false)
  }

  // Once they've recorded a match, the level comes from results and can't be set by hand.
  if (hasPlayed) return <DetailRow icon="trend" name="Level" value={`${level}, from your results`} testId="edit-level" />
  return (
    <>
      <DetailRow icon="trend" name="Level" value={level} onClick={() => setEditing(true)} testId="edit-level" />
      {editing && (
        <Sheet label="Your details" title="Your level" sub="A best guess is fine. After your first recorded match, your results set it." onClose={() => setEditing(false)} action="Save" onAction={handleSave} busy={saving} testId="level-sheet">
          <div className="flex flex-col gap-2 mt-4" role="radiogroup" aria-label="Your level">
            {SKILL_LEVELS.map(l => (
              <button key={l.value} type="button" role="radio" aria-checked={selected === l.value} onClick={() => setSelected(l.value)} data-testid={`level-${l.value}`}
                className="rounded-[16px] px-4 py-3 text-left" style={selected === l.value ? LIME_PICKED : { background: 'var(--bg-raised)', border: '1.5px solid var(--border)' }}>
                <span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{l.label}</span>
                <span className="block text-[13px]" style={{ color: 'var(--text-muted)' }}>{l.desc}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
