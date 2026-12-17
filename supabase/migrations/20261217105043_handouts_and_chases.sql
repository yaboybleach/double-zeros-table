-- Handouts, secret messages and chases.

-- Handouts: a title, some text and maybe a picture. A draft is the Spy Master's alone. Then it goes to everyone, or only to the agents picked.
create table public.handouts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  body text not null default '' check (char_length(body) <= 8000),
  img text check (img is null or (char_length(img) <= 90 and left(img, 37) = campaign_id::text || '/')), -- a path in the private handouts bucket
  hidden boolean not null default true, to_all boolean not null default false,
  v int not null default 1, at timestamptz not null default clock_timestamp(),
  unique (id, campaign_id)
);
create index on public.handouts (campaign_id, at);
create table public.handout_to (
  handout_id uuid not null, campaign_id uuid not null, character_id uuid not null references public.characters (id) on delete cascade,
  primary key (handout_id, character_id), foreign key (handout_id, campaign_id) references public.handouts (id, campaign_id) on delete cascade
);
create index on public.handout_to (character_id);
create table public.handout_reads (
  handout_id uuid not null, campaign_id uuid not null, user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (handout_id, user_id), foreign key (handout_id, campaign_id) references public.handouts (id, campaign_id) on delete cascade
);
create index on public.handout_reads (user_id);
-- Private lines: one per agent, between its player and the Spy Master.
create table public.whispers (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  from_sm boolean not null, body text not null check (char_length(btrim(body)) between 1 and 1000),
  at timestamptz not null default clock_timestamp(), seen boolean not null default false
);
create index on public.whispers (campaign_id, at);
create index on public.whispers (character_id, at);

create function private.my_agent(chid uuid, cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.characters c where c.id = chid and c.campaign_id = cid and c.owner_id = (select auth.uid())) and private.is_member(cid); $$;
create function private.sees_handout(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.handouts h where h.id = hid and (private.is_sm(h.campaign_id) or (not h.hidden and private.is_member(h.campaign_id)
    and (h.to_all or exists (select 1 from public.handout_to x where x.handout_id = h.id and private.my_agent(x.character_id, h.campaign_id))))));
$$;
create function private.before_handout_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then if (select count(*) from public.handouts h where h.campaign_id = new.campaign_id) >= 200 then raise exception 'A campaign can hold 200 handouts. Delete an old one first'; end if;
  elsif new.title is distinct from old.title or new.body is distinct from old.body or new.img is distinct from old.img then new.v := old.v + 1; end if;
  return new;
end $$;
create trigger tidy before insert or update on public.handouts for each row execute function private.before_handout_write();
create trigger live after insert or update or delete on public.handouts for each row execute function private.on_live_change();
create function private.pulse_row() returns trigger
language plpgsql security definer set search_path = '' as $$ begin perform private.pulse(coalesce(new.campaign_id, old.campaign_id)); return null; end $$;
create trigger live after insert on public.handout_reads for each row execute function private.pulse_row();
create trigger live after insert or update or delete on public.whispers for each row execute function private.pulse_row();

-- Hands it out. With no agents picked, everyone gets it.
create function public.give_handout(hid uuid, agents uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.handouts; n int;
begin
  select * into h from public.handouts x where x.id = hid for update;
  if h.id is null or not private.is_sm(h.campaign_id) then raise exception 'Only the Spy Master can do that'; end if;
  if agents is null then
    if h.to_all and not h.hidden then return; end if;
    update public.handouts set hidden = false, to_all = true, at = case when h.hidden then clock_timestamp() else h.at end where id = hid;
    insert into public.rolls (campaign_id, who, kind, label) values (h.campaign_id, 'Spy Master', 'event', 'New handout: ' || h.title);
  else
    insert into public.handout_to (handout_id, campaign_id, character_id) select hid, h.campaign_id, c.id from public.characters c where c.id = any (agents[1:40]) and c.campaign_id = h.campaign_id on conflict do nothing;
    get diagnostics n = row_count; if n = 0 and h.hidden then raise exception 'Pick who gets it'; end if;
    update public.handouts set hidden = false, at = case when h.hidden then clock_timestamp() else h.at end where id = hid;
    if n > 0 and not h.hidden then perform private.pulse(h.campaign_id); end if;
  end if;
end $$;
create function public.take_back(hid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.handouts;
begin
  select * into h from public.handouts x where x.id = hid for update;
  if h.id is null or not private.is_sm(h.campaign_id) then raise exception 'Only the Spy Master can do that'; end if;
  delete from public.handout_to where handout_id = hid; delete from public.handout_reads where handout_id = hid;
  update public.handouts set hidden = true, to_all = false where id = hid;
end $$;
-- An agent who was given something in secret can show it to the team.
create function public.share_handout(hid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.handouts; nm text;
begin
  select * into h from public.handouts x where x.id = hid for update;
  if h.id is null or h.hidden or h.to_all then raise exception 'There''s nothing to show'; end if;
  select c.codename into nm from public.handout_to x join public.characters c on c.id = x.character_id where x.handout_id = hid and private.my_agent(c.id, h.campaign_id) order by c.codename limit 1;
  if nm is null then raise exception 'You don''t have that handout'; end if;
  update public.handouts set to_all = true where id = hid;
  insert into public.rolls (campaign_id, who, kind, label) values (h.campaign_id, nm, 'event', 'showed the team: ' || h.title);
end $$;
create function public.read_handout(hid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.sees_handout(hid) then raise exception 'You don''t have that handout'; end if;
  insert into public.handout_reads (handout_id, campaign_id, user_id) select h.id, h.campaign_id, auth.uid() from public.handouts h where h.id = hid and not private.is_sm(h.campaign_id) on conflict do nothing;
end $$;
create function public.whisper(cid uuid, agents uuid[], txt text) returns void
language plpgsql security definer set search_path = '' as $$
declare sm boolean := private.is_sm(cid); n int;
begin
  if not private.is_member(cid) then raise exception 'You are not in this campaign'; end if;
  txt := btrim(coalesce(txt, '')); if txt = '' then raise exception 'Write something first'; end if; if char_length(txt) > 1000 then raise exception 'Keep it under 1000 characters'; end if;
  if (select count(*) from public.whispers w join public.characters c on c.id = w.character_id where w.campaign_id = cid and w.at > clock_timestamp() - interval '30 seconds' and w.from_sm = sm and (sm or c.owner_id = auth.uid())) >= 40 then raise exception 'Slow down. That''s a lot of messages'; end if;
  insert into public.whispers (campaign_id, character_id, from_sm, body) select cid, c.id, sm, txt from public.characters c
    where c.id = any (agents[1:40]) and c.campaign_id = cid and case when sm then c.owner_id <> auth.uid() else c.owner_id = auth.uid() end;
  get diagnostics n = row_count; if n = 0 then raise exception 'Pick whose line it goes on'; end if;
  delete from public.whispers w where w.character_id = any (agents) and w.campaign_id = cid and w.at < (select y.at from public.whispers y where y.character_id = w.character_id and y.campaign_id = cid order by y.at desc offset 299 limit 1);
end $$;
create function public.heard(chid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid; sm boolean;
begin
  select c.campaign_id into cid from public.characters c where c.id = chid; sm := coalesce(private.is_sm(cid), false);
  if not sm and not coalesce(private.my_agent(chid, cid), false) then raise exception 'That isn''t your line'; end if;
  update public.whispers set seen = true where character_id = chid and campaign_id = cid and not seen and from_sm <> sm;
end $$;

-- Chases. The page works out each beat by the rules in site/chase.js. The database decides who may move whom, and who may see what.
create table public.chases (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  id uuid not null default gen_random_uuid(), kind text not null check (kind in ('foot', 'wheels')),
  beat int not null default 0 check (beat between 0 and 999), -- beat 0 is the opening
  hidden boolean not null default true, note text not null default '' check (char_length(note) <= 300)
);
create table public.runners (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.chases (campaign_id) on delete cascade,
  side text not null check (side in ('quarry', 'pursuer')), after uuid references public.runners (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade, name text not null check (char_length(btrim(name)) between 1 and 60),
  gap int not null default 3 check (gap between 0 and 6),
  stats jsonb not null default '{}' check (jsonb_typeof(stats) = 'object' and octet_length(stats::text) < 2000),
  stam int not null default 0 check (stam between 0 and 99), dry int not null default 0 check (dry between 0 and 99), fails int not null default 0 check (fails between 0 and 2),
  bleeding boolean not null default false, hobbled boolean not null default false, dur int not null default 0 check (dur between 0 and 999),
  edge int not null default 0 check (edge between -1 and 1), man text check (char_length(man) <= 12), push boolean not null default false, total int, roll_id uuid,
  out text not null default '' check (out in ('', 'caught', 'held', 'fight', 'lost', 'away', 'spent', 'wrecked')),
  at timestamptz not null default clock_timestamp(),
  check ((side = 'quarry') = (after is null)), unique (campaign_id, character_id)
);
create index on public.runners (campaign_id); create index on public.runners (after); create index on public.runners (character_id);
create trigger live after insert or update or delete on public.chases for each row execute function private.on_live_change();
create function private.after_runner_change() returns trigger
language plpgsql security definer set search_path = '' as $$ begin if exists (select 1 from public.chases c where c.campaign_id = coalesce(new.campaign_id, old.campaign_id) and not c.hidden) then perform private.pulse(coalesce(new.campaign_id, old.campaign_id)); end if; return null; end $$;
create trigger live after insert or update or delete on public.runners for each row execute function private.after_runner_change();
create function private.before_runner_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.runners r where r.campaign_id = new.campaign_id) >= 24 then raise exception 'A chase can hold 24'; end if;
  if new.after is not null and not exists (select 1 from public.runners r where r.id = new.after and r.campaign_id = new.campaign_id and r.side = 'quarry') then raise exception 'Pick who they''re after'; end if;
  if new.character_id is not null and not exists (select 1 from public.characters c where c.id = new.character_id and c.campaign_id = new.campaign_id) then raise exception 'That agent isn''t in this campaign'; end if;
  return new;
end $$;
create trigger fits before insert on public.runners for each row execute function private.before_runner_insert();

-- Players get their team's runners whole. Of anyone else they get a name, a Gap and how it ended.
create function private.chase_state(cid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(c) - 'campaign_id' || jsonb_build_object('runners', (select coalesce(jsonb_agg(case when private.is_sm(cid) or r.character_id is not null then to_jsonb(r) - 'campaign_id' - 'at'
      else jsonb_build_object('id', r.id, 'side', r.side, 'after', r.after, 'character_id', null, 'name', r.name, 'gap', r.gap, 'out', r.out) end
      || jsonb_build_object('car', r.stats -> 'car', 'moved', r.man is not null) order by r.side desc, r.at, r.id), '[]') from public.runners r where r.campaign_id = cid))
  from public.chases c where c.campaign_id = cid and private.is_member(cid) and (not c.hidden or private.is_sm(cid));
$$;
create function public.chase_move(rid uuid, how text, pushing boolean default false, rolled uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runners; c public.chases; t int; sm boolean;
begin
  select * into r from public.runners x where x.id = rid for update; select * into c from public.chases x where x.campaign_id = r.campaign_id;
  if r.id is null then raise exception 'That chase is over'; end if; sm := private.is_sm(r.campaign_id);
  if not sm and (c.hidden or r.character_id is null or not private.my_agent(r.character_id, r.campaign_id)) then raise exception 'You can only move your own agents'; end if;
  if r.out <> '' then raise exception '% is out of the chase', r.name; end if;
  if r.man is not null then raise exception '% has already moved this beat', r.name; end if;
  if how !~ '^[a-z]{3,12}$' then raise exception 'Pick a move'; end if;
  if rolled is not null then
    select x.total into t from public.rolls x where x.id = rolled and x.campaign_id = r.campaign_id and x.user_id = auth.uid() and x.kind = 'check' and x.at > clock_timestamp() - interval '5 minutes';
    if t is null or exists (select 1 from public.runners x where x.roll_id = rolled) then raise exception 'That roll can''t be used'; end if;
  elsif how not in ('stop', 'hold') then raise exception 'That move needs a roll'; end if;
  update public.runners set man = how, push = coalesce(pushing, false), total = t, roll_id = rolled where id = rid;
end $$;
-- Ends the beat with what the Spy Master's page worked out. A second press or a second tab does nothing.
create function public.chase_beat(cid uuid, at_beat int, rows jsonb, lines jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.chases; q jsonb;
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  select * into c from public.chases x where x.campaign_id = cid for update; if c.id is null or c.beat <> at_beat then return; end if;
  if jsonb_typeof(rows) is distinct from 'array' or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) > 80 then raise exception 'That beat doesn''t add up'; end if;
  for q in select * from jsonb_array_elements(rows) loop
    update public.runners set gap = private.num(q -> 'gap', 0, 6, gap), stam = private.num(q -> 'stam', 0, 99, stam), dry = private.num(q -> 'dry', 0, 99, dry), fails = private.num(q -> 'fails', 0, 2, fails), dur = private.num(q -> 'dur', 0, 999, dur), out = coalesce(q ->> 'out', out)
      where id = (q ->> 'id')::uuid and campaign_id = cid;
  end loop;
  update public.runners set man = null, push = false, total = null, roll_id = null, edge = 0 where campaign_id = cid;
  for q in select * from jsonb_array_elements(lines) loop insert into public.rolls (campaign_id, who, kind, label, secret) values (cid, 'Spy Master', 'event', left(q ->> 't', 120), c.hidden or coalesce(q ->> 'secret', '') = 'true'); end loop;
  update public.chases set beat = beat + 1, note = '' where campaign_id = cid;
end $$;
create function private.after_chase() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then if old.hidden and not new.hidden and new.beat = 0 then insert into public.rolls (campaign_id, who, kind, label) values (new.campaign_id, 'Spy Master', 'event', 'A chase is on'); end if; return null; end if;
  if not old.hidden and exists (select 1 from public.campaigns c where c.id = old.campaign_id) then insert into public.rolls (campaign_id, who, kind, label) values (old.campaign_id, 'Spy Master', 'event', 'The chase is over'); end if;
  return null;
end $$;
create trigger told after update or delete on public.chases for each row execute function private.after_chase();

-- The same as before, with handouts, private lines and the chase. Row level security decides what each person gets.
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
    'chase', private.chase_state(cid));
$$;

alter table public.handouts enable row level security; alter table public.handout_to enable row level security; alter table public.handout_reads enable row level security;
alter table public.whispers enable row level security; alter table public.chases enable row level security; alter table public.runners enable row level security;
create policy "people see what they were given" on public.handouts for select to authenticated using (private.is_sm(campaign_id) or private.sees_handout(id));
create policy "spy master writes handouts" on public.handouts for insert to authenticated with check (private.is_sm(campaign_id));
create policy "spy master edits handouts" on public.handouts for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master deletes handouts" on public.handouts for delete to authenticated using (private.is_sm(campaign_id));
create policy "spy master, or the agent's player" on public.handout_to for select to authenticated using (private.is_sm(campaign_id) or (private.my_agent(character_id, campaign_id) and private.sees_handout(handout_id)));
create policy "spy master, or the reader" on public.handout_reads for select to authenticated using (private.is_sm(campaign_id) or (user_id = (select auth.uid()) and private.sees_handout(handout_id)));
create policy "only the two ends of the line" on public.whispers for select to authenticated using (private.is_sm(campaign_id) or private.my_agent(character_id, campaign_id));
create policy "spy master wipes a message" on public.whispers for delete to authenticated using (private.is_sm(campaign_id));
create policy "spy master only" on public.chases for all to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master only" on public.runners for all to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
revoke all on public.handouts, public.handout_to, public.handout_reads, public.whispers, public.chases, public.runners from anon, authenticated;
grant select on public.handouts, public.handout_to, public.handout_reads, public.whispers, public.chases, public.runners to authenticated;
grant delete on public.handouts, public.whispers, public.chases, public.runners to authenticated;
grant insert (campaign_id, title, body, img), update (title, body, img) on public.handouts to authenticated;
grant insert (campaign_id, kind), update (hidden, note) on public.chases to authenticated;
grant insert (campaign_id, side, after, character_id, name, gap, stats, stam, bleeding, hobbled, dur), update (name, gap, stam, dry, fails, bleeding, hobbled, dur, edge, man, push, total, roll_id, out) on public.runners to authenticated;

-- Pictures in handouts, in a private folder per campaign. Only people who have the handout can fetch its picture.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('handouts', 'handouts', false, 8388608, array['image/webp', 'image/jpeg', 'image/png']) on conflict (id) do nothing;
create function private.handout_picture(path text) returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(private.is_sm(private.picture_campaign(path)), false) or exists (select 1 from public.handouts h where h.img = path and h.campaign_id = private.picture_campaign(path) and private.sees_handout(h.id)); $$;
create policy "handout pictures: people who have the handout" on storage.objects for select to authenticated using (bucket_id = 'handouts' and private.handout_picture(name));
create policy "handout pictures: spy master adds" on storage.objects for insert to authenticated with check (bucket_id = 'handouts' and private.is_sm(private.picture_campaign(name)));
create policy "handout pictures: spy master removes" on storage.objects for delete to authenticated using (bucket_id = 'handouts' and private.is_sm(private.picture_campaign(name)));

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('my_agent', 'sees_handout', 'before_handout_write', 'pulse_row', 'after_runner_change', 'before_runner_insert', 'chase_state', 'after_chase', 'handout_picture') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function private.my_agent(uuid, uuid), private.sees_handout(uuid), private.chase_state(uuid), private.handout_picture(text) to authenticated;
revoke execute on function public.give_handout(uuid, uuid[]), public.take_back(uuid), public.share_handout(uuid), public.read_handout(uuid), public.whisper(uuid, uuid[], text), public.heard(uuid), public.chase_move(uuid, text, boolean, uuid), public.chase_beat(uuid, int, jsonb, jsonb) from public, anon;
grant execute on function public.give_handout(uuid, uuid[]), public.take_back(uuid), public.share_handout(uuid), public.read_handout(uuid), public.whisper(uuid, uuid[], text), public.heard(uuid), public.chase_move(uuid, text, boolean, uuid), public.chase_beat(uuid, int, jsonb, jsonb) to authenticated;
