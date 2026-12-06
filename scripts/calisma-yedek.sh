#!/bin/sh
# Çalışma yapısının makine dışı yedeği (kurucu 29 Kasım: "bu yapının yedeği olsun"). Git'te olmayan ortak kurallar, şablonlar,
# harness ölçüm kayıtları ve Claude bellekleri şifrelenip Google Drive'a (asyworks0, gdrive:asyworks-yedek/calisma) gider; son 14 kopya.
#   sh scripts/calisma-yedek.sh           → yükler
#   sh scripts/calisma-yedek.sh dogrula   → son kopyayı indirip açar, dosya sayısını yazar
# Gizli değerler (~/.oyun-ortak) BU YEDEĞE GİRMEZ. Git depoları (oyunlar, oyun-ortak, harness, panel) GitHub'da; burada yalnız git dışı kısımları.
# Şifre ve Drive bağlantısı disari-yedek.sh ile aynı (rclone crypt, parola ~/.oyun-ortak/yedek-parola.txt, ekrana yazılmaz).
set -eu
RC=${RCLONE:-$(ls "$LOCALAPPDATA"/Microsoft/WinGet/Packages/Rclone.Rclone_*/rclone-*/rclone.exe 2>/dev/null | tail -1)}
[ -n "$RC" ] && [ -x "$RC" ] || { echo "rclone bulunamadı" >&2; exit 1; }
PF="$HOME/.oyun-ortak/yedek-parola.txt"
[ -s "$PF" ] || { echo "parola dosyası yok: $PF" >&2; exit 1; }
PAROLA_OBS=$(sed '1s/^\xEF\xBB\xBF//' "$PF" | head -n 1 | tr -d '\r\n' | "$RC" obscure -)
export RCLONE_CONFIG_GSIFRELI_TYPE=crypt RCLONE_CONFIG_GSIFRELI_REMOTE=gdrive:asyworks-yedek RCLONE_CONFIG_GSIFRELI_PASSWORD="$PAROLA_OBS"
unset PAROLA_OBS
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT

if [ "${1:-}" = dogrula ]; then
  UZAK=$("$RC" lsf gsifreli:calisma 2>/dev/null | sort | tail -n 1)
  [ -n "$UZAK" ] || { echo "Drive'da çalışma yedeği yok" >&2; exit 1; }
  "$RC" copyto "gsifreli:calisma/$UZAK" "$GECICI/$UZAK" -q
  echo "$UZAK: $(tar -tf "$GECICI/$UZAK" | grep -vc '/$') dosya, açılıyor: $(tar -xf "$GECICI/$UZAK" -C "$GECICI" && echo tamam)"
  exit 0
fi

O=/c/Projeler/oyunlar
AD="calisma-$(date -u +%Y%m%dT%H%MZ)"
# Listede olmayan yol varsa atlanır (tar uyarısı değil hata olmasın diye önce süzülür).
# Kapsam (kurucu 6 Aralık): oyunlar, makaleler, hikâyeler; uygulama, iş ve araçlar şimdilik yok. Harness 1.3'te yedek.mjs devralır.
M=/c/Projeler/makaleler; H=/c/Projeler/hikayeler
set -- "$O/CLAUDE.md" "$O/_ortak"/*.md "$O/_ortak/oturum.ps1" "$O/_ortak/bakim.ps1" "$O/_ortak/fikirler" "$O/_ortak/sablon-on-calisma" \
       "$O/_ortak/marka" "$O/_ortak/kelime" "$O/_ortak/arsiv" "$O/_ortak/harness/olcum" "$O/_ortak/harness/butce.csv" "$HOME/.claude/projects"/*/memory \
       "$H/_ortak" "$M/_ortak" "$M/_fikir-paketi" "$M/IAC_Jammer" "$M"/m*/kaynak
VAR=""; for y in "$@"; do [ -e "$y" ] && VAR="$VAR
$y"; done
printf '%s\n' "$VAR" | sed '/^$/d' > "$GECICI/liste"
# Gizli dosya kalıpları ve üretim çıktıları girmez (gizli değerler yalnız disari-yedek.sh'de).
tar -cf "$GECICI/$AD.tar" --exclude=node_modules --exclude=.git --exclude=.next --exclude=dist --exclude=out --exclude=test-results \
    --exclude=__pycache__ --exclude=.pytest_cache --exclude=.playwright-mcp --exclude=graphify-out --exclude='*.tmp' --exclude=logs \
    --exclude='.env' --exclude='.env.*' --exclude='*.env' --exclude='*.pem' --exclude='*.key' --exclude='*.jks' --exclude='*.jwk' --exclude='*.p12' \
    -T "$GECICI/liste" 2>/dev/null
"$RC" copyto "$GECICI/$AD.tar" "gsifreli:calisma/$AD.tar" -q
"$RC" lsf gsifreli:calisma | sort | head -n -14 | while IFS= read -r f; do "$RC" deletefile "gsifreli:calisma/$f" -q; done
echo "çalışma yedeği: $AD ($(du -k "$GECICI/$AD.tar" | cut -f1) KB, $(tar -tf "$GECICI/$AD.tar" | grep -vc '/$') dosya), Drive'da $("$RC" lsf gsifreli:calisma | wc -l) kopya"
