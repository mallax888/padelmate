-- 071: edit and delete your own chat messages.
-- A player can change or remove a message they sent, for 15 minutes after sending it (the app enforces the time).
-- An edited message shows "edited"; a deleted one shows "Message deleted" to everyone, and can be undone for a
-- short while. Safe to run more than once.
alter table public.game_chat_messages add column if not exists edited_at  timestamptz;
alter table public.game_chat_messages add column if not exists deleted_at timestamptz;
