// 1.0'a alınan küçük kapı işleri (2 Aralık): K-7 tanım özeti LF, tanım ↔ kayıt modeli, acil yol geri dönüş uyarısı, --geri.
import { test } from 'node:test';
import { harnessYok } from './kardes.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';
import { beyazOrtam, icerikDogrula, icerikDogrulaKapisi, icerikDogrulaKarar, icerikGunlugu } from './onay-bagi.mjs';
import { AYNI_KOD_RED, acilYolUyarisi, belgeMi, denetle, harnessModulu, geriKaynak, geriTurSorunu, islevAyari, islevKodSorunlari, kapi, geriPaketDenetle, korumaDurumu, kurucuTurSorunu, modelUyumlu, tanimModelBul, tanimShaBul } from './ajan-kapisi.mjs';

test('K-7: tanım özeti satır sonundan bağımsız (CRLF = LF); tanımdaki model okunur', () => {
  const a = mkdtempSync(join(tmpdir(), 'tanim-')), b = mkdtempSync(join(tmpdir(), 'tanim-'));
  for (const k of [a, b]) mkdirSync(join(k, 'cekirdek/agents'), { recursive: true });
  const metin = '---\nname: x\nmodel: claude-opus-5-5\n---\ngövde\n';
  writeFileSync(join(a, 'cekirdek/agents/x.md'), metin);
  writeFileSync(join(b, 'cekirdek/agents/x.md'), metin.replace(/\n/g, '\r\n'));
  assert.equal(tanimShaBul('x', a), tanimShaBul('x', b));
  assert.equal(tanimModelBul('x', b), 'claude-opus-5-5');
  assert.equal(tanimShaBul('yok', a), null); assert.equal(tanimModelBul('yok', a), null);
});

test('ONAY modeli tanımdakinden farklıysa zorunlu oyunda uyarı (engel değil); geçiş oyununda sessiz', () => {
  assert.equal(modelUyumlu('claude-opus-5-5[1m]', 'claude-opus-5-5'), true);
  assert.equal(modelUyumlu('claude-opus-5-5', 'opus'), true);
  assert.equal(modelUyumlu('claude-sonnet-5-5', 'claude-opus-5-5'), false);
  assert.equal(modelUyumlu('x', 'inherit'), true); assert.equal(modelUyumlu('x', null), true);
  const kayit = { zaman: '2026-12-02T01:00:00Z', ajan: 'a', karar: 'ONAY', head: 'h', harness: '1', oyun: 'o', tanim_sha: 's', baslangic: 'b', model: 'claude-sonnet-5-5' };
  const d = (zorunlu, model = 'claude-opus-5-5') => denetle({ gerekenler: ['a'], engelleyici: ['a'], kayitlar: [kayit], ataMi: () => true, oyun: 'o',
    tanimSha: () => 's', zorunlu, tanimModel: () => model });
  assert.deepEqual(d(true).engel, []);
  assert.match(d(true).uyari.join(), /claude-sonnet-5-5 modeliyle alındı; tanımdaki model claude-opus-5-5/);
  assert.deepEqual(d(false).uyari, []);
  assert.deepEqual(d(true, 'claude-sonnet-5-5').uyari, []);
});

test('acil yol: zorunlu→gecis-bekliyor sonrası yayın geçtiyse uyarı; zorunlu\'ya dönülünce ya da yayın yoksa sessiz', () => {
  const d = mkdtempSync(join(tmpdir(), 'acil-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  const liste = join(d, 'korunan-oyunlar.json');
  mkdirSync(join(d, 'x'));
  const yaz = (k, msj) => {
    writeFileSync(liste, `{\n  "oyunlar": [\n    { "oyun": "x", "klasor": "${d.replaceAll('\\', '/')}/x", "koruma": "${k}" },\n    { "oyun": "y", "klasor": "y", "koruma": "zorunlu" }\n  ]\n}\n`);
    git('add', '.'); git('commit', '-qm', msj);
  };
  yaz('zorunlu', '1'); yaz('gecis-bekliyor', 'acil');
  const tarih = git('log', '-1', '--format=%cI').stdout.trim();
  const gunluk = join(d, 'g.jsonl');
  const sonra = new Date(Date.parse(tarih) + 60000).toISOString(), once = new Date(Date.parse(tarih) - 60000).toISOString();
  writeFileSync(gunluk, JSON.stringify({ zaman: once, oyun: 'x', sonuc: 'yayinda' }) + '\n');
  assert.deepEqual(acilYolUyarisi({ liste, oyun: 'x', gunlukYolu: gunluk }), []); // yayın acil yoldan önce
  writeFileSync(gunluk, JSON.stringify({ zaman: sonra, oyun: 'x', sonuc: 'yayinda', kuru: true }) + '\n');
  assert.deepEqual(acilYolUyarisi({ liste, oyun: 'x', gunlukYolu: gunluk }), []); // kuru koşu sayılmaz
  writeFileSync(gunluk, JSON.stringify({ zaman: sonra, oyun: 'x', sonuc: 'yayinda' }) + '\n');
  assert.match(acilYolUyarisi({ liste, oyun: 'x', gunlukYolu: gunluk })[0], /acil yoldan sonra zorunlu'ya dönülmedi: x/);
  assert.deepEqual(acilYolUyarisi({ liste, oyun: 'y', gunlukYolu: gunluk }), []);
  // korumaDurumu (her kapı çağrısı) uyarıyı taşır.
  assert.match(korumaDurumu(join(d, 'x'), liste, { gunluk }).uyari.join(), /zorunlu'ya dönülmedi/);
  assert.deepEqual(korumaDurumu(join(d, 'x'), liste, { gunluk, acilYol: false }).uyari, []);
  yaz('zorunlu', 'geri döndü');
  assert.deepEqual(acilYolUyarisi({ liste, oyun: 'x', gunlukYolu: gunluk }), []);
  // Liste git'te değilse sessiz.
  const l2 = join(mkdtempSync(join(tmpdir(), 'acil2-')), 'l.json'); writeFileSync(l2, '{}');
  assert.deepEqual(acilYolUyarisi({ liste: l2, oyun: 'x', gunlukYolu: gunluk }), []);
});

test('--geri: yalnız ONAY\'larla yayında olmuş aynı commit kabul; paket aynı olmalı', () => {
  const kl = join(tmpdir(), 'oyunx');
  const ak = { gerekenler: ['oyun-qa'], koruma: 'zorunlu', engel: [], kesin: [] };
  const s = (o) => ({ zaman: '2026-12-01T00:00:00Z', klasor: kl, oyun: 'x', commitTam: 'c1', sonuc: 'yayinda', paket: { sha256: 'p1' }, ajanKapisi: ak, ...o });
  const q = { oyun: 'x', klasor: kl, commitTam: 'c1' };
  assert.equal(geriKaynak([s()], q).paket.sha256, 'p1');
  assert.equal(geriKaynak([s(), s({ zaman: '2026-12-02T00:00:00Z', paket: { sha256: 'p2' } })], q).paket.sha256, 'p2'); // son satır
  assert.equal(geriKaynak([s({ commitTam: 'c2' })], q), null);
  assert.equal(geriKaynak([s({ oyun: 'baska' })], q), null);
  assert.equal(geriKaynak([s({ kuru: true })], q), null);
  assert.equal(geriKaynak([s({ tur: 'goc' })], q), null);
  assert.equal(geriKaynak([s({ sonuc: 'durdu' })], q), null);
  assert.equal(geriKaynak([s({ paket: undefined })], q), null);
  assert.equal(geriKaynak([s({ kurucuOnayi: 'neden' })], q), null); // kurucu onayıyla geçmiş: normal kapı
  assert.equal(geriKaynak([s({ ajanKapisi: { ...ak, engel: ['a: RED'] } })], q), null);
  // Olumlu kanıt (güvenlik incelemesi 958f10b): alan yoksa, eksikse ya da geçiş/geri/belge istisnası yayınıysa kabul edilmez.
  assert.equal(geriKaynak([s({ ajanKapisi: undefined })], q), null);
  assert.equal(geriKaynak([s({ ajanKapisi: { ...ak, gerekenler: [] } })], q), null);
  assert.equal(geriKaynak([s({ ajanKapisi: { ...ak, koruma: 'gecis-bekliyor' } })], q), null);
  assert.equal(geriKaynak([s({ ajanKapisi: { ...ak, engel: undefined } })], q), null);
  assert.equal(geriKaynak([s({ ajanKapisi: { ...ak, kesin: undefined } })], q), null);
  assert.equal(geriKaynak([s({ geri_donus: true })], q), null);
  assert.equal(geriKaynak([s({ belge_istisnasi: { gecerli: true } })], q), null);
  assert.equal(geriKaynak([s({ kurucuOnayiTur: 'risk-kabul' })], q), null);
  assert.equal(geriPaketDenetle(s(), 'p1'), null);
  assert.match(geriPaketDenetle(s(), 'p9'), /aynı değil/);
});

test('kapı --geri: yalnız tanım kayması affedilir; taban olmadan eski ONAY sayılır; sonraki RED ve kurulum engeli kalır', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'geri-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.ts'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const c1 = git('rev-parse', 'HEAD').stdout.trim();
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['oyun-qa'] }));
  const liste = join(mkdtempSync(join(tmpdir(), 'gl-')), 'l.json');
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const paketKok = mkdtempSync(join(tmpdir(), 'gp-')); mkdirSync(join(paketKok, 'paketler/oyun'), { recursive: true });
  writeFileSync(join(paketKok, 'paketler/oyun/paket.json'), JSON.stringify({ engelleyici: 'e.json' }));
  writeFileSync(join(paketKok, 'paketler/oyun/e.json'), JSON.stringify({ engelleyici: [] }));
  const onay = { zaman: '2026-12-01T03:00:00Z', ajan: 'oyun-qa', karar: 'ONAY', head: c1, kip: 'is', oyun: basename(d), harness: '1.0.0', tanim_sha: 'eskitanim000' };
  const kayitYaz = (...k) => writeFileSync(join(d, '.harness/onaylar.jsonl'), k.map((x) => JSON.stringify(x) + '\n').join(''));
  kayitYaz(onay);
  // Son yayın ONAY'dan sonra (taban): normal kapıda eski ONAY sayılmaz ya da tanım eskimiş.
  const gunluk = join(d, 'g.jsonl');
  writeFileSync(gunluk, JSON.stringify({ zaman: '2026-12-01T04:00:00Z', klasor: d, commitTam: c1, sonuc: 'yayinda' }) + '\n');
  const ops = { liste, paketKok, gunluk };
  const normal = await kapi(d, c1, gunluk, ops);
  assert.ok(normal.engel.some((e) => /^oyun-qa: /.test(e)), JSON.stringify(normal.engel));
  const geri = { zaman: '2026-12-01T04:00:00Z', paket: { sha256: 'p' } };
  assert.deepEqual((await kapi(d, c1, gunluk, { ...ops, geri })).engel, []);
  // Geri yayından sonra aynı kodda kaydedilen RED affedilmez.
  kayitYaz(onay, { ...onay, zaman: '2026-12-02T01:00:00Z', karar: 'RED' });
  assert.match((await kapi(d, c1, gunluk, { ...ops, geri })).engel.join(), /oyun-qa: son karar RED/);
  // Liste engeli (klasör listede yok) affedilmez.
  kayitYaz(onay);
  writeFileSync(liste, JSON.stringify({ oyunlar: [] }));
  assert.match((await kapi(d, c1, gunluk, { ...ops, geri })).engel.join(), /korunan oyun listesinde yok/);
});

test('--geri engel kalırsa yalnız risk-kabul geçer; aynı kodda RED --geri ile geçilmez; engel yoksa sorun yok', () => {
  assert.equal(geriTurSorunu([], undefined), null);
  assert.match(geriTurSorunu(['oyun-qa: kayıt yok'], undefined), /yalnız --kurucu-onayi .* --tur risk-kabul/);
  assert.match(geriTurSorunu(['oyun-qa: kayıt yok'], 'yanlis-red'), /risk-kabul ile geçilir \(verilen: yanlis-red\)/);
  assert.equal(geriTurSorunu(['oyun-qa: kayıt yok'], 'risk-kabul'), null);
  assert.match(geriTurSorunu([`oyun-qa: ${AYNI_KOD_RED} (abc)`], 'risk-kabul'), /yalnız --tur yanlis-red/);
});

test('kural_sha: ONAY\'dan sonra ortak kurallar değiştiyse uyarı (engel değil); alan ya da hesap yoksa sessiz', () => {
  const k = (ek = {}) => ({ zaman: '2026-12-02T01:00:00Z', ajan: 'a', karar: 'ONAY', head: 'h', harness: '1', oyun: 'o', tanim_sha: 's', baslangic: 'b', ...ek });
  const d = (kayit, kuralSha) => denetle({ gerekenler: ['a'], engelleyici: ['a'], kayitlar: [kayit], ataMi: () => true, oyun: 'o', tanimSha: () => 's', kuralSha });
  const f = d(k({ kural_sha: 'aaa' }), 'bbb');
  assert.deepEqual(f.engel, []);
  assert.match(f.uyari.join(), /ortak kurallar ONAY'dan sonra değişti: a \(aaa → bbb\)/);
  assert.match(d(k({ kural_sha: 'aaa' }), null).uyari.join(), /değişti: a \(aaa → yok\)/);
  assert.deepEqual(d(k({ kural_sha: 'aaa' }), 'aaa').uyari, []);
  assert.deepEqual(d(k(), 'bbb').uyari, [], 'kayıtta alan yok');
  assert.deepEqual(d(k({ kural_sha: 'aaa' }), undefined).uyari, [], 'eski harness: hesap yok');
});

test('belgeMi tek kaynak: harness hangi-ajan belgeMi ve kuralSha dışa aktarır, kapının yedek kopyasıyla aynı', { skip: harnessYok }, async () => {
  const { mod } = await harnessModulu({ kok: 'x', kaynak: null }, 'hangi', false);
  assert.equal(typeof mod.belgeMi, 'function');
  assert.equal(typeof mod.kuralSha, 'function');
  assert.match(String(mod.kuralSha()), /^([0-9a-f]{12}|null)$/);
  for (const f of ['README.md', 'docs/a.md', 'docs/b/c.txt', 'docs/x.html', 'src/x.md', 'public/gizlilik.md', 'app/README.md', 'a/b.md', 'dist/NOT.md'])
    assert.equal(mod.belgeMi(f, ['dist']), belgeMi(f, ['dist']), f);
  const src = readFileSync(new URL('./ajan-kapisi.mjs', import.meta.url), 'utf8');
  assert.match(src, /typeof hm\.mod\.belgeMi === 'function' \? hm\.mod\.belgeMi : belgeMi/);
});

// Sahte harness kökü: paketler/oyun/bin/icerik-dogrula.mjs verilen gövdeyle.
const sahteHarness = (govde) => {
  const k = mkdtempSync(join(tmpdir(), 'sahte-harness-'));
  mkdirSync(join(k, 'paketler/oyun/bin'), { recursive: true });
  writeFileSync(join(k, 'paketler/oyun/bin/icerik-dogrula.mjs'), govde);
  return k;
};
test('SK-1 içerik doğrulama: [engel] durur, yalnız risk-kabul geçer; tür yoksa ve betik yoksa atlanır; bozuk çıktı engel', () => {
  const oyun = mkdtempSync(join(tmpdir(), 'oyun-'));
  const engelli = sahteHarness(`if (process.argv[2] !== ${JSON.stringify(oyun)} || process.argv[3] !== '--json') process.exit(9);
console.log(JSON.stringify({ tur: 'kelime', bulgular: [{ derece: 'engel', seviye: 's1', mesaj: '"qx": sözlükte yok' }, { derece: 'önemli', seviye: null, mesaj: 'tekrar' }] })); process.exit(1);`);
  const d = icerikDogrula(oyun, engelli);
  assert.equal(d.durum, 'engel');
  assert.deepEqual(d.engel, ['icerik-dogrula [engel] s1: "qx": sözlükte yok']);
  assert.equal(d.uyari.length, 1);
  assert.match(icerikDogrulaKarar(d, null).sorun, /içerik doğrulama: .*sözlükte yok.*--tur risk-kabul/);
  assert.match(icerikDogrulaKarar(d, { tur: 'yanlis-red', gerekce: 'x' }).sorun, /risk-kabul/);
  assert.deepEqual(icerikDogrulaKarar(d, { tur: 'risk-kabul', gerekce: 'x' }), { gecildi: true });
  // icerik-yukle / korumali-yukle geçidi
  const g0 = { commitTam: 'c'.repeat(40), ajanKapisi: { gerekenler: ['icerik-denetci'], engel: [], uyari: [] }, kurucuOnayi: null };
  assert.throws(() => icerikDogrulaKapisi(g0, { klasor: oyun, harnessKok: engelli, arg: [] }), /sözlükte yok/);
  assert.throws(() => icerikDogrulaKapisi(g0, { klasor: oyun, harnessKok: engelli, arg: ['--kurucu-onayi', 'x', '--tur', 'yanlis-red'] }), /risk-kabul/);
  const { g } = icerikDogrulaKapisi(g0, { klasor: oyun, harnessKok: engelli, arg: ['--kurucu-onayi', 'bilerek', '--tur', 'risk-kabul'] });
  assert.equal(g.kurucuOnayi.tur, 'risk-kabul');
  assert.deepEqual(g.ajanKapisi.engel, d.engel);
  const gl = join(oyun, 'g.jsonl');
  const satir = icerikGunlugu({ klasor: oyun, commitTam: g.commitTam, kanal: 'icerik-yukle', hedef: 'rpc/x', ref: 'test', paket: { sha256: 'p' }, kapi: g, sonuc: 'yuklendi', gunlukYolu: gl });
  assert.deepEqual(satir.icerik_dogrula, { durum: 'engel', tur: 'kelime', engel: 1, uyari: 1 });
  // Tür yok: atlanır, günlüğe not.
  const turYok = sahteHarness(`console.error('tür bilinmiyor (.claude/icerik.json ya da yayin.json tur)'); process.exit(2);`);
  const t = icerikDogrulaKapisi(g0, { klasor: oyun, harnessKok: turYok, arg: [] });
  assert.equal(t.sonuc.durum, 'atlandi'); assert.match(t.g.icerikDogrula.not, /^icerik-dogrula: tür yok/);
  // Eski harness (betik yok): atlanır. Temiz: geçer. Bozuk (çıkış 2, başka hata ya da okunamayan çıktı): engel.
  assert.equal(icerikDogrula(oyun, mkdtempSync(join(tmpdir(), 'bos-harness-'))).durum, 'atlandi');
  assert.equal(icerikDogrula(oyun, sahteHarness(`console.log(JSON.stringify({ tur: 'bulmaca', bulgular: [] }));`)).durum, 'temiz');
  assert.match(icerikDogrula(oyun, sahteHarness(`console.error('kelime içeriği okunamadı'); process.exit(2);`)).engel[0], /çalışmadı \(çıkış 2\): kelime içeriği okunamadı/);
  assert.equal(icerikDogrula(oyun, sahteHarness(`console.log('x'); process.exit(1);`)).durum, 'engel');
});

test('güvenlik 2 Aralık: icerik-dogrula beyaz liste ortamla koşar; gizli değerler oyun komutuna geçmez', () => {
  const oyun = mkdtempSync(join(tmpdir(), 'oyun-'));
  // Sahte harness: ortamı bulgu olarak basar (bulmaca komutu ortamı basıyormuş gibi).
  const h = sahteHarness(`console.log(JSON.stringify({ tur: 'bulmaca', bulgular: [{ derece: 'küçük', seviye: null, mesaj: JSON.stringify(process.env) }] }));`);
  const eski = { S: process.env.SERVIS_ROLE_KEY, U: process.env.SUPABASE_URL, N: process.env.NODE_OPTIONS };
  process.env.SERVIS_ROLE_KEY = 'SAHTE-servis-0123456789abcdef'; process.env.SUPABASE_URL = 'https://sahte-proje.supabase.co';
  process.env.NODE_OPTIONS = '--no-warnings';
  try {
    const d = icerikDogrula(oyun, h);
    assert.equal(d.durum, 'temiz');
    const cikti = d.uyari.join('\n');
    assert.ok(!cikti.includes('SAHTE-servis') && !cikti.includes('sahte-proje') && !/NODE_OPTIONS/.test(cikti), 'gizli/ek ortam geçmedi');
    assert.match(cikti, /"(PATH|Path)"/, 'PATH geçti');
  } finally {
    for (const [k, v] of [['SERVIS_ROLE_KEY', eski.S], ['SUPABASE_URL', eski.U], ['NODE_OPTIONS', eski.N]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  assert.deepEqual(Object.keys(beyazOrtam({ Path: 'p', SystemRoot: 'r', ComSpec: 'c', SUPABASE_URL: 'x', NODE_OPTIONS: 'y', TEMP: 't' })).sort(), ['ComSpec', 'Path', 'SystemRoot', 'TEMP']);
});

test('güvenlik 2 Aralık: icerik_dogrula zorunlu oyunda betik ya da tür yoksa engel; geçişte atlanır', () => {
  const oyun = mkdtempSync(join(tmpdir(), 'oyun-'));
  const bos = mkdtempSync(join(tmpdir(), 'bos-harness-'));
  const turYok = sahteHarness(`console.error('tür bilinmiyor (.claude/icerik.json ya da yayin.json tur)'); process.exit(2);`);
  for (const h of [bos, turYok]) {
    assert.equal(icerikDogrula(oyun, h).durum, 'atlandi');
    const z = icerikDogrula(oyun, h, { zorunlu: true });
    assert.equal(z.durum, 'engel'); assert.match(z.engel[0], /zorunlu oyunda içerik doğrulaması atlanamaz/);
    assert.match(icerikDogrulaKarar(z, null).sorun, /risk-kabul/);
  }
  const src = readFileSync(new URL('./yayinla.mjs', import.meta.url), 'utf8');
  assert.match(src, /icerikDogrula\(KAYNAK, harnessKokuBul\(KLASOR\)\.kok, \{ zorunlu: kapiSonuc\?\.koruma === 'zorunlu' \}\)/);
  // Yarım işlem DURDU iletisi Render deploy denetimini de söyler (kod gözden geçirme 2 Aralık).
  assert.match(src, /Toparlanma: 1\) canlıyı elle doğrula[\s\S]{0,200}render \? `; Render \$\{render\.servis\}.*son deploy'un commit'i hedef mi/);
});

test('korumali-yukle: --oyun (oyun klasörü) zorunlu; verilmezse kullanım hatası, yükleme yok', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./korumali-yukle.mjs', import.meta.url)), 'kaynak', 'oyun/hak', '--kuru'], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--oyun <oyun-klasoru>/);
});

test('yayinla --islev: guvenlik-denetcisi gereken ve engelleyici, ONAY işlev kapsamına bağlı, taban son işlev yayını', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'islev-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't'); git('config', 'core.autocrlf', 'false');
  mkdirSync(join(d, 'supabase/functions/f'), { recursive: true });
  const commit = (dosyalar) => { for (const [y, m] of Object.entries(dosyalar)) writeFileSync(join(d, y), m); git('add', '.'); git('commit', '-qm', 'c'); return git('rev-parse', 'HEAD').stdout.trim(); };
  const pj = (s) => JSON.stringify({ name: 'x', version: s, dependencies: { '@oyun/ortak': '0.30.5' } }, null, 2) + '\n';
  const c1 = commit({ 'a.ts': 'x', 'package.json': pj('1.0.0'), 'yayin.json': JSON.stringify({ oyun: 'x', islevler: ['f'] }), 'supabase/functions/f/index.ts': 'v1' });
  const c2 = commit({ 'supabase/functions/f/index.ts': 'v2' });
  const c3 = commit({ 'a.ts': 'y', 'package.json': pj('1.0.1') }); // yalnız sürüm satırı: puan-hakemi fark kuralına uymaz
  const liste = join(mkdtempSync(join(tmpdir(), 'il-')), 'l.json');
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const paketKok = mkdtempSync(join(tmpdir(), 'ip-')); mkdirSync(join(paketKok, 'paketler/oyun'), { recursive: true });
  writeFileSync(join(paketKok, 'paketler/oyun/paket.json'), JSON.stringify({ engelleyici: 'e.json' }));
  writeFileSync(join(paketKok, 'paketler/oyun/e.json'), JSON.stringify({ engelleyici: [] }));
  const ops = { liste, paketKok };
  const isl = { ...ops, islev: true };
  // Harness kurulu değil (kurucu 3 Aralık): --islev'siz kapı kapalı (eskisi gibi), --islev'de engel yok, uyarı; islev alanı yine var.
  const gunluk = join(d, 'g.jsonl');
  assert.equal(await kapi(d, c3, gunluk, ops), null);
  const kurulmamis = await kapi(d, c3, gunluk, isl);
  assert.deepEqual(kurulmamis.engel, []);
  assert.ok(kurulmamis.uyari.includes('guvenlik-denetcisi: harness kurulu değil, işlev yayını denetimsiz (kurulum dalgasında kapanır)'), JSON.stringify(kurulmamis.uyari));
  assert.deepEqual(kurulmamis.islev, { taban: null, dosyalar: null, ayar: [] });
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: [] }));
  // c1 işlevle, c2 işlevsiz yayınlandı. yayinda-dogrulanamadi işlev satırı ve başka oyunun işlev satırı işlev tabanı sayılmaz.
  const satir = (o) => JSON.stringify({ zaman: '2026-12-01T02:00:00Z', klasor: d, commitTam: c2, sonuc: 'yayinda', islevYuklenen: { test: [], canli: [] }, ...o }) + '\n';
  const tamGunluk = [
    satir({ zaman: '2026-12-01T01:00:00Z', commitTam: c1, islev: true, islevYuklenen: { test: ['f'], canli: ['f'] } }),
    satir({}),
    satir({ sonuc: 'yayinda-dogrulanamadi', islev: true, islevYuklenen: { test: ['f'], canli: ['f'] } }),
    satir({ oyun: 'baska', klasor: 'C:/baska', islev: true, islevYuklenen: { test: ['f'], canli: ['f'] } }),
  ].join('');
  writeFileSync(gunluk, tamGunluk);
  // (d) --islev'siz: eskisi gibi (package.json güvenliği harness kuralıyla ister ama engelleyici değil: yalnız uyarı); islev alanı yok.
  const duz = await kapi(d, c3, gunluk, ops);
  assert.ok(!duz.engelleyiciKaynak.etkin.includes('guvenlik-denetcisi'));
  assert.ok(!duz.engel.some((e) => /guvenlik/.test(e)) && duz.uyari.some((e) => /^guvenlik-denetcisi: kayıt yok/.test(e)), JSON.stringify(duz));
  assert.equal(duz.islev, undefined);
  // (a)(c) --islev: işlev tabanı c1 (c2'deki işlev değişikliği görünür); güvenlik gereken ve engelleyici, ONAY yokken engel.
  const is = await kapi(d, c3, gunluk, isl);
  assert.deepEqual(is.islev, { taban: c1, dosyalar: 3, ayar: [] });
  assert.ok(is.gerekenler.includes('guvenlik-denetcisi'));
  assert.ok(is.engelleyiciKaynak.etkin.includes('guvenlik-denetcisi'));
  assert.match(is.engel.join(), /guvenlik-denetcisi: kayıt yok/);
  // Fark kuralı kaynağa göre: işlev tabanı yokken de işlev dışı package.json sürüm satırı puan-hakemi istemez.
  assert.ok(!is.gerekenler.includes('puan-hakemi'), JSON.stringify(is.gerekenler));
  writeFileSync(gunluk, satir({}));
  const tabansiz = await kapi(d, c3, gunluk, isl);
  assert.deepEqual(tabansiz.islev, { taban: null, dosyalar: 4, ayar: [] }); // bütün izlenen dosyalar
  assert.ok(!tabansiz.gerekenler.includes('puan-hakemi'), JSON.stringify(tabansiz.gerekenler));
  writeFileSync(gunluk, tamGunluk);
  // (b) ONAY c1 ağacında: sonra işlev değişti, engel. c3'te ONAY: geçer. Son karar RED: engel.
  const onay = (head, zaman = '2026-12-01T05:00:00Z') => ({ zaman, ajan: 'guvenlik-denetcisi', karar: 'ONAY', head, kip: 'is', oyun: basename(d), harness: '1.0.0' });
  const onayYaz = (...k) => writeFileSync(join(d, '.harness/onaylar.jsonl'), k.map((x) => JSON.stringify(x) + '\n').join(''));
  onayYaz(onay(c1));
  assert.match((await kapi(d, c3, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  onayYaz(onay(c3));
  assert.deepEqual((await kapi(d, c3, gunluk, isl)).engel, []);
  onayYaz(onay(c3), { ...onay(c3), zaman: '2026-12-01T06:00:00Z', karar: 'RED' });
  assert.match((await kapi(d, c3, gunluk, isl)).engel.join(), /guvenlik-denetcisi: son karar RED/);
  // --geri + --islev: son yayından önceki ONAY normal kapıda sayılmaz, --geri'de (taban zamanı yok) sayılır; işlev bağı sürer.
  onayYaz(onay(c3, '2026-12-01T00:30:00Z'));
  assert.match((await kapi(d, c3, gunluk, isl)).engel.join(), /guvenlik-denetcisi: kayıt yok/);
  const geri = { zaman: '2026-12-01T02:00:00Z', paket: { sha256: 'p' } };
  assert.deepEqual((await kapi(d, c3, gunluk, { ...isl, geri })).engel, []);
  onayYaz(onay(c1, '2026-12-01T00:30:00Z'));
  assert.match((await kapi(d, c3, gunluk, { ...isl, geri })).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  // ONAY sonrası yalnız supabase/config.toml değişti: engel.
  const c4 = commit({ 'supabase/config.toml': 'project_id = "x"\n' });
  onayYaz(onay(c3));
  assert.match((await kapi(d, c4, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  // ONAY sonrası yalnız yayin.json islevler değişti: engel.
  const c5 = commit({ 'yayin.json': JSON.stringify({ oyun: 'x', islevler: ['f', 'g'] }) });
  onayYaz(onay(c4));
  assert.match((await kapi(d, c5, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  onayYaz(onay(c5));
  assert.deepEqual((await kapi(d, c5, gunluk, isl)).engel, []);
  // verify_jwt = false: ONAY geçerli olsa da işlev ayarı engeli; yalnız risk-kabul geçer. --islev'siz yayında bu denetim yok.
  const c6 = commit({ 'supabase/config.toml': 'project_id = "x"\n\n[functions.f]\nverify_jwt = false\n' });
  onayYaz(onay(c6));
  const jwt = await kapi(d, c6, gunluk, isl);
  assert.equal(jwt.engel.length, 1, JSON.stringify(jwt.engel));
  assert.match(jwt.engel[0], /^işlev ayarı \(config\.toml\): verify_jwt = false;/);
  assert.equal(kurucuTurSorunu(jwt.engel, 'risk-kabul'), null);
  assert.match(kurucuTurSorunu(jwt.engel, 'yanlis-red'), /yalnız --tur risk-kabul/);
  assert.ok(!(await kapi(d, c6, gunluk, ops)).engel.some((e) => /işlev ayarı/.test(e)));
});

test('islevAyari (smol-toml): verify_jwt tam true; entrypoint/import_map/static_files supabase/functions altında; ağacın tamamı, harf duyarsız', () => {
  const s = (t) => islevAyari(t, parseToml).sorun;
  assert.deepEqual(s(''), []);
  assert.deepEqual(s('[functions.f]\nverify_jwt = true\nimport_map = "./functions/f/deno.json" # yorum\n'), []);
  assert.equal(s('[auth]\nverify_jwt = true\n[functions."g"]\nentrypoint = "../src/g.ts"\nimport_map = "./import_map.json"\n').length, 2);
  assert.deepEqual(s('[functions]\nf = { verify_jwt = false }\n'), ['verify_jwt = false']);
  assert.match(s('[functions.f]\nentrypoint = "../../x.ts"\n').join(), /entrypoint supabase\/functions dışında/);
  // Mutlak yol, sürücü harfi, UNC ve URL birleştirilmeden reddedilir (supabase/ altına katlanıp kapsam içi görünmesin).
  for (const v of ['/functions/x.ts', 'C:/x.ts', 'file:///x.ts', '\\\\sunucu\\x.ts', '//sunucu/x.ts', '\\functions\\x.ts'])
    assert.match(s(`[functions.f]\nentrypoint = '${v}'\n`).join(), /entrypoint mutlak yol ya da URL/, v); // birebir dize
  // Bölümden bağımsız: boşluklu başlık, noktalı anahtar, satır içi tablo; ağacın başka yerindeki anahtar da.
  for (const t of ['[functions . f]\nentrypoint = "../src/e.ts"\n', 'functions.f.entrypoint = "../src/e.ts"\n', '[functions]\nf = { entrypoint = "../src/e.ts" }\n'])
    assert.deepEqual(s(t), ['entrypoint supabase/functions dışında (../src/e.ts)'], t);
  assert.deepEqual(s('[baska.derin]\nx = [{ verify_jwt = false }]\n'), ['verify_jwt = false']);
  assert.deepEqual(s('[functions.f]\nverify_jwt = "false"\n'), ['verify_jwt = "false"']);
  assert.deepEqual(s('[functions.f]\nverify_jwt = "true"\n'), ['verify_jwt = "true"']);
  // Atlatma biçimleri: dize içi #, tırnaklı/kaçışlı anahtar, kaçışlı ve üç tırnaklı yol; yorum engel değil.
  assert.deepEqual(s('[functions]\nf = { name = "x #", verify_jwt = false }\n'), ['verify_jwt = false']);
  assert.deepEqual(s('[functions.f]\n"verify_jwt" = false\n'), ['verify_jwt = false']);
  assert.deepEqual(s('[functions.f]\n"verify\\u005Fjwt" = false\n'), ['verify_jwt = false']);
  assert.deepEqual(s('[functions.f]\nentrypoint = "\\u002E\\u002E/src/x.ts"\n'), ['entrypoint supabase/functions dışında (../src/x.ts)']);
  assert.deepEqual(s('[functions.f]\nentrypoint = """../src/x.ts"""\n'), ['entrypoint supabase/functions dışında (../src/x.ts)']);
  assert.deepEqual(s('[functions.f]\n# verify_jwt = false\nverify_jwt = true # verify_jwt = false\n'), []);
  assert.deepEqual(s('[functions.f]\nentrypoint = "./functions/f/#x.ts" # yorum\n'), []);
  // Harf duyarsız; harf farkıyla yinelenen anahtar ayrıca sorun.
  assert.deepEqual(s('[functions.f]\nVerify_JWT = false\n'), ['Verify_JWT = false']);
  assert.deepEqual(s('[functions.f]\nEntryPoint = "../x.ts"\n'), ['EntryPoint supabase/functions dışında (../x.ts)']);
  assert.deepEqual(s('[functions.f]\nverify_jwt = true\nVERIFY_JWT = true\n'), ['config.toml: harf farkıyla yinelenen anahtar (verify_jwt)']);
  // static_files dize dizisi; ayrıştırma hatası ve dize olmayan değer sorun.
  assert.deepEqual(s('[functions.f]\nstatic_files = [ "./functions/f/a.html",\n  "../src/gizli.txt" ]\n'), ['static_files supabase/functions dışında (../src/gizli.txt)']);
  assert.deepEqual(s('[functions.f]\nstatic_files = "../x"\n'), ['static_files supabase/functions dışında (../x)']);
  assert.match(s('[functions.f]\nimport_map = ortam\n').join(), /^config\.toml okunamadı/);
  assert.deepEqual(s('[functions.f]\nentrypoint = 5\n'), ['entrypoint dize değil (5)']);
  assert.deepEqual(s('[functions.f]\nentrypoint = "./functions/f/entrypoint.ts"\n'), []);
});

test('islevKodSorunlari: depo dışını gösteren içe aktarım, dinamik import ve import map değerleri engel; olağan biçimler serbest', () => {
  const k = (dosya, haritalar) => islevKodSorunlari(Object.keys(dosya).filter((x) => !x.startsWith('src/')), (f) => dosya[f] ?? null, haritalar);
  const f = 'supabase/functions/f/index.ts';
  const ic = { 'supabase/functions/_shared/a.ts': '', 'src/ortak.ts': 'import v from "./veri.json" with { type: "json" };', 'src/veri.json': '{}', 'supabase/functions/f/c.ts': '' };
  assert.deepEqual(k({ ...ic, [f]: 'import { a } from "../_shared/a.ts";\nimport { b } from \'../../../src/ortak.ts\';\nexport * from "npm:zod";\nimport x from "https://e/x.ts";\nconst c = await import("./c.ts");\nimport "jsr:@std/x";' }), []);
  // Geçişli denetim (yalnız denetim; kapsam bütün ağaç): işlevden içe aktarılan src/a.ts'nin file: içe aktarması ve okunamayan hedef engel.
  assert.match(k({ [f]: 'import "../../../src/a.ts";', 'src/a.ts': 'import { z } from "file:///C:/z.ts";' }).join(), /src\/a\.ts: depo dışını gösteren içe aktarım \(file:/);
  assert.match(k({ [f]: 'import "../../../src/a.ts";', 'src/a.ts': 'const m = await import(ad);' }).join(), /src\/a\.ts: dinamik içe aktarma/);
  assert.match(k({ [f]: 'import "../../../src/yok.ts";' }).join(), /src\/yok\.ts: okunamadı/);
  // Adı ne olursa olsun import map: config.toml import_map ve deno.json importMap ile verilen dosya da denetlenir.
  assert.match(k({ 'supabase/functions/f/haritam.json': '{ "imports": { "@d/": "/etc/" } }' }, ['supabase/functions/f/haritam.json']).join(), /haritam\.json: import map depo dışını gösteriyor \("\/etc\/"\)/);
  assert.match(k({ 'supabase/functions/f/deno.json': '{ "importMap": "./benim.json" }', 'supabase/functions/f/benim.json': '{ "imports": { "x": "file:///x.ts" } }' }).join(), /benim\.json: import map depo dışını/);
  assert.deepEqual(islevAyari('[functions.f]\nimport_map = "./functions/f/haritam.json"\n', parseToml), { sorun: [], haritalar: ['supabase/functions/f/haritam.json'] });
  for (const b of ['file:///C:/x.ts', '/abs/x.ts', '\\abs\\x.ts', 'C:/x.ts', '../../../../disari.ts'])
    assert.match(k({ [f]: `import { a } from "${b}";` }).join(), /depo dışını gösteren içe aktarım/, b);
  assert.match(k({ [f]: 'const m = await import(`./${ad}.ts`);' }).join(), /dinamik içe aktarma, elle incele/);
  assert.match(k({ [f]: 'const m = await import(yol);' }).join(), /dinamik içe aktarma, elle incele/);
  assert.match(k({ [f]: null }).join(), /okunamadı/);
  // Import map (deno.json jsonc, import_map.json): imports, scopes, importMap.
  const dj = 'supabase/functions/f/deno.json';
  assert.deepEqual(k({ [dj]: '{\n  // yorum "x"\n  "imports": { "@o/": "https://raw.example/o/", "z": "npm:zod@3", "j": "jsr:@std/x", }\n}' }), []);
  // Göreli takma ad değeri (dizin öneki ya da tek dosya) geçişli taramaya girmez: elle inceleme engeli.
  assert.deepEqual(k({ [dj]: '{ "imports": { "@ic/": "../../../src/" } }' }), [`${dj}: import map göreli değer, elle incele (../../../src/)`]);
  assert.deepEqual(k({ [dj]: '{ "scopes": { "./": { "a": "./a.ts" } } }' }), [`${dj}: import map göreli değer, elle incele (./a.ts)`]);
  assert.match(k({ [dj]: '{ "imports": { "@d/": "/etc/" } }' }).join(), /import map depo dışını gösteriyor \("\/etc\/"\)/);
  assert.match(k({ 'import_map.json': '{ "scopes": { "x/": { "a": "file:///C:/a.ts" } } }' }).join(), /import map depo dışını/);
  assert.match(k({ [dj]: '{ "importMap": "../../../../disari.json" }' }).join(), /import map depo dışını/);
  assert.match(k({ [dj]: '{ "imports": { "a": 5 } }' }).join(), /import map depo dışını/);
  assert.match(k({ [dj]: '{ bozuk' }).join(), /JSON okunamadı/);
});

test('yayinla --islev: güvenlik ONAY\'ı izlenen bütün ağaca bağlı; yalnız belge değişince geçerli', { skip: harnessYok }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'islev-agac-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't'); git('config', 'core.autocrlf', 'false');
  mkdirSync(join(d, 'supabase/functions/f'), { recursive: true }); mkdirSync(join(d, 'src')); mkdirSync(join(d, 'docs')); mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: [] }));
  const commit = (dosyalar) => { for (const [y, m] of Object.entries(dosyalar)) writeFileSync(join(d, y), m); git('add', '.'); git('commit', '-qm', 'c'); return git('rev-parse', 'HEAD').stdout.trim(); };
  const c1 = commit({ 'supabase/functions/f/index.ts': 'import { o } from "../../../src/ortak.ts";', 'src/ortak.ts': 'export const o = 1;', 'src/baska.ts': 'x', 'docs/not.md': 'a' });
  const liste = join(mkdtempSync(join(tmpdir(), 'ia-')), 'l.json');
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const paketKok = mkdtempSync(join(tmpdir(), 'ip-')); mkdirSync(join(paketKok, 'paketler/oyun'), { recursive: true });
  writeFileSync(join(paketKok, 'paketler/oyun/paket.json'), JSON.stringify({ engelleyici: 'e.json' }));
  writeFileSync(join(paketKok, 'paketler/oyun/e.json'), JSON.stringify({ engelleyici: [] }));
  const isl = { liste, paketKok, islev: true };
  const gunluk = join(tmpdir(), `yok-${Date.now()}.jsonl`);
  const onayYaz = (head) => writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-12-01T05:00:00Z', ajan: 'guvenlik-denetcisi', karar: 'ONAY', head, kip: 'is', oyun: basename(d), harness: '1.0.0' }) + '\n');
  onayYaz(c1);
  assert.deepEqual((await kapi(d, c1, gunluk, isl)).engel, []);
  // İçe aktarılan dosya da, içe aktarılmayan src dosyası da ONAY'ı bozar.
  const c2 = commit({ 'src/ortak.ts': 'export const o = 2;' });
  assert.match((await kapi(d, c2, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  const c3 = commit({ 'src/baska.ts': 'y' });
  onayYaz(c2);
  assert.match((await kapi(d, c3, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  // Yalnız belge (docs/*.md) ve defter (.harness/) değişince ONAY geçerli.
  onayYaz(c3);
  mkdirSync(join(d, 'docs/qa/goruntu'), { recursive: true });
  const c4 = commit({ 'docs/not.md': 'b', 'docs/qa/goruntu/a.png': 'png' });
  assert.deepEqual((await kapi(d, c4, gunluk, isl)).engel, []);
  // Defter yolunda görüntü istisna; aynı yolda .json istisna değil.
  onayYaz(c4);
  const c4b = commit({ 'docs/qa/goruntu/a.png': 'png2' });
  assert.deepEqual((await kapi(d, c4b, gunluk, isl)).engel, []);
  const c4c = commit({ 'docs/qa/r.json': '{}' });
  assert.match((await kapi(d, c4c, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  // Defter dizinindeki kod dosyası istisna değil: işlevin içe aktardığı .harness/x.ts ONAY sonrası değişince engel.
  const c5 = commit({ '.harness/x.ts': 'export const x = 1;', 'supabase/functions/f/index.ts': 'import { o } from "../../../src/ortak.ts";\nimport { x } from "../../../.harness/x.ts";' });
  onayYaz(c5);
  assert.deepEqual((await kapi(d, c5, gunluk, isl)).engel, []);
  const c6 = commit({ '.harness/x.ts': 'export const x = 2;' });
  assert.match((await kapi(d, c6, gunluk, isl)).engel.join(), /guvenlik-denetcisi: ONAY sonrasında/);
  // config.toml import_map adı ne olursa olsun denetlenir: haritada "/etc/" engel.
  const c7 = commit({ 'supabase/config.toml': '[functions.f]\nimport_map = "./functions/f/haritam.json"\n', 'supabase/functions/f/haritam.json': '{ "imports": { "@d/": "/etc/" } }' });
  onayYaz(c7);
  assert.match((await kapi(d, c7, gunluk, isl)).engel.join(), /işlev ayarı \(config\.toml\): supabase\/functions\/f\/haritam\.json: import map depo dışını/);
});

test('--islev\'siz kapı smol-toml\'a dokunmaz; --islev\'de smol-toml yüklenemezse engel', () => {
  const d = mkdtempSync(join(tmpdir(), 'toml-yok-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  writeFileSync(join(d, 'a.ts'), 'x'); git('add', '.'); git('commit', '-qm', '1');
  const c = git('rev-parse', 'HEAD').stdout.trim();
  const liste = join(mkdtempSync(join(tmpdir(), 'ty-')), 'l.json');
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  // Alt süreçte smol-toml çözümlemesi yasaklanır (eski node_modules'lü kopya benzetimi).
  const betik = `import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { if (s === 'smol-toml') throw new Error('smol-toml yasak'); return n(s, c); } });
const m = await import(${JSON.stringify(new URL('./ajan-kapisi.mjs', import.meta.url).href)});
const ops = { liste: ${JSON.stringify(liste)} };
const duz = await m.kapi(${JSON.stringify(d)}, ${JSON.stringify(c)}, ${JSON.stringify(join(d, 'g.jsonl'))}, ops);
const is = await m.kapi(${JSON.stringify(d)}, ${JSON.stringify(c)}, ${JSON.stringify(join(d, 'g.jsonl'))}, { ...ops, islev: true });
console.log(JSON.stringify({ duz, engel: is.engel }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', betik], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(o.duz, null);
  assert.deepEqual(o.engel, ['işlev ayarı (config.toml): smol-toml yok: oyun-ortak kopyasında npm ci; düzelt ya da --kurucu-onayi "<neden>" --tur risk-kabul']);
});


test('yayinla --islev, harness kurulu olmayan oyun: config.toml verify_jwt=false yine DURDU (ONAY kaydı gerekmez)', async () => {
  const d = mkdtempSync(join(tmpdir(), 'islev-yok-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'supabase/functions/f'), { recursive: true });
  writeFileSync(join(d, 'supabase/functions/f/index.ts'), 'v1');
  writeFileSync(join(d, 'supabase/config.toml'), '[functions.f]\nverify_jwt = false\n');
  git('add', '.'); git('commit', '-qm', '1');
  const c = git('rev-parse', 'HEAD').stdout.trim();
  const liste = join(mkdtempSync(join(tmpdir(), 'iy-')), 'l.json');
  writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const k = await kapi(d, c, join(d, 'g.jsonl'), { liste, islev: true });
  assert.equal(k.engel.length, 1, JSON.stringify(k.engel));
  assert.match(k.engel[0], /^işlev ayarı \(config\.toml\): verify_jwt = false;/);
  assert.ok(k.uyari.some((u) => /harness kurulu değil, işlev yayını denetimsiz/.test(u)));
  assert.equal(kurucuTurSorunu(k.engel, 'risk-kabul'), null);
  assert.equal(await kapi(d, c, join(d, 'g.jsonl'), { liste }), null); // --islev'siz eskisi gibi
});

test('yayinla --islev: güvenlik engeli kurucu onayıyla geçer; aynı kodda RED yalnız yanlis-red', () => {
  assert.equal(kurucuTurSorunu(['guvenlik-denetcisi: kayıt yok'], 'risk-kabul'), null);
  assert.equal(kurucuTurSorunu(['guvenlik-denetcisi: son karar RED'], 'yanlis-red'), null);
  assert.match(kurucuTurSorunu([`guvenlik-denetcisi: ${AYNI_KOD_RED} (abc1234)`], 'risk-kabul'), /yalnız --tur yanlis-red/);
});

test('islevKodSorunlari (KAPI-I): sürümsüz uzak içe aktarım koddan ve import map eşlemesinden uyarıya; sabit olan sessiz', () => {
  const dosya = {
    'supabase/functions/a/index.ts': "import { z } from 'npm:zod';\nimport x from 'npm:ky@1.2.0';\n",
    'supabase/functions/a/deno.json': '{ "imports": { "lodash": "https://esm.sh/lodash", "std/": "jsr:@std/fs@1.0.0" } }',
  };
  const uyari = [];
  const sorun = islevKodSorunlari(Object.keys(dosya), (f) => dosya[f] ?? null, [], uyari);
  assert.deepEqual(sorun, []);
  assert.equal(uyari.length, 2);
  assert.ok(uyari.some((u) => u.includes('npm:zod')) && uyari.some((u) => u.includes('https://esm.sh/lodash')));
});
