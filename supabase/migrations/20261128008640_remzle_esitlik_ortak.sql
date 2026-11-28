-- Göç 8640: Remzle'de eşit puan aynı sırayı alır (kurucu 28 Kasım, puan v3 kararıyla; v3'te 100 alan oran yüksek).
-- Ayarda gün kapısı yok; Remzle önizlemede olduğundan şimdi geçerli olması yalnız testçi skorlarını etkiler (yayın günü
-- yayin-temizligi önizleme skorlarını siler). dogrula-remzle ikincil yazmaya devam eder (yalnız kayıt).
update ortak.oyunlar
   set ayarlar = jsonb_set(ayarlar, '{siralama,esitlik}', '"ortak"')
 where id = 'remzle';
