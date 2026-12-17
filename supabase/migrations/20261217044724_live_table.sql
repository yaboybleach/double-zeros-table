-- Stage 2: the live table. Shared dice, a campaign log, calls for checks and a combat tracker.
-- Only adds tables, functions and triggers, so the version that's already online keeps working.
--
-- What players must not see sits in tables only the Spy Master can read (roll_secrets, call_secrets, foes),
-- or in rows hidden by row level security (secret rolls, hidden enemies). Hiding it is never left to the page.
-- Dice are rolled here, and everything that names a roller checks who is asking.

create table public.rolls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  character_id uuid references public.characters (id) on delete set null,
  who text not null,
  kind text not null check (kind in ('check', 'attack', 'damage', 'init', 'dice', 'event')),
  label text not null check (char_length(label) <= 120),
  dice jsonb not null default '{}',
  mod int not null default 0,
  parts text not null default '' check (char_length(parts) <= 200),
  total int,
  target_id uuid,
  target text,
  dc int,
  ruling text check (char_length(ruling) <= 40),
  secret boolean not null default false,
  at timestamptz not null default clock_timestamp()
);
create index on public.rolls (campaign_id, at desc);
create index on public.rolls (user_id);
create index on public.rolls (character_id);

create table public.roll_secrets (
  roll_id uuid primary key references public.rolls (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  target_id uuid, ac int, dc int,
  ruling text check (char_length(ruling) <= 40),
  applied boolean not null default false
);
create index on public.roll_secrets (campaign_id);

-- One row per agent called. group_id ties together agents who got the same call.
create table public.calls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  character_id uuid not null references public.characters (id) on delete cascade,
  what text not null check (char_length(what) <= 60),
  label text not null check (char_length(btrim(label)) between 1 and 80),
  adv int not null default 0 check (adv between -1 and 1),
  dc int,
  roll_id uuid references public.rolls (id) on delete set null,
  at timestamptz not null default clock_timestamp()
);
create index on public.calls (campaign_id);
create index on public.calls (character_id);
create index on public.calls (roll_id);
create table public.call_secrets (
  group_id uuid primary key,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  dc int not null check (dc between 1 and 60)
);
create index on public.call_secrets (campaign_id);

-- Round 0 is for rolling initiative. A new fight gets a new id, so sheets can tell one fight from the next.
create table public.encounters (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  round int not null default 0 check (round between 0 and 999)
);
create table public.combatants (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.encounters (campaign_id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  init int check (init between -50 and 99),
  tie int not null default 10,
  hidden boolean not null default false,
  acting boolean not null default false,
  is_out boolean not null default false,
  from_round int not null default 1,
  unique (campaign_id, character_id)
);
create index on public.combatants (character_id);
create table public.foes (
  id uuid primary key references public.combatants (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  block text check (char_length(block) <= 60),
  hp int not null check (hp between 0 and 999), max_hp int not null check (max_hp between 1 and 999),
  ac int not null check (ac between 0 and 40), atk int not null default 0 check (atk between -10 and 30),
  mook boolean not null default false, vest boolean not null default false,
  note text not null default '' check (char_length(note) <= 300),
  wounds jsonb not null default '[]' check (jsonb_typeof(wounds) = 'array' and octet_length(wounds::text) < 4000)
);
create index on public.foes (campaign_id);

-- The only table browsers listen to. A change here means "something you may be able to see is new", and carries no details.
create table public.live_pulse (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  n bigint not null default 0
);

create function private.pulse(cid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.live_pulse as p (campaign_id, n) select c.id, 1 from public.campaigns c where c.id = cid
  on conflict (campaign_id) do update set n = p.n + 1;
$$;
create function private.on_live_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  -- Nothing is sent when only the Spy Master could see the change.
  if coalesce((o ->> 'secret')::boolean, (o ->> 'hidden')::boolean, o is null) and coalesce((n ->> 'secret')::boolean, (n ->> 'hidden')::boolean, n is null) then return null; end if;
  perform private.pulse(coalesce(n ->> 'campaign_id', o ->> 'campaign_id')::uuid);
  return null;
end $$;
create trigger live after insert or update or delete on public.rolls for each row execute function private.on_live_change();
create trigger live after insert or update or delete on public.combatants for each row execute function private.on_live_change();
create trigger live after insert or update or delete on public.encounters for each row execute function private.on_live_change();
create trigger live after insert or update or delete on public.calls for each row execute function private.on_live_change();

-- A private roll sent to the log later shows up at the moment it's sent.
create function private.before_roll_update() returns trigger
language plpgsql set search_path = '' as $$ begin if old.secret and not new.secret then new.at := clock_timestamp(); end if; return new; end $$;
create trigger sent before update on public.rolls for each row execute function private.before_roll_update();

-- Agents' HP at the table stays current, and an agent who leaves the campaign leaves the fight.
create function private.after_character_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.campaign_id is distinct from new.campaign_id then
    delete from public.combatants where character_id = new.id and campaign_id is distinct from new.campaign_id;
    delete from public.calls where character_id = new.id and campaign_id is distinct from new.campaign_id;
  elsif new.campaign_id is not null and old.data -> 'card' is distinct from new.data -> 'card' then
    perform private.pulse(new.campaign_id);
  end if;
  return null;
end $$;
create trigger after_character_update after update on public.characters for each row execute function private.after_character_update();

create function private.die(sides int) returns int
language sql volatile set search_path = '' as $$
  select 1 + (('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint % sides)::int;
$$;
create function private.call_is_mine(chid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.characters c where c.id = chid and c.owner_id = (select auth.uid()));
$$;
create function private.num(v jsonb, lo int, hi int, d int) returns int
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' then least(hi, greatest(lo, round((v #>> '{}')::numeric)))::int else d end;
$$;

-- Every roll goes through here. r: agent or foe, kind, label, dice [[count, sides]], mod, parts, adv (-1, 0, 1),
-- typed (what the player's own dice showed), call, target, secret, and for damage: impact ('roll', 'twice' or 1 to 6), gun, cuts, crit.
create function public.roll(cid uuid, r jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  uid uuid := auth.uid(); sm boolean := private.is_sm(cid); who text; chid uuid; foe uuid; k text := r ->> 'kind'; lab text := left(btrim(coalesce(r ->> 'label', '')), 120);
  spec jsonb := r -> 'dice'; mo int := private.num(r -> 'mod', -60, 60, 0); adv int := private.num(r -> 'adv', -1, 1, 0); hid boolean := sm and coalesce(r ->> 'secret', '') = 'true';
  sets jsonb := '[]'; one jsonb; sums int[] := '{}'; s int; keep int := 1; lo int := 0; hi int := 0; pair jsonb; v int; typed boolean := jsonb_typeof(r -> 'typed') = 'number';
  imp jsonb; hit int; mult int := 1; tot int; out_dice jsonb; c public.calls; t public.combatants; tid uuid; a int; secret_dc int; out_id uuid;
begin
  if uid is null or not private.is_member(cid) then raise exception 'You are not in this campaign'; end if;
  if k is null or k not in ('check', 'attack', 'damage', 'init', 'dice') then raise exception 'Unknown kind of roll'; end if;
  if (select count(*) from public.rolls x where x.user_id = uid and x.campaign_id = cid and x.at > clock_timestamp() - interval '10 seconds') >= 40 then raise exception 'Slow down. That''s a lot of dice'; end if;

  if r ->> 'agent' is not null then
    select x.id, x.codename into chid, who from public.characters x where x.id = (r ->> 'agent')::uuid and x.owner_id = uid and x.campaign_id = cid;
    if chid is null then raise exception 'You can only roll for your own agents in this campaign'; end if;
  elsif r ->> 'foe' is not null then
    select x.id, case when x.hidden then 'Spy Master' else x.name end into foe, who from public.combatants x where x.id = (r ->> 'foe')::uuid and x.campaign_id = cid and x.character_id is null;
    if foe is null or not sm then raise exception 'Only the Spy Master rolls for enemies'; end if;
  else who := case when sm then 'Spy Master' else (select p.name from public.profiles p where p.id = uid) end;
  end if;

  if r ->> 'call' is not null then
    select * into c from public.calls x where x.id = (r ->> 'call')::uuid and x.character_id = chid and x.campaign_id = cid for update;
    if c.id is null then raise exception 'That call is closed'; end if;
    if c.roll_id is not null then raise exception 'You already rolled for that call'; end if;
    k := 'check'; lab := c.label; select x.dc into secret_dc from public.call_secrets x where x.group_id = c.group_id;
  end if;
  if lab = '' then raise exception 'Say what the roll is for'; end if;

  if r ->> 'target' is not null then
    select * into t from public.combatants x where x.id = (r ->> 'target')::uuid and x.campaign_id = cid and (sm or not x.hidden);
    if t.id is not null then
      tid := t.id;
      if t.character_id is null then select f.ac into a from public.foes f where f.id = t.id;
      else select private.num(x.data -> 'card' -> 'ac', 0, 99, null) into a from public.characters x where x.id = t.character_id; end if;
    end if;
  end if;

  if k in ('check', 'attack', 'init') then spec := '[[1,20]]'; end if;
  if jsonb_typeof(spec) is distinct from 'array' or jsonb_array_length(spec) not between (case when k = 'damage' then 0 else 1 end) and 8 then raise exception 'Pick some dice'; end if;
  for pair in select * from jsonb_array_elements(spec) loop
    if jsonb_typeof(pair) <> 'array' or private.num(pair -> 0, -1, 999, 0) not between 1 and 40 or private.num(pair -> 1, -1, 9999, 0) not between 2 and 100 then raise exception 'Those dice don''t work'; end if;
    lo := lo + private.num(pair -> 0, 1, 40, 1); hi := hi + private.num(pair -> 0, 1, 40, 1) * private.num(pair -> 1, 2, 100, 2);
  end loop;
  if lo > 60 then raise exception 'That''s too many dice'; end if;

  if typed then
    s := private.num(r -> 'typed', -9999, 9999, 0); if s not between lo and hi then raise exception 'Those dice can only show % to %', lo, hi; end if;
    sums := array[s];
  else
    for i in 1 .. case when adv = 0 then 1 else 2 end loop
      one := '[]'; s := 0;
      for pair in select * from jsonb_array_elements(spec) loop for j in 1 .. (pair ->> 0)::int loop v := private.die((pair ->> 1)::int); s := s + v; one := one || to_jsonb(v); end loop; end loop;
      sets := sets || jsonb_build_array(one); sums := sums || s;
    end loop;
    if adv > 0 and sums[2] > sums[1] or adv < 0 and sums[2] < sums[1] then keep := 2; end if;
  end if;

  if k = 'damage' then
    imp := case when r ->> 'impact' = 'twice' then jsonb_build_array(private.die(6), private.die(6)) when jsonb_typeof(r -> 'impact') = 'number' then jsonb_build_array(private.num(r -> 'impact', 1, 6, 1)) else jsonb_build_array(private.die(6)) end;
    hit := greatest((imp ->> 0)::int, coalesce((imp ->> 1)::int, 0));
    mult := case when hit = 6 and coalesce(r ->> 'gun', '') = 'true' then 3 when hit in (4, 5) then 2 else 1 end;
  end if;
  tot := sums[keep] * mult + mo; if k = 'damage' then tot := greatest(1, tot); end if;
  out_dice := jsonb_strip_nulls(jsonb_build_object('d', spec, 'sets', sets, 'keep', keep - 1, 'sum', sums[keep], 'adv', adv, 'typed', nullif(typed, false), 'key', left(r ->> 'key', 60),
    'imp', imp, 'hit', hit, 'mult', case when k = 'damage' then mult end, 'chosen', case when k = 'damage' and jsonb_typeof(r -> 'impact') = 'number' then true end,
    'gun', case when r ->> 'gun' = 'true' then true end, 'cuts', case when r ->> 'cuts' = 'true' then true end, 'crit', case when r ->> 'crit' = 'true' then true end));

  insert into public.rolls (campaign_id, user_id, character_id, who, kind, label, dice, mod, parts, total, target_id, target, dc, secret)
    values (cid, uid, chid, who, k, lab, out_dice, mo, left(coalesce(r ->> 'parts', ''), 200), tot, case when not t.hidden then tid end, case when not t.hidden then t.name end, c.dc, hid) returning id into out_id;
  insert into public.roll_secrets (roll_id, campaign_id, target_id, ac, dc) values (out_id, cid, tid, a, secret_dc);
  if c.id is not null then update public.calls x set roll_id = out_id where x.id = c.id; end if;
  if k = 'init' then update public.combatants x set init = greatest(-50, least(99, tot)), tie = private.num(r -> 'tie', 1, 40, 10) where x.campaign_id = cid and (x.character_id = chid or x.id = foe); end if;
  delete from public.rolls x where x.campaign_id = cid and x.at < (select y.at from public.rolls y where y.campaign_id = cid order by y.at desc offset 399 limit 1);
  return out_id;
end $$;

create function public.call_check(cid uuid, agents uuid[], what text, label text, dc int default null, show_dc boolean default false, adv int default 0) returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare g uuid := gen_random_uuid(); n int;
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  if dc not between 1 and 60 then raise exception 'A DC goes from 1 to 60'; end if;
  insert into public.calls (group_id, campaign_id, character_id, what, label, adv, dc)
    select g, cid, c.id, what, btrim(label), adv, case when show_dc then dc end from public.characters c where c.campaign_id = cid and c.id = any (agents[1:40]);
  get diagnostics n = row_count; if n = 0 then raise exception 'Pick who rolls'; end if;
  if dc is not null then insert into public.call_secrets values (g, cid, dc); end if;
  delete from public.calls x where x.campaign_id = cid and x.roll_id is not null and x.at < now() - interval '1 day';
  return g;
end $$;
create function public.reveal_dc(g uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.call_secrets;
begin
  select * into s from public.call_secrets x where x.group_id = g;
  if s.group_id is null or not private.is_sm(s.campaign_id) then raise exception 'Only the Spy Master can do that'; end if;
  update public.calls set dc = s.dc where group_id = g;
  update public.rolls set dc = s.dc where id in (select c.roll_id from public.calls c where c.group_id = g);
end $$;

-- Combat
create function public.start_combat(cid uuid, agents uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e uuid;
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  insert into public.encounters (campaign_id) values (cid) on conflict do nothing returning id into e;
  if e is null then raise exception 'A fight is already running'; end if;
  insert into public.combatants (campaign_id, character_id, name) select cid, c.id, c.codename from public.characters c where c.campaign_id = cid and c.id = any (agents[1:40]);
  insert into public.rolls (campaign_id, who, kind, label) values (cid, 'Spy Master', 'event', 'A fight breaks out. Roll initiative');
  return e;
end $$;
create function public.end_combat(cid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  delete from public.encounters where campaign_id = cid;
  if found then insert into public.rolls (campaign_id, who, kind, label) values (cid, 'Spy Master', 'event', 'The fight is over'); end if;
end $$;
create function public.add_agent(cid uuid, chid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  insert into public.combatants (campaign_id, character_id, name, from_round) select cid, c.id, c.codename, greatest(1, e.round) from public.characters c join public.encounters e on e.campaign_id = c.campaign_id where c.id = chid and c.campaign_id = cid on conflict do nothing;
end $$;
create function public.add_foes(cid uuid, f jsonb, howmany int default 1) returns void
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
    insert into public.foes (id, campaign_id, block, hp, max_hp, ac, atk, mook, vest) values (nid, cid, left(f ->> 'block', 60), hp0, hp0, private.num(f -> 'ac', 0, 40, 10), private.num(f -> 'atk', -10, 30, 0), coalesce(f ->> 'mook', '') = 'true', coalesce(f ->> 'vest', '') = 'true');
  end loop;
end $$;

-- Bleeding: a wound from round r first deals damage at the end of round r + 1. Enemies bleed here. Agents' own sheets handle theirs.
create function private.finish_round(cid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare rnd int; f record; lost int; lines text := '';
begin
  select e.round into rnd from public.encounters e where e.campaign_id = cid;
  if rnd > 0 then
    for f in select x.id, x.hp, x.wounds, c.name from public.foes x join public.combatants c on c.id = x.id where x.campaign_id = cid and x.hp > 0 order by c.name loop
      select coalesce(sum(private.num(w -> 'b', 0, 6, 0)), 0) into lost from jsonb_array_elements(f.wounds) w where private.num(w -> 'r', 0, 999, 0) < rnd;
      if lost > 0 then
        update public.foes set hp = greatest(0, hp - lost) where id = f.id;
        insert into public.rolls (campaign_id, who, kind, label, secret) values (cid, f.name, 'event', 'bled for ' || lost || ' at the end of round ' || rnd || '. ' || greatest(0, f.hp - lost) || ' HP left', true);
      end if;
    end loop;
  end if;
  update public.combatants set acting = false where campaign_id = cid and acting;
  update public.encounters set round = round + 1 where campaign_id = cid;
  insert into public.rolls (campaign_id, who, kind, label) values (cid, 'Spy Master', 'event', 'Round ' || (rnd + 1));
end $$;
-- The page says which round and turn it's looking at, so a double press or a second tab can't skip ahead.
create function public.next_turn(cid uuid, at_round int, at_turn uuid default null, skip_to_end boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare rnd int; cur uuid; nxt uuid;
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  select e.round into rnd from public.encounters e where e.campaign_id = cid for update;
  select c.id into cur from public.combatants c where c.campaign_id = cid and c.acting;
  if rnd is null or rnd <> at_round or cur is distinct from at_turn then return; end if;
  if rnd > 0 and cur is not null and not skip_to_end then
    with o as (select c.id, c.is_out, row_number() over (order by c.init desc nulls last, c.tie desc, (c.character_id is null), c.name, c.id) as n from public.combatants c where c.campaign_id = cid)
    select o.id into nxt from o where not o.is_out and o.n > (select p.n from o p where p.id = cur) order by o.n limit 1;
  end if;
  if nxt is null then
    perform private.finish_round(cid);
    select c.id into nxt from public.combatants c where c.campaign_id = cid and not c.is_out order by c.init desc nulls last, c.tie desc, (c.character_id is null), c.name, c.id limit 1;
  end if;
  update public.combatants set acting = (id = nxt) where campaign_id = cid and acting is distinct from (id = nxt);
end $$;
-- Takes damage off an enemy, and opens a wound if it bleeds. A damage roll can be applied only once.
create function public.hit_foe(foe uuid, dmg int, bleed_die int default 0, from_roll uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare f public.foes; b int := 0;
begin
  select * into f from public.foes x where x.id = foe for update;
  if f.id is null or not private.is_sm(f.campaign_id) then raise exception 'Only the Spy Master can do that'; end if;
  if dmg not between 0 and 9999 or bleed_die not in (0, 4, 6) then raise exception 'That damage doesn''t work'; end if;
  if from_roll is not null then
    update public.roll_secrets s set applied = true where s.roll_id = from_roll and s.campaign_id = f.campaign_id and not s.applied;
    if not found then raise exception 'That roll has already been applied'; end if;
  end if;
  if bleed_die > 0 then b := private.die(bleed_die); end if;
  update public.foes x set hp = greatest(0, x.hp - dmg), wounds = case when b > 0 and jsonb_array_length(x.wounds) < 20 then x.wounds || jsonb_build_object('b', b, 'r', (select e.round from public.encounters e where e.campaign_id = f.campaign_id)) else x.wounds end where x.id = foe;
  return b;
end $$;

-- Everything the table shows, in one request. Runs as the person asking, so row level security decides what's in it.
create function public.table_state(cid uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('sm', private.is_sm(cid),
    'rolls', (select coalesce(jsonb_agg(to_jsonb(r) - 'campaign_id' order by r.at), '[]') from (select * from public.rolls x where x.campaign_id = cid order by x.at desc limit 80) r),
    'secrets', (select coalesce(jsonb_object_agg(s.roll_id, to_jsonb(s) - 'campaign_id' - 'roll_id'), '{}') from public.roll_secrets s where s.campaign_id = cid and s.roll_id in (select x.id from public.rolls x where x.campaign_id = cid order by x.at desc limit 80)),
    'calls', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('hidden_dc', (select s.dc from public.call_secrets s where s.group_id = c.group_id)) order by c.at), '[]') from public.calls c where c.campaign_id = cid and (c.roll_id is null or c.at > now() - interval '3 hours')),
    'fight', (select to_jsonb(e) from public.encounters e where e.campaign_id = cid),
    'order', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('foe', (select to_jsonb(f) from public.foes f where f.id = c.id)) order by c.init desc nulls last, c.tie desc, (c.character_id is null), c.name, c.id), '[]') from public.combatants c where c.campaign_id = cid),
    'party', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public.campaign_party(cid) p));
$$;

-- Row level security
alter table public.rolls enable row level security;
alter table public.roll_secrets enable row level security;
alter table public.calls enable row level security;
alter table public.call_secrets enable row level security;
alter table public.encounters enable row level security;
alter table public.combatants enable row level security;
alter table public.foes enable row level security;
alter table public.live_pulse enable row level security;

create policy "members read the log" on public.rolls for select to authenticated using ((not secret and private.is_member(campaign_id)) or private.is_sm(campaign_id));
create policy "spy master rules and reveals" on public.rolls for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master clears the log" on public.rolls for delete to authenticated using (private.is_sm(campaign_id));
create policy "spy master only" on public.roll_secrets for select to authenticated using (private.is_sm(campaign_id));
create policy "spy master edits" on public.roll_secrets for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "called player and spy master" on public.calls for select to authenticated using (private.call_is_mine(character_id) or private.is_sm(campaign_id));
create policy "spy master closes a call" on public.calls for delete to authenticated using (private.is_sm(campaign_id));
create policy "spy master only" on public.call_secrets for select to authenticated using (private.is_sm(campaign_id));
create policy "members see the round" on public.encounters for select to authenticated using (private.is_member(campaign_id));
create policy "members see who's in the fight" on public.combatants for select to authenticated using ((not hidden and private.is_member(campaign_id)) or private.is_sm(campaign_id));
create policy "spy master edits the order" on public.combatants for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "spy master removes from the fight" on public.combatants for delete to authenticated using (private.is_sm(campaign_id));
create policy "spy master only" on public.foes for select to authenticated using (private.is_sm(campaign_id));
create policy "spy master edits enemies" on public.foes for update to authenticated using (private.is_sm(campaign_id)) with check (private.is_sm(campaign_id));
create policy "members hear the pulse" on public.live_pulse for select to authenticated using (private.is_member(campaign_id));

revoke all on public.rolls, public.roll_secrets, public.calls, public.call_secrets, public.encounters, public.combatants, public.foes, public.live_pulse from anon, authenticated;
grant select on public.rolls, public.roll_secrets, public.calls, public.call_secrets, public.encounters, public.combatants, public.foes, public.live_pulse to authenticated;
grant update (ruling, secret) on public.rolls to authenticated;
grant update (target_id, ac, ruling) on public.roll_secrets to authenticated;
grant update (name, init, hidden, is_out) on public.combatants to authenticated;
grant update (hp, ac, atk, vest, mook, note, wounds) on public.foes to authenticated;
grant delete on public.rolls, public.calls, public.combatants to authenticated;

revoke execute on function private.pulse(uuid), private.on_live_change(), private.before_roll_update(), private.after_character_update(), private.die(int), private.num(jsonb, int, int, int), private.finish_round(uuid), private.call_is_mine(uuid) from public, anon, authenticated;
grant execute on function private.call_is_mine(uuid) to authenticated;
revoke execute on function public.roll(uuid, jsonb), public.call_check(uuid, uuid[], text, text, int, boolean, int), public.reveal_dc(uuid), public.start_combat(uuid, uuid[]), public.end_combat(uuid), public.add_agent(uuid, uuid), public.add_foes(uuid, jsonb, int), public.next_turn(uuid, int, uuid, boolean), public.hit_foe(uuid, int, int, uuid), public.table_state(uuid) from public, anon;
grant execute on function public.roll(uuid, jsonb), public.call_check(uuid, uuid[], text, text, int, boolean, int), public.reveal_dc(uuid), public.start_combat(uuid, uuid[]), public.end_combat(uuid), public.add_agent(uuid, uuid), public.add_foes(uuid, jsonb, int), public.next_turn(uuid, int, uuid, boolean), public.hit_foe(uuid, int, int, uuid), public.table_state(uuid) to authenticated;

insert into public.live_pulse (campaign_id) select id from public.campaigns on conflict do nothing;
-- Supabase Realtime sends changes to this one table. Its row level security applies there too.
do $$ begin if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.live_pulse; end if; end $$;
