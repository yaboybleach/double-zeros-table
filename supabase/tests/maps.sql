\set ON_ERROR_STOP on
\set QUIET on
-- Maps and tokens. Run on a fresh database after the migrations, like security.sql.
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


-- two rooms side by side, a shut door between them and a secret one out of the second, with a note only the Spy Master should see
select pg_temp.act(:'a');
insert into maps (campaign_id,name,w,h,floors) values (:'cid','Draft',20,10,'[{"walls":[{"t":"wall","id":"w1","p":[10,0,10,4]},{"t":"door","id":"d1","p":[10,4,10,5]},{"t":"wall","id":"w2","p":[10,5,10,10]},{"t":"door","id":"s1","secret":true,"lock":true,"p":[15,0,15,10]}],"shapes":[{"k":"text","txt":"AMBUSH","note":true,"p":[1,1]},{"k":"text","txt":"Lobby","p":[1,1]}],"lights":[],"stairs":[[2,2]]},{"open":"","walls":[]}]') returning id as m \gset
insert into maps (campaign_id,name) values (:'cid','Other') returning id as m2 \gset
insert into tokens (map_id,campaign_id,character_id,name,x,y) values (:'m',:'cid',:'wid','Wren',8,4) returning id as tw \gset
insert into tokens (map_id,campaign_id,character_id,name,x,y) values (:'m',:'cid',:'rid','Raven',1,8) returning id as tr \gset
insert into tokens (map_id,campaign_id,name,x,y) values (:'m',:'cid','Guard',12,4) returning id as tg \gset
insert into tokens (map_id,campaign_id,name,x,y,hidden) values (:'m',:'cid','Lurker',5,4,true) returning id as tl \gset
select map_state(:'cid',:'m') as st \gset
select pg_temp.ok('the spy master gets the whole draft', :'st' like '%AMBUSH%' and :'st' like '%Lurker%' and :'st' like '%secret%');
select pg_temp.denied('a token on someone else''s campaign', format('insert into tokens (map_id,campaign_id,name) values (%L,%L,''x'')', :'m', :'oid'));
insert into storage.objects (bucket_id,name) values ('maps', :'cid'||'/11111111-1111-4111-8111-111111111111.webp');
select pg_temp.denied('a picture in another campaign''s folder', format('insert into storage.objects (bucket_id,name) values (''maps'',%L)', :'oid'||'/11111111-1111-4111-8111-111111111111.webp'));
select pg_temp.denied('a picture with a made up path', format('insert into storage.objects (bucket_id,name) values (''maps'',%L)', :'cid'||'/../x.webp'));

select pg_temp.act(:'b');
select pg_temp.ok('players can''t read the tables', (select count(*)=0 from maps) and (select count(*)=0 from tokens)); select pg_temp.denied('nor what others remember', 'select * from map_seen');
select pg_temp.ok('or a draft, even by its id', (map_state(:'cid',:'m'))->'map'='null' and (table_state(:'cid'))->'map'='null');
select pg_temp.denied('player moves on a draft', format('select move_token(%L,''{"p":[[7,4]]}'')', :'tw'));
select pg_temp.denied('player puts a map out', format('select show_map(%L,%L)', :'cid', :'m'));
select pg_temp.denied('player makes a map', format('insert into maps (campaign_id,name) values (%L,''x'')', :'cid'));
select pg_temp.denied('player edits a map', 'update maps set name=''x'''); select pg_temp.denied('player drags a token', 'update tokens set x=0'); select pg_temp.denied('player deletes tokens', 'delete from tokens');
select pg_temp.denied('player uploads a picture', format('insert into storage.objects (bucket_id,name) values (''maps'',%L)', :'cid'||'/21111111-1111-4111-8111-111111111111.webp'));

select pg_temp.act(:'a'); select show_map(:'cid',:'m'); select n as n0 from live_pulse where campaign_id=:'cid' \gset
select pg_temp.act(:'b'); select map_state(:'cid',:'m2') as st \gset
select pg_temp.ok('on the table, a player gets that map and what their agent sees', :'st'::jsonb#>>'{map,name}'='Draft' and (select array_agg(t->>'name' order by t->>'name') from jsonb_array_elements(:'st'::jsonb->'tokens') t)=array['Raven','Wren']);
select pg_temp.ok('no notes, secret doors, hidden tokens or unseen guards', :'st' not like '%AMBUSH%' and :'st' like '%Lobby%' and :'st' not like '%secret%' and :'st' not like '%s1%' and :'st' not like '%Lurker%' and :'st' not like '%Guard%' and :'st' not like '%lock": true%');
select pg_temp.ok('asking for someone else''s eyes changes nothing', map_state(:'cid',null,array[:'tg',:'tl']::uuid[])=:'st'::jsonb);
select pg_temp.denied('walk through a wall', format('select move_token(%L,''{"p":[[9,3],[10,3]]}'')', :'tw')); select pg_temp.denied('jump', format('select move_token(%L,''{"p":[[2,4]]}'')', :'tw')); select pg_temp.denied('walk through a shut door', format('select move_token(%L,''{"p":[[9,4],[10,4]]}'')', :'tw')); select pg_temp.denied('a path of nonsense', format('select move_token(%L,''{"p":[["a"],null]}'')', :'tw'));
select pg_temp.denied('move a teammate', format('select move_token(%L,''{"p":[[2,8]]}'')', :'tr')); select pg_temp.denied('move the guard', format('select move_token(%L,''{"p":[[13,4]]}'')', :'tg'));
select pg_temp.denied('open a door from across the room', format('select use_door(%L,''d1'')', :'tw')); select move_token(:'tw','{"p":[[9,4]]}'); select use_door(:'tw','d1');
select pg_temp.ok('through the open door the guard comes into view', map_state(:'cid')::text like '%Guard%');
select move_token(:'tw','{"p":[[10,4],[11,4],[12,5],[13,5],[14,5]]}');
select pg_temp.denied('find a secret door by its id', format('select use_door(%L,''s1'')', :'tw')); select pg_temp.ok('yards aren''t counted outside a fight', (select (t->>'moved')::int=0 from jsonb_array_elements(map_state(:'cid')->'tokens') t where t->>'name'='Wren'));
select pg_temp.denied('climb without stairs', format('select climb(%L,1)', :'tw'));
select remember(:'tw',0,repeat('1',200)); select remember(:'tw',0,repeat('0',200)); select remember(:'tw',0,'1'); select remember(:'tw',5,repeat('1',200)); select remember(:'tr',0,repeat('1',200));
select pg_temp.ok('what was seen stays seen, for their own agent only', (select jsonb_array_length(map_state(:'cid')->'seen')=1 and (map_state(:'cid')->'seen'->0->>'bits')=repeat('1',200)));
select pg_temp.denied('wipe everyone''s memory', format('select forget_seen(%L)', :'m'));

select pg_temp.act(:'a'); select n as n1 from live_pulse where campaign_id=:'cid' \gset
update tokens set x=6 where id=:'tl'; update maps set name='Still a draft' where id=:'m2';
select pg_temp.ok('moving a hidden token or editing a draft tells no one', (select n=:n1 from live_pulse where campaign_id=:'cid') and :n1 > :n0);
select pg_temp.ok('looking through a player''s token gives what they get', (map_state(:'cid',:'m',array[:'tw']::uuid[]))->'tokens' = (select jsonb_agg(t || jsonb_build_object('mine', false)) from jsonb_array_elements((select map_state(:'cid',:'m',array[:'tw']::uuid[]))->'tokens') t));
update maps set locked=true where id=:'m'; select pg_temp.act(:'b'); select pg_temp.denied('move while locked', format('select move_token(%L,''{"p":[[13,5]]}'')', :'tw')); select pg_temp.act(:'a'); update maps set locked=false where id=:'m';
update maps set floors=jsonb_set(floors,'{0,fog}',to_jsonb(repeat('1',200))) where id=:'m'; select pg_temp.act(:'b'); select pg_temp.ok('painted fog hides even what''s in plain sight, but not yourself', (select array_agg(t->>'name') from jsonb_array_elements(map_state(:'cid')->'tokens') t)=array['Wren']);
select pg_temp.act(:'a'); update maps set floors=jsonb_set(floors,'{0,fog}',to_jsonb(repeat('2',200))) where id=:'m'; select pg_temp.act(:'b'); select pg_temp.ok('revealed squares show what''s on them, but never hidden tokens', (select count(*)=3 from jsonb_array_elements(map_state(:'cid')->'tokens')) and map_state(:'cid')::text not like '%Lurker%');
select pg_temp.act(:'a'); update maps set floors=floors #- '{0,fog}', share=true where id=:'m'; update tokens set x=2,y=2 where id=:'tw'; select start_combat(:'cid',array[:'wid']::uuid[]); select pg_temp.act(:'c');
select pg_temp.ok('a shared map gives the team''s eyes but not the team''s feet', (select jsonb_array_length(map_state(:'cid')->'eyes')=2)); select pg_temp.denied('move a teammate on a shared map', format('select move_token(%L,''{"p":[[3,2]]}'')', :'tw'));
select pg_temp.act(:'b'); select climb(:'tw',1); select pg_temp.ok('stairs cost 3 yards in a fight', (select (t->>'moved')::int=3 and (t->>'f')::int=1 from jsonb_array_elements(map_state(:'cid')->'tokens') t where t->>'name'='Wren')); select pg_temp.denied('climb past the top', format('select climb(%L,1)', :'tw')); select climb(:'tw',-1);

-- pictures
select pg_temp.ok('a picture that isn''t on the table stays hidden', (select count(*)=0 from storage.objects)); select pg_temp.act(:'a'); update maps set floors=jsonb_set(floors,'{0,img}',jsonb_build_object('path', :'cid'||'/11111111-1111-4111-8111-111111111111.webp')) where id=:'m';
select pg_temp.act(:'b'); select pg_temp.ok('and one that is can be fetched', (select count(*)=1 from storage.objects)); select pg_temp.denied('player deletes a picture', 'delete from storage.objects');
select pg_temp.act(:'d'); select pg_temp.ok('another campaign sees nothing', (select count(*)=0 from maps) and (select count(*)=0 from tokens) and (select count(*)=0 from storage.objects)); select pg_temp.denied('a stranger asks for the map', format('select map_state(%L)', :'cid')); select pg_temp.denied('another spy master moves a token', format('select move_token(%L,''{"p":[[3,2]]}'')', :'tw')); select pg_temp.denied('another spy master forgets for us', format('select forget_seen(%L)', :'m')); select pg_temp.denied('puts our map on their table', format('select show_map(%L,%L)', :'cid', :'m'));
select show_map(:'oid',:'m'); select pg_temp.ok('a map id from elsewhere does nothing', (select (map_state(:'oid'))->'map'='null'));

select pg_temp.act(:'a'); update maps set w=12 where id=:'m'; select pg_temp.ok('shrinking a map keeps tokens on it and resets memories', (select max(x)<=11 from tokens where map_id=:'m')); select show_map(:'cid',:'m2'); select pg_temp.ok('one map on the table at a time', (select count(*)=1 from maps where live and campaign_id=:'cid'));
select pg_temp.act(:'b'); update characters set campaign_id=null where id=:'wid'; select pg_temp.act(:'a'); select pg_temp.ok('an agent who leaves takes their token', (select count(*)=0 from tokens where character_id=:'wid')); delete from maps where id=:'m'; select pg_temp.ok('deleting a map deletes its tokens', (select count(*)=0 from tokens));
select pg_temp.act(''); set role anon; select pg_temp.denied('visitor reads maps', 'select * from maps'); select pg_temp.denied('visitor asks for the map', format('select map_state(%L)', :'cid')); select pg_temp.denied('visitor moves', format('select move_token(%L,''{"p":[[3,2]]}'')', :'tw'));
do $$ begin raise notice 'ok  done'; end $$;
