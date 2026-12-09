# Yapılacaklar

Her satır bir iş. Durum kutusu: `[ ]` açık, `[~]` sürüyor, `[x]` bitti, `[-]` iptal. Alanlar ` | ` ile ayrılır:
kimlik | ne | karar: kim, hangi tarih | son: YYYY-AA-GG ya da sırası gelince | kanıt: commit, test ya da ekran (bitince zorunlu).
Kurucu kararı bekleyen madde `karar: kurucu bekliyor` yazar; oturum açılınca bu maddelerin hepsi kurucuya sorulur, cevap tarihle karar alanına yazılır.
Madde silinmez; biten `[x]` olur ve kanıtı yazılır. Oturum açılınca harness kancası açık maddeleri ve tarihi gelenleri gösterir.

- [ ] OO-1 | islev-gonder TOCTOU: içerik geçici kopyaya, `--workdir` ile gönder (YAPI Z-1, güvenlik 9 Ara) | karar: hub 9 Ara | son: 2026-12-11 (0.31.3)
- [ ] OO-2 | goc-gonder "kirli göç canlıya gitmez" kuralına test (ana akışa kanca) | karar: oyun-qa 9 Ara | son: 2026-12-11
- [ ] OO-3 | REF kopyalarını ajan-kapisi REF'ine bağla (icerik-yukle, yayinla, haftalik-rapor, panel-notlar; .sh/.ts kalabilir) | karar: kod-gozden-gecirici 9 Ara | son: 0.31.x
- [ ] OO-4 | ortakKapi "harness modülü yok" ve "zorunlu kurulum eksik" dallarına test | karar: güvenlik 9 Ara | son: 2026-12-11
- [ ] OO-5 | calisma-yedek.sh: harness'te çağıran yoksa sil, YAPI'dan çıkar | karar: kod-gozden-gecirici 9 Ara | son: harness taşımasından önce
- [ ] OO-6 | disari-yedek dogrula: canlı yedeği copyto ile diske indirmeden karşılaştır | karar: harness iç denetim 9 Ara | son: 0.31.x
- [ ] OO-7 | pipefail'li disari-yedek'in ilk gerçek koşusu: 9 Ara 11:00 gunluk.log kabul kanıtı | karar: oyun-qa 9 Ara | son: 2026-12-09
- [x] OO-8 | Test projesi servis anahtarı gizli-ile'de yok; Remzle yüklemesi CLI'den aldı (kurucu 9 Ara onayı). Kalıcı yol | karar: kurucu 9 Ara "harness'a sor" → harness (a): servis-test, yalnız test projesi; scripts/gizli-kaydet.mjs (SUPABASE_URL+SERVIS, korumali-yukle ile aynı ad) 4 denetçi ONAY; kurucu 9 Ara tek seferlik onayıyla anahtar kaydedildi (gizli-kaydet çıkış 0; gizli-ile servis-test ile test deposu okuması 200). Kullanım: gizli-ile servis-test -- node scripts/korumali-yukle.mjs ...; anahtar yenilenirse dosyadaki satır elle değil kurucu kararıyla silinip yeniden kaydedilir | kanıt: commit 5ebecb7, 8257a8c, 8ab13a3, ec5cd3d; test scripts/gizli-kaydet.test.mjs (npm test 235/235); ekran: gizli-kaydet "eklendi SUPABASE_URL, SERVIS", test deposu okuması durum 200 | son: 0.31.3
- [ ] OO-9 | test:sunucu bellek yetince (~3,2 GB) 0.31.3 öncesi koşu (ağır iş sırası) | karar: hub | son: 2026-12-11
- [ ] OO-10 | OO-8 denetim artıkları (9 Ara, düşük): gizli-ile `servis` ile `servis-test` birlikte verilirse çıkış 2 (D2); gizli-uret/gizli-kaydet yazma bloğu tek kaynak `kaydet()` (kod); gizli-uret servis-test reddine test; koru'da `gizli-ile servis*` yalnız izinli betiklerle (D3, harness'e) | karar: hub | son: 0.31.x
