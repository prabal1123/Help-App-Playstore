begin;

create or replace function public.help_app_find_by_email(p_email text)
returns table (id uuid, role text, name text)
language sql security definer set search_path = public as $$
  select p.id, p.role::text, p.name::text
  from public.help_app_profiles p
  where auth.uid() is not null
    and lower(p.email) = lower(trim(regexp_replace(p_email, '\\(.)', '\1', 'g')))
  limit 1
$$;

create or replace function public.help_app_guardian_card(p_id uuid)
returns table (role text, name text)
language sql security definer set search_path = public as $$
  select p.role::text, p.name::text
  from public.help_app_profiles p
  where auth.uid() is not null and p.id = p_id
$$;

revoke all on function public.help_app_find_by_email(text) from public, anon;
revoke all on function public.help_app_guardian_card(uuid) from public, anon;
grant execute on function public.help_app_find_by_email(text) to authenticated;
grant execute on function public.help_app_guardian_card(uuid) to authenticated;

drop policy if exists "ha_profiles_linked_read" on public.help_app_profiles;
create policy "ha_profiles_linked_read" on public.help_app_profiles
  for select to authenticated
  using (exists (
    select 1 from public.help_app_guardian_links l
    where (l.guardian_id = auth.uid() and l.user_id = help_app_profiles.id
            and (l.status = 'approved' or l.requested_by = l.user_id))
       or (l.user_id = auth.uid() and l.guardian_id = help_app_profiles.id)
  ));

commit;
