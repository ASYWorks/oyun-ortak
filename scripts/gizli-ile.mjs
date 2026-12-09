#!/usr/bin/env node
// Onaylı gizli okuma (harness kurucu kararı 5, 28 Kasım): ~/.oyun-ortak içindeki izinli bir gizli dosyayı YALNIZ
// çalıştırılan komutun ortamına yükler; değerler hiçbir zaman ekrana çıkmaz (çıktıda geçen değer [GİZLİ] olur).
// Böylece oturum (model) gizli dosyayı kabukta açmadan e-posta, panel, veritabanı işlerini yapar.
//   node scripts/gizli-ile.mjs <ad>[,<ad>...] -- <komut> [arg...]
//   ör. node scripts/gizli-ile.mjs brevo -- node -e "fetch(...{headers:{'api-key':process.env.BREVO_API_KEY}})"
//       node scripts/gizli-ile.mjs parola -- npx supabase db query ...   (PGPASSWORD_CANLI, PGPASSWORD_TEST)
// <ad> izin listesinden: dosya adı .env'siz. "parola" = supabase-parolalar.txt ("<proje> <parola>" satırları).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { kabukTirnak } from './kabuk.mjs';

export const IZINLI = ['brevo', 'resend', 'panel', 'render', 'google', 'turnstile', 'inceleme', 'giris-epostasi', 'remzle', 'odeme-webhook', 'oyun-canli-istemci', 'oyun-test-istemci', 'sahte', 'parola', 'elevenlabs', 'servis', 'servis-test'];
// servis: canlı servis anahtarı + SUPABASE_URL (korumali-yukle; kurucu 6 Aralık). Yalnız oyun-ortak oturumu kullanır. servis-test: test projesi servis anahtarı + URL (gizli-kaydet.mjs yazar; OO-8, 9 Aralık).
const KLASOR = join(homedir(), '.oyun-ortak');

export function envOku(metin) {
  const out = {};
  for (const l of metin.split(/\r?\n/)) {
    const m = l.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}
export function parolaOku(metin) {
  const out = {};
  for (const l of metin.split(/\r?\n/)) {
    const m = l.match(/^\s*(oyun-canli|oyun-test)\s+(\S+)/);
    if (m) out[m[1] === 'oyun-canli' ? 'PGPASSWORD_CANLI' : 'PGPASSWORD_TEST'] = m[2];
  }
  return out;
}
// ── Paket gizli taraması (yayinla.mjs, v0.30.4; son inceleme 2 Aralık) ──
// Adında bunlar geçen değişken istemciye açık (anon/public/site anahtarı): taranmaz.
const ACIK_AD = /ANON|PUBLIC|PUBLISHABLE|SITE_KEY/i;
/** Adı ANON/PUBLIC olmayan ama pakete bilerek giren açık değerler (kod gözden geçirme 2 Aralık): `AD` (her dosyada) ya da
 *  `dosya:AD`. Yeni açık değer pakete girince buraya eklenir; gizli değer EKLENMEZ. */
export const ACIK_ADLAR = ['SUPABASE_URL', 'CANLI_URL', 'TEST_URL', 'SITE_URL', 'PANEL_URL', 'POSTHOG_HOST', 'API_HOST'];
const acikMi = (dosya, ad, liste) => ACIK_AD.test(ad) || liste.includes(ad) || liste.includes(`${dosya}:${ad}`);
/** KLASOR'deki *.env dosyalarının gizli değerleri (≥16 karakter, açık adlar hariç): [{ ad: '<dosya>:<AD>', deger }].
 *  Değer yalnız bellekte; çağıran yazdırmaz. */
export function bilinenGizliler(klasor = KLASOR, acikAdlar = ACIK_ADLAR) {
  if (!existsSync(klasor)) return [];
  return readdirSync(klasor).filter((f) => f.endsWith('.env')).flatMap((f) => Object.entries(envOku(readFileSync(join(klasor, f), 'utf8')))
    .filter(([k, v]) => !acikMi(f.slice(0, -4), k, acikAdlar) && v.length >= 16).map(([k, v]) => ({ ad: `${f.slice(0, -4)}:${k}`, deger: v })));
}
const GIZLI_DESEN = [
  ['service_role JWT', /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]*cm9sZSI6InNlcnZpY2Vfcm9sZS/],
  ['sb_secret_ anahtarı', /sb_secret_[A-Za-z0-9_-]{10,}/],
  // Başlık + gövde (kütüphane kodundaki çıplak başlık metni sayılmaz); paketteki JS dizesinde satır sonu "\n" olarak durur.
  ['PEM özel anahtar', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----(?:\s|\\[nr])*[A-Za-z0-9+/=]{40}/],
];
/** Paket dosyalarında gizli (saf). dosyalar: [[yol, Buffer|string]]; gizliler: [{ ad, deger }]; haric: pakete bilerek konan açık
 *  değerler (yayinla'nın enjekte ettiği anon/PostHog/site anahtarı). Döner ["<ad> paketin <yol>'sında"]; değer hiçbir yerde yazılmaz. */
export function paketGizliTara(dosyalar, gizliler = [], haric = []) {
  const bulgu = [];
  const aranan = gizliler.filter((g) => g.deger && !haric.includes(g.deger)).map((g) => ({ ad: g.ad, bicimler: gizliBicimleri(g.deger) }));
  for (const [yol, icerik] of dosyalar) {
    const b = Buffer.isBuffer(icerik) ? icerik : Buffer.from(String(icerik));
    const t = b.toString('latin1');
    for (const [ad, re] of GIZLI_DESEN) if (re.test(t)) bulgu.push(`${ad} paketin ${yol}'sında`);
    for (const g of aranan) if (g.bicimler.some((x) => b.includes(x))) bulgu.push(`${g.ad} paketin ${yol}'sında`);
  }
  return bulgu;
}

/** Değerin pakette görünebileceği biçimler (güvenlik incelemesi 2 Aralık): düz, JSON-kaçışlı (`"`→`\"`, `\`→`\\`, `/`→`\/`) ve
 *  base64 (daha uzun bir base64 dizesinin içinde de: 3 hizalamanın her birinde yalnız değerin baytlarıyla belirlenen karakterler). */
export function gizliBicimleri(deger) {
  const json = JSON.stringify(deger).slice(1, -1);
  const v = Buffer.from(deger);
  const b64 = [0, 1, 2].map((o) => Buffer.concat([Buffer.alloc(o), v]).toString('base64')
    .slice(Math.ceil((o * 8) / 6), Math.floor(((o + v.length) * 8) / 6)));
  return [...new Set([deger, json, json.replaceAll('/', '\\/'), ...b64])].filter((x) => x.length >= 8);
}

export function maskeleyici(degerler) {
  const d = degerler.filter((v) => v && v.length >= 6).sort((a, b) => b.length - a.length);
  return (s) => d.reduce((t, v) => t.split(v).join('[GİZLİ]'), s);
}

/** Akış maskesi (GUV-8, 5 Aralık): değer iki `data` parçasına bölünse de çıkmaz. Maskelenmiş metnin son (en uzun değer − 1)
 *  karakteri bir sonraki parçaya kadar tutulur; tamamlanmamış bir değerin başı yalnız orada olabilir. Değerin JSON ve base64
 *  biçimleri de maskelenir. `yaz(parca)` her parçada, `bitir()` akış kapanınca çağrılır. */
export function akisMaskesi(degerler, cikis) {
  const hepsi = degerler.filter((v) => v && v.length >= 6).flatMap((v) => [v, ...gizliBicimleri(v)]);
  const maske = maskeleyici(hepsi);
  const tut = Math.max(0, ...hepsi.map((v) => v.length)) - 1;
  let kuyruk = '';
  return {
    yaz(parca) {
      const m = maske(kuyruk + parca);
      const kes = Math.max(0, m.length - tut);
      kuyruk = m.slice(kes);
      if (kes) cikis(m.slice(0, kes));
    },
    bitir() { if (kuyruk) cikis(kuyruk); kuyruk = ''; },
  };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '/$1:')}` || process.argv[1]?.endsWith('gizli-ile.mjs')) {
  const ayrac = process.argv.indexOf('--');
  const adlar = (process.argv[2] || '').split(',').filter(Boolean);
  const komut = ayrac > 0 ? process.argv.slice(ayrac + 1) : [];
  if (!adlar.length || !komut.length) { console.error('Kullanım: node scripts/gizli-ile.mjs <ad>[,<ad>] -- <komut> [arg...]'); process.exit(2); }
  const env = {};
  for (const ad of adlar) {
    if (!IZINLI.includes(ad)) { console.error(`izinli değil: ${ad} (izinliler: ${IZINLI.join(', ')})`); process.exit(2); }
    // Canlı servis anahtarı yalnız oyun-ortak oturumunda (güvenlik 0.31.2 D1): çalışma dizini bu deponun içinde olmalı.
    const gor = relative(resolve(import.meta.dirname, '..'), resolve(process.cwd()));
    if ((ad === 'servis' || ad === 'servis-test') && (gor.startsWith('..') || isAbsolute(gor)))
      { console.error(`gizli-ile: ${ad} yalnız oyun-ortak klasöründen kullanılır`); process.exit(2); }
    const dosya = join(KLASOR, ad === 'parola' ? 'supabase-parolalar.txt' : `${ad}.env`);
    if (!existsSync(dosya)) { console.error(`yok: ~/.oyun-ortak/${ad === 'parola' ? 'supabase-parolalar.txt' : ad + '.env'}`); process.exit(2); }
    Object.assign(env, ad === 'parola' ? parolaOku(readFileSync(dosya, 'utf8')) : envOku(readFileSync(dosya, 'utf8')));
  }
  console.error(`gizli-ile: ${adlar.join(',')} yüklendi (${Object.keys(env).join(', ')}); değerler gösterilmez.`);
  // node komutları kabuksuz (argümanlar bölünmez); npx/npm gibi .cmd'ler Windows'ta kabukla, argümanlar tırnaklı.
  // Tam yol (process.execPath ya da ...\node.exe) da kabuksuz yola gider (harness H23 güvenlik incelemesi, 6 Aralık).
  const nodeMu = komut[0] === process.execPath || /^node(\.exe)?$/i.test(basename(komut[0]));
  // Kabuk yolunda cmd.exe'nin yorumladığı karakterler reddedilir (scripts/kabuk.mjs, BET-T).
  let kabukKomut;
  if (!nodeMu) {
    try { kabukKomut = komut.map(kabukTirnak).join(' '); }
    catch (e) { console.error(`gizli-ile: ${e.message}; node betiğiyle çağır`); process.exit(2); }
  }
  const c = nodeMu
    ? spawn(process.execPath, komut.slice(1), { env: { ...process.env, ...env }, stdio: ['inherit', 'pipe', 'pipe'] })
    : spawn(kabukKomut, { env: { ...process.env, ...env }, shell: true, stdio: ['inherit', 'pipe', 'pipe'] });
  const cik = akisMaskesi(Object.values(env), (t) => process.stdout.write(t));
  const hata = akisMaskesi(Object.values(env), (t) => process.stderr.write(t));
  c.stdout.setEncoding('utf8').on('data', (t) => cik.yaz(t));
  c.stderr.setEncoding('utf8').on('data', (t) => hata.yaz(t));
  c.on('close', (k) => { cik.bitir(); hata.bitir(); process.exit(k ?? 1); });
}
