// Göç 8680: ORT-ALTLIG (birim başına lig), ORT-SUREKIPI (yüzdelik lig, gün kapılı eşitlik), ORT-LIGLERIM.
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
const ayarla = (yol: string, deger: unknown) => {
  const [k1, k2] = yol.split(".");
  const v = sql.json(deger as never);
  return k2
    ? sql`update ortak.oyunlar set ayarlar = ayarlar || jsonb_build_object(${k1!}::text, coalesce(ayarlar -> ${k1!}, '{}') || jsonb_build_object(${k2}::text, ${v}::jsonb)) where id = 'deneme'`
    : sql`update ortak.oyunlar set ayarlar = ayarlar || jsonb_build_object(${k1!}::text, ${v}::jsonb) where id = 'deneme'`;
};

before(async () => {
  await oyunuTemizle();
  await ayarla("bayraklar.altlig", true);
});
after(async () => {
  await sql`update ortak.oyunlar set ayarlar = ${sql.json(ayar)} where id = 'deneme'`;
  await oyunuTemizle();
  await sql.end();
});

async function oyuncu(kademe = 0) {
  const [{ id }] = await sql`insert into auth.users (id, aud, role, is_anonymous) values (gen_random_uuid(), 'authenticated', 'authenticated', false) returning id`;
  const ad = `A${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await sql`insert into ortak.oyuncular (oyun_id, kullanici_id, kademe, ad, ad_anahtari, ad_otomatik) values ('deneme', ${id}, ${kademe}, ${ad}, ortak.ad_anahtari(${ad}), false)`;
  return id as string;
}
const alt = (id: string, donem: string, puan: number, lig: number | null, ikincil: number | null = null, bayrak: string[] = []) =>
  sql`select ortak.skor_yaz('deneme', ${id}, 'alt', ${donem}, ${puan}, gen_random_uuid(), ${ikincil}, ${lig}, null, ${bayrak})`;
const gunluk = (id: string, gun: string, puan: number, lig: number | null) =>
  sql`select ortak.skor_yaz('deneme', ${id}, 'gunluk', ${gun}, ${puan}, gen_random_uuid(), 1, ${lig})`;
async function olarak<T>(id: string, f: (t: typeof sql) => Promise<T>): Promise<T> {
  return sql.begin(async (t) => {
    await t`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: "authenticated" })}, true)`;
    return f(t as unknown as typeof sql);
  }) as Promise<T>;
}

test("altlig kapalıyken 'alt' skoru birim ligine yazılmaz (eski davranış)", async () => {
  await ayarla("bayraklar.altlig", false);
  try {
    const id = await oyuncu();
    await alt(id, `${gunu(bu, 0)}:kapali:kesif`, 50, 50);
    assert.equal((await sql`select count(*)::int n from ortak.alt_lig_uyeleri where kullanici_id = ${id}`)[0]!.n, 0);
  } finally {
    await ayarla("bayraklar.altlig", true);
  }
});

test("iki birimde aynı oyuncu iki ayrı grupta; kip eşlemesi daily→kesif; '-' kabul; eski çağrı varsayılan birimi döner", async () => {
  const id = await oyuncu();
  await gunluk(id, gunu(bu, 0), 30, 3);
  await alt(id, `${gunu(bu, 0)}:kasa:daily`, 80, 80);
  await alt(id, `${gunu(bu, 0)}:gizli-mesaj:kesif`, 60, 60);
  const r = await sql`select birim, grup_id, puan::int from ortak.alt_lig_uyeleri where kullanici_id = ${id} order by birim`;
  assert.deepEqual(r.map((x) => [x.birim, x.puan]), [["gizli-mesaj:kesif", 60], ["kasa:kesif", 80]]);
  assert.notEqual(r[0]!.grup_id, r[1]!.grup_id);
  const d = await olarak(id, (t) => t`select ortak.lig_durumu('deneme') v, ortak.lig_durumu('deneme', 'kasa:kesif') b,
                                            ortak.lig_durumu('deneme', 'gunluk') g`);
  assert.equal(d[0]!.v.uyeler[0].puan, 3);
  assert.equal(d[0]!.g.uyeler[0].puan, 3);
  assert.equal(d[0]!.b.alt, "kasa:kesif");
  assert.equal(d[0]!.b.uyeler[0].puan, 80);
  assert.equal(d[0]!.b.katildi, true);
});

test("alt_oyunlar listesi dışındaki alt oyun lige girmez", async () => {
  await ayarla("alt_oyunlar", ["kasa"]);
  try {
    const id = await oyuncu();
    await alt(id, `${gunu(bu, 0)}:emekli:kesif`, 50, 50);
    await alt(id, `${gunu(bu, 0)}:kasa:kesif`, 50, 50);
    const r = await sql`select birim from ortak.alt_lig_uyeleri where kullanici_id = ${id}`;
    assert.deepEqual(r.map((x) => x.birim), ["kasa:kesif"]);
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ayarlar - 'alt_oyunlar' where id = 'deneme'`;
  }
});

test("kapanış birim başına: terfi alt_lig_kademeleri'ne, oyuncular.kademe değişmez", async () => {
  const idler: string[] = [];
  for (let i = 1; i <= 10; i++) {
    const id = await oyuncu(1);
    idler.push(id);
    await alt(id, `${gunu(gecen, 2)}:yufka:kesif`, i, i);
  }
  assert.ok((await sql`select ortak.lig_kapat() n`)[0]!.n >= 1);
  const k = await sql`select kullanici_id, kademe from ortak.alt_lig_kademeleri where birim = 'yufka:kesif' and kullanici_id in ${sql(idler)}`;
  const km = Object.fromEntries(k.map((x) => [x.kullanici_id, x.kademe]));
  assert.equal(km[idler[9]!], 1); // en iyi 2 çıkar (kademe 0 grubunda 0 → 1)
  assert.equal(km[idler[8]!], 1);
  assert.equal(km[idler[0]!], undefined); // kademe 0'da inme yok
  const o = await sql`select distinct kademe from ortak.oyuncular where oyun_id = 'deneme' and kullanici_id in ${sql(idler)}`;
  assert.deepEqual(o.map((x) => x.kademe), [1]);
  // ertesi hafta yeni grup birim kademesiyle açılır
  await alt(idler[9]!, `${gunu(bu, 1)}:yufka:kesif`, 5, 5);
  const [g] = await sql`select gr.kademe from ortak.alt_lig_uyeleri u join ortak.alt_lig_gruplari gr on gr.id = u.grup_id
                        where u.kullanici_id = ${idler[9]!} and u.hafta = ${bu}`;
  assert.equal(g!.kademe, 1);
});

test("yüzdelik: grup içi RANK, eşit sıra eşit yüzde, çözemeyen 0, Keşif birimi toplamda kalır", async () => {
  await ayarla("lig.puan", "sira_yuzdelik");
  try {
    const [a, b, c, d] = [await oyuncu(), await oyuncu(), await oyuncu(), await oyuncu()];
    const g0 = gunu(bu, 0);
    // Yarış: puan büyük önde (deneme yonu azalan, esitlik ikincil). b ve c puan ve ikincilde eşit; d çözemedi (lig_puani 0).
    await alt(a, `${g0}:boru:yaris`, 90, null, 10);
    await alt(b, `${g0}:boru:yaris`, 70, null, 20);
    await alt(c, `${g0}:boru:yaris`, 70, null, 20);
    await alt(d, `${g0}:boru:yaris`, 95, 0, 5);
    const p = Object.fromEntries((await sql`select kullanici_id, puan::int from ortak.alt_lig_uyeleri where birim = 'boru:yaris'`)
      .map((x) => [x.kullanici_id, x.puan]));
    // n = 4: a 1. → 100, b ve c 2. → round(100·3/4) = 75, d 0
    assert.deepEqual([p[a], p[b], p[c], p[d]], [100, 75, 75, 0]);
    // Keşif birimi yüzdelik değil: lig_puani toplamı
    await alt(a, `${g0}:boru:kesif`, 40, 40);
    assert.equal((await sql`select puan::int from ortak.alt_lig_uyeleri where birim = 'boru:kesif' and kullanici_id = ${a}`)[0]!.puan, 40);
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ayarlar #- '{lig,puan}' where id = 'deneme'`;
  }
});

test("yüzdelik en iyi 5 gün; puan_baslangic öncesi hafta eski yöntem", async () => {
  await ayarla("lig.puan", "sira_yuzdelik");
  await ayarla("lig.puan_baslangic", gunu(bu, 7));
  try {
    const id = await oyuncu();
    await alt(id, `${gunu(bu, 0)}:halat:yaris`, 50, 7);
    assert.equal((await sql`select puan::int from ortak.alt_lig_uyeleri where birim = 'halat:yaris' and kullanici_id = ${id}`)[0]!.puan, 7);
    await sql`update ortak.oyunlar set ayarlar = ayarlar #- '{lig,puan_baslangic}' where id = 'deneme'`;
    const yalniz = await oyuncu();
    for (let i = 0; i < 7; i++) await alt(yalniz, `${gunu(bu, i)}:bostan:yaris`, 50, null);
    // tek kişilik grup: her gün 100, en iyi 5 gün
    assert.equal((await sql`select puan::int from ortak.alt_lig_uyeleri where birim = 'bostan:yaris' and kullanici_id = ${yalniz}`)[0]!.puan, 500);
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ayarlar #- '{lig,puan}' #- '{lig,puan_baslangic}' where id = 'deneme'`;
  }
});

test("varsayılan birimde yüzdelik (Halka/Remzle günlük): lig_puani boş skor da lige girer", async () => {
  await ayarla("lig.puan", "sira_yuzdelik");
  try {
    const [a, b] = [await oyuncu(4), await oyuncu(4)];
    await gunluk(a, gunu(bu, 0), 90, null);
    await gunluk(b, gunu(bu, 0), 60, null);
    const p = Object.fromEntries((await sql`select kullanici_id, puan::int from ortak.lig_uyeleri where kullanici_id in ${sql([a, b])}`)
      .map((x) => [x.kullanici_id, x.puan]));
    assert.deepEqual([p[a], p[b]], [100, 50]);
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ayarlar #- '{lig,puan}' where id = 'deneme'`;
  }
});

test("eşitlik gün kapılı: ikincil_baslangic'ten sonra yalnız Yarış ve günlük ikincille sıralanır", async () => {
  await ayarla("siralama.esitlik", "ortak");
  await ayarla("siralama.ikincil_baslangic", gunu(bu, 3));
  try {
    const [a, b] = [await oyuncu(), await oyuncu()];
    const sira = async (donem: string) => {
      const r = await sql`select (ortak.siralama('deneme', 'alt', ${donem}) -> 'satirlar') s`;
      return r[0]!.s.map((x: { sira: number; ikincil: number }) => [x.sira, x.ikincil]);
    };
    for (const [g, kip] of [[gunu(bu, 2), "yaris"], [gunu(bu, 4), "yaris"], [gunu(bu, 4), "kesif"]] as const) {
      await alt(a, `${g}:kutula:${kip}`, 100, kip === "kesif" ? 100 : null, 30);
      await alt(b, `${g}:kutula:${kip}`, 100, kip === "kesif" ? 100 : null, 20);
    }
    assert.deepEqual(await sira(`${gunu(bu, 2)}:kutula:yaris`), [[1, 30], [1, 20]]); // kapıdan önce: ortak, ikincil yine döner
    assert.deepEqual(await sira(`${gunu(bu, 4)}:kutula:yaris`), [[1, 20], [2, 30]]); // kapıdan sonra Yarış: küçük ikincil önde
    assert.deepEqual(await sira(`${gunu(bu, 4)}:kutula:kesif`), [[1, 30], [1, 20]]); // Keşif ortak kalır
  } finally {
    await sql`update ortak.oyunlar set ayarlar = jsonb_set(ayarlar #- '{siralama,ikincil_baslangic}', '{siralama,esitlik}', '"ikincil"') where id = 'deneme'`;
  }
});

test("liglerim: bu haftaki birimler, sıra ve grup boyu", async () => {
  const [a, b] = [await oyuncu(), await oyuncu()];
  await alt(a, `${gunu(bu, 1)}:aniz:kesif`, 10, 10);
  await alt(b, `${gunu(bu, 1)}:aniz:kesif`, 20, 20);
  await gunluk(a, gunu(bu, 1), 10, 1);
  const [{ l }] = await olarak(a, (t) => t`select ortak.liglerim('deneme') l`);
  const aniz = l.find((x: { alt: string }) => x.alt === "aniz:kesif");
  assert.deepEqual({ sira: aniz.sira, boyut: aniz.boyut, puan: aniz.puan }, { sira: 2, boyut: 2, puan: 10 });
  assert.ok(l.some((x: { alt: string }) => x.alt === "gunluk"));
});

test("oyun verisi silinince birim üyelikleri ve kademeleri de gider", async () => {
  const id = await oyuncu();
  await alt(id, `${gunu(bu, 0)}:dugun:kesif`, 10, 10);
  await sql`insert into ortak.alt_lig_kademeleri (oyun_id, birim, kullanici_id, kademe) values ('deneme', 'dugun:kesif', ${id}, 2)`;
  await sql`select ortak.oyun_verisini_sil_ek('deneme', ${id})`;
  const [{ n }] = await sql`select (select count(*) from ortak.alt_lig_uyeleri where kullanici_id = ${id})
                              + (select count(*) from ortak.alt_lig_kademeleri where kullanici_id = ${id}) as n`;
  assert.equal(Number(n), 0);
});
