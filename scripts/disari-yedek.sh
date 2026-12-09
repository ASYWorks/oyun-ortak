#!/bin/sh
# Makine dışı yedek (Codex işletim önerisi, kurucu 25 Kasım): son geçerli canlı yedek şifrelenip Google Drive'a (asyworks0) gider.
#   sh scripts/disari-yedek.sh            → yükler, son 7'yi tutar
#   sh scripts/disari-yedek.sh dogrula    → son yüklenen kopyayı indirip çözer, özetini yereldekiyle karşılaştırır
# Şifre: rclone crypt (dosya içeriği ve adı). Parola ~/.oyun-ortak/yedek-parola.txt (kurucu yazdı, parola yöneticisinde de var);
# rclone.conf'a yazılmaz, ekrana ve günlüğe yazılmaz. Drive bağlantısı: rclone remote "gdrive" (scope drive.file).
# Not: rclone'un ortak Google client_id'si 2026'da kapanıyor; kendi client_id açılınca `rclone config update gdrive client_id=…`.
# pipefail (iç denetim 9 Ara 2. tur): boru hattında tar düşerse betik durur (kesik arşiv yüklenmez). Bu yüzden yokluğu olağan
# olan aramalar (ls, lsf, yerel sha256sum) "|| true" ile biter.
set -eu -o pipefail
cd "$(dirname "$0")/.."
RC=${RCLONE:-$(ls "$LOCALAPPDATA"/Microsoft/WinGet/Packages/Rclone.Rclone_*/rclone-*/rclone.exe 2>/dev/null | tail -1 || true)}
[ -n "$RC" ] && [ -x "$RC" ] || { echo "rclone bulunamadı" >&2; exit 1; }
PF="$HOME/.oyun-ortak/yedek-parola.txt"
[ -s "$PF" ] || { echo "parola dosyası yok: $PF" >&2; exit 1; }
# BOM, satır sonu ve sondaki boşluk atılır; parola değişkende kalır, hiçbir yere yazdırılmaz.
PAROLA_OBS=$(sed -n '1{s/^\xEF\xBB\xBF//;p;q;}' "$PF" | tr -d '\r\n' | "$RC" obscure -)
export RCLONE_CONFIG_GSIFRELI_TYPE=crypt RCLONE_CONFIG_GSIFRELI_REMOTE=gdrive:asyworks-yedek RCLONE_CONFIG_GSIFRELI_PASSWORD="$PAROLA_OBS"
unset PAROLA_OBS
SON=$(sh scripts/yedek.sh son canli) || { echo "geçerli canlı yedek yok" >&2; exit 1; }
AD=$(basename "$SON")
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT

if [ "${1:-}" = dogrula ]; then
  UZAK=$("$RC" lsf gsifreli:canli 2>/dev/null | sort | tail -n 1 || true)
  [ -n "$UZAK" ] || { echo "Drive'da yedek yok" >&2; exit 1; }
  "$RC" copyto "gsifreli:canli/$UZAK" "$GECICI/$UZAK" -q
  mkdir "$GECICI/ac"; tar -xf "$GECICI/$UZAK" -C "$GECICI/ac"
  Y=$(basename "$UZAK" .tar)
  for f in roller.sql sema.sql veri.sql; do
    a=$(sha256sum "$GECICI/ac/$Y/$f" | cut -c1-16); b=$(sha256sum "$HOME/.oyun-ortak/yedek/canli/$Y/$f" 2>/dev/null | cut -c1-16 || true)
    echo "$f: Drive $a, yerel ${b:-yok} $([ "$a" = "$b" ] && echo aynı || echo FARKLI)"
  done
  IU=$("$RC" lsf gsifreli:imza 2>/dev/null | sort | tail -n 1 || true)
  if [ -n "$IU" ]; then
    # İç denetim 9 Ara 2. tur: imza anahtarları da diske açık yazılmaz; gizli doğrulaması gibi rclone cat | tar akışıyla.
    "$RC" cat "gsifreli:imza/$IU" | tar -tf - | { grep -v '/$' || true; } | while IFS= read -r f; do
      a=$("$RC" cat "gsifreli:imza/$IU" | tar -xOf - "$f" | sha256sum | cut -c1-16 || true); b=$(sha256sum "$HOME/$f" 2>/dev/null | cut -c1-16 || true)
      echo "imza $f: $([ "$a" = "$b" ] && echo aynı || echo FARKLI)"; done
  else echo "Drive'da imza yedeği yok"; fi
  GU=$("$RC" lsf gsifreli:gizli 2>/dev/null | sort | tail -n 1 || true)
  if [ -n "$GU" ]; then
    # İç denetim 9 Ara #10: gizli içerik diske açık yazılmaz; liste ve özet rclone cat | tar akışıyla (dosya başına bir indirme, küçük dosyalar).
    "$RC" cat "gsifreli:gizli/$GU" | tar -tf - | { grep -v '/$' || true; } | while IFS= read -r f; do
      a=$("$RC" cat "gsifreli:gizli/$GU" | tar -xOf - "$f" | sha256sum | cut -c1-16 || true); b=$(sha256sum "$HOME/$f" 2>/dev/null | cut -c1-16 || true)
      echo "gizli $f: $([ "$a" = "$b" ] && echo aynı || echo FARKLI)"; done
    # İki yönlü (güvenlik 9 Ara D-1): yerelde olup arşivde olmayan gizli dosya.
    ARS=$("$RC" cat "gsifreli:gizli/$GU" | tar -tf -)
    (cd "$HOME" && ls .oyun-ortak/*.env .oyun-ortak/*/.env .oyun-ortak/*/*.env 2>/dev/null || true) | while IFS= read -r f; do
      printf '%s\n' "$ARS" | grep -qxF "$f" || echo "gizli $f: YEDEKTE YOK"; done
  else echo "Drive'da gizli yedeği yok"; fi
  exit 0
fi

tar -cf "$GECICI/$AD.tar" -C "$(dirname "$SON")" "$AD"
"$RC" copyto "$GECICI/$AD.tar" "gsifreli:canli/$AD.tar" -q
# Son 7 kopya kalır.
"$RC" lsf gsifreli:canli | sort | head -n -7 | while IFS= read -r f; do "$RC" deletefile "gsifreli:canli/$f" -q; done
# IMZA_YEDEGI (kurucu 30 Kasım, ST-3): mobil imza anahtarları (~/*-imza/ klasörleri ve ~/.oyun-ortak/*/*.jks|*.keystore)
# aynı şifreyle gsifreli:imza altına; içerik okunmaz, yalnız dosya olarak paketlenir. Son 7 kopya kalır.
IMZALAR=$(cd "$HOME" && { ls -d *-imza 2>/dev/null; ls .oyun-ortak/*/*.jks .oyun-ortak/*/*.keystore 2>/dev/null; } || true)
if [ -n "$IMZALAR" ]; then
  IAD="imza-$(date +%Y%m%d-%H%M%S).tar"
  # Güvenlik 9 Ara (Z-5): imza tar'ı da diske şifresiz yazılmaz; akış doğrudan şifreli uzağa.
  (cd "$HOME" && printf '%s\n' "$IMZALAR" | tar -cf - -T -) | "$RC" rcat "gsifreli:imza/$IAD" -q
  "$RC" lsf gsifreli:imza | sort | head -n -7 | while IFS= read -r f; do "$RC" deletefile "gsifreli:imza/$f" -q; done
  echo "imza yedeği: $(printf '%s\n' "$IMZALAR" | wc -l) öğe, Drive'da $("$RC" lsf gsifreli:imza | wc -l) kopya"
fi
# GIZLI_YEDEGI (kurucu 8 Aralık): ~/.oyun-ortak altındaki .env gizli dosyaları (Remzle içerik tuzu gibi yeniden üretilemeyen
# değerler dahil) aynı şifreyle gsifreli:gizli altına; içerik okunmaz, yazdırılmaz, yalnız dosya olarak paketlenir. Parola dosyaları
# (yedek-parola.txt, supabase-parolalar.txt) girmez. Son 14 kopya kalır.
GIZLILER=$(cd "$HOME" && ls .oyun-ortak/*.env .oyun-ortak/*/.env .oyun-ortak/*/*.env 2>/dev/null || true)
if [ -n "$GIZLILER" ]; then
  GAD="gizli-$(date +%Y%m%d-%H%M%S).tar"
  # İç denetim 9 Ara #10: şifresiz tar diske yazılmaz; tar akışı doğrudan şifreli uzağa (rclone rcat, crypt).
  (cd "$HOME" && printf '%s\n' "$GIZLILER" | tar -cf - -T -) | "$RC" rcat "gsifreli:gizli/$GAD" -q
  # Güvenlik 9 Ara D-1: borunun çıkışı yalnız rcat'inki; tar düşerse kesik arşiv yüklenir. Arşivdeki dosya sayısı yerelle
  # tutmazsa hata ver ve eski sağlam kopyaları döndürme (silme).
  BEK=$(printf '%s\n' "$GIZLILER" | wc -l); VAR=$("$RC" cat "gsifreli:gizli/$GAD" | tar -tf - 2>/dev/null | grep -vc '/$' || true)
  if [ "$VAR" -ne "$BEK" ]; then echo "HATA gizli yedeği: arşivde $VAR dosya, beklenen $BEK; eski kopyalar silinmedi"; exit 1; fi
  "$RC" lsf gsifreli:gizli | sort | head -n -14 | while IFS= read -r f; do "$RC" deletefile "gsifreli:gizli/$f" -q; done
  echo "gizli yedeği: $(printf '%s\n' "$GIZLILER" | wc -l) dosya, Drive'da $("$RC" lsf gsifreli:gizli | wc -l) kopya"
fi
echo "dışarı yedek: $AD ($(du -k "$GECICI/$AD.tar" | cut -f1) KB), Drive'da $("$RC" lsf gsifreli:canli | wc -l) kopya"
