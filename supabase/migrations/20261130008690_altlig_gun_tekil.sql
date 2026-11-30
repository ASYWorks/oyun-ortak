-- Güvenlik incelemesi (30 Kasım): donem_birimi daily→kesif, race→yaris eşlediği için aynı gün aynı birimde iki satır
-- (takma ad) olabilir; skor_yaz istemciye kapalı ama savunma için gün başına tek (en iyi) satır sayılır.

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
      and not ('nabiz_boslugu' = any (s.bayraklar))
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
