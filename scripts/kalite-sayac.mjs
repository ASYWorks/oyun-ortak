#!/usr/bin/env node
// Harness kalite sayacı (kurucu 30 Kasım): 1.0 öncesi taban ile sonrası karşılaştırma için haftalık sayılar.
//   node scripts/kalite-sayac.mjs [--hafta 6]
// Kaynaklar (yalnız okur): ~/.oyun-ortak/yayin-gunlugu.jsonl (yayınlar), oyun depolarının git geçmişi
// (geri alma ve düzeltme commit'leri), varsa oyunun .harness/onaylar.jsonl'si (ajan ONAY/RED).
// Ölçüler: yayın; 24 saat içinde aynı oyunun yeniden yayını (düzeltme yayını yaklaşığı); revert commit'i;
// mesajında düzelt/fix/geri al geçen commit; ajan RED sayısı; kurucu onayıyla geçilen kapı, türüne göre (yayın günlüğündeki
// yayın/göç/içerik satırlarının kurucuOnayiTur alanı; 1 Aralık öncesi türsüz satır "türsüz"). Canlıda bulunan hata ve
// kurucu düzeltmesi elle eklenir. Engelleyiciye geçiş için asıl ölçü yanlis-red (ajanın haksız RED oranı).
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';

const haftaSayisi = Number(process.argv[process.argv.indexOf('--hafta') + 1]) || 6;
const pazartesi = (d) => { const t = new Date(d); const g = (t.getUTCDay() + 6) % 7; t.setUTCHours(0, 0, 0, 0); t.setUTCDate(t.getUTCDate() - g); return t.toISOString().slice(0, 10); };
const tum = readFileSync(join(homedir(), '.oyun-ortak/yayin-gunlugu.jsonl'), 'utf8').trim().split('\n')
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((k) => k && !k.kuru);
const kayitlar = tum.filter((k) => k.sonuc === 'yayinda');

const TURLER = ['yanlis-red', 'risk-kabul', 'cita-degisikligi', 'kurulum-eksik', 'yikici-goc', 'türsüz'];
const tablo = {}; // hafta -> oyun -> sayılar
const al = (h, o) => ((tablo[h] ??= {})[o] ??= { yayin: 0, tekrar24: 0, revert: 0, duzelt: 0, red: 0, kural: 0, ...Object.fromEntries(TURLER.map((t) => [t, 0])) });
// ÖN-1 (harness 1.1, kurucu 5 Aralık): ONAY'dan sonra ortak kural değişti uyarısı yayını durdurmaz; ilk ay yayın başına sayılır.
for (const k of kayitlar) if ((k.ajanKapisi?.uyari ?? []).some((u) => String(u).startsWith('ortak kurallar ONAY')))
  al(pazartesi(k.zaman), basename(k.klasor || k.oyun || '?')).kural++;
// Kurucu onayı: her geçiş kendi yayın/göç/içerik satırında bir kez (sonuc:"olay" satırları bunun kopyası, sayılmaz).
for (const k of tum) if (k.kurucuOnayi && k.sonuc !== 'olay') al(pazartesi(k.zaman), basename(k.klasor || k.oyun || '?'))[TURLER.includes(k.kurucuOnayiTur) ? k.kurucuOnayiTur : 'türsüz']++;
const sonYayin = {};
for (const k of kayitlar.sort((a, b) => a.zaman.localeCompare(b.zaman))) {
  const o = basename(k.klasor || k.oyun || '?'); const h = pazartesi(k.zaman); al(h, o).yayin++;
  if (sonYayin[o] && Date.parse(k.zaman) - Date.parse(sonYayin[o]) < 864e5) al(h, o).tekrar24++;
  sonYayin[o] = k.zaman;
}
const klasorler = [...new Set(kayitlar.map((k) => k.klasor).filter(Boolean))];
const bas = new Date(Date.now() - haftaSayisi * 7 * 864e5).toISOString().slice(0, 10);
for (const kl of [...klasorler, 'C:\\Projeler\\oyunlar\\_ortak\\oyun-ortak']) {
  if (!existsSync(kl)) continue; const o = basename(kl);
  let log = '';
  try { log = execFileSync('git', ['-C', kl, 'log', `--since=${bas}`, '--format=%cI\t%s'], { encoding: 'utf8' }); } catch { continue; }
  for (const satir of log.split('\n').filter(Boolean)) {
    const [t, s] = satir.split('\t'); const h = pazartesi(t);
    if (/^revert|^Revert/.test(s)) al(h, o).revert++;
    else if (/düzelt|duzelt|\bfix|geri al/i.test(s)) al(h, o).duzelt++;
  }
  const ok = join(kl, '.harness/onaylar.jsonl');
  if (existsSync(ok)) for (const l of readFileSync(ok, 'utf8').trim().split('\n')) {
    try { const r = JSON.parse(l); if (/RED/.test(r.karar || '')) al(pazartesi(r.zaman), o).red++; } catch { /* bozuk satır */ }
  }
}
const haftalar = Object.keys(tablo).filter((h) => h >= pazartesi(bas)).sort();
console.log(`hafta | oyun | yayın | 24s içinde yeniden yayın | revert | düzeltme commit | ajan RED | kural değişti uyarısı | kurucu onayı: ${TURLER.join(' / ')}`);
for (const h of haftalar) for (const [o, s] of Object.entries(tablo[h]).sort())
  console.log(`${h} | ${o} | ${s.yayin} | ${s.tekrar24} | ${s.revert} | ${s.duzelt} | ${s.red} | ${s.kural} | ${TURLER.map((t) => s[t]).join(' / ')}`);
for (const h of haftalar) {
  const t = Object.values(tablo[h]).reduce((a, s) => { for (const k in s) a[k] = (a[k] || 0) + s[k]; return a; }, {});
  console.log(`TOPLAM ${h}: yayın ${t.yayin || 0}, yeniden yayın ${t.tekrar24 || 0}, revert ${t.revert || 0}, düzeltme ${t.duzelt || 0}, RED ${t.red || 0}, kural değişti ${t.kural || 0}, kurucu onayı ${TURLER.map((x) => `${x} ${t[x] || 0}`).join(', ')}`);
}
