#!/usr/bin/env node
// Test projesi servis anahtarını stdin'den alıp ~/.oyun-ortak/servis-test.env'e kaydeder (OO-8; kurucu 9 Ara "harness'a sor" → harness (a)).
// Yalnız TEST projesi: girdi `supabase projects api-keys -o json` çıktısıdır; service_role JWT'sinin ref'i REF.test değilse ya da rolü
// service_role değilse durur (canlı anahtar buraya kaydedilemez). Değer hiçbir yere yazdırılmaz; dosyada anahtar varsa dokunulmaz.
//   npx supabase projects api-keys --project-ref <test> -o json | node scripts/gizli-kaydet.mjs
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { REF } from './ajan-kapisi.mjs';
import { ekle } from './gizli-uret.mjs';
import { kilitAl } from './islem.mjs';

export const AD = 'servis-test';

// api-keys JSON'undan test service_role anahtarını seçer; uymazsa Error (iletide değer yok).
export function testAnahtari(girdi) {
  let liste; try { liste = JSON.parse(girdi); } catch { throw new Error('girdi JSON değil'); }
  const k = Array.isArray(liste) ? liste.find((x) => x?.name === 'service_role')?.api_key : undefined;
  if (typeof k !== 'string') throw new Error('service_role anahtarı yok');
  const p = k.split('.');
  let yuk; try { yuk = p.length === 3 && JSON.parse(Buffer.from(p[1], 'base64url').toString('utf8')); } catch { yuk = null; }
  if (!yuk || yuk.role !== 'service_role') throw new Error('anahtar service_role JWT değil');
  if (yuk.ref !== REF.test) throw new Error(`anahtar test projesine ait değil (ref ${yuk.ref === REF.canli ? 'CANLI' : 'bilinmiyor'})`);
  return k;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/gizli-kaydet.mjs')) {
  let k;
  try { k = testAnahtari(readFileSync(0, 'utf8')); } catch (e) { console.error(`DUR: ${e.message}`); process.exit(2); }
  const deger = { SUPABASE_URL: `https://${REF.test}.supabase.co`, SUPABASE_SERVICE_ROLE_KEY: k };
  const klasor = process.env.GIZLI_URET_KLASOR || join(homedir(), '.oyun-ortak'), dosya = join(klasor, `${AD}.env`);
  mkdirSync(klasor, { recursive: true });
  let kl; try { kl = kilitAl(`gizli-uret-${AD}`, { dizin: join(klasor, 'kilit') }); } catch (e) { console.error(`DUR: ${e.message}`); process.exit(1); }
  let r;
  try {
    r = ekle(existsSync(dosya) ? readFileSync(dosya, 'utf8') : '', Object.keys(deger), (a) => deger[a]);
    if (r.eklenen.length) { const g = `${dosya}.${process.pid}.tmp`; writeFileSync(g, r.metin, { mode: 0o600 }); renameSync(g, dosya); }
  } finally { kl.birak(); }
  console.log(`gizli-kaydet ${AD}: eklendi ${r.eklenen.join(', ') || '-'}; zaten vardı ${r.vardi.join(', ') || '-'} (değerler gösterilmez)`);
}
