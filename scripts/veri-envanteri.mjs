#!/usr/bin/env node
// Veri envanteri (kurucu 30 Kasım, harness ST-1). Oyunun kodundan hangi ortak paketi ve hangi dış hizmeti kullandığını
// bulur, her biri için oyun-ortak'ın bildiği veri satırlarını ve oyuna özgü tablo, RPC ve ölçüm olaylarını yazar.
//   node scripts/veri-envanteri.mjs <oyun-klasoru>          → docs/VERI_ENVANTERI.md biçiminde stdout
//   node scripts/veri-envanteri.mjs <oyun-klasoru> --yaz    → <oyun>/docs/VERI_ENVANTERI.md (oyun oturumu kendi deposunda koşar)
// Bilinmeyen değer uydurulmaz: "kurucuya sor". Kaynaklar: ISLETIM.md §7 saklama ve §8 hesap silme, PLAN.md bölge,
// src/*/index.ts paket açıklamaları. Bu betik okuyucudur; Play/App Store beyanının doğruluğunu guvenlik-denetcisi KVKK kipi
// kodla karşılaştırarak doğrular (adaylar/guvenlik-kvkk-kipi.md), magaza-hazirlayici bu dosyayı okur.
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOR = 'kurucuya sor';
const FRA = 'AB, Frankfurt (Supabase eu-central-1)';
const HESAP_SIL = 'hesap silme kapsar (o oyunun satırı; başka oyunda veri yoksa auth kullanıcısı da)';

// Her satır: veri | kaynak | amaç | saklama | bölge | silme | O12 (ölçüm kapatmada durur mu) | Play veri güvenliği | App Store etiketi
export const KAYNAKLAR = [
  { ad: 'hesap', kosul: (t) => t.paket.has('hesap'), satirlar: [
    ['Kullanıcı kimliği (UUID)', 'Supabase Auth', 'hesap, bulut kaydı, sıralama', 'hesap silinene kadar', FRA, HESAP_SIL, 'hayır (işlev için gerekli)', 'Kişisel bilgi › Kullanıcı kimlikleri', 'Identifiers › User ID (Linked, App Functionality)'],
    ['Misafir (anonim) oturum', 'Supabase Auth', 'girişsiz oynayıp skor göndermek', '90 gün hareketsiz kalınca silinir', FRA, 'anonim-temizle cron + hesap silme', 'hayır', 'Kişisel bilgi › Kullanıcı kimlikleri', 'Identifiers › User ID (Linked, App Functionality)'],
    ['Takma ad', 'Supabase (ortak oyuncu satırı)', 'sıralamada görünen ad', 'hesap silinene kadar; silmeden sonra ad 30 gün kilitli', FRA, HESAP_SIL, 'hayır', `Kişisel bilgi › Ad (${SOR}: takma ad bu kategoriye girer mi)`, `Contact Info › Name (${SOR})`],
    ['Bulut kaydı (oyun ilerlemesi)', 'Supabase (ortak kayıt)', 'iki cihaz, yeniden kurulumda geri alma', 'hesap silinene kadar', FRA, HESAP_SIL, 'hayır', 'Uygulama etkinliği › Diğer işlemler', 'User Content › Gameplay Content (Linked, App Functionality)'],
  ] },
  { ad: 'e-posta girişi', kosul: (t) => t.paket.has('hesap') && (t.env.has('VITE_AUTH_CODE') || t.metin.includes('otp')), satirlar: [
    ['E-posta adresi', 'Supabase Auth; kod e-postası Brevo (yedek Resend)', 'giriş kodu gönderimi', 'auth kullanıcısı silinene kadar; sağlayıcı günlüğü: ' + SOR, `${FRA}; Brevo/Resend: ${SOR}`, HESAP_SIL + '; sağlayıcı günlüğü: ' + SOR, 'hayır', 'Kişisel bilgi › E-posta adresi', 'Contact Info › Email Address (Linked, App Functionality)'],
  ] },
  { ad: 'Google / Apple girişi', kosul: (t) => t.paket.has('hesap') && (t.env.has('VITE_AUTH_GOOGLE') || t.env.has('VITE_AUTH_APPLE') || ['@capgo/capacitor-social-login', '@react-native-google-signin/google-signin', 'expo-apple-authentication'].some((b) => t.bag.has(b)) || t.metin.includes('signinwithidtoken')), satirlar: [
    ['E-posta adresi (sağlayıcıdan)', 'Google / Apple → Supabase Auth', 'giriş', 'auth kullanıcısı silinene kadar', FRA, HESAP_SIL, 'hayır', 'Kişisel bilgi › E-posta adresi', 'Contact Info › Email Address (Linked, App Functionality)'],
    ['Ad ve profil fotoğrafı adresi (sağlayıcı meta verisi)', 'Supabase Auth raw_user_meta_data', `kullanılmıyor (${SOR}: saklanıyor mu, kırpılsın mı)`, 'auth kullanıcısı silinene kadar', FRA, HESAP_SIL, 'hayır', `Kişisel bilgi › Ad (${SOR})`, `Contact Info › Name (${SOR})`],
  ] },
  { ad: 'siralama', kosul: (t) => t.paket.has('siralama'), satirlar: [
    ['Skor, süre, deneme ayrıntısı', 'Supabase (ortak skorlar, denemeler) via dogrula-<oyun>', 'sıralama, lig, hile denetimi', 'skor kalıcı, ayrıntı 90 günde kırpılır; denemeler 90 gün', FRA, HESAP_SIL, 'hayır', 'Uygulama etkinliği › Diğer işlemler', 'User Content › Gameplay Content (Linked, App Functionality)'],
  ] },
  { ad: 'etkinlik', kosul: (t) => t.paket.has('etkinlik'), satirlar: [
    ['Kozmetik ödüller', 'Supabase (ortak.odul_kaydet)', 'ödülün cihazlar arası eşitlenmesi', 'hesap silinene kadar', FRA, HESAP_SIL, 'hayır', 'Uygulama etkinliği › Diğer işlemler', 'User Content › Gameplay Content (Linked, App Functionality)'],
  ] },
  { ad: 'odeme', kosul: (t) => t.paket.has('odeme') || [...t.bag].some((b) => b.startsWith('@revenuecat/')), satirlar: [
    ['Satın alma geçmişi ve haklar', 'RevenueCat SDK + Supabase (ortak.haklar, webhook)', 'satın alınan içeriği açmak, iade', `haklar hesap silinene kadar; ödeme olayları 180 gün; RevenueCat: ${SOR}`, `${FRA}; RevenueCat: ${SOR}`, `${HESAP_SIL}; RevenueCat müşteri kaydı: ${SOR}`, 'hayır', 'Finansal bilgi › Satın alma geçmişi', 'Purchases › Purchase History (Linked, App Functionality)'],
  ] },
  { ad: 'olcum', kosul: (t) => t.paket.has('olcum') || [...t.env].some((e) => /POSTHOG/.test(e)), satirlar: [
    ['Kullanım olayları (rastgele cihaz kimliği, oyun, sürüm, platform)', 'PostHog (eu.i.posthog.com)', 'ürün analitiği (seviye, terk, tamamlama)', `PostHog proje saklama süresi: ${SOR}`, 'AB (PostHog EU bulutu)', `hesap silme kapsamaz: cihaz kimliği hesaba bağlı değil (kodla doğrula); PostHog'dan silme: ${SOR}`, 'evet (O12 anahtarı kapalıyken gitmez)', 'Uygulama etkinliği › Uygulama etkileşimleri', 'Usage Data › Product Interaction (Not Linked, Analytics)'],
    ['Hata kaydı ($exception: ad, kısaltılmış ileti ve yığın)', 'PostHog', 'çökme ve hata takibi', `PostHog saklama: ${SOR}`, 'AB (PostHog EU bulutu)', 'yukarıdaki gibi', 'evet', 'Uygulama bilgisi ve performansı › Kilitlenme günlükleri, Tanılama', 'Diagnostics › Crash Data, Other Diagnostic Data (Not Linked, App Functionality)'],
  ] },
  { ad: 'geri-bildirim', kosul: (t) => t.paket.has('geri-bildirim'), satirlar: [
    ['Anket cevabı (kapalı test)', 'PostHog geri_bildirim (adsız: her gönderimde yeni rastgele kimlik)', 'kapalı test geri bildirimi', `PostHog saklama: ${SOR}`, 'AB (PostHog EU bulutu)', 'kimliksiz; silinecek bağ yok', 'hayır: oyuncunun açıkça gönderdiği olay, kapalıyken de adsız gider', 'Uygulama etkinliği › Diğer kullanıcı içeriği', 'User Content › Customer Support / Other (Not Linked)'],
  ] },
  { ad: 'bildirim', kosul: (t) => t.paket.has('bildirim') || t.bag.has('@capacitor/local-notifications'), satirlar: [
    ['Hatırlatma izni ve zamanı', 'yalnız cihaz (yerel bildirim; sunucu yok)', 'günlük hatırlatma', 'cihazda', 'cihaz', 'uygulama kaldırılınca', '—', 'toplanmaz (cihazdan çıkmaz)', 'toplanmaz'],
  ] },
  { ad: 'Turnstile', kosul: (t) => [...t.env].some((e) => /TURNSTILE/.test(e)) || t.metin.includes('turnstile'), satirlar: [
    ['IP adresi, tarayıcı sinyalleri', 'Cloudflare Turnstile', 'e-posta girişinde bot koruması', `Cloudflare politikası: ${SOR}`, 'küresel (Cloudflare)', `${SOR}`, 'hayır', `Cihaz veya diğer kimlikler (${SOR})`, `Diagnostics / Other Data (${SOR})`],
  ] },
  { ad: 'barındırma', kosul: () => true, satirlar: [
    ['IP adresi ve istek günlüğü', 'Cloudflare Pages (ve kenar işçisi varsa)', 'oyunu sunmak, kötüye kullanım', `Cloudflare: ${SOR}`, 'küresel (Cloudflare)', SOR, 'hayır', `beyan gerekir mi: ${SOR}`, `beyan gerekir mi: ${SOR}`],
    ['IP adresi (sunucu istekleri, auth denetim günlüğü)', 'Supabase', 'güvenlik, hız sınırı (2 saat)', 'hız sınırı 2 saat; auth günlüğü: ' + SOR, FRA, SOR, 'hayır', `beyan gerekir mi: ${SOR}`, `beyan gerekir mi: ${SOR}`],
  ] },
];

// Bilinen ortak paketler oyun-ortak/src klasörlerinden (yorumdaki "oyun-ortak/docs" gibi yollar paket sayılmaz).
const PAKETLER = new Set(readdirSync(join(import.meta.dirname, '../src')).filter((a) => statSync(join(import.meta.dirname, '../src', a)).isDirectory()));
const ATLA = new Set(['node_modules', '.git', 'dist', 'dist-e2e', 'dist-shots', 'out', 'build', '.expo', 'android', 'ios', 'coverage', 'test-results', 'twa', '.wrangler', '.turbo', '_ek', 'prototype', 'proto']);
const UZANTI = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.vue', '.svelte', '.sql']);

/** Klasörü tarar: ortak paketler, bağımlılıklar, ortam değişkenleri, tablo/RPC adları, uzantı olayları. Gizli dosya (.env*) okunmaz. */
export function tara(kok) {
  const t = { paket: new Set(), bag: new Set(), env: new Set(), tablo: new Set(), rpc: new Set(), olay: new Set(), metin: '' };
  const parcalar = [];
  const gez = (d) => {
    for (const a of readdirSync(d)) {
      if (ATLA.has(a) || a.startsWith('.env')) continue;
      const y = join(d, a); const s = statSync(y);
      if (s.isDirectory()) { gez(y); continue; }
      if (a === 'package.json') { try { const j = JSON.parse(readFileSync(y, 'utf8')); for (const k of ['dependencies', 'devDependencies']) for (const b of Object.keys(j[k] ?? {})) t.bag.add(b); } catch { /* bozuk paket dosyası */ } continue; }
      if (UZANTI.has(extname(a)) && s.size < 2e6 && !/\.test\.|\.spec\./.test(a)) parcalar.push(readFileSync(y, 'utf8'));
    }
  };
  gez(kok);
  return isle(t, parcalar.join('\n'));
}

/** Saf: kaynak metninden işaretleri çıkarır (test için ayrı). */
export function isle(t, metin) {
  t.metin = metin.toLowerCase();
  for (const m of metin.matchAll(/(?:@oyun\/ortak|oyun-ortak(?:\/src)?)\/([a-z-]+)/g)) if (PAKETLER.has(m[1])) t.paket.add(m[1]);
  for (const m of metin.matchAll(/\b((?:VITE|EXPO_PUBLIC)_[A-Z0-9_]+)/g)) t.env.add(m[1]);
  for (const m of metin.matchAll(/\.from\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/g)) t.tablo.add(m[1]);
  for (const m of metin.matchAll(/\.rpc\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/g)) t.rpc.add(m[1]);
  for (const m of metin.matchAll(/uzantiOlaylar\s*:\s*\[([^\]]*)\]/g)) for (const o of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) t.olay.add(o[1]);
  return t;
}

const satir = (h) => `| ${h.map((x) => String(x).replace(/\|/g, '/')).join(' | ')} |`;

/** Saf: tarama → markdown. */
export function envanter(ad, t, tarih = new Date().toISOString().slice(0, 10)) {
  const etkin = KAYNAKLAR.filter((k) => k.kosul(t));
  const o = [
    `# Veri envanteri: ${ad}`,
    '',
    `Üretildi: ${tarih}, \`oyun-ortak/scripts/veri-envanteri.mjs\`. Tek kaynak: Play veri güvenliği formu, App Store gizlilik etiketi ve gizlilik metni bu dosyadan çıkar (magaza-hazirlayici okur, guvenlik-denetcisi KVKK kipi kodla doğrular). "${SOR}" yazan değer uydurulmaz; kurucu karar verince elle yazılır ve betik yeniden koşulunca korunması için oyuna özgü ek bölümüne taşınır.`,
    '',
    `Bulunan ortak paketler: ${[...t.paket].sort().join(', ') || 'yok'}. Etkin kaynaklar: ${etkin.map((k) => k.ad).join(', ')}.`,
    '',
    '## Ortak veri',
    '',
    satir(['Veri', 'Kaynak', 'Amaç', 'Saklama', 'Bölge', 'Silme', 'Ölçüm kapatmada (O12) durur mu', 'Play veri güvenliği', 'App Store gizlilik etiketi']),
    satir(Array(9).fill('---')),
    ...etkin.flatMap((k) => k.satirlar.map(satir)),
    '',
    '## Oyuna özgü (koddan bulunan; amaç, saklama ve silme kapsamı oyun oturumunca doldurulur)',
    '',
  ];
  const ozel = [
    ...[...t.tablo].sort().map((x) => ['Tablo', x]),
    ...[...t.rpc].sort().map((x) => ['Sunucu işlevi (RPC)', x]),
    ...[...t.olay].sort().map((x) => ['Ölçüm olayı (uzantı)', x]),
  ];
  if (ozel.length) {
    o.push(satir(['Tür', 'Ad', 'Kişisel veri içerir mi', 'Hesap silme kapsıyor mu']), satir(Array(4).fill('---')));
    for (const [tur, x] of ozel) o.push(satir([tur, `\`${x}\``, tur.startsWith('Ölçüm') ? 'hayır (olcum kişisel veri kabul etmez; özellikleri kodla doğrula)' : SOR, tur.startsWith('Ölçüm') ? 'cihaz kimliği hesaba bağlı değil' : SOR]));
  } else o.push('Bulunmadı.');
  o.push('', '## Cihazda kalan veri', '', 'Yerel kayıt (kayit paketi), ayarlar ve bayraklar cihazdan çıkmaz; Play ve App Store beyanına girmez. Bulut kaydı yukarıda.', '');
  return o.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const kl = a.find((x) => !x.startsWith('--'));
  if (!kl || !existsSync(kl)) { console.error('Kullanım: node scripts/veri-envanteri.mjs <oyun-klasoru> [--yaz]'); process.exit(2); }
  const kok = resolve(kl);
  const md = envanter(basename(kok), tara(kok));
  if (a.includes('--yaz')) { mkdirSync(join(kok, 'docs'), { recursive: true }); writeFileSync(join(kok, 'docs/VERI_ENVANTERI.md'), md); console.log(`yazıldı: ${join(kok, 'docs/VERI_ENVANTERI.md')}`); }
  else process.stdout.write(md);
}
