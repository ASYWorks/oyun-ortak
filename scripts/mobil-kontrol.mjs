// Mobil yayın öncesi imza ve sürüm bekçisi (ST-3, kurucu 30 Kasım). Mobil paketler yayinla.mjs'ten değil Codemagic etiketinden
// (android-*, ios-*) ve TWA'da elle çıkar; bu betik etiketi atmadan önce koşulur. Oyun deposuna yazmaz; imza anahtarının
// içeriğini okumaz (yalnız dosya var mı). Kullanım: node scripts/mobil-kontrol.mjs <oyun-klasoru>  → durdu varsa çıkış 1.
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Play hedef API asgarisi: her yıl 31 Ağustos'ta bir artar (yeni uygulama ve güncelleme). PERIYODIK: her Ağustos güncelle.
export const ASGARI_HEDEF_API = 36; // 2026-08-31 asgarisi (2025: 35). Her Ağustos Play duyurusuna bakıp bir artır.

const oku = (y) => (existsSync(y) ? readFileSync(y, 'utf8') : null);
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** Saf denetim: dosya okuyucu ve git (etiket → dosya içeriği) dışarıdan verilir. Döner: [{ durum: 'gecti'|'uyari'|'durdu', ne }]. */
export function denetle({ dosya, etiketteki = () => null, varMi = existsSync, yedekBetigi = '' }) {
  const s = [];
  const ekle = (durum, ne) => s.push({ durum, ne });
  const gradle = dosya('android/app/build.gradle');
  const degiskenler = dosya('android/variables.gradle') ?? '';
  const cm = dosya('codemagic.yaml') ?? '';
  const twa = json(dosya('twa/twa-manifest.json'));
  const kimlik = /applicationId\s+["']([^"']+)/.exec(gradle ?? '')?.[1] ?? twa?.packageId ?? null;

  if (gradle) {
    // Hedef API
    const hedef = Number(/targetSdkVersion\s*=?\s*(\d+)/.exec(gradle)?.[1] ?? /targetSdkVersion\s*=\s*(\d+)/.exec(degiskenler)?.[1]);
    if (!hedef) ekle('uyari', 'Android hedef API düzeyi bulunamadı');
    else if (hedef < ASGARI_HEDEF_API) ekle('durdu', `Android hedef API ${hedef} < Play asgarisi ${ASGARI_HEDEF_API}`);
    else ekle('gecti', `Android hedef API ${hedef} (asgari ${ASGARI_HEDEF_API})`);
    // versionCode
    if (/versionCode\s*\(?\s*\(?System\.getenv\("VERSION_CODE"\)/.test(gradle)) {
      if (/get-latest-build-number/.test(cm) && /VERSION_CODE=\$\(\(LAST \+ 1\)\)/.test(cm)) ekle('gecti', 'Android versionCode Codemagic\'te Play\'deki son numara + 1');
      else ekle('durdu', 'Android versionCode ortam değişkeninden ama codemagic.yaml son numara + 1 vermiyor');
    } else {
      const simdi = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1]);
      const once = Number(/versionCode\s+(\d+)/.exec(etiketteki('android-', 'android/app/build.gradle') ?? '')?.[1]);
      if (!simdi) ekle('uyari', 'Android versionCode okunamadı');
      else if (once && simdi <= once) ekle('durdu', `Android versionCode ${simdi} son android-* etiketindeki ${once}'den büyük değil`);
      else ekle('gecti', `Android versionCode ${simdi}${once ? ` > ${once}` : ' (önceki etiket yok)'}`);
    }
    if (!/android_signing:/.test(cm) && !/signingConfig signingConfigs\.release/.test(gradle)) ekle('uyari', 'Android sürüm imzası tanımlı değil');
  }

  if (twa) {
    const once = json(etiketteki('twa-', 'twa/twa-manifest.json'))?.appVersionCode;
    if (once != null && !(twa.appVersionCode > once)) ekle('durdu', `TWA appVersionCode ${twa.appVersionCode} son twa-* etiketindeki ${once}'den büyük değil`);
    else ekle('gecti', `TWA appVersionCode ${twa.appVersionCode}${once != null ? ` > ${once}` : ' (önceki etiket yok)'}`);
    const anahtar = twa.signingKey?.path;
    if (anahtar && !varMi(anahtar)) ekle('uyari', `TWA imza anahtarı yerinde yok: ${anahtar}`);
    // disari-yedek.sh IMZA_YEDEGI bölümü ~/*-imza/ ve ~/.oyun-ortak/<oyun>/ altındaki anahtarları alır (kurucu 30 Kasım).
    const kapsanir = /[\\/][^\\/]+-imza[\\/][^\\/]+$/.test(anahtar ?? '') || /[\\/]\.oyun-ortak[\\/][^\\/]+[\\/][^\\/]+\.(jks|keystore)$/.test(anahtar ?? '');
    if (anahtar && !(yedekBetigi.includes('IMZA_YEDEGI') && kapsanir)) {
      ekle('uyari', 'TWA imza anahtarı makine dışı yedekte değil (disari-yedek.sh IMZA_YEDEGI yalnız ~/*-imza/ ve ~/.oyun-ortak/<oyun>/ altını alır); kaybolursa Play\'de yükleme anahtarı sıfırlatılmalı');
    }
  }

  // assetlinks: paket adı ve parmak izi (anahtar okunmaz; yalnız beyan tutarlılığı)
  const al = json(dosya('public/.well-known/assetlinks.json'));
  if (twa || al) {
    const hedefler = (al ?? []).map((x) => x.target).filter((t) => t?.namespace === 'android_app');
    const t = hedefler.find((x) => x.package_name === kimlik);
    if (!al) ekle('uyari', 'public/.well-known/assetlinks.json yok (TWA adres çubuğuyla açılır)');
    else if (!t) ekle('durdu', `assetlinks.json'da ${kimlik} paketi yok`);
    else if (!(t.sha256_cert_fingerprints ?? []).some((p) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(p))) ekle('durdu', 'assetlinks.json\'da geçerli SHA-256 parmak izi yok');
    else ekle('gecti', `assetlinks.json ${kimlik}, ${t.sha256_cert_fingerprints.length} parmak izi (Play Console → Uygulama bütünlüğü'ndeki imza anahtarıyla elle karşılaştır)`);
    const twaIz = twa?.fingerprints?.map((f) => f.value ?? f) ?? [];
    if (t && twaIz.length && !twaIz.every((p) => t.sha256_cert_fingerprints.includes(p))) ekle('durdu', 'twa-manifest parmak izleri assetlinks.json\'da yok');
  }

  // iOS
  if (/ios_signing:/.test(cm)) {
    if (/distribution_type:\s*app_store/.test(cm)) ekle('gecti', 'iOS imzası Codemagic otomatik yönetiminde (sertifika ve profil bitişi Codemagic/App Store Connect\'te; yılda bir bak)');
    if (!/get-latest-testflight-build-number/.test(cm)) ekle('uyari', 'iOS derleme numarası otomatik artmıyor');
  } else if (existsSafe(dosya, 'ios/App/App.xcodeproj/project.pbxproj')) ekle('uyari', 'iOS projesi var ama codemagic.yaml\'da ios_signing yok');

  if (!s.length) ekle('uyari', 'mobil yapılandırma bulunamadı (android/, twa/, codemagic.yaml)');
  return s;
}
const existsSafe = (dosya, y) => dosya(y) != null;

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const klasor = process.argv[2];
  if (!klasor || !existsSync(klasor)) { console.error('Kullanım: node scripts/mobil-kontrol.mjs <oyun-klasoru>'); process.exit(2); }
  const git = (...a) => spawnSync('git', ['-C', klasor, ...a], { encoding: 'utf8' });
  const etiketteki = (onek, yol) => {
    const e = git('tag', '--list', `${onek}*`, '--sort=-creatordate').stdout.split('\n').filter(Boolean)[0];
    if (!e) return null;
    const r = git('show', `${e}:${yol}`);
    return r.status === 0 ? r.stdout : null;
  };
  const sonuc = denetle({
    dosya: (y) => oku(join(klasor, y)),
    etiketteki,
    yedekBetigi: oku(join(import.meta.dirname, 'disari-yedek.sh')) ?? '',
  });
  const im = { gecti: 'geçti', uyari: 'uyarı', durdu: 'DURDU' };
  for (const x of sonuc) console.log(`${im[x.durum]}: ${x.ne}`);
  process.exit(sonuc.some((x) => x.durum === 'durdu') ? 1 : 0);
}
