-- The mission board. Players see a mission once the Spy Master shows it, and never the alarm, the slips or the private notes.
create table public.missions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  active boolean not null default true, hidden boolean not null default true,
  threat int not null default 1 check (threat between 0 and 3), phase int not null default 1 check (phase between 1 and 6),
  objective text not null default '' check (char_length(objective) <= 600), clean text not null default '' check (char_length(clean) <= 400),
  approach text not null default '' check (approach in ('', 'Ghost', 'Cover', 'Breach')),
  entry text not null default '' check (char_length(entry) <= 300), task text not null default '' check (char_length(task) <= 300), exfil text not null default '' check (char_length(exfil) <= 300),
  locked boolean not null default false, bonus boolean not null default false,
  questions int not null default 0 check (questions between 0 and 20), pool int not null default 0 check (pool between 0 and 60), conts int not null default 0 check (conts between 0 and 20),
  shown_alarm int check (shown_alarm between 0 and 3), -- the last level the Spy Master revealed. The real one is in mission_secrets
  result text not null default '' check (result in ('', 'Clean', 'Dirty', 'Failed')),
  awards jsonb not null default '{}' check (jsonb_typeof(awards) = 'object' and octet_length(awards::text) < 6000), -- medals by agent
  created_at timestamptz not null default now(),
  unique (id, campaign_id)
);
create unique index missions_one_active on public.missions (campaign_id) where active;
create index on public.missions (campaign_id);
create table public.mission_secrets (
  mission_id uuid primary key, campaign_id uuid not null,
  alarm int not null default 0 check (alarm between 0 and 3), slips int not null default 0 check (slips between 0 and 9),
  cooled boolean not null default false, -- the one check that calms things down has been used
  notes text not null default '' check (char_length(notes) <= 4000),
  foreign key (mission_id, campaign_id) references public.missions (id, campaign_id) on delete cascade
);
create index on public.mission_secrets (mission_id, campaign_id);
create table public.mission_items (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null, campaign_id uuid not null,
  kind text not null check (kind in ('goal', 'intel', 'clock')),
  body text not null check (char_length(btrim(body)) between 1 and 600),
  hidden boolean not null default true, done boolean not null default false,
  n int not null default 0 check (n between 0 and 999), unit text not null default 'rounds' check (unit in ('rounds', 'minutes', 'steps')),
  at timestamptz not null default clock_timestamp(),
  foreign key (mission_id, campaign_id) references public.missions (id, campaign_id) on delete cascade
);
create index on public.mission_items (mission_id, campaign_id);

create trigger live after insert or update or delete on public.missions for each row execute function private.on_live_change();
create function private.after_item_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.hidden, true) and coalesce(new.hidden, true) then return null; end if;
  if exists (select 1 from public.missions m where m.id = coalesce(new.mission_id, old.mission_id) and not m.hidden) then perform private.pulse(coalesce(new.campaign_id, old.campaign_id)); end if;
  return null;
end $$;
create trigger live after insert or update or delete on public.mission_items for each row execute function private.after_item_change();

-- Revealing the alarm goes in everyone's log, and so does losing the plan.
create function private.after_mission_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.hidden then return null; end if;
  if new.shown_alarm is distinct from old.shown_alarm and new.shown_alarm is not null then
    insert into public.rolls (campaign_id, who, kind, label) values (new.campaign_id, 'Spy Master', 'event', 'Alarm level: ' || (array['Quiet', 'Suspicious', 'Alert', 'Lockdown'])[new.shown_alarm + 1]);
  end if;
  if old.bonus and not new.bonus and new.locked then insert into public.rolls (campaign_id, who, kind, label) values (new.campaign_id, 'Spy Master', 'event', 'The plan is broken. No more Plan bonus'); end if;
  return null;
end $$;
create trigger told after update on public.missions for each row execute function private.after_mission_update();

-- Clocks counted in rounds run by themselves during a fight.
create function private.after_round() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  if new.round <= greatest(1, old.round) then return null; end if; -- the first round hasn't been played yet
  for c in update public.mission_items i set n = i.n - 1 from public.missions m where m.id = i.mission_id and m.campaign_id = new.campaign_id and m.active and i.kind = 'clock' and i.unit = 'rounds' and i.n > 0 and not i.done returning i.body, i.n, i.hidden or m.hidden as quiet loop
    if c.n = 0 then insert into public.rolls (campaign_id, who, kind, label, secret) values (new.campaign_id, 'Spy Master', 'event', left(c.body, 60) || ': time is up', c.quiet); end if;
  end loop;
  return null;
end $$;
create trigger clocks after update of round on public.encounters for each row execute function private.after_round();

create function public.new_mission(cid uuid, title text, lvl int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  perform pg_advisory_xact_lock(hashtext(cid::text));
  if exists (select 1 from public.missions m where m.campaign_id = cid and m.active) then raise exception 'Close the current mission first'; end if;
  if (select count(*) from public.missions m where m.campaign_id = cid) >= 200 then raise exception 'A campaign can hold 200 missions. Delete an old one first'; end if;
  insert into public.missions (campaign_id, name, threat, questions, pool, conts) values (cid, btrim(title), lvl, (array[4, 3, 2, 1])[lvl + 1], (array[0, 4, 8, 12])[lvl + 1], (array[1, 2, 2, 3])[lvl + 1]) returning id into mid;
  insert into public.mission_secrets (mission_id, campaign_id) values (mid, cid);
  return mid;
end $$;
-- The team writes its own plan, until the Spy Master locks it.
create function public.write_plan(mid uuid, part text, txt text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.missions;
begin
  select * into m from public.missions x where x.id = mid for update;
  if m.id is null or not private.is_member(m.campaign_id) or (m.hidden and not private.is_sm(m.campaign_id)) then raise exception 'That mission is gone'; end if;
  if m.locked then raise exception 'The plan is locked'; end if;
  if not m.active or (m.phase > 2 and not private.is_sm(m.campaign_id)) then raise exception 'Planning is over'; end if;
  txt := btrim(coalesce(txt, '')); if char_length(txt) > 300 then raise exception 'Keep each line under 300 characters'; end if;
  case part when 'approach' then update public.missions set approach = txt where id = mid; when 'entry' then update public.missions set entry = txt where id = mid;
    when 'task' then update public.missions set task = txt where id = mid; when 'exfil' then update public.missions set exfil = txt where id = mid; else raise exception 'There''s no such part of a plan'; end case;
end $$;

alter table public.missions enable row level security; alter table public.mission_secrets enable row level security; alter table public.mission_items enable row level security;
create policy "members see missions they've been shown" on public.missions for select to authenticated using (private.is_sm(campaign_id) or (not hidden and private.is_member(campaign_id)));
create policy "spy master edits missions" on public.missions for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master deletes missions" on public.missions for delete to authenticated using (private.is_sm(campaign_id));
create policy "spy master only" on public.mission_secrets for select to authenticated using (private.is_sm(campaign_id));
create policy "spy master edits secrets" on public.mission_secrets for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "members see what's shown" on public.mission_items for select to authenticated using (private.is_sm(campaign_id) or (not hidden and private.is_member(campaign_id) and exists (select 1 from public.missions m where m.id = mission_id and not m.hidden)));
create policy "spy master adds items" on public.mission_items for insert to authenticated with check (private.is_sm(campaign_id));
create policy "spy master edits items" on public.mission_items for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master removes items" on public.mission_items for delete to authenticated using (private.is_sm(campaign_id));
revoke all on public.missions, public.mission_secrets, public.mission_items from anon, authenticated;
grant select, delete on public.missions, public.mission_items to authenticated; grant select on public.mission_secrets to authenticated;
grant update (name, active, hidden, threat, phase, objective, clean, approach, entry, task, exfil, locked, bonus, questions, pool, conts, shown_alarm, result, awards) on public.missions to authenticated;
grant update (alarm, slips, cooled, notes) on public.mission_secrets to authenticated;
grant insert (mission_id, campaign_id, kind, body, hidden, done, n, unit), update (body, hidden, done, n, unit) on public.mission_items to authenticated;
create function private.before_item_insert() returns trigger
language plpgsql security definer set search_path = '' as $$ begin if (select count(*) from public.mission_items i where i.mission_id = new.mission_id) >= 100 then raise exception 'A mission can hold 100 notes, goals and clocks'; end if; return new; end $$;
create trigger cap before insert on public.mission_items for each row execute function private.before_item_insert();

-- The same as before, with the mission on the board and the ones before it. Row level security decides what each person gets.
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
      from (select * from public.missions m where m.campaign_id = cid and not m.active order by m.created_at desc limit 20) p));
$$;

revoke execute on function private.after_item_change(), private.after_mission_update(), private.after_round(), private.before_item_insert() from public, anon, authenticated;
revoke execute on function public.new_mission(uuid, text, int), public.write_plan(uuid, text, text) from public, anon;
grant execute on function public.new_mission(uuid, text, int), public.write_plan(uuid, text, text) to authenticated;
