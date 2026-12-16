\set ON_ERROR_STOP on
\set QUIET on
create function pg_temp.act(who text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(who,''), false); end $$;
create function pg_temp.ok(label text, pass boolean) returns void language plpgsql as $$ begin if pass is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok  %', label; end $$;
create function pg_temp.denied(label text, q text) returns void language plpgsql as $$ declare n int; begin
  begin execute q; get diagnostics n = row_count; exception when others then raise notice 'ok  % (%)', label, sqlerrm; return; end;
  if n > 0 then raise exception 'FAILED: % was allowed', label; end if; raise notice 'ok  % (no rows)', label; end $$;
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','{"custom_claims":{"global_name":"Boss"},"avatar_url":"https://cdn.discordapp.com/a.png"}'),
 ('00000000-0000-0000-0000-00000000000b','{"full_name":"Wren player","avatar_url":"https://evil.example/x"}'),
 ('00000000-0000-0000-0000-00000000000c','{}'),
 ('00000000-0000-0000-0000-00000000000d','{"name":"Stranger"}');
select pg_temp.ok('bad avatar dropped', (select avatar_url is null from profiles where name='Wren player'));
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
\set c '00000000-0000-0000-0000-00000000000c'
\set d '00000000-0000-0000-0000-00000000000d'
set role authenticated;
select pg_temp.act(:'a'); select create_campaign('  Glass Case ') as cid \gset
select code from campaign_codes \gset
select pg_temp.ok('code is 8 characters', :'code' ~ '^[A-HJ-NP-Z2-9]{8}$');
select pg_temp.act(:'b'); select pg_temp.ok('outsider sees no campaign', (select count(*)=0 from campaigns));
select pg_temp.denied('wrong code', $$select join_campaign('AAAAAAAA')$$);
select join_campaign(lower(substr(:'code',1,4)||'-'||substr(:'code',5)));
select pg_temp.act(:'c'); select join_campaign(:'code'); select join_campaign(:'code');
select pg_temp.act(:'b');
select pg_temp.ok('player sees campaign and 3 members', (select count(*)=1 from campaigns) and (select count(*)=3 from campaign_members));
select pg_temp.ok('player cannot see code', (select count(*)=0 from campaign_codes));
select pg_temp.denied('player resets code', format('select reset_join_code(%L)', :'cid'));
select pg_temp.denied('player promotes self', $$update campaign_members set role='sm'$$);
select pg_temp.denied('player renames campaign', $$update campaigns set name='x'$$);
select pg_temp.denied('player deletes campaign', $$delete from campaigns$$);
select pg_temp.denied('player removes teammate', format('delete from campaign_members where user_id=%L', :'c'));
insert into characters (campaign_id,codename,data) values (:'cid','Wren','{"skillset":"Infiltrator","cl":3,"card":{"hp":17,"max":17,"ac":14}}') returning id as wid \gset
insert into character_notes values (:'wid','secret');
select pg_temp.denied('agent for someone else', format('insert into characters (campaign_id,codename,data,owner_id) values (%L,$q$x$q$,$q${}$q$,%L)', :'cid', :'c'));
select pg_temp.act(:'c');
select pg_temp.ok('teammate cannot read sheet or notes', (select count(*)=0 from characters) and (select count(*)=0 from character_notes));
select pg_temp.ok('teammate sees the party card', (select codename='Wren' and hp=17 and ac=14 and player='Wren player' from campaign_party(:'cid')));
select pg_temp.denied('teammate edits sheet', $$update characters set codename='x'$$);
select pg_temp.denied('teammate writes notes', format('insert into character_notes values (%L,$q$x$q$)', :'wid'));
select pg_temp.act(:'a');
select pg_temp.ok('spy master reads sheet', (select count(*)=1 from characters)); select pg_temp.ok('spy master cannot read notes', (select count(*)=0 from character_notes));
select pg_temp.denied('spy master edits sheet directly', $$update characters set codename='x'$$);
select pg_temp.act(:'d');
select pg_temp.ok('stranger sees nothing', (select count(*)=0 from campaigns) and (select count(*)=0 from characters) and (select count(*)=1 from profiles) and (select count(*)=0 from campaign_members));
select pg_temp.denied('stranger reads party', format('select * from campaign_party(%L)', :'cid'));
select pg_temp.denied('stranger adds agent', format('insert into characters (campaign_id,codename,data) values (%L,$q$x$q$,$q${}$q$)', :'cid'));
select pg_temp.act(:'b');
select pg_temp.denied('move sheet to another campaign', $$update characters set campaign_id=gen_random_uuid()$$);
select pg_temp.denied('oversized sheet', $$update characters set data=jsonb_build_object('x',repeat('a',70000))$$);
update characters set data='{"card":{"hp":"lots","ac":1e300}}'; select pg_temp.ok('odd numbers do not break the party list', (select hp is null and ac=99 from campaign_party(:'cid')));
do $$ begin for i in 1..11 loop insert into characters (campaign_id,codename,data) select campaign_id,'x','{}' from characters limit 1; end loop; end $$;
select pg_temp.denied('13th agent', $$insert into characters (campaign_id,codename,data) select campaign_id,'x','{}' from characters limit 1$$);
-- handing out premades
select pg_temp.act(:'a'); insert into characters (campaign_id,codename,data) values (:'cid','Premade','{"cl":3}') returning id as pid \gset
insert into character_notes values (:'pid','spoilers');
select pg_temp.act(:'c'); select pg_temp.ok('premades are hidden from players', (select count(*)=0 from campaign_party(:'cid') where codename='Premade') and (select count(*)=0 from characters));
select pg_temp.denied('player hands out the premade', format('select give_character(%L,%L)', :'pid', :'c'));
select pg_temp.act(:'a');
select pg_temp.denied('give to a stranger', format('select give_character(%L,%L)', :'pid', :'d')); select pg_temp.denied('give to self', format('select give_character(%L,%L)', :'pid', :'a'));
select pg_temp.denied('give away a player''s agent', format('select give_character(%L,%L)', :'wid', :'c'));
select pg_temp.denied('give past the player''s limit', format('select give_character(%L,%L,true)', :'pid', :'b'));
select give_character(:'pid', :'c', true); select give_character(:'pid', :'c');
select pg_temp.ok('spy master kept nothing after giving it outright', (select count(*)=0 from characters where owner_id=:'a'));
select pg_temp.act(:'c'); select pg_temp.ok('player owns the copy and the original, without the notes', (select count(*)=2 from characters where owner_id=:'c') and (select count(*)=0 from character_notes));
update characters set codename='Mine now' where id=:'pid'; select pg_temp.ok('player can edit it', (select codename='Mine now' from characters where id=:'pid'));
-- agents without a campaign
select pg_temp.act(:'d'); insert into characters (codename,data) values ('Solo','{}') returning id as sid, updated_at as ts \gset
insert into character_notes values (:'sid','mine');
select pg_temp.ok('agent without a campaign', (select count(*)=1 from characters) and (select count(*)=1 from character_notes));
select pg_temp.denied('slip an agent into a campaign you are not in', format('update characters set campaign_id=%L', :'cid'));
select pg_temp.act(:'a'); select pg_temp.ok('spy master cannot see it', (select count(*)=0 from characters where id=:'sid'));
select pg_temp.act(:'d'); select join_campaign(:'code'); update characters set campaign_id=:'cid' where id=:'sid';
select pg_temp.ok('bringing it in is not an edit', (select updated_at=:'ts' from characters where id=:'sid'));
select pg_temp.act(:'a'); select pg_temp.ok('spy master sees it once it is brought in', (select count(*)=1 from characters where id=:'sid'));
delete from campaign_members where user_id=:'b'; select pg_temp.denied('spy master removes self', format('delete from campaign_members where user_id=%L', :'a'));
select pg_temp.ok('removed player''s sheets leave with them', (select count(*)=0 from characters where owner_id=:'b'));
select pg_temp.act(:'b'); select pg_temp.ok('removed player keeps all 12 agents and notes', (select count(*)=12 and bool_and(campaign_id is null) from characters) and (select count(*)=1 from character_notes));
select pg_temp.act(:'a'); delete from campaigns where id=:'cid';
select pg_temp.act(:'c'); select pg_temp.ok('deleting the campaign keeps players'' agents', (select count(*)=2 and bool_and(campaign_id is null) from characters));
select pg_temp.denied('spy master powers without a campaign', format('select give_character(%L,%L)', :'pid', :'d'));
select pg_temp.act(null); set role anon;
select pg_temp.denied('visitor reads profiles', 'select * from profiles'); select pg_temp.denied('visitor creates campaign', $$select create_campaign('x')$$); select pg_temp.denied('visitor calls party', format('select * from campaign_party(%L)', :'cid'));
reset role; select pg_temp.ok('done', true);
