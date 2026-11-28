-- BEKLEYEN (Halka puan v6 işlev yüklemesiyle aynı gün göçe alınır, yeni numarayla): Halka'da eşit puan aynı sıra.
-- Bot benzetimi (halka e7036fd): v6'da 100 alan oranı %32–54, ADIL_PUAN §0.5a sınırı %15'in üstünde → eşitlik ortak (RANK).
-- AÇIK SORU (Halka'ya soruldu): bugün siralama.yon = 'artan'; v6 puanı büyük önde ise yon 'azalan' olmalı, sira_degeri anlamı doğrulanmadan uygulanmaz.
update ortak.oyunlar
   set ayarlar = jsonb_set(jsonb_set(ayarlar, '{siralama,esitlik}', '"ortak"'), '{lig,esitlik}', '"ortak"')
 where id = 'halka';
