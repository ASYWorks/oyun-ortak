-- Göç 8650: Koku İzi oyun-ortak'a bağlanıyor (Aşama 1, S-3; istekler KI-5, KI-6). Canlıda sunucu verisi yok.
-- Sıralama puan 0–100 (büyük önde), eşitlik ortak (süre yok, ACIK_KONULAR A-7). Lig ayarı hazır ama yayın kararına dek
-- bayraklar.kapali içinde 'lig'. koku.gunluk: günün seviyesi; çözüm ve usta yalnız sunucuda (dogrula-koku, oyun deposunda).
-- Açılmış gün değişemez, silinemez; bilinçli düzeltme `set koku.duzeltme = 'evet'`. Oyuncuya ait tablo yok.

create schema if not exists koku;
grant usage on schema koku to service_role;
alter default privileges in schema koku revoke all on tables from anon, authenticated, public;
alter default privileges in schema koku revoke execute on functions from anon, authenticated, public;
alter default privileges in schema koku grant all on tables to service_role;

insert into ortak.oyunlar (id, ad, ayarlar) values ('koku', 'Koku İzi', '{"ad":{"en_az":3,"en_cok":20,"degistirme_gun":30},"yayin":"onizleme","siralama":{"yon":"azalan","esitlik":"ortak","dagilim_esigi":50},"lig":{"kademeler":["İz Arayan","İz Süren","Koku Bilen","Rüzgar Okuyan","Orman Ustası"],"grup_boyu":30,"cikis_orani":0.2,"inis_orani":0.2,"en_iyi_gun":5,"esitlik":"ortak","bant_genisligi":0},"bayraklar":{"kapali":["lig"]},"odeme":{"revenuecat_uygulamalari":[]}}') on conflict (id) do nothing;

create table koku.gunluk (
  gun date primary key,
  sira int not null check (sira > 0),        -- havuzdaki gün no (1 = Pazartesi)
  seviye jsonb not null,                     -- istemciye giden cevapsız kurgu
  par int not null check (par > 0),          -- en iyi + 2
  usta int not null check (usta > 0),        -- en iyi; istemciye yalnız çözümden sonra
  cozum jsonb not null,                      -- motor Eylem[]; istemciye gitmez
  icerik_hash text not null,
  rules_version int not null,
  icerik_surumu text not null,
  yukleme timestamptz not null default now()
);
alter table koku.gunluk enable row level security; -- politika yok: yalnız servis rolü
revoke all on koku.gunluk from public, anon, authenticated;
grant all on koku.gunluk to service_role;

create function koku.acilmis_gun_koru() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.gun <= ortak.bugun() and coalesce(current_setting('koku.duzeltme', true), '') <> 'evet'
     and (tg_op = 'DELETE' or (old.seviye, old.par, old.usta, old.cozum, old.icerik_hash, old.rules_version)
          is distinct from (new.seviye, new.par, new.usta, new.cozum, new.icerik_hash, new.rules_version)) then
    raise exception 'acilmis_gun_degisemez' using errcode = 'P0001',
      hint = 'Bilinçli düzeltme: aynı oturumda set koku.duzeltme = ''evet''.';
  end if;
  return coalesce(new, old);
end $$;
create trigger acilmis_gun_koru before update or delete on koku.gunluk for each row execute function koku.acilmis_gun_koru();
revoke execute on function koku.acilmis_gun_koru() from public;
create trigger yonetim_kaydi after insert or update or delete on koku.gunluk for each row execute function ortak.yonetim_kaydet('gun');

create function public.koku_gunluk_oku(p_gun date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('gun', g.gun, 'sira', g.sira, 'seviye', g.seviye, 'par', g.par, 'usta', g.usta, 'cozum', g.cozum,
                            'icerik_hash', g.icerik_hash, 'rules_version', g.rules_version, 'icerik_surumu', g.icerik_surumu)
  from koku.gunluk g where g.gun = p_gun
$$;

-- Yükleme: [{gun, sira, seviye, par, usta, cozum, icerik_hash, rules_version}] ve sürüm. Eksik gün eklenir; var olan yalnız
-- gelecekte ve değiştiyse güncellenir. Dönüş: { yazilan, atlanan, son_gun, kalan_gun }.
create function public.koku_gunluk_yukle(p_satirlar jsonb, p_surum text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yazilan int; toplam int := jsonb_array_length(p_satirlar);
begin
  with girdi as (
    select (x ->> 'gun')::date as gun, (x ->> 'sira')::int as sira, x -> 'seviye' as seviye, (x ->> 'par')::int as par,
           (x ->> 'usta')::int as usta, x -> 'cozum' as cozum, x ->> 'icerik_hash' as icerik_hash, (x ->> 'rules_version')::int as rules_version
    from jsonb_array_elements(p_satirlar) x
  ), yaz as (
    insert into koku.gunluk as g (gun, sira, seviye, par, usta, cozum, icerik_hash, rules_version, icerik_surumu)
    select gun, sira, seviye, par, usta, cozum, icerik_hash, rules_version, p_surum from girdi
    on conflict (gun) do update set sira = excluded.sira, seviye = excluded.seviye, par = excluded.par, usta = excluded.usta,
      cozum = excluded.cozum, icerik_hash = excluded.icerik_hash, rules_version = excluded.rules_version,
      icerik_surumu = excluded.icerik_surumu, yukleme = now()
      where g.gun > ortak.bugun() and (g.seviye, g.par, g.usta, g.cozum, g.icerik_hash, g.rules_version)
            is distinct from (excluded.seviye, excluded.par, excluded.usta, excluded.cozum, excluded.icerik_hash, excluded.rules_version)
    returning 1
  ) select count(*) into yazilan from yaz;
  return jsonb_build_object('yazilan', yazilan, 'atlanan', toplam - yazilan,
    'son_gun', (select max(gun) from koku.gunluk), 'kalan_gun', (select max(gun) - ortak.bugun() from koku.gunluk));
end $$;

revoke all on function public.koku_gunluk_oku(date), public.koku_gunluk_yukle(jsonb, text) from public, anon, authenticated;
grant execute on function public.koku_gunluk_oku(date), public.koku_gunluk_yukle(jsonb, text) to service_role;
