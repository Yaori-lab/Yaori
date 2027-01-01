#!/bin/sh
# Yaori (Linux, macOS): puts Node.js inside the Yaori folder when start-all finds none it can run on, or one
# older than node-runtime.txt's (T323). With the user's consent at the console, the official file of node-runtime.txt is
# downloaded from nodejs.org, checked against the SHA-256 written there, and unpacked into servers/local/node/v<version>/;
# the other versions there are kept until Yaori started on it (start-all, A58-01). Nothing is put there on a refusal, without a console to answer, or when the
# file is not the one written there. Same as node-install.cmd on Windows. Exit code 0: the Node.js is in place.
# T323: sh node-install.sh newer <the version in use>: a Node.js Yaori can run on is there already (this PC's or the one inside),
# older than node-runtime.txt's. Enter takes the newer one; exit code 3: the user did not take it, and start-all goes on with the
# one in use, as it does when the newer one cannot be put inside (1).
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
if [ -n "$in_use" ]; then
    manual="Yaori goes on with Node.js $in_use."
    echo "Node.js $in_use, the one Yaori uses here, is older than the one this Yaori was tested on ($version)."
fi
echo "Yaori runs on Node.js. It can download Node.js $version into this Yaori folder (servers/local/node) and run on it:"
echo "    from: $url"
echo "    license: $(node_license_url)"
# T305: agreed to already, in the same question as Yaori's license (start-all, license.sh node)
if [ -z "${YAORI_NODE_AGREED:-}" ]; then
    if ! [ -t 0 ] || [ -n "${YAORI_HIDDEN_CONSOLE:-}" ]; then
        echo "There is no console to answer at, so nothing was downloaded. $manual" >&2
        exit 1
    fi
    if [ -n "$in_use" ]; then
        printf 'Press Enter to agree to the license and download it, or n to keep Node.js as it is [Y/n] '
        read -r answer || exit 1
        case "$answer" in [nN]*) exit 3 ;; esac
    else
        printf 'Do you agree to the license and download it? [y/N] '
        read -r answer
        case "$answer" in
            [yY]*) ;;
            *) echo "Nothing was downloaded. $manual" >&2; exit 1 ;;
        esac
    fi
fi

place=$(node_inside_dir)
work="$place/.download-v$version"
rm -rf "$work" && mkdir -p "$work" || exit 1
echo "Downloading $file ..."
if command -v curl >/dev/null 2>&1; then
    curl -fL --connect-timeout 30 --speed-limit 1 --speed-time 60 --proto =https --tlsv1.2 -o "$work/$file" "$url"
elif command -v wget >/dev/null 2>&1; then
    wget -T 60 -t 2 -O "$work/$file" "$url"
else
    echo "ERROR: neither curl nor wget was found to download it. $manual" >&2
    false
fi || { rm -rf "$work"; echo "ERROR: $url could not be downloaded. $manual" >&2; exit 1; }

got=$(sha256_hex "$work/$file")
if [ "$got" != "$sha256" ]; then
    rm -rf "$work"
    echo "ERROR: the SHA-256 of $file is $got, not $sha256 (node-runtime.txt). It was removed. $manual" >&2
    exit 1
fi

tar -xzf "$work/$file" -C "$work" && [ -x "$work/node-v$version-$system/bin/node" ] ||
    { rm -rf "$work"; echo "ERROR: $file could not be unpacked. $manual" >&2; exit 1; }
# T323: one this system cannot run (an older C library) is not left for Yaori to start on
"$work/node-v$version-$system/bin/node" --version >/dev/null ||
    { rm -rf "$work"; echo "ERROR: Node.js $version does not run on this system. $manual" >&2; exit 1; }
rm -rf "$place/v$version" && mv "$work/node-v$version-$system" "$place/v$version" || { rm -rf "$work"; exit 1; }
rm -rf "$work"
echo "Node.js $version is in $place/v$version."
exit 0
