-- Göç 8680: ORT-ALTLIG (alt oyun başına lig) + ORT-SUREKIPI (süre kipi: sıra yüzdeliği ligi, gün kapılı eşitlik)
-- + ORT-LIGLERIM (tek çağrıda oyuncunun lig birimleri). ISTEKLER.md; kurucu 29 Kasım (K144, ADIL_PUAN §0.3, §0b, §0c).
--
-- Bu göç tek başına hiçbir oyunun davranışını değiştirmez: yeni yollar oyun ayarıyla açılır.
--   ayarlar.bayraklar.altlig = true   → 'alt' skorları (donem '<gün>:<alt>[:<kip>]') kendi biriminin ligine yazılır.
--                                        Birim = '<alt>' ya da '<alt>:<kip>' (kip daily→kesif, race→yaris).
--   ayarlar.alt_oyunlar = ["..."]      → (isteğe bağlı) lige giren alt oyunlar; yoksa hepsi girer.
--   ayarlar.lig.puan = 'sira_yuzdelik' → ':kesif' ile bitmeyen birimlerde (ve varsayılan birimde) lig puanı grup içi günlük
--                                        sıra yüzdeliği; ayarlar.lig.puan_baslangic (hafta başı) öncesi haftalar eski yöntem.
--   ayarlar.siralama.ikincil_baslangic = 'YYYY-MM-DD' → o günden itibaren süre kipindeki birimlerde (tur 'gunluk' ve
--                                        kipi yaris/race olan 'alt') eşitlik 'ikincil'; öncesi ve Keşif değişmez.
-- Varsayılan birim (alt yok) bugünkü lig tablolarıdır (ortak.lig_gruplari/lig_uyeleri); mevcut lig verisi yerinde kalır.
-- Alt birimler ayrı tablolarda (ortak.alt_lig_*): ayrı grup ataması, ayrı kademe, ayrı terfi/düşme.
--
-- Yüzdelik tanımı: bir günde grubun o birimde skoru olan n üyesi; çözenler sira_degeri (büyük önde) ve günün eşitlik
-- kuralıyla RANK; yüzde = round(100·(n − sıra + 1)/n); çözemeyen 0. Çözemeyen = bayraklarda 'cozulmedi' ya da lig_puani 0.
-- Haftanın en iyi en_iyi_gun (5) günü toplanır. nabiz_boslugu bayraklı skor sayılmaz. Bir skor gelince grubun hepsi yeniden
-- hesaplanır (yüzdelik başkalarının skoruyla değişir); kapanmış grup değişmez.
-- Süre kipi (d): ortak.denemeler.guncelleme ilerlet dönüşündeki veritabanı saatidir (sunucu/mod.ts Deneme.guncelleme).

-- ---------------------------------------------------------------- yardımcılar

create function ortak.donem_birimi(p_donem text) returns text
language sql immutable set search_path = '' as $$
  select split_part(p_donem, ':', 2) || case when split_part(p_donem, ':', 3) = '' then '' else ':' ||
    case split_part(p_donem, ':', 3) when 'daily' then 'kesif' when 'race' then 'yaris' else split_part(p_donem, ':', 3) end end
$$;

-- Süre kipi eşitliği: oyun 'ikincil' ise hep; ikincil_baslangic varsa o günden sonra süre kipindeki birimlerde.
create function ortak.ikincilli(p_oyun text, p_tur text, p_donem text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(a ->> 'esitlik', 'ortak') = 'ikincil'
        or (a ? 'ikincil_baslangic' and left(p_donem, 10) >= a ->> 'ikincil_baslangic'
            and (p_tur = 'gunluk' or (p_tur = 'alt' and split_part(p_donem, ':', 3) in ('yaris', 'race'))))
    from (select coalesce(ayarlar -> 'siralama', '{}') as a from ortak.oyunlar where id = p_oyun) x), false)
$$;

-- 'alt' skorunun lig birimi; altlig kapalıysa, lig yoksa ya da alt oyun lige girmiyorsa null.
create function ortak.alt_lig_birimi(p_oyun text, p_donem text) returns text
language sql stable security definer set search_path = '' as $$
  select ortak.donem_birimi(p_donem)
  from ortak.oyunlar o
  where o.id = p_oyun and o.ayarlar ? 'lig' and coalesce((o.ayarlar -> 'bayraklar' ->> 'altlig')::boolean, false)
    and p_donem ~ '^\d{4}-\d{2}-\d{2}:[a-z0-9_-]{1,32}(:[a-z0-9_]{1,16})?$'
    and (not (o.ayarlar ? 'alt_oyunlar') or (o.ayarlar -> 'alt_oyunlar') ? split_part(p_donem, ':', 2))
$$;

create function ortak.yuzdelik_mi(p_oyun text, p_birim text, p_hafta date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(ayarlar -> 'lig' ->> 'puan', '') = 'sira_yuzdelik'
       and p_hafta >= coalesce((ayarlar -> 'lig' ->> 'puan_baslangic')::date, '-infinity'::date)
       and p_birim !~ ':kesif$'
    from ortak.oyunlar where id = p_oyun), false)
$$;

alter table ortak.skorlar drop constraint skorlar_alt_donem;
alter table ortak.skorlar add constraint skorlar_alt_donem
  check (tur <> 'alt' or donem ~ '^\d{4}-\d{2}-\d{2}:[a-z0-9_-]{1,32}(:[a-z0-9_]{1,16})?$');

-- ---------------------------------------------------------------- alt birim lig tabloları

create table ortak.alt_lig_gruplari (
  id bigserial primary key,
  oyun_id text not null references ortak.oyunlar on delete cascade,
  birim text not null check (birim ~ '^[a-z0-9_-]{1,32}(:[a-z0-9_]{1,16})?$'),
  hafta date not null,
  kademe smallint not null,
  etkinlik smallint not null default 0,
  kapandi boolean not null default false,
  olusturma timestamptz not null default now()
);
create index alt_lig_gruplari_acik on ortak.alt_lig_gruplari (oyun_id, birim, hafta, kademe, etkinlik) where not kapandi;

create table ortak.alt_lig_uyeleri (
  grup_id bigint not null references ortak.alt_lig_gruplari on delete cascade,
  oyun_id text not null,
  birim text not null,
  hafta date not null,
  kullanici_id uuid not null references auth.users on delete cascade,
  puan numeric not null default 0,
  ikincil numeric not null default 0,
  sira integer,
  sonuc text check (sonuc in ('cikti', 'kaldi', 'indi')),
  primary key (oyun_id, birim, hafta, kullanici_id)
);
create index alt_lig_uyeleri_grup on ortak.alt_lig_uyeleri (grup_id);
create index alt_lig_uyeleri_kullanici on ortak.alt_lig_uyeleri (kullanici_id);

-- Birim başına kademe (varsayılan birimin kademesi ortak.oyuncular.kademe'de kalır).
create table ortak.alt_lig_kademeleri (
  oyun_id text not null references ortak.oyunlar on delete cascade,
  birim text not null,
  kullanici_id uuid not null references auth.users on delete cascade,
  kademe smallint not null default 0,
  primary key (oyun_id, birim, kullanici_id)
);
alter table ortak.alt_lig_gruplari enable row level security;
alter table ortak.alt_lig_uyeleri enable row level security;
alter table ortak.alt_lig_kademeleri enable row level security;
revoke all on ortak.alt_lig_gruplari, ortak.alt_lig_uyeleri, ortak.alt_lig_kademeleri from public, anon, authenticated;

-- ---------------------------------------------------------------- yüzdelik

create function ortak.lig_yuzdelik(p_oyun text, p_birim text, p_uyeler uuid[], p_hafta date)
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
  ), g as (
    select s.kullanici_id, s.cozdu, count(*) over (partition by s.gun) as n,
           rank() over (partition by s.gun, s.cozdu
                        order by s.sira_degeri desc, case when s.ik then s.ikincil end asc nulls last) as r
    from s
  ), y as (
    select g.kullanici_id, case when g.cozdu then round(100.0 * (g.n - g.r + 1) / g.n) else 0 end as yuzde from g
  ), k as (
    select y.kullanici_id, y.yuzde, row_number() over (partition by y.kullanici_id order by y.yuzde desc) as i from y
  )
  select u.id, coalesce((select sum(k.yuzde) from k where k.kullanici_id = u.id and k.i <=
           (select coalesce((ayarlar -> 'lig' ->> 'en_iyi_gun')::int, 5) from ortak.oyunlar where id = p_oyun)), 0)
  from unnest(p_uyeler) as u(id)
$$;

-- Grubun bütün üyelerinin yüzdelik lig puanı ('' = varsayılan birim tabloları).
create function ortak.lig_yuzdelik_grup(p_oyun text, p_birim text, p_grup bigint, p_hafta date) returns void
language plpgsql security definer set search_path = '' as $$
declare uy uuid[];
begin
  if p_grup is null then return; end if;
  if p_birim = '' then
    if exists (select 1 from ortak.lig_gruplari where id = p_grup and kapandi) then return; end if;
    select array_agg(l.kullanici_id) into uy from ortak.lig_uyeleri l where l.grup_id = p_grup;
    update ortak.lig_uyeleri l set puan = y.puan, ikincil = 0
      from ortak.lig_yuzdelik(p_oyun, '', uy, p_hafta) y where l.grup_id = p_grup and l.kullanici_id = y.kullanici_id;
  else
    if exists (select 1 from ortak.alt_lig_gruplari where id = p_grup and kapandi) then return; end if;
    select array_agg(l.kullanici_id) into uy from ortak.alt_lig_uyeleri l where l.grup_id = p_grup;
    update ortak.alt_lig_uyeleri l set puan = y.puan, ikincil = 0
      from ortak.lig_yuzdelik(p_oyun, p_birim, uy, p_hafta) y where l.grup_id = p_grup and l.kullanici_id = y.kullanici_id;
  end if;
end $$;

-- ---------------------------------------------------------------- alt birim: atama, puan, kapanış

create function ortak.alt_lig_ata(p_oyun text, p_birim text, p_kullanici uuid, p_hafta date) returns bigint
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
        and ortak.donem_birimi(s.donem) = p_birim) x;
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

create function ortak.alt_lig_puani_guncelle(p_oyun text, p_birim text, p_kullanici uuid, p_hafta date) returns void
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
      select s.lig_puani, coalesce(s.ikincil, 0) as ikincil from ortak.skorlar s
      where s.oyun_id = p_oyun and s.kullanici_id = p_kullanici and s.tur = 'alt'
        and s.donem >= p_hafta::text and left(s.donem, 10) <= (p_hafta + 6)::text
        and ortak.donem_birimi(s.donem) = p_birim and s.lig_puani is not null
        and not ('nabiz_boslugu' = any (s.bayraklar))
      order by s.lig_puani desc, s.ikincil asc nulls last limit n) x)
  where u.grup_id = g and u.kullanici_id = p_kullanici
    and not exists (select 1 from ortak.alt_lig_gruplari gr where gr.id = g and gr.kapandi);
end $$;

-- Kapanış (lig_kapat çağırır): varsayılan birimdeki kuralla aynı; "o hafta oynayan" = birimde skoru olan.
create function ortak.alt_lig_kapat() returns integer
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
                      and ortak.donem_birimi(s.donem) = g.birim)
    ), sayi as (select count(*)::int as c from r)
    update ortak.alt_lig_uyeleri u set
      sira = r.sira,
      sonuc = case
        when r.sira <= floor(sayi.c * coalesce((a ->> 'cikis_orani')::numeric, 0.2)) and g.kademe < ust then 'cikti'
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

-- ---------------------------------------------------------------- mevcut işlevler (değişiklikler: ikincilli, ikincil hep döner, birim ligi, yüzdelik, kapanış, devir, silme)

create or replace function ortak.siralama(p_oyun text, p_tur text, p_donem text, p_ilk integer default 10, p_cevre integer default 3)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a jsonb;
  esik int;
  ikincilli boolean;
  ben uuid := auth.uid();
  h json := nullif(current_setting('request.headers', true), '')::json;
  t int;
  b_sira int; b_sn int;
  off int;
  ilk_deger numeric; ilk_ikincil numeric; ilk_id bigint;
  b0 int;
  r jsonb;
begin
  -- Dakikada 120 (girişliye kimlikle, girişsize Cloudflare IP'siyle; servis rolü sınırsız).
  if auth.role() is distinct from 'service_role' and not ortak.hiz_siniri('siralama:' || coalesce(ben::text, h ->> 'cf-connecting-ip', 'anon'), 120, 60) then
    raise exception 'cok_istek' using errcode = '54000';
  end if;
  select coalesce(ayarlar -> 'siralama', '{}') into a from ortak.oyunlar where id = p_oyun;
  if not found then raise exception 'oyun_yok'; end if;
  esik := coalesce((a ->> 'dagilim_esigi')::int, 50);
  ikincilli := ortak.ikincilli(p_oyun, p_tur, p_donem);
  p_ilk := least(greatest(p_ilk, 1), 100);
  p_cevre := least(greatest(p_cevre, 0), 10);

  select count(*)::int into t from ortak.skorlar where oyun_id = p_oyun and tur = p_tur and donem = p_donem;
  if ben is not null then
    select s.sira, s.sn into b_sira, b_sn from ortak.oyuncu_sirasi(p_oyun, p_tur, p_donem, ben) s;
  end if;

  -- Çevre penceresi (ilk N'in dışındaysa): satır sırası b_sn ± p_cevre. Pencerenin ilk satırından iyi olanlar bir kez
  -- sayılır (b0); ilk satırla eşit olanların sırası b0 + 1, diğerlerinin off + pencere içi rank (eşitlikler bitişik).
  off := greatest(coalesce(b_sn, 0) - p_cevre - 1, 0);
  if b_sn is not null and b_sn + p_cevre > p_ilk then
    select s.sira_degeri, s.ikincil, s.id into ilk_deger, ilk_ikincil, ilk_id from ortak.skorlar s
      where s.oyun_id = p_oyun and s.tur = p_tur and s.donem = p_donem
      order by s.sira_degeri desc, case when ikincilli then s.ikincil end asc nulls last, s.id offset off limit 1;
    select r.sira - 1 into b0 from ortak.skor_sirasi(p_oyun, p_tur, p_donem, ilk_deger, ilk_ikincil, ilk_id, ikincilli) r;
  end if;

  with ilk as (
    -- İlk N: indeks sırasıyla; dizinin başı olduğu için rank pencere içinde de genel sıradır.
    select x.kullanici_id, x.puan, x.ikincil,
           rank() over (order by x.sira_degeri desc, case when ikincilli then x.ikincil end asc nulls last)::int as sira,
           row_number() over (order by x.sira_degeri desc, case when ikincilli then x.ikincil end asc nulls last, x.id)::int as sn
    from (select s.kullanici_id, s.puan, s.ikincil, s.sira_degeri, s.id from ortak.skorlar s
          where s.oyun_id = p_oyun and s.tur = p_tur and s.donem = p_donem
          order by s.sira_degeri desc, case when ikincilli then s.ikincil end asc nulls last, s.id limit p_ilk) x
  ),
  cevre as (
    select x.kullanici_id, x.puan, x.ikincil,
           case when x.sira_degeri = ilk_deger and (not ikincilli or x.ikincil is not distinct from ilk_ikincil) then b0 + 1
                else off + (rank() over (order by x.sira_degeri desc, case when ikincilli then x.ikincil end asc nulls last))::int end as sira,
           off + (row_number() over (order by x.sira_degeri desc, case when ikincilli then x.ikincil end asc nulls last, x.id))::int as sn
    from (select s.kullanici_id, s.puan, s.ikincil, s.sira_degeri, s.id from ortak.skorlar s
          where b0 is not null and s.oyun_id = p_oyun and s.tur = p_tur and s.donem = p_donem
          order by s.sira_degeri desc, case when ikincilli then s.ikincil end asc nulls last, s.id
          offset off limit 2 * p_cevre + 1) x
  ),
  satir as (select * from ilk union select * from cevre)
  select jsonb_build_object(
    'toplam', t,
    'kapandi', exists (select 1 from ortak.oduller od where od.oyun_id = p_oyun
                         and od.kaynak = p_tur || ':' || p_donem and od.odul like 'sira:%'),
    'ben', case when b_sira is not null then jsonb_build_object('sira', b_sira,
              'ust_yuzde', case when t >= esik then ceil(100.0 * b_sira / t) end) end,
    'satirlar', coalesce((
      select jsonb_agg(jsonb_build_object('sira', s.sira, 'ad', o.ad, 'puan', s.puan, 'ikincil', s.ikincil, 'profil', o.profil_id,
                                          'ben', coalesce(s.kullanici_id = ben, false)) order by s.sn)
      from satir s left join ortak.oyuncular o on o.oyun_id = p_oyun and o.kullanici_id = s.kullanici_id
      where s.sn <= p_ilk or (b_sn is not null and abs(s.sn - b_sn) <= p_cevre)), '[]'::jsonb))
  into r;
  return r;
end $$;

create or replace function ortak.oyuncu_sirasi(p_oyun text, p_tur text, p_donem text, p_kullanici uuid)
returns table (sira integer, sn integer)
language sql stable set search_path = '' as $$
  select r.sira, r.sn
  from ortak.skorlar b,
       lateral ortak.skor_sirasi(p_oyun, p_tur, p_donem, b.sira_degeri, b.ikincil, b.id,
                                 ortak.ikincilli(p_oyun, p_tur, p_donem)) r
  where b.oyun_id = p_oyun and b.tur = p_tur and b.donem = p_donem and b.kullanici_id = p_kullanici
$$;

create or replace function ortak.siralama_odulu_ver(p_oyun text, p_tur text, p_donem text, p_odul text, p_oran numeric)
returns integer
language plpgsql security definer set search_path = '' as $$
declare a jsonb; yon int; ikincilli boolean; toplam int; n int;
begin
  if p_odul not like 'sira:%' then raise exception 'sira_oneki_gerekli'; end if;
  select coalesce(ayarlar -> 'siralama', '{}') into a from ortak.oyunlar where id = p_oyun;
  yon := case when a ->> 'yon' = 'artan' then -1 else 1 end;
  ikincilli := ortak.ikincilli(p_oyun, p_tur, p_donem);
  select count(*) into toplam from ortak.skorlar
    where oyun_id = p_oyun and tur = p_tur and donem = p_donem and not ('nabiz_boslugu' = any (bayraklar));
  with s as (
    select kullanici_id,
      rank() over (order by puan * yon desc, case when ikincilli then ikincil end asc nulls last) as sira
    from ortak.skorlar where oyun_id = p_oyun and tur = p_tur and donem = p_donem and not ('nabiz_boslugu' = any (bayraklar))
  )
  insert into ortak.oduller (oyun_id, kullanici_id, odul, kaynak)
    select p_oyun, kullanici_id, p_odul, p_tur || ':' || p_donem from s
    where sira <= greatest(ceil(toplam * p_oran), 1)
    on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function ortak.sira_listesi(p_oyun text, p_tur text, p_donem text)
returns table (kullanici_id uuid, puan numeric, ikincil numeric, sira bigint, sn bigint)
language sql stable security definer set search_path = '' as $$
  with a as (
    select case when x.a ->> 'yon' = 'artan' then -1 else 1 end as yon,
           ortak.ikincilli(p_oyun, p_tur, p_donem) as ikincilli
    from (select coalesce(ayarlar -> 'siralama', '{}') as a from ortak.oyunlar where id = p_oyun) x
  )
  select sk.kullanici_id, sk.puan, sk.ikincil,
    rank() over (order by sk.puan * a.yon desc, case when a.ikincilli then sk.ikincil end asc nulls last),
    row_number() over (order by sk.puan * a.yon desc, case when a.ikincilli then sk.ikincil end asc nulls last, sk.id)
  from ortak.skorlar sk, a
  where sk.oyun_id = p_oyun and sk.tur = p_tur and sk.donem = p_donem
$$;

create or replace function ortak.arkadas_tablosu(p_oyun text, p_tur text, p_donem text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := ortak.kim();
  a jsonb;
  ikincilli boolean;
begin
  if not ortak.hiz_siniri('arkadas_tablo:' || u, 60, 60) then raise exception 'cok_istek' using errcode = '54000'; end if;
  if p_tur not in ('gunluk', 'etkinlik', 'alt', 'hafta') then raise exception 'tur_gecersiz'; end if;
  select coalesce(ayarlar -> 'siralama', '{}') into a from ortak.oyunlar where id = p_oyun;
  if not found then raise exception 'oyun_yok'; end if;
  ikincilli := case when p_tur = 'hafta' then coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' else ortak.ikincilli(p_oyun, p_tur, p_donem) end;
  return jsonb_build_object('satirlar', coalesce((
    select jsonb_agg(jsonb_build_object('sira', x.sira, 'ad', x.ad, 'puan', x.puan, 'ikincil', x.ikincil, 'profil', x.profil, 'ben', x.ben)
                     order by x.sira nulls last, x.ad)
    from (
      select case when k.deger is not null then rank() over (order by k.deger desc nulls last,
                    case when ikincilli then k.ikincil end asc nulls last) end::int as sira,
             o.ad, o.profil_id as profil, k.puan, k.ikincil as ikincil, k.kim = u as ben
      from (
        select kim.id as kim,
               case when p_tur = 'hafta' then l.puan else s.puan end as puan,
               case when p_tur = 'hafta' then l.puan else s.sira_degeri end as deger,
               case when p_tur = 'hafta' then l.ikincil else s.ikincil end as ikincil
        from (select u as id union select arkadas_id from ortak.arkadasliklar where oyun_id = p_oyun and kullanici_id = u) kim
        left join ortak.skorlar s on p_tur <> 'hafta' and s.oyun_id = p_oyun and s.tur = p_tur and s.donem = p_donem and s.kullanici_id = kim.id
        left join ortak.lig_uyeleri l on p_tur = 'hafta' and l.oyun_id = p_oyun and l.hafta::text = p_donem and l.kullanici_id = kim.id
      ) k
      join ortak.oyuncular o on o.oyun_id = p_oyun and o.kullanici_id = k.kim
    ) x), '[]'::jsonb));
end $$;

create or replace function ortak.lig_durumu(p_oyun text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := ortak.kim();
  v_hafta date := ortak.iso_hafta(ortak.bugun());
  a jsonb;
  g bigint;
  o ortak.oyuncular;
  onceki jsonb;
  uyeler jsonb;
  v_kademe int;
  v_n int;
begin
  select ayarlar -> 'lig' into a from ortak.oyunlar where id = p_oyun;
  if a is null then raise exception 'lig_yok'; end if;
  select * into o from ortak.oyuncular where oyun_id = p_oyun and kullanici_id = u;
  select jsonb_build_object('hafta', l.hafta, 'sira', l.sira, 'sonuc', l.sonuc, 'puan', l.puan) into onceki
    from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.kullanici_id = u and gr.kapandi
    order by l.hafta desc limit 1;
  select l.grup_id, gr.kademe into g, v_kademe from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.hafta = v_hafta and l.kullanici_id = u;
  -- Kapanıştaki sayımla aynı: yalnız bu hafta günlük skoru olan üyeler (lig_kapat, göç 5600).
  if g is not null then
    select count(*) into v_n from ortak.lig_uyeleri l where l.grup_id = g
      and exists (select 1 from ortak.skorlar s where s.oyun_id = p_oyun and s.kullanici_id = l.kullanici_id
                    and s.tur = 'gunluk' and s.donem between v_hafta::text and (v_hafta + 6)::text);
  end if;

  if g is not null then
    select jsonb_agg(jsonb_build_object('sira', x.sira, 'ad', x.ad, 'puan', x.puan, 'ikincil', x.ikincil, 'profil', x.profil, 'ben', x.ben) order by x.sira, x.ad)
    into uyeler from (
      select rank() over (order by l.puan desc,
               case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end asc nulls last) as sira,
             oy.ad, oy.profil_id as profil, l.puan,
             l.ikincil as ikincil,
             l.kullanici_id = u as ben
      from ortak.lig_uyeleri l
      left join ortak.oyuncular oy on oy.oyun_id = p_oyun and oy.kullanici_id = l.kullanici_id
      where l.grup_id = g) x;
  end if;

  return jsonb_build_object(
    'hafta', v_hafta,
    'kademe', coalesce(o.kademe, 0),
    'kademe_adi', a -> 'kademeler' ->> coalesce(o.kademe, 0),
    'katildi', g is not null,
    'uyeler', coalesce(uyeler, '[]'::jsonb),
    'onceki', onceki,
    'esik', case when g is null then null else jsonb_build_object(
      'yukselme', case when v_kademe < jsonb_array_length(a -> 'kademeler') - 1
                         and floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2)) > 0
                       then floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2))::int end,
      'dusme', case when v_kademe > 0 and floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) > 0
                    then (v_n - floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) + 1)::int end) end);
end $$;

create or replace function ortak.skor_yaz(
  p_oyun text, p_kullanici uuid, p_tur text, p_donem text, p_puan numeric, p_run_id uuid,
  p_ikincil numeric default null, p_lig_puani numeric default null, p_ayrinti jsonb default null,
  p_bayraklar text[] default '{}', p_seviye_puani integer default null, p_cihaz text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_sahip uuid; hafta date; v_birim text;
begin
  -- Gönderim kimliği kullanıcıya bağlı: başkasının runId'si 'tekrar' saymaz, onun skorunu (id) da göstermez.
  select id, kullanici_id into v_id, v_sahip from ortak.skorlar where run_id = p_run_id;
  if v_id is not null and v_sahip is distinct from p_kullanici then return jsonb_build_object('durum', 'run_id'); end if;
  if v_id is not null then
    return jsonb_build_object('durum', 'tekrar', 'id', v_id, 'sira', ortak.kullanici_sirasi(p_oyun, p_tur, p_donem, p_kullanici));
  end if;
  if exists (select 1 from auth.users where id = p_kullanici and is_anonymous) then
    return jsonb_build_object('durum', 'misafir');
  end if;
  if not exists (select 1 from ortak.oyuncular o where o.oyun_id = p_oyun and o.kullanici_id = p_kullanici
                 and o.ad is not null and not o.ad_otomatik) then
    return jsonb_build_object('durum', 'ad_gerekli');
  end if;

  insert into ortak.oyuncular (oyun_id, kullanici_id) values (p_oyun, p_kullanici)
    on conflict (oyun_id, kullanici_id) do update set son_gorulme = now();
  if p_seviye_puani is not null then
    update ortak.oyuncular set seviye_puani = p_seviye_puani where oyun_id = p_oyun and kullanici_id = p_kullanici;
  end if;

  if p_tur = 'gunluk' and ortak.kurulum_baska_hesap(p_oyun, p_cihaz, p_donem, p_kullanici) then
    return jsonb_build_object('durum', 'cihaz');
  end if;

  insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, ikincil, lig_puani, run_id, ayrinti, bayraklar)
  values (p_oyun, p_kullanici, p_tur, p_donem, p_puan, p_ikincil, p_lig_puani, p_run_id, p_ayrinti, p_bayraklar)
  on conflict (oyun_id, tur, donem, kullanici_id) do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('durum', 'prova'); end if;

  if p_tur = 'gunluk' and exists (select 1 from ortak.oyunlar where id = p_oyun and ayarlar ? 'lig') then
    hafta := ortak.iso_hafta(p_donem::date);
    if p_lig_puani is not null or ortak.yuzdelik_mi(p_oyun, '', hafta) then
      perform ortak.lig_ata(p_oyun, p_kullanici, hafta);
      perform ortak.lig_puani_guncelle(p_oyun, p_kullanici, hafta);
    end if;
  end if;
  -- ORT-ALTLIG: altlig bayrağı açık oyunda 'alt' skoru kendi biriminin ligine yazılır.
  if p_tur = 'alt' then
    v_birim := ortak.alt_lig_birimi(p_oyun, p_donem);
    if v_birim is not null then
      hafta := ortak.iso_hafta(left(p_donem, 10)::date);
      if p_lig_puani is not null or ortak.yuzdelik_mi(p_oyun, v_birim, hafta) then
        perform ortak.alt_lig_ata(p_oyun, v_birim, p_kullanici, hafta);
        perform ortak.alt_lig_puani_guncelle(p_oyun, v_birim, p_kullanici, hafta);
      end if;
    end if;
  end if;
  return jsonb_build_object('durum', 'yeni', 'id', v_id, 'sira', ortak.kullanici_sirasi(p_oyun, p_tur, p_donem, p_kullanici));
end $$;

create or replace function ortak.lig_puani_guncelle(p_oyun text, p_kullanici uuid, p_hafta date) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if ortak.yuzdelik_mi(p_oyun, '', p_hafta) then
    perform ortak.lig_yuzdelik_grup(p_oyun, '', (select grup_id from ortak.lig_uyeleri
      where oyun_id = p_oyun and hafta = p_hafta and kullanici_id = p_kullanici), p_hafta);
    return;
  end if;
  select coalesce((ayarlar -> 'lig' ->> 'en_iyi_gun')::int, 5) into n from ortak.oyunlar where id = p_oyun;
  update ortak.lig_uyeleri u set (puan, ikincil) = (
    select coalesce(sum(x.lig_puani), 0), coalesce(sum(x.ikincil), 0) from (
      select s.lig_puani, coalesce(s.ikincil, 0) as ikincil from ortak.skorlar s
      where s.oyun_id = p_oyun and s.kullanici_id = p_kullanici and s.tur = 'gunluk'
        and s.donem between p_hafta::text and (p_hafta + 6)::text and s.lig_puani is not null
        and not ('nabiz_boslugu' = any (s.bayraklar))
      order by s.lig_puani desc, s.ikincil asc nulls last limit n) x)
  where u.oyun_id = p_oyun and u.hafta = p_hafta and u.kullanici_id = p_kullanici
    and not exists (select 1 from ortak.lig_gruplari g where g.id = u.grup_id and g.kapandi);
end $$;

create or replace function ortak.lig_kapat() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  g ortak.lig_gruplari;
  a jsonb;
  ust int;
  kapanan int := 0;
begin
  for g in
    select * from ortak.lig_gruplari
    where not kapandi and hafta < ortak.iso_hafta(ortak.bugun())
    order by id for update skip locked
  loop
    select ayarlar -> 'lig' into a from ortak.oyunlar where id = g.oyun_id;
    ust := greatest(coalesce(jsonb_array_length(a -> 'kademeler'), 1) - 1, 0);

    with r as (
      select l.kullanici_id,
        rank() over (order by l.puan desc,
          case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end asc nulls last) as sira
      from ortak.lig_uyeleri l where l.grup_id = g.id
        and exists (select 1 from ortak.skorlar s where s.oyun_id = g.oyun_id and s.kullanici_id = l.kullanici_id
                      and s.tur = 'gunluk' and s.donem between g.hafta::text and (g.hafta + 6)::text)
    ), sayi as (select count(*)::int as c from r)
    update ortak.lig_uyeleri u set
      sira = r.sira,
      sonuc = case
        when r.sira <= floor(sayi.c * coalesce((a ->> 'cikis_orani')::numeric, 0.2)) and g.kademe < ust then 'cikti'
        when r.sira > sayi.c - floor(sayi.c * coalesce((a ->> 'inis_orani')::numeric, 0.2)) and g.kademe > 0 then 'indi'
        else 'kaldi' end
    from r, sayi
    where u.grup_id = g.id and u.kullanici_id = r.kullanici_id;

    update ortak.lig_uyeleri set sonuc = 'kaldi' where grup_id = g.id and sonuc is null;

    update ortak.oyuncular o set kademe = o.kademe + case u.sonuc when 'cikti' then 1 else -1 end
    from ortak.lig_uyeleri u
    where u.grup_id = g.id and u.sonuc in ('cikti', 'indi')
      and o.oyun_id = g.oyun_id and o.kullanici_id = u.kullanici_id;

    if coalesce((a ->> 'kademe_odulu')::boolean, false) then
      insert into ortak.oduller (oyun_id, kullanici_id, odul, kaynak)
        select g.oyun_id, u.kullanici_id, 'sira:lig-' || (g.kademe + 1) || '-' || g.hafta, 'lig:' || g.hafta
        from ortak.lig_uyeleri u where u.grup_id = g.id and u.sonuc = 'cikti'
        on conflict do nothing;
    end if;

    update ortak.lig_gruplari set kapandi = true where id = g.id;
    kapanan := kapanan + 1;
  end loop;
  return kapanan + ortak.alt_lig_kapat();
end $$;

create or replace function ortak.devir_ek(eski uuid, yeni uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  update ortak.skorlar e set kullanici_id = yeni
    where e.kullanici_id = eski
      and not exists (select 1 from ortak.skorlar y
                      where y.oyun_id = e.oyun_id and y.tur = e.tur and y.donem = e.donem and y.kullanici_id = yeni);
  update ortak.denemeler e set kullanici_id = yeni
    where e.kullanici_id = eski
      and not exists (select 1 from ortak.denemeler y
                      where y.oyun_id = e.oyun_id and y.anahtar = e.anahtar and y.kullanici_id = yeni);
  update ortak.lig_uyeleri e set kullanici_id = yeni
    where e.kullanici_id = eski
      and not exists (select 1 from ortak.lig_uyeleri y
                      where y.oyun_id = e.oyun_id and y.hafta = e.hafta and y.kullanici_id = yeni);
  update ortak.alt_lig_uyeleri e set kullanici_id = yeni
    where e.kullanici_id = eski
      and not exists (select 1 from ortak.alt_lig_uyeleri y
                      where y.oyun_id = e.oyun_id and y.birim = e.birim and y.hafta = e.hafta and y.kullanici_id = yeni);
  insert into ortak.alt_lig_kademeleri (oyun_id, birim, kullanici_id, kademe)
    select oyun_id, birim, yeni, kademe from ortak.alt_lig_kademeleri where kullanici_id = eski
    on conflict do nothing;
  for r in select distinct oyun_id, birim, hafta from ortak.alt_lig_uyeleri where kullanici_id = yeni loop
    perform ortak.alt_lig_puani_guncelle(r.oyun_id, r.birim, yeni, r.hafta);
  end loop;
  for r in select distinct oyun_id, hafta from ortak.lig_uyeleri where kullanici_id = yeni loop
    perform ortak.lig_puani_guncelle(r.oyun_id, yeni, r.hafta);
  end loop;
end $$;

create or replace function ortak.oyun_verisini_sil_ek(p_oyun text, u uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from ortak.skorlar where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.denemeler where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.lig_uyeleri where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.alt_lig_uyeleri where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.alt_lig_kademeleri where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.oduller where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.haklar where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.sikayetler where oyun_id = p_oyun and (sikayet_eden = u or hedef = u);
  delete from ortak.bildirim_anahtarlari where oyun_id = p_oyun and kullanici_id = u;
  delete from ortak.bildirim_gonderimleri where oyun_id = p_oyun and kullanici_id = u;
end $$;

-- ---------------------------------------------------------------- lig_durumu(oyun, alt), liglerim

-- p_alt: null → varsayılan birim; 'gunluk' → varsayılan birim (Remzle günlük ligi); başka → altlig açıksa o birimin kendi
-- ligi (kendi grubu, kademesi, eşikleri), kapalıysa eski süzülmüş görünüm (8570: varsayılan grubun üyeleri birim puanıyla).
-- 'ikincil' her durumda döner (ORT-SUREKIPI b). Alt deseni '-' ve ':<kip>' kabul eder (c).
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
                    and ortak.donem_birimi(s.donem) = p_alt);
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
                       then floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2))::int end,
      'dusme', case when v_kademe > 0 and floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) > 0
                    then (v_n - floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) + 1)::int end) end);
end $$;

-- ORT-LIGLERIM: oyuncunun bu haftaki bütün birimleri tek çağrıda. Varsayılan birim 'gunluk' adıyla döner.
create function ortak.liglerim(p_oyun text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with a as (select ayarlar -> 'lig' as l from ortak.oyunlar where id = p_oyun),
  b as (
    select '' as birim, l.grup_id, gr.kademe
      from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
      where l.oyun_id = p_oyun and l.hafta = ortak.iso_hafta(ortak.bugun()) and l.kullanici_id = ortak.kim()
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

revoke execute on function ortak.donem_birimi(text), ortak.ikincilli(text, text, text), ortak.alt_lig_birimi(text, text),
  ortak.yuzdelik_mi(text, text, date), ortak.lig_yuzdelik(text, text, uuid[], date),
  ortak.lig_yuzdelik_grup(text, text, bigint, date), ortak.alt_lig_ata(text, text, uuid, date),
  ortak.alt_lig_puani_guncelle(text, text, uuid, date), ortak.alt_lig_kapat(), ortak.liglerim(text)
  from public, anon, authenticated;
grant execute on function ortak.liglerim(text) to authenticated;
