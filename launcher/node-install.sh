#!/bin/sh
# Yaori (Linux): puts Node.js inside the Yaori folder when start-all finds none it can run on (or the one inside is
# older than node-runtime.txt says). With the user's consent at the console, the official file of node-runtime.txt is
# downloaded from nodejs.org, checked against the SHA-256 written there, and unpacked into servers/local/node/v<version>/;
# the other versions there are removed then. Nothing is put there on a refusal, without a console to answer, or when the
# file is not the one written there. Same as node-install.cmd on Windows. Exit code 0: the Node.js is in place.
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

echo "Yaori runs on Node.js. It can download Node.js $version into this Yaori folder (servers/local/node):"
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

got=$(sha256sum "$work/$file" | cut -d' ' -f1)
if [ "$got" != "$sha256" ]; then
    rm -rf "$work"
    echo "ERROR: the SHA-256 of $file is $got, not $sha256 (node-runtime.txt). It was removed. $manual" >&2
    exit 1
fi

tar -xzf "$work/$file" -C "$work" && [ -x "$work/node-v$version-$system/bin/node" ] ||
    { rm -rf "$work"; echo "ERROR: $file could not be unpacked. $manual" >&2; exit 1; }
rm -rf "$place/v$version" && mv "$work/node-v$version-$system" "$place/v$version" || { rm -rf "$work"; exit 1; }
rm -rf "$work"
for other in "$place"/v*; do
    [ "$other" = "$place/v$version" ] || rm -rf "$other"
done
echo "Node.js $version is in $place/v$version."
exit 0
