import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { denetle, kapi } from './ajan-kapisi.mjs';

const hep = () => true;
/** Klasörü "gecis-bekliyor" olarak içeren geçici korunan liste (v0.30.0: listede olmayan klasör engel). */
const listeIle = (d) => { const y = join(mkdtempSync(join(tmpdir(), 'liste-')), 'l.json'); writeFileSync(y, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] })); return { liste: y }; };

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

test('kapı: engelleyici.json yoksa kapalı; varsa yayın kipindeki gereken ajanlar ve onay kaydı', async () => {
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

test('kapı: ONAY ağacından sonra yalnız defter değiştiyse geçer, ilgili dosya değiştiyse geçersiz', async () => {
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

test('kapı: kapsam kaybı ve yeniden adlandırmada eski yol (ST-23)', async () => {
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
