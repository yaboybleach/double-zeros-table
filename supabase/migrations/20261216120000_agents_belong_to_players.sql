-- Agents belong to their player and may or may not be in a campaign.
-- Leaving, being removed, or the campaign being deleted sends them back to the player instead of deleting them.

alter table public.characters alter column campaign_id drop not null;
alter table public.characters drop constraint characters_campaign_id_fkey;
alter table public.characters add constraint characters_campaign_id_fkey foreign key (campaign_id) references public.campaigns (id) on delete set null;

-- Any agent whose owner is no longer in its campaign.
update public.characters c set campaign_id = null
where not exists (select 1 from public.campaign_members m where m.campaign_id = c.campaign_id and m.user_id = c.owner_id);

create function private.after_member_leaves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.characters set campaign_id = null where campaign_id = old.campaign_id and owner_id = old.user_id;
  return old;
end $$;
create trigger after_member_leaves after delete on public.campaign_members for each row execute function private.after_member_leaves();

create or replace function private.before_character_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Going back to the player is always allowed, whatever the limits say.
  if tg_op = 'INSERT' or new.owner_id <> old.owner_id or (new.campaign_id is not null and new.campaign_id is distinct from old.campaign_id) then
    if new.campaign_id is not null and (select count(*) from public.characters c where c.owner_id = new.owner_id and c.campaign_id = new.campaign_id and c.id <> new.id) >= 12 then
      raise exception 'That''s the limit of 12 agents per player in a campaign';
    end if;
    if (tg_op = 'INSERT' or new.owner_id <> old.owner_id) and (select count(*) from public.characters c where c.owner_id = new.owner_id and c.id <> new.id) >= 60 then
      raise exception 'That''s the limit of 60 agents per player';
    end if;
  end if;
  -- Moving between campaigns isn't an edit, so it doesn't make a sheet open elsewhere look out of date.
  if tg_op = 'INSERT' or new.data is distinct from old.data or new.codename is distinct from old.codename or new.owner_id <> old.owner_id then
    new.updated_at := clock_timestamp();
  end if;
  return new;
end $$;

create or replace function private.owns_character(chid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.characters c where c.id = chid and c.owner_id = (select auth.uid()));
$$;

drop policy "owner and spy master read the sheet" on public.characters;
drop policy "members make their own agents" on public.characters;
drop policy "owner edits the sheet" on public.characters;
drop policy "owner deletes the sheet" on public.characters;
create policy "owner and spy master read the sheet" on public.characters for select to authenticated
  using (owner_id = (select auth.uid()) or private.is_sm(campaign_id));
create policy "players make their own agents" on public.characters for insert to authenticated
  with check (owner_id = (select auth.uid()) and (campaign_id is null or private.is_member(campaign_id)));
create policy "owner edits the sheet" on public.characters for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and (campaign_id is null or private.is_member(campaign_id)));
create policy "owner deletes the sheet" on public.characters for delete to authenticated using (owner_id = (select auth.uid()));
grant update (campaign_id) on public.characters to authenticated;

-- A Spy Master hands a premade to a player, either outright or as a copy.
create function public.give_character(chid uuid, player uuid, keep_mine boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.characters; out_id uuid;
begin
  select * into c from public.characters where id = chid and owner_id = auth.uid() for update;
  if c.id is null or not private.is_sm(c.campaign_id) then raise exception 'You can only hand out your own agents, in a campaign you run'; end if;
  if player = auth.uid() or not exists (select 1 from public.campaign_members m where m.campaign_id = c.campaign_id and m.user_id = player) then
    raise exception 'Pick a player in this campaign';
  end if;
  if keep_mine then
    insert into public.characters (campaign_id, owner_id, codename, data) values (c.campaign_id, player, c.codename, c.data) returning id into out_id;
  else
    delete from public.character_notes where character_id = chid; -- the Spy Master's private notes don't go with it
    update public.characters set owner_id = player where id = chid;
    out_id := chid;
  end if;
  return out_id;
end $$;

-- Players no longer see the Spy Master's premades until they're handed out.
create or replace function public.campaign_party(cid uuid)
returns table (id uuid, owner_id uuid, player text, codename text, skillset text, level int, hp int, max_hp int, ac int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(cid) then raise exception 'You are not in this campaign'; end if;
  return query select c.id, c.owner_id, p.name, c.codename, left(c.data ->> 'skillset', 30),
    case when jsonb_typeof(c.data -> 'cl') = 'number' then least(abs((c.data ->> 'cl')::numeric), 10)::int end,
    case when jsonb_typeof(c.data -> 'card' -> 'hp') = 'number' then least(abs((c.data -> 'card' ->> 'hp')::numeric), 999)::int end,
    case when jsonb_typeof(c.data -> 'card' -> 'max') = 'number' then least(abs((c.data -> 'card' ->> 'max')::numeric), 999)::int end,
    case when jsonb_typeof(c.data -> 'card' -> 'ac') = 'number' then least(abs((c.data -> 'card' ->> 'ac')::numeric), 99)::int end
  from public.characters c join public.profiles p on p.id = c.owner_id
  join public.campaign_members m on m.campaign_id = c.campaign_id and m.user_id = c.owner_id
  where c.campaign_id = cid and (m.role <> 'sm' or private.is_sm(cid)) order by c.created_at;
end $$;

revoke execute on function private.after_member_leaves() from public, anon, authenticated;
revoke execute on function public.give_character(uuid, uuid, boolean) from public, anon;
grant execute on function public.give_character(uuid, uuid, boolean) to authenticated;
