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
| `--islev` | Sıra: `islevler` oyun-test'e → `islevE2e` (oyun-test) → istemci e2e → derleme → paket denetimi → `islevler` oyun-canli'ya → Pages → canlı doğrulama. Canlıya hiçbir işlev denetimler bitmeden gitmez. **Güvenlik kapısı (3 Aralık; `--kuru --islev` dahil):** harness kurulu oyunda `guvenlik-denetcisi` gereken ve engelleyici (koruma politikası ne olursa olsun); ONAY son yayından sonra alınmış ve ONAY ağacından yayınlanan commit'e izlenen hiçbir dosya (yalnız kod olmayan uzantılı .md/.txt/.jsonl/.log/.csv/.png/.jpg/.jpeg/.webp/.gif defter ve belge hariç; guvenlik-denetcisi öbür ajan raporları commit'lendikten sonra en son çağrılır) değişmemiş olmalı: ONAY bütün depoya bağlı. Harness kurulu olmayan oyunda güvenlik ONAY'ı aranmaz, uyarı yazılır ("harness kurulu değil, işlev yayını denetimsiz"; kurulum dalgasında kapanır). **İşlev ayarı engeli (her oyunda; yalnız `--kurucu-onayi "<neden>" --tur risk-kabul`):** `supabase/config.toml` TOML ayrıştırıcıyla (smol-toml; yalnız `--islev`te yüklenir, oyun-ortak kopyasında `npm ci`) okunur, ağacın tamamı ve anahtarlar harf duyarsız: `verify_jwt` tam `true` değil; `entrypoint`/`import_map`/`static_files` dize değil, mutlak/UNC/sürücü/URL ya da `supabase/functions` dışında; harf farkıyla yinelenen anahtar; ayrıştırma hatası. İşlev kodunda `file:`, mutlak, sürücü harfli ya da depo dışına çıkan içe aktarım ve dize sabiti olmayan dinamik `import(` (depo içi göreli hedefler geçişli okunup aynı denetime girer, okunamayan hedef engel); `deno.json(c)`/`import_map*.json` ve `import_map`/`importMap` ile adı verilen her dosyada `imports`/`scopes`/`importMap` değerlerinde aynı biçimler; `imports`/`scopes` içinde `./` ya da `../` ile başlayan değer de engel (elle incele). Günlükte `ajanKapisi.islev` (`taban` son işlev yayını, `dosyalar`, `ayar`) |
| `--geri <commit>` | Önceki pakete dönüş (2 Aralık; `yayinla.mjs . --geri <commit>`). Kaynak yayın olumlu kanıt ister (güvenlik incelemesi 958f10b): aynı oyunda, aynı commit'te, kuru olmayan `yayinda` satırı; `paket.sha256` var; `ajanKapisi` var, `gerekenler` dolu, `koruma: "zorunlu"`, `engel` ve `kesin` boş dizi; kurucu onayı, `geri_donus` ve belge istisnası yok. Varsa kapı son yayın tabanı olmadan o commit'in ONAY'larını değerlendirir ve **yalnız tanım özeti kaymasını** (tanim_sha farkı) affeder; RED (yayından sonra aynı kodda kaydedilen dahil), kayıt yok, ONAY sonrası değişiklik, kurulum (`kesin`) ve liste engelleri olduğu gibi kalır. `--geri`'de engel kalırsa yalnız `--kurucu-onayi "<neden>" --tur risk-kabul` geçer (`kurucuTurSorunu` da geçerli: aynı kodda RED `yanlis-red` istediği için `--geri` ile geçilemez); engel yoksa normal kapı gibi geçer. Derlenen paket özeti o yayınınkiyle aynı değilse paket denetiminden sonra, canlıya bir şey gitmeden DURDU. Günlükte `geri_donus: true`, `geri_kaynak`. Uygun kaynak yoksa normal kapı |
| `--kuru` | Derler ve denetler, hiçbir şey yüklemez: ne oyun-test'e ne canlıya işlev, ne Pages. `--kuru --islev` yalnız `islevler`in dolu olduğunu denetler; `islevE2e` dağıtılmış test sürümüne dayandığı için atlanır (ekranda yazar). `--kuru --islev` güvenlik kapısını da koşar (yükleme yok). Kurucuya sormadan önce bununla dene |

Betik `git archive <commit>` ile temiz kopyadan derler. Yerel `dist`, `.env.local` ve commit'lenmemiş değişiklik pakete girmez (ÖG-49). Bir adım düşerse betik durur. Durduğu yerden sonrası yapılmaz, günlüğe "durdu" yazılır.

Yayın kanıtı (günlük satırında): `commit` (kısa, eski alan) ve `commitTam` (tam oyun commit'i); `paket.sha256` denetlenen paketin
belirlenimci özeti (dosyaların göreli yol sırasıyla `yol\0sha256(içerik)\n` satırlarının SHA-256'sı; klasör adı ve zamandan
bağımsız). `canliKanit`: canlı doğrulamanın neye baktığı. Yerel index.html'deki yerel `.js` betikleri (Vite `/assets/`, Next
`/_next/static/`, Ezber `ana-<özet>.js`, sorgulu `app.js?v=`) canlı sayfada aranır; harici betikler kanıt sayılmaz. Hiç yerel
betik yoksa canlı HTML yerel index.html ile aynı olmalı; boş liste başarı sayılmaz. v0.30.2: stiller (`.css`) de aranır ve paket
özeti yayın kökünde `asyworks-paket.txt` olarak yüklenir (özete girmez); canlı doğrulama ve yarım işlem denetimi bu dosyanın
paket özetiyle aynı olmasını ister (CSS ya da içerik dosyası değişip betik adları aynı kaldığında eski canlı "hedef" sayılmasın).
`yayinda` satırında `kanit` (hedef kanıtı) alanı vardır.

Günlük satırı yarım kalan işlemi gösterir: `islevYuklenen: { test: [...], canli: [...] }` o ana kadar başarıyla yüklenen işlevler, `pagesYayin` Pages dağıtım kimliği. Canlı doğrulama geçmezse satır `yayinda-dogrulanamadi` olur ve betik **çıkış 1** ile biter; başarı yalnız `yayinda` + çıkış 0. Geri alma kendiliğinden yapılmaz; oyun-ortak oturumu günlüğe bakıp karar verir.

### Tek etkin yayın ve kaldığı yer (v0.29.0)

- **Kilit:** oyun+ortam başına `~/.oyun-ortak/kilit/<oyun>-<ortam>.lock` (`{pid, zaman}`; oyun kimliği `korunan-oyunlar.json`'dan, yoksa klasör adı). `yayinla` `canli` kilidini (`--islev`'de `test`'i de), `goc-gonder` / `islev-gonder` / `icerik-yukle` / `korumali-yukle` hedef ortamın kilidini alır (oyun-ortak için `oyun-ortak-<hedef>`). Aynı kilitte canlı başka işlem varsa betik günlüğe yazmadan durur; pid'i ölü ya da 2 saatten eski (ya da bozuk) kilit uyarıyla alınır. `--kuru` kilit almaz. Kilit çıkışta bırakılır; Ctrl+C sonrası kalan kilit ölü pid olarak sonraki çalıştırmada alınır.
- **Günlük alanları:** `islem` (rastgele kimlik), `adimlar` (tamamlanan adımlar: `kapi, kurulum, icerik-dogrula, islev-test, islev-e2e, e2e, derleme, denetim, islev-canli, pages, dogrulama, render`), `onceki` ve `hedef` (`{commit, paket}`; hedefte `kanit`: canlı doğrulamanın baktığı betikler ya da HTML özeti), `canli_dogrulama` (`{tur, sayi, dogru, deneme}`). Eski `canliKanit`/`canliDogru` alanları sürer.
- **Ara satır:** her canlı adımdan (`islev-canli`, `pages`, `render`) önce `tur:"yayin-ilerleme"` satırı (`islem`, `adimlar`, `basliyor`, `hedef`). Yayın sayımları `tur`'lu satırları saymaz.
- **Yarım işlem:** bir canlı adıma girmiş ama `yayinda` bitmemiş son işlem (süreç öldü, Pages düştü, doğrulanamadı) varsa sonraki yayın başta uyarır ve gerçek durumu sorar: canlı sayfa yarım işlemin hedef kanıtını taşıyor mu (`pages: hedef|hedef-degil|ayirt-edilemez|okunamadi`; v0.30.2: hedef paket özeti önceki yayınınkiyle aynıysa `ayirt-edilemez`, `tamam` sayılmaz, öbür bileşenler hep uygulandı ya da hep uygulanmadıysa `yeniden`), `supabase functions list` ile işlevlerin sürümü ve yarım işlemden sonra güncellenip güncellenmediği. Sonuç günlüğe `yarim_onceki` (`karar`, `tablo` ile).
- **Karar tablosu (v0.30.0, `islem.mjs` `yarimKarar`):** bileşen başına (Pages, her işlev, `render` varsa Render: canlı deploy'un commit'i hedefse uygulandı; değilse ve işlemden sonra hedef için süren deploy yoksa uygulanmadı (başarısız biten deploy canlıya geçmez); sürüyor ya da sorgulanamıyorsa bilinmiyor; hedef commit önceki yayınla aynıysa ayırt edilemez) `uygulandi | uygulanmadi | bilinmiyor`.

  | Durum | Karar | Ne olur |
  |---|---|---|
  | Bütün bileşenler hedefte | `tamam` | Kanıt kaydedilir (yarım işlem kimliğiyle `sonuc:"yayinda"`, `toparlama:true` satırı), yinelenmez; aynı commit isteniyorsa yayın burada biter, başka commit'se sonraki adıma geçer |
  | Hiçbir bileşen uygulanmamış (kesin) | `yeniden` | Aynı commit'se aynı işlem kimliğiyle yeniden denenir |
  | Kısmi (ör. işlev yeni, Pages eski) ya da sorgulanamıyor | `dur` | Canlıya yazılmaz; bileşen/sürüm tablosu ve toparlanma adımı basılır: canlıyı elle doğrula (Render varsa son deploy'un commit'i ve durumu dahil), hedefi tamamla ya da önceki sürüme dön, sonra `--toparlandi <islem>` ile yeniden çalıştır (`tur:"yayin-toparlama"` satırı yazılır, bütün bileşenler yeniden kurulur) |
- **Göç (`goc-gonder`):** push'tan önce `tur:"goc-ilerleme"` satırı (`islem`, `dosyalar`, `dosyaOzet`). Kapanış satırı olmadan kalan işlemde sonraki çalıştırma `db push --dry-run`'a bakar: artık bekleyenlerde olmayan göç uygulanmıştır, kanıtıyla `tur:"goc"`, `toparlama:true` satırı yazılır, yinelenmez; hiçbiri uygulanmamışsa aynı işlem kimliğiyle yeniden denenir. Bekleyenler sorgulanamazsa betik canlıya yazmadan durur.
- **İçerik (`icerik-yukle`):** aynı oyun klasörü, `rpc`, `ref` ve içerik özetiyle daha önce `yuklendi` biten yükleme varsa yükleme atlanır.
- **Kilit devri atomik (v0.30.0):** bayat kilit `renameSync` ile benzersiz ada taşınır; aynı anda devralmaya çalışan süreçlerden yalnız biri alır, öbürleri "başka işlem aldı" ile durur.
- **`--ayar` (v0.30.0):** yayınlanan commit'te `yayin.json` varsa reddedilir (ayar yalnız commit'ten okunur; kapı atlatılamasın).

## Ajan kapısı ve kurucu onayı (harness kurulu oyunlarda)

Kapı `scripts/ajan-kapisi.mjs`: son yayından bu commit'e değişen dosyalara göre gereken ajanlar; `.harness/engelleyici.json`'daki ajanın ONAY'ı yoksa yayın durur. Son yayın yayın günlüğünde oyun kimliğiyle (satırda `oyun` yoksa klasörle) bulunur; bulunamazsa ya da commit'i depoda yoksa bütün izlenen dosyalar değerlendirilir (v0.30.0; eski "son 20 commit" yedeği kalktı).

Etkin engelleyici listesi (v0.30.4): harness paket listesi (harness kökünde `paketler/oyun/paket.json` `engelleyici` alanının gösterdiği dosya, ör. `paketler/oyun/engelleyici.json`) ∪ oyunun `.harness/engelleyici.json`'u. Oyun deposu listeyi daraltamaz, yalnız genişletir. Proje listesi yok/bozuksa paket listesi (uyarı). Paket listesi okunamazsa `zorunlu` oyunda kesin (kurucu onayıyla geçilmez), geçişte uyarı ve yalnız proje listesi; ikisi de yoksa engel. Kapı çıktısında ve günlükte `ajanKapisi.engelleyiciKaynak: { paket, proje, etkin }`.

Aynı kodda RED → ONAY (v0.30.4): engelleyici ajanın gerçek RED'inden (GEÇERSİZ ve `ortam` işaretli ortam/kota RED'i değil) sonra gelen aynı ajan ONAY'ı, ağacı (`agac`, yoksa `head`) RED'inkiyle aynı kodu gösteriyorsa (aradaki fark yalnız defter dosyalarıysa da aynı) geçmez: "aynı kodda RED sonrası ONAY: yeniden çağırarak geçilemez". Geçmek için kodu değiştir (yeni ağaçta ONAY) ya da kurucu `--kurucu-onayi "<neden>" --tur yanlis-red` (başka tür bu engeli geçmez; `yayinla`, `goc-gonder`, `icerik-yukle`, `korumali-yukle`).

Claude sürümü (v0.30.4): `zorunlu` oyunda ONAY kaydının `claude_surum`'u harness `surum-duman`'ın başarılı sürümlerinden (`%LOCALAPPDATA%/oyun-harness/duman.json`: `surum`, `kayit_surum`, varsa `gecmis`/`surumler`; `HARNESS_DUMAN_DOSYA` ile değişir) biri değilse uyarı; engel değil (gece işi durmasın). Alan yoksa sessiz.

Tek kök (v0.30.0): `hangi-ajan`, `agacOzeti` (onay-kaydi) ve tanım özeti aynı harness kökünden (`harnessKokuBul`: oyun ayarı ya da pazar kaydı, izin listesindeki kök; genelde sabit kopya `harness-surum/<etiket>`), yeni yol (`cekirdek/...`) önce. Ana depo köprüsü (`_ortak/harness/sablon/...`) yalnız kök çözülemezse ve oyun `zorunlu` değilse kullanılır; kökte modül yoksa engel.

Belge istisnası (v0.30.0): ONAY'dan sonra yalnız belge değiştiyse `her_iste`/`yayin_oncesi` ajanları (oyun-qa, kod-gozden-gecirici) yeniden istenmez; kurallı ajanlar istenir. Belge açık izin listesi (`BELGE_IZIN`, defter `DEFTER` ile birlikte `ajan-kapisi.mjs` başında): yalnız kökteki `docs/**.md|.txt` ve kökteki `*.md`. Kod uzantıları hiçbir dizinde belge değildir; derleme dizinleri (`public/ src/ app/ assets/ supabase/` ve `yayin.json` `cikti`) altındaki hiçbir dosya belge değildir (ör. `public/docs/app.js`, `src/README.md` → oyun-qa istenir; `docs/notlar.md` → istenmez). Belge derlemeye gömülebildiği için (`import x from '../README.md?raw'`) istisna derleme çıktısına bağlıdır (v0.30.1): istisnayla atlanan ajan kapı sonucunda `belge_istisnasi: true` (ve `belge_istisnasi_ajanlar`) ile işaretlenir; `yayinla` paket özetini hesaplayınca aynı oyunun son yayınlanan paket özetiyle karşılaştırır. Farklıysa ya da önceki özet yoksa canlı yan etkiden önce "belge istisnası geçersiz: derleme çıktısı değişti; oyun-qa ONAY'ı gerekir" (engelleyici ajanda engel, kurucu onayıyla geçilebilir; öbüründe uyarı). Günlükte `belge_istisnasi: { ajanlar, onceki_paket, gecerli }`. Kurucu geçirirse:

```
node .../yayinla.mjs . <commit> --kurucu-onayi "<neden>" --tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik
```

| `--tur` | Ne zaman |
|---|---|
| `yanlis-red` | Ajan haksız RED verdi (engelleyiciye geçiş kalibrasyonuna yalnız bu girer) |
| `risk-kabul` | Bulgu doğru, kurucu riski kabul etti |
| `cita-degisikligi` | Kural ya da çıta değişti, ajan eskisine göre bakıyor |
| `kurulum-eksik` | Harness kurulumu ya da kaydı eksik (ör. `engelleyici.json` bozuk) |
| `yikici-goc` | Yalnız `goc-gonder canli`: göçteki DROP/TRUNCATE/DELETE/RENAME bilerek gönderiliyor (ajan engelini geçmez) |

Tür yoksa betik durur ve seçenekleri yazar. Aynı bayraklar `goc-gonder.mjs`, `korumali-yukle.mjs` ve `icerik-yukle.mjs`'de geçerlidir. Kapı geçilince olay `<oyun>/.harness/olaylar.jsonl`'e eklenir (`{zaman, tur, ajan, commit, gerekce, oyun, kanal, islem, karar_id, paket}`; yalnız betikler yazar, koru.mjs kabuktan yazmayı engeller). `.harness` yoksa olay yayın günlüğüne `sonuc:"olay"` satırı olarak gider, klasör yaratılmaz. Yayın/göç/içerik satırında `kurucuOnayi` (gerekçe) ve `kurucuOnayiTur` alanları da bulunur. `--kuru` olay yazmaz.

**Kurucu onayı tek kullanımlık karar kaydı (v0.30.0):** her olayda benzersiz `karar_id` = sha256(oyun, kanal, işlem kimliği, commit, tür) ilk 16 hane. Kanal hedefi de taşır (`yayinla`, `goc-gonder:test|canli`, `icerik-yukle:<ref>:rpc/<ad>`, `korumali-yukle:<önek>`); paket commit'ten derlenir, özeti olayda `paket`. Aynı işlemin yeniden denemesi kararı ikinci kez yazmaz; aynı `karar_id` başka işlemde görülürse betik durur. Gerekçe metni kimliğe girmez: aynı metin yeni işlemde yeni karardır (v0.29.0'daki metin-tekrar reddi kalktı). `yayinla` olayı paket özeti hesaplanınca, ilk canlı yan etkiden önce yazar. `icerik-yukle` ve `korumali-yukle` aynı biçimde (v0.30.4): tek işlem kimliği olaya ve `tur:"icerik"` satırına (`islem`), olayda ve satırda oyun kimliği; `karar_id` başka işlemde kullanılmışsa yüklemeden önce durur.

### Korunan oyun listesi (`korunan-oyunlar.json`, v0.29.0)

oyun-ortak kökünde (betiklerin yanında okunan makine verisi; `docs/` belgeler için). Satır: `{ oyun, klasor (C:/Projeler/oyunlar'a göre), koruma: "zorunlu"|"gecis-bekliyor", harness: { en_az, ust_haric } }`. 1 Aralık'ta hepsi `gecis-bekliyor` (henüz hiçbir oyuna 1.0 kurulmadı); oyuna 1.0 kurulunca satırı `zorunlu` yap.

- `zorunlu`: `.harness/engelleyici.json` yok/bozuk, `.claude/ajan-tetik.json` yok/bozuk, `.claude/settings.json`'da `oyun-harness@asyworks-harness` etkin değil ya da harness sürümü aralıkta değilse `yayinla`, `goc-gonder`, `icerik-yukle`, `korumali-yukle` ilk canlı yan etkiden önce durur. **Kurucu onayıyla geçilmez** (kurulumu onar). Ajan RED'i yine `--kurucu-onayi` ile geçilir.
- `gecis-bekliyor`: bugünkü davranış (harness kurulu değilse kapı kapalı; kuruluyken bozuk `engelleyici.json` `--tur kurulum-eksik` ile geçilir).
- Eşleme (v0.29.2): kimlik ve klasör birlikte tutmalı. Kimlik yayınlanan commit'teki `yayin.json`'un `oyun` alanı (`git show <commit>:yayin.json`; commit verilmezse HEAD; çalışma ağacı okunmaz). Klasör iki tarafta da gerçek yola (8.3 kısa ad ve bağlantı çözülerek) çevrilip karşılaştırılır.
- Kimlik listede yoksa, kimliğin girdisi bu klasöre çözülmüyorsa ya da kimlik ile klasör farklı girdileri gösteriyorsa **engel** (kurucu onayıyla geçilebilir) ve iki girdiden daha sıkı koruma uygulanır (`zorunlu` > `gecis-bekliyor`). Kimlik yoksa (oyun-ortak, commit'lenmemiş `yayin.json`) klasör eşleşmesi geçerli; ikisi de yoksa **engel** (kurucu onayıyla geçilebilir; v0.30.0). Tek istisna oyun-ortak'ın kendisi: uyarıyla `gecis-bekliyor`. Liste okunamaz ya da bozuksa engel; bilinmeyen `koruma` değeri `zorunlu` sayılır.
- Acil yol geri dönüş uyarısı (2 Aralık): her kapı çağrısında (`korumaDurumu`), oyunun koruması `korunan-oyunlar.json`'un son 20 commit'inde `zorunlu`→`gecis-bekliyor` yapıldıysa (koruma alanındaki en son değişiklik buysa) ve o commit'ten sonra oyunun bir yayını/göçü/yüklemesi (kuru değil) geçtiyse "acil yoldan sonra zorunlu'ya dönülmedi" uyarısı. Engel değil; `zorunlu`'ya dönünce susar.
- Harness kökü (sürüm ve ajan tanımları için) yalnız izin listesinden: `C:/Projeler/oyunlar/_ortak/harness` ya da `_ortak/harness-surum/<etiket>` (gerçek yol). Oyunun `.claude/settings.json` pazar yolu ya da `~/.claude/plugins/known_marketplaces.json` kaydı izin listesinde değilse yok sayılır, uyarı verilir (oyun deposu kapıyı kendi harness kopyasına yönlendiremez). `zorunlu` oyunda izin dışı yol ve bu iki kaynaktan çözülemeyen kök `kesin`dir; sürüm ana depoya geri düşerek okunmaz.

### ONAY eskimesi (v0.29.0)

`onaylar.jsonl` kaydı kapıda şu durumlarda sayılmaz ya da engel olur:
- kaydın `oyun` alanı varsa yayınlanan oyunun klasör adı olmalı;
- `tanim_sha` varsa harness'teki tanım dosyasının (`cekirdek/agents`, `paketler/oyun/agents`, eski `sablon/agents`; ada göre ilk bulunan) sha256'sının ilk 12 hanesi olmalı, değilse "ONAY eskimiş: ajan tanımı değişti"; tanım bulunamazsa engelleyici ajanda engel, öbüründe uyarı;
- kip `is` olmalı; bozuk/yarım satır (nesne değil, ajan/head/zaman/karar eksik ya da okunmaz) karar üretmez;
- aynı ajan için birden çok kayıt varsa, head'i başka bir kaydın head'inin atası olan (eski ağaç) kayıt elenir, kalanlardan en geç zamanlı seçilir: geç biten eski tarama yeni hükmü ezmez;
- `harness`/`oyun`/`tanim_sha` alanlarından biri olmayan eski biçim kayıt: `zorunlu` oyunda geçersiz (engel), `gecis-bekliyor`da uyarıyla geçerli (v0.30.0);
- `GEÇERSİZ` (v0.30.0; `yer_yok`, `rapor_eksik`, `agac_degisti` ya da gerekçesiz) karar değildir: önceki RED'i ezmez, kendinden önceki ONAY'ı askıya alır, tek başına "kayıt yok" sayılır.

Tanım ↔ kayıt modeli (2 Aralık): zorunlu oyunda ONAY kaydının `model`'i ajan tanımının ön bilgisindeki `model:` ile uyuşmuyorsa uyarı (engel değil; `[1m]` gibi ek ve tarihli tam ad uyuşur, `inherit` denetlenmez). Tanım özeti (`tanim_sha`) CRLF→LF normalleştirilerek hesaplanır (K-7; harness `tanimSha` ile aynı).

Ortak kural özeti (v0.30.5, kurucu 2 Aralık): harness onay kaydı `kural_sha` taşır (paket.json `kural_dosyalari`: `_ortak/OYUN_DENETIMI.md`, `ADIL_PUAN.md`, `ARAYUZ_KURALLARI.md`; LF-normalleştirilmiş birleşik özet, ilk 12 hane; hiçbiri yoksa null). Kapı güncel özeti aynı harness kökünün `kuralSha`'sıyla (hangi-ajan.mjs dışa aktarır) hesaplar; ONAY'ınki farklıysa **uyarı** "ortak kurallar ONAY'dan sonra değişti: <ajan>" (engel değil). Kayıtta alan yoksa ya da eski harness'te `kuralSha` yoksa sessiz.

Belge tanımı tek kaynak (v0.30.5): kapı "yalnız belge değişti" kararında harness `hangi-ajan.mjs` `belgeMi`'sini kullanır; eski harness'te yoksa kapıdaki yedek kopyaya düşer (eşitlik harness v0107b testinde). Harness ≥0.10.7 `ajanlar` yalnız belge değişiminde `her_iste`'yi kendisi düşürdüğü için kapı ona `yayin.json` `cikti` dizinini (`derleme`) geçirir ve belge istisnasını belge süzgeci kapalı ayarla tespit eder (paket doğrulaması atlanmasın). Son yayından bu yana değişen dosyaların hepsi belgeyse (hub kararı 2 Aralık) harness ne düşürürse düşürsün `her_iste`/`yayin_oncesi` ajanları belge istisnası sayılır; paket özeti son yayınınkiyle her zaman karşılaştırılır, farklıysa engelleyici ajan için DURDU.

Onay–paket bağı: `paket.sha256` denetimden hemen sonra hesaplanır ve Pages'e göndermeden hemen önce yeniden hesaplanır; farklıysa betik durur. Derleme kapıdan sonra bir kez yapılır.

## Kapı dışı yüklemeler (göç, korumalı içerik, günlük içerik)

Her biri yayın günlüğüne kendi satırını yazar (`tur` alanıyla; yayın satırlarında `tur` yoktur):

| Betik | Satır | Kapı |
|---|---|---|
| `scripts/goc-gonder.mjs test\|canli` | `tur:"goc"`, `dosyalar`, `paket` (göç dosyalarının özeti), `commitTam`, `kirli` (commit'lenmemiş göç), `sonuc: gonderildi\|hata` | guvenlik-denetcisi (+ puan-hakemi); fail-closed: `.harness/engelleyici.json` (commit'li) yoksa ya da bozuksa durur, yalnız `--kurucu-onayi "<neden>" --tur kurulum-eksik` geçer |
| `scripts/islev-gonder.mjs test\|canli <işlev…>` | `tur:"islev"`, `hedef`, `ref`, `islev`, `islem`, `ozet` (işlev içeriği özeti), `ayar` (`[functions.<ad>]`), `commitTam`, `kirli`, `ajanKapisi`, `sonuc: gonderildi\|hata` | guvenlik-denetcisi; fail-closed (goc-gonder ile aynı `ortakKapi`); canlı aynı özetle test satırı ve commit edilmiş içerik ister |
| `scripts/korumali-yukle.mjs <kaynak> <oyun/hak[/alt]> --oyun <oyun-klasoru> [--commit <c>]` | `tur:"icerik"`, `kanal:"korumali-yukle"`, `paket`, `commitTam` (yoksa oyunun HEAD'i), `sonuc: yuklendi\|hata` | icerik-denetci |
| `scripts/icerik-yukle.mjs <oyun-klasoru> <commit> --rpc <ad> --dosya <json> --ref test\|canli [--parca <n>]` | `tur:"icerik"`, `kanal:"icerik-yukle"`, `hedef:"rpc/<ad>"`, `paket`, `sonuc: yuklendi\|hata` | icerik-denetci |

İçerik bağı: yüklenen dosya ya da kaynak klasör oyun deposunun içinde olmalı, `<commit>` HEAD olmalı ve izlenen dosyalarda ağaç temiz olmalı (değilse durur). İzlenen dosya commit'ten (`git show`) okunur; izlenmeyen üretilmiş çıktı (ör. Koku `paket/sunucu/*.json`) çalışma ağacından okunur ve satıra `uretilmis:true` yazılır. Üretilmiş içerikte (v0.30.0) icerik-denetci'nin bu oyundaki son `iş` kaydı, `icerik_ozet` alanı yüklenen içeriğin özetini (paket özeti; `icerik-yukle`'de dosyanın düz sha256'sı da kabul) taşıyan ONAY olmalı (harness yazar); yoksa engel, kurucu onayıyla geçilebilir.

İçerik doğrulama (SK-1, v0.30.5): `icerik-yukle` ve `korumali-yukle`, kapı ve içerik bağından sonra (`--kuru`'da da) harness `paketler/oyun/bin/icerik-dogrula.mjs`'i (oyunun harness kökünden: oyun ayarı / pazar kaydı, yoksa ana depo) oyun klasöründe `--json` ile koşar. `[engel]` bulgusu, çıkış 2 (tür dışı yapılandırma hatası) ya da okunamayan çıktı → yükleme DURUR; yalnız `--kurucu-onayi "<neden>" --tur risk-kabul` geçer (engel olaya ve satıra girer). Tür tanımı yoksa (`.claude/icerik.json` / `yayin.json` `tur` yok ya da tür için ek yok) ya da harness'te betik yoksa adım atlanır. Satırda `icerik_dogrula: {durum: temiz|engel|atlandi, tur?, not? ("icerik-dogrula: tür yok …"), engel, uyari}`. `korumali-yukle`'de `--oyun <oyun-klasoru>` zorunludur (oyun kimliği buradan; verilmezse kullanım hatası).

Göç değişmezliği: `goc-gonder` satırına göç başına `dosyaOzet` yazar; gönderilmiş bir göçün içeriği sonradan değişirse durur (düzeltme yeni göçle).

Yıkıcı ifade (kurucu 2 Aralık): `goc-gonder` göç anında çalışan üst düzey `DROP` (her tür, `ALTER … DROP` dahil), `TRUNCATE`, `DELETE FROM`, `RENAME` ifadelerinde (üst düzey `DO` gövdesi ve oradaki dinamik SQL dahil; yorumlar ve `COMMENT ON … IS '…'` hariç, öbür dizeler taranır) canlıda durur, yalnız `--kurucu-onayi "<neden>" --tur yikici-goc` geçer (olay, `karar_id`; satırda `yikici`), testte uyarı. Gövde (yalnız uyarı, satırda `yikici_govde`) yalnız olumlu kanıtla sayılır: ifade `CREATE [OR REPLACE] FUNCTION|PROCEDURE … AS` ile başlayıp içerik AS'in ardından geliyorsa ya da tek, ifade başındaki `select cron.schedule(` çağrısının doğrudan argümanıysa (bağlam yorum, dize ve tanımlayıcı içerikleri boşaltılmış metinden); öbür her içerik (`DO [LANGUAGE x]` dahil) yıkıcıdır. Gövdesi yıkıcı ifade içeren işlev aynı göçte doğrudan çağrılıyorsa (`select/perform/call`, `ALTER TABLE … DEFAULT f()` dahil; grant/revoke/comment/alter-drop function ve trigger bağlama hariç) yıkıcı sayılır. Aynı dosyada sonra aynı adla (POLICY/TRIGGER'da aynı tabloda, nitelik birebir) yaratılan işlev/yordam/politika/tetik/görünüm/materialized view/dizin DROP'u (CASCADE'siz) yeniden tanımdır, uyarı. v0.30.4: `ALTER TABLE t DROP CONSTRAINT c` + aynı dosyada (ya da aynı ifadede) `ALTER TABLE t ADD CONSTRAINT c` (aynı tablo, aynı ad) ve `ALTER FUNCTION|PROCEDURE f RENAME TO g` + sonra `CREATE FUNCTION f` de yeniden tanımdır. Ayrıca yıkıcı: ifade başındaki WHERE'siz `UPDATE` (üst düzey ya da DO; `on/for/grant/do update` sayılmaz; alt sorgudaki WHERE de "var" sayılır) ve `ALTER TABLE … ALTER [COLUMN] c [SET DATA] TYPE`. Push'tan hemen önce bekleyen liste ve dosya özetleri yeniden hesaplanır; taramadakinden farklıysa durur.
Kopyadan gönderim (2 Aralık, TOCTOU kapanışı): `goc-gonder` göçleri geçici bir gönderim kopyasına (`%TEMP%\goc-kopya-…\supabase/`: `config.toml`, `seed.sql`, `templates/`, `migrations/*.sql`; `.temp` (bağlantı gizlileri), `functions`, `snippets` alınmaz) bir kez okuyup yazar. Dry-run, yıkıcı tarama, kapının göç içeriği ve `supabase db push --workdir <kopya>` bu kopyadan; kapıdan sonra kaynak dosyalar kopyayla, push'tan hemen önce kopyanın bekleyen listesi ve özetleri taramayla karşılaştırılır (fark: DUR). Kapının korunan oyun/klasör eşlemesi ve ONAY ağacı gerçek depo kökünden; kopya kimlik olarak kullanılmaz. Kopya her çıkışta silinir. `--kuru` aynı (dry-run kopyadan, push ve yedek yok).

Prova (2 Aralık): `node scripts/goc-gonder.mjs test --prova <dosya.sql…> [--kuru]` depoya girmemiş göçleri yalnız test ortamına gönderir (`canli --prova` reddedilir). Dosya depo içinde, `supabase/migrations` dışında, git'in yok saymadığı bir yerde, `<sürüm>_<ad>.sql` adında olmalı ve depodaki bir göçle aynı adı taşımamalı; yolda sembolik bağlantı/junction olamaz, gerçek yol depo içinde aynı yol olmalı. Testte prova dışında bekleyen göç varsa durur (önce normal yol). Kapı aynı: `guvenlik-denetcisi` (+ puan-hakemi) ONAY'ı; ONAY'ın ağacından sonra prova yolu değişmemiş olmalı ve ONAY ağacındaki o yolun blob'u gönderim kopyasındaki baytın blob'u (`git hash-object --path`) olmalı. Yıkıcı tarama testte uyarı. Push'tan sonra (başarısız olsa da) prova sürümleri `npx supabase migration repair --status reverted <sürüm…> --remote=<test> --workdir <kopya> --yes` ile test göç geçmişinden düşülür; şema değişikliği test veritabanında kalır (gerekirse ileri bir prova göçüyle geri al). Düşülemezse betik komutu basar, elle koş: yoksa sonraki test göçü "uzak sürüm yerelde yok" ile düşer. Günlükte `prova: true`, `prova_dosyalari`, `prova_onarim`; değişmezlik ve yarım işlem denetimi prova satırlarını saymaz.

Canlı göçten önce yedek: `goc-gonder canli` push'tan hemen önce `scripts/yedek.sh canli` çalıştırır (Docker ister); başarısızsa göç durur. Son geçerli yedek 30 dakikadan yeniyse yeniden alınmaz; `--kuru` yedek almaz, "alınacak" yazar.

Kapı provası (2 Aralık 2026): `prova_kapi_20261202` tablosunu yaratan ve ikinci göçte `drop table` eden iki göç depoya girmedi (göç klasörüne konan her dosya canlının bekleyen listesine girer ve sonraki canlı göçü `yikici-goc` onayına bağlardı); `git archive HEAD supabase` kopyasında hazırlandı. Sonuç: `yikiciKapisi` testte yalnız uyarı, canlıda DUR (yalnız `--tur yikici-goc` geçer, `yanlis-red` geçmez); `gocKapisi` iki ortamda da yıkıcı taramadan önce `guvenlik-denetcisi: kayıt yok` ile durur (geçici kopya klasörü ayrıca "korunan oyun listesinde yok" ile); `supabase db push --dry-run --workdir <kopya>` test ve canlıda yalnız iki prova göçünü bekleyen gösterdi, gerçek depoda canlı bekleyen listesi boş kaldı; iki göç yerel ağsız kapta uygulandı (tablo yaratıldı, sonra düştü). Test veritabanına push yapılmadı: ajan kapısı ONAY kaydı (harness SubagentStop kancası) bu oturumda üretilemiyor. `--workdir` ile kopyadan gönderim çalıştığı için TOCTOU notundaki "taranan kopyayı ayrı göç klasöründen göndermek" yolu açık (aynı gün uygulandı: yukarıda "Kopyadan gönderim" ve "Prova").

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
- `render: {"servis": "<ad ya da srv-…>"}` (2 Aralık, kurucu: Sticky Ten autoDeploy kapalı): Pages yüklenip canlı doğrulandıktan sonra aynı işlemde (aynı kilit, `render` ara satırı ve adımı) Render API ile **kapıdan geçen commit** yayınlanır (`POST /v1/services/{id}/deploys {commitId}`), deploy `live` olana kadar 10 sn'de bir yoklanır (15 dk; `build_failed|update_failed|pre_deploy_failed|canceled|deactivated` ya da zaman aşımı → DURDU, günlükte `render.hata`). Anahtar `~/.oyun-ortak/render.env` `RENDER_API_KEY`; servis kimliği ve commit'in uzak depoda olduğu canlı yazmadan önce denetlenir. `--kuru` Render'a hiç bağlanmaz, yalnız "Render (kuru): <servis> <commit> yayınlanacak" yazar. Başarıda günlükte `render: {servis, deploy, durum, bitis}`. Kod `scripts/render.mjs`. Render'da servisin autoDeploy'u `off` olmalı (Sticky: 2 Aralık API ile kapatıldı, `render.yaml` `autoDeploy: false`); açık kalırsa her push kapı dışında canlıya gider. Pages canlıda doğrulanamazsa Render adımı atlanır (sunucu eski commit'te kalır, işlem yarım kalır); sonraki yayın bunu yarım işlem olarak görür ve durur, canlıyı (Render dahil) elle doğrulayıp `--toparlandi <islem>` ile yeniden çalıştırılır.
- `sunucusuz: true`: oyunun arka ucu yok (Hop Koala); "canlı adres pakette" denetimi atlanır.
- `icerik_dogrula: true` (v0.30.5, SK-1): kurulumdan sonra temiz kopyada harness `icerik-dogrula.mjs` koşar (adım `icerik-dogrula`); `[engel]` varsa test/canlı adımlardan önce DURDU, yalnız `--kurucu-onayi "<neden>" --tur risk-kabul` geçer. Tür yoksa atlanır. Günlükte `icerik_dogrula`. İçerik dosyası commit'li olmalı (temiz kopyada üretilmiş dosya yoktur).
- `baglantilar` (eski): artık kullanılmaz, varsa yok sayılır ve ekrana yazılır; çalışma alanı paketlerinin `node_modules`'u kurulumla gelir.
- Derleyici önbelleği için her yayın kendi geçici klasörünü (TEMP) kullanır.
- `dizinlenebilir: true`: yalnız yayın gününden sonra (noindex denetimini kapatır).
- Yer tutucular: `{CANLI_URL} {CANLI_ANON} {POSTHOG_KEY} {TURNSTILE_SITE_KEY} {TEST_URL} {TEST_ANON} {TEST_SERVIS} {CIKTI} {KAYNAK}`. Anahtarları betik kendisi alır, ekrana yazmaz. Oyun deposuna hiçbir anahtar girmez.

`yasakDosya` ve `yasakMetin` oyunun kendi sızıntı kurallarıdır. Örnekler: cevaplı gün dosyaları (`^icerik/gun-`), günlük kimlikleri (`"gn-[0-9]{3}`), ücretli içerik imleri. Yeni bir sızıntı yolu bulunursa buraya eklenir.

## Ortak denetim (her oyunda)

- `.map` dosyası yok
- `functions/` klasörü yok
- canlı Supabase adresi var, test adresi yok
- gizli yok (v0.30.4): service_role JWT, `sb_secret_…`, PEM özel anahtar (başlık + gövde) ve `~/.oyun-ortak/*.env`'lerdeki bilinen gizli değerler (≥16 karakter; adında ANON/PUBLIC/PUBLISHABLE/SITE_KEY geçenler ve `yayinla`'nın pakete bilerek koyduğu anon/PostHog/Turnstile site anahtarı hariç) bütün dosyalarda aranır; bulunursa yayın durur. İletide yalnız `<env dosyası>:<AD> paketin <dosya>'sında`, değer yazılmaz.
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
