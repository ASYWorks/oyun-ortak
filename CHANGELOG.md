# Değişiklik günlüğü

Her sürümde "Oyunlar ne yapmalı" bölümü vardır. Sürümleme semver; `0.x`'te küçük sürüm kırıcı olabilir.

## 0.31.3 (geliştiriliyor)

- **Göç 8900 (Remzle v4 süre kipi):** `remzle` `siralama.ikincil_baslangic = 2026-12-07`; o günden itibaren Günün Dosyası ve Yarış eşit puanda `ikincil`le (saniye×100 + yanlış) sıralanır, önceki günler ve Keşif ortak. Test ve canlıda (6 Aralık). **Oyunlar ne yapmalı:** süre kipine geçen oyun, istemci/dogrula sürüm günüyle aynı `ikincil_baslangic` göçünü o günden önce ister; tablo eşitlik bozucuyu (yanlış sayısı) görünür gösterir (§0.5c).
- `korumali-yukle` `.txt` desteği (433ca43); servis anahtarı yalnız oyun-test/oyun-canli adresine gider.
- **islev-gonder.mjs (İ2-E1):** oyun-ortak işlevlerinin (ödeme webhook'u dahil) tek yayın yolu: guvenlik-denetcisi ONAY'ı fail-closed, içerik = işlev + `_shared` + geçişli depo içi içe aktarımlar, canlı önce aynı özetle test ister ve commit edilmemiş içerik göndermez, yayın günlüğü `tur:"islev"`. Kapı goc-gonder ile ortak (`ajan-kapisi.mjs` `ortakKapi`, `REF`/`refOf`; supabase çalıştırıcı `kabuk.mjs` `supabaseCalistir`).
- **goc-gonder:** canlıya commit edilmemiş göç gönderilmez; üzerine yazma uyarısı.
- **gizli-uret.mjs:** gizli dosyaya yazan tek yol (yalnız yoksa ekler, değer basılmaz, kilit altında, aynı ad bir kez).
- **Yedek:** `disari-yedek.sh` `.env` gizli değerlerini ve imza anahtarlarını şifreli Drive'a diske açmadan yükler, sayım denetimi ve iki yönlü `dogrula`; `gunluk.sh` panel anahtarı stdin'den; `yedek.sh` geri yükleme günlüğü.
- **`.claude/settings.json`:** uzak yazma ve anahtar basan supabase komutları `Bash` ve `PowerShell` için sorulur (harness 1.2 koru gelene kadar ara önlem).
- **Oyunlar ne yapmalı:** yok (hub betikleri).

## 0.31.2 (6 Aralık 2026)

- **Göç 8890 (PAKET-1, GUV-6b):** `ortak.paket_acik(oyun, gün)` tek yardımcı (başlangıçsız paket açılmamış sayılır). Paket açık günün günlük satırı genel `siralama.esitlik='ikincil'` olsa da ortak sıra alır; eski genel lige yazma kapısı (`gun_toplami_yaz`, `skor_yaz`) tarihli. Önizlemedeki ya da sıralaması kapalı oyunda arkadaş tablosu ve BG'nin ziyaretçiye açık genel görünümleri ve bütün tablo görünümleri (`sezgi.board_*`, `league_board_*`, `league_members_v`, `*_v`; süzgeç `sezgi.tablo_acik()`) testçi olmayana boş (kurucu 6 Aralık). Zamanlanmış `refresh_boards` (JWT'siz, authenticator dışı oturum) açık sayılır.
- **Betikler:** tek Windows kabuk tırnaklayıcı `scripts/kabuk.mjs` (gizli-ile ve goc-gonder; satır sonu da reddedilir), kapıda içe aktarım tek ayrıştırıcı ve import map sürüm uyarısı, katalog-karar girdi denetimi, gizli-ile `servis` (korumalı kova yüklemesi, yalnız oyun-ortak oturumu).
- **PERIYODIK 8j:** haftalık `transfer_cok` ve kurulum kimliksiz günlük satır sayımı.
- **Oyunlar ne yapmalı:** paket değişikliği yok (yalnız `SiralamaAyari.kurulum` açıklaması); önizlemedeki oyunda arkadaş tablosu ve BG görünümleri testçi dışında boş liste döner (hata değil); boş durum ekranı gösterilmeli. `korumali-yukle` artık `.txt` de yükler (433ca43, 0.31.3).

## 0.31.1 (6 Aralık 2026)

- **SIR-K:** sıralama modülü ölçüm kimliğini (`oyun-ortak:cihaz`, PostHog distinct_id) sunucuya göndermez; kendi kurulum kimliği `oyun-ortak:kurulum` ya da `siralamaBaslat({ kurulum })` kaynağı. Oyunlar paketi güncelleyince kurulum kimliği bir kez yenilenir (o gün "kurulumdan günde bir hesap" sınırı bir kez sıfırlanır).
- **GUV-W:** odeme-webhook TRANSFER'de veren > 20 → 200 `transfer_cok` (işlenmiş, günlük; RevenueCat yeniden denemez). Kapı `kosullu` deseni > 200 karakter fail-closed.
- **Göç 8870:** kurulum özeti temizliği saatlik (kayıt en çok 3 gün 1 saat; gizlilik metni "3 gün").
- **gizli-ile:** tam yollu `node` kabuksuz; kabuk yolunda `"%&|^<>!` içeren argüman reddedilir.
- **goc-gonder:** Windows'ta boşluklu argümanlar tırnaklanır. **Kapı:** işlev yayınında sürümü sabit olmayan `npm:`/`jsr:`/`https:` içe aktarım uyarısı.
- **F4:** `scripts/katalog-karar.mjs`, kurucu katalog kararlarını oyun deposunda `docs/katalog-kararlari.jsonl`'e ekle-yalnız yazar (OYUN_DENETIMI Z10).
- **Göç 8880 (HAK-K):** kapsayıcı hak: `ayarlar.odeme.kapsayici` aktifse o oyunun `ortak.urunler`'deki her hakkı açık (`hakki_var` ve `haklarim` tek kuraldan, `kapsayici_hak_acik`; kapsayıcı aktifken kendi iade satırı da aktif görünür). BG ürün eşlemesi `alt_<id>` → `oyun_<id>` (istemci ve kova yolu), sezgi `kapsayici = paket_tam`.
- **Oyunlar ne yapmalı:** paketi güncelleyin; kendi kurulum kimliği olan oyun (BG `sezgi:kurulum`) `siralamaBaslat({ kurulum })` ile verebilir.

## 0.31.0 (6 Aralık 2026)

- **TERFI-G (kurucu 5 Aralık):** kapı `engelleyici.json` içindeki `kosullu: { <ajan>: [<regex>] }` alanını okur (paket ∪ proje); değişen dosya desene uyarsa o ajan o yayında engelleyici ve gerekli olur. Bozuk desen fail-closed. Paket desenleri harness 1.1 ile gelir (güvenlik: hesap/giriş, ödeme/webhook, göç/işlev, `.sql`, `.env`, `_headers`, Supabase istemcisi).
- Kapı değişen dosyaları `-z` ile okur: Türkçe karakterli yollar desenlerle ve ajan tetikleriyle doğru eşleşir.
- **ÖN-1:** "ortak kurallar ONAY'dan sonra değişti" uyarısı yayını durdurmaz; `kalite-sayac.mjs` haftalık sayar (Ocak başında karar).
- **Göç 8840 (BG-18):** kurulum özeti her gece 06:45'te zamanlanmış işle silinir (3 gün); yazma yolundaki olasılıklı silme kalktı.
- **Göç 8860 (BG-17):** `ikincilli` kipe göre: paketli oyunda `gunluk` (Keşif gün toplamı) eşitliği ortak sıra; Yarış ikincilli; paket başlangıcından önceki günler eski kuralda kalır. Lig bandı istemcide `ortak.oyunlar.ayarlar.lig`'den okunur (zaten okunabilir).
- **odeme-webhook:** TRANSFER'de veren hesap listesi en çok 20 (fazlası 400).
- **Göç 8850 (LIG-OK):** sonuçsuz kapanan eski lig grubu `liglerim`, `lig_gecmisi`, `profil` ve `lig_durumu(p, alt)`'ta da görünmez.

## 0.30.8 (5 Aralık 2026)

Genel güvenlik denetimi (5 Aralık), küçük bulgular:
- **GUV-4:** `yetki.test.ts` artık `public`, `sezgi`, `sticky`, `halka` şemalarında anon/authenticated işlev ve tablo (sütun dahil) yetkilerini `tests/sunucu/yetki-izin.json` ile karşılaştırır; RLS kapalı istemci tablosu yok. Bilerek eklenen yetkide `YETKI_YAZ=1` ile yeniden yazılır, fark gözden geçirilir.
- **GUV-5 (göç 8810):** `sezgi`'nin 13 SECURITY DEFINER işlevi `search_path = ''` ve tam nitelikli adlarla; test artık yalnız boş `search_path` kabul eder.
- **GUV-6 (göç 8820):** `ortak.siralama`, önizlemedeki ya da sıralaması kapalı oyunda testçi olmayana ve anon'a boş tablo döner (testçi ve servis rolü etkilenmez).
- **GUV-7:** site başlıklarında `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `object-src 'none'`, `base-uri 'self'`. Tam `script-src` yok: satır içi betik özetlerini elle izlemek gerekirdi.
- **hiz-olc:** ham çıktı `~/.oyun-ortak-olcum/hiz/` (gizli klasörün dışında).
- **gizli-ile:** maskeleme akış tamponlu (değer iki parçaya bölünse de çıkmaz) ve değerin JSON/base64 biçimlerini de kapsar.
- **odeme-webhook:** `environment` yoksa ya da tanınmıyorsa olay işlenmez, 400 döner (RevenueCat'te başarısız görünür, yeniden gönderilebilir); sandbox TRANSFER yalnız alan ve veren hesapların hepsi testçiyse taşır.
- **Göç 8830 (kurucu 5 Aralık gece, BG genel denetimi GD-44):** paketli oyunda (`ayarlar.gunluk_paket`, bugün yalnız BG) eski genel Keşif ligi kapandı: `gun_toplami_yaz` ve `skor_yaz` eski lige yazmaz, bu haftanın açık eski lig grupları sonuçsuz kapanır (ödül, terfi, kademe yok; veri silinmez; bitmiş haftalar olağan kapanışa kalır). `lig_durumu` sonuçsuz kapanan grubu "önceki" ya da "katıldın/eşik" olarak döndürmez. `sezgi` `lig.esitlik` = `ortak`. Paket ligleri (`kesif`/`yaris`) ödül vermeye devam eder.
- **Oyunlar ne yapmalı:** önizlemedeki oyunda sıralamayı testçi olmayan hesapla denemeyin, boş gelir. BG eski genel lig ekranını (WeeklyLeague, varsayılan birim) paket ligine yönlendirmeli.

## 0.30.7 (5 Aralık 2026)

Genel güvenlik denetimi (5 Aralık):
- **GUV-1 (göç 8800):** `sezgi.profiles` artık herkese açık değil. anon okuyamaz; girişli oyuncu yalnız kendi satırını okur (`profiles_read`: `to authenticated using (id = (select auth.uid()))`). Insert/update değişmedi; ad benzersizliği kısıtla korunur. Başka oyuncu adları görünümlerden gelir (görünümler `security_invoker` değil, sahip yetkisiyle çalışır).
- **GUV-2:** `odeme-webhook` sandbox olaylarını (`environment = "SANDBOX"`) yalnız `ortak.testciler`deki hesaba hak olarak yazar; testçi olmayanda olay işlenmiş sayılır, `sandbox_yok_sayildi` döner, tekrar gönderimde hak vermez.
- **GUV-3:** E-posta giriş kodu 1 saat yerine 10 dakika geçerli (`otp_expiry = 600`); e-posta metni TR/EN güncellendi.
- **Oyunlar ne yapmalı:** BG istemcisi `profiles`ı yalnız kendi satırı için okuduğundan değişiklik gerekmez; başka oyuncunun profilini doğrudan tablodan okuyan kod varsa görünüme taşıyın. Kapalı testçilerin hesabı `ortak.testciler`de olmalı, yoksa sandbox satın alması hak vermez.

## 0.30.6 (3 Aralık 2026)

- **Kırıcı: `yayinla --islev` güvenlik kapısı** (kurucu 3 Aralık, 1.0; güvenlik incelemesi N6 ve sonraki RED'ler): `--islev` verildiğinde (`--kuru` dahil):
  - **Harness kurulu oyunda** `guvenlik-denetcisi` koruma politikası ne olursa olsun gereken ve engelleyici. ONAY yoksa, son karar RED ise, ONAY son yayından (işlevsiz yayın dahil) önce alınmışsa ya da ONAY ağacından yayınlanan commit'e **izlenen herhangi bir dosya** (yalnız kod olmayan uzantılı (`.md`, `.txt`, `.jsonl`, `.log`, `.csv`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`) defter `.harness/` vb. ve belge `docs/**`, kökteki `*.md` hariç; `.harness/x.ts` gibi kod dosyası istisna değil) değiştiyse DURDU. Öbür ajanlar eskisi gibi son yayından bu yana değişen dosyalardan çıkar.
  - **Harness kurulu olmayan oyunda** (kurucu 3 Aralık) güvenlik engeli yok, uyarı: "guvenlik-denetcisi: harness kurulu değil, işlev yayını denetimsiz (kurulum dalgasında kapanır)".
  - **İşlev ayarı engeli (her oyunda; yalnız `--kurucu-onayi "<neden>" --tur risk-kabul`):** `supabase/config.toml` gerçek ayrıştırıcıyla okunur (`smol-toml` 1.9.1, devDependency; yalnız `--islev` yolunda yüklenir, yoksa "smol-toml yok" engeli) ve ağacın tamamı dolaşılır, anahtar adları büyük/küçük harfe duyarsız: `verify_jwt` tam `true` değilse; `entrypoint`/`import_map`/`static_files` değeri dize değilse, mutlak (`/`, `\`, UNC, sürücü harfi) ya da URL ise ya da `supabase/functions` dışına çıkıyorsa; harf farkıyla yinelenen anahtar ya da ayrıştırma hatası. İşlev kodunda (`supabase/functions/**` ts/js) `file:`, mutlak, sürücü harfli ya da depo dışına çıkan içe aktarım ve dize sabiti olmayan dinamik `import(` (ters tırnak, değişken); import map `imports`/`scopes` içinde `./` ya da `../` ile başlayan değer ("import map göreli değer, elle incele"); işlev kodundan depo içi göreli içe aktarılan dosyalar kuyrukla geçişli okunup aynı denetime girer (okunamayan hedef engel). `deno.json(c)`/`import_map*.json` ve config.toml `import_map` ya da deno.json `importMap` ile adı verilen her dosyada `imports`/`scopes`/`importMap` değerlerinde aynı biçimler (JSONC okunur; okunamazsa engel). 3 Aralık'ta 14 işlevli oyunda yanlış pozitif yok.
  - Günlükte `ajanKapisi.islev`: `taban` (son işlev yayını: `islevYuklenen.canli` dolu `yayinda` satırı), `dosyalar` (o yayından beri değişen dosya sayısı, bilgi), `ayar` (işlev ayarı sorunları). Kurucu geçişi `--kurucu-onayi "<neden>" --tur <tür>` (aynı kodda RED yalnız `yanlis-red`). `--islev`'siz yayın değişmedi. Harness: `supabase/config.toml` → guvenlik-denetcisi tetik kuralı.
- **Oyunlar ne yapmalı:**
  - `--islev` yayınından önce guvenlik-denetcisi'ni öbür ajanların raporları commit'lendikten sonra, en son çağırın (ONAY bütün depoya bağlı).
  - `--islev` yayınından önce oyun-ortak kopyasında `npm ci` (yeni devDependency `smol-toml`; yoksa işlev yayını durur, öbür betikler etkilenmez).
  - Harness kurulu ve işlev yayımlayan (Halka `dogrula-halka`, Koku `dogrula-koku`, Sahte `dogrula-sahte-masasi`): `--islev` yayınında güvenlik ONAY'ı **bütün depoya** bağlı. guvenlik-denetcisi'ni yayınlanacak commit'te ve son yayından sonra çağırın; ONAY'dan sonra herhangi bir kod ya da yapılandırma değişikliği (yalnız belge değil) yeni ONAY ister. Proje engelleyici listesinde olmasa da kapı ekler.
  - Harness kurulu olmayan ve işlev yayımlayan oyunlarda kurucu onayı gerekmez, uyarı çıkar (işlev ayarı engeli hariç); kural harness kurulunca (kurulum dalgası) devreye girer: El Bitir `dogrula-elbitir`, Ense `dogrula-ense`, Ezber `dogrula-ezber`, İfade `dogrula-ifade`, Kapı `dogrula-kapi`, Köprü `dogrula-kopru`, Koz `dogrula-koz`, Mahalle `dogrula-mahalle`, Kulis (sandik-ustasi) `dogrula-kulis`, Remzle (sifre-burosu) `dogrula-remzle`, BG (sezgi) `start_attempt`/`submit_attempt`/`race_hint`/`daily_solution`.
  - `--geri --islev`: bu sürüm öncesi commit'lerde guvenlik ONAY'ı olmadığından yalnız `--kurucu-onayi "<neden>" --tur risk-kabul` ile geçer.
  - config.toml'de `verify_jwt = false`, işlev kodunda depo dışı/mutlak/`file:` içe aktarım ve değişkenli dinamik `import(` kullanmayın; gerekiyorsa kurucu `--tur risk-kabul` ile geçirir. 3 Aralık'ta 14 işlevli oyunda bu denetim temiz geçti.

## 0.30.5 (3 Aralık 2026)

- **Betik ve test (3 Aralık; oyunların yapacağı bir şey yok):** `yedek.sh geri-yukle-dene` kesilmede (INT/TERM/HUP) de prova kabını siler (temizlik tek kez, EXIT trap'i üzerinden). `onay-bagi.test.mjs` v0.30.2 testi harness yoksa sabit örnekle geçmek yerine açıkça atlanır (`harnessYok`, kardeş depo yok); varsa gerçek `onay-kaydi.mjs` ile koşar. `kelime.test.mjs`: havuz.json ve tdk-dogrulanmis.json için NFC, ayrışık işaret (U+0307 vb.) yok ve tr I/İ gidiş-dönüş sınamaları.
- **Kırıcı (kurulu oyunlar):** harness işareti olan (`harness_checklist.json`, `.harness/` ya da `.claude/ajan-tetik.json`) oyunda `.harness/engelleyici.json` yoksa ya da bozuksa kapı artık uyarı değil `kurulum-eksik` engeli verir; `yayinla`, `icerik-yukle` ve `korumali-yukle` durur (yalnız `--kurucu-onayi "<neden>" --tur kurulum-eksik` ile geçer).
- **Oyunlar ne yapmalı:** kurulu oyunda `.harness/engelleyici.json` bulunsun (harness `kur.mjs` yazar). Halka, Koku, Sahte ve Son İpucu'ya hub 3 Aralık'ta paket listesinin aynısını ekledi (oyun-qa, icerik-denetci, metin-okuyucu, puan-hakemi).

- **Güvenlik incelemesi 2 Aralık (2d8b23f RED düzeltmeleri):** (1) `icerikDogrula` harness betiğini beyaz liste ortamla başlatır (`ORTAM_IZIN`/`beyazOrtam`: PATH, PATHEXT, SystemRoot, ComSpec, TEMP, TMP, HOME, USERPROFILE, APPDATA, LOCALAPPDATA, OYUNLAR_KOK; Supabase/servis anahtarları ve NODE_OPTIONS geçmez). (2) Kapı `.harness/` klasörünü de kurulu sayar; kurulu geçiş oyununda proje `engelleyici.json` yok/bozuksa `kurulum-eksik` engeli (kurucu onayıyla geçilir; zorunluda kesin, değişmedi). (3) `icerik_dogrula: true` olan zorunlu oyunda harness betiği ya da tür tanımı yoksa engel; geçişte uyarıyla atlanır. (4) `paketGizliTara` değerin JSON-kaçışlı (`\"`, `\\`, `\/`) ve base64 (her hizalamada) biçimlerini de arar; iletide değer yok.
- **Kod gözden geçirme 2 Aralık:** belge istisnası yalnız ONAY'ı gerçekten atlanan ajana işaretlenir (güncel ağaçta istisnasız geçerli ONAY'ı olan ajan için paket karşılaştırması yok; ONAY'dan sonra hiç değişiklik yoksa istisna sayılmaz). Yarım işlem DURDU iletisi Render deploy denetimini söyler; YAYIN.md'ye Pages doğrulanamayınca Render'ın atlandığı yazıldı. `bilinenGizliler` açık ad listesi `ACIK_ADLAR` (`AD` ya da `dosya:AD`; URL/host gibi pakete giren açık değerler).

- **Ortak kural özeti uyarısı** (kurucu 2 Aralık): harness ONAY kaydındaki `kural_sha` (OYUN_DENETIMI/ADIL_PUAN/ARAYUZ_KURALLARI özeti) kapının güncel özetinden farklıysa uyarı "ortak kurallar ONAY'dan sonra değişti: <ajan>"; engel değil, alan yoksa sessiz. Özet harness `kuralSha` (hangi-ajan dışa aktarır).
- **belgeMi tek kaynak:** kapı harness `hangi-ajan.mjs` `belgeMi`'sini kullanır; eski harness'te yedek kopya. Harness ≥0.10.7 ile belge istisnası işaretlenmiyordu (ajanlar her_iste'yi kendisi düşürüyor; paket doğrulaması atlanıyordu): istisna belge süzgeci kapalı ayarla tespit edilir, `ajanlar`'a `derleme` (yayin.json cikti) geçer. Son yayından bu yana değişen dosyaların hepsi belgeyse (hub kararı) her_iste/yayin_oncesi ajanları her zaman belge istisnası sayılır: paket özeti son yayınınkiyle karşılaştırılır, farklıysa (`?raw` gömme) DURDU.
- **İçerik doğrulama (SK-1):** `icerik-yukle`, `korumali-yukle` ve `yayin.json` `icerik_dogrula: true` olan `yayinla` harness `icerik-dogrula.mjs`'i koşar; `[engel]` → DURDU, yalnız `--tur risk-kabul` geçer; tür yoksa atlanır (günlükte `icerik_dogrula`).
- **Oyunlar ne yapmalı:** içerik türü olan oyun (`.claude/icerik.json` `tur`) yüklemeden önce `node <harness>/paketler/oyun/bin/icerik-dogrula.mjs .` ile temizle; yayında da doğrulama istiyorsa `yayin.json`'a `"icerik_dogrula": true`. `korumali-yukle`'de `--oyun <oyun-klasoru>` her zaman verilir.
- **yayinla: Render sunucu adımı** (kurucu 2 Aralık): yayin.json `render.servis` varsa Pages doğrulamasından sonra aynı işlemde kapıdan geçen commit Render'a yayınlanır ve `live` beklenir (15 dk); başarısızlık DURDU. Yarım işlem tablosunda `render` bileşeni. `--kuru` Render'a bağlanmaz. Sticky Ten'in autoDeploy'u kapatıldı (API + `render.yaml`). Ayrıntı `docs/YAYIN.md`.
- **goc-gonder kopyadan gönderim** (TOCTOU kapanışı): göçler geçici kopyaya (`supabase/` yapısı; `.temp` alınmaz) bir kez okunur; tarama, kapı içeriği ve `db push --workdir <kopya>` oradan; push öncesi kopya özetleri taramayla aynı olmalı; kopya her çıkışta silinir. Kapının koruma eşlemesi gerçek depo kökünden.
- **goc-gonder `test --prova <dosya…>`:** depoya girmemiş göçler yalnız teste, aynı kapı (ONAY ağacı prova yolunu ve gönderilen baytın blob'unu bağlar; bağlantı/junction reddi) ve yıkıcı tarama ile; canlıda reddedilir; sonra `migration repair --status reverted` ile test geçmişinden düşülür; günlükte `prova: true`.
- **ajan-kapisi:** K-7 tanım özeti CRLF→LF testi; zorunlu oyunda ONAY `model`'i tanımdaki `model:` ile uyuşmazsa uyarı; acil yol geri dönüş uyarısı (`zorunlu`→`gecis-bekliyor` sonrası yayın geçtiyse, her kapı çağrısında).
- **yayinla `--geri <commit>`:** commit daha önce zorunlu korumada ONAY'larla `yayinda` olduysa (olumlu kanıt; geçiş/geri/belge istisnası/kurucu onaylı yayın sayılmaz) kapı o commit'in ONAY'larını taban olmadan değerlendirir, yalnız tanım özeti kaymasını affeder (RED, kurulum, liste engeli kalır; kalan engel yalnız `--kurucu-onayi … --tur risk-kabul` ile); paket özeti aynı olmalı; günlükte `geri_donus: true`.
- **Oyunlar ne yapmalı:** acil yolla `gecis-bekliyor`'a alınan oyun yayından sonra `zorunlu`'ya döndürülür (kapı uyarır). Riskli göç önce `--prova` ile teste.
- **Oyunlar ne yapmalı:** Render'lı oyun (yalnız Sticky) sunucuyu artık yalnız `yayinla.mjs` ile yayınlar; main'e push sunucuyu değiştirmez.

## 0.30.4 (2 Aralık 2026)

Son inceleme ve kod doğrulaması (2 Aralık), kurucu "1.0'dan önce kapat". Ayrıntı `docs/YAYIN.md`.
- **Engelleyici listesi daraltılamaz:** kapı etkin listeyi harness paket listesi (`paketler/oyun/paket.json` → `engelleyici.json`) ∪ proje `.harness/engelleyici.json` olarak hesaplar; proje listesi yok/bozuksa paket listesi; paket listesi okunamazsa zorunlu oyunda kesin, geçişte uyarı. Kaynak `ajanKapisi.engelleyiciKaynak`.
- **Aynı kodda RED → ONAY:** gerçek RED'den sonra aynı ağaçta (defter farkı sayılmaz) gelen ONAY geçmez; kod değişmeli ya da `--kurucu-onayi … --tur yanlis-red` (başka tür geçmez). GEÇERSİZ ve ortam/kota RED'i sayılmaz.
- **Claude sürümü:** zorunlu oyunda ONAY'ın `claude_surum`'u harness duman kaydındaki başarılı sürümlerden değilse uyarı (engel değil).
- **Paket gizli taraması (yayinla):** service_role JWT, `sb_secret_`, PEM özel anahtar ve `~/.oyun-ortak/*.env` gizli değerleri (≥16, açık adlar ve enjekte edilen açık anahtarlar hariç) pakette → yayın durur; iletide değer yok (`gizli-ile.mjs` `paketGizliTara`).
- **Göç taraması:** WHERE'siz `UPDATE` ve `ALTER TABLE … ALTER COLUMN … TYPE` yıkıcı; yeniden tanım istisnası `DROP/ADD CONSTRAINT` (aynı tablo+ad), `MATERIALIZED VIEW`, `ALTER FUNCTION … RENAME` + aynı adla `CREATE`. Geçmiş 175 göçte yıkıcı dosya 19 → 15 (6 uyarıya indi, WHERE'siz UPDATE ile 2 yeni).
- **İçerik yükleme:** `icerik-yukle`/`korumali-yukle` kurucu onayı yayinla ile aynı: tek `islem` olayda ve günlük satırında, oyun kimliği (korumali-yukle önek değil), `karar_id` çakışırsa DURDU (önce yakalanmayan hata).
- **Oyunlar ne yapmalı:** aynı ağaçta RED aldıysan ajanı yeniden çağırmak yetmez, düzelt. Harness paket listesindeki ajanlar (oyun-qa, icerik-denetci, metin-okuyucu, puan-hakemi) artık her oyunda engelleyici.

## 0.30.3 (2 Aralık 2026)

- **ajan-kapisi:** hangi-ajan'a değişen satırlar geçirilir (harness v0.10.5 `fark` kuralları; ör. package.json'da yalnız oyun-ortak sürüm satırı puan-hakemi'ni çağırır). Eski harness'te etkisiz.

- **Göç kapısı: yıkıcı ifade taraması** (kurucu 2 Aralık, son inceleme kararı madde 1a): göç anında çalışan üst düzey DROP/TRUNCATE/DELETE FROM/RENAME (DO gövdesi dahil) canlıda durur, yalnız `--tur yikici-goc` (yeni tür, yalnız `goc-gonder`) geçer; testte uyarı. İşlev gövdesi ve cron argümanındakiler uyarı (`yikici_govde`); gövde yalnız olumlu kanıtla (fail-closed), aynı göçte çağrılan işlevin gövdesi yıkıcı. Aynı dosyada (POLICY/TRIGGER'da aynı tabloda) yeniden yaratılan işlev/politika/tetik/görünüm/dizin DROP'u uyarı. Push öncesi bekleyenler ve özetler yeniden denetlenir (TOCTOU).
- **Canlı göçten önce zorunlu yedek** (madde 1b): `scripts/yedek.sh canli`, başarısızsa göç durur; son yedek 30 dk içindeyse yeniden alınmaz.
- **Oyunlar ne yapmalı:** bir şey değişmez (göçler yalnız oyun-ortak'tan).


**Oyunlar ne yapmalı:** hiçbir şey; göç yalnız oyun-ortak oturumundan gider.
## v0.30.2 (2 Aralık 2026)

Fable doğrulaması (2 Aralık) bulguları:
- **Üretilmiş içerik bağı:** harness `icerik_ozet`'i `{yol: sha256}` nesnesi yazar; kapı artık nesnenin değerlerinde arar (eski düz dize de geçer). Kayıttaki `oyun` klasör adıdır (`koku-izi`), kapı oyun kimliğini (`koku`) verir: ikisi ve korunan listede kimliğin klasör adı kabul edilir. `korumali-yukle` çok dosyada her üretilmiş dosyanın sha'sını arar. Harness'in gerçek `icerikOzeti` çıktısıyla ortak test (harness yoksa harness'ten üretilmiş sabit örnek).
- **Korunan liste:** `sonipucu` (son-ipucu) eklendi; BG satırı (`sezgi`) adla işaretlendi, `gecis-bekliyor` (provada hub `zorunlu` yapar); `en_az` 0.10.0 (1.0 etiketinde 1.0.0); `_not` gerçek davranışla uyumlu (listede olmayan oyun engel).
- **Yarım işlem:** hedef kanıtı paket özetine bağlı: yayın kökünde `asyworks-paket.txt`, index.html'de `.css` de aranır; hedef paket önceki yayınla aynıysa `tamam` değil `yeniden`. `yayinda` satırında `kanit`.
- **Başlangıç bağı:** `zorunlu` oyunda `baslangic` alanı olmayan ya da `"yok"` olan ONAY eksik sayılır.
- **Oyunlar ne yapmalı:** bir şey değişmez. Zorunlu oyunda denetçiler harness 0.10.1+ ile (SubagentStart kancası etkin) çağrılmalı.

## v0.30.1 (1 Aralık 2026)

Güvenlik incelemesi (e2b1a77): belge istisnası yalnız yol desenine dayanıyordu; kökteki `.md` ya da `docs/*.md` derlemeye gömülebilir (`?raw`).
- Kapı, istisnayla atlanan ajanı `belge_istisnasi: true` ile işaretler; `yayinla` paket özetini aynı oyunun son yayınlanan paket özetiyle karşılaştırır. Farklıysa ya da önceki özet yoksa canlı yan etkiden önce durur (engelleyici ajanda engel, kurucu onayıyla geçilir; öbüründe uyarı).
- **Oyunlar ne yapmalı:** bir şey değişmez; belge değişikliği derleme çıktısını değiştiriyorsa oyun-qa ONAY'ı al.

## v0.30.0 (1 Aralık 2026)

İkinci inceleme (Fable + GPT) ve kurucu kararları. Ayrıntı `docs/YAYIN.md`.
- Göç kapısı fail-closed: `.harness/engelleyici.json` (guvenlik-denetcisi, puan-hakemi) depoda; yoksa/bozuksa göç durur, yalnız `--kurucu-onayi ... --tur kurulum-eksik` geçer.
- `yayin.json`'suz ve korunan listede olmayan klasör (oyun-ortak hariç) engel (kurucu onayıyla geçilebilir).
- `GEÇERSİZ` (her neden) önceki RED'i ezmez, sonraki olduğu ONAY'ı askıya alır, tek başına "kayıt yok".
- `zorunlu` oyunda `oyun`/`harness`/`tanim_sha` eksik ONAY geçersiz; `gecis-bekliyor`da uyarı.
- Tek kök: `hangi-ajan`, `agacOzeti` ve tanım özeti `harnessKokuBul` izinli kökünden (sabit kopya önce); ana depo köprüsü yalnız kök çözülemez ve oyun zorunlu değilse.
- `--ayar`: commit'te `yayin.json` varsa reddedilir.
- Yarım işlem karar tablosu (`tamam | yeniden | dur`, `--toparlandi <islem>`); `goc-gonder` uygulanmış göçü yinelemez (`goc-ilerleme`), `icerik-yukle` aynı özetle yüklemeyi atlar.
- Kilit devri `renameSync` ile atomik.
- Belge istisnası güvenlik düzeltmeli: yalnız kökteki `docs/**.md|.txt` ve kökteki `*.md`; kod uzantıları ve derleme dizinleri hiç belge değil.
- Taban yedeği: önceki yayın oyun kimliğiyle aranır; bulunamazsa bütün izlenen dosyalar (eski `~20` yedeği kalktı).
- Kurucu onayı tek kullanımlık karar kaydı: olayda `karar_id` (oyun + kanal + işlem + commit + tür); metin-tekrar reddi kalktı. `kurucuOnayiKullanimi` kaldırıldı.
- Üretilmiş içerik (`uretilmis:true`): icerik-denetci ONAY'ındaki `icerik_ozet` yüklenen içerikle eşleşmeli; yoksa engel (kurucu onayıyla geçilir).
- `_ortak/kelime/normal.mjs` `kelimeNormal` (NFC + tr-TR küçük harf; `derle.mjs` kullanır) ve testleri `scripts/kelime.test.mjs`.
- **Oyunlar ne yapmalı:** yeni oyun ilk yayından önce `korunan-oyunlar.json`'a eklenmeli (yoksa yayın durur). Harness 1.0'a geçen oyunda ONAY kayıtları `oyun`, `harness`, `tanim_sha` taşımalı. Üretilmiş içerik yükleyen oyun (Koku) icerik-denetci'yi içerik özetiyle çağırmalı. Kurucu geçişi her işlemde yeni karardır; metin tekrar kullanılabilir.

## v0.29.2 (1 Aralık 2026)

Güvenlik incelemesi (dec1dee): `yayin.json` kimliği klasör eşleşmesini ezemez.
- Kimlik yayınlanan commit'teki `yayin.json`'dan okunur (yoksa HEAD; çalışma ağacı değil).
- Kimlik ve kanonik klasör birlikte tutmalı: kimlik listede yok, kimliğin girdisi bu klasöre çözülmüyor ya da kimlik ile klasör farklı girdileri gösteriyorsa engel ve daha sıkı koruma (zorunlu > geçiş-bekliyor). Kimlik yoksa klasör eşleşmesi geçerli.
- **Oyunlar ne yapmalı:** bir şey değişmez; `yayin.json`'daki `oyun` listedeki kimlikle aynı kalmalı.

## v0.29.1 (1 Aralık 2026)

Güvenlik incelemesi (f7071ed):
- Korunan liste eşlemesi kararlı kimlikle: oyunun `yayin.json` `oyun` alanı ↔ listedeki `oyun`; yedekte iki taraf native realpath ile (8.3 kısa ad, bağlantı). `yayin.json`'u olup listede bulunmayan oyun artık engel (uyarı değil; kurucu onayıyla geçilebilir).
- `zorunlu` oyunda harness kökü oyun ayarından ya da kullanıcı pazar kaydından izinli bir köke çözülmeli: izin dışı yol ya da çözülemeyen kök `kesin`; sürüm ana depoya geri düşmez.
- **Oyunlar ne yapmalı:** yeni oyun ilk yayından önce `korunan-oyunlar.json`'a eklenir (yoksa yayın durur).

## v0.29.0 (1 Aralık 2026)

Harness 1.0 öncesi kapı sağlamlaştırması (kurucu 1 Aralık, GPT incelemesi; `harness/adaylar/2026-12-01-gpt-inceleme-karari.md` madde 2–4). Ayrıntı `docs/YAYIN.md`.
- Yeni `korunan-oyunlar.json` (kök): oyun, klasör, `koruma: zorunlu|gecis-bekliyor`, uyumlu harness aralığı; hepsi `gecis-bekliyor`. `zorunlu` oyunda kurulum eksik/bozuksa `yayinla`, `goc-gonder`, `icerik-yukle`, `korumali-yukle` ilk canlı yan etkiden önce durur (kapı `kesin`; kurucu onayıyla geçilmez). Liste okunamazsa engel.
- Kurucu onayı tek işlem ve tek oyunla sınırlı: aynı gerekçe başka oyun/commit için kullanıldıysa durur. Olayda `paket` ve `islem`; `yayinla` olayı paket özetinden sonra yazar.
- ONAY eskimesi: kayıttaki `oyun` eşleşmeli, `tanim_sha` harness'teki tanımla aynı olmalı (değilse "ONAY eskimiş"); bozuk/yarım satır yok sayılır; eski ağaçtaki geç tarama yeni hükmü ezmez (git ata ilişkisi); eski biçim kayıt uyarıyla geçerli.
- Güvenlik incelemesi (1 Aralık): harness kökü yalnız izin listesinden (`_ortak/harness`, `_ortak/harness-surum/<etiket>`); oyun ayarındaki ya da pazar kaydındaki başka yol uyarıyla yok sayılır. Engelleyici ajanın tanım dosyası bulunamazsa engel.
- Tek etkin yayın: oyun+ortam kilidi `~/.oyun-ortak/kilit/<oyun>-<ortam>.lock` (ölü pid / 2 saatten eski kilit uyarıyla alınır); yayın günlüğünde `islem`, `adimlar`, `onceki`, `hedef`, `canli_dogrulama`, canlı adımdan önce `tur:"yayin-ilerleme"` satırı. Yarım kalan önceki işlem varsa uyarı + canlı sayfa ve `supabase functions list` ile gerçek durum (`yarim_onceki`).
- Yeni `scripts/islem.mjs` (kilit, yarım işlem, canlı kanıt), testler `scripts/koruma.test.mjs`.
- **Oyunlar ne yapmalı:** bir şey değişmez (hepsi `gecis-bekliyor`). Harness 1.0 kurulan oyunun satırı `zorunlu` yapılır. Aynı kurucu onayı gerekçesini ikinci bir işlemde kullanma; her geçiş için yeni gerekçe yaz. Yeni oyun yayın öncesi listeye eklenir.

## v0.28.1 (1 Aralık 2026)

- `ajan-kapisi`/`yayinla`: test kapsamı kaybı uyarısı: son yayından bu commit'e silinen test dosyaları ve eklenen `.skip(`/`.only(`/`test.fixme` satırları ekranda ve yayın günlüğünde `kapsam_kaybi` (yayını durdurmaz). Gereken ajanları çıkaran diff `--no-renames` (ST-23: yeniden adlandırmada eski yol da değerlendirilir).
- `goc-gonder`: göç değişmezliği: günlükteki `tur:"goc"` satırlarının `dosyaOzet`'iyle (yeni alan, göç başına sha256) karşılaştırılır; gönderilmiş göç değiştiyse durur ("düzeltme yeni göçle"). Hata satırında yalnız uygulanmış göçler yazılır.
- `icerik-yukle`/`korumali-yukle` (güvenlik incelemesi): yüklenen dosya oyun deposunun içinde olmalı (bağlantıyla dışarı çıkan dahil), commit HEAD olmalı, izlenen dosyalarda ağaç temiz olmalı; izlenen dosya `git show <commit>:<yol>` ile okunur, izlenmeyen üretilmiş çıktı günlüğe `uretilmis:true`. Yüklenen bayt yalnız bu okumadan gelir.
- **Oyunlar ne yapmalı:** içerik yüklemeden önce commit'le; yükleme HEAD'den yapılır. Kaynak klasör oyun deposunun içinde olmalı.

## v0.28.0 (1 Aralık 2026)

Harness 1.0 onay–paket bağı ve kurucu onayı olay türleri (kurucu 1 Aralık; `harness/adaylar/2026-12-01-sablon-degerlendirme.md` madde 2 ve 1.0.x).
- `--kurucu-onayi "<neden>"` artık `--tur yanlis-red|risk-kabul|cita-degisikligi|kurulum-eksik` ister (`yayinla.mjs`, `goc-gonder.mjs`, `korumali-yukle.mjs`, `icerik-yukle.mjs`); tür yoksa durur ve seçenekleri yazar. Kapı geçilince olay `<oyun>/.harness/olaylar.jsonl`'e (yoksa yayın günlüğüne `sonuc:"olay"`), günlük satırına `kurucuOnayiTur`.
- `yayinla.mjs`: paket özeti Pages'e göndermeden hemen önce yeniden hesaplanır, farklıysa durur.
- `goc-gonder.mjs`: yayın günlüğüne `tur:"goc"` satırı (göç dosyalarının özeti, commit, `kirli`).
- `korumali-yukle.mjs`: `--oyun <oyun-klasoru>` zorunlu (`--commit` isteğe bağlı); icerik-denetci kapısı, yayın günlüğüne `tur:"icerik"` satırı.
- Yeni `scripts/icerik-yukle.mjs`: oyunların RPC ile günlük içerik yüklemesi için kapı + özet + günlük + RPC (`--parca`, `--kuru`). Ortak yardımcılar `scripts/onay-bagi.mjs`.
- `kalite-sayac.mjs`: hafta × oyun kurucu onayı türleri.
- **Oyunlar ne yapmalı:** `--kurucu-onayi` kullanırken `--tur` ekle. `korumali-yukle.mjs` çağrılarına `--oyun <klasör>` ekle. Kendi RPC yükleyicisi olan oyun (Koku `gunluk-yukle.ts --yukle`) yüklemeyi `icerik-yukle.mjs`'e bırakır (docs/YAYIN.md "Kapı dışı yüklemeler").

## v0.27.0 (30 Kasım 2026)

- `olcum`: `hataDinle(olcum, ek?)` (ST-2, kurucu 30 Kasım): yakalanmamış `error` ve `unhandledrejection` olaylarını `olcum.hata` ile gönderir. Ayıklama (e-posta, jeton, adres sorgusu), oturumda en çok 20 hata, aynı hata bir kez, ölçüm kapalıyken hiçbir şey gitmez: hepsi `hata` içinde. Dinleyicileri kaldıran işlev döner; `window` yoksa (Expo) bir şey yapmaz.
- `scripts/mobil-kontrol.mjs <oyun-klasoru>` (ST-3): Codemagic/TWA etiketini atmadan önce hedef API (Play asgarisi `ASGARI_HEDEF_API`, her Ağustos güncellenir), versionCode artışı (Codemagic otomatik ya da önceki `android-*`/`twa-*` etiketine göre), assetlinks paket adı ve parmak izi, TWA imza anahtarının yerinde ve makine dışı yedekte olup olmadığı (içerik okunmaz), iOS imza ve derleme numarası. DURDU varsa çıkış 1.
- **Oyunlar ne yapmalı:** elle `error`/`unhandledrejection` dinleyicisi olmayan oyun açılışta `hataDinle(olcum, () => ({ sayfa: sayfa() }))` çağırır (Halka'nın kendi dinleyicisi var, aynı işi yapar). Mobil etiketten önce hub ya da oyun oturumu `node <oyun-ortak>/scripts/mobil-kontrol.mjs .` koşar.

## v0.26.0 (30 Kasım 2026)

- **Göçler (hepsi canlıda):** 8680 alt lig altyapısı, süre kipi yüzdeliği, gün kapılı eşitlik (`siralama.ikincil_baslangic`), tabloda `ikincil` her durumda; 8690 gün başına tek skor; 8700/8710 `ayrinti.sira_degeri` (puandan ayrı sıra değeri); 8720 sezgi eşitlik başlangıcı; **8730 günün paketi (ORT-GUNPAKETI, ADIL_PUAN §0.3):** oyun başına `kesif` ve `yaris` lig birimi, Keşif günün paket puanları toplamı, Yarış grup içi süre yüzdeliği ortalaması, en iyi 5 gün, küçük grupta en az 1 terfi; 8740/8750 BG Yarış duvar saati ve 1 Aralık geçişi; 8760 BG Yarış ipucu duraklatma reddi kalktı.
- `siralama`: `liglerim()` (oyuncunun bu haftaki bütün lig birimleri tek çağrıda, `LigBirimi`); `lig({ alt })` paketli oyunda `'kesif' | 'yaris'` biriminin ligini döner. Sunucu `Deneme.guncelleme`.
- Alt oyun başına lig (ORT-ALTLIG, `bayraklar.altlig`) kurucu 30 Kasım kararıyla **kullanılmaz**; yerine günün paketi.
- **Oyunlar ne yapmalı:** paketi v0.26.0'a çek. Alt oyunlu oyun günün paketine geçerken (harness 1.0 sonrası, BG hariç) Lig sekmesi `lig({ alt: 'kesif' | 'yaris' })`, Ligler listesi `liglerim()`. Süre kipindeki birimde çözülmeyen skoru `cozulmedi` bayrağıyla yaz. Açılış ayarlarını (`gunluk_paket`, `siralama.ikincil_baslangic`) hub yazar.

## v0.25.2 (29 Kasım 2026)

- `siralama`: gönderim artık zaman aşımlı (`zamanAsimiMs`, varsayılan 15 sn; Koku bulgusu). Önceden askıda kalan bir istek kuyruğu kilitliyordu: sonraki bütün `bosalt` çağrıları aynı askıdaki isteğe bağlanıyordu (mobilde ağ değişimi, captive portal). Süre dolunca ağ hatası sayılır, kayıt kuyrukta kalır ve yeniden denenir.
- `bekleyenSayisi(kullanici?)`: verilen hesabın kayıtlarını sayar (başka hesabınki sayılmaz; O15).
- Göç 8670: El Bitir ligi açıldı (EB-9). `ISTEKLER` HK-33 (korumalı dosya adresi sürümle; sırada).
- **Oyunlar ne yapmalı:** paketi v0.25.2'ye çek. Kuyruk sayısını ekranda gösteren oyunlar `bekleyenSayisi(hesapKimligi)` kullansın. Kendi zaman aşımı sarmalayıcısı olan oyun (Koku) onu kaldırabilir.

## v0.25.1 (28 Kasım 2026)

- Sunucu yardımcısı (`@oyun/ortak-sunucu`): `SkorGirdisi.tur` ve `sira(tur)` artık `'alt'` kabul eder (göç 8570'te sunucu zaten kabul ediyordu; tip zorlaması gerekmez).
- Göçler: 8600 El Bitir eşitlik ortak (EB-8), 8610 `remzle.alt_gunluk` (RZ-7), 8630 `lig_durumu.esik` yükselme/düşme sırası (RZ-12), 8640 Remzle eşitlik ortak. El Bitir ligi (EB-9) kurucu kararına kadar `docs/bekleyen-gocler/`'de. Yerel sunucu testi 184/184.
- `LigDurumu.esik?: { yukselme, dusme }` (RZ-12): kapanış formülüyle, yalnız bu hafta oynayanlar sayılır.
- **Oyunlar ne yapmalı:** Remzle `dogrula-remzle/deno.json`'da `@oyun/ortak-sunucu`'yu v0.25.1'e çek, `"alt" as "gunluk"` zorlamasını kaldır.

## v0.25.0 (27 Kasım 2026)

- Arkadaş tablosu ve lig (ORT-ARK, ADIL_PUAN §0.3–0.4; göç 8570 test ve canlıda): `siralama.arkadasKodum()`, `arkadasEkle(kod)` (karşılıklı, en çok 100, dakikada 20), `arkadasCikar(profil)`, `arkadasTablosu(tur, donem)` (`tur`: gunluk, etkinlik, alt ya da `hafta` = haftalık lig puanı). Kalıcı hesap ve seçilmiş ad gerekir; misafir arkadaş ekleyemez.
- Lig grubu en çok 30 kişi (30'dan büyük ayarlar 30'a indi; yeni atamalardan geçerli). Benzer etkinlik eşleşmesi: önceki 7 günde 0–2 / 3–5 / 6–7 gün oynayanlar ayrı grupta (`ayarlar.lig.etkinlik_esles = false` kapatır). Terfi sınırında eşit puanlıların hepsi çıkar (testli).
- Alt oyun skoru (BG-12/RZ-9): `skor_yaz` `tur = 'alt'`, dönem `<gün>:<alt_id>[:<kip>]`. `siralama.lig({ alt })` aynı grubu yalnız o alt oyunun Keşif ya da kipsiz skorlarıyla sıralar; grup, kademe ve terfi değişmez. `tablo("alt", donem)` alt oyun günlük tablosu.
- Sahte Masası `sahte_deste_kirp` (SM-8, göç 8560); Beat Greedy davet ligi üyeleri arkadaş oldu (BG-15, göç 8580).
- **Oyunlar ne yapmalı:** dalga 4 C14'te genel günlük tablo yerine arkadaş tablosu ve lig göster; arkadaş kodu ekranı (kodu göster, kopyala, kodla ekle). Alt oyunlu oyunlar (BG, Remzle) alt skoru `tur: 'alt'` ile yazar, Lig sekmesinde `lig({ alt })` kullanır.

## v0.24.0 (26 Kasım 2026)

- Yeni alt yol `@oyun/ortak/his` (kurucu 26 Kasım; OYUN_DENETIMI A32–A35): `esne`, `titre`, `dalga`, `hisVer` (ses, görüntü ve titreşim aynı karede), `parcacik` (tek canvas, havuz), `hisAyarla` (oyunun süre/eğri token'ları ve oyun içi "Hareketi azalt"), `hareketAzaltildi`. Yalnız `transform`/`opacity`, Web Animations API, kütüphane yok. Hareket azaltmada animasyon yerine `his-dogru`/`his-hata` sınıfı kısa süre eklenir; oyun bu sınıflara çerçeve ya da ton verir.
- **Oyunlar ne yapmalı:** zorunlu değil. Bir sonraki büyük sürümde his tablosunu (A32) yazarken kendi animasyon kodunun yerine bu modülü kullanabilir; `hisAyarla`'ya kendi token'larını verir, `his-dogru`/`his-hata` sınıflarına stil yazar.

## v0.23.7 (26 Kasım 2026)

- KY-7: `@oyun/ortak/bayrak` `asgari_surum` alanını artık saklıyor ve geri veriyor (`Bayraklar` türüne eklendi); önceden `temizle()` bu alanı düşürüyordu.
- **Oyunlar ne yapmalı:** sıradaki işleriyle v0.23.7'ye geçsin. Kayan Yük taze yanıttan okuduğu geçici çözümü kaldırabilir. Öbür oyunlar için değişiklik yok.

## v0.23.6 (26 Kasım 2026)

- KK-7: `hesap.cikis()` ağ yokken oturumu cihazda bırakıyordu (sunucu iptali düşünce auth-js oturumu silmez). Artık hata dönerse `signOut({ scope: "local" })` ile bu cihazdan silinir.
- **Oyunlar ne yapmalı:** sıradaki işleriyle v0.23.6'ya geçsin. Kelime Köprüsü kendi `cikisYap` içindeki geçici `scope: 'local'` satırını kaldırsın. Öbür oyunlar için değişiklik yok.

## v0.23.5 (25 Kasım 2026)

- KY-3: yeni alt yol `@oyun/ortak/bayrak`. Kapı ve Kayan'ın elle kopyaladığı saklı bayrak modülü artık pakette: `bayrakDeposu(depo, oyunId, { varsayilanKapali?, eskiAnahtar? })` → `ilkBayraklar(id)`, `cevapKaydet(istekId, simdi[], ham)`, `bilinmeyen()`; ayrıca `kimlikUyar`, `yerelDepo`, `CEVRIMICI_OZELLIKLER`. Kayıtlar `{ sahip, b }` (O30, ÖG-61); anahtarlar `<oyunId>:bayraklar:genel|hesap`, oyunların bugünkü anahtarlarıyla aynı.
- **Oyunlar ne yapmalı:** Kapı ve Kayan kendi `bayrak.ts` kopyalarını bu modüle bağlasın (sıradaki işleriyle). Kapı `eskiAnahtar: "kapi:bayraklar"` versin; `rotaKalir` ve `bekleyenAcilis` oyunda kalır. Öbür oyunlar için değişiklik yok.

## v0.23.4 (25 Kasım 2026)

PR #1 ultrareview bulguları (7/7):
- Sıralama: kalıcı hesabın süresi dolmuş anahtarıyla çevrimdışı gönderilen skor, ağ dönünce o hesapla gider. Önceden kayıt sahipsiz kalıyor, 7 gün sonra sessizce düşüyordu.
- Hesap: süresi dolan web devir kaydı, girişten vazgeçip misafir kalan oyuncuya ya da başka hesaba "devir başarısız" göstermez.
- `birlestir`: sunucunun `hesap_degisti` reddi de `KayitHatasi("hesap_degisti")` olarak gelir.
- Betikler: yayinla.mjs bir günden eski çalışma klasörlerini siler; haftalık rapor ve yapı denetimi CLI'nin iki JSON biçimini okur.
- **Oyunlar ne yapmalı:** `#v0.23.4`'e geçin. API değişmedi, `sunucu/` değişmedi (`--islev` gerekmez).

## v0.23.3 (25 Kasım 2026)

- KZ-1: bulut kaydı hataları `KayitHatasi` (`kod`: kayit_cakisma | hesap_degisti | kayit_hesapli_yok). `message` aynı; eski yakalayıcılar bozulmaz.
- **Oyunlar ne yapmalı:** `birlestir` çağrısını yakalayın; `e instanceof KayitHatasi` ile koda bakın (Koz bunu yakalamıyordu, yakalanmamış söz reddi oluşuyordu).

## v0.23.2 (25 Kasım 2026)

- Göç 8460 (D03 sunucu makbuzu): devir yapılıp yanıt kaybolursa aynı hesap aynı kodla yeniden çağırınca aynı sonuç döner (ikinci devir yok). Başka hesap için kod geçersiz. İstemcide değişiklik gerekmez.

## v0.23.1 (25 Kasım 2026)

- Skor kuyruğu: 7 günden eski ve gönderilemeyen kayıt (sahibi dönmeyen ya da kalıcı hesapta bekleyen misafir kaydı) kuyruktan düşer.
- Göç 8450 (D08): ödeme hakkı mağaza işlemine bağlı. Eşzamanlı aynı olay tek kez işlenir. Eski alımın gecikmiş iadesi yeni alıma dokunmaz (`eski_islem`). İadesi önce gelen işlem hak vermez (`iade_edilmis`).
- **Oyunlar ne yapmalı:** bir şey gerekmez; v0.23.0 ile birlikte bir sonraki işte geçin.

## v0.23.0 (25 Kasım 2026)

Codex incelemesi (D02, D03, D09, MD-24) ve Opus 5.5 uygulaması.
- `kayitDeposu().birlestir(yerel, fn, { kim })` hesap doğrulamalı işlevlerle çalışır (göç 8440: `kayit_oku_hesapli`, `kayit_yaz_hesapli`). Oturum iki istek arasında başka hesaba geçerse `hesap_degisti` fırlatır; başka hesabın kaydı okunmaz ve yazılmaz. Göç uygulanmamışsa `kayit_hesapli_yok` fırlatır; eski işlevlere düşmez.
- Skor kuyruğu (D02): her kayıt gönderen hesaba bağlanır ve yalnız o hesabın jetonuyla gider. Misafir kaydı kalıcı hesaba gitmez.
- Web devri (D03): devir kaydı geçici hatada silinmez, aynı hesapta yeniden denenir. 30 dakika sonra düşer. Aynı anda gelen çağrılar tek devri paylaşır.
- Ölçüm (D09): parti 60 KB'ı aşmaz (`keepalive` sınırı). Sığmayan olay kuyruktan düşer. İzin kapatılıp açılınca eski yanıt yeni kuyruğa dokunmaz.
- Yayın betiği: paket SHA-256, tam commit ve dağıtım kimliği günlüğe yazılır; kilitli npm/pnpm kurulumu. Yedek betiği: hazırlık dizini, doğrulama, atomik yayımlama ve yalnız geçerli yedeklerin rotasyonu. Günlük görev Docker kapalıysa açar.
- **Oyunlar ne yapmalı:** `birlestir` çağrısında `kim` veriyorsanız (MD-24) bu sürüme geçin. Davranış değişikliği yoktur; yalnız sunucu da hesabı doğrular.

## v0.22.3 (22 Kasım 2026)

- ortak-sunucu `c.testciMi()`: testçiye özel örnek içerik için.
- **Oyunlar ne yapmalı:** testçide her oyun tipinden en az bir örnek (günlük, örnek etkinlik, örnek turnuva, örnek lig görünümü, örnek düello); `docs/ONIZLEME.md` "Testçi örnekleri".

## v0.22.2 (22 Kasım 2026)

- `hesap.oyunBayraklari()` (göç 8310): oturumsuz ziyaretçi için oyunun halka açık bayrakları (önizleme, kapali, yayin_tarihi). Testçi bilgisi yine `acilis()`'te.
- Göç 8300: testçiye yayından sonra da `testci: true`.
- **Oyunlar ne yapmalı:** oturum yokken açılışta `oyunBayraklari()`, oturum varken `acilis().bayraklar`; bütün seviyeleri yalnız `testci`'ye bağla.

## v0.22.1 (22 Kasım 2026)

- Yayın tarihi (göç 8290): `ayarlar.yayin_tarihi`; `Acilis.bayraklar.yayin_tarihi` herkese döner.
- **Oyunlar ne yapmalı:** "Gün N", arşivin başı ve etkinlik takvimi `yayin_tarihi`'nden hesaplansın; günlük yükleyici başlangıç tarihi alsın (`docs/ONIZLEME.md`).

## v0.22.0 (22 Kasım 2026)

- Yayın öncesi önizleme (göç 8280, `docs/ONIZLEME.md`):
  - `ortak.oyunlar.ayarlar.yayin` (`onizleme` | `acik`) ve `ortak.testciler`.
  - `Acilis.bayraklar`: `onizleme` ve `testci`; testçi değilse `kapali` içine gunluk, lig, etkinlik, siralama, duello eklenir.
  - ortak-sunucu `c.ozellikAcik(ad)`.
  - `scripts/yayin-temizligi.ts` (yayın günü).
- **Oyunlar ne yapmalı:** vitrin seviyelerini işaretle (boyut kurucu onayıyla); `kapali` özelliği hiç göstermeden gizle; testçide bütün seviyeleri aç; `dogrula` içinde `c.ozellikAcik` sor; hazır olunca oyun-ortak oturumuna "önizlemeye alınabilir" yaz.

## v0.21.2 (20 Kasım 2026)

- `Acilis.bayraklar`: sunucu kontrollü bayraklar (`ortak.oyunlar.ayarlar.bayraklar`). Öneri: `kapali` (özellik listesi), `asgari_surum` ve `duyuru`. Göç 6800; `halka_gonderim_verisi` de döndürür (göç 7000).
- İşletim (göç 6800/6900):
  - `ortak.isletim_durumu()` (servis rolü ve salt okunur rol).
  - Yönetim kaydı.
  - Açılmış bulmaca koruması.
  - Haftalık ödül işleri 03:05 ve 03:15 İstanbul.
- Betikler: `scripts/yedek.sh` (yedek), `scripts/saglik.ts` (sağlık). Belge: `docs/ISLETIM.md`.

## v0.21.1 (19 Kasım 2026)

- `hesap.idTokenIleGir`: captcha jetonu artık istenmiyor.
  - Supabase kimlik jetonuyla girişte captcha denetlemiyor; test projesinde captcha açıkken sınandı, jetonsuz istek doğrudan kimlik jetonu doğrulamasına gidiyor.
  - Jeton beklemek, Turnstile hazır değilken ilk Google/Apple girişini düşürüyordu (kurucunun telefon denemesi).
  - Güvenliği Google ve Apple'ın imzalı jetonu sağlar. Anonim giriş ve e-posta kodu captcha istemeye devam eder.

### Oyunlar ne yapmalı

- v0.21.1'e geçin. Beat Greedy ve Sticky (v0.17.0) da geçmeli; yoksa captcha açıkken ilk Google girişi aynı şekilde düşebilir.

## v0.21.0 (19 Kasım 2026)

İstek sayısı ve ölçek (kurucu 19 Kasım: "verimsiz kısımları düzeltelim", "aynı mantığı başka yerlere de uygula").

- **`hesap.acilis()`** (göç 20261120006500): açılışta tek istek. `ben` ile aynı işi yapar ve şunları döndürür:
  - Sürüm damgaları: `profil`, `oduller`, `haklar`, `kayit`.
  - Oyunda lig varsa lig durumu (`lig`).

  Cihazdaki kopyanın damgası aynıysa o bilgi istenmez. Profil damgası lig ve turnuva sırasını kapsamaz, gün değişince değişir.
- **`bulutKaydi().birlestir`:** son okunan ya da yazılan kayıt bu hesap için bellekte tutulur, yazma okumadan denenir. Sürüm tutmazsa (başka cihaz yazdı) okunup yeniden birleştirilir; veri kaybı yok. `acilis()` bulut damgası farklıysa bellek düşer.
- **`ben`:** `son_gorulme` saatte en çok bir kez yazılır.
- **Sunucu:**
  - Edge kullanıcı ve oyun hız sınırı tek istek (`istek_siniri`).
  - `skor_yaz` yeni ve tekrar yanıtında sırayı döndürür (`c.sira()` ayrı istek atmaz).
  - `halka_gonderim_verisi` (göç 6400).
- **Sıralama indeksli (göç 6100/6200):** 10.000 skorda oyuncu sırası 26'dan 6 ms'ye iner. Sonuçlar eskisiyle birebir aynı.
- **Güvenlik:** `run_id` kullanıcıya bağlı (5800). Sıralama, Sticky sıralaması ve profil hız sınırı yalnız `cf-connecting-ip` ile (5800–6000). Sticky dönem başlangıcı yalnız servis rolünden (6000).
- Nabız 30 sn için ipucu duraklatma eşiği 45 sn (6300).
- `cron.job_run_details` 7 günden eskisi her gece silinir.

### Oyunlar ne yapmalı

- Açılışta `ben`, `odullerim`, `lig_durumu`, `kayit_oku` yerine `hesap.acilis()` çağırın. Damgaları hesap kimliğine göre cihazda saklayın; yalnız damgası değişeni isteyin.
- Önbelleği hesaba göre ayırın: çıkışta ya da hesap değişince başka hesabın verisi görünmesin.
- `dogrula-<oyun>`: `skor_yaz` yanıtında `sira` var. Yeni durum `run_id` (başkasının runId'si) skor yazmaz; yeni runId ile bir kez yeniden gönderin.

## v0.20.0 (19 Kasım 2026)

- **Güvenlik (göç 20261120005600):**
  - Süre: 90 sn'ye kadar nabız aralığı tam sayılır. Durdurulmuş aralık ve daha uzun boşluk `durak_ms`'e yazılır.
  - Duraklatma etkin süreyi ve 2 dakikayı aşarsa skor `nabiz_boslugu` bayrağı alır. Bayraklı skor tabloda kalır, sıra ödülüne ve lig puanına girmez.
  - `sunucu/sure.ts`: `aktifSureMs` artık tavansız; yeni `nabizBoslugu`. Beat Greedy'de aynı kural geçerli.
  - Halka'da anlam ve kilit ipucu ile bugünün ve turnuvanın kontrolü yalnız kalıcı hesaba açık.
  - Başkasının profilinde istemcinin yazdığı `rozet-…` ödülleri görünmez.
  - `kayit_yaz` dakikada 30. Beat Greedy ligleri doğrudan UPDATE ile değiştirilemez.
- **Lig:** o hafta günlük skoru olan oyuncu puanı 0 da olsa sıraya girer.
- **Yük (göç 20261120005700):**
  - Halka kontrolü nabız da sayar.
  - `nabizBaslat(...)` dönen işlevde `dokundu()` var: son aralıkta nabız sayan başka istek gittiyse döngü nabız göndermez.

### Oyunlar ne yapmalı

- Nabız sayan istekten (Halka: başarılı kontrol) sonra `dokundu()` çağırın. Çağırmayan oyunda davranış aynı kalır.
- `kayit_yaz` dakikada 30'u aşarsa `cok_istek` (54000) döner; sessizce bekleyip yeniden deneyin.
- `dogrula-<oyun>` deneme kaydından `durak_ms`'i okur ve `nabizBoslugu` true ise skora `nabiz_boslugu` bayrağı yazar.

## v0.19.1 (18 Kasım 2026)

- `Profil.gunluk` alanına üç sayı eklendi:
  - `simdiki_seri`: bugün ya da dün biten ardışık gün sayısı.
  - `hedef_sure`: süresi o günün hedefini aşmayan gün sayısı.
  - `hedef_hamle`: hamlesi o günün hedefini aşmayan gün sayısı.
  Hedef sayılarına yalnız puan sürümü 4 ve sonrasındaki günler girer.
- Sunucu: 90 günlük saklama işi skor ayrıntısını tamamen silmez. `puan_surumu`, `sure`, `hamle`, `hedef_sure` ve `hedef_hamle` kalır, sayılar zamanla düşmez. Göç 20261120005500.

### Oyunlar ne yapmalı

- Hedef sayılarını kullanacak oyunun `dogrula-<oyun>` fonksiyonu skor ayrıntısına `sure`, `hamle`, `hedef_sure`, `hedef_hamle` ve `puan_surumu` yazmalıdır. Halka 8350f32'den beri yazıyor.

## v0.19.0 (18 Kasım 2026)

- **Oyuncu profili** (Halka isteği):
  - `siralama.profil(id)` profili döndürür; girişsiz de çağrılabilir, dakikada 30 istek.
  - `siralama.profilAyari({ gizli?, desen? })` girişli oyuncunun kendi ayarıdır. Misafir kaydedemez (`misafir`), misafirin profili de dönmez.
  - Tablo satırları (`Satir.profil`) ve lig üyeleri rastgele profil kimliği taşır; kullanıcı kimliği dışarı çıkmaz.
  - Gizli profilde yalnız ad görünür.
- `LigDurumu.uyeler[].ikincil`: lig eşitliğinde kullanılan ham değer. Birimi oyuna aittir; Halka v4'te süre×1000+hamle.
- `Tablo.kapandi`: dönemin sıra ödülü yazıldıysa (kapanış işi çalıştıysa) true.
- Sunucu göçleri 20261120004800–20261120005400 test ve canlıda.

### Oyunlar ne yapmalı

- Profil göstermeyen oyun için bir şey gerekmez.
- Profil gösteren oyun gizlilik metnine şu cümleyi ekler: "Sıralamaya giren oyuncuların adı, ligi, rozetleri ve oyun istatistikleri diğer oyunculara görünür. Ayarlar'dan kapatılabilir."

## v0.18.1 (17 Kasım 2026)

- `olcum.hata` iletiden e-posta adreslerini, uzun jetonları ve adreslerin `?…`/`#…` kısmını ayıklar (OAuth dönüşü `#access_token` taşır). Yığın çerçevelerinde dosya adının sorgu kısmı atılır. İleti en çok 300 karakter.

### Oyunlar ne yapmalı

- Bir şey gerekmez; v0.18.0 kullanan sürüm v0.18.1'e geçer.

## v0.18.0 (17 Kasım 2026)

- Hata takibi (OL-4): `olcum.hata(e, ozellik?)` hatayı PostHog `$exception` biçiminde gönderir. PostHog "Error tracking" ekranında hatalar gruplanır. Yığın çerçevelere çözülür (Chrome, Firefox, Safari). Aynı ileti oturumda bir kez gider, oturumda en çok 20 hata gider. Ölçüm kapalıysa hiçbir hata gitmez. Elle yakalanan hatada `{ elle: true }` verilir.
- Source map PostHog'a yüklenmez, çünkü kişisel API anahtarı ister. Derleme `sourcemap: "hidden"` olur, haritalar yerelde sürüm sürüm saklanır, yığın gerektiğinde yerelde çözülür.

### Oyunlar ne yapmalı

- `window` `error` ve `unhandledrejection` dinleyicilerinde `olay("hata", …)` yerine ya da yanında `olcum.hata(e.error ?? e.reason, { sayfa })` çağrılır. `hata` olayı listede kalır, çalışan kod kırılmaz.
- Derlemede `build.sourcemap: "hidden"` kullanılır. `.map` dosyaları Pages'e yüklenmez; her sürümün haritaları depo dışında saklanır (Halka c537892 örnek).

## v0.17.0 (17 Kasım 2026)

- Bot koruması hazırlığı (OL-9, Cloudflare Turnstile; kurucu 17 Kasım): `hesapBaslat`, `siralamaBaslat` ve `odemeBaslat` ayarlarına `captcha?: () => Promise<string>`. Verilirse anonim giriş, e-posta kodu ve kimlik jetonuyla giriş isteğine `captchaToken` eklenir; her çağrıda yeni jeton istenir. Verilmezse davranış aynı.
- Sunucuda captcha henüz kapalı. Dört oyun sağlayıcıyı verip yayınlayınca önce test bulutunda, sonra canlıda açılacak. Açılınca sağlayıcısız sürüm e-posta koduyla ve misafir olarak giriş yapamaz; Google ve Apple yönlendirmeli giriş etkilenmez.

### Oyunlar ne yapmalı

- Bütün oyunlar: görünmez Turnstile ile jeton üreten bir işlev yazıp aynı işlevi `hesapBaslat`, `siralamaBaslat` ve (varsa) `odemeBaslat`'a `captcha` olarak verir. Site anahtarı açıktır, oyunun ayarında durabilir; gizli anahtar yalnız Supabase'te. Gizlilik metnine Cloudflare Turnstile satırı eklenir.
- Geçişi bitirip yayınlayınca oyun-ortak'a bildirir. Captcha ancak dördü de hazır olunca açılır.

## v0.16.3 (17 Kasım 2026)

- `odeme`: hak önbelleği hesaba bağlı (ÖG-1, O15). Önbellek sahibini (`k`) yazar; oturumdaki hesap başkasıysa önbellek okunmaz, A'nın paketi aynı cihazda B'ye açık görünmez. Oturum bilinmiyorsa (ağsız, süresi dolmuş) önbellek olduğu gibi kalır (ÖG-4). Sahipsiz eski önbellek ilk yenilemede sahiplenir.
- Sunucu: `ortak.sakli_ad` (SA-1, göç `20261120004500`).
- Ortak kural: oyunlardan öğrenilenler `_ortak/OGRENILENLER.md`'de toplanır; denetime O16 (bulut kaydı dayanıklılığı) ve O17 (ağ ve gecikme) eklendi.

### Oyunlar ne yapmalı

- Ödemeli oyun: paket güncellemesi yeter.
- Herkes: `_ortak/OGRENILENLER.md`'yi okuyup O16 ve O17'yi kendi denetiminde doldurur.

## v0.16.2 (17 Kasım 2026)

- `siralama`: `SiralamaAyari.sonuc` geri çağrısı her gönderim sonucu için çağrılır: `gonder`'in kendisi, onunla giden kuyruktaki öncekiler ve `bosalt` ile gidenler (GC-1). Süren bir boşaltmaya denk gelen `gonder` artık bir tur daha deneyip kendi sonucunu döndürür (önceden `bekliyor: true` dönüp sonraki boşaltmayı bekliyordu).
- `hesap.bulutKaydi().birlestir`: birleşim buluttakiyle aynıysa `kayit_yaz` çağrılmaz (GC-2). Anahtar sırası ve `undefined` alanlar fark sayılmaz (`ayniJson`).
- Sunucu: silinen hesabın ad kilidi (AD-1, göç `20261120004300`, `20261120004400`). Silmede kilit sürüyorsa ad saklanır, yeniden açınca geri gelir, kilit sürerken başkasına verilmez.

### Oyunlar ne yapmalı

- Halka: `gonder`'den önce `bosalt` çağırma geçici çözümü yerine `sonuc` geri çağrısı kullanılabilir.
- Beat Greedy: profil açılışında `ad_bekle` gelebilir (yapıldı, 93d89c0).

## v0.16.1 (16 Kasım 2026)

- `siralama` gönderim kuyruğu hesaba bağlı (O15, Halka'nın bulgusu): her öğe gönderen hesabın kimliğini taşır. Başka hesabın oturumu açıkken o öğe gönderilmez, kuyrukta bekler, sahibi dönünce gider. Kimliksiz eski öğeler eskisi gibi gider. Silinen hesabın öğeleri gitmez, kuyruk sınırı (50) içinde kalır.
- Halka: `halka_dogrula_bulmaca` ve `halka_dogrula_turnuva` `kilit_sirasi`'nı da döndürür (göç `20261120004200`, kilit hamlesi denetimi).

### Oyunlar ne yapmalı

- Kuyruğu paketten kullanan oyun: sürümü yükselt, başka değişiklik gerekmez.

## v0.16.0 (16 Kasım 2026)

- Hesaplar cihazda ayrı (O15, Halka Kelime'nin çözümünden): `kayit` paketine `sahipDenetle`, `hesapDegistir`, `sahipOku`. `<oyun>:sahip` cihazdaki ilerlemenin sahibi (misafirde "", kural öncesi kurulumda null). Hesap değişince verilen anahtarlar (ve `:yedek`, `:bozuk` eşleri) eski hesabın cihazdaki yedeğine (`<oyun>:hesap:<kimlik>`) taşınır, giren hesabın yedeği geri gelir. Misafirinki katılır (`birlestir`). Silmede `yedekle: false`. Yarıda kesilen geçiş yeniden çağrıda tamamlanır.
- Halka: anlam ipucu sunucuda 2 hakla sınırlı, günlük sıralamada eşitlik ikincil (göç `20261120004000`). Anlam ipucu oyuncunun çerçevesinde (göç `20261120004100`, `halka.cerceve`, `halka.dilim_oku`; `kilit_sec` davranışı aynı).

### Oyunlar ne yapmalı

- Girişi olan her oyun: O15'e uy. Açılışta ve her oturum değişiminde `sahipDenetle`, çıkışta ve silmede `hesapDegistir`. Önce açık oyunu kaydedip kapat ve eşitlemeyi durdur, sonra sayfayı yeniden aç. Çıkışta kayıtları düz silen kod (ör. "yerelTemizle") kalkar.
- Halka: kendi çözümü O15'e uyuyor. Pakete geçmek isteğe bağlı.

## v0.15.7 (16 Kasım 2026)

- Metin kuralı (kurucu): ayraç olarak orta nokta (·) yok, noktalı virgül gerçekten gerekmedikçe yok (ARAYUZ_KURALLARI §5, denetimde M1). `AD_METINLERI.{tr,en}.kural` noktalı virgülsüz. Site başlıkları ve yasal metinler buna göre.

## v0.15.6 (16 Kasım 2026)

- Güvenlik (durdur nabzı): teslimde `durdu` yok sayılır; durmuş denemede teslim de son aralığı en çok 15 sn sayar (hileli istemci durdurup teslim ederek son aralığı sıfırlayamaz). İlk nabız denemeyi durmuş açamaz. `aktifSureMs` `durdu`ya bakmaz. Göç `20261120003900`.

### Oyunlar ne yapmalı

- Halka: kural.ts'teki "durdu ise yalnız aktif_ms" dalını kaldır; süre her zaman `aktifSureMs(d, simdi) ?? duvar saati`.

## v0.15.5 (16 Kasım 2026)

- Düzeltme (duraklatma cezası): duraklatıp dönen oyuncunun ilk nabzı aradaki süreden en çok 15 sn ekliyordu. Artık durdur nabzı var: `ortak.nabiz(oyun, anahtar, p_durdur)` ve `sezgi.nabiz(deneme, p_durdur)`; durdur o ana kadarki süreyi sayar ve sayacı durdurur, devam süre eklemeden başlatır. `durdu` sütunu (ortak.denemeler, sezgi.attempts); durmuş denemede ipucu yok (Halka ve Beat Greedy); bitirmede süre aktif_ms. Göç `20261120003800`.
- `siralama`: `nabiz(anahtar, durdur?)`; `nabizBaslat`'ın durdurucusu ve sayfa gizlenmesi durdur nabzı gönderir.
- `sunucu`: `aktifSureMs` `durdu`yu bilir; `Deneme.durdu`.

### Oyunlar ne yapmalı

- Halka: paketi 0.15.5'e çek; dogrula-halka deneme okumasına `durdu` sütununu ekle (aktifSureMs'e gider).
- Beat Greedy: duraklatınca ve arka plana geçince `sezgi.nabiz(deneme, true)`; Devam et'te `p_durdur` vermeden nabız.

## v0.15.4 (16 Kasım 2026)

- Sunucu (Beat Greedy, SÜ-BG; ADIL_PUAN §6): `sezgi.attempts.aktif_ms`, `son_nabiz`; `sezgi.nabiz(p_attempt)` (yalnız kendi açık denemesi; ilk nabız sayacı başlatır, sonraki her nabız en çok 15 sn ekler). `finish_attempt_tx` nabız geldiyse aktif süreyi, gelmediyse duvar saatini yazar. `count_hint` duraklatılmış denemede `duraklatildi`. Göç `20261120003700`.

## v0.15.3 (16 Kasım 2026)

- Sunucu (Halka): duraklatılmış denemede ipucu yok. `halka.ipucu_ver` nabızlı denemede son nabız 15 sn'den eskiyse `duraklatildi` hatası verir, ipucu yazılmaz; nabızsız denemede davranış aynı (kurucu). Göç `20261120003600`.

## v0.15.2 (16 Kasım 2026)

- Duraklatılabilir sıralama süresi (Halka isteği; kurucu: "Duraklatmaya izin verilsin"): `ortak.denemeler.aktif_ms`, `son_nabiz`; `ortak.nabiz(oyun, anahtar)` (ilk nabız denemeyi açar; her nabız önceki nabızdan bu yana geçen süreyi, en çok 15 sn, ekler; bitmiş denemede durur). Göç `20261120003500`.
- `siralama`: `nabiz(anahtar)`, `nabizBaslat(anahtar, aralikMs = 10000)` (sayfa gizliyken göndermez; dönen işlev döngüyü durdurur).
- `sunucu`: `aktifSureMs(deneme, simdi)` (nabız yoksa null, oyun duvar saatini yedek kullanır); `Deneme`'ye `aktif_ms`, `son_nabiz`.

### Oyunlar ne yapmalı

- Halka: Başla/Devam'da `nabizBaslat(denemeAnahtari)`, duraklatınca ve bitince durdur; dogrula-halka süreyi `aktifSureMs(deneme, simdi) ?? duvar saati` ile alır. Duraklayınca tahta gizlenir.

## v0.15.1 (16 Kasım 2026)

- Sunucu (bildirim): `ortak.bildirim_anahtarlari.konular` (oyuncunun açtığı konular, ör. `takip`, `bekleyen`); `bildirim_anahtari_yaz(..., p_konular text[] default null)` (null var olanı korur). `ortak.bildirim_hakki_al(oyun, konu, kullanicilar uuid[])`: konu başına alıcı başına günde bir hak, sunucu yeniden başlasa da (yalnız servis rolü). Göç `20261120003300`.
- Kural: oyuncunun kendi açtığı fırsat bildirimi (Sticky "Biri masada bekliyor") haftalık ek sınırına girmez; günde en çok 1, 10:00–23:00, varsayılan kapalı, adsız (kurucu).

### Oyunlar ne yapmalı

- Sticky Ten: tercih açılınca anahtar `p_konular`'a `bekleyen` eklenerek yazılır; sunucu alıcıları `konular @> '{bekleyen}'` ile seçer, göndermeden önce `bildirim_hakki_al` ile günlük hakkı düşer.

## v0.15.0 (16 Kasım 2026)

- **Kırıcı (kural ve Beat Greedy sunucusu):** puan ölçeği 0–100 tamsayı (ADIL_PUAN §1; önceki 0–5 × 20, yuvarlanmış; kurucu, hemen geçerli). `sezgi.record_level` seviye puanını 0–100 tamsayı ister (ondalıklı ya da aralık dışı `bad_puan`); `board_levels.master3` = puanı 100 olan seviye sayısı. Göç `20261120003400`.

### Oyunlar ne yapmalı

- Halka ve Beat Greedy: puan işlevi 0–100 tamsayı döndürür (0–5 × 20, yuvarla, 0–100'e kırp); hedeften hızlı çözenlerin farkı `ikincil`'e (süre) geçer. Döküm kalemleri, tablolar, lig ve rozet eşikleri tamsayı ve 20 katı. Beat Greedy: göç canlıya submit_level/submit_attempt yeni motorla birlikte girer (eski submit_level 0–5 ondalık gönderir, reddedilir).

## v0.14.6 (16 Kasım 2026)

- Sunucu (Beat Greedy, PU-7 g): `sezgi.my_daily_stats()` puan v1 alanları: `avg_puan`, `recent_puan` (14 gün), `games[oyun].avg_puan`; eski alanlar aynen. Göç `20261120003200`.

## v0.14.5 (16 Kasım 2026)

- Sunucu (Sticky Ten, ST-10 düzeltmesi; güvenlik incelemesi): "bu oyundan sil" puanlı oyun kaydını silmez, yalnız oyuncunun satırını çıkarır; aynı oyun kimliği yeniden gelirse öbür oyunculara ikinci kez yazılmaz. Göç `20261120003100`.

## v0.14.4 (16 Kasım 2026)

- Sunucu (Sticky Ten, ST-10): `sticky.puanli_sonuc_yaz(p_oyun uuid, p_gun text, p_oyuncular jsonb [{kullanici, delta}], p_ikililer text[])`: puanlı oyunun rating parçaları tek işlemde, oyun kimliğiyle bir kez; tekrar çağrı ilk sonucu `tekrar: true` ile döner. Yalnız servis rolü. `rating_log.oyun` sütunu.
- Sunucu (Sticky Ten, ST-11): `sticky.siralama` ve `haftalik_odul` eşitlikte değer, oyun sayısı, sonra ad.
- Göç `20261120003000`.

### Oyunlar ne yapmalı

- Sticky Ten: puanlı oyun sonunda `rating_uygula` döngüsü ve ayrı `rated_pairs` yazımı yerine tek `puanli_sonuc_yaz` çağrısı; oyun kimliği masa devrinde taşınır.

## v0.14.3 (16 Kasım 2026)

- Sunucu (adil puan, PU-8): `ortak.puan_ayar` (oyun × sürüm × geçerli Pazartesi × ayar); süren ve kapanmış hafta değişmez. Okuma `ortak.puan_ayari(oyun, gün)`, yalnız servis rolü.
- Sunucu (Beat Greedy, PU-7 b, e, f): tablolar tarih kapısıyla yeni puana geçer (kapı: ilk ayar sürümünün Pazartesi'si); eski sütunlar aynen, sona `puan` ve `ikincil`. Hafta en iyi 5 gün. Seviye puanı `level_verified.puan`, `record_level(..., p_puan)`. `sezgi.kalibrasyon(bas, bit)`. Göç `20261120002900`.

### Oyunlar ne yapmalı

- Beat Greedy: `submit_attempt` `attempts.puan`, `puan_surumu`, `ayrinti.lt` (ve sure_ms, hedef_ms, kademe, ipucu) yazar, hedef süreyi `ortak.puan_ayari('sezgi', gün)`'den okur; `submit_level` `record_level`'a `p_puan` verir. İlk ayar satırı (geçiş Pazartesi'si) eklenince tablolar o günden yeni puanla sıralanır.

## v0.14.2 (16 Kasım 2026)

- Sunucu (adil puan): `ortak.kalibrasyon(oyun, bas, bit)`: dönem başına süre dağılımı, ipucu oranı ve türleri (yalnız servis rolü; PU-3). Göç `20261120002700`.
- Sunucu (Beat Greedy): `sezgi.attempts`'e `puan`, `puan_surumu`, `ayrinti`; Yarış ipucu hakkı 3, dördüncüsünde `ipucu_hakki_bitti`; lig eşitliği `ikincil`. Göç `20261120002800`.

### Oyunlar ne yapmalı

- Beat Greedy: `race_hint`, `count_hint`'in `ipucu_hakki_bitti` hatasını oyuncuya metinle döndürür (500 değil).
- Halka: ilk kalibrasyonu 23 Kasım'dan sonra `ortak.kalibrasyon` ile servis rolüyle oku.

## v0.14.1 (15 Kasım 2026)

- Sunucu: Beat Greedy'nin eski ad kısıtı (`sezgi.profiles.username_format`, `^[A-Za-z0-9_]{3,20}$`) kalktı; Türkçe harfli ve noktalı adlar artık reddedilmiyor. Ad biçimini yalnız ortak kural denetler. Göç `20261120002500`. Oyunların yapacağı bir şey yok.

## v0.14.0 (15 Kasım 2026)

- **Kırıcı (sunucu):** ortak kullanıcı adı kuralı, bütün oyunlarda aynı: 3–20 karakter; harf (Türkçe harfler dahil), rakam, `_` ve `.`; boşluk yok; `_` ve `.` başta, sonda ve yan yana olamaz; en az bir harf. Tire artık yok; Halka'da 2 karakterlik ad artık yok. Oyun ayarı bu sınırları yalnız daraltabilir. Göç `20261120002400`. Canlıdaki seçilmiş adların hepsi kurala uyuyor.
- `hesap`: `AD_KURALI`, `adBicimiUygun(ad)` (sunucuyla aynı kural, anlık denetim için) ve `AD_METINLERI.{tr,en}.kural`.

### Oyunlar ne yapmalı

- Ad adımında kural metnini göster (`AD_METINLERI[dil].kural`), yazarken `adBicimiUygun` ile denetle; uymayan adla Kaydet düğmesi kapalı kalsın. `bicim` dönüşünde de aynı metni göster.
- Ad alanında kendi sınırın varsa (`maxLength`, kendi düzenli ifaden) kaldır ya da 20'ye çek; boşluk ve tireye izin veren metinleri düzelt.

## v0.13.0 (15 Kasım 2026)

- **Kırıcı (sunucu):** sıralamaya girmek için seçilmiş ad şart. Adı otomatik olan (`#XXXXX`) hesabın `skor_yaz`/`gun_toplami_yaz` çağrısı skor yazmaz, `durum: "ad_gerekli"` döner. Göç `20261120002300`.

### Oyunlar ne yapmalı

- Girişten sonra `hesap.ben().ad_otomatik` ise "Sıralamada görünecek adın" adımını aç (`adDegistir`); ad seçilmeden günlük, lig ve etkinliğe sıralamalı giriş yok.
- Gönderim yanıtı `durum: "ad_gerekli"` ise ad seçtir ve aynı gönderimi yinele.

## v0.12.2 (15 Kasım 2026)

- `SIRALAMA_METINLERI.cihaz` açık dil kuralına göre yeniden yazıldı: "skor" yerine oyundan bağımsız "sonuç", tekrar eden "sıralamaya" çıktı, iki tam cümle.

## v0.12.1 (15 Kasım 2026)

- `geriBildirimGonder` kuyruğa girmez, hemen gönderir; ağ yoksa ya da PostHog reddederse `gonderilemedi` fırlatır (oyunun `navigator.onLine` kontrolüne gerek kalmaz). `olcum.hemenOlay()` eklendi.

## v0.12.0 (15 Kasım 2026)

- `olcum`: `acik()`, `ayarla(acik)` (oyuncunun ölçüm tercihi, varsayılan açık) ve `adsizOlay()` (cihaz kimliksiz tek olay).
- `geri-bildirim`: `geriBildirimGonder(olcum, tur, metin, { ekran })` kalıcı form; ölçüm kapalıyken adsız gider. Anket cevapları da ölçüm kapalıyken adsız gider.
- Sunucu: `sezgi.game_sign` 16 oyun (BG-11); Halka'nın eski ölçüm tabloları (`hk_opens`, `hk_plays`, `hk_errors`) ve görünümleri kaldırıldı (O1). Göçler `20261120002000`, `20261120002100`.

### Oyunlar ne yapmalı

- Ayarlara "Kullanım ölçümü" anahtarı koy (`olcum.ayarla`); gizlilik metni "takip yok" diyorsa ölçüm tercihini ona göre anlat.
- Kalıcı geri bildirim formu için `geriBildirimGonder` kullan.

## v0.11.1 (15 Kasım 2026)

- `GIRIS_RENKLERI`: her düğmeye `basili` (basılı durum zemini) (BG-9). Form genişliği tanımı: içerik genişliği en çok 400 px.
- asyworks.com/gizlilik ve /hesap-sil `?oyun=<kimlik>` (halka, sticky, sezgi) ile yalnız o oyunu anar (BG-10).

### Oyunlar ne yapmalı

- Oyun içinden asyworks.com yasal sayfalarına bağlantı veriyorsan `?oyun=<kimlik>` ekle (ör. `https://asyworks.com/gizlilik/?oyun=sezgi`).
- Basılı rengi elle yazma, `GIRIS_RENKLERI.<sağlayıcı>.<tema>.basili`'yi kullan.

## v0.11.0 (15 Kasım 2026)

- `siralama.ligGecmisi(n)`: oyuncunun kapanmış lig haftaları (kademe, sıra, sonuç, puan, grup büyüklüğü), en çok 26 (HK-13). Göç `20261120001900`.

### Oyunlar ne yapmalı

- Sıralama ekranında geçmiş lig haftalarını `ligGecmisi()` ile, bitmiş etkinlik sıralamasını `tablo("etkinlik", id)` ile göster.

## v0.10.1 (15 Kasım 2026)

- `etkinlik.yerelTemizle()`: çıkışta cihazdaki ödülleri siler (önce eşitlemeyi dener), aynı cihazda giren başka hesaba geçmesin. Sıralamasız, kozmetik ödüllü etkinliği misafire açan oyun çıkışta çağırır.

## v0.10.0 (15 Kasım 2026)

- **Kırıcı (sunucu):** günlük oyun, lig ve etkinlik yalnız hesapla. Misafirin `skor_yaz`/`gun_toplami_yaz` çağrısı skor yazmaz, `durum: "misafir"` döner; var olan misafir skorları ve lig üyelikleri silindi (göç `20261120001800`). Seviyeler ve arşiv hesapsız kalır.

### Oyunlar ne yapmalı

- Günlük oyunu, ligi ve etkinliği misafire kapat: girişte giriş penceresini aç. Seviyeler ve arşiv açık kalır.
- Misafire sıralama gösterilebilir ama "sen" satırı olmaz; sonuç ekranında "Sıralamaya girmek için giriş yap" bağlantısı olur.
- Yanıtta `durum: "misafir"` gelirse (eski istemci ya da oturum düştüyse) girişe yönlendir.

## v0.9.0 (15 Kasım 2026)

- **Kırıcı:** misafir/otomatik ad `#` + 5 karakter (ör. `#K7P2X`); `MISAFIR_ADI` ve `misafirAdi()` buna göre. Göç `20261120001700`: var olan 7 karakterli otomatik adlar 5'e çevrildi.
- Giriş ekranı ortak düzenine iki kural (ENTEGRASYON): e-posta alanı kendiliğinden odaklanmaz; webde Google düğmesi e-posta alanıyla aynı boyda ve arayüz dilinde.

### Oyunlar ne yapmalı

- Pakete geç (`#v0.9.0`). Misafir adını kendi sunucusunda üreten oyun (Sticky) 5 karaktere geçer; adı biçime karşı denetleyen yer `MISAFIR_ADI`'yi kullanır.
- Giriş penceresinde e-posta alanına `autofocus`/otomatik odak verme; Google düğmesini `genislik` ve `dil` ile çiz.

## v0.8.1 (15 Kasım 2026)

- `hesap.googleDugmesi`: `genislik` (px, 200–400; Google en çok 400) ve `dil` (verilmezse "tr") seçenekleri (ST-9). Verilmezse davranış aynı.

### Oyunlar ne yapmalı

- Webde Google düğmesi kullanan oyun `dil`'i oyunun o anki diliyle verir; düğme e-posta alanıyla aynı boyda olsun istiyorsa `genislik`'i o alanın genişliğiyle verir.

## v0.8.0 (15 Kasım 2026)

- Günlük sıralamada kurulum başına günde bir hesap: `siralama` paketi gönderime kurulum kimliği (`cihaz`) ekler; `sunucu/mod.ts` `skorYaz` iletir; aynı kurulumdan bugün başka hesap girdiyse `durum: "cihaz"` (skor yazılmaz). `SIRALAMA_METINLERI` (tr/en, uygulama/tarayıcı). `gun_toplami_yaz(..., p_cihaz)`.
- Aynı gün silip yeniden açan hesap o günün günlük sıralamasına girmez (`skor_yaz` 'prova'). `hesabi_sil` ve `hesap_ozeti` istemciye kapandı (OA-1).
- Göçler `20261120001200`…`20261120001500` (canlı ve test).

### Oyunlar ne yapmalı

- Pakete geç (`#v0.8.0`) ve `dogrula-<oyun>` fonksiyonunu yeni `sunucu/mod.ts` ile yeniden yayınla (sürüm etiketi `v0.8.0`).
- Gönderim sonucunda `veri.durum === "cihaz"` ise `SIRALAMA_METINLERI[dil].cihaz.uygulama` (uygulamada) ya da `.tarayici` (webde) metnini bilgi olarak göster.
- Kendi Edge Function'ıyla `gun_toplami_yaz` çağıran oyun (Beat Greedy): istemciden gelen kurulum kimliğini `p_cihaz` olarak ver ve `durum: "cihaz"`ı aynı şekilde göster.

## v0.7.0 (15 Kasım 2026)

- **Kırıcı:** hesaplar oyuncunun gözünde oyun oyun ayrı. `hesap.hesabiSil()` yalnız bu oyunu siler ve oturumu kapatır; kişinin başka oyunda verisi yoksa sunucu giriş kaydını (e-posta, Google/Apple kimliği) da siler. `tamamenSil`, `buOyundanSil`, `hesapOzeti` kaldırıldı.
- Otomatik ad `#` + 7 karakter (ör. `#K7P2X9M`, karışan karakter yok); var olan otomatik adlar çevrildi. `misafirAdi()` ve `MISAFIR_ADI` (misafirini kendi sunucusunda tutan oyun için). Seçilen adlarda `#` olamaz.
- Göç `20261120001100_oyun_ayri_hesap` (canlı ve test). `asyworks.com/hesap-sil/?oyun=<kimlik>` tek oyun için.

### Oyunlar ne yapmalı

- Pakete geç (`#v0.7.0`). Hesap silmede `hesabiSil()` kullan; `tamamenSil`, `hesapOzeti`, doğrudan `hesabi_sil` çağrısını ve başka oyunları anan her metni kaldır.
- Misafire ad sorma; `otomatikAd()` (ya da kendi sunucunda `misafirAdi()`) kullan. Misafire bir satırla söyle: ilerlemesi yalnız bu cihazda ve bu tarayıcıda/uygulamada tutulur; kaybetmemek ve kendi adını seçmek için giriş yapsın.
- Mağaza formlarındaki ve oyun içindeki hesap silme adresini `https://asyworks.com/hesap-sil/?oyun=<kimlik>` yap.

## v0.6.0 (15 Kasım 2026)

- `hesap`: `epostaKoduGonder(eposta, dil?)`. Kod e-postası oyuncunun diliyle gider: "en" → İngilizce, login@asyworks.com; "tr" ya da boş → Türkçe, giris@asyworks.com. Yanıt adresi destek@ / support@asyworks.com.
- Sunucu: Supabase Auth "Send Email Hook" → `giris-epostasi` Edge Function (Resend API). Canlı ve testte açık; yerelde Mailpit'e eski şablon gider. İzinli yönlendirme adreslerine `https://asyworks.com/**` eklendi.

### Oyunlar ne yapmalı

- Pakete geç (`#v0.6.0`). E-posta kodu isterken giriş ekranında seçili dili ver: `hesap.epostaKoduGonder(eposta, dil)`. Oyuncuya ayrıca dil sorulmaz. Tek dilli oyun Türkçeyse değişiklik gerekmez.

## v0.5.0 (14 Kasım 2026)

- `bildirim`: haftalık ek bildirim: `ekPlanla`, `ekAyarla`, `ekAcik`, saf `haftalikSecim` (haftada en çok bir, en çok 4 hafta, isteğe bağlı oynanan günde atla).
- `hesap`: ortak giriş ekranı değerleri: `girisSecenekleri({ platform, apple, misafir })`, `GIRIS_RENKLERI`, `GIRIS_OLCULERI`, `GIRIS_METINLERI`, `GOOGLE_G_SVG`, `APPLE_LOGO_SVG`.
- Sunucu (göçler `20261120000300`…`20261120001000`):
  - Misafir (anonim) oturum ad seçemez, bulut kaydı ve ödül yazamaz (`kalici_hesap_gerekli`); `otomatik_ad` açık. Ödül tavanı oyun başına kullanıcı başına 1000.
  - Hesap devrinde ipucu sayısı düşmez (çoklu küme birleşimi).
  - Sticky: `sticky.rating_uygula` (ST-6), `sticky.siralama(… p_kullanici)` (ST-7).
  - Cihaz bildirim anahtarları `ortak.bildirim_anahtarlari` (ST-8).
  - Halka: HK-17 temizlik, HK-19, HK-20, Web Push kaldırıldı; Beat Greedy profil adı misafire kapalı.

### Oyunlar ne yapmalı
- **Kırıcı:** misafirde `adDegistir`, `bulutKaydi().birlestir` ve ödül eşitlemesi artık hata verir ya da sessizce bekler; bunları yalnız kalıcı hesapta çağırın (misafir `otomatikAd` kullanır). Dört oyun bugün zaten böyle.
- Giriş ekranını `girisSecenekleri` ve `GIRIS_*` değerleriyle hizalayın (`docs/ENTEGRASYON.md` "Giriş ekranı").
- Haftalık bildirimi kendi kodunda kuran oyun `ekPlanla`/`ekAyarla`'ya geçebilir.

## v0.4.0 (13 Kasım 2026)

- Yeni giriş: `@oyun/ortak/sunucu-node` (`jetonDogrulayici`, `servisIstemcisi`): kendi Node sunucusu olan oyunlar için Supabase jeton doğrulama ve servis rolüyle yazma (ST-4).
- Sticky Ten şeması (`20261116000100_sticky.sql`): istatistik, rating, rating günlüğü, ikili sayaç, masa devri; `sticky.oyun_sonu` tek işlem (ST-1); `sticky.siralama` dönemlik sıralama ve `sticky.haftalik_odul` (ST-2); takip (ST-3, oyuna özgü). `ortak.oyunlar('sticky')`, ürün `sticky_deluxe`.

### Oyunlar ne yapmalı
- Kırıcı değişiklik yok. Kendi sunucusu olan oyun `docs/ENTEGRASYON.md` → "Kendi sunucusu olan oyun".

## v0.3.1 (13 Kasım 2026)

Şikâyet düzeltmeleri (`20261115000200_sikayet_duzelt.sql`): yalnız şu anki ada yapılan şikâyetler sayılır; şikâyetçi o oyunda en az `ayarlar.sikayet.en_az_gun` (2) gündür oynamış olmalı; misafirken alınan şikâyetler devirde yeni hesaba taşınır. İstemci API'si değişmedi.

## v0.3.0 (13 Kasım 2026)

- Şikâyet: `hesap.sikayetEt(ad, neden)`; göç `20261115000100_ortak_v03_sikayet.sql` (`ortak.sikayetler`, `ortak.sikayet_et`). Ad şikâyeti eşiğe ulaşınca ad sıfırlanır.
- Halka'nın ortak kaydı (`20261115000000_halka_ortak.sql`): `ortak.oyunlar('halka')`, ürün `paket_tam`, `halka.oyuncu_verisini_sil`.
- Beat Greedy şeması (`20261114000100_sezgi.sql`, `20261114000200_sezgi_silme.sql`); bkz. `docs/GECIS_SEZGI.md`.

### Oyunlar ne yapmalı
- Bağımlılığı `#v0.3.0`'a yükselt; kırıcı değişiklik yok.
- Sıralama ve lig satırlarına "Şikâyet et" seçeneği eklenebilir. Adı sıfırlanan oyuncu `ben().ad === null` görür; oyun ondan yeni ad seçmesini ister.

## v0.2.0 (13 Kasım 2026)

Yeni paketler: `odeme`, `etkinlik`, `geri-bildirim`, `bildirim`. Göç `20261114000000_ortak_v02.sql`: `ortak.urunler`, `ortak.haklar`, `ortak.oduller`, `korumali` depolama kovası; `odeme-webhook` Edge Function (RevenueCat).

### Oyunlar ne yapmalı
- Bağımlılığı `#v0.2.0`'a yükselt. v0.1 API'sinde kırıcı değişiklik yok.
- Satın alma: ürün eşlemesi için bu depoya göç isteği yaz (`ISTEKLER.md`); `docs/ENTEGRASYON.md` → "Ödeme".
- Web için Google girişinde `googleDugmesi` kullan (oyuncu Supabase adresini görmez); yönlendirmeli `webIleGir` yedek.

## v0.1.0 (12 Kasım 2026)

İlk sürüm: `kayit`, `olcum`, `hesap`, `siralama` + `ortak` şeması + Edge Function iskeleti.

### Oyunlar ne yapmalı
- `docs/ENTEGRASYON.md` adımlarını izle; oyun şeması ve `ortak.oyunlar` satırı için bu depoya göç isteği yaz (`ISTEKLER.md`).
- `dogrula-<oyun>` için `sablon/dogrula/` klasörünü kopyala.
