#!/bin/sh
# Yaori (Linux, macOS): puts Node.js inside the Yaori folder when start-all finds none it can run on (or the one inside is
# older than node-runtime.txt says). With the user's consent at the console, the official file of node-runtime.txt is
# downloaded from nodejs.org, checked against the SHA-256 written there, and unpacked into servers/local/node/v<version>/;
# the other versions there are kept until Yaori started on it (start-all, A58-01). Nothing is put there on a refusal, without a console to answer, or when the
# file is not the one written there. Same as node-install.cmd on Windows. Exit code 0: the Node.js is in place.
# T266: sh node-install.sh pc|inside <the version in use>: a Node.js Yaori can run on is there already (this PC's, older than
# node-version.js recommends, or the one inside, older than node-runtime.txt); it is asked about first, and on a refusal or
# without a console start-all goes on with it.
cd "$(dirname "$0")" || exit 1
YAORI_ROOT=..
. ./node.sh

version=$(node_runtime_version)
os=$(uname -s | tr "[:upper:]" "[:lower:]")
case "$(uname -m)" in
    x86_64 | amd64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) arch=$(uname -m) ;;
esac
system="$os-$arch"
if [ "$os" = linux ] && ldd --version 2>&1 | grep -qi musl; then system="$system-musl"; fi
entry=$(grep "^$system " node-runtime.txt)
file=$(echo "$entry" | cut -d' ' -f2)
sha256=$(echo "$entry" | cut -d' ' -f3)
url="https://nodejs.org/dist/v$version/$file"
manual="Install Node.js $version or later from https://nodejs.org/, or set NODE_EXE to its full path, and run start-all.sh again."
if [ -z "$entry" ]; then
    echo "ERROR: Yaori cannot download Node.js for this system ($system)." >&2
    echo "$manual" >&2
    exit 1
fi

in_use=${2:-}
case "${1:-}" in
    pc) manual="Yaori goes on with Node.js $in_use. Please update it (https://nodejs.org/), or answer y here next time."
        echo "The Node.js of this PC ($in_use) is older than Yaori recommends: older versions have known vulnerabilities." ;;
    inside) manual="Yaori goes on with Node.js $in_use inside this folder."
        echo "The Node.js inside this Yaori folder ($in_use) is older than this Yaori's ($version)." ;;
esac
# with a Node.js to go on with, nothing is asked where no one can answer
if [ -n "$in_use" ] && { ! [ -t 0 ] || [ -n "${YAORI_HIDDEN_CONSOLE:-}" ]; }; then exit 1; fi
echo "Yaori runs on Node.js. It can download Node.js $version into this Yaori folder (servers/local/node) and run on it:"
echo "    from: $url"
echo "    license: https://github.com/nodejs/node/blob/v$version/LICENSE"
if ! [ -t 0 ] || [ -n "${YAORI_HIDDEN_CONSOLE:-}" ]; then
    echo "There is no console to answer at, so nothing was downloaded. $manual" >&2
    exit 1
fi
printf 'Do you agree to the license and download it? [y/N] '
read -r answer
case "$answer" in
    [yY]*) ;;
    *) echo "Nothing was downloaded. $manual" >&2; exit 1 ;;
esac

place=$(node_inside_dir)
work="$place/.download-v$version"
rm -rf "$work" && mkdir -p "$work" || exit 1
echo "Downloading $file ..."
if command -v curl >/dev/null 2>&1; then
    curl -fL --proto =https --tlsv1.2 -o "$work/$file" "$url"
elif command -v wget >/dev/null 2>&1; then
    wget -O "$work/$file" "$url"
else
    echo "ERROR: neither curl nor wget was found to download it. $manual" >&2
    false
fi || { rm -rf "$work"; echo "ERROR: $url could not be downloaded. $manual" >&2; exit 1; }

# macOS has shasum (Perl) and not always sha256sum
if command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum "$work/$file" | cut -d' ' -f1); else got=$(shasum -a 256 "$work/$file" | cut -d' ' -f1); fi
if [ "$got" != "$sha256" ]; then
    rm -rf "$work"
    echo "ERROR: the SHA-256 of $file is $got, not $sha256 (node-runtime.txt). It was removed. $manual" >&2
    exit 1
fi

tar -xzf "$work/$file" -C "$work" && [ -x "$work/node-v$version-$system/bin/node" ] ||
    { rm -rf "$work"; echo "ERROR: $file could not be unpacked. $manual" >&2; exit 1; }
rm -rf "$place/v$version" && mv "$work/node-v$version-$system" "$place/v$version" || { rm -rf "$work"; exit 1; }
rm -rf "$work"
echo "Node.js $version is in $place/v$version."
exit 0
