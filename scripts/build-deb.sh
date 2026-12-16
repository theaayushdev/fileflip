#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -m) == x86_64 ]] || { echo "Build this package on Linux x86-64"; exit 1; }
base=$(mktemp -d)
trap 'rm -rf -- "$base"' EXIT
root="$base/package"
app="$root/opt/fileflip"
version=$(node -p "require('./package.json').version")
mkdir -p "$app" "$root/DEBIAN" "$root/usr/bin" "$root/usr/share/applications" "$root/usr/share/icons/hicolor/256x256/apps" dist
cp -r bin src package.json package-lock.json README.md PRIVACY.md SECURITY.md LICENSE "$app/"
cp "$(node -p 'process.execPath')" "$app/node"
cp "$(dirname "$(node -p 'process.execPath')")/../LICENSE" "$app/NODE-LICENSE"
(
  cd "$app"
  npm ci --omit=dev --no-audit --no-fund
  node -e "require('electron')"
  # Only the pinned Electron distribution's own helper belongs in the package.
  helper=node_modules/electron/dist/chrome-sandbox
  [[ -f $helper && ! -L $helper ]]
  chmod -R go-w .
  chmod 4755 "$helper"
)
cat >"$root/DEBIAN/control" <<CONTROL
Package: fileflip
Version: $version
Architecture: amd64
Maintainer: Fileflip maintainers <theaayushdev@users.noreply.github.com>
Depends: libc6 (>= 2.35), libgtk-3-0, libnss3, libgbm1, libasound2, libxss1, libxtst6, libnotify4, libxkbcommon0, libatk-bridge2.0-0, libdrm2
Suggests: libreoffice
Description: Local document and image converter
CONTROL
cat >"$root/usr/bin/fileflip" <<'LAUNCH'
#!/bin/sh
exec /opt/fileflip/node /opt/fileflip/bin/fileflip.js "$@"
LAUNCH
chmod 755 "$root/usr/bin/fileflip"
cp src/ui/icon.png "$root/usr/share/icons/hicolor/256x256/apps/fileflip.png"
cat >"$root/usr/share/applications/fileflip.desktop" <<'ENTRY'
[Desktop Entry]
Type=Application
Name=fileflip
Exec=/usr/bin/fileflip %F
Icon=fileflip
Terminal=false
Categories=Utility;
ENTRY
dpkg-deb --root-owner-group -Zzstd -z5 --build "$root" "dist/fileflip_${version}_amd64.deb"
