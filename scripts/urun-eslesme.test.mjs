import test from 'node:test';
import assert from 'node:assert/strict';
import { eslesmeDenetle, urunEklemeleri } from './urun-eslesme.mjs';

const eski = "insert into ortak.urunler (urun, oyun_id, hak) values\n  ('bg_a', 'sezgi', 'alt_a'),\n  ('bg_b', 'sezgi', 'alt_b');";
const yeniNothing = "insert into ortak.urunler (urun, oyun_id, hak)\nselect 'bg_' || id, 'sezgi', 'oyun_' || id\nfrom unnest(array['a','b']) as id\non conflict do nothing;";
const yeniUpdate = yeniNothing.replace('on conflict do nothing', "on conflict (urun) do update set hak = excluded.hak where ortak.urunler.oyun_id = 'sezgi'");

test('urunEklemeleri: values ve unnest biçimleri çözülür', () => {
  assert.deepEqual(urunEklemeleri(eski)[0].satirlar, [['bg_a', 'sezgi', 'alt_a'], ['bg_b', 'sezgi', 'alt_b']]);
  const y = urunEklemeleri(yeniNothing)[0];
  assert.deepEqual([y.satirlar, y.doNothing], [[['bg_a', 'sezgi', 'oyun_a'], ['bg_b', 'sezgi', 'oyun_b']], true]);
});

test('eslesmeDenetle: yeni göç önceki farklı eşlemeyi do nothing ile bırakırsa hata; do update ya da aynı hak temiz', () => {
  const g = (metin, yeni = true) => [{ ad: '1_eski.sql', metin: eski, yeni: false }, { ad: '2_yeni.sql', metin, yeni }];
  assert.equal(eslesmeDenetle(g(yeniNothing)).hata.length, 2);
  assert.deepEqual(eslesmeDenetle(g(yeniUpdate)).hata, []);
  assert.deepEqual(eslesmeDenetle(g(eski.replace('values', 'values').concat(' on conflict do nothing'))).hata, [], 'aynı hak');
  assert.deepEqual(eslesmeDenetle(g(yeniNothing, false)).hata, [], 'tabandaki eski göç yeniden yargılanmaz');
  assert.equal(eslesmeDenetle(g("insert into ortak.urunler select * from x;")).uyari.length, 1);
});
