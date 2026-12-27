-- The Marksman tag. Only snipers, special operators and rogue agents land true headshots (a firearm's 6 triples the dice).
-- Any other enemy's firearm 6 is a vital hit: double the dice and a 1d6 bleed. The Spy Master's browser sends nohead for them,
-- and the roll keeps it in its dice so every browser reads the hit the same way. Melee 6s are unchanged.
create or replace function public.roll(cid uuid, r jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  uid uuid := auth.uid(); sm boolean := private.is_sm(cid); who text; chid uuid; foe uuid; k text := r ->> 'kind'; lab text := left(btrim(coalesce(r ->> 'label', '')), 120);
  spec jsonb := r -> 'dice'; mo int := private.num(r -> 'mod', -60, 60, 0); adv int := private.num(r -> 'adv', -1, 1, 0); hid boolean := sm and coalesce(r ->> 'secret', '') = 'true';
  sets jsonb := '[]'; one jsonb; sums int[] := '{}'; s int; keep int := 1; lo int := 0; hi int := 0; pair jsonb; v int; typed boolean := jsonb_typeof(r -> 'typed') = 'number';
  imp jsonb; hit int; mult int := 1; tot int; out_dice jsonb; c public.calls; t public.combatants; tid uuid; a int; secret_dc int; out_id uuid; nohead boolean := false;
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
    -- Only a Marksman enemy lands true headshots. For anyone else the Spy Master rolls for, a firearm's 6 is a vital hit.
    nohead := sm and hit = 6 and coalesce(r ->> 'gun', '') = 'true' and coalesce(r ->> 'nohead', '') = 'true';
    mult := case when hit = 6 and coalesce(r ->> 'gun', '') = 'true' and not nohead then 3 when hit in (4, 5) or nohead then 2 else 1 end;
  end if;
  tot := sums[keep] * mult + mo; if k = 'damage' then tot := greatest(1, tot); end if;
  out_dice := jsonb_strip_nulls(jsonb_build_object('d', spec, 'sets', sets, 'keep', keep - 1, 'sum', sums[keep], 'adv', adv, 'typed', nullif(typed, false), 'key', left(r ->> 'key', 60),
    'imp', imp, 'hit', hit, 'mult', case when k = 'damage' then mult end, 'chosen', case when k = 'damage' and jsonb_typeof(r -> 'impact') = 'number' then true end,
    'gun', case when r ->> 'gun' = 'true' then true end, 'cuts', case when r ->> 'cuts' = 'true' then true end, 'crit', case when r ->> 'crit' = 'true' then true end, 'nohead', case when nohead then true end));

  insert into public.rolls (campaign_id, user_id, character_id, who, kind, label, dice, mod, parts, total, target_id, target, dc, secret)
    values (cid, uid, chid, who, k, lab, out_dice, mo, left(coalesce(r ->> 'parts', ''), 200), tot, case when not t.hidden then tid end, case when not t.hidden then t.name end, c.dc, hid) returning id into out_id;
  insert into public.roll_secrets (roll_id, campaign_id, target_id, ac, dc) values (out_id, cid, tid, a, secret_dc);
  if c.id is not null then update public.calls x set roll_id = out_id where x.id = c.id; end if;
  if k = 'init' then update public.combatants x set init = greatest(-50, least(99, tot)), tie = private.num(r -> 'tie', 1, 40, 10) where x.campaign_id = cid and (x.character_id = chid or x.id = foe); end if;
  delete from public.rolls x where x.campaign_id = cid and x.at < (select y.at from public.rolls y where y.campaign_id = cid order by y.at desc offset 399 limit 1);
  return out_id;
end $$;
