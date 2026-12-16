-- Stage 1: Discord profiles, campaigns with a join code, saved character sheets.
-- Every table has row level security. Nothing is readable without logging in.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Agent' check (char_length(name) between 1 and 60),
  avatar_url text check (avatar_url is null or avatar_url like 'https://cdn.discordapp.com/%'),
  created_at timestamptz not null default now()
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.campaigns (created_by);

create table public.campaign_members (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'player' check (role in ('sm', 'player')),
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
create index on public.campaign_members (user_id);

-- Kept apart from campaigns so only the Spy Master can read it.
create table public.campaign_codes (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  code text not null unique
);

create table public.characters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  codename text not null check (char_length(btrim(codename)) between 1 and 40),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 60000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.characters (campaign_id);
create index on public.characters (owner_id);

-- Private to the player: the Spy Master can't read these.
create table public.character_notes (
  character_id uuid primary key references public.characters (id) on delete cascade,
  body text not null default '' check (char_length(body) < 20000)
);

-- Helpers. Security definer so policies can look up membership without recursing.
create function private.is_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members m where m.campaign_id = cid and m.user_id = (select auth.uid()));
$$;
create function private.is_sm(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members m where m.campaign_id = cid and m.user_id = (select auth.uid()) and m.role = 'sm');
$$;
create function private.shares_campaign(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members a join public.campaign_members b using (campaign_id)
    where a.user_id = (select auth.uid()) and b.user_id = uid);
$$;
create function private.owns_character(chid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.characters c join public.campaign_members m on m.campaign_id = c.campaign_id and m.user_id = c.owner_id
    where c.id = chid and c.owner_id = (select auth.uid()));
$$;
create function private.new_code() returns text
language sql volatile set search_path = '' as $$
  -- 8 characters from 32, without 0/O and 1/I. About a trillion combinations.
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '' order by i)
  from (select decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') as b) r, unnest(array[0,1,2,3,16,17,18,19]) as i;
$$;

-- A profile is made from the Discord account at first login.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); pic text := m ->> 'avatar_url';
begin
  insert into public.profiles (id, name, avatar_url) values (
    new.id,
    left(coalesce(nullif(btrim(m -> 'custom_claims' ->> 'global_name'), ''), nullif(btrim(m ->> 'full_name'), ''), nullif(btrim(m ->> 'name'), ''), 'Agent'), 60),
    case when pic like 'https://cdn.discordapp.com/%' then pic end)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create function private.before_character_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.characters c where c.owner_id = new.owner_id and c.campaign_id = new.campaign_id) >= 12 then
    raise exception 'You can have up to 12 agents in a campaign';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger before_character_write before insert or update on public.characters for each row execute function private.before_character_write();

-- What the app calls.
create function public.create_campaign(campaign_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); cid uuid;
begin
  if uid is null then raise exception 'Log in first'; end if;
  if (select count(*) from public.campaigns c where c.created_by = uid) >= 10 then raise exception 'You can run up to 10 campaigns'; end if;
  insert into public.campaigns (name, created_by) values (btrim(campaign_name), uid) returning id into cid;
  insert into public.campaign_members (campaign_id, user_id, role) values (cid, uid, 'sm');
  insert into public.campaign_codes (campaign_id, code) values (cid, private.new_code());
  return cid;
end $$;

create function public.join_campaign(join_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); cid uuid;
begin
  if uid is null then raise exception 'Log in first'; end if;
  select k.campaign_id into cid from public.campaign_codes k where k.code = upper(regexp_replace(join_code, '[^A-Za-z0-9]', '', 'g'));
  if cid is null then raise exception 'No campaign uses that code'; end if;
  if (select count(*) from public.campaign_members m where m.campaign_id = cid) >= 20
     and not exists (select 1 from public.campaign_members m where m.campaign_id = cid and m.user_id = uid) then raise exception 'That campaign is full'; end if;
  insert into public.campaign_members (campaign_id, user_id) values (cid, uid) on conflict do nothing;
  return cid;
end $$;

create function public.reset_join_code(cid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text := private.new_code();
begin
  if not private.is_sm(cid) then raise exception 'Only the Spy Master can do that'; end if;
  update public.campaign_codes set code = c where campaign_id = cid;
  return c;
end $$;

-- What teammates may know about each other: never the full sheet.
create function public.campaign_party(cid uuid)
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
  where c.campaign_id = cid order by c.created_at;
end $$;

-- Row level security
alter table public.profiles enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.campaign_codes enable row level security;
alter table public.characters enable row level security;
alter table public.character_notes enable row level security;

create policy "see yourself and people you play with" on public.profiles for select to authenticated using (id = (select auth.uid()) or private.shares_campaign(id));
create policy "rename yourself" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members see the campaign" on public.campaigns for select to authenticated using (private.is_member(id));
create policy "spy master renames it" on public.campaigns for update to authenticated using (private.is_sm(id)) with check (private.is_sm(id));
create policy "spy master deletes it" on public.campaigns for delete to authenticated using (private.is_sm(id));

create policy "members see the roster" on public.campaign_members for select to authenticated using (private.is_member(campaign_id));
create policy "leave, or be removed by the spy master" on public.campaign_members for delete to authenticated
  using (role = 'player' and (user_id = (select auth.uid()) or private.is_sm(campaign_id)));

create policy "spy master sees the code" on public.campaign_codes for select to authenticated using (private.is_sm(campaign_id));

create policy "owner and spy master read the sheet" on public.characters for select to authenticated
  using (private.is_sm(campaign_id) or (owner_id = (select auth.uid()) and private.is_member(campaign_id)));
create policy "members make their own agents" on public.characters for insert to authenticated
  with check (owner_id = (select auth.uid()) and private.is_member(campaign_id));
create policy "owner edits the sheet" on public.characters for update to authenticated
  using (owner_id = (select auth.uid()) and private.is_member(campaign_id)) with check (owner_id = (select auth.uid()) and private.is_member(campaign_id));
create policy "owner deletes the sheet" on public.characters for delete to authenticated using (owner_id = (select auth.uid()) and private.is_member(campaign_id));

create policy "notes belong to the player" on public.character_notes for all to authenticated using (private.owns_character(character_id)) with check (private.owns_character(character_id));

-- Grants: only what the app needs, and nothing for visitors who aren't logged in.
revoke all on public.profiles, public.campaigns, public.campaign_members, public.campaign_codes, public.characters, public.character_notes from anon, authenticated;
grant select on public.profiles, public.campaigns, public.campaign_members, public.campaign_codes, public.characters, public.character_notes to authenticated;
grant update (name) on public.profiles, public.campaigns to authenticated;
grant delete on public.campaigns, public.campaign_members, public.characters to authenticated;
grant insert (campaign_id, codename, data), update (codename, data) on public.characters to authenticated;
grant insert (character_id, body), update (character_id, body) on public.character_notes to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.is_sm(uuid), private.shares_campaign(uuid), private.owns_character(uuid) to authenticated;
revoke execute on function public.create_campaign(text), public.join_campaign(text), public.reset_join_code(uuid), public.campaign_party(uuid) from public, anon;
grant execute on function public.create_campaign(text), public.join_campaign(text), public.reset_join_code(uuid), public.campaign_party(uuid) to authenticated;
