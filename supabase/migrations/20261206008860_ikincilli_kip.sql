-- BG-17 (BG genel denetimi GD-20261205-42/51, puan-hakemi B1, ADIL_PUAN §0.1; kurucu 5 Aralık): ikincil (süre) eşitlik
-- bozucu türe göre değil kipe göre. Paketli oyunda (ayarlar.gunluk_paket) 'gunluk' satırı Keşif gün toplamıdır: eşit
-- toplam ortak sıra alır (arkadaş tablosu "Bugün" dahil). Yarış ('alt' + yaris/race) ikincilli kalır. Gövde 8680 ile aynı,
-- yalnız 'gunluk' koşuluna paket istisnası.

create or replace function ortak.ikincilli(p_oyun text, p_tur text, p_donem text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(a ->> 'esitlik', 'ortak') = 'ikincil'
        or (a ? 'ikincil_baslangic' and left(p_donem, 10) >= a ->> 'ikincil_baslangic'
            and ((p_tur = 'gunluk' and not paketli) or (p_tur = 'alt' and split_part(p_donem, ':', 3) in ('yaris', 'race'))))
    from (select coalesce(ayarlar -> 'siralama', '{}') as a,
                 -- paketten önceki günler eski kuralda kalır (kod-gozden-gecirici 0.31.0)
                 coalesce(left(p_donem, 10) >= ayarlar -> 'gunluk_paket' ->> 'baslangic', false) as paketli
            from ortak.oyunlar where id = p_oyun) x), false)
$$;
