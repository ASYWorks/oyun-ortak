-- oyun-qa 0.31.0 notu: günlük iş 3 günden eski kurulum özetini siliyordu, kayıt en çok ~4 gün kalıyordu; gizlilik
-- metinleri "3 gün" diyor. İş saatlik: kayıt en çok 3 gün 1 saat kalır. Aynı ad, cron.schedule işi günceller.
select cron.schedule('ortak-kurulum-ozeti-temizle', '45 * * * *',
  $$delete from ortak.kurulum_gunluk where olusturma < now() - interval '3 days'$$);  -- her saat :45
