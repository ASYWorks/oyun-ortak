# Periyodik işler (bütün oyunlar)

Bütün oyunların tekrarlanan işleri oyun-ortak oturumundan yürür; oyun oturumu yalnız oyun işi (yeni içerik, kural değişikliği) için açılır. Canlıya dokunan her adım kurucunun onayıyla. Gizli anahtarlar `~/.oyun-ortak/` içinde; servis anahtarı `supabase projects api-keys` ile alınır, ekrana basılmaz.

Kaynak: 22 Kasım 2026 envanteri (oyunların LIVEOPS, PUAN, CLAUDE.md belgeleri ve betikleri). Bir oyun yeni bir tekrarlanan iş eklerse buraya da yazılır.

## Kendiliğinden çalışanlar (yalnız izlenir)

| İş | Zaman | Nerede | Kaçarsa |
|---|---|---|---|
| Canlı yedek + sağlık | Her gün 11:00 | Windows görevi "oyun-ortak gunluk" → `scripts/gunluk.sh`; kayıt `~/.oyun-ortak/yedek/gunluk.log` | Bilgisayar kapalıysa yedek yok: açılınca `sh scripts/gunluk.sh` |
| Lig kapanışı | Pazartesi 01:00 UTC | pg_cron `ortak-lig-kapat` | `select ortak.lig_kapat();` |
| Halka Usta Turnuvası ödülü | Pazartesi 00:15 UTC | pg_cron `halka-turnuva-odul` (14 gün geriye bakar) | Kendiliğinden yakalar |
| Sticky haftalık ödül | Her gün 00:05 UTC (göç 8160) | pg_cron `sticky-haftalik-odul`, geçen hafta verildiyse çıkar | Ertesi gün kendiliğinden yakalar; elle: `select sticky.haftalik_odul('<pazartesi>');` |
| Beat Greedy işleri, temizlik, saklama | Dakikalık/saatlik/gece | pg_cron (ISLETIM §4) | `ortak.isletim_durumu` panelde |
| Render bekçisi | 15 dakikada bir | Worker `asyworks-bekci` | Panelde Render trafiği |
| Panel denetimleri | Her açılışta | panel.asyworks.com (siteler, alan adları, kotalar) | — |

## Her Pazar (kurucu bu oturumu açınca)

1. **Yedek günlüğü:** son 7 günde her gün `yedek: çıkış 0` ve `Sorun yok` var mı (`tail ~/.oyun-ortak/yedek/gunluk.log`).
2. **Panel uyarıları:** rozet, alan adları, kotalar, Render trafiği, işler.
3. **Adil puan haftalık ayarı** (`_ortak/ADIL_PUAN.md`): yeni sürüm Pazartesi başlar, Pazar onaylanır.
   - Beat Greedy: `pnpm levelgen kalibre` (sezgi; SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY), `--write` kurucu onayıyla.
   - Halka: PU-3, servis rolüyle `select * from ortak.kalibrasyon('halka', '<geçen pazartesi>', '<bu pazartesi>');` (ilk dönem 2026-11-23 → 2026-11-30), çıktı CSV olarak halka-kelime/scripts/puan/cikti/kalibrasyon_<bu pazartesi>.csv; ayarı Halka oturumu yapar (docs/PUAN.md §5), yeni sürüm Pazartesi, dogrula-halka yeniden yayını buradan.
   - Diğerleri: oyunun PUAN/ADIL_PUAN belgesinde haftalık ayar varsa.
4. **Brevo:** `GET /v3/smtp/statistics/reports?days=7`; günde 210'u (%70) geçerse Resend Pro öner.
5. **PostHog:** kurucunun tarayıcı oturumuyla; Halka 18 Kasım sonrası, `hesap_kilidi_zaman` hatası, yeni olaylar (Ense `oyuncu_testi`; Remzle `geri_bildirim`, `katman_acildi`, `katman_yanlis`, `sayfa_gecis` {sayfa}, `gunluk_basla.ekran` "GxY", `oyun_oy` (16 sınama oyununda Beğendim/Beğenmedim); Remzle Deneme Dosyası olay göndermez, misafir hunisi için `#deneme` sayfa görüntülemesi).
5b. **Ortak haftalık oyun raporu** (kurucu 23 Kasım, bütün oyunlar): `node scripts/haftalik-rapor.mjs` (salt okur, canlı; testçiler sayılmaz). Oyun başına oyuncu-gün, bitirme oranı, medyan puan, 100 alan oranı, D1/D7; çıktı `~/.oyun-ortak/rapor/<bitiş>.md`. "Alarmlar"da madde varsa kurucuya özetle ve ilgili oyun oturumuna ilet.
6. **Remzle haftalık rapor:** `PG_URL=<canlı> npx tsx scripts/haftalik-rapor.ts --cikti C:\Projeler\oyunlar\sifre-burosu\docs\rapor\<YYYY-AA-GG>.md` (sifre-burosu; salt okur). Commit edilmez, Remzle oturumu açılınca okur ve commit eder. "## Alarmlar" bölümünde madde varsa kurucuya ayrıca bir satırla bildirilir; hücre <30 iken alarm çıkmaz. İlki 29 Kasım.
7. **Ense haftalık:** `npm run tampon` (havuz ve etkinlik takvimi kaç gün yetiyor, 6 ayın altında uyarır) ve `npm run olcum:rapor -- olaylar.csv [gün=30]` (D1/D7 tutma, kayıp kaynağı, terk noktaları; JSONL de okur, Ense b527c07'den itibaren). Dosya: kurucu PostHog'a tarayıcıyla girer, SQL `select event, distinct_id, timestamp, properties from events where timestamp > now() - interval 30 day` çalıştırır, CSV indirir (kişisel API anahtarı gerekmez).
8. **Sahte Masası haftalık deste partisi:** oyun oturumu 21 deste üretir ve ön incelemeyi yazar (`docs/inceleme/parti-NN-MM.md`); yükleme buradan `node scripts/yukle.mjs` (SAHTE_SUPABASE_URL, SAHTE_SERVICE_KEY ya da ~/.oyun-ortak/sahte.env), kurucu onayıyla. Partiyle birlikte çoğu zaman Pages yayını da gerekir (kurum defteri, kurallar); istek bunu belirtir. 14 gün uyarısı `node scripts/acilmis.mjs`. Oturum kapalıysa parti beklemede kalır; tampon 14 günün altına inmeden açılmalı.
8b. **Ezber haftalık (elle, PostHog):** İlk Perde hunisi (`perde_basla`/`perde_sonuc`, IP-1…IP-5), takılma (`perde_sonuc` kazandi=false en yüksek sınıf perdeleri, ilk 10), günlük perde deneme dağılımı, misafirden hesaba (`hesap_acildi`), terk (`terk` tur dağılımı). Lig açma ölçütü: son 7 günde ezber günlük sıralamasına giren benzersiz kalıcı hesap sayısı (`ortak.skorlar`); iki hafta üst üste 20'yi geçerse kurucuya sor (onaylanırsa oyun-ortak `ortak.oyunlar` ezber `ayarlar.bayraklar.kapali`'dan "lig"i çıkarır; oyun sürümü gerekmez, kademeli açılış).
8c. **Kapı Ustası haftalık (PostHog):** `kapi-ustasi/docs/OLCUM.md` "Aşama 0 eşikleri" sorguları (D1/D7, ilk oturumda 10 cevap, fiyat ilgisi, mod bazında ilk deneme, anket). İlk koşuda yazım hatası çıkarsa Kapı oturumuna iletilir. Eşikler: D1 ≥ %30, D7 ≥ %10, ilk oturumda 10 görev ≥ %50, fiyat ilgisi ≥ %8.
8d. **Mahalle lig açma ölçütü:** servis rolüyle `select count(*) from (select kullanici_id from ortak.skorlar where oyun_id = 'mahalle' and tur = 'gunluk' and donem::date >= current_date - 7 group by kullanici_id having count(*) >= 3) x;` 300'ü geçerse kurucuya sor; onaylanırsa `ortak.oyunlar` mahalle `ayarlar.bayraklar.lig_acik = true` (uygulama güncellemesi gerekmez; göç 8270).
8e. **Ortak kuralları güncelle (kurucu 22 Kasım):** haftanın kararlarını (kurucunun yeni kuralları, oyunlardan gelen ÖG ve ISTEKLER) _ortak/ORTAK_MODUL.md, OYUN_DENETIMI.md ve sablon-on-calisma şablonlarına işle; şablon sürümünü artır, plan aşamasındaki oyun klasörlerine 00-ortak-cerceve.md'yi yeniden kopyala; FIKIR_KURALLARI.md portföy listesini güncelle.
8f. **Ortak yapı denetimi:** `node scripts/ortak-yapi-denetim.mjs --canli`; ✗ olan oyuna eksiğini yaz (depo, paket sürümü, yayin.json, sunucu önizleme denetimi, önizleme ve testçi, misafir bayrakları, yayın tarihi, yayın günü belgesi, korumalı içerik, canlı yayin ayarı).
8g. **Bellek ve disk:** `powershell -NoProfile -File C:/Projeler/oyunlar/_ortak/bakim.ps1 temizle` (eşik: bellek < 1.5 GB, disk < 12 GB). Oturum açıkken saatlik zamanlayıcı da çalıştırır; eşik altında kalırsa boşta oyun oturumlarını kapatmayı kurucuya öner.
8h. **Kurucu yükü (haftalık tek satır, SONRASI #16/#25):** `node C:/Projeler/oyunlar/_ortak/harness/cekirdek/bin/kurucu-yuku.mjs` çıktısını tarih başlığıyla `harness/sonuclar/kurucu-yuku.md`'nin sonuna ekle (bekleyen karar, en eski yaş, kurucu yüzünden bekleyen yayın, oyun başına takip mesajı). BG'deki ilk 10 gerçek işin tabanı; artış varsa en çok takip isteyen adım bir sonraki küçük değişiklik adayı.
8i. **BG motor performansı (6 Aralık):** sezgi'de `pnpm --filter @sezgi/engine test:perf` (~2 dk, ~0,9 GB; harness'ten sıra iste). Olağan `pnpm test` süre sınırlarını 3× gevşek sınar; asıl 03 §9 sınırları yalnız burada. Düşen test olursa sezgi `docs/YAPILACAK.md`'ye madde.
8j. **Ödeme ve kurulum bayrakları (PER-T, 0.31.2):** servis rolüyle canlıda (a) `select olay_id, alindi from ortak.odeme_olaylari where sonuc = 'transfer_cok' and alindi > now() - interval '7 days';` satır varsa olayı RevenueCat panelinde incele (20'den çok verenli TRANSFER'de hak taşınmadı; gerçek oyuncuysa hakkı elle taşı, kurucuya sor). (b) Kurulum kimliği göndermeyen günlük satırlar (aynı kurulumdan ikinci hesap sınırı uygulanmadı; ADIL_PUAN §0.5g gibi izlenir; kurulum özeti 3 gün tutulduğu için son 2 gün): `select s.oyun_id, count(*) from ortak.skorlar s where s.tur = 'gunluk' and s.donem::date >= ortak.bugun() - 1 and not exists (select 1 from ortak.kurulum_gunluk k where k.oyun_id = s.oyun_id and k.donem = s.donem and k.kullanici_id = s.kullanici_id) group by 1;` Oyunda olağan oranın üstündeyse o oyuna bildir. Pazar raporuna sayı olarak yazılır.
8k. **H5b kanca raporu (hipotezler.md H5b, kurucu 28 Kasım; 6 Aralık'a kadar kurulmamıştı):** harness bekçisi `%LOCALAPPDATA%/oyun-harness/engel.jsonl`'i haftalık "doğru / tartışmalı / haksız" sınıflar ve Pazar raporu üretir. Hub raporu okur. Oyun başına haftada 1'den fazla haksız engel varsa ya da kurucu "işimi kesiyor" derse harness'e ve kurucuya bildirir (dur ölçütü: haftada 3'ten fazla haksız).
8l. **Portföy raporu (kurucu 7 Aralık):** `_ortak/PORTFOY.md` üstündeki tarih 7 günden eskiyse ya da haftanın yayın günlüğü, aşama değişikliği veya fikir kararı satıra yansımadıysa hub düzeltir. Harness'in tazelik tablosundaki uyarı da bu maddeye bağlanır.
9. **oyun-test'i uyanık tut:** ücretsiz plan 1 hafta boşta kalan projeyi duraklatır; testte herhangi bir sorgu ya da yayın yeter.
10. **Yedeği makine dışına kopyala:** şifreli arşiv, dış disk ya da bulut (henüz kurulmadı; kurucu kararı bekliyor).

## Her Pazar: harness kalite karşılaştırması (kurucu 30 Kasım)
`node scripts/kalite-sayac.mjs --hafta 6` → hafta × oyun: yayın, 24 saat içinde yeniden yayın (düzeltme yayını yaklaşığı), revert, düzeltme commit'i, ajan RED (`.harness/onaylar.jsonl`), "kural değişti" uyarısı (ÖN-1: ONAY'dan sonra ortak kural değişti; yayını durdurmaz, ilk ay sayılır, Ocak başında kurucuyla engel olsun mu kararı). Elle ekle: canlıda bulunan hata, kurucunun "yanlış olmuş" düzeltmesi, haksız RED. 1.0 öncesi taban (30 Kasım ölçümü): 16 Kasım haftası yayın 33 / yeniden yayın 27 / revert 2 / düzeltme 113; 23 Kasım haftası yayın 166 / yeniden yayın 139 / revert 1 / düzeltme 66 (yayın günlüğü 22 Kasım'dan). 1.0 sonrası her Pazar kurucuya 3 satır: değişim ve yorum.
- Kurucu onayı türleri (1 Aralık'tan): aynı çıktının son sütunu `yanlis-red / risk-kabul / cita-degisikligi / kurulum-eksik / türsüz` (yayın günlüğünde yayın, göç ve içerik satırlarının `kurucuOnayiTur`'u). Engelleyiciye geçiş için ajan başına haksız RED oranı yalnız `yanlis-red`'den okunur (ajan adı `<oyun>/.harness/olaylar.jsonl`'de); türsüz satır varsa betiği `--tur`'suz çalıştıran yol var demektir, bul.

## İçerik tamponu (en az 14 gün, hedef 30+)

22 Kasım 2026 canlı durumu:

| Oyun | Son gün | Kalan | Yükleme |
|---|---|---|---|
| Halka (günlük) | 2027-11-30 | ~373 | `npm run daily` + `node scripts/upload_daily.ts` (+ KV: `scripts/kenar_kv.ts`) |
| Beat Greedy | 2027-11-13 | ~356 | `pnpm levelgen upload --from … --days N` (DAILY_SEED_SECRET gerekir) |
| Ense | 2028-02-28 | 463 | `node tools/gunluk-yukle.ts --baslangic <yayin_tarihi>` kuru varsayılan, yazmak için `--yaz` (23 Kasım; --baslangic içeriğin 1. günü, pazartesi değilse uyarır); tampon: `npm run tampon -- --baslangic <yayin_tarihi>` (ENSE_SUPABASE_URL, ENSE_SERVICE_KEY). Ense kuralı L-4: 183 gün kala yeni yıl üretilir (~2027-08-29). Havuz yeniden üretilip yüklenince `node tools/gunluk-referans.ts` + Pages yayını (ölçü puanları) |
| Mahalle | 2027-11-10 | 352 | `npx tsx tools/gunluk-yukle.ts [--karsilastir <son yüklenen commit>] --yaz` (MAHALLE_SUPABASE_URL, MAHALLE_SERVICE_KEY). Yükleme temiz kopyadan (git archive); `--karsilastir` git ister, kuru karşılaştırmayı depo kopyasında koş (temiz kopyada ref okunamazsa araç artık durur, 23 Kasım). Son yükleme 3a05ddf |
| Sahte Masası | 2027-05-19 | 178 | `node scripts/yukle.mjs` (haftalık parti; oyun oturumunda "Haftalık parti" komutu) |
| Remzle | 2027-12-26 | 399 | `npx tsx scripts/anahtar-yukle.ts` (REMZLE_* + pepper) |
| Ezber Bozan | 2027-11-20 | 363 | `node tools/gunluk-yukle.ts` (EZBER_SUPABASE_URL, EZBER_SERVICE_KEY) |

Sağlık betiği şimdilik yalnız Halka ve Beat Greedy'yi denetler; diğer dördü panele eklenecek.

## Puan v3 kontrolü (23 Kasım'dan; önizlemede yalnız testçi teslimi)

- Beat Greedy: 30 Kasım'dan beri formül 4 (göç 8590); Keşif tesliminde skor ayrıntısında formul 4 görünmeli (formül 3: 23–29 Kasım günleri).
- Ezber (74cbca3): dökümde "deneme" kalemi var, hız ödülü kalemi yok; ikincil = (deneme − 1) × 3600 + saniye; kayıp ya da baştan başlatma `yeniden` işlemini çağırır.

## Her Pazar: Halka "kara delik" seviyeleri (Z7, 29 Kasım)

- Kaynak PostHog: `seviye_basla` {bulmaca "<zorluk>-<n>", zorluk, seviye_surumu}, `seviye_bitir` {bulmaca, mod "seviye", seviye_surumu, hamle, ipucu, sure}, `bulmaca_birak`. Son 7 gün, yalnız güncel `seviye_surumu` (bugün 10; alan Z7 yayınından önce yok, o olaylar dışarıda), testçi cihazları hariç.
- Seviye başına: başlayan = `seviye_basla` tekil kişi; bitiren = aynı bulmacada `seviye_bitir`'i olan tekil kişi; bırakma = 1 − bitiren/başlayan (yalnız başlayan ≥ 20). Taban(zorluk) = o zorluğun 1–20. seviyelerinin bırakma ortalaması (Başlangıç için 1–4). **Kara delik:** bırakma > 2 × taban.
- Çıktı: bulmaca, zorluk, başlayan, bitiren, bırakma %, taban %, kat, ortanca süre, ortanca hamle; kata göre azalan ilk 15. Ek satır: Başlangıç 1–4 ve Çırak 1–10 bırakma ve ortalama deneme (aynı kişide aynı bulmacada `seviye_basla` sayısı, bitirenlerde); Z2 hedefi deneme ≤ 1,2, bırakma ≤ %5.
- Sonuç Halka'ya `feature_list` maddesi; düzeltme testere/presets ile, sıra değişirse taşıma haritası.
- **Engel:** PostHog kişisel API anahtarı onaylı gizli betikte yok; sorgu anahtar gelene kadar elle (PostHog arayüzünde) ya da hiç koşmaz. Kurucuya sorulacak: kişisel anahtar (yalnız okuma) `~/.oyun-ortak`'a eklensin mi.

## Ayda bir: harness genel denetimi (kurucu 29 Kasım; harness 1.0 kurulu oyunlarda)

- Her ayın ilk Pazarı, 1.0 kurulu her oyunda altı ajanın genel denetimi (oyun-qa, tarayici, metin-okuyucu, sanat-yonetmeni, puan-hakemi, icerik-denetci; istemde "genel denetim"). Rapor `docs/denetim/<ajan>-<tarih>.md`, bulgular `feature_list.json`'a. Ayrıca: 1.0 kurulurken bir kez, her mağaza yayınından önce, kurucu istediğinde. Aynı Pazar: harness iyileştirme listesi (ölçüm kayıtları, kaçan hataların ajan ataması, öneri değerlendirmesi; `harness/PAKET-1.0.md` "sürekli iyileştirme") kurucuya sunulur.
- Aynı Pazar, oyun-ortak (kurucu 5 Aralık): bütün depo güvenlik-denetcisi + kod-gozden-gecirici taraması (genel denetim kipi; göçler, Edge Function'lar, scripts/, paketler/). Rapor `docs/denetim/oyun-ortak-<tarih>.md`, bulgular ISTEKLER/YAPILACAK'a. Harness çekirdeği ve öteki alanların aylık denetimi → harness oturumu, harness/DEVIR-ALAN.md "Periyodik işler".

## Tarihli işler

Geçmiş tarihli tek seferlik satırlar silinir (git geçmişinde kalır).

| Tarih | İş |
|---|---|
| Halka yayın günü (belli değil) | Halka yayını **ertelendi** (kurucu 22 Kasım: Halka da önizleme planına uyar, tarih sarkabilir; docs/ONIZLEME.md). Yayın tarihi belli olunca ayarlar.yayin_tarihi, takvim kaydırma, YY-1 (yy1-halka.ts) ve yayin-temizligi.ts o güne göre. Kış sezonu ve yılbaşı etkinliği takvimi de yayın tarihine göre yeniden bağlanır |
| 7 Aralık 2026 | Remzle K1 rotasyonu ve kasa ailesi başlar (içerik canlıda yüklü). Kontrol: (a) sifre-burosu'da `npm run preview -- 2026-12-07` K1 motorunu ve K3 kural metnini yazdırır, canlıyla aynı olmalı; (b) gün içinde PostHog'da o günün `katman_acildi`/`katman_yanlis` oranı önceki 7 günle kıyas, K1'de belirgin artış varsa kurucuya bildir. Yeni K1 motorları (Polybius, Tuş Takımı, Afin, Klavye, İkili Kod, Domuz Ağılı) ilk iki hafta haftalık raporun "Motor bazında" tablosundan izlenir |
| 21 Aralık 2026 | Halka yılbaşı etkinliği 21 Aralık – 3 Ocak (takvimde hazır) |
| ~28 Aralık 2026 | Beat Greedy etkinlik takvimi 3 ay ileriye uzatılmalı (şimdi 2027-03-28'e kadar) |
| 7 Ocak 2027 | hopkoala.com'un Name.com aktarım kilidi biter; Cloudflare Registrar'a taşınabilir (Hop Koala) |
| İlk lig sezonu bitince | Ezber lig inişi (`inis_orani`) için göç |
| Ramazan tarihleri | Halka ramazan-2027 1–14 Mart (bayramı kapsar); Halka ve Ense: Diyanet takvimiyle doğrula. Ense etkinlikleri: Ramazan 2027 6–8 Mart, Kurban 2027 13–15 Mayıs, Ramazan 2028 23–25 Şubat (tahmin) |
| ~27 Ağustos 2027 | Ense etkinlik ve sezon takvimi uzatılmalı (şimdi 2028-02-27'ye kadar); ~29 Ağustos Ense günlük havuzunun yeni yılı (L-4) |
| Her yıl ~Ağustos | Play hedef API asgarisi bir artar (31 Ağustos): Play duyurusuna bak, `scripts/mobil-kontrol.mjs` `ASGARI_HEDEF_API`'yi artır, oyunların `android/variables.gradle` `targetSdkVersion`'ını yükselt (ST-3). Aynı gün iOS sertifika/profil ve imza anahtarı yedeğine bak |
| ~Mayıs 2027 | Beat Greedy günlük içerik yenilemesi (6 ay kala); Ezber günlük havuzunun yeni yılı: önce oyun oturumunda üretim (`uret`, `sec`, `npm run gunluk`, `dogrula`; kimlik EB-G-366'dan devam), sonra buradan `gunluk-yukle` |
| Kurucu tarih verince | Ezber albüm 1. sezon takvimi (oyun oturumu); 23 albüm görseli (`art/paket_4`) GPT kotası açılınca |
| ~Ekim 2027 | Halka etkinlik takvimi ve günlükler yeni yıl: node scripts/generate_events.ts, sonra upload_daily ve KV (takvim 2027-12-05'e kadar) |
| 2027-09 | Sticky tema haftaları takvimi bitiyor (2027-09-19), yılda 4–6 tema eklenir |
| 6 ay kala (her oyun) | Ense ve Ezber etkinlik/sezon perdeleri en az 6 ay ileride kalmalı |
| Her ay | Render faturası (~7 $), Supabase kullanım |
| Ekim–Kasım 2027 | Alan adı yenilemeleri: Name.com dördü 6–8 Kasım, asyworks.com 13 Kasım (Cloudflare, otomatik) |
