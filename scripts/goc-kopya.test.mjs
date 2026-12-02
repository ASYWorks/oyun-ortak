// Kopyadan gönderim ve prova kipi (2 Aralık): scripts/goc-gonder.mjs.
import { test } from 'node:test';
import { harnessYok } from './kardes.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { degisenGocler, gocKapisi, gocYarim, gonder, gonderimKopyasi, kopyaOzeti, provaDosyalari } from './goc-gonder.mjs';

test('gönderim kopyası: supabase yapısı, .temp/functions alınmaz, özet baytlardan; kopya özeti ve sil', () => {
  const d = mkdtempSync(join(tmpdir(), 'kopya-'));
  for (const k of ['migrations', '.temp', 'functions/f', 'templates']) mkdirSync(join(d, 'supabase', k), { recursive: true });
  writeFileSync(join(d, 'supabase/config.toml'), 'project_id = "x"');
  writeFileSync(join(d, 'supabase/templates/a.html'), '<p>');
  writeFileSync(join(d, 'supabase/.temp/pooler-url'), 'GIZLI');
  writeFileSync(join(d, 'supabase/functions/f/index.ts'), 'x');
  writeFileSync(join(d, 'supabase/migrations/8800_a.sql'), 'select 1;');
  writeFileSync(join(d, 'supabase/migrations/notlar.txt'), 'x');
  const pd = join(d, 'prova'); mkdirSync(pd); writeFileSync(join(pd, '9900_p.sql'), 'drop table t;');
  const k = gonderimKopyasi(d, [join(pd, '9900_p.sql')]);
  const sb = join(k.dizin, 'supabase');
  assert.equal(existsSync(join(sb, '.temp')), false);
  assert.equal(existsSync(join(sb, 'functions')), false);
  assert.equal(existsSync(join(sb, 'migrations/notlar.txt')), false);
  assert.equal(readFileSync(join(sb, 'config.toml'), 'utf8'), 'project_id = "x"');
  assert.equal(existsSync(join(sb, 'templates/a.html')), true);
  assert.deepEqual(Object.keys(k.ozet).sort(), ['8800_a.sql', '9900_p.sql']);
  assert.equal(k.ozet['9900_p.sql'], createHash('sha256').update('drop table t;').digest('hex'));
  assert.equal(k.icerik['9900_p.sql'], 'drop table t;');
  assert.deepEqual(kopyaOzeti(k.dizin), k.ozet);
  writeFileSync(join(sb, 'migrations/8800_a.sql'), 'select 2;'); // kopya kurcalanırsa özet farklı
  assert.notDeepEqual(kopyaOzeti(k.dizin), k.ozet);
  k.sil(); assert.equal(existsSync(k.dizin), false);
  writeFileSync(join(pd, '8800_a.sql'), 'x');
  assert.throws(() => gonderimKopyasi(d, [join(pd, '8800_a.sql')]), /aynı adlı göç/);
});

test('prova dosyaları: depo içinde, migrations dışında, göç adı, yok sayılmayan, depodaki adla çakışmayan', () => {
  const d = mkdtempSync(join(tmpdir(), 'prova-'));
  spawnSync('git', ['-C', d, 'init', '-q']);
  mkdirSync(join(d, 'supabase/migrations'), { recursive: true }); mkdirSync(join(d, 'prova')); mkdirSync(join(d, 'yok'));
  writeFileSync(join(d, '.gitignore'), 'yok/\n');
  writeFileSync(join(d, 'supabase/migrations/8800_a.sql'), 'select 1;');
  for (const f of ['prova/9900_p.sql', 'prova/p.sql', 'prova/8800_a.sql', 'yok/9900_y.sql', 'supabase/migrations/9900_m.sql']) writeFileSync(join(d, f), 'select 1;');
  const dis = join(mkdtempSync(join(tmpdir(), 'dis-')), '9900_d.sql'); writeFileSync(dis, 'x');
  assert.deepEqual(provaDosyalari(d, [join(d, 'prova/9900_p.sql')]).goreli, ['prova/9900_p.sql']);
  assert.throws(() => provaDosyalari(d, []), /en az bir/);
  assert.throws(() => provaDosyalari(d, [dis]), /depo içinde/);
  assert.throws(() => provaDosyalari(d, [join(d, 'prova/yok.sql')]), /prova dosyası yok/);
  assert.throws(() => provaDosyalari(d, [join(d, 'supabase/migrations/9900_m.sql')]), /migrations dışında/);
  assert.throws(() => provaDosyalari(d, [join(d, 'prova/p.sql')]), /göç adı/);
  assert.throws(() => provaDosyalari(d, [join(d, 'prova/8800_a.sql')]), /depodaki göçle aynı/);
  assert.throws(() => provaDosyalari(d, [join(d, 'yok/9900_y.sql')]), /yok sayılıyor/);
  // Depo içinde görünüp dışarıyı gösteren bağlantı (junction; Windows'ta yönetici gerektirmez) reddedilir.
  const disDizin = mkdtempSync(join(tmpdir(), 'disd-')); writeFileSync(join(disDizin, '9901_d.sql'), 'drop table t;');
  symlinkSync(disDizin, join(d, 'bag'), 'junction');
  assert.throws(() => provaDosyalari(d, [join(d, 'bag/9901_d.sql')]), /sembolik bağlantı/);
});

test('gönder (sahte çalıştırıcı): kopyadan --workdir ile push; prova yalnız test, sonra migration repair reverted', () => {
  const cagri = [];
  const sb = (...a) => { cagri.push(a); return { status: 0 }; };
  assert.deepEqual(gonder({ hedef: 'canli', ref: 'C', dizin: 'K', dosyalar: ['8800_a.sql'], sb }), { status: 0, onarim: null });
  assert.deepEqual(cagri, [['db', 'push', '--remote=C', '--workdir', 'K', '--yes']]);
  cagri.length = 0;
  assert.throws(() => gonder({ hedef: 'canli', ref: 'C', dizin: 'K', dosyalar: ['9900_p.sql'], prova: true, sb }), /canlıda reddedilir/);
  assert.equal(cagri.length, 0);
  assert.deepEqual(gonder({ hedef: 'test', ref: 'T', dizin: 'K', dosyalar: ['9900_p.sql', '20261202120000_q.sql'], prova: true, sb }), { status: 0, onarim: 0 });
  assert.deepEqual(cagri, [['db', 'push', '--remote=T', '--workdir', 'K', '--yes'],
    ['migration', 'repair', '--status', 'reverted', '9900', '20261202120000', '--remote=T', '--workdir', 'K', '--yes']]);
  // Push başarısızsa da (kısmen uygulanmış olabilir) geçmişten düşülür.
  cagri.length = 0;
  const r = gonder({ hedef: 'test', ref: 'T', dizin: 'K', dosyalar: ['9900_p.sql'], prova: true, sb: (...a) => { cagri.push(a); return { status: a[0] === 'db' ? 1 : 0 }; } });
  assert.deepEqual(r, { status: 1, onarim: 0 }); assert.equal(cagri.length, 2);
});

test('prova kapısı: içerik kopyadan, ONAY ağacı prova dosyasını kapsar; prova satırları değişmezlik ve yarım işleme girmez', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'goc-prova-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'supabase/migrations'), { recursive: true }); mkdirSync(join(d, '.harness')); mkdirSync(join(d, 'prova'));
  writeFileSync(join(d, 'supabase/migrations/8800_a.sql'), 'select 1;');
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['guvenlik-denetcisi'] }));
  git('add', '.'); git('commit', '-qm', '1');
  writeFileSync(join(d, 'prova/9900_p.sql'), 'select 1;'); // depoya girmemiş
  const l = join(d, 'liste.json'); writeFileSync(l, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  // harness agacOzeti ile aynı: HEAD + çalışma ağacı (izlenmeyenler dahil, .harness hariç).
  const agacAl = () => {
    const idx = join(mkdtempSync(join(tmpdir(), 'idx-')), 'i');
    const g = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8', env: { ...process.env, GIT_INDEX_FILE: idx } });
    g('read-tree', 'HEAD'); g('add', '-A', '--', '.', ':!.harness'); return g('write-tree').stdout.trim();
  };
  writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-12-02T03:00:00Z', ajan: 'guvenlik-denetcisi', head: 'x', agac: agacAl(), kip: 'is', karar: 'ONAY' }) + '\n');
  // Kopyadaki bayt (gönderilecek olan) ayrı dosyada: ONAY ağacındaki blob bununla eşleşmeli.
  const kopyaDosya = join(mkdtempSync(join(tmpdir(), 'kp-')), '9900_p.sql');
  const gk = (bayt, icerik = bayt) => { writeFileSync(kopyaDosya, bayt);
    return gocKapisi(d, ['9900_p.sql'], { liste: l, icerik: { '9900_p.sql': icerik }, prova: [{ goreli: 'prova/9900_p.sql', dosya: kopyaDosya }] }); };
  assert.deepEqual((await gk('select 1;')).engel, []);
  assert.deepEqual((await gk('select 1;', 'select score;')).gerekenler, ['guvenlik-denetcisi', 'puan-hakemi']); // içerik kopyadan
  // Çalışma ağacı ONAY'dakiyle aynı ama gönderilecek bayt farklı: blob eşleşmez, ONAY geçersiz (güvenlik incelemesi 2 Aralık).
  assert.match((await gk('drop table t;')).engel[0], /ONAY sonrasında/);
  writeFileSync(join(d, 'prova/9900_p.sql'), 'drop table t;'); // ONAY'dan sonra prova değişti
  assert.match((await gk('drop table t;')).engel[0], /ONAY sonrasında/);
  assert.deepEqual(degisenGocler([{ tur: 'goc', prova: true, dosyaOzet: { '9900_p.sql': 'eski' } }], { '9900_p.sql': 'yeni' }), []);
  assert.equal(gocYarim([{ tur: 'goc-ilerleme', prova: true, islem: 'i', hedef: 'test', klasor: d, dosyalar: [] }], d, 'test'), null);
});
