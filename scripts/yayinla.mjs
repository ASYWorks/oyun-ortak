#!/usr/bin/env node
// Oyun yayını: temiz kopya → kilit dosyasından kurulum → (işlev oyun-test → işlev e2e) → istemci e2e (oyun-test) → canlı ortamla derleme → paket denetimi
//   → (işlev oyun-canli) → Pages → canlı doğrulama → günlük. Canlıya hiçbir şey denetimler bitmeden gitmez.
// Kullanım (oyun oturumu, kurucu onayıyla):
//   node C:/Projeler/oyunlar/_ortak/oyun-ortak/scripts/yayinla.mjs <oyun-klasoru> <commit> [--islev] [--kuru]
//   --islev : yayin.json'daki Edge Function'ları önce oyun-test'e yükler, islevE2e'yi orada koşar; canlıya paket denetiminden sonra.
//     Harness kurulu oyunda kapıda guvenlik-denetcisi gereken ve engelleyici, ONAY bütün izlenen ağaca bağlı; kurulu değilse uyarı.
//     config.toml ve işlev kodu ayar engeli her oyunda (yalnız --tur risk-kabul). Ayrıntı docs/YAYIN.md.
//   --kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik : harness ajan kapısını geçer
//     (kurucu 30 Kasım; tür 1 Aralık). Gerekçe ve tür günlüğe, olay <oyun>/.harness/olaylar.jsonl'e yazılır (scripts/onay-bagi.mjs).
//   --geri <commit> : önceki pakete dönüş (2 Aralık). Commit bu oyunda daha önce zorunlu korumada ONAY'larla `yayinda` olduysa kapı
//     son yayın tabanı olmadan o commit'in ONAY'larını değerlendirir ve yalnız tanım özeti kaymasını affeder (RED, kayıt yok,
//     kurulum/liste engeli kalır; kalan engel yalnız --tur risk-kabul ile); derlenen paket o yayınınkiyle aynı değilse durur. Günlükte geri_donus:true. Yoksa normal kapı.
//   --kuru  : derler ve denetler, hiçbir şey yüklemez (işlev de yüklenmez; islevE2e dağıtılmış test sürümüne dayandığı için atlanır).
// Çıkış: 0 yalnız canlı doğrulama geçince (kuru koşuda denetim geçince); başka her durumda 1.
// Oyun deposunda yayin.json gerekir (biçim: docs/YAYIN.md). Gizli değerler ekrana ve dosyaya yazılmaz.
// Her yayın ~/.oyun-ortak/yayin-gunlugu.jsonl dosyasına bir satır yazar; oyun-ortak oturumu son kontrolü buradan yapar.
// v0.29.0: oyun+ortam kilidi (~/.oyun-ortak/kilit), korunan oyun listesi (korunan-oyunlar.json), canlı adımdan önce
// tur:"yayin-ilerleme" ara satırı ve yarım kalan önceki işlemin canlı durum sorgusu (docs/YAYIN.md).
// v0.30.0: yarım işlem karar tablosu (islem.mjs yarimKarar): hedef canlıdaysa kanıt kaydedilir ve yinelenmez; hiçbir bileşen
// uygulanmadıysa aynı işlem kimliğiyle yeniden denenir; kısmi ya da sorgulanamıyorsa canlı yazma durur (tablo + toparlanma adımı;
// elle toparlandıktan sonra --toparlandi <islem>). Commit'te yayin.json varsa --ayar reddedilir (kapı atlatma).
// 2 Aralık: yayin.json "render": {"servis": "<ad|srv-id>"} varsa Pages doğrulamasından sonra aynı işlemde Render'a o commit yayınlanır
// (scripts/render.mjs; Sticky Ten autoDeploy kapalı, sunucu yalnız buradan). Render bileşeni yarım işlem tablosunda.
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { dizinOzeti, icerikDogrula, icerikDogrulaKarar, kurucuOnayiOku, olayYaz } from './onay-bagi.mjs';
import { bilinenGizliler, paketGizliTara } from './gizli-ile.mjs';
import { belgeIstisnasiDenetle, geriKaynak, geriPaketDenetle, geriTurSorunu, harnessKokuBul, kapi, kurucuTurSorunu, oyunKimligi } from './ajan-kapisi.mjs';
import { renderDurum, renderServisId, renderYayinla } from './render.mjs';
import { PAKET_DOSYASI, canliDogrula, canliKanit, islemKimligi, jsonl, kilitAl, yarimDurum, yarimIslem, yarimKarar } from './islem.mjs';

const ORTAK = resolve(import.meta.dirname, '..');
const PANEL = resolve(ORTAK, '../panel');
const GIZLI = join(homedir(), '.oyun-ortak');
const CANLI = 'qzxchutjzhyzzaoxzroh', TEST = 'vbygbyurswjjmiqrhvmo';
const HESAP = '892ca6bcc76288fe789a4371820362ed';

const arg = process.argv.slice(2);
const bayrak = (b) => arg.includes(b);
const [klasorArg, konum] = arg.filter((a, i) => !a.startsWith('--') && !['--ayar', '--kurucu-onayi', '--tur', '--toparlandi', '--geri'].includes(arg[i - 1]));
// --geri <commit> (2 Aralık): önceki pakete dönüş; commit konum argümanı yerine ya da onunla aynı verilir.
const geriArg = bayrak('--geri') ? arg[arg.indexOf('--geri') + 1] : null;
if (bayrak('--geri') && (!geriArg || geriArg.startsWith('--') || (konum && konum !== geriArg))) { console.error('kullanım: yayinla.mjs <oyun-klasoru> --geri <commit>'); process.exit(2); }
const commit = konum ?? geriArg;
if (!klasorArg || !commit) { console.error('kullanım: yayinla.mjs <oyun-klasoru> <commit> [--islev] [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]'); process.exit(2); }
let kurucuOnayi;
try { kurucuOnayi = kurucuOnayiOku(arg); } catch (e) { console.error(e.message); process.exit(2); }
const KLASOR = resolve(klasorArg);
const kuru = bayrak('--kuru');

const gizle = (s) => String(s).replace(/eyJ[A-Za-z0-9._-]{20,}/g, '<jwt>').replace(/sb_secret_[A-Za-z0-9_-]+/g, '<gizli>');
const dur = (m) => { console.error('DURDU: ' + gizle(m)); gunluk({ sonuc: 'durdu', neden: gizle(m) }); process.exit(1); };
let temizTmp = null; // [KAYNAK, GECICI]: temiz kopya hazır olunca dolar (aşağıda)
function calis(komut, { cwd = KLASOR, env = {}, sessiz = false, izin = false, stdout = false } = {}) {
  const tmp = temizTmp && cwd === temizTmp[0] ? { TEMP: temizTmp[1], TMP: temizTmp[1], TMPDIR: temizTmp[1] } : {};
  const r = spawnSync(komut, { cwd, env: { ...process.env, ...tmp, ...env }, shell: true, encoding: 'utf8', maxBuffer: 64 << 20 });
  const cikti = (r.stdout || '') + (r.stderr || '');
  if (!sessiz) process.stdout.write(gizle(cikti.split('\n').slice(-15).join('\n')) + '\n');
  if (r.status !== 0 && !izin) {
    // Tam çıktı iş klasörüne yazılır (BG 23 Kasım: aralıklı düşmenin nedeni ekranda görünmüyordu). r.error: ENOBUFS, zaman aşımı vb.
    let yol = '';
    if (temizTmp) {
      yol = join(dirname(temizTmp[1]), 'durdu.log');
      writeFileSync(yol, gizle(`$ ${komut}\ncwd: ${cwd}\nçıkış: ${r.status} ${r.error ? r.error.message : ''}\n\n${cikti}`));
    }
    dur(`${komut.slice(0, 160)} … çıkış ${r.status}${r.error ? ` (${r.error.message})` : ''}${yol ? `\ntam çıktı: ${yol}` : ''}\n${cikti.slice(-1500)}`);
  }
  return stdout ? r.stdout || '' : cikti;
}
const envOku = (ad) => Object.fromEntries(readFileSync(join(GIZLI, ad), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));

const GUNLUK = join(GIZLI, 'yayin-gunlugu.jsonl');
// islem: bu çalıştırmanın kimliği; adimlar: tamamlanan adımlar; onceki/hedef: sürüm (commit, paket); canli_dogrulama (1 Aralık).
const kayit = { zaman: new Date().toISOString(), klasor: KLASOR, commit, kuru, islev: bayrak('--islev'), islem: islemKimligi(), adimlar: [] };
function gunluk(ek) { if (kuru) return; appendFileSync(GUNLUK, JSON.stringify({ ...kayit, ...ek }) + '\n'); }
const adim = (a) => kayit.adimlar.push(a);
// Canlı adıma girmeden önce ara satır (tur:"yayin-ilerleme"): süreç ölürse bir sonraki çalıştırma yarım işlemi buradan bulur.
const ilerleme = (basliyor) => appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), baslangic: kayit.zaman, klasor: KLASOR,
  oyun: kayit.oyun, tur: 'yayin-ilerleme', islem: kayit.islem, commitTam: kayit.commitTam, adimlar: kayit.adimlar, basliyor, onceki: kayit.onceki, hedef: kayit.hedef }) + '\n');

// 0) Tek etkin yayın: oyun+ortam kilidi (canlı; --islev'de test de). Kuru koşu kilit almaz. Kilit alınamazsa günlüğe yazılmaz.
if (!kuru) {
  for (const ortamAdi of ['canli', ...(bayrak('--islev') ? ['test'] : [])]) {
    try { const kl = kilitAl(`${oyunKimligi(KLASOR)}-${ortamAdi}`); if (kl.uyari) console.log('UYARI ' + kl.uyari); process.on('exit', kl.birak); }
    catch (e) { console.error('DURDU: ' + e.message); process.exit(1); }
  }
}

// 1) Ayar ve temiz kopya
const tamCommit = calis(`git rev-parse --verify "${commit}^{commit}"`, { sessiz: true, stdout: true }).trim();
kayit.commit = tamCommit.slice(0, 7); // eski kısa alan korunur
kayit.commitTam = tamCommit;
const gecmis = jsonl(GUNLUK);
const sonYayin = gecmis.filter((g) => g.sonuc === 'yayinda' && !g.kuru && !g.tur && String(g.klasor ?? '').toLowerCase() === KLASOR.toLowerCase()).at(-1);
kayit.onceki = sonYayin ? { commit: sonYayin.commitTam ?? sonYayin.commit, paket: sonYayin.paket?.sha256 ?? null, kanit: sonYayin.hedef?.kanit ?? null } : null;
kayit.hedef = { commit: tamCommit };
const ayarIndeks = arg.indexOf('--ayar');
// --ayar yalnız yayin.json henüz commit'lenmemişken: commit'te varsa reddedilir (kapı ve denetimler commit'teki ayarla koşar; v0.30.0).
if (ayarIndeks >= 0 && spawnSync('git', ['-C', KLASOR, 'cat-file', '-e', `${tamCommit}:yayin.json`]).status === 0)
  dur(`--ayar reddedildi: ${kayit.commit} commit'inde yayin.json var; ayar yalnız commit'ten okunur (değişikliği commit'le)`);
// yayin.json commit'ten okunur; --ayar <dosya> yalnız ilk kurulumda (dosya henüz commit'lenmemişken) ve günlüğe yazılır.
const ayar = JSON.parse(ayarIndeks >= 0 ? readFileSync(resolve(arg[ayarIndeks + 1]), 'utf8') : calis(`git show ${tamCommit}:yayin.json`, { sessiz: true, stdout: true }));
if (ayarIndeks >= 0) kayit.ayarDosyasi = resolve(arg[ayarIndeks + 1]);
// 1b) Harness ajan kapısı (kurucu 30 Kasım): harness kuruluysa ya da oyun korunan listede "zorunlu"ysa açık (scripts/ajan-kapisi.mjs).
let gecisOlayi = null; // kurucu onayıyla geçildiyse olay, paket özeti hesaplanınca yazılır
let kapiSonuc = null; // belge istisnası paket özetiyle doğrulanır (v0.30.1)
// Önceki pakete dönüş (--geri): bu commit bu oyunda zorunlu korumada ONAY'larla yayında olmuşsa (geriKaynak olumlu kanıt) kapı o
// commit'in ONAY'larını taban olmadan değerlendirir, yalnız tanım kaymasını affeder; paket o yayınınkiyle aynı olmalı. Yoksa normal kapı.
const geri = geriArg ? geriKaynak(gecmis, { oyun: ayar.oyun, klasor: KLASOR, commitTam: tamCommit }) : null;
if (geriArg) console.log(geri ? `▸ geri dönüş: ${tamCommit.slice(0, 7)} ${geri.zaman} yayınının ONAY'ları değerlendirilecek, yalnız tanım kayması affedilir (paket ${geri.paket.sha256.slice(0, 12)} eşleşmeli)`
  : `▸ geri dönüş: ${tamCommit.slice(0, 7)} için zorunlu korumada ONAY'larla geçmiş önceki yayın yok; normal kapı`);
{
  // --islev (kurucu 3 Aralık): harness kurulu oyunda guvenlik-denetcisi gereken ve engelleyici (--kuru dahil), ONAY bütün ağaca bağlı.
  const k = kapiSonuc = await kapi(KLASOR, tamCommit, GUNLUK, { geri: geri ?? undefined, islev: bayrak('--islev') });
  if (geri) { kayit.geri_donus = true; kayit.geri_kaynak = { islem: geri.islem ?? null, zaman: geri.zaman, paket: geri.paket.sha256 }; }
  if (k) {
    kayit.ajanKapisi = { gerekenler: k.gerekenler, engel: k.engel, kesin: k.kesin, uyari: k.uyari, koruma: k.koruma, ...(k.islev ? { islev: k.islev } : {}) };
    console.log(`▸ ajan kapısı (${k.koruma ?? 'liste okunamadı'}): gereken ${k.gerekenler.join(', ') || '-'}`);
    if (k.engelleyiciKaynak) {
      const ek = k.engelleyiciKaynak; kayit.ajanKapisi.engelleyiciKaynak = ek;
      console.log(`  engelleyici: ${ek.etkin.join(', ') || '-'} (paket: ${ek.paket?.join(', ') ?? 'okunamadı'}; proje: ${ek.proje?.join(', ') ?? 'yok'})`);
    }
    for (const u of k.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
    if (k.kesin.length) dur(`${k.kesin.join('; ')}. Kurucu onayıyla geçilmez: harness kurulumunu onar`);
    // Test kapsamı kaybı yayını durdurmaz; uyarı ve günlük alanı (kurucu 1 Aralık).
    const kk = k.kapsamKaybi;
    if (kk && (kk.silinen.length || kk.atlanan.length)) {
      kayit.kapsam_kaybi = kk;
      console.log(`  UYARI test kapsamı kaybı: silinen ${kk.silinen.length}, atlanan ${kk.atlanan.length}`);
      for (const x of [...kk.silinen.map((f) => `silindi ${f}`), ...kk.atlanan].slice(0, 20)) console.log(`    ${x}`);
    }
    // --geri'de kalan engel yalnız --tur risk-kabul ile (kurucu 2 Aralık); engel yoksa normal kapı gibi geçer.
    if (geri && k.engel.length) { const gs = geriTurSorunu(k.engel, kurucuOnayi?.tur); if (gs) dur(gs); }
    if (k.engel.length && kurucuOnayi) {
      const ts = kurucuTurSorunu(k.engel, kurucuOnayi.tur); if (ts) dur(ts);
      // Kurucu onayı bu işlemin tek kullanımlık karar kaydıdır (karar_id; olay paket özetiyle yazılır, v0.30.0).
      kayit.kurucuOnayi = kurucuOnayi.gerekce; kayit.kurucuOnayiTur = kurucuOnayi.tur;
      console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${k.engel.join('; ')})`);
      gecisOlayi = { klasor: KLASOR, kanal: 'yayinla', onay: kurucuOnayi, engel: k.engel, commit: tamCommit, oyun: ayar.oyun, islem: kayit.islem };
    } else if (k.engel.length) dur(`ajan kapısı: ${k.engel.join('; ')}. Ajanı çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür> ile yayınla`);
  }
}
kayit.oyun = ayar.oyun;
adim('kapi');
// 1b') Render (2 Aralık): servis ve anahtar canlı yazmadan önce çözülür; commit uzak depoda olmalı (Render GitHub'dan derler).
let render = null;
if (ayar.render) {
  if (typeof ayar.render.servis !== 'string' || !ayar.render.servis) dur('yayin.json render.servis eksik');
  // ponytail: kuru koşu Render'a hiç dokunmaz (GET bile yok): gizli dosya gerekmez; servis adı yanlışsa gerçek koşu canlı adımdan önce durur.
  if (!kuru) {
    let anahtar;
    try { anahtar = envOku('render.env').RENDER_API_KEY; } catch { /* aşağıda */ }
    if (!anahtar) dur('~/.oyun-ortak/render.env RENDER_API_KEY yok');
    try { render = { servis: ayar.render.servis, anahtar, id: await renderServisId(ayar.render.servis, { anahtar }) }; }
    catch (e) { dur(e.message); }
    calis('git fetch -q origin', { sessiz: true });
    if (!calis(`git branch -r --contains ${tamCommit}`, { sessiz: true, stdout: true }).trim()) dur(`Render: ${kayit.commit} uzak depoda yok (önce push)`);
  }
}
const adres = ayar.adres ?? `https://${ayar.pages}.asyworks.com`;
// 1c) Yarım kalan önceki işlem: canlı adıma girmiş ama "yayinda" bitmemişse uyar ve canlının gerçek durumunu sor (durdurmaz;
// Pages ve işlev yüklemesi yinelenebilir). Pages: canlı sayfa yarım işlemin hedef paket kanıtını taşıyor mu; işlev: functions list.
if (!kuru) {
  const yarim = yarimIslem(gecmis, KLASOR);
  if (yarim) {
    const d = await yarimDurum({ yarim, adres, islevler: ayar.islevler ?? [],
      islevListesi: ayar.islevler?.length ? () => calis(`npx --prefix "${ORTAK}" supabase functions list --project-ref ${CANLI} -o json`, { cwd: tmpdir(), sessiz: true, stdout: true, izin: true }) : null,
      renderSorgu: render ? (o) => renderDurum({ servis: render.id, anahtar: render.anahtar, ...o }) : null });
    const yk = yarimKarar(d);
    kayit.yarim_onceki = { ...d, karar: yk.karar, tablo: yk.tablo };
    const hedefCommit = d.hedef?.commit;
    console.log(`⚠ UYARI önceki yayın işlemi tamamlanmadı: ${d.islem} (${d.baslangic}), adımlar ${d.adimlar.join(' → ') || '-'}${d.basliyor ? `, yarıda: ${d.basliyor}` : ''}, sonuç ${d.sonuc}`);
    console.log(`  hedef ${String(hedefCommit ?? '?').slice(0, 7)} paket ${String(d.hedef?.paket ?? '?').slice(0, 12)}; karar: ${yk.karar}`);
    for (const t of yk.tablo) console.log(`  ${t.bilesen.padEnd(24)} ${t.durum.padEnd(12)} ${t.canli}`);
    const toparlandi = arg.includes('--toparlandi') ? arg[arg.indexOf('--toparlandi') + 1] : null;
    if (yk.karar === 'tamam') {
      // (a) Hedef canlıda: kanıt kaydedilir (yarım işlemi kapatan yayın satırı), yinelenmez.
      appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KLASOR, oyun: ayar.oyun, islem: d.islem, commit: String(hedefCommit ?? '').slice(0, 7),
        commitTam: hedefCommit, hedef: d.hedef, kanit: d.hedef?.kanit ?? null, paket: d.hedef?.paket ? { sha256: d.hedef.paket } : undefined,
        adimlar: [...d.adimlar, 'dogrulama'], toparlama: true, canli_dogrulama: { kaynak: 'yarim-islem', tablo: yk.tablo, dogru: true },
        canliDogru: true, sonuc: 'yayinda', adres }) + '\n');
      console.log('  hedef canlıda doğrulandı: kanıt kaydedildi, yinelenmez.');
      if (hedefCommit === tamCommit) { console.log(`✔ YAYINDA (önceki işlemle): ${adres} (${ayar.oyun} ${kayit.commit})`); process.exit(0); }
    } else if (yk.karar === 'yeniden') {
      // (b) Hiçbir bileşen uygulanmadı: aynı hedefse aynı işlem kimliğiyle yeniden denenir.
      if (hedefCommit === tamCommit) kayit.islem = d.islem;
      console.log(`  canlıya hiçbir şey gitmemiş: ${hedefCommit === tamCommit ? `aynı işlem kimliğiyle (${d.islem}) yeniden deneniyor` : 'yeni hedefle devam'}.`);
    } else if (toparlandi === d.islem) {
      appendFileSync(GUNLUK, JSON.stringify({ zaman: new Date().toISOString(), klasor: KLASOR, oyun: ayar.oyun, tur: 'yayin-toparlama', islem: d.islem, tablo: yk.tablo,
        sonuc: 'elle-toparlandi', yeni_islem: kayit.islem }) + '\n');
      console.log(`  --toparlandi ${d.islem}: yarım işlem elle toparlandı sayıldı, günlüğe yazıldı; bu yayın hedefi baştan kurar.`);
    } else {
      // (c) Kısmi ya da sorgulanamıyor: canlı yazma yok.
      dur(`önceki yayın işlemi ${d.islem} yarım ve canlı durumu ${yk.tablo.some((t) => t.durum === 'bilinmiyor') ? 'sorgulanamıyor' : 'kısmi'}; canlıya yazılmadı.\n` +
        yk.tablo.map((t) => `  ${t.bilesen}: ${t.durum} (${t.canli})`).join('\n') +
        `\nToparlanma: 1) canlıyı elle doğrula (${adres}, npx supabase functions list --project-ref ${CANLI}` +
        `${render ? `; Render ${render.servis} (${render.id}): panoda son deploy'un commit'i hedef mi ve durumu live mı` : ''}); ` +
        `2) karar ver: hedefi (${String(hedefCommit ?? '?').slice(0, 7)}) tamamla ya da önceki sürüme dön; ` +
        `3) yayinla.mjs <klasör> <commit>${ayar.islevler?.length ? ' --islev' : ''} --toparlandi ${d.islem} ile yeniden çalıştır (bütün bileşenler yeniden kurulur).`);
    }
  }
}
const IS = join(tmpdir(), 'oyun-yayin', `${ayar.oyun}-${Date.now().toString(36)}`);
// Önceki çalışmaların klasörleri (kuru koşu ve durunca inceleme için kalır): bir günden eskiler silinir, disk sınırsız dolmasın
// (inceleme 3). Kurulum klasörün içinde; eski sürümün dışarıya bağlanan node_modules'u (junction) varsa dokunulmaz.
{
  const kok = join(tmpdir(), 'oyun-yayin');
  for (const ad of existsSync(kok) ? readdirSync(kok) : []) {
    const y = join(kok, ad), nm = join(y, 'kaynak', 'node_modules');
    try {
      if (!/^[a-z0-9-]+-[a-z0-9]+$/.test(ad) || Date.now() - statSync(y).birthtimeMs < 864e5) continue;
      if (existsSync(nm) && lstatSync(nm).isSymbolicLink()) continue;
      rmSync(y, { recursive: true, force: true });
    } catch { /* kullanımda ya da silinemedi: sonraki çalışma dener */ }
  }
}
const KAYNAK = join(IS, 'kaynak'), CIKTI = join(IS, 'cikti'), BOS = join(IS, 'bos');
mkdirSync(KAYNAK, { recursive: true }); mkdirSync(BOS);
// Her yayının kendi geçici klasörü: Metro gibi derleyiciler önbelleği %TEMP%'te tutar ve eski metni pakete koyabilir
// (Beat Greedy, 23 Kasım: silinmiş veri sorumlusu satırı önbellekten geldi). Temiz kopyadaki derleme ve e2e bunu kullanır.
const GECICI = join(IS, 'tmp'); mkdirSync(GECICI); temizTmp = [KAYNAK, GECICI];
console.log(`▸ ${ayar.oyun} ${kayit.commit} → ${IS}`);
calis(`git archive --format=tar -o "${join(IS, 'k.tar')}" ${tamCommit}`, { sessiz: true });
calis(`"${join(process.env.SystemRoot, "System32", "tar.exe")}" -xf "${join(IS, 'k.tar')}" -C "${KAYNAK}"`, { sessiz: true });
// Bağımlılıklar arşivlenmiş commit'in kilit dosyasından temiz kopyanın içine kurulur (Bulgu 6, 23 Kasım): oyun klasörünün
// node_modules'una bağlanılmaz, yerel kurulum olmasa da çalışır. Tek ve desteklenen bir kilit dosyası yoksa her şeyden önce durur.
//   package-lock.json            → npm ci
//   pnpm-lock.yaml (+ workspace) → package.json packageManager "pnpm@x.y.z" Corepack ile, --frozen-lockfile
if (ayar.baglantilar?.length) console.log(`▸ baglantilar (eski alan) yok sayıldı: ${ayar.baglantilar.join(', ')}; bağımlılıklar kurulumla gelir`);
const kilitler = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json', 'bun.lockb', 'bun.lock'].filter((k) => existsSync(join(KAYNAK, k)));
let kurulum;
if (kilitler.length !== 1) {
  dur(`kurulum: commit kökünde tek kilit dosyası olmalı, bulunan: ${kilitler.length ? kilitler.join(', ') : 'yok'}`);
} else if (kilitler[0] === 'package-lock.json') {
  kurulum = 'npm ci --no-audit --no-fund';
} else if (kilitler[0] === 'pnpm-lock.yaml') {
  const pm = JSON.parse(readFileSync(join(KAYNAK, 'package.json'), 'utf8')).packageManager ?? '';
  if (!/^pnpm@\d+\.\d+\.\d+([+-][\w.+-]*)?$/.test(pm)) dur(`kurulum: pnpm-lock.yaml var ama package.json packageManager kilitli bir pnpm sürümü değil ("${pm}")`);
  kurulum = 'corepack pnpm install --frozen-lockfile';
} else {
  dur(`kurulum: desteklenmeyen kilit dosyası ${kilitler[0]}`);
}
console.log(`▸ kurulum (${kilitler[0]}): ${kurulum}`);
calis(kurulum, { cwd: KAYNAK, env: { COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', CI: '1' } });
adim('kurulum');
// 1c) İçerik doğrulama (SK-1, v0.30.5): yayin.json `icerik_dogrula: true` ise harness icerik-dogrula temiz kopyada (bağımlılıklar
// kurulu) koşar; [engel] varsa test/canlı adımlardan önce DURDU, yalnız --kurucu-onayi … --tur risk-kabul geçer. Tür yoksa atlanır.
if (ayar.icerik_dogrula === true) {
  // Betik ya da tür yoksa: zorunlu oyunda engel, geçişte uyarıyla atlanır (güvenlik incelemesi 2 Aralık).
  const d = icerikDogrula(KAYNAK, harnessKokuBul(KLASOR).kok, { zorunlu: kapiSonuc?.koruma === 'zorunlu' });
  kayit.icerik_dogrula = { durum: d.durum, ...(d.tur ? { tur: d.tur } : {}), ...(d.not ? { not: d.not } : {}), engel: d.engel.length, uyari: d.uyari.length };
  console.log(`▸ içerik doğrulama: ${d.durum === 'atlandi' ? `UYARI atlandı: ${d.not}` : d.not ?? `${d.durum} (${d.tur ?? '?'}; engel ${d.engel.length}, uyarı ${d.uyari.length})`}`);
  for (const u of d.uyari.slice(0, 20)) console.log(`  ${u}`);
  const karar = icerikDogrulaKarar(d, kurucuOnayi);
  if (karar?.sorun) dur(karar.sorun);
  if (karar?.gecildi) {
    console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${d.engel.length} içerik engeli)`);
    kayit.kurucuOnayi = kurucuOnayi.gerekce; kayit.kurucuOnayiTur = kurucuOnayi.tur;
    gecisOlayi = gecisOlayi ? { ...gecisOlayi, engel: [...gecisOlayi.engel, ...d.engel] }
      : { klasor: KLASOR, kanal: 'yayinla', onay: kurucuOnayi, engel: d.engel, commit: tamCommit, oyun: ayar.oyun, islem: kayit.islem };
  }
  adim('icerik-dogrula');
}

// 2) Anahtarlar (ekrana basılmaz)
function anahtarlar(ref) {
  const j = JSON.parse(calis(`npx --prefix "${ORTAK}" supabase projects api-keys --project-ref ${ref} -o json`, { cwd: tmpdir(), sessiz: true, stdout: true }));
  return { url: `https://${ref}.supabase.co`, anon: j.find((x) => x.name === 'anon').api_key, servis: j.find((x) => x.name === 'service_role').api_key };
}
const canli = anahtarlar(CANLI), test = anahtarlar(TEST);
const istemci = envOku('oyun-canli-istemci.env');
const degisken = {
  CANLI_URL: canli.url, CANLI_ANON: canli.anon, POSTHOG_KEY: istemci.POSTHOG_KEY, TURNSTILE_SITE_KEY: istemci.TURNSTILE_SITE_KEY,
  TEST_URL: test.url, TEST_ANON: test.anon, TEST_SERVIS: test.servis, CIKTI, KAYNAK,
};
const doldur = (s) => String(s).replace(/\{([A-Z_]+)\}/g, (_, k) => { if (!(k in degisken)) dur(`yayin.json bilinmeyen yer tutucu {${k}}`); return degisken[k]; });
const ortam = (o = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, doldur(v)]));
for (const k of ayar.ortamSil ?? []) delete process.env[k];

// 3) Edge Function'lar, test aşaması: oyun-test'e yükle → islevE2e. Canlı yükleme paket denetiminden sonra (adım 6b).
// Her başarılı yükleme günlük kaydına işlenir (kayit.islevYuklenen); yarıda kalan yayında hangi işlevin nereye gittiği görünür.
const islevYayini = bayrak('--islev');
if (islevYayini && !ayar.islevler?.length) dur('--islev verildi ama yayin.json islevler boş');
kayit.islevYuklenen = { test: [], canli: [] };
const islevYukle = (asama, ref) => {
  for (const fn of ayar.islevler) {
    console.log(`▸ işlev ${fn} → ${asama === 'test' ? 'oyun-test' : 'oyun-canli'}`);
    calis(`npx --prefix "${ORTAK}" supabase functions deploy ${fn} --project-ref ${ref} --workdir "${KAYNAK}" --use-api --yes`, { cwd: tmpdir() });
    kayit.islevYuklenen[asama].push(fn);
  }
};
if (islevYayini && kuru) {
  console.log(`▸ işlev (kuru): ${ayar.islevler.join(', ')} yüklenmez${ayar.islevE2e ? '; islevE2e atlandı (dağıtılmış test sürümüne dayanır)' : ''}`);
} else if (islevYayini) {
  islevYukle('test', TEST); adim('islev-test');
  if (ayar.islevE2e) { console.log('▸ işlev e2e (oyun-test)'); calis(ayar.islevE2e, { cwd: KAYNAK, env: { ...ortam(ayar.e2eOrtam), OYUN_KLASOR: KLASOR } }); adim('islev-e2e'); }
}

// 4) İstemci e2e (oyun-test)
// OYUN_KLASOR: asıl oyun klasörü; temiz kopyada olmayan, git dışı veriyi (ör. Halka tam veri) e2e oradan okur (Halka, 25 Kasım).
if (ayar.e2e) { console.log('▸ e2e (oyun-test)'); calis(ayar.e2e, { cwd: KAYNAK, env: { ...ortam(ayar.e2eOrtam), OYUN_KLASOR: KLASOR } }); adim('e2e'); }

// 5) Canlı ortamla derleme
console.log('▸ derleme (canlı ortam)');
calis(doldur(ayar.derle), { cwd: KAYNAK, env: ortam(ayar.ortam) });
if (ayar.cikti) cpSync(join(KAYNAK, ayar.cikti), CIKTI, { recursive: true });
if (!existsSync(CIKTI)) dur('derleme çıktısı yok');
adim('derleme');

// 6) Paket denetimi
const dosyalar = [];
(function gez(d) { for (const a of readdirSync(d)) { const p = join(d, a); statSync(p).isDirectory() ? gez(p) : dosyalar.push(p); } })(CIKTI);
const yol = (p) => relative(CIKTI, p).replaceAll('\\', '/');
const metin = dosyalar.filter((p) => /\.(html|js|mjs|css|json|txt|webmanifest|svg)$|_headers$|_redirects$/.test(p)).map((p) => [yol(p), readFileSync(p, 'utf8')]);
const icerenler = (re) => metin.filter(([, t]) => re.test(t)).map(([y]) => y);
const hata = [];
if (dosyalar.some((p) => p.endsWith('.map'))) hata.push('.map dosyası var');
if (dosyalar.some((p) => yol(p).startsWith('functions/'))) hata.push('functions/ klasörü var (Pages işlevi olarak yüklenir)');
// supabaseSunucuda: istemci Supabase adresini kendi sunucusundan alır (Sticky, ST-13); canlı adres pakette aranmaz, test adresi yine yasak.
// sunucusuz: oyunun arka ucu yok (Hop Koala); canlı adres aranmaz, test adresi ve servis anahtarı yasağı sürer.
if (!ayar.supabaseSunucuda && !ayar.sunucusuz && !icerenler(new RegExp(CANLI)).length) hata.push('canlı Supabase adresi pakette yok');
if (icerenler(new RegExp(TEST)).length) hata.push('test Supabase adresi pakette: ' + icerenler(new RegExp(TEST)).slice(0, 3).join(', '));
// Gizli taraması (v0.30.4): service_role JWT, sb_secret_, PEM özel anahtar ve ~/.oyun-ortak/*.env'lerdeki bilinen gizli değerler
// (≥16 karakter, ANON/PUBLIC/PUBLISHABLE/SITE_KEY adlılar hariç) bütün dosyalarda; pakete bilerek konan açık değerler hariç.
// İletide yalnız "<env adı> paketin <dosya>'sında"; değer yazılmaz.
{
  const gizliler = [...bilinenGizliler(GIZLI), { ad: 'oyun-canli service_role', deger: canli.servis }, { ad: 'oyun-test service_role', deger: test.servis }];
  const acik = [canli.anon, canli.url, istemci.POSTHOG_KEY, istemci.TURNSTILE_SITE_KEY].filter(Boolean);
  const g = paketGizliTara(dosyalar.map((p) => [yol(p), readFileSync(p)]), gizliler, acik);
  if (g.length) hata.push(`gizli değer pakette (${g.length}): ${g.slice(0, 10).join(', ')}`);
}
const basliklar = existsSync(join(CIKTI, '_headers')) ? readFileSync(join(CIKTI, '_headers'), 'utf8') : '';
if (!ayar.dizinlenebilir && !/noindex/i.test(basliklar)) hata.push('_headers noindex yok');
// Yerel disk yolu pakete sızmasın; wrangler node_modules adlı klasörü yüklemez (BG 23 Kasım: Metro junction yüzünden yazı tipi
// yolu "__________Projeler/.../node_modules/..." oldu, webde 4 yazı tipi HTML döndü).
const nmDosya = dosyalar.map(yol).filter((y) => /(^|\/)node_modules\//.test(y));
if (nmDosya.length) hata.push(`node_modules yolunda dosya (wrangler yüklemez): ${nmDosya.slice(0, 3).join(', ')}`);
const diskYolu = icerenler(/_{4,}Projeler[\\/]|[A-Za-z]:[\\/]{1,2}Projeler[\\/]|\/Users\/[^/"']+\/AppData\//);
if (diskYolu.length) hata.push(`yerel disk yolu pakette: ${diskYolu.slice(0, 3).join(', ')}`);
for (const desen of ayar.yasakMetin ?? []) { const v = icerenler(new RegExp(desen)); if (v.length) hata.push(`yasak metin /${desen}/: ${v.slice(0, 3).join(', ')}`); }
for (const desen of ayar.yasakDosya ?? []) { const re = new RegExp(desen); const v = dosyalar.map(yol).filter((y) => re.test(y)); if (v.length) hata.push(`yasak dosya /${desen}/: ${v.slice(0, 3).join(', ')}`); }
for (const desen of ayar.gerekliMetin ?? []) if (!icerenler(new RegExp(desen)).length) hata.push(`gerekli metin yok /${desen}/`);
// Paket özeti (yayın kanıtı): göreli yol sırasıyla her dosya için "yol\0sha256(içerik)\n" satırlarının SHA-256'sı.
// Klasör adından, zaman damgasından ve dosya sistemi sırasından bağımsızdır; aynı paket her makinede aynı özeti verir.
// Pages'e göndermeden hemen önce yeniden hesaplanır: denetlenen paket gönderilen pakettir (onay–paket bağı, 1 Aralık).
kayit.paket = dizinOzeti(CIKTI);
// Canlı kanıt (adım 8 ve sonraki çalıştırmanın yarım işlem denetimi): index.html'deki yerel betikler (src/href .js, sorgu
// dizgisi dahil, harici olmayan; Vite /assets/, Next /_next/static/, Ezber ana-<özet>.js); hiç yoksa düzleştirilmiş HTML özeti.
const yerelIndex = existsSync(join(CIKTI, 'index.html')) ? readFileSync(join(CIKTI, 'index.html'), 'utf8') : '';
const kanit = canliKanit(yerelIndex, kayit.paket.sha256);
kayit.hedef = { commit: tamCommit, paket: kayit.paket.sha256, kanit };
console.log(`▸ denetim: ${dosyalar.length} dosya, ${hata.length ? hata.length + ' sorun' : 'temiz'}`);
if (hata.length) dur('paket denetimi:\n- ' + hata.join('\n- '));
// Belge istisnası (v0.30.1): yalnız belge değişti diye atlanan ajan, derleme çıktısı son yayınla aynıysa atlanmış kalır.
{
  if (geri) { const g = geriPaketDenetle(geri, kayit.paket.sha256); if (g) dur(g); }
  const bi = belgeIstisnasiDenetle(kapiSonuc, kayit.paket.sha256);
  if (kapiSonuc?.belge_istisnasi) kayit.belge_istisnasi = { ajanlar: kapiSonuc.belge_istisnasi_ajanlar, onceki_paket: kapiSonuc.onceki_paket, gecerli: !bi.engel.length && !bi.uyari.length };
  for (const u of bi.uyari) console.log(`  uyarı (engelleyici değil): ${u}`);
  if (bi.engel.length && !kurucuOnayi) dur(`ajan kapısı: ${bi.engel.join('; ')}. Ajanı çağırıp ONAY al; kurucu geçirirse --kurucu-onayi "<neden>" --tur <tür> ile yayınla`);
  if (bi.engel.length) {
    console.log(`  kurucu onayıyla geçildi (${kurucuOnayi.tur}): ${kurucuOnayi.gerekce} (${bi.engel.join('; ')})`);
    kayit.kurucuOnayi = kurucuOnayi.gerekce; kayit.kurucuOnayiTur = kurucuOnayi.tur;
    gecisOlayi = gecisOlayi ? { ...gecisOlayi, engel: [...gecisOlayi.engel, ...bi.engel] }
      : { klasor: KLASOR, kanal: 'yayinla', onay: kurucuOnayi, engel: bi.engel, commit: tamCommit, oyun: ayar.oyun, islem: kayit.islem };
  }
}
adim('denetim');
if (kuru && ayar.render) console.log(`▸ Render (kuru): ${ayar.render.servis} ${kayit.commit} yayınlanacak (API çağrılmadı)`);
if (kuru) { console.log(`KURU: derleme ve denetim tamam, yükleme yok. Çıktı: ${CIKTI}`); process.exit(0); }
// Kurucu onayı olayı: paket özetiyle, ilk canlı yan etkiden önce.
if (gecisOlayi) { try { console.log(`  olay: ${olayYaz({ ...gecisOlayi, paket: kayit.paket })}`); } catch (e) { dur(e.message); } }

// 6b) Edge Function'lar, canlı aşama: istemci e2e, derleme ve paket denetimi geçtikten sonra
if (islevYayini) { ilerleme('islev-canli'); islevYukle('canli', CANLI); adim('islev-canli'); }

// 7) Pages (boş klasörden; başka klasörün functions/ dizini gitmesin)
if (dizinOzeti(CIKTI).sha256 !== kayit.paket.sha256) dur('paket denetimden sonra değişti (özet farklı); yüklenmedi');
// Yayın kanıtı (v0.30.2): paket özeti yayın kökünde; canlı doğrulama ve sonraki koşunun yarım işlem denetimi bunu okur. Özete girmez.
writeFileSync(join(CIKTI, PAKET_DOSYASI), kayit.paket.sha256 + '\n');
console.log(`▸ Pages ${ayar.pages} (paket ${kayit.paket.sha256.slice(0, 12)})`);
ilerleme('pages');
const yukle = calis(`npx --prefix "${PANEL}" wrangler pages deploy "${CIKTI}" --project-name ${ayar.pages} --branch main --commit-dirty=true --commit-message "${ayar.oyun} ${kayit.commit}"`, { cwd: BOS, env: { CLOUDFLARE_ACCOUNT_ID: HESAP }, sessiz: true });
kayit.pagesYayin = (yukle.match(/https:\/\/([0-9a-f]{8})\./) || [])[1] ?? null;
if (!/Deployment complete/.test(yukle)) dur('Pages yüklemesi başarısız:\n' + yukle.slice(-1200));
adim('pages');

// 8) Canlı doğrulama: canlı sayfa kanıtı taşımalı (betikler, yoksa HTML birebir). Boş kanıt başarı sayılmaz.
kayit.canliKanit = { ...(kanit.tur === 'betik' ? { tur: 'betik', sayi: kanit.betikler.length } : { tur: 'html' }), paket: kanit.paket };
kayit.kanit = kanit; // yayinda satırında hedef kanıtı (v0.30.2)
let dogru = false, deneme = 0;
for (; deneme < 6 && !dogru; deneme++) {
  try {
    dogru = await canliDogrula(adres, kanit);
  } catch {}
  if (!dogru) await new Promise((s) => setTimeout(s, 5000));
}
kayit.canliDogru = dogru;
kayit.canli_dogrulama = { ...kayit.canliKanit, dogru, deneme };
if (dogru) adim('dogrulama');
// 9) Render sunucusu (2 Aralık): yalnız Pages doğrulandıysa; aynı işlem, ara satır, başarısızsa durur (yarım işlem tablosunda render).
if (dogru && render) {
  console.log(`▸ Render ${render.servis} ${kayit.commit}`);
  ilerleme('render');
  try {
    const r = await renderYayinla({ id: render.id, commit: tamCommit, anahtar: render.anahtar });
    kayit.render = { servis: render.id, deploy: r.id, durum: r.status, bitis: r.finishedAt };
    console.log(`  Render live: ${r.id}`);
  } catch (e) { kayit.render = { servis: render.id, hata: e.message }; dur(e.message); }
  adim('render');
}
gunluk({ sonuc: dogru ? 'yayinda' : 'yayinda-dogrulanamadi', adres });
console.log(dogru ? `✔ YAYINDA: ${adres} (${ayar.oyun} ${kayit.commit}, Pages ${kayit.pagesYayin})` : `⚠ yüklendi ama ${adres} yeni sürümü göstermiyor; oyun-ortak oturumuna yaz`);
// Başarılı yayının çalışma klasörü silinir (disk dolmasın; 23 Kasım). Yalnız bu betiğin açtığı klasör: oyun-yayin altında, adı
// "<oyun>-" ile başlıyor; kurulum klasörün içinde olduğu için dışarıya bağlantı yok. Durunca ve kuru koşuda klasör inceleme için kalır.
if (dogru) {
  const kok = join(tmpdir(), 'oyun-yayin');
  const guvenli = resolve(IS).startsWith(resolve(kok) + (process.platform === 'win32' ? '\\' : '/')) && relative(kok, IS).startsWith(`${ayar.oyun}-`) && !relative(kok, IS).includes('..');
  if (guvenli) rmSync(IS, { recursive: true, force: true });
} else {
  // Yükleme yapıldı ama canlı yeni sürümü göstermiyor: başarı sayılmaz (günlükte yayinda-dogrulanamadi, işlev ve Pages kimliğiyle).
  process.exit(1);
}
