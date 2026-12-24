#!/usr/bin/env bash
# Installs the Ubuntu packages a Playwright browser needs, on a GitHub runner (issue #202).
#
#   install_packages.sh <chromium|firefox> <folder of cached .deb files>
#
# Installs from the folder if it holds the packages. Otherwise downloads them into it first. Each
# download has a time limit: apt moves to another mirror when one fails, but not when one is slow.
set -euo pipefail

browser=$1
packages=$2
first_limit=${FIRST_LIMIT:-90}    # seconds; a normal download takes about 15
second_limit=${SECOND_LIMIT:-240}
mirrors=/etc/apt/apt-mirrors.txt
download_only=/etc/apt/apt.conf.d/99-browser-download-only

# --no-download keeps apt off the network, but then it only accepts packages in its own archive folder.
install_from_folder() {
  sudo cp "$packages"/*.deb /var/cache/apt/archives/ || return 1
  sudo apt-get install -y --no-install-recommends --no-download "$packages"/*.deb
}

# Playwright chooses the packages; this setting makes its apt-get download them without installing.
# timeout runs as root because only root can stop root's apt-get.
download() {
  sudo apt-get clean
  sudo timeout --kill-after=10 "$1" "$(command -v node)" node_modules/playwright/cli.js install-deps "$browser"
}

if compgen -G "$packages/*.deb" > /dev/null; then
  if install_from_folder; then
    echo "Installed the system packages from the cache."
    exit 0
  fi
  echo "::warning::The cached system packages could not be installed. Downloading them instead."
fi

echo 'APT::Get::Download-Only "true"; APT::Keep-Downloaded-Packages "true";' | sudo tee "$download_only" > /dev/null
if ! download "$first_limit"; then
  echo "::warning::The usual package mirror failed or took over $first_limit seconds. Trying another."
  sudo sed -i '/priority:1$/d' "$mirrors"
  if ! download "$second_limit"; then
    echo "::error::Could not download the system packages for $browser from either mirror. This is a network problem, not a test failure: rerun the job."
    exit 1
  fi
fi
sudo rm "$download_only"

rm -rf "$packages"
mkdir -p "$packages"
cp /var/cache/apt/archives/*.deb "$packages"
install_from_folder
