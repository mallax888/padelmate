// A deleted account (Delete my account) keeps its bare records under this name, with its details removed. Lists and
// search leave it out. The name works before and after the 067 database change; deleted_at is the record of when.
export const DELETED_NAME = 'Deleted player'
export const isDeleted = (p: { full_name?: string | null; deleted_at?: string | null } | null | undefined) => !!p && (!!p.deleted_at || p.full_name === DELETED_NAME)
