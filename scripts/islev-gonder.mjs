#!/usr/bin/env node
// oyun-ortak'ın kendi Edge Function'larını (supabase/functions/<ad>) kapıdan geçirip gönderir (harness dış incelemesi İ2-E1, 0.31.3).
//   node scripts/islev-gonder.mjs test|canli <işlev…> [--kuru] [--kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik]
// goc-gonder.mjs ile aynı ilke:
// 1) İşlev klasörü yoksa dur. İçerik = supabase/functions/<ad>/ + _shared/ + bunların göreli içe aktardığı depo içi dosyalar
//    (geçişli; ör. sunucu/mod.ts). Depo dışına, gizli değer yoluna (GIZLI_YOL), sert bağa ya da sembolik bağlantıya giden, mutlak/file:/dinamik içe aktarım ve
//    import map sorunu: dur (ajan-kapisi islevKodSorunlari). config.toml `[functions.<ad>]` ayarı gösterilir; entrypoint/import_map/static_files
//    supabase/functions dışındaysa dur (islevAyari; verify_jwt yalnız gösterilir: webhook işlevleri bilerek false).
// 2) Canlıdan önce aynı işlev aynı içerik özetiyle teste gönderilmiş olmalı (yayın günlüğünde tur:"islev" hedef:"test" satırı).
// 3) Kapı (fail-closed): guvenlik-denetcisi ONAY'ı gerekir ve engelleyicidir. ONAY ağacından bu yana içerikteki herhangi bir yol
//    değiştiyse ya da config.toml'daki [functions.<ad>] bölümü farklıysa ONAY geçersiz. .harness/engelleyici.json yok/bozuksa engel;
//    yalnız --kurucu-onayi … --tur kurulum-eksik geçer. Kurucu onayıyla geçilirse olay yazılır (onay-bagi olayYaz).
// 4) --kuru gönderim yapmaz. Göndermeden önce içerik gönderim kopyasına alınır, özet kopyadan yeniden hesaplanır; kapıdan sonra değiştiyse dur.
// 5) `npx supabase functions deploy <ad> --project-ref <ref> --use-api --workdir <kopya> --yes` (sahte SEND_EMAIL_HOOK_SECRET: config.toml env ister,
//    işlev yayını config göndermez). Her işlev için yayın günlüğüne tur:"islev" satırı (ozet, commit, kapı sonucu).
// TOCTOU (OO-1, 9 Ara): içerik + config.toml geçici gönderim kopyasına bir kez okunur; özet kopyadan yeniden hesaplanıp kapıdaki
//    özetle karşılaştırılır, deploy `--workdir <kopya>` ile kopyadan okur. Canlıda içerikteki her dosya git'te izlenmeli
//    (gitignore'lu/izlenmeyen dosya kirli sayılmaz; günlükteki commit gönderilenle aynı olsun).
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GIZLI_YOL, GUVENLIK, canliyaKirli, islevAyari, islevKodSorunlari, kirliYollar, kurucuTurSorunu, oyunKimligi, ortakKapi, refOf } from './ajan-kapisi.mjs';
import { GUNLUK, TURLER, kurucuOnayiOku, olayYaz, ozet } from './onay-bagi.mjs';
import { islemKimligi, jsonl, kilitAl } from './islem.mjs';
import { supabaseCalistir, supabaseIskeleti } from './kabuk.mjs';

const KOK = resolve(import.meta.dirname, '..');
const ICE_AKTARIM = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'\n]*)\1/g;
const KOD = /\.(ts|tsx|js|jsx|mjs|mts|cjs|cts)$/i;

/** İşlevin klasörleri (depo köküne göre, / ayraçlı). */
export const islevYollari = (ad) => [`supabase/functions/${ad}`, 'supabase/functions/_shared'];

/** İşlevin içeriği: klasörü + _shared altındaki dosyalar ve bunların göreli içe aktardığı depo içi dosyalar (geçişli; ör.
 *  dogrula-deneme → sunucu/mod.ts). Depo dışına çıkan, gizli değer yolu (GIZLI_YOL), var olmayan, sert bağlı ya da yolunda
 *  sembolik bağlantı olan hedef listeye girmez; islevKodSorunlari onu "depo dışı"/"okunamadı" diye durdurur. Klasörde sembolik
 *  bağlantı, sert bağ (nlink > 1) ya da gizli değer yolu: Error. */
export function islevDosyalari(kok, ad) {
  const set = new Set();
  const gez = (g) => {
    for (const a of readdirSync(join(kok, g))) {
      const r = `${g}/${a}`, st = lstatSync(join(kok, r));
      if (st.isSymbolicLink()) throw new Error(`işlev yolunda sembolik bağlantı/junction: ${r}`);
      if (GIZLI_YOL.test(r)) throw new Error(`işlev yolunda gizli değer taşıyabilecek dosya/klasör (gönderilmez): ${r}`);
      if (st.isFile() && st.nlink > 1) throw new Error(`işlev yolunda sert bağ (nlink ${st.nlink}): ${r}`);
      st.isDirectory() ? gez(r) : set.add(r);
    }
  };
  for (const y of islevYollari(ad)) if (existsSync(join(kok, y))) gez(y);
  const baglantisiz = (y) => y.split('/').every((_, i, p) => { try { return !lstatSync(join(kok, ...p.slice(0, i + 1))).isSymbolicLink(); } catch { return false; } });
  const kuyruk = [...set];
  while (kuyruk.length) {
    const f = kuyruk.shift();
    if (!KOD.test(f)) continue;
    for (const m of readFileSync(join(kok, f), 'utf8').matchAll(ICE_AKTARIM)) {
      if (!/^\.\.?[\\/]/.test(m[2])) continue;
      const y = posix.normalize(posix.join(posix.dirname(f), m[2].replaceAll('\\', '/')));
      if (set.has(y) || y.startsWith('..')) continue;
      if (GIZLI_YOL.test(y)) throw new Error(`içe aktarılan dosya gizli değer yolu (gönderilmez): ${f} → ${y}`);
      if (!baglantisiz(y) || !lstatSync(join(kok, y)).isFile()) continue;
      if (lstatSync(join(kok, y)).nlink > 1) throw new Error(`içe aktarılan dosya sert bağ: ${f} → ${y}`);
      set.add(y); kuyruk.push(y);
    }
  }
  return [...set].sort();
}

/** İçe aktarım ve config bölümü sorunları (saf; oku(yol): metin|null). dosyalar: islevDosyalari; bolum: [functions.<ad>] (yoksa {}). */
export function islevSorunlari(ad, dosyalar, oku, bolum = {}) {
  // config bölümü: verify_jwt yalnız gösterilir; entrypoint/import_map/static_files supabase/functions dışındaysa sorun.
  const ia = islevAyari('', () => ({ functions: { [ad]: bolum } }));
  const sorun = ia.sorun.filter((s) => !/^verify_jwt\b/i.test(s)).map((s) => `config.toml [functions.${ad}]: ${s}`);
  // Mutlak/file:/dinamik/depo dışı içe aktarım, import map: ortak denetim. oku yalnız içerik listesini okur (dışı → "okunamadı").
  const icerik = new Set(dosyalar);
  sorun.push(...islevKodSorunlari(dosyalar, (y) => (icerik.has(y) ? oku(y) : null), ia.haritalar));
  return [...new Set(sorun)];
}

/** Aynı işlev aynı içerik özetiyle teste gönderildi mi (saf; satirlar: yayın günlüğü). */
export const testeGitti = (satirlar, ad, sha) => satirlar.some((s) => s?.tur === 'islev' && s.hedef === 'test' && s.islev === ad
  && s.ozet?.sha256 === sha && s.sonuc === 'gonderildi');

/** Gönderim kopyası: dosyalar (depo köküne göre) aynı göreli yapıyla geçici klasöre; supabase/config.toml diskten değil kapının
 *  denetlediği metinden (toml) yazılır; seed.sql ve templates/ supabaseIskeleti'nden. Döner { dizin, sil }. */
export function gonderimKopyasi(kok, dosyalar, toml) {
  const dizin = mkdtempSync(join(tmpdir(), 'islev-kopya-'));
  const sil = () => rmSync(dizin, { recursive: true, force: true, maxRetries: 3 });
  try {
    for (const f of dosyalar) {
      mkdirSync(dirname(join(dizin, f)), { recursive: true });
      writeFileSync(join(dizin, f), readFileSync(join(kok, f)));
    }
    supabaseIskeleti(kok, dizin, toml);
    return { dizin, sil };
  } catch (e) { try { sil(); } catch { /* asıl hatayı örtme */ } throw e; }
}

/** config.toml metninden [functions.<ad>] bölümü (okunamazsa null). */
const bolumOku = (parse, metin, ad) => { try { return parse(metin)?.functions?.[ad] ?? {}; } catch { return null; } };

/** Kapı (fail-closed; goc-gonder gocKapisi ile aynı akış). adlar: işlevler; parse: smol-toml; yollar: ONAY'a bağlı yollar
 *  (varsayılan işlev klasörleri + _shared; calistir içe aktarılan depo içi dosyaları da ekler). Döner { gerekenler, engel, kesin, uyari, kurulumEksik? }. */
export async function islevKapisi(kok, adlar, { liste, parse, yollar = adlar.flatMap(islevYollari) } = {}) {
  const tomlSimdi = existsSync(join(kok, 'supabase/config.toml')) ? readFileSync(join(kok, 'supabase/config.toml'), 'utf8') : '';
  return ortakKapi(kok, { liste, gerekenler: [GUVENLIK], ad: 'işlev', tetik: ({ simdi, git }) => (k) => {
    if (!k.agac || !simdi) return true;
    const d = git('diff', '--name-only', k.agac, simdi, '--', ...yollar);
    if (d.status !== 0 || d.stdout.trim() !== '') return true;
    // config.toml'un yalnız bu işlevlerin bölümü bağlanır (auth ayarı değişince işlev ONAY'ı bozulmasın).
    const eski = git('show', `${k.agac}:supabase/config.toml`);
    return adlar.some((ad) => {
      const a = bolumOku(parse, eski.status === 0 ? eski.stdout : '', ad), b = bolumOku(parse, tomlSimdi, ad);
      return a === null || b === null || JSON.stringify(a) !== JSON.stringify(b);
    });
  } });
}

/** Ana akış; çıkış kodu döner. sb, gunluk, liste, kilit testte enjekte edilir. */
export async function calistir(arg, { kok = KOK, sb, gunluk = GUNLUK, liste, kilit = kilitAl } = {}) {
  const dur = (m, kod = 1) => { console.error(`DUR: ${m}`); return kod; };
  const hedef = arg[0], ref = refOf(hedef);
  const adlar = [];
  for (let i = 1; i < arg.length; i++) {
    if (arg[i] === '--kurucu-onayi' || arg[i] === '--tur') i++;
    else if (!arg[i].startsWith('--')) adlar.push(arg[i]);
  }
  if (!ref || !adlar.length) return dur('kullanım: node scripts/islev-gonder.mjs test|canli <işlev…> [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]', 2);
  let kurucuOnayi;
  try { kurucuOnayi = kurucuOnayiOku(arg, TURLER); } catch (e) { return dur(e.message, 2); }
  const kuruMu = arg.includes('--kuru');
  for (const ad of adlar) if (!/^[a-z0-9][\w-]*$/i.test(ad) || !existsSync(join(kok, 'supabase/functions', ad)))
    return dur(`işlev yok: supabase/functions/${ad}/`);
  if (!kuruMu) {
    try { const kl = kilit(`${oyunKimligi(kok, liste)}-${hedef}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
    catch (e) { return dur(e.message); }
  }
  let parse;
  try { ({ parse } = await import('smol-toml')); } catch { return dur('smol-toml yok: oyun-ortak kökünde npm ci'); }
  const toml = existsSync(join(kok, 'supabase/config.toml')) ? readFileSync(join(kok, 'supabase/config.toml'), 'utf8') : '';
  const oku = (y) => { try { return readFileSync(join(kok, y), 'utf8'); } catch { return null; } };
  const paketOku = (ad) => { const ds = islevDosyalari(kok, ad); return { ds, paket: ozet(ds.map((f) => [f, readFileSync(join(kok, f))])) }; };
  const bilgi = {};
  for (const ad of adlar) {
    const bolum = bolumOku(parse, toml, ad);
    if (bolum === null) return dur('supabase/config.toml okunamadı');
    let p; try { p = paketOku(ad); } catch (e) { return dur(e.message); }
    const sorun = islevSorunlari(ad, p.ds, oku, bolum);
    if (sorun.length) return dur(`${ad}:\n  ${sorun.join('\n  ')}`);
    bilgi[ad] = { ayar: bolum, paket: p.paket, ds: p.ds };
    console.log(`▸ ${ad}: ${p.paket.dosya} dosya, özet ${p.paket.sha256.slice(0, 12)}; [functions.${ad}] ${JSON.stringify(bolum)}${bolum.verify_jwt === false ? ' (verify_jwt=false: JWT denetlenmez)' : ''}`);
  }
  if (hedef === 'canli') {
    const satirlar = jsonl(gunluk);
    const eksik = adlar.filter((ad) => !testeGitti(satirlar, ad, bilgi[ad].paket.sha256));
    if (eksik.length) return dur(`önce aynı içerikle teste gönder (yayın günlüğünde tur:"islev" test satırı yok): ${eksik.join(', ')}`);
  }

  const yollar = [...new Set(adlar.flatMap((ad) => [...islevYollari(ad), ...bilgi[ad].ds]))];
  const k = await islevKapisi(kok, adlar, { liste, parse, yollar });
  console.log(`▸ ajan kapısı: gereken ${k.gerekenler.join(', ') || '-'}`);
  for (const u of k.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
  if (k.kesin.length) return dur(`${k.kesin.join('; ')}. Kurucu onayıyla geçilmez: harness kurulumunu onar.`);
  if (k.engel.length && !kurucuOnayi) return dur(`${k.engel.join('; ')}. guvenlik-denetcisi'ni çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür>`);
  const ts = k.engel.length ? kurucuTurSorunu(k.engel, kurucuOnayi.tur) : null;
  if (ts) return dur(ts);
  if (k.kurulumEksik && kurucuOnayi.tur !== 'kurulum-eksik') return dur('işlev kapısı kurulumu eksik; yalnız --tur kurulum-eksik ile geçilir');
  if (k.engel.length) console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${k.engel.join('; ')})`);
  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const commitTam = git('rev-parse', 'HEAD').stdout.trim();
  const kirli = kirliYollar(kok, yollar);
  // Canlıya yalnız commit'lenmiş içerik gider: günlükteki commit gönderilenle aynı olmalı (YAPI okuma 9 Ara, bulgu 4).
  if (canliyaKirli(hedef, kirli)) return dur('içerik yolları commit edilmemiş değişiklik taşıyor; canlıya yalnız commit edilmiş içerik gider (commit et, teste yeniden gönder)');
  if (hedef === 'canli') {
    const izli = new Set(git('ls-files', '-z', '--', ...yollar).stdout.split('\0'));
    const izsiz = [...new Set(adlar.flatMap((ad) => bilgi[ad].ds))].filter((f) => !izli.has(f));
    if (izsiz.length) return dur(`içerikte git'te izlenmeyen dosya var (gitignore'lu ya da eklenmemiş): ${izsiz.join(', ')}`);
  }
  if (kuruMu) { console.log(`--kuru: ${adlar.join(', ')} ${hedef} (${ref}) ortamına gönderilmedi.`); return 0; }

  const islem = islemKimligi();
  // Gönderim kopyası: deploy bundan okur; kopyanın özeti kapıdaki özetle aynı değilse ONAY'lanan ile gönderilecek ayrışır.
  const tomlSon = existsSync(join(kok, 'supabase/config.toml')) ? readFileSync(join(kok, 'supabase/config.toml'), 'utf8') : '';
  if (tomlSon !== toml) return dur('supabase/config.toml kapıdan sonra değişti; yeniden çalıştır');
  let kopya;
  try { kopya = gonderimKopyasi(kok, [...new Set(adlar.flatMap((ad) => bilgi[ad].ds))], toml); } catch (e) { return dur(`gönderim kopyası hazırlanamadı: ${e.message}`); }
  // Silme hatası (Windows EBUSY vb.) akışı düşürmez, klasör yoluyla uyarılır. Kopyada gizli değer yolu (GIZLI_YOL) ve sert
  // bağ yok (islevDosyalari durdurur); kalan kopya yalnız işlev kodu + config.toml/seed/templates taşır.
  const kopyaSil = () => { try { kopya.sil(); } catch (e) { console.error(`UYARI: gönderim kopyası silinemedi, elle sil: ${kopya.dizin} (${e.code ?? e.message})`); } };
  process.on('exit', kopyaSil); // SIGINT/SIGTERM process.exit'i finally'yi atlar
  try {
    for (const ad of adlar) {
      const sha = ozet(bilgi[ad].ds.map((f) => [f, readFileSync(join(kopya.dizin, f))])).sha256;
      if (sha !== bilgi[ad].paket.sha256) return dur(`${ad} içeriği kapıdan sonra değişti; yeniden çalıştır`);
    }
    if (k.engel.length) {
      const paket = ozet(adlar.map((ad) => [ad, bilgi[ad].paket.sha256]));
      try { console.log(`  olay: ${olayYaz({ klasor: kok, gunlukYolu: gunluk, kanal: `islev-gonder:${hedef}`, onay: kurucuOnayi, engel: k.engel, commit: commitTam, oyun: 'oyun-ortak', paket, islem })}`); }
      catch (e) { return dur(e.message); }
    }
    const calis = sb ?? supabaseCalistir(kok, { stdio: 'inherit' });
    for (const ad of adlar) {
      console.log(`▸ işlev ${ad} → ${hedef} (${ref})`);
      const r = calis('functions', 'deploy', ad, '--project-ref', ref, '--use-api', '--workdir', kopya.dizin, '--yes');
      appendFileSync(gunluk, JSON.stringify({ zaman: new Date().toISOString(), klasor: kok, oyun: 'oyun-ortak', tur: 'islev', hedef, ref, islev: ad, islem,
        ozet: bilgi[ad].paket, ayar: bilgi[ad].ayar, commit: commitTam.slice(0, 7), commitTam, kirli, ajanKapisi: { gerekenler: k.gerekenler, engel: k.engel },
        ...(k.engel.length ? { kurucuOnayi: kurucuOnayi.gerekce, kurucuOnayiTur: kurucuOnayi.tur } : {}), sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
      if (r.status !== 0) return dur(`${ad} gönderilemedi (çıkış ${r.status})`);
    }
    return 0;
  } finally { kopyaSil(); process.off('exit', kopyaSil); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));
  process.exit(await calistir(process.argv.slice(2)));
}
