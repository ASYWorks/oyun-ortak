-- Göç 8670 (EB-9): El Bitir ligi (kurucu 28 Kasım karar, 29 Kasım "lig olsun" ile açıldı; KARARLAR 80, ADIL_PUAN §0.3: genel tablo yerine arkadaş tablosu + lig).
-- Grup ≤30, haftanın en iyi 5 günü, eşit puan aynı sıra, etkinlik eşleşmesi açık (varsayılan), terfi/düşme 0,2.
-- skor_yaz lig ayarı varsa 'gunluk' skorun lig_puani'ni haftalık lige işler (dogrula-elbitir ligPuani = puan gönderir).
update ortak.oyunlar
   set ayarlar = jsonb_set(ayarlar, '{lig}', '{"kademeler":["Çırak","Kalfa","Müdavim","Usta","Pir"],"grup_boyu":30,"cikis_orani":0.2,"inis_orani":0.2,"en_iyi_gun":5,"esitlik":"ortak","bant_genisligi":0}'::jsonb, true)
 where id = 'elbitir';
