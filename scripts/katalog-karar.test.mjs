import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yeniSatirlar } from './katalog-karar.mjs';

test('F4: geçerli kararlar eklenir, aynı (öğe, tarih) tekrar yazılmaz, geçersizler atlanır', () => {
  const t = '2026-12-06T10:00:00.000Z';
  const { yeni, atla } = yeniSatirlar('', [
    { id: 'kestirme-1', uygun: 'uygun', not: 'iyi', tarih: t },
    { id: 'kestirme-2', uygun: 'degissin', tarih: t },
    { id: 'kestirme-1', uygun: 'uygun', tarih: t },
    { id: '', uygun: 'uygun', tarih: t },
    { id: 'x', uygun: 'belki', tarih: t },
    { id: 'y', uygun: 'uygun', tarih: 'dün' },
  ], 'v3');
  assert.deepEqual(yeni.map((s) => [s.oge, s.karar, s.katalog]), [['kestirme-1', 'uygun', 'v3'], ['kestirme-2', 'degissin', 'v3']]);
  assert.equal(atla.length, 3);
  const mevcut = yeni.map((s) => JSON.stringify(s)).join('\n');
  assert.equal(yeniSatirlar(mevcut, [{ id: 'kestirme-1', uygun: 'uygun', tarih: t }]).yeni.length, 0);
  // aynı öğenin sonraki tarihli kararı yeni satırdır (geçmiş korunur)
  assert.equal(yeniSatirlar(mevcut, [{ id: 'kestirme-1', uygun: 'uygun-degil', tarih: '2026-12-07T10:00:00Z' }]).yeni.length, 1);
});
