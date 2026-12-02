// 1.0'a alınan küçük kapı işleri (2 Aralık): K-7 tanım özeti LF, tanım ↔ kayıt modeli, acil yol geri dönüş uyarısı, --geri.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { AYNI_KOD_RED, acilYolUyarisi, denetle, geriKaynak, geriTurSorunu, kapi, geriPaketDenetle, korumaDurumu, modelUyumlu, tanimModelBul, tanimShaBul } from './ajan-kapisi.mjs';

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

test('kapı --geri: yalnız tanım kayması affedilir; taban olmadan eski ONAY sayılır; sonraki RED ve kurulum engeli kalır', async () => {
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
