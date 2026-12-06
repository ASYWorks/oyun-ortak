#!/usr/bin/env node
// Göçü oyun-test ya da oyun-canlı'ya gönderir; harness kuruluysa önce ajan kapısı (incelemeler 30 Kasım).
//   node scripts/goc-gonder.mjs test|canli [--kuru] [--kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik|yikici-goc]
//   node scripts/goc-gonder.mjs test --prova <dosya.sql…> [--kuru]
// 1) Sahte SEND_EMAIL_HOOK_SECRET ile `db push --dry-run` (config.toml biçimini denetler, push kullanmaz) → bekleyen göçler.
// 2) Kapı: guvenlik-denetcisi ONAY'ı her göçte; puan/lig/sıralama göçünde ayrıca puan-hakemi. ONAY kaydındaki ağaçtan
//    bu yana supabase/migrations değiştiyse ONAY geçersiz. Engel varsa durur; --kurucu-onayi ile geçilir ve günlüğe yazılır.
//    Fail-closed (v0.30.0): .harness/engelleyici.json yoksa ya da bozuksa engel; yalnız --kurucu-onayi ... --tur kurulum-eksik geçer.
// 2b) Yıkıcı ifade taraması (kurucu 2 Aralık): göç anında çalışan üst düzey DROP/TRUNCATE/DELETE FROM/RENAME (DO gövdesi dahil)
//    canlıda durur, yalnız --kurucu-onayi ... --tur yikici-goc geçer (olay, karar_id tek kullanımlık); testte uyarı. İşlev
//    gövdesi ve cron argümanındakiler yalnız uyarı (yikici_govde; yalnız olumlu kanıtla, sqlTemizle). Aynı dosyada yeniden yaratılan işlev/politika/tetik/
//    görünüm/dizin DROP'u uyarı (v0.30.4: DROP/ADD CONSTRAINT aynı tablo+ad, MATERIALIZED VIEW, ALTER FUNCTION RENAME + CREATE;
//    WHERE'siz UPDATE ve ALTER COLUMN TYPE yıkıcı). yikici-goc ajan engelini geçmez (önce ONAY al).
// TOCTOU (2 Aralık): göçler geçici bir gönderim kopyasına (supabase/config.toml, seed.sql, templates/, migrations/*.sql; .temp
//    ALINMAZ) bir kez okunup yazılır; dry-run, tarama, kapı içeriği ve `db push --workdir <kopya>` bu kopyadan. Kapıdan sonra
//    kaynak dosyalar kopyayla, push'tan hemen önce kopyanın bekleyen listesi ve özetleri taramayla karşılaştırılır. Kapının
//    korunan oyun/klasör eşlemesi ve ONAY ağacı gerçek depo kökünden. Kopya her çıkışta silinir.
// Prova (2 Aralık): `test --prova <dosya.sql…>` depoya girmemiş göçleri (depo içinde, migrations dışında, git'in yok saymadığı)
//    yalnız teste aynı kapı (ajan ONAY'ı; ONAY ağacı prova dosyalarını da kapsar) ve yıkıcı taramayla gönderir; canlıda
//    reddedilir; testte başka bekleyen göç varsa durur. Push'tan sonra `migration repair --status reverted <sürüm>` ile test
//    göç geçmişinden düşülür. Günlükte `prova: true` (değişmezlik ve yarım işlem denetimi prova satırlarını saymaz).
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
import { appendFileSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { GOC_TURLERI, GUNLUK, kurucuOnayiOku, olayYaz, ozet } from './onay-bagi.mjs';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ayniKodGit, denetle, dumanSurumleri, harnessKokuBul, harnessModulu, korumaDurumu, kurucuTurSorunu, onceMiGit, oyunKimligi, tanimModelBul, tanimShaBul } from './ajan-kapisi.mjs';
import { islemKimligi, jsonl, kilitAl } from './islem.mjs';
import { kabukTirnak } from './kabuk.mjs';
import { eslesmeDenetle } from './urun-eslesme.mjs';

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
  for (const g of satirlar) if (g?.tur === 'goc' && g.dosyaOzet && !g.prova) Object.assign(bilinen, g.dosyaOzet); // prova depoda değil
  return Object.keys(simdi).filter((ad) => bilinen[ad] && bilinen[ad] !== simdi[ad]).sort();
}

/** Yarım göç işlemi (saf): hedefe ait, kapanış (tur:"goc") satırı olmayan son tur:"goc-ilerleme" satırı ya da null. */
export function gocYarim(satirlar, kok, hedef) {
  const kl = resolve(kok).toLowerCase();
  const bizim = satirlar.filter((s) => s?.islem && !s.prova && s.hedef === hedef && String(s.klasor ?? '').toLowerCase() === kl);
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
// Yorum (-- ve iç içe /* */) atılır. Dizelerin içeriği taranır (dinamik SQL kaçmasın); yalnız açık izin listesindeki veri
// bağlamı boşaltılır: `COMMENT ON … IS '…'`. Satır numaraları korunur.
// Üst düzey / gövde ayrımı (kurucu yükü, 2 Aralık; fail-closed, güvenlik incelemesi 94e8e0e): bir dize ya da $etiket$ içeriği
// yalnız şu iki olumlu biçimde "gövde" (göç anında çalışmaz, uyarı) sayılır:
//   (a) ifade `CREATE [OR REPLACE] FUNCTION|PROCEDURE <ad> … AS` ile başlıyor ve içerik AS'in hemen ardından geliyor,
//   (b) ifade içinde `cron.schedule(` açık (komut argümanı).
// Öbür her içerik (DO [LANGUAGE x] $$…$$, rastgele çağrı argümanı, select $$…$$) göç anında çalışan sayılır (yıkıcı).
// Bağlam, yorumları, dizeleri ve gövdeleri boşaltılmış üst düzey metinden (ust) çıkarılır: yorumdaki sahte "create function … as" sayılmaz.
// İç içe etiket ve gövde içindeki dize dıştakinin durumunu alır. gövdeler: [{ bas, son, ad }] (tanımla+çağır denetimi için).
// ponytail: sözcük taraması, ayrıştırıcı değil; şüphede çalışan (yıkıcı) sayar, kurucu onayına düşer.
const ISLEV_AS = /^\s*create\s+(?:or\s+replace\s+)?(?:function|procedure)\s+((?:"[^"]*"|[\w$]+)(?:\s*\.\s*(?:"[^"]*"|[\w$]+))*)[^]*\bas\s*e?$/;
const CRON = /\bcron\s*\.\s*schedule\s*\(/g;
// Yalnız ASCII küçültme: toLowerCase 'İ'yi iki karaktere açar ve indeksleri (g, ust) kaydırırdı; anahtar sözcükler ASCII.
const kucuk = (s) => s.replace(/[A-Z]+/g, (x) => x.toLowerCase());
/** k (dize, yorum ve tanımlayıcı içerikleri boşaltılmış ifade kuyruğu) tam olarak `select cron.schedule(` ile başlıyor, ifadede
 *  tek cron.schedule var ve kuyruk o çağrının kapanmamış doğrudan argüman listesinde (derinlik 1) mi bitiyor (saf).
 *  İç içe çağrı argümanı (cron.schedule('a','b', f('…'))) ve kapandıktan sonraki dize göç anında çalışır: sayılmaz. */
export const cronArgumani = (k) => {
  const m = /^\s*select\s+cron\s*\.\s*schedule\s*\(/.exec(k);
  if (!m || [...k.matchAll(CRON)].length !== 1) return false;
  let d = 1;
  for (const ch of k.slice(m[0].length)) { if (ch === '(') d++; else if (ch === ')' && --d === 0) return false; }
  return d === 1;
};
export function sqlTemizle(sql) {
  // o: taranan metin; g: karakter başına '1' = gövde; ust: yalnız üst düzey kod ("tanımlayıcı" içerikleri dahil);
  // ustB: ust'ün tanımlayıcı içerikleri de boşaltılmış hâli (bağlam testleri bundan; "cron.schedule(" gibi adlar kandıramaz).
  let o = '', g = '', ust = '', ustB = '', i = 0;
  const n = sql.length, etiket = [], govdeler = []; // açık $etiket$ yığını: { e, govde }
  const bos = (s) => s.replace(/[^\n]/g, ' ');
  // kod: ust'e olduğu gibi yazılır (yalnız üst düzeyde, düz kod ve "tanımlayıcı"); yorum/dize/gövde boşaltılır.
  const ekle = (s, tara, govde, kod = false, tanim = false) => {
    o += tara ? s : bos(s); g += (govde ? '1' : '0').repeat(s.length);
    const k = kod && !etiket.length;
    ust += k ? s : bos(s); ustB += k ? (tanim ? `"${bos(s.slice(1, -1))}"` : s) : bos(s);
  };
  const ic = () => etiket.at(-1)?.govde ?? false;
  // Üst düzeyde açılan içerik gövde mi; gövdeyse { ad } (işlevin adı; cron'da null). Ad ham ust'ten, aynı aralıktan.
  const siniflandir = () => {
    const b = ustB.lastIndexOf(';') + 1, k = kucuk(ustB.slice(b));
    if (ISLEV_AS.test(k)) return { ad: ISLEV_AS.exec(kucuk(ust.slice(b)))?.[1] ?? '' };
    return cronArgumani(k) ? { ad: null } : null;
  };
  const kuyruk = () => kucuk(ustB.slice(ustB.lastIndexOf(';') + 1));
  while (i < n) {
    const c = sql[i];
    if (sql.startsWith('--', i)) { const j = sql.indexOf('\n', i); const e = j < 0 ? n : j; ekle(sql.slice(i, e), false, ic()); i = e; continue; }
    if (sql.startsWith('/*', i)) {
      let d = 0, j = i;
      do { if (sql.startsWith('/*', j)) { d++; j += 2; } else if (sql.startsWith('*/', j)) { d--; j += 2; } else j++; } while (d > 0 && j < n);
      ekle(sql.slice(i, j), false, ic()); i = j; continue;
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
      if (c === '"') { ekle(parca, true, ic(), true, true); i = j + 1; continue; } // tanımlayıcı: kod
      const veri = !etiket.length && /^\s*comment\s+on\b[^]*\bis\s*e?$/.test(kuyruk()); // e: E'..' öneki
      const s = etiket.length ? null : siniflandir();
      if (s?.ad) govdeler.push({ bas: o.length, son: o.length + parca.length, ad: s.ad });
      ekle(parca, !veri, etiket.length ? ic() : !!s); i = j + 1; continue;
    }
    if (c === '$') {
      const m = /^\$(?:[A-Za-z_]\w*)?\$/.exec(sql.slice(i, i + 64));
      if (m) {
        if (etiket.at(-1)?.e === m[0]) {
          const e = etiket.pop(); ekle(m[0], false, e.govde);
          if (!etiket.length && e.kayit) e.kayit.son = o.length;
        } else {
          const s = etiket.length ? null : siniflandir();
          const govde = etiket.length ? ic() : !!s;
          const kayit = s?.ad ? { bas: o.length, son: n, ad: s.ad } : null;
          if (kayit) govdeler.push(kayit);
          ekle(m[0], false, govde); etiket.push({ e: m[0], govde, kayit });
        }
        i += m[0].length; continue;
      }
    }
    ekle(c, true, ic(), true); i++;
  }
  return { metin: o, govde: g, govdeler, kod: ust };
}

const AD = String.raw`(?:"[^"]*"|[\w$]+)(?:\s*\.\s*(?:"[^"]*"|[\w$]+))*`;
// Yeniden tanımlanabilen (veri tutmayan) nesneler: aynı dosyada sonra aynı adla yaratılıyorsa DROP yalnız uyarı.
const TANIM = 'function|procedure|policy|trigger|materialized\\s+view|view|index';
const adNorm = (a) => a.replace(/\s+/g, '').replaceAll('"', '').toLowerCase();
const ayniAd = (a, b) => {
  const x = adNorm(a), y = adNorm(b);
  return x.split('.').at(-1) === y.split('.').at(-1) && (!x.includes('.') || !y.includes('.') || x === y);
};

/** Göç metninde yıkıcı ifadeler (saf). Döner { yikici, yenidenTanim, govde }: her biri [{ satir, ifade }].
 *  Yıkıcı (üst düzey, göç anında çalışır; DO gövdesi dahil): DROP (her tür; ALTER … DROP dahil), TRUNCATE, DELETE FROM, RENAME.
 *  govde: aynı ifadeler göç anında çalışmayan gövdede (işlev gövdesi, cron argümanı): uyarı.
 *  Yeniden tanım: üst düzey `DROP FUNCTION|PROCEDURE|POLICY|TRIGGER|VIEW|INDEX` (CASCADE'siz) ve düşürülen her ad aynı dosyada
 *  sonra `CREATE [OR REPLACE] <aynı tür> <aynı ad>` ile yaratılıyor: veri kaybı yok (uyarı). POLICY/TRIGGER'da hedef tablo da
 *  (normalize, nitelik dahil birebir) aynı olmalı; değilse DROP yıkıcı. */
export function yikiciTara(sql) {
  const { metin, govde: g, govdeler, kod } = sqlTemizle(sql);
  const u = kucuk(kod); // yalnız üst düzey kod (dize, yorum, gövde boşaltılmış); t ile aynı indeksler
  // Tanımla+çağır (güvenlik incelemesi): gövdesinde yıkıcı ifade olan işlev aynı dosyada göç anında doğrudan çağrılıyorsa
  // (select/perform/call ya da başka ifadede `ad(`; tanım, grant, drop ve trigger'ın `execute function ad(` sayılmaz) yıkıcı.
  const cagrilan = new Map();
  const cagriliMi = (ad) => {
    const kisa = adNorm(ad).split('.').at(-1);
    if (!cagrilan.has(kisa)) {
      const kac = kisa.replace(/[$]/g, '\\$&');
      const re = new RegExp(String.raw`(?<![\w$])(?:(?:"[^"]*"|[\w$]+)\s*\.\s*)?"?${kac}"?\s*\(`, 'g');
      // Yetki/tanım ifadeleri (grant/revoke/comment/alter/drop; virgüllü işlev listeleri dahil) çağrı değildir.
      // Yalnız imza anan ifadeler; ALTER TABLE/DOMAIN içindeki DEFAULT/USING/CHECK f( çağrıdır.
      const tanimIfadesi = (x) => /^\s*(grant|revoke|comment\s+on|security\s+label|drop\s+(function|procedure|routine)|alter\s+(function|procedure|routine))\b/
        .test(u.slice(u.lastIndexOf(';', x) + 1, x));
      cagrilan.set(kisa, [...t.matchAll(re)].some((m) => g[m.index] === '0' && !tanimIfadesi(m.index)
        && !/\b(function|procedure)\s+$/.test(t.slice(Math.max(0, m.index - 40), m.index))));
    }
    return cagrilan.get(kisa);
  };
  const t = kucuk(metin);
  const satirlar = sql.split('\n');
  const yikici = [], yenidenTanim = [], govde = [];
  // v0.30.4: WHERE'siz UPDATE ve ALTER TABLE … ALTER [COLUMN] c [SET DATA] TYPE de yıkıcı (son inceleme 2 Aralık).
  const ARA = new RegExp(String.raw`\b(?:drop|truncate|rename|update)\b|\bdelete\s+from\b|\balter\s+(?:column\s+)?(?:"[^"]*"|[\w$]+)\s+(?:set\s+data\s+)?type\b`, 'g');
  for (const m of t.matchAll(ARA)) {
    const bas = t.lastIndexOf(';', m.index) + 1, sonu = t.indexOf(';', m.index);
    if (m[0] === 'update') {
      // Yalnız ifade başındaki UPDATE (on update, for update, grant update, do update, before … or update değil); WHERE'li güvenli.
      // ponytail: alt sorgudaki WHERE de "WHERE var" sayılır; yanlış negatif çıkarsa ayrıştırıcı gerekir.
      // Gövde/dize açılışı ($$, $e$, ') boşaltılmış metinde görünmez; ham sql'e bakılır (indeksler aynı).
      const basta = /^\s*$/.test(t.slice(bas, m.index)) || /(?:[;)]|\b(?:begin|then|else|loop))\s*$/.test(t.slice(Math.max(0, m.index - 40), m.index))
        || /(?:\$(?:[A-Za-z_]\w*)?\$|')\s*$/.test(sql.slice(Math.max(0, m.index - 40), m.index));
      if (!basta || /\bwhere\b/.test(t.slice(m.index, sonu < 0 ? t.length : sonu))) continue;
      // MERGE … WHEN MATCHED THEN UPDATE yalnız eşleşen satırları günceller: yıkıcı değil, üzerine yazma uyarısına girer.
      if (/\bwhen\s+matched\b[^;]*\bthen\s*$/.test(t.slice(bas, m.index))) continue;
    } else if (m[0].startsWith('alter') && !/\balter\s+table\b/.test(t.slice(bas, m.index))) continue;
    const satir = t.slice(0, m.index).split('\n').length;
    const bulgu = { satir, ifade: satirlar[satir - 1].trim().slice(0, 140) };
    if (g[m.index] === '1') {
      const isl = govdeler.find((x) => x.bas <= m.index && m.index < x.son);
      if (isl && cagriliMi(isl.ad)) yikici.push({ ...bulgu, ifade: `${bulgu.ifade} [gövdesi bu göçte çağrılan ${adNorm(isl.ad)}]` });
      else govde.push(bulgu);
      continue;
    }
    const son = t.indexOf(';', m.index);
    const ifade = t.slice(m.index, son < 0 ? t.length : son);
    // v0.30.4: ALTER TABLE t DROP CONSTRAINT c + aynı dosyada ALTER TABLE t ADD CONSTRAINT c (aynı tablo, aynı ad); ALTER FUNCTION f
    // RENAME TO g + sonra CREATE FUNCTION f (eski gövde yeni adla durur). Yalnız üst düzey kod (u): dize/gövdedeki eşleşme sayılmaz.
    const onek = u.slice(u.lastIndexOf(';', m.index) + 1, m.index);
    const sonraU = u.slice(son < 0 ? u.length : son);
    const tablo = new RegExp(String.raw`^\s*alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${AD})`).exec(onek)?.[1];
    const kisit = tablo && new RegExp(String.raw`^drop\s+constraint\s+(?:if\s+exists\s+)?(${AD})\s*(?:restrict\s*)?(?:,|$)`).exec(ifade)?.[1];
    if (kisit) {
      const ekler = [...u.slice(m.index).matchAll(new RegExp(String.raw`(?:^|;)\s*alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${AD})[^;]*?\badd\s+constraint\s+(${AD})`, 'g'))]
        .map((y) => [y[1], y[2]]);
      const ayniIfade = new RegExp(String.raw`\badd\s+constraint\s+(${AD})`).exec(ifade); // aynı ALTER TABLE içinde
      if (ayniIfade) ekler.push([tablo, ayniIfade[1]]);
      if (ekler.some(([tb, c]) => adNorm(tb) === adNorm(tablo) && adNorm(c) === adNorm(kisit))) { yenidenTanim.push(bulgu); continue; }
    }
    const adDegis = m[0] === 'rename' && new RegExp(String.raw`^\s*alter\s+(function|procedure)\s+(${AD})`).exec(onek);
    if (adDegis && [...sonraU.matchAll(new RegExp(String.raw`(?:^|;)\s*create\s+(?:or\s+replace\s+)?${adDegis[1]}\s+(${AD})`, 'g'))]
      .some((y) => adNorm(y[1]) === adNorm(adDegis[2]))) { yenidenTanim.push(bulgu); continue; }
    const d = new RegExp(String.raw`^drop\s+(${TANIM})\s+(?:concurrently\s+)?(?:if\s+exists\s+)?([^]*)$`).exec(ifade);
    if (d && !/\bcascade\b/.test(ifade)) {
      const tablolu = d[1] === 'policy' || d[1] === 'trigger';
      const tm = tablolu ? new RegExp(String.raw`^(${AD})\s+on\s+(${AD})\s*(?:restrict\s*)?$`).exec(d[2].trim()) : null;
      let adlar = d[2];
      while (/\([^()]*\)/.test(adlar)) adlar = adlar.replace(/\([^()]*\)/g, '');
      adlar = adlar.replace(/\b(restrict)\b/g, '').split(',').map((a) => a.trim()).filter(Boolean);
      const sonra = u.slice(son < 0 ? u.length : son); // yalnız üst düzey kod: dize/gövdedeki "create" yeniden tanım sayılmaz
      // POLICY: create policy ad on tablo; TRIGGER: create trigger ad <olay…> on tablo (ilk "on").
      const yaratilan = [...sonra.matchAll(new RegExp(String.raw`(?:^|;)\s*create\s+(?:or\s+replace\s+)?(?:unique\s+|constraint\s+)?${d[1].replace(/\s+/g, String.raw`\s+`)}\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(${AD})${tablolu ? String.raw`[^;]*?\bon\s+(${AD})` : ''}`, 'g'))];
      const tamam = tablolu
        ? !!tm && yaratilan.some((y) => adNorm(y[1]) === adNorm(tm[1]) && adNorm(y[2]) === adNorm(tm[2]))
        : adlar.length > 0 && adlar.every((a) => new RegExp(`^${AD}$`).test(a) && yaratilan.some((y) => ayniAd(a, y[1])));
      if (tamam) { yenidenTanim.push(bulgu); continue; }
    }
    yikici.push(bulgu);
  }
  // Üzerine yazma (dış inceleme 6 Aralık; yıkıcı değil, uyarı): üst düzey MERGE ve INSERT … ON CONFLICT … DO UPDATE var olan
  // satırı değiştirir (8880'deki alt_→oyun_ eşlemesi gibi bilinçli olabilir); gönderen bakıp onaylar.
  const ustune = [];
  for (const m of u.matchAll(/\bmerge\s+into\b|\bon\s+conflict\b[^;]*?\bdo\s+update\b/g)) {
    const satir = u.slice(0, m.index).split('\n').length;
    ustune.push({ satir, ifade: satirlar[satir - 1].trim().slice(0, 140) });
  }
  return { yikici, yenidenTanim, govde, ustune };
}

/** Yıkıcı ifade kapısı (saf). gocler: [{ ad, icerik }]; hedef: test|canli; onay: kurucuOnayiOku çıktısı.
 *  Döner { yikici: ["dosya:satır ifade"], yikiciGovde: [...], uyari: [...], dur: ileti|null, gecildi: bool }. Testte yalnız
 *  uyarı; canlıda üst düzey yıkıcı bulgu varsa yalnız tur yikici-goc geçer. Gövde bulguları (yikici_govde) hiçbir yerde durdurmaz. */
export function yikiciKapisi(gocler, hedef, onay) {
  const yikici = [], yikiciGovde = [], uyari = [];
  for (const g of gocler) {
    const t = yikiciTara(g.icerik);
    yikici.push(...t.yikici.map((b) => `${g.ad}:${b.satir} ${b.ifade}`));
    yikiciGovde.push(...t.govde.map((b) => `${g.ad}:${b.satir} ${b.ifade}`));
    uyari.push(...t.yenidenTanim.map((b) => `yeniden tanım (aynı dosyada yeniden yaratılıyor): ${g.ad}:${b.satir} ${b.ifade}`));
    uyari.push(...t.ustune.map((b) => `üzerine yazma (MERGE / ON CONFLICT DO UPDATE; var olan satır değişir, bilinçli mi bak): ${g.ad}:${b.satir} ${b.ifade}`));
  }
  uyari.push(...yikiciGovde.map((y) => `gövdede silme (göç anında çalışmaz, işlev/cron çalışınca): ${y}`));
  if (!yikici.length) return { yikici, yikiciGovde, uyari, dur: null, gecildi: false };
  if (hedef !== 'canli') return { yikici, yikiciGovde, uyari: [...uyari, ...yikici.map((y) => `yıkıcı ifade (test: yalnız uyarı): ${y}`)], dur: null, gecildi: false };
  if (onay?.tur === 'yikici-goc') return { yikici, yikiciGovde, uyari, dur: null, gecildi: true };
  return { yikici, yikiciGovde, uyari, gecildi: false,
    dur: `canlı göçte yıkıcı ifade (veri kaybı riski):\n  ${yikici.join('\n  ')}\n  Kurucu bilerek gönderiyorsa: --kurucu-onayi "<neden>" --tur yikici-goc` };
}

/** TOCTOU (saf): taranan { dosyalar, ozet } ile push öncesi hâl arasındaki farklar (boşsa aynı). */
export function gocFarki(taranan, simdiki) {
  const f = [], a = [...taranan.dosyalar].sort().join(', '), b = [...simdiki.dosyalar].sort().join(', ');
  if (a !== b) f.push(`bekleyen liste değişti: [${a}] → [${b}]`);
  for (const d of taranan.dosyalar) if (taranan.ozet[d] !== simdiki.ozet[d]) f.push(`${d} içeriği değişti`);
  return f;
}

// ── Kopyadan gönderim (TOCTOU kapanışı, 2 Aralık) ──
/** Gönderim kopyası: geçici klasöre `supabase/` yapısıyla yalnız config.toml, seed.sql, templates/ ve migrations/*.sql
 *  (+ prova dosyaları). .temp (bağlantı gizlileri), functions, snippets alınmaz. Her göç baytı bir kez okunur; özet ve tarama
 *  metni bu baytlardan, push bu kopyadan (`--workdir`). Döner { dizin, ozet: {ad: sha256}, icerik: {ad: metin}, sil }. */
export function gonderimKopyasi(kok, prova = []) {
  const dizin = mkdtempSync(join(tmpdir(), 'goc-kopya-'));
  const sil = () => rmSync(dizin, { recursive: true, force: true });
  try {
    const kay = join(kok, 'supabase'), hed = join(dizin, 'supabase');
    mkdirSync(join(hed, 'migrations'), { recursive: true });
    for (const f of ['config.toml', 'seed.sql']) if (existsSync(join(kay, f))) copyFileSync(join(kay, f), join(hed, f));
    if (existsSync(join(kay, 'templates'))) cpSync(join(kay, 'templates'), join(hed, 'templates'), { recursive: true });
    const gd = join(kay, 'migrations');
    const kaynak = [...readdirSync(gd).filter((d) => d.endsWith('.sql')).map((ad) => [ad, join(gd, ad)]), ...prova.map((y) => [basename(y), y])];
    const ozet = {}, icerik = {};
    for (const [ad, y] of kaynak) {
      if (ozet[ad]) throw new Error(`aynı adlı göç iki kez: ${ad}`);
      const b = readFileSync(y);
      writeFileSync(join(hed, 'migrations', ad), b);
      ozet[ad] = createHash('sha256').update(b).digest('hex'); icerik[ad] = b.toString('utf8');
    }
    return { dizin, ozet, icerik, sil };
  } catch (e) { sil(); throw e; }
}
/** Kopyadaki göçlerin şimdiki özetleri (push öncesi taramayla karşılaştırılır). */
export const kopyaOzeti = (dizin) => dosyaOzetleri(dizin, readdirSync(join(dizin, 'supabase/migrations')).filter((d) => d.endsWith('.sql')));

const SURUM_AD = /^(\d{4,})_[\w.-]+\.sql$/;
/** Prova dosyaları (saf değil: dosya sistemi + git). Depo içinde, supabase/migrations dışında, git'in yok saymadığı (ONAY ağacı
 *  agacOzeti onları kapsasın), göç adı biçiminde ve depodaki bir göçle aynı adı taşımayan dosyalar. Döner { yollar, goreli } ya da Error. */
export function provaDosyalari(kok, girdiler) {
  if (!girdiler.length) throw new Error('--prova en az bir göç dosyası ister');
  const gd = join(kok, 'supabase/migrations'), yollar = [], goreli = [];
  for (const g of girdiler) {
    const y = resolve(g), r = relative(resolve(kok), y).replaceAll('\\', '/');
    if (!existsSync(y) || !statSync(y).isFile()) throw new Error(`prova dosyası yok: ${g}`);
    if (!r || r.startsWith('..') || isAbsolute(r)) throw new Error(`prova dosyası depo içinde olmalı (ONAY ağacı kapsasın): ${g}`);
    // Güvenlik incelemesi (2 Aralık): sözcüksel yol yetmez; kökten dosyaya hiçbir bileşen sembolik bağlantı/junction olmamalı
    // ve gerçek yol, kökün gerçek yolu altında aynı göreli yol olmalı.
    let p = resolve(kok);
    for (const parca of r.split('/')) { p = join(p, parca); if (lstatSync(p).isSymbolicLink()) throw new Error(`prova yolunda sembolik bağlantı/junction: ${r}`); }
    if (realpathSync.native(y).toLowerCase() !== join(realpathSync.native(resolve(kok)), r).toLowerCase())
      throw new Error(`prova dosyasının gerçek yolu depo içinde aynı yol değil: ${r}`);
    if (r.toLowerCase().startsWith('supabase/migrations/')) throw new Error(`prova dosyası supabase/migrations dışında olmalı (canlının bekleyen listesine girer): ${r}`);
    if (!SURUM_AD.test(basename(y))) throw new Error(`prova dosyası göç adı biçiminde olmalı (<sürüm>_<ad>.sql): ${basename(y)}`);
    if (existsSync(join(gd, basename(y)))) throw new Error(`prova adı depodaki göçle aynı: ${basename(y)}`);
    if (spawnSync('git', ['-C', kok, 'check-ignore', '-q', '--', r]).status === 0) throw new Error(`prova dosyası git'te yok sayılıyor (ONAY ağacına girmez): ${r}`);
    yollar.push(y); goreli.push(r);
  }
  return { yollar, goreli };
}

/** Kopyadan push (sb: supabase CLI çalıştırıcı, testte sahte; { status } döner). Prova yalnız test ortamına; push'tan sonra
 *  prova sürümleri test göç geçmişinden düşülür (`migration repair --status reverted`): sonraki gerçek göçte "uzak sürüm
 *  yerelde yok" hatası olmasın. Şema değişikliği test veritabanında kalır. Döner { status, onarim: status|null }. */
export function gonder({ hedef, ref, dizin, dosyalar, prova = false, sb }) {
  if (prova && hedef !== 'test') throw new Error('prova yalnız test ortamına gönderilir; canlıda reddedilir');
  const r = sb('db', 'push', `--remote=${ref}`, '--workdir', dizin, '--yes');
  if (!prova) return { status: r.status, onarim: null };
  const surumler = dosyalar.map((d) => SURUM_AD.exec(d)?.[1]).filter(Boolean);
  const o = sb('migration', 'repair', '--status', 'reverted', ...surumler, `--remote=${ref}`, '--workdir', dizin, '--yes');
  return { status: r.status, onarim: o.status };
}

// Canlı göçten önce yedek (kurucu 2 Aralık): son geçerli yedek bu kadar dakikadan yeniyse yeniden alınmaz. 30 dk: art arda
// göçlerde dökümü (birkaç dakika, Docker) yinelemez; o pencerede yazılan oyuncu verisi geri yüklemede kaybolabilir, kabul edildi.
export const YEDEK_DK = 30;

/** Son yedeğin yaşı (dk; saf). yol: `yedek.sh son` çıktısı (…/YYYYAAGGTssddssZ); okunamazsa Infinity. */
export function yedekYasi(yol, simdi = Date.now()) {
  const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\s*$/.exec(String(yol ?? ''));
  return m ? (simdi - Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6])) / 60000 : Infinity;
}

/** Kapı (fail-closed, v0.30.0): hiçbir durumda null dönmez. kok: GERÇEK depo kökü (korunan oyun/klasör eşlemesi ve ONAY ağacı
 *  buradan; gönderim kopyası kimlik olarak kullanılmaz); dosyalar: bekleyen göç adları. icerik: {ad: metin} (gönderim kopyasından;
 *  yoksa kökten okunur); prova: [{ goreli, dosya }] (dosya: gönderim kopyasındaki bayt). Prova yolu ONAY'dan sonra değişince ONAY
 *  bozulur; ayrıca ONAY kaydının ağacında o yolun blob'u kopyadaki baytın blob'u (git hash-object --path: git add ile aynı süzgeç)
 *  olmalı (güvenlik incelemesi 2 Aralık: ONAY ağacı gönderilen baytı bağlasın).
 *  kesin: zorunlu oyunda kurulum sorunu (kurucu onayıyla geçilmez); liste okunamazsa engel.
 *  .harness/engelleyici.json yok/bozuksa engel ve kurulumEksik:true (yalnız --tur kurulum-eksik ile geçilir). */
export async function gocKapisi(kok, dosyalar, { liste, icerik, prova = [] } = {}) {
  const kd = korumaDurumu(kok, liste);
  if (kd.kesin.length || kd.engel.length) return { gerekenler: [], engel: kd.engel, kesin: kd.kesin, uyari: kd.uyari };
  let eng; try { eng = JSON.parse(readFileSync(join(kok, '.harness/engelleyici.json'), 'utf8')).engelleyici; } catch { eng = null; }
  if (!Array.isArray(eng)) return { gerekenler: [], kesin: [], kurulumEksik: true, uyari: kd.uyari,
    engel: ['.harness/engelleyici.json yok ya da bozuk: göç kapısı kurulmadan göç gönderilmez (kurulumu onar ya da --tur kurulum-eksik)'] };
  const gocler = dosyalar.map((ad) => {
    const y = join(kok, 'supabase/migrations', ad);
    return { ad, icerik: icerik?.[ad] ?? (existsSync(y) ? readFileSync(y, 'utf8') : '') };
  });
  const gerekenler = gerekenAjanlar(gocler);
  const yol = join(kok, '.harness/onaylar.jsonl');
  const kayitlar = existsSync(yol) ? readFileSync(yol, 'utf8').split('\n').filter(Boolean).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } }) : [];
  const zorunlu = kd.koruma === 'zorunlu';
  const hk = harnessKokuBul(kok);
  const hm = await harnessModulu(hk, 'onay', zorunlu);
  if (hm.sorun) return { gerekenler, kesin: [], engel: [`harness: ${hm.sorun}`], uyari: [...kd.uyari, ...hk.uyari] };
  const simdi = hm.mod.agacOzeti(kok);
  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const bloblar = new Map();
  const provaBlob = (p) => {
    if (!bloblar.has(p.goreli)) { const h = git('hash-object', `--path=${p.goreli}`, '--', p.dosya); bloblar.set(p.goreli, h.status === 0 ? h.stdout.trim() : null); }
    return bloblar.get(p.goreli);
  };
  const sonraTetikler = (k) => {
    if (!k.agac || !simdi) return true;
    const d = spawnSync('git', ['-C', kok, 'diff', '--name-only', k.agac, simdi, '--', 'supabase/migrations', ...prova.map((p) => p.goreli)], { encoding: 'utf8' });
    if (d.status !== 0 || d.stdout.trim() !== '') return true;
    return prova.some((p) => { const b = provaBlob(p); return !b || git('rev-parse', '-q', '--verify', `${k.agac}:${p.goreli}`).stdout.trim() !== b; });
  };
  const d = denetle({ gerekenler, engelleyici: gerekenler, kayitlar, ataMi: () => true, sonraTetikler,
    oyun: basename(resolve(kok)), tanimSha: (a) => tanimShaBul(a, hk.kok), onceMi: onceMiGit(git), zorunlu,
    ayniKod: ayniKodGit(git), dumanSurumleri: dumanSurumleri(), tanimModel: (a) => tanimModelBul(a, hk.kok) });
  return { gerekenler, kesin: [], engel: d.engel, uyari: [...kd.uyari, ...hk.uyari, ...d.uyari] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const arg = process.argv.slice(2);
  const ref = REF[arg[0]];
  const KULLANIM = 'kullanım: node scripts/goc-gonder.mjs test|canli [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]\n          node scripts/goc-gonder.mjs test --prova <dosya.sql…> [--kuru]';
  if (!ref) { console.error(KULLANIM); process.exit(2); }
  let kurucuOnayi;
  try { kurucuOnayi = kurucuOnayiOku(arg, GOC_TURLERI); } catch (e) { console.error(e.message); process.exit(2); }
  const kuruMu = arg.includes('--kuru');
  // Prova kipi (2 Aralık): depoya girmemiş göç dosyaları yalnız teste, aynı kapı ve tarama ile; sonra test geçmişinden düşülür.
  const pi = arg.indexOf('--prova');
  const provaMi = pi >= 0;
  let prova = { yollar: [], goreli: [] };
  if (provaMi) {
    if (arg[0] !== 'test') { console.error('DUR: --prova yalnız test ortamına; canlıda reddedilir'); process.exit(2); }
    const girdiler = [];
    for (let i = pi + 1; i < arg.length && !arg[i].startsWith('--'); i++) girdiler.push(arg[i]);
    try { prova = provaDosyalari(KOK, girdiler); } catch (e) { console.error(`DUR: ${e.message}`); process.exit(2); }
  }
  // Tek etkin işlem: oyun+ortam kilidi (kuru koşu kilit almaz).
  if (!kuruMu) {
    try { const kl = kilitAl(`${oyunKimligi(KOK)}-${arg[0]}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
    catch (e) { console.error('DUR: ' + e.message); process.exit(1); }
  }
  // Gönderim kopyası: tarama, kapı içeriği ve push bu kopyadan; her çıkışta silinir (.temp kopyalanmaz).
  let kopya;
  try { kopya = gonderimKopyasi(KOK, prova.yollar); } catch (e) { console.error(`DUR: gönderim kopyası hazırlanamadı: ${e.message}`); process.exit(1); }
  process.on('exit', kopya.sil);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));
  const env = { ...process.env, SEND_EMAIL_HOOK_SECRET: `v1,whsec_${randomBytes(32).toString('base64')}` };
  // Windows'ta shell:true argümanları tırnaklamaz: boşluklu yol (ör. --workdir kopyası) bölünmesin diye tırnakla (0.30.5 denetimi).
  const win = process.platform === 'win32';
  const tirnak = (x) => (win ? kabukTirnak(x) : x); // BET-T: gizli-ile ile ortak; yasak karakterde hata (çıkış 1)
  const sbIle = (opts) => (...a) => spawnSync('npx', ['supabase', ...a.map(tirnak)], { cwd: KOK, env, shell: win, ...opts });
  const supabase = sbIle({ encoding: 'utf8' });

  const bekleyenOku = () => {
    const kuru = supabase('db', 'push', `--remote=${ref}`, '--workdir', kopya.dizin, '--dry-run', '--yes');
    const cikti = (kuru.stdout || '') + (kuru.stderr || '');
    // Sorgulanamıyor: canlı yazma yok (yarım işlem tablosunun (c) satırı).
    if (kuru.status !== 0) { console.error(cikti); console.error('DUR: bekleyen göçler sorgulanamadı; canlıya yazılmadı'); process.exit(1); }
    return bekleyenler(cikti);
  };
  const dosyalar = bekleyenOku();
  const simdi = kopya.ozet;
  const provaAdlar = prova.yollar.map((y) => basename(y));
  if (provaMi) {
    // Prova yalnız prova dosyalarını gönderir: depoda teste bekleyen göç varsa önce o (normal yol) gönderilir.
    const a = [...dosyalar].sort().join(', '), b = [...provaAdlar].sort().join(', ');
    if (a !== b) { console.error(`DUR: prova bekleyen listesi yalnız prova dosyaları olmalı: bekleyen [${a}], prova [${b}] (depodaki bekleyeni önce normal yolla gönder; sürüm testteki son sürümden büyük olmalı)`); process.exit(1); }
  }

  // 0a) Yarım kalan önceki göç işlemi (v0.30.0): uygulanmış olan kanıtıyla kaydedilir, yinelenmez; kalan aynı kimlikle denenir.
  let islem = islemKimligi();
  const yarim = provaMi ? null : gocYarim(jsonl(GUNLUK), KOK, arg[0]);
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
  console.log(`${arg[0]} (${ref})${provaMi ? ' PROVA' : ''} bekleyen: ${dosyalar.join(', ')}`);

  // Kapı gerçek depo kökünden (koruma eşlemesi, ONAY ağacı); içerik kopyadan; prova yolları ONAY ağacına bağlı.
  const k = await gocKapisi(KOK, dosyalar, { icerik: kopya.icerik, prova: prova.goreli.map((g, i) => ({ goreli: g, dosya: join(kopya.dizin, 'supabase/migrations', basename(prova.yollar[i])) })) });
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
    const ts = k.engel.length ? kurucuTurSorunu(k.engel, kurucuOnayi.tur) : null;
    if (ts) { console.error(`DUR: ${ts}`); process.exit(1); }
    if (k.kurulumEksik && kurucuOnayi.tur !== 'kurulum-eksik') { console.error('DUR: göç kapısı kurulumu eksik; yalnız --tur kurulum-eksik ile geçilir'); process.exit(1); }
    if (k.engel.length) console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${k.engel.join('; ')})`);
  }
  // Kapı ONAY'ı çalışma ağacına bağlar: kaynak dosyalar kopyalandıktan sonra değiştiyse ONAY'lanan ile gönderilecek ayrışabilir.
  const kaynakOzet = { ...dosyaOzetleri(KOK, dosyalar.filter((d) => !provaAdlar.includes(d))),
    ...Object.fromEntries(prova.yollar.map((y) => [basename(y), createHash('sha256').update(readFileSync(y)).digest('hex')])) };
  const kayan = dosyalar.filter((d) => kaynakOzet[d] !== simdi[d]);
  if (kayan.length) { console.error(`DUR: göç dosyası kopyadan sonra değişti: ${kayan.join(', ')}; yeniden çalıştır`); process.exit(1); }
  // 2b) Yıkıcı ifade taraması: kopyanın baytlarından (gönderilen baytla aynı).
  const y = yikiciKapisi(dosyalar.map((ad) => ({ ad, icerik: kopya.icerik[ad] })), arg[0], kurucuOnayi);
  for (const u of y.uyari) console.log(`  uyarı: ${u}`);
  if (y.dur) { console.error(`DUR: ${y.dur}`); process.exit(1); }
  if (y.gecildi) console.log(`  yıkıcı ifadeler kurucu onayıyla geçildi (yikici-goc): ${kurucuOnayi.gerekce}\n    ${y.yikici.join('\n    ')}`);
  // 2c) Ürün eşlemesi (F3 deneme betiği, 474def1; 30 gün uyarı): bekleyen göç önceki farklı eşlemeyi do nothing ile bırakmasın.
  try {
    const gd = join(KOK, 'supabase', 'migrations');
    const ue = eslesmeDenetle([...new Set([...readdirSync(gd).filter((f) => f.endsWith('.sql')), ...dosyalar])]
      .map((ad) => ({ ad, metin: kopya.icerik[ad] ?? readFileSync(join(gd, ad), 'utf8'), yeni: dosyalar.includes(ad) })));
    for (const u of [...ue.hata, ...ue.uyari]) console.log(`  uyarı (urun-eslesme, deneme): ${u}`);
  } catch (e) { console.log(`  uyarı (urun-eslesme, deneme): denetlenemedi: ${e.message}`); } // deneme betiği gönderimi düşürmez
  const paket = gocOzeti(kopya.dizin, dosyalar);
  // Commit'lenmemiş göç varsa commit kanıtı eksik kalır, günlüğe yazılır (prova her zaman commit dışıdır).
  const kirli = spawnSync('git', ['-C', KOK, 'status', '--porcelain', '--', 'supabase/migrations'], { encoding: 'utf8' }).stdout.trim() !== '';
  console.log(`▸ göç özeti ${paket.sha256.slice(0, 12)} (${commitTam.slice(0, 7)}${kirli ? ', UYARI: commit edilmemiş göç değişikliği var' : ''}${provaMi ? ', prova: depo dışı' : ''})`);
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
  // TOCTOU: push kopyadan gider; kopyanın bekleyen listesi ve özetleri push'tan hemen önce taramayla aynı olmalı.
  const fark = gocFarki({ dosyalar, ozet: simdi }, { dosyalar: bekleyenOku(), ozet: kopyaOzeti(kopya.dizin) });
  if (fark.length) { console.error(`DUR: tarama ile gönderim arasında kopya değişti (${fark.join('; ')}); yeniden çalıştır`); process.exit(1); }
  const gecildi = k.engel.length > 0;
  if (gecildi) console.log(`  olay: ${olayYaz({ klasor: KOK, kanal: `goc-gonder:${arg[0]}`, onay: kurucuOnayi, engel: k.engel, commit: commitTam, oyun: 'oyun-ortak', paket, islem })}`);
  if (y.gecildi) console.log(`  olay: ${olayYaz({ klasor: KOK, kanal: `goc-gonder:${arg[0]}`, onay: kurucuOnayi, engel: y.yikici, commit: commitTam, oyun: 'oyun-ortak', paket, islem })}`);
  const pv = provaMi ? { prova: true } : {};
  appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KOK, oyun: 'oyun-ortak', tur: 'goc-ilerleme', hedef: arg[0], islem, ...pv,
    commitTam, dosyalar, dosyaOzet: Object.fromEntries(dosyalar.map((d) => [d, simdi[d]])) }) + '\n');
  const r = gonder({ hedef: arg[0], ref, dizin: kopya.dizin, dosyalar, prova: provaMi, sb: sbIle({ stdio: 'inherit' }) });
  if (provaMi) console.log(r.onarim === 0 ? '▸ prova sürümleri test göç geçmişinden düşüldü (migration repair --status reverted)'
    : `UYARI prova sürümleri test geçmişinden düşülemedi (çıkış ${r.onarim}): npx supabase migration repair --status reverted ${dosyalar.map((d) => d.split('_')[0]).join(' ')} --remote=${ref}`);
  // Gönderilen her göçün özeti günlüğe (değişmezlik denetimi buradan okur). Hata olursa yine bekleyenler sorulur: uygulanmış olanlar yazılır.
  const kalan = r.status === 0 || provaMi ? [] : bekleyenOku();
  const dosyaOzet = Object.fromEntries(dosyalar.filter((d) => !kalan.includes(d)).map((d) => [d, simdi[d]]));
  if (existsSync(join(KOK, '.harness'))) appendFileSync(join(KOK, '.harness/goc-gunlugu.jsonl'), JSON.stringify({ zaman: new Date().toISOString(), hedef: arg[0], dosyalar, ...pv,
    gerekenler: k.gerekenler, engel: k.engel, kurucuOnayi: kurucuOnayi?.gerekce, sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
  appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KOK, oyun: 'oyun-ortak', tur: 'goc', hedef: arg[0], islem, ...pv,
    ...(provaMi ? { prova_dosyalari: prova.goreli, prova_onarim: r.onarim } : {}),
    commit: commitTam.slice(0, 7), commitTam, kirli, dosyalar, dosyaOzet, paket, ajanKapisi: { gerekenler: k.gerekenler, engel: k.engel },
    ...(y.yikici.length ? { yikici: y.yikici } : {}), ...(y.yikiciGovde.length ? { yikici_govde: y.yikiciGovde } : {}), ...(yedekGerek ? { yedek: 'alindi' } : {}),
    ...(gecildi || y.gecildi ? { kurucuOnayi: kurucuOnayi.gerekce, kurucuOnayiTur: kurucuOnayi.tur } : {}), sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
  process.exit(r.status ?? 1);
}
