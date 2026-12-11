-- Who plays in each saved table or draft event, and a short summary of it, so
-- the game server can list a player's running games ("Your games" on the Home
-- page, docs/decisions.md 2026-12-11) without loading every save.
--
-- - `players`: the accounts seated at it.
-- - `summary`: its phase, each seat's name, its format or set, its turn or
--   round, and the seats it waits on. No cards: nothing hidden is in it.
--
-- Only the game server reads them, as with the rest of the table.

alter table public.live_sessions add column if not exists players text[] not null default '{}';
alter table public.live_sessions add column if not exists summary jsonb not null default '{}'::jsonb;
create index if not exists live_sessions_players on public.live_sessions using gin (players);

-- Saves already there get their players and seats from the save itself.
update public.live_sessions l
set players = array(
      select s->>'userId'
      from jsonb_array_elements(case when l.kind = 'table' then l.data->'seats' else l.data->'ev'->'seats' end) s
      where s->>'userId' is not null
    ),
    summary = jsonb_strip_nulls(jsonb_build_object(
      'phase', case when l.kind = 'table' then l.data->>'phase' else l.data->'ev'->>'phase' end,
      'seats', coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', s->'id', 'name', s->'name', 'bot', s->'bot', 'userId', s->'userId')))
        from jsonb_array_elements(case when l.kind = 'table' then l.data->'seats' else l.data->'ev'->'seats' end) s
      ), '[]'::jsonb),
      'waitingOn', '[]'::jsonb,
      'format', l.data->'format',
      'turn', l.data->'game'->'state'->'turnNumber',
      'set', l.data->'ev'->'set',
      'round', l.data->'ev'->'round',
      'rounds', l.data->'ev'->'rounds'
    ))
where l.summary = '{}'::jsonb;

-- Saves one for the server `p_owner` with its players and summary, unless
-- another server holds it. True if it was saved. (The six-argument version
-- stays for a server from before this change while the two run side by side
-- during a deploy; it leaves players and summary as they were.)
create or replace function public.save_live_session(p_code text, p_kind text, p_ref text, p_data jsonb, p_owner text, p_lease_seconds integer, p_players text[], p_summary jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  insert into live_sessions as l (code, kind, ref, data, players, summary, owner, lease_until, updated_at)
  values (p_code, p_kind, p_ref, p_data, p_players, p_summary, p_owner, now() + make_interval(secs => p_lease_seconds), now())
  on conflict (code) do update
    set kind = excluded.kind, ref = excluded.ref, data = excluded.data, players = excluded.players,
        summary = excluded.summary, owner = excluded.owner, lease_until = excluded.lease_until, updated_at = now()
    where l.owner is null or l.owner = p_owner or l.lease_until < now();
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.save_live_session(text, text, text, jsonb, text, integer, text[], jsonb) from public, anon, authenticated;
