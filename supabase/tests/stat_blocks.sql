\set ON_ERROR_STOP on
\set QUIET on
-- Run on a fresh database after local_auth_stub.sql and the migrations. What an enemy remembers goes into a fight and back, and players can't read or change it.
create function pg_temp.act(who text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(who,''), false); end $$;
create function pg_temp.ok(label text, pass boolean) returns void language plpgsql as $$ begin if pass is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok  %', label; end $$;
create function pg_temp.denied(label text, q text) returns void language plpgsql as $$ declare n int; begin
  begin execute q; get diagnostics n = row_count; exception when others then if sqlstate like '42%' and sqlstate <> '42501' then raise exception 'FAILED: % hit a broken test: %', label, sqlerrm; end if; raise notice 'ok  % (%)', label, sqlerrm; return; end;
  if n > 0 then raise exception 'FAILED: % was allowed', label; end if; raise notice 'ok  % (no rows)', label; end $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','{"full_name":"Boss"}'),('00000000-0000-0000-0000-00000000000b','{"full_name":"Wren player"}'),('00000000-0000-0000-0000-00000000000c','{"full_name":"Raven player"}'),('00000000-0000-0000-0000-00000000000d','{"full_name":"Other boss"}');
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
\set c '00000000-0000-0000-0000-00000000000c'
\set d '00000000-0000-0000-0000-00000000000d'
set role authenticated;
select pg_temp.act(:'a'); select create_campaign('Glass Case') as cid \gset
select code from campaign_codes \gset
select pg_temp.act(:'d'); select create_campaign('Elsewhere') as oid \gset
insert into characters (campaign_id,codename,data) values (:'oid','Stranger','{}') returning id as did \gset
select pg_temp.act(:'b'); select join_campaign(:'code');
insert into characters (campaign_id,codename,data) values (:'cid','Wren','{"card":{"hp":17,"max":17,"ac":14}}') returning id as wid \gset
select pg_temp.act(:'c'); select join_campaign(:'code');
insert into characters (campaign_id,codename,data) values (:'cid','Raven','{"card":{"hp":20,"max":20,"ac":13}}') returning id as rid \gset
select pg_temp.act(:'a');
insert into maps (campaign_id,name,w,h,floors) values (:'cid','Yard',20,20,'[{"name":"Ground","walls":[],"shapes":[],"lights":[],"stairs":[]}]') returning id as mid \gset
select show_map(:'cid',:'mid');
insert into tokens (map_id,campaign_id,character_id,name,x,y,f,color) values (:'mid',:'cid',:'wid','Wren',3,3,0,'#23457a');
insert into tokens (map_id,campaign_id,name,x,y,f,color,foe) values (:'mid',:'cid','Guard',5,5,0,'#a8261f','{"block":"Security Guard","hp":6,"max":8,"ac":12,"atk":2,"dex":2,"mook":true,"vest":false,"note":"bribed","state":{"used":{"Taser":1},"conds":["Prone"]}}') returning id as tid \gset
select start_combat(:'cid', array[:'wid']::uuid[]); select pg_temp.ok('joins', join_fight(:'cid', array[:'tid']::uuid[]) = 1);
select combatant_id as fid from tokens where id=:'tid' \gset
select pg_temp.ok('state and note go into the fight', (select state->'used'->>'Taser'='1' and state->'conds'->>0='Prone' and note='bribed' from foes where id=:'fid'));
update foes set state='{"used":{"Taser":0},"shot":{"Glock 17":3}}' where id=:'fid';
select pg_temp.denied('state has a size limit', format('update foes set state=%L where id=%L', jsonb_build_object('x',repeat('a',3000)), :'fid'));
select pg_temp.denied('state is an object', format('update foes set state=''[]'' where id=%L', :'fid'));
select pg_temp.act(:'b');
select pg_temp.denied('player reads the state', 'select * from foes'); select pg_temp.denied('player changes the state', format('update foes set state=''{}'' where id=%L', :'fid'));
select pg_temp.ok('nothing of it in what players are sent', (table_state(:'cid')::text || map_state(:'cid')::text) !~ 'Taser|bribed|Glock|Security Guard');
select pg_temp.denied('player changes the token', format('update tokens set foe=''{"hp":1,"max":1}'' where id=%L', :'tid'));
select pg_temp.act(:'d'); select pg_temp.denied('another Spy Master', format('update foes set state=''{}'' where id=%L', :'fid'));
select pg_temp.act(:'a'); select end_combat(:'cid');
select pg_temp.ok('and back to the token', (select foe->'state'->'shot'->>'Glock 17'='3' and foe->>'note'='bribed' and combatant_id is null from tokens where id=:'tid'));
