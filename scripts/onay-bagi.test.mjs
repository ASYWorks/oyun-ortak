import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { dizinOzeti, icerikGunlugu, icerikKapisi, kurucuOnayiOku, olayYaz, ozet } from './onay-bagi.mjs';
import { parcala } from './icerik-yukle.mjs';
import { gocOzeti } from './goc-gonder.mjs';

const satirlar = (y) => readFileSync(y, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('kurucu onayı: tür zorunlu, seçenekler söylenir', () => {
  assert.equal(kurucuOnayiOku(['.', 'abc']), null);
  assert.throws(() => kurucuOnayiOku(['--kurucu-onayi', 'neden']), /--tur gerekli: yanlis-red \| risk-kabul \| cita-degisikligi \| kurulum-eksik/);
  assert.throws(() => kurucuOnayiOku(['--kurucu-onayi', 'neden', '--tur', 'baska']), /--tur gerekli/);
  assert.throws(() => kurucuOnayiOku(['--kurucu-onayi', '--tur', 'risk-kabul']), /neden ister/);
  assert.deepEqual(kurucuOnayiOku(['--kurucu-onayi', 'haksız', '--tur', 'yanlis-red']), { gerekce: 'haksız', tur: 'yanlis-red' });
});

test('özet: sıra ve klasör adından bağımsız, içerik değişince değişir', () => {
  const a = mkdtempSync(join(tmpdir(), 'oz-')), b = mkdtempSync(join(tmpdir(), 'oz-'));
  mkdirSync(join(a, 'x')); writeFileSync(join(a, 'x/1.js'), 'bir'); writeFileSync(join(a, 'index.html'), 'iki');
  writeFileSync(join(b, 'index.html'), 'iki'); mkdirSync(join(b, 'x')); writeFileSync(join(b, 'x/1.js'), 'bir');
  assert.equal(dizinOzeti(a).sha256, dizinOzeti(b).sha256);
  assert.deepEqual(dizinOzeti(a), ozet([['index.html', 'iki'], ['x/1.js', 'bir']]));
  assert.equal(dizinOzeti(a).bayt, 6);
  writeFileSync(join(b, 'x/1.js'), 'bir!');
  assert.notEqual(dizinOzeti(a).sha256, dizinOzeti(b).sha256);
});

test('olay: .harness varsa olaylar.jsonl, yoksa yayın günlüğü (klasör yaratılmaz)', () => {
  const d = mkdtempSync(join(tmpdir(), 'olay-')), gunluk = join(d, 'gunluk.jsonl');
  const onay = { gerekce: 'haksız', tur: 'yanlis-red' };
  const engel = ['oyun-qa: son karar RED', 'puan-hakemi: kayıt yok', '.harness/engelleyici.json yok ya da bozuk (harness kurulu): kurulumu onar'];
  assert.equal(olayYaz({ klasor: d, gunlukYolu: gunluk, kanal: 'yayinla', onay, engel, commit: 'c1', oyun: 'koz' }), gunluk);
  assert.equal(existsSync(join(d, '.harness')), false);
  const [g] = satirlar(gunluk);
  assert.equal(g.sonuc, 'olay'); assert.deepEqual(g.ajan, ['oyun-qa', 'puan-hakemi']); assert.equal(g.kanal, 'yayinla');
  mkdirSync(join(d, '.harness'));
  olayYaz({ klasor: d, gunlukYolu: gunluk, kanal: 'goc-gonder', onay: { gerekce: 'g', tur: 'risk-kabul' }, engel: ['guvenlik-denetcisi: kayıt yok'], commit: 'c2', oyun: 'oyun-ortak' });
  const [o] = satirlar(join(d, '.harness/olaylar.jsonl'));
  assert.deepEqual(Object.keys(o), ['zaman', 'tur', 'ajan', 'commit', 'gerekce', 'oyun', 'kanal']);
  assert.equal(o.tur, 'risk-kabul');
  assert.equal(satirlar(gunluk).length, 1);
});

test('içerik kapısı: kurulu değilse geçer; icerik-denetci engelleyiciyken ONAY ya da kurucu onayı ister; günlük satırı', async () => {
  const d = mkdtempSync(join(tmpdir(), 'icerik-')), gunluk = join(d, '..', `${Date.now()}-g.jsonl`);
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.md'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const head = git('rev-parse', 'HEAD').stdout.trim();
  let g = await icerikKapisi({ klasor: d, commit: 'HEAD', arg: [], gunlukYolu: gunluk });
  assert.equal(g.ajanKapisi, null); assert.equal(g.commitTam, head);
  await assert.rejects(icerikKapisi({ klasor: d, commit: 'yok', arg: [], gunlukYolu: gunluk }), /commit bulunamadı/);
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['icerik-denetci'] }));
  await assert.rejects(icerikKapisi({ klasor: d, commit: head, arg: [], gunlukYolu: gunluk }), /icerik-denetci: kayıt yok/);
  await assert.rejects(icerikKapisi({ klasor: d, commit: head, arg: ['--kurucu-onayi', 'n'], gunlukYolu: gunluk }), /--tur gerekli/);
  g = await icerikKapisi({ klasor: d, commit: head, arg: ['--kurucu-onayi', 'n', '--tur', 'kurulum-eksik'], gunlukYolu: gunluk });
  assert.deepEqual(g.kurucuOnayi, { gerekce: 'n', tur: 'kurulum-eksik' });
  writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-12-01T03:00:00Z', ajan: 'icerik-denetci', karar: 'ONAY', head, kip: 'is' }) + '\n');
  g = await icerikKapisi({ klasor: d, commit: head, arg: ['--kurucu-onayi', 'n', '--tur', 'kurulum-eksik'], gunlukYolu: gunluk });
  assert.deepEqual(g.ajanKapisi.engel, []); assert.equal(g.kurucuOnayi, null); // ONAY varken kurucu onayı kullanılmaz
  const s = icerikGunlugu({ klasor: d, commitTam: head, kanal: 'icerik-yukle', hedef: 'rpc/x', ref: 'test', paket: ozet([['a.json', '{}']]), kapi: g, sonuc: 'yuklendi', gunlukYolu: gunluk });
  assert.deepEqual(satirlar(gunluk).at(-1), s);
  assert.equal(s.tur, 'icerik'); assert.equal(s.commitTam, head); assert.equal(s.kurucuOnayiTur, undefined);
});

test('icerik-yukle parçalama ve göç özeti', () => {
  assert.deepEqual(parcala({ p: [1, 2, 3], s: 'v' }, 2), [{ p: [1, 2], s: 'v' }, { p: [3], s: 'v' }]);
  assert.deepEqual(parcala({ p: [1] }, 0), [{ p: [1] }]);
  assert.throws(() => parcala({ a: [], b: [] }, 2), /tek dizi alanı/);
  const d = mkdtempSync(join(tmpdir(), 'gocoz-'));
  mkdirSync(join(d, 'supabase/migrations'), { recursive: true });
  writeFileSync(join(d, 'supabase/migrations/8800_x.sql'), 'select 1;');
  assert.deepEqual(gocOzeti(d, ['8800_x.sql']), ozet([['supabase/migrations/8800_x.sql', 'select 1;']]));
});

test('içerik okuma: depo dışı yol, kirli ağaç, HEAD≠commit durur; izlenen commit\'ten, izlenmeyen uretilmis', async () => {
  const { icerikOku } = await import('./onay-bagi.mjs');
  const d = mkdtempSync(join(tmpdir(), 'icoku-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'icerik'));
  writeFileSync(join(d, 'icerik/g.json'), '{"a":1}'); git('add', '.'); git('commit', '-qm', '1');
  const c1 = git('rev-parse', 'HEAD').stdout.trim();
  writeFileSync(join(d, 'b.md'), 'x'); git('add', '.'); git('commit', '-qm', '2');
  const c2 = git('rev-parse', 'HEAD').stdout.trim();
  writeFileSync(join(d, 'uretilen.json'), '{"u":1}');
  await assert.rejects(icerikOku({ klasor: d, commitTam: c1, yollar: ['icerik/g.json'] }), /HEAD değil/);
  await assert.rejects(icerikOku({ klasor: d, commitTam: c2, yollar: ['../disari.json'] }), /dışında/);
  await assert.rejects(icerikOku({ klasor: d, commitTam: c2, yollar: [join(tmpdir(), 'x.json')] }), /dışında/);
  let r = await icerikOku({ klasor: d, commitTam: c2, yollar: ['icerik/g.json', join(d, 'uretilen.json')] });
  assert.deepEqual(r.ciftler.map(([y, b]) => [y, b.toString()]), [['icerik/g.json', '{"a":1}'], ['uretilen.json', '{"u":1}']]);
  assert.equal(r.uretilmis, true);
  r = await icerikOku({ klasor: d, commitTam: c2, yollar: ['icerik/g.json'] });
  assert.equal(r.uretilmis, false);
  writeFileSync(join(d, 'icerik/g.json'), '{"a":2}');
  await assert.rejects(icerikOku({ klasor: d, commitTam: c2, yollar: ['icerik/g.json'] }), /temiz değil/);
});
