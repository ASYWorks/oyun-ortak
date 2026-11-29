-- BEKLEYEN GÖÇ (HK-34; göç klasörü dışında, db push götürmesin). Halka süre kipi ön koşulu (ADIL_PUAN §0b.2, kurucu 29 Kasım):
-- bugünün günlük bulmacası yalnız deneme açılınca, dogrula-halka "basla" yanıtıyla verilir. Geçmiş günler (arşiv) oturumsuz açık kalır.
-- Gönderim: Halka istemci + dogrula-halka hazır olunca önce test, e2e, sonra 7 Aralık 00:00'dan önce canlı ve --islev aynı pencerede.
-- Taşınırken yeni numara alır; test: oturumsuz halka_gunluk_dosya(bugün) null, dün dosya döner, sarmalayıcı anon/authenticated'a kapalı.

-- Herkese açık okuma yalnız geçmiş günler (bugün ve gelecek null).
create or replace function public.halka_gunluk_dosya(p_tarih date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select g.dosya from halka.gunluk_bulmacalar g where g.tarih = p_tarih and g.tarih < ortak.bugun() and not halka.ozellik_kapali('gunluk')
$$;

-- Bugünün dosyası: yalnız servis rolü (dogrula-halka "basla"). Özellik ve hak denetimi işlevde (testçi/önizleme dahil).
create or replace function public.halka_dogrula_gunluk_dosya(p_tarih date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select g.dosya from halka.gunluk_bulmacalar g where g.tarih = p_tarih and g.tarih <= ortak.bugun()
$$;
revoke all on function public.halka_dogrula_gunluk_dosya(date) from public, anon, authenticated;
grant execute on function public.halka_dogrula_gunluk_dosya(date) to service_role;

-- halka_gunluk_dizin değişmez: dizin satırı yalnız tarih, numara ve zorluk taşır (Halka, HK-34 madde 3).
