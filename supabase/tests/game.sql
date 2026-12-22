-- The browser game's missions: who can join, listen, speak and save.
-- Load local_auth_stub.sql and this stub of Realtime first, then the migrations, then the rest of this file:
--   psql -v stub=1 -f game.sql   makes the stub;   psql -f game.sql   runs the checks.
\set ON_ERROR_STOP on
\if :{?stub}
create schema realtime; create table realtime.messages (id bigserial primary key, topic text, extension text, payload jsonb); alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
grant usage on schema realtime to anon, authenticated; grant select, insert on realtime.messages to anon, authenticated; grant usage on all sequences in schema realtime to anon, authenticated; grant execute on function realtime.topic() to anon, authenticated;
\quit
\endif
begin;
create function pg_temp.fails(q text, why text) returns void language plpgsql as $$ begin begin execute q; exception when others then if sqlerrm not like '%' || why || '%' then raise exception 'wrong error for %: %', q, sqlerrm; end if; return; end; raise exception 'should have failed: %', q; end $$;
create function pg_temp.is(what text, a anyelement, b anyelement) returns void language plpgsql as $$ begin if a is distinct from b then raise exception '%: got %, wanted %', what, a, b; end if; raise notice 'ok %', what; end $$;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || i)::uuid, jsonb_build_object('full_name', 'P' || i) from generate_series(1, 9) i;
insert into public.profiles (id, name) select id, 'P' from auth.users on conflict do nothing;
create temp table t (id uuid, code text); grant all on t to authenticated;
set local role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
insert into t select * from public.start_game();
select pg_temp.is('host is in it', (select count(*) from public.game_missions), 1::bigint);
select set_config('realtime.topic', 'game:' || (select id from t), true); insert into realtime.messages (topic, extension) values (realtime.topic(), 'broadcast');
select pg_temp.is('host hears the channel', (select count(*) from realtime.messages), 1::bigint);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select pg_temp.is('outsiders see no mission', (select count(*) from public.game_missions), 0::bigint);
select pg_temp.is('outsiders hear nothing', (select count(*) from realtime.messages), 0::bigint);
select pg_temp.fails($$insert into realtime.messages (topic, extension) values (realtime.topic(), 'broadcast')$$, 'row-level security');
select pg_temp.fails(format('select public.save_game(%L, 9, %L)', (select id from t), '{}'), 'not in this mission');
select pg_temp.fails($$select public.join_game('nope')$$, 'No mission'); select pg_temp.fails($$insert into public.game_players values ((select id from t), auth.uid())$$, 'permission denied');
select pg_temp.is('joining by code, any case', (select id from public.join_game(' ' || lower((select code from t)))), (select id from t));
select pg_temp.is('and now they hear it', (select count(*) from realtime.messages), 1::bigint); insert into realtime.messages (topic, extension) values (realtime.topic(), 'broadcast');
select pg_temp.fails($$insert into realtime.messages (topic, extension) values (realtime.topic(), 'postgres_changes')$$, 'row-level security');
select pg_temp.is('a new host saves', public.save_game((select id from t), 2, '{"a":1}'), true); select pg_temp.is('an old host can’t', public.save_game((select id from t), 1, '{"a":0}'), false);
select pg_temp.is('save is kept', (select state ->> 'a' from public.game_missions), '1'); select pg_temp.fails($$update public.game_missions set code = 'X'$$, 'permission denied');
select pg_temp.fails(format('select public.save_game(%L, 3, jsonb_build_object(%L, repeat(%L, 200001)))', (select id from t), 'a', 'x'), 'check constraint');
do $$ begin for i in 3..8 loop perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || i, true); perform public.join_game((select code from t)); end loop; end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', true); select pg_temp.fails(format('select public.join_game(%L)', (select code from t)), 'full');
do $$ begin for i in 1..8 loop perform public.start_game(); end loop; end $$; select pg_temp.is('no more than five missions each', (select count(*) from public.game_missions), 5::bigint);
reset role; set local role anon; select pg_temp.fails('select public.start_game()', 'permission denied'); select pg_temp.fails('select 1 from public.game_missions', 'permission denied');
reset role; rollback;
