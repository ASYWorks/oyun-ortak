-- LIG-OK (oyun-qa 0.30.8 ÖV-1): 8830'un sonuçsuz kapattığı eski lig grubu (kapandi, sonuc null) hiçbir okuma ucunda
-- "katılım" ya da "geçmiş hafta" olarak görünmez. lig_durumu(p) 8830'da düzeltildi; burada öbür dört uç. Gövdeler son
-- tanımlarla aynı (liglerim 8680, lig_gecmisi 1900, profil 6100, lig_durumu(p, alt) 8730), yalnız kapandi/sonuc koşulları.

create or replace function ortak.liglerim(p_oyun text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with a as (select ayarlar -> 'lig' as l from ortak.oyunlar where id = p_oyun),
  b as (
    select '' as birim, l.grup_id, gr.kademe
      from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
      where l.oyun_id = p_oyun and l.hafta = ortak.iso_hafta(ortak.bugun()) and l.kullanici_id = ortak.kim() and not gr.kapandi
    union all
    select l.birim, l.grup_id, gr.kademe
      from ortak.alt_lig_uyeleri l join ortak.alt_lig_gruplari gr on gr.id = l.grup_id
      where l.oyun_id = p_oyun and l.hafta = ortak.iso_hafta(ortak.bugun()) and l.kullanici_id = ortak.kim()
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'alt', case when b.birim = '' then 'gunluk' else b.birim end, 'kademe', b.kademe,
           'kademe_adi', a.l -> 'kademeler' ->> b.kademe::int, 'sira', x.sira, 'boyut', x.boyut, 'puan', x.puan)
         order by b.birim), '[]'::jsonb)
  from b cross join a cross join lateral (
    select r.sira, r.boyut, r.puan from (
      select t.kullanici_id, t.puan,
             rank() over (order by t.puan desc,
               case when coalesce(a.l ->> 'esitlik', 'ortak') = 'ikincil' then t.ikincil end asc nulls last)::int as sira,
             count(*) over ()::int as boyut
      from (select kullanici_id, puan, ikincil from ortak.lig_uyeleri where b.birim = '' and grup_id = b.grup_id
            union all
            select kullanici_id, puan, ikincil from ortak.alt_lig_uyeleri where b.birim <> '' and grup_id = b.grup_id) t) r
    where r.kullanici_id = ortak.kim()) x
$$;

create or replace function ortak.lig_gecmisi(p_oyun text, p_hafta_sayisi integer default 8) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.hafta desc), '[]'::jsonb)
  from (
    select l.hafta, jsonb_build_object(
      'hafta', l.hafta, 'kademe', gr.kademe,
      'kademe_adi', (select o.ayarlar -> 'lig' -> 'kademeler' ->> gr.kademe from ortak.oyunlar o where o.id = p_oyun),
      'sira', l.sira, 'sonuc', l.sonuc, 'puan', l.puan,
      'kisi', (select count(*) from ortak.lig_uyeleri u where u.grup_id = l.grup_id)) as j
    from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.kullanici_id = ortak.kim() and gr.kapandi and l.sonuc is not null
    order by l.hafta desc
    limit least(greatest(coalesce(p_hafta_sayisi, 8), 1), 26)
  ) x
$$;

create or replace function ortak.profil(p_oyun text, p_profil uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  anahtar text := 'profil:' || coalesce(auth.uid()::text, h ->> 'cf-connecting-ip', 'anon');
  o ortak.oyuncular;
  a jsonb;
  v_hafta date := ortak.iso_hafta(ortak.bugun());
  lig jsonb; gunluk jsonb; etk jsonb; odl jsonb;
begin
  if not ortak.hiz_siniri(anahtar, 30, 60) then raise exception 'cok_istek' using errcode = '54000'; end if;
  select * into o from ortak.oyuncular where oyun_id = p_oyun and profil_id = p_profil;
  if not found then return null; end if;
  if exists (select 1 from auth.users where id = o.kullanici_id and is_anonymous) then return null; end if;
  if o.profil_gizli and o.kullanici_id is distinct from auth.uid() then
    return jsonb_build_object('ad', o.ad, 'gizli', true);
  end if;
  select ayarlar -> 'lig' into a from ortak.oyunlar where id = p_oyun;

  select jsonb_build_object('sira', x.sira, 'kisi', x.kisi) into lig from (
    select l.kullanici_id, rank() over (order by l.puan desc,
             case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end asc nulls last) as sira,
           count(*) over () as kisi
    from ortak.lig_uyeleri l
    where l.grup_id = (select u.grup_id from ortak.lig_uyeleri u join ortak.lig_gruplari gg on gg.id = u.grup_id
                       where u.oyun_id = p_oyun and u.hafta = v_hafta and u.kullanici_id = o.kullanici_id and not gg.kapandi)) x
  where x.kullanici_id = o.kullanici_id;

  with g as (select donem::date as gun, lig_puani, ayrinti as y from ortak.skorlar
             where oyun_id = p_oyun and kullanici_id = o.kullanici_id and tur = 'gunluk'),
  ada as (select gun, gun - (row_number() over (order by gun))::int as k from g),
  v4 as (select (y ->> 'sure')::numeric as sure, (y ->> 'hamle')::numeric as hamle,
                (y ->> 'hedef_sure')::numeric as hs, (y ->> 'hedef_hamle')::numeric as hh
         from g where coalesce((y ->> 'puan_surumu')::int, 0) >= 4)
  select jsonb_build_object(
    'cozulen', (select count(*) from g),
    'en_uzun_seri', coalesce((select max(n) from (select count(*) as n from ada group by k) s), 0),
    'simdiki_seri', coalesce((select count(*) from ada where k = (select k from ada order by gun desc limit 1)
                                and exists (select 1 from g where g.gun >= ortak.bugun() - 1)), 0),
    'hedef_sure', (select count(*) from v4 where sure <= hs),
    'hedef_hamle', (select count(*) from v4 where hamle <= hh),
    'ortalama_puan', (select round(avg(lig_puani)) from g where lig_puani is not null),
    'yuz_ustu', (select count(*) from g where lig_puani >= 100))
  into gunluk;

  with e as (select distinct donem from ortak.skorlar
             where oyun_id = p_oyun and kullanici_id = o.kullanici_id and tur = 'etkinlik')
  select jsonb_build_object(
    'katildi', (select count(*) from e),
    'en_iyi_sira', (select min(s.sira) from e, lateral ortak.oyuncu_sirasi(p_oyun, 'etkinlik', e.donem, o.kullanici_id) s),
    'sampiyon', (select count(*) from ortak.oduller where oyun_id = p_oyun and kullanici_id = o.kullanici_id
                 and odul like 'sira:%' and kaynak like 'etkinlik:%'))
  into etk;

  select coalesce(jsonb_agg(jsonb_build_object('odul', odul, 'kazanildi', kazanildi) order by kazanildi), '[]'::jsonb)
  into odl from ortak.oduller
  where oyun_id = p_oyun and kullanici_id = o.kullanici_id and (odul like 'sira:%' or (odul like 'rozet-%' and o.kullanici_id = auth.uid()));

  return jsonb_build_object(
    'ad', o.ad, 'gizli', false, 'ben', coalesce(o.kullanici_id = auth.uid(), false),
    'kademe', o.kademe, 'kademe_adi', a -> 'kademeler' ->> o.kademe,
    'lig', lig, 'katilim', to_char(o.olusturma at time zone 'Europe/Istanbul', 'YYYY-MM'),
    'desen', o.desen, 'gunluk', gunluk, 'etkinlik', etk, 'oduller', odl);
end $$;

create or replace function ortak.lig_durumu(p_oyun text, p_alt text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := ortak.kim();
  v_hafta date := ortak.iso_hafta(ortak.bugun());
  a jsonb;
  altlig boolean;
  n int;
  g bigint;
  v_kademe int;
  v_n int;
  r jsonb;
  onceki jsonb;
  uyeler jsonb;
begin
  if p_alt is null then return ortak.lig_durumu(p_oyun); end if;
  if p_alt !~ '^[a-z0-9_-]{1,32}(:[a-z0-9_]{1,16})?$' then raise exception 'alt_gecersiz'; end if;
  select ayarlar -> 'lig', coalesce((ayarlar -> 'bayraklar' ->> 'altlig')::boolean, false) into a, altlig
    from ortak.oyunlar where id = p_oyun;
  if a is null then raise exception 'lig_yok'; end if;
  if p_alt = 'gunluk' then return ortak.lig_durumu(p_oyun) || jsonb_build_object('alt', p_alt); end if;
  -- ORT-GUNPAKETI: günlük paketli oyunda 'kesif' ve 'yaris' oyun başına birimin kendi ligidir.
  if ortak.paket_birimi_mi(p_oyun, p_alt) then altlig := true; end if;

  if not altlig then
    r := ortak.lig_durumu(p_oyun);
    n := coalesce((a ->> 'en_iyi_gun')::int, 5);
    select l.grup_id into g from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
      where l.oyun_id = p_oyun and l.hafta = v_hafta and l.kullanici_id = u and not gr.kapandi;
    if g is not null then
      select jsonb_agg(jsonb_build_object('sira', x.sira, 'ad', x.ad, 'puan', x.puan, 'ikincil', x.ikincil, 'profil', x.profil, 'ben', x.ben) order by x.sira, x.ad)
      into uyeler from (
        select rank() over (order by t.puan desc,
                 case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then t.ikincil end asc nulls last) as sira,
               oy.ad, oy.profil_id as profil, t.puan, t.ikincil, t.kullanici_id = u as ben
        from (
          select l.kullanici_id, coalesce(sum(z.lig_puani), 0) as puan, coalesce(sum(z.ikincil), 0) as ikincil
          from ortak.lig_uyeleri l
          left join lateral (
            select s.lig_puani, coalesce(s.ikincil, 0) as ikincil from ortak.skorlar s
            where s.oyun_id = p_oyun and s.kullanici_id = l.kullanici_id and s.tur = 'alt'
              and case when position(':' in p_alt) > 0 then ortak.donem_birimi(s.donem) = p_alt
                       else split_part(s.donem, ':', 2) = p_alt and split_part(s.donem, ':', 3) in ('', 'kesif') end
              and left(s.donem, 10) between v_hafta::text and (v_hafta + 6)::text
              and s.lig_puani is not null and not ('nabiz_boslugu' = any (s.bayraklar))
            order by s.lig_puani desc, s.ikincil asc nulls last limit n) z on true
          where l.grup_id = g group by l.kullanici_id) t
        left join ortak.oyuncular oy on oy.oyun_id = p_oyun and oy.kullanici_id = t.kullanici_id) x;
    end if;
    return r || jsonb_build_object('alt', p_alt, 'uyeler', coalesce(uyeler, '[]'::jsonb));
  end if;

  -- Birimin kendi ligi.
  select jsonb_build_object('hafta', l.hafta, 'sira', l.sira, 'sonuc', l.sonuc, 'puan', l.puan) into onceki
    from ortak.alt_lig_uyeleri l join ortak.alt_lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.birim = p_alt and l.kullanici_id = u and gr.kapandi
    order by l.hafta desc limit 1;
  select l.grup_id, gr.kademe into g, v_kademe from ortak.alt_lig_uyeleri l join ortak.alt_lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.birim = p_alt and l.hafta = v_hafta and l.kullanici_id = u;
  if v_kademe is null then
    select kademe into v_kademe from ortak.alt_lig_kademeleri where oyun_id = p_oyun and birim = p_alt and kullanici_id = u;
  end if;
  v_kademe := coalesce(v_kademe, 0);
  if g is not null then
    select count(*) into v_n from ortak.alt_lig_uyeleri l where l.grup_id = g
      and exists (select 1 from ortak.skorlar s where s.oyun_id = p_oyun and s.kullanici_id = l.kullanici_id and s.tur = 'alt'
                    and s.donem >= v_hafta::text and left(s.donem, 10) <= (v_hafta + 6)::text
                    and ortak.birim_uyar(p_alt, s.donem));
    select jsonb_agg(jsonb_build_object('sira', x.sira, 'ad', x.ad, 'puan', x.puan, 'ikincil', x.ikincil, 'profil', x.profil, 'ben', x.ben) order by x.sira, x.ad)
    into uyeler from (
      select rank() over (order by l.puan desc,
               case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end asc nulls last) as sira,
             oy.ad, oy.profil_id as profil, l.puan, l.ikincil, l.kullanici_id = u as ben
      from ortak.alt_lig_uyeleri l
      left join ortak.oyuncular oy on oy.oyun_id = p_oyun and oy.kullanici_id = l.kullanici_id
      where l.grup_id = g) x;
  end if;
  return jsonb_build_object(
    'alt', p_alt,
    'hafta', v_hafta,
    'kademe', v_kademe,
    'kademe_adi', a -> 'kademeler' ->> v_kademe,
    'katildi', g is not null,
    'uyeler', coalesce(uyeler, '[]'::jsonb),
    'onceki', onceki,
    'esik', case when g is null then null else jsonb_build_object(
      'yukselme', case when v_kademe < jsonb_array_length(a -> 'kademeler') - 1
                         and floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2)) > 0
                       then floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2))::int
                     when v_kademe < jsonb_array_length(a -> 'kademeler') - 1 and v_n >= 2 then 1 end,
      'dusme', case when v_kademe > 0 and floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) > 0
                    then (v_n - floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) + 1)::int end) end);
end $$;
