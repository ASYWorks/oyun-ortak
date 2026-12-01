#!/usr/bin/env node
// Göçü oyun-test ya da oyun-canlı'ya gönderir; harness kuruluysa önce ajan kapısı (incelemeler 30 Kasım).
//   node scripts/goc-gonder.mjs test|canli [--kuru] [--kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik]
// 1) Sahte SEND_EMAIL_HOOK_SECRET ile `db push --dry-run` (config.toml biçimini denetler, push kullanmaz) → bekleyen göçler.
// 2) Kapı: guvenlik-denetcisi ONAY'ı her göçte; puan/lig/sıralama göçünde ayrıca puan-hakemi. ONAY kaydındaki ağaçtan
//    bu yana supabase/migrations değiştiyse ONAY geçersiz. Engel varsa durur; --kurucu-onayi ile geçilir ve günlüğe yazılır.
//    Harness kurulu değilse (.harness/engelleyici.json yok) uyarır ve geçer.
// 3) `db push --yes` (--kuru'da yapılmaz). Yerel test (`npm run test:sunucu`) bu betikten önce elle koşulur.
// 4) Yayın günlüğüne `tur:"goc"` satırı: gönderilen göç dosyalarının özeti ve commit (onay–paket bağı, 1 Aralık);
//    kurucu onayıyla geçildiyse olay .harness/olaylar.jsonl'e (scripts/onay-bagi.mjs).
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { GUNLUK, kurucuOnayiKullanimi, kurucuOnayiOku, olayYaz, ozet } from './onay-bagi.mjs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { denetle, harnessKokuBul, korumaDurumu, onceMiGit, oyunKimligi, tanimShaBul } from './ajan-kapisi.mjs';
import { kilitAl } from './islem.mjs';

const KOK = resolve(import.meta.dirname, '..');
const REF = { test: 'vbygbyurswjjmiqrhvmo', canli: 'qzxchutjzhyzzaoxzroh' };
const ONAY_KAYDI = resolve(KOK, '../harness/sablon/hooks/onay-kaydi.mjs');
const PUANLI = /puan|skor|score|league|leaderboard|sirala|sıralama|\brank|(^|[^a-z])lig/i;

/** Bekleyen göçlere göre gereken ajanlar (saf). */
export function gerekenAjanlar(gocler) {
  return ['guvenlik-denetcisi', ...(gocler.some((g) => PUANLI.test(g.ad) || PUANLI.test(g.icerik)) ? ['puan-hakemi'] : [])];
}

/** dry-run çıktısındaki göç dosya adları. */
export const bekleyenler = (cikti) => [...new Set([...cikti.matchAll(/\b(\d{4,}_[\w.-]+?\.sql)\b/g)].map((m) => m[1]))];

/** Gönderilen göçlerin özeti (yol: supabase/migrations/<ad>). */
export const gocOzeti = (kok, dosyalar) => ozet(dosyalar.map((ad) => [`supabase/migrations/${ad}`, readFileSync(join(kok, 'supabase/migrations', ad))]));

/** Göç dosyası başına sha256 ({ ad: özet }). */
export const dosyaOzetleri = (kok, adlar) => Object.fromEntries(adlar.map((ad) => [ad, createHash('sha256').update(readFileSync(join(kok, 'supabase/migrations', ad))).digest('hex')]));

/** Göç değişmezliği (saf, kurucu 1 Aralık): yayın günlüğündeki tur:"goc" satırlarında gönderilmiş kaydı olan ve içeriği
 *  şimdi farklı olan göç adları. satirlar: günlük satırları; simdi: dosyaOzetleri çıktısı. */
export function degisenGocler(satirlar, simdi) {
  const bilinen = {};
  for (const g of satirlar) if (g?.tur === 'goc' && g.dosyaOzet) Object.assign(bilinen, g.dosyaOzet);
  return Object.keys(simdi).filter((ad) => bilinen[ad] && bilinen[ad] !== simdi[ad]).sort();
}

/** Kapı (harness kurulu değilse ve korunan listede "zorunlu" değilse null). kok: depo kökü; dosyalar: bekleyen göç adları.
 *  kesin: zorunlu oyunda kurulum sorunu (kurucu onayıyla geçilmez); liste okunamazsa engel. */
export async function gocKapisi(kok, dosyalar, { liste } = {}) {
  const kd = korumaDurumu(kok, liste);
  if (kd.kesin.length || kd.engel.length) return { gerekenler: [], engel: kd.engel, kesin: kd.kesin, uyari: kd.uyari };
  if (!existsSync(join(kok, '.harness/engelleyici.json'))) return null;
  const gocler = dosyalar.map((ad) => {
    const y = join(kok, 'supabase/migrations', ad);
    return { ad, icerik: existsSync(y) ? readFileSync(y, 'utf8') : '' };
  });
  const gerekenler = gerekenAjanlar(gocler);
  const yol = join(kok, '.harness/onaylar.jsonl');
  const kayitlar = existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } }) : [];
  const { agacOzeti } = await import(pathToFileURL(ONAY_KAYDI).href);
  const simdi = agacOzeti(kok);
  const sonraTetikler = (k) => {
    if (!k.agac || !simdi) return true;
    const d = spawnSync('git', ['-C', kok, 'diff', '--name-only', k.agac, simdi, '--', 'supabase/migrations'], { encoding: 'utf8' });
    return d.status !== 0 || d.stdout.trim() !== '';
  };
  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const hk = harnessKokuBul(kok);
  const d = denetle({ gerekenler, engelleyici: gerekenler, kayitlar, ataMi: () => true, sonraTetikler,
    oyun: basename(resolve(kok)), tanimSha: (a) => tanimShaBul(a, hk.kok), onceMi: onceMiGit(git) });
  return { gerekenler, kesin: [], engel: d.engel, uyari: [...kd.uyari, ...hk.uyari, ...d.uyari] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const arg = process.argv.slice(2);
  const ref = REF[arg[0]];
  if (!ref) { console.error('kullanım: node scripts/goc-gonder.mjs test|canli [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]'); process.exit(2); }
  let kurucuOnayi;
  try { kurucuOnayi = kurucuOnayiOku(arg); } catch (e) { console.error(e.message); process.exit(2); }
  const kuruMu = arg.includes('--kuru');
  // Tek etkin işlem: oyun+ortam kilidi (kuru koşu kilit almaz).
  if (!kuruMu) {
    try { const kl = kilitAl(`${oyunKimligi(KOK)}-${arg[0]}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
    catch (e) { console.error('DUR: ' + e.message); process.exit(1); }
  }
  const env = { ...process.env, SEND_EMAIL_HOOK_SECRET: `v1,whsec_${randomBytes(32).toString('base64')}` };
  const supabase = (...a) => spawnSync('npx', ['supabase', ...a], { cwd: KOK, env, encoding: 'utf8', shell: process.platform === 'win32' });

  // 0) Gönderilmiş göç değişmez: düzeltme yeni göçle (kurucu 1 Aralık).
  const gocDizini = join(KOK, 'supabase/migrations');
  const simdi = dosyaOzetleri(KOK, readdirSync(gocDizini).filter((d) => d.endsWith('.sql')));
  const gunlukSatir = existsSync(GUNLUK) ? readFileSync(GUNLUK, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : [];
  const degisen = degisenGocler(gunlukSatir, simdi);
  if (degisen.length) { console.error(`DUR: yayınlanmış göç değişti; düzeltme yeni göçle: ${degisen.join(', ')}`); process.exit(1); }

  const bekleyenOku = () => {
    const kuru = supabase('db', 'push', `--remote=${ref}`, '--dry-run', '--yes');
    const cikti = (kuru.stdout || '') + (kuru.stderr || '');
    if (kuru.status !== 0) { console.error(cikti); process.exit(1); }
    return bekleyenler(cikti);
  };
  const dosyalar = bekleyenOku();
  if (!dosyalar.length) { console.log(`${arg[0]}: gönderilecek göç yok.`); process.exit(0); }
  console.log(`${arg[0]} (${ref}) bekleyen: ${dosyalar.join(', ')}`);

  const k = await gocKapisi(KOK, dosyalar);
  if (!k) console.log('UYARI: harness kurulu değil (.harness/engelleyici.json yok); ajan kapısı atlandı.');
  const commitTam = spawnSync('git', ['-C', KOK, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  if (k) {
    console.log(`▸ ajan kapısı: gereken ${k.gerekenler.join(', ')}`);
    for (const u of k.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
    if (k.kesin.length) { console.error(`DUR: ${k.kesin.join('; ')}. Kurucu onayıyla geçilmez: harness kurulumunu onar.`); process.exit(1); }
    if (k.engel.length && !kurucuOnayi) {
      console.error(`DUR: ${k.engel.join('; ')}. Ajanı çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür> ile gönder.`);
      process.exit(1);
    }
    const kullanim = k.engel.length && kurucuOnayiKullanimi({ gerekce: kurucuOnayi.gerekce, klasor: KOK, commit: commitTam });
    if (kullanim) { console.error('DUR: ' + kullanim); process.exit(1); }
    if (k.engel.length) console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${k.engel.join('; ')})`);
  }
  const paket = gocOzeti(KOK, dosyalar);
  // Göçler çalışma ağacından gider; commit'lenmemiş göç varsa commit kanıtı eksik kalır, günlüğe yazılır.
  const kirli = spawnSync('git', ['-C', KOK, 'status', '--porcelain', '--', 'supabase/migrations'], { encoding: 'utf8' }).stdout.trim() !== '';
  console.log(`▸ göç özeti ${paket.sha256.slice(0, 12)} (${commitTam.slice(0, 7)}${kirli ? ', UYARI: commit edilmemiş göç değişikliği var' : ''})`);
  if (kuruMu) { console.log('--kuru: push yapılmadı.'); process.exit(0); }
  const gecildi = k?.engel.length > 0;
  if (gecildi) console.log(`  olay: ${olayYaz({ klasor: KOK, kanal: 'goc-gonder', onay: kurucuOnayi, engel: k.engel, commit: commitTam, oyun: 'oyun-ortak', paket })}`);
  const r = spawnSync('npx', ['supabase', 'db', 'push', `--remote=${ref}`, '--yes'], { cwd: KOK, env, stdio: 'inherit', shell: process.platform === 'win32' });
  // Gönderilen her göçün özeti günlüğe (değişmezlik denetimi buradan okur). Hata olursa yine bekleyenler sorulur: uygulanmış olanlar yazılır.
  const kalan = r.status === 0 ? [] : bekleyenOku();
  const dosyaOzet = Object.fromEntries(dosyalar.filter((d) => !kalan.includes(d)).map((d) => [d, simdi[d]]));
  if (k) appendFileSync(join(KOK, '.harness/goc-gunlugu.jsonl'), JSON.stringify({ zaman: new Date().toISOString(), hedef: arg[0], dosyalar,
    gerekenler: k.gerekenler, engel: k.engel, kurucuOnayi: kurucuOnayi?.gerekce, sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
  appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KOK, oyun: 'oyun-ortak', tur: 'goc', hedef: arg[0],
    commit: commitTam.slice(0, 7), commitTam, kirli, dosyalar, dosyaOzet, paket, ajanKapisi: k && { gerekenler: k.gerekenler, engel: k.engel },
    ...(gecildi ? { kurucuOnayi: kurucuOnayi.gerekce, kurucuOnayiTur: kurucuOnayi.tur } : {}), sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
  process.exit(r.status ?? 1);
}
