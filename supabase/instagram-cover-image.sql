-- Storage key of a designed cover image for a scheduled Reel.
alter table public.instagram_posts add column if not exists cover_key text;
