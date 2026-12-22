-- The browser game: up to four players in one mission. Only adds things; nothing the table uses is changed.
-- The mission runs in one player's browser (the host) and travels between players over a private Realtime channel.
-- The database only knows who is in which mission, and keeps the last save.

create table public.game_missions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid references public.profiles (id) on delete set null,
  state jsonb check (octet_length(state::text) <= 200000),
  ep int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.game_missions (host_id);
create index on public.game_missions (updated_at);
create table public.game_players (
  mission_id uuid not null references public.game_missions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (mission_id, user_id)
);
create index on public.game_players (user_id);

create function private.in_game(mid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_players p where p.mission_id = mid and p.user_id = (select auth.uid()));
$$;
-- The channel's name is 'game:' and the mission's id.
create function private.in_game_channel(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_players p where p.user_id = (select auth.uid()) and 'game:' || p.mission_id::text = topic);
$$;

create function public.start_game() returns table (id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); mid uuid; c text;
begin
  if uid is null then raise exception 'Log in first'; end if;
  delete from public.game_missions m where m.updated_at < now() - interval '7 days';
  delete from public.game_missions m where m.id in (select o.id from public.game_missions o where o.host_id = uid order by o.updated_at desc offset 4);
  loop c := private.new_code(); exit when not exists (select 1 from public.game_missions m where m.code = c); end loop;
  insert into public.game_missions as m (code, host_id) values (c, uid) returning m.id into mid;
  insert into public.game_players (mission_id, user_id) values (mid, uid);
  return query select mid, c;
end $$;

create function public.join_game(join_code text) returns table (id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); mid uuid; c text := upper(regexp_replace(join_code, '[^A-Za-z0-9]', '', 'g'));
begin
  if uid is null then raise exception 'Log in first'; end if;
  select m.id into mid from public.game_missions m where m.code = c for update;
  if mid is null then raise exception 'No mission uses that code'; end if;
  -- Four can play at once. A few extra places leave room for someone who joined and then left.
  if not exists (select 1 from public.game_players p where p.mission_id = mid and p.user_id = uid)
     and (select count(*) from public.game_players p where p.mission_id = mid) >= 8 then raise exception 'That mission is full'; end if;
  insert into public.game_players (mission_id, user_id) values (mid, uid) on conflict do nothing;
  return query select mid, c;
end $$;

-- Whoever is hosting saves now and then. A host who was replaced has a lower number, and can't overwrite the new one.
create function public.save_game(mid uuid, new_ep int, new_state jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_game(mid) then raise exception 'You are not in this mission'; end if;
  update public.game_missions m set state = new_state, ep = new_ep, updated_at = now() where m.id = mid and m.ep <= new_ep;
  return found;
end $$;

alter table public.game_missions enable row level security;
alter table public.game_players enable row level security;
create policy "players see their mission" on public.game_missions for select to authenticated using (private.in_game(id));
create policy "players see who is in it" on public.game_players for select to authenticated using (private.in_game(mission_id));
revoke all on public.game_missions, public.game_players from anon, authenticated;
grant select on public.game_missions, public.game_players to authenticated;
revoke execute on function private.in_game(uuid), private.in_game_channel(text) from public, anon;
grant execute on function private.in_game(uuid), private.in_game_channel(text) to authenticated;
revoke execute on function public.start_game(), public.join_game(text), public.save_game(uuid, int, jsonb) from public, anon;
grant execute on function public.start_game(), public.join_game(text), public.save_game(uuid, int, jsonb) to authenticated;

-- Only a mission's players can listen to or speak on its channel.
create policy "hear your own mission" on realtime.messages for select to authenticated using (extension = 'broadcast' and private.in_game_channel((select realtime.topic())));
create policy "speak in your own mission" on realtime.messages for insert to authenticated with check (extension = 'broadcast' and private.in_game_channel((select realtime.topic())));
