import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { sql } from "./yardimci.ts";

after(() => sql.end());

/** İstemciye (anon / authenticated) açık olması gereken fonksiyonların tam listesi. Yeni RPC buraya bilerek eklenir. */
const IZINLI = {
  anon: ["ad_anahtari", "ad_bicimi", "ad_uygun", "bugun", "iso_hafta", "oyun_bayraklari", "panel_durumu", "panel_not_ekle", "panel_not_guncelle", "panel_not_sil", "panel_notlar", "profil", "siralama", "yedek_kaydet"],
  authenticated: [
    "acilis", "ad_anahtari", "ad_bicimi", "ad_degistir", "ad_uygun", "arkadas_cikar", "arkadas_ekle", "arkadas_kodum", "arkadas_tablosu", "baglama_odulu_al", "ben", "bildirim_anahtari_sil",
    "bildirim_anahtari_yaz", "bugun", "devir_kodu_al",
    "hakki_var", "haklarim", "hesap_devral", "iso_hafta", "kayit_oku", "kayit_oku_hesapli", "kayit_yaz", "kayit_yaz_hesapli",
    "lig_durumu", "lig_gecmisi", "liglerim", "nabiz", "odul_kaydet", "odullerim", "otomatik_ad", "oyun_bayraklari", "oyun_verisini_sil", "panel_durumu", "panel_not_ekle", "panel_not_guncelle", "panel_not_sil", "panel_notlar", "profil", "profil_ayari", "sakli_ad", "sikayet_et", "siralama", "yas_onayla", "yedek_kaydet",
  ],
};

for (const rol of ["anon", "authenticated"] as const) {
  test(`${rol}: ortak şemasında yalnız izin listesindeki fonksiyonlar çalıştırılabilir`, async () => {
    const satirlar = await sql`
      select distinct p.proname as ad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'ortak' and has_function_privilege(${rol}, p.oid, 'execute')
      order by 1`;
    assert.deepEqual(satirlar.map((r) => r.ad), IZINLI[rol]);
  });

  test(`${rol}: ortak tablolarından yalnız oyunlar ve urunler okunabilir, hiçbirine yazılamaz`, async () => {
    const satirlar = await sql`
      select c.relname as ad, has_table_privilege(${rol}, c.oid, 'select') as oku,
             has_table_privilege(${rol}, c.oid, 'insert,update,delete') as yaz
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'ortak' and c.relkind in ('r', 'v', 'm')`;
    for (const s of satirlar) {
      assert.equal(s.yaz, false, `${s.ad} yazılabilir`);
      assert.equal(s.oku, ["oyunlar", "urunler"].includes(s.ad), `${s.ad} okuma`);
    }
  });
}

test("her ortak tablosunda RLS açık", async () => {
  const kapali = await sql`
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'ortak' and c.relkind = 'r' and not c.relrowsecurity`;
  assert.deepEqual([...kapali], []);
});

/** GUV-4 (5 Aralık): oyun şemalarında istemcinin yetkileri dondurulmuş listeyle aynı olmalı. `public`'in varsayılan ACL'i
 *  yeni tablo ve işleve anon yetkisi verir; RLS'i unutulmuş yeni tablo ya da istenmeden açılan işlev burada düşer.
 *  Bilerek eklenen yetkide listeyi yeniden yaz: `YETKI_YAZ=1 npm run test:sunucu -- tests/sunucu/yetki.test.ts`, farkı gözden geçir. */
const IZIN_DOSYA = new URL("./yetki-izin.json", import.meta.url);
test("GUV-4: public/sezgi/sticky/halka istemci yetkileri izin listesiyle aynı", async () => {
  const islev = await sql`
    select r.rol, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as ad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace, (values ('anon'), ('authenticated')) r(rol)
    where n.nspname in ('public', 'sezgi', 'sticky', 'halka') and has_function_privilege(r.rol, p.oid, 'execute')
    order by 1, 2`;
  const tablo = await sql`
    select r.rol, n.nspname || '.' || c.relname as ad,
      concat_ws(',', case when has_table_privilege(r.rol, c.oid, 'select') then 'select' end,
        case when has_table_privilege(r.rol, c.oid, 'insert') then 'insert' end,
        case when has_table_privilege(r.rol, c.oid, 'update') then 'update' end,
        case when has_table_privilege(r.rol, c.oid, 'delete') then 'delete' end,
        case when not has_table_privilege(r.rol, c.oid, 'select') and has_any_column_privilege(r.rol, c.oid, 'select')
          then 'sutun:' || (select string_agg(a.attname, '|' order by a.attname) from pg_attribute a
                            where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                              and has_column_privilege(r.rol, c.oid, a.attnum, 'select')) end,
        case when not has_table_privilege(r.rol, c.oid, 'update') and has_any_column_privilege(r.rol, c.oid, 'update')
          then 'sutun-yaz' end) as yetki
    from pg_class c join pg_namespace n on n.oid = c.relnamespace, (values ('anon'), ('authenticated')) r(rol)
    where n.nspname in ('public', 'sezgi', 'sticky', 'halka') and c.relkind in ('r', 'v', 'm', 'p')
      and (has_any_column_privilege(r.rol, c.oid, 'select,insert,update') or has_table_privilege(r.rol, c.oid, 'delete'))
    order by 1, 2`;
  const simdi: Record<string, string[]> = {};
  for (const x of islev) (simdi[`${x.rol} islev`] ??= []).push(x.ad);
  for (const x of tablo) (simdi[`${x.rol} tablo`] ??= []).push(`${x.ad}: ${x.yetki}`);
  if (process.env.YETKI_YAZ === "1" || !existsSync(IZIN_DOSYA)) {
    writeFileSync(IZIN_DOSYA, JSON.stringify(simdi, null, 2) + "\n");
    if (process.env.YETKI_YAZ !== "1") assert.fail("yetki-izin.json yoktu, yazıldı; gözden geçirip commit'le");
    return;
  }
  assert.deepEqual(simdi, JSON.parse(readFileSync(IZIN_DOSYA, "utf8")));
});

test("istemcinin eriştiği oyun şemalarında RLS kapalı tablo yok", async () => {
  const kapali = await sql`
    select n.nspname || '.' || c.relname as ad from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'sezgi', 'sticky', 'halka') and c.relkind = 'r' and not c.relrowsecurity
      and (has_table_privilege('anon', c.oid, 'select,insert,update,delete')
           or has_table_privilege('authenticated', c.oid, 'select,insert,update,delete'))`;
  assert.deepEqual(kapali.map((x) => x.ad), []);
});
