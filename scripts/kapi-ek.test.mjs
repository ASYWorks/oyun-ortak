// 1.0'a alınan küçük kapı işleri (2 Aralık): K-7 tanım özeti LF, tanım ↔ kayıt modeli, acil yol geri dönüş uyarısı, --geri.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { acilYolUyarisi, denetle, geriKaynak, geriPaketDenetle, korumaDurumu, modelUyumlu, tanimModelBul, tanimShaBul } from './ajan-kapisi.mjs';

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
  const s = (o) => ({ zaman: '2026-12-01T00:00:00Z', klasor: kl, oyun: 'x', commitTam: 'c1', sonuc: 'yayinda', paket: { sha256: 'p1' }, ajanKapisi: { engel: [], kesin: [] }, ...o });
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
  assert.equal(geriKaynak([s({ ajanKapisi: { engel: ['a: RED'] } })], q), null);
  assert.equal(geriPaketDenetle(s(), 'p1'), null);
  assert.match(geriPaketDenetle(s(), 'p9'), /aynı değil/);
});
