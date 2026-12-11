-- Running games and draft events, saved so a server restart (a deploy, or
-- Render waking from sleep) doesn't lose them (docs/decisions.md, 2026-12-11).
-- The game server saves each Commander or 60-card table and each draft event
-- a moment after it changes, and all of them as it shuts down. A server that
-- starts loads one when a player comes back to its code.
--
-- During a deploy the old and the new server run side by side for a while, so
-- each save is held by the server running it (`owner`) until `lease_until`.
-- The running server renews its hold every few seconds and lets go as it
-- shuts down; another server may take a save over only once it's let go, or
-- once the hold has run out (a server that stopped without letting go).
--
-- Only the game server (the service role) reads or writes them: no policies,
-- so players can't reach the table directly. A save holds a whole game,
-- hidden cards included.

create table if not exists public.live_sessions (
  code text primary key,
  kind text not null check (kind in ('event', 'table')),
  -- The ledger reference of a draft event ("draft-<id>"), so its entries
  -- aren't refunded while it can still be played; "table-<game id>" for tables.
  ref text not null,
  data jsonb not null,
  owner text,
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists live_sessions_owner on public.live_sessions (owner);

alter table public.live_sessions enable row level security;

-- Saves one for the server `p_owner`, unless another server holds it.
-- True if it was saved.
create or replace function public.save_live_session(p_code text, p_kind text, p_ref text, p_data jsonb, p_owner text, p_lease_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  insert into live_sessions as l (code, kind, ref, data, owner, lease_until, updated_at)
  values (p_code, p_kind, p_ref, p_data, p_owner, now() + make_interval(secs => p_lease_seconds), now())
  on conflict (code) do update
    set kind = excluded.kind, ref = excluded.ref, data = excluded.data, owner = excluded.owner,
        lease_until = excluded.lease_until, updated_at = now()
    where l.owner is null or l.owner = p_owner or l.lease_until < now();
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- Takes one over for the server `p_owner`: its kind and data, or `held` if
-- another server still holds it. No row: there's no such save.
create or replace function public.claim_live_session(p_code text, p_owner text, p_lease_seconds integer)
returns table (kind text, data jsonb, held boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    with taken as (
      update live_sessions l
      set owner = p_owner, lease_until = now() + make_interval(secs => p_lease_seconds)
      where l.code = p_code and (l.owner is null or l.owner = p_owner or l.lease_until < now())
      returning l.kind, l.data
    )
    select taken.kind, taken.data, false from taken;
  if not found and exists (select 1 from live_sessions l where l.code = p_code) then
    return query select null::text, null::jsonb, true;
  end if;
end;
$$;

-- Keeps the server `p_owner`'s hold on everything it holds.
create or replace function public.renew_live_sessions(p_owner text, p_lease_seconds integer)
returns void
language sql
security definer
set search_path = public
as $$
  update live_sessions set lease_until = now() + make_interval(secs => p_lease_seconds) where owner = p_owner;
$$;

-- The server `p_owner` is shutting down: it lets go of everything it holds.
create or replace function public.release_live_sessions(p_owner text)
returns void
language sql
security definer
set search_path = public
as $$
  update live_sessions set owner = null, lease_until = null where owner = p_owner;
$$;

-- A game or event that ended: its save is deleted, unless another server holds it.
create or replace function public.remove_live_session(p_code text, p_owner text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from live_sessions where code = p_code and (owner is null or owner = p_owner or lease_until < now());
$$;

-- Drops saves nobody holds that haven't changed since `p_before` (abandoned
-- games and events). The number dropped.
create or replace function public.expire_live_sessions(p_before timestamptz)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  delete from live_sessions where updated_at < p_before and (owner is null or lease_until < now());
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function public.save_live_session(text, text, text, jsonb, text, integer) from public, anon, authenticated;
revoke all on function public.claim_live_session(text, text, integer) from public, anon, authenticated;
revoke all on function public.renew_live_sessions(text, integer) from public, anon, authenticated;
revoke all on function public.release_live_sessions(text) from public, anon, authenticated;
revoke all on function public.remove_live_session(text, text) from public, anon, authenticated;
revoke all on function public.expire_live_sessions(timestamptz) from public, anon, authenticated;
