// Göç 8650 (Koku İzi, KI-5/KI-6): oyun satırı (eşitlik ortak, lig bayrakla kapalı), koku.gunluk yalnız servis rolüne,
// açılmış gün koruması, yükleme kuralı, yönetim kaydı.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { istemci, sql, yonetici, gunlukKoru } from "./yardimci.ts";

const gun = (fark: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(Date.now() + fark * 864e5));
const geriKoy = await gunlukKoru("koku", [gun(-1), gun(1)]);
after(async () => { await geriKoy(); await sql.end(); });
const temizle = (gunler: string[]) => sql.begin(async (t) => { await t`set local koku.duzeltme = 'evet'`; await t`delete from koku.gunluk where gun = any(${gunler})`; });
const satir = (g: string, n: number) => ({ gun: g, sira: 1, seviye: { id: `g-${g}`, n }, par: 7, usta: 5, cozum: [{ e: n }], icerik_hash: `h${n}`, rules_version: 2 });

test("8650 koku: oyun satırı ve tablo/uçlar istemciye kapalı", async () => {
  const [o] = await sql`select ad, ayarlar from ortak.oyunlar where id = 'koku'`;
  assert.equal(o!.ad, "Koku İzi");
  assert.deepEqual([o!.ayarlar.siralama.yon, o!.ayarlar.siralama.esitlik, o!.ayarlar.yayin], ["azalan", "ortak", "onizleme"]);
  assert.deepEqual([o!.ayarlar.lig.kademeler.length, o!.ayarlar.lig.en_iyi_gun, o!.ayarlar.lig.esitlik], [5, 5, "ortak"]);
  assert.ok(o!.ayarlar.bayraklar.kapali.includes("lig"), "lig yayın kararına dek kapalı");
  for (const rol of ["anon", "authenticated"]) {
    await assert.rejects(sql.begin(async (t) => { await t.unsafe(`set local role ${rol}`); await t`select * from koku.gunluk limit 1`; }), /permission denied/, rol);
  }
  assert.ok((await istemci().rpc("koku_gunluk_oku", { p_gun: gun(0) })).error);
  assert.ok((await istemci().rpc("koku_gunluk_yukle", { p_satirlar: [], p_surum: "x" })).error);
});

test("8650 koku.gunluk: açılmış gün korunur, gelecek gün yalnız değişince güncellenir, yönetim kaydı", async () => {
  const dun = gun(-1), yarin = gun(1);
  await temizle([dun, yarin]);
  const sv = yonetici();
  const r1 = (await sv.rpc("koku_gunluk_yukle", { p_satirlar: [satir(dun, 1), satir(yarin, 1)], p_surum: "v1" })).data;
  assert.equal(r1.yazilan, 2);
  const r2 = (await sv.rpc("koku_gunluk_yukle", { p_satirlar: [satir(dun, 2), satir(yarin, 1)], p_surum: "v2" })).data;
  assert.deepEqual([r2.yazilan, r2.atlanan], [0, 2], "açılmış gün ve değişmeyen gelecek gün atlanır");
  const r3 = (await sv.rpc("koku_gunluk_yukle", { p_satirlar: [satir(yarin, 3)], p_surum: "v3" })).data;
  assert.equal(r3.yazilan, 1);
  const { data: o } = await sv.rpc("koku_gunluk_oku", { p_gun: yarin });
  assert.deepEqual([o.icerik_hash, o.rules_version, o.usta], ["h3", 2, 5]);
  assert.equal((await sv.rpc("koku_gunluk_oku", { p_gun: dun })).data.icerik_hash, "h1", "açılmış gün değişmedi");
  await assert.rejects(sql`update koku.gunluk set par = 99 where gun = ${dun}`, /acilmis_gun_degisemez/);
  await assert.rejects(sql`delete from koku.gunluk where gun = ${dun}`, /acilmis_gun_degisemez/);
  const [k] = await sql`select count(*)::int as n from ortak.yonetim_kaydi where tablo like '%koku.gunluk' and anahtar = ${yarin}`;
  assert.ok(k!.n >= 2, `yönetim kaydı (${k!.n})`);
  await temizle([dun, yarin]);
});
