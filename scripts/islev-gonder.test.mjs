import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { harnessYok } from './kardes.mjs';
import { calistir, islevDosyalari, islevKapisi, testeGitti } from './islev-gonder.mjs';

// Geçici oyun-ortak benzeri depo: işlev, _shared, sunucu/ ve config.toml. Ağ ve gerçek supabase yok (sb sahte).
function depo() {
  const d = mkdtempSync(join(tmpdir(), 'islev-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'supabase/functions/kanca'), { recursive: true });
  mkdirSync(join(d, 'supabase/functions/_shared'), { recursive: true });
  mkdirSync(join(d, 'sunucu'), { recursive: true });
  writeFileSync(join(d, 'supabase/config.toml'), '[functions.kanca]\nverify_jwt = false\n');
  writeFileSync(join(d, 'supabase/functions/kanca/index.ts'), 'import { a } from "../_shared/a.ts";\nimport { m } from "../../../sunucu/mod.ts";\n');
  writeFileSync(join(d, 'supabase/functions/_shared/a.ts'), 'export const a = 1;\n');
  writeFileSync(join(d, 'sunucu/mod.ts'), 'export const m = 1;\n');
  git('add', '.'); git('commit', '-qm', '1');
  const liste = join(d, 'liste.json');
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const cagri = [];
  // Gönderim kopyası sb çağrısı anında okunur (çağrıdan sonra silinir).
  const sb = (...a) => {
    const w = a.indexOf('--workdir');
    cagri.push(a);
    if (w >= 0) cagri.kopya = { dizin: a[w + 1], index: readFileSync(join(a[w + 1], 'supabase/functions/kanca/index.ts'), 'utf8'), mod: readFileSync(join(a[w + 1], 'sunucu/mod.ts'), 'utf8'), toml: existsSync(join(a[w + 1], 'supabase/config.toml')), sablon: existsSync(join(a[w + 1], 'supabase/templates/k.html')) };
    return { status: 0 };
  };
  const gunluk = join(d, 'gunluk.jsonl');
  const ops = { kok: d, sb, gunluk, liste, kilit: () => ({ birak() {} }) };
  return { d, git, liste, cagri, gunluk, ops };
}
const KURULUM = ['--kurucu-onayi', 'deneme', '--tur', 'kurulum-eksik'];

test('içerik: işlev klasörü + _shared + içe aktarılan depo içi dosya (geçişli)', () => {
  const { d } = depo();
  assert.deepEqual(islevDosyalari(d, 'kanca'), ['sunucu/mod.ts', 'supabase/functions/_shared/a.ts', 'supabase/functions/kanca/index.ts']);
});

test('OO-10 K-4: gizli değer yolları (.ENV, alt klasör, .env klasörü, _shared/.env, *.pem) ve sert bağ → Error', () => {
  for (const [yol, dosya] of [['kanca', '.ENV'], ['kanca/alt', '.env'], ['kanca/.env', 'x.ts'], ['_shared', '.env'], ['kanca', 'k.pem'], ['kanca', '.dev.vars']]) {
    const { d } = depo();
    mkdirSync(join(d, 'supabase/functions', yol), { recursive: true });
    writeFileSync(join(d, 'supabase/functions', yol, dosya), 'X=1\n');
    assert.throws(() => islevDosyalari(d, 'kanca'), /gizli değer/, `${yol}/${dosya}`);
  }
  const { d } = depo();
  linkSync(join(d, 'sunucu/mod.ts'), join(d, 'supabase/functions/kanca/bag.ts'));
  assert.throws(() => islevDosyalari(d, 'kanca'), /sert bağ/);
  // içe aktarılan gizli yol ve sert bağ da açık iletiyle durur (sessizce atlanmaz)
  const { d: d2 } = depo();
  writeFileSync(join(d2, 'sunucu/k.pem'), 'X\n');
  writeFileSync(join(d2, 'supabase/functions/kanca/index.ts'), 'import k from "../../../sunucu/k.pem";\n');
  assert.throws(() => islevDosyalari(d2, 'kanca'), /içe aktarılan dosya gizli değer yolu/);
  const { d: d3 } = depo();
  linkSync(join(d3, 'sunucu/mod.ts'), join(d3, 'sunucu/bag.ts'));
  writeFileSync(join(d3, 'supabase/functions/kanca/index.ts'), 'import { m } from "../../../sunucu/bag.ts";\n');
  assert.throws(() => islevDosyalari(d3, 'kanca'), /içe aktarılan dosya sert bağ/);
});

test('OO-10: işlev klasöründe .env benzeri dosya → dur, gönderim yok', async () => {
  const { d, cagri, ops } = depo();
  writeFileSync(join(d, 'supabase/functions/kanca/.env.local'), 'GIZLI=1\n');
  assert.throws(() => islevDosyalari(d, 'kanca'), /gizli değer.*kanca\/\.env\.local/);
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 1);
  assert.ok(!cagri.some((a) => a.includes('deploy')));
});

test('depo dışına kaçan içe aktarım ve olmayan işlev → dur, gönderim yok', async () => {
  const { d, cagri, ops } = depo();
  assert.equal(await calistir(['test', 'yok', ...KURULUM], ops), 1);
  writeFileSync(join(d, 'supabase/functions/kanca/index.ts'), 'import { x } from "../../../../disari.ts";\n');
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 1);
  writeFileSync(join(d, 'supabase/functions/kanca/index.ts'), 'import { x } from "../.env";\n');
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 1);
  assert.deepEqual(cagri, []);
});

test('kapı fail-closed: engelleyici.json yok → yalnız kurulum-eksik geçer; --kuru gönderim yapmaz', async () => {
  const { cagri, ops } = depo();
  assert.equal(await calistir(['test', 'kanca', '--kuru'], ops), 1);
  assert.equal(await calistir(['test', 'kanca', '--kuru', '--kurucu-onayi', 'x', '--tur', 'risk-kabul'], ops), 1);
  assert.equal(await calistir(['test', 'kanca', '--kuru', ...KURULUM], ops), 0);
  assert.deepEqual(cagri, []);
});

test('canlı: aynı özetle test satırı yoksa dur; teste gönderilince canlı geçer', async () => {
  const { d, cagri, gunluk, ops } = depo();
  assert.equal(await calistir(['canli', 'kanca', '--kuru', ...KURULUM], ops), 1);
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 0);
  assert.equal(cagri.length, 1);
  const [args] = cagri, w = args.indexOf('--workdir');
  assert.deepEqual([...args.slice(0, w), ...args.slice(w + 2)], ['functions', 'deploy', 'kanca', '--project-ref', 'vbygbyurswjjmiqrhvmo', '--use-api', '--yes']);
  const satirlar = readFileSync(gunluk, 'utf8').trim().split('\n').map((s) => JSON.parse(s));
  const s = satirlar.find((x) => x.tur === 'islev');
  assert.equal(s.sonuc, 'gonderildi'); assert.equal(s.ayar.verify_jwt, false); assert.equal(s.kurucuOnayiTur, 'kurulum-eksik');
  assert.ok(satirlar.some((x) => x.sonuc === 'olay' && x.kanal === 'islev-gonder:test')); // .harness yok: olay günlüğe
  assert.ok(testeGitti(satirlar, 'kanca', s.ozet.sha256));
  assert.equal(await calistir(['canli', 'kanca', '--kuru', ...KURULUM], ops), 0);
  // İçe aktarılan depo içi dosya değişince özet değişir: canlı yeniden test ister.
  writeFileSync(join(d, 'sunucu/mod.ts'), 'export const m = 2;\n');
  assert.equal(await calistir(['canli', 'kanca', '--kuru', ...KURULUM], ops), 1);
  assert.equal(cagri.length, 1);
});

test('kapı: ONAY yok → engel; ONAY sonrası işlev, içe aktarılan dosya ya da config bölümü değişirse engel', { skip: harnessYok }, async () => {
  const { d, git, liste } = depo();
  const { parse } = await import('smol-toml');
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: [] }));
  const yollar = ['supabase/functions/kanca', 'supabase/functions/_shared', 'sunucu/mod.ts'];
  const gk = () => islevKapisi(d, ['kanca'], { liste, parse, yollar });
  assert.deepEqual((await gk()).engel, ['guvenlik-denetcisi: kayıt yok']); // proje listesi boş olsa da güvenlik engelleyici
  const agac = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-12-08T03:00:00Z', ajan: 'guvenlik-denetcisi', head: 'x', agac, kip: 'is', karar: 'ONAY' }) + '\n');
  assert.deepEqual((await gk()).engel, []);
  const degistir = async (yol, metin) => {
    const eski = readFileSync(join(d, yol), 'utf8');
    writeFileSync(join(d, yol), metin);
    assert.match((await gk()).engel[0] ?? '', /ONAY sonrasında/, yol);
    writeFileSync(join(d, yol), eski);
  };
  await degistir('supabase/functions/kanca/index.ts', '// değişti\n');
  await degistir('sunucu/mod.ts', 'export const m = 3;\n');
  await degistir('supabase/config.toml', '[functions.kanca]\nverify_jwt = true\n');
  // config.toml'da başka bölüm değişirse ONAY bozulmaz.
  writeFileSync(join(d, 'supabase/config.toml'), '[functions.kanca]\nverify_jwt = false\n[auth]\nenabled = true\n');
  assert.deepEqual((await gk()).engel, []);
});

test('canlı: commit edilmemiş içerik teste gider, canlıya gitmez', async () => {
  const { d, cagri, ops } = depo();
  writeFileSync(join(d, 'sunucu/mod.ts'), 'export const m = 9;\n');
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 0);
  assert.equal(await calistir(['canli', 'kanca', ...KURULUM], ops), 1);
  assert.equal(cagri.length, 1); // yalnız test gönderimi
});

test('çok işlev: ikincisi hata verirse çıkış 1, günlükte ilk gönderildi ikincisi hata', async () => {
  const { d, git, gunluk, ops } = depo();
  mkdirSync(join(d, 'supabase/functions/ikinci'));
  writeFileSync(join(d, 'supabase/functions/ikinci/index.ts'), 'export {};\n');
  writeFileSync(join(d, 'supabase/config.toml'), '[functions.kanca]\nverify_jwt = false\n[functions.ikinci]\nverify_jwt = true\n');
  git('add', '.'); git('commit', '-qm', '2');
  let n = 0;
  const sb = () => ({ status: ++n === 2 ? 1 : 0 });
  assert.equal(await calistir(['test', 'kanca', 'ikinci', ...KURULUM], { ...ops, sb }), 1);
  const s = readFileSync(gunluk, 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((x) => x.tur === 'islev');
  assert.deepEqual(s.map((x) => [x.islev, x.sonuc]), [['kanca', 'gonderildi'], ['ikinci', 'hata']]);
});


test('OO-1: deploy gönderim kopyasından (--workdir); kopya içeriği + config.toml taşır, sonra silinir', async () => {
  const { d, cagri, ops } = depo();
  mkdirSync(join(d, 'supabase/templates')); writeFileSync(join(d, 'supabase/templates/k.html'), '<p>kod</p>'); // config content_path
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 0);
  const k = cagri.kopya;
  assert.ok(k && k.dizin !== d && k.toml && k.sablon);
  assert.equal(k.mod, 'export const m = 1;\n');
  assert.match(k.index, /_shared\/a\.ts/);
  assert.equal(existsSync(k.dizin), false);
});

test("OO-1: canlıda git'te izlenmeyen (gitignore'lu) içerik dosyası → dur, gönderim yok", async () => {
  const { d, git, cagri, ops } = depo();
  writeFileSync(join(d, '.gitignore'), 'supabase/functions/kanca/gizli.ts\n');
  git('add', '.gitignore'); git('commit', '-qm', 'ig');
  writeFileSync(join(d, 'supabase/functions/kanca/gizli.ts'), 'export const g = 1;\n');
  assert.equal(await calistir(['test', 'kanca', ...KURULUM], ops), 0); // teste gider
  assert.equal(await calistir(['canli', 'kanca', ...KURULUM], ops), 1);
  assert.equal(cagri.length, 1);
});
