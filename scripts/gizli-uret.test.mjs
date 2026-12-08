// gizli-uret.mjs: yalnız yoksa ekler, değer basılmaz, var olana dokunmaz (gerçek gizli dosya kullanılmaz).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ekle } from './gizli-uret.mjs';

const BET = join(dirname(fileURLToPath(import.meta.url)), 'gizli-uret.mjs');
test('ekle: eksik anahtar eklenir, var olan korunur, satır sonu düzgün', () => {
  const r = ekle('A=1', ['A', 'B_C'], () => 'x'.repeat(43));
  assert.deepEqual([r.eklenen, r.vardi], [['B_C'], ['A']]);
  assert.equal(r.metin, `A=1\nB_C=${'x'.repeat(43)}\n`);
});
test('betik: iki kez koşunca ikincisi dokunmaz; değer çıktıda yok; izinsiz ad ve kötü anahtar reddedilir', () => {
  const d = mkdtempSync(join(tmpdir(), 'gu-')), env = { ...process.env, GIZLI_URET_KLASOR: d };
  try {
    writeFileSync(join(d, 'remzle.env'), 'VAR_OLAN=abc\n');
    const r1 = spawnSync(process.execPath, [BET, 'remzle', 'TUZ_TEST,TUZ_CANLI,VAR_OLAN'], { env, encoding: 'utf8' });
    assert.equal(r1.status, 0, r1.stderr);
    const m1 = readFileSync(join(d, 'remzle.env'), 'utf8'), deger = /TUZ_TEST=(\S+)/.exec(m1)[1];
    assert.match(deger, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(!r1.stdout.includes(deger) && !r1.stderr.includes(deger), 'değer basılmaz');
    assert.match(m1, /^VAR_OLAN=abc$/m);
    const r2 = spawnSync(process.execPath, [BET, 'remzle', 'TUZ_TEST'], { env, encoding: 'utf8' });
    assert.equal(readFileSync(join(d, 'remzle.env'), 'utf8'), m1, 'ikinci koşu değiştirmez');
    assert.match(r2.stdout, /zaten vardı TUZ_TEST/);
    assert.equal(spawnSync(process.execPath, [BET, 'parola', 'X_Y'], { env }).status, 2);
    assert.equal(spawnSync(process.execPath, [BET, 'bilinmeyen', 'X_Y'], { env }).status, 2);
    assert.equal(spawnSync(process.execPath, [BET, 'remzle', 'kucuk'], { env }).status, 2);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
