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
