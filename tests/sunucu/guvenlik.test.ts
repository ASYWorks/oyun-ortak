// Güvenlik regresyonları (19 Kasım, performans değişikliklerinin güvenlik kontrolü). Gerçek kullanıcı oturumlarıyla HTTP
// (PostgREST + RLS + Edge) üzerinden: A, B'nin verisine erişemez; misafir ve girişsiz kapalı uçlara giremez; yönetim
// işlevleri istemciye kapalı; skor tekrarı, eşzamanlı gönderim ve başkasının gönderim kimliği tek skor üretir.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { bugun, fonksiyon, istemci, kaliciKullanici, oyunuTemizle, sql } from "./yardimci.ts";

after(() => sql.end());
before(() => oyunuTemizle());

/** Kalıcı hesapla girmiş istemci ve kullanıcı kimliği; adı seçilmiş (sıralamaya girebilir). */
async function oyuncu(): Promise<{ c: SupabaseClient; id: string }> {
  const k = await kaliciKullanici();
  const c = istemci();
  const { error } = await c.auth.signInWithPassword({ email: k.eposta, password: k.parola });
  if (error) throw error;
  const ad = `g${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const r = await c.schema("ortak").rpc("ad_degistir", { p_oyun: "deneme", p_ad: ad });
  assert.equal(r.data?.durum, "ok", JSON.stringify(r));
  return { c, id: k.id };
}
async function misafir(): Promise<SupabaseClient> {
  const c = istemci();
  const { error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return c;
}
const reddedildi = (e: { message?: string } | null) => !!e && /permission denied|not find|does not exist|JWT|giris_gerekli|kalici_hesap_gerekli|misafir|hesap_gerekli/i.test(e.message ?? "");

const OZEL_TABLOLAR = ["skorlar", "kayitlar", "oyuncular", "oduller", "denemeler", "haklar", "hiz_sinirlari", "devirler",
  "sikayetler", "bildirim_anahtarlari", "kurulum_gunluk", "lig_uyeleri", "lig_gruplari", "profiller", "silinen_adlar"];
const YONETIM = ["skor_yaz", "siralama_odulu_ver", "lig_kapat", "kullanici_sirasi", "nabiz_isle", "deneme_al", "deneme_ilerlet",
  "hiz_siniri", "gun_toplami_yaz", "lig_ata", "lig_puani_guncelle", "odeme_olayi", "hak_aktar", "sira_listesi",
  "istek_siniri", "skor_sirasi", "oyuncu_sirasi"];

test("A, B'nin kaydını, ödülünü, hakkını okuyamaz ve değiştiremez", async () => {
  const a = await oyuncu(), b = await oyuncu();
  assert.equal((await a.c.schema("ortak").rpc("kayit_yaz", { p_oyun: "deneme", p_veri: { gizli: "A" }, p_surum: 0 })).error, null);
  assert.equal((await a.c.schema("ortak").rpc("odul_kaydet", { p_oyun: "deneme", p_oduller: [{ odul: "rozet-a" }] })).error, null);
  const bk = await b.c.schema("ortak").rpc("kayit_oku", { p_oyun: "deneme" });
  assert.equal(bk.data, null, "B, A'nın kaydını görmez");
  // B'nin yazımı yalnız kendi satırına gider; A'nınki değişmez
  await b.c.schema("ortak").rpc("kayit_yaz", { p_oyun: "deneme", p_veri: { gizli: "B" }, p_surum: 1 });
  assert.deepEqual((await a.c.schema("ortak").rpc("kayit_oku", { p_oyun: "deneme" })).data?.veri, { gizli: "A" });
  assert.deepEqual((await b.c.schema("ortak").rpc("odullerim", { p_oyun: "deneme" })).data, []);
  assert.deepEqual((await b.c.schema("ortak").rpc("haklarim", { p_oyun: "deneme" })).data, []);
});

test("doğrudan tablo erişimi: girişsiz, misafir ve girişli kimse özel ortak tablolarını okuyamaz/yazamaz", async () => {
  const roller: [string, SupabaseClient][] = [["girişsiz", istemci()], ["misafir", await misafir()], ["girişli", (await oyuncu()).c]];
  for (const [rol, c] of roller) {
    for (const t of OZEL_TABLOLAR) {
      const o = await c.schema("ortak").from(t).select("*").limit(1);
      assert.ok(reddedildi(o.error), `${rol} ${t} okuma: ${JSON.stringify(o)}`);
      const y = await c.schema("ortak").from(t).insert({});
      assert.ok(reddedildi(y.error), `${rol} ${t} yazma: ${JSON.stringify(y.error)}`);
    }
  }
});

test("yönetim/iç işlevler girişsiz, misafir ve girişliye kapalı", async () => {
  const roller: [string, SupabaseClient][] = [["girişsiz", istemci()], ["misafir", await misafir()], ["girişli", (await oyuncu()).c]];
  for (const [rol, c] of roller)
    for (const f of YONETIM) {
      const { error } = await c.schema("ortak").rpc(f, {});
      assert.ok(reddedildi(error), `${rol} ${f}: ${error?.message}`);
    }
});

test("girişsiz kalıcı hesap ister: kayıt, ödül, nabız, lig reddedilir", async () => {
  const c = istemci();
  for (const [f, a] of [["kayit_oku", { p_oyun: "deneme" }], ["kayit_yaz", { p_oyun: "deneme", p_veri: {}, p_surum: 0 }],
    ["odul_kaydet", { p_oyun: "deneme", p_oduller: [] }], ["nabiz", { p_oyun: "deneme", p_anahtar: "x" }],
    ["lig_durumu", { p_oyun: "deneme" }], ["profil_ayari", { p_oyun: "deneme", p_gizli: true }]] as const) {
    const { error } = await c.schema("ortak").rpc(f, a);
    assert.ok(reddedildi(error), `${f}: ${error?.message}`);
  }
  const m = await misafir();
  assert.ok(reddedildi((await m.schema("ortak").rpc("kayit_yaz", { p_oyun: "deneme", p_veri: {}, p_surum: 0 })).error));
  assert.ok(reddedildi((await m.schema("ortak").rpc("odul_kaydet", { p_oyun: "deneme", p_oduller: [] })).error));
});

test("istemci sunucu ödülü (sira:) yazamaz; profilde başkası istemci rozetini görmez; gizli profil yalnız ad", async () => {
  const a = await oyuncu(), b = await oyuncu();
  const yasak = await a.c.schema("ortak").rpc("odul_kaydet", { p_oyun: "deneme", p_oduller: [{ odul: "sira:sahte" }] });
  assert.match(yasak.error?.message ?? "", /odul_yasak/);
  await a.c.schema("ortak").rpc("odul_kaydet", { p_oyun: "deneme", p_oduller: [{ odul: "rozet-sahte-365" }] });
  await sql`insert into ortak.oduller (oyun_id, kullanici_id, odul, kaynak) values ('deneme', ${a.id}, 'sira:gercek', 'test')`;
  const [{ profil_id }] = await sql`select profil_id from ortak.oyuncular where oyun_id = 'deneme' and kullanici_id = ${a.id}`;
  const goren = (await b.c.schema("ortak").rpc("profil", { p_oyun: "deneme", p_profil: profil_id })).data;
  assert.deepEqual(goren.oduller.map((o: { odul: string }) => o.odul), ["sira:gercek"], "başkası yalnız sunucu ödülünü görür");
  const kendi = (await a.c.schema("ortak").rpc("profil", { p_oyun: "deneme", p_profil: profil_id })).data;
  assert.ok(kendi.oduller.some((o: { odul: string }) => o.odul === "rozet-sahte-365"), "sahibi kendi rozetini görür");
  // profil yanıtında kullanıcı kimliği ve e-posta yok
  const metin = JSON.stringify(goren);
  assert.ok(!metin.includes(a.id) && !metin.includes("@"), metin);
  assert.deepEqual(Object.keys(goren).sort(), ["ad", "ben", "desen", "etkinlik", "gizli", "gunluk", "kademe", "kademe_adi", "katilim", "lig", "oduller"]);
  await a.c.schema("ortak").rpc("profil_ayari", { p_oyun: "deneme", p_gizli: true });
  assert.deepEqual(Object.keys((await b.c.schema("ortak").rpc("profil", { p_oyun: "deneme", p_profil: profil_id })).data).sort(), ["ad", "gizli"]);
  // B, A'nın ayarını değiştiremez (profil_ayari yalnız kendi satırı)
  await b.c.schema("ortak").rpc("profil_ayari", { p_oyun: "deneme", p_gizli: false });
  assert.equal((await sql`select profil_gizli from ortak.oyuncular where oyun_id = 'deneme' and kullanici_id = ${a.id}`)[0]!.profil_gizli, true);
});

test("sıralama yanıtı yalnız yayımlanacak alanları taşır (kimlik, e-posta yok)", async () => {
  const a = await oyuncu();
  await sql`insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, run_id) values ('deneme', ${a.id}, 'gunluk', ${bugun()}, 5, gen_random_uuid())`;
  const t = (await istemci().schema("ortak").rpc("siralama", { p_oyun: "deneme", p_tur: "gunluk", p_donem: bugun(), p_ilk: 100 })).data;
  const satir = t.satirlar.find((s: { puan: number }) => s.puan === 5);
  assert.deepEqual(Object.keys(satir).sort(), ["ad", "ben", "ikincil", "profil", "puan", "sira"]);
  assert.ok(!JSON.stringify(t).includes(a.id));
});

test("skor: aynı runId eşzamanlı 5 kez ve farklı runId'lerle eşzamanlı 5 kez → tek skor; başkasının runId'si kullanılamaz", async () => {
  const a = await oyuncu(), b = await oyuncu();
  const gonder = (c: SupabaseClient, runId: string, kayit = [9, 9, 9]) =>
    fonksiyon(c, "dogrula-deneme", { islem: "gunluk", gun: bugun(), kayit, kuralSurumu: 1, runId });
  const ayni = crypto.randomUUID();
  const r1 = await Promise.all(Array.from({ length: 5 }, () => gonder(a.c, ayni)));
  assert.ok(r1.every((r) => r.durum === 200), JSON.stringify(r1.map((r) => r.durum)));
  const farkli = await Promise.all(Array.from({ length: 5 }, () => gonder(a.c, crypto.randomUUID(), [1])));
  assert.ok(farkli.every((r) => r.durum === 200));
  const skorlar = await sql`select puan from ortak.skorlar where oyun_id = 'deneme' and kullanici_id = ${a.id}`;
  assert.deepEqual(skorlar.map((s) => Number(s.puan)), [27], "ilk gönderim resmî, sonrakiler prova");
  // B, A'nın runId'siyle gönderirse A'nın skoruna 'tekrar' almaz; reddedilir ve skor yazılmaz
  const cal = await gonder(b.c, ayni);
  assert.notEqual(cal.veri?.durum, "tekrar", JSON.stringify(cal.veri));
  assert.equal((await sql`select count(*)::int as n from ortak.skorlar where oyun_id = 'deneme' and kullanici_id = ${b.id}`)[0]!.n, 0);
});

test("kapanmış güne gönderim reddedilir (sunucu saati esas)", async () => {
  const a = await oyuncu();
  const eski = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(Date.now() - 3 * 86_400_000));
  const r = await fonksiyon(a.c, "dogrula-deneme", { islem: "gunluk", gun: eski, kayit: [9], kuralSurumu: 1, runId: crypto.randomUUID() });
  assert.equal(r.durum, 409);
});

test("hız sınırları: kayıt yazma dakikada 30, sıralama kullanıcı başına sınırlı", async () => {
  const a = await oyuncu();
  let son: { error: { message: string } | null } = { error: null };
  // Sınır sabit dakika penceresinde: döngü pencere sınırına denk gelebilir, en çok iki pencere boyu denenir.
  for (let i = 0; i <= 61 && !son.error; i++) son = await a.c.schema("ortak").rpc("kayit_yaz", { p_oyun: "deneme", p_veri: { i }, p_surum: -1 });
  assert.match(son.error?.message ?? "", /cok_istek/);
  let s: { error: { message: string } | null } = { error: null };
  for (let i = 0; i <= 241 && !s.error; i++) s = await a.c.schema("ortak").rpc("siralama", { p_oyun: "deneme", p_tur: "gunluk", p_donem: bugun() });
  assert.match(s.error?.message ?? "", /cok_istek/, "sıralama sınırsız çağrılamaz");
});

test("Sticky sıralaması: istemcinin verdiği dönem başlangıcı yok sayılır (6000), girişsiz sınırsız çağrılamaz (5900)", async () => {
  const c = istemci();
  const [{ id }] = await sql`insert into auth.users (id, aud, role, email) values (gen_random_uuid(), 'authenticated', 'authenticated', ${`st${Date.now()}@test.local`}) returning id`;
  await sql`insert into ortak.oyuncular (oyun_id, kullanici_id, ad, ad_anahtari) values ('sticky', ${id}, ${"eski" + Date.now()}, ${"eski" + Date.now()})`;
  // dönem başlangıcından eski 3 oyun: istemci p_baslangic'i geriye çekse de gün sıralamasına girmez
  for (let i = 0; i < 3; i++) await sql`insert into sticky.rating_log (user_id, delta, at) values (${id}, 10, now() - interval '20 days')`;
  const eski = (await c.schema("sticky").rpc("siralama", { p_donem: "gun", p_baslangic: "2000-01-01T00:00:00Z" })).data;
  assert.ok(!eski.satirlar.some((s: { ad: string }) => s.ad.startsWith("eski")), JSON.stringify(eski));
  await sql`delete from auth.users where id = ${id}`;
  let s: { error: { message: string } | null } = { error: null };
  for (let i = 0; i <= 241 && !s.error; i++) s = await c.schema("sticky").rpc("siralama", { p_donem: "gun" });
  assert.match(s.error?.message ?? "", /cok_istek/);
  // yerelde IP başlığı yok: bütün girişsizler aynı anahtarı paylaşır, sonraki testler etkilenmesin
  await sql`delete from ortak.hiz_sinirlari where anahtar like 'sticky-siralama:%'`;
});

test("Beat Greedy: B, A'nın denemelerini okuyamaz; lig doğrudan güncellenemez", async () => {
  const a = await oyuncu(), b = await oyuncu();
  await sql`insert into sezgi.profiles (id, username) values (${a.id}, ${"ga" + Date.now()}) on conflict do nothing`;
  const o = await b.c.schema("sezgi").from("attempts").select("*").eq("user_id", a.id);
  assert.deepEqual(o.data ?? [], []);
  const g = await b.c.schema("sezgi").from("leagues").update({ name: "x" }).neq("name", "");
  assert.ok(reddedildi(g.error), JSON.stringify(g.error));
});

test("GUV-1 (8800): anon sezgi.profiles okuyamaz; authenticated yalnız kendi satırını okur", async () => {
  const a = await oyuncu(), b = await oyuncu();
  const ad = `gp${Date.now()}`;
  await sql`insert into sezgi.profiles (id, username) values (${a.id}, ${ad}) on conflict do nothing`;
  const anon = await istemci().schema("sezgi").from("profiles").select("id, username");
  assert.ok(reddedildi(anon.error), JSON.stringify(anon));
  assert.deepEqual((await b.c.schema("sezgi").from("profiles").select("id").eq("id", a.id)).data, []);
  assert.deepEqual((await a.c.schema("sezgi").from("profiles").select("id, username")).data, [{ id: a.id, username: ad }]);
});

test("SECURITY DEFINER işlevlerin hepsinde search_path boş (GUV-5: '' ortak kural, adlar tam nitelikli)", async () => {
  const r = await sql`select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef and n.nspname in ('ortak', 'halka', 'sezgi', 'sticky', 'public')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c in ('search_path=""', 'search_path='))`;
  assert.deepEqual(r.map((x) => x.f), []);
});

test("servis anahtarı istemci yollarına sızmaz: anon anahtarla servis rolü işlemi yapılamaz", async () => {
  const c = createClient(process.env.SUPABASE_URL ?? "http://127.0.0.1:55321", "gecersiz", { auth: { persistSession: false } });
  const { error } = await c.schema("ortak").from("skorlar").select("*").limit(1);
  assert.ok(error);
});

test("servis rolüne özel yeni işlevler istemciye kapalı (6400)", async () => {
  for (const [f, rol] of [["public.halka_gonderim_verisi(text, text, text, uuid)", "anon"], ["public.halka_gonderim_verisi(text, text, text, uuid)", "authenticated"],
    ["ortak.istek_siniri(text, integer, text, integer)", "anon"], ["ortak.istek_siniri(text, integer, text, integer)", "authenticated"]] as const) {
    const [{ v }] = await sql`select has_function_privilege(${rol}, ${f}, 'execute') as v`;
    assert.equal(v, false, `${rol} ${f}`);
  }
  // skor_yaz yeni ve tekrar yanıtında sıra döner (gönderimde ayrı kullanici_sirasi isteği yok)
  const a = await oyuncu();
  const runId = crypto.randomUUID();
  const r1 = await fonksiyon(a.c, "dogrula-deneme", { islem: "gunluk", gun: bugun(), kayit: [5], kuralSurumu: 1, runId });
  const r2 = await fonksiyon(a.c, "dogrula-deneme", { islem: "gunluk", gun: bugun(), kayit: [5], kuralSurumu: 1, runId });
  assert.equal(r1.veri?.durum, "yeni");
  assert.equal(typeof r1.veri?.sira?.sira, "number", JSON.stringify(r1.veri));
  assert.equal(r2.veri?.durum, "tekrar");
  assert.equal(r2.veri?.sira?.sira, r1.veri?.sira?.sira);
});

test("7300: profil deseni yalnız kazanılan ödül; hesap bağlama ödülü istemciden yazılamaz", async () => {
  const a = await oyuncu();
  const r = (p: Record<string, unknown>) => a.c.schema("ortak").rpc("profil_ayari", { p_oyun: "deneme", ...p });
  await sql`insert into ortak.oyuncular (oyun_id, kullanici_id) values ('deneme', ${a.id}) on conflict do nothing`;
  assert.match((await r({ p_desen: "desen-kazanilmamis" })).error?.message ?? "", /desen_yok/, "kazanılmamış desen ret");
  assert.equal((await r({ p_desen: "" })).error, null, "varsayılana dönüş serbest");
  await sql`insert into ortak.oduller (oyun_id, kullanici_id, odul, kaynak) values ('deneme', ${a.id}, 'desen-kazanilan', 'test')`;
  assert.equal((await r({ p_desen: "desen-kazanilan" })).data?.desen, "desen-kazanilan");
  // Halka'nın bağlama ödülü: sunucu vermeden istemci yazamaz (sessizce atlanır), verince yazılır
  const halka = (o: unknown) => a.c.schema("ortak").rpc("odul_kaydet", { p_oyun: "halka", p_oduller: o });
  const bag = (await sql`select ayarlar -> 'hesap' ->> 'baglama_odulu' as b from ortak.oyunlar where id = 'halka'`)[0]!.b as string;
  assert.ok(bag, "halka bağlama ödülü tanımlı");
  assert.equal((await halka([{ odul: bag }, { odul: "rozet-ozel-test" }])).data, 1, "yalnız serbest ödül yazıldı");
  await a.c.schema("ortak").rpc("baglama_odulu_al", { p_oyun: "halka" });
  assert.equal((await halka([{ odul: bag }])).data, 1, "sunucu verdikten sonra yazılır");
});

test("7600: Halka sunucu ödülleri istemciden yazılamaz; sezon ödülü sunucu sayacından", async () => {
  const a = await oyuncu();
  const yaz = (o: unknown) => a.c.schema("ortak").rpc("odul_kaydet", { p_oyun: "halka", p_oduller: o });
  assert.equal((await yaz([{ odul: "desen-2027-bahar" }, { odul: "cerceve-x" }, { odul: "rozet-etkinlik-y" }, { odul: "rozet-usta-2026-12-05" }, { odul: "rozet-serbest" }])).data, 1, "yalnız önek dışı ödül yazılır");
  // sezon: eşik 2 gün; nabız boşluklu gün sayılmaz
  const n = Math.floor(Math.random() * 1e6);
  await sql`insert into halka.sezonlar (id, basla, bitir, yarim, tam, yarim_esik, tam_esik) values (${"s" + n}, '2031-03-01', '2031-03-31', ${"desen-s" + n}, ${"cerceve-s" + n}, 2, 3)`;
  const skor = (gun: string, bayrak: string[] = []) => sql`insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, run_id, bayraklar) values ('halka', ${a.id}, 'gunluk', ${gun}, 1, gen_random_uuid(), ${bayrak})`;
  await skor("2031-03-02"); await skor("2031-03-03", ["nabiz_boslugu"]);
  const hesapla = async () => (await sql`select public.halka_odul_hesapla(${a.id}, 'gunluk', '2031-03-03') as r`)[0]!.r as string[];
  assert.deepEqual(await hesapla(), [], "1 geçerli gün: ödül yok");
  await skor("2031-03-04");
  assert.deepEqual(await hesapla(), ["desen-s" + n], "2 geçerli gün: yarım albüm deseni");
  assert.deepEqual(await hesapla(), [], "tekrar yazılmaz");
  const [{ kaynak }] = await sql`select kaynak from ortak.oduller where oyun_id = 'halka' and kullanici_id = ${a.id} and odul = ${"desen-s" + n}`;
  assert.equal(kaynak, "sunucu");
  for (const f of ["halka_odul_hesapla", "halka_etkinlik_cozum", "halka_odul_yukle"])
    assert.ok((await a.c.rpc(f, {})).error, `${f} istemciye kapalı`);
  await sql`delete from halka.sezonlar where id = ${"s" + n}`;
});

test("GUV-6 (8820): önizlemedeki oyunun sıralaması testçi olmayana ve anon'a boş, testçiye dolu", async () => {
  const a = await oyuncu(), t = await oyuncu();
  await sql`insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, run_id) values ('deneme', ${a.id}, 'gunluk', ${bugun()}, 7, gen_random_uuid())`;
  const [{ ayarlar }] = await sql`select ayarlar from ortak.oyunlar where id = 'deneme'`;
  const tablo = async (c: SupabaseClient) => {
    const r = await c.schema("ortak").rpc("siralama", { p_oyun: "deneme", p_tur: "gunluk", p_donem: bugun() });
    assert.equal(r.error, null, JSON.stringify(r.error));
    return r.data as { toplam: number; satirlar: unknown[] };
  };
  assert.ok((await tablo(istemci())).satirlar.length > 0, "yayındayken anon görür");
  await sql`insert into ortak.testciler (kullanici_id) values (${t.id})`;
  await sql`update ortak.oyunlar set ayarlar = ayarlar || '{"yayin": "onizleme"}' where id = 'deneme'`;
  try {
    assert.deepEqual(await tablo(istemci()), { toplam: 0, kapandi: false, ben: null, satirlar: [] });
    assert.deepEqual((await tablo(a.c)).satirlar, []);
    assert.ok((await tablo(t.c)).satirlar.length > 0, "testçi görür");
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ${sql.json(ayarlar)} where id = 'deneme'`;
    await sql`delete from ortak.testciler where kullanici_id = ${t.id}`;
  }
});

test("BG-18 (8840): kurulum özeti zamanlanmış işle silinir, yazma yolunda olasılıklı silme yok", async () => {
  // 8870: saatlik (kayıt en çok 3 gün 1 saat; gizlilik metni "3 gün")
  const [{ n }] = await sql`select count(*)::int as n from cron.job where jobname = 'ortak-kurulum-ozeti-temizle' and command like '%kurulum_gunluk%3 days%' and schedule = '45 * * * *'`;
  assert.equal(n, 1);
  const [{ d }] = await sql`select pg_get_functiondef('ortak.kurulum_baska_hesap(text,text,text,uuid)'::regprocedure) as d`;
  assert.ok(!/random\(\)/.test(d), "kurulum_baska_hesap içinde random() kalmamalı");
});

test("GUV-6b (8890): önizlemede arkadaş tablosu ve BG genel görünümleri testçi olmayana boş, testçiye dolu", async () => {
  const a = await oyuncu(), t = await oyuncu();
  await sql`insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, run_id) values ('deneme', ${a.id}, 'gunluk', ${bugun()}, 7, gen_random_uuid())`;
  await sql`insert into ortak.skorlar (oyun_id, kullanici_id, tur, donem, puan, run_id) values ('deneme', ${t.id}, 'gunluk', ${bugun()}, 5, gen_random_uuid())`;
  const [{ ayarlar }] = await sql`select ayarlar from ortak.oyunlar where id = 'deneme'`;
  const [{ sezgi }] = await sql`select ayarlar as sezgi from ortak.oyunlar where id = 'sezgi'`;
  const tablo = async (c: SupabaseClient) => {
    const r = await c.schema("ortak").rpc("arkadas_tablosu", { p_oyun: "deneme", p_tur: "gunluk", p_donem: bugun() });
    assert.equal(r.error, null, JSON.stringify(r.error));
    return (r.data as { satirlar: unknown[] }).satirlar;
  };
  const gorunum = async (c: SupabaseClient, ad: string) => {
    const r = await c.schema("sezgi").from(ad).select(ad === "league_members_v" ? "uye" : "username").limit(1); // sütun düzeyinde yetki: * değil
    assert.equal(r.error, null, JSON.stringify(r.error));
    return r.data!;
  };
  assert.equal((await tablo(a.c)).length, 1, "yayındayken kendi satırı görünür");
  await sql`insert into ortak.testciler (kullanici_id) values (${t.id})`;
  await sql`update ortak.oyunlar set ayarlar = ayarlar || '{"yayin": "onizleme"}' where id = 'deneme'`;
  await sql`update ortak.oyunlar set ayarlar = ayarlar || '{"yayin": "onizleme"}' where id = 'sezgi'`;
  try {
    assert.deepEqual(await tablo(a.c), [], "önizlemede testçi olmayana boş");
    assert.equal((await tablo(t.c)).length, 1, "testçi görür");
    for (const g of ["board_week_v", "board_all_time_v", "board_day", "board_game_day", "board_race", "board_race_day"]) {
      assert.deepEqual(await gorunum(istemci(), g), [], `${g} anon'a boş`);
      assert.deepEqual(await gorunum(a.c, g), [], `${g} testçi olmayana boş`);
    }
    for (const g of ["league_board_day", "league_board_week", "league_members_v"]) assert.deepEqual(await gorunum(a.c, g), [], `${g} testçi olmayana boş`);
    const [{ n }] = await sql`select count(*)::int as n from pg_views where schemaname = 'sezgi'
      and viewname in ('board_day','board_game_day','board_race','board_race_day','league_board_all_time','league_board_day','league_board_game_day','league_board_week','league_members_v')
      and definition like '%tablo_acik()%'`;
    assert.equal(n, 9, "bütün BG görünümleri önizleme süzgecinde");
    // Zamanlanmış refresh_boards JWT'siz koşar: süzgeç açık demeli, yoksa materyalize tablolar önizlemede boşalır.
    const [{ acik }] = await sql`select sezgi.tablo_acik() as acik`;
    assert.equal(acik, true, "JWT'siz sunucu işi için tablo açık");
    const [{ tanim }] = await sql`select pg_get_viewdef('sezgi.board_week_v'::regclass) as tanim`;
    assert.match(tanim, /tablo_acik\(\)/);
  } finally {
    await sql`update ortak.oyunlar set ayarlar = ${sql.json(ayarlar)} where id = 'deneme'`;
    await sql`update ortak.oyunlar set ayarlar = ${sql.json(sezgi)} where id = 'sezgi'`;
    await sql`delete from ortak.testciler where kullanici_id = ${t.id}`;
  }
});
