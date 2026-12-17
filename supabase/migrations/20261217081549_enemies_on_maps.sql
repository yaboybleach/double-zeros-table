-- Enemies can stand on a map with their stats before any fight starts, join one when it does, and keep their HP when it ends.
-- Only the Spy Master ever gets these numbers. Players' copies of a token leave them out.
alter table public.tokens add column foe jsonb check (foe is null or (jsonb_typeof(foe) = 'object' and octet_length(foe::text) < 600
  and coalesce(jsonb_typeof(foe -> 'hp'), '') = 'number' and coalesce(jsonb_typeof(foe -> 'max'), '') = 'number'));
grant insert (foe), update (foe) on public.tokens to authenticated; -- row level security keeps both to the Spy Master

-- Puts enemies from a map into the fight that's running. Anyone no agent on the map can see joins hidden, so the turn order gives nothing away.
create function public.join_fight(cid uuid, who uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare rnd int; t public.tokens; m public.maps; g private.geo; nid uuid; nm text; base text; k int; n int := 0; unseen boolean; fog text;
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  select e.round into rnd from public.encounters e where e.campaign_id = cid for update; if rnd is null then raise exception 'Start a fight first'; end if;
  for t in select * from public.tokens x where x.campaign_id = cid and x.id = any (who[1:80]) and x.foe is not null and x.combatant_id is null and x.foe -> 'hp' > '0'::jsonb order by x.map_id, x.name, x.id for update loop
    if (select count(*) from public.combatants c where c.campaign_id = cid) >= 60 then raise exception 'That''s the limit of 60 in a fight'; end if;
    if m.id is distinct from t.map_id then select * into m from public.maps x where x.id = t.map_id; g := private.map_geo(m); end if;
    fog := coalesce(substr(m.floors -> t.f ->> 'fog', t.y * m.w + t.x + 1, 1), '0');
    unseen := t.hidden or (fog <> '2' and exists (select 1 from public.tokens e where e.map_id = m.id and e.character_id is not null)
      and (fog = '1' or not exists (select 1 from public.tokens e where e.map_id = m.id and e.character_id is not null and private.map_sees(g, e.x, e.y, e.f, e.nv, t.x, t.y, t.f))));
    nm := t.name; base := left(regexp_replace(t.name, ' \d{1,4}$', ''), 50); k := 2;
    while exists (select 1 from public.combatants c where c.campaign_id = cid and c.name = nm) loop nm := base || ' ' || k; k := k + 1; end loop;
    insert into public.combatants (campaign_id, name, hidden, tie, from_round) values (cid, nm, unseen, 10 + 2 * private.num(t.foe -> 'dex', -5, 10, 0), greatest(1, rnd)) returning id into nid;
    insert into public.foes (id, campaign_id, block, hp, max_hp, ac, atk, mook, vest) values (nid, cid, left(t.foe ->> 'block', 60), private.num(t.foe -> 'hp', 1, 999, 1), private.num(t.foe -> 'max', 1, 999, 1),
      private.num(t.foe -> 'ac', 0, 40, 10), private.num(t.foe -> 'atk', -10, 30, 0), coalesce(t.foe ->> 'mook', '') = 'true', coalesce(t.foe ->> 'vest', '') = 'true');
    update public.tokens set combatant_id = nid, name = nm where id = t.id; n := n + 1;
  end loop;
  return n;
end $$;

-- When an enemy leaves the fight, or the fight ends, their token keeps the stats and the HP they had left.
create function private.before_combatant_leaves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.character_id is null then
    update public.tokens t set foe = jsonb_build_object('block', o.block, 'hp', o.hp, 'max', o.max_hp, 'ac', o.ac, 'atk', o.atk, 'dex', (old.tie - 10) / 2, 'mook', o.mook, 'vest', o.vest), combatant_id = null
      from public.foes o where o.id = old.id and t.combatant_id = old.id;
  end if;
  return old;
end $$;
create trigger tokens_remember before delete on public.combatants for each row execute function private.before_combatant_leaves();

-- The same as before, with an enemy's stats added for the Spy Master and enemies who went down staying down after the fight.
create or replace function public.map_state(cid uuid, mid uuid default null, eyes uuid[] default null, have text default null) returns jsonb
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
      'down', coalesce(case when c.id is not null then c.data -> 'card' -> 'hp' = '0'::jsonb when o.id is not null then o.hp = 0 else t.foe -> 'hp' = '0'::jsonb end, false),
      'acting', coalesce((select bool_or(b.acting) from public.combatants b where b.campaign_id = cid and (b.id = t.combatant_id or b.character_id = t.character_id)), false))
      || case when plain then jsonb_build_object('combatant_id', t.combatant_id, 'foe', t.foe) else '{}' end order by t.character_id is not null, t.name, t.id), '[]') into toks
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

-- The same as before, with the enemies waiting on the map that's on the table. Row level security leaves that list empty for players.
create or replace function public.table_state(cid uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('sm', private.is_sm(cid),
    'rolls', (select coalesce(jsonb_agg(to_jsonb(r) - 'campaign_id' order by r.at), '[]') from (select * from public.rolls x where x.campaign_id = cid order by x.at desc limit 80) r),
    'secrets', (select coalesce(jsonb_object_agg(s.roll_id, to_jsonb(s) - 'campaign_id' - 'roll_id'), '{}') from public.roll_secrets s where s.campaign_id = cid and s.roll_id in (select x.id from public.rolls x where x.campaign_id = cid order by x.at desc limit 80)),
    'calls', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('hidden_dc', (select s.dc from public.call_secrets s where s.group_id = c.group_id)) order by c.at), '[]') from public.calls c where c.campaign_id = cid and (c.roll_id is null or c.at > now() - interval '3 hours')),
    'fight', (select to_jsonb(e) from public.encounters e where e.campaign_id = cid),
    'order', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('foe', (select to_jsonb(f) from public.foes f where f.id = c.id)) order by c.init desc nulls last, c.tie desc, (c.character_id is null), c.name, c.id), '[]') from public.combatants c where c.campaign_id = cid),
    'party', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.campaign_party(cid) p),
    'map', private.live_map(cid),
    'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name, t.id), '[]') from public.tokens t join public.maps m on m.id = t.map_id where t.campaign_id = cid and m.live and t.combatant_id is null and t.foe -> 'hp' > '0'::jsonb));
$$;

revoke execute on function private.before_combatant_leaves() from public, anon, authenticated;
revoke execute on function public.join_fight(uuid, uuid[]) from public, anon;
grant execute on function public.join_fight(uuid, uuid[]) to authenticated;
