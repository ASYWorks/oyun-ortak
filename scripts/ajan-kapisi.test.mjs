import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { denetle, kapi } from './ajan-kapisi.mjs';

const hep = () => true;

test('engelleyici ajanda kayıt yok ya da RED: yayın durur; öbürleri uyarı', () => {
  const r = denetle({
    gerekenler: ['oyun-qa', 'puan-hakemi'], engelleyici: ['oyun-qa'], tabanZaman: '2026-11-30T00:00:00Z', ataMi: hep,
    kayitlar: [{ ajan: 'oyun-qa', karar: 'ONAY', head: 'a', zaman: '2026-11-30T01:00:00Z' }, { ajan: 'oyun-qa', karar: 'RED', head: 'b', zaman: '2026-11-30T02:00:00Z' }],
  });
  assert.deepEqual(r.engel, ['oyun-qa: son karar RED']);
  assert.deepEqual(r.uyari, ['puan-hakemi: kayıt yok']);
});

test('son yayından önceki ya da yayınlanan commit dışı onay sayılmaz; GEÇERSİZ geçer', () => {
  const kayitlar = [
    { ajan: 'oyun-qa', karar: 'ONAY', head: 'eski', zaman: '2026-11-29T00:00:00Z' },
    { ajan: 'oyun-qa', karar: 'ONAY', head: 'baska-dal', zaman: '2026-11-30T05:00:00Z' },
    { ajan: 'guvenlik-denetcisi', karar: 'GEÇERSİZ', head: 'x', zaman: '2026-11-30T05:00:00Z' },
  ];
  const r = denetle({ gerekenler: ['oyun-qa', 'guvenlik-denetcisi'], engelleyici: ['oyun-qa', 'guvenlik-denetcisi'], kayitlar,
    tabanZaman: '2026-11-30T00:00:00Z', ataMi: (h) => h !== 'baska-dal' });
  assert.deepEqual(r.engel, ['oyun-qa: kayıt yok']);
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
  assert.equal(await kapi(d, son, gunluk), null);
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['oyun-qa'] }));
  let k = await kapi(d, son, gunluk);
  assert.deepEqual([...k.gerekenler].sort(), ['kod-gozden-gecirici', 'oyun-qa', 'puan-hakemi']);
  assert.deepEqual(k.engel, ['oyun-qa: kayıt yok']);
  writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-11-30T03:00:00Z', ajan: 'oyun-qa', karar: 'ONAY', head: son }) + '\n');
  k = await kapi(d, son, gunluk);
  assert.deepEqual(k.engel, []);
  assert.equal(k.uyari.length, 2);
});
