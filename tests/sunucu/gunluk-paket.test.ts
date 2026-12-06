// Göç 8730: ORT-GUNPAKETI — günde 3 alt oyunluk paket, oyun başına 'kesif' ve 'yaris' lig birimi.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { oyunuTemizle, sql } from "./yardimci.ts";

const [{ bu, gecen, ayar }] = await sql`
  select ortak.iso_hafta(ortak.bugun())::text as bu, (ortak.iso_hafta(ortak.bugun()) - 7)::text as gecen,
         (select ayarlar from ortak.oyunlar where id = 'deneme') as ayar`;
const gunu = (hafta: string, n: number) => {
  const d = new Date(`${hafta}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const ayarla = (k1: string, v: unknown) =>
  v === undefined
    ? sql`update ortak.oyunlar set ayarlar = ayarlar - ${k1} where id = 'deneme'`
    : sql`update ortak.oyunlar set ayarlar = ayarlar || jsonb_build_object(${k1}::text, ${sql.json(v as never)}::jsonb) where id = 'deneme'`;

before(async () => {
  await oyunuTemizle();
  await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
  await sql`update ortak.oyunlar set ayarlar = jsonb_set(ayarlar, '{siralama,ikincil_baslangic}', to_jsonb(${gecen}::text), true) where id = 'deneme'`;
});
after(async () => {
  await sql`update ortak.oyunlar set ayarlar = ${sql.json(ayar)} where id = 'deneme'`;
  await oyunuTemizle();
  await sql.end();
});

async function oyuncu() {
  const [{ id }] = await sql`insert into auth.users (id, aud, role, is_anonymous) values (gen_random_uuid(), 'authenticated', 'authenticated', false) returning id`;
  const ad = `P${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await sql`insert into ortak.oyuncular (oyun_id, kullanici_id, ad, ad_anahtari, ad_otomatik) values ('deneme', ${id}, ${ad}, ortak.ad_anahtari(${ad}), false)`;
  return id as string;
}
const kesif = (id: string, gun: string, alt: string, puan: number) =>
  sql`select ortak.skor_yaz('deneme', ${id}, 'alt', ${`${gun}:${alt}:daily`}, ${puan}, gen_random_uuid(), null, ${puan})`;
const yaris = (id: string, gun: string, alt: string, ms: number, cozulmedi = false) =>
  sql`select ortak.skor_yaz('deneme', ${id}, 'alt', ${`${gun}:${alt}:race`}, 100, gen_random_uuid(), ${ms}, null, null,
        ${cozulmedi ? ["cozulmedi"] : []})`;
const puan = async (id: string, birim: string, hafta = bu) =>
  (await sql`select puan::int p from ortak.alt_lig_uyeleri where kullanici_id = ${id} and birim = ${birim} and hafta = ${hafta}`)[0]?.p;

test("ayar yokken paket birimi yok (eski davranış)", async () => {
  await ayarla("gunluk_paket", undefined);
  try {
    const id = await oyuncu();
    await kesif(id, gunu(bu, 0), "pk0", 70);
    assert.equal((await sql`select count(*)::int n from ortak.alt_lig_uyeleri where kullanici_id = ${id}`)[0]!.n, 0);
  } finally {
    await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
  }
});

test("kesif: günün 3 puanı toplanır, 'boyut' üstü sayılmaz; iki oyuncu farklı alt oyunlarda aynı birimde", async () => {
  const a = await oyuncu();
  const b = await oyuncu();
  const g = gunu(bu, 1);
  await kesif(a, g, "pk1a", 80);
  await kesif(a, g, "pk1b", 70);
  await kesif(a, g, "pk1c", 60);
  await kesif(a, g, "pk1d", 50); // 4. bulmaca: en iyi 3 sayılır
  await kesif(a, gunu(bu, 2), "pk1a", 100);
  await kesif(b, g, "pk1e", 40);
  assert.equal(await puan(a, "kesif"), 310);
  assert.equal(await puan(b, "kesif"), 40);
  const [r] = await sql`select count(distinct grup_id)::int n from ortak.alt_lig_uyeleri where kullanici_id in (${a}, ${b}) and birim = 'kesif'`;
  assert.equal(r!.n, 1);
});

test("kesif: haftanın en iyi 5 günü", async () => {
  const id = await oyuncu();
  for (let i = 0; i < 6; i++) await kesif(id, gunu(bu, i), "pk2", 10 * (i + 1));
  assert.equal(await puan(id, "kesif"), 60 + 50 + 40 + 30 + 20);
});

test("yaris: bulmaca başı grup içi yüzdelik, günün ortalaması (oynanmayan ve çözülemeyen 0)", async () => {
  const a = await oyuncu();
  const b = await oyuncu();
  const g = gunu(bu, 3);
  await yaris(a, g, "pk3a", 10);
  await yaris(a, g, "pk3b", 20);
  await yaris(b, g, "pk3a", 30);
  await yaris(b, g, "pk3b", 5, true);
  await yaris(b, g, "pk3c", 5);
  // a: pk3a 100, pk3b 100, pk3c oynanmadı → 200/3 = 67. b: pk3a 50, pk3b 0, pk3c 100 → 150/3 = 50.
  assert.equal(await puan(a, "yaris"), 67);
  assert.equal(await puan(b, "yaris"), 50);
  const d = await sql.begin(async (t) => {
    await t`select set_config('request.jwt.claims', ${JSON.stringify({ sub: a, role: "authenticated" })}, true)`;
    return t`select ortak.lig_durumu('deneme', 'yaris') l, ortak.liglerim('deneme') m`;
  });
  assert.equal(d[0]!.l.alt, "yaris");
  assert.equal(d[0]!.l.katildi, true);
  assert.equal(d[0]!.l.uyeler.find((u: { ben: boolean }) => u.ben).puan, 67);
  assert.ok(d[0]!.m.some((x: { alt: string; puan: number }) => x.alt === "yaris" && x.puan === 67));
});

test("baslangic öncesi günler paket birimine girmez", async () => {
  await ayarla("gunluk_paket", { baslangic: gunu(bu, 6), boyut: 3 });
  try {
    const id = await oyuncu();
    await kesif(id, gunu(bu, 5), "pk4", 90);
    assert.equal(await puan(id, "kesif"), undefined);
  } finally {
    await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
  }
});

test("küçük grupta (2 kişi) kapanışta en az 1 terfi", async () => {
  const a = await oyuncu();
  const b = await oyuncu();
  await kesif(a, gunu(gecen, 0), "pk5", 90);
  await kesif(b, gunu(gecen, 0), "pk5", 40);
  await sql`select ortak.alt_lig_kapat()`;
  const r = await sql`select kullanici_id, sonuc from ortak.alt_lig_uyeleri where kullanici_id in (${a}, ${b}) and birim = 'kesif'`;
  assert.equal(r.find((x) => x.kullanici_id === a)!.sonuc, "cikti");
  assert.equal(r.find((x) => x.kullanici_id === b)!.sonuc, "kaldi");
  const [k] = await sql`select kademe from ortak.alt_lig_kademeleri where kullanici_id = ${a} and birim = 'kesif'`;
  assert.equal(k!.kademe, 1);
});

test("8830: paketli oyunda eski genel lige yazılmaz (gun_toplami_yaz ve skor_yaz); paket yokken yazılır", async () => {
  const eski = async (id: string) =>
    (await sql`select count(*)::int n from ortak.lig_uyeleri where oyun_id = 'deneme' and kullanici_id = ${id}`)[0]!.n;
  const [{ lig }] = await sql`select ayarlar ? 'lig' as lig from ortak.oyunlar where id = 'deneme'`;
  if (!lig) await ayarla("lig", { kademeler: ["Bronz", "Gümüş"], grup: 30 });
  try {
    const a = await oyuncu(), b = await oyuncu();
    await sql`select ortak.gun_toplami_yaz('deneme', ${a}, ${gunu(bu, 0)}, 150)`;
    await sql`select ortak.skor_yaz('deneme', ${b}, 'gunluk', ${gunu(bu, 0)}, 40, gen_random_uuid(), null, 40)`;
    assert.equal(await eski(a), 0);
    assert.equal(await eski(b), 0);
    await ayarla("gunluk_paket", undefined);
    try {
      const c = await oyuncu();
      await sql`select ortak.gun_toplami_yaz('deneme', ${c}, ${gunu(bu, 0)}, 150)`;
      assert.equal(await eski(c), 1, "paket yokken eski lig sürer");
    } finally {
      await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
    }
  } finally {
    if (!lig) await ayarla("lig", undefined);
  }
});

test("8830 (oyun-qa H1): sonuçsuz kapanan eski lig grubu lig_durumu'nda 'katıldın/eşik' ve 'önceki: sonuç yok' vermez", async () => {
  const [{ lig }] = await sql`select ayarlar ? 'lig' as lig from ortak.oyunlar where id = 'deneme'`;
  if (!lig) await ayarla("lig", { kademeler: ["Bronz", "Gümüş"], grup: 30 });
  await ayarla("gunluk_paket", undefined);
  try {
    const ids = [await oyuncu(), await oyuncu(), await oyuncu()];
    for (const id of ids) await sql`select ortak.gun_toplami_yaz('deneme', ${id}, ${gunu(bu, 0)}, 100)`;
    await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
    // 8830'daki kapanış (bu hafta, paketli oyun)
    await sql`update ortak.lig_gruplari g set kapandi = true where not g.kapandi and g.hafta >= ortak.iso_hafta(ortak.bugun())
                and exists (select 1 from ortak.oyunlar o where o.id = g.oyun_id and o.ayarlar ? 'gunluk_paket')`;
    const [{ pid }] = await sql`select profil_id as pid from ortak.oyuncular where oyun_id = 'deneme' and kullanici_id = ${ids[1]}`;
    const { durum, alt, liglerim, gecmis, profil } = await sql.begin(async (t) => {
      await t`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ids[0], role: "authenticated" })}, true)`;
      return {
        durum: (await t`select ortak.lig_durumu('deneme') as d`)[0]!.d,
        alt: (await t`select ortak.lig_durumu('deneme', 'pkz') as d`)[0]!.d,
        liglerim: (await t`select ortak.liglerim('deneme') as d`)[0]!.d,
        gecmis: (await t`select ortak.lig_gecmisi('deneme') as d`)[0]!.d,
        profil: pid ? (await t`select ortak.profil('deneme', ${pid}) as d`)[0]!.d : null,
      };
    });
    assert.equal(durum.katildi, false);
    assert.equal(durum.esik, null);
    assert.equal(durum.onceki, null);
    // LIG-OK (8850): öbür okuma uçları da sonuçsuz kapanan grubu göstermez
    assert.deepEqual(alt.uyeler, []);
    assert.ok(!liglerim.some((l: { alt: string }) => l.alt === "gunluk"), JSON.stringify(liglerim));
    assert.deepEqual(gecmis, []);
    // oyun-qa 0.31.0: koşul testi sessizce atlatmasın; profil açık olmalı ve lig sırası göstermemeli
    assert.ok(profil && !profil.gizli, `profil okunamadı: ${JSON.stringify(profil)}`);
    assert.equal(profil.lig ?? null, null);
  } finally {
    await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
    if (!lig) await ayarla("lig", undefined);
  }
});

test("8860 (BG-17): paketli oyunda 'gunluk' (Keşif gün toplamı) ikincilli değil, Yarış ikincilli; paket yokken eski davranış", async () => {
  const ik = async (tur: string, donem: string) => (await sql`select ortak.ikincilli('deneme', ${tur}, ${donem}) as v`)[0]!.v as boolean;
  const g = gunu(bu, 0);
  const esitlik = (e: string) => sql`update ortak.oyunlar set ayarlar = jsonb_set(ayarlar, '{siralama,esitlik}', to_jsonb(${e}::text)) where id = 'deneme'`;
  await esitlik("ortak"); // deneme'nin genel 'ikincil' ayarı kip kuralını gölgelemesin; yalnız ikincil_baslangic kuralı sınanır
  try {
    assert.equal(await ik("gunluk", g), false);
    assert.equal(await ik("alt", `${g}:pk1:race`), true);
    await ayarla("gunluk_paket", undefined);
    try {
      assert.equal(await ik("gunluk", g), true);
    } finally {
      await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
    }
  } finally {
    await esitlik("ikincil");
  }
  // Gerçek BG ayarı (puan-hakemi 0.31.0): sezgi'nin genel esitlik'i 'ikincil' yapılırsa gizli süre sessizce geri gelir
  const [{ v }] = await sql`select ortak.ikincilli('sezgi', 'gunluk', ortak.bugun()::text) as v`;
  assert.equal(v, false, "sezgi Keşif gün toplamı ikincilli olmamalı");
  // paketten önceki gün eski kuralda kalır (kod-gozden-gecirici 0.31.0)
  await esitlik("ortak");
  try {
    await ayarla("gunluk_paket", { baslangic: gunu(bu, 1), boyut: 3 });
    assert.equal(await ik("gunluk", gunu(bu, 0)), true, "paket başlangıcından önceki gün ikincilli kalır");
  } finally {
    await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
    await esitlik("ikincil");
  }
});

test("PAKET-1 (8890): paket_acik tarihli tek yardımcı; paket açık gün genel esitlik='ikincil' olsa da ortak sıra; eski lig kapısı tarihli", async () => {
  const acik = async (gun: string) => (await sql`select ortak.paket_acik('deneme', ${gun}) as v`)[0]!.v as boolean;
  const ik = async (gun: string) => (await sql`select ortak.ikincilli('deneme', 'gunluk', ${gun}) as v`)[0]!.v as boolean;
  const esitlik = (e: string) => sql`update ortak.oyunlar set ayarlar = jsonb_set(ayarlar, '{siralama,esitlik}', to_jsonb(${e}::text)) where id = 'deneme'`;
  await esitlik("ikincil");
  try {
    assert.equal(await acik(gunu(bu, 0)), true);
    assert.equal(await ik(gunu(bu, 0)), false, "paket açık gün: esitlik='ikincil' istisnayı gölgelemez");
    assert.equal(await ik(`${gunu(bu, 0)}:x`), false);
    await ayarla("gunluk_paket", { baslangic: gunu(bu, 1), boyut: 3 });
    assert.equal(await acik(gunu(bu, 0)), false, "başlangıçtan önce kapalı");
    assert.equal(await ik(gunu(bu, 0)), true, "paketten önceki gün genel esitlik geçerli");
    await ayarla("gunluk_paket", { boyut: 3 });
    assert.equal(await acik(gunu(bu, 0)), false, "başlangıçsız paket açılmamış sayılır");
  } finally {
    await ayarla("gunluk_paket", { baslangic: gecen, boyut: 3 });
  }
  for (const f of ["gun_toplami_yaz", "skor_yaz"]) {
    const [{ d }] = await sql`select string_agg(pg_get_functiondef(p.oid), '') as d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'ortak' and p.proname = ${f}`;
    assert.match(d, /paket_acik\(p_oyun/, `${f} eski lig kapısı tarihli`);
    assert.doesNotMatch(d, /not ayarlar \? 'gunluk_paket'/, `${f} tarihsiz kapı kalmamalı`);
  }
});
