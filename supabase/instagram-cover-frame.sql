-- Cover frame for scheduled Reels, in milliseconds from the start of the video.
alter table public.instagram_posts add column if not exists thumb_offset_ms integer;
