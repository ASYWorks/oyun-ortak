#!/usr/bin/env node
// Kapı dışı içerik yüklemesi (günlük içerik vb.) için genel sarmalayıcı (onay–paket bağı, kurucu 1 Aralık).
//   node C:/Projeler/oyunlar/_ortak/oyun-ortak/scripts/icerik-yukle.mjs <oyun-klasoru> <commit> --rpc <ad> --dosya <json> --ref test|canli
//     [--parca <n>] [--kuru] [--kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik]
// 1) Kapı: oyunda harness kuruluysa icerik-denetci ONAY'ı (yüklenen commit'in atasında, sonrasında alanı değişmemiş);
//    engelleyiciyse ve yoksa durur, kurucu onayı + tür ile geçilir (olay .harness/olaylar.jsonl'e).
// 2) İçerik onaylı commit'e bağlı: --dosya oyun deposunun içinde olmalı, <commit> HEAD olmalı, izlenen dosyalarda ağaç temiz
//    olmalı; izlenen dosya `git show <commit>:<yol>` ile okunur, izlenmeyen (üretilmiş) dosya günlüğe uretilmis:true.
//    Özet: okunan içeriğin SHA-256'sı (scripts/onay-bagi.mjs ozet).
// 3) RPC: POST /rest/v1/rpc/<ad>, gövde --dosya'daki JSON. --parca <n>: gövdedeki tek dizi alanı n'lik parçalara bölünür
//    (PostgREST zaman aşımına karşı; öbür alanlar her parçada aynen). Servis anahtarı `supabase projects api-keys` ile belleğe
//    alınır, ekrana ve dosyaya yazılmaz.
// 2b) İçerik doğrulama (SK-1): harness paketler/oyun/bin/icerik-dogrula.mjs (oyunun harness kökünden); [engel] varsa durur,
//    yalnız --kurucu-onayi … --tur risk-kabul geçer; tür tanımı yoksa atlanır (günlükte icerik_dogrula.durum: atlandi).
// 4) Yayın günlüğüne tur:"icerik" satırı (özet, kaynak commit, ref, sonuc yuklendi|hata). --kuru: yalnız 1 ve 2 (ve 2b).
// Yineleme (v0.30.0): aynı oyun, rpc, ref ve içerik özetiyle daha önce "yuklendi" biten yükleme varsa atlanır.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUNLUK, icerikDogrulaKapisi, icerikGunlugu, icerikKapisi, icerikOku, olayYaz, ozet, uretilmisKapisi } from './onay-bagi.mjs';
import { harnessKokuBul, oyunKimligi } from './ajan-kapisi.mjs';
import { islemKimligi, jsonl, kilitAl } from './islem.mjs';

const ORTAK = resolve(import.meta.dirname, '..');
const REF = { test: 'vbygbyurswjjmiqrhvmo', canli: 'qzxchutjzhyzzaoxzroh' };

/** Gövdeyi parçalara böler (saf): n yoksa tek parça; varsa tek dizi alanı n'lik dilimlere. */
export function parcala(govde, n) {
  if (!n) return [govde];
  const diziler = Object.keys(govde).filter((k) => Array.isArray(govde[k]));
  if (diziler.length !== 1) throw new Error(`--parca için gövdede tek dizi alanı olmalı, bulunan: ${diziler.join(', ') || 'yok'}`);
  const [k] = diziler, sonuc = [];
  for (let i = 0; i < govde[k].length; i += n) sonuc.push({ ...govde, [k]: govde[k].slice(i, i + n) });
  return sonuc.length ? sonuc : [govde];
}

/** Aynı içeriğin önceki başarılı yüklemesi (saf): günlük satırları içinde eşleşen ilk tur:"icerik" satırı ya da undefined. */
export const oncekiYukleme = (satirlar, { klasor, hedef, ref, sha256 }) => satirlar.find((s) => s.tur === 'icerik' && s.kanal === 'icerik-yukle'
  && s.sonuc === 'yuklendi' && s.hedef === hedef && s.ref === ref && s.paket?.sha256 === sha256
  && String(s.klasor ?? '').toLowerCase() === resolve(klasor).toLowerCase());

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const arg = process.argv.slice(2);
  const deger = (b) => (arg.indexOf(b) >= 0 ? arg[arg.indexOf(b) + 1] : undefined);
  const [klasorArg, commit] = arg.filter((a, i) => !a.startsWith('--') && !['--rpc', '--dosya', '--ref', '--parca', '--kurucu-onayi', '--tur'].includes(arg[i - 1]));
  const rpc = deger('--rpc'), dosya = deger('--dosya'), refAd = deger('--ref'), parca = Number(deger('--parca')) || 0;
  if (!klasorArg || !commit || !/^[a-z0-9_]+$/.test(rpc ?? '') || !dosya || !REF[refAd]) {
    console.error('kullanım: icerik-yukle.mjs <oyun-klasoru> <commit> --rpc <ad> --dosya <json> --ref test|canli [--parca <n>] [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]');
    process.exit(2);
  }
  const klasor = resolve(klasorArg), ref = REF[refAd];
  let g, oku;
  try {
    g = await icerikKapisi({ klasor, commit, arg });
    oku = await icerikOku({ klasor, commitTam: g.commitTam, yollar: [dosya] });
  } catch (e) { console.error('DURDU: ' + e.message); process.exit(e.message.startsWith('--') ? 2 : 1); }
  const [[dosyaYolu, ham]] = oku.ciftler;
  const govde = JSON.parse(ham);
  const paket = ozet([[dosyaYolu, ham]]);
  // Üretilmiş içerik: icerik-denetci ONAY'ındaki icerik_ozet bu içerikle eşleşmeli (v0.30.0).
  try { g = uretilmisKapisi(g, { klasor, oyun: oyunKimligi(klasor), uretilmis: oku.uretilmis, ozetler: [paket.sha256, createHash('sha256').update(ham).digest('hex')], arg }); }
  catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
  // İçerik doğrulama (SK-1, v0.30.5): harness icerik-dogrula [engel] bulursa durur; yalnız --kurucu-onayi … --tur risk-kabul geçer.
  try {
    const d = icerikDogrulaKapisi(g, { klasor, harnessKok: harnessKokuBul(klasor).kok, arg });
    g = d.g;
    if (d.sonuc.not) console.log(`  ${d.sonuc.not}`);
    for (const u of d.sonuc.uyari.slice(0, 20)) console.log(`  ${u}`);
    if (d.sonuc.durum === 'temiz') console.log(`  icerik-dogrula: temiz (${d.sonuc.tur})`);
  } catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
  if (oku.uretilmis) console.log(`  ${dosyaYolu} git'te izlenmiyor (üretilmiş çıktı): ağaç temiz ve HEAD = ${g.commitTam.slice(0, 7)} olduğu için kabul`);
  const parcalar = parcala(govde, parca);
  console.log(`▸ ${basename(klasor)} ${g.commitTam.slice(0, 7)} → ${refAd} rpc/${rpc}: ${parcalar.length} parça, özet ${paket.sha256.slice(0, 12)}`);
  if (!g.ajanKapisi) console.log('UYARI: harness kurulu değil; ajan kapısı atlandı.');
  else for (const u of g.ajanKapisi.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
  if (g.kurucuOnayi) console.log(`  kurucu onayıyla geçildi (${g.kurucuOnayi.tur}): ${g.kurucuOnayi.gerekce}`);
  if (arg.includes('--kuru')) { console.log('KURU: kapı ve özet tamam, yükleme yok.'); process.exit(0); }
  // Tek etkin işlem: oyun+ortam kilidi (yayinla ve goc-gonder ile aynı ad).
  try { const kl = kilitAl(`${oyunKimligi(klasor)}-${refAd}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
  catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
  const onceki = oncekiYukleme(jsonl(GUNLUK), { klasor, hedef: `rpc/${rpc}`, ref: refAd, sha256: paket.sha256 });
  if (onceki) { console.log(`✔ aynı içerik (${paket.sha256.slice(0, 12)}) ${onceki.zaman} tarihinde ${refAd} rpc/${rpc}'e yüklenmiş; yinelenmedi.`); process.exit(0); }
  // Kurucu onayı olayı yayinla ile aynı (v0.30.4): tek işlem kimliği olaya ve günlük satırına; karar_id başka işlemde kullanılmışsa durur.
  const islem = islemKimligi();
  if (g.kurucuOnayi) {
    try { console.log(`  olay: ${olayYaz({ klasor, kanal: `icerik-yukle:${refAd}:rpc/${rpc}`, onay: g.kurucuOnayi, engel: g.ajanKapisi.engel, commit: g.commitTam, oyun: oyunKimligi(klasor), paket, islem })}`); }
    catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
  }

  const k = spawnSync(`npx --prefix "${ORTAK}" supabase projects api-keys --project-ref ${ref} -o json`, { cwd: tmpdir(), shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let anahtar;
  try { anahtar = JSON.parse(k.stdout.slice(k.stdout.search(/^\[/m))).find((x) => x.name === 'service_role')?.api_key; } catch { /* ileti gizli parça taşımasın */ }
  if (!anahtar) { console.error('DURDU: servis anahtarı alınamadı'); process.exit(1); }
  const yanitlar = [];
  let hata = null;
  for (const [i, p] of parcalar.entries()) {
    const r = await fetch(`https://${ref}.supabase.co/rest/v1/rpc/${rpc}`, {
      method: 'POST', headers: { apikey: anahtar, authorization: `Bearer ${anahtar}`, 'content-type': 'application/json' }, body: JSON.stringify(p),
    });
    const t = await r.text();
    if (!r.ok) { hata = `parça ${i + 1}/${parcalar.length}: ${r.status} ${t.slice(0, 300)}`; break; }
    yanitlar.push(t.slice(0, 300));
  }
  icerikGunlugu({ klasor, commitTam: g.commitTam, islem, oyun: oyunKimligi(klasor), kanal: 'icerik-yukle', hedef: `rpc/${rpc}`, ref: refAd, paket, uretilmis: oku.uretilmis, kapi: g, sonuc: hata ? 'hata' : 'yuklendi' });
  if (hata) { console.error('HATA ' + hata); process.exit(1); }
  console.log(`✔ ${refAd}: ${parcalar.length} parça yüklendi; son yanıt ${yanitlar.at(-1)}`);
}
