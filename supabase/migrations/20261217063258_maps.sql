-- Stage 3: maps. Floors with walls, doors, lights and painted fog, and tokens that see what's in front of them.
-- Players never read these tables. They ask for map_state, which leaves out drafts, secret doors, the Spy Master's notes and every token their own agents can't see.
-- The floor plan itself has to reach the browser that draws it, so a determined player could dig that out. Enemies, they couldn't.

create table public.maps (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  w int not null default 30 check (w between 4 and 150), h int not null default 30 check (h between 4 and 150), -- in squares of 1 yard
  floors jsonb not null default '[{}]' check (jsonb_typeof(floors) = 'array' and jsonb_array_length(floors) between 1 and 8 and octet_length(floors::text) < 3000000),
  doors jsonb not null default '{}' check (jsonb_typeof(doors) = 'object' and octet_length(doors::text) < 60000), -- the ids of the open ones
  live boolean not null default false, share boolean not null default false, locked boolean not null default false,
  v int not null default 1,
  created_at timestamptz not null default now(),
  unique (id, campaign_id)
);
create index on public.maps (campaign_id);
create unique index maps_one_live on public.maps (campaign_id) where live;

create table public.tokens (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null, campaign_id uuid not null,
  character_id uuid references public.characters (id) on delete cascade,
  combatant_id uuid references public.combatants (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  color text not null default '#a8261f' check (color ~ '^#[0-9a-f]{6}$'),
  x int not null default 0 check (x between 0 and 149), y int not null default 0 check (y between 0 and 149), f int not null default 0 check (f between 0 and 7),
  hidden boolean not null default false, nv boolean not null default false,
  light int not null default 0 check (light between 0 and 60), lit boolean not null default true,
  moved int not null default 0, moved_in text,
  foreign key (map_id, campaign_id) references public.maps (id, campaign_id) on delete cascade,
  unique (map_id, character_id)
);
create index on public.tokens (map_id, campaign_id);
create index on public.tokens (character_id);
create index on public.tokens (combatant_id);

-- What each agent has already seen of each floor, one bit a square. Players send it themselves: it only changes what they remember.
create table public.map_seen (
  token_id uuid not null references public.tokens (id) on delete cascade,
  f int not null check (f between 0 and 7), bits varbit not null, primary key (token_id, f)
);

create function private.before_map_update() returns trigger
language plpgsql set search_path = '' as $$ begin if new.floors is distinct from old.floors or new.w <> old.w or new.h <> old.h then new.v := old.v + 1; end if; return new; end $$;
create trigger bump before update on public.maps for each row execute function private.before_map_update();
create function private.after_map_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.w <> old.w or new.h <> old.h) then
    delete from public.map_seen s using public.tokens t where t.id = s.token_id and t.map_id = new.id;
    update public.tokens set x = least(x, new.w - 1), y = least(y, new.h - 1) where map_id = new.id and (x >= new.w or y >= new.h);
  end if;
  if (tg_op <> 'INSERT' and old.live) or (tg_op <> 'DELETE' and new.live) then perform private.pulse(coalesce(new.campaign_id, old.campaign_id)); end if;
  return null;
end $$;
create trigger live after insert or update or delete on public.maps for each row execute function private.after_map_change();
create function private.after_token_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or old.hidden) and (tg_op = 'DELETE' or new.hidden) then return null; end if; -- only the Spy Master could see it
  if exists (select 1 from public.maps m where m.id = coalesce(new.map_id, old.map_id) and m.live) then perform private.pulse(coalesce(new.campaign_id, old.campaign_id)); end if;
  return null;
end $$;
create trigger live after insert or update or delete on public.tokens for each row execute function private.after_token_change();
create function private.after_character_moves_out() returns trigger
language plpgsql security definer set search_path = '' as $$ begin delete from public.tokens where character_id = new.id and campaign_id is distinct from new.campaign_id; return null; end $$;
create trigger takes_tokens_along after update of campaign_id on public.characters for each row when (old.campaign_id is distinct from new.campaign_id) execute function private.after_character_moves_out();

-- Sight and steps. The same rules as site/vision.js, worked out the same way in the same order. tests/ check that both agree.
create type private.geo as (
  w int, h int, amb int[], opens text[], stairs text[],
  sk int[], sa float8[], sb float8[], sc float8[], sd float8[], -- what stops sight, with its floor
  tk int[], ta float8[], tb float8[], tc float8[], td float8[], -- what stops steps
  lx int[], ly int[], lf int[], lr float8[], ld float8[]
);
create function private.map_geo(m public.maps) returns private.geo
language plpgsql stable set search_path = '' as $$
declare g private.geo;
begin
  g.w := m.w; g.h := m.h;
  select array_agg(coalesce((f ->> 'amb')::int, 2) order by n), array_agg(coalesce(f ->> 'open', '') order by n), array_agg(',' || coalesce((select string_agg((s ->> 0) || '.' || (s ->> 1), ',') from jsonb_array_elements(f -> 'stairs') s), '') || ',' order by n)
    into g.amb, g.opens, g.stairs from jsonb_array_elements(m.floors) with ordinality e(f, n);
  with w as (select n::int - 1 as k, q ->> 't' as t, coalesce(m.doors ->> (q ->> 'id'), '') = 'true' as o, (q #>> '{p,0}')::float8 as a, (q #>> '{p,1}')::float8 as b, (q #>> '{p,2}')::float8 as c, (q #>> '{p,3}')::float8 as d
      from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(f -> 'walls') = 'array' then f -> 'walls' else '[]' end) q),
    s as (select k, a, b, c, d from w where t = 'wall' or t = 'door' and not o union all select k, a, b, c, d from w where t = 'box' union all select k, a, d, c, b from w where t = 'box')
  select array_agg(k), array_agg(a), array_agg(b), array_agg(c), array_agg(d) into g.sk, g.sa, g.sb, g.sc, g.sd from s;
  with w as (select n::int - 1 as k, q ->> 't' as t, coalesce(m.doors ->> (q ->> 'id'), '') = 'true' as o, (q #>> '{p,0}')::float8 as a, (q #>> '{p,1}')::float8 as b, (q #>> '{p,2}')::float8 as c, (q #>> '{p,3}')::float8 as d
      from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(f -> 'walls') = 'array' then f -> 'walls' else '[]' end) q),
    s as (select k, a, b, c, d from w where t in ('wall', 'window') or t = 'door' and not o union all select k, a, b, c, b from w where t = 'box' union all select k, c, b, c, d from w where t = 'box' union all select k, c, d, a, d from w where t = 'box' union all select k, a, d, a, b from w where t = 'box')
  select array_agg(k), array_agg(a), array_agg(b), array_agg(c), array_agg(d) into g.tk, g.ta, g.tb, g.tc, g.td from s;
  with l as (select (q ->> 'x')::int as x, (q ->> 'y')::int as y, n::int - 1 as f, (q ->> 'r')::float8 as r, (q ->> 'd')::float8 as d from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(f -> 'lights') = 'array' then f -> 'lights' else '[]' end) q
    union all select t.x, t.y, t.f, t.light, t.light * 2 from public.tokens t where t.map_id = m.id and t.lit and t.light > 0 and not t.hidden)
  select array_agg(x), array_agg(y), array_agg(f), array_agg(r), array_agg(d) into g.lx, g.ly, g.lf, g.lr, g.ld from l;
  return g;
end $$;
create function private.map_hit(wk int[], wa float8[], wb float8[], wc float8[], wd float8[], k int, ax float8, ay float8, bx float8, by float8) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(wk, wa, wb, wc, wd) w (k, a, b, c, d) where w.k = $6
    and (((bx - ax) * (w.b - ay) - (by - ay) * (w.a - ax)) > 0) <> (((bx - ax) * (w.d - ay) - (by - ay) * (w.c - ax)) > 0)
    and (((w.c - w.a) * (ay - w.b) - (w.d - w.b) * (ax - w.a)) > 0) <> (((w.c - w.a) * (by - w.b) - (w.d - w.b) * (bx - w.a)) > 0));
$$;
create function private.map_open(g private.geo, k int, x int, y int) returns boolean
language sql immutable set search_path = '' as $$ select x >= 0 and y >= 0 and x < g.w and y < g.h and substr(g.opens[k + 1], y * g.w + x + 1, 1) = '1'; $$;
create function private.map_ray(g private.geo, ax float8, ay float8, af int, bx float8, by float8, bf int) returns boolean
language plpgsql immutable set search_path = '' as $$
declare za float8 := af * 3 + 1.5::float8; dz float8 := bf * 3 + 1 - (af * 3 + 1.5::float8); up int := sign(bf - af); k int := af; slab int; t float8; px float8 := ax; py float8 := ay; qx float8; qy float8;
begin
  while k <> bf loop
    slab := case when up > 0 then k + 1 else k end; t := (slab * 3 - za) / dz; qx := ax + (bx - ax) * t; qy := ay + (by - ay) * t;
    if not private.map_open(g, slab, floor(qx)::int, floor(qy)::int) or private.map_hit(g.sk, g.sa, g.sb, g.sc, g.sd, k, px, py, qx, qy) then return false; end if;
    px := qx; py := qy; k := k + up;
  end loop;
  return not private.map_hit(g.sk, g.sa, g.sb, g.sc, g.sd, bf, px, py, bx, by);
end $$;
create function private.map_clear(g private.geo, ax int, ay int, af int, bx int, by int, bf int) returns boolean
language plpgsql immutable set search_path = '' as $$
declare u float8; v float8;
begin
  if ax = bx and ay = by and af = bf then return true; end if;
  for u, v in values (0::float8, 0::float8), (0.35, 0), (-0.35, 0), (0, 0.35), (0, -0.35) loop
    if private.map_ray(g, ax + 0.507::float8, ay + 0.511::float8, af, bx + 0.507::float8 + u, by + 0.511::float8 + v, bf) then return true; end if;
  end loop;
  return false;
end $$;
create function private.map_light(g private.geo, x int, y int, f int) returns int
language plpgsql immutable set search_path = '' as $$
declare n int := g.amb[f + 1]; q int; v int;
begin
  if n >= 2 then return 2; end if;
  for i in 1 .. coalesce(array_length(g.lx, 1), 0) loop
    q := (x - g.lx[i]) ^ 2 + (y - g.ly[i]) ^ 2; continue when q > g.ld[i] * g.ld[i];
    v := case when q <= g.lr[i] * g.lr[i] then 2 else 1 end;
    if v > n and private.map_clear(g, g.lx[i], g.ly[i], g.lf[i], x, y, f) then n := v; exit when n = 2; end if;
  end loop;
  return n;
end $$;
create function private.map_sees(g private.geo, ex int, ey int, ef int, nv boolean, x int, y int, f int) returns boolean
language sql immutable set search_path = '' as $$
  select case when nv or (ef = f and abs(ex - x) <= 1 and abs(ey - y) <= 1) or private.map_light(g, x, y, f) > 0 then private.map_clear(g, ex, ey, ef, x, y, f) else false end;
$$;
create function private.map_free(g private.geo, f int, a int, b int, c int, d int) returns boolean
language sql immutable set search_path = '' as $$ select not private.map_hit(g.tk, g.ta, g.tb, g.tc, g.td, f, a + 0.507::float8, b + 0.511::float8, c + 0.507::float8, d + 0.511::float8); $$;
create function private.map_step(g private.geo, f int, x int, y int, u int, v int) returns boolean
language sql immutable set search_path = '' as $$
  select case when u < 0 or v < 0 or u >= g.w or v >= g.h or greatest(abs(u - x), abs(v - y)) <> 1 then false
    when private.map_open(g, f, u, v) and not (f > 0 and position(',' || u || '.' || v || ',' in g.stairs[f]) > 0) then false
    when u = x or v = y then private.map_free(g, f, x, y, u, v)
    else private.map_free(g, f, x, y, u, y) and private.map_free(g, f, u, y, u, v) and private.map_free(g, f, x, y, x, v) and private.map_free(g, f, x, v, u, v) end;
$$;

-- Everything the map screen shows. Players get the map on the table as their own agents see it. The Spy Master gets any map whole,
-- or with eyes filled in, exactly what the owner of those tokens would get.
create function public.map_state(cid uuid, mid uuid default null, eyes uuid[] default null, have text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare uid uuid := auth.uid(); sm boolean := private.is_sm(cid); m public.maps; g private.geo; own uuid[]; plain boolean; k text; toks jsonb; fl jsonb; seen jsonb; fight text;
begin
  if not private.is_member(cid) then raise exception 'You are not in this campaign'; end if;
  plain := sm and map_state.eyes is null;
  if sm and mid is not null then select * into m from public.maps x where x.id = mid and x.campaign_id = cid; else select * into m from public.maps x where x.campaign_id = cid and x.live; end if;
  if m.id is null then return jsonb_build_object('sm', sm, 'map', null); end if;
  if sm then select coalesce(array_agg(t.id), '{}') into own from public.tokens t where t.map_id = m.id and (t.id = any (map_state.eyes) or (m.share and not plain and t.character_id is not null));
  else select coalesce(array_agg(t.id), '{}') into own from public.tokens t join public.characters c on c.id = t.character_id where t.map_id = m.id and (c.owner_id = uid or m.share); end if;
  select e.id || ':' || e.round into fight from public.encounters e where e.campaign_id = cid;
  if not plain then g := private.map_geo(m); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'color', t.color, 'x', t.x, 'y', t.y, 'f', t.f, 'nv', t.nv, 'light', t.light, 'lit', t.lit, 'hidden', t.hidden, 'character_id', t.character_id,
      'moved', case when fight is not null and t.moved_in = fight then t.moved else 0 end, 'mine', coalesce(c.owner_id = uid, false), 'agent', t.character_id is not null,
      'down', coalesce(case when c.id is not null then c.data -> 'card' -> 'hp' = '0'::jsonb else o.hp = 0 end, false),
      'acting', coalesce((select bool_or(b.acting) from public.combatants b where b.campaign_id = cid and (b.id = t.combatant_id or b.character_id = t.character_id)), false))
      || case when plain then jsonb_build_object('combatant_id', t.combatant_id) else '{}' end order by t.character_id is not null, t.name, t.id), '[]') into toks
    from public.tokens t left join public.characters c on c.id = t.character_id and c.campaign_id = cid left join public.foes o on o.id = t.combatant_id
    where t.map_id = m.id and (plain or t.id = any (own) or (not t.hidden and case coalesce(substr(m.floors -> t.f ->> 'fog', t.y * m.w + t.x + 1, 1), '0') when '1' then false when '2' then true
      else exists (select 1 from public.tokens e where e.id = any (own) and private.map_sees(g, e.x, e.y, e.f, e.nv, t.x, t.y, t.f)) end));
  k := m.id || ':' || m.v || ':' || md5(m.doors::text) || case when plain then '' else 'p' end;
  if k is distinct from have then
    fl := m.floors;
    if not plain then -- a shut secret door is a wall like any other, and notes stay on the desk
      select jsonb_agg(f || jsonb_build_object(
        'walls', (select coalesce(jsonb_agg(case when q ->> 'secret' = 'true' and coalesce(m.doors ->> (q ->> 'id'), '') <> 'true' then jsonb_build_object('t', 'wall', 'p', q -> 'p') else q - 'secret' - 'lock' end order by i), '[]') from jsonb_array_elements(case when jsonb_typeof(f -> 'walls') = 'array' then f -> 'walls' else '[]' end) with ordinality z(q, i)),
        'shapes', (select coalesce(jsonb_agg(q order by i), '[]') from jsonb_array_elements(case when jsonb_typeof(f -> 'shapes') = 'array' then f -> 'shapes' else '[]' end) with ordinality z(q, i) where coalesce(q ->> 'note', '') <> 'true')) order by n) into fl
      from jsonb_array_elements(m.floors) with ordinality e(f, n);
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', s.token_id, 'f', s.f, 'bits', s.bits::text)), '[]') into seen from public.map_seen s where s.token_id = any (own) and not plain;
  return jsonb_build_object('sm', plain, 'eyes', case when plain then '[]' else to_jsonb(own) end, 'tokens', toks, 'seen', seen, 'fight', fight is not null,
    'map', jsonb_build_object('id', m.id, 'name', m.name, 'w', m.w, 'h', m.h, 'live', m.live, 'share', m.share, 'locked', m.locked, 'v', m.v, 'key', k, 'floors', fl,
      'doors', case when plain then m.doors else (select coalesce(jsonb_object_agg(d.key, d.value), '{}') from jsonb_each(m.doors) d where d.value = 'true'::jsonb) end));
end $$;

-- A player's own token on the map that's on the table, or any token for the Spy Master.
create function private.my_token(tid uuid) returns public.tokens
language plpgsql security definer set search_path = '' as $$
declare t public.tokens; m public.maps;
begin
  select * into t from public.tokens x where x.id = tid for update; select * into m from public.maps x where x.id = t.map_id;
  if t.id is null then raise exception 'That token is gone'; end if;
  if private.is_sm(t.campaign_id) then return t; end if;
  if not m.live or not exists (select 1 from public.characters c where c.id = t.character_id and c.owner_id = (select auth.uid()) and c.campaign_id = t.campaign_id) then raise exception 'You can only move your own agents'; end if;
  if m.locked then raise exception 'The Spy Master has locked movement'; end if;
  return t;
end $$;
create function private.count_steps(t public.tokens, n int) returns void
language sql security definer set search_path = '' as $$
  update public.tokens x set moved = case when e.k is null then 0 when x.moved_in = e.k then x.moved + n else n end, moved_in = e.k from (select (select q.id || ':' || q.round from public.encounters q where q.campaign_id = t.campaign_id) as k) e where x.id = t.id;
$$;
create function public.move_token(tid uuid, path jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tokens := private.my_token(tid); m public.maps; g private.geo; p jsonb; n int := 0; nx int; ny int; cx int := t.x; cy int := t.y;
begin
  if jsonb_typeof(path -> 'p') is distinct from 'array' or jsonb_array_length(path -> 'p') not between 1 and 150 then raise exception 'That''s not a path'; end if;
  select * into m from public.maps x where x.id = t.map_id; g := private.map_geo(m);
  for p in select * from jsonb_array_elements(path -> 'p') loop
    nx := private.num(p -> 0, -1, 999, -1); ny := private.num(p -> 1, -1, 999, -1);
    if not private.map_step(g, t.f, cx, cy, nx, ny) then raise exception 'Something is in the way'; end if;
    cx := nx; cy := ny; n := n + 1;
  end loop;
  update public.tokens set x = cx, y = cy where id = tid; perform private.count_steps(t, n);
end $$;
-- Stairs join the same square on two floors. Going up or down one costs the 3 yards between them.
create function public.climb(tid uuid, dir int) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tokens := private.my_token(tid); fl jsonb; lower_ int := case when dir > 0 then t.f else t.f - 1 end;
begin
  select m.floors into fl from public.maps m where m.id = t.map_id;
  if dir not in (1, -1) or lower_ < 0 or lower_ + 1 >= jsonb_array_length(fl) or not coalesce(fl -> lower_ -> 'stairs' @> jsonb_build_array(jsonb_build_array(t.x, t.y)), false) then raise exception 'There are no stairs here'; end if;
  update public.tokens set f = t.f + dir where id = tid; perform private.count_steps(t, 3);
end $$;
create function public.use_door(tid uuid, door text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tokens := private.my_token(tid); m public.maps; q jsonb; a float8; b float8; c float8; d float8; u float8; px float8 := t.x + 0.5; py float8 := t.y + 0.5;
begin
  select * into m from public.maps x where x.id = t.map_id for update;
  select w into q from jsonb_array_elements(m.floors -> t.f -> 'walls') w where w ->> 'id' = door and w ->> 't' = 'door';
  if q is null or (q ->> 'secret' = 'true' and coalesce(m.doors ->> door, '') <> 'true') then raise exception 'There''s no door there'; end if;
  a := (q #>> '{p,0}')::float8; b := (q #>> '{p,1}')::float8; c := (q #>> '{p,2}')::float8; d := (q #>> '{p,3}')::float8;
  u := case when a = c and b = d then 0 else least(1, greatest(0, ((px - a) * (c - a) + (py - b) * (d - b)) / ((c - a) ^ 2 + (d - b) ^ 2))) end;
  if (a + (c - a) * u - px) ^ 2 + (b + (d - b) * u - py) ^ 2 > 1.5 then raise exception 'Get next to the door first'; end if;
  if q ->> 'lock' = 'true' and coalesce(m.doors ->> door, '') <> 'true' then raise exception 'It''s locked'; end if;
  update public.maps set doors = case when coalesce(doors ->> door, '') = 'true' then doors - door else doors || jsonb_build_object(door, true) end where id = m.id;
end $$;
create function public.switch_light(tid uuid, is_on boolean) returns void
language plpgsql security definer set search_path = '' as $$ begin perform private.my_token(tid); update public.tokens set lit = is_on where id = tid; end $$;
create function public.remember(tid uuid, lvl int, squares text) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  select m.w * m.h into n from public.tokens t join public.maps m on m.id = t.map_id join public.characters c on c.id = t.character_id where t.id = tid and m.live and c.owner_id = (select auth.uid()) and c.campaign_id = t.campaign_id and lvl between 0 and jsonb_array_length(m.floors) - 1;
  if n is null or char_length(squares) <> n or squares ~ '[^01]' then return; end if;
  insert into public.map_seen as s (token_id, f, bits) values (tid, lvl, squares::varbit) on conflict (token_id, f) do update set bits = case when bit_length(s.bits) = n then s.bits | excluded.bits else excluded.bits end;
end $$;
create function public.show_map(cid uuid, mid uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  update public.maps set live = false where campaign_id = cid and live and id is distinct from mid;
  update public.maps set live = true where campaign_id = cid and id = mid and not live;
end $$;
create function public.forget_seen(mid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select m.campaign_id into cid from public.maps m where m.id = mid; if not coalesce(private.is_sm(cid), false) then raise exception 'Only the Spy Master can do that'; end if;
  delete from public.map_seen s using public.tokens t where t.id = s.token_id and t.map_id = mid; perform private.pulse(cid);
end $$;

-- Everyone's screen learns there's a map on the table.
create function private.live_map(cid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$ select jsonb_build_object('id', m.id, 'name', m.name) from public.maps m where m.campaign_id = cid and m.live and private.is_member(cid); $$;
create or replace function public.table_state(cid uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('sm', private.is_sm(cid),
    'rolls', (select coalesce(jsonb_agg(to_jsonb(r) - 'campaign_id' order by r.at), '[]') from (select * from public.rolls x where x.campaign_id = cid order by x.at desc limit 80) r),
    'secrets', (select coalesce(jsonb_object_agg(s.roll_id, to_jsonb(s) - 'campaign_id' - 'roll_id'), '{}') from public.roll_secrets s where s.campaign_id = cid and s.roll_id in (select x.id from public.rolls x where x.campaign_id = cid order by x.at desc limit 80)),
    'calls', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('hidden_dc', (select s.dc from public.call_secrets s where s.group_id = c.group_id)) order by c.at), '[]') from public.calls c where c.campaign_id = cid and (c.roll_id is null or c.at > now() - interval '3 hours')),
    'fight', (select to_jsonb(e) from public.encounters e where e.campaign_id = cid),
    'order', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('foe', (select to_jsonb(f) from public.foes f where f.id = c.id)) order by c.init desc nulls last, c.tie desc, (c.character_id is null), c.name, c.id), '[]') from public.combatants c where c.campaign_id = cid),
    'party', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.campaign_party(cid) p),
    'map', private.live_map(cid));
$$;

-- Row level security: these tables are the Spy Master's alone.
alter table public.maps enable row level security;
alter table public.tokens enable row level security;
alter table public.map_seen enable row level security;
create policy "spy master only" on public.maps for all to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master only" on public.tokens for all to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "no one reads it directly" on public.map_seen for select to authenticated using (false);
revoke all on public.maps, public.tokens, public.map_seen from anon, authenticated;
grant select, delete on public.maps, public.tokens to authenticated;
grant insert (campaign_id, name, w, h, floors) on public.maps to authenticated;
grant update (name, w, h, floors, doors, share, locked) on public.maps to authenticated;
grant insert (map_id, campaign_id, character_id, combatant_id, name, color, x, y, f, hidden, nv, light) on public.tokens to authenticated;
grant update (name, color, x, y, f, hidden, nv, light, lit) on public.tokens to authenticated;
create function private.before_map_insert() returns trigger
language plpgsql security definer set search_path = '' as $$ begin perform pg_advisory_xact_lock(hashtext(new.campaign_id::text)); if (select count(*) from public.maps m where m.campaign_id = new.campaign_id) >= 40 then raise exception 'A campaign can hold 40 maps. Delete one first'; end if; return new; end $$;
create trigger cap before insert on public.maps for each row execute function private.before_map_insert();
create function private.before_token_insert() returns trigger
language plpgsql security definer set search_path = '' as $$ begin if (select count(*) from public.tokens t where t.map_id = new.map_id) >= 80 then raise exception 'A map can hold 80 tokens'; end if; return new; end $$;
create trigger cap before insert on public.tokens for each row execute function private.before_token_insert();

-- Map pictures, in a private folder per campaign. Players can fetch only the ones on the map that's on the table.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('maps', 'maps', false, 8388608, array['image/webp', 'image/jpeg', 'image/png']) on conflict (id) do nothing;
create function private.picture_campaign(path text) returns uuid
language sql immutable set search_path = '' as $$ select case when path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(webp|jpg|png)$' then left(path, 36)::uuid end; $$;
create function private.picture_shown(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_sm(private.picture_campaign(path)) or (private.is_member(private.picture_campaign(path)) and exists (select 1 from public.maps m, jsonb_array_elements(m.floors) f where m.campaign_id = private.picture_campaign(path) and m.live and f #>> '{img,path}' = path));
$$;
create policy "map pictures: members see what's on the table" on storage.objects for select to authenticated using (bucket_id = 'maps' and private.picture_shown(name));
create policy "map pictures: spy master adds" on storage.objects for insert to authenticated with check (bucket_id = 'maps' and private.is_sm(private.picture_campaign(name)));
create policy "map pictures: spy master removes" on storage.objects for delete to authenticated using (bucket_id = 'maps' and private.is_sm(private.picture_campaign(name)));

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'private'::regnamespace and (p.proname like 'map\_%' or p.proname in ('before_map_update', 'after_map_change', 'after_token_change', 'after_character_moves_out', 'my_token', 'count_steps', 'live_map', 'before_map_insert', 'before_token_insert', 'picture_campaign', 'picture_shown')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function private.live_map(uuid), private.picture_campaign(text), private.picture_shown(text) to authenticated;
revoke execute on function public.map_state(uuid, uuid, uuid[], text), public.move_token(uuid, jsonb), public.climb(uuid, int), public.use_door(uuid, text), public.switch_light(uuid, boolean), public.remember(uuid, int, text), public.show_map(uuid, uuid), public.forget_seen(uuid) from public, anon;
grant execute on function public.map_state(uuid, uuid, uuid[], text), public.move_token(uuid, jsonb), public.climb(uuid, int), public.use_door(uuid, text), public.switch_light(uuid, boolean), public.remember(uuid, int, text), public.show_map(uuid, uuid), public.forget_seen(uuid) to authenticated;
