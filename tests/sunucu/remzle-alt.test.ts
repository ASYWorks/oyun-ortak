// Göç 8610 (RZ-7): Remzle alt oyun günlükleri (Keşif/Yarış). Tablo istemciye kapalı; anahtar (gün, kip, motor);
// açılmış gün değişmez; gelecek gün yalnız yeni sürümle güncellenir; okuma tek satır ya da null.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { gunlukKoru, istemci, sql, yonetici } from "./yardimci.ts";

const gun = (fark: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(Date.now() + fark * 864e5));
const geriKoy = await gunlukKoru("remzle", [gun(-1), gun(0), gun(1)], { tablo: "alt_gunluk" });
after(async () => { await geriKoy(); await sql.end(); });
const oz = (c: string) => c.repeat(64).slice(0, 64);
const satir = (g: string, kip: string, motor: string, c: string) =>
  ({ gun: g, kip, motor, cevap_ozet: oz(c), ipuclari: ["a", "b", "c"], zorluk: 2, gosterim: { motor, c } });
const temizle = (gunler: string[]) => sql.begin(async (t) => { await t`set local remzle.duzeltme = 'evet'`; await t`delete from remzle.alt_gunluk where gun = any(${gunler})`; });

test("8610 remzle alt günlük: tablo ve uçlar istemciye kapalı", async () => {
  for (const rol of ["anon", "authenticated"]) {
    await assert.rejects(sql.begin(async (t) => { await t.unsafe(`set local role ${rol}`); await t`select * from remzle.alt_gunluk limit 1`; }), /permission denied/, rol);
  }
  for (const [fn, a] of [["remzle_alt_oku", { p_gun: gun(0), p_kip: "kesif", p_motor: "morse" }], ["remzle_alt_yukle", { p_satirlar: [], p_surum: "x" }]] as const) {
    assert.ok((await istemci().rpc(fn, a)).error, `${fn} anon'a kapalı`);
  }
});

test("8610 remzle alt günlük: yükleme, açılmış gün koruması, kip/motor ayrımı, yönetim kaydı", async () => {
  const dun = gun(-1), bugun = gun(0), yarin = gun(1);
  await temizle([dun, bugun, yarin]);
  const sv = yonetici();
  const y1 = (await sv.rpc("remzle_alt_yukle", { p_satirlar: [satir(dun, "kesif", "morse", "a"), satir(bugun, "kesif", "morse", "b"),
    satir(bugun, "yaris", "morse", "c"), satir(bugun, "kesif", "caesar", "d"), satir(yarin, "kesif", "morse", "e")], p_surum: "v1" })).data;
  assert.equal(y1.yazilan, 5);
  const y2 = (await sv.rpc("remzle_alt_yukle", { p_satirlar: [satir(dun, "kesif", "morse", "f"), satir(yarin, "kesif", "morse", "f")], p_surum: "v2" })).data;
  assert.deepEqual([y2.yazilan, y2.atlanan], [1, 1], "yalnız gelecek gün güncellenir");
  const oku = async (g: string, kip: string, motor: string) => (await sv.rpc("remzle_alt_oku", { p_gun: g, p_kip: kip, p_motor: motor })).data;
  assert.equal((await oku(dun, "kesif", "morse")).cevap_ozet, oz("a"), "açılmış gün değişmedi");
  assert.equal((await oku(yarin, "kesif", "morse")).cevap_ozet, oz("f"));
  assert.equal((await oku(bugun, "yaris", "morse")).cevap_ozet, oz("c"), "kip ayrı");
  assert.equal((await oku(bugun, "kesif", "caesar")).cevap_ozet, oz("d"), "motor ayrı");
  assert.equal(await oku(gun(30), "kesif", "morse"), null);
  await assert.rejects(sql`update remzle.alt_gunluk set gosterim = '{"x":1}' where gun = ${bugun}`, /acilmis_gun_degisemez/);
  await assert.rejects(sql`delete from remzle.alt_gunluk where gun = ${dun}`, /acilmis_gun_degisemez/);
  await assert.rejects(sql`insert into remzle.alt_gunluk (gun, kip, motor, cevap_ozet, ipuclari, zorluk, gosterim, icerik_surumu)
    values (${gun(5)}, 'gunluk', 'morse', ${oz("a")}, '["a","b","c"]', 1, '{}', 'v')`, /check/, "kip yalnız kesif|yaris");
  const [k] = await sql`select count(*)::int as n from ortak.yonetim_kaydi where tablo like '%alt_gunluk' and anahtar = ${yarin}`;
  assert.ok(k!.n >= 2, `yönetim kaydı yazıldı (${k!.n})`);
  await temizle([dun, bugun, yarin]);
});

test("8900 remzle v4: 7 Aralık'tan günlük ve Yarış ikincille sıralanır, önceki günler ve Keşif değil", async () => {
  const ik = async (tur: string, donem: string) => (await sql`select ortak.ikincilli('remzle', ${tur}, ${donem}) as v`)[0]!.v as boolean;
  assert.equal(await ik("gunluk", "2026-12-07"), true);
  assert.equal(await ik("gunluk", "2026-12-06"), false, "v3 günü eski kuralda");
  assert.equal(await ik("alt", "2026-12-07:cit:yaris"), true);
  assert.equal(await ik("alt", "2026-12-07:cit:kesif"), false);
});
