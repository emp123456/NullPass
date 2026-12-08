#!/usr/bin/env bash
# Instala o NullPass como aplicativo do sistema (atalho no menu de aplicativos).
# Corrige degradação ao longo dos dias: instala uma cópia no SSD local
# (~/.local/share/nullpass) em vez de rodar direto do HD externo em
# /mnt/..., e garante que o HD monte automaticamente no boot.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$SCRIPT_DIR")"
DESKTOP="$ROOT/desktop"

BIN_DIR="$HOME/.local/bin"
APP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/256x256/apps"
INSTALL_DIR="$HOME/.local/share/nullpass"
LAUNCHER="$BIN_DIR/nullpass"
DESKTOP_FILE="$APP_DIR/nullpass.desktop"
ICON_SRC="$DESKTOP/assets/nullpass.png"

echo "[1/5] Compilando a interface (dist/)..."
(cd "$ROOT" && npm run build)

echo "[2/5] Verificando o Electron..."
if [ ! -x "$DESKTOP/node_modules/electron/dist/electron" ]; then
  (cd "$DESKTOP" && npm install)
fi

echo "[3/5] Instalando cópia local no SSD ($INSTALL_DIR)..."
mkdir -p "$INSTALL_DIR"
# Copia dist + desktop + package.json (necessário para versão) para o SSD.
# --delete garante que arquivos removidos no projeto não fiquem obsoletos.
rm -rf "$INSTALL_DIR/dist" "$INSTALL_DIR/desktop"
mkdir -p "$INSTALL_DIR/desktop"
cp -a "$ROOT/dist" "$INSTALL_DIR/dist"
cp -a "$ROOT/package.json" "$INSTALL_DIR/package.json"
cp -a "$DESKTOP/main.js" "$DESKTOP/preload.js" "$DESKTOP/package.json" "$INSTALL_DIR/desktop/"
mkdir -p "$INSTALL_DIR/desktop/assets"
cp -a "$DESKTOP/assets/nullpass.png" "$INSTALL_DIR/desktop/assets/"
cp -a "$DESKTOP/assets/icon.svg" "$INSTALL_DIR/desktop/assets/" 2>/dev/null || true
# Electron é grande (180MB): copia apenas se necessário ou se a versão mudou.
if [ ! -x "$INSTALL_DIR/desktop/node_modules/electron/dist/electron" ] || [ "$DESKTOP/node_modules/electron/dist/electron" -nt "$INSTALL_DIR/desktop/node_modules/electron/dist/electron" ]; then
  echo "  copiando Electron para SSD (uma vez, pode demorar)..."
  rm -rf "$INSTALL_DIR/desktop/node_modules"
  mkdir -p "$INSTALL_DIR/desktop/node_modules"
  cp -a "$DESKTOP/node_modules" "$INSTALL_DIR/desktop/node_modules"
fi
# Corrige chrome-sandbox para evitar GPU error 1002 (precisa setuid).
if [ -f "$INSTALL_DIR/desktop/node_modules/electron/dist/chrome-sandbox" ]; then
  chmod 4755 "$INSTALL_DIR/desktop/node_modules/electron/dist/chrome-sandbox" 2>/dev/null || sudo chmod 4755 "$INSTALL_DIR/desktop/node_modules/electron/dist/chrome-sandbox" 2>/dev/null || chmod 755 "$INSTALL_DIR/desktop/node_modules/electron/dist/chrome-sandbox" || true
fi

echo "[4/5] Instalando atalho e ícone..."
mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR"
cp "$ICON_SRC" "$ICON_DIR/nullpass.png"

cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
# NullPass — gerenciador de senhas local.
INSTALL_DIR="\$HOME/.local/share/nullpass"
DESKTOP="\$INSTALL_DIR/desktop"
ELECTRON="\$DESKTOP/node_modules/electron/dist/electron"
LOG_DIR="\$HOME/.nullpass"
LOG_FILE="\$LOG_DIR/launcher.log"
mkdir -p "\$LOG_DIR"
# Rotaciona log se muito grande (>500KB) para não degradar com o tempo.
if [ -f "\$LOG_FILE" ] && [ "\$(stat -c%s "\$LOG_FILE" 2>/dev/null || echo 0)" -gt 512000 ]; then
  tail -n 200 "\$LOG_FILE" > "\$LOG_FILE.tmp" && mv "\$LOG_FILE.tmp" "\$LOG_FILE"
fi
# Se o diretório de instalação não existir (ex.: limpeza), tenta reconstruir
# a partir do projeto no HD externo se ele estiver montado.
if [ ! -x "\$ELECTRON" ]; then
  SRC_DESKTOP="$DESKTOP"
  SRC_ELECTRON="\$SRC_DESKTOP/node_modules/electron/dist/electron"
  if [ -x "\$SRC_ELECTRON" ]; then
    echo "[\$(date -Iseconds)] Aviso: INSTALL_DIR ausente, reconstruindo a partir de \$SRC_DESKTOP" >>"\$LOG_FILE"
    mkdir -p "\$INSTALL_DIR"
    cp -a "$ROOT/dist" "\$INSTALL_DIR/dist" 2>/dev/null || true
    cp -a "$ROOT/package.json" "\$INSTALL_DIR/package.json" 2>/dev/null || true
    mkdir -p "\$DESKTOP/../tmp" 2>/dev/null || true
  else
    # HD externo não montado e instalação local quebrada — avisa o usuário.
    MSG="NullPass não encontrou a instalação em \$INSTALL_DIR e o HD externo não está montado em $ROOT. Monte o HD ou reinstale com ./desktop/install-linux.sh"
    echo "[\$(date -Iseconds)] ERRO: \$MSG" >>"\$LOG_FILE"
    if command -v notify-send >/dev/null 2>&1; then
      notify-send "NullPass" "\$MSG" --icon=dialog-error 2>/dev/null || true
    fi
    if command -v zenity >/dev/null 2>&1; then
      zenity --error --text="\$MSG" 2>/dev/null || true
    fi
    exit 1
  fi
fi
echo "[\$(date -Iseconds)] launch: \$ELECTRON \$DESKTOP" >>"\$LOG_FILE"
exec "\$ELECTRON" "\$DESKTOP" "\$@" >>"\$LOG_FILE" 2>&1
EOF
chmod +x "$LAUNCHER"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=NullPass
Comment=Gerenciador de senhas local de conhecimento zero
Exec=$LAUNCHER
Icon=$ICON_DIR/nullpass.png
Terminal=false
Categories=Utility;Security;
StartupWMClass=NullPass
StartupNotify=true
EOF

echo "[5/5] Garantindo que o HD monte automaticamente no boot..."
FSTAB_LINE='/dev/disk/by-uuid/208f8754-abc7-4a6b-95ce-b4fe62f5dc4e /mnt/208f8754-abc7-4a6b-95ce-b4fe62f5dc4e auto nosuid,nodev,nofail,x-gvfs-show,noauto 0 0'
if grep -q "208f8754-abc7-4a6b-95ce-b4fe62f5dc4e" /etc/fstab 2>/dev/null; then
  if grep -q "208f8754-abc7-4a6b-95ce-b4fe62f5dc4e.*noauto" /etc/fstab; then
    echo "  corrigindo /etc/fstab (removendo noauto para montar automaticamente)..."
    if sudo sed -i 's/,noauto//g; s/noauto,//g; s/noauto//g' /etc/fstab 2>/dev/null; then
      echo "  /etc/fstab corrigido. O HD agora monta sozinho no boot."
    else
      echo "  Aviso: não foi possível editar /etc/fstab automaticamente (sem sudo)."
      echo "  Para corrigir manualmente, rode:"
      echo "    sudo sed -i 's/,noauto//g' /etc/fstab"
      echo "  Isso evita o erro 'Arquivo ou diretório inexistente' após reiniciar."
    fi
  else
    echo "  /etc/fstab já está correto (sem noauto)."
  fi
else
  echo "  Nenhuma entrada de fstab encontrada para esse HD — ok."
fi

echo "Atualizando o banco de aplicativos..."
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APP_DIR" || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache "$HOME/.local/share/icons/hicolor" -q -f 2>/dev/null || true
fi

echo
echo "Instalado! Procure por \"NullPass\" no menu de aplicativos."
echo "Instalação local: $INSTALL_DIR (SSD, abertura rápida e independente do HD)"
echo "Para abrir agora:"
echo "  $LAUNCHER"
echo
echo "Para desinstalar:"
echo "  rm $LAUNCHER $DESKTOP_FILE $ICON_DIR/nullpass.png && rm -rf $INSTALL_DIR"
