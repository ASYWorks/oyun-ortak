// _ortak/kelime Türkçe biçim testleri (v0.30.0): tr-TR küçük harf, ı/i ayrımı, NFC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kelimeYok } from './kardes.mjs';

// _ortak/kelime git'te değil (CI'da yok): modül varsa yüklenir, yoksa testler atlanır.
const { kelimeNormal } = kelimeYok ? {} : await import('../../kelime/normal.mjs');

test('Türkçe küçük harf: IŞIK→ışık, İNCİ→inci; sık≠sik', { skip: kelimeYok }, () => {
  assert.equal(kelimeNormal('IŞIK'), 'ışık');
  assert.equal(kelimeNormal('İNCİ'), 'inci');
  assert.equal(kelimeNormal('SIK'), 'sık');
  assert.notEqual(kelimeNormal('sık'), kelimeNormal('sik'));
  assert.notEqual(kelimeNormal('SIK'), kelimeNormal('sik'));
});

test('NFC: birleşik ve ayrışık yazım aynı kelime', { skip: kelimeYok }, () => {
  const ayrisik = 'c\u0327ic\u0327ek', birlesik = 'çiçek';
  assert.notEqual(ayrisik, birlesik);
  assert.equal(kelimeNormal(ayrisik), birlesik);
  assert.equal(kelimeNormal('I\u0307NCI\u0307'), 'inci'); // ayrışık İ
  assert.equal(kelimeNormal('S\u0327U\u0308T'), '\u015f\u00fct');
});

const HAVUZ = resolve(import.meta.dirname, '../../kelime/havuz.json');
test('havuz.json kelimeleri biçimli (NFC, tr-TR küçük)', { skip: kelimeYok || !existsSync(HAVUZ) }, () => {
  const { kelimeler } = JSON.parse(readFileSync(HAVUZ, 'utf8'));
  assert.deepEqual(kelimeler.filter((x) => kelimeNormal(x.k) !== x.k).map((x) => x.k), []);
});

// 1.0 sonrası (3 Aralık): iki havuz dosyasında NFC, ayrışık işaret yok, tr I/İ gidiş-dönüşü.
const DOGRULANMIS = resolve(import.meta.dirname, '../../kelime/tdk-dogrulanmis.json');
const isaretli = /\p{M}/u; // birleşik nokta U+0307, ayrık şapka U+0302, sedil U+0327 vb.
for (const [ad, yol] of [['havuz.json', HAVUZ], ['tdk-dogrulanmis.json', DOGRULANMIS]]) {
  test(`${ad}: NFC, ayrışık işaret yok, tr büyük/küçük gidiş-dönüş`, { skip: kelimeYok || !existsSync(yol) }, () => {
    const { kelimeler } = JSON.parse(readFileSync(yol, 'utf8'));
    assert.ok(kelimeler.length > 0);
    const k = kelimeler.map((x) => x.k);
    assert.deepEqual(k.filter((w) => w !== w.normalize('NFC')), [], 'NFC değil');
    assert.deepEqual(k.filter((w) => isaretli.test(w)), [], 'ayrışık birleştirici işaret');
    assert.deepEqual(k.filter((w) => /[IİA-Z]/.test(w)), [], 'büyük harf');
    assert.deepEqual(k.filter((w) => w.toLocaleUpperCase('tr').toLocaleLowerCase('tr') !== w), [], 'tr gidiş-dönüş bozuk');
    assert.deepEqual(k.filter((w) => kelimeNormal(w.toLocaleUpperCase('tr')) !== w), [], 'kelimeNormal gidiş-dönüş bozuk');
  });
}

test('tr dönüşüm: I↔ı, İ↔i; yerelsiz dönüşüm U+0307 bırakır, kelimeNormal bırakmaz', { skip: kelimeYok }, () => {
  assert.equal('ı'.toLocaleUpperCase('tr'), 'I'); assert.equal('i'.toLocaleUpperCase('tr'), 'İ');
  assert.equal('I'.toLocaleLowerCase('tr'), 'ı'); assert.equal('İ'.toLocaleLowerCase('tr'), 'i');
  assert.equal('İ'.toLowerCase(), 'i\u0307'); // tuzak: yerelsiz
  assert.equal(kelimeNormal('İSTANBUL'), 'istanbul'); assert.equal(kelimeNormal('ISPARTA'), 'ısparta');
  assert.ok(!isaretli.test(kelimeNormal('İ')));
});
