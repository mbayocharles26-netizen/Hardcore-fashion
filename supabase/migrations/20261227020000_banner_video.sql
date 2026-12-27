-- Banner slides can play a video; the photo is then its cover.
alter table public.banners add column video_path text;
alter table public.banners alter column image_path drop not null;
alter table public.banners add constraint banners_has_media check (image_path is not null or video_path is not null);
