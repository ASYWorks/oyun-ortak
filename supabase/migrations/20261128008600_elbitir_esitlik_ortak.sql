-- Göç 8600 (EB-8): El Bitir'de eşit puan aynı sırayı alır (kurucu 28 Kasım, ADIL_PUAN §0.1; El Bitir KARARLAR 76):
-- süre oyuncuya görünmüyordu, sırayı belirleyemez. dogrula-elbitir ikincil yazmaya devam eder (yalnız kayıt). Lig ayarı yok.
update ortak.oyunlar
   set ayarlar = jsonb_set(ayarlar, '{siralama,esitlik}', '"ortak"')
 where id = 'elbitir';
