# Metin kuralı ihlalleri (6 Aralık 2026, harness H4 betik hattı)

Kurucu 6 Aralık: orta nokta (·) ayraç kuralı İngilizce metne de uygulanır; kalıp çeviriler ("Bir şeyler ters gitti" gibi) kara listede. Betik: `node C:/Projeler/oyunlar/_ortak/harness-gelistir/paketler/oyun/bin/metin-kural.mjs` (oyun kökünde; 1.2 ile pakete girer). Her oyun açılınca ilk mesajla iletilir, oyun YAPILACAK'a yazar ve metin grubunda (bulgu gruplama) düzeltir; metin-okuyucu denetler.

## sezgi

```
apps/mobile/src/daily/ModeTab.tsx:112 orta-nokta: ayraç olarak orta nokta (ARAYUZ_KURALLARI 94) | ? `${scoreText(entry.score ?? 0, entry.puan)} · ${t.gameTabs.rank(num(entry.rank))}`
metin-kural: 1 bulgu
```

## ense-nasil-olsun

```
app/src/ana.ts:75 M1-sapka: şapkalı harf (M1) | if (yeni.length) gonderimYaz(`Yeni süs fayansı: ${yeni.map((x) => SUSLER[x]).join(', ')}. Dükkânın duvarına bak.`);
app/src/ekranlar.ts:42 M1-sapka: şapkalı harf (M1) | kok.innerHTML = `<main class="ekran menu"><div class="ad-tabela tabela vidali"><p class="kucuk soluk">${kayitBozuktu ? '
app/src/ekranlar.ts:44 M1-sapka: şapkalı harf (M1) | <a class="resim" href="#/susler" aria-label="Dükkânı süsle: süs fayansları"><div class="tabela">${dukkan()}${vitrinKatma
app/src/ekranlar.ts:46 M1-sapka: şapkalı harf (M1) | <a class="fayans kobalt buyuk tam" href="#/oyun/${sira}"><span>Dükkânı aç</span>${ilk ? '' : `<span class="kucuk">${h(se
app/src/ekranlar.ts:163 M1-sapka: şapkalı harf (M1) | kok.innerHTML = `<main class="ekran iki">${ust('#/', 'Dükkân defteri', '<span class="rozet">0 / 84</span>')}<aside class
app/src/ekranlar.ts:173 orta-nokta: ayraç olarak orta nokta (ARAYUZ_KURALLARI 94) | const kisisel = (tam?.profil ?? []).map((e) => { const bil = (m.ogrenilen ?? []).includes(e.boyut); const M = e.M; retur
app/src/ekranlar.ts:174 M1-sapka: şapkalı harf (M1) | kok.innerHTML = `<main class="ekran defter-ekran">${ust('#/', 'Dükkân defteri', `<span class="rozet">${ikon('kisi')}${li
app/src/ekranlar.ts:286 M1-sapka: şapkalı harf (M1) | <ul class="liste"><li><span>Makas, makine, dükkân sesleri</span>${anahtar('Sesler', A.ses, 'ses')}</li><li><span>Titreşi
app/src/ekranlar.ts:349 M1-sapka: şapkalı harf (M1) | { baslik: 'Dükkân defteri', govde: 'Müdavimler “her zamanki gibi” der. Defterde yazanı bilirsin, eksik kalanı “Geçen sef
app/src/ekranlar.ts:359 M1-sapka: şapkalı harf (M1) | <div class="alt" style="grid-template-columns:auto minmax(0,1fr)"><button class="fayans buyuk" data-y="-1" ${i ? '' : 'd
app/src/ekranlar.ts:461 M1-sapka: şapkalı harf (M1) | const TAM_PAKET_ICERIK = ['Kalfa\'nın 53–200. görevleri ve Sınıf 3–8: 1.348 müşteri', 'Müdavimler ve dükkân defteri', 'G
app/src/ekranlar.ts:466 M1-sapka: şapkalı harf (M1) | <section class="is"><div class="tabela vidali"><h2 class="baslik b-l">Dükkânın tamamı</h2>
app/src/liveops.ts:75 M1-sapka: şapkalı harf (M1) | <section class="is"><div class="tabela vidali"><h2 class="baslik b-l">Dükkânın duvarı</h2><p class="kucuk soluk" style="
app/src/liveops.ts:80 M1-sapka: şapkalı harf (M1) | <div class="alt"><a class="fayans kobalt buyuk" href="#/">Dükkâna dön</a></div></main>`;
app/src/oyun.ts:372 M1-sapka: şapkalı harf (M1) | return `<h2 class="baslik kucuk satir">${ikon('defter')}Dükkân defteri</h2>${gorev.musteri.startsWith('mud-') ? `<div cl
app/src/oyun.ts:554 M1-sapka: şapkalı harf (M1) | s += `<section class="defter tabela vidali" aria-label="${gorev.foto ? 'Hedef fotoğraf' : 'Dükkân defteri'}">${gorev.fot
app/src/oyun.ts:563 M1-sapka: şapkalı harf (M1) | s += `<div class="alt">${gorev.deste.length ? `<button class="fayans dar-ozel" data-e="cekmece" data-c="soru">${ikon('so
app/src/oyun.ts:569 M1-sapka: şapkalı harf (M1) | if (S.cekmece === 'defter') s += `<div class="cekmece acik" role="dialog" aria-label="Dükkân defteri"><div class="tabela
app/src/sonuc.ts:144 orta-nokta: ayraç olarak orta nokta (ARAYUZ_KURALLARI 94) | return `${p.join(' · ')} = <b class="sayi">${G.puan}</b>`;
app/src/sonuc.ts:177 orta-nokta: ayraç olarak orta nokta (ARAYUZ_KURALLARI 94) | const alt = G ? `Puan ${G.puan}/110 · ${G.soru} soru${G.sure ? ` · ${sureYaz(G.sure.aktifMs)}` : ''}` : `${B.d.gorevler[
app/src/sonuc.ts:236 M1-sapka: şapkalı harf (M1) | else if (B.aktif.kaynak === 'etkinlik') s += `<a class="fayans buyuk" href="#/susler" aria-label="Süs fayansları">${ikon
app/src/sonuc.ts:262 M1-sapka: şapkalı harf (M1) | s += `<section class="tepki tabela vidali"><h2 class="baslik b-l">Dükkânı kapatma vakti</h2><p class="kucuk soluk" style
app/src/sonuc.ts:264 M1-sapka: şapkalı harf (M1) | s += `<div class="alt"><a class="fayans buyuk" href="#/" aria-label="Ana menü">${ikon('sandalye')}</a><a class="fayans k
app/src/temel.ts:61 M1-sapka: şapkalı harf (M1) | 3: 'Dükkân defteri. Müdavimler "her zamanki gibi" der; defterde eksik kalanı "geçen sefer" kartıyla sor.',
app/src/temel.ts:83 M1-sapka: şapkalı harf (M1) | 1: 'Hoş geldin evlat. Bu dükkânda önce dinlemeyi öğrenirsin, sonra kesmeyi: müşteri ne derse milimini bul, makineyi ona 
app/src/temel.ts:90 M1-sapka: şapkalı harf (M1) | 8: 'Sakal, kalabalık, birbirini tutmayan laflar... Artık her şeyi gördün. Bu sınıfı bitirince dükkânı sana bırakıyorum.'
app/src/test.ts:114 M1-sapka: şapkalı harf (M1) | kok.innerHTML = `<main class="ekran iki"><header class="ust"><a class="fayans kare" href="#/" aria-label="Ana menü">${ik
metin-kural: 27 bulgu
```

## koz-hesabi

```
app/src/i18n/tr.ts:13 M1-sapka: şapkalı harf (M1) | 'bolum.resmiDeneme': 'Resmî deneme',
app/src/i18n/tr.ts:14 M1-sapka: şapkalı harf (M1) | 'bolum.resmiAcilamadi': 'Resmî deneme açılamadı.',
app/src/i18n/tr.ts:280 M1-sapka: şapkalı harf (M1) | 'hata.denemeYok': 'Bu elin resmî denemesi kapanmış. Eli alıştırma olarak oynayabilirsin.',
app/src/i18n/tr.ts:296 M1-sapka: şapkalı harf (M1) | 'hata.sikayetKendin': 'Kendini şikâyet edemezsin.',
app/src/i18n/tr.ts:333 M1-sapka: şapkalı harf (M1) | 'oyun.resmiAnalizKapali': 'Resmî denemede analiz kapalı',
app/src/i18n/tr.ts:349 M1-sapka: şapkalı harf (M1) | 'oyun.resmiKapali': 'Resmî denemede kapalı.',
app/src/i18n/tr.ts:372 M1-sapka: şapkalı harf (M1) | 'oyun.resmiTamamlanmadi': 'Resmî deneme tamamlanmadı{hata}. Sıralamaya girmez.',
app/src/i18n/tr.ts:373 M1-sapka: şapkalı harf (M1) | 'oyun.resmi': 'Resmî',
app/src/i18n/tr.ts:375 M1-sapka: şapkalı harf (M1) | 'oyun.resmiGonderiliyor': 'Resmî sonuç gönderiliyor',
app/src/i18n/tr.ts:413 M1-sapka: şapkalı harf (M1) | 'gunluk.saatFarkiNot': 'Bu cihazda bugün {cihaz}, sunucuya göre {sunucu}. Resmî deneme ve sıralama sunucu gününe göre aç
app/src/i18n/tr.ts:416 M1-sapka: şapkalı harf (M1) | 'giris.notSiralama': 'Giriş resmî günlük deneme, sıralama, arkadaşlar ve cihazlar arası kayıt içindir.',
app/src/i18n/tr.ts:451 M1-sapka: şapkalı harf (M1) | 'puan.k2': 'Her ipucu 10, her geri alma 15 puan düşürür. Yardımla tutturulan el en az 40 alır. Resmî denemede analiz kap
app/src/i18n/tr.ts:485 M1-sapka: şapkalı harf (M1) | 'sira.sikayetNot': 'Ad uygunsuzsa şikâyet et. Yeterince oyuncu şikâyet edince ad sıfırlanır.',
app/src/i18n/tr.ts:486 M1-sapka: şapkalı harf (M1) | 'sira.sikayetAlindi': 'Şikâyetin alındı.',
app/src/i18n/tr.ts:487 M1-sapka: şapkalı harf (M1) | 'sira.sikayetEt': 'Şikâyet et',
app/src/i18n/tr.ts:489 M1-sapka: şapkalı harf (M1) | 'baglam.resmiAlt': '{rol}, {tip}, resmî',
app/src/i18n/tr.ts:603 M1-sapka: şapkalı harf (M1) | 'gunluk.resmiTamamlanmadi': 'Resmî, tamamlanmadı',
app/src/i18n/tr.ts:604 M1-sapka: şapkalı harf (M1) | 'gunluk.resmiSuruyor': 'Resmî, sürüyor',
app/src/i18n/tr.ts:605 M1-sapka: şapkalı harf (M1) | 'gunluk.resmiTekHak': 'Resmî deneme, tek hak',
app/src/i18n/tr.ts:606 M1-sapka: şapkalı harf (M1) | 'gunluk.resmiGetiriliyor': 'Resmî durum getiriliyor',
app/src/i18n/tr.ts:611 M1-sapka: şapkalı harf (M1) | 'gunluk.baglantiNot': 'Resmî deneme ve sıralama bağlantı gelince açılır. Eller şimdilik alıştırma.',
app/src/i18n/tr.ts:612 M1-sapka: şapkalı harf (M1) | 'gunluk.notSunucusuz': 'Resmî deneme ve günlük sıralama hesapla birlikte açılacak. O zamana kadar eller alıştırmadır, pu
app/src/i18n/tr.ts:613 M1-sapka: şapkalı harf (M1) | 'gunluk.notMisafir': 'Resmî deneme ve sıralama için giriş yap. Misafir olarak eller alıştırmadır.',
app/src/i18n/tr.ts:614 M1-sapka: şapkalı harf (M1) | 'gunluk.notHesap': 'Günün üç eli herkes için aynıdır. Resmî denemede her yardım puandan düşer. Eşit puanda süresi kısa o
app/src/i18n/tr.ts:621 M1-sapka: şapkalı harf (M1) | 'gunluk.resmiNot': 'Bu el için tek resmî hakkın var. Hedef süre {sure}. Süre yalnız eşit puanda sırayı belirler. İpucu 1
app/src/i18n/tr.ts:647 M1-sapka: şapkalı harf (M1) | 'ayar.analizAcikNot': 'Yıldızı etkiler. Resmî denemede analiz kapalı',
metin-kural: 26 bulgu
```

## minik-oyun-kutusu

```
src/components/ParentPanel.tsx:253 M1-sapka: şapkalı harf (M1) | ? "Ödeme hâlâ onay bekliyor. Onaylanınca bu düğmeye yeniden dokunun."
src/games/collection/books.ts:132 M1-sapka: şapkalı harf (M1) | sailboat: "Yelkenliyi rüzgâr iter.",
src/games/guest/logic.ts:364 M1-sapka: şapkalı harf (M1) | name: "Şeker kâsesi",
src/games/helper/logic.ts:477 M1-sapka: şapkalı harf (M1) | thing("paper", "Kâğıt", "kagit-top", 13, "bin", "Kâğıdı çöpe at!"),
src/games/paint/FreeCanvas.tsx:388 M1-sapka: şapkalı harf (M1) | aria-label="Yeni kâğıt"
src/games/paint/FreeCanvas.tsx:438 M1-sapka: şapkalı harf (M1) | aria-label="Kâğıt"
src/games/paint/logic.ts:200 M1-sapka: şapkalı harf (M1) | text: "Bir damga seç, kâğıda dokun!",
src/games/rain/logic.ts:157 M1-sapka: şapkalı harf (M1) | { text: "Bahçe rengârenk oldu!", voice: v("rain-all-bloom-3") },
src/games/tidy/logic.ts:450 M1-sapka: şapkalı harf (M1) | name: "Kâse",
src/lib/credits.ts:594 M1-sapka: şapkalı harf (M1) | "Hediye paketi kartı: açılmış kutudan kollarını açıp çıkan oyuncak ayı, yanında yırtık kâğıt ve kurdele (GPT-6.1-Sol, ke
src/lib/credits.ts:614 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım seçim kartı: tezgâha gömülü beyaz lavabo, lekeli tabak ve sünger (kurucunun ChatGPT paketi 133)",
src/lib/credits.ts:969 M1-sapka: şapkalı harf (M1) | "Hediye paketi: kırmızı kâğıda sarılı, sarı kurdeleli kutu (paket 218, GPT-6.1-Sol, kendi üretimimiz, 2026-11-16)",
src/lib/credits.ts:974 M1-sapka: şapkalı harf (M1) | "Hediye paketi: kâğıdı yırtılmış kutu (paket 218, GPT-6.1-Sol, kendi üretimimiz, 2026-11-16)",
src/lib/credits.ts:1214 M1-sapka: şapkalı harf (M1) | "Buruşturulmuş kâğıt top (kurucunun ChatGPT paketi 90)",
src/lib/credits.ts:2470 M1-sapka: şapkalı harf (M1) | "Sofrayı Kur: boş kâse (kurucunun ChatGPT paketi 95)",
src/lib/credits.ts:2600 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım, turuncu plastik çocuk kâsesi (kurucunun ChatGPT paketi 110)",
src/lib/credits.ts:2606 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2611 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2616 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2621 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2626 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2631 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2636 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2641 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2646 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2651 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, kuru hâli ıslağın gövdesine oturtuldu, ikisi tek kesim kutusuyla, e
src/lib/credits.ts:2675 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım, pencere (ikinci kirli hâli) (kurucunun ChatGPT paketi 124)",
src/lib/credits.ts:2685 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım, lekeli masa (ikinci kirli hâli) (kurucunun ChatGPT paketi 156)",
src/lib/credits.ts:2695 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım, oyuncak rafı (ikinci kirli hâli) (kurucunun ChatGPT paketi 124)",
src/lib/credits.ts:2706 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kirli hâli temiz tabağın kesimine oturtuldu (aynı kutu ve saydamlık), WebP",
src/lib/credits.ts:2711 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kirli hâli temiz tabağın kesimine oturtuldu (aynı kutu ve saydamlık), WebP",
src/lib/credits.ts:2715 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım, halı ve yer (ikinci kirli hâli) (kurucunun ChatGPT paketi 124)",
src/lib/credits.ts:2720 M1-sapka: şapkalı harf (M1) | "Ters çevrilmiş kırmızı kâğıt bardak (kurucunun ChatGPT paketi 117)",
src/lib/credits.ts:3506 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3511 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3516 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3521 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3526 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3531 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3551 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3556 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3566 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3571 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3581 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3586 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, kenar taşması temizlendi, ızgaradan kesildi, iki hâli tek çerçevede, WebP",
src/lib/credits.ts:3975 M1-sapka: şapkalı harf (M1) | "Yavru su aygırı tezgâhın arkasında, ağzı kocaman açık, temiz süt dişleri, yumuşak 3D (paket 191, GPT 6.1 Sol)",
src/lib/credits.ts:3995 M1-sapka: şapkalı harf (M1) | "Kız çocuğu (kıvırcık saç, sarı pijama) tezgâhın arkasında, ağzı kocaman açık, temiz süt dişleri, yumuşak 3D (paket 191,
src/lib/credits.ts:4015 M1-sapka: şapkalı harf (M1) | "Erkek çocuğu (kestane saç, yeşil pijama) tezgâhın arkasında, ağzı kocaman açık, temiz süt dişleri, yumuşak 3D (paket 19
src/lib/credits.ts:4035 M1-sapka: şapkalı harf (M1) | "Köpek yavrusu tezgâhın arkasında, ağzı kocaman açık, temiz süt dişleri, yumuşak 3D (paket 191, GPT 6.1 Sol)",
src/lib/credits.ts:4400 M1-sapka: şapkalı harf (M1) | "Cam kâsede renkli bayram şekerleri, Minik Misafir, yumuşak 3D (kurucunun ChatGPT paketi 176)",
src/lib/credits.ts:4580 M1-sapka: şapkalı harf (M1) | "Minik Yardımcı: içinde bir elma olan meyve kâsesi (paket 192, GPT 6.1 Sol)",
src/lib/credits.ts:4581 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, GPT'nin koruduğu çerçeveyle boş kâseye oturtuldu (dış çizgi en çok 1 px), yalnız elmanın kend
src/lib/credits.ts:4585 M1-sapka: şapkalı harf (M1) | "Minik Yardımcı: içinde bir elma ve bir muz olan meyve kâsesi (paket 192, GPT 6.1 Sol)",
src/lib/credits.ts:4586 M1-sapka: şapkalı harf (M1) | "macenta zemin kaldırıldı, GPT'nin koruduğu çerçeveyle boş kâseye oturtuldu (dış çizgi en çok 2 px, muzun örttüğü arka k
src/lib/credits.ts:4665 M1-sapka: şapkalı harf (M1) | "Evi Toparlayalım: bulaşık makinesinin rafında turuncu plastik kâse (paket 192, GPT 6.1 Sol)",
src/lib/credits.ts:5175 M1-sapka: şapkalı harf (M1) | "Benoît.Déchaut",
src/lib/credits.ts:6008 M1-sapka: şapkalı harf (M1) | "Şehir sokağı: dükkân cepheleri, geniş kaldırım ve yol (paket 215, GPT-6-Astra)",
src/lib/credits.ts:6027 M1-sapka: şapkalı harf (M1) | ["cues/blank-paper", "Boş resim kâğıdı"],
src/lib/credits.ts:6315 M1-sapka: şapkalı harf (M1) | "Yelkenli: rüzgârda yelken ve dalga",
src/lib/credits.ts:6322 M1-sapka: şapkalı harf (M1) | ["/assets/audio/fx/stamp.m4a", "Kâğıda damga"],
src/lib/credits.ts:6323 M1-sapka: şapkalı harf (M1) | ["/assets/audio/fx/stamp-2.m4a", "Kâğıda damga (2. çekim)"],
src/lib/credits.ts:6324 M1-sapka: şapkalı harf (M1) | ["/assets/audio/fx/stamp-3.m4a", "Kâğıda damga (3. çekim)"],
src/lib/credits.ts:6326 M1-sapka: şapkalı harf (M1) | ["/assets/audio/fx/paper-slide.m4a", "Kâğıt kayması"],
src/lib/credits.ts:6837 M1-sapka: şapkalı harf (M1) | "ızgaradan kesildi, arka plan kaldırıldı, WebP (bir şeyin iki hâli aynı çerçeveyle)",
src/lib/household.ts:113 M1-sapka: şapkalı harf (M1) | thing("toilet-paper", "Tuvalet kâğıdı", "Tuvalet kâğıdını"),
src/lib/places.ts:45 M1-sapka: şapkalı harf (M1) | thing("counter", "Mutfak tezgâhı", "Mutfak tezgâhını"),
src/lib/sounds.ts:56 M1-sapka: şapkalı harf (M1) | item("wind", "Rüzgâr", "Rüzgârı", "Vuuuu"),
metin-kural: 67 bulgu
```

## sticky-ten

```
client/src/i18n-en.ts:501 M1-sapka: şapkalı harf (M1) | "Her elin başında sana gizli bir renk çıkar. Yalnızca sen görürsün. El sonunda elinde kalan kendi renk kartların artı, d
client/src/i18n-en.ts:503 M1-sapka: şapkalı harf (M1) | "Doğru! Mavi 9 ve 7 elinde kalırsa el sonunda +16 yazar. Bitirmek her zaman kazandırmaz: bazen rengini saklamak daha kâr
client/src/Privacy.tsx:63 M1-sapka: şapkalı harf (M1) | <li>Diğer talepler için <Mail /> adresine yaz. En geç 30 gün içinde yanıtlarız. Kişisel Verileri Koruma Kurulu'na şikâye
client/src/Tutorial.tsx:54 M1-sapka: şapkalı harf (M1) | text: "Her elin başında sana gizli bir renk çıkar. Yalnızca sen görürsün. El sonunda elinde kalan kendi renk kartların a
client/src/Tutorial.tsx:56 M1-sapka: şapkalı harf (M1) | after: 'Doğru! Mavi 9 ve 7 elinde kalırsa el sonunda +16 yazar. Bitirmek her zaman kazandırmaz: bazen rengini saklamak d
metin-kural: 5 bulgu
```

## mahalle-donusumu

```
src/i18n/tr-ek.ts:463 M1-sapka: şapkalı harf (M1) | 'ayar.dokuAciklama': 'Mantar ve kâğıt dokusu',
src/i18n/tr.ts:273 M1-sapka: şapkalı harf (M1) | 'besli.hikaye': 'Mahallenin kendi hikâyesi de var.',
metin-kural: 2 bulgu
```

## ezber-bozan

```
app/src/ekranlar.ts:365 M1-sapka: şapkalı harf (M1) | const KADEMELER = ['Çırak', 'Kalfa', 'Usta', 'Hayalî'], CIKIS_ORANI = 0.2;
metin-kural: 1 bulgu
```

## kapi-ustasi

```
app/src/i18n/tr.ts:432 M1-sapka: şapkalı harf (M1) | 'aciklama.kimondeTemasli': 'Pullar hâlâ karşı karşıya: bu sayı yalnız mesafeyi ölçer, kimin iyi durumda olduğunu değil.'
metin-kural: 1 bulgu
```

## halka-kelime

```
src/variants/ek.ts:25 M1-sapka: şapkalı harf (M1) | { id: "hal", label: "hâl eki", templates: ["(y)A", "(y)I", "DA", "DAn", "(n)In", "(y)lA"] },
metin-kural: 1 bulgu
```

