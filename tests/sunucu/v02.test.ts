import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bellekDepo } from "../../src/kayit/index.ts";
import { hesapBaslat } from "../../src/hesap/index.ts";
import { odemeBaslat } from "../../src/odeme/index.ts";
import { etkinlikBaslat } from "../../src/etkinlik/index.ts";
import { istemci, kaliciGir, kaliciKullanici, rpc, sql, URL, yonetici, oyunSil, adVer } from "./yardimci.ts";

after(() => sql.end());

const SIR = "yerel-test-sirri"; // supabase/functions/.env (yalnız yerel ve CI)

const webhook = async (event: Record<string, unknown>, sir = SIR) => {
  const r = await fetch(`${URL}/functions/v1/odeme-webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: sir },
    body: JSON.stringify({ api_version: "1.0", event }),
  });
  return { durum: r.status, veri: (await r.json()) as { sonuc?: string; error?: string } };
};
const satinAlma = (kullanici: string, ek: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(), type: "NON_RENEWING_PURCHASE", app_user_id: kullanici, product_id: "deneme_tam",
  store: "PLAY_STORE", environment: "PRODUCTION", transaction_id: `GPA.${crypto.randomUUID()}`, expiration_at_ms: null, ...ek, // gerçekte her alım ayrı işlem (8450)
});

const oyuncu = async () => {
  const c = istemci();
  const h = hesapBaslat({ supabase: c, oyunId: "deneme", depo: bellekDepo() });
  const id = await h.anonimGir();
  return { c, h, id };
};
const haklarim = (c: ReturnType<typeof istemci>) => rpc<{ hak: string; durum: string }[]>(c, "haklarim", { p_oyun: "deneme" });

test("webhook: yanlış sır 401; TEST olayı; satın alma hakkı verir, aynı olay bir kez işlenir", async () => {
  const { c, id } = await oyuncu();
  assert.equal((await webhook(satinAlma(id), "yanlis")).durum, 401);
  assert.equal((await webhook({ id: "t1", type: "TEST" })).veri.sonuc, "test");
  const olay = satinAlma(id);
  assert.equal((await webhook(olay)).veri.sonuc, "ok");
  assert.equal((await webhook(olay)).veri.sonuc, "tekrar");
  assert.deepEqual(await haklarim(c), [{ hak: "tam", durum: "aktif" }]);
  assert.equal((await webhook(satinAlma(id, { product_id: "yok_urun" }))).veri.sonuc, "urun_yok");
  assert.equal((await webhook(satinAlma("$RCAnonymousID:abc"))).veri.sonuc, "kullanici_yok");
  // abonelik iptali (bitiş tarihi var) iade değildir
  assert.equal((await webhook(satinAlma(id, { type: "CANCELLATION", expiration_at_ms: Date.now() + 1e9 }))).veri.sonuc, "yok_sayildi");
});

test("GUV-2: SANDBOX olayı testçi olmayana hak vermez (işlenmiş sayılır); testçiye verir", async () => {
  const a = await oyuncu(), t = await oyuncu();
  const olay = satinAlma(a.id, { environment: "SANDBOX" });
  assert.equal((await webhook(olay)).veri.sonuc, "sandbox_yok_sayildi");
  assert.equal((await webhook(olay)).veri.sonuc, "sandbox_yok_sayildi");
  assert.deepEqual(await haklarim(a.c), []);
  await sql`insert into ortak.testciler (kullanici_id, aciklama) values (${t.id}, 'guv2')`;
  try {
    assert.equal((await webhook(satinAlma(t.id, { environment: "SANDBOX" }))).veri.sonuc, "ok");
    assert.deepEqual(await haklarim(t.c), [{ hak: "tam", durum: "aktif" }]);
    // testçi olduktan sonra eski sandbox olayı yeniden gelse de hak vermez
    await sql`insert into ortak.testciler (kullanici_id) values (${a.id})`;
    assert.equal((await webhook(olay)).veri.sonuc, "tekrar");
    assert.deepEqual(await haklarim(a.c), []);
  } finally {
    await sql`delete from ortak.testciler where kullanici_id in (${t.id}, ${a.id})`;
  }
  assert.equal((await webhook(satinAlma(a.id, { environment: "PRODUCTION" }))).veri.sonuc, "ok");
  // ortam yoksa ya da tanınmıyorsa işlenmez (RevenueCat'te başarısız görünür)
  assert.equal((await webhook(satinAlma(a.id, { environment: undefined }))).durum, 400);
  assert.equal((await webhook(satinAlma(a.id, { environment: "STAGING" }))).durum, 400);
});

test("iade: tek seferlik üründe CANCELLATION hakkı düşürür; istemci önbelleği de düşer", async () => {
  const { c, id } = await oyuncu();
  const transaction_id = `GPA.${crypto.randomUUID()}`;
  await webhook(satinAlma(id, { transaction_id }));
  const o = odemeBaslat({ supabase: c, oyunId: "deneme", depo: bellekDepo() });
  assert.deepEqual([...(await o.yenile())], ["tam"]);
  await webhook(satinAlma(id, { type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT", transaction_id }));
  assert.deepEqual(await haklarim(c), [{ hak: "tam", durum: "iade" }]);
  assert.deepEqual([...(await o.yenile())], []);
});

test("8450 (D08): eşzamanlı aynı olay tek kez; eski alımın gecikmiş iadesi yeni alıma dokunmaz; ters sıra hak vermez", async () => {
  // Eşzamanlı aynı olay: yalnız biri işler.
  const a = await oyuncu();
  const olay = satinAlma(a.id, { transaction_id: `GPA.${crypto.randomUUID()}` });
  const sonuclar = (await Promise.all(Array.from({ length: 5 }, () => webhook(olay)))).map((r) => r.veri.sonuc).sort();
  assert.deepEqual(sonuclar, ["ok", "tekrar", "tekrar", "tekrar", "tekrar"]);

  // Eski alım (T1) iade edildi, yeniden alındı (T2); T1'in geç gelen ikinci iadesi T2'nin hakkına dokunmaz.
  const b = await oyuncu();
  const t1 = `GPA.${crypto.randomUUID()}`, t2 = `GPA.${crypto.randomUUID()}`;
  await webhook(satinAlma(b.id, { transaction_id: t1 }));
  await webhook(satinAlma(b.id, { transaction_id: t2 }));
  const gec = await webhook(satinAlma(b.id, { type: "CANCELLATION", transaction_id: t1 }));
  assert.equal(gec.veri.sonuc, "eski_islem");
  assert.deepEqual(await haklarim(b.c), [{ hak: "tam", durum: "aktif" }]);
  // Aynı işlemin iadesi düşürür.
  assert.equal((await webhook(satinAlma(b.id, { type: "CANCELLATION", transaction_id: t2 }))).veri.sonuc, "ok");
  assert.deepEqual(await haklarim(b.c), [{ hak: "tam", durum: "iade" }]);

  // Ters sıra: iadesi önce gelen işlemin satın alması hak vermez.
  const c = await oyuncu();
  const t3 = `GPA.${crypto.randomUUID()}`;
  assert.equal((await webhook(satinAlma(c.id, { type: "CANCELLATION", transaction_id: t3 }))).veri.sonuc, "ok");
  assert.equal((await webhook(satinAlma(c.id, { transaction_id: t3 }))).veri.sonuc, "iade_edilmis");
  assert.deepEqual(await haklarim(c.c), []);
});

test("TRANSFER: yalnız gönderen uygulamanın oyunundaki haklar geçer", async () => {
  await sql`insert into ortak.oyunlar (id, ad) values ('baska', 'Başka Oyun') on conflict do nothing`;
  await sql`insert into ortak.urunler values ('baska_tam', 'baska', 'tam') on conflict do nothing`;
  const a = await oyuncu();
  const b = await oyuncu();
  await webhook(satinAlma(a.id));
  await webhook(satinAlma(a.id, { product_id: "baska_tam" }));
  const transfer = (app_id?: string, environment = "PRODUCTION") =>
    webhook({ id: crypto.randomUUID(), type: "TRANSFER", app_id, environment, transferred_from: [a.id], transferred_to: [b.id] });
  assert.equal((await transfer("bilinmeyen_app")).veri.sonuc, "oyun_yok");
  assert.equal((await transfer(undefined)).veri.sonuc, "yok_sayildi");
  // GUV-W: 20'den fazla veren 200 + transfer_cok (RevenueCat yeniden denemesin), hak taşınmaz
  const cok = await webhook({ id: crypto.randomUUID(), type: "TRANSFER", app_id: "app_deneme", environment: "PRODUCTION",
    transferred_from: Array.from({ length: 21 }, () => crypto.randomUUID()), transferred_to: [b.id] });
  assert.equal(cok.durum, 200);
  assert.equal(cok.veri.sonuc, "transfer_cok");
  assert.equal((await transfer("app_deneme", "SANDBOX")).veri.sonuc, "sandbox_yok_sayildi"); // b testçi değil
  assert.deepEqual(await haklarim(b.c), []);
  // alan testçi olsa da veren (a, üretim hakkı) testçi değilse sandbox aktarımı yapılmaz
  await sql`insert into ortak.testciler (kullanici_id) values (${b.id})`;
  try {
    assert.equal((await transfer("app_deneme", "SANDBOX")).veri.sonuc, "sandbox_yok_sayildi");
    assert.deepEqual(await haklarim(b.c), []);
  } finally {
    await sql`delete from ortak.testciler where kullanici_id = ${b.id}`;
  }
  assert.equal((await transfer("app_deneme")).veri.sonuc, "ok");
  assert.deepEqual(await haklarim(b.c), [{ hak: "tam", durum: "aktif" }]);
  assert.deepEqual(await haklarim(a.c), []);
  // başka oyunun hakkı yerinde kaldı
  const [{ n }] = await sql`select count(*)::int as n from ortak.haklar where kullanici_id = ${a.id} and oyun_id = 'baska'`;
  assert.equal(n, 1);
});

test("korumalı içerik: yalnız hakkı olan indirir, başka oyunun yolu kapalı", async () => {
  const y = yonetici();
  const govde = new Blob([JSON.stringify({ seviye: 99 })], { type: "application/json" });
  for (const yol of ["deneme/tam/zor.json", "baska/tam/zor.json"]) {
    const { error } = await y.storage.from("korumali").upload(yol, govde, { upsert: true });
    assert.equal(error, null, yol);
  }
  const { c, id } = await oyuncu();
  const o = odemeBaslat({ supabase: c, oyunId: "deneme", depo: bellekDepo() });
  await assert.rejects(o.korumaliIndir("tam", "zor.json"));
  await webhook(satinAlma(id));
  assert.equal(JSON.parse(await (await o.korumaliIndir("tam", "zor.json")).text()).seviye, 99);
  const { error } = await c.storage.from("korumali").download("baska/tam/zor.json");
  assert.ok(error, "başka oyunun dosyası indirilebildi");
  assert.ok((await c.storage.from("korumali").upload("deneme/tam/x.json", govde)).error, "istemci yükleyebildi");
});

test("ödüller: ağsızken bekler, oturumla bir kez eşitlenir, başka cihaza gelir", async () => {
  const c = istemci();
  const e = etkinlikBaslat({ oyunId: "deneme", adres: "x", depo: bellekDepo(), dogrula: () => null, supabase: c });
  await e.odulKazan("rozet-ilk", "usta"); // oturum yok: yerelde bekler
  const h = hesapBaslat({ supabase: c, oyunId: "deneme", depo: bellekDepo() });
  await h.anonimGir();
  await e.esitle(); // misafir ödül yazamaz: yerelde bekler
  assert.deepEqual(await rpc(c, "odullerim", { p_oyun: "deneme" }), []);
  await kaliciGir(h);
  await e.esitle();
  await e.esitle();
  assert.deepEqual((await rpc<{ odul: string }[]>(c, "odullerim", { p_oyun: "deneme" })).map((x) => x.odul), ["rozet-ilk"]);
  // aynı hesap, başka cihaz
  const e2 = etkinlikBaslat({ oyunId: "deneme", adres: "x", depo: bellekDepo(), dogrula: () => null, supabase: c });
  await e2.esitle();
  assert.deepEqual((await e2.oduller()).map((x) => x.odul), ["rozet-ilk"]);
  // geçersiz kimlik ve gelecek tarih
  await assert.rejects(rpc(c, "odul_kaydet", { p_oyun: "deneme", p_oduller: [{ odul: "Büyük Harf" }] }));
  // sıralama ödülünü istemci kendine yazamaz
  await assert.rejects(rpc(c, "odul_kaydet", { p_oyun: "deneme", p_oduller: [{ odul: "sira:usta" }] }), /odul_yasak/);
  await assert.rejects(sql`select ortak.siralama_odulu_ver('deneme', 'gunluk', '2000-01-01', 'onek-yok', 0.1)`);
  await rpc(c, "odul_kaydet", { p_oyun: "deneme", p_oduller: [{ odul: "gelecek", kazanildi: "2099-01-01T00:00:00Z" }] });
  const [g] = await sql`select kazanildi <= now() as ok from ortak.oduller where odul = 'gelecek' and oyun_id = 'deneme' limit 1`;
  assert.equal(g!.ok, true);
});

test("sıralama ödülü: etkinlik sıralamasında ilk %10 (en az 1), eşitler dahil", async () => {
  const donem = `etk-${crypto.randomUUID().slice(0, 8)}`;
  const idler: string[] = [];
  for (let i = 0; i < 20; i++) {
    const [{ id }] = await sql`insert into auth.users (id, aud, role, is_anonymous) values (gen_random_uuid(), 'authenticated', 'authenticated', false) returning id`;
    await adVer(id);
    idler.push(id);
    const puan = i === 1 ? 100 : 100 - i; // ilk iki oyuncu eşit (100)
    await sql`select ortak.skor_yaz('deneme', ${id}, 'etkinlik', ${donem}, ${puan}, gen_random_uuid(), 1)`;
  }
  const [{ n }] = await sql`select ortak.siralama_odulu_ver('deneme', 'etkinlik', ${donem}, 'sira:usta', 0.1) as n`;
  assert.equal(n, 2);
  const alan = await sql`select kullanici_id from ortak.oduller where odul = 'sira:usta' and kaynak = ${"etkinlik:" + donem}`;
  assert.deepEqual(new Set(alan.map((r) => r.kullanici_id)), new Set([idler[0], idler[1]]));
});

test("devir: hak ve ödül var olan hesaba da taşınır; bu oyundan sil ikisini de siler", async () => {
  const k = await kaliciKullanici();
  const eski = istemci();
  const he = hesapBaslat({ supabase: eski, oyunId: "deneme", depo: bellekDepo() });
  await he.disGiris(() => eski.auth.signInWithPassword({ email: k.eposta, password: k.parola }));
  await he.ben(); // hesap boş değil

  const { c, h, id } = await oyuncu();
  await webhook(satinAlma(id));
  await sql`insert into ortak.oduller (oyun_id, kullanici_id, odul) values ('deneme', ${id}, 'misafir-rozeti')`; // eski misafir satırı
  const r = await h.disGiris(() => c.auth.signInWithPassword({ email: k.eposta, password: k.parola }));
  assert.equal(r.skorlarTasindi, false);
  assert.deepEqual(await haklarim(c), [{ hak: "tam", durum: "aktif" }]);
  assert.deepEqual((await rpc<{ odul: string }[]>(c, "odullerim", { p_oyun: "deneme" })).map((x) => x.odul), ["misafir-rozeti"]);

  await oyunSil(h.supabase, "deneme");
  assert.deepEqual(await haklarim(c), []);
  assert.deepEqual(await rpc(c, "odullerim", { p_oyun: "deneme" }), []);
});

test("ST-8: bildirim anahtarları kalıcı; misafir yazamaz; anahtar cihaza ait; 10 cihaz sınırı; silme yolları", async () => {
  const y = yonetici();
  const oku = async (u: string) =>
    (await y.schema("ortak").from("bildirim_anahtarlari").select("anahtar, platform, dil").eq("oyun_id", "deneme").eq("kullanici_id", u)).data ?? [];
  const anahtar = (n: number) => `fcm-${crypto.randomUUID()}-${n}`;
  // misafir yazamaz
  const m = istemci();
  await hesapBaslat({ supabase: m, oyunId: "deneme", depo: bellekDepo() }).anonimGir();
  assert.match((await m.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: anahtar(0) })).error?.message ?? "", /kalici_hesap_gerekli/);
  // kalıcı hesap yazar, servis rolü okur; istemci tabloyu doğrudan okuyamaz
  const a = istemci();
  const ha = hesapBaslat({ supabase: a, oyunId: "deneme", depo: bellekDepo() });
  const aId = await kaliciGir(ha);
  const k1 = anahtar(1);
  assert.equal((await a.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: k1, p_dil: "en" })).error, null);
  assert.deepEqual(await oku(aId), [{ anahtar: k1, platform: "android", dil: "en" }]);
  assert.ok((await a.schema("ortak").from("bildirim_anahtarlari").select("anahtar").limit(1)).error);
  // aynı cihazda başka hesap girince anahtar o hesaba geçer
  const b = istemci();
  const hb = hesapBaslat({ supabase: b, oyunId: "deneme", depo: bellekDepo() });
  const bId = await kaliciGir(hb);
  await b.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: k1 });
  assert.equal((await oku(aId)).length, 0);
  assert.equal((await oku(bId)).length, 1);
  // başkasının anahtarını silemez; kendi anahtarını siler (çıkış)
  await a.schema("ortak").rpc("bildirim_anahtari_sil", { p_oyun: "deneme", p_anahtar: k1 });
  assert.equal((await oku(bId)).length, 1);
  await b.schema("ortak").rpc("bildirim_anahtari_sil", { p_oyun: "deneme", p_anahtar: k1 });
  assert.equal((await oku(bId)).length, 0);
  // en çok 10 cihaz: en eskisi düşer
  for (let i = 0; i < 12; i++) await a.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "ios", p_anahtar: anahtar(100 + i) });
  assert.equal((await oku(aId)).length, 10);
  // servis rolü geçersiz anahtarı siler
  const ilk = (await oku(aId))[0]!.anahtar;
  await y.schema("ortak").from("bildirim_anahtarlari").delete().eq("oyun_id", "deneme").eq("anahtar", ilk);
  assert.equal((await oku(aId)).length, 9);
  // "bu oyundan sil" ve hesap silme temizler
  await oyunSil(ha.supabase, "deneme");
  assert.equal((await oku(aId)).length, 0);
  await b.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: anahtar(200) });
  await sql`delete from auth.users where id = ${bId}`;
  assert.equal((await oku(bId)).length, 0);
});


test("bildirim konuları ve günde bir hak: konu yazılır, null korur; hak kişi başına günde bir, eş zamanlı da; yalnız servis", async () => {
  const y = yonetici();
  const a = istemci();
  const ha = hesapBaslat({ supabase: a, oyunId: "deneme", depo: bellekDepo() });
  const aId = await kaliciGir(ha);
  const k = `fcm-${crypto.randomUUID()}`;
  assert.equal((await a.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: k, p_konular: ["takip", "bekleyen"] })).error, null);
  const konu = async () => (await sql`select konular from ortak.bildirim_anahtarlari where anahtar = ${k}`)[0]!.konular;
  assert.deepEqual(await konu(), ["takip", "bekleyen"]);
  await a.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: k });
  assert.deepEqual(await konu(), ["takip", "bekleyen"], "konu verilmezse korunur");
  await a.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: k, p_konular: ["takip"] });
  assert.deepEqual(await konu(), ["takip"]);
  assert.match((await a.schema("ortak").rpc("bildirim_anahtari_yaz", { p_oyun: "deneme", p_platform: "android", p_anahtar: k, p_konular: ["Kötü konu"] })).error?.message ?? "", /konu_gecersiz/);
  // servis rolü konuya göre okur
  const okunan = await y.schema("ortak").from("bildirim_anahtarlari").select("anahtar").eq("oyun_id", "deneme").contains("konular", ["takip"]).eq("kullanici_id", aId);
  assert.deepEqual(okunan.data, [{ anahtar: k }]);
  // günde bir hak
  const [r1, r2] = await Promise.all([
    y.schema("ortak").rpc("bildirim_hakki_al", { p_oyun: "deneme", p_konu: "bekleyen", p_kullanicilar: [aId] }),
    y.schema("ortak").rpc("bildirim_hakki_al", { p_oyun: "deneme", p_konu: "bekleyen", p_kullanicilar: [aId] }),
  ]);
  assert.deepEqual([...r1.data, ...r2.data], [aId], "aynı gün tek hak");
  assert.deepEqual((await y.schema("ortak").rpc("bildirim_hakki_al", { p_oyun: "deneme", p_konu: "takip", p_kullanicilar: [aId] })).data, [aId], "konu ayrı");
  assert.match((await a.schema("ortak").rpc("bildirim_hakki_al", { p_oyun: "deneme", p_konu: "bekleyen", p_kullanicilar: [aId] })).error?.message ?? "", /permission denied/);
  await oyunSil(ha.supabase, "deneme");
  assert.equal((await sql`select count(*)::int n from ortak.bildirim_gonderimleri where kullanici_id = ${aId}`)[0]!.n, 0);
});

test("HAK-K (8880): kapsayıcı hak oyunun her hakkını açar (hakki_var + haklarim); kapsayıcı yoksa açmaz", async () => {
  await sql`insert into ortak.urunler values ('deneme_ek', 'deneme', 'ek') on conflict do nothing`;
  const [{ ayarlar }] = await sql`select ayarlar from ortak.oyunlar where id = 'deneme'`;
  const { c, id } = await oyuncu();
  const ek = async () => (await c.schema("ortak").rpc("hakki_var", { p_oyun: "deneme", p_hak: "ek" })).data as boolean;
  await webhook(satinAlma(id)); // deneme_tam → hak 'tam'
  try {
    assert.equal(await ek(), false, "kapsayıcı tanımsızken 'tam' başka hakkı açmaz");
    await sql`update ortak.oyunlar set ayarlar = jsonb_set(ayarlar, '{odeme}', coalesce(ayarlar -> 'odeme', '{}'::jsonb) || '{"kapsayici": "tam"}') where id = 'deneme'`;
    assert.equal(await ek(), true);
    assert.deepEqual((await haklarim(c)).map((h) => h.hak).sort(), ["ek", "tam"]);
    // ürün tablosunda olmayan hak kapsayıcıyla açılmaz (hakki_var = haklarim, kod-gozden-gecirici 0.31.1)
    assert.equal((await c.schema("ortak").rpc("hakki_var", { p_oyun: "deneme", p_hak: "tabloda_yok" })).data, false);
    // kendi 'ek' satırı iade edilmiş olsa da kapsayıcı aktifken iki işlev de açık der
    await sql`insert into ortak.haklar (kullanici_id, oyun_id, hak, durum, kaynak) values (${id}, 'deneme', 'ek', 'iade', 'elle')`;
    assert.equal(await ek(), true);
    assert.deepEqual((await haklarim(c)).filter((h) => h.hak === "ek"), [{ hak: "ek", durum: "aktif" }]);
    // HAK-T (oyun-qa 0.31.1 N4): kapsayıcı iade edilince kapsadığı haklar kapanır, kendi iade satırı iade görünür
    await sql`update ortak.haklar set durum = 'iade' where kullanici_id = ${id} and oyun_id = 'deneme' and hak = 'tam'`;
    assert.equal(await ek(), false);
    assert.deepEqual((await haklarim(c)).filter((h) => h.hak === "ek"), [{ hak: "ek", durum: "iade" }]);
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ${sql.json(ayarlar)} where id = 'deneme'`;
    await sql`delete from ortak.urunler where urun = 'deneme_ek'`;
  }
});

test("HAK-K (8880): BG ürün eşlemesi istemcinin beklediği oyun_<id> adında; kapsayıcı paket_tam", async () => {
  const r = await sql`select urun, hak from ortak.urunler where oyun_id = 'sezgi' order by urun`;
  assert.equal(r.length, 17);
  for (const { urun, hak } of r) assert.equal(hak, urun === "beatgreedy_paket_tam" ? "paket_tam" : `oyun_${urun.slice("beatgreedy_".length)}`, urun);
  const [{ k }] = await sql`select ayarlar -> 'odeme' ->> 'kapsayici' as k from ortak.oyunlar where id = 'sezgi'`;
  assert.equal(k, "paket_tam");
  // HAK-T (güvenlik 0.31.1): her oyunun kapsayıcısı kendi ürün tablosunda bir ürüne eşli (yanlış ad her hakkı açmasın)
  const yanlis = await sql`select o.id, o.ayarlar -> 'odeme' as odeme from ortak.oyunlar o where o.ayarlar -> 'odeme' ? 'kapsayici' and not exists (
    select 1 from ortak.urunler u where u.oyun_id = o.id and u.hak = o.ayarlar -> 'odeme' ->> 'kapsayici')`;
  assert.deepEqual(yanlis.map((x) => x.id), [], JSON.stringify(yanlis));
});
