-- Göç 8730: ORT-GUNPAKETI (kurucu 30 Kasım, ADIL_PUAN §0.3): alt oyunlu oyunda günde 3 alt oyunluk ortak paket,
-- oyun başına iki lig birimi 'kesif' ve 'yaris' (bütün alt oyunlar). 8680 alt birim altyapısı yeniden kullanılır.
-- Açılış: ayarlar.gunluk_paket = {"baslangic": "YYYY-MM-DD", "boyut": 3} (ayarlar.lig de gerekli). bayraklar.altlig KULLANILMAZ.
-- Ayar yokken hiçbir davranış değişmez; baslangic öncesi günlerin skorları paket birimine girmez.
--   kesif: günün puanı = o günün Keşif skorlarının (coalesce(lig_puani, puan)) toplamı, gün başına en çok 'boyut' bulmaca.
--   yaris: her bulmaca (gün + alt oyun) grup içinde ayrı sıralanır (sira_degeri büyük önde, ikincilli günde ikincil küçük
--          önde; çözemeyen 0; yüzdelik round(100·(n − sıra + 1)/n), n = o bulmacayı oynayan grup üyesi); günün puanı =
--          yüzdelikler toplamı / boyut (oynanmayan bulmaca 0). İki birimde de haftanın en iyi en_iyi_gun (5) günü toplanır.
-- Alt birim kapanışında 2+ kişilik grupta en az 1 kişi terfi eder (5 altı grupta floor(%20) = 0 idi; yalnız alt birimler).

-- Birim eşleşmesi: '<alt>[:<kip>]' birimi donem_birimi ile; paket birimi 'kesif'/'yaris' dönemin kipiyle (daily→kesif, race→yaris).
create function ortak.birim_uyar(p_birim text, p_donem text) returns boolean
language sql immutable set search_path = '' as $$
  select case when p_birim in ('kesif', 'yaris')
    then (case split_part(p_donem, ':', 3) when 'daily' then 'kesif' when 'race' then 'yaris'
          else split_part(p_donem, ':', 3) end) = p_birim
    else ortak.donem_birimi(p_donem) = p_birim end
$$;

create function ortak.paket_birimi_mi(p_oyun text, p_birim text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_birim in ('kesif', 'yaris') and exists (select 1 from ortak.oyunlar where id = p_oyun and ayarlar ? 'gunluk_paket')
$$;

-- 'alt' skorunun lig birimi. Paketli oyunda baslangic'tan itibaren kip (kesif/yaris); değilse 8680 kuralı (altlig bayrağı).
create or replace function ortak.alt_lig_birimi(p_oyun text, p_donem text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when o.ayarlar ? 'gunluk_paket' then
      case when left(p_donem, 10) >= coalesce(o.ayarlar -> 'gunluk_paket' ->> 'baslangic', '9999-12-31')
                and split_part(p_donem, ':', 3) in ('daily', 'race', 'kesif', 'yaris')
           then case split_part(p_donem, ':', 3) when 'daily' then 'kesif' when 'race' then 'yaris'
                else split_part(p_donem, ':', 3) end end
    when coalesce((o.ayarlar -> 'bayraklar' ->> 'altlig')::boolean, false)
         and (not (o.ayarlar ? 'alt_oyunlar') or (o.ayarlar -> 'alt_oyunlar') ? split_part(p_donem, ':', 2))
      then ortak.donem_birimi(p_donem) end
  from ortak.oyunlar o
  where o.id = p_oyun and o.ayarlar ? 'lig'
    and p_donem ~ '^\d{4}-\d{2}-\d{2}:[a-z0-9_-]{1,32}(:[a-z0-9_]{1,16})?$'
$$;

-- Yüzdelik birim mi: paket 'yaris' her zaman (lig_puani boş Yarış skoru da lige girsin diye), paket 'kesif' hiç;
-- değilse 8680 kuralı (':kesif' ile biten birim yüzdelik değil).
create or replace function ortak.yuzdelik_mi(p_oyun text, p_birim text, p_hafta date) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when ortak.paket_birimi_mi(p_oyun, p_birim) then p_birim = 'yaris' else coalesce((
    select coalesce(ayarlar -> 'lig' ->> 'puan', '') = 'sira_yuzdelik'
       and p_hafta >= coalesce((ayarlar -> 'lig' ->> 'puan_baslangic')::date, '-infinity'::date)
       and p_birim !~ ':kesif$'
    from ortak.oyunlar where id = p_oyun), false) end
$$;

-- Paket birimi lig puanı (grubun verilen üyeleri, verilen hafta).
create function ortak.paket_puani(p_oyun text, p_birim text, p_uyeler uuid[], p_hafta date)
returns table (kullanici_id uuid, puan numeric)
language sql stable security definer set search_path = '' as $$
  with ay as (
    select greatest(coalesce((ayarlar -> 'gunluk_paket' ->> 'boyut')::int, 3), 1) as boyut,
           coalesce((ayarlar -> 'lig' ->> 'en_iyi_gun')::int, 5) as eniyi,
           coalesce(ayarlar -> 'gunluk_paket' ->> 'baslangic', '9999-12-31') as bas
    from ortak.oyunlar where id = p_oyun
  ), s as (
    -- Aynı oyuncu, aynı gün, aynı alt oyun tek satır (daily/kesif takma adı dahil): en iyisi.
    select * from (
      select s.kullanici_id, left(s.donem, 10) as gun, split_part(s.donem, ':', 2) as alt,
             coalesce(s.lig_puani, s.puan) as deger, s.sira_degeri, s.ikincil,
             not ('cozulmedi' = any (s.bayraklar) or coalesce(s.lig_puani = 0, false)) as cozdu,
             ortak.ikincilli(p_oyun, s.tur, s.donem) as ik,
             row_number() over (partition by s.kullanici_id, left(s.donem, 10), split_part(s.donem, ':', 2)
               order by s.sira_degeri desc, s.ikincil asc nulls last) as tek
      from ortak.skorlar s, ay
      where s.oyun_id = p_oyun and s.kullanici_id = any (p_uyeler) and s.tur = 'alt'
        and s.donem >= greatest(p_hafta::text, ay.bas) and left(s.donem, 10) <= (p_hafta + 6)::text
        and ortak.birim_uyar(p_birim, s.donem)
        and not ('nabiz_boslugu' = any (s.bayraklar))) t
    where t.tek = 1
  ), b as (
    -- Bulmaca başı değer: kesif'te puan; yaris'te grup içi sıra yüzdeliği (bulmaca = gün + alt oyun).
    select s.kullanici_id, s.gun,
      case when p_birim = 'kesif' then s.deger
           when not s.cozdu then 0
           else round(100.0 * (count(*) over (partition by s.gun, s.alt)
                  - rank() over (partition by s.gun, s.alt, s.cozdu
                                 order by s.sira_degeri desc, case when s.ik then s.ikincil end asc nulls last) + 1)
                / count(*) over (partition by s.gun, s.alt)) end as deger
    from s
  ), g as (
    -- Gün puanı: gün başına en çok 'boyut' bulmaca; yaris'te toplam / boyut (oynanmayan 0).
    select b.kullanici_id, b.gun,
           case when p_birim = 'kesif' then sum(b.deger) else round(sum(b.deger) / max(ay.boyut)) end as gp
    from (select b.*, row_number() over (partition by b.kullanici_id, b.gun order by b.deger desc) as i from b) b, ay
    where b.i <= ay.boyut
    group by b.kullanici_id, b.gun
  ), k as (
    select g.kullanici_id, g.gp, row_number() over (partition by g.kullanici_id order by g.gp desc) as i from g
  )
  select u.id, coalesce((select sum(k.gp) from k, ay where k.kullanici_id = u.id and k.i <= ay.eniyi), 0)
  from unnest(p_uyeler) as u(id)
$$;

create or replace function ortak.alt_lig_ata(p_oyun text, p_birim text, p_kullanici uuid, p_hafta date) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  a jsonb;
  v_kademe smallint;
  v_etk smallint := 0;
  boy integer;
  g bigint;
begin
  select grup_id into g from ortak.alt_lig_uyeleri
    where oyun_id = p_oyun and birim = p_birim and hafta = p_hafta and kullanici_id = p_kullanici;
  if g is not null then return g; end if;
  select ayarlar -> 'lig' into a from ortak.oyunlar where id = p_oyun;
  if a is null then return null; end if;
  select kademe into v_kademe from ortak.alt_lig_kademeleri where oyun_id = p_oyun and birim = p_birim and kullanici_id = p_kullanici;
  v_kademe := coalesce(v_kademe, 0);
  -- Etkinlik: önceki 7 günde bu birimde skoru olan gün sayısı (0–2, 3–5, 6–7).
  if coalesce((a ->> 'etkinlik_esles')::boolean, true) then
    select case when n >= 6 then 2 when n >= 3 then 1 else 0 end into v_etk from (
      select count(distinct left(s.donem, 10)) n from ortak.skorlar s
      where s.oyun_id = p_oyun and s.kullanici_id = p_kullanici and s.tur = 'alt'
        and s.donem >= (p_hafta - 7)::text and left(s.donem, 10) <= (p_hafta - 1)::text
        and ortak.birim_uyar(p_birim, s.donem)) x;
  end if;
  boy := least(coalesce((a ->> 'grup_boyu')::int, 30), 30);
  perform pg_advisory_xact_lock(hashtextextended('alt|' || p_oyun || '|' || p_birim || '|' || p_hafta || '|' || v_kademe || '|' || v_etk, 0));
  select gr.id into g from ortak.alt_lig_gruplari gr
  where gr.oyun_id = p_oyun and gr.birim = p_birim and gr.hafta = p_hafta and gr.kademe = v_kademe
    and gr.etkinlik = v_etk and not gr.kapandi
  order by gr.id desc limit 1;
  if g is not null and (select count(*) from ortak.alt_lig_uyeleri u where u.grup_id = g) >= boy then g := null; end if;
  if g is null then
    insert into ortak.alt_lig_gruplari (oyun_id, birim, hafta, kademe, etkinlik)
    values (p_oyun, p_birim, p_hafta, v_kademe, v_etk) returning id into g;
  end if;
  insert into ortak.alt_lig_uyeleri (grup_id, oyun_id, birim, hafta, kullanici_id) values (g, p_oyun, p_birim, p_hafta, p_kullanici);
  return g;
end $$;

create or replace function ortak.alt_lig_puani_guncelle(p_oyun text, p_birim text, p_kullanici uuid, p_hafta date) returns void
language plpgsql security definer set search_path = '' as $$
declare n int; g bigint;
begin
  select l.grup_id into g from ortak.alt_lig_uyeleri l
    where l.oyun_id = p_oyun and l.birim = p_birim and l.hafta = p_hafta and l.kullanici_id = p_kullanici;
  if g is null then return; end if;
  -- ORT-GUNPAKETI: paket birimi (kesif/yaris) grubun hepsini paket puanıyla yeniden hesaplar.
  if ortak.paket_birimi_mi(p_oyun, p_birim) then
    if exists (select 1 from ortak.alt_lig_gruplari gr where gr.id = g and gr.kapandi) then return; end if;
    update ortak.alt_lig_uyeleri l set puan = y.puan, ikincil = 0
      from ortak.paket_puani(p_oyun, p_birim,
             (select array_agg(u.kullanici_id) from ortak.alt_lig_uyeleri u where u.grup_id = g), p_hafta) y
      where l.grup_id = g and l.kullanici_id = y.kullanici_id;
    return;
  end if;
  if ortak.yuzdelik_mi(p_oyun, p_birim, p_hafta) then
    perform ortak.lig_yuzdelik_grup(p_oyun, p_birim, g, p_hafta);
    return;
  end if;
  select coalesce((ayarlar -> 'lig' ->> 'en_iyi_gun')::int, 5) into n from ortak.oyunlar where id = p_oyun;
  update ortak.alt_lig_uyeleri u set (puan, ikincil) = (
    select coalesce(sum(x.lig_puani), 0), coalesce(sum(x.ikincil), 0) from (
     select d.lig_puani, d.ikincil from (
      select distinct on (left(s.donem, 10)) s.lig_puani, coalesce(s.ikincil, 0) as ikincil from ortak.skorlar s
      where s.oyun_id = p_oyun and s.kullanici_id = p_kullanici and s.tur = 'alt'
        and s.donem >= p_hafta::text and left(s.donem, 10) <= (p_hafta + 6)::text
        and ortak.donem_birimi(s.donem) = p_birim and s.lig_puani is not null
        and not ('nabiz_boslugu' = any (s.bayraklar))
      order by left(s.donem, 10), s.lig_puani desc, s.ikincil asc nulls last) d
     order by d.lig_puani desc, d.ikincil asc limit n) x)
  where u.grup_id = g and u.kullanici_id = p_kullanici
    and not exists (select 1 from ortak.alt_lig_gruplari gr where gr.id = g and gr.kapandi);
end $$;

create or replace function ortak.alt_lig_kapat() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  g ortak.alt_lig_gruplari;
  a jsonb;
  ust int;
  kapanan int := 0;
begin
  for g in
    select * from ortak.alt_lig_gruplari
    where not kapandi and hafta < ortak.iso_hafta(ortak.bugun())
    order by id for update skip locked
  loop
    select ayarlar -> 'lig' into a from ortak.oyunlar where id = g.oyun_id;
    ust := greatest(coalesce(jsonb_array_length(a -> 'kademeler'), 1) - 1, 0);
    with r as (
      select l.kullanici_id,
        rank() over (order by l.puan desc,
          case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end asc nulls last) as sira
      from ortak.alt_lig_uyeleri l where l.grup_id = g.id
        and exists (select 1 from ortak.skorlar s where s.oyun_id = g.oyun_id and s.kullanici_id = l.kullanici_id
                      and s.tur = 'alt' and s.donem >= g.hafta::text and left(s.donem, 10) <= (g.hafta + 6)::text
                      and ortak.birim_uyar(g.birim, s.donem))
    ), sayi as (select count(*)::int as c from r)
    update ortak.alt_lig_uyeleri u set
      sira = r.sira,
      sonuc = case
        when r.sira <= greatest(floor(sayi.c * coalesce((a ->> 'cikis_orani')::numeric, 0.2)),
                            case when sayi.c >= 2 then 1 else 0 end) and g.kademe < ust then 'cikti'
        when r.sira > sayi.c - floor(sayi.c * coalesce((a ->> 'inis_orani')::numeric, 0.2)) and g.kademe > 0 then 'indi'
        else 'kaldi' end
    from r, sayi
    where u.grup_id = g.id and u.kullanici_id = r.kullanici_id;
    update ortak.alt_lig_uyeleri set sonuc = 'kaldi' where grup_id = g.id and sonuc is null;

    insert into ortak.alt_lig_kademeleri as k (oyun_id, birim, kullanici_id, kademe)
      select g.oyun_id, g.birim, u.kullanici_id, g.kademe + case u.sonuc when 'cikti' then 1 else -1 end
      from ortak.alt_lig_uyeleri u where u.grup_id = g.id and u.sonuc in ('cikti', 'indi')
      on conflict (oyun_id, birim, kullanici_id) do update set kademe = excluded.kademe;

    update ortak.alt_lig_gruplari set kapandi = true where id = g.id;
    kapanan := kapanan + 1;
  end loop;
  return kapanan;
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
    select grup_id into g from ortak.lig_uyeleri where oyun_id = p_oyun and hafta = v_hafta and kullanici_id = u;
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

revoke execute on function ortak.birim_uyar(text, text), ortak.paket_birimi_mi(text, text),
  ortak.paket_puani(text, text, uuid[], date) from public, anon, authenticated;
