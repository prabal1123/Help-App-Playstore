-- 24-hour Guardian QR codes (part 1: the old QR way stays open). Safe to re-run.
begin;

create table if not exists public.help_app_qr_codes (
  guardian_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null
);

-- No policies on purpose: the app reaches this table only through the functions below.
alter table public.help_app_qr_codes enable row level security;
revoke all on public.help_app_qr_codes from anon, authenticated;

-- Guardian: get the current code, or a new one if none exists or it expired.
create or replace function public.help_app_get_qr_code()
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not exists (select 1 from help_app_profiles p where p.id = auth.uid() and p.role = 'guardian') then
    raise exception 'not_a_guardian';
  end if;

  insert into help_app_qr_codes as q (guardian_id, code, expires_at)
  values (auth.uid(), replace(gen_random_uuid()::text, '-', ''), now() + interval '24 hours')
  on conflict (guardian_id) do update
    set code = excluded.code, expires_at = excluded.expires_at
    where q.expires_at <= now();

  return query
    select q.code, q.expires_at from help_app_qr_codes q where q.guardian_id = auth.uid();
end $$;

-- User: connect using a scanned code.
create or replace function public.help_app_redeem_qr(p_code text)
returns table (guardian_name text, already boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_guardian uuid;
  v_link_id text;
  v_status text;
  v_name text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;

  select q.guardian_id into v_guardian
    from help_app_qr_codes q where q.code = p_code and q.expires_at > now();
  if v_guardian is null then
    raise exception 'qr_expired';
  end if;
  if v_guardian = auth.uid() then
    raise exception 'own_qr';
  end if;

  select p.name into v_name from help_app_profiles p where p.id = v_guardian;

  select l.id::text, l.status::text into v_link_id, v_status
    from help_app_guardian_links l
    where l.guardian_id = v_guardian and l.user_id = auth.uid()
    limit 1;

  if v_status = 'approved' then
    return query select v_name, true;
    return;
  end if;

  if v_link_id is null then
    insert into help_app_guardian_links (guardian_id, user_id, status)
    values (v_guardian, auth.uid(), 'approved');
  else
    update help_app_guardian_links set status = 'approved' where id::text = v_link_id;
  end if;

  return query select v_name, false;
end $$;

revoke all on function public.help_app_get_qr_code() from public, anon;
revoke all on function public.help_app_redeem_qr(text) from public, anon;
grant execute on function public.help_app_get_qr_code() to authenticated;
grant execute on function public.help_app_redeem_qr(text) to authenticated;

-- When a Guardian removes someone, cancel that Guardian's current code.
create or replace function public.help_app_cancel_qr_on_remove()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() = old.guardian_id then
    delete from help_app_qr_codes where guardian_id = old.guardian_id;
  end if;
  return old;
end $$;

drop trigger if exists help_app_cancel_qr_on_remove on public.help_app_guardian_links;
create trigger help_app_cancel_qr_on_remove
  after delete on public.help_app_guardian_links
  for each row execute function public.help_app_cancel_qr_on_remove();

commit;
