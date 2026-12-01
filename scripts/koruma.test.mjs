// v0.29.0 (kurucu 1 Aralık, GPT incelemesi): korunan oyun listesi, ONAY eskimesi, kurucu onayının tek işleme bağlanması,
// harness kökü izin listesi, kilit ve yarım işlem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { IZINLI_KOKLER, denetle, harnessKokuBul, kapi, korumaDurumu, surumUyar } from './ajan-kapisi.mjs';
import { gocKapisi } from './goc-gonder.mjs';
import { kurucuOnayiKullanimi } from './onay-bagi.mjs';
import { canliKanit, kanitUyar, kilitAl, yarimDurum, yarimIslem } from './islem.mjs';

const gecici = (ad) => mkdtempSync(join(tmpdir(), ad));
const yaz = (y, o) => { mkdirSync(join(y, '..'), { recursive: true }); writeFileSync(y, typeof o === 'string' ? o : JSON.stringify(o)); };
const ARALIK = { en_az: '1.0.0', ust_haric: '2.0.0' };

/** İzin listesine eklenmiş sahte harness kökü (sürüm, isteğe bağlı ajan tanımı). */
function sahteHarness(surum, tanimlar = {}) {
  const h = gecici('harness-');
  yaz(join(h, '.claude-plugin/plugin.json'), { version: surum });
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

test('liste: eksik, geçersiz JSON, dizisiz → engel (geçilebilir); listede yok → geçiş bekliyor + uyarı', () => {
  const d = gecici('oyun-');
  assert.match(korumaDurumu(d, join(d, 'yok.json')).engel[0], /okunamadı.*ENOENT/);
  const bozuk = join(d, 'bozuk.json'); writeFileSync(bozuk, '{ "oyunlar": [');
  assert.match(korumaDurumu(d, bozuk).engel[0], /geçersiz JSON/);
  const dizisiz = join(d, 'd.json'); writeFileSync(dizisiz, '{}');
  assert.match(korumaDurumu(d, dizisiz).engel[0], /"oyunlar" dizisi yok/);
  const r = korumaDurumu(d, liste([]));
  assert.equal(r.koruma, 'gecis-bekliyor'); assert.deepEqual([r.engel, r.kesin], [[], []]); assert.match(r.uyari[0], /listesinde yok/);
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

test('kapı (git): sahte kökte tanım yok → engel; tanım sha eşleşir → geçer; ağaç sırası git atasıyla', async () => {
  const { d, commit } = depo();
  const c1 = commit('a.md', '1'); const c2 = commit('b.md', '2');
  const tanim = '---\ndescription: test\n---\nx';
  const sha = createHash('sha256').update(tanim).digest('hex').slice(0, 12);
  const l = liste([{ oyun: 'x', klasor: d, koruma: 'zorunlu', harness: ARALIK }]);
  kur(d, sahteHarness('1.0.0'));
  const g = join(d, 'g.jsonl');
  const kayit = (...k) => writeFileSync(join(d, '.harness/onaylar.jsonl'), k.map((x) => JSON.stringify(x)).join('\n') + '\n');
  kayit(ONAY({ head: c2, oyun: undefined, harness: '1.0.0', tanim_sha: sha }));
  let k = await kapi(d, c2, g, { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, ['oyun-qa: tanım dosyası bulunamadı; tanim_sha denetlenemedi']);
  kur(d, sahteHarness('1.0.0', { 'oyun-qa': tanim }));
  k = await kapi(d, c2, g, { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, []);
  kayit(ONAY({ head: c2, harness: '1.0.0', tanim_sha: sha }), ONAY({ head: c1, karar: 'RED', zaman: '2026-12-01T05:00:00Z', harness: '1.0.0', tanim_sha: sha }));
  k = await kapi(d, c2, g, { liste: l, yalniz: ['oyun-qa'] });
  assert.deepEqual(k.engel, [], 'c1 c2\'nin atası: geç biten eski tarama yeni ONAY\'ı ezmez');
});

test('kurucu onayı tek işlem ve tek oyun: aynı oyun+commit serbest, başka commit ya da oyun durur', () => {
  const d = gecici('oyun-'), e = gecici('oyun-'), g = join(d, 'g.jsonl');
  const c = 'a'.repeat(40);
  assert.equal(kurucuOnayiKullanimi({ gerekce: 'n', klasor: d, commit: c, gunlukYolu: g }), null);
  writeFileSync(g, JSON.stringify({ zaman: T, klasor: d, oyun: 'x', commit: c.slice(0, 7), commitTam: c, kurucuOnayi: 'n', sonuc: 'durdu' }) + '\n');
  assert.equal(kurucuOnayiKullanimi({ gerekce: 'n', klasor: d, commit: c, gunlukYolu: g }), null);
  assert.match(kurucuOnayiKullanimi({ gerekce: 'n', klasor: d, commit: 'b'.repeat(40), gunlukYolu: g }), /başka işlemde kullanıldı \(x aaaaaaa/);
  assert.match(kurucuOnayiKullanimi({ gerekce: 'n', klasor: e, commit: c, gunlukYolu: g }), /başka işlemde/);
  assert.equal(kurucuOnayiKullanimi({ gerekce: 'başka', klasor: e, commit: c, gunlukYolu: g }), null);
  // oyunun olaylar.jsonl'i de sayılır
  yaz(join(e, '.harness/olaylar.jsonl'), JSON.stringify({ zaman: T, tur: 'yanlis-red', commit: 'c'.repeat(40), gerekce: 'm' }) + '\n');
  assert.match(kurucuOnayiKullanimi({ gerekce: 'm', klasor: e, commit: c, gunlukYolu: g }), /başka işlemde/);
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
