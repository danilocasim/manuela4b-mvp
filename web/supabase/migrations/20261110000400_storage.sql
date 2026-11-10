-- Private buckets. Uploads go through the server (service role) after validation;
-- reads use short-lived signed URLs created by the server for authorized users.
-- The policies below cover direct access with a user JWT.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('id-documents', 'id-documents', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('incident-photos', 'incident-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- id-documents/<user_id>/<file>
create policy "id documents: owner or admin read" on storage.objects for select to authenticated
  using (bucket_id = 'id-documents' and ((select public.is_admin()) or (storage.foldername(name))[1] = (select auth.uid())::text));

-- incident-photos/<homeowner_id>/<feedback_id>/<file>
create policy "incident photos: owner or admin read" on storage.objects for select to authenticated
  using (bucket_id = 'incident-photos' and ((select public.is_admin()) or (storage.foldername(name))[1] = (select public.auth_homeowner_id())::text));

-- avatars/<user_id>.<ext>: any signed-in member may read; only the owner writes.
create policy "avatars: members read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((select public.is_admin()) or (select public.is_active_resident())));

create policy "avatars: owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '.', 1) = (select auth.uid())::text);

create policy "avatars: owner update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and split_part(name, '.', 1) = (select auth.uid())::text);

create policy "avatars: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '.', 1) = (select auth.uid())::text);
