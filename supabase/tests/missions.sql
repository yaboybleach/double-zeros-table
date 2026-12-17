\set ON_ERROR_STOP on
\set QUIET on
-- The mission board. Run on a fresh database after the migrations, like security.sql.
create function pg_temp.act(who text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(who,''), false); end $$;
create function pg_temp.ok(label text, pass boolean) returns void language plpgsql as $$ begin if pass is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok  %', label; end $$;
create function pg_temp.denied(label text, q text) returns void language plpgsql as $$ declare n int; begin
  begin execute q; get diagnostics n = row_count; exception when others then if sqlstate like '42%' and sqlstate <> '42501' then raise exception 'FAILED: % hit a broken test: %', label, sqlerrm; end if; raise notice 'ok  % (%)', label, sqlerrm; return; end;
  if n > 0 then raise exception 'FAILED: % was allowed', label; end if; raise notice 'ok  % (no rows)', label; end $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','{"full_name":"Boss"}'),('00000000-0000-0000-0000-00000000000b','{"full_name":"Player"}'),('00000000-0000-0000-0000-00000000000d','{"full_name":"Other boss"}');
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
\set d '00000000-0000-0000-0000-00000000000d'
set role authenticated;
select pg_temp.act(:'d'); select create_campaign('Elsewhere') as oid \gset
select new_mission(:'oid','Theirs',0) as om \gset
select pg_temp.act(:'a'); select create_campaign('Glass Case') as cid \gset
select code from campaign_codes \gset
select pg_temp.act(:'b'); select join_campaign(:'code');
insert into characters (campaign_id,codename,data) values (:'cid','Wren','{}') returning id as wid \gset
select pg_temp.denied('player makes a mission', format('select new_mission(%L,''x'',1)', :'cid'));
select pg_temp.act(:'a'); select new_mission(:'cid','Evidence room',2) as m \gset
select pg_temp.ok('threat sets the budget', (select questions=2 and pool=8 and conts=2 and hidden from missions where id=:'m')); select pg_temp.denied('two missions at once', format('select new_mission(%L,''x'',1)', :'cid')); select pg_temp.denied('a threat level that doesn''t exist', format('select new_mission(%L,''x'',9)', :'oid'));
insert into mission_items (mission_id,campaign_id,kind,body,hidden) values (:'m',:'cid','goal','Burn the ledger',true),(:'m',:'cid','intel','Shift change at 22:00',false);
insert into mission_items (mission_id,campaign_id,kind,body,n) values (:'m',:'cid','clock','Response team',2);
select pg_temp.denied('an item on someone else''s mission', format('insert into mission_items (mission_id,campaign_id,kind,body) values (%L,%L,''goal'',''x'')', :'om', :'cid'));
update mission_secrets set alarm=2, slips=1, notes='The clerk is ours' where mission_id=:'m';
select pg_temp.act(:'b'); select pg_temp.ok('a hidden mission shows nothing', table_state(:'cid')->'mission'='null' and (select count(*)=0 from missions) and (select count(*)=0 from mission_items)); select pg_temp.denied('or lets players plan', format('select write_plan(%L,''entry'',''x'')', :'m'));
select pg_temp.act(:'a'); update missions set hidden=false, phase=2 where id=:'m';
select pg_temp.act(:'b'); select pg_temp.ok('shown: the board without the secrets', (select j->>'name'='Evidence room' and j->'desk'='null' and j->'shown_alarm'='null' and jsonb_array_length(j->'items')=1 from (select table_state(:'cid')->'mission' j) q)); select pg_temp.ok('nothing leaks anywhere in the table', table_state(:'cid')::text !~ '(ledger|clerk|Response|slips)');
select pg_temp.ok('secrets can''t be read', (select count(*)=0 from mission_secrets)); select pg_temp.denied('player changes the alarm', 'update mission_secrets set alarm=0'); select pg_temp.denied('player edits the mission', 'update missions set pool=60'); select pg_temp.denied('player awards medals', format('update missions set awards=''{"%s":99}''', :'wid')); select pg_temp.denied('player deletes it', 'delete from missions'); select pg_temp.denied('player adds intel', format('insert into mission_items (mission_id,campaign_id,kind,body) values (%L,%L,''intel'',''x'')', :'m', :'cid')); select pg_temp.denied('player stops a clock', 'delete from mission_items');
select write_plan(:'m','entry','  Walk in as officers '); select write_plan(:'m','approach','Cover'); select pg_temp.ok('players write the plan', (select entry='Walk in as officers' and approach='Cover' from missions)); select pg_temp.denied('a made-up approach', format('select write_plan(%L,''approach'',''Nuke'')', :'m')); select pg_temp.denied('a made-up part', format('select write_plan(%L,''pool'',''60'')', :'m'));
select pg_temp.act(:'d'); select pg_temp.denied('a stranger plans', format('select write_plan(%L,''entry'',''x'')', :'m')); select pg_temp.ok('or sees any of it', (select count(*)=1 from missions) and (select count(*)=1 from mission_secrets)); select pg_temp.denied('or edits it', format('update missions set name=''x'' where id=%L', :'m'));
select pg_temp.act(:'a'); update missions set locked=true, bonus=true where id=:'m'; select pg_temp.act(:'b'); select pg_temp.denied('a locked plan stays put', format('select write_plan(%L,''entry'',''x'')', :'m'));
select pg_temp.act(:'a'); update missions set shown_alarm=2, bonus=false where id=:'m'; select pg_temp.act(:'b'); select pg_temp.ok('the reveal is in the log and on the board', (select count(*)=1 from rolls where label='Alarm level: Alert') and (select count(*)=1 from rolls where label like 'The plan is broken%') and (table_state(:'cid')->'mission'->'shown_alarm')='2');
-- clocks in a fight
select pg_temp.act(:'a'); select start_combat(:'cid','{}'); select next_turn(:'cid',0); select pg_temp.ok('a clock waits for round 1 to be played', (select n=2 from mission_items where kind='clock')); select next_turn(:'cid',1,null,true); select pg_temp.ok('then counts a round', (select n=1 from mission_items where kind='clock')); select next_turn(:'cid',2,null,true); select next_turn(:'cid',3,null,true);
select pg_temp.ok('stops at zero and says so once, privately', (select n=0 from mission_items where kind='clock') and (select count(*)=1 and bool_and(secret) from rolls where label='Response team: time is up')); select pg_temp.act(:'b'); select pg_temp.ok('players don''t hear about a hidden clock', table_state(:'cid')::text not like '%Response%');
-- the end
select pg_temp.act(:'a'); update missions set result='Dirty', awards=jsonb_build_object(:'wid',5), active=false where id=:'m'; select pg_temp.act(:'b'); select pg_temp.ok('medals can still be collected after it closes', table_state(:'cid')->'mission'='null' and (table_state(:'cid')->'past'->0->'awards'->>:'wid')='5'); select pg_temp.denied('planning a closed mission', format('select write_plan(%L,''entry'',''x'')', :'m'));
select pg_temp.act(:'a'); select new_mission(:'cid','Next',0) as m2 \gset
select pg_temp.denied('reopening beside the new one', format('update missions set active=true where id=%L', :'m')); delete from missions where id=:'m'; select pg_temp.ok('deleting takes everything with it', (select count(*)=0 from mission_items) and (select count(*)=1 from mission_secrets));
select pg_temp.act(''); set role anon; select pg_temp.denied('visitor reads missions', 'select * from missions'); select pg_temp.denied('visitor plans', format('select write_plan(%L,''entry'',''x'')', :'m2'));
do $$ begin raise notice 'ok  done'; end $$;
