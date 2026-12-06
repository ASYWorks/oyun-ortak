-- 0.31.2 G-sunucu (6 Aralık).
-- PAKET-1 (kod-gozden-gecirici + puan-hakemi 0.31.0): "paket açık mı" tek yardımcıda: ortak.paket_acik(oyun, gün).
--   Paket ayarı (ayarlar.gunluk_paket) var ve gün >= baslangic (baslangic yoksa hiç açılmamış; 8730 alt_lig_birimi kuralı).
--   - ikincilli: paket açık günün 'gunluk' satırı (Keşif gün toplamı) genel siralama.esitlik='ikincil' olsa da ortak sıra alır.
--   - gun_toplami_yaz / skor_yaz: eski genel lige yazma kapısı tarihli (8830 tarihsizdi: ileri tarihli paket açılan oyunda
--     eski lig başlangıçtan önce kapanıyordu). Gövdeler 8830 ile aynı, yalnız koşul.
--   paket_birimi_mi tarihsiz kalır: 'kesif'/'yaris' birimi yalnız alt_lig_birimi'nden (tarihli) ya da paket istemcisinden gelir.
-- GUV-6b (kurucu 6 Aralık "kapansın"): önizlemedeki/sıralaması kapalı oyunda arkadaş tablosu ve BG'nin ziyaretçiye açık
--   genel görünümleri (sezgi.board_week_v, board_all_time_v) testçi olmayana boş; ortak.siralama (8820) ile aynı kural.
-- HAK-T notu: hakki_var testçiye her hakkı açar, haklarim açmaz (8330, bilinçli: testçi satın alma akışını görebilsin).
--   8880 başındaki "hakki_var ve haklarim aynı sonucu verir" sözü yalnız kapsayıcı kuralı içindir.

create or replace function ortak.paket_acik(p_oyun text, p_gun text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select left(p_gun, 10) >= coalesce(ayarlar -> 'gunluk_paket' ->> 'baslangic', '9999-12-31')
                     from ortak.oyunlar where id = p_oyun and ayarlar ? 'gunluk_paket'), false)
$$;
revoke execute on function ortak.paket_acik(text, text) from public, anon, authenticated;

create or replace function ortak.ikincilli(p_oyun text, p_tur text, p_donem text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_tur = 'gunluk' and ortak.paket_acik(p_oyun, p_donem) then false else coalesce((
    select coalesce(a ->> 'esitlik', 'ortak') = 'ikincil'
        or (a ? 'ikincil_baslangic' and left(p_donem, 10) >= a ->> 'ikincil_baslangic'
            and (p_tur = 'gunluk' or (p_tur = 'alt' and split_part(p_donem, ':', 3) in ('yaris', 'race'))))
    from (select coalesce(ayarlar -> 'siralama', '{}') as a from ortak.oyunlar where id = p_oyun) x), false) end
$$;

create or replace function ortak.alt_lig_birimi(p_oyun text, p_donem text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when o.ayarlar ? 'gunluk_paket' then
      case when ortak.paket_acik(p_oyun, p_donem)
                and split_part(p_donem, ':', 3) in ('daily', 'race', 'kesif', 'yaris')
           then case split_part(p_donem, ':', 3) when 'daily' then 'kesif' when 'race' then 'yaris'
                else split_part(p_donem, ':', 3) end end
    when coalesce((o.ayarlar -> 'bayraklar' ->> 'altlig')::boolean, false)
         and (not (o.ayarlar ? 'alt_oyunlar') or (o.ayarlar -> 'alt_oyunlar') ? split_part(p_donem, ':', 2))
      then ortak.donem_birimi(p_donem) end
  from ortak.oyunlar o
  where o.id = p_oyun and o.ayarlar ? 'lig'
    and p_donem ~ '^\d{4}-\d{2}-\d{2}:[a-z0-9_-]{1,32}(:[a-z0-9_]{1,16})?$'
$$;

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
  -- 8830/8890: paket açık günde (ortak.paket_acik) eski genel lige yazılmaz; ligler paket birimleri (alt_lig_*).
  if exists (select 1 from ortak.oyunlar where id = p_oyun and ayarlar ? 'lig') and not ortak.paket_acik(p_oyun, p_gun) then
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

  -- 8830/8890: paket açık günde eski genel lige yazılmaz.
  if p_tur = 'gunluk' and exists (select 1 from ortak.oyunlar where id = p_oyun and ayarlar ? 'lig') and not ortak.paket_acik(p_oyun, p_donem) then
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

create or replace function ortak.arkadas_tablosu(p_oyun text, p_tur text, p_donem text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := ortak.kim();
  a jsonb;
  ikincilli boolean;
begin
  if not ortak.hiz_siniri('arkadas_tablo:' || u, 60, 60) then raise exception 'cok_istek' using errcode = '54000'; end if;
  if p_tur not in ('gunluk', 'etkinlik', 'alt', 'hafta') then raise exception 'tur_gecersiz'; end if;
  select coalesce(ayarlar -> 'siralama', '{}') into a from ortak.oyunlar where id = p_oyun;
  if not found then raise exception 'oyun_yok'; end if;
  -- GUV-6b (kurucu 6 Aralık): önizleme/kapalı bayrağında testçi olmayana boş tablo (ortak.siralama ile aynı kural).
  if auth.role() is distinct from 'service_role' and coalesce(ortak.etkin_bayraklar(p_oyun, u) -> 'kapali', '[]'::jsonb) ? 'siralama' then
    return jsonb_build_object('satirlar', '[]'::jsonb);
  end if;
  ikincilli := case when p_tur = 'hafta' then coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' else ortak.ikincilli(p_oyun, p_tur, p_donem) end;
  return jsonb_build_object('satirlar', coalesce((
    select jsonb_agg(jsonb_build_object('sira', x.sira, 'ad', x.ad, 'puan', x.puan, 'ikincil', x.ikincil, 'profil', x.profil, 'ben', x.ben)
                     order by x.sira nulls last, x.ad)
    from (
      select case when k.deger is not null then rank() over (order by k.deger desc nulls last,
                    case when ikincilli then k.ikincil end asc nulls last) end::int as sira,
             o.ad, o.profil_id as profil, k.puan, k.ikincil as ikincil, k.kim = u as ben
      from (
        select kim.id as kim,
               case when p_tur = 'hafta' then l.puan else s.puan end as puan,
               case when p_tur = 'hafta' then l.puan else s.sira_degeri end as deger,
               case when p_tur = 'hafta' then l.ikincil else s.ikincil end as ikincil
        from (select u as id union select arkadas_id from ortak.arkadasliklar where oyun_id = p_oyun and kullanici_id = u) kim
        left join ortak.skorlar s on p_tur <> 'hafta' and s.oyun_id = p_oyun and s.tur = p_tur and s.donem = p_donem and s.kullanici_id = kim.id
        left join ortak.lig_uyeleri l on p_tur = 'hafta' and l.oyun_id = p_oyun and l.hafta::text = p_donem and l.kullanici_id = kim.id
      ) k
      join ortak.oyuncular o on o.oyun_id = p_oyun and o.kullanici_id = k.kim
    ) x), '[]'::jsonb));
end $$;

-- GUV-6b: BG genel görünümleri (7400 tanımı, yalnız süzgeç). Süzgeç işlevi ziyaretçiye açık, yalnız bool döner.
create or replace function sezgi.tablo_acik() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.role() = 'service_role'
      or not coalesce(ortak.etkin_bayraklar('sezgi', auth.uid()) -> 'kapali', '[]'::jsonb) ? 'siralama'
$$;
revoke all on function sezgi.tablo_acik() from public;
grant execute on function sezgi.tablo_acik() to anon, authenticated, service_role;

create or replace view sezgi.board_week_v as
  select week_start, username, avatar, total, total_ms, days, rank, puan, ikincil, user_id = (select auth.uid()) as ben
  from sezgi.board_week b where sezgi.tablo_acik();
create or replace view sezgi.board_all_time_v as
  select username, avatar, total, total_ms, days, rank, puan, ikincil, user_id = (select auth.uid()) as ben
  from sezgi.board_all_time b where sezgi.tablo_acik();
