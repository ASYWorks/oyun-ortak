-- Göç 8660: Halka puan v6 (günlükte 29 Kasım 2026'dan; halka v6 geçiş commit'iyle aynı gün) ile eşit puan aynı sıra.
-- Bot benzetimi (halka e7036fd): v6'da 100 alan oranı %32–54, ADIL_PUAN §0.5a sınırı %15'in üstünde → eşitlik ortak (RANK).
-- Yön doğrulandı (halka 98aceec): sira_degeri = (100−puan)×100000 (+süre v5), küçük önde → yon "artan" kalır; v6 günlerinde süresiz, eşit değer eşit sıra. Lig eşitliği de ortak (en iyi 5 günün ikincil toplamı sıralamaya girmez).
update ortak.oyunlar
   set ayarlar = jsonb_set(jsonb_set(ayarlar, '{siralama,esitlik}', '"ortak"'), '{lig,esitlik}', '"ortak"')
 where id = 'halka';
