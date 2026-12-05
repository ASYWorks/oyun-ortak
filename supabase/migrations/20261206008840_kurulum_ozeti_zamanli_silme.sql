-- BG-18 (BG genel denetimi GD-20261205-70, kurucu 5 Aralık): kurulum özeti (ortak.kurulum_gunluk) 3 günden sonra
-- olasılıklı (her yazmada %1) değil, her gece zamanlanmış işle silinir. Gizlilik metnindeki "3 gün" sözü böylece
-- trafiğe bağlı kalmaz. kurulum_baska_hesap gövdesi 001500 ile aynı, yalnız random() satırı çıktı.

create or replace function ortak.kurulum_baska_hesap(p_oyun text, p_cihaz text, p_donem text, p_kullanici uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare o bytea; sahip uuid;
begin
  if p_cihaz is null then return false; end if;
  o := sha256(convert_to(p_cihaz, 'UTF8'));
  insert into ortak.kurulum_gunluk (oyun_id, kurulum_ozeti, donem, kullanici_id)
    values (p_oyun, o, p_donem, p_kullanici) on conflict do nothing;
  select kullanici_id into sahip from ortak.kurulum_gunluk where oyun_id = p_oyun and kurulum_ozeti = o and donem = p_donem;
  return sahip is distinct from p_kullanici;
end $$;

select cron.schedule('ortak-kurulum-ozeti-temizle', '45 3 * * *',
  $$delete from ortak.kurulum_gunluk where olusturma < now() - interval '3 days'$$);  -- her gün 06:45 İstanbul
