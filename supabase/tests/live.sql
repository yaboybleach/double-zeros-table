\set ON_ERROR_STOP on
\set QUIET on
-- The live table. Run on a fresh database after the migrations, like security.sql.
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

-- rolling
select pg_temp.act(:'b');
select roll(:'cid', jsonb_build_object('agent', :'wid', 'kind','check','label','Stealth','mod',5,'parts','DEX +3, proficiency +2')) as r1 \gset
select pg_temp.ok('a roll lands in the log with the right name and total', (select who='Wren' and total=(dice->>'sum')::int+5 and (dice->>'sum')::int between 1 and 20 from rolls where id=:'r1'));
select pg_temp.denied('roll as a teammate''s agent', format('select roll(%L, %L)', :'cid', jsonb_build_object('agent', :'rid', 'kind','check','label','x')));
select pg_temp.denied('roll as an agent from another campaign', format('select roll(%L, %L)', :'cid', jsonb_build_object('agent', :'did', 'kind','check','label','x')));
select pg_temp.denied('roll in a campaign you''re not in', format('select roll(%L, %L)', :'oid', '{"kind":"dice","label":"x","dice":[[1,6]]}'));
select pg_temp.denied('write straight into the log', format('insert into rolls (campaign_id,who,kind,label,total) values (%L,$q$Raven$q$,$q$check$q$,$q$x$q$,20)', :'cid'));
select pg_temp.denied('change a roll', 'update rolls set ruling=$q$Hit$q$'); select pg_temp.denied('change a total', 'update rolls set total=99'); select pg_temp.denied('delete a roll', 'delete from rolls');
select pg_temp.denied('pretend the dice showed 21', format('select roll(%L, %L)', :'cid', jsonb_build_object('agent', :'wid', 'kind','check','label','x','typed',21)));
select pg_temp.denied('roll 9999 dice', format('select roll(%L, %L)', :'cid', '{"kind":"dice","label":"x","dice":[[9999,6]]}')); select pg_temp.denied('nonsense dice', format('select roll(%L, %L)', :'cid', '{"kind":"dice","label":"x","dice":"lots"}'));
select roll(:'cid', jsonb_build_object('agent', :'wid', 'kind','check','label','Own dice','mod',2,'typed',15,'adv',1)) as r2 \gset
select pg_temp.ok('physical dice are marked', (select total=17 and (dice->>'typed')::boolean from rolls where id=:'r2'));
select roll(:'cid', '{"kind":"dice","label":"x","dice":[[1,6]],"secret":true}') as r3 \gset
select pg_temp.ok('a player can''t hide a roll', (select not secret and who='Wren player' from rolls where id=:'r3'));
select roll(:'cid', jsonb_build_object('agent', :'wid', 'kind','attack','label','adv','adv',1)) as r4, roll(:'cid', jsonb_build_object('agent', :'wid', 'kind','attack','label','dis','adv',-1)) as r5 \gset
select pg_temp.ok('advantage keeps the higher, disadvantage the lower', (select (dice->>'sum')::int=greatest((dice#>>'{sets,0,0}')::int,(dice#>>'{sets,1,0}')::int) from rolls where id=:'r4') and (select (dice->>'sum')::int=least((dice#>>'{sets,0,0}')::int,(dice#>>'{sets,1,0}')::int) from rolls where id=:'r5'));
select roll(:'cid', jsonb_build_object('agent', :'wid','kind','damage','label','d','dice','[[2,8]]'::jsonb,'mod',3,'typed',10,'impact',6,'gun',true)) as h, roll(:'cid', jsonb_build_object('agent', :'wid','kind','damage','label','d','dice','[[2,8]]'::jsonb,'mod',3,'typed',10,'impact',5,'gun',true)) as v, roll(:'cid', jsonb_build_object('agent', :'wid','kind','damage','label','d','dice','[[2,8]]'::jsonb,'mod',3,'typed',10,'impact',6)) as k, roll(:'cid', jsonb_build_object('agent', :'wid','kind','damage','label','d','dice','[[1,4]]'::jsonb,'mod',-9,'impact',1)) as l \gset
select pg_temp.ok('headshot triples dice, vital doubles, melee 6 doesn''t, damage is at least 1', (select array_agg(total order by total)='{1,13,23,33}' from rolls where id in (:'h',:'v',:'k',:'l')));
select roll(:'cid', jsonb_build_object('agent', :'wid','kind','damage','label','d','dice','[[2,8]]'::jsonb,'mod',3,'typed',10,'impact',6,'gun',true,'nohead',true)) as ph \gset
select pg_temp.ok('only the spy master can mark a roll as not a marksman''s', (select total=33 and dice->'nohead' is null from rolls where id=:'ph'));
select pg_temp.act(:'a'); select roll(:'cid', '{"kind":"damage","label":"d","dice":[[2,8]],"mod":3,"typed":10,"impact":6,"gun":true,"nohead":true}') as nh, roll(:'cid', '{"kind":"damage","label":"d","dice":[[2,8]],"mod":3,"typed":10,"impact":6,"gun":true}') as mh, roll(:'cid', '{"kind":"damage","label":"d","dice":[[2,8]],"mod":3,"typed":10,"impact":6,"nohead":true}') as nm \gset
select pg_temp.ok('without the Marksman tag a firearm 6 doubles, with it it triples, and melee is unchanged', (select array_agg(total order by id = :'nh' desc, id = :'mh' desc)='{23,33,13}' and bool_and(coalesce((dice->>'nohead')::boolean, false) = (id = :'nh')) from rolls where id in (:'nh',:'mh',:'nm')));
select pg_temp.act(:'b');
select pg_temp.ok('what''s hidden about a roll is hidden', (select count(*)=0 from roll_secrets));

-- private rolls
select pg_temp.act(:'a'); select roll(:'cid', '{"kind":"dice","label":"Guard patrol","dice":[[1,20]],"secret":true}') as s1 \gset
select n as n0 from live_pulse where campaign_id=:'cid' \gset
select roll(:'cid', '{"kind":"dice","label":"Another","dice":[[1,20]],"secret":true}') as s2 \gset
select pg_temp.ok('a private roll doesn''t even send a signal', (select n=:n0 from live_pulse where campaign_id=:'cid'));
select pg_temp.act(:'b'); select pg_temp.ok('players can''t see a private roll', (select count(*)=0 from rolls where id=:'s1') and table_state(:'cid')::text not like '%Guard patrol%'); select pg_temp.denied('player publishes it', format('update rolls set secret=false where id=%L', :'s1'));
select pg_temp.act(:'a'); update rolls set secret=false where id=:'s1'; select pg_temp.act(:'b'); select pg_temp.ok('until it''s sent to the log, as the newest line', (select id=:'s1' from rolls order by at desc limit 1));

-- calls for checks
select pg_temp.denied('player calls for a check', format('select call_check(%L, array[%L]::uuid[], $q$skill:Stealth$q$, $q$Stealth$q$)', :'cid', :'wid'));
select pg_temp.act(:'a'); select call_check(:'cid', array[:'wid',:'rid',:'did']::uuid[], 'skill:Stealth', 'Stealth', 15) as g \gset
select pg_temp.ok('only this campaign''s agents are called', (select count(*)=2 from calls));
select id as c1 from calls where character_id=:'wid' \gset
select id as c2 from calls where character_id=:'rid' \gset
select pg_temp.act(:'b');
select pg_temp.ok('player sees only their own call', (select count(*)=1 and bool_and(dc is null) from calls));
select pg_temp.ok('the hidden DC can''t be read', (select count(*)=0 from call_secrets) and (select table_state(:'cid')#>>'{calls,0,hidden_dc}' is null));
select pg_temp.denied('player reveals the DC', format('select reveal_dc(%L)', :'g')); select pg_temp.denied('player changes the call', 'update calls set dc=5'); select pg_temp.denied('player drops the call', 'delete from calls');
select pg_temp.denied('answer a teammate''s call', format('select roll(%L, %L)', :'cid', jsonb_build_object('agent', :'wid','kind','check','label','x','call',:'c2')));
select roll(:'cid', jsonb_build_object('agent', :'wid','kind','check','label','Ignored','mod',5,'call',:'c1')) as r6 \gset
select pg_temp.denied('answer twice', format('select roll(%L, %L)', :'cid', jsonb_build_object('agent', :'wid','kind','check','label','x','call',:'c1')));
select pg_temp.ok('the answer is in the log without its DC', (select label='Stealth' and dc is null from rolls where id=:'r6') and (select count(*)=0 from roll_secrets));
select pg_temp.act(:'a'); select pg_temp.ok('the spy master sees the DC beside it', (select dc=15 from roll_secrets where roll_id=:'r6'));
update roll_secrets set ruling='Success' where roll_id=:'r6';
select pg_temp.act(:'b'); select pg_temp.ok('a private ruling stays private', (select ruling is null from rolls where id=:'r6') and (select count(*)=0 from roll_secrets));
select pg_temp.act(:'a'); update rolls set ruling='Success' where id=:'r6'; select reveal_dc(:'g');
select pg_temp.act(:'b'); select pg_temp.ok('players see the ruling and DC once sent', (select ruling='Success' and dc=15 from rolls where id=:'r6') and (select dc=15 from calls));

-- combat
select pg_temp.denied('player starts a fight', format('select start_combat(%L, array[%L]::uuid[])', :'cid', :'wid'));
select pg_temp.act(:'a'); select start_combat(:'cid', array[:'wid',:'rid']::uuid[]);
select add_foes(:'cid','{"name":"Thug","hp":8,"ac":11,"atk":1,"dex":1,"mook":true}', 2); select add_foes(:'cid','{"name":"Thug","hp":8,"ac":11,"atk":1}', 1); select add_foes(:'cid','{"name":"Sniper","hp":16,"ac":12,"atk":3,"dex":2,"hidden":true}', 1);
select pg_temp.ok('enemies are numbered', (select string_agg(name, ',' order by name)='Raven,Sniper,Thug 1,Thug 2,Thug 3,Wren' from combatants));
select id as t1 from combatants where name='Thug 1' \gset
select id as t2 from combatants where name='Thug 2' \gset
select id as sn from combatants where name='Sniper' \gset
select pg_temp.act(:'b');
select pg_temp.ok('players see who''s there, without HP, AC or hidden enemies', (select count(*)=5 from combatants) and (select count(*)=0 from foes) and table_state(:'cid')::text not like '%Sniper%' and (select bool_and(e->'foe'='null') from jsonb_array_elements(table_state(:'cid')->'order') e));
select pg_temp.denied('player edits an enemy', 'update foes set hp=0'); select pg_temp.denied('player edits the order', 'update combatants set init=99'); select pg_temp.denied('player ends the round', format('select next_turn(%L,0)', :'cid')); select pg_temp.denied('player damages an enemy', format('select hit_foe(%L,5)', :'t1')); select pg_temp.denied('player adds an enemy', format('select add_foes(%L,$q${"name":"x"}$q$)', :'cid')); select pg_temp.denied('player rolls for an enemy', format('select roll(%L, %L)', :'cid', jsonb_build_object('foe', :'t1','kind','attack','label','x'))); select pg_temp.denied('player ends the fight', format('select end_combat(%L)', :'cid'));
select roll(:'cid', jsonb_build_object('agent', :'wid','kind','attack','label','MP5 attack','mod',5,'target',:'t1')) as a1, roll(:'cid', jsonb_build_object('agent', :'wid','kind','attack','label','Guess','target',:'sn')) as a2 \gset
select pg_temp.ok('the player learns nothing about hitting', (select target='Thug 1' and ruling is null and dc is null from rolls where id=:'a1') and (select count(*)=0 from roll_secrets) and (select target is null from rolls where id=:'a2'));
select pg_temp.act(:'a'); select pg_temp.ok('the spy master sees the AC beside the attack', (select ac=11 from roll_secrets where roll_id=:'a1')); select pg_temp.ok('a guessed hidden enemy isn''t confirmed to anyone', (select ac is null from roll_secrets where roll_id=:'a2'));
select roll(:'cid', jsonb_build_object('foe', :'sn','kind','attack','label','M24 attack','target',(select id from combatants where name='Wren'))) as a3 \gset
select pg_temp.ok('agents'' AC comes from their sheet', (select ac=14 from roll_secrets where roll_id=:'a3')); select pg_temp.act(:'b'); select pg_temp.ok('a hidden enemy''s roll doesn''t name it', (select who='Spy Master' and target='Wren' from rolls where id=:'a3'));
select roll(:'cid', jsonb_build_object('agent', :'wid','kind','init','label','Initiative','mod',3,'typed',20,'tie',16)); select pg_temp.ok('rolling initiative sets your place', (select init=23 and tie=16 from combatants where character_id=:'wid'));

-- rounds and bleeding
select pg_temp.act(:'a'); update combatants set init=10 where name<>'Wren';
select next_turn(:'cid',0); select pg_temp.ok('round 1 starts with the highest initiative', (select round=1 from encounters) and (select name='Wren' from combatants where acting));
select roll(:'cid', jsonb_build_object('kind','damage','label','d','dice','[[1,6]]'::jsonb,'typed',2,'impact',1,'gun',true,'target',:'t1')) as d1 \gset
select hit_foe(:'t1',2,4,:'d1') as bl \gset
select pg_temp.ok('damage comes off and the wound has a bleed of 1 to 4', (select hp=6 and (wounds#>>'{0,b}')::int=:bl from foes where id=:'t1') and :bl between 1 and 4);
select pg_temp.denied('the same damage roll twice', format('select hit_foe(%L,2,4,%L)', :'t1', :'d1'));
update foes set wounds='[{"b":2,"r":1},{"b":1,"r":1}]' where id=:'t1';
select id as w from combatants where name='Wren' \gset
select next_turn(:'cid',1,:'w',true); select pg_temp.ok('no bleeding in the round of the hit', (select round=2 from encounters) and (select hp=6 from foes where id=:'t1'));
select next_turn(:'cid',1,:'w',true); select pg_temp.ok('a second press for the same round does nothing', (select round=2 from encounters));
select id as w from combatants where acting \gset
select next_turn(:'cid',2,:'w',true); select pg_temp.ok('wounds stack and bleed at the end of the next round', (select round=3 from encounters) and (select hp=3 from foes where id=:'t1'));
select next_turn(:'cid',2,:'w',true); select pg_temp.ok('and only once', (select hp=3 from foes where id=:'t1'));
select next_turn(:'cid',3,:'w',true); select next_turn(:'cid',4,(select id from combatants where acting),true); select pg_temp.ok('enemies stop at 0 HP', (select hp=0 from foes where id=:'t1'));
select pg_temp.act(:'b'); select pg_temp.ok('players aren''t told about enemy bleeding', table_state(:'cid')::text not like '%bled for%');
select pg_temp.act(:'a'); do $$ declare c uuid := (select campaign_id from encounters); r int := (select round from encounters); begin for i in 1..6 loop perform next_turn(c, (select round from encounters), (select id from combatants where acting)); end loop; if (select round from encounters) <> r+1 then raise exception 'FAILED: six turns should be one round'; end if; end $$;
update combatants set is_out=true where name like 'Thug%'; select pg_temp.ok('skipped turns', (select count(*)=3 from combatants where not is_out));

-- strangers and leaving
select pg_temp.act(:'d');
select pg_temp.ok('another campaign sees nothing of this one', (select count(*)=0 from rolls) and (select count(*)=0 from roll_secrets) and (select count(*)=0 from calls) and (select count(*)=0 from call_secrets) and (select count(*)=0 from encounters) and (select count(*)=0 from combatants) and (select count(*)=0 from foes) and (select count(*)=0 from live_pulse where campaign_id=:'cid'));
select pg_temp.denied('stranger asks for the table', format('select table_state(%L)', :'cid')); select pg_temp.denied('another spy master starts a fight here', format('select start_combat(%L, array[]::uuid[])', :'cid')); select pg_temp.denied('another spy master deals damage here', format('select hit_foe(%L,5)', :'t2')); select pg_temp.denied('another spy master reveals a DC here', format('select reveal_dc(%L)', :'g'));
select pg_temp.act(:'b'); update characters set campaign_id=null where id=:'wid'; select pg_temp.act(:'a'); select pg_temp.ok('an agent who leaves is out of the fight', (select count(*)=0 from combatants where name='Wren') and (select count(*)=0 from calls where character_id=:'wid')); select pg_temp.ok('their rolls stay in the log', (select count(*)>3 from rolls where who='Wren'));
select end_combat(:'cid'); select pg_temp.ok('ending the fight clears the enemies', (select count(*)=0 from foes) and (select count(*)=0 from combatants));
select pg_temp.act(:'c'); select pg_temp.denied('no more than 40 rolls in 10 seconds', format('do $q$ begin for i in 1..45 loop perform public.roll(%L, $j${"kind":"dice","label":"x","dice":[[1,6]]}$j$); end loop; end $q$', :'cid'));
select pg_temp.act(:'a'); delete from campaigns where id=:'cid'; reset role; select pg_temp.ok('deleting the campaign deletes its table', (select count(*)=0 from rolls where campaign_id=:'cid') and (select count(*)=0 from foes) and (select count(*)=0 from live_pulse where campaign_id=:'cid'));
select pg_temp.ok('dice are fair', (select min(d)=1 and max(d)=20 and count(distinct d)=20 and abs(avg(d)-10.5)<0.2 from (select private.die(20) d from generate_series(1,20000)) q));
set role anon; select pg_temp.denied('visitor reads the log', 'select * from rolls'); select pg_temp.denied('visitor rolls', format('select roll(%L,$q${}$q$)', :'cid')); select pg_temp.denied('visitor asks for the table', format('select table_state(%L)', :'cid'));
reset role; select pg_temp.ok('done', true);
