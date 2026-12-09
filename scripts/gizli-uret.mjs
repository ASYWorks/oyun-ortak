#!/usr/bin/env node
// Gizli değer üretimi (kurucu 8 Aralık, Remzle içerik tuzu): ~/.oyun-ortak/<ad>.env dosyasına adı verilen anahtarları YALNIZ yoksa
// 32 baytlık rastgele değerle ekler. Değer hiçbir yere yazdırılmaz; var olan anahtara dokunulmaz. Dosya adları gizli-ile IZINLI listesiyle
// sınırlı (parola dosyası hariç). koru gizli dosyaya doğrudan yazmayı engeller; onaylı yol bu betiktir (oyun-ortak oturumu).
//   node scripts/gizli-uret.mjs <ad> <ANAHTAR>[,<ANAHTAR>...]
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { IZINLI, envOku } from './gizli-ile.mjs';
import { kilitAl } from './islem.mjs';

export function ekle(metin, anahtarlar, uret = () => randomBytes(32).toString('base64url')) {
  const var_ = envOku(metin), eklenen = [], vardi = [];
  let s = metin && !metin.endsWith('\n') ? metin + '\n' : metin || '';
  for (const k of anahtarlar) { if (k in var_) { vardi.push(k); continue; } s += `${k}=${uret(k)}\n`; eklenen.push(k); var_[k] = ''; } // aynı ad iki kez verilirse bir kez
  return { metin: s, eklenen, vardi };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/gizli-uret.mjs')) {
  const [ad, liste] = process.argv.slice(2), anahtarlar = (liste || '').split(',').filter(Boolean);
  if (!IZINLI.includes(ad) || ad === 'parola' || ad === 'servis-test' || !anahtarlar.length || anahtarlar.some((k) => !/^[A-Z][A-Z0-9_]{2,63}$/.test(k))) {
    console.error(`Kullanım: gizli-uret.mjs <ad> <ANAHTAR>[,...]  (ad: ${IZINLI.filter((x) => x !== 'parola' && x !== 'servis-test').join(', ')}; anahtar BÜYÜK_HARF)`); process.exit(2);
  }
  const klasor = process.env.GIZLI_URET_KLASOR || join(homedir(), '.oyun-ortak'), dosya = join(klasor, `${ad}.env`);
  mkdirSync(klasor, { recursive: true });
  // Eşzamanlı iki koşu birbirinin eklediğini silmesin (güvenlik 9 Ara D-3): oku–yaz–rename kilit altında.
  let kl; try { kl = kilitAl(`gizli-uret-${ad}`, { dizin: join(klasor, 'kilit') }); } catch (e) { console.error(`DUR: ${e.message}`); process.exit(1); }
  let r;
  try {
    r = ekle(existsSync(dosya) ? readFileSync(dosya, 'utf8') : '', anahtarlar);
    if (r.eklenen.length) { const g = `${dosya}.${process.pid}.tmp`; try { writeFileSync(g, r.metin, { mode: 0o600 }); renameSync(g, dosya); } finally { rmSync(g, { force: true }); } }
  } finally { kl.birak(); }
  console.log(`gizli-uret ${ad}: eklendi ${r.eklenen.join(', ') || '-'}; zaten vardı ${r.vardi.join(', ') || '-'} (değerler gösterilmez)`);
}
