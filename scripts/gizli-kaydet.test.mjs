// gizli-kaydet.mjs: yalnız test service_role kaydedilir, canlı/anon/bozuk girdi durur, değer basılmaz (sahte JWT, gerçek gizli dosya yok).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testAnahtari } from './gizli-kaydet.mjs';
import { REF } from './ajan-kapisi.mjs';

const BET = join(dirname(fileURLToPath(import.meta.url)), 'gizli-kaydet.mjs');
const jwt = (ref, role) => ['e30', Buffer.from(JSON.stringify({ ref, role })).toString('base64url'), 'imza-SAHTE'].join('.');
const girdi = (ref, role = 'service_role') => JSON.stringify([{ name: 'anon', api_key: jwt(ref, 'anon') }, { name: 'service_role', api_key: jwt(ref, role) }]);

test('testAnahtari: test service_role geçer; canlı, anon rolü, eksik ve bozuk girdi durur', () => {
  assert.equal(testAnahtari(girdi(REF.test)), jwt(REF.test, 'service_role'));
  assert.throws(() => testAnahtari(girdi(REF.canli)), /CANLI/);
  assert.throws(() => testAnahtari(girdi(REF.test, 'anon')), /service_role JWT değil/);
  assert.throws(() => testAnahtari('[]'), /service_role anahtarı yok/);
  assert.throws(() => testAnahtari('değil'), /JSON değil/);
  assert.throws(() => testAnahtari(JSON.stringify([{ name: 'service_role', api_key: 'sb_secret_x' }])), /JWT değil/);
  assert.throws(() => testAnahtari(JSON.stringify([{ name: 'service_role', api_key: jwt(REF.test, 'service_role') + '\nSUPABASE_URL=https://x' }])), /JWT değil/);
});

test('betik: kaydeder, ikinci koşu dokunmaz, değer çıktıda yok; canlı anahtar dosya yazmaz', () => {
  const d = mkdtempSync(join(tmpdir(), 'gk-')), env = { ...process.env, GIZLI_URET_KLASOR: d };
  try {
    const kos = (inp) => spawnSync(process.execPath, [BET], { input: inp, env, encoding: 'utf8' });
    const c = kos(girdi(REF.canli));
    assert.equal(c.status, 2); assert.throws(() => readFileSync(join(d, 'servis-test.env')));
    const a = kos(girdi(REF.test)), k = jwt(REF.test, 'service_role');
    assert.equal(a.status, 0, a.stderr); assert.ok(!(a.stdout + a.stderr).includes(k));
    const dosya = readFileSync(join(d, 'servis-test.env'), 'utf8');
    assert.equal(dosya, `SUPABASE_URL=https://${REF.test}.supabase.co\nSERVIS=${k}\n`);
    const b = kos(girdi(REF.test));
    assert.equal(b.status, 0); assert.match(b.stdout, /eklendi -/);
    assert.equal(readFileSync(join(d, 'servis-test.env'), 'utf8'), dosya);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
