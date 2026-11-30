-- BG puan-hakemi (30 Kasım, ADIL_PUAN §0b.5): 'too_fast' bayraklı skor (insan üstü süre) lig yüzdeliğine ve toplamına girmez,
-- nabiz_boslugu gibi dışarıda kalır. BG submit_attempt bayrağı finish_attempt_tx'ten geçirir (arayuz 2c379ee).

create or replace function ortak.lig_yuzdelik(p_oyun text, p_birim text, p_uyeler uuid[], p_hafta date)
returns table (kullanici_id uuid, puan numeric)
language sql stable security definer set search_path = '' as $$
  with s as (
    select s.kullanici_id, left(s.donem, 10) as gun, s.sira_degeri, s.ikincil,
           not ('cozulmedi' = any (s.bayraklar) or coalesce(s.lig_puani = 0, false)) as cozdu,
           ortak.ikincilli(p_oyun, s.tur, s.donem) as ik
    from ortak.skorlar s
    where s.oyun_id = p_oyun and s.kullanici_id = any (p_uyeler)
      and s.tur = case when p_birim = '' then 'gunluk' else 'alt' end
      and s.donem >= p_hafta::text and left(s.donem, 10) <= (p_hafta + 6)::text
      and (p_birim = '' or ortak.donem_birimi(s.donem) = p_birim)
      and not (s.bayraklar && array['nabiz_boslugu', 'too_fast'])
  ), s1 as (
    -- Aynı oyuncu aynı gün aynı birimde tek satır sayılır (daily/kesif takma adları dahil): en iyisi.
    select * from (select s.*, row_number() over (partition by s.kullanici_id, s.gun
                     order by s.cozdu desc, s.sira_degeri desc, s.ikincil asc nulls last) as tek from s) t where t.tek = 1
  ), g as (
    select s.kullanici_id, s.cozdu, count(*) over (partition by s.gun) as n,
           rank() over (partition by s.gun, s.cozdu
                        order by s.sira_degeri desc, case when s.ik then s.ikincil end asc nulls last) as r
    from s1 s
  ), y as (
    select g.kullanici_id, case when g.cozdu then round(100.0 * (g.n - g.r + 1) / g.n) else 0 end as yuzde from g
  ), k as (
    select y.kullanici_id, y.yuzde, row_number() over (partition by y.kullanici_id order by y.yuzde desc) as i from y
  )
  select u.id, coalesce((select sum(k.yuzde) from k where k.kullanici_id = u.id and k.i <=
           (select coalesce((ayarlar -> 'lig' ->> 'en_iyi_gun')::int, 5) from ortak.oyunlar where id = p_oyun)), 0)
  from unnest(p_uyeler) as u(id)
$$;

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
        and not (s.bayraklar && array['nabiz_boslugu', 'too_fast'])
      order by left(s.donem, 10), s.lig_puani desc, s.ikincil asc nulls last) d
     order by d.lig_puani desc, d.ikincil asc limit n) x)
  where u.grup_id = g and u.kullanici_id = p_kullanici
    and not exists (select 1 from ortak.alt_lig_gruplari gr where gr.id = g and gr.kapandi);
end $$;

create or replace function ortak.paket_puani(p_oyun text, p_birim text, p_uyeler uuid[], p_hafta date)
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
        and not (s.bayraklar && array['nabiz_boslugu', 'too_fast'])) t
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
