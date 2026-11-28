-- Göç 8630 (RZ-12): lig_durumu'na yükselme/düşme eşikleri (kapanıştaki formülle aynı: ilk floor(n·cikis_orani) sıra çıkar,
-- son floor(n·inis_orani) sıra iner). esik.yukselme = çıkan son sıra (en üst kademede ya da 0 kişide null),
-- esik.dusme = inen ilk sıra (en alt kademede ya da 0 kişide null). lig_durumu(oyun, alt) aynı nesneyi taban alır.
create or replace function ortak.lig_durumu(p_oyun text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := ortak.kim();
  v_hafta date := ortak.iso_hafta(ortak.bugun());
  a jsonb;
  g bigint;
  o ortak.oyuncular;
  onceki jsonb;
  uyeler jsonb;
  v_kademe int;
  v_n int;
begin
  select ayarlar -> 'lig' into a from ortak.oyunlar where id = p_oyun;
  if a is null then raise exception 'lig_yok'; end if;
  select * into o from ortak.oyuncular where oyun_id = p_oyun and kullanici_id = u;
  select jsonb_build_object('hafta', l.hafta, 'sira', l.sira, 'sonuc', l.sonuc, 'puan', l.puan) into onceki
    from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.kullanici_id = u and gr.kapandi
    order by l.hafta desc limit 1;
  select l.grup_id, gr.kademe into g, v_kademe from ortak.lig_uyeleri l join ortak.lig_gruplari gr on gr.id = l.grup_id
    where l.oyun_id = p_oyun and l.hafta = v_hafta and l.kullanici_id = u;
  -- Kapanıştaki sayımla aynı: yalnız bu hafta günlük skoru olan üyeler (lig_kapat, göç 5600).
  if g is not null then
    select count(*) into v_n from ortak.lig_uyeleri l where l.grup_id = g
      and exists (select 1 from ortak.skorlar s where s.oyun_id = p_oyun and s.kullanici_id = l.kullanici_id
                    and s.tur = 'gunluk' and s.donem between v_hafta::text and (v_hafta + 6)::text);
  end if;

  if g is not null then
    select jsonb_agg(jsonb_build_object('sira', x.sira, 'ad', x.ad, 'puan', x.puan, 'ikincil', x.ikincil, 'profil', x.profil, 'ben', x.ben) order by x.sira, x.ad)
    into uyeler from (
      select rank() over (order by l.puan desc,
               case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end asc nulls last) as sira,
             oy.ad, oy.profil_id as profil, l.puan,
             case when coalesce(a ->> 'esitlik', 'ortak') = 'ikincil' then l.ikincil end as ikincil,
             l.kullanici_id = u as ben
      from ortak.lig_uyeleri l
      left join ortak.oyuncular oy on oy.oyun_id = p_oyun and oy.kullanici_id = l.kullanici_id
      where l.grup_id = g) x;
  end if;

  return jsonb_build_object(
    'hafta', v_hafta,
    'kademe', coalesce(o.kademe, 0),
    'kademe_adi', a -> 'kademeler' ->> coalesce(o.kademe, 0),
    'katildi', g is not null,
    'uyeler', coalesce(uyeler, '[]'::jsonb),
    'onceki', onceki,
    'esik', case when g is null then null else jsonb_build_object(
      'yukselme', case when v_kademe < jsonb_array_length(a -> 'kademeler') - 1
                         and floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2)) > 0
                       then floor(v_n * coalesce((a ->> 'cikis_orani')::numeric, 0.2))::int end,
      'dusme', case when v_kademe > 0 and floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) > 0
                    then (v_n - floor(v_n * coalesce((a ->> 'inis_orani')::numeric, 0.2)) + 1)::int end) end);
end $$;
