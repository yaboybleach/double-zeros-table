-- Half, three-quarter and full cover by height, and kinds of light: circles, rectangles and cones, each at its own height. Light goes over anything that isn't taller than the light.
-- The same rules as site/vision.js, worked out the same way in the same order.
alter type private.geo
  add attribute bk int[], add attribute ba float8[], add attribute bb float8[], add attribute bc float8[], add attribute bd float8[], add attribute bh float8[], -- what stops light: floor, line, and the height its top reaches
  add attribute ls int[], add attribute lz float8[], add attribute lu float8[], add attribute lv float8[], add attribute lc float8[], add attribute le float8[]; -- shape, height, aim, and the bright and dim cones
create function private.map_tall(q jsonb) returns float8
language sql immutable set search_path = '' as $$ select case q ->> 't' when 'box' then coalesce((q ->> 'h')::float8, 2) when 'mid' then coalesce((q ->> 'h')::float8, 1.5) when 'low' then coalesce((q ->> 'h')::float8, 1) else 0 end; $$;
create or replace function private.map_geo(m public.maps) returns private.geo
language plpgsql stable set search_path = '' as $$
declare g private.geo;
begin
  g.w := m.w; g.h := m.h;
  select array_agg(coalesce((f ->> 'amb')::int, 2) order by n), array_agg(coalesce(f ->> 'open', '') order by n), array_agg(',' || coalesce((select string_agg((s ->> 0) || '.' || (s ->> 1), ',') from jsonb_array_elements(f -> 'stairs') s), '') || ',' order by n)
    into g.amb, g.opens, g.stairs from jsonb_array_elements(m.floors) with ordinality e(f, n);
  with w as (select n::int - 1 as k, q ->> 't' as t, coalesce(m.doors ->> (q ->> 'id'), '') = 'true' as o, (q #>> '{p,0}')::float8 as a, (q #>> '{p,1}')::float8 as b, (q #>> '{p,2}')::float8 as c, (q #>> '{p,3}')::float8 as d
      from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(f -> 'walls') = 'array' then f -> 'walls' else '[]' end) q),
    s as (select k, a, b, c, d from w where t = 'wall' or t = 'door' and not o union all select k, a, b, c, d from w where t = 'box' union all select k, a, d, c, b from w where t = 'box')
  select array_agg(k), array_agg(a), array_agg(b), array_agg(c), array_agg(d) into g.sk, g.sa, g.sb, g.sc, g.sd from s;
  with w as (select n::int - 1 as k, q ->> 't' as t, coalesce(m.doors ->> (q ->> 'id'), '') = 'true' as o, (q #>> '{p,0}')::float8 as a, (q #>> '{p,1}')::float8 as b, (q #>> '{p,2}')::float8 as c, (q #>> '{p,3}')::float8 as d
      from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(f -> 'walls') = 'array' then f -> 'walls' else '[]' end) q),
    s as (select k, a, b, c, d from w where t in ('wall', 'window') or t = 'door' and not o union all select k, a, b, c, b from w where t in ('mid', 'box') union all select k, c, b, c, d from w where t in ('mid', 'box') union all select k, c, d, a, d from w where t in ('mid', 'box') union all select k, a, d, a, b from w where t in ('mid', 'box'))
  select array_agg(k), array_agg(a), array_agg(b), array_agg(c), array_agg(d) into g.tk, g.ta, g.tb, g.tc, g.td from s;
  with w as (select n::int - 1 as k, q ->> 't' as t, private.map_tall(q) as h, coalesce(m.doors ->> (q ->> 'id'), '') = 'true' as o, (q #>> '{p,0}')::float8 as a, (q #>> '{p,1}')::float8 as b, (q #>> '{p,2}')::float8 as c, (q #>> '{p,3}')::float8 as d
      from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(f -> 'walls') = 'array' then f -> 'walls' else '[]' end) q),
    s as (select k, a, b, c, d, 1e6::float8 as h from w where t = 'wall' or t = 'door' and not o
      union all select k, a, b, c, d, case when h >= 3 then 1e6 else k * 3 + h end from w where h > 0 union all select k, a, d, c, b, case when h >= 3 then 1e6 else k * 3 + h end from w where h > 0)
  select array_agg(k), array_agg(a), array_agg(b), array_agg(c), array_agg(d), array_agg(h) into g.bk, g.ba, g.bb, g.bc, g.bd, g.bh from s;
  with l as (select (q ->> 'x')::int as x, (q ->> 'y')::int as y, n::int - 1 as f, (q ->> 'r')::float8 as r, (q ->> 'd')::float8 as d, q ->> 'k' as k, coalesce((q ->> 'a')::float8, 0) as a, coalesce((q ->> 'w')::float8, 0) as w,
        least(3, coalesce((q ->> 'z')::float8, 1.5) + case when q ->> 'k' is null then 0 else coalesce((select max(least(3, private.map_tall(b))) from jsonb_array_elements(case when jsonb_typeof(e.f -> 'walls') = 'array' then e.f -> 'walls' else '[]' end) b where private.map_tall(b) > 0
          and (q ->> 'x')::float8 + 0.5 between least((b #>> '{p,0}')::float8, (b #>> '{p,2}')::float8) and greatest((b #>> '{p,0}')::float8, (b #>> '{p,2}')::float8)
          and (q ->> 'y')::float8 + 0.5 between least((b #>> '{p,1}')::float8, (b #>> '{p,3}')::float8) and greatest((b #>> '{p,1}')::float8, (b #>> '{p,3}')::float8)), 0) end) as z
      from jsonb_array_elements(m.floors) with ordinality e(f, n), jsonb_array_elements(case when jsonb_typeof(e.f -> 'lights') = 'array' then e.f -> 'lights' else '[]' end) q
    union all select t.x, t.y, t.f, t.light, t.light * 2, null, 0, 0, 1.5 from public.tokens t where t.map_id = m.id and t.lit and t.light > 0 and not t.hidden),
    s as (select *, case when k = 'ceiling' then 1 when k in ('flood', 'flash', 'spot') then 2 else 0 end as s from l)
  select array_agg(x), array_agg(y), array_agg(f), array_agg(r), array_agg(d), array_agg(s), array_agg(f * 3 + z),
      array_agg(case s when 1 then (a::numeric % 180 = 0)::int when 2 then round(cosd(a)::numeric, 6)::float8 else 0 end), array_agg(case s when 1 then (a::numeric % 180 <> 0)::int when 2 then round(sind(a)::numeric, 6)::float8 else 0 end),
      array_agg(case s when 2 then round(cosd(w / 2)::numeric, 6)::float8 else 0 end), array_agg(case s when 2 then round(cosd(case when k = 'spot' then least(180, w * 3) else w end / 2)::numeric, 6)::float8 else 0 end)
    into g.lx, g.ly, g.lf, g.lr, g.ld, g.ls, g.lz, g.lu, g.lv, g.lc, g.le from s;
  return g;
end $$;
-- How bright light i would make a square with nothing in the way.
create function private.map_reach(g private.geo, i int, x int, y int) returns int
language plpgsql immutable set search_path = '' as $$
declare p float8 := x - g.lx[i]; q float8 := y - g.ly[i]; r float8 := g.lr[i]; d float8 := g.ld[i]; u float8 := g.lu[i]; v float8 := g.lv[i]; n float8; a float8; b float8; t float8; off float8; thin boolean;
begin
  if g.ls[i] = 1 then
    a := greatest(0, -p, p - u); b := greatest(0, -q, q - v); if u = 0 then t := a; a := b; b := t; end if;
    return case when a <= r and 2 * b <= r then 2 when a <= d and 2 * b <= d then 1 else 0 end;
  end if;
  n := p * p + q * q; if n > d * d then return 0; end if;
  if g.ls[i] = 0 or n = 0 then return case when n <= r * r then 2 else 1 end; end if;
  t := p * u + q * v; if t <= 0 then return 0; end if; off := abs(p * v - q * u); thin := off <= 0.5;
  if n <= r * r and (thin or t * t >= g.lc[i] * g.lc[i] * n * 0.9999::float8) then return 2; end if;
  return case when thin or t * t >= g.le[i] * g.le[i] * n * 0.9999::float8 then 1 else 0 end;
end $$;
create function private.map_shade(g private.geo, k int, z float8, ax float8, ay float8, bx float8, by float8) returns boolean
language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(g.bk, g.ba, g.bb, g.bc, g.bd, g.bh) w (k, a, b, c, d, h) where w.k = $2 and w.h > z
    and (((bx - ax) * (w.b - ay) - (by - ay) * (w.a - ax)) > 0) <> (((bx - ax) * (w.d - ay) - (by - ay) * (w.c - ax)) > 0)
    and (((w.c - w.a) * (ay - w.b) - (w.d - w.b) * (ax - w.a)) > 0) <> (((w.c - w.a) * (by - w.b) - (w.d - w.b) * (bx - w.a)) > 0));
$$;
create function private.map_beam(g private.geo, za float8, ax float8, ay float8, af int, bx float8, by float8, bf int) returns boolean
language plpgsql immutable set search_path = '' as $$
declare dz float8 := bf * 3 + 1 - za; up int := sign(bf - af); k int := af; slab int; t float8; px float8 := ax; py float8 := ay; qx float8; qy float8;
begin
  while k <> bf loop
    slab := case when up > 0 then k + 1 else k end; t := (slab * 3 - za) / dz; qx := ax + (bx - ax) * t; qy := ay + (by - ay) * t;
    if not private.map_open(g, slab, floor(qx)::int, floor(qy)::int) or private.map_shade(g, k, za, px, py, qx, qy) then return false; end if;
    px := qx; py := qy; k := k + up;
  end loop;
  return not private.map_shade(g, bf, za, px, py, bx, by);
end $$;
create function private.map_shines(g private.geo, i int, x int, y int, f int) returns boolean
language plpgsql immutable set search_path = '' as $$
declare a int; b int; u float8; v float8;
begin
  for a, b in select g.lx[i], g.ly[i] union all select g.lx[i] + g.lu[i]::int, g.ly[i] + g.lv[i]::int where g.ls[i] = 1 loop -- a ceiling light shines from both its squares
    if a = x and b = y and g.lf[i] = f then return true; end if;
    for u, v in values (0::float8, 0::float8), (0.35, 0), (-0.35, 0), (0, 0.35), (0, -0.35) loop
      if private.map_beam(g, g.lz[i], a + 0.507::float8, b + 0.511::float8, g.lf[i], x + 0.507::float8 + u, y + 0.511::float8 + v, f) then return true; end if;
    end loop;
  end loop;
  return false;
end $$;
create or replace function private.map_light(g private.geo, x int, y int, f int) returns int
language plpgsql immutable set search_path = '' as $$
declare n int := g.amb[f + 1]; v int;
begin
  if n >= 2 then return 2; end if;
  for i in 1 .. coalesce(array_length(g.lx, 1), 0) loop
    v := private.map_reach(g, i, x, y);
    if v > n and private.map_shines(g, i, x, y, f) then n := v; exit when n = 2; end if;
  end loop;
  return n;
end $$;
revoke execute on function private.map_tall(jsonb), private.map_reach(private.geo, int, int, int), private.map_shade(private.geo, int, float8, float8, float8, float8, float8), private.map_beam(private.geo, float8, float8, float8, int, float8, float8, int), private.map_shines(private.geo, int, int, int, int) from public, anon, authenticated;
