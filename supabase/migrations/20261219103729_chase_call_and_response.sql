-- Chases by call and response. The Gap sets a pursuer's DC, and the Spy Master sets the quarry's. nat is the die itself, for natural 20s and 1s.
alter table public.runners add column dc int not null default 10 check (dc between 5 and 30), add column nat int check (nat between 1 and 20);
grant update (dc, nat) on public.runners to authenticated;

-- Players now also see which move anyone made, since a pursuer answers the quarry's call. The quarry's DC stays with the Spy Master.
create or replace function private.chase_state(cid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(c) - 'campaign_id' || jsonb_build_object('runners', (select coalesce(jsonb_agg(case when private.is_sm(cid) or r.character_id is not null then to_jsonb(r) - 'campaign_id' - 'at' - case when private.is_sm(cid) then '' else 'dc' end
      else jsonb_build_object('id', r.id, 'side', r.side, 'after', r.after, 'character_id', null, 'name', r.name, 'gap', r.gap, 'out', r.out, 'man', r.man) end
      || jsonb_build_object('car', r.stats -> 'car', 'moved', r.man is not null) order by r.side desc, r.at, r.id), '[]') from public.runners r where r.campaign_id = cid))
  from public.chases c where c.campaign_id = cid and private.is_member(cid) and (not c.hidden or private.is_sm(cid));
$$;
create or replace function public.chase_move(rid uuid, how text, pushing boolean default false, rolled uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.runners; c public.chases; t int; n int; sm boolean;
begin
  select * into r from public.runners x where x.id = rid for update; select * into c from public.chases x where x.campaign_id = r.campaign_id;
  if r.id is null then raise exception 'That chase is over'; end if; sm := private.is_sm(r.campaign_id);
  if not sm and (c.hidden or r.character_id is null or not private.my_agent(r.character_id, r.campaign_id)) then raise exception 'You can only move your own agents'; end if;
  if r.out <> '' then raise exception '% is out of the chase', r.name; end if;
  if r.man is not null then raise exception '% has already moved this beat', r.name; end if;
  if how !~ '^[a-z]{3,12}$' then raise exception 'Pick a move'; end if;
  if rolled is not null then
    select x.total, (x.dice ->> 'sum')::int into t, n from public.rolls x where x.id = rolled and x.campaign_id = r.campaign_id and x.user_id = auth.uid() and x.kind = 'check' and x.at > clock_timestamp() - interval '5 minutes';
    if t is null or exists (select 1 from public.runners x where x.roll_id = rolled) then raise exception 'That roll can''t be used'; end if;
  elsif how not in ('stop', 'hold') then raise exception 'That move needs a roll'; end if;
  update public.runners set man = how, push = coalesce(pushing, false), total = t, nat = n, roll_id = rolled where id = rid;
end $$;
create or replace function public.chase_beat(cid uuid, at_beat int, rows jsonb, lines jsonb) returns void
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
  update public.runners set man = null, push = false, total = null, roll_id = null, nat = null, edge = 0, dc = 10 where campaign_id = cid;
  for q in select * from jsonb_array_elements(lines) loop insert into public.rolls (campaign_id, who, kind, label, secret) values (cid, 'Spy Master', 'event', left(q ->> 't', 120), c.hidden or coalesce(q ->> 'secret', '') = 'true'); end loop;
  update public.chases set beat = beat + 1, note = '' where campaign_id = cid;
end $$;
