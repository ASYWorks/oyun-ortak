import { test } from 'node:test';
import { harnessYok } from './kardes.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AYNI_KOD_RED, ayniKodGit, denetle, dumanSurumleri, kapi, kurucuTurSorunu, kosulluEngelleyici, paketEngelleyici, REF, refOf, surumsuzIceAktarim } from './ajan-kapisi.mjs';

const hep = () => true;
/** Klasörü "gecis-bekliyor" olarak içeren geçici korunan liste (v0.30.0: listede olmayan klasör engel). */
/** v0.30.4: paket engelleyici listesi verilen sahte paket kökü (varsayılan boş: yalnız proje listesi sayılır). */
const paketKoku = (engelleyici = []) => { const h = mkdtempSync(join(tmpdir(), 'paket-')); mkdirSync(join(h, 'paketler/oyun'), { recursive: true });
  writeFileSync(join(h, 'paketler/oyun/paket.json'), JSON.stringify({ engelleyici: 'engelleyici.json' })); writeFileSync(join(h, 'paketler/oyun/engelleyici.json'), JSON.stringify({ engelleyici })); return h; };
const listeIle = (d, paket = []) => { const y = join(mkdtempSync(join(tmpdir(), 'liste-')), 'l.json'); writeFileSync(y, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] })); return { liste: y, paketKok: paketKoku(paket) }; };

test('engelleyici ajanda kayıt yok ya da RED: yayın durur; öbürleri uyarı', () => {
  const r = denetle({
    gerekenler: ['oyun-qa', 'puan-hakemi'], engelleyici: ['oyun-qa'], tabanZaman: '2026-11-30T00:00:00Z', ataMi: hep,
    kayitlar: [{ ajan: 'oyun-qa', karar: 'ONAY', head: 'a', zaman: '2026-11-30T01:00:00Z' }, { ajan: 'oyun-qa', karar: 'RED', head: 'b', zaman: '2026-11-30T02:00:00Z' }],
  });
  assert.deepEqual(r.engel, ['oyun-qa: son karar RED']);
  assert.deepEqual(r.uyari, ['puan-hakemi: kayıt yok']);
});

test('son yayından önceki ya da yayınlanan commit dışı onay sayılmaz; gerekçesiz GEÇERSİZ kayıt yok sayılır (v0.30.0)', () => {
  const kayitlar = [
    { ajan: 'oyun-qa', karar: 'ONAY', head: 'eski', zaman: '2026-11-29T00:00:00Z' },
    { ajan: 'oyun-qa', karar: 'ONAY', head: 'baska-dal', zaman: '2026-11-30T05:00:00Z' },
    { ajan: 'guvenlik-denetcisi', karar: 'GEÇERSİZ', head: 'x', zaman: '2026-11-30T05:00:00Z' },
  ];
  const r = denetle({ gerekenler: ['oyun-qa', 'guvenlik-denetcisi'], engelleyici: ['oyun-qa', 'guvenlik-denetcisi'], kayitlar,
    tabanZaman: '2026-11-30T00:00:00Z', ataMi: (h) => h !== 'baska-dal' });
  assert.deepEqual(r.engel, ['oyun-qa: kayıt yok', 'guvenlik-denetcisi: kayıt yok (son kayıt GEÇERSİZ, gerekçesiz); denetimi yeniden iste']);
});

test('GEÇERSİZ yer_yok (yer göstermeyen RED) eksik ONAY sayılır; düz GEÇERSİZ de kayıt yok (v0.30.0)', () => {
  const k = (ajan, neden) => ({ ajan, karar: 'GEÇERSİZ', neden, head: 'h', zaman: '2026-11-30T05:00:00Z' });
  const r = denetle({ gerekenler: ['oyun-qa', 'puan-hakemi'], engelleyici: ['oyun-qa', 'puan-hakemi'], kayitlar: [k('oyun-qa', 'yer_yok'), k('puan-hakemi')],
    tabanZaman: '2026-11-30T00:00:00Z', ataMi: hep });
  assert.deepEqual(r.engel, ['oyun-qa: son kayıt GEÇERSİZ (RED yer göstermedi); denetimi yerle birlikte yeniden iste',
    'puan-hakemi: kayıt yok (son kayıt GEÇERSİZ, gerekçesiz); denetimi yeniden iste']);
});

test('kapı: engelleyici.json yoksa kapalı; varsa yayın kipindeki gereken ajanlar ve onay kaydı', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'kapi-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.md'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const ilk = git('rev-parse', 'HEAD').stdout.trim();
  writeFileSync(join(d, 'puan.ts'), 'x'); git('add', '.'); git('commit', '-qm', '2');
  const son = git('rev-parse', 'HEAD').stdout.trim();
  const gunluk = join(d, 'gunluk.jsonl');
  writeFileSync(gunluk, JSON.stringify({ zaman: '2026-11-30T00:00:00Z', klasor: d, commitTam: ilk, sonuc: 'yayinda' }) + '\n');
  assert.equal(await kapi(d, son, gunluk, listeIle(d)), null);
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['oyun-qa'] }));
  let k = await kapi(d, son, gunluk, listeIle(d));
  assert.deepEqual([...k.gerekenler].sort(), ['kod-gozden-gecirici', 'oyun-qa', 'puan-hakemi']);
  assert.deepEqual(k.engel, ['oyun-qa: kayıt yok']);
  writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-11-30T03:00:00Z', ajan: 'oyun-qa', karar: 'ONAY', head: son }) + '\n');
  k = await kapi(d, son, gunluk, listeIle(d));
  assert.deepEqual(k.engel, []);
  // iki engelleyici olmayan ajanın "kayıt yok"u + eski biçim (v0.29.0)
  assert.equal(k.uyari.filter((u) => /kayıt yok/.test(u)).length, 2);
  assert.ok(k.uyari.some((u) => /oyun-qa: ONAY eski biçimde/.test(u)));
});

test('genel/plan kipi ve karar:null kayıt sayılmaz; ONAY sonrası alanında değişiklik geçersiz kılar', () => {
  const z = '2026-11-30T05:00:00Z';
  const temel = { gerekenler: ['oyun-qa'], engelleyici: ['oyun-qa'], tabanZaman: '2026-11-30T00:00:00Z', ataMi: hep };
  assert.deepEqual(denetle({ ...temel, kayitlar: [{ ajan: 'oyun-qa', karar: 'ONAY', head: 'a', zaman: z, kip: 'genel' }] }).engel, ['oyun-qa: kayıt yok']);
  assert.deepEqual(denetle({ ...temel, kayitlar: [{ ajan: 'oyun-qa', karar: 'ONAY', head: 'a', zaman: z, kip: 'plan' }] }).engel, ['oyun-qa: kayıt yok']);
  // null karar daha önceki ONAY'ı gölgelemez
  const r = denetle({ ...temel, kayitlar: [{ ajan: 'oyun-qa', karar: 'ONAY', head: 'a', zaman: z, kip: 'is' }, { ajan: 'oyun-qa', karar: null, head: 'a', zaman: '2026-11-30T06:00:00Z' }] });
  assert.deepEqual(r.engel, []);
  const s = denetle({ ...temel, kayitlar: [{ ajan: 'oyun-qa', karar: 'ONAY', head: 'a', zaman: z }], sonraTetikler: () => true });
  assert.match(s.engel[0], /ONAY sonrasında/);
});

test('kapı: ONAY ağacından sonra yalnız defter değiştiyse geçer, ilgili dosya değiştiyse geçersiz', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'kapi-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.md'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const ilk = git('rev-parse', 'HEAD').stdout.trim();
  writeFileSync(join(d, 'puan.ts'), 'x'); git('add', '.'); git('commit', '-qm', '2');
  const onayHead = git('rev-parse', 'HEAD').stdout.trim();
  const agac = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  const gunluk = join(d, 'gunluk.jsonl');
  writeFileSync(gunluk, JSON.stringify({ zaman: '2026-11-30T00:00:00Z', klasor: d, commitTam: ilk, sonuc: 'yayinda' }) + '\n');
  mkdirSync(join(d, '.harness')); mkdirSync(join(d, 'docs'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['puan-hakemi'] }));
  writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-11-30T03:00:00Z', ajan: 'puan-hakemi', karar: 'ONAY', head: onayHead, agac, kip: 'is' }) + '\n');
  writeFileSync(join(d, 'docs/YAPILACAK.md'), 'y'); git('add', 'docs'); git('commit', '-qm', '3');
  let k = await kapi(d, git('rev-parse', 'HEAD').stdout.trim(), gunluk, listeIle(d));
  assert.deepEqual(k.engel, []);
  writeFileSync(join(d, 'puan.ts'), 'degisti'); git('add', 'puan.ts'); git('commit', '-qm', '4');
  k = await kapi(d, git('rev-parse', 'HEAD').stdout.trim(), gunluk, listeIle(d));
  assert.match(k.engel.join(), /puan-hakemi: ONAY sonrasında/);
});

test('kapsam kaybı: silinen test dosyası ve eklenen .skip/.only/test.fixme (saf)', async () => {
  const { kapsamCoz } = await import('./ajan-kapisi.mjs');
  const ns = ['D', 'src/a.test.ts', 'D', 'src/a.ts', 'D', 'tests/sunucu/x.ts', 'M', 'e2e/y.spec.ts', ''].join('\0');
  const yama = ['+++ b/src/b.test.ts', "+test.skip('x', () => {});", "+  it.only('y', () => {});", "-test.skip('eski')", '+++ b/e2e/c.ts', "+test.fixme('z');", '+const skip = 1;'].join('\n');
  const r = kapsamCoz(ns, yama);
  assert.deepEqual(r.silinen, ['src/a.test.ts', 'tests/sunucu/x.ts']);
  assert.deepEqual(r.atlanan, ["src/b.test.ts: test.skip('x', () => {});", "src/b.test.ts: it.only('y', () => {});", "e2e/c.ts: test.fixme('z');"]);
});

test('kapı: kapsam kaybı ve yeniden adlandırmada eski yol (ST-23)', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'kapi-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'src'));
  writeFileSync(join(d, 'puan.ts'), 'export const puan = 1;\n'); writeFileSync(join(d, 'src/a.test.ts'), "test('a', () => {});\n");
  writeFileSync(join(d, 'src/b.test.ts'), "test('b', () => {});\n"); git('add', '.'); git('commit', '-qm', '1');
  const ilk = git('rev-parse', 'HEAD').stdout.trim();
  git('mv', 'puan.ts', 'notlar.md'); git('rm', '-q', 'src/a.test.ts');
  writeFileSync(join(d, 'src/b.test.ts'), "test.skip('b', () => {});\n"); git('add', '.'); git('commit', '-qm', '2');
  const son = git('rev-parse', 'HEAD').stdout.trim();
  const gunluk = join(d, 'gunluk.jsonl');
  writeFileSync(gunluk, JSON.stringify({ zaman: '2026-11-30T00:00:00Z', klasor: d, commitTam: ilk, sonuc: 'yayinda' }) + '\n');
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: [] }));
  const k = await kapi(d, son, gunluk, listeIle(d));
  assert.ok(k.gerekenler.includes('puan-hakemi'), 'yeniden adlandırılan puan.ts eski yoluyla değerlendirilmeli');
  assert.deepEqual(k.kapsamKaybi, { silinen: ['src/a.test.ts'], atlanan: ["src/b.test.ts: test.skip('b', () => {});"] });
});

test('v0.30.4 engelleyici = paket ∪ proje: proje daraltamaz; proje yok/bozuk → paket; paket yok → geçişte uyarı, ikisi de yoksa engel', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'kapi-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'puan.ts'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const c = git('rev-parse', 'HEAD').stdout.trim();
  mkdirSync(join(d, '.harness'));
  const g = join(d, 'g.jsonl');
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: [] })); // proje listeyi boşaltmış
  let k = await kapi(d, c, g, { ...listeIle(d, ['puan-hakemi']), yalniz: ['puan-hakemi', 'oyun-qa'] });
  assert.deepEqual(k.engel, ['puan-hakemi: kayıt yok']);
  assert.deepEqual(k.engelleyiciKaynak, { paket: ['puan-hakemi'], proje: [], etkin: ['puan-hakemi'] });
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['oyun-qa'] }));
  k = await kapi(d, c, g, { ...listeIle(d, ['puan-hakemi']), yalniz: ['puan-hakemi', 'oyun-qa'] });
  assert.deepEqual(k.engelleyiciKaynak.etkin, ['puan-hakemi', 'oyun-qa']); assert.equal(k.engel.length, 2);
  writeFileSync(join(d, '.harness/engelleyici.json'), '{bozuk');
  k = await kapi(d, c, g, { ...listeIle(d, ['puan-hakemi']), yalniz: ['puan-hakemi'] });
  // Güvenlik 2 Aralık: kurulu geçiş oyununda proje listesi bozuk → kurulum-eksik engeli (kurucu onayıyla geçilir)
  assert.equal(k.engel.length, 2); assert.match(k.engel[0], /^harness kurulumu eksik \(kurulum-eksik\): .*paket listesi kullanıldı/);
  assert.equal(k.engel[1], 'puan-hakemi: kayıt yok');
  const bosKok = mkdtempSync(join(tmpdir(), 'paketsiz-'));
  k = await kapi(d, c, g, { ...listeIle(d), paketKok: bosKok, yalniz: ['puan-hakemi'] });
  assert.match(k.engel[0], /yok ya da bozuk ve harness paket listesi okunamadı/);
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['oyun-qa'] }));
  k = await kapi(d, c, g, { ...listeIle(d), paketKok: bosKok, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, ['oyun-qa: kayıt yok']); assert.ok(k.uyari.some((u) => /paket engelleyici listesi okunamadı/.test(u)));
  // paket.json'daki dosya adı dışarı çıkamaz
  const kotu = mkdtempSync(join(tmpdir(), 'paket-')); mkdirSync(join(kotu, 'paketler/oyun'), { recursive: true });
  writeFileSync(join(kotu, 'paketler/oyun/paket.json'), JSON.stringify({ engelleyici: '../../x.json' }));
  assert.equal(paketEngelleyici(kotu), null);
});

test('güvenlik 2 Aralık: .harness/ varsa kurulu; proje engelleyici.json yoksa geçişte kurulum-eksik engeli; .harness yoksa kapı kapalı', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'kapi-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'puan.ts'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const c = git('rev-parse', 'HEAD').stdout.trim(), g = join(d, 'g.jsonl');
  assert.equal(await kapi(d, c, g, { ...listeIle(d, ['oyun-qa']), yalniz: ['oyun-qa'] }), null, 'kurulu değil: bugünkü davranış');
  mkdirSync(join(d, '.harness')); // işaret dosyaları silinmiş, klasör duruyor
  const k = await kapi(d, c, g, { ...listeIle(d, ['oyun-qa']), yalniz: ['oyun-qa'] });
  assert.deepEqual(k.kesin, []);
  assert.match(k.engel[0], /kurulum-eksik.*engelleyici\.json yok ya da bozuk.*--tur kurulum-eksik/);
  assert.equal(k.engel[1], 'oyun-qa: kayıt yok');
  assert.equal(kurucuTurSorunu(k.engel, 'kurulum-eksik'), null, 'kurucu onayıyla geçilir');
});

test('v0.30.4 aynı kodda RED → ONAY engel; kod değişince ya da GEÇERSİZ/ortam RED sonrası geçer; kurucu yalnız yanlis-red', () => {
  const temel = { gerekenler: ['oyun-qa'], engelleyici: ['oyun-qa'], ataMi: hep };
  const k = (karar, agac, saat, ek = {}) => ({ ajan: 'oyun-qa', karar, head: 'h', agac, zaman: `2026-12-02T0${saat}:00:00Z`, ...ek });
  const r = denetle({ ...temel, kayitlar: [k('RED', 'A', 1), k('ONAY', 'A', 2)] });
  assert.equal(r.engel.length, 1); assert.ok(r.engel[0].startsWith(`oyun-qa: ${AYNI_KOD_RED}`));
  assert.deepEqual(denetle({ ...temel, kayitlar: [k('RED', 'A', 1), k('ONAY', 'B', 2)] }).engel, []);
  assert.deepEqual(denetle({ ...temel, kayitlar: [k('GEÇERSİZ', 'A', 1, { neden: 'rapor_eksik' }), k('ONAY', 'A', 2)] }).engel, []);
  assert.deepEqual(denetle({ ...temel, kayitlar: [k('RED', 'A', 1, { ortam: true }), k('ONAY', 'A', 2)] }).engel, []);
  // amend edilmiş (ata olmayan) commit'teki RED, aynı ağaçtaki ONAY'ı yine engeller
  const amend = denetle({ ...temel, ataMi: (h) => h !== 'eski', kayitlar: [k('RED', 'A', 1, { head: 'eski' }), k('ONAY', 'A', 2, { head: 'yeni' })] });
  assert.equal(amend.engel.length, 1); assert.ok(amend.engel[0].includes(AYNI_KOD_RED));
  // ayniKod: yalnız defter değiştiyse aynı kod sayılır
  assert.equal(denetle({ ...temel, kayitlar: [k('RED', 'A', 1), k('ONAY', 'B', 2)], ayniKod: () => true }).engel.length, 1);
  assert.match(kurucuTurSorunu(r.engel, 'risk-kabul'), /yalnız --tur yanlis-red/);
  assert.equal(kurucuTurSorunu(r.engel, 'yanlis-red'), null);
  assert.equal(kurucuTurSorunu(['oyun-qa: kayıt yok'], 'risk-kabul'), null);
});

test('v0.30.4 ayniKodGit: yalnız defter değişikliği aynı kod, kod değişikliği farklı', () => {
  const d = mkdtempSync(join(tmpdir(), 'agac-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.ts'), '1'); git('add', '.'); git('commit', '-qm', '1');
  const t1 = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  mkdirSync(join(d, 'docs')); writeFileSync(join(d, 'docs/YAPILACAK.md'), 'x'); git('add', '.'); git('commit', '-qm', '2');
  const t2 = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  writeFileSync(join(d, 'a.ts'), '2'); git('add', '.'); git('commit', '-qm', '3');
  const t3 = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  const ayni = ayniKodGit(git);
  assert.equal(ayni(t1, t2), true); assert.equal(ayni(t2, t3), false); assert.equal(ayni(t1, 'yok-nesne'), true);
});

test('v0.30.4 Claude sürümü: zorunlu oyunda duman listesinde olmayan claude_surum uyarı (engel değil); alan yoksa sessiz', () => {
  const temel = { gerekenler: ['oyun-qa'], engelleyici: ['oyun-qa'], ataMi: hep, zorunlu: true };
  const onay = (ek) => ({ ajan: 'oyun-qa', karar: 'ONAY', head: 'h', zaman: '2026-12-02T01:00:00Z', harness: '1.0.0', oyun: 'x', tanim_sha: 'abc', baslangic: 'a0', ...ek });
  let r = denetle({ ...temel, kayitlar: [onay({ claude_surum: '2.1.999' })], dumanSurumleri: ['2.1.334'] });
  assert.deepEqual(r.engel, []); assert.match(r.uyari[0], /2\.1\.999 ile alındı; duman testinden geçmiş sürüm değil \(2\.1\.334\)/);
  assert.deepEqual(denetle({ ...temel, kayitlar: [onay({ claude_surum: '2.1.334' })], dumanSurumleri: ['2.1.334'] }).uyari, []);
  assert.deepEqual(denetle({ ...temel, kayitlar: [onay({})], dumanSurumleri: [] }).uyari, []);
  assert.deepEqual(denetle({ ...temel, zorunlu: false, kayitlar: [onay({ claude_surum: '2.1.999' })], dumanSurumleri: [] }).uyari, []);
  const dosya = join(mkdtempSync(join(tmpdir(), 'duman-')), 'duman.json');
  writeFileSync(dosya, JSON.stringify({ surum: '2.1.334', kayit_surum: '2.1.334', gecmis: ['2.1.300', { surum: '2.1.310' }] }));
  assert.deepEqual(dumanSurumleri(dosya), ['2.1.334', '2.1.300', '2.1.310']);
  assert.deepEqual(dumanSurumleri(join(tmpdir(), 'yok-duman-x.json')), []);
});

test('TERFI-G kosullu: desene uyan dosya ajanı engelleyici yapar; paket ve proje birleşir; bozuk desen fail-closed', () => {
  const paket = { 'guvenlik-denetcisi': ['(^|/)supabase/(migrations|functions)/', String.raw`\.sql$`] };
  const proje = { 'guvenlik-denetcisi': [String.raw`(^|/)([^/]*[-_.])?(odeme|payment)[^/]*\.(ts|js|tsx)$`], 'puan-hakemi': ['(^|/)src/puan/'] };
  assert.deepEqual(kosulluEngelleyici([paket, proje], ['src/ui/Button.tsx', 'package.json']), []);
  assert.deepEqual(kosulluEngelleyici([paket, proje], ['supabase/migrations/1_x.sql']), ['guvenlik-denetcisi']);
  assert.deepEqual(kosulluEngelleyici([paket, proje], [String.raw`src\net\odeme.ts`]), ['guvenlik-denetcisi']); // Windows ayracı
  assert.deepEqual(kosulluEngelleyici([paket, proje], ['src/puan/v4.ts', 'src/net/payment-client.ts']).sort(), ['guvenlik-denetcisi', 'puan-hakemi']);
  assert.deepEqual(kosulluEngelleyici([null, 'bozuk', []], ['a.sql']), []);
  // bozuk liste / dize olmayan desen fail-closed: ajan engelleyici
  assert.deepEqual(kosulluEngelleyici([{ 'guvenlik-denetcisi': 'dizi-degil' }], ['a.txt']), ['guvenlik-denetcisi']);
  assert.deepEqual(kosulluEngelleyici([{ 'guvenlik-denetcisi': [42] }], ['a.txt']), ['guvenlik-denetcisi']);
  assert.deepEqual(kosulluEngelleyici([{ 'guvenlik-denetcisi': ['x'.repeat(201)] }], ['a.txt']), ['guvenlik-denetcisi']); // GUV-W
  assert.deepEqual(kosulluEngelleyici([{ 'guvenlik-denetcisi': ['(bozuk'] }], ['herhangi.txt']), ['guvenlik-denetcisi']);
  assert.deepEqual(kosulluEngelleyici([paket], []), []);
  // '__proto__' ve geçersiz ajan adı yok sayılır, kapı bozulmaz; Türkçe karakterli ham yol eşleşir
  assert.deepEqual(kosulluEngelleyici([JSON.parse('{"__proto__": [".*"], "Kötü Ad": [".*"]}')], ['a.ts']), []);
  assert.deepEqual(kosulluEngelleyici([{ 'guvenlik-denetcisi': ['(^|/)[^/]*ödeme[^/]*\\.ts$'] }], ['src/net/ödeme-akışı.ts']), ['guvenlik-denetcisi']);
});

test('0.30.6: sürümü sabit olmayan uzak içe aktarımlar', () => {
  const kod = [
    'import { createClient } from "npm:@supabase/supabase-js@2.119.0";',
    'import x from "npm:zod";',
    'import y from "jsr:@std/path@1.0.8";',
    'import z from "jsr:@std/fs";',
    'import u from "https://deno.land/std@0.224.0/http/server.ts";',
    'import w from "https://esm.sh/lodash";',
    'import r from "./yerel.ts";',
  ].join('\n');
  assert.deepEqual(surumsuzIceAktarim(kod), ['npm:zod', 'jsr:@std/fs', 'https://esm.sh/lodash']);
});

test('refOf: yalnız test/canli; prototip anahtarı reddedilir, REF donmuş (OO-3)', () => {
  assert.equal(refOf('canli'), REF.canli);
  assert.equal(refOf('test'), REF.test);
  for (const k of ['constructor', '__proto__', 'toString', 'Canli', undefined]) assert.equal(refOf(k), undefined, String(k));
  assert.ok(Object.isFrozen(REF));
});

test('GIZLI_YOL: gizli değer yolları eşleşir, olağan kod eşleşmez; uzak okumalar --read-only (OO-10 K-2/K-4)', async () => {
  const { GIZLI_YOL } = await import('./ajan-kapisi.mjs');
  for (const y of ['.env', 'a/.ENV', 'a/.env.local', 'a/.env/x.ts', 'a/prod.env', 'a/.dev.vars', 'a/k.pem', 'a/b.KEY', 'a/secrets.json', 'a/c.p12', 'a/d.PFX', 'a/e.jks', 'a/credentials.json', 'a/gcp_credentials.json', 'a/service-account-x.json', 'a/.npmrc', 'a/id_rsa.pub'])
    assert.ok(GIZLI_YOL.test(y), y);
  for (const y of ['a/index.ts', 'a/environment.ts', 'a/monkey.ts', 'a/keys.ts', 'a/envanter.ts', 'a/npmrc.ts', 'a/credentials.ts'])
    assert.ok(!GIZLI_YOL.test(y), y);
  const { readFileSync } = await import('node:fs');
  for (const f of ['ortak-yapi-denetim.mjs', 'haftalik-rapor.mjs', 'saglik.ts'])
    assert.match(readFileSync(new URL(f, import.meta.url), 'utf8'), /db['", ]+query[\s\S]{0,200}--read-only/, f);
});
