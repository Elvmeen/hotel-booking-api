-- Persistent hotel media and editable homepage imagery
create table if not exists public.site_settings (
  setting_key text primary key,
  setting_value text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hotel-media', 'hotel-media', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

insert into public.site_settings (setting_key, setting_value)
values ('home_hero_image', 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1920&q=85')
on conflict (setting_key) do nothing;
