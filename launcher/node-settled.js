'use strict';
// A582-01: start-all runs this once Yaori started on the Node.js of node-runtime.txt inside the folder (launcher.js ended well):
// when other versions are inside, they are removed only once this installation's chat answers on that Node.js (update.js
// settled); a chat that does not answer keeps them, so Yaori can still start on the one before. English only.
const path = require('node:path');
const nodeRuntime = require('./node-runtime.js');
const update = require('./update.js');

const root = path.join(__dirname, '..');
const { version } = nodeRuntime.readRuntime(root);
if (nodeRuntime.othersInside(root, version).length) {
    console.log(`Waiting for the chat on Node.js ${version} before the other versions inside this Yaori folder are removed...`);
    const waitMs = Number(process.env.YAORI_NODE_SETTLE_MS) || undefined; // the tests' shorter wait
    update.settled(root, { appWaitMs: waitMs }).then((answered) => {
        if (!answered) { console.log(`The chat did not answer on Node.js ${version}: the other versions inside are kept.`); return; }
        for (const left of nodeRuntime.removeOthers(root, version)) console.log(`${left} is in use: it is removed at the next start.`);
    });
}
