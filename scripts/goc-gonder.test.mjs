import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { bekleyenler, gerekenAjanlar, gocKapisi } from './goc-gonder.mjs';

test('gereken ajanlar: her göçte güvenlik, puan/lig/sıralama göçünde puan-hakemi', () => {
  assert.deepEqual(gerekenAjanlar([{ ad: '8800_hesap.sql', icerik: 'alter table hesap add column x int;' }]), ['guvenlik-denetcisi']);
  assert.deepEqual(gerekenAjanlar([{ ad: '8800_x.sql', icerik: 'create function submit_score()' }]), ['guvenlik-denetcisi', 'puan-hakemi']);
  assert.deepEqual(gerekenAjanlar([{ ad: '8810_lig_kapisi.sql', icerik: '' }]), ['guvenlik-denetcisi', 'puan-hakemi']);
  assert.deepEqual(gerekenAjanlar([{ ad: '8800_x.sql', icerik: 'eligible religion' }]), ['guvenlik-denetcisi']);
});

test('dry-run çıktısından bekleyen göçler', () => {
  assert.deepEqual(bekleyenler('Would push these migrations:\n • 20261130080000_puan.sql\n • 8800_lig.sql\n'), ['20261130080000_puan.sql', '8800_lig.sql']);
  assert.deepEqual(bekleyenler('Remote database is up to date.'), []);
});

test('göç kapısı: engelleyici.json yok/bozuk → engel (fail-closed, v0.30.0); ONAY ağacından sonra göç değişirse geçersiz', async () => {
  const d = mkdtempSync(join(tmpdir(), 'goc-'));
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  mkdirSync(join(d, 'supabase/migrations'), { recursive: true });
  writeFileSync(join(d, 'supabase/migrations/8800_hesap.sql'), 'select 1;'); git('add', '.'); git('commit', '-qm', '1');
  const l = join(d, 'liste.json'); writeFileSync(l, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }] }));
  const gk = (dosyalar) => gocKapisi(d, dosyalar, { liste: l });
  let k = await gk(['8800_hesap.sql']);
  assert.equal(k.kurulumEksik, true); assert.match(k.engel[0], /engelleyici\.json yok ya da bozuk/);
  mkdirSync(join(d, '.harness'));
  writeFileSync(join(d, '.harness/engelleyici.json'), '{bozuk');
  assert.equal((await gk(['8800_hesap.sql'])).kurulumEksik, true);
  writeFileSync(join(d, '.harness/engelleyici.json'), JSON.stringify({ engelleyici: ['guvenlik-denetcisi', 'puan-hakemi'] }));
  k = await gk(['8800_hesap.sql']);
  assert.equal(k.kurulumEksik, undefined);
  assert.deepEqual(k.engel, ['guvenlik-denetcisi: kayıt yok']);
  const agac = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  const kayit = (o) => writeFileSync(join(d, '.harness/onaylar.jsonl'), JSON.stringify({ zaman: '2026-11-30T03:00:00Z', ajan: 'guvenlik-denetcisi', head: 'x', agac, kip: 'is', ...o }) + '\n');
  kayit({ karar: 'ONAY' });
  k = await gk(['8800_hesap.sql']);
  assert.deepEqual(k.engel, []);
  kayit({ karar: 'ONAY', kip: 'genel' });
  assert.deepEqual((await gk(['8800_hesap.sql'])).engel, ['guvenlik-denetcisi: kayıt yok']);
  kayit({ karar: 'ONAY' });
  writeFileSync(join(d, 'supabase/migrations/8800_hesap.sql'), 'select 2;');
  k = await gk(['8800_hesap.sql']);
  assert.match(k.engel[0], /ONAY sonrasında/);
});

test('göç değişmezliği: gönderilmiş göçün içeriği değiştiyse yakalanır', async () => {
  const { degisenGocler } = await import('./goc-gonder.mjs');
  const satirlar = [
    { tur: 'goc', sonuc: 'gonderildi', dosyaOzet: { '8800_a.sql': 'h1', '8810_b.sql': 'h2' } },
    { sonuc: 'yayinda', dosyaOzet: { '8820_c.sql': 'x' } }, // göç satırı değil
    { tur: 'goc', sonuc: 'hata', dosyaOzet: { '8830_d.sql': 'h4' } }, // hata satırında yalnız uygulanmış göçler
  ];
  assert.deepEqual(degisenGocler(satirlar, { '8800_a.sql': 'h1', '8810_b.sql': 'h2', '8820_c.sql': 'y', '8840_yeni.sql': 'z' }), []);
  assert.deepEqual(degisenGocler(satirlar, { '8800_a.sql': 'h1', '8810_b.sql': 'DEGISTI', '8830_d.sql': 'h5' }), ['8810_b.sql', '8830_d.sql']);
});
