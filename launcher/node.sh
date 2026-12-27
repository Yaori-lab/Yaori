# Yaori (Linux): the one place that finds the Node.js the programs run on. Sourced (not run) by every script that
# runs Node.js, after it has set YAORI_ROOT to the root of the Yaori folder (relative to its own folder or absolute):
#     YAORI_ROOT=../..; . "$YAORI_ROOT/launcher/node.sh"; need_node || exit 1
# find_node sets NODE_EXE, in this order: NODE_EXE when it is set already (also the one start-all passes to what it starts),
# the Node.js inside the folder (servers/local/node/v<version>/: the version of node-runtime.txt first; start-all puts it
# there when this PC has none), then the node of PATH. It says nothing; need_node says how to get one when there is none.

# The version start-all downloads (node-runtime.txt).
node_runtime_version() { sed -n 's/^version //p' "$YAORI_ROOT/launcher/node-runtime.txt"; }

# Where its license is (T305: the one place for start-all's question, license.sh, and node-install.sh's).
node_license_url() { echo "https://github.com/nodejs/node/blob/v$(node_runtime_version)/LICENSE"; }

# The SHA-256 (hex) of the file named, or of what comes in (T305: license.sh's records and node-install.sh's download).
# macOS has shasum (Perl) and not always sha256sum.
sha256_hex() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@" | cut -c1-64; else shasum -a 256 "$@" | cut -c1-64; fi
}

# The folder start-all puts Node.js in (servers/local/node, as an absolute path), and the node of node-runtime.txt's version there.
node_inside_dir() { echo "$(cd "$YAORI_ROOT" && pwd)/servers/local/node"; }
pinned_node() { echo "$(node_inside_dir)/v$(node_runtime_version)/bin/node"; }

# The node inside the folder, as an absolute path (the version of node-runtime.txt first, else any other one there).
portable_node() {
    for yaori_node_dir in "$(node_inside_dir)/v$(node_runtime_version)" "$(node_inside_dir)"/v*; do
        if [ -x "$yaori_node_dir/bin/node" ]; then
            echo "$(cd "$yaori_node_dir/bin" && pwd)/node"
            return 0
        fi
    done
    return 1
}

find_node() {
    if [ -z "${NODE_EXE:-}" ]; then
        NODE_EXE=$(portable_node || command -v node 2>/dev/null || true)
    fi
    export NODE_EXE
    [ -n "$NODE_EXE" ]
}

need_node() {
    find_node && return 0
    echo "ERROR: Node.js was not found." >&2
    echo "Run start-all.sh once (it offers to download Node.js into servers/local/node), install Node.js from https://nodejs.org/," >&2
    echo "or set NODE_EXE to its full path, for example: NODE_EXE=/usr/local/bin/node $(basename "$0")" >&2
    return 1
}
