\set ON_ERROR_STOP on
\set QUIET on
-- Run on a fresh database after local_auth_stub.sql and the migrations. Planned encounters belong to the Spy Master alone.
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
insert into setups (campaign_id,name,threat,agents,data) values (:'cid','Loading dock',1,4,'{"groups":[{"id":"g0","when":"start","foes":[{"block":"Thug","q":2}]}]}') returning id as sid \gset
select pg_temp.ok('not in play yet', jsonb_array_length(table_state(:'cid')->'setups')=0);
select start_combat(:'cid', array[:'wid']::uuid[]) as fid \gset
select add_foes(:'cid','{"block":"Thug","name":"Dockhand","hp":8,"ac":11,"atk":1,"dex":1,"mook":true,"vest":false,"hidden":true,"state":{"v":["Veteran"]}}',2);
select pg_temp.ok('variants come along', (select count(*)=2 from foes where state->'v'->>0='Veteran'));
select add_foes(:'cid','{"name":"Plain","hp":5,"ac":10,"atk":0}',1); select add_foes(:'cid',jsonb_build_object('name','Huge','hp',5,'state',jsonb_build_object('x',repeat('a',5000))),1);
select pg_temp.ok('no state, or too much, is an empty one', (select count(*)=2 from foes f join combatants c using (id) where c.name in ('Plain','Huge') and state='{}'));
update setups set run=jsonb_build_object('fight',:'fid','sent','["g0"]'::jsonb) where id=:'sid';
select pg_temp.ok('in play, the desk gets it', (table_state(:'cid')->'setups'->0->>'name')='Loading dock');
select pg_temp.denied('too big', format('update setups set data=jsonb_build_object(''x'',repeat(''a'',70000)) where id=%L', :'sid'));
select pg_temp.denied('moving it to another campaign', format('update setups set campaign_id=%L where id=%L', :'oid', :'sid'));
select pg_temp.denied('writing into someone else''s campaign', format('insert into setups (campaign_id,name) values (%L,''x'')', :'oid'));
select pg_temp.act(:'b');
select pg_temp.denied('player reads plans','select * from setups'); select pg_temp.denied('player edits one', format('update setups set name=''x'' where id=%L', :'sid')); select pg_temp.denied('player adds one', format('insert into setups (campaign_id,name) values (%L,''x'')', :'cid')); select pg_temp.denied('player deletes one', format('delete from setups where id=%L', :'sid'));
select pg_temp.ok('players are sent none of it', jsonb_array_length(table_state(:'cid')->'setups')=0 and table_state(:'cid')::text !~ 'Loading|Dockhand|Veteran');
select pg_temp.act(:'d'); select pg_temp.denied('another Spy Master','select * from setups');
select pg_temp.act(''); set role anon; select pg_temp.denied('a visitor','select * from setups'); set role authenticated;
select pg_temp.act(:'a'); delete from setups where id=:'sid'; select pg_temp.ok('gone, and the fight goes on', (select count(*)=4 from foes));
