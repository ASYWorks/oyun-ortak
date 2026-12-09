// OO-4 (güvenlik 9 Ara): ortakKapi "zorunlu kurulum eksik" ve harnessModulu "harness modülü yok" dalları fail-closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ortakKapi, harnessModulu } from './ajan-kapisi.mjs';

test('ortakKapi: zorunlu oyunda kurulum eksikse kesin engel, gereken listesi boş (kurucu onayıyla geçilmez)', async () => {
  const d = mkdtempSync(join(tmpdir(), 'kd-'));
  try {
    spawnSync('git', ['-C', d, 'init', '-q']);
    const liste = join(d, 'liste.json');
    writeFileSync(liste, JSON.stringify({ oyunlar: [{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: { en_az: '1.1.3', ust_haric: '2.0.0' } }] }));
    let tetiklendi = false;
    const k = await ortakKapi(d, { liste, gerekenler: ['guvenlik-denetcisi'], tetik: () => { tetiklendi = true; return false; }, ad: 'göç' });
    assert.ok(k.kesin.some((s) => /engelleyici\.json yok/.test(s)));
    assert.ok(k.kesin.some((s) => /eklentisi .* etkin değil/.test(s)));
    assert.deepEqual(k.gerekenler, []);
    assert.equal(tetiklendi, false); // ONAY kayıtlarına hiç bakılmadan durur
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('harnessModulu: kök çözülemezse zorunluda sorun; kökte modül yoksa sorun (köprüye düşmez)', async () => {
  const d = mkdtempSync(join(tmpdir(), 'hm-'));
  try {
    assert.match((await harnessModulu({ kaynak: null, kok: d }, 'onay', true)).sorun, /kökü çözülemedi/);
    assert.match((await harnessModulu({ kaynak: 'oyun ayarı', kok: d }, 'onay', false)).sorun, /onay-kaydi\.mjs yok/);
    assert.match((await harnessModulu({ kaynak: 'oyun ayarı', kok: d }, 'onay', true)).sorun, /onay-kaydi\.mjs yok/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
