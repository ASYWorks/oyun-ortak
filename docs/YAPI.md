# oyun-ortak yapı belgesi

**Durum:** taslak, 8 Aralık 2026; 9 Aralık bağımsız okuması (Opus) işlendi: 21 bulgu, sayılar ve eskiyen maddeler düzeltildi. Paket üretilmeden önce sayılar yeniden alınır ve `--denetle` 0 ESKİ olur.
**Sürüm:** yayındaki sürüm 0.31.2 (etiket nesnesi `61f9dcf`, commit `3e8dc87`, 6 Aralık). `main`'de 0.31.3'e giden 30'dan çok commit var (9 Aralık, HEAD `255566b` sonrası).
**Kime:** bağımsız inceleyiciye (model ya da kişi). Kök `C:\Projeler\oyunlar\CLAUDE.md` "Dış inceleme raporu kuralı"na göre yazılmıştır: güncel ayrıntı, zorunlu "Geliştirmeye açık zayıf yönler" (§13) ve "Genel kontrol" (§14) bölümleri.

Belgedeki sayıların çoğu 8 Aralık'ta depodan sayıldı. Başka belgeden alınan ya da yeniden ölçülmeyen sayılar "(doğrulanmadı)" ya da kaynağıyla işaretlidir; tam liste §15'te.

---

## 1. Kısa özet

oyun-ortak, ASYWorks'ün bütün mobil ve web oyunlarının ortak kütüphanesi ve ortak arka ucudur. İki parçası vardır:

1. **İstemci paketi `@oyun/ortak`:** oyunlar GitHub etiketiyle bağlar (`github:ASYWorks/oyun-ortak#vX.Y.Z`). 11 alt yol: kayıt, hesap, sıralama, ölçüm, ödeme, etkinlik, geri bildirim, bildirim, bayrak, his, sunucu-node.
2. **Ortak arka uç:** tek Supabase hesabında iki proje (`oyun-canli`, `oyun-test`). Bütün oyunların şeması, göçleri, ortak sunucu işlevleri ve yayın, göç ve yükleme betikleri bu depodadır.

Depo ayrıca bütün oyunların **yayın kapısını** taşır: oyunlar istemcilerini bu depodaki `scripts/yayinla.mjs` ile yayınlar. Göç, korumalı içerik ve günlük içerik yüklemeleri de buradaki betiklerden geçer. Kapı, harness eklentisinin denetçi ajanlarının ONAY kayıtlarını okur.

| Ölçü | Değer (8 Aralık) | Kaynak |
|---|---|---|
| Sürüm | 0.31.2 yayında, 0.31.3 geliştiriliyor | `package.json`, `CHANGELOG.md`, `git tag` |
| Göç dosyası | 186 (ilk `20261113000000_ortak_temel`, son `20261206008900_remzle_ikincil_baslangic`) | `supabase/migrations` |
| Şema | `ortak`, `public` ve 15 oyun şeması | göçlerdeki `create table` ifadeleri |
| `ortak` şemasında `create table` | 36 ad (kaldırılan varsa dahil) | göçler |
| Ortak sunucu işlevi | 3 (`odeme-webhook`, `giris-epostasi`, `dogrula-deneme`) + `sablon/dogrula` | `supabase/functions` |
| İstemci paket kodu | 11 `index.ts`, toplam 2.420 satır | `src/*/index.ts` |
| Test dosyası | 69 (birim 16, işlev ve betik 16, sunucu 37) | `src`, `supabase/functions`, `scripts`, `tests/sunucu` |
| Test çağrısı (satır başı `test(`/`it(`) | birim + betik 230, sunucu 213 | kaba sayım, koşu sayısı değil |
| Betik (`scripts/`, test hariç) | 31 | `scripts/` |
| Bağlı oyun deposu | 16 (paket sürümleri v0.23.3–v0.26.0) | oyun depolarının `package.json`'u |
| Korunan oyun listesi | 19 satır (18 oyun + oyun-ortak); 3'ü `zorunlu` | `korunan-oyunlar.json` |
| Takip edilen dosya | 402 (9 Aralık) | `git ls-files` |

---

## 2. Kesin kararlar (oyun-ortak'ı bağlayanlar)

Kaynak: `oyun-ortak/CLAUDE.md` "Kesin kararlar", `_ortak/ORTAK_MODUL.md` "Kesin kararlar", `docs/PLAN.md` §1.

- **Ücretli yapay zekâ ya da ücretli API çağrısı yok.** Hiçbir oyunda çalışma anında.
- **Web barındırma Cloudflare Pages.** Vercel kullanılmaz; kalan eski oyunlar taşınıyor. Cloudflare Workers ve D1 veritabanı olarak kullanılmaz; istisna Halka'nın kenar Worker'ı ve KV'si (günlük içerik önbelleği; `halka-kelime/wrangler.toml`, ISLETIM `kenar_kv`). Gerçek zamanlı sunucu yalnız Sticky Ten'de (Render, aylık ~7 $; doğrulanmadı).
- **Supabase:** `oyun-canli` (`qzxchutjzhyzzaoxzroh`) ve `oyun-test` (`vbygbyurswjjmiqrhvmo`), ikisi de Frankfurt (eu-central-1). Göçler yalnız bu depoda. `ortak.urunler`'e yalnız oyun-ortak göçü yazar.
- **Giriş:** Google ve Apple her oyunda zorunlu ve öne çıkarılır, e-posta kodu yedek. Misafir Supabase anonim oturumudur ve ilk çevrimiçi işte açılır.
- **Ölçüm:** PostHog AB bulutu, ücretsiz, kartsız. Kota dolarsa ölçüm sessizce durur.
- **Derleme ve testler yerelde.** GitHub Actions kullanılmaz (gizli depolarda dakika kotası var, ödeme yöntemi yok). Tek istisna bu deponun `.github/workflows/test.yml`'i: depo açık olduğu için dakika sayılmaz. iOS derlemesi Codemagic ücretsiz katmanında.
- **Depo açık** (`ASYWorks/oyun-ortak`, PLAN §1). Paket yöneticisi npm. Gizli değer depoya girmez; gizli değerler yalnız kurucunun bilgisayarında `~/.oyun-ortak/` altındadır.
- **Oyuna özgü arayüz ve kural kodu burada olmaz.** Oyunun doğrulama işlevi (`dogrula-<oyun>`) oyunun kendi deposunda durur, çünkü oyun motorunu içe aktarır. Oyuna özgü şema ise burada, göç olarak durur.
- **Sürekli onay (kurucu 29 Kasım, süresiz):** sormadan yapılabilir: push (force hariç), testler ve gereken ONAY'lardan sonra yayın, test ve canlı göç, bütçe içinde ölçüm. Yine sorulur: oyuncu verisi silme; para, fiyat ve ödeme; kural istisnası; yeni hesap ya da depo; bütçe aşımı; geri alınamayan iş.
- **Model (kurucu 8 Aralık):** yalnız Opus 5.5 (basit işte Sonnet 5.5); Fable hiçbir yerde yok.

### 8 Aralık portföy kararlarının oyun-ortak'a etkisi
Kaynak: `ORTAK_MODUL.md` "Portföy kararları (kurucu 8 Aralık 2026)".
- **Masa paketi:** Koz Hesabı, Kapı Ustası, El Bitir ve Pişti Pasyansı tek uygulamada alt oyun olur. Koz, Kapı ve El Bitir harness kurulumundan önce taşınır. oyun-ortak'a düşen iş: hesap, ilerleme, sıralama ve ödeme eşlemesi. Ayrıca "oyun oyun ayrı hesap" kuralının (A16) alt oyunlarda nasıl yorumlanacağı yazılacak. Plan henüz yazılmadı.
- **Çocuk uygulaması** (Baykuş Postanesi, Hece Kurbağası, Uyku Sırası): ölçüm, giriş ve lig yok; satın alma ebeveyn kapısı arkasında. Paketlerin bu kipte kapatılabilmesi gerekecek. Bugün böyle bir kip yok.
- Kara Kare elendi. Mağaza 1.0'dan sonra; önizlemede günlük ve lig kilidi sürüyor. Sticky Ten'e yeni yatırım yok; gerçek zamanlı sunucunun kapanması 1.2'den sonra oyuncu sayısına göre karara bağlanacak.

---

## 3. Depo yapısı

| Klasör / dosya | İçerik |
|---|---|
| `src/<paket>/` | İstemci paketleri (TypeScript). `prepare` betiği kurulumda `tsc` ile `dist/`'e derler; `dist/` git'te yok |
| `sunucu/mod.ts`, `sunucu/sure.ts` | `dogrula-<oyun>` işlevlerinin ortak Deno iskeleti: yalnız POST, CORS, JWT doğrulama, kullanıcı başına istek sınırı. Oyunlar import map'te `raw.githubusercontent.com/ASYWorks/oyun-ortak/<etiket>/sunucu/mod.ts` adresinden alır |
| `sablon/dogrula/` | Oyun deposuna kopyalanan `dogrula-<oyun>` şablonu |
| `supabase/migrations/` | 186 göç (bütün oyunlar) |
| `supabase/functions/` | `odeme-webhook` (RevenueCat), `giris-epostasi` (e-posta kodu gönderim kancası), `dogrula-deneme` (şablonun çalışan örneği, testlerde kullanılır) |
| `supabase/config.toml`, `seed.sql`, `templates/` | Auth ve işlev ayarı (`otp_expiry = 600`; `odeme-webhook` ve `giris-epostasi` için `verify_jwt = false`), yerel tohum, giriş e-postası şablonu |
| `scripts/` | Yayın, göç, yükleme, gizli değer, yedek, sağlık ve rapor betikleri (§6) |
| `tests/sunucu/` | Yerel Supabase yığınına karşı uçtan uca sunucu testleri (37 dosya). `yetki-izin.json`: anon ve authenticated rollerinin beklenen yetkileri |
| `site/` | asyworks.com (Cloudflare Pages): gizlilik, hesap silme, oyunlar, marka, yazılar; `_headers` güvenlik başlıkları |
| `ornek/index.html` | Paket tanıtım sayfası |
| `korunan-oyunlar.json` | Yayın kapısının oyun listesi ve koruma düzeyi (§7.2) |
| `.harness/engelleyici.json` | Kapı kurulum işareti: göç ve işlev betikleri (`ajan-kapisi.mjs` `ortakKapi`) dosyanın varlığına bakar, listeyi okumaz; gereken her ajan (güvenlik, puan göçünde puan-hakemi) engelleyicidir. Listedeki kod-gozden-gecirici sürüm denetimi yordamında engelleyicidir (Z-9) |
| `.harness/betikler.json` | Harness `betik.mjs`'in koşturduğu deneme betikleri (bugün `urun-eslesme`) |
| `.claude/settings.json` | Harness eklentisi (pazar yolu `_ortak/harness-surum/v1.1.2`) ve 8 Aralık ara önlemi `permissions.ask` (§11, İ2) |
| `.claude/ajan-tetik.json` | oyun-ortak'a özgü dosya deseni → denetçi eşlemesi |
| `ISTEKLER.md` | Oyunlardan gelen istekler (657 satır; açık ve kapalı karışık, temizliği 0.31.3 işi) |
| `CHANGELOG.md` | Her sürümde "Oyunlar ne yapmalı" bölümü |
| `docs/` | PLAN (tarihsel), ENTEGRASYON, YAYIN, ISLETIM, ONIZLEME, PERIYODIK, KABUL_MATRISI, GECIS, HIZ_PLANI, OLCUM_KONTROL, SITE_ARAYUZ, GECIS_SEZGI, ONCEKI_SEKIZ, YAPI ve YAPI-INCELEME-ISTEMI (bu belge ve istemi), `takip/`, `arastirma/`, `bekleyen-gocler/`, `gorev/` |
| `DEVIR.md` | Yalnız yönlendirir. Hub'ın tam devir notu `_ortak/harness/DEVIR-HUB.md` |

---

## 4. İstemci paketleri (`@oyun/ortak/<alt yol>`)

`@supabase/supabase-js` isteğe bağlı eş bağımlılıktır. PostHog SDK'sı kullanılmaz; olaylar düz `fetch` ile gider. Böylece aynı kod web, Capacitor ve Expo'da çalışır. Node en az 22.18; geliştirme ve CI Node 24.

| Alt yol | Görev | `index.ts` satırı |
|---|---|---|
| `kayit` | Cihazda iki anahtarlı kayıt (son kayıt + son sağlam yedek), web/Capacitor/bellek deposu, cihaz kimliği, hesaplar arası cihaz ayrımı (`sahipDenetle`, `hesapDegistir`; O15) | 309 |
| `hesap` | Misafir → Google/Apple/e-posta kodu; takma ad ve ad kuralı (3–20 karakter); bulut kaydı; oyun başına hesap silme; şikâyet; giriş düğmesi marka kuralları (`dugmeler.ts`); Turnstile | 496 |
| `siralama` | Doğrulamalı skor gönderimi (yalnız `dogrula-<oyun>`'a; puanı sunucu hesaplar), çevrimdışı kuyruk, aynı `runId` ile yeniden deneme, günlük ve etkinlik tablosu, haftalık lig, ödül çubuğu, nabız | 457 (+ `zaman.ts` 56) |
| `olcum` | PostHog AB, olay adı çekirdek listede ya da oyunun uzantı listesinde olmalı, kişisel veri ayıklama, çevrimdışı kuyruk, "Kullanım ölçümü" anahtarı (O12) | 325 |
| `odeme` | RevenueCat tek seferlik haklar, süresiz çevrimdışı hak önbelleği, iade, korumalı içerik | 167 |
| `etkinlik` | Güncelleme gerektirmeyen etkinlik takvimi, kozmetik ödül eşitlemesi | 150 |
| `geri-bildirim` | Kapalı test anketi (arayüz çizmez) | 126 |
| `bildirim` | Günlük yerel hatırlatma (sunucusuz; günde en çok 1) | 157 |
| `bayrak` | Sunucu bayraklarının cihazda saklanması; ilk çizim ağı beklemez (O29) | 76 |
| `his` | Oyun hissi yardımcıları (yalnız `transform` ve `opacity` canlandırılır) | 102 |
| `sunucu-node` | Kendi Node sunucusu olan oyun için (yalnız Sticky Ten) JWT doğrulayıcı ve servis istemcisi | 55 |

**Oyunların bağlı olduğu sürümler (8 Aralık, `package.json`):**

| Sürüm | Oyunlar |
|---|---|
| v0.23.3 | ense-nasil-olsun, ezber-bozan, ifade-kati, kapi-ustasi, koz-hesabi, sticky-ten |
| v0.23.4 | mahalle-donusumu |
| v0.23.7 | kayan-yuk, kelime-koprusu, sandik-ustasi (Kulis) |
| v0.24.0 | sahte-masasi |
| v0.25.0 | el-bitir |
| v0.25.1 | halka-kelime, sifre-burosu (Remzle) |
| v0.25.2 | koku-izi (`app/`) |
| v0.26.0 | sezgi (Beat Greedy, `apps/mobile`) |

son-ipucu ve minik-oyun-kutusu (Hop Koala) `package.json`'unda paket yok. Hiçbir oyun 0.27 ya da sonrasına geçmedi. Sunucu ise tektir: her göç canlıda bütün oyunları aynı anda etkiler (§13, Z-11).

---

## 5. Sunucu

### 5.1 Projeler ve ayrım
- `oyun-canli` ve `oyun-test` ayrı projelerdir; anahtarları ve gizli değerleri ayrıdır.
- Testler yerel Supabase yığınında koşar (Docker). `oyun-test` önizleme, işlev e2e ve elle deneme içindir.
- Plan: ücretsiz katman, compute Nano (yük ölçümü §9.3).

### 5.2 Şemalar ve tablolar
- `ortak` şeması: oyuncular, kayıtlar, skorlar, denemeler, lig grupları ve üyeleri, alt lig grupları ve kademeleri, ödüller, haklar, ürünler, ödeme olayları, iade işlemleri, devirler, testçiler, hız sınırları, şikâyetler, silinen adlar ve kimlikler, yasaklı sözler, arkadaşlık, bildirim, kurulum günlüğü, yönetim kaydı, yedek kayıtları, panel notları ve ayarı (göçlerde 36 `create table` adı).
- Oyun şemaları (`create table` sayısı): `sezgi` 13, `sticky` 6, `halka` 5, `koz` 5, `ezber` 2, `remzle` 2; `elbitir`, `ense`, `ifade`, `kapi`, `koku`, `kopru`, `kulis`, `mahalle`, `sahte` 1'er. `public` 11 (hepsi Halka'nın eski `hk_*` tabloları, sonra düşürüldü; net 0). `sezgi`'de 2 tablo düşürüldü (net 11). Sayılar metin sayımıdır.
- İstemci tablolarında RLS açık olmalıdır; test yalnız şu şemaları sınar: `tests/sunucu/yetki.test.ts`, `public`, `sezgi`, `sticky` ve `halka` şemalarında anon ve authenticated yetkilerini `yetki-izin.json` ile karşılaştırır (GUV-4, 0.30.8). `ortak` ve öteki 11 oyun şeması bu testin kapsamı dışında.
- `sezgi`'nin 13 SECURITY DEFINER işlevi boş `search_path` ile tanımlı (GUV-5, göç 8810).
- Günün sınırı İstanbul saatidir (`ortak.bugun()`). Günlük gönderim gece yarısından sonra 10 dakika daha kabul edilir. Cihaz saati hiçbir hakkı ve sonucu etkilemez.
- Oyun ayarı `ortak.oyunlar.ayarlar`'dadır (yayın durumu, sıralama, lig, ödeme, bayraklar). Bayrak verisiyle bir özellik sunucudan kapatılabilir, zorunlu güncelleme istenebilir ya da oyuncuya duyuru gösterilebilir.
- **Önizleme:** yayın tarihi kesinleşmeyen oyunda günlük, lig, etkinlik ve sıralama yalnız `ortak.testciler`'e açıktır. Sunucu öbürlerini reddeder ya da boş tablo döndürür (göç 8280, 8820, 8890).

### 5.3 Göçler
- 186 dosya. Adlandırma `YYYYAAGG00NNNN_ad.sql`; kısa ad olarak son dört hane kullanılır (ör. "göç 8900").
- Son göçler: 8860 ikincilli kip, 8870 kurulum özeti saatlik temizlik, 8880 kapsayıcı hak, 8890 paket açık / önizleme tabloları, 8900 Remzle `ikincil_baslangic`. DEVIR-HUB'a göre 8900 test ve canlıda (canlıya sorgu yapılmadı).
- Kural (ISLETIM §5): önce geriye uyumlu ekleme; eski alan en az bir istemci sürümü korunur; kaldırma sonraki göçte. Göç geri alınmaz, ileri düzeltme göçü yazılır. 100 binden büyük tabloda dizin `concurrently` ile önceden elle kurulur.
- Bekleyen göç taslakları `docs/bekleyen-gocler/` altında.

### 5.4 Sunucu işlevleri
- oyun-ortak'ın işlevleri: `odeme-webhook` (imzalı, olay tekilliği, iade ve devir; sandbox olayı yalnız testçiye; TRANSFER'de veren > 20 ise işlenmiş sayılıp hak taşınmaz), `giris-epostasi` (e-posta kodu; sağlayıcı Brevo, yedek Resend), `dogrula-deneme`.
- Oyunların `dogrula-<oyun>` işlevleri oyun depolarında durur ve `yayinla.mjs --islev` ile yayınlanır. 0.30.6 kaydına göre 14 işlevli oyun var. BG'nin işlevleri `start_attempt`, `submit_attempt`, `race_hint` ve `daily_solution`.
- **oyun-ortak'ın kendi işlevleri 8 Aralık gecesine kadar kapısız yayınlandı** (doğrudan `npx supabase functions deploy`). `scripts/islev-gonder.mjs` (`f0e4e76`) bu açığı kapatmak için yazıldı; DEVIR-HUB §1 ve ISLETIM §5 artık onu gösteriyor. Doğrudan komut ise harness 1.2'ye kadar yalnız "sor" izniyle sınırlı (§13, Z-1).

### 5.5 Zamanlanmış işler (pg_cron)
- Lig kapanışı (Pazartesi 01:00 UTC), Halka turnuva ödülü, Sticky haftalık ödül, saklama ve temizlik işleri, kurulum özeti silme (8840, 8870), BG'nin 6 işi (`sezgi-*`: clean-rate-limits, expire-attempts, purge-attempt-details, refresh-boards, silinen-temizle, update-targets).
- Göçlerden statik sayım 18 iş (2 Aralık'taki 17 + 8840 `ortak-kurulum-ozeti-temizle`; `hk-push%` kaldırıldı). Canlıda doğrulanmadı.
- Sticky haftalık ödülü kaçırılırsa kendiliğinden telafi edilmez; elle çalıştırılır.

---

## 6. Betikler ve kapılar

| Betik | Ne yapar |
|---|---|
| `yayinla.mjs` (426 satır) | Oyun istemci yayını: `git archive` ile temiz kopya → kilit dosyasından kurulum → (`--islev`: işlevler oyun-test'e, işlev e2e) → istemci e2e (oyun-test) → canlı ortamla derleme → paket denetimi (gizli değer ve cevap sızıntısı taraması) → (işlevler canlıya) → Pages → canlı adreste yeni sürüm doğrulaması → yayın günlüğü. `--kuru`, `--geri <commit>`, `--toparlandi <islem>`, `--ayar <yayin.json>` (commit'te `yayin.json` varsa reddedilir: kapı atlatma). Render'lı oyunda (yalnız Sticky) sunucuyu da yayınlar |
| `ajan-kapisi.mjs` (643) | Son yayından bu commit'e değişen dosyalardan gereken ajanları harness `hangi-ajan` ile çıkarır. Oyunun `.harness/onaylar.jsonl`'inde ONAY arar. Engelleyici liste = harness paket listesi ∪ oyunun listesi (oyun daraltamaz). ONAY eskimesi, aynı kodda RED → ONAY engeli, belge istisnası ve paket özeti bağı, `--islev` güvenlik kapısı, `config.toml` ve içe aktarım denetimi, koşullu engelleyici (`kosullu`) |
| `goc-gonder.mjs` (565) | Göçü test ya da canlıya gönderir. Göçleri geçici kopyaya bir kez okur (okuma ile gönderim arasında dosya değişemez). Kapı: her göçte guvenlik-denetcisi, puan/lig/sıralama göçünde puan-hakemi ONAY'ı. Yıkıcı ifade taraması (DROP, TRUNCATE, DELETE, RENAME, WHERE'siz UPDATE, tür değişikliği); canlıda yalnız `--tur yikici-goc` ile geçer. MERGE ve ON CONFLICT DO UPDATE için üzerine yazma uyarısı. Canlıda göçten önce zorunlu yedek. `test --prova <dosya>`: depoya girmemiş göçü teste dener, sonra test geçmişinden düşer. Yarıda kalan göçü yinelemez |
| `islev-gonder.mjs` (8 Aralık, `f0e4e76`; kapı 9 Aralık'tan beri `ajan-kapisi.mjs` `ortakKapi` ile goc-gonder'le ortak) | oyun-ortak'ın kendi işlevlerini gönderir. İçerik = işlev klasörü + `_shared` + bunların depo içinde geçişli içe aktardığı dosyalar (ör. `sunucu/mod.ts`). Depo dışına, `.env`'e, sembolik bağlantıya giden ya da dinamik içe aktarımda durur. guvenlik-denetcisi ONAY'ı engelleyicidir ve içerik özetine ve `config.toml` `[functions.<ad>]` bölümüne bağlıdır. Canlıdan önce aynı özetle test yayını ister. Yayın günlüğüne `tur:"islev"`. `verify_jwt` yalnız gösterilir, engellemez (webhook işlevleri bilerek `false`). Betiğin kendi notu: özet denetimi ile CLI'nin dosyayı okuması arasında kısa bir pencere kalıyor |
| `gizli-uret.mjs` (29; 8 Aralık) | `~/.oyun-ortak/<ad>.env`'e adı verilen anahtarı yalnız yoksa 32 bayt rastgele değerle ekler, değeri basmaz. Dosya adı `gizli-ile` izin listesiyle sınırlı (parola dosyası hariç). İlk kullanım: Remzle içerik tuzu. Test için `GIZLI_URET_KLASOR` ortam değişkeni hedef klasörü değiştirir (izin listesi dışına yazabilir; §14 Güvenlik 2) |
| `icerik-yukle.mjs` (109) | Günlük içerik gibi RPC'yle yüklenen içerik. icerik-denetci ONAY'ı ve harness `icerik-dogrula` |
| `korumali-yukle.mjs` (100) | Ücretli içeriği `korumali` kovasına yükler (`.json`, `.txt`), geri indirip sha256 denetler. Canlı servis anahtarıyla, yalnız hub oturumu |
| `onay-bagi.mjs` (218) | Kurucu onayı tek kullanımlık karar kaydı (`karar_id`), olay kaydı, içerik özeti |
| `islem.mjs` (178) | Oyun ve ortam başına kilit, yarım işlem karar tablosu (`tamam`, `yeniden`, `dur`) |
| `gizli-ile.mjs` (137) | `~/.oyun-ortak` içindeki izinli bir gizli dosyayı yalnız çalıştırılan komutun ortamına yükler, çıktıda değeri maskeler (akış tamponlu; JSON ve base64 biçimleri dahil). İzinli adlar: brevo, resend, panel, render, google, turnstile, inceleme, giris-epostasi, remzle, odeme-webhook, oyun-canli-istemci, oyun-test-istemci, sahte, parola, elevenlabs, servis. `servis` canlı servis anahtarıdır; test projesinin servis anahtarı listede yok |
| `kabuk.mjs` (10) | Windows `cmd.exe` için tek tırnaklayıcı; `"%&|^<>!` ve satır sonu reddedilir |
| `yedek.sh` (143) | Canlı ya da test veritabanı dökümü (roller, şema, veri, cron); son 14 geçerli yedek; `geri-yukle-dene` yalıtılmış kapta geri yükleme denemesi |
| `gunluk.sh` (53) | Windows görevi her gün 11:00: canlı yedek → `disari-yedek.sh` → sağlık denetimi |
| `disari-yedek.sh` (72) | Son canlı yedeği ve mobil imza anahtarlarını rclone crypt ile Drive'a (asyworks0) yükler (son 7); 8 Aralık'tan beri `~/.oyun-ortak/*.env` gizli değerlerini de `gsifreli:gizli`'ye (son 14; parola dosyaları hariç, `c9b533f`). İmza tar'ı yüklenmeden önce geçici klasöre şifresiz yazılır (Z-5) |
| `saglik.ts` (72) | `ortak.isletim_durumu()`'nu okur; zamanlanmış iş hatası, içerik tamponu, kapanmamış lig, veritabanı boyutu eşikleri |
| `urun-eslesme.mjs` (62) | Deneme: aynı ürünün önceki göçte başka hakka eşlenmesini yakalar (karar 6 Ocak 2027) |
| Ötekiler | `haftalik-rapor`, `kalite-sayac`, `ortak-yapi-denetim`, `veri-envanteri`, `mobil-kontrol`, `katalog-karar`, `panel-notlar`, `render`, `hiz-olc`, `siteler`, `kardes`, `yuk-testi.ts`, `yayin-temizligi.ts`, `yy1-halka.ts` (çalışma yapısı yedeği harness bekçisinde: `_ortak/harness/gorevler/yedek/calisma-yedek.sh`) |

Bütün yayın, göç ve yükleme satırları kurucunun bilgisayarındaki `~/.oyun-ortak/yayin-gunlugu.jsonl`'e yazılır. Hub son kontrolü buradan yapar. Bu belge için günlük okunmadı.

---

## 7. Yayın kapısı ve harness bağı

### 7.1 Akış
Oyun oturumu kendi oyununu `yayinla.mjs` ile yayınlar. Kapı, değişen dosyalara göre gereken denetçileri (oyun-qa, kod-gozden-gecirici, guvenlik-denetcisi, puan-hakemi, icerik-denetci, metin-okuyucu …) bulur. Engelleyici olanların ONAY'ı yoksa canlıya hiçbir şey gitmez. Kurucu haksız RED'i `--kurucu-onayi "<neden>" --tur <tür>` ile geçebilir. Türler: `yanlis-red`, `risk-kabul`, `cita-degisikligi`, `kurulum-eksik`, `yikici-goc`. Karar tek kullanımlık kayıttır.

### 7.2 Korunan oyun listesi
`korunan-oyunlar.json`: 19 satır. `zorunlu` olanlar: oyun-ortak, remzle, sezgi (BG). Kalan 16 oyun `gecis-bekliyor`. `zorunlu` oyunda harness kurulumu eksikse ya da bozuksa kapı durur ve kurucu onayıyla geçilmez. `gecis-bekliyor` oyunda harness kurulu değilse kapı kapalıdır, `--islev`'de yalnız uyarı yazılır. Listede olmayan oyun engellenir; bu engel kurucu onayıyla geçilebilir, oyun-ortak'ın kendisi listede olmasa yalnız uyarı alır (`ajan-kapisi.mjs` 230–234).

### 7.3 oyun-ortak'ın kendi değişiklik akışı (haftalık tren, acil düzeltme hariç)
1. Değişiklik ve `npm test`.
2. Ağır iş sırası alınır (`_ortak/harness/gorevler/sira.mjs`), `npm run test:sunucu` temiz veritabanında koşulur.
3. Denetçiler: oyun-qa, kod-gozden-gecirici, guvenlik-denetcisi, puan-hakemi (harness 1.1.2 `hangi-ajan.mjs --istem`). Denetim sürerken çalışma ağacına yazılmaz. **Kodla zorlanan yalnız guvenlik-denetcisi (göç ve işlev) ve puan/lig göçünde puan-hakemi**; oyun-qa ve kod-gozden-gecirici bu yordamda engelleyicidir, betik onları istemez (Z-9).
4. `node scripts/goc-gonder.mjs test`, sonra `canli` (Docker açık; betik önce yedek alır).
5. İşlev yayını: `node scripts/islev-gonder.mjs test <işlev…>`, sonra `canli` (8 Aralık'tan beri; öncesinde doğrudan `functions deploy`, kapısız; §13, Z-1).
6. `git tag -a vX.Y.Z`, push, CHANGELOG, DEVIR-HUB; harness'e ve ilgili oyunlara haber.

### 7.4 Harness bağı
- oyun-ortak harness 1.1.2'yi kullanır. Harness 1.2 etiketi 13 Aralık'ta bekleniyor.
- Kapı harness modüllerini (`hangi-ajan`, `onay-kaydi`, `icerik-dogrula`, `betik.mjs`) yalnız izin listesindeki kökten (`_ortak/harness` ya da `_ortak/harness-surum/<etiket>`) okur. Oyun deposu kapıyı kendi harness kopyasına yönlendiremez.
- 0.31.x × harness 1.1.2/1.2 birleşimleri henüz denenmedi (§13, Z-8).

---

## 8. Testler

- `npm test`: `node --test` ile `src/**/*.test.ts`, `supabase/functions/**/*.test.ts` ve `scripts/*.test.mjs`. Node 24 TypeScript'i doğrudan çalıştırır (en az 22.18).
- `npm run test:sunucu`: `tests/sunucu/*.test.ts`, tek iş parçacığında, yerel Supabase yığınına karşı (Docker; yaklaşık 3,2 GB bellek). Anonim oturum, RLS rolleri ve işlevler gerçek yığında sınanır.
- `.github/workflows/test.yml`: her push'ta Ubuntu'da `typecheck`, `npm test` ve yığını kurup `test:sunucu`. Kardeş depo gerektiren testler CI'da atlanır (`scripts/kardes.mjs`).
- Kabul senaryoları K1–K10 oyun oyun `docs/KABUL_MATRISI.md`'de izlenir.
- **Bilinen kararsızlık:** Sticky `ST-11` sabit hafta (2030-03-04) kullanır; aynı veritabanında ikinci koşuda önceki koşunun kalıntısı yüzünden düşer (TST-ST11, açık).

---

## 9. İşletim

### 9.1 Yedek
- Supabase ücretsiz planında geri yüklenebilir yedek yok (`backups: []`, PITR kapalı; ISLETIM §1).
- Kendi yedeğimiz: günlük 11:00 `yedek.sh canli` (son 14) ve Drive'a şifreli kopya (son 7), canlı göçten önce zorunlu yedek.
- Geri yükleme 2 Aralık'ta yalıtılmış kapta denendi: 102 tablo / 42.456 satır birebir, 8 sn (doğrulanmadı, ISLETIM'den).
- Yedekte olmayanlar: `korumali` kovasındaki dosyaların kendisi (kaynak oyun depolarında), gizli değerlerin parola dosyaları (yedek-parola, supabase-parolalar; Drive kopyasını açan parola yalnız parola yöneticisinde). `.env` gizli değerleri 8 Aralık'tan beri şifreli Drive'da (son 14).
- Hedef: veri kaybı en çok 24 saat, toparlanma en çok 4 saat (ölçülmedi).
- Git dışı çalışma yedeği ve disk temizliği 6 Aralık'tan beri harness bekçisinde.

### 9.2 İzleme
`saglik.ts` günlük görevde koşar. Bilgisayar kapalıysa ne yedek ne izleme olur. Edge 5xx oranı ve Cloudflare 429 sayısı betikte yok.

### 9.3 Kapasite ve maliyet
- Ücretsiz sınırlar (ORTAK_MODUL, 12 Kasım; yeniden denetlenmedi): Supabase 500 MB veritabanı, 500 bin işlev çağrısı/ay, 50 bin aylık aktif kullanıcı, hareketsiz proje bir haftada duraklatılır. PostHog 1 M olay/ay. RevenueCat aylık 2.500 $ izlenen gelire kadar ücretsiz.
- ISLETIM §7 tahmini: günlük 3.000 aktif oyuncuda kenar isteği ve PostHog sınırda; 10.000'de veritabanı, işlev çağrısı, kenar ve PostHog sınırı aşılır.
- **Yük ölçümü (19 Kasım, test projesi, `scripts/yuk-testi.ts`):** Nano'da darboğaz bellek. Boşta bile takas kullanılıyor; yük altında diske bekleme %50–72. 500 oyuncu %0 hatayla geçti; 1.000'de güvenli durdurma (26–64 istek/sn). Güvenli sınır ~500 eşzamanlı oyuncu kabul edildi. Ölçüm Nano'da güvenilir değil; Pro + Micro'da yinelenmesi planlı (§13, Z-4). Bu sonuç yalnız betik yorumunda ve hesap belleğinde yazılı; depo belgelerinde yok.
- E-posta: Brevo günde 300 (doğrulanmadı); dolunca Google ve Apple girişi çalışır.

---

## 10. Son kararlar (tarihli)

| Tarih | Karar | Kaynak |
|---|---|---|
| 8 Ara | oyun-ortak işlevleri yalnız `islev-gonder.mjs` ile; gizli değer üretimi yalnız `gizli-uret.mjs` ile | `f0e4e76`, `49f4973` |
| 8 Ara | İ2-E1/E2 ara önlemi: `.claude/settings.json` `permissions.ask` uzak yayın komutlarını sorar | `412a2d9` |
| 8 Ara | Portföy kararları (masa paketi, çocuk uygulaması, Kara Kare elendi, yeni oyun akışı) | ORTAK_MODUL |
| 8 Ara | Yalnız Opus; Fable yok | ORTAK_MODUL, DEVIR-HUB |
| 7 Ara | Ortak gizlilik metni (GIZ-ORTAK): bütün oyunlar tek metin, oyun içi gösterim için paket modülü | ISTEKLER |
| 7 Ara | Dış inceleme raporu kuralı ve "Genel kontrol" bölümü zorunlu | kök CLAUDE.md |
| 6 Ara | Remzle `zorunlu` korumaya alındı (harness 1.1.2, L3) | `f5203e8` |
| 6 Ara | kod-gozden-gecirici oyun-ortak'ta engelleyici listesine alındı (göç ve işlev betikleri listeyi okumaz, yordamda engelleyici; §7.3, Z-9) | `.harness/engelleyici.json` |
| 6 Ara | Önizlemede bütün tablo görünümleri testçi dışına boş | göç 8890 |
| 6 Ara | Çalışma yedeği ve disk temizliği harness'e devredildi | `a6885ae` |
| 5 Ara | guvenlik-denetcisi değişen dosya dar desene uyarsa genel yayında da engelleyici (TERFI-G) | 0.31.0 |
| 3 Ara | `yayinla --islev` güvenlik kapısı ve işlev ayarı engeli | 0.30.6 |
| 2 Ara | Göç kapısında yıkıcı ifade taraması ve canlı göçten önce zorunlu yedek | 0.30.3 |
| 29 Kas | Sürekli onay (süresiz) | kök CLAUDE.md |

---

## 11. Açık işler

### 11.1 0.31.3 (belgeler 8–9 Aralık, kod en geç 11 Aralık; DEVIR-HUB §3.3)
- **Belgeler:** bu YAPI.md ve istem; `ORTAK_MODUL.md` başlığı (hâlâ "güncelleme: 12 Kasım"); ISTEKLER temizliği (ilk hücre `✓` ya da `açık`, kapananlar "Arşiv"e); devir kuralı YENI_OYUN ve oyun CLAUDE şablonuna.
- **İ2-E1 (engel, 13 Aralık'tan önce):** `scripts/islev-gonder.mjs` yazıldı (`f0e4e76`, testli). Kalanlar: 0.31.3 denetçi turu, ilk gerçek test ve canlı kullanım, harness 1.2 koru kancasında doğrudan `functions deploy|delete` engeli.
- **İ2-E2 (engel, 13 Aralık'tan önce):** canlıya yazan doğrudan uzak komutlar yasaklanacak: `db push`, `migration up`, yazan `db query --remote`, uzak `psql`. Engeli harness 1.2'deki koru kancası koyacak; oyun-ortak tarafında yordam yalnız `goc-gonder` ve `--read-only` sorgu kullanır.
- **İ1-B1 (1.2 öncesi zorunlu):** 0.31.2/0.31.3 × harness 1.1.2/1.2 dört birleşim provası. Eksik `betik.mjs` sessizce başarı sayılmamalı, görünür biçimde durmalı.
- `yayinla.mjs --ayri` (arka planda yayın, `--izle`); bellek kapısı (`bellekGb + 0,5`, `--bellek-gecis "<neden>"`); 6 saat içinde aynı commit için kuru yayın varsa canlı istemci e2e atlanır; `betik.mjs kos` çağrısı yayinla ve goc-gonder kapısına.
- BG istekleri: BG-20 `odeme.unut`, BG-21 `cihazKimligi` anahtar parametresi, BG-22 `odeme.yenile` ayırt edilebilir sonuç, BG-23 `etkinlik.esitle` eşzamanlı çağrıları birleştirme, BG-25 `sezgi.kurdugum_ligler()`, BG-26 gün tablosunda süre ve sıra kapısı, BG-27 sahte `cf-connecting-ip` ölçümü (test projesinde); **BG-31** `sezgi.hedef_sure(p_gun)` günün hedef süresi salt okuma (kurucu 9 Ara: 0.31.3'te; o zamana dek sezgi `kalibre --write` kilitli. 9 Ara canlı okuma: puan_ayar sezgi yalnız sürüm 1, `hedef_ms` 16 oyun × 7 = 112 hücre `targets.ts` ile aynı, `race.hedef_ms` anahtarı yok).
- GUV-L (`sezgi.leagues.owner_id` lig üyelerine açık; yüksek, önceden var olan), KOD-0312, TST-ST11, PAKET-2, ARK-H, LIG-KH (kurucu kararı bekliyor).
- AUTH-DON ve Email OTP süresi panelde (config.toml'da 600; panelde 3600 kalmış olabilir).
- Remzle dogrula e2e: test servis anahtarı `gizli-ile`'de yok; kurucu kartına "oyun-test-servis" önerisi.

### 11.2 0.31.3 dışında (sırasıyla)
- **Y5 istemci hata kaydı** (9–11 Aralık): `ortak.hata_kayitlari` + `src/hata`, kişisel veri yok, 30 gün saklama.
- **Remzle KRİTİK** (son tarih 12 Aralık): bölüm üreticisi istemci paketinde. Hub içerik tuzunu üretir, işlev sırrı yapar, gelecek günleri korumalı yükler.
- **Kurulum dalgası:** Halka + Koku (8–9 Aralık), Son İpucu + Sahte (14–16), Hop Koala + Sticky (16–18), Ense, Ezber, Koz, Kapı, Mahalle, İfade (18–23). Her kurulumda `korunan-oyunlar.json` satırı `zorunlu` olur.
- **Geri yükleme denemesinin gunluk.log'a ilk kaydı** (`yedek.sh geri-yukle-dene`, Docker ~2,75 GB).
- **Harness taşıma** (`_ortak/harness` → `C:\Projeler\`): oyun-ortak'ta yaklaşık 8 dosyada yol değişecek.
- **1.2.x (oyun-ortak'a düşen dış inceleme maddeleri):** ADIL_PUAN yürürlük tablosu (İ6-1), lig sıralamasında RANK ve sayfalama ayrımı ile terfi çizgisi eşitlik fikstürü (İ6-4), Yarış yüzdeliği paydası (İ6-6), 23 git'siz oyun klasörüne (`sb-tur3` dahil) yerel `git init` kararı ve "git yok" uyarısı (İ2-S2), dokunma hedefi birimleri (İ3-9), KONSEPT şablonuna dört soru (İ4-5).
- **ISTEKLER'de açık kalan eski maddeler:** ÖN-2 (sabit istem zorunluluğu açılmaz), TERFI-K (kısmi kip), KAPI-B (ertelendi), F3-UE (6 Ocak 2027), BG-GT (BG yayından önce genel tablolar), BG-LT (gizli Σlt eşitliği), GIZ-ORTAK, BG-19. Kasım tarihli oyun bölümlerinin (KM, KH, EN, HK …) hangilerinin kapandığı tek tek işaretli değil.

### 11.3 Tetikli ve periyodik
- Her Pazar `docs/PERIYODIK.md` (1–10, 8a–8l): yedek günlüğü, Brevo sayımı, ödeme ve kurulum bayrakları, ortak yapı denetimi, kurucu yükü, H5b kanca raporu, portföy raporu tazeliği.
- Ayda bir: kurulu oyunlarda harness genel denetimi.
- Yük testi Pro + Micro'ya geçilince; makine dışı yedek için kendi Google client_id'si (rclone'un ortak kimliği 2026'da kapanıyor).

---

## 12. Belgeler arası bilinen çelişkiler (8 Aralık'ta görüldü)

İnceleyici bunları bilinen olarak alsın ve gözden kaçanları arasın.
1. `ORTAK_MODUL.md` başlığı "güncelleme: 12 Kasım", "Durum (13 Kasım)" bölümü paket v0.3.1'i ve Resend'i yazıyor. Güncel durum: 0.31.2 ve Brevo. "Ücretsiz sınırlar"da Resend günde 100.
2. `ORTAK_MODUL.md` "Ortak Edge Function'lar (lig hesaplama, RevenueCat webhook, hesap silme)" diyor. Depoda lig hesaplama pg_cron işi; ortak işlevler `odeme-webhook`, `giris-epostasi` ve `dogrula-deneme`.
3. `ORTAK_MODUL.md` "kırıcı değişiklik yalnız ana sürümde" diyor. CHANGELOG "0.x'te küçük sürüm kırıcı olabilir" diyor; 0.30.5 ve 0.30.6 yama sürümünde "Kırıcı" maddeler var.
4. `docs/PLAN.md` §1 "Testler: her gönderimde GitHub Actions'ta" diyor; ORTAK_MODUL "GitHub Actions kullanılmaz" diyor. oyun-ortak CLAUDE.md bu deponun `test.yml`'ini istisna sayıyor; ORTAK_MODUL istisnayı yazmıyor.

---

## 13. Geliştirmeye açık zayıf yönler

Bu bölüm güzelleme içermez. Her madde: ne, kanıt, bugünkü durum, neden ertelendiyse nedeni.

**Z-1. oyun-ortak'ın sunucu işlevleri 8 Aralık'a kadar kapısız yayınlandı; kapı yeni ve henüz kanıtlanmadı (İ2-E1).**
- `odeme-webhook` ve `giris-epostasi` doğrudan `npx supabase functions deploy … --remote` ile canlıya gitti; guvenlik-denetcisi ONAY'ına bakan kod yoktu. Oyunların işlevleri `yayinla --islev` kapısından geçerken ödeme webhook'u gibi en hassas işlev geçmiyordu.
- 8 Aralık gecesi `scripts/islev-gonder.mjs` yazıldı (`f0e4e76`). Bugün yayında olan işlev sürümlerinin hangi commit'ten ve hangi denetimle çıktığı kayıtlı değil.
- Kalan açıklar:
  - doğrudan `functions deploy` hâlâ mümkün; 13 Aralık'a kadar yalnız `permissions.ask` soruyor (Z-2);
  - betik 9 Aralık'ta denetçi turundan geçti (OO-1: oyun-qa, kod-gozden-gecirici, guvenlik-denetcisi) ve ilk gerçek test gönderimini yaptı (`dogrula-deneme`, 73dd5cd); canlıda henüz kullanılmadı;
  - 9 Aralık'a kadar kirli çalışma ağacı yalnız günlüğe yazılıyordu; artık canlıya commit edilmemiş içerik gönderilmez (teste gider);
  - `--kurucu-onayi` türleri (`yanlis-red`, `risk-kabul`, `cita-degisikligi`) işlev kapısında da geçerli: ödeme webhook'u guvenlik-denetcisi ONAY'ı olmadan kurucu onayıyla canlıya geçebilir (bilinçli; kayıt olay günlüğüne düşer);
  - `verify_jwt` bilerek engellenmiyor (iki işlev `false` olmak zorunda): bir işlevin yanlışlıkla `false`'a çekilmesini ONAY bağı dışında yakalayan bir şey yok;
  - özet denetimi ile CLI'nin dosyayı okuması arasında `npx` açılışı ve paketleme kadar (saniyeler) pencere var; ağaç başka oturumlarla paylaşılıyor ve `_shared` ortak, yani kaza yoluyla açılabilir (güvenlik 9 Ara). 9 Aralık'tan beri (OO-1) islev-gonder de goc-gonder gibi geçici gönderim kopyasından (`--workdir`) gönderiyor; config.toml kapının denetlediği metinden yazılıyor, canlıda git'te izlenmeyen içerik dosyası durduruyor;
  - "önce test" kanıtı yayın günlüğündeki satır; elle yazılmış bir satır da kabul edilir. ONAY kapısı ayrıca işlediği için yalnız süreç denetimi atlanır (goc-gonder'de de aynı; kabul edilmiş risk).

**Z-2. Doğrudan uzak komutlar goc-gonder'i atlayabiliyor (İ2-E2).**
- `db push --linked`, `migration up --linked`, yazan `db query --remote` ve uzak `psql`, goc-gonder'in ONAY, yıkıcı tarama ve zorunlu yedek adımlarını atlar.
- Ara önlem (8 Aralık, `412a2d9` + `09c6867` + 9 Aralık `f1a810e` ve güvenlik denetimi eki) `permissions.ask` hem `Bash(...)` hem `PowerShell(...)` için sorar: `npx supabase` ve `supabase` biçimleriyle `functions deploy`, `functions delete`, `db push`, `db reset`, `db dump`, `migration up`, `migration repair`, `secrets set|unset`, `projects api-keys` (anahtarı ekrana basar) ve `psql`.
- Kalıpların kapsamadıkları: `npx supabase db query --remote` (yazan sorgu dahil); `gizli-ile.mjs … -- npx supabase …` biçimi (komut `node` ile başladığı için kalıba uymaz); `npx.cmd`, `node node_modules/supabase/…` ve `npx supabase@<sürüm>` çağrıları; `wrangler pages deploy`. Harness 1.2 koru bunların hepsini engelliyor (harness 9 Ara denemesi); kurulana kadar bu yollar açık ve kural yalnız yazılı.

**Z-3. ST-11 ikinci koşuda kararsız (TST-ST11).**
- Sabit hafta (2030-03-04) yüzünden önceki koşunun kalıntısı sonucu bozar. Bugün "temiz veritabanında koş" yordamıyla aşılıyor.
- Risk: kararsız test göz ardı edilmeye alışılır, gerçek bir gerileme aynı biçimde düşerse fark edilmez. 0.31.x'te açık.

**Z-4. Kapasite bilinmiyor; yük ölçümü güvenilmez.**
- Nano planda güvenli sınır ~500 eşzamanlı oyuncu kabul edildi (19 Kasım). Ölçüm koşudan koşuya 26–64 istek/sn oynadı; kök neden bellek ve takas.
- Pro + Micro'ya geçilmeden yeniden ölçülmeyecek. Kurucu 19 Kasım'da "şimdilik bekle" dedi.
- Sonuç depo belgelerinde yazılı değil (yalnız `yuk-testi.ts` yorumu ve hesap belleği).
- Ölçüm yalnız Halka senaryosunu kapsıyor; bütün oyunlar aynı veritabanını paylaşırken toplam yük ölçülmedi.

**Z-5. Supabase ücretsizde yedek yok; yedek tek bilgisayara bağlı.**
- Yedek, kurucunun bilgisayarındaki Windows görevine bağlı. Bilgisayar kapalıysa ne yedek ne izleme olur.
- Drive kopyası son 7, rclone crypt. rclone'un ortak Google client_id'si 2026'da kapanıyor; kendi kimliği henüz açılmadı.
- 8 Aralık'tan beri `~/.oyun-ortak/*.env` gizli değerleri şifreli Drive'da (son 14). Parola dosyaları (yedek-parola, supabase-parolalar) yedekte yok; Drive kopyasını açan parola yalnız parola yöneticisinde. Parola yöneticisi de kaybolursa Brevo, Resend, Google, Turnstile, RevenueCat ve bilet anahtarı yeniden üretilmeli.
- 9 Aralık'tan beri imza ve gizli arşivleri diske şifresiz yazılmıyor (yükleme ve doğrulama `rclone rcat`/`cat | tar` akışı, `set -o pipefail`; gizli arşivin dosya sayısı yerelle tutmazsa eski kopyalar silinmez). `dogrula` iki yönlü: yerelde olup yedekte olmayan dosyayı da yazar.
- `korumali` kovasındaki dosyalar yedekte yok.
- `geri-yukle-dene`'nin gunluk.log'a ilk kaydı henüz yok (açık iş). Toparlanma süresi hedefi (4 saat) bütün zincirle (yeni proje + gizli değerler + işlevler + istemci yayınları) hiç denenmedi.

**Z-6. Test projesinin servis anahtarı `gizli-ile`'de yok.**
- `IZINLI` listesinde yalnız canlı `servis` var. Test projesine servis rolüyle iş (Remzle dogrula e2e, BG-27 ölçümü, yük testi hazırlığı) ya canlı anahtarla karışma riski taşır ya da yapılamaz.
- "oyun-test-servis" önerisi kurucu kararı bekliyor.

**Z-7. Oyunların çoğunda harness kurulu değil.**
- 18 oyunun 16'sı `gecis-bekliyor`. Bu oyunlarda yayın kapısı kapalı: denetçi ONAY'ı aranmaz, `--islev` yayınında güvenlik denetimi yerine yalnız uyarı yazılır (0.30.6).
- 0.30.6'ya göre 14 oyunun sunucu işlevi var; bunların çoğu güvenlik denetimi olmadan canlıya çıkabilir.
- Kurulum dalgası 8–23 Aralık'a planlı.

**Z-8. Sürüm eşleşme provası yapılmadı (İ1-B1).**
- oyun-ortak 0.31.3 (11 Aralık) ile harness 1.2 (13 Aralık) arka arkaya çıkacak. Kapı harness modüllerini (`betik.mjs`, `hangi-ajan`, `onay-kaydi`) çalışma anında okur.
- Dört birleşim (0.31.2/0.31.3 × 1.1.2/1.2) denenmedi. Eksik modülün sessizce "başarı" sayılmaması gerekiyor; bugün bunun garantisi yok.

**Z-9. Kapı karmaşık ve tek kişinin elinde.**
- `ajan-kapisi.mjs` 643, `goc-gonder.mjs` 565, `yayinla.mjs` 426 satır. YAYIN.md'deki istisnalar (belge istisnası, geri dönüş, yarım işlem, eski biçim kayıt, aynı kodda RED, kurucu onayı türleri) üst üste eklenmiş.
- Her yeni inceleme yeni bir dal ekledi; kaldırılan dal az. İstisnaların birbirini etkilediği durumların tam listesi yok.
- KAPI-B ertelendi: belge istisnası, BG'de geçerli bir belge commit'ini reddedebiliyor.
- `goc-gonder.mjs` ve `islev-gonder.mjs` `.harness/engelleyici.json`'un yalnız var olup olmadığına bakar, içeriğini okumaz (`engelleyici: gerekenler`). Listeye alınan kod-gozden-gecirici bu iki kapıda zorlanmaz (9 Aralık okuması; 0.31.3'te karar: kod `engelleyici ∪ gerekenler` mi, belge mi).

**Z-10. Kurucu bilgisayarına ve tek oturuma bağımlılık.**
- Yayın günlüğü, kilitler, gizli değerler, yedekler ve zamanlanmış görev tek makinede.
- Yayın ve göç, kurucunun bilgisayarında açık bir Claude oturumundan yürür. Oturumlar kota yüzünden durabiliyor (7 Aralık kota duruşu).

**Z-11. Tek sunucu, eski istemciler.**
- Oyunlar paketin v0.23.3–v0.26.0 sürümlerinde. Sunucu ise her göçle bütün oyunlar için aynı anda değişiyor.
- Geriye uyumluluk yalnız göç yazarının dikkatine ve sunucu testlerine bağlı. Eski paket sürümlerini yeni sunucuya karşı koşan bir uyumluluk testi yok.
- 0.31.1'de kurulum kimliği değişikliği gibi istemci tarafı değişiklikler oyunlar güncellemedikçe etkisiz kalıyor.

**Z-12. ISTEKLER dağınık.**
- 656 satır. Açık ve kapalı maddeler aynı tablolarda; Kasım bölümlerinde durum sütunu yok. Hangi isteğin açık olduğu ancak satır satır okunarak bulunur.
- Temizlik 0.31.3 belge işinde.

**Z-13. Ölçülmemiş varsayımlar.**
- ISLETIM §7 maliyet tablosu (oyuncu başına günlük 1 oyun, ~1,5 KB/oyuncu-gün, oturum başına ~10 olay) gerçek oyuncu verisiyle doğrulanmadı; ölçümler oyuncu yokken alındı.
- GoTrue yenileme jetonu temizliği büyük ölçekte izlenmedi.
- Ücretsiz katman sınırları 12 Kasım'dan beri yeniden denetlenmedi.
- Brevo günlük 300 sınırının dolma hızı bilinmiyor; Pazar sayımı var.

**Z-14. Açık güvenlik maddesi: GUV-L.**
- `sezgi.leagues.owner_id` lig üyelerine açık (yüksek, önceden var olan). BG ile birlikte düzeltilecek (BG-25 RPC + sonra yetki daraltma göçü).

**Z-15. Belge tazeliği.**
- §12'deki çelişkiler. DEVIR-HUB ile ORTAK_MODUL arasında hizmet bilgisi ayrışmış. 12 Aralık belge turunda (OR-09) DEVIR-HUB saat çelişkisi ve MERGE uyarısı farkı da bekliyor.

**Ertelenenler ve nedenleri:**

| İş | Neden |
|---|---|
| KAPI-B | ONAY head'inden ikinci kurulum ve derleme ister; BG'de yayın süresini uzatır |
| Yük testi yeniden | Plan yükseltmesi kurucu kararı (para) |
| TERFI-K kısmi kip | Harness'in ölçüm ve etiket işi önce |
| ÖN-2 sabit istem zorunluluğu | CLI açılış yolu döküm yazmıyor; zorunlu olursa bütün ONAY'lar düşer |
| F3-UE urun-eslesme engele çevirme | 30 günlük deneme verisi; karar 6 Ocak 2027 |
| LIG-KH | Kurucu kararı (ADIL_PUAN §3.2 önerisi) |

---

## 14. Genel kontrol

Zayıf yönlerin dışında inceleyiciden istenenler aşağıdadır. **Sorular örnektir, sınır değildir.** İnceleyici paketin tamamını baştan sona kendi gözüyle kontrol eder: `src/`, `sunucu/`, `sablon/`, `supabase/` (göçler, işlevler, `config.toml`), `scripts/`, `tests/`, `site/_headers`, `korunan-oyunlar.json`, `.harness/`, `.claude/`, belgeler. Sorulmadan bulduklarını raporunda ayrı bir **"Sorulmadan bulunanlar"** bölümünde yazar.

**Yapı**
1. Kapı betiklerinin (yayın, göç, işlev, içerik) oyun-ortak'ta durması doğru mu, yoksa harness'e mi aittir? Bugünkü ayrım iki depo arasında hangi çift bakımı ya da sürüm bağımlılığını doğuruyor?
2. Tek `oyun-canli` projesinde 15 oyun şemasının birlikte durması, bir oyunun hatasının (yük, kilit, kota) ötekilere taşmasına karşı yeterince yalıtılmış mı?

**Kurallar**
1. "Göçler yalnız bu depoda", "gizli değer depoya girmez" ve "ücretli API yok" kuralları kodla mı zorlanıyor, yoksa yalnız yazılı mı? Hangisi bugün atlatılabilir?
2. Kesin kararlar ile 8 Aralık portföy kararları (çocuk uygulamasında ölçüm ve giriş yok) arasında paketin karşılayamadığı bir kural var mı?

**Yayın kapısı**
1. `ajan-kapisi.mjs`'deki istisnalardan (belge istisnası, `--geri`, yarım işlem, eski biçim kayıt, kurucu onayı türleri) biri ya da birkaçının birleşimi, engelleyici bir ajanın RED'ini kurucu onayı olmadan atlatmaya izin veriyor mu?
2. `gecis-bekliyor` oyunlarda kapı kapalıyken hangi canlı yan etkiler (işlev, Pages, Render, içerik) denetimsiz geçiyor?

**Veritabanı ve göçler**
1. Yıkıcı ifade taraması (`goc-gonder.mjs`) hangi SQL biçimlerini kaçırıyor (ör. `DO` içinde dinamik SQL, `ALTER POLICY`, `REVOKE`, işlev gövdesinden çağrılan silme)?
2. 186 göçte geriye uyumluluk kuralı (eski alan en az bir istemci sürümü korunur) tutulmuş mu? v0.23.3'teki bir oyunun bugün kırılan bir çağrısı var mı?

**Güvenlik**
1. `odeme-webhook` imza doğrulaması, olay tekilliği, sandbox ve TRANSFER kuralları hak hırsızlığına ya da çift hakka açık mı?
2. `gizli-ile.mjs`'in maskelemesi ve `paketGizliTara` hangi biçimleri kaçırıyor? `gizli-uret.mjs` gizli dosyaya yazarken yol ya da ad üzerinden izin listesi dışına çıkabilir mi? `sunucu/mod.ts`'nin oyunlara `raw.githubusercontent.com` adresinden etiketle alınması tedarik zinciri riski doğuruyor mu (etiket taşınabilir)?

**Maliyet**
1. ISLETIM §7 tahminine göre ilk hangi ücretsiz sınır dolar ve dolduğunda oyuncu ne görür? "Sessizce durur" varsayımı her hizmet için doğru mu?
2. Supabase Pro'ya geçişte harcama sınırı ve compute seçimi için belgede eksik adım var mı?

**Ölçüm**
1. `olcum` paketi O12'ye (Kullanım ölçümü kapalıyken hiç olay yok) her yolda uyuyor mu; geri bildirim gerçekten adsız mı?
2. PostHog ücretsiz kotası dolunca ölçüm sessizce duruyor mu, yoksa istemcide hata ya da yeniden deneme birikimi oluyor mu?

**Karmaşıklık**
1. Hangi betik, bayrak ya da istisna kaldırılabilir ya da birleştirilebilir, güvenlik kaybı olmadan?
2. CHANGELOG'daki "Oyunlar ne yapmalı" talimatlarının kaçı gerçekten oyunlara ulaştı? Sürüm başına iş yükü oyunlar için taşınabilir mi?

**Belge–kod tutarlılığı**
1. YAYIN.md, ISLETIM.md ve ENTEGRASYON.md'deki iddialar koddaki davranışla aynı mı? §12'deki çelişkiler dışında ayrışan nerede var?
2. Bu belgedeki sayılar (§1 tablosu, §4 sürüm tablosu, §5 şema sayıları) depodan yeniden sayıldığında tutuyor mu?

---

## 15. Doğrulanmamış ya da başka belgeden alınmış sayılar

| Sayı | Kaynak | Neden doğrulanmadı |
|---|---|---|
| ~500 güvenli eşzamanlı oyuncu, 26–64 istek/sn | 19 Kasım ölçümü; `yuk-testi.ts` yorumu ve hesap belleği | Yeniden ölçülmedi; depo belgesinde yok |
| 18 zamanlanmış iş (BG 6) | göçlerden statik sayım (9 Aralık) | Canlıya sorgu yapılmadı |
| 102 tablo / 42.456 satır, 8 sn geri yükleme | ISLETIM §1 (2 Aralık) | Yeniden denenmedi |
| Göç 8900'ün canlıda olması | DEVIR-HUB §2 | Canlıya sorgu yapılmadı |
| 14 işlevli oyun | CHANGELOG 0.30.6 (3 Aralık) | Oyun depoları sayılmadı |
| Brevo günde 300 | DEVIR-HUB §1 | Hizmet panelinden bakılmadı |
| Ücretsiz katman sınırları | ORTAK_MODUL (12 Kasım) | Hizmet sayfalarından yeniden bakılmadı |
| Render aylık ~7 $ | ORTAK_MODUL | Fatura görülmedi |
| 23 git'siz oyun klasörü | 9 Aralık sayımı (`sb-tur3` dahil) | Klasörler değişebilir |
| Bellek tüketimleri (test:sunucu ≈ 3,2 GB vb.) | DEVIR-HUB §1 | Ölçülmedi |
| `create table` sayıları | göç dosyalarından metin sayımı | Kaldırılan tablolar düşülmedi |
| Test çağrısı sayıları (230, 213) | satır başı `test(`/`it(` sayımı | Koşu sonucu değil; atlanan testler dahil |
| Commit, betik ve test sayıları | 9 Aralık (HEAD `255566b`) | Depo paylaşılıyor; başka oturumlar yazdıkça değişir; paket üretilirken yeniden sayılır |
| Yayın günlüğü içeriği | `~/.oyun-ortak/yayin-gunlugu.jsonl` | Bu belge için okunmadı (gizli klasör) |
