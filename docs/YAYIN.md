# Oyun yayını (oyun oturumları kendisi yapar)

Her oyun oturumu kendi oyununu `scripts/yayinla.mjs` ile yayınlar. Canlıya giden her adım için kurucunun onayı o oturumda alınır. oyun-ortak oturumu her yayını sonradan denetler ("Son kontrol" bölümü).

## Komut

```
node C:/Projeler/oyunlar/_ortak/oyun-ortak/scripts/yayinla.mjs . <commit> [--islev] [--kuru] [--kurucu-onayi "<neden>" --tur <tür>]
```

Oyun klasöründen çalıştırılır. Oyun klasörünün `node_modules`'u kullanılmaz (gerekmez): bağımlılıklar arşivlenen commit'in kilit dosyasından temiz kopyanın içine kurulur (Bulgu 6, 23 Kasım):

| Commit kökünde | Kurulum |
|---|---|
| `package-lock.json` | `npm ci --no-audit --no-fund` |
| `pnpm-lock.yaml` (+ `pnpm-workspace.yaml`) | `corepack pnpm install --frozen-lockfile`; `package.json` `packageManager` alanı kilitli bir sürüm olmalı (ör. `pnpm@12.3.4`) |
| hiçbiri, birden çoğu ya da başka (yarn, bun) | betik kurulumdan önce durur; hiçbir şey yüklenmez |

Kurulum kuru koşuda da yapılır (derleme için gerekir). Başarılı yayından sonra çalışma klasörü yalnız `%TEMP%\oyun-yayin\<oyun>-…` ise silinir.

| Bayrak | Ne yapar |
|---|---|
| (yok) | e2e (oyun-test) → canlı ortamla derleme → paket denetimi → Pages → canlı adreste yeni sürüm doğrulaması |
| `--islev` | Sıra: `islevler` oyun-test'e → `islevE2e` (oyun-test) → istemci e2e → derleme → paket denetimi → `islevler` oyun-canli'ya → Pages → canlı doğrulama. Canlıya hiçbir işlev denetimler bitmeden gitmez |
| `--kuru` | Derler ve denetler, hiçbir şey yüklemez: ne oyun-test'e ne canlıya işlev, ne Pages. `--kuru --islev` yalnız `islevler`in dolu olduğunu denetler; `islevE2e` dağıtılmış test sürümüne dayandığı için atlanır (ekranda yazar). Kurucuya sormadan önce bununla dene |

Betik `git archive <commit>` ile temiz kopyadan derler. Yerel `dist`, `.env.local` ve commit'lenmemiş değişiklik pakete girmez (ÖG-49). Bir adım düşerse betik durur. Durduğu yerden sonrası yapılmaz, günlüğe "durdu" yazılır.

Yayın kanıtı (günlük satırında): `commit` (kısa, eski alan) ve `commitTam` (tam oyun commit'i); `paket.sha256` denetlenen paketin
belirlenimci özeti (dosyaların göreli yol sırasıyla `yol\0sha256(içerik)\n` satırlarının SHA-256'sı; klasör adı ve zamandan
bağımsız). `canliKanit`: canlı doğrulamanın neye baktığı. Yerel index.html'deki yerel `.js` betikleri (Vite `/assets/`, Next
`/_next/static/`, Ezber `ana-<özet>.js`, sorgulu `app.js?v=`) canlı sayfada aranır; harici betikler kanıt sayılmaz. Hiç yerel
betik yoksa canlı HTML yerel index.html ile aynı olmalı; boş liste başarı sayılmaz.

Günlük satırı yarım kalan işlemi gösterir: `islevYuklenen: { test: [...], canli: [...] }` o ana kadar başarıyla yüklenen işlevler, `pagesYayin` Pages dağıtım kimliği. Canlı doğrulama geçmezse satır `yayinda-dogrulanamadi` olur ve betik **çıkış 1** ile biter; başarı yalnız `yayinda` + çıkış 0. Geri alma kendiliğinden yapılmaz; oyun-ortak oturumu günlüğe bakıp karar verir.

### Tek etkin yayın ve kaldığı yer (v0.29.0)

- **Kilit:** oyun+ortam başına `~/.oyun-ortak/kilit/<oyun>-<ortam>.lock` (`{pid, zaman}`; oyun kimliği `korunan-oyunlar.json`'dan, yoksa klasör adı). `yayinla` `canli` kilidini (`--islev`'de `test`'i de), `goc-gonder` / `icerik-yukle` / `korumali-yukle` hedef ortamın kilidini alır. Aynı kilitte canlı başka işlem varsa betik günlüğe yazmadan durur; pid'i ölü ya da 2 saatten eski (ya da bozuk) kilit uyarıyla alınır. `--kuru` kilit almaz. Kilit çıkışta bırakılır; Ctrl+C sonrası kalan kilit ölü pid olarak sonraki çalıştırmada alınır.
- **Günlük alanları:** `islem` (rastgele kimlik), `adimlar` (tamamlanan adımlar: `kapi, kurulum, islev-test, islev-e2e, e2e, derleme, denetim, islev-canli, pages, dogrulama`), `onceki` ve `hedef` (`{commit, paket}`; hedefte `kanit`: canlı doğrulamanın baktığı betikler ya da HTML özeti), `canli_dogrulama` (`{tur, sayi, dogru, deneme}`). Eski `canliKanit`/`canliDogru` alanları sürer.
- **Ara satır:** her canlı adımdan (`islev-canli`, `pages`) önce `tur:"yayin-ilerleme"` satırı (`islem`, `adimlar`, `basliyor`, `hedef`). Yayın sayımları `tur`'lu satırları saymaz.
- **Yarım işlem:** bir canlı adıma girmiş ama `yayinda` bitmemiş son işlem (süreç öldü, Pages düştü, doğrulanamadı) varsa sonraki yayın başta uyarır ve gerçek durumu sorar: canlı sayfa yarım işlemin hedef kanıtını taşıyor mu (`pages: hedef|hedef-degil|okunamadi`), `supabase functions list` ile işlevlerin sürümü ve yarım işlemden sonra güncellenip güncellenmediği. Sonuç günlüğe `yarim_onceki`. Yayın durmaz (Pages ve işlev yüklemesi yinelenebilir); sonraki başarılı yayın yarım işlemi kapatır.

## Ajan kapısı ve kurucu onayı (harness kurulu oyunlarda)

Kapı `scripts/ajan-kapisi.mjs`: son yayından bu commit'e değişen dosyalara göre gereken ajanlar; `.harness/engelleyici.json`'daki ajanın ONAY'ı yoksa yayın durur. Kurucu geçirirse:

```
node .../yayinla.mjs . <commit> --kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik
```

| `--tur` | Ne zaman |
|---|---|
| `yanlis-red` | Ajan haksız RED verdi (engelleyiciye geçiş kalibrasyonuna yalnız bu girer) |
| `risk-kabul` | Bulgu doğru, kurucu riski kabul etti |
| `cita-degisikligi` | Kural ya da çıta değişti, ajan eskisine göre bakıyor |
| `kurulum-eksik` | Harness kurulumu ya da kaydı eksik (ör. `engelleyici.json` bozuk) |

Tür yoksa betik durur ve seçenekleri yazar. Aynı bayraklar `goc-gonder.mjs`, `korumali-yukle.mjs` ve `icerik-yukle.mjs`'de geçerlidir. Kapı geçilince olay `<oyun>/.harness/olaylar.jsonl`'e eklenir (`{zaman, tur, ajan, commit, gerekce, oyun, kanal}`; yalnız betikler yazar, koru.mjs kabuktan yazmayı engeller). `.harness` yoksa olay yayın günlüğüne `sonuc:"olay"` satırı olarak gider, klasör yaratılmaz. Yayın/göç/içerik satırında `kurucuOnayi` (gerekçe) ve `kurucuOnayiTur` alanları da bulunur. `--kuru` olay yazmaz.

**Kurucu onayı tek işlem ve tek oyunla sınırlı (v0.29.0):** aynı gerekçe metni daha önce başka bir oyun ya da başka bir commit için kullanıldıysa (yayın günlüğü `kurucuOnayi`/`gerekce`, oyunun `olaylar.jsonl`'i) betik durur; her işlem yeni kurucu onayı ister. Aynı oyun + aynı commit (durup yeniden deneme, göçte test → canlı) serbest. `yayinla` olayı paket özeti hesaplanınca, ilk canlı yan etkiden önce yazar; olayda `paket` ve `islem` de bulunur.

### Korunan oyun listesi (`korunan-oyunlar.json`, v0.29.0)

oyun-ortak kökünde (betiklerin yanında okunan makine verisi; `docs/` belgeler için). Satır: `{ oyun, klasor (C:/Projeler/oyunlar'a göre), koruma: "zorunlu"|"gecis-bekliyor", harness: { en_az, ust_haric } }`. 1 Aralık'ta hepsi `gecis-bekliyor` (henüz hiçbir oyuna 1.0 kurulmadı); oyuna 1.0 kurulunca satırı `zorunlu` yap.

- `zorunlu`: `.harness/engelleyici.json` yok/bozuk, `.claude/ajan-tetik.json` yok/bozuk, `.claude/settings.json`'da `oyun-harness@asyworks-harness` etkin değil ya da harness sürümü aralıkta değilse `yayinla`, `goc-gonder`, `icerik-yukle`, `korumali-yukle` ilk canlı yan etkiden önce durur. **Kurucu onayıyla geçilmez** (kurulumu onar). Ajan RED'i yine `--kurucu-onayi` ile geçilir.
- `gecis-bekliyor`: bugünkü davranış (harness kurulu değilse kapı kapalı; kuruluyken bozuk `engelleyici.json` `--tur kurulum-eksik` ile geçilir).
- Eşleme (v0.29.2): kimlik ve klasör birlikte tutmalı. Kimlik yayınlanan commit'teki `yayin.json`'un `oyun` alanı (`git show <commit>:yayin.json`; commit verilmezse HEAD; çalışma ağacı okunmaz). Klasör iki tarafta da gerçek yola (8.3 kısa ad ve bağlantı çözülerek) çevrilip karşılaştırılır.
- Kimlik listede yoksa, kimliğin girdisi bu klasöre çözülmüyorsa ya da kimlik ile klasör farklı girdileri gösteriyorsa **engel** (kurucu onayıyla geçilebilir) ve iki girdiden daha sıkı koruma uygulanır (`zorunlu` > `gecis-bekliyor`). Kimlik yoksa (oyun-ortak, commit'lenmemiş `yayin.json`) klasör eşleşmesi geçerli; ikisi de yoksa uyarıyla `gecis-bekliyor`. Liste okunamaz ya da bozuksa engel; bilinmeyen `koruma` değeri `zorunlu` sayılır.
- Harness kökü (sürüm ve ajan tanımları için) yalnız izin listesinden: `C:/Projeler/oyunlar/_ortak/harness` ya da `_ortak/harness-surum/<etiket>` (gerçek yol). Oyunun `.claude/settings.json` pazar yolu ya da `~/.claude/plugins/known_marketplaces.json` kaydı izin listesinde değilse yok sayılır, uyarı verilir (oyun deposu kapıyı kendi harness kopyasına yönlendiremez). `zorunlu` oyunda izin dışı yol ve bu iki kaynaktan çözülemeyen kök `kesin`dir; sürüm ana depoya geri düşerek okunmaz.

### ONAY eskimesi (v0.29.0)

`onaylar.jsonl` kaydı kapıda şu durumlarda sayılmaz ya da engel olur:
- kaydın `oyun` alanı varsa yayınlanan oyunun klasör adı olmalı;
- `tanim_sha` varsa harness'teki tanım dosyasının (`cekirdek/agents`, `paketler/oyun/agents`, eski `sablon/agents`; ada göre ilk bulunan) sha256'sının ilk 12 hanesi olmalı, değilse "ONAY eskimiş: ajan tanımı değişti"; tanım bulunamazsa engelleyici ajanda engel, öbüründe uyarı;
- kip `is` olmalı; bozuk/yarım satır (nesne değil, ajan/head/zaman/karar eksik ya da okunmaz) karar üretmez;
- aynı ajan için birden çok kayıt varsa, head'i başka bir kaydın head'inin atası olan (eski ağaç) kayıt elenir, kalanlardan en geç zamanlı seçilir: geç biten eski tarama yeni hükmü ezmez;
- `harness`/`oyun`/`tanim_sha` alanları olmayan eski kayıt geçerli, "eski biçim" uyarısıyla.

Ortak kural dosyalarının (`_ortak/OYUN_DENETIMI.md`, `ADIL_PUAN.md`, `ARAYUZ_KURALLARI.md`) değişmesi henüz ONAY'ı eskitmez (oyun deposunda değiller; öneri: kayda kural dosyalarının özetini ekleyip kapıda karşılaştırmak).

Onay–paket bağı: `paket.sha256` denetimden hemen sonra hesaplanır ve Pages'e göndermeden hemen önce yeniden hesaplanır; farklıysa betik durur. Derleme kapıdan sonra bir kez yapılır.

## Kapı dışı yüklemeler (göç, korumalı içerik, günlük içerik)

Her biri yayın günlüğüne kendi satırını yazar (`tur` alanıyla; yayın satırlarında `tur` yoktur):

| Betik | Satır | Kapı |
|---|---|---|
| `scripts/goc-gonder.mjs test\|canli` | `tur:"goc"`, `dosyalar`, `paket` (göç dosyalarının özeti), `commitTam`, `kirli` (commit'lenmemiş göç), `sonuc: gonderildi\|hata` | guvenlik-denetcisi (+ puan-hakemi) |
| `scripts/korumali-yukle.mjs <kaynak> <oyun/hak[/alt]> --oyun <oyun-klasoru> [--commit <c>]` | `tur:"icerik"`, `kanal:"korumali-yukle"`, `paket`, `commitTam` (yoksa oyunun HEAD'i), `sonuc: yuklendi\|hata` | icerik-denetci |
| `scripts/icerik-yukle.mjs <oyun-klasoru> <commit> --rpc <ad> --dosya <json> --ref test\|canli [--parca <n>]` | `tur:"icerik"`, `kanal:"icerik-yukle"`, `hedef:"rpc/<ad>"`, `paket`, `sonuc: yuklendi\|hata` | icerik-denetci |

İçerik bağı: yüklenen dosya ya da kaynak klasör oyun deposunun içinde olmalı, `<commit>` HEAD olmalı ve izlenen dosyalarda ağaç temiz olmalı (değilse durur). İzlenen dosya commit'ten (`git show`) okunur; izlenmeyen üretilmiş çıktı (ör. Koku `paket/sunucu/*.json`) çalışma ağacından okunur ve satıra `uretilmis:true` yazılır.

Göç değişmezliği: `goc-gonder` satırına göç başına `dosyaOzet` yazar; gönderilmiş bir göçün içeriği sonradan değişirse durur (düzeltme yeni göçle).

Test kapsamı kaybı: harness kurulu oyunda `yayinla` son yayından bu yana silinen test dosyalarını ve eklenen `.skip(`/`.only(`/`test.fixme` satırlarını uyarı olarak basar ve günlüğe `kapsam_kaybi: { silinen, atlanan }` yazar; yayını durdurmaz.

İçerik kapısı: harness kuruluysa icerik-denetci'nin `iş` kipindeki ONAY'ı yüklenen commit'in atasında olmalı ve o ONAY'dan sonra ajanın alanında değişiklik olmamalı. icerik-denetci `engelleyici.json`'da değilse eksik ONAY yalnız uyarıdır (uzman ajanlar ölçümü geçtikçe engelleyiciye alınır). `--kuru`: kapı ve özet, yükleme ve günlük yok.

`icerik-yukle.mjs` oyunun kendi günlük yükleyicisinin (ör. Koku `tools/gunluk-yukle.ts --yukle`) yerine geçer: oyun önce gövde dosyasını üretir (Koku: `node tools/gunluk-yukle.ts <Pazartesi>` → `paket/sunucu/gunluk-yukle.json`), sonra

```
node C:/Projeler/oyunlar/_ortak/oyun-ortak/scripts/icerik-yukle.mjs . <commit> --rpc koku_gunluk_yukle --dosya paket/sunucu/gunluk-yukle.json --ref test --parca 30
```

`--parca <n>`: gövdedeki tek dizi alanı n'lik parçalara bölünür (PostgREST zaman aşımı), öbür alanlar her parçada aynen gider. Servis anahtarı `supabase projects api-keys` ile belleğe alınır, yazdırılmaz.

## yayin.json (oyun deposunun kökünde, commit'li)

```json
{
  "oyun": "koz",
  "pages": "koz-hesabi",
  "derle": "npx vite build --config app/vite.config.ts --outDir \"{CIKTI}\" --emptyOutDir",
  "ortam": { "VITE_SUPABASE_URL": "{CANLI_URL}", "VITE_SUPABASE_ANON_KEY": "{CANLI_ANON}",
             "VITE_POSTHOG_KEY": "{POSTHOG_KEY}", "VITE_TURNSTILE_SITE_KEY": "{TURNSTILE_SITE_KEY}" },
  "e2e": "npm run -s e2e:istemci",
  "e2eOrtam": { "E2E_SUPABASE_URL": "{TEST_URL}", "E2E_ANON_KEY": "{TEST_ANON}",
                "E2E_SERVICE_KEY": "{TEST_SERVIS}", "E2E_TURNSTILE_SITE_KEY": "{TURNSTILE_SITE_KEY}" },
  "islevler": ["dogrula-koz"],
  "islevE2e": "npm run -s e2e:sunucu",
  "yasakDosya": ["^icerik/.*gunluk"],
  "yasakMetin": [],
  "gerekliMetin": ["phc_"]
}
```

- `derle`: komut temiz kopyada çalışır. Ya `{CIKTI}` klasörüne yazar ya da `"cikti": "dist"` ile çıktı klasörünü bildirir.
- `ortamSil`: derlemede tanımsız olması gereken değişkenler (Ezber'de `EZBER_TEST_KIPI` gibi).
- `adres`: alan adı `https://<pages>.asyworks.com` değilse.
- `supabaseSunucuda: true`: istemci Supabase adresini kendi sunucusundan alıyorsa (Sticky Ten); "canlı adres pakette" denetimi atlanır, test adresi yasağı sürer.
- **ortak-sunucu adresi** (`supabase/functions/*/deno.json`): raw.githubusercontent adresi sürüm etiketinin **commit kimliğiyle** sabitlenir (`git rev-parse v0.x.y^{commit}`), etiketle değil: etiket taşınırsa sonraki --islev incelenmemiş kodu alır (Koz 23 Kasım). Denetimin sunucu_surum sütunu ikisini de kabul eder; etiketli oyunlar sonraki --islev yayınında commit'e geçer.
- `sunucusuz: true`: oyunun arka ucu yok (Hop Koala); "canlı adres pakette" denetimi atlanır.
- `baglantilar` (eski): artık kullanılmaz, varsa yok sayılır ve ekrana yazılır; çalışma alanı paketlerinin `node_modules`'u kurulumla gelir.
- Derleyici önbelleği için her yayın kendi geçici klasörünü (TEMP) kullanır.
- `dizinlenebilir: true`: yalnız yayın gününden sonra (noindex denetimini kapatır).
- Yer tutucular: `{CANLI_URL} {CANLI_ANON} {POSTHOG_KEY} {TURNSTILE_SITE_KEY} {TEST_URL} {TEST_ANON} {TEST_SERVIS} {CIKTI} {KAYNAK}`. Anahtarları betik kendisi alır, ekrana yazmaz. Oyun deposuna hiçbir anahtar girmez.

`yasakDosya` ve `yasakMetin` oyunun kendi sızıntı kurallarıdır. Örnekler: cevaplı gün dosyaları (`^icerik/gun-`), günlük kimlikleri (`"gn-[0-9]{3}`), ücretli içerik imleri. Yeni bir sızıntı yolu bulunursa buraya eklenir.

## Ortak denetim (her oyunda)

- `.map` dosyası yok
- `functions/` klasörü yok
- canlı Supabase adresi var, test adresi yok
- servis anahtarı yok
- `_headers` içinde noindex var
- yayın sonrası canlı adres yeni `index.html` betiklerini sunuyor

## Oyun oturumunda kalanlar ve oyun-ortak'ta kalanlar

| Oyun oturumu (yayinla.mjs ile) | oyun-ortak oturumu |
|---|---|
| İstemci yayını (Pages) | Göçler (tek yazar; numara çakışmasın) |
| Kendi `dogrula-<oyun>` işlevi (`--islev`) | Ortak paket ve sürümü |
| | DNS, Google kaynakları, Vercel taşıma ve kapatma |
| | İçerik yükleme betikleri (servis anahtarıyla canlı veriye yazanlar) |
| | Periyodik işler, panel |

## Yayından sonra

Oyun oturumu oyun-ortak oturumuna tek satır yazar: commit, ne değişti, `--islev` kullanıldı mı.

## Son kontrol (oyun-ortak oturumu)

Her yayın `~/.oyun-ortak/yayin-gunlugu.jsonl` dosyasına bir satır yazar: oyun, commit, Pages yayını, paket boyu, sonuç. oyun-ortak oturumu her yeni satır için şunlara bakar:

1. Önceki yayından bu yana commit farkı. Puan, süre, cevap ve misafir yolları; `yayin.json` değişikliği; yasak listesinden çıkarılan desen.
2. Canlı adres açılıyor, konsolda yeni hata yok.
3. Sorun varsa önceki Pages yayınına geri dönülür, oyun oturumuna yazılır.
