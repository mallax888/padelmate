// The colour behind a player's initials: the same person always gets the same one.
const AVATAR = ['#1F5FB5', '#7c4dd6', '#0f9d8a', '#e0773a', '#c2417a', '#3a8f3a', '#b8860b']
export const tint = (id: string) => AVATAR[Array.from(id).reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR.length]
