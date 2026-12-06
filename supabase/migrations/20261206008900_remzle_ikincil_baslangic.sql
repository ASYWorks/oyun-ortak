-- Remzle v4 süre kipi (kurucu 6 Aralık: "açılsın"; istemci ve dogrula-remzle 7 Aralık'tan puan v4). v4'te çözen herkes
-- puan 100 alır, sırayı ikincil (saniye×100 + yanlış, küçük önde) belirler. ikincil_baslangic olmadan ortak.ikincilli false
-- döner ve 7 Aralık'tan itibaren Günün Dosyası'nda çözen herkes ortak 1. olurdu. Önceki günler (v3) eski kuralda kalır.
-- Remzle'de gunluk_paket yok: 'gunluk' ve 'alt …:yaris' birimleri ikincilli (8890 ikincilli). Remzle oturumu isteği.
update ortak.oyunlar
set ayarlar = jsonb_set(coalesce(ayarlar, '{}'::jsonb), '{siralama}',
                        coalesce(ayarlar -> 'siralama', '{}'::jsonb) || '{"ikincil_baslangic": "2026-12-07"}'::jsonb)
where id = 'remzle';
