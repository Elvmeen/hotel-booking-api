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

-- Replace the seeded legacy filename references with complete, publicly fetchable image URLs.
update public.rooms r
set images = case rt.name
  when 'Standard Room' then '["https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1200&q=85","https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1200&q=85"]'
  when 'Deluxe Room' then '["https://images.unsplash.com/photo-1566665797739-1674de7a421a?w=1200&q=85","https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1200&q=85"]'
  when 'Suite' then '["https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=1200&q=85","https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=1200&q=85"]'
  when 'Family Room' then '["https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1200&q=85","https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1200&q=85"]'
  when 'Executive Suite' then '["https://images.unsplash.com/photo-1629140727571-9b5c6f6267b4?w=1200&q=85","https://images.unsplash.com/photo-1595576508898-0ad5c879a061?w=1200&q=85"]'
  else r.images end,
updated_at = now()
from public.room_types rt
where r.room_type_id = rt.id;
