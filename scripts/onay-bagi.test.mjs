import { test } from 'node:test';
import { harnessYok } from './kardes.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { dizinOzeti, icerikGunlugu, icerikKapisi as icerikKapisi_, icerikOzetDegerleri, kararId, kurucuOnayiOku, olayYaz, ozet, uretilmisDenetle, uretilmisKapisi } from './onay-bagi.mjs';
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
  assert.equal(olayYaz({ klasor: d, gunlukYolu: gunluk, kanal: 'yayinla', onay, engel, commit: 'c1', oyun: 'koz', islem: 'i1' }), gunluk);
  assert.equal(existsSync(join(d, '.harness')), false);
  const [g] = satirlar(gunluk);
  assert.equal(g.sonuc, 'olay'); assert.deepEqual(g.ajan, ['oyun-qa', 'puan-hakemi']); assert.equal(g.kanal, 'yayinla');
  mkdirSync(join(d, '.harness'));
  olayYaz({ klasor: d, gunlukYolu: gunluk, kanal: 'goc-gonder', onay: { gerekce: 'g', tur: 'risk-kabul' }, engel: ['guvenlik-denetcisi: kayıt yok'], commit: 'c2', oyun: 'oyun-ortak', islem: 'i2' });
  const [o] = satirlar(join(d, '.harness/olaylar.jsonl'));
  assert.deepEqual(Object.keys(o), ['zaman', 'tur', 'ajan', 'commit', 'gerekce', 'oyun', 'kanal', 'islem', 'karar_id']);
  assert.equal(o.tur, 'risk-kabul');
  assert.equal(satirlar(gunluk).length, 1);
});

test('içerik kapısı: kurulu değilse geçer; icerik-denetci engelleyiciyken ONAY ya da kurucu onayı ister; günlük satırı', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'icerik-')), gunluk = join(d, '..', `${Date.now()}-g.jsonl`);
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.md'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const head = git('rev-parse', 'HEAD').stdout.trim();
  const liste = join(d, '..', `${Date.now()}-liste.json`); // v0.30.0: listede olmayan klasör engel
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const icerikKapisi = (o) => icerikKapisi_({ liste, ...o });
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

test('v0.30.0 kurucu onayı tek kullanımlık karar: karar_id işleme bağlı, aynı metin yeni işlemde yeni karar, kopya kimlik reddedilir', () => {
  const d = mkdtempSync(join(tmpdir(), 'karar-')), gunluk = join(d, 'g.jsonl');
  mkdirSync(join(d, '.harness'));
  const o = (islem) => ({ klasor: d, gunlukYolu: gunluk, kanal: 'yayinla', onay: { gerekce: 'aynı metin', tur: 'yanlis-red' }, engel: ['oyun-qa: son karar RED'], commit: 'c1', oyun: 'koz', islem });
  olayYaz(o('i1')); olayYaz(o('i2')); // aynı metin, iki işlem: iki karar
  olayYaz(o('i1')); // aynı işlemin yeniden denemesi: ikinci kayıt yazılmaz
  const yol = join(d, '.harness/olaylar.jsonl');
  const k = satirlar(yol);
  assert.equal(k.length, 2); assert.notEqual(k[0].karar_id, k[1].karar_id);
  assert.equal(k[0].karar_id, kararId({ oyun: 'KOZ', kanal: 'yayinla', islem: 'i1', commit: 'c1', tur: 'yanlis-red' }));
  // kimlik commit, tür ve kanaldan da etkilenir
  assert.notEqual(kararId({ oyun: 'koz', kanal: 'yayinla', islem: 'i1', commit: 'c2', tur: 'yanlis-red' }), k[0].karar_id);
  assert.notEqual(kararId({ oyun: 'koz', kanal: 'yayinla', islem: 'i1', commit: 'c1', tur: 'risk-kabul' }), k[0].karar_id);
  assert.notEqual(kararId({ oyun: 'koz', kanal: 'goc-gonder:canli', islem: 'i1', commit: 'c1', tur: 'yanlis-red' }), k[0].karar_id);
  // başka işleme kopyalanmış karar reddedilir
  writeFileSync(yol, readFileSync(yol, 'utf8') + JSON.stringify({ ...k[1], islem: 'baska' }) + '\n');
  assert.throws(() => olayYaz(o('i2')), /başka işlemde kullanılmış/);
  assert.throws(() => olayYaz(o(undefined)), /işlem kimliği gerekli/);
});

test('v0.30.0 üretilmiş içerik: icerik_ozet eşleşen icerik-denetci ONAY\'ı yoksa engel; kurucu onayıyla geçilir', () => {
  const d = mkdtempSync(join(tmpdir(), 'uret-'));
  mkdirSync(join(d, '.harness'));
  const g0 = { commitTam: 'c', ajanKapisi: { gerekenler: ['icerik-denetci'], engel: [], uyari: [] }, kurucuOnayi: null };
  const p = (ek) => ({ klasor: d, oyun: 'koku-izi', uretilmis: true, ozetler: ['aaa', 'bbb'], arg: [], ...ek });
  assert.equal(uretilmisKapisi(g0, p({ uretilmis: false })), g0);
  assert.throws(() => uretilmisKapisi(g0, p()), /icerik_ozet eşleşen ONAY yok/);
  const kayit = (...k) => writeFileSync(join(d, '.harness/onaylar.jsonl'), k.map((x) => JSON.stringify({ ajan: 'icerik-denetci', kip: 'is', zaman: 'z', ...x })).join('\n') + '\n');
  kayit({ karar: 'ONAY', icerik_ozet: 'zzz' });
  assert.throws(() => uretilmisKapisi(g0, p()), /eşleşen ONAY yok/);
  kayit({ karar: 'ONAY', icerik_ozet: 'bbb', oyun: 'baska-oyun' });
  assert.throws(() => uretilmisKapisi(g0, p()), /eşleşen ONAY yok/);
  kayit({ karar: 'ONAY', icerik_ozet: 'bbb', oyun: 'koku-izi' });
  assert.equal(uretilmisKapisi(g0, p()), g0);
  kayit({ karar: 'ONAY', icerik_ozet: 'aaa' }, { karar: 'RED', icerik_ozet: 'aaa' });
  assert.throws(() => uretilmisKapisi(g0, p()), /son karar RED/);
  const g = uretilmisKapisi(g0, p({ arg: ['--kurucu-onayi', 'elle baktım', '--tur', 'risk-kabul'] }));
  assert.deepEqual(g.kurucuOnayi, { gerekce: 'elle baktım', tur: 'risk-kabul' });
  assert.match(g.ajanKapisi.engel[0], /icerik-denetci: üretilmiş içerik/);
  // harness kurulu değilse (ajanKapisi null) de engel
  assert.throws(() => uretilmisKapisi({ ...g0, ajanKapisi: null }, p({ klasor: mkdtempSync(join(tmpdir(), 'uret-')) })), /eşleşen ONAY yok/);
});

// ---- v0.30.2 (Fable doğrulaması 2 Aralık): harness icerik_ozet biçimi ↔ uretilmisDenetle ----
// ORTAK test: harness onay-kaydi icerikOzeti'nin gerçek çıktısı oyun-ortak kapısına verilir. Harness deposu yoksa (açık depo
// CI'ı) aynı girdiden harness'in ürettiği sabit örnek kullanılır; harness varsa örneğin hâlâ harness çıktısına eşit olduğu da denetlenir.
const HARNESS_ONAY = join(import.meta.dirname, '../../harness/cekirdek/hooks/onay-kaydi.mjs');
const ORNEK_ICERIK = '{"a":1}';
const ORNEK_OZET = { 'data/build/gun-001.json': '015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862' }; // harness v0.10.x çıktısı
test('v0.30.2 harness icerik_ozet nesnesi ({yol: sha}) kapıda eşleşir; kayıt oyun=klasör adı, kapı oyun kimliği', async () => {
  const kok = join(mkdtempSync(join(tmpdir(), 'ortak-')), 'koku-izi');
  mkdirSync(join(kok, 'data/build'), { recursive: true }); mkdirSync(join(kok, '.harness'));
  spawnSync('git', ['-C', kok, 'init', '-q']);
  writeFileSync(join(kok, 'data/build/gun-001.json'), ORNEK_ICERIK);
  let yazilan = ORNEK_OZET;
  if (existsSync(HARNESS_ONAY)) {
    const { icerikOzeti } = await import(pathToFileURL(HARNESS_ONAY).href);
    yazilan = icerikOzeti(kok, 'data/build/gun-001.json dosyasını denetle');
    assert.deepEqual(yazilan, ORNEK_OZET, 'sabit örnek harness çıktısıyla aynı kalmalı');
  }
  const ham = readFileSync(join(kok, 'data/build/gun-001.json'));
  const duzSha = createHash('sha256').update(ham).digest('hex');
  const ozetler = [ozet([['data/build/gun-001.json', ham]]).sha256, duzSha];
  const yaz = (k) => writeFileSync(join(kok, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: new Date().toISOString(), ajan: 'icerik-denetci', kip: 'is', head: 'x', ...k }) + '\n');
  // korunan listede koku → koku-izi; kayıt klasör adını yazar
  yaz({ karar: 'ONAY', oyun: 'koku-izi', icerik_ozet: yazilan });
  assert.equal(uretilmisDenetle({ klasor: kok, oyun: 'koku', ozetler }), null);
  assert.equal(uretilmisDenetle({ klasor: kok, oyun: 'koku-izi', ozetler }), null);
  // kimlik listede başka klasörü gösteriyorsa ve klasör adı da farklıysa eşleşmez
  yaz({ karar: 'ONAY', oyun: 'halka-kelime', icerik_ozet: yazilan });
  assert.match(uretilmisDenetle({ klasor: kok, oyun: 'koku', ozetler }), /eşleşen ONAY yok/);
  // eski düz dize biçimi de kabul
  yaz({ karar: 'ONAY', oyun: 'koku-izi', icerik_ozet: duzSha });
  assert.equal(uretilmisDenetle({ klasor: kok, oyun: 'koku', ozetler }), null);
  // başka içerik: eşleşmez
  yaz({ karar: 'ONAY', oyun: 'koku-izi', icerik_ozet: { 'data/build/gun-001.json': 'f'.repeat(64) } });
  assert.match(uretilmisDenetle({ klasor: kok, oyun: 'koku', ozetler }), /eşleşen ONAY yok/);
  // çok dosya (korumali-yukle): her üretilmiş dosyanın sha'sı kayıtta olmalı
  yaz({ karar: 'ONAY', oyun: 'koku-izi', icerik_ozet: { 'a.json': 'a1', 'b.json': 'b1' } });
  assert.equal(uretilmisDenetle({ klasor: kok, oyun: 'koku', ozetler: ['paket'], dosyaOzetleri: ['a1', 'b1'] }), null);
  assert.match(uretilmisDenetle({ klasor: kok, oyun: 'koku', ozetler: ['paket'], dosyaOzetleri: ['a1', 'c1'] }), /eşleşen ONAY yok/);
  assert.deepEqual(icerikOzetDegerleri(null), []); assert.deepEqual(icerikOzetDegerleri(['x']), []);
});

test('kurucu onayı türleri: yikici-goc yalnız goc-gonder türleriyle', async () => {
  const { kurucuOnayiOku, GOC_TURLERI } = await import('./onay-bagi.mjs');
  const a = ['--kurucu-onayi', 'tablo bilerek', '--tur', 'yikici-goc'];
  assert.throws(() => kurucuOnayiOku(a), /--tur gerekli/);
  assert.deepEqual(kurucuOnayiOku(a, GOC_TURLERI), { gerekce: 'tablo bilerek', tur: 'yikici-goc' });
});

test('v0.30.4 içerik yüklemesi kurucu onayı yayinla ile aynı: tek işlem kimliği olayda ve günlükte, kopya karar durur, aynı kodda RED yalnız yanlis-red', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'icerik-')), gunluk = join(d, '..', `${Date.now()}-g6.jsonl`);
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.md'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const head = git('rev-parse', 'HEAD').stdout.trim(), agac = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  const liste = join(d, '..', `${Date.now()}-liste6.json`);
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['icerik-denetci'] }));
  // aynı ağaçta RED → ONAY: risk-kabul geçmez, yanlis-red geçer
  writeFileSync(join(d, '.harness/onaylar.jsonl'), [['RED', '01'], ['ONAY', '02']].map(([karar, s]) =>
    JSON.stringify({ zaman: `2026-12-02T${s}:00:00Z`, ajan: 'icerik-denetci', karar, head, agac, kip: 'is' })).join('\n') + '\n');
  const ik = (arg) => icerikKapisi_({ klasor: d, commit: head, arg, gunlukYolu: gunluk, liste });
  await assert.rejects(ik(['--kurucu-onayi', 'n', '--tur', 'risk-kabul']), /yalnız --tur yanlis-red/);
  const g = await ik(['--kurucu-onayi', 'haksız', '--tur', 'yanlis-red']);
  assert.equal(g.kurucuOnayi.tur, 'yanlis-red');
  const paket = ozet([['a.json', '{}']]);
  const olay = (islem) => olayYaz({ klasor: d, gunlukYolu: gunluk, kanal: 'icerik-yukle:test:rpc/x', onay: g.kurucuOnayi, engel: g.ajanKapisi.engel, commit: head, oyun: 'x', paket, islem });
  olay('is1'); olay('is1'); // yeniden deneme: tek satır
  const s = icerikGunlugu({ klasor: d, commitTam: head, islem: 'is1', oyun: 'x', kanal: 'icerik-yukle', hedef: 'rpc/x', ref: 'test', paket, kapi: g, sonuc: 'yuklendi', gunlukYolu: gunluk });
  const [o, ...fazla] = satirlar(join(d, '.harness/olaylar.jsonl'));
  assert.deepEqual(fazla, []);
  assert.equal(o.islem, s.islem); assert.equal(s.oyun, 'x');
  assert.equal(o.karar_id, kararId({ oyun: 'x', kanal: 'icerik-yukle:test:rpc/x', islem: 'is1', commit: head, tur: 'yanlis-red' }));
  // elle kopyalanmış karar (aynı karar_id, başka işlem) durur
  const { appendFileSync } = await import('node:fs');
  appendFileSync(join(d, '.harness/olaylar.jsonl'), JSON.stringify({ ...o, islem: 'baska' }) + '\n');
  assert.throws(() => olay('is1'), /başka işlemde kullanılmış/);
  // betikler: olayYaz try/catch ile durur, aynı islem günlüğe gider, oyun kimliği (önek değil)
  for (const b of ['icerik-yukle.mjs', 'korumali-yukle.mjs']) {
    const t = readFileSync(new URL(b, import.meta.url), 'utf8');
    for (const re of [/const islem = islemKimligi\(\);/, /try \{ console\.log\(`  olay: \$\{olayYaz\(\{.*oyun: oyunKimligi\(\w+\), paket, islem \}\)/,
      /icerikGunlugu\(\{.*islem, oyun: oyunKimligi/]) assert.match(t, re, b);
  }
});
