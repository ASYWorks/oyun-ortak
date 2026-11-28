-- Göç 8610 (RZ-7): Remzle alt oyun günlükleri (Keşif ve Yarış). Anahtar (gün, kip, motor); tek katman, 3 kademe ipucu.
-- Günün Dosyası (3 katman) remzle.gunluk_anahtar'da kalır. Kurallar aynı: yalnız servis rolü, cevap istemciye gitmez
-- (yalnız özet ve o günün gösterimi), açılmış gün değişemez/silinemez (`set remzle.duzeltme = 'evet'` ile bilinçli düzeltme),
-- her değişiklik yönetim kaydına. Skor biçimi göç 8570'te hazır: tur 'alt', donem '<gün>:<motor>:<kip>' (RZ-8, dogrula-remzle yazar).

create table remzle.alt_gunluk (
  gun date not null,
  kip text not null check (kip in ('kesif', 'yaris')),
  motor text not null check (motor ~ '^[a-z0-9_]{1,32}$'),
  cevap_ozet text not null check (cevap_ozet ~ '^[0-9a-f]{64}$'),
  ipuclari jsonb not null check (jsonb_typeof(ipuclari) = 'array' and jsonb_array_length(ipuclari) = 3),
  zorluk smallint not null,
  gosterim jsonb not null check (jsonb_typeof(gosterim) = 'object'),
  cozum jsonb null check (cozum is null or (
    jsonb_typeof(cozum) = 'object' and jsonb_typeof(cozum -> 'cevap') = 'string'
    and jsonb_typeof(cozum -> 'adimlar') = 'array' and jsonb_array_length(cozum -> 'adimlar') between 1 and 5)),
  icerik_surumu text not null,
  yukleme timestamptz not null default now(),
  primary key (gun, kip, motor)
);
alter table remzle.alt_gunluk enable row level security; -- politika yok: yalnız servis rolü
revoke all on remzle.alt_gunluk from public, anon, authenticated;
grant all on remzle.alt_gunluk to service_role;

create function remzle.alt_acilmis_gun_koru() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.gun <= ortak.bugun() and coalesce(current_setting('remzle.duzeltme', true), '') <> 'evet'
     and (tg_op = 'DELETE' or (old.cevap_ozet, old.ipuclari, old.zorluk, old.gosterim, old.cozum)
          is distinct from (new.cevap_ozet, new.ipuclari, new.zorluk, new.gosterim, new.cozum)) then
    raise exception 'acilmis_gun_degisemez' using errcode = 'P0001',
      hint = 'Bilinçli düzeltme: aynı oturumda set remzle.duzeltme = ''evet''; değişiklik yönetim kaydına düşer.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function remzle.alt_acilmis_gun_koru() from public;
create trigger acilmis_gun_koru before update or delete on remzle.alt_gunluk for each row execute function remzle.alt_acilmis_gun_koru();
create trigger yonetim_kaydi after insert or update or delete on remzle.alt_gunluk for each row execute function ortak.yonetim_kaydet('gun');

-- Bir alt oyunun bir günlük bulmacası; yoksa null. Gelecek gün de okunur (dogrula-remzle yalnız bugünü ister; tarih kapısı orada).
create function public.remzle_alt_oku(p_gun date, p_kip text, p_motor text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('gun', a.gun, 'kip', a.kip, 'motor', a.motor, 'cevap_ozet', a.cevap_ozet, 'ipuclari', a.ipuclari,
                            'zorluk', a.zorluk, 'gosterim', a.gosterim, 'cozum', a.cozum, 'icerik_surumu', a.icerik_surumu)
  from remzle.alt_gunluk a where a.gun = p_gun and a.kip = p_kip and a.motor = p_motor
$$;

-- Yükleme: [{gun, kip, motor, cevap_ozet, ipuclari, zorluk, gosterim, cozum?}] ve sürüm. Eksik satır eklenir; var olan satır
-- yalnız gelecek günde ve sürüm farklıysa güncellenir; açılmış güne dokunulmaz. Dönüş: { yazilan, atlanan, son_gun }.
create function public.remzle_alt_yukle(p_satirlar jsonb, p_surum text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yazilan int; toplam int := jsonb_array_length(p_satirlar);
begin
  with girdi as (
    select (x ->> 'gun')::date as gun, x ->> 'kip' as kip, x ->> 'motor' as motor, x ->> 'cevap_ozet' as cevap_ozet,
           x -> 'ipuclari' as ipuclari, (x ->> 'zorluk')::smallint as zorluk, x -> 'gosterim' as gosterim,
           nullif(x -> 'cozum', 'null'::jsonb) as cozum
    from jsonb_array_elements(p_satirlar) x
  ), yaz as (
    insert into remzle.alt_gunluk as a (gun, kip, motor, cevap_ozet, ipuclari, zorluk, gosterim, cozum, icerik_surumu)
    select gun, kip, motor, cevap_ozet, ipuclari, zorluk, gosterim, cozum, p_surum from girdi
    on conflict (gun, kip, motor) do update set cevap_ozet = excluded.cevap_ozet, ipuclari = excluded.ipuclari,
      zorluk = excluded.zorluk, gosterim = excluded.gosterim, cozum = excluded.cozum,
      icerik_surumu = excluded.icerik_surumu, yukleme = now()
      where a.gun > ortak.bugun() and a.icerik_surumu is distinct from excluded.icerik_surumu
    returning 1
  ) select count(*) into yazilan from yaz;
  return jsonb_build_object('yazilan', yazilan, 'atlanan', toplam - yazilan, 'son_gun', (select max(gun) from remzle.alt_gunluk));
end $$;

revoke all on function public.remzle_alt_oku(date, text, text), public.remzle_alt_yukle(jsonb, text) from public, anon, authenticated;
grant execute on function public.remzle_alt_oku(date, text, text), public.remzle_alt_yukle(jsonb, text) to service_role;
