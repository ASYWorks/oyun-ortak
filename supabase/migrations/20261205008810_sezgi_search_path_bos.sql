-- GUV-5 (genel güvenlik denetimi 5 Aralık): sezgi'nin SECURITY DEFINER işlevlerinde search_path = '' (ortak kural,
-- ENTEGRASYON §RLS). Gövdeler son tanımlarla aynı; yalnız adlar tam nitelikli. İmza, varsayılanlar ve yetkiler değişmez
-- (create or replace yetkiyi korur). Bugün sömürü yolu yoktu (istemcinin sezgi'de CREATE yetkisi yok); kural tutarlılığı.

create or replace function sezgi.refresh_boards() returns void
language plpgsql security definer set search_path = '' as $$
begin
  refresh materialized view concurrently sezgi.board_week;
  refresh materialized view concurrently sezgi.board_all_time;
end $$;

create or replace function sezgi.is_league_member(p_league uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from sezgi.league_members where league_id = p_league and user_id = auth.uid())
$$;

create or replace function sezgi.league_add_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from sezgi.profiles where id = new.owner_id for no key update;
  if (select count(*) from sezgi.league_members where user_id = new.owner_id) >= 10 then
    raise exception 'league_limit';
  end if;
  insert into sezgi.league_members (league_id, user_id, role) values (new.id, new.owner_id, 'owner');
  return new;
end $$;

create or replace function sezgi.league_by_code(p_code text)
returns table (id uuid, name text, description text, members int)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not sezgi.hit_rate_limit(auth.uid(), 'league_code', 20) then raise exception 'rate_limited'; end if;
  return query
    select l.id, l.name, l.description, (select count(*)::int from sezgi.league_members m where m.league_id = l.id)
    from sezgi.leagues l where l.invite_code = upper(btrim(p_code));
end $$;

create or replace function sezgi.join_league(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  l uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not sezgi.hit_rate_limit(auth.uid(), 'league_code', 20) then raise exception 'rate_limited'; end if;
  select id into l from sezgi.leagues where invite_code = upper(btrim(p_code)) for update;
  if l is null then return null; end if;
  if exists (select from sezgi.league_members where league_id = l and user_id = auth.uid()) then return l; end if;
  if sezgi.bolum_kapali('lig') then raise exception 'kapali'; end if;
  perform 1 from sezgi.profiles where id = auth.uid() for no key update;
  if (select count(*) from sezgi.league_members where user_id = auth.uid()) >= 10 then raise exception 'league_limit'; end if;
  if (select count(*) from sezgi.league_members where league_id = l) >= 100 then raise exception 'league_full'; end if;
  insert into sezgi.league_members (league_id, user_id) values (l, auth.uid());
  return l;
end $$;

create or replace function sezgi.leave_league(p_league uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform 1 from sezgi.leagues where id = p_league for update;
  if exists (select from sezgi.leagues where id = p_league and owner_id = auth.uid()) then
    raise exception 'owner_cannot_leave';
  end if;
  delete from sezgi.league_members where league_id = p_league and user_id = auth.uid();
end $$;

create or replace function sezgi.remove_league_member(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform 1 from sezgi.leagues where id = p_league and owner_id = auth.uid() for update;
  if not found then raise exception 'not_owner'; end if;
  if p_user = auth.uid() then raise exception 'owner_cannot_leave'; end if;
  delete from sezgi.league_members where league_id = p_league and user_id = p_user;
  if not found then raise exception 'not_member'; end if;
end $$;

create or replace function sezgi.rotate_league_code(p_league uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update sezgi.leagues set invite_code = sezgi.new_invite_code()
  where id = p_league and owner_id = auth.uid() returning invite_code into code;
  if not found then raise exception 'not_owner'; end if;
  return code;
end $$;

create or replace function sezgi.transfer_league(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform 1 from sezgi.leagues where id = p_league and owner_id = auth.uid() for update;
  if not found then raise exception 'not_owner'; end if;
  if p_user = auth.uid() then return; end if;
  update sezgi.league_members set role = 'owner' where league_id = p_league and user_id = p_user;
  if not found then raise exception 'not_member'; end if;
  update sezgi.league_members set role = 'member' where league_id = p_league and user_id = auth.uid();
  update sezgi.leagues set owner_id = p_user where id = p_league;
end $$;

create or replace function sezgi.my_daily_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  with g as (
    select game, day, score, rank, case when sezgi.yeni_puan(day) then puan end as puan
    from sezgi.board_game_day where user_id = auth.uid()
  ), d as (
    select day, total, rank, case when sezgi.yeni_puan(day) then puan end as puan from sezgi.board_day where user_id = auth.uid()
  ), runs as (
    -- Ardışık günlerde gün − sıra sabittir: her grup bir seri.
    select count(*)::int as len, max(day) as last_day
    from (select day, day - (row_number() over (order by day))::int as grp from d) s
    group by grp
  )
  select jsonb_build_object(
    -- Şimdiki seri bugün ya da dünle biter: bugün henüz oynamayanın serisi gece yarısı kopmaz.
    'streak', coalesce((select max(len) from runs where last_day >= sezgi.istanbul_today() - 1), 0),
    'best_streak', coalesce((select max(len) from runs), 0),
    'days', (select count(*)::int from d),
    'avg_total', (select round(avg(total))::int from d),
    'avg_puan', (select avg(puan) from d where puan is not null),
    'best_day_rank', (select min(rank)::int from d),
    'games', coalesce((
      select jsonb_object_agg(game, jsonb_build_object(
        'days', n, 'avg', avg_score, 'best_rank', best_rank, 'avg_puan', avg_puan))
      from (select game, count(*)::int as n, round(avg(score))::int as avg_score, min(rank)::int as best_rank,
                   avg(puan) as avg_puan
            from g group by game) x), '{}'::jsonb),
    -- Son 14 gün, eskiden bugüne; oynanmayan gün null.
    'recent', (
      select jsonb_agg(d.total order by s.day)
      from generate_series(sezgi.istanbul_today() - 13, sezgi.istanbul_today(), interval '1 day') as s(day)
      left join d on d.day = s.day::date),
    'recent_puan', (
      select jsonb_agg(d.puan order by s.day)
      from generate_series(sezgi.istanbul_today() - 13, sezgi.istanbul_today(), interval '1 day') as s(day)
      left join d on d.day = s.day::date)
  )
$$;

create or replace function sezgi.nabiz(p_attempt bigint, p_durdur boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); r record;
begin
  if u is null then raise exception 'giris_gerekli'; end if;
  if not ortak.hiz_siniri('sezgi-nabiz:' || u, 30, 60) then raise exception 'cok_istek' using errcode = '54000'; end if;
  update sezgi.attempts a set
    aktif_ms = case when a.son_nabiz is null or a.durdu or now() - a.son_nabiz > interval '90 seconds' then a.aktif_ms
                    else a.aktif_ms + greatest(0, (extract(epoch from now() - a.son_nabiz) * 1000)::int) end,
    durak_ms = case when a.son_nabiz is not null and (a.durdu or now() - a.son_nabiz > interval '90 seconds')
                    then a.durak_ms + least(greatest(0, (extract(epoch from now() - a.son_nabiz) * 1000)::bigint), 86400000)::int
                    else a.durak_ms end,
    son_nabiz = now(),
    durdu = coalesce(p_durdur, false)
  from sezgi.daily_puzzles p
  where a.id = p_attempt and a.user_id = u and p.id = a.puzzle_id and a.status = 'started' and now() < sezgi.attempt_deadline(p.day)
  returning a.aktif_ms, a.durak_ms, a.durdu into r;
  if not found then return jsonb_build_object('error', 'attempt_closed'); end if;
  return jsonb_build_object('aktif_ms', r.aktif_ms, 'durak_ms', r.durak_ms, 'durdu', r.durdu);
end $$;

create or replace function sezgi.transfer_league_uye(p_league uuid, p_uye uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select user_id into u from sezgi.league_members where league_id = p_league and uye = p_uye;
  if u is null then raise exception 'not_member'; end if;
  perform sezgi.transfer_league(p_league, u);
end $$;

create or replace function sezgi.remove_league_uye(p_league uuid, p_uye uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select user_id into u from sezgi.league_members where league_id = p_league and uye = p_uye;
  if u is null then raise exception 'not_member'; end if;
  perform sezgi.remove_league_member(p_league, u);
end $$;
