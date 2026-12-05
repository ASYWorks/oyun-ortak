// gizli-ile.mjs: ayrıştırma ve maskeleme (gerçek gizli dosya okunmaz).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { akisMaskesi, bilinenGizliler, envOku, maskeleyici, paketGizliTara, parolaOku } from './gizli-ile.mjs';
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

test('GUV-8 akış maskesi: parça sınırında bölünen değer ve JSON/base64 biçimi çıkmaz; geri kalan metin aynen', () => {
  const SIR = 'sahte/gizli"deger-0123';
  const metin = `a=${SIR} b=${JSON.stringify(SIR)} c=${Buffer.from('xx' + SIR).toString('base64')} son`;
  for (let i = 1; i < metin.length; i++) {
    let out = '';
    const m = akisMaskesi([SIR, '42'], (t) => { out += t; });
    for (let j = 0; j < metin.length; j += i) m.yaz(metin.slice(j, j + i));
    m.bitir();
    assert.ok(!out.includes(SIR) && !out.includes('gizli\\"deger') && !out.includes(Buffer.from('xx' + SIR).toString('base64').slice(4, 20)), `parça ${i}: ${out}`);
    assert.ok(out.startsWith('a=[GİZLİ] b="') && out.endsWith(' son'), out);
  }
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
  // Güvenlik 2 Aralık: JSON-kaçışlı ve base64 biçimi de bulunur (base64 başka baytların ortasında da); iletide değer yok.
  const KAC = 'sahte/gizli"deger-0123456789abcdef';
  const gk = [{ ad: 'servis:KAC', deger: KAC }];
  const kacis = JSON.stringify(KAC).slice(1, -1);
  for (const [ad, icerik] of [['j.js', `x="${kacis}"`], ['s.js', `x="${kacis.replaceAll('/', '\\/')}"`],
    ...[0, 1, 2].map((o) => [`b${o}.js`, `x="${Buffer.concat([Buffer.from('ab'.slice(0, o)), Buffer.from(KAC), Buffer.from('zz')]).toString('base64')}"`])]) {
    const bk = paketGizliTara([[ad, icerik]], gk);
    assert.deepEqual(bk, [`servis:KAC paketin ${ad}'sında`], ad);
    assert.ok(!bk.join().includes(KAC) && !bk.join().includes(kacis));
  }
  assert.deepEqual(paketGizliTara([['t.js', `x="${Buffer.from('baska-bir-deger-0123456789').toString('base64')}"`]], gk), []);
  assert.deepEqual(bilinenGizliler(join(d, 'yok')), []);
  // Açık ad listesi (kod gözden geçirme 2 Aralık): adı ANON/PUBLIC olmayan açık değerler (URL/host) taranmaz; dosyaya özgü ad da olur.
  const a = mkdtempSync(join(tmpdir(), 'acik-'));
  writeFileSync(join(a, 'canli.env'), 'SUPABASE_URL=https://sahte-proje.supabase.co\nOZEL_ADRES=https://sahte-adres.example.com\nGIZLI=sahte-gizli-0123456789abcdef\n');
  assert.deepEqual(bilinenGizliler(a).map((x) => x.ad).sort(), ['canli:GIZLI', 'canli:OZEL_ADRES']);
  assert.deepEqual(bilinenGizliler(a, ['canli:OZEL_ADRES']).map((x) => x.ad).sort(), ['canli:GIZLI', 'canli:SUPABASE_URL']);
  assert.deepEqual(bilinenGizliler(a, ['baska:OZEL_ADRES', 'SUPABASE_URL']).map((x) => x.ad).sort(), ['canli:GIZLI', 'canli:OZEL_ADRES']);
});
