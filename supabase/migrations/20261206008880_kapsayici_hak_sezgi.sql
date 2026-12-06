-- HAK-K (BG G1, 6 Aralık): kapsayıcı hak. `ortak.oyunlar.ayarlar.odeme.kapsayici` adlı hak aktifse o oyunun her hakkı
-- açık sayılır (BG "Hepsi" paketi). korumali kova politikası hakki_var'ı kullandığı için dosyalar yalnız kendi
-- oyun/hak yolunda durur, kapsayıcı için ikinci kopya gerekmez. Testçi kuralı (8330) aynen sürer.

create or replace function ortak.hakki_var(p_oyun text, p_hak text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ortak.haklar h
                  where h.oyun_id = p_oyun and h.kullanici_id = auth.uid() and h.durum = 'aktif'
                    and (h.hak = p_hak
                         or h.hak = (select o.ayarlar -> 'odeme' ->> 'kapsayici' from ortak.oyunlar o where o.id = p_oyun)))
      or exists (select 1 from ortak.testciler where kullanici_id = auth.uid())
$$;

-- İstemci hakları haklarim listesinden okur: kapsayıcı aktifse o oyunun ürün tablosundaki her hak 'aktif' olarak eklenir
-- (yalnız kullanıcının kendi satırı yoksa; iade edilmiş kendi satırı görünür kalır).
create or replace function ortak.haklarim(p_oyun text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with k as (select ortak.kim() as u,
                    (select o.ayarlar -> 'odeme' ->> 'kapsayici' from ortak.oyunlar o where o.id = p_oyun) as kapsayici),
  kendi as (select h.hak, h.durum from ortak.haklar h, k where h.oyun_id = p_oyun and h.kullanici_id = k.u),
  acik as (select distinct ur.hak, 'aktif'::text as durum from ortak.urunler ur, k
           where ur.oyun_id = p_oyun and exists (select 1 from kendi where kendi.hak = k.kapsayici and kendi.durum = 'aktif')
             and not exists (select 1 from kendi where kendi.hak = ur.hak))
  select coalesce(jsonb_agg(jsonb_build_object('hak', hak, 'durum', durum) order by hak), '[]')
  from (select * from kendi union all select * from acik) t
$$;

-- BG ürünleri (G1): oyun başına 16 ürün + Hepsi paketi. Fiyat mağazada/RevenueCat'te; burada yalnız ürün → hak eşlemesi.
insert into ortak.urunler (urun, oyun_id, hak)
select 'beatgreedy_' || id, 'sezgi', 'oyun_' || id
from unnest(array['aniz','bayram','boru','bostan','canta','dedikodu','dugun','frekans','halat','harman','kapsama',
                  'kasa','kestirme','kutula','yilan','yufka']) as id
on conflict do nothing;
insert into ortak.urunler (urun, oyun_id, hak) values ('beatgreedy_paket_tam', 'sezgi', 'paket_tam') on conflict do nothing;

update ortak.oyunlar
set ayarlar = jsonb_set(ayarlar, '{odeme}', coalesce(ayarlar -> 'odeme', '{}'::jsonb) || '{"kapsayici": "paket_tam"}'::jsonb)
where id = 'sezgi';
