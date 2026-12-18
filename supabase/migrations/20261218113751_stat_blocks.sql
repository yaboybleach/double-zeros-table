-- Enemies remember more than their HP: which abilities they've used, shots fired, conditions, variants, and a rogue agent's training and weapons.
-- It goes with them from the map into a fight and back. Like the rest of an enemy's numbers, only the Spy Master ever gets it.
alter table public.foes add column state jsonb not null default '{}' check (jsonb_typeof(state) = 'object' and octet_length(state::text) < 2000);
grant update (state) on public.foes to authenticated; -- row level security keeps it to the Spy Master
alter table public.tokens drop constraint tokens_foe_check, add constraint tokens_foe_check check (foe is null or (jsonb_typeof(foe) = 'object' and octet_length(foe::text) < 3600
  and coalesce(jsonb_typeof(foe -> 'hp'), '') = 'number' and coalesce(jsonb_typeof(foe -> 'max'), '') = 'number'));

-- The same as before, with the state and the Spy Master's note going along.
create or replace function public.join_fight(cid uuid, who uuid[]) returns int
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
    insert into public.foes (id, campaign_id, block, hp, max_hp, ac, atk, mook, vest, state, note) values (nid, cid, left(t.foe ->> 'block', 60), private.num(t.foe -> 'hp', 1, 999, 1), private.num(t.foe -> 'max', 1, 999, 1),
      private.num(t.foe -> 'ac', 0, 40, 10), private.num(t.foe -> 'atk', -10, 30, 0), coalesce(t.foe ->> 'mook', '') = 'true', coalesce(t.foe ->> 'vest', '') = 'true',
      case when jsonb_typeof(t.foe -> 'state') = 'object' and octet_length((t.foe -> 'state')::text) < 2000 then t.foe -> 'state' else '{}' end, left(coalesce(t.foe ->> 'note', ''), 300));
    update public.tokens set combatant_id = nid, name = nm where id = t.id; n := n + 1;
  end loop;
  return n;
end $$;
create or replace function private.before_combatant_leaves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.character_id is null then
    update public.tokens t set foe = jsonb_build_object('block', o.block, 'hp', o.hp, 'max', o.max_hp, 'ac', o.ac, 'atk', o.atk, 'dex', (old.tie - 10) / 2, 'mook', o.mook, 'vest', o.vest, 'state', o.state, 'note', o.note), combatant_id = null
      from public.foes o where o.id = old.id and t.combatant_id = old.id;
  end if;
  return old;
end $$;
