#!/usr/bin/env node
// Korumalı kovaya ücretli içerik yükler (ortak çerçeve §5, ONIZLEME madde 8). Oyunun ürettiği parçalar kaynak klasördedir;
// her dosya `korumali/<onek>/<dosya>` yoluna yazılır (x-upsert), sonra geri indirilip sha256 denetlenir.
//   SUPABASE_URL=https://<ref>.supabase.co SERVIS=<servis anahtarı> node scripts/korumali-yukle.mjs <kaynak> <onek> --oyun <oyun-klasoru>
//     [--commit <c>] [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]
//   Örnek: ... node scripts/korumali-yukle.mjs C:/Projeler/oyunlar/sifre-burosu/korumali-cikti/bolum remzle/paket_tam/bolum --oyun C:/Projeler/oyunlar/sifre-burosu
// Onay–paket bağı (1 Aralık): oyunda harness kuruluysa icerik-denetci ONAY'ı (yüklenen commit'in atasında) aranır; engelleyiciyse
// ve yoksa --kurucu-onayi + --tur ister. Yüklemeden sonra yayın günlüğüne tur:"icerik" satırı: içerik özeti, kaynak commit
// (--commit, yoksa oyun klasörünün HEAD'i; HEAD olmalı), sonuc yuklendi|hata. Kaynak oyun deposunun içinde olmalı, izlenen
// dosyalarda ağaç temiz olmalı; izlenen dosya commit'ten okunur, izlenmeyen (üretilmiş) dosya varsa günlüğe uretilmis:true. --kuru: kapı ve özet, yükleme ve günlük yok.
// Kaynakta surum.json varsa ({"<dosya>": "<sha256>"} ya da {dosyalar: {...}}) indirilen her dosya ona göre de denetlenir.
// İçerik doğrulama (SK-1, v0.30.5): harness icerik-dogrula [engel] bulursa durur (yalnız --tur risk-kabul geçer); tür yoksa atlanır.
// Servis anahtarı ekrana yazılmaz.
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { icerikDogrulaKapisi, icerikGunlugu, icerikKapisi, icerikOku, olayYaz, ozet, uretilmisKapisi } from './onay-bagi.mjs';
import { REF, harnessKokuBul, oyunKimligi } from './ajan-kapisi.mjs';
import { islemKimligi, kilitAl } from './islem.mjs';

const arg = process.argv.slice(2);
const deger = (b) => (arg.indexOf(b) >= 0 ? arg[arg.indexOf(b) + 1] : undefined);
const [kaynak, onek] = arg.filter((a, i) => !a.startsWith('--') && !['--oyun', '--commit', '--kurucu-onayi', '--tur'].includes(arg[i - 1]));
const kuru = arg.includes('--kuru');
const oyun = deger('--oyun') && resolve(deger('--oyun'));
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SERVIS;
if (!kaynak || !onek || !oyun || !/^[a-z]+\/[a-z0-9_]+(\/[a-z0-9_-]+)*$/.test(onek)) throw new Error('kullanım: korumali-yukle.mjs <kaynak> <oyun/hak[/alt]> --oyun <oyun-klasoru> [--commit <c>] [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]');
if (!kuru && (!URL_ || !KEY)) throw new Error('SUPABASE_URL ve SERVIS gerekli');

const sha = (b) => createHash('sha256').update(b).digest('hex');
// .json ve .txt (BG paketleri D<n>.txt, 6 Aralık). Başka uzantı yüklenmez.
const dosyalar = readdirSync(kaynak).filter((d) => /\.(json|txt)$/.test(d)).sort();
if (!dosyalar.length) { console.error(`DURDU: ${kaynak} içinde yüklenecek .json/.txt dosyası yok`); process.exit(1); }
const turu = (d) => (d.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'application/json');
let g, oku;
try {
  g = await icerikKapisi({ klasor: oyun, commit: deger('--commit') ?? 'HEAD', arg });
  // Kaynak oyun deposunun içinde, commit HEAD, ağaç temiz; izlenen dosya commit'ten, izlenmeyen (üretilmiş) çalışma ağacından.
  oku = await icerikOku({ klasor: oyun, commitTam: g.commitTam, yollar: dosyalar.map((d) => join(resolve(kaynak), d)) });
} catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
const veriler = Object.fromEntries(dosyalar.map((d, i) => [d, oku.ciftler[i][1]])); // yüklenen bayt yalnız buradan
let beklenen = {};
try { const s = JSON.parse(veriler['surum.json'].toString('utf8')); beklenen = s.dosyalar ?? s.parcalar ?? s; } catch { /* surum.json yok */ }
// surum.json anahtarı dosya adı ya da onunla biten yol (ör. 'bolum/morse-1.json'); değer özet ya da {sha256}.
const beklenenOzet = (d) => { const k = Object.keys(beklenen).find((x) => x === d || x.endsWith('/' + d)); const v = k && beklenen[k]; return typeof v === 'string' ? v : v?.sha256; };
const toplam = dosyalar.reduce((a, d) => a + veriler[d].length, 0);
const paket = ozet(dosyalar.map((d) => [d, veriler[d]]));
// Üretilmiş içerik: icerik-denetci ONAY'ındaki icerik_ozet bu paketle eşleşmeli (v0.30.0).
try { g = uretilmisKapisi(g, { klasor: oyun, oyun: oyunKimligi(oyun), uretilmis: oku.uretilmis, ozetler: [paket.sha256],
  dosyaOzetleri: oku.ciftler.filter(([y]) => oku.uretilenler.includes(y)).map(([, b]) => createHash('sha256').update(b).digest('hex')), arg }); }
catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
// İçerik doğrulama (SK-1, v0.30.5): harness icerik-dogrula [engel] bulursa durur; yalnız --kurucu-onayi … --tur risk-kabul geçer.
try {
  const d = icerikDogrulaKapisi(g, { klasor: oyun, harnessKok: harnessKokuBul(oyun).kok, arg });
  g = d.g;
  if (d.sonuc.not) console.log(`  ${d.sonuc.not}`);
  for (const u of d.sonuc.uyari.slice(0, 20)) console.log(`  ${u}`);
  if (d.sonuc.durum === 'temiz') console.log(`  icerik-dogrula: temiz (${d.sonuc.tur})`);
} catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
console.log(`${dosyalar.length} dosya, ${(toplam / 1048576).toFixed(1)} MB → korumali/${onek}/ (özet ${paket.sha256.slice(0, 12)}, ${g.commitTam.slice(0, 7)})`);
if (!g.ajanKapisi) console.log('UYARI: harness kurulu değil; ajan kapısı atlandı.');
else for (const u of g.ajanKapisi.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
if (g.kurucuOnayi) console.log(`  kurucu onayıyla geçildi (${g.kurucuOnayi.tur}): ${g.kurucuOnayi.gerekce}`);
if (kuru) { console.log('KURU: yükleme yok.'); process.exit(0); }
// Tek etkin işlem: oyun+ortam kilidi (ortam proje ref'inden; yayinla/goc-gonder/icerik-yukle ile aynı ad).
{
  const ref = new URL(URL_).hostname.split('.')[0];
  // Güvenlik 9 Ara: servis anahtarı yalnız tam oyun-test ya da oyun-canli adresine gider (REF tek kaynak, prototip anahtarı yok).
  const ortam = Object.keys(REF).find((k) => REF[k] === ref);
  if (!ortam || new URL(URL_).origin !== `https://${ref}.supabase.co`) { console.error(`DURDU: SUPABASE_URL oyun-test ya da oyun-canli değil (${ref})`); process.exit(1); }
  try { const kl = kilitAl(`${oyunKimligi(oyun)}-${ortam}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
  catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
}
// Kurucu onayı olayı yayinla ile aynı (v0.30.4): oyun kimliği (önek değil), tek işlem kimliği olaya ve günlük satırına; karar_id
// başka işlemde kullanılmışsa durur.
const islem = islemKimligi();
if (g.kurucuOnayi) {
  try { console.log(`  olay: ${olayYaz({ klasor: oyun, kanal: `korumali-yukle:${onek}`, onay: g.kurucuOnayi, engel: g.ajanKapisi.engel, commit: g.commitTam, oyun: oyunKimligi(oyun), paket, islem })}`); }
  catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
}

const h = { apikey: KEY, Authorization: `Bearer ${KEY}` };
let yuklenen = 0, hatali = [];
for (const d of dosyalar) {
  const veri = veriler[d];
  const yol = `${onek}/${d}`;
  let r;
  for (let deneme = 0; deneme < 3; deneme++) {
    r = await fetch(`${URL_}/storage/v1/object/korumali/${yol}`, { method: 'POST', headers: { ...h, 'Content-Type': turu(yol), 'x-upsert': 'true' }, body: veri });
    if (r.ok) break;
    await new Promise((s) => setTimeout(s, 1000 * (deneme + 1)));
  }
  if (!r.ok) { hatali.push(`${d}: yükleme ${r.status} ${(await r.text()).slice(0, 120)}`); continue; }
  const geri = Buffer.from(await (await fetch(`${URL_}/storage/v1/object/korumali/${yol}`, { headers: h })).arrayBuffer());
  const ozet = sha(geri);
  if (ozet !== sha(veri)) hatali.push(`${d}: indirilen yerelden farklı`);
  else if (d !== 'surum.json' && beklenenOzet(d) && beklenenOzet(d) !== ozet) hatali.push(`${d}: surum.json özetiyle uyuşmuyor`);
  else yuklenen++;
}
console.log(`yüklenen ve doğrulanan: ${yuklenen}/${dosyalar.length}`);
icerikGunlugu({ klasor: oyun, commitTam: g.commitTam, islem, oyun: oyunKimligi(oyun), kanal: 'korumali-yukle', hedef: `korumali/${onek}`, ref: new URL(URL_).hostname.split('.')[0], paket, uretilmis: oku.uretilmis, kapi: g, sonuc: hatali.length ? 'hata' : 'yuklendi' });
if (hatali.length) { console.log('SORUNLU:\n- ' + hatali.join('\n- ')); process.exit(1); }
