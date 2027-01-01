#!/bin/sh
# Yaori (Linux, macOS): the one place that asks for and records this device's and this user's consent to Yaori's LICENSE
# (T305). Same as license.cmd + license.ps1 on Windows. A record is a copy of the whole LICENSE with the time of the consent
# (with its time zone) after it, one file per consent, in the user's own folder (not in the Yaori folder: the folder can be
# carried to another device or used by another user), under a folder named by a hash of this device's id (a home shared by
# several devices keeps one per device). No name or other personal information is written. Beside it, this Yaori folder keeps
# in launcher/data/license-consents.txt (data/ is never replaced by an update) one line per user: a hash of the user's id (uid)
# and the SHA-256 of the record file agreed to. A start goes on only when this user's line is there, a record has that SHA-256
# and the record holds the LICENSE as it is now; else it asks again (a Yaori folder of its own asks once).
#     sh license.sh            asks when there is no record of the LICENSE as it is now; exit 0: agreed (or agreed before)
#     sh license.sh node       the same, and Node.js (node-runtime.txt) is to be downloaded: its license is in the same question
#     sh license.sh newer      the same, and a newer Node.js than the one in use is offered: it is in the same question, and can be left out
#     sh license.sh check    asks nothing; exit 0 only when a record of the LICENSE as it is now is there
# Exit codes: 0 agreed before (nothing asked), 3 agreed now (recorded), 4 (newer only) agreed now to Yaori's license and the newer
# Node.js not taken, 1 not agreed (refused, or no console to answer at),
# 2 the record cannot be read or written.
cd "$(dirname "$0")" || exit 2
YAORI_ROOT=..
. ./node.sh # sha256_hex, and for Node.js its version and license (node_runtime_version, node_license_url)
LICENSE_FILE="$YAORI_ROOT/LICENSE"
MARK="Agreed at: "

# The user's own folder for Yaori (YAORI_USER_DATA in the tests).
user_folder() {
    if [ -n "${YAORI_USER_DATA:-}" ]; then echo "$YAORI_USER_DATA"; return; fi
    case "$(uname -s)" in
        Darwin) echo "$HOME/Library/Application Support/Yaori" ;;
        *) echo "${XDG_DATA_HOME:-$HOME/.local/share}/yaori" ;;
    esac
}

# This device's id (machine-id on Linux, IOPlatformUUID on macOS, the host name when neither is there), as a short hash.
device_key() {
    id=${YAORI_DEVICE_ID:-}
    if [ -z "$id" ]; then
        for file in /etc/machine-id /var/lib/dbus/machine-id; do
            if [ -s "$file" ]; then id=$(cat "$file"); break; fi
        done
    fi
    if [ -z "$id" ] && command -v ioreg >/dev/null 2>&1; then
        id=$(ioreg -rd1 -c IOPlatformExpertDevice | awk -F'"' '/IOPlatformUUID/ { print $4 }')
    fi
    [ -n "$id" ] || id=$(uname -n)
    printf '%s' "$id" | sha256_hex | cut -c1-16
}


# This user's id (uid; YAORI_USER_ID in the tests) as a hash: the line of this user in the consents of this Yaori folder.
user_key() { printf '%s' "${YAORI_USER_ID:-$(id -u)}" | sha256_hex; }
CONSENTS=data/license-consents.txt

RECORDS="$(user_folder)/license/$(device_key)"

# Whether this user agreed to the LICENSE as it is now in this Yaori folder: the user's line in the consents names the SHA-256 of
# a record, and that record holds the LICENSE as it is now (its first bytes are the LICENSE, then the time of the consent).
agreed_before() {
    [ -r "$LICENSE_FILE" ] || { echo "ERROR: Yaori's LICENSE was not found: $LICENSE_FILE" >&2; return 2; }
    if [ -e "$CONSENTS" ] && ! [ -r "$CONSENTS" ]; then echo "ERROR: the records of your consent cannot be read ($CONSENTS)" >&2; return 2; fi
    hash=$(grep "^$(user_key) " "$CONSENTS" 2>/dev/null | tail -n 1 | cut -d' ' -f2)
    [ -n "$hash" ] || return 1
    size=$(wc -c < "$LICENSE_FILE" | tr -d ' ')
    for record in "$RECORDS"/agreed-*.txt; do
        [ -f "$record" ] || continue
        [ -r "$record" ] || { echo "ERROR: the records of your consent cannot be read ($record)" >&2; return 2; }
        [ "$(sha256_hex < "$record")" = "$hash" ] || continue
        AGREED_BEFORE=1 # T305: this user agreed here to a LICENSE: one not this text is a changed one (the question says so)
        # a record of another LICENSE text (or of another shape) is not this consent; the next start asks again
        if head -c "$size" "$record" | cmp -s - "$LICENSE_FILE" && [ "$(tail -c "+$((size + 1))" "$record" | head -c "$((${#MARK} + 2))" | tr '\n' '|')" = "||$MARK" ]; then return 0; fi
    done
    return 1
}

# The time now with its time zone, as YYYY-MM-DD hh:mm:ss +hh:mm (zone name).
now_with_zone() {
    date '+%Y-%m-%d %H:%M:%S %z %Z' | sed 's/ \([+-][0-9][0-9]\)\([0-9][0-9]\) \(.*\)$/ \1:\2 (\3)/'
}

record_consent() {
    stamp=$(date '+%Y%m%d-%H%M%S')
    file="$RECORDS/agreed-$stamp-$$.txt"
    { cat "$LICENSE_FILE" && printf '\n\n%s%s\n' "$MARK" "$(now_with_zone)"; } > "$file.part" && mv "$file.part" "$file" || { rm -f "$file.part"; return 2; }
    # this user's line in this Yaori folder (the others' kept), written whole and moved over (a start at the same time leaves a whole file)
    key=$(user_key)
    { grep -v "^$key " "$CONSENTS" 2>/dev/null; echo "$key $(sha256_hex < "$file")"; } > "$CONSENTS.$$.part" && mv "$CONSENTS.$$.part" "$CONSENTS" || {
        rm -f "$CONSENTS.$$.part"; echo "ERROR: Yaori cannot write the record of your consent to launcher/$CONSENTS." >&2; return 2; }
    echo "Your consent is recorded in $file"
}

agreed_before
state=$?
[ "$state" = 2 ] && exit 2
[ "$state" = 0 ] && exit 0
[ "${1:-}" = check ] && exit 1

if ! [ -t 0 ] || [ -n "${YAORI_HIDDEN_CONSOLE:-}" ]; then
    echo "Yaori needs your consent to its license, and there is no console to answer at. Run start-all.sh in a terminal." >&2
    exit 1
fi
if ! mkdir -p "$RECORDS" 2>/dev/null || ! [ -w "$RECORDS" ]; then
    echo "ERROR: Yaori cannot write the record of your consent to $RECORDS. Make that folder writable and run start-all.sh again." >&2
    exit 2
fi
if ! mkdir -p data 2>/dev/null || ! [ -w data ]; then
    echo "ERROR: Yaori cannot write the record of your consent to launcher/data. Make that folder writable and run start-all.sh again." >&2
    exit 2
fi
if [ -n "${AGREED_BEFORE:-}" ]; then echo "Yaori's license has changed since you agreed to it. Please read the new text and agree to it again."; fi
echo "To use Yaori, please read its license and agree to it. The license follows."
echo
${PAGER:-more} "$LICENSE_FILE"
echo
echo "When you use AI services, conversations and what Characters do in the background may incur the fees of those services."
echo "Your agreement includes your consent to this."
if [ "${1:-}" = newer ]; then echo "The Node.js Yaori uses here is older than the one this Yaori was tested on (this device's own Node.js is not changed)."; fi
if [ -n "${1:-}" ]; then
    version=$(node_runtime_version)
    echo "Yaori runs on Node.js. It downloads Node.js $version from nodejs.org into this Yaori folder (servers/local/node), checks it"
    echo "against the SHA-256 written in node-runtime.txt and runs on it. Its license: $(node_license_url)"
fi
case "${1:-}" in
    newer) printf 'Do you agree to the Yaori license above and the license of Node.js? [y/N, or k: agree to the Yaori license and keep Node.js as it is] ' ;;
    node) printf 'Do you agree to the Yaori license above and the license of Node.js? [y/N] ' ;;
    *) printf 'Do you agree to the Yaori license above? [y/N] ' ;;
esac
read -r answer
case "$answer" in
    [yY]*) agreed=3 ;;
    [kK]*) [ "${1:-}" = newer ] && agreed=4 || agreed= ;;
    *) agreed= ;;
esac
if [ -z "$agreed" ]; then echo "You did not agree, so Yaori does not start. No consent was recorded." >&2; exit 1; fi
record_consent || exit 2
exit $agreed
