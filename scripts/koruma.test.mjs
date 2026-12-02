// v0.29.0 (kurucu 1 Aralık, GPT incelemesi): korunan oyun listesi, ONAY eskimesi, kurucu onayının tek işleme bağlanması,
// harness kökü izin listesi, kilit ve yarım işlem.
import { test } from 'node:test';
import { harnessYok } from './kardes.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { IZINLI_KOKLER, denetle, harnessKokuBul, kapi, korumaDurumu, surumUyar } from './ajan-kapisi.mjs';
import { gocKapisi } from './goc-gonder.mjs';
import { canliKanit, kanitUyar, kilitAl, yarimDurum, yarimIslem } from './islem.mjs';

const gecici = (ad) => mkdtempSync(join(tmpdir(), ad));
const yaz = (y, o) => { mkdirSync(join(y, '..'), { recursive: true }); writeFileSync(y, typeof o === 'string' ? o : JSON.stringify(o)); };
const ARALIK = { en_az: '1.0.0', ust_haric: '2.0.0' };

// Sahte köklerin modülleri sabit kopyayı yeniden dışa verir (yalnız okunur).
const SABIT = resolve(import.meta.dirname, '../../harness-surum/v0.9.0');
const yeniden = (y) => `export * from '${pathToFileURL(join(SABIT, y)).href}';
`;
/** İzin listesine eklenmiş sahte harness kökü (sürüm, isteğe bağlı ajan tanımı, modüller). */
function sahteHarness(surum, tanimlar = {}, moduller = { 'cekirdek/bin/hangi-ajan.mjs': yeniden('cekirdek/bin/hangi-ajan.mjs'),
  'cekirdek/hooks/onay-kaydi.mjs': yeniden('cekirdek/hooks/onay-kaydi.mjs') }) {
  const h = gecici('harness-');
  yaz(join(h, '.claude-plugin/plugin.json'), { version: surum });
  // v0.30.4: paket engelleyici listesi (boş; kapı paket ∪ proje okur, zorunlu oyunda okunamazsa kesin).
  yaz(join(h, 'paketler/oyun/paket.json'), { engelleyici: 'engelleyici.json' }); yaz(join(h, 'paketler/oyun/engelleyici.json'), { engelleyici: [] });
  for (const [y, m] of Object.entries(moduller)) yaz(join(h, y), m);
  for (const [a, m] of Object.entries(tanimlar)) yaz(join(h, 'paketler/oyun/agents', `${a}.md`), m);
  IZINLI_KOKLER.push(h);
  return h;
}
function kur(oyun, harness, { engelleyici = ['oyun-qa'] } = {}) {
  yaz(join(oyun, '.harness/engelleyici.json'), { engelleyici });
  yaz(join(oyun, '.claude/ajan-tetik.json'), { kurallar: [] });
  yaz(join(oyun, '.claude/settings.json'), { enabledPlugins: { 'oyun-harness@asyworks-harness': true },
    extraKnownMarketplaces: { 'asyworks-harness': { source: { source: 'directory', path: harness } } } });
}
const liste = (oyunlar) => { const y = join(gecici('liste-'), 'korunan-oyunlar.json'); yaz(y, { oyunlar }); return y; };
function depo() {
  const d = gecici('oyun-');
  const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  const commit = (f, m) => { writeFileSync(join(d, f), m); git('add', f); git('commit', '-qm', m); return git('rev-parse', 'HEAD').stdout.trim(); };
  return { d, git, commit };
}

test('liste: eksik, geçersiz JSON, dizisiz → engel (geçilebilir); listede yok → engel, oyun-ortak uyarı (v0.30.0)', () => {
  const d = gecici('oyun-');
  assert.match(korumaDurumu(d, join(d, 'yok.json')).engel[0], /okunamadı.*ENOENT/);
  const bozuk = join(d, 'bozuk.json'); writeFileSync(bozuk, '{ "oyunlar": [');
  assert.match(korumaDurumu(d, bozuk).engel[0], /geçersiz JSON/);
  const dizisiz = join(d, 'd.json'); writeFileSync(dizisiz, '{}');
  assert.match(korumaDurumu(d, dizisiz).engel[0], /"oyunlar" dizisi yok/);
  const r = korumaDurumu(d, liste([]));
  assert.equal(r.koruma, 'gecis-bekliyor'); assert.deepEqual(r.kesin, []); assert.match(r.engel[0], /listesinde yok.*listeye ekle/);
  const o = korumaDurumu(resolve(import.meta.dirname, '..'), liste([]));
  assert.deepEqual(o.engel, []); assert.match(o.uyari[0], /listesinde yok.*geçiş bekliyor/);
});

test('zorunlu: kurulum yok → kesin sorunlar; sağlam → temiz; sürüm aralık dışı ve bozuk tetik → kesin; geçiş bekliyor serbest', () => {
  const d = gecici('oyun-');
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]);
  const yok = korumaDurumu(d, l);
  assert.equal(yok.koruma, 'zorunlu'); assert.equal(yok.oyun, 'x');
  for (const re of [/engelleyici\.json yok/, /ajan-tetik\.json yok/, /eklenti.*etkin değil/]) assert.match(yok.kesin.join('\n'), re);
  kur(d, sahteHarness('1.2.0'));
  assert.deepEqual(korumaDurumu(d, l).kesin, []);
  writeFileSync(join(d, '.claude/ajan-tetik.json'), '{bozuk');
  assert.match(korumaDurumu(d, l).kesin.join(), /ajan-tetik\.json yok ya da bozuk/);
  kur(d, sahteHarness('2.0.0'));
  assert.match(korumaDurumu(d, l).kesin.join(), /harness 2\.0\.0 uyumlu aralıkta değil/);
  assert.deepEqual(korumaDurumu(d, liste([{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor', harness: ARALIK }])).kesin, []);
  // bilinmeyen koruma değeri zorunlu sayılır
  assert.equal(korumaDurumu(d, liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu!' }])).koruma, 'zorunlu');
  assert.ok(surumUyar('1.0.0', ARALIK) && !surumUyar('0.9.9', ARALIK) && surumUyar('1.10.0-beta', ARALIK));
});

test('v0.29.2 eşleme: kimlik (commit\'teki yayin.json) ve klasör birlikte tutmalı; çalışma ağacı yok sayılır', () => {
  const { d, commit } = depo();
  const baska = gecici('baska-');
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }, { oyun: 'y', klasor: baska, koruma: 'gecis-bekliyor', harness: ARALIK }]);
  const c1 = commit('yayin.json', JSON.stringify({ oyun: 'x' }));
  let r = korumaDurumu(d, l);
  assert.equal(r.koruma, 'zorunlu'); assert.deepEqual(r.engel, []); // ikisi uyuşur → geçer (kurulum ayrı)
  writeFileSync(join(d, 'yayin.json'), JSON.stringify({ oyun: 'y' })); // commit'lenmemiş değişiklik yok sayılır
  r = korumaDurumu(d, l); assert.equal(r.oyun, 'x'); assert.deepEqual(r.engel, []);
  commit('yayin.json', JSON.stringify({ oyun: 'y' })); // kimlik başka oyunun: sıkı koruma + engel
  r = korumaDurumu(d, l);
  assert.equal(r.koruma, 'zorunlu'); assert.match(r.engel[0], /\(y\) ile klasör \(x\) farklı oyunları/);
  assert.deepEqual(korumaDurumu(d, l, { commit: c1 }).engel, []); // yayınlanan commit okunur
  // kimliğin girdisi bu klasöre çözülmüyor
  r = korumaDurumu(d, liste([{ oyun: 'y', klasor: baska, koruma: 'gecis-bekliyor', harness: ARALIK }]));
  assert.match(r.engel[0], /oyun kimliği klasörle eşleşmiyor/);
  commit('yayin.json', JSON.stringify({ oyun: 'listede-yok' }));
  r = korumaDurumu(d, l); assert.equal(r.koruma, 'zorunlu'); assert.match(r.engel[0], /listede-yok \(yayin\.json\) korunan oyun listesinde yok/);
  r = korumaDurumu(d, liste([])); assert.equal(r.koruma, null); assert.match(r.engel[0], /listede-yok/);
});

test('v0.29.1 eşleme: kimlik yoksa klasörle; bağlantı ve 8.3 yolu bulunur', () => {
  const d = gecici('oyun-uzun-adli-klasor-');
  const zor = (o) => liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK, ...o }]);
  // bağlantı (junction) yolu gerçek yola çözülür
  const bag = join(gecici('bag-'), 'baglanti');
  symlinkSync(d, bag, 'junction');
  assert.equal(korumaDurumu(bag, zor()).koruma, 'zorunlu');
  // 8.3 kısa ad (sistemde üretiliyorsa)
  const kisa = process.platform === 'win32' ? spawnSync('cmd', ['/c', `for %I in ("${d}") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).stdout.trim() : '';
  if (kisa && kisa.toLowerCase() !== d.toLowerCase()) {
    assert.match(kisa, /~/, `kısa ad bekleniyordu: ${kisa}`);
    assert.equal(korumaDurumu(kisa, zor()).koruma, 'zorunlu');
  }
  // git deposu değil: çalışma ağacındaki yayin.json kimlik sayılmaz, klasör eşleşmesi geçerli
  yaz(join(d, 'yayin.json'), { oyun: 'listede-yok' });
  assert.deepEqual(korumaDurumu(d, zor()).engel, []);
});

test('v0.29.1 zorunlu: izin dışı harness yolu kesin; kök çözülemezse kesin (ana depoya geri düşmez)', () => {
  const d = gecici('oyun-');
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]);
  const bosKayit = join(gecici('pazar-'), 'known.json'); yaz(bosKayit, {});
  kur(d, sahteHarness('1.0.0'));
  assert.deepEqual(korumaDurumu(d, l, { pazarKaydi: bosKayit }).kesin, []);
  kur(d, gecici('sahte-harness-')); // izin listesinde değil
  assert.match(korumaDurumu(d, l, { pazarKaydi: bosKayit }).kesin.join('\n'), /izin listesinde değil[\s\S]*kökü çözülemedi/);
  const ayar = join(d, '.claude/settings.json');
  yaz(ayar, { enabledPlugins: { 'oyun-harness@asyworks-harness': true } }); // pazar yolu yok
  const k = korumaDurumu(d, l, { pazarKaydi: bosKayit }).kesin;
  assert.equal(k.length, 1); assert.match(k[0], /harness kökü çözülemedi/);
  // kullanıcı pazar kaydındaki izinli kök kabul
  const kayit = join(gecici('pazar-'), 'known.json'); yaz(kayit, { 'asyworks-harness': { installLocation: sahteHarness('1.1.0') } });
  assert.deepEqual(korumaDurumu(d, l, { pazarKaydi: kayit }).kesin, []);
});

test('kapı: zorunlu oyunda kurulum yoksa null değil kesin; geçiş bekliyorsa bugünkü davranış (null)', async () => {
  const { d, commit } = depo();
  const c = commit('a.md', '1');
  const g = join(d, 'g.jsonl');
  const z = await kapi(d, c, g, { liste: liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]) });
  assert.ok(z.kesin.length >= 3); assert.equal(z.koruma, 'zorunlu');
  assert.equal(await kapi(d, c, g, { liste: liste([{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor', harness: ARALIK }]) }), null);
  const bozuk = join(d, 'bozuk.json'); writeFileSync(bozuk, 'x');
  assert.match((await kapi(d, c, g, { liste: bozuk })).engel[0], /okunamadı/);
  const gk = await gocKapisi(d, [], { liste: liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]) });
  assert.ok(gk.kesin.length >= 3);
});

test('harness kökü: izin listesi dışındaki yol (oyun ayarı, pazar kaydı) yok sayılır, uyarı', () => {
  const d = gecici('oyun-'), sahte = gecici('sahte-harness-');
  yaz(join(d, '.claude/settings.json'), { extraKnownMarketplaces: { 'asyworks-harness': { source: { path: sahte } } } });
  const kayit = join(gecici('pazar-'), 'known.json'); yaz(kayit, { 'asyworks-harness': { installLocation: sahte } });
  const r = harnessKokuBul(d, kayit);
  assert.notEqual(r.kok.toLowerCase(), sahte.toLowerCase());
  assert.equal(r.uyari.length, 2); assert.match(r.uyari[0], /izin listesinde değil.*oyun ayarı/);
  const izinli = sahteHarness('1.0.0');
  yaz(join(d, '.claude/settings.json'), { extraKnownMarketplaces: { 'asyworks-harness': { source: { path: izinli } } } });
  assert.equal(harnessKokuBul(d, kayit).kok, izinli);
});

const T = '2026-12-01T00:00:00Z';
const ONAY = (o) => ({ ajan: 'oyun-qa', karar: 'ONAY', head: 'h1', zaman: '2026-12-01T01:00:00Z', kip: 'is', ...o });
const temel = { gerekenler: ['oyun-qa'], engelleyici: ['oyun-qa'], tabanZaman: T, ataMi: () => true, oyun: 'sahte-masasi' };

test('ONAY eskimesi: başka oyun, tanım değişti, tanım yok (engelleyicide engel), eski biçim uyarısı', () => {
  assert.deepEqual(denetle({ ...temel, kayitlar: [ONAY({ oyun: 'koz-hesabi' })] }).engel, ['oyun-qa: kayıt yok']);
  assert.deepEqual(denetle({ ...temel, kayitlar: [ONAY({ oyun: 'Sahte-Masasi' })] }).engel, []);
  const yeni = { harness: '1.0.0', oyun: 'sahte-masasi', tanim_sha: 'aaaaaaaaaaaa' };
  assert.deepEqual(denetle({ ...temel, kayitlar: [ONAY(yeni)], tanimSha: () => 'aaaaaaaaaaaa' }), { engel: [], uyari: [] });
  assert.match(denetle({ ...temel, kayitlar: [ONAY(yeni)], tanimSha: () => 'bbbbbbbbbbbb' }).engel[0], /ONAY eskimiş: ajan tanımı değişti/);
  assert.match(denetle({ ...temel, kayitlar: [ONAY(yeni)], tanimSha: () => null }).engel[0], /tanım dosyası bulunamadı; tanim_sha denetlenemedi/);
  const u = denetle({ ...temel, engelleyici: [], kayitlar: [ONAY(yeni)], tanimSha: () => null });
  assert.deepEqual(u.engel, []); assert.match(u.uyari[0], /tanım dosyası bulunamadı/);
  const e = denetle({ ...temel, kayitlar: [ONAY()] });
  assert.deepEqual(e.engel, []); assert.match(e.uyari[0], /eski biçimde/);
});

test('ONAY: bozuk/yarım satır karar üretmez; eski ağaçtaki geç tarama yeni hükmü ezmez', () => {
  const bozuk = [null, 3, 'x', { ajan: 'oyun-qa', karar: 'RED', head: 'h9' }, { ajan: 'oyun-qa', karar: 'RED', head: 'h9', zaman: 'dün' },
    { ajan: 'oyun-qa', karar: 'RE', head: 'h9', zaman: '2026-12-01T09:00:00Z' }];
  assert.deepEqual(denetle({ ...temel, kayitlar: [ONAY(), ...bozuk] }).engel, []);
  assert.deepEqual(denetle({ ...temel, kayitlar: bozuk }).engel, ['oyun-qa: kayıt yok']);
  // yeni: h2 (h1'in çocuğu) ONAY 01:00; eski ağaç h1 RED 05:00 → h2 hükmü geçerli
  const onceMi = (a, b) => a === 'h1' && b === 'h2';
  const k = [ONAY({ head: 'h2' }), ONAY({ head: 'h1', karar: 'RED', zaman: '2026-12-01T05:00:00Z' })];
  assert.deepEqual(denetle({ ...temel, kayitlar: k, onceMi }).engel, []);
  assert.deepEqual(denetle({ ...temel, kayitlar: k }).engel, ['oyun-qa: son karar RED']); // ata ilişkisi yoksa zaman
});

test('kapı (git): sahte kökte tanım yok → engel; tanım sha eşleşir → geçer; ağaç sırası git atasıyla', { skip: harnessYok }, async () => {
  const { d, commit } = depo();
  const c1 = commit('a.md', '1'); const c2 = commit('b.md', '2');
  const tanim = '---\ndescription: test\n---\nx';
  const sha = createHash('sha256').update(tanim).digest('hex').slice(0, 12);
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]);
  kur(d, sahteHarness('1.0.0'));
  const g = join(d, 'g.jsonl');
  const kayit = (...k) => writeFileSync(join(d, '.harness/onaylar.jsonl'), k.map((x) => JSON.stringify(x)).join('\n') + '\n');
  kayit(ONAY({ head: c2, oyun: basename(d), harness: '1.0.0', tanim_sha: sha, baslangic: 'agac0' }));
  let k = await kapi(d, c2, g, { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, ['oyun-qa: tanım dosyası bulunamadı; tanim_sha denetlenemedi']);
  kur(d, sahteHarness('1.0.0', { 'oyun-qa': tanim }));
  k = await kapi(d, c2, g, { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, []);
  kayit(ONAY({ head: c2, oyun: basename(d), harness: '1.0.0', tanim_sha: sha, baslangic: 'agac0' }), ONAY({ head: c1, karar: 'RED', zaman: '2026-12-01T05:00:00Z', oyun: basename(d), harness: '1.0.0', tanim_sha: sha, baslangic: 'agac0' }));
  k = await kapi(d, c2, g, { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, [], 'c1 c2\'nin atası: geç biten eski tarama yeni ONAY\'ı ezmez');
});

test('kilit: canlı işlem varken durur; ölü pid, 2 saatten eski ve bozuk kilit uyarıyla alınır; bırakınca silinir', () => {
  const dizin = gecici('kilit-');
  const a = kilitAl('x-canli', { dizin });
  assert.equal(a.uyari, null);
  assert.throws(() => kilitAl('x-canli', { dizin }), /başka bir işlem sürüyor/);
  assert.equal(kilitAl('x-test', { dizin }).uyari, null); // ortam ayrı
  assert.match(kilitAl('x-canli', { dizin, canliMi: () => false }).uyari, /yaşamıyor/);
  assert.match(kilitAl('x-canli', { dizin, simdi: () => Date.now() + 3 * 3600e3 }).uyari, /dk eski/);
  writeFileSync(join(dizin, 'x-canli.lock'), '{yarım');
  const b = kilitAl('x-canli', { dizin });
  assert.match(b.uyari, /bozuk kilit/);
  b.birak(); assert.equal(existsSync(b.yol), false);
  assert.throws(() => kilitAl('../kaçış', { dizin }), /geçersiz/);
});

test('yarım işlem: canlı adıma girip "yayinda" bitmeyen son işlem; sonra başarılı yayın çözer', () => {
  const kl = 'C:\\o\\x';
  const s = (o) => ({ zaman: T, klasor: kl, ...o });
  assert.equal(yarimIslem([s({ islem: 'a', sonuc: 'durdu', adimlar: ['kapi', 'kurulum'] })], kl), null); // canlıya dokunmadı
  assert.equal(yarimIslem([s({ sonuc: 'yayinda-dogrulanamadi' })], kl), null); // eski satır (islem yok)
  const il = s({ islem: 'b', tur: 'yayin-ilerleme', basliyor: 'pages', adimlar: ['denetim'] });
  assert.equal(yarimIslem([il], kl).islem, 'b');
  assert.equal(yarimIslem([il], 'c:\\o\\X').islem, 'b');
  assert.equal(yarimIslem([il, s({ islem: 'b', sonuc: 'yayinda', adimlar: ['pages', 'dogrulama'] })], kl), null);
  assert.equal(yarimIslem([il, s({ islem: 'c', sonuc: 'durdu', adimlar: ['kapi'] })], kl).islem, 'b'); // sonraki başarısız deneme çözmez
  assert.equal(yarimIslem([il, s({ islem: 'c', sonuc: 'yayinda' })], kl), null);
  assert.equal(yarimIslem([s({ islem: 'd', sonuc: 'durdu', adimlar: ['denetim', 'islev-canli'] })], kl).islem, 'd'); // Pages düştü
  assert.equal(yarimIslem([s({ islem: 'e', tur: 'goc', basliyor: 'pages' }), s({ islem: 'f', kuru: true, tur: 'yayin-ilerleme', basliyor: 'pages' })], kl), null);
});

test('yarım işlemin canlı durumu (sahte ağ): Pages kanıtı ve işlev sürümü', async () => {
  const html = '<script src="/assets/a-1.js"></script><script src="https://cdn.x/y.js"></script>';
  const kanit = canliKanit(html);
  assert.deepEqual(kanit, { tur: 'betik', betikler: ['/assets/a-1.js'] });
  assert.ok(kanitUyar('<x>/assets/a-1.js</x>', kanit) && !kanitUyar('/assets/a-0.js', kanit));
  const h = canliKanit('<p>merhaba</p>\r\n');
  assert.ok(kanitUyar('<p>merhaba</p>\n', h) && !kanitUyar('<p>eski</p>', h) && !kanitUyar('', canliKanit('')));
  const yarim = { islem: 'b', baslangic: '2026-12-01T10:00:00Z', tur: 'yayin-ilerleme', basliyor: 'pages', adimlar: ['denetim', 'islev-canli'], hedef: { commit: 'c', paket: 'p', kanit } };
  const fetchFn = async () => ({ ok: true, text: async () => html });
  const islevListesi = async () => 'Bilgi satırı\n' + JSON.stringify([{ slug: 'dogrula-x', version: 7, updated_at: Date.parse('2026-12-01T10:05:00Z') }, { slug: 'eski', version: 2, updated_at: Date.parse('2026-11-01T00:00:00Z') }]);
  const d = await yarimDurum({ yarim, adres: 'https://x', islevler: ['dogrula-x', 'eski', 'yok'], fetchFn, islevListesi });
  assert.equal(d.pages, 'hedef'); assert.equal(d.sonuc, 'tamamlanmadi');
  assert.deepEqual(d.islevler.map((f) => [f.ad, f.surum, f.islemden_sonra]), [['dogrula-x', 7, true], ['eski', 2, false], ['yok', null, null]]);
  const d2 = await yarimDurum({ yarim, adres: 'https://x', islevler: ['dogrula-x'], fetchFn: async () => { throw new Error('ağ'); }, islevListesi: async () => 'bozuk' });
  assert.deepEqual([d2.pages, d2.islevler], ['okunamadi', 'okunamadi']);
  const d3 = await yarimDurum({ yarim, adres: 'https://x', fetchFn: async () => ({ ok: true, text: async () => '/assets/a-0.js' }) });
  assert.deepEqual([d3.pages, d3.islevler], ['hedef-degil', null]);
});

// ---- v0.30.0 (ikinci inceleme: Fable + GPT, kurucu 1 Aralık) ----
import { belgeIstisnasiDenetle, belgeMi, harnessModulu } from './ajan-kapisi.mjs';
import { yarimKarar } from './islem.mjs';
import { gocToparla, gocYarim } from './goc-gonder.mjs';
import { oncekiYukleme } from './icerik-yukle.mjs';
import { spawn } from 'node:child_process';

test('v0.30.0 GEÇERSİZ: önceki RED\'i ezmez; ONAY\'dan sonra gelirse askıya alır; tek başına kayıt yok (rapor_eksik, agac_degisti)', () => {
  const G = (neden, zaman = '2026-12-01T05:00:00Z') => ONAY({ karar: 'GEÇERSİZ', neden, zaman });
  const red = ONAY({ karar: 'RED', zaman: '2026-12-01T02:00:00Z' });
  for (const n of ['rapor_eksik', 'agac_degisti', undefined]) assert.deepEqual(denetle({ ...temel, kayitlar: [red, G(n)] }).engel, ['oyun-qa: son karar RED']);
  assert.match(denetle({ ...temel, kayitlar: [ONAY(), G('agac_degisti')] }).engel[0], /oyun-qa: kayıt yok \(son kayıt GEÇERSİZ: agac_degisti\)/);
  assert.match(denetle({ ...temel, kayitlar: [G('rapor_eksik')] }).engel[0], /oyun-qa: kayıt yok \(son kayıt GEÇERSİZ: rapor_eksik\)/);
  // ONAY GEÇERSİZ'den sonra gelirse geçerli
  assert.deepEqual(denetle({ ...temel, kayitlar: [G('rapor_eksik', '2026-12-01T00:30:00Z'), ONAY({ oyun: 'sahte-masasi', harness: '1', tanim_sha: 'a' })], tanimSha: () => 'a' }).engel, []);
});

test('v0.30.0 eski biçim: zorunlu oyunda üç alandan biri eksik ONAY geçersiz; geçiş bekliyorsa uyarı', () => {
  const tam = { oyun: 'sahte-masasi', harness: '1.0.0', tanim_sha: 'aaaaaaaaaaaa', baslangic: 'agac0' };
  const ts = () => 'aaaaaaaaaaaa';
  assert.deepEqual(denetle({ ...temel, zorunlu: true, kayitlar: [ONAY(tam)], tanimSha: ts }), { engel: [], uyari: [] });
  for (const eksik of ['oyun', 'harness', 'tanim_sha']) {
    const k = ONAY({ ...tam, [eksik]: undefined });
    assert.match(denetle({ ...temel, zorunlu: true, kayitlar: [k], tanimSha: ts }).engel[0], new RegExp(`eski biçimde \\(${eksik} yok\\); zorunlu`));
    const g = denetle({ ...temel, kayitlar: [k], tanimSha: ts });
    assert.deepEqual(g.engel, []); assert.match(g.uyari[0], /eski biçimde.*geçerli sayıldı/);
  }
});

test('v0.30.0 tek kök: hangi-ajan harness kökünden; modül yoksa engel; köprü yalnız kök çözülemez ve zorunlu değilse', { skip: harnessYok }, async () => {
  const { d, commit } = depo();
  const c = commit('a.ts', '1');
  const h = sahteHarness('1.0.0', {}, { 'cekirdek/bin/hangi-ajan.mjs': "export const ajanlar = () => ['sahte-ajan']; export const ayarOku = () => ({});\n" });
  kur(d, h, { engelleyici: ['sahte-ajan'] });
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]);
  let k = await kapi(d, c, join(d, 'g.jsonl'), { liste: l });
  assert.deepEqual(k.gerekenler, ['sahte-ajan']); assert.deepEqual(k.engel, ['sahte-ajan: kayıt yok']);
  kur(d, sahteHarness('1.0.0', {}, {}), { engelleyici: ['sahte-ajan'] });
  k = await kapi(d, c, join(d, 'g.jsonl'), { liste: l });
  assert.match(k.engel[0], /harness kökünde cekirdek\/bin\/hangi-ajan\.mjs yok/);
  assert.match((await harnessModulu({ kok: 'x', kaynak: null }, 'hangi', true)).sorun, /zorunlu oyunda ana depo köprüsü/);
  assert.equal(typeof (await harnessModulu({ kok: 'x', kaynak: null }, 'onay', false)).mod.agacOzeti, 'function');
});

test('v0.30.0 her_iste yükü: belge izin listesi kökten sabit; yalnız belge değişimi oyun-qa\'yı yeniden istemez', { skip: harnessYok }, async () => {
  for (const [f, b] of [['docs/notlar.md', true], ['README.md', true], ['docs/a.txt', true], ['public/docs/app.js', false], ['src/README.md', false],
    ['docs/x.js', false], ['docs/x.json', false], ['src/docs/x.ts', false], ['dist/x.md', false], ['lib/x.md', false], ['docs/alt/y.md', true],
    ['public/notlar.md', false], ['app/docs/a.md', false]]) assert.equal(belgeMi(f, ['dist']), b, f);
  const { d, git, commit } = depo();
  commit('yayin.json', JSON.stringify({ cikti: 'dist' }));
  const c1 = commit('a.ts', '1');
  const agac = git('rev-parse', 'HEAD^{tree}').stdout.trim();
  yaz(join(d, '.harness/engelleyici.json'), { engelleyici: ['oyun-qa'] });
  yaz(join(d, '.harness/onaylar.jsonl'), JSON.stringify(ONAY({ head: c1, agac, oyun: basename(d) })) + '\n');
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }]);
  const kp = async () => (await kapi(d, git('rev-parse', 'HEAD').stdout.trim(), join(d, 'g.jsonl'), { liste: l, yalniz: ['oyun-qa'] })).engel;
  mkdirSync(join(d, 'docs'), { recursive: true });
  commit('docs/notlar.md', 'not'); commit('README.md', 'oku');
  assert.deepEqual(await kp(), []);
  // v0.30.1: istisna işaretlenir ve derleme çıktısıyla doğrulanır (belge `?raw` ile pakete gömülebilir)
  writeFileSync(join(d, 'g.jsonl'), JSON.stringify({ zaman: T, oyun: 'x', klasor: d, commitTam: c1, paket: { sha256: 'P1' }, sonuc: 'yayinda' }) + '\n');
  const k = await kapi(d, git('rev-parse', 'HEAD').stdout.trim(), join(d, 'g.jsonl'), { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual([k.belge_istisnasi, k.belge_istisnasi_ajanlar, k.onceki_paket], [true, [{ ajan: 'oyun-qa', engelleyici: true }], 'P1']);
  assert.deepEqual(belgeIstisnasiDenetle(k, 'P1'), { engel: [], uyari: [] }, 'aynı paket: istisna geçer');
  assert.deepEqual(belgeIstisnasiDenetle(k, 'P2').engel, ["oyun-qa: belge istisnası geçersiz: derleme çıktısı değişti; oyun-qa ONAY'ı gerekir"]);
  assert.match(belgeIstisnasiDenetle({ ...k, onceki_paket: null }, 'P1').engel[0], /önceki paket özeti yok/);
  const uy = belgeIstisnasiDenetle({ ...k, belge_istisnasi_ajanlar: [{ ajan: 'kod-gozden-gecirici', engelleyici: false }] }, 'P2');
  assert.deepEqual(uy.engel, []); assert.match(uy.uyari[0], /kod-gozden-gecirici: belge istisnası geçersiz/);
  mkdirSync(join(d, 'public/docs'), { recursive: true }); commit('public/docs/app.js', 'kod');
  assert.match((await kp())[0], /oyun-qa: ONAY sonrasında/);
});

test('v0.30.0 --ayar: commit\'te yayin.json varsa reddedilir', () => {
  const { d, commit } = depo();
  commit('yayin.json', JSON.stringify({ oyun: 'x' }));
  const ev = gecici('ev-');
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'yayinla.mjs'), d, 'HEAD', '--ayar', join(d, 'yayin.json'), '--kuru'],
    { cwd: d, encoding: 'utf8', env: { ...process.env, USERPROFILE: ev, HOME: ev } });
  assert.notEqual(r.status, 0); assert.match(r.stderr, /--ayar reddedildi/);
});

test('v0.30.0 yarım işlem karar tablosu: tamam / yeniden / dur (kısmi, sorgulanamıyor)', () => {
  const d = (o) => ({ adimlar: ['denetim'], basliyor: 'pages', pages: 'hedef', islevler: null, ...o });
  const f = (s) => [{ ad: 'dogrula-x', surum: 3, guncelleme: 'z', islemden_sonra: s }];
  assert.equal(yarimKarar(d()).karar, 'tamam');
  assert.equal(yarimKarar(d({ pages: 'hedef-degil' })).karar, 'yeniden');
  assert.equal(yarimKarar(d({ pages: 'okunamadi' })).karar, 'dur');
  // işlev yeni, Pages eski → kısmi
  const k = yarimKarar(d({ adimlar: ['denetim', 'islev-canli'], pages: 'hedef-degil', islevler: f(true) }));
  assert.equal(k.karar, 'dur'); assert.deepEqual(k.tablo.map((t) => t.durum), ['uygulanmadi', 'uygulandi']);
  assert.equal(yarimKarar(d({ adimlar: ['denetim', 'islev-canli'], islevler: f(true) })).karar, 'tamam');
  assert.equal(yarimKarar(d({ adimlar: ['denetim', 'islev-canli'], islevler: 'okunamadi' })).karar, 'dur');
  // işlev adımında öldü, Pages'e hiç gelinmedi, kanıt yok, işlev gitmemiş → yeniden
  assert.equal(yarimKarar(d({ adimlar: ['denetim'], basliyor: 'islev-canli', pages: null, islevler: f(false) })).karar, 'yeniden');
  // toparlama satırı yarım işlemi kapatır
  const kl = 'C:\\o\\x';
  const il = { zaman: T, klasor: kl, islem: 'b', tur: 'yayin-ilerleme', basliyor: 'pages', adimlar: ['denetim'] };
  assert.equal(yarimIslem([il, { zaman: T, klasor: kl, islem: 'b', tur: 'yayin-toparlama', sonuc: 'elle-toparlandi' }], kl), null);
});

test('v0.30.0 göç yarım işlemi: uygulanmış göç yinelenmez, kalan aynı kimlikle; içerik aynı özetle atlanır', () => {
  const kok = resolve('C:\\x\\oyun-ortak'); // gocYarim kökü resolve eder; Linux'ta (CI) bu yol göreli sayılır
  const il = { zaman: T, klasor: kok, tur: 'goc-ilerleme', hedef: 'canli', islem: 'g1', dosyalar: ['8800_a.sql', '8810_b.sql'], dosyaOzet: { '8800_a.sql': 'h1', '8810_b.sql': 'h2' } };
  assert.equal(gocYarim([il], kok, 'canli').islem, 'g1');
  assert.equal(gocYarim([il], kok, 'test'), null);
  assert.equal(gocYarim([il, { klasor: kok, tur: 'goc', hedef: 'canli', islem: 'g1', sonuc: 'hata' }], kok, 'canli'), null);
  assert.deepEqual(gocToparla(il, ['8810_b.sql']), { uygulanan: ['8800_a.sql'], kalan: ['8810_b.sql'] });
  assert.deepEqual(gocToparla(il, []), { uygulanan: ['8800_a.sql', '8810_b.sql'], kalan: [] });
  const s = { tur: 'icerik', kanal: 'icerik-yukle', klasor: resolve('C:\\o\\koku-izi'), hedef: 'rpc/r', ref: 'test', paket: { sha256: 'abc' }, sonuc: 'yuklendi' };
  const q = { klasor: 'c:\\o\\Koku-Izi', hedef: 'rpc/r', ref: 'test', sha256: 'abc' };
  assert.ok(oncekiYukleme([s], q));
  for (const fark of [{ sonuc: 'hata' }, { ref: 'canli' }, { paket: { sha256: 'x' } }, { hedef: 'rpc/y' }]) assert.equal(oncekiYukleme([{ ...s, ...fark }], q), undefined);
});

test('v0.30.0 kilit yarışı: bayat kilidi aynı anda devralmaya çalışan süreçlerden yalnız biri alır', async () => {
  const dizin = gecici('kilit-');
  writeFileSync(join(dizin, 'x-canli.lock'), JSON.stringify({ pid: process.pid, zaman: new Date(Date.now() - 3 * 3600e3).toISOString() }));
  const mod = pathToFileURL(join(import.meta.dirname, 'islem.mjs')).href;
  const kod = `import { kilitAl } from '${mod}'; try { kilitAl('x-canli', { dizin: ${JSON.stringify(dizin)} }); console.log('ALDI'); setTimeout(() => {}, 3000); } catch (e) { console.log('DUR ' + e.message); }`;
  const cocuk = () => new Promise((ok) => { const p = spawn(process.execPath, ['--input-type=module', '-e', kod]); let o = ''; p.stdout.on('data', (b) => (o += b)); p.on('close', () => ok(o)); });
  const sonuc = await Promise.all(Array.from({ length: 6 }, cocuk));
  assert.equal(sonuc.filter((o) => o.startsWith('ALDI')).length, 1, sonuc.join(' | '));
});

test('v0.30.0 taban yedeği: önceki yayın yoksa bütün izlenen dosyalar; önceki yayın oyun kimliğiyle eşlenir', { skip: harnessYok }, async () => {
  const { d, git, commit } = depo();
  commit('yayin.json', JSON.stringify({ oyun: 'tabanli' }));
  const ilk = commit('puan.ts', 'p');
  for (let i = 0; i < 21; i++) commit('a.txt', String(i));
  const son = git('rev-parse', 'HEAD').stdout.trim();
  yaz(join(d, '.harness/engelleyici.json'), { engelleyici: [] });
  const l = liste([{ oyun: 'tabanli', klasor: d, koruma: 'gecis-bekliyor' }]);
  const g = join(d, 'g.jsonl');
  // önceki yayın yok: 21 commit önceki puan.ts de sayılır (eski ~20 yedeği kaçırırdı)
  let k = await kapi(d, son, g, { liste: l });
  assert.equal(k.taban, null); assert.ok(k.gerekenler.includes('puan-hakemi'));
  // önceki yayın başka klasör yolunda ama aynı oyun kimliğiyle: taban o commit
  writeFileSync(g, JSON.stringify({ zaman: T, klasor: 'C:/baska/yol', oyun: 'tabanli', commitTam: ilk, sonuc: 'yayinda' }) + '\n');
  k = await kapi(d, son, g, { liste: l });
  assert.equal(k.taban, ilk); assert.ok(!k.gerekenler.includes('puan-hakemi'));
  // başka oyunun aynı klasördeki satırı taban olmaz; commit'i depoda olmayan yayın da
  writeFileSync(g, [{ zaman: T, klasor: d, oyun: 'baska', commitTam: ilk, sonuc: 'yayinda' }, { zaman: T, oyun: 'tabanli', commitTam: 'f'.repeat(40), sonuc: 'yayinda' }]
    .map((x) => JSON.stringify(x)).join('\n') + '\n');
  k = await kapi(d, son, g, { liste: l });
  assert.equal(k.taban, null); assert.ok(k.gerekenler.includes('puan-hakemi'));
});

test('v0.30.2 başlangıç bağı: zorunlu oyunda baslangic yok ya da "yok" olan ONAY eksik; geçiş bekliyorsa geçerli', () => {
  const tam = { oyun: 'sahte-masasi', harness: '0.10.1', tanim_sha: 'aaaaaaaaaaaa' };
  const ts = () => 'aaaaaaaaaaaa';
  for (const b of [undefined, 'yok']) {
    const k = ONAY({ ...tam, baslangic: b });
    assert.match(denetle({ ...temel, zorunlu: true, kayitlar: [k], tanimSha: ts }).engel[0], /oyun-qa: kayıt yok \(ONAY başlangıç ağacına bağlı değil/);
    assert.deepEqual(denetle({ ...temel, kayitlar: [k], tanimSha: ts }).engel, []);
  }
  assert.deepEqual(denetle({ ...temel, zorunlu: true, kayitlar: [ONAY({ ...tam, baslangic: 'agac1' })], tanimSha: ts }).engel, []);
});

test('v0.30.2 yarım işlem hedef kanıtı paket özetiyle: CSS/içerik değişikliğinde eski canlı "tamam" sayılmaz; önceki yayınla aynı paket yeniden', async () => {
  const { PAKET_DOSYASI, ayirtEdilemez } = await import('./islem.mjs');
  const html = '<link rel="stylesheet" href="/assets/s-1.css"><script src="/assets/a-1.js"></script>';
  const kanit = canliKanit(html, 'yeni');
  assert.deepEqual(kanit, { tur: 'betik', betikler: ['/assets/s-1.css', '/assets/a-1.js'], paket: 'yeni' });
  // canlı: aynı index.html (yalnız içerik dosyası değişti), kökteki paket dosyası eski
  const canli = (paket) => async (u) => ({ ok: true, text: async () => (u.endsWith(PAKET_DOSYASI) ? `${paket}\n` : html) });
  const yarim = { islem: 'p', baslangic: '2026-12-02T10:00:00Z', tur: 'yayin-ilerleme', basliyor: 'pages', adimlar: ['denetim'],
    hedef: { commit: 'c2', paket: 'yeni', kanit }, onceki: { commit: 'c1', paket: 'eski', kanit: canliKanit(html, 'eski') } };
  let d = await yarimDurum({ yarim, adres: 'https://x', fetchFn: canli('eski') });
  assert.equal(d.pages, 'hedef-degil'); assert.equal(yarimKarar(d).karar, 'yeniden');
  d = await yarimDurum({ yarim, adres: 'https://x', fetchFn: canli('yeni') });
  assert.equal(d.pages, 'hedef'); assert.equal(yarimKarar(d).karar, 'tamam');
  // paket dosyası yoksa (SPA index.html döner) hedef değil
  d = await yarimDurum({ yarim, adres: 'https://x', fetchFn: async () => ({ ok: true, text: async () => html }) });
  assert.equal(d.pages, 'hedef-degil');
  // hedef paket önceki yayınla aynı: canlı ayırt edemez → tamam değil, yeniden
  const ayni = { ...yarim, onceki: { commit: 'c1', paket: 'yeni' } };
  assert.ok(ayirtEdilemez(ayni));
  d = await yarimDurum({ yarim: ayni, adres: 'https://x', fetchFn: canli('yeni') });
  assert.equal(d.pages, 'ayirt-edilemez'); assert.equal(yarimKarar(d).karar, 'yeniden');
  // eski kayıt (paketsiz): kanıtlar aynıysa da ayırt edilemez
  assert.ok(ayirtEdilemez({ hedef: { kanit: canliKanit(html) }, onceki: { kanit: canliKanit(html) } }));
  // işlev uygulandı + Pages ayırt edilemez → yeniden; işlev uygulanmadı + ayırt edilemez → yeniden; bilinmiyor → dur
  const f = (s) => [{ ad: 'dogrula-x', surum: 3, guncelleme: 'z', islemden_sonra: s }];
  const t = (o) => yarimKarar({ adimlar: ['denetim', 'islev-canli'], basliyor: 'pages', pages: 'ayirt-edilemez', ...o }).karar;
  assert.equal(t({ islevler: f(true) }), 'yeniden'); assert.equal(t({ islevler: f(false) }), 'yeniden'); assert.equal(t({ islevler: 'okunamadi' }), 'dur');
});

test('v0.30.4 zorunlu oyunda harness paket engelleyici listesi okunamazsa kesin (kurucu onayıyla geçilmez)', { skip: harnessYok }, async () => {
  const { rmSync } = await import('node:fs');
  const { d, commit } = depo();
  const c = commit('a.ts', '1');
  const h = sahteHarness('1.0.0');
  kur(d, h);
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]);
  let k = await kapi(d, c, join(d, 'g.jsonl'), { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual([k.kesin, k.engel], [[], ['oyun-qa: kayıt yok']]);
  rmSync(join(h, 'paketler/oyun/paket.json'));
  k = await kapi(d, c, join(d, 'g.jsonl'), { liste: l, yalniz: ['oyun-qa'] });
  assert.match(k.kesin[0], /koruma \(zorunlu\): harness paket engelleyici listesi okunamadı/);
});

test('v0.30.5 paket bağı: son yayından bu yana yalnız belge değiştiyse harness ne düşürürse düşürsün istisna işaretlenir; paket aynı → geçer, farklı (?raw) → durur', { skip: harnessYok }, async () => {
  const { d, git, commit } = depo();
  commit('yayin.json', JSON.stringify({ cikti: 'dist' }));
  const c1 = commit('a.ts', '1');
  yaz(join(d, '.harness/engelleyici.json'), { engelleyici: ['oyun-qa'] });
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'gecis-bekliyor' }]);
  const g = join(d, 'g.jsonl');
  writeFileSync(g, JSON.stringify({ zaman: T, oyun: 'x', klasor: d, commitTam: c1, paket: { sha256: 'P1' }, sonuc: 'yayinda' }) + '\n');
  mkdirSync(join(d, 'docs'), { recursive: true });
  commit('docs/x.md', 'not');
  const k = await kapi(d, git('rev-parse', 'HEAD').stdout.trim(), g, { liste: l });
  assert.equal(k.belge_istisnasi, true);
  assert.ok(k.belge_istisnasi_ajanlar.some((a) => a.ajan === 'oyun-qa' && a.engelleyici));
  assert.deepEqual(belgeIstisnasiDenetle(k, 'P1').engel, [], 'paket aynı: geçer');
  assert.ok(belgeIstisnasiDenetle(k, 'P2').engel.includes("oyun-qa: belge istisnası geçersiz: derleme çıktısı değişti; oyun-qa ONAY'ı gerekir"), 'paket farklı: durur');
  // Kod gözden geçirme 2 Aralık: güncel ağaçta oyun-qa'nın geçerli ONAY'ı varsa istisna onun için işaretlenmez (paket karşılaştırması gerekmez).
  const h = git('rev-parse', 'HEAD').stdout.trim();
  yaz(join(d, '.harness/onaylar.jsonl'), JSON.stringify(ONAY({ head: h, agac: git('rev-parse', 'HEAD^{tree}').stdout.trim(), oyun: basename(d) })) + '\n');
  const k3 = await kapi(d, h, g, { liste: l });
  assert.ok(!k3.belge_istisnasi_ajanlar.some((a) => a.ajan === 'oyun-qa'), 'geçerli ONAY: oyun-qa istisnasız');
  // Kod da değiştiyse istisna yok (normal kapı).
  commit('a.ts', '2');
  const k2 = await kapi(d, git('rev-parse', 'HEAD').stdout.trim(), g, { liste: l });
  assert.equal(k2.belge_istisnasi, false);
});
