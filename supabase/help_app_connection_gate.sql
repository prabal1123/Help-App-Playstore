-- Run ONCE in the Supabase SQL editor. Safe to re-run.
-- Needed for: "Connect via email" (User -> Guardian request) and the Guardian accept button.

-- 1) Who started the link? NULL = old rows (treated as "Guardian invited the User").
alter table public.help_app_guardian_links
  add column if not exists requested_by uuid references auth.users(id) on delete set null;

-- 2) A User may create a PENDING request for themselves.
drop policy if exists "user creates own link request" on public.help_app_guardian_links;
create policy "user creates own link request"
  on public.help_app_guardian_links
  for insert to authenticated
  with check (user_id = auth.uid() and requested_by = auth.uid() and status = 'pending');

-- 3) A Guardian may accept/decline ONLY requests that the User started.
--    (A Guardian can never approve their own invite; the User must do that.)
drop policy if exists "guardian answers user requests" on public.help_app_guardian_links;
create policy "guardian answers user requests"
  on public.help_app_guardian_links
  for update to authenticated
  using (guardian_id = auth.uid() and requested_by = user_id)
  with check (guardian_id = auth.uid() and requested_by = user_id);

-- 4) A Guardian may read the profile (name, email) of anyone linked to them,
--    including pending requests, so the Accept screen can show who is asking.
drop policy if exists "guardian reads linked user profiles" on public.help_app_profiles;
create policy "guardian reads linked user profiles"
  on public.help_app_profiles
  for select to authenticated
  using (
    exists (
      select 1 from public.help_app_guardian_links l
      where l.user_id = help_app_profiles.id and l.guardian_id = auth.uid()
    )
  );

-- Realtime must be on for the table (instant "connected" detection; the app also re-checks every 8 s).
-- alter publication supabase_realtime add table public.help_app_guardian_links;  -- only if not already added
