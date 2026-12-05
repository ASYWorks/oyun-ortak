-- Kurucu kararı (5 Aralık gece; BG genel denetimi GD-20261205-44, puan-hakemi B3, ADIL_PUAN §0.1/§0.3):
-- paketli oyunda (bugün yalnız sezgi) eski genel Keşif ligi kapanır. Paket ligleri (kesif/yaris, alt_lig_*) ödül
-- vermeye devam eder. Gizli süre eşitliğiyle sıralanan, oyuncunun görmediği ligde terfi ve kademe ödülü verilmez.
-- 1) gun_toplami_yaz ve skor_yaz paketli oyunda lig_ata / lig_puani_guncelle çağırmaz (gövde 002300 ile aynı, yalnız koşul).
-- 2) Paketli oyunların açık eski lig grupları sonuçsuz kapanır: sıra, terfi/düşme, kademe ve ödül yazılmaz; veri silinmez.

create or replace function ortak.gun_toplami_yaz(p_oyun text, p_kullanici uuid, p_gun text, p_toplam numeric,
  p_ikincil numeric default null, p_cihaz text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_hafta date; v_puan numeric;
begin
  if p_gun !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'gun_gecersiz'; end if;
  if p_toplam < 0 then raise exception 'toplam_gecersiz'; end if;
  if exists (select 1 from auth.users where id = p_kullanici and is_anonymous) then
    return jsonb_build_object('gun', p_gun, 'durum', 'misafir');
  end if;
  if not exists (select 1 from ortak.oyuncular o where o.oyun_id = p_oyun and o.kullanici_id = p_kullanici
                 and o.ad is not null and not o.ad_otomatik) then
    return jsonb_build_object('gun', p_gun, 'durum', 'ad_gerekli');
  end if;
  insert into ortak.oyuncular (oyun_id, kullanici_id) values (p_oyun, p_kullanici)
    on conflict (oyun_id, kullanici_id) do update set son_gorulme = now();
  if ortak.kurulum_baska_hesap(p_oyun, p_cihaz, p_gun, p_kullanici) then
    return jsonb_build_object('gun', p_gun, 'durum', 'cihaz');
  end if;
  insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, ikincil, lig_puani, run_id)
    values (p_oyun, p_kullanici, 'gunluk', p_gun, p_toplam, p_ikincil, p_toplam, gen_random_uuid())
    on conflict (oyun_id, tur, donem, kullanici_id) do update
      set puan = excluded.puan, ikincil = excluded.ikincil, lig_puani = excluded.lig_puani;
  -- 8830: paketli oyunda (ayarlar.gunluk_paket) eski genel lige yazılmaz; ligler paket birimleri (alt_lig_*).
  if exists (select 1 from ortak.oyunlar where id = p_oyun and ayarlar ? 'lig' and not ayarlar ? 'gunluk_paket') then
    v_hafta := ortak.iso_hafta(p_gun::date);
    perform ortak.lig_ata(p_oyun, p_kullanici, v_hafta);
    perform ortak.lig_puani_guncelle(p_oyun, p_kullanici, v_hafta);
    select puan into v_puan from ortak.lig_uyeleri where oyun_id = p_oyun and hafta = v_hafta and kullanici_id = p_kullanici;
  end if;
  return jsonb_build_object('gun', p_gun, 'toplam', p_toplam, 'hafta_puani', v_puan);
end $$;

-- skor_yaz: gövde 8680 ile aynı, yalnız 'gunluk' lig koşulu.
create or replace function ortak.skor_yaz(
  p_oyun text, p_kullanici uuid, p_tur text, p_donem text, p_puan numeric, p_run_id uuid,
  p_ikincil numeric default null, p_lig_puani numeric default null, p_ayrinti jsonb default null,
  p_bayraklar text[] default '{}', p_seviye_puani integer default null, p_cihaz text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_sahip uuid; hafta date; v_birim text;
begin
  -- Gönderim kimliği kullanıcıya bağlı: başkasının runId'si 'tekrar' saymaz, onun skorunu (id) da göstermez.
  select id, kullanici_id into v_id, v_sahip from ortak.skorlar where run_id = p_run_id;
  if v_id is not null and v_sahip is distinct from p_kullanici then return jsonb_build_object('durum', 'run_id'); end if;
  if v_id is not null then
    return jsonb_build_object('durum', 'tekrar', 'id', v_id, 'sira', ortak.kullanici_sirasi(p_oyun, p_tur, p_donem, p_kullanici));
  end if;
  if exists (select 1 from auth.users where id = p_kullanici and is_anonymous) then
    return jsonb_build_object('durum', 'misafir');
  end if;
  if not exists (select 1 from ortak.oyuncular o where o.oyun_id = p_oyun and o.kullanici_id = p_kullanici
                 and o.ad is not null and not o.ad_otomatik) then
    return jsonb_build_object('durum', 'ad_gerekli');
  end if;

  insert into ortak.oyuncular (oyun_id, kullanici_id) values (p_oyun, p_kullanici)
    on conflict (oyun_id, kullanici_id) do update set son_gorulme = now();
  if p_seviye_puani is not null then
    update ortak.oyuncular set seviye_puani = p_seviye_puani where oyun_id = p_oyun and kullanici_id = p_kullanici;
  end if;

  if p_tur = 'gunluk' and ortak.kurulum_baska_hesap(p_oyun, p_cihaz, p_donem, p_kullanici) then
    return jsonb_build_object('durum', 'cihaz');
  end if;

  insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, ikincil, lig_puani, run_id, ayrinti, bayraklar)
  values (p_oyun, p_kullanici, p_tur, p_donem, p_puan, p_ikincil, p_lig_puani, p_run_id, p_ayrinti, p_bayraklar)
  on conflict (oyun_id, tur, donem, kullanici_id) do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('durum', 'prova'); end if;

  -- 8830: paketli oyunda eski genel lige yazılmaz.
  if p_tur = 'gunluk' and exists (select 1 from ortak.oyunlar where id = p_oyun and ayarlar ? 'lig' and not ayarlar ? 'gunluk_paket') then
    hafta := ortak.iso_hafta(p_donem::date);
    if p_lig_puani is not null or ortak.yuzdelik_mi(p_oyun, '', hafta) then
      perform ortak.lig_ata(p_oyun, p_kullanici, hafta);
      perform ortak.lig_puani_guncelle(p_oyun, p_kullanici, hafta);
    end if;
  end if;
  -- ORT-ALTLIG: altlig bayrağı açık oyunda 'alt' skoru kendi biriminin ligine yazılır.
  if p_tur = 'alt' then
    v_birim := ortak.alt_lig_birimi(p_oyun, p_donem);
    if v_birim is not null then
      hafta := ortak.iso_hafta(left(p_donem, 10)::date);
      if p_lig_puani is not null or ortak.yuzdelik_mi(p_oyun, v_birim, hafta) then
        perform ortak.alt_lig_ata(p_oyun, v_birim, p_kullanici, hafta);
        perform ortak.alt_lig_puani_guncelle(p_oyun, v_birim, p_kullanici, hafta);
      end if;
    end if;
  end if;
  return jsonb_build_object('durum', 'yeni', 'id', v_id, 'sira', ortak.kullanici_sirasi(p_oyun, p_tur, p_donem, p_kullanici));
end $$;

update ortak.lig_gruplari g set kapandi = true
where not g.kapandi
  and exists (select 1 from ortak.oyunlar o where o.id = g.oyun_id and o.ayarlar ? 'gunluk_paket');
