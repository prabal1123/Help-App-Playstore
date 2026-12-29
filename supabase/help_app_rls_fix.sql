begin;

alter table public.help_app_guardian_links
  add column if not exists requested_by uuid references auth.users(id) on delete set null;

alter table public.help_app_guardian_links enable row level security;

drop policy if exists "guardian_can_modify_own_links" on public.help_app_guardian_links;
drop policy if exists "guardian_can_read_links" on public.help_app_guardian_links;
drop policy if exists "Users can update their own guardian links" on public.help_app_guardian_links;
drop policy if exists "Users can insert guardian links" on public.help_app_guardian_links;
drop policy if exists "user creates own link request" on public.help_app_guardian_links;
drop policy if exists "guardian answers user requests" on public.help_app_guardian_links;

create policy "ha_links_read" on public.help_app_guardian_links
  for select to authenticated
  using (user_id = auth.uid() or guardian_id = auth.uid());

create policy "ha_links_user_insert" on public.help_app_guardian_links
  for insert to authenticated
  with check (user_id = auth.uid() and (requested_by is null or requested_by = auth.uid()));

create policy "ha_links_guardian_invite" on public.help_app_guardian_links
  for insert to authenticated
  with check (guardian_id = auth.uid() and status = 'pending' and requested_by is null);

create policy "ha_links_update" on public.help_app_guardian_links
  for update to authenticated
  using (user_id = auth.uid() or guardian_id = auth.uid())
  with check (user_id = auth.uid() or guardian_id = auth.uid());

create policy "ha_links_delete" on public.help_app_guardian_links
  for delete to authenticated
  using (user_id = auth.uid() or guardian_id = auth.uid());

create or replace function public.help_app_guard_link_update()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.user_id is distinct from old.user_id or new.guardian_id is distinct from old.guardian_id then
    raise exception 'link members cannot be changed';
  end if;
  if auth.uid() = old.user_id then
    return new;
  end if;
  if new.requested_by is distinct from old.requested_by and new.requested_by is not null then
    raise exception 'guardian cannot set requested_by';
  end if;
  if new.status = 'approved' and old.status is distinct from 'approved'
     and not coalesce(old.status = 'pending' and old.requested_by = old.user_id, false) then
    raise exception 'only the user can approve this link';
  end if;
  if new.status = 'pending' and old.status is distinct from 'pending' and new.requested_by is not null then
    raise exception 'a new invite must come from the guardian';
  end if;
  return new;
end $$;

drop trigger if exists help_app_guard_link_update on public.help_app_guardian_links;
create trigger help_app_guard_link_update
  before update on public.help_app_guardian_links
  for each row execute function public.help_app_guard_link_update();

alter table public.help_app_push_tokens enable row level security;

drop policy if exists "ha_tokens_own" on public.help_app_push_tokens;
create policy "ha_tokens_own" on public.help_app_push_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "ha_tokens_linked_read" on public.help_app_push_tokens;
create policy "ha_tokens_linked_read" on public.help_app_push_tokens
  for select to authenticated
  using (exists (
    select 1 from public.help_app_guardian_links l
    where l.status = 'approved'
      and ((l.user_id = auth.uid() and l.guardian_id = help_app_push_tokens.user_id)
        or (l.guardian_id = auth.uid() and l.user_id = help_app_push_tokens.user_id))
  ));

commit;
