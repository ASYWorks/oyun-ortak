# oyun-ortak bağımsız inceleme istemi

**Tarih:** 8 Aralık 2026 (taslak). Bağımsız okuma 9 Aralık.
**Belge:** `docs/YAPI.md` (oyun-ortak 0.31.2 yayında, 0.31.3 geliştiriliyor).
**Kural:** kök `C:\Projeler\oyunlar\CLAUDE.md` "Dış inceleme raporu kuralı".

Aşağıdaki metin inceleyiciye olduğu gibi verilir.

---

## İstem

Sen oyun-ortak deposunun bağımsız inceleyicisisin. oyun-ortak, bir oyun stüdyosunun bütün oyunlarının ortak istemci kütüphanesi, ortak arka ucu (Supabase: şema, göçler, sunucu işlevleri) ve yayın kapısıdır (yayın, göç ve içerik yükleme betikleri). Yapıyı ve bilinen zayıflıkları `docs/YAPI.md` anlatıyor. Önce onu baştan sona oku.

Senden iki iş istiyoruz. İkisi de zorunlu.

### (a) Zayıf yönler için somut öneri

YAPI.md'nin **"Geliştirmeye açık zayıf yönler"** bölümündeki (§13) her madde için (Z-1 … Z-15 ve "Ertelenenler" tablosu) şunları yaz:

1. **Doğrulama:** maddeyi koda ve belgelere karşı denetle. Doğru, kısmen doğru, yanlış ya da doğrulanamadı; kanıtı dosya ve satırla göster. Madde eksik ya da hafif yazılmışsa söyle.
2. **Neden önemli:** gerçekleşirse ne olur (oyuncu verisi, para, güvenlik, kesinti, iş yükü). Olasılığı ve etkisini kısaca değerlendir.
3. **Nasıl düzeltilir:** somut öneri. Hangi dosya, hangi değişiklik, hangi test ya da ölçüm. Birden çok yol varsa en ucuzunu önce yaz, ötekileri neden ikinci sıraya koyduğunu söyle.
4. **Maliyet ve risk:** tahmini iş (saat ya da gün), para (varsa), değişikliğin kendisinin getirdiği risk (ör. yeni yanlış engel, kırılan oyun, artan karmaşıklık).
5. **Öncelik:** 13 Aralık'tan önce (harness 1.2 etiketi) mi, 1.2.x mi, daha sonra mı? Neden?

Özellikle bak:
- Z-1 ve Z-2 için düzeltme (8 Aralık'ta yazılan `islev-gonder.mjs` + harness 1.2 koru kancası) yeterli mi? `islev-gonder.mjs`'i `goc-gonder.mjs` ile karşılaştır: hangi korumayı almamış? oyun-ortak'ın kendi `config.toml`'undaki bilerek `verify_jwt = false` olan iki işlev nasıl ele alınmalı? 8 Aralık ara önleminin (`permissions.ask`) kapsamadığı yollar YAPI.md'de doğru sayılmış mı, eksik var mı?
- Z-8 için dört birleşim provası nasıl kurulmalı ki eksik bir harness modülü sessizce "başarı" sayılmasın?

### (b) Genel kontrol

YAPI.md'nin **"Genel kontrol"** bölümündeki (§14) alanları tek tek ele al: yapı, kurallar, yayın kapısı, veritabanı ve göçler, güvenlik, maliyet, karmaşıklık, belge–kod tutarlılığı. Her alandaki soruları cevapla.

**Bu sorular örnektir, sınır değildir.** Sorulanlarla yetinme. Paketin tamamını baştan sona kendi gözünle kontrol et:
- kod: `src/`, `sunucu/`, `sablon/`;
- sunucu: `supabase/migrations/` (186 göç), `supabase/functions/`, `supabase/config.toml`;
- betikler: `scripts/` (özellikle `yayinla.mjs`, `ajan-kapisi.mjs`, `goc-gonder.mjs`, `islev-gonder.mjs`, `gizli-ile.mjs`, `gizli-uret.mjs`, `onay-bagi.mjs`, `islem.mjs`, `korumali-yukle.mjs`, `icerik-yukle.mjs`, `yedek.sh`, `disari-yedek.sh`);
- testler: `tests/sunucu/`, birim testleri, `.github/workflows/test.yml`;
- ayar ve veri: `korunan-oyunlar.json`, `.harness/`, `.claude/settings.json`, `.claude/ajan-tetik.json`, `site/_headers`;
- belgeler: `CLAUDE.md`, `CHANGELOG.md`, `ISTEKLER.md`, `docs/*.md`, YAPI.md'nin kendisi.

Aradıkların:
- gözden kaçan zayıflık ya da güvenlik açığı;
- belgeler arasında ya da belge ile kod arasında çelişki (YAPI.md §12'dekiler bilinenlerdir, onları tekrar etme, yenilerini bul);
- eksik: olması gereken ama olmayan test, denetim, belge ya da yedek;
- gereksiz karmaşıklık: kaldırılabilecek ya da birleştirilebilecek betik, bayrak, istisna;
- YAPI.md'deki yanlış ya da eskimiş sayılar (§15 doğrulanmamış sayıları listeler; depodan doğrulayabildiklerini doğrula).

---

## Rapor biçimi

Raporunu şu bölümlerle yaz:

1. **Özet:** en önemli 5 bulgu, her biri tek cümle. Ardından tek satır karar: `1.2 öncesi engel var (N)` ya da `1.2 öncesi engel yok`.
2. **Zayıf yönler (a):** Z-1 … Z-15 sırasıyla, her biri yukarıdaki beş başlıkla (doğrulama, neden, nasıl, maliyet ve risk, öncelik).
3. **Genel kontrol (b):** sekiz alan, her alanda soruların cevabı ve alandaki öbür bulgular.
4. **Sorulmadan bulunanlar:** YAPI.md'de ve §14 sorularında geçmeyen, kendi taramanla bulduğun her şey. Bu bölüm boş kalırsa neden boş kaldığını yaz (ör. hangi klasörleri taradın).
5. **Sayı denetimi:** YAPI.md'de yanlış bulduğun sayılar (belgedeki değer, bulduğun değer, nasıl saydın).
6. **Doğrulayamadıkların:** canlı erişim, gizli değer ya da kardeş depo gerektirdiği için denetleyemediğin iddialar.

Her bulguda:
- **önem** (engel, yüksek, orta, düşük);
- **kanıt** (dosya:satır ya da komut);
- **öneri** (ne, nasıl, tahmini maliyet).

"İyi yapılmış" övgüsü gerekmez. Bir şeyi doğru bulduysan tek satırla söylemen yeter.

## Sınırlar

- Yalnız okursun. Dosya değiştirme, commit atma, göç ya da yayın komutu koşma.
- Canlı ya da test Supabase projesine, Cloudflare'e, RevenueCat'e bağlanma. Gizli değer yok; `~/.oyun-ortak` ve `.env` dosyaları pakette değildir, arama.
- Yerel testleri koşabiliyorsan koş (`npm ci`, `npm run typecheck`, `npm test`; Docker varsa `npx supabase start` ve `npm run test:sunucu`). Koştuysan sonucu ve ortamı (işletim sistemi, Node sürümü) yaz; koşmadıysan neden koşmadığını yaz.
- Kardeş depolar (harness, oyun depoları) pakette olmayabilir. Onlara dayanan iddiaları "doğrulanamadı" diye işaretle, tahmin yürütme.
- Sorulmayan bir konuda öneri verirken bütçeyi akılda tut: ücretli hizmet ya da plan yükseltmesi öneriyorsan aylık maliyetini ve ücretsiz bir seçeneği de yaz.
