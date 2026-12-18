-- Encounters the Spy Master writes ahead of time: groups of enemies, when each group arrives, and notes. Players never get any of it.
-- The running fight lives in public.encounters, so these are called setups here.
create table public.setups (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  threat int not null default 1 check (threat between 0 and 3), agents int not null default 4 check (agents between 1 and 12),
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 60000), -- groups and notes
  run jsonb check (run is null or (jsonb_typeof(run) = 'object' and octet_length(run::text) < 4000)), -- while it's being played: which fight it belongs to and which groups have arrived
  v int not null default 1, created_at timestamptz not null default now()
);
create index on public.setups (campaign_id);
create function private.before_setup_insert() returns trigger
language plpgsql security definer set search_path = '' as $$ begin if (select count(*) from public.setups s where s.campaign_id = new.campaign_id) >= 100 then raise exception 'A campaign can hold 100 encounters. Delete an old one first'; end if; return new; end $$;
create trigger cap before insert on public.setups for each row execute function private.before_setup_insert();
alter table public.setups enable row level security;
create policy "spy master only" on public.setups for all to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
revoke all on public.setups from anon, authenticated;
grant select, delete on public.setups to authenticated;
grant insert (campaign_id, name, threat, agents, data), update (name, threat, agents, data, run, v) on public.setups to authenticated;
revoke execute on function private.before_setup_insert() from public, anon, authenticated;

-- The same as before, with an enemy's variants and training coming along.
create or replace function public.add_foes(cid uuid, f jsonb, howmany int default 1) returns void
language plpgsql security definer set search_path = '' as $$
declare rnd int; base text := left(btrim(coalesce(f ->> 'name', '')), 50); nid uuid; had int; hp0 int := private.num(f -> 'hp', 1, 999, 1);
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  select e.round into rnd from public.encounters e where e.campaign_id = cid; if rnd is null then raise exception 'Start a fight first'; end if;
  if base = '' then raise exception 'Name the enemy'; end if; howmany := least(12, greatest(1, howmany));
  if (select count(*) from public.combatants c where c.campaign_id = cid) + howmany > 60 then raise exception 'That''s the limit of 60 in a fight'; end if;
  select coalesce(max(case when c.name = base then 1 else substring(c.name from '(\d{1,4})$')::int end), 0) into had from public.combatants c
    where c.campaign_id = cid and c.character_id is null and (c.name = base or (left(c.name, char_length(base) + 1) = base || ' ' and substring(c.name from char_length(base) + 2) ~ '^\d{1,4}$'));
  for i in 1 .. howmany loop
    insert into public.combatants (campaign_id, name, hidden, tie, from_round) values (cid, case when had + howmany = 1 then base else base || ' ' || (had + i) end, coalesce(f ->> 'hidden', '') = 'true', 10 + 2 * private.num(f -> 'dex', -5, 10, 0), greatest(1, rnd)) returning id into nid;
    insert into public.foes (id, campaign_id, block, hp, max_hp, ac, atk, mook, vest, state) values (nid, cid, left(f ->> 'block', 60), hp0, hp0, private.num(f -> 'ac', 0, 40, 10), private.num(f -> 'atk', -10, 30, 0), coalesce(f ->> 'mook', '') = 'true', coalesce(f ->> 'vest', '') = 'true',
      case when jsonb_typeof(f -> 'state') = 'object' and octet_length((f -> 'state')::text) < 2000 then f -> 'state' else '{}' end);
  end loop;
end $$;

-- The same as before, with the encounters being played. Row level security leaves that list empty for players.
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
    'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name, t.id), '[]') from public.tokens t join public.maps m on m.id = t.map_id where t.campaign_id = cid and m.live and t.combatant_id is null and t.foe -> 'hp' > '0'::jsonb),
    'mission', (select to_jsonb(m) || jsonb_build_object('desk', (select to_jsonb(s) - 'mission_id' - 'campaign_id' from public.mission_secrets s where s.mission_id = m.id),
        'items', (select coalesce(jsonb_agg(to_jsonb(i) - 'campaign_id' - 'mission_id' order by i.at, i.id), '[]') from public.mission_items i where i.mission_id = m.id))
      from public.missions m where m.campaign_id = cid and m.active),
    'past', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'result', p.result, 'awards', p.awards, 'hidden', p.hidden) order by p.created_at desc), '[]')
      from (select * from public.missions m where m.campaign_id = cid and not m.active order by m.created_at desc limit 20) p),
    'handouts', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'title', h.title, 'img', h.img, 'hidden', h.hidden, 'to_all', h.to_all, 'at', h.at, 'v', h.v,
        'to', (select coalesce(jsonb_agg(x.character_id order by x.character_id), '[]') from public.handout_to x where x.handout_id = h.id),
        'readers', (select coalesce(jsonb_agg(x.user_id order by x.user_id), '[]') from public.handout_reads x where x.handout_id = h.id)) order by h.at desc, h.id), '[]') from public.handouts h where h.campaign_id = cid),
    'whispers', (select coalesce(jsonb_agg(to_jsonb(w) - 'campaign_id' order by w.at, w.id), '[]') from (select * from public.whispers x where x.campaign_id = cid order by x.at desc limit 200) w),
    'chase', private.chase_state(cid),
    'setups', (select coalesce(jsonb_agg(to_jsonb(s) - 'campaign_id' order by s.name, s.id), '[]') from public.setups s where s.campaign_id = cid and s.run is not null));
$$;
