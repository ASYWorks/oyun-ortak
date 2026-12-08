#!/usr/bin/env node
// oyun-ortak'ın kendi Edge Function'larını (supabase/functions/<ad>) kapıdan geçirip gönderir (harness dış incelemesi İ2-E1, 0.31.3).
//   node scripts/islev-gonder.mjs test|canli <işlev…> [--kuru] [--kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik]
// goc-gonder.mjs ile aynı ilke:
// 1) İşlev klasörü yoksa dur. İçerik = supabase/functions/<ad>/ + _shared/ + bunların göreli içe aktardığı depo içi dosyalar
//    (geçişli; ör. sunucu/mod.ts). Depo dışına, .env'e ya da sembolik bağlantıya giden, mutlak/file:/dinamik içe aktarım ve
//    import map sorunu: dur (ajan-kapisi islevKodSorunlari). config.toml `[functions.<ad>]` ayarı gösterilir; entrypoint/import_map/static_files
//    supabase/functions dışındaysa dur (islevAyari; verify_jwt yalnız gösterilir: webhook işlevleri bilerek false).
// 2) Canlıdan önce aynı işlev aynı içerik özetiyle teste gönderilmiş olmalı (yayın günlüğünde tur:"islev" hedef:"test" satırı).
// 3) Kapı (fail-closed): guvenlik-denetcisi ONAY'ı gerekir ve engelleyicidir. ONAY ağacından bu yana içerikteki herhangi bir yol
//    değiştiyse ya da config.toml'daki [functions.<ad>] bölümü farklıysa ONAY geçersiz. .harness/engelleyici.json yok/bozuksa engel;
//    yalnız --kurucu-onayi … --tur kurulum-eksik geçer. Kurucu onayıyla geçilirse olay yazılır (onay-bagi olayYaz).
// 4) --kuru gönderim yapmaz. Göndermeden hemen önce içerik özeti yeniden hesaplanır; kapıdan sonra değiştiyse dur.
// 5) `npx supabase functions deploy <ad> --project-ref <ref> --use-api --yes` (sahte SEND_EMAIL_HOOK_SECRET: config.toml env ister,
//    işlev yayını config göndermez). Her işlev için yayın günlüğüne tur:"islev" satırı (ozet, commit, kapı sonucu).
// ponytail: deploy çalışma ağacından okur; özet karşılaştırmasıyla CLI'nin okuması arasında kısa TOCTOU penceresi kalır
//    (goc-gonder'deki gibi gönderim kopyası gerekirse --workdir <kopya> ile kapatılır).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUVENLIK, denetle, harnessKokuBul, harnessModulu, islevAyari, islevKodSorunlari, korumaDurumu, kurucuTurSorunu, onceMiGit, ayniKodGit, dumanSurumleri, oyunKimligi, tanimModelBul, tanimShaBul } from './ajan-kapisi.mjs';
import { GUNLUK, TURLER, kurucuOnayiOku, olayYaz, ozet } from './onay-bagi.mjs';
import { islemKimligi, jsonl, kilitAl } from './islem.mjs';
import { kabukTirnak } from './kabuk.mjs';

const KOK = resolve(import.meta.dirname, '..');
// goc-gonder.mjs REF ile aynı (orada dışa aktarılmıyor).
const REF = { test: 'vbygbyurswjjmiqrhvmo', canli: 'qzxchutjzhyzzaoxzroh' };
const ICE_AKTARIM = /(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'\n]*)\1/g;
const KOD = /\.(ts|tsx|js|jsx|mjs|mts|cjs|cts)$/i;

/** İşlevin klasörleri (depo köküne göre, / ayraçlı). */
export const islevYollari = (ad) => [`supabase/functions/${ad}`, 'supabase/functions/_shared'];

/** İşlevin içeriği: klasörü + _shared altındaki dosyalar ve bunların göreli içe aktardığı depo içi dosyalar (geçişli; ör.
 *  dogrula-deneme → sunucu/mod.ts). Depo dışına çıkan, .env benzeri, var olmayan ya da yolunda sembolik bağlantı olan hedef
 *  listeye girmez; islevKodSorunlari onu "depo dışı"/"okunamadı" diye durdurur. Klasörde sembolik bağlantı: Error. */
export function islevDosyalari(kok, ad) {
  const set = new Set();
  const gez = (g) => {
    for (const a of readdirSync(join(kok, g))) {
      const r = `${g}/${a}`, st = lstatSync(join(kok, r));
      if (st.isSymbolicLink()) throw new Error(`işlev yolunda sembolik bağlantı/junction: ${r}`);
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
      if (set.has(y) || y.startsWith('..') || /(^|\/)\.env/i.test(y) || !baglantisiz(y) || !lstatSync(join(kok, y)).isFile()) continue;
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

/** config.toml metninden [functions.<ad>] bölümü (okunamazsa null). */
const bolumOku = (parse, metin, ad) => { try { return parse(metin)?.functions?.[ad] ?? {}; } catch { return null; } };

/** Kapı (fail-closed; goc-gonder gocKapisi ile aynı akış). adlar: işlevler; parse: smol-toml; yollar: ONAY'a bağlı yollar
 *  (varsayılan işlev klasörleri + _shared; calistir içe aktarılan depo içi dosyaları da ekler). Döner { gerekenler, engel, kesin, uyari, kurulumEksik? }. */
export async function islevKapisi(kok, adlar, { liste, parse, yollar = adlar.flatMap(islevYollari) } = {}) {
  const kd = korumaDurumu(kok, liste);
  if (kd.kesin.length || kd.engel.length) return { gerekenler: [], engel: kd.engel, kesin: kd.kesin, uyari: kd.uyari };
  let eng; try { eng = JSON.parse(readFileSync(join(kok, '.harness/engelleyici.json'), 'utf8')).engelleyici; } catch { eng = null; }
  if (!Array.isArray(eng)) return { gerekenler: [], kesin: [], kurulumEksik: true, uyari: kd.uyari,
    engel: ['.harness/engelleyici.json yok ya da bozuk: işlev kapısı kurulmadan işlev gönderilmez (kurulumu onar ya da --tur kurulum-eksik)'] };
  const gerekenler = [GUVENLIK];
  const yol = join(kok, '.harness/onaylar.jsonl');
  const kayitlar = jsonl(yol);
  const zorunlu = kd.koruma === 'zorunlu';
  const hk = harnessKokuBul(kok);
  const hm = await harnessModulu(hk, 'onay', zorunlu);
  if (hm.sorun) return { gerekenler, kesin: [], engel: [`harness: ${hm.sorun}`], uyari: [...kd.uyari, ...hk.uyari] };
  const simdi = hm.mod.agacOzeti(kok);
  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const tomlSimdi = existsSync(join(kok, 'supabase/config.toml')) ? readFileSync(join(kok, 'supabase/config.toml'), 'utf8') : '';
  const sonraTetikler = (k) => {
    if (!k.agac || !simdi) return true;
    const d = git('diff', '--name-only', k.agac, simdi, '--', ...yollar);
    if (d.status !== 0 || d.stdout.trim() !== '') return true;
    // config.toml'un yalnız bu işlevlerin bölümü bağlanır (auth ayarı değişince işlev ONAY'ı bozulmasın).
    const eski = git('show', `${k.agac}:supabase/config.toml`);
    return adlar.some((ad) => {
      const a = bolumOku(parse, eski.status === 0 ? eski.stdout : '', ad), b = bolumOku(parse, tomlSimdi, ad);
      return a === null || b === null || JSON.stringify(a) !== JSON.stringify(b);
    });
  };
  const d = denetle({ gerekenler, engelleyici: gerekenler, kayitlar, ataMi: () => true, sonraTetikler,
    oyun: basename(resolve(kok)), tanimSha: (a) => tanimShaBul(a, hk.kok), onceMi: onceMiGit(git), zorunlu,
    ayniKod: ayniKodGit(git), dumanSurumleri: dumanSurumleri(), tanimModel: (a) => tanimModelBul(a, hk.kok) });
  return { gerekenler, kesin: [], engel: d.engel, uyari: [...kd.uyari, ...hk.uyari, ...d.uyari] };
}

/** Varsayılan supabase CLI çalıştırıcı (goc-gonder sbIle ile aynı: sahte hook sırrı, Windows'ta tırnak). */
const sbVarsayilan = (kok) => {
  const env = { ...process.env, SEND_EMAIL_HOOK_SECRET: `v1,whsec_${randomBytes(32).toString('base64')}` };
  const win = process.platform === 'win32';
  return (...a) => spawnSync('npx', ['supabase', ...a.map((x) => (win ? kabukTirnak(x) : x))], { cwd: kok, env, shell: win, stdio: 'inherit' });
};

/** Ana akış; çıkış kodu döner. sb, gunluk, liste, kilit testte enjekte edilir. */
export async function calistir(arg, { kok = KOK, sb, gunluk = GUNLUK, liste, kilit = kilitAl } = {}) {
  const dur = (m, kod = 1) => { console.error(`DUR: ${m}`); return kod; };
  const hedef = arg[0], ref = REF[hedef];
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
  if (kuruMu) { console.log(`--kuru: ${adlar.join(', ')} ${hedef} (${ref}) ortamına gönderilmedi.`); return 0; }

  const git = (...a) => spawnSync('git', ['-C', kok, ...a], { encoding: 'utf8' });
  const commitTam = git('rev-parse', 'HEAD').stdout.trim();
  const kirli = git('status', '--porcelain', '--', ...yollar).stdout.trim() !== '';
  // Canlıya yalnız commit'lenmiş içerik gider: günlükteki commit gönderilenle aynı olmalı (YAPI okuma 9 Ara, bulgu 4).
  if (kirli && hedef === 'canli') return dur('içerik yolları commit edilmemiş değişiklik taşıyor; canlıya yalnız commit edilmiş içerik gider (commit et, teste yeniden gönder)');
  const islem = islemKimligi();
  // Kapıdan sonra içerik değiştiyse ONAY'lanan ile gönderilecek ayrışır.
  for (const ad of adlar) {
    let p; try { p = paketOku(ad); } catch (e) { return dur(e.message); }
    if (p.paket.sha256 !== bilgi[ad].paket.sha256) return dur(`${ad} içeriği kapıdan sonra değişti; yeniden çalıştır`);
  }
  if (k.engel.length) {
    const paket = ozet(adlar.map((ad) => [ad, bilgi[ad].paket.sha256]));
    try { console.log(`  olay: ${olayYaz({ klasor: kok, gunlukYolu: gunluk, kanal: `islev-gonder:${hedef}`, onay: kurucuOnayi, engel: k.engel, commit: commitTam, oyun: 'oyun-ortak', paket, islem })}`); }
    catch (e) { return dur(e.message); }
  }
  const calis = sb ?? sbVarsayilan(kok);
  for (const ad of adlar) {
    console.log(`▸ işlev ${ad} → ${hedef} (${ref})`);
    const r = calis('functions', 'deploy', ad, '--project-ref', ref, '--use-api', '--yes');
    appendFileSync(gunluk, JSON.stringify({ zaman: new Date().toISOString(), klasor: kok, oyun: 'oyun-ortak', tur: 'islev', hedef, ref, islev: ad, islem,
      ozet: bilgi[ad].paket, ayar: bilgi[ad].ayar, commit: commitTam.slice(0, 7), commitTam, kirli, ajanKapisi: { gerekenler: k.gerekenler, engel: k.engel },
      ...(k.engel.length ? { kurucuOnayi: kurucuOnayi.gerekce, kurucuOnayiTur: kurucuOnayi.tur } : {}), sonuc: r.status === 0 ? 'gonderildi' : 'hata' }) + '\n');
    if (r.status !== 0) return dur(`${ad} gönderilemedi (çıkış ${r.status})`);
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));
  process.exit(await calistir(process.argv.slice(2)));
}
