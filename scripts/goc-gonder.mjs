#!/usr/bin/env node
// Göçü oyun-test ya da oyun-canlı'ya gönderir; harness kuruluysa önce ajan kapısı (incelemeler 30 Kasım).
//   node scripts/goc-gonder.mjs test|canli [--kuru] [--kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik|yikici-goc]
// 1) Sahte SEND_EMAIL_HOOK_SECRET ile `db push --dry-run` (config.toml biçimini denetler, push kullanmaz) → bekleyen göçler.
// 2) Kapı: guvenlik-denetcisi ONAY'ı her göçte; puan/lig/sıralama göçünde ayrıca puan-hakemi. ONAY kaydındaki ağaçtan
//    bu yana supabase/migrations değiştiyse ONAY geçersiz. Engel varsa durur; --kurucu-onayi ile geçilir ve günlüğe yazılır.
//    Fail-closed (v0.30.0): .harness/engelleyici.json yoksa ya da bozuksa engel; yalnız --kurucu-onayi ... --tur kurulum-eksik geçer.
// 2b) Yıkıcı ifade taraması (kurucu 2 Aralık): DROP/TRUNCATE/DELETE FROM/RENAME bulunursa canlıda durur, yalnız
//    --kurucu-onayi ... --tur yikici-goc geçer (olay, karar_id tek kullanımlık); testte uyarı. Aynı dosyada yeniden yaratılan
//    işlev/politika/tetik/görünüm/dizin DROP'u uyarı. yikici-goc ajan engelini geçmez (önce ONAY al).
// 2c) Canlıda push'tan hemen önce yedek (scripts/yedek.sh canli); başarısızsa durur. Son geçerli yedek YEDEK_DK dakikadan
//    yeniyse yeniden alınmaz. --kuru yedek almaz, yalnız "alınacak" yazar.
// 3) `db push --yes` (--kuru'da yapılmaz). Yerel test (`npm run test:sunucu`) bu betikten önce elle koşulur.
// 4) Yayın günlüğüne `tur:"goc"` satırı: gönderilen göç dosyalarının özeti ve commit (onay–paket bağı, 1 Aralık);
//    kurucu onayıyla geçildiyse olay .harness/olaylar.jsonl'e (scripts/onay-bagi.mjs).
// Yarım işlem (v0.30.0): push'tan önce tur:"goc-ilerleme" satırı (islem, dosyalar, dosyaOzet). Süreç kapanış satırı yazmadan
//    öldüyse sonraki çalıştırma `db push --dry-run` ile bakar: artık bekleyenlerde olmayan göç uygulanmıştır, kanıtıyla
//    tur:"goc" satırı yazılır (toparlama:true) ve yinelenmez; hâlâ bekleyenler aynı işlem kimliğiyle yeniden denenir.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { GOC_TURLERI, GUNLUK, kurucuOnayiOku, olayYaz, ozet } from './onay-bagi.mjs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { denetle, harnessKokuBul, harnessModulu, korumaDurumu, onceMiGit, oyunKimligi, tanimShaBul } from './ajan-kapisi.mjs';
import { islemKimligi, jsonl, kilitAl } from './islem.mjs';

const KOK = resolve(import.meta.dirname, '..');
const REF = { test: 'vbygbyurswjjmiqrhvmo', canli: 'qzxchutjzhyzzaoxzroh' };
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

/** Yarım göç işlemi (saf): hedefe ait, kapanış (tur:"goc") satırı olmayan son tur:"goc-ilerleme" satırı ya da null. */
export function gocYarim(satirlar, kok, hedef) {
  const kl = resolve(kok).toLowerCase();
  const bizim = satirlar.filter((s) => s?.islem && s.hedef === hedef && String(s.klasor ?? '').toLowerCase() === kl);
  const son = bizim.filter((s) => s.tur === 'goc-ilerleme').at(-1);
  return son && !bizim.some((s) => s.tur === 'goc' && s.islem === son.islem) ? son : null;
}

/** Yarım işlemin karar tablosu (saf): bekleyen = şimdiki dry-run listesi. uygulanan: yarım işlemin artık bekleyenlerde
 *  olmayan göçleri (uygulanmış; yinelenmez, kanıtla kaydedilir); kalan: hâlâ bekleyenler (aynı işlem kimliğiyle yeniden denenir). */
export const gocToparla = (yarim, bekleyen) => ({
  uygulanan: yarim.dosyalar.filter((d) => !bekleyen.includes(d)),
  kalan: yarim.dosyalar.filter((d) => bekleyen.includes(d)),
});

// ── Yıkıcı ifade taraması (kurucu 2 Aralık, son inceleme kararı madde 1a) ──
// Yorum (-- ve iç içe /* */) atılır. Dize: üst düzeyde atılır (comment on ... is '...' gibi metin tetiklemesin); ama işlev çağrısı
// argümanıysa (önünde '(' ya da ',': cron.schedule('..', '..', 'delete ...')) ve $$ gövdesi içindeyse (execute format('drop ...'))
// içeriği taranır: dinamik SQL kaçmasın. $etiket$ gövdeleri SQL olarak taranır. Satır numaraları korunur.
// ponytail: sözcük taraması, ayrıştırıcı değil; yanlış pozitif (işlev gövdesindeki çalışma zamanı DELETE'i de sayılır) kurucu onayına düşer.
export function sqlTemizle(sql) {
  let o = '', i = 0;
  const n = sql.length, etiket = [];
  const bos = (s) => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = sql[i];
    if (sql.startsWith('--', i)) { const j = sql.indexOf('\n', i); const e = j < 0 ? n : j; o += bos(sql.slice(i, e)); i = e; continue; }
    if (sql.startsWith('/*', i)) {
      let d = 0, j = i;
      do { if (sql.startsWith('/*', j)) { d++; j += 2; } else if (sql.startsWith('*/', j)) { d--; j += 2; } else j++; } while (d > 0 && j < n);
      o += bos(sql.slice(i, j)); i = j; continue;
    }
    if (c === "'" || c === '"') {
      const kacis = c === "'" && /(^|\W)[eE]$/.test(sql.slice(Math.max(0, i - 2), i)); // E'..' dizesinde \' kaçışı
      let j = i + 1;
      while (j < n) {
        if (kacis && sql[j] === '\\') j += 2;
        else if (sql[j] === c) { if (sql[j + 1] === c) j += 2; else break; }
        else j++;
      }
      const parca = sql.slice(i, j + 1);
      let k = o.length - 1; while (k >= 0 && /\s/.test(o[k])) k--;
      const tara = c === '"' || etiket.length > 0 || o[k] === '(' || o[k] === ',';
      o += tara ? parca : bos(parca); i = j + 1; continue;
    }
    if (c === '$') {
      const m = /^\$(?:[A-Za-z_]\w*)?\$/.exec(sql.slice(i, i + 64));
      if (m) { if (etiket.at(-1) === m[0]) etiket.pop(); else etiket.push(m[0]); o += bos(m[0]); i += m[0].length; continue; }
    }
    o += c; i++;
  }
  return o;
}

const AD = String.raw`(?:"[^"]*"|[\w$]+)(?:\s*\.\s*(?:"[^"]*"|[\w$]+))*`;
// Yeniden tanımlanabilen (veri tutmayan) nesneler: aynı dosyada sonra aynı adla yaratılıyorsa DROP yalnız uyarı.
const TANIM = 'function|procedure|policy|trigger|view|index';
const adNorm = (a) => a.replace(/\s+/g, '').replaceAll('"', '').toLowerCase();
const ayniAd = (a, b) => {
  const x = adNorm(a), y = adNorm(b);
  return x.split('.').at(-1) === y.split('.').at(-1) && (!x.includes('.') || !y.includes('.') || x === y);
};

/** Göç metninde yıkıcı ifadeler (saf). Döner { yikici: [{ satir, ifade }], yenidenTanim: [{ satir, ifade }] }.
 *  Yıkıcı: DROP (her tür; ALTER TABLE … DROP dahil), TRUNCATE, DELETE FROM (WHERE'li de), RENAME.
 *  Yeniden tanım: `DROP FUNCTION|PROCEDURE|POLICY|TRIGGER|VIEW|INDEX` (CASCADE'siz) ve düşürülen her ad aynı dosyada sonra
 *  `CREATE [OR REPLACE] <aynı tür> <aynı ad>` ile yaratılıyor: imza ya da tanım değişimi, veri kaybı yok (uyarı). */
export function yikiciTara(sql) {
  const t = sqlTemizle(sql).toLowerCase();
  const satirlar = sql.split('\n');
  const yikici = [], yenidenTanim = [];
  for (const m of t.matchAll(/\b(?:drop|truncate|rename)\b|\bdelete\s+from\b/g)) {
    const satir = t.slice(0, m.index).split('\n').length;
    const bulgu = { satir, ifade: satirlar[satir - 1].trim().slice(0, 140) };
    const son = t.indexOf(';', m.index);
    const ifade = t.slice(m.index, son < 0 ? t.length : son);
    const d = new RegExp(String.raw`^drop\s+(${TANIM})\s+(?:concurrently\s+)?(?:if\s+exists\s+)?([^]*)$`).exec(ifade);
    if (d && !/\bcascade\b/.test(ifade)) {
      let adlar = d[2].replace(/\s+on\s+[^]*$/, ''); // policy/trigger: "ad on tablo"
      while (/\([^()]*\)/.test(adlar)) adlar = adlar.replace(/\([^()]*\)/g, '');
      adlar = adlar.replace(/\b(restrict)\b/g, '').split(',').map((a) => a.trim()).filter(Boolean);
      const sonra = t.slice(son < 0 ? t.length : son);
      const yaratilan = [...sonra.matchAll(new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?(?:unique\s+|constraint\s+)?${d[1]}\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(${AD})`, 'g'))].map((x) => x[1]);
      if (adlar.length && adlar.every((a) => new RegExp(`^${AD}$`).test(a) && yaratilan.some((y) => ayniAd(a, y)))) { yenidenTanim.push(bulgu); continue; }
    }
    yikici.push(bulgu);
  }
  return { yikici, yenidenTanim };
}

/** Yıkıcı ifade kapısı (saf). gocler: [{ ad, icerik }]; hedef: test|canli; onay: kurucuOnayiOku çıktısı.
 *  Döner { yikici: ["dosya:satır ifade"], uyari: [...], dur: ileti|null, gecildi: bool }. Testte yalnız uyarı; canlıda yıkıcı
 *  bulgu varsa yalnız tur yikici-goc geçer. */
export function yikiciKapisi(gocler, hedef, onay) {
  const yikici = [], uyari = [];
  for (const g of gocler) {
    const t = yikiciTara(g.icerik);
    yikici.push(...t.yikici.map((b) => `${g.ad}:${b.satir} ${b.ifade}`));
    uyari.push(...t.yenidenTanim.map((b) => `yeniden tanım (aynı dosyada yeniden yaratılıyor): ${g.ad}:${b.satir} ${b.ifade}`));
  }
  if (!yikici.length) return { yikici, uyari, dur: null, gecildi: false };
  if (hedef !== 'canli') return { yikici, uyari: [...uyari, ...yikici.map((y) => `yıkıcı ifade (test: yalnız uyarı): ${y}`)], dur: null, gecildi: false };
  if (onay?.tur === 'yikici-goc') return { yikici, uyari, dur: null, gecildi: true };
  return { yikici, uyari, gecildi: false,
    dur: `canlı göçte yıkıcı ifade (veri kaybı riski):\n  ${yikici.join('\n  ')}\n  Kurucu bilerek gönderiyorsa: --kurucu-onayi "<neden>" --tur yikici-goc` };
}

// Canlı göçten önce yedek (kurucu 2 Aralık): son geçerli yedek bu kadar dakikadan yeniyse yeniden alınmaz. 30 dk: art arda
// göçlerde dökümü (birkaç dakika, Docker) yinelemez; o pencerede yazılan oyuncu verisi geri yüklemede kaybolabilir, kabul edildi.
export const YEDEK_DK = 30;

/** Son yedeğin yaşı (dk; saf). yol: `yedek.sh son` çıktısı (…/YYYYAAGGTssddssZ); okunamazsa Infinity. */
export function yedekYasi(yol, simdi = Date.now()) {
  const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\s*$/.exec(String(yol ?? ''));
  return m ? (simdi - Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6])) / 60000 : Infinity;
}

/** Kapı (fail-closed, v0.30.0): hiçbir durumda null dönmez. kok: depo kökü; dosyalar: bekleyen göç adları.
 *  kesin: zorunlu oyunda kurulum sorunu (kurucu onayıyla geçilmez); liste okunamazsa engel.
 *  .harness/engelleyici.json yok/bozuksa engel ve kurulumEksik:true (yalnız --tur kurulum-eksik ile geçilir). */
export async function gocKapisi(kok, dosyalar, { liste } = {}) {
  const kd = korumaDurumu(kok, liste);
  if (kd.kesin.length || kd.engel.length) return { gerekenler: [], engel: kd.engel, kesin: kd.kesin, uyari: kd.uyari };
  let eng; try { eng = JSON.parse(readFileSync(join(kok, '.harness/engelleyici.json'), 'utf8')).engelleyici; } catch { eng = null; }
  if (!Array.isArray(eng)) return { gerekenler: [], kesin: [], kurulumEksik: true, uyari: kd.uyari,
    engel: ['.harness/engelleyici.json yok ya da bozuk: göç kapısı kurulmadan göç gönderilmez (kurulumu onar ya da --tur kurulum-eksik)'] };
  const gocler = dosyalar.map((ad) => {
    const y = join(kok, 'supabase/migrations', ad);
    return { ad, icerik: existsSync(y) ? readFileSync(y, 'utf8') : '' };
  });
  const gerekenler = gerekenAjanlar(gocler);
  const yol = join(kok, '.harness/onaylar.jsonl');
  const kayitlar = existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } }) : [];
  const zorunlu = kd.koruma === 'zorunlu';
  const hk = harnessKokuBul(kok);
  const hm = await harnessModulu(hk, 'onay', zorunlu);
  if (hm.sorun) return { gerekenler, kesin: [], engel: [`harness: ${hm.sorun}`], uyari: [...kd.uyari, ...hk.uyari] };
  const simdi = hm.mod.agacOzeti(kok);
  const sonraTetikler = (k) => {
    if (!k.agac || !simdi) return true;
    const d = spawnSync('git', ['-C', kok, 'diff', '--name-only', k.agac, simdi, '--', 'supabase/migrations'], { encoding: 'utf8' });
    return d.status !== 0 || d.stdout.trim() !== '';
  };
  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const d = denetle({ gerekenler, engelleyici: gerekenler, kayitlar, ataMi: () => true, sonraTetikler,
    oyun: basename(resolve(kok)), tanimSha: (a) => tanimShaBul(a, hk.kok), onceMi: onceMiGit(git), zorunlu });
  return { gerekenler, kesin: [], engel: d.engel, uyari: [...kd.uyari, ...hk.uyari, ...d.uyari] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const arg = process.argv.slice(2);
  const ref = REF[arg[0]];
  if (!ref) { console.error('kullanım: node scripts/goc-gonder.mjs test|canli [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]'); process.exit(2); }
  let kurucuOnayi;
  try { kurucuOnayi = kurucuOnayiOku(arg, GOC_TURLERI); } catch (e) { console.error(e.message); process.exit(2); }
  const kuruMu = arg.includes('--kuru');
  // Tek etkin işlem: oyun+ortam kilidi (kuru koşu kilit almaz).
  if (!kuruMu) {
    try { const kl = kilitAl(`${oyunKimligi(KOK)}-${arg[0]}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
    catch (e) { console.error('DUR: ' + e.message); process.exit(1); }
  }
  const env = { ...process.env, SEND_EMAIL_HOOK_SECRET: `v1,whsec_${randomBytes(32).toString('base64')}` };
  const supabase = (...a) => spawnSync('npx', ['supabase', ...a], { cwd: KOK, env, encoding: 'utf8', shell: process.platform === 'win32' });

  const bekleyenOku = () => {
    const kuru = supabase('db', 'push', `--remote=${ref}`, '--dry-run', '--yes');
    const cikti = (kuru.stdout || '') + (kuru.stderr || '');
    // Sorgulanamıyor: canlı yazma yok (yarım işlem tablosunun (c) satırı).
    if (kuru.status !== 0) { console.error(cikti); console.error('DUR: bekleyen göçler sorgulanamadı; canlıya yazılmadı'); process.exit(1); }
    return bekleyenler(cikti);
  };
  const dosyalar = bekleyenOku();
  const gocDizini = join(KOK, 'supabase/migrations');
  const simdi = dosyaOzetleri(KOK, readdirSync(gocDizini).filter((d) => d.endsWith('.sql')));

  // 0a) Yarım kalan önceki göç işlemi (v0.30.0): uygulanmış olan kanıtıyla kaydedilir, yinelenmez; kalan aynı kimlikle denenir.
  let islem = islemKimligi();
  const yarim = gocYarim(jsonl(GUNLUK), KOK, arg[0]);
  if (yarim) {
    const t = gocToparla(yarim, dosyalar);
    console.log(`UYARI önceki göç işlemi tamamlanmadı: ${yarim.islem} (${yarim.zaman}); uygulanmış: ${t.uygulanan.join(', ') || '-'}; bekleyen: ${t.kalan.join(', ') || '-'}`);
    if (t.uygulanan.length) {
      if (!kuruMu) appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KOK, oyun: 'oyun-ortak', tur: 'goc', hedef: arg[0],
        islem: yarim.islem, toparlama: true, kanit: 'db push --dry-run: bekleyenlerde yok', commitTam: yarim.commitTam, dosyalar: t.uygulanan,
        dosyaOzet: Object.fromEntries(t.uygulanan.map((d) => [d, yarim.dosyaOzet?.[d]])), sonuc: 'gonderildi' }) + '\n');
      console.log(`  uygulanmış göçler kanıtıyla kaydedildi (yinelenmez)${kuruMu ? ' [kuru: yazılmadı]' : ''}`);
    } else islem = yarim.islem; // hiçbiri uygulanmamış: aynı işlem kimliğiyle yeniden dene
  }

  // 0b) Gönderilmiş göç değişmez: düzeltme yeni göçle (kurucu 1 Aralık).
  const degisen = degisenGocler(jsonl(GUNLUK), simdi);
  if (degisen.length) { console.error(`DUR: yayınlanmış göç değişti; düzeltme yeni göçle: ${degisen.join(', ')}`); process.exit(1); }
  if (!dosyalar.length) { console.log(`${arg[0]}: gönderilecek göç yok.`); process.exit(0); }
  console.log(`${arg[0]} (${ref}) bekleyen: ${dosyalar.join(', ')}`);

  const k = await gocKapisi(KOK, dosyalar);
  const commitTam = spawnSync('git', ['-C', KOK, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  {
    console.log(`▸ ajan kapısı: gereken ${k.gerekenler.join(', ')}`);
    for (const u of k.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
    if (k.kesin.length) { console.error(`DUR: ${k.kesin.join('; ')}. Kurucu onayıyla geçilmez: harness kurulumunu onar.`); process.exit(1); }
    // yikici-goc yalnız yıkıcı ifade kapısını geçer; ajan engeli için ONAY ya da başka tür gerekir.
    if (k.engel.length && (!kurucuOnayi || kurucuOnayi.tur === 'yikici-goc')) {
      console.error(`DUR: ${k.engel.join('; ')}. Ajanı çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür> ile gönder (yikici-goc ajan engelini geçmez).`);
      process.exit(1);
    }
    if (k.kurulumEksik && kurucuOnayi.tur !== 'kurulum-eksik') { console.error('DUR: göç kapısı kurulumu eksik; yalnız --tur kurulum-eksik ile geçilir'); process.exit(1); }
    if (k.engel.length) console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${k.engel.join('; ')})`);
  }
  // 2b) Yıkıcı ifade taraması (gönderilecek dosyalar çalışma ağacından, push ile aynı).
  const y = yikiciKapisi(dosyalar.map((ad) => ({ ad, icerik: readFileSync(join(gocDizini, ad), 'utf8') })), arg[0], kurucuOnayi);
  for (const u of y.uyari) console.log(`  uyarı: ${u}`);
  if (y.dur) { console.error(`DUR: ${y.dur}`); process.exit(1); }
  if (y.gecildi) console.log(`  yıkıcı ifadeler kurucu onayıyla geçildi (yikici-goc): ${kurucuOnayi.gerekce}\n    ${y.yikici.join('\n    ')}`);
  const paket = gocOzeti(KOK, dosyalar);
  // Göçler çalışma ağacından gider; commit'lenmemiş göç varsa commit kanıtı eksik kalır, günlüğe yazılır.
  const kirli = spawnSync('git', ['-C', KOK, 'status', '--porcelain', '--', 'supabase/migrations'], { encoding: 'utf8' }).stdout.trim() !== '';
  console.log(`▸ göç özeti ${paket.sha256.slice(0, 12)} (${commitTam.slice(0, 7)}${kirli ? ', UYARI: commit edilmemiş göç değişikliği var' : ''})`);
  // 2c) Canlı göçten önce yedek (mevcut scripts/yedek.sh; Docker ister). Başarısızsa göç durur.
  const sh = process.platform === 'win32' && existsSync('C:/Program Files/Git/bin/sh.exe') ? 'C:/Program Files/Git/bin/sh.exe' : 'sh';
  const yedekSh = (...a) => spawnSync(sh, ['scripts/yedek.sh', ...a], { cwd: KOK, encoding: 'utf8' });
  const yas = arg[0] === 'canli' ? yedekYasi(yedekSh('son', 'canli').stdout.trim()) : null;
  const yedekGerek = yas !== null && !(yas >= 0 && yas < YEDEK_DK);
  if (yas !== null) console.log(`▸ yedek: son geçerli yedek ${Number.isFinite(yas) ? `${Math.round(yas)} dk önce` : 'yok'}; ${yedekGerek ? `göçten önce yedek ${kuruMu ? 'alınacak' : 'alınıyor'}` : `${YEDEK_DK} dk içinde, yeniden alınmaz`}`);
  if (kuruMu) { console.log('--kuru: yedek alınmadı, push yapılmadı.'); process.exit(0); }
  if (yedekGerek) {
    const yd = spawnSync(sh, ['scripts/yedek.sh', 'canli'], { cwd: KOK, stdio: 'inherit' });
    if (yd.status !== 0) { console.error(`DUR: canlı yedek alınamadı (çıkış ${yd.status}; Docker açık mı?); göç gönderilmedi`); process.exit(1); }
  }
  const gecildi = k.engel.length > 0;
  if (gecildi) console.log(`  olay: ${olayYaz({ klasor: KOK, kanal: `goc-gonder:${arg[0]}`, onay: kurucuOnayi, engel: k.engel, commit: commitTam, oyun: 'oyun-ortak', paket, islem })}`);
  if (y.gecildi) console.log(`  olay: ${olayYaz({ klasor: KOK, kanal: `goc-gonder:${arg[0]}`, onay: kurucuOnayi, engel: y.yikici, commit: commitTam, oyun: 'oyun-ortak', paket, islem })}`);
  appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KOK, oyun: 'oyun-ortak', tur: 'goc-ilerleme', hedef: arg[0], islem,
    commitTam, dosyalar, dosyaOzet: Object.fromEntries(dosyalar.map((d) => [d, simdi[d]])) }) + '\n');
  const r = spawnSync('npx', ['supabase', 'db', 'push', `--remote=${ref}`, '--yes'], { cwd: KOK, env, stdio: 'inherit', shell: process.platform === 'win32' });
  // Gönderilen her göçün özeti günlüğe (değişmezlik denetimi buradan okur). Hata olursa yine bekleyenler sorulur: uygulanmış olanlar yazılır.
  const kalan = r.status === 0 ? [] : bekleyenOku();
  const dosyaOzet = Object.fromEntries(dosyalar.filter((d) => !kalan.includes(d)).map((d) => [d, simdi[d]]));
  if (existsSync(join(KOK, '.harness'))) appendFileSync(join(KOK, '.harness/goc-gunlugu.jsonl'), JSON.stringify({ zaman: new Date().toISOString(), hedef: arg[0], dosyalar,
    gerekenler: k.gerekenler, engel: k.engel, kurucuOnayi: kurucuOnayi?.gerekce, sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
  appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KOK, oyun: 'oyun-ortak', tur: 'goc', hedef: arg[0], islem,
    commit: commitTam.slice(0, 7), commitTam, kirli, dosyalar, dosyaOzet, paket, ajanKapisi: { gerekenler: k.gerekenler, engel: k.engel },
    ...(y.yikici.length ? { yikici: y.yikici } : {}), ...(yedekGerek ? { yedek: 'alindi' } : {}),
    ...(gecildi || y.gecildi ? { kurucuOnayi: kurucuOnayi.gerekce, kurucuOnayiTur: kurucuOnayi.tur } : {}), sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
  process.exit(r.status ?? 1);
}
