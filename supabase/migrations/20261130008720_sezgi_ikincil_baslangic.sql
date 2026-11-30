-- BG K144 (30 Kasım): 7 Aralık'tan itibaren Yarış ve günlükte eşitlik ikincil (Yarış'ta süre ms, küçük önde).
-- Yalnız siralama.ikincil_baslangic; altlig bayrağı ve lig.puan kurucunun lig yapısı kararını bekliyor (2026-11-30-lig-yapisi).
update ortak.oyunlar
set ayarlar = jsonb_set(coalesce(ayarlar, '{}'::jsonb), '{siralama}',
                        coalesce(ayarlar -> 'siralama', '{}'::jsonb) || '{"ikincil_baslangic": "2026-12-07"}'::jsonb)
where id = 'sezgi';
