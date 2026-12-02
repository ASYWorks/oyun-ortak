// gizli-ile.mjs: ayrıştırma ve maskeleme (gerçek gizli dosya okunmaz).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bilinenGizliler, envOku, maskeleyici, paketGizliTara, parolaOku } from './gizli-ile.mjs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('env satırları: export, tırnak, yorum', () => {
  assert.deepEqual(envOku('# yorum\nexport A_KEY="abc123def"\nB=\'x y z\'\n  C = 42\nbozuk satır'), { A_KEY: 'abc123def', B: 'x y z', C: '42' });
});
test('supabase-parolalar: proje adına göre PGPASSWORD', () => {
  assert.deepEqual(parolaOku('oyun-canli Gizli-Parola-1\noyun-test Test-Parola-2\nbaşka x'), { PGPASSWORD_CANLI: 'Gizli-Parola-1', PGPASSWORD_TEST: 'Test-Parola-2' });
});
test('çıktıda geçen değer maskelenir; kısa değerler (<6) dokunulmaz', () => {
  const m = maskeleyici(['abc123def', '42', 'abc123def-uzun']);
  assert.equal(m('anahtar=abc123def-uzun ve abc123def, sayı 42'), 'anahtar=[GİZLİ] ve [GİZLİ], sayı 42');
});

test('v0.30.4 paket gizli taraması: desenler ve bilinen env değerleri; açık adlar ve enjekte değerler hariç; çıktıda değer yok', () => {
  const d = mkdtempSync(join(tmpdir(), 'gizli-'));
  const SIR = 'sahte-gizli-deger-0123456789abcdef', KISA = 'kisa-deger';
  writeFileSync(join(d, 'servis.env'), `API_KEY=${SIR}\nKISA=${KISA}\nSB_ANON_CANLI=acik-anon-anahtar-0123456789\nTURNSTILE_SITE_KEY=acik-site-anahtari-0123456789\n`);
  writeFileSync(join(d, 'istemci.env'), 'POSTHOG_KEY=phc_acik_posthog_0123456789abcdef\n');
  writeFileSync(join(d, 'not.txt'), `X=${SIR}-txt-dosyasi\n`);
  const g = bilinenGizliler(d);
  assert.deepEqual(g.map((x) => x.ad).sort(), ['istemci:POSTHOG_KEY', 'servis:API_KEY']);
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from('{"a":"bbb","role":"service_role"}').toString('base64url') + '.imza';
  const pem = '"-----BEGIN PRIVATE KEY-----\n' + 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQ'.repeat(2) + '"';
  const dosyalar = [
    ['assets/a.js', `const k="${SIR}";`], ['assets/b.js', Buffer.from(jwt)], ['assets/c.js', 'x="sb_secret_abcdefghij0123"'],
    ['assets/d.js', pem], ['assets/e.js', 'if(t==="-----BEGIN PRIVATE KEY-----")parse()'], // kütüphane: gövdesiz başlık
    ['assets/f.js', 'x.startsWith("sb_secret_")'], ['assets/g.js', 'ph.init("phc_acik_posthog_0123456789abcdef")'], ['index.html', `<p>${KISA}</p>`],
  ];
  const b = paketGizliTara(dosyalar, g, ['phc_acik_posthog_0123456789abcdef']);
  assert.deepEqual(b, ["servis:API_KEY paketin assets/a.js'sında", "service_role JWT paketin assets/b.js'sında",
    "sb_secret_ anahtarı paketin assets/c.js'sında", "PEM özel anahtar paketin assets/d.js'sında"]);
  assert.ok(!b.join().includes(SIR), 'değer çıktıya girmez');
  assert.deepEqual(paketGizliTara([['a.js', 'temiz']], g), []);
  assert.deepEqual(bilinenGizliler(join(d, 'yok')), []);
});
