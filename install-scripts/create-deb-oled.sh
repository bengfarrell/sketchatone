#!/bin/bash
# Optional OLED addon; the core owns the Python source and shared environment.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"
OUTPUT_DIR="$PROJECT_ROOT/dist"
TREE_ONLY=0
while [ $# -gt 0 ]; do
    case "$1" in
        --output-dir) OUTPUT_DIR="${2:?Missing output directory}"; shift 2 ;;
        --tree-only) TREE_ONLY=1; shift ;;
        *) echo "Usage: $0 [--tree-only] [--output-dir DIRECTORY]" >&2; exit 2 ;;
    esac
done
mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' python/pyproject.toml | head -1)
PKG_DIR="$OUTPUT_DIR/sketchatone-oled_${VERSION}_all"
rm -rf "$PKG_DIR"
mkdir -p "$PKG_DIR/DEBIAN" "$PKG_DIR/usr/bin" "$PKG_DIR/usr/lib/systemd/system"

cat > "$PKG_DIR/usr/bin/sketchatone-oled" << 'BINEOF'
#!/bin/bash
set -e
export PYTHONPATH="/opt/sketchatone/python:${PYTHONPATH:-}"
PYTHON=/opt/sketchatone/venv/bin/python
for arg in "$@"; do
    case "$arg" in
        --connect|--connect=*) exec "$PYTHON" -m sketchatone.cli.oled "$@" ;;
    esac
done
URL="${SKETCHATONE_OLED_URL:-}"
if [ -z "$URL" ]; then
    URL="$("$PYTHON" -c '
import sys
from sketchatone.utils.config_file import service_websocket_url
try:
    print(service_websocket_url("/opt/sketchatone/configs/config.json"))
except (OSError, ValueError, TypeError, AttributeError) as error:
    sys.exit(f"Cannot read Sketchatone service config: {error}")
')"
fi
exec "$PYTHON" -m sketchatone.cli.oled --connect "$URL" "$@"
BINEOF
chmod +x "$PKG_DIR/usr/bin/sketchatone-oled"

cat > "$PKG_DIR/usr/lib/systemd/system/sketchatone-oled.service" << 'SERVICEEOF'
[Unit]
Description=Sketchatone OLED status display
After=sketchatone.service

[Service]
Type=simple
User=root
ExecStart=/usr/bin/sketchatone-oled
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVICEEOF

cat > "$PKG_DIR/DEBIAN/control" << CONTROLEOF
Package: sketchatone-oled
Version: $VERSION
Section: sound
Priority: optional
Architecture: all
Depends: sketchatone (= $VERSION), i2c-tools
Maintainer: Sketchatone Project
Description: Optional Sketchatone SSD1306 OLED status display
 Read-only OLED client using the core's shared Python environment.
 Enables OLED boot startup on first installation. I2C must already be enabled.
CONTROLEOF

cat > "$PKG_DIR/DEBIAN/postinst" << 'POSTINSTEOF'
#!/bin/bash
set -eE
trap 'echo "ERROR: OLED addon installation failed at line $LINENO; fix the error and run sudo dpkg --configure sketchatone-oled." >&2' ERR
PYTHON=/opt/sketchatone/venv/bin/python
"$PYTHON" -m pip install --upgrade -e '/opt/sketchatone/python[oled]'
"$PYTHON" -c 'import luma.oled.device'
systemctl daemon-reload
if [ -z "${2:-}" ]; then
    systemctl enable sketchatone-oled.service
    systemctl restart sketchatone-oled.service
elif systemctl is-enabled --quiet sketchatone-oled.service; then
    systemctl restart sketchatone-oled.service
fi
echo "OLED addon installed. I2C must be enabled in raspi-config."
echo "Inspect display errors with: journalctl -u sketchatone-oled.service -e"
echo "For backend startup without a tablet, select always-on in sketchatone-configure."
POSTINSTEOF

cat > "$PKG_DIR/DEBIAN/prerm" << 'PRERMEOF'
#!/bin/bash
set -e
case "${1:-}" in
    upgrade|deconfigure)
        systemctl stop sketchatone-oled.service
        ;;
    remove|purge)
        systemctl disable --now sketchatone-oled.service
        ;;
esac
PRERMEOF

cat > "$PKG_DIR/DEBIAN/postrm" << 'POSTRMEOF'
#!/bin/bash
set -e
systemctl daemon-reload
POSTRMEOF
chmod +x "$PKG_DIR/DEBIAN/"{postinst,prerm,postrm}
find "$PKG_DIR" \( -name '._*' -o -name '.DS_Store' \) -delete

if [ "$TREE_ONLY" -eq 0 ] && command -v dpkg-deb >/dev/null 2>&1; then
    dpkg-deb --build "$PKG_DIR" "$OUTPUT_DIR/sketchatone-oled-${VERSION}.deb"
    rm -rf "$PKG_DIR"
else
    echo "Package tree: $PKG_DIR"
    echo "Use ./package-for-pi.sh for the unified release bundle and installer."
fi
