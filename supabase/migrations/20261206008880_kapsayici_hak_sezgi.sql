-- HAK-K (BG G1, 6 Aralık): kapsayıcı hak. `ortak.oyunlar.ayarlar.odeme.kapsayici` adlı hak aktifse o oyunun ürün
-- tablosundaki (ortak.urunler) her hakkı açık sayılır (BG "Hepsi" paketi). korumali kova politikası hakki_var'ı kullandığı
-- için dosyalar yalnız kendi oyun/hak yolunda durur. Testçi kuralı (8330) aynen sürer.
-- Kural tek yerde (kapsayici_hak_acik): hakki_var ve haklarim aynı sonucu verir (kod-gozden-gecirici 0.31.1 RED); kapsayıcı
-- yalnız urunler'deki hakları açar; kapsayıcı aktifken kendi iade satırı da 'aktif' görünür.

create or replace function ortak.kapsayici_hak_acik(p_oyun text, p_hak text, p_kullanici uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ortak.haklar h join ortak.oyunlar o on o.id = h.oyun_id
                  where h.oyun_id = p_oyun and h.kullanici_id = p_kullanici and h.durum = 'aktif'
                    and h.hak = o.ayarlar -> 'odeme' ->> 'kapsayici')
     and exists (select 1 from ortak.urunler ur where ur.oyun_id = p_oyun and ur.hak = p_hak)
$$;
revoke execute on function ortak.kapsayici_hak_acik(text, text, uuid) from public, anon, authenticated;

create or replace function ortak.hakki_var(p_oyun text, p_hak text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ortak.haklar
                  where oyun_id = p_oyun and hak = p_hak and kullanici_id = auth.uid() and durum = 'aktif')
      or ortak.kapsayici_hak_acik(p_oyun, p_hak, auth.uid())
      or exists (select 1 from ortak.testciler where kullanici_id = auth.uid())
$$;

create or replace function ortak.haklarim(p_oyun text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with u as (select ortak.kim() as id),
  kendi as (select h.hak, h.durum from ortak.haklar h where h.oyun_id = p_oyun and h.kullanici_id = (select id from u)),
  ek as (select distinct ur.hak from ortak.urunler ur
         where ur.oyun_id = p_oyun and ortak.kapsayici_hak_acik(p_oyun, ur.hak, (select id from u))),
  t as (select k.hak, case when k.hak in (select hak from ek) then 'aktif' else k.durum end as durum from kendi k
        union all
        select e.hak, 'aktif' from ek e where e.hak not in (select hak from kendi))
  select coalesce(jsonb_agg(jsonb_build_object('hak', hak, 'durum', durum) order by hak), '[]') from t
$$;

-- BG ürünleri: 8540 tek oyun haklarını `alt_<id>` adıyla yazmıştı; BG istemcisi ve kova yolu `oyun_<id>` (rights.ts
-- rightOf). Eşleme düzeltilir (güvenlik denetçisi 0.31.1: aksi hâlde ödeme yapan oyuncu içeriğe erişemezdi).
-- 6 Aralık: canlı ve testte sezgi için hiç hak satırı yok, yalnız ürün eşlemesi değişir.
insert into ortak.urunler (urun, oyun_id, hak)
select 'beatgreedy_' || id, 'sezgi', 'oyun_' || id
from unnest(array['aniz','bayram','boru','bostan','canta','dedikodu','dugun','frekans','halat','harman','kapsama',
                  'kasa','kestirme','kutula','yilan','yufka']) as id
on conflict (urun) do update set hak = excluded.hak where ortak.urunler.oyun_id = 'sezgi';
insert into ortak.urunler (urun, oyun_id, hak) values ('beatgreedy_paket_tam', 'sezgi', 'paket_tam') on conflict do nothing;

update ortak.oyunlar
set ayarlar = jsonb_set(ayarlar, '{odeme}', coalesce(ayarlar -> 'odeme', '{}'::jsonb) || '{"kapsayici": "paket_tam"}'::jsonb)
where id = 'sezgi';
